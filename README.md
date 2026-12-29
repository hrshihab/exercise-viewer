# Exercise viewer

**Gym exercises in 3D, in the browser. Turn the body, see which muscles work, and compare the right form with the common mistakes.**

<p>
<img src="docs/lat-pulldown-anatomy.webp" width="49%" alt="A man does a lat pulldown, shown as white anatomy with the working muscles in red">
<img src="docs/lat-pulldown-realistic.webp" width="49%" alt="The same lat pulldown with realistic skin">
<img src="docs/cable-chest-press-anatomy.webp" width="49%" alt="A man does a cable chest press, shown as white anatomy with the working muscles in red">
<img src="docs/cable-chest-press-realistic.webp" width="49%" alt="The same cable chest press with realistic skin">
</p>

Preview with sound: [46 seconds](https://github.com/hrshihab/exercise-viewer/releases/download/v0.1.0/exercise-viewer-preview.mp4) or [20 seconds, for a phone](https://github.com/hrshihab/exercise-viewer/releases/download/v0.1.0/exercise-viewer-reel.mp4).

Every exercise is a small motion file (about 160 KB) that is drawn live. It is not a video, so you can look at it from any side, slow it down, stop on a single frame or zoom in on the hands.

## What is in it

| | |
|---|---|
| Exercises | 743 in 17 groups: strength, cardio and mobility |
| Bodies | a man and a woman, each as white anatomy or with realistic skin |
| Working muscles | coloured on the body, with their share as a bar and their Latin names |
| Mistakes | 2,103, two or three for each exercise, shown on the moving body with a switch between wrong and correct |
| Written guide | for all 743 exercises in English and Bangla: set-up, steps, direction of force, breathing, speed, safety, and the grip where the hands hold something |
| Arrows | the direction in which hands and feet push or pull, while the body moves |
| Page languages | English, 中文, हिन्दी, Español, العربية (right to left), Français, বাংলা, Português, Русский, Bahasa Indonesia |
| Camera | free turn and zoom, fixed views from five sides, a close-up of the hands |
| Speed | 1×, ½×, ¼×, or frame by frame |

<p>
<img src="docs/muscles-arabic.webp" width="68%" alt="Barbell squat on the woman's anatomy body with muscle names, on the Arabic page">
<img src="docs/phone-guide.webp" width="24.5%" alt="Lateral raise with force arrows and the written guide on a phone">
</p>

Every mistake can be compared with the right form:

[![Bench press with flared elbows: the body turns to the front, the wrong form is red, then the corrected form is green](docs/preview.webp)](https://github.com/hrshihab/exercise-viewer/releases/download/v0.1.0/exercise-viewer-preview.mp4)

## Run it

You need Node.js 20.19 or newer, or 22.12 or newer, and a browser with WebGL 2. The files take about 415 MB.

```bash
npm install
npm run dev
```

Then open http://localhost:8107.

`npm run build` writes a static site to `dist/`. It needs no server code and also works in a sub-folder.

## Link to an exercise

The address can carry the whole state, for example `?e=barbell-bench-press&body=female&look=realistic&wrong=flare`.

| Part | Values |
|---|---|
| `e` | id of the exercise, see `public/exercises.json` |
| `body` | `male`, `female` |
| `look` | `anatomy`, `realistic` |
| `lang` | `en`, `zh`, `hi`, `es`, `ar`, `fr`, `bn`, `pt`, `ru`, `id` |
| `wrong` | id of a mistake of this exercise |
| `v` | `front`, `back`, `left`, `right`, `top` |
| `guide` | opens the written guide |
| `f` | stops at this frame |

Keys: `/` opens the list, `←` and `→` change the exercise, the space bar stops and plays, `Esc` closes.

## Files

```
src/main.ts           the page: scene, camera, panels, languages
src/skin.ts           moves the skin with the bones, on the graphics card
src/brand.ts          the name on the equipment, one place in each exercise (places in names.json)
src/pores.ts, down.ts, curls.ts, shoulder.ts   skin, hair and shoulders of the realistic bodies
public/exercises.json names, muscles and mistakes
public/clips          the movements, one file for each exercise and body
public/bodies, tex    the four bodies and their pictures
public/equipment      bars, benches and machines
public/guide          the written guides and the words of the page
test/data.mjs         test of all files and references
test/ui.js            test of all controls
```

`npm test` checks the files, `npm run check` the types. For the control test, start `npm run dev` and run `(await import('/test/ui.js')).default()` in the browser console.

## Known limits

- The guides, corrections and translations were written with AI models. No trainer has reviewed them, and no native speaker has checked the translations.
- The movements are calculated, not recorded from a person. The colours show which muscles work and roughly how hard. They are not measurements.
- Exercise names are in English in every language. The long guides exist in English and Bangla only.
- In some exercises the body sinks a few centimetres into the floor or a pad. In 11 of the mistakes (for example the sagging inverted row) it goes more than 10 cm below floor level.
- The feet have no toe joint.
- The code can play a spoken lesson for an exercise (`public/lesson/en/<id>.json` with an `.mp3`), but no recordings are included.

This is not medical advice. If something hurts, stop and ask a professional.

## Contributing

Corrections are welcome, above all from trainers and native speakers. [CONTRIBUTING.md](CONTRIBUTING.md) says where everything is, [CHANGELOG.md](CHANGELOG.md) what changed.

## Credits

Made by **HR Shihab** (Habibur Rahman Shihab), software engineer.

The code is under the [MIT License](LICENSE). [THIRD-PARTY.md](THIRD-PARTY.md) holds the licence notices for parts by others, and says which parts were made with AI. Keep both files with every copy.

The two preview videos are not under the MIT License. Their music is "I'm Sorry Babe" by Michael Ramir C. ([Mixkit Stock Music Free License](https://mixkit.co/license/#musicFree)), and the narration is an AI voice.
