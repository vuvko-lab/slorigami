// «Настройки» на титуле и в уровне: вид, шрифт, язык, звук, управление и «Об игре» — в одной карточке, как в «Fold to fit».
// Всё меняется на ходу. relook, relang — перерисовать стол и надписи (main.js). → { open, refresh }
import { replay, smooth, setLook, OPENS, opening, setOpening, FONTS, font, familyOf, loadFont, setFont } from './look.js';
import { t, lang, setLang } from './i18n.js';
import { sfx } from './audio.js';

export function makeSettings(box, { sound, relook, relang }) {
  const $ = s => box.querySelector(s);
  let back = null;
  const options = (sel, name, list, now) => $(sel).replaceChildren(...list.map(([value, text, family]) => {
    const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name, value, checked: value === now }), b = document.createElement('b');
    l.className = 'opt'; b.textContent = text; if (family) b.style.fontFamily = family;
    l.append(i, b); return l;
  }));
  // страницы карточки: сами настройки, управление, об игре
  const TITLES = { setMain: 'Настройки', keys: 'Управление', about: 'Об игре' };
  let page = 'setMain';
  // показалась другая страница — карточка всегда разворачивается заново; focus — кнопка, на которую встать
  const show = (p, focus) => {
    const turned = p !== page; page = p;
    for (const id in TITLES) $('#' + id).hidden = id !== p;
    $('#setTitle').textContent = t(TITLES[p]);
    if (!turned) return;
    if (p === 'setMain') $(focus)?.scrollIntoView({ block: 'nearest' }); else $('#' + p).scrollTop = 0;   // до разворота: последняя полоса — копия карточки
    replay(box); $(focus)?.focus({ preventScroll: true });
  };
  const home = () => show('setMain', `[data-set=${page}]`);
  function refresh() {   // подписи и отметки; фокус остаётся на том же выборе
    const f = document.activeElement, keep = box.contains(f) && f.name ? `input[name="${f.name}"][value="${f.value}"]` : null;
    options('#lookOpts', 'look', [['smooth', t('Гладкий')], ['pixel', t('Пиксели')]], smooth ? 'smooth' : 'pixel');
    options('#openOpts', 'open', OPENS.map(([id, name]) => [id, t(name)]), opening());
    $('#openSet').hidden = !smooth || matchMedia('(prefers-reduced-motion: reduce)').matches;
    options('#langOpts', 'lang', [['en', 'English'], ['ru', 'Русский']], lang);
    options('#fontOpts', 'font', FONTS.map(f => [f.id, f.name, familyOf(f)]), font());
    $('#fontSet').hidden = !smooth;   // у пиксельного вида шрифт свой
    if (smooth && !box.hidden) FONTS.forEach(loadFont);
    $('#soundChk').checked = sfx.on; show(page);
    if (keep) $(keep)?.focus({ preventScroll: true });
  }
  const close = () => { box.hidden = true; back?.focus({ preventScroll: true }); };
  box.addEventListener('change', ({ target: el }) => {
    if (el.name === 'look') { setLook(el.value); relook(); refresh(); }
    if (el.name === 'open') setOpening(el.value);   // карточка настроек тут же разворачивается по-новому
    if (el.name === 'font') { setFont(el.value); relook(); }
    if (el.name === 'lang') { setLang(el.value); relang(); }
    if (el.id === 'soundChk') { sound(); el.checked = sfx.on; }
  });
  box.addEventListener('click', ({ target: el }) => {
    const a = el.closest('[data-set]')?.dataset.set;
    if (a === 'about' || a === 'keys') show(a, `#${a} [data-set=back]`);
    else if (a === 'back') home();
    else if (a === 'close' || el === box) close();
  });
  addEventListener('keydown', ev => {   // пока открыто — клавиши игры молчат
    if (box.hidden) return;
    ev.stopImmediatePropagation();
    if (ev.key === 'Escape') { if (page === 'setMain') close(); else home(); }
  }, true);
  return { refresh, open() { back = document.activeElement; page = 'setMain'; box.hidden = false; refresh(); $('#setMain').scrollTop = 0; $('.xclose').focus({ preventScroll: true }); } };
}
