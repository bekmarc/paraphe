/* What you receive: the signature, ready to become an image or to be saved. */
import { bounds, trace } from './ink.ts'
import type { Dot } from './ink.ts'

/** Colour of the ink in the images, when none was chosen. Never the light one of a dark theme: paper is white. */
export const INK = '#16161a'
const MARGIN = 4

export type ImageOptions = {
  /** Colour of the ink. By default, the one of the component, or nearly black. */
  color?: string
  /** Transparent by default. JPEG has no transparency: choose a colour with it. */
  background?: string
}
export type PixelOptions = ImageOptions & {
  /** Pixels per point of the screen. 4 by default, sharp enough to print. */
  scale?: number
  /** `image/png` by default. */
  type?: 'image/png' | 'image/webp' | 'image/jpeg'
}

export type DrawnData = {
  kind: 'drawn'
  width: number
  height: number
  /** For each stroke: x, y, width, milliseconds, and again. */
  strokes: number[][]
}
export type TypedData = { kind: 'typed'; text: string }
/** Plain JSON. Save it to show the same signature again with `defaultValue`. */
export type SignatureData = DrawnData | TypedData

type Source = {
  data: () => SignatureData
  paint: (options: PixelOptions) => HTMLCanvasElement
  toSVG: (options?: ImageOptions) => string
}

/* A class and not a plain object: form libraries copy and compare plain objects deeply, thousands of numbers here,
   and leave the others alone. For the same reason `data` is on the prototype, where they do not look. */
export class SignatureValue {
  readonly kind: 'drawn' | 'typed'
  /** Cropped around the ink. Nothing is computed until you ask. */
  readonly toDataURL: (options?: PixelOptions) => string
  readonly toBlob: (options?: PixelOptions) => Promise<Blob>
  /** A drawn signature is made of real curves. A typed one is a picture inside the SVG: its font would not travel. */
  readonly toSVG: (options?: ImageOptions) => string
  /** `JSON.stringify` gives `data`, so a whole form can be sent or saved as it is. */
  readonly toJSON: () => SignatureData

  constructor(kind: 'drawn' | 'typed', { data, paint, toSVG }: Source) {
    this.kind = kind
    this.toDataURL = (options = {}) => paint(options).toDataURL(options.type ?? 'image/png', 0.95)
    this.toBlob = (options = {}) =>
      new Promise<Blob>((resolve, reject) => {
        paint(options).toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser could not make the image'))), options.type ?? 'image/png', 0.95)
      })
    this.toSVG = toSVG
    this.toJSON = data
  }

  get data(): SignatureData {
    return this.toJSON()
  }
}

/** What was saved, or a value of ours: the same to us. `null` when there is nothing to show. */
export function toData(value: SignatureValue | SignatureData | null | undefined): SignatureData | null {
  const data = value instanceof SignatureValue ? value.data : value
  if (!data) return null
  return (data.kind === 'typed' ? data.text?.trim() : data.strokes?.some((numbers) => numbers.length >= 4)) ? data : null
}

export function same(a: SignatureValue | SignatureData | null | undefined, b: SignatureValue | SignatureData | null | undefined) {
  return a === b || JSON.stringify(toData(a)) === JSON.stringify(toData(b))
}

const round = (value: number, digits: number) => Number(value.toFixed(digits))

/** One dot out of two is enough: they are still closer than 3 pixels. */
const thin = (dots: Dot[]) => dots.filter((_, i) => i % 2 === 0 || i === dots.length - 1)

/** A stroke that was saved keeps its numbers: saved again and again, nothing more is lost. */
const packed = new WeakMap<Dot[], number[]>()

const pack = (strokes: Dot[][], size: { width: number; height: number }): DrawnData => ({
  kind: 'drawn',
  width: round(size.width, 1),
  height: round(size.height, 1),
  strokes: strokes.map((dots) => packed.get(dots) ?? thin(dots).flatMap((dot) => [round(dot.x, 1), round(dot.y, 1), round(dot.width, 2), Math.round(dot.born - dots[0].born)])),
})

