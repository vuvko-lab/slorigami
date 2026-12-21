// Проба 20.12 для идеи «сложил — бросил»: как летит сложенный лист. В игру не подключена.
//   node qa/fly-probe.mjs      опыт из статьи и броски с 30 м, 5 м/с
// Твёрдое тело, силы по пластинам (стопка слоёв = одна пластина), масса — по всем слоям листа. Подъём, сопротивление,
// центр давления, присоединённая масса и вращательный подъём тонкой пластины — по измерениям: Li, Goodwill, Wang,
// Ristroph, J. Fluid Mech. 937 A6 (2022), формулы 4.7–4.15 и 5.1–5.6; поправка на удлинение и форму в плане — своя.
// Сверено: режимы полёта листка 15×5,1 см по месту центра масс — те же, что в опыте (первая таблица).
// Вбок (planar) самолёт держится насильно: без этого корпус разворачивает нос и самолёт кувыркается — боковая
// устойчивость своей поправкой не решена. Бумага не гнётся, ветра нет, броски наших моделей вживую не проверялись.
import { sheet, step, point3 } from '../paper.js';
import { MODELS } from '../models.js';
const RHO = 1.2, G = 9.81, PI = Math.PI;
const U = 0.2 / Math.SQRT2, SIGMA = 0.08;   // квадрат 20 см, 80 г/м²
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]); const unit = a => mul(a, 1 / (len(a) || 1));
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], out = (a, b) => a.map(x => b.map(y => x * y)), madd = (A, B, k = 1) => A.map((r, i) => r.map((v, j) => v + k * B[i][j]));
const mv = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)], mt = (m, v) => [0, 1, 2].map(j => m[0][j] * v[0] + m[1][j] * v[1] + m[2][j] * v[2]);
const inv = m => { const [a, b, c] = m, d = dot(a, cr(b, c)), r = [cr(b, c), cr(c, a), cr(a, b)]; return [0, 1, 2].map(i => [0, 1, 2].map(j => r[j][i] / d)); };
const inside = (P, x, n) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = dot(cr(add(P[(i + 1) % P.length], a, -1), add(x, a, -1)), n); if (Math.abs(c) < 1e-12) continue; if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } return true; };
// плоские многоугольники листа в 3D, метры
const faces = st => st.facets.map(f => ({ P: f.poly.map(p => mul(point3(st, f, p), U)), s: SIGMA }));
const normal = P => { let n = [0, 0, 0]; for (let i = 1; i + 1 < P.length; i++) n = add(n, cr(add(P[i], P[0], -1), add(P[i + 1], P[0], -1))); return n; };

