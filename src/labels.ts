export type SignatureLabels = {
  /** Name of the field, for screen readers, when it has no `<label>` and no `aria-label`. */
  signature: string
  /** On the sheet, before the first stroke. */
  signHere: string
  /** For screen readers: what is on the sheet. */
  empty: string
  signed: string
  undo: string
  clear: string
  type: string
  draw: string
  /** What the field shows while empty, when typing. */
  yourName: string
  done: string
  edit: string
  replay: string
  /** Said by screen readers after each action. */
  undone: string
  redone: string
  cleared: string
}

export const englishLabels: SignatureLabels = {
  signature: 'Signature',
  signHere: 'Sign here',
  empty: 'Empty signature. Draw with a finger, a pen or the mouse.',
  signed: 'Your signature',
  undo: 'Undo',
  clear: 'Clear',
  type: 'Type instead',
  draw: 'Draw instead',
  yourName: 'Your name',
  done: 'Done',
  edit: 'Edit',
  replay: 'Replay',
  undone: 'Undone',
  redone: 'Redone',
  cleared: 'Cleared. Undo brings it back.',
}

export const frenchLabels: SignatureLabels = {
  signature: 'Signature',
  signHere: 'Signez ici',
  empty: 'Signature vide. Dessinez au doigt, au stylet ou à la souris.',
  signed: 'Votre signature',
  undo: 'Annuler',
  clear: 'Effacer',
  type: 'Taper mon nom',
  draw: 'Dessiner',
  yourName: 'Votre nom',
  done: 'Terminer',
  edit: 'Modifier',
  replay: 'Revoir',
  undone: 'Annulé',
  redone: 'Rétabli',
  cleared: 'Effacé. « Annuler » fait tout revenir.',
}
