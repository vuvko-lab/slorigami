// Игра мышью, клавишами и касанием в настоящем Chrome: node qa/ui.mjs. Снимки — в qa/shots/ui.
// Нужен сервер игры на :8765 и Chrome без окна:
// "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9333 --no-first-run --use-angle=metal --user-data-dir="$(mktemp -d)" &
import { open } from './cdp.mjs'; import { writeFileSync, mkdirSync } from 'node:fs'; import { LEVELS } from '../models.js';
const U = 'http://127.0.0.1:8765/index.html'; const SHOTS = `${import.meta.dirname}/shots/ui`; mkdirSync(SHOTS, { recursive: true });
let bad = 0; const ok = (name, cond, extra) => { if (!cond) bad++; console.log(`${cond ? '✓' : '✗'} ${name}${extra === undefined ? '' : ' — ' + extra}`); };
const tick = async (p, n = 30) => { for (let i = 0; i < n; i++) await p.ev('__tick(1000/60)'); };
const mouse = (p, type, x, y, buttons = 0) => p.send('Input.dispatchMouseEvent', { type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const key = async (p, k) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }); await tick(p, 2); };
async function drag(p, A, B, wait = 90, n = 16) {
  await mouse(p, 'mouseMoved', A[0] - 1, A[1]); await mouse(p, 'mouseMoved', A[0], A[1]); await tick(p, 1);
  await mouse(p, 'mousePressed', A[0], A[1], 1);
  for (let i = 1; i <= n; i++) { await mouse(p, 'mouseMoved', A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n, 1); await tick(p, 2); }
  await mouse(p, 'mouseReleased', B[0], B[1]); await tick(p, wait);
}
const at = (p, q) => p.ev(`ori.toScreen(${JSON.stringify(q)})`);
const click = async (p, sel) => { await p.ev(`document.querySelector('${sel}').click()`); await tick(p, 3); };
const shown = (p, sel) => p.ev(`!document.querySelector('${sel}').hidden`);
const shot = async (p, name, width, height) => { const s = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } }); writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(s.result.data, 'base64')); };
const steps = (p, id) => p.ev(`import('./models.js').then(m => JSON.parse(JSON.stringify(m.MODELS['${id}'].steps.map(s => ({ from: s.from, to: s.to, flip: !!s.flip, open: !!s.open })))))`);
const empty = p => p.ev(`(() => { const c = document.querySelector('#table'), r = c.getBoundingClientRect(); for (let y = r.bottom - 40; y > r.top; y -= 15) for (let x = r.left + 10; x < r.right - 140; x += 15) if (document.elementFromPoint(x, y) === c && !ori.table.pick({ clientX: x, clientY: y })) return [x, y]; })()`);   // пустой стол
// сложить модель одними жестами, как игрок без подсказки: от начала шага до его конца, переворот — клавишей F
async function foldAll(p, id, from = 0) {
  for (const s of (await steps(p, id)).slice(from)) {
    if (s.open) break;
    if (s.flip) { await key(p, 'f'); await tick(p, 60); continue; }
    await drag(p, await at(p, s.from), await at(p, s.to), s.from && Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]) > 0.6 ? 100 : 90);
  }
}
// то же, когда лист уже пошёл в другую сторону: следующий шаг берётся у игры — повёрнутый вместе с листом
async function foldOn(p, id) {
  const all = await steps(p, id);
  for (let i = await p.ev(`ori.posOn('${id}')`), was = -1; i != null && i !== was && i < all.length && !all[i].open; was = i, i = await p.ev(`ori.posOn('${id}')`)) {
    if (all[i].flip) { await key(p, 'f'); await tick(p, 60); continue; }
    const s = await p.ev('JSON.parse(JSON.stringify(ori.nexts()[0]))');
    await drag(p, await at(p, s.from), await at(p, s.to), 100);
  }
}

let p = await open(U, 1280, 800);
await p.ev("localStorage.clear()"); await p.close();

