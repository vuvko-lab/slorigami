// Поделиться сложенным, как у Андрея (freestyle export/import): рецепт из «Свободно» — файлом уровня, кодом или
// PDF-инструкцией, а потом обратно уровнем, где дырка — силуэт готовой фигурки. Уровень — шаги paper.step с листа sheet().
// Без DOM: проверяется в node (share.test.js).
import { MODELS, SHEETS } from './models.js';
import { turn, SYM, sheet, step, openings, ap, mesh, creaseAngles, guide, anglesAt, stacks, levels } from './paper.js';
import { fromMesh, setTargets, step as simStep } from './sim.js';
const FORMAT = 'shape-up-fold', MARK = 'SHAPE-UP-FOLD ', OWN = new Set(Object.keys(MODELS));   // OWN — модели игры; свои уровни (my1…) добавляются позже и у другого их нет

// Составной шаг (расплющить, лепесток) выбирает куски бумаги функцией sel, в JSON она не едет. Такой шаг пишется
// ссылкой на шаг рецепта и поворот { ref: [модель, шаг, g, gs] }: turn отдаёт его из кэша тем же объектом, поэтому
// узнаётся по ссылке на parts. «Раскрыть» вне рецепта (paper.openings) — { op, from }: куски считаются по бумаге заново.
export function pack(s) {
  if (s.op) return { op: s.op, from: s.from };
  if (!s.parts?.some(p => p.sel)) return s;
  const N = SYM.length;
  for (const id in MODELS) for (const [i, m] of MODELS[id].steps.entries())
    for (let k = 0; m.parts && k < N * N; k++) if (turn(m, SYM[k / N | 0], SYM[k % N]).parts === s.parts) return { ref: [id, i, k / N | 0, k % N] };
  return null;
}
function unpack(s) {
  if (!s?.ref) return s;
  const [id, i, g, gs] = s.ref, m = Object.hasOwn(MODELS, id) && MODELS[id].steps[i];
  if (!m?.parts || ![g, gs].every(n => Number.isInteger(n) && SYM[n])) throw new Error('not a level');
  return turn(m, SYM[g], SYM[gs]);
}
// шаги уровня, которыми складывают (paper.step): ссылки — обратно в шаги рецептов
// sheet: '@шапка' — лист модели, которого нет среди SHEETS
export const piecesOf = ({ sheet: id = 'square' }) => { if (String(id)[0] === '@' && OWN.has(id.slice(1))) return MODELS[id.slice(1)].paper; if (!Object.hasOwn(SHEETS, id)) throw new Error('not a level'); return SHEETS[id].pieces; };
export function stepsOf(data) {
  let st = sheet(piecesOf(data));
  return data.steps.map(x => {
    const u = unpack(x), s = u?.op ? openings(st, u.from).find(o => o.op === u.op) : u;
    if (!s || !(st = step(st, s)) || st.facets.length > 2000) throw new Error('not a level');   // журавлик — около сотни кусков; чужая схема не повесит вкладку
    return s;
  });
}

// sheet — форма листа (SHEETS); квадрат не пишется
// turn — как фигурка была повёрнута на столе, когда её сложили (радианы, против часовой): для готовой в PDF
export const levelData = (name, paper, steps, sheet = 'square', turn = 0) => ({ format: FORMAT, v: 1, name: String(name).slice(0, 40), paper, ...(sheet !== 'square' && { sheet }), ...(turned(turn) && { turn: turned(turn) }), steps });
const turned = a => { const x = Number.isFinite(a) ? Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 1000) / 1000 : 0; return Math.abs(x) < 0.05 ? 0 : x; };

