// Canvas drawing: the foam wall with its hole, paper layers, previews, cursor and loupe.
import * as F from './engine.js';

// Wisteric 17 palette (Lospec): #c9dab8 #86c1a3 #569082 #2d535b #162841 #100b27 #331541 #732d72
// #a75b80 #cd7a87 #f3b5a8 #ffddcb #e6c9c3 #cea3ad #b37fa1 #8d5489 #53315a
const hex = h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
export const COL = {
  wall: hex('f3b5a8'), wallHi: hex('ffddcb'), wallDark: hex('a75b80'), hole: hex('100b27'), holeLit: hex('331541'),
  front: hex('569082'), back: hex('c9dab8'), ink: hex('100b27'), accent: hex('732d72'), bad: hex('cd7a87'), badLine: hex('331541'), white: [255, 255, 255]
};
export const rgba = (c, a = 1, f = 1) => `rgba(${Math.round(Math.min(255, c[0] * f))},${Math.round(Math.min(255, c[1] * f))},${Math.round(Math.min(255, c[2] * f))},${a})`;

function speckle(size, n, colors) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  for (let i = 0; i < n; i++) { x.fillStyle = colors[i % colors.length]; const r = Math.random() * 1.6 + 0.4; x.beginPath(); x.arc(Math.random() * size, Math.random() * size, r, 0, 7); x.fill(); }
  return c;
}
function fibres(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); x.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    x.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.07)'; x.lineWidth = Math.random() * 0.8 + 0.3;
    const px = Math.random() * size, py = Math.random() * size, a = Math.random() * Math.PI, l = Math.random() * 10 + 3;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  return c;
}

