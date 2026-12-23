import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelData, levelCode, readLevel, pdf, pack, stepsOf, piecesOf, shelfLevel, shelfRec, sheetName, saysOf, foldLines, halfway, netMoves, describe } from './share.js';
import { sheet, step, turn, SYM, shapeKey } from './paper.js';
import { MODELS, SHEETS } from './models.js';

const data = levelData('Пёс «мой»', 'red', MODELS.dog.steps.slice(0, 3));

test('уровень: код и JSON читаются обратно, чужое — нет', () => {
  assert.deepEqual(readLevel(levelCode(data)), data);
  assert.deepEqual(readLevel('мусор до ' + levelCode(data) + '\nи после'), data);
  assert.deepEqual(readLevel(JSON.stringify(data)), data);
  for (const bad of ['', '{}', 'SHAPE-UP-FOLD !!!', JSON.stringify({ ...data, steps: [] })]) assert.throws(() => readLevel(bad));
});

test('PDF: страницы по ссылкам xref на месте, уровень внутри находится', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), bytes = pdf([{ jpeg, w: 10, h: 14 }, { jpeg, w: 10, h: 14 }], levelCode(data));
  const text = new TextDecoder('latin1').decode(bytes);
  assert.match(text, /^%PDF-1\.4\n/);
  assert.deepEqual(readLevel(new TextDecoder().decode(bytes)), data);   // так файл читает игра
  assert.match(text, /\/Count 2 /);
  const xref = +text.match(/startxref\n(\d+)/)[1];
  assert.equal(text.slice(xref, xref + 4), 'xref');
  const offs = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
  assert.equal(offs.length, 8);
  offs.forEach((o, i) => assert.equal(text.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
  assert.deepEqual(readLevel(text), data);
});

test('уровень из кода складывается с листа шаг за шагом', () => {
  const st = readLevel(levelCode(data)).steps.reduce((a, s) => a && step(a, s), sheet());
  assert.ok(st && st.folds.length === 3);
});

test('журавлик: расплющивания и лепестки едут ссылками на рецепт и складываются обратно, в любую сторону', () => {
  for (const k of [0, 2, 5]) {
    const steps = MODELS.crane.steps.map(s => turn(s, SYM[k])), code = levelCode(levelData('Журавлик', 'red', steps.map(pack)));
    const back = stepsOf(readLevel(code));
    assert.equal(code.match(/./g).length < 3000, true, `код ${code.length} знаков`);
    back.forEach((s, i) => assert.ok(s === steps[i] || JSON.stringify(s) === JSON.stringify(steps[i]), `шаг ${i}`));
    assert.equal(shapeKey(back.reduce((a, s) => a && step(a, s), sheet())), shapeKey(steps.reduce((a, s) => a && step(a, s), sheet())));
  }
  assert.throws(() => stepsOf({ steps: [{ ref: ['__proto__', 0, 0, 0] }] }));
  assert.throws(() => stepsOf({ steps: [{ ref: ['crane', 0, 'constructor', 0] }] }));
});

test('«Раскрыть» вне рецепта едет своим шагом: считается по бумаге и складывается обратно тем же листом', () => {
  const steps = [...MODELS.crane.steps.slice(0, 5), { op: 'squash', from: [0.5, -0.5] }];   // флап квадрата вбок — «лягушка», такого шага нет ни в одной модели
  const packed = steps.map(pack), back = stepsOf(readLevel(levelCode(levelData('Лягушка', 'red', packed))));
  assert.deepEqual(packed.at(-1), { op: 'squash', from: [0.5, -0.5] });
  assert.ok(back.at(-1).parts && back.at(-1).to, 'у шага есть стрелка и куски — подсказка и PDF его рисуют');
  assert.equal(shapeKey(back.reduce(step, sheet())), shapeKey(steps.reduce(step, sheet())));
  assert.throws(() => stepsOf(levelData('x', 'red', [{ op: 'petal', from: [0, -1] }])), 'на чистом листе раскрывать нечего');
});

test('форма листа: у всех площадь 2, едет в уровне, чужая — не уровень', () => {
  const area = q => Math.abs(q.reduce((a, [x, y], i) => { const [u, w] = q[(i + 1) % q.length]; return a + x * w - u * y; }, 0)) / 2;
  for (const [id, s] of Object.entries(SHEETS)) {
    const st = sheet(s.pieces), data = readLevel(levelCode(levelData('x', 'red', [{ flip: true }], id)));
    assert.ok(Math.abs(st.facets.reduce((a, f) => a + area(f.poly), 0) - 2) < 1e-9, id);
    assert.deepEqual(piecesOf(data), s.pieces, id); assert.equal(stepsOf(data).length, 1);
  }
  assert.throws(() => piecesOf({ sheet: 'constructor' }));
});

test('полка: каждая модель игры уезжает файлом и встаёт обратно той же, и открывается уровнем', () => {
  for (const id in MODELS) {
    const M = MODELS[id]; if (M.hole || M.stage) continue;
    const x = { id, name: M.name, paper: 'red', t: 1, pose: '1.AA==' }, d = readLevel(levelCode(shelfLevel(x, 'Моя')));
    const { name, ...r } = shelfRec(d); assert.deepEqual(r, { id, paper: 'red', pose: '1.AA==' }, id);
    const a = stepsOf(d).reduce(step, sheet(piecesOf(d))), b = [...(M.pre ?? []), ...M.steps].reduce(step, sheet(M.paper));
    assert.equal(shapeKey(a), shapeKey(b), id); assert.ok(sheetName(d.sheet), id);
  }
});

