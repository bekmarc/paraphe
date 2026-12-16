/* The sheet of paper: pointers, history, and the movements of the ink. */
import { Stroke, trace } from './ink'
import type { Dot, Point } from './ink'

type Line = {
  stroke: Stroke
  /** Share of the stroke on the paper, from 0 to 1. Undoing pulls the ink back to where it started. */
  shown: number
  from: number
  to: 0 | 1
  start: number
  duration: number
  dry: Path2D | null
}
type Action = { kind: 'draw' | 'clear'; lines: Line[] }
type View = { scale: number; x: number; y: number }

const ease = (t: number) => 1 - (1 - t) ** 3
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Pad {
  beautiful = true
  private lines: Line[] = []
  private past: Action[] = []
  private future: Action[] = []
  private drawing: { line: Line; pointer: number } | null = null
  private replaying: { start: number; plan: { line: Line; at: number; length: number }[]; end: number } | null = null
  /** Size of the sheet for the first stroke. When the phone turns, the signature follows. */
  private sheet: { width: number; height: number } | null = null
  private width = 0
  private height = 0
  private focus = { value: 0, from: 0, to: 0, start: 0 }
  private frame = 0
  private pen = false
  private context: CanvasRenderingContext2D

  constructor(
    private canvas: HTMLCanvasElement,
    private changed: () => void,
  ) {
    this.context = canvas.getContext('2d')!
    new ResizeObserver(() => this.resize()).observe(canvas)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.wake())
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.up)
    // Safari would select text or show its magnifier under the finger.
    canvas.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false })
  }

  get empty() {
    return !this.lines.some((line) => line.to === 1)
  }
  get busy() {
    return this.drawing !== null
  }
  get canUndo() {
    return this.past.length > 0
  }
  get done() {
    return this.focus.to === 1
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas
    const ratio = devicePixelRatio
    this.width = clientWidth
    this.height = clientHeight
    this.canvas.width = Math.round(clientWidth * ratio)
    this.canvas.height = Math.round(clientHeight * ratio)
    this.draw(performance.now())
  }

  /** From the sheet of the first stroke to the screen of now. */
  private base(): View {
    const sheet = this.sheet ?? { width: this.width, height: this.height }
    const scale = Math.min(this.width / sheet.width, this.height / sheet.height)
    return { scale, x: (this.width - sheet.width * scale) / 2, y: (this.height - sheet.height * scale) / 2 }
  }

  private view(): View {
    const base = this.base()
    const t = this.focus.value
    const box = t > 0 ? this.box() : null
    if (!box) return base
    // Finished, the signature comes to the middle, a little larger.
    const scale = Math.min((this.width * 0.72) / box.width, (this.height * 0.5) / box.height, base.scale * 1.6)
    const x = this.width / 2 - (box.x + box.width / 2) * scale
    const y = this.height * 0.46 - (box.y + box.height / 2) * scale
    return { scale: base.scale + (scale - base.scale) * t, x: base.x + (x - base.x) * t, y: base.y + (y - base.y) * t }
  }

  private box() {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const { stroke, to } of this.lines)
      if (to === 1)
        for (const dot of stroke.dots) {
          left = Math.min(left, dot.x - dot.width)
          top = Math.min(top, dot.y - dot.width)
          right = Math.max(right, dot.x + dot.width)
          bottom = Math.max(bottom, dot.y + dot.width)
        }
    return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top }
  }

  private point(event: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect()
    const view = this.base()
    return {
      x: (event.clientX - rect.left - view.x) / view.scale,
      y: (event.clientY - rect.top - view.y) / view.scale,
      time: event.timeStamp,
      pressure: event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : null,
    }
  }

  private down = (event: PointerEvent) => {
    if (event.pointerType === 'pen') this.pen = true
    // Someone writes with a pen: a touch is the hand resting on the screen.
    if (this.pen && event.pointerType === 'touch') return
    if (this.drawing || this.done || event.button !== 0) return
    this.canvas.setPointerCapture(event.pointerId)
    this.stopReplay()
    if (this.empty && !this.lines.some((line) => line.shown > 0)) this.sheet = { width: this.width, height: this.height }
    // What was undone cannot come back any more. It still finishes going away.
    this.future = []
    const line: Line = { stroke: new Stroke(this.point(event), this.beautiful), shown: 1, from: 1, to: 1, start: 0, duration: 0, dry: null }
    this.lines.push(line)
    this.drawing = { line, pointer: event.pointerId }
    this.wake()
    this.changed()
  }

  private move = (event: PointerEvent) => {
    if (this.drawing?.pointer !== event.pointerId) return
    const events = event.getCoalescedEvents?.() ?? []
    for (const each of events.length ? events : [event]) this.drawing.line.stroke.add(this.point(each))
    this.wake()
  }

  private up = (event: PointerEvent) => {
    if (this.drawing?.pointer !== event.pointerId) return
    const { line } = this.drawing
    line.stroke.end(event.timeStamp)
    this.drawing = null
    this.past.push({ kind: 'draw', lines: [line] })
    this.wake()
    this.changed()
  }

  /** Always from where the ink is now: undoing during an undo does not jump. */
  private send(line: Line, to: 0 | 1, delay = 0) {
    line.from = line.shown
    line.to = to
    line.start = performance.now() + delay
    // A long stroke takes longer, but leaving is faster than coming back.
    line.duration = still() ? 0 : Math.max(160, Math.min(to ? 480 : 340, line.stroke.length * (to ? 0.9 : 0.6))) * Math.abs(to - line.shown)
    line.dry = null
  }

  private play(action: Action, forward: boolean) {
    const to = (action.kind === 'draw') === forward ? 1 : 0
    const lines = to ? action.lines : action.lines.toReversed()
    lines.forEach((line, i) => this.send(line, to, still() ? 0 : Math.min(i * 40, 200)))
    this.wake()
    this.changed()
  }

  undo() {
    const action = this.drawing || this.done ? undefined : this.past.pop()
    if (!action) return
    this.stopReplay()
    this.future.push(action)
    this.play(action, false)
  }

  redo() {
    const action = this.drawing || this.done ? undefined : this.future.pop()
    if (!action) return
    this.stopReplay()
    this.past.push(action)
    this.play(action, true)
  }

  /** Can be undone, like the rest: no need to ask "are you sure?". */
  clear() {
    if (this.drawing || this.empty) return
    this.stopReplay()
    const action: Action = { kind: 'clear', lines: this.lines.filter((line) => line.to === 1) }
    this.past.push(action)
    this.future = []
    this.play(action, true)
  }

  finish(done: boolean) {
    if (done && this.empty) return
    this.stopReplay()
    this.focus = { value: this.focus.value, from: this.focus.value, to: done ? 1 : 0, start: performance.now() }
    this.wake()
    this.changed()
  }

  /** The signature writes itself again, with the rhythm of the hand. */
  replay() {
    if (this.empty || still()) return
    let at = 0
    const plan = this.lines
      .filter((line) => line.to === 1)
      .map((line) => {
        const { dots } = line.stroke
        const length = Math.max(60, dots.at(-1)!.born - dots[0].born)
        const step = { line, at, length }
        at += length + 90
        return step
      })
    // Long enough to enjoy, never long enough to wait.
    const speed = Math.max(1, at / 2200)
    for (const step of plan) {
      step.at /= speed
      step.length /= speed
    }
    this.replaying = { start: performance.now(), plan, end: at / speed }
    this.wake()
  }
  private stopReplay() {
    this.replaying = null
  }

  private wake() {
    this.frame ||= requestAnimationFrame(this.tick)
  }

  private tick = (time: number) => {
    this.frame = 0
    const now = Math.max(time, performance.now())
    let moving = this.drawing !== null
    for (const line of this.lines) {
      if (line.shown !== line.to) {
        const t = line.duration ? Math.max(0, Math.min(1, (now - line.start) / line.duration)) : 1
        line.shown = line.from + (line.to - line.from) * ease(t)
        if (t === 1) line.shown = line.to
        moving = true
      }
    }
    if (this.focus.value !== this.focus.to) {
      const t = still() ? 1 : Math.min(1, (now - this.focus.start) / 450)
      this.focus.value = t === 1 ? this.focus.to : this.focus.from + (this.focus.to - this.focus.from) * ease(t)
      moving = true
    }
    if (this.replaying) {
      moving = true
      if (now - this.replaying.start > this.replaying.end) this.replaying = null
    }
    // Gone for good: undone, then something else was drawn.
    this.lines = this.lines.filter((line) => line.shown > 0 || line.to === 1 || [...this.past, ...this.future].some((action) => action.lines.includes(line)))
    if (this.draw(now) || moving) this.wake()
  }

  /** Returns `true` while some ink is not dry. */
  private draw(now: number) {
    const ratio = devicePixelRatio
    const { context, canvas } = this
    const view = this.view()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y)
    context.fillStyle = getComputedStyle(canvas).color
    let wet = false
    for (const line of this.lines) {
      if (line.shown === 0) continue
      const { dots, tail } = line.stroke
      const step = this.replaying?.plan.find((each) => each.line === line)
      if (step) {
        const t = (now - this.replaying!.start - step.at) / step.length
        if (t <= 0) continue
        if (t < 1) {
          const until = dots[0].born + t * (dots.at(-1)!.born - dots[0].born)
          const path = new Path2D()
          trace(path, dots, dots.length, Math.max(until, dots[0].born))
          context.fill(path)
          continue
        }
      }
      if (line.dry && line.shown === 1) {
        context.fill(line.dry)
        continue
      }
      const all: Dot[] = tail.length ? [...dots, ...tail] : dots
      const path = new Path2D()
      trace(path, all, Math.ceil(all.length * line.shown), still() ? null : now)
      context.fill(path)
      const dry = this.drawing?.line !== line && now - (all.at(-1)?.born ?? 0) > 700
      if (!dry) wet = true
      else if (line.shown === 1) {
        line.dry = new Path2D()
        trace(line.dry, dots, dots.length, null)
      }
    }
    return wet
  }

  /** The signature alone: transparent, with nothing around it. */
  async image(scale = 4) {
    const box = this.box()
    if (!box) return null
    const margin = 4
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil((box.width + margin * 2) * scale)
    canvas.height = Math.ceil((box.height + margin * 2) * scale)
    const context = canvas.getContext('2d')!
    context.setTransform(scale, 0, 0, scale, (margin - box.x) * scale, (margin - box.y) * scale)
    context.fillStyle = '#16161a'
    for (const line of this.lines)
      if (line.to === 1) {
        const path = new Path2D()
        trace(path, line.stroke.dots, line.stroke.dots.length, null)
        context.fill(path)
      }
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  }
}
