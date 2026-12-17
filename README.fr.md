# Paraphe

[L’essayer et lire la documentation](https://paraphe.bekmarc.com/#/fr/getting-started) · [English](README.md)

Un champ de signature pour React : une belle encre, l'annulation, et un nom à taper
pour ceux qui ne peuvent pas dessiner. Aucune dépendance à part React.

<a href="https://paraphe.bekmarc.com/#/fr">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://paraphe.bekmarc.com/demo-still.webp">
    <img src="https://paraphe.bekmarc.com/demo.webp" width="420" alt="Un doigt signe, annule un trait raté, souligne le nom, puis rejoue la signature.">
  </picture>
</a>

```sh
npm install paraphe
```

## Utilisation

```tsx
import { Signature, frenchLabels } from 'paraphe'

function Contrat() {
  return (
    <Signature
      labels={frenchLabels}
      onDone={async (signature) => {
        const image = await signature.toBlob() // un PNG transparent, recadré autour de l'encre
        // envoie-la à ton serveur
      }}
    />
  )
}
```

Dans un formulaire, un nom suffit :

```tsx
<form action={signer}>
  <Signature name="signature" required labels={frenchLabels} />
  <button>Signer</button>
</form>
```

## Ce qu'il fait

- **L'encre ressemble à celle d'un stylo.** Un trait rapide est fin, un trait lent est épais, les
  tremblements sont réduits, et un stylet qui appuie plus fort laisse plus d'encre.
- **Rien ne se perd.** On peut annuler et rétablir, même après « Effacer ». La signature reste quand
  on tourne le téléphone.
- **Tout le monde peut signer.** Ceux qui ne peuvent pas dessiner tapent leur nom.
- **La paume ne dessine pas.** Pendant qu'on écrit au stylet, les doigts sont ignorés.

## Props

| | |
| --- | --- |
| `onChange` | Après chaque changement. Reçoit la signature, ou `null` s'il n'y en a pas. |
| `onDone` | Ajoute un bouton « Terminer ». La signature peut ensuite être modifiée ou revue. |
| `name`, `required` | Pour les formulaires. Le navigateur réclame une signature manquante. |
| `format` | Comment le formulaire la reçoit : `'png'`, `'svg'` ou `'json'`. |
| `value`, `onBlur`, `ref` | Pour les bibliothèques de formulaires, ou quand ton code garde la signature. `null` vide la feuille. |
| `defaultValue` | La première signature, par exemple un `signature.data` enregistré plus tôt. |
| `color` | Couleur de l'encre, à l'écran et dans les images. |
| `thickness` | 1 par défaut. Moins pour un stylo plus fin, plus pour un feutre. |
| `typing` | `false` retire le nom à taper. |
| `disabled` | |
| `labels` | Tous les textes. `englishLabels` par défaut, `frenchLabels` est fourni. |
| `icons` | Tes propres icônes : `undo`, `clear`, `type`, `draw`. |
| `className`, `classNames`, `style`, `unstyled` | Ton style : une classe par partie, ou plus rien du nôtre. |

## Avec une bibliothèque de formulaires

Avec React Hook Form, donne-lui `field` : l'erreur, le focus et la remise à zéro marchent.

```tsx
<Controller
  name="signature"
  control={control}
  rules={{ required: 'Signez ici' }}
  render={({ field, fieldState }) => <Signature {...field} aria-invalid={fieldState.invalid} />}
/>
```

Il marche aussi avec TanStack Form, Formik, ou tout ce qui a un `value` et un `onChange`.

## La signature reçue

| | |
| --- | --- |
| `toBlob(options)`, `toDataURL(options)` | PNG, JPEG ou WebP. Options : `type`, `scale`, `color`, `background`. |
| `toSVG(options)` | De vraies courbes si elle a été dessinée. |
| `data` | Du JSON, pour remontrer la même signature avec `defaultValue`. |
| `kind` | `'drawn'` (dessinée) ou `'typed'` (tapée). |

## Tes propres boutons

`useSignature` donne la feuille sans nos boutons :

```tsx
const signature = useSignature()

<canvas ref={signature.ref} className="h-40 w-full" />
<button onClick={signature.undo} disabled={!signature.canUndo}>Annuler</button>
```

Il renvoie aussi `redo`, `clear`, `replay`, `finish`, `edit`, `load`, `value`, `writing`, `canRedo` et `done`.

## Bon à savoir

- C'est l'image d'une signature, pas une signature électronique certifiée. Sa valeur en justice
  dépend de ton pays et de ce que tu conserves avec elle.
- Les couleurs sont des variables CSS : `--signature-ink`, `--signature-surface`, `--signature-button`,
  `--signature-muted`, `--signature-line`, `--signature-danger`, `--signature-radius`, `--signature-height`.
- Un nom tapé utilise une police manuscrite de l'appareil : elle change donc de l'un à l'autre.
  Choisis la tienne avec `--signature-font`.
- Essayé avec Vite, Next.js, React 18 et React 19, dans Chrome sur ordinateur, sur un iPad et sur
  un téléphone Android. Pas encore essayé dans Firefox, ni avec un lecteur d'écran.

## Développement

```sh
npm install
npm run dev      # une page pour essayer le composant, sur http://localhost:5187
npm test
npm run build
```

## Merci

À [Sonner](https://github.com/emilkowalski/sonner) et
[Vaul](https://github.com/emilkowalski/vaul), d'Emil Kowalski, qui montrent à quel point un petit
composant peut être bon.

MIT
