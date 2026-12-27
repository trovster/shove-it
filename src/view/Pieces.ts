import { CapsuleGeometry, CatmullRomCurve3, Color, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshStandardMaterial, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../sim/Noise.ts'
import { PUCK } from '../sim/Table.ts'
import { K } from './Stage.ts'

export const RED = '#d9302a', BLUE = '#1f63cc'
const CREAM = new MeshStandardMaterial({ color: '#fff1d6', roughness: 0.4 })
const PUPIL = new MeshStandardMaterial({ transparent: true, color: '#12141a', roughness: 0.25 })
const turned = (points: [number, number][], steps = 48) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)).reverse(), steps).rotateX(Math.PI / 2)
/** Everything of one material that moves together is one mesh. Only the outlines cast shadows, because each one that does is drawn twice. */
const part = (shapes: BufferGeometry[], material: Material, cast = false) => { const m = new Mesh(mergeGeometries(shapes)!, material); m.castShadow = cast; m.receiveShadow = true; return m }

/** The puck that a pusher holds is at the middle of it. How far out it grips, how far round each side (in radians), and how far back it goes. */
const GRIP = PUCK * K * 1.05, REACH = 1.25, BEHIND = 2.05
/** From above: a curve that fits the back of the puck, two round ends, and a body behind. With `pad`, only a strip of that along the curve. */
function clasp(pad = 0) {
  // The strip stands a little proud of the body, or they'd flicker.
  const s = new Shape(), a = REACH - Math.PI / 2, near = GRIP + (pad ? 0 : 0.05), far = GRIP + (pad || 0.34), mid = (near + far) / 2, cap = (far - near) / 2, x = Math.cos(a), y = Math.sin(a)
  s.absarc(0, 0, near, -Math.PI - a, a, false); s.absarc(x * mid, y * mid, cap, a + Math.PI, a, true)
  if (pad) s.absarc(0, 0, far, a, -Math.PI - a, true)
  else { s.bezierCurveTo(x * far + y * 0.7, y * far - x * 0.7, 1.5, -BEHIND, 0, -BEHIND); s.bezierCurveTo(-1.5, -BEHIND, -x * far - y * 0.7, y * far - x * 0.7, -x * far, y * far) }
  s.absarc(-x * mid, y * mid, cap, -Math.PI - a, -2 * Math.PI - a, true)
  return s
}
const slab = (shape: Shape, top: number, round: number) => toCreasedNormals(new ExtrudeGeometry(shape, { depth: top - round * 2, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 5, curveSegments: 32 }).translate(0, 0, round), 0.7)

/** A plastic pusher, which holds the back of the puck. The pucks are the ones with faces. */
export const pusher = (color: string) => new Group().add(part([slab(clasp(), 0.52, 0.13)], new MeshStandardMaterial({ color, roughness: 0.3 }), true), part([slab(clasp(0.13), 0.58, 0.05)], CREAM))
/** A direction on the table, as it is on the screen. */
const local = (x: number, y: number, angle: number) => ({ px: x * Math.cos(angle) - y * Math.sin(angle), py: x * Math.sin(angle) + y * Math.cos(angle) })

const tinted = (g: BufferGeometry, color: string) => { const c = new Color(color), n = g.attributes.position!.count; return g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]!), 3)) }
const SHINY = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, transparent: true })
const STEEL = new MeshStandardMaterial({ transparent: true, color: '#d5dae3', metalness: 0.85, roughness: 0.3, envMapIntensity: 2 }), GRANITE = new MeshStandardMaterial({ transparent: true, color: '#8d9299', roughness: 0.4 })
const EYES = { x: 0.31, y: 0.07, r: 0.31 }

