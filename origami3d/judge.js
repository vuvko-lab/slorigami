// Оценка своей модели: насколько сложна и какой формы. Из этого — статы юнита и способности.
// Сложность — по шагам рецепта, форма — по силуэту сложенной фигуры (сетка точек по столу).
import { ap, covers, area, point3 } from './paper.js';

const GRID = 56;

// сколько сгибов делать руками: составной шаг — один жест, переворот и поза (приподнятый флап) не в счёт
export const complexity = steps => steps.filter(s => !s.flip && !s.open && s.lift === undefined).length;

function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// Силуэт и толщина. Поднятые сгибы (крылья в позе) считаются по 3D-позе, вид сверху.
export function shape(st) {
  const flat = st.folds.every(f => f.angle === Math.PI);
  const pos = (f, p) => (flat ? ap(f.m, p) : point3(st, f, p).slice(0, 2));
  const fs = st.facets.map(f => ({ ...f, m: f.m, v: f.poly.map(p => pos(f, p)) }));
  // в позе грани уже на месте: covers работает по m, поэтому подменяем грань её 2D-проекцией
  const proj = fs.map(f => ({ poly: f.v, m: [1, 0, 0, 1, 0, 0] }));
  const pts = proj.flatMap(f => f.poly);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), side = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0);
  const cell = side / GRID, inside = q => proj.some(f => Math.abs(area(f.poly)) > 1e-9 && covers(f, q));
  const cells = [];
  let layers = 0, maxLayers = 0;
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
    const q = [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell];
    const n = proj.filter(f => Math.abs(area(f.poly)) > 1e-9 && covers(f, q)).length;
    if (!n) continue;
    cells.push(q); layers += n; maxLayers = Math.max(maxLayers, n);
  }
  const A = cells.length * cell * cell;
  const cx = cells.reduce((s, q) => s + q[0], 0) / cells.length, cy = cells.reduce((s, q) => s + q[1], 0) / cells.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of cells) { sxx += (x - cx) ** 2; syy += (y - cy) ** 2; sxy += (x - cx) * (y - cy); }
  const tr = (sxx + syy) / 2, det = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy ** 2);
  const l1 = tr + det, l2 = Math.max(1e-9, tr - det);
  const axis = Math.atan2(l1 - sxx, sxy || 1e-9);          // направление главной оси
  const h = hull(pts);
  const solidity = A / Math.max(1e-9, Math.abs(area(h)));

  // острые концы: вершины силуэта, где бумаги вокруг меньше 1/6 круга (угол < 60°)
  const tips = [];
  for (const p of pts) {
    let k = 0;
    for (let a = 0; a < 24; a++) if (inside([p[0] + 0.03 * Math.cos(a * Math.PI / 12), p[1] + 0.03 * Math.sin(a * Math.PI / 12)])) k++;
    if (k > 0 && k <= 4 && !tips.some(t => Math.hypot(t[0] - p[0], t[1] - p[1]) < 0.08)) tips.push(p);
  }
  // пара острых концов, зеркальных относительно главной оси и далеко от неё, — крылья
  const d = [Math.cos(axis), Math.sin(axis)];
  const off = p => (p[0] - cx) * -d[1] + (p[1] - cy) * d[0], along = p => (p[0] - cx) * d[0] + (p[1] - cy) * d[1];
  const len = Math.sqrt(l1 / cells.length) * 2;
  // или два отдельных флапа, поднятых хотя бы на 30° от листа, каждый не меньше 1/20 бумаги
  const up = st.folds.flatMap((f, k) => (Math.abs(f.angle - Math.PI / 2) < Math.PI / 3 ? [st.facets.filter(x => x.hinges.includes(k))] : []))
    .filter(fl => fl.reduce((s, f) => s + Math.abs(area(f.poly)), 0) > 2 / 20);
  const wings = up.some((a, i) => up.slice(i + 1).some(b => !b.some(f => a.includes(f)))) || flat && tips.some(a => Math.abs(off(a)) > 0.45 * len
    && tips.some(b => b !== a && Math.abs(off(a) + off(b)) < 0.1 && Math.abs(along(a) - along(b)) < 0.1));
  return {
    area: A / 2, layers: layers / cells.length, maxLayers, elong: Math.sqrt(l1 / l2),
    solidity, tips: tips.length, wings,
  };
}

// Статы юнита. Сложнее — сильнее, но линия строит реже и складывать дольше.
export function judge(st, steps) {
  // числа подобраны расчётом боя: оценка заготовки близка к её карточке, а модель в один-два сгиба не выигрывает в одиночку
  const c = Math.max(1, complexity(steps)), s = shape(st), P = 0.7 * c ** 0.6;
  const u = { hp: 60 * P, atk: 9 * P, range: 0.5, speed: 1.1, cd: 1.0, every: 3.5 + 0.8 * c };
  const traits = [];
  if (s.tips >= 3) {
    u.atk *= 1 + 0.12 * Math.min(s.tips, 6);
    if (s.tips >= 4) { u.thorns = 0.25; traits.push(`Колючий: ${s.tips} острых концов — бьёт сильнее, атакующих в упор ранит в ответ`); }
    else traits.push(`Острый: ${s.tips} острых конца — бьёт сильнее`);
  }
  if (s.elong >= 2.2) {
    u.range = Math.min(3.5, 0.5 + (s.elong - 1.6) * 1.5); u.hp *= 0.75;
    traits.push(`Длинный (${s.elong.toFixed(1)}:1): бьёт издалека, дальность ${u.range.toFixed(1)}`);
  }
  if (s.layers >= 3) {
    u.armor = Math.min(0.4, (s.layers - 1.5) * 0.08);
    traits.push(`Толстый (${s.layers.toFixed(1)} слоя в среднем): броня −${Math.round(u.armor * 100)}% урона`);
  }
  if (s.solidity >= 0.85 && s.elong < 1.6) {
    u.hp *= 1.4; u.speed *= 0.7;
    traits.push('Крепыш: плотная фигура без выступов — больше здоровья, медленнее');
  }
  if (s.wings) { u.fly = true; u.hp *= 0.7; u.speed *= 1.3; traits.push('Крылатый: летит, ближний бой его не достаёт'); }
  u.speed *= 0.8 + 0.5 * (1 - Math.min(1, s.area * 1.6));   // маленькая фигура шустрее
  if (!traits.length) traits.push('Обычный: без особых черт');
  for (const k of ['hp', 'atk', 'speed', 'every']) u[k] = +u[k].toFixed(k === 'hp' ? 0 : 2);
  return { complexity: c, shape: s, unit: u, traits };
}
