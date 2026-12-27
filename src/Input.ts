import type { World } from './view/Stage.ts'

interface Does {
  down: (t: number) => void; drag: (t: number, by: World) => void; up: (t: number) => void
  /** Up was let go of. */
  shove: () => void; cancel: () => void; pause: () => void; mute: () => void; touched: () => void
}
const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1] }

/** Fingers, the mouse and the keyboard. Times are in seconds, and distances in pixels, with y going up. */
export class Input {
  private held = new Set<string>()
  private finger?: { id: number; x: number; y: number }
  private controller = new AbortController()

  constructor(surface: HTMLElement, on: Does) {
    const { signal } = this.controller
    surface.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') on.touched()
      if (this.finger || e.button || (e.target as Element).closest('button')) return
      this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; on.down(e.timeStamp / 1000)
    }, { signal })
    const move = (e: PointerEvent) => { const f = this.finger; if (f?.id !== e.pointerId || e.clientX === f.x && e.clientY === f.y) return; on.drag(e.timeStamp / 1000, { x: e.clientX - f.x, y: f.y - e.clientY }); f.x = e.clientX; f.y = e.clientY }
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
  /** Which way left and right push, on the screen. */
  get sideways() { let x = 0; for (const k of this.held) x += KEYS[k]![0]; return x }
  /** Whether up is held. */
  get power() { return this.held.has('ArrowUp') || this.held.has('KeyW') }
  clear() { this.held.clear(); this.finger = undefined }
  dispose() { this.controller.abort() }
}
