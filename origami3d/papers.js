// Бумага на выбор перед складыванием. Однотонная — цвет и белая изнанка. С рисунком — рисунок на одной стороне листа
// и ровный цвет solid на другой, как у бумаги для оригами. Рисунок — плитка W×H, per плиток на сторону квадрата листа
// (per = 1 — одна картинка на весь лист). Плитки идут ровно по краям квадрата (UVK в table.js), в 2D-картинках та же
// раскладка (patternIn). Всё рисуется кодом при первом показе, одинаково при каждом запуске.
const TAU = Math.PI * 2, WHITE = '#f4f1ea';
const rng = a => () => {   // mulberry32
  a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ramp = list => {
  const cs = list.map(hex);
  return t => { t = Math.min(1, Math.max(0, t)) * (cs.length - 1); const i = Math.min(cs.length - 2, t | 0), f = t - i; return cs[i].map((v, k) => v + (cs[i + 1][k] - v) * f); };
};
const fill = (g, col) => { g.fillStyle = col; g.fillRect(0, 0, g.canvas.width, g.canvas.height); };
// f со сдвигами на плитку: у края плитки рисунок продолжается с другой стороны
const around = (g, f) => {
  const { width: W, height: H } = g.canvas;
  for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { g.save(); g.translate(dx, dy); f(); g.restore(); }
};
// n×n клеток с дрожанием: мотивы лежат ровно, без пустот и комков
const scatter = (n, W, H, r) => Array.from({ length: n * n }, (_, i) => [(i % n + 0.15 + r() * 0.7) * W / n, ((i / n | 0) + 0.15 + r() * 0.7) * H / n]);
// картинка по пикселям: f(x, y) → [r, g, b], x и y от −1 до 1
function pixels(g, f) {
  const { width: W, height: H } = g.canvas, img = g.createImageData(W, H), d = img.data;
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k += 4) {
    const c = f((2 * i + 1) / W - 1, (2 * j + 1) / H - 1);
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
const tile = (W, H, per, draw) => {
  let c = null;
  return () => {
    if (c) return c;
    c = Object.assign(document.createElement('canvas'), { width: W, height: H, per });
    const g = c.getContext('2d', { willReadFrequently: true }), r = rng(W * 977 + H);
    draw(g, W, H);
    g.lineWidth = 0.7;   // волокна васи и лёгкий шум яркости
    for (let i = 0; i < W * H / 800; i++) {
      const x = r() * W, y = r() * H, a = r() * TAU, l = 5 + r() * 14, b = a + r() - 0.5;
      g.strokeStyle = r() < 0.6 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.06)';
      around(g, () => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l / 2, y + Math.sin(b) * l / 2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
    }
    const img = g.getImageData(0, 0, W, H), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = 0.965 + r() * 0.05; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    g.putImageData(img, 0, 0);
    return c;
  };
};

// ---------- мотивы ----------
function blossom(g, r) {   // цветок сакуры: пять лепестков с выемкой
  g.fillStyle = '#fbd9e1';
  for (let k = 0; k < 5; k++) {
    g.rotate(TAU / 5); g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(-r * 0.62, -r * 0.3, -r * 0.55, -r * 0.95, -r * 0.14, -r);
    g.lineTo(0, -r * 0.82); g.lineTo(r * 0.14, -r);
    g.bezierCurveTo(r * 0.55, -r * 0.95, r * 0.62, -r * 0.3, 0, 0); g.fill();
  }
  g.fillStyle = '#e8869e'; g.beginPath(); g.arc(0, 0, r * 0.24, 0, TAU); g.fill();
  g.fillStyle = '#ffd36b';
  for (let k = 0; k < 5; k++) { const a = (k + 0.5) * TAU / 5; g.beginPath(); g.arc(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34, r * 0.07, 0, TAU); g.fill(); }
}
function ginkgo(g, R, col) {   // веер с выемкой посередине, жилки от черешка
  g.fillStyle = col; g.beginPath(); g.moveTo(0, 0);
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, a = -Math.PI / 2 + (u - 0.5) * 2.1, k = R * (1 - 0.3 * Math.exp(-(((u - 0.5) / 0.04) ** 2))) * (1 + 0.025 * Math.sin(u * 50));
    g.lineTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(90,60,0,.2)'; g.lineWidth = 0.8; g.beginPath();
  for (let i = 1; i < 14; i++) { const a = -Math.PI / 2 + (i / 14 - 0.5) * 2; g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9); }
  g.stroke();
  g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(3, R * 0.35, -2, R * 0.7); g.stroke();
}
function maple(g, R, col) {   // семь острых лопастей с зубчиками, средняя длиннее
  g.fillStyle = col; g.beginPath();
  for (let i = 0; i <= 140; i++) {
    const u = i / 140, phi = (u - 0.5) * 5.4, q = u * 7, f = q - Math.floor(q) - 0.5, len = 1 - 0.35 * Math.abs(Math.min(6, q | 0) - 3) / 3;
    const r = R * (0.4 + 0.6 * len * (1 - Math.abs(2 * f)) ** 1.1) * (1 + 0.05 * Math.sin(i * 2.6));
    g.lineTo(Math.sin(phi) * r, -Math.cos(phi) * r);
  }
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,240,220,.35)'; g.lineWidth = 1; g.beginPath();
  for (let k = 0; k < 7; k++) { const phi = ((k + 0.5) / 7 - 0.5) * 5.4, len = 1 - 0.35 * Math.abs(k - 3) / 3; g.moveTo(0, 0); g.lineTo(Math.sin(phi) * R * len * 0.85, -Math.cos(phi) * R * len * 0.85); }
  g.stroke();
  g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(4, R * 0.4, 2, R * 0.75); g.stroke();
}
function blade(g, L, w, col, vein) {   // лист от черешка (0, 0) к кончику (0, −L)
  g.fillStyle = col; g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(w, -L * 0.12, w * 0.9, -L * 0.6, 0, -L); g.bezierCurveTo(-w * 0.9, -L * 0.6, -w, -L * 0.12, 0, 0); g.fill();
  g.strokeStyle = vein; g.lineWidth = 0.9; g.beginPath(); g.moveTo(0, -L * 0.04); g.lineTo(0, -L * 0.93); g.stroke();
}
function sky(g, list) {   // сверху вниз по всему листу
  const l = g.createLinearGradient(0, 0, 0, g.canvas.height); list.forEach((c, i) => l.addColorStop(i / (list.length - 1), c)); fill(g, l);
}
function koi(g, L, body, spot, r) {   // карп сверху: голова вправо, тело изогнуто, хвост и плавники полупрозрачные
  const w = L * 0.15, spine = u => [L * (0.5 - u), Math.sin(u * 4.2) * L * 0.07], half = u => w * Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)) ** 0.75 * (1 - 0.35 * u);
  g.globalAlpha = 0.75; g.fillStyle = body;
  const [tx, ty] = spine(0.97); g.beginPath(); g.moveTo(tx + 6, ty); g.quadraticCurveTo(tx - L * 0.12, ty - L * 0.04, tx - L * 0.27, ty - L * 0.13); g.quadraticCurveTo(tx - L * 0.17, ty, tx - L * 0.25, ty + L * 0.12); g.quadraticCurveTo(tx - L * 0.1, ty + L * 0.05, tx + 6, ty); g.fill();
  for (const s of [-1, 1]) for (const [u, k] of [[0.3, 1], [0.62, 0.6]]) { const [x, y] = spine(u), h = half(u) * 0.8; g.beginPath(); g.moveTo(x + L * 0.05 * k, y + s * h); g.quadraticCurveTo(x - L * 0.02, y + s * (h + L * 0.13 * k), x - L * 0.12 * k, y + s * (h + L * 0.12 * k)); g.quadraticCurveTo(x - L * 0.08 * k, y + s * h, x - L * 0.05 * k, y + s * h * 0.8); g.fill(); }
  g.globalAlpha = 1; g.beginPath();
  for (let i = 0; i <= 30; i++) { const [x, y] = spine(i / 30); g.lineTo(x, y - half(i / 30)); } for (let i = 30; i >= 0; i--) { const [x, y] = spine(i / 30); g.lineTo(x, y + half(i / 30)); }
  g.closePath(); g.fill(); g.save(); g.clip(); g.fillStyle = spot;
  for (const u of [0.1, 0.36, 0.63, 0.86]) { const [x, y] = spine(u + r() * 0.05); g.beginPath(); g.ellipse(x, y + (r() - 0.5) * w, L * (0.07 + r() * 0.04), w * (0.6 + r() * 0.35), r() * 2, 0, TAU); g.fill(); }
  g.restore(); g.strokeStyle = 'rgba(16,30,60,.28)'; g.lineWidth = 1.6; g.beginPath(); for (let i = 5; i <= 27; i++) g.lineTo(...spine(i / 30)); g.stroke();
  g.fillStyle = '#1b2440'; for (const s of [-1, 1]) { g.beginPath(); g.arc(L * 0.42, s * w * 0.42, L * 0.014, 0, TAU); g.fill(); }
}
function paperCrane(g, k) {   // бумажный журавлик в полёте: грани трёх оттенков
  for (const [col, ...p] of [['#d9dcef', [0.1, 0.12], [-0.12, -0.78], [-0.42, 0.1]], ['#e9e6f3', [0.3, 0.02], [0.98, -0.5], [0.86, -0.36], [0.24, 0.24]], ['#cfcfe6', [0.98, -0.5], [1.2, -0.3], [0.88, -0.38]], ['#e3e2f1', [-0.3, 0.02], [-1.05, -0.32], [-0.24, 0.22]], ['#ffffff', [0.36, 0.06], [0, 0.42], [-0.36, 0.06], [0, -0.06]], ['#f4f1fa', [0.3, 0.04], [0.3, -0.95], [-0.22, 0.06]]]) {
    g.fillStyle = col; g.beginPath(); for (const [x, y] of p) g.lineTo(x * k, y * k); g.closePath(); g.fill();
  }
}
// снежинка Коха: треугольник, каждое ребро 4 раза заменено на ребро с зубцом наружу
let KOCH = [0, 1, 2].map(k => [Math.sin(k * TAU / 3), -Math.cos(k * TAU / 3)]);
for (let it = 0; it < 4; it++) KOCH = KOCH.flatMap((a, i, P) => {
  const b = P[(i + 1) % P.length], d = [(b[0] - a[0]) / 3, (b[1] - a[1]) / 3], p = [a[0] + d[0], a[1] + d[1]], c = 0.5, s = -Math.sqrt(3) / 2;
  return [a, p, [p[0] + d[0] * c - d[1] * s, p[1] + d[0] * s + d[1] * c], [a[0] + 2 * d[0], a[1] + 2 * d[1]]];
});

