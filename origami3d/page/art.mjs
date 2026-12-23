// Фон, баннер, заголовки, PDF — из page/art.html, обложка (png и живая gif) — из page/cover.html: node page/art.mjs (после page/shots.mjs)
import { profile } from '../qa/cdp.mjs'; import { execFileSync } from 'node:child_process'; import { writeFileSync, copyFileSync } from 'node:fs'; import { tmpdir } from 'node:os';
const OUT = import.meta.dirname + '/img/', T = tmpdir(), U = `http://127.0.0.1:${process.env.PORT ?? 8765}/page/`, { open, close } = await profile(), wait = async (p, e) => { for (let i = 0; i < 150 && !await p.ev(e).catch(() => false); i++) await new Promise(r => setTimeout(r, 100)); };
for (const i of [1, 2, 3]) copyFileSync(`${T}/crane-pdf-${i}.png`, `${OUT}pdf-${i}.png`);
const art = async () => {
  const p = await open('about:blank', 1920, 1200); await p.send('Page.navigate', { url: U + 'art.html' }); await wait(p, '!!window.ready'); const heads = await p.ev('window.ready');
  for (const [id, k, ...to] of [['bg', 1, '-quality', '86', 'bg.jpg'], ['banner', 2, '-quality', '90', 'banner.jpg'], ['pdf', 2, '-quality', '90', 's-pdf.jpg'], ...heads.map(h => ['h-' + h, 2, '-fuzz', '1%', '-trim', '+repage', '-bordercolor', '#fff3e6', '-border', '2', `h-${h}.png`])]) {
    const c = await p.ev(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height, scale: ${k} }; })()`);
    const s = await p.send('Page.captureScreenshot', { format: 'png', clip: c, captureBeyondViewport: true }); writeFileSync(`${T}/a-${id}.png`, Buffer.from(s.result.data, 'base64')); execFileSync('magick', [`${T}/a-${id}.png`, '-strip', ...to.slice(0, -1), OUT + to.at(-1)]);
  }
};
const cover = async () => {
  const p = await open('about:blank', 1300, 1050); await p.send('Page.navigate', { url: U + 'cover.html' }); await wait(p, '!!window.frame'); const F = Array.from({ length: 14 }, (_, i) => `${T}/cv-${String(i).padStart(2, '0')}.png`);
  for (const [i, f] of F.entries()) writeFileSync(f, Buffer.from((await p.ev(`frame(${i / F.length})`)).split(',')[1], 'base64'));
  execFileSync('magick', [F[0], '-resize', '50%', '-strip', OUT + 'cover.png']); execFileSync('magick', [F[0], '-strip', OUT + 'cover@2x.png']);
  execFileSync('magick', ['-delay', '12', '-loop', '0', ...F, '-resize', '50%', '+dither', '-colors', '160', '-layers', 'OptimizeFrame', OUT + 'cover.gif']);
};
await Promise.all([art(), cover()]); await close(); process.exit(0);
