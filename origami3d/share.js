// Поделиться сложенным, как у Андрея (freestyle export/import): рецепт из «Свободно» — файлом уровня, кодом или
// PDF-инструкцией, а потом обратно уровнем, где дырка — силуэт готовой фигурки. Уровень — шаги paper.step с листа sheet().
// Без DOM: проверяется в node (share.test.js).
import { MODELS, SHEETS } from './models.js';
import { turn, SYM, sheet, step, openings } from './paper.js';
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
export const levelData = (name, paper, steps, sheet = 'square') => ({ format: FORMAT, v: 1, name: String(name).slice(0, 40), paper, ...(sheet !== 'square' && { sheet }), steps });

// Фигурка с полки ⇄ тот же файл уровня плюс shelf: чья это модель, углы складок и поза. Запись без рецепта — модель
// игры (шаги из MODELS) или свой уровень (own — его данные). Одна картинка (старые записи) — null.
const modelLevel = (id, name, paper) => {
  const M = MODELS[id], s = !M.paper ? 'square' : Object.keys(SHEETS).find(k => JSON.stringify(SHEETS[k].pieces) === JSON.stringify(M.paper)) ?? '@' + id;
  return levelData(name, paper, [...(M.pre ?? []), ...M.steps].map(pack), s);
};
// имя листа для подписи в PDF
const RECT = { hat: 'Прямоугольник 3 : 4', popper: 'Лист A4', frog: 'Прямоугольник 1 : 2' };
export const sheetName = (s = 'square') => SHEETS[s]?.name ?? RECT[s.slice(1)] ?? 'Квадрат';
export function shelfLevel(x, name, own) {
  const known = OWN.has(x.id) && !MODELS[x.id].hole;
  const data = x.fold ? levelData(name, x.paper, x.fold.steps, x.fold.sheet) : known ? modelLevel(x.id, name, x.paper) : own ? levelData(name, x.paper, own.steps, own.sheet) : null;
  return data && { ...data, shelf: { ...(known && { id: x.id }), ...(x.fold && { ang: x.fold.ang }), ...(x.pose && { pose: x.pose }) } };
}
// обратно в запись; обычный уровень тоже встаёт. Файл чужой: имя модели берём, только если шаги и правда её
export function shelfRec(data) {
  const steps = stepsOf(data), n = steps.reduce(step, sheet(piecesOf(data))).folds.length, { id, ang, pose } = data.shelf ?? {};
  if (!steps.some(s => !s.flip && !s.open)) throw new Error('not a level');
  const known = typeof id === 'string' && OWN.has(id) && !MODELS[id].hole, whole = known && !ang && JSON.stringify(modelLevel(id, '', '').steps) === JSON.stringify(data.steps);
  return { id: known && (whole || ang) ? id : 'free', name: String(data.name ?? '').replace(/[<>&"]/g, '').slice(0, 40), paper: String(data.paper),
    ...(!whole && { fold: { ...(data.sheet && data.sheet !== 'square' && { sheet: data.sheet }), steps: data.steps, ang: Array.from({ length: n }, (_, i) => (Number.isFinite(ang?.[i]) ? ang[i] : null)) } }),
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