export const GROUPS = ['Классика', 'Япония', 'Градиенты', 'Листья', 'Фракталы'];
export const PAPERS = [
  // ---------- классика ----------
  { id: 'red', name: 'Красная', group: 0, color: '#d9534f', solid: WHITE },
  { id: 'teal', name: 'Бирюза', group: 0, color: '#3f8f80', solid: WHITE },
  { id: 'plum', name: 'Слива', group: 0, color: '#7a3577', solid: WHITE },
  { id: 'ink', name: 'Тушь', group: 0, color: '#2b2a33', solid: WHITE },
  { id: 'stripes', name: 'Полоски', group: 0, color: '#cd7a87', solid: '#3f8f80', tile: tile(256, 256, 2.5, g => {
    fill(g, '#cd7a87'); g.fillStyle = '#ffe9dc';
    for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 26, 256);
  }) },
  { id: 'dots', name: 'Горошек', group: 0, color: '#3f8f80', solid: '#f3b5a8', tile: tile(256, 256, 2.5, g => {
    fill(g, '#3f8f80'); g.fillStyle = '#ffe9dc';
    around(g, () => { for (const [x, y] of [[32, 32], [160, 32], [96, 96], [224, 96], [32, 160], [160, 160], [96, 224], [224, 224]]) { g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill(); } });
  }) },
  { id: 'check', name: 'Клетка', group: 0, color: '#fff3ea', solid: '#cd7a87', tile: tile(256, 256, 2.5, g => {
    fill(g, '#fff3ea'); g.fillStyle = 'rgba(205,122,135,.55)';
    for (let x = 0; x < 256; x += 64) { g.fillRect(x, 0, 32, 256); g.fillRect(0, x, 256, 32); }
  }) },
  { id: 'stars', name: 'Звёзды', group: 0, color: '#22315a', solid: '#ffd36b', tile: tile(256, 256, 2.5, g => {
    fill(g, '#22315a'); g.fillStyle = '#ffd36b';
    const star = (x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = k % 2 ? r * 0.35 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.fill(); };
    around(g, () => { for (const [x, y, r] of [[40, 50, 16], [170, 30, 10], [120, 130, 18], [230, 170, 12], [50, 210, 11], [200, 240, 15]]) star(x, y, r); });
  }) },
  // ---------- Япония ----------
  { id: 'waves', name: 'Волны', group: 1, color: '#2d4f7a', solid: '#c8553d', tile: tile(256, 256, 2.5, g => {   // сэйгайха: ряды полукругов, каждый ряд поверх
    fill(g, '#2d4f7a');
    for (let j = -2; j < 10; j++) for (let i = -1; i < 3; i++) {
      const x = i * 128 + (j % 2 ? 64 : 0), y = j * 32;
      for (let r = 64, k = 0; r > 4; r -= 12, k++) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = k % 2 ? '#2d4f7a' : '#e9f0f6'; g.fill(); }
    }
  }) },
  { id: 'asanoha', name: 'Асаноха', group: 1, color: '#c5475b', solid: '#3c2a5a', tile: tile(112, 194, 6, g => {   // асаноха: треугольная решётка, из углов — к центру
    fill(g, '#c5475b'); g.strokeStyle = '#fbe9e4'; g.lineWidth = 2; g.lineCap = 'round';
    const s = 112, h = s * Math.sqrt(3) / 2, P = (i, j) => [i * s + (j & 1) * s / 2, j * h];
    g.beginPath();
    for (let j = -1; j < 3; j++) for (let i = -1; i < 2; i++) {
      const tris = j & 1 ? [[P(i, j), P(i + 1, j), P(i + 1, j + 1)], [P(i, j + 1), P(i + 1, j + 1), P(i, j)]] : [[P(i, j), P(i + 1, j), P(i, j + 1)], [P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)]];
      for (const t of tris) {
        const c = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
        for (let k = 0; k < 3; k++) { g.moveTo(...t[k]); g.lineTo(...t[(k + 1) % 3]); g.moveTo(...t[k]); g.lineTo(...c); }
      }
    }
    g.stroke();
  }) },
  { id: 'sakura', name: 'Сакура', group: 1, color: '#27325e', solid: '#f3b5c4', tile: tile(256, 256, 2.5, (g, W, H) => {
    fill(g, '#27325e'); const r = rng(3);
    const fl = scatter(3, W, H, r).map(([x, y]) => [x, y, 16 + r() * 14, r() * TAU]), pe = scatter(3, W, H, r).map(([x, y]) => [x, y, 5 + r() * 3, r() * TAU]);
    around(g, () => {
      g.fillStyle = '#f3b5c4';
      for (const [x, y, s, a] of pe) { g.beginPath(); g.ellipse(x, y, s, s * 0.55, a, 0, TAU); g.fill(); }
      for (const [x, y, s, a] of fl) { g.save(); g.translate(x, y); g.rotate(a); blossom(g, s); g.restore(); }
    });
  }) },
  { id: 'shippo', name: 'Кольца', group: 1, color: '#b8322a', solid: '#e8c26a', tile: tile(256, 256, 3, g => {   // сиппо: каждый круг проходит через центры соседей
    fill(g, '#b8322a');
    const R = 64 * Math.SQRT2;
    for (const [w, col] of [[5, '#e8c26a'], [1.5, '#b8322a']]) {
      g.lineWidth = w; g.strokeStyle = col; g.beginPath();
      for (let i = -2; i <= 6; i++) for (let j = -2; j <= 6; j++) if ((i + j) % 2 === 0) { g.moveTo(i * 64 + R, j * 64); g.arc(i * 64, j * 64, R, 0, TAU); }
      g.stroke();
    }
    g.fillStyle = '#e8c26a';
    for (let i = -1; i <= 5; i++) for (let j = -1; j <= 5; j++) if ((i + j) % 2) { g.save(); g.translate(i * 64, j * 64); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
  }) },
  { id: 'kikko', name: 'Соты', group: 1, color: '#2e6b5e', solid: '#e9b949', tile: tile(168, 194, 5, g => {   // кикко, панцирь черепахи: соты с двойной каймой
    fill(g, '#2e6b5e');
    const a = 56, h = a * Math.sqrt(3), C = [];
    for (let c = -1; c <= 3; c++) for (let r = -1; r <= 3; r++) C.push([c * 1.5 * a, r * h + (c & 1) * h / 2]);
    g.strokeStyle = g.fillStyle = '#e8d9a8';
    for (const [k, w] of [[1, 3], [0.74, 1.5]]) {
      g.lineWidth = w; g.beginPath();
      for (const [x, y] of C) { g.moveTo(x + a * k, y); for (let s = 1; s <= 6; s++) g.lineTo(x + a * k * Math.cos(s * TAU / 6), y + a * k * Math.sin(s * TAU / 6)); }
      g.stroke();
    }
    for (const [x, y] of C) for (let s = 0; s < 3; s++) { const b = s * TAU / 3 - Math.PI / 2; g.beginPath(); g.ellipse(x + Math.cos(b) * 7, y + Math.sin(b) * 7, 7, 4, b, 0, TAU); g.fill(); }
  }) },
  { id: 'yagasuri', name: 'Стрелы', group: 1, color: '#5b2c6f', solid: '#e9a395', tile: tile(128, 128, 6, g => {   // ягасури: оперение стрел, соседний столбец сдвинут на полшага
    for (let c = 0; c < 2; c++) for (let n = -3; n < 5; n++) {
      const x = c * 64, y = n * 32 + c * 32;
      g.fillStyle = (n + 4) % 2 ? '#f3e9dc' : '#5b2c6f';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 32, y + 22); g.lineTo(x + 64, y); g.lineTo(x + 64, y + 32); g.lineTo(x + 32, y + 54); g.lineTo(x, y + 32); g.closePath(); g.fill();
    }
  }) },
  // ---------- градиенты: одна картинка на весь лист, цвета идут по кругу — у длинных листов шва не видно ----------
  { id: 'sunset', name: 'Закат', group: 2, color: '#e2705f', solid: '#ffe3b8', tile: tile(768, 768, 1, (g, W, H) => {   // сэйгайха тонкой линией по закату
    sky(g, ['#3b2566', '#8a3a7c', '#e2705f', '#ffc46b', '#e2705f', '#8a3a7c', '#3b2566']);
    g.lineWidth = 2.2;
    for (let j = 0; j < 26; j++) for (let i = -1; i < 9; i++) {   // ряд закрывает низ прошлого: дуги, а не круги
      const x = i * 96 + (j % 2 ? 48 : 0), y = j * 32 - 16;
      for (const r of [44, 33, 22, 11]) { g.beginPath(); g.arc(x, y, r, Math.PI * (r > 40 ? 1.12 : 1.2), Math.PI * (r > 40 ? 1.88 : 1.8)); g.strokeStyle = `rgba(255,240,214,${r > 40 ? 0.75 : 0.45})`; g.stroke(); }
    }
  }) },
  { id: 'koi', name: 'Карпы', group: 2, color: '#1f6f86', solid: '#f0785a', tile: tile(768, 768, 1, (g, W, H) => {
    sky(g, ['#7fd0c0', '#2f93a0', '#1f5f86', '#1c2f66', '#1f5f86', '#2f93a0', '#7fd0c0']); const r = rng(12);
    around(g, () => { g.strokeStyle = 'rgba(233,250,246,.38)'; g.lineWidth = 2; for (const [x, y, k] of [[150, 560, 4], [590, 180, 4], [420, 690, 3], [250, 90, 3], [700, 520, 3]]) for (let i = 1; i <= k; i++) { g.beginPath(); g.ellipse(x, y, i * 24, i * 17, 0, 0, TAU); g.stroke(); } });
    for (const [x, y, a, L, c] of [[180, 200, 0.5, 150, '#f0653f'], [560, 330, 2.5, 170, '#f7efe4'], [240, 480, -0.7, 160, '#f7efe4'], [600, 620, 0.2, 150, '#f0653f'], [430, 90, 3.6, 120, '#f2b84b'], [60, 690, 1.2, 120, '#f2b84b']]) around(g, () => { g.translate(x, y); g.rotate(a); koi(g, L, c, c === '#f7efe4' ? '#e8512f' : '#fff3e2', r); });
  }) },
  { id: 'cranes', name: 'Журавли', group: 2, color: '#b48fc9', solid: '#3f6f8a', tile: tile(768, 768, 1, (g, W, H) => {
    sky(g, ['#ffd9b0', '#f7a8a8', '#b48fc9', '#6f8fd0', '#b48fc9', '#f7a8a8', '#ffd9b0']);
    around(g, () => { g.fillStyle = 'rgba(255,255,255,.28)'; for (const [x, y, w] of [[120, 330, 150], [520, 120, 190], [640, 470, 160], [300, 640, 200]]) for (const [dx, dy, k] of [[0, 0, 1], [-0.3, 13, 0.7], [0.28, 26, 0.8]]) { g.beginPath(); g.roundRect(x + dx * w - w * k / 2, y + dy, w * k, 9, 5); g.fill(); } });
    for (const [x, y, a, k] of [[140, 160, -0.2, 62], [420, 250, 0.1, 78], [660, 90, -0.35, 54], [250, 440, 0.05, 70], [560, 560, -0.15, 84], [110, 640, -0.3, 58], [390, 730, 0.12, 54], [700, 330, 0.2, 50]]) around(g, () => { g.translate(x, y); g.rotate(a); paperCrane(g, k); });
  }) },
  // ---------- листья ----------
  { id: 'ginkgo', name: 'Гинкго', group: 3, color: '#1f4d45', solid: '#e9b949', tile: tile(256, 256, 2.5, (g, W, H) => {
    fill(g, '#1f4d45'); const r = rng(5);
    const lv = scatter(3, W, H, r).map(([x, y]) => [x, y, r() * TAU, 26 + r() * 12, ['#f2c14e', '#e5a93b', '#c9c25a'][r() * 3 | 0]]);
    around(g, () => { for (const [x, y, a, R, col] of lv) { g.save(); g.translate(x, y); g.rotate(a); ginkgo(g, R, col); g.restore(); } });
  }) },
  { id: 'momiji', name: 'Клён', group: 3, color: '#f5ecd7', solid: '#b8322a', tile: tile(256, 256, 2, (g, W, H) => {
    fill(g, '#f5ecd7'); const r = rng(6);
    const lv = scatter(3, W, H, r).map(([x, y]) => [x, y, r() * TAU, 30 + r() * 10, ['#c8402f', '#e2703a', '#d9a23a', '#b23a48'][r() * 4 | 0]]);
    around(g, () => { for (const [x, y, a, R, col] of lv) { g.save(); g.translate(x, y); g.rotate(a); maple(g, R, col); g.restore(); } });
  }) },
  { id: 'sasa', name: 'Бамбук', group: 3, color: '#e4edd3', solid: '#3d6b45', tile: tile(256, 256, 2, (g, W, H) => {   // стебли с коленцами, у коленец — веточки с листьями
    fill(g, '#e4edd3'); const r = rng(7);
    const stalks = [[52, 11], [178, 9]].map(([x, w]) => ({ x, w, nodes: [0, 1, 2, 3].map(k => ({ y: k * 64 + 20 + r() * 20, side: (k + (x > 128)) % 2 ? 1 : -1, leaves: [0, 1, 2].map(() => [0.35 + r() * 0.5, 44 + r() * 26]) })) }));
    around(g, () => {
      for (const { x, w, nodes } of stalks) {
        g.fillStyle = '#7fa65a'; g.fillRect(x - w / 2, -2, w, H + 4);
        g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x - w / 2 + 2, -2, 2, H + 4);
        for (const { y, side, leaves } of nodes) {
          g.fillStyle = '#56803f'; g.fillRect(x - w / 2 - 1, y - 2, w + 2, 4);
          g.strokeStyle = '#56803f'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * 26, y - 10); g.stroke();
          leaves.forEach(([a, L], k) => { g.save(); g.translate(x + side * (10 + k * 8), y - 4 - k * 3); g.rotate(side * (Math.PI / 2 + a * (k - 0.6))); blade(g, L, L * 0.14, ['#2f6b3a', '#4f8f4a', '#3d7a45'][k], 'rgba(255,255,255,.3)'); g.restore(); });
        }
      }
    });
  }) },
  { id: 'eucalyptus', name: 'Эвкалипт', group: 3, color: '#f2efe6', solid: '#6f9a87', tile: tile(256, 256, 2, (g, W, H) => {   // веточки с круглыми листьями
    fill(g, '#f2efe6'); const r = rng(9);
    const sp = scatter(2, W, H, r).map(([x, y]) => [x, y, r() * TAU, (r() - 0.5) * 60, Array.from({ length: 8 }, () => ['#7fa894', '#5d8a76', '#9dbfac'][r() * 3 | 0])]);
    around(g, () => {
      for (const [x, y, a, bend, cols] of sp) {
        g.save(); g.translate(x, y); g.rotate(a);
        const P = t => [bend * 4 * t * (1 - t), 60 - 120 * t];
        g.strokeStyle = '#8a7f6a'; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i <= 20; i++) g.lineTo(...P(i / 20)); g.stroke();
        cols.forEach((col, i) => {
          const t = 0.08 + i * 0.12, [px, py] = P(t), rr = 16 * (1 - 0.5 * t), sd = i % 2 ? 1 : -1;
          g.fillStyle = col; g.beginPath(); g.ellipse(px + sd * rr * 0.95, py, rr, rr * 0.85, 0, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(px, py); g.lineTo(px + sd * rr * 1.7, py); g.stroke();
        });
        g.restore();
      }
    });
  }) },
  { id: 'foliage', name: 'Листва', group: 3, color: '#1e3b2b', solid: '#86b86a', tile: tile(256, 256, 2, (g, W, H) => {   // крупные листья внахлёст
    fill(g, '#1e3b2b'); const r = rng(13);
    const lv = scatter(5, W, H, r).map(([x, y]) => [x, y, r() * TAU, 40 + r() * 28, ['#3f7d4e', '#5a9a5c', '#86b86a', '#2f6146', '#6fa86a'][r() * 5 | 0]]);
    around(g, () => {
      for (const [x, y, a, L, col] of lv) {
        g.save(); g.translate(x, y); g.rotate(a); blade(g, L, L * 0.32, col, 'rgba(255,255,255,.35)');
        g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 0.7; g.beginPath();
        for (let t = 0.18; t < 0.85; t += 0.13) for (const sd of [-1, 1]) { g.moveTo(0, -L * t); g.quadraticCurveTo(sd * L * 0.1, -L * (t + 0.05), sd * L * 0.18, -L * (t + 0.12)); }
        g.stroke(); g.restore();
      }
    });
  }) },
  // ---------- фракталы ----------
  { id: 'julia', name: 'Жюлиа', group: 4, color: '#2b1850', solid: '#ffddcb', tile: tile(768, 768, 1, g => {   // множество Жюлиа, c = −0,7269 + 0,1889i, вдоль диагонали листа
    const col = ramp(['#100b27', '#331541', '#732d72', '#cd7a87', '#f3b5a8', '#ffddcb', '#fff3ea']), M = 200, inside = hex('#53315a');
    pixels(g, (x, y) => {
      let zr = (x + y) * 0.95, zi = (y - x) * 0.95, n = 0;
      while (n < M && zr * zr + zi * zi < 256) { const t = zr * zr - zi * zi - 0.7269; zi = 2 * zr * zi + 0.1889; zr = t; n++; }
      return n === M ? inside : col(((n + 1 - Math.log2(0.5 * Math.log(zr * zr + zi * zi))) / M) ** 0.42);
    });
  }) },
  { id: 'newton', name: 'Ньютон', group: 4, color: '#22315a', solid: '#22315a', tile: tile(768, 768, 1, g => {   // бассейны метода Ньютона для z⁴ = 1: симметрия квадрата
    const roots = [[1, 0], [0, 1], [-1, 0], [0, -1]], cols = ['#3f8f80', '#cd7a87', '#e9b949', '#a95a86'].map(hex), night = hex('#100b27');
    pixels(g, (x, y) => {
      let zr = x * 1.7, zi = y * 1.7;
      for (let n = 0; n < 60; n++) {
        const r2 = zr * zr - zi * zi, i2 = 2 * zr * zi, r3 = r2 * zr - i2 * zi, i3 = r2 * zi + i2 * zr, r4 = r2 * r2 - i2 * i2, i4 = 2 * r2 * i2;
        const dr = 4 * r3, di = 4 * i3, den = dr * dr + di * di || 1e-12;
        zr -= ((r4 - 1) * dr + i4 * di) / den; zi -= (i4 * dr - (r4 - 1) * di) / den;
        for (let k = 0; k < 4; k++) if ((zr - roots[k][0]) ** 2 + (zi - roots[k][1]) ** 2 < 1e-4) { const s = (1 - Math.min(0.75, n / 24)) * (n % 2 ? 0.88 : 1); return cols[k].map((v, i) => v * s + night[i] * (1 - s)); }
      }
      return night;
    });
  }) },
  { id: 'dragon', name: 'Дракон', group: 4, color: '#22315a', solid: '#cd7a87', tile: tile(768, 768, 1, (g, W) => {   // четыре кривые дракона из одной точки
    fill(g, '#22315a');
    const N = 1 << 11, D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const curves = [0, 1, 2, 3].map(q => { let x = 0, y = 0, d = q; const p = [[0, 0]]; for (let i = 1; i <= N; i++) { x += D[d][0]; y += D[d][1]; p.push([x, y]); d = (d + ((((i & -i) << 1) & i) ? 3 : 1)) & 3; } return p; });
    const all = curves.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = W * 1.08 / Math.max(x1 - x0, y1 - y0);
    g.lineWidth = k * 0.55; g.lineJoin = g.lineCap = 'round';
    curves.forEach((p, i) => {
      g.strokeStyle = ['#ffddcb', '#cd7a87', '#86c1a3', '#e9b949'][i]; g.beginPath();
      for (const [x, y] of p) g.lineTo(W / 2 + (x - (x0 + x1) / 2) * k, W / 2 + (y - (y0 + y1) / 2) * k);
      g.stroke();
    });
  }) },
  { id: 'carpet', name: 'Ковёр', group: 4, color: '#5b2c6f', solid: '#3f8f80', tile: tile(243, 243, 2, g => {   // ковёр Серпинского до клетки в пиксель
    fill(g, '#5b2c6f');
    const cols = ['#ffddcb', '#f3b5a8', '#cd7a87', '#a95a86', '#e9a395'];
    const hole = (x, y, s, l) => {
      if (s < 3) return;
      const t = s / 3; g.fillStyle = cols[l]; g.fillRect(x + t, y + t, t, t);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) hole(x + i * t, y + j * t, t, l + 1);
    };
    hole(0, 0, 243, 0);
  }) },
  { id: 'koch', name: 'Снежинки', group: 4, color: '#2d4f7a', solid: '#d8e6f3', tile: tile(256, 256, 2, (g, W, H) => {   // снежинки Коха
    fill(g, '#2d4f7a'); const r = rng(17);
    const fl = scatter(3, W, H, r).map(([x, y]) => [x, y, 16 + r() * 22, r() * TAU]);
    const flake = (x, y, s, a, col) => { g.fillStyle = col; g.beginPath(); for (const [px, py] of KOCH) g.lineTo(x + (px * Math.cos(a) - py * Math.sin(a)) * s, y + (px * Math.sin(a) + py * Math.cos(a)) * s); g.fill(); };
    around(g, () => { for (const [x, y, s, a] of fl) { flake(x, y, s, a, '#e9f0f6'); flake(x, y, s * 0.6, a + Math.PI / 3, '#a9c4e0'); flake(x, y, s * 0.3, a, '#e9f0f6'); } });
  }) },
  { id: 'fern', name: 'Папоротник', group: 4, color: '#f1efe2', solid: '#2f5d3a', tile: tile(256, 256, 2, (g, W, H) => {   // папоротник Барнсли, точки по модулю плитки
    const r = rng(19), acc = new Float32Array(W * H * 4), dark = hex('#2f5d3a'), light = hex('#8cbf6a'), ground = hex('#f1efe2');
    for (const [cx, cy, a, s] of [[30, 250, -0.4, 24], [175, 150, 0.55, 20], [110, 40, 2.7, 16]]) {
      let x = 0, y = 0;
      for (let i = 0; i < 70000; i++) {
        const p = r(), t = x;
        if (p < 0.01) { x = 0; y = 0.16 * y; } else if (p < 0.86) { x = 0.85 * t + 0.04 * y; y = -0.04 * t + 0.85 * y + 1.6; } else if (p < 0.93) { x = 0.2 * t - 0.26 * y; y = 0.23 * t + 0.22 * y + 1.6; } else { x = -0.15 * t + 0.28 * y; y = 0.26 * t + 0.24 * y + 0.44; }
        const X = Math.round(cx + (x * Math.cos(a) + y * Math.sin(a)) * s), Y = Math.round(cy + (x * Math.sin(a) - y * Math.cos(a)) * s);
        const k = (((Y % H) + H) % H * W + ((X % W) + W) % W) * 4, f = y / 10;
        for (let c = 0; c < 3; c++) acc[k + c] += dark[c] + (light[c] - dark[c]) * f;
        acc[k + 3]++;
      }
    }
    const img = g.createImageData(W, H), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = acc[i + 3], al = Math.min(1, n * 0.45);
      for (let c = 0; c < 3; c++) d[i + c] = ground[c] * (1 - al) + (n ? acc[i + c] / n : 0) * al;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }) },
];
// Три листа на выбор перед уровнем: задуманный для него и два случайных с рисунком, из разных групп. Стол розовый: лист,
// у которого лицо или изнанка близки к нему, пропадает — таких не предлагаем.
const DESK = hex('#e9a395'), seenOn = c => Math.hypot(...hex(c).map((v, k) => v - DESK[k])) > 60;
export const bright = PAPERS.filter(p => p.tile && seenOn(p.color) && seenOn(p.solid));
export function threeOf(own) {
  const out = [own];
  while (out.length < 3) { const p = bright[Math.random() * bright.length | 0]; if (!out.some(q => q === p || (q.tile && q.group === p.group))) out.push(p); }
  return out.sort(() => Math.random() - 0.5);
}
export const paperById = id => PAPERS.find(p => p.id === id) || PAPERS[0];

