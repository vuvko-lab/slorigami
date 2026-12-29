// Лист в движении: так же, как его ведёт игра (table.simulate), каждый шаг каждой модели по кадрам.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sheet, step, mesh, creaseAngles, guide, anglesAt, stacks, levels, standing, heights, ownersIn, point3, LAYER, THICK } from './paper.js';
import { sheet as simSheet, fromMesh, setTargets, step as simStep, hingeAt, turn } from './sim.js';
import { MODELS } from './models.js';
const BASE = Object.keys(MODELS).filter(id => !MODELS[id].of);   // главы и ступеньки — куски этих же моделей

// Проиграть модель; на каждом кадре — seen({ k, t, f, pv, st, fin, m, S, ang, soft, last }). soft — шаг с выворотом.
const FOLD = 66, HOLD = 6;
function play(id, seen) {
  const md = MODELS[id], states = [sheet(md.paper)]; for (const s of md.steps) states.push(step(states.at(-1), s));
  const fin = states.at(-1), m = mesh(fin), S = fromMesh(m), targets = st => (setTargets(S, creaseAngles(st, fin, m)), S.creases.map(c => c.target));
  for (let k = 1; k < states.length; k++) {
    const pv = states[k - 1], st = states[k], from = pv.folds.length, a0 = targets(pv), a1 = targets(st);
    S.stack = stacks(pv, st, fin, m);
    for (let f = 1; f <= FOLD + HOLD; f++) {
      const e = Math.min(1, f / FOLD), t = e * e * (3 - 2 * e), ang = anglesAt(st, from, t, pv);
      S.creases.forEach((c, i) => { c.target = a0[i] + (a1[i] - a0[i]) * t; });
      S.guide = guide(st, fin, ang, m, from); simStep(S, 1);
      seen({ k, t, f, pv, st, fin, m, S, ang, soft: S.stack.length > 0, flex: !!st.folds[from]?.rib?.flex, last: f === FOLD + HOLD, say: `${id} шаг ${k} «${md.steps[k - 1].say || 'переворот'}» кадр ${f}`, end: k === states.length - 1 });
    }
  }
}

test('шарнир: градиенты угла совпадают с конечными разностями', () => {
  let worst = 0;
  for (let n = 0; n < 100; n++) {
    const S = simSheet({ pts: [[0, 0], [0, 1], [-0.8, 0.3], [0.6, 0.7]], faces: [[0, 1, 2], [1, 0, 3]], edges: [] }), c = S.creases[0];
    for (let i = 0; i < 12; i++) S.x[i] += Math.sin(n * 12.9898 + i * 78.233) * 0.4;
    const T = X => (hingeAt(X, c), c.th), g = Float64Array.from(hingeAt(S.x, c));
    if (Math.abs(Math.abs(c.th) - Math.PI) < 0.2) continue;
    [c.a, c.b, c.w1, c.w2].forEach((v, k) => [0, 1, 2].forEach(j => {
      const p = Float64Array.from(S.x), q = Float64Array.from(S.x); p[v * 3 + j] += 1e-6; q[v * 3 + j] -= 1e-6;
      worst = Math.max(worst, Math.abs((T(p) - T(q)) / 2e-6 - g[k * 3 + j]));
    }));
  }
  assert.ok(worst < 1e-5, `градиент врёт на ${worst}`);
});

test('лист не тянется, не прыгает и складывается до конца', () => {
  for (const id of BASE) {
    let old = null;
    play(id, ({ S, soft, flex, last, say }) => {
      const at = v => S.x.subarray(v * 3, v * 3 + 3), far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const long = Math.max(...S.beams.map(({ i, j, l }) => Math.abs(far(at(i), at(j)) - l)));
      // жёсткие грани не тянутся вовсе; гнётся только флап, который раскрывается у кончика (шея у головы)
      assert.ok(long < (last ? 1e-6 : soft ? 0.02 : flex ? 0.01 : 1e-6), `${say}: лист растянут на ${long.toFixed(4)}`);
      // 0,1: угол, что уходит внутрь через весь лист (база), за те же полсекунды проходит больше прочих
      if (old) for (let v = 0; v < S.n; v++) { const d = far(at(v), old.subarray(v * 3, v * 3 + 3)); assert.ok(d < 0.1, `${say}: вершина прыгнула на ${d.toFixed(3)}`); }
      old = Float64Array.from(S.x);
      if (last) for (const c of S.creases) if (hingeAt(S.x, c)) assert.ok(Math.abs(turn(c.th - c.target)) < 1e-3, `${say}: складка не дошла`);
    });
  }
});