// Фигурка с полки ⇄ тот же файл уровня плюс shelf: чья это модель, углы складок и поза. Запись без рецепта — модель
// игры (шаги из MODELS) или свой уровень (own — его данные). Одна картинка (старые записи) — null.
const modelLevel = (id, name, paper) => {
  const M = MODELS[id], s = !M.paper ? 'square' : Object.keys(SHEETS).find(k => JSON.stringify(SHEETS[k].pieces) === JSON.stringify(M.paper)) ?? '@' + id;
  return levelData(name, paper, [...(M.pre ?? []), ...M.steps].map(pack), s);
};
// имя листа для подписи в PDF
const RECT = { hat: 'Прямоугольник 3 : 4', popper: 'Лист A4', frog: 'Прямоугольник 1 : 2' };
export const sheetName = (s = 'square') => SHEETS[s]?.name ?? RECT[s.slice(1)] ?? 'Квадрат';
// Где шаг правда сгибает бумагу (для PDF): отрезки серединного перпендикуляра «откуда — куда» по краям граней, которые
// сдвинулись (next — фигурка после шага). Не вся прямая через фигурку: у клюва журавлика — только поперёк клюва.
// Что закрыто сверху неподвижным слоем, не рисуем; закрыто всё — отрезки с hidden (точками, «на просвет»)
// Лист на полпути между st и next — та же физика, что ведёт его в игре (table.simulate): вершины x в 3D, треугольники m.tris
export function halfway(st, next, stop = 0.3) {   // не ровно половина: движение только началось, и стрелкам есть куда вести
  const m = mesh(next), S = fromMesh(m), a0 = creaseAngles(st, next, m), a1 = creaseAngles(next, next, m), from = st.folds.length;
  S.x.set(guide(st, next, null, m)); S.stack = stacks(st, next, next, m);
  for (let i = 1; i <= 46; i++) {
    const t = stop * Math.min(1, i / 36), mix = new Map(); for (const [k, v] of a1) mix.set(k, a0.get(k) + (v - a0.get(k)) * t);
    setTargets(S, mix); S.guide = guide(next, next, anglesAt(next, from, t, st), m, from); simStep(S, 1);
  }
  return { m, x: S.x, lv: levels(stop < 0.5 ? st : next, next) };
}
// Куда по-настоящему приходят углы, которые ведут руками: от места до шага — к месту после всех его сгибов.
// Половинки одного движения («вбок», «вниз») сливаются в одну стрелку, точки не на углах бумаги не показываем
export function netMoves(st, next, s) {
  const out = [];
  for (const { from: p } of s.parts ?? [s]) {
    if (!st.facets.some(f => f.poly.some(q => { const z = ap(f.m, q); return Math.hypot(z[0] - p[0], z[1] - p[1]) < 1e-6; })) && !edgeMid(st, p)) continue;
    if (out.some(o => Math.hypot(o.from[0] - p[0], o.from[1] - p[1]) < 1e-6)) continue;
    const ways = [];   // у одной точки бывает два клапана, и расходятся они в разные стороны
    next.facets.forEach((f, fi) => {
      const c = [0, 1].map(i => f.poly.reduce((a, q) => a + q[i], 0) / f.poly.length), was = st.facets.find(o => holds(c, o.poly)); if (!was) return;
      const d = was.m, det = d[0] * d[3] - d[1] * d[2], x = p[0] - d[4], y = p[1] - d[5], q = [(d[3] * x - d[1] * y) / det, (d[0] * y - d[2] * x) / det];
      if (!holds(q, f.poly) || !f.poly.some((a, i) => { const b = f.poly[(i + 1) % f.poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L < 1e-6; })) return;
      const to = ap(f.m, q), go = Math.hypot(to[0] - p[0], to[1] - p[1]);
      if (go <= 0.05) return;
      const same = ways.findIndex(w => Math.hypot(w.to[0] - to[0], w.to[1] - to[1]) < 1e-6), w = { from: p, to, q, fi, layer: was.layer };
      if (same < 0) ways.push(w); else if (was.layer > ways[same].layer) ways[same] = w;
    });
    out.push(...ways);
  }
  // едут одинаково (весь край вверх) — хватит одной стрелки, у точки ближе к середине
  const mid = [0, 1].map(i => out.reduce((n, w) => n + w.from[i], 0) / (out.length || 1)), far = w => Math.hypot(w.from[0] - mid[0], w.from[1] - mid[1]), go = w => [w.to[0] - w.from[0], w.to[1] - w.from[1]];
  return out.filter(w => !out.some(o => o !== w && Math.hypot(go(o)[0] - go(w)[0], go(o)[1] - go(w)[1]) < 1e-6 && far(o) < far(w) - 1e-9));
}
// точка на середине края самой бумаги (не шва) — за неё тоже берутся
const edgeMid = (st, p) => st.facets.some(f => f.poly.some((a, i) => { const A = ap(f.m, a), B = ap(f.m, f.poly[(i + 1) % f.poly.length]); return Math.hypot((A[0] + B[0]) / 2 - p[0], (A[1] + B[1]) / 2 - p[1]) < 1e-6; }));
const holds = (q, poly) => { let up = 0, dn = 0; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], c = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); if (c > 1e-9) up++; else if (c < -1e-9) dn++; }); return !(up && dn); };
export function foldLines(st, next, s) {
  const m = [0, 1].map(i => (s.from[i] + s.to[i]) / 2), d = [s.to[0] - s.from[0], s.to[1] - s.from[1]], L = Math.hypot(...d), n = [d[0] / L, d[1] / L], u = [-n[1], n[0]];
  const off = p => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1], at = p => (p[0] - m[0]) * u[0] + (p[1] - m[1]) * u[1], pt = (k, e = 0) => [m[0] + u[0] * k + n[0] * e, m[1] + u[1] * k + n[1] * e];
  const spans = [], placed = [];   // placed — грани после шага, но на прежних местах: кто сверху и кто сдвинулся
  for (const f of next.facets) {
    const c = [0, 1].map(i => f.poly.reduce((a, p) => a + p[i], 0) / f.poly.length), was = st.facets.find(o => holds(c, o.poly));
    if (!was) continue;
    const q = f.poly.map(p => ap(was.m, p)), moved = was.m.some((x, i) => Math.abs(x - f.m[i]) > 1e-6);
    placed.push({ q, layer: was.layer, moved });
    if (moved) q.forEach((a, i) => { const b = q[(i + 1) % q.length]; if (Math.abs(off(a)) < 1e-5 && Math.abs(off(b)) < 1e-5) spans.push([Math.min(at(a), at(b)), Math.max(at(a), at(b))]); });
  }
  const join = xs => { const out = []; for (const x of xs.sort((a, b) => a[0] - b[0])) { const z = out.at(-1); if (z && x[0] <= z[1] + 1e-5) z[1] = Math.max(z[1], x[1]); else out.push([...x]); } return out; };
  const top = p => placed.filter(f => holds(p, f.q)).reduce((a, f) => (!a || f.layer > a.layer ? f : a), null);
  const all = join(spans), cuts = all.flatMap(([a, b]) => {   // режем на куски по краям граней, пересекающим линию, и смотрим, кто сверху
    const ks = [a, b];
    for (const { q } of placed) q.forEach((p, i) => { const r = q[(i + 1) % q.length], x = off(p), y = off(r); if (x * y < 0) { const k = at(p) + (at(r) - at(p)) * x / (x - y); if (k > a && k < b) ks.push(k); } else for (const z of [p, r]) if (Math.abs(off(z)) < 1e-5 && at(z) > a && at(z) < b) ks.push(at(z)); });
    ks.sort((x, y) => x - y);
    return ks.slice(1).map((k, i) => [ks[i], k]).filter(([x, y]) => y - x > 1e-5 && [-1e-3, 1e-3].some(e => top(pt((x + y) / 2, e))?.moved));
  });
  const seen = join(cuts);
  return (seen.length ? seen : all).map(([a, b]) => ({ a: pt(a), b: pt(b), hidden: !seen.length }));
}
// Подпись шага из самого сгиба — для фигурок, у которых слов нет: какой угол или край взяли и куда он пришёл.
// → [что, куда, как] — ключи словаря i18n, складывает их вместе main.js
const SIDE = (x, y, e) => (y > e ? 'верх' : y < -e ? 'низ' : '') + (x < -e ? 'лев' : x > e ? 'прав' : '');
const NAMED = { верх: 'Верхний', низ: 'Нижний', лев: 'Левый', прав: 'Правый', верхлев: 'Левый верхний', верхправ: 'Правый верхний', низлев: 'Левый нижний', низправ: 'Правый нижний' };
const ONTO = { верх: 'к верхнему углу', низ: 'к нижнему углу', лев: 'к левому углу', прав: 'к правому углу', верхлев: 'к левому верхнему углу', верхправ: 'к правому верхнему углу', низлев: 'к левому нижнему углу', низправ: 'к правому нижнему углу' };
const GOES = { верх: 'вверх', низ: 'вниз', лев: 'влево', прав: 'вправо', верхлев: 'вверх и влево', верхправ: 'вверх и вправо', низлев: 'вниз и влево', низправ: 'вниз и вправо' };
export function describe(st, s) {
  const P = st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), lo = [0, 1].map(i => Math.min(...P.map(p => p[i]))), hi = [0, 1].map(i => Math.max(...P.map(p => p[i])));
  const c = [0, 1].map(i => (lo[i] + hi[i]) / 2), r = [0, 1].map(i => (hi[i] - lo[i]) / 2 || 1), at = p => [0, 1].map(i => (p[i] - c[i]) / r[i]), near = (a, b, e = 0.02) => Math.hypot(a[0] - b[0], a[1] - b[1]) < e;
  const { from: p, to: q } = s, a = SIDE(...at(p), 0.3), tip = P.some(v => near(v, p, 1e-4)), edge = !tip && edgeMid(st, p);
  const what = a && tip ? `${NAMED[a]} угол` : a && edge ? `${NAMED[a]} край` : 'Клапан', d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(...d);
  const b = SIDE(...at(q), 0.3), rim = tip && b && P.some(v => near(v, q)), mid = at(q).every(x => Math.abs(x) < 0.12) || (edge && Math.abs(at(q)[Math.abs(d[0]) > Math.abs(d[1]) ? 0 : 1]) < 0.12);
  return [what, mid ? 'к середине' : rim ? ONTO[b] : GOES[SIDE(d[0] / L, d[1] / L, 0.38)], s.place ? 'внутрь' : s.mountain ? 'назад' : ''];
}
// Чей это рецепт, если он слово в слово наш: у моделей игры есть подписи шагов и поворот готовой фигурки, у чужих — нет.
// Имя модели в файле не важно, сверяем сами шаги
export function ownOf(data) {
  const key = JSON.stringify(data.steps);
  return [...OWN].find(id => !MODELS[id].hole && MODELS[id].steps.length <= data.steps.length && JSON.stringify(modelLevel(id, '', '').steps) === key) ?? null;
}
export const saysOf = data => { const M = MODELS[ownOf(data)]; return M ? [...(M.pre ?? []), ...M.steps].map(s => s.say ?? null) : null; };
export function shelfLevel(x, name, own) {
  const known = OWN.has(x.id) && !MODELS[x.id].hole;
  const data = x.fold ? levelData(name, x.paper, x.fold.steps, x.fold.sheet, x.fold.turn) : known ? modelLevel(x.id, name, x.paper) : own ? levelData(name, x.paper, own.steps, own.sheet, own.turn) : null;
  return data && { ...data, shelf: { ...(known && { id: x.id }), ...(x.fold && { ang: x.fold.ang }), ...(x.pose && { pose: x.pose }) } };
}
// обратно в запись; обычный уровень тоже встаёт. Файл чужой: имя модели берём, только если шаги и правда её
export function shelfRec(data) {
  const steps = stepsOf(data), n = steps.reduce(step, sheet(piecesOf(data))).folds.length, { id, ang, pose } = data.shelf ?? {};
  if (!steps.some(s => !s.flip && !s.open)) throw new Error('not a level');
  const known = typeof id === 'string' && OWN.has(id) && !MODELS[id].hole, whole = known && !ang && JSON.stringify(modelLevel(id, '', '').steps) === JSON.stringify(data.steps);
  return { id: known && (whole || ang) ? id : 'free', name: String(data.name ?? '').replace(/[<>&"]/g, '').slice(0, 40), paper: String(data.paper),
    ...(!whole && { fold: { ...(data.sheet && data.sheet !== 'square' && { sheet: data.sheet }), ...(turned(data.turn) && { turn: turned(data.turn) }), steps: data.steps, ang: Array.from({ length: n }, (_, i) => (Number.isFinite(ang?.[i]) ? ang[i] : null)) } }),
    ...(typeof pose === 'string' && { pose }) };
}

const b64 = s => { const b = new TextEncoder().encode(s); let r = ''; for (const c of b) r += String.fromCharCode(c); return btoa(r); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
export const levelCode = data => MARK + b64(JSON.stringify(data));

// Уровень из текста: код, JSON-файл или PDF (прочитанный как текст) — код ищется по метке, иначе весь текст — JSON
export function readLevel(text) {
  const k = text.lastIndexOf(MARK), m = k >= 0 && text.slice(k + MARK.length).match(/^[A-Za-z0-9+/=]+/);
  let data = null;
  try { data = JSON.parse(m ? unb64(m[0]) : text); } catch { /* не JSON — не уровень */ }
  if (data?.format !== FORMAT || !Array.isArray(data.steps) || !data.steps.length) throw new Error('not a level');
  return data;
}

// PDF из картинок: страница — одна JPEG во всю ширину A4. Уровень едет комментарием во второй строке: читалки его не
// показывают, а импорт находит по метке.
export function pdf(pages, tag = '') {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put(`%PDF-1.4\n%${tag}\n`);
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`));
  pages.forEach(({ jpeg, w, h }, i) => {
    const p = 3 + 3 * i, W = 595.28, H = +(W * h / w).toFixed(2), cs = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /I ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
    obj(p + 1, () => put(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(p + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); put(jpeg); put('\nendstream'); });
  });
  const x = len, size = 3 + 3 * pages.length;
  put(`xref\n0 ${size}\n0000000000 65535 f \n${offs.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
  const out = new Uint8Array(len);
  parts.reduce((k, b) => (out.set(b, k), k + b.length), 0);
  return out;
}
