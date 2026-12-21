// Заготовки: рецепты моделей. Лист ромбом: углы B(0,-1), R(1,0), T(0,1), L(-1,0).
// Шаг — «положи from на to»; layers/mountain/angle/place — см. paper.fold. colorDown — лист кладётся цветом вниз.
// every — секунды на юнита у линии после первого сгиба модели; rot — поворот фигурки в бою.

const S2 = Math.SQRT2, A = 2 - S2;
const H = 1 / S2 - 1;                     // линия лепестка: y = 1/√2 − 1 ≈ −0,29
const NECK = -0.32;                       // где ноги журавлика выворачиваются в шею и хвост (чуть ниже талии)

// Куски листа для составных сгибов. s — точка в координатах листа.
const Q = { 1: s => s[0] > 0 && s[1] > 0, 2: s => s[0] < 0 && s[1] > 0, 3: s => s[0] < 0 && s[1] < 0, 4: s => s[0] > 0 && s[1] < 0 };
const quad = (...qs) => i => qs.some(q => Q[q](i.s));
// квадратик листа вокруг диагонали от центра к углу L, R, T или B
const AROUND = {
  L: s => -s[0] > Math.abs(s[1]), R: s => s[0] > Math.abs(s[1]),
  T: s => s[1] > Math.abs(s[0]), B: s => -s[1] > Math.abs(s[0]),
};
const around = (...cs) => i => cs.some(k => AROUND[k](i.s));

// Отражение точки p относительно прямой через a под углом deg (градусы) — чтобы задавать сгиб линией.
function mirror(p, a, deg) {
  const d = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
  const t = (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1];
  return [2 * (a[0] + d[0] * t) - p[0], 2 * (a[1] + d[1] * t) - p[1]];
}
const byLine = (p, a, deg, o = {}) => ({ from: p, to: mirror(p, a, deg), ...o });

// Расплющить карман: верхняя стенка (mover) перекидывается через петлю hinge на другую сторону,
// нижняя (stay) остаётся; обе складываются пополам по линии tip→to, корешок ложится на середину.
const squash = (tip, to, mover, stay, hinge, say) => ({
  from: tip, to, say, parts: [
    { from: tip, to, sel: quad(mover), mountain: true, rate: Math.SQRT1_2 },
    { from: tip, to, sel: quad(stay), rate: Math.SQRT1_2 },
    { ...hinge, sel: quad(mover) },
  ],
});
// Лепесток: боковые края к середине (вместе со слоем под ними), низ передней части — вверх по линии H.
// Середина лепестка (в 22,5° от диагонали к углу) поднимается первой, бока ложатся поверх неё:
// иначе бок, пришитый к ноге спереди, прошёл бы сквозь середину, пришитую к телу сзади.
// Бок — два слоя на одной линии: передний гнётся за середину, нижний навстречу, каждый в sin 22,5° от подъёма.
const T225 = Math.tan(Math.PI / 8), S225 = Math.sin(Math.PI / 8);
const MIDDLE = { L: s => Math.abs(s[1]) < T225 * (s[0] + 1), R: s => Math.abs(s[1]) < T225 * (1 - s[0]) };
const petal = (left, right, front, say) => ({
  from: [0, -1], to: [0, 2 * H + 1], say, parts: [
    ...[[-0.5, left], [0.5, right]].flatMap(([x, q]) => [
      { from: [x, -0.5], to: [0, H], sel: i => quad(q)(i) && AROUND[front](i.s), rate: -S225 },
      { from: [x, -0.5], to: [0, H], sel: i => quad(q)(i) && !AROUND[front](i.s), rate: S225 },
    ]),
    { from: [0, -1], to: [0, 2 * H + 1], sel: i => AROUND[front](i.s) && MIDDLE[front](i.s) },
    { from: [0, -1], to: [0, 2 * H + 1], sel: i => AROUND[front](i.s) && !MIDDLE[front](i.s) },
  ],
});