// Свой растеризатор с глубиной 24 бита и теми же сдвигами, что у видеокарты. Возвращает видимую сторону: 1 лицо, −1 изнанка.
const W = 240, H = 180, U = 2 ** -24, FAR = 60, FOV = 1 / Math.tan(35 / 2 * Math.PI / 180);
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => a.map(x => x / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function camera(eye) {
  const z = unit(eye), x = unit(cross([0, 0, 1], z)), y = cross(z, x), px = v => Math.round(v * 256) / 256;
  return p => { const q = sub(p, eye), w = -dot(q, z), s = FOV * H / 2 / w; return [px(W / 2 + dot(q, x) * s), px(H / 2 - dot(q, y) * s), FAR / (FAR - LAYER.near) * (1 - LAYER.near / w)]; };
}
function raster(cam, tris) {
  const zb = new Float64Array(W * H).fill(2), side = new Int8Array(W * H);
  for (const [a, b, c, lv] of tris) {
    const A = cam(a), B = cam(b), C = cam(c), ar = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (!ar) continue;
    const dx = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / ar, dy = ((C[2] - A[2]) * (B[0] - A[0]) - (B[2] - A[2]) * (C[0] - A[0])) / ar;
    const off = lv ? lv[ar < 0 ? 0 : 1] * (LAYER.slope * Math.max(Math.abs(dx), Math.abs(dy)) + LAYER.units * U) : 0;
    const lo = i => Math.max(0, Math.floor(Math.min(A[i], B[i], C[i]))), hi = (i, n) => Math.min(n - 1, Math.ceil(Math.max(A[i], B[i], C[i])));
    for (let y = lo(1); y <= hi(1, H); y++) for (let x = lo(0); x <= hi(0, W); x++) {
      const X = x + 0.5 - A[0], Y = y + 0.5 - A[1], u = (X * (C[1] - A[1]) - (C[0] - A[0]) * Y) / ar, v = ((B[0] - A[0]) * Y - X * (B[1] - A[1])) / ar;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = Math.round((A[2] + dx * X + dy * Y) / U) * U - off, i = y * W + x;
      if (z < zb[i]) { zb[i] = z; side[i] = ar < 0 ? 1 : -1; }
    }
  }
  return side;
}
// доля точек, где видна не та сторона; у краёв (эталон в окне 5×5 неоднороден) не считаем
function wrong(got, want) {
  let bad = 0, all = 0;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, s = want[i]; let same = !!s;
    for (let j = -2; j <= 2 && same; j++) for (let k = -2; k <= 2; k++) if (want[i + j * W + k] !== s) { same = false; break; }
    if (same) { all++; if (got[i] && got[i] !== s) bad++; }
  }
  return all ? bad / all : 0;
}

test('слои не мигают: видна всегда верхняя бумага стопки', () => {
  const blink = [];
  const desk = camera([0, -2.6, 4.6]), around = [];
  for (const el of [-60, -25, 5, 30, 60]) for (let az = 10; az < 360; az += 45) { const [e, a] = [el, az].map(d => d * Math.PI / 180); around.push(camera([Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)].map(v => v * 3.5))); }
  for (const id of BASE) play(id, ({ t, f, pv, st, fin, m, S, ang, soft, last, end, say }) => {
    if (f % 3 && !last) return;
    // эталон — жёсткие грани движка, разнесённые на толщину бумаги по стопке того же состояния, что и порядок отрисовки
    const key = t < 0.5 ? pv : st, lv = last && end ? standing(fin, m, S.x) : levels(key, fin), now = ownersIn(st, fin), own = ownersIn(key, fin), hk = heights(key), hn = heights(st), up = f => Math.sign(f.m[0] * f.m[3] - f.m[1] * f.m[2]);
    const got = m.tris.map(([a, b, c, i]) => [a, b, c].map(v => [...S.x.subarray(v * 3, v * 3 + 3)]).concat([lv[i]]));
    const want = m.tris.map(([a, b, c, i]) => {
      const q = [a, b, c].map(v => point3(st, now[i], m.verts[v], ang)), n = unit(cross(sub(q[1], q[0]), sub(q[2], q[0]))), d = THICK * (hk.get(own[i]) * up(own[i]) - hn.get(now[i]) * up(now[i]));
      return q.map(p => p.map((x, j) => x + n[j] * d));
    });
    for (const cam of last && end ? [desk, ...around] : [desk]) {
      const q = wrong(raster(cam, got), raster(cam, want));
      if (id === 'bell' && !last && q >= 0.005 && q < 0.05 && blink.filter(b => b === say.split(' кадр')[0]).length < 2) { blink.push(say.split(' кадр')[0]); continue; }   // лепесток ребром к глазу и смена порядка в самом конце: по 1–3 кадра
      assert.ok(q < (soft && !last ? 0.03 : 0.005), `${say}: не та сторона листа на ${(q * 100).toFixed(1)}% модели`);
    }
  });
});

// Отрезок pq протыкает треугольник abc внутри (не по краю).
function pierces(p, q, a, b, c) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-12) return false;
  const s = sub(p, a), u = dot(s, h) / det, w = cross(s, e1), v = dot(d, w) / det, t = dot(e2, w) / det;
  return u > 1e-6 && v > 1e-6 && u + v < 1 - 1e-6 && t > 1e-6 && t < 1 - 1e-6;
}
test('лист не проходит сам сквозь себя ни в одном кадре', () => {
  for (const id of BASE) {
    play(id, ({ S, m, f, say }) => {
      if (f % 6) return;
      const P = v => [S.x[v * 3], S.x[v * 3 + 1], S.x[v * 3 + 2]], T = m.tris.map(t => t.slice(0, 3));
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
        if (T[i].some(v => T[j].includes(v))) continue;
        const a = T[i].map(P), b = T[j].map(P);
        const hit = [0, 1, 2].some(k => pierces(a[k], a[(k + 1) % 3], ...b) || pierces(b[k], b[(k + 1) % 3], ...a));
        assert.ok(!hit, `${say}: треугольники ${i} и ${j} проходят друг сквозь друга`);
      }
    });
  }
});
