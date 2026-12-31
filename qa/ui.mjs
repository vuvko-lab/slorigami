// Игра мышью, клавишами и касанием в настоящем Chrome: node qa/ui.mjs. Снимки — в qa/shots/ui.
// Нужен сервер игры на :8765 и Chrome без окна:
// "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio --remote-debugging-port=9333 --no-first-run --use-angle=metal --user-data-dir="$(mktemp -d)" &   # без звука: игра шуршит и щёлкает, а Кирилл рядом
import { parallel } from './cdp.mjs'; import { writeFileSync, mkdirSync } from 'node:fs'; import { LEVELS, MODELS } from '../models.js';
// проверки читают русские слова; английский — отдельно, в конце
const U = `http://127.0.0.1:${process.env.PORT ?? 8765}/index.html?lang=ru`; const SHOTS = `${import.meta.dirname}/shots/ui`; mkdirSync(SHOTS, { recursive: true });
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
const takeSheet = (p, k = 1) => click(p, `#choose .three button:nth-child(${k})`);   // перед уровнем: один из трёх листов
const shown = (p, sel) => p.ev(`!document.querySelector('${sel}').hidden`);
const shot = async (p, name, width, height) => { const s = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } }); writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(s.result.data, 'base64')); };
const steps = (p, id) => p.ev(`import('./models.js').then(m => JSON.parse(JSON.stringify(m.MODELS['${id}'].steps.map(s => ({ from: s.from, to: s.to, flip: !!s.flip, open: !!s.open, place: s.place, parts: !!s.parts || !!s.mountain, sel: !!s.parts, back: !!s.mountain && !s.place, layers: s.layers, at: s.at, mountain: s.mountain })))))`);
// чистый лист: угол и точка вдали от магнитов (от угла 0,4 по одному краю и 0,15 по другому); gap — от точки до
// ближайшего угла бумаги
const offMagnet = p => p.ev(`import('./paper.js').then(({ ap }) => { const f = ori.desk.st.facets[0], q = [0, 1, 3].map(i => ap(f.m, f.poly[i])); return [q[0], [0, 1].map(k => q[0][k] + 0.4 * (q[1][k] - q[0][k]) + 0.15 * (q[2][k] - q[0][k]))]; })`);
const gap = (p, q) => p.ev(`import('./paper.js').then(({ ap }) => Math.min(...ori.desk.st.facets.flatMap(f => f.poly.map(v => { const a = ap(f.m, v); return Math.hypot(a[0] - ${q[0]}, a[1] - ${q[1]}); }))))`);
const empty = p => p.ev(`(() => { const c = document.querySelector('#table'), r = c.getBoundingClientRect(); for (let y = r.bottom - 40; y > r.top; y -= 15) for (let x = r.left + 10; x < r.right - 140; x += 15) if (document.elementFromPoint(x, y) === c && !ori.table.pick({ clientX: x, clientY: y })) return [x, y]; })()`);   // пустой стол
// в «Свободно» тянут за сам кончик, туда, где ему лежать: рецепт начинает шаг чуть в стороне от него
const tipOf = (p, s) => p.ev(`import('./paper.js').then(P => { const F = ${JSON.stringify(s.from)}, T = ${JSON.stringify(s.to)}, l = P.line(F, T), q = P.keyPoints(ori.desk.st).sort((a, b) => Math.hypot(a[0] - F[0], a[1] - F[1]) - Math.hypot(b[0] - F[0], b[1] - F[1]))[0], k = 2 * (l.n[0] * q[0] + l.n[1] * q[1] - l.c); return [q, [q[0] - k * l.n[0], q[1] - k * l.n[1]]]; })`);
// один шаг рукой, как в «Песочнице»: расплющить и лепесток — «Раскрыть» (O), внутрь — «Внутрь» (I), назад — переверни, сложи
// к себе и переверни; взялось не столько слоёв — нажать картинку нужного сгиба
async function byHand(p, s) {
  if (s.sel) { await key(p, 'o'); await drag(p, await at(p, s.from), await at(p, s.to), 110); return; }
  if (s.back) { const m = q => q && [-q[0], q[1]]; await key(p, 'f'); await tick(p, 60); await byHand(p, { ...s, from: m(s.from), to: m(s.to), at: m(s.at), back: false, mountain: false }); await key(p, 'f'); return tick(p, 60); }
  if (s.place) await key(p, 'i');
  const want = await p.ev(`import('./paper.js').then(P => P.shapeKey(P.step(ori.desk.st, ${JSON.stringify({ from: s.from, to: s.to, layers: s.layers, at: s.at, place: s.place })})))`), { q, to } = await p.ev(`import('./paper.js').then(P => { const F = ${JSON.stringify(s.from)}, T = ${JSON.stringify(s.to)}, l = P.line(F, T), hit = P.keyPoints(ori.desk.st).filter(q => l.n[0] * q[0] + l.n[1] * q[1] > l.c + 0.02).sort((a, b) => Math.hypot(a[0] - F[0], a[1] - F[1]) - Math.hypot(b[0] - F[0], b[1] - F[1])).slice(0, 12).map(q => { const k = 2 * (l.n[0] * q[0] + l.n[1] * q[1] - l.c); return { q, to: [q[0] - k * l.n[0], q[1] - k * l.n[1]] }; }); return hit.find(h => P.ways(ori.desk.st, h.q, h.to).some(w => P.shapeKey(w.v) === ${JSON.stringify(want)})) ?? { q: F, to: T }; })`);   // угол, за который этот сгиб выйдет
  await drag(p, await at(p, q), await at(p, to), 100);
  if (await p.ev(`import('./paper.js').then(P => P.shapeKey(ori.desk.st) === ${JSON.stringify(want)})`)) return;
  const w = await p.ev(`import('./paper.js').then(P => { const b = ori.desk.hist.at(-1)?.[0], a = [...document.querySelectorAll('#ways button[data-way]')].map(e => e.dataset.way); if (!b) return null; const l = P.ways(b, ${JSON.stringify(q)}, ${JSON.stringify(to)}); const k = l.find(w => P.shapeKey(w.v) === ${JSON.stringify(want)})?.k; return a.includes(k) ? k : null; })`);
  if (w) { const [x, y] = await p.ev(`(() => { const r = document.querySelector('#ways button[data-way="${w}"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); await mouse(p, 'mousePressed', x, y, 1); await mouse(p, 'mouseReleased', x, y); await tick(p, 100); }
}
// сложить модель одними жестами, как игрок без подсказки: от начала шага до его конца, переворот — клавишей F
async function foldAll(p, id, from = 0, to = Infinity) {
  for (const s of (await steps(p, id)).slice(from, to)) {
    if (s.open) break;
    if (s.flip) { await key(p, 'f'); await tick(p, 60); continue; }
    await byHand(p, s);
  }
}
// Положить поделку в дырку, как игрок: поворачивать по 45° (Q), если не выходит — перевернуть (F), и тащить за
// тело листа — за точку подальше от краёв и углов, там рука переносит, а не складывает.
const PIECE = `import('./paper.js').then(P => {
  const d = ori.desk, T = d.T, c = Math.cos(T.a), s = Math.sin(T.a), on = a => [c * a[0] - s * a[1] + T.x, s * a[0] + c * a[1] + T.y];
  const loc = d.st.facets.map(f => f.poly.map(q => P.ap(f.m, q))), polys = loc.map(q => q.map(on));
  const mid = Q => { const q = Q.flat(), xs = q.map(p => p[0]), ys = q.map(p => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
  const a = mid(polys), b = mid(d.hole), f = P.coverage(polys.map(q => q.map(p => [p[0] + b[0] - a[0], p[1] + b[1] - a[1]])), d.hole, 0.01);
  const kp = P.keyPoints(d.st), rim = P.rim(loc), near = (p, u, v) => { const e = [v[0] - u[0], v[1] - u[1]], t = Math.max(0, Math.min(1, ((p[0] - u[0]) * e[0] + (p[1] - u[1]) * e[1]) / (e[0] * e[0] + e[1] * e[1] || 1))); return Math.hypot(u[0] + e[0] * t - p[0], u[1] + e[1] * t - p[1]); };
  let body = null, best = -1;   // точка листа дальше всех от углов и краёв
  for (const q of loc) for (let i = 0; i <= 6; i++) for (let j = 0; i + j <= 6; j++) {
    const w = [i / 6, j / 6], p = [0, 1].map(k => q[0][k] + (q[1][k] - q[0][k]) * w[0] + (q[q.length - 1][k] - q[0][k]) * w[1]);
    const e = Math.min(...kp.map(k => Math.hypot(k[0] - p[0], k[1] - p[1])), ...rim.map(([u, v]) => near(p, u, v)), ...q.map((u, k) => near(p, u, q[(k + 1) % q.length])));   // и от кромки своей грани: край, закрытый другим слоем наполовину, в rim не попадает
    if (e > best) { best = e; body = p; }
  }
  return { fits: f.fill > 0.98 && f.over < 0.01, from: ori.toScreen(body), by: [b[0] - a[0], b[1] - a[1]], at: ori.toScreen(on(body), true), to: ori.toScreen([on(body)[0] + b[0] - a[0], on(body)[1] + b[1] - a[1]], true) };
})`;
async function toHole(p) {
  for (let i = 0; i < 16; i++) {
    if (i === 8) { await key(p, 'f'); await tick(p, 45); }
    else if (i) { await key(p, 'q'); await tick(p, 20); }
    const c = await p.ev(PIECE);
    if (c.fits) { await drag(p, c.at, c.to, 120, 24); return true; }   // и звёзды успели загореться
  }
  return false;
}
// то же, когда лист уже пошёл в другую сторону: следующий шаг берётся у игры — повёрнутый вместе с листом
async function foldOn(p, id) {
  const all = await steps(p, id);
  for (let i = await p.ev(`ori.posOn('${id}')`), was = -1; i != null && i !== was && i < all.length && !all[i].open; was = i, i = await p.ev(`ori.posOn('${id}')`)) {
    if (all[i].flip) { await key(p, 'f'); await tick(p, 60); continue; }
    const s = await p.ev('(s => s && JSON.parse(JSON.stringify({ ...s, sel: !!s.parts, back: !!s.mountain && !s.place })))(ori.nexts()[0])'); if (!s) break;
    await byHand(p, s);
  }
}

// Лист уровня i сразу лежит там, где готовая поделка попадёт в дырку. inHole складывает его там же шагами рецепта; wait — только
// кладёт. Место ищется пробой: сложить в стороне, найти поворот и сдвиг, при которых силуэт сел, вернуть лист и сдвинуть его так же
const HOLE = `(() => {
  const rest = () => { let i = 0; do __tick(1000 / 60); while (++i < 400 && (ori.desk.anim || ori.desk.move)); __tick(16); }, d = ori.desk;
  const load = i => { ori.go('play', i); document.querySelector('#choose:not([hidden]) .three button')?.click(); rest(); };
  const put = T => { d.T = T; ori.table.place(T); }, fold = () => { for (let i = 0, f = 0; i < 60 && !d.done; i++) { const s = ori.nexts().find(s => !s.open); if (s) { f = 0; ori.doStep(s); } else if (f++ || ori.pathOf(d.id).length - 1 <= (ori.posOn(d.id) ?? 99)) { if (f > 1) { ori.undo(); rest(); } break; } else ori.doFlip(); rest(); } };   // шагов нет — рецепт ждёт переворота; не помог — сложено
  const seat = async () => { const P = await import('./paper.js'), mid = q => [0, 1].map(i => (Math.min(...q.flat().map(v => v[i])) + Math.max(...q.flat().map(v => v[i]))) / 2), H = mid(d.hole);
    for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) { const a = d.T.a + k * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), Q = d.st.facets.map(f => f.poly.map(v => { const [x, y] = P.ap(f.m, v); return [c * x - s * y, s * x + c * y]; })), b = mid(Q), t = [H[0] - b[0], H[1] - b[1]];
      if (P.fitted(Q.map(q => q.map(v => [v[0] + t[0], v[1] + t[1]])), d.hole)) return { x: t[0], y: t[1], a, k }; } return null; };
  window.inHole = async (i, wait) => {
    let a0 = 0, flip = false, T0;
    for (let go = 0; go < 4; go++) {
      load(i); put({ x: d.T.x - 9, y: d.T.y, a: a0 }); T0 = d.T; fold(); if (flip) { ori.doFlip(); rest(); }
      const s = await seat(); if (!s) { if (flip) return 'не садится'; flip = true; continue; }
      if (s.k) { const odd = (d.hist.filter(h => h[2] === 'flip').length) % 2; a0 += (odd ? -1 : 1) * s.k * Math.PI / 4; continue; }   // переворот меняет сторону поворота
      const at = { x: T0.x + s.x - d.T.x, y: T0.y + s.y - d.T.y, a: a0 }; load(i); put(at);
      if (wait) { ori.desk.msg = ''; ori.doFlip(); rest(); ori.undo(); rest(); return 'ok'; }   // лист лёг, стол перерисован
      fold(); if (flip) { ori.doFlip(); rest(); }
      return d.done ? 'ok' : 'не засчитан после ' + d.n + ' сгибов';
    }
    return 'место не нашлось';
  };
  window.undoInHole = async i => {
    const P = await import('./paper.js'); load(i); put({ x: d.T.x - 9, y: d.T.y, a: 0 }); fold(); const s = await seat(); if (!s) return 'не садится';
    for (const a of P.keyPoints(d.st)) for (const b of P.foldTargets(d.st, a)) { const n = P.fold(d.st, a, b, { layers: 1 }); if (!n || P.check(n).length) continue; ori.doStep({ from: a, to: b, layers: 1, say: '' }); rest(); put({ x: s.x, y: s.y, a: s.a }); ori.undo(); rest(); rest(); return d.done ? 'ok' : 'не засчитан'; }
    return 'нечего согнуть';
  };
})()`;
const PARTS = [
['уровни', async (open, ok) => {
let p;

// меню: уровни Андрея и оригами, боя нет; звёзды с прошлых прогонов стёрты — «Играть» ведёт на первый уровень
p = await open(U, 1280, 800); await p.ev("localStorage.removeItem('origami.stars')"); await p.close();
p = await open(U, 1280, 800); await tick(p, 10);
ok('титул: название и четыре кнопки — «Играть», «Песочница», Net, «Полка»; журавлик складывается сам', (await p.ev("[...document.querySelectorAll('#menu nav .btn')].map(b => b.textContent).join()")) === 'Играть,Песочница,Net,Полка' && await p.ev("!!document.querySelector('#menu h1')?.textContent.trim()"));
await shot(p, 'title', 1280, 800);
await click(p, '[data-go=levels]'); await tick(p, 5);
ok(`«Играть» — список: ${LEVELS.length} уровней, первым — «Поверни»`, (await p.ev("[document.querySelectorAll('#levels .lv').length, document.querySelector('#levels .lv span').textContent].join()")) === `${LEVELS.length},Поверни`);
ok('вещи на столе стоят, а не висят', await p.ev(`(async () => { const THREE = await import('three'), { deskOrigami } = await import('./desk.js'); return deskOrigami().every(g => g.children.every(o => Math.abs(new THREE.Box3().setFromObject(o, true).min.z) < 1e-3)); })()`));
  ok('подложка кнопки не шире самой кнопки', await p.ev(`[...document.querySelectorAll('.btn, .row button, #choose button, .lv, .opt')].every(b => getComputedStyle(b).position !== 'static')`));
ok('боя и лишних кнопок нет', await p.ev("!document.querySelector('[data-go=battle], #tools, #cards, #judge, #intro')"));
await shot(p, 'menu', 1280, 800);

// все уровни подряд в одной вкладке: нарисованная доска совпадает с дыркой, по которой игра считает «влезло»
// (21.12 доска другого размера ложилась в угол текстуры прошлого уровня: на экране чужая дырка, победа по настоящей)
const BOARD_PX = `(() => {
  ori.table.render(0);
  const tc = document.querySelector('#table'), c = Object.assign(document.createElement('canvas'), { width: tc.width, height: tc.height }), g = c.getContext('2d');
  g.drawImage(tc, 0, 0);
  const r = tc.getBoundingClientRect(), k = tc.width / r.width;
  const lum = q => { const s = ori.toScreen(q, true), d = g.getImageData(Math.round((s[0] - r.left) * k), Math.round((s[1] - r.top) * k), 1, 1).data; return d[0] + d[1] + d[2]; };
  const H = ori.desk.hole, q = H.flat(), b = [0, 1].flatMap(i => [Math.min(...q.map(p => p[i])), Math.max(...q.map(p => p[i]))]);
  const cx = (b[0] + b[1]) / 2, cy = (b[2] + b[3]) / 2, e = 0.08;
  // дно темнее 450: центр грани бывает на светлом отпечатке глаза (у лягушки 405), доска вокруг — от 500
  return { pit: Math.max(...H.map(P => lum([0, 1].map(i => P.reduce((s, p) => s + p[i], 0) / P.length)))),
    rim: Math.min(...[[cx, b[3] + e], [cx, b[2] - e], [b[0] - e, cy], [b[1] + e, cy]].map(lum)) };
})()`;
const offBoard = [];
for (let i = 0; i < LEVELS.length; i++) {
  await p.ev(`ori.go('play', ${i})`); await tick(p, 10);
  const v = await p.ev(BOARD_PX); if (!(v.pit < 450 && v.rim > 500)) offBoard.push(`${LEVELS[i]} ${v.pit}/${v.rim}`);
}
ok('уровни подряд: доска на экране — та же дырка, что считает игра', !offBoard.length, offBoard.join(', '));
// подсказка доводит до конца и не ходит по кругу: «переверни» с обеих сторон листа — вечный цикл (лягушка, 23.12).
// На каждом шаге лист ещё и переворачивают; w = 1 — складывают не по порядку, последним из годных шагов.
const HINTS = `(async (w) => {
  const { step } = await import('./paper.js'), { MODELS } = await import('./models.js'), D = ori.desk, M = MODELS[D.id], bad = []; D.hint = 2;
  const at = st => { D.st = st; return ori.hintAt()?.s; }, end = M.steps.filter(s => !s.open).length;
  for (let k = 0; k < 40; k++) {
    const X = D.st, a = at(X), F = step(X, { flip: true }), b = at(F); D.st = X;
    if (a?.flip && b?.flip) return D.id + ': круг на шаге ' + (ori.posOn(D.id) + 1);
    if (!a) break;
    const s = (w && !a.flip && ori.nexts().filter(s => s.from && !s.mountain && step(X, s)).at(-1)) || a, n = step(X, s);
    if (!n) return D.id + ': шаг ' + (ori.posOn(D.id) + 1) + ' не складывается'; D.st = n;
  }
  return ori.posOn(D.id) >= end ? '' : D.id + ': остановился на ' + ori.posOn(D.id) + ' из ' + end;
})`;
const stuck = [];
for (const w of [0, 1]) for (let i = 0; i < LEVELS.length; i++) { await p.ev(`ori.go('play', ${i})`); await tick(p, 3); const r = await p.ev(HINTS + `(${w})`); if (r) stuck.push(r); }
ok('подсказка доводит до конца каждый уровень, без круга переворотов', !stuck.length, stuck.join(', '));
// 22.12: после победы на модели фигурка стоит в показе; «Дальше» влетал камерой в позу показа — стол сбоку, у горизонта
{
  await p.ev(`ori.go('play', ${LEVELS.indexOf('dog')}, true)`); await takeSheet(p); await tick(p, 30);
  await p.ev('ori.table.showcase(ori.desk.st, 0, true)'); await tick(p, 90);
  await p.ev(`ori.go('play', ${LEVELS.indexOf('dog') + 1}, true)`); await takeSheet(p); await tick(p, 120);
  const down = await p.ev('(() => { const c = ori.table.camera, t = ori.table.controls.target; return (c.position.z - t.z) / c.position.distanceTo(t); })()');
  ok('после показа фигурки следующий уровень влетает к доске: камера смотрит сверху', down > 0.9, down.toFixed(2));
}

// уровень 1: повернуть и перенести, без сгибов
await p.ev("ori.go('levels')"); await click(p, '#levels .lv'); await tick(p, 90);   // экран разворачивается, потом листы
{
  const names = await p.ev("[...document.querySelectorAll('#choose .three button')].map(b => b.textContent)"), open = await shown(p, '#choose');
  await new Promise(r => setTimeout(r, 400)); await shot(p, 'choose', 1280, 800);
  await takeSheet(p, 2); await tick(p, 80);
  ok('перед уровнем — три разных листа на выбор; взял второй — он и лежит', open && new Set(names).size === 3 && !(await shown(p, '#choose')) && (await p.ev('ori.desk.id')) === 'turn' && (await p.ev('ori.paper().name')) === names[1], names.join(', '));
}
ok('уровень: вид свой, пока игрок его не тронул', await p.ev('ori.table.controls.enabled && !ori.table.loose'));
const hole0 = await p.ev('JSON.stringify(ori.desk.hole)');
await shot(p, 'turn', 1280, 800);
await key(p, 'f'); await tick(p, 45); await key(p, 'f'); await tick(p, 45);
ok('переворот не двигает дырку', (await p.ev('JSON.stringify(ori.desk.hole)')) === hole0);
ok('«Поверни»: Q и перенос — победа', (await toHole(p)) && (await shown(p, '#win')), await p.ev("document.querySelector('#winText').textContent"));

// 22.12: переворот шёл задом наперёд — сетка с первого кадра уходила в старый лист, к концу полёта прыгала в новый.
// Яркость по оси переворота (она остаётся на месте): в начале полёта — как до, в конце — другая сторона листа
{
  await p.ev(`ori.go('play', ${LEVELS.indexOf('over')})`); await tick(p, 30);
  await p.ev(`(() => { const T = ori.desk.T, P = ori.desk.st.facets.flatMap(f => f.poly.map(([x, y]) => [Math.cos(T.a) * x - Math.sin(T.a) * y + T.x, Math.sin(T.a) * x + Math.cos(T.a) * y + T.y]));
    const xs = P.map(q => q[0]), ys = P.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, y0 = Math.min(...ys), y1 = Math.max(...ys);
    window.__axis = Array.from({ length: 9 }, (_, i) => [cx, y0 + (y1 - y0) * (i + 0.5) / 9]); })()`);
  const AXIS = `(() => {
    ori.table.render(0);
    const tc = document.querySelector('#table'), c = Object.assign(document.createElement('canvas'), { width: tc.width, height: tc.height }), g = c.getContext('2d');
    g.drawImage(tc, 0, 0);
    const r = tc.getBoundingClientRect(), k = tc.width / r.width;
    return window.__axis.map(q => { const s = ori.toScreen(q, true), d = g.getImageData(Math.round((s[0] - r.left) * k), Math.round((s[1] - r.top) * k), 1, 1).data; return d[0] + d[1] + d[2]; });
  })()`;
  const before = await p.ev(AXIS);
  await key(p, 'f'); await tick(p, 2); const early = await p.ev(AXIS);
  await tick(p, 45); const after = await p.ev(AXIS);
  const on = before.map((v, i) => Math.abs(v - after[i]) > 120);   // здесь лист: сторона сменилась
  ok('переворот: начинается с того, что лежало, кончается другой стороной, без рывка', on.some(Boolean) && on.every((o, i) => !o || Math.abs(early[i] - before[i]) < Math.abs(early[i] - after[i])), JSON.stringify({ before, early, after }));
}

// «Пополам»: сгиб сам по себе не выигрывает, выигрывает перенос в дырку
await p.ev(`ori.go('play', ${LEVELS.indexOf('half')})`); await tick(p, 20);
const K = Math.SQRT1_2, B0 = await at(p, [-K, -K]);
await drag(p, await at(p, [-K, K]), [B0[0] + 18, B0[1] - 8], 120);   // промах 20 px — магнит кладёт ровно
ok('«Пополам»: сгиб с промахом лёг ровно по рецепту, но это ещё не победа', (await p.ev("ori.posOn('half')")) === 1 && !(await shown(p, '#win')));
await shot(p, 'half', 1280, 800);
ok('«Пополам»: перенёс в дырку — победа, три звезды', (await toHole(p)) && (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3, await p.ev("document.querySelector('#winText').textContent"));
await shot(p, 'half-win', 1280, 800);
await click(p, '[data-act=next]'); await tick(p, 20);
ok('после «Пополам» — «Угол к углу», снова три листа', (await p.ev('ori.desk.id')) === 'corner' && (await shown(p, '#choose')));
await key(p, '3'); await tick(p, 80);
ok('лист берётся и цифрой', !(await shown(p, '#choose')));

// «Угол к углу» любой диагональю: треугольник повернуть и перенести
await drag(p, await at(p, [-K, K]), await at(p, [K, -K]), 120);
ok('«Угол к углу» другой диагональю, поворот и перенос — победа', (await toHole(p)) && await shown(p, '#win'));

// мимо всех магнитов — лист ложится, где отпустил, как в «Песочнице»; «Назад» возвращает жетон
await p.ev(`ori.go('play', ${LEVELS.indexOf('zmey')})`); await tick(p, 20);
const L0 = await at(p, [-1, 0]), Q0 = await at(p, [0, Math.SQRT2 - 1]);
await drag(p, L0, [Q0[0] + 14, Q0[1] + 14], 100);
ok('«Змей»: угол к средней линии с промахом 20 px — ровно по рецепту', (await p.ev("ori.posOn('zmey')")) === 1);
await key(p, 'z'); await tick(p, 30);
await drag(p, await at(p, [1, 0]), [L0[0] + 40, L0[1] + 160], 60);
{ const n = await p.ev('ori.desk.n'), off = await p.ev("ori.posOn('zmey')"); await key(p, 'z'); await tick(p, 60); ok('сгиб мимо всех магнитов ложится, где отпустили, «Назад» возвращает жетон', n === 1 && off === null && (await p.ev('ori.desk.n')) === 0 && (await p.ev("ori.posOn('zmey')")) === 0); }

// назад и подсказка
await p.ev(`ori.go('play', ${LEVELS.indexOf('blintz')})`); await tick(p, 20);
await drag(p, await at(p, [K, K]), await at(p, [0, 0]));
ok('сгиб засчитан в жетоны', (await p.ev('ori.desk.n')) === 1 && (await p.ev("document.querySelectorAll('#tokens i.on').length")) === 1);
await key(p, 'z'); await tick(p, 30);
ok('Z отменяет сгиб', (await p.ev('ori.desk.n')) === 0 && (await p.ev('ori.desk.hist.length')) === 0);
await key(p, 'h'); await tick(p, 10);
ok('H один раз: мигает, что взять, без стрелки, звезда цела', (await p.ev("document.querySelector('#stepNum .long').textContent")) === 'Шаг 1 из 4' && !(await p.ev('ori.desk.help')) && (await p.ev("document.querySelector('#stepText').textContent")) === 'Бери там, где мигает');
await key(p, 'h'); await tick(p, 10);
ok('H второй раз: полная подсказка словами, минус звезда', (await p.ev("document.querySelector('#stepText').textContent")) === 'Угол в центр' && await p.ev('ori.desk.help') && await p.ev("document.querySelector('[data-act=hint]').classList.contains('on')"));
await drag(p, await at(p, [-K, K]), await at(p, [K, -K]), 100);   // не по рецепту: угол через весь лист
ok('ушёл от рецепта — подсказка так и говорит', (await p.ev("document.querySelector('#stepText').textContent")).startsWith('Ушёл от рецепта'));
await key(p, 'z'); await tick(p, 30);
// сгиб двумя нажатиями: кольцо, потом куда класть
const r0 = await at(p, [K, K]), r1 = await at(p, [0, 0]);
await mouse(p, 'mouseMoved', r0[0], r0[1]); await mouse(p, 'mousePressed', r0[0], r0[1], 1); await mouse(p, 'mouseReleased', r0[0], r0[1]); await tick(p, 5);
await mouse(p, 'mouseMoved', r1[0], r1[1]); await mouse(p, 'mousePressed', r1[0], r1[1], 1); await mouse(p, 'mouseReleased', r1[0], r1[1]); await tick(p, 60);
ok('с подсказкой сгиб делается двумя нажатиями', (await p.ev("document.querySelector('#stepNum .long').textContent")) === 'Шаг 2 из 4');
await foldAll(p, 'blintz', 1); await tick(p, 40);   // остальные три угла
ok('с подсказкой — не больше двух звёзд', (await toHole(p)) && (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 2, await p.ev("document.querySelector('#winText').textContent"));
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}],
['журавлик', async (open, ok) => {
let p;
// журавлик одним уровнем — одними жестами, без подсказки: составные шаги жест по стрелке делает сам; в финале — фигурка
// в 3D с расправленными крыльями и полка
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
{
  const start = (await p.ev('ori.desk.id')) === 'crane' && (await p.ev("ori.posOn('crane')")) === 0;
  await foldAll(p, 'crane'); const placed = await toHole(p); await tick(p, 200);
  const title = await p.ev("document.querySelector('#winTitle').textContent"), stars = await p.ev("document.querySelectorAll('#winStars .on').length");
  ok('журавлик одним уровнем: с начала до конца жестами, влез на 3 звезды', start && placed && (await shown(p, '#win')) && title === 'Журавлик готов!' && stars === 3, `${title}, ${stars}★`);
}
ok('в финале крылья расправлены', (await p.ev("ori.desk.st.soft.map(([, a]) => a.toFixed(2)).join()")) === (Math.PI * 0.55).toFixed(2) + ',' + (Math.PI * 0.55).toFixed(2));
await shot(p, 'crane-win', 1280, 800);
ok('журавлик на полке', (await p.ev("JSON.parse(localStorage.getItem('origami.shelf'))[0].id")) === 'crane');
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// журавлик только подсказкой (разбор критика, п. 7): H дважды, тянуть от кольца по стрелке, переворот — мигающей
// кнопкой. Короткий шаг камера приближает: стрелка на экране — не меньше 120 px
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
const arrows = [], ARROW = `(() => { const s = ori.hintAt()?.s; if (!s?.from) return null; const a = ori.toScreen(s.from), b = ori.toScreen(s.to); return Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])); })()`;
await key(p, 'h'); await key(p, 'h'); await tick(p, 40);
for (let i = 0; i < 24; i++) {
  const s = await p.ev('ori.hintAt()?.s ?? null');
  if (!s) break;
  if (s.flip) { if (await p.ev("document.querySelector('[data-act=flip]').classList.contains('pulse')")) await click(p, '[data-act=flip]'); await tick(p, 60); continue; }
  arrows.push(await p.ev(ARROW));
  const a = await at(p, s.from), b = await at(p, s.to);
  await drag(p, a, [a[0] + (b[0] - a[0]) * 0.8, a[1] + (b[1] - a[1]) * 0.8], 100);   // от кольца на 80 % стрелки
}
{
  const placed = await toHole(p); await tick(p, 200);
  // 110 px: камера уровня наклонена на 14° (22.12) — стрелка вдоль стола короче на ~3 %, у головы было 123 px, стало 117
  ok('журавлик только подсказкой: влез, стрелки не короче 110 px', placed && await shown(p, '#win') && arrows.every(l => l >= 110), arrows.join(' '));
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// по-бумажному: на «Лепестках» сначала змей (и верх вниз) — рецепт не теряется и сгибы змея не в счёт;
// заднее крыло — переворот, долина, переворот
const Hp = 1 / Math.SQRT2 - 1;
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
await foldAll(p, 'crane', 0, 5);
const n0 = await p.ev('ori.desk.n');
await drag(p, await at(p, [-0.5, -0.5]), await at(p, [0, Hp]), 90);
await drag(p, await at(p, [0.5, -0.5]), await at(p, [0, Hp]), 90);
await drag(p, await at(p, [0, 0]), await at(p, [0, 2 * Hp]), 90);
const kite = [await p.ev("ori.posOn('crane')"), await p.ev('ori.desk.n')];
await key(p, 'o'); await drag(p, await at(p, [0, -1]), await at(p, [0, 2 * Hp + 1]), 150);
ok('змей и верх вниз перед лепестком — всё ещё рецепт, лепесток с него складывается', kite.join() === `5,${n0}` && (await p.ev("ori.posOn('crane')")) === 6 && (await p.ev('ori.desk.n')) === n0 + 1, `${kite} → ${await p.ev("ori.posOn('crane')")}`);
await p.close();
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
await foldAll(p, 'crane', 0, 16); await key(p, 'f'); await tick(p, 60);
{ await key(p, 'h'); await key(p, 'h'); await tick(p, 30); const s = await p.ev('ori.hintAt().s'); await drag(p, await at(p, s.from), await at(p, s.to), 90); }
await key(p, 'f'); await tick(p, 60);
{
  const pos = await p.ev("ori.posOn('crane')"), placed = await toHole(p); await tick(p, 200);
  ok('заднее крыло переворотом и долиной — рецепт на месте, крылья готовы', pos === 17 && placed && await shown(p, '#win'), `шаг ${pos}`);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}],
['выбор сгиба и обе стороны', async (open, ok) => {
// 31.12: рецепт за игрока не складывает; что выйдет из сгиба — картинками у руки, зеркальный — той же рукой (B)
const p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
const C = await steps(p, 'crane'), pos = () => p.ev("ori.posOn('crane')"), n = () => p.ev('ori.desk.n');
await foldAll(p, 'crane', 0, 2); const st2 = await p.ev("import('./paper.js').then(P => P.shapeKey(ori.desk.st))");
await drag(p, await at(p, C[2].from), await at(p, C[2].to), 100);
ok('на уровне обычный хват — обычный сгиб: карман сам не расплющивается', (await pos()) !== 3); await key(p, 'z'); await tick(p, 60);
ok('«Назад» вернул лист', (await p.ev("import('./paper.js').then(P => P.shapeKey(ori.desk.st))")) === st2);
await foldAll(p, 'crane', 2, 8); const n0 = await n();
await key(p, 'b'); await tick(p, 3);
{ const [q, to] = await tipOf(p, C[8]); await drag(p, await at(p, q), await at(p, to), 100); }
ok('«Обе стороны»: обе ноги спереди одним движением, за один сгиб', (await pos()) === 10 && (await n()) === n0 + 1, `шаг ${await pos()}`);
await key(p, 'z'); await tick(p, 90); ok('«Назад» разгибает обе', (await pos()) === 8 && (await n()) === n0);
{ const [q, to] = await tipOf(p, C[8]); await drag(p, await at(p, q), await at(p, to), 100); await key(p, 'f'); await tick(p, 60); const [r, w] = [q, to].map(v => [-v[0], v[1]]); await drag(p, await at(p, r), await at(p, w), 100); await key(p, 'f'); await tick(p, 60); }
ok('и сзади — после переворота', (await pos()) === 12, `шаг ${await pos()}`);
{ const [q, to] = await tipOf(p, C[12]), A = await at(p, q), B = await at(p, to);   // «Внутрь» — уже на ходу, без чипа
  await mouse(p, 'mouseMoved', ...A); await mouse(p, 'mousePressed', ...A, 1);
  for (let i = 1; i <= 16; i++) { await mouse(p, 'mouseMoved', A[0] + (B[0] - A[0]) * i / 16, A[1] + (B[1] - A[1]) * i / 16, 1); await tick(p, 2); }
  const seen = await p.ev("[...document.querySelectorAll('#ways button')].map(b => b.dataset.way ?? 'both')"); await shot(p, 'ways', 1280, 800);
  ok('пока тянут шею, рядом картинки: и «Внутрь», и обе стороны', seen.includes('in') && seen.includes('both'), seen.join());
  await key(p, 'i'); await tick(p, 5); await mouse(p, 'mouseReleased', ...B); await tick(p, 200); }
ok('шея и хвост ушли внутрь разом', (await pos()) === 14, `шаг ${await pos()}`);
await key(p, 'b'); await tick(p, 3); await foldOn(p, 'crane'); const placed = await toHole(p); await tick(p, 200);
ok('журавлик парами сложен и влез, три звезды', placed && await shown(p, '#win') && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3);
await p.close();
const q = await open(U + '#free', 1280, 800); await tick(q, 10);
await foldAll(q, 'crane', 0, 8); await key(q, 'b'); await tick(q, 3);
{ const [a, b] = await tipOf(q, C[8]); await drag(q, await at(q, a), await at(q, b), 100); }
await q.ev(`ori.share.add(${JSON.stringify(await q.ev('ori.share.code()'))})`); await tick(q, 30);
ok('сложенное парой едет в коде двумя обычными шагами', (await q.ev('ori.desk.id')) === 'my1' && (await q.ev("ori.pathOf('my1').length")) === 11, `${await q.ev("ori.pathOf('my1').length")}`);
await q.ev("localStorage.removeItem('origami.custom')");
ok('ошибок в консоли нет', !p.logs.length && !q.logs.length, p.logs[0] ?? q.logs[0]); await q.close();
}],
// каждый уровень оригами складывается одной рукой: сгибы, картинки, «Внутрь», «Раскрыть», переворот — без шагов рецепта
...[0, 1, 2, 3].map(q => [`рукой ${q + 1}: каждый уровень`, async (open, ok) => {
  for (const id of LEVELS.filter(l => !MODELS[l].hole).filter((l, i) => (process.env.ONLY ? q === 0 && process.env.ONLY.split(',').includes(l) : i % 4 === q))) {
    const p = await open(U + `#play=${id}`, 1280, 800); await tick(p, 10); if (await p.ev('ori.desk.id') !== id) { ok(`${id}: уровень открылся`, false); await p.close(); continue; }
    await foldOn(p, id); const i = await p.ev(`ori.posOn('${id}')`), S = MODELS[id].steps, end = S.findIndex(s => s.open);
    ok(`${id}: сложен рукой`, i === (end < 0 ? S.length : end) && !p.logs.length, `шаг ${i} из ${S.length}${p.logs[0] ?? ''}`); await p.close();
  }
}]),
['вид: два пальца и двойное нажатие', async (open, ok) => {
for (const id of ['#free', '#play=dog']) {
  const p = await open(U + id, 390, 844); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await tick(p, 10); if (await shown(p, '#choose')) await takeSheet(p); await tick(p, 150);
  const T = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) }), where = async () => [await at(p, [0, 1]), await at(p, [0, -1])], gone = (a, b) => Math.max(...a.flat().map((v, i) => Math.abs(v - b.flat()[i])));
  const two = async (a, b) => { await T('touchStart', [a[0]]); await T('touchStart', [a[0], b[0]]); for (let k = 1; k <= 8; k++) { await T('touchMove', [a, b].map(([s, e]) => s.map((v, i) => v + (e[i] - v) * k / 8))); await tick(p, 1); } await T('touchEnd', [a[1]]); await T('touchEnd', []); await tick(p, 15); };
  const w0 = await where(), len = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  await two([[150, 400], [185, 430]], [[250, 400], [285, 430]]); const w1 = await where();
  await two([[150, 400], [100, 400]], [[250, 400], [300, 400]]); const w2 = await where();
  ok(`${id}: два пальца двигают и приближают, лист не согнут`, gone(w0, w1) > 20 && len(w2) > len(w1) * 1.6 && (await p.ev('ori.desk.n')) === 0 && await shown(p, '#recenter'));
  for (let i = 0; i < 2; i++) { await T('touchStart', [[200, 600]]); await T('touchEnd', []); } await tick(p, 150);
  ok(`${id}: двойное нажатие вернуло вид`, gone(w0, await where()) < 3 && !(await shown(p, '#recenter')), `${gone(w0, await where()).toFixed(1)} px`);
  ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}
}],
['раскрытие и расправка', async (open, ok) => {
// Кирилл, 22.12: «все ещё нельзя открыть фигуры, например слон тупо сплющенный»
const p = await open(U + '#play=elephant', 1280, 800); await tick(p, 10);
await foldOn(p, 'elephant'); await toHole(p); await tick(p, 260);
const thick = () => p.ev("(() => { const x = ori.table.soft?.x; if (!x) return 0; let a = 9, b = -9; for (let i = 2; i < x.length; i += 3) { a = Math.min(a, x[i]); b = Math.max(b, x[i]); } return b - a; })()"), rec = () => p.ev("JSON.parse(localStorage.getItem('origami.shelf') ?? '[]')[0]?.pose");
const t0 = await thick(); await shot(p, 'elephant-open', 1280, 800);
ok('слон сложен, влез и раскрылся сам', t0 > 0.15, `толщина ${t0.toFixed(2)} листа`);
const hold = await p.ev("(() => { const r = document.querySelector('#stage canvas').getBoundingClientRect(); for (let y = 0.2; y < 0.8; y += 0.02) for (let x = 0.4; x < 0.6; x += 0.02) { const e = { clientX: r.left + r.width * x, clientY: r.top + r.height * y }; if (document.elementFromPoint(e.clientX, e.clientY)?.tagName === 'CANVAS' && ori.table.pick(e)) return [e.clientX, e.clientY]; } })()");
const r0 = await rec(); if (hold) await drag(p, hold, [hold[0] + 60, hold[1] + 40], 60);
ok('в конце уровня фигурку тянут мышкой, поза уходит на полку', !!hold && !!(await rec()) && (await rec()) !== r0);
await shot(p, 'elephant-pulled', 1280, 800); ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}],
['«Свободно»: действия и листы', async (open, ok) => {
let p;
// «Внутрь» (разбор критика, п. 8): в «Свободно» база и ноги, чип «Внутрь», кончик ноги вверх — шея выворачивается
p = await open(U + '#free', 1280, 800); await tick(p, 10);
{
  const C = await steps(p, 'crane');
  let hijack = 0;   // обычное перетаскивание вдоль стрелки особого шага рецепта — всё равно обычный сгиб
  for (const s of C.slice(0, 12)) {
    if (s.from && !s.sel) { await byHand(p, s); continue; }
    if (s.flip) { await key(p, 'f'); await tick(p, 60); continue; }
    if (!s.parts) { await drag(p, await at(p, s.from), await at(p, s.to), 100); continue; }
    const was = await p.ev('ori.posOn("crane")'); await drag(p, await at(p, s.from), await at(p, s.to), 100);
    if (await p.ev('ori.posOn("crane")') === was + 1) hijack++; else if (await p.ev('ori.posOn("crane")') !== was) { await p.ev('ori.undo()'); await tick(p, 60); }
    if (await p.ev('ori.posOn("crane")') === was) { await p.ev(`ori.doStep(ori.nexts().find(s => (s.parts || s.mountain) && !s.place))`); await tick(p, 100); }
  }
  ok('«Свободно»: обычный сгиб не превращается сам в «Раскрыть» или лепесток', !hijack, `перехватов ${hijack}`);
  await click(p, '[data-act=inside]');
  let calls = []; for (let i = 0; i < 400; i++) { calls = await p.ev("ori.livePoints('inside')"); if (calls.length > 2) break; await new Promise(r => setTimeout(r, 100)); }   // их ищет воркер, в настоящем времени
  const all = await p.ev("import('./paper.js').then(P => P.keyPoints(ori.desk.st).length)");
  ok('«Внутрь» показывает точки, за которые сработает, — не все подряд', calls.length > 2 && calls.length < all, `${calls.length} из ${all}`);
  const lit = await p.ev("document.querySelector('[data-act=inside]').classList.contains('on')");
  const [tip, goal] = await tipOf(p, C[12]);
  await drag(p, await at(p, tip), await at(p, goal), 120);
  ok('«Внутрь» в «Свободно»: шея журавлика выворачивается без рецепта, чип потом гаснет', lit && (await p.ev("ori.posOn('crane')")) === 13 && !(await p.ev("document.querySelector('[data-act=inside]').classList.contains('on')")), `шаг ${await p.ev("ori.posOn('crane')")}`);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
// «Раскрыть» (22.12): база птицы чипом O, как руками, без шагов рецепта; потом клапан, которого нет ни в одной модели
p = await open(U + '#free', 1280, 800); await tick(p, 10);
{
  const C = await steps(p, 'crane'), log = [];
  await key(p, 'o'); await drag(p, await at(p, [0, -1]), await at(p, [0, 0]), 60);
  ok('«Раскрыть» на чистом листе: сгиба нет, сказано почему', (await p.ev('ori.desk.n')) === 0 && (await p.ev("document.querySelector('#toast').textContent")).includes('нечего раскрыть'));
  await key(p, 'o');
  for (const [i, s] of C.slice(0, 8).entries()) {
    if (s.flip) { await key(p, 'f'); await tick(p, 60); continue; }
    if (i > 1) await key(p, 'o');
    await drag(p, await at(p, s.from), await at(p, s.to), 110); log.push(await p.ev("ori.posOn('crane')"));
  }
  ok('«Раскрыть»: база птицы — два расплющивания и два лепестка, лист узнан как журавлик', log.at(-1) === 8, log.join());
  await key(p, 'z'); await key(p, 'z'); await tick(p, 80); await key(p, 'z'); await tick(p, 80);
  const n = await p.ev('ori.desk.n'); await key(p, 'o'); await drag(p, await at(p, [0.5, -0.5]), await at(p, [0, -Math.SQRT1_2]), 110);
  ok('«Раскрыть»: клапан квадрата расплющен вбок (база лягушки), рецепта на это нет', (await p.ev('ori.desk.n')) === n + 1 && (await p.ev("ori.posOn('crane')")) === null, `сгибов ${n} → ${await p.ev('ori.desk.n')}`);
  await shot(p, 'open-frog', 1280, 800);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
// форма листа в «Свободно» (Кирилл, 22.12): окно «Бумага» и листы, разбросанные по столу; прошлый лист возвращает Z
p = await open(U + '#free', 1280, 800); await tick(p, 40);
{
  const calm = () => new Promise(r => setTimeout(r, 400));   // окно проявляется по настоящим часам
  const area = () => p.ev("(() => { const q = ori.desk.st.facets.map(f => f.poly); return q.reduce((s, v) => s + Math.abs(v.reduce((a, [x, y], i) => { const [u, w] = v[(i + 1) % v.length]; return a + x * w - u * y; }, 0)) / 2, 0); })()");
  await shot(p, 'loose', 1280, 800);
  await click(p, '[data-act=papers]'); await calm(); await shot(p, 'papers', 1280, 800);
  const n = await p.ev("document.querySelectorAll('#paperGrid .sws')[0].children.length");
  await click(p, '#paperGrid .sw[title="Шестиугольник"]'); await tick(p, 40);
  const k = await p.ev('ori.desk.st.facets[0].poly.length');
  ok('окно «Бумага»: шесть форм; взял шестиугольник — он на столе, площадь та же', n === 6 && k === 6 && Math.abs((await area()) - 2) < 1e-6 && !(await shown(p, '#papers')), `форм ${n}, углов ${k}`);
  const f = await p.ev("ori.desk.st.facets[0].poly.map(q => ori.desk.st.facets[0].m[0] * q[0])") && await p.ev("(() => { const f = ori.desk.st.facets[0], w = q => [f.m[0] * q[0] + f.m[1] * q[1] + f.m[4], f.m[2] * q[0] + f.m[3] * q[1] + f.m[5]]; return [w(f.poly[0]), w(f.poly[3])]; })()");
  await drag(p, await at(p, f[0]), await at(p, f[1]), 110);
  const folded = await p.ev('ori.desk.n');
  const kinds = await p.ev('ori.loose().map(l => l.sheet).join()'), i = 1;   // квадрат: не та форма, что в работе
  const L = await p.ev(`(() => { const c = document.querySelector('#table'), r = c.getBoundingClientRect(); for (let y = r.top + 20; y < r.bottom - 20; y += 12) for (let x = r.left + 20; x < r.right - 20; x += 12) if ([[0, 0], [12, 12], [-12, 12]].every(([a, b]) => ori.table.pickLoose({ clientX: x + a, clientY: y + b }) === ${i})) return [x, y]; return null; })()`);
  await mouse(p, 'mouseMoved', ...L); await mouse(p, 'mousePressed', ...L, 1); await mouse(p, 'mouseReleased', ...L); await tick(p, 60);
  const took = await p.ev('ori.desk.sheet'), left = await p.ev(`ori.loose()[${i}].sheet`), clean = await p.ev('ori.desk.n');
  await shot(p, 'loose-taken', 1280, 800);
  ok('лист со стола: нажал — он в работе, а прошлый лёг на его место', folded === 1 && took === kinds.split(',')[i] && left === 'hex' && clean === 0, `${kinds} → ${took}, на столе ${left}, сгибов было ${folded}`);
  await key(p, 'z'); await tick(p, 20);
  ok('Z на чистом листе возвращает прошлый со сгибами', (await p.ev('ori.desk.sheet')) === 'hex' && (await p.ev('ori.desk.n')) === 1);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
// ступенька «Внутрь»: подсказка мигает чипом; обычным сгибом не пройти, обратным — победа
p = await open(U + '#play=inside', 1280, 800); await tick(p, 10);
{
  const [S] = await steps(p, 'inside');
  await key(p, 'h'); await tick(p, 10);
  const pulse = await p.ev("document.querySelector('[data-act=inside]').classList.contains('pulse')");
  await key(p, 'h'); await key(p, 'h');
  await drag(p, await at(p, S.from), await at(p, S.to), 100);
  const plain = await p.ev("ori.posOn('inside')"); await key(p, 'z'); await tick(p, 60);
  await key(p, 'i'); await drag(p, await at(p, S.from), await at(p, S.to), 100);
  const placed = await toHole(p); await tick(p, 40);
  ok('ступенька «Внутрь»: чип мигает подсказкой, обычный сгиб не тот, обратный влезает', pulse && plain === null && placed && await shown(p, '#win'), `мигает ${pulse}, обычный ${plain}`);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// журавлик в другую сторону: первый сгиб снизу вверх — рецепт тот же, жесты и подсказка идут за листом
p = await open(U + '#play=crane', 1280, 800); await tick(p, 10);
await drag(p, await at(p, [0, -1]), await at(p, [0, 1]), 100);
ok('журавлик снизу вверх — рецепт узнан', (await p.ev("ori.posOn('crane')")) === 1, `шаг ${await p.ev("ori.posOn('crane')")}`);
await foldOn(p, 'crane'); await toHole(p); await tick(p, 200);
ok('журавлик снизу вверх сложен жестами до конца и влез', (await shown(p, '#win')) && (await p.ev("document.querySelectorAll('#winStars .on').length")) === 3, `шаг ${await p.ev("ori.posOn('crane')")}`);
await shot(p, 'crane-turned', 1280, 800);
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}],
['«Свободно» и полка', async (open, ok) => {
let p;
// «Свободно»: тот же журавлик без уровня и подсказки, потом на полку
p = await open(U, 1280, 800); await p.ev("localStorage.setItem('origami.shelf', JSON.stringify([{ id: 'dog', name: 'Пёс', paper: 'momiji', t: 1 }]))"); await p.close();
p = await open(U + '#free', 1280, 800); await tick(p, 10);
await foldAll(p, 'crane');
ok('в «Свободно» журавлик складывается жестами до конца', (await p.ev("ori.posOn('crane')")) === 17, `шаг ${await p.ev("ori.posOn('crane')")}`);
const was = 1;   // на полке уже стоит пёс
// крыло — грань последнего сгиба, видная сверху: pick в её середине попадает в неё же
const WING = `(() => { const S = ori.table.soft, V = [...new Set(S.m.tris.filter(t => ori.desk.spread.cur.facets[t[3]].hinges.at(-1) === ori.desk.spread.cur.folds.length - 1).flatMap(t => t.slice(0, 3)))], P = i => [S.x[i * 3], S.x[i * 3 + 1], S.x[i * 3 + 2]];
  const at = S.m.tris.filter(t => V.includes(t[0])).map(t => ori.table.screenOf([0, 1, 2].map(k => (P(t[0])[k] + P(t[1])[k] + P(t[2])[k]) / 3))).find(s => V.includes(ori.table.pick({ clientX: s[0], clientY: s[1] })?.t?.[0]));
  return { x: V.map(P), at }; })()`;   // крыло — грани последнего сгиба: где их вершины и где за них взять
const gone = (a, b) => Math.max(...a.x.map((p, i) => Math.hypot(...p.map((v, k) => v - b.x[i][k]))));
// «На полку» (Кирилл, 21.12): фигурка встаёт, её расправляют руками — крыло тянется, тело не берётся
await click(p, '[data-act=toShelf]'); await tick(p, 120);
ok('«На полку»: журавлик встал, его можно расправить, из кнопок — «Назад», «На полку», «Выложить»', (await p.ev('!!ori.desk.spread')) && (await p.ev("document.querySelector('#stepText').textContent")) === 'Расправь фигурку руками' && (await p.ev("[...document.querySelectorAll('#dock .btn')].filter(b => b.offsetParent).map(b => b.dataset.act).join()")) === 'undo,toShelf,share');
{
  const w0 = await p.ev(WING);
  if (w0.at) await drag(p, w0.at, [w0.at[0], w0.at[1] - 60], 60);
  const w1 = await p.ev(WING), r = await p.ev("import('./soft.js').then(({ strain }) => strain(ori.table.soft))");
  ok('потянул крыло — бумага пошла за рукой, осталась так и не растянулась', !!w0.at && gone(w0, w1) > 0.05 && r < 0.02, `ушло на ${gone(w0, w1).toFixed(2)} листа, растяжение ${r.toFixed(4)}`);
  await shot(p, 'free-spread', 1280, 800);
}
await click(p, '[data-act=undo]'); await tick(p, 30);
ok('«Назад» из расправления — складывать дальше, журавлик цел', !(await p.ev('ori.desk.spread')) && (await p.ev("ori.posOn('crane')")) === 17);
await click(p, '[data-act=toShelf]'); await tick(p, 120);
{ const { at } = await p.ev(WING); await drag(p, at, [at[0], at[1] - 60], 60); }
const packed = await p.ev('ori.table.packed()');   // расправлена рукой — такой фигурка и должна встать на полку
await click(p, '[data-act=toShelf]'); await tick(p, 30);
ok('«На полку» узнаёт журавлика', (await p.ev("JSON.parse(localStorage.getItem('origami.shelf'))[0].name")) === 'Журавлик' && (await p.ev("JSON.parse(localStorage.getItem('origami.shelf') ?? '[]').length")) === was + 1);
await shot(p, 'free', 1280, 800);
const e0 = await empty(p), az = await p.ev('ori.table.controls.getAzimuthalAngle()');
await drag(p, e0, [e0[0] + 160, e0[1] - 20], 20);
ok('«Свободно»: мимо бумаги крутится стол', Math.abs((await p.ev('ori.table.controls.getAzimuthalAngle()')) - az) > 0.2);
// произвольный сгиб (Кирилл, 21.12): мимо магнитов угол ложится, где отпустил
await click(p, '[data-act=restart]'); await tick(p, 10);
{
  const [c0, to] = await offMagnet(p);
  await drag(p, await at(p, c0), await at(p, to));
  const n = await p.ev('ori.desk.hist.length'), g = await gap(p, to);
  ok('«Свободно»: сгиб мимо магнитов — угол лёг, где отпустил', n === 1 && g < 0.03, `сгибов ${n}, угол в ${g.toFixed(3)} от точки`);
}
// полка (Кирилл, 22.12: «должна быть 3д, чтобы брать, смотреть, крутить»)
{
  const [rec, whole] = await p.ev("(() => { const x = JSON.parse(localStorage.getItem('origami.shelf'))[0]; return [{ id: x.id, n: x.fold?.steps.length, pose: x.pose, img: !!x.img }, JSON.stringify(x).length]; })()");
  await p.ev("ori.go('shelf')"); await tick(p, 40); await new Promise(r => setTimeout(r, 300)); await tick(p, 5); await shot(p, 'shelf', 1280, 800);
  const d = await p.ev("(() => { const s = ori.shelf3d(), x = JSON.parse(localStorage.getItem('origami.shelf')), own = s.geo(x[0]), std = s.geo({ id: 'crane', paper: 'red' }); return Math.abs(own.r - std.r) + Math.abs(own.foot - std.foot); })()");
  ok('полка помнит, как сложено и расправлено: шаги и поза, не картинка', rec.id === 'crane' && rec.n >= 17 && rec.pose === packed && d > 0.01 && !rec.img && whole < 8000, `шагов ${rec.n}, запись ${whole} байт, форма против рецепта ${d.toFixed(3)}`);
  const S = () => p.ev('ori.shelf3d().state()'), c = await p.ev('ori.shelf3d().screen(0)');
  await mouse(p, 'mouseMoved', ...c); await mouse(p, 'mousePressed', ...c, 1); await mouse(p, 'mouseReleased', ...c); await tick(p, 40);
  await drag(p, [640, 380], [560, 330], 30);
  ok('полка: потянул за бумагу — фигурка расправилась и запомнила это', (await p.ev("JSON.parse(localStorage.getItem('origami.shelf'))[0].pose")) !== packed && !!packed);
  const a = await S(); await drag(p, [150, 380], [370, 430], 1); const b = await S(), dot = Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0));
  await shot(p, 'shelf-held', 1280, 800);
  ok('полка: нажал — фигурка в руках, тянешь мимо бумаги — крутится', a.held === 0 && a.k === 1 && dot < 0.9 && (await shown(p, '#shelfCard')), `поворот ${(2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI).toFixed(0)}°`);
  await key(p, 'Escape'); await tick(p, 40);
  ok('полка: Esc ставит на место, второй — в меню', (await S()).held === null && !(await shown(p, '#shelfCard')) && (await shown(p, '#shelf')));
  await key(p, 'ArrowRight'); await key(p, 'Enter'); await tick(p, 40); const k = (await S()).held; await click(p, '[data-act=refold]'); await tick(p, 10);
  ok('полка: стрелки и Enter берут фигурку, «Сложить ещё раз» — её уровень в её бумаге', k === 1 && (await p.ev('ori.desk.id')) === 'dog' && (await p.ev('ori.paper().id')) === 'momiji', `взята ${k}`);
}
{   // тысяча журавликов: стоят только видимые, до низа доезжает; запись старой версии — картонкой со снимком
  const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await p.ev(`localStorage.setItem('origami.shelf', JSON.stringify([...Array.from({ length: 1000 }, (_, i) => ({ id: 'crane', name: 'Журавлик', paper: 'red', t: i })), { id: 'free', name: 'Своя модель', paper: 'red', img: '${px}', t: 5000 }]))`);
  const q = await open(U + '#shelf', 1280, 800); await tick(q, 20);
  const a = await q.ev('ori.shelf3d().state()'), r = await q.ev("document.querySelector('#shelfNote').textContent"), wish = await q.ev("document.querySelector('#wish').offsetParent ? document.querySelector('#wish').textContent : ''");
  for (let i = 0; i < 40; i++) await q.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: 3000 });
  await tick(q, 60); await shot(q, 'shelf-1000', 1280, 800);
  const b = await q.ev('ori.shelf3d().state()');
  ok('полка на 1001 фигурку: на сцене только видимые, колесо довозит до низа, за тысячу журавликов — почта', a.live < 50 && b.live < 50 && b.max > 100 && Math.abs(b.scroll - b.max) < 0.01 && r.includes('1000 из 1000') && wish.includes('contact@ratphoon.com'), `на сцене ${a.live} и ${b.live}, прокрутка ${b.scroll.toFixed(1)} из ${b.max.toFixed(1)}`);
  ok('ошибок в консоли нет', !q.logs.length, q.logs[0]); await q.close();
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}],
// 26.12, отзыв на itch: первое ухо пса не прилипло, с подсказкой второе встало. Взял в 30 px от кончика (палец — столько же),
// довёл ровно до цели — рука держала точку края, и ухо ложилось к соседней точке. Сдвиг хвата не идёт и в отпускание
['хват мимо угла: пёс без подсказки', async (open, ok) => {
for (const touch of [false, true]) {
  const p = await open(U + '#play=dog', touch ? 390 : 1280, touch ? 844 : 800); if (touch) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const T = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  await tick(p, 60); if (await shown(p, '#choose')) await takeSheet(p); await tick(p, 90);
  const S = await steps(p, 'dog'); await p.ev('ori.doStep(ori.nexts()[0])'); await tick(p, 90);
  for (const [i, side] of [[1, 1], [2, -1]]) {
    const miss = [];
    for (const [dx, dy] of [[30 * side, 0], [21 * side, 21], [0, 30], [-21 * side, -21], [0, -18]]) {   // по бумаге и мимо неё
      const A = await at(p, S[i].from), B = await at(p, S[i].to), a = [A[0] + dx, A[1] + dy], n0 = await p.ev('ori.desk.n');
      if (touch) { await T('touchStart', [a]); await tick(p, 1); for (let k = 1; k <= 8; k++) { await T('touchMove', [[a[0] + (B[0] - a[0]) * k / 8, a[1] + (B[1] + 72 - a[1]) * k / 8]]); await tick(p, 1); } await T('touchEnd', []); await tick(p, 60); }
      else await drag(p, a, B, 60, 8);
      if ((await p.ev("ori.posOn('dog')")) !== i + 1) miss.push(`${dx},${dy}`);
      if ((await p.ev('ori.desk.n')) > n0) { await p.ev('ori.undo()'); await tick(p, 90); }
    }
    ok(`${touch ? 'палец' : 'мышь'}: ухо ${i} взято в 18–30 px от угла и отпущено на цели — легло по рецепту`, !miss.length, miss.join(' ') || undefined);
    await p.ev('ori.doStep(ori.nexts()[0])'); await tick(p, 90);
  }
  ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}
}],
// 28.12, отзыв на itch (ZzZetra): сложил прямо в дырке, внизу «Заполнено 100 %», а уровень не засчитан. Это уровень «Внутрь»: угол лёг
// сверху, силуэт тот же. Объяснение висело 2,6 с под плашкой с процентами. Заодно: «Назад» и прерванный перенос над дыркой не засчитывались
...[0, 1, 2, 3].map(q => [`сложено прямо в дырке, четверть ${q + 1}`, async (open, ok) => {
  const p = await open(U + '#play=dog', 1280, 800); await tick(p, 10); await p.ev(HOLE);
  const res = await p.ev(`(async () => { const { LEVELS } = await import('./models.js'), r = []; for (let i = ${q}; i < LEVELS.length; i += 4) if (ori.pathOf(LEVELS[i]).length > 1) r.push([LEVELS[i], await inHole(i)]); return r; })()`), bad = res.filter(([, v]) => v !== 'ok');
  ok('лист лежит на месте дырки и там же складывается — засчитан на последнем сгибе', res.length > 8 && !bad.length, bad.map(v => v.join(': ')).join('; ') || `уровней ${res.length}`);
  ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}]),
...[false, true].map(touch => [`сложено прямо в дырке, ${touch ? 'палец' : 'мышь'}`, async (open, ok) => {
  const p = await open(U + '#play=dog', touch ? 390 : 1280, touch ? 844 : 800); if (touch) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tick(p, 10); await p.ev(HOLE);
  const T = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) }), done = () => p.ev('ori.desk.done');
  const hand = async (s, wait = 100) => {
    const A = await at(p, s.from), B = await at(p, s.to);
    if (!touch) return drag(p, A, B, wait);
    let up = 72, e = Infinity; for (let u = 0; u <= 72; u += 0.5) { const d = Math.abs(72 * Math.min(1, Math.hypot(B[0] - A[0], B[1] + u - A[1]) / 40) - u); if (d < e) { e = d; up = u; } }   // вынос точки над пальцем растёт первые 40 px: на коротком шаге он меньше
    await T('touchStart', [A]); await tick(p, 1); for (let k = 1; k <= 12; k++) { await T('touchMove', [[A[0] + (B[0] - A[0]) * k / 12, A[1] + (B[1] + up - A[1]) * k / 12]]); await tick(p, 2); } await T('touchEnd', []); await tick(p, wait);
  };
  const next = () => p.ev('JSON.parse(JSON.stringify(ori.nexts()[0] ?? null))'), over = id => p.ev(`(async () => { const { LEVELS } = await import('./models.js'); return inHole(LEVELS.indexOf('${id}'), true); })()`);
  const plate = () => p.ev("(e => (e.hidden ? '' : e.textContent.trim()))(document.querySelector('#fill'))"), says = () => p.ev("document.querySelector('#stepText').textContent + ' / ' + document.querySelector('#tip').textContent");
  for (const id of ['corner', 'dog', 'cup']) {   // «Угол к углу» — лист заранее повёрнут на 45°
    await over(id); let n = 0; while (!(await done()) && n++ < 8) { const s = await next(); if (!s?.from) break; await hand(s); }
    ok(`${id}: сложен жестами прямо в дырке — засчитан`, await done());
  }
  await over('inside'); const S = await next();   // жест тот же, а «Внутрь» не включено: угол ложится сверху
  await hand(S, 400); const seen = [await plate(), await says()]; await shot(p, `in-hole-wrong${touch ? '-phone' : ''}`, touch ? 390 : 1280, touch ? 844 : 800);
  ok('«Внутрь», угол сверху: 100 % не показано, причина видна и через 7 с', !(await done()) && !/100/.test(seen[0]) && /Влезло, но угол лёг сверху.* \/ «Назад» и включи «Внутрь»/.test(seen[1]) && await p.ev("(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)(document.querySelector('#tip'))"), seen.join(' | '));
  await click(p, '[data-act=undo]'); await tick(p, 60); ok('«Назад» — причина убрана', !/Влезло/.test(await says()), await says());
  await click(p, '[data-act=inside]'); await hand(S, 200); ok('«Внутрь» включено, угол ушёл между слоями — засчитан', await done());
  for (const id of ['corner', 'dog', 'hex']) {   // лишний сгиб, перенёс в дырку, «Назад»
    const r = await p.ev(`(async () => { const { LEVELS } = await import('./models.js'); return undoInHole(LEVELS.indexOf('${id}')); })()`);
    ok(`${id}: лишний сгиб отменён уже в дырке — засчитан`, r === 'ok', r);
  }
  if (touch) {   // звонок или второй палец, когда готовый лист уже над дыркой
    await p.ev("import('./models.js').then(({ LEVELS }) => ori.go('play', LEVELS.indexOf('half')))"); await tick(p, 10); if (await shown(p, '#choose')) await takeSheet(p); await tick(p, 90);
    await p.ev('ori.doStep(ori.nexts()[0])'); await tick(p, 90); let c = await p.ev(PIECE); for (let i = 0; i < 8 && !c.fits; i++) { await key(p, 'q'); await tick(p, 20); c = await p.ev(PIECE); }
    await T('touchStart', [c.at]); await tick(p, 1); for (let k = 1; k <= 12; k++) { await T('touchMove', [[c.at[0] + (c.to[0] - c.at[0]) * k / 12, c.at[1] + (c.to[1] - c.at[1]) * k / 12]]); await tick(p, 2); }
    await p.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); await tick(p, 40);
    ok('перенос прерван, а лист уже в дырке — засчитан', c.fits && await done());
  }
  ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}]),
