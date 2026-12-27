import { CapsuleGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../sim/Noise.ts'
import { PUCK } from '../sim/Table.ts'
import { K } from './Stage.ts'

export const RED = '#d9302a', BLUE = '#1f63cc'
/** How big a mallet is. */
export const MALLET = 0.115
const CREAM = new MeshStandardMaterial({ color: '#fff1d6', roughness: 0.4 })
const EYE = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.12 })
const PUPIL = new MeshStandardMaterial({ color: '#12141a', roughness: 0.25 })
/** How far down Easy's eyelids are. */
const SLEEPY = 0.42
const turned = (points: [number, number][], steps = 48) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)).reverse(), steps).rotateX(Math.PI / 2)
/** Everything of one material that moves together is one mesh. Only the outlines cast shadows, because each one that does is drawn twice. */
const part = (shapes: BufferGeometry[], material: Material, cast = false) => { const m = new Mesh(mergeGeometries(shapes)!, material); m.castShadow = cast; m.receiveShadow = true; return m }

export type Mood = 'easy' | 'medium' | 'hard'
interface Eye { x: number; pupil: Mesh; px: number; py: number; vx: number; vy: number }

/** A plastic mallet, with googly eyes on top. */
export class MalletView {
  readonly root = new Group()
  /** Turns to stay upright on the screen. */
  private face = new Group()
  private eyes: Eye[]
  private lids: Mesh
  /** How far down the eyelids are: 0 is right up out of sight, and 1 is shut. */
  private shut = 0
  private brow: Mesh
  private was = { x: 0, y: 0, vx: 0, vy: 0 }
  private wobble = 0
  private time = 0
  private dizzy = 0
  private blink = 2 + Math.random() * 3
  private mood: Mood = 'medium'

