// Бумага одной сеткой: стержни по рёбрам держат длину, шарниры на складках держат угол.
// Модель bar-and-hinge из Origami Simulator (A. Ghassaei, E. Demaine, N. Gershenfeld, 7OSME 2018; MIT,
// ref/origami-simulator/LICENSE-OrigamiSimulator.txt), решается позиционной динамикой (PBD, Müller et al. 2007). Лист нигде не режется:
// у соседних треугольников общие вершины.

// Жёсткость складок и граней за проход, инерция (0: бумагу ведёт рука, разгоняться ей нечем), проходов за кадр,
// предел сдвига вершины за проход, хватка руки, прижим слоёв стопки.
export const OPT = { crease: 0.02, panel: 0.03, damping: 0, iters: 30, maxMove: 0.01, pull: 0.95, press: 1 };

// Треугольники листа → модель: узлы, стержни по всем рёбрам, шарниры на внутренних рёбрах.
// g = { pts — точки листа, faces — треугольники против часовой, edges — складки {i, j, as, angle} }.
// Знак угла: долина (+) поднимает лист к лицевой стороне (+z).
export function sheet(g, o = OPT) {
  const tris = g.faces;
  const n = g.pts.length, x0 = new Float64Array(n * 3);
  g.pts.forEach((p, i) => { x0[i * 3] = p[0]; x0[i * 3 + 1] = p[1]; });
  const info = new Map(g.edges.map(e => [Math.min(e.i, e.j) + ',' + Math.max(e.i, e.j), e]));
  const half = new Map();                                       // "a,b" → [треугольник, противолежащая вершина]
  tris.forEach((t, f) => t.forEach((a, k) => half.set(a + ',' + t[(k + 1) % 3], [f, t[(k + 2) % 3]])));
  const beams = [], creases = [], L = (i, j) => Math.hypot(x0[i * 3] - x0[j * 3], x0[i * 3 + 1] - x0[j * 3 + 1]);
  for (const [key, [, w1]] of half) {
    const [a, b] = key.split(',').map(Number);
    if (half.has(b + ',' + a) && a > b) continue;              // каждое ребро один раз
    beams.push({ i: a, j: b, l: L(a, b) });
    const other = half.get(b + ',' + a); if (!other) continue;   // край листа
    const e = info.get(Math.min(a, b) + ',' + Math.max(a, b));
    const as = e ? e.as : 'F', target = e && (as === 'M' || as === 'V') ? e.angle : 0;
    creases.push({ a, b, w1, w2: other[1], as, target, k: as === 'F' ? o.panel : o.crease, th: 0 });
  }
  return { n, x0, x: Float64Array.from(x0), v: new Float64Array(n * 3), tris, beams, creases, percent: 0,
    fixed: new Uint8Array(n), iters: o.iters, damping: o.damping, maxMove: o.maxMove, guide: null, pull: o.pull, stack: null, press: o.press };
}

// Сетка из paper.mesh: вершины в координатах листа, треугольники против часовой; рёбра между гранями — складки.
export function fromMesh(m, o = OPT) {
  const face = new Map(); m.tris.forEach(([p, q, r, fi]) => { for (const [u, v] of [[p, q], [q, r], [r, p]]) face.set(u + ',' + v, fi); });
  const edges = [];
  for (const [key, fi] of face) { const [u, v] = key.split(',').map(Number), fj = face.get(v + ',' + u); if (fj !== undefined && fj !== fi && u < v) edges.push({ i: u, j: v, as: 'M', angle: 0 }); }
  return sheet({ pts: m.verts, faces: m.tris.map(t => t.slice(0, 3)), edges }, o);
}

// Целевые углы складок (Map "u,v" → угол, слева от u→v — первая грань шарнира).
export function setTargets(S, angles) {
  for (const c of S.creases) c.target = angles.get(c.a + ',' + c.b) ?? -(angles.get(c.b + ',' + c.a) ?? 0);
  S.percent = 1;
}

