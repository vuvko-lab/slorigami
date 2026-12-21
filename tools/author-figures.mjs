// Authors the "Folded figures" chapter: each figure is a short sequence of folds on a square sheet.
// Every fold starts on a snap point and lands on a snap point, a mirror target, or a point of the hole
// (the figure's outline), so every reference solution can be done exactly by hand.
// Writes js/figures.js with each figure's hole (its outline) and its reference solution.
// Run: node tools/author-figures.mjs [--draw figures.json]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
globalThis.ClipperLib = createRequire(import.meta.url)('clipper-lib');
const F = await import('../js/engine.js');

const SQ = [[0, 0], [2, 0], [2, 2], [0, 2]];
// A point is [x, y], or {u, v}: a fraction of the model's current bounding box (0,0 = bottom left).
const nearest = (list, p) => list.reduce((best, q) => { const d = Math.hypot(q.p[0] - p[0], q.p[1] - p[1]); return d < best.d ? { p: q.p, d } : best; }, { d: Infinity });
const r9 = p => p.map(v => +v.toFixed(9));

// A figure's steps: ['fold', from, to] · ['crease', from, p, q] (fold `from` across the line p–q) ·
// ['angle', from, through, degrees] · ['turn', degrees] · ['flip', 'h'|'v'] · ['frame'] (freeze the box that {u, v} points refer to).
// `from` must be a snap point. A landing point that no snap offers must end up as a corner or edge midpoint
// of the figure's outline: the player moves the sheet onto the hole first, then folds onto the hole's points.
const TRI_DOWN = [['fold', [0, 2], [2, 0]], ['turn', -45], ['frame']];
const TRI_UP = [['fold', [2, 2], [0, 0]], ['turn', -135], ['frame']];
// ['angle', from, through, degrees]: fold `from` across the line through `through` at that angle.
const FIGURES = [
  { name: 'Cup', slack: 1, hint: 'A triangle, point up. Fold each bottom corner across so it just touches the far side, then fold the top down along the flaps.',
    steps: [...TRI_UP, ['fold', { u: 1, v: 0 }, { u: (2 - Math.SQRT2) / 2, v: 2 - Math.SQRT2 }], ['fold', { u: 0, v: 0 }, { u: 1 - (2 - Math.SQRT2) / 2, v: 2 - Math.SQRT2 }],
      ['fold', { u: 0.5, v: 1 }, { u: 0.5, v: 2 * (2 - Math.SQRT2) - 1 }]] },
  { name: 'Tulip', slack: 1, hint: 'A triangle, point down, on the hole. Fold each side corner up across the middle so the petals cross at the top.',
    steps: [...TRI_DOWN, ['angle', { u: 0, v: 1 }, { u: 0.5, v: 0 }, 116], ['angle', { u: 1, v: 1 }, { u: 0.5, v: 0 }, 64]] },
  { name: 'Cat', slack: 1, hint: 'A triangle, point up. Fold the top point down to the middle. Move it onto the hole, then fold each bottom corner up for an ear.',
    steps: [...TRI_UP, ['fold', { u: 0.5, v: 1 }, { u: 0.5, v: 0.5 }], ['angle', { u: 0, v: 0 }, { u: 0.5, v: 0 }, 147.5], ['angle', { u: 1, v: 0 }, { u: 0.5, v: 0 }, 32.5]] },
  { name: 'Dog', slack: 1, hint: 'Fold the square into a triangle, point down, and move it onto the hole. Fold the top corners down so the ears hang past the sides, then turn the nose up.',
    steps: [...TRI_DOWN, ['angle', { u: 0, v: 1 }, { u: 0.4, v: 1 }, 215], ['angle', { u: 1, v: 1 }, { u: 0.6, v: 1 }, -35], ['nose']] }
];

