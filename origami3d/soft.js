// Мягкая бумага для расправления: лист режется мельче граней и гнётся, складки держат угол как пружины и «запоминают»,
// куда их отогнули, слои упираются друг в друга. Решатель — XPBD мелкими шагами (Macklin и др., 2016 и 2019).
// Складывают лист по-прежнему жёсткие грани (paper.js, sim.js); сюда он приходит уже сложенным.
import { mesh, guide, creaseAngles } from './paper.js';
import { CORE } from './softcore.js';

// Горячая часть решателя — ещё и на WebAssembly (qa/soft.c): те же числа до бита, но быстрая с первого кадра. Пока не
// загрузилась или нельзя — считает код ниже. core: { mem, f — функции, S — чья фигурка сейчас в памяти, a — её массивы }
let core = null;
export const ready = (async () => { try { const { instance: { exports: f } } = await WebAssembly.instantiate(Uint8Array.from(atob(CORE), c => c.charCodeAt(0))); core = { mem: f.memory, f, S: null }; } catch { /* останется JS */ } return !!core; })();
let fast = true; export const useCore = on => { fast = on; };   // сверка в soft.test.js

const KINDS = { x: Float64Array, v: Float64Array, prev: Float64Array, ea: Int32Array, len: Float64Array, ha: Int32Array, rest: Float64Array, inv: Float64Array, seam: Uint8Array, high: Float64Array, P: Int32Array, Q: Float64Array, tri: Int32Array, ba: Int32Array, rim: Uint8Array, side: Int8Array, lay: Int16Array, up: Int8Array, mine: Uint8Array, layer: Int32Array, face: Int32Array, at: Float64Array, si: Int32Array, sk: Float64Array };
function views(S) {   // память выросла — старые массивы пусты
  const n = S.n, nf = S.nf, nt = S.m.tris.length, ne = S.edges.length / 3, nh = S.hinges.length, nb = S.bars.length;
  const size = [n * 3, n * 3, n * 3, ne * 2, ne, nh * 4, nh, nh, nh, nt * 3, 360000, 360000, nt * 4, nb * 5, nb, n * nf, n * nf, nf, n * nf, nf, nf * 3, n * 3, n, n];
  core.buf = core.mem.buffer; const at = new Uint32Array(core.buf, core.at, size.length); core.a = {};
  Object.entries(KINDS).forEach(([k, T], i) => { core.a[k] = new T(core.buf, at[i], size[i]); });
}
const fresh = S => { if (core.buf !== core.mem.buffer) views(S); return core.a; };
function load(S) {   // фигурка — в память: всё, что за кадры не меняется
  const { n, m, edges, hinges, bars, nf } = S, F = S.st.facets, flat = S.flat ??= flatBars(S);
  core.S = core.pairs = core.rods = null; core.at = core.f.begin(n, m.tris.length, edges.length / 3, hinges.length, bars.length, nf, n); if (!core.at) return false;
  views(S); const a = core.a; S.tri ??= Int32Array.from(m.tris.flatMap(t => t.slice(0, 4))); S.mine ??= Uint8Array.from({ length: n * nf }, (_, i) => +S.own[Math.floor(i / nf)].has(i % nf));
  for (let i = 0; i < edges.length; i += 3) { a.ea[i / 3 * 2] = edges[i] * 3; a.ea[i / 3 * 2 + 1] = edges[i + 1] * 3; a.len[i / 3] = edges[i + 2]; }
  hinges.forEach((c, i) => { a.ha.set([c.a * 3, c.b * 3, c.p * 3, c.q * 3], i * 4); a.seam[i] = c.seam ? (c.to === undefined ? 1 : 2) : 0; });
  a.high.set(S.high); a.tri.set(S.tri); a.mine.set(S.mine); a.lay.set(S.lay); a.up.set(S.up); a.rim.set(flat.rim);
  for (let i = 0; i < bars.length; i++) a.ba.set([flat.a[i], flat.b[i], flat.f[i], flat.g[i], flat.t[i]], i * 5);
  F.forEach((f, i) => { a.layer[i] = f.layer; a.face.set(S.face[i].slice(0, 3), i * 3); });
  core.S = S; return true;
}
function near(S) {   // contacts и crossings; false — не поместились, ищет JS
  const a = fresh(S), o = S.o, Q = S.rods; a.side.set(S.side); a.Q.set(Q); core.f.count(0, Q.length / 9);
  const np = core.f.contacts(o.near, o.hold, S.first ? 1 : 0); fresh(S); if (np < 0) return false;
  const nr = core.f.crossings(o.near); const b = fresh(S); if (nr < 0) return false;
  S.side.set(b.side); core.pairs = S.pairs = b.P.slice(0, np * 6); core.rods = S.rods = b.Q.slice(0, nr * 9); S.at = b.at.slice(); S.first = false; return true;
}
function steps(S, damp) {   // все шаги решателя за кадр
  const { o, hinges, hand: h } = S, dt = 1 / o.subs, nh = hinges.length; let a = fresh(S);
  a.v.set(S.v); if (core.pairs !== S.pairs) { a.P.set(S.pairs); core.pairs = S.pairs; } if (core.rods !== S.rods) { a.Q.set(S.rods); core.rods = S.rods; } core.f.count(S.pairs.length / 6, S.rods.length / 9);
  for (let i = 0; i < nh; i++) { const c = hinges[i]; a.rest[i] = c.rest; a.inv[i] = 1 / ((S.opening < 1 && c.to !== undefined ? o.open : c.k) * dt * dt); }
  const H = core.f.hand(), d = new Float64Array(core.buf, H, 11), g = new Int32Array(core.buf, H + 88, 6); g[3] = h ? 1 : 0;
  if (h) { d.set(h.w); if (h.o) { d.set(h.o, 3); d.set(h.d, 6); } d[9] = h.k; d[10] = h.base ?? NaN; g.set(h.t); g[4] = h.o ? 1 : 0; g[5] = h.spot.length; h.spot.forEach(([i, k], s) => { a.si[s] = i; a.sk[s] = k; }); }
  S.bad = core.f.solve(o.subs, damp, o.gap, o.slip, o.yield, o.rim, o.shove, o.speed, o.pull, S.opening === 1 ? 1 : 0, S.bad);
  S.x.set(a.x); S.v.set(a.v); S.rods.set(a.Q.subarray(0, S.rods.length)); for (let i = 0; i < nh; i++) hinges[i].rest = a.rest[i];
  if (h) { h.k = d[9]; h.base = d[10]; }
}

