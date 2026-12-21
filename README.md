# Fold to fit

A paper-folding puzzle. You get a sheet of paper and a hole in a foam wall. Fold, turn and flip the sheet until it fits through the hole, using no more folds than the level allows.

Each level shows how much of the hole the paper fills and how much sticks out, and gives up to three stars: one for fitting, one for filling the hole completely, one for using no more folds than par.

## Run it

It is a static page with no build step. Serve the folder and open it:

```sh
npm start          # python3 -m http.server 8000, then open http://localhost:8000
```

Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://`.

## Test it

```sh
npm install
npm test
```

The tests replay a reference solution for every level and check that it fits exactly, stays within par, and that every fold in it has a snap target.

## How to play

- **Fold:** drag a point of the paper to where it should land; the crease forms halfway between. On a phone, the landing point sits above your finger and a magnifier shows it. You can also tap a point, tap where it should land, then press "Fold here".
- **Move:** drag the sheet. Corners and edge midpoints snap to the hole.
- **Turn** by 90° or 15°, and **flip** the sheet over. These are unlimited.
- **Undo** steps back; the reset button restarts the level.
- **Settings** has typeface, text size and sound.

Keys: F fold, M move, Q / E turn, S switch turn step, H / V flip, Z undo, R restart, Enter confirm a tapped fold, Esc cancel.

## Code

Plain ES modules, no framework or bundler.

| File | What it does |
| --- | --- |
| `js/engine.js` | Geometry: the sheet as convex facets with transforms and layer order; folding, flipping, turning; snap targets; exact areas through Clipper. No DOM. |
| `js/levels.js` | Level data: paper and hole outlines, fold limit, par, hint. |
| `js/render.js` | Canvas drawing: the wall and hole, paper layers, 3D fold and flip animation, previews, touch cursor, magnifier. |
| `js/input.js` | One-pointer input, reporting drags and taps. |
| `js/main.js` | Game state, gestures, animation loop, screens, metrics and stars. |
| `js/demo.js` | The menu's looping fold demo. |
| `js/audio.js` | Sound effects made with Web Audio, and vibration. |
| `js/settings.js` | Typeface, text size and sound settings. |

### Adding a level

Add an entry to `LEVELS` in `js/levels.js`: `paper` and `hole` are outlines in world units (y up, any simple polygon), plus `limit`, `par`, `name` and `hint`. Then add its reference solution to `tests/levels.test.js` and run `npm test`. An easy way to design a level is backwards: fold a sheet, and use the result as the hole.

## Design notes

See [docs/design.md](docs/design.md) for the palette, the folded-corner rules, type and the touch folding techniques.

## Credits

- Inspired by the ICFP Programming Contest 2016 (Origami), organised by members of The University of Electro-Communications, and the ICFP Programming Contest 2021 (Brain Wall), organised by Alex Lang and Jasper Van der Jeugt. No code or problem files from either contest are used.
- Colours: the Wisteric 17 palette from Lospec.
- Libraries, loaded from jsDelivr at fixed versions: [clipper-lib](https://www.npmjs.com/package/clipper-lib) 6.4.2 (Boost Software License) for polygon areas, and [canvas-confetti](https://github.com/catdad/canvas-confetti) 1.9.3 (ISC) for the win effect.
- Fonts from Google Fonts (SIL Open Font License): Fredoka, Chakra Petch, Nunito, Atkinson Hyperlegible, Pixelify Sans.
