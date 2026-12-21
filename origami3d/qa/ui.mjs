// Игра мышью, клавишами и касанием в настоящем Chrome: node qa/ui.mjs. Номера — из qa/critic-2026-12-19.md.
// Нужен сервер игры на :8765 и Chrome без окна:
// "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9333 --no-first-run --use-angle=metal --user-data-dir="$(mktemp -d)" &
import { open } from './cdp.mjs'; import { writeFileSync, mkdirSync } from 'node:fs';
const U = 'http://127.0.0.1:8765/index.html'; const SHOTS = `${import.meta.dirname}/shots/ui`; mkdirSync(SHOTS, { recursive: true });
let bad = 0; const ok = (name, cond, extra) => { if (!cond) bad++; console.log(`${cond ? '✓' : '✗'} ${name}${extra === undefined ? '' : ' — ' + extra}`); };
const tick = async (p, n = 30) => { for (let i = 0; i < n; i++) await p.ev('__tick(1000/60)'); };
const mouse = (p, type, x, y, buttons = 0, modifiers = 0) => p.send('Input.dispatchMouseEvent', { type, x, y, modifiers, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const key = async (p, k) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }); await tick(p, 2); };
async function grab(p, A, B, mod = 0, n = 16) {
  await mouse(p, 'mouseMoved', A[0] - 1, A[1]); await mouse(p, 'mouseMoved', A[0], A[1]); await tick(p, 1);
  await mouse(p, 'mousePressed', A[0], A[1], 1, mod);
  for (let i = 1; i <= n; i++) { await mouse(p, 'mouseMoved', A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n, 1, mod); await tick(p, 2); }
}
const drop = async (p, B, wait = 90) => { await mouse(p, 'mouseReleased', B[0], B[1]); await tick(p, wait); };
const drag = async (p, A, B, wait) => { await grab(p, A, B); await drop(p, B, wait); };
const at = (p, q) => p.ev(`ori.toScreen(${JSON.stringify(q)})`);
const shot = async (p, name, width, height) => { const s = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } }); writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(s.result.data, 'base64')); };
const same = p => p.ev(`(async () => { const { sheet, step } = await import('./paper.js'), { BASES } = await import('./models.js'); const d = ori.desk, key = st => st ? st.facets.map(f => f.m.map(v => v.toFixed(5)) + '|' + f.layer).join(';') : 'null'; return key([...BASES[d.base].steps, ...d.log].reduce((a, s) => a && step(a, s), sheet())) === key(d.st); })()`);
const cur = p => p.ev(`(async () => { const { MODELS } = await import('./models.js'); const s = MODELS[ori.desk.id].steps[ori.desk.i]; return s && { A: ori.toScreen(s.from), B: ori.toScreen(s.to) }; })()`);
const fold = async (p, wait) => { const s = await cur(p); await drag(p, s.A, s.B, wait); };
const empty = p => p.ev(`(() => { const c = document.querySelector('#table'), r = c.getBoundingClientRect(); for (let y = r.bottom - 40; y > r.top; y -= 15) for (let x = r.left + 10; x < r.right - 120; x += 15) if (document.elementFromPoint(x, y) === c && !ori.table.pick({ clientX: x, clientY: y })) return [x, y]; })()`);   // пустой стол
const errs = p => p.logs.filter(l => !/пропущена/.test(l));

