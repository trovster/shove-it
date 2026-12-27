import assert from 'node:assert/strict'
import test from 'node:test'
import { Stage } from '../src/view/Stage.ts'

/** Without a canvas. */
const view = (turned, flipped) => Object.assign(Object.create(Stage.prototype), { turned, flipped, scale: 200, middle: { x: 300, y: 250 }, focus: 1.5 })
const near = (a, b, what) => { for (const k of ['x', 'y']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`) }
const ALL = [false, true].flatMap(turned => [false, true].map(flipped => [turned, flipped]))

test('a place on the screen is the same place on the table, whichever way round it is', () => { for (const [t, f] of ALL) { const s = view(t, f); near(s.fromScreen(s.toScreen(0.3, 2.2)), { x: 0.3, y: 2.2 }, [t, f]); near(s.toScreen(0, 1.5), s.middle, 'the middle') } })
test('up, left, down and right are down the table in turn', () => { for (const [t, f, way] of [[false, false, { x: 0, y: 1 }], [true, false, { x: -1, y: 0 }], [false, true, { x: 0, y: -1 }], [true, true, { x: 1, y: 0 }]]) near(view(t, f).world(way), { x: 0, y: 1 }, JSON.stringify(way)) })
test('the camera agrees', () => { for (const [t, f] of ALL) { const s = view(t, f), up = s.world({ x: 0, y: 1 }); near({ x: Math.sin(s.angle), y: Math.cos(s.angle) }, up, [t, f]) } })
