// Плоское складывание листа. Лист — набор выпуклых граней; у грани есть многоугольник в координатах листа,
// аффинная карта m на стол (повороты и отражения), слой в стопке и список сгибов, которые её переносили.
// Сгиб «точку from положить на точку to»: линия — серединный перпендикуляр, переезжает сторона с from.

export const THICK = 0.0012;  // толщина бумаги: на столько слой лежит над слоем под ним
const E = 1e-7;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const ap = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[4], m[2] * p[0] + m[3] * p[1] + m[5]];

// Квадрат со стороной √2 ромбом: низ (0,-1), право (1,0), верх (0,1), лево (-1,0).
// Лист: выпуклые куски (у невыпуклого листа их несколько, швы между ними — не складки). По умолчанию — квадрат ромбом.
export const DIAMOND = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function sheet(pieces = [DIAMOND]) {
  return { facets: pieces.map(poly => ({ poly, m: [1, 0, 0, 1, 0, 0], layer: 0, hinges: [] })), folds: [] };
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
export const overlap = (a, b) => !!inter(a, b);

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
//   at — где лежит палец, если в from сходятся клапаны одного уровня (кончики рогов кабуто): берётся клапан под at.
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
    const under = moving.filter(f => covers(f, o.at ?? from)).sort((a, b) => up * (b.layer - a.layer)), groups = [];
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
    if (!o.sel && angle === Math.PI) settle(out, whole, o.mountain ? -1 : 1);
  }
  const facets = rerank(whole.concat(out));
  rib?.pages?.forEach((s, i) => { facets[i].page = { k, s, nest: rib.nested?.get(i) }; });
  return { facets, folds, ...(thick && { thick }), ...(extra && { extra }) };
}
// Клапан отогнули обратно — складка снова плоская, и бумага за ней — тот же слой, что и до неё, а не новый поверх стопки.
// Без этого «согнул, разогнул, вывернул по той же складке» (так начинаются почти все цветы) — «слои пересекутся». Слой
// берётся у соседа через разогнутую складку; если так лёг бы не туда (под чужой слой, не в том порядке), всё остаётся сверху
function settle(out, still, up) {
  const all = [...out, ...still], S = seams({ facets: all }), L = new Map(still.map(f => [f, f.layer])), flat = (f, g) => det(f.m) * det(g.m) > 0;
  for (let grow = true; grow;) {
    grow = false;
    for (const [i, j] of S) for (const [f, g] of [[all[i], all[j]], [all[j], all[i]]]) if (!L.has(f) && L.has(g) && flat(f, g)) { L.set(f, L.get(g)); grow = true; }
  }
  if (out.some(f => !L.has(f))) return;
  if (out.some(f => still.some(g => overlap(f, g) && up * (L.get(f) - g.layer) <= 0) || out.some(g => g !== f && overlap(f, g) && Math.sign(L.get(f) - L.get(g)) !== Math.sign(f.layer - g.layer)))) return;
  for (const f of out) f.layer = L.get(f);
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
  if (!page) page = pocket();
  if (page) rib.pages = new Map([...page].map(([i, s]) => [i - T, s]));
  return rib;
  // Второй выворот у базы: между страницами книги лежит уже вывернутый клапан, и он обязан раскрыться вместе с ними. Цепочка
  // страница — половинка — половинка — страница, все швы через точку p: половинка поворачивается вокруг своего шва так, что ребро
  // между половинками остаётся в плоскости фигурки (nested). Точное решение — складка в вершине из жёстких граней
  function pocket() {
    if (folds?.some((fd, k) => fd.rib && moved.some(f => f.hinges.includes(k)))) return null;
    const hit = s => adj.filter(([i, j]) => tip(i) !== tip(j) && isBack(moved[Math.min(i, j)]) === s).map(([i, j]) => Math.max(i, j)), F = new Set(hit(false)), B = new Set(hit(true));
    if (F.size !== 1 || B.size !== 1 || body.length !== 4) return null;
    const [a] = F, [b] = B, seam = (i, j) => adj.filter(([x, y]) => (x === i && y === j) || (x === j && y === i)), rest = body.map((_, i) => i + T).filter(i => i !== a && i !== b);
    const n1 = rest.find(i => seam(a, i).length), n2 = rest.find(i => i !== n1);
    if (a === b || n1 === undefined || !seam(n1, n2).length || !seam(n2, b).length || seam(a, n2).length || seam(n1, b).length) return null;
    const ray = (i, j) => {   // шов целиком на луче из p: его направление
      const q = seam(i, j).flatMap(([x, , u, v]) => [ap(all.facets[x].m, u), ap(all.facets[x].m, v)]), e = q.reduce((m, z) => (Math.hypot(...sub(z, p)) > Math.hypot(...sub(m, p)) ? z : m)), L = Math.hypot(...sub(e, p)), d = sub(e, p).map(x => x / L);
      return q.every(z => Math.abs(cross2(d, sub(z, p))) < 1e-6 && dot(d, sub(z, p)) > -1e-6) ? d : null;
    };
    const c1 = ray(a, n1), c2 = ray(n2, b), q = ray(n1, n2);
    if (!c1 || !c2 || !q || Math.hypot(...sub(c1, c2)) > 1e-6 || Math.abs(cross2(c1, q)) < 1e-6) return null;
    rib.nested = new Map([[n1 - T, { c: c1, q }], [n2 - T, { c: c1, q }]]);
    return new Map([[a, 1], [n1, 1], [n2, -1], [b, -1]]);
  }
}

// Выворот на доле t: f — на сколько повернулось ребро, e — раскрытие половинок кончика, w — страниц.
// С книгой ход точный: сначала она раскрывается до плоского (e = w = 90°), потом ребро едет внутрь, а книга
// закрывается, tan(f/2) = tan(al)·cos(w). Доли пути поровну по углам, чтобы ход был ровным. Без книги — просто плавно.
const WAY = 60;
function swing(rib, t) {
  if (!rib.pages) return { f: 2 * rib.al * t, e: Math.PI * t, w: 0 };
  const f = w => 2 * Math.atan(Math.tan(rib.al) * Math.cos(w)), w = i => Math.PI / 2 * (1 - i / WAY);
  if (rib.nested) {   // ребро вложенного клапана у раскрытой книги бежит быстрее всего: доли пути — по самой быстрой из частей
    const [nest] = rib.nested.values(), tip = [rib.p[0] + nest.q[0], rib.p[1] + nest.q[1], 0], N = 4 * WAY, at = i => { const o = Math.sin(Math.PI * i / N), W = Math.PI / 2 * Math.min(1, o); return i <= N / 2 ? { f: 0, e: W, w: W } : { f: f(W), e: Math.PI - W, w: W }; };
    if (!rib.way) {
      const pt = i => aboutRib(unnest(tip, rib, nest, at(i).w), rib, at(i).w); let d = 0;
      rib.way = [0]; for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1), p = pt(i), q = pt(i + 1); d += Math.max(Math.hypot(b.f - a.f, b.w - a.w), Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); rib.way.push(d); }
    }
    const go = t * rib.way.at(-1), i = Math.max(0, Math.min(N - 1, rib.way.findLastIndex(d => d <= go)));
    return at(i + (go - rib.way[i]) / (rib.way[i + 1] - rib.way[i]));
  }
  rib.way ||= Array.from({ length: WAY }, (_, i) => Math.hypot(f(w(i + 1)) - f(w(i)), w(i + 1) - w(i))).reduce((a, d) => [...a, a.at(-1) + d], [Math.PI / 2]);
  const go = t * rib.way.at(-1);
  if (go < Math.PI / 2) return { f: 0, e: go, w: go };
  const i = Math.min(WAY - 1, rib.way.findLastIndex(d => d <= go)), W = w(i + (go - rib.way[i]) / (rib.way[i + 1] - rib.way[i]));
  return { f: f(W), e: Math.PI - W, w: W };
}
// Половинка вложенного клапана: страница повернётся вокруг ребра на w, а половинка — ещё и вокруг своего шва c, на столько, чтобы
// ребро q между половинками осталось в плоскости фигурки: A·cos δ + B·sin δ = −K, ветка — та, что из нуля
function unnest(x, { p, m }, { c, q }, w) {
  const u0 = [-c[1], c[0]], sg = Math.sign(dot(u0, q)), u = [u0[0] * sg, u0[1] * sg], cb = dot(q, c), sb = dot(q, u);
  const A = sb * dot(u, m) * Math.sin(w), B = sb * Math.cos(w), K = cb * dot(c, m) * Math.sin(w), R = Math.hypot(A, B), d = Math.atan2(B, A) - Math.acos(Math.max(-1, Math.min(1, -K / R)));
  const v = sub(x, p), a = dot(v, c), b = dot(v, u), h = b * Math.cos(d) - x[2] * Math.sin(d);
  return [p[0] + c[0] * a + u[0] * h, p[1] + c[1] * a + u[1] * h, b * Math.sin(d) + x[2] * Math.cos(d)];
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
  if (s.op) return opening(st, s)?.next ?? null;   // «Раскрыть»: шаг считается по бумаге
  if (s.open) {   // поза: крылья расправляют, новых складок нет
    return s.puff ? puff({ facets: st.facets, folds: st.folds }, s.puff) : { facets: st.facets, folds: st.folds, soft: s.open.map((k, i) => [st.folds.length + k, Array.isArray(s.angle) ? s.angle[i] : s.angle]) };   // раскрывает мягкая бумага (soft.js): сгибы — до угла, один на все или свой каждому
  }
  const next = s.parts ? s.parts.reduce((a, p) => a && fold(a, p.from, p.to, p), st) : fold(st, s.from, s.to, s);
  if (next && s.parts) next.folds = next.folds.map((fd, k) => (k >= st.folds.length ? { ...fd, g: st.folds.length } : fd));   // один жест
  return next && !check(next).length ? next : null;   // физически невозможный сгиб не делается
}

