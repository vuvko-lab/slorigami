# Slorigami

Meditative paper folding in your browser. Pull a corner of the sheet and it folds where you let go.

**[Play on itch.io](https://vuvko.itch.io/slorigami)** (free, desktop and phone, no download)

![A red square folds itself into a crane](page/img/crane.gif)

- **Free fold:** fold anything from six sheet shapes and 28 papers. Paper has layers and thickness, and a fold that would tear it is refused.
- **43 levels:** fold the sheet to fit the hole, from a single turn to a crane, a frog and a mantis.
- **Finished models stand up in 3D.** Pull the paper to shape them, then put them on your shelf.
- **PDF diagrams:** save any model as step-by-step instructions for real paper. The model is inside the file, so it opens in the game again.
- **Net:** a shared shelf of models folded by other players.

In English, Spanish, Japanese and Russian. Made for [AI Browser Game Jam 6](https://itch.io/jam/ai-jam-6), theme Shape Up.

## Run it

There is no build step and nothing to install. Serve the folder and open it:

```sh
npm start          # python3 -m http.server 8000, then open http://localhost:8000
```

Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://`.

```sh
npm test           # engine, every level, the paper simulation and sharing; needs Node only
npm run build      # the files for itch.io, in dist/
```

## Where things are

| Path | What it does |
| --- | --- |
| `paper.js` | The folding engine: layers, creases, and which folds real paper allows |
| `sim.js`, `soft.js`, `softcore.js` | The paper simulation; `softcore.js` is WebAssembly built from `qa/soft.c` |
| `models.js` | Folding steps of the models, and the levels |
| `main.js` | Gestures, levels and screens |
| `table.js`, `shelf.js`, `desk.js` | The 3D table, the shelf and what lies on the desk |
| `papers.js` | Paper patterns, drawn in code |
| `share.js` | Level codes, files and PDF diagrams |
| `net.js`, `server/` | The shared shelf and its server, written in Go |
| `i18n.js`, `es.js`, `ja.js` | Translations |
| `page/` | Text and pictures of the itch.io page |
| `qa/` | Browser checks, and scripts that prepare `poses.js`, `graphs.js` and `softcore.js` |

Have an origami instruction you'd like in the game? Give [docs/import-origami.md](docs/import-origami.md) and the instruction to an AI agent. It returns a code for your shelf.

Detailed development notes, in Russian: [docs/notes.md](docs/notes.md).

## Deploying

A push to `main` with a commit message that starts with `[DEPLOY]` tests the game, builds it and sends it to itch.io. Setup is described at the top of [deploy-itch.yml](.github/workflows/deploy-itch.yml). The shared shelf's server and the page are deployed by hand from the Actions tab.

## How AI was used

Code, level recipes, paper patterns and most of the text were made with Claude Code. Music was composed with Claude as code, with the final track made in Suno. There is no image generator. Design decisions and playtesting are ours.

## Credits

- Made by [vuvko](https://vuvko.itch.io/) and [ratphoon](https://ratphoon.itch.io/).
- Paper simulation: the bar-and-hinge model after [Origami Simulator](https://origamisimulator.org) by Amanda Ghassaei (MIT).
- 3D: [three.js](https://threejs.org) (MIT). Palette: [Wisteric 17](https://lospec.com/palette-list/wisteric-17).
- Fonts: Chakra Petch, Fredoka, Nunito, Atkinson Hyperlegible, Pixelify Sans, Tiny5 (SIL Open Font License).
- Music sources: [music-credits.txt](music-credits.txt).

## License

[MIT](LICENSE), © 2026 vuvko and ratphoon. Third-party parts keep their own licenses: three.js (`vendor/three-LICENSE`), the Origami Simulator patterns (`ref/origami-simulator/`), the crane diagram in `ref/` (Andrew Hudson, CC BY 3.0), and the music and its samples (`music-credits.txt`).
