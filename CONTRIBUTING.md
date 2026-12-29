# Contributing

Corrections are the most useful help: a movement that looks wrong, a sentence in a guide that is not right, a translation that sounds odd. Open an issue with the address of the page, or send a pull request.

## Where things are

| You want to change | File |
|---|---|
| a guide | `public/guide/en/<id>.json`, `public/guide/bn/<id>.json` |
| the words of the page | `public/guide/<language>/ui.json` (English text on the left, translation on the right) |
| name, muscles, mistakes | `public/exercises.json` |
| which hands and feet get an arrow | `src/oneside.json` |
| the page itself | `src/main.ts`, `src/style.css`, `index.html` |

The movements in `public/clips` are finished files. The scripts that build the clips and the realistic bodies are not in this repository yet, so for a wrong movement please open an issue.

A new language needs a `ui.json` with the same words as the others, and a line in `LANGS` in `src/main.ts`.

## Before you send it

```bash
npm install
npm test
npm run build
```

Look at the change in the browser too. For changes to the page, run the control test (see the README).

## Licences

Your contribution is under the MIT License of this repository. Only add files that you made yourself or whose licence allows it, and write the source into `THIRD-PARTY.md`. Do not add clips, pictures or text from paid libraries.
