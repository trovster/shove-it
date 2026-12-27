/** Everything is measured in table widths and seconds. x runs across (-0.5 to 0.5) and y runs along, from your end (0) to the far edge (6). Side 0 is blue. */
export type Side = 0 | 1
export const STEP = 1 / 120
export const HALF = 0.5
export const LONG = 6
export const PUCK = 0.1
/** The red line, where the pusher has to stop. It's also where the 2 starts for whoever is coming the other way, so both ends are marked the same. */
export const LINE = 1.05
export const RULES = {
  /** How quickly a puck slows down, and how much of a knock is passed on. */
  slow: 1.05, bounce: 0.9,
  /** A puck that stops before this is taken off. */
  halfway: 3,
}
/** `hand` is the one being shoved, and `off` has fallen or been taken away. */
export interface Puck { id: number; side: Side; x: number; y: number; vx: number; vy: number; state: 'rack' | 'hand' | 'on' | 'off' }
export type Contact = { type: 'hit'; a: number; b: number; x: number; y: number; nx: number; ny: number; speed: number } | { type: 'fall'; id: number; x: number; y: number; vx: number; vy: number }

/** The speed that stops after this distance. */
export const speedFor = (distance: number) => Math.sqrt(2 * RULES.slow * Math.max(0, distance))

/** Eight circles on a plank. It has no walls. */
export class Table {
  readonly pucks: Puck[]
  constructor(pucks?: readonly Puck[]) { this.pucks = pucks ? pucks.map(p => ({ ...p })) : Array.from({ length: 8 }, (_, id) => ({ id, side: (id % 2) as Side, x: 0, y: 0, vx: 0, vy: 0, state: 'rack' as const })) }
  get moving() { return this.pucks.some(p => p.state === 'on' && (p.vx || p.vy)) }

  /** `dt` is only longer for somebody who is thinking. */
  step(contacts: Contact[], dt = STEP) {
    const on = this.pucks.filter(p => p.state === 'on')
    for (const p of on) {
      const v = Math.hypot(p.vx, p.vy)
      if (!v) continue
      const k = Math.max(0, v - RULES.slow * dt) / v
      p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt
    }
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i]!, b = on[j]!, dx = b.x - a.x, dy = b.y - a.y
      if (dx * dx + dy * dy >= (PUCK * 2) ** 2) continue
      const d = Math.hypot(dx, dy)
      if (!d) continue
      const nx = dx / d, ny = dy / d, push = (PUCK * 2 - d) / 2, speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push
      if (speed <= 0) continue
      const k = speed * (1 + RULES.bounce) / 2
      a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny
      contacts.push({ type: 'hit', a: a.id, b: b.id, x: a.x + nx * PUCK, y: a.y + ny * PUCK, nx, ny, speed })
    }
    // It tips when its middle is over the edge.
    for (const p of on) if (Math.abs(p.x) > HALF || p.y > LONG || p.y < 0) { contacts.push({ type: 'fall', id: p.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy }); p.state = 'off'; p.vx = p.vy = 0 }
  }
}
