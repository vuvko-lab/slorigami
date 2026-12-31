// 3D-стол: лист бумаги на коврике, подсказка сгиба, перевод мыши в координаты стола.
import { smooth } from './look.js';
import { deskOrigami } from './desk.js';
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { line, bbox, stackHeight, THICK, LAYER, mesh, creaseAngles, stiff, guide, anglesAt, levels, standing, stacks, ownersIn, rim, ap, fan } from './paper.js';
import { fromMesh, setTargets, step as simStep, resample } from './sim.js';
import { soften, refine, ease, tick as softTick, grab, pack } from './soft.js';

// Узор на бумаге — ровно по краям квадрата листа (лист лежит ромбом): uv = ((x+y), (y−x))·UVK, 2,5 плитки на сторону.
export const UVK = 1.25;
const ACCENT = '#732d72';

export function noiseTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 238 + Math.random() * 17;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// коврик для резки пиксель-артом: клетка 64×64 текселя, крапинки по одному текселю
const matTex = {};   // обе текстуры стола: вид меняют на ходу
const matTexture = () => (smooth ? matTex.smooth ??= terrazzo() : matTex.pixel ??= pixelMat());
function pixelMat() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e9a395'; g.fillRect(0, 0, 64, 64);
  const dots = ['#f3b5a8', '#d38f88', '#ffddcb'];
  for (let i = 0; i < 70; i++) { g.fillStyle = dots[i % 3]; g.fillRect(Math.random() * 64 | 0, Math.random() * 64 | 0, 1, 1); }
  g.fillStyle = '#d4877f'; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(48, 48); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return t;
}

// гладкий вид: терраццо, как стена у прототипа, — неровные крошки трёх цветов, без клетки. Бесшовно: крошка у края рисуется и с другой стороны
function terrazzo() {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), cols = ['#f8c6b8', '#d9938b', '#ffddcb'];
  g.fillStyle = '#eda99b'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 620; i++) {
    const x = Math.random() * N, y = Math.random() * N, r = 1.6 + Math.random() ** 2 * 5, a = Math.random() * 7, n = 4 + (Math.random() * 3 | 0);
    const q = Array.from({ length: n }, (_, k) => { const b = a + k / n * 2 * Math.PI, d = r * (0.6 + Math.random() * 0.6); return [Math.cos(b) * d, Math.sin(b) * d * 0.75]; });
    g.fillStyle = cols[i % 3];
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      if (x + dx < -9 || x + dx > N + 9 || y + dy < -9 || y + dy > N + 9) continue;
      g.beginPath(); for (const p of q) g.lineTo(x + dx + p[0], y + dy + p[1]); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 20); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Вещи на столе за краями листа: карандаши, стопка бумаги и сложенные оригами (desk.js).
// Каждая вещь — своя группа: arrange ставит их по углам экрана, чтобы не лежали на листе и доске.
function props() {
  const g = new THREE.Group(), M = color => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85 });
  const add = (geo, color, [x, y, z], [rx, ry, rz] = [Math.PI / 2, 0, 0], to = g) => {
    const m = new THREE.Mesh(geo, M(color)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; to.add(m); return m;
  };
  // карандаши: шестигранник и заточка — один конус, разрезанный на дерево и грифель: у грифеля та же толщина и тот же наклон граней
  [[-2.5, -0.6, 0.3, '#e9b949'], [-2.18, -0.72, 0.15, '#569082']].forEach(([x, y, a, col]) => {   // рядом, не друг в друге
    const p = new THREE.Group(); p.position.set(x, y, 0.043); p.rotation.z = a; g.add(p);   // лежит на грани, а не на ребре
    add(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), col, [0, 0, 0], [0, Math.PI / 6, 0], p);
    add(new THREE.CylinderGeometry(0.018, 0.05, 0.128, 6), '#e8c9a0', [0, 0.614, 0], [0, Math.PI / 6, 0], p);
    add(new THREE.ConeGeometry(0.018, 0.072, 6), '#331541', [0, 0.714, 0], [0, Math.PI / 6, 0], p);
    add(new THREE.CylinderGeometry(0.052, 0.052, 0.1, 6), '#cd7a87', [0, -0.6, 0], [0, Math.PI / 6, 0], p);
  });
  // стопка бумаги для следующих фигурок
  ['#569082', '#ffddcb', '#cd7a87', '#e9b949', '#732d72'].forEach((col, i) => add(new THREE.BoxGeometry(0.95, 0.95, 0.018), col, [-2.3, 1.3, 0.01 + i * 0.02], [0, 0, 0.5 + i * 0.13]));
  // по вещи на угол: шар кусудама, витая башня с самоцветом (desk.js), карандаши, стопка; at — где она стоит при поле [-2,3; -1,15]–[2,3; 1,15]
  const at = [[2.35, 1.15], [2.2, -1.0], [-2.4, -0.65], [-2.3, 1.3]], parts = at.map(() => new THREE.Group());
  for (const o of [...g.children]) {
    const p = o.position, k = at.reduce((b, q, i) => (Math.hypot(p.x - q[0], p.y - q[1]) < Math.hypot(p.x - at[b][0], p.y - at[b][1]) ? i : b), 0);
    p.x -= at[k][0]; p.y -= at[k][1]; parts[k].add(o);
  }
  g.add(...parts); deskOrigami().forEach((o, i) => parts[i].add(o));
  // box — поле с листом и доской, view — что видно на экране (оба [x0, y0, x1, y1]). Вещь встаёт в свой угол экрана,
  // если там она не на поле (сбоку или сверху от него есть место), иначе — за угол поля, наполовину за край экрана.
  // Без поля (в «Свободно» вид крутится) — на свои места вокруг листа.
  const R = [0.5, 0.42, 0.6, 0.7];   // радиус вещи: шар, башня, карандаши, стопка
  g.arrange = (box, view) => at.forEach(([x, y], i) => {
    if (!box) return parts[i].position.set(x, y, 0);
    const r = R[i], sx = x > 0, sy = y > 0, px = sx ? view[2] - r : view[0] + r, py = sy ? view[3] - r : view[1] + r;
    const free = (sx ? px - r >= box[2] : px + r <= box[0]) || (sy ? py - r >= box[3] : py + r <= box[1]);
    parts[i].position.set(free ? px : sx ? box[2] + r : box[0] - r, free ? py : sy ? box[3] + r : box[1] - r, 0);
  });
  g.arrange(null); g.stack = parts[3];
  return g;
}

// Ретро только у фона (стол с вещами, доски полки): он рисуется в маленькую текстуру — RETRO пикселей по высоте, целое число точек
// экрана на пиксель — и растягиваются крупными пикселями с дизерингом Байера и огрублённым цветом. Бумага и подсказки
// идут поверх в полном разрешении, а предметы закрывают их по глубине фона, нарисованной заново в полном разрешении.
export function makeRetro(renderer) {
  const RETRO = 270, LEVELS = 24;
  const rt = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tex: { value: rt.texture }, size: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tex; uniform vec2 size; varying vec2 vUv;
      float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
      float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
      void main() {
        vec4 c = texture2D(tex, vUv);
        vec3 s = sRGBTransferOETF(c).rgb;
        float d = bayer4(floor(vUv * size)) - 0.47;
        gl_FragColor = vec4(floor(s * ${LEVELS}.0 + d + 0.5) / ${LEVELS}.0, c.a);
      }`,
    depthTest: false, depthWrite: false,
  }));
  const postScene = new THREE.Scene(), postCam = new THREE.Camera(); postScene.add(post);
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  renderer.shadowMap.autoUpdate = false;   // тень считается один раз за кадр, в проходе фона, где бумага ещё отбрасывает тень
  function draw({ scene, camera, back, top, paper, mats, shade = true }) {   // back — фон, top — всё, что рисуется поверх в полном разрешении, paper — бумага с материалами mats, shade — пересчитать тень (тени от камеры не зависят)
    const seen = top.map(o => o.visible), bg = scene.background;
    const ink = on => { for (const m of mats.values()) m.colorWrite = m.depthWrite = on; };
    ink(false); top.forEach(o => { o.visible = false; });   // бумага невидима, но тень отбрасывает
    renderer.shadowMap.needsUpdate = shade;
    if (smooth) {   // гладкий вид: фон сразу на экран, вместе с глубиной; без буфера в видеопамяти — у части игроков стол выходил чёрным
      renderer.render(scene, camera); ink(true); renderer.autoClear = false; scene.background = null;
    } else {
      renderer.setRenderTarget(rt); renderer.render(scene, camera); ink(true);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
      renderer.autoClear = false; scene.background = null;
      paper.visible = false; scene.overrideMaterial = depthOnly; renderer.render(scene, camera);   // глубина фона
      scene.overrideMaterial = null; paper.visible = true;
    }
    top.forEach((o, i) => { o.visible = seen[i]; });
    const was = back.map(o => o.visible); back.forEach(o => { o.visible = false; });
    renderer.render(scene, camera);   // бумага и подсказки
    back.forEach((o, i) => { o.visible = was[i]; }); scene.background = bg; renderer.autoClear = true;
  }
  const resize = (w, h) => {
    const k = Math.max(1, Math.round(h / RETRO));
    rt.setSize(Math.ceil(w / k), Math.ceil(h / k)); post.material.uniforms.size.value.set(Math.ceil(w / k), Math.ceil(h / k));
  };
  return { draw, resize };
}

// плитка рисунка: per плиток на сторону листа (c.per из papers.js), середина листа — в середине плитки
const texs = new Map();
export const texOf = c => {
  if (!texs.has(c)) {
    const t = new THREE.CanvasTexture(c), r = (c.per ?? 2.5) / 2.5;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 16;
    t.repeat.set(r, r * c.width / c.height); t.offset.set(0.5, 0.5);
    texs.set(c, t);
  }
  return texs.get(c);
};
// Складки рисует сам материал: edge = 0 на ребре грани и 1 в её середине. Отдельные линии мигали бы вместе со слоями.
// Линия — полтора пикселя с каждой стороны ребра: тёмная на светлой бумаге, светлая на тёмной. Порог 0,25 — в просвете
// между листами (бирюза 0,22, полоски 0,28): на яркости самого листа шум волокон рвал бы линию в пунктир.
export const creaseInk = (heat, glow) => sh => {
  sh.uniforms.heat = heat; sh.uniforms.glow = glow;
  sh.vertexShader = 'attribute vec3 edge;\nattribute float hot;\nvarying vec3 vEdge;\nvarying float vHot;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEdge = edge; vHot = hot;');
  sh.fragmentShader = 'uniform float heat;\nuniform float glow;\nvarying vec3 vEdge;\nvarying float vHot;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * (vHot * heat + glow) * 0.55;`).replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.7), min(1.0, vHot * heat + glow) * 0.35);
