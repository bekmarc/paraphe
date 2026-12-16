import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bounds, Stroke, trace } from '../src/ink.ts'
import type { Dot } from '../src/ink.ts'
import { Sheet } from '../src/sheet.ts'
import { drawn, unpack } from '../src/value.ts'
import type { DrawnData } from '../src/value.ts'

/** Draws `path` for `ms` milliseconds, one point every 8 ms like a 120 Hz screen. */
function draw(ms: number, path: (t: number) => [number, number], { pressure = null as number | null, hold = 0 } = {}) {
  const at = (time: number) => {
    const [x, y] = path(time / ms)
    return { x, y, time, pressure }
  }
  const stroke = new Stroke(at(0))
  for (let time = 8; time <= ms; time += 8) stroke.add(at(time))
  const finger = stroke.tail.at(-1)!
  stroke.end(ms + hold)
  return { dots: stroke.dots, finger }
}
const middle = (dots: Dot[]) => dots[dots.length >> 1].width
const size = { width: 400, height: 200 }
const none = () => undefined

test('slow ink is thicker than fast ink', () => {
  const slow = draw(1600, (t) => [t * 200, 50])
  const fast = draw(120, (t) => [t * 200, 50])
  assert.ok(middle(slow.dots) > middle(fast.dots) * 1.5)
})

test('a pen that presses harder leaves more ink', () => {
  const light = draw(800, (t) => [t * 200, 50], { pressure: 0.2 })
  const hard = draw(800, (t) => [t * 200, 50], { pressure: 0.9 })
  assert.ok(middle(hard.dots) > middle(light.dots) * 1.5)
})

test('the ink touches the finger while it moves', () => {
  const { finger } = draw(400, (t) => [t * 300, 50 + Math.sin(t * 9) * 40])
  assert.ok(Math.hypot(finger.x - 300, finger.y - (50 + Math.sin(9) * 40)) < 0.01)
})

test('trembling is reduced', () => {
  let side = 1
  const { dots } = draw(1600, (t) => [t * 160, 50 + (side = -side) * 1.5])
  const away = dots.slice(20, -20).map((dot) => Math.abs(dot.y - 50))
  assert.ok(Math.max(...away) < 0.9, String(Math.max(...away)))
})

test('a fast end goes on and gets thinner, a pause stops it', () => {
  const thrown = draw(160, (t) => [t * 300, 50])
  const stopped = draw(160, (t) => [t * 300, 50], { hold: 200 })
  assert.ok(thrown.dots.at(-1)!.x > stopped.dots.at(-1)!.x + 10)
  assert.ok(thrown.dots.at(-1)!.width < 0.5)
})

test('a tap is a dot', () => {
  const { dots } = draw(40, () => [10, 10])
  assert.equal(dots.length, 1)
  assert.ok(dots[0].width > 4)
})

test('there is never a hole or an impossible number in the ink', () => {
  const { dots } = draw(500, (t) => [100 + Math.cos(t * 20) * 60, 100 + Math.sin(t * 31) * 60])
  dots.forEach((dot, i) => {
    assert.ok([dot.x, dot.y, dot.width, dot.born].every(Number.isFinite) && dot.width > 0)
    if (i) assert.ok(Math.hypot(dot.x - dots[i - 1].x, dot.y - dots[i - 1].y) < 4)
  })
})

test('replaying shows the beginning first', () => {
  const { dots } = draw(800, (t) => [t * 200, 50])
  let circles = 0
  const path = { moveTo() {}, lineTo() {}, closePath() {}, arc: () => void circles++ } as unknown as Path2D
  trace(path, dots, dots.length, 400)
  assert.ok(circles > dots.length * 0.35 && circles < dots.length * 0.65)
})

test('saved as JSON, a signature comes back the same', () => {
  const strokes = [draw(600, (t) => [20 + t * 200, 50 + Math.sin(t * 9) * 30]).dots, draw(40, () => [300, 20]).dots]
  const data = JSON.parse(JSON.stringify(drawn(strokes, size, none).data)) as DrawnData
  const [before, after] = [bounds(strokes)!, bounds(unpack(data))!]
  for (const key of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(before[key] - after[key]) < 0.3, key)
  const { value, canUndo } = new Sheet(data).getState()
  assert.equal((value!.data as DrawnData).strokes.length, 2)
  assert.equal(canUndo, false)
})

test('the SVG is light, cropped, and its colour cannot break out', () => {
  const { dots } = draw(900, (t) => [1000 + t * 200, 500 + Math.sin(t * 20) * 40])
  const svg = drawn([dots], size, none).toSVG({ color: '"><script>' })
  assert.ok(svg.length < 12_000, String(svg.length))
  assert.ok(!svg.includes('<script>'))
  const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!.map(Number)
  assert.ok(width > 200 && width < 260 && height < 110)
})

test('an empty sheet, or an empty save, has no signature', () => {
  assert.equal(new Sheet().getState().value, null)
  assert.equal(new Sheet({ kind: 'drawn', ...size, strokes: [] }).getState().value, null)
})