// № 1, 18, 10, 20: армия
let p = await open(U, 1440, 900); await p.ev("localStorage.removeItem('origami.army')"); await p.close();
p = await open(U + '#ws=kite', 1440, 900); await tick(p, 20); await key(p, 'm');
await drag(p, await at(p, [2 - Math.SQRT2, 1 - Math.SQRT2]), await at(p, [0, 1]));
ok('№1 тот же сгиб, что у критика', (await p.ev('ori.desk.log.length === 1 && Math.hypot(ori.desk.log[0].to[0], ori.desk.log[0].to[1] - 1) < 1e-9')) && await same(p), await p.ev('JSON.stringify(ori.desk.log[0])'));
await p.ev(`(() => { const i = document.querySelector('#armyName'); i.value = '<i>Кот"ик</i>'; i.dispatchEvent(new Event('input')); document.querySelector('#toArmy').click(); })()`); await tick(p, 30);
ok('№1 «В армию» без ошибки', !errs(p).length && (await p.ev('ori.army.length')) === 1, errs(p)[0]);
ok('№18 имя выводится текстом', await p.ev(`[...document.querySelectorAll('.card b')].some(b => b.textContent === '<i>Кот"ик</i>' && !b.children.length)`));
const id = await p.ev('ori.army[0]?.id'); await p.ev("(() => { const a = JSON.parse(localStorage.getItem('origami.army')); a[0].unit.hp = 9999; localStorage.setItem('origami.army', JSON.stringify(a)); })()"); await p.close();
p = await open(U, 1440, 900); await tick(p, 5); await p.ev("ori.go('battle')"); await tick(p, 30);
ok('№1 после перезагрузки бой идёт, карточка есть', !errs(p).length && (await p.ev("document.querySelectorAll('.card').length")) === 6, errs(p)[0]); ok('старые статы пересчитаны при загрузке', (await p.ev('ori.army[0].unit.hp')) < 500, await p.ev('ori.army[0].unit.hp')); await p.close();
p = await open(U + '#ws=' + id, 1440, 900); await tick(p, 10); await p.ev("window.confirm = () => true; document.querySelector('.del').click()"); await tick(p, 10);
ok('№10 своя модель удаляется', (await p.ev("[ori.army.length, localStorage.getItem('origami.army'), ori.desk.id].join()")) === '0,[],dog', errs(p)[0]);
for (const [what, v] of [['битые записи', JSON.stringify([{ id: 'cbad', name: 'Битая', custom: true, steps: [{ from: [5, 5], to: [9, 9] }], eyes: [], rot: 0, unit: {} }, null, { id: 'cx' }])], ['не JSON', '{oops']]) {
  await p.ev(`localStorage.setItem('origami.army', ${JSON.stringify(v)})`); await p.close();
  p = await open(U, 1440, 900); await tick(p, 5); await p.ev("ori.go('battle')"); await tick(p, 30);
  ok(`№1 в хранилище ${what}: игра работает`, !errs(p).length && (await p.ev("document.querySelectorAll('.card').length")) === 5, errs(p)[0]);
}
await p.ev("localStorage.removeItem('origami.army')"); await p.close();

// № 2, 3, 4: жест и клавиши
p = await open(U + '#ws=sheet', 1440, 900); await tick(p, 20);
let A = await at(p, [0, 1]), B = await at(p, [0, -1]); await grab(p, A, B); await key(p, 'f'); await drop(p, B);
ok('№2 F посреди жеста: рецепт = лист', (await p.ev('ori.desk.log.length')) === 1 && await same(p));
A = await at(p, [-1, 0]); B = await at(p, [0, -1]); await grab(p, A, B); await key(p, 'z'); await drop(p, B);
ok('№2 Z посреди жеста: рецепт = лист', (await p.ev('ori.desk.log.length')) === 2 && await same(p));
A = await at(p, [1, 0]); B = await at(p, [0, -1]); await grab(p, A, B, 8); await drop(p, B);
ok('Shift отпущен раньше мыши: в рецепте гора, рецепт = лист', (await p.ev('ori.desk.log[2]?.mountain')) === true && await same(p));
await p.ev("document.querySelector('[data-do=reset]').click()"); await tick(p, 10);
await drag(p, await at(p, [0, 1]), await at(p, [0, -1])); await key(p, 'a'); A = await at(p, [0, -0.5]); await drag(p, A, [A[0], A[1] - 120]);
ok('№3 «Поднять» берёт лежащий флап', (await p.ev('ori.desk.log[1]?.lift')) === 0, await p.ev("(ori.desk.log[1]?.angle * 180 / Math.PI).toFixed(0) + '°'"));
ok('№4 один поднятый флап не даёт полёта', !(await p.ev("document.querySelector('#judge').textContent")).includes('Крылатый')); ok('ошибок в консоли нет', !errs(p).length, errs(p)[0]); await p.close();

