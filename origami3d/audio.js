// Звуки без файлов, Web Audio: бумага — шорох шума через полосовой фильтр, остальное — квадратная волна, как в старых
// приставках. Музыка — петля music.mp3 (откуда взята — music-credits.txt). Вибрация — где она есть (телефоны). Выключатель живёт в localStorage origami.sound.
const MUSIC = 0.4;   // громкость музыки: под «пиками» и шорохом бумаги
let ctx = null, white = null;
let on = (() => { try { return localStorage.getItem('origami.sound') !== '0'; } catch { return true; } })();

function ac() {   // до первого жеста браузер обычно держит контекст молчащим
  if (!on) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = white.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    music(ctx);
  }
  if (ctx.state !== 'running') ctx.resume();   // suspended, а на iPhone после звонка — interrupted
  return ctx;
}
// петля через буфер, а не <audio loop>: тот делает паузу на стыке. Не загрузилась — играем без музыки
async function music(c) {
  try {
    const r = await fetch(new URL('./music.mp3', import.meta.url));
    if (!r.ok) return;
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = await c.decodeAudioData(await r.arrayBuffer()); src.loop = true;
    g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(MUSIC, c.currentTime + 1.5);
    src.connect(g).connect(c.destination); src.start();
  } catch { /* нет сети или формата */ }
}
// музыка — сразу, если браузер разрешает этому сайту звук; иначе с первого касания: раньше нельзя ни в одном браузере
if (globalThis.document) ac();
for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown']) globalThis.document?.addEventListener(e, () => ac(), true);
// вкладку свернули — музыка молчит
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend(); else if (on) ctx?.resume(); });
// огибающая: быстрый подъём и спад до тишины к концу d
function env(c, gain, t, d, a = Math.min(0.02, d / 4)) {   // a — подъём: у шороха медленный, он «набегает»
  const g = c.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  g.connect(c.destination);
  return g;
}
function noise(d, freq, q, gain, at = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, src = c.createBufferSource(), f = c.createBiquadFilter();
  src.buffer = white; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.6, t + d);
  src.connect(f).connect(env(c, gain, t, d)); src.start(t, Math.random() * 0.5, d);
}
// звуки — как у Андрея (js/audio.js его «Fold to fit», 22.12 Кирилл: «порежем звуки»): лист — «вжух», шум через полосовой
// фильтр, частота взлетает и опадает; остальное — мягкие синус и треугольник вместо квадратной волны
function swish(d, from, to, gain) {
  const c = ac(); if (!c) return;
  const t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter();
  src.buffer = white; f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + d * 0.6); f.frequency.exponentialRampToValueAtTime(from, t + d);
  src.connect(f).connect(env(c, gain, t, d, d * 0.3)); src.start(t, Math.random() * 0.4, d);
}
function tone(freq, d, gain = 0.05, at = 0, slide = 1, type = 'square') {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + d);
  o.connect(env(c, gain, t, d)); o.start(t); o.stop(t + d + 0.02);
}
const buzz = p => { if (on) navigator.vibrate?.(p); };

export const sfx = {
  get on() { return on; },
  toggle() { on = !on; try { localStorage.setItem('origami.sound', on ? '1' : '0'); } catch { /* закрыто */ } if (on) sfx.tap(); else ctx?.suspend(); return on; },
  tap: () => tone(660, 0.06, 0.06, 0, 1, 'sine'),
  grab: () => { tone(660, 0.08, 0.1, 0, 1, 'sine'); buzz(6); },
  fold: () => swish(0.42, 700, 3200, 0.35),                    // вжух листа
  flip: () => swish(0.6, 400, 2400, 0.3),
  turn: () => swish(0.18, 900, 2000, 0.15),
  crease: () => { noise(0.04, 4200, 2, 0.2); tone(180, 0.12, 0.25, 0, 0.8, 'sine'); buzz(12); },   // складка легла: мягкий стук
  snap: () => tone(1320, 0.05, 0.06, 0, 1, 'sine'),            // поделка прилипла к дырке
  miss: () => { tone(140, 0.18, 0.06); tone(110, 0.2, 0.05, 0.08); buzz([10, 30, 10]); },
  star: i => tone([784, 988, 1319][i] ?? 1319, 0.35, 0.16, 0, 1, 'triangle'),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 0.18, i * 0.09, 1, 'triangle')); buzz([20, 40, 20, 40, 60]); },
};