/** A steel puck with a coloured cap, or a granite one with a handle. Both have googly eyes. */
export class PuckView {
  readonly root = new Group()
  private face = new Group()
  private pupils: Mesh
  private lids: Mesh
  private worry: Mesh
  private eye = { x: 0, y: 0, vx: 0, vy: 0 }
  private shut = 0
  private blink = Math.random() * 4
  /** Each puck fades by itself, so it has its own of everything. */
  private stuff: Material[]
  private solid = 1
  constructor(color: string, granite: boolean) {
    const body = (granite ? GRANITE : STEEL).clone(), shiny = SHINY.clone(), black = PUPIL.clone(), r = PUCK * K, { x, y } = EYES, both = (shape: (s: number) => BufferGeometry) => [-1, 1].map(shape), dark = `#${new Color(color).multiplyScalar(0.8).getHexString()}`
    this.root.add(part([turned([[0, 0.3], [r * 0.8, 0.3], [r * 0.86, 0.36], [r * 0.94, 0.35], [r, 0.27], [r, 0.03]])], body, true))
    const cap = [tinted(turned([[0, 0.42], [r * 0.7, 0.42], [r * 0.77, 0.38], [r * 0.79, 0.3]]), color), ...both(s => tinted(new SphereGeometry(EYES.r, 20, 12).scale(1, 1, 0.6).translate(s * x, y, 0.42), '#ffffff')), ...both(s => tinted(new TorusGeometry(EYES.r * 0.98, 0.03, 6, 24).translate(s * x, y, 0.44), dark))]
    // The handle is where a mouth would be.
    if (granite) cap.push(tinted(new CapsuleGeometry(0.085, 0.62, 4, 10).rotateZ(Math.PI / 2).translate(0, -0.46, 0.62), dark))
    this.face.add(part(cap, shiny))
    this.pupils = part(both(s => new SphereGeometry(EYES.r * 0.5, 14, 8).scale(1, 1, 0.35).translate(s * x, y, 0.6)), black)
    const flat = new Group(); flat.position.set(0, y, 0.42); flat.scale.z = 0.72
    const lid = new MeshStandardMaterial({ color: dark, roughness: 0.34, transparent: true }); this.stuff = [body, shiny, black, lid]
    this.lids = part(both(s => new SphereGeometry(EYES.r * 1.06, 20, 10, 0, Math.PI).translate(s * x, 0, 0)), lid); flat.add(this.lids)
    const mouth = new CatmullRomCurve3([[-0.24, -0.5], [-0.12, -0.41], [0, -0.5], [0.12, -0.41], [0.24, -0.5]].map(([a, b]) => new Vector3(a, b, 0.5)))
    this.worry = part([...both(s => tinted(new CapsuleGeometry(0.055, 0.3, 4, 8).rotateZ(Math.PI / 2 - s * 0.45).translate(s * 0.34, 0.47, 0.66), '#17130f')), ...(granite ? [] : [tinted(new TubeGeometry(mouth, 20, 0.045, 6), '#17130f')]), tinted(new SphereGeometry(0.13, 12, 8).scale(0.8, 1.3, 0.5).translate(-0.72, 0.25, 0.6), '#a9dcf7')], shiny)
    this.face.add(this.pupils, flat, this.worry); this.root.add(this.face)
  }
  /** `at` is where to look, or nothing for straight up at you. `hop` is how far up it has bounced, from 0 to 1, and `twist` how far round it has shaken. */
  update(x: number, y: number, z: number, { at, worried = false, wince = false, tilt = { x: 0, y: 0 }, faded = false, hop = 0, twist = 0, angle, dt }: { at?: { x: number; y: number }; worried?: boolean; wince?: boolean; tilt?: { x: number; y: number }; faded?: boolean; hop?: number; twist?: number; angle: number; dt: number }) {
    const { eye } = this, to = at ? local(at.x - x, at.y - y, angle) : { px: 0, py: 0 }, d = Math.hypot(to.px, to.py) || 1, far = 0.13 * Math.min(1, d / 0.12)
    this.solid += ((faded ? 0.28 : 1) - this.solid) * Math.min(1, dt * 7); for (const m of this.stuff) m.opacity = this.solid
    this.root.position.set(x * K, y * K, z + hop); this.root.scale.setScalar(1 + hop * 0.2); this.root.children[0]!.castShadow = z > -0.3 && this.solid > 0.6 // not down in the gutter
    this.root.rotation.set(-tilt.y, tilt.x, twist); this.face.rotation.z = -angle
    eye.vx += ((to.px / d * far - eye.x) * 190 - eye.vx * 13) * dt; eye.vy += ((to.py / d * far - eye.y) * 190 - eye.vy * 13) * dt
    eye.x = clamp(eye.x + eye.vx * dt, -0.15, 0.15); eye.y = clamp(eye.y + eye.vy * dt, -0.15, 0.15); this.pupils.position.set(eye.x, eye.y, 0)
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 5
    this.shut += ((wince ? 0.85 : this.blink < 0 ? 1 : 0) - this.shut) * Math.min(1, dt * 28)
    this.lids.visible = this.shut > 0.04; this.lids.rotation.x = (this.shut - 1) * Math.PI; this.worry.visible = worried
  }
}
