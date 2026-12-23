// Смена экрана в гладком виде: вошёл глубже — новый экран разворачивается слева направо полосами одной ширины, вышел —
// складывается обратно справа налево. Перегиб только в одну сторону. Слева от сгиба всегда тот экран, что глубже, справа —
// тот, что ближе к титулу. Один из них живой, второй — снимок уходящего экрана (копия разметки, холсты перерисованы).
import { smooth } from './look.js';

const STRIP = 160, DEPTH = 1700;          // ширина полосы, перспектива (px)
const time = n => 240 + n * 60;           // мс на весь ход: телефон (4 полосы) — 0,5 с, широкий экран (9) — 0,8 с
const LEVEL = { menu: 0, levels: 1, net: 1, shelf: 1, free: 1, play: 2 };
const PARTS = { menu: ['#app', '#menu'], levels: ['#levelsScr'], net: ['#netScr'], shelf: ['#shelf'], free: ['#app'], play: ['#app'] };
const $ = s => document.querySelector(s);
let stop = null, after = [];

// Снимок экрана. Вид #app зависит от классов body, а они сейчас сменятся — раскладка записывается в саму копию
function shoot(mode) {
  const ghost = document.createElement('div');
  ghost.className = 'turn'; ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
  const scrolls = [];
  for (const s of [...PARTS[mode], '#corner']) {
    const src = $(s), copy = src.cloneNode(true), from = [src, ...src.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
    from.forEach((e, i) => {
      const c = to[i];
      if (s === '#app' || s === '#corner') c.style.setProperty('display', getComputedStyle(e).display, 'important');
      if (e.tagName === 'CANVAS' && e.width && e.height && e.offsetWidth) c.getContext('2d')?.drawImage(e, 0, 0);
      if (e.scrollTop) scrolls.push([c, e.scrollTop]);
      if ('value' in e && e.tagName !== 'BUTTON') c.value = e.value;
    });
    if (s === '#app') { const css = getComputedStyle(src); for (const k of ['padding', 'maxWidth', 'gap', 'gridTemplateColumns', 'gridTemplateRows', 'gridTemplateAreas']) copy.style[k] = css[k]; }
    ghost.append(copy);
  }
  return { ghost, scrolls };
}

// Перед сменой экрана: снять старый. → функция «новый уже на месте, поехали» или null — сменить сразу
export function turn(from, to, fresh) {
  stop?.();
  if (from === to || !smooth || document.hidden || document.body.classList.contains('loading') || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  fresh();   // холст WebGL читается только в том же кадре, что нарисован
  const into = LEVEL[to] >= LEVEL[from], { ghost, scrolls } = shoot(from), flap = document.createElement('i');
  flap.className = 'turnflap'; document.body.append(ghost, flap);
  for (const [c, y] of scrolls) c.scrollTop = y;
  const W = innerWidth, n = Math.ceil(W / STRIP), T = time(n);   // последний, n-й переворот уносит пачку за край экрана
  let raf = 0, t0 = null;
  stop = () => { cancelAnimationFrame(raf); ghost.remove(); flap.remove(); stop = null; const l = after; after = []; l.forEach(f => f()); };
  const draw = k => {   // k — 0…1, насколько развёрнут глубокий экран
    const q = Math.min(k * (n + 0.5), n + 0.4999), i = Math.floor(q + 0.5), u = i ? q + 0.5 - i : 0.5 + q, x = i * STRIP;   // первая полоса поднимается от края: начинает с ребра (90°)
    const a = 180 * (1 - u * u * (3 - 2 * u)), sin = Math.sin(a * Math.PI / 180);
    ghost.style.clipPath = into ? `inset(0 0 0 ${x}px)` : `inset(0 ${Math.max(0, W - x)}px 0 0)`;
    flap.style.left = x + 'px'; flap.style.width = STRIP + 'px';
    flap.style.transform = `perspective(${DEPTH}px) rotateY(${-a}deg)`;
    flap.style.filter = `brightness(${1 + (a > 90 ? 0.3 : -0.3) * sin})`;   // поднимается — светлее, ложится — темнее, как у карточек
  };
  const frame = now => {
    t0 ??= now;
    const t = Math.min(1, (now - t0) / T), e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2, s = 0.5 * t + 0.5 * e;   // мягкий разгон, но полосы идут почти ровно
    if (t >= 1) return stop?.();
    draw(into ? s : 1 - s); raf = requestAnimationFrame(frame);
  };
  draw(into ? 0 : 1);
  return () => { raf = requestAnimationFrame(frame); };
}
// Сделать, когда экран развернётся (или сразу, если он уже на месте)
export const turned = f => (stop ? after.push(f) : f());