// № 6, 7: бой
p = await open(U, 1440, 900); await tick(p, 5); await p.ev("document.querySelector('[data-go=battle]').click()"); await tick(p, 20);
await key(p, '2'); await fold(p); await fold(p); await key(p, '1');
ok('№7 карточка помнит начатое', (await p.ev("document.querySelectorAll('.card .lv')[1].textContent")).includes('начат 2/4'), await p.ev("document.querySelectorAll('.card .lv')[1].textContent"));
await fold(p); await fold(p); await fold(p, 1); await key(p, '2');
ok('№7 последний сгиб и сразу другая карточка: юнит вышел, начатое вернулось', (await p.ev('[ori.battle.lines.p.dog, ori.desk.id, ori.desk.i].join()')) === '1,cat,2', await p.ev('[ori.battle.lines.p.dog, ori.desk.id, ori.desk.i].join()'));
await tick(p, 60); ok('через секунду карточка не перескочила', (await p.ev('[ori.desk.id, ori.desk.i].join()')) === 'cat,2');
await shot(p, 'battle', 1440, 900);
const t0 = await p.ev('ori.battle.t'); await key(p, 'Escape'); await tick(p, 60);
ok('№6 Esc — пауза и меню с «Продолжить бой»', (await p.ev('ori.battle.t')) === t0 && !(await p.ev("document.querySelector('#menu').hidden || document.querySelector('[data-go=resume]').hidden")));
await shot(p, 'pause', 1440, 900);
await p.ev("document.querySelector('#menu [data-go=ws]').click()"); await tick(p, 20); await fold(p); await p.ev("document.querySelector('[data-do=menu]').click()"); await tick(p, 5);
await p.ev("document.querySelector('[data-go=resume]').click()"); await tick(p, 60);
ok('№6 вернулся из мастерской: тот же бой, тот же лист', (await p.ev('[ori.battle.lines.p.dog, ori.desk.id, ori.desk.i].join()')) === '1,cat,2' && (await p.ev('ori.battle.t')) > t0);
await fold(p); await p.ev("ori.go('menu'); ori.go('ws')"); await tick(p, 20); ok('мастерская тоже помнит лист', (await p.ev('[ori.desk.id, ori.desk.i].join()')) === 'dog,1');
ok('ошибок в консоли нет', !errs(p).length, errs(p)[0]); await p.close();

// № 9, 13
p = await open(U + '#ws=dog', 1440, 900); await tick(p, 20); let s = await cur(p); await drag(p, s.A, [s.A[0] + (s.B[0] - s.A[0]) * 0.3, s.A[1] + (s.B[1] - s.A[1]) * 0.3]);
ok('№9 недотянул', (await p.ev("document.querySelector('#say').textContent")).includes('Тяни дальше'));
await p.close(); p = await open(U + '#ws=dog&auto', 1440, 900); await tick(p, 500); const spun = await p.ev('ori.table.controls.getAzimuthalAngle()'); await p.ev("ori.go('battle')"); await tick(p, 90);
ok('№13 бой открывается ровно', Math.abs(await p.ev('ori.table.controls.getAzimuthalAngle()')) < 1e-6, `до боя стол был повёрнут на ${(spun * 180 / Math.PI).toFixed(0)}°`); await p.close();

// № 12: вид крутится во все стороны, но не под стол
p = await open(U + '#ws=dog', 1440, 900); await tick(p, 20); const F = await empty(p); await drag(p, F, [F[0] + 300, F[1] - 700]); await drag(p, F, [F[0], F[1] - 700]);
const [polar, azimuth, camZ] = await p.ev('[ori.table.controls.getPolarAngle(), ori.table.controls.getAzimuthalAngle(), ori.table.controls.object.position.z]');
ok('№12 вид крутится, под стол не уходит', polar > 1.4 && polar < Math.PI / 2 && camZ > 0 && Math.abs(azimuth) > 0.5, `наклон ${(polar * 180 / Math.PI).toFixed(0)}°, поворот ${(azimuth * 180 / Math.PI).toFixed(0)}°, камера на ${camZ.toFixed(2)} над столом`);
await shot(p, 'low', 1440, 900); await p.close();

