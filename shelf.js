// Полка: доски и стена — ретро, как стол, фигурки — настоящие, из тех же граней и в той же бумаге. Нажал — фигурка
// снимается и летит в руки, её крутят; отпустил на место — встаёт обратно. Кадр рисуется, только если что-то сдвинулось.
import { smooth, TITLE, WEIGHT } from './look.js';
import * as THREE from 'three';
import { mesh, guide, standing, LAYER } from './paper.js';
import { UVK, noiseTexture, texOf, creaseInk, makeRetro, pinOf, pinTo, faceMat, faceGeo, inkEdges, neighbours, skin } from './table.js';
import { soften, tick as softTick, grab, pack, unpack } from './soft.js';

const ROW = 1.34, DEPTH = 0.8, THICK = 0.09, FIG = 0.8;   // шаг досок, глубина и толщина доски, фигурка; ячейка — 1 в ширину
const YAW = 0.55;   // фигурка на полке стоит вполоборота: видно, что она объёмная
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const ease = t => t * t * (3 - 2 * t);

// figure(x) → { key, st, rot, axis, pp, eyes } — что стоит на полке (main.js); name(x) — подпись;
// pick(x | null) — взяли или поставили; pad() — пикселей под заголовок; posed(x, поза) — фигурку в руках расправили
export function makeShelf(canvas, { figure, name, pick, pad, grabbed, posed }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const retro = makeRetro(renderer), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, LAYER.near, 60);
  scene.background = new THREE.Color('#100b27'); camera.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight('#fff1e6', '#8a78b8', 2));
  const sun = new THREE.DirectionalLight('#fff4e0', 1.9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; scene.add(sun, sun.target);
  const wood = new THREE.Group(), figs = new THREE.Group(), tags = new THREE.Group(), mats = new Map(), fiber = noiseTexture(), zero = { value: 0 };
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#100b27', transparent: true, opacity: 0, depthWrite: false }));
  dim.rotation.x = Math.PI / 2; dim.visible = false; scene.add(wood, figs, tags, dim);

  // ---------- фигурка ----------
  const geos = new Map();   // форма считается раз: тысяча журавликов — одна сетка
  function shape({ key, st, rot, axis, eyes, pose }, S = null) {   // S — мягкая фигурка в руках: своя геометрия, не общая
    if (!S && geos.has(key)) return geos.get(key);
    const set = S ?? (pose && unpack(st, pose)), m = set?.m ?? mesh(st), g = set?.x ?? guide(st, st, null, m), c = Math.cos(rot), s = Math.sin(rot), P = new Float64Array(g.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const cy = Math.cos(YAW), sy = Math.sin(YAW);
    for (let i = 0; i < g.length; i += 3) {   // повернуть, как задумано в модели, и поставить стоймя: лицо — к нам (−y)
      P[i] = c * g[i] - s * g[i + 1]; P[i + 1] = -g[i + 2]; P[i + 2] = s * g[i] + c * g[i + 1];
      const q = [cy * P[i] - sy * P[i + 1], sy * P[i] + cy * P[i + 1], P[i + 2]];
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
    }
    const k = Math.min(FIG * 1.1 / (hi[0] - lo[0]), FIG / (hi[2] - lo[2]), DEPTH * 0.95 / (hi[1] - lo[1])), mid = lo.map((v, i) => (v + hi[i]) / 2);
    const o = [cy * mid[0] + sy * mid[1], -sy * mid[0] + cy * mid[1], mid[2]];   // середина рамки — в осях фигурки
    let r = 0;
    for (let i = 0; i < P.length; i += 3) { for (let j = 0; j < 3; j++) P[i + j] = (P[i + j] - o[j]) * k; r = Math.max(r, Math.hypot(P[i], P[i + 1], P[i + 2])); }
    // от бумаги к полке и обратно: в руках фигурка гнётся в своих координатах
    const put = g => { for (let i = 0; i < g.length; i += 3) { P[i] = (c * g[i] - s * g[i + 1] - o[0]) * k; P[i + 1] = (-g[i + 2] - o[1]) * k; P[i + 2] = (s * g[i] + c * g[i + 1] - o[2]) * k; } }, back = (v, point) => { const q = point ? v.map((x, i) => x / k + o[i]) : v; return [c * q[0] + s * q[2], -s * q[0] + c * q[2], -q[1]]; };
    const T = m.tris, geo = new THREE.BufferGeometry(), nb = neighbours(m), lv = standing(st, m, g), idx = [], groups = [];
    for (const n of ['position', 'normal']) geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(T.length * 9), 3));
    skin(geo, m, P);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(T.flatMap(t => t.slice(0, 3).flatMap(v => { const [x, y] = m.verts[v]; return axis ? [x * UVK, y * UVK] : [(x + y) * UVK, (y - x) * UVK]; })), 2));
    geo.setAttribute('edge', new THREE.BufferAttribute(inkEdges(T.length, (i, j) => nb[i * 3 + j] !== T[i][3]), 3));
    geo.setAttribute('hot', new THREE.BufferAttribute(new Float32Array(T.length * 3), 1));
    for (const side of [0, 1]) for (const l of new Set(T.map(t => lv[t[3]][side]))) {
      const list = T.flatMap((t, i) => (lv[t[3]][side] === l ? [i * 3, i * 3 + 1, i * 3 + 2] : []));
      geo.addGroup(idx.length, list.length, groups.length); groups.push([side, l]); idx.push(...list);
    }
    geo.setIndex(idx);
    const out = { geo, groups, r, foot: (hi[2] - lo[2]) / 2 * k, eyes: eyes.flatMap(([x, y, er, under]) => { const e = pinOf(st, m, g, [x, y], under); return e ? [{ ...e, r: er * k }] : []; }), P, m, put, back };
    if (!S) geos.set(key, out);
    return out;
  }
  function matFor(pp, side, lvl) {
    const k = [pp.id, side, lvl].join(), tile = side && pp.tile?.();
    if (!mats.has(k)) mats.set(k, Object.assign(new THREE.MeshStandardMaterial({
      map: tile ? texOf(tile) : fiber, color: tile ? '#fff' : side ? pp.color : pp.solid, side: side ? THREE.BackSide : THREE.FrontSide, roughness: 0.92,
      polygonOffset: true, polygonOffsetFactor: -LAYER.slope * lvl / 4, polygonOffsetUnits: -LAYER.units * lvl / 4,   // стоят и дальше от камеры, чем на столе (table.js, far)
    }), { onBeforeCompile: creaseInk(zero, zero) }));
    return mats.get(k);
  }
  function build(x) {
    const f = figure(x), o = new THREE.Group();
    if (f) {
      const s = shape(f), body = new THREE.Mesh(s.geo, s.groups.map(([side, l]) => matFor(f.pp, side, l)));
      body.castShadow = true; o.add(body); o.userData = { r: s.r, foot: s.foot, f, s };
      for (const e of s.eyes) { const eye = new THREE.Mesh(faceGeo, faceMat); eye.scale.setScalar(e.r); o.add(eye); }
      pins(o);
    } else {   // записи старых версий без формы: снимок — картонкой
      const k = 'img' + x.t, tx = mats.get(k) ?? new THREE.MeshBasicMaterial({ map: Object.assign(new THREE.TextureLoader().load(x.img, () => { dirty = true; }), { colorSpace: THREE.SRGBColorSpace }), alphaTest: 0.5, side: THREE.DoubleSide });
      mats.set(k, tx);
      const card = new THREE.Mesh(new THREE.PlaneGeometry(FIG, FIG), tx); card.rotation.x = Math.PI / 2; card.castShadow = true; o.add(card); o.userData = { r: FIG * 0.6, foot: FIG / 2 };
    }
    return o;
  }

  const pins = o => { const { s } = o.userData; s.eyes.forEach((e, i) => pinTo(o.children[i + 1], e, s.P, 0.0015)); };
  // Фигурка в руках — мягкая бумага: взял за неё — гнёшь, взял мимо — крутишь.
  const inv = new THREE.Matrix4(), aim = ev => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2), camera); };
  function hold(ev) {
    const o = live.get(held.i).o, { f, s } = o.userData, body = o.children[0]; if (!f || held.k < 1) return false;
    aim(ev); o.updateMatrixWorld(true); let h = ray.intersectObject(body, false)[0]; if (!h) return false;
    if (!held.soft) {   // первый раз: сетка мельче и своя
      held.soft = soften(f.st, undefined, (f.pose && unpack(f.st, f.pose)?.x) ?? undefined); held.soft.opening = 1;
      const n = o.userData.s = shape(f, held.soft); body.geometry = n.geo; body.material = n.groups.map(([side, l]) => matFor(f.pp, side, l)); pins(o);
      h = ray.intersectObject(body, false)[0]; if (!h) return false;
    }
    const m = held.soft.m, i = Math.floor(h.face.a / 3), t = m.tris[i].slice(0, 3), pos = body.geometry.getAttribute('position'), w = new THREE.Vector3(), [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(pos, i * 3 + k));
    THREE.Triangle.getBarycoord(o.worldToLocal(h.point.clone()), a, b, c, w); grab(held.soft, t, w.toArray()); held.idle = false; held.still = 0; lead(ev); grabbed();
    return true;
  }
  function lead(ev) {
    const o = live.get(held.i).o, { back } = o.userData.s; aim(ev); o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert();
    held.soft.hand.o = back(ray.ray.origin.clone().applyMatrix4(inv).toArray(), true); held.soft.hand.d = back(ray.ray.direction.clone().transformDirection(inv).toArray(), false);
  }
  function relax() {
    const S = held.soft; if (!S || (held.still > 40 && !S.hand)) return;
    const o = live.get(held.i).o, { s } = o.userData; softTick(S); s.put(S.x); skin(s.geo, s.m, s.P); pins(o); dirty = true;
    let mv = 0; for (const q of S.v) mv = Math.max(mv, Math.abs(q)); held.still = mv < 2e-5 ? held.still + 1 : 0;
  }

  // ---------- доски и подписи ----------
  const M = color => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), oak = M('#b9835a'), dark = M('#6b432b'), box = new THREE.BoxGeometry(1, 1, 1);
  const wall = document.createElement('canvas'); wall.width = wall.height = 2;
  const paint = () => { const g = wall.getContext('2d'); g.fillStyle = smooth ? '#53315a' : '#4a3480'; g.fillRect(0, 0, 2, 2); if (!smooth) { g.fillStyle = '#3f2c70'; g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1); } }; paint();
  const paperT = new THREE.CanvasTexture(wall); paperT.wrapS = paperT.wrapT = THREE.RepeatWrapping; paperT.magFilter = paperT.minFilter = THREE.NearestFilter; paperT.generateMipmaps = false; paperT.colorSpace = THREE.SRGBColorSpace;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: paperT, roughness: 1 })); back.rotation.x = Math.PI / 2; back.receiveShadow = true;
  const slab = (mat, sx, sy, sz, x, y, z) => { const b = new THREE.Mesh(box, mat); b.scale.set(sx, sy, sz); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; wood.add(b); };
  const plates = new Map();
  function plate(text) {   // табличка на торце доски
    const key = TITLE() + text;   // шрифт меняют в настройках
    if (!plates.has(key)) {
      const c = document.createElement('canvas'), g = c.getContext('2d'), F = `${WEIGHT()}${smooth ? 36 : 44}px ${TITLE()}`; g.font = F;
      let s = text; while (g.measureText(s).width > 330 && s.length > 2) s = s.slice(0, -2).trimEnd() + '…';
      c.width = Math.ceil(g.measureText(s).width) + 28; c.height = 52;
      g.fillStyle = '#ffeedd'; g.fillRect(0, 0, c.width, 52); g.fillStyle = '#d9b9a6'; g.fillRect(0, 46, c.width, 6); g.fillStyle = '#100b27'; g.font = F; g.textBaseline = 'middle'; g.fillText(s, 14, smooth ? 24 : 26);   /* у Tiny5 надстрочные знаки упирались в край */
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
      plates.set(key, [new THREE.MeshBasicMaterial({ map: tx }), c.width / 52]);
    }
    const [mat, k] = plates.get(key), h = 0.125, o = new THREE.Mesh(new THREE.PlaneGeometry(h * k, h), mat); o.rotation.x = Math.PI / 2;
    return o;
  }

  const fonts = () => document.fonts.load(`${WEIGHT()}44px ${TITLE()}`, 'Аяaz').then(() => { if (held) return; plates.clear(); clear(); dirty = true; });   // таблички ждут шрифт

  // ---------- раскладка ----------
  let items = [], cols = 5, rows = 3, W = 5, H = 3, D = 6, top = 0, scroll = 0, scrollTo = 0, dirty = true, sel = -1, held = null, look = [0, 0], lookTo = [0, 0];
  const live = new Map();   // номер → { o, tag, up }: стоят только фигурки на видимых досках
  const home = i => [(i % cols) - (cols - 1) / 2, -Math.floor(i / cols) * ROW];
  function clear() { for (const { o, tag } of live.values()) { figs.remove(o); tags.remove(tag); } live.clear(); }
  function layout() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); retro.resize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    cols = Math.max(2, Math.min(7, Math.round(w / 165))); W = cols + 0.5; H = W / camera.aspect; D = H / 2 / Math.tan(15 * Math.PI / 180);
    top = FIG + 0.2 + pad() / h * H;
    rows = Math.max(Math.ceil(items.length / cols), Math.ceil((H - top) / ROW) + 1);
    clear(); wood.clear();
    const tall = rows * ROW + 8; back.scale.set(W + 6, tall, 1); back.position.set(0, DEPTH / 2 + 0.01, 4 - tall / 2); paperT.repeat.set((W + 6) * 1.6, tall * 1.6); wood.add(back);
    for (let r = 0; r < rows; r++) {
      const z = -r * ROW; slab(oak, W + 6, DEPTH, THICK, 0, 0, z - THICK / 2);
      for (const x of [-W / 2 + 0.45, W / 2 - 0.45]) { slab(dark, 0.07, DEPTH * 0.7, 0.07, x, DEPTH * 0.12, z - THICK - 0.035); slab(dark, 0.07, 0.07, 0.3, x, DEPTH / 2 - 0.05, z - THICK - 0.15); }
    }
    Object.assign(sun.shadow.camera, { left: -W / 2 - 1, right: W / 2 + 1, top: H / 2 + 1.5, bottom: -H / 2 - 1.5, near: 0.5, far: 16 }); sun.shadow.camera.updateProjectionMatrix();
    scrollTo = Math.min(scrollTo, maxScroll()); dirty = true;
  }
  const maxScroll = () => Math.max(0, (Math.ceil(items.length / cols) - 1) * ROW + top + 0.55 - H);
  const fits = () => Math.min(24, cols * Math.max(1, Math.floor((H - top - 0.55) / ROW) + 1));   // сколько встаёт без прокрутки
  function fill() {   // фигурки видимых досок — на места, остальные — долой
    const a = Math.max(0, Math.floor((scroll - top) / ROW)) * cols, b = Math.min(items.length, (Math.floor((scroll + H) / ROW) + 2) * cols);
    for (const [i, { o, tag }] of live) if ((i < a || i >= b) && i !== held?.i) { figs.remove(o); tags.remove(tag); live.delete(i); }
    for (let i = a; i < b; i++) if (!live.has(i)) {
      const [x, z] = home(i), o = build(items[i]), tag = plate(name(items[i]));
      tag.position.set(x, -DEPTH / 2 - 0.004, z - THICK / 2); figs.add(o); tags.add(tag); live.set(i, { o, tag, up: 0 });
    }
  }

  // ---------- кадр ----------
  const Q = new THREE.Quaternion(), V = new THREE.Vector3(), yaw = i => new THREE.Quaternion().setFromAxisAngle(Z, YAW + ((i * 7) % 5 - 2) * 0.05);
  function tick(dt) {
    const near = (a, b, k) => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * Math.min(1, k * dt * 60));
    const was = [scroll, ...look].join(); scroll = near(scroll, scrollTo, 0.2); look = look.map((v, i) => near(v, lookTo[i], 0.1));
    if ([scroll, ...look].join() !== was) dirty = true;
    if (held) {
      const k = held.k; held.k = Math.max(0, Math.min(1, k + (held.out ? -dt : dt) / 0.45)); if (held.k !== k) dirty = true;
      if (!held.drag && !held.out && (Math.hypot(...held.v) > 1e-4 || held.idle)) { turn(held.idle ? 0.35 * dt : held.v[0], held.idle ? 0 : held.v[1]); held.v = held.v.map(v => v * 0.94); }
      relax();
      if (held.out && held.k === 0) { const l = live.get(held.i); if (held.soft) { l.o.children[0].geometry.dispose(); figs.remove(l.o); tags.remove(l.tag); live.delete(held.i); } held = null; dirty = true; }   // расправленная встаёт заново: по размеру доски
    }
    for (const [i, f] of live) { const u = near(f.up, i === sel && !held ? 1 : 0, 0.25); if (u !== f.up) { f.up = u; dirty = true; } }
    if (!dirty) return;
    dirty = false; fill();
    const zc = top - H / 2 - scroll;
    camera.position.set(look[0] * W * 0.12, -D, zc + D * 0.16 + look[1] * H * 0.08); camera.lookAt(0, 0, zc); camera.updateMatrixWorld();
    sun.position.set(-2.6, -7, zc + 2.6); sun.target.position.set(0, 0, zc);
    for (const [i, f] of live) {
      const [x, z] = home(i), o = f.o, { foot, r } = o.userData, h = held?.i === i ? ease(held.k) : 0;
      o.position.set(x, -0.02 - f.up * 0.1, z + foot + f.up * 0.05); o.quaternion.copy(yaw(i));
      o.children[0].castShadow = h < 0.05;
      if (!h) continue;
      const half = Math.tan(15 * Math.PI / 180) * Math.min(1, camera.aspect), d = r / (0.62 * half) * held.zoom;   // в руках фигурка — на две трети экрана
      o.position.lerp(V.set(0, 0, -d).applyMatrix4(camera.matrixWorld), h); o.quaternion.slerp(held.q, h);
    }
    dim.visible = !!held; if (held) { dim.material.opacity = 0.72 * ease(held.k); dim.position.set(0, -1.3, zc); }
    retro.draw({ scene, camera, back: [wood], top: [tags, dim], paper: figs, mats });
  }
  const turn = (a, b) => { held.q.premultiply(Q.setFromAxisAngle(Z, a)).premultiply(Q.setFromAxisAngle(X, b)); dirty = true; };

  // ---------- рука ----------
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function at(ev) {   // номер фигурки под курсором или −1: ячейка на доске
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2), camera);
    if (!ray.ray.intersectPlane(ground, V)) return -1;
    const c = Math.floor(V.x + cols / 2), i = Math.floor((FIG + 0.15 - V.z) / ROW) * cols + c;
    return c >= 0 && c < cols && i >= 0 && i < items.length ? i : -1;
  }
  function take(i) { if (held || !items[i]) return; sel = i; held = { i, k: 0, q: yaw(i).premultiply(new THREE.Quaternion().setFromAxisAngle(X, 0.45)), v: [0, 0], zoom: 1, idle: !matchMedia('(prefers-reduced-motion: reduce)').matches }; dirty = true; pick(items[i]); }
  function put() { if (!held || held.out) return false; held.out = true; held.drag = held.pull = null; if (held.soft) held.soft.hand = null; pick(null); return true; }
  let down = null;
  canvas.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary) return;
    canvas.setPointerCapture(ev.pointerId); down = { x: ev.clientX, y: ev.clientY, s: scrollTo, moved: false };
    if (held && !held.out) { held.v = [0, 0]; if (hold(ev)) held.pull = true; else held.drag = true; }
  });
  canvas.addEventListener('pointermove', ev => {
    const r = canvas.getBoundingClientRect();
    if (ev.pointerType === 'mouse' && !held) lookTo = [(ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2];
    if (!down) { if (ev.pointerType === 'mouse' && !held) { sel = at(ev); canvas.style.cursor = sel < 0 ? '' : 'pointer'; } return; }
    if (held?.pull) { down.moved = true; canvas.style.cursor = 'grabbing'; return lead(ev); }
    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) down.moved = true;
    if (!down.moved) return;
    if (held?.drag) { held.idle = false; canvas.style.cursor = 'grabbing'; held.v = [ev.movementX * 0.01, ev.movementY * 0.01]; turn(...held.v); }
    else if (!held) scrollTo = Math.max(0, Math.min(maxScroll(), down.s - (ev.clientY - down.y) / r.height * H));
  });
  const up = ev => {
    if (!down) return;
    const { moved } = down; down = null; canvas.style.cursor = held ? 'grab' : '';
    if (held?.pull) { held.pull = false; held.soft.hand = null; const s = pack(held.soft); for (const k of geos.keys()) if (k === 'pose' + items[held.i].t || k === 'fold' + items[held.i].t) geos.delete(k); return posed(items[held.i], s); }
    if (held) { held.drag = null; if (!moved && ev.type === 'pointerup') { const r = canvas.getBoundingClientRect(); if (Math.hypot(ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2) > Math.min(r.width, r.height) * 0.33) put(); } return; }
    if (!moved && ev.type === 'pointerup') { const i = at(ev); if (i >= 0) { take(i); canvas.style.cursor = 'grab'; } }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    if (held) { held.zoom = Math.max(0.6, Math.min(1.8, held.zoom * Math.exp(ev.deltaY * 0.001))); dirty = true; } else scrollTo = Math.max(0, Math.min(maxScroll(), scrollTo + ev.deltaY / canvas.clientHeight * H));
  }, { passive: false });
  function key(k) {   // стрелки — выбрать, в руках — крутить; Enter — взять
    const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (held && d) { held.idle = false; held.v = [d[0] * 0.09, d[1] * 0.09]; return true; }
    if (held || !items.length || (k !== 'enter' && !d)) return false;
    if (k === 'enter') { take(Math.max(0, sel)); return true; }
    sel = sel < 0 ? 0 : Math.max(0, Math.min(items.length - 1, sel + d[0] + d[1] * cols));
    const z = Math.floor(sel / cols) * ROW; scrollTo = Math.max(0, Math.min(maxScroll(), Math.max(z + top + 0.4 - H, Math.min(z, scrollTo)))); return true;
  }

  return {
    show(list) { items = list; held = null; sel = -1; scroll = scrollTo = 0; paint(); paperT.needsUpdate = true; plates.clear(); layout(); fonts(); },   // вид, шрифт и язык могли смениться
    fits, resize: layout, tick, put, key, take, redraw: () => { dirty = true; },
    geo: x => shape(figure(x)),
    state: () => ({ held: held?.i ?? null, k: held?.k ?? 0, q: held?.q.toArray(), live: live.size, names: items.map(name), scroll, max: maxScroll(), cols }),
    screen(i) { const [x, z] = home(i), r = canvas.getBoundingClientRect(), v = new THREE.Vector3(x, 0, z + 0.35).project(camera); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; },
  };
}
