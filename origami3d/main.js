// Shape Up: оригами. Один стол на всё: уровни (фигуры Андрея и оригами) и «Свободно». Лист складывается руками, рецепт
// модели — подсказка и цель: уровень пройден, когда силуэт листа совпал с силуэтом модели (как лист в дырке у Андрея).
import { makeTable, UVK } from './table.js';
import { sheet, step, fold, foldError, keyPoints, ap, check, ownersIn, shapeMatch, onPath, turn, SYM, unturn } from './paper.js';
import { MODELS, LEVELS, par, sayTurned } from './models.js';
import { PAPERS, GROUPS, paperById, patternIn, cover } from './papers.js';
import { sfx } from './audio.js';

const $ = s => document.querySelector(s);
const table = makeTable($('#table'));
const hash = new URLSearchParams(location.hash.slice(1));
const LIFT = Math.PI * 0.88, TOP = [0, -1.5, 4.9], WIN = 0.92;
// «Свободно» — квадрат ромбом: шаги этих моделей узнаются жестом, подсказка ведёт по выбранной
const FREE = ['crane', 'dog', 'cat', 'cup', 'plane', 'tulip', 'zmey'];
const store = {   // хранилище бывает закрыто или испорчено: тогда всё живёт до перезагрузки
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const stars = store.get('origami.stars', {}), shelf = [].concat(store.get('origami.shelf', [])).filter(x => /^data:image\//.test(x?.img));
let mode = 'menu', level = 0, paper = paperById(store.get('origami.paper', 'red')), toastT = 0, shown = '', freeDesk = null;

const desk = { id: null, st: null, hist: [], n: 0, anim: null, drag: null, preview: null, msg: '', hint: false, help: false, target: null, armed: false, done: false, g: SYM[0] };
const busy = () => desk.anim || desk.drag;
const model = () => MODELS[desk.id];   // undefined — «Свободно»
const colors = () => ({ front: paper.solid, back: paper.color, tile: paper.tile?.(), axis: !!model()?.paper });
const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many);

// ---------- рецепт: где лист сейчас ----------
const paths = {};
const pathOf = id => (paths[id] ||= MODELS[id].steps.reduce((a, s) => [...a, step(a.at(-1), s)], [sheet(MODELS[id].paper)]));
// Рецепт узнаётся в любую сторону (paper.onPath): лист повёрнут или отражён — шаг поворачивается вместе с ним.
const track = (id, st = desk.st) => onPath(pathOf(id), st);   // { i, g, gs } или null — лист ушёл от рецепта
const posOn = (id, st = desk.st) => track(id, st)?.i ?? null;   // сколько шагов рецепта сделано
const nextOf = id => { const t = track(id); return t && (turn(MODELS[id].steps[t.i], t.g, t.gs) ?? null); };
// Следующие шаги рецептов: на уровне — его модели, в «Свободно» — всех моделей ромба. Простой сгиб и так выходит рукой,
// а составной (расплющить, лепесток), выворот, гору и расправленные крылья жест по стрелке шага делает за руку.
const nexts = () => (desk.id ? [desk.id] : FREE).map(nextOf).filter(s => s?.from);
const special = s => s.parts || s.place || s.mountain || s.open;
function hintAt() {   // подсказка: на уровне — по его модели, когда включена; в «Свободно» — по выбранной модели
  const id = desk.id ? desk.hint && desk.id : desk.target;
  return id ? { id, i: posOn(id), s: nextOf(id) } : null;
}
// Насколько фигурка повёрнута на столе против рецепта: финал разворачивает её к нам, как задумано в модели.
function spin(id, st) {
  const k = unturn(track(id, st)?.g ?? SYM[0]);
  return k[0] * k[3] - k[1] * k[2] > 0 ? Math.atan2(k[2], k[0]) : Math.atan2(-k[2], -k[0]);
}
// Дырка под листом, как у Андрея: силуэт цели на столе. Лежит там, куда ведёт рецепт в ту сторону, в которую пошёл
// лист; ушёл от рецепта — остаётся, где была.
let holeKey = '';
function hole() {
  if (desk.id) { const t = track(desk.id); if (t) desk.g = t.g; }
  const key = desk.id ? desk.id + SYM.indexOf(desk.g) : '';
  if (key !== holeKey) {
    holeKey = key;
    const back = unturn(desk.g);
    table.hole(desk.id ? pathOf(desk.id).at(-1).facets.map(f => f.poly.map(p => ap(back, ap(f.m, p)))) : null);
  }
  const fig = !!model()?.hole;   // фигура Андрея остаётся лежать в дырке, оригами встаёт над столом — дырка под ним не нужна
  table.holeShow(!desk.done || fig, !desk.done || fig);
}
// готовая фигурка в позе: лист на рецепте и остались только позы (расправить крылья) — они делаются сами
function posed(st, id) {
  const i = posOn(id, st), rest = i == null ? [] : MODELS[id].steps.slice(i);
  return rest.length && rest.every(s => s.open) ? rest.reduce(step, st) : st;
}

// ---------- стол ----------
function say() {
  const m = model(), h = hintAt(), M = h && MODELS[h.id], tk = h?.s && unturn(track(h.id).g);   // tk — как повёрнут лист против рецепта
  $('#lvNum').textContent = m ? `Уровень ${level + 1} из ${LEVELS.length}` : 'Свободно';
  $('#lvName').textContent = m ? m.name : 'Своя модель';
  $('#stepNum').textContent = h?.s ? `Шаг ${h.i + 1} из ${M.steps.length}` : '';
  $('#stepText').textContent = desk.done && m ? 'Готово!' : h ? (h.i == null ? 'Ушёл от рецепта — «Назад» вернёт' : h.s ? sayTurned(h.s.say ?? '', tk) : `${M.name} готов`)
    : m ? (m.hole ? 'Сложи лист в форму дырки' : 'Сложи, как на картинке') : 'Тяни уголок туда, куда его положить';
  $('#tip').textContent = h ? '' : m ? (desk.n ? '' : m.tip || 'Не знаешь как — включи подсказку') : 'Пустой стол — покрутить, колесо — ближе';
  const k = m ? par(m) : 0;
  $('#tokens').innerHTML = Array.from({ length: m ? Math.max(k, desk.n) : 0 }, (_, i) => `<i class="${i >= k ? 'over' : i < desk.n ? 'on' : ''}"></i>`).join('');
  $('#tokens').title = m ? `Норма — ${k} ${plural(k, 'сгиб', 'сгиба', 'сгибов')}` : '';
  if (desk.msg && desk.msg !== shown) toast(desk.msg);
  shown = desk.msg;
}
function markHint() {
  const b = $('[data-act="hint"]'), on = desk.id ? desk.hint : !!desk.target, goal = desk.id ?? desk.target;
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  b.lastChild.textContent = desk.id ? 'Подсказка' : `Подсказка: ${MODELS[desk.target]?.name ?? 'нет'}`;
  $('#goal').hidden = !goal;
  if (goal) drawFigure($('#goalCv'), goal);
}
function redraw() {
  table.pose(desk.st, desk.st, 1);
  const s = desk.anim || desk.drag || desk.done ? null : hintAt()?.s;
  table.hint(desk.st, s); table.ghost(desk.st, s ? ghostOf(desk.st, s) : null);
  const pts = desk.anim || desk.done ? [] : keyPoints(desk.st);
  table.dots(desk.st, pts);
  hole(); say();
  if (s?.flip) setTimeout(() => { if (!busy() && hintAt()?.s === s) doStep(s); }, 350);   // переворот по подсказке — сам
}
// Какой угол куда: грани после шага, которые стоят не там, где та же бумага до шага, — где они лежат сейчас и где лягут.
function ghostOf(st, s) {
  const next = s.from && step(st, s);
  if (!next) return null;
  const own = ownersIn(st, next), from = [], to = [];
  next.facets.forEach((f, i) => {
    const g = own[i], n = f.poly.length, c = f.poly.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
    if (!g) return;
    const a = ap(f.m, c), b = ap(g.m, c);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) return;
    to.push(f.poly.map(p => ap(f.m, p))); from.push(f.poly.map(p => ap(g.m, p)));
  });
  return to.length ? { from, to, at: s.to } : null;
}
function start(id) {   // id — модель уровня, null — «Свободно»
  const st = sheet(MODELS[id]?.paper);
  Object.assign(desk, { id, st, hist: [], n: 0, anim: null, drag: null, preview: null, msg: '', hint: false, help: false, armed: false, done: false, g: SYM[0] });
  showDesk();
}
function showDesk() {
  table.model(desk.st, colors(), desk.st);
  table.resetView(TOP);
  markHint(); redraw();
}
// Лист в покое: принятый сгиб засчитан, даже если бумага ещё не легла, недотянутый — отменён.
function settle() {
  const a = desk.anim; desk.anim = null;
  if (a?.t1 === 1) a.done();
  dropDrag();
}
// шаг prev → next: рука ведёт лист от доли t0 до t1 (у составного шага сгибов несколько, все разом)
function animate(prev, next, t0, t1, dur, done) {
  desk.anim = { prev, next, t0, t1, t: 0, dur, done }; desk.armed = false;
  if (t1 === 1 || t0 === 1) sfx.fold();   // сгиб и откат шуршат, возврат недотянутого — нет (там звук промаха)
  table.hint(null); table.ghost(null); table.dots(null);
}
function tickDesk(dt) {
  const a = desk.anim, d = desk.drag;
  if (d?.goal) {                                  // бумага догоняет руку плавно, а не прыгает за мышью
    d.shown += (d.goal.t - d.shown) * (1 - Math.exp(-dt * 20));
    table.pose(desk.st, d.goal.next, d.shown);
  }
  if (!a) return;
  a.t += dt;
  const e = Math.min(1, a.t / a.dur), k = a.t0 ? 1 - (1 - e) ** 3 : e * e * (3 - 2 * e);   // с места — плавный разгон
  table.pose(a.prev, a.next, a.t0 + (a.t1 - a.t0) * k);
  if (e >= 1) { desk.anim = null; if (a.t1 === 1) sfx.crease(); a.done(); }
}
// Сгиб принят: лист едет из положения под рукой (t0) до конца, потом — не сложилась ли цель.
function commit(next, t0, dur, folded = true) {
  desk.hist.push([desk.st, desk.n]); if (folded) desk.n++;
  desk.msg = ''; table.model(next, colors());
  animate(desk.st, next, t0, 1, dur, () => {
    desk.st = next;
    if (model() && desk.n && shapeMatch(next, pathOf(desk.id).at(-1)) >= WIN) finishLevel(); else redraw();
  });
}
const doStep = (s, t0 = 0) => { const next = step(desk.st, s); if (next) commit(next, t0, Math.max(0.3, (s.parts || s.place ? 1.1 : 0.6) * (1 - t0)), !s.flip && !s.open); };
const doFlip = () => { if (!busy() && !desk.done) doStep({ flip: true }); };
function undo() {
  if (desk.anim?.t1 === 0) settle();   // ещё катится прошлый откат: Z подряд не теряются
  if (busy() || desk.done || !desk.hist.length) return;
  const was = desk.st; [desk.st, desk.n] = desk.hist.pop();
  desk.msg = ''; say(); animate(desk.st, was, 1, 0, 0.3, redraw);
}
function toggleHint() {
  if (busy() || desk.done) return;
  if (desk.id) { desk.hint = !desk.hint; desk.help ||= desk.hint; }
  else { const list = [null, ...FREE]; desk.target = list[(list.indexOf(desk.target) + 1) % list.length]; }
  markHint(); redraw();
}