function body(Fs, K = 5, points = []) {
  const F = Fs.map(f => { const v = normal(f.P); return { ...f, A: len(v) / 2, n: unit(v) }; }).filter(f => f.A > 1e-9);
  let M = 0, m1 = [0, 0, 0], m2 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const f of F) for (let i = 1; i + 1 < f.P.length; i++) { const t = [f.P[0], f.P[i], f.P[i + 1]], a = len(cr(add(t[1], t[0], -1), add(t[2], t[0], -1))) / 2 * f.s, s = add(add(t[0], t[1]), t[2]); M += a; m1 = add(m1, s, a / 3); m2 = madd(m2, t.reduce((q, x) => madd(q, out(x, x)), out(s, s)), a / 12); }
  for (const p of points) { M += p.m; m1 = add(m1, p.x, p.m); m2 = madd(m2, out(p.x, p.x), p.m); }
  const com = mul(m1, 1 / M); m2 = madd(m2, out(com, com), -M); const I = madd(I3.map(r => r.map(v => v * (m2[0][0] + m2[1][1] + m2[2][2]))), m2, -1);
  const plates = [];
  for (const f of F) {
    const off = dot(f.P[0], f.n); let pl = plates.find(p => { const k = dot(p.n, f.n); return Math.abs(k) > 0.9999 && Math.abs(p.off - Math.sign(k) * off) < 0.004; });
    if (!pl) plates.push(pl = { n: f.n, off, F: [], q: [] }); pl.F.push(f);
  }
  for (const pl of plates) {
    for (const f of pl.F) { const c = mul(f.P.reduce((a, b) => add(a, b)), 1 / f.P.length); f.P.forEach((a, i) => { const b = f.P[(i + 1) % f.P.length], u = mul(add(a, c, -1), 1 / K), v = mul(add(b, c, -1), 1 / K), w = len(cr(u, v)) / 2; if (w < 1e-12) return;
      for (let x = 0; x < K; x++) for (let y = 0; x + y < K; y++) for (const h of (x + y < K - 1 ? [1 / 3, 2 / 3] : [1 / 3])) { const p = add(add(c, u, x + h), v, y + h); pl.q.push({ x: add(p, com, -1), w: w / Math.max(1, pl.F.filter(g => inside(g.P, p, pl.n)).length) }); } }); }
    pl.A = pl.q.reduce((s, q) => s + q.w, 0); pl.c = mul(pl.q.reduce((s, q) => add(s, q.x, q.w), [0, 0, 0]), 1 / pl.A);
    pl.e1 = unit(cr(pl.n, Math.abs(pl.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])); pl.e2 = cr(pl.n, pl.e1);
    pl.J = pl.q.reduce((s, q) => { const a = cr(add(q.x, pl.c, -1), pl.n); return madd(s, out(a, a), q.w); }, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);   // сопротивление вращению
    // форма в плане для 36 направлений потока: средняя хорда, удлинение, центр давления при малых углах
    pl.dir = Array.from({ length: 36 }, (_, d) => {
      const a = d * PI / 18, t = add(mul(pl.e1, Math.cos(a)), pl.e2, Math.sin(a)), s = cr(pl.n, t), Q = pl.q.map(q => [dot(add(q.x, pl.c, -1), t), dot(add(q.x, pl.c, -1), s), q.w]);
      const hist = (k, B) => { const v = Q.map(q => q[k]), lo = Math.min(...v), hi = Math.max(...v), h = (hi - lo) / (B - 0.5 * (B > 1)), r = new Array(B).fill(0); for (const q of Q) r[Math.min(B - 1, Math.floor((q[k] - lo) / h))] += q[2] / h; return { r, lo, h, hi }; };
      const sp = hist(1, 14), ln = hist(0, 14), mac = sp.r.reduce((x, c) => x + c * c, 0) * sp.h / pl.A, b = sp.hi - sp.lo, AR = b * b / pl.A;
      let mx = 0, xj = 0; for (let i = 13; i >= 0; i--) { const b2 = ln.r[i] ** 2; if (b2 > mx) { xj += (b2 - mx) * (ln.lo + (i + 0.5) * ln.h); mx = b2; } } xj /= mx;
      const w = AR / (AR + 1); return { mac, AR, sh: w * mac / 4 + (1 - w) * xj };
    });
  }
  return { M, I, com, plates: plates.filter(p => p.A > 1e-5) };
}
const helm = AR => AR / (2 + Math.sqrt(AR * AR + 4)), H3 = helm(3), A0 = 14 * PI / 180, DEL = 6 * PI / 180;
// старт: нос в +x, верх в +z; nose и up — оси тела
function fly(B, nose, up, { v = 5, h = 1.6, pitch = 0, dt = 0.001, T = 60, heading = 0, bank = 0, every = 20, planar = false } = {}) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), W0 = [cp, 0, sp], W2 = [-sp, 0, cp], left = cr(up, nose), wl = cr(W2, W0), cb = Math.cos(bank), sb = Math.sin(bank), Wu = add(mul(W2, cb), wl, sb), Wl = cr(Wu, W0);
  let R = [0, 1, 2].map(i => [0, 1, 2].map(j => W0[i] * nose[j] + Wl[i] * left[j] + Wu[i] * up[j])), X = [0, 0, h], V = mul(nose, v), w = [0, 0, 0];   // V, w — в осях тела
  const pl = B.plates.map(p => { const c = Math.min(...p.dir.map(x => x.mac)), ar = p.A / (c * c), m = PI / 4 * RHO * p.A * c * ar / Math.hypot(1, ar); return { ...p, m, Ia: m * c * c / 32 }; });   // присоединённая масса
  const Iinv = inv(pl.reduce((s, p) => madd(madd(s, I3, p.Ia), out(p.n, p.n), -p.Ia), B.I)), Minv = inv(pl.reduce((s, p) => madd(s, out(p.n, p.n), p.m), I3.map(r => r.map(x => x * B.M))));
  const path = []; let t = 0, turns = 0, k = 0, gain = 0, Emin = Infinity;
  for (; t < T && X[2] > 0; t += dt, k++) {
    const g = mt(R, [0, 0, -G * B.M]); let F = g, Q = [0, 0, 0], al = 0, Am = 0;
    for (const p of pl) {
      const u = add(V, cr(w, p.c)), s = len(u); if (s < 1e-4) continue; const un = dot(u, p.n), ut = add(u, p.n, -un), st = len(ut), a = Math.atan2(Math.abs(un), st), td = st > 1e-6 ? mul(ut, 1 / st) : p.e1;
      const ang = Math.atan2(dot(td, p.e2), dot(td, p.e1)) / (PI / 18) + 36, i0 = Math.floor(ang), fr = ang - i0, d0 = p.dir[i0 % 36], d1 = p.dir[(i0 + 1) % 36], mix = q => d0[q] * (1 - fr) + d1[q] * fr, AR = mix('AR'), c = mix('mac'), sh = mix('sh');
      const f = (1 - Math.tanh((a - A0) / DEL)) / 2, kA = helm(AR) / H3, sa = Math.sin(a), CL = f * 5.2 * kA * sa + (1 - f) * 0.95 * Math.sin(2 * a), CD = f * (0.1 + 5 * kA * sa * sa) + (1 - f) * 1.9 * sa * sa;
      const q = 0.5 * RHO * p.A, sg = Math.sign(un) || 1, ud = mul(u, 1 / s), ld = unit(add(mul(p.n, -sg), ud, sg * dot(p.n, ud)));   // подъём ⊥ скорости, в сторону от набегающего потока
      const ax = cr(p.n, td), f1 = add(mul(ld, q * CL * s * s), ud, -q * CD * s * s), fr2 = mul(cr(ax, u), q * c * 1.1 * dot(w, ax));
      const x = f * sh * (1 - 3.5 / 0.3 * a * a) + (1 - f) * 0.2 * c * (1 - 2 * a / PI);
      F = add(add(F, f1), fr2); Q = add(Q, cr(p.c, add(f1, fr2))); Q = add(Q, cr(mul(td, x), mul(p.n, dot(f1, p.n))));
      Q = add(Q, mv(p.J, w), -0.5 * RHO * 1.9 * len(w) * 0.375 * c);                                            // вращение на месте (4.15)
      Q = add(Q, td, -0.5 * RHO * (f * 5.2 * kA + (1 - f) * 1.9) * s * dot(td, mv(p.J, td)) * dot(w, td));      // крен: у опускающегося крыла угол атаки больше
      if (p.A > Am) { Am = p.A; al = a; }
    }
    const dw = mv(Iinv, add(Q, cr(w, mv(B.I, w)), -1));
    let P = mul(V, B.M), aw = [0, 0, 0]; for (const p of pl) { P = add(P, p.n, p.m * dot(p.n, add(V, cr(w, p.c)))); aw = add(aw, p.n, p.m * dot(p.n, cr(dw, p.c))); }
    V = add(V, mv(Minv, add(add(F, cr(w, P), -1), aw, -1)), dt); w = add(w, dw, dt);
    if (planar) { V = add(V, left, -dot(V, left)); w = mul(left, dot(w, left)); }   // вбок держим: только вертикальная плоскость
    X = add(X, mv(R, V), dt); const r = mul(w, dt); R = R.map(q => add(q, cr(q, r))); R[0] = unit(R[0]); R[1] = unit(add(R[1], R[0], -dot(R[1], R[0]))); R[2] = cr(R[0], R[1]);
    turns += dt * dot(w, left); if (!Number.isFinite(X[0] + V[0])) return null;
    if (k % every === 0) path.push([X[0], X[2], X[1], al * 180 / PI, Math.asin(Math.max(-1, Math.min(1, dot(R[2], nose)))) * 180 / PI, t]);
  }
  return { dist: X[0], drift: X[1], t, turns: turns / (2 * PI), path };
}

