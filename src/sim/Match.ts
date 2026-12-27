import { BOARDS, count, hangs } from './Score.ts'
import type { Board, Count } from './Score.ts'
import type { Shot } from './Shove.ts'
import { RULES, STEP, Table } from './Table.ts'
import type { Contact, Side } from './Table.ts'

export type Event = Contact | { type: 'shove'; side: Side; speed: number } | { type: 'short'; id: number } | { type: 'hang'; id: number } | { type: 'stopped'; side: Side; id: number } | { type: 'turn'; side: Side } | { type: 'count'; count?: Count } | { type: 'over'; winner: Side }
/** Seconds to look at the last puck before the next turn, and at the score before the next end. */
const LOOK = 0.7, COUNT = 3.2

/** Ends of eight pucks, until somebody has enough. */
export class Match {
  readonly table = new Table()
  readonly score: [number, number]
  readonly board: Board
  /** What the last end came to. */
  last?: Count
  turn: Side = 0
  /** Who went first in this end. */
  first: Side = 0
  played = 0
  phase: 'aim' | 'slide' | 'look' | 'count' | 'over' = 'aim'
  /** How many pucks each side has. */
  readonly each: number
  private wait = 0
  /** Keeps everybody looking at the last puck, for as long as there is something to say about it. */
  hold = false
  private hung = new Set<number>()

  constructor(board: Board = BOARDS[0], { score = [0, 0], first = 0, each = 4 }: { score?: [number, number]; first?: Side; each?: number } = {}) { this.board = board; this.each = each; this.score = [...score]; this.first = this.turn = first; this.rack(); this.hand() }
  /** The puck whose turn it is. */
  get current() { return this.table.pucks.find(p => p.state === 'hand') }
  /** How many each side has left, with the one in its hand. */
  get left(): [number, number] { const n = (side: Side) => this.table.pucks.filter(p => p.side === side && (p.state === 'rack' || p.state === 'hand')).length; return [n(0), n(1)] }
  private rack() { for (const p of this.table.pucks) Object.assign(p, { state: p.id < this.each * 2 ? 'rack' : 'off', vx: 0, vy: 0 }) }
  private hand() { const p = this.table.pucks.find(p => p.side === this.turn && p.state === 'rack'); if (p) p.state = 'hand' }

  shove({ x, y, angle, speed }: Shot): Event[] {
    const p = this.current
    if (this.phase !== 'aim' || !p) return []
    Object.assign(p, { x, y, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed, state: 'on' }); this.shoved = p.id
    this.phase = 'slide'; this.played++
    return [{ type: 'shove', side: this.turn, speed }]
  }
  private shoved = 0

  step(): Event[] {
    const events: Event[] = []
    if (this.phase === 'slide') {
      this.table.step(events as Contact[])
      if (this.table.moving) return events
      for (const p of this.table.pucks) if (p.state === 'on') {
        if (p.y < RULES.halfway) { p.state = 'off'; events.push({ type: 'short', id: p.id }) }
        else if (hangs(p) && !this.hung.has(p.id)) { this.hung.add(p.id); events.push({ type: 'hang', id: p.id }) }
      }
      events.push({ type: 'stopped', side: this.turn, id: this.shoved }); this.phase = 'look'; this.wait = events.some(e => e.type === 'hang') ? LOOK + 1.1 : LOOK
    } else if (this.phase === 'look' && (this.wait -= STEP) <= 0 && !this.hold) {
      if (this.played < this.each * 2) { this.turn = 1 - this.turn as Side; this.hand(); this.phase = 'aim'; events.push({ type: 'turn', side: this.turn }); return events }
      this.last = count(this.board.id, this.table.pucks)
      if (this.last) this.score[this.last.side] += this.last.points
      this.phase = 'count'; this.wait = COUNT; events.push({ type: 'count', count: this.last })
    } else if (this.phase === 'count' && (this.wait -= STEP) <= 0) {
      const winner = ([0, 1] as const).find(s => this.score[s] >= this.board.to)
      if (winner !== undefined) { this.phase = 'over'; events.push({ type: 'over', winner }); return events }
      // Whoever won goes first, which is worse.
      this.turn = this.first = this.last?.side ?? 1 - this.first as Side; this.played = 0; this.hung.clear()
      this.rack(); this.hand(); this.phase = 'aim'; events.push({ type: 'turn', side: this.turn })
    }
    return events
  }
}
