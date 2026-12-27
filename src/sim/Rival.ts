import type { Match } from './Match.ts'
import { TEE, count, fromTee, worth } from './Score.ts'
import type { Board } from './Score.ts'
import type { Shot } from './Shove.ts'
import { HALF, LINE, LONG, PUCK, RULES, Table, speedFor } from './Table.ts'
import type { Contact, Puck, Side } from './Table.ts'

export const LEVELS = ['easy', 'medium', 'hard'] as const
export type Level = (typeof LEVELS)[number]
/** speed and angle: how wrong each can be, as a share and in radians. knocks: whether it thinks of hitting yours. ahead: whether it thinks of what you'll do next. */
export interface Player { speed: number; angle: number; knocks: boolean; ahead: boolean }
export const RIVALS: Record<Level, Player & { name: string; line: string }> = {
  easy: { name: 'Easy', line: 'Thinks it’s a coaster.', speed: 0.12, angle: 0.06, knocks: false, ahead: false },
  medium: { name: 'Medium', line: 'Has a favourite end.', speed: 0.08, angle: 0.045, knocks: true, ahead: false },
  hard: { name: 'Hard', line: 'Brings its own wax.', speed: 0.025, angle: 0.01, knocks: true, ahead: true },
}

/** How a table looks to one side: what the end would score now, and a little for being in a good place anyway. */
function value(board: Board['id'], pucks: readonly Puck[], side: Side) {
  const now = count(board, pucks)
  let v = now ? (now.side === side ? now.points : -now.points) : 0
  for (const p of pucks) if (p.state === 'on') v += (p.side === side ? 0.18 : -0.18) * (board === 'rink' ? Math.max(0, 1.2 - fromTee(p) * 1.5) : worth(p))
  return v
}
/** The table after a shot, without changing this one. */
function after(pucks: readonly Puck[], side: Side, s: Shot) {
  const t = new Table(pucks), p = t.pucks.find(p => p.side === side && p.state === 'hand') ?? t.pucks.find(p => p.side === side && p.state === 'rack'), none: Contact[] = []
  if (!p) return t.pucks
  Object.assign(p, { x: s.x, y: s.y, vx: Math.sin(s.angle) * s.speed, vy: Math.cos(s.angle) * s.speed, state: 'on' })
  // Nothing happens until it gets near another one.
  const near = Math.min(...t.pucks.map(q => q.state === 'on' && q !== p ? q.y : LONG)) - PUCK * 3, go = near - p.y, v2 = s.speed ** 2 - 2 * RULES.slow * go / Math.cos(s.angle)
  if (go > 0 && v2 > 0 && Math.abs(p.x + Math.tan(s.angle) * go) <= HALF) { const v = Math.sqrt(v2); p.x += Math.tan(s.angle) * go; p.y = near; p.vx = Math.sin(s.angle) * v; p.vy = Math.cos(s.angle) * v }
  while (t.moving) t.step(none, 1 / 50)
  for (const q of t.pucks) if (q.state === 'on' && q.y < RULES.halfway) q.state = 'off'
  return t.pucks
}
/** From here on the line to there, stopping `beyond` that. */
const to = (x: number, tx: number, ty: number, beyond = 0): Shot => ({ x, y: LINE, angle: Math.atan2(tx - x, ty - LINE), speed: speedFor(Math.hypot(tx - x, ty - LINE) + beyond) })

function ideas(board: Board['id'], pucks: readonly Puck[], side: Side, knocks: boolean): Shot[] {
  const list: Shot[] = [], lanes = [-0.3, -0.15, 0, 0.15, 0.3]
  if (board === 'rink') for (const x of lanes) for (const [tx, ty] of [[0, TEE], [0.12, TEE - 0.05], [-0.12, TEE - 0.05], [0, TEE - 0.35]] as const) list.push(to(x, tx, ty))
  else for (const x of lanes) for (const ty of knocks ? [5.35, 5.72, 5.82] : [5.72]) list.push(to(x, x, ty), to(-x * 0.6, x, ty))
  if (knocks) for (const p of pucks) if (p.state === 'on' && p.side !== side) for (const x of [-0.3, 0, 0.3]) for (const off of [-0.07, 0, 0.07]) for (const hard of [0.35, 1.2, 2.6]) list.push(to(x, p.x + off, p.y - PUCK, hard))
  return list.filter(s => Math.abs(s.x) <= HALF - PUCK)
}

/** Tries some shoves in secret, and picks the one that leaves it best off. Then it gets it slightly wrong. */
export function choose(match: Match, player: Player, random: () => number): Shot {
  const { board: { id: board }, table: { pucks }, turn: side } = match, slips = player.knocks ? [[1, 0], [1 + player.speed * 0.5, player.angle * 0.5], [1 - player.speed * 0.5, -player.angle * 0.5]] as const : [[1, 0]] as const
  // How each idea turns out on average, because it knows what its own hands are like.
  const tried = ideas(board, pucks, side, player.knocks).map(shot => ({ shot, v: slips.reduce((sum, [f, a]) => sum + value(board, after(pucks, side, { ...shot, speed: shot.speed * f, angle: shot.angle + a }), side), 0) / slips.length + random() * 0.05 })).sort((a, b) => b.v - a.v)
  let best = tried[0]!
  if (player.ahead && match.played < 7) {
    const them = 1 - side as Side
    for (const t of tried.slice(0, 5)) { const left = after(pucks, side, t.shot); t.v = t.v * 0.5 - Math.max(...ideas(board, left, them, true).filter((_, i) => i % 2 === 0).map(s => (value(board, after(left, them, { ...s, speed: s.speed * 1.03, angle: s.angle + 0.015 }), them) + value(board, after(left, them, { ...s, speed: s.speed * 0.97, angle: s.angle - 0.015 }), them)) / 2)) * 0.5 }
    best = tried.slice(0, 5).reduce((a, b) => b.v > a.v ? b : a)
  }
  return slip(best.shot, player, random)
}
/** Nobody's any good. */
export function slip(shot: Shot, { speed, angle }: { speed: number; angle: number }, random: () => number): Shot { const wrong = () => random() + random() - 1; return { ...shot, speed: shot.speed * (1 + wrong() * speed), angle: shot.angle + wrong() * angle } }
