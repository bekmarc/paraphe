/* To try the component while it is being made. Not part of the package. */
import { StrictMode, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { frenchLabels, Signature, useSignature } from '../src/index.ts'
import type { SignatureData, SignatureHandle, SignatureValue } from '../src/index.ts'
import './playground.css'

const Example = ({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) => (
  <section id={id}>
    <h2>{title}</h2>
    <p>{note}</p>
    {children}
  </section>
)

function Simple() {
  const [value, setValue] = useState<SignatureValue | null>(null)
  return (
    <>
      <Signature onChange={setValue} onDone={() => {}} />
      <div className="paper">{value ? <img alt="The image you receive" src={value.toDataURL()} /> : 'The image you receive will be here'}</div>
    </>
  )
}

function Form() {
  const [sent, setSent] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const image = String(new FormData(event.currentTarget).get('signature'))
    setSent(`Sent: ${image.slice(0, 22)}… (${Math.round((image.length * 0.75) / 1024)} KB)`)
  }
  return (
    <form onSubmit={submit}>
      <Signature name="signature" required labels={frenchLabels} color="#1d3fbb" style={{ '--signature-height': '160px', '--signature-surface': '#f2f5ff' } as CSSProperties} />
      <div className="row">
        <button type="submit">Send</button>
        <button type="reset">Reset</button>
        <output>{sent}</output>
      </div>
    </form>
  )
}

function Saved() {
  const [data, setData] = useState<SignatureData | null>(() => JSON.parse(localStorage.getItem('signature') ?? 'null'))
  const handle = useRef<SignatureHandle>(null)
  const save = (value: SignatureValue | null) => {
    if (value) localStorage.setItem('signature', JSON.stringify(value.data))
    else localStorage.removeItem('signature')
    setData(value?.data ?? null)
  }
  return (
    <>
      <Signature ref={handle} defaultValue={data} onChange={save} />
      <div className="row">
        <button type="button" onClick={() => handle.current!.replay()}>
          Replay
        </button>
        <output>{data ? `${Math.max(1, Math.round(JSON.stringify(data).length / 1024))} KB saved` : 'Nothing saved'}</output>
      </div>
    </>
  )
}

function Headless() {
  const signature = useSignature()
  return (
    <div className="ticket">
      <canvas ref={signature.ref} role="img" aria-label="Signature" />
      <button type="button" aria-label="Undo" onClick={signature.undo} disabled={!signature.canUndo}>
        ↶
      </button>
      <button type="button" aria-label="Redo" onClick={signature.redo} disabled={!signature.canRedo}>
        ↷
      </button>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>Paraphe</h1>
      <Example id="simple" title="The component" note="Sign, then press Done.">
        <Simple />
      </Example>
      <Example id="form" title="In a form" note="In French, in blue. Try to send it empty.">
        <Form />
      </Example>
      <Example id="saved" title="Saved" note="Sign, then reload the page.">
        <Saved />
      </Example>
      <Example id="unstyled" title="Unstyled" note="Your classes do the rest.">
        <Signature unstyled classNames={{ sheet: 'mine-sheet', button: 'mine-button', tool: 'mine-button', bar: 'mine-bar' }} />
      </Example>
      <Example id="hook" title="Only the hook" note="One canvas, your own buttons.">
        <Headless />
      </Example>
    </main>
  </StrictMode>,
)
