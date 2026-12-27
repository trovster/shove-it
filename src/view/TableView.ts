import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../sim/Noise.ts'
import { RINGS, TEE, ZONES } from '../sim/Score.ts'
import type { Board } from '../sim/Score.ts'
import { HALF, LINE, LONG, RULES } from '../sim/Table.ts'
import { bumps, fabric, weave } from './Fabric.ts'
import { GUTTER, K, RAIL } from './Stage.ts'

/** Pixels in a table width, for the painted surface. Some phones can't have a picture longer than 4096. */
const DETAIL = 640
const PLANKS = ['#efb96f', '#e9ae60', '#f2c07a', '#e6a959', '#efb567', '#ebb164', '#f1bd74']
export const DEEP = -0.75
/** How wide the carpet is, in table widths. It shows on both sides while the view turns round. */
const WIDE = 5

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c }
const picture = (canvas: HTMLCanvasElement) => { const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4; return map }

/** Paints a board, in table widths. `turned` keeps the numbers upright on the screen. Both ends have the same marks, because each round is played back the other way. */
export function paint(board: Board['id'], ctx: CanvasRenderingContext2D, turned: boolean, plain = false) {
  const rink = board === 'rink', ends = (draw: (far: boolean) => void) => { for (const far of [true, false]) { ctx.save(); if (!far) { ctx.translate(0, LONG); ctx.rotate(Math.PI) } draw(far); ctx.restore() } }, line = (y: number, wide: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(-HALF, y - wide / 2, 1, wide) }
  if (rink) {
    ctx.fillStyle = '#e4eef4'; ctx.fillRect(-HALF, 0, 1, LONG)
    if (!plain) { const random = mulberry32(8); for (let i = 0; i < 2600; i++) { ctx.fillStyle = i % 2 ? 'rgb(255 255 255 / 0.7)' : 'rgb(120 160 190 / 0.16)'; ctx.beginPath(); ctx.arc(random() - 0.5, random() * LONG, 0.003 + random() * 0.006, 0, 7); ctx.fill() } }
    ends(() => { RINGS.forEach((r, i) => { ctx.fillStyle = ['#2f6fc4', '#eef5f9', '#d2403a', '#eef5f9'][i]!; ctx.beginPath(); ctx.arc(0, TEE, r, 0, 7); ctx.fill() }) })
    ends(() => line(LINE, 0.022, '#d2403a'))
    ctx.fillStyle = 'rgb(30 50 80 / 0.55)'; ctx.fillRect(-0.004, 0, 0.008, LONG); line(RULES.halfway, 0.035, '#2f6fc4')
    return
  }
  const wide = 1 / PLANKS.length
  PLANKS.forEach((color, i) => {
    const x = -HALF + i * wide
    ctx.save(); ctx.beginPath(); ctx.rect(x, 0, wide + 0.002, LONG); ctx.clip()
    ctx.fillStyle = color; ctx.fillRect(x, 0, wide + 0.002, LONG)
    if (!plain) { ctx.globalCompositeOperation = 'multiply'; ctx.translate(x, 0); ctx.rotate(Math.PI / 2); for (let y = -((i * 0.73) % 1.6); y < LONG; y += 1.6) ctx.drawImage(weave('wood'), y, -0.5 - i * 0.09, 1.6, 0.9 + i * 0.09) }
    ctx.restore()
    if (i) { ctx.fillStyle = 'rgb(140 82 30 / 0.55)'; ctx.fillRect(x - 0.002, 0, 0.004, LONG) }
  })
  const red = '#8c211c'
  ctx.font = '900 0.34px "Fraunces Variable"'; ctx.textAlign = 'center'
  ends(far => {
    for (const z of ZONES) line(z.from, 0.012, red)
    line(LINE, 0.026, '#cf2a25')
    ctx.fillStyle = red; ctx.globalAlpha = 0.85
    ZONES.forEach((z, i) => { ctx.save(); ctx.translate(0, (z.from + (ZONES[i + 1]?.from ?? LONG)) / 2); ctx.rotate((far ? 0 : Math.PI) - (turned ? Math.PI / 2 : 0)); ctx.scale(1, -1); ctx.fillText(String(z.points), 0, 0.115); ctx.restore() })
  })
}

