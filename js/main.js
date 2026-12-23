// Fold to fit: game state, gestures, animation and screens.
import { initDock } from './dock.js';
import * as F from './engine.js';
import { LEVELS, difficulty } from './levels.js';
import { Renderer, COL } from './render.js';
import { pointer } from './input.js';
import { sfx, unlock, buzz, isMuted, setMuted } from './audio.js';
import { startDemo } from './demo.js';
import { initSettings } from './settings.js';
import { craneLevel, placeMove, applyMove } from './crane.js';
import { FREE, PAPERS, shufflePaper, toSolution, levelData, makeLevel, makePdf, readLevelFile, readLevelText, levelText } from './freestyle.js';

const $ = id => document.getElementById(id);
const R = new Renderer($('cv'));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const OFFSET = 72;           // touch cursor sits this far above the finger (px)
const SNAP = { touch: 24, pen: 16, mouse: 14 };

const S = {
  screen: 'menu', li: 0, lvl: null, holes: [], holeSn: [], st: null, used: 0, hist: [],
  tool: 'fold', step: 90, anim: null, gest: null, pick: null, confirm: null, hover: null,
  met: null, won: false, best: {},
  moves: null, mi: 0,         // crane levels: the steps to do, and how many are done
  rec: [], paper: PAPERS[0]   // freestyle: the steps made so far, and the paper chosen
};
try { S.best = JSON.parse(localStorage.getItem('fold-best') || '{}') || {}; } catch (e) { S.best = {}; }
const save = () => { try { localStorage.setItem('fold-best', JSON.stringify(S.best)); if (S.li >= 0) localStorage.setItem('fold-level', String(S.li)); } catch (e) { /* ignore */ } };
// Levels made from imported folds, kept in this browser and listed under "Your levels".
let CUSTOM = [];
try { CUSTOM = JSON.parse(localStorage.getItem('fold-custom') || '[]') || []; } catch (e) { CUSTOM = []; }
for (const d of CUSTOM) { try { LEVELS.push(makeLevel(d)); } catch (e) { /* skip a broken one */ } }
const saveCustom = () => { try { localStorage.setItem('fold-custom', JSON.stringify(CUSTOM)); } catch (e) { /* ignore */ } };

// ---------------- helpers ----------------
const canFold = () => S.used < S.limit;
const nearest = (list, p, rpx) => { let b = null, bd = rpx; for (const q of list) { const d = Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) * R.view.sc; if (d < bd) { bd = d; b = q; } } return b; };
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const backOut = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
let toastT = 0;
function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = 'f2 show' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = 'f2'; }, 2400); }

// ---------------- render loop ----------------
let looping = false;
const busy = () => S.anim || S.pick || S.confirm || (S.gest && S.gest.type === 'fold');
function kick() {
  if (looping) return; looping = true;
  const fr = now => {
    try {
      if (S.anim) { const a = S.anim; a.t = a.dur ? Math.min(1, (now - a.t0) / a.dur) : 1; if (a.t >= 1) { S.anim = null; draw(); a.done?.(); } }
      draw();
    } finally { if (busy()) requestAnimationFrame(fr); else looping = false; }
  };
  requestAnimationFrame(fr);
}
function run(a) { S.anim = Object.assign(a, { t: 0, t0: performance.now() }); S.hover = null; kick(); }

function draw() {
  if (!S.lvl || !R.W || S.screen !== 'play') return;
  R.begin(); R.wall(S.holes); R.ghost(S.ghost, S.holes);
  if (S.anim) { S.anim.draw(S.anim.t); return; }
  R.pieces(R.flat(S.st.facets));
  if (S.met && S.met.inter > 1e-4) R.overhang(S.met.overPolys);
  const G = S.gest, now = performance.now(), pulse = (now % 1100) / 1100;
  if (S.tool === 'fold' && canFold() && !G && !S.confirm && !S.moves) R.snapDots(F.paperSnaps(S.st), S.pick ? 0.55 : 0.85);
  if (S.moves && !G && !S.confirm && !S.pick && canFold()) { const pl = nextStep(); if (pl) R.stepGuide(R.toS(pl.from), R.toS(pl.to)); }
  if (S.nudge && !G && !S.confirm && !S.pick) R.stepGuide(R.toS(S.nudge[0]), R.toS(S.nudge[1]));
  if (G && G.type === 'move' && G.snapPt) R.ring(R.toS(G.snapPt), 9);
  if (S.pick) { R.snapDots(G?.targets || targetsFrom(S.pick.p), 0.5); R.ring(R.toS(S.pick.p), 10, COL.accent, true, pulse); }
  if (S.confirm) { R.preview(S.confirm.pf); R.ring(R.toS(S.confirm.a), 8, COL.accent, true); R.ring(R.toS(S.confirm.b), 9, COL.accent, false, pulse); }
  if (G && G.type === 'fold') {
    if (G.moved) R.snapDots(G.targets, 0.5);
    if (G.pf) R.preview(G.pf);
    R.ring(R.toS(G.start), 9, COL.accent, true);
    if (G.touch && G.moved) { R.cursor(G.finger, R.toS(G.end), G.endSnap); R.loupe(R.toS(G.end), G.finger, G.endSnap ? 'snapped' : ''); }
    else if (G.moved) R.ring(R.toS(G.end), G.endSnap ? 10 : 6, G.endSnap ? COL.accent : COL.ink, !G.endSnap);
  }
  if (S.hover && !G) R.ring(R.toS(S.hover.p), 8);
}

