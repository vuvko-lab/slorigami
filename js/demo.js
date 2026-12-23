// Menu showcase: the origami figures fold themselves on their printed paper, one after another,
// following each level's reference solution (folds and turns).
import * as F from './engine.js';
import { Renderer } from './render.js';
import { LEVELS } from './levels.js';

export const DEMOS = LEVELS.filter(l => l.chapter === 'Folded figures');
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const T = { in: 450, pause: 260, fold: 720, turn: 420, hold: 1600, out: 420 };

// The states a figure passes through, centred, and the box that holds them all.
function plan(l) {
  let st = F.makeSheet(l.paper); const steps = [];
  for (const [k, a, b] of l.solution) {
    if (k === 'fold') { const pf = F.foldDrag(st, a, b); steps.push({ k, pf }); st = pf.result; }
    else if (k === 'turn') { const G = F.centre(st), th = a * Math.PI / 180; steps.push({ k, from: st, G, th }); st = F.rotateState(st, th); }
  }
  const pts = [F.allPts(F.makeSheet(l.paper)), ...steps.map(s => F.allPts(s.k === 'fold' ? s.pf.result : F.rotateState(s.from, s.th)))].flat();
  return { steps, end: st, box: F.bbox(pts) };
}

export function startDemo(canvas) {
  const R = new Renderer(canvas);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let i = 0, p, st, phase, t0, k, raf = 0, alive = true;

  function begin(now) {
    const l = DEMOS[i]; p = plan(l); st = F.makeSheet(l.paper); k = 0;
    R.resize(); R.setPrint(l.print);
    R.fit({ cx: p.box.cx, cy: p.box.cy, w: p.box.w + 0.6, h: p.box.h + 0.6 });
    phase = 'in'; t0 = now;
  }
  const flat = (a, s = st) => { R.ctx.globalAlpha = a; R.pieces(R.flat(s.facets)); R.ctx.globalAlpha = 1; };

  function frame(now) {
    if (!alive) return;
    const t = now - t0, s = p.steps[k];
    R.begin();
    if (phase === 'in') { flat(Math.min(1, t / T.in)); if (t >= T.in) { phase = 'pause'; t0 = now; } }
    else if (phase === 'pause') { flat(1); if (t >= T.pause) { phase = s ? s.k : 'hold'; t0 = now; } }
    else if (phase === 'fold') {
      const e = Math.min(1, t / T.fold);
      R.pieces(R.flat(s.pf.stat));
      R.spin(s.pf.moving, s.pf.P, s.pf.n, Math.PI * ease(e), 0, 12, F.centre({ facets: s.pf.moving }));
      if (e >= 1) { st = s.pf.result; k++; phase = 'pause'; t0 = now; }
    } else if (phase === 'turn') {
      const e = Math.min(1, t / T.turn);
      R.pieces(R.flat(s.from.facets, F.rotate(s.G, s.th * ease(e))));
      if (e >= 1) { st = F.rotateState(s.from, s.th); k++; phase = 'pause'; t0 = now; }
    } else if (phase === 'hold') { flat(1); if (t >= T.hold) { phase = 'out'; t0 = now; } }
    else if (phase === 'out') { flat(Math.max(0, 1 - t / T.out)); if (t >= T.out) { i = (i + 1) % DEMOS.length; begin(now); } }
    raf = requestAnimationFrame(frame);
  }

  if (reduce) {
    // Still picture: the dog, folded.
    i = Math.max(0, DEMOS.findIndex(l => l.name === 'Dog')); begin(0);
    R.begin(); flat(1, p.end);
    return () => {};
  }
  begin(performance.now()); raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); };
}
