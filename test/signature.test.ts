import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bounds, MOUSE, Stroke, trace } from '../src/ink.ts'
import type { Dot } from '../src/ink.ts'
import { Sheet } from '../src/sheet.ts'
import { drawn, unpack, same } from '../src/value.ts'
import type { DrawnData } from '../src/value.ts'

/** Draws `path` for `ms` milliseconds, one point every 8 ms like a 120 Hz screen. */
function draw(ms: number, path: (t: number) => [number, number], { pressure = null as number | null, hold = 0, round = 0 } = {}) {
  const at = (time: number) => {
    const [x, y] = path(time / ms)
    return { x, y, time, pressure }
  }
  const stroke = new Stroke(at(0), round)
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

/** The sharpest turn over 6 pixels, in degrees. */
function sharpest(dots: Dot[]) {
  let most = 0
  for (let i = 5; i + 5 < dots.length; i++) {
    const before = Math.atan2(dots[i].y - dots[i - 5].y, dots[i].x - dots[i - 5].x)
    const after = Math.atan2(dots[i + 5].y - dots[i].y, dots[i + 5].x - dots[i].x)
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before))))
  }
  return (most * 180) / Math.PI
}
const square = (t: number): [number, number] => {
  const side = Math.min(3, Math.floor(t * 4))
  const along = (t * 4 - side) * 60
  return [[along, 0], [60, along], [60 - along, 60], [0, 60 - along]][side] as [number, number]
}

test('with a mouse, corners become curves, and the ends stay in place', () => {
  const hand = draw(1600, square, { hold: 200 }).dots
  const { dots: mouse, finger } = draw(1600, square, { hold: 200, round: MOUSE })
  assert.ok(sharpest(mouse) < 45 && sharpest(mouse) < sharpest(hand) * 0.8, `${sharpest(mouse)} / ${sharpest(hand)}`)
  assert.ok(Math.hypot(mouse[0].x, mouse[0].y) < 0.01)
  assert.ok(Math.hypot(finger.x, finger.y) < 0.01)
  const box = bounds([mouse])!
  assert.ok(box.width > 56 && box.height > 56, 'the drawing keeps its size')
  mouse.forEach((dot, i) => i && assert.ok(Math.hypot(dot.x - mouse[i - 1].x, dot.y - mouse[i - 1].y) < 4 && dot.born >= mouse[i - 1].born - 1, 'no hole, no step back'))
})

test('with a mouse, fast loops are as round as with a finger', () => {
  // Few points for each loop: that is when straight lines would show.
  const loops = (t: number): [number, number] => [t * 250 - 16 * Math.cos(t * 40), 50 - 28 * Math.sin(t * 40)]
  const sparse = (round: number) => {
    const stroke = new Stroke({ x: loops(0)[0], y: loops(0)[1], time: 0, pressure: null }, round)
    for (let time = 16; time <= 800; time += 16) stroke.add({ x: loops(time / 800)[0], y: loops(time / 800)[1], time, pressure: null })
    stroke.end(1000)
    return sharpest(stroke.dots)
  }
  assert.ok(sparse(MOUSE) <= sparse(0) + 1, `${sparse(MOUSE)} / ${sparse(0)}`)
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

test('saved and loaded many times, nothing more is lost', () => {
  const { dots } = draw(900, (t) => [20 + t * 260, 60 + Math.sin(t * 25) * 35])
  const once = drawn([dots], size, none).data as DrawnData
  let data = once
  for (let i = 0; i < 5; i++) data = new Sheet(data).getState().value!.data as DrawnData
  assert.deepEqual(data, once)
})

test('form libraries neither copy it nor look inside, and JSON gives its data', () => {
  const value = drawn([draw(600, (t) => [t * 200, 50]).dots], size, none)
  assert.notEqual(Object.getPrototypeOf(value).constructor, Object)
  assert.ok(!Object.keys(value).includes('data'))
  assert.deepEqual(JSON.parse(JSON.stringify({ signature: value })).signature, value.data)
  assert.ok(same(value, JSON.parse(JSON.stringify(value))))
  assert.ok(same(null, undefined) && same(null, { kind: 'typed', text: ' ' }) && !same(value, null))
})

test('the pen can be finer or thicker', () => {
  const width = (thickness: number) => {
    const stroke = new Stroke({ x: 0, y: 0, time: 0, pressure: null }, 0, thickness)
    for (let time = 8; time <= 400; time += 8) stroke.add({ x: time / 2, y: 0, time, pressure: null })
    stroke.end(600)
    return Math.max(...stroke.dots.map((dot) => dot.width))
  }
  assert.ok(Math.abs(width(2) / width(1) - 2) < 0.05 && Math.abs(width(0.5) / width(1) - 0.5) < 0.05)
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
