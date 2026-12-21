// Authors the crane chapter: folds the traditional crane step by step from the square base, records each
// fold as a named move (pose, reference frame, layers, side) and every turn-over as a step, and writes
// js/crane-moves.js.
// Run: node tools/author-crane.mjs [--draw stages.json]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');
const { squareBase, srcToWorld, applyMove, backHalf, fartherHalf } = await import('../js/crane.js');

const key = p => p.map(v => v.toFixed(5)).join(',');
const verts = st => [...new Map(F.allPts(st).map(p => [key(p), p])).values()];
// Three paper points with one position each, spread as far apart as possible: the move's reference frame.
function frameFor(st) {
  const cands = [];
  for (const f of st.facets) for (const v of f.src) { const w = srcToWorld(st, v); if (w && !cands.some(c => key(c.src) === key(v))) cands.push({ src: v, at: w }); }
  let best = null, area = 0;
  for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) for (let k = j + 1; k < cands.length; k++) {
    const a = Math.abs(F.area([cands[i].at, cands[j].at, cands[k].at]));
    if (a > area) { area = a; best = [cands[i], cands[j], cands[k]]; }
  }
  return best.map(c => ({ src: c.src.map(v => +v.toFixed(9)), at: c.at.map(v => +v.toFixed(9)) }));
}
// Record a fold in the current pose. pick: 'flap' (the flap under `from`) or a function choosing layers;
// within: which layers may move at all; tuck: land between the front and back halves instead of on top.
function record(st, say, from, to, pick, within, tuck) {
  const dx = from[0] - to[0], dy = from[1] - to[1], L = Math.hypot(dx, dy);
  const opts = typeof pick === 'function' ? { select: pick } : { flap: from, mode: 'flap' };
  if (within) opts.within = within;
  if (tuck) opts.above = fartherHalf(st);
  const pf = F.prepareFold(st, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [dx / L, dy / L], opts);
  if (!pf.ok) throw Error('fold failed: ' + say + ' (' + pf.why + ')');
  const mv = { say, frame: frameFor(st), from: from.map(v => +v.toFixed(9)), to: to.map(v => +v.toFixed(9)), layers: pf.moving.map(f => f.src.map(p => p.map(v => +v.toFixed(9)))) };
  if (tuck) mv.tuck = true;
  const replay = applyMove(st, mv);           // the stored move must reproduce the fold exactly
  if (!replay || !replay.ok || replay.moving.length !== pf.moving.length) throw Error('move does not replay: ' + say);
  return { st: pf.result, mv };
}
const inRect = (x0, y0, x1, y1) => f => { const [x, y] = F.centroid(f.src); return x > x0 && x < x1 && y > y0 && y < y1; };
const below = y => f => F.centroid(F.world(f))[1] < y - 1e-9;
const reflectPt = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L], t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], f = [a[0] + t * u[0], a[1] + t * u[1]]; return [2 * f[0] - p[0], 2 * f[1] - p[1]]; };

const stages = [], drawn = [];
let st = squareBase();
const shot = name => drawn.push({ name, outline: F.metrics(st, [[[0, 0], [1, 0], [1, 1]]]).outline, facets: st.facets.map(f => ({ w: F.world(f), z: f.z, front: F.det(f.M) > 0 })) });
shot('Square base');
const stage = (name, fn) => {
  const moves = [];
  const step = (say, ...a) => { const r = record(st, say, ...a); st = r.st; moves.push(r.mv); };
  const turn = (say = 'Turn the model over.') => { st = F.flip(st, 'h'); moves.push({ turn: true, say }); };
  fn(step, turn); stages.push({ name, moves }); shot(name);
};
// The model is symmetric left to right until the neck and tail, so after a turn-over the same world points
// mark the same places on the other side.
const s = Math.SQRT1_2, B = [0, 0], L = [-s, s], R = [s, s], C1 = [0, 1];

