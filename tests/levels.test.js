// Every level has an exact solution, and every fold in those solutions has a snap target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const { LEVELS } = await import('../js/levels.js');

const hexCorner = i => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)];
// A solution is a list of steps: ['fold', from, to] drags point `from` onto `to`; ['turn', radians]; ['flip', 'h'|'v'].
const SOLUTIONS = {
  'Turn it': [['turn', Math.PI / 2]],
  'Turn it over': [['flip', 'h']],
  'First fold': [['fold', [0, 2], [0, 0]]],
  'Corner to corner': [['fold', [2, 2], [0, 0]]],
  'Any shape of paper': [['fold', [1, 2], [1, 0]], ['turn', Math.PI / 2]],
  'Halving': [['fold', [4, 0], [0, 0]], ['fold', [2, 0], [0, 0]]],
  'House': [['fold', [1, 3], [1, 1]]],
  'Hexagon': [1, 3, 5].map(i => ['fold', hexCorner(i), [0, 0]]),
  'Blintz': [[0, 0], [2, 0], [2, 2], [0, 2]].map(c => ['fold', c, [1, 1]]),
  'Doubling': [['fold', [8, 0], [0, 0]], ['fold', [4, 0], [0, 0]], ['fold', [2, 0], [0, 0]]]
};
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

for (const level of LEVELS) {
  test(`${level.name} fits exactly, within par, with a snap for every fold`, () => {
    const steps = SOLUTIONS[level.name];
    assert.ok(steps, 'has a reference solution');
    let st = F.makeSheet(level.paper), folds = 0;
    for (const [kind, a, b] of steps) {
      if (kind === 'turn') st = F.rotateState(st, a);
      else if (kind === 'flip') st = F.flip(st, a);
      else {
        const targets = F.paperSnaps(st).concat(F.mirrorTargets(st, a));
        assert.ok(targets.some(t => near(t.p, b)), `fold onto [${b}] has a snap target`);
        const r = F.foldDrag(st, a, b);
        assert.ok(r.ok, `fold [${a}] -> [${b}] is valid`);
        st = r.result; folds++;
      }
    }
    // Move the result over the hole, as the player would.
    const bp = F.bbox(F.allPts(st)), bh = F.bbox(level.hole);
    st = F.translateState(st, bh.cx - bp.cx, bh.cy - bp.cy);
    const m = F.metrics(st, [level.hole]);
    assert.ok(m.fits, `nothing sticks out (overhang ${m.over})`);
    assert.ok(m.coverage > 0.999, `fills the hole (${m.coverage})`);
    assert.ok(folds <= level.par && level.par <= level.limit, 'within par and limit');
  });
}
