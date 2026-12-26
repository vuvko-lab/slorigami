// Воркер: где на листе сработает «Внутрь» или «Раскрыть». Одна точка считается до секунды — в кадре игра бы замерла.
// Ответ — по точке, как только нашлась, в конце { end: true }. Новый запрос бросает прошлый.
import { keyPoints, canOp, openPoints } from './paper.js';
let last = 0;
onmessage = async ({ data: { id, st, op } }) => {
  last = id;
  for (const p of op === 'open' ? openPoints(st) : keyPoints(st)) {
    await new Promise(r => setTimeout(r));
    if (last !== id) return;
    if (op === 'open' ? p : canOp(st, op, p)) postMessage({ id, p });
  }
  postMessage({ id, end: true });
};
