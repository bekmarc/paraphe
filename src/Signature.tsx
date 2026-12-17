'use client'

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, ChangeEvent, CSSProperties, FocusEvent, HTMLAttributes, KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { defaultIcons } from './icons.tsx'
import type { SignatureIcons } from './icons.tsx'
import { englishLabels } from './labels.ts'
import type { SignatureLabels } from './labels.ts'
import { useChange, useIsomorphicLayoutEffect, useSignature } from './useSignature.ts'
import { same, toData, typed } from './value.ts'
import type { SignatureData, SignatureValue } from './value.ts'

/** The parts you can give a class to. `tool` is for the small buttons on the sheet. */
export type SignatureClassNames = Partial<Record<'sheet' | 'canvas' | 'guide' | 'line' | 'input' | 'tool' | 'bar' | 'button' | 'done', string>>

/** What a form receives: an image, or the JSON of `signature.data`. */
export type SignatureFormat = 'png' | 'svg' | 'json'

type Own = {
  /** The signature, when your code or a form library holds it: what `onChange` gave, or a `signature.data` saved earlier. `null` empties the sheet. */
  value?: SignatureValue | SignatureData | null
  /** After each stroke, undo, clear, or letter typed. `null` when there is no signature. */
  onChange?: (signature: SignatureValue | null) => void
  /** Adds a "Done" button. The signature then comes to the middle, and can be edited or replayed. */
  onDone?: (signature: SignatureValue) => void
  /** A signature saved earlier, from `signature.data`. */
  defaultValue?: SignatureValue | SignatureData | null
  /** The focus has left the whole component. */
  onBlur?: (event: FocusEvent<HTMLElement>) => void
  /** Goes on the field, so that `<label htmlFor>` works. */
  id?: string
  /** Sends the signature with the form around it. */
  name?: string
  /** How it is sent: a PNG data URL, an SVG, or the JSON to show it again. */
  format?: SignatureFormat
  /** The form around it cannot be sent without a signature. */
  required?: boolean
  disabled?: boolean
  /** Lets people type their name. Without it, whoever cannot draw cannot sign. */
  typing?: boolean
  /** Colour of the ink, on screen and in the images. */
  color?: string
  /** 1 for a normal pen, less for a finer one, more for a marker. */
  thickness?: number
  /** All the text, including what screen readers say. */
  labels?: SignatureLabels
  /** Your own icons. The ones you leave out keep ours. */
  icons?: Partial<SignatureIcons>
  className?: string
  classNames?: SignatureClassNames
  /** Removes our colours, sizes and corners, and keeps the ink and the animations: your classes do the rest. */
  unstyled?: boolean
  style?: CSSProperties
}
/** The other attributes go on the root element, and those for screen readers where they are read. */
export type SignatureProps = Own & Omit<HTMLAttributes<HTMLDivElement>, keyof Own | 'role' | 'children' | 'dangerouslySetInnerHTML'>

export type SignatureHandle = { focus: () => void; undo: () => void; redo: () => void; clear: () => void; replay: () => void }

/** Size of a typed name, in pixels. A long one gets smaller. */
const LARGEST = 44
const SMALLEST = 16

type ActionProps = ButtonHTMLAttributes<HTMLButtonElement> & { shown: boolean }
const Action = forwardRef<HTMLButtonElement, ActionProps>(function Action({ shown, ...props }, ref) {
  return <button ref={ref} type="button" data-signature-button="" data-shown={shown} {...props} />
})

