'use client'

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { defaultIcons } from './icons.tsx'
import type { SignatureIcons } from './icons.tsx'
import { englishLabels } from './labels.ts'
import type { SignatureLabels } from './labels.ts'
import { useChange, useIsomorphicLayoutEffect, useSignature } from './useSignature.ts'
import { typed } from './value.ts'
import type { SignatureData, SignatureValue } from './value.ts'

/** The parts you can give a class to. `tool` is for the small buttons on the sheet. */
export type SignatureClassNames = Partial<Record<'sheet' | 'canvas' | 'guide' | 'line' | 'input' | 'tool' | 'bar' | 'button' | 'done', string>>

export type SignatureProps = {
  /** After each stroke, undo, clear, or letter typed. `null` when there is no signature. */
  onChange?: (signature: SignatureValue | null) => void
  /** Adds a "Done" button. The signature then comes to the middle, and can be edited or replayed. */
  onDone?: (signature: SignatureValue) => void
  /** A signature saved earlier, from `signature.data`. */
  defaultValue?: SignatureData | null
  /** Sends the signature with the form around it, as a PNG data URL. */
  name?: string
  /** The form around it cannot be sent without a signature. */
  required?: boolean
  disabled?: boolean
  /** Lets people type their name. Without it, whoever cannot draw cannot sign. */
  typing?: boolean
  /** Colour of the ink, on screen and in the images. */
  color?: string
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

export type SignatureHandle = { undo: () => void; redo: () => void; clear: () => void; replay: () => void }

/** Size of a typed name, in pixels. A long one gets smaller. */
const LARGEST = 44
const SMALLEST = 16

type ActionProps = ButtonHTMLAttributes<HTMLButtonElement> & { shown: boolean }
const Action = forwardRef<HTMLButtonElement, ActionProps>(function Action({ shown, ...props }, ref) {
  return <button ref={ref} type="button" data-signature-button="" data-shown={shown} {...props} />
})

export const Signature = forwardRef<SignatureHandle, SignatureProps>(function Signature(
  { onChange, onDone, defaultValue = null, name, required = false, disabled = false, typing = true, color, labels = englishLabels, icons, className, classNames = {}, unstyled = false, style },
  ref,
) {
  const sheet = useSignature({ defaultValue: defaultValue?.kind === 'drawn' ? defaultValue : null, color, disabled })
  const [drawing, setDrawing] = useState(defaultValue?.kind !== 'typed')
  const [text, setText] = useState(defaultValue?.kind === 'typed' ? defaultValue.text : '')
  const [typedDone, setTypedDone] = useState(false)
  const [said, setSaid] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const proof = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const latestColor = useRef(color)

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
  useChange(value, onChange)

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
  useImperativeHandle(ref, () => ({ undo: sheet.undo, redo: sheet.redo, clear: reset, replay: sheet.replay }))

  // The image is only made when the form is really sent.
  const latest = useRef({ image: (): string | null => null, reset })
  useIsomorphicLayoutEffect(() => {
    latestColor.current = color
    latest.current = { image: () => (disabled ? null : (value?.toDataURL() ?? '')), reset }
  })
  useEffect(() => {
    const form = proof.current?.form
    if (!form) return
    const fill = (event: FormDataEvent) => {
      const image = name ? latest.current.image() : null
      if (image !== null) event.formData.set(name!, image)
    }
    const empty = () => latest.current.reset()
    form.addEventListener('formdata', fill)
    form.addEventListener('reset', empty)
    return () => {
      form.removeEventListener('formdata', fill)
      form.removeEventListener('reset', empty)
    }
  }, [name, required])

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

  /** The form was sent without a signature: the line shakes, and the words are written again. */
  const remind = () => {
    // `invalid` also comes from a silent check. Only a real sending puts the focus here, right after.
    requestAnimationFrame(() => {
      if (document.activeElement !== proof.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const [line, guide] = ['line', 'guide'].map((part) => page.current!.querySelector(`[data-signature-${part}]`)!)
      line.animate({ transform: [0, -6, 5, -3, 2, 0].map((x) => `translateX(${x}px)`) }, { duration: 360, easing: 'ease-out' })
      for (const animation of guide.getAnimations())
        if (animation instanceof CSSAnimation) {
          animation.currentTime = Number(animation.effect?.getTiming().delay ?? 0)
          animation.play()
        }
    })
  }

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

  const onKeyDown = (event: KeyboardEvent) => {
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

  return (
    <div
      ref={root}
      role="group"
      aria-label={labels.signature}
      data-signature=""
      data-mode={drawing ? 'draw' : 'type'}
      data-empty={value === null && !sheet.writing}
      data-writing={sheet.writing}
      data-done={done}
      data-disabled={disabled ? '' : undefined}
      data-signature-unstyled={unstyled ? '' : undefined}
      className={className}
      style={style}
      onKeyDown={onKeyDown}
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
        {typing && (
          <input
            ref={input}
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            readOnly={typedDone}
            disabled={disabled}
            aria-label={labels.yourName}
            placeholder={labels.yourName}
            autoComplete="name"
            autoCapitalize="words"
            spellCheck={false}
            maxLength={120}
            data-signature-input=""
            className={classNames.input}
            style={color ? { color } : undefined}
          />
        )}
        {(name !== undefined || required) && (
          // Lets the browser say "fill in this field", at the right place. It then gets the focus, so it has a name.
          <input
            ref={proof}
            type="text"
            tabIndex={-1}
            aria-label={labels.signature}
            autoComplete="off"
            required={required}
            disabled={disabled}
            value={value ? '1' : ''}
            onChange={() => {}}
            onInvalid={remind}
            data-signature-proof=""
          />
        )}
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