// Patterns printed on a paper side, drawn in paper units (one tile = half a unit).
function printTile(kind, rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), ink = `rgba(${rgb.map(v => Math.round(v * 0.72)).join(',')},.55)`, light = rgb[0] + rgb[1] + rgb[2] > 540;
  const hi = light ? `rgba(${rgb.map(v => Math.round(v * 0.8)).join(',')},.7)` : 'rgba(255,255,255,.28)';
  if (kind === 'dots') { [[16, 16, 5], [48, 48, 5], [48, 16, 2.4], [16, 48, 2.4]].forEach(([px, py, r], i) => { x.fillStyle = i < 2 ? hi : ink; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }); }
  else if (kind === 'stripes') { x.fillStyle = hi; for (let i = -64; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 12, 0); x.lineTo(i + 12 + 64, 64); x.lineTo(i + 64, 64); x.fill(); } }
  else if (kind === 'waves') { x.strokeStyle = hi; x.lineWidth = 4; for (let y = 8; y < 64; y += 21) { x.beginPath(); for (let px = 0; px <= 64; px += 4) x.lineTo(px, y + 5 * Math.sin(px / 64 * 2 * Math.PI)); x.stroke(); } }
  return c;
}
// The affine map taking a piece's paper polygon (src) to its screen polygon, from its widest three corners.
function pieceMap(src, pts) {
  let best = null, area = 0;
  for (let i = 1; i < src.length - 1; i++) for (let j = i + 1; j < src.length; j++) {
    const a = Math.abs((src[i][0] - src[0][0]) * (src[j][1] - src[0][1]) - (src[j][0] - src[0][0]) * (src[i][1] - src[0][1]));
    if (a > area) { area = a; best = [0, i, j]; }
  }
  return best && area > 1e-9 ? F.affineFrom(best.map(k => src[k]), best.map(k => pts[k])) : null;
}

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.W = 0; this.H = 0; this.dpr = 1; this.view = { sc: 50, ox: 0, oy: 0 }; this.box = null;
    this.foam = this.ctx.createPattern(speckle(96, 170, ['rgba(255,221,203,.55)', 'rgba(205,122,135,.30)', 'rgba(255,255,255,.25)']), 'repeat');
    this.grain = this.ctx.createPattern(fibres(120), 'repeat');
    this.print = null;
  }
  // A level's printed paper: a colour per side, optional patterns and marks (eyes, noses) in paper coordinates.
  setPrint(p) {
    if (!p) { this.print = null; return; }
    const pr = { front: hex(p.front), back: hex(p.back), pattern: {}, marks: p.marks || [] };
    for (const side of ['front', 'back']) {
      const k = p.pattern?.[side]; if (!k) continue;
      const pat = this.ctx.createPattern(printTile(k, pr[side]), 'repeat');
      pat.setTransform(new DOMMatrix().scale(1 / 128));
      pr.pattern[side] = pat;
    }
    this.print = pr;
  }
  // Patterns and marks for one piece, drawn in its paper coordinates and clipped to it.
  printOn(p) {
    const pr = this.print, pat = pr.pattern[p.side], marks = pr.marks.filter(m => m.side === p.side);
    if (!p.src || (!pat && !marks.length)) return;
    const A = pieceMap(p.src, p.pts); if (!A) return;
    const c = this.ctx, d = this.dpr, b = F.bbox(p.src);
    c.save(); c.beginPath(); this.path(p.pts); c.clip();
    c.setTransform(d * A[0], d * A[1], d * A[2], d * A[3], d * A[4], d * A[5]);
    if (pat) { c.fillStyle = pat; c.fillRect(b.x0, b.y0, b.w, b.h); }
    for (const m of marks) {
      c.fillStyle = '#' + m.col; c.beginPath();
      if (m.k === 'dot') c.arc(m.pts[0][0], m.pts[0][1], m.r, 0, 7); else this.path(m.pts);
      c.fill();
      if (m.k === 'dot' && m.r < 0.09 && m.col === '100b27') { c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(m.pts[0][0] + m.r * 0.3, m.pts[0][1] + m.r * 0.3, m.r * 0.32, 0, 7); c.fill(); }
    }
    c.restore();
  }
  resize() {
    const r = this.cv.getBoundingClientRect(); this.W = r.width; this.H = r.height; this.dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr); this.fit();
  }
  // Fit the world box into the canvas; `top` keeps a band clear for the hint bubble.
  // Fit the box into the stage minus the space the tool panel takes (ins: {t, r, b, l} in px), then apply the
  // player's camera on top: zoom k about the fitted view, and a pan (tx, ty) in px.
  fit(box, ins) {
    if (box) this.box = box; if (ins) this.ins = ins; if (!this.box || !this.W) return;
    const pad = 18, b = this.box, n = this.ins || { t: 0, r: 0, b: 0, l: 0 };
    const w = this.W - n.l - n.r, h = this.H - n.t - n.b;
    const sc = Math.min((w - 2 * pad) / b.w, (h - 2 * pad) / b.h), ox = n.l + w / 2 - b.cx * sc, oy = n.t + h / 2 + b.cy * sc;
    this.base = { sc, ox, oy }; this.applyCam();
  }
  applyCam() {
    const c = this.cam || (this.cam = { k: 1, tx: 0, ty: 0 }), B = this.base; if (!B) return;
    this.view.sc = B.sc * c.k; this.view.ox = B.ox * c.k + c.tx; this.view.oy = B.oy * c.k + c.ty;
  }
  resetCam() { this.cam = { k: 1, tx: 0, ty: 0 }; this.applyCam(); }
  // Zoom by f keeping the screen point (px, py) still; the zoom stays between 0.4x and 8x of the fitted view.
  zoomAt(px, py, f) {
    const c = this.cam || (this.cam = { k: 1, tx: 0, ty: 0 }), B = this.base; if (!B) return;
    const k = Math.min(8, Math.max(0.4, c.k * f)); f = k / c.k;
    const ox = px - (px - this.view.ox) * f, oy = py - (py - this.view.oy) * f;
    c.k = k; c.tx = ox - B.ox * k; c.ty = oy - B.oy * k; this.applyCam();
  }
  pan(dx, dy) { const c = this.cam || (this.cam = { k: 1, tx: 0, ty: 0 }); c.tx += dx; c.ty += dy; this.applyCam(); }
  toS(p) { return [this.view.ox + p[0] * this.view.sc, this.view.oy - p[1] * this.view.sc]; }
  toW(x, y) { return [(x - this.view.ox) / this.view.sc, (this.view.oy - y) / this.view.sc]; }
  begin() { const c = this.ctx; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.W, this.H); }
  path(pts) { const c = this.ctx; c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }

  // ----- the wall -----
  wall(holes) {
    const c = this.ctx, W = this.W, H = this.H;
    c.fillStyle = rgba(COL.wall); c.fillRect(0, 0, W, H);
    c.fillStyle = this.foam; c.fillRect(0, 0, W, H);
    const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(115,45,114,.30)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
    if (!holes.length) return;              // freestyle: a wall with no hole
    const hp = holes.map(h => h.map(p => this.toS(p)));
    const b = F.bbox(hp.flat());
    // backstage: dark with a spotlight
    c.save(); c.beginPath(); hp.forEach(p => this.path(p));
    const g = c.createRadialGradient(b.cx, b.cy - b.h * 0.2, 0, b.cx, b.cy, Math.max(b.w, b.h) * 0.8);
    g.addColorStop(0, rgba(COL.holeLit)); g.addColorStop(1, rgba(COL.hole)); c.fillStyle = g; c.fill(); c.clip();
    // faint unit grid to judge sizes
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 1; c.beginPath();
    const [x0, y1] = this.toW(0, 0), [x1, y0] = this.toW(W, H);
    for (let x = Math.ceil(x0); x <= x1; x++) { const p = this.toS([x, 0]); c.moveTo(p[0], 0); c.lineTo(p[0], H); }
    for (let y = Math.ceil(y0); y <= y1; y++) { const p = this.toS([0, y]); c.moveTo(0, p[1]); c.lineTo(W, p[1]); }
    c.stroke();
    // depth: the cut foam's inner face, then an inner shadow
    c.beginPath(); c.rect(-W, -H, 3 * W, 3 * H); hp.forEach(p => this.path(p));
    c.shadowColor = 'rgba(16,11,39,.8)'; c.shadowBlur = 22; c.shadowOffsetY = 9; c.fillStyle = rgba(COL.wallDark); c.fill('evenodd');
    c.restore();
    c.save(); c.beginPath(); hp.forEach(p => this.path(p)); c.lineJoin = 'round';
    c.strokeStyle = 'rgba(115,45,114,.6)'; c.lineWidth = 3; c.stroke();
    c.strokeStyle = 'rgba(255,221,203,.95)'; c.lineWidth = 1.2; c.stroke(); c.restore();
  }

  // The finished figure, faint, inside the hole: what the folded paper should look like.
  ghost(facets, holes) {
    if (!facets) return; const c = this.ctx;
    c.save(); c.beginPath(); holes.forEach(h => this.path(h.map(p => this.toS(p)))); c.clip();
    c.globalAlpha = 0.38; this.pieces(this.flat(facets), false, 0, true); c.restore();
  }
  // ----- paper -----
  // pieces: {pts (screen), fl, side, shade, z}. Same-layer runs fill as one path, so no seams.
  pieces(ps, lifted, glow, ghost) {
    const c = this.ctx;
    for (let i = 0; i < ps.length;) {
      let j = i; const k = ps[i];
      while (j < ps.length && ps[j].z === k.z && ps[j].side === k.side) j++;
      const g = ps.slice(i, j);
      c.save(); c.beginPath(); g.forEach(p => this.path(p.pts));
      if (!ghost) { c.shadowColor = lifted ? 'rgba(16,11,39,.42)' : 'rgba(83,49,90,.38)'; c.shadowBlur = lifted ? 14 : 7; c.shadowOffsetY = lifted ? 6 : 3; }
      const pr = this.print;
      c.fillStyle = rgba(pr ? pr[k.side] : k.side === 'front' ? COL.front : COL.back, 1, k.shade); c.fill();
      c.shadowColor = 'transparent'; c.fillStyle = this.grain; c.fill();
      c.restore();
      if (pr) for (const p of g) this.printOn(p);
      if (glow) { c.save(); c.beginPath(); g.forEach(p => this.path(p.pts)); c.fillStyle = `rgba(255,255,255,${glow})`; c.fill(); c.restore(); }
      if (ghost) { i = j; continue; }
      c.save(); c.lineJoin = c.lineCap = 'round';
      for (const p of g) for (let e = 0; e < p.pts.length; e++) {
        const f = p.fl[e]; if (f === 'i') continue;
        const a = p.pts[e], b = p.pts[(e + 1) % p.pts.length];
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
        c.strokeStyle = f === 'b' ? (k.side === 'front' ? 'rgba(22,40,65,.85)' : 'rgba(45,83,91,.6)') : (k.side === 'front' ? 'rgba(201,218,184,.55)' : 'rgba(45,83,91,.35)');
        c.lineWidth = f === 'b' ? 1.4 : 1.1; c.stroke();
      }
      c.restore(); i = j;
    }
  }
  flat(facets, T) {
    return facets.slice().sort((a, b) => a.z - b.z).map(f => ({ src: f.src, pts: f.src.map(v => this.toS(T ? F.ap(T, F.ap(f.M, v)) : F.ap(f.M, v))), fl: f.fl, side: F.det(f.M) > 0 ? 'front' : 'back', shade: 1, z: f.z }));
  }
  blurFill(polys, a) {
    if (a <= 0.01) return; const c = this.ctx;
    c.save(); c.beginPath(); polys.forEach(p => this.path(p)); c.filter = 'blur(7px)'; c.fillStyle = `rgba(51,21,65,${a})`; c.fill(); c.restore();
  }
  // Turn facets about an in-plane axis (through A, unit normal n) by th, lifted and in perspective.
  spin(facets, A, n, th, lift, D, centre) {
    const cth = Math.cos(th), sth = Math.sin(th), up = cth >= 0;
    const proj = (w, flat) => {
      const d = (w[0] - A[0]) * n[0] + (w[1] - A[1]) * n[1];
      const x = w[0] + d * (cth - 1) * n[0], y = w[1] + d * (cth - 1) * n[1], h = d * sth + lift;
      if (flat) return [x + h * 0.12, y - h * 0.2];
      const k = D / (D - h); return [centre[0] + (x - centre[0]) * k, centre[1] + (y - centre[1]) * k];
    };
    this.blurFill(facets.map(f => F.world(f).map(w => this.toS(proj(w, true)))), 0.3 * Math.min(1, Math.abs(sth) + lift));
    const order = facets.slice().sort((a, b) => up ? a.z - b.z : b.z - a.z);
    this.pieces(order.map(f => ({ src: f.src, pts: f.src.map(v => this.toS(proj(F.ap(f.M, v)))), fl: f.fl, side: (F.det(f.M) > 0) === up ? 'front' : 'back', shade: 0.66 + 0.34 * Math.abs(cth), z: f.z })), true);
  }
  overhang(polys) {
    const c = this.ctx; if (!polys.length) return;
    c.save(); c.beginPath(); polys.forEach(p => this.path(p.map(q => this.toS(q))));
    c.fillStyle = rgba(COL.bad, .6); c.fill('evenodd'); c.clip('evenodd');
    c.strokeStyle = rgba(COL.badLine, .75); c.lineWidth = 2.5; c.beginPath();
    for (let x = -this.H; x < this.W; x += 10) { c.moveTo(x, this.H); c.lineTo(x + this.H, 0); }
    c.stroke(); c.restore();
  }
  // Small white dots where corners and midpoints snap.
  snapDots(points, a = 0.85) {
    const c = this.ctx; c.save();
    for (const q of points) { const p = this.toS(q.p); c.beginPath(); if (q.kind === 'mirror') { c.rect(p[0] - 2.2, p[1] - 2.2, 4.4, 4.4); } else c.arc(p[0], p[1], q.kind === 'corner' ? 3 : 2.2, 0, 7); c.fillStyle = `rgba(255,255,255,${a})`; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(16,11,39,.55)'; c.stroke(); }
    c.restore();
  }
  ring(p, r = 9, col = COL.accent, fill = false, pulse = 0) {
    const c = this.ctx; c.save();
    if (pulse) { c.beginPath(); c.arc(p[0], p[1], r + 6 * pulse, 0, 7); c.strokeStyle = rgba(col, 0.5 * (1 - pulse)); c.lineWidth = 3; c.stroke(); }
    c.beginPath(); c.arc(p[0], p[1], r, 0, 7);
    if (fill) { c.fillStyle = rgba(col); c.fill(); }
    c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 2; c.strokeStyle = rgba(col); c.stroke(); c.restore();
  }
  // Fold preview: tint what moves, crease line, white ghost where it lands.
  preview(pf, bad) {
    const c = this.ctx, b = this.box, L = 4 * (b.w + b.h), u = [-pf.n[1], pf.n[0]];
    const a = this.toS([pf.P[0] - u[0] * L, pf.P[1] - u[1] * L]), e = this.toS([pf.P[0] + u[0] * L, pf.P[1] + u[1] * L]);
    if (pf.ok) {
      c.save(); c.beginPath(); pf.moving.forEach(f => this.path(F.world(f).map(p => this.toS(p)))); c.fillStyle = rgba(COL.accent, .22); c.fill(); c.restore();
      c.save(); c.beginPath(); pf.moved.forEach(f => this.path(F.world(f).map(p => this.toS(p))));
      c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 10; c.fillStyle = 'rgba(255,221,203,.75)'; c.fill(); c.shadowColor = 'transparent';
      c.setLineDash([7, 5]); c.lineDashOffset = -performance.now() / 40; c.strokeStyle = rgba(COL.accent); c.lineWidth = 2.2; c.stroke(); c.restore();
    }
    c.save(); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(e[0], e[1]); c.setLineDash([12, 7]);
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 5; c.stroke(); c.strokeStyle = rgba(bad || !pf.ok ? COL.bad : COL.accent); c.lineWidth = 2.5; c.stroke(); c.restore();
  }
  // A crane step, drawn like an origami diagram: the point to grab, a curved arrow, and where it lands.
  stepGuide(a, b) {
    const c = this.ctx, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
    const cx = mx - dy * 0.25, cy = my + dx * 0.25;      // bend the arrow to one side
    c.save(); c.lineCap = 'round';
    for (const [w, col] of [[6, 'rgba(255,255,255,.85)'], [2.5, rgba(COL.accent)]]) {
      c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(cx, cy, b[0], b[1]); c.setLineDash([9, 6]); c.lineWidth = w; c.strokeStyle = col; c.stroke();
    }
    c.setLineDash([]);
    const ang = Math.atan2(b[1] - cy, b[0] - cx), hl = 12;
    c.beginPath(); c.moveTo(b[0], b[1]); c.lineTo(b[0] - hl * Math.cos(ang - 0.45), b[1] - hl * Math.sin(ang - 0.45)); c.lineTo(b[0] - hl * Math.cos(ang + 0.45), b[1] - hl * Math.sin(ang + 0.45)); c.closePath();
    c.fillStyle = rgba(COL.accent); c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    c.restore();
    this.ring(a, 10, COL.accent, true, (performance.now() % 1100) / 1100);
    this.ring(b, 9, COL.accent, false);
  }
  // Touch cursor: a stalk from the finger to a crosshair above it.
  cursor(finger, target, snapped) {
    const c = this.ctx; c.save();
    c.strokeStyle = 'rgba(16,11,39,.6)'; c.lineWidth = 2; c.setLineDash([3, 4]);
    c.beginPath(); c.moveTo(finger[0], finger[1]); c.lineTo(target[0], target[1]); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(finger[0], finger[1], 22, 0, 7); c.fillStyle = 'rgba(255,255,255,.25)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.stroke();
    c.restore();
    this.ring(target, snapped ? 10 : 6, snapped ? COL.accent : COL.ink, !snapped);
  }
  // Magnified copy of the area around `at`, in a corner away from the finger (Shift-style callout).
  loupe(at, finger, label) {
    const c = this.ctx, R = Math.min(64, this.W * 0.17), m = 12, zoom = 2.4, d = this.dpr;
    const n = this.ins || { t: 0, r: 0, b: 0, l: 0 }, xl = n.l + R + m, xr = this.W - n.r - R - m;
    let left = finger[0] > this.W / 2;
    const cy = Math.max(this.top || 0, n.t) + R + m;
    if (Math.hypot((left ? xl : xr) - at[0], cy - at[1]) < R * 1.4) left = !left;
    const cx = left ? xl : xr, s = R / zoom;
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 16; c.shadowOffsetY = 6; c.fillStyle = rgba(COL.hole); c.fill(); c.restore();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.cv, (at[0] - s) * d, (at[1] - s) * d, 2 * s * d, 2 * s * d, (cx - R) * d, (cy - R) * d, 2 * R * d, 2 * R * d);
    c.setTransform(d, 0, 0, d, 0, 0);
    c.strokeStyle = 'rgba(255,221,203,.9)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx - 9, cy); c.lineTo(cx + 9, cy); c.moveTo(cx, cy - 9); c.lineTo(cx, cy + 9); c.stroke();
    c.restore();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 2; c.strokeStyle = rgba(COL.ink); c.stroke(); c.restore();
    if (label) { c.save(); c.font = `600 12px ${getComputedStyle(document.documentElement).getPropertyValue('--font') || 'system-ui'}`; c.textAlign = 'center'; const w = c.measureText(label).width + 14; c.fillStyle = rgba(COL.ink); c.beginPath(); c.roundRect(cx - w / 2, cy + R - 4, w, 20, 10); c.fill(); c.fillStyle = '#fff'; c.fillText(label, cx, cy + R + 10); c.restore(); }
  }
}