// Поза рецепта на листе, сложенном не по порядку: «сгибы −2, −1» у такого листа — другие (нос раньше ушей — и
// последние два сгиба уже нос и ухо). Сгиб позы узнаётся по граням, которые он поворачивает: лист рецепта R перед
// позой и st лежат одинаково (st совпал с R при повороте g, paper.onPath). null — сгиб не нашёлся.
export function openAs(st, R, s, g = SYM[0]) {
  const at = (f, h, G) => f.poly.map(p => ap(G, ap(f.m, p)).map(r3).join()).sort().join(' ') + '|' + h.get(f);
  const hR = heights(R), hs = heights(st), mine = new Map(R.facets.map(f => [at(f, hR, SYM[0]), f]));
  const twin = new Map(st.facets.map(f => [f, mine.get(at(f, hs, g))]));
  const moved = (S, k) => S.facets.filter(f => f.hinges.includes(k));
  const ks = s.open.map(rel => {
    const want = new Set(moved(R, R.folds.length + rel));
    return st.folds.findIndex((fd, k) => { const m = moved(st, k); const n = m.filter(f => want.has(twin.get(f))).length;
      return !fd.flip && ((m.length === want.size && n === want.size) || (!n && m.length === st.facets.length - want.size)); });   // или вся остальная бумага: лист переворачивали, и тот же сгиб сделала другая половина
  });
  if (ks.includes(-1)) return null;
  return s.puff ? puff({ facets: st.facets, folds: st.folds }, turn(s, g).puff) : { facets: st.facets, folds: st.folds, soft: ks.map((k, i) => [k, Array.isArray(s.angle) ? s.angle[i] : s.angle]) };
}
// Та же поза жёсткими гранями: сгибы сразу под своими углами (оригами на титуле)
export const stiff = st => (st.soft ? { facets: st.facets, folds: st.folds.map((f, k) => { const s = st.soft.find(([j]) => j === k); return s ? { ...f, angle: s[1] } : f; }) } : st);

// Раскрыть карман (стакан, шапка): передние слои расходятся с задними. Бумага не тянется: у каждой стенки две складки
// от концов дна base к точкам mid на устье (и перегиб по ребру там, где бумага торчит за него); середина стенки наклоняется вокруг дна на angle, а бока, пришитые к другой
// стенке по рёбрам base–edge, поворачиваются так, что рёбра остаются в плоскости симметрии и сходятся. Точное решение —
// вершина из четырёх жёстких граней. Дно в точку (шапка): base и mid — по две одинаковые точки, складка одна.
// back — сколько нижних слоёв стопки — задняя стенка. Все точки — в раскладке на столе.
function puff(st, { base, mid, edge, back, angle }) {
  const k = st.folds.length, len = v => Math.hypot(...v), unit = v => v.map(x => x / len(v)), up = unit(sub(mid[0].map((x, i) => (x + mid[1][i]) / 2), base[0].map((x, i) => (x + base[1][i]) / 2)));
  const across = sub(edge[1], edge[0]), ux = unit(sub(across, up.map(x => x * dot(across, up)))), uy = up;   // оси: вдоль дна и к устью
  const flat = p => [dot(sub(p, base[0]), ux), dot(sub(p, base[0]), uy)];
  const wing = i => {   // бок i: складка c от дна и ребро s, углы — от оси дна
    const o = flat(base[i]), c = unit(sub(flat(mid[i]), o)), s = unit(sub(flat(edge[i]), o));
    return { o, c, s, cosB: dot(c, s) };
  };
  const W = [wing(0), wing(1)], line2 = i => p => { const q = sub(flat(p), W[i].o); return (i ? -1 : 1) * cross2(W[i].c, q); };   // > 0 — за складкой, в боку
  const past = i => p => { const q = sub(flat(p), W[i].o); return (i ? -1 : 1) * cross2(W[i].s, q); };   // > 0 — за ребром: уголок полей шапки, торчит наружу
  const p = { o: base[0], ux, uy, W }, folds = [...st.folds], facets = [];
  for (const wall of [1, -1]) for (const zone of [-2, -1, 0, 1, 2]) folds.push({ n: [1, 0], c: 0, g: k, mountain: false, angle, puff: p, wall, zone });
  for (const f of st.facets) {
    const h = f.layer < back ? 5 : 0, put = (poly, zone) => poly && facets.push({ ...f, poly, hinges: [...f.hinges, k + h + zone + 2] });
    const side = (poly, i) => { const [out, inn] = poly ? clip(poly, poly.map(q => past(i)(ap(f.m, q)))) : []; put(out, i ? 2 : -2); put(inn, i ? 1 : -1); };
    const [l, rest] = clip(f.poly, f.poly.map(q => line2(0)(ap(f.m, q)))), [r, m] = rest ? clip(rest, rest.map(q => line2(1)(ap(f.m, q)))) : [];
    side(l, 0); side(r, 1); put(m, 0);
  }
  return { facets, folds };
}
const puffMax = w => Math.acos(Math.min(1, Math.sqrt(Math.max(0, w.cosB ** 2 - w.c[0] ** 2)) / Math.abs(w.c[1])));   // дальше рёбра уже сошлись
function puffed(x, { puff: { o, ux, uy, W }, wall, zone }, angle) {
  const a = wall * Math.min(angle, 0.98 * Math.min(...W.map(puffMax))), v = sub(x, o), q = [dot(v, ux), dot(v, uy), x[2]];
  const C = Math.cos(a), S = Math.sin(a), out = r => [o[0] + ux[0] * r[0] + uy[0] * r[1], o[1] + ux[1] * r[0] + uy[1] * r[1], r[2]];
  // оси ux, uy — правая тройка с z или левая: у левой нормаль смотрит в другую сторону, знаки z те же
  if (!zone) return out([q[0], q[1] * C - q[2] * S, q[1] * S + q[2] * C]);
  const w = W[zone < 0 ? 0 : 1], c1 = [w.c[0], w.c[1] * C, w.c[1] * S], dl = Math.atan2(c1[1], c1[0]), th = dl - Math.sign(zone) * Math.acos(Math.min(1, w.cosB / Math.hypot(c1[0], c1[1])));
  const s1 = [Math.cos(th), Math.sin(th), 0], v2 = [q[0] - w.o[0], q[1] - w.o[1]];
  if (Math.abs(zone) === 2) {   // за ребром бумага перегнута по нему и лежит в плоскости симметрии, прижата к такой же с другой стороны
    const u = dot(v2, w.s), t = cross2(w.s, v2);
    return out([w.o[0] + s1[0] * u - s1[1] * t, w.o[1] + s1[1] * u + s1[0] * t, q[2]]);
  }
  const n = unit3(zone < 0 ? cross3(c1, s1) : cross3(s1, c1)), e1 = cross3(n, c1);
  const u = dot(v2, w.c), t = cross2(w.c, v2);   // вдоль складки и поперёк неё
  return out([0, 1, 2].map(i => (w.o[i] ?? 0) + c1[i] * u + e1[i] * t + n[i] * q[2]));
}

