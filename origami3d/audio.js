// Звук без файлов, Web Audio: бумага — шорох шума через полосовой фильтр, остальное — квадратная волна, как в старых
// приставках. Вибрация — где она есть (телефоны). Выключатель живёт в localStorage origami.sound.
let ctx = null, white = null;
let on = (() => { try { return localStorage.getItem('origami.sound') !== '0'; } catch { return true; } })();

function ac() {   // контекст создаётся по первому жесту игрока: раньше браузер не даст звучать
  if (!on) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = white.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// огибающая: быстрый подъём и спад до тишины к концу d
function env(c, gain, t, d) {
  const g = c.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.02, d / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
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
function tone(freq, d, gain = 0.05, at = 0, slide = 1, type = 'square') {
  const c = ac(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + d);
  o.connect(env(c, gain, t, d)); o.start(t); o.stop(t + d + 0.02);
}
const buzz = p => { if (on) navigator.vibrate?.(p); };

export const sfx = {
  get on() { return on; },
  toggle() { on = !on; try { localStorage.setItem('origami.sound', on ? '1' : '0'); } catch { /* закрыто */ } if (on) sfx.tap(); return on; },
  tap: () => tone(880, 0.04, 0.035),
  grab: () => { tone(620, 0.05, 0.04, 0, 1.3); buzz(6); },
  fold: () => { noise(0.3, 2600, 0.7, 0.5); noise(0.18, 5200, 1.2, 0.25, 0.06); },          // шорох листа
  crease: () => { noise(0.05, 4200, 2, 0.45); tone(140, 0.07, 0.12, 0, 0.7, 'triangle'); buzz(12); },   // щелчок складки
  miss: () => { tone(260, 0.14, 0.05, 0, 0.7); buzz([10, 30, 10]); },
  star: i => tone([784, 988, 1319][i] ?? 1319, 0.16, 0.045),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 0.045, i * 0.085)); buzz([20, 40, 20, 40, 60]); },
};