// ---------------- levels ----------------
function loadLevel(i, keep) {
  if (i === 'free') return loadFree(keep);
  document.body.removeAttribute('data-free');
  S.li = (i + LEVELS.length) % LEVELS.length; S.lvl = LEVELS[S.li]; S.rec = [];
  const L = S.lvl, crane = L.crane !== undefined ? craneLevel(L.crane) : null;
  const holeRaw = crane ? crane.hole : [L.hole], hb = F.bbox(holeRaw.flat());
  S.holes = holeRaw.map(h => h.map(([x, y]) => [x - hb.cx, y - hb.cy]));
  S.moves = crane && crane.moves.length ? crane.moves : null; S.mi = keep?.mi || 0;
  let start;
  if (S.moves) {
    // Guided crane step: the model starts in the hole, in the pose its steps were written for.
    start = F.translateState(crane.start, -hb.cx, -hb.cy);
  } else {
    const paper = crane ? [[0, 0], [2, 0], [2, 2], [0, 2]] : L.paper, pb = F.bbox(paper);
    const gap = Math.max(0.8, 0.3 * Math.max(hb.w, hb.h, pb.w, pb.h)), wide = R.W >= R.H * 0.95;
    const px = wide ? -(hb.w / 2 + gap + pb.w / 2) : 0, py = wide ? 0 : hb.h / 2 + gap + pb.h / 2;
    start = F.makeSheet(paper, F.translate(px - pb.cx, py - pb.cy)); S.off = [px - pb.cx, py - pb.cy];
  }
  S.st = keep?.st || start;
  const b = F.bbox(S.holes.flat().concat(F.allPts(start))), m = 0.22 * Math.max(b.w, b.h) + 0.5;
  R.resetCam(); R.fit({ cx: b.cx, cy: b.cy, w: b.w + m, h: b.h + m });
  // Printed paper (origami figures): its colours and marks, and the finished figure shown faintly in the hole,
  // folded from the reference solution.
  R.setPrint(L.print); S.ghost = L.print && L.solution ? finished(L, hb) : null;
  S.holeSn = F.holeSnaps(S.holes); S.used = keep?.used || 0; S.hist = []; S.won = false;
  S.anim = null; S.gest = null; S.pick = null; S.confirm = null; S.hover = null;
  S.limit = S.moves ? crane.folds : L.limit; S.par = S.moves ? crane.folds : L.par;
  $('win').hidden = true; $('confirm').hidden = true;
  const inChapter = LEVELS.filter(l => l.chapter === L.chapter), n = inChapter.indexOf(L) + 1;
  $('lvlnum').innerHTML = `${L.chapter} · ${n} of ${inChapter.length} ${pips(levelDiff(L))}`; $('lvlnum').setAttribute('aria-label', `${L.chapter}, level ${n} of ${inChapter.length}, difficulty ${levelDiff(L)} of 5`); $('lvlname').textContent = L.name;
  $('hintText').textContent = L.hint; $('hint').hidden = false; $('fH').classList.remove('due');
  setTool(S.limit === 0 ? 'move' : 'fold');
  S.teach = S.best[S.li] ? [] : [...(L.teach || [])]; S.outOfFolds = false;
  S.coach = !S.best[S.li] && L.chapter === 'Learning to fold' && !crane ? coachPlan(L, start) : null; S.nudge = null;
  setHint(false); save(); update(false);
  if (!keep && !reduce) {
    const G = F.centre(S.st);
    run({ dur: 520, draw(t) { const s = 1.25 - 0.25 * backOut(t); R.pieces(R.flat(S.st.facets, [s, 0, 0, s, G[0] * (1 - s), G[1] * (1 - s)]), t < 0.9); } });
  }
}
// Freestyle: a square and no hole. Every step is recorded for export.
function loadFree(keep) {
  document.body.dataset.free = ''; S.li = -1; S.lvl = FREE;
  S.holes = []; S.holeSn = []; S.moves = null; S.mi = 0; S.ghost = null; S.teach = null; S.coach = null; S.nudge = null;
  const pb = F.bbox(FREE.paper); S.off = [-pb.cx, -pb.cy];
  const start = F.makeSheet(FREE.paper, F.translate(S.off[0], S.off[1]));
  S.st = keep?.st || start; S.rec = keep?.rec || []; S.used = S.rec.filter(r => r.op.kind === 'fold').length;
  R.resetCam(); R.fit({ cx: 0, cy: 0, w: pb.w * 1.9, h: pb.h * 1.9 }); R.setPrint(S.paper === PAPERS[0] ? null : S.paper);
  S.hist = []; S.won = false; S.anim = null; S.gest = null; S.pick = null; S.confirm = null; S.hover = null;
  S.limit = Infinity; S.par = 0;
  $('win').hidden = true; $('confirm').hidden = true; $('freePanel').hidden = true;
  $('lvlnum').textContent = 'Freestyle · no hole, no limit'; $('lvlname').textContent = $('freeName').value || 'My fold';
  $('hintText').textContent = FREE.hint; $('fH').classList.remove('due');
  document.querySelectorAll('#dock .teach, #dock .due').forEach(b => b.classList.remove('teach', 'due'));
  setTool('fold'); setHint(false); update(false);
}
// The next crane step, placed where the model is now (null when none is left or the model no longer matches).
// A turn-over step, or a model turned to the wrong side, has no fold to show.
const curStep = () => S.moves && S.mi < S.moves.length ? S.moves[S.mi] : null;
const turnDue = () => !!curStep()?.turn;
const nextStep = () => { const mv = curStep(); if (!mv || mv.turn) return null; const pl = placeMove(S.st, mv); return pl && !pl.mirrored ? pl : null; };
const wrongSide = () => { const mv = curStep(); return !!mv && !mv.turn && !!placeMove(S.st, mv)?.mirrored; };
// The hint card follows the crane steps: what to do now, or how to get back on track.
function stepHint() {
  if (!S.moves) return;
  const mv = curStep(), n = S.moves.length;
  $('hintText').textContent = !mv ? S.lvl.hint
    : wrongSide() ? 'This fold is on the other side. Flip the model back over.'
    : `Step ${S.mi + 1} of ${n}: ${mv.say}${mv.turn ? ' Tap Flip.' : ''}`;
  $('fH').classList.toggle('due', !!mv && (mv.turn || wrongSide()));
  hintEdge();
}

