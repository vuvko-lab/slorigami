// Язык интерфейса (разбор критика, п. 9): ?lang=en|ru → выбор в меню → язык браузера (не ru — английский).
// Строки в коде — русские, они же ключи словаря; t() отдаёт перевод, {0}, {1} — подстановки.
const pick = v => (v === 'ru' || v === 'en' ? v : null);
const saved = (() => { try { return localStorage.getItem('origami.lang'); } catch { return null; } })();
export const lang = pick(new URLSearchParams(location.search).get('lang')) ?? pick(saved) ?? (/^ru\b/i.test(navigator.language ?? '') ? 'ru' : 'en');
export function setLang(v) {
  try { localStorage.setItem('origami.lang', v); } catch { /* закрыто — на эту загрузку */ }
  const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u);
}

export const t = (s, ...a) => String((lang === 'en' && EN[s]) || s).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const plural = (n, one, few, many) => (lang === 'en' ? t(n === 1 ? one : many)
  : n % 10 === 1 && n % 100 !== 11 ? one : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? few : many);

// Статика index.html: текст элементов и подсказки кнопок; data-en — где русское слово значит другое (Назад в полке)
export function translate(root) {
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  document.title = t(document.title);
  for (const el of root.querySelectorAll('*')) {
    if (el.dataset.en) { el.lastChild.textContent = el.dataset.en; continue; }
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) n.textContent = n.textContent.replace(n.textContent.trim(), t(n.textContent.trim()));
    for (const a of ['title', 'aria-label']) if (el.hasAttribute(a)) el.setAttribute(a, t(el.getAttribute(a)));
  }
}