['телефон, коуч, английский, «Поделиться»', async (open, ok) => {
let p;
// телефон: всё влезает, жест пальцем складывает
p = await open(U + '#play=dog', 390, 844); await p.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await tick(p, 10);
ok('телефон: без горизонтальной прокрутки', (await p.ev('document.documentElement.scrollWidth')) <= 390);
// разбор критика, п. 5: точка приземления на 72 px выше пальца, лупа с «примагничено»; тап по углу, тап по цели, «Сложить»
{
  const T = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  const S = await steps(p, 'dog');
  let A = await at(p, S[0].from), B = await at(p, S[0].to);
  await T('touchStart', [A]); await tick(p, 2);
  for (let i = 1; i <= 12; i++) { await T('touchMove', [[A[0] + (B[0] - A[0]) * i / 12, A[1] + (B[1] + 72 - A[1]) * i / 12]]); await tick(p, 2); }
  const loupe = await p.ev("!document.querySelector('#loupe').hidden && !document.querySelector('#loupe span').hidden");
  await shot(p, 'phone-loupe', 390, 844);
  await T('touchEnd', []); await tick(p, 60);
  ok('телефон: палец на 72 px ниже цели — сгиб лёг в цель, лупа показала «примагничено»', loupe && (await p.ev("ori.posOn('dog')")) === 1 && !(await p.ev("!document.querySelector('#loupe').hidden")));
  A = await at(p, S[1].from); B = await at(p, S[1].to);
  await T('touchStart', [A]); await tick(p, 2); await T('touchEnd', []); await tick(p, 10);
  await T('touchStart', [B]); await tick(p, 2); await T('touchEnd', []); await tick(p, 10);
  const btn = await p.ev("!document.querySelector('#foldBtn').hidden"), fb = await p.ev("(() => { const r = document.querySelector('#foldBtn').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
  await shot(p, 'phone-taptap', 390, 844);
  await T('touchStart', [fb]); await tick(p, 2); await T('touchEnd', []); await tick(p, 60);
  ok('телефон: тап по углу, тап по цели, «Сложить» — сгиб без протяжки', btn && (await p.ev("ori.posOn('dog')")) === 2 && (await p.ev('ori.desk.n')) === 2);
}
await shot(p, 'phone', 390, 844);
// 23.12, эмуляторы: плашка вставала по камере на влёте — на айфоне поверх названия, на Android за экран
{
  await p.ev("ori.go('play', 0, true)"); await takeSheet(p); await tick(p, 120);
  const D = await p.ev(`(() => { const q = ori.desk.hole.flat(), m = k => (Math.min(...q.map(p => p[k])) + Math.max(...q.map(p => p[k]))) / 2; return [ori.toScreen([0, 0]), ori.toScreen([m(0), m(1)], true), ori.toScreen([m(0), Math.min(...q.map(p => p[1]))], true)]; })()`);
  await drag(p, D[0], [D[0][0] + (D[1][0] - D[0][0]) * 0.7, D[0][1] + (D[1][1] - D[0][1]) * 0.7], 30);
  const f = await p.ev("(() => { const a = document.querySelector('#fill'), b = a.getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return { on: !a.hidden, y: b.top, in: b.left >= s.left && b.right <= s.right && b.bottom <= s.bottom }; })()");
  ok('телефон: «Заполнено N %» под дыркой и целиком на столе', f.on && f.in && f.y > D[2][1] - 40, JSON.stringify({ ...f, hole: D[2][1] }));
}
{   // 23.12: короткий шаг подводил камеру за её ближнюю плоскость, и стол пропадал (голова птицы, журавлика, лебедя)
  await p.ev('ori.table.zoom({ x: 0, y: 0, k: 99 })'); await tick(p, 90); const z = await p.ev('ori.table.camera.position.z');
  ok('подсказка не приближает камеру дальше, чем она рисует', z > 0.6 && z < 1, z); await p.ev('ori.table.zoom(null)');
}
{   // мельче 16 px айфон приближает страницу под поле и так и оставляет
  const f = await p.ev("[...document.querySelectorAll('input:not([type]), textarea')].map(e => [e.id, parseFloat(getComputedStyle(e).fontSize)]).filter(e => e[1] < 16)");
  ok('поля для текста не мельче 16 px', !f.length, JSON.stringify(f));
}
{   // телефон с вырезом, лёжа: верхний ряд не под вырезом и кнопки не друг на друге
  await p.send('Emulation.setDeviceMetricsOverride', { width: 956, height: 400, deviceScaleFactor: 1, mobile: true }); await p.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 62, right: 62 } });
  const bad = [];
  for (const [m, box] of [['menu', '#menu'], ['levels', '#levelsScr'], ['shelf', '#shelf']]) { await p.ev(`ori.go('${m}')`); await tick(p, 20);
    bad.push(...await p.ev(`(() => { const E = [...document.querySelectorAll('${box} .btn, #corner .btn, #shelfNote')].filter(e => !e.closest('[inert]') && e.checkVisibility() && e.getBoundingClientRect().top < 60).map(e => [e.dataset.act || e.dataset.go || e.id, e.getBoundingClientRect()]);
      return E.flatMap(([n, a], i) => [a.left < 62 || a.right > innerWidth - 62 ? '${m}: ' + n + ' под вырезом' : '', ...E.slice(i + 1).map(([k, b]) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom ? '${m}: ' + n + ' на ' + k : '')]).filter(Boolean); })()`)); }
  ok('телефон лёжа: верхний ряд не под вырезом и не друг на друге', !bad.length, bad.join('; '));
  await p.send('Emulation.setSafeAreaInsetsOverride', { insets: {} }); await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await tick(p, 10);
}
{   // у пальца клавиш нет: ни одна подсказка уровня их не называет
  const coarse = await p.ev("matchMedia('(pointer: coarse)').matches"), bad = [];
  for (let i = 0; i < LEVELS.length; i++) { await p.ev(`ori.go('play', ${i})`); await tick(p, 2); const s = await p.ev("document.querySelector('#tip').textContent"); if (/(^|[ (])[A-Z]([ ),]|$)/.test(s)) bad.push(`${LEVELS[i]}: ${s}`); }
  ok('телефон: в подсказках уровней нет клавиш', coarse && !bad.length, coarse ? bad.join('; ') : 'не coarse');
}
await p.ev("ori.go('free')"); await tick(p, 10); await shot(p, 'phone-free', 390, 844);
{   // «Свободно» на телефоне: тап по углу, тап мимо магнитов, «Сложить» — угол лёг в точку второго тапа
  const T = (type, pts) => p.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  const [c0, to] = await offMagnet(p);
  for (const q of [await at(p, c0), await at(p, to)]) { await T('touchStart', [q]); await tick(p, 2); await T('touchEnd', []); await tick(p, 10); }
  const fb = await p.ev("(() => { const b = document.querySelector('#foldBtn'), r = b.getBoundingClientRect(); return !b.hidden && [r.x + r.width / 2, r.y + r.height / 2]; })()");
  if (fb) { await T('touchStart', [fb]); await tick(p, 2); await T('touchEnd', []); await tick(p, 60); }
  const n = await p.ev('ori.desk.hist.length'), g = await gap(p, to);
  ok('телефон, «Свободно»: тап по углу, тап мимо магнитов, «Сложить» — угол в точке тапа', !!fb && n === 1 && g < 0.03, `кнопка ${!!fb}, сгибов ${n}, угол в ${g.toFixed(3)}`);
}
ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();