const reflect = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L], t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], f = [a[0] + t * u[0], a[1] + t * u[1]]; return [2 * f[0] - p[0], 2 * f[1] - p[1]]; };
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
const out = [], drawn = []; let errors = 0;
for (const fig of FIGURES) {
  let st = F.makeSheet(SQ), box = null; const sol = [], pending = [], before = []; let folds = 0;
  const pt = p => { if (Array.isArray(p)) return p; const b = box || F.bbox(F.allPts(st)); return [b.x0 + p.u * b.w, b.y0 + p.v * b.h]; };
  for (let s of fig.steps) {
    if (s[0] === 'frame') { box = F.bbox(F.allPts(st)); continue; }
    if (s[0] === 'turn') { st = F.rotateState(st, s[1] * Math.PI / 180); sol.push(['turn', s[1]]); continue; }
    if (s[0] === 'flip') { st = F.flip(st, s[1]); sol.push(['flip', s[1]]); continue; }
    if (s[0] === 'nose') {   // the bottom point up, across the line through the two lowest points above it (the ear tips)
      const vs = F.allPts(st), tip = vs.reduce((m, p) => p[1] < m[1] ? p : m), ears = vs.filter(p => p[1] > tip[1] + 1e-3).sort((p, q) => p[1] - q[1]);
      s = ['fold', tip, reflect(tip, ears[0], ears.find(p => Math.abs(p[1] - ears[0][1]) < 1e-9 && !same(p, ears[0])))];
    }
    const a = nearest(F.paperSnaps(st), pt(s[1]));
    if (a.d > 1e-6) throw Error(`${fig.name}: fold ${folds + 1} does not start on a snap point (off by ${a.d.toFixed(3)})`);
    const ang = s[3] * Math.PI / 180, thru = s[0] === 'angle' ? pt(s[2]) : null;
    const to = s[0] === 'crease' ? reflect(a.p, pt(s[2]), pt(s[3])) : s[0] === 'angle' ? reflect(a.p, thru, [thru[0] + Math.cos(ang), thru[1] + Math.sin(ang)]) : pt(s[2]);
    const snapped = F.paperSnaps(st).concat(F.mirrorTargets(st, a.p)).some(q => same(q.p, to));
    const r = F.foldDrag(st, a.p, to);
    if (!r || !r.ok) throw Error(`${fig.name}: fold ${folds + 1} failed`);
    if (!snapped) pending.push({ to, i: sol.length });
    before.push({ i: sol.length, snaps: F.paperSnaps(st) });
    st = r.result; folds++; sol.push(['fold', r9(a.p), r9(to)]);
  }
  const outline = F.metrics(st, [SQ]).outline;
  if (outline.length !== 1) throw Error(`${fig.name}: outline has ${outline.length} parts`);
  const hole = outline[0].map(r9), hs = F.holeSnaps([hole]);
  const bad = [];
  for (const p of pending) if (!hs.some(q => same(q.p, p.to))) bad.push(`${fig.name}: step ${p.i} lands on [${p.to.map(v => v.toFixed(3))}], which is no snap and no point of the hole`);
  if (bad.length) { console.log('  ✗ ' + bad.join('\n  ✗ ')); errors++; }
  // Before the first fold onto the hole, the player lines the model up: a snap of the model onto a point of the hole.
  if (pending.length) {
    const k = pending[0].i, b = before.find(x => x.i === k);
    const pair = b.snaps.map(q => q.p).find(p => hs.some(h => same(h.p, p)));
    if (!pair) { console.log(`  ✗ nothing on the model lines up with the hole before step ${k}`); errors++; }
    sol.splice(k, 0, ['move', r9(pair), r9(pair)]);
  }
  console.log(`${fig.name}: ${folds} folds, ${hole.length}-gon, ${pending.length} onto the hole`);
  out.push({ name: fig.name, hint: fig.hint, limit: folds + fig.slack, par: folds, paper: SQ, hole, solution: sol });
  drawn.push({ name: fig.name, outline, facets: st.facets.map(f => ({ w: F.world(f), z: f.z, front: F.det(f.M) > 0 })) });
}
if (errors) { console.log('not written'); }
const js = `// Generated by tools/author-figures.mjs: one-level origami figures folded from a square.
// Each hole is the outline of the folded figure; \`solution\` is a reference solution the tests replay.
export const FIGURES = ${JSON.stringify(out)};
`;
if (!errors) writeFileSync(new URL('../js/figures.js', import.meta.url), js);
const k = process.argv.indexOf('--draw'); if (k > 0) writeFileSync(process.argv[k + 1], JSON.stringify(drawn));