test('полка: своя фигурка — с углами и листом; обычный уровень встаёт тоже; чужому имени модели без её шагов не верим', () => {
  const s = MODELS.dog.steps.slice(0, 2), n = s.reduce(step, sheet()).folds.length, fold = { steps: s, ang: Array.from({ length: n }, (_, i) => (i ? 1.2 : null)) };
  const x = { id: 'free', name: 'Угол', paper: 'red', fold };
  assert.deepEqual(shelfRec(readLevel(levelCode(shelfLevel(x, x.name)))), x);
  assert.deepEqual(shelfRec(data).fold.ang.every(a => a === null), true);
  const fake = { ...levelData('<b>Я</b>', 'red', s), shelf: { id: 'crane', pose: 5 } }, r = shelfRec(fake);
  assert.equal(r.id, 'free'); assert.equal(r.name, 'bЯ/b'); assert.equal('pose' in r, false);
  assert.throws(() => shelfRec(levelData('a', 'red', [{ flip: true }])));
  assert.equal(shelfLevel({ id: 'free', name: 'x', paper: 'red', img: 'data:' }, 'x'), null);
  assert.ok(shelfRec(shelfLevel({ id: 'my1', paper: 'red' }, 'Своя', data)).fold);
});

test('PDF: линия сгиба есть у каждого шага и лежит только там, где бумага сгибается; подписи — свои у каждой модели', () => {
  const len = l => Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]); let beak = null;
  for (const id in MODELS) {
    const M = MODELS[id]; if (M.hole || M.stage) continue;
    const d = shelfLevel({ id, paper: 'red' }, 'x'), says = saysOf(d), steps = stepsOf(d); let st = sheet(piecesOf(d));
    assert.equal(says?.length, steps.length, id);
    steps.forEach((s, i) => {
      const next = step(st, s);
      if (!s.flip && !s.open) for (const p of s.parts ?? [s]) {
        const ls = foldLines(st, next, p); assert.ok(ls.length && ls.every(l => len(l) > 1e-4), `${id} ${i + 1}`);
        if (id === 'crane' && i === 11) beak = ls.reduce((a, l) => a + len(l), 0);
      }
      st = next;
    });
  }
  assert.ok(beak < 0.2, `клюв ${beak}`);
  assert.equal(saysOf(levelData('a', 'red', MODELS.dog.steps.slice(0, 2))), null);
});

test('PDF: у сложения по нескольким линиям — от одной до трёх стрелок, бумага на полпути не рвётся', () => {
  for (const id in MODELS) {
    const M = MODELS[id]; if (M.hole || M.stage) continue;
    const d = shelfLevel({ id, paper: 'red' }, 'x'); let st = sheet(piecesOf(d));
    stepsOf(d).forEach((s, i) => {
      const next = step(st, s);
      if (s.parts && !(id === 'crane' && i === 8)) {   // девятый шаг журавлика — не сложение, а сгиб с двух сторон
        const n = netMoves(st, next, s).length; assert.ok(n >= 1 && n <= 4, `${id} ${i + 1}: стрелок ${n}`);
        const { m, x } = halfway(st, next); assert.ok(x.every(Number.isFinite));
        for (const [a, b] of m.tris) { const L = Math.hypot(m.verts[a][0] - m.verts[b][0], m.verts[a][1] - m.verts[b][1]), l = Math.hypot(...[0, 1, 2].map(k => x[a * 3 + k] - x[b * 3 + k])); assert.ok(Math.abs(L - l) < 0.03, `${id} ${i + 1}: ${L} ${l}`); }
      }
      st = next;
    });
  }
});

test('подпись из сгиба: угол, край и куда; слова есть на всех языках; поворот стола едет в файле', async () => {
  const { DICT } = await import('./i18n.js'), st = sheet(), said = (from, to, o = {}) => describe(st, { from, to, ...o }).filter(Boolean).join(' ');
  assert.equal(said([0, 1], [0, -1]), 'Верхний угол к нижнему углу'); assert.equal(said([-1, 0], [0, 0], { mountain: true }), 'Левый угол к середине назад');
  assert.equal(said([0.5, 0.5], [0, 0]), 'Правый верхний край к середине'); assert.equal(said([1, 0], [0.4, 0]), 'Правый угол влево');
  for (const id in MODELS) {
    const M = MODELS[id]; if (M.hole || M.stage) continue;
    const d = shelfLevel({ id, paper: 'red' }, 'x'); let s0 = sheet(piecesOf(d));
    for (const s of stepsOf(d)) { if (s.from && !s.parts && !s.open) for (const w of describe(s0, s).filter(Boolean)) for (const l of ['en', 'es', 'ja']) assert.ok(DICT[l][w], `${l}: ${w}`); s0 = step(s0, s); }
  }
  const f = { id: 'free', paper: 'red', fold: { turn: 1.571, steps: data.steps, ang: [] } }, d = readLevel(levelCode(shelfLevel(f, 'я')));
  assert.equal(d.turn, 1.571); assert.equal(shelfRec(d).fold.turn, 1.571); assert.equal('turn' in levelData('a', 'red', data.steps, 'square', Math.PI * 2), false);
});
