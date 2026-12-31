// Язык интерфейса (разбор критика, п. 9): ?lang=en|es|ja|ru → выбор в меню → язык браузера (другой — английский).
// Строки в коде — русские, они же ключи словаря; t() отдаёт перевод, {0}, {1} — подстановки.
import ES from './es.js';
import JA from './ja.js';
const pick = v => (['ru', 'en', 'es', 'ja'].includes(v) ? v : null);
const saved = (() => { try { return localStorage.getItem('origami.lang'); } catch { return null; } })();
export let lang = pick(new URLSearchParams(globalThis.location?.search).get('lang')) ?? pick(saved) ?? pick((globalThis.navigator?.language ?? '').slice(0, 2).toLowerCase()) ?? 'en';
export function setLang(v) {   // без перезагрузки; то, что рисует main.js, он обновляет сам (relang)
  lang = pick(v) ?? lang;
  try { localStorage.setItem('origami.lang', lang); } catch { /* закрыто — до перезагрузки */ }
  try { const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(null, '', u); } } catch { /* адрес менять нельзя */ }
  translate();
}
export const next = () => ({ en: 'es', es: 'ja', ja: 'ru', ru: 'en' })[lang];   // кнопка на титуле листает языки

export const t = (s, ...a) => String(DICT[lang]?.[s] || s).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const plural = (n, one, few, many) => (lang !== 'ru' ? t(n === 1 ? one : many)
  : n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many);

// Статика index.html: текст элементов и подсказки кнопок.
// Русский текст запоминается при первом вызове, поэтому язык меняется туда и обратно
let texts = null;
export function translate(root) {
  if (!texts) {
    texts = [];
    for (const el of root.querySelectorAll('*')) {
      for (const n of el.childNodes) { const ru = n.textContent, key = ru.trim(); if (n.nodeType === 3 && key) texts.push(() => { n.textContent = ru.replace(key, () => t(key)); }); }
      for (const a of ['title', 'aria-label']) if (el.hasAttribute(a)) { const ru = el.getAttribute(a); texts.push(() => el.setAttribute(a, t(ru))); }
    }
  }
  document.documentElement.lang = lang;
  for (const f of texts) f();
}