// меню: уровни Андрея и оригами, боя нет
p = await open(U, 1280, 800); await tick(p, 10);
ok('в меню 16 уровней, первым — «Пополам»', (await p.ev("[document.querySelectorAll('#levels .lv').length, document.querySelector('#levels .lv span').textContent].join()")) === '16,Пополам');
ok('боя и лишних кнопок нет', await p.ev("!document.querySelector('[data-go=battle], #tools, #cards, #judge')"));
await shot(p, 'menu', 1280, 800);

// уровень 1: край к краю — лист лёг в дырку, три звезды
await click(p, '[data-go=play]'); await tick(p, 20);
ok('«Играть» открывает первый уровень сразу, без выбора бумаги', (await p.ev('ori.desk.id')) === 'half' && !(await shown(p, '#intro')));
await shot(p, 'half', 1280, 800);
const K = Math.SQRT1_2;
await drag(p, await at(p, [-K, K]), await at(p, [-K, -K]), 120);
ok('«Пополам»: сложил — победа, три звезды', (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3, await p.ev("document.querySelector('#winText').textContent"));
await shot(p, 'half-win', 1280, 800);

// фигуры и оригами чередуются: после «Пополам» — оригами, перед ним выбор бумаги
await click(p, '[data-act=next]'); await tick(p, 20);
ok('после «Пополам» — оригами «Змей» с выбором бумаги', (await p.ev('ori.desk.id')) === 'zmey' && await shown(p, '#intro'));
// «Угол к углу» другой диагональю: силуэт тот же — засчитано
await p.ev(`ori.go('play', ${LEVELS.indexOf('corner')})`); await tick(p, 20);
await drag(p, await at(p, [-K, K]), await at(p, [K, -K]), 120);
ok('«Угол к углу» другой диагональю — тоже победа', (await p.ev('ori.desk.id')) === 'corner' && await shown(p, '#win'));

// назад и подсказка
await p.ev(`ori.go('play', ${LEVELS.indexOf('blintz')})`); await tick(p, 20);
await drag(p, await at(p, [K, K]), await at(p, [0, 0]));
ok('сгиб засчитан в жетоны', (await p.ev('ori.desk.n')) === 1 && (await p.ev("document.querySelectorAll('#tokens i.on').length")) === 1);
await key(p, 'z'); await tick(p, 30);
ok('Z отменяет сгиб', (await p.ev('ori.desk.n')) === 0 && (await p.ev('ori.desk.hist.length')) === 0);
await key(p, 'h'); await tick(p, 10);
ok('H показывает шаг рецепта', (await p.ev("document.querySelector('#stepNum').textContent")) === 'Шаг 1 из 4' && await p.ev("document.querySelector('[data-act=hint]').classList.contains('on')"));
await drag(p, await at(p, [-K, K]), await at(p, [K, -K]), 100);   // не по рецепту: угол через весь лист
ok('ушёл от рецепта — подсказка так и говорит', (await p.ev("document.querySelector('#stepText').textContent")).startsWith('Ушёл от рецепта'));
await key(p, 'z'); await tick(p, 30);
// сгиб двумя нажатиями: кольцо, потом куда класть
const r0 = await at(p, [K, K]), r1 = await at(p, [0, 0]);
await mouse(p, 'mouseMoved', r0[0], r0[1]); await mouse(p, 'mousePressed', r0[0], r0[1], 1); await mouse(p, 'mouseReleased', r0[0], r0[1]); await tick(p, 5);
await mouse(p, 'mouseMoved', r1[0], r1[1]); await mouse(p, 'mousePressed', r1[0], r1[1], 1); await mouse(p, 'mouseReleased', r1[0], r1[1]); await tick(p, 60);
ok('с подсказкой сгиб делается двумя нажатиями', (await p.ev("document.querySelector('#stepNum').textContent")) === 'Шаг 2 из 4');
await foldAll(p, 'blintz', 1); await tick(p, 40);   // остальные три угла
ok('с подсказкой — не больше двух звёзд', (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 2, await p.ev("document.querySelector('#winText').textContent"));

// стол крутится мимо бумаги и не складывает
await p.ev("ori.go('play', 0)"); await tick(p, 20);
const e0 = await empty(p), az = await p.ev('ori.table.controls.getAzimuthalAngle()');
await drag(p, e0, [e0[0] + 160, e0[1] - 20], 20);
ok('мимо бумаги — крутится стол, лист цел', Math.abs((await p.ev('ori.table.controls.getAzimuthalAngle()')) - az) > 0.2 && (await p.ev('ori.desk.n')) === 0);
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// журавлик на уровне — одними жестами, без подсказки: составные шаги жест по стрелке делает сам
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
ok('перед оригами — выбор бумаги', await shown(p, '#intro')); await shot(p, 'crane-intro', 1280, 800);
await click(p, '[data-act=start]'); await tick(p, 10);
await foldAll(p, 'crane');
await tick(p, 200);
ok('журавлик сложен без подсказки: победа, 3 звезды, 12 сгибов', (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3 && (await p.ev('ori.desk.n')) === 12, `сгибов ${await p.ev('ori.desk.n')}, шаг рецепта ${await p.ev("ori.posOn('crane')")}`);
ok('в финале крылья расправлены', (await p.ev("ori.desk.st.folds.slice(-2).map(f => f.angle.toFixed(2)).join()")) === (Math.PI * 0.55).toFixed(2) + ',' + (Math.PI * 0.55).toFixed(2));
await shot(p, 'crane-win', 1280, 800);
ok('журавлик на полке', (await p.ev("JSON.parse(localStorage.getItem('origami.shelf'))[0].id")) === 'crane');
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// журавлик в другую сторону: первый сгиб снизу вверх — рецепт тот же, жесты и подсказка идут за листом
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
await click(p, '[data-act=start]'); await tick(p, 10);
await drag(p, await at(p, [0, -1]), await at(p, [0, 1]), 100);
ok('журавлик снизу вверх — рецепт узнан', (await p.ev("ori.posOn('crane')")) === 1, `шаг ${await p.ev("ori.posOn('crane')")}`);
await foldOn(p, 'crane'); await tick(p, 200);
ok('журавлик снизу вверх сложен жестами до конца', (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3, `шаг ${await p.ev("ori.posOn('crane')")}`);
await shot(p, 'crane-turned', 1280, 800);
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// «Свободно»: тот же журавлик без уровня и подсказки, потом на полку
p = await open(U + '#free', 1280, 800); await tick(p, 10);
await foldAll(p, 'crane');
ok('в «Свободно» журавлик складывается жестами до конца', (await p.ev("ori.posOn('crane')")) === 14, `шаг ${await p.ev("ori.posOn('crane')")}`);
const was = await p.ev("JSON.parse(localStorage.getItem('origami.shelf')).length");
await click(p, '[data-act=toShelf]'); await tick(p, 140);
ok('«На полку» узнаёт журавлика', (await p.ev("JSON.parse(localStorage.getItem('origami.shelf'))[0].name")) === 'Журавлик' && (await p.ev("JSON.parse(localStorage.getItem('origami.shelf')).length")) === was + 1);
await shot(p, 'free', 1280, 800);
await p.ev("ori.go('shelf')"); await tick(p, 10); await shot(p, 'shelf', 1280, 800);
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// телефон: всё влезает, жест пальцем складывает
p = await open(U + '#play=dog', 390, 844); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await tick(p, 10);
await click(p, '[data-act=start]'); await tick(p, 10);
ok('телефон: без горизонтальной прокрутки', (await p.ev('document.documentElement.scrollWidth')) <= 390);
const A = await at(p, [0, 1]), B = await at(p, [0, -1]);
await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: A[0], y: A[1] }] }); await tick(p, 2);
for (let i = 1; i <= 12; i++) { await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: A[0] + (B[0] - A[0]) * i / 12, y: A[1] + (B[1] - A[1]) * i / 12 }] }); await tick(p, 2); }
await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await tick(p, 60);
ok('телефон: пальцем сложил первый шаг', (await p.ev('ori.desk.n')) === 1);
await shot(p, 'phone', 390, 844);
await p.ev("ori.go('free')"); await tick(p, 10); await shot(p, 'phone-free', 390, 844);
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

console.log(bad ? `\n✗ не прошло: ${bad}` : '\n✓ всё прошло');
process.exit(bad ? 1 : 0);