// Магниты. Взятая точка липнет к углам и серединам рёбер, а при промахе у самой кромки — на кромку. Цель липнет
// слабее, чтобы не красть точное место: к углам, к отражениям взятой точки в готовых складках (по старой складке
// бумага сгибается сама, так прошлый угол отгибают назад), к точке края, где линия сгиба проходит через угол (так
// руками кладут край к линии), и чуть-чуть к серединам рёбер и к краям — эти только если рядом нет точного места.
// Радиусы — в пикселях экрана: приблизил стол — магниты на листе меньше, можно класть точнее. Alt — без магнитов.
const edgesOf = st => st.facets.flatMap(f => { const q = f.poly.map(x => ap(f.m, x)); return q.map((a, i) => [a, q[(i + 1) % q.length]]); });
const PX = { grab: 22, grabEdge: 12, corner: 10, exact: 14, mid: 7, edge: 6, tidy: 10 };
function perPx(p) {   // единиц листа на пиксель экрана у точки p
  const s0 = table.toScreen(p), s1 = table.toScreen([p[0] + 0.05, p[1]]), s2 = table.toScreen([p[0], p[1] + 0.05]);
  return 0.1 / (Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) + Math.hypot(s2[0] - s0[0], s2[1] - s0[1]) || 1);
}
function snap(p, from, raw, edge) {
  if (!p || raw) return p;
  const u = perPx(p);
  const segs = edgesOf(desk.st), vs = new Map(), ms = new Map(), at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (const [a, b] of segs) { vs.set(a.map(v => v.toFixed(5)).join(), a); const m = at(a, b, 0.5); ms.set(m.map(v => v.toFixed(5)).join(), m); }
  const A = [], B = [];   // A — углы и точные места, B — только если рядом нет A: середины рёбер, кромка
  for (const q of vs.values()) A.push([q, (from ? PX.corner : PX.grab) * u]);
  for (const q of ms.values()) (from ? B : A).push([q, (from ? PX.mid : PX.grab) * u]);
  if (from) for (const { n, c } of desk.st.folds) { const k = 2 * (from[0] * n[0] + from[1] * n[1] - c); A.push([[from[0] - k * n[0], from[1] - k * n[1]], PX.exact * u]); }
  const near = PX.exact * u;
  for (const [a, b] of segs) {
    const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1], t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2;
    if (!(L2 > 1e-12) || t < -0.05 || t > 1.05 || Math.hypot(...at(a, b, t).map((v, i) => v - p[i])) > near) continue;
    if (from || edge) B.push([at(a, b, Math.max(0, Math.min(1, t))), (from ? PX.edge : PX.grabEdge) * u]);   // хват — на кромку, только если промахнулся мимо бумаги
    if (from) for (const P of vs.values()) {                 // край к линии: сгиб через угол P кладёт from на этот край
      const w = [a[0] - P[0], a[1] - P[1]], r2 = (from[0] - P[0]) ** 2 + (from[1] - P[1]) ** 2, Bq = w[0] * d[0] + w[1] * d[1], D = Bq * Bq - L2 * (w[0] * w[0] + w[1] * w[1] - r2);
      if (r2 > 1e-10 && D >= 0) for (const s of [(-Bq - Math.sqrt(D)) / L2, (-Bq + Math.sqrt(D)) / L2]) if (s > -1e-9 && s < 1 + 1e-9) A.push([at(a, b, s), PX.exact * u]);
    }
  }
  const pick = list => { let best = null, e = 1; for (const [q, r] of list) { const k = Math.hypot(q[0] - p[0], q[1] - p[1]) / r; if (k < e) { e = k; best = q; } } return best; };
  return pick(A) || pick(B) || p;
}
// Линия, на миллиметр не дошедшая до углов, рвёт бумагу, а настоящий лист такой промах прощает.
// Поэтому негодный сгиб пробуем по ближайшим линиям через два угла. Годный не трогаем: рука кладёт, куда хотела.
const spoiled = st => !st || check(st).length;
function tidy(from, to, opts) {
  const V = [...new Map(edgesOf(desk.st).map(([a]) => [a.map(v => v.toFixed(5)).join(), a])).values()], r = PX.tidy * perPx(to), near = [];
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const a = V[i], d = [V[j][0] - a[0], V[j][1] - a[1]], L = Math.hypot(d[0], d[1]); if (L < 0.1) continue;
    const n = [-d[1] / L, d[0] / L], k = 2 * ((from[0] - a[0]) * n[0] + (from[1] - a[1]) * n[1]), q = [from[0] - k * n[0], from[1] - k * n[1]], e = Math.hypot(q[0] - to[0], q[1] - to[1]);
    if (Math.abs(k) > 0.05 && e < r) near.push([e, q]);
  }
  for (const [, q] of near.sort((a, b) => a[0] - b[0]).slice(0, 5)) { const st = fold(desk.st, from, q, opts); if (!spoiled(st)) return { to: q, st }; }
  return null;
}
// насколько жест продвинулся вдоль стрелки шага: 0 — у начала, 1 — дотянул
function progress(d, s) {
  const v = [s.to[0] - s.from[0], s.to[1] - s.from[1]], w = [d.to[0] - s.from[0], d.to[1] - s.from[1]];
  return Math.max(0, Math.min(1, (v[0] * w[0] + v[1] * w[1]) / (v[0] * v[0] + v[1] * v[1])));
}

