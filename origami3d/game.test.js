import test from 'node:test';
import assert from 'node:assert/strict';
import { sheet, fold, flip, step, area, bbox, point3, foldError, ap, check, liftable, guide, keyPoints, squashAt, petalAt } from './paper.js';
import { MODELS } from './models.js';
import { newBattle, step as tick, folded, interval, rng } from './battle.js';

const total = st => st.facets.reduce((s, f) => s + area(f.poly), 0);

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

test('все заготовки складываются, каждый шаг что-то двигает, 3D сходится с плоской раскладкой', () => {
  for (const [id, m] of Object.entries(MODELS)) {
    let st = sheet();
    for (const s of m.steps) {
      const nx = step(st, s);
      assert.ok(nx, `${id}: «${s.say}» ничего не сдвинул`);
      st = nx;
    }
    assert.ok(Math.abs(total(st) - 2) < 1e-9, `${id}: потерялась бумага`);
    const flat = st.folds.map(() => Math.PI);
    for (const f of st.facets) for (const p of f.poly) {
      const q = point3(st, f, p, flat), r = ap(f.m, p);
      assert.ok(Math.hypot(q[0] - r[0], q[1] - r[1]) < 1e-9, `${id}: 3D разошлось с плоской`);
    }
  }
});

test('у самолёта крылья в позе торчат в разные стороны', () => {
  let st = sheet();
  for (const s of MODELS.plane.steps) st = step(st, s);
  const zs = st.facets.flatMap(f => f.poly.map(p => point3(st, f, p)[2]));
  assert.ok(Math.max(...zs) > 0.3 && Math.min(...zs) < -0.3);
});

test('проверка жеста: рядом — принят, поперёк или в обратную сторону — нет', () => {
  const want = { from: [0, 1], to: [0, -1] };
  assert.ok(foldError({ from: [0.1, 0.9], to: [0.05, -0.85] }, want) < 1);
  assert.ok(foldError({ from: [1, 0], to: [-1, 0] }, want) > 1);
  assert.ok(foldError({ from: [0, -1], to: [0, 1] }, want) > 1);
});

test('повторный сгиб ускоряет линию, но не бесконечно', () => {
  assert.ok(interval('dog', 2) < interval('dog', 1));
  assert.equal(interval('dog', 50), interval('dog', 99));
});

test('бой: враг ждёт первую модель, потом без новых сгибов база падает; сгиб даёт юнита сразу и линию', () => {
  const idle = newBattle(1);
  while (idle.t < 120) tick(idle, 1 / 30);
  assert.ok(!idle.over && !idle.units.length, 'пока игрок читает, никто не нападает');
  folded(idle, 'p', 'dog');
  while (!idle.over && idle.t < 900) tick(idle, 1 / 30);
  assert.equal(idle.over, 'lose');

  const b = newBattle(1);
  folded(b, 'p', 'dog');
  assert.equal(b.units.filter(u => u.side === 'p').length, 1);
  for (let i = 0; i < 30 * 6; i++) tick(b, 1 / 30);
  assert.ok(b.units.filter(u => u.side === 'p' && u.type === 'dog').length >= 2, 'линия построила ещё пса');
});

test('бой: игрок, складывающий по модели каждые ~6 с по кругу, побеждает', () => {
  const b = newBattle(2), order = Object.keys(MODELS);
  let i = 0, wait = 3;
  while (!b.over && b.t < 600) {
    if ((wait -= 1 / 30) <= 0) { const t = order[i++ % order.length]; folded(b, 'p', t); wait = MODELS[t].steps.length * 1.2 + 1; }
    tick(b, 1 / 30);
  }
  assert.equal(b.over, 'win');
});

import { judge } from './judge.js';
import { BASES } from './models.js';

test('журавлик: крылья складываются по одному плоско, потом их расправляют; одно крыло можно поднять, тело — нет', () => {
  const steps = MODELS.crane.steps, flat = steps.slice(0, -1).reduce(step, sheet()), n = flat.folds.length;
  assert.ok(flat.folds.every(f => f.angle === Math.PI), 'до «Расправь» всё сложено плоско');
  const st = step(flat, steps.at(-1));
  assert.deepEqual(st.folds.map(f => f.angle).slice(-3), [Math.PI, Math.PI * 0.55, Math.PI * 0.55]);
  const wing = st.facets.find(f => f.hinges.at(-1) === n - 2), body = st.facets.find(f => f.hinges.at(-1) < n - 2);
  assert.equal(liftable(st, wing), n - 2);
  assert.equal(liftable(st, body), null);
  const one = step(st, { lift: n - 2, angle: Math.PI });
  assert.deepEqual(one.folds.map(f => f.angle).slice(-2), [Math.PI, Math.PI * 0.55], 'опустилось только переднее крыло');
});

