// Freestyle: a recorded fold comes back as a level whose hole is the finished outline, and it can be solved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const FS = await import('../js/freestyle.js');
const { FIGURES } = await import('../js/figures.js');

// The tulip, as if folded in freestyle: its solution with the hole alignment taken out, plus a shift and a flip.
const steps = FIGURES.find(f => f.name === 'Tulip').solution.filter(s => s[0] !== 'move');
const solution = [...steps.slice(0, 2), ['shift', 0.7, -0.3], ...steps.slice(2), ['flip', 'h']];

test('a freestyle fold becomes a level: outline hole, 10% more folds than used, at least one', () => {
  const data = FS.levelData('Tulip again', FS.SQ, solution, null);
  const L = FS.makeLevel(JSON.parse(JSON.stringify(data)));
  assert.equal(L.par, 3);
  assert.equal(L.limit, 4);
  assert.equal(FS.makeLevel(FS.levelData('Flat', FS.SQ, [], null)).limit, 1);
  // replaying the steps and laying the result on the hole fills it exactly
  const r = FS.replay(L.paper, L.solution);
  const a = F.bbox(F.allPts(r.final)), b = F.bbox(L.hole);
  const m = F.metrics(F.translateState(r.final, b.cx - a.cx, b.cy - a.cy), [L.hole]);
  assert.ok(m.fits && m.coverage > 0.999, `fits ${m.fits}, coverage ${m.coverage}`);
});

test('the level code survives the trip through text', () => {
  const data = FS.levelData('Code', FS.SQ, solution, FS.PAPERS[2]);
  assert.deepEqual(FS.readLevelText(FS.levelText(data)), data);
  assert.throws(() => FS.makeLevel({ format: 'something else' }));
});

test('instruction frames: a turn-over joins the step before it', () => {
  const r = FS.replay(FS.SQ, solution, 'Tulip again');
  assert.equal(r.steps.filter(s => s.op.kind === 'fold').length, 3);
  assert.ok(r.steps.at(-2).turnAfter, 'the last fold carries the turn-over');
  assert.equal(r.steps.at(-1).op.kind, 'done');
});
