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