/** A nod to the Overlook Hotel's carpet, in our own hexagons: each opens into the one below it. The same as in brand/scene.html. */
function carpet() {
  const W = 116, H = 134, k = 2, c = canvasOf(W * k, H * 1.5 * k), ctx = c.getContext('2d')!
  const hex = (x: number, y: number, s: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); for (const [a, b] of [[0, -0.5], [0.5, -0.25], [0.5, 0.25], [0, 0.5], [-0.5, 0.25], [-0.5, -0.25]] as const) ctx.lineTo(x + a * W * s, y + b * H * s); ctx.fill() }
  ctx.scale(k, k); ctx.fillStyle = '#3b120e'; ctx.fillRect(0, 0, W, H * 1.5)
  for (const [a, b] of [[0, -0.25], [1, -0.25], [0.5, 0.5], [0, 1.25], [1, 1.25]] as const) { const x = a * W, y = b * H; hex(x, y, 0.9, '#d8641f'); hex(x, y, 0.66, '#3b120e'); ctx.fillRect(x - 9, y, 18, H / 2); hex(x, y, 0.4, '#b3261f') }
  const map = picture(c); map.wrapS = map.wrapT = RepeatWrapping
  const long = LONG + 4, tile = 0.17
  map.repeat.set(WIDE / tile, long / (tile * H * 1.5 / W))
  const mesh = new Mesh(new PlaneGeometry(WIDE * K, long * K), new MeshStandardMaterial({ map, normalMap: bumps('felt', 5, 22), roughness: 1, envMapIntensity: 0 }))
  mesh.position.set(0, LONG / 2 * K, -3); mesh.receiveShadow = true
  return mesh
}

/** The table you see: the plank, its gutter and rail, the carpet, and the pools of light from a row of lamps. */
export class TableView {
  readonly root = new Group()
  private canvas = canvasOf(DETAIL, DETAIL * LONG)
  private map = picture(this.canvas)
  private top = new MeshStandardMaterial({ map: this.map, roughness: 0.36, envMapIntensity: 0.55 })
  private pit = fabric('felt', '#2b1a12', { tile: 1 })
  private shown = ''

  constructor() {
    const add = (shape: BufferGeometry, stuff: MeshStandardMaterial, cast = true) => { const m = new Mesh(shape, stuff); m.castShadow = cast; m.receiveShadow = true; this.root.add(m); return m }
    const box = (x: number, y: number, X: number, Y: number, z: number, Z: number) => { const g = new BoxGeometry((X - x) * K, (Y - y) * K, Z - z).translate((x + X) / 2 * K, (y + Y) / 2 * K, (z + Z) / 2), at = g.attributes.position!, uv = g.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getY(i) / 9, at.getX(i) / 5); return g }
    add(box(-HALF, 0, HALF, LONG, DEEP, -0.02), fabric('wood', '#8a5426'))
    const top = add(new PlaneGeometry(K, LONG * K), this.top, false); top.position.y = LONG / 2 * K
    const o = GUTTER, w = GUTTER + RAIL, wood = fabric('wood', '#7a3c1a', { roughness: 0.4 })
    add(box(-HALF - o, -o, HALF + o, LONG + o, DEEP - 0.1, DEEP), this.pit, false)
    add(mergeGeometries([box(-HALF - w, -w, -HALF - o, LONG + w, -2.4, 0.3), box(HALF + o, -w, HALF + w, LONG + w, -2.4, 0.3), box(-HALF - o, -w, HALF + o, -o, -2.4, 0.3), box(-HALF - o, LONG + o, HALF + o, LONG + w, -2.4, 0.3)])!, wood)
    this.root.add(carpet(), this.pools())
  }
  /** One lamp after another. It is dark in between, over everything. */
  private pools() {
    const long = LONG + 4, s = 44, c = canvasOf(s * WIDE, s * long), ctx = c.getContext('2d')!
    ctx.setTransform(s, 0, 0, s, s * WIDE / 2, 0); ctx.fillStyle = 'rgb(20 8 4 / 0.62)'; ctx.fillRect(-WIDE / 2, 0, WIDE, long)
    ctx.globalCompositeOperation = 'destination-out'
    for (const y of [0.55, 2.2, 3.85, 5.5]) { const from = long - (y + 2), light = ctx.createRadialGradient(0, from, 0.15, 0, from, 1.25); light.addColorStop(0, 'rgb(0 0 0 / 1)'); light.addColorStop(0.5, 'rgb(0 0 0 / 0.7)'); light.addColorStop(1, 'rgb(0 0 0 / 0)'); ctx.fillStyle = light; ctx.fillRect(-2, from - 1.3, 4, 2.6) }
    const mesh = new Mesh(new PlaneGeometry(WIDE * K, long * K), new MeshBasicMaterial({ map: picture(c), transparent: true, depthWrite: false, depthTest: false }))
    mesh.position.set(0, LONG / 2 * K, 1.2); mesh.renderOrder = 5
    return mesh
  }
  /** Turns the whole room round, about the middle of the table. */
  turn(over: boolean) { const { root } = this; root.rotation.z = over ? Math.PI : 0; root.position.y = over ? LONG * K : 0 }
  show(board: Board['id'], turned: boolean) {
    if (this.shown === board + turned) return
    this.shown = board + turned
    const ctx = this.canvas.getContext('2d')!; ctx.setTransform(DETAIL, 0, 0, -DETAIL, DETAIL / 2, DETAIL * LONG)
    paint(board, ctx, turned); this.map.needsUpdate = true
    const rink = board === 'rink'; this.top.roughness = rink ? 0.2 : 0.36; this.pit.color.set(rink ? '#1d3558' : '#2b1a12')
  }
}
