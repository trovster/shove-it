import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

/** In its own process, so that they all play at once. */
const play = (a, b, board, n) => new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(new URL('bots.mjs', import.meta.url)), String(n), JSON.stringify([a, b, board])], (e, out) => e ? no(e) : ok(JSON.parse(out))))
test('a beginner usually beats Easy', async () => { for (const r of await Promise.all([0, 1].map(board => play('beginner', 'easy', board, 200)))) { assert.equal(r.unfinished, 0); assert.ok(r.win >= 70, `won ${r.win}% on the ${r.board}`) } })
test('200 games finish, and each level beats the last', async () => {
  const all = await Promise.all([0, 1].flatMap(board => [play('medium', 'easy', board, 50), play('hard', 'medium', board, 50)]))
  for (const r of all) { assert.equal(r.unfinished, 0); assert.ok(r.win >= 65, `${r.a} beat ${r.b} ${r.win}% on the ${r.board}`); assert.ok(r.minutes > 1.5 && r.minutes < 9, `${r.minutes} minutes`) }
})