// Поворот точки вокруг линии сгиба (лежит в плоскости стола) на угол сгиба. Выворот идёт иначе: ребро кончика
// поворачивается в плоскости фигурки, а половинки раскрываются вокруг ребра, как лодочка, и смыкаются с другой стороны.
const trig = { a: NaN, c: 0, s: 0 }, SIN_PI = Math.sin(Math.PI);   // за кадр один и тот же угол идёт в сотни поворотов
function hinge(x, fd, angle) {
  const s = fd.mountain ? -1 : 1, d = [s * fd.n[1], -s * fd.n[0]];
  if (fd.puff) return puffed(x, fd, angle);
  if (fd.rib) { const { f, e } = swing(fd.rib, angle / Math.PI); return aboutRib(x, fd.rib, s * e, f); }
  const v = [x[0] - fd.n[0] * fd.c, x[1] - fd.n[1] * fd.c, x[2]];
  if (angle !== trig.a) { trig.a = angle; trig.c = Math.cos(angle); trig.s = Math.sin(angle); }
  const cos = angle === Math.PI ? -1 : trig.c, sin = angle === Math.PI ? SIN_PI : trig.s, dv = (d[0] * v[0] + d[1] * v[1]) * (1 - cos);
  return [
    fd.n[0] * fd.c + v[0] * cos + d[1] * v[2] * sin + d[0] * dv,
    fd.n[1] * fd.c + v[1] * cos - d[0] * v[2] * sin + d[1] * dv,
    v[2] * cos + (d[0] * v[1] - d[1] * v[0]) * sin,
  ];
}