// коуч без текста (разбор критика, п. 12): чистые звёзды, уровни 1–6 — только по коучу: мигающая кнопка, кольца
// «бери» и «клади», стрелка переноса; «Подсказку» не нажимаем, плашку не читаем
{
  p = await open(U, 1280, 800); await p.ev("localStorage.removeItem('origami.stars')"); await p.close();
  const log = [];
  for (const id of LEVELS.slice(0, 6)) {
    p = await open(U + '#play=' + id, 1280, 800); await tick(p, 20);
    const acts = [];
    for (let i = 0; i < 10; i++) {
      const co = await p.ev('ori.coach()');
      if (!co) break;
      if (co.btn) { acts.push(co.btn); await click(p, `[data-act=${co.btn}]`); await tick(p, 50); }
      else if (co.move) { acts.push('move'); await drag(p, await at(p, co.s.from), await at(p, co.s.to), 120, 24); await tick(p, 30); }   // ровно от кружка до конца стрелки
      else { acts.push('fold'); await drag(p, await at(p, co.s.from), await at(p, co.s.to), 100); await tick(p, 20); }
    }
    await tick(p, 60);
    const won = await shown(p, '#win'), tip = await p.ev("document.querySelector('#tip').textContent"), hint = await p.ev('ori.desk.hint');
    log.push(`${id}: ${acts.join(' > ')}${won ? '' : ' НЕ ВЛЕЗЛО'}`);
    if (!won || hint || p.logs.length) ok(`коуч, ${id}`, false, p.logs[0] ?? acts.join(' > '));
    await p.close();
  }
  ok('коуч: уровни 1–6 пройдены по мигающим кнопкам, кольцам и стрелке, без «Подсказки»', !log.some(l => l.includes('НЕ ВЛЕЗЛО')), log.join(' · '));
}