export const Signature = forwardRef<SignatureHandle, SignatureProps>(function Signature(
  {
    value: given,
    defaultValue,
    onChange,
    onDone,
    onBlur,
    onKeyDown,
    id,
    name,
    format = 'png',
    required = false,
    disabled = false,
    typing = true,
    color,
    thickness,
    labels = englishLabels,
    icons,
    className,
    classNames = {},
    unstyled = false,
    style,
    'aria-label': ariaLabel,
    'aria-labelledby': labelledBy,
    'aria-describedby': describedBy,
    'aria-errormessage': errorMessage,
    'aria-invalid': ariaInvalid,
    'aria-required': ariaRequired,
    ...rest
  },
  ref,
) {
  const [first] = useState(() => toData(given ?? defaultValue))
  const sheet = useSignature({ defaultValue: first?.kind === 'drawn' ? first : null, color, thickness, disabled })
  const [drawing, setDrawing] = useState(first?.kind !== 'typed')
  const [text, setText] = useState(first?.kind === 'typed' ? first.text : '')
  const [typedDone, setTypedDone] = useState(false)
  const [said, setSaid] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const latestColor = useRef(color)
  /** The text of the `<label>`: the name of the buttons' group too. */
  const [labelText, setLabelText] = useState('')
  /** While drawing, the typed name is kept aside, once it has faded out. */
  const [aside, setAside] = useState(drawing)
  const invalid = ariaInvalid !== undefined && ariaInvalid !== false && ariaInvalid !== 'false'

  const written = text.trim()
  const typedValue = useMemo(() => {
    const font = () => {
      const { fontStyle, fontWeight, fontFamily } = getComputedStyle(input.current!)
      return `${fontStyle} ${fontWeight} ${LARGEST}px ${fontFamily}`
    }
    return written ? typed(written, font, () => latestColor.current) : null
  }, [written])
  const image = { ...defaultIcons, ...icons }
  const value = drawing ? sheet.value : typedValue
  const done = drawing ? sheet.done : typedDone
  const loaded = useRef(false)
  /** What we gave and have not seen come back. */
  const sent = useRef<(SignatureValue | null)[]>([])
  const tell = (next: SignatureValue | null) => {
    sent.current = [...sent.current.slice(-20), next]
    onChange?.(next)
  }
  useChange(value, tell, loaded)

  const load = (next: SignatureData | null) => {
    setTypedDone(false)
    setDrawing(next?.kind !== 'typed')
    setText(next?.kind === 'typed' ? next.text : '')
    sheet.load(next?.kind === 'drawn' ? next : null)
  }
  // Only when it changes. What comes back from us can be late, and people may have written more since: it is not an order.
  const previous = useRef(given)
  useIsomorphicLayoutEffect(() => {
    if (same(given, previous.current)) return
    previous.current = given
    const echo = sent.current.findIndex((each) => same(each, given))
    sent.current = sent.current.slice(echo + 1)
    if (echo >= 0 || same(given, value)) return
    loaded.current = true
    load(toData(given))
  }, [given])

  const undo = () => {
    sheet.undo()
    setSaid(labels.undone)
  }
  const clear = () => {
    if (drawing) {
      sheet.clear()
      setSaid(labels.cleared)
    } else {
      setText('')
      input.current?.focus()
    }
  }
  /** While nothing is drawn, the field of the name is what people reach: typing there is enough to sign. */
  const write = (event: ChangeEvent<HTMLInputElement>) => {
    // Never by itself, when the browser fills in a whole form: signing is done on purpose.
    if (!typing || (drawing && document.activeElement !== input.current)) return
    setText(event.target.value)
    setDrawing(false)
  }
  const edit = () => {
    sheet.edit()
    setTypedDone(false)
  }
  const reset = () => {
    edit()
    sheet.clear()
    setText('')
  }
  const finish = () => {
    if (!value) return
    if (drawing) sheet.finish()
    else setTypedDone(true)
    onDone!(value)
  }
  const swap = () => {
    // Right now, and not after the next paint: an iPhone only opens its keyboard during the tap.
    flushSync(() => {
      setDrawing(!drawing)
      setSaid('')
    })
    if (drawing) input.current?.focus({ preventScroll: true })
  }
  const focus = () => {
    const target = drawing && value ? root.current!.querySelector<HTMLElement>('button[data-shown=true]:enabled') : input.current
    ;(target ?? input.current!).focus()
    if (invalid && !value) remind()
  }
  useImperativeHandle(ref, () => ({ focus, undo: sheet.undo, redo: sheet.redo, clear: reset, replay: sheet.replay }))

  // The image is only made when the form is really sent.
  const latest = useRef({ send: (): string | null => null, reset })
  useIsomorphicLayoutEffect(() => {
    latestColor.current = color
    latest.current = {
      send: () => {
        if (disabled) return null
        if (!value) return ''
        return format === 'json' ? JSON.stringify(value) : format === 'svg' ? value.toSVG() : value.toDataURL()
      },
      // As for any field: back to the first value. When you hold the value, it is yours to change.
      reset: () => given === undefined && load(first),
    }
  })
  useEffect(() => {
    const form = input.current!.form
    if (!form) return
    const fill = (event: FormDataEvent) => {
      const sent = name ? latest.current.send() : null
      if (sent !== null) event.formData.set(name!, sent)
    }
    const empty = () => void latest.current.reset()
    form.addEventListener('formdata', fill)
    form.addEventListener('reset', empty)
    return () => {
      form.removeEventListener('formdata', fill)
      form.removeEventListener('reset', empty)
    }
  }, [name])

  useEffect(() => setLabelText(input.current!.labels?.[0]?.textContent?.trim() ?? ''))
  useEffect(() => {
    if (!drawing) return setAside(false)
    const timer = setTimeout(() => setAside(true), 150)
    return () => clearTimeout(timer)
  }, [drawing])

  // The place to sign draws itself when people can see it, not before, at the bottom of a long form.
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setSeen(true)
        observer.disconnect()
      },
      { threshold: 0.5 },
    )
    observer.observe(page.current!)
    return () => observer.disconnect()
  }, [])

  /** The signature is missing: the line shakes, and the words are written again. */
  const remind = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const [line, guide] = ['line', 'guide'].map((part) => page.current!.querySelector(`[data-signature-${part}]`)!)
    line.animate({ transform: [0, -6, 5, -3, 2, 0].map((x) => `translateX(${x}px)`) }, { duration: 360, easing: 'ease-out' })
    for (const animation of guide.getAnimations())
      if (animation instanceof CSSAnimation) {
        animation.currentTime = Number(animation.effect?.getTiming().delay ?? 0)
        animation.play()
      }
  }
  // `invalid` also comes from a silent check. Only a real sending puts the focus here, right after.
  const refused = () => void requestAnimationFrame(() => document.activeElement === input.current && remind())
  // The error can also come from your code, or from a form library.
  const wasInvalid = useRef(invalid)
  useEffect(() => {
    if (invalid && !wasInvalid.current && !value) remind()
    wasInvalid.current = invalid
  }, [invalid])

  // A long name gets smaller instead of going out of the sheet.
  useIsomorphicLayoutEffect(() => {
    const field = input.current
    if (!field) return
    const fit = () => {
      field.style.setProperty('--_size', `${LARGEST}px`)
      // `scrollWidth` is rounded: one pixel too much is nothing.
      const room = field.scrollWidth - field.clientWidth > 1 ? (field.clientWidth / field.scrollWidth) * 0.98 : 1
      field.style.setProperty('--_size', `${Math.max(SMALLEST, Math.floor(LARGEST * room))}px`)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)
    // The font can arrive after the text.
    void document.fonts?.ready.then(fit)
    return () => observer.disconnect()
  }, [text, typing])

  // A button that goes away gives its focus to one that stays.
  useEffect(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLButtonElement) || active.dataset.shown !== 'false' || !root.current?.contains(active)) return
    const next = done ? root.current.querySelector<HTMLElement>('[data-signature-edit]') : drawing ? (toggle.current ?? root.current.querySelector('canvas')) : input.current
    next?.focus({ preventScroll: true })
  }, [done, drawing, value, sheet.canUndo])

  const shortcuts = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    // In the text field, the browser already undoes.
    if (!drawing || !(event.ctrlKey || event.metaKey) || event.altKey) return
    const key = event.key.toLowerCase()
    const redo = key === 'y' || (key === 'z' && event.shiftKey)
    if (!redo && key !== 'z') return
    event.preventDefault()
    if (redo && sheet.canRedo) {
      sheet.redo()
      setSaid(labels.redone)
    } else if (!redo && sheet.canUndo) undo()
  }

  // Two signatures on a page must not have the same name.
  const named = labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': ariaLabel ?? (labelText || labels.signature) }
  const reachable = !(drawing && value)

  return (
    <div
      {...rest}
      ref={root}
      role="group"
      {...named}
      aria-describedby={reachable ? undefined : describedBy}
      data-signature=""
      data-mode={drawing ? 'draw' : 'type'}
      data-empty={value === null && !sheet.writing}
      data-writing={sheet.writing}
      data-done={done}
      data-invalid={invalid ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
      data-signature-unstyled={unstyled ? '' : undefined}
      className={className}
      style={style}
      onKeyDown={shortcuts}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.(event)
      }}
    >
      <div ref={page} data-signature-sheet="" data-seen={seen} className={classNames.sheet}>
        <div data-signature-line="" aria-hidden="true" className={classNames.line}>
          <svg viewBox="0 0 14 14">
            <path pathLength={1} d="M2 2l10 10" />
            <path pathLength={1} d="M12 2L2 12" />
          </svg>
          <i />
        </div>
        <span data-signature-guide="" aria-hidden="true" className={classNames.guide}>
          {labels.signHere}
        </span>
        <canvas ref={sheet.ref} tabIndex={-1} role="img" aria-label={sheet.value ? labels.signed : labels.empty} className={classNames.canvas} />
        {/* The field itself: it has the label, the errors, and the focus when the signature is missing. Invisible while drawing,
            and then the sheet shows the focus for it. */}
        <input
          ref={input}
          id={id}
          type="text"
          value={drawing && aside ? '' : text}
          onChange={write}
          onInvalid={refused}
          readOnly={typedDone}
          required={required && !value}
          disabled={disabled}
          tabIndex={typing ? undefined : -1}
          // No keyboard on the screen before people choose to type.
          inputMode={drawing ? 'none' : undefined}
          {...named}
          aria-describedby={describedBy}
          aria-errormessage={errorMessage}
          aria-invalid={ariaInvalid}
          aria-required={ariaRequired ?? (required || undefined)}
          placeholder={typing ? labels.yourName : undefined}
          autoComplete={drawing ? 'off' : 'name'}
          autoCapitalize="words"
          spellCheck={false}
          maxLength={120}
          data-signature-input=""
          className={classNames.input}
          style={color ? { color } : undefined}
        />
        {/* Next to the ink they change, and out of the way of what comes after. */}
        <div data-signature-tools="">
          {drawing && (
            <Action shown={!done && sheet.canUndo} disabled={disabled} onClick={undo} aria-label={labels.undo} title={labels.undo} className={classNames.tool} data-signature-tool="">
              <span aria-hidden="true" data-signature-icon="">
                {image.undo}
              </span>
            </Action>
          )}
          <Action shown={!done && value !== null} disabled={disabled} onClick={clear} aria-label={labels.clear} title={labels.clear} className={classNames.tool} data-signature-tool="">
            <span aria-hidden="true" data-signature-icon="">
              {image.clear}
            </span>
          </Action>
        </div>
      </div>
      <div data-signature-bar="" className={classNames.bar}>
        <div data-signature-set="">
          {typing && (
            <Action ref={toggle} shown={!done} disabled={disabled} onClick={swap} className={classNames.button} data-signature-swap="">
              <span aria-hidden="true" data-signature-icon="">
                {drawing ? image.type : image.draw}
              </span>
              {drawing ? labels.type : labels.draw}
            </Action>
          )}
          {onDone && (
            <Action shown={!done && value !== null} disabled={disabled} onClick={finish} className={classNames.done ?? classNames.button} data-signature-main="">
              {labels.done}
            </Action>
          )}
        </div>
        {onDone && (
          <div data-signature-set="">
            <Action shown={done} disabled={disabled} onClick={edit} className={classNames.button} data-signature-edit="">
              {labels.edit}
            </Action>
            {drawing && (
              <Action shown={done} onClick={sheet.replay} className={classNames.button}>
                {labels.replay}
              </Action>
            )}
          </div>
        )}
      </div>
      <span role="status" data-signature-hidden="">
        {said}
      </span>
    </div>
  )
})
