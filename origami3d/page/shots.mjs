// Картинки для страницы джема — всё из самой игры: node page/shots.mjs (нужны сервер :8765 и Chrome :9333, как для qa/ui.mjs).
// page/img/f-*.png — фигурки пиксельными вырезками, p-*.png — листы бумаги, s-*.png — снимки игры.
import { parallel } from '../qa/cdp.mjs'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { MODELS } from '../models.js'; import { tmpdir } from 'node:os';
const OUT = import.meta.dirname + '/img/', U = `http://127.0.0.1:${process.env.PORT ?? 8765}/index.html?lang=en`;
const tick = async (p, n) => { for (let i = 0; i < n; i++) await p.ev('__tick(1000/60)'); };
const save = (f, url) => writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
const shot = async (p, name) => { await new Promise(r => setTimeout(r, 450)); const s = await p.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(OUT + name + '.png', Buffer.from(s.result.data, 'base64')); };
const LOOKS = { crane: 'red', panda: 'ink', lion: 'shippo', frog: 'teal', butterfly: 'sunset', mantis: 'kikko', fish: 'koi', dog: 'momiji', cat: 'stripes', cup: 'teal', plane: 'stars', flapper: 'plum', tulip: 'sakura', hat: 'check', gull: 'waves', swan: 'koch', kabuto: 'shippo', cicada: 'ginkgo', penguin: 'stars', whale: 'waves', dart: 'asanoha', glider: 'sasa', heart: 'red', fighter: 'yagasuri', popper: 'fern', elephant: 'eucalyptus' };
const ids = Object.keys(LOOKS), N = 4;
const figures = part => async (open, ok) => {
  const p = await open(U + '#play=crane', 1900, 1500); await tick(p, 5);
  for (const id of ids.filter((_, i) => i % N === part)) {
    await p.ev(`(async () => { const [{ LEVELS }, { paperById }] = await Promise.all([import('./models.js'), import('./papers.js')]); ori.go('play', LEVELS.indexOf('${id}')); })()`); await tick(p, 3);
    save(`${tmpdir()}/f-${id}.png`, await p.ev(`(async () => { const { MODELS } = await import('./models.js'), { paperById } = await import('./papers.js'), pp = paperById('${LOOKS[id]}'), st = ori.pathOf('${id}').at(-1), T = ori.table;
      ori.desk.done = true; ori.desk.st = st; T.hole(null); T.hint(null); T.dots(null); T.marker(null); T.model(st, { front: pp.solid, back: pp.color, tile: pp.tile?.(), axis: !!MODELS['${id}'].paper }, st); T.pose(st, st, 1); T.face(ori.faceOf(st)); T.showcase(st, MODELS['${id}'].rot, true, true);
      for (let i = 0; i < 160; i++) __tick(1000 / 60); { const c = T.camera, a = T.controls.target, d = c.position.clone().sub(a); d.z = Math.hypot(d.x, d.y) * ('${id}' === 'cup' ? 0.7 : 0.2); c.position.copy(a).add(d.setLength(8.5)); T.controls.update(); __tick(0); }   // издали: почти без перспективы
      return T.snap(420, 'image/png'); })()`));
    // в спрайт: 84 точки, 20 цветов с дизерингом, край без полупрозрачности, белый контур-вырезка в одну точку
    execFileSync('magick', [`${tmpdir()}/f-${id}.png`, '-trim', '+repage', '-filter', 'Box', '-resize', '84x84', '-channel', 'RGB', '-modulate', '138,118', '+channel', '-bordercolor', 'none', '-border', '3', '(', '+clone', '-alpha', 'off', '-ordered-dither', 'o4x4,7', ')', '(', '-clone', '0', '-alpha', 'extract', '-threshold', '45%', ')',
      '(', '-clone', '2', '-morphology', 'Dilate', 'Square:1', ')', '-delete', '0', '(', '-clone', '0', '-clone', '1', '-compose', 'CopyOpacity', '-composite', ')', '(', '-clone', '2', '-fill', '#fff3e6', '-colorize', '100', '-clone', '2', '-compose', 'CopyOpacity', '-composite', ')', '-delete', '0-2', '+swap', '-compose', 'Over', '-composite', '-strip', `PNG32:${OUT}f-${id}.png`]);
  }
  ok('фигурки ' + (part + 1), !p.logs.length, p.logs[0]);
};
const papers = async (open, ok) => {
  const p = await open(U + '#menu', 900, 700);
  for (const id of ['waves', 'sakura', 'momiji', 'check', 'stripes', 'stars', 'ginkgo', 'shippo', 'asanoha', 'kikko', 'julia', 'eucalyptus', 'dots', 'plum', 'teal', 'red'])
    save(`${OUT}p-${id}.png`, await p.ev(`import('./papers.js').then(({ paperById, cover }) => cover(paperById('${id}'), 96).toDataURL())`));
  ok('листы', !p.logs.length, p.logs[0]);
};
// ---------- снимки игры ----------
const mouse = (p, type, x, y, buttons = 0) => p.send('Input.dispatchMouseEvent', { type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
async function drag(p, A, B, part = 1) {   // part < 1 — рука остановилась на полпути и держит
  await mouse(p, 'mouseMoved', A[0] - 1, A[1]); await mouse(p, 'mouseMoved', ...A); await tick(p, 1); await mouse(p, 'mousePressed', ...A, 1);
  for (let i = 1; i <= 16; i++) { const k = i / 16 * part; await mouse(p, 'mouseMoved', A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, 1); await tick(p, 2); }
  if (part === 1) { await mouse(p, 'mouseReleased', ...B); await tick(p, 100); }
}
const at = (p, q) => p.ev(`ori.toScreen(${JSON.stringify(q)})`);
const screens = async (open, ok) => {
  let p = await open(U + '#menu', 1280, 800); await p.ev(`localStorage.setItem('origami.shelf', ${JSON.stringify(JSON.stringify(ids.map((id, i) => ({ id, name: MODELS[id].name, paper: LOOKS[id], t: i }))))})`); await p.close();
  p = await open(U + '#shelf', 1280, 800); await tick(p, 30); await shot(p, 's-shelf'); ok('полка', !p.logs.length, p.logs[0]); await p.close();
  p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
  const C = MODELS.crane.steps;
  for (const s of C.slice(0, 5)) { if (s.flip) { await p.ev('ori.doFlip()'); await tick(p, 60); } else await drag(p, await at(p, s.from), await at(p, s.to)); }
  await drag(p, await at(p, C[5].from), await at(p, C[5].to), 0.55); await shot(p, 's-fold'); ok('журавлик, лепесток', !p.logs.length, p.logs[0]); await p.close();
  p = await open(U + '#levels', 1280, 800); await p.ev("ori.go('play', 5, true)"); await tick(p, 10); await shot(p, 's-pick'); await p.close();
  p = await open(U + '#free', 1280, 800); await tick(p, 40); await p.ev("document.querySelector('#paperGrid') && ori.go('free')"); const s = MODELS.crane.steps[0]; await drag(p, await at(p, s.from), await at(p, s.to), 0.6); await shot(p, 's-free'); ok('«Свободно»', !p.logs.length, p.logs[0]); await p.close();
  p = await open(U + '#play=dog', 1280, 800); await tick(p, 30); await shot(p, 's-level'); await p.close();
};
// ---------- журавлик складывается сам: титул без интерфейса, вдвое быстрее, 12 кадров в секунду ----------
const film = async (open, ok) => {
  const p = await open(U + '#menu', 480, 300), dir = mkdtempSync(tmpdir() + '/fold-'); await p.ev("document.querySelector('#menu').style.display = 'none'"); await tick(p, 20);
  let n = 0, still = 0;
  for (; n < 170 && still < 34; n++) { await tick(p, 10); const s = await p.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${dir}/${String(n).padStart(3, '0')}.png`, Buffer.from(s.result.data, 'base64')); if (await p.ev('ori.demo().i > ori.demo().n')) still++; }
  execFileSync('magick', ['-delay', '8', '-loop', '0', `${dir}/*.png`, '+dither', '-colors', '40', '-layers', 'Optimize', OUT + 'crane.gif']);
  ok(`гифка: ${n} кадров`, !p.logs.length && still, p.logs[0]);
};
const bad = await parallel([['гифка', film], ...Array.from({ length: N }, (_, i) => ['фигурки ' + (i + 1), figures(i)]), ['листы', papers], ['снимки', screens]]);
process.exit(bad ? 1 : 0);