// английский (разбор критика, п. 9): ?lang=en — ни одной русской буквы в меню, уровне с подсказкой, победе и на полке
{
  const E = U.replace('lang=ru', 'lang=en'), cyr = async p => ((await p.ev('document.body.innerText')).match(/[^\n]*[А-Яа-яЁё][^\n]*/g) ?? []);
  const seen = [];
  p = await open(E + '#menu', 1280, 800); await tick(p, 10); seen.push(...await cyr(p)); await p.close();
  p = await open(E + '#levels', 1280, 800); await tick(p, 10); seen.push(...await cyr(p)); await p.close();
  p = await open(E + '#play=crane', 1280, 800); await tick(p, 10); await key(p, 'h'); await key(p, 'h'); await tick(p, 10); seen.push(...await cyr(p));
  const say = await p.ev("document.querySelector('#stepText').textContent"); await p.close();
  p = await open(E + '#play=turn', 1280, 800); await tick(p, 10); await toHole(p); await tick(p, 60); const won = await shown(p, '#win'); seen.push(...await cyr(p)); await p.close();
  p = await open(E + '#shelf', 1280, 800); await tick(p, 10); seen.push(...await cyr(p));
  ok('английский: ни одной русской строки в меню, уровне, победе, на полке', !seen.length && won && say === 'Top corner to the bottom one', seen[0] ?? say);
  ok('ошибок в консоли нет', !p.logs.length, p.logs[0]); await p.close();
}