const P = MODELS.plane.steps, D = Math.PI / 180, run = s => s.reduce((st, x) => st && step(st, x), sheet()), kite = P.slice(0, 2);
// самолёт: корешок x=0, крыло согнуто по линии x = keel
const plane = (pre, keel) => run([...pre, P[2], { ...P[3], to: [2 * keel - 0.3, 0] }, { ...P[4], to: [2 * keel - 0.3, 0] }, P[5]]);
// кромка: задние 12% несущей пластины отогнуты вверх на tail градусов
function bend(F, up, nose, tail) {
  const W = F.filter(f => Math.abs(dot(unit(cr(add(f.P[1], f.P[0], -1), add(f.P[2], f.P[0], -1))), up)) > 0.999), xs = W.flatMap(f => f.P.map(p => dot(p, nose))), x0 = Math.min(...xs), cut = x0 + (Math.max(...xs) - x0) * 0.12, z = dot(W[0].P[0], up), c = Math.cos(tail), s = Math.sin(tail), res = [];
  for (const f of F) { if (!W.includes(f)) { res.push(f); continue; }
    const half = sg => { const r = []; f.P.forEach((a, i) => { const b = f.P[(i + 1) % f.P.length], da = sg * (dot(a, nose) - cut), db = sg * (dot(b, nose) - cut); if (da >= 0) r.push(a); if (da * db < 0) r.push(add(a, add(b, a, -1), da / (da - db))); }); return r; };
    const A = half(1), B = half(-1); if (A.length > 2) res.push({ ...f, P: A }); if (B.length > 2) res.push({ ...f, P: B.map(p => { const d = cut - dot(p, nose), q = add(p, nose, d); return add(add(q, nose, -d * c), up, d * s); }) }); }
  return res;
}
function ready(st, { tail = 0, K = 5, planar = false } = {}) {
  const F = faces(st), B0 = body(F, K), cand = [];
  for (const p of [...B0.plates].sort((a, b) => b.A - a.A).slice(0, 2)) for (const sg of [1, -1]) { const up = mul(p.n, sg); let d = mul(p.c, -1); d = add(d, up, -dot(d, up)); const nose = Math.hypot(...d) > 1e-4 ? unit(d) : p.e1; cand.push({ up, nose }); }
  let best = null; for (const c of cand) { const B = tail ? body(bend(F, c.up, c.nose, tail * D), K) : B0, r = fly(B, c.nose, c.up, { v: 5, h: 1.6, pitch: 0.05, planar }); if (r && (!best || r.dist > best.d)) best = { ...c, B, d: r.dist }; }
  return best;
}
const mode = r => { const q = r.path.slice(-Math.max(10, Math.floor(r.path.length * 0.5))), p = q.map(x => x[4]), sw = Math.max(...p) - Math.min(...p), gl = (q.at(-1)[0] - q[0][0]) / Math.max(1e-6, q[0][1] - q.at(-1)[1]); return (Math.abs(r.turns) > 1.5 ? `кувырок ${Math.abs(r.turns).toFixed(0)} об.` : sw > 60 ? 'болтает' : sw > 15 ? 'скачки' : Math.abs(gl) < 0.8 ? 'падает' : gl < 1.6 ? 'пикирует' : 'планирует'); };