  constructor(color: string) {
    const r = 0.8, plastic = new MeshStandardMaterial({ color, roughness: 0.3 })
    this.root.add(part([turned([[0, 0.5], [r * 0.3, 0.5], [r * 0.4, 0.44], [r * 0.44, 0.3], [r * 0.5, 0.17], [r * 0.66, 0.15], [r * 0.74, 0.26], [r * 0.8, 0.34]]), turned([[r * 0.92, 0.33], [r * 0.98, 0.27], [r, 0.2], [r, 0.03]])], plastic, true))
    this.root.add(part([turned([[r * 0.78, 0.3], [r * 0.81, 0.36], [r * 0.9, 0.36], [r * 0.93, 0.3]])], CREAM))
    const size = 0.31, dot = new SphereGeometry(size * 0.47, 18, 10).scale(1, 1, 0.35), both = (shape: (x: number) => BufferGeometry) => [-0.3, 0.3].map(shape)
    this.face.add(part(both(x => new SphereGeometry(size, 24, 14).scale(1, 1, 0.62).translate(x, 0, 0.5)), EYE, true), part(both(x => new TorusGeometry(size * 0.97, 0.035, 8, 28).translate(x, 0, 0.52)), plastic))
    // Half a ball over each eye, which turns to open and shut. The flattening is outside the turning, or they'd be the wrong shape.
    const flat = new Group(); flat.position.z = 0.5; flat.scale.z = 0.72; this.face.add(flat)
    this.lids = part(both(x => new SphereGeometry(size * 1.06, 28, 14, 0, Math.PI).translate(x, 0, 0)), new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.82), roughness: 0.34 })); flat.add(this.lids)
    this.eyes = [-1, 1].map(s => {
      const pupil = part([dot], PUPIL); this.face.add(pupil)
      return { x: s * 0.3, pupil, px: 0, py: 0, vx: 0, vy: 0 }
    })
    // One eyebrow, right across.
    const hair = new MeshStandardMaterial({ color: '#17130f', roughness: 0.9 })
    this.brow = part([-1, 1].map(s => new CapsuleGeometry(0.075, 0.5, 4, 10).rotateZ(Math.PI / 2 + s * 0.42).translate(s * 0.27, 0.27, 0.78)), hair, true)
    this.face.add(this.brow); this.root.add(this.face)
    this.root.scale.setScalar(MALLET * K / r); this.look('medium')
  }
  /** Easy's eyes are half shut, Medium's are wide and Hard's have an eyebrow. */
  look(mood: Mood) { this.mood = mood; this.brow.visible = mood === 'hard' }
  /** The table moved under it, or something hit it. */
  shake(much: number) { this.wobble = Math.max(this.wobble, much) }
  /** Its eyes go round and round. */
  spin(seconds: number) { this.dizzy = seconds }

  /** `at` is where to look, in table widths. */
  update(x: number, y: number, at: { x: number; y: number }, turnedQuarter: boolean, dt: number, calm = false) {
    const { root, face, was } = this
    this.time += dt
    root.position.set(x * K, y * K, 0.03); face.rotation.z = turnedQuarter ? -Math.PI / 2 : 0
    this.wobble *= Math.exp(-dt * 3.2)
    const w = calm ? 0 : this.wobble
    root.rotation.set(Math.sin(this.time * 19) * w * 0.35, Math.cos(this.time * 16) * w * 0.35, 0)
    if (!dt) return
    const vx = (x - was.x) / dt, vy = (y - was.y) / dt, ax = clamp((vx - was.vx) / dt, -60, 60), ay = clamp((vy - was.vy) / dt, -60, 60)
    this.was = { x, y, vx, vy }
    this.dizzy = Math.max(0, this.dizzy - dt)
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 4
    const { px: dx, py: dy } = local(at.x * K - x * K, at.y * K - y * K, turnedQuarter), push = local(ax, ay, turnedQuarter), reach = 0.15
    this.eyes.forEach((e, i) => {
      // Each eye looks for itself, so they cross when the puck is close.
      const ex = dx - e.x, d = Math.hypot(ex, dy) || 1, far = reach * Math.min(1, d / 1.1)
      let tx = ex / d * far, ty = dy / d * far
      if (this.dizzy && !calm) { const a = this.time * (i ? 15 : -13) + i * 2; tx = Math.cos(a) * reach; ty = Math.sin(a) * reach }
      // Loose in there: a spring pulls them round, and they are thrown about as the mallet moves.
      e.vx += ((tx - e.px) * 190 - e.vx * 13 - push.px * 0.035) * dt; e.vy += ((ty - e.py) * 190 - e.vy * 13 - push.py * 0.035) * dt
      e.px += e.vx * dt; e.py += e.vy * dt
      const out = Math.hypot(e.px, e.py); if (out > reach) { e.px *= reach / out; e.py *= reach / out; e.vx *= 0.3; e.vy *= 0.3 }
      e.pupil.position.set(e.x + e.px, e.py, 0.5 + 0.192 * Math.sqrt(Math.max(0.2, 1 - (e.px ** 2 + e.py ** 2) / 0.14)))
    })
    const to = this.blink < 0 ? 1 : this.mood === 'easy' && !this.dizzy ? SLEEPY : 0
    this.shut += (to - this.shut) * Math.min(1, dt * 28)
    this.lids.visible = this.shut > 0.04; this.lids.rotation.x = (this.shut - 1) * Math.PI
  }
}
const local = (x: number, y: number, turnedQuarter: boolean) => turnedQuarter ? { px: -y, py: x } : { px: x, py: y }

const tinted = (g: BufferGeometry, color: string) => { const c = new Color(color), n = g.attributes.position!.count; return g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]!), 3)) }
const SHINY = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28 })
const STEEL = new MeshStandardMaterial({ color: '#d5dae3', metalness: 0.85, roughness: 0.3, envMapIntensity: 2 }), GRANITE = new MeshStandardMaterial({ color: '#8d9299', roughness: 0.4 })
const EYES = { x: 0.31, y: 0.07, r: 0.31 }

