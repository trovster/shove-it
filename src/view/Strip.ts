import type { Board } from '../sim/Score.ts'
import { LONG, PUCK } from '../sim/Table.ts'
import type { Puck } from '../sim/Table.ts'
import { BLUE, RED } from './Pieces.ts'
import { paint } from './TableView.ts'

/** Pixels in a table width. */
const S = 96

/** The whole table, small, down the side. */
export class Strip {
  private ctx: CanvasRenderingContext2D
  private board = document.createElement('canvas')
  private shown = ''
  constructor(canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d')! }
  draw(board: Board['id'], turned: boolean, flipped: boolean, pucks: readonly Puck[], from: number, to: number) {
    const { ctx, board: back } = this, { canvas } = ctx, w = (turned ? LONG : 1) * S, h = (turned ? 1 : LONG) * S
    // Along is up in portrait, and left in landscape.
    const place = (c: CanvasRenderingContext2D) => turned ? c.setTransform(0, -S, -S, 0, w, h / 2) : c.setTransform(S, 0, 0, -S, w / 2, h)
    if (this.shown !== board + turned) {
      this.shown = board + turned; back.width = canvas.width = w; back.height = canvas.height = h
      const c = back.getContext('2d')!; place(c); paint(board, c, turned, true)
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(back, 0, 0); place(ctx)
    if (flipped) { ctx.translate(0, LONG); ctx.rotate(Math.PI) }
    ctx.fillStyle = 'rgb(30 12 6 / 0.42)'; ctx.fillRect(-0.5, 0, 1, Math.max(0, from)); ctx.fillRect(-0.5, to, 1, Math.max(0, LONG - to))
    for (const p of pucks) if (p.state === 'on' || p.state === 'hand') { ctx.beginPath(); ctx.arc(p.x, p.y, PUCK * 1.25, 0, 7); ctx.fillStyle = p.side ? RED : BLUE; ctx.fill(); ctx.lineWidth = 0.05; ctx.strokeStyle = '#fff'; ctx.stroke() }
  }
}
