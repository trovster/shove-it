import { clamp } from './Noise.ts'
import { HALF, LINE, PUCK, speedFor } from './Table.ts'

/** Where a puck leaves the mallet, which way (0 is straight, and to the right is more) and how fast. */
export interface Shot { x: number; y: number; angle: number; speed: number }
/** Where the puck waits, and how far back it can be pulled. */
export const HOME = 0.52
export const BACK = 0.36
export const FEEL = {
  /** A finger this fast (in table widths a second, on a phone) shoves this hard. */
  finger: 3.8, shove: 3,
  /** Hard flicks count for a bit less, and soft ones for a bit more. 1 would be neither. */
  even: 0.7,
  /** How much of your finger's angle the puck takes. */
  straight: 0.55, widest: 0.3,
  /** How far back it looks, in seconds. */
  look: 0.07, aim: 0.13,
  /** Slower than this and it comes back to you, and faster than this isn't any faster. */
  least: 1.35, most: 5.5,
}

/** What the puck makes of a finger, which moved this fast. */
export function shot(x: number, y: number, vx: number, vy: number, angle = Math.atan2(vx, vy)): Shot | undefined {
  const speed = Math.min(FEEL.most, FEEL.shove * (Math.max(0, Math.hypot(vx, vy)) / FEEL.finger) ** FEEL.even)
  if (vy <= 0 || speed < FEEL.least) return
  return { x, y, angle: clamp(angle * FEEL.straight, -FEEL.widest, FEEL.widest), speed }
}

interface Sample { t: number; x: number; y: number }
/** The slope of the best straight line through some samples. */
function slope(samples: readonly Sample[], of: 'x' | 'y') {
  const n = samples.length, mt = samples.reduce((s, p) => s + p.t, 0) / n, m = samples.reduce((s, p) => s + p[of], 0) / n
  let top = 0, under = 0
  for (const p of samples) { top += (p.t - mt) * (p[of] - m); under += (p.t - mt) ** 2 }
  return under ? top / under : 0
}

/** A puck in front of a mallet, in front of a finger. */
export class Shove {
  x: number
  y = HOME
  private path: Sample[] = []
  constructor(x = 0) { this.x = x }
  /** A finger landed. */
  start(t: number) { this.path = [{ t, x: 0, y: 0 }] }
  /** It moved this far, in table widths. The puck goes by itself at the line. `gain` is for bigger screens, where fingers have further to go. */
  move(t: number, dx: number, dy: number, gain = 1): Shot | undefined {
    const last = this.path.at(-1)
    if (!last) return
    const was = { x: this.x, y: this.y }
    this.path.push({ t, x: last.x + dx, y: last.y + dy }); if (this.path.length > 60) this.path.shift()
    this.x = clamp(this.x + dx, -HALF + PUCK, HALF - PUCK); this.y = Math.max(BACK, this.y + dy)
    if (this.y < LINE) return
    // It crossed the line part of the way through this movement.
    const part = clamp((LINE - was.y) / (this.y - was.y || 1), 0, 1), at = last.t + (t - last.t) * part
    this.x = was.x + (this.x - was.x) * part; this.y = LINE
    this.path[this.path.length - 1] = { t: at, x: last.x + dx * part, y: last.y + dy * part }
    return this.let(at, gain) ?? void (this.y = LINE - 0.001)
  }
  /** The finger has gone, perhaps still moving. */
  end(t: number, gain = 1): Shot | undefined { const last = this.path.at(-1), shot = last && t - last.t < 0.05 ? this.let(last.t, gain) : undefined; this.path = []; return shot }
  private let(at: number, gain: number) {
    // The last few, and always at least two, in case a frame was dropped.
    const since = (long: number) => { const from = this.path.findLastIndex(p => p.t <= at - long); return this.path.slice(Math.max(0, from < 0 ? 0 : from)) }
    const fast = since(FEEL.look), wide = since(FEEL.aim), vx = slope(fast, 'x') * gain, vy = slope(fast, 'y') * gain
    return shot(this.x, this.y, vx, vy, Math.atan2(slope(wide, 'x'), slope(wide, 'y')))
  }
  get held() { return this.path.length > 0 }
}

/** The keyboard holds a key for longer to go harder. 0 to 1. */
export const powered = (x: number, power: number, angle: number): Shot => ({ x, y: LINE, angle, speed: speedFor(1.9 + power * 4) })
