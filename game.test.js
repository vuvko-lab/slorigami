import test from 'node:test';
import assert from 'node:assert/strict';
import { sheet, fold, flip, step, area, bbox, point3, foldError, ap, check, guide, shapeKey, shapeMatch, onPath, turn, SYM, foldTargets, keyPoints, coverage, fitted, deviation, SLACK, pull, rim, recipeGraph, openAs, clash, anglesAt, openings, stiff, line, openPoints, tuck, creaseTargets, covers, ways, axisOf, otherSide, buried } from './paper.js';
import { MODELS, LEVELS, sayTurned, sayFlipped, par, difficulty } from './models.js';
import { DICT } from './i18n.js';
import { GRAPHS } from './graphs.js';
import { orders } from './qa/graphs.mjs';

const total = st => st.facets.reduce((s, f) => s + area(f.poly), 0);

const begin = m => (m.pre ?? []).reduce(step, sheet(m.paper));   // глава начинается со сложенного листа
const pathOf = m => m.steps.reduce((a, s) => [...a, step(a.at(-1), s)], [begin(m)]);

test('сгиб пополам: две грани, площадь та же, верх лёг на низ сверху', () => {
  const st = fold(sheet(), [0, 1], [0, -1]);
  assert.equal(st.facets.length, 2);
  assert.ok(Math.abs(total(st) - 2) < 1e-9);
  assert.deepEqual(bbox(st).map(v => +v.toFixed(6)), [-1, -1, 1, 0]);
  const top = st.facets.find(f => f.layer === 1);
  assert.ok(top.poly.every(p => p[1] >= 0), 'наверху оказалась бывшая верхняя половина');
});

test('горный сгиб кладёт флап вниз, переворот меняет слои местами', () => {
  const st = fold(sheet(), [0, 1], [0, -1], { mountain: true });
  assert.equal(st.facets.find(f => f.poly.every(p => p[1] >= 0)).layer, 0);
  const f2 = flip(st);
  assert.equal(f2.facets.find(f => f.poly.every(p => p[1] >= 0)).layer, 1);
  assert.deepEqual(bbox(f2).map(v => +v.toFixed(6)), [-1, -1, 1, 0]);
});

test('сгиб мимо листа и перенос всего листа не считаются', () => {
  assert.equal(fold(sheet(), [3, 3], [2, 2]), null);
  assert.equal(fold(sheet(), [3, 3], [4, 4]), null);
});

test('прошлый угол отгибается назад по своей складке: лист снова плоский, две грани по ту и эту сторону складки', () => {
  const half = fold(sheet(), [0, 1], [0, -1]), back = fold(half, [0, -1], [0, 1]);
  assert.ok(back && !check(back).length);
  assert.equal(back.facets.length, 2);
  for (const f of back.facets) assert.deepEqual(f.m.map(v => Math.round(v * 1e9) / 1e9 + 0), [1, 0, 0, 1, 0, 0]);
  const corner = fold(sheet(), [0, 1], [0, 0]), open = fold(corner, [0, 0], [0, 1]);   // уголок к центру и обратно
  assert.ok(open && !check(open).length && open.facets.every(f => Math.abs(f.m[3] - 1) < 1e-9));
});

test('толстую стопку не согнуть: пополам — 6–7 раз, как настоящий лист, дальше «слишком толсто»', () => {
  let st = sheet(), n = 0, why;
  for (; n < 12; n++) {
    const pts = st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))), ax = n % 2;
    const lo = Math.min(...pts.map(p => p[ax])), hi = Math.max(...pts.map(p => p[ax])), from = pts.reduce((a, p) => (p[ax] > a[ax] ? p : a));
    const to = [...from]; to[ax] = lo + hi - from[ax];
    const nx = fold(st, from, to), bad = nx ? check(nx) : [{ k: 'null' }];
    if (bad.length) { why = bad[0].k; break; }
    st = nx;
  }
  assert.ok(n >= 6 && n <= 7, `сложилось ${n} раз`);
  assert.equal(why, 'thick');
});

test('все модели складываются из своего листа, каждый шаг что-то двигает, 3D сходится с плоской раскладкой', () => {
  for (const [id, m] of Object.entries(MODELS)) {
    let st = begin(m);
    const was = total(st);
    for (const s of m.steps) {
      const nx = step(st, s);
      assert.ok(nx, `${id}: «${s.say}» ничего не сдвинул`);
      st = nx;
    }
    assert.ok(Math.abs(total(st) - was) < 1e-9, `${id}: потерялась бумага`);
    const flat = st.folds.map(f => (f.puff ? 0 : Math.PI));
    for (const f of st.facets) for (const p of f.poly) {
      const q = point3(st, f, p, flat), r = ap(f.m, p);
      assert.ok(Math.hypot(q[0] - r[0], q[1] - r[1]) < 1e-9, `${id}: 3D разошлось с плоской`);
    }
  }
});

