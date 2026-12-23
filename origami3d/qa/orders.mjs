// Независимые шаги — в любом порядке (уши и нос у пса): каждый уровень, у которого есть порядок не по рецепту, складывается
// в этом порядке без подсказки: игра должна предложить каждый шаг, простой сгиб делается рукой. node qa/orders.mjs [id,id…]
// Нужны сервер игры на :8765 и Chrome без окна на :9333 (как для qa/ui.mjs).
import { parallel } from './cdp.mjs';
import { MODELS, LEVELS } from '../models.js';
import { sheet, step, recipeGraph } from '../paper.js';
const U = `http://127.0.0.1:${process.env.PORT ?? 8765}/index.html?lang=ru`;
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
// другой порядок: из каждого узла — самый поздний шаг, который уже можно сделать
function otherOrder(M) {
  const path = M.steps.reduce((a, s) => [...a, step(a.at(-1), s)], [(M.pre ?? []).reduce(step, sheet(M.paper))]), G = recipeGraph(M.steps, path), order = [];
  for (let m = 0; order.length < M.steps.length;) {
    const k = M.steps.map((_, k) => k).reverse().find(k => Math.floor(m / 2 ** k) % 2 === 0 && G.has(m + 2 ** k));
    if (k === undefined) return null;
    order.push(k); m += 2 ** k;
  }
  return order;
}
const ids = process.argv[2]?.split(',') ?? LEVELS;
const todo = ids.map(id => [id, otherOrder(MODELS[id])]).filter(([, o]) => o?.some((k, i) => k !== i)).sort(([, a], [, b]) => b.length - a.length);
const run = list => async (open, ok) => { for (const [id, order] of list) {
  const M = MODELS[id];
  const p = await open(U, 1280, 800); await tick(p, 5);
  await p.ev(`ori.go('play', ${LEVELS.indexOf(id)})`); await tick(p, 40);
  const log = [];
  for (const k of order) {
    const s = M.steps[k];
    if (s.open) break;
    if (s.flip) { await key(p, 'f'); await tick(p, 60); log.push(`${k + 1}→${await p.ev(`ori.posOn('${id}')`)}`); continue; }
    // игра должна сама предложить этот шаг: тот же сгиб среди следующих шагов (ori.nexts)
    const j = await p.ev(`ori.nexts().findIndex(v => [[v.from, ${JSON.stringify(s.from)}], [v.to, ${JSON.stringify(s.to)}]].every(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02) && !!v.mountain === ${!!s.mountain} && !!v.place === ${!!s.place})`);
    if (j < 0) { log.push(`${k + 1}: не предложен`); break; }
    // простой сгиб — рукой от начала шага к концу; гору, выворот и составной жест по стрелке отдаёт doStep, как и рука
    if (s.mountain || s.place || s.parts) { await p.ev(`ori.doStep(ori.nexts()[${j}])`); await tick(p, 100); }
    else await drag(p, await at(p, s.from), await at(p, s.to), 100);
    log.push(`${k + 1}→${await p.ev(`ori.posOn('${id}')`)}`);
  }
  const n = M.steps.filter(s => !s.open).length, pos = await p.ev(`ori.posOn('${id}')`);
  ok(`${id}: порядок ${order.map(k => k + 1).join(' ')}`, pos === n, `сделано ${pos} из ${n} (${log.join(', ')})`);
  await p.close();
} };
const N = 4, bad = await parallel(Array.from({ length: N }, (_, i) => [`порядки ${i + 1}`, run(todo.filter((_, k) => k % N === i))]));
console.log(bad ? `не сложилось: ${bad}` : 'все порядки складываются');
process.exit(bad ? 1 : 0);
