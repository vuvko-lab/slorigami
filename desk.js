// Оригами на столе — украшения, в уровнях их нет: шар кусудама из 30 модулей Сонобе, «самоцвет» из трёх таких же и витая
// башня Креслинга. Всё посчитано как у настоящих: модуль Сонобе накрывает ребро двумя прямоугольными равнобедренными
// треугольниками, башня — лист, сложенный по ярусам одинаковых треугольников.
import * as THREE from 'three';
import { paperById } from './papers.js';

const sub = (a, b) => a.map((v, i) => v - b[i]), len = v => Math.hypot(...v), mix = (...p) => p[0].map((_, i) => p.reduce((s, q) => s + q[i], 0) / p.length);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Треугольники { p: три точки, uv: где они на листе, c: номер бумаги } и линии складок → группа
function build(tris, lines, papers) {
  const g = new THREE.Group();
  papers.forEach((pp, c) => {
    const T = tris.filter(t => t.c === c).flatMap(t => [t, { p: [...t.p].reverse(), uv: [...t.uv].reverse() }]), geo = new THREE.BufferGeometry(), tile = pp.tile?.();
    if (!T.length) return;   // у каждой грани есть изнанка со своей нормалью: у DoubleSide нормаль одна, и внутри башни тень ложилась не туда
    geo.setAttribute('position', new THREE.Float32BufferAttribute(T.flatMap(t => t.p.flat()), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(T.flatMap(t => t.uv.flat()), 2));
    geo.computeVertexNormals();
    let map = null;
    if (tile) { map = new THREE.CanvasTexture(tile); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.repeat.set(0.7, 0.7 * tile.width / tile.height); }
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : pp.color, map, roughness: 0.9, flatShading: true }));
    m.castShadow = m.receiveShadow = true; g.add(m);
  });
  const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(lines.flat(2), 3));
  g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#331541', transparent: true, opacity: 0.35 })));
  return g;
}

