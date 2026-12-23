// Export: draws folded paper as SVG, in the manner of printed origami diagrams.
// Used by the game (freestyle export) and by tools/export-samples.mjs. No DOM needed, so it also runs in Node.
//
// A frame is { st, op, say } : the model before a step and the step to do on it.
//   op.kind 'fold' : { from, to, moving, tuck }  (moving = the facets that fold, before folding)
//   op.kind 'turn' : turn the model over;  'rotate' : { deg };  'done' : the finished model.
import * as F from './engine.js';

const INK = '#100b27', VALLEY = '#2d535b', MOUNTAIN = '#a75b80', ARROW = '#732d72';
const DEF_PRINT = { front: '569082', back: 'c9dab8' };
const r2 = v => Math.round(v * 100) / 100;
const pts = a => a.map(p => `${r2(p[0])},${r2(p[1])}`).join(' ');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Patterns printed on paper, in paper units (one tile = half a unit), drawn under each facet's own transform.
export function defs(id, print = DEF_PRINT) {
  const tile = (side, kind) => {
    const c = '#' + print[side], light = parseInt(print[side].slice(0, 2), 16) + parseInt(print[side].slice(2, 4), 16) + parseInt(print[side].slice(4), 16) > 540;
    const ink = light ? 'rgba(16,11,39,.18)' : 'rgba(255,255,255,.3)';
    const body = kind === 'dots' ? `<circle cx=".125" cy=".125" r=".04" fill="${ink}"/><circle cx=".375" cy=".375" r=".04" fill="${ink}"/>`
      : kind === 'waves' ? `<path d="M0 .12q.125-.08.25 0t.25 0M0 .37q.125-.08.25 0t.25 0" fill="none" stroke="${ink}" stroke-width=".03"/>`
      : `<path d="M-.1 .1L.1 -.1M0 .5L.5 0M.4 .6L.6 .4" stroke="${ink}" stroke-width=".08"/>`;
    return `<pattern id="${id}-${side}" width=".5" height=".5" patternUnits="userSpaceOnUse"><rect width=".5" height=".5" fill="${c}"/>${body}</pattern>`;
  };
  return ['front', 'back'].map(s => print.pattern?.[s] ? tile(s, print.pattern[s]) : '').join('');
}
const fillOf = (id, print, side) => (print.pattern?.[side] ? `url(#${id}-${side})` : '#' + print[side]);

