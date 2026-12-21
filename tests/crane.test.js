// The crane chapter: every step replays, every stage fills its hole exactly,
// and steps still land when the player has turned, flipped or moved the model in between.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const C = await import('../js/crane.js');
const { LEVELS } = await import('../js/levels.js');

const fitsExactly = (st, hole) => {
  const bs = F.bbox(F.allPts(st)), bh = F.bbox(hole.flat());
  const m = F.metrics(F.translateState(st, bh.cx - bs.cx, bh.cy - bs.cy), hole);
  return m.fits && m.coverage > 0.999;
};

test('square base level: fold the sheet in quarters and turn it', () => {
  const lv = C.craneLevel(0);
  let st = F.makeSheet([[0, 0], [2, 0], [2, 2], [0, 2]]);
  st = F.foldDrag(st, [0, 2], [0, 0]).result;
  st = F.foldDrag(st, [2, 0], [0, 0]).result;
  st = F.rotateState(st, Math.PI / 4);
  assert.ok(fitsExactly(st, lv.hole));
});

const craneLevels = LEVELS.filter(l => l.crane > 0);
for (const level of craneLevels) {
  test(`${level.name}: its steps reach the hole exactly`, () => {
    const lv = C.craneLevel(level.crane);
    assert.ok(lv.moves.length > 0);
    let st = lv.start;
    for (const mv of lv.moves) {
      st = C.applyStep(st, mv);
      assert.ok(st, 'step applies: ' + mv.say);
    }
    assert.ok(fitsExactly(st, lv.hole));
  });

  test(`${level.name}: steps follow the model when it is rotated and moved`, () => {
    const lv = C.craneLevel(level.crane);
    let st = F.translateState(F.rotateState(lv.start, 0.7), 3, -2);
    lv.moves.forEach((mv, i) => {
      if (i % 2) st = F.rotateState(st, -1.1);
      st = C.applyStep(st, mv);
      assert.ok(st, `step ${i + 1} applies`);
    });
    // Map the result back onto the authored pose through three paper points, then it must fill the hole.
    const pts = [];
    for (const f of st.facets) for (const v of f.src) {
      const a = C.srcToWorld(st, v), b = C.srcToWorld(lv.end, v);
      if (a && b && !pts.some(q => Math.hypot(q.v[0] - v[0], q.v[1] - v[1]) < 1e-6)) pts.push({ v, a, b });
    }
    let tri = null;
    for (let i = 0; i < pts.length && !tri; i++) for (let j = i + 1; j < pts.length && !tri; j++) for (let k = j + 1; k < pts.length && !tri; k++)
      if (Math.abs(F.area([pts[i].b, pts[j].b, pts[k].b])) > 0.05) tri = [pts[i], pts[j], pts[k]];
    const A = F.affineFrom(tri.map(t => t.a), tri.map(t => t.b));
    const back = { facets: st.facets.map(f => ({ ...f, M: F.mul(A, f.M) })) };
    assert.ok(fitsExactly(back, lv.hole), 'same model as the authored steps');
  });
}

test('a fold meant for the other side waits until the model is turned over', () => {
  const lv = C.craneLevel(1), k = lv.moves.findIndex(m => m.turn);
  assert.ok(k > 0, 'the kite folds turn the model over');
  let st = lv.start;
  for (const mv of lv.moves.slice(0, k)) st = C.applyStep(st, mv);
  assert.equal(C.applyMove(st, lv.moves[k + 1]), null, 'back fold refused on the front');
  assert.ok(C.applyMove(F.flip(st, 'v'), lv.moves[k + 1]).ok, 'any turn-over works');
});

test('every fold says what to do, and levels count folds, not turns', () => {
  for (const level of craneLevels) {
    const lv = C.craneLevel(level.crane);
    for (const mv of lv.moves) assert.ok(mv.say && mv.say.length > 5);
    assert.equal(lv.folds, lv.moves.filter(m => !m.turn).length);
  }
});

test('the last level is the finished crane', () => {
  assert.equal(C.craneLevel(craneLevels.at(-1).crane).last, true);
});