// «Поделиться» (freestyle Андрея): сложил журавлика в «Свободно» — PDF собран и несёт уровень, код открывается последним уровнем,
// тот складывается тем же рецептом и проходится; не уровень — отказ
{
  p = await open(U + '#free', 1280, 800); await tick(p, 10);
  await foldAll(p, 'crane');   // журавлик: расплющивания и лепестки едут ссылками на рецепт (share.pack)
  const code = await p.ev('ori.share.code()'), pdf = Buffer.from(await p.ev('ori.share.pdf()'), 'base64').toString('latin1');
  await p.ev(`ori.share.add(${JSON.stringify(code)})`); await tick(p, 30);
  const id = await p.ev('ori.desk.id'), num = await p.ev("document.querySelector('#lvNum').textContent"), n = LEVELS.length + 1;
  await foldAll(p, id); const placed = await toHole(p); await tick(p, 200);
  ok('«Поделиться»: PDF с уровнем внутри, код открыт последним уровнем и проходится', pdf.startsWith('%PDF-1.4') && pdf.includes(code.slice(14)) && id === 'my1' && num === `Уровень ${n} из ${n}` && placed && await shown(p, '#win'), `${id}, ${num}, PDF ${pdf.length} байт`);
  await p.ev("ori.share.add('мусор')"); await tick(p, 3);
  ok('«Поделиться»: не уровень — отказ, ошибок в консоли нет', (await p.ev("document.querySelector('#toast').textContent")) === 'Это не уровень Slorigami' && !p.logs.length, p.logs[0]);
  await p.ev("localStorage.removeItem('origami.custom')"); await p.close();
}
}],
];
const only = process.argv[2], bad = await parallel(PARTS.filter(([name]) => !only || name.includes(only)));   // node qa/ui.mjs [часть названия]
console.log(bad ? `\n✗ не прошло: ${bad}` : '\n✓ всё прошло');
process.exit(bad ? 1 : 0);