test('поднятый флап, который потом ещё гнули, поднимается целиком: грани не расходятся, угол — где у бумаги', () => {
  const half = fold(sheet(), [0.5, 0], [-0.5, 0]), quarter = fold(half, [0, 0.5], [0, -0.5]);
  const up = step(quarter, { lift: 0, angle: Math.PI / 2 }), g = guide(up, up);
  assert.ok(Math.max(...g.spread) < 1e-9, `грани разошлись на ${Math.max(...g.spread)}`);
  const f = up.facets.find(h => h.hinges.includes(0) && h.hinges.includes(1)), q = point3(up, f, [1, 1]);   // правый верхний угол листа
  assert.ok(Math.hypot(q[0], q[1] + 1, q[2] - 1) < 0.02, `угол в ${q.map(v => v.toFixed(3))}, а должен стоять в (0, −1, 1)`);
});

test('все основы «Свободно» складываются', () => {
  for (const [k, b] of Object.entries(BASES)) assert.ok(b.steps.reduce((st, s) => st && step(st, s), sheet()), `основа ${k} не сложилась`);
});

test('расплющивание и лепесток своим жестом: считаются по бумаге и дают ровно шаги рецепта журавлика', () => {
  const C = MODELS.crane.steps, at = n => C.slice(0, n).reduce(step, sheet());
  const key = st => st.facets.map(f => [...f.poly.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]).map(v => v / f.poly.length), ...f.m, f.layer].map(v => v.toFixed(6)).join()).sort().join(';');
  for (const [n, op, p] of [[2, squashAt, [-1, 0]], [4, squashAt, [1, 0]], [5, petalAt, [0, -1]], [7, petalAt, [0, -1]]])
    assert.equal(key(op(at(n), p).next), key(step(at(n), C[n])), `шаг ${n + 1}: ${C[n].say}`);
  // весь журавлик своими шагами; в журнале { op, from }, после JSON складывается так же
  const own = [C[0], C[1], { op: 'squash', from: [-1, 0] }, { flip: true }, { op: 'squash', from: [1, 0] }, { op: 'petal', from: [0, -1] }, { flip: true }, { op: 'petal', from: [0, -1] }, ...C.slice(8)];
  assert.equal(key(JSON.parse(JSON.stringify(own)).reduce(step, sheet())), key(C.reduce(step, sheet())));
  const frog = squashAt(BASES.square.steps.reduce(step, sheet()), [0.5, -0.5]);   // флап квадрата: корешок под 45° к линии флапа
  assert.ok(frog && Math.abs(bbox(frog.next)[0] + 0.5) < 1e-9, 'флап квадрата расплющивается');
  assert.equal(squashAt(sheet(), [0, 0]), null, 'на листе нечего расплющить');
  assert.equal(petalAt(fold(sheet(), [0, 1], [0, -1]), [0, -1]), null, 'у треугольника нет лепестка');
});

test('журавлик складывается целиком, крылья в позе торчат вверх и вниз от тела', () => {
  const st = MODELS.crane.steps.reduce(step, sheet());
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
  const bird = BASES.bird.steps.reduce(step, sheet());
  const st = fold(bird, [0, 0.414], [0, 0], { layers: 1 });
  const moved = st.facets.filter(f => f.hinges.at(-1) === st.folds.length - 1);
  const side = f => Math.sign(f.poly.reduce((s, p) => s + ap(f.m, p)[0], 0));
  assert.equal(new Set(moved.map(side)).size, 2, 'сложились обе половинки');
});

test('оценка: сложнее — сильнее и реже; длинное бьёт издалека; крылатое летает', () => {
  const easy = fold(sheet(), [0, 1], [0, -1]), eu = judge(easy, [{}]).unit;
  const crane = MODELS.crane.steps.reduce(step, sheet()), cj = judge(crane, MODELS.crane.steps);
  assert.ok(cj.unit.hp > eu.hp && cj.unit.every > eu.every);
  assert.ok(cj.unit.fly, 'журавль крылатый');
  const plane = MODELS.plane.steps.reduce(step, sheet());
  assert.ok(judge(plane, MODELS.plane.steps).unit.range > 1, 'самолёт вытянутый');
});

test('бой: на летунов враг отвечает самолётом', () => {
  const b = newBattle(3);
  folded(b, 'p', 'plane');
  while (!Object.keys(b.lines.e).length) tick(b, 1 / 30);
  assert.deepEqual(Object.keys(b.lines.e), ['plane']);
});

