import assert from 'node:assert/strict'
import test from 'node:test'
import { FEEL, Shove, powered } from '../src/sim/Shove.ts'
import { LINE, RULES } from '../src/sim/Table.ts'

/** A finger that pulls back, then speeds up to `v`, sampled this often. `drop` loses one of its moves. */
function finger(v, { every = 60, angle = 0, drop, gain, lift } = {}) {
  const at = t => t < 0.25 ? -0.12 * Math.sin(t / 0.25 * Math.PI / 2) : -0.12 + (t < 0.35 ? v * (t - 0.25) ** 2 / 0.2 : v * 0.05 + v * (t - 0.35))
  const s = new Shove(); s.start(0)
  let last = 0
  for (let i = 1; i < every * 3; i++) { if (i === drop) continue; const t = i / every, y = at(t), shot = s.move(t, (y - last) * Math.tan(angle), y - last, gain); last = y; if (shot) return shot; if (lift && t > lift) return s.end(t, gain) }
}
const near = (a, b, by, what) => assert.ok(Math.abs(a / b - 1) < by, `${what}: ${a} is not ${b}`)

test('the same finger is the same shot, however often it is seen', () => { for (const v of [2, 3.8, 6]) { const a = finger(v, { every: 60 }), b = finger(v, { every: 120 }), c = finger(v, { every: 240 }); near(a.speed, b.speed, 0.02, v); near(b.speed, c.speed, 0.02, v); near(b.speed, FEEL.shove * (v / FEEL.finger) ** FEEL.even, 0.03, v) } })
test('a dropped frame makes no difference', () => { const whole = finger(3.8); for (let drop = 18; drop < 28; drop++) near(finger(3.8, { drop }).speed, whole.speed, 0.03, `without ${drop}`) })
test('hard and soft are evened out, so each distance is easier to find', () => { const reach = v => finger(v).speed ** 2 / 2 / RULES.slow; const grow = reach(3.99) / reach(3.8); assert.ok(grow < 1.05 ** 1.5, `5% harder goes ${grow} times as far`) })
test('it goes the way that the finger did', () => { assert.ok(Math.abs(finger(3.8).angle) < 1e-9); const right = finger(3.8, { angle: 0.2 }); assert.ok(right.angle > 0.05 && right.angle < 0.2); assert.ok(finger(3.8, { angle: 1.2 }).angle <= FEEL.widest) })
test('the pusher points the way that it will go', () => { const s = new Shove(); s.start(0); assert.equal(s.angle, 0); for (let i = 1; i < 8; i++) s.move(i / 60, -0.01, -0.02); assert.equal(s.angle, 0, 'pulling back is straight'); for (let i = 8; i < 14; i++) s.move(i / 60, 0.01, 0.03); assert.ok(s.angle > 0.05 && s.angle <= FEEL.widest); s.end(1); assert.equal(s.angle, 0) })
test('it goes to where it was aimed, whichever way the finger went', () => {
  for (const [x, y] of [[0.4, 5], [-0.3, 3], [0, 4]]) { const s = new Shove(); s.target = { x, y }; s.start(0); let shot; for (let i = 1; !shot && i < 60; i++) shot = s.move(i / 60, 0.004, 0.06); assert.ok(Math.abs(shot.x + Math.tan(shot.angle) * (y - LINE) - x) < 1e-9, `${x}, ${y}`); assert.equal(shot.y, LINE) }
  const s = new Shove(); s.target = { x: 0.5, y: 1.3 }; assert.equal(s.angle, FEEL.widest)
})
test('a slow puck stays at the line, and a finger can leave early', () => { assert.equal(finger(0.7), undefined); assert.ok(finger(3.8, { lift: 0.36 })?.y < LINE); const s = new Shove(); s.start(0); s.move(0.1, 0, 0.1); assert.equal(s.end(0.6), undefined, 'it was held still') })
test('a bigger screen needs no more of a push', () => near(finger(1.9, { gain: 2 }).speed, finger(3.8).speed, 0.04, 'twice the size'))
test('the keys can reach every zone', () => { const reach = p => LINE + powered(0, p, 0).speed ** 2 / 2 / RULES.slow; assert.ok(reach(0) < RULES.halfway && reach(0.7) > 5.4 && reach(1) > 6) })
