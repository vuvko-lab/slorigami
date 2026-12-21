// Плоское складывание листа. Лист — набор выпуклых граней; у грани есть многоугольник в координатах листа,
// аффинная карта m на стол (повороты и отражения), слой в стопке и список сгибов, которые её переносили.
// Сгиб «точку from положить на точку to»: линия — серединный перпендикуляр, переезжает сторона с from.

export const THICK = 0.0012;  // толщина бумаги: на столько слой лежит над слоем под ним
const E = 1e-7;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const ap = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[4], m[2] * p[0] + m[3] * p[1] + m[5]];

// Квадрат со стороной √2 ромбом: низ (0,-1), право (1,0), верх (0,1), лево (-1,0).
export function sheet() {
  const poly = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return { facets: [{ poly, m: [1, 0, 0, 1, 0, 0], layer: 0, hinges: [] }], folds: [] };
}

export function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

// Режет многоугольник по знаку s (значения в вершинах): [часть s>0, часть s<0].
function clip(poly, s) {
  const pos = [], neg = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length, a = poly[i], b = poly[j];
    if (s[i] >= -E) pos.push(a);
    if (s[i] <= E) neg.push(a);
    if ((s[i] > E && s[j] < -E) || (s[i] < -E && s[j] > E)) {
      const t = s[i] / (s[i] - s[j]), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      pos.push(p); neg.push(p);
    }
  }
  const ok = p => p.length >= 3 && Math.abs(area(p)) > 1e-6;
  return [ok(pos) ? pos : null, ok(neg) ? neg : null];
}

export function line(from, to) {
  const v = [from[0] - to[0], from[1] - to[1]], len = Math.hypot(v[0], v[1]);
  if (len < 1e-3) return null;
  const n = [v[0] / len, v[1] / len];
  return { n, c: dot([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], n) };
}

const centroid = poly => poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);

// Точка стола q лежит на грани (грань выпуклая, обход любой).
export function covers(f, q) {
  const v = f.poly.map(p => ap(f.m, p));
  let sign = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length];
    const cr = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    if (Math.abs(cr) < 1e-9) continue;
    if (sign && Math.sign(cr) !== sign) return false;
    sign = Math.sign(cr);
  }
  return true;
}

// Общий кусок двух граней на столе (грани выпуклые) или null, если они только касаются краем.
function inter(a, b) {
  let poly = a.poly.map(p => ap(a.m, p));
  const v = b.poly.map(p => ap(b.m, p)), dir = Math.sign(area(v));
  for (let i = 0; i < v.length && poly; i++) {
    const p = v[i], q = v[(i + 1) % v.length];
    poly = clip(poly, poly.map(x => dir * ((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]))))[0];
  }
  return poly && Math.abs(area(poly)) > 1e-5 ? poly : null;
}
const overlap = (a, b) => !!inter(a, b);

// Сведения о грани для выбора в рецептах: s — центр в координатах листа, t — на столе.
const info = f => { const s = centroid(f.poly); return { s, t: ap(f.m, s), layer: f.layer }; };

// Плотная перенумерация слоёв (порядок тот же, дыр нет). Грани копируются: старое состояние нужно для отката.
function rerank(facets) {
  const rank = new Map([...new Set(facets.map(f => f.layer))].sort((a, b) => a - b).map((v, i) => [v, i]));
  return facets.map(f => ({ poly: f.poly, m: f.m, hinges: f.hinges, layer: rank.get(f.layer) }));
}

