// Бой на одной линии в духе Battle Cats. Наша база справа, вражеская слева.
// Сложил модель — вышел юнит и открылась линия: она сама строит такого юнита раз в every сек.
// Каждый следующий сгиб той же модели ускоряет линию; линии разных моделей работают параллельно.
import { MODELS, ORDER } from './models.js';

const AI_ORDER = ORDER.filter(t => t !== 'crane');   // журавля враг не складывает

export const LANE = 16, BASE_HP = 2500, CAP = 40;
export const SPEEDUP = 0.8, MIN_SHARE = 0.4;     // каждый повторный сгиб: интервал ×0.8, не меньше 40% от базы
const AI_FIRST = 10, AI_EVERY = 20, AI_RAMP = 0.98, AI_MIN = 7; // враг «складывает» сам: ждёт первую модель игрока, потом всё чаще

export function interval(type, level) {
  const u = MODELS[type].unit;
  return u.every * Math.max(MIN_SHARE, SPEEDUP ** (level - 1));
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export function newBattle(seed = 1) {
  return {
    t: 0, rnd: rng(seed), units: [], nextId: 1, fx: [], over: null,
    lines: { p: {}, e: {} }, timers: { p: {}, e: {} }, base: { p: BASE_HP, e: BASE_HP },
    aiT: AI_FIRST, aiEvery: AI_EVERY,
  };
}

const dirOf = side => (side === 'p' ? -1 : 1);
const baseX = side => (side === 'p' ? LANE : 0);

function spawn(b, side, type) {
  if (b.units.filter(u => u.side === side).length >= CAP) return;
  const s = MODELS[type].unit;
  b.units.push({
    id: b.nextId++, side, type, x: baseX(side) + dirOf(side) * 0.6, lane: b.rnd(),
    hp: s.hp, max: s.hp, cd: 0, hit: 0, born: b.t,
  });
}

// Сложили модель целиком: юнит выходит сразу, линия получает уровень.
export function folded(b, side, type) {
  b.lines[side][type] = (b.lines[side][type] || 0) + 1;
  b.timers[side][type] = 0;
  spawn(b, side, type);
}

function aiFold(b) {
  const lv = b.lines.e, open = AI_ORDER.filter(t => lv[t]);
  // сначала открывает новые модели по порядку, потом качает случайную открытую; на летунов отвечает самолётом
  const next = AI_ORDER.find(t => !lv[t]), air = !lv.plane && Object.keys(b.lines.p).some(t => MODELS[t].unit.fly);
  const type = air ? 'plane' : next && (open.length < 2 || b.rnd() < 0.4) ? next : open[Math.floor(b.rnd() * open.length)];
  folded(b, 'e', type);
}

export function step(b, dt) {
  if (b.over) return;
  b.t += dt;
  if (Object.keys(b.lines.p).length && (b.aiT -= dt) <= 0) { aiFold(b); b.aiEvery = Math.max(AI_MIN, b.aiEvery * AI_RAMP); b.aiT = b.aiEvery; }
  for (const side of ['p', 'e']) for (const type in b.lines[side]) {
    const iv = interval(type, b.lines[side][type]);
    if ((b.timers[side][type] += dt) >= iv) { b.timers[side][type] -= iv; spawn(b, side, type); }
  }
  for (const u of b.units) {
    const s = MODELS[u.type].unit, d = dirOf(u.side);
    u.cd -= dt; u.hit = Math.max(0, u.hit - dt);
    let target = null, best = Infinity;
    for (const v of b.units) {
      if (v.side === u.side || v.hp <= 0) continue;
      if (MODELS[v.type].unit.fly && !s.fly && s.range <= 1) continue;   // летуна достаёт только дальний бой или летун
      const ahead = (v.x - u.x) * d;
      if (ahead > -0.2 && ahead <= s.range && ahead < best) { best = ahead; target = v; }
    }
    const foe = u.side === 'p' ? 'e' : 'p', toBase = (baseX(foe) - u.x) * d;
    if (!target && toBase > s.range) { u.x += d * s.speed * dt; continue; }
    if (u.cd > 0) continue;
    u.cd = s.cd;
    if (target) {
      const ts = MODELS[target.type].unit;
      target.hp -= s.atk * (1 - (ts.armor || 0)); target.hit = 0.15;
      if (ts.thorns && s.range <= 1) { u.hp -= s.atk * ts.thorns; u.hit = 0.15; }
      b.fx.push({ k: s.range > 1 ? 'shot' : 'hit', from: u.x, x: target.x, side: u.side, fly: !!s.fly });
    } else {
      b.base[foe] -= s.atk;
      b.fx.push({ k: s.range > 1 ? 'shot' : 'hit', from: u.x, x: baseX(foe), side: u.side, base: true, fly: !!s.fly });
    }
  }
  for (const u of b.units) if (u.hp <= 0) b.fx.push({ k: 'die', x: u.x, type: u.type, side: u.side });
  b.units = b.units.filter(u => u.hp > 0);
  if (b.base.e <= 0) b.over = 'win';
  else if (b.base.p <= 0) b.over = 'lose';
}