// ---------------- HUD, metrics, winning ----------------
function update(checkWin = true) {
  if (S.lvl?.free) {
    S.met = { paper: 0, hole: 0, coverage: 0, over: 0, inter: 0, fits: false };
    $('undo').disabled = !S.hist.length; $('freeCount').textContent = `${S.used} fold${S.used === 1 ? '' : 's'}`;
    $('exportBtn').disabled = !S.rec.length; draw(); return;
  }
  S.met = F.metrics(S.st, S.holes);
  const m = S.met, L = S.lvl;
  $('tokens').innerHTML = S.limit ? Array.from({ length: S.limit }, (_, i) => `<i class="${i < S.limit - S.used ? 'on' : ''}"></i>`).join('') : '<em>none</em>';
  $('foldsLeft').textContent = S.limit ? `${S.limit - S.used} left` : 'No folds';
  $('area').innerHTML = `${m.paper.toFixed(2)}<small> / ${m.hole.toFixed(2)}</small>`;
  const cov = m.coverage > 0.9995 ? 100 : Math.floor(m.coverage * 1000) / 10;
  $('fillPct').textContent = cov + '%';
  $('fillBar').style.width = Math.min(100, cov) + '%';
  const out = m.over > 2e-4 && m.inter > 1e-4;
  $('fillNote').textContent = out ? `${m.over.toFixed(2)} sticking out` : m.inter > 1e-4 ? 'inside the hole' : 'not in the hole yet';
  $('meter').classList.toggle('out', out); $('meter').classList.toggle('full', m.fits && cov === 100);
  $('undo').disabled = !S.hist.length;
  $('bestStars').textContent = '★'.repeat(S.best[S.li] || 0);
  stepHint(); if (S.teach) guide();
  if (checkWin) {
    // A crane level is done when its outline fits and every step is folded, so the next level matches.
    const done = m.fits && (!S.moves || S.mi === S.moves.length);
    if (done && !S.won) { S.won = true; celebrate(); }
    else if (!done) { S.won = false; $('win').hidden = true; }
  }
  draw();
}
// Which buttons pulse: the level's next lesson, plus Move when the shape already matches the hole but sits
// outside it. When the folds run out, the tool switches to Move by itself.
function guide() {
  const m = S.met, on = new Set();
  if (!S.moves && S.limit && S.used >= S.limit && S.tool === 'fold' && !m.fits) {
    setTool('move'); if (!S.outOfFolds) toast('No folds left: Move is on, drag it into the hole.'); S.outOfFolds = true;
  }
  if (S.teach.length) S.teach[0].split('|').forEach(id => on.add(id));
  const sameSize = Math.abs(m.paper - m.hole) < 1e-3 * Math.max(1, m.hole);
  S.nudge = null;
  if (S.coach && !m.fits) {
    // First time through: show the next fold of the reference solution while the paper still matches it,
    // and once the shape matches the hole, the turn, flip or move that makes it fit.
    const k = S.coach.findIndex(c => c.fold && sameState(c.st, S.st));
    if (k >= 0 && S.tool === 'fold' && canFold()) S.nudge = S.coach[k].fold;
    else if (sameSize) {
      const op = fitOp(S.st);
      if (op === 'move') { if (S.tool !== 'move') on.add('tMove'); else S.nudge = [F.centre(S.st), F.centre({ facets: S.holes.map(h => ({ src: h, M: F.I })) })]; }
      else if (op) on.add(op);
    }
  } else if (!S.moves && !m.fits && sameSize && m.coverage < 0.999 && S.tool !== 'move') on.add('tMove');
  document.querySelectorAll('#dock .btn').forEach(b => b.classList.toggle('teach', on.has(b.id)));
}
// Pressing a pulsing button counts as learning it.
$('dock').addEventListener('click', e => {
  const b = e.target.closest('.btn'); if (!b || !S.teach?.length) return;
  if (S.teach[0].split('|').includes(b.id)) { S.teach.shift(); guide(); }
}, true);
// The coach's plan: the reference solution laid on the starting sheet, as the state before each fold.
function coachPlan(L, start) {
  const plan = []; let st = start; const o = S.off || [0, 0], sh = p => [p[0] + o[0], p[1] + o[1]];
  for (const [k, a, b] of L.solution || []) {
    if (k === 'turn') st = F.rotateState(st, a * Math.PI / 180);
    else if (k === 'flip') st = F.flip(st, a);
    else if (k === 'fold') { plan.push({ st, fold: [sh(a), sh(b)] }); st = F.foldDrag(st, sh(a), sh(b)).result; }
  }
  return plan;
}
const sameState = (a, b) => {
  if (a.facets.length !== b.facets.length) return false;
  const p = F.bbox(F.allPts(a)), q = F.bbox(F.allPts(b));
  return Math.abs(p.x0 - q.x0) + Math.abs(p.y0 - q.y0) + Math.abs(p.w - q.w) + Math.abs(p.h - q.h) < 1e-6;
};
// Which single action makes a same-sized shape fit: a move, a turn left or right (in 45° steps), or a flip.
function fitOp(st) {
  const hc = F.centre({ facets: S.holes.map(h => ({ src: h, M: F.I })) });
  const fitsAt = t => { const c = F.centre(t); return F.metrics(F.translateState(t, hc[0] - c[0], hc[1] - c[1]), S.holes).fits; };
  if (fitsAt(st)) return 'move';
  for (const k of [1, 7, 2, 6, 3, 5, 4]) if (fitsAt(F.rotateState(st, k * Math.PI / 4))) return k <= 4 ? 'rL' : 'rR';
  for (const k of [0, 1, 7, 2, 6, 3, 5, 4]) if (fitsAt(F.rotateState(F.flip(st, 'h'), k * Math.PI / 4))) return 'fH';
  return null;
}
function finished(L, hb) {
  let st = F.makeSheet(L.paper);
  for (const [k, a, b] of L.solution) {
    if (k === 'turn') st = F.rotateState(st, a * Math.PI / 180);
    else if (k === 'flip') st = F.flip(st, a);
    else if (k === 'fold') st = F.foldDrag(st, a, b).result;
  }
  return F.translateState(st, -hb.cx, -hb.cy).facets;
}
function stars() { const m = S.met; return 1 + (m.coverage > 0.999 ? 1 : 0) + (S.used <= S.par ? 1 : 0); }
function celebrate() {
  const n = stars();
  if ((S.best[S.li] || 0) < n) { S.best[S.li] = n; save(); renderLevels(); }
  sfx.win(); buzz([20, 40, 30]);
  const done = () => showWin(n);
  if (reduce) return done();
  const G = F.centre(S.st);
  run({ dur: 700, draw(t) { const k = 1 - 0.06 * Math.sin(Math.PI * t), glow = 0.45 * Math.sin(Math.PI * t); R.pieces(R.flat(S.st.facets, [k, 0, 0, k, G[0] * (1 - k), G[1] * (1 - k)]), false, glow); }, done });
}
function showWin(n) {
  const crane = S.lvl.crane !== undefined && craneLevel(S.lvl.crane).last;
  const msg = crane ? 'You folded a crane!' : S.lvl.solution && S.met.coverage > 0.999 ? `You folded a ${S.lvl.name.toLowerCase()}!` : n === 3 ? 'Perfect fit!' : S.met.coverage <= 0.999 ? 'It fits, with gaps' : `It fits! Par is ${S.par} fold${S.par === 1 ? '' : 's'}`;
  $('winTitle').textContent = msg;
  $('winStats').textContent = `${S.used} fold${S.used === 1 ? '' : 's'} · fills ${S.met.coverage > 0.9995 ? 100 : (S.met.coverage * 100).toFixed(1)}% of the hole`;
  const st = $('winStars'); st.innerHTML = '<i></i><i></i><i></i>';
  $('win').hidden = false; $('winNext').textContent = S.li + 1 < LEVELS.length ? 'Next level' : 'Back to start';
  [...st.children].forEach((el, i) => setTimeout(() => { if (i < n) { el.className = 'on'; sfx.star(i); } }, reduce ? 0 : 250 + i * 260));
  const b = F.bbox(S.holes[0].map(p => R.toS(p))), r = $('cv').getBoundingClientRect();
  if (window.confetti && !reduce) window.confetti({ particleCount: 90 + 40 * n, spread: 75, startVelocity: 38, origin: { x: (r.left + b.cx) / innerWidth, y: (r.top + b.cy) / innerHeight }, colors: ['#ffddcb', '#f3b5a8', '#cd7a87', '#86c1a3', '#c9dab8', '#b37fa1'], disableForReducedMotion: true });
}