// Сгиб «положи from на to». Какая бумага едет, решает физика, а не рецепт: берутся layers верхних слоёв под рукой
// (у горы — нижних), к ним добавляется всё, что пришито к ним бумагой не по линии сгиба, и всё, что лежит на пути
// флапа (у долины — сверху, у горы — снизу). Бумага не рвётся по построению. Опции:
//   mountain — флап уходит под низ; angle — угол, на котором сгиб остаётся в 3D (поза модели);
//   layers: k — сколько слоёв взять под точкой from (по умолчанию все);
//   place: 'inside' | 'outside' — обратный сгиб: передняя половина флапа и задняя гнутся навстречу;
//   sel(info) — только для частей составного шага (расплющивание, лепесток): какой кусок бумаги участвует.
//          Промежуточные части такого шага не обязаны быть физичными, проверяется итог шага.
export function fold(st, from, to, o = {}) {
  const ln = line(from, to);
  if (!ln) return null;
  const { n, c } = ln, sd = p => dot(p, n) - c;
  const pieces = [];
  st.facets.forEach((f, src) => {
    const [pos, neg] = clip(f.poly, f.poly.map(p => sd(ap(f.m, p))));
    if (pos) pieces.push({ ...f, poly: pos, src, side: 1 });
    if (neg) pieces.push({ ...f, poly: neg, src, side: -1 });
  });
  // only — номера граней, которые вообще можно взять (поднятый флап: тело под ним в раскладке руке не мешает)
  const only = o.only && new Set(o.only);
  const moving = pieces.filter(f => f.side > 0 && (!o.sel || o.sel(info(f))) && (!only || only.has(f.src)));
  if (!moving.length) return null;
  let move, extra = 0;   // extra — сколько слоёв под рукой уехало сверх layers: их потянула пришитая бумага
  if (o.sel) move = new Set(moving);
  else {
    const up = o.mountain && !o.place ? -1 : 1;
    const under = moving.filter(f => covers(f, from)).sort((a, b) => up * (b.layer - a.layer)), groups = [];
    for (const f of under) {
      const g = groups[groups.length - 1];
      if (g && !g.some(h => overlap(f, h))) g.push(f); else groups.push([f]);
    }
    if (!groups.length) return null;
    const adj = seams({ facets: moving });
    const pick = cnt => {
    const move = new Set(groups.slice(0, cnt).flat());
    const lo = () => Math.min(...[...move].map(f => f.layer)), hi = () => Math.max(...[...move].map(f => f.layer));
    for (let grow = true; grow;) {
      grow = false;
      for (const [i, j, a, b] of adj) {
        const f = moving[i], g = moving[j];
        if (move.has(f) === move.has(g)) continue;
        if (Math.abs(sd(ap(f.m, a))) < 1e-6 && Math.abs(sd(ap(f.m, b))) < 1e-6) continue;   // шов по линии сгиба — это петля
        move.add(f); move.add(g); grow = true;
      }
      for (const g of moving) {
        if (move.has(g)) continue;
        // на пути флапа: долина — над ним, гора — под ним, обратный — между его слоями
        const block = [...move].some(f => overlap(f, g) && (o.place ? g.layer > lo() && g.layer < hi() : up * (g.layer - f.layer) > 0));
        if (block) { move.add(g); grow = true; }
      }
    }
    return move;
    };
    // «Все слои» сдвинули бы весь лист: значит, прошлый флап тянут назад по его складке — едут только верхние слои
    let cnt = o.layers || groups.length;
    move = pick(cnt);
    while (!o.layers && cnt > 1 && pieces.every(f => move.has(f))) move = pick(--cnt);
    if (o.layers) extra = groups.slice(cnt).filter(g => g.some(f => move.has(f))).length;
  }
  const still = [], moved = [];
  for (const f of pieces) (move.has(f) ? moved : still).push(f);
  if (!moved.length || !still.length) return null;   // сгиб мимо листа или «перенести весь лист»
  // Толщина: стопка из k слоёв огибает на сгибе сама себя, на изгиб уходит π·k·THICK бумаги. Флап короче — не согнуть,
  // как настоящий лист больше 6–7 раз пополам. У обратного сгиба половинки гнутся порознь.
  const ax = [-n[1], n[0]], iv = moved.map(f => f.poly.map(p => ap(f.m, p)).filter(p => Math.abs(sd(p)) < 1e-6).map(p => dot(p, ax)))
    .filter(q => q.length > 1).map(q => [Math.min(...q), Math.max(...q)]), ends = [...new Set(iv.flat())].sort((a, b) => a - b);
  let stack = 0;
  for (let i = 1; i < ends.length; i++) { const x = (ends[i - 1] + ends[i]) / 2; stack = Math.max(stack, iv.filter(([a, b]) => a < x && x < b).length); }
  const reach = Math.max(...moved.flatMap(f => f.poly.map(p => sd(ap(f.m, p))))), bend = o.place ? Math.ceil(stack / 2) : stack;
  const thick = !o.sel && Math.PI * bend * THICK > reach ? stack : 0;
  // неподвижные половинки одной грани срастаются обратно: где бумага не гнулась, складки нет
  const whole = [];
  const bySrc = new Map();
  for (const f of still) bySrc.set(f.src, [...(bySrc.get(f.src) || []), f]);
  for (const [src, fs] of bySrc) {
    const both = fs.length === 2 || (fs.length === 1 && !moved.some(m => m.src === src));
    whole.push(both ? { ...st.facets[src] } : strip(fs[0]));
  }
  const k = st.folds.length;
  const r = [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[1], 1 - 2 * n[1] * n[1]];
  const refl = m => [
    r[0] * m[0] + r[1] * m[2], r[0] * m[1] + r[1] * m[3],
    r[2] * m[0] + r[3] * m[2], r[2] * m[1] + r[3] * m[3],
    r[0] * m[4] + r[1] * m[5] + 2 * c * n[0], r[2] * m[4] + r[3] * m[5] + 2 * c * n[1],
  ];
  const layers = st.facets.map(f => f.layer), top = Math.max(...layers), bot = Math.min(...layers);
  const span = fs => { const l = fs.map(f => f.layer); return [Math.min(...l), Math.max(...l)]; };
  const angle = o.angle ?? Math.PI, folds = [...st.folds];
  let out, rib;
  const ml = [...new Set(moved.map(f => f.layer))].sort((a, b) => a - b);
  if (o.place && ml.length > 1) {
    const back = new Set(ml.slice(0, Math.floor(ml.length / 2)));
    const B = moved.filter(f => back.has(f.layer)), F = moved.filter(f => !back.has(f.layer));
    const [blo, bhi] = span(B), [flo, fhi] = span(F);
    // передняя половина раскрывается к зрителю, задняя от него; где лягут — решает place
    rib = o.place === 'inside' ? ribOf(moved, whole, f => back.has(f.layer), n, c, st.folds) : undefined;
    folds.push({ n, c, mountain: false, angle, rib }, { n, c, mountain: true, angle, rib });
    const lay = o.place === 'inside'
      ? f => (back.has(f.layer) ? flo - 0.9 + 0.39 * (bhi - f.layer) / (bhi - blo + 1) : flo - 0.5 + 0.39 * (fhi - f.layer) / (fhi - flo + 1))
      : f => (back.has(f.layer) ? bot - 1 - (f.layer - blo) : top + 1 + (fhi - f.layer));
    out = moved.map(f => ({ poly: f.poly, m: refl(f.m), hinges: [...f.hinges, back.has(f.layer) ? k + 1 : k], layer: lay(f) }));
  } else {
    const [lo, hi] = span(moved);
    folds.push({ n, c, mountain: !!o.mountain, angle, rate: o.rate ?? 1 });
    out = moved.map(f => ({
      poly: f.poly, m: refl(f.m), hinges: [...f.hinges, k],
      layer: o.mountain ? bot - 1 - (f.layer - lo) : top + 1 + (hi - f.layer),
    }));
  }
  const facets = rerank(whole.concat(out));
  rib?.pages?.forEach((s, i) => { facets[i].page = { k, s }; });
  return { facets, folds, ...(thick && { thick }), ...(extra && { extra }) };
}
const strip = f => ({ poly: f.poly, m: f.m, layer: f.layer, hinges: f.hinges });