test('у самолёта крылья в позе торчат в разные стороны', () => {
  let st = sheet();
  for (const s of MODELS.plane.steps) st = step(st, s);
  st = stiff(st);
  const zs = st.facets.flatMap(f => f.poly.map(p => point3(st, f, p)[2]));
  assert.ok(Math.max(...zs) > 0.3 && Math.min(...zs) < -0.3);
});

test('проверка жеста: рядом — принят, поперёк или в обратную сторону — нет', () => {
  const want = { from: [0, 1], to: [0, -1] };
  assert.ok(foldError({ from: [0.1, 0.9], to: [0.05, -0.85] }, want) < 1);
  assert.ok(foldError({ from: [1, 0], to: [-1, 0] }, want) > 1);
  assert.ok(foldError({ from: [0, -1], to: [0, 1] }, want) > 1);
});

test('журавлик: крылья складываются по одному плоско, потом их расправляют', () => {
  const steps = MODELS.crane.steps, flat = steps.slice(0, -1).reduce(step, sheet());
  assert.ok(flat.folds.every(f => f.angle === Math.PI), 'до «Расправь» всё сложено плоско');
  const st = stiff(step(flat, steps.at(-1)));
  assert.deepEqual(st.folds.map(f => f.angle).slice(-3), [Math.PI, Math.PI * 0.55, Math.PI * 0.55]);
});

test('поднятый флап, который потом ещё гнули, поднимается целиком: грани не расходятся, угол — где у бумаги', () => {
  const half = fold(sheet(), [0.5, 0], [-0.5, 0]), quarter = fold(half, [0, 0.5], [0, -0.5]);
  const up = { facets: quarter.facets, folds: quarter.folds.map((f, k) => (k ? f : { ...f, angle: Math.PI / 2 })) }, g = guide(up, up);
  assert.ok(Math.max(...g.spread) < 1e-9, `грани разошлись на ${Math.max(...g.spread)}`);
  const f = up.facets.find(h => h.hinges.includes(0) && h.hinges.includes(1)), q = point3(up, f, [1, 1]);   // правый верхний угол листа
  assert.ok(Math.hypot(q[0], q[1] + 1, q[2] - 1) < 0.02, `угол в ${q.map(v => v.toFixed(3))}, а должен стоять в (0, −1, 1)`);
});

test('журавлик складывается целиком, крылья в позе торчат вверх и вниз от тела', () => {
  const st = stiff(MODELS.crane.steps.reduce(step, sheet()));
  assert.ok(Math.abs(total(st) - 2) < 1e-9);
  const zs = st.facets.flatMap(f => f.poly.map(p => point3(st, f, p)[2]));
  assert.ok(Math.max(...zs) > 0.2 && Math.min(...zs) < -0.2);
});

test('обратный сгиб внутрь: кончик ложится между передней и задней половиной, а не сверху', () => {
  const half = fold(sheet(), [0, 1], [0, -1]);                  // два слоя
  const st = fold(half, [-1, 0], [-0.4, -0.6], { place: 'inside' });
  const tip = st.facets.filter(f => f.hinges.at(-1) >= 1);   // сгибы 1 и 2 — обратный (передняя и задняя половины)
  const top = Math.max(...st.facets.map(f => f.layer)), bot = Math.min(...st.facets.map(f => f.layer));
  assert.equal(tip.length, 2);
  for (const f of tip) assert.ok(f.layer > bot && f.layer < top, 'кончик внутри');
});

test('слой под рукой: половинки, лежащие рядом, — один слой', () => {
  const bird = MODELS.crane.steps.slice(0, 8).reduce(step, sheet());   // птичья основа
  const st = fold(bird, [0, 0.414], [0, 0], { layers: 1 });
  const moved = st.facets.filter(f => f.hinges.at(-1) === st.folds.length - 1);
  const side = f => Math.sign(f.poly.reduce((s, p) => s + ap(f.m, p)[0], 0));
  assert.equal(new Set(moved.map(side)).size, 2, 'сложились обе половинки');
});


