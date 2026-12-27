import type { Match } from './Match.ts'
import { clamp } from './Noise.ts'
import { BACK, FEEL } from './Shove.ts'
import type { Shot } from './Shove.ts'
import { HALF, LINE, PUCK } from './Table.ts'

/** Two people on two devices each play the whole match, and tell each other their shoves. */

/** Where a puck is that isn't on the table. */
const GONE = 9
const within = (v: number, most: number) => clamp(v, -most, most)

/** A shove that is about to happen, and how the table stood before it: no two browsers work it all out to the last decimal place, and small differences grow. */
export const tell = (m: Match, s: Shot) => [m.played, s.x, s.y, s.angle, s.speed, ...m.table.pucks.flatMap(p => p.state === 'on' ? [p.x, p.y] : [GONE, GONE])]

/** Puts the table as they had it, and returns their shove. It comes from another device, so it might be anything. */
export function hear(m: Match, told: unknown): Shot | undefined {
  const { pucks } = m.table
  if (!Array.isArray(told) || told.length !== 5 + pucks.length * 2 || !told.every(Number.isFinite) || told[0] !== m.played) return
  const [, x, y, angle, speed, ...at] = told as [number, number, number, number, number, ...number[]]
  pucks.forEach((p, i) => { if (p.state === 'on' || p.state === 'off') { const [px, py] = [at[i * 2]!, at[i * 2 + 1]!]; if (px === GONE) p.state = 'off'; else Object.assign(p, { x: px, y: py, state: 'on' }) } })
  return { ...aim(x, y, angle), speed: clamp(speed, 0, FEEL.most) }
}
/** Somewhere that a puck could be waiting, whatever they say. */
export const aim = (x: number, y: number, angle: number) => ({ x: within(x, HALF - PUCK), y: clamp(y, BACK, LINE), angle: within(angle, FEEL.widest) })