// Высота грани в стопке: на слой выше самой высокой грани, которую она накрывает. Грань — жёсткая плоскость,
// поэтому высота одна на всю грань, и слои не протыкают друг друга нигде. Зависит только от граней: поза с другими
// углами сгибов (фигурку расправляют) берёт готовое.
const hcache = new WeakMap();
// Веер стопки: спрятанные слои чуть выглядывают из-под верхних, чтобы было видно, что их несколько. Верхние стоят на месте,
// угол на виду — тоже (за него берутся), а на сгибе слои сходятся: точка листа едет не дальше верхней из своих граней.
// → { dir — куда, gap(p) — на сколько слоёв (0…2) сдвинута точка листа p }. Только картинка: сама раскладка не меняется
const fcache = new WeakMap();
export function fan(st) {
  if (fcache.has(st.facets)) return fcache.get(st.facets);
  const F = [...st.facets].sort((a, b) => b.layer - a.layer), Q = F.map(f => f.poly.map(p => ap(f.m, p))), deep = F.map(() => 0), seen = new Map();
  const above = (i, q) => { for (let j = 0; j < i; j++) if (F[j].layer > F[i].layer && covers(F[j], q)) return true; return false; };
  F.forEach((f, i) => { for (let j = 0; j < i; j++) if (deep[j] + 1 > deep[i] && overlap(f, F[j])) deep[i] = deep[j] + 1; });
  F.forEach((f, i) => { if (deep[i] && !above(i, [0, 1].map(k => Q[i].reduce((n, p) => n + p[k], 0) / Q[i].length))) deep[i] = 0; });   // виден хотя бы серединой — стоит
  const gap = p => {
    const key = Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5); if (seen.has(key)) return seen.get(key);
    let g = Infinity; F.forEach((f, i) => { if (g && inPoly(f.poly, p)) g = Math.min(g, above(i, ap(f.m, p)) ? Math.min(2, deep[i]) : 0); });
    g = Number.isFinite(g) ? g : 0; seen.set(key, g); return g;
  };
  let best = { n: -1, dir: [0, -1] };   // куда сдвигать — туда, где выглянет больше углов; при равенстве — вниз
  if (deep.some(Boolean)) for (const a of [-0.35, 0.35, 0, 0.5, -0.5, 1, -0.7, 0.7].map(x => (x - 0.5) * Math.PI)) {
    const dir = [Math.cos(a), Math.sin(a)]; let n = 0;
    F.forEach((f, i) => { if (deep[i]) Q[i].forEach((p, k) => { const g = gap(f.poly[k]) * 0.03; if (g && !above(i, [p[0] + dir[0] * g, p[1] + dir[1] * g])) n++; }); });
    if (n > best.n + 1) best = { n, dir };
  }
  const out = { dir: best.dir, gap }; fcache.set(st.facets, out); return out;
}
export function heights(st) {
  if (hcache.has(st.facets)) return hcache.get(st.facets);
  const F = st.facets, order = F.map((_, i) => i).sort((a, b) => F[a].layer - F[b].layer), h = new Map();
  for (let x = 0; x < order.length; x++) {
    const f = F[order[x]];
    let top = 0;
    for (let y = 0; y < x; y++) { const g = F[order[y]], hg = h.get(g) + 1; if (hg > top && overlap(f, g)) top = hg; }
    h.set(f, top);
  }
  hcache.set(st.facets, h);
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
// То же у раскрытой фигурки: сетка m, вершины в x. Порядок нужен только слоям, которые и сейчас лежат друг на друге; отогнутое
// крыло шее уже не слой, глубина у них своя. С общим порядком всей стопки крыло рисовалось поверх шеи и хвоста.
export function standing(st, m, x) {
  const F = st.facets, N = F.map(() => [0, 0, 0]), C = F.map(() => [0, 0, 0, 0]);
  for (const [a, b, c, f] of m.tris) {
    const [p, q, r] = [a, b, c].map(v => [x[v * 3], x[v * 3 + 1], x[v * 3 + 2]]), n = cross3(sub3(q, p), sub3(r, p)), w = Math.hypot(...n);
    for (let k = 0; k < 3; k++) { N[f][k] += n[k]; C[f][k] += w * (p[k] + q[k] + r[k]) / 3; } C[f][3] += w;
  }
  N.forEach((n, i) => { const l = Math.hypot(...n) || 1, w = C[i][3] || 1; for (let k = 0; k < 3; k++) { n[k] /= l; C[i][k] /= w; } });
  const lie = (i, j) => Math.abs(dot3(N[i], N[j])) > 0.95 && Math.abs(dot3(N[i], sub3(C[i], C[j]))) < 0.05 && overlap(F[i], F[j]);
  const order = F.map((_, i) => i).sort((a, b) => F[a].layer - F[b].layer), under = F.map(() => 0), over = F.map(() => 0);   // сколько слоёв под гранью и над ней
  const pairs = order.flatMap((i, k) => order.slice(0, k).filter(j => lie(i, j)).map(j => [i, j]));
  for (const [i, j] of pairs) under[i] = Math.max(under[i], under[j] + 1);
  for (const [i, j] of pairs.sort((a, b) => F[b[1]].layer - F[a[1]].layer)) over[j] = Math.max(over[j], over[i] + 1);
  return F.map((f, i) => { const q = [-over[i], -under[i]]; return f.m[0] * f.m[3] - f.m[1] * f.m[2] > 0 ? q : q.reverse(); });   // наружный слой — на своей глубине, внутренние — за ним
}

// 3D-точка грани. angles — углы сгибов (по умолчанию из самих сгибов); так рисуются анимация и поза.
// Точка приподнята по нормали грани на её высоту в стопке, слой над слоем — на толщину бумаги.
export function point3(st, f, p, angles) {
  let x = chain(st, f, [p[0], p[1], 0], angles), u = chain(st, f, [p[0], p[1], 1], angles);
  x = turnPage(st, f, x, angles); u = turnPage(st, f, u, angles);
  const off = (heights(st).get(f) ?? 0) * THICK * Math.sign(f.m[0] * f.m[3] - f.m[1] * f.m[2]);
  return [x[0] + (u[0] - x[0]) * off, x[1] + (u[1] - x[1]) * off, x[2] + (u[2] - x[2]) * off];
}

// Пробой в жёсткой позе: край одной грани проходит сквозь другую, то есть бумага прошла сама сквозь себя. Слои в позе
// разнесены на толщину бумаги, и у толстой петли грани расходятся на высоту стопки — пробой мельче её не считается.
// Соседи по листу (общая вершина) сходятся на петле, их не сравниваем. moving — номера граней, которые сдвинула рука;
// без него — все пары. Возвращает самый глубокий пробой { i, j, depth } или null.
export function clash(st, angles, moving) {
  const F = st.facets, P = F.map(f => f.poly.map(p => point3(st, f, p, angles))), tol = (stackHeight(st) + 1) * THICK;
  const box = P.map(q => [0, 1, 2].map(k => [Math.min(...q.map(p => p[k])) - tol, Math.max(...q.map(p => p[k])) + tol]));
  const near = (i, j) => box[i].every(([a, b], k) => a <= box[j][k][1] && box[j][k][0] <= b);
  const touch = (a, b) => a.poly.some(p => b.poly.some(q => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6));
  let worst = null;
  const cut = (i, j) => P[i].forEach((p, k) => P[j].slice(2).forEach((c, n) => {
    const x = pierce(p, P[i][(k + 1) % P[i].length], P[j][0], P[j][n + 1], c);
    if (!x) return;
    const depth = Math.min(x.a, x.b, ...P[j].map((a, m) => toSeg(x.p, a, P[j][(m + 1) % P[j].length])));
    if (depth > tol && depth > (worst?.depth ?? 0)) worst = { i, j, depth };
  }));
  for (const i of moving ?? F.keys()) for (let j = 0; j < F.length; j++) {
    if (i === j || (moving ? moving.has(j) && j < i : j < i) || !near(i, j) || touch(F[i], F[j])) continue;
    cut(i, j); cut(j, i);
  }
  return worst;
}
// Отрезок pq протыкает треугольник abc внутри: точка p и расстояния от неё до концов отрезка a, b; мимо — null
function pierce(p, q, a, b, c) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], o = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const h = x(d, e2), det = o(e1, h);
  if (Math.abs(det) < 1e-12) return null;
  const s = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], u = o(s, h) / det, w = x(s, e1), v = o(d, w) / det, t = o(e2, w) / det;
  if (!(u > 1e-6 && v > 1e-6 && u + v < 1 - 1e-6 && t > 1e-6 && t < 1 - 1e-6)) return null;
  const L = Math.hypot(...d);
  return { p: [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t], a: t * L, b: (1 - t) * L };
}
// расстояние от точки x до отрезка ab в 3D
function toSeg(x, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t = L2 ? Math.max(0, Math.min(1, ((x[0] - a[0]) * ab[0] + (x[1] - a[1]) * ab[1] + (x[2] - a[2]) * ab[2]) / L2)) : 0;
  return Math.hypot(x[0] - a[0] - ab[0] * t, x[1] - a[1] - ab[1] * t, x[2] - a[2] - ab[2] * t);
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
// Поза точки грани по её сгибам. Переворот поворачивает всю фигурку разом (x → −x, z → −z), поэтому его выносим за
// скобки: сгиб после нечётного числа переворотов считаем в неперевёрнутой раскладке (F∘сгиб∘F), а перевороты — в конце. Иначе
// клапан, сложенный до переворота, раскрывался бы в другую сторону — сквозь фигурку (поля шапки).
const F3 = x => [-x[0], x[1], -x[2]];
function chain(st, f, x, angles) {
  const a = k => (angles ? angles[k] : st.folds[k].angle), g = k => st.folds[k].g ?? k;
  const H = [], odd = [], flips = [];
  for (const k of f.hinges) { if (st.folds[k].flip) flips.push(k); else { H.push(k); odd.push(flips.length % 2); } }
  const turn = (x, i, ang) => (odd[i] ? F3(hinge(F3(x), st.folds[H[i]], ang)) : hinge(x, st.folds[H[i]], ang));
  const last = H.length && g(H.at(-1));
  if (H.every(k => g(k) === last || a(k) === Math.PI)) H.forEach((k, i) => { x = turn(x, i, a(k)); });
  else for (let i = H.length; i > 0;) {
    let j = i - 1;
    while (j > 0 && g(H[j - 1]) === g(H[i - 1])) j--;
    for (let r = 0; r < j; r++) x = turn(x, r, Math.PI);
    for (let r = j; r < i; r++) x = turn(x, r, a(H[r]));
    for (let r = j - 1; r >= 0; r--) x = turn(x, r, Math.PI);
    i = j;
  }
  for (const k of flips) x = hinge(x, st.folds[k], a(k));   // за сгибами переворотов нет — тот, что идёт сейчас, ещё не на π
  return x;
}
// страница книги раскрыта, только пока идёт её выворот; в готовом состоянии (angles нет) закрыта
function turnPage(st, f, x, angles) {
  if (!f.page || !angles) return x;
  const { rib } = st.folds[f.page.k], fl = rib.flex;
  const g = fl ? Math.min(1, Math.max(0, (dot(sub(x, rib.p), rib.r) - fl.s0) / (fl.s1 - fl.s0))) : 1;
  const w = f.page.s * g * swing(rib, angles[f.page.k] / Math.PI).w;
  return aboutRib(f.page.nest ? unnest(x, rib, f.page.nest, w) : x, rib, w);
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
const ocache = new WeakMap();   // пока тянут, та же пара спрашивается каждый кадр
export function ownersIn(st, fin) {
  if (!ocache.has(fin.facets)) ocache.set(fin.facets, new WeakMap());
  const c = ocache.get(fin.facets); if (!c.has(st.facets)) c.set(st.facets, fin.facets.map(f => { const m = centroid(f.poly); return st.facets.find(g => inPoly(g.poly, m)); }));
  return c.get(st.facets);
}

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

export function creaseAngles(st, fin, m = mesh(fin)) {
  const own = ownersIn(st, fin);
  const fronts = new Map(), front = f => { if (!fronts.has(f)) fronts.set(f, facing(f)); return fronts.get(f); };
  const facing = f => {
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
// Середина листа — там, где она сейчас на столе (на складке граней несколько, а точка одна): углы к центру, и так сколько
// угодно раз. Центр тяжести всех граней в развёртке от сгибов не меняется
export function centres(st) {
  let S = 0, X = 0, Y = 0;
  for (const { poly } of st.facets) { const g = area(poly) < 0 ? -1 : 1; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], w = g * (p[0] * q[1] - q[0] * p[1]); S += w; X += w * (p[0] + q[0]) / 3; Y += w * (p[1] + q[1]) / 3; }); }
  const c = [X / S, Y / S];
  return st.facets.filter(f => covers({ poly: f.poly, m: SYM[0] }, c)).map(f => ap(f.m, c));
}
// Середина сложенного: центр площади его выпуклой оболочки. centres — середина самого листа, у сложенного она на краю.
export function middle(st) {
  const P = hull(st.facets.flatMap(f => f.poly.map(p => ap(f.m, p)))); let S = 0, X = 0, Y = 0;
  P.forEach((p, i) => { const q = P[(i + 1) % P.length], w = p[0] * q[1] - q[0] * p[1]; S += w; X += w * (p[0] + q[0]) / 3; Y += w * (p[1] + q[1]) / 3; });
  return S ? [X / S, Y / S] : null;
}
function hull(points) {
  const pts = [...new Map(points.map(p => [p.map(v => Math.round(v * 1e3)).join(), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = l => { const h = []; for (const p of l) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) < 1e-6) h.pop(); h.push(p); } return h.slice(0, -1); };
  return [...half(pts), ...half([...pts].reverse())];
}
// Магниты сгиба: куда может лечь взятая точка from. Углы и середины рёбер; отражения from в прямых через два угла
// (сгиб по линии между точками, в том числе по старой складке); точки рёбер, куда from кладёт сгиб через угол
// (край к линии). Точки на самом from — не сгиб.
export function foldTargets(st, from) {
  const seen = new Map(), add = p => { if (Math.hypot(p[0] - from[0], p[1] - from[1]) > 0.02) seen.set(p.map(v => Math.round(v * 1e4)).join(), p); };
  const segs = st.facets.flatMap(f => { const q = f.poly.map(x => ap(f.m, x)); return q.map((a, i) => [a, q[(i + 1) % q.length]]); });
  const V = [...new Map(segs.map(([a]) => [a.map(v => Math.round(v * 1e4)).join(), a])).values()];
  for (const [a, b] of segs) { add(a); add([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); }
  for (const c of centres(st)) add(c);
  const mid = middle(st); if (mid) add(mid);
  // взяли за край силуэта, хоть в середине, хоть где: он ложится вдоль себя на каждую точку листа — на среднюю линию, на
  // дальний край, на старую складку (дверцы домика: край к середине сложенного листа, Андрей, 31.12)
  for (const [a, b] of V.length <= 40 ? rim(st.facets.map(f => f.poly.map(x => ap(f.m, x)))) : []) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(a[1] - b[1]) / L, (b[0] - a[0]) / L], k = (from[0] - a[0]) * n[0] + (from[1] - a[1]) * n[1];
    if (L < 0.05 || Math.abs(k) > 1e-4 || Math.hypot(from[0] - a[0], from[1] - a[1]) > L + 1e-4 || Math.hypot(from[0] - b[0], from[1] - b[1]) > L + 1e-4) continue;
    for (const [p, q] of segs) for (const v of [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]) { const h = (v[0] - from[0]) * n[0] + (v[1] - from[1]) * n[1]; add([from[0] + n[0] * h, from[1] + n[1] * h]); }
  }
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const a = V[i], d = [V[j][0] - a[0], V[j][1] - a[1]], L = Math.hypot(d[0], d[1]);
    if (L < 0.05) continue;
    const n = [-d[1] / L, d[0] / L], k = 2 * ((from[0] - a[0]) * n[0] + (from[1] - a[1]) * n[1]);
    add([from[0] - k * n[0], from[1] - k * n[1]]);
  }
  // край к средней линии: сгиб через угол силуэта кладёт взятую точку на ось. У сложной модели это всё, что остаётся от «края к линии»
  if (V.length > 40) for (const ax of new Set([axisOf(st), axisOf(st, [1, 0])])) if (ax) for (const P of hull(V)) {
    const w = [P[0] - ax.p[0], P[1] - ax.p[1]], t = w[0] * ax.d[0] + w[1] * ax.d[1], h2 = w[0] * w[0] + w[1] * w[1] - t * t, k2 = (from[0] - P[0]) ** 2 + (from[1] - P[1]) ** 2 - h2;
    if (k2 > -1e-9) for (const e of [-1, 1]) { const u = t + e * Math.sqrt(Math.max(0, k2)); add([ax.p[0] + ax.d[0] * u, ax.p[1] + ax.d[1] * u]); }
  }
  if (V.length <= 40) for (const [a, b] of segs) {   // ponytail: у сложной модели (журавлик) таких точек тысячи — там шаги ведёт рецепт
    const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1];
    for (const P of V) {
      const w = [a[0] - P[0], a[1] - P[1]], r2 = (from[0] - P[0]) ** 2 + (from[1] - P[1]) ** 2, B = w[0] * d[0] + w[1] * d[1], D0 = B * B - L2 * (w[0] * w[0] + w[1] * w[1] - r2), D = Math.abs(D0) < 1e-10 ? 0 : D0;   // касание: корень из шума (1e-16) — уже 1e-8, через сгиб 1e-4, и углы расползаются
      if (r2 > 1e-8 && D >= 0) for (const t of [(-B - Math.sqrt(D)) / L2, (-B + Math.sqrt(D)) / L2]) if (t > -1e-9 && t < 1 + 1e-9) add([a[0] + d[0] * t, a[1] + d[1] * t]);
    }
  }
  return [...seen.values()];
}