// h — длина ребра сетки; subs — шагов за кадр; bend, crease — жёсткость листа и складки; open — складка, которую сейчас раскрывают; yield — насколько складка пружинит,
// прежде чем запомнит новый угол; near — с какого расстояния слои следят друг за другом; gap — зазор между ними;
// rim — упор работает и чуть за краем грани, hold — докуда за краем помнится сторона; slip — на сколько слои можно продавить,
// пока рука не ослабнет; shove — на сколько за раз слои расталкивают друг друга, speed — потолок скорости за шаг: рванул — зажатые слои не выстреливают.
export const SOFT = { h: 0.15, subs: 10, bend: 0.2, crease: 0.02, yield: 0.05, old: 6, open: 1, near: 0.05, gap: 0.0004, rim: 0.004, hold: 0.03, slip: 0.003, damp: 0.9, pull: 0.004, finger: 0.3, shove: 0.002, speed: 0.01 };

// Сетка мельче: самое длинное ребро делится пополам, пока все не короче h; внутри грани рёбра переворачиваются по Делоне.
const fine = new WeakMap();
export function refine(m, h = SOFT.h) {
  if (fine.has(m)) return fine.get(m);
    const verts = m.verts.map(p => [...p]), owners = m.owners.map(o => [...o]), tris = m.tris.map(t => [...t]);
  const len = (a, b) => Math.hypot(verts[a][0] - verts[b][0], verts[a][1] - verts[b][1]), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  const long = new Map(), size = e => { let d = long.get(e); if (d === undefined) long.set(e, d = len(Math.floor(e / 65536), e % 65536)); return d; };   // вершины не ездят — длина считается раз
  const E = new Map(), add = i => { for (let k = 0; k < 3; k++) { const e = key(tris[i][k], tris[i][(k + 1) % 3]); if (!E.has(e)) E.set(e, []); E.get(e).push(i); } };
  const del = i => { for (let k = 0; k < 3; k++) { const e = key(tris[i][k], tris[i][(k + 1) % 3]), l = E.get(e).filter(j => j !== i); if (l.length) E.set(e, l); else E.delete(e); } };
  tris.forEach((_, i) => add(i));
  const far = (i, e) => tris[i].slice(0, 3).find(v => v !== Math.floor(e / 65536) && v !== e % 65536);
  const cot = (p, a, b) => { const u = [verts[a][0] - verts[p][0], verts[a][1] - verts[p][1]], w = [verts[b][0] - verts[p][0], verts[b][1] - verts[p][1]]; return (u[0] * w[0] + u[1] * w[1]) / Math.abs(u[0] * w[1] - u[1] * w[0]); };
  const flips = () => {
    for (let go = true, n = 0; go && n < 20; n++) {
      go = false;
      for (const [e, l] of [...E]) {
        if (l.length < 2 || E.get(e) !== l || tris[l[0]][3] !== tris[l[1]][3]) continue;
        const a = Math.floor(e / 65536), b = e % 65536, p = far(l[0], e), q = far(l[1], e);
        if (cot(p, a, b) + cot(q, a, b) > -1e-9 || E.has(key(p, q))) continue;
        const [i, j] = l, f = tris[i][3], o = tris[i].indexOf(a), ab = tris[i][(o + 1) % 3] === b;   // обход треугольников сохраняется
        del(i); del(j); tris[i] = ab ? [p, a, q, f] : [q, a, p, f]; tris[j] = ab ? [q, b, p, f] : [p, b, q, f]; add(i); add(j); go = true;
      }
    }
  };
  flips();
  for (;;) {
    let e = -1, L = h; for (const k of E.keys()) { const d = size(k); if (d > L + 1e-9) { L = d; e = k; } }
    if (e < 0) break;
    const a = Math.floor(e / 65536), b = e % 65536, l = E.get(e), n = verts.length;
    verts.push([(verts[a][0] + verts[b][0]) / 2, (verts[a][1] + verts[b][1]) / 2]); owners.push([...new Set(l.map(i => tris[i][3]))]);
    for (const i of l) { const t = tris[i], one = t.map((v, k) => (k < 3 && v === b ? n : v)), two = t.map((v, k) => (k < 3 && v === a ? n : v)); del(i); tris[i] = one; add(i); tris.push(two); add(tris.length - 1); }
  }
  flips();
  const out = { verts, owners, tris }; fine.set(m, out);
  return out;
}

