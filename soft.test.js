// Мягкая бумага: раскрытая фигурка не растянута, не проходит сквозь себя, слушается руки и помнит, как её расправили.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sheet, step } from './paper.js';
import { MODELS } from './models.js';
import { POSES } from './poses.js';
import { soften, tick, grab, pack, unpack, strain, ease, ready, useCore } from './soft.js';
import { OF } from './softcore.js';
import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs';
const opens = Object.keys(MODELS).filter(id => MODELS[id].steps?.some(s => s.open && !s.puff)), at = (S, i) => [S.x[i * 3], S.x[i * 3 + 1], S.x[i * 3 + 2]];
const sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// насколько отрезок pq прошёл сквозь треугольник грани: глубина ближнего конца, но не больше, чем до края грани (rim)
function hit(p, q, a, b, c, rim) {
  const n = cross(sub(b, a), sub(c, a)), L = Math.hypot(...n) || 1, d0 = dot(sub(p, a), n) / L, d1 = dot(sub(q, a), n) / L; if (d0 * d1 >= 0) return 0;
  const x = p.map((v, k) => v + (q[k] - v) * d0 / (d0 - d1)), in_ = [[a, b], [b, c], [c, a]].every(([u, w]) => dot(cross(sub(w, u), sub(x, u)), n) > 0); if (!in_) return 0;
  const off = ([u, w]) => { const e = sub(w, u), t = Math.max(0, Math.min(1, dot(sub(x, u), e) / dot(e, e))); return Math.hypot(...x.map((v, k) => v - u[k] - e[k] * t)); };
  return Math.min(Math.abs(d0), Math.abs(d1), ...rim.map(off));
}
function deepest(S) {
  const T = S.m.tris.map(t => t.slice(0, 3)), P = T.map(t => t.map(v => at(S, v))), box = P.map(t => [0, 1, 2].map(k => [Math.min(...t.map(q => q[k])), Math.max(...t.map(q => q[k]))])); let deep = 0;
  const rims = S.st.facets.map((_, f) => S.bars.filter(([, , fs, edge]) => edge && fs.includes(f)).map(([a, b]) => [at(S, a), at(S, b)]));
  for (let i = 0; i < T.length; i++) for (let j = 0; j < T.length; j++) if (i !== j && !T[i].some(v => T[j].includes(v)) && !box[i].some(([a, b], k) => a > box[j][k][1] || b < box[j][k][0]))
    for (let k = 0; k < 3; k++) deep = Math.max(deep, hit(P[i][k], P[i][(k + 1) % 3], ...P[j], rims[S.m.tris[j][3]]));
  return deep;
}
const thin = S => { let lo = Infinity, hi = -Infinity; for (let i = 2; i < S.x.length; i += 3) { lo = Math.min(lo, S.x[i]); hi = Math.max(hi, S.x[i]); } return hi - lo; };
for (const id of opens) test(`${id}: раскрывается, тянется рукой, поза на полке та же`, () => {
  const st = MODELS[id].steps.reduce(step, sheet(MODELS[id].paper)), S = soften(st), flat = thin(S);
  for (let i = 0; i < 140; i++) tick(S);
  assert.ok(thin(S) > flat + 0.08, `плоская: ${flat.toFixed(3)} → ${thin(S).toFixed(3)}`); assert.ok(strain(S) < 0.01, `растянута на ${strain(S)}`); assert.ok(deepest(S) < 0.02, `сквозь себя на ${deepest(S)}`);
  assert.ok(unpack(st, POSES[id]), 'poses.js не от этой сетки: node qa/bake.mjs');
  const t = S.m.tris.reduce((a, b) => (at(S, b[0])[2] > at(S, a[0])[2] ? b : a)).slice(0, 3), was = at(S, t[0]); grab(S, t, [1, 0, 0]); S.hand.d = [1, 0, 0]; S.hand.o = [0, was[1], was[2] + 0.2];
  for (let i = 0; i < 40; i++) tick(S); S.hand = null; for (let i = 0; i < 40; i++) tick(S);
  assert.ok(Math.hypot(...sub(at(S, t[0]), was)) > 0.02, 'рука не сдвинула'); assert.ok(strain(S) < 0.02, `после руки растянута на ${strain(S)}`);
  const back = unpack(st, pack(S)); assert.ok(back && back.x.every((v, i) => Math.abs(v - S.x[i]) < 1e-3), 'поза не та');
});
// Рука тянет за концы фигурки в разные стороны — слои не проходят друг сквозь друга (Кирилл, 22.12: «хвост провалился через
// крыло»)
for (const id of opens) test(`${id}: рукой сквозь себя не протащить`, () => {
  const S = soften(MODELS[id].steps.reduce(step, sheet(MODELS[id].paper))); for (let i = 0; i < 120; i++) tick(S);
  const x0 = S.x.slice(), rest = S.hinges.map(h => h.rest), side = S.side.slice(), rods = S.rods.slice(), V = [...Array(S.n).keys()], end = (k, s) => V.reduce((a, b) => (s * x0[b * 3 + k] > s * x0[a * 3 + k] ? b : a));
  for (const v of new Set([end(0, 1), end(0, -1), end(1, 1), end(1, -1)])) { let gone = 0; for (const dir of [[0, 0, 1], [-0.7, 0.2, -0.6]]) {
    S.x.set(x0); S.v.fill(0); S.hinges.forEach((h, i) => { h.rest = rest[i]; }); S.side.set(side); S.rods = rods.slice(); S.at = null;
    const t = S.m.tris.find(q => q.slice(0, 3).includes(v)).slice(0, 3), d = dir[2] === 1 ? [1, 0, 0] : [0, 0, 1], a = at(S, v); grab(S, t, t.map(q => +(q === v))); S.hand.d = d;
    for (let i = 1; i <= 50; i++) { S.hand.o = a.map((q, k) => q + dir[k] * 0.3 * Math.min(1, i / 40) - d[k] * 5); tick(S); }
    gone = Math.max(gone, Math.hypot(...sub(at(S, v), a)));
    S.hand = null; for (let i = 0; i < 40; i++) tick(S);
    const deep = deepest(S); assert.ok(deep < 0.012, `вершина ${v} по ${dir}: сквозь себя на ${deep.toFixed(4)}`);
  } assert.ok(gone > 0.05, `вершину ${v} рука не сдвинула никуда`); }   // в одну из сторон бумага может упереться, но не в обе
});
// Рванул со всей силы — бумага упирается, а не сминается в комок (Кирилл, 23.12: чайка и кабуто разлетались иглами)
const bent = (S, h) => { const [a, b, p, q] = [h.a, h.b, h.p, h.q].map(v => at(S, v)), e = sub(b, a); return dot(cross(e, sub(p, a)), cross(sub(q, a), e)) < 0; };   // согнуто больше чем на 90°
for (const id of ['gull', 'kabuto', 'frog', 'dart']) test(`${id}: рывками не смять`, () => {
  const S = soften(MODELS[id].steps.reduce(step, sheet(MODELS[id].paper))); for (let i = 0; i < 110; i++) tick(S);
  let seed = 1; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, unit = a => a.map(v => v / Math.hypot(...a));
  for (let g = 0; g < 4; g++) {   // как мышью: глаз над столом, луч мечется в стороны
    const z = rnd() * 6.283, eye = [3 * Math.cos(z), 3 * Math.sin(z), 1.2 + rnd() * 2], t = S.m.tris[Math.floor(rnd() * S.m.tris.length)].slice(0, 3), a = at(S, t[0]), side = unit(cross(sub(a, eye), [0, 0, 1])), up = unit(cross(side, sub(a, eye)));
    grab(S, t, [1 / 3, 1 / 3, 1 / 3]); let x = 0, y = 0, X = 0, Y = 0;
    for (let i = 0; i < 70; i++) {
      if (i % 14 === 0) { const w = rnd() * 6.283, r = 0.3 + rnd() * 1.4; X = r * Math.cos(w); Y = r * Math.sin(w); } x += (X - x) * 0.35; y += (Y - y) * 0.35;
      S.hand.o = eye; S.hand.d = unit(sub(a.map((q, k) => q + side[k] * x + up[k] * y), eye)); tick(S); assert.ok(S.x.every(q => Math.abs(q) < 4), `рывок ${g + 1}: разлетелась`);
    }
    S.hand = null; for (let i = 0; i < 30; i++) tick(S);
  }
  for (let i = 0; i < 60; i++) tick(S);
  const n = S.hinges.filter(h => !h.seam && bent(S, h)).length; assert.ok(n < 4, `смято рёбер ${n}`); assert.ok(strain(S) < 0.02, `растянута на ${strain(S)}`);
});
// Крылья расправляются у сжатого корпуса, а не он распластывается под ними (Кирилл, 23.12: «дарт разложился не в дарт»)
for (const [id, k] of [['dart', 4], ['glider', 5], ['fighter', 4]]) test(`${id}: корпус остаётся сложен`, () => {
  const S = soften(MODELS[id].steps.reduce(step, sheet(MODELS[id].paper))); for (let i = 0; i < 160; i++) tick(S);
  const h = S.hinges.filter(h => h.seam && h.fold === k); assert.ok(h.length && h.every(h => bent(S, h)), 'корпус распластался');
});