// Модули Сонобе на многограннике из треугольников: на каждой грани — пирамидка с прямыми углами при вершине, две её
// соседки через ребро — один модуль, одного цвета. Цвета — чтобы в каждой пирамидке сошлись три разных.
function sonobe(V, F, R, papers) {
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`), E = [...new Set(F.flatMap(f => f.map((a, i) => key(a, f[(i + 1) % 3]))))], col = {};
  const sides = F.map(f => f.map((a, i) => key(a, f[(i + 1) % 3])));
  const paint = i => i === E.length || [0, 1, 2].some(k => {   // перебор с возвратом
    const c = (k + i) % 3;
    if (sides.some(s => s.includes(E[i]) && s.some(e => e !== E[i] && col[e] === c))) return false;
    col[E[i]] = c; if (paint(i + 1)) return true; delete col[E[i]]; return false;
  });
  paint(0);
  const e = len(sub(V[F[0][0]], V[F[0][1]])), h = e * Math.sqrt(1 / 6), tris = [], lines = [];   // боковое ребро e/√2 → высота e·√(1/2 − 1/3)
  F.forEach((f, k) => {
    const P = f.map(i => V[i]), m = mix(...P); let n = cross(sub(P[1], P[0]), sub(P[2], P[0])); n = n.map(v => v / len(n));
    const top = m.map((v, i) => v + n[i] * h);
    P.forEach((a, i) => {
      const b = P[(i + 1) % 3], c = col[sides[k][i]], u = e / 2;
      tris.push({ p: [a, b, top], uv: f[i] < f[(i + 1) % 3] ? [[0, 0], [2 * u, 0], [u, u]] : [[2 * u, 0], [0, 0], [u, -u]], c });   // соседняя половина модуля — по другую сторону общего ребра того же листа: рисунок через сгиб идёт дальше
      lines.push([a, top], [a, b], [top, mix(a, b)]);   // рёбра, перегиб модуля и щель кармана, куда входит соседний
    });
  });
  const g = build(tris, lines, papers), size = Math.max(...tris.flatMap(t => t.p.map(len)));
  g.scale.setScalar(R / size);
  return g;
}
const PHI = (1 + Math.sqrt(5)) / 2;
function ball(R, papers) {   // звёздчатый икосаэдр, 30 модулей
  const V = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
  const F = [];
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) if ([[a, b], [b, c], [a, c]].every(([i, j]) => Math.abs(len(sub(V[i], V[j])) - 2) < 1e-6)) F.push(dot(cross(sub(V[b], V[a]), sub(V[c], V[a])), V[a]) > 0 ? [a, b, c] : [a, c, b]);
  const g = sonobe(V, F, R, papers), o = new THREE.Group();
  g.quaternion.setFromUnitVectors(new THREE.Vector3(...V[0]).normalize(), new THREE.Vector3(0, 0, -1));   // стоит на пяти остриях
  o.add(g); return ground(o);
}
function jewel(R, papers) {   // «самоцвет»: три модуля, две пирамидки основаниями друг к другу
  const V = [0, 1, 2].map(i => [Math.cos(i * 2 * Math.PI / 3), Math.sin(i * 2 * Math.PI / 3), 0]), o = new THREE.Group(), g = sonobe(V, [[0, 1, 2], [0, 2, 1]], R, papers);
  const v = V.map(p => new THREE.Vector3(...p)), top = new THREE.Vector3(0, 0, Math.sqrt(3 / 6)), n = v[1].clone().sub(v[0]).cross(top.clone().sub(v[0])).normalize();
  if (n.dot(v[0]) < 0) n.negate();   // наружу
  g.quaternion.setFromUnitVectors(n, new THREE.Vector3(0, 0, -1));   // лежит на грани
  o.add(g); return ground(o);
}
// Башня Креслинга: n-угольные ярусы, каждый повёрнут на turn против прошлого, следующий — в другую сторону
function kresling(n, R, H, floors, turn, papers) {
  const ring = [], tris = [], lines = []; let a = 0;
  for (let k = 0; k <= floors; k++) { ring.push(Array.from({ length: n }, (_, i) => [R * Math.cos(a + i * 2 * Math.PI / n), R * Math.sin(a + i * 2 * Math.PI / n), k * H / floors])); a += (k % 2 ? -1 : 1) * turn; }
  const w = 2 * R * Math.sin(Math.PI / n), hh = H / floors;
  for (let k = 0; k < floors; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = ring[k][i], B = ring[k][j], C = ring[k + 1][i], D = ring[k + 1][j], s = k % 2;
    const uv = [[i * w, k * hh], [(i + 1) * w, k * hh], [i * w, (k + 1) * hh], [(i + 1) * w, (k + 1) * hh]];
    // диагональ — по длинной стороне закрутки: она у складки-«долины», сосед — «гора»
    const T = s ? [[A, B, D, 0, 1, 3], [A, D, C, 0, 3, 2]] : [[A, B, C, 0, 1, 2], [B, D, C, 1, 3, 2]];
    T.forEach(([p, q, r, x, y, z], m) => tris.push({ p: [p, q, r], uv: [uv[x], uv[y], uv[z]], c: m }));
    lines.push([A, B], [A, C], s ? [A, D] : [B, C]); if (k === floors - 1) lines.push([C, D]);
  }
  return build(tris, lines, papers);
}
function ground(o) { o.children[0].position.z -= new THREE.Box3().setFromObject(o, true).min.z; return o; }   // true — по самим точкам: габарит повёрнутого габарита больше фигурки, и она висела над столом

const P = (...ids) => ids.map(paperById);
// → [группа на место чашки, группа на место кактуса]: начало координат — точка на столе
export function deskOrigami() {
  const a = new THREE.Group(), b = new THREE.Group();
  const s = ball(0.46, P('red', 'waves', 'teal')); s.rotation.z = 0.35; a.add(s);
  const t = kresling(6, 0.24, 0.62, 4, Math.PI / 6, [{ color: '#ffddcb' }, { color: '#569082' }]); t.position.set(-0.08, 0.1, 0); t.rotation.z = 0.2; b.add(t);
  const j = jewel(0.17, [{ color: '#e9b949' }, { color: '#ffddcb' }, ...P('red')]); j.position.set(0.2, -0.34, 0); j.rotation.z = 0.7; b.add(j);
  return [a, b];
}
