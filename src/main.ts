import { Pad } from './pad'

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!
const main = $<HTMLElement>('main')
const status = $('.status')
const write = $<HTMLElement>('[data-set="write"]')
const done = $<HTMLElement>('[data-set="done"]')

const pad = new Pad($('canvas'), () => {
  main.dataset.empty = String(pad.empty)
  main.dataset.writing = String(pad.busy)
  main.dataset.done = String(pad.done)
  // After "Clear", undo is still there: that is how the signature comes back.
  write.inert = pad.done || (!pad.canUndo && !pad.busy)
  done.inert = !pad.done
})
write.inert = true

const on = (id: string, action: () => void) => $('#' + id).addEventListener('click', action)
on('undo', () => (pad.undo(), (status.textContent = 'Undone')))
on('clear', () => (pad.clear(), (status.textContent = 'Cleared. Undo brings it back.')))
on('done', () => {
  if (pad.empty) return
  pad.finish(true)
  $<HTMLElement>('#edit').focus({ preventScroll: true })
  status.textContent = 'Signed'
})
on('edit', () => (pad.finish(false), $<HTMLElement>('#done').focus({ preventScroll: true })))
on('replay', () => pad.replay())
on('save', async () => {
  const image = await pad.image()
  if (!image) return
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(image), download: 'signature.png' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
})
on('compare', () => {
  pad.beautiful = !pad.beautiful
  $('#compare').setAttribute('aria-pressed', String(!pad.beautiful))
})
addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
  event.preventDefault()
  if (event.shiftKey) pad.redo()
  else pad.undo()
})
Object.assign(window, { pad })