// Узор для 2D-холста в координатах листа: плитка повёрнута на 45°, как на 3D-листе (uv = ((x+y), (y−x))·UVK, сдвиг на
// полплитки — у картинки на весь лист середина листа в середине картинки).
export function patternIn(g, paper, UVK, axis = false) {   // axis — лист лежит ровно, а не ромбом
  if (!paper.tile) return paper.color;
  const t = paper.tile(), r = t.per / 2.5, k = 1 / (2 * UVK * r * t.width), e = t.height / t.width;
  const p = g.createPattern(t, 'repeat');
  p.setTransform(new DOMMatrix(axis ? [2 * k, 0, 0, 2 * k, -k * t.width, -k * t.height] : [k, k, -k, k, 0.5 / r * (e - 1) / (2 * UVK), -0.5 / r * (e + 1) / (2 * UVK)]));
  return p;
}

// Обложка: лист рисунком вверх, нижний правый угол загнут — видна ровная сторона.
const covers = new Map();
export function cover(pp, n = 120) {
  const key = pp.id + n;
  if (covers.has(key)) return covers.get(key);
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), k = n * 0.36;
  g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(n, 0); g.lineTo(n, n - k); g.lineTo(n - k, n); g.lineTo(0, n); g.clip();
  if (pp.tile) { const t = pp.tile(), s = n / (t.per * t.width), p = g.createPattern(t, 'repeat'); p.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); g.fillStyle = p; } else g.fillStyle = pp.color;
  g.fillRect(0, 0, n, n); g.restore();
  const flap = () => { g.beginPath(); g.moveTo(n, n - k); g.lineTo(n - k, n - k); g.lineTo(n - k, n); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(16,11,39,.45)'; g.shadowBlur = n * 0.05; g.shadowOffsetX = g.shadowOffsetY = -n * 0.015;
  flap(); g.fillStyle = pp.solid; g.fill(); g.restore();
  const sh = g.createLinearGradient(n - k, n - k, n - k / 2, n - k / 2);
  sh.addColorStop(0, 'rgba(255,255,255,.22)'); sh.addColorStop(1, 'rgba(0,0,0,.1)');
  flap(); g.fillStyle = sh; g.fill();
  covers.set(key, c);
  return c;
}
