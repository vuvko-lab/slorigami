import { makeTable, UVK } from './table.js';
import { sheet, step, fold, flip, foldError, keyPoints, ap, check, liftable, ownersIn, squashAt, petalAt } from './paper.js';
import { MODELS, ORDER, BASES, LEVELS } from './models.js';
import { PAPERS, GROUPS, paperById, patternIn, cover } from './papers.js';
import { newBattle, step as tick, folded, interval, LANE, BASE_HP } from './battle.js';
import { judge, complexity } from './judge.js';
import { sfx } from './audio.js';

const $ = s => document.querySelector(s);
const table = makeTable($('#table'));
const field = $('#battle'), g = field.getContext('2d');
const hash = new URLSearchParams(location.hash.slice(1));
const WHITE = '#f4f1ea', FOE = '#4b3b5c', FOE_WHITE = '#d8cfc0';
const LIFT = Math.PI * 0.88, DT = 1 / 60, SAVE = 'origami.army', PALETTE = ['#d9534f', '#e8833a', '#5aa469', '#4f8fc0', '#9b6bc4', '#c9a227'];
const FREE = { name: 'Свободно', color: '#d9534f', colorDown: true, steps: [] };
const TOOLS = { valley: 'сгиб долиной', mountain: 'сгиб горой', inside: 'обратный сгиб внутрь', outside: 'обратный сгиб наружу', squash: 'расплющить', petal: 'лепесток', lift: 'поднять флап' };
// составные сгибы своим жестом: шаг считается по бумаге под рукой (paper.squashAt / petalAt), в журнал идёт { op, from }
const OPS = { squash: squashAt, petal: petalAt };
const HOW = {
  valley: 'Возьми точку бумаги и тяни туда, куда её положить. Мимо бумаги — покрутить стол, колесо — ближе',
  inside: 'Обратный внутрь: возьми кончик флапа, сложенного пополам, и тяни туда, куда он вывернется',
  outside: 'Обратный наружу: кончик флапа, сложенного пополам, обнимет его снаружи',
  lift: 'Поднять: возьми сложенный флап и тяни вверх или вниз',
  squash: 'Расплющить: возьми верхний флап из двух слоёв — стрелка покажет, куда тянуть',
  petal: 'Лепесток: возьми угол верхнего слоя — стрелка покажет, куда тянуть',
};
HOW.mountain = HOW.valley.replace('положить', 'положить снизу');
const NO_OP = {
  squash: 'Тут нечего расплющить: нужен верхний флап из двух слоёв, пришитый по одной складке',
  petal: 'Лепесток не сложить: бери угол верхнего слоя, под которым лежит ещё слой',
};
const DEPTHS = [0, 1, 2, 4];

let mode = 'menu', b = null, acc = 0, last = performance.now(), demo = hash.has('demo');
const desk = { id: null, st: null, i: 0, hist: [], log: [], recs: [], anim: null, drag: null, preview: null, msg: '', base: 'sheet', tool: 'valley', depth: 0, target: null };
const busy = () => desk.anim || desk.drag;
let parked = {};   // бой: начатые модели других карточек — лист ждёт, пока вернёшься

// своя армия: модели из свободного режима, лежат в localStorage
// У составных шагов (расплющивание, лепесток) есть функция sel, в localStorage она теряется: такие шаги своей модели
// берутся обратно из рецептов заготовок по совпадению текста (чинит и старые сохранения).
const BUILT = new Map(ORDER.flatMap(id => MODELS[id].steps.map(s => [JSON.stringify(s), s])));
const replay = steps => steps.reduce((st, s) => st && step(st, s), sheet());
// Хранилище бывает закрыто (игра в чужом iframe) или испорчено: тогда армия живёт до перезагрузки.
const load = () => { try { const v = JSON.parse(localStorage.getItem(SAVE)); return Array.isArray(v) ? v : []; } catch { return []; } };
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(army)); } catch { /* закрыто */ } };
// Запись, которая не складывается заново, в армию не берём: на ней падала вся игра.
const army = load().filter(m => {
  try {
    m.steps = m.steps.map(s => BUILT.get(JSON.stringify(s)) ?? s);
    const st = replay(m.steps);
    if (st) { m.unit = judge(st, m.steps).unit; return true; }   // статы — по нынешним правилам оценки, а не по тем, что были при сохранении
  } catch { /* битая запись */ }
  console.warn('Своя модель не складывается, пропущена:', m?.name); return false;
});
for (const m of army) MODELS[m.id] = m;
const roster = () => [...ORDER, ...army.map(m => m.id)];

const model = () => MODELS[desk.id] || FREE;
const guided = () => !!MODELS[desk.id];
const curStep = () => model().steps[desk.i];
function colors(id) {
  if (mode === 'play' || (mode === 'ws' && !MODELS[id])) return { front: paper.solid, back: paper.color, tile: paper.tile?.() };   // своя модель — в выбранной бумаге
  const m = MODELS[id] || FREE;
  return m.colorDown ? { front: WHITE, back: m.color } : { front: m.color, back: WHITE };
}

// ---------- фигурки для боя: плоская раскладка готовой модели ----------
function sprite(id, foe, S = 40) {
  const m = MODELS[id], st = m.steps.reduce(step, sheet()), c = colors(id);
  const paint = col => (foe ? (col === WHITE ? FOE_WHITE : FOE) : col);
  const cs = Math.cos(m.rot), sn = Math.sin(m.rot), R = p => [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs];
  const polys = [...st.facets].sort((a, b) => a.layer - b.layer).map(f => ({
    pts: f.poly.map(p => R(ap(f.m, p))),
    col: paint(f.m[0] * f.m[3] - f.m[1] * f.m[2] > 0 ? c.front : c.back),
  }));
  const all = polys.flatMap(p => p.pts), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = S * Math.min(1, 1.1 / Math.max(x1 - x0, y1 - y0, 0.4));   // крупные свои фигуры ужимаем
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((x1 - x0) * k) + 4; cv.height = Math.ceil((y1 - y0) * k) + 4;
  const q = cv.getContext('2d'), P = p => [2 + (p[0] - x0) * k, 2 + (y1 - p[1]) * k];
  q.lineJoin = 'round';
  for (const p of polys) {
    q.beginPath(); p.pts.forEach((v, i) => q[i ? 'lineTo' : 'moveTo'](...P(v))); q.closePath();
    q.fillStyle = p.col; q.fill(); q.strokeStyle = 'rgba(0,0,0,.35)'; q.lineWidth = 1; q.stroke();
  }
  q.fillStyle = foe ? '#ff5a3c' : '#1d1d1d';
  for (const e of m.eyes) { q.beginPath(); q.arc(...P(R(e)), k * 0.055, 0, 7); q.fill(); }
  if (m.nose) { q.beginPath(); q.arc(...P(R(m.nose)), k * 0.04, 0, 7); q.fill(); }
  return cv;
}
const sprites = {};
const spriteOf = (id, side) => (sprites[id] ||= { p: sprite(id, false), e: sprite(id, true) })[side];