const tc = $('#table');
// Где рука взяла лист: точка в раскладке (у плоского листа это координаты стола). Берётся по 3D-сетке, поэтому
// поднятый флап хватается там, где его видно, а не по столу под ним; дальше рука идёт по плоскости взятой бумаги.
function grabAt(ev) {
  const h = table.pick(ev), w = table.toWorld(ev), f = h && ownersIn(desk.st, h.fin)[h.fi];
  return f ? { h, f, p: ap(f.m, h.s), w, z: table.z } : w && { p: w, w, z: table.z };
}
const handAt = (ev, g) => {
  if (!g.h) return table.toWorld(ev, g.z);   // высота — какой была при хвате: лист приподнят, рука не должна ехать с ним
  const s = table.onPlane(ev, g.h);
  return s && ap(g.f.m, s);
};
// Кольцо подсказки на экране: нажал в RING пикселях от него — рука берёт ровно точку шага, какой бы слой ни был
// под пальцем, и вид не крутится.
const RING = 36;
const atRing = (ev, s = hintAt()?.s) => s?.from && Math.hypot(...table.toScreen(s.from).map((v, i) => v - [ev.clientX, ev.clientY][i])) < RING ? s : null;
// над бумагой (или у её угла, у начала шага рецепта) левая кнопка складывает, над пустым столом — крутит вид
function overPaper(ev) {
  if (!desk.st || desk.done) return false;
  if (atRing(ev) || table.pick(ev)) return true;
  const w = table.toWorld(ev);
  if (!w) return false;
  if (nexts().some(s => Math.hypot(w[0] - s.from[0], w[1] - s.from[1]) < 0.3)) return true;
  return keyPoints(desk.st).some(k => Math.hypot(k[0] - w[0], k[1] - w[1]) < 0.09) || snap(w, null, false, true) !== w;   // у кромки — тоже бумага
}
// решаем при нажатии, до OrbitControls (он слушает сам холст): на тачскрине наведения не бывает
$('#stage').addEventListener('pointerdown', ev => { if (ev.target === tc && ev.isPrimary) table.leftRotates(!overPaper(ev)); }, true);
// второй палец или прерванный жест: сгиб отменяется, лист лежит как лежал
function dropDrag() { if (desk.drag) { desk.drag = desk.preview = null; table.marker(null); table.model(desk.st, colors()); redraw(); } }
tc.addEventListener('pointercancel', dropDrag);
tc.addEventListener('pointerdown', ev => {
  if (!ev.isPrimary) return dropDrag();
  if (ev.button !== 0 || desk.anim || !desk.st || desk.done) return;
  if (desk.armed) {   // сгиб двумя нажатиями: кольцо подсказки уже нажато, теперь — куда класть угол
    const w = table.toWorld(ev), s = hintAt()?.s;
    desk.armed = false;
    if (w && s?.to && Math.hypot(w[0] - s.to[0], w[1] - s.to[1]) < 0.25) return doStep(s);
    sfx.tap();
  }
  if (table.controls.mouseButtons.LEFT != null) return;   // крутим вид
  // у кольца подсказки — шаг рецепта целиком, любой, не только особый: бумага идёт за рукой ровно по нему
  const ring = atRing(ev), g = ring ? { p: ring.from, w: ring.from, z: table.z } : grabAt(ev);
  if (!g) return;
  const p = ring ? ring.from : snap(g.p, null, ev.altKey, !g.h);
  desk.drag = { from: p, to: null, grab: g, ring, recs: ring ? [ring] : nexts().filter(s => special(s) && Math.hypot(p[0] - s.from[0], p[1] - s.from[1]) < 0.3), shown: 0, x0: ev.clientX, y0: ev.clientY };
  desk.msg = ''; say();
  tc.setPointerCapture(ev.pointerId); sfx.grab();
  table.hint(null); table.ghost(null); table.marker(p); table.dots(null);
});
const WHY = {
  thick: n => `Слишком толсто: на сгибе ${n} ${plural(n, 'слой', 'слоя', 'слоёв')}, бумага не согнётся`, tear: () => 'Так бумага порвётся',
  pierce: () => 'Складка проткнёт слой бумаги', cross: () => 'Складки пройдут сквозь слои',
  none: () => 'Линия сгиба мимо бумаги или сдвигает весь лист',
};
tc.addEventListener('pointermove', ev => {
  const d = desk.drag;
  if (!d || !ev.isPrimary) return;
  d.to = snap(handAt(ev, d.grab), d.from, ev.altKey);
  if (!d.to) return;
  const v = [d.to[0] - d.from[0], d.to[1] - d.from[1]], far = Math.hypot(...v) > 0.05;
  const rec = far && d.recs.find(s => { const w = [s.to[0] - s.from[0], s.to[1] - s.from[1]]; return (v[0] * w[0] + v[1] * w[1]) / Math.hypot(...v) / Math.hypot(...w) > (d.ring ? 0.5 : 0.8); });
  if (rec) {   // тянет по стрелке шага рецепта: бумага идёт за рукой по этому шагу
    if (d.rec !== rec) { d.rec = rec; d.next = step(desk.st, rec); table.model(d.next, colors()); }
    d.t = progress(d, rec) * 0.92; d.goal = { next: d.next, t: d.t };
    table.marker(null); table.hint(desk.st, null);
    if (desk.msg) { desk.msg = ''; say(); }
    return;
  }
  d.rec = null;
  // рука берёт верхний слой, пришитая к нему бумага едет следом; верхний один не согнуть — всё, что под рукой
  let o = { layers: 1 }, pv = fold(desk.st, d.from, d.to, o);
  if (spoiled(pv)) { const all = fold(desk.st, d.from, d.to); if (!spoiled(all)) { o = {}; pv = all; } }
  const fix = !ev.altKey && spoiled(pv) && tidy(d.from, d.to, o); if (fix) { d.to = fix.to; pv = fix.st; }
  d.opts = o;
  table.marker(d.to);
  // невозможный сгиб: красная линия сгиба, причина словами — если так и отпустит (по пути рука проходит и такие места)
  const bad = pv ? check(pv) : far ? [{ k: 'none' }] : [], ok = pv && !bad.length ? pv : null;
  d.why = bad.length ? `<span class="bad">${WHY[bad[0].k]?.(bad[0].n) ?? 'Так не сложить'}</span>` : '';
  table.hint(desk.st, bad.length && far ? { from: d.from, to: d.to, bad: true } : null);
  desk.preview = ok;
  table.model(ok || desk.st, colors());
  if (ok) d.goal = { next: ok, t: LIFT / Math.PI };
  else { d.goal = null; d.shown = 0; table.pose(desk.st, desk.st, 1); }   // такой сгиб невозможен — лист лежит
});
tc.addEventListener('pointerup', ev => {
  if (!ev.isPrimary) return;
  const d = desk.drag, pv = desk.preview, ring = hintAt()?.s;
  desk.drag = null; desk.preview = null; table.marker(null);
  if (!d) return;
  // нажал кольцо подсказки и отпустил — ждём второе нажатие, туда, куда класть угол
  if (ring?.from && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6 && Math.hypot(d.from[0] - ring.from[0], d.from[1] - ring.from[1]) < 0.3) {
    desk.armed = true; desk.msg = 'Теперь нажми туда, куда положить угол'; sfx.grab(); return redraw();
  }
  if (d.rec) {
    if (d.t > 0.55 || foldError(d, d.rec) < 1) return doStep(d.rec, d.shown);
    sfx.miss(); desk.msg = '<span class="bad">Тяни дальше, до конца стрелки</span>';
    return animate(desk.st, d.next, d.shown, 0, 0.3, redraw);
  }
  if (!d.to || !pv) { if (d.why) { desk.msg = d.why; sfx.miss(); } return redraw(); }
  const s = nexts().find(s => !s.open && foldError(d, s) < 1);   // сложил почти как в рецепте — ложится точно по рецепту
  if (s) return doStep(s, d.shown);
  commit(pv, d.shown, 0.3);
});
addEventListener('keydown', ev => {
  if (ev.target.tagName === 'SELECT') return;
  const k = ev.key.toLowerCase();
  if (mode === 'shelf' && k === 'escape') return go('menu');
  if (mode !== 'play' && mode !== 'free') return;
  if (k === 'escape') go('menu');
  else if (k === 'z' || k === 'я') undo();
  else if (k === 'f' || k === 'а') doFlip();
  else if (k === 'h' || k === 'р') toggleHint();
  else if (k === 'enter' && !$('#intro').hidden) act.start();
});