// Направления в шагах переворачиваются вместе с листом (models.sayTurned): left и right в английском — только
// «какой» (left corner), «куда» — только up и down, тогда слово однозначно.
const EN = {
  'двигать, приближать и крутить вид': 'move, zoom and turn the view', 'наклонить и повернуть вид': 'tilt and turn the view', 'Нажми стол дважды': 'Double-tap the desk', 'вернуть вид': 'bring the view back', 'Тяни колесом': 'Drag with the wheel button', 'двигать вид': 'move the view', 'ближе и дальше': 'zoom in and out', 'Вернуть вид': 'Bring the view back', 'Вернуть вид (0 или двойное нажатие по столу)': 'Bring the view back (0, or double-tap the desk)',
  'Все слои': 'All layers', 'Обе стороны': 'Both sides', 'Обе стороны (B)': 'Both sides (B)', 'Пробел — другой сгиб': 'Space: another fold', 'B — обе стороны': 'B: both sides', 'Вторая сторона так не сложится': 'The other side can’t fold like that', 'Лист несимметричен — сложена одна сторона': 'The paper isn’t symmetric, so only one side folded', 'Лист несимметричен: зеркалить не по чему': 'The paper isn’t symmetric, so there is nothing to mirror', 'Обе стороны: сгиб повторится за линией': 'Both sides: the fold repeats across the line', 'Обе стороны: выключено': 'Both sides: off', 'Левую ногу уже: край к середине': 'Narrow the left leg: edge to the middle', 'Правую ногу уже: край к середине': 'Narrow the right leg: edge to the middle', 'Сзади: левый край к середине': 'Behind: left edge to the middle', 'Сзади: правый край к середине': 'Behind: right edge to the middle', 'Длинная модель: 18 шагов. Одинаковые стороны можно складывать сразу (B)': 'A long model: 18 steps. Matching sides can fold together (B)', 'сложить без прилипания': 'fold without snapping', 'Пробел': 'Space', 'пока тянешь: другой сгиб из показанных': 'while dragging: another of the folds shown', 'обе стороны сразу: сгиб повторится за линией': 'both sides at once: the fold repeats across the line', 'Нажми картинку у сгиба': 'Tap a picture by the fold', 'сложить иначе: больше слоёв, внутрь, обе стороны': 'fold it another way: more layers, inside, both sides',
  'На этом клапане лежит другой: сначала раскрой или отогни верхний': 'Another flap lies on this one: open or fold back the top one first',
  'Управление': 'Controls', 'Пальцем': 'Touch', 'Тяни угол или край': 'Drag a corner or edge', 'сложить': 'fold it', 'Нажми угол, потом место': 'Tap a corner, then a spot', 'сложить без протяжки: проверь и нажми «Сложить»': 'fold without dragging: check it, then press Fold', 'Тяни середину листа': 'Drag the middle', 'подвинуть лист к дырке': 'move the sheet to the hole', 'Два пальца': 'Two fingers', 'Тяни готовую фигурку': 'Pull a finished model', 'расправить её руками': 'shape it by hand', 'Мышью': 'Mouse', 'Alt + тяни': 'Alt + drag', 'Тяни пустой стол': 'Drag the empty table', 'Колесо': 'Wheel', 'Клавиши: складывание': 'Keys: folding', 'отменить': 'undo', 'повернуть лист на 45° влево и вправо': 'turn the sheet 45° left or right', 'перевернуть лист': 'flip the sheet over', '«Двигать»: лист едет, а не складывается': 'Move: the sheet slides instead of folding', '«Внутрь»: угол уходит между слоями': 'Inside: a corner goes in between the layers', '«Раскрыть»: расплющить клапан или поднять лепесток': 'Open: squash a flap or lift a petal', 'подсказка; вторая ступень показывает стрелку и стоит звезду': 'hint; the second press shows the arrow and costs a star', 'выбрать лист перед уровнем': 'pick a sheet before a level', 'закрыть окно или выйти к уровням': 'close a window or go back to the levels', 'Клавиши: полка': 'Keys: shelf', 'Стрелки': 'Arrows', 'выбрать фигурку, а взятую — покрутить': 'choose a model, or turn the one in hand', 'взять': 'pick it up', 'поставить на место, ещё раз — в меню': 'put it back; again for the menu',
  'Медитативное складывание из бумаги': 'Meditative paper folding', 'Язык': 'Language', 'Настройки': 'Settings', 'Вид': 'Look', 'Гладкий': 'Smooth', 'Пиксели': 'Pixel', 'Шрифт': 'Font', 'Звук и музыка': 'Sound and music', 'Об игре': 'About', 'Об игре и авторах': 'About and credits', 'К настройкам': 'Back to settings', 'Закрыть настройки': 'Close settings',
  'Сложи лист бумаги, поверни, переверни и положи в дырку. Или складывай что хочешь и ставь на полку.': 'Fold a sheet of paper, turn it, flip it and put it in the hole. Or fold whatever you like and keep it on the shelf.',
  'Авторы': 'Made by', 'Код': 'Code', 'Репозиторий': 'Repository', 'и': 'and', ', для AI Browser Game Jam 6.': ', for AI Browser Game Jam 6.',
  'Бумага и 3D': 'Paper and 3D', 'Модель бумаги': 'Paper model', 'Аманда Гассеи': 'Amanda Ghassaei',
  'Музыка': 'Music', 'Мелодия': 'Track', 'своя, lo-fi, записана в': 'original lo-fi, produced with', 'Семплы': 'Samples', 'Синтезатор': 'Synth',
  'Цвета и шрифты': 'Colours and fonts', 'Палитра': 'Palette', 'Шрифты': 'Fonts',
  // страница
  'Slorigami': 'Slorigami', 'Меню': 'Menu', 'Меню (Esc)': 'Menu (Esc)', 'Звук': 'Sound', 'Начать заново': 'Restart', 'Заново': 'Restart',
  'Цель': 'Goal', 'Ещё раз': 'Again', 'Дальше': 'Next', 'Полка поделок': 'Shelf', 'Сохранить картинку': 'Save picture',
  'Отменить сгиб (Z)': 'Undo fold (Z)', 'Назад': 'Undo', 'Повернуть на 45° против часовой (Q)': 'Turn 45° counterclockwise (Q)',
  'Повернуть влево': 'Turn left', 'Повернуть на 45° по часовой (E)': 'Turn 45° clockwise (E)', 'Повернуть вправо': 'Turn right',
  'Перевернуть лист (F)': 'Flip the sheet (F)', 'Перевернуть': 'Flip', 'Внутрь': 'Inside', 'Раскрыть': 'Open',
  'Раскрыть (O): клапан из двух слоёв расплющивается, угол верхнего слоя поднимается лепестком': 'Open (O): a two-layer flap squashes flat, a corner of the top layer lifts into a petal',
  'Обратный сгиб (I): клапан в два слоя уходит внутрь, между слоями': 'Reverse fold (I): a two-layer flap goes inside, between the layers',
  'Следующий шаг рецепта (H): кольцо — где взять, стрелка — куда положить': 'Next step (H): the ring is where to grab, the arrow is where it goes',
  'Подсказка': 'Hint', 'Бумага': 'Paper', 'Бумага: рисунок снаружи, ровный цвет внутри': 'Paper: pattern outside, plain colour inside',
  'Поставить фигурку на полку': 'Put the model on the shelf', 'На полку': 'To the shelf',
  'Сложи лист в нужную форму: сначала простые фигуры, потом настоящие оригами.': 'Fold the sheet to fit the hole: simple shapes first, then real origami.',
  'Играть': 'Play', 'Песочница': 'Free fold', 'Полка': 'Shelf', 'Уровни': 'Levels', 'Двигать': 'Move', 'Двигать (M): лист едет за рукой и не складывается': 'Move (M): the sheet follows your hand and does not fold',
  // игра
  'Заполнено {0} %': 'Filled {0}%', 'Уровень {0} из {1}': 'Level {0} of {1}', 'Уровень {0}': 'Level {0}', 'Своя модель': 'Your model',
  'Шаг {0} из {1}': 'Step {0} of {1}', 'Готово!': 'Done!', 'Ушёл от рецепта — «Назад» вернёт': 'Off the recipe — Undo brings you back',
  'Бери там, где мигает': 'Grab where it blinks', 'Сложено — положи в дырку': 'Folded — now put it in the hole', '{0} готов': '{0} is done',
  'Сложи и положи в дырку': 'Fold it and put it in the hole', 'Положи лист в дырку': 'Put the sheet in the hole',
  'Тяни уголок туда, куда его положить': 'Drag a corner to where it goes',
  'Тяни за середину листа — едет. Q, E — повернуть, F — перевернуть': 'Drag the middle of the sheet to move it. Q, E turn, F flips',
  'Не знаешь как — включи подсказку': 'Stuck? Press Hint', 'Показать целиком': 'Show all of it', 'Тяни за середину листа — едет. Повернуть и перевернуть — кнопками внизу': 'Drag the middle of the sheet to move it. Turn and flip with the buttons below', 'Двумя пальцами — покрутить и приблизить': 'Two fingers turn and zoom the view', 'Переверни лист мигающей кнопкой': 'Flip the sheet: the blinking button', 'Поверни лист мигающей кнопкой': 'Turn the sheet: the blinking button', 'Пустой стол — покрутить, колесо — ближе': 'Drag the empty table to look around, wheel to zoom',
  'Норма — {0} {1}, ещё один про запас': 'Par is {0} {1}, plus one spare', 'сгиб': 'fold', 'сгибов': 'folds', 'слой': 'layer', 'слоёв': 'layers',
  'Стрелка −★': 'Arrow −★', 'Скрыть': 'Hide', 'Подсказка: {0}': 'Hint: {0}', 'нет': 'none',
  'Перезапусти браузер, пожалуйста: стол не загрузился': 'Please restart your browser: the table didn\'t load',
  'Влезло, но сложено ещё не до конца': 'It fits, but there are folds left',
  'Влезло, но угол лёг сверху, а не внутрь: «Назад» и включи «Внутрь» (I)': 'It fits, but the corner went on top, not inside: Undo and turn on Inside (I)',
  'Сгибы кончились: «Назад» или «Заново»': 'Out of folds: Undo or Restart',
  'Слишком толсто: на сгибе {0} {1}, бумага не согнётся': 'Too thick: {0} {1} at the crease, the paper won’t bend',
  'Так бумага порвётся': 'The paper would tear', 'Складка проткнёт слой бумаги': 'The flap would pierce a layer',
  'Складки пройдут сквозь слои': 'The creases would pass through layers', 'Линия сгиба мимо бумаги или сдвигает весь лист': 'The crease misses the paper or moves the whole sheet',
  'Внутрь уходит только клапан в два слоя со сгибом по краю': 'Only a two-layer flap with a folded edge goes inside', 'Так не сложить': 'Can’t fold it like that',
  'Тут нечего раскрыть: нужен клапан из двух слоёв или угол верхнего слоя': 'Nothing to open here: take a two-layer flap or a corner of the top layer', 'Тяни по стрелке': 'Pull along the arrow',
  'Теперь нажми туда, куда положить угол': 'Now tap where the corner goes', 'Тяни дальше, до конца стрелки': 'Pull further, to the end of the arrow',
  
  'Влезло!': 'It fits!', '{0} готов!': '{0} is done!', '{0} готова!': '{0} is done!', '{0} готово!': '{0} is done!', '{0} {1} при норме {2} · {3}': '{0} {1}, par {2} · {3}',
  'с подсказкой': 'with hints', 'без подсказки': 'no hints', 'Уровень {0}, {1}': 'Level {0}, {1}', ', звёзд: {0}': ', stars: {0}',
  'Раз уж ты сложил 1000 журавликов — напиши, бро. Вдруг смогу чем-нибудь помочь с желанием': 'You really folded 1000 cranes. Write to me, bro, maybe I can help with that wish',
  'Потяни за бумагу, чтобы расправить': 'Pull the paper to open it up',
  'Сложено: {0} · журавликов {1} из 1000': 'Folded: {0} · cranes {1} of 1000', 'Пока пусто: сложи первую фигурку, и она встанет сюда': 'Empty for now: fold your first model and it will stand here',
  'Кто сложит тысячу журавликов, тому сбудется желание': 'Fold a thousand cranes and a wish comes true',
  'Поставить на полку': 'Add to the shelf', 'Поставить фигурку из Net, PDF или по коду': 'Add a figure from Net, a PDF or a code', 'Добавить': 'Add', 'Из PDF или по коду': 'From a PDF or code', 'На полке': 'On the shelf', 'Уже в Net': 'In Net', 'Пока пусто': 'Nothing here yet', 'Код фигурки': 'Figure code', 'Прямоугольник 3 : 4': '3 : 4 rectangle', 'Прямоугольник 1 : 2': '1 : 2 rectangle',
  'PDF — схема по шагам для настоящей бумаги. И PDF, и код можно поставить на другую полку': 'The PDF has steps for real paper. Both the PDF and the code can go on another shelf', 'или забери себе': 'or keep a copy',
  'Схема по шагам для настоящей бумаги, в ней же фигурка': 'Step-by-step instructions for real paper, with the figure inside', 'От этой фигурки осталась только картинка': 'Only a picture is left of this figure',
  'Это не фигурка Slorigami': 'That’s not a Slorigami figure', '«{0}» на полке': '“{0}” is on the shelf', 'На полке новых: {0}': 'New on the shelf: {0}',
  'Бумага «{0}»': 'Paper “{0}”', 'На место': 'Put back', 'Сложить ещё раз': 'Fold again',
  'Сначала сложи что-нибудь': 'Fold something first', 'примагничено': 'snapped', 'Сложить': 'Fold',
  'Проверь и нажми «Сложить»': 'Check it and press Fold', '{0} на полке': '{0} is on the shelf', 'Расправь фигурку руками': 'Shape it by hand',
  'Тяни за бумагу, фон — покрутить · «На полку» — поставить · «Назад» — складывать дальше': 'Pull the paper to shape it, the background to turn · “To the shelf” to place it · “Undo” to keep folding', 'Переверни обратно': 'Flip back',
  // бумага
  'Классика': 'Classic', 'Градиенты': 'Gradients', 'Закат': 'Sunset', 'Карпы': 'Koi', 'Журавли': 'Cranes', 'Во весь экран': 'Full screen', 'Япония': 'Japan', 'Листья': 'Leaves', 'Фракталы': 'Fractals', 'Красная': 'Red', 'Бирюза': 'Teal', 'Слива': 'Plum',
  'Полоски': 'Stripes', 'Горошек': 'Polka dots', 'Клетка': 'Check', 'Звёзды': 'Stars', 'Волны': 'Waves', 'Асаноха': 'Asanoha', 'Сакура': 'Sakura',
  'Кольца': 'Rings', 'Соты': 'Honeycomb', 'Стрелы': 'Arrows', 'Гинкго': 'Ginkgo', 'Клён': 'Maple', 'Бамбук': 'Bamboo', 'Эвкалипт': 'Eucalyptus',
  'Листва': 'Foliage', 'Жюлиа': 'Julia', 'Ньютон': 'Newton', 'Дракон': 'Dragon', 'Ковёр': 'Carpet', 'Снежинки': 'Snowflakes', 'Папоротник': 'Fern',
  // модели, главы, советы
  'Сгибается слоёв: {0} из {1}': 'Layers folding: {0} of {1}',
  'Лист': 'Sheet',
  'Фигурка': 'Figure',
  'Развернуть фигурку до листа': 'Unfold the figure back to a sheet',
  'Ползунок вправо до конца — снова фигурка': 'Slide all the way right for the figure again',
  // подписи из сгиба (share.describe): что взяли, куда, как
  'Верхний угол': 'Top corner', 'Верхний край': 'Top edge', 'к верхнему углу': 'to the top corner', 'вверх': 'up', 'Нижний угол': 'Bottom corner', 'Нижний край': 'Bottom edge', 'к нижнему углу': 'to the bottom corner', 'вниз': 'down', 'Левый угол': 'Left corner', 'Левый край': 'Left edge', 'к левому углу': 'to the left corner', 'влево': 'to the left', 'Правый угол': 'Right corner', 'Правый край': 'Right edge', 'к правому углу': 'to the right corner', 'вправо': 'to the right', 'Левый верхний угол': 'Top left corner', 'Левый верхний край': 'Top left edge', 'к левому верхнему углу': 'to the top left corner', 'вверх и влево': 'up and left', 'Правый верхний угол': 'Top right corner', 'Правый верхний край': 'Top right edge', 'к правому верхнему углу': 'to the top right corner', 'вверх и вправо': 'up and right', 'Левый нижний угол': 'Bottom left corner', 'Левый нижний край': 'Bottom left edge', 'к левому нижнему углу': 'to the bottom left corner', 'вниз и влево': 'down and left', 'Правый нижний угол': 'Bottom right corner', 'Правый нижний край': 'Bottom right edge', 'к правому нижнему углу': 'to the bottom right corner', 'вниз и вправо': 'down and right', 'Клапан': 'Flap', 'к середине': 'to the middle', 'внутрь': 'inside', 'назад': 'behind', 'Раскрой карман и расплющи': 'Open the pocket and squash it flat',
  'Поверни': 'Turn', 'Переверни': 'Flip over', 'Пополам': 'Half', 'Угол к углу': 'Corner to corner', 'Уголок': 'Ell', 'Вчетверо': 'Quarters',
  'Домик': 'House', 'Удвоение': 'Doubling', 'Гайка': 'Nut', 'Блинчик': 'Blintz', 'Расплющи': 'Squash', 'Лепесток': 'Petal',
  'Тюльпан': 'Tulip', 'Пёс': 'Dog', 'Стакан': 'Cup', 'Кот': 'Cat', 'Шапка': 'Hat', 'Змей': 'Kite', 'Самолёт': 'Plane', 'Журавлик': 'Crane',
  'Чайка': 'Gull', 'Лебедь': 'Swan',
  'Круглые стрелки (Q и E) поворачивают лист на 45°. Тяни за середину — лист едет': 'The round arrows (Q and E) turn the sheet 45°. Drag its middle to move it',
  'Дырка — зеркало листа, поворотом не попасть. Переверни (F)': 'The hole is the sheet’s mirror image, turning won’t do. Flip it (F)',
  'Тяни край туда, где он должен лечь: складка пройдёт ровно посередине': 'Drag an edge to where it should land: the crease falls right in between',
  'Угол на угол, потом поверни треугольник остриём вниз': 'Corner onto corner, then turn the triangle point down',
  'Лист не обязан быть квадратом': 'A sheet doesn’t have to be square',
  'Сгиб уменьшает лист самое большее вдвое: из четырёх клеток в одну — два сгиба': 'A fold at most halves the sheet: four cells into one takes two folds',
  'Углы и середины краёв притягивают': 'Corners and edge midpoints snap', 'Три угла через один — в центр': 'Every other corner to the centre',
  'Все четыре угла — в центр': 'All four corners to the centre',
  'Из восьми клеток в одну — три сгиба, и стопка уже в восемь слоёв': 'Eight cells into one takes three folds, and the stack is eight layers thick',
  'Теперь лист — ромб: углы к средней линии': 'Now the sheet is a diamond: corners to the centre line',
  'Змей пополам назад, потом крылья по одному': 'Kite in half behind, then the wings one at a time',
  'Лист 3 : 4. Пополам, верхние углы к середине, полоски вверх с обеих сторон': 'A 3 : 4 sheet. In half, top corners to the middle, strips up on both sides',
  'Треугольник, углы к нижнему, потом кончики клапанов в стороны': 'Triangle, corners to the bottom one, then the flap tips out to the sides',
  '«Внутрь» (I): шея, потом голова. Крылья — по одному': 'Inside (I): the neck, then the head. Wings one at a time',
  'Треугольник остриём вниз, один угол вниз — ухо': 'Triangle point down, one corner down — an ear',
  'Подними верхний треугольник, раскрой карман и расплющи в квадрат': 'Lift the top triangle, open the pocket and squash it into a square',
  'Включи «Внутрь» (I) и тяни верхний угол к правому краю: он уйдёт между слоями': 'Turn on Inside (I) and drag the top corner to the right edge: it goes between the layers',
  'Нижний угол верхнего слоя — вверх, бока сами сложатся к середине': 'Bottom corner of the top layer up, the sides fold to the middle by themselves',
  
  // шаги
  'Верхний угол к нижнему': 'Top corner to the bottom one', 'Нижний угол к верхнему': 'Bottom corner to the top one',
  'Левое ухо вниз': 'Left ear down', 'Правое ухо вниз': 'Right ear down', 'Левое ухо вверх': 'Left ear up', 'Правое ухо вверх': 'Right ear up',
  'Макушку вниз': 'Crown down', 'Левый угол к правому краю': 'Left corner to the right edge', 'Правый угол к левому краю': 'Right corner to the left edge',
  'Передний клапан вниз': 'Front flap down', 'Задний клапан назад': 'Back flap behind', 'Передний клапан назад': 'Front flap down',
  'Левый угол к середине': 'Left corner to the middle', 'Правый угол к середине': 'Right corner to the middle', 'Сложи пополам назад': 'Fold in half behind',
  'Переднее крыло': 'Front wing', 'Заднее крыло': 'Back wing', 'Расправь крылья': 'Spread the wings', 'Правый угол к левому': 'Right corner to the left one',
  'Раскрой карман и расплющи в квадрат': 'Open the pocket and squash it into a square', 'Второй карман — тоже в квадрат': 'The second pocket into a square too',
  'Лепесток: нижний угол вверх': 'Petal: bottom corner up', 'Змей: левый край к середине': 'Kite: left edge to the middle',
  'Змей: правый край к середине': 'Kite: right edge to the middle', 'Верх вниз по линии змея': 'Top down along the kite line',
  'Лепесток с другой стороны': 'A petal on the other side', 
  'Шея: вывернуть ногу вверх внутрь': 'Neck: a leg up, inside', 'Хвост: вторую ногу так же': 'Tail: the other leg the same way',
  'Голова: кончик шеи вниз внутрь': 'Head: the neck tip down, inside', 'Переднее крыло вниз': 'Front wing down', 'Заднее крыло вниз': 'Back wing down',
  'Левый угол вверх — лепесток': 'Left corner up — a petal', 'Правый угол вверх': 'Right corner up', 'Лист пополам: верх к низу': 'Sheet in half: top to bottom',
  'Левый верхний угол к середине': 'Left top corner to the middle', 'Правый верхний угол к середине': 'Right top corner to the middle',
  'Переднюю полоску вверх': 'Front strip up', 'Вторую полоску вверх': 'The other strip up', 'Верхний край к нижнему': 'Top edge to the bottom one',
  'Угол к противоположному углу': 'Corner to the opposite corner', 'Выступ назад на лист': 'The tab back onto the sheet', 'Правый край к левому': 'Right edge to the left one',
  'И ещё раз пополам': 'And in half again', 'Крышу вниз': 'Roof down', 'Угол в центр': 'Corner to the centre', 'Ещё раз': 'Again', 'И ещё': 'And again',
  'По складке': 'Along the crease', 'Квадратная база': 'Square base', 'Колокольчик': 'Bellflower', 'Разогни: угол обратно, складка останется': 'Unfold: corner back, the crease stays', 'Правый угол внутрь, по складке': 'Right corner inside, along the crease', 'Согни, разогни — складка осталась. Теперь «Внутрь» (I): угол сам ложится по ней': 'Fold, unfold: the crease stays. Now Inside (I): the corner follows it', 'Правый угол внутрь, к нижнему': 'Right corner inside, to the bottom one', 'Левый угол внутрь, к нижнему': 'Left corner inside, to the bottom one', 'С неё начинаются цветы и журавлик: пополам, потом оба угла внутрь': 'Flowers and the crane start here: fold in half, then both corners inside', 'Правый край внутрь, к середине': 'Right edge inside, to the middle', 'Левый край внутрь, к середине': 'Left edge inside, to the middle', 'Второй лепесток': 'The second petal', 'Раскрой цветок': 'Open the flower', 'Из квадратной базы: боковые края спереди — внутрь, потом лепестки': 'From the square base: front side edges inside, then the petals', 'Верхний угол внутрь, к правому краю': 'Top corner inside, to the right edge',
  'Левый угол к нижнему': 'Left corner to the bottom one', 'Правый угол к нижнему': 'Right corner to the bottom one',
  'Правое крыло: кончик вбок': 'Right wing: tip out to the side', 'Левое крыло: кончик вбок': 'Left wing: tip out to the side',
  'Шея: острый угол внутрь, вверх': 'Neck: the sharp corner inside, upward', 'Голова: кончик шеи внутрь': 'Head: the neck tip inside',
  // финал: поделку расправляют
  'Отогни уши': 'Lift the ears', 'Раскрой стакан': 'Open the cup', 'Раскрой лепестки': 'Open the petals', 'Раскрой шапку': 'Open the hat',
  'Расправь крыло': 'Spread a wing',
  // подсказка без сгибов: повернуть, перевернуть; гора — с той стороны; имя старых записей полки
  'Переверни: следующая складка — назад': 'Flip it over: the next fold goes behind', 'Переверни лист: F или мигающая кнопка': 'Flip the sheet: F or the blinking button',
  'Поверни лист: Q, E или мигающая кнопка': 'Turn the sheet: Q, E or the blinking button', 'Сложи пополам': 'Fold in half', 'Нос: нижний кончик вверх': 'Nose: the bottom tip up',
  'Треугольник': 'Triangle',
  'Выложить': 'Publish', 'Выложить в Net': 'Publish to Net', 'Выложить в Net, забрать PDF или код': 'Publish to Net, or keep a PDF or a code',
  'Эту фигурку выложить не получится': 'This one can’t be published', 'Готово': 'Done', 'Слишком много за раз, попробуй позже': 'Too many at once, try later', 'Место закончилось': 'No space left',
  'Готово: фигурка встаёт, её можно расправить, поставить на полку и выложить': 'Done: the figure stands up; shape it, put it on the shelf or publish it', 'Забрать себе': 'Keep a copy',
  'Схема по шагам для настоящей бумаги, в ней же уровень': 'Step-by-step instructions for real paper, with the level inside', 'Ещё': 'More', 'Предыдущая страница': 'Previous page', 'Следующая страница': 'Next page', 'Нравится': 'Like', 'Не нравится': 'Dislike',
  '«{0}» теперь видят все': '“{0}” is up for everyone', 'Загружаю…': 'Loading…', 'Нет связи': 'No connection', 'Схема слишком длинная': 'This fold is too long',
  
  'PDF-инструкция: схема по шагам, в ней же уровень': 'PDF instructions: step-by-step diagrams that carry the level',
  'Скопировать код уровня': 'Copy the level code', 'Код': 'Code', 'Открыть из PDF или по коду': 'Open from a PDF or code', 'Открыть уровень': 'Open a level', 'Выбрать PDF': 'Choose a PDF',
  'По коду': 'From code', 'Закрыть': 'Close', 'Название': 'Name', 'Код уровня': 'Level code', 'Моя фигурка': 'My fold', 'Делаю PDF…': 'Making the PDF…',
  'Код скопирован': 'Code copied', 'Скопируй код из поля': 'Copy the code from the box', 'Это не уровень Slorigami': 'That’s not a Slorigami level',
  'Этот уровень не складывается': 'This level doesn’t fold', '«{0}» — в меню, последним уровнем': '“{0}” is in the menu, as the last level',
  'Свой уровень: сложи так же, как в «Песочнице»': 'Your level: fold it the way it was folded in Free fold',
  'Сложи: кольцо к стрелке': 'Fold: the ring onto the arrow', 'Расправь фигурку': 'Open it out into shape', 'Согни по каждой линии и разогни': 'Crease along each line, then unfold', 'Сзади — так же': 'Same on the back', 'Долина: на себя': 'Valley: toward you', 'Гора: от себя': 'Mountain: away from you', 'Сложи назад': 'Fold behind', 'Внутрь: угол уходит между слоями, к стрелке': 'Inside: the corner goes between the layers, to the arrow',
  'Гора: сложи назад, кольцо к стрелке': 'Mountain: fold it behind, the ring onto the arrow', 'Сложи по линиям разом': 'Fold along the lines at once',
  'Slorigami · оригами': 'Slorigami · origami', '{0} {1} · лист: {2}, ровной стороной вверх': '{0} {1} · sheet: {2}, plain side up',
  'Форма листа': 'Sheet shape', 'Выбери лист': 'Pick a sheet', 'Квадрат': 'Square', 'Лист A4': 'A4 sheet', 'Лента': 'Strip', 'Шестиугольник': 'Hexagon', 'Восьмиугольник': 'Octagon',
  'Этот PDF открывается в игре:': 'This PDF opens in the game:', 'Поставить на полку — «Полка» → «Добавить» → «Из PDF или по коду»': 'To put it on your shelf: Shelf → Add → From a PDF or code', 'Сложить уровнем — «Играть» → «Открыть из PDF или по коду»': 'To fold it as a level: Play → Open from a PDF or code',
  // модели 22.12: стрела, планер, кит, пингвин, кабуто, цикада, хлопушка, машущая птица
  'Стрела': 'Dart', 'Планер': 'Glider', 'Кит': 'Whale', 'Пингвин': 'Penguin', 'Кабуто': 'Kabuto', 'Цикада': 'Cicada', 'Хлопушка': 'Popper',
  'Машущая птица': 'Flapping bird',
  'Лист A4. Углы к середине два раза — нос острый': 'A4 sheet. Corners to the middle twice: a sharp nose',
  'Лист A4. Нос вниз, потом углы к середине — нос тупой, летит дальше стрелы': 'A4 sheet. Nose down, then corners to the middle: a blunt nose flies farther than the dart',
  'Змей вверх ногами: нижние края к середине, потом верхние. Хвост — «Внутрь» (I)': 'An upside-down kite: bottom edges to the middle, then the top ones. The tail goes Inside (I)',
  'Края к середине не до конца: просвет — белый живот': 'Edges not quite to the middle: the gap is the white belly',
  'Шлем самурая. Рога — те же клапаны, кончики в стороны': 'A samurai helmet. The horns are the same flaps, tips out to the sides',
  'Крылья — кончики клапанов вниз, за край. Голова — два слоя вниз с просветом': 'Wings: flap tips down past the edge. Head: two layers down with a gap',
  'Лист A4 лёжа. Углы к средней линии, пополам, концы вниз, ещё раз пополам': 'A4 sheet, landscape. Corners to the middle line, in half, ends down, in half again',
  'Журавлик без сужения ног: шея и хвост широкие': 'A crane without narrowing the legs: wide neck and tail',
  'Левый край к середине': 'Left edge to the middle', 'Правый край к середине': 'Right edge to the middle', 'Нос вниз по линии углов': 'Nose down along the corner line',
  'Левый верхний край к середине': 'Left top edge to the middle', 'Правый верхний край к середине': 'Right top edge to the middle',
  'Кончик назад': 'Tip behind', 'Кончик вниз': 'Tip down', 'Правую половину к левой': 'Right half onto the left one', 'Левую половину к правой': 'Left half onto the right one',
  'Хвост: кончик внутрь, вверх': 'Tail: the tip inside, up', 'Левый край к середине, не до конца': 'Left edge toward the middle, not all the way',
  'Правый край к середине, не до конца': 'Right edge toward the middle, not all the way', 'Левый угол внутрь': 'Left corner in', 'Правый угол внутрь': 'Right corner in',
  'Нижний угол вверх': 'Bottom corner up', 'Голова: макушку вниз': 'Head: the crown down', 'Кончики клапанов вверх': 'Flap tips up',
  'Левый рог: кончик вбок': 'Left horn: the tip to the side', 'Правый рог: кончик вбок': 'Right horn: the tip to the side', 'Передний нижний угол вверх': 'Front bottom corner up',
  'Полоску вверх по линии углов': 'The strip up along the corner line', 'Задний угол назад': 'Back corner behind', 'Передний угол вверх': 'Front corner up',
  'Левый угол к верхнему': 'Left corner to the top one', 'Правый угол к верхнему': 'Right corner to the top one', 'Правое крыло: кончик вниз': 'Right wing: the tip down',
  'Левое крыло: кончик вниз': 'Left wing: the tip down', 'Верхний угол вниз, один слой': 'Top corner down, one layer', 'Второй слой вниз, чуть выше': 'Second layer down, a bit higher',
  'Левый угол назад': 'Left corner behind', 'Правый угол назад': 'Right corner behind', 'Левый нижний угол вправо': 'Left bottom corner to the right', 'Правый нижний угол влево': 'Right bottom corner to the left', 'Верх вниз': 'Top down', 'Левый угол вправо': 'Left corner to the right', 'Правый угол влево': 'Right corner to the left',
  'Левый нижний угол к середине': 'Left bottom corner to the middle', 'Правый нижний угол к середине': 'Right bottom corner to the middle',
  'Сложи пополам: верх к низу': 'Fold in half: top to bottom', 'Левый конец вниз к середине': 'Left end down to the middle', 'Правый конец вниз к середине': 'Right end down to the middle',
  'Шея: ногу вверх внутрь': 'Neck: a leg up, inside',
  'По японской легенде, тысяча журавликов исполняет желание': 'A Japanese legend says a thousand paper cranes grant a wish',
  'Такие шлемы в Японии складывают к Дню детей, 5 мая': 'In Japan, these helmets are folded for Children\'s Day, May 5',
  'Настоящую потяни за хвост — она машет крыльями': 'Pull a real one by the tail and it flaps its wings',
  'Настоящую резко взмахни сверху вниз — она хлопает': 'Snap a real one down hard and it bangs',
  'Стрела летит быстро и прямо, а планер держится в воздухе дольше': 'The dart flies fast and straight; the glider stays up longer',
  'В Японии стрёкот цикад — главный звук лета': 'In Japan, the buzz of cicadas is the sound of summer',
  'Из бумажного стакана правда можно попить, пока не размок': 'You really can drink from a paper cup, until it gets soggy',
  'Слон': 'Elephant', 'Хобот — кончик змея гармошкой. «Внутрь» (I) опускает его вниз': 'The trunk is the kite tip, pleated. Inside (I) brings it down',
  'Кончик обратно вверх — хобот': 'The tip back up: the trunk', 'Хобот: вниз внутрь': 'Trunk: down, inside', 'Кончик хобота загни вверх': 'Curl the trunk tip up',
  'Истребитель': 'Fighter', 'Лист A4. Как стрела, а кончики крыльев загни вверх': 'A4 sheet. Like the dart, but fold the wing tips up',
  'Кончик переднего крыла': 'Front wing tip', 'Кончик заднего крыла': 'Back wing tip', 'Расправь крылья и кончики': 'Spread the wings and the tips',
  'Загнутые вверх кончики крыльев есть и у лайнеров: с ними меньше вихрей и расход топлива': 'Airliners have upturned wing tips too: fewer vortices, less fuel burned',
  'Сердце': 'Heart', 'Боковые углы загни до того, как поднимешь края, — макушки выйдут тупыми': 'Fold the side corners in before lifting the edges: the tops come out blunt',
  'Верхний угол к центру': 'Top corner to the center', 'Нижний угол к верхнему краю': 'Bottom corner to the top edge',
  'Правый нижний край к середине': 'Right bottom edge to the middle', 'Левый нижний край к середине': 'Left bottom edge to the middle',
  'Правый угол чуть внутрь': 'Right corner in a little', 'Левый угол чуть внутрь': 'Left corner in a little',
  // модели 22.12, вторая пачка: рыбка, лев, панда, бабочка, лягушка, богомол
  'Тушь': 'Ink', 'Рыбка': 'Fish', 'Лев': 'Lion', 'Панда': 'Panda', 'Бабочка': 'Butterfly', 'Лягушка': 'Frog', 'Богомол': 'Mantis',
  'Плавник и хвост — гармошкой: угол туда и чуть-чуть обратно': 'The fin and the tail are pleats: a corner in and a bit back out',
  'Четыре полоски — грива. Уши — гармошкой: внутрь и обратно': 'Four strips make the mane. The ears are pleats: in and back out',
  'Бока гармошкой: за середину и обратно. Белое — изнанка листа': 'Pleat the sides: past the middle and back. The white is the back of the sheet',
  'Оба конца — мельницей: край к середине, углы в стороны': 'Both ends are a windmill: the edge to the middle, the corners out',
  'Лист 1 : 2. Голова — бомбочка, задние лапы — мельница, гармошка — пружина': 'A 1 : 2 sheet. Head: a water bomb; hind legs: a windmill; the pleat is a spring',
  'Начало — как у журавлика. Ноги станут лапами, крыло — головой': 'Starts like the crane. The legs become arms, a wing becomes the head',
  'Передний угол вверх, чуть за край': 'Front corner up, just past the edge', 'И обратно вниз — плавник': 'And back down: a fin', 'И обратно наружу — хвост': 'And back out: the tail',
  'Голова: левый угол вниз': 'Head: left corner down', 'Приподними голову': 'Lift the head',
  'Левый край внутрь': 'Left edge in', 'Правый край внутрь': 'Right edge in', 'Верхний край внутрь': 'Top edge in', 'Нижний край внутрь': 'Bottom edge in',
  'Левый верхний угол внутрь': 'Left top corner in', 'Правый верхний угол внутрь': 'Right top corner in', 'И обратно кончиком — левое ухо': 'And the tip back out: the left ear', 'И обратно кончиком — правое ухо': 'And the tip back out: the right ear',
  'Левый нижний угол назад': 'Left bottom corner behind', 'Правый нижний угол назад': 'Right bottom corner behind', 'Верхнее крыло обратно, наискосок: между крыльями — тельце': 'Top wing back at a slant: the body stays between the wings', 'Приподними крыло': 'Lift the wing', 'Распуши гриву': 'Fluff up the mane',
  'Правый угол за середину': 'Right corner past the middle', 'Левый угол за середину': 'Left corner past the middle', 'И обратно по середине': 'And back along the middle',
  'Живот: нижний угол вверх': 'Belly: bottom corner up', 'Ещё раз назад — нос': 'Behind once more: the nose', 'Голова: верх вниз': 'Head: the top down',
  'Левая лапа: кончик внутрь': 'Left paw: the tip in', 'Правая лапа: кончик внутрь': 'Right paw: the tip in', 'Отогни лапы': 'Bend the paws',
  'Низ к середине, углы в стороны': 'Bottom to the middle, corners out', 'Верх к середине, углы в стороны': 'Top to the middle, corners out', 'Низ вверх, углы в стороны': 'Bottom up, corners out',
  'Левый угол вниз — крыло': 'Left corner down: a wing', 'Правый угол вниз — крыло': 'Right corner down: a wing', 'Верх назад': 'Top behind',
  'Сузь левое нижнее крыло': 'Narrow the left bottom wing', 'Сузь правое нижнее крыло': 'Narrow the right bottom wing',
  'Голова: верх вниз, бока внутрь': 'Head: top down, sides inside', 'Приоткрой половинки': 'Open the halves a bit', 'Раскрой тело': 'Open the body', 'Раскрой шлем': 'Open the helmet', 'Раскрой хлопушку': 'Open the popper',
  'Левая лапа вверх': 'Left leg up', 'Правая лапа вверх': 'Right leg up', 'Левый угол вниз': 'Left corner down', 'Правый угол вниз': 'Right corner down',
  'Левая задняя лапа вбок': 'Left hind leg to the side', 'Правая задняя лапа вбок': 'Right hind leg to the side', 'Низ вверх': 'Bottom up', 'И обратно вниз — пружина': 'And back down: the spring', 'Отпусти пружину': 'Let the spring go',
  'Правая лапа вбок': 'Right arm to the side', 'Левая лапа вбок': 'Left arm to the side', 'Согни правую лапу вниз': 'Bend the right arm down', 'Согни левую лапу вниз': 'Bend the left arm down',
  'Шея: переднее крыло вниз': 'Neck: front wing down', 'Голова: кончик внутрь': 'Head: the tip inside',
  'Настоящая прыгает: нажми на спинку у края и отпусти': 'A real one jumps: press the back edge and let go',
  'В Японии парой бумажных бабочек украшают бутылки сакэ на свадьбе': 'In Japan, a pair of paper butterflies decorates sake bottles at weddings',
  'Богомол умеет смотреть через плечо — среди насекомых это редкость': 'A mantis can look over its shoulder, which is rare for an insect',
};
export const DICT = { en: EN, es: ES, ja: JA };