test('уровни: цель — силуэт модели; раньше времени он не складывается, кроме расправленных крыльев и последнего переворота', () => {
  for (const id of LEVELS) {
    const steps = MODELS[id].steps, path = pathOf(MODELS[id]), fin = path.at(-1);
    assert.ok(shapeMatch(fin, fin) > 0.999, id);
    path.slice(0, -1).forEach((st, i) => {
      if (!MODELS[id].exact && !steps.slice(i).every(s => s.open || s.flip)) assert.ok(shapeMatch(st, fin) < 0.92, `${id}: силуэт совпал уже после ${i} шагов`);
    });
  }
});

// Лист переворачивали по дороге — сгибы позы всё равно находятся: иначе крылья в финале остались бы прижатыми (23.12)
test('поза ложится и на лист, который с любого шага складывали с изнанки', () => {
  const m = q => q && [-q[0], q[1]], back = s => ({ ...s, from: m(s.from), to: m(s.to), at: m(s.at), mountain: !s.mountain }), bad = []; let n = 0;
  for (const id of LEVELS) {
    const M = MODELS[id], S = M.steps.filter(s => !s.open), pose = M.steps.filter(s => s.open), path = pathOf(M);
    if (!pose.length) continue;
    S.forEach((_, k) => {
      if (!k || S.slice(k).some(s => s.parts || s.place || s.via || s.flip)) return;
      const st = S.slice(k).reduce((a, s) => a && step(a, back(s)), step(path[k], { flip: true })); if (!st) return;
      for (const x of [st, step(st, { flip: true })]) { const t = onPath(path, x); if (!t || t.i < S.length) continue; n++; if (!pose.reduce((a, s) => a && openAs(a, path[S.length], s, t.g), x)) bad.push(`${id} с шага ${k + 1}`); }
    });
  }
  assert.ok(n > 20, `проверено всего ${n}`); assert.deepEqual(bad, []);
});

test('силуэт не зависит от места и поворота, а отпечаток различает выворот и сгиб долиной', () => {
  const sq = sheet([[[-1, -1], [1, -1], [1, 1], [-1, 1]]]), tri = fold(sq, [1, 1], [-1, -1]);
  assert.ok(shapeMatch(fold(sq, [-1, 1], [1, -1]), tri) > 0.999, 'другой диагональю — тот же треугольник');
  assert.ok(shapeMatch(fold(sq, [1, 1], [-1, 1]), fold(sq, [-1, 1], [-1, -1])) > 0.999, 'пополам поперёк — тот же прямоугольник');
  assert.ok(shapeMatch(fold(sq, [1, 1], [0, 0]), tri) < 0.92, 'уголок к центру — не треугольник');
  const C = MODELS.crane.steps, path = C.reduce((a, s) => [...a, step(a.at(-1), s)], [sheet()]);
  assert.equal(new Set(path.map(s => shapeKey(s))).size, path.length, 'все шаги журавлика различимы');
  const valley = fold(path[9], C[9].from, C[9].to);   // тот же сгиб без выворота: кончик ложится сверху, а не внутрь
  assert.notEqual(shapeKey(valley), shapeKey(path[10]));
  assert.equal(shapeKey(JSON.parse(JSON.stringify(path[10]))), shapeKey(path[10]), 'отпечаток считается по самой бумаге');
});

test('рецепт узнаётся в любую сторону: каждая модель складывается во всех поворотах и отражениях листа', () => {
  for (const [id, m] of Object.entries(MODELS)) {
    const path = pathOf(m);
    if (!m.steps.length) continue;   // «Поверни», «Переверни»: сгибов нет
    // все стороны, в которые лист на старте совпадает с рецептом. Отпечаток не видит, какие слои сшиты: у сложенного
    // листа зеркальный двойник бывает другой бумагой, и шаг в его сторону не складывается — такие пропускаем
    const ways = onPath(path, path[0], true).map(t0 => [t0, step(path[0], turn(m.steps[0], t0.g, t0.gs))]).filter(([, st]) => st);
    assert.ok(ways.length, `${id}: первый шаг складывается`);
    for (const [t0, st0] of ways) {
      const tag = `${id}, симметрия ${SYM.indexOf(t0.g)}`;
      let st = st0;   // первый сгиб — в эту сторону, дальше как игра: узнать и повернуть шаг
      for (let i = 1; i < m.steps.length; i++) {
        const t = onPath(path, st);
        assert.equal(t?.i, i, `${tag}: шаг ${i} узнан`);
        st = step(st, turn(m.steps[i], t.g, t.gs));
        assert.ok(st, `${tag}: шаг ${i} складывается`);
      }
      assert.equal(onPath(path, st)?.i, m.steps.length, `${tag}: модель готова`);
    }
  }
});

