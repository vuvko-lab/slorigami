/* Fold to fit: geometry engine.
   The paper is a list of convex facets. Each facet keeps its shape in
   original paper coordinates (src), one flag per edge
   ('b' paper boundary, 'c' crease, 'i' invisible seam from splitting a
   non-convex sheet), an affine transform M from paper to world, and a
   layer number z (bigger is higher). Folding splits facets by a line and
   reflects one side on top; flips and rotations change every M. */
// ES module. Needs ClipperLib (clipper-lib 6.4.2) on globalThis for metrics().
const EPS = 1e-9;
const lib = () => globalThis.ClipperLib;

  // ---------- small geometry ----------
  const area = p => { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
  const ccw = p => area(p) < 0 ? p.slice().reverse() : p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const centroid = p => { let a = 0, x = 0, y = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n], c = q[0] * r[1] - r[0] * q[1]; a += c; x += (q[0] + r[0]) * c; y += (q[1] + r[1]) * c; } return [x / (3 * a), y / (3 * a)]; };
  const bbox = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }; };
  const inPoly = (pt, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

  // ---------- affine matrices [a,b,c,d,e,f]: x' = a x + c y + e, y' = b x + d y + f ----------
  const I = [1, 0, 0, 1, 0, 0];
  const ap = (M, p) => [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5]];
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  const det = M => M[0] * M[3] - M[1] * M[2];
  const reflect = (P, u) => { const a = 2 * u[0] * u[0] - 1, b = 2 * u[0] * u[1], d = 2 * u[1] * u[1] - 1; return [a, b, b, d, P[0] - (a * P[0] + b * P[1]), P[1] - (b * P[0] + d * P[1])]; };
  const rotate = (G, t) => { const c = Math.cos(t), s = Math.sin(t); return [c, s, -s, c, G[0] - (c * G[0] - s * G[1]), G[1] - (s * G[0] + c * G[1])]; };
  const translate = (dx, dy) => [1, 0, 0, 1, dx, dy];
  // Snap the linear part to exact common values so repeated turns stay exact.
  const NICE = [0, 1, -1, 0.5, -0.5, Math.SQRT1_2, -Math.SQRT1_2, Math.sqrt(3) / 2, -Math.sqrt(3) / 2];
  const clean = M => M.map((v, i) => { if (i < 4) for (const k of NICE) if (Math.abs(v - k) < 1e-9) return k; return Math.abs(v) < 1e-12 ? 0 : v; });

  // ---------- making a sheet from any simple polygon ----------
  function triangulate(poly) {
    const p = ccw(poly), idx = p.map((_, i) => i), tris = [];
    let guard = 0;
    while (idx.length > 3 && guard++ < 10000) {
      let cut = false;
      for (let k = 0; k < idx.length; k++) {
        const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
        const a = p[i0], b = p[i1], c = p[i2];
        if (cross(a, b, c) <= EPS) continue;
        let inside = false;
        for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; const q = p[j]; if (cross(a, b, q) >= -EPS && cross(b, c, q) >= -EPS && cross(c, a, q) >= -EPS) { inside = true; break; } }
        if (inside) continue;
        tris.push([i0, i1, i2]); idx.splice(k, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) tris.push(idx.slice());
    return { p, tris };
  }
  // Merge triangles into convex pieces (Hertel–Mehlhorn style).
  function convexPieces(poly) {
    const { p, tris } = triangulate(poly);
    let pieces = tris.map(t => t.slice());
    const convex = ring => { for (let i = 0, n = ring.length; i < n; i++) if (cross(p[ring[i]], p[ring[(i + 1) % n]], p[ring[(i + 2) % n]]) < -EPS) return false; return true; };
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) {
        const A = pieces[a], B = pieces[b];
        for (let i = 0; i < A.length; i++) {
          const u = A[i], v = A[(i + 1) % A.length];
          const j = B.findIndex((w, k) => w === v && B[(k + 1) % B.length] === u);
          if (j < 0) continue;
          // join: A from v around to u, then B from u around to v (skipping shared edge)
          const ring = [];
          for (let k = 0; k < A.length; k++) ring.push(A[(i + 1 + k) % A.length]);
          for (let k = 2; k < B.length; k++) ring.push(B[(j + k) % B.length]);
          if (convex(ring)) { pieces.splice(b, 1); pieces[a] = ring; merged = true; break outer; }
        }
      }
    }
    // Edge flags: boundary if the edge is an edge of the original polygon.
    const n = p.length;
    const isBoundary = (i, j) => (j === (i + 1) % n) || (i === (j + 1) % n);
    return pieces.map(r => ({ src: r.map(i => p[i].slice()), fl: r.map((i, k) => isBoundary(i, r[(k + 1) % r.length]) ? 'b' : 'i') }));
  }
  function makeSheet(poly, M) {
    return { facets: convexPieces(poly).map(f => ({ src: f.src, fl: f.fl, M: (M || I).slice(), z: 0 })) };
  }

  // A sheet already folded: each facet is a paper polygon, the world position of its first three corners, and a layer.
  function affineFrom(src, dst) {
    const [p0, p1, p2] = src, [q0, q1, q2] = dst;
    const a1 = p1[0] - p0[0], b1 = p1[1] - p0[1], a2 = p2[0] - p0[0], b2 = p2[1] - p0[1], D = a1 * b2 - a2 * b1;
    const u1 = q1[0] - q0[0], v1 = q1[1] - q0[1], u2 = q2[0] - q0[0], v2 = q2[1] - q0[1];
    const a = (u1 * b2 - u2 * b1) / D, c = (u2 * a1 - u1 * a2) / D, b = (v1 * b2 - v2 * b1) / D, d = (v2 * a1 - v1 * a2) / D;
    return clean([a, b, c, d, q0[0] - a * p0[0] - c * p0[1], q0[1] - b * p0[0] - d * p0[1]]);
  }
  function makeFolded(list) {
    return { facets: normZ(list.map(({ src, to, z, fl }) => ({ src: src.map(v => v.slice()), fl: fl || src.map(() => 'b'), M: affineFrom(src, to), z }))) };
  }

  // ---------- state helpers ----------
  const world = f => f.src.map(v => ap(f.M, v));
  const allPts = st => st.facets.flatMap(world);
  const centre = st => { const b = bbox(allPts(st)); return [b.cx, b.cy]; };
  const maxZ = st => st.facets.reduce((m, f) => Math.max(m, f.z), 0);
  function normZ(facets) { const zs = [...new Set(facets.map(f => f.z))].sort((a, b) => a - b), r = new Map(zs.map((z, i) => [z, i])); facets.forEach(f => { f.z = r.get(f.z); }); return facets; }
  const clone = st => ({ facets: st.facets.map(f => ({ src: f.src.map(v => v.slice()), fl: f.fl.slice(), M: f.M.slice(), z: f.z })) });
  const mapAll = (st, T, zf) => ({ facets: normZ(st.facets.map(f => ({ src: f.src, fl: f.fl, M: clean(mul(T, f.M)), z: zf ? zf(f.z) : f.z }))) });

  // Split one facet by the line {w : dot(w-P,n)=0}. Returns {pos, neg}.
  function split(f, P, n) {
    const w = world(f), s = w.map(q => (q[0] - P[0]) * n[0] + (q[1] - P[1]) * n[1]);
    const tol = EPS * 10;
    const sg = s.map(v => v > tol ? 1 : v < -tol ? -1 : 0);
    if (!sg.includes(-1)) return { pos: sg.includes(1) ? f : null, neg: null };
    if (!sg.includes(1)) return { pos: null, neg: f };
    // Insert crossing points.
    const V = [], S = [], F = [];
    const k = f.src.length;
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      V.push(f.src[i]); S.push(sg[i]); F.push(f.fl[i]);
      if (sg[i] * sg[j] < 0) {
        const t = s[i] / (s[i] - s[j]), a = f.src[i], b = f.src[j];
        V.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); S.push(0); F.push(f.fl[i]);
      }
    }
    const side = sign => {
      const keep = []; for (let i = 0; i < V.length; i++) if (S[i] === sign || S[i] === 0) keep.push(i);
      if (keep.length < 3) return null;
      const src = keep.map(i => V[i].slice()), fl = keep.map((i, q) => { const nx = keep[(q + 1) % keep.length]; return nx === (i + 1) % V.length ? F[i] : 'c'; });
      if (Math.abs(area(src)) < 1e-12) return null;
      return { src, fl, M: f.M.slice(), z: f.z };
    };
    return { pos: side(1), neg: side(-1) };
  }

  // Fold every layer on the side the line's normal n points to.
  // Two facets are the same piece of paper joined along an edge when, in paper coordinates, they share a segment.
  function sharesEdge(a, b) {
    for (let i = 0; i < a.length; i++) {
      const p = a[i], q = a[(i + 1) % a.length], d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(d[0], d[1]);
      if (L < 1e-9) continue;
      const u = [d[0] / L, d[1] / L];
      for (let j = 0; j < b.length; j++) {
        const r = b[j], s = b[(j + 1) % b.length];
        const off = x => (x[0] - p[0]) * u[1] - (x[1] - p[1]) * u[0], along = x => (x[0] - p[0]) * u[0] + (x[1] - p[1]) * u[1];
        if (Math.abs(off(r)) > 1e-7 || Math.abs(off(s)) > 1e-7) continue;
        const lo = Math.max(0, Math.min(along(r), along(s))), hi = Math.min(L, Math.max(along(r), along(s)));
        if (hi - lo > 1e-7) return true;
      }
    }
    return false;
  }
  const distToPoly = (pt, poly) => { if (inPoly(pt, poly)) return 0; let m = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(pt[0] - a[0] - t * dx, pt[1] - a[1] - t * dy)); } return m; };

  // Fold along the line {w : dot(w-P, n) = 0}; the side n points to moves.
  // By default every layer on that side folds. With opts.flap = a point, only the flap under that point folds:
  // the topmost layer there and every piece of paper joined to it on the moving side.
  function prepareFold(st, P, n, opts = {}) {
    let stat = [], moving = [];
    for (const f of st.facets) { const r = split(f, P, n); if (r.pos) moving.push(r.pos); if (r.neg) stat.push(r.neg); }
    // opts.within(facet) limits which layers may move at all; opts.select(facet) picks exactly which move.
    if (opts.within) { stat = stat.concat(moving.filter(f => !opts.within(f))); moving = moving.filter(f => opts.within(f)); }
    if (opts.select) { stat = stat.concat(moving.filter(f => !opts.select(f))); moving = moving.filter(f => opts.select(f)); }
    else if (opts.flap && moving.length) {
      const g = opts.flap;
      let seed = -1;
      moving.forEach((f, i) => { if (distToPoly(g, world(f)) < 1e-6 && (seed < 0 || f.z > moving[seed].z)) seed = i; });
      if (seed >= 0) {
        const inC = new Set([seed]), queue = [seed];
        // 'panel' joins only pieces lying flat together (same transform): one flat panel of paper, hinges cut.
        const sameM = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 1e-9);
        const joined = (a, b) => sharesEdge(a.src, b.src) && (opts.mode !== 'panel' || sameM(a.M, b.M));
        while (queue.length) { const i = queue.pop(); moving.forEach((f, j) => { if (!inC.has(j) && joined(moving[i], f)) { inC.add(j); queue.push(j); } }); }
        stat = stat.concat(moving.filter((_, i) => !inC.has(i)));
        moving = moving.filter((_, i) => inC.has(i));
      }
    }
    const A = list => list.reduce((s, f) => s + Math.abs(area(f.src)), 0);
    if (A(moving) < 1e-9) return { ok: false, why: 'nothing', P, n };
    if (A(stat) < 1e-9) return { ok: false, why: 'all', P, n };
    // Folded layers turn over, so their order reverses. By default they land on top (a valley fold towards you);
    // opts.above(facet) instead tucks them just above the staying layers it picks (as an inside-reverse fold does).
    const top = maxZ(st), R = reflect(P, [-n[1], n[0]]);
    let zOf = f => 2 * top + 1 - f.z;
    if (opts.above) {
      const base = stat.filter(opts.above).reduce((m, f) => Math.max(m, f.z), -1), span = Math.max(1, ...moving.map(f => f.z + 1));
      zOf = f => base + (span - f.z) / (span + 1);
    }
    const moved = moving.map(f => ({ src: f.src, fl: f.fl, M: clean(mul(R, f.M)), z: zOf(f) }));
    const result = { facets: normZ(stat.map(f => ({ ...f })).concat(moved)) };
    return { ok: true, stat, moving, moved, result, P, n };
  }
  // Turn the whole sheet over about a vertical ('h') or horizontal ('v') axis through its centre.
  function flip(st, dir) { const G = centre(st), u = dir === 'h' ? [0, 1] : [1, 0], top = maxZ(st); return mapAll(st, reflect(G, u), z => top - z); }
  function rotateState(st, t) { return mapAll(st, rotate(centre(st), t)); }
  function translateState(st, dx, dy) { return mapAll(st, translate(dx, dy)); }
  const hit = (st, p) => st.facets.some(f => inPoly(p, world(f)));

  // ---------- snapping ----------
  function paperSnaps(st) {
    const seen = new Map(), add = (p, kind) => { const key = Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5); if (!seen.has(key)) seen.set(key, { p, kind }); };
    for (const f of st.facets) { const w = world(f); w.forEach(p => add(p, 'corner')); }
    for (const f of st.facets) { const w = world(f); w.forEach((p, i) => { if (f.fl[i] !== 'i') { const q = w[(i + 1) % w.length]; add([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 'mid'); } }); }
    add(centre(st), 'centre');
    return [...seen.values()];
  }
  // Where `start` lands if the paper is folded along the line through any two of its corners
  // (origami's "fold along a line through two points"). Only lines that actually cross the paper count.
  function mirrorTargets(st, start) {
    const key = p => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5);
    const vs = [...new Map(st.facets.flatMap(world).map(p => [key(p), p])).values()];
    const seen = new Set([key(start)]), out = [];
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;
      const n = [-dy / L, dx / L], side = p => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
      const s0 = side(start); if (Math.abs(s0) < 1e-6) continue;
      let pos = false, neg = false;
      for (const v of vs) { const s = side(v); if (s > 1e-6) pos = true; else if (s < -1e-6) neg = true; }
      if (!pos || !neg) continue;
      const p = [start[0] - 2 * s0 * n[0], start[1] - 2 * s0 * n[1]], k = key(p);
      if (seen.has(k)) continue; seen.add(k); out.push({ p, kind: 'mirror' });
    }
    return out;
  }
  function holeSnaps(holes) {
    const out = [];
    for (const h of holes) { h.forEach((p, i) => { const q = h[(i + 1) % h.length]; out.push({ p, kind: 'corner' }, { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], kind: 'mid' }); }); out.push({ p: centroid(h), kind: 'centre' }); }
    return out;
  }

  // ---------- exact areas with Clipper ----------
  const SC = 1e6;
  const toC = p => ccw(p).map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) }));
  const fromC = p => p.map(q => [q.X / SC, q.Y / SC]);
  function exec(type, subj, clip) {
    const CL = lib(), c = new CL.Clipper(); c.AddPaths(subj, CL.PolyType.ptSubject, true); if (clip) c.AddPaths(clip, CL.PolyType.ptClip, true);
    const sol = []; c.Execute(type, sol, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero); return sol;
  }
  const areaC = paths => Math.abs(paths.reduce((a, p) => a + lib().Clipper.Area(p), 0)) / (SC * SC);
  function metrics(st, holes) {
    const CL = lib();
    const paper = exec(CL.ClipType.ctUnion, st.facets.map(f => toC(world(f))));
    const hole = exec(CL.ClipType.ctUnion, holes.map(toC));
    const inter = exec(CL.ClipType.ctIntersection, paper, hole);
    const over = exec(CL.ClipType.ctDifference, paper, hole);
    const aP = areaC(paper), aH = areaC(hole), aI = areaC(inter), aO = areaC(over);
    // tiny slivers from rounding are not real overhang
    const overPolys = over.filter(p => Math.abs(CL.Clipper.Area(p)) / (SC * SC) > 1e-5).map(fromC);
    return { paper: aP, hole: aH, inter: aI, over: aO, coverage: aH ? aI / aH : 0, resemblance: aI / (aP + aH - aI), fits: aO < 2e-4, overPolys, outline: paper.map(fromC) };
  }

  // Fold by dragging the point a onto the point b: the crease is their perpendicular bisector.
  // opts.flap: 'flap' folds only the flap that point a belongs to; 'panel' only the flat panel under it.
  function foldDrag(st, a, b, opts = {}) {
    const dx = a[0] - b[0], dy = a[1] - b[1], L = Math.hypot(dx, dy);
    if (L < 1e-6) return null;
    return prepareFold(st, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [dx / L, dy / L], opts.flap ? { flap: a, mode: opts.flap } : {});
  }

export { affineFrom, makeFolded, EPS, area, ccw, centroid, bbox, inPoly, I, ap, mul, det, reflect, rotate, translate, clean, convexPieces, makeSheet, world, allPts, centre, clone, split, prepareFold, foldDrag, flip, rotateState, translateState, hit, paperSnaps, mirrorTargets, holeSnaps, metrics };