// Лист в позе st (сложен, крылья могут быть уже отогнуты) → мягкая модель. x — готовые положения вершин, если есть.
export function soften(st, o = SOFT, x = null) {
  const m = refine(mesh(st), o.h), n = m.verts.length, F = st.facets, up = F.map(f => Math.sign(f.m[0] * f.m[3] - f.m[1] * f.m[2]));
  const angle = creaseAngles(st, st, m), left = new Map(), own = F.map(f => new Set(f.hinges)), fold = (a, b) => { const A = own[a], B = own[b]; return Math.max(-1, ...[...A].filter(k => !B.has(k)), ...[...B].filter(k => !A.has(k))); };
  m.tris.forEach((t, i) => { for (let k = 0; k < 3; k++) left.set(t[k] * n + t[(k + 1) % 3], [i, t[(k + 2) % 3]]); });
  const edges = [], hinges = [], bars = [], L = (a, b) => Math.hypot(m.verts[a][0] - m.verts[b][0], m.verts[a][1] - m.verts[b][1]);
  for (const [e, [i, p]] of left) {
    const a = Math.floor(e / n), b = e % n, two = left.get(b * n + a);
    if (two && a > b) continue;
    edges.push(a, b, L(a, b));
    bars.push([a, b, two && m.tris[two[0]][3] !== m.tris[i][3] ? [m.tris[i][3], m.tris[two[0]][3]] : [m.tris[i][3]], !two || m.tris[two[0]][3] !== m.tris[i][3], i]);   // рёбра; true — край листа или складка
    if (!two) continue;
    const [j, q] = two, fa = m.tris[i][3], fb = m.tris[j][3], ar = t => { const [A, B, C] = m.tris[t].map(v => m.verts[v]); return Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2; };
    const seam = fa !== fb, rest = seam ? angle.get(a + ',' + b) ?? -angle.get(b + ',' + a) : 0;
    hinges.push({ a, b, p, q, rest: 0, flat: rest, seam, fold: seam ? fold(fa, fb) : -1, k: seam ? o.crease * L(a, b) : o.bend * 3 * L(a, b) ** 2 / (ar(i) + ar(j)) });
  }
  // кто над кем в стопке: вершина v с положительной (1) или отрицательной стороны грани f; 0 — ещё не известно
  const side = new Int8Array(n * F.length), lay = new Int16Array(n * F.length);   // lay — через сколько слоёв
  for (let v = 0; v < n; v++) for (let f = 0; f < F.length; f++) {
    if (m.owners[v].includes(f)) continue;
    let min = Infinity, over = true, under = true; for (const g of m.owners[v]) { const d = F[g].layer - F[f].layer; min = Math.min(min, Math.abs(d)); over &&= d > 0; under &&= d < 0; }
    lay[v * F.length + f] = min; side[v * F.length + f] = over ? up[f] : under ? -up[f] : 0;
  }
  const high = Float64Array.from(m.tris.flatMap((t, i) => { const [A, B, C] = t.slice(0, 3).map(v => m.verts[v]), s = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])); return [s / L(t[1], t[2]), s / L(t[2], t[0]), s / L(t[0], t[1])]; }));   // высоты треугольников: вес точки × высота = сколько до ребра
  const last = Math.max(1, ...hinges.map(c => c.fold)); for (const c of hinges) if (c.seam) c.k *= 1 + o.old * (1 - c.fold / last);   // старые сгибы прижаты сильнее: тянешь стенку — раскрывается тело, а не уголок на ней
  const pos = Float64Array.from(x ?? guide(st, st, null, m));
  // складка держит тот угол, под которым лежит сейчас; план (st.soft) раскрывает названные сгибы до своих углов
  const to = new Map((!x && st.soft || []).flatMap(([k, a]) => st.folds.flatMap((fd, j) => ((fd.g ?? j) === (st.folds[k].g ?? k) ? [[j, a]] : []))));
  for (const c of hinges) if (c.seam) { const th = x ? hinge(pos, c.a, c.b, c.p, c.q) : c.flat; c.rest = Number.isNaN(th) ? c.flat : th; if (to.has(c.fold)) c.to = Math.sign(c.flat) * to.get(c.fold); }
  return { st, m, n, o, opening: to.size ? 0 : 1, x: pos, v: new Float64Array(n * 3), prev: new Float64Array(n * 3), edges: Float64Array.from(edges), hinges, high, bars, rods: new Float64Array(0), side, lay, up, nf: F.length, own: m.owners.map(l => new Set(l)), pairs: [], face: F.map((_, f) => m.tris.find(t => t[3] === f)), hand: null, first: true, calm: 0, bad: 0 };
}

// Плоская фигурка чуть раскрывается сама: каждый прижатый сгиб отходит до доли k своего угла. Там, где сходятся
// несколько складок, ровно k у всех не бывает — бумага делит разницу.
export function ease(S, k = 0.95) {
  if (core?.S === S) core.S = null;   // цель складок сменилась — загрузить заново
  for (const c of S.hinges) if (c.seam && Math.abs(c.flat) > 2) c.to = c.flat * k;
  S.opening = 0;
}

// Угол шарнира (как в sim.hingeAt) и его градиенты по четырём вершинам: g[0..2] — a, b, p, q
const G = new Float64Array(12);
function hinge(x, a, b, p, q) {
  a *= 3; b *= 3; p *= 3; q *= 3;
  let ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2]; const el = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-12; ux /= el; uy /= el; uz /= el;
  let px = x[p] - x[a], py = x[p + 1] - x[a + 1], pz = x[p + 2] - x[a + 2], t = px * ux + py * uy + pz * uz; const c1 = t / el; px -= t * ux; py -= t * uy; pz -= t * uz;
  let qx = x[q] - x[a], qy = x[q + 1] - x[a + 1], qz = x[q + 2] - x[a + 2]; t = qx * ux + qy * uy + qz * uz; const c2 = t / el; qx -= t * ux; qy -= t * uy; qz -= t * uz;
  const h1 = Math.sqrt(px * px + py * py + pz * pz), h2 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (h1 < 1e-4 * el || h2 < 1e-4 * el) return NaN;
  const ax = (uy * pz - uz * py) / h1, ay = (uz * px - ux * pz) / h1, az = (ux * py - uy * px) / h1;
  const bx = (qy * uz - qz * uy) / h2, by = (qz * ux - qx * uz) / h2, bz = (qx * uy - qy * ux) / h2;
  const cx = ay * uz - az * uy, cy = az * ux - ax * uz, cz = ax * uy - ay * ux;
  const g1x = ax / h1, g1y = ay / h1, g1z = az / h1, g2x = bx / h2, g2y = by / h2, g2z = bz / h2;
  G[0] = -((1 - c1) * g1x + (1 - c2) * g2x); G[1] = -((1 - c1) * g1y + (1 - c2) * g2y); G[2] = -((1 - c1) * g1z + (1 - c2) * g2z);
  G[3] = -(c1 * g1x + c2 * g2x); G[4] = -(c1 * g1y + c2 * g2y); G[5] = -(c1 * g1z + c2 * g2z);
  G[6] = g1x; G[7] = g1y; G[8] = g1z; G[9] = g2x; G[10] = g2y; G[11] = g2z;
  return Math.atan2(cx * bx + cy * by + cz * bz, ax * bx + ay * by + az * bz);
}
const wrap = d => (d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d);