test('подсказка словами поворачивается вместе с листом', () => {
  const rot180 = [-1, 0, 0, -1, 0, 0], rot90 = [0, -1, 1, 0, 0, 0], mirror = [-1, 0, 0, 1, 0, 0];
  assert.equal(sayTurned('Правый угол к левому', rot180), 'Левый угол к правому');
  assert.equal(sayTurned('Верхний угол к нижнему', rot90), 'Левый угол к правому');
  assert.equal(sayTurned('Левое ухо вниз', rot90), 'Нижнее ухо вправо');
  assert.equal(sayTurned('Переднее крыло вниз', mirror), 'Переднее крыло вниз');
  assert.equal(sayTurned('Лист пополам: верх к низу', rot180), 'Лист пополам: низ к верху');
});

const near = (p, q, e = 1e-6) => Math.hypot(p[0] - q[0], p[1] - q[1]) < e;
const polys = (st, dx = 0, dy = 0) => st.facets.map(f => f.poly.map(p => { const q = ap(f.m, p); return [q[0] + dx, q[1] + dy]; }));

test('дырка: лист точно в ней — заполнена целиком; сдвинут на 0,05 — вылезает и не засчитан', () => {
  for (const id of ['half', 'dog', 'over']) {
    const fin = pathOf(MODELS[id]).at(-1), H = polys(fin, 3, 1);
    const ok = coverage(polys(fin, 3, 1), H, 0.01), off = coverage(polys(fin, 3.05, 1), H, 0.01);
    assert.ok(ok.fill > 0.999 && ok.over < 0.001, `${id}: ${JSON.stringify(ok)}`);
    assert.ok(off.over > 0.01, `${id}: сдвинутый вылезает (${off.over})`);
  }
  assert.equal(coverage(polys(sheet(), -5, 0), polys(sheet(), 5, 0)).inter, 0, 'далеко от дырки — ни клетки');
});

test('магниты сгиба: углы, середины рёбер и отражения в линиях через два угла, но не сама точка', () => {
  const sq = sheet([[[-1, -1], [1, -1], [1, 1], [-1, 1]]]), t = foldTargets(sq, [-1, 1]);
  for (const p of [[-1, -1], [1, 1], [0, -1], [1, 0]]) assert.ok(t.some(q => near(q, p)), `есть ${p}`);
  assert.ok(!t.some(q => near(q, [-1, 1], 0.01)), 'точка на себя — не сгиб');
  const tri = fold(sheet(), [0, 1], [0, -1]);   // треугольник: край к линии — сгиб через нижний угол кладёт левый на правый край
  assert.ok(foldTargets(tri, [-1, 0]).some(q => Math.abs(Math.hypot(q[0], q[1] + 1) - Math.SQRT2) < 1e-6 && q[0] > 0.1), 'край к линии через угол');
});

test('рецепт со всех сторон: на чистом ромбе первый шаг змея годится и вверх, и вниз', () => {
  const m = MODELS.zmey, path = pathOf(m), all = onPath(path, path[0], true);
  assert.equal(all.length, 8);
  const tos = all.map(t => turn(m.steps[0], t.g, t.gs)).filter(s => near(s.from, [-1, 0])).map(s => s.to);
  assert.ok(tos.some(p => near(p, [0, 1 - Math.SQRT2])) && tos.some(p => near(p, [0, Math.SQRT2 - 1])), JSON.stringify(tos));
});

test('простой шаг рецепта берётся за угол или середину ребра — рука туда липнет', () => {
  for (const id of LEVELS) {
    const m = MODELS[id], path = pathOf(m);
    m.steps.forEach((s, i) => {
      if (s.flip || s.open || s.parts || s.place || s.mountain) return;   // особые шаги ведёт жест по стрелке
      assert.ok(keyPoints(path[i]).some(p => near(p, s.from, 1e-3)), `${id}, шаг ${i + 1}: ${s.from}`);
    });
  }
});

test('сложность по эталону растёт не больше чем на метку за уровень', () => {
  const d = LEVELS.map(id => difficulty(MODELS[id]));
  for (let i = 1; i < d.length; i++) assert.ok(d[i] - d[i - 1] <= 1, `${LEVELS[i - 1]} ${d[i - 1]} → ${LEVELS[i]} ${d[i]}`);
});