// The model as an SVG group. T maps world to picture coordinates: [sx, ox, oy] (y flipped).
export function model(st, T, id, print = DEF_PRINT, opts = {}) {
  const [s, ox, oy] = T, out = [];
  const fs = st.facets.slice().sort((a, b) => a.z - b.z);
  for (const f of fs) {
    const M = f.M, side = F.det(M) > 0 ? 'front' : 'back';
    // paper -> world -> picture, as one SVG matrix
    const m = [s * M[0], -s * M[1], s * M[2], -s * M[3], ox + s * M[4], oy - s * M[5]];
    const marks = (print.marks || []).filter(k => k.side === side).map(k => k.k === 'dot'
      ? `<circle cx="${k.pts[0][0]}" cy="${k.pts[0][1]}" r="${k.r}" fill="#${k.col}"/>` : `<polygon points="${pts(k.pts)}" fill="#${k.col}"/>`).join('');
    const cid = `${id}-c${CID++}`;          // unique across every model in one document
    out.push(`<g transform="matrix(${m.map(r2v).join(' ')})">` +
      (marks ? `<clipPath id="${cid}"><polygon points="${pts(f.src)}"/></clipPath>` : '') +
      `<polygon points="${pts(f.src)}" fill="${fillOf(id, print, side)}" stroke="${INK}" stroke-opacity=".85" stroke-width="${opts.line || 1.2}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
      (marks ? `<g clip-path="url(#${cid})">${marks}</g>` : '') + '</g>');
  }
  return out.join('');
}
const r2v = v => Math.round(v * 1e4) / 1e4;
let CID = 0;

// Where a fold's crease crosses the layers that move: the segment of the fold line inside them.
function creaseSegment(op) {
  const [a, b] = [op.from, op.to], P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  let lo = Infinity, hi = -Infinity;
  for (const f of op.moving) {
    const poly = F.world(f);
    // clip the line P + t d against this convex polygon
    let t0 = -1e9, t1 = 1e9;
    const cw = F.area(poly) < 0 ? -1 : 1;
    for (let i = 0; i < poly.length && t0 <= t1; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], e = [q[0] - p[0], q[1] - p[1]];
      const n = [cw * e[1], -cw * e[0]];                  // outward normal
      const num = (P[0] - p[0]) * n[0] + (P[1] - p[1]) * n[1], den = d[0] * n[0] + d[1] * n[1];
      // the crease often runs exactly along an edge of the moving layers (they were split there): count it as inside
      if (Math.abs(den) < 1e-9) { if (num > 1e-6) t1 = -1e9; continue; }
      const t = -num / den;
      if (den > 0) t1 = Math.min(t1, t); else t0 = Math.max(t0, t);
    }
    if (t0 <= t1) { lo = Math.min(lo, t0); hi = Math.max(hi, t1); }
  }
  if (!isFinite(lo)) return null;
  const ext = 0.08 * (hi - lo) + 0.05;
  return [[P[0] + d[0] * (lo - ext), P[1] + d[1] * (lo - ext)], [P[0] + d[0] * (hi + ext), P[1] + d[1] * (hi + ext)]];
}

// The symbols drawn over a frame: the crease, the fold arrow, turn-over and rotate signs.
function symbols(fr, T, w, h) {
  const [s, ox, oy] = T, S = p => [ox + s * p[0], oy - s * p[1]], op = fr.op, out = [];
  if (op.kind === 'fold') {
    const seg = creaseSegment(op);
    if (seg) {
      const [p, q] = seg.map(S);
      out.push(op.tuck
        ? `<line x1="${r2(p[0])}" y1="${r2(p[1])}" x2="${r2(q[0])}" y2="${r2(q[1])}" stroke="${MOUNTAIN}" stroke-width="2.2" stroke-dasharray="9 4 2 4"/>`
        : `<line x1="${r2(p[0])}" y1="${r2(p[1])}" x2="${r2(q[0])}" y2="${r2(q[1])}" stroke="${VALLEY}" stroke-width="2.2" stroke-dasharray="8 5"/>`);
    }
    // the arrow arcs from the point that moves to where it lands
    const a = S(op.from), b = S(op.to), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], bend = Math.min(0.32 * L, 40);
    const c = [m[0] + n[0] * bend, m[1] + n[1] * bend];
    const t = [b[0] - c[0], b[1] - c[1]], tl = Math.hypot(t[0], t[1]) || 1, u = [t[0] / tl, t[1] / tl], v = [-u[1], u[0]];
    const head = [[b[0], b[1]], [b[0] - 11 * u[0] + 5 * v[0], b[1] - 11 * u[1] + 5 * v[1]], [b[0] - 11 * u[0] - 5 * v[0], b[1] - 11 * u[1] - 5 * v[1]]];
    out.push(`<path d="M${r2(a[0])} ${r2(a[1])}Q${r2(c[0])} ${r2(c[1])} ${r2(b[0] - 6 * u[0])} ${r2(b[1] - 6 * u[1])}" fill="none" stroke="${ARROW}" stroke-width="2.2" stroke-linecap="round"/>`,
      `<polygon points="${pts(head)}" fill="${ARROW}"/>`, `<circle cx="${r2(a[0])}" cy="${r2(a[1])}" r="3.5" fill="#fff" stroke="${ARROW}" stroke-width="1.6"/>`);
    if (op.tuck) out.push(`<path d="M${r2(b[0] + 14 * v[0])} ${r2(b[1] + 14 * v[1])}l${r2(-8 * v[0] + 6 * u[0])} ${r2(-8 * v[1] + 6 * u[1])}" stroke="${ARROW}" stroke-width="2" fill="none"/>`);
  }
  if (op.kind === 'turn' || fr.turnAfter) {
    // turn over: a looping arrow, bottom right
    const x = w - 34, y = h - 30;
    out.push(`<g transform="translate(${x} ${y})" fill="none" stroke="${ARROW}" stroke-width="2.2" stroke-linecap="round"><path d="M-14 4a14 9 0 1 0 14 -12"/><path d="M-2 -13l3 5-6 1" fill="${ARROW}"/></g>`);
  }
  if (op.kind === 'rotate') {
    const x = 34, y = h - 32, sgn = op.deg < 0 ? 1 : -1;    // bottom left: the turn-over sign takes the right
    out.push(`<g transform="translate(${x} ${y})" stroke="${ARROW}" stroke-width="2.2" fill="none" stroke-linecap="round"><path d="M-12 0a12 12 0 1 ${sgn > 0 ? 1 : 0} 12 -12"/></g><text x="${x - 4}" y="${y + 5}" font-size="12" font-weight="700" fill="${ARROW}" text-anchor="middle">${Math.abs(op.deg)}°</text>`);
  }
  return out.join('');
}

// The model with its step symbols, for a w x h picture.
export function picture(fr, T, w, h, id, print) { return model(fr.st, T, id, print) + symbols(fr, T, w, h); }

// Fit a set of states into a w x h box with the same scale for all, each centred on its own box.
export function fitter(states, w, h, pad = 14) {
  const span = states.reduce((m, st) => { const b = F.bbox(F.allPts(st)); return [Math.max(m[0], b.w), Math.max(m[1], b.h)]; }, [0, 0]);
  const s = Math.min((w - 2 * pad) / span[0], (h - 2 * pad) / span[1]);
  return st => { const b = F.bbox(F.allPts(st)); return [s, w / 2 - b.cx * s, h / 2 + b.cy * s]; };
}

// Wrap text to lines of at most n characters.
export function wrap(text, n) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) { if ((line + ' ' + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
  if (line) out.push(line);
  return out;
}

// One step cell: number, model with symbols, caption.
export function cell(fr, i, w, h, T, id, print, font = 'Atkinson Hyperlegible, sans-serif') {
  const capH = 62, picH = h - capH, lines = wrap(fr.say || '', Math.floor(w / 6.9)).slice(0, 4);
  return `<g>${model(fr.st, T, `${id}`, print)}${symbols(fr, T, w, picH)}` +
    `<text x="10" y="24" font-family="${font}" font-size="20" font-weight="700" fill="${INK}">${i}</text>` +
    lines.map((l, k) => `<text x="${w / 2}" y="${picH + 8 + k * 14}" text-anchor="middle" font-family="${font}" font-size="12" fill="${INK}">${esc(l)}</text>`).join('') + '</g>';
}

// The crease pattern: the flat sheet with every crease, valley or mountain as seen from the front.
export function creasePattern(st, paper, size, id) {
  const b = F.bbox(paper), s = (size - 24) / Math.max(b.w, b.h), X = p => [12 + (p[0] - b.x0) * s, size - 12 - (p[1] - b.y0) * s];
  const key = (p, q) => { const k = p => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`; return [k(p), k(q)].sort().join('|'); };
  const edges = new Map();
  for (const f of st.facets) f.src.forEach((p, i) => { const q = f.src[(i + 1) % f.src.length], k = key(p, q); (edges.get(k) || edges.set(k, { p, q, fs: [] }).get(k)).fs.push(f); });
  const lines = [];
  for (const { p, q, fs } of edges.values()) {
    if (fs.length !== 2) continue;
    const [f, g] = fs, same = f.M.every((v, i) => Math.abs(v - g.M[i]) < 1e-7);
    if (same) continue;
    // seen from the front: the layer that faces up is the base; if the other lies above it, the crease is a valley
    const up = F.det(f.M) > 0 ? f : g, other = up === f ? g : f, valley = other.z > up.z;
    const [a, c] = [X(p), X(q)];
    lines.push(`<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(c[0])}" y2="${r2(c[1])}" stroke="${valley ? VALLEY : MOUNTAIN}" stroke-width="2" ${valley ? 'stroke-dasharray="7 4"' : 'stroke-dasharray="9 3 2 3"'}/>`);
  }
  return `<polygon points="${pts(paper.map(X))}" fill="#fffaf5" stroke="${INK}" stroke-width="2"/>${lines.join('')}`;
}

// Build frames from a list of states and ops; a turn-over joins the frame before it, as in printed diagrams.
export function frames(steps) {
  const out = [];
  for (const s of steps) {
    if (s.op.kind === 'turn' && out.length && out[out.length - 1].op.kind !== 'done') {
      const prev = out[out.length - 1]; prev.turnAfter = true; prev.say = (prev.say ? prev.say + ' ' : '') + (s.say || 'Turn over.'); continue;
    }
    out.push({ ...s });
  }
  return out;
}
export const LEGEND = { VALLEY, MOUNTAIN, ARROW, INK };

// ---- whole pictures -----------------------------------------------------------------------------------
// m = { name, print, paper, start (a line of text), steps (frames), final (state), folds }
const FONT = "'Atkinson Hyperlegible', Arial, sans-serif";
export const svgDoc = (w, h, body, bg = '#fffaf5') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;
const WALL = '<pattern id="foam" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="6" cy="8" r="1.3" fill="#ffddcb"/><circle cx="27" cy="18" r="1" fill="#cd7a87" opacity=".5"/><circle cx="15" cy="33" r="1.4" fill="#ffddcb"/></pattern>';

// The postcard: the finished model on the wall, its name, and the steps as small pictures.
export function postcard(m, W = 540, H = 675) {
  const id = 'pc', big = fitter([m.final], W - 120, 380, 10)(m.final);
  const thumbs = m.steps.filter(s => s.op.kind !== 'done'), tw = Math.min(64, (W - 60) / Math.max(1, thumbs.length)), fit = fitter(thumbs.length ? thumbs.map(s => s.st) : [m.final], tw, tw, 4);
  let body = `<defs>${defs(id, m.print)}${WALL}</defs><rect width="${W}" height="${H}" fill="#f3b5a8"/><rect width="${W}" height="${H}" fill="url(#foam)"/>
    <g transform="translate(60 70)">${model(m.final, big, id, m.print, { line: 1.6 })}</g>
    <text x="${W / 2}" y="500" text-anchor="middle" font-size="44" font-weight="700" fill="${INK}">${esc(m.name)}</text>
    <text x="${W / 2}" y="530" text-anchor="middle" font-size="16" fill="#53315a">Folded in ${m.folds} fold${m.folds === 1 ? '' : 's'} · Fold to fit</text>`;
  thumbs.forEach((fr, i) => { const x = 30 + i * tw + (W - 60 - thumbs.length * tw) / 2; body += `<g transform="translate(${r2(x)} 570)">${model(fr.st, fit(fr.st), id, m.print, { line: .8 })}</g>`; });
  return svgDoc(W, H, body);
}

// The phone strip: one step per row, picture left, number and caption right. from/to pick rows (for pages).
export function strip(m, from = 0, to = m.steps.length, head = true) {
  const W = 390, rh = 150, top = head ? 90 : 14, rows = m.steps.slice(from, to), H = top + rows.length * rh + 6, id = 'st';
  const fit = fitter(m.steps.map(s => s.st), 170, rh - 10, 12);
  let body = `<defs>${defs(id, m.print)}</defs>` + (head ? `<text x="20" y="46" font-size="30" font-weight="700" fill="${INK}">${esc(m.name)}</text><text x="20" y="72" font-size="14" fill="#53315a">${esc(m.start)}</text>` : '');
  rows.forEach((fr, k) => {
    const i = from + k, y = top + k * rh;
    body += `<g transform="translate(10 ${y})"><rect width="${W - 20}" height="${rh - 8}" fill="#fff" stroke="#eadcd6"/>` + picture(fr, fit(fr.st), 170, rh - 10, id, m.print) +
      `<text x="186" y="40" font-size="22" font-weight="700" fill="${ARROW}">${fr.op.kind === 'done' ? '✓' : i + 1}</text>` +
      wrap(fr.say || '', 22).slice(0, 5).map((l, j) => `<text x="186" y="${64 + j * 18}" font-size="14.5" fill="${INK}">${esc(l)}</text>`).join('') + '</g>';
  });
  return svgDoc(W, H, body);
}