// Ребро выворота — шов между передней и задней половинами кончика: p — где его пересекает линия сгиба, r — вдоль ребра
// к кончику, m — поперёк, к бумаге, al — угол от ребра до линии сгиба (ребро повернётся внутрь на 2·al).
// pages — половинки тела, к которым пришит кончик (номер грани → 1 перед, −1 зад): держатся только за ось ребра и
// могут раскрыться, как страницы книги. Если тело так не раскрыть (кончик — на флапе, который сам вывернут, как
// голова на шее), страницы — половинки этого флапа, а гнутся они как бумага: у кончика раскрыты полностью, к основанию
// флапа (flex: s0 → s1 вдоль ребра) всё меньше, у основания закрыты. Не вышло и так — pages нет, выворот мягкий.
// Нет одного прямого ребра — undefined, половинки просто гнутся по линии.
function ribOf(moved, body, isBack, n, c, folds) {
  const all = { facets: [...moved, ...body] }, T = moved.length, adj = seams(all), tip = i => i < T;
  const pts = adj.filter(([i, j]) => tip(i) && tip(j) && isBack(moved[i]) !== isBack(moved[j]))
    .flatMap(([i, , a, b]) => [ap(moved[i].m, a), ap(moved[i].m, b)]).sort((a, b) => dot(a, n) - dot(b, n));
  if (!pts.length) return undefined;
  const a = pts[0], b = pts.at(-1), L = Math.hypot(...sub(b, a)), r = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  if (!(dot(r, n) > 1e-6) || pts.some(q => Math.abs(cross2(r, sub(q, a))) > 1e-6)) return undefined;
  const h = (c - dot(a, n)) / dot(r, n), p = [a[0] + r[0] * h, a[1] + r[1] * h], off = (f, q) => cross2(r, sub(ap(f.m, q), p));
  const side = Math.sign(moved.reduce((s, f) => s + off(f, centroid(f.poly)), 0)), m = [-r[1] * side, r[0] * side];
  const d = dot([-n[1], n[0]], m) > 0 ? [-n[1], n[0]] : [n[1], -n[0]], rib = { p, r, m, al: Math.atan2(dot(d, m), dot(d, r)), pages: null };
  if (!(rib.al < 1.5)) return rib;                              // ребро почти поперёк сгиба: книге пришлось бы вывернуться
  const book = can => {
    const page = new Map(), put = (i, s) => (page.has(i) ? page.get(i) === s : !!page.set(i, s));
    let ok = true;
    for (const [i, j] of adj) if (tip(i) !== tip(j)) ok &&= can(Math.max(i, j)) && put(Math.max(i, j), isBack(moved[Math.min(i, j)]) ? -1 : 1);
    for (let size = -1; ok && size !== page.size;) {
      size = page.size;
      for (const [i, j, a, b] of adj) {
        if (tip(i) || tip(j) || !can(i) || !can(j) || page.has(i) === page.has(j) && page.get(i) === page.get(j)) continue;
        if (Math.abs(off(all.facets[i], a)) < 1e-6 && Math.abs(off(all.facets[i], b)) < 1e-6) continue;   // шов на оси — петля книги
        ok &&= page.has(i) ? put(j, page.get(i)) : put(i, page.get(j));
      }
    }
    if (!ok || ![...page].every(([i]) => side * off(all.facets[i], centroid(all.facets[i].poly)) > 0)) return null;
    page.cover = [...page].flatMap(([i, s]) => body.filter((g, j) => !page.has(j + T) && s * (g.layer - all.facets[i].layer) > 0)
      .map(g => inter(g, all.facets[i])).filter(Boolean));          // чужие слои на пути страниц: там книга не раскроется
    return page;
  };
  let page = book(() => true);
  if (page?.cover.length) page = null;
  const R = !page && folds?.[Math.max(-1, ...moved.flatMap(f => f.hinges.filter(k => folds[k].rib)))]?.rib;
  if (R) {
    page = book(i => i >= T && body[i - T].hinges.some(k => folds[k].rib === R));
    const s = q => dot(sub(q, p), r), at = (i, q) => s(ap(all.facets[i].m, q));
    const s1 = Math.min(...moved.flatMap(f => f.poly.map(q => s(ap(f.m, q)))));
    // флап раскрывается только там, где вышел из-под чужих слоёв и отошёл от основания
    const s0 = page && Math.max(...adj.filter(([i, j]) => !tip(i) && !tip(j) && page.has(i) !== page.has(j)).flatMap(([i, , a, b]) => [at(i, a), at(i, b)]),
      ...page.cover.flat().map(s));
    if (page && s0 < s1 - 1e-3) rib.flex = { s0, s1 }; else page = null;
  }
  if (page) rib.pages = new Map([...page].map(([i, s]) => [i - T, s]));
  return rib;
}

// Выворот на доле t: f — на сколько повернулось ребро, e — раскрытие половинок кончика, w — страниц.
// С книгой ход точный: сначала она раскрывается до плоского (e = w = 90°), потом ребро едет внутрь, а книга
// закрывается, tan(f/2) = tan(al)·cos(w). Доли пути поровну по углам, чтобы ход был ровным. Без книги — просто плавно.
const WAY = 60;
function swing(rib, t) {
  if (!rib.pages) return { f: 2 * rib.al * t, e: Math.PI * t, w: 0 };
  const f = w => 2 * Math.atan(Math.tan(rib.al) * Math.cos(w)), w = i => Math.PI / 2 * (1 - i / WAY);
  rib.way ||= Array.from({ length: WAY }, (_, i) => Math.hypot(f(w(i + 1)) - f(w(i)), w(i + 1) - w(i))).reduce((a, d) => [...a, a.at(-1) + d], [Math.PI / 2]);
  const go = t * rib.way.at(-1);
  if (go < Math.PI / 2) return { f: 0, e: go, w: go };
  const i = Math.min(WAY - 1, rib.way.findLastIndex(d => d <= go)), W = w(i + (go - rib.way[i]) / (rib.way[i + 1] - rib.way[i]));
  return { f: f(W), e: Math.PI - W, w: W };
}
// Повернуть точку вокруг ребра на e (от бумаги к зрителю), затем само ребро — в плоскости фигурки на f.
function aboutRib(x, { p, r, m }, e, f = 0) {
  const q = sub(x, p), a = dot(q, r), b = dot(q, m), w = b * Math.cos(e) - x[2] * Math.sin(e);
  const u = a * Math.cos(f) - w * Math.sin(f), v = a * Math.sin(f) + w * Math.cos(f);
  return [p[0] + r[0] * u + m[0] * v, p[1] + r[1] * u + m[1] * v, b * Math.sin(e) + x[2] * Math.cos(e)];
}

// Перевернуть лист: поворот на π вокруг вертикальной оси x=0.
export function flip(st) {
  const k = st.folds.length, top = Math.max(...st.facets.map(f => f.layer));
  return {
    facets: st.facets.map(f => ({
      poly: f.poly, m: [-f.m[0], -f.m[1], f.m[2], f.m[3], -f.m[4], f.m[5]],
      layer: top - f.layer, hinges: [...f.hinges, k],
    })),
    folds: [...st.folds, { n: [1, 0], c: 0, flip: true, mountain: false, angle: Math.PI }],
  };
}

// Шаг рецепта: переворот, простой сгиб или составной (расплющивание, лепесток) — несколько сгибов разом.
export function step(st, s) {
  if (s.flip) return flip(st);
  if (s.op) return (s.op === 'petal' ? petalAt : squashAt)(st, s.from)?.next ?? null;   // свой жест: шаг считается по бумаге
  if (s.open || s.lift !== undefined) {   // поза: флап приподнимают или расправляют, новых складок нет
    const ks = s.open ? s.open.map(k => st.folds.length + k) : [s.lift];
    return { facets: st.facets, folds: st.folds.map((f, k) => (ks.includes(k) ? { ...f, angle: s.angle } : f)) };
  }
  const next = s.parts ? s.parts.reduce((a, p) => a && fold(a, p.from, p.to, p), st) : fold(st, s.from, s.to, s);
  if (next && s.parts) next.folds = next.folds.map((fd, k) => (k >= st.folds.length ? { ...fd, g: st.folds.length } : fd));   // один жест
  return next && !check(next).length ? next : null;   // физически невозможный сгиб не делается
}