test('«Внутрь»: обратный сгиб — тот же силуэт, что у долины, но другой отпечаток; рецепт ступеньки его и ждёт', () => {
  const m = MODELS.inside, path = pathOf(m), s = m.steps[0];
  const valley = fold(path[0], s.from, s.to), inside = fold(path[0], s.from, s.to, { place: 'inside' });
  assert.ok(shapeMatch(valley, inside) > 0.999 && shapeKey(valley) !== shapeKey(inside));
  assert.equal(shapeKey(inside), shapeKey(path.at(-1)), 'рецепт — обратный сгиб');
  assert.deepEqual(check(inside), []);
});

test('порядки в graphs.js — от нынешних рецептов (поменял шаги — node qa/graphs.mjs)', () => {
  assert.deepEqual(Object.keys(GRAPHS), Object.keys(MODELS));
  for (const [id, m] of Object.entries(MODELS)) {
    assert.deepEqual(GRAPHS[id], orders(m), id);
    const path = pathOf(m), a = recipeGraph(m.steps, path), b = recipeGraph(m.steps, path, GRAPHS[id]);
    assert.deepEqual([...b].map(([k, st]) => [k, shapeKey(st)]), [...a].map(([k, st]) => [k, shapeKey(st)]), id);
  }
});

// Кирилл, 22.12: пёс — нос раньше ушей рецепт не узнавал, а нос рукой складывался одним слоем
test('независимые шаги — в любом порядке: каждый порядок по графу складывается в тот же лист, поза та же', () => {
  const at3 = st => new Map(st.facets.map(f => [f.poly.map(p => p.map(v => (Math.round(v * 1e4) / 1e4 + 0).toFixed(4)).join()).sort().join(' '), f.poly.map(p => point3(st, f, p))]));
  const dog = MODELS.dog, G = recipeGraph(dog.steps, pathOf(dog));
  assert.ok(G.has(0b1001) && G.has(0b1011), 'пёс: нос сразу после треугольника, потом одно ухо');
  assert.ok(!recipeGraph(MODELS.cup.steps, pathOf(MODELS.cup)).has(0b10000), 'стакан: задний клапан на чистом листе — не обгон');
  for (const id of LEVELS) {
    const m = MODELS[id], path = pathOf(m), G = recipeGraph(m.steps, path), n = m.steps.length, o = m.steps.findIndex(s => s.open);
    const want = o >= 0 && at3(path[n]);
    let orders = 0;
    const go = (mask, st) => {
      if (orders > 300) return;
      if (mask === 2 ** n - 1 || (o >= 0 && mask === 2 ** o - 1)) {
        orders++;
        assert.equal(shapeKey(st), shapeKey(path[o >= 0 ? o : n]), `${id}: порядок пришёл не туда`);
        if (o < 0) return;
        const got = at3(m.steps.slice(o).reduce((a, s) => a && openAs(a, path[o], s), st));
        for (const [k, a] of want) a.forEach((p, i) => assert.ok(got.has(k) && Math.hypot(...p.map((v, j) => v - got.get(k)[i][j])) < 1e-3, `${id}: поза после порядка не та`));
        return;
      }
      for (let k = 0; k < (o >= 0 ? o : n); k++) {
        if (Math.floor(mask / 2 ** k) % 2 || !G.has(mask + 2 ** k)) continue;
        const next = step(st, m.steps[k]);
        if (next && shapeKey(next) === shapeKey(G.get(mask + 2 ** k))) go(mask + 2 ** k, next);   // иной лист игра не узнает — дальше не идёт
      }
    };
    go(0, path[0]);
    assert.ok(orders >= 1, `${id}: рецепт сам не прошёл по графу`);
  }
});

// Кирилл, 22.12: на расправках бумага не проходит сквозь себя — каждый шаг-поза по кадрам и каждый финал
test('расправки и финалы: жёсткая поза нигде не проходит лист насквозь', () => {
  for (const [id, m] of Object.entries(MODELS)) {
    if (m.of) continue;
    const path = pathOf(m);
    assert.equal(clash(path.at(-1)), null, `${id}: финал`);
    m.steps.forEach((s, k) => {
      if (!s.open) return;
      const a = path[k], b = path[k + 1];
      for (let f = 1; f <= 16; f++) {
        const t = f / 16, c = clash(b, anglesAt(b, a.folds.length, t, a));
        assert.equal(c, null, `${id} «${s.say}» t=${t}: грани ${c?.i},${c?.j} глубина ${c?.depth.toFixed(3)}`);
      }
    });
  }
});

