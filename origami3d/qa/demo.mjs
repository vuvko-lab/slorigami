// Видео-демо: меню → «Пополам» (дырка под листом) → «Змей» → «Гайка» → журавлик в другую сторону с подсказкой → финал
// → «Свободно» (пёс) → полка.
// Игровые часы по 1/60 с, в ролик каждый второй кадр (30 к/с), 1920×1080. Курсор нарисованный, жесты — настоящие события мыши.
// Нужны ./play.sh (сервер :8765) и Chrome с --remote-debugging-port=9333 (как для qa/ui.mjs).
//   node qa/demo.mjs <папка кадров>
//   ffmpeg -framerate 30 -i <папка>/f%05d.jpg -c:v libx264 -pix_fmt yuv420p -crf 19 -preset slow -movflags +faststart demo.mp4
import { open } from './cdp.mjs'; import { LEVELS } from '../models.js';
import { writeFileSync, mkdirSync } from 'node:fs';
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const U = 'http://127.0.0.1:8765/index.html';
let p = await open(U, 1280, 720, 1.5);
await p.ev("localStorage.clear(); localStorage.setItem('origami.paper', JSON.stringify('red'))"); await p.close();
p = await open(U, 1280, 720, 1.5);
await p.ev(`(() => { const c = document.createElement('div'); c.id = 'fakeCursor';
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l16 10-7 1.5L9.5 21z" fill="#fff" stroke="#100b27" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '640px', top: '600px', zIndex: 99999, pointerEvents: 'none', transform: 'translate(-4px, -2px)', transition: 'none' });
  document.body.append(c); })()`);
let n = 0, f = 0, cx = 640, cy = 600, down = false;
async function frame() {
  await p.ev('__tick(1000/60)');
  if (f++ % 2 === 0) { const s = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 }); writeFileSync(`${OUT}/f${String(n++).padStart(5, '0')}.jpg`, Buffer.from(s.result.data, 'base64')); }
}
const wait = async k => { for (let i = 0; i < k; i++) await frame(); };
const cursor = (x, y) => p.ev(`(() => { const c = document.querySelector('#fakeCursor'); c.style.left = '${x}px'; c.style.top = '${y}px'; c.style.filter = '${down ? 'drop-shadow(0 0 6px #ffd36b)' : 'none'}'; c.style.scale = '${down ? 0.85 : 1}'; })()`);
const mouse = (type, x, y) => p.send('Input.dispatchMouseEvent', { type, x, y, button: down || type !== 'mouseMoved' ? 'left' : 'none', buttons: down ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
async function move(x, y, k = 24) {   // плавно, с разгоном и торможением
  const x0 = cx, y0 = cy;
  for (let i = 1; i <= k; i++) { const t = i / k, e = t * t * (3 - 2 * t); cx = x0 + (x - x0) * e; cy = y0 + (y - y0) * e; await cursor(cx, cy); await mouse('mouseMoved', cx, cy); await frame(); }
}
async function press() { down = true; await cursor(cx, cy); await mouse('mousePressed', cx, cy); await frame(); }
async function release() { down = false; await cursor(cx, cy); await mouse('mouseReleased', cx, cy); await frame(); }
async function clickAt(sel) {
  const r = await p.ev(`(() => { const el = document.querySelector('${sel}'); el.scrollIntoView({ block: 'nearest' }); const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  await move(r[0], r[1], 26); await wait(6); await press(); await release(); await wait(4);
}
const at = q => p.ev(`ori.toScreen(${JSON.stringify(q)})`);
async function fold(from, to, k = 40, after = 50) { const A = await at(from), B = await at(to); await move(A[0], A[1], 22); await wait(5); await press(); await move(B[0], B[1], k); await wait(4); await release(); await wait(after); }
const steps = id => p.ev(`import('./models.js').then(m => JSON.parse(JSON.stringify(m.MODELS['${id}'].steps.map(s => ({ from: s.from, to: s.to, flip: !!s.flip, open: !!s.open })))))`);
const K = Math.SQRT1_2;

await wait(70);                                              // меню: фигуры и оригами через одну
await clickAt('[data-go=play]'); await wait(50);             // «Пополам»: дырка под листом
await fold([-K, K], [-K, -K], 44, 150);
await clickAt('[data-act=next]'); await wait(30);            // «Змей» — оригами: выбор бумаги
await clickAt('#groups button:nth-child(2)'); await wait(14);
await clickAt('#swatches button:nth-child(1)'); await wait(20);
await clickAt('[data-act=start]'); await wait(30);
for (const s of await steps('zmey')) await fold(s.from, s.to, 36, 40);
await wait(240);                                             // змей встаёт и крутится, звёзды
await p.ev(`ori.go('play', ${LEVELS.indexOf('hex')})`); await wait(40);   // «Гайка»: три угла в центр
for (const s of await steps('hex')) await fold(s.from, s.to, 34, 34);
await wait(130);
await p.ev(`ori.go('play', ${LEVELS.indexOf('crane')})`); await wait(30);   // журавлик: выбор бумаги
await clickAt('#groups button:nth-child(2)'); await wait(16);
await clickAt('#swatches button:nth-child(3)'); await wait(26);
await clickAt('[data-act=start]'); await wait(20);
await fold([0, -1], [0, 1], 40, 50);                         // первый сгиб снизу вверх, не как в рецепте
await clickAt('[data-act=hint]'); await wait(50);            // подсказка всё равно ведёт: шаг повёрнут вместе с листом
for (let k = 0; k < 20; k++) {
  const s = await p.ev('JSON.parse(JSON.stringify(ori.hintAt()?.s ?? null))');
  if (!s || s.open) break;
  if (s.flip) { await wait(70); continue; }                  // переворот подсказка делает сама
  await fold(s.from, s.to, 40, 46);
}
await wait(330);                                             // финал: крылья, фигурка крутится, звёзды
await clickAt('[data-act=levels]'); await wait(20);
await clickAt('[data-go=free]'); await wait(30);             // «Свободно»: пёс в другой бумаге
await p.ev("(() => { const s = document.querySelector('#paperSel'); s.value = 'ginkgo'; s.dispatchEvent(new Event('change')); })()"); await wait(20);
for (const s of await steps('dog')) await fold(s.from, s.to, 36, 40);
await clickAt('[data-act=toShelf]'); await wait(150);
await clickAt('[data-act=levels]'); await wait(16);
await clickAt('[data-go=shelf]'); await wait(110);           // полка
console.log('кадров', n, 'ошибки:', p.logs.length ? p.logs : 'нет'); await p.close(); process.exit(0);