console.log('листок 15×5,1 см, 0,59 г, утяжелён спереди:');
const c = 0.051, b = 0.15, m = 0.59e-3, flat = [{ P: [[-c / 2, -b / 2, 0], [c / 2, -b / 2, 0], [c / 2, b / 2, 0], [-c / 2, b / 2, 0]], s: m / (b * c) }];
for (const [e, want] of [[0, 'кувырок'], [0.08, 'кувырок'], [0.14, 'скачки'], [0.24, 'планирует'], [0.31, 'пике']]) {
  const mt = m * e / (0.5 - e), B = body(flat, 6, e ? [-1, 1].map(s => ({ m: mt / 2, x: [c / 2, s * 0.045, 0] })) : []);
  const r = fly(B, [1, 0, 0], [0, 0, 1], { v: 1.5, h: 12, pitch: 0.3, dt: 0.0005, every: 10 }), p = r.path.slice(-Math.floor(r.path.length * 0.4)), al = p.reduce((s, q) => s + q[3], 0) / p.length;
  console.log(`  центр масс впереди на ${e.toFixed(2)} хорды: опыт — ${want.padEnd(10)} расчёт — ${mode(r)}, угол атаки ${al.toFixed(0)}°`);
}
console.log('наши модели, кромка — задние 12 % крыла вверх:');
const O = { v: 5, pitch: 0.05, h: 30, T: 120, planar: true };
for (const [n, st, tails] of [['самолёт из рецепта, киль 2,8 см', plane(kite, 0.2), [0, 5, 10, 15]], ['крылья шире, киль 1,4 см', plane(kite, 0.1), [0, 5, 10, 15]], ['крылья уже, киль 3,5 см', plane(kite, 0.25), [0, 5, 10, 15]],
  ['тупой нос, киль 1,7 см', plane([{ from: [0, 1], to: [0, 0] }, ...kite], 0.12), [0, 5, 10, 15]], ['стакан', run(MODELS.cup.steps), [0]], ['пёс', run(MODELS.dog.steps), [0]], ['кот', run(MODELS.cat.steps), [0]], ['журавлик', run(MODELS.crane.steps), [0]]])
  console.log(`  ${n.padEnd(32)}` + tails.map(tail => { const b = ready(st, { tail, planar: true }), r = fly(b.B, b.nose, b.up, O); return `${tail}°: ${Math.abs(r.dist).toFixed(0)} м, ${r.t.toFixed(0)} с, ${mode(r)}`; }).join(' | '));