// Край объединения выпуклых многоугольников: рёбра, у которых бумага только с одной стороны.
export function rim(polys) {
  const inConvex = (q, p) => {
    let sg = 0;
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      if (Math.abs(c) < 1e-12) continue;
      if (sg && Math.sign(c) !== sg) return false;
      sg = Math.sign(c);
    }
    return true;
  };
  return polys.flatMap(q => q.map((a, i) => [a, q[(i + 1) % q.length]])).filter(([a, b]) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L * 1e-3, (b[0] - a[0]) / L * 1e-3];
    return polys.some(q => inConvex(q, [m[0] + n[0], m[1] + n[1]])) !== polys.some(q => inConvex(q, [m[0] - n[0], m[1] - n[1]]));
  });
}

export function keyPoints(st) {
  const seen = new Map();
  const add = p => { const key = p.map(v => Math.round(v * 1e3)).join(); if (!seen.has(key)) seen.set(key, p); };
  for (const f of st.facets) {
    const q = f.poly.map(p => ap(f.m, p));
    q.forEach((p, i) => { const b = q[(i + 1) % q.length]; add(p); add([(p[0] + b[0]) / 2, (p[1] + b[1]) / 2]); });
  }
  return [...seen.values()];
}

// Отпечаток сложенного листа: грани на столе, какой стороной вверх, на какой высоте стопки, и углы поднятых складок.
// Одинаково сложенная бумага даёт один отпечаток, каким бы жестом её ни сложили: так видно, на каком шаге рецепта лист.
// g — симметрия листа (SYM): отпечаток того же листа, повёрнутого или отражённого вокруг центра стола.
const kcache = new WeakMap();
export function shapeKey(st, g = SYM[0]) {
  if (!kcache.has(st)) kcache.set(st, new Map());
  const c = kcache.get(st);
  if (c.has(g)) return c.get(g);
  const h = heights(st), r = v => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3);
  const k = st.facets.map(f => `${f.poly.map(p => ap(g, ap(f.m, p)).map(r).join()).sort().join(' ')}|${Math.sign(f.m[0] * f.m[3] - f.m[1] * f.m[2])}|${h.get(f)}`).sort().join(';')
    + '|' + st.folds.filter(fd => fd.angle !== Math.PI).map(fd => fd.angle.toFixed(3)).join() + (st.soft ? '|' + st.soft.map(([, a]) => a.toFixed(3)).join() : '');   // раскрытая мягкой бумагой — другая, чем закрытая
  c.set(g, k);
  return k;
}

// Рецепт в любую сторону. Сложил «низ к верху» вместо «верх к низу» — это тот же рецепт в листе, повёрнутом на 180°:
// подсказка и жесты должны идти за ним дальше. SYM — повороты на 90° и отражения квадрата (матрицы как у граней).
// Годятся те, при которых чистый лист совпадает сам с собой (ромб — все 8, прямоугольник — 4).
export const SYM = [[1, 0, 0, 1, 0, 0], [0, -1, 1, 0, 0, 0], [-1, 0, 0, -1, 0, 0], [0, 1, -1, 0, 0, 0],
  [-1, 0, 0, 1, 0, 0], [1, 0, 0, -1, 0, 0], [0, 1, 1, 0, 0, 0], [0, -1, -1, 0, 0, 0]];
