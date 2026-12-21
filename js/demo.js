// Menu showcase: a sheet folds itself through a few simple folds, then the next example starts.
import * as F from './engine.js';
import { Renderer } from './render.js';

const SQ = [[0, 0], [2, 0], [2, 2], [0, 2]];
// Each fold drags point a onto point b (paper coordinates of the flat sheet).
export const DEMOS = [
  { name: 'Valley fold in half', paper: SQ, folds: [[[0, 2], [0, 0]]] },
  { name: 'Corner to corner', paper: SQ, folds: [[[2, 2], [0, 0]], [[2, 0], [0, 2]]] },
  { name: 'Corners to the centre', paper: SQ, folds: [[[0, 0], [1, 1]], [[2, 0], [1, 1]], [[2, 2], [1, 1]], [[0, 2], [1, 1]]] },
  { name: 'Halve, then halve again', paper: [[0, 0], [4, 0], [4, 1], [0, 1]], folds: [[[4, 0], [0, 0]], [[2, 0], [0, 0]]] }
];
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const T = { in: 450, pause: 320, fold: 760, hold: 1400, out: 420 };

export function startDemo(canvas, caption) {
  const R = new Renderer(canvas);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = 0, st, phase, t0, k, pf, raf = 0, alive = true;

  function begin(now) {
    const d = DEMOS[i]; st = F.makeSheet(d.paper); k = 0; pf = null;
    R.resize(); R.fit({ cx: 2, cy: 1, w: 4.5, h: 2.6 });
    const b = F.bbox(d.paper); st = F.translateState(st, 2 - b.cx, 1 - b.cy);
    caption.textContent = d.name; phase = 'in'; t0 = now;
  }
  const flat = a => { R.ctx.globalAlpha = a; R.pieces(R.flat(st.facets)); R.ctx.globalAlpha = 1; };

  function frame(now) {
    if (!alive) return;
    const t = now - t0;
    R.begin();
    if (phase === 'in') { flat(Math.min(1, t / T.in)); if (t >= T.in) { phase = 'pause'; t0 = now; } }
    else if (phase === 'pause') {
      flat(1);
      if (t >= T.pause) {
        const f = DEMOS[i].folds[k];
        if (f) { const b = F.bbox(DEMOS[i].paper), off = [2 - b.cx, 1 - b.cy], mv = p => [p[0] + off[0], p[1] + off[1]]; pf = F.foldDrag(st, mv(f[0]), mv(f[1])); phase = 'fold'; }
        else phase = 'hold';
        t0 = now;
      }
    } else if (phase === 'fold') {
      const e = Math.min(1, t / T.fold);
      R.pieces(R.flat(pf.stat));
      R.spin(pf.moving, pf.P, pf.n, Math.PI * ease(e), 0, 12, F.centre({ facets: pf.moving }));
      if (e >= 1) { st = pf.result; k++; phase = 'pause'; t0 = now; }
    } else if (phase === 'hold') { flat(1); if (t >= T.hold) { phase = 'out'; t0 = now; } }
    else if (phase === 'out') { flat(Math.max(0, 1 - t / T.out)); if (t >= T.out) { i = (i + 1) % DEMOS.length; begin(now); } }
    raf = requestAnimationFrame(frame);
  }

  if (reduce) {
    // Still picture: the second example, folded.
    i = 1; begin(0); for (const f of DEMOS[1].folds) { const b = F.bbox(DEMOS[1].paper), mv = p => [p[0] + 2 - b.cx, p[1] + 1 - b.cy]; st = F.foldDrag(st, mv(f[0]), mv(f[1])).result; }
    R.begin(); R.pieces(R.flat(st.facets));
    return () => {};
  }
  begin(performance.now()); raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); };
}
