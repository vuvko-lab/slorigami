// Общие схемы целиком: сложить в «Свободно», выложить, найти в галерее, сложить чужое, «нравится», полка, ссылка.
// Нужны игра на :8765, Chrome без окна на :9333; сервер схем поднимает сам на :18096 с пустыми данными. node qa/net.mjs [папка для кадров]
import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { profile } from './cdp.mjs';
const dir = mkdtempSync(join(tmpdir(), 'lf-net-')), out = process.argv[2], here = new URL('../server/', import.meta.url).pathname;
execFileSync('go', ['build', '-o', join(dir, 'api'), '.'], { cwd: here });
const api = spawn(join(dir, 'api'), { env: { ...process.env, DATA: dir }, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 500));
const PIECE = (0, eval)(readFileSync(new URL('ui.mjs', import.meta.url), 'utf8').match(/const PIECE = (`[\s\S]*?`);/)[1]);
let bad = 0; const ok = (what, cond, extra) => { if (!cond) bad++; console.log(`${cond ? '✓' : '✗'} ${what}${extra === undefined ? '' : ' — ' + extra}`); };
const { open, close } = await profile(), U = 'http://127.0.0.1:8765/index.html?lang=ru';
try {
  const start = async (hash, W = 1280, H = 720) => { const p = await open(U + hash, W, H), tick = async (n = 20) => { await p.ev(`(() => { for (let i = 0; i < ${n}; i++) __tick(1000 / 60); })()`); }; await tick();
    const wait = async e => { for (let i = 0; i < 60; i++) { if (await p.ev(`!!(${e})`)) return true; await new Promise(r => setTimeout(r, 50)); await tick(2); } return false; };
    const shot = async n => { if (out) { await tick(4); writeFileSync(join(out, `net-${n}.png`), Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
    return { p, tick, wait, shot, click: async s => { await p.ev(`document.querySelector(${JSON.stringify(s)}).click()`); await tick(6); }, text: s => p.ev(`document.querySelector(${JSON.stringify(s)})?.textContent ?? null`) }; };
  const a = await start('#net'); ok('пустой список объясняет, что делать', await a.wait("document.querySelector('#netNote').textContent.startsWith('Пока пусто')"));
  const fold = async (id, x) => { const n = await x.p.ev(`import('./models.js').then(m => m.MODELS['${id}'].steps.length)`); for (let i = 0; i < n; i++) { await x.p.ev(`import('./models.js').then(m => { const s = m.MODELS['${id}'].steps[${i}]; s.flip ? ori.doFlip() : ori.doStep(s); })`); await x.tick(110); } };
  const publish = async (id, name) => { await a.p.ev("ori.go('free')"); await a.tick(60); while (await a.p.ev('ori.desk.n')) { await a.p.ev('ori.undo()'); await a.tick(60); } await fold(id, a); await a.click('[data-act=share]'); await a.p.ev(`document.querySelector('#ioName').value = ${JSON.stringify(name)}`); await a.shot('share'); await a.click('[data-act=publish]'); return a.wait(`[...document.querySelectorAll('.lv.net span')].some(e => e.textContent === ${JSON.stringify(name)})`); };
  ok('пёс выложен и виден в галерее', await publish('dog', 'Пёс <b>соседа</b>'));
  ok('кот выложен', await publish('cat', 'Кот на окне')); ok('сверху новая', (await a.text('.lv.net span')) === 'Кот на окне', await a.text('.lv.net span'));
  await a.p.ev("ori.go('free')"); await a.tick(60); await a.click('[data-act=toShelf]'); await a.tick(120); await a.shot('spread'); await a.click('[data-act=share]'); await a.p.ev("document.querySelector('#ioName').value = 'Кот стоит'"); await a.click('[data-act=publish]'); ok('выложить можно и из показа фигурки', await a.wait("document.querySelector('.lv.net span')?.textContent === 'Кот стоит'"));
  await a.click('.lv.net:nth-child(3) .like'); ok('«нравится» считается', await a.wait("document.querySelector('.lv.net:nth-child(3) .like b').textContent === '1'")); await a.shot('list');
  await a.click('[data-sort=top]'); ok('любимая первой', await a.wait("document.querySelector('.lv.net span')?.textContent.startsWith('Пёс')"));
  await a.click('.lv.net .like'); ok('второй раз — снимает', await a.wait("document.querySelector('.lv.net .like b').textContent === '0'")); await a.click('.lv.net .like'); await a.wait("document.querySelector('.lv.net .like b').textContent === '1'");
  const id = await a.p.ev("document.querySelector('.lv.net .like').dataset.like"); ok('ошибок нет', !a.p.logs.length, a.p.logs.join(' | ') || undefined); await a.p.close();
  const b = await start('#scheme=' + id); ok('ссылка открывает схему', await b.wait("ori.desk.id?.startsWith('net-')"), await b.text('#lvName')); await b.p.ev("document.querySelector('#choose .three button')?.click()"); await b.tick(40); await b.shot('play');
  ok('в шапке — из галереи', (await b.text('#lvNum')) === 'Из интернета');
  for (let i = 0; i < 12; i++) { const s = await b.p.ev(`(() => { const s = ori.nexts()[0]; if (!s) return 0; ori.doStep(s); return 1; })()`); if (!s) break; await b.tick(110); }
  for (let i = 0; i < 16; i++) { if (i) { await b.click(`#dock [data-act=${i === 8 ? 'flip' : 'left'}]`); await b.tick(45); } const q = await b.p.ev(PIECE); if (!q.fits) continue; const m = (type, x, y, buttons = 1) => b.p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }); await m('mouseMoved', ...q.at, 0); await m('mousePressed', ...q.at); for (let k = 1; k <= 12; k++) { await m('mouseMoved', q.at[0] + (q.to[0] - q.at[0]) * k / 12, q.at[1] + (q.to[1] - q.at[1]) * k / 12); await b.tick(1); } await m('mouseReleased', ...q.to, 0); await b.tick(260); break; }
  ok('чужая схема сложена', await b.p.ev("!document.querySelector('#win').hidden"), await b.text('#winTitle')); await b.shot('win'); ok('в карточке — «нравится» и «Выбрать ещё»', await b.p.ev("!document.querySelector('#winLike').hidden") && (await b.text('[data-act=next]')) === 'Выбрать ещё');
  await b.click('#winLike'); await b.wait("document.querySelector('#winLike b').textContent !== '1'"); await b.click('[data-act=next]'); ok('назад к схемам', await b.wait("document.querySelectorAll('.lv.net').length === 3"));
  await b.p.ev("ori.go('levels')"); await b.tick(4); ok('в обычных уровнях чужих нет', (await b.p.ev("document.querySelectorAll('#levels .lv').length")) === 40);
  const saved = await b.p.ev("JSON.parse(localStorage['origami.shelf'])[0]"); ok('на полке помнит, как сложена', saved.id === 'free' && saved.fold?.steps?.length > 0, JSON.stringify({ id: saved.id, name: saved.name, steps: saved.fold?.steps?.length })); ok('ошибок нет', !b.p.logs.length, b.p.logs.join(' | ') || undefined); await b.p.close();
  const c = await start('#net', 390, 780); await c.wait("document.querySelectorAll('.lv.net').length === 3"); await c.shot('phone'); await c.p.ev("ori.go('shelf')"); await c.tick(30); await c.shot('shelf'); api.kill(); await c.p.ev("ori.go('net')"); ok('сервер молчит — «Нет связи»', await c.wait("document.querySelector('#netNote').textContent === 'Нет связи'")); await c.p.close();
} catch (e) { bad++; console.log('✗ упало:', e.stack); } finally { api.kill(); await close(); }
console.log(bad ? `✗ провалов: ${bad}` : '✓ всё прошло'); process.exit(bad ? 1 : 0);