// Поворот точки вокруг линии сгиба (лежит в плоскости стола) на угол сгиба. Выворот идёт иначе: ребро кончика
// поворачивается в плоскости фигурки, а половинки раскрываются вокруг ребра, как лодочка, и смыкаются с другой стороны.
function hinge(x, fd, angle) {
  const s = fd.mountain ? -1 : 1, d = [s * fd.n[1], -s * fd.n[0]];
  if (fd.rib) { const { f, e } = swing(fd.rib, angle / Math.PI); return aboutRib(x, fd.rib, s * e, f); }
  const v = [x[0] - fd.n[0] * fd.c, x[1] - fd.n[1] * fd.c, x[2]];
  const cos = Math.cos(angle), sin = Math.sin(angle), dv = (d[0] * v[0] + d[1] * v[1]) * (1 - cos);
  return [
    fd.n[0] * fd.c + v[0] * cos + d[1] * v[2] * sin + d[0] * dv,
    fd.n[1] * fd.c + v[1] * cos - d[0] * v[2] * sin + d[1] * dv,
    v[2] * cos + (d[0] * v[1] - d[1] * v[0]) * sin,
  ];
}

// Высота грани в стопке: на слой выше самой высокой грани, которую она накрывает. Грань — жёсткая плоскость,
// поэтому высота одна на всю грань, и слои не протыкают друг друга нигде.
const hcache = new WeakMap();
export function heights(st) {
  if (hcache.has(st)) return hcache.get(st);
  const F = st.facets, order = F.map((_, i) => i).sort((a, b) => F[a].layer - F[b].layer), h = new Map();
  for (let x = 0; x < order.length; x++) {
    const f = F[order[x]];
    let top = 0;
    for (let y = 0; y < x; y++) { const g = F[order[y]], hg = h.get(g) + 1; if (hg > top && overlap(f, g)) top = hg; }
    h.set(f, top);
  }
  hcache.set(st, h);
  return h;
}
export const stackHeight = st => Math.max(0, ...heights(st).values());

// Уровни граней сетки fin в стопке st: [со стороны лица, со стороны изнанки], больше — ближе к зрителю.
// Слои лежат в одной плоскости, и глубина у них совпадает; без уровней видеокарта выбирала бы ближний по шуму
// (z-fighting). LAYER — на сколько уровень сдвигает грань к зрителю: slope — в долях наклона (взгляд вскользь),
// units — в шагах буфера глубины; near — ближняя граница камеры, от неё зависит точность глубины.
export const LAYER = { near: 0.5, slope: 0.05, units: 1500 };
export function levels(st, fin) {
  const H = heights(st), top = stackHeight(st);
  return ownersIn(st, fin).map(f => { const h = H.get(f) ?? 0; return f.m[0] * f.m[3] - f.m[1] * f.m[2] > 0 ? [h, top - h] : [top - h, h]; });
}

// 3D-точка грани. angles — углы сгибов (по умолчанию из самих сгибов); так рисуются анимация и поза.
// Точка приподнята по нормали грани на её высоту в стопке, слой над слоем — на толщину бумаги.
export function point3(st, f, p, angles) {
  let x = chain(st, f, [p[0], p[1], 0], angles), u = chain(st, f, [p[0], p[1], 1], angles);
  x = turnPage(st, f, x, angles); u = turnPage(st, f, u, angles);
  const off = (heights(st).get(f) ?? 0) * THICK * Math.sign(f.m[0] * f.m[3] - f.m[1] * f.m[2]);
  return [x[0] + (u[0] - x[0]) * off, x[1] + (u[1] - x[1]) * off, x[2] + (u[2] - x[2]) * off];
}

