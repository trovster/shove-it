import type { World } from './view/Stage.ts'

interface Does {
  down: (t: number, at: World) => void; drag: (t: number, by: World, at: World) => void; up: (t: number) => void
  /** Which way on the table a way on the screen is. */
  way: (screen: World) => World
  /** The key for power was let go of. */
  shove: () => void; cancel: () => void; pause: () => void; mute: () => void; touched: () => void
}
const [LEFT, RIGHT, UP, DOWN] = [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]
const KEYS: Record<string, World> = { ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT, ArrowUp: UP, KeyW: UP, ArrowDown: DOWN, KeyS: DOWN }

/** Fingers, the mouse and the keyboard. Times are in seconds, and distances in pixels, with y going up. */
export class Input {
  private held = new Set<string>()
  private finger?: { id: number; x: number; y: number }
  private controller = new AbortController()

  private way: Does['way']

  constructor(surface: HTMLElement, on: Does) {
    this.way = on.way
    const { signal } = this.controller
    surface.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') on.touched()
      if (this.finger || e.button || (e.target as Element).closest('button')) return
      this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; on.down(e.timeStamp / 1000, { x: e.clientX, y: e.clientY })
    }, { signal })
    const move = (e: PointerEvent) => { const f = this.finger; if (f?.id !== e.pointerId || e.clientX === f.x && e.clientY === f.y) return; on.drag(e.timeStamp / 1000, { x: e.clientX - f.x, y: f.y - e.clientY }, { x: e.clientX, y: e.clientY }); f.x = e.clientX; f.y = e.clientY }
    addEventListener('pointermove', move, { signal })
    const up = (e: PointerEvent) => { if (this.finger?.id !== e.pointerId) return; if (e.type === 'pointerup') { move(e); on.up(e.timeStamp / 1000) } else on.cancel(); this.finger = undefined }
    addEventListener('pointerup', up, { signal }); addEventListener('pointercancel', up, { signal })
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'Escape' && this.power) { this.held.clear(); on.cancel() }
      else if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) on.pause() } else if (e.code === 'KeyM') { if (!e.repeat) on.mute() } else if (KEYS[e.code] && !e.repeat) this.held.add(e.code)
    }, { signal })
    addEventListener('keyup', e => { const was = this.power; this.held.delete(e.code); if (was && !this.power) on.shove() }, { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
  }
  private get ways() { return [...this.held].map(k => this.way(KEYS[k]!)) }
  /** Which way across the table the keys push. */
  get sideways() { return this.ways.reduce((sum, w) => sum + w.x, 0) }
  /** Whether the arrow that points down the table is held. */
  get power() { return this.ways.some(w => w.y > 0) }
  clear() { this.held.clear(); this.finger = undefined }
  dispose() { this.controller.abort() }
}