// Шарнир: угол θ между гранями (a,b,w1) слева и (b,a,w2) справа от ребра a→b и градиенты θ по четырём вершинам
// (формулы bar-and-hinge, как в Origami Simulator: вершина крыла — n/h, вершины ребра — по правилу рычага).
const G = new Float64Array(12);
export function hingeAt(x, c) {
  const a = c.a * 3, b = c.b * 3, p = c.w1 * 3, q = c.w2 * 3;
  const ex = x[b] - x[a], ey = x[b + 1] - x[a + 1], ez = x[b + 2] - x[a + 2], el = Math.hypot(ex, ey, ez);
  if (el < 1e-12) return null;
  const ux = ex / el, uy = ey / el, uz = ez / el;
  const arm = (w, out) => {
    const px = x[w] - x[a], py = x[w + 1] - x[a + 1], pz = x[w + 2] - x[a + 2], t = px * ux + py * uy + pz * uz;
    const hx = px - t * ux, hy = py - t * uy, hz = pz - t * uz, h = Math.hypot(hx, hy, hz);
    out.push(h, t / el); return [hx, hy, hz];
  };
  const m = [], r1 = arm(p, m), r2 = arm(q, m), [h1, c1, h2, c2] = m;
  if (h1 < 1e-4 * el || h2 < 1e-4 * el) return null;           // треугольник выродился — угол не определён
  // n1 = ê × r1 / h1 (грань слева), n2 = r2 × ê / h2 (грань справа) — обе +z, пока лист плоский
  const n1 = [(uy * r1[2] - uz * r1[1]) / h1, (uz * r1[0] - ux * r1[2]) / h1, (ux * r1[1] - uy * r1[0]) / h1];
  const n2 = [(r2[1] * uz - r2[2] * uy) / h2, (r2[2] * ux - r2[0] * uz) / h2, (r2[0] * uy - r2[1] * ux) / h2];
  const cx = n1[1] * uz - n1[2] * uy, cy = n1[2] * ux - n1[0] * uz, cz = n1[0] * uy - n1[1] * ux;
  c.th = Math.atan2(cx * n2[0] + cy * n2[1] + cz * n2[2], n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]);
  for (let k = 0; k < 3; k++) {
    const g1 = n1[k] / h1, g2 = n2[k] / h2;
    G[k] = -((1 - c1) * g1 + (1 - c2) * g2); G[3 + k] = -(c1 * g1 + c2 * g2); G[6 + k] = g1; G[9 + k] = g2;
  }
  return G;
}

