import { LINE, LONG, PUCK } from './Table.ts'
import type { Puck, Side } from './Table.ts'

/** Where each zone starts, and what it's worth. */
export const ZONES = [{ from: 4.05, points: 1 }, { from: 4.95, points: 2 }, { from: 5.55, points: 3 }] as const
/** The middle of the Rink's rings, on the red line of whoever is at that end, and the size of each. */
export const TEE = LONG - LINE
export const RINGS = [0.45, 0.3, 0.15, 0.05] as const

export const BOARDS = [
  { id: 'plank', name: 'The Plank', line: 'Furthest scores. First to 15.', to: 15 },
  { id: 'rink', name: 'The Rink', line: 'Nearest the middle scores. First to 6.', to: 6 },
] as const
export type Board = (typeof BOARDS)[number]
/** Who scored, how much, and what each of their pucks was worth. Nobody might have. */
export interface Count { side: Side; points: number; pucks: { id: number; points: number }[] }

/** Is it over the far edge, and still there? */
export const hangs = (p: { y: number }) => p.y + PUCK > LONG
/** What a puck is worth on the Plank. It has to be right over a line: touching it is the lower one. */
export function worth(p: { y: number }) { return hangs(p) ? 4 : ZONES.reduce((best, z) => p.y - PUCK >= z.from ? z.points : best, 0) }
export const fromTee = (p: { x: number; y: number }) => Math.hypot(p.x, p.y - TEE)

/** Only one side scores: every puck that beats the other side's best. */
export function count(board: Board['id'], pucks: readonly Puck[]): Count | undefined {
  const rink = board === 'rink', on = pucks.filter(p => p.state === 'on' && (rink ? fromTee(p) < RINGS[0] + PUCK : worth(p) > 0))
  const good = (p: Puck) => rink ? -fromTee(p) : p.y, best = ([0, 1] as const).map(side => Math.max(-Infinity, ...on.filter(p => p.side === side).map(good))) as [number, number]
  if (best[0] === best[1]) return
  const side = best[0] > best[1] ? 0 : 1, scoring = on.filter(p => p.side === side && good(p) > best[1 - side]!).map(p => ({ id: p.id, points: rink ? 1 : worth(p) }))
  return { side, points: scoring.reduce((sum, p) => sum + p.points, 0), pucks: scoring }
}
