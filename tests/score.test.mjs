import assert from 'node:assert/strict'
import test from 'node:test'
import { TEE, count, worth } from '../src/sim/Score.ts'
import { Match } from '../src/sim/Match.ts'

const pucks = (...spots) => spots.map(([side, x, y], id) => ({ id, side, x, y, vx: 0, vy: 0, state: 'on' }))
const plank = (...spots) => { const c = count('plank', pucks(...spots)); return c && [c.side, c.points] }
const rink = (...spots) => { const c = count('rink', pucks(...spots)); return c && [c.side, c.points] }
test('what a puck is worth', () => { for (const [y, n] of [[3.9, 0], [4.1, 0], [4.16, 1], [5.0, 1], [5.04, 1], [5.06, 2], [5.6, 2], [5.66, 3], [5.89, 3], [5.91, 4], [5.99, 4]]) assert.equal(worth({ y }), n, `${y}`) })
test('the Plank', () => {
  assert.equal(plank(), undefined); assert.equal(plank([0, 0, 3.5]), undefined)
  assert.deepEqual(plank([0, 0, 5.7]), [0, 3])
  assert.deepEqual(plank([0, 0, 5.7], [0, 0.3, 5.2], [1, 0, 5.1]), [0, 5]) // both are further
  assert.deepEqual(plank([0, 0, 5.7], [0, 0.3, 5.1], [1, 0, 5.2]), [0, 3]) // only one is
  assert.deepEqual(plank([1, 0, 5.95], [0, 0, 5.8]), [1, 4])
  assert.equal(plank([0, 0, 5.7], [1, 0.3, 5.7]), undefined) // level
})
test('the Rink', () => {
  assert.equal(rink([0, 0, 4]), undefined); assert.deepEqual(rink([0, 0, TEE]), [0, 1])
  assert.deepEqual(rink([0, 0, TEE], [0, 0.2, TEE], [1, 0.4, TEE]), [0, 2]); assert.deepEqual(rink([0, 0.45, 5.4], [1, 0.1, TEE], [0, 0, TEE + 0.2]), [1, 1])
})
test('nobody goes until the last remark is over', () => { const m = new Match(undefined, { each: 2 }), run = n => { for (let i = 0; i < n; i++) m.step() }; m.hold = true; m.shove({ x: 0, y: 1, angle: 0, speed: 3 }); run(3000); assert.equal(m.phase, 'look'); m.hold = false; run(1); assert.equal(m.phase, 'aim'); assert.equal(m.turn, 1) })
test('whoever wins an end goes first in the next one', () => {
  const m = new Match(undefined, { each: 1 }), wait = until => { for (let i = 0; i < 5000; i++) for (const e of m.step()) if (e.type === until) return e }
  assert.equal(m.turn, 0); m.shove({ x: 0, y: 1, angle: 0, speed: 3 }); wait('turn'); assert.equal(m.turn, 1); m.shove({ x: 0.3, y: 1, angle: 0, speed: 3.1 })
  assert.equal(wait('count').count.side, 1); assert.deepEqual(m.score, [0, 2]); wait('turn'); assert.equal(m.turn, 1); assert.deepEqual(m.left, [1, 1])
})
