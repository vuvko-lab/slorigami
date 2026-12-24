// Мягкая бумага для расправления: лист режется мельче граней и гнётся, складки держат угол как пружины и «запоминают»,
// куда их отогнули, слои упираются друг в друга. Решатель — XPBD мелкими шагами (Macklin и др., 2016 и 2019).
// Складывают лист по-прежнему жёсткие грани (paper.js, sim.js); сюда он приходит уже сложенным.
import { mesh, guide, creaseAngles } from './paper.js';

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
    let e = -1, L = h; for (const k of E.keys()) { const d = len(Math.floor(k / 65536), k % 65536); if (d > L + 1e-9) { L = d; e = k; } }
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
  const angle = creaseAngles(st, st, m), left = new Map(), fold = (a, b) => { const A = new Set(F[a].hinges), B = new Set(F[b].hinges); return Math.max(-1, ...[...A].filter(k => !B.has(k)), ...[...B].filter(k => !A.has(k))); };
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
    const ls = m.owners[v].map(g => F[g].layer - F[f].layer);
    lay[v * F.length + f] = Math.min(...ls.map(Math.abs)); side[v * F.length + f] = ls.every(d => d > 0) ? up[f] : ls.every(d => d < 0) ? -up[f] : 0;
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
  const { x, m, n, side, lay, up, nf, own, o, high } = S, T = m.tris, r = o.near, c = 0.15, grid = new Map(), cell = (a, b, d) => ((a + 64) * 128 + b + 64) * 128 + d + 64, W = new Float64Array(nf), D = new Float64Array(nf), hit = new Int32Array(nf).fill(-1), fs = [], keep = [];
  T.forEach((t, i) => {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const a = x[t[0] * 3 + k], b = x[t[1] * 3 + k], d = x[t[2] * 3 + k]; lo[k] = Math.floor((Math.min(a, b, d) - r) / c); hi[k] = Math.floor((Math.max(a, b, d) + r) / c); }
    for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let d = lo[2]; d <= hi[2]; d++) { const e = cell(a, b, d), l = grid.get(e); if (l) l.push(i); else grid.set(e, [i]); }
  });
  const pairs = [], inside = i => Math.min(B[0] * high[i * 3], B[1] * high[i * 3 + 1], B[2] * high[i * 3 + 2]);
  for (let v = 0; v < n; v++) {
    const X = x[v * 3], Y = x[v * 3 + 1], Z = x[v * 3 + 2], l = grid.get(cell(Math.floor(X / c), Math.floor(Y / c), Math.floor(Z / c)));
    if (!l) continue;
    fs.length = 0; const mine = own[v];
    for (const i of l) {
      const f = T[i][3]; if (mine.has(f) || !bary(x, X, Y, Z, T[i][0], T[i][1], T[i][2])) continue;
      const w = inside(i), dist = B[3];
      if (Math.abs(dist) > r || w < -r || (hit[f] === v && w <= W[f])) continue;
      if (hit[f] !== v) { hit[f] = v; fs.push(f); }
      W[f] = w; D[f] = dist;
    }
    for (const f of fs) { const e = v * nf + f; if ((!side[e] && Math.abs(D[f]) > 1e-3) || ((S.first ? W[f] > 0 : W[f] < -o.hold) && Math.abs(D[f]) > 4e-3)) side[e] = Math.sign(D[f]); }
    // держат ближние слои сверху и снизу, дальние за ними удержатся сами; первыми — те, за которые вершина уже зашла
    keep.length = 0;
    for (const dir of [1, -1]) for (let q = 0; q < 3; q++) {
      let best = -1, min = Infinity;
      for (const f of fs) { const e = v * nf + f, d = Math.max(0, side[e] * D[f]) + 2e-5 * lay[e] + (W[f] < 0 ? -W[f] : 0); if (side[e] * up[f] === dir && d < min && !keep.includes(f)) { min = d; best = f; } }
      if (best < 0) break; keep.push(best);
    }
    for (const i of l) {
      const t = T[i], f = t[3], s = side[v * nf + f]; if (!s || !keep.includes(f) || !bary(x, X, Y, Z, t[0], t[1], t[2])) continue;
      if (inside(i) > -r / 2 && Math.abs(B[3]) <= r) pairs.push(v, t[0], t[1], t[2], s, i);
    }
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
function crossings(S) {
  const { x, bars, st, up, o, m } = S, F = st.facets, r = o.near, c = 0.1, grid = new Map(), old = new Map(), out = [], N = bars.length, seen = new Int32Array(N).fill(-1), box = new Float64Array(N * 6), N3 = new Float64Array(m.tris.length * 3);
  m.tris.forEach((t, i) => { if (bary(x, 0, 0, 0, t[0], t[1], t[2])) N3.set(B.subarray(4, 7), i * 3); });
  // прошлые нормали и стороны — из рабочего массива: за кадры они могли повернуться
  for (let i = 0; i < S.rods.length; i += 9) old.set(S.rods[i + 8], S.rods.subarray(i + 4, i + 8));
  bars.forEach(([a, b], i) => { for (let k = 0; k < 3; k++) { box[i * 6 + k] = Math.min(x[a * 3 + k], x[b * 3 + k]) - r * 0.35; box[i * 6 + 3 + k] = Math.max(x[a * 3 + k], x[b * 3 + k]) + r * 0.35; } });
  for (let i = 0; i < N; i++) {
    const [a, b, fa, edge, ti] = bars[i], q = i * 6;
    for (let p = Math.floor(box[q] / c); p <= Math.floor(box[q + 3] / c); p++) for (let g = Math.floor(box[q + 1] / c); g <= Math.floor(box[q + 4] / c); g++) for (let h = Math.floor(box[q + 2] / c); h <= Math.floor(box[q + 5] / c); h++) {
      const e = ((p + 64) * 128 + g + 64) * 128 + h + 64, l = grid.get(e); if (!l) { grid.set(e, [i]); continue; }
      for (const j of l) {
        if (seen[j] === i) continue; seen[j] = i; const w = j * 6;
        if (box[q] > box[w + 3] || box[w] > box[q + 3] || box[q + 1] > box[w + 4] || box[w + 1] > box[q + 4] || box[q + 2] > box[w + 5] || box[w + 2] > box[q + 5]) continue;
        const [k, d, fb, rim, tj] = bars[j]; if (!edge && !rim) continue;
        if (a === k || a === d || b === k || b === d || fa.some(f => fb.includes(f)) || !rod(x, a, b, k, d)) continue;
        if (R[0] < -0.3 || R[0] > 1.3 || R[1] < -0.3 || R[1] > 1.3 || Math.abs(R[2]) > r * 0.7) continue;
        if (!(edge && rim) && Math.abs(N3[ti * 3] * N3[tj * 3] + N3[ti * 3 + 1] * N3[tj * 3 + 1] + N3[ti * 3 + 2] * N3[tj * 3 + 2]) > 0.94) continue;
        const key = i * N + j, was = old.get(key); let sg = 0;
        if (was) sg = was[3] * Math.sign(was[0] * R[3] + was[1] * R[4] + was[2] * R[5]);
        else if (Math.abs(R[2]) > 1e-3) sg = Math.sign(R[2]);
        else {   // лежат вплотную: кто выше, говорит порядок слоёв
          const la = fa.map(f => F[f].layer), lb = fb.map(f => F[f].layer), over = Math.min(...la) > Math.max(...lb) ? 1 : Math.max(...la) < Math.min(...lb) ? -1 : 0, t = S.face[fa[0]];
          if (over && bary(x, 0, 0, 0, t[0], t[1], t[2])) sg = over * up[fa[0]] * Math.sign(B[4] * R[3] + B[5] * R[4] + B[6] * R[5]);
        }
        if (sg) out.push(a, b, k, d, R[3], R[4], R[5], sg, key);
      }
      l.push(i);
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
  if (far > o.near / 3) contacts(S);
  const P = S.pairs, Q = S.rods;
  if (S.calm > 90 && !S.hand) return void v.fill(0);   // улеглась — спит
  S.calm = S.hand || S.opening < 1 ? 0 : S.calm + 1; const damp = o.damp * Math.max(0, 1 - S.calm / 60);   // отпустили — за секунду успокаивается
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
      const lam = -e / (den + 1 / ((S.opening < 1 && c.to !== undefined ? o.open : c.k) * dt * dt)), ids = [c.a, c.b, c.p, c.q];
      for (let k = 0; k < 4; k++) { const i = ids[k] * 3; x[i] += lam * G[k * 3]; x[i + 1] += lam * G[k * 3 + 1]; x[i + 2] += lam * G[k * 3 + 2]; }
    }
    if (S.hand) pull(S);
    let bad = 0;
    for (let it = 0; it < 2 && (!it || bad > o.gap + o.slip); it++) {   // второй проход — когда слои продавлены
      for (let i = 0; i < P.length; i += 6) {
        const q = P[i] * 3, h = P[i + 5] * 3; if (!bary(x, x[q], x[q + 1], x[q + 2], P[i + 1], P[i + 2], P[i + 3])) continue;
        const sg = P[i + 4]; let d = o.gap - sg * B[3]; if (d <= 0) continue;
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
        const k = Q[i + 7] * d / ((1 - u) ** 2 + u * u + (1 - t) ** 2 + t * t);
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
    const e = Float64Array.from(w, (_, i) => { if (!c) return Math.hypot(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]); const p = [was[i * 3] - c[0], was[i * 3 + 1] - c[1], was[i * 3 + 2] - c[2]]; return Math.hypot(d[i * 3] - u[0] - om[1] * p[2] + om[2] * p[1], d[i * 3 + 1] - u[1] - om[2] * p[0] + om[0] * p[2], d[i * 3 + 2] - u[2] - om[0] * p[1] + om[1] * p[0]); });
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
  const a = (p[0] - O[0]) * d[0] + (p[1] - O[1]) * d[1] + (p[2] - O[2]) * d[2], g = [0, 1, 2].map(k => O[k] + a * d[k] - p[k]), q = Math.min(1, S.hand.k * S.o.pull / (Math.hypot(...g) || 1));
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