// ---------------- actions ----------------
function commit(next, fold, step, op) {
  S.hist.push({ st: S.st, used: S.used, mi: S.mi, rl: S.rec.length });
  if (op) S.rec.push({ st: S.st, op });
  S.st = next; if (fold) S.used++; if (step) S.mi++; update();
}
const extent = facets => { const b = F.bbox(facets.flatMap(F.world)); return Math.max(b.w, b.h); };
function startFold(pf, step) {
  S.pick = null; S.confirm = null; $('confirm').hidden = true; $('toast').className = 'f2';
  const stat = pf.stat.slice().sort((a, b) => a.z - b.z), D = 4 * extent(S.st.facets) + 4, cw = F.centre({ facets: pf.moving });
  sfx.fold(); buzz(12);
  run({ dur: reduce ? 0 : 680, draw(t) { R.pieces(R.flat(stat)); R.spin(pf.moving, pf.P, pf.n, Math.PI * ease(t), 0, D, cw); }, done() { commit(pf.result, true, step, { kind: 'fold', from: pf.from, to: pf.to, moving: pf.moving }); } });
}
function flip(dir) {
  if (S.anim) return; clearPick();
  const next = F.flip(S.st, dir), G = F.centre(S.st), n = dir === 'h' ? [1, 0] : [0, 1], fs = S.st.facets, ext = extent(fs), D = 4 * ext + 4;
  sfx.flip();
  const step = turnDue();                     // a turn-over step of the crane is done by any flip
  run({ dur: reduce ? 0 : 720, draw(t) { const e = ease(t); R.spin(fs, G, n, Math.PI * e, 0.35 * ext * Math.sin(Math.PI * e), D, G); }, done() { commit(next, false, step, { kind: 'turn', dir }); } });
}
function turn(sign) {
  if (S.anim) return; clearPick();
  const a = sign * S.step * Math.PI / 180, next = F.rotateState(S.st, a), G = F.centre(S.st), fs = S.st.facets;
  sfx.turn();
  run({ dur: reduce ? 0 : 300, draw(t) { R.pieces(R.flat(fs, F.rotate(G, a * ease(t)))); }, done() { commit(next, false, false, { kind: 'rotate', deg: sign * S.step }); } });
}
function undo() { if (S.anim) return; clearPick(); const h = S.hist.pop(); if (!h) return; S.st = h.st; S.used = h.used; S.mi = h.mi ?? S.mi; if (h.rl !== undefined) S.rec.length = h.rl; $('win').hidden = true; S.won = false; update(); }
function clearPick() { S.pick = null; S.confirm = null; $('confirm').hidden = true; }
function setTool(t) {
  S.tool = t; clearPick();
  $('tFold').setAttribute('aria-pressed', t === 'fold'); $('tMove').setAttribute('aria-pressed', t === 'move');
  $('tFold').classList.toggle('cur', t === 'fold'); $('tMove').classList.toggle('cur', t === 'move');
  $('cv').classList.toggle('move', t === 'move'); if (S.teach && S.met) guide(); draw();
}
function setStep(s) {
  S.step = s; $('step').textContent = s + '°'; $('step').setAttribute('aria-label', `Turn step ${s} degrees`);
  document.querySelectorAll('#stepPick button').forEach(b => b.classList.toggle('cur', +b.dataset.s === s));
}
// The turn-step picker unfolds away from the panel's edge: left of a right rail, right of a left rail, up from the dock.
function stepDir() { const m = $('dock').dataset.mode; return m === 'right' ? 'left' : m === 'left' ? 'right' : 'up'; }
function pickStep(open) {
  const pick = $('stepPick'), d = stepDir();
  pick.dataset.dir = d; $('step').dataset.dir = d;
  pick.classList.toggle('open', open); $('step').setAttribute('aria-expanded', open);
  pick.querySelectorAll('button').forEach(b => { b.tabIndex = open ? 0 : -1; });
  if (open) { sfx.turn(); pick.querySelector('button.cur')?.focus({ preventScroll: true }); }
}