// Кирилл, 22.12: «скриптануто плохо, если человек собирает журавля без подсказок» — составные шаги считаются по самой бумаге
test('«Раскрыть»: расплющивание и лепесток по бумаге дают ровно шаги журавлика; где раскрывать нечего — ничего', () => {
  const C = MODELS.crane.steps, at = n => C.slice(0, n).reduce(step, sheet());
  for (const [n, op, p] of [[2, 'squash', [-1, 0]], [4, 'squash', [1, 0]], [5, 'petal', [0, -1]], [7, 'petal', [0, -1]]])
    assert.equal(shapeKey(openings(at(n), p).find(o => o.op === op).next), shapeKey(at(n + 1)), C[n].say);
  assert.deepEqual(openings(sheet(), [0, 0]), []);
  assert.deepEqual(openings(at(1), [0, -1]), [], 'у треугольника раскрывать нечего');
});

test('раскрытый карман (стакан, шапка): бумага не тянется, стенки разошлись', () => {
  for (const id of ['cup', 'hat']) {
    const st = pathOf(MODELS[id]).at(-1);
    for (const t of [0.3, 1]) {
      const g = guide(st, st, anglesAt(st, 0, 1).map((a, k) => (st.folds[k].puff ? a * t : a)));
      assert.ok(Math.max(...g.spread) < 1e-9, `${id}: грани разошлись`);
      const z = g.filter((_, i) => i % 3 === 2);
      assert.ok(Math.max(...z) - Math.min(...z) > 0.35 * t, `${id}: не раскрылся`);
    }
  }
});

// ---------- магнит к дырке и допуск ----------
const laid = (st, x = 0, y = 0) => st.facets.map(f => f.poly.map(p => { const q = ap(f.m, p); return [q[0] + x, q[1] + y]; }));
const snapPts = P => { const q = P.flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [...rim(P).flatMap(([a, c]) => [a, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]]), [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]]; };
const doneFlat = m => { const k = m.steps.findIndex(s => s.open); return pathOf(m).at(k < 0 ? -1 : k); };

test('готовая фигурка, отпущенная мимо на 3–12 px, встаёт в дырку — на каждом уровне', () => {
  const px = 1 / 140;
  for (const id of LEVELS) {
    const st = doneFlat(MODELS[id]), H = laid(st), hs = snapPts(H);
    for (let i = 0; i < 24; i++) {
      const a = i * 2.4, d = (3 + (i * 7) % 10) * px, x = Math.cos(a) * d, y = Math.sin(a) * d, s = pull(snapPts(laid(st, x, y)), hs, 14 * px);
      assert.ok(s && fitted(laid(st, x + s[0], y + s[1]), H), `${id}: сдвиг ${(d / px).toFixed(0)} px`);
    }
  }
});

test('допуск: сложенное верно к соседней точке — влезло, недоделанное — нет', () => {
  const crane = pathOf(MODELS.crane), H = laid(doneFlat(MODELS.crane)), no11 = MODELS.crane.steps.slice(0, -1).reduce((a, s, i) => (i === 14 ? a : a && step(a, s)), crane[0]);
  const f = coverage(laid(no11), H, 0.01);
  assert.ok(f.fill > 0.98 && f.over < 0.02, 'журавлик без сгиба почти совпал по площади — потому допуск и не в процентах');
  assert.ok(!fitted(laid(no11), H), 'но не засчитан');
  // пропущен любой видимый шаг: контур отходит заметно дальше допуска (кроме рыбки — у неё сгиб меняет силуэт на волос)
  for (const id of LEVELS.filter(l => l !== 'fish')) {
    const m = MODELS[id], k = m.steps.findIndex(s => s.open), S = k < 0 ? m.steps : m.steps.slice(0, k), P = pathOf(m), T = laid(P[S.length]);
    for (let i = 0; i < S.length; i++) { const d = deviation(laid(P[i]), T); assert.ok(d < 0.011 || d > SLACK * 1.1, `${id}: после шага ${i} контур отходит на ${d.toFixed(3)}`); }
  }
});