// Пары «вершина — треугольник» рядом друг с другом и сторона, с которой вершине быть. Сторону задаёт порядок слоёв. У края
// грани она держится ещё на hold: в стопке края совпадают, и вершина то над гранью, то на волос мимо. Ушла дальше — сторона
// та, где она на деле.
function contacts(S) {
  const { x, m, n, side, lay, up, nf, own, o, high } = S, r = o.near, c = 0.15, W = new Float64Array(nf), D = new Float64Array(nf), hit = new Int32Array(nf).fill(-1), keep = new Uint8Array(nf), fs = new Int32Array(nf);
  const T = S.tri ??= Int32Array.from(m.tris.flatMap(t => t.slice(0, 4))), mine = S.mine ??= Uint8Array.from({ length: n * nf }, (_, i) => +own[Math.floor(i / nf)].has(i % nf)), N = T.length / 4;
  const low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity], span = new Int32Array(N * 6); let cap = 0;
  for (let i = 0; i < x.length; i++) { const k = i % 3; if (x[i] < low[k]) low[k] = x[i]; if (x[i] > top[k]) top[k] = x[i]; }
  const l0 = Math.floor((low[0] - r) / c), l1 = Math.floor((low[1] - r) / c), l2 = Math.floor((low[2] - r) / c), n1 = Math.floor((top[1] + r) / c) - l1 + 1, n2 = Math.floor((top[2] + r) / c) - l2 + 1;
  for (let i = 0; i < N; i++) {
    let size = 1;
    for (let k = 0; k < 3; k++) { const a = x[T[i * 4] * 3 + k], b = x[T[i * 4 + 1] * 3 + k], d = x[T[i * 4 + 2] * 3 + k], lo = span[i * 6 + k] = Math.floor((Math.min(a, b, d) - r) / c), hi = span[i * 6 + 3 + k] = Math.floor((Math.max(a, b, d) + r) / c); size *= hi - lo + 1; }
    cap += size;
  }
  // клетки: в каждой — номера треугольников по порядку (head — первый, next — дальше)
  const head = new Int32Array((Math.floor((top[0] + r) / c) - l0 + 1) * n1 * n2).fill(-1), tail = new Int32Array(head.length), next = new Int32Array(cap).fill(-1), val = new Int32Array(cap); let len = 0;
  for (let i = 0; i < N; i++) { const q = i * 6; for (let a = span[q]; a <= span[q + 3]; a++) for (let b = span[q + 1]; b <= span[q + 4]; b++) for (let d = span[q + 2]; d <= span[q + 5]; d++) { const e = ((a - l0) * n1 + b - l1) * n2 + d - l2; val[len] = i; if (head[e] < 0) head[e] = len; else next[tail[e]] = len; tail[e] = len++; } }
  const pairs = [], inside = i => Math.min(B[0] * high[i * 3], B[1] * high[i * 3 + 1], B[2] * high[i * 3 + 2]);
  for (let v = 0; v < n; v++) {
    const X = x[v * 3], Y = x[v * 3 + 1], Z = x[v * 3 + 2], first = head[((Math.floor(X / c) - l0) * n1 + Math.floor(Y / c) - l1) * n2 + Math.floor(Z / c) - l2], row = v * nf; let nfs = 0;
    for (let z = first; z >= 0; z = next[z]) {
      const i = val[z], f = T[i * 4 + 3]; if (mine[row + f] || away(x, X, Y, Z, T[i * 4], T[i * 4 + 1], T[i * 4 + 2], r) || !bary(x, X, Y, Z, T[i * 4], T[i * 4 + 1], T[i * 4 + 2])) continue;
      const dist = B[3]; if (Math.abs(dist) > r) continue;
      const w = inside(i);
      if (w < -r || (hit[f] === v && w <= W[f])) continue;
      if (hit[f] !== v) { hit[f] = v; fs[nfs++] = f; }
      W[f] = w; D[f] = dist;
    }
    if (!nfs) continue;
    for (let s = 0; s < nfs; s++) { const f = fs[s], e = row + f; if ((!side[e] && Math.abs(D[f]) > 1e-3) || ((S.first ? W[f] > 0 : W[f] < -o.hold) && Math.abs(D[f]) > 4e-3)) side[e] = Math.sign(D[f]); }
    // держат ближние слои сверху и снизу, дальние за ними удержатся сами; первыми — те, за которые вершина уже зашла
    for (let dir = 1; dir >= -1; dir -= 2) for (let q = 0; q < 3; q++) {
      let best = -1, min = Infinity;
      for (let s = 0; s < nfs; s++) { const f = fs[s], e = row + f; if (side[e] * up[f] !== dir || keep[f]) continue; const d = Math.max(0, side[e] * D[f]) + 2e-5 * lay[e] + (W[f] < 0 ? -W[f] : 0); if (d < min) { min = d; best = f; } }
      if (best < 0) break; keep[best] = 1;
    }
    for (let z = first; z >= 0; z = next[z]) {
      const i = val[z], f = T[i * 4 + 3], s = side[row + f], a = T[i * 4], b = T[i * 4 + 1], d = T[i * 4 + 2]; if (!s || !keep[f] || away(x, X, Y, Z, a, b, d, r) || !bary(x, X, Y, Z, a, b, d)) continue;
      if (inside(i) > -r / 2 && Math.abs(B[3]) <= r) pairs.push(v, a, b, d, s, i);
    }
    for (let s = 0; s < nfs; s++) keep[fs[s]] = 0;
  }
  S.pairs = Int32Array.from(pairs); S.first = false; S.at = Float64Array.from(x);
  crossings(S);
}
// Пары «ребро — ребро»: вершина упирается в грань, а край мимо края проскочил бы, не задев ни одной. Внутреннее ребро
// грани берётся, только если край идёт к ней под углом: в стопке хватает вершин.
// n — нормаль пары (d1 × d2), sg — с какой стороны первому ребру быть; пока рёбра скрещены, сторона держится.
const push3 = (x, q, k, a, b, c) => { x[q] += k * a; x[q + 1] += k * b; x[q + 2] += k * c; };
const R = new Float64Array(7);   // доли u, t вдоль рёбер; расстояние; нормаль; синус угла
function rod(x, a, b, c, d) {
  a *= 3; b *= 3; c *= 3; d *= 3;
  const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], wx = x[d] - x[c], wy = x[d + 1] - x[c + 1], wz = x[d + 2] - x[c + 2], px = x[a] - x[c], py = x[a + 1] - x[c + 1], pz = x[a + 2] - x[c + 2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, q = nx * nx + ny * ny + nz * nz; if (q < 0.0025 * uu * ww) return false;
  const uw = ux * wx + uy * wy + uz * wz, up = ux * px + uy * py + uz * pz, wp = wx * px + wy * py + wz * pz, L = Math.sqrt(q); nx /= L; ny /= L; nz /= L;
  R[0] = (uw * wp - ww * up) / q; R[1] = (uu * wp - uw * up) / q; R[2] = px * nx + py * ny + pz * nz; R[3] = nx; R[4] = ny; R[5] = nz; R[6] = L;
  return true;
}
// Рёбра простыми массивами, один раз на фигурку: концы, грани по обе стороны (одна — дважды), край ли, треугольник
function flatBars(S) {
  const N = S.bars.length, b = { a: new Int32Array(N), b: new Int32Array(N), f: new Int32Array(N), g: new Int32Array(N), t: new Int32Array(N), rim: new Uint8Array(N) };
  S.bars.forEach(([p, q, fs, rim, t], i) => { b.a[i] = p; b.b[i] = q; b.f[i] = fs[0]; b.g[i] = fs[1] ?? fs[0]; b.t[i] = t; b.rim[i] = rim ? 1 : 0; });
  return b;
}
function crossings(S) {
  const { x, bars, st, up, o, m } = S, F = st.facets, r = o.near, c = 0.1, old = new Map(), out = [], N = bars.length, seen = new Int32Array(N).fill(-1), box = new Float64Array(N * 6), N3 = new Float64Array(m.tris.length * 3);
  const { a: Pa, b: Pb, f: F0, g: F1, t: Tr, rim } = S.flat ??= flatBars(S), was = S.rods;
  m.tris.forEach((t, i) => { if (bary(x, 0, 0, 0, t[0], t[1], t[2])) N3.set(B.subarray(4, 7), i * 3); });
  // прошлые нормали и стороны — из рабочего массива: за кадры они могли повернуться
  for (let i = 0; i < was.length; i += 9) old.set(was[i + 8], i);
  const low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
    const p = x[Pa[i] * 3 + k], q = x[Pb[i] * 3 + k], l = box[i * 6 + k] = Math.min(p, q) - r * 0.35, h = box[i * 6 + 3 + k] = Math.max(p, q) + r * 0.35;
    if (l < low[k]) low[k] = l; if (h > top[k]) top[k] = h;
  }
  // клетки: в каждой — номера рёбер в порядке добавления (head — первый, next — дальше). Внутреннему ребру нужны только
  // края листа и складки: у них свой список
  const l0 = Math.floor(low[0] / c), l1 = Math.floor(low[1] / c), l2 = Math.floor(low[2] / c), n1 = Math.floor(top[1] / c) - l1 + 1, n2 = Math.floor(top[2] / c) - l2 + 1, size = (Math.floor(top[0] / c) - l0 + 1) * n1 * n2;
  let cap = 0; for (let i = 0; i < N; i++) { const q = i * 6; cap += (Math.floor(box[q + 3] / c) - Math.floor(box[q] / c) + 1) * (Math.floor(box[q + 4] / c) - Math.floor(box[q + 1] / c) + 1) * (Math.floor(box[q + 5] / c) - Math.floor(box[q + 2] / c) + 1); }
  const head = new Int32Array(size * 2).fill(-1), tail = new Int32Array(size * 2), next = new Int32Array(cap * 2), val = new Int32Array(cap * 2); let n = 0;
  const add = (e, i) => { val[n] = i; next[n] = -1; if (head[e] < 0) head[e] = n; else next[tail[e]] = n; tail[e] = n++; };
  for (let i = 0; i < N; i++) {
    const a = Pa[i], b = Pb[i], edge = rim[i], f0 = F0[i], f1 = F1[i], ti = Tr[i] * 3, q = i * 6, x0 = box[q], y0 = box[q + 1], z0 = box[q + 2], x1 = box[q + 3], y1 = box[q + 4], z1 = box[q + 5], u0 = N3[ti], u1 = N3[ti + 1], u2 = N3[ti + 2];
    const g0 = Math.floor(y0 / c), g1 = Math.floor(y1 / c), h0 = Math.floor(z0 / c), h1 = Math.floor(z1 / c), p1 = Math.floor(x1 / c);
    for (let p = Math.floor(x0 / c); p <= p1; p++) for (let g = g0; g <= g1; g++) for (let h = h0; h <= h1; h++) {
      const e = ((p - l0) * n1 + g - l1) * n2 + h - l2;
      for (let z = head[edge ? e : e + size]; z >= 0; z = next[z]) {
        const j = val[z]; if (seen[j] === i) continue; seen[j] = i; const w = j * 6;
        if (x0 > box[w + 3] || box[w] > x1 || y0 > box[w + 4] || box[w + 1] > y1 || z0 > box[w + 5] || box[w + 2] > z1) continue;
        const k = Pa[j], d = Pb[j], f2 = F0[j], f3 = F1[j], tj = Tr[j] * 3;
        if (a === k || a === d || b === k || b === d || f2 === f0 || f2 === f1 || f3 === f0 || f3 === f1) continue;
        if (!(edge && rim[j]) && Math.abs(u0 * N3[tj] + u1 * N3[tj + 1] + u2 * N3[tj + 2]) > 0.94) continue;
        if (!rod(x, a, b, k, d) || R[0] < -0.3 || R[0] > 1.3 || R[1] < -0.3 || R[1] > 1.3 || Math.abs(R[2]) > r * 0.7) continue;
        const key = i * N + j, w0 = old.get(key); let sg = 0;
        if (w0 !== undefined) sg = was[w0 + 7] * Math.sign(was[w0 + 4] * R[3] + was[w0 + 5] * R[4] + was[w0 + 6] * R[5]);
        else if (Math.abs(R[2]) > 1e-3) sg = Math.sign(R[2]);
        else {   // лежат вплотную: кто выше, говорит порядок слоёв
          const a0 = F[f0].layer, a1 = F[f1].layer, b0 = F[f2].layer, b1 = F[f3].layer, over = Math.min(a0, a1) > Math.max(b0, b1) ? 1 : Math.max(a0, a1) < Math.min(b0, b1) ? -1 : 0, t = S.face[f0];
          if (over && bary(x, 0, 0, 0, t[0], t[1], t[2])) sg = over * up[f0] * Math.sign(B[4] * R[3] + B[5] * R[4] + B[6] * R[5]);
        }
        if (sg) out.push(a, b, k, d, R[3], R[4], R[5], sg, key);
      }
      add(e, i); if (edge) add(e + size, i);
    }
  }
  S.rods = Float64Array.from(out);
}
const B = new Float64Array(7);   // веса a, b, c; расстояние до плоскости; нормаль
function bary(x, X, Y, Z, a, b, c) {
  a *= 3; b *= 3; c *= 3;
  const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], wx = x[c] - x[a], wy = x[c + 1] - x[a + 1], wz = x[c + 2] - x[a + 2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const q = nx * nx + ny * ny + nz * nz; if (q < 1e-16) return false;
  const px = X - x[a], py = Y - x[a + 1], pz = Z - x[a + 2];
  B[1] = ((py * wz - pz * wy) * nx + (pz * wx - px * wz) * ny + (px * wy - py * wx) * nz) / q;
  B[2] = ((uy * pz - uz * py) * nx + (uz * px - ux * pz) * ny + (ux * py - uy * px) * nz) / q;
  B[0] = 1 - B[1] - B[2]; const L = Math.sqrt(q); nx /= L; ny /= L; nz /= L;
  B[3] = px * nx + py * ny + pz * nz; B[4] = nx; B[5] = ny; B[6] = nz;
  return true;
}

