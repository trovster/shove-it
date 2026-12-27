// Whole matches between any two levels. `node tests/bots.mjs [matches]` prints how they play: use it after changing a number in src/sim.
import { execFile } from 'node:child_process'
import { Match } from '../src/sim/Match.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { RIVALS, choose } from '../src/sim/Rival.ts'
import { BOARDS } from '../src/sim/Score.ts'

/** And somebody who has never played before, more or less. */
const PLAYERS = { ...RIVALS, beginner: { speed: 0.3, angle: 0.08, knocks: false, ahead: false } }

export function match(a, b, board, seed) {
  const m = new Match(board, { first: seed % 2 }), random = mulberry32(seed), players = [PLAYERS[a], PLAYERS[b]], n = { shots: 0, fell: 0, hangs: 0, ends: 0, blank: 0, time: 0 }
  while (m.phase !== 'over' && n.ends < 200) {
    if (m.phase === 'aim') { m.shove(choose(m, players[m.turn], random)); n.shots++; n.time += 2 }
    for (const e of m.step()) { if (e.type === 'fall') n.fell++; if (e.type === 'hang') n.hangs++; if (e.type === 'count') { n.ends++; if (!e.count) n.blank++ } }
    n.time += 1 / 120
  }
  return { won: m.score[0] > m.score[1], finished: m.phase === 'over', score: m.score, ...n }
}
export function matches(a, b, board, n) {
  const t = { a, b, board: board.id, win: 0, unfinished: 0, ends: 0, fell: 0, hangs: 0, minutes: 0 }
  for (let i = 0; i < n; i++) { const r = match(a, b, board, i * 7919 + 1); t.win += r.won / n * 100; t.unfinished += !r.finished; t.ends += r.ends / n; t.fell += r.fell / r.shots / n; t.hangs += r.hangs / n; t.minutes += r.time / 60 / n }
  return t
}
if (process.argv[1]?.endsWith('bots.mjs')) {
  const [n = '40', job] = process.argv.slice(2)
  if (job) { const [a, b, i] = JSON.parse(job); console.log(JSON.stringify(matches(a, b, BOARDS[i], +n))) }
  else {
    const jobs = [0, 1].flatMap(i => [['beginner', 'easy', i], ['easy', 'easy', i], ['medium', 'easy', i], ['hard', 'medium', i]]), rows = await Promise.all(jobs.map(j => new Promise((ok, no) => execFile(process.execPath, [process.argv[1], n, JSON.stringify(j)], (e, out) => e ? no(e) : ok(JSON.parse(out))))))
    console.table(rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]))))
  }
}