// № 16, 11: размеры, телефон, касание
for (const [w, h] of [[1440, 900], [1024, 640]]) { p = await open(U + '#ws=sheet', w, h); await tick(p, 20); ok(`№16 ${w}×${h}: без горизонтальной прокрутки`, (await p.ev("(() => { const c = document.querySelector('#cards'); return c.scrollWidth - c.clientWidth; })()")) <= 0); await shot(p, `ws-${w}`, w, h); await p.ev("ori.go('battle')"); await tick(p, 20); await shot(p, `battle-${w}`, w, h); await p.close(); }
p = await open(U, 390, 844); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await tick(p, 5); await p.ev("ori.go('battle')"); await tick(p, 20);
const touch = (type, x, y) => p.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const swipe = async (A, B) => { await touch('touchStart', ...A); for (let i = 1; i <= 16; i++) { await touch('touchMove', A[0] + (B[0] - A[0]) * i / 16, A[1] + (B[1] - A[1]) * i / 16); await tick(p, 2); } await touch('touchEnd'); await tick(p, 90); };
s = await cur(p); await swipe(s.A.slice(0, 2), s.B.slice(0, 2)); ok('№11 телефон: сгиб пальцем', (await p.ev('ori.desk.i')) === 1, 'стол ' + await p.ev("(() => { const c = document.querySelector('#table'); return c.clientWidth + '×' + c.clientHeight; })()"));
const E = await empty(p);
await swipe(E, [E[0] + 100, E[1] + 20]); ok('№11 телефон: палец мимо бумаги крутит стол, не складывает', Math.abs(await p.ev('ori.table.controls.getAzimuthalAngle()')) > 0.1 && (await p.ev('ori.desk.i')) === 1);
await shot(p, 'phone-battle', 390, 844); await p.ev("ori.go('ws')"); await tick(p, 10); await p.ev('ori.startModel(null)'); await tick(p, 10); await shot(p, 'phone-ws', 390, 844);
await swipe(await at(p, [0, 1]), await at(p, [0, -1])); await swipe(await at(p, [1, 0]), await at(p, [-1, 0]));
const Q = await p.ev("(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Расплющить')), r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
await p.send('Input.synthesizeTapGesture', { x: Q[0], y: Q[1] }); await tick(p, 5); await swipe(await at(p, [-1, 0]), await at(p, [0, -1]));
ok('телефон: в «Свободно» пальцем — два сгиба и расплющивание', (await p.ev('ori.desk.log.map(s => s.op || "fold").join()')) === 'fold,fold,squash', await p.ev('ori.desk.log.map(s => s.op || "fold").join() + " " + (ori.desk.msg || "")'));
ok('ошибок в консоли нет', !errs(p).length, errs(p)[0]); await p.close();

// Журавлик целиком мышью: по рецепту и в «Свободно» по подсказке
for (const [hash, done] of [['#ws=crane', 'ori.desk.i'], ['#ws=sheet', 'ori.desk.recs.length']]) {
  p = await open(U + hash, 1000, 650); await tick(p, 20); if (hash === '#ws=sheet') { await p.ev("document.querySelector('[data-do=hint]').click()"); await tick(p, 5); }
  const next = () => p.ev(`(async () => { const { MODELS } = await import('./models.js'); const s = MODELS.crane.steps[${done}]; return s && { flip: !!s.flip, A: s.from && ori.toScreen(s.from), B: s.to && ori.toScreen(s.to) }; })()`);
  let k = 0; for (let q = await next(); q && k < 20; q = await next(), k++) { if (q.flip) await tick(p, 100); else await drag(p, q.A, q.B); }
  ok(`журавлик мышью ${hash === '#ws=crane' ? 'по рецепту' : 'в «Свободно» по подсказке'}`, (await p.ev(done)) === 15 && !errs(p).length, `шагов ${await p.ev(done)} из 15`); await p.close();
}
// Стакан и самолёт своими жестами, с листа, отпуская на глаз: промах — в единицах листа, 0,01 ≈ 3 пикселя
const A0 = 2 - Math.SQRT2, S2 = Math.SQRT2;
for (const [dx, dy] of [[0, 0], [0.01, -0.01], [0, -0.02], [-0.01, 0.01]]) for (const [what, steps] of [
  ['стакан', [['v', [0, -1], [0, 1]], ['', [-1, 0], [S2 - 1, A0]], ['', [1, 0], [1 - S2, A0]], ['lv', [0, 1], [0, 2 * A0 - 1]], ['m', [0, 1], [0, 2 * A0 - 1]]]],
  ['самолёт', [['v', [1, 0], [-1, 0]], ['', [-1, 0], [1, 0]], ['', [-1, 0], [0, 1 - S2]], ['', [1, 0], [0, 1 - S2]], ['m', [-0.3, 0], [0.3, 0]], ['lv', [0.3, 0], [0.1, 0]], ['m', [0.3, 0], [0.1, 0]]]]]) {
  p = await open(U + '#ws=sheet', 1440, 900); await tick(p, 20); let miss = '';
  for (const [k, a, b] of steps) { for (const c of k) await key(p, c); const n = await p.ev('ori.desk.log.length'); await drag(p, await at(p, a), await at(p, [b[0] + dx, b[1] + dy])); if ((await p.ev('ori.desk.log.length')) === n) miss ||= `${a} → ${b}: ${await p.ev('ori.desk.msg || "сгиба нет"')}`; }
  ok(`${what} целиком своими жестами, промах ${dx}/${dy}`, !miss && !errs(p).length, miss || undefined); await p.close();
}
// Своими жестами, без подсказки: с листа до птицы — мышь, Q (расплющить), P (лепесток), F; модель живёт в армии
p = await open(U + '#ws=sheet', 1440, 900); await p.ev("localStorage.removeItem('origami.army')"); await tick(p, 20);
const gest = async (k, a, b) => { if (k) await key(p, k); await drag(p, await at(p, a), await at(p, b)); };
const isBase = base => p.ev(`(async () => { const { sheet, step } = await import('./paper.js'), { BASES } = await import('./models.js'); const key = st => st.facets.map(f => f.m.map(v => v.toFixed(5)) + '|' + f.poly.flat().map(v => v.toFixed(5)) + '|' + f.layer).sort().join(';'); return key(ori.desk.st) === key(BASES['${base}'].steps.reduce(step, sheet())); })()`);
await gest('q', [0, 0], [0.3, -0.3]);
ok('Q на голом листе: сгиба нет, сказано почему', (await p.ev("ori.desk.log.length")) === 0 && (await p.ev("document.querySelector('#say').textContent")).includes('нечего расплющить'));
const UP = [0, 2 * (Math.SQRT1_2 - 1) + 1];
await gest('v', [0, 1], [0, -1]); await gest(null, [1, 0], [-1, 0]); await gest('q', [-1, 0], [0, -1]); await key(p, 'f'); await tick(p, 60); await gest('q', [1, 0], [0, -1]);
ok('своими жестами: квадрат (дважды Q)', await isBase('square'), await p.ev('JSON.stringify(ori.desk.log.map(s => s.op || (s.flip ? "flip" : "fold")))'));
await shot(p, 'own-square', 1440, 900);
await gest('p', [0, -1], UP); await key(p, 'f'); await tick(p, 60); await gest('p', [0, -1], UP);
ok('своими жестами: птица (дважды P)', await isBase('bird'), await p.ev('JSON.stringify(ori.desk.log.map(s => s.op || (s.flip ? "flip" : "fold")))'));
await shot(p, 'own-bird', 1440, 900);
const isStep = n => p.ev(`(async () => { const { sheet, step } = await import('./paper.js'), { MODELS } = await import('./models.js'); const key = st => st.facets.map(f => f.m.map(v => v.toFixed(5)) + '|' + f.poly.flat().map(v => v.toFixed(5)) + '|' + f.layer).sort().join(';'); return key(ori.desk.st) === key(MODELS.crane.steps.slice(0, ${n}).reduce(step, sheet())); })()`);
// сузить ноги: середину края ноги — к средней линии, отпустить на глаз рядом; магнит «край к линии» ставит точно
const Y = -1 + Math.hypot(0.1464, 0.3536);
await key(p, 'l'); await gest('v', [-0.15, -0.64], [0.012, Y + 0.015]); await gest(null, [0.15, -0.64], [-0.012, Y + 0.015]);
await gest('m', [-0.15, -0.64], [0.012, Y + 0.015]); await gest(null, [0.15, -0.64], [-0.012, Y + 0.015]);
ok('своими жестами: ноги сужены точно, как в рецепте (отпустил на глаз)', await isStep(9), await p.ev('JSON.stringify(ori.desk.log.slice(-4).map(s => s.to.map(v => +v.toFixed(3))))'));
const Cr = await p.ev(`(async () => { const { MODELS } = await import('./models.js'); return MODELS.crane.steps.slice(9, 14).map(s => [s.from, s.to]); })()`);
await key(p, 'l'); await key(p, 'l'); await key(p, 'l');   // слои: все
for (const [a, b] of Cr.slice(0, 2)) await gest('r', a, b);
ok('своими жестами: шея и хвост (R) — как в рецепте', await isStep(11), `шагов в журнале ${await p.ev('ori.desk.log.length')}`);
await gest('r', Cr[2][0], Cr[2][1]);   // голову берут за кончик шеи — магнит кладёт руку туда, голова выходит своя
await key(p, 'l'); await gest('v', ...Cr[3]); await gest('m', ...Cr[4]);
const wings = await p.ev('JSON.stringify(ori.desk.log.slice(-2).map(s => s.to.map(v => +v.toFixed(4))))');
ok('своими жестами: журавлик целиком, без подсказки; крылья по линии через основания шеи и хвоста', (await p.ev('ori.desk.log.length')) === 17 && wings === JSON.stringify([Cr[3][1], Cr[4][1]].map(q => q.map(v => +v.toFixed(4)))) && !errs(p).length, `журнал ${await p.ev('ori.desk.log.length')}, крылья ${wings}`);
await shot(p, 'own-crane', 1440, 900);
await p.ev(`(() => { const i = document.querySelector('#armyName'); i.value = 'Птица'; i.dispatchEvent(new Event('input')); document.querySelector('#toArmy').click(); })()`); await tick(p, 30); await p.close();
p = await open(U, 1440, 900); await tick(p, 5);
ok('птица со своими Q и P живёт в армии после перезагрузки', (await p.ev("ori.army.length === 1 && ori.army[0].steps.filter(s => s.op).length === 4")) && !errs(p).length, errs(p)[0]);
await p.ev("localStorage.removeItem('origami.army')"); await p.close();

// Уровни: выбор бумаги перед складыванием, шаги жестом, финал со звёздами и снимок на полку; «Показать шаг» стоит звезды
for (const [w, h] of [[1440, 900], [390, 844]]) {
  p = await open(U, w, h); await p.ev("['stars', 'shelf', 'paper'].forEach(k => localStorage.removeItem('origami.' + k))"); await p.close();
  p = await open(U + '#play=dog', w, h); await tick(p, 20);
  ok(`уровни ${w}: сначала выбор бумаги — 4 группы, в «Классике» 7 листов`, await p.ev("!document.querySelector('#intro').hidden && document.querySelectorAll('#groups button').length === 4 && document.querySelectorAll('#swatches button').length === 7"));
  await p.ev("document.querySelector('#groups button:nth-child(4)').click()"); await tick(p, 2);
  ok(`уровни ${w}: во «Фракталах» 6 листов с обложками`, await p.ev("[...document.querySelectorAll('#swatches button')].filter(b => b.style.backgroundImage.startsWith('url(\"data:image/png')).length === 6"));
  await p.ev("document.querySelector('#groups button:nth-child(1)').click()"); await tick(p, 2);
  await p.ev("document.querySelector('#swatches button:nth-child(5)').click(); document.querySelector('[data-act=start]').click()"); await tick(p, 5);
  ok(`уровни ${w}: бумага запомнилась, шаг крупно`, (await p.ev("localStorage.getItem('origami.paper') + ' ' + document.querySelector('#stepText').textContent")) === '"dots" Верхний угол к нижнему');
  for (let k = 0; k < 3; k++) await fold(p);
  await tick(p, 150); await shot(p, `level-${w}`, w, h);
  ok(`уровни ${w}: пёс сложен — 3 звезды, снимок на полке`, (await p.ev("[localStorage.getItem('origami.stars'), JSON.parse(localStorage.getItem('origami.shelf'))[0].img.startsWith('data:image/'), document.querySelectorAll('#winStars i.on').length, !document.querySelector('#win').hidden].join()")) === '{"dog":3},true,3,true', errs(p)[0]);
  await p.ev("document.querySelector('[data-act=again]').click()"); await tick(p, 5); await p.ev("document.querySelector('[data-act=start]').click()"); await tick(p, 5);
  for (let k = 0; k < 3; k++) { await p.ev("document.querySelector('[data-act=show]').click()"); await tick(p, 90); }
  await tick(p, 150);
  ok(`уровни ${w}: с подсказкой — 2 звезды, лучший результат не теряется`, (await p.ev("[document.querySelectorAll('#winStars i.on').length, localStorage.getItem('origami.stars'), JSON.parse(localStorage.getItem('origami.shelf')).length].join()")) === '2,{"dog":3},2');
  await p.ev("document.querySelector('[data-act=shelf]').click()"); await tick(p, 5);
  ok(`уровни ${w}: на полке две поделки`, (await p.ev("document.querySelectorAll('#shelfItems img').length")) === 2 && !errs(p).length, errs(p)[0]); await p.close();
}
p = await open(U, 1440, 900); await p.ev("['stars', 'shelf', 'paper'].forEach(k => localStorage.removeItem('origami.' + k))"); await p.close();
console.log(bad ? `НЕ ПРОШЛО: ${bad}` : 'ВСЁ ПРОШЛО'); process.exit(bad ? 1 : 0);