export const unturn = m => [m[0], m[2], m[1], m[3], -(m[0] * m[4] + m[2] * m[5]), -(m[1] * m[4] + m[3] * m[5])];   // обратная: у граней и SYM матрица ортогональна
const cat = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], ...ap(A, [B[4], B[5]])];
// Где лист на рецепте (path — состояния после каждого шага): { i — сделано шагов, g — поворот стола, gs — поворот листа }
// или null. Лист совпал с рецептом, если после поворота g на столе всё то же. Поворот самого листа gs бывает другим:
// переворот всегда идёт вокруг вертикали, и в листе, повёрнутом на 90°, после него стол и лист повёрнуты по-разному.
// gs берётся по паре граней, которые совпали: грань рецепта f, грань листа f2, f2.m = g⁻¹ ∘ f.m ∘ gs.
// При равенстве — без поворота, иначе первая подходящая симметрия.
const pcache = new WeakMap(), r3 = v => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3);
export function onPath(path, st, all = false) {   // all: true — все стороны с самым дальним шагом, 'any' — все совпадения
  if (!pcache.has(path)) pcache.set(path, { keys: path.map(x => shapeKey(x)), syms: SYM.filter(g => shapeKey(path[0], g) === shapeKey(path[0])) });
  const { keys, syms } = pcache.get(path), hits = syms.map(g => ({ i: keys.lastIndexOf(shapeKey(st, g)), g })).filter(x => x.i >= 0);
  if (!hits.length) return all ? [] : null;
  const top = Math.max(...hits.map(x => x.i)), hs = heights(st), key = (f, h, g) => f.poly.map(p => ap(g, ap(f.m, p)).map(r3).join()).sort().join(' ') + '|' + h.get(f);
  const withGs = best => {
    const R = path[best.i], hr = heights(R), twin = new Map(R.facets.map(f => [key(f, hr, SYM[0]), f]));
    for (const f2 of st.facets) {
      const f = twin.get(key(f2, hs, best.g)), m = f && cat(unturn(f.m), cat(best.g, f2.m));   // gs = f.m⁻¹ ∘ g ∘ f2.m
      const gs = m && syms.find(e => e.every((v, k) => Math.abs(v - m[k]) < 1e-6));
      if (gs) return { ...best, gs };
    }
    return { ...best, gs: best.g };
  };
  const best = hits.filter(x => all === 'any' || x.i === top);   // all — каждая сторона, в которую лист совпал с рецептом (у ромба их 8)
  return all ? best.map(withGs) : withGs(best[0]);
}
// Порядки рецепта: шаги, которые друг другу не мешают (уши и нос у пса), складываются в любом порядке. Узел — набор
// сделанных шагов (маска) и лист после них; годится, если остальные шаги в порядке рецепта приводят к тому же финалу.
// Переворот, поза и шаг с via — стены: всё, что до них, делается до них, всё, что после, — после.
// known — готовые узлы [набор, последний шаг] (graphs.js): искать их у журавлика — полсекунды, на телефоне несколько секунд
export function recipeGraph(steps, path, known = null, by = null) {   // by — сюда пишется, каким шагом найден узел (qa/graphs.mjs)
  if (known) {
    const nodes = new Map(path.map((st, i) => [2 ** i - 1, st]));
    for (const [m, k] of known) nodes.set(m, step(nodes.get(m - 2 ** k), steps[k]));
    return nodes;
  }
  const n = steps.length, full = 2 ** n - 1, nodes = new Map(), wall = s => s.flip || s.open || s.via;
  // поза в хвосте рецепта (расправить крылья): лист перед ней сверяется ещё и в 3D — поза на нём та же, что у рецепта
  // (paper.openAs: стакан, где задний клапан ушёл раньше переднего, — тот же плоский лист, но клапаны не отогнуть)
  const o = steps.findIndex(s => s.open), pose = o >= 0 && steps.slice(o).every(s => s.open) ? o : n, fin = shapeKey(path[pose]);
  const at3 = st => new Map(st.facets.map(f => [f.poly.map(p => p.map(r3).join()).sort().join(' '), f.poly.map(p => point3(st, f, p))]));
  const want = pose < n && at3(path[n]);
  const posedOk = flat => {
    const st = steps.slice(pose).reduce((a, s) => a && openAs(a, path[pose], s), flat), got = st && at3(st);
    return !!got && [...want].every(([k, a]) => got.get(k)?.every((p, i) => Math.hypot(...p.map((v, j) => v - a[i][j])) < 1e-3));
  };
  for (let i = 0; i <= n; i++) nodes.set(2 ** i - 1, path[i]);
  const bit = k => 2 ** k, has = (m, k) => Math.floor(m / bit(k)) % 2 === 1;
  const ok = (m, k) => {   // шаг k можно сделать после набора m: стены держат порядок
    for (let j = 0; j < n; j++) if (j !== k && (wall(steps[j]) || wall(steps[k])) && (j < k) !== has(m, j)) return false;
    return true;
  };
  const queue = [...nodes.keys()].filter(m => m !== full);
  while (queue.length) {
    const m = queue.shift(), st = nodes.get(m);
    for (let k = 0; k < n; k++) {
      if (has(m, k) || !ok(m, k) || nodes.has(m + bit(k)) && nodes.get(m + bit(k)) !== null) continue;
      let next = step(st, steps[k]), s = next;
      // шаг k обгоняет пропущенные j < k, только если с каждым из них он перестановочен: j, k и k, j дают один лист
      // (уши и нос — да; «задний клапан назад» на чистом листе — нет, хоть финал потом и сходится)
      if (!next || [...Array(k).keys()].some(j => {
        const a = !has(m, j) && step(st, steps[j]);
        if (!a) return false;   // j сейчас не сложить — порядок проверит хвост
        const ab = step(a, steps[k]), ba = step(next, steps[j]);
        return !ab || !ba || shapeKey(ab) !== shapeKey(ba);
      })) continue;
      for (let j = 0; j < pose && s; j++) if (j !== k && !has(m, j)) s = step(s, steps[j]);
      if (!s || shapeKey(s) !== fin || (pose < n && k < pose && !posedOk(s))) continue;
      nodes.set(m + bit(k), next); by?.set(m + bit(k), k); queue.push(m + bit(k));
    }
  }
  return nodes;
}

// Шаг рецепта для листа, который совпал с рецептом при поворотах g и gs: рука идёт через g⁻¹, а куски листа (sel)
// узнаются в координатах рецепта. Переворот и позы координат не имеют. Один и тот же объект на шаг и поворот — по нему
// сравнивается, та ли подсказка ещё на экране.
const tcache = new WeakMap();
export function turn(s, g, gs = g) {
  if (!s || (g === SYM[0] && gs === SYM[0]) || s.flip || (s.open && !s.puff)) return s;
  if (!tcache.has(s)) tcache.set(s, new Map());
  const c = tcache.get(s), k = SYM.indexOf(g) * 8 + SYM.indexOf(gs);
  if (!c.has(k)) {
    const to = unturn(g), part = o => ({ ...o, from: o.from && ap(to, o.from), to: o.to && ap(to, o.to), at: o.at && ap(to, o.at), sel: o.sel && (i => o.sel({ ...i, s: ap(gs, i.s), t: ap(g, i.t) })) });
    const puff = s.puff && { ...s.puff, ...Object.fromEntries(['base', 'mid', 'edge'].map(n => [n, s.puff[n].map(p => ap(to, p))])) };
    c.set(k, s.puff ? { ...s, puff } : { ...part(s), parts: s.parts?.map(part) });
  }
  return c.get(k);
}

