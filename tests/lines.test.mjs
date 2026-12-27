import assert from 'node:assert/strict'
import test from 'node:test'
import { LINES, again, punchline, remark } from '../src/lines.ts'

test('it never makes the same remark twice running', () => { for (const when of Object.keys(LINES).filter(w => LINES[w].length > 1)) { let last; for (let i = 0; i < 200; i++) { const line = remark(when); assert.notEqual(line, last, when); last = line } } })
test('there is no table to lean on at the Rink, and nothing is made of wood', () => { for (const when of Object.keys(LINES).filter(w => !['hang', 'three'].includes(w))) for (let i = 0; i < 50; i++) assert.doesNotMatch(remark(when, true), /table|wood|wax/, when) })
test('it has heard "one more game" before', () => { assert.equal(again(1), again(2)); assert.notEqual(again(2), again(3)); assert.notEqual(punchline([15, 3], false), punchline([3, 15], false)); assert.match(punchline([3, 15], true), /Red/) })