// ---------- карточки моделей ----------
const cards = $('#cards'), judgeBox = $('#judge');
const plural = n => (n % 10 === 1 && n % 100 !== 11 ? 'сгиб' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'сгиба' : 'сгибов');
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);   // имя модели пишет игрок
const role = u => [u.fly && 'летает', u.range > 1 ? 'бьёт издалека' : 'ближний бой', u.hp >= 200 && 'живучий', u.armor && 'броня', u.thorns && 'колючий'].filter(Boolean).join(', ');
function buildCards() {
  cards.innerHTML = '';
  const ids = mode === 'ws' ? [...roster(), null] : roster();
  ids.forEach((id, n) => {
    const m = MODELS[id] || FREE, el = document.createElement('button'), k = complexity(m.steps);
    el.className = 'card'; el.dataset.id = id ?? ''; if (id) el.title = statLine(m.unit);
    el.innerHTML = `<canvas width="112" height="112"></canvas><b>${esc(m.name)}</b><small>${id ? `${k} ${plural(k)}` : 'своя модель'}</small>${id ? `<em>${role(m.unit)}</em><em class="lv"></em>` : ''}<span class="bar"><span></span></span>${n < 9 ? `<kbd>${n + 1}</kbd>` : ''}${m.custom && mode === 'ws' ? '<i class="del" title="Удалить модель">×</i>' : ''}`;
    const q = el.querySelector('canvas').getContext('2d');
    if (id) { const s = spriteOf(id, 'p'), z = Math.min(100 / s.width, 100 / s.height); q.drawImage(s, 56 - s.width * z / 2, 56 - s.height * z / 2, s.width * z, s.height * z); }
    else { q.fillStyle = FREE.color; q.translate(56, 56); q.rotate(Math.PI / 4); q.fillRect(-36, -36, 72, 72); }
    el.onclick = ev => (ev.target.className === 'del' ? removeModel(id) : pickCard(id));
    cards.append(el);
  });
}
function removeModel(id) {
  if (!confirm(`Удалить «${MODELS[id].name}»?`)) return;
  army.splice(army.findIndex(m => m.id === id), 1); save(); buildCards();   // в MODELS остаётся: может воевать в бою на паузе
  if (desk.id === id) startModel(ORDER[0]); else updateCards();
}
function updateCards() {
  for (const el of cards.children) {
    const id = el.dataset.id || null;
    el.classList.toggle('on', id === desk.id);
    if (!id) continue;
    if (mode !== 'battle') { el.querySelector('.lv').textContent = `раз в ${interval(id, 1).toFixed(1)} с`; continue; }
    const lv = b.lines.p[id] || 0, iv = interval(id, Math.max(1, lv));
    const part = parked[id], every = `раз в ${iv.toFixed(1)} с`;
    el.querySelector('.lv').textContent = `${lv ? `ур. ${lv} · ` : ''}${part ? `начат ${part.i}/${MODELS[id].steps.length}` : every}`;
    el.querySelector('.bar span').style.width = lv ? `${Math.min(100, (b.timers.p[id] / iv) * 100)}%` : '0';
  }
}

// ---------- оценка своей модели ----------
const freeSteps = () => [...BASES[desk.base].steps, ...desk.log];
function statLine(u) {
  return `❤ ${u.hp} · ⚔ ${u.atk} · ↔ ${u.range.toFixed(1)} · 🏃 ${u.speed} · линия раз в ${u.every} с`;
}
function showJudge() {
  if (mode !== 'ws' || guided()) { judgeBox.hidden = true; return; }
  judgeBox.hidden = false;
  if (!desk.log.length && desk.base === 'sheet') { judgeBox.innerHTML = '<p>Сложи что-нибудь — здесь появится оценка: сложность, форма, статы.</p>'; return; }
  const j = judge(desk.st, freeSteps()), s = j.shape;
  judgeBox.innerHTML = `<p><b>Сложность ${j.complexity}</b> · ${s.tips} остр. · вытянутость ${s.elong.toFixed(1)} · слоёв ${s.layers.toFixed(1)}</p>
    <ul>${j.traits.map(t => `<li>${t}</li>`).join('')}</ul><p>${statLine(j.unit)}</p>
    <div class="row"><input id="armyName" maxlength="16" placeholder="Имя" value="${esc(desk.name || '')}"><button id="toArmy">В армию</button><button id="toShelf">На полку</button></div>`;
  $('#armyName').oninput = ev => { desk.name = ev.target.value; };
  $('#toArmy').onclick = () => saveModel(j);
  $('#toShelf').onclick = () => toShelf();
}
function saveModel(j) {
  const n = army.length, steps = freeSteps().map((s, i) => ({
    ...s, say: s.say || (s.flip ? 'Переверни' : s.lift !== undefined ? 'Приподними флап' : s.place ? 'Обратный сгиб внутрь' : s.mountain ? `Сгиб ${i + 1} горой` : `Сгиб ${i + 1}`),
  }));
  if (!replay(steps)) { desk.msg = '<span class="bad">Рецепт не повторился, в армию не взять</span>'; return say(); }
  const m = {
    id: `c${Date.now().toString(36)}`, name: (desk.name || '').trim() || `Своя ${n + 1}`, custom: true,
    color: PALETTE[n % PALETTE.length], colorDown: true, rot: 0, steps, eyes: [], nose: null, unit: j.unit, traits: j.traits,
  };
  army.push(m); MODELS[m.id] = m;
  save(); buildCards(); startModel(m.id);
  Object.assign(desk, { i: steps.length, st: finOf(m.id) });
  table.model(desk.st, colors(m.id), desk.st);
  desk.msg = `<span class="good">${esc(m.name)} в армии: карточка в бою, складывать по её рецепту</span>`;
  redraw(); updateCards(); table.showcase(desk.st, 0);
}

