# Paraphe

[Try it and read the documentation](https://paraphe.bekmarc.com) · [Français](README.fr.md)

A signature field for React: beautiful ink, undo, and a typed name for those who
cannot draw. No dependencies besides React.

<a href="https://paraphe.bekmarc.com/#/en">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://paraphe.bekmarc.com/demo-still.webp">
    <img src="https://paraphe.bekmarc.com/demo.webp" width="420" alt="A finger signs, undoes a stroke that went wrong, underlines the name, then replays the signature.">
  </picture>
</a>

```sh
npm install paraphe
```

## Usage

```tsx
import { Signature } from 'paraphe'

function Contract() {
  return (
    <Signature
      onDone={async (signature) => {
        const image = await signature.toBlob() // a transparent PNG, cropped around the ink
        // send it to your server
      }}
    />
  )
}
```

In a form, a name is enough:

```tsx
<form action={sign}>
  <Signature name="signature" required />
  <button>Sign</button>
</form>
```

## What it does

- **The ink looks like a pen.** Fast strokes are thin, slow ones are thick, trembling is
  reduced, and a pen that presses harder leaves more ink.
- **Nothing is lost.** Undo and redo, even after "Clear". The signature stays when the phone turns.
- **Everyone can sign.** Whoever cannot draw types their name.
- **The palm does not draw.** While someone writes with a pen, touches are ignored.

## Props

| | |
| --- | --- |
| `onChange` | After each change. Receives the signature, or `null` when there is none. |
| `onDone` | Adds a "Done" button. The signature can then be edited or replayed. |
| `name`, `required` | For forms. The browser asks for a missing signature. |
| `format` | How the form receives it: `'png'`, `'svg'` or `'json'`. |
| `value`, `onBlur`, `ref` | For form libraries, or when your code holds the signature. `null` empties the sheet. |
| `defaultValue` | The first signature, for example a `signature.data` saved earlier. |
| `color` | Colour of the ink, on screen and in the images. |
| `thickness` | 1 by default. Less for a finer pen, more for a marker. |
| `typing` | `false` removes the typed name. |
| `disabled` | |
| `labels` | All the text. `englishLabels` by default, `frenchLabels` is included. |
| `icons` | Your own icons: `undo`, `clear`, `type`, `draw`. |
| `className`, `classNames`, `style`, `unstyled` | Your look: one class for each part, or no look of ours at all. |

## With a form library

With React Hook Form, give it `field`, and the error, the focus and the reset work:

```tsx
<Controller
  name="signature"
  control={control}
  rules={{ required: 'Please sign' }}
  render={({ field, fieldState }) => <Signature {...field} aria-invalid={fieldState.invalid} />}
/>
```

It also works with TanStack Form, Formik, or anything that has a `value` and an `onChange`.

## The signature you receive

| | |
| --- | --- |
| `toBlob(options)`, `toDataURL(options)` | PNG, JPEG or WebP. Options: `type`, `scale`, `color`, `background`. |
| `toSVG(options)` | Real curves when it was drawn. |
| `data` | Plain JSON, to show the same signature again with `defaultValue`. |
| `kind` | `'drawn'` or `'typed'`. |

## Your own buttons

`useSignature` gives the sheet without our buttons:

```tsx
const signature = useSignature()

<canvas ref={signature.ref} className="h-40 w-full" />
<button onClick={signature.undo} disabled={!signature.canUndo}>Undo</button>
```

It also returns `redo`, `clear`, `replay`, `finish`, `edit`, `load`, `value`, `writing`, `canRedo` and `done`.

## Good to know

- This is the picture of a signature, not a certified electronic signature. What it is
  worth in court depends on your country and on what you keep with it.
- Colours are CSS variables: `--signature-ink`, `--signature-surface`, `--signature-button`,
  `--signature-muted`, `--signature-line`, `--signature-danger`, `--signature-radius`, `--signature-height`.
- A typed name uses a handwriting font of the device, so it changes from one to another.
  Choose yours with `--signature-font`.
- Tried with Vite, Next.js, React 18 and React 19, in Chrome on a computer, on an iPad and on
  an Android phone. Not tried yet in Firefox, or with a screen reader.

## Development

```sh
npm install
npm run dev      # a page to try the component, on http://localhost:5187
npm test
npm run build
```

## Thanks

To [Sonner](https://github.com/emilkowalski/sonner) and
[Vaul](https://github.com/emilkowalski/vaul), by Emil Kowalski, for showing how good a
small component can be.

MIT
