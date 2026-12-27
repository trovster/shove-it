import assert from 'node:assert/strict'
import test from 'node:test'
import { mulberry32 } from '../src/sim/Noise.ts'
import { LINE, PUCK, RULES, Table, speedFor } from '../src/sim/Table.ts'

const slide = (t, each) => { let n = 0; while (t.moving) { assert.ok(++n < 120 * 30, 'it never ends'); const c = []; t.step(c); each?.(c) } return n / 120 }
const put = (t, i, x, y, vx = 0, vy = 0) => Object.assign(t.pucks[i], { x, y, vx, vy, state: 'on' })

test('a shove stops where it should', () => { const t = new Table(); put(t, 0, 0, LINE, 0, speedFor(4)); const s = slide(t); assert.ok(Math.abs(t.pucks[0].y - LINE - 4) < 0.02, t.pucks[0].y); assert.ok(s > 2 && s < 3.5, `${s} seconds`) })
test('nothing passes through anything at top speed, and nothing speeds up by itself', () => {
  const random = mulberry32(4)
  for (let i = 0; i < 400; i++) {
    const t = new Table(); put(t, 0, 0, 1, (random() - 0.5) * 0.02, 6); put(t, 1, (random() - 0.5) * 0.1, 3 + random())
    let hit = false, energy = Infinity
    slide(t, c => { hit ||= c.some(e => e.type === 'hit'); const now = t.pucks.reduce((s, p) => s + p.vx ** 2 + p.vy ** 2, 0); assert.ok(now <= energy + 1e-9, 'it sped up'); energy = now; const [a, b] = t.pucks; if (a.state === 'on' && b.state === 'on') assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > PUCK * 1.9) })
    assert.ok(hit, 'it went through')
  }
})
test('a puck falls when its middle is over the edge', () => { const t = new Table(); put(t, 0, 0.44, 3, 0.6, 0); const all = []; slide(t, c => all.push(...c)); assert.equal(t.pucks[0].state, 'off'); assert.equal(all[0].type, 'fall') })
test('knocks are passed on', () => { const t = new Table(); put(t, 0, 0, 1, 0, 3); put(t, 1, 0, 3); slide(t); assert.ok(t.pucks[1].y > 4 && t.pucks[0].y < 3.2); assert.ok(RULES.bounce < 1) })