// Кадр: инерция с затуханием, затем iters проходов Гаусса–Зейделя по стержням (длина) и шарнирам (угол) — PBD.
export function step(S, frames = 1) {
  const { x, v, beams, creases, n } = S, held = S.guide?.held ?? S.fixed, w = i => held[i] ? 0 : 1;
  const old = Float64Array.from(x);
  for (let fr = 0; fr < frames; fr++) {
    old.set(x);
    for (let i = 0; i < n * 3; i++) {
      if (held[i / 3 | 0]) { if (S.guide) x[i] = S.guide[i]; continue; }   // рука держит точно
      x[i] += (v[i] *= S.damping);
      if (S.guide) x[i] += S.pull * S.guide.pull[i / 3 | 0] * (S.guide[i] - x[i]);
    }
    for (let it = 0; it < S.iters; it++) {
      for (const { i, j, l } of beams) {
        const wi = w(i), wj = w(j); if (!wi && !wj) continue;
        const dx = x[j * 3] - x[i * 3], dy = x[j * 3 + 1] - x[i * 3 + 1], dz = x[j * 3 + 2] - x[i * 3 + 2], len = Math.hypot(dx, dy, dz) || 1e-12;
        const s = (len - l) / len / (wi + wj);
        x[i * 3] += wi * s * dx; x[i * 3 + 1] += wi * s * dy; x[i * 3 + 2] += wi * s * dz;
        x[j * 3] -= wj * s * dx; x[j * 3 + 1] -= wj * s * dy; x[j * 3 + 2] -= wj * s * dz;
      }
      if (S.stack) for (const [p, a, b, c, wa, wb, wc] of S.stack) {      // слои стопки прижаты друг к другу
        const den = 1 + wa * wa + wb * wb + wc * wc;
        for (let k = 0; k < 3; k++) {
          const d = (x[p * 3 + k] - wa * x[a * 3 + k] - wb * x[b * 3 + k] - wc * x[c * 3 + k]) / den * S.press;
          x[p * 3 + k] -= d; x[a * 3 + k] += wa * d; x[b * 3 + k] += wb * d; x[c * 3 + k] += wc * d;
        }
      }
      for (const c of creases) {
        if (held[c.a] && held[c.b] && held[c.w1] && held[c.w2]) continue;
        const g = hingeAt(x, c); if (!g) continue;
        const ids = [c.a, c.b, c.w1, c.w2]; let den = 0;
        for (let k = 0; k < 4; k++) den += w(ids[k]) * (g[k * 3] ** 2 + g[k * 3 + 1] ** 2 + g[k * 3 + 2] ** 2);
        if (den < 1e-12) continue;
        let lam = -c.k * turn(c.th - c.target * S.percent) / den, big = 0;
        for (let k = 0; k < 4; k++) big = Math.max(big, w(ids[k]) * Math.abs(lam) * Math.hypot(g[k * 3], g[k * 3 + 1], g[k * 3 + 2]));
        if (big > S.maxMove) lam *= S.maxMove / big;               // за проход вершина сдвигается не дальше maxMove
        for (let k = 0; k < 4; k++) { const wk = w(ids[k]) * lam, o = ids[k] * 3; x[o] += wk * g[k * 3]; x[o + 1] += wk * g[k * 3 + 1]; x[o + 2] += wk * g[k * 3 + 2]; }
      }
    }
    for (let i = 0; i < n * 3; i++) v[i] = x[i] - old[i];
  }
}

// Разница углов по кратчайшему пути: ±π — одно и то же положение, по какую сторону лёг слой, решает рука.
export const turn = d => Math.atan2(Math.sin(d), Math.cos(d));

// Насколько лист растянут: худшая относительная деформация стержня.
export const strain = S => Math.max(...S.beams.map(({ i, j, l }) => Math.abs(Math.hypot(S.x[j * 3] - S.x[i * 3], S.x[j * 3 + 1] - S.x[i * 3 + 1], S.x[j * 3 + 2] - S.x[i * 3 + 2]) / l - 1)));

// Перенос позиций на новую сетку того же листа (после нового сгиба грани мельче): каждая новая вершина
// берётся барицентрически из старого треугольника, в котором лежит (в координатах листа).
export function resample(m0, x0, m1) {
  const out = new Float64Array(m1.verts.length * 3);
  m1.verts.forEach((p, v) => {
    let best = null, bd = Infinity;
    for (const [a, b, c] of m0.tris) {
      const A = m0.verts[a], B = m0.verts[b], C = m0.verts[c];
      const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      const l1 = ((B[1] - C[1]) * (p[0] - C[0]) + (C[0] - B[0]) * (p[1] - C[1])) / d;
      const l2 = ((C[1] - A[1]) * (p[0] - C[0]) + (A[0] - C[0]) * (p[1] - C[1])) / d, l3 = 1 - l1 - l2;
      const miss = Math.max(0, -l1, -l2, -l3);
      if (miss < bd) { bd = miss; best = [a, b, c, l1, l2, l3]; if (!miss) break; }
    }
    const [a, b, c, l1, l2, l3] = best;
    for (let k = 0; k < 3; k++) out[v * 3 + k] = l1 * x0[a * 3 + k] + l2 * x0[b * 3 + k] + l3 * x0[c * 3 + k];
  });
  return out;
}
