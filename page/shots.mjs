// Картинки для страницы джема — всё из самой игры: node page/shots.mjs (нужны сервер :8765 и Chrome :9333, как для qa/ui.mjs).
// page/img/f-*.png — фигурки вырезками с белым краем, p-*.png — листы бумаги, s-*.png — снимки игры. Сервер Net на :18096 с любыми фигурками — для s-net.
import { parallel } from '../qa/cdp.mjs'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { MODELS } from '../models.js'; import { tmpdir } from 'node:os';
const OUT = import.meta.dirname + '/img/', U = `http://127.0.0.1:${process.env.PORT ?? 8765}/index.html?lang=en`;
const tick = async (p, n) => { for (let i = 0; i < n; i++) await p.ev('__tick(1000/60)'); };
const save = (f, url) => writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
const shot = async (p, name) => { await new Promise(r => setTimeout(r, 450)); const s = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(OUT + name + '.jpg', Buffer.from(s.result.data, 'base64')); };
const LOOKS = { crane: 'red', panda: 'ink', lion: 'shippo', frog: 'teal', butterfly: 'sunset', mantis: 'kikko', fish: 'koi', dog: 'momiji', cat: 'stripes', cup: 'teal', plane: 'stars', flapper: 'plum', tulip: 'sakura', hat: 'check', gull: 'waves', swan: 'koch', kabuto: 'shippo', cicada: 'ginkgo', penguin: 'stars', whale: 'waves', dart: 'asanoha', glider: 'sasa', heart: 'red', fighter: 'yagasuri', popper: 'fern', elephant: 'eucalyptus', white: null };   // white — журавлик обложки
const ids = Object.keys(LOOKS).filter(k => k !== 'white'), N = 4;
const figures = part => async (open, ok) => {
  const p = await open(U + '#play=crane', 1900, 1500); await tick(p, 5);
  for (const key of Object.keys(LOOKS).filter((_, i) => i % N === part)) { const id = key === 'white' ? 'crane' : key;
    await p.ev(`(async () => { const [{ LEVELS }, { paperById }] = await Promise.all([import('./models.js'), import('./papers.js')]); ori.go('play', LEVELS.indexOf('${id}')); })()`); await tick(p, 3);
    save(`${tmpdir()}/f-${key}.png`, await p.ev(`(async () => { const { MODELS } = await import('./models.js'), { paperById } = await import('./papers.js'), pp = ${key === 'white' ? "{ solid: '#fffaf0', color: '#ffe9dc' }" : `paperById('${LOOKS[key]}')`}, st = ori.pathOf('${id}').at(-1), T = ori.table;
      ori.desk.done = true; ori.desk.st = st; T.hole(null); T.hint(null); T.dots(null); T.marker(null); T.model(st, { front: pp.solid, back: pp.color, tile: pp.tile?.(), axis: !!MODELS['${id}'].paper }, st); T.pose(st, st, 1); T.face(ori.faceOf(st)); T.showcase(st, MODELS['${id}'].rot, true, true);
      for (let i = 0; i < 160; i++) __tick(1000 / 60); { const c = T.camera, a = T.controls.target, d = c.position.clone().sub(a); d.z = Math.hypot(d.x, d.y) * (${{ cup: 0.7, crane: 0.36 }[id] ?? 0.2}); c.position.copy(a).add(d.setLength(8.5)); c.zoom = 3.4; c.updateProjectionMatrix(); T.controls.update(); __tick(0); }   // издали: почти без перспективы
      return T.snap(1000, 'image/png'); })()`));
    // вырезка: белый край бумаги вокруг, как у наклейки
    execFileSync('magick', [`${tmpdir()}/f-${key}.png`, '-trim', '+repage', '-resize', key === 'white' ? '760x760' : '340x340', ...(key === 'white' ? ['(', '+clone', '-alpha', 'off', '-colorspace', 'Gray', '-level', '38%,92%', '(', '-size', '1x128', 'gradient:#8d5f98-#e6c9d2', 'gradient:#e6c9d2-#fffdf6', '-append', ')', '-clut', ')', '(', '-clone', '0', '-alpha', 'extract', ')', '-delete', '0', '-compose', 'CopyOpacity', '-composite', '-compose', 'Over'] : ['-channel', 'RGB', '-modulate', '118,112', '+channel']), '-bordercolor', 'none', '-border', '10', '(', '+clone', '-alpha', 'extract', '-morphology', 'Dilate', 'Disk:5.5', '-blur', '0x0.8', '-background', '#fff6e4', '-alpha', 'shape', ')', '+swap', '-compose', 'Over', '-composite', '-strip', `PNG32:${OUT}f-${key}.png`]);
  }
  ok('фигурки ' + (part + 1), !p.logs.length, p.logs[0]);
};
const papers = async (open, ok) => {
  const p = await open(U + '#menu', 900, 700);
  for (const id of ['waves', 'sakura', 'momiji', 'check', 'stripes', 'stars', 'ginkgo', 'shippo', 'asanoha', 'kikko', 'julia', 'eucalyptus', 'dots', 'plum', 'teal', 'red'])
    save(`${OUT}p-${id}.png`, await p.ev(`import('./papers.js').then(({ paperById, cover }) => cover(paperById('${id}'), 380).toDataURL())`));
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
  const p = await open(U + '#menu', 1280, 760); await p.ev(`localStorage.setItem('origami.shelf', ${JSON.stringify(JSON.stringify(ids.map((id, i) => ({ id, name: MODELS[id].name, paper: LOOKS[id], t: i }))))})`); await p.close();
  const G = 1.5, view = [1280, 760, G];
  await Promise.all([
    async () => { const p = await open(U + '#shelf', ...view); await tick(p, 40); await shot(p, 's-shelf'); ok('полка', !p.logs.length, p.logs[0]); await p.close(); },
    async () => { const p = await open(U + '#net', ...view); for (let i = 0; i < 40 && !(await p.ev("ori.shelf3d()?.state().names.length > 4")); i++) { await tick(p, 5); await new Promise(r => setTimeout(r, 100)); } await tick(p, 40); await shot(p, 's-net'); ok('Net', !p.logs.length, p.logs[0]); await p.close(); },
    async () => { const p = await open(U + '#play=crane', ...view), C = MODELS.crane.steps; await tick(p, 10); for (const s of C.slice(0, 5)) { if (s.flip) { await p.ev('ori.doFlip()'); await tick(p, 60); } else await drag(p, await at(p, s.from), await at(p, s.to)); }
      await drag(p, await at(p, C[5].from), await at(p, C[5].to), 0.55); await shot(p, 's-fold'); ok('журавлик, лепесток', !p.logs.length, p.logs[0]); await p.close(); },
    async () => { const p = await open(U + '#free', ...view), s = MODELS.crane.steps[0]; await tick(p, 40); await drag(p, await at(p, s.from), await at(p, s.to), 0.6); await shot(p, 's-free'); ok('стол', !p.logs.length, p.logs[0]); await p.close(); },
    async () => { const p = await open(U + '#free', ...view); await tick(p, 40); await p.ev("import('./models.js').then(async m => { for (const s of m.MODELS.crane.steps) { if (s.open) break; s.flip ? ori.doFlip() : ori.doStep(s); for (let i = 0; i < 100; i++) __tick(1000 / 60); } })"); await tick(p, 60); await p.ev("document.querySelector('#dock [data-act=toShelf]').click()"); await tick(p, 200); await p.ev('(() => { const c = ori.table.camera; c.zoom = 1.9; c.updateProjectionMatrix(); })()'); await tick(p, 2); await shot(p, 's-shape'); ok('расправка', !p.logs.length, p.logs[0]);
      writeFileSync(`${tmpdir()}/crane.pdf`, Buffer.from(await p.ev('ori.share.pdf()'), 'base64')); execFileSync('pdftoppm', ['-r', '80', '-png', `${tmpdir()}/crane.pdf`, `${tmpdir()}/crane-pdf`]); await p.close(); },
    async () => { const p = await open(U + '#play=dog', ...view); await tick(p, 40); await shot(p, 's-level'); await p.close(); },
  ].map(f => f()));
};
// ---------- журавлик складывается сам: титул без интерфейса, вдвое быстрее, 12 кадров в секунду ----------
const film = async (open, ok) => {
  const p = await open(U + '#menu', 720, 400), dir = mkdtempSync(tmpdir() + '/fold-'); await p.ev("for (const q of ['#menu', '#corner']) document.querySelector(q).style.display = 'none'"); await tick(p, 20);
  let n = 0, still = 0;
  for (; n < 170 && still < 34; n++) { await tick(p, 10); const s = await p.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${dir}/${String(n).padStart(3, '0')}.png`, Buffer.from(s.result.data, 'base64')); if (await p.ev('ori.demo().i > ori.demo().n')) still++; }
  execFileSync('magick', ['-delay', '8', '-loop', '0', `${dir}/*.png`, '+dither', '-colors', '80', '-layers', 'Optimize', OUT + 'crane.gif']);
  ok(`гифка: ${n} кадров`, !p.logs.length && still, p.logs[0]);
};
const only = process.argv[2], bad = await parallel([['гифка', film], ...Array.from({ length: N }, (_, i) => ['фигурки ' + (i + 1), figures(i)]), ['листы', papers], ['снимки', screens]].filter(([n]) => !only || n.includes(only)));
process.exit(bad ? 1 : 0);
