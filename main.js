// Slorigami (джем AI Jam 6, тема SHAPE UP). Один стол на всё: уровни (фигуры Андрея и оригами) и «Свободно». Лист складывается руками, рецепт
// модели — подсказка. Цель — дырка в доске рядом с листом, как у Андрея: сложи, поверни, переверни и положи в неё.
import { makeTable, UVK } from './table.js';
import { POSES } from './poses.js';
import { sheet, step as step0, fold as fold0, foldError, keyPoints, foldTargets, ap, check, ownersIn, shapeMatch, onPath, turn, SYM, unturn, coverage, fitted, pull, rim, guide, point3, recipeGraph, openAs, openings, stiff, fan, covers, shapeKey, line, centres, tuck, creaseTargets, ways, axisOf, otherSide, middle, buried } from './paper.js';
import { MODELS, LEVELS, SHEETS, par, sayTurned, sayFlipped } from './models.js';
import { GRAPHS } from './graphs.js';
import { PAPERS, GROUPS, paperById, patternIn, cover, threeOf, bright } from './papers.js';
import { sfx } from './audio.js';
import { t, plural, lang, next, setLang, translate } from './i18n.js';
import { makeShelf } from './shelf.js';
import { smooth, hang, TITLE, WEIGHT } from './look.js';
import { makeSettings } from './settings.js';
import { turn as turnScreen, turned } from './turn.js';
import * as net from './net.js';
import { levelData, levelCode, readLevel, pdf, pack, stepsOf, piecesOf, shelfLevel, shelfRec, sheetName, saysOf, ownOf, foldLines, halfway, netMoves, describe } from './share.js';
import { unpack as unpackPose } from './soft.js';

