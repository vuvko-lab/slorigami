// Levels: paper and hole outlines in world units (y up), fold limit and par.
import { STONES, FIGURES } from './figures.js';
  const hex = r => [0, 1, 2, 3, 4, 5].map(i => [r * Math.cos(i * Math.PI / 3), r * Math.sin(i * Math.PI / 3)]);
// Each basic level carries a reference solution (turns in degrees; the tests replay it) and `teach`: buttons
// that pulse, one after another, until the player presses them ('a|b' = either), the first time through.
const S2 = Math.SQRT2;
const BASICS = [
    { name: 'Turn it', limit: 0, par: 0, teach: ['rL|rR'],
      hint: 'No folds here. Drag the strip over the slot (Move is on), then turn it upright with the turn buttons so it drops in.',
      paper: [[0, 0], [3, 0], [3, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 3], [0, 3]], solution: [['turn', 90]] },
    { name: 'Turn it over', limit: 0, par: 0, teach: ['fH'],
      hint: 'This hole is the mirror image of the paper, so turning won\u2019t do it. Flip the sheet over, then move it in.',
      paper: [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2]], hole: [[0, 0], [3, 0], [3, 2], [2, 2], [2, 1], [0, 1]], solution: [['flip', 'h']] },
    { name: 'Diamond', limit: 0, par: 0, teach: ['rL|rR'],
      hint: 'Turns go in 45° steps (the middle button changes the step). Turn the square once so it stands on a corner, then move it in.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[0, -S2], [S2, 0], [0, S2], [-S2, 0]], solution: [['turn', 45]] },
    { name: 'First fold', limit: 2, par: 1,
      hint: 'Drag a corner to where it should land; the crease appears halfway between. On a phone you can also tap a corner, then its landing spot. Then switch to Move and drag it into the hole.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[0, 0], [2, 0], [2, 1], [0, 1]], solution: [['fold', [0, 2], [0, 0]]] },
    { name: 'Corner to corner', limit: 1, par: 1,
      hint: 'Drag one corner onto the opposite corner to fold along the diagonal. Then move it into the hole.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[0, 0], [2, 0], [0, 2]], solution: [['fold', [2, 2], [0, 0]]] },
    { name: 'Any shape of paper', limit: 1, par: 1,
      hint: 'Paper doesn\u2019t have to be square. Fold one arm of the L back over the other, then move it in.',
      paper: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], hole: [[0, 0], [1, 0], [1, 2], [0, 2]], solution: [['fold', [2, 0], [0, 0]]] },
    { name: 'House', limit: 1, par: 1,
      hint: 'Fold the roof down into the house. Snap points sit on corners and edge midpoints.',
      paper: [[0, 0], [2, 0], [2, 2], [1, 3], [0, 2]], hole: [[0, 0], [2, 0], [2, 2], [0, 2]], solution: [['fold', [1, 3], [1, 1]]] },
    { name: 'Halving', limit: 3, par: 2,
      hint: 'A fold can at most halve the area, so 4 squares into 1 needs two folds: in half, then in half again.',
      paper: [[0, 0], [4, 0], [4, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 1], [0, 1]], solution: [['fold', [4, 0], [0, 0]], ['fold', [2, 0], [0, 0]]] },
    { name: 'Doubling', limit: 3, par: 3,
      hint: '8 squares into 1: fold it in half three times. Each fold doubles the layers.',
      paper: [[0, 0], [8, 0], [8, 1], [0, 1]], hole: [[0, 0], [1, 0], [1, 1], [0, 1]], solution: [['fold', [8, 0], [0, 0]], ['fold', [4, 0], [0, 0]], ['fold', [2, 0], [0, 0]]] },
    { name: 'Hexagon', limit: 3, par: 3, teach: ['tMove'],
      hint: 'This time move first: put the hexagon over the hole (corners snap). Then fold three corners onto the centre.',
      paper: hex(1), hole: [0, 2, 4].map(i => hex(1)[i]), solution: [1, 3, 5].map(i => ['fold', hex(1)[i], [0, 0]]) },
    { name: 'Blintz', limit: 4, par: 4, teach: ['tMove'],
      hint: 'Move first: line the sheet\u2019s edge midpoints up with the hole\u2019s corners. Then fold each corner to the centre.',
      paper: [[0, 0], [2, 0], [2, 2], [0, 2]], hole: [[1, 0], [2, 1], [1, 2], [0, 1]], solution: [[0, 0], [2, 0], [2, 2], [0, 2]].map(c => ['fold', c, [1, 1]]) }
  ];
// Chapter 2 follows the traditional crane. Level `crane: 0` folds a flat sheet into a square base;
// each later level starts from the previous stage and is solved by doing its steps (see js/crane.js).
const CRANE = [
  { name: 'Square base', crane: 0, limit: 3, par: 2, solution: [['fold', [0, 2], [0, 0]], ['fold', [2, 0], [0, 0]], ['turn', 45]],
    hint: 'Every crane starts as a square base. Fold the sheet in half, then in half again, turn it 45° so it stands on a corner, and move it into the hole.' },
  { name: 'Kite folds', crane: 1,
    hint: 'Each step shows a pulsing point and a mark: drag (or tap) the point onto the mark. Fold the front flaps to the centre line, turn the model over and do the back.' },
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
// Order: the basics, then stepping stones (one origami move each), then whole figures, then the guided crane.
export const LEVELS = [
  ...BASICS.map(l => ({ ...l, chapter: 'Learning to fold' })),
  ...order(STONES, ['Triangle on its point', 'Flat top', 'One ear', 'One petal', 'Across to the far side']).map(l => ({ ...l, chapter: 'Stepping stones' })),
  ...order(FIGURES, ['Tulip', 'Dog', 'Cup', 'Cat']).map(l => ({ ...l, chapter: 'Folded figures' })),
  ...CRANE.map(l => ({ ...l, chapter: 'The crane' }))
];
function order(list, names) { return names.map(n => list.find(l => l.name === n)); }

// How hard a level is, 1 to 5, from its reference solution: each fold counts 1, each 45° of turning 0.5,
// a flip 1, and lining the model up over the hole before folding onto it 1.5. Guided crane steps count half,
// since the game shows where every fold goes.
export function difficulty(level, guided) {
  if (guided) return marks(0.5 * guided.folds + 0.5 * guided.turns);
  let s = 0;
  for (const [k, a] of level.solution || []) {
    if (k === 'fold') s += 1; else if (k === 'flip') s += 1; else if (k === 'move') s += 1.5;
    else if (k === 'turn') s += 0.5 * Math.round(Math.abs(a) / 45);
  }
  return marks(s);
}
const marks = s => (s <= 1 ? 1 : s <= 2 ? 2 : s <= 4 ? 3 : s <= 6 ? 4 : 5);
export default LEVELS;