// Точка не ближе gap к плоскости треугольника с нужной стороны (или он вырожден) — слой не давит. Без корней и делений: почти
// все пары такие. Запас в тысячную — на округление: у границы ответ даёт полный счёт (bary)
function clear(x, q, a, b, c, sg, gap) {
  a *= 3; b *= 3; c *= 3;
  const ax = x[a], ay = x[a + 1], az = x[a + 2], ux = x[b] - ax, uy = x[b + 1] - ay, uz = x[b + 2] - az, wx = x[c] - ax, wy = x[c + 1] - ay, wz = x[c + 2] - az;
  const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, k = nx * nx + ny * ny + nz * nz, d = sg * ((x[q] - ax) * nx + (x[q + 1] - ay) * ny + (x[q + 2] - az) * nz);
  return d > 0 && d * d > gap * gap * 1.002 * k;
}
// Точка заведомо дальше r от плоскости треугольника (или он вырожден): тот же отсев, что в clear, в обе стороны
function away(x, X, Y, Z, a, b, c, r) {
  a *= 3; b *= 3; c *= 3;
  const ax = x[a], ay = x[a + 1], az = x[a + 2], ux = x[b] - ax, uy = x[b + 1] - ay, uz = x[b + 2] - az, wx = x[c] - ax, wy = x[c + 1] - ay, wz = x[c + 2] - az;
  const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, d = (X - ax) * nx + (Y - ay) * ny + (Z - az) * nz;
  return d * d > r * r * 1.002 * (nx * nx + ny * ny + nz * nz);
}
// Кадр. Рука (grab) тянет взятую точку к лучу o + d·s от камеры через палец; как далеко от камеры ей быть, решает бумага.
export function tick(S) {
  const was = Float64Array.from(S.x);
  const { x, v, prev, edges, hinges, high, o } = S, dt = 1 / o.subs;   // время — в кадрах
  if (S.opening < 1) {   // фигурка раскрывается сама: углы плавно идут к плану
    S.opening = Math.min(1, S.opening + 1 / 80); const t = S.opening ** 2 * (3 - 2 * S.opening);
    for (const c of hinges) if (c.to !== undefined) { c.from ??= c.rest; c.rest = c.from + (c.to - c.from) * t; }
  }
  // список соседей живёт, пока никто не ушёл на треть расстояния, с которого слои следят друг за другом
  let far = S.at ? 0 : 1; for (let i = 0; S.at && i < x.length; i++) far = Math.max(far, Math.abs(x[i] - S.at[i]));
  const quick = fast && core && (core.S === S || load(S)); if (quick) fresh(S).x.set(x);
  if (far > o.near / 3 && !(quick && near(S))) contacts(S);
  if (S.calm > 90 && !S.hand) return void v.fill(0);   // улеглась — спит
  S.calm = S.hand || S.opening < 1 ? 0 : S.calm + 1; const damp = o.damp * Math.max(0, 1 - S.calm / 60);   // отпустили — за секунду успокаивается
  if (quick) { steps(S, damp); return keepStill(S, was); }
  const P = S.pairs, Q = S.rods, gap = o.gap;
  for (let s = 0; s < o.subs; s++) {
    prev.set(x);
    for (let i = 0; i < x.length; i++) x[i] += v[i] *= damp;
    for (let i = 0; i < edges.length; i += 3) {
      const a = edges[i] * 3, b = edges[i + 1] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-12, k = (l - edges[i + 2]) / l / 2;
      x[a] += k * dx; x[a + 1] += k * dy; x[a + 2] += k * dz; x[b] -= k * dx; x[b + 1] -= k * dy; x[b + 2] -= k * dz;
    }
    for (const c of hinges) {
      const th = hinge(x, c.a, c.b, c.p, c.q); if (th !== th) continue;
      const e = wrap(th - c.rest);
      if (c.seam && Math.abs(e) > o.yield && (S.opening === 1 || c.to === undefined)) c.rest = wrap(th - Math.sign(e) * o.yield);
      let den = 0; for (let k = 0; k < 12; k++) den += G[k] * G[k];
      const lam = -e / (den + 1 / ((S.opening < 1 && c.to !== undefined ? o.open : c.k) * dt * dt)), A = c.a * 3, E = c.b * 3, C = c.p * 3, D = c.q * 3;
      x[A] += lam * G[0]; x[A + 1] += lam * G[1]; x[A + 2] += lam * G[2]; x[E] += lam * G[3]; x[E + 1] += lam * G[4]; x[E + 2] += lam * G[5];
      x[C] += lam * G[6]; x[C + 1] += lam * G[7]; x[C + 2] += lam * G[8]; x[D] += lam * G[9]; x[D + 1] += lam * G[10]; x[D + 2] += lam * G[11];
    }
    if (S.hand) pull(S);
    let bad = 0;
    for (let it = 0; it < 2 && (!it || bad > o.gap + o.slip); it++) {   // второй проход — когда слои продавлены
      for (let i = 0; i < P.length; i += 6) {
        const q = P[i] * 3, h = P[i + 5] * 3, sg = P[i + 4]; if (clear(x, q, P[i + 1], P[i + 2], P[i + 3], sg, gap) || !bary(x, x[q], x[q + 1], x[q + 2], P[i + 1], P[i + 2], P[i + 3])) continue;
        let d = gap - sg * B[3]; if (d <= 0) continue;
        let wa = B[0], wb = B[1], wc = B[2]; if (wa * high[h] < -o.rim || wb * high[h + 1] < -o.rim || wc * high[h + 2] < -o.rim) continue;
        if (it === 0 && d > bad && wa > 0.02 && wb > 0.02 && wc > 0.02) bad = d; d = Math.min(d, o.shove);
        if (wa < 0 || wb < 0 || wc < 0) { wa = Math.max(0, wa); wb = Math.max(0, wb); wc = Math.max(0, wc); const g = wa + wb + wc; wa /= g; wb /= g; wc /= g; }
        const k = sg * d / (1 + wa * wa + wb * wb + wc * wc), nx = B[4] * k, ny = B[5] * k, nz = B[6] * k, a = P[i + 1] * 3, b = P[i + 2] * 3, c = P[i + 3] * 3;
        x[q] += nx; x[q + 1] += ny; x[q + 2] += nz; x[a] -= wa * nx; x[a + 1] -= wa * ny; x[a + 2] -= wa * nz; x[b] -= wb * nx; x[b + 1] -= wb * ny; x[b + 2] -= wb * nz; x[c] -= wc * nx; x[c + 1] -= wc * ny; x[c + 2] -= wc * nz;
      }
      for (let i = 0; i < Q.length; i += 9) {
        if (!rod(x, Q[i], Q[i + 1], Q[i + 2], Q[i + 3])) continue;
        const u = R[0], t = R[1], n0 = R[3], n1 = R[4], n2 = R[5]; if (Q[i + 4] * n0 + Q[i + 5] * n1 + Q[i + 6] * n2 < 0) Q[i + 7] = -Q[i + 7];
        Q[i + 4] = n0; Q[i + 5] = n1; Q[i + 6] = n2;
        if (u < 0 || u > 1 || t < 0 || t > 1) { if ((u < -0.1 || u > 1.1 || t < -0.1 || t > 1.1) && Math.abs(R[2]) > 4e-3) Q[i + 7] = Math.sign(R[2]); continue; }
        let d = o.gap - Q[i + 7] * R[2]; if (d <= 0) continue; if (it === 0 && d > bad) bad = d; d = Math.min(d, o.shove);
        const k = Q[i + 7] * d / ((1 - u) * (1 - u) + u * u + (1 - t) * (1 - t) + t * t);
        push3(x, Q[i] * 3, k * (1 - u), n0, n1, n2); push3(x, Q[i + 1] * 3, k * u, n0, n1, n2); push3(x, Q[i + 2] * 3, k * (t - 1), n0, n1, n2); push3(x, Q[i + 3] * 3, -k * t, n0, n1, n2);
      }
    }
    // рука чувствует упор: пока слои продавлены, тянет слабее — иначе она проталкивает бумагу сквозь бумагу
    const h = S.hand; if (h) { h.base ??= S.bad; h.k = bad > Math.max(o.gap, h.base) + o.slip ? h.k * 0.6 : Math.min(1, h.k * 1.2 + 0.02); }   // base — что было продавлено до руки
    S.bad = bad;
    for (let i = 0; i < x.length; i += 3) {
      const a = x[i] - prev[i], b = x[i + 1] - prev[i + 1], c = x[i + 2] - prev[i + 2], k = Math.min(1, o.speed / (Math.sqrt(a * a + b * b + c * c) || 1));
      v[i] = a * k; v[i + 1] = b * k; v[i + 2] = c * k;
    }
  }
  keepStill(S, was);
}
// Насквозь — нельзя: если пара зашла за кадр дальше slip, весь лист возвращается к началу кадра на половину, четверть…
// Доля одна на всех — бумага от этого не тянется.
function guard(S, was) {
  const { x, v, pairs: P, rods: Q, high, o } = S, end = Float64Array.from(x);
  const inFace = (y, i) => { const h = P[i + 5] * 3, q = P[i] * 3; return bary(y, y[q], y[q + 1], y[q + 2], P[i + 1], P[i + 2], P[i + 3]) && B[0] * high[h] > 1e-3 && B[1] * high[h + 1] > 1e-3 && B[2] * high[h + 2] > 1e-3 ? -P[i + 4] * B[3] : 0; };
  const inRod = (y, i) => (rod(y, Q[i], Q[i + 1], Q[i + 2], Q[i + 3]) && R[0] > 0 && R[0] < 1 && R[1] > 0 && R[1] < 1 ? -Q[i + 7] * Math.sign(R[3] * Q[i + 4] + R[4] * Q[i + 5] + R[5] * Q[i + 6]) * R[2] : 0);
  const worse = () => {
    for (let i = 0; i < P.length; i += 6) { const d = inFace(x, i); if (d > o.slip && d > inFace(was, i) + 5e-4) return true; }
    for (let i = 0; i < Q.length; i += 9) { const d = inRod(x, i); if (d > o.slip && d > inRod(was, i) + 5e-4) return true; }
  };
  let a = 1; while (a && worse()) { a = a > 0.2 ? a / 2 : 0; for (let i = 0; i < x.length; i++) x[i] = was[i] + (end[i] - was[i]) * a; }
  if (a < 1) for (let i = 0; i < v.length; i++) v[i] *= a;
  S.held = 1 - a;
}
// Вторая рука держит фигурку: общий сдвиг и поворот за кадр вычитаются. Считаются они по тем вершинам, что почти не
// двигались, — тянешь крыло, стоит тело. Поворот малый, поэтому без разложений: момент делится на тензор инерции.
function keepStill(S, was) {
  const { x, n, v } = S, w = new Float64Array(n), d = new Float64Array(n * 3); let c, u = [0, 0, 0], om = [0, 0, 0];
  for (let i = 0; i < d.length; i++) d[i] = x[i] - was[i];
  for (let it = 0; it < 4; it++) {
    const e = new Float64Array(n);
    for (let i = 0; i < n; i++) { const j = i * 3; if (!c) { e[i] = Math.hypot(d[j], d[j + 1], d[j + 2]); continue; } const p0 = was[j] - c[0], p1 = was[j + 1] - c[1], p2 = was[j + 2] - c[2]; e[i] = Math.hypot(d[j] - u[0] - om[1] * p2 + om[2] * p1, d[j + 1] - u[1] - om[2] * p0 + om[0] * p2, d[j + 2] - u[2] - om[0] * p1 + om[1] * p0); }
    const mid = Float64Array.from(e).sort()[n >> 1] + 1e-7; let W = 0; for (let i = 0; i < n; i++) W += w[i] = 1 / (1 + (e[i] / mid) ** 2) ** 2;
    c = [0, 0, 0]; u = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { c[k] += w[i] * was[i * 3 + k] / W; u[k] += w[i] * d[i * 3 + k] / W; }
    let xx = 1e-9, yy = 1e-9, zz = 1e-9, xy = 0, xz = 0, yz = 0, L = [0, 0, 0];
    for (let i = 0; i < n; i++) { const a = was[i * 3] - c[0], b = was[i * 3 + 1] - c[1], g = was[i * 3 + 2] - c[2], q = w[i], X = d[i * 3], Y = d[i * 3 + 1], Z = d[i * 3 + 2]; xx += q * (b * b + g * g); yy += q * (a * a + g * g); zz += q * (a * a + b * b); xy -= q * a * b; xz -= q * a * g; yz -= q * b * g; L[0] += q * (b * Z - g * Y); L[1] += q * (g * X - a * Z); L[2] += q * (a * Y - b * X); }
    const A = yy * zz - yz * yz, Bq = xz * yz - xy * zz, C = xy * yz - yy * xz, det = xx * A + xy * Bq + xz * C;
    om = [(A * L[0] + Bq * L[1] + C * L[2]) / det, (Bq * L[0] + (xx * zz - xz * xz) * L[1] + (xy * xz - xx * yz) * L[2]) / det, (C * L[0] + (xy * xz - xx * yz) * L[1] + (xx * yy - xy * xy) * L[2]) / det];
  }
  const th = Math.hypot(...om), ax = om.map(q => -q / (th || 1)), C = Math.cos(th), Sn = Math.sin(th), rot = (a, i, o) => { const p = [a[i] - o[0], a[i + 1] - o[1], a[i + 2] - o[2]], h = (ax[0] * p[0] + ax[1] * p[1] + ax[2] * p[2]) * (1 - C); return [p[0] * C + (ax[1] * p[2] - ax[2] * p[1]) * Sn + ax[0] * h, p[1] * C + (ax[2] * p[0] - ax[0] * p[2]) * Sn + ax[1] * h, p[2] * C + (ax[0] * p[1] - ax[1] * p[0]) * Sn + ax[2] * h]; };
  const o = c.map((q, k) => q + u[k]);
  for (let i = 0; i < x.length; i += 3) { const p = rot(x, i, o), q = rot(v, i, [0, 0, 0]); for (let k = 0; k < 3; k++) { x[i + k] = p[k] + c[k]; v[i + k] = q[k]; } }
}
// Палец берёт не точку, а пятно: t — треугольник, w — веса точки в нём; соседняя бумага едет следом, чем дальше — тем слабее.
export function grab(S, t, w) {
  const V = S.m.verts, p = [0, 1].map(k => w[0] * V[t[0]][k] + w[1] * V[t[1]][k] + w[2] * V[t[2]][k]), spot = [];
  V.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) / S.o.finger; if (d < 1 || t.includes(i)) spot.push([i * 3, t.includes(i) ? 1 : (1 - d * d) ** 2]); });
  return (S.hand = { t, w, spot, o: null, d: null, k: 1 });
}
function pull(S) {
  const { t, w, spot, o: O, d } = S.hand, x = S.x, p = [0, 1, 2].map(k => w[0] * x[t[0] * 3 + k] + w[1] * x[t[1] * 3 + k] + w[2] * x[t[2] * 3 + k]); if (!O) return;
  const a = (p[0] - O[0]) * d[0] + (p[1] - O[1]) * d[1] + (p[2] - O[2]) * d[2], g = [0, 1, 2].map(k => O[k] + a * d[k] - p[k]), q = Math.min(1, S.hand.k * S.o.pull / (Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1));
  for (const [i, k] of spot) { x[i] += q * k * g[0]; x[i + 1] += q * k * g[1]; x[i + 2] += q * k * g[2]; }
}
// Поза на полку: положения вершин по 16 бит и отпечаток сетки — сетка с тех пор стала другой, и поза не применяется.
const print = m => m.verts.reduce((h, p) => (Math.imul(h, 31) + Math.round(p[0] * 997.13) * 7 + Math.round(p[1] * 997.13)) | 0, m.tris.length);
export function pack(S) {
  const b = new Uint8Array(Int16Array.from(S.x, q => Math.round(q * 9000)).buffer); let s = '';
  for (const q of b) s += String.fromCharCode(q);
  return print(S.m) + '.' + btoa(s);
}
export function unpack(st, s) {   // → { m, x } или null
  const [h, b] = String(s).split('.'), m = refine(mesh(st)); if (+h !== print(m)) return null;
  let r; try { r = atob(b); } catch { return null; }
  const q = new Int16Array(Uint8Array.from(r, c => c.charCodeAt(0)).buffer);
  return q.length === m.verts.length * 3 ? { m, x: Float64Array.from(q, v => v / 9000) } : null;
}
export const strain = S => { let r = 0; for (let i = 0; i < S.edges.length; i += 3) { const a = S.edges[i] * 3, b = S.edges[i + 1] * 3; r = Math.max(r, Math.abs(Math.hypot(S.x[a] - S.x[b], S.x[a + 1] - S.x[b + 1], S.x[a + 2] - S.x[b + 2]) - S.edges[i + 2])); } return r; };