// ---------- стол ----------
function say() {
  if (mode === 'play') return sayPlay();
  const m = model(), s = curStep();
  let t = `<b>${esc(m.name)}</b>`;
  if (guided()) t += desk.i < m.steps.length ? ` · шаг ${desk.i + 1}/${m.steps.length}: ${s.say}` : ' · готово';
  else {
    t += ` · основа: ${BASES[desk.base].name} · ${TOOLS[desk.tool]} · слои: ${desk.depth ? `${desk.depth} сверху` : 'все'}`;
    const T = MODELS[desk.target], i = trackPos();
    if (T) t += i == null ? `<br>Подсказка «${T.name}»: ты ушёл от рецепта — Z вернёт` : i < T.steps.length ? `<br>Подсказка «${T.name}» ${i + 1}/${T.steps.length}: ${T.steps[i].say}${T.steps[i].flip ? '' : ' — тяни от кольца по стрелке'}` : `<br>«${T.name}» сложен`;
  }
  if (desk.msg) t += `<br>${desk.msg}`;
  else if (!guided()) t += `<br>${HOW[desk.tool]}`;
  $('#say').innerHTML = t;
}
// во что сложится лист: у рецепта — готовая модель (одна сетка на все шаги), в свободном режиме — текущий лист
const fins = {};
const finOf = id => (fins[id] ||= MODELS[id].steps.reduce(step, sheet()));
function redraw() {
  if (!guided()) table.model(desk.st, colors(desk.id));
  table.pose(desk.st, desk.st, 1);
  table.hint(desk.st, desk.anim || desk.drag ? null : guided() ? curStep() : hintStep());
  table.ghost(desk.st, desk.anim ? null : ghostOf(desk.st, guided() ? curStep() : hintStep()));
  table.dots(desk.st, guided() || desk.anim ? [] : keyPoints(desk.st));
  say(); showJudge();
  if (!guided() && hintStep()?.flip && !desk.anim) setTimeout(() => { if (!desk.anim && hintStep()?.flip) doFlip(); }, 350);
  if (guided() && auto(curStep()) && !desk.anim) setTimeout(() => { if (!desk.anim && auto(curStep())) accept(curStep(), 0); }, 350);
}
const auto = s => s && (s.flip || s.lift !== undefined);   // шаги без жеста: переворот, приподнятый флап своей модели
// Какой угол куда: грани после шага, которые стоят не там, где та же бумага до шага, — где они лежат сейчас и где лягут.
function ghostOf(st, s) {
  const next = s?.from && !s.flip && !s.open && s.lift === undefined && step(st, s);
  if (!next) return null;
  const own = ownersIn(st, next), from = [], to = [];
  next.facets.forEach((f, i) => {
    const g = own[i], n = f.poly.length, c = f.poly.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
    if (!g) return;
    const a = ap(f.m, c), b = ap(g.m, c);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) return;
    to.push(f.poly.map(p => ap(f.m, p))); from.push(f.poly.map(p => ap(g.m, p)));
  });
  return { from, to, at: s.to };
}
function startModel(id, base = 'sheet') {
  const st = BASES[base].steps.reduce(step, sheet());
  Object.assign(desk, { id, st, i: 0, hist: [], log: [], recs: [], anim: null, drag: null, preview: null, msg: '', base, name: '', miss: 0, help: 0, armed: false });
  showDesk();
}
function showDesk() {
  table.model(guided() ? finOf(desk.id) : desk.st, colors(desk.id), desk.st);
  table.resetView(mode === 'play' ? TOP : undefined);
  document.body.classList.toggle('free', mode === 'ws' && !guided());
  redraw(); updateCards();
}
// Лист в покое: принятый сгиб засчитан, даже если бумага ещё не легла, недотянутый — отменён.
function settle() {
  const a = desk.anim; desk.anim = null;
  if (a?.t1 === 1) a.done();
  dropDrag();
}
// В бою сменить карточку можно посреди модели: сделанные сгибы ждут на ней.
function pickCard(id) {
  if (mode !== 'battle') return startModel(id);
  if (id === desk.id && curStep()) return;
  settle();
  if (desk.i && curStep()) parked[desk.id] = { ...desk, msg: '' };
  if (!parked[id]) return startModel(id);
  Object.assign(desk, parked[id]); delete parked[id]; showDesk();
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
function accept(s, t0) {
  const next = step(desk.st, s);
  if (!next) return;
  desk.hist.push(desk.st);
  animate(desk.st, next, t0, 1, Math.max(0.3, (s.parts || s.place ? 1.1 : 0.6) * (1 - t0)), () => {
    desk.st = next; desk.i++;
    if (desk.i >= model().steps.length) finish(); else redraw();
  });
}
// Подсказка в «Свободно»: цель — заготовка. Пока складываешь по её рецепту, видна стрелка следующего шага, а жест у
// стрелки делает этот шаг точно — так в свободном режиме получаются и расплющивание, и лепесток. Любой другой сгиб —
// уже своя модель: подсказка ждёт, пока вернёшься (Z). recs — какой шаг цели был каждой записью журнала.
const HINTS = [null, 'crane', 'dog', 'cat', 'cup', 'plane'];
function trackPos() {   // сколько шагов цели сделано; null — ушёл от рецепта
  const T = MODELS[desk.target], base = BASES[desk.base].steps;
  if (!T || base.some((s, i) => T.steps[i] !== s)) return null;
  let i = base.length;
  for (const r of desk.recs) { if (r !== i) return null; i++; }
  return i;
}
const hintStep = () => { const i = guided() ? null : trackPos(); return i == null ? null : MODELS[desk.target].steps[i] ?? null; };
function acceptHint(s, t0) {
  const next = step(desk.st, s), i = trackPos();
  if (!next || i == null) return redraw();
  desk.hist.push(desk.st); desk.log.push(s); desk.recs.push(i);
  table.model(next, colors(desk.id));
  animate(desk.st, next, t0, 1, Math.max(0.3, (s.parts || s.place ? 1.1 : 0.6) * (1 - t0)), () => { desk.st = next; redraw(); });
}
function cycleHint() { if (busy()) return; desk.target = HINTS[(HINTS.indexOf(desk.target) + 1) % HINTS.length]; desk.msg = ''; markTools(); redraw(); }
function finish() {
  if (mode === 'play') return finishLevel();
  if (mode === 'battle') {
    folded(b, 'p', desk.id);
    desk.msg = `<span class="good">+${esc(model().name)} в бою, линия ур. ${b.lines.p[desk.id]}</span>`;
    redraw();
    const list = roster(), id = demo ? list[(list.indexOf(desk.id) + 1) % list.length] : desk.id, { msg, st } = desk;
    setTimeout(() => { if (mode === 'battle' && desk.st === st) { startModel(id); desk.msg = msg; say(); } }, 450);   // могли уже взять другую карточку
  } else {
    desk.msg = '<span class="good">Готово. Тяни стол мимо бумаги — покрутить, колесо — ближе.</span>';
    redraw(); table.showcase(desk.st, model().rot);
  }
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
  if (!p || guided() || raw) return p;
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
// Линия, на миллиметр не дошедшая до углов, цепляет лишний слой или рвёт бумагу, а настоящий лист такой промах прощает.
// Поэтому негодный сгиб пробуем по ближайшим линиям через два угла. Годный не трогаем: рука кладёт, куда хотела.
const spoiled = st => !st || st.extra || check(st).length;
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
const layersWord = n => n % 10 === 1 && n % 100 !== 11 ? 'слой' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'слоя' : 'слоёв';
const freeOpts = ev => ({
  ...((ev.shiftKey || desk.tool === 'mountain') && { mountain: true }),
  ...(desk.tool === 'inside' && { place: 'inside' }),
  ...(desk.tool === 'outside' && { place: 'outside' }),
  ...(desk.depth && { layers: desk.depth }),
});
// насколько жест продвинулся вдоль стрелки шага: 0 — у начала, 1 — дотянул
function progress(d, s, o = s.from) {
  const v = [s.to[0] - s.from[0], s.to[1] - s.from[1]], w = [d.to[0] - o[0], d.to[1] - o[1]];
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
  if (!g.h) return table.toWorld(ev, g.z);   // высота — какой была при хвате: сгиб горой приподнимает лист, рука не должна ехать с ним
  const s = table.onPlane(ev, g.h);
  return s && ap(g.f.m, s);
};
// поднятый флап — последний сгиб грани, который стоит не плоско: рука берёт только бумагу этого флапа
function liftedOf(f) {
  const st = desk.st, k = f?.hinges.filter(j => !st.folds[j].flip && st.folds[j].angle !== Math.PI).at(-1);
  return k === undefined ? null : st.facets.flatMap((g, i) => (g.hinges.includes(k) ? [i] : []));
}
// над бумагой (или у её угла, у кольца подсказки) левая кнопка складывает, над пустым столом — крутит вид
function overPaper(ev) {
  if (!desk.st) return false;
  if (table.pick(ev)) return true;
  const w = table.toWorld(ev), s = guided() ? curStep() : hintStep();
  if (!w) return false;
  if (s?.from && Math.hypot(w[0] - s.from[0], w[1] - s.from[1]) < 0.3) return true;
  return !guided() && (keyPoints(desk.st).some(k => Math.hypot(k[0] - w[0], k[1] - w[1]) < 0.09) || snap(w, null, false, true) !== w);   // у кромки — тоже бумага
}
// решаем при нажатии, до OrbitControls (он слушает сам холст): на тачскрине наведения не бывает
$('#tablebox').addEventListener('pointerdown', ev => { if (ev.target === tc && ev.isPrimary) table.leftRotates(!overPaper(ev)); }, true);
// второй палец или прерванный жест: сгиб отменяется, лист лежит как лежал
function dropDrag() { if (desk.drag) { desk.drag = desk.preview = null; table.marker(null); redraw(); } }
tc.addEventListener('pointercancel', dropDrag);
tc.addEventListener('pointerdown', ev => {
  if (!ev.isPrimary) return dropDrag();
  if (ev.button !== 0 || desk.anim || !desk.st || (guided() && (!curStep() || auto(curStep())))) return;
  if (desk.armed) {   // сгиб двумя нажатиями: кольцо уже нажато, теперь — куда класть угол
    const w = table.toWorld(ev), s = curStep();
    desk.armed = false;
    if (w && s?.to && Math.hypot(w[0] - s.to[0], w[1] - s.to[1]) < 0.25) { desk.msg = ''; return accept(s, 0); }
    sfx.tap();
  }
  if (table.controls.mouseButtons.LEFT != null) return;   // крутим вид
  if (!guided() && desk.tool === 'lift') return grabFlap(ev);
  const g = grabAt(ev), ring = guided() ? curStep() : hintStep();
  if (!g) return;
  if (ring?.from && g.h && g.w) {   // кольцо подсказки нарисовано на столе: берём ту из двух точек, что ближе к нему
    const far = q => Math.hypot(q[0] - ring.from[0], q[1] - ring.from[1]);
    if (far(g.w) < far(g.p)) Object.assign(g, { h: null, p: g.w });
  }
  // в «Свободно» с подсказкой жест от кольца ведёт шаг рецепта, как в мастерской
  const p = snap(g.p, null, ev.altKey, !g.h), near = ring?.from && Math.hypot(p[0] - ring.from[0], p[1] - ring.from[1]) < 0.3;
  const rec = !guided() && near && step(desk.st, ring) ? ring : null, kind = !guided() && !rec && OPS[desk.tool] && desk.tool;
  const op = kind && OPS[kind](desk.st, p);
  if (kind && !op) { desk.msg = `<span class="bad">${NO_OP[kind]}</span>`; return say(); }
  desk.drag = { from: p, to: null, grab: g, rec, op, kind, only: !guided() && !rec && !op && liftedOf(g.f), next: guided() ? step(desk.st, curStep()) : rec ? step(desk.st, rec) : op?.next, shown: 0, x0: ev.clientX, y0: ev.clientY }; desk.msg = ''; say();
  if (rec || op) table.model(desk.drag.next, colors(desk.id));
  tc.setPointerCapture(ev.pointerId); sfx.grab();
  table.hint(op ? desk.st : null, op); table.marker(guided() ? null : p); table.dots(null);   // у составного сгиба сразу видно, куда тянуть
});
// «Поднять»: взял флап — тянешь вверх, он поднимается вокруг своей складки, вниз — ложится обратно (как Alt в Paperfold)
function grabFlap(ev) {
  const h = table.pick(ev), f = h && ownersIn(desk.st, h.fin)[h.fi], k = f ? liftable(desk.st, f) : null;
  if (typeof k !== 'number') {
    desk.msg = `<span class="bad">${f ? 'Этот флап так не повернуть: его потом сгибали, он пришит не только по складке или на нём лежит слой' : 'Возьми флап мышью'}</span>`;
    return say();
  }
  const a = desk.st.folds[k].angle;
  desk.drag = { lift: k, y: ev.clientY, a, angle: a, next: null }; desk.msg = ''; say();
  tc.setPointerCapture(ev.pointerId);
}
const WHY = {
  thick: n => `Слишком толсто: на сгибе ${n} ${layersWord(n)}, бумага не согнётся`, tear: () => 'Так бумага порвётся',
  pierce: () => 'Складка проткнёт слой бумаги', cross: () => 'Складки пройдут сквозь слои',
  none: () => 'Линия сгиба мимо бумаги или сдвигает весь лист',
};
tc.addEventListener('pointermove', ev => {
  const d = desk.drag;
  if (!d || !ev.isPrimary) return;
  if (d.lift !== undefined) {
    d.angle = Math.min(Math.PI, Math.max(0, d.a + (ev.clientY - d.y) * Math.PI / 300));
    d.next = step(desk.st, { lift: d.lift, angle: d.angle });
    return table.pose(d.next, d.next, 1);
  }
  d.to = snap(handAt(ev, d.grab), d.from, ev.altKey);
  if (!d.to) return;
  if (guided() || d.rec || d.op) {   // бумага идёт за рукой по рецепту (взял у кольца) или по составному сгибу
    const s = d.rec || d.op || curStep(), near = d.op || Math.hypot(d.from[0] - s.from[0], d.from[1] - s.from[1]) < 0.3;
    d.t = near ? progress(d, s, d.op ? d.from : s.from) * 0.92 : 0;
    desk.preview = d.next; d.goal = { next: d.next, t: d.t };
    return;
  }
  d.opts = { ...freeOpts(ev), ...(d.only && { only: d.only }) };
  desk.preview = fold(desk.st, d.from, d.to, d.opts);
  const fix = !ev.altKey && spoiled(desk.preview) && tidy(d.from, d.to, d.opts); if (fix) { d.to = fix.to; desk.preview = fix.st; }
  table.marker(d.to);
  // невозможный сгиб: причина словами и красная линия сгиба
  const far = Math.hypot(d.to[0] - d.from[0], d.to[1] - d.from[1]) > 0.05;
  const bad = desk.preview ? check(desk.preview) : far ? [{ k: 'none' }] : [], pv = desk.preview && !bad.length ? desk.preview : null;
  const msg = bad.length ? `<span class="bad">${WHY[bad[0].k]?.(bad[0].n) ?? 'Так не сложить'}</span>` : '';
  if (msg !== desk.msg) { desk.msg = msg; say(); }
  table.hint(desk.st, bad.length && far ? { from: d.from, to: d.to, bad: true } : null);
  desk.preview = pv;
  table.model(pv || desk.st, colors(desk.id));
  if (pv) d.goal = { next: pv, t: LIFT / Math.PI };
  else { d.goal = null; d.shown = 0; table.pose(desk.st, desk.st, 1); }   // такой сгиб невозможен — лист лежит
});
tc.addEventListener('pointerup', ev => {
  if (!ev.isPrimary) return;
  const d = desk.drag, pv = desk.preview;
  desk.drag = null; desk.preview = null; table.marker(null);
  if (!d) return;
  if (d.lift !== undefined) {
    if (!d.next || Math.abs(d.angle - d.a) < 1e-3) return redraw();
    desk.hist.push(desk.st); desk.log.push({ lift: d.lift, angle: d.angle }); desk.recs.push(null);
    desk.st = d.next; return redraw();
  }
  const s0 = guided() && curStep();   // нажал кольцо и отпустил — ждём второе нажатие, туда, куда класть угол
  if (s0?.from && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6 && Math.hypot(d.from[0] - s0.from[0], d.from[1] - s0.from[1]) < 0.3) {
    desk.armed = true; desk.msg = 'Теперь нажми туда, куда положить угол'; sfx.grab(); return redraw();
  }
  if (!d.to || !pv) return redraw();
  if (d.op) {
    if (d.t > 0.55) return acceptOp(d);
    desk.msg = '<span class="bad">Тяни дальше, до конца стрелки</span>';
    return animate(desk.st, pv, d.shown, 0, 0.3, redraw);
  }
  if (guided() || d.rec) {
    const s = d.rec || curStep();
    if (foldError(d, s) < 1 || d.t > 0.55) return d.rec ? acceptHint(s, d.shown) : accept(s, d.shown);
    desk.miss++; sfx.miss();
    desk.msg = `<span class="bad">${d.t > 0.1 ? 'Тяни дальше, до конца стрелки' : 'Не тот сгиб — бери у кольца и тяни по стрелке'}</span>`;
    return animate(desk.st, pv, d.shown, 0, 0.3, redraw);
  }
  const hs = hintStep();
  if (hs?.from && foldError(d, hs) < 1) return acceptHint(hs, 0);   // сложил, как в рецепте, но не от кольца
  desk.hist.push(desk.st); desk.recs.push(null);
  desk.log.push({ from: d.from, to: d.to, ...d.opts });   // без округления: по округлённым точкам рецепт может не сложиться
  animate(desk.st, pv, d.shown, 1, 0.3, () => { desk.st = pv; redraw(); });
});

function acceptOp(d) {
  const hs = hintStep();
  if (hs?.parts && foldError(d.op, hs) < 1) return acceptHint(hs, d.shown);   // своим жестом сложил шаг подсказки
  desk.hist.push(desk.st); desk.recs.push(null); desk.log.push({ op: d.kind, from: d.from });
  animate(desk.st, d.next, d.shown, 1, Math.max(0.3, 1.1 * (1 - d.shown)), () => { desk.st = d.next; redraw(); });
}
function doFlip() {
  if (busy() || guided()) return;
  const next = flip(desk.st), hs = hintStep(), i = trackPos();
  desk.hist.push(desk.st); desk.log.push(hs?.flip ? hs : { flip: true }); desk.recs.push(hs?.flip ? i : null);
  table.model(next, colors(desk.id));
  animate(desk.st, next, 0, 1, 0.6, () => { desk.st = next; redraw(); });
}
function undo() {
  if (desk.anim?.t1 === 0) settle();   // ещё катится прошлый откат: Z подряд не теряются
  if (busy() || !desk.hist.length) return;
  const was = desk.st; desk.st = desk.hist.pop();
  if (guided()) desk.i--; else { desk.log.pop(); desk.recs.pop(); }
  desk.msg = ''; say(); animate(desk.st, was, 1, 0, 0.3, redraw);
}
function autoFold() {
  if (!guided() || busy() || !curStep()) return;
  accept(curStep(), 0);
  const wait = () => (desk.anim ? setTimeout(wait, 50) : curStep() && setTimeout(autoFold, 150));
  wait();
}
function setTool(t) { desk.tool = t; say(); markTools(); }
function cycleDepth() { desk.depth = DEPTHS[(DEPTHS.indexOf(desk.depth) + 1) % DEPTHS.length]; say(); markTools(); }
function markTools() {
  for (const el of document.querySelectorAll('[data-tool]')) el.classList.toggle('on', el.dataset.tool === desk.tool);
  $('#bases').value = desk.base;
  $('[data-do="depth"]').textContent = `Слои: ${desk.depth ? `${desk.depth} сверху` : 'все'} (L)`;
  $('[data-do="heat"]').classList.toggle('on', table.heat);
  $('[data-do="hint"]').textContent = `Подсказка: ${MODELS[desk.target]?.name ?? 'нет'} (H)`;
  $('[data-do="hint"]').classList.toggle('on', !!desk.target);
}
const tools = {
  auto: autoFold, undo, flip: doFlip, depth: cycleDepth, heat: () => { table.strainView(!table.heat); markTools(); }, hint: cycleHint,
  reset: () => startModel(desk.id, desk.base),
  spin: () => { table.controls.autoRotate = !table.controls.autoRotate; },
  menu: () => go('menu'),
};
$('#bases').innerHTML = Object.entries(BASES).map(([k, b]) => `<option value="${k}">${b.name}</option>`).join('');
$('#bases').onchange = ev => { startModel(null, ev.target.value); markTools(); ev.target.blur(); };   // blur: клавиши снова идут игре
$('#tools').onclick = ev => {
  const el = ev.target.closest('button');
  if (!el) return;
  if (el.dataset.tool) setTool(el.dataset.tool);
  else tools[el.dataset.do]?.();
};
addEventListener('keydown', ev => {
  if (ev.target.tagName === 'INPUT') return;
  if (ev.key === 'Escape' && mode === 'battle') return go('menu');
  if (mode === 'menu') return ev.key === 'Escape' && b && !b.over && go('resume');
  if (mode === 'shelf') return ev.key === 'Escape' && go('menu');
  if (mode === 'play') {
    const k = ev.key.toLowerCase();
    if (k === 'escape') go('menu');
    else if (k === 'z' || k === 'я') act.undo();
    else if (k === 'h' || k === 'р') act.show();
    else if (k === 'enter' && !$('#intro').hidden) act.start();
    return;
  }
  const n = +ev.key, key = ev.key.toLowerCase();
  if (n >= 1 && n <= cards.children.length) pickCard(cards.children[n - 1].dataset.id || null);
  if (key === 'f' || key === 'а') doFlip();
  if ((key === 'z' || key === 'я') && mode === 'ws') undo();
  if ((key === 's' || key === 'ы') && mode === 'ws') tools.heat();
  if (mode === 'ws' && !guided()) {
    if (key === 'v' || key === 'м') setTool('valley');
    if (key === 'm' || key === 'ь') setTool('mountain');
    if (key === 'r' || key === 'к') setTool('inside');
    if (key === 'o' || key === 'щ') setTool('outside');
    if (key === 'q' || key === 'й') setTool('squash');
    if (key === 'p' || key === 'з') setTool('petal');
    if (key === 'l' || key === 'д') cycleDepth();
    if (key === 'a' || key === 'ф') setTool('lift');
    if (key === 'h' || key === 'р') cycleHint();
  }
});

// ---------- уровни: шаг крупно, цель в окне, бумага на выбор, финал и полка ----------
const TOP = [0, -1.5, 4.9], RELAX = 0.85;   // камера уровней — почти сверху; в финале складки чуть расходятся
const store = {   // хранилище бывает закрыто или испорчено: тогда всё живёт до перезагрузки
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const stars = store.get('origami.stars', {}), shelf = [].concat(store.get('origami.shelf', [])).filter(x => /^data:image\//.test(x?.img));
let level = 0, paper = paperById(store.get('origami.paper', 'red')), toastT = 0, shown = '';
const stepsWord = n => n % 10 === 1 && n % 100 !== 11 ? 'шаг' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'шага' : 'шагов';

// Готовая модель в 2D: белая сторона и выбранная бумага, узор идёт по граням. Повёрнута, как в финале (самолёт — боком).
function drawFigure(cv, id, pp = paper, pad = 0.08) {
  const st = finOf(id), g = cv.getContext('2d'), W = cv.width, H = cv.height, md = MODELS[id];
  const c = Math.cos(md.rot), s = Math.sin(md.rot), R = [c, -s, s, c];   // поворот как в ap: [x·c − y·s, x·s + y·c]
  const pts = st.facets.flatMap(f => f.poly.map(p => rot(R, ap(f.m, p)))), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(W, H) * (1 - 2 * pad) / Math.max(x1 - x0, y1 - y0), ox = W / 2 - (x0 + x1) / 2 * k, oy = H / 2 + (y0 + y1) / 2 * k;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round';
  const ink = patternIn(g, pp, UVK);
  for (const f of [...st.facets].sort((a, b) => a.layer - b.layer)) {
    const m = mul(R, f.m);
    g.setTransform(k * m[0], -k * m[2], k * m[1], -k * m[3], ox + k * m[4], oy - k * m[5]);
    g.beginPath(); f.poly.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath();
    g.fillStyle = m[0] * m[3] - m[1] * m[2] > 0 ? pp.solid : ink; g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = 'rgba(16,11,39,.35)'; g.lineWidth = Math.max(1, W / 200); g.stroke();
  }
  const P = q => { const r = rot(R, q); return [ox + r[0] * k, oy - r[1] * k]; };   // глаза и нос пса и кота
  g.fillStyle = '#1d1d1d';
  for (const e of md.eyes) { g.beginPath(); g.arc(...P(e), k * 0.05, 0, 7); g.fill(); }
  if (md.nose) { g.beginPath(); g.arc(...P(md.nose), k * 0.04, 0, 7); g.fill(); }
}
const rot = (R, p) => [R[0] * p[0] + R[1] * p[1], R[2] * p[0] + R[3] * p[1]];
const mul = (R, m) => [R[0] * m[0] + R[1] * m[2], R[0] * m[1] + R[1] * m[3], R[2] * m[0] + R[3] * m[2], R[2] * m[1] + R[3] * m[3], ...rot(R, [m[4], m[5]])];   // поворот после аффинной грани
function toast(html) {
  const t = $('#toast'); t.innerHTML = html; t.classList.add('show'); t.classList.toggle('bad', html.includes('bad'));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
function sayPlay() {
  const m = model(), s = curStep(), L = LEVELS[level];
  $('#lvNum').textContent = `Уровень ${level + 1} из ${LEVELS.length}`; $('#lvName').textContent = m.name;
  $('#stepNum').textContent = s ? `Шаг ${desk.i + 1} из ${m.steps.length}` : '';
  $('#stepText').textContent = s ? s.say : 'Готово!';
  $('#tip').textContent = (s && desk.i === 0 && L.tip) || '';
  $('#tokens').innerHTML = m.steps.map((_, i) => `<i class="${i < desk.i ? 'on' : ''}"></i>`).join('');
  $('#goal').classList.toggle('done', !s);
  if (desk.msg && desk.msg !== shown) toast(desk.msg);
  shown = desk.msg;
}
function startLevel(n) {
  level = (n + LEVELS.length) % LEVELS.length;
  $('#win').hidden = true;
  startModel(LEVELS[level].id);
  showIntro();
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
  $('#paperName').textContent = pp.name;
  drawFigure($('#introCv'), desk.id); drawFigure($('#goalCv'), desk.id);
  table.model(finOf(desk.id), colors(desk.id));
}
function finishLevel() {
  const id = desk.id, st = desk.st, n = Math.max(1, 3 - (desk.help ? 1 : 0) - (desk.miss > 2 ? 1 : 0));
  if ((stars[id] || 0) < n) { stars[id] = n; store.set('origami.stars', stars); }
  say();
  // фигурка чуть расправляется (складки, кроме переворотов, не до конца) и встаёт крутиться
  table.pose({ ...st, folds: st.folds.map(f => (f.flip ? f : { ...f, angle: f.angle * RELAX })) }, st, 0);
  table.showcase(st, model().rot, true);
  setTimeout(() => {
    if (mode !== 'play' || desk.st !== st) return;   // успели уйти или начать заново
    shelf.unshift({ id, name: model().name, paper: paper.id, img: table.snap(), t: Date.now() });
    for (let k = shelf.length; k > 0 && !store.set('origami.shelf', shelf.slice(0, k)); k--);   // не влезает — без самых старых
    showWin(n); confetti(); sfx.win();
  }, 2200);
}
function showWin(n) {
  const m = model(), k = m.steps.length;
  $('#winTitle').textContent = `${m.name} готов!`;
  $('#winText').textContent = [`${k} ${stepsWord(k)}`, desk.help ? `подсказок: ${desk.help}` : 'без подсказок', desk.miss && `промахов: ${desk.miss}`].filter(Boolean).join(' · ');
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
  $('#levels').replaceChildren(...LEVELS.map((l, i) => {
    const m = MODELS[l.id], s = stars[l.id] || 0, el = document.createElement('button');
    el.className = 'lv' + (s ? ' done' : ''); el.setAttribute('aria-label', `Уровень ${i + 1}, ${m.name}${s ? `, звёзд: ${s}` : ''}`);
    el.innerHTML = `<canvas width="30" height="30"></canvas><small>Уровень ${i + 1}</small><span>${m.name}</span><i>${'★'.repeat(s)}<u>${'★'.repeat(3 - s)}</u></i>`;
    drawFigure(el.querySelector('canvas'), l.id, paper, 0.12);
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
    const f = document.createElement('figure'), img = new Image(), cap = document.createElement('figcaption'), i = LEVELS.findIndex(l => l.id === x.id);
    img.src = x.img; img.alt = x.name; cap.textContent = x.name;
    f.title = `Бумага «${paperById(x.paper).name}». ${i < 0 ? 'Сложить своё' : 'Сложить ещё раз'} в ней`;
    f.onclick = () => { sfx.tap(); paper = paperById(x.paper); store.set('origami.paper', paper.id); go(i < 0 ? 'ws' : 'play', i < 0 ? undefined : i); };
    f.append(img, cap); return f;
  }));
}
// «Свободно» → полка: фигурка встаёт и крутится, снимок уходит на полку, потом лист ложится обратно
function toShelf() {
  const st = desk.st, name = (desk.name || '').trim() || 'Своя модель';
  table.showcase(st, 0, true);
  setTimeout(() => {
    if (mode !== 'ws' || desk.st !== st) return;
    shelf.unshift({ id: 'free', name, paper: paper.id, img: table.snap(), t: Date.now() });
    for (let k = shelf.length; k > 0 && !store.set('origami.shelf', shelf.slice(0, k)); k--);
    sfx.win(); desk.msg = `<span class="good">${esc(name)} на полке</span>`; say();
    table.resetView();
  }, 1800);
}
const act = {
  levels: () => go('menu'), restart: () => startLevel(level), again: () => startLevel(level), shelf: () => go('shelf'),
  next: () => (level + 1 < LEVELS.length ? startLevel(level + 1) : go('shelf')),
  undo: () => curStep() && undo(),   // после финала фигурка уже стоит — назад не складываем
  show: () => { if (busy() || !curStep() || auto(curStep()) || !$('#intro').hidden) return; desk.help++; accept(curStep(), 0); },
  start: () => { $('#intro').hidden = true; say(); },
  photo: () => { const a = document.createElement('a'); a.href = table.snap(640, 'image/png'); a.download = `${model().name}.png`; a.click(); },
  sound: () => { sfx.toggle(); markSound(); },
};
const markSound = () => { const b = $('[data-act="sound"]'); b.classList.toggle('off', !sfx.on); b.setAttribute('aria-pressed', String(sfx.on)); };
markSound();
const paperSel = $('#paperSel');   // бумага в «Свободно»: список по группам
paperSel.append(...GROUPS.map((g, i) => { const o = document.createElement('optgroup'); o.label = g; o.append(...PAPERS.filter(pp => pp.group === i).map(pp => new Option(pp.name, pp.id))); return o; }));
paperSel.value = paper.id;
paperSel.onchange = () => { paper = paperById(paperSel.value); store.set('origami.paper', paper.id); table.model(desk.st, colors(desk.id)); redraw(); };
document.addEventListener('click', ev => { const el = ev.target.closest('[data-act]'); if (!el) return; if (el.dataset.act !== 'sound') sfx.tap(); act[el.dataset.act]?.(); });
new ResizeObserver(() => table.resize()).observe($('#stage'));

// ---------- поле боя ----------
let W = 0, H = 0, hills = [];
const fxs = [];
function resize() {
  const dpr = Math.min(devicePixelRatio, 2);
  W = field.clientWidth; H = field.clientHeight;
  field.width = W * dpr; field.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  let x = -40; hills = [];
  while (x < W + 40) { const w = 120 + Math.random() * 160; hills.push([x, w, 0.35 + Math.random() * 0.25]); x += w * 0.6; }
  table.resize();
}
addEventListener('resize', resize);
const X = x => 70 + (x / LANE) * (W - 140), GROUND = () => H * 0.82;

function drawBase(x, side, hp) {
  const G = GROUND(), w = 70, h = 64;
  g.fillStyle = side === 'p' ? WHITE : FOE_WHITE; g.fillRect(x - w / 2, G - h, w, h);
  g.fillStyle = side === 'p' ? '#2f7fd8' : FOE;
  g.beginPath(); g.moveTo(x - w / 2 - 8, G - h); g.lineTo(x, G - h - 40); g.lineTo(x + w / 2 + 8, G - h); g.fill();
  g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(x, G - h - 40); g.lineTo(x + w / 2 + 8, G - h); g.lineTo(x, G - h); g.fill();
  g.fillStyle = '#3a2a1a'; g.fillRect(x - 10, G - 28, 20, 28);
  g.fillStyle = '#000a'; g.fillRect(x - 40, G - h - 62, 80, 9);
  g.fillStyle = side === 'p' ? '#5fd47a' : '#ff6a4a'; g.fillRect(x - 39, G - h - 61, 78 * Math.max(0, hp / BASE_HP), 7);
  g.fillStyle = '#1d2b33'; g.font = '12px system-ui'; g.textAlign = 'center'; g.fillText(`${side === 'p' ? 'Ты' : 'Враг'} · ${Math.max(0, Math.ceil(hp))}`, x, G - h - 66);
}

function drawField(now) {
  const G = GROUND(), t = now / 1000;
  const sky = g.createLinearGradient(0, 0, 0, G); sky.addColorStop(0, '#a9d3e8'); sky.addColorStop(1, '#f1e6cf');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (const [x, w, k] of hills) {      // горы из сложенной бумаги: светлый и тёмный скат
    const top = G - H * k;
    g.fillStyle = '#c9d7c2'; g.beginPath(); g.moveTo(x, G); g.lineTo(x + w / 2, top); g.lineTo(x + w / 2, G); g.fill();
    g.fillStyle = '#a9bca4'; g.beginPath(); g.moveTo(x + w / 2, top); g.lineTo(x + w, G); g.lineTo(x + w / 2, G); g.fill();
  }
  g.fillStyle = '#d8c39a'; g.fillRect(0, G, W, H - G);
  g.fillStyle = '#c7b086'; g.fillRect(0, G, W, 4);
  drawBase(X(0), 'e', b.base.e); drawBase(X(LANE), 'p', b.base.p);

  for (const f of b.fx) {
    if (f.k === 'die') fxs.push({ k: 'die', x: X(f.x), spr: spriteOf(f.type, f.side), flip: f.side === 'e', t: 0 });
    else if (f.k === 'shot') fxs.push({ k: 'shot', x0: X(f.from), x1: X(f.x), fly: f.fly, t: 0 });
    else for (let i = 0; i < 3; i++) fxs.push({ k: 'bit', x: X(f.x), y: G - 25 - Math.random() * 20, vx: (Math.random() - 0.5) * 120, vy: -80 - Math.random() * 80, t: 0 });
  }
  b.fx.length = 0;

  const units = [...b.units].sort((u, v) => u.lane - v.lane);
  for (const u of units) {
    const s = MODELS[u.type].unit, spr = spriteOf(u.type, u.side), x = X(u.x);
    const hop = Math.abs(Math.sin(t * 7 * s.speed + u.id)) * (s.fly ? 3 : 6);
    const y = G - spr.height - (s.fly ? 70 + Math.sin(t * 2 + u.id) * 6 : hop) + u.lane * 10 - 4;
    g.save(); g.translate(x, y + spr.height / 2);
    if (u.side === 'e') g.scale(-1, 1);
    if (u.hit > 0) g.filter = 'brightness(1.8)';
    g.drawImage(spr, -spr.width / 2, -spr.height / 2);
    g.restore();
    if (u.hp < u.max) {
      g.fillStyle = '#000a'; g.fillRect(x - 15, y - 7, 30, 4);
      g.fillStyle = u.side === 'p' ? '#5fd47a' : '#ff6a4a'; g.fillRect(x - 15, y - 7, 30 * u.hp / u.max, 4);
    }
  }
  for (const f of fxs) {
    f.t += 1 / 60;
    if (f.k === 'die') {
      g.save(); g.globalAlpha = Math.max(0, 1 - f.t * 2); g.translate(f.x, G - f.spr.height / 2);
      g.rotate((f.flip ? -1 : 1) * f.t * 3); if (f.flip) g.scale(-1, 1);
      g.drawImage(f.spr, -f.spr.width / 2, -f.spr.height / 2); g.restore();
    } else if (f.k === 'shot') {
      const k = Math.min(1, f.t / 0.25), y0 = G - (f.fly ? 90 : 30);
      g.fillStyle = WHITE; g.beginPath(); g.arc(f.x0 + (f.x1 - f.x0) * k, y0 + (G - 30 - y0) * k - Math.sin(k * Math.PI) * 20, 4, 0, 7); g.fill();
    } else {
      f.vy += 400 / 60; f.x += f.vx / 60; f.y += f.vy / 60;
      g.fillStyle = '#fff'; g.fillRect(f.x, f.y, 4, 3);
    }
  }
  for (let i = fxs.length - 1; i >= 0; i--) if (fxs[i].t > (fxs[i].k === 'shot' ? 0.25 : 0.5)) fxs.splice(i, 1);

  g.fillStyle = '#1d2b33'; g.font = 'bold 16px system-ui'; g.textAlign = 'center';
  g.fillText(`${Math.floor(b.t / 60)}:${String(Math.floor(b.t % 60)).padStart(2, '0')}`, W / 2, 22);
  g.font = '12px system-ui'; g.textAlign = 'left';
  const foe = ORDER.filter(id => b.lines.e[id]).map(id => `${MODELS[id].name} ×${b.lines.e[id]}`).join('  ');
  g.fillText(Object.keys(b.lines.p).length ? `Враг складывает: ${foe || '…'}` : 'Враг ждёт твою первую фигурку', 12, 20);
}

// ---------- режимы ----------
const kept = {};   // стол боя и мастерской: вышел в меню и вернулся — лист лежит, как лежал
function go(m, n) {
  settle();
  if (mode === 'battle' || mode === 'ws') kept[mode] = { ...desk };
  const back = m === 'resume' || m === 'ws';   // бой продолжают отдельной кнопкой, «В бой» — новая партия
  mode = m === 'resume' ? 'battle' : m;
  $('#menu').hidden = mode !== 'menu';
  $('#shelf').hidden = mode !== 'shelf';
  $('#end').hidden = true;
  document.body.classList.toggle('ws', mode === 'ws' || mode === 'play');
  document.body.classList.toggle('play', mode === 'play');
  if (mode === 'menu') { $('[data-go="resume"]').hidden = !b || !!b.over; return buildLevels(); }
  if (mode === 'shelf') return buildShelf();
  if (mode === 'play') { resize(); return startLevel(n ?? Math.max(0, LEVELS.findIndex(l => !stars[l.id]))); }
  if (mode === 'battle' && !back) { b = newBattle(Date.now() % 1e6); parked = {}; }
  buildCards(); resize();
  const want = hash.get('ws');
  if (back && kept[mode]) { Object.assign(desk, kept[mode]); if (mode === 'battle' && !curStep()) startModel(desk.id); else showDesk(); }
  else if (mode === 'ws' && want in BASES && (hash.has('free') || !(want in MODELS))) startModel(null, want);   // #ws=crane — рецепт, #ws=crane&free — основа
  else startModel(mode === 'battle' ? ORDER[0] : want in MODELS ? want : ORDER[0]);
  markTools();
}
for (const el of document.querySelectorAll('[data-go]')) el.onclick = () => { sfx.tap(); go(el.dataset.go); };

let demoT = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tickDesk(dt);
  if (mode === 'battle') {
    if (demo && !desk.anim && !desk.drag && curStep() && !curStep().flip && (demoT += dt) > 0.7) { demoT = 0; accept(curStep(), 0); }
    for (acc += dt; acc >= DT; acc -= DT) tick(b, DT);
    drawField(now); updateCards();
    if (b.over && $('#end').hidden) {
      $('#endTitle').textContent = b.over === 'win' ? 'Победа' : 'Поражение';
      $('#endText').textContent = `${Math.floor(b.t / 60)}:${String(Math.floor(b.t % 60)).padStart(2, '0')} · линий: ${Object.keys(b.lines.p).length}, сгибов моделей: ${Object.values(b.lines.p).reduce((a, v) => a + v, 0)}`;
      $('#end').hidden = false; mode = 'over';
    }
  }
  if (mode !== 'menu' && mode !== 'shelf') table.render(now / 1000);
  requestAnimationFrame(frame);
}
window.ori = { desk, table, toScreen: table.toScreen, go, startModel, setTool, army, get battle() { return b; } };   // для проверок и записи демо
resize();
if (demo) go('battle');
else if (hash.has('ws')) { go('ws'); if (hash.has('auto')) autoFold(); }
else if (hash.has('play')) { const v = hash.get('play'), i = LEVELS.findIndex(l => l.id === v); go('play', i >= 0 ? i : +v || 0); }
else buildLevels();
requestAnimationFrame(frame);
