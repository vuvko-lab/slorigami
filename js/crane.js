// The crane chapter: a real preliminary (square) base, and named moves that follow the traditional crane.
// A named move is stored in the pose it was authored in, with three paper points as a reference frame,
// so it can be matched however the player has turned, flipped or moved the model since.
import * as F from './engine.js';
import { CRANE_STAGES } from './crane-moves.js';

export { CRANE_STAGES };

// The square base of a 2 × 2 sheet: centre (1,1) at the top, all four corners at the bottom.
// Front face = the bottom-left quarter, back face = the top-right quarter, the other two folded in between.
export function squareBase() {
  const s = Math.SQRT1_2, B = [0, 0], T = [0, Math.SQRT2], L = [-s, s], R = [s, s], c = [1, 1];
  const onEdge = (p, q) => (p[0] === q[0] && (p[0] === 0 || p[0] === 2)) || (p[1] === q[1] && (p[1] === 0 || p[1] === 2));
  const tri = (src, to, z) => ({ src, to, z, fl: src.map((p, i) => onEdge(p, src[(i + 1) % 3]) ? 'b' : 'c') });
  return F.makeFolded([
    tri([c, [0, 0], [1, 0]], [T, B, R], 3), tri([c, [0, 1], [0, 0]], [T, L, B], 3),
    tri([c, [1, 0], [2, 0]], [T, R, B], 2), tri([c, [2, 0], [2, 1]], [T, B, R], 1),
    tri([c, [0, 2], [0, 1]], [T, B, L], 2), tri([c, [1, 2], [0, 2]], [T, L, B], 1),
    tri([c, [2, 1], [2, 2]], [T, R, B], 0), tri([c, [2, 2], [1, 2]], [T, B, L], 0)
  ]);
}

// World position of a paper point, if it is in one place (it may sit on a crease shared by several facets).
export function srcToWorld(st, p) {
  let w = null;
  for (const f of st.facets) {
    if (F.inPoly(p, f.src) || onBoundary(p, f.src)) {
      const q = F.ap(f.M, p);
      if (w && Math.hypot(q[0] - w[0], q[1] - w[1]) > 1e-6) return null;
      w = q;
    }
  }
  return w;
}
function onBoundary(p, poly) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 1e-7) return true;
  }
  return false;
}

// The front half of the square base's layers is the part of the paper below its anti-diagonal (x + y < 2).
export const backHalf = f => { const c = F.centroid(f.src); return c[0] + c[1] > 2; };
// The half of the layers farther from you right now (the model may have been turned over).
export function fartherHalf(st) {
  const avg = pick => { const zs = st.facets.filter(pick).map(f => f.z); return zs.reduce((a, b) => a + b, 0) / (zs.length || 1); };
  const front = f => !backHalf(f);
  return avg(backHalf) < avg(front) ? backHalf : front;
}

// Map a named fold from its authored pose to where the model is now. If the model is the mirror image of
// that pose (turned over), the fold can't be done from this side: { mirrored: true }.
export function placeMove(st, mv) {
  const now = mv.frame.map(fp => srcToWorld(st, fp.src));
  if (now.some(p => !p)) return null;
  const A = F.affineFrom(mv.frame.map(fp => fp.at), now);
  if (F.det(A) < 0) return { mirrored: true };
  return { from: F.ap(A, mv.from), to: F.ap(A, mv.to) };
}

// Fold for a named move, with exactly its layers, landing on the side it says.
export function applyMove(st, mv, placed) {
  const p = placed || placeMove(st, mv);
  if (!p || p.mirrored) return null;
  const inside = f => { const c = F.centroid(f.src); return mv.layers.some(poly => F.inPoly(c, poly)); };
  const dx = p.from[0] - p.to[0], dy = p.from[1] - p.to[1], L = Math.hypot(dx, dy);
  const opts = { select: inside };
  if (mv.tuck) opts.above = fartherHalf(st);
  return F.prepareFold(st, [(p.from[0] + p.to[0]) / 2, (p.from[1] + p.to[1]) / 2], [dx / L, dy / L], opts);
}

// One step of a crane level on a model: a turn-over flips it, anything else is a named fold.
export function applyStep(st, step) {
  if (step.turn) return F.flip(st, 'h');
  const pf = applyMove(st, step);
  return pf && pf.ok ? pf.result : null;
}

// Level data for crane level k: k = 0 folds a flat sheet into the square base; k >= 1 starts from the
// stage before and is solved by CRANE_STAGES[k - 1]. hole = outline of the stage to reach.
const cache = new Map();
export function craneLevel(k) {
  if (cache.has(k)) return cache.get(k);
  let st = squareBase();
  for (let i = 0; i < k - 1; i++) for (const step of CRANE_STAGES[i].moves) st = applyStep(st, step);
  const start = st, moves = k ? CRANE_STAGES[k - 1].moves : [];
  for (const step of moves) st = applyStep(st, step);
  const out = F.metrics(st, [[[0, 0], [1, 0], [1, 1]]]).outline.filter(p => F.area(p) > 0);
  const lv = { start, moves, folds: moves.filter(m => !m.turn).length, hole: out, end: st, last: k === CRANE_STAGES.length };
  cache.set(k, lv);
  return lv;
}