export const unpack = ({ strokes }: DrawnData): Dot[][] =>
  strokes
    .filter((numbers) => numbers.length >= 4)
    .map((numbers) => {
      const dots: Dot[] = []
      // Long ago: this ink is dry.
      for (let i = 0; i + 3 < numbers.length; i += 4) dots.push({ x: numbers[i], y: numbers[i + 1], width: numbers[i + 2], born: numbers[i + 3] - 1e7 })
      packed.set(dots, numbers)
      return dots
    })

function page(width: number, height: number, { scale = 4, background }: PixelOptions) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil((width + MARGIN * 2) * scale)
  canvas.height = Math.ceil((height + MARGIN * 2) * scale)
  const context = canvas.getContext('2d')!
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  return { canvas, context }
}

const safe = (value: string) => value.replace(/[&"<>]/g, (character) => `&#${character.charCodeAt(0)};`)

const svg = (width: number, height: number, background: string | undefined, content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${background ? `<rect width="100%" height="100%" fill="${safe(background)}"/>` : ''}${content}</svg>`

/** A run of dots with nearly the same width is one line. Round ends hide the passage from one to the next. */
function lines(dots: Dot[], left: number, top: number) {
  const place = (dot: Dot) => `${round(dot.x - left, 1)} ${round(dot.y - top, 1)}`
  if (dots.length === 1) return `<path stroke-width="${round(dots[0].width, 1)}" d="M${place(dots[0])}h0"/>`
  let result = ''
  let width = 0
  for (let i = 1; i < dots.length; i++) {
    const next = Math.max(0.15, round(Math.round((dots[i - 1].width + dots[i].width) / 0.3) * 0.15, 2))
    if (next !== width) {
      result += `${width ? '"/>' : ''}<path stroke-width="${next}" d="M${place(dots[i - 1])}`
      width = next
    }
    result += `L${place(dots[i])}`
  }
  return result + '"/>'
}

export function drawn(strokes: Dot[][], size: { width: number; height: number }, color: () => string | undefined): SignatureValue {
  const box = bounds(strokes)!
  let data: DrawnData | undefined
  return new SignatureValue('drawn', {
    data: () => (data ??= pack(strokes, size)),
    paint: (options) => {
      const { scale = 4 } = options
      const { canvas, context } = page(box.width, box.height, options)
      context.setTransform(scale, 0, 0, scale, (MARGIN - box.x) * scale, (MARGIN - box.y) * scale)
      context.fillStyle = options.color ?? color() ?? INK
      for (const dots of strokes) {
        const path = new Path2D()
        trace(path, dots, dots.length, null)
        context.fill(path)
      }
      return canvas
    },
    toSVG: ({ color: ink = color() ?? INK, background } = {}) =>
      svg(
        Math.ceil(box.width + MARGIN * 2),
        Math.ceil(box.height + MARGIN * 2),
        background,
        `<g fill="none" stroke="${safe(ink)}" stroke-linecap="round" stroke-linejoin="round">${strokes.map((dots) => lines(thin(dots), box.x - MARGIN, box.y - MARGIN)).join('')}</g>`,
      ),
  })
}

export function typed(text: string, font: () => string, color: () => string | undefined): SignatureValue {
  const paint = (options: PixelOptions) => {
    const { scale = 4 } = options
    const face = font()
    const ruler = document.createElement('canvas').getContext('2d')!
    ruler.font = face
    const ink = ruler.measureText(text)
    const { canvas, context } = page(ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight, ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent, options)
    context.setTransform(scale, 0, 0, scale, (MARGIN + ink.actualBoundingBoxLeft) * scale, (MARGIN + ink.actualBoundingBoxAscent) * scale)
    context.fillStyle = options.color ?? color() ?? INK
    context.font = face
    context.fillText(text, 0, 0)
    return canvas
  }
  const data: TypedData = { kind: 'typed', text }
  return new SignatureValue('typed', {
    data: () => data,
    paint,
    toSVG: ({ color: ink, background } = {}) => {
      const canvas = paint({ color: ink })
      const [width, height] = [canvas.width / 4, canvas.height / 4]
      return svg(width, height, background, `<title>${safe(text)}</title><image width="${width}" height="${height}" href="${canvas.toDataURL()}"/>`)
    },
  })
}
