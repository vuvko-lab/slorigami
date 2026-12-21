# Design notes

## The idea

Two programming-contest tasks, combined. ICFPC 2016 asked teams to fold a square of paper into a given silhouette. ICFPC 2021 asked them to fit a figure through a hole in a wall. Here the player folds a sheet of any shape, with a limited number of folds and unlimited turns and flips, until it fits inside a hole.

Folding fits the theme because each fold can at most halve the visible area. A sheet of area A needs at least log2(A / hole) folds, so players can work out a lower bound before they start.

## Palette: Wisteric 17 (Lospec)

| Use | Colour |
| --- | --- |
| Foam wall | `#f3b5a8`, specks `#ffddcb` and `#cd7a87` |
| Backstage behind the hole | `#100b27`, lit to `#331541` |
| Paper front / back | `#569082` / `#c9dab8` |
| UI ground / panels | `#100b27` / `#331541` |
| Action buttons | `#cd7a87`, folds `#f3b5a8` |
| Fill bar | `#86c1a3` |
| Sticking out | `#cd7a87` hatched with `#331541` |

## Corners: folded, never rounded

Every surface is a sheet of paper. A fold clips a corner on its diagonal and lays a triangle of the paper's back on top, one shade lighter.

- **No folds:** the wall, the hole, bars, number badges, icon-only buttons, the confirm tray.
- **Two diagonal folds (top-left, bottom-right):** panels that hold information: hint, meter boxes, level tiles, toasts.
- **Four folds:** buttons with words on them, and the win card.

Fold sizes: 6 px chips, 8 px labelled buttons, 10–14 px panels, 12 px Play, 20 px cards.

When a button is hovered, focused or pressed, its folds open to nothing and the paper behind it grows 4 px on every side, over 300 ms with a slight overshoot. The label or icon keeps its size: the paper is a `::before` layer behind the content. Shadows sit on the group of buttons, so they follow the folded outline.

## Type

All text sizes are multiplied by one variable, `--ts`, and the typeface is `--font`. Players choose both in Settings: Fredoka (default), Chakra Petch, Nunito, Atkinson Hyperlegible or Pixelify Sans, at 90%, 100%, 115% or 130%.

| Token | Size at 100% |
| --- | --- |
| Display | 52 px |
| Card title | 28 px |
| Level name | 20 px |
| Number | 18 px |
| Body and hint | 15 px |
| Label | 13 px |

## Folding on a phone

A finger covers the point where a fold lands. The game offers three ways around that:

1. **Offset cursor.** On touch, the landing point sits 72 px above the finger, easing in over the first 40 px of the drag so it doesn't jump. The fold is chosen where the finger lifts.
2. **Magnifier.** A 2.4× view of the landing spot appears in the top corner away from the finger, in the spirit of the Shift technique (Vogel and Baudisch, CHI 2007).
3. **Tap to fold.** Tap a point, tap where it should land, then confirm. Nothing is dragged and nothing is hidden.

Snapping makes folds exact. Targets are corners, edge midpoints, the hole's corners, midpoints and centre, and the mirror image of the grabbed point across every line through two corners that crosses the paper. The last kind covers origami's most common move, folding along a line between two points. A snap plays a tick and, where supported, a short vibration.

## The crane chapter

Seven levels follow the traditional crane: square base, kite folds, petal folds, narrowing the legs, neck and tail, head, wings.

- **The square base is built directly.** Its true layer structure has the front quarter of the sheet on top, the back quarter at the bottom, and the two side quarters folded in between. Folding a sheet into quarters gives the same outline, but its layers are joined differently, so the kite folds and petal folds wouldn't behave like real paper.
- **Steps are drawn like a diagram.** The point to grab pulses, and a dashed curved arrow ends at the spot where it lands. Only that move is accepted, so the model always matches the next level.
- **Some folds are simplified.** A petal fold and an inside-reverse fold move several creases at once in real paper. The game does each as one fold of exactly the right layers, so every stage has the real outline and layering; only the motion between stages is simpler.
- **Turning over is a step.** Real diagrams fold the front, turn the model over, then fold the back. The game does the same: the step card says "Turn the model over", the Flip button pulses, and any flip counts. The fold limit counts folds only.
- **Folds belong to a side.** Each step is stored in the pose it was folded in. If the model faces the wrong way, the step is refused and the card says to flip back, so a back fold can't be done through the front.
- **Reverse folds tuck in.** The neck, tail and head land between the front and back layers, not on top, as in paper.
- **Each step says what to do** ("Step 2 of 5: …") on the hint card; the level's hint shows once all steps are done.
- **A level ends only when every step is folded,** even if the outline already fits, as it does after the front petal fold.

## Folded figures

Single puzzles whose hole is the outline of a simple origami figure (cup, tulip, cat, dog), all folded from a square.

- **Free folding, exact shapes.** Folds go through all layers and only the outline counts, so each figure is a few folds of a triangle. Ears, petals and flaps land on points no corner or midpoint offers.
- **The hole is the guide.** The hole's corners and edge midpoints are fold targets, and a move snaps the model onto them. So the puzzle is: fold the triangle, line it up over the hole, then fold each corner onto the tip it should reach.
- **45° turns.** The turn step cycles 90°, 45° and 15°, since most figures start from a triangle on its point.
- **One fold to spare.** Each figure allows one extra fold; par is the reference solution.

## Layout and learning (December 2026)

- **Status on top, tools on a movable panel.** The status sits under the top bar. The tool panel latches to the right by default, or to the left, the bottom, or a top corner as a small panel. You drag it by its dots, and drop zones show while you drag (after Concepts, the Material 3 floating toolbar and Procreate). The board keeps clear of the panel; the hint floats over the board and never changes its size.
- **45° turns by default**, since most origami starts from a triangle on its point.
- **Atkinson Hyperlegible** is the default typeface.
- **Teaching by highlighting.** On a first play, early levels pulse the button they need until it's pressed. Anywhere, Move pulses once the shape matches the hole but sits outside it, and running out of folds switches to Move.
- **Difficulty marks** (1 to 5) come from each level's reference solution: folds 1, each 45° of turning 0.5, flips 1, lining up over the hole before folding onto it 1.5; guided crane steps count half. A test keeps the climb to at most one mark per level.
- **Stepping stones** sit between the basics and the figures, one origami move per level, and the guided crane now comes last.
- **Printed paper for figures.** Real origami paper has a colour on each side, and models are designed so the right colour shows. The figures carry a print: side colours, a pattern, and marks (eyes, nose, an ear or rim patch) placed on the finished figure and mapped back to the flat sheet. Folding then brings each mark to its place. The hole shows the finished figure faintly, so the goal is a dog or a cat, not just an outline.
- **Show, don't tell.** Text hints are opt-in (the "?" button). On a first play of the first chapter, a coach replays the reference solution against the paper. It pulses the next fold's corner and landing spot, then whichever single action (move, turn, flip) makes a same-sized shape fit, with an arrow for the move. If the player goes off the solution, the fold guide hides; undo brings it back.

