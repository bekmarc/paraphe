import type { ReactNode } from 'react'

export type SignatureIcons = {
  undo: ReactNode
  clear: ReactNode
  /** Next to "Type instead". */
  type: ReactNode
  /** Next to "Draw instead". */
  draw: ReactNode
}

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)

export const defaultIcons: SignatureIcons = {
  undo: (
    <Icon>
      <path d="M7 4 3.5 7.5 7 11M4 7.5h7.5a4.25 4.25 0 0 1 0 8.5H8" />
    </Icon>
  ),
  clear: (
    <Icon>
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
    </Icon>
  ),
  type: (
    <Icon>
      <rect x="2" y="5" width="16" height="10.5" rx="2.2" />
      <path d="M5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01M7 12h6" />
    </Icon>
  ),
  draw: (
    <Icon>
      <path d="m3.5 16.5.9-3.6L13.2 4a1.8 1.8 0 0 1 2.6 0l.2.2a1.8 1.8 0 0 1 0 2.6l-8.9 8.8-3.6.9ZM11.8 5.5l2.7 2.7" />
    </Icon>
  ),
}
