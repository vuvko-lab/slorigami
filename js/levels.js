// Levels: paper and hole outlines in world units (y up), fold limit and par.
import { FIGURES } from './figures.js';
  const hex = r => [0, 1, 2, 3, 4, 5].map(i => [r * Math.cos(i * Math.PI / 3), r * Math.sin(i * Math.PI / 3)]);
const BASICS = [
    { name: 'Turn it', limit: 0, par: 0,
      hint: 'No folds here. With Move on, drag the strip, and turn it 90° so it drops into the slot.',
      paper: [[0, 0], [3, 0], [3, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 3], [0, 3]] },
    { name: 'Turn it over', limit: 0, par: 0,
      hint: 'This hole is the mirror image of the paper. Turning won\u2019t do it: flip the sheet over, then move it in.',
      paper: [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2]], hole: [[0, 0], [3, 0], [3, 2], [2, 2], [2, 1], [0, 1]] },
    { name: 'First fold', limit: 2, par: 1,
      hint: 'Drag a corner to where it should land; the crease appears halfway between. On a phone you can also tap a corner, then tap its landing spot.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[0, 0], [2, 0], [2, 1], [0, 1]] },
    { name: 'Corner to corner', limit: 1, par: 1,
      hint: 'Drag one corner onto the opposite corner to fold along the diagonal.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[0, 0], [2, 0], [0, 2]] },
    { name: 'Any shape of paper', limit: 1, par: 1,
      hint: 'Paper does not have to be square. Fold the arm of the L back over itself.',
      paper: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], hole: [[0, 0], [1, 0], [1, 2], [0, 2]] },
    { name: 'Halving', limit: 3, par: 2,
      hint: 'Every fold can at most halve the area. 4 squares into 1 needs at least 2 folds.',
      paper: [[0, 0], [4, 0], [4, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    { name: 'House', limit: 1, par: 1,
      hint: 'Fold the roof down. Snap points sit on corners and edge midpoints.',
      paper: [[0, 0], [2, 0], [2, 2], [1, 3], [0, 2]], hole: [[0, 0], [2, 0], [2, 2], [0, 2]] },
    { name: 'Hexagon', limit: 3, par: 3,
      hint: 'Move the hexagon over the hole first (corners snap). Then fold three corners onto the hole\u2019s centre.',
      paper: hex(1), hole: [0, 2, 4].map(i => hex(1)[i]) },
    { name: 'Blintz', limit: 4, par: 4,
      hint: 'Move the sheet over the hole so its edge midpoints meet the hole\u2019s corners, then fold each corner to the centre.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[1, 0], [2, 1], [1, 2], [0, 1]] },
    { name: 'Doubling', limit: 3, par: 3,
      hint: '8 squares into 1: three folds, and the stack is now 8 layers thick.',
      paper: [[0, 0], [8, 0], [8, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 1], [0, 1]] }
  ];
// Chapter 2 follows the traditional crane. Level `crane: 0` folds a flat sheet into a square base;
// each later level starts from the previous stage and is solved by doing its steps (see js/crane.js).
const CRANE = [
  { name: 'Square base', crane: 0, limit: 3, par: 2,
    hint: 'Every crane starts as a square base. Fold the sheet in half, then in half again, then turn it so the closed corner points up and move it into the hole.' },
  { name: 'Kite folds', crane: 1,
    hint: 'Fold the lower edges of the front flaps to the centre line: drag the pulsing point onto the mark. Then turn the model over and do the back.' },
  { name: 'Petal folds', crane: 2,
    hint: 'Lift the bottom corner of the front layer up along the line between the kite folds; in real paper the sides fold in by themselves. Then turn the model over and do the back.' },
  { name: 'Narrow the legs', crane: 3,
    hint: 'Fold the lower edges of the legs to the centre, then turn over and do the back. The wings above stay where they are.' },
  { name: 'Neck and tail', crane: 4,
    hint: 'Swing each leg up between the wings (an inside-reverse fold), so it ends up tucked between the front and back layers. One becomes the neck, the other the tail.' },
  { name: 'Head', crane: 5,
    hint: 'Reverse-fold the tip of the neck down to make the head.' },
  { name: 'Wings', crane: 6,
    hint: 'Fold the front wing down along the body, turn the model over and fold the other wing, and the crane is done.' }
];
export const LEVELS = [
  ...BASICS.map(l => ({ ...l, chapter: 'Learning to fold' })),
  ...CRANE.map(l => ({ ...l, chapter: 'The crane' })),
  // Chapter 3: one-level figures. The hole is the outline of a simple origami figure folded from a square.
  ...FIGURES.map(l => ({ ...l, chapter: 'Folded figures' }))
];
export default LEVELS;
