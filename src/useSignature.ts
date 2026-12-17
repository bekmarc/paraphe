'use client'

/* For those who draw everything themselves: one canvas, and what to do with it. */

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Sheet } from './sheet.ts'
import type { DrawnData, SignatureValue } from './value.ts'
import './styles.css'

export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export type UseSignatureOptions = {
  /** After each stroke, undo, redo and clear. `null` when the sheet is empty. */
  onChange?: (signature: SignatureValue | null) => void
  /** A drawn signature saved earlier, from `signature.data`. */
  defaultValue?: DrawnData | null
  /** Colour of the ink. Without it, the text colour of the canvas. */
  color?: string
  /** 1 for a normal pen, less for a finer one, more for a marker. */
  thickness?: number
  disabled?: boolean
}

/** Tells about a change once, and never about the first value. `given`: this one came from you, you know it. */
export function useChange(value: SignatureValue | null, onChange?: (signature: SignatureValue | null) => void, given?: { current: boolean }) {
  const last = useRef(value)
  useEffect(() => {
    if (last.current === value) return
    last.current = value
    if (given?.current) given.current = false
    else onChange?.(value)
  })
}

export function useSignature({ onChange, defaultValue, color, thickness = 1, disabled = false }: UseSignatureOptions = {}) {
  const [sheet] = useState(() => new Sheet(defaultValue))
  const state = useSyncExternalStore(sheet.subscribe, sheet.getState, sheet.getState)
  useIsomorphicLayoutEffect(() => {
    sheet.color = color
    sheet.thickness = thickness
    sheet.disabled = disabled
    sheet.wake()
  }, [sheet, color, thickness, disabled])
  useChange(state.value, onChange)
  const { attach: ref, undo, redo, clear, finish, edit, replay, load } = sheet
  return { ...state, ref, undo, redo, clear, finish, edit, replay, load }
}
