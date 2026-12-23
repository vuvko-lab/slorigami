// Вид игры: smooth — гладкий, как у «Fold to fit» (фон в полном разрешении, кнопки с загнутыми уголками, шрифт на выбор),
// pixel — прежний пиксельный, со своим Tiny5. data-look ставит строчка в <head> index.html: до первой отрисовки.
const root = globalThis.document?.documentElement;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
export let smooth = root?.dataset.look === 'smooth';   // живое: меняется без перезагрузки, стол и полку перекрашивает main.js (relook)
export function setLook(v) { smooth = v !== 'pixel'; root.dataset.look = smooth ? 'smooth' : 'pixel'; write('origami.look', root.dataset.look); if (smooth) loadFont(cur); }

// Как разворачиваются карточки в гладком виде — как карта: пачка раскрывается вбок двумя створками, потом вниз полосами одной высоты STRIP. Пока пачка не дошла до полосы,
// видна изнанка; содержимое открывает следующий переворот, а последняя полоса переворачивается вместе со своей копией.
const STRIP = 140, SIDE = 210, DOWN = 170, DEPTH = 1100;   // высота полосы, мс на створку и на полосу, перспектива
const running = new Map();
function unfold(pop) {
  running.get(pop)?.();
  const card = pop.querySelector('.card2');
  if (!card || pop.hidden || !smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = card.getBoundingClientRect(), o = pop.getBoundingClientRect(), W = r.width, H = r.height;
  if (!W || !H) return;
  const S = Math.min(STRIP, H / 2), rows = Math.max(2, Math.ceil((H - 24) / S)), last = rows - 2;   // огрызок ниже 24 — к последней полосе
  const div = css => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;pointer-events:none;' + css; return d; };
  const layer = div(`left:${r.left - o.left + pop.scrollLeft}px;top:${r.top - o.top + pop.scrollTop}px;width:${W}px;height:${H}px;z-index:4`);
  const base = div(`left:0;top:0;width:${W / 2 + 0.5}px;height:${S}px;background:var(--grape)`), flap = div('overflow:hidden;will-change:transform');
  layer.inert = true; layer.setAttribute('aria-hidden', 'true');
  const copy = card.cloneNode(true), from = card.querySelectorAll('*'), to = copy.querySelectorAll('*');
  copy.removeAttribute('role'); copy.querySelectorAll('[name]').forEach(e => e.removeAttribute('name'));   // иначе копия сняла бы отметки у настоящих переключателей
  copy.style.cssText = `position:absolute;left:0;top:${-(rows - 1) * S}px;width:${W}px;height:${H}px;max-height:none;margin:0;animation:none;visibility:hidden`;
  flap.append(copy); layer.append(base, flap);
  const fits = pop.scrollHeight <= pop.clientHeight, scrolls = getComputedStyle(pop).overflowY === 'auto';
  if (scrolls) { pop.style.overflowX = 'hidden'; if (fits) pop.style.overflowY = 'hidden'; }   // поднятая полоса ближе к глазу и шире карточки
  pop.append(layer);
  from.forEach((e, i) => { if (e.tagName === 'CANVAS' && e.width && e.height) to[i].getContext('2d')?.drawImage(e, 0, 0); if (e.scrollTop) to[i].scrollTop = e.scrollTop; });
  let raf = 0, t0 = null;
  const stop = () => { cancelAnimationFrame(raf); layer.remove(); card.style.clipPath = ''; if (scrolls) pop.style.overflowX = pop.style.overflowY = ''; running.delete(pop); };
  const place = (x, y, w, h, origin, turn, a, front) => {
    const s = flap.style, sin = Math.sin(a * Math.PI / 180);
    s.left = x + 'px'; s.top = y + 'px'; s.width = w + 'px'; s.height = h + 'px'; s.transformOrigin = origin;
    s.transform = `perspective(${DEPTH}px) ${turn}(${turn === 'rotateY' ? -a : a}deg)`;
    s.filter = `brightness(${1 + (a > 90 ? 0.35 : -0.35) * sin})`;   // свет сверху: поднимается — светлее, ложится — темнее
    s.background = front ? 'none' : 'var(--grape)'; copy.style.visibility = front ? 'visible' : 'hidden';
  };
  const draw = ms => {
    const ease = t => t * t * (3 - 2 * t);
    if (ms < 2 * SIDE) {
      const k = ms < SIDE ? 0 : 1, a = (k ? 180 : 90) * (1 - ease((ms - k * SIDE) / SIDE));
      card.style.clipPath = 'inset(0 100% 0 0)'; base.style.visibility = k ? 'visible' : 'hidden';
      return place(k * W / 2, 0, W / 2, S, '0 50%', 'rotateY', a, false);
    }
    const q = (ms - 2 * SIDE) / DOWN, k = Math.min(last, Math.floor(q)), a = 180 * (1 - ease(Math.min(1, q - k))), y = (k + 1) * S;
    base.style.visibility = 'hidden';
    card.style.clipPath = `polygon(var(--c) 0, 100% 0, 100% ${y}px, 0 ${y}px, 0 var(--c))`;
    place(0, y, W, k === last ? H - y : S, '50% 0', 'rotateX', a, k === last && a < 90);
  };
  const frame = now => {
    t0 ??= now; const ms = Math.max(0, now - t0);
    if (ms >= 2 * SIDE + (last + 1) * DOWN) return stop();
    draw(ms); raf = requestAnimationFrame(frame);
  };
  running.set(pop, stop); draw(0); raf = requestAnimationFrame(frame);
}
// наблюдатель срабатывает до отрисовки: целая карточка не мелькает
if (root) for (const p of document.querySelectorAll('.pop')) new MutationObserver(() => unfold(p)).observe(p, { attributes: true, attributeFilter: ['hidden'] });
// Открытая карточка сменила страницу: разворачивается заново, затемнение вокруг не мигает
export function replay(pop) {
  running.get(pop)?.();
  const card = pop.querySelector('.card2');
  card.style.display = 'none'; void card.offsetWidth; card.style.display = '';   // CSS-анимации начинаются сначала
  unfold(pop);
}
// Плашка с подсказкой не влезла в строку: нижняя часть откидывается вниз, как отгиб бумаги, и так же складывается обратно.
// panel уже стоит на месте с полным текстом; from — высота, которая была видна. → складка обратно (done — когда сложилась)
const FLAP = 260;
export function hang(panel, from, back = false, done = () => {}) {
  const H = panel.offsetHeight, W = panel.offsetWidth, rest = H - from;
  if (rest < 4 || matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const flap = document.createElement('div'), copy = panel.cloneNode(true); copy.removeAttribute('id'); copy.className = 'hangcopy';
  const css = getComputedStyle(panel);
  flap.style.cssText = `position:fixed;left:${css.left};top:${parseFloat(css.top) + from}px;width:${W}px;height:${rest}px;overflow:hidden;z-index:7;transform-origin:50% 0;pointer-events:none`;
  copy.id = 'hang'; copy.style.cssText = `position:absolute;left:0;top:${-from}px;width:${W}px;height:${H}px`; flap.append(copy); flap.inert = true;
  document.body.append(flap);
  const shut = `polygon(var(--c) 0, 100% 0, 100% ${from}px, 0 ${from}px, 0 var(--c))`; let t0 = null;
  const frame = now => {
    t0 ??= now; const q = Math.min(1, (now - t0) / FLAP), e = q * q * (3 - 2 * q), a = 180 * (back ? e : 1 - e), front = a < 90;
    if (q === 1 || !panel.isConnected) { flap.remove(); if (!back) panel.style.clipPath = ''; return done(); }
    panel.style.clipPath = shut; copy.style.visibility = front ? 'visible' : 'hidden'; flap.style.background = front ? 'none' : 'var(--peach)';
    flap.style.transform = `perspective(900px) rotateX(${a}deg)`; flap.style.filter = `brightness(${1 - 0.25 * Math.sin(a * Math.PI / 180)})`;
    requestAnimationFrame(frame);
  };
  frame(performance.now());
}
export const settle = pop => running.get(pop)?.();   // оборвать на полпути

// Шрифты гладкого вида — те же пять, что в «Fold to fit». Кириллица есть у Nunito и Pixelify Sans; у остальных русские слова берут Nunito
export const FONTS = [
  { id: 'fredoka', name: 'Fredoka' },   // первый — по умолчанию; он и Nunito уже подключены в index.html
  { id: 'atkinson', name: 'Atkinson Hyperlegible', q: 'Atkinson+Hyperlegible:wght@400;700' },
  { id: 'chakra', name: 'Chakra Petch', q: 'Chakra+Petch:wght@400;700' },
  { id: 'nunito', name: 'Nunito' },
  { id: 'pixel', name: 'Pixelify Sans', q: 'Pixelify+Sans:wght@400;700' },
];
let cur = FONTS.find(f => f.id === read('origami.face')) ?? FONTS[0];   // не origami.font: туда прошлые сборки сами записали Atkinson, выбора в нём не видно
export const font = () => cur.id;
export const familyOf = f => `'${f.name}', Nunito, sans-serif`;
// для холста: подписи на полке и PDF
export const TITLE = () => (smooth ? familyOf(cur) : 'Tiny5, Nunito, sans-serif');
export const WEIGHT = () => (smooth ? '700 ' : '');
const loaded = new Set();
export function loadFont(f) {
  if (!f.q || loaded.has(f.id)) return;
  loaded.add(f.id); document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${f.q}&display=swap` }));
}
export function setFont(id) {
  if (id !== cur.id) { cur = FONTS.find(f => f.id === id) ?? FONTS[0]; write('origami.face', cur.id); }   // только выбор, не запуск
  if (smooth) loadFont(cur);
  root.style.setProperty('--title', familyOf(cur));
}
if (root) setFont(cur.id);