/** A steel puck with a coloured cap, or a granite one with a handle. They have the same googly eyes. */
export class PuckView {
  readonly root = new Group()
  private face = new Group()
  private pupils: Mesh
  private lids: Mesh
  private worry: Mesh
  private eye = { x: 0, y: 0, vx: 0, vy: 0 }
  private shut = 0
  private blink = Math.random() * 4
  constructor(color: string, granite: boolean) {
    const r = PUCK * K, { x, y } = EYES, both = (shape: (s: number) => BufferGeometry) => [-1, 1].map(shape), dark = `#${new Color(color).multiplyScalar(0.8).getHexString()}`
    this.root.add(part([turned([[0, 0.3], [r * 0.8, 0.3], [r * 0.86, 0.36], [r * 0.94, 0.35], [r, 0.27], [r, 0.03]])], granite ? GRANITE : STEEL, true))
    const cap = [tinted(turned([[0, 0.42], [r * 0.7, 0.42], [r * 0.77, 0.38], [r * 0.79, 0.3]]), color), ...both(s => tinted(new SphereGeometry(EYES.r, 20, 12).scale(1, 1, 0.6).translate(s * x, y, 0.42), '#ffffff')), ...both(s => tinted(new TorusGeometry(EYES.r * 0.98, 0.03, 6, 24).translate(s * x, y, 0.44), dark))]
    // The handle is where a mouth would be.
    if (granite) cap.push(tinted(new CapsuleGeometry(0.085, 0.62, 4, 10).rotateZ(Math.PI / 2).translate(0, -0.46, 0.62), dark))
    this.face.add(part(cap, SHINY))
    this.pupils = part(both(s => new SphereGeometry(EYES.r * 0.5, 14, 8).scale(1, 1, 0.35).translate(s * x, y, 0.6)), PUPIL)
    const flat = new Group(); flat.position.set(0, y, 0.42); flat.scale.z = 0.72
    this.lids = part(both(s => new SphereGeometry(EYES.r * 1.06, 20, 10, 0, Math.PI).translate(s * x, 0, 0)), new MeshStandardMaterial({ color: dark, roughness: 0.34 })); flat.add(this.lids)
    const mouth = new CatmullRomCurve3([[-0.24, -0.5], [-0.12, -0.41], [0, -0.5], [0.12, -0.41], [0.24, -0.5]].map(([a, b]) => new Vector3(a, b, 0.5)))
    this.worry = part([...both(s => tinted(new CapsuleGeometry(0.055, 0.3, 4, 8).rotateZ(Math.PI / 2 - s * 0.45).translate(s * 0.34, 0.47, 0.66), '#17130f')), ...(granite ? [] : [tinted(new TubeGeometry(mouth, 20, 0.045, 6), '#17130f')]), tinted(new SphereGeometry(0.13, 12, 8).scale(0.8, 1.3, 0.5).translate(-0.72, 0.25, 0.6), '#a9dcf7')], SHINY)
    this.face.add(this.pupils, flat, this.worry); this.root.add(this.face)
  }
  /** `at` is where to look, or nothing for straight up at you. */
  update(x: number, y: number, z: number, { at, worried = false, wince = false, tilt = { x: 0, y: 0 }, turned: quarter, dt }: { at?: { x: number; y: number }; worried?: boolean; wince?: boolean; tilt?: { x: number; y: number }; turned: boolean; dt: number }) {
    const { eye } = this, to = at ? local(at.x - x, at.y - y, quarter) : { px: 0, py: 0 }, d = Math.hypot(to.px, to.py) || 1, far = 0.13 * Math.min(1, d / 0.12)
    this.root.position.set(x * K, y * K, z); this.root.children[0]!.castShadow = z > -0.3 // not down in the gutter
    this.root.rotation.set(-tilt.y, tilt.x, 0); this.face.rotation.z = quarter ? -Math.PI / 2 : 0
    eye.vx += ((to.px / d * far - eye.x) * 190 - eye.vx * 13) * dt; eye.vy += ((to.py / d * far - eye.y) * 190 - eye.vy * 13) * dt
    eye.x = clamp(eye.x + eye.vx * dt, -0.15, 0.15); eye.y = clamp(eye.y + eye.vy * dt, -0.15, 0.15); this.pupils.position.set(eye.x, eye.y, 0)
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 5
    this.shut += ((wince ? 0.85 : this.blink < 0 ? 1 : 0) - this.shut) * Math.min(1, dt * 28)
    this.lids.visible = this.shut > 0.04; this.lids.rotation.x = (this.shut - 1) * Math.PI; this.worry.visible = worried
  }
}