// 1. Kite folds: lower edges of the front flaps to the centre line; turn over; the same on the back.
stage('Kite folds', (step, turn) => {
  step('Fold the lower left edge of the front flap to the centre line.', L, C1, 'flap');
  step('Now the lower right edge.', R, C1, 'flap');
  turn();
  step('Fold the lower left edge to the centre line.', L, C1, 'flap');
  step('And the lower right edge.', R, C1, 'flap');
});
// 2. Petal folds: lift the bottom corner of the front layer up along the line joining the kite folds' tops.
stage('Petal folds', (step, turn) => {
  const up = reflectPt(B, [-1, 1], [1, 1]);
  step('Lift the bottom corner of the front layer up: a petal fold.', B, up, layerOnTop('front'));
  turn();
  step('Petal fold the back the same way.', B, up, layerOnTop('back'));
});
function layerOnTop(which) {   // the quarter of paper facing you: front face or back face of the square base
  return which === 'front' ? inRect(0, 0, 1, 1) : inRect(1, 1, 2, 2);
}
// 3. Narrow the legs: lower edges of the legs to the centre line, front and back; the wings above stay.
stage('Narrow the legs', (step, turn) => {
  const vs = verts(st), Wl = vs.reduce((a, b) => b[0] < a[0] ? b : a), Wr = vs.reduce((a, b) => b[0] > a[0] ? b : a);
  const len = Math.hypot(Wl[0] - B[0], Wl[1] - B[1]), onC = [B[0], B[1] + len];
  const lower = below(Wl[1]);
  step('Fold the lower left edge of the leg to the centre.', Wl, onC, 'flap', lower);
  step('Now the lower right edge.', Wr, onC, 'flap', lower);
  turn();
  step('Narrow the back: lower left edge to the centre.', Wl, onC, 'flap', lower);
  step('And the lower right edge.', Wr, onC, 'flap', lower);
});
// 4. Neck and tail: swing each leg up between the front and back wings (an inside-reverse fold).
const hingeY = () => verts(st).reduce((a, b) => b[0] < a[0] ? b : a)[1];
const swing = (P, deg) => { const r = Math.hypot(B[0] - P[0], B[1] - P[1]); return [P[0] + r * Math.cos(deg * Math.PI / 180), P[1] + r * Math.sin(deg * Math.PI / 180)]; };
let neckTip, P0;
stage('Neck and tail', step => {
  const y = hingeY(); P0 = [0, y - 0.1];
  const leg = f => { const c = F.centroid(F.world(f)); return c[1] < y - 1e-9 && Math.abs(c[0]) < 0.3; };
  neckTip = swing(P0, 58);
  // which quarter forms the right-hand leg depends on which side faces you; pick it by position
  const rightLeg = f => leg(f) && F.centroid(F.world(f))[0] > 0, leftLeg = f => leg(f) && F.centroid(F.world(f))[0] < 0;
  step('Swing the right leg up between the wings: an inside-reverse fold. This is the neck.', B, neckTip, rightLeg, null, true);
  step('Swing the left leg up the same way for the tail.', B, swing(P0, 122), leftLeg, null, true);
});
// 5. Head: fold the tip of the neck down, tucked inside it (another inside-reverse fold).
stage('Head', step => {
  const d = [neckTip[0] - P0[0], neckTip[1] - P0[1]], k = 0.78, Q = [P0[0] + d[0] * k, P0[1] + d[1] * k];
  const len = Math.hypot(d[0], d[1]) * (1 - k), ang = Math.atan2(d[1], d[0]) - 2.35;
  const tip = [Q[0] + len * Math.cos(ang), Q[1] + len * Math.sin(ang)];
  const neck = stages.find(x => x.name === 'Neck and tail').moves[0].layers;
  const isNeck = f => { const c = F.centroid(f.src); return neck.some(poly => F.inPoly(c, poly)); };
  const beyond = f => { const c = F.centroid(F.world(f)); return isNeck(f) && (c[0] - Q[0]) * d[0] + (c[1] - Q[1]) * d[1] > 0; };
  step('Reverse-fold the tip of the neck down to make the head.', neckTip, tip, beyond, null, true);
});
// 6. Wings: fold the front wing down along the body; turn over; the back wing.
const legLayers = stages.find(x => x.name === 'Neck and tail').moves.flatMap(m => m.layers || []);
const isLeg = f => { const c = F.centroid(f.src); return legLayers.some(poly => F.inPoly(c, poly)); };
stage('Wings', (step, turn) => {
  const y = 1;                                   // where the wings meet the body: the petal folds' line
  const facing = half => f => !isLeg(f) && F.centroid(F.world(f))[1] > y + 1e-9 && (half === 'front' ? !backHalf(f) : backHalf(f));
  // the wing's tip: its highest point (after turning over, the head makes the model shift sideways)
  const tipOf = pick => st.facets.filter(pick).flatMap(F.world).reduce((a, b) => b[1] > a[1] ? b : a);
  let t = tipOf(facing('front')); step('Fold the front wing down along the body.', t, [t[0], 2 * y - t[1]], facing('front'));
  turn();
  t = tipOf(facing('back')); step('Fold the other wing down too.', t, [t[0], 2 * y - t[1]], facing('back'));
});
writeFileSync(process.argv.includes('--draw') ? process.argv[process.argv.indexOf('--draw') + 1] : '/dev/null', JSON.stringify(drawn));
writeFileSync(new URL('../js/crane-moves.js', import.meta.url), '// Generated by tools/author-crane.mjs. Do not edit by hand.\nexport const CRANE_STAGES = ' + JSON.stringify(stages) + ';\n');
console.log(stages.map(s2 => `${s2.name}: ${s2.moves.map(m => m.turn ? 'turn' : 'fold').join(', ')}`).join('\n'));