// Направления в шагах переворачиваются вместе с листом (models.sayTurned): left и right в английском — только
// «какой» (left corner), «куда» — только up и down, тогда слово однозначно.
const EN = {
  // страница
  'Little Folds': 'Little Folds', 'Меню': 'Menu', 'Меню (Esc)': 'Menu (Esc)', 'Звук': 'Sound', 'Начать заново': 'Restart', 'Заново': 'Restart',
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
  'Играть': 'Play', 'Свободно': 'Free fold', 'Полка': 'Shelf', 'Уровни': 'Levels', 'Двигать': 'Move', 'Двигать (M): лист едет за рукой и не складывается': 'Move (M): the sheet follows your hand and does not fold',
  // игра
  'Заполнено {0} %': 'Filled {0}%', 'Уровень {0} из {1}': 'Level {0} of {1}', 'Уровень {0}': 'Level {0}', 'Своя модель': 'Your model',
  'Шаг {0} из {1}': 'Step {0} of {1}', 'Готово!': 'Done!', 'Ушёл от рецепта — «Назад» вернёт': 'Off the recipe — Undo brings you back',
  'Бери там, где мигает': 'Grab where it blinks', 'Сложено — положи в дырку': 'Folded — now put it in the hole', '{0} готов': '{0} is done',
  'Сложи и положи в дырку': 'Fold it and put it in the hole', 'Положи лист в дырку': 'Put the sheet in the hole',
  'Тяни уголок туда, куда его положить': 'Drag a corner to where it goes',
  'Тяни за середину листа — едет. Q, E — повернуть, F — перевернуть': 'Drag the middle of the sheet to move it. Q, E turn, F flips',
  'Не знаешь как — включи подсказку': 'Stuck? Press Hint', 'Пустой стол — покрутить, колесо — ближе': 'Drag the empty table to look around, wheel to zoom',
  'Норма — {0} {1}, ещё один про запас': 'Par is {0} {1}, plus one spare', 'сгиб': 'fold', 'сгибов': 'folds', 'слой': 'layer', 'слоёв': 'layers',
  'Стрелка −★': 'Arrow −★', 'Скрыть': 'Hide', 'Подсказка: {0}': 'Hint: {0}', 'нет': 'none',
  'Влезло, но угол лёг сверху, а не внутрь: «Назад» и включи «Внутрь» (I)': 'It fits, but the corner went on top, not inside: Undo and turn on Inside (I)',
  'Сгибы кончились: «Назад» или «Заново»': 'Out of folds: Undo or Restart',
  'Слишком толсто: на сгибе {0} {1}, бумага не согнётся': 'Too thick: {0} {1} at the crease, the paper won’t bend',
  'Так бумага порвётся': 'The paper would tear', 'Складка проткнёт слой бумаги': 'The flap would pierce a layer',
  'Складки пройдут сквозь слои': 'The creases would pass through layers', 'Линия сгиба мимо бумаги или сдвигает весь лист': 'The crease misses the paper or moves the whole sheet',
  'Внутрь уходит только клапан в два слоя со сгибом по краю': 'Only a two-layer flap with a folded edge goes inside', 'Так не сложить': 'Can’t fold it like that',
  'Тут нечего раскрыть: нужен клапан из двух слоёв или угол верхнего слоя': 'Nothing to open here: take a two-layer flap or a corner of the top layer', 'Тяни по стрелке': 'Pull along the arrow',
  'Теперь нажми туда, куда положить угол': 'Now tap where the corner goes', 'Тяни дальше, до конца стрелки': 'Pull further, to the end of the arrow',
  'Не прилипло: веди угол к точке или к краю': 'Didn’t snap: bring the corner to a dot or an edge',
  'Влезло!': 'It fits!', '{0} готов!': '{0} is done!', '{0} готова!': '{0} is done!', '{0} готово!': '{0} is done!', '{0} {1} при норме {2} · {3}': '{0} {1}, par {2} · {3}',
  'с подсказкой': 'with hints', 'без подсказки': 'no hints', 'Уровень {0}, {1}': 'Level {0}, {1}', ', звёзд: {0}': ', stars: {0}',
  'Раз уж ты сложил 1000 журавликов — напиши, бро. Вдруг смогу чем-нибудь помочь с желанием': 'You really folded 1000 cranes. Write to me, bro, maybe I can help with that wish',
  'Потяни за бумагу, чтобы расправить': 'Pull the paper to open it up',
  'Сложено: {0} · журавликов {1} из 1000': 'Folded: {0} · cranes {1} of 1000', 'Пока пусто: сложи первую фигурку, и она встанет сюда': 'Empty for now: fold your first model and it will stand here',
  'Кто сложит тысячу журавликов, тому сбудется желание': 'Fold a thousand cranes and a wish comes true',
  'Бумага «{0}»': 'Paper “{0}”', 'На место': 'Put back', 'Сложить ещё раз': 'Fold again',
  'Сначала сложи что-нибудь': 'Fold something first', 'примагничено': 'snapped', 'Сложить': 'Fold',
  'Не прилипло: нажми на точку или край': 'Didn’t snap: tap a dot or an edge', 'Проверь и нажми «Сложить»': 'Check it and press Fold', '{0} на полке': '{0} is on the shelf', 'Расправь фигурку руками': 'Shape it by hand',
  'Тяни за бумагу, фон — покрутить · «На полку» — поставить · «Назад» — складывать дальше': 'Pull the paper to shape it, the background to turn · “To the shelf” to place it · “Undo” to keep folding', 'Переверни обратно': 'Flip back',
  // бумага
  'Классика': 'Classic', 'Градиенты': 'Gradients', 'Закат': 'Sunset', 'Карпы': 'Koi', 'Журавли': 'Cranes', 'Во весь экран': 'Full screen', 'Япония': 'Japan', 'Листья': 'Leaves', 'Фракталы': 'Fractals', 'Красная': 'Red', 'Бирюза': 'Teal', 'Слива': 'Plum',
  'Полоски': 'Stripes', 'Горошек': 'Polka dots', 'Клетка': 'Check', 'Звёзды': 'Stars', 'Волны': 'Waves', 'Асаноха': 'Asanoha', 'Сакура': 'Sakura',
  'Кольца': 'Rings', 'Соты': 'Honeycomb', 'Стрелы': 'Arrows', 'Гинкго': 'Ginkgo', 'Клён': 'Maple', 'Бамбук': 'Bamboo', 'Эвкалипт': 'Eucalyptus',
  'Листва': 'Foliage', 'Жюлиа': 'Julia', 'Ньютон': 'Newton', 'Дракон': 'Dragon', 'Ковёр': 'Carpet', 'Снежинки': 'Snowflakes', 'Папоротник': 'Fern',
  // модели, главы, советы
  'Поверни': 'Turn', 'Переверни': 'Flip over', 'Пополам': 'Half', 'Угол к углу': 'Corner to corner', 'Уголок': 'Ell', 'Вчетверо': 'Quarters',
  'Домик': 'House', 'Удвоение': 'Doubling', 'Гайка': 'Nut', 'Блинчик': 'Blintz', 'Расплющи': 'Squash', 'Лепесток': 'Petal',
  'Тюльпан': 'Tulip', 'Пёс': 'Dog', 'Стакан': 'Cup', 'Кот': 'Cat', 'Шапка': 'Hat', 'Змей': 'Kite', 'Самолёт': 'Plane', 'Журавлик': 'Crane',
  'Чайка': 'Gull', 'Лебедь': 'Swan',
  'Q и E поворачивают лист на 45°. Тяни за середину — лист едет': 'Q and E turn the sheet 45°. Drag its middle to move it',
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
  'Длинная модель: 15 шагов. Подсказка покажет каждый': 'A long model: 15 steps. The hint shows each one',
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
  'Лепесток с другой стороны': 'A petal on the other side', 'Сузь ноги: края к середине': 'Narrow the legs: edges to the middle',
  'Шея: вывернуть ногу вверх внутрь': 'Neck: a leg up, inside', 'Хвост: вторую ногу так же': 'Tail: the other leg the same way',
  'Голова: кончик шеи вниз внутрь': 'Head: the neck tip down, inside', 'Переднее крыло вниз': 'Front wing down', 'Заднее крыло вниз': 'Back wing down',
  'Левый угол вверх — лепесток': 'Left corner up — a petal', 'Правый угол вверх': 'Right corner up', 'Лист пополам: верх к низу': 'Sheet in half: top to bottom',
  'Левый верхний угол к середине': 'Left top corner to the middle', 'Правый верхний угол к середине': 'Right top corner to the middle',
  'Переднюю полоску вверх': 'Front strip up', 'Вторую полоску вверх': 'The other strip up', 'Верхний край к нижнему': 'Top edge to the bottom one',
  'Угол к противоположному углу': 'Corner to the opposite corner', 'Выступ назад на лист': 'The tab back onto the sheet', 'Правый край к левому': 'Right edge to the left one',
  'И ещё раз пополам': 'And in half again', 'Крышу вниз': 'Roof down', 'Угол в центр': 'Corner to the centre', 'Ещё раз': 'Again', 'И ещё': 'And again',
  'Верхний угол внутрь, к правому краю': 'Top corner inside, to the right edge',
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
  'Поделиться': 'Share', 'Поделиться: PDF-инструкция, файл или код уровня; открыть чужой уровень': 'Share: PDF instructions, a level file or code; open someone else’s level',
  'PDF — схема по шагам, в нём же уровень. Файл и код тоже открываются уровнем.': 'The PDF has step-by-step diagrams and carries the level. The file and the code open as a level too.',
  'PDF-инструкция: схема по шагам, в ней же уровень': 'PDF instructions: step-by-step diagrams that carry the level', 'Файл уровня (.json)': 'Level file (.json)',
  'Скопировать код уровня': 'Copy the level code', 'Файл': 'File', 'Код': 'Code', 'Открыть уровень': 'Open a level', 'PDF или файл': 'PDF or file',
  'По коду': 'From code', 'Закрыть': 'Close', 'Название': 'Name', 'Код уровня': 'Level code', 'Моя фигурка': 'My fold', 'Делаю PDF…': 'Making the PDF…',
  'Код уровня скопирован': 'Level code copied', 'Скопируй код из поля': 'Copy the code from the box', 'Это не уровень Little Folds': 'That’s not a Little Folds level',
  'Этот уровень не складывается': 'This level doesn’t fold', '«{0}» — в меню, последним уровнем': '“{0}” is in the menu, as the last level',
  'Свой уровень: сложи так же, как в «Свободно»': 'Your level: fold it the way it was folded in Free fold',
  'Сложи: кольцо к стрелке': 'Fold: the ring onto the arrow', 'Внутрь: угол уходит между слоями, к стрелке': 'Inside: the corner goes between the layers, to the arrow',
  'Гора: сложи назад, кольцо к стрелке': 'Mountain: fold it behind, the ring onto the arrow', 'Сложи по линиям разом': 'Fold along the lines at once',
  'Little Folds · оригами': 'Little Folds · origami', '{0} {1} · лист: {2}, ровной стороной вверх': '{0} {1} · sheet: {2}, plain side up',
  'Форма листа': 'Sheet shape', 'Выбери лист': 'Pick a sheet', 'Квадрат': 'Square', 'Лист A4': 'A4 sheet', 'Лента': 'Strip', 'Шестиугольник': 'Hexagon', 'Восьмиугольник': 'Octagon',
  'Сыграть уровнем: Little Folds → «Свободно» → «Поделиться» → «PDF или файл», и выбери этот PDF': 'Play it as a level: Little Folds → Free fold → Share → PDF or file, and pick this PDF',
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
  'Левый угол назад': 'Left corner behind', 'Правый угол назад': 'Right corner behind', 'Левый угол вправо': 'Left corner to the right', 'Правый угол влево': 'Right corner to the left',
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
};