// Насколько совпали силуэты двух листов на столе (доля общей площади от объединения, 1 — точь-в-точь). Как дырка у
// Андрея, только место и поворот не важны: силуэт a поворачивается через 45° и отражается, центры рамок совмещаются.
export function shapeMatch(a, b, h = 0.02) {
  const polys = st => st.facets.map(f => f.poly.map(p => ap(f.m, p)));
  const box = P => { const q = P.flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const A0 = polys(a), B = polys(b), ba = box(A0), bb = box(B);
  const N = Math.ceil(Math.max(bb[2] - bb[0], bb[3] - bb[1], Math.hypot(ba[2] - ba[0], ba[3] - ba[1])) / h) + 4;
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, mb = raster(B, h, cx, cy, N);
  let best = 0;
  for (let k = 0; k < 8; k++) for (const s of [1, -1]) {
    const c = Math.cos(k * Math.PI / 4), sn = Math.sin(k * Math.PI / 4);
    const A = A0.map(P => P.map(([x, y]) => [c * s * x - sn * y, sn * s * x + c * y])), q = box(A);
    const ma = raster(A, h, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2, N);
    let i = 0, u = 0;
    for (let j = 0; j < ma.length; j++) { i += ma[j] & mb[j]; u += ma[j] | mb[j]; }
    best = Math.max(best, i / u);
  }
  return best;
}
// Как лист P лежит в дырке H (оба — выпуклые многоугольники на столе): fill — доля дырки под бумагой, over — бумага
// вне дырки, в долях площади дырки. Сетка сдвинута с круглых чисел: край фигуры ровно по центру клетки делил бы её как попало.
export function coverage(P, H, h = 0.02) {
  const q = [...P, ...H].flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
  const N = Math.ceil(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / h) + 4;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2 + h * 0.37, cy = (Math.max(...ys) + Math.min(...ys)) / 2 + h * 0.21;
  const mp = raster(P, h, cx, cy, N), mh = raster(H, h, cx, cy, N);
  let i = 0, a = 0, k = 0;
  for (let j = 0; j < mp.length; j++) { i += mp[j] & mh[j]; a += mp[j]; k += mh[j]; }
  return { fill: i / k, over: (a - i) / k, inter: i };
}
// На сколько контур листа P отходит от контура дырки H, в единицах стола: самая дальняя от другой фигуры точка — и бумага
// мимо дырки, и дырка без бумаги. Процент площади обманывает: журавлик без одного сгиба — 98,9 %, а сложенный верно, но
// к соседнему магниту, вылезает на 2 %. Отход их различает: у верного он в несколько пикселей, у недоделанного — больше.
export function deviation(P, H, h = 0.01) {
  const q = [...P, ...H].flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
  const N = Math.ceil(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / h) + 6;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2 + h * 0.37, cy = (Math.max(...ys) + Math.min(...ys)) / 2 + h * 0.21;
  const a = raster(P, h, cx, cy, N), b = raster(H, h, cx, cy, N), da = away(a, N), db = away(b, N);
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d = Math.max(d, a[i] ? db[i] : da[i]);
  return d * h;
}
function away(m, N) {   // расстояние от клетки до ближайшей занятой, в клетках: два прохода (chamfer)
  const D = Float32Array.from(m, v => (v ? 0 : 1e6)), S = Math.SQRT2;
  const pass = (y0, y1, dy, x0, x1, dx) => {
    for (let y = y0; y !== y1; y += dy) for (let x = x0; x !== x1; x += dx) {
      const i = y * N + x, up = y !== y0;
      let d = D[i];
      if (x !== x0) d = Math.min(d, D[i - dx] + 1);
      if (up) { d = Math.min(d, D[i - dy * N] + 1); if (x !== x0) d = Math.min(d, D[i - dy * N - dx] + S); if (x + dx !== x1) d = Math.min(d, D[i - dy * N + dx] + S); }
      D[i] = d;
    }
  };
  pass(0, N, 1, 0, N, 1); pass(N - 1, -1, -1, N - 1, -1, -1);
  return D;
}
// Легло ли в дырку. Точно — почти вся дырка закрыта и почти ничего не вылезает; с допуском — контур нигде не отходит дальше
// SLACK (5–6 пикселей на телефоне; ближайшая недоделанная фигурка, лебедь без одного сгиба, — 0,049, см. game.test.js).
export const SLACK = 0.04;
export const fitted = (P, H, f = coverage(P, H, 0.01)) => (f.fill >= 0.98 && f.over <= 0.01) || (f.fill >= 0.93 && f.over <= 0.08 && deviation(P, H) <= SLACK);
// Магнит поделки к дырке: точки ps и qs, радиус e → сдвиг или null. Берётся сдвиг, при котором совпадёт больше всего пар
// точек, а из равных — ближний. Просто ближайшая пара тянула готовую фигурку мимо: угол — к чужой середине края рядом.
export function pull(ps, qs, e) {
  const C = 0.004, cells = new Map(), one = l => [...new Map(l.map(p => [p.map(v => Math.round(v * 1e3)).join(), p])).values()];
  ps = one(ps); qs = one(qs);
  for (const p of ps) for (const q of qs) {
    const s = [q[0] - p[0], q[1] - p[1]], d = Math.hypot(s[0], s[1]);
    if (d < e) { const k = Math.round(s[0] / C) + ',' + Math.round(s[1] / C); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s); }
  }
  let best = null, n = 0, near = Infinity;
  for (const [k, own] of cells) {
    const [x, y] = k.split(',').map(Number), l = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) l.push(...(cells.get(`${x + i},${y + j}`) ?? []));
    const d = Math.min(...own.map(s => Math.hypot(s[0], s[1])));
    if (l.length > n || (l.length === n && d < near)) { n = l.length; near = d; best = own; }
  }
  if (!best) return null;
  // точное место — середина самой плотной кучки, а не угол клетки
  return best.reduce((a, s) => (Math.hypot(s[0], s[1]) < Math.hypot(a[0], a[1]) ? s : a));
}
// Какие клетки сетки N×N с шагом h и центром (cx, cy) накрыты многоугольниками. Грани выпуклые: в строке одна полоса.
function raster(P, h, cx, cy, N) {
  const m = new Uint8Array(N * N), col = x => (x - cx) / h + N / 2 - 0.5;
  for (const poly of P) {
    let y0 = Infinity, y1 = -Infinity; for (const p of poly) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const row = y => (y - cy) / h + N / 2 - 0.5, r1 = Math.min(N - 1, Math.ceil(row(y1)) + 1);   // строки мимо многоугольника не смотрим
    for (let r = Math.max(0, Math.floor(row(y0)) - 1); r <= r1; r++) {
    const y = cy + (r - N / 2 + 0.5) * h, xs = [];
    poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); });
    if (xs.length > 1) m.fill(1, r * N + Math.max(0, Math.ceil(col(Math.min(...xs)))), r * N + Math.min(N - 1, Math.floor(col(Math.max(...xs)))) + 1);
    }
  }
  return m;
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

// ---------- «Раскрыть»: расплющивание и лепесток своим жестом ----------
// В рецептах составной шаг задан руками: какие куски бумаги куда (sel). Здесь то же считается по самой бумаге, поэтому
// эти сгибы делаются жестом где угодно: взял флап или угол — тянешь по стрелке. Итог проверяется, как любой шаг.
const det = m => m[0] * m[3] - m[1] * m[2];
const unit = v => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
const mirrorAt = (p, { n, c }) => { const k = 2 * (dot(p, n) - c); return [p[0] - k * n[0], p[1] - k * n[1]]; };
const lineOf = (a, b) => { const d = unit(sub(b, a)), n = [-d[1], d[0]]; return { n, c: dot(a, n) }; };
const inAny = (fs, s) => fs.some(f => inPoly(f.poly, s));
const onTable = (st, i, a, b) => [ap(st.facets[i].m, a), ap(st.facets[i].m, b)];
const under = (st, p) => st.facets.filter(f => covers(f, p)).sort((a, b) => b.layer - a.layer);   // грани под точкой, верхняя первой

// Флап: грань f0 и всё, что пришито к ней не по линии h. Годится, если лежит по одну сторону h и сверху всего, что
// накрывает, — тогда его можно поднять вокруг h. Линия — любого шва; из подходящих берётся самый маленький флап.
function flapAt(st, f0, covered = false) {   // covered — и такой, на котором лежит чужое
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
    if (!covered && F.some((g, j) => !M.has(j) && [...M].some(i => g.layer > F[i].layer && overlap(g, F[i])))) continue;   // на нём чужой слой
    best = { M, h: { n: [s * h.n[0], s * h.n[1]], c: s * h.c } };                                // n смотрит на флап
  }
  return best;
}

// Расплющивание: флап из двух стенок раскрывают, его корешок (шов стенок) ложится на линию флапа h, стенки — по бокам от
// неё, как кармашек. Обе стенки складываются по биссектрисе угла θ между корешком и h, верхняя перекидывается через h.
// У вершины четыре складки с углами θ/2 между соседними: тангенсы половин углов сгиба связаны множителем cos(θ/2).
// все разные расплющивания за точку p: в углу, где сошлись две дверцы, — обе
function squashes(st, p, max = 4) {
  const out = [], seen = new Set();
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
    if (!next || seen.has(shapeKey(next))) continue;
    seen.add(shapeKey(next)); out.push({ op: 'squash', ...s, next }); if (out.length === max) break;
  }
  return out;
}
// шаг { op, from, to? }: to — куда уходит кончик, когда у точки сошлись два клапана; без него — верхний, как в старых кодах
export function opening(st, { op, from, to }) {
  const l = op === 'petal' ? [petalAt(st, from)].filter(Boolean) : squashes(st, from, to ? 4 : 1), off = o => Math.hypot(o.to[0] - to[0], o.to[1] - to[1]);
  return (to ? l.sort((a, b) => off(a) - off(b)) : l)[0] ?? null;
}
// Клапан тут есть, но на нём лежит чужой слой: раскрыть можно, когда тот убрать
export const buried = (st, p) => { const top = under(st, p); return top.some(f => { const l = flapAt(st, f, true); return l && new Set([...l.M].map(i => st.facets[i].layer)).size > 1; }) && !openings(st, p).length; };

