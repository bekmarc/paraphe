/* The sheet of paper: pointers, history, and the movements of the ink. No React here. */
import { bounds, MOUSE, Stroke, trace } from './ink.ts'
import type { Dot, Point } from './ink.ts'
import { drawn, INK, unpack } from './value.ts'
import type { DrawnData, SignatureValue } from './value.ts'

type Line = {
  stroke: { dots: Dot[]; tail: Dot[]; length: number }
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

export type SheetState = {
  /** The signature, or `null` when the sheet is empty. A new object after every change. */
  value: SignatureValue | null
  /** A finger, a pen or the mouse is drawing right now. */
  writing: boolean
  canUndo: boolean
  canRedo: boolean
  /** `finish()` was called: the signature is in the middle, and cannot be changed until `edit()`. */
  done: boolean
}

/** A palm often touches the screen between two strokes of the pen. */
const PALM = 3000
const ease = (t: number) => 1 - (1 - t) ** 3
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class Sheet {
  /** Colour of the ink, on screen and in the images. Without it: the text colour on screen, nearly black in the images. */
  color: string | undefined
  disabled = false
  /** 1 for a normal pen. Only for the strokes to come. */
  thickness = 1
  private lines: Line[] = []
  private past: Action[] = []
  private future: Action[] = []
  private drawing: { line: Line; stroke: Stroke; pointer: number; touch: boolean } | null = null
  private replaying: { start: number; plan: { line: Line; at: number; length: number }[]; end: number } | null = null
  /** Size of the sheet for the first stroke. When the phone turns, the signature follows. */
  private size: { width: number; height: number } | null = null
  private width = 0
  private height = 0
  private focus: { value: number; from: number; to: 0 | 1; start: number } = { value: 0, from: 0, to: 0, start: 0 }
  private frame = 0
  private lastPen = -Infinity
  private canvas: HTMLCanvasElement | null = null
  private detach = () => {}
  private listeners = new Set<() => void>()
  private state: SheetState = { value: null, writing: false, canUndo: false, canRedo: false, done: false }

  constructor(saved?: DrawnData | null) {
    if (!saved) return
    this.put(saved)
    this.state = { ...this.state, value: this.read() }
  }

  private put(saved: DrawnData) {
    this.size = { width: saved.width, height: saved.height }
    this.lines = unpack(saved).map((dots) => ({ stroke: { dots, tail: [], length: bounds([dots])!.width }, shown: 1, from: 1, to: 1, start: 0, duration: 0, dry: null }))
  }

  /** Another signature, or an empty sheet, from your code: what was there cannot be undone any more. */
  load = (saved: DrawnData | null) => {
    this.drawing = null
    this.replaying = null
    this.past = []
    this.future = []
    if (this.focus.to) this.focus = { value: this.focus.value, from: this.focus.value, to: 0, start: performance.now() }
    if (saved) this.put(saved)
    else for (const line of this.lines) this.send(line, 0, 0)
    this.wake()
    this.changed(true)
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  getState = () => this.state

  /** `inked`: the signature itself is not the same any more. */
  private changed(inked: boolean) {
    this.state = {
      value: inked ? this.read() : this.state.value,
      writing: this.drawing !== null,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      done: this.focus.to === 1,
    }
    this.listeners.forEach((listener) => listener())
  }

  private strokes() {
    return this.lines.filter((line) => line.to === 1 && line !== this.drawing?.line).map((line) => line.stroke.dots)
  }

  private read() {
    const strokes = this.strokes()
    return strokes.length ? drawn(strokes, this.size!, () => this.color) : null
  }

  /** Gives the sheet its canvas, or takes it back. Made to be a React `ref`. */
  attach = (canvas: HTMLCanvasElement | null) => {
    if (canvas === this.canvas) return
    this.detach()
    this.detach = () => {}
    this.canvas = canvas
    if (!canvas) return
    const gone = new AbortController()
    const on = { signal: gone.signal }
    const wake = () => this.wake()
    canvas.dataset.signatureCanvas = ''
    // Inside a Vaul drawer, the finger would drag the drawer instead of signing.
    canvas.dataset.vaulNoDrag = ''
    canvas.addEventListener('pointerdown', this.down, on)
    canvas.addEventListener('pointermove', this.move, on)
    canvas.addEventListener('pointerup', this.up, on)
    canvas.addEventListener('pointercancel', this.up, on)
    // Safari would select text or show its magnifier under the finger.
    const hold = (event: TouchEvent) => {
      if (!this.disabled && !this.state.done && event.cancelable) event.preventDefault()
    }
    canvas.addEventListener('touchstart', hold, { ...on, passive: false })
    // The style sheet gives the colour a short transition: that is how we know the theme has changed.
    canvas.addEventListener('transitionrun', wake, on)
    canvas.addEventListener('transitionend', wake, on)
    for (const query of ['(prefers-color-scheme: dark)', '(forced-colors: active)']) matchMedia(query).addEventListener('change', wake, on)
    const observer = new ResizeObserver(() => this.resize())
    observer.observe(canvas)
    this.detach = () => {
      gone.abort()
      observer.disconnect()
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
    this.resize()
  }

  private resize() {
    if (!this.canvas) return
    const { clientWidth, clientHeight } = this.canvas
    this.width = clientWidth
    this.height = clientHeight
    this.canvas.width = Math.round(clientWidth * devicePixelRatio)
    this.canvas.height = Math.round(clientHeight * devicePixelRatio)
    if (clientWidth && clientHeight && this.draw(performance.now())) this.wake()
  }

  /** From the sheet of the first stroke to the screen of now. */
  private base(): View {
    const size = this.size ?? { width: this.width || 1, height: this.height || 1 }
    const scale = Math.min(this.width / size.width, this.height / size.height)
    return { scale, x: (this.width - size.width * scale) / 2, y: (this.height - size.height * scale) / 2 }
  }

  private view(): View {
    const base = this.base()
    const t = this.focus.value
    const box = t > 0 ? bounds(this.strokes()) : null
    if (!box) return base
    // Finished, the signature comes to the middle, a little larger.
    const scale = Math.min((this.width * 0.72) / box.width, (this.height * 0.62) / box.height, base.scale * 1.6)
    const x = this.width / 2 - (box.x + box.width / 2) * scale
    const y = this.height / 2 - (box.y + box.height / 2) * scale
    return { scale: base.scale + (scale - base.scale) * t, x: base.x + (x - base.x) * t, y: base.y + (y - base.y) * t }
  }

  private point(event: PointerEvent): Point {
    const canvas = this.canvas!
    const rect = canvas.getBoundingClientRect()
    const view = this.base()
    // The sheet can be in a dialog that is still growing: the finger is measured on screen, the ink on the sheet.
    const zoom = rect.width ? canvas.offsetWidth / rect.width : 1
    return {
      x: ((event.clientX - rect.left) * zoom - canvas.clientLeft - view.x) / view.scale,
      y: ((event.clientY - rect.top) * zoom - canvas.clientTop - view.y) / view.scale,
      time: event.timeStamp,
      pressure: event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : null,
    }
  }

  private down = (event: PointerEvent) => {
    const pen = event.pointerType === 'pen'
    const touch = event.pointerType === 'touch'
    if (pen) this.lastPen = event.timeStamp
    if (this.disabled || this.state.done || event.button !== 0) return
    if (touch && event.timeStamp - this.lastPen < PALM) return
    if (this.drawing) {
      // The palm was there first: its mark goes away, the pen writes.
      if (!pen || !this.drawing.touch) return
      const palm = this.drawing.line
      this.lines = this.lines.filter((line) => line !== palm)
    }
    this.canvas!.setPointerCapture(event.pointerId)
    // As for any field. A finger would not do it by itself, and the keyboard of the previous field would stay open.
    this.canvas!.focus({ preventScroll: true })
    this.replaying = null
    if (!this.lines.some((line) => line.to === 1 || line.shown > 0)) this.size = { width: this.width, height: this.height }
    // What was undone cannot come back any more. It still finishes going away.
    this.future = []
    const stroke = new Stroke(this.point(event), event.pointerType === 'mouse' ? MOUSE : 0, this.thickness)
    const line: Line = { stroke, shown: 1, from: 1, to: 1, start: 0, duration: 0, dry: null }
    this.lines.push(line)
    this.drawing = { line, stroke, pointer: event.pointerId, touch }
    this.wake()
    this.changed(false)
  }

  private move = (event: PointerEvent) => {
    if (event.pointerType === 'pen') this.lastPen = event.timeStamp
    if (this.drawing?.pointer !== event.pointerId) return
    const events = event.getCoalescedEvents?.() ?? []
    for (const each of events.length ? events : [event]) this.drawing.stroke.add(this.point(each))
    this.wake()
  }

  private up = (event: PointerEvent) => {
    if (this.drawing?.pointer !== event.pointerId) return
    const { line, stroke } = this.drawing
    stroke.end(event.timeStamp)
    this.drawing = null
    this.past.push({ kind: 'draw', lines: [line] })
    this.wake()
    this.changed(true)
  }

  private get locked() {
    return this.disabled || this.drawing !== null || this.state.done
  }

  /** Always from where the ink is now: undoing during an undo does not jump. */
  private send(line: Line, to: 0 | 1, delay: number) {
    line.from = line.shown
    line.to = to
    line.start = performance.now() + delay
    // A long stroke takes longer, but leaving is faster than coming back.
    line.duration = still() ? 0 : Math.max(160, Math.min(to ? 480 : 340, line.stroke.length * (to ? 0.9 : 0.6))) * Math.abs(to - line.shown)
    line.dry = null
  }

  private play(action: Action, forward: boolean) {
    const to = (action.kind === 'draw') === forward ? 1 : 0
    const lines = to ? action.lines : action.lines.slice().reverse()
    lines.forEach((line, i) => this.send(line, to, still() ? 0 : Math.min(i * 40, 200)))
    this.replaying = null
    this.wake()
    this.changed(true)
  }

  undo = () => {
    const action = this.locked ? undefined : this.past.pop()
    if (!action) return
    this.future.push(action)
    this.play(action, false)
  }

  redo = () => {
    const action = this.locked ? undefined : this.future.pop()
    if (!action) return
    this.past.push(action)
    this.play(action, true)
  }

  /** Can be undone, like the rest: no need to ask "are you sure?". */
  clear = () => {
    if (this.locked || !this.state.value) return
    const action: Action = { kind: 'clear', lines: this.lines.filter((line) => line.to === 1) }
    this.past.push(action)
    this.future = []
    this.play(action, true)
  }

  /** The signature comes to the middle and cannot be changed until `edit()`. */
  finish = () => {
    if (this.state.value && !this.drawing) this.center(1)
  }
  edit = () => this.center(0)

  private center(to: 0 | 1) {
    if (this.focus.to === to) return
    this.replaying = null
    this.focus = { value: this.focus.value, from: this.focus.value, to, start: performance.now() }
    this.wake()
    this.changed(false)
  }

  /** The signature writes itself again, with the rhythm of the hand. */
  replay = () => {
    if (!this.state.value || this.drawing || still()) return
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

  /** Draws again at the next frame, for example after changing `color`. */
  wake() {
    if (this.canvas) this.frame ||= requestAnimationFrame(this.tick)
  }

  private tick = (time: number) => {
    this.frame = 0
    const now = Math.max(time, performance.now())
    let moving = this.drawing !== null
    for (const line of this.lines)
      if (line.shown !== line.to) {
        const t = line.duration ? Math.max(0, Math.min(1, (now - line.start) / line.duration)) : 1
        line.shown = t === 1 ? line.to : line.from + (line.to - line.from) * ease(t)
        moving = true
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
    // While the theme changes, the colour is on its way too.
    const tinting = this.canvas?.getAnimations?.().some((animation) => animation.playState === 'running') ?? false
    if (this.draw(now) || moving || tinting) this.wake()
  }

  /** Returns `true` while some ink is not dry. */
  private draw(now: number) {
    const { canvas } = this
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return false
    const ratio = devicePixelRatio
    const view = this.view()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y)
    // An unknown colour is ignored by the canvas, which would keep the last one.
    context.fillStyle = INK
    // In high contrast, the page has another background than the one this colour was chosen for.
    context.fillStyle = this.color && !matchMedia('(forced-colors: active)').matches ? this.color : getComputedStyle(canvas).color
    let wet = false
    for (const line of this.lines) {
      if (line.shown === 0) continue
      const { dots, tail } = line.stroke
      const step = this.replaying?.plan.find((each) => each.line === line)
      if (step) {
        const t = (now - this.replaying!.start - step.at) / step.length
        if (t <= 0) continue
        if (t < 1) {
          const path = new Path2D()
          trace(path, dots, dots.length, dots[0].born + t * (dots.at(-1)!.born - dots[0].born))
          context.fill(path)
          continue
        }
      }
      if (line.dry && line.shown === 1) {
        context.fill(line.dry)
        continue
      }
      const all = tail.length ? [...dots, ...tail] : dots
      const path = new Path2D()
      trace(path, all, Math.ceil(all.length * line.shown), still() ? null : now)
      context.fill(path)
      if (this.drawing?.line === line || now - (all.at(-1)?.born ?? 0) < 700) wet = true
      else if (line.shown === 1) {
        line.dry = new Path2D()
        trace(line.dry, dots, dots.length, null)
      }
    }
    return wet
  }
}
