// Every level has an exact solution, and every fold in those solutions has a snap target.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const { LEVELS, difficulty } = await import('../js/levels.js');

// A solution is a list of steps: ['fold', from, to] drags point `from` onto `to`; ['turn', degrees]; ['flip', 'h'|'v'];
// ['move', from, to] lines the model up over the hole.
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

for (const level of LEVELS.filter(l => l.crane === undefined)) {
  test(`${level.name} fits exactly, within par, with a snap for every fold`, () => {
    const steps = level.solution;
    assert.ok(steps, 'has a reference solution');
    // Figures are solved over the hole: the sheet starts away from it and a move lines it up first.
    const figure = steps.some(st => st[0] === 'move'), off = figure ? [5, -3] : [0, 0], shift = p => [p[0] + off[0], p[1] + off[1]];
    let st = F.translateState(F.makeSheet(level.paper), ...off), folds = 0, aligned = !figure;
    const holeSn = F.holeSnaps([level.hole]);
    for (const [kind, a0, b0] of steps) {
      if (kind === 'turn') { st = F.rotateState(st, a0 * Math.PI / 180); continue; }
      if (kind === 'flip') { st = F.flip(st, a0); continue; }
      const a = aligned ? a0 : shift(a0), b = b0;
      if (kind === 'move') {
        assert.ok(F.paperSnaps(st).some(t => near(t.p, a)), 'moves from a snap point of the model');
        assert.ok(holeSn.some(t => near(t.p, b)), 'onto a point of the hole');
        st = F.translateState(st, b[0] - a[0], b[1] - a[1]); aligned = true; continue;
      }
      const to = aligned ? b : shift(b);
      assert.ok(F.paperSnaps(st).some(t => near(t.p, a)), `fold ${folds + 1} starts on a snap point`);
      const targets = F.paperSnaps(st).concat(F.mirrorTargets(st, a), aligned && figure ? holeSn : []);
      assert.ok(targets.some(t => near(t.p, to)), `fold onto [${to}] has a snap target`);
      const r = F.foldDrag(st, a, to);
      assert.ok(r.ok, `fold [${a}] -> [${to}] is valid`);
      st = r.result; folds++;
    }
    // Move the result over the hole, as the player would (figures are already there).
    if (!figure) { const bp = F.bbox(F.allPts(st)), bh = F.bbox(level.hole); st = F.translateState(st, bh.cx - bp.cx, bh.cy - bp.cy); }
    const m = F.metrics(st, [level.hole]);
    assert.ok(m.fits, `nothing sticks out (overhang ${m.over})`);
    assert.ok(m.coverage > 0.999, `fills the hole (${m.coverage})`);
    assert.ok(folds <= level.par && level.par <= level.limit, 'within par and limit');
  });
}

test('difficulty runs 1 to 5 and climbs at most one mark from level to level', () => {
  const free = LEVELS.filter(x => x.crane === undefined);
  let prev = 1;
  for (const l of free) {
    const d = difficulty(l);
    assert.ok(d >= 1 && d <= 5, l.name);
    assert.ok(d <= prev + 1, `${l.name} jumps from ${prev} to ${d}`);
    prev = d;
  }
});