// Край лица на столе: рёбра его граней без общих кусков внутри лица.
function faceRim(st, face) {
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
function petalAt(st, p0) {
  for (const f0 of under(st, p0)) {
    const F = st.facets, S = seams(st), face = new Set([F.indexOf(f0)]);
    for (let grow = true; grow;) {   // лицо — грани, пришитые к f0 плоско, без складки
      grow = false;
      for (const [i, j] of S) if (face.has(i) !== face.has(j) && det(F[i].m) * det(F[j].m) > 0) { face.add(i); face.add(j); grow = true; }
    }
    const Fs = [...face].map(i => F[i]), edges = faceRim(st, face);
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
    if (next) return { op: 'petal', ...s, next };
  }
  return null;
}

// что можно раскрыть, взяв бумагу в точке p: [{ op, from, to, parts, next }]
// Куда ляжет точка from, если согнуть по складке, которая уже есть и сейчас разогнута: «согнул, разогнул, согнул по ней же»
export function creaseTargets(st, from) {
  return seams(st).filter(([i, j]) => det(st.facets[i].m) * det(st.facets[j].m) > 0).map(([i, , a, b]) => mirrorAt(from, lineOf(...onTable(st, i, a, b))))
    .filter((q, i, all) => Math.hypot(q[0] - from[0], q[1] - from[1]) > 0.02 && !all.slice(0, i).some(r => Math.hypot(q[0] - r[0], q[1] - r[1]) < 1e-6));
}
// «Внутрь» рукой: уходит верхний клапан, как у обычного сгиба едет верхний слой, — у квадратной базы их у каждого угла два, и
// цветы заправляют их по одному («повтори сзади»); один не вышел — больше слоёв, потом все. Кончик бывает общий у двух
// клапанов рядом (ноги журавлика) — какой взяли, по нему не понять: пробуем каждый по той же линии, чуть отойдя от кончика вглубь его граней
export function tuck(st, from, to, by = fold) {   // by — чем складывать: игра передаёт свой fold, он запоминает шаг
  const l = line(from, to); if (!l) return null;
  const at = (a, b) => { for (const layers of [1, 2, 3, undefined]) { const o = { place: 'inside', ...(layers && { layers }) }, v = by(st, a, b, o); if (v && v.folds.length === st.folds.length + 2 && !check(v).length) return v; } return null; };
  const v = at(from, to); if (v) return v;
  const seen = new Set();
  for (const f of st.facets) {
    const P = f.poly.map(p => ap(f.m, p)); if (!P.some(p => Math.hypot(p[0] - from[0], p[1] - from[1]) < 1e-3)) continue;
    const c = [0, 1].map(k => P.reduce((n, p) => n + p[k], 0) / P.length), L = Math.hypot(c[0] - from[0], c[1] - from[1]), q = [0, 1].map(k => from[k] + (c[k] - from[k]) / L * Math.min(0.08, L / 2)), key = q.map(x => x.toFixed(3)).join();
    if (seen.has(key) || seen.size > 5) continue; seen.add(key);
    const k = 2 * (l.n[0] * q[0] + l.n[1] * q[1] - l.c), w = at(q, [q[0] - k * l.n[0], q[1] - k * l.n[1]]); if (w) return w;
  }
  return null;
}
// Все сгибы, которые выйдут, если точку from положить на to: верхний слой, все, два, три, один из клапанов, чьи кончики
// сошлись в точке, и клапан внутрь. Одинаковые по итогу — один раз; игра показывает их картинками, выбирает игрок.
export function ways(st, from, to, by = fold) {
  const out = [], seen = new Set(), add = (k, v) => { if (!v || check(v).length) return; const s = shapeKey(v); if (!seen.has(s)) { seen.add(s); out.push({ k, v }); } };
  add('1', by(st, from, to, { layers: 1 })); add('all', by(st, from, to, {}));
  for (const layers of [2, 3]) add(`${layers}`, by(st, from, to, { layers }));
  const tips = new Map();
  for (const f of st.facets) {
    const P = f.poly.map(p => ap(f.m, p)); if (!P.some(p => Math.hypot(p[0] - from[0], p[1] - from[1]) < 1e-3)) continue;
    const c = [0, 1].map(k => P.reduce((n, p) => n + p[k], 0) / P.length), L = Math.hypot(c[0] - from[0], c[1] - from[1]) || 1, at = [0, 1].map(k => from[k] + (c[k] - from[k]) / L * Math.min(0.08, L / 2));
    tips.set(at.map(x => x.toFixed(2)).join(), at);
  }
  if (tips.size > 1) for (const [i, at] of [...tips.values()].slice(0, 4).entries()) add(`at${i}`, by(st, from, to, { layers: 1, at }));
  add('in', tuck(st, from, to, by));
  return out;
}

// Ось симметрии силуэта: { p, d } в координатах листа, ближайшая к направлению up; null — силуэт несимметричен.
// Ось переставляет вершины выпуклой оболочки, поэтому это серединный перпендикуляр двух вершин или прямая через две.
export function axisOf(st, up = [0, 1]) {
  const segs = rim(st.facets.map(f => f.poly.map(p => ap(f.m, p)))), pts = [...new Map(segs.flat().map(p => [p.map(v => Math.round(v * 1e3)).join(), p])).values()];
  const H = hull(pts), all = [];
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
    const a = H[i], b = H[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    all.push({ p: a, d }, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: [-d[1], d[0]] });
  }
  const off = (q, [a, b]) => { const e = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * e[0] + (q[1] - a[1]) * e[1]) / (e[0] ** 2 + e[1] ** 2 || 1))); return Math.hypot(a[0] + e[0] * t - q[0], a[1] + e[1] * t - q[1]); };
  const probe = [...pts, ...segs.map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])], tilt = x => 1 - Math.abs(x.d[0] * up[0] + x.d[1] * up[1]);
  return all.sort((a, b) => tilt(a) - tilt(b)).find(x => probe.every(q => { const m = mirrorIn(x, q); return segs.some(s => off(m, s) < 0.008); })) ?? null;
}
export const mirrorIn = ({ p, d }, q) => { const k = 2 * ((q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1]); return [2 * p[0] - q[0] + k * d[0], 2 * p[1] - q[1] + k * d[1]]; };
// Тот же сгиб с другой стороны оси: one — лист после сгиба s, → { step, next, seq, from, to }, false — сгиб и так на всю ширину, null — не выйдет. from, to — где бумага
// второй стороны и куда ляжет; seq — клапаны встретятся (или идут внутрь), и складывать их надо по очереди.
export function otherSide(st, one, s, axis, by = fold) {
  if (!s?.from || s.parts || s.op) return null;
  const l = line(s.from, s.to), R = p => mirrorIn(axis, p), k0 = st.folds.length, side = p => (p[0] - axis.p[0]) * axis.d[1] - (p[1] - axis.p[1]) * axis.d[0];
  const land = one.facets.filter(f => f.hinges.some(h => h >= k0)).map(f => f.poly.map(p => ap(f.m, p)));
  const back = p => { const k = 2 * (l.n[0] * p[0] + l.n[1] * p[1] - l.c); return [p[0] - k * l.n[0], p[1] - k * l.n[1]]; }, was = land.map(q => q.map(back));
  const cross = P => { const v = P.flat().map(side); return Math.min(...v) < -2e-3 && Math.max(...v) > 2e-3; };
  if (!land.length || cross(was)) return false;   // взятая бумага и так по обе стороны оси: второй стороны нет
  const { say, ...o } = s, m = { ...o, from: R(s.from), to: R(s.to), ...(s.at && { at: R(s.at) }) };
  let next = by(one, m.from, m.to, m);
  if (s.place && (!next || check(next).length || next.folds.length !== one.folds.length + 2)) next = tuck(one, m.from, m.to, by);
  if (!next || check(next).length) return null;
  return { step: m, next, seq: !!s.place || cross(land), cross: !s.place && cross(land), from: was.map(q => q.map(R)), to: land.map(q => q.map(R)) };
}

// Выйдет ли op, если взять лист за точку p: 'open' — «Раскрыть», 'inside' — «Внутрь» (уголок уходит внутрь хоть в
// какую-то сторону: пробы веером к середине листа, на две глубины). Долго, поэтому зовёт её воркер points.js.
export function canOp(st, op, p) {
  if (op === 'open') return !!openings(st, p).length;
  const b = bbox(st), r = Math.max(b[2] - b[0], b[3] - b[1]), a = Math.atan2((b[1] + b[3]) / 2 - p[1], (b[0] + b[2]) / 2 - p[0]);
  return [0, 0.5, -0.5, 1, -1].some(d => [0.18, 0.4].some(k => {
    const v = fold(st, p, [p[0] + k * r * Math.cos(a + d), p[1] + k * r * Math.sin(a + d)], { place: 'inside' });
    return v && !v.thick && v.folds.length === st.folds.length + 2 && !check(v).length;   // две складки: слои разошлись, а не весь угол согнулся
  }));
}
export const openings = (st, p) => [...squashes(st, p), petalAt(st, p)].filter(Boolean);
// Точки «Раскрыть» на листе: по одной на каждое раскрытие, и это угол, который поедет. Клапан открывается за любое место,
// но отмечать их все — путать: у журавлика 36 точек звали на один и тот же сгиб (Андрей, 26.12). Генератор: воркер идёт по шагам,
// даёт точку или null. Если за сам угол берётся другой клапан, у этого — ближайшая к углу точка, за которую берётся он
export function* openPoints(st) {
  const seen = new Map(), key = o => o.op + shapeKey(o.next), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const p of keyPoints(st)) {
    let out = null;
    for (const o of openings(st, p)) {
      const k = key(o), g = seen.get(k);
      if (g) { if (!g.own && dist(p, o.from) < dist(g.p, o.from)) g.p = p; continue; }
      const own = openings(st, o.from).some(x => key(x) === k); seen.set(k, { own, p: own ? o.from : p });
      if (own) { if (out) yield out; out = o.from; }
    }
    yield out;
  }
  for (const g of seen.values()) if (!g.own) yield g.p;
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