export const MODELS = {
  dog: {
    name: 'Пёс', color: '#b8834f', colorDown: true, rot: 0,
    steps: [
      { from: [0, 1], to: [0, -1], say: 'Верхний угол к нижнему' },
      { from: [-1, 0], to: [-0.572, -0.611], say: 'Левое ухо вниз' },
      { from: [1, 0], to: [0.572, -0.611], say: 'Правое ухо вниз' },
    ],
    eyes: [[-0.17, -0.22], [0.17, -0.22]], nose: [0, -0.62],
    unit: { hp: 90, atk: 12, range: 0.5, speed: 1.0, cd: 0.9, every: 5 },
  },
  cat: {
    name: 'Кот', color: '#e8833a', colorDown: true, rot: 0,
    steps: [
      { from: [0, -1], to: [0, 1], say: 'Нижний угол к верхнему' },
      { from: [0, 1], to: [0, -0.1], say: 'Макушку вниз' },
      { from: [-1, 0], to: [-0.481, 0.676], say: 'Левое ухо вверх' },
      { from: [1, 0], to: [0.481, 0.676], say: 'Правое ухо вверх' },
    ],
    eyes: [[-0.19, 0.24], [0.19, 0.24]], nose: [0, 0.04],
    unit: { hp: 70, atk: 18, range: 0.5, speed: 1.25, cd: 0.7, every: 6 },
  },
  cup: {
    name: 'Стакан', color: '#4f8fc0', colorDown: true, rot: 0,
    steps: [
      { from: [0, -1], to: [0, 1], say: 'Нижний угол к верхнему' },
      { from: [-1, 0], to: [S2 - 1, A], say: 'Левый угол к правому краю' },
      { from: [1, 0], to: [1 - S2, A], say: 'Правый угол к левому краю' },
      { from: [0, 1], to: [0, 2 * A - 1], layers: 1, say: 'Передний клапан вниз' },
      { from: [0, 1], to: [0, 2 * A - 1], mountain: true, say: 'Задний клапан назад' },
    ],
    eyes: [[-0.16, 0.3], [0.16, 0.3]], nose: null,
    unit: { hp: 320, atk: 6, range: 0.5, speed: 0.5, cd: 1.2, every: 9 },
  },
  plane: {
    name: 'Самолёт', color: '#5aa469', colorDown: true, rot: Math.PI / 2,
    steps: [
      { from: [-1, 0], to: [0, 1 - S2], say: 'Левый угол к середине' },
      { from: [1, 0], to: [0, 1 - S2], say: 'Правый угол к середине' },
      { from: [-0.3, 0], to: [0.3, 0], mountain: true, say: 'Сложи пополам назад' },
      { from: [0.3, 0], to: [0.1, 0], layers: 1, say: 'Переднее крыло' },
      { from: [0.3, 0], to: [0.1, 0], layers: 1, mountain: true, say: 'Заднее крыло' },
      { from: [0.1, 0], to: [0.2, 0], open: [-2, -1], angle: Math.PI / 2, say: 'Расправь крылья' },
    ],
    eyes: [], nose: null,
    unit: { hp: 45, atk: 14, range: 3.5, speed: 1.6, cd: 1.1, every: 8, fly: true },
  },
};