// ---------- уровни: цель в окошке, бумага на выбор, финал и полка ----------
// Готовая модель в 2D: белая сторона и выбранная бумага, узор идёт по граням. Повёрнута, как в финале (самолёт — боком).
// У фигур Андрея вместо модели — дырка в пенке, в которую лист должен лечь.
function drawFigure(cv, id, pp = paper, pad = 0.08) {
  const st = pathOf(id).at(-1), g = cv.getContext('2d'), W = cv.width, H = cv.height, md = MODELS[id];
  const c = Math.cos(md.rot), s = Math.sin(md.rot), R = [c, -s, s, c];   // поворот как в ap: [x·c − y·s, x·s + y·c]
  const pts = st.facets.flatMap(f => f.poly.map(p => rot(R, ap(f.m, p)))), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(W, H) * (1 - 2 * pad) / Math.max(x1 - x0, y1 - y0, md.hole ? size(pathOf(id)[0]) / 2 : 0), ox = W / 2 - (x0 + x1) / 2 * k, oy = H / 2 + (y0 + y1) / 2 * k;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round';
  if (md.hole) { g.fillStyle = '#f3b5a8'; g.fillRect(0, 0, W, H); }
  const ink = md.hole ? '#331541' : patternIn(g, pp, UVK, !!md.paper);
  for (const f of [...st.facets].sort((a, b) => a.layer - b.layer)) {
    const m = mul(R, f.m);
    g.setTransform(k * m[0], -k * m[2], k * m[1], -k * m[3], ox + k * m[4], oy - k * m[5]);
    g.beginPath(); f.poly.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath();
    g.fillStyle = md.hole ? ink : m[0] * m[3] - m[1] * m[2] > 0 ? pp.solid : ink; g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!md.hole) { g.strokeStyle = 'rgba(16,11,39,.35)'; g.lineWidth = Math.max(1, W / 200); g.stroke(); }
  }
  const P = q => { const r = rot(R, q); return [ox + r[0] * k, oy - r[1] * k]; };   // глаза и нос пса и кота
  g.fillStyle = '#1d1d1d';
  for (const e of md.eyes) { g.beginPath(); g.arc(...P(e), k * 0.05, 0, 7); g.fill(); }
  if (md.nose) { g.beginPath(); g.arc(...P(md.nose), k * 0.04, 0, 7); g.fill(); }
}
const size = st => { const q = st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };   // дырка — в размер листа, а не во всё окошко
const rot = (R, p) => [R[0] * p[0] + R[1] * p[1], R[2] * p[0] + R[3] * p[1]];
const mul = (R, m) => [R[0] * m[0] + R[1] * m[2], R[0] * m[1] + R[1] * m[3], R[2] * m[0] + R[3] * m[2], R[2] * m[1] + R[3] * m[3], ...rot(R, [m[4], m[5]])];   // поворот после аффинной грани
function toast(html) {
  const t = $('#toast'); t.innerHTML = html; t.classList.add('show'); t.classList.toggle('bad', html.includes('bad'));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
function startLevel(n, intro = true) {
  level = (n + LEVELS.length) % LEVELS.length;
  $('#win').hidden = true;
  start(LEVELS[level]);
  if (intro && !model().hole) showIntro();   // перед оригами — выбор бумаги; фигуры Андрея складываются сразу
}
// перед складыванием — выбор бумаги: в карточке и в окне цели фигурка сразу в этой бумаге
function showIntro() {
  $('#introName').textContent = model().name;
  $('#groups').replaceChildren(...GROUPS.map((name, i) => {
    const el = document.createElement('button'); el.textContent = name; el.onclick = () => { sfx.tap(); showGroup(i); };
    return el;
  }));
  showGroup(paper.group);
  pickPaper(paper);
  $('#intro').hidden = false;
}
// листы одной группы; обложки рисуются, когда группу открыли (фракталы считаются заметное время)
function showGroup(i) {
  [...$('#groups').children].forEach((el, k) => el.classList.toggle('on', k === i));
  $('#swatches').replaceChildren(...PAPERS.filter(pp => pp.group === i).map(pp => {
    const el = document.createElement('button'); el.title = pp.name; el.setAttribute('aria-label', pp.name); el.dataset.id = pp.id;
    el.style.backgroundImage = `url(${cover(pp).toDataURL()})`; el.classList.toggle('on', pp === paper);
    el.onclick = () => { sfx.tap(); pickPaper(pp); };
    return el;
  }));
}
function pickPaper(pp) {
  paper = pp; store.set('origami.paper', pp.id);
  [...$('#swatches').children].forEach(el => el.classList.toggle('on', el.dataset.id === pp.id));
  $('#paperName').textContent = pp.name; paperSel.value = pp.id;
  drawFigure($('#introCv'), desk.id); markHint();
  table.model(desk.st, colors());
}
function finishLevel() {
  const id = desk.id, m = model(), st = posed(desk.st, id), n = Math.max(1, 3 - (desk.help ? 1 : 0) - (desk.n > par(m) ? 1 : 0));
  desk.done = true;
  if ((stars[id] || 0) < n) { stars[id] = n; store.set('origami.stars', stars); }
  redraw();
  const win = () => { if (mode === 'play' && desk.st === st) { showWin(n); confetti(); sfx.win(); } };   // успели уйти или начать заново — молчим
  if (m.hole) return setTimeout(win, 450);   // лист лёг в дырку
  const show = () => {
    table.showcase(st, m.rot - spin(id, st), true);   // фигурка встаёт крутиться в точной позе
    setTimeout(() => { if (mode === 'play' && desk.st === st) { putOnShelf(id, m.name); win(); } }, 2200);
  };
  if (st === desk.st) return show();
  table.model(st, colors());   // на рецепте: крылья расправляются сами
  animate(desk.st, st, 0, 1, 0.9, () => { desk.st = st; show(); });
}
function putOnShelf(id, name) {
  shelf.unshift({ id, name, paper: paper.id, img: table.snap(), t: Date.now() });
  for (let k = shelf.length; k > 0 && !store.set('origami.shelf', shelf.slice(0, k)); k--);   // не влезает — без самых старых
}
function showWin(n) {
  const m = model(), k = par(m);
  $('#winTitle').textContent = m.hole ? 'Влезло!' : `${m.name} готов!`;
  $('#winText').textContent = `${desk.n} ${plural(desk.n, 'сгиб', 'сгиба', 'сгибов')} при норме ${k} · ${desk.help ? 'с подсказкой' : 'без подсказки'}`;
  $('[data-act="next"]').textContent = level + 1 < LEVELS.length ? 'Дальше' : 'На полку';
  [...$('#winStars').children].forEach((el, i) => { el.className = ''; setTimeout(() => { el.className = i < n ? 'on' : ''; if (i < n) sfx.star(i); }, 450 + i * 260); });
  $('#win').hidden = false;
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('#fx'), g = cv.getContext('2d'), r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
  cv.width = r.width * dpr; cv.height = r.height * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = [paper.color, paper.solid, paper.color, '#ffd36b', '#ffddcb', '#86c1a3'];   // конфетти из той же бумаги
  const ps = Array.from({ length: 140 }, (_, i) => ({ x: r.width / 2, y: r.height * 0.45, vx: (Math.random() - 0.5) * 700, vy: -250 - Math.random() * 450, a: Math.random() * 7, va: (Math.random() - 0.5) * 12, c: cols[i % cols.length], s: 5 + Math.random() * 6 }));
  let t0 = performance.now();
  const fr = now => {
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; g.clearRect(0, 0, r.width, r.height);
    let alive = 0;
    for (const p of ps) {
      p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; alive += p.y < r.height + 20;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
    }
    if (alive) requestAnimationFrame(fr); else g.clearRect(0, 0, r.width, r.height);
  };
  requestAnimationFrame(fr);
}
function buildLevels() {
  drawFigure($('#logo'), 'crane', paperById('red'));
  $('#levels').replaceChildren(...LEVELS.map((id, i) => {
    const m = MODELS[id], s = stars[id] || 0, el = document.createElement('button');
    el.className = 'lv' + (s ? ' done' : ''); el.setAttribute('aria-label', `Уровень ${i + 1}, ${m.name}${s ? `, звёзд: ${s}` : ''}`);
    el.innerHTML = `<canvas width="104" height="104"></canvas><small>Уровень ${i + 1}</small><span>${m.name}</span><i>${'★'.repeat(s)}<u>${'★'.repeat(3 - s)}</u></i>`;
    drawFigure(el.querySelector('canvas'), id, paper, 0.12);
    el.onclick = () => go('play', i);
    return el;
  }));
}
// Полка: нажал на поделку — складываешь её ещё раз в той же бумаге. Журавлики считаются до тысячи (сэмбадзуру).
function buildShelf() {
  const cranes = shelf.filter(x => x.id === 'crane').length;
  $('#shelfNote').textContent = shelf.length ? `Сложено: ${shelf.length} · журавликов ${cranes} из 1000` : 'Пока пусто: сложи первую фигурку, и она встанет сюда';
  $('#shelfNote').title = 'Кто сложит тысячу журавликов, тому сбудется желание';
  $('#shelfItems').replaceChildren(...shelf.map(x => {
    const f = document.createElement('figure'), img = new Image(), cap = document.createElement('figcaption'), i = LEVELS.indexOf(x.id);
    img.src = x.img; img.alt = x.name; cap.textContent = x.name;
    f.title = `Бумага «${paperById(x.paper).name}». ${i < 0 ? 'Сложить своё' : 'Сложить ещё раз'} в ней`;
    f.onclick = () => { sfx.tap(); paper = paperById(x.paper); store.set('origami.paper', paper.id); paperSel.value = paper.id; if (i < 0) go('free'); else go('play', i); };
    f.append(img, cap); return f;
  }));
}
// «Свободно» → полка: фигурка встаёт и крутится, снимок уходит на полку, потом лист ложится обратно.
// Сложил известную модель — она и подписана (журавлики идут в счёт тысячи).
function toShelf() {
  if (busy()) return;
  if (!desk.n) { desk.msg = 'Сначала сложи что-нибудь'; return say(); }
  const was = desk.st, known = FREE.find(id => shapeMatch(was, pathOf(id).at(-1)) >= WIN), st = known ? posed(was, known) : was;
  const name = known ? MODELS[known].name : 'Своя модель';
  desk.done = true; redraw();
  if (st !== was) { table.model(st, colors()); table.pose(was, st, 1); }   // после redraw: он кладёт лист как есть
  table.showcase(st, known ? MODELS[known].rot - spin(known, was) : 0, true);
  setTimeout(() => {
    desk.done = false;
    if (mode !== 'free' || desk.st !== was) return;
    putOnShelf(known || 'free', name);
    sfx.win(); desk.msg = `<span class="good">${name} на полке</span>`;
    table.model(was, colors()); table.resetView(TOP); redraw();
  }, 1800);
}
const act = {
  levels: () => go('menu'), restart: () => (mode === 'free' ? start(null) : startLevel(level, false)), again: () => startLevel(level, false), shelf: () => go('shelf'),
  next: () => (level + 1 < LEVELS.length ? startLevel(level + 1) : go('shelf')),
  undo, flip: doFlip, hint: toggleHint, toShelf,
  start: () => { $('#intro').hidden = true; say(); },
  photo: () => { const a = document.createElement('a'); a.href = table.snap(640, 'image/png'); a.download = `${model()?.name ?? 'origami'}.png`; a.click(); },
  sound: () => { sfx.toggle(); markSound(); },
};
const markSound = () => { const b = $('[data-act="sound"]'); b.classList.toggle('off', !sfx.on); b.setAttribute('aria-pressed', String(sfx.on)); };
markSound();
const paperSel = $('#paperSel');   // бумага в «Свободно»: список по группам
paperSel.append(...GROUPS.map((g, i) => { const o = document.createElement('optgroup'); o.label = g; o.append(...PAPERS.filter(pp => pp.group === i).map(pp => new Option(pp.name, pp.id))); return o; }));
paperSel.value = paper.id;
paperSel.onchange = () => { paper = paperById(paperSel.value); store.set('origami.paper', paper.id); table.model(desk.st, colors()); markHint(); paperSel.blur(); };   // blur: клавиши снова идут игре
document.addEventListener('click', ev => { const el = ev.target.closest('[data-act]'); if (!el) return; if (el.dataset.act !== 'sound') sfx.tap(); act[el.dataset.act]?.(); });
for (const el of document.querySelectorAll('[data-go]')) el.onclick = () => { sfx.tap(); go(el.dataset.go); };
new ResizeObserver(() => { table.resize(); if (mode === 'play' || mode === 'free') table.render(performance.now() / 1000); }).observe($('#stage'));   // кадр сразу: после setSize холст пуст до следующего кадра — стол мигал

// ---------- экраны ----------
function go(m, n) {
  settle();
  if (mode === 'free' && m !== 'free') freeDesk = { ...desk, done: false };   // вышел из «Свободно» — лист ждёт
  mode = m;
  $('#menu').hidden = m !== 'menu'; $('#shelf').hidden = m !== 'shelf';
  $('#win').hidden = $('#intro').hidden = true;
  document.body.classList.toggle('free', m === 'free');
  if (m === 'menu') return buildLevels();
  if (m === 'shelf') return buildShelf();
  table.resize();
  if (m === 'play') return startLevel(n ?? Math.max(0, LEVELS.findIndex(id => !stars[id])));
  if (freeDesk) { Object.assign(desk, freeDesk); showDesk(); } else start(null);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tickDesk(dt);
  if (mode === 'play' || mode === 'free') table.render(now / 1000);
  requestAnimationFrame(frame);
}
window.ori = { desk, table, go, doStep, undo, toggleHint, nexts, posOn, pathOf, hintAt, toScreen: table.toScreen };   // для проверок и записи демо
if (hash.has('play')) { const v = hash.get('play'), i = LEVELS.indexOf(v); go('play', i >= 0 ? i : +v || 0); }
else if (hash.has('free')) go('free');
else go('menu');
requestAnimationFrame(frame);