// ---------------- gestures ----------------
// Landing targets for a fold that starts at `start`: corners, midpoints, the hole's points, and mirror images of
// `start` across every line through two corners (so folds along such lines snap exactly).
// Where a fold from `start` can land: paper and hole snap points, plus mirror targets (folding along a line through
// two corners, or along an edge of the hole). A mirror target lines the fold up exactly, so a plain snap point that
// almost coincides with one (within 0.03) gives way to it: otherwise the two dots overlap and the wrong one wins.
const targetsFrom = start => {
  if (S.moves) { const pl = nextStep(); return pl && same(pl.from, start) ? [{ p: pl.to, kind: 'corner' }] : []; }
  const mir = F.mirrorTargets(S.st, start).concat(holeMirrors(start));
  const near = (p, q, d) => Math.hypot(p[0] - q[0], p[1] - q[1]) < d;
  const base = F.paperSnaps(S.st).filter(q => !same(q.p, start)).concat(S.holeSn).filter(q => !mir.some(m => near(m.p, q.p, 0.03) && !same(m.p, q.p)));
  return base.concat(mir.filter((m, i) => !base.some(q => same(q.p, m.p)) && !mir.slice(0, i).some(o => same(o.p, m.p))));
};
// Folding along an edge of the hole: the start point reflected across that edge's line, where the paper crosses it.
function holeMirrors(start) {
  const out = [], vs = F.allPts(S.st);
  for (const h of S.holes) for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    const n = [-dy / L, dx / L], side = p => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1], s0 = side(start);
    if (Math.abs(s0) < 1e-6 || !vs.some(v => side(v) > 1e-6) || !vs.some(v => side(v) < -1e-6)) continue;
    out.push({ p: [start[0] - 2 * s0 * n[0], start[1] - 2 * s0 * n[1]], kind: 'mirror' });
  }
  return out;
}
// Snap points to start a fold from: in a crane step only the step's own starting point.
const startSnaps = () => { if (!S.moves) return F.paperSnaps(S.st); const pl = nextStep(); return pl ? [{ p: pl.from, kind: 'corner' }] : []; };
// The fold for a drag from a onto b: in a crane step it must be the next step, done with exactly its layers.
function foldFor(a, b) {
  if (!S.moves) { const pf = F.foldDrag(S.st, a, b); if (pf) { pf.from = a; pf.to = b; } return pf; }
  const pl = nextStep(), dx = a[0] - b[0], dy = a[1] - b[1], L = Math.hypot(dx, dy) || 1;
  const miss = { ok: false, why: 'step', P: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: [dx / L, dy / L] };
  if (!pl || !same(pl.from, a) || !same(pl.to, b)) return miss;
  const pf = applyMove(S.st, S.moves[S.mi], pl);
  return pf && pf.ok ? Object.assign(pf, { step: true }) : miss;
}
function stepBlock() {
  return turnDue() ? 'Turn the model over first: tap Flip.' : wrongSide() ? 'Flip the model back over first.' : !curStep() ? 'All steps done.' : 'This step needs the model as it was: undo to get back.';
}
function badFold(pf) {
  sfx.bad(); buzz([10, 30, 10]);
  toast(!pf ? 'Drag further to make a crease.' : pf.why === 'step' ? (nextStep() ? 'Drag the pulsing point onto the marked spot.' : stepBlock()) : pf.why === 'all' ? 'That crease misses the paper.' : 'Nothing on that side to fold.', true);
}
function aimTouch(p, d) {
  // Ramp the offset in over the first 40px so the cursor doesn't jump; go sideways near the top edge.
  const k = Math.min(1, d.moved / 40), off = OFFSET * k;
  if (p[1] - OFFSET < 10) return [p[0] + (p[0] > R.W / 2 ? -off : off), p[1]];
  return [p[0], p[1] - off];
}
function onFoldMove(p, d) {
  const G = S.gest; G.finger = p; G.moved = G.moved || d.moved > 8;
  const aim = G.touch ? aimTouch(p, d) : p, w = R.toW(aim[0], aim[1]);
  const sn = nearest(G.targets, w, SNAP[d.type] || 14);
  const was = G.endSnap; G.end = sn ? sn.p : w; G.endSnap = sn ? sn.p : null;
  if (sn && (!was || !same(was, sn.p))) { sfx.snap(); buzz(6); }
  G.pf = Math.hypot(G.start[0] - G.end[0], G.start[1] - G.end[1]) * R.view.sc < 6 ? null : foldFor(G.start, G.end);
}
function tapFold(w, type) {
  const r = SNAP[type] || 14;
  if (S.pick || S.confirm) {
    const a = S.pick ? S.pick.p : S.confirm.a;
    if (S.pick && Math.hypot(a[0] - w[0], a[1] - w[1]) * R.view.sc < r) { clearPick(); draw(); return; }
    const sn = nearest(targetsFrom(a), w, r), b = sn ? sn.p : w, pf = foldFor(a, b);
    if (!pf || !pf.ok) { badFold(pf); return; }
    sfx.snap(); S.pick = null; S.confirm = { a, b, pf }; $('confirm').hidden = false; kick(); return;
  }
  const sn = nearest(startSnaps(), w, r);
  if (S.moves && !sn) { toast(stepBlock()); return; }
  if (!sn && !F.hit(S.st, w)) { toast('Tap a corner or a point on the paper first.'); return; }
  S.pick = { p: sn ? sn.p : w }; sfx.pick(); buzz(8);
  toast('Now tap where that point should land.'); kick();
}
pointer($('cv'), {
  down(p, d) {
    unlock(); if (S.anim || !$('win').hidden) return;
    const w = R.toW(p[0], p[1]);
    S.hover = null;
    const onPaper = F.hit(S.st, w);
    if (S.tool === 'move' && !onPaper && d.type === 'mouse') { S.gest = { type: 'pan', last: p }; return; }
    if (S.tool === 'move') { S.gest = { type: 'move', base: S.st, p0: w, bsn: F.paperSnaps(S.st), moved: false }; clearPick(); return; }
    if (!canFold() && !onPaper) { S.gest = { type: 'pan', last: p }; return; }
    if (!canFold()) { toast(S.limit ? 'No folds left. Undo, or start again.' : 'No folds on this level: move, turn and flip.', true); return; }
    const sn = nearest(startSnaps(), w, SNAP[d.type] || 14);
    const start = sn ? sn.p : !S.moves && F.hit(S.st, w) ? w : null;
    S.gest = { type: 'fold', start, startSnap: !!sn, end: start, endSnap: null, finger: p, touch: d.type !== 'mouse', moved: false, pf: null, targets: start ? targetsFrom(start) : [], tapOnly: !start, last: p };
  },
  move(p, d) {
    const G = S.gest; if (!G) return;
    // dragging the empty wall pans the view (in Move with a mouse, or a fold that never started on the paper)
    if (G.type === 'pan' || (G.tapOnly && d.moved > 10 && !S.pick)) { R.pan(p[0] - G.last[0], p[1] - G.last[1]); G.last = p; G.panned = true; draw(); return; }
    if (G.type === 'move') {
      const w = R.toW(p[0], p[1]); let dx = w[0] - G.p0[0], dy = w[1] - G.p0[1], bd = SNAP[d.type] || 14, snap = null; const was = G.snapPt; G.snapPt = null;
      for (const a of G.bsn) for (const h of S.holeSn) { const dd = Math.hypot(a.p[0] + dx - h.p[0], a.p[1] + dy - h.p[1]) * R.view.sc; if (dd < bd) { bd = dd; snap = [h.p[0] - a.p[0], h.p[1] - a.p[1]]; G.snapPt = h.p; } }
      if (snap) [dx, dy] = snap;
      if (G.snapPt && (!was || !same(was, G.snapPt))) { sfx.snap(); buzz(6); }
      G.moved = G.moved || d.moved > 3; S.st = F.translateState(G.base, dx, dy); update(false); return;
    }
    if (G.tapOnly) return;
    if (d.moved > 8 && (S.pick || S.confirm)) clearPick();
    onFoldMove(p, d); kick();
  },
  up(p, d, cancel) {
    const G = S.gest; S.gest = null; if (!G) return;
    if (G.type === 'move') { if (cancel) S.st = G.base; else if (G.moved) {
      S.hist.push({ st: G.base, used: S.used, mi: S.mi, rl: S.rec.length });
      const f0 = G.base.facets[0], f1 = S.st.facets[0], p0 = F.ap(f0.M, f0.src[0]), p1 = F.ap(f1.M, f1.src[0]);
      S.rec.push({ st: G.base, op: { kind: 'shift', d: [p1[0] - p0[0], p1[1] - p0[1]] } });
    }
    update(!cancel); return; }
    if (cancel) { draw(); return; }
    if (d.tap) { tapFold(R.toW(p[0], p[1]), d.type); draw(); return; }
    if (G.type === 'pan' || G.panned) { draw(); return; }
    if (G.tapOnly) { toast(S.moves ? stepBlock() : 'Start the fold on the paper. Drag the wall to look around.'); draw(); return; }
    if (G.pf && G.pf.ok) startFold(G.pf, G.pf.step); else { badFold(G.pf); draw(); }
  },
  hover(p, type) {
    if (type !== 'mouse' || S.anim || S.tool !== 'fold' || !S.lvl || !canFold()) return;
    const w = R.toW(p[0], p[1]), h = S.pick ? nearest(targetsFrom(S.pick.p), w, 14) : nearest(startSnaps(), w, 14);
    if ((h && h.p) !== (S.hover && S.hover.p)) { S.hover = h; draw(); }
  },
  leave() { if (S.hover) { S.hover = null; draw(); } },
  // two fingers: zoom and pan the view
  pinch(c, f, dc) { if (S.anim) return; clearPick(); R.pan(dc[0], dc[1]); R.zoomAt(c[0], c[1], f); draw(); },
  // double tap or double click on the board: switch between Fold and Move
  double() { if (S.anim) return; clearPick(); setTool(S.tool === 'fold' ? 'move' : 'fold'); toast(S.tool === 'fold' ? 'Fold' : 'Move'); }
});
// The wheel zooms about the pointer (a trackpad pinch arrives as a wheel with Ctrl); Shift + wheel pans.
$('cv').addEventListener('wheel', e => {
  if (S.screen !== 'play') return; e.preventDefault();
  const r = $('cv').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  if (e.shiftKey) R.pan(-(e.deltaX || dy), 0); else R.zoomAt(x, y, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
  draw();
}, { passive: false });

// ---------------- screens and buttons ----------------
const diffCache = new Map();
function levelDiff(l) {
  if (!diffCache.has(l)) {
    let g = null;
    if (l.crane > 0) { const c = craneLevel(l.crane); g = { folds: c.folds, turns: c.moves.length - c.folds }; }
    diffCache.set(l, difficulty(l, g));
  }
  return diffCache.get(l);
}
// Difficulty as five small folded squares, filled up to the level's mark.
const pips = d => `<s class="diff" aria-hidden="true">${'<i class="on"></i>'.repeat(d)}${'<i></i>'.repeat(5 - d)}</s>`;
function renderLevels() {
  let html = '', chapter = null, n = 0;
  LEVELS.forEach((l, i) => {
    if (l.chapter !== chapter) { chapter = l.chapter; n = 0; html += `<h2 class="chap">${chapter}</h2>`; }
    n++;
    const s = S.best[i] || 0;
    const d = levelDiff(l);
    html += `<button class="btn f2 lv${s ? ' done' : ''}" data-i="${i}" aria-label="${chapter}, level ${n}, ${l.name.replace(/"/g, '&quot;')}, difficulty ${d} of 5${s ? `, ${s} stars` : ''}"><b>${n}</b><span>${l.name}</span><i>${'★'.repeat(s)}<u>${'★'.repeat(3 - s)}</u>${pips(d)}</i></button>`;
  });
  $('levels').innerHTML = html;
}
let stopDemo = null;
function show(screen) {
  S.screen = screen; document.body.dataset.screen = screen;
  if (screen === 'menu' && !stopDemo) stopDemo = startDemo($('demo'));
  if (screen !== 'menu' && stopDemo) { stopDemo(); stopDemo = null; }
  if (screen === 'play') { R.resize(); dock.layout(); if (!S.lvl) loadLevel(S.li); else { R.fit(); draw(); } }
  if (screen === 'menu') $('freePanel').hidden = true;
}
function play(i) { show('play'); loadLevel(i); }
$('levels').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { unlock(); play(+b.dataset.i); } });
$('playBtn').onclick = () => { unlock(); const next = LEVELS.findIndex((_, i) => !S.best[i]); play(next < 0 ? 0 : next); };
$('menuBtn').onclick = () => { clearPick(); renderLevels(); show('menu'); };
$('freeBtn').onclick = () => { unlock(); show('play'); loadLevel('free'); };
$('freeName').addEventListener('input', () => { $('lvlname').textContent = $('freeName').value || 'My fold'; });

