// Net целиком: сложить в «Песочнице», выложить, найти на полке Net, голоса, страницы, сложить чужое с подсказками, ссылка, модерация.
// Нужны игра на :8765, Chrome без окна на :9333; сервер схем поднимает сам на :18096 с пустыми данными. node qa/net.mjs [папка для кадров]
import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { profile } from './cdp.mjs';
const dir = mkdtempSync(join(tmpdir(), 'lf-net-')), out = process.argv[2], here = new URL('../server/', import.meta.url).pathname;
execFileSync('go', ['build', '-o', join(dir, 'api'), '.'], { cwd: here });
const api = spawn(join(dir, 'api'), { env: { ...process.env, DATA: dir, MOD: '127.0.0.1:18099' }, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 500));
let bad = 0; const ok = (what, cond, extra) => { if (!cond) bad++; console.log(`${cond ? '✓' : '✗'} ${what}${extra === undefined ? '' : ' — ' + extra}`); };
const { open, close } = await profile(), U = `http://127.0.0.1:${process.env.PORT ?? 8765}/index.html?lang=ru`;
try {
  const start = async (hash, W = 1280, H = 720) => { const p = await open(U + hash, W, H), tick = async (n = 20) => { await p.ev(`(() => { for (let i = 0; i < ${n}; i++) __tick(1000 / 60); })()`); }; await tick();
    const wait = async e => { for (let i = 0; i < 60; i++) { if (await p.ev(`!!(${e})`)) return true; await new Promise(r => setTimeout(r, 50)); await tick(2); } return false; };
    const shot = async n => { if (out) { await tick(4); writeFileSync(join(out, `net-${n}.png`), Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); } };
    return { p, tick, wait, shot, click: async s => { await p.ev(`document.querySelector(${JSON.stringify(s)}).click()`); await tick(6); }, text: s => p.ev(`document.querySelector(${JSON.stringify(s)})?.textContent ?? null`) }; };
  const API = 'http://127.0.0.1:18096/schemes', names = x => x.p.ev("ori.shelf3d().state().names"), has = (x, n) => x.wait(`ori.shelf3d().state().names.includes(${JSON.stringify(n)})`), take = async (x, n) => { await x.p.ev(`ori.shelf3d().take(${(await names(x)).indexOf(n)})`); await x.tick(60); };
  const a = await start('#net'); ok('пусто — так и сказано', await a.wait("document.querySelector('#shelfNote').textContent === 'Пока пусто'")); ok('листать некуда', await a.p.ev("document.querySelector('[data-act=netPrev]').disabled && document.querySelector('[data-act=netNext]').disabled"));
  const fold = async (id, x) => { const n = await x.p.ev(`import('./models.js').then(m => m.MODELS['${id}'].steps.length)`); for (let i = 0; i < n; i++) { await x.p.ev(`import('./models.js').then(m => { const s = m.MODELS['${id}'].steps[${i}]; s.flip ? ori.doFlip() : ori.doStep(s); })`); await x.tick(110); } };
  const publish = async (id, name) => { await a.p.ev("ori.go('free')"); await a.tick(60); while (await a.p.ev('ori.desk.n')) { await a.p.ev('ori.undo()'); await a.tick(60); } await fold(id, a);
    ok(`${name}: до «Готово» кнопки «Выложить» нет`, await a.p.ev("getComputedStyle(document.querySelector('#dock [data-act=share]')).display === 'none'")); await a.click('[data-act=toShelf]'); await a.tick(120); await a.click('[data-act=share]'); await a.p.ev(`document.querySelector('#ioName').value = ${JSON.stringify(name)}`); await a.shot('share'); await a.click('[data-act=publish]'); return has(a, name); };
  ok('пёс выложен и стоит в Net', await publish('dog', 'Пёс b соседа')); ok('кот выложен', await publish('cat', 'Кот www.кот.рф'));
  ok('новая — первой', (await names(a))[0] === 'Кот www.кот.рф', (await names(a)).join());
  await take(a, 'Пёс b соседа'); await a.shot('held'); ok('в руках: «На место», «Сложить», PDF и два голоса', await a.p.ev("[...document.querySelectorAll('#shelfCard button')].filter(b => b.offsetWidth).length === 5"), await a.p.ev("[...document.querySelectorAll('#shelfCard button')].filter(b => b.offsetWidth).map(b => b.textContent || b.title).join()"));
  const V = k => `document.querySelector('#shelfCard [data-${k}]')`;
  await a.click('#shelfCard [data-like]'); ok('«нравится» считается', await a.wait(`${V('like')}.textContent.trim() === '1' && ${V('like')}.classList.contains('on')`));
  await a.click('#shelfCard [data-dis]'); ok('против снимает за', await a.wait(`${V('like')}.textContent.trim() === '' && ${V('dis')}.classList.contains('on')`)); await a.click('#shelfCard [data-like]'); await a.wait(`${V('like')}.classList.contains('on')`);
  const id = await a.p.ev(`${V('like')}.dataset.like`); await a.click('#shelfCard [data-act=putBack]'); await a.tick(60);
  await a.p.ev("ori.go('shelf')"); await a.tick(10); ok('чужих на своей полке нет', !(await names(a)).length); await a.p.ev("ori.go('net')"); await has(a, 'Пёс b соседа'); ok('любимая первой, за ней новая', (await names(a)).join() === 'Пёс b соседа,Кот www.кот.рф', (await names(a)).join());
  // складываем на столе с подсказками
  await take(a, 'Пёс b соседа'); await a.click('[data-act=foldNet]'); await a.tick(60); ok('сложить — на столе, подсказка ведёт', (await a.p.ev("document.body.className")).includes('free') && (await a.text('#stepNum')).startsWith('Шаг 1'), `${await a.text('#lvNum')} · ${await a.text('#lvName')} · ${await a.text('#stepText')}`); await a.shot('fold');
  for (let i = 0; i < 40; i++) { const s = await a.p.ev("(() => { const h = ori.hintAt(); if (!h?.s) return 0; h.s.flip ? ori.doFlip() : ori.doStep(h.s); return 1; })()"); if (!s) break; await a.tick(110); }
  await a.click('[data-act=toShelf]'); await a.tick(120); ok('сложил чужую — голоса вместо «Выложить»', await a.p.ev("getComputedStyle(document.querySelector('#dock [data-act=share]')).display === 'none' && document.querySelector('#dock [data-like]').offsetWidth > 0")); await a.shot('done');
  await a.click('[data-act=toShelf]'); await a.tick(60); const rec = await a.p.ev("JSON.parse(localStorage['origami.shelf'])[0]"); ok('на полке под своим именем и помнит, откуда', rec.name === 'Пёс b соседа' && rec.net === id, JSON.stringify({ id: rec.id, name: rec.name, net: rec.net }));
  await a.click('[data-act=levels]'); await a.tick(6); ok('«Назад» — в Net', await a.p.ev("document.querySelector('#shelf').classList.contains('net') && !document.querySelector('#shelf').hidden"));
  // PDF из Net: внутри сама фигурка — встаёт на полку, и с полки её складывают по подсказкам
  await take(a, 'Пёс b соседа'); await a.p.ev("(() => { const u = URL.createObjectURL; window.__pdf = null; URL.createObjectURL = b => { b.text().then(s => { window.__pdf = s; }); return u.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {}; })()"); await a.click('[data-act=netPdf]'); ok('PDF скачивается', await a.wait("window.__pdf?.startsWith('%PDF')"));
  await a.p.ev("ori.go('shelf')"); await a.tick(10); const own = (await names(a)).length; await a.p.ev("(() => { const f = document.querySelector('#bringFile'), d = new DataTransfer(); d.items.add(new File([window.__pdf], 'x.pdf')); f.files = d.files; f.dispatchEvent(new Event('change')); })()");
  ok('PDF встаёт на полку', await a.wait(`ori.shelf3d().state().names.length === ${own + 1}`), (await names(a)).join());
  await a.p.ev("(() => { const f = document.querySelector('#ioFile'), d = new DataTransfer(); d.items.add(new File([window.__pdf], 'x.pdf')); f.files = d.files; f.dispatchEvent(new Event('change')); })()"); ok('PDF открывается и уровнем с дыркой', await a.wait("ori.desk.hole && ori.desk.id?.startsWith('my')"), await a.text('#lvNum')); await a.p.ev("ori.go('shelf')"); await a.tick(10);
  const mine = JSON.stringify({ format: 'shape-up-fold', v: 1, name: 'Моя', paper: 'red', sheet: 'a4', steps: [{ from: [-0.5946035575, 0], to: [0, 0] }] }); await a.p.ev(`(() => { document.querySelector('#bringCode').value = ${JSON.stringify(mine)}; document.querySelector('[data-act=bringPaste]').click(); })()`); await a.wait("ori.shelf3d().state().names[0] === 'Моя'"); await take(a, 'Моя'); await a.click('[data-act=refold]'); await a.tick(60);
  ok('своя с полки — по подсказкам', (await a.text('#stepNum')).startsWith('Шаг 1') && (await a.text('#lvNum')) === 'Песочница', `${await a.text('#lvName')} · ${await a.text('#stepNum')}`); await a.click('[data-act=levels]'); await a.tick(6); ok('«Назад» — на полку', await a.p.ev("!document.querySelector('#shelf').hidden && !document.querySelector('#shelf').classList.contains('net')"));
  // страницы
  const one = await (await fetch(`${API}/${id}`)).json(); for (let i = 0; i < 30; i++) await fetch(API, { method: 'POST', body: JSON.stringify({ ...one.data, name: `№${i}` }) });
  await fetch(API, { method: 'POST', body: JSON.stringify({ ...one.data, name: 'битая', steps: [{ from: [0, 5], to: [9, 9] }] }) });
  await a.p.ev("ori.go('menu')"); await a.tick(4); await a.p.ev("ori.go('net')"); await a.wait("ori.shelf3d().state().names.length > 4"); const p1 = await names(a); await a.shot('page1'); ok('битая не показана', !p1.includes('битая'));
  const seen = [...p1]; for (let i = 0; i < 9 && !await a.p.ev("document.querySelector('[data-act=netNext]').disabled"); i++) { await a.click('[data-act=netNext]'); await a.wait(`document.querySelector('#netPage').textContent === '${i + 2}'`); seen.push(...await names(a)); }
  ok('листая вперёд, видно все и по разу', seen.length === 32 && new Set(seen).size === 32, `${seen.length} на ${await a.text('#netPage')} страницах`);
  while (!await a.p.ev("document.querySelector('[data-act=netPrev]').disabled")) { const n = +await a.text('#netPage'); await a.click('[data-act=netPrev]'); await a.wait(`document.querySelector('#netPage').textContent === '${n - 1}'`); } ok('назад — та же первая', (await names(a)).join() === p1.join());
  ok('ошибок нет', !a.p.logs.length, a.p.logs.join(' | ') || undefined); await a.p.close();
  // ссылка, телефон, модерация
  const c = await start('#scheme=' + id, 390, 780); ok('ссылка сразу на стол', await c.wait("ori.desk.by?.startsWith('net-')"), await c.text('#lvName')); await c.p.ev("ori.go('net')"); await c.wait("ori.shelf3d().state().names.length > 2"); await c.shot('phone');
  ok('убрать может только модератор', (await fetch('http://127.0.0.1:18096/' + id, { method: 'POST', body: '{"off":true}' })).status === 404 && (await fetch('http://127.0.0.1:18099/' + id, { method: 'POST', body: '{"off":true}' })).ok);
  await c.p.ev("ori.go('menu')"); await c.tick(4); await c.p.ev("ori.go('net')"); await c.wait("ori.shelf3d().state().names.length > 2"); ok('убранной в Net нет', !(await names(c)).includes('Пёс b соседа'));
  api.kill(); await c.p.ev("ori.go('menu')"); await c.tick(4); await c.p.ev("ori.go('net')"); ok('сервер молчит — «Нет связи»', await c.wait("document.querySelector('#shelfNote').textContent === 'Нет связи'")); await c.p.close();
} catch (e) { bad++; console.log('✗ упало:', e.stack); } finally { api.kill(); await close(); }
console.log(bad ? `✗ провалов: ${bad}` : '✓ всё прошло'); process.exit(bad ? 1 : 0);