// Сплошная сетка листа: грани режутся на треугольники с общими вершинами, поэтому бумага не может разойтись
// по шву. verts — точки в координатах листа, owners — грани, которым принадлежит вершина, tris — [a, b, c, грань]
// с обходом против часовой в координатах листа (лицевая сторона смотрит вверх), rings — контур каждой грани.
const mcache = new WeakMap();
export function mesh(st) {
  if (mcache.has(st)) return mcache.get(st);
  const verts = [], idx = new Map();
  const vid = p => {
    const k = `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;
    if (!idx.has(k)) { idx.set(k, verts.length); verts.push(p); }
    return idx.get(k);
  };
  for (const f of st.facets) f.poly.forEach(vid);
  const base = verts.length, owners = verts.map(() => []), tris = [], rings = [];
  st.facets.forEach((f, fi) => {
    const ring = [];
    for (let i = 0; i < f.poly.length; i++) {
      const a = f.poly[i], b = f.poly[(i + 1) % f.poly.length], d = sub(b, a), L = Math.hypot(...d), on = [];
      for (let v = 0; v < base; v++) {
        const t = dot(sub(verts[v], a), d) / (L * L);
        if (t > 1e-9 && t < 1 - 1e-9 && Math.abs(cross2(d, sub(verts[v], a))) / L < 1e-7) on.push([t, v]);
      }
      ring.push(vid(a), ...on.sort((x, y) => x[0] - y[0]).map(x => x[1]));
    }
    for (const v of ring) owners[v].push(fi);
    const c = verts.length, ccw = area(f.poly) > 0;
    verts.push(centroid(f.poly)); owners.push([fi]);
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; tris.push(ccw ? [c, a, b, fi] : [c, b, a, fi]); });
    rings.push(ring);
  });
  const m = { verts, owners, tris, rings };
  mcache.set(st, m);
  return m;
}

// 3D-точка грани без подъёма по толщине (лист нулевой толщины).
function pos3(st, f, p, angles) {
  return turnPage(st, f, chain(st, f, [p[0], p[1], 0], angles), angles);
}
// Цепочка поворотов грани. Пока прошлые шаги лежат плоско (угол π), повороты идут по порядку сгибов: ось каждого
// задана в раскладке своего времени. Если прошлый флап приподнят, а его потом ещё гнули, ось позднего сгиба осталась бы
// на столе. Тогда шаги идут с конца, каждый в рамке самой грани: F⁻¹ ∘ шаг ∘ F, где F — плоская раскладка грани до шага
// (сгиб на π — пол-оборота вокруг линии в плоскости, сам себе обратный). Шаг — сгибы одного жеста (g), внутри — по порядку.
function chain(st, f, x, angles) {
  const H = f.hinges, a = k => (angles ? angles[k] : st.folds[k].angle), g = k => st.folds[k].g ?? k, last = H.length && g(H.at(-1));
  if (H.every(k => g(k) === last || a(k) === Math.PI)) { for (const k of H) x = hinge(x, st.folds[k], a(k)); return x; }
  for (let i = H.length; i > 0;) {
    let j = i - 1;
    while (j > 0 && g(H[j - 1]) === g(H[i - 1])) j--;
    for (let q = 0; q < j; q++) x = hinge(x, st.folds[H[q]], Math.PI);
    for (let q = j; q < i; q++) x = hinge(x, st.folds[H[q]], a(H[q]));
    for (let q = j - 1; q >= 0; q--) x = hinge(x, st.folds[H[q]], Math.PI);
    i = j;
  }
  return x;
}
// страница книги раскрыта, только пока идёт её выворот; в готовом состоянии (angles нет) закрыта
function turnPage(st, f, x, angles) {
  if (!f.page || !angles) return x;
  const { rib } = st.folds[f.page.k], fl = rib.flex;
  const g = fl ? Math.min(1, Math.max(0, (dot(sub(x, rib.p), rib.r) - fl.s0) / (fl.s1 - fl.s0))) : 1;
  return aboutRib(x, rib, f.page.s * g * swing(rib, angles[f.page.k] / Math.PI).w);
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const inPoly = (poly, p) => {
  const s = Math.sign(area(poly));
  return poly.every((a, i) => s * cross2(sub(poly[(i + 1) % poly.length], a), sub(p, a)) > -1e-9);
};

// Углы складок состояния st на сетке финального состояния fin (грани fin мельче граней st или равны им).
// Ключ "u,v" — ребро сетки, слева от u→v; угол со знаком: долина +, гора −, ±π — сложено плашмя
// (знак плашмя — по слоям: лицевые стороны смотрят друг на друга — долина).
export const ownersIn = (st, fin) => fin.facets.map(f => { const c = centroid(f.poly); return st.facets.find(g => inPoly(g.poly, c)); });

// Куда «рука» ведёт лист на шаге: вершины сетки fin по граням st при углах сгибов angles. Вершина на шве
// получает среднее по своим граням — на середине составного сгиба грани расходятся, физика это сшивает.
export function guide(st, fin, angles, m = mesh(fin), from = st.folds.length) {
  const own = ownersIn(st, fin), n = m.verts.length, out = new Float64Array(n * 3), spread = new Float64Array(n);
  const still = own.map(f => f.hinges.every(k => k < from) && !(f.page?.k >= from));       // грань в этом шаге не двигается
  m.verts.forEach((p, v) => {
    const os = m.owners[v], lie = os.filter(fi => still[fi]), qs = os.map(fi => pos3(st, own[fi], p, angles));
    const use = lie.length ? [pos3(st, own[lie[0]], p, angles)] : qs;
    for (const q of use) for (let k = 0; k < 3; k++) out[v * 3 + k] += q[k] / use.length;
    for (const q of qs) spread[v] = Math.max(spread[v], Math.hypot(q[0] - out[v * 3], q[1] - out[v * 3 + 1], q[2] - out[v * 3 + 2]));
  });
  // Где грани согласны, поза движка и есть точное решение: ничего не растянуто, рука держит весь лист точно. Спорят они
  // только на вывороте (телу надо приоткрыться): тогда рука лишь ведёт, а куда лечь вершинам, решает физика.
  const agree = spread.every(d => d < 1e-6);
  out.held = new Uint8Array(n).fill(agree ? 1 : 0); out.spread = spread;
  out.pull = Float64Array.from(spread, d => 1 / (1 + (d / 0.01) ** 2));
  return out;
}

// Стопки выворота prev → next: слои одной половины (передней или задней) прижаты и едут вместе. Для каждой вершины —
// треугольники других слоёв её стопки, на которых она лежит, и доли их вершин: [v, a, b, c, wa, wb, wc].
export function stacks(prev, next, fin, m = mesh(fin)) {
  const k = prev.folds.length; if (!next.folds[k]?.rib || next.folds[k].rib.pages) return [];
  const was = ownersIn(prev, fin), now = ownersIn(next, fin), tip = now.map(f => f.hinges.includes(k) ? 1 : f.hinges.includes(k + 1) ? -1 : 0);
  const cut = (Math.min(...was.filter((_, i) => tip[i] > 0).map(f => f.layer)) + Math.max(...was.filter((_, i) => tip[i] < 0).map(f => f.layer))) / 2;
  const group = was.map((f, i) => (f.layer > cut ? 1 : 2) + (tip[i] ? 2 : 0)), flat = (fi, v) => ap(was[fi].m, m.verts[v]), out = [];
  m.verts.forEach((_, v) => {
    const p = flat(m.owners[v][0], v), gs = new Set(m.owners[v].map(fi => group[fi]));
    for (const [a, b, c, fi] of m.tris) {
      if (!gs.has(group[fi]) || m.owners[v].includes(fi)) continue;
      const A = flat(fi, a), B = flat(fi, b), C = flat(fi, c), d = cross2(sub(B, A), sub(C, A));
      const wb = cross2(sub(p, A), sub(C, A)) / d, wc = cross2(sub(B, A), sub(p, A)) / d, wa = 1 - wb - wc;
      if (Math.min(wa, wb, wc) > -1e-6) out.push([v, a, b, c, wa, wb, wc]);
    }
  });
  return out;
}

// Углы сгибов на доле t шага. Части составного сгиба связаны: у плоско складываемой вершины из четырёх складок
// тангенсы половинных углов пропорциональны (rate), поэтому грани сходятся в каждом кадре, а не только в конце.
// Старые складки, у которых в шаге меняется угол (крылья расправляют), идут от угла prev к своему.
export const anglesAt = (st, from, t, prev) => st.folds.map(({ angle, rate = 1 }, k) => {
  if (k >= from) return rate === 1 ? t * angle : 2 * Math.atan(rate * Math.tan(t * angle / 2));
  const was = prev?.folds[k]?.angle ?? angle;
  return was + (angle - was) * t;
});

// Какую складку крутит рука, взявшая грань f: последний сгиб, который её двигал. Флап поднимается и опускается
// вокруг своей линии, если после этого сгиба его не гнули (перевороты не в счёт), к остальной бумаге он пришит
// только по этой линии и снаружи на нём нет чужих слоёв. Иначе null — так флап не повернуть, не порвав бумагу.
export function liftable(st, f) {
  const k = f.hinges.filter(j => !st.folds[j].flip).at(-1), fd = st.folds[k];
  if (!fd || fd.rib) return null;
  const M = new Set(st.facets.filter(g => g.hinges.includes(k)));
  if ([...M].some(g => g.hinges.slice(g.hinges.indexOf(k) + 1).some(j => !st.folds[j].flip))) return null;
  const odd = st.folds.slice(k + 1).filter(d => d.flip).length % 2, n = odd ? [-fd.n[0], fd.n[1]] : fd.n;
  const on = (g, q) => Math.abs(dot(ap(g.m, q), n) - fd.c) < 1e-6, F = st.facets;
  for (const [i, j, a, b] of seams(st)) if (M.has(F[i]) !== M.has(F[j]) && !(on(F[i], a) && on(F[i], b))) return null;
  const out = (fd.mountain ? -1 : 1) * (odd ? -1 : 1);
  for (const g of M) for (const h of F) if (!M.has(h) && out * (h.layer - g.layer) > 0 && overlap(g, h)) return null;
  return k;
}

export function creaseAngles(st, fin, m = mesh(fin)) {
  const own = ownersIn(st, fin);
  const front = f => {
    const c = centroid(f.poly), ccw = area(f.poly) > 0, a = f.poly[ccw ? 0 : 1], b = f.poly[ccw ? 1 : 0], o = pos3(st, f, c);
    return unit3(cross3(sub3(pos3(st, f, a), o), sub3(pos3(st, f, b), o)));
  };
  const left = new Map(), out = new Map();
  for (const [p, q, r, fi] of m.tris) for (const [u, v] of [[p, q], [q, r], [r, p]]) left.set(u + ',' + v, fi);
  for (const [key, fi] of left) {
    const [u, v] = key.split(',').map(Number), fj = left.get(v + ',' + u);
    if (fj === undefined || fj === fi) continue;
    const A = own[fi], B = own[fj];
    if (A === B) { out.set(key, 0); continue; }
    const nA = front(A), nB = front(B), e = unit3(sub3(pos3(st, A, m.verts[v]), pos3(st, A, m.verts[u])));
    let th = Math.atan2(dot3(cross3(nA, e), nB), dot3(nA, nB));
    if (Math.abs(th) > Math.PI - 1e-3) {
      const up = A.m[0] * A.m[3] - A.m[1] * A.m[2] > 0 ? A : B, down = up === A ? B : A;
      th = up.layer < down.layer ? Math.PI : -Math.PI;
    }
    out.set(key, th);
  }
  return out;
}

// Точки привязки для свободного складывания: вершины и середины рёбер граней на столе.
export function keyPoints(st) {
  const seen = new Map();
  const add = p => { const key = p.map(v => Math.round(v * 1e3)).join(); if (!seen.has(key)) seen.set(key, p); };
  for (const f of st.facets) {
    const q = f.poly.map(p => ap(f.m, p));
    q.forEach((p, i) => { const b = q[(i + 1) % q.length]; add(p); add([(p[0] + b[0]) / 2, (p[1] + b[1]) / 2]); });
  }
  return [...seen.values()];
}

// Насколько жест игрока (from→to) похож на нужный сгиб: 0 — точно, 1 — на границе допуска, >1 — мимо.
export function foldError(a, b, tolDeg = 15, tolDist = 0.15) {
  const la = line(a.from, a.to), lb = line(b.from, b.to);
  if (!la || !lb) return Infinity;
  const ang = Math.acos(Math.min(1, dot(la.n, lb.n))) * 180 / Math.PI;
  return Math.max(ang / tolDeg, Math.abs(la.c - lb.c) / tolDist);
}

export function bbox(st) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of st.facets) for (const p of f.poly) {
    const q = ap(f.m, p);
    b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]);
  }
  return b;
}

// ---------- расплющивание и лепесток своими жестами ----------
// В рецептах составной шаг задан руками: какие куски бумаги куда (sel). Здесь то же считается по самой бумаге, поэтому
// в «Свободно» эти сгибы делаются жестом: взял флап или угол — тянешь по стрелке. Итог проверяется, как любой шаг.
const det = m => m[0] * m[3] - m[1] * m[2];
const unit = v => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
const mirrorAt = (p, { n, c }) => { const k = 2 * (dot(p, n) - c); return [p[0] - k * n[0], p[1] - k * n[1]]; };
const lineOf = (a, b) => { const d = unit(sub(b, a)), n = [-d[1], d[0]]; return { n, c: dot(a, n) }; };
const inAny = (fs, s) => fs.some(f => inPoly(f.poly, s));
const onTable = (st, i, a, b) => [ap(st.facets[i].m, a), ap(st.facets[i].m, b)];
const under = (st, p) => st.facets.filter(f => covers(f, p)).sort((a, b) => b.layer - a.layer);   // грани под точкой, верхняя первой

// Флап: грань f0 и всё, что пришито к ней не по линии h. Годится, если лежит по одну сторону h и сверху всего, что
// накрывает, — тогда его можно поднять вокруг h. Линия — любого шва; из подходящих берётся самый маленький флап.
function flapAt(st, f0) {
  const F = st.facets, S = seams(st), lines = [];
  for (const [i, , a, b] of S) {
    const l = lineOf(...onTable(st, i, a, b));
    if (!lines.some(m => Math.abs(cross2(l.n, m.n)) < 1e-6 && Math.abs(l.c - dot(l.n, m.n) * m.c) < 1e-6)) lines.push(l);
  }
  let best = null;
  for (const h of lines) {
    const on = (i, a, b) => onTable(st, i, a, b).every(q => Math.abs(dot(q, h.n) - h.c) < 1e-6), M = new Set([F.indexOf(f0)]);
    for (let grow = true; grow;) {
      grow = false;
      for (const [i, j, a, b] of S) if (M.has(i) !== M.has(j) && !on(i, a, b)) { M.add(i); M.add(j); grow = true; }
    }
    if (M.size === F.length || (best && M.size >= best.M.size)) continue;
    const d = [...M].flatMap(i => F[i].poly.map(q => dot(ap(F[i].m, q), h.n) - h.c)), s = Math.max(...d) > -Math.min(...d) ? 1 : -1;
    if (d.some(x => s * x < -1e-6)) continue;                                                     // флап по обе стороны линии
    if (F.some((g, j) => !M.has(j) && [...M].some(i => g.layer > F[i].layer && overlap(g, F[i])))) continue;   // на нём чужой слой
    best = { M, h: { n: [s * h.n[0], s * h.n[1]], c: s * h.c } };                                // n смотрит на флап
  }
  return best;
}

// Расплющивание: флап из двух стенок раскрывают, его корешок (шов стенок) ложится на линию флапа h, стенки — по бокам от
// неё, как кармашек. Обе стенки складываются по биссектрисе угла θ между корешком и h, верхняя перекидывается через h.
// У вершины четыре складки с углами θ/2 между соседними: тангенсы половин углов сгиба связаны множителем cos(θ/2).
export function squashAt(st, p) {
  for (const f0 of under(st, p)) {
    const fl = flapAt(st, f0);
    if (!fl) continue;
    const { M, h } = fl, F = st.facets, ix = [...M], S = seams(st);
    const ls = [...new Set(ix.map(i => F[i].layer))].sort((a, b) => a - b), lower = new Set(ls.slice(0, ls.length >> 1));
    const A = ix.filter(i => !lower.has(F[i].layer)), B = ix.filter(i => lower.has(F[i].layer));
    const onH = q => Math.abs(dot(q, h.n) - h.c) < 1e-6;
    const spine = S.filter(([i, j]) => (A.includes(i) && B.includes(j)) || (A.includes(j) && B.includes(i)))
      .map(([i, , a, b]) => onTable(st, i, a, b)).filter(e => !e.every(onH)).flat();
    const hinge = S.filter(([i, j]) => M.has(i) !== M.has(j)).flatMap(([i, , a, b]) => onTable(st, i, a, b));
    const O = spine.find(onH);
    if (!B.length || !O) continue;
    const E = spine.reduce((e, q) => (Math.hypot(...sub(q, O)) > Math.hypot(...sub(e, O)) ? q : e)), R = Math.hypot(...sub(E, O));
    const along = [-h.n[1], h.n[0]], side = hinge.reduce((s, q) => s + dot(sub(q, O), along), 0);
    if (R < 1e-3 || Math.abs(side) < 1e-6 || spine.some(q => Math.abs(cross2(sub(E, O), sub(q, O))) > 1e-6 * R)) continue;   // корешок — прямой отрезок от h
    const dh = side > 0 ? along : [-along[0], -along[1]], to = [O[0] + dh[0] * R, O[1] + dh[1] * R];
    const r = Math.cos(Math.acos(Math.max(-1, Math.min(1, dot(sub(E, O), dh) / R))) / 2), hp = [O[0] + h.n[0] * 0.3, O[1] + h.n[1] * 0.3];
    const inA = i => inAny(A.map(k => F[k]), i.s), inB = i => inAny(B.map(k => F[k]), i.s);
    const s = { from: E, to, parts: [
      { from: E, to, sel: inA, mountain: true, rate: r },
      { from: E, to, sel: inB, rate: r },
      { from: hp, to: mirrorAt(hp, h), sel: inA },
    ] };
    const next = step(st, s);
    if (next) return { ...s, next };
  }
  return null;
}

// Край лица на столе: рёбра его граней без общих кусков внутри лица.
function rim(st, face) {
  const F = st.facets, inner = seams(st).filter(([i, j]) => face.has(i) && face.has(j)).map(([i, , a, b]) => onTable(st, i, a, b)), out = [];
  for (const i of face) {
    const v = F[i].poly.map(q => ap(F[i].m, q));
    v.forEach((a, k) => {
      const b = v[(k + 1) % v.length], d = sub(b, a), L2 = dot(d, d), at = t => [a[0] + d[0] * t, a[1] + d[1] * t];
      const cut = inner.filter(e => e.every(q => Math.abs(cross2(d, sub(q, a))) < 1e-6 * Math.sqrt(L2)))
        .map(e => e.map(q => dot(sub(q, a), d) / L2).sort((x, y) => x - y)).map(([x, y]) => [Math.max(0, x), Math.min(1, y)])
        .filter(([x, y]) => y > x + 1e-9).sort((x, y) => x[0] - y[0]);
      let t = 0;
      for (const [t0, t1] of cut) { if (t0 > t + 1e-6) out.push([at(t), at(t0)]); t = Math.max(t, t1); }
      if (t < 1 - 1e-6) out.push([at(t), b]);
    });
  }
  return out;
}

// Лепесток: угол верхнего слоя (лица) поднимают по линии H, бока лица вместе со слоем под ними ложатся к середине.
// Линии боков — биссектрисы между краями угла и его осью, H проходит там, где они выходят на край лица. Части — как в
// рецепте журавлика: бока к середине, середина вверх, бока поверх неё. Бок гнётся в sin β от подъёма (β — угол к оси).
export function petalAt(st, p0) {
  for (const f0 of under(st, p0)) {
    const F = st.facets, S = seams(st), face = new Set([F.indexOf(f0)]);
    for (let grow = true; grow;) {   // лицо — грани, пришитые к f0 плоско, без складки
      grow = false;
      for (const [i, j] of S) if (face.has(i) !== face.has(j) && det(F[i].m) * det(F[j].m) > 0) { face.add(i); face.add(j); grow = true; }
    }
    const Fs = [...face].map(i => F[i]), edges = rim(st, face);
    const p = edges.flat().reduce((m, q) => (Math.hypot(...sub(q, p0)) < Math.hypot(...sub(m, p0)) ? q : m)), near = q => Math.hypot(...sub(q, p)) < 1e-6;
    const us = edges.filter(e => near(e[0]) !== near(e[1])).map(e => unit(sub(near(e[0]) ? e[1] : e[0], p)));
    if (Math.hypot(...sub(p, p0)) > 0.2 || us.length !== 2 || Math.abs(cross2(us[0], us[1])) < 1e-6) continue;   // у руки нет угла лица
    const w = unit([us[0][0] + us[1][0], us[0][1] + us[1][1]]);
    us.sort((a, b) => cross2(w, b) - cross2(w, a));                                                  // левый бок первым, как в рецепте
    if (!Fs.some(f => covers(f, [p[0] + w[0] * 1e-3, p[1] + w[1] * 1e-3]))) continue;                          // угол вогнутый
    const exit = k => {   // где линия бока выходит на край лица
      let best = Infinity;
      for (const [a, b] of edges) {
        const d = sub(b, a), den = cross2(k, d);
        if (Math.abs(den) < 1e-12 || near(a) || near(b)) continue;
        const s = cross2(sub(a, p), d) / den, t = cross2(sub(a, p), k) / den;
        if (s > 1e-6 && t > -1e-9 && t < 1 + 1e-9) best = Math.min(best, s);
      }
      return best < Infinity ? [p[0] + k[0] * best, p[1] + k[1] * best] : null;
    };
    const ks = us.map(u => unit([u[0] + w[0], u[1] + w[1]])), ends = ks.map(exit);
    if (!ends[0] || !ends[1] || Math.hypot(...sub(ends[0], ends[1])) < 1e-3) continue;
    let H = lineOf(ends[0], ends[1]);
    if (dot(p, H.n) < H.c) H = { n: [-H.n[0], -H.n[1]], c: -H.c };
    const q = mirrorAt(p, H), K = st.folds.length;
    // бок — всё, что едет со слоем лица за линию бока (как сгиб «1 слой сверху»): само лицо и слой под ним
    const sides = ks.map((k, i) => {
      const e = ends[i], u = us[i], l = 0.15 * Math.hypot(...sub(e, p)), X = [p[0] + (u[0] + k[0]) * l, p[1] + (u[1] + k[1]) * l];
      const X2 = mirrorAt(X, lineOf(p, e)), r = fold(st, X, X2, { layers: 1 });
      return r && { X, X2, fs: r.facets.filter(f => f.hinges.includes(K)), rate: Math.sin(Math.acos(Math.min(1, dot(k, w)))) };
    });
    if (!sides[0] || !sides[1]) continue;
    const inF = i => inAny(Fs, i.s), inS = i => sides.some(sd => inAny(sd.fs, i.s));
    const s = { from: p, to: q, parts: [
      ...sides.flatMap(sd => [
        { from: sd.X, to: sd.X2, sel: i => inAny(sd.fs, i.s) && inF(i), rate: -sd.rate },
        { from: sd.X, to: sd.X2, sel: i => inAny(sd.fs, i.s) && !inF(i), rate: sd.rate },
      ]),
      { from: p, to: q, sel: i => inF(i) && !inS(i) },
      { from: p, to: q, sel: i => inF(i) && inS(i) },
    ] };
    const next = step(st, s);
    if (next) return { ...s, next };
  }
  return null;
}

// ---------- проверка физики: бумага не рвётся и не проходит сквозь себя ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];

// Общие куски рёбер соседних граней в координатах листа: [i, j, a, b].
const scache = new WeakMap();
export function seams(st) {
  if (scache.has(st)) return scache.get(st);
  const out = [], F = st.facets;
  scache.set(st, out);
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
    const P = F[i].poly, Q = F[j].poly;
    for (let a = 0; a < P.length; a++) {
      const p0 = P[a], p1 = P[(a + 1) % P.length], d = sub(p1, p0), L = Math.hypot(...d);
      for (let b = 0; b < Q.length; b++) {
        const q0 = Q[b], q1 = Q[(b + 1) % Q.length];
        if (Math.abs(cross2(d, sub(q0, p0))) / L > 1e-6 || Math.abs(cross2(d, sub(q1, p0))) / L > 1e-6) continue;
        const t0 = dot(sub(q0, p0), d) / L / L, t1 = dot(sub(q1, p0), d) / L / L;
        const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
        if ((hi - lo) * L > 1e-5) out.push([i, j, [p0[0] + d[0] * lo, p0[1] + d[1] * lo], [p0[0] + d[0] * hi, p0[1] + d[1] * hi]]);
      }
    }
  }
  return out;
}

// Часть отрезка ab (на столе) строго внутри выпуклого многоугольника v: длина.
function insideLen(a, b, v) {
  let lo = 0, hi = 1;
  const dir = Math.sign(area(v)), d = sub(b, a);
  for (let i = 0; i < v.length; i++) {
    const p = v[i], q = v[(i + 1) % v.length], e = sub(q, p);
    const fa = dir * cross2(e, sub(a, p)), fd = dir * cross2(e, d);
    if (Math.abs(fd) < 1e-12) { if (fa < 1e-7) return 0; continue; }
    const t = -fa / fd;
    if (fd > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
  }
  return Math.max(0, hi - lo) * Math.hypot(...d);
}

// Нарушения по теории плоского складывания (сравниваются только перекрывающиеся грани):
//   tear — соседние по листу грани разошлись на столе;
//   pierce — слой, проходящий через линию сгиба, оказался между двумя гранями этого сгиба (taco-tortilla);
//   cross — два сгиба на одной линии в одну сторону переплелись слоями (taco-taco);
//   twist — два плоских перехода через одну линию поменяли порядок (tortilla-tortilla).
export function check(st) {
  if (st.thick) return [{ k: 'thick', n: st.thick }];
  const F = st.facets, bad = [], creases = [], flats = [];
  const tv = F.map(f => f.poly.map(p => ap(f.m, p)));
  const ov = new Map(), over = (i, j) => {
    const key = i < j ? i * 1e4 + j : j * 1e4 + i;
    if (!ov.has(key)) ov.set(key, overlap(F[i], F[j]));
    return ov.get(key);
  };
  const between = (h, f, g) => (F[f].layer - F[h].layer) * (F[g].layer - F[h].layer) < 0;
  for (const [i, j, a, b] of seams(st)) {
    const f = F[i], g = F[j];
    const fa = ap(f.m, a), fb = ap(f.m, b), ga = ap(g.m, a), gb = ap(g.m, b);
    if (Math.hypot(...sub(fa, ga)) > 1e-6 || Math.hypot(...sub(fb, gb)) > 1e-6) { bad.push({ k: 'tear', i, j }); continue; }
    const n = [-(fb[1] - fa[1]), fb[0] - fa[0]], side = k => Math.sign(dot(sub(centroid(tv[k]), fa), n));
    const df = f.m[0] * f.m[3] - f.m[1] * f.m[2], dg = g.m[0] * g.m[3] - g.m[1] * g.m[2];
    (df * dg > 0 ? flats : creases).push({ i, j, a: fa, b: fb, n, si: side(i), sj: side(j) });
  }
  const collinear = (c, d) => {
    const ln = Math.hypot(...c.n);
    return Math.abs(dot(sub(d.a, c.a), c.n)) / ln < 1e-6 && Math.abs(dot(sub(d.b, c.a), c.n)) / ln < 1e-6 && overlapSeg(c.a, c.b, d.a, d.b);
  };
  for (const c of creases) {
    for (let h = 0; h < F.length; h++) {
      if (h === c.i || h === c.j || !between(h, c.i, c.j) || !over(h, c.i) || !over(h, c.j)) continue;
      if (insideLen(c.a, c.b, tv[h]) > 1e-5) bad.push({ k: 'pierce', crease: [c.i, c.j], h });
    }
    for (const d of flats) {
      if (!collinear(c, d)) continue;
      const h = d.si === c.si ? d.i : d.j;              // половина плоского перехода на стороне сгиба
      if (between(h, c.i, c.j) && over(h, c.i) && over(h, c.j)) bad.push({ k: 'pierce', crease: [c.i, c.j], h });
    }
  }
  for (let x = 0; x < creases.length; x++) for (let y = x + 1; y < creases.length; y++) {
    const c = creases[x], d = creases[y];
    if (c.si !== d.si || !collinear(c, d) || !over(c.i, d.i)) continue;
    if (between(d.i, c.i, c.j) !== between(d.j, c.i, c.j)) bad.push({ k: 'cross', a: [c.i, c.j], b: [d.i, d.j] });
  }
  for (let x = 0; x < flats.length; x++) for (let y = x + 1; y < flats.length; y++) {
    const c = flats[x], d = flats[y];
    if (!collinear(c, d)) continue;
    const [a, b] = c.si === d.si ? [d.i, d.j] : [d.j, d.i];
    if (!over(c.i, a) || !over(c.j, b)) continue;
    if ((F[c.i].layer > F[a].layer) !== (F[c.j].layer > F[b].layer)) bad.push({ k: 'twist', a: [c.i, c.j], b: [d.i, d.j] });
  }
  return bad;
}
function overlapSeg(a, b, p, q) {
  const d = sub(b, a), L2 = dot(d, d), t0 = dot(sub(p, a), d) / L2, t1 = dot(sub(q, a), d) / L2;
  return Math.min(1, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1)) > 1e-5;
}