// Две записи одного решателя: soft.js и qa/soft.c. Меняешь одну — меняй и другую, потом node qa/wasm.mjs
test('WebAssembly считает то же, что JS, до бита', async () => {
  assert.equal(OF, createHash('sha256').update(readFileSync(new URL('qa/soft.c', import.meta.url))).digest('hex'), 'softcore.js не из этого soft.c: node qa/wasm.mjs');
  assert.ok(await ready, 'WebAssembly не загрузился');
  try {
    for (const id of ['dog', 'dart', 'crane']) for (const free of [false, true]) {
      const st = MODELS[id].steps.reduce(step, sheet(MODELS[id].paper)), pair = [0, 1].map(() => soften(st));
      for (let i = 0; i < 70; i++) {
        if (free && i === 5) pair.forEach(S => ease(S));   // на ходу: память обязана перечитаться
        if (i === 30) pair.forEach(S => { const h = grab(S, S.m.tris[S.m.tris.length >> 1].slice(0, 3), [0.3, 0.3, 0.4]); h.o = [0.4, -0.2, 3]; h.d = [0.05, 0.1, -0.99]; });
        if (i > 30 && i < 55) pair.forEach(S => { S.hand.o = [0.4 + (i - 30) * 0.02, -0.2 + (i - 30) * 0.01, 3]; });
        if (i === 55) pair.forEach(S => { S.hand = null; });
        pair.forEach((S, k) => { useCore(!!k); tick(S); });
        for (const k of ['x', 'v', 'pairs', 'rods', 'side']) assert.ok(Buffer.from(pair[0][k].buffer, pair[0][k].byteOffset, pair[0][k].byteLength).equals(Buffer.from(pair[1][k].buffer, pair[1][k].byteOffset, pair[1][k].byteLength)), `${id}: ${k} разошлись на кадре ${i}`);
      }
    }
  } finally { useCore(true); }
});