const $ = s => document.querySelector(s);
// Каким шагом получен лист: из истории «Свободно» собирается рецепт, которым делятся (share.js)
const made = new WeakMap();
const step = (st, s) => { const r = step0(st, s); if (r) made.set(r, s); return r; };
const fold = (st, from, to, o) => { const r = fold0(st, from, to, o); if (r) made.set(r, { from, to, ...o }); return r; };
// Браузер не дал 3D или отнял его (кончилась видеопамять): сказать, а не показывать пустой стол
const noGL = (on = true) => { document.body.classList.remove('loading'); $('#nogl').hidden = !on; $('#nogl').textContent = t('Перезапусти браузер, пожалуйста: стол не загрузился'); };
let table; try { table = makeTable($('#table')); } catch (e) { noGL(); throw e; }
$('#table').addEventListener('webglcontextlost', () => noGL()); $('#table').addEventListener('webglcontextrestored', () => noGL(false));
const hash = new URLSearchParams(location.hash.slice(1));
const LIFT = Math.PI * 0.88, TOP = [0, -2.5, 4.3], WIN = 0.92;   // TOP — вид «Свободно»: наклон ~30°, видно, что стол крутится
// «Свободно» — квадрат ромбом: шаги этих моделей узнаются жестом, подсказка ведёт по выбранной
const FREE = ['crane', 'dog', 'cat', 'cup', 'plane', 'tulip', 'zmey', 'gull', 'swan'];
const store = {   // хранилище бывает закрыто или испорчено: тогда всё живёт до перезагрузки
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const stars = store.get('origami.stars', {}), shelf = [].concat(store.get('origami.shelf', [])).filter(x => typeof x?.id === 'string');
// Свои уровни — открытые из PDF или по коду (галерея): лежат в localStorage, в меню идут после основных
const custom = [].concat(store.get('origami.custom', []));
const modelOf = data => ({ name: String(data.name).replace(/[<>&"]/g, '') || 'Origami', rot: 0, eyes: [], nose: null, steps: stepsOf(data), paper: piecesOf(data), tip: 'Свой уровень: сложи так же, как в «Песочнице»' });
function register(data, id) {
  MODELS[id] = modelOf(data);
  LEVELS.push(id);
  return id;
}
custom.forEach((d, k) => { try { register(d, `my${k + 1}`); } catch { /* уровень ссылался на шаг рецепта, которого больше нет */ } });
let mode = 'menu', level = 0, paper = paperById(store.get('origami.paper', 'red')), toastT = 0, shown = '', freeDesk = null;

// T — где лежит поделка: координаты листа → стол (сдвиг x, y и поворот a). hole — дырка на столе, к листу не привязана.
const desk = { id: null, st: null, hist: [], n: 0, anim: null, drag: null, move: null, preview: null, msg: '', wrong: '', hint: 0, help: false, target: null, by: null, armed: false, done: false, sheet: 'square', prev: null, T: { x: 0, y: 0, a: 0 }, hole: null, holeSnaps: null, kind: 'fold', both: false };
const busy = () => desk.anim || desk.drag || desk.move;
const model = () => MODELS[desk.id];   // undefined — «Свободно»
const colors = (pp = paper, axis = desk.id ? !!model()?.paper : desk.sheet !== 'square') => ({ front: pp.solid, back: pp.color, tile: pp.tile?.(), axis });

// ---------- рецепт: где лист сейчас ----------
const paths = {};
const pathOf = id => (paths[id] ||= MODELS[id].steps.reduce((a, s) => [...a, step(a.at(-1), s)], [(MODELS[id].pre ?? []).reduce(step, sheet(MODELS[id].paper))]));
// сложена, но ещё не расправлена: рисунок цели и дырка — без складок, которые даёт только поза (стакан раскрыт)
const flatOf = id => pathOf(id)[MODELS[id].steps.findIndex(s => s.open) >>> 0] ?? pathOf(id).at(-1);
// уровень модели: она сама или её первая глава (полка и ссылка #play=crane)
const levelOf = id => (LEVELS.includes(id) ? LEVELS.indexOf(id) : LEVELS.findIndex(l => MODELS[l].of === id && !MODELS[l].pre.length));
// Рецепт узнаётся в любую сторону (paper.onPath): лист повёрнут или отражён — шаг поворачивается вместе с ним.
// И по-бумажному (разбор критика, п. 7): лист в середине via шага — всё ещё этот шаг (змей перед лепестком); лист
// перевёрнут относительно рецепта — тоже на нём, гора тогда — долина с этой стороны («переверни, долина, переверни»).
const vias = {};
const viaPath = (id, i) => (vias[id + i] ||= MODELS[id].steps[i].via.reduce((a, s) => [...a, step(a.at(-1), s)], [pathOf(id)[i]]));
// Независимые шаги (уши и нос у пса) — в любом порядке (paper.recipeGraph): лист вне порядка рецепта тоже на нём, mask —
// какие шаги сделаны. alt — листы этих узлов списком для onPath (первым — исходный лист, по нему onPath берёт симметрии).
const graphs = {};
function graphOf(id) {
  if (graphs[id]) return graphs[id];
  const path = pathOf(id), nodes = recipeGraph(MODELS[id].steps, path, GRAPHS[id]), masks = [...nodes.keys()].filter(m => !Number.isInteger(Math.log2(m + 1)));
  return (graphs[id] = { nodes, masks, alt: [path[0], ...masks.map(m => nodes.get(m))] });
}
// «Свободно» сверяет лист со всеми рецептами: их листы складываются заранее, по модели за раз, пока руки свободны, — иначе
// первое касание ждало бы всех сразу
let warming = false;
function warm() {
  const id = FREE.find(k => !graphs[k]); warming = !!id && mode === 'free'; if (!warming) return;
  if (!desk.drag && !desk.anim && !desk.move) graphOf(id);
  setTimeout(warm, 60);
}
const done = (m, k) => Math.floor(m / 2 ** k) % 2 === 1;
// шаги, которые можно сделать следующими из узла t: в порядке рецепта, первый — тот, что подскажет подсказка
const nextKs = (id, t) => { const m = t.mask ?? 2 ** t.i - 1, G = graphOf(id).nodes; return MODELS[id].steps.flatMap((_, k) => (!done(m, k) && G.has(m + 2 ** k) ? [k] : [])); };
const restOf = (id, t) => MODELS[id].steps.filter((_, k) => (t.mask === undefined ? k >= t.i : !done(t.mask, k)));
// Лист не меняется — сгиб делает новый, — поэтому ответ о нём считается один раз
const once = f => { const seen = new WeakMap(); return (id, st) => { if (!seen.has(st)) seen.set(st, {}); const m = seen.get(st); return id in m ? m[id] : (m[id] = f(id, st)); }; };
const tracks = (id, st = desk.st) => tracksOnce(id, st);
const tracksOnce = once((id, st) => {   // все стороны, в которые лист на рецепте: [{ i, g, gs, mask?, via?, flip? }], [] — ушёл
  const M = MODELS[id], { masks, alt } = graphOf(id);
  // лист с одним правым углом — и «левый угол» рецепта в зеркале, и «правый угол» не по порядку: годятся оба,
  // подсказка — по первому (по рецепту), а сложить можно шаг любого
  const on = st => [...onPath(pathOf(id), st, true), ...(masks.length ? onPath(alt, st, 'any') : []).filter(t => t.i > 0)
    .map(t => { const mask = masks[t.i - 1]; return { ...t, mask, i: M.steps.filter((_, k) => done(mask, k)).length }; })];
  const here = on(st);
  if (here.length) return here;
  for (let i = 0; i < M.steps.length; i++) {
    const v = M.steps[i].via ? onPath(viaPath(id, i), st, true).filter(t => t.i > 0) : [];
    if (v.length) return v.map(t => ({ ...t, i, via: t.i }));
  }
  return on(step(st, { flip: true })).map(t => ({ ...t, flip: true }));   // и готовый: перевернуть, чтобы влез, — можно
});
const track = (id, st = desk.st) => tracks(id, st)[0] ?? null;   // { i, g, gs, via?, flip? } или null — лист ушёл от рецепта
const posOn = (id, st = desk.st) => track(id, st)?.i ?? null;   // сколько шагов рецепта сделано
const folded = () => { const i = desk.id ? posOn(desk.id) : null; return i != null && MODELS[desk.id].steps.slice(i).every(s => s.open); };   // складывать больше нечего: лист только едет к дырке
// Следующий шаг из места t на рецепте: в середине via — следующий его сгиб, дальше — сам шаг, который сперва
// распрямит via (unvia); перевёрнутый лист — гора долиной с этой стороны или «переверни обратно».
function nextStep(id, t) {
  const M = MODELS[id], ks = t.mask === undefined ? [t.i] : nextKs(id, t);   // вне порядка — первый шаг, что можно сейчас
  const s = M.steps[(t.flip ? ks.find(k => M.steps[k]?.mountain) : undefined) ?? ks[0]];   // перевёрнутый — гора, если она есть
  if (!s) return null;
  if (t.via) return t.via < s.via.length && !s.via[t.via].opt ? turn(s.via[t.via], t.g, t.gs) : { ...turn(s, t.g, t.gs), unvia: t.via };
  if (t.flip) {
    if (!s.mountain || s.parts || s.place) return { flip: true, say: 'Переверни обратно' };   // слова — ключи словаря i18n, переводит say()
    const v = turn(s, t.g, t.gs), m = p => [-p[0], p[1]];   // переворот листа — отражение x → −x
    return { ...v, from: m(v.from), to: m(v.to), mountain: false, say: sayFlipped(s) };
  }
  return turn(s, t.g, t.gs) ?? null;
}
const nextOf = id => { const t = track(id); return t && nextStep(id, t); };
// Следующие шаги рецептов: на уровне — его модели, в «Свободно» — всех моделей ромба. Простой сгиб и так выходит рукой,
// а составной (расплющить, лепесток), выворот, гору и расправленные крылья жест по стрелке шага делает за руку.
const nexts = () => variants(), recipes = () => (desk.id ? [desk.id] : desk.by ? [desk.by, ...FREE] : FREE);
const special = s => s.parts || s.place || s.mountain || s.open;
// Подсказка на уровне — в две ступени (разбор критика, п. 7): hint 1 — мигает, что взять, и нужная кнопка, звезду не
// снимает; hint 2 — кольцо, стрелка и где ляжет, минус звезда. В «Свободно» — сразу полная, по выбранной модели.
// Складку назад (гору) подсказка делает, как на бумаге: переверни, сложи обычно, переверни обратно (Кирилл, 22.12).
function hintAt() {
  const id = desk.id ? desk.hint && desk.id : desk.target;
  let s = id && nextOf(id);   // поза (расправить крылья) делается сама в финале — подсказывать нечего
  if (s?.mountain && !s.parts && !s.place) s = { flip: true, say: 'Переверни: следующая складка — назад' };
  return id ? { id, i: posOn(id), s: s?.open ? null : s, full: !desk.id || desk.hint === 2 } : null;
}
// Насколько фигурка повёрнута на столе против рецепта: финал разворачивает её к нам, как задумано в модели.
const spinOf = g => { const k = unturn(g); return k[0] * k[3] - k[1] * k[2] > 0 ? Math.atan2(k[2], k[0]) : Math.atan2(-k[2], -k[0]); };
const spin = (id, st) => spinOf(track(id, st)?.g ?? SYM[0]);
// ---------- поделка на столе: сдвиг, поворот, дырка ----------
const onTab = (p, T = desk.T) => { const c = Math.cos(T.a), s = Math.sin(T.a); return [c * p[0] - s * p[1] + T.x, s * p[0] + c * p[1] + T.y]; };
const polysOf = (st, T = desk.T) => st.facets.map(f => f.poly.map(p => onTab(ap(f.m, p), T)));
const boxOf = P => { const q = P.flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const centre = () => { const b = boxOf(polysOf(desk.st)); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
// точки, которыми поделка липнет к дырке: углы и середины края силуэта и середина рамки
const snapsOf = P => { const b = boxOf(P); return [...rim(P).flatMap(([a, c]) => [a, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]]), [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]]; };
const BOARD = 0.32;   // поле доски вокруг дырки (table.hole)
// Дырка — силуэт модели после рецепта, повёрнутый, как велит уровень (goal — матрица поворота или отражения).
// Доска справа от листа или под ним — как крупнее выйдет на экране; камера смотрит на поле сверху.
function layout(intro = false) {
  const m = model();
  desk.T = { x: 0, y: 0, a: 0 };
  if (!m) { desk.hole = desk.holeSnaps = null; table.hole(null); table.frame(null); return; }
  const G = m.goal ?? SYM[0], hp = flatOf(desk.id).facets.map(f => f.poly.map(p => ap(G, ap(f.m, p))));
  const sb = boxOf(polysOf(desk.st)), hb = boxOf(hp), w = b => b[2] - b[0], h = b => b[3] - b[1], r = $('#stage').getBoundingClientRect();
  // телефон (разбор критика, п. 5): кадр по листу и дырке, поле доски может уйти за край экрана, зазор меньше
  const narrow = r.width < 500, M = narrow ? 0.1 : BOARD;
  (narrow ? $('#bubble') : $('#stage')).append($('#goal'));   // на узком экране «Цель» закрыла бы лист или дырку
  const put = side => {
    const gap = Math.max(narrow ? 0.35 : side ? 0.7 : 0.5, (narrow ? 0.15 : 0.25) * Math.max(w(sb), h(sb), w(hb), h(hb)));
    const hc = side ? [(w(sb) + gap) / 2, 0] : [0, -(h(sb) + gap) / 2], sc = side ? [-(w(hb) + gap) / 2, 0] : [0, (h(hb) + gap) / 2];
    const sh = p => [p[0] - (hb[0] + hb[2]) / 2 + hc[0], p[1] - (hb[1] + hb[3]) / 2 + hc[1]], hole = hp.map(q => q.map(sh));
    const T = { x: sc[0] - (sb[0] + sb[2]) / 2, y: sc[1] - (sb[1] + sb[3]) / 2, a: 0 }, s0 = boxOf(polysOf(desk.st, T)), h0 = boxOf(hole);
    const box = [Math.min(s0[0], h0[0] - M), Math.min(s0[1], h0[1] - M), Math.max(s0[2], h0[2] + M), Math.max(s0[3], h0[3] + M)];   // лист и доска целиком
    return { hole, T, box, at: sh([0, 0]), k: Math.min(r.width / w(box), r.height / h(box)), dots: m.stage ? [] : [...m.eyes.map(e => [sh(ap(G, e)), 0.05]), ...(m.nose ? [[sh(ap(G, m.nose)), 0.04]] : [])] };
  };
  const a = put(true), b = put(false), L = a.k >= b.k ? a : b;
  desk.hole = L.hole; desk.holeAt = L.at; desk.field = L.box; desk.holeSnaps = snapsOf(desk.hole); desk.T = L.T;
  table.hole(desk.hole, narrow ? 0.15 : undefined, holeArt(flatOf(desk.id), L.hole, L.dots, G)); table.frame(L.box, intro);
}
// Рисунок цели на дне дырки, как у Андрея: грани готовой фигурки цветом бумаги уровня (лицо — ровной стороной), складки
// светлой линией, глаза и нос. Грани кроют друг друга, как слои бумаги (верхняя последней), а полупрозрачен рисунок
// целиком: иначе стопка слоёв просвечивала бы ярче и дырка переставала читаться дыркой.
const holeArt = (fin, polys, dots, G) => (g, P, k) => {
  const flip = G[0] * G[3] - G[1] * G[2] < 0, c = Object.assign(document.createElement('canvas'), { width: g.canvas.width, height: g.canvas.height }), o = c.getContext('2d');
  o.lineWidth = Math.max(1, 0.012 * k); o.lineJoin = 'round'; o.strokeStyle = '#ffddcb';
  for (const i of fin.facets.map((f, j) => j).sort((a, b) => fin.facets[a].layer - fin.facets[b].layer)) {
    const m = fin.facets[i].m, up = (m[0] * m[3] - m[1] * m[2] > 0) !== flip;
    o.beginPath(); polys[i].forEach((p, j) => o[j ? 'lineTo' : 'moveTo'](...P(p))); o.closePath();
    o.fillStyle = up ? paper.solid : paper.color; o.fill(); o.stroke();
  }
  g.globalAlpha = 0.3; g.drawImage(c, 0, 0);
  g.globalAlpha = 0.55; g.fillStyle = '#ffddcb';
  for (const [q, r] of dots) { g.beginPath(); g.arc(...P(q), r * k, 0, 7); g.fill(); }
};
const fit = (h = 0.02) => desk.hole && coverage(polysOf(desk.st), desk.hole, h);   // как поделка лежит в дырке (paper.coverage)
const fits = (f = fit(0.01)) => !!f && fitted(polysOf(desk.st), desk.hole, f);   // точно или с допуском в несколько пикселей по контуру (paper.fitted)
// над дыркой: штриховка там, где лист вылезает, и полоса «Заполнено N %» под доской
function showFit() {
  const f = desk.hole && !desk.anim && !desk.done ? fit() : null, el = $('#fill'), ok = !!f?.inter && f.fill > 0.9 && fits();   // точная мерка — та же, что в rest: по грубой сетке 100 % выходило и там, где уровень не засчитан
  table.over(f?.inter && f.over > 0.003 ? polysOf(desk.st) : null, desk.hole);
  el.hidden = !f?.inter || (ok && !cooked());   // влезло, но сложено не так — процентов не показываем, почему — сказано в плашке сверху (say)
  if (el.hidden) return;
  placeFill();   // тут, а не при раскладке: там камера ещё влетает, и плашка вставала поверх названия или за экран
  const pct = ok ? 100 : Math.min(99, Math.floor(f.fill * 100));   // 100 % — только когда засчитается
  el.querySelector('i').style.width = pct + '%'; el.querySelector('span').textContent = t('Заполнено {0} %', pct);
  el.classList.toggle('ok', ok);
}
function placeFill() {
  if (!desk.hole) return;
  const b = boxOf(desk.hole), [x, y] = table.toScreen([(b[0] + b[2]) / 2, b[1] - BOARD], true), r = $('#stage').getBoundingClientRect();
  Object.assign($('#fill').style, { left: `${Math.max(93, Math.min(r.width - 93, x - r.left))}px`, top: `${Math.min(r.height - 38, y - r.top + 4)}px` });   // 93 и 38 — половина ширины и высота плашки
}
// Влезть мало, если силуэт от приёма не меняется (exact): лист должен дойти по рецепту до конца
function cooked(m = model()) {
  const tr = m.exact && track(desk.id);   // не t: она здесь — перевод
  return !m.exact || (!!tr && !tr.via && tr.i >= m.steps.filter(s => !s.open).length);
}
// Поделка в покое (сгиб лёг или отменён, перенесли, повернули): легла в дырку — уровень пройден.
function rest() {
  const m = model();
  desk.wrong = '';
  if (m && !desk.done) {
    const f = fit(0.01);
    if (f && f.inter && !fits(f)) {   // сложено верно, а легло чуть мимо — доезжает само
      const s = magnet(desk.T, PX.settle), T0 = desk.T, T1 = s && { ...T0, x: T0.x + s[0], y: T0.y + s[1] };
      if (s && Math.hypot(...s) > 1e-6 && fitted(polysOf(desk.st, T1), desk.hole)) {
        hideMarks(); sfx.snap();
        desk.move = { t: 0, dur: 0.16, f: e => table.place({ ...T0, x: T0.x + s[0] * e, y: T0.y + s[1] * e }), done: () => { desk.T = T1; table.place(T1); rest(); } };
        return;
      }
    }
    if (fits(f) && cooked(m)) return finishLevel(f);
    if (fits(f)) desk.wrong = desk.msg = `<span class="bad">${t(m.stage && !track(desk.id) ? 'Влезло, но угол лёг сверху, а не внутрь: «Назад» и включи «Внутрь» (I)' : 'Влезло, но сложено ещё не до конца')}</span>`;
  }
  redraw();
}
// Поворот на 45° вокруг середины поделки: dir 1 — против часовой (Q), −1 — по часовой (E). Рядом с дыркой — липнет.
const rotT = (T, c, d) => { const k = Math.cos(d), s = Math.sin(d), u = T.x - c[0], v = T.y - c[1]; return { a: T.a + d, x: c[0] + k * u - s * v, y: c[1] + s * u + k * v }; };
function spinPiece(dir) {
  if (busy() || desk.done || !desk.st) return;
  const c = centre(), d = dir * Math.PI / 4, T0 = desk.T;
  const T1 = rotT(T0, c, d);
  const s = desk.holeSnaps && magnet(T1, 14), at = e => { const T = rotT(T0, c, d * e); return s ? { ...T, x: T.x + s[0] * e, y: T.y + s[1] * e } : T; };
  sfx.turn(); hideMarks();
  desk.move = { t: 0, dur: 0.22, f: e => table.place(at(e)), done: () => { desk.T = at(1); table.place(desk.T); rest(); } };
}
// Переворот — вокруг вертикали экрана через середину поделки: лист отражается движком (paper.flip — вокруг x = 0 листа),
// а сдвиг и поворот подбираются так, чтобы поделка осталась на месте. back — отмена переворота: лист из истории.
function flipPiece(back = null, then = rest) {
  const st = back ? back[0] : step(desk.st, { flip: true });
  if (!back) desk.hist.push([desk.st, desk.n, 'flip']);
  const b = boxOf(polysOf(desk.st)), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], T1 = { a: -desk.T.a, x: 2 * c[0] - desk.T.x, y: desk.T.y }, L = (b[2] - b[0]) / 2 + 0.05;   // в полёте край не задевает стол
  desk.st = st; desk.T = T1; desk.msg = ''; desk.armed = false;
  table.model(st, colors(), st); table.pose(st, st, 1); hideMarks(); sfx.flip();   // без pose сетка в первом же кадре уходит в старый лист
  desk.move = { t: 0, dur: 0.5, f: e => table.place(T1, { c, phi: Math.PI * (1 - e), lift: Math.sin(Math.PI * e) * L }), done: () => { table.place(T1); sfx.crease(); then(); } };
}
const hideMarks = () => { table.hint(null); table.ghost(null); table.dots(null); table.marker(null); table.over(null); $('#fill').hidden = true; };
// Мордочка пса и кота — на самой бумаге (table.face), как только модель сложена: и в показе, и на снимке для полки.
// Глаза и нос заданы в раскладке рецепта; лист повёрнут на столе — точки поворачиваются с ним. Перевёрнут — лицо внизу.
// Один глаз — фигурка в профиль (слон, рыбка, богомол): второй на другом боку.
const eyesOf = (M, g, flip = false) => [...M.eyes.map(e => [e, 0.05]), ...(M.nose ? [[M.nose, 0.04]] : [])].flatMap(([e, r]) => {
  const [x, y] = ap(g, e), q = under => [flip ? -x : x, y, r, under]; return M.eyes.length === 1 ? [q(false), q(true)] : [q(flip)];
});
function faceOf(st) {
  for (const id of recipes()) {
    const M = MODELS[id], t = (M.eyes.length || M.nose) && track(id, st);
    if (!t || t.via || restOf(id, t).some(s => !s.open)) continue;
    return eyesOf(M, unturn(t.g), !!t.flip);
  }
  return null;
}
// готовая фигурка в позе: лист на рецепте и остались только позы (расправить крылья) — они делаются сами
const posed = (st, id) => posedOnce(id, st);
const posedOnce = once((id, st) => {
  const t = track(id, st), rest = !t || t.via || t.flip ? [] : restOf(id, t);
  if (!rest.length || rest.some(s => !s.open)) return st;
  const R = pathOf(id)[t.i];   // сложил не по порядку — сгибы позы ищутся по граням (paper.openAs)
  return rest.reduce((a, s) => a && openAs(a, R, s, t.g), st) ?? st;
});
// чей это силуэт
const looksLike = once((id, st) => shapeMatch(st, flatOf(id)) >= WIN), knownAs = st => FREE.find(id => looksLike(id, st));
// Фигурка полежала — всё, что нужно, чтобы она встала (узнать, раскрыть, сделать мягкой), считается заранее, по кусочку за
// кадр: иначе «Готово» ждёт всё сразу, на телефоне — треть секунды
const ahead = { st: null, t: 0, i: 0 };
function prepare(dt) {
  if (mode !== 'free' || !desk.n || desk.spread || busy()) { ahead.t = 0; return; }
  if (ahead.st !== desk.st) Object.assign(ahead, { st: desk.st, t: 0, i: 0 });
  const n = FREE.length; if ((ahead.t += dt) < 0.6 || ahead.i > n + 2) return;
  const { st } = ahead, k = ahead.i++; if (k < n) { if (looksLike(FREE[k], st)) ahead.i = n; return; }
  const id = knownAs(st); if (!id) return;
  const up = posed(st, id); if (k > n) table.ready(up, k > n + 1);   // своя фигурка раскрывается сама — модель делается по «Готово»
}

// ---------- стол ----------
// На телефоне (главное — палец) о клавишах не говорим: «Внутрь» (I) → «Внутрь», стрелки (Q и E) → стрелки
const keyed = () => !matchMedia('(pointer: coarse)').matches, bare = s => (keyed() ? s : s.replace(/ \([A-Z]( \S+ [A-Z])?\)/g, ''));
// Подсказка целиком: не влезла — плашка разворачивается вниз по нажатию; новый текст или нажатие мимо складывают её
let hung = null;
const over = e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
function fitHint() {
  const text = $('#stepNum').textContent + $('#stepText').textContent + $('#tip').textContent;
  if (hung && hung.text !== text) dropHint(true);
  $('#more').hidden = !(over($('#stepText')) || over($('#tip')) || over($('#bubble')));
}
function dropHint(now) {
  if (!hung) return;
  const { panel, from } = hung; hung = null; $('#more').setAttribute('aria-expanded', 'false');
  if (now || !smooth) panel.remove(); else hang(panel, from, true, () => panel.remove());
}
function hangHint() {
  if (hung) return dropHint();
  const r = $('#bubble').getBoundingClientRect(), panel = document.createElement('div'), b = document.createElement('b'), p = document.createElement('p'), n = $('#stepNum').querySelector('.long')?.textContent;
  if (n) { const i = document.createElement('i'); i.textContent = n; b.append(i); }
  b.append($('#stepText').textContent); p.textContent = $('#tip').textContent; panel.id = 'hang'; panel.append(b); if (p.textContent) panel.append(p);
  panel.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;min-height:${r.height}px`;
  document.body.append(panel);
  hung = { panel, from: r.height, text: $('#stepNum').textContent + $('#stepText').textContent + $('#tip').textContent };
  $('#more').setAttribute('aria-expanded', 'true'); sfx.flip(); if (smooth) hang(panel, r.height);
}
$('#more').onclick = hangHint;
addEventListener('pointerdown', ev => { if (hung && ev.target !== $('#more')) dropHint(); }, true);   // нажал на лист — складывай дальше, плашка уйдёт сама
new ResizeObserver(() => { dropHint(true); fitHint(); }).observe($('#bubble')); document.fonts?.ready.then(() => fitHint());
function say() {
  const m = model(), h = hintAt(), M = h && MODELS[h.id], tr = h?.s && track(h.id), k0 = tr && unturn(tr.g);   // как повёрнут лист против рецепта
  const t0 = tr?.flip ? [-k0[0], -k0[1], k0[2], k0[3]] : k0;   // перевёрнут — ещё и отражён
  const c = Math.round(Math.cos(desk.T.a)), sn = Math.round(Math.sin(desk.T.a)), tk = t0 && Math.abs(c) + Math.abs(sn) === 1 ? [c * t0[0] - sn * t0[2], c * t0[1] - sn * t0[3], sn * t0[0] + c * t0[2], sn * t0[1] + c * t0[3]] : t0;   // и поделка на столе (на 45° — слова как есть)
  $('#lvNum').textContent = m ? t('Уровень {0} из {1}', level + 1, LEVELS.length) : MODELS[desk.by]?.src ? 'Net' : t('Песочница');
  $('#lvName').textContent = t(m ? m.name : desk.spread?.name ?? MODELS[desk.by]?.name ?? 'Своя модель');
  $('#stepNum').innerHTML = h?.s ? `<span class="long">${t('Шаг {0} из {1}', h.i + 1, M.steps.length)}</span><span class="short">${h.i + 1}/${M.steps.length}</span>` : '';
  $('#stepText').textContent = desk.done && m ? t('Готово!') : h ? (h.i == null ? t('Ушёл от рецепта — «Назад» вернёт') : h.s ? (h.full || h.s.flip ? sayTurned(t(h.s.say ?? ''), tk) : t('Бери там, где мигает')) : m ? t(desk.co?.btn === 'flip' ? (keyed() ? 'Переверни лист: F или мигающая кнопка' : 'Переверни лист мигающей кнопкой') : desk.co?.btn ? (keyed() ? 'Поверни лист: Q, E или мигающая кнопка' : 'Поверни лист мигающей кнопкой') : par(m) ? 'Сложено — положи в дырку' : 'Положи лист в дырку') : t('{0} готов', t(M.name)))
    : t(m ? (par(m) ? 'Сложи и положи в дырку' : 'Положи лист в дырку') : 'Тяни уголок туда, куда его положить');
  document.body.classList.toggle('spreading', !!desk.spread); $('#dock [data-act=toShelf]').classList.toggle('primary', desk.n > 0 && !desk.spread);
  if (desk.spread) { $('#stepText').textContent = t('Расправь фигурку руками'); $('#tip').textContent = t(desk.spread.flat ? 'Ползунок вправо до конца — снова фигурка' : 'Тяни за бумагу, фон — покрутить · «На полку» — поставить · «Назад» — складывать дальше'); }
  else $('#tip').textContent = desk.done && table.soft ? t('Потяни за бумагу, чтобы расправить') : h || desk.done || desk.co ? '' : t(m ? (desk.n ? (keyed() ? 'Тяни за середину листа — едет. Q, E — повернуть, F — перевернуть' : 'Тяни за середину листа — едет. Повернуть и перевернуть — кнопками внизу') : m.tip || 'Не знаешь как — включи подсказку') : keyed() ? 'Пустой стол — покрутить, колесо — ближе' : 'Двумя пальцами — покрутить и приблизить');
  if (desk.wrong && !h && !desk.done) { const e = document.createElement('i'); e.innerHTML = desk.wrong; [$('#stepText').textContent, $('#tip').textContent = ''] = e.textContent.split(/[:：。] ?(?=.)/); }   // влезло, но не засчитано — почему, видно, пока так лежит, а не 2,6 с в подсказке
  $('#tip').textContent = bare($('#tip').textContent); fitHint();
  const k = m ? par(m) : 0;
  $('#tokens').innerHTML = Array.from({ length: m ? k + 1 : 0 }, (_, i) => `<i class="${i < desk.n ? 'on' : ''}${i >= k ? ' over' : ''}"></i>`).join('');
  $('#tokens').title = m ? t('Норма — {0} {1}, ещё один про запас', k, plural(k, 'сгиб', 'сгиба', 'сгибов')) : '';
  if (desk.msg && desk.msg !== shown) toast(desk.msg);
  shown = desk.msg;
}
function markHint() {
  const b = $('[data-act="hint"]'), on = desk.id ? desk.hint > 0 : !!desk.target, goal = desk.id ?? desk.target;
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  b.lastChild.textContent = desk.id ? t(['Подсказка', 'Стрелка −★', 'Скрыть'][desk.hint]) : t('Подсказка: {0}', t(MODELS[desk.target]?.name ?? 'нет'));
  b.hidden = !desk.id && !desk.by && desk.sheet !== 'square';   // рецепты «Свободно» — для квадрата
  $('#goal').hidden = !goal || !!MODELS[goal].hole;   // у фигур цель — дырка, у оригами ещё и картинка готовой модели
  for (const k of KINDS) $(`[data-act="${k}"]`).hidden = !!model()?.hole;   // у фигур Андрея — только простые сгибы
  if (goal) drawFigure($('#goalCv'), goal);   // у ступеньки — она сама, не модель целиком
}
// всё, за что можно взяться, — на экране: к полю уровня добавляется то, что из него торчит
function keepInView() {
  if (mode !== 'play' || !desk.field || !desk.hole || desk.done || busy()) return;
  const b = boxOf(polysOf(desk.st)), f = desk.field, e = 0.06;
  table.reframe([Math.min(f[0], b[0] - e), Math.min(f[1], b[1] - e), Math.max(f[2], b[2] + e), Math.max(f[3], b[3] + e)]);
}
function redraw() {
  keepInView();
  const sp = desk.spread?.cur ?? desk.st;
  table.place(desk.T); table.pose(sp, sp, 1);
  const h = desk.anim || desk.drag || desk.done ? null : hintAt(), co = desk.co = h?.s ? null : coach(!!h), s = h?.s ?? co?.s;
  zoomHint(h?.full ? s : null);
  table.hint(desk.st, s, co?.s && !co.move ? 'coach' : !h?.full && !co?.move); table.ghost(desk.st, h?.s && h.full ? ghostOf(desk.st, h.s) : null);   // у коуча (стрелка в дырку) призрака нет
  const live = desk.anim || desk.done || desk.kind === 'fold' ? null : livePoints(desk.kind), pts = desk.anim || desk.done ? [] : live ?? keyPoints(desk.st);
  table.dots(desk.st, pts, !!s && !live, !!live);   // «Внутрь», «Раскрыть»: только точки, с которыми это выйдет, и они мигают
  table.face(desk.anim || desk.drag ? null : faceOf(sp));
  for (const b of ['undo', 'left', 'right']) $(`[data-act="${b}"]`).classList.toggle('pulse', co?.btn === b);
  $('[data-act="flip"]').classList.toggle('pulse', !!s?.flip || co?.btn === 'flip');   // переворот по подсказке — кнопкой, она мигает
  $('[data-act="inside"]').classList.toggle('pulse', !!s?.place && desk.kind !== 'inside');
  $('[data-act="open"]').classList.toggle('pulse', !!s?.parts && desk.kind !== 'open');
  table.axis(desk.st, desk.both && !desk.done && !desk.spread ? axis() : null);
  showFit(); say();
}
// Коуч без текста (разбор критика, п. 12): первый проход уровней 1–6 — мигают точка и место шага (бесплатно, как первая
// ступень подсказки), нужная кнопка (переворот, поворот, «Назад», если ушёл от рецепта) и стрелка переноса в дырку.
// force — подсказка включена, а складывать уже нечего («Поверни», «Переверни», сложенная модель): ведёт так же.
function coach(force = false) {
  const i = LEVELS.indexOf(desk.id);
  if (mode !== 'play' || desk.done || busy() || !desk.hole) return null;
  if (!force && (i < 0 || i >= 6 || stars[desk.id] || desk.hint)) return null;
  const t = track(desk.id);
  if (!t) return { btn: 'undo' };
  const s = nextStep(desk.id, t);
  if (s?.mountain && !s.parts && !s.place) return { btn: 'flip' };   // складка назад — как у подсказки: переверни и сложи к себе
  if (s && !s.open) return s.flip ? { btn: 'flip' } : { s };
  const v = orient();
  if (!v) return null;
  if (v.f || v.k) return { btn: v.f ? 'flip' : v.k > 0 ? 'left' : 'right' };
  // уже как надо: стрелка — ровно на сколько лист не доехал до дырки. Обе рамки на столе, у листа — уже повёрнутого: у
  // треугольника середина рамки до поворота лежит на длинном крае, и стрелка вела ниже дырки (отзыв на itch, 31.12)
  const b = boxOf(desk.hole), l = boxOf(polysOf(desk.st)), d = [(b[0] + b[2] - l[0] - l[2]) / 2, (b[1] + b[3] - l[1] - l[3]) / 2], T = desk.T, c = Math.cos(T.a), sn = Math.sin(T.a), own = ([x, y]) => [c * x + sn * y, c * y - sn * x];
  if (Math.hypot(...d) < 1e-6) return null;   // уже на месте: стрелки нулевой длины не бывает
  const from = holdAt(own([(l[0] + l[2]) / 2 - T.x, (l[1] + l[3]) / 2 - T.y])), go = own(d);   // table.hint рисует в координатах листа
  return { move: true, s: { from, to: [from[0] + go[0], from[1] + go[1]], open: true } };
}
// За что вести лист: m — середина рамки; если там стол или край бумаги — место на бумаге рядом с ней, но не у края.
function holdAt(m) {
  const loc = polysOf(desk.st, { x: 0, y: 0, a: 0 }), edges = rim(loc), [x0, y0, x1, y1] = boxOf(loc), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const deep = p => (desk.st.facets.some(f => covers(f, p)) ? Math.min(0.12, ...edges.map(([a, b]) => dist(p, near(p, a, b)))) : -1), worth = p => 10 * deep(p) - dist(p, m);
  let best = m;
  if (deep(m) < 0.12) for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const p = [x0 + (x1 - x0) * i / 24, y0 + (y1 - y0) * j / 24]; if (worth(p) > worth(best)) best = p; }
  return best;
}
// Как повернуть (k раз по 45°, плюс — Q) и перевернуть ли поделку, чтобы она легла в дырку; null — никак. Помнит лист.
function orient() {
  if (orient.st === desk.st && orient.a === desk.T.a) return orient.v;
  let v = null;
  const hb = boxOf(desk.hole);
  for (const f of [0, 1]) for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
    if (v) break;
    const st = f ? step(desk.st, { flip: true }) : desk.st, P = polysOf(st, { x: 0, y: 0, a: (f ? -desk.T.a : desk.T.a) + k * Math.PI / 4 }), b = boxOf(P);
    const dx = (hb[0] + hb[2] - b[0] - b[2]) / 2, dy = (hb[1] + hb[3] - b[1] - b[3]) / 2;
    if (fitted(P.map(q => q.map(p => [p[0] + dx, p[1] + dy])), desk.hole)) v = { f, k };
  }
  Object.assign(orient, { st: desk.st, a: desk.T.a, v });
  return v;
}
// Короткий шаг под полной подсказкой (стрелка короче 80 px) — камера приближает его, пока шаг не сделан: стрелка 120 px.
function zoomHint(s) {
  const L = s?.from && !s.open ? Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]) * table.scale() : 0;
  if (!L || L >= 80) return table.zoom(null);
  const c = onTab([(s.from[0] + s.to[0]) / 2, (s.from[1] + s.to[1]) / 2]);
  table.zoom({ x: c[0], y: c[1], k: 120 / L });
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
const blank = shape => sheet(piecesOf({ sheet: shape }));
function start(id, intro = false) {   // id — модель уровня, null — «Свободно»; intro — камера влетает (вошёл в уровень сам)
  const st = id ? pathOf(id)[0] : blank(desk.sheet);   // глава начинается со сложенного листа
  Object.assign(desk, { id, st, hist: [], n: 0, anim: null, drag: null, move: null, preview: null, msg: '', wrong: '', hint: 0, help: false, armed: false, done: false, kind: 'fold', both: false, pick: null, spread: null, prev: null, rec: null });
  hideWays();
  markKind(); $('#foldBtn').hidden = true;
  layout(intro); showDesk();
}
function showDesk() {
  if (!desk.id) { table.hole(null); table.frame(null); }
  scatter();
  table.model(desk.st, colors(), desk.st);
  table.resetView(TOP);
  markHint(); redraw();
}
// Лист в покое: принятый сгиб засчитан, даже если бумага ещё не легла, недотянутый — отменён.
function settle() {
  while (desk.anim) { const a = desk.anim; desk.anim = null; if (a.t1 === 1) a.done(); }   // за сгибом может ехать вторая сторона
  dropDrag();
}
// шаг prev → next: рука ведёт лист от доли t0 до t1 (у составного шага сгибов несколько, все разом)
function animate(prev, next, t0, t1, dur, done) {
  desk.anim = { prev, next, t0, t1, t: 0, dur, done }; desk.armed = false;
  if (t1 === 1 || t0 === 1) sfx.fold();   // сгиб и откат шуршат, возврат недотянутого — нет (там звук промаха)
  table.hint(null); table.ghost(null); table.dots(null);
}
function tickDesk(dt) {
  const a = desk.anim, d = desk.drag, mv = desk.move;
  if (mv) {   // поворот или переворот поделки
    mv.t += dt;
    const e = Math.min(1, mv.t / mv.dur);
    mv.f(e * e * (3 - 2 * e));
    if (e >= 1) { desk.move = null; mv.done(); }
  }
  table.fan(!!d && !d.move && !desk.done);   // слои выглядывают, только пока складывают: у лежащего листа ровный сгиб должен и выглядеть ровным
  if (d?.goal) {                                  // бумага догоняет руку плавно, а не прыгает за мышью
    d.shown += (d.goal.t - d.shown) * (1 - Math.exp(-dt * 20));
    table.pose(desk.st, d.goal.next, d.shown);
  }
  if (alt && (desk.done || mode === 'menu' || desk.spread || performance.now() > alt.until)) hideWays();
  if (!a) return;
  a.t += dt;
  const e = Math.min(1, a.t / a.dur), k = a.t0 ? 1 - (1 - e) ** 3 : e * e * (3 - 2 * e);   // с места — плавный разгон
  table.pose(a.prev, a.next, a.t0 + (a.t1 - a.t0) * k);
  if (e >= 1) { desk.anim = null; if (a.t1 === 1) sfx.crease(); a.done(); }
}
// Сгиб принят: лист едет из положения под рукой (t0) до конца, потом — не сложилась ли цель.
// «Внутрь» (разбор критика, п. 8): обратный сгиб — обычное действие, не только шаг рецепта. Чип включает его на один
// сгиб: клапан в два слоя уходит внутрь (paper.fold, place: 'inside'), потом снова обычный сгиб.
// «Двигать» (как у Андрея, M): пока включено, любой хват бумаги переносит поделку, а не складывает
let moving = false;
function toggleMove() { moving = !moving; const b = $('[data-act="move"]'); b.classList.toggle('on', moving); b.setAttribute('aria-pressed', String(moving)); sfx.tap(); }
// «Раскрыть» — так же: клапан из двух слоёв расплющивается, угол верхнего слоя поднимается лепестком (paper.openings);
// что из двух — видно по тому, куда тянут.
const KINDS = ['inside', 'open'];
function markKind() { for (const k of KINDS) { const b = $(`[data-act="${k}"]`), on = desk.kind === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }
function toggleKind(k) {
  if (busy() || desk.done) return;
  desk.kind = desk.kind === k ? 'fold' : k; markKind();
  redraw();
}
// Точки, за которые сработает «Внутрь» или «Раскрыть»: шаг рецепта сразу, остальные находит воркер, по одной
const livesAt = new WeakMap(), finder = new Worker(new URL('./points.js', import.meta.url), { type: 'module' });
let finding = null;
function livePoints(op) {
  const st = desk.st, c = livesAt.get(st) ?? livesAt.set(st, {}).get(st);
  if (!c[op]) {
    c[op] = variants().filter(s => !s.flip && (op === 'inside' ? s.place : s.parts && !openings(st, s.from).length)).map(s => s.from);   // сложить всё разом («низ к середине, углы в стороны») сама бумага не подскажет
    finding = { id: (finding?.id ?? 0) + 1, st, op, c }; finder.postMessage({ id: finding.id, st, op });
  }
  return c[op];
}
finder.onmessage = ({ data: { id, p, end } }) => {
  if (id !== finding.id) return;
  const { st, op, c } = finding, l = c[op], here = desk.st === st && desk.kind === op;
  if (p && !l.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03)) { l.push(p); if (here && !desk.drag && !desk.anim) redraw(); }
  if (end && here && !l.length) { desk.msg = `<span class="bad">${op === 'open' ? WHY.open() : WHY.flap()}</span>`; sfx.miss(); redraw(); }
};
function commit(next, t0, dur, folded = true) {
  if (desk.kind !== 'fold') { desk.kind = 'fold'; markKind(); }
  desk.hist.push([desk.st, desk.n]); if (folded && !(desk.id && track(desk.id, next)?.via)) desk.n++;   // змей перед лепестком — часть лепестка
  desk.msg = ''; table.face(null); table.model(next, colors());
  animate(desk.st, next, t0, 1, dur, () => {
    desk.st = next;
    rest();
  });
}
// «Обе стороны» (B): сгиб повторяется зеркально — по оси силуэта, ближней к вертикали экрана (другая ось — поверни лист).
// Для истории это два обычных сгиба: ими фигурка и выкладывается, а «Назад» и счёт сгибов берут их за один.
const axisAt = new WeakMap(), pairAt = new WeakMap();
function axis() {
  const st = desk.st, c = axisAt.get(st); if (c?.a === desk.T.a) return c.v;
  const v = axisOf(st, [Math.sin(desk.T.a), Math.cos(desk.T.a)]); axisAt.set(st, { a: desk.T.a, v }); return v;
}
function pairOf(pv) {   // pv — лист после сгиба рукой; → { next, step, seq, … } или null
  const ax = pv && axis(); if (!ax) return null;
  const c = pairAt.get(pv); if (c?.ax === ax) return c.v;
  const s = made.get(pv), v = otherSide(desk.st, pv, s, ax, fold);
  if (v && !v.seq) { const { say, ...one } = s, all = step0(desk.st, { from: s.from, to: s.to, parts: [one, v.step] }); if (all) { made.set(all, v.step); v.next = all; } else v.seq = true; }
  pairAt.set(pv, { ax, v }); return v;
}
// что показать под рукой и чем кончить: обе стороны, если включены и выйдут разом
const shape = pv => { const p = desk.both && pairOf(pv); return p && !p.seq ? p.next : pv; };
function commitMove(pv, t0, dur) {
  const p = desk.both ? pairOf(pv) : false;
  if (!p) { commit(pv, t0, dur); if (desk.both && p !== false) toast(t(axisAt.get(desk.st)?.v ? 'Вторая сторона так не сложится' : 'Лист несимметричен — сложена одна сторона')); return; }
  const st = desk.st, n = desk.n;
  if (!p.seq) { commit(p.next, t0, dur); desk.hist.push([pv, n, 'pair']); return; }
  commit(pv, t0, dur);
  desk.anim.done = () => {   // клапаны встретятся — второй ложится следом
    desk.hist.push([pv, n, 'pair', true]); desk.st = pv; table.model(p.next, colors());
    animate(pv, p.next, 0, 1, Math.max(0.5, dur), () => { desk.st = p.next; rest(); });
  };
}
function toggleBoth() {
  if (desk.done || desk.spread || desk.move || !desk.st) return;
  desk.both = !desk.both; sfx.tap();
  if (desk.drag) return choose(desk.drag.way ?? null);
  if (alt && !desk.anim) return choose(alt.way);
  if (desk.both && !axis()) toast(t('Лист несимметричен: зеркалить не по чему'));
  else toast(t(desk.both ? 'Обе стороны: сгиб повторится за линией' : 'Обе стороны: выключено'));
  redraw();
}

// ---------- выбор сгиба: картинки у руки ----------
// Одно и то же движение бумага понимает по-разному: согнуть верхний слой, все, увести клапан внутрь, повторить на второй
// стороне. Пока тянут, рядом с рукой картинки того, что выйдет; Пробел — следующая, I — внутрь, B — обе стороны, палец —
// нажатием. Отпустил — картинки ещё висят рядом: нажал другую — сгиб ляжет так.
let alt = null, stripKey = '', stripAt = 0;   // alt — уже сделанный сгиб, который можно переложить: { from, to, way, next, until }
const waysAt = new WeakMap();
function waysOf(from, to) {
  if (!waysAt.has(desk.st)) waysAt.set(desk.st, new Map());
  const c = waysAt.get(desk.st), k = [...from, ...to].map(v => v.toFixed(4)).join(); if (!c.has(k)) { if (c.size > 60) c.clear(); c.set(k, ways(desk.st, from, to, fold)); }
  return c.get(k);
}
const wayOf = (from, to, k) => waysOf(from, to).find(w => w.k === k)?.v ?? null;
const usual = (kind, from, to) => (kind === 'inside' ? insideFold(from, to) : foldBest(from, to));
const hideWays = () => { alt = null; stripKey = ''; $('#ways').hidden = true; };
function showWays(d, from, to, pv, x, y) {
  const el = $('#ways'), list = pv && !model()?.hole ? waysOf(from, to) : [], twin = pv && !model()?.hole ? pairOf(pv) : null, pair = twin && (desk.both || !twin.cross) ? twin : null;   // клапаны лягут друг на друга — не предлагаем, но по B можно
  if (list.length < 2 && !pair) { stripKey = ''; el.hidden = true; return; }
  const now = shapeKey(pv), show = d && shownStep(), want = show?.to && !show.flip && !show.parts && Math.hypot(show.from[0] - from[0], show.from[1] - from[1]) < 0.02 && step(desk.st, show), wish = want && shapeKey(want);
  const key = [from, to, now, desk.both, desk.T.a].join();
  if (key !== stripKey) {
    stripKey = key;
    el.replaceChildren(...(list.length < 2 ? [] : list).map(w => {
      const b = document.createElement('button'), c = Object.assign(document.createElement('canvas'), { width: 104, height: 104 }), n = document.createElement('span'), k = shapeKey(w.v);
      drawState(c.getContext('2d'), shape(w.v), [8, 8, 88, 88], { angle: desk.T.a, axis: colors().axis, layers: 5 });
      n.textContent = w.k === 'in' ? t('Внутрь') : w.k === 'all' ? t('Все слои') : layerCount(from, to, w.v); b.dataset.way = w.k; b.title = n.textContent;
      b.classList.toggle('on', k === now); b.classList.toggle('pulse', k === wish && k !== now); b.append(c, n); return b;
    }), ...(pair ? [Object.assign(document.createElement('button'), { className: `both${desk.both ? ' on' : ''}`, title: t('Обе стороны (B)'), innerHTML: `<svg viewBox="0 0 24 24"><path d="M12 3v3M12 9v3M12 15v3M12 21v0"/><path d="M9 7 3 17h6zM15 7l6 10h-6z"/></svg><span>${t('Обе стороны')}</span>` })] : []));
    const both = el.querySelector('.both'); if (both) both.setAttribute('aria-pressed', String(desk.both));
    const keys = document.createElement('small'); keys.textContent = [list.length > 1 && t('Пробел — другой сгиб'), pair && t('B — обе стороны')].filter(Boolean).join(' · '); if (keyed()) el.append(keys);
  }
  el.hidden = false; el.classList.toggle('rest', !d);
  el.classList.toggle('touch', !!d?.touch);
  const s = $('#stage').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; if (d?.touch) { el.style.left = `${s.left + 6}px`; el.style.top = `${s.top + 6}px`; return; }   // под пальцем и у бумаги тесно: картинки в углу, напротив лупы
  const side = x + 46 + w < s.right - 6 ? x + 46 : x - 46 - w;   // не под рукой: сбоку и чуть выше
  el.style.left = `${Math.max(s.left + 6, Math.min(s.right - w - 6, side))}px`;
  el.style.top = `${Math.max(s.top + 6, Math.min(s.bottom - h - 6, y - h - 14))}px`;
}
// После сгиба картинки уходят с бумаги вбок, чтобы не мешать следующему хвату
function keepWays(from, to, way, pv) {
  if ($('#ways').hidden) return;
  const P = polysOf(pv).flat().map(p => table.toScreen(p, true)), s = $('#stage').getBoundingClientRect(), xs = P.map(p => p[0]), ys = P.map(p => p[1]), el = $('#ways'), w = el.offsetWidth, h = el.offsetHeight;
  // место сбоку от поделки, снизу, сверху или в углу — первое, где картинки не закрывают ни одной точки, за которую берутся
  const cy = (Math.min(...ys) + Math.max(...ys) - h) / 2, cx = (Math.min(...xs) + Math.max(...xs) - w) / 2, L = s.left + 6, R = s.right - w - 6, U = s.top + 6, D = s.bottom - h - 6, in1 = (v, a, b) => Math.max(a, Math.min(b, v));
  const keys = keyPoints(pv).map(q => table.toScreen(q)), free = ([x, y]) => !keys.some(([a, b]) => a > x - 24 && a < x + w + 24 && b > y - 24 && b < y + h + 24);
  const spot = [[Math.max(...xs) + 20, cy], [Math.min(...xs) - 20 - w, cy], [cx, Math.max(...ys) + 26], [cx, Math.min(...ys) - 26 - h], [L, U], [R, U], [L, D], [R, D]].map(([x, y]) => [in1(x, L, R), in1(y, U, D)]).find(free);
  if (!spot) return hideWays();
  el.classList.add('rest'); el.classList.remove('touch'); el.style.left = `${spot[0]}px`; el.style.top = `${spot[1]}px`;
  alt = { from, to, way, base: desk.hist.length, until: performance.now() + 7000 };
}
function choose(way) {
  const d = desk.drag;
  if (d) { d.way = way; for (const c of d.cands) c.pv = undefined; d.cand = null; stripKey = ''; if (d.ev) dragFold(d.ev); return; }
  if (!alt) return;
  const { from, to } = alt;
  if (desk.anim) settle();
  if (busy() || desk.done || !desk.hist.length) return hideWays();
  let h; do h = desk.hist.pop(); while (h[2] === 'pair' && desk.hist.length);
  [desk.st, desk.n] = h;
  const pv = way ? wayOf(from, to, way) : foldBest(from, to); if (!pv) { hideWays(); return redraw(); }
  sfx.tap(); showWays(null, from, to, pv, 0, 0); keepWays(from, to, way, shape(pv)); commitMove(pv, 0, 0.5);
}
function nextWay() {
  const d = desk.drag, src = d ? d.now : alt; if (!src) return;
  const ks = waysOf(src.from, src.to), pv = d ? d.now.pv : null; if (ks.length < 2 && !alt) return;
  const i = ks.findIndex(w => (pv ? shapeKey(w.v) === shapeKey(pv) : w.k === (alt.way ?? ks[0].k))); choose(ks[(i + 1) % ks.length].k);
}
$('#ways').addEventListener('pointerdown', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  if (b.classList.contains('both')) toggleBoth(); else choose(b.dataset.way);
});
function doStep(s, t0 = 0) {
  if (s.flip) return flipPiece();
  if (s.unvia) {   // шаг со змея: змей распрямляется (его сгибы уходят из истории), потом сам шаг с той же базы
    const [base, n0] = desk.hist[desk.hist.length - s.unvia] ?? [], next = base && step(base, { ...s, unvia: 0 });
    if (!next) return;
    desk.hist.length -= s.unvia; desk.n = n0;
    return animate(base, desk.st, 1, 0, 0.35, () => { desk.st = base; table.model(base, colors()); commit(next, 0, 1.1); });
  }
  const next = step(desk.st, s);
  if (next) commit(next, t0, Math.max(0.3, (s.parts || s.place ? 1.1 : 0.6) * (1 - t0)), !s.open);
}
const doFlip = () => { if (!busy() && !desk.done && desk.st) flipPiece(); };
function undo() {
  if (desk.spread) return busy() || endSpread();   // расправляли фигурку — назад к складыванию
  hideWays();
  if (desk.anim) settle();   // сгиб или откат ещё катится: Z не теряется, сгиб засчитывается и сразу отменяется
  if (!busy() && !desk.done && !desk.hist.length && desk.prev) return oldSheet();
  if (busy() || desk.done || !desk.hist.length) return;
  if (desk.hist.at(-1)[2] === 'flip') { const h = desk.hist.pop(); desk.n = h[1]; return flipPiece(h); }
  const was = desk.st, last = desk.hist.pop(), [st0, n0] = last[2] === 'pair' ? desk.hist.pop() : last;
  desk.st = st0; desk.n = n0;
  if (last[3]) { desk.msg = desk.wrong = ''; say(); table.face(null); return animate(last[0], was, 1, 0, 0.25, () => { table.model(last[0], colors()); animate(st0, last[0], 1, 0, 0.25, rest); }); }   // складывались по очереди — и расходятся так же
  desk.msg = desk.wrong = ''; say(); table.face(null); animate(desk.st, was, 1, 0, 0.3, rest);   // rest: лишний сгиб убрали, а поделка уже в дырке — засчитать
}
function toggleHint() {
  if (busy() || desk.done) return;
  if (desk.id) { desk.hint = (desk.hint + 1) % 3; desk.help ||= desk.hint === 2; }
  else { const list = [null, ...(desk.sheet === 'square' ? recipes() : [desk.by])]; desk.target = list[(list.indexOf(desk.target) + 1) % list.length]; }
  markHint(); redraw();
}

// Магниты. Хват липнет к углу или середине ребра, а при промахе мимо бумаги у самой кромки — на кромку.
// Сгиб где угодно, и на уровне, и в «Песочнице» — уровень учит складывать, а не угадывать сгиб рецепта (Андрей, 31.12).
// Рядом с магнитом (точка к точке или край к линии, candidates) угол ложится на него, мимо — где отпустил; Alt — совсем
// без магнитов. На уровне они ловят дальше: дырке нужна точность. Радиусы — в пикселях экрана.
const edgesOf = st => st.facets.flatMap(f => { const q = f.poly.map(x => ap(f.m, x)); return q.map((a, i) => [a, q[(i + 1) % q.length]]); });
const PX = { grab: 22, grabPlay: 32, grabEdge: 12, body: 16, fold: 48, foldTouch: 64, freeFold: 20, freeTouch: 28, move: 14, moveTouch: 24, settle: 24, sure: 14, mid: 8, latch: 18, latchTouch: 26 };   // sure — насколько магнит рецепта главнее соседних
const foldR = touch => (mode === 'free' ? (touch ? PX.freeTouch : PX.freeFold) : touch ? PX.foldTouch : PX.fold);
function perPx(p, onTable = false) {   // единиц стола на пиксель экрана у точки p
  const w = onTable ? p : onTab(p), s0 = table.toScreen(w, true), s1 = table.toScreen([w[0] + 0.05, w[1]], true), s2 = table.toScreen([w[0], w[1] + 0.05], true);
  return 0.1 / (Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) + Math.hypot(s2[0] - s0[0], s2[1] - s0[1]) || 1);
}
const near = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return [a[0] + d[0] * t, a[1] + d[1] * t]; };
function grabSnap(p, edge) {
  const u = perPx(p), segs = edgesOf(desk.st);
  let best = null, e = 1;
  const at = (q, r) => { const k = Math.hypot(q[0] - p[0], q[1] - p[1]) / (r * u); if (k < e) { e = k; best = q; } };
  for (const [a, b] of segs) { at(a, mode === 'play' ? PX.grabPlay : PX.grab); at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], PX.grab); }
  if (!best && edge) for (const [a, b] of segs) at(near(p, a, b), PX.grabEdge);
  return best || p;
}
// Рука рядом с точкой, которую игра сейчас показывает (подсказка, коуч), берёт её саму. Остальные углы на уровне ловят
// дальше, чем в «Песочнице» (PX.grabPlay): промах мимо угла держал бы точку края (пёс, первое ухо — отзыв на itch, 26.12).
const shownStep = () => hintAt()?.s ?? (desk.co && !desk.co.move ? desk.co.s : null);
const sameStep = (a, b) => !!a?.from && !!b?.from && Math.hypot(a.from[0] - b.from[0], a.from[1] - b.from[1], a.to[0] - b.to[0], a.to[1] - b.to[1]) < 1e-6;
function startNear(ev) {
  const s = shownStep(); if (mode === 'free' || moving || desk.kind === 'open' || !s?.from || !!s.place !== (desk.kind === 'inside')) return null;
  const q = table.toScreen(s.from); return Math.hypot(q[0] - ev.clientX, q[1] - ev.clientY) < RING ? s.from : null;
}
// У точки или края силуэта рука складывает, по телу листа дальше PX.body от них — переносит поделку.
function atEdge(p) {
  const r = PX.body * perPx(p), d = q => Math.hypot(q[0] - p[0], q[1] - p[1]);
  return keyPoints(desk.st).some(k => d(k) < r) || rim(desk.st.facets.map(f => f.poly.map(q => ap(f.m, q)))).some(([a, b]) => d(near(p, a, b)) < r);
}
// Варианты следующих шагов рецептов: лист совпал с рецептом в нескольких сторонах (чистый ромб — во всех восьми),
// и шаг годится в любой из них.
const variants = () => recipes().flatMap(id => tracks(id).flatMap(t => {
  const s = nextStep(id, t);   // в середине via годится и сам шаг: лепесток можно сложить и со змея
  if (t.via) return !s?.unvia ? [s, { ...turn(MODELS[id].steps[t.i], t.g, t.gs), unvia: t.via }] : [s];
  return t.flip ? [s] : nextKs(id, t).map(k => turn(MODELS[id].steps[k], t.g, t.gs));   // любой шаг, что можно сделать сейчас: нос раньше ушей
})).filter(s => s?.from && !s.open);
// Куда можно положить взятую точку: магниты листа (paper.foldTargets), точки дырки и линии рецепта. Рецепт за игрока не
// складывает — только место: куда ляжет взятый угол, если согнуть по его линии. Слои берёт рука, как при любом сгибе, и
// другой сгиб рядом ничем не хуже (Андрей, 25.12 и 31.12).
function candidates(from) {
  const out = foldTargets(desk.st, from).map(to => ({ from, to })), show = shownStep();
  for (const q of desk.holeSnaps ?? []) out.push({ from, to: table.local(q) });
  for (const s of variants()) {
    if (s.flip || !s.to || (desk.kind === 'inside' ? !s.place : s.parts) || Math.hypot(s.from[0] - from[0], s.from[1] - from[1]) > 0.3) continue;
    const { n, c } = line(s.from, s.to), k = 2 * (n[0] * from[0] + n[1] * from[1] - c), to = [from[0] - k * n[0], from[1] - k * n[1]], old = out.find(o => Math.hypot(o.to[0] - to[0], o.to[1] - to[1]) < 1e-3);
    if (old) Object.assign(old, { goal: true, shown: old.shown || sameStep(s, show) }); else out.push({ from, to, goal: true, shown: sameStep(s, show) });
  }
  // середину листа и готовую складку ищут чаще всего — в тесноте они главнее соседей
  const c0 = middle(desk.st), mid = [...centres(desk.st), ...(c0 ? [c0] : []), ...creaseTargets(desk.st, from)];
  for (const q of mid) if (Math.hypot(q[0] - from[0], q[1] - from[1]) > 0.02 && !out.some(o => Math.hypot(o.to[0] - q[0], o.to[1] - q[1]) < 1e-3)) out.push({ from, to: q });
  return out.map(c => ({ ...c, at: table.toScreen(c.to), mid: (c.goal && mode === 'play') || mid.some(q => Math.hypot(q[0] - c.to[0], q[1] - c.to[1]) < 1e-3) }));   // на уровне место рецепта ловит не слабее старой складки рядом
}
const spoiled = st => !st || check(st).length;
function foldBest(from, to) {   // рука берёт верхний слой, пришитая к нему бумага едет следом; верхний один не согнуть — всё, что под рукой
  const one = fold(desk.st, from, to, { layers: 1 });
  if (!spoiled(one)) return one;
  const all = fold(desk.st, from, to);
  return spoiled(all) ? null : all;
}
// ближайший к руке магнит, по которому сгиб возможен; рецепт при равенстве важнее, а место, которое игра сейчас показывает
// кольцом, — первым: промах мимо него не уводит угол к соседней точке. На саму соседнюю точку положить можно — её ловит latch
const insideFold = (from, to) => tuck(desk.st, from, to, fold);   // свой fold помнит шаг — иначе фигурку не выложить
// положил ровно туда, куда игра сейчас показывает, — выйдет показанный сгиб, со своими слоями; другие — картинками рядом
function asShown(c) {
  const s = shownStep(), want = s && !s.parts && !s.mountain && step(desk.st, s), k = want && shapeKey(want);
  return k ? waysOf(c.from, c.to).find(w => shapeKey(w.v) === k)?.v ?? null : null;
}
function pickCand(d, x, y, R) {
  const list = d.cands.map(c => [Math.hypot(c.at[0] - x, c.at[1] - y) - (c.shown ? PX.sure : c.mid ? PX.mid : 0), c]).filter(([e]) => e < R).sort((a, b) => !!b[1].shown - !!a[1].shown || a[0] - b[0]);
  for (const [, c] of list.slice(0, 8)) {
    if (c.pv === undefined) c.pv = (d.way && wayOf(c.from, c.to, d.way)) || (c.shown && !d.way && asShown(c)) || usual(d.kind, c.from, c.to);
    if (c.pv) return c;
  }
  return null;
}
// Рука свободна, пока далеко от магнита: лист идёт за ней. Рядом (latch) — прилипает и держит, пока не отведёшь в полтора
// раза дальше: между двумя магнитами не дрожит. Магниты тесно — радиус меньше, треть до соседа, чтобы было где вести свободно.
const latchR = (d, c) => {
  const touch = d.touch, r = mode === 'free' ? foldR(touch) : touch ? PX.latchTouch : PX.latch;
  if (c.gap === undefined) c.gap = d.cands.reduce((m, o) => { const l = Math.hypot(o.at[0] - c.at[0], o.at[1] - c.at[1]); return l > 6 && l < m ? l : m; }, Infinity);
  return Math.max(c.shown || c.mid ? (touch ? 24 : 18) : touch ? 12 : 8, Math.min(r, c.gap / 3));   // показанное место ловит и в тесноте
};
function latch(d, x, y) {
  const off = c => Math.hypot(c.at[0] - x, c.at[1] - y);
  const home = Math.hypot(d.home[0] - x, d.home[1] - y), near = d.cands.filter(c => off(c) < latchR(d, c) && off(c) < home);   // угол вернули к началу — отлип
  // середина и старая складка ловят вперёд соседей, но не точку, что уже прямо под рукой: в мелкой модели они рядом
  const mid = near.filter(c => c.mid && near.every(o => off(c) - (off(o) < 4 ? 0 : PX.mid) <= off(o))), m = mid.length && pickCand({ ...d, cands: mid }, x, y, Infinity);
  if (m) return m;
  if (d.cand && off(d.cand) < latchR(d, d.cand) * 1.5 && off(d.cand) < home && !near.some(o => off(o) < off(d.cand) - 4)) return d.cand;   // держит, пока соседний магнит не стал заметно ближе
  return pickCand({ ...d, cands: near }, x, y, Infinity);
}
// Куда угол ляжет, если отпустить: радиус щедрее, чем у latch, иначе палец кладёт сгиб чуть мимо. Ближе к началу, чем к магниту, — передумал, не сгиб
function landing(d, x, y) {
  const c = pickCand(d, x, y, foldR(d.touch));
  return c && Math.hypot(c.at[0] - x, c.at[1] - y) < Math.hypot(d.home[0] - x, d.home[1] - y) ? c : null;
}
// «Сгибается слоёв: 1 из 4» — в стопке под взятым углом; лист в один слой — ничего
const layersOf = (from, to, next) => { const [n, all] = layersIn(from, to, next); return n ? t('Сгибается слоёв: {0} из {1}', n, all) : ''; };
const layerCount = (from, to, next) => { const n = layersIn(from, to, next)[0] || 1; return `${n} ${plural(n, 'слой', 'слоя', 'слоёв')}`; };
function layersIn(from, to, next) {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, p = [from[0] + (to[0] - from[0]) / L * 0.03, from[1] + (to[1] - from[1]) / L * 0.03];
  const inside = (f, q) => covers({ poly: f.poly, m: [1, 0, 0, 1, 0, 0] }, q), all = desk.st.facets.filter(f => covers(f, p));
  if (all.length < 2) return [0, all.length];
  const n = all.filter(f => { const m = f.m, k = m[0] * m[3] - m[1] * m[2], x = p[0] - m[4], y = p[1] - m[5], q = [(m[3] * x - m[1] * y) / k, (m[0] * y - m[2] * x) / k], g = next.facets.find(o => inside(o, q)); return g && g.m.some((v, i) => Math.abs(v - m[i]) > 1e-6); }).length;
  return [n, all.length];
}
const limit = () => par(model()) + 1;   // лимит сгибов на уровне: норма и один про запас
// Перенос: тянешь за тело — поделка едет за рукой, её углы и середины краёв липнут к таким же точкам дырки.
// Места, куда лист на рецепте должен лечь, чтобы готовая фигурка оказалась в дырке: { x, y, a } на каждую сторону, в
// которую он совпал с рецептом. Впереди переворот — место будет зеркальным, пока его не знаем.
const homesAt = new WeakMap();
function homes(st) {
  if (homesAt.get(st)?.hole === desk.hole) return homesAt.get(st).l;
  const m = model(), G = m.goal ?? SYM[0], l = tracks(desk.id, st).filter(t => !t.flip && restOf(desk.id, t).filter(s => s.flip).length % 2 === 0).flatMap(({ g }) => {
    const k = [G[0] * g[0] + G[1] * g[2], G[0] * g[1] + G[1] * g[3], G[2] * g[0] + G[3] * g[2], G[2] * g[1] + G[3] * g[3]];
    return k[0] * k[3] - k[1] * k[2] > 0 ? [{ x: desk.holeAt[0], y: desk.holeAt[1], a: Math.atan2(k[2], k[0]) }] : [];
  });
  homesAt.set(st, { hole: desk.hole, l });
  return l;
}
function magnet(T, px) {   // на сколько сдвинуть поделку, чтобы встала к дырке: своё место по рецепту, если рядом, иначе — где совпадёт больше точек
  const e = perPx(desk.holeSnaps[0], true) * px;
  for (const h of homes(desk.st)) if (Math.hypot(h.x - T.x, h.y - T.y) < e && Math.cos(h.a - T.a) > 1 - 1e-6) return [h.x - T.x, h.y - T.y];
  return pull(snapsOf(polysOf(desk.st, T)), desk.holeSnaps, e);
}
function dragMove(d, ev) {
  const w = table.onTable(ev);
  if (!w) return;
  let T = { ...d.T0, x: d.T0.x + w[0] - d.w0[0], y: d.T0.y + w[1] - d.w0[1] };
  const s = desk.holeSnaps && magnet(T, ev.pointerType === 'touch' ? PX.moveTouch : PX.move);
  if (s) T = { ...T, x: T.x + s[0], y: T.y + s[1] };
  if (!!s !== d.snapped) { d.snapped = !!s; if (s) sfx.tap(); }
  desk.T = T; table.place(T); showFit();
}
// насколько жест продвинулся вдоль стрелки шага: 0 — у начала, 1 — дотянул. «Раскрыть» берёт клапан за любое место
function progress(d, s) {
  const o = s.op ? d.from : s.from, v = [s.to[0] - s.from[0], s.to[1] - s.from[1]], w = [d.to[0] - o[0], d.to[1] - o[1]];
  return Math.max(0, Math.min(1, (v[0] * w[0] + v[1] * w[1]) / (v[0] * v[0] + v[1] * v[1])));
}

// «Раскрыть» за точку p: что даёт сама бумага, и шаги рецепта, где складывается всё разом (бабочка, лягушка) или со змея
const opensAt = p => { const l = variants().filter(s => s.parts && Math.hypot(p[0] - s.from[0], p[1] - s.from[1]) < 0.3); return [...l.filter(s => s.unvia), ...openings(desk.st, p), ...l.filter(s => !s.unvia)]; };
const tc = $('#table');
// Где рука взяла лист: точка в раскладке (у плоского листа это координаты стола). Берётся по 3D-сетке, поэтому
// поднятый флап хватается там, где его видно, а не по столу под ним; дальше рука идёт по плоскости взятой бумаги.
function grabAt(ev) {
  const h = table.pick(ev), w = table.toWorld(ev), f = h && ownersIn(desk.st, h.fin)[h.fi];
  return f ? { h, f, p: ap(f.m, h.s), w, z: table.z } : w && { p: w, w, z: table.z };
}
// Телефон (разбор критика, п. 5): палец закрывает угол — точка приземления на 72 px выше пальца, выезжает плавно
// за первые 40 px протяжки; где она, видно в лупе.
const lifted = (ev, d) => (ev.pointerType !== 'touch' ? ev
  : { clientX: ev.clientX, clientY: ev.clientY - 72 * Math.min(1, Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) / 40), pointerType: 'touch', altKey: ev.altKey });
const handAt = (ev, g) => {
  if (!g.h) return table.toWorld(ev, g.z);   // высота — какой была при хвате: лист приподнят, рука не должна ехать с ним
  const s = table.onPlane(ev, g.h);
  return s && ap(g.f.m, s);
};
// Кольцо подсказки на экране: нажал в RING пикселях от него — рука берёт ровно точку шага, какой бы слой ни был
// под пальцем, и вид не крутится.
const RING = 36;
const atRing = (ev, s = hintAt()?.s) => s?.from && Math.hypot(...table.toScreen(s.from).map((v, i) => v - [ev.clientX, ev.clientY][i])) < RING ? s : null;
// над бумагой (или у её угла, у начала шага рецепта) левая кнопка складывает, над пустым столом — крутит вид («Свободно»)
function overPaper(ev) {
  if (table.soft) return !!table.pick(ev);   // готовая фигурка: за бумагу — расправлять, за пустое — крутить
  if (!desk.st || desk.done) return false;
  if (atRing(ev) || table.pick(ev)) return true;
  const w = table.toWorld(ev);
  if (!w) return false;
  if (mode !== 'free' && nexts().some(s => Math.hypot(w[0] - s.from[0], w[1] - s.from[1]) < 0.3)) return true;
  return keyPoints(desk.st).some(k => Math.hypot(k[0] - w[0], k[1] - w[1]) < 0.09) || grabSnap(w, true) !== w;   // у кромки — тоже бумага
}
// решаем при нажатии, до OrbitControls (он слушает сам холст): на тачскрине наведения не бывает
// Двойное нажатие (пальцем или мышью) по столу или по телу листа возвращает вид; кнопка для этого видна, только пока вид сдвинут
let tapAt = null, tapped = null;
$('#stage').addEventListener('pointerdown', ev => { tapAt = ev.target === tc && ev.isPrimary && !ev.button ? { x: ev.clientX, y: ev.clientY, t: ev.timeStamp } : null; }, true);
$('#stage').addEventListener('pointerup', ev => {
  const a = tapAt; tapAt = null; if (!a || ev.timeStamp - a.t > 500 || Math.hypot(ev.clientX - a.x, ev.clientY - a.y) > 10 || desk.armed) return void (tapped = null);
  if (tapped && a.t - tapped.up < 350 && Math.hypot(a.x - tapped.x, a.y - tapped.y) < 40) { tapped = null; if (table.loose) { table.recenter(TOP); sfx.tap(); } } else tapped = { ...a, up: ev.timeStamp };
});
table.watch(on => { $('#recenter').hidden = !on; hideWays(); showFit(); });
let downAt = null;   // нажали по пустому столу: отпустили там же — это лист на столе (newSheet), а не поворот вида
// Встроенный браузер (Telegram на iPhone) — окно, которое закрывают, потянув вниз: лист тащат к дырке, а едет всё окно.
// touch-action от этого не спасает, поэтому касания стола и полки гасим сами; кнопкам нужен click — у них только сдвиг
const still = ev => { if (ev.cancelable && !ev.target.closest('.pop, input, textarea')) ev.preventDefault(); };   // окна со списками листаются
for (const id of ['#table', '#shelfCv']) for (const e of ['touchstart', 'touchmove']) $(id).addEventListener(e, still, { passive: false });
for (const id of ['#app', '#shelfCard']) $(id).addEventListener('touchmove', still, { passive: false });
$('#stage').addEventListener('pointerdown', ev => { if (ev.target !== tc || !ev.isPrimary) return; const on = overPaper(ev); downAt = on || desk.pick ? null : [ev.clientX, ev.clientY]; table.leftRotates(!on, ev.pointerType === 'touch'); }, true);
// второй палец или прерванный жест: сгиб отменяется, лист лежит как лежал
// отпустил — фигурка так и стоит; на уровне она уже на полке, поза уходит в её запись
function letGo() { table.drop(); if (desk.rec) keepPose(desk.rec, table.packed()); }
function dropDrag() { if (desk.drag?.soft) { desk.drag = null; return letGo(); } if (desk.drag) { const { move } = desk.drag; desk.drag = desk.preview = null; table.marker(null); if (move) return rest(); table.model(desk.st, colors()); redraw(); } }   // перенос прервали — лист остался, где был
tc.addEventListener('pointercancel', dropDrag);
tc.addEventListener('pointerdown', ev => {
  if (!ev.isPrimary) return dropDrag();
  if (table.soft && ev.button === 0 && table.controls.mouseButtons.LEFT == null) { if (table.hold(ev)) { desk.drag = { soft: true }; tc.setPointerCapture(ev.pointerId); sfx.grab(); } return; }
  if (ev.button !== 0 || busy() || !desk.st || desk.done) return;
  if (desk.pick) return pickTarget(ev);
  hideWays();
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
  const start = ring ? null : startNear(ev), p = ring ? ring.from : start ?? grabSnap(g.p, !g.h), at = table.toScreen(p), ops = desk.kind === 'open' && !ring && !moving ? opensAt(p) : null;
  if (!ring && !start && !ops?.length && (moving || folded() || !atEdge(g.p))) {   // по телу листа (сложенную или с «Двигать» — за что угодно) — перенос, мимо бумаги и краёв — ничего
    if (!g.h && !atEdge(g.p)) return;
    const w = table.onTable(ev);
    if (!w) return;
    desk.drag = { move: true, w0: w, T0: { ...desk.T }, snapped: false };
    tc.setPointerCapture(ev.pointerId); sfx.grab();
    return;
  }
  if (desk.id && desk.n >= limit()) { desk.msg = `<span class="bad">${t('Сгибы кончились: «Назад» или «Заново»')}</span>`; sfx.miss(); return say(); }
  if (ops && !ops.length) { desk.msg = `<span class="bad">${buried(desk.st, p) ? WHY.under() : WHY.open()}</span>`; sfx.miss(); return say(); }
  desk.drag = {
    from: p, home: at, grab: g, ring, shown: 0, x0: ev.clientX, y0: ev.clientY, off: [at[0] - ev.clientX, at[1] - ev.clientY], cands: ops ? [] : candidates(p), kind: desk.kind,
    // шаг целиком жестом по его стрелке — только за кольцо подсказки или с включённым «Раскрыть»: рецепт руку не перехватывает
    recs: ring ? [ring] : ops ?? [],
  };
  desk.msg = ''; say();
  tc.setPointerCapture(ev.pointerId); sfx.grab();
  table.hint(ops ? desk.st : null, ops?.at(-1)); hideWays(); table.ghost(null); table.marker(p); table.dots(null); table.face(null);   // «Раскрыть»: сразу видно, куда тянуть
});
// второй тап: цель — ближайший магнит (палец толстый — радиус как у касания), в «Свободно» без него — точка тапа;
// тот же угол ещё раз — передумал
function pickTarget(ev) {
  const d = desk.pick, at = table.toScreen(d.from);
  if (Math.hypot(at[0] - ev.clientX, at[1] - ev.clientY) < 24) return unpick();
  let c = pickCand(d, ev.clientX, ev.clientY, foldR(true));
  if (!c) { const to = handAt(ev, d.grab), pv = to && usual(d.kind, d.from, to); if (pv) c = { from: d.from, to, pv }; }
  if (!c) { sfx.miss(); desk.msg = `<span class="bad">${t('Так не сложить')}</span>`; return say(); }
  const pv = shape(c.pv); sfx.tap(); d.cand = c; table.model(pv, colors()); table.pose(desk.st, pv, LIFT / Math.PI); table.marker(c.to);   // почти лёг, как под рукой
  $('#foldBtn').hidden = false; desk.msg = t('Проверь и нажми «Сложить»'); say();
}
function unpick() {
  if (!desk.pick) return;
  desk.pick = null; $('#foldBtn').hidden = true; table.marker(null); table.model(desk.st, colors()); table.pose(desk.st, desk.st, 1); desk.msg = ''; redraw();
}
function foldPicked() {
  const c = desk.pick?.cand;
  if (!c) return;
  desk.pick = null; $('#foldBtn').hidden = true; table.marker(null);
  showWays(null, c.from, c.to, c.pv, 0, 0); keepWays(c.from, c.to, null, shape(c.pv)); commitMove(c.pv, LIFT / Math.PI, 0.3);
}
const WHY = {
  thick: n => t('Слишком толсто: на сгибе {0} {1}, бумага не согнётся', n, plural(n, 'слой', 'слоя', 'слоёв')), tear: () => t('Так бумага порвётся'),
  pierce: () => t('Складка проткнёт слой бумаги'), cross: () => t('Складки пройдут сквозь слои'),
  none: () => t('Линия сгиба мимо бумаги или сдвигает весь лист'), flap: () => t('Внутрь уходит только клапан в два слоя со сгибом по краю'),
  under: () => t('На этом клапане лежит другой: сначала раскрой или отогни верхний'),
  open: () => t('Тут нечего раскрыть: нужен клапан из двух слоёв или угол верхнего слоя'),
};
tc.addEventListener('pointermove', ev => {
  const d = desk.drag;
  if (!d || !ev.isPrimary) return;
  if (d.move) return dragMove(d, ev);
  if (d.soft) return table.drag(ev);
  dragFold(ev);
});
function dragFold(ev) {
  const d = desk.drag; d.ev = { clientX: ev.clientX, clientY: ev.clientY, pointerType: ev.pointerType, altKey: ev.altKey };
  // за кольцо бумага и так идёт ровно по стрелке: палец ведут прямо по ней, а вынос на 72 px уводил короткий шаг вбок
  const e = d.ring ? ev : lifted(ev, d), hand = handAt(e, d.grab);
  if (!hand) return;
  // взял угол с промахом — за первые 40 px протяжки он приходит под руку: лист идёт за указателем, магниты меряют от него же
  const slip = Math.max(0, 1 - Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) / 40);
  d.touch = ev.pointerType === 'touch'; d.at = [e.clientX + d.off[0] * slip, e.clientY + d.off[1] * slip];
  const v = [hand[0] - d.from[0], hand[1] - d.from[1]], far = Math.hypot(...v) > 0.05;
  d.to = hand;
  // из того, что раскроется за эту точку, — то, куда тянут; тянут кто вбок, кто по дуге, поэтому угол щедрый
  const cos = s => { const w = [s.to[0] - s.from[0], s.to[1] - s.from[1]]; return (v[0] * w[0] + v[1] * w[1]) / Math.hypot(...v) / Math.hypot(...w); };
  const rec = far && d.recs.map(s => [cos(s) + (s.unvia ? 0.02 : 0), s]).filter(([c]) => c > 0.45).sort((a, b) => b[0] - a[0])[0]?.[1];
  if (rec) {   // тянет по стрелке шага рецепта: бумага идёт за рукой по этому шагу
    if (d.rec !== rec) { d.rec = rec; d.next = rec.unvia ? null : rec.next ?? step(desk.st, rec); d.one = d.next; if (d.next && !rec.parts && !rec.op) d.next = shape(d.next); if (d.next) table.model(d.next, colors()); }
    d.t = progress(d, rec) * 0.92; d.goal = d.next && { next: d.next, t: d.t };
    table.marker(null); table.hint(desk.st, rec.op ? rec : null);
    if (desk.msg) { desk.msg = ''; say(); }
    return;
  }
  if (d.kind === 'open') return;   // тянет не по стрелке — лист ждёт
  d.rec = null;
  // магнит у руки — сгиб ровно к нему, маркер прыгает со щелчком; без магнита лист идёт за рукой. Отпустишь — ляжет
  // к магниту поблизости (land), он отмечен кольцом; в «Свободно» без магнита рядом — так, как держит рука
  const alone = ev.altKey, c = alone ? null : latch(d, ...d.at), land = c || alone ? null : landing(d, ...d.at);
  d.land = land;
  if (c?.to !== d.cand?.to) { if (c) sfx.tap(); d.cand = c; }
  const rv = c ? null : d.way && wayOf(d.from, hand, d.way) ? wayOf(d.from, hand, d.way) : d.kind === 'inside' ? insideFold(d.from, hand) ?? fold(desk.st, d.from, hand, { place: 'inside' }) : foldBest(d.from, hand) ?? fold(desk.st, d.from, hand, { layers: 1 });
  let bad = c ? [] : rv ? check(rv) : far ? [{ k: d.kind === 'inside' ? 'flap' : 'none' }] : []; let pv = c ? c.pv : rv && !bad.length ? rv : null;
  if (!pv && land) { pv = land.pv; bad = []; }   // так, как держит рука, не согнуть, а рядом есть куда — показываем сразу его
  d.why = bad.length ? `<span class="bad">${WHY[bad[0].k]?.(bad[0].n) ?? t('Так не сложить')}</span>` : '';
  d.free = far && pv; const goal = pv && c?.to || (pv === land?.pv && land?.to) || hand; d.now = pv && far ? { from: d.from, to: goal, pv } : null;
  table.marker(c ? c.to : d.touch ? hand : null, land?.to);   // на телефоне точка видна всегда: палец её закрывает
  if (c) d.at = c.at;
  table.hint(desk.st, bad.length && far ? { from: d.from, to: hand, bad: true } : null);
  desk.preview = pv;
  const twin = desk.both && pv && far ? pairOf(pv) : null; table.ghost(twin?.seq ? desk.st : null, twin);   // вторая сторона ляжет следом — пока видно, куда
  if (!d.now) { stripKey = ''; $('#ways').hidden = true; } else if (c || land || performance.now() - stripAt > 120) { stripAt = performance.now(); showWays(d, d.from, goal, pv, ...d.at); }
  const lay = pv && far ? layersOf(d.from, hand, pv) : '';   // стопка: сколько слоёв берёт рука
  if (lay !== (d.lay ?? '')) { d.lay = lay; $('#tip').textContent = lay; fitHint(); }
  if (d.kind === 'inside') $('[data-act="inside"]').classList.toggle('no', far && !pv);   // этот клапан внутрь не уйдёт — чип серый
  const face = pv && shape(pv); table.model(face || desk.st, colors());
  if (pv) d.goal = { next: face, t: LIFT / Math.PI };
  else { d.goal = null; d.shown = 0; table.pose(desk.st, desk.st, 1); }   // такой сгиб невозможен — лист лежит
}
tc.addEventListener('pointerup', ev => {
  if (!ev.isPrimary) return;
  const d = desk.drag, pv = desk.preview, ring = hintAt()?.s;
  desk.drag = null; desk.preview = null; table.marker(null); $('[data-act="inside"]').classList.remove('no');
  if (!d) return;
  if (d.move) { if (d.snapped) sfx.snap(); return rest(); }
  if (d.soft) return letGo();
  // нажал кольцо подсказки и отпустил — ждём второе нажатие, туда, куда класть угол
  if (ring?.from && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6 && Math.hypot(d.from[0] - ring.from[0], d.from[1] - ring.from[1]) < 0.3) {
    desk.armed = true; desk.msg = t('Теперь нажми туда, куда положить угол'); sfx.grab(); return redraw();
  }
  if (d.kind === 'open' && !d.rec && !d.ring) { desk.msg = t('Тяни по стрелке'); return redraw(); }
  if (d.rec) {
    hideWays();
    if (progress(d, d.rec) > 0.5 || foldError(d, d.rec) < 1) return d.one && !d.rec.parts && !d.rec.op && desk.both ? commitMove(d.one, d.shown, 0.6 * (1 - d.shown)) : doStep(d.rec, d.shown);   // дальше половины стрелки — шаг сделан
    sfx.miss(); desk.msg = `<span class="bad">${t('Тяни дальше, до конца стрелки')}</span>`;
    return d.next ? animate(desk.st, d.next, d.shown, 0, 0.3, redraw) : redraw();
  }
  const to = d.cand ?? d.land;
  const lay = (pv, q) => { showWays(d, d.from, q, pv, ...d.at); keepWays(d.from, q, d.way ?? (d.kind === 'inside' ? 'in' : null), shape(pv)); commitMove(pv, d.shown, 0.3); };
  if (to) { if (!d.cand) sfx.tap(); return lay(to.pv, to.to); }
  if (d.free) return lay(pv, d.now.to);
  hideWays();
  // телефон: тап по углу без протяжки — угол выбран; дальше тап туда, куда его положить, и «Сложить»
  if (ev.pointerType === 'touch' && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 8) {
    desk.pick = { ...d, cand: null }; desk.msg = t('Теперь нажми туда, куда положить угол'); sfx.grab(); redraw(); return table.marker(d.from);
  }
  // не прилипло (или в «Свободно» так не сложить): лист ложится обратно, сгиб не тратится
  if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 8 && d.why) { sfx.miss(); desk.msg = d.why; }
  if (pv) return animate(desk.st, shape(pv), d.shown, 0, 0.25, redraw);
  redraw();
});
addEventListener('keydown', ev => {
  if (mode === 'shelf' && shelfPops.some(p => !$(p).hidden)) { if (ev.key === 'Escape') closeShelfPops(); return; }   // открыто окно — полка не слушает
  if (/^(SELECT|INPUT|TEXTAREA)$/.test(ev.target.tagName)) return;
  const k = ev.key.toLowerCase();
  if (onShelf() && (k === 'escape' ? shelf3d.put() : !(ev.target.closest?.('button') && k === 'enter') && shelf3d.key(k))) return ev.preventDefault();
  if (['shelf', 'levels', 'net'].includes(mode) && k === 'escape') return go('menu');
  if (mode !== 'play' && mode !== 'free') return;
  if (!$('#choose').hidden && /^[123]$/.test(k)) return $('#choose .three').children[k - 1].click();
  if (!$('#choose').hidden && k !== 'escape') return;
  if (k === 'escape' && !$('#papers').hidden) return act.papersClose();
  if ((desk.drag?.cands || alt) && k === ' ') { ev.preventDefault(); return nextWay(); }
  if (desk.drag?.cands && (k === 'i' || k === 'ш')) { const l = desk.drag.now && waysOf(desk.drag.now.from, desk.drag.now.to); if (l?.some(w => w.k === 'in')) choose(desk.drag.way === 'in' ? '1' : 'in'); return; }
  if (k === 'b' || k === 'и') return toggleBoth();
  if (alt && !['shift', 'alt', 'control', 'meta'].includes(k)) hideWays();
  if (k === 'escape') act.levels();
  else if (k === '0') table.recenter(TOP);
  else if (k === 'z' || k === 'я') undo();
  else if (k === 'f' || k === 'а') doFlip();
  else if (k === 'q' || k === 'й') spinPiece(1);
  else if (k === 'e' || k === 'у') spinPiece(-1);
  else if (k === 'h' || k === 'р') toggleHint();
  else if (k === 'i' || k === 'ш') toggleKind('inside');
  else if (k === 'o' || k === 'щ') toggleKind('open');
  else if (k === 'm' || k === 'ь') toggleMove();
});

// ---------- уровни: цель в окошке, бумага на выбор, финал и полка ----------
// Готовая модель в 2D: белая сторона и выбранная бумага, узор идёт по граням. Повёрнута, как в финале (самолёт — боком).
// У фигур Андрея вместо модели — дырка в пенке, в которую лист должен лечь.
// Лист в 2D, как на схеме: грани по слоям, ровная сторона и узор бумаги идут по граням; целиком в рамку [x, y, w, h]
// (span — не крупнее листа такого размера). Отдаёт P — точка листа → холст — и масштаб k. flat — силуэтом, как дырка.
// Стопка, как её рисуют в книгах: нижние слои чуть выглядывают (paper.fan). → Map(грань → многоугольник в координатах листа)
function layersOut(st, R, step) {
  const { dir, gap } = fan(st), w = [R[0] * dir[0] + R[2] * dir[1], R[1] * dir[0] + R[3] * dir[1]];
  return new Map(st.facets.map(f => { const m = f.m, d = m[0] * m[3] - m[1] * m[2], v = [(m[3] * w[0] - m[1] * w[1]) / d, (m[0] * w[1] - m[2] * w[0]) / d]; return [f, f.poly.map(p => { const g = gap(p) * step; return [p[0] + v[0] * g, p[1] + v[1] * g]; })]; }));
}
function drawState(g, st, [bx, by, bw, bh], { pp = paper, angle = 0, flat = false, axis = false, span = 0, more = [], scale = 0, at = null, layers = 0 } = {}) {   // layers — раздвинуть слои на столько точек (layersOut); scale — свой масштаб вместо «во весь ящик», at — и место: [k, ox, oy]
    // more — ещё точки, которые должны влезть
  const c = Math.cos(angle), s = Math.sin(angle), R = [c, -s, s, c];   // поворот как в ap: [x·c − y·s, x·s + y·c]
  const pts = [...st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), ...more].map(p => rot(R, p)), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = at?.[0] ?? (scale || Math.min(bw, bh) / Math.max(x1 - x0, y1 - y0, span)), ox = at?.[1] ?? bx + bw / 2 - (x0 + x1) / 2 * k, oy = at?.[2] ?? by + bh / 2 + (y0 + y1) / 2 * k;
  const ink = flat ? '#331541' : patternIn(g, pp, UVK, axis);
  g.lineJoin = 'round';
  const out = layers ? layersOut(st, R, Math.min(layers, Math.max(x1 - x0, y1 - y0) * k / 45) / k) : null;
  for (const f of [...st.facets].sort((a, b) => a.layer - b.layer)) {
    const m = mul(R, f.m);
    g.setTransform(k * m[0], -k * m[2], k * m[1], -k * m[3], ox + k * m[4], oy - k * m[5]);
    g.beginPath(); (out?.get(f) ?? f.poly).forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath();
    g.fillStyle = flat ? ink : m[0] * m[3] - m[1] * m[2] > 0 ? pp.solid : ink; g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (!flat) { g.strokeStyle = 'rgba(16,11,39,.35)'; g.lineWidth = Math.max(1, Math.min(bw, bh) / 170); g.stroke(); }
  }
  return { k, ox, oy, P: q => { const r = rot(R, q); return [ox + r[0] * k, oy - r[1] * k]; } };
}
// Готовая модель: белая сторона и выбранная бумага, повёрнута, как в финале (самолёт — боком). У фигур Андрея вместо
// модели — дырка в пенке, в которую лист должен лечь.
function drawFigure(cv, id, pp = paper, pad = 0.08, flat = MODELS[id].hole) {   // flat — силуэтом, как дырка на доске
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, md = MODELS[id], a = Math.min(W, H) * (1 - 2 * pad);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (flat) { g.fillStyle = '#f3b5a8'; g.fillRect(0, 0, W, H); }
  const { k, P } = drawState(g, flatOf(id), [(W - a) / 2, (H - a) / 2, a, a], { pp, angle: md.rot, flat, axis: !!md.paper, span: md.hole ? size(pathOf(id)[0]) / 2 : 0 });
  if (flat) return;
  g.fillStyle = '#1d1d1d';   // глаза и нос пса и кота
  for (const e of md.eyes) { g.beginPath(); g.arc(...P(e), k * 0.05, 0, 7); g.fill(); }
  if (md.nose) { g.beginPath(); g.arc(...P(md.nose), k * 0.04, 0, 7); g.fill(); }
}
const size = st => { const q = st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };   // дырка — в размер листа, а не во всё окошко
const rot = (R, p) => [R[0] * p[0] + R[1] * p[1], R[2] * p[0] + R[3] * p[1]];
const mul = (R, m) => [R[0] * m[0] + R[1] * m[2], R[0] * m[1] + R[1] * m[3], R[2] * m[0] + R[3] * m[2], R[2] * m[1] + R[3] * m[3], ...rot(R, [m[4], m[5]])];   // поворот после аффинной грани
function toast(html) {
  const t = $('#toast'), over = !['play', 'free'].includes(mode), home = over ? document.body : $('#stage'); if (t.parentNode !== home) home.append(t);   // на столе — внизу стола, на других экранах — поверх них
  t.classList.toggle('over', over); t.innerHTML = bare(html); t.classList.add('show'); t.classList.toggle('bad', html.includes('bad'));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
// Свой лист у каждого уровня (Кирилл, 22.12): бумага меняется от уровня к уровню, у моделей — под стать. Свои уровни — в
// выбранной; полка «сложить ещё раз» — в той, что на снимке (nextPaper). В «Свободно» — снова выбранная игроком.
// лицо листа не розовое (горошек, стрелы): на розовом столе лист пропадает
const LOOK = { turn: 'teal', over: 'plum', half: 'stripes', corner: 'foliage', ell: 'check', house: 'stars', strip: 'waves', double: 'shippo', hex: 'kikko',
  blintz: 'dragon', inside: 'red', crease: 'dots', base: 'asanoha', bell: 'sakura', squash: 'koch', petal: 'eucalyptus', zmey: 'julia', tulip: 'sakura', dog: 'momiji', cat: 'stripes',
  cup: 'teal', gull: 'waves', hat: 'check', plane: 'stars', swan: 'koch', crane: 'red', dart: 'asanoha', glider: 'sasa', whale: 'newton',
  penguin: 'koch', kabuto: 'shippo', cicada: 'ginkgo', popper: 'fern', flapper: 'plum', elephant: 'dots', fighter: 'yagasuri', heart: 'red',
  fish: 'koi', lion: 'shippo', panda: 'ink', butterfly: 'sunset', frog: 'teal', mantis: 'kikko' };
let nextPaper = null;
const nextLevel = () => (level + 1 < LEVELS.length ? level + 1 : -1);
function startLevel(n, intro = false) {
  level = (n + LEVELS.length) % LEVELS.length;
  const id = LEVELS[level];
  const own = LOOK[id] ? paperById(LOOK[id]) : paper, ask = intro && !nextPaper;
  paper = nextPaper ?? own; nextPaper = null; markPaper();
  $('#win').hidden = true;
  start(id, intro && !ask);
  if (ask) askPaper(own);
}
// Сложена, но лежит лицом вниз (силуэт с изнанки тот же) или остался один переворот: в финале перевернётся сама.
function faceDown(id) {
  const t = track(id), r = t && !t.via ? restOf(id, t) : [];
  return !!t && (t.flip || !!r.shift()?.flip) && r.every(s => s.open);
}
// Звёзды: влезло; заполнено на 100 %; сгибов не больше нормы. Подсказка снимает одну.
function finishLevel(f) {
  if (!model().hole && !model().stage && faceDown(desk.id)) return flipPiece(null, () => finishLevel(f));
  const id = desk.id, m = model(), st = posed(desk.st, id), n = Math.max(1, 1 + (f.fill >= 0.98 ? 1 : 0) + (desk.n <= par(m) ? 1 : 0) - (desk.help ? 1 : 0));
  desk.done = true; sfx.crease(); table.flashAll();
  if ((stars[id] || 0) < n) { stars[id] = n; store.set('origami.stars', stars); }
  redraw();
  const win = () => { if (mode === 'play' && desk.st === st) { showWin(n); confetti(); sfx.win(); } };   // успели уйти или начать заново — молчим
  if (m.hole || m.stage) return setTimeout(win, 450);   // лист лёг в дырку; ступенька — ещё не модель
  const show = () => {
    table.face(faceOf(st)); table.showcase(st, m.rot - spin(id, st), m.high ?? true); say();   // фигурка встаёт, раскрывается и крутится; дальше её расправляет игрок
    setTimeout(() => { if (mode === 'play' && desk.st === st) { desk.rec = putOnShelf(m.of ?? id, MODELS[m.of ?? id].name); win(); } }, 2200);
  };
  if (st.folds === desk.st.folds) { desk.st = st; table.model(st, colors()); return show(); }
  table.model(st, colors());   // на рецепте: крылья расправляются сами
  animate(desk.st, st, 0, 1, 0.9, () => { desk.st = st; show(); });
}
const foldRec = (steps, sheet, st, turn) => { const { steps: _, sheet: s, turn: a } = levelData('', '', [], sheet, turn); return { ...(s && { sheet: s }), ...(a && { turn: a }), steps, ang: st.folds.map(f => f.angle ?? null) }; };
function putOnShelf(id, name, fold = null) {   // → запись
  shelf.unshift({ id, name, paper: paper.id, t: Date.now(), ...(fold ? { fold } : MODELS[id] ? {} : { img: table.snap() }) });
  saveShelf();
  return shelf[0];
}
function saveShelf() { for (let k = shelf.length; k > 0 && !store.set('origami.shelf', shelf.slice(0, k)); k--); }   // не влезает — без самых старых
function keepPose(x, pose) { if (pose) { x.pose = pose; if (!x.src) saveShelf(); } }   // чужую гнут, пока она в руках
function winWords() {
  const m = model(), k = par(m), M = MODELS[m.of] ?? m;
  $('#winTitle').textContent = m.hole || m.stage ? t('Влезло!') : t(M.fem ? '{0} готова!' : M.neut ? '{0} готово!' : '{0} готов!', t(M.name));
  $('#winText').textContent = t('{0} {1} при норме {2} · {3}', desk.n, plural(desk.n, 'сгиб', 'сгиба', 'сгибов'), k, t(desk.help ? 'с подсказкой' : 'без подсказки'));
  $('#winFact').innerHTML = m.hole || m.stage || !M.fact ? '' : (M === MODELS.crane && wish()) || t(M.fact); $('#winFact').hidden = !$('#winFact').textContent;   // одна фраза о модели, не у всех
  $('[data-act="next"]').textContent = t(nextLevel() < 0 ? 'На полку' : 'Дальше');
}
function showWin(n) {
  winWords();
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
  $('#levels').replaceChildren(...LEVELS.map((id, i) => {
    const m = MODELS[id], s = stars[id] || 0, el = document.createElement('button');
    el.className = 'lv' + (s ? ' done' : ''); el.setAttribute('aria-label', t('Уровень {0}, {1}', i + 1, t(m.name)) + (s ? t(', звёзд: {0}', s) : ''));
    el.innerHTML = `<canvas width="104" height="104"></canvas><small>${t('Уровень {0}', i + 1)}</small><span>${t(m.name)}</span><i>${'★'.repeat(s)}<u>${'★'.repeat(3 - s)}</u></i>`;
    drawFigure(el.querySelector('canvas'), id, paper, 0.12, true);   // все карточки — как дырка на доске
    el.onclick = () => go('play', i, true);
    return el;
  }));
}
// Полка (shelf.js): фигурку берут, крутят и ставят обратно или складывают ещё раз в той же бумаге. Журавлики считаются
// до тысячи (сэмбадзуру). Запись помнит, как сложено: у моделей — рецепт по id, у своих и расправленных руками — fold:
// { sheet, steps, ang } — шаги и углы сгибов; pose — как её расправили (soft.pack). Снимок (img) — только у старых записей.
let shelf3d = null, inHand = null;
function figureOf(x) {
  const M = Object.hasOwn(MODELS, x.id) ? MODELS[x.id] : null, pp = paperById(x.paper);
  const eyes = g => (M ? eyesOf(M, g) : []);
  try {
    if (x.fold) {
      const flat = stepsOf(x.fold).reduce(step0, sheet(piecesOf(x.fold))), tr = M && track(x.id, flat), st = M ? posed(flat, x.id) : flat;
      return { key: 'fold' + x.t, pose: x.pose, pp, axis: (x.fold.sheet ?? 'square') !== 'square', rot: M ? M.rot - spin(x.id, flat) : 0, eyes: tr ? eyes(unturn(tr.g)) : [],
        st: { facets: st.facets, folds: st.folds.map((f, i) => (x.fold.ang[i] == null ? f : { ...f, angle: x.fold.ang[i] })), soft: st.soft } };
    }
    if (M && !M.hole) return { key: x.pose ? 'pose' + x.t : x.id, pose: x.pose ?? POSES[x.id], pp, st: pathOf(x.id).at(-1), rot: M.rot, axis: !!M.paper, eyes: eyes(SYM[0]) };
  } catch { /* рецепт с тех пор изменился */ }
  return /^data:image\//.test(x.img) ? null : { key: 'sheet', pp, st: sheet(), rot: 0, axis: false, eyes: [] };
}
const nameOf = x => (x.src ? x.name : t(MODELS[x.id]?.name ?? x.name)), cranes = () => shelf.filter(x => x.id === 'crane').length;
// Тысяча журавликов (просьба Кирилла, 22.12): сложившему открывается почта
const wish = () => (cranes() < 1000 ? '' : `${t('Раз уж ты сложил 1000 журавликов — напиши, бро. Вдруг смогу чем-нибудь помочь с желанием')}: <a href="mailto:contact@ratphoon.com">contact@ratphoon.com</a>`);
function buildShelf(keep = false) {   // keep — окно «Добавить» остаётся открытым
  if (!keep) closeShelfPops();
  $('#bringCode').placeholder = t('Код фигурки');
  $('#shelfNote').textContent = shelf.length ? t('Сложено: {0} · журавликов {1} из 1000', shelf.length, cranes()) : t('Пока пусто: сложи первую фигурку, и она встанет сюда');
  $('#wish').innerHTML = wish(); $('#wish').hidden = !wish();
  $('#shelfNote').title = t('Кто сложит тысячу журавликов, тому сбудется желание');
  $('#shelfNote').hidden = false; makeShelf3d(); showShelf(shelf);
}
const onShelf = () => mode === 'shelf' || mode === 'net';   // своя и чужая — одна полка
function makeShelf3d() {
  shelf3d ??= makeShelf($('#shelfCv'), { figure: figureOf, name: nameOf, pad: () => $('#shelf .bar').offsetHeight, grabbed: () => sfx.grab(), posed: keepPose, pick: x => {
    sfx[x ? 'tap' : 'flip'](); $('#shelfCard').hidden = !x; $('#shelf').classList.toggle('held', !!x);
    if (!x) return;
    inHand = x; $('#shelfCard b').textContent = nameOf(x);
    if (x.src) { const k = par(x.src.data); $('#shelfCard small').textContent = `${k} ${plural(k, 'сгиб', 'сгиба', 'сгибов')}`; return markVotes(x.src); }
    $('#shelfCard small').textContent = t('Бумага «{0}»', t(paperById(x.paper).name)); markPost();
  } });
}
function showShelf(list) { $('#shelfCard').hidden = true; $('#shelf').classList.remove('held'); shelf3d.show(list); }
function refold() {
  const i = levelOf(inHand.id);
  if (i >= 0) { nextPaper = paperById(inHand.paper); return go('play', i); }
  let d = null; try { d = heldLevel(); } catch { /* рецепта больше нет */ }
  if (d) return foldBy(d, 'own-' + inHand.t);
  store.set('origami.paper', inHand.paper); go('free');
}
// «Свободно» → полка: фигурка встаёт, её расправляют руками (тянут клапаны), второе «На полку» снимает её как видно
// и ставит на полку, потом лист ложится обратно; «Назад» — складывать дальше. Сложил известную модель — она и
// подписана (журавлики идут в счёт тысячи) и встаёт в своей позе (крылья расправлены).
function toShelf() {
  if (busy()) return;
  if (desk.spread) {
    const { known, name, cur, src } = desk.spread, steps = recipe(), pose = table.packed();
    putOnShelf(known || 'free', name, steps && foldRec(steps, desk.sheet, cur, desk.T?.a)); if (src) shelf[0].net = src.id;
    keepPose(shelf[0], pose);
    sfx.win(); desk.msg = `<span class="good">${t('{0} на полке', t(name))}</span>`;
    return endSpread();
  }
  if (!desk.n) { desk.msg = t('Сначала сложи что-нибудь'); return say(); }
  const was = desk.st, known = knownAs(was), st = known ? posed(was, known) : was;
  table.model(st, colors());
  const theirs = desk.by && shapeMatch(was, flatOf(desk.by)) >= WIN ? MODELS[desk.by] : null;   // сложил по рецепту — имя его, а чужую из Net ещё и голос вместо «Выложить»
  desk.spread = { cur: st, known, src: theirs?.src, name: theirs?.name ?? (known ? MODELS[known].name : 'Своя модель') };
  document.body.classList.toggle('netted', !!theirs?.src); if (theirs?.src) markVotes(theirs.src);
  const path = [...desk.hist.map(h => h[0]), was, st].filter((s, i, a) => s !== a[i - 1]);
  desk.spread.path = path; $('#unfoldAt').value = 1000;
  desk.done = true; redraw();
  table.showcase(st, known ? MODELS[known].rot - spin(known, was) : 0, true, true);
}
// «Лист — фигурка»: ползунок распускает готовую фигурку по её же сгибам и складывает обратно
$('#unfoldAt').oninput = ev => {
  if (!desk.spread) return;
  const flat = desk.spread.flat; desk.spread.flat = +ev.target.value < 1000;
  table.unfold(desk.spread.path, ev.target.value / 1000, TOP); if (flat !== desk.spread.flat) say();
};
function endSpread() {
  desk.spread = null; desk.done = false; table.unhand();   // ползунок отпускает лист, даже если стоял на полпути
  table.resetView(TOP); table.model(desk.st, colors()); redraw();
}
// ---------- «Выложить»: в галерею; себе — PDF-инструкция или код уровня (freestyle Андрея) ----------
const recipe = () => { const r = [...desk.hist.map(h => h[0]), desk.st].slice(1).map(st => made.has(st) && pack(made.get(st))); return r.every(Boolean) ? r : null; };
const nameless = () => t(MODELS[desk.spread?.known]?.name ?? 'Моя фигурка');   // узнанная фигурка — под своим именем, если другого не дали
const shareData = () => levelData($('#ioName').value.trim() || nameless(), paper.id, recipe(), desk.sheet, desk.T?.a);
function openShare() {
  if (busy()) return;
  const can = mode === 'free' && desk.n > 0 && !!recipe();
  for (const b of document.querySelectorAll('#io .out')) b.disabled = !can;
  $('#ioName').placeholder = nameless(); $('#ioOut').hidden = true;
  $('#ioNote').textContent = t(can ? '' : desk.n ? 'Эту фигурку выложить не получится' : 'Сначала сложи что-нибудь');
  $('#ioCv').hidden = !can; const g = $('#ioCv').getContext('2d'); g.clearRect(0, 0, 360, 220); if (can) drawState(g, desk.st, [20, 10, 320, 200], { pp: paper, axis: desk.sheet !== 'square' });
  $('#io').hidden = false;
}
function save(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const fileName = (d, ext) => `${d.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'origami'}.${ext}`;
async function exportPdf(d = shareData(), b = $('#io [data-act=pdf]')) {
  const was = b.textContent;
  b.disabled = true; b.textContent = t('Делаю PDF…');
  try { save(fileName(d, 'pdf'), new Blob([await makePdf(d)], { type: 'application/pdf' })); } finally { b.disabled = false; b.textContent = was; }
}
function copyCode(d = shareData(), box = $('#ioOut')) {
  const code = levelCode(d), fail = () => { box.hidden = false; box.value = code; box.select(); toast(t('Скопируй код из поля')); };
  if (!navigator.clipboard) return fail();
  navigator.clipboard.writeText(code).then(() => toast(t('Код скопирован')), fail);
}
// чужой уровень: шаги должны сложиться с листа, хоть один сгиб; ложится в меню последним и сразу открывается
function importText(text) {
  let data, steps;
  try { data = readLevel(text); steps = stepsOf(data); } catch { return toast(`<span class="bad">${t('Это не уровень Slorigami')}</span>`); }
  try { if (!steps.reduce((a, s) => a && step0(a, s), sheet(piecesOf(data))) || !par(data)) throw 0; } catch { return toast(`<span class="bad">${t('Этот уровень не складывается')}</span>`); }
  custom.push(data); store.set('origami.custom', custom);
  const id = register(data, `my${custom.length}`);
  go('play', LEVELS.indexOf(id));
  toast(t('«{0}» — в меню, последним уровнем', MODELS[id].name));
}
// ---------- полка: фигурку — в PDF или кодом, и обратно ----------
const heldLevel = () => shelfLevel(inHand, nameOf(inHand), inHand.id.startsWith('my') ? custom[inHand.id.slice(2) - 1] : null);
function openTake() {
  let d = null; try { d = heldLevel(); } catch { /* рецепта больше нет */ }
  if (!d) return toast(t('От этой фигурки осталась только картинка'));
  $('#takeOut').hidden = true; $('#take').hidden = false;
}
// «Выложить» с полки: с позой и углами. Уже в галерее (выложена или взята оттуда) — кнопка только говорит об этом
const postBtn = () => $('#shelfCard [data-act=post]');
function markPost() { const b = postBtn(); b.hidden = !net.online || !(inHand.fold || MODELS[inHand.id]); b.disabled = !!inHand.net; b.textContent = t(inHand.net ? 'Уже в Net' : 'Выложить'); }
function openPost() { $('#postName').value = nameOf(inHand).slice(0, 40); $('#post').hidden = false; }
async function sendPost() {
  const x = inHand, b = $('#post [data-act=postSend]'); let d = null;
  try { d = heldLevel(); } catch { /* рецепта больше нет */ }
  if (!d) return toast(t('От этой фигурки осталась только картинка'));
  d.name = plain($('#postName').value).trim() || nameOf(x); b.disabled = true;
  try { x.net = (await net.add(d)).id; saveShelf(); } catch (e) { return toast(why(e)); } finally { b.disabled = false; }
  if (inHand === x) { closeShelfPops(); markPost(); }
  sfx.win(); toast(t('«{0}» теперь видят все', d.name));
}
const shelfPops = ['#take', '#bring', '#post'], closeShelfPops = () => { for (const p of shelfPops) $(p).hidden = true; };
// чужой уровень → запись на полке или null, если не встаёт
const toRec = (data, more) => { const x = recOf(data, { ...more, t: Math.max(Date.now(), (shelf[0]?.t ?? 0) + 1) }); if (x) shelf.unshift(x); return x; };
function recOf(data, more) {
  try {
    const x = { ...shelfRec(data), ...more };
    x.name ||= t('Моя фигурка');
    const f = figureOf(x); if (!f?.st) return null;
    let fits = false; try { fits = x.pose && !!unpackPose(f.st, x.pose); } catch { /* поза битая — встанет в обычной */ }
    if (!fits) delete x.pose;
    return x;
  } catch { return null; }   // не уровень или не складывается
}
function toShelfFrom(texts) {
  const ok = texts.map(s => { try { return toRec(readLevel(s)); } catch { return null; } }).filter(Boolean);
  if (!ok.length) return toast(`<span class="bad">${t('Это не фигурка Slorigami')}</span>`);
  saveShelf(); closeShelfPops(); $('#bringCode').value = ''; buildShelf(); sfx.win();
  toast(ok.length === 1 ? t('«{0}» на полке', nameOf(ok[0])) : t('На полке новых: {0}', ok.length));
}
// «Добавить»: фигурки из галереи (net.js), копия встаёт на полку, окно остаётся — можно взять ещё. Нет галереи — сразу PDF и код
function openBring() {
  $('#bringNet').hidden = !net.online; $('#bringOwn').open = !net.online; $('#bring').hidden = false;
  if (net.online) listBring();
}
let bringAsk = 0;
async function listBring(from = 0) {
  const n = ++bringAsk, box = $('#bringList'), note = $('#bringNote'), say = s => { note.textContent = s && t(s); note.hidden = !s; };
  if (!from) box.replaceChildren();
  say('Загружаю…'); $('#bringMore').hidden = true;
  let r; try { r = await net.list(from); } catch { if (n === bringAsk) { say('Нет связи'); $('#bringOwn').open = true; } return; }
  if (n !== bringAsk) return;
  for (const x of r.list) try {
    const el = netCard(x), open = el.querySelector('.open'), had = () => { if (!shelf.some(s => s.net === x.id)) return; open.classList.add('on'); open.disabled = true; open.querySelector('small').textContent = t('На полке'); };
    open.onclick = () => {
      const rec = toRec(x.data, { net: x.id }); if (!rec) { sfx.tap(); return toast(`<span class="bad">${t('Это не фигурка Slorigami')}</span>`); }
      saveShelf(); buildShelf(true); had(); sfx.win(); toast(t('«{0}» на полке', nameOf(rec)));
    };
    had(); box.append(el);
  } catch { /* не складывается этой версией игры — не показываем */ }
  say(box.children.length ? '' : 'Пока пусто'); if (!box.children.length) $('#bringOwn').open = true;
  $('#bringMore').hidden = !r.more; $('#bringMore').onclick = () => { sfx.tap(); listBring(from + r.list.length); };
}
const readFiles = fs => Promise.all([...fs].map(f => f.text()));   // UTF-8: в .json русские подписи; метка в PDF — ASCII и так найдётся
$('#ioFile').onchange = async ev => { const [text] = await readFiles(ev.target.files); ev.target.value = ''; if (text) importText(text); };   // PDF — уровнем в меню
$('#bringFile').onchange = async ev => { const texts = await readFiles(ev.target.files); ev.target.value = ''; if (texts.length) toShelfFrom(texts); };
// ---------- Net (net.js): выложить своё, складывать чужое, голосовать ----------
const votes = { like: new Set(store.get('origami.liked', [])), dis: new Set(store.get('origami.disliked', [])) }, plain = s => String(s).replace(/[<>&"]/g, '');
let netAsk = 0;
const why = e => `<span class="bad">${t({ 400: 'Схема слишком длинная', 413: 'Схема слишком длинная', 429: 'Слишком много за раз, попробуй позже', 507: 'Место закончилось' }[e.status] ?? 'Нет связи')}</span>`;
async function publish() {
  const d = shareData(), b = $('#io [data-act=publish]');
  b.disabled = true;
  try { await net.add(d); } catch (e) { b.disabled = false; return toast(why(e)); }
  pages.i = 0; go('net'); toast(t('«{0}» теперь видят все', plain(d.name)));
}
function markVotes(x) {   // x — схема с сервера: фигурка в руках или та, что складывают
  for (const kind in votes) for (const b of document.querySelectorAll(`[data-${kind}]`)) { const on = votes[kind].has(x.id); b.dataset[kind] = x.id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); if (kind === 'like') b.lastChild.textContent = x.likes || ''; }
}
async function vote(id, kind) {   // один голос: за снимает против, и наоборот
  const on = !votes[kind].has(id);
  let r; try { r = await net.vote(id, kind, on); } catch (e) { return toast(why(e)); }
  for (const k in votes) votes[k][on && k === kind ? 'add' : 'delete'](id);
  store.set('origami.liked', [...votes.like]); store.set('origami.disliked', [...votes.dis]); markVotes({ id, likes: r.likes });
  for (const x of [inHand?.src, MODELS[desk.by]?.src]) if (x?.id === id) x.likes = r.likes;
}
function netCard(x) {   // карточка схемы: картинка, имя, сгибы
  const st = stepsOf(x.data).reduce(step0, sheet(piecesOf(x.data))), k = par(x.data), el = document.createElement('div');
  el.className = 'lv net';
  el.innerHTML = `<button class="open"><canvas width="240" height="200"></canvas><span></span><small>${k} ${plural(k, 'сгиб', 'сгиба', 'сгибов')}</small></button>`;
  drawState(el.querySelector('canvas').getContext('2d'), st, [20, 16, 200, 168], { pp: paperById(x.data.paper), axis: !!x.data.sheet });
  el.querySelector('span').textContent = x.data.name;
  return el;
}
// Net — та же полка, на ней чужие фигурки: первая страница и дальше — любимая, новая, любимая, новая… (мешает сервер).
// Страница — сколько встаёт на экран. Что не складывается этой версией игры, пропускается, поэтому начала страниц запоминаются.
const pages = { i: 0, from: [0], more: false };
async function buildNet(i = pages.i) {
  const n = ++netAsk, note = $('#shelfNote'), say = s => { note.textContent = s && t(s); note.hidden = !s; }, got = [];
  makeShelf3d(); showShelf([]); say('Загружаю…'); note.title = ''; pager(false);
  const need = shelf3d.fits(); let from = pages.from[i] ?? 0, more = true;
  try {
    for (let k = 0; k < 6 && more && got.length < need; k++) {
      const r = await net.list(from); if (n !== netAsk || mode !== 'net') return;
      more = r.more;
      for (const x of r.list) { if (got.length === need) { more = true; break; } from++; const rec = recOf(x.data, { net: x.id, t: 'n' + x.id, src: x }); if (rec) got.push(rec); }
    }
  } catch { return n === netAsk && mode === 'net' && say('Нет связи'); }
  if (!got.length && i) return buildNet(i - 1);
  Object.assign(pages, { i, more }); pages.from[i + 1] = from;
  showShelf(got); say(got.length ? '' : 'Пока пусто'); pager(true);
}
function pager(on) { $('[data-act=netPrev]').disabled = !on || !pages.i; $('[data-act=netNext]').disabled = !on || !pages.more; $('#netPage').textContent = pages.i + 1; }
// Сложить по чужой схеме или свою с полки — на том же столе, что «Песочница»: лист той же формы и бумаги, подсказка ведёт по её рецепту. Прошлый лист вернёт Z
function foldBy(data, id, src = null) {
  try { MODELS[id] ??= modelOf(data); pathOf(id); } catch { delete MODELS[id]; return toast(`<span class="bad">${t('Этот уровень не складывается')}</span>`); }
  MODELS[id].src = src; go('free'); newSheet(data.sheet ?? 'square', paperById(data.paper));
  desk.by = desk.target = id; markHint(); redraw();
}
const foldNet = (x = inHand.src) => foldBy(x.data, 'net-' + x.id, x);
document.addEventListener('click', ev => { const b = ev.target.closest('[data-like], [data-dis]'); if (!b) return; sfx.tap(); if (b.dataset.like) vote(b.dataset.like, 'like'); else if (b.dataset.dis) vote(b.dataset.dis, 'dis'); });
// PDF-инструкция: обложка с готовой фигуркой, потом шаги по шесть на лист — лист до шага, линия сгиба (долина —
// штрих, гора — штрих-пунктир), кольцо «где взять» и стрелка «куда положить». Уровень едет внутри (share.pdf).
const PW = 1240, PH = 1754;   // A4 при 150 dpi
// Своя подпись модели, а у фигурок игроков — из самого сгиба (share.describe): «Верхний угол к нижнему углу, назад»
function caption(s, say, st, ref) {
  if (say) return bare(t(say));
  const was = ref && MODELS[ref[0]]?.steps[ref[1]]?.say; if (was) return sayTurned(t(was), SYM[ref[2]]);   // сложение из рецепта, но лист повёрнут: слова сторон — тоже
  if (s.flip) return t('Переверни'); if (s.open) return t('Расправь фигурку');
  const words = ([what, to, how]) => t(what) + (lang === 'ja' ? '' : ' ') + t(to) + (how ? (lang === 'ja' ? '、' : ', ') + t(how) : '');
  if (s.op === 'squash') return t('Раскрой карман и расплющи'); if (s.op === 'petal') return `${t('Лепесток')}: ${words(describe(st, { from: s.from, to: s.to ?? s.parts.at(-1).to })).toLowerCase()}`;
  return s.parts ? t('Сложи по линиям разом') : words(describe(st, s));
}
// Обозначения — как в книгах по оригами: пунктир — долина, штрих и две точки — гора; у горы стрелка уходит крючком за бумагу
// и наконечник пустой в полстрелки; переворот — стрелка с петлёй. Под линиями светлый кант: видно на любой бумаге
const INK = '#100b27', HAND = '#732d72', PAGE = '#fffaf5';
const stroke = (g, path, color, w, dash = []) => { g.lineCap = g.lineJoin = 'round'; for (const [c, k, h] of [[PAGE, w + 5, []], [color, w, dash]]) { g.setLineDash(h); g.strokeStyle = c; g.lineWidth = k; g.lineCap = h.length ? 'butt' : 'round'; g.beginPath(); path(); g.stroke(); } g.setLineDash([]); };
const foldLine = (g, a, b, mountain, hidden) => stroke(g, () => { g.moveTo(...a); g.lineTo(...b); }, INK, hidden ? 3 : 4, hidden ? [3, 9] : mountain ? [20, 7, 4, 6, 4, 7] : [14, 9]);   // hidden — сгиб под другим слоем, точками
function head(g, [x, y], e, half, size = 24) {   // наконечник; half — пустая половинка, гора
  const w = da => [x - size * Math.cos(e + da), y - size * Math.sin(e + da)];
  g.beginPath(); g.moveTo(x, y); g.lineTo(...w(0.42)); g.lineTo(...(half ? [x - 17 * Math.cos(e), y - 17 * Math.sin(e)] : w(-0.42))); g.closePath();
  g.fillStyle = half ? PAGE : HAND; g.fill(); g.strokeStyle = HAND; g.lineWidth = half ? 3.5 : 1; g.setLineDash([]); g.lineJoin = 'round'; g.stroke();
}
const ring = (g, A) => { for (const [c, w] of [[PAGE, 8], [HAND, 4]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(...A, 11, 0, 7); g.stroke(); } };
function moveArrow(g, A, B, mountain, mid = null) {   // mid — середина фигурки: дуга выгибается от неё наружу, парные стрелки — зеркально
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [-u[1], u[0]], c = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const lean = mid ? (c[0] - mid[0]) * n[0] + (c[1] - mid[1]) * n[1] : 0, k = lean < -4 ? -1 : 1, on = (a, b) => [A[0] + u[0] * a + n[0] * b * k, A[1] + u[1] * a + n[1] * b * k];
  const h = Math.min(46, Math.max(16, L * 0.3)), d = Math.max(20, L * 0.36);   // гора — крючком: сперва прочь от сгиба, потом сбоку назад
  const legs = mountain ? [[A, on(-h, d * 0.15), on(-h * 0.6, d * 1.25), on(L * 0.3, d)], [on(L * 0.3, d), on(L * 0.6, d * 0.87), on(L * 0.85, d * 0.45), B]] : [[A, on(L / 3, L / 6), on(L * 2 / 3, L / 6), B]];
  const pts = legs.flatMap(([a, b, e, f]) => Array.from({ length: 25 }, (_, i) => { const t = i / 24, w = 1 - t; return [0, 1].map(x => w ** 3 * a[x] + 3 * w * w * t * b[x] + 3 * w * t * t * e[x] + t ** 3 * f[x]); }));
  const from = pts.findIndex(p => Math.hypot(p[0] - A[0], p[1] - A[1]) > 12), line = pts.slice(Math.max(0, from));
  stroke(g, () => line.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)), HAND, 4);
  const z = legs.at(-1)[2]; head(g, B, Math.atan2(B[1] - z[1], B[0] - z[0]), mountain);
  ring(g, A);
}
function turnOver(g, x, y, w = 130) {   // слева направо с петлёй — так же переворачивается лист в игре
  const r = w * 0.17;
  stroke(g, () => { g.moveTo(x - w / 2, y + r); g.quadraticCurveTo(x - w * 0.2, y - r * 0.9, x, y - r); g.arc(x, y, r, -Math.PI / 2, Math.PI * 1.5); g.quadraticCurveTo(x + w * 0.2, y - r * 0.9, x + w / 2, y + r); }, HAND, 4);
  head(g, [x + w / 2, y + r], 0.72);
}
function turnBy(g, x, y, angle) {   // повернуть: кружок из двух стрелок и сколько градусов; angle > 0 — против часовой
  const r = 30, dir = angle > 0 ? -1 : 1;
  for (const a of [0.35, Math.PI + 0.35]) {
    const b = a + dir * 2.3; stroke(g, () => g.arc(x, y, r, a, b, dir < 0), HAND, 4);
    head(g, [x + r * Math.cos(b + dir * 0.22), y + r * Math.sin(b + dir * 0.22)], b + dir * (Math.PI / 2 + 0.2), false, 17);
  }
  g.fillStyle = HAND; g.font = '800 20px Nunito, sans-serif'; g.textAlign = 'center'; g.fillText(`${Math.round(Math.abs(angle) * 180 / Math.PI)}°`, x + 2, y + 7); g.textAlign = 'left';
}
const partsOf = s => s.parts ?? [s];
// стрелки шага: несколько сгибов ведут один и тот же угол в одно место — стрелка одна
const handsOf = s => partsOf(s).filter((p, i, all) => { const same = q => [0, 1].every(x => Math.abs(q.from[x] - p.from[x]) + Math.abs(q.to[x] - p.to[x]) < 1e-6), twins = all.filter(same); return p === (twins.find(q => !q.mountain) ?? twins[0]); });
function marks(g, st, next, s, P) {
  const v = st.facets.flatMap(f => f.poly.map(p => P(ap(f.m, p)))), mid = [0, 1].map(i => (Math.min(...v.map(p => p[i])) + Math.max(...v.map(p => p[i]))) / 2);
  for (const p of partsOf(s)) for (const l of foldLines(st, next, p)) foldLine(g, P(l.a), P(l.b), p.mountain, l.hidden);
  for (const p of handsOf(s)) moveArrow(g, P(p.from), P(p.to), p.mountain, mid);
}
// Масштаб один на всю схему, поэтому мелкий сгиб (клюв) показываем ещё и под лупой: кружок на фигурке и он же крупно в свободном углу
const LOUPE = 105;
function zoomIn(g, st, next, s, { k, ox, oy, P }, [x, y, w, h], opts) {
  const short = partsOf(s).every(p => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) * k < 32);   // сама стрелка короче своего кольца: под лупу — её, даже если линия длинная
  const pts = partsOf(s).flatMap(p => [p.from, p.to, ...(short ? [] : foldLines(st, next, p).flatMap(l => [l.a, l.b]))]).map(P), lo = [0, 1].map(i => Math.min(...pts.map(p => p[i]))), hi = [0, 1].map(i => Math.max(...pts.map(p => p[i])));
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1]); if (size > 78) return false;
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], z = Math.min(4, Math.max(2, LOUPE * 1.25 / size)), r = LOUPE / z, fig = st.facets.map(f => f.poly.map(p => P(ap(f.m, p))));
  const inFig = q => fig.some(f => { let up = 0, dn = 0; f.forEach((a, i) => { const b = f[(i + 1) % f.length], t = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); t > 0 ? up++ : dn++; }); return !(up && dn); });
  const spots = [x + LOUPE, x + w - LOUPE].flatMap(X => [y + LOUPE, y + h / 2, y + h - LOUPE].map(Y => [X, Y])), load = ([X, Y]) => {
    let hit = Math.hypot(X - c[0], Y - c[1]) < LOUPE + r + 12 ? 99 : 0; for (let a = 0; a < 6.28; a += 0.4) for (const q of [0.4, 1]) if (inFig([X + LOUPE * q * Math.cos(a), Y + LOUPE * q * Math.sin(a)])) hit++;
    return hit * 1000 + Math.hypot(X - c[0], Y - c[1]);
  };
  const [X, Y] = spots.sort((a, b) => load(a) - load(b))[0], e = Math.atan2(Y - c[1], X - c[0]), circle = (q, rad) => stroke(g, () => g.arc(...q, rad, 0, 7), INK, 3);
  stroke(g, () => { g.moveTo(c[0] + r * Math.cos(e), c[1] + r * Math.sin(e)); g.lineTo(X - LOUPE * Math.cos(e), Y - LOUPE * Math.sin(e)); }, INK, 2);
  circle(c, r);
  g.save(); g.beginPath(); g.arc(X, Y, LOUPE, 0, 7); g.fillStyle = PAGE; g.fill(); g.clip();
  const big = drawState(g, st, [0, 0, w, h], { ...opts, at: [k * z, X + (ox - c[0]) * z, Y + (oy - c[1]) * z] }); marks(g, st, next, s, big.P);
  g.restore(); circle([X, Y], LOUPE);
  return true;
}
// Сложение по нескольким линиям сразу — двумя клетками: «а» — наметить линии и разогнуть, «б» — бумага на полпути, в объёме,
// и по одной стрелке на угол. Гора и долина по одним и тем же линиям — это просто оба слоя: сгиб спереди и такой же сзади
const bothSides = s => s.parts?.some(p => p.mountain) && s.parts.every(p => s.parts.some(q => q !== p && !q.mountain !== !p.mountain && [0, 1].every(x => Math.abs(q.from[x] - p.from[x]) + Math.abs(q.to[x] - p.to[x]) < 1e-6)));
const TILT = 0.85, flat3 = ([x, y, z = 0]) => [x, y * Math.cos(TILT) + z * Math.sin(TILT), z * Math.cos(TILT) - y * Math.sin(TILT)];   // смотрим сверху-спереди: вправо, вверх, к глазу
function drawHalf(g, st, next, s, [bx, by, bw, bh], { pp, axis, scale }) {
  const { m, x, lv } = halfway(st, next), v = m.verts.map((_, i) => flat3([x[i * 3], x[i * 3 + 1], x[i * 3 + 2]]));
  const go = netMoves(st, next, s).map(({ q, fi, to }) => {   // где этот угол сейчас: вес вершин его треугольника
    for (const [a, b, c, f] of m.tris) if (f === fi) {
      const [A, B, C] = [a, b, c].map(k => m.verts[k]), d = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]), wb = ((q[0] - A[0]) * (C[1] - A[1]) - (q[1] - A[1]) * (C[0] - A[0])) / d, wc = ((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0])) / d;
      if (Math.min(wb, wc, 1 - wb - wc) > -1e-6) return [[0, 1].map(i => v[a][i] * (1 - wb - wc) + v[b][i] * wb + v[c][i] * wc), flat3(to).slice(0, 2)];
    }
  }).filter(Boolean);
  const all = [...v, ...go.flat()], lo = [0, 1].map(i => Math.min(...all.map(p => p[i]))), hi = [0, 1].map(i => Math.max(...all.map(p => p[i]))), k = Math.min(scale, bw / (hi[0] - lo[0]), bh / (hi[1] - lo[1]));
  const ox = bx + bw / 2 - (lo[0] + hi[0]) / 2 * k, oy = by + bh / 2 + (lo[1] + hi[1]) / 2 * k, P = q => [ox + q[0] * k, oy - q[1] * k];
  // лист в развёртке — откуда брать узор; потом треугольники с буфером глубины: слои лежат вплотную, им помогает номер в стопке
  const T = 512, R = Math.max(...m.verts.flat().map(Math.abs)) * 1.01, tex = document.createElement('canvas'); tex.width = tex.height = T;
  const tg = tex.getContext('2d'); tg.setTransform(T / 2 / R, 0, 0, -T / 2 / R, T / 2, T / 2); tg.fillStyle = patternIn(tg, pp, UVK, axis); tg.fillRect(-R, -R, 2 * R, 2 * R); const ink = tg.getImageData(0, 0, T, T).data;
  tg.setTransform(1, 0, 0, 1, 0, 0); tg.fillStyle = pp.solid; tg.fillRect(0, 0, 1, 1); const back = tg.getImageData(0, 0, 1, 1).data;
  const Q = 2, W = (bw + 20) * Q, H = (bh + 20) * Q, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cg = cv.getContext('2d'), im = cg.createImageData(W, H), Z = new Float32Array(W * H).fill(-1e9);
  const V = v.map(p => { const [X, Y] = P(p); return [(X - bx + 10) * Q, (Y - by + 10) * Q, p[2]]; }), side = [], put = (i, r, gr, b) => { im.data[i * 4] = r; im.data[i * 4 + 1] = gr; im.data[i * 4 + 2] = b; im.data[i * 4 + 3] = 255; };
  m.tris.forEach(([a, b, c, f], ti) => {
    const A = V[a], B = V[b], C = V[c], d = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); side[ti] = d < 0 ? 0 : 1; if (Math.abs(d) < 1e-6) return;
    const p = [a, b, c].map(i => [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]]), e = p[1].map((q, i) => q - p[0][i]), h = p[2].map((q, i) => q - p[0][i]), n = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]], N = Math.hypot(...n), lit = 0.72 + 0.28 * Math.abs((n[2] * 0.8 - n[1] * 0.35 + n[0] * 0.3) / N) / 0.92, up = (lv[f]?.[side[ti]] ?? 0) * 0.004;
    for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))); y <= Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1]))); y++) for (let X = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))); X <= Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))); X++) {
      const wb = ((X - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / d, wc = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (X - A[0])) / d, wa = 1 - wb - wc; if (Math.min(wa, wb, wc) < -1e-3) continue;
      const z = A[2] * wa + B[2] * wb + C[2] * wc + up, i = y * W + X; if (z <= Z[i]) continue; Z[i] = z;
      if (!side[ti]) { put(i, back[0] * lit, back[1] * lit, back[2] * lit); continue; }
      const [px, py] = [0, 1].map(j => m.verts[a][j] * wa + m.verts[b][j] * wb + m.verts[c][j] * wc), t = (Math.min(T - 1, Math.max(0, Math.floor((1 - py / R) * T / 2))) * T + Math.min(T - 1, Math.max(0, Math.floor((1 + px / R) * T / 2)))) * 4;
      put(i, ink[t] * lit, ink[t + 1] * lit, ink[t + 2] * lit);
    }
  });
  const face = new Map(); m.tris.forEach(([a, b, c, f], ti) => { for (const [p, q] of [[a, b], [b, c], [c, a]]) face.set(p + ',' + q, [f, ti]); });
  for (const [key, [f, ti]] of face) {   // край листа и складки — линией, но только там, где их не закрыло
    const [a, b] = key.split(',').map(Number), o = face.get(b + ',' + a); if (o && o[0] === f) continue;
    const A = V[a], B = V[b], n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])) + 1, up = (lv[f]?.[side[ti]] ?? 0) * 0.004;
    for (let i = 0; i <= n; i++) { const t = i / n, X = Math.round(A[0] + (B[0] - A[0]) * t), Y = Math.round(A[1] + (B[1] - A[1]) * t), z = A[2] + (B[2] - A[2]) * t + up; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const c = (Y + dy) * W + X + dx; if (X + dx >= 0 && X + dx < W && Y + dy >= 0 && Y + dy < H && z > Z[c] - 0.012) put(c, 51, 21, 65); } }
  }
  cg.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(cv, bx - 10, by - 10, bw + 20, bh + 20);
  const mid = P([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]); for (const [a, b] of go) if (Math.hypot(a[0] - b[0], a[1] - b[1]) * k > 34) moveArrow(g, P(a), P(b), false, mid);
}
function symbolKey(g, y) {   // внизу обложки: что значат линии и стрелки
  const w = (PW - 120) / 4;
  g.textAlign = 'center';
  [[t('Долина: на себя'), x => foldLine(g, [x - 70, y], [x + 70, y])], [t('Гора: от себя'), x => foldLine(g, [x - 70, y], [x + 70, y], true)],
    [t('Сложи назад'), x => moveArrow(g, [x - 45, y + 14], [x + 55, y + 14], true)], [t('Переверни'), x => turnOver(g, x, y)]].forEach(([s, draw], i) => {
    const x = 60 + w * (i + 0.5); draw(x); g.fillStyle = '#331541'; g.font = '600 24px Nunito, sans-serif'; textIn(g, s, x, y + 72, w - 20, 28);
  });
}
function textIn(g, s, x, y, w, lh) {   // по словам в ширину w; по-японски — по знакам, запятая и точка строку не начинают
  const ja = lang === 'ja'; let line = '';
  for (const word of ja ? s.match(/.[、。：」）]*/gu) : s.split(' ')) { const next = line ? line + (ja ? '' : ' ') + word : word; if (line && g.measureText(next).width > w) { g.fillText(line, x, y); y += lh; line = word; } else line = next; }
  g.fillText(line, x, y);
}
// Готовую фигурку — как она стоит: у модели игры поворот известен, свою узнаём по силуэту (складывать её могли с другого
// бока и в другом порядке), у незнакомой — как лежала на столе
const norm = a => Math.atan2(Math.sin(a), Math.cos(a));
function turnOf(data, fin) {
  const own = ownOf(data); if (own) return MODELS[own].rot ?? 0;
  const whole = LEVELS.filter(k => !MODELS[k].hole && !MODELS[k].stage && !MODELS[k].of);
  for (const k of whole) { const flat = flatOf(k); if (flat.facets.length === fin.facets.length) for (const g of SYM) if (shapeKey(fin, g) === shapeKey(flat)) return norm(MODELS[k].rot - spinOf(g)); }
  const id = FREE.find(k => shapeMatch(fin, flatOf(k)) >= WIN && track(k, fin));
  return norm(id ? MODELS[id].rot - spin(id, fin) : Number(data.turn) || 0);
}
async function makePdf(data) {
  await Promise.all([`${WEIGHT()}72px ${TITLE()}`, '600 26px Nunito', '800 34px Nunito'].map(f => document.fonts.load(f)));
  const steps = stepsOf(data), sts = steps.reduce((a, s) => [...a, step0(a.at(-1), s)], [sheet(piecesOf(data))]), axis = !!data.sheet, n = steps.length, pp = paperById(data.paper), folds = par(data), says = saysOf(data), spin = turnOf(data, sts[n]), pages = [];
  const moves = s => s && !s.open && (s.parts || s.from), hands = s => (moves(s) ? partsOf(s).flatMap(p => [p.from, p.to]) : []);   // стрелка лепестка уходит выше фигурки — тоже в клетку
  // один масштаб на все шаги: бумага на схеме не растёт и не сжимается сама по себе
  const scale = Math.min(...sts.map((st, j) => { const q = [...st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), ...hands(steps[j])], side = i => Math.max(...q.map(p => p[i])) - Math.min(...q.map(p => p[i])); return Math.min(460 / side(0), 390 / side(1)); }));
  const page = () => { const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; const g = cv.getContext('2d'); g.fillStyle = '#fffaf5'; g.fillRect(0, 0, PW, PH); pages.push(cv); return g; };
  let g = page();
  g.textAlign = 'center'; g.fillStyle = '#331541'; g.font = `${WEIGHT()}${smooth ? 60 : 72}px ${TITLE()}`; g.fillText(data.name, PW / 2, 170);
  g.fillStyle = '#a75b80'; g.font = '600 32px Nunito, sans-serif'; g.fillText(t('Slorigami · оригами'), PW / 2, 228);
  drawState(g, sts[n], [170, 300, 900, 900], { pp, axis, angle: spin });
  g.fillStyle = '#331541'; g.font = '600 30px Nunito, sans-serif';
  g.fillText(t('{0} {1} · лист: {2}, ровной стороной вверх', folds, plural(folds, 'сгиб', 'сгиба', 'сгибов'), t(sheetName(data.sheet)).toLowerCase()), PW / 2, 1320);
  g.fillStyle = '#a75b80'; g.fillText(t('Этот PDF открывается в игре:'), PW / 2, 1420);
  textIn(g, t('Поставить на полку — «Полка» → «Добавить» → «Из PDF или по коду»'), PW / 2, 1470, 1040, 40);
  textIn(g, t('Сложить уровнем — «Играть» → «Открыть из PDF или по коду»'), PW / 2, 1522, 1040, 40);
  symbolKey(g, 1618);
  const cells = steps.flatMap((s, j) => (s.parts && !bothSides(s) ? [{ s, j, no: `${j + 1}a`, half: 0 }, { s, j, no: `${j + 1}b`, half: 1 }] : [{ s, j, no: `${j + 1}` }]));
  cells.push({ j: n, no: '✓' });
  const turned = Math.abs(spin) > 0.1, look = { pp, axis, scale, layers: 6 };
  cells.forEach(({ s, j, no, half }, i) => {
    if (i % 6 === 0) {
      g = page(); g.fillStyle = '#331541';
      g.textAlign = 'left'; g.font = `${WEIGHT()}${smooth ? 34 : 40}px ${TITLE()}`; g.fillText(data.name, 60, 80);
      g.textAlign = 'right'; g.font = '600 24px Nunito, sans-serif'; g.fillText(`${pages.length - 1} / ${Math.ceil(cells.length / 6)}`, PW - 60, 80);
      g.textAlign = 'left';
    }
    const x = 60 + (i % 2) * 580, y = 130 + Math.floor(i % 6 / 2) * 540, box = [x + 40, y + 110, 460, 390];
    const text = !s ? t('Готово!') : half === 0 ? t('Согни по каждой линии и разогни') : caption(s, says?.[j], sts[j], data.steps[j]?.ref) + (bothSides(s) ? '. ' + t('Сзади — так же') : '') + (j === n - 1 && turned ? '. ' + t('Поверни') : '');
    g.fillStyle = '#331541'; g.font = '800 34px Nunito, sans-serif'; g.fillText(no, x, y + 36);
    g.font = '600 26px Nunito, sans-serif'; textIn(g, text, x + (half == null ? 56 : 70), y + 34, 450, 32);
    if (half === 1) return drawHalf(g, sts[j], sts[j + 1], s, box, look);
    const one = s && bothSides(s) ? { ...s, parts: s.parts.filter(p => !p.mountain) } : s;
    const at = drawState(g, sts[j], box, { ...look, more: half === 0 ? [] : hands(s), angle: s ? 0 : spin, layers: s ? look.layers : 0 });
    if (half === 0) for (const p of s.parts) for (const l of foldLines(sts[j], sts[j + 1], p)) foldLine(g, at.P(l.a), at.P(l.b), false, l.hidden);
    else if (moves(s) && !zoomIn(g, sts[j], sts[j + 1], one, at, [x, y + 100, 540, 410], { pp, axis })) marks(g, sts[j], sts[j + 1], one, at.P);
    if (s?.flip) turnOver(g, x + 465, y + 465, 130);
    if (j === n - 1 && turned) turnBy(g, x + 490, y + 150, spin);
  });
  const jpeg = cv => new Promise(r => cv.toBlob(b => b.arrayBuffer().then(a => r(new Uint8Array(a))), 'image/jpeg', 0.9));
  return pdf(await Promise.all(pages.map(async cv => ({ jpeg: await jpeg(cv), w: PW, h: PH }))), levelCode(data));
}
const act = {
  levels: () => go(mode === 'play' ? 'levels' : mode === 'free' && desk.by ? (MODELS[desk.by].src ? 'net' : 'shelf') : 'menu'), restart: () => (mode === 'free' ? start(null) : startLevel(level)), again: () => startLevel(level), shelf: () => go('shelf'),
  next: () => (nextLevel() < 0 ? go('shelf') : startLevel(nextLevel(), true)),
  recenter: () => table.recenter(TOP), undo, flip: () => { hideWays(); doFlip(); }, left: () => spinPiece(1), right: () => spinPiece(-1), hint: toggleHint, inside: () => toggleKind('inside'), open: () => toggleKind('open'), move: toggleMove, toShelf,
  photo: () => { const a = document.createElement('a'); a.href = table.snap(640, 'image/png'); a.download = `${t(model()?.name ?? 'origami')}.png`; a.click(); },
  sound: () => { sfx.toggle(); markSound(); }, full: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}), settings: () => settings.open(), lang: () => { setLang(next()); relang(); }, doFold: foldPicked,
  share: openShare, publish, pdf: () => exportPdf(), code: copyCode, openFile: () => $('#ioFile').click(), paste: () => importText($('#ioCode').value),
  ioClose: () => { $('#io').hidden = true; }, papers: openPapers, papersClose: () => { $('#papers').hidden = true; }, refold, foldNet: () => foldNet(), netPdf: () => exportPdf(inHand.src.data, $('[data-act=netPdf]')), netPrev: () => buildNet(pages.i - 1), netNext: () => buildNet(pages.i + 1), putBack: () => shelf3d.put(),
  take: openTake, takePdf: () => exportPdf(heldLevel(), $('#take [data-act=takePdf]')), takeCode: () => copyCode(heldLevel(), $('#takeOut')),
  post: openPost, postSend: sendPost, bring: openBring, bringOpen: () => $('#bringFile').click(), bringPaste: () => toShelfFrom([$('#bringCode').value]), shelfClose: closeShelfPops,
};
const markSound = () => { for (const b of document.querySelectorAll('[data-act="sound"]')) { b.classList.toggle('off', !sfx.on); b.setAttribute('aria-pressed', String(sfx.on)); } };
markSound();
// ---------- бумага: окно выбора, три листа перед уровнем, листы на столе в «Свободно» ----------
function setPaper(pp) { paper = pp; markPaper(); table.model(desk.st, colors()); markHint(); }
function markPaper() { $('#paperBtn').getContext('2d').drawImage(cover(paper, 48), 0, 0); }
function openPapers() {
  if (busy()) return;
  const box = $('#paperGrid'), card = (cv, name, on, pick) => { const b = document.createElement('button'); b.className = 'sw' + (on ? ' on' : ''); b.title = name; b.setAttribute('aria-label', name); b.append(cv); b.onclick = () => { sfx.tap(); act.papersClose(); pick(); }; return b; };
  const copy = pp => { const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }); c.getContext('2d').drawImage(cover(pp, 96), 0, 0); return c; };
  const row = (name, items) => { const s = document.createElement('section'), h = document.createElement('h3'), d = document.createElement('div'); h.textContent = name; d.className = 'sws'; d.append(...items); s.append(h, d); return s; };
  box.replaceChildren(
    ...(mode === 'free' ? [row(t('Форма листа'), Object.entries(SHEETS).map(([k, s]) => { const c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }); drawState(c.getContext('2d'), step0(sheet(s.pieces), { flip: true }), [8, 8, 80, 80], { axis: k !== 'square' }); return card(c, t(s.name), k === desk.sheet, () => newSheet(k, paper)); }))] : []),
    ...GROUPS.map((g, i) => row(t(g), PAPERS.filter(pp => pp.group === i).map(pp => card(copy(pp), t(pp.name), pp === paper, () => { if (mode === 'free') store.set('origami.paper', pp.id); setPaper(pp); })))));
  $('#papers').hidden = false;
}
// Перед уровнем — три листа (Кирилл, 22.12): лист той формы, какой он на уровне, рисунком вверх; выбрал — камера влетает
function askPaper(own) {
  const st = step0(sheet(model().paper), { flip: true });
  $('#choose .three').replaceChildren(...threeOf(own).map(pp => {
    const b = document.createElement('button'), c = Object.assign(document.createElement('canvas'), { width: 260, height: 260 }), n = document.createElement('span');
    drawState(c.getContext('2d'), st, [14, 14, 232, 232], { pp, axis: !!model().paper }); n.textContent = t(pp.name); b.dataset.name = pp.name; b.append(c, n);
    b.onclick = () => { $('#choose').hidden = true; sfx.flip(); paper = pp; markPaper(); start(desk.id, true); };
    return b;
  }));
  const id = desk.id; turned(() => { if (mode === 'play' && desk.id === id) $('#choose').hidden = false; });   // листы раскладываются, когда экран уже развернулся
}
// Листы, разбросанные по столу в «Свободно»: нажал — лист едет на середину, а прошлый чистый ложится на его место.
// Нигде не объясняется (Кирилл: «это не очевидно должно быть»). Стопка — случайный квадрат. Сложенное не пропадает: Z.
const LOOSE = [[1.45, 1.95, 0.5], [-1.0, 2.15, -0.35], [3.5, 0.15, 0.2], [-3.75, 0.35, 0.9], [1.35, -2.05, -0.25]];
let loose = null;
function scatter() {
  if (desk.id || mode !== 'free') return table.scatter(null);
  loose ??= ['hex', 'square', 'a4', 'tri', 'oct'].map((sheet, i) => ({ sheet, pp: bright[(i * 5 + (Math.random() * 5 | 0)) % bright.length] }));
  table.scatter(loose.map((l, i) => ({ st: blank(l.sheet), colors: colors(l.pp, l.sheet !== 'square'), at: LOOSE[i] })));
}
function newSheet(shape, pp, from = null) {
  if (busy() || desk.done) return;
  const { st, n, hist, T, sheet: was, prev, by, target } = desk, keep = { st, n, hist, T, sheet: was, prev, by, target, paper };
  if (from !== null) loose[from] = { sheet: was, pp: paper };
  if (by) Object.assign(desk, { by: null, target: null });
  desk.sheet = shape; paper = pp; store.set('origami.paper', pp.id); markPaper();
  start(null); if (keep.n || keep.hist.length) desk.prev = keep;
  sfx.flip();
  if (from === null) return;
  const [x, y, a] = LOOSE[from], at = e => ({ x: x * (1 - e), y: y * (1 - e), a: a * (1 - e) });
  hideMarks(); table.place(at(0));
  desk.move = { t: 0, dur: 0.4, f: e => table.place(at(e)), done: () => { table.place(desk.T); redraw(); } };
}
function oldSheet() {   // Z на чистом листе: вернуть прошлый, как лежал
  const { paper: pp, ...was } = desk.prev;
  Object.assign(desk, was); paper = pp; store.set('origami.paper', pp.id); markPaper(); sfx.flip();
  showDesk();
}
tc.addEventListener('pointerup', ev => {
  if (mode !== 'free' || desk.done || busy() || !ev.isPrimary || ev.button || !downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 5) return;
  const k = table.pickLoose(ev);
  if (k === 'stack') newSheet('square', bright[Math.random() * bright.length | 0]);
  else if (k !== null) newSheet(loose[k].sheet, loose[k].pp, k);
});
if (!net.online) {   // без галереи окно — только «Забрать себе»; до перевода страницы, поэтому по-русски
  $('#io [data-act=publish]').closest('.row').hidden = $('#io .or').hidden = true; $('#io h2').textContent = 'Забрать себе';
  const b = $('#dock [data-act=share]'); b.lastChild.textContent = b.title = 'Забрать себе';
}
translate(document.body); $('#ioCode').placeholder = t('Код уровня');
// Язык сменили на ходу: статику переводит i18n, здесь — надписи, которые пишет игра. Сгибы и поза не трогаются
const langButton = () => { $('[data-act="lang"]').textContent = next().toUpperCase(); };   // кнопка — на следующий язык
function relang() {
  $('#ioCode').placeholder = t('Код уровня');
  langButton(); settings.refresh();
  if (mode === 'levels') return buildLevels();   // настройки открываются с любого экрана
  if (mode === 'net') return buildNet();
  if (mode === 'shelf') return buildShelf();
  if (mode !== 'play' && mode !== 'free') return;
  desk.msg = ''; $('#toast').classList.remove('show'); markHint();
  if (busy() || desk.done) say(); else redraw();   // лист летит или фигурка стоит — позу не сбивать
  if (!$('#win').hidden) winWords();
  if (!$('#papers').hidden) openPapers();
  if (!$('#io').hidden) openShare();
  for (const b of $('#choose .three').children) b.lastChild.textContent = t(b.dataset.name);
}
const settings = makeSettings($('#settings'), { relang, relook: () => { table.relook(); if (mode === 'shelf') buildShelf(); else if (mode === 'net') buildNet(); }, sound: () => { sfx.toggle(); markSound(); } });
langButton();
$('#menu [data-go="net"]').hidden ||= !net.online;
document.addEventListener('click', ev => { const el = ev.target.closest('[data-act]'); if (!el) return; if (el.dataset.act !== 'doFold') unpick(); if (!['undo', 'doFold'].includes(el.dataset.act)) hideWays(); if (el.dataset.act !== 'sound') sfx.tap(); act[el.dataset.act]?.(); });
for (const el of document.querySelectorAll('[data-go]')) el.onclick = () => { sfx.tap(); go(el.dataset.go); };
new ResizeObserver(() => { table.resize(); placeFill(); if (mode === 'play' || mode === 'free') table.render(performance.now() / 1000); }).observe($('#stage'));
new ResizeObserver(() => { if (onShelf()) { shelf3d?.resize(); shelf3d?.tick(0); } }).observe($('#shelfCv'));   // кадр сразу: после setSize холст пуст до следующего кадра — стол мигал

// ---------- экраны ----------
// ---------- титул: журавлик складывается сам на кружащемся столе, потом встаёт, распускается в лист — и заново,
// на другой бумаге. Своё состояние (demo), стол общий: уходишь с титула — showDesk ставит на стол твой лист.
const DEMO = ['crane', 'tulip', 'swan', 'cat', 'plane'];   // по кругу, каждая в бумаге своего уровня (LOOK)
const demo = { k: -1, tw: null }, rigid = {};
function demoStart(first = false) {
  demo.k++; demo.id = DEMO[demo.k % DEMO.length]; demo.pp = paperById(LOOK[demo.id]);
  Object.assign(demo, { i: 0, wait: first ? 0.6 : 0.3, tw: null, T: { x: 0, y: 0, a: 0 } });
  const st = pathOf(demo.id)[0];
  table.hole(null); table.frame(null); table.place(demo.T); hideMarks();
  table.model(st, colors(demo.pp, false), st); table.pose(st, st, 1);
  if (first) table.resetView([0, -3.4, 2.6]);
}
function demoTick(dt) {
  const w = demo.tw;
  if (w) {
    w.t = Math.min(1, w.t + dt / w.dur); w.f(w.t * w.t * (3 - 2 * w.t));
    if (w.t === 1) { demo.tw = null; w.done?.(); }
    return;
  }
  if ((demo.wait -= dt) > 0) return;
  const M = MODELS[demo.id], path = rigid[demo.id] ??= pathOf(demo.id).map(stiff), fin = path.at(-1), i = demo.i++, s = M.steps[i], prev = path[i], next = path[i + 1];
  if (s?.flip) {   // как flipPiece: лист переворачивается в воздухе вокруг своей середины
    const b = boxOf(polysOf(prev, demo.T)), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], T1 = { a: -demo.T.a, x: 2 * c[0] - demo.T.x, y: demo.T.y }, L = (b[2] - b[0]) / 2 + 0.05;
    table.model(next, colors(demo.pp, false), next); demo.T = T1; demo.wait = 0.25;
    demo.tw = { t: 0, dur: 0.6, f: e => table.place(T1, { c, phi: Math.PI * (1 - e), lift: Math.sin(Math.PI * e) * L }), done: () => table.place(T1) };
  } else if (s && !s.open) {
    table.model(next, colors(demo.pp, false)); demo.wait = 0.3;
    demo.tw = { t: 0, dur: s.parts ? 1.4 : 0.8, f: e => table.pose(prev, next, e) };
  } else if (i <= M.steps.length) {   // готов: встаёт, раскрывается, как в конце уровня, и крутится
    table.showcase(pathOf(demo.id).at(-1), M.rot - spin(demo.id, fin), false, false, false); demo.i = M.steps.length + 1; demo.wait = 5.5;
  } else {   // распускается в лист и ложится — дальше та же игра на другой бумаге
    table.lieDown(); table.model(fin, colors(demo.pp, false));
    demo.tw = { t: 0, dur: 1.8, f: e => table.pose(path[0], fin, 1 - e), done: () => demoStart() };
  }
}
// Экран сменяется разворотом (turn.js): снимок старого, новый под ним — и поехали
function go(m, n, intro = false) {
  const start = turnScreen(mode, m, () => { if (onShelf()) { shelf3d.redraw(); shelf3d.tick(0); } else if (mode !== 'levels') table.render(performance.now() / 1000); });
  try { show(m, n, intro); } finally { start?.(); }
}
function show(m, n, intro) {
  settle();
  const was = mode;
  if (mode === 'free' && m !== 'free') freeDesk = { ...desk, done: false, spread: null };   // вышел из «Свободно» — лист ждёт
  mode = m;
  $('#menu').hidden = m !== 'menu'; $('#levelsScr').hidden = m !== 'levels'; $('#shelf').hidden = m !== 'shelf' && m !== 'net'; $('#shelf').classList.toggle('net', m === 'net');
  for (const id of ['win', 'io', 'papers', 'choose']) $('#' + id).hidden = true;
  document.body.classList.toggle('free', m === 'free');
  document.body.classList.toggle('title', m === 'menu');
  table.controls.autoRotate = m === 'menu';
  if (m === 'levels') return buildLevels();
  if (m === 'net') { $('#wish').hidden = true; return buildNet(); }
  if (m === 'shelf') return buildShelf();
  table.resize();
  if (m === 'menu') return demoStart(true);
  if (m === 'play') return startLevel(n ?? Math.max(0, LEVELS.findIndex(id => !stars[id])), intro);
  paper = paperById(store.get('origami.paper', 'red')); markPaper();   // в «Свободно» — бумага игрока
  if (freeDesk) { Object.assign(desk, freeDesk); showDesk(); } else start(null);
  if (!warming) { warming = true; setTimeout(warm, 300); }
  if (was === 'menu') { table.resetView([2.4, -3.3, 3.1]); table.flyTo(TOP); }   // с титула — камера влетает сбоку: видно, что стол объёмный
}

const lens = document.createElement('canvas'); let lensOf = null;
const lp = $('#loupe'), lg = lp.querySelector('canvas').getContext('2d');
function loupe() {   // 2.4×: 50 px вокруг поднятой точки на 120 px лупы; лупа в углу подальше от пальца
  const d = desk.drag, on = !!(d?.touch && d.at);
  if (lp.hidden === on) lp.hidden = !on;
  if (!on) { lensOf = null; return; }
  const r = tc.getBoundingClientRect(), k = tc.width / r.width, W = lg.canvas.width, S = Math.round(50 * k);
  lp.classList.toggle('r', d.at[0] - r.left < r.width / 2);
  lp.querySelector('span').hidden = !d.cand;
  if (lensOf !== d) { lensOf = d; lg.fillStyle = '#100b27'; lg.fillRect(0, 0, W, W); }   // новый палец — старая картинка не мелькает
  const img = table.peek(Math.round((d.at[0] - r.left) * k - S / 2), Math.round((d.at[1] - r.top) * k - S / 2), S); if (!img) return;
  if (lens.width !== S) lens.width = lens.height = S;
  lens.getContext('2d').putImageData(img, 0, 0);
  lg.imageSmoothingEnabled = false; lg.fillStyle = '#100b27'; lg.fillRect(0, 0, W, W); lg.drawImage(lens, 0, 0, W, W);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);   // первым: ошибка в одном кадре не останавливает игру
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tickDesk(dt);
  if (onShelf()) shelf3d?.tick(dt);
  prepare(dt);
  if (mode === 'menu') { demoTick(dt); table.render(now / 1000); }
  if (mode === 'play' || mode === 'free') { table.render(now / 1000, !desk.drag?.touch); loupe(); }   // ничего не сдвинулось — кадр тот же, не рисуем; лупе нужен свежий
}
window.ori = { livePoints, desk, table, go, doStep, undo, toggleHint, nexts, posOn, pathOf, hintAt, coach, faceOf, fit, spinPiece, doFlip, toScreen: table.toScreen,
  paper: () => paper, loose: () => loose, shelf3d: () => shelf3d, demo: () => ({ i: demo.i, n: MODELS[demo.id].steps.length }),
  share: { code: () => levelCode(shareData()), pdf: async () => { let r = ''; for (const c of await makePdf(shareData())) r += String.fromCharCode(c); return btoa(r); }, add: importText } };   // для проверок и записи демо
if (hash.has('play')) { const v = hash.get('play'), i = levelOf(v); go('play', i >= 0 ? i : +v || 0); }
else if (hash.has('free')) go('free');
else if (hash.has('levels')) go('levels');
else if (hash.has('shelf')) go('shelf');
else if (hash.has('net')) go('net');
else if (hash.has('scheme')) { go('menu'); net.one(hash.get('scheme')).then(foldNet, () => go('net')); }   // ссылка на чужую схему
else go('menu');
requestAnimationFrame(frame);
document.body.classList.remove('loading');
for (const b of document.querySelectorAll('[data-act=full]')) b.hidden = !document.fullscreenEnabled;   // iPhone полного экрана не даёт
document.addEventListener('fullscreenchange', () => document.body.classList.toggle('full', !!document.fullscreenElement));
