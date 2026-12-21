// Бумага на выбор перед складыванием: однотонная или с рисунком. Рисунок — бесшовная плитка 256×256 на цветной стороне
// листа; плитки ровно по краям квадрата (UVK в table.js), в 2D-картинках та же раскладка (patternIn).
const S = 256;
const tile = draw => {
  let c = null;
  return () => {
    if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'); draw(g);
    const img = g.getImageData(0, 0, S, S), d = img.data;   // волокна: лёгкий шум яркости
    for (let i = 0; i < d.length; i += 4) { const k = 0.96 + Math.random() * 0.06; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    g.putImageData(img, 0, 0);
    return c;
  };
};
const fill = (g, col) => { g.fillStyle = col; g.fillRect(0, 0, S, S); };
// круг, повторённый со сдвигами на плитку: у края плитки рисунок продолжается с другой стороны
const wrap = (g, f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.save(); g.translate(dx, dy); f(); g.restore(); } };

export const PAPERS = [
  { id: 'red', name: 'Красная', color: '#d9534f' },
  { id: 'teal', name: 'Бирюза', color: '#3f8f80' },
  { id: 'plum', name: 'Слива', color: '#7a3577' },
  { id: 'stripes', name: 'Полоски', tile: tile(g => {
    fill(g, '#cd7a87'); g.fillStyle = '#ffe9dc';
    for (let x = 0; x < S; x += 64) g.fillRect(x, 0, 26, S);
  }) },
  { id: 'dots', name: 'Горошек', tile: tile(g => {
    fill(g, '#3f8f80'); g.fillStyle = '#ffe9dc';
    wrap(g, () => { for (const [x, y] of [[32, 32], [160, 32], [96, 96], [224, 96], [32, 160], [160, 160], [96, 224], [224, 224]]) { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); } });
  }) },
  { id: 'check', name: 'Клетка', tile: tile(g => {
    fill(g, '#fff3ea'); g.fillStyle = 'rgba(205,122,135,.55)';
    for (let x = 0; x < S; x += 64) { g.fillRect(x, 0, 32, S); g.fillRect(0, x, S, 32); }
  }) },
  { id: 'waves', name: 'Волны', tile: tile(g => {   // сэйгайха: ряды полукругов, каждый следующий ряд — поверх
    fill(g, '#2d4f7a');
    const R = 64;
    for (let j = -2; j < 10; j++) for (let i = -1; i < 3; i++) {
      const x = i * 2 * R + (j % 2 ? R : 0), y = j * R / 2;
      for (let r = R, k = 0; r > 4; r -= 12, k++) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = k % 2 ? '#2d4f7a' : '#e9f0f6'; g.fill(); }
    }
  }) },
  { id: 'stars', name: 'Звёзды', tile: tile(g => {
    fill(g, '#22315a'); g.fillStyle = '#ffd36b';
    const star = (x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = k % 2 ? r * 0.35 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.fill(); };
    wrap(g, () => { for (const [x, y, r] of [[40, 50, 16], [170, 30, 10], [120, 130, 18], [230, 170, 12], [50, 210, 11], [200, 240, 15]]) star(x, y, r); });
  }) },
];
export const paperById = id => PAPERS.find(p => p.id === id) || PAPERS[0];

// Узор для 2D-холста в координатах листа: плитка повёрнута на 45°, как на 3D-листе (uv = ((x+y), (y−x))·UVK).
export function patternIn(g, paper, UVK) {
  if (!paper.tile) return paper.color;
  const p = g.createPattern(paper.tile(), 'repeat'), k = 1 / (2 * S * UVK);
  p.setTransform(new DOMMatrix([k, k, -k, k, 0, 0]));
  return p;
}
