// Вид игры: smooth — гладкий, как у «Fold to fit» (фон в полном разрешении, кнопки с загнутыми уголками, шрифт на выбор),
// pixel — прежний пиксельный, со своим Tiny5. data-look ставит строчка в <head> index.html: до первой отрисовки.
const root = globalThis.document?.documentElement;
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
export let smooth = root?.dataset.look === 'smooth';   // живое: меняется без перезагрузки, стол и полку перекрашивает main.js (relook)
export function setLook(v) { smooth = v !== 'pixel'; root.dataset.look = smooth ? 'smooth' : 'pixel'; write('origami.look', root.dataset.look); if (smooth) loadFont(cur); }

// Как разворачиваются карточки в гладком виде: сама анимация — в index.html по data-open
export const OPENS = [['corner', 'С уголка'], ['doors', 'Створки'], ['map', 'Как карта'], ['drop', 'Сверху вниз']];
export const opening = () => root.dataset.open;
export function setOpening(v) { root.dataset.open = OPENS.some(([id]) => id === v) ? v : 'corner'; write('origami.open', root.dataset.open); }
if (root) setOpening(read('origami.open'));

// Шрифты гладкого вида — те же пять, что в «Fold to fit». Кириллица есть у Nunito и Pixelify Sans; у остальных русские слова берут Nunito
export const FONTS = [
  { id: 'atkinson', name: 'Atkinson Hyperlegible' },   // этот и Nunito уже подключены в index.html
  { id: 'fredoka', name: 'Fredoka', q: 'Fredoka:wght@400;700' },
  { id: 'chakra', name: 'Chakra Petch', q: 'Chakra+Petch:wght@400;700' },
  { id: 'nunito', name: 'Nunito' },
  { id: 'pixel', name: 'Pixelify Sans', q: 'Pixelify+Sans:wght@400;700' },
];
let cur = FONTS.find(f => f.id === read('origami.font')) ?? FONTS[0];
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
  cur = FONTS.find(f => f.id === id) ?? FONTS[0]; write('origami.font', cur.id);
  if (smooth) loadFont(cur);
  root.style.setProperty('--title', familyOf(cur));
}
if (root) setFont(cur.id);