MODELS.crane = {
  name: 'Журавлик', color: '#d9534f', colorDown: true, rot: 0,
  steps: [
    { from: [0, 1], to: [0, -1], say: 'Верхний угол к нижнему' },
    { from: [1, 0], to: [-1, 0], say: 'Правый угол к левому' },
    squash([-1, 0], [0, -1], 4, 1, { from: [-0.5, -0.3], to: [0.5, -0.3] }, 'Раскрой карман и расплющи в квадрат'),
    { flip: true, say: 'Переверни' },
    squash([1, 0], [0, -1], 3, 2, { from: [0.5, -0.3], to: [-0.5, -0.3] }, 'Второй карман — тоже в квадрат'),
    petal(3, 2, 'L', 'Лепесток: подними нижний угол вверх'),
    { flip: true, say: 'Переверни' },
    petal(1, 4, 'R', 'Лепесток с другой стороны'),
    {
      ...byLine([-0.146, -0.646], [0, -1], 101.25), say: 'Сузь ноги: края к середине', parts: [
        byLine([-0.146, -0.646], [0, -1], 101.25, { layers: 1 }),
        byLine([0.146, -0.646], [0, -1], 78.75, { layers: 1 }),
        byLine([-0.146, -0.646], [0, -1], 101.25, { layers: 1, mountain: true }),
        byLine([0.146, -0.646], [0, -1], 78.75, { layers: 1, mountain: true }),
      ],
    },
    // шея и хвост выворачиваются у талии (схема Orizuru, шаги 14–15): линия через (0, −0,32) под 12°
    byLine([-0.008, -0.9], [0, NECK], 12, { place: 'inside', say: 'Шея: вывернуть ногу вверх внутрь' }),
    byLine([0.008, -0.9], [0, NECK], 168, { place: 'inside', say: 'Хвост: вторую ногу так же' }),
    byLine(mirror([-0.006, -0.936], [0, NECK], 12), mirror([0, -0.84], [0, NECK], 12), 160, { place: 'inside', say: 'Голова: кончик шеи вниз внутрь' }),
    // крылья — по одному, до конца (петля крыла — через основания шеи и хвоста), потом их расправляют
    { from: [0, 0.3], to: [0, -0.36], layers: 1, say: 'Переднее крыло вниз' },
    { from: [0, 0.3], to: [0, -0.36], layers: 1, mountain: true, say: 'Заднее крыло вниз' },
    { from: [0, -0.36], to: [0, -0.08], open: [-2, -1], angle: Math.PI * 0.55, say: 'Расправь крылья' },
  ],
  eyes: [], nose: null,
  unit: { hp: 160, atk: 20, range: 2.5, speed: 1.1, cd: 1.0, every: 14, fly: true },
};

export const ORDER = ['dog', 'cat', 'cup', 'plane', 'crane'];

// Уровни: два коротких на жест (пополам, змей), дальше настоящие модели по сложности. tip — строка под шагом.
// id учебных моделей не совпадают с основами BASES: #ws=kite — основа «змей» в «Свободно», не уровень.
// У учебных моделей статы пса: в бою их нет, но тесты гоняют бой по всем моделям.
MODELS.tri = { name: 'Треугольник', color: '#d9534f', colorDown: true, rot: 0, steps: MODELS.dog.steps.slice(0, 1), eyes: [], nose: null, unit: MODELS.dog.unit };
MODELS.zmey = { name: 'Змей', color: '#d9534f', colorDown: true, rot: 0, steps: MODELS.plane.steps.slice(0, 2), eyes: [], nose: null, unit: MODELS.dog.unit };
export const LEVELS = [
  { id: 'tri', tip: 'Возьми угол у кольца и тяни по стрелке до конца' },
  { id: 'zmey' },
  { id: 'dog' }, { id: 'cat' }, { id: 'cup' }, { id: 'plane' },
  { id: 'crane', tip: '15 шагов. Застрял — «Показать шаг»' },
];

// Основы для свободного режима: с чего начать своё. Шаги основы входят в рецепт и в сложность.
// Основы «Свободно». Классические: блинчик (углы к центру), шкаф (края к середине), змей, квадрат (предварительная
// база), птица; и готовые заготовки — переделать пса в лису или журавлика в свою птицу.
export const BASES = {
  sheet: { name: 'лист', steps: [] },
  blintz: { name: 'блинчик', steps: [
    { from: [0, 1], to: [0, 0], say: 'Верхний угол к центру' }, { from: [0, -1], to: [0, 0], say: 'Нижний угол к центру' },
    { from: [1, 0], to: [0, 0], say: 'Правый угол к центру' }, { from: [-1, 0], to: [0, 0], say: 'Левый угол к центру' },
  ] },
  cupboard: { name: 'шкаф', steps: [
    { from: [0.5, 0.5], to: [0, 0], say: 'Край к середине' }, { from: [-0.5, -0.5], to: [0, 0], say: 'Второй край к середине' },
  ] },
  kite: { name: 'змей', steps: MODELS.plane.steps.slice(0, 2) },
  square: { name: 'квадрат', steps: MODELS.crane.steps.slice(0, 5) },
  bird: { name: 'птица', steps: MODELS.crane.steps.slice(0, 8) },
  dog: { name: 'пёс', steps: MODELS.dog.steps },
  cat: { name: 'кот', steps: MODELS.cat.steps },
  cup: { name: 'стакан', steps: MODELS.cup.steps },
  plane: { name: 'самолёт', steps: MODELS.plane.steps },
  crane: { name: 'журавлик', steps: MODELS.crane.steps },
};