vec3 toEdge = vEdge / max(fwidth(vEdge), 1e-6);
float ln = 1.0 - smoothstep(0.6, 1.6, min(toEdge.x, min(toEdge.y, toEdge.z)));
vec3 ink = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) > 0.25 ? diffuseColor.rgb * 0.4 : mix(diffuseColor.rgb, vec3(1.0), 0.45);
diffuseColor.rgb = mix(diffuseColor.rgb, ink, ln * 0.85);`);
};

// Общее у стола и полки: линии складок и нормали. ink(i, j) — рисовать ли ребро треугольника i напротив его вершины j.
export const inkEdges = (n, ink) => { const e = new Float32Array(n * 9).fill(1); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if (ink(i, j)) for (let k = 0; k < 3; k++) if (k !== j) e[i * 9 + k * 3 + j] = 0; return e; };
export function neighbours(m) {   // грань по ту сторону каждого ребра, undefined — край листа
  const left = new Map(); for (const [a, b, c, f] of m.tris) { left.set(a + ',' + b, f); left.set(b + ',' + c, f); left.set(c + ',' + a, f); }
  return m.tris.flatMap(([a, b, c]) => [left.get(c + ',' + b), left.get(a + ',' + c), left.get(b + ',' + a)]);
}
// Положения x — в геометрию: у каждого треугольника свои углы; нормаль вершины — средняя по треугольникам её грани:
// внутри грани гладко, на складке — излом
const slots = new WeakMap();
export function skin(geo, m, x) {
  if (!slots.has(m)) { const at = new Map(), sl = Int32Array.from(m.tris.flatMap(t => t.slice(0, 3).map(v => { const k = v + ',' + t[3]; if (!at.has(k)) at.set(k, at.size); return at.get(k); }))); slots.set(m, { sl, ns: new Float64Array(at.size * 3) }); }
  const { sl, ns } = slots.get(m), pos = geo.getAttribute('position'), nrm = geo.getAttribute('normal').array, a = pos.array;
  m.tris.forEach((tr, i) => { for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) a[i * 9 + k * 3 + j] = x[tr[k] * 3 + j]; });
  ns.fill(0);
  for (let i = 0; i < sl.length; i += 3) {
    const o = i * 3, u = [a[o + 3] - a[o], a[o + 4] - a[o + 1], a[o + 5] - a[o + 2]], w = [a[o + 6] - a[o], a[o + 7] - a[o + 1], a[o + 8] - a[o + 2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) ns[sl[i + k] * 3 + j] += n[j];
  }
  for (let i = 0; i < sl.length; i++) {
    const q = sl[i] * 3, L = Math.hypot(ns[q], ns[q + 1], ns[q + 2]) || 1;
    for (let j = 0; j < 3; j++) nrm[i * 3 + j] = ns[q + j] / L;
  }
  pos.needsUpdate = geo.getAttribute('normal').needsUpdate = true; geo.computeBoundingSphere();
}

// Гвоздик: точка раскладки → место на сетке. Верхний слой под точкой (выше всех на сетке сейчас), его треугольник и
// веса вершин; up — куда смотрит лицо этой грани. under — снизу: нижний слой, лицом вниз. Слои лежат почти вплотную, порядок им даёт сдвиг глубины (matFor).
export function pinOf(fin, m, X, [x, y], under) {
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  let hit = null;
  for (const t of m.tris) {
    const f = fin.facets[t[3]], q = [0, 1, 2].map(k => ap(f.m, m.verts[t[k]])), d = cr(...q);
    if (Math.abs(d) < 1e-12) continue;
    const w = [0, cr(q[0], [x, y], q[2]) / d, cr(q[0], q[1], [x, y]) / d];
    if (w[1] < -1e-4 || w[2] < -1e-4 || w[1] + w[2] > 1 + 1e-4) continue;
    w[0] = 1 - w[1] - w[2];
    const k = under ? -1 : 1, z = k * w.reduce((a, q, j) => a + q * X[t[j] * 3 + 2], 0), l = k * f.layer;
    if (!hit || z > hit.z + 1e-5 || (z > hit.z - 1e-5 && l > hit.l)) hit = { z, l, v: t.slice(0, 3), w, up: k * Math.sign(d) };
  }
  return hit;
}
const faceZ = new THREE.Vector3(0, 0, 1), faceN = new THREE.Vector3(), faceT = new THREE.Vector3();
export function pinTo(o, e, x, lift) {   // поставить o на гвоздик e: на бумагу, по нормали, лицом наружу
  const [a, b, c] = e.v.map(v => v * 3);
  for (let j = 0; j < 3; j++) o.position.setComponent(j, e.w[0] * x[a + j] + e.w[1] * x[b + j] + e.w[2] * x[c + j]);
  faceN.set(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]).cross(faceT.set(x[c] - x[a], x[c + 1] - x[a + 1], x[c + 2] - x[a + 2])).normalize().multiplyScalar(e.up);
  o.position.addScaledVector(faceN, lift); o.quaternion.setFromUnitVectors(faceZ, faceN);
}
// сдвиг больше числа слоёв (у богомола 27), иначе верхний лист закрывает глаз
export const faceMat = new THREE.MeshBasicMaterial({ color: '#1d1d1d', polygonOffset: true, polygonOffsetFactor: -LAYER.slope * 60, polygonOffsetUnits: -LAYER.units * 60 }), faceGeo = new THREE.CircleGeometry(1, 18);

export function makeTable(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });   // alpha — снимок фигурки на полку без фона
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#100b27');
  const camera = new THREE.PerspectiveCamera(35, 1, LAYER.near, 60);
  camera.up.set(0, 0, 1); camera.position.set(0, -2.6, 4.6); camera.lookAt(0, 0, 0);
  const controls = new OrbitControls(camera, canvas);
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: null, TWO: null };   // два пальца — свои (fingers): сдвиг, щипок и поворот сразу
  controls.screenSpacePanning = false; controls.minDistance = 1.2; controls.maxDistance = 14;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;   // вид крутится во все стороны, но не под стол
  controls.enableDamping = true;

  scene.add(new THREE.HemisphereLight('#ffffff', '#6f8090', 1.5));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.position.set(-2, -3, 6); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 15 });   // поле с доской шире листа
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.006;   // грани почти вдоль света (башня, самоцвет) рябили полосами собственной тени
  scene.add(sun);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 1 }));
  mat.material.onBeforeCompile = sh => {   // вдали стол уходит в темноту фона: край не виден ни с высоты, ни когда камеру опустили к столу
    sh.uniforms.dark = { value: scene.background.clone() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 onMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nonMat = position.xy;')
      .replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', '0.0'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 onMat; uniform vec3 dark;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, dark, smoothstep(8.0, 26.0, length(onMat)));')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directionalLightShadow.shadowBias', '0.0004'));   // стол сам тени не отбрасывает: отступ, нужный бумаге от ряби, ему лишний — от него между вещью и её тенью светилась щель
  };
  mat.position.z = -0.02; mat.receiveShadow = true; scene.add(mat);
  const stuff = props(); stuff.position.z = mat.position.z; scene.add(stuff);   // вещи стоят на столе, а он ниже нуля: на нуле — лист

  const retro = makeRetro(renderer), draw = shade => retro.draw({ scene, camera, back: [mat, stuff], top: [hintG, axisG, spot, dot, ghostM, dotsG, board, overM], paper, mats, shade });   // доска с дыркой — в полном разрешении

  const fiber = noiseTexture();
  // Поделка: лист и всё, что нарисовано на нём (подсказка, точки, призрак), едут и крутятся по столу вместе.
  // Внутри — координаты листа (рецепта), снаружи — стол: PT = { x, y, a } — сдвиг и поворот (place).
  const piece = new THREE.Group(); piece.matrixAutoUpdate = false; scene.add(piece);
  const PT = { x: 0, y: 0, a: 0 };
  const paper = new THREE.Group(); piece.add(paper);
  const hintG = new THREE.Group(); hintG.renderOrder = 1; piece.add(hintG);   // подсказки — всегда поверх бумаги
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.035, 40), new THREE.MeshBasicMaterial({ color: ACCENT, depthTest: false }));
  dot.renderOrder = 1; dot.visible = false; piece.add(dot);
  const spot = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.052, 40), new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.55, depthTest: false }));   // сюда угол ляжет, если отпустить
  spot.renderOrder = 1; spot.visible = false; piece.add(spot);

  // Лист — одна сетка с общими вершинами (sim.js), порваться она не может. Рука ведёт лист по шагу движка (paper.guide),
  // на выворотах положение бумаги считает физика. Порядок совпавших слоёв — по уровню в стопке (paper.levels).
  const mats = new Map(), sides = [{ color: '#fff', map: fiber }, { color: '#fff', map: fiber }];   // лицо, изнанка
  // hot — треугольник в клапане, который сейчас гнётся (рука тянет или сгиб доигрывает): он теплеет и мерцает, как у
  // Андрея подсвечено то, что уедет. heat — общая для всех материалов сила мерцания.
  // glow — вспышка всей поделки разом (влезла в дырку), гаснет сама
  const heat = { value: 0 }, glow = { value: 0 }, inked = creaseInk(heat, glow);
  const matFor = (side, lvl) => {
    const k = side + ':' + lvl;
    if (!mats.has(k)) mats.set(k, Object.assign(new THREE.MeshStandardMaterial({
      map: sides[side].map, color: sides[side].color, side: side ? THREE.BackSide : THREE.FrontSide, roughness: 0.92,
      polygonOffset: true, polygonOffsetFactor: -LAYER.slope * lvl, polygonOffsetUnits: -LAYER.units * lvl,
    }), { onBeforeCompile: inked, userData: { lvl } }));
    return mats.get(k);
  };
  let P = null;   // { fin, m, S, geo, mesh, ang: WeakMap, pair: [prev, next], shown: состояние, по которому разложены слои }
  let faceSpec = null, faceAt = null;   // мордочка: точки в раскладке листа и где они на сетке (setFace)
  const pose = { prev: null, next: null, t: 1, dirty: true };

  // Новая основа сетки: fin — состояние со всеми складками, которые будут видны (рецепт целиком или текущий сгиб).
  // Позиции переносятся со старой сетки; at — состояние, в котором лист лежит, если сетки ещё не было.
  // colors: { front, back, tile?, axis? } — tile (холст-плитка узора) ложится на изнанку, цветную сторону листа;
  // axis — лист лежит ровно, а не ромбом (фигуры Андрея), узор идёт по осям
  function model(fin, colors, at = null) {
    sides[0].color = colors.front; sides[1] = colors.tile ? { color: '#fff', map: texOf(colors.tile) } : { color: colors.back, map: fiber };
    for (const [k, m] of mats) { m.color.set(sides[k[0]].color); m.map = sides[k[0]].map; }
    if (P && (P.fin === fin || un?.S.st === fin) && !at && (!P.soft || standTo)) return;   // фигурку расправляют — новая бумага позу не трогает
    un = null;
    const m = mesh(fin), S = fromMesh(m);
    if (P && !at) S.x.set(resample(P.m, P.S.x, m));
    else if (at) S.x.set(guide(at, fin, null, m));
    build(fin, m, S, colors.axis);
  }
  function build(fin, m, S, axis, soft = null) {
    const was = P?.fin.facets, T = m.tris.length;
    if (P) { paper.remove(P.mesh); P.geo.dispose(); }
    const geo = new THREE.BufferGeometry(), uv = m.tris.flatMap(t => t.slice(0, 3).flatMap(v => { const [x, y] = m.verts[v]; return axis ? [x * UVK, y * UVK] : [(x + y) * UVK, (y - x) * UVK]; }));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(T * 9), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geo.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(T * 9), 3));
    geo.setAttribute('hot', new THREE.BufferAttribute(new Float32Array(T * 3), 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(T * 9), 3));
    const pm = new THREE.Mesh(geo, []); pm.castShadow = true; paper.add(pm);
    P = { fin, m, S, geo, mesh: pm, ang: new WeakMap(), pair: [], shown: null, nb: neighbours(m), axis, soft };
    pose.dirty = true;
    if (faceSpec) { if (was === fin.facets) placeFace(); else setFace(null); }   // поза (уши отогнуты) — та же раскладка, мордочка остаётся
  }
  // Мордочка пса и кота — на самой бумаге. Кружок держится за треугольник сетки верхней грани (веса вершин), поэтому
  // едет с бумагой: фигурка встаёт, уши отгибаются, клапан расправляют руками. pts — [[x, y, r, снизу?]] в раскладке листа или null.
  const faceG = new THREE.Group();
  paper.add(faceG);
  function setFace(pts) {
    if (JSON.stringify(pts ?? null) === JSON.stringify(faceSpec)) return;   // та же мордочка — не выскакивает заново
    faceSpec = pts ?? null; placeFace();
  }
  function placeFace() {
    faceG.clear(); faceAt = null;
    if (!faceSpec || !P) return;
    faceAt = faceSpec.flatMap(([x, y, r, under]) => { const e = pinOf(P.fin, P.m, P.S.x, [x, y], under); return e ? [{ ...e, r, k: 0 }] : []; });
    for (const _ of faceAt) faceG.add(new THREE.Mesh(faceGeo, faceMat));
  }
  function movePins() {   // каждый кадр: мордочка и точки едут за бумагой; мордочка появляется с отскоком
    if (!P) return;
    faceG.position.z = dotsG.position.z = P.mesh.position.z;
    faceAt?.forEach((e, i) => {
      const o = faceG.children[i]; pinTo(o, e, P.S.x, 0.002);
      e.k = Math.min(1, e.k + 0.08); o.scale.setScalar(e.r * (1 + 0.35 * Math.sin(Math.PI * e.k)) * Math.min(1, e.k * 2));
    });
    for (const o of dotsG.children) if (o.userData.pin) { pinTo(o, o.userData.pin, P.S.x, 0.004); o.scale.setScalar(o.userData.k); }
  }
  let fanOn = true; const FAN = 0.026;   // на столько выглядывает каждый слой (сторона листа — около 1.4)
  const anglesOf = st => { if (!P.ang.has(st)) P.ang.set(st, creaseAngles(st, P.fin, P.m)); return P.ang.get(st); };

  // Куда вести лист: шаг prev → next на доле t (prev === next — лист лежит).
  function setPose(prev, next, t) {
    if (pose.prev === prev && pose.next === next && pose.t === t) return;
    Object.assign(pose, { prev, next, t, dirty: true });
  }

  // Разложить треугольники по уровням стопки st (у каждой стороны листа свой порядок) и отметить складки: край листа
  // или шов между гранями до или после шага — и согнутый, и уже разогнутый (след остаётся на бумаге).
  // Треугольник сетки — [середина грани, ребро a–b, грань]; nb — грань по ту сторону ребра.
  function regroup(st, lv = levels(st, P.fin)) {
    const geo = P.geo, idx = [], mm = [], edge = geo.getAttribute('edge'), own = P.pair.map(s => ownersIn(s, P.fin));
    geo.clearGroups();
    for (const side of [0, 1]) {
      const by = new Map();
      P.m.tris.forEach((t, i) => { const l = lv[t[3]][side]; if (!by.has(l)) by.set(l, []); by.get(l).push(i * 3, i * 3 + 1, i * 3 + 2); });
      for (const [l, list] of by) { geo.addGroup(idx.length, list.length, mm.length); mm.push(matFor(side, l)); idx.push(...list); }
    }
    geo.setIndex(idx); P.mesh.material = mm;
    edge.array.set(inkEdges(P.m.tris.length, (i, j) => { const f = P.m.tris[i][3], g = P.nb[i * 3 + j]; return g === undefined || own.some(o => o[f] !== o[g]); }));
    edge.needsUpdate = true;
  }

  // Сдвиг веера — вдоль самой бумаги: у поднятого клапана сдвиг по столу протыкал нижним слоем верхний (светлое пятно на
  // клапане). Нормаль вершины — сумма нормалей её треугольников; на складке, где они спорят, точка не сдвигается вовсе —
  // она в двух плоскостях сразу.
  function slide(y, x, fan) {
    const N = P.nrm ??= new Float64Array(x.length), K = P.nrmK ??= new Uint8Array(x.length / 3); N.fill(0); K.fill(0);
    for (const [a, b, c] of P.m.tris) {
      const A = a * 3, B = b * 3, C = c * 3, ux = x[B] - x[A], uy = x[B + 1] - x[A + 1], uz = x[B + 2] - x[A + 2], vx = x[C] - x[A], vy = x[C + 1] - x[A + 1], vz = x[C + 2] - x[A + 2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
      for (const v of [A, B, C]) { K[v / 3]++; for (let k = 0; k < 3; k++) N[v + k] += n[k] / l; }
    }
    for (let v = 0; v < x.length; v += 3) {
      const i = v / 1.5, fx = fan[i], fy = fan[i + 1]; if (!fx && !fy) continue;
      const l2 = N[v] ** 2 + N[v + 1] ** 2 + N[v + 2] ** 2, w = Math.min(1, (Math.sqrt(l2) / K[v / 3] - 0.98) * 50); if (w <= 0) continue;
      const d = (N[v] * fx + N[v + 1] * fy) / l2; y[v] += w * (fx - N[v] * d); y[v + 1] += w * (fy - N[v + 1] * d); y[v + 2] -= w * N[v + 2] * d;
    }
  }

  // Кадр физики: цели складок между prev и next по t, рука — поза движка на t.
  function simulate() {
    if (un) unroll();
    if (P?.soft) return relax();
    if (!P || !pose.next) return;
    const { prev, next, t } = pose, S = P.S;
    if (pose.dirty) {
      const from = prev === next ? next.folds.length : prev.folds.length;
      if (P.pair[0] !== prev || P.pair[1] !== next) {
        P.pair = [prev, next]; P.shown = null; S.stack = stacks(prev, next, P.fin, P.m);
        if (prev !== next) {   // в клапане — грани, которые этот шаг двигает; лист лёг — маска остаётся для вспышки
          const hot = P.geo.getAttribute('hot'), own = ownersIn(next, P.fin);
          P.m.tris.forEach(([, , , f], i) => hot.array.fill(own[f]?.hinges.some(h => h >= prev.folds.length) ? 1 : 0, i * 3, i * 3 + 3));
          hot.needsUpdate = true;
        }
      }
      const a0 = anglesOf(prev), a1 = anglesOf(next), mix = new Map();
      for (const [k, v] of a1) mix.set(k, a0.get(k) + (v - a0.get(k)) * t);
      setTargets(S, mix);
      S.guide = guide(next, P.fin, anglesAt(next, from, t, prev), P.m, from);
      const key = t < 0.5 ? prev : next;
      if (P.shown !== key) { P.shown = key; regroup(key); }
      // клапан в пути — светится; лёг (t дошло до 1) — вспыхивает и гаснет; вернулся недотянутым — гаснет сразу
      const hot = !un && t < 1 && prev !== next;   // ползунок листает — ничего не светится
      if (P.hotOn && !hot && (prev === next ? P.lastT : t) > 0.9) P.flash = 1;
      P.hotOn = hot; P.lastT = t; pose.dirty = false; P.still = 0;
    }
    // веер стопки (paper.fan): сдвиг каждой вершины на экране, физика о нём не знает. Лёг по-новому — слои доезжают плавно
    if (P.fanOf !== pose.prev || P.fanOn !== fanOn) {
      const f = fan(pose.prev), k = fanOn ? FAN : 0; P.fanTo = Float32Array.from(P.m.verts.flatMap(p => { const g = f.gap(p) * k; return [f.dir[0] * g, f.dir[1] * g]; }));
      P.fan ??= Float32Array.from(P.fanTo); P.fanOf = pose.prev; P.fanOn = fanOn; P.still = Math.min(P.still, 60);
    }
    if (P.still > 90 && !P.mix) return;   // лист улёгся — не считаем
    simStep(S, 1);
    let mv = 0; for (let i = 0; i < S.v.length; i++) mv = Math.max(mv, Math.abs(S.v[i]));
    P.still = mv < 1e-6 ? P.still + 1 : 0;
    const x = S.x, y = P.out ??= new Float64Array(x.length); y.set(x);
    for (let i = 0; i < P.fan.length; i += 2) { P.fan[i] += (P.fanTo[i] - P.fan[i]) * 0.25; P.fan[i + 1] += (P.fanTo[i + 1] - P.fan[i + 1]) * 0.25; }
    slide(y, x, P.fan);
    skin(P.geo, P.m, blend(y));
    // флап уходит под лист (гора, выворот, переворот) — рука приподнимает модель, сквозь стол бумага не идёт
    let low = 0; for (let i = 2; i < x.length; i += 3) low = Math.min(low, x[i]);
    P.mesh.position.z = -low;
  }

  // Готовая фигурка — мягкая бумага (soft.js): сама раскрывается по плану модели, а дальше её расправляет рука. Стоит она на
  // нижней точке, куда бы её ни отогнули; улеглась — не считаем.
  let made = null;   // мягкая модель, сделанная заранее (ready); годится один раз — решатель её двигает
  const ready = (st, last) => { if (!last) refine(mesh(st)); else if (made?.st !== st) made = soften(st); };   // два кадра: сетка, потом модель
  function loosen(st, S = made?.st === st ? made : soften(st)) {
    made = null;
    build(st, S.m, S, P.axis, S); P.pair = [st, st]; P.shown = st; regroup(st, S.opening === 1 ? standing(st, S.m, S.x) : undefined);
  }
  // Ползунок «лист — фигурка»: сгибы идут назад по одному, как их складывали (path — состояния от листа до фигурки), и снова
  // вперёд. Мягкая бумага (un.S) ждёт в той позе, в какой её оставили; at догоняет ползунок не быстрее, чем успевает лист.
  let un = null; const rest = new THREE.Vector3();
  function unfold(path, v, cam) {
    if (!un) {
      if (v >= 1 || !P?.soft) return;
      const S = P.soft, was = P, rigid = path.map(stiff), fin = rigid.at(-1), m = mesh(fin), hard = fromMesh(m); S.hand = null;
      hard.x.set(guide(fin, fin, null, m)); build(fin, m, hard, P.axis); P.mix = { x: resample(was.m, was.S.x, m), k: 0 };
      un = { S, path: rigid, at: rigid.length - 1, view: standTo ? [turn, spinning] : [0, false] };
    }
    un.want = Math.max(0, Math.min(1, v)) * (un.path.length - 1);
    if (v < 1 && standTo) { lieDown(); flyTo(cam); }
  }
  function unroll() {
    const n = un.path.length - 1, fast = Math.max(0.08, n / 150), d = un.want - un.at;
    un.at += Math.max(-fast, Math.min(fast, d)); if (Math.abs(un.want - un.at) < 1e-6) un.at = un.want;
    if (un.at === n && un.want === n) {   // снова фигурка: та же поза, что была
      const { S, view } = un, was = P; un = null; S.v.fill(0); S.calm = 0;
      build(S.st, S.m, S, P.axis, S); P.pair = [S.st, S.st]; P.shown = S.st; regroup(S.st, standing(S.st, S.m, S.x)); P.mix = { x: resample(was.m, was.S.x, S.m), k: 0 };
      return showcase(S.st, view[0], true, !view[1], true, S);
    }
    const i = Math.min(n - 1, Math.floor(un.at)); setPose(un.path[i], un.path[i + 1], un.at - i);
  }
  // смена сетки без скачка: рисуем между тем, где бумага была, и тем, где она теперь
  function blend(x) {
    const mix = P.mix; if (!mix) return x;
    mix.k = Math.min(1, mix.k + 0.06); if (mix.k === 1) { P.mix = null; return x; }
    const e = mix.k * mix.k * (3 - 2 * mix.k); return Float64Array.from(x, (q, i) => mix.x[i] + (q - mix.x[i]) * e);
  }
  function relax() {
    const S = P.soft;
    if (P.still > 40 && !S.hand && S.opening === 1 && !P.mix) return;
    const was = S.opening; softTick(S); skin(P.geo, P.m, blend(S.x));
    if ((was < 0.5 && S.opening >= 0.5) || (was < 1 && S.opening === 1)) regroup(P.fin, standing(P.fin, P.m, S.x));   // раскрылась — слоями остались только те, что лежат друг на друге
    let mv = 0, low = Infinity; for (const q of S.v) mv = Math.max(mv, Math.abs(q));
    for (let i = 0; i < S.x.length; i += 3) low = Math.min(low, S.x[i] * Math.sin(turn) + S.x[i + 1] * Math.cos(turn));
    foot += (low - foot) * 0.2; P.still = mv < 2e-5 && Math.abs(low - foot) < 1e-4 ? P.still + 1 : 0;
  }
  // Рука: взять бумагу под курсором, вести, отпустить. Луч от камеры — в координатах самой бумаги.
  const inv = new THREE.Matrix4(), rayO = new THREE.Vector3(), rayD = new THREE.Vector3();
  function hold(ev) {
    const h = P?.soft && pick(ev); if (!h) return false;
    grab(P.soft, h.t, h.w); spinning = false; drag(ev);
    return true;
  }
  function drag(ev) {
    if (!P?.soft?.hand) return;
    aim(ev); inv.copy(P.mesh.matrixWorld).invert(); rayO.copy(ray.ray.origin).applyMatrix4(inv); rayD.copy(ray.ray.direction).transformDirection(inv);
    P.soft.hand.o = rayO.toArray(); P.soft.hand.d = rayD.toArray();
  }
  function drop() { if (P?.soft) P.soft.hand = null; }

  // Подсказка: пунктир по линии сгиба и дуга-стрелка от «бери тут» к «клади сюда». lite — только кольцо «бери тут»;
  // 'coach' — ещё и кольцо «клади сюда» (коуч первых уровней).
  // Значки (кольцо, пунктир, точки, маркер) меряются в u: камера приблизила место — на экране они того же размера.
  let u = 1;
  function hint(st, s, lite = false) {
    for (const o of hintG.children) o.geometry?.dispose();
    hintG.clear();
    if (!st || !s || s.flip || !s.from) return;
    const ln = line(s.from, s.to), b = bbox(st), z = (stackHeight(st) + 2) * THICK + 0.004;
    const d = [-ln.n[1], ln.n[0]], p0 = [ln.n[0] * ln.c, ln.n[1] * ln.c];
    let lo = -Infinity, hi = Infinity;   // отрезок линии внутри рамки листа
    for (const k of [0, 1]) {
      const a = (b[k] - 0.08 - p0[k]) / d[k], c = (b[k + 2] + 0.08 - p0[k]) / d[k];
      if (Math.abs(d[k]) < 1e-9) continue;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    // невозможный сгиб — красная линия без стрелки; поза (крылья расправить) — стрелка без линии
    const col = s.bad ? '#ff3b30' : s.mountain ? '#e2574c' : '#2f7fd8', dashM = new THREE.MeshBasicMaterial({ color: col, depthTest: false });
    const ang = Math.atan2(d[1], d[0]);
    for (let t = lo; t < hi && !s.open && !lite; t += (s.mountain ? 0.13 : 0.1) * u) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry((s.mountain ? 0.07 : 0.06) * u, 0.018 * u), dashM);
      dash.position.set(p0[0] + d[0] * (t + 0.03 * u), p0[1] + d[1] * (t + 0.03 * u), z); dash.rotation.z = ang;
      hintG.add(dash);
      if (s.mountain) {
        const pt = new THREE.Mesh(new THREE.CircleGeometry(0.011 * u, 16), dashM);
        pt.position.set(p0[0] + d[0] * (t + 0.1 * u), p0[1] + d[1] * (t + 0.1 * u), z); hintG.add(pt);
      }
    }
    if (s.bad) return;
    // короткий шаг — низкая дуга и мельче кольцо с наконечником, иначе они больше самого хода и сливаются в петлю
    // в уровне камера смотрит сверху: дуга в перспективе гнулась бы вбок — стрелка прямая, лежит на бумаге
    const pts = [], L = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]), h = fit ? 0 : Math.min(0.35 * u, L / 2), sc = Math.max(0.45, Math.min(1, L / 0.35 / u)) * u;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      pts.push(new THREE.Vector3(s.from[0] + (s.to[0] - s.from[0]) * t, s.from[1] + (s.to[1] - s.from[1]) * t, z + Math.sin(Math.PI * t) * h * (s.mountain ? -0.4 : 1)));
    }
    const curve = new THREE.CatmullRomCurve3(pts), end = curve.getPoint(1), tan = curve.getTangent(1), grab = new THREE.Group();
    for (const [color, w] of [['#ffffff', 0.012], [ACCENT, 0]]) {   // белая подложка, сверху акцент
      // transparent — в один проход с доской и после неё: без теста глубины стрелка глубину не пишет, и доска легла бы сверху
      const arrM = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }), o = w ? 0 : 1;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, (0.014 + w) * sc, 12), arrM), head = new THREE.Mesh(new THREE.ConeGeometry((0.045 + w * 1.6) * sc, (0.12 + w * 2) * sc, 32), arrM);
      head.position.copy(end); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      const ring = new THREE.Mesh(new THREE.RingGeometry((0.05 - w) * sc, (0.078 + w) * sc, 64), arrM);
      for (const x of [tube, head, ring]) x.renderOrder = 1 + o;
      grab.add(ring); if (!lite) hintG.add(tube, head);
    }
    grab.position.set(s.from[0], s.from[1], z); grab.name = 'grab';
    hintG.add(grab);
    if (lite === 'coach') { const put = grab.clone(); put.position.set(s.to[0], s.to[1], z); put.name = 'put'; hintG.add(put); }
  }

  // Призрак сгиба (как у Андрея): то, что сдвинется, подкрашено, где ляжет — светлое пятно с пунктирной каймой и кольцо
  // в точке, куда класть угол. Холст по рамке пятна лежит плоско над стопкой: поверх бумаги, под стрелкой.
  const G = 2048, gc = Object.assign(document.createElement('canvas'), { width: G, height: G }), gtex = new THREE.CanvasTexture(gc);
  gtex.colorSpace = THREE.SRGBColorSpace; gtex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ghostM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: gtex, transparent: true, depthTest: false, depthWrite: false }));
  ghostM.renderOrder = 0.5; ghostM.visible = false; piece.add(ghostM);
  function ghost(st, g) {   // g = { from: [многоугольник], to: [многоугольник], at: точка } в мире, или null
    ghostM.visible = !!(st && g?.to.length);
    if (!ghostM.visible) return;
    const all = [...g.from, ...g.to].flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const S = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 0.2, cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const c = gc.getContext('2d'), k = G / S, P = p => [(p[0] - cx + S / 2) * k, (cy + S / 2 - p[1]) * k];
    const path = polys => { c.beginPath(); for (const q of polys) { q.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(p))); c.closePath(); } };
    c.clearRect(0, 0, G, G); c.lineCap = c.lineJoin = 'round';
    path(g.from); c.fillStyle = 'rgba(115,45,114,.22)'; c.fill();
    path(g.to); c.fillStyle = 'rgba(255,240,228,.32)'; c.fill();
    const edges = rim(g.to);
    c.setLineDash([k * 0.05 * u, k * 0.035 * u]);
    for (const [w, col] of [[k * 0.032 * u, '#fff'], [k * 0.016 * u, ACCENT]]) {
      c.lineWidth = w; c.strokeStyle = col; c.beginPath();
      for (const [a, b] of edges) { c.moveTo(...P(a)); c.lineTo(...P(b)); }
      c.stroke();
    }
    c.setLineDash([]);
    if (g.at) for (const [w, col] of [[k * 0.034 * u, '#fff'], [k * 0.017 * u, ACCENT]]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.arc(...P(g.at), k * 0.055 * u, 0, 7); c.stroke(); }
    gtex.needsUpdate = true;
    ghostM.scale.set(S, S, 1); ghostM.position.set(cx, cy, (stackHeight(st) + 2) * THICK + 0.003);
  }
  // точки на углах и серединах рёбер — куда липнет рука («Свободно»)
  const dotsG = new THREE.Group(); piece.add(dotsG);
  const dotGeo = [new THREE.CircleGeometry(0.024, 32), new THREE.CircleGeometry(0.016, 32)];
  const dotMat = ['#100b27', '#ffffff', ACCENT, '#ffffff'].map(color => new THREE.MeshBasicMaterial({ color, depthTest: false }));
  let calling = false;   // точки зовут: здесь сработает «Внутрь» или «Раскрыть»
  function dots(st, pts, dim = false, call = false) {
    calling = call;   // dim — подсказка на экране: точки бледнеют, чтобы не спорить с ней
    dotsG.clear();
    for (const m of dotMat) { m.transparent = dim; m.opacity = dim ? 0.3 : 1; m.needsUpdate = true; }
    if (!st) return;
    const z = (stackHeight(st) + 2) * THICK + 0.003, on = P?.fin === st;   // лист в 3D изогнут — точка садится на бумагу (гвоздик), а не висит над ней
    for (const p of pts) {   // в тесноте точка мельче, чтобы не закрыть бумагу: не больше трети расстояния до соседней
      const near = Math.min(...pts.map(q => q === p ? Infinity : Math.hypot(q[0] - p[0], q[1] - p[1])));
      const k = Math.max(0.3, Math.min(1, near / 3 / 0.024 / u)) * u, pin = on && pinOf(P.fin, P.m, P.S.x, p);
      for (const i of [0, 1]) { const o = new THREE.Mesh(dotGeo[i], dotMat[call ? i + 2 : i]); o.position.set(p[0], p[1], z); o.scale.setScalar(k); o.renderOrder = 1 + i; o.userData = { pin, k }; dotsG.add(o); }
    }
  }

  // Листы, разбросанные по столу вокруг рабочего («Свободно»): часть ретро-фона, как чашка. list — [{ st, colors, at: [x, y, угол] }]
  const looseG = new THREE.Group(); stuff.add(looseG);
  // Выпуклый лист с тонкой тёмной каймой: розовая бумага сливалась со столом. Кайма — полоски того же листа, а не плоскость поверх: мерцать нечему
  function rimmed(poly, w = 0.016) {
    const n = poly.length, turn = Math.sign(poly.reduce((s, [x, y], k) => { const [u, v] = poly[(k + 1) % n]; return s + x * v - u * y; }, 0)), P = turn < 0 ? [...poly].reverse() : poly;   // против часовой: лицом вверх
    const dir = P.map(([x, y], k) => { const [u, v] = P[(k + 1) % n], l = Math.hypot(u - x, v - y); return [(u - x) / l, (v - y) / l]; });
    const In = P.map(([x, y], k) => { const a = dir[(k + n - 1) % n], b = dir[k], q = w / (1 + a[0] * b[0] + a[1] * b[1]); return [x - (a[1] + b[1]) * q, y + (a[0] + b[0]) * q]; });
    const pos = [], col = [], tri = (c, ...ps) => ps.forEach(([x, y]) => { pos.push(x, y, 0); col.push(...c); });
    P.forEach((a, k) => { const j = (k + 1) % n; tri([0.3, 0.16, 0.26], a, P[j], In[j]); tri([0.3, 0.16, 0.26], a, In[j], In[k]); if (k > 0 && k < n - 1) tri([1, 1, 1], In[0], In[k], In[j]); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals(); return geo;
  }
  function scatter(list) {
    for (const o of looseG.children) { o.geometry.dispose(); o.material.dispose(); }
    looseG.clear();
    list?.forEach(({ st, colors, at }, i) => {
      const geo = rimmed(st.facets[0].poly), p = geo.getAttribute('position'), uv = [];
      for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k); uv.push(...(colors.axis ? [x * UVK, y * UVK] : [(x + y) * UVK, (y - x) * UVK])); }
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, ...(colors.tile ? { map: texOf(colors.tile) } : { color: colors.back }) }));
      m.position.set(at[0], at[1], 0.004 + i * 0.002); m.rotation.z = at[2]; m.receiveShadow = m.castShadow = true; m.userData.loose = i; looseG.add(m);
    });
  }
  function pickLoose(ev) {   // номер листа под курсором, 'stack' — стопка, null — пустой стол или другая вещь
    aim(ev);
    const h = ray.intersectObject(stuff, true)[0]?.object;
    return h?.userData.loose ?? (h?.parent === stuff.stack ? 'stack' : null);
  }

  // Доска с вырезом цели (как стена с дыркой у Андрея): лежит рядом с листом и к столу привязана намертво.
  // polys — выпуклые многоугольники выреза на столе или null. Холст: тень доски на столе, сама доска, в вырезе —
  // тёмное дно с тенью от верхнего края и светлой фаской у нижнего. Многоугольники красятся по одному: у
  // отражённых граней обход обратный, и общий путь с nonzero вырезал бы дыры в дырке.
  const boardC = document.createElement('canvas'), boardT = new THREE.CanvasTexture(boardC);
  boardT.colorSpace = THREE.SRGBColorSpace; boardT.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: boardT, transparent: true, roughness: 1 }));
  board.receiveShadow = true; board.visible = false; board.position.z = -0.003; scene.add(board);
  const BM = 0.32;   // поле доски вокруг выреза
  function hole(polys, bm = BM, art = null) {   // bm — поле доски; на телефоне уже, чтобы доска не налезала на лист; art(g, P, k) — рисунок цели в дырке
    board.visible = !!polys;
    if (!polys) return;
    const q = polys.flat(), pad = 0.1, x0 = Math.min(...q.map(p => p[0])) - bm - pad, x1 = Math.max(...q.map(p => p[0])) + bm + pad;
    const y0 = Math.min(...q.map(p => p[1])) - bm - pad, y1 = Math.max(...q.map(p => p[1])) + bm + pad, k = Math.min(400, 2048 / Math.max(x1 - x0, y1 - y0));
    const W = Math.round((x1 - x0) * k), H = Math.round((y1 - y0) * k), P = p => [(p[0] - x0) * k, (y1 - p[1]) * k];
    // three.js выделяет память текстуры один раз, по первому размеру, и дальше только дописывает в неё: доска другого
    // размера легла бы в угол старой (на экране — две доски, дырка не там, где её проверяет игра). Новый размер — новая текстура.
    if (W !== boardC.width || H !== boardC.height) { boardT.dispose(); boardC.width = W; boardC.height = H; }
    const layer = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
    const mask = layer(), mg = mask.getContext('2d');
    for (const poly of polys) { mg.beginPath(); poly.forEach((p, i) => mg[i ? 'lineTo' : 'moveTo'](...P(p))); mg.closePath(); mg.fill(); }
    const out = layer(), og = out.getContext('2d');   // всё, кроме выреза
    og.fillRect(0, 0, W, H); og.globalCompositeOperation = 'destination-out'; og.drawImage(mask, 0, 0);
    const pit = layer(), pg = pit.getContext('2d'), grad = pg.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#331541'); grad.addColorStop(1, '#100b27'); pg.fillStyle = grad; pg.fillRect(0, 0, W, H);
    if (art) { pg.save(); art(pg, P, k); pg.restore(); }   // под тенью края: рисунок лежит на дне
    for (const [col, blur, dy] of [['rgba(16,11,39,.9)', 0.07, 0.035], ['rgba(255,221,203,.55)', 0.004, -0.007]]) {
      pg.save(); pg.shadowColor = col; pg.shadowBlur = blur * k; pg.shadowOffsetY = dy * k; pg.drawImage(out, 0, 0); pg.restore();
    }
    pg.globalCompositeOperation = 'destination-in'; pg.drawImage(mask, 0, 0);
    const g = boardC.getContext('2d'), r = 0.07 * k;
    g.clearRect(0, 0, W, H);
    g.save(); g.shadowColor = 'rgba(16,11,39,.45)'; g.shadowBlur = 0.05 * k; g.shadowOffsetX = 0.015 * k; g.shadowOffsetY = 0.025 * k;
    g.beginPath(); g.roundRect(pad * k, pad * k, W - 2 * pad * k, H - 2 * pad * k, r); g.fillStyle = '#ffddcb'; g.fill(); g.restore();
    g.lineWidth = 0.012 * k; g.strokeStyle = '#e6c9c3'; g.stroke();
    g.drawImage(pit, 0, 0);
    boardT.needsUpdate = true;
    board.scale.set(x1 - x0, y1 - y0, 1); board.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.003);
  }

  // Выступ: где лист вылезает за вырез, он заштрихован (как у Андрея). paper и hole — многоугольники на столе.
  const OC = 1024, oc = Object.assign(document.createElement('canvas'), { width: OC, height: OC }), otex = new THREE.CanvasTexture(oc);
  otex.colorSpace = THREE.SRGBColorSpace;
  const overM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: otex, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false }));
  overM.renderOrder = 0.45; overM.visible = false; scene.add(overM);
  function over(polys, holes) {
    overM.visible = !!polys;
    if (!polys) return;
    const q = polys.flat(), x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), y0 = Math.min(...q.map(p => p[1])), y1 = Math.max(...q.map(p => p[1]));
    const S = Math.max(x1 - x0, y1 - y0) + 0.05, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = OC / S, P = p => [(p[0] - cx + S / 2) * k, (cy + S / 2 - p[1]) * k];
    const c = oc.getContext('2d'), fill = list => { for (const poly of list) { c.beginPath(); poly.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(p))); c.closePath(); c.fill(); } };
    c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, OC, OC);
    c.fillStyle = '#cd7a87'; fill(polys);
    c.globalCompositeOperation = 'source-atop'; c.strokeStyle = '#331541'; c.lineWidth = 0.014 * k; c.beginPath();
    for (let x = -OC; x < OC; x += 0.06 * k) { c.moveTo(x, OC); c.lineTo(x + OC, 0); }
    c.stroke();
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; fill(holes);
    otex.needsUpdate = true;
    overM.scale.set(S, S, 1); overM.position.set(cx, cy, 0.06);
  }

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
  const aim = ev => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  };
  // Стол ↔ лист: координаты поделки получаются из стола обратным сдвигом и поворотом.
  const local = ([x, y]) => { const c = Math.cos(PT.a), s = Math.sin(PT.a), u = x - PT.x, v = y - PT.y; return [c * u + s * v, c * v - s * u]; };
  const world = ([x, y]) => { const c = Math.cos(PT.a), s = Math.sin(PT.a); return [c * x - s * y + PT.x, s * x + c * y + PT.y]; };
  function toWorld(ev, z = P?.mesh.position.z ?? 0) {   // точка листа под курсором на высоте z (модель может быть приподнята)
    aim(ev); plane.constant = -z;
    return ray.ray.intersectPlane(plane, hit) ? local([hit.x, hit.y]) : null;
  }
  function onTable(ev) { aim(ev); plane.constant = 0; return ray.ray.intersectPlane(plane, hit) ? [hit.x, hit.y] : null; }
  // Поставить поделку: сдвиг и поворот T. f — переворот в полёте: поворот на phi вокруг вертикали экрана через точку
  // f.c, поднятый на f.lift. Перевёрнутое состояние, повёрнутое на π, выглядит как прежнее — так переворот и показан.
  const M4 = new THREE.Matrix4();
  function place(T, f) {
    Object.assign(PT, T);
    piece.matrix.makeRotationZ(T.a).setPosition(T.x, T.y, 0);
    if (f) piece.matrix.premultiply(M4.makeTranslation(-f.c[0], -f.c[1], -0.01)).premultiply(M4.makeRotationY(f.phi)).premultiply(M4.makeTranslation(f.c[0], f.c[1], 0.01 + f.lift));
    piece.matrixWorldNeedsUpdate = true;
  }

  // «Обе стороны»: ось, за которой сгиб повторится, — штрихпунктир через весь лист и чуть дальше
  const axisG = new THREE.Group(), axisM = new THREE.MeshBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, opacity: 0.8 }); axisG.renderOrder = 1; hintG.parent.add(axisG);
  function axis(st, a) {
    for (const o of axisG.children) o.geometry.dispose();
    axisG.clear(); if (!st || !a) return;
    const q = st.facets.flatMap(f => f.poly.map(p => ap(f.m, p))).map(p => (p[0] - a.p[0]) * a.d[0] + (p[1] - a.p[1]) * a.d[1]), lo = Math.min(...q) - 0.16, hi = Math.max(...q) + 0.16, z = (stackHeight(st) + 2) * THICK + 0.003;
    for (let t = lo, i = 0; t < hi; t += i++ % 2 ? 0.05 : 0.11) { const w = i % 2 ? 0.016 : 0.08, m = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.013), axisM); m.position.set(a.p[0] + a.d[0] * (t + w / 2), a.p[1] + a.d[1] * (t + w / 2), z); m.rotation.z = Math.atan2(a.d[1], a.d[0]); axisG.add(m); }
  }
  function marker(p, land = null) {   // land — где угол ляжет, если отпустить сейчас: бледное кольцо
    spot.visible = !!land; if (land) { spot.position.set(land[0], land[1], 0.06); spot.scale.setScalar(u); }
    dot.visible = !!p;
    if (p) { dot.position.set(p[0], p[1], 0.06); dot.scale.setScalar(u); }
  }

  // Уровень: камера строго сверху и неподвижна, в кадре поле box = [x0, y0, x1, y1] с запасом 10 %.
  // null — «Свободно»: вид крутится и приближается.
  // intro — камера влетает сбоку и снизу: сразу видно, что стол объёмный (Кирилл, 22.12)
  let fit = null;
  function frame(box, intro = false) {
    // новый уровень: показ прошлой фигурки и недолёт камеры — в прошлом, иначе влёт возьмёт целью позу показа
    fit = box; zoomAt = null; u = 1; glide = null; stand = standTo = 0; setLoose(false);
    if (!box) stuff.arrange(null);
    placeCam();
    if (box && intro) { const pos = camera.position.clone(), aim = controls.target.clone(); camera.position.set(pos.x + pos.z * 0.45, pos.y - pos.z * 0.5, pos.z * 0.62); camera.lookAt(aim); glide = { pos, aim, k: 0.2 }; }
  }
  // Высота камеры над полем fit; zoom — подсказка приближает место короткого шага ({ x, y, k }: центр на столе и во
  // сколько раз ближе), камера едет туда плавно, а вещи стоят, где стояли.
  let zoomAt = null, glide = null;
  const TILT = 0.25;   // уровень: камера чуть наклонена к игроку — видна толщина бумаги и тени, но дырка читается, как сверху
  const camH = () => { const [x0, y0, x1, y1] = fit, t = Math.tan(camera.fov * Math.PI / 360); return Math.max((y1 - y0) / 2 / t, (x1 - x0) / 2 / (t * camera.aspect)) * 1.08; };   // запас по краям — по 4 %: ближний край наклон увеличивает
  // Вид крутят, двигают и приближают везде, и на уровне: loose — игрок взял камеру, сама она больше не едет (ни к подсказке, ни за
  // листом), пока вид не вернут (recenter: двойное нажатие) или не начнут заново
  let loose = false, onView = () => {};
  const setLoose = on => { if (on !== loose) { loose = on; onView(on); } };
  function recenter(home = [0, -2.6, 4.6]) {
    if (!loose || standTo) return;
    setLoose(false); reach = null; controls.enableDamping = false; controls.update(); controls.enableDamping = true;
    if (fit) placeCam(true); else goal = new THREE.Vector3(...home);
  }
  // Два пальца: точка стола под ними остаётся под ними — сдвиг, щипок приближает, поворот крутит
  const tips = new Map(), look0 = new THREE.Vector3(), arm = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  const ground = (x, y) => { camera.updateMatrixWorld(); aim({ clientX: x, clientY: y }); const d = ray.ray.direction, o = ray.ray.origin; return d.z < -0.08 ? [o.x - d.x * o.z / d.z, o.y - d.y * o.z / d.z] : null; };
  const pair = () => { const [a, b] = [...tips.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, l: Math.max(20, Math.hypot(b[0] - a[0], b[1] - a[1])), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
  canvas.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'touch') return; if (ev.isPrimary) tips.clear(); tips.set(ev.pointerId, [ev.clientX, ev.clientY]); if (tips.size === 2) { controls.touches.ONE = null; canvas.setPointerCapture(ev.pointerId); goal = glide = reach = null; if (!standTo) setLoose(true); } });
  canvas.addEventListener('pointermove', ev => {
    if (!tips.has(ev.pointerId)) return;
    const was = tips.size === 2 && pair(); tips.set(ev.pointerId, [ev.clientX, ev.clientY]); if (!was) return;
    const now = pair(), hold = standTo ? null : ground(was.x, was.y); let da = now.a - was.a; da = Math.atan2(Math.sin(da), Math.cos(da));
    arm.copy(camera.position).sub(controls.target); arm.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, arm.length() * was.l / now.l))).applyAxisAngle(Z, da);
    camera.position.copy(controls.target).add(arm); camera.lookAt(controls.target);
    const at = hold && ground(now.x, now.y); if (!at) return;
    look0.set(hold[0] - at[0], hold[1] - at[1], 0); if (look0.length() > 1) look0.setLength(1);
    const c = fit ? [(fit[0] + fit[2]) / 2, (fit[1] + fit[3]) / 2] : [0, 0], T = controls.target; look0.x = Math.max(c[0] - 4, Math.min(c[0] + 4, T.x + look0.x)) - T.x; look0.y = Math.max(c[1] - 4, Math.min(c[1] + 4, T.y + look0.y)) - T.y;   // стол не теряется
    T.add(look0); camera.position.add(look0);
  });
  const lift = ev => { const two = tips.size === 2; tips.delete(ev.pointerId); if (two) onView(loose); };
  for (const e of ['pointerup', 'pointercancel']) canvas.addEventListener(e, lift);
  function placeCam(smooth = false) {
    if (!fit || standTo) return;
    controls.maxDistance = Math.max(14, camH() * 1.6); if (loose) return;
    const [x0, y0, x1, y1] = fit, t = Math.tan(camera.fov * Math.PI / 360), H = camH(), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const z = zoomAt ?? { x: cx, y: cy, k: 1 }, h = H / z.k, pos = new THREE.Vector3(z.x, z.y - h * Math.sin(TILT), h * Math.cos(TILT)), aim = new THREE.Vector3(z.x, z.y, 0);
    goal = null;
    if (smooth) { glide = { pos, aim }; return; }
    const hy = H * t, hx = hy * camera.aspect;
    stuff.arrange(fit, [cx - hx, cy - hy, cx + hx, cy + hy]);
    if (glide) { glide = { ...glide, pos, aim }; return; }   // камера ещё летит (влёт уровня): новый размер — новая цель полёта
    camera.position.copy(pos); controls.target.copy(aim); camera.lookAt(aim);
    camera.updateMatrixWorld();   // toScreen верен ещё до первого кадра
  }
  function zoom(z) {   // до hint, ghost и dots: значки рисуются в размер нового вида
    if (loose) z = null;   // вид у игрока: значки обычного размера, камера не едет
    if (z) z.k = Math.min(z.k, camH() / (LAYER.near * 1.4));   // ближе ближней плоскости камеры стол пропадает; запас — на поднятую бумагу
    u = 1 / (z?.k ?? 1);
    if (JSON.stringify(z) === JSON.stringify(zoomAt)) return;
    zoomAt = z; placeCam(true);
  }
  const scale = () => fit ? canvas.clientHeight / (2 * camH() * Math.tan(camera.fov * Math.PI / 360)) : 0;   // пикселей на единицу стола без приближения

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); stale = true; camera.aspect = w / h;
    retro.resize(w, h);
    camera.fov = 2 * Math.atan(Math.tan(35 * Math.PI / 360) / Math.min(1, camera.aspect)) * 180 / Math.PI;   // узкий экран: лист влезает по ширине
    camera.updateProjectionMatrix();
    placeCam();
  }

  let goal = null, stand = 0, standTo = 0, foot = 0, turn = 0, aimZ = 0.5, face = 0, spin = 0, spinning = true;   // куда увести камеру; поднять ли фигурку; куда смотреть; как развернуть
  const aimAt = new THREE.Vector3();
  // Что сейчас на экране: числа всех видимых предметов, бумаги, материалов и камеры. Те же, что в прошлый раз, — и кадр тот же.
  // Два списка: всё, что видно, и то, что отбрасывает тень.
  let stale = true, drawnAt = 0;
  const seen = { all: new Float32Array(4096), cast: new Float32Array(2048), a: 0, c: 0, moved: false, shade: false };
  function put(l, v) {
    const k = l === 'all' ? 'a' : 'c', i = seen[k]++; if (i >= seen[l].length) { const m = new Float32Array(i * 2); m.set(seen[l]); seen[l] = m; }
    const f = Math.fround(v); if (seen[l][i] !== f) { seen[l][i] = f; if (k === 'a') seen.moved = true; else seen.shade = true; }
  }
  function changed() {
    const was = [seen.a, seen.c]; seen.a = seen.c = 0; seen.moved = seen.shade = false;
    const walk = (o, cast) => {
      put('all', o.visible ? o.id : -o.id); if (cast) put('cast', o.visible ? o.id : -o.id); if (!o.visible) return;
      const both = v => { put('all', v); if (cast) put('cast', v); };
      if (o.matrixAutoUpdate) { const { position: p, quaternion: q, scale: s } = o; both(p.x); both(p.y); both(p.z); both(q.x); both(q.y); both(q.z); both(q.w); both(s.x); both(s.y); both(s.z); } else for (const v of o.matrix.elements) both(v);
      if (o.isLight) { both(o.intensity); both(o.color.getHex()); }
      const g = o.geometry; if (g) {
        both(g.id); both(g.index?.version ?? 0); for (const k in g.attributes) both(g.attributes[k].version); both(g.drawRange.count); if (o.instanceMatrix) both(o.instanceMatrix.version);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) { put('all', m.id); put('all', m.version); put('all', m.opacity); put('all', m.color?.getHex() ?? 0); put('all', m.map?.id ?? 0); put('all', m.map?.version ?? 0); }
      }
      for (const k of o.children) walk(k, cast && k !== hintG && k !== dotsG && k !== ghostM && k !== dot && k !== spot);   // подсказки мигают, но тени не дают
    };
    walk(scene, true);
    for (const v of camera.position) put('all', v); for (const v of camera.quaternion) put('all', v); for (const v of camera.projectionMatrix.elements) put('all', v);
    put('all', heat.value); put('all', glow.value); put('all', scene.background?.getHex?.() ?? 0); put('all', smooth ? 1 : 0);
    if (seen.a !== was[0]) seen.moved = true; if (seen.c !== was[1]) seen.shade = true;
  }
  // Повернул вид сам, пока камера летела, — дальше он хозяин: полёт брошен, доводится только расстояние (reach)
  let reach = null, was = 0;
  controls.addEventListener('start', () => { glide = null; if (!standTo) setLoose(true); if (!goal) return; reach = goal.distanceTo(standTo ? aimAt.set(PT.x, PT.y, aimZ) : rest); goal = null; });
  canvas.addEventListener('wheel', () => { reach = null; }, { passive: true });
  canvas.addEventListener('pointerdown', ev => { if (!ev.isPrimary) reach = null; });   // два пальца — расстояние тоже его
  canvas.addEventListener('webglcontextrestored', () => { stale = true; });
  const off = new THREE.Vector3();
  // lazy — можно не рисовать, если ничего не сдвинулось: холст хранит прошлый кадр. Раз в секунду рисуем всё равно
  function render(t, lazy = false) {
    // плавность — по часам, а не по кадрам: на медленном телефоне полёт камеры длился втрое дольше
    const n = Math.max(0, Math.min(6, (t - was) * 60)), by = k => 1 - (1 - k) ** n; was = t;
    simulate(); movePins();
    if (goal) { camera.position.lerp(goal, by(0.06)); if (camera.position.distanceTo(goal) < 0.01) goal = null; }
    if (reach) { off.copy(camera.position).sub(controls.target); const d = off.length(), to = d + (reach - d) * by(0.06); camera.position.copy(controls.target).add(off.setLength(to)); if (Math.abs(to - reach) < 0.01) reach = null; }
    stand += (standTo - stand) * by(0.08);
    const far = Math.min(1, 8 / camera.position.distanceToSquared(controls.target));   // вдали буфер глубины грубее: у стоящей сдвиг держим в долях фигурки, иначе крыло лезет на шею
    for (const m of mats.values()) { const q = m.userData.lvl * (1 + (far - 1) * stand); m.polygonOffsetFactor = -LAYER.slope * q; m.polygonOffsetUnits = -LAYER.units * q; }
    if (standTo && P) { foot = Infinity; for (let i = 0, x = P.S.x; i < x.length; i += 3) foot = Math.min(foot, x[i] * Math.sin(turn) + x[i + 1] * Math.cos(turn)); }   // тело раскрылось или бумагу потянули — нижняя точка другая, а фигурка стоит на столе
    const floor = mat.position.z + (board.visible ? 0.006 : 0);   // доска с дыркой лежала у нуля, выше стола: на показе она ложится на стол, иначе низ фигурки уходил под неё
    board.position.z = -0.003 + (floor + 0.003) * stand;
    paper.rotation.set(stand * Math.PI / 2, 0, turn * stand); paper.position.z = (floor - foot) * stand;   // стоит на столе, а не на нуле листа
    if (standTo) {   // показ: фигурка встаёт там, где лежит, поворачивается к камере и медленно крутится
      if (spinning) spin += 0.005 * n;
      piece.matrix.makeRotationZ(PT.a * (1 - stand) + (face + spin) * stand).setPosition(PT.x, PT.y, 0); piece.matrixWorldNeedsUpdate = true;
      controls.target.lerp(aimAt.set(PT.x, PT.y, stand * aimZ), by(0.08));
    } else if (!fit) { if (un) controls.target.lerp(rest, by(0.08)); else if (!loose) { if (controls.target.length() > 1e-3) controls.target.lerp(rest.set(0, 0, 0), by(0.1)); else controls.target.set(0, 0, 0); } }
    if (glide && fit && !standTo) {   // подсказка приближает или отпускает место: камера едет, глядя строго вниз
      camera.position.lerp(glide.pos, by(glide.k ?? 0.14)); controls.target.lerp(glide.aim, by(glide.k ?? 0.14)); camera.lookAt(controls.target);
      if (camera.position.distanceTo(glide.pos) < 1e-3) { camera.position.copy(glide.pos); controls.target.copy(glide.aim); camera.lookAt(glide.aim); glide = null; }
    }
    const g = hintG.getObjectByName('grab'), put = hintG.getObjectByName('put');
    if (g) g.scale.setScalar(1 + 0.25 * Math.sin(t * 6));
    if (put) put.scale.setScalar(1 + 0.25 * Math.sin(t * 6 + Math.PI));   // «клади сюда» мигает вперебой с «бери тут»
    if (calling) for (const o of dotsG.children) o.scale.setScalar(o.userData.k * (1.9 + 0.35 * Math.sin(t * 6)));
    ghostM.material.opacity = 0.8 + 0.2 * Math.sin(t * 4);
    heat.value = P?.hotOn ? 0.45 + 0.15 * Math.sin(t * 9) : P?.flash > 0 ? P.flash : 0;
    if (P?.flash > 0) P.flash = Math.max(0, P.flash - 0.05 * n);
    glow.value = Math.max(0, glow.value - 0.025 * n);
    controls.maxPolarAngle = standTo ? Math.PI / 2 - 0.05 : 1.15;   // складывать с самого края стола незачем: лист превращается в полоску
    if (!fit || standTo || loose) controls.update();   // уровень: камера стоит, пока её не взяли
    changed();
    if (lazy && !stale && !seen.moved && t - drawnAt < 1) return false;
    draw(stale || seen.shade || !lazy); stale = false; drawnAt = t;
    return true;
  }
  // Квадрат S×S холста с левым верхним углом (x, y) — картинкой, для лупы. Звать сразу после render. Видеокарта отдаёт пиксели, когда
  // нарисует, — берём готовый прошлый снимок и просим новый: ждать её или копировать весь экран не надо.
  const peeks = [];   // снимки в пути: { buf, sync, S }
  function peek(x, y, S) {
    const gl = renderer.getContext(), H = canvas.height; let img = null;
    while (peeks.length && (peeks.length > 3 || gl.getSyncParameter(peeks[0].sync, gl.SYNC_STATUS) === gl.SIGNALED)) {
      const p = peeks.shift(), raw = new Uint8Array(p.S * p.S * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, raw); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(p.buf); gl.deleteSync(p.sync);
      img = new ImageData(p.S, p.S); for (let r = 0; r < p.S; r++) img.data.set(raw.subarray((p.S - 1 - r) * p.S * 4, (p.S - r) * p.S * 4), r * p.S * 4);   // у WebGL строки снизу вверх
    }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, S * S * 4, gl.STREAM_READ);
    gl.readPixels(x, H - y - S, S, S, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    peeks.push({ buf, S, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }); gl.flush();
    return img;
  }

  function resetView(pos = [0, -2.6, 4.6]) {
    goal = null; stand = standTo = 0; aimZ = 0.5; setLoose(false);
    if (fit) { if (!glide) placeCam(); return; }   // влёт уровня (frame intro) не обрываем
    controls.enableDamping = false; controls.update(); controls.enableDamping = true;   // без остатка вращения, иначе стол доедет сам
    camera.position.set(...pos); controls.target.set(0, 0, 0); controls.update();
  }
  // Готовая модель встаёт лицом к камере, камера уходит вбок, фигурка медленно крутится.
  // Камера приходит со стороны середины поля: вещи по углам стола остаются за фигуркой, а не между ней и камерой.
  // rot — поворот фигурки в плоскости листа (самолёт кладётся носом вбок); foot — нижняя точка после поворота.
  // frame — камера по размеру фигурки (она занимает ~60 % ширины) и смотрит ниже её середины: снизу карточка «Готово».
  function showcase(st, rot = 0, frame = false, still = false, fly = true, back = null) {   // still — не крутится: её расправляют руками; fly — камера летит к ней (на титуле — нет, там облёт)
    turn = rot; standTo = 1; foot = Infinity; aimZ = 0.5; spinning = !still; setLoose(false);
    const x = Float64Array.from(P.S.x), n = x.length / 3; let hi = -Infinity, r = 0, c = [0, 0, 0];
    for (let i = 0; i < x.length; i += 3) {
      const h = x[i] * Math.sin(rot) + x[i + 1] * Math.cos(rot); foot = Math.min(foot, h); hi = Math.max(hi, h);
      for (let k = 0; k < 3; k++) c[k] += x[i + k] / n;
    }
    let h = [0.591, -0.806];   // по умолчанию — справа спереди
    const v = fit ? [(fit[0] + fit[2]) / 2 - PT.x, (fit[1] + fit[3]) / 2 - PT.y] : [0, 0], L = Math.hypot(v[0], v[1]);
    if (L > 0.3) h = [v[0] / L, v[1] / L];
    face = Math.atan2(h[1], h[0]) - Math.atan2(-0.806, 0.591); spin = still ? 0 : -0.6;   // стол с фигуркой — как при камере справа спереди; крутится — начинает вполоборота: сбоку раскрытое тело читается плоским
    goal = fly ? new THREE.Vector3(PT.x + h[0] * 3.7, PT.y + h[1] * 3.7, 1.6) : null; controls.enabled = true;
    if (!back) { loosen(st); if (still && !st.soft && !st.folds.some(f => f.puff)) ease(P.soft); }   // своя фигурка рецепта раскрытия не знает — раскрывается понемногу вся
    if (!frame || !fly) return;
    for (let i = 0; i < x.length; i += 3) r = Math.max(r, Math.hypot(x[i] - c[0], x[i + 1] - c[1], x[i + 2] - c[2]));
    const uy = st.folds.at(-1)?.puff?.uy, el = frame > 0 && frame !== true ? frame : uy && uy[0] * Math.sin(rot) + uy[1] * Math.cos(rot) > 0 ? 0.65 : 0.45;   // камера сверху: видно, что тело раскрыто; раскрыта вверх (стакан) — ещё выше, видно внутрь
    aimZ = (hi - foot) / 2 - 0.55 * r;
    const D = Math.max(0.35, r) / Math.tan(17.5 * Math.PI / 180) * 1.6;
    const flat = Math.sqrt(1 - el * el) * D; goal = new THREE.Vector3(PT.x + h[0] * flat, PT.y + h[1] * flat, aimZ + el * D);
  }

  // Снимок фигурки на полку: без коврика, фона и подсказок, квадрат по рамке модели на экране.
  function snap(size = 200, type = 'image/webp') {
    const bg = scene.background, was = [board.visible, overM.visible]; scene.background = null; mat.visible = hintG.visible = dot.visible = spot.visible = ghostM.visible = dotsG.visible = stuff.visible = board.visible = overM.visible = false;
    renderer.setClearColor(0, 0); draw();
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, v = new THREE.Vector3();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    paper.updateMatrixWorld();
    paper.traverse(o => {   // рамка по вершинам бумаги на экране: углы 3D-рамки повёрнутой фигурки дали бы лишние поля
      const pos = o.isMesh && o.visible && o.geometry.attributes.position;
      for (let i = 0; pos && i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
        const px = (v.x + 1) / 2 * canvas.width, py = (1 - v.y) / 2 * canvas.height;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
    });
    const side = Math.max(x1 - x0, y1 - y0) * 1.08 + 8 * k, c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(canvas, (x0 + x1 - side) / 2, (y0 + y1 - side) / 2, side, side, 0, 0, size, size);
    stale = true; scene.background = bg; mat.visible = hintG.visible = dotsG.visible = stuff.visible = true; [board.visible, overM.visible] = was;
    return c.toDataURL(type, 0.85);
  }

  const flashAll = () => { glow.value = 1; };   // поделка влезла — вспыхивает вся
  // Камера плавно летит в pos («Свободно»: влёт к виду сверху-спереди)
  function flyTo(pos) { goal = new THREE.Vector3(...pos); }
  // Титул: фигурка плавно ложится обратно, камера остаётся, где была (она облетает стол)
  function lieDown() { goal = null; standTo = 0; }

  // Поставить камеру (для проверок и записи): отменяет перелёт.
  function look(pos) { goal = null; camera.position.set(...pos); controls.update(); }

  // 3D-точка бумаги (координаты сетки, как у движка: paper.point3) → экран; матрицы — с прошлого кадра
  function screenOf(x) {
    const v = new THREE.Vector3(...x).applyMatrix4(P.mesh.matrixWorld).project(camera), r = canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }
  function toScreen(p, onTable = false) {   // точка листа (или стола) → экран
    const q = onTable ? p : world(p), v = new THREE.Vector3(q[0], q[1], 0).project(camera), r = canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }

  // Бумага под курсором по 3D-сетке (поднятые флапы тоже): грань fi сетки fin, точка s в координатах листа и
  // треугольник попадания — в мире (W) и на листе (S). По плоскости этого треугольника дальше ведётся рука (onPlane).
  function pick(ev) {
    if (!P) return null;
    aim(ev); piece.updateMatrixWorld(true);   // поделку могли сдвинуть после кадра
    const hs = ray.intersectObject(P.mesh, false), lv = x => P.mesh.material[x.face.materialIndex]?.userData.lvl ?? 0;
    if (!hs.length) return null;
    // слои стопки в сетке лежат в одной плоскости: из попаданий на одной глубине берём тот, что нарисован сверху
    const h = hs.filter(x => x.distance < hs[0].distance + 1e-4).reduce((a, b) => (lv(b) > lv(a) ? b : a));
    const i = Math.floor(h.face.a / 3), tr = P.m.tris[i], pos = P.geo.getAttribute('position');
    const W = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(pos, i * 3 + k).applyMatrix4(P.mesh.matrixWorld)), S = tr.slice(0, 3).map(v => P.m.verts[v]);
    const s = onTri(h.point, W, S);
    return { fin: P.fin, fi: tr[3], W, S, s, t: tr.slice(0, 3), w: [bc.x, bc.y, bc.z] };
  }
  const bc = new THREE.Vector3(), tp = new THREE.Plane();
  const onTri = (X, W, S) => { THREE.Triangle.getBarycoord(X, W[0], W[1], W[2], bc); return [0, 1].map(k => bc.x * S[0][k] + bc.y * S[1][k] + bc.z * S[2][k]); };
  // точка листа (координаты листа) под курсором на плоскости взятого треугольника, даже за его краем
  function onPlane(ev, g) {
    aim(ev); tp.setFromCoplanarPoints(...g.W);
    return ray.ray.intersectPlane(tp, hit) ? onTri(hit, g.W, g.S) : null;
  }
  // левая кнопка над пустым столом крутит вид (на тачпаде правой не накрутишь), над бумагой — складывает
  const leftRotates = (on, touch = false) => { controls.rotateSpeed = touch ? 0.45 : 0.8; controls.mouseButtons.LEFT = on ? THREE.MOUSE.ROTATE : null; controls.touches.ONE = on ? THREE.TOUCH.ROTATE : null; };

  // Лист уехал за край (лежит на дырке, угол торчит): поле шире — камера плавно отъезжает; вернулся — подъезжает обратно
  function reframe(box) {
    if (!fit || standTo || box.every((v, i) => Math.abs(v - fit[i]) < 0.02)) return;
    fit = box; placeCam(true);
  }
  return { axis, recenter, get loose() { return loose; }, watch: f => { onView = f; }, fan: on => { if (on !== fanOn && P) P.still = Math.min(P.still, 60); fanOn = on; }, peek, reframe, relook: () => { mat.material.map = matTexture(); }, ready, model, pose: setPose, hold, drag, drop, unfold, unhand: () => { un = null; }, get unfolding() { return un && un.at / (un.path.length - 1); }, packed: () => (un || P?.soft ? pack(un?.S ?? P.soft) : null), get soft() { return P?.soft ?? null; }, floor: () => (board.visible ? board : mat).position.z, hint, ghost, dots, face: setFace, hole, scatter, pickLoose, over, toWorld, onTable, local, toScreen, marker, place, frame, zoom, scale, resize, render, controls, camera, resetView, showcase, lieDown, flyTo, flashAll, look, pick, snap, screenOf, onPlane, leftRotates, get z() { return P?.mesh.position.z ?? 0; }, get sim() { return P; } };
}
