/* The ink: from the raw points of a finger to a stroke that looks like a pen.
   No DOM here, so that it can be tested and used by any framework. */

export type Point = { x: number; y: number; time: number; pressure: number | null }
/** One dot of ink. `born` is when it appears: the end of a fast stroke comes a little after the finger has left. */
export type Dot = { x: number; y: number; width: number; born: number }

const THIN = 1.3
const THICK = 5.8
/** Pixels per millisecond at which the pen has lost two thirds of its extra width. */
const PACE = 0.8
/** A hand presses a little more on the way down. */
const PRESS = 0.22
/** The width never jumps: it needs this distance to change. */
const WIDTH_INERTIA = 12
/** A mouse makes corners where a hand makes curves. They are rounded over this distance, on each side.
    More would be rounder, but would erase the small letters. */
export const MOUSE = 10
/** To be rounded, the curve is cut evenly, every so many pixels. */
const SAMPLE = 2
/** A dot of ink every so many pixels. */
const STEP = 1.2

/** Removes the trembling when slow, stays under the finger when fast ("1€ filter"). */
function steady() {
  let value: number | null = null
  let speed = 0
  const weight = (cutoff: number, dt: number) => 1 - Math.exp(-2 * Math.PI * cutoff * dt)
  return (next: number, dt: number) => {
    if (value === null || dt <= 0) return (value ??= next)
    speed += ((next - value) / dt - speed) * weight(4, dt)
    return (value += (next - value) * weight(4.5 + 0.022 * Math.abs(speed), dt))
  }
}

type Sample = { x: number; y: number; width: number; time: number }

export class Stroke {
  dots: Dot[] = []
  /** The last stretch, up to the finger: drawn again at every move. */
  tail: Dot[] = []
  private points: Sample[] = []
  /** Only to round the corners: the curve, evenly cut. Up to `settled`, it is already ink. */
  private path: Dot[] = []
  private settled = 0
  private raw: Point[] = []
  private x = steady()
  private y = steady()
  private pace = 0
  private pen: Sample
  private reach: number
  private thickness: number

  constructor(
    first: Point,
    /** Distance over which corners are rounded, in pixels. */
    round = 0,
    /** 1 for a normal pen, less for a finer one, more for a marker. */
    thickness = 1,
  ) {
    this.thickness = thickness
    this.reach = Math.round(round / SAMPLE)
    this.raw.push(first)
    this.pen = { x: this.x(first.x, 0), y: this.y(first.y, 0), width: this.target(0, first.pressure) * 0.5, time: first.time }
    this.points.push(this.pen)
    this.path.push({ ...this.pen, born: first.time })
    this.stretch()
  }

  private target(pace: number, pressure: number | null) {
    const width = this.thickness * (THIN + (THICK - THIN) * Math.exp(-pace / PACE))
    return pressure === null ? width : width * (0.45 + pressure * 1.1)
  }

  add(point: Point) {
    const before = this.raw.at(-1)!
    const dt = point.time - before.time
    if (dt <= 0 || (point.x === before.x && point.y === before.y)) return
    this.raw.push(point)
    this.pace += (Math.hypot(point.x - before.x, point.y - before.y) / dt - this.pace) * (1 - Math.exp(-dt / 28))
    const last = this.pen
    const x = this.x(point.x, dt / 1000)
    const y = this.y(point.y, dt / 1000)
    const moved = Math.hypot(x - last.x, y - last.y)
    const width = last.width + (this.target(this.pace, point.pressure) * (1 + (moved ? ((y - last.y) / moved) * PRESS : 0)) - last.width) * (1 - Math.exp(-moved / WIDTH_INERTIA))
    this.pen = { x, y, width, time: point.time }
    this.points.push(this.pen)
    const curve: Dot[] = this.reach ? [] : this.dots
    this.settle(curve)
    if (this.reach) {
      curve.forEach((dot) => this.walk(dot))
      while (this.settled + 1 + this.reach < this.path.length) this.round()
    }
    this.stretch()
  }

