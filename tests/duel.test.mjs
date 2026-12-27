import assert from 'node:assert/strict'
import test from 'node:test'
import { hear, tell } from '../src/sim/Duel.ts'
import { Match } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS, choose } from '../src/sim/Rival.ts'
import { BOARDS } from '../src/sim/Score.ts'
import { FEEL } from '../src/sim/Shove.ts'
import { HALF, LINE } from '../src/sim/Table.ts'

const until = (m, phase) => { for (let i = 0; i < 1e5 && m.phase !== phase && m.phase !== 'over'; i++) m.step() }
const places = m => m.table.pucks.map(p => p.state === 'on' ? [p.x, p.y] : p.state)

test('two devices that only tell each other their shoves play the same game', () => {
  for (const board of BOARDS) for (let seed = 1; seed < 6; seed++) {
    const both = [new Match(board), new Match(board)], random = mulberry32(seed)
    for (let i = 0; i < 400; i++) {
      for (const m of both) until(m, 'aim')
      const [a, b] = both
      assert.equal(a.phase, b.phase); assert.equal(a.turn, b.turn); assert.deepEqual(a.score, b.score); assert.deepEqual(places(a), places(b))
      if (a.phase === 'over') break
      // They don't add up quite the same on two browsers.
      for (const p of b.table.pucks) if (p.state === 'on') { p.x += 1e-9; p.y -= 1e-9 }
      const me = both[a.turn], you = both[1 - a.turn], shot = choose(me, RIVALS.medium, random), told = JSON.parse(JSON.stringify(tell(me, shot)))
      const heard = hear(you, told); assert.deepEqual(heard, JSON.parse(JSON.stringify(shot))); me.shove(shot); you.shove(heard)
    }
    assert.equal(both[0].phase, 'over')
  }
})
test('nonsense from another device is ignored, or made possible', () => {
  const m = new Match(), told = tell(m, { x: 0, y: LINE, angle: 0, speed: 3 })
  assert.ok(hear(m, told))
  for (const bad of [undefined, null, 'x', {}, [], told.slice(1), [...told, 1], told.with(0, 5), told.with(1, null), told.with(4, 'fast'), told.with(9, NaN)]) assert.equal(hear(m, bad), undefined, JSON.stringify(bad))
  const wild = hear(m, told.with(1, 50).with(2, 50).with(3, 50).with(4, 50))
  assert.ok(wild.x < HALF && wild.y <= LINE && wild.angle <= FEEL.widest && wild.speed <= FEEL.most)
})
