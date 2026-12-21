// Small synthesized sound effects (Web Audio, no files) and haptic ticks.
let ac = null, muted = false;
try { muted = localStorage.getItem('fold-muted') === '1'; } catch (e) { /* storage may be blocked */ }

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('fold-muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
}
// Browsers only allow audio after a user gesture: call this from one.
export function unlock() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) ac = new A(); }
  if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}
export function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch (e) { /* not supported */ } }

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
// Paper swish: band-passed noise sweeping up then down.
function swish(dur, from, to, peak) {
  const t = ac.currentTime, s = noise(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6); f.frequency.exponentialRampToValueAtTime(from, t + dur);
  env(g, t, dur * 0.3, peak, dur);
  s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + dur + 0.05);
}
function tone(freq, at, dur, type = 'triangle', peak = 0.18) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); env(g, t, 0.01, peak, dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.05);
}

const live = () => ac && !muted && ac.state === 'running';
export const sfx = {
  fold() { if (live()) { swish(0.42, 700, 3200, 0.35); tone(180, 0.36, 0.12, 'sine', 0.25); } },
  flip() { if (live()) swish(0.6, 400, 2400, 0.3); },
  turn() { if (live()) swish(0.18, 900, 2000, 0.15); },
  snap() { if (live()) tone(1320, 0, 0.05, 'sine', 0.06); },
  pick() { if (live()) tone(660, 0, 0.08, 'sine', 0.1); },
  bad() { if (live()) { tone(140, 0, 0.18, 'square', 0.06); tone(110, 0.08, 0.2, 'square', 0.05); } },
  star(i) { if (live()) tone([784, 988, 1319][i] || 1319, 0, 0.35, 'triangle', 0.16); },
  win() { if (live()) [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3)); }
};