// One small card under the bar holds the paper choices, the export choices, or the import choices.
let downloads = null;
window.claude?.use?.('downloads').then(d => { downloads = d; }).catch(() => {});
function panel(kind) {
  const p = $('freePanel');
  if (!p.hidden && p.dataset.kind === kind) { p.hidden = true; return; }
  p.dataset.kind = kind; p.hidden = false;
  const close = '<button class="xclose" id="panelClose" aria-label="Close">&times;</button>';
  if (kind === 'paper') {
    p.innerHTML = close + '<b>Paper</b><div class="papers">' + PAPERS.map((q, i) => `<button class="sw" data-i="${i}" aria-label="${q.name}" title="${q.name}"><i style="background:#${q.front}"></i><i style="background:#${q.back}"></i></button>`).join('') +
      '<button class="btn f4" id="shuffle">Shuffle</button></div><small>Front and back. Shuffle makes a new one from the palette.</small>';
  } else if (kind === 'export') {
    const can = !!downloads;
    p.innerHTML = close + '<b>Export</b>' + (can
      ? '<button class="btn f4" id="exPdf">PDF with instructions</button><button class="btn f4" id="exJson">Level file (.json)</button><small>The PDF has a cover and the steps, and carries the level: import it to play your fold.</small>'
      : '<small>Saving files isn\u2019t available here. Copy the level code and import it by pasting.</small>') + '<button class="btn f4" id="exCopy">Copy level code</button>';
  } else {
    p.innerHTML = close + '<b>Import</b><button class="btn f4" id="imFile">Choose a PDF or .json</button><label for="imText">or paste a level code</label><textarea id="imText" rows="3"></textarea><button class="btn f4" id="imPaste">Add level</button>';
  }
}
const currentData = () => levelData(($('freeName').value || 'My fold').trim(), FREE.paper, toSolution(S.rec, S.off), S.paper === PAPERS[0] ? null : S.paper);
const fileName = ext => (($('freeName').value || 'My fold').replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'My fold') + ' - Fold to fit.' + ext;
async function saveFile(name, data) {
  try { await downloads.save({ filename: name, data }); toast('Saved.'); }
  catch (e) { if (e?.code !== 'declined') toast(e?.code === 'rate_limited' ? 'One moment, then try again.' : 'Could not save the file here.', true); }
}
function addLevel(data) {
  const L = makeLevel(data);
  CUSTOM.push(data); saveCustom(); LEVELS.push(L); diffCache.clear();
  $('freePanel').hidden = true; toast(`Added "${L.name}" to Your levels.`);
  loadLevel(LEVELS.length - 1);
}
$('freePanel').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'panelClose') { $('freePanel').hidden = true; return; }
  if (b.classList.contains('sw') || b.id === 'shuffle') {
    S.paper = b.id === 'shuffle' ? shufflePaper() : PAPERS[+b.dataset.i];
    R.setPrint(S.paper === PAPERS[0] ? null : S.paper); draw(); return;
  }
  try {
    if (b.id === 'exPdf') { b.disabled = true; b.textContent = 'Making the PDF\u2026'; const pdf = await makePdf(currentData()); await saveFile(fileName('pdf'), new Blob([pdf])); panel('export'); }
    else if (b.id === 'exJson') await saveFile(fileName('json'), JSON.stringify(currentData(), null, 1));
    else if (b.id === 'exCopy') { await navigator.clipboard.writeText(levelText(currentData())); toast('Level code copied.'); }
    else if (b.id === 'imFile') $('importFile').click();
    else if (b.id === 'imPaste') addLevel(readLevelText($('imText').value));
  } catch (err) { toast(err?.message?.length < 90 ? err.message : 'That didn\u2019t work.', true); if (b.id === 'exPdf') panel('export'); }
});
$('importFile').addEventListener('change', async () => {
  const f = $('importFile').files[0]; $('importFile').value = ''; if (!f) return;
  try { addLevel(await readLevelFile(f)); } catch (err) { toast(err?.message?.length < 90 ? err.message : 'That file isn\u2019t a Fold to fit level.', true); }
});
$('paperBtn').onclick = () => panel('paper');
$('exportBtn').onclick = () => panel('export');
$('importBtn').onclick = () => panel('import');
$('reset').onclick = () => !S.anim && loadLevel(S.lvl?.free ? 'free' : S.li);
// The hint card floats over the board, so showing or hiding it never resizes anything.
// The loupe only needs to know where the card ends, to stay clear of it.
function hintEdge() { const h = $('hint'); R.top = h.hidden ? 0 : h.offsetTop + h.offsetHeight; }
function setHint(on) { $('hint').hidden = !on; hintEdge(); draw(); }
$('hintBtn').onclick = () => setHint($('hint').hidden);
$('hintClose').onclick = () => setHint(false);
$('tFold').onclick = () => setTool('fold');
$('tMove').onclick = () => setTool('move');
$('rL').onclick = () => turn(1);
$('rR').onclick = () => turn(-1);
const nextStep45 = () => setStep(S.step === 45 ? 15 : S.step === 15 ? 90 : 45);
$('step').onclick = () => pickStep(!$('stepPick').classList.contains('open'));
$('stepPick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setStep(+b.dataset.s); pickStep(false); $('step').focus({ preventScroll: true }); } });
addEventListener('pointerdown', e => { if ($('stepPick').classList.contains('open') && !e.target.closest('.stepwrap')) pickStep(false); }, true);
$('fH').onclick = () => flip('h');
$('undo').onclick = undo;
$('cOk').onclick = () => S.confirm && startFold(S.confirm.pf, S.confirm.pf.step);
$('cNo').onclick = () => { clearPick(); draw(); };
$('winNext').onclick = () => S.li + 1 < LEVELS.length ? loadLevel(S.li + 1) : (renderLevels(), show('menu'));
$('winAgain').onclick = () => loadLevel(S.li);
$('winStay').onclick = () => { $('win').hidden = true; };
// The tool panel: the board keeps clear of whichever edge it is latched to.
const dock = initDock($('stage'), $('dock'), {
  onLayout: ins => { R.fit(null, ins); hintEdge(); pickStep(false); draw(); },
  onLatch: m => { if (m) { sfx.snap(); buzz(12); } else toast('Drag the dots to move the tools to another edge.'); }
});
$('dockReset').onclick = () => { dock.reset(); settings.close(); };
// Settings: font and text size change layout, so refit the board and redraw.
const settings = initSettings($('settings'), {
  onChange: () => { if (S.screen === 'play') { R.resize(); dock.layout(); } },
  onSound: () => { unlock(); sfx.pick(); }
});
const openSettings = () => { unlock(); settings.open(); };
$('setBtn').onclick = openSettings; $('setBtn2').onclick = openSettings;
$('setDone').onclick = () => settings.close();
$('setClose').onclick = () => settings.close();
// About and credits swap in for the settings inside the same card
const aboutView = on => { $('about').hidden = !on; $('setMain').hidden = on; $('setTitle').textContent = on ? 'About' : 'Settings'; (on ? $('aboutBack') : $('aboutBtn')).focus({ preventScroll: true }); $('about').scrollTop = 0; };
$('aboutBtn').onclick = () => aboutView(true);
$('aboutBack').onclick = () => aboutView(false);
{ const close = settings.close; settings.close = () => { close(); $('about').hidden = true; $('setMain').hidden = false; $('setTitle').textContent = 'Settings'; }; }
$('settings').addEventListener('click', e => { if (e.target.id === 'settings') settings.close(); });

addEventListener('keydown', e => {
  if (!$('settings').hidden) { if (e.key === 'Escape') { if (!$('about').hidden) aboutView(false); else settings.close(); } return; }
  if (S.screen !== 'play') return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { pickStep(false); $('freePanel').hidden = true; if (S.gest) S.gest = null; clearPick(); $('win').hidden = true; draw(); return; }
  if (S.anim || S.gest) return;
  if (k === 'enter' && S.confirm) startFold(S.confirm.pf, S.confirm.pf.step);
  else if (k === 'f') setTool('fold'); else if (k === 'm') setTool('move');
  else if (k === 'q') turn(1); else if (k === 'e') turn(-1); else if (k === 's') nextStep45();
  else if (k === 'h') flip('h'); else if (k === 'v') flip('v');
  else if (k === 'z') undo(); else if (k === 'r') loadLevel(S.lvl?.free ? 'free' : S.li);
  else if (k.startsWith('arrow')) { const s = 60; R.pan(k === 'arrowleft' ? s : k === 'arrowright' ? -s : 0, k === 'arrowup' ? s : k === 'arrowdown' ? -s : 0); draw(); }
  else if (k === '+' || k === '=') { R.zoomAt(R.W / 2, R.H / 2, 1.25); draw(); }
  else if (k === '-' || k === '_') { R.zoomAt(R.W / 2, R.H / 2, 0.8); draw(); }
  else if (k === '0') { R.resetCam(); draw(); }
  else return;
  e.preventDefault();
});
new ResizeObserver(() => { if (S.screen === 'play') { R.resize(); dock.layout(); } }).observe($('stage'));

// ---------------- start; keep the game through page updates ----------------
window.foldDebug = () => ({ S, R, nextStep, turnDue, targetsFrom });
function start(d) {
  try { S.li = +(localStorage.getItem('fold-level') || 0) || 0; } catch (e) { S.li = 0; }
  renderLevels(); setStep(45);
  if (d && d.screen === 'play' && d.free) { show('play'); loadLevel('free'); }
  else if (d && d.screen === 'play' && Number.isInteger(d.li) && d.li >= 0) { show('play'); loadLevel(d.li, d.st ? { st: d.st, used: d.used } : null); }
  else show('menu');
}
window.claude?.hot?.snapshot?.(() => ({ screen: S.screen, li: S.li, st: S.st, used: S.used, free: !!S.lvl?.free }));
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