test('баланс: 3 с на жест и разные модели — победа, спам моделью в один сгиб — нет', () => {
  const half = [{ from: [0, 1], to: [0, -1] }], cost = id => MODELS[id].steps.length * 3.4 + 0.45;
  MODELS.tst_half = { steps: half, unit: judge(half.reduce(step, sheet()), half).unit };
  const wins = (...ids) => {
    let w = 0;
    for (let s = 1; s <= 10; s++) {
      const b = newBattle(s * 7919);
      let k = 0, next = cost(ids[0]);
      while (!b.over && b.t < 480) {
        tick(b, 1 / 60);
        if (b.t >= next) { folded(b, 'p', ids[k++ % ids.length]); next = b.t + cost(ids[k % ids.length]); }
      }
      w += b.over === 'win';
    }
    return w;
  };
  assert.ok(wins('dog', 'cat', 'cup', 'plane') >= 9);
  assert.equal(wins('tst_half'), 0);
  delete MODELS.tst_half;
});

test('оценка: приподнятый флап — ещё не крылья, два отдельных — крылья', () => {
  const fly = (...steps) => !!judge(steps.reduce(step, sheet()), steps).unit.fly;
  const half = { from: [0, 1], to: [0, -1] }, L = { from: [-1, 0], to: [0, 0] }, R = { from: [1, 0], to: [0, 0] };
  assert.ok(!fly(half, { lift: 0, angle: Math.PI - 0.035 }), 'пополам, приподнято на 2°');
  assert.ok(!fly(half, { lift: 0, angle: Math.PI / 2 }), 'пополам, раскрыто книжкой');
  assert.ok(!fly(L, R, { lift: 0, angle: Math.PI / 2 }), 'поднято одно крыло');
  assert.ok(fly(L, R, { lift: 0, angle: Math.PI / 2 }, { lift: 1, angle: Math.PI / 2 }), 'подняты оба');
  assert.ok(fly(...MODELS.plane.steps) && fly(...MODELS.crane.steps));
});

test('своя модель после сохранения складывается так же: случайные сгибы на всех основах', () => {
  const rnd = rng(7), pick = a => a[Math.floor(rnd() * a.length)], key = st => st.facets.map(f => `${f.m}|${f.layer}`).join(';');
  for (const [id, base] of Object.entries(BASES)) for (let n = 0; n < 4; n++) {
    const start = base.steps.reduce(step, sheet()), log = [];
    let st = start;
    for (let k = 0; k < 12 && log.length < 3; k++) {
      const pts = keyPoints(st), s = { from: pick(pts), to: pick(pts), ...pick([{}, { mountain: true }, { place: 'inside' }, { layers: 1 }]) }, next = step(st, s);
      if (next) { st = next; log.push(s); }
    }
    const again = JSON.parse(JSON.stringify(log)).reduce((a, s) => a && step(a, s), start);
    assert.ok(again && key(again) === key(st), `${id}: ${JSON.stringify(log)}`);
  }
});

test('бой: летуна не бьёт ближний бой, броня режет урон, колючки ранят в ответ', () => {
  const b = newBattle(1);
  MODELS.tst_fly = { unit: { hp: 100, atk: 0, range: 0.5, speed: 0, cd: 9, every: 99, fly: true } };
  MODELS.tst_hit = { unit: { hp: 100, atk: 10, range: 0.5, speed: 0, cd: 1, every: 99 } };
  MODELS.tst_arm = { unit: { hp: 100, atk: 0, range: 0.5, speed: 0, cd: 9, every: 99, armor: 0.5, thorns: 0.5 } };
  b.units.push({ id: 90, side: 'e', type: 'tst_fly', x: 8, lane: 0, hp: 100, max: 100, cd: 0, hit: 0 });
  b.units.push({ id: 91, side: 'p', type: 'tst_hit', x: 8.2, lane: 0, hp: 100, max: 100, cd: 0, hit: 0 });
  tick(b, 0.01);
  assert.equal(b.units.find(u => u.id === 90).hp, 100, 'летун цел');
  b.units = [{ id: 92, side: 'e', type: 'tst_arm', x: 8, lane: 0, hp: 100, max: 100, cd: 0, hit: 0 },
    { id: 93, side: 'p', type: 'tst_hit', x: 8.2, lane: 0, hp: 100, max: 100, cd: 0, hit: 0 }];
  tick(b, 0.01);
  assert.equal(b.units.find(u => u.id === 92).hp, 95);
  assert.equal(b.units.find(u => u.id === 93).hp, 95);
  for (const k of ['tst_fly', 'tst_hit', 'tst_arm']) delete MODELS[k];
});
