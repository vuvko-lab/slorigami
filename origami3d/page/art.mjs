// Фон, баннер и заголовки страницы из page/art.html: node page/art.mjs (после page/shots.mjs)
import { profile } from '../qa/cdp.mjs'; import { execFileSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os';
const OUT = import.meta.dirname + '/img/', { open, close } = await profile(), p = await open('about:blank', 700, 1200);
await p.send('Page.navigate', { url: 'http://127.0.0.1:8765/page/art.html' }); await new Promise(r => setTimeout(r, 1500)); await p.ev('document.fonts.ready.then(() => 1)');
for (const [id, k, trim] of [['bg', 3], ['banner', 2], ...['play', 'inside', 'controls', 'ai', 'credits'].map(h => ['h-' + h, 2, true])]) {
  const c = await p.ev(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`);
  const s = await p.send('Page.captureScreenshot', { format: 'png', clip: c, captureBeyondViewport: true }); writeFileSync(`${tmpdir()}/art.png`, Buffer.from(s.result.data, 'base64'));
  execFileSync('magick', [`${tmpdir()}/art.png`, ...(trim ? ['-fuzz', '2%', '-trim', '+repage', '-bordercolor', '#fff3e6', '-border', '1'] : []), '-filter', 'point', '-resize', k * 100 + '%', '-colors', '200', '-strip', OUT + id + '.png']);
}
console.log('ошибок', p.logs.length); await close(); process.exit(0);
