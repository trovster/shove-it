import { BackSide, BoxGeometry, Color, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PMREMGenerator, PerspectiveCamera, Scene, SpotLight, WebGLRenderer } from 'three'
import { LONG } from '../sim/Table.ts'

export interface World { x: number; y: number }
/** Everything in the scene is ten times the size of the rules' table widths, so that a puck is two units across. */
export const K = 10
/** What goes round the table, in table widths: the gutter, its rail, and how much of the carpet always shows. */
export const GUTTER = 0.2, RAIL = 0.05, CARPET = 0.11
export const AROUND = GUTTER + RAIL + CARPET
const SLOPE = Math.tan(12 * Math.PI / 180)

/** The renderer, a lamp that goes along with the camera, and the camera, which looks straight down. */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(24, 1, 5, 300)
  readonly lamp = new SpotLight('#fff4e0', 3.2, 0, 0.72, 1, 0)
  width = 1
  height = 1
  /** Pixels in a table width, and where the middle of the view is on the screen. */
  scale = 1
  middle = { x: 0, y: 0 }
  /** How far along the table the camera is, and how much of it shows. */
  focus = 0
  sees = 1
  /** In landscape the table is turned a quarter, with your end on the right. */
  turned = false
  /** Every other round is played back the other way, from the top or the left. */
  flipped = false
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = { time: 0, frames: 0 }

  constructor(canvas: HTMLCanvasElement, room: string) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    const r = this.renderer, { lamp, scene } = this
    r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap
    lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -0.0008; lamp.shadow.normalBias = 0.03
    lamp.shadow.camera.near = 12; lamp.shadow.camera.far = 50
    scene.background = new Color(room)
    scene.add(lamp, lamp.target, new HemisphereLight('#fff0dc', '#8a7a6c', 1.1))
    // What shiny things reflect: a dark room, a bright shade over the table and two windows.
    const around = new Scene(), box = (w: number, h: number, d: number, x: number, y: number, z: number, light: number) => { const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial()); (m.material as MeshBasicMaterial).color.set('#fff0d8').multiplyScalar(light); m.position.set(x, y, z); around.add(m) }
    around.add(new Mesh(new BoxGeometry(40, 40, 40), new MeshBasicMaterial({ color: '#4a3a30', side: BackSide })))
    box(9, 3, 0.5, -6, 8, 15, 7); box(3, 9, 0.5, 9, -3, 14, 3); box(14, 14, 0.5, 0, 0, 19, 0.9)
    const generator = new PMREMGenerator(r)
    scene.environment = generator.fromScene(around, 0.02).texture; scene.environmentIntensity = 0.5
    generator.dispose()
  }

  /** Call it every frame: `zoom` and `shift` (in pixels) move the table about. */
  fit(width: number, height: number, zoom: number, shift: World) {
    if (width !== this.width || height !== this.height) { this.width = width; this.height = height; this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false) }
    const turned = width > height, long = Math.max(width, height), short = Math.min(width, height)
    this.turned = turned
    this.scale = Math.min(short / (1 + AROUND * 2), long / 2.35) * zoom; this.sees = long / this.scale
    this.middle = { x: width / 2 + shift.x, y: height / 2 + shift.y }
    const { camera, lamp } = this, y = this.focus * K
    camera.position.set(0, y, height / this.scale * K / 2 / SLOPE); camera.up.set(Math.sin(this.angle), Math.cos(this.angle), 0); camera.lookAt(0, y, 0)
    camera.aspect = width / height
    camera.setViewOffset(width, height, -shift.x, -shift.y, width, height)
    // The lamp hangs towards the top left of the screen.
    const sin = Math.sin(this.angle), cos = Math.cos(this.angle)
    lamp.position.set(6 * sin - 7 * cos, y + 7 * sin + 6 * cos, 25); lamp.target.position.set(0, y, 0)
  }
  /** How far round the camera is, clockwise. */
  get angle() { return (this.flipped ? Math.PI : 0) + (this.turned ? Math.PI / 2 : 0) }
  /** Where the camera goes to see each end. */
  get near() { return Math.min(LONG / 2, this.sees / 2 - AROUND) }
  get far() { return Math.max(LONG / 2, LONG + AROUND - this.sees / 2) }
  /** Turns a direction on the screen (y is up) into one on the table. */
  world({ x, y }: World): World { const [a, b] = this.turned ? [y, -x] : [x, y]; return this.flipped ? { x: -a, y: -b } : { x: a, y: b } }
  /** Where on the table a place on the screen is. */
  fromScreen({ x, y }: World): World { const { middle: m, scale: s } = this, at = this.world({ x: (x - m.x) / s, y: (m.y - y) / s }); return { x: at.x, y: at.y + this.focus } }
  toScreen(x: number, y: number): World { const { middle: m } = this, s = this.flipped ? -this.scale : this.scale, along = y - this.focus; return this.turned ? { x: m.x - along * s, y: m.y - x * s } : { x: m.x + x * s, y: m.y - along * s } }

  render() { this.renderer.render(this.scene, this.camera) }

  /** Draws fewer pixels if this device can't keep up. */
  pace(ms: number) {
    if (ms > 200) return
    this.slow.time += ms; this.slow.frames++
    if (this.slow.time < 2500) return
    const average = this.slow.time / this.slow.frames, { lamp } = this
    this.slow = { time: 0, frames: 0 }
    if (average > 21 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.35); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(this.width, this.height, false) }
    else if (average > 26 && lamp.shadow.mapSize.x > 1024) { lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.map?.dispose(); lamp.shadow.map = null }
  }
  dispose() { this.renderer.dispose() }
}
