// Мягкая бумага: раскрытая фигурка не растянута, не проходит сквозь себя, слушается руки и помнит, как её расправили.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sheet, step } from './paper.js';
import { MODELS } from './models.js';
import { POSES } from './poses.js';
import { soften, tick, grab, pack, unpack, strain } from './soft.js';
const opens = Object.keys(MODELS).filter(id => MODELS[id].steps?.some(s => s.soft)), at = (S, i) => [S.x[i * 3], S.x[i * 3 + 1], S.x[i * 3 + 2]];
const sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function hit(p, q, a, b, c) {   // насколько отрезок pq прошёл сквозь треугольник: глубина ближнего конца, 0 — не пересёк
  const n = cross(sub(b, a), sub(c, a)), L = Math.hypot(...n) || 1, d0 = dot(sub(p, a), n) / L, d1 = dot(sub(q, a), n) / L; if (d0 * d1 >= 0) return 0;
  const x = p.map((v, k) => v + (q[k] - v) * d0 / (d0 - d1)), in_ = [[a, b], [b, c], [c, a]].every(([u, w]) => dot(cross(sub(w, u), sub(x, u)), n) > 0); return in_ ? Math.min(Math.abs(d0), Math.abs(d1)) : 0;
}
function deepest(S) {
  const T = S.m.tris.map(t => t.slice(0, 3)), P = T.map(t => t.map(v => at(S, v))), box = P.map(t => [0, 1, 2].map(k => [Math.min(...t.map(q => q[k])), Math.max(...t.map(q => q[k]))])); let deep = 0;
  for (let i = 0; i < T.length; i++) for (let j = 0; j < T.length; j++) if (i !== j && !T[i].some(v => T[j].includes(v)) && !box[i].some(([a, b], k) => a > box[j][k][1] || b < box[j][k][0]))
    for (let k = 0; k < 3; k++) deep = Math.max(deep, hit(P[i][k], P[i][(k + 1) % 3], ...P[j]));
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