test('словари: испанский и японский закрывают те же строки, подстановки целы, стороны после поворота согласованы', () => {
  const K = [[0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0], [-1, 0, 0, 1], [1, 0, 0, -1], [0, 1, 1, 0]], bad = [];
  const wrong = { es: /hacia a la|\ba a la|a la (superior|inferior) (superior|inferior)|(esquina|orilla|punta|solapa|oreja|ala|pata|mitad|tira) (izquierdo|derecho)|(cuerno) (izquierda|derecha)/i, ja: /[上下][左右]|[上下左右](げ|が|手)|[А-Яа-яё]/ };
  for (const l of ['es', 'ja']) {
    assert.deepEqual(Object.keys(DICT[l]).sort(), Object.keys(DICT.en).sort());
    for (const [k, v] of Object.entries(DICT[l])) assert.deepEqual((v.match(/\{\d\}/g) ?? []).sort(), (k.match(/\{\d\}/g) ?? []).sort(), k);
    for (const m of Object.values(MODELS)) for (const s of m.steps) for (const ru of [s.say, s.mountain && sayFlipped(s)]) if (ru) {
      if (!DICT[l][ru]) { bad.push(`нет ${l}: ${ru}`); continue; }
      for (const k of K) { const v = sayTurned(DICT[l][ru], k); if (wrong[l].test(v)) bad.push(v); }
    }
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.equal(sayTurned(DICT.ja['Левый верхний угол к середине'], [0, -1, 1, 0]), '左下の角を中央へ');
});
// Углы к центру — и на второй, и на пятый раз (Андрей, 25.12: «не прилипает к центру листа»)
test('середина листа — магнит на любом шаге, и после переворота', () => {
  let st = sheet(); const has = (s, from) => foldTargets(s, from).some(t => Math.hypot(...t) < 1e-6);
  for (const c of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { assert.ok(has(st, c), `угол ${c}`); st = fold(st, c, [0, 0]); }
  st = step(st, { flip: true }); const far = keyPoints(st).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0]; assert.ok(has(st, far));
});
// «Свободно» только подсказывает место: согни обычным сгибом (или «Внутрь») по линии рецепта — выйдет тот же лист
test('шаг рецепта складывается рукой, без самого рецепта', () => {
  const bad = s => !s || check(s).length, miss = [];
  for (const id in MODELS) {
    const M = MODELS[id]; if (M.hole) continue; let st = (M.pre ?? []).reduce(step, sheet(M.paper));
    M.steps.forEach((s, i) => {
      const next = step(st, s);
      if (s.from && s.to && !s.parts && !s.mountain && !s.open) {
        const { n, c } = line(s.from, s.to), one = q => { const k = 2 * (n[0] * q[0] + n[1] * q[1] - c), to = [q[0] - k * n[0], q[1] - k * n[1]]; if (s.place) return tuck(st, q, to); const f = fold(st, q, to, { layers: 1 }); return bad(f) ? fold(st, q, to) : f; };
        if (!keyPoints(st).some(q => { if (Math.hypot(q[0] - s.from[0], q[1] - s.from[1]) > 0.3) return false; const f = one(q); return !bad(f) && shapeKey(f) === shapeKey(next); })) miss.push(`${id}:${i + 1}`);
      }
      st = next;
    });
  }
  assert.deepEqual(miss, ['dog:4', 'cat:2', 'kabuto:4', 'mantis:9'], 'эти шаги берут другие слои — их ведёт кольцо подсказки');
});
// «Раскрыть» отмечает по точке на раскрытие, а не всё, за что клапан берётся (Андрей, 26.12); ни одно раскрытие не теряется
test('точки «Раскрыть»: по одной на сгиб, за каждую он и берётся', () => {
  const C = MODELS.crane, key = o => o.op + shapeKey(o.next);
  for (const [n, count] of [[2, 1], [3, 3], [4, 2], [5, 3], [7, 3]]) {
    const st = C.steps.slice(0, n).reduce(step, sheet(C.paper)), pts = [...openPoints(st)].filter(Boolean);
    const all = ps => [...new Set(ps.flatMap(p => openings(st, p).map(key)))].sort();
    assert.equal(pts.length, count, `шаг ${n}`); assert.ok(pts.every(p => openings(st, p).length)); assert.deepEqual(all(pts), all(keyPoints(st)));
  }
  assert.equal([...openPoints(sheet())].filter(Boolean).length, 0);
});

// Так начинаются лилия, ирис, восьмилепестковый цветок: край клапана к середине, разогнуть, вывернуть внутрь по складке;
// другая сторона; перевернуть и повторить. Клапан уходит один, готовая складка — среди магнитов, точность не плывёт
test('«Внутрь» по готовой складке: квадратная база, все четыре клапана, по одному', () => {
  const k = (Math.SQRT2 - 1) * Math.SQRT1_2, goal = [0, -k];
  const count = (s, x) => s.facets.filter(f => covers(f, [x * 0.98, -0.49])).length, ok = s => (assert.ok(s && !check(s).length), s);
  let st = fold(sheet(), [0, 1], [0, -1]); st = ok(tuck(st, [1, 0], [0, -1])); st = ok(tuck(st, [-1, 0], [0, -1]));   // и сама база — двумя выворотами
  for (const left of [2, 0]) {
    for (const x of [0.5, -0.5]) {
      const c = [x, -0.5]; let s = ok(fold(st, c, goal, { layers: 1 })); s = ok(fold(s, goal, c, { layers: 1 }));   // согнул и разогнул
      assert.ok(creaseTargets(s, c).some(q => Math.hypot(q[0] - goal[0], q[1] - goal[1]) < 1e-9), 'складка — магнит');
      const near = foldTargets(s, c).filter(q => Math.hypot(q[0] - goal[0], q[1] - goal[1]) < 5e-3); assert.equal(near.length, 1, 'магнит один'); assert.ok(Math.hypot(near[0][0] - goal[0], near[0][1] - goal[1]) < 1e-12);
      st = ok(tuck(s, c, near[0])); assert.equal(count(st, x), left, 'ушёл один клапан');
    }
    st = step(st, { flip: true });
  }
});

test('выбор сгиба: каждый шаг уровня складывается рукой — одной из картинок, «Внутрь» или «Раскрыть»', () => {
  for (const id of LEVELS) {
    let st = pathOf(MODELS[id])[0];
    for (const [i, s] of MODELS[id].steps.entries()) {
      const next = step(st, s);
      if (!s.flip && !s.open && !s.parts) {
        const back = s.mountain && !s.place, m = p => (back ? [-p[0], p[1]] : p), l = ways(back ? step(st, { flip: true }) : st, m(s.from), m(s.to)).map(w => shapeKey(back ? step(w.v, { flip: true }) : w.v));
        assert.ok(l.includes(shapeKey(next)), `${id}, шаг ${i + 1}: ${s.say}`); assert.ok(l.length <= 5); assert.equal(new Set(l).size, l.length);
      }
      st = next;
    }
  }
});

test('обе стороны: ноги, шея и хвост журавлика складываются парой в тот же лист, что и по одному', () => {
  const C = MODELS.crane.steps, path = pathOf(MODELS.crane);
  for (const i of [8, 10, 12]) {
    const ax = axisOf(path[i]), o = otherSide(path[i], path[i + 1], C[i], ax);
    assert.ok(Math.abs(ax.d[0]) < 1e-6, 'ось вертикальна'); assert.equal(o.seq, i === 12); assert.equal(shapeKey(o.next), shapeKey(path[i + 2]), `шаги ${i + 1} и ${i + 2}`);
  }
  const s = sheet();   // ромб: ось — ближайшая к вертикали экрана, пополам по ней — без второй стороны
  assert.ok(Math.abs(axisOf(s, [1, 0]).d[1]) < 1e-6);
  const half = { from: [0, 1], to: [0, -1] }; assert.equal(otherSide(s, step(s, half), half, axisOf(s)), false);
  const one = step(s, { from: [1, 0], to: [0.2, 0.3], layers: 1 }); assert.equal(axisOf(one), null);
});

test('домик: дверцы липнут к середине за любое место края, раскрываются обе, прикрытая говорит, что прикрыта', () => {
  const d = (u, v) => [(u - v) / 2, (u + v) / 2], half = step(sheet(), { from: d(-1, 1), to: d(-1, -1) });
  for (const v of [-1, -0.7, -0.5, -0.2, 0]) assert.ok(foldTargets(half, d(-1, v)).some(t => Math.hypot(t[0] - d(0, v)[0], t[1] - d(0, v)[1]) < 1e-6), `край, взятый на ${v}`);
  const doors = [-1, 1].reduce((st, x) => fold(st, d(x, -0.5), d(0, -0.5), { layers: 1 }), half), both = openings(doors, d(0, 0));
  assert.deepEqual(both.map(o => o.op), ['squash', 'squash']);
  for (const o of both) assert.equal(shapeKey(step(doors, { op: o.op, from: o.from, to: o.to })), shapeKey(o.next));
  const over = [[-1, 0.06], [1, -0.06]].reduce((st, [x, t]) => fold(st, d(x, -0.5), d(t, -0.5), { layers: 1 }), half);   // правая дверца легла на левую
  assert.ok(buried(over, d(-0.4, -0.5))); assert.ok(!buried(over, d(0.4, -0.5))); assert.ok(!buried(half, d(0, -0.5)));
});
