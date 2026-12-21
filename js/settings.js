// Player settings: typeface, text size and sound. Applied as CSS variables (--font, --ts), kept in localStorage.
import { isMuted, setMuted } from './audio.js';

export const FONTS = [
  { id: 'atkinson', name: 'Atkinson Hyperlegible', note: 'Made for low vision (default)', family: "'Atkinson Hyperlegible'", q: 'Atkinson+Hyperlegible:wght@400;700' },
  { id: 'fredoka', name: 'Fredoka', note: 'Rounded and friendly', family: "'Fredoka'", q: 'Fredoka:wght@500;600;700' },
  { id: 'chakra', name: 'Chakra Petch', note: 'Cut corners, like the paper', family: "'Chakra Petch'", q: 'Chakra+Petch:wght@500;600;700' },
  { id: 'nunito', name: 'Nunito', note: 'Soft and easy to read', family: "'Nunito'", q: 'Nunito:wght@500;600;700' },
  { id: 'pixel', name: 'Pixelify Sans', note: 'Pixel art', family: "'Pixelify Sans'", q: 'Pixelify+Sans:wght@500;600;700' }
];
export const SIZES = [{ v: 0.9, name: 'Small' }, { v: 1, name: 'Normal' }, { v: 1.15, name: 'Large' }, { v: 1.3, name: 'Largest' }];

const loaded = new Set(['atkinson']);
function load(f) {
  if (loaded.has(f.id)) return; loaded.add(f.id);
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${f.q}&display=swap`;
  document.head.appendChild(l);
}

let cur = { font: 'atkinson', size: 1 };
try { Object.assign(cur, JSON.parse(localStorage.getItem('fold-settings') || '{}')); } catch (e) { /* storage may be blocked */ }

export const current = () => ({ ...cur });
export function apply(next, onChange) {
  cur = { ...cur, ...next };
  const f = FONTS.find(x => x.id === cur.font) || FONTS[0];
  if (!SIZES.some(s => s.v === cur.size)) cur.size = 1;
  load(f);
  const root = document.documentElement.style;
  root.setProperty('--font', `${f.family}, system-ui, sans-serif`);
  root.setProperty('--ts', String(cur.size));
  try { localStorage.setItem('fold-settings', JSON.stringify(cur)); } catch (e) { /* ignore */ }
  // Layout depends on text size once the web font arrives too.
  document.fonts?.ready.then(() => onChange?.());
  onChange?.();
}

// Fill the settings dialog and wire it up.
export function initSettings(dialog, { onChange, onSound }) {
  const $ = s => dialog.querySelector(s);
  $('#fontOpts').innerHTML = FONTS.map(f => `<label class="opt f2"><input type="radio" name="font" value="${f.id}"><b style="font-family:${f.family},system-ui,sans-serif">Fold to fit</b><span>${f.name} · ${f.note}</span></label>`).join('');
  $('#sizeOpts').innerHTML = SIZES.map(s => `<label class="opt f2 sz"><input type="radio" name="size" value="${s.v}"><b style="font-size:${Math.round(16 * s.v)}px">Aa</b><span>${s.name}</span></label>`).join('');
  const sync = () => {
    dialog.querySelectorAll('input[name=font]').forEach(i => { i.checked = i.value === cur.font; });
    dialog.querySelectorAll('input[name=size]').forEach(i => { i.checked = +i.value === cur.size; });
    $('#soundChk').checked = !isMuted();
  };
  dialog.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'font') apply({ font: t.value }, onChange);
    else if (t.name === 'size') apply({ size: +t.value }, onChange);
    else if (t.id === 'soundChk') { setMuted(!t.checked); onSound?.(); }
  });
  apply({}, onChange);
  return {
    open() { FONTS.forEach(load); sync(); dialog.hidden = false; dialog.querySelector('input:checked')?.focus(); },
    close() { dialog.hidden = true; }
  };
}