  /** Cuts the way to this dot into even samples. */
  private walk(to: Dot) {
    let from = this.path.at(-1)!
    for (let left = Math.hypot(to.x - from.x, to.y - from.y); left >= SAMPLE; left = Math.hypot(to.x - from.x, to.y - from.y)) {
      const t = SAMPLE / left
      from = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, width: from.width + (to.width - from.width) * t, born: from.born + (to.born - from.born) * t }
      this.path.push(from)
    }
  }

  /** One more sample becomes ink. */
  private round() {
    const next = this.rounded(this.settled + 1)
    const from = this.dots.at(-1) ?? this.path[0]
    this.line(this.dots, from, next, from.born, next.born)
    this.settled++
  }

  /** The average of the neighbours on both sides: round, and never late. Near an end there are fewer, so the ends stay in place. */
  private rounded(i: number): Dot {
    const reach = Math.min(this.reach, i, this.path.length - 1 - i)
    const sum = { x: 0, y: 0, width: 0, born: 0 }
    let total = 0
    for (let k = -reach; k <= reach; k++) {
      const weight = 1 + Math.cos((Math.PI * k) / (reach + 1))
      const sample = this.path[i + k]
      sum.x += sample.x * weight
      sum.y += sample.y * weight
      sum.width += sample.width * weight
      sum.born += sample.born * weight
      total += weight
    }
    return { x: sum.x / total, y: sum.y / total, width: sum.width / total, born: sum.born / total }
  }

  /** The curve goes through the middle of each pair of points: no corner anywhere. */
  private settle(into: Dot[]) {
    const [a, b, c] = this.points.slice(-3)
    if (!c) return
    const from = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: (a.width + b.width) / 2 }
    const to = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2, width: (b.width + c.width) / 2 }
    if (this.points.length === 3) this.line(into, a, from, a.time, b.time)
    const steps = Math.max(1, Math.ceil((Math.hypot(b.x - from.x, b.y - from.y) + Math.hypot(to.x - b.x, to.y - b.y)) / STEP))
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const u = 1 - t
      into.push({ x: u * u * from.x + 2 * u * t * b.x + t * t * to.x, y: u * u * from.y + 2 * u * t * b.y + t * t * to.y, width: from.width + (to.width - from.width) * t, born: b.time + (c.time - b.time) * t })
    }
  }

  private line(into: Dot[], from: { x: number; y: number; width: number }, to: { x: number; y: number; width: number }, start: number, end: number) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / STEP))
    for (let i = into.length ? 1 : 0; i <= steps; i++) {
      const t = i / steps
      into.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, width: from.width + (to.width - from.width) * t, born: start + (end - start) * t })
    }
  }

  /** Smoothing is always a little late. This stretch closes the gap: the ink touches the finger. */
  private stretch() {
    const point = this.pen
    const finger = this.raw.at(-1)!
    this.tail = []
    let from: { x: number; y: number; width: number } = this.dots.at(-1) ?? this.points[0]
    for (let i = this.settled + 1; this.reach && i < this.path.length; i++) {
      const next = this.rounded(i)
      this.line(this.tail, from, next, next.born, next.born)
      from = next
    }
    this.line(this.tail, from, point, point.time, point.time)
    this.line(this.tail, point, { x: finger.x, y: finger.y, width: point.width * 0.85 }, point.time, point.time)
  }

  /** The finger leaves. Fast, the pen goes on a little and gets thinner, like a real flourish. */
  end(time: number) {
    const last = this.raw.at(-1)!
    if (this.length < 3) {
      // A dot, as on an "i".
      this.dots = [{ x: last.x, y: last.y, width: THICK * 1.25 * this.thickness, born: this.raw[0].time }]
      this.tail = []
      return
    }
    // The last samples will have no more neighbours.
    if (this.reach) {
      this.walk({ ...this.pen, born: last.time })
      while (this.settled + 1 < this.path.length) this.round()
    }
    const stopped = time - last.time > 60
    const speed = stopped ? 0 : this.pace
    const at = this.points.at(-1)!
    // The smoothed end, not the finger: the hook made when lifting the finger disappears.
    this.tail = []
    this.line(this.tail, this.dots.at(-1) ?? this.points[0], at, at.time, at.time)
    this.dots.push(...this.tail)
    this.tail = []
    const before = this.dots.at(-Math.min(8, this.dots.length))!
    const earlier = this.dots.at(-Math.min(16, this.dots.length))!
    const heading = Math.atan2(at.y - before.y, at.x - before.x)
    let turn = heading - Math.atan2(before.y - earlier.y, before.x - earlier.x)
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) || 0
    const reach = speed > 0.3 ? Math.min(speed * 24, 36) : at.width * 0.8
    const steps = Math.ceil(reach / STEP)
    let { x, y } = at
    let angle = heading
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      angle += Math.max(-0.06, Math.min(0.06, turn / 8)) * (1 - t)
      x += (Math.cos(angle) * reach) / steps
      y += (Math.sin(angle) * reach) / steps
      this.dots.push({ x, y, width: at.width * (1 - t) ** 0.8 + 0.35 * t, born: time + 110 * (1 - Math.sqrt(1 - t)) })
    }
  }

  get length() {
    let length = 0
    const all = [...this.dots, ...this.tail]
    for (let i = 1; i < all.length; i++) length += Math.hypot(all[i].x - all[i - 1].x, all[i].y - all[i - 1].y)
    return length
  }
}

/** The box around the ink. */
export function bounds(strokes: Dot[][]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const dots of strokes)
    for (const dot of dots) {
      left = Math.min(left, dot.x - dot.width)
      top = Math.min(top, dot.y - dot.width)
      right = Math.max(right, dot.x + dot.width)
      bottom = Math.max(bottom, dot.y + dot.width)
    }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top }
}

/** Fresh ink is a little wider, then the paper drinks it. */
const wet = (age: number) => 1 + 0.16 * Math.exp(-Math.max(0, age) / 110)

/** One shape per stroke: no seam between two dots, even with a transparent colour. */
export function trace(path: Path2D, dots: Dot[], count: number, now: number | null) {
  let before: Dot | null = null
  let wide = 0
  for (let i = 0; i < count; i++) {
    const dot = dots[i]
    if (now !== null && dot.born > now) break
    const radius = (dot.width * (now === null ? 1 : wet(now - dot.born))) / 2
    path.moveTo(dot.x + radius, dot.y)
    path.arc(dot.x, dot.y, radius, 0, Math.PI * 2)
    if (before) {
      const dx = dot.x - before.x
      const dy = dot.y - before.y
      const distance = Math.hypot(dx, dy)
      if (distance > 0.01) {
        const nx = -dy / distance
        const ny = dx / distance
        path.moveTo(before.x + nx * wide, before.y + ny * wide)
        path.lineTo(before.x - nx * wide, before.y - ny * wide)
        path.lineTo(dot.x - nx * radius, dot.y - ny * radius)
        path.lineTo(dot.x + nx * radius, dot.y + ny * radius)
        path.closePath()
      }
    }
    before = dot
    wide = radius
  }
}
