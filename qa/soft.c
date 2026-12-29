// Горячая часть мягкой бумаги (soft.js) для WebAssembly: шаги решателя, поиск соседей. Собрать: node qa/wasm.mjs.
// Те же действия в том же порядке, что в soft.js, — до последнего бита (soft.test.js сверяет). Меняешь одно — меняй оба.
typedef double f64; typedef int i32; typedef unsigned char u8; typedef signed char i8; typedef unsigned u32; typedef unsigned long long u64; typedef short i16;
#define EX(n) __attribute__((export_name(#n)))
#define sqrt __builtin_sqrt
#define fabs __builtin_fabs
#define floor __builtin_floor
#define NaN __builtin_nan("")
#define INF __builtin_inf()
extern u8 __heap_base; static u32 top; static const u32 CAPP = 60000, CAPR = 40000;
static void *take(u32 bytes) {   // память только растёт до следующего begin
  top = (top + 15) & ~15u; u32 p = top; top += bytes; u32 have = __builtin_wasm_memory_size(0) << 16;
  if (top > have && __builtin_wasm_memory_grow(0, (top - have + 65535) >> 16) == (u32)-1) return 0;
  return (void *)p;
}
static void fill32(i32 *p, i32 v, i32 n) { for (i32 i = 0; i < n; i++) p[i] = v; }
static f64 mn(f64 a, f64 b) { return a < b ? a : b; }
static f64 mx(f64 a, f64 b) { return a > b ? a : b; }
static f64 sgn(f64 a) { return a > 0 ? 1 : a < 0 ? -1 : a; }

// atan2 из fdlibm — его же считает V8
static const f64 AH[] = { 4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00 }, AL[] = { 2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17 },
  AT[] = { 3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02 };
static u64 bits(f64 a) { union { f64 d; u64 u; } q = { a }; return q.u; }
static f64 atan1(f64 x) {
  i32 hx = (i32)(bits(x) >> 32), ix = hx & 0x7fffffff, id;
  if (ix >= 0x44100000) { if (x != x) return x; return hx > 0 ? AH[3] + AL[3] : -AH[3] - AL[3]; }
  if (ix < 0x3fdc0000) { if (ix < 0x3e400000) return x; id = -1; }
  else { x = fabs(x);
    if (ix < 0x3ff30000) { if (ix < 0x3fe60000) { id = 0; x = (2.0 * x - 1) / (2.0 + x); } else { id = 1; x = (x - 1) / (x + 1); } }
    else if (ix < 0x40038000) { id = 2; x = (x - 1.5) / (1 + 1.5 * x); } else { id = 3; x = -1.0 / x; } }
  f64 z = x * x, w = z * z, s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10]))))), s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) return x - x * (s1 + s2);
  z = AH[id] - ((x * (s1 + s2) - AL[id]) - x); return hx < 0 ? -z : z;
}
static const f64 PI = 3.1415926535897931160e+00, PLO = 1.2246467991473531772e-16, TINY = 1.0e-300;
static f64 atan2_(f64 y, f64 x) {
  if (x != x || y != y) return x + y;
  u64 bx = bits(x), by = bits(y); i32 hx = (i32)(bx >> 32), hy = (i32)(by >> 32), ix = hx & 0x7fffffff, iy = hy & 0x7fffffff; u32 lx = (u32)bx, ly = (u32)by;
  if (hx == 0x3ff00000 && !lx) return atan1(y);
  i32 m = ((hy >> 31) & 1) | ((hx >> 30) & 2);
  if (!(iy | ly)) return m < 2 ? y : m == 2 ? PI + TINY : -PI - TINY;
  if (!(ix | lx)) return hy < 0 ? -PI / 2 - TINY : PI / 2 + TINY;
  i32 k = (iy - ix) >> 20; f64 z;
  if (k > 60) { z = PI / 2 + 0.5 * PLO; m &= 1; } else if (hx < 0 && k < -60) z = 0; else z = atan1(fabs(y / x));
  return m == 0 ? z : m == 1 ? -z : m == 2 ? PI - (z - PLO) : (z - PLO) - PI;
}

// Фигурка: всё лежит здесь, soft.js пишет и читает по этим адресам (порядок — в at, его же знает soft.js)
static i32 N, NT, NE, NH, NB, NF, NP, NR;
static f64 *x, *v, *prev, *len, *rest, *inv, *high, *Q, *at_, *sk; static i32 *ea, *ha, *P, *tri, *ba, *si; static i8 *side, *up; static i16 *lay; static u8 *mine, *seam, *rim; static i32 *facelayer, *face;
static u32 at[32], base;
EX(begin) u32 begin(i32 n, i32 nt, i32 ne, i32 nh, i32 nb, i32 nf, i32 ns) {
  top = (u32)&__heap_base; N = n; NT = nt; NE = ne; NH = nh; NB = nb; NF = nf; NP = NR = 0; i32 k = 0;
#define A(p, c) if (!(p = take((c) * sizeof *p))) return 0; at[k++] = (u32)p;
  A(x, n * 3) A(v, n * 3) A(prev, n * 3) A(ea, ne * 2) A(len, ne) A(ha, nh * 4) A(rest, nh) A(inv, nh) A(seam, nh) A(high, nt * 3)
  A(P, CAPP * 6) A(Q, CAPR * 9) A(tri, nt * 4) A(ba, nb * 5) A(rim, nb) A(side, n * nf) A(lay, n * nf) A(up, nf) A(mine, n * nf)
  A(facelayer, nf) A(face, nf * 3) A(at_, n * 3) A(si, ns) A(sk, ns)
  base = top; return (u32)at;
}
EX(count) void count(i32 np, i32 nr) { NP = np; NR = nr; }

static f64 G[12], B[7], R[7];
static inline f64 hinge(i32 a, i32 b, i32 p, i32 q) {
  f64 ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], el = sqrt(ux * ux + uy * uy + uz * uz); if (!(el > 0)) el = 1e-12; ux /= el; uy /= el; uz /= el;
  f64 px = x[p] - x[a], py = x[p + 1] - x[a + 1], pz = x[p + 2] - x[a + 2], t = px * ux + py * uy + pz * uz, c1 = t / el; px -= t * ux; py -= t * uy; pz -= t * uz;
  f64 qx = x[q] - x[a], qy = x[q + 1] - x[a + 1], qz = x[q + 2] - x[a + 2]; t = qx * ux + qy * uy + qz * uz; f64 c2 = t / el; qx -= t * ux; qy -= t * uy; qz -= t * uz;
  f64 h1 = sqrt(px * px + py * py + pz * pz), h2 = sqrt(qx * qx + qy * qy + qz * qz);
  if (h1 < 1e-4 * el || h2 < 1e-4 * el) return NaN;
  f64 ax = (uy * pz - uz * py) / h1, ay = (uz * px - ux * pz) / h1, az = (ux * py - uy * px) / h1, bx = (qy * uz - qz * uy) / h2, by = (qz * ux - qx * uz) / h2, bz = (qx * uy - qy * ux) / h2;
  f64 cx = ay * uz - az * uy, cy = az * ux - ax * uz, cz = ax * uy - ay * ux, g1x = ax / h1, g1y = ay / h1, g1z = az / h1, g2x = bx / h2, g2y = by / h2, g2z = bz / h2;
  G[0] = -((1 - c1) * g1x + (1 - c2) * g2x); G[1] = -((1 - c1) * g1y + (1 - c2) * g2y); G[2] = -((1 - c1) * g1z + (1 - c2) * g2z);
  G[3] = -(c1 * g1x + c2 * g2x); G[4] = -(c1 * g1y + c2 * g2y); G[5] = -(c1 * g1z + c2 * g2z); G[6] = g1x; G[7] = g1y; G[8] = g1z; G[9] = g2x; G[10] = g2y; G[11] = g2z;
  return atan2_(cx * bx + cy * by + cz * bz, ax * bx + ay * by + az * bz);
}
static inline f64 wrap(f64 d) { return d > PI ? d - 2 * PI : d < -PI ? d + 2 * PI : d; }
static inline i32 rod(i32 a, i32 b, i32 c, i32 d) {
  a *= 3; b *= 3; c *= 3; d *= 3;
  f64 ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], wx = x[d] - x[c], wy = x[d + 1] - x[c + 1], wz = x[d + 2] - x[c + 2], px = x[a] - x[c], py = x[a + 1] - x[c + 1], pz = x[a + 2] - x[c + 2];
  f64 nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, q = nx * nx + ny * ny + nz * nz; if (q < 0.0025 * uu * ww) return 0;
  f64 uw = ux * wx + uy * wy + uz * wz, u = ux * px + uy * py + uz * pz, wp = wx * px + wy * py + wz * pz, L = sqrt(q); nx /= L; ny /= L; nz /= L;
  R[0] = (uw * wp - ww * u) / q; R[1] = (uu * wp - uw * u) / q; R[2] = px * nx + py * ny + pz * nz; R[3] = nx; R[4] = ny; R[5] = nz; return 1;
}
static inline i32 bary(f64 X, f64 Y, f64 Z, i32 a, i32 b, i32 c) {
  a *= 3; b *= 3; c *= 3;
  f64 ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], wx = x[c] - x[a], wy = x[c + 1] - x[a + 1], wz = x[c + 2] - x[a + 2];
  f64 nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, q = nx * nx + ny * ny + nz * nz; if (q < 1e-16) return 0;
  f64 px = X - x[a], py = Y - x[a + 1], pz = Z - x[a + 2];
  B[1] = ((py * wz - pz * wy) * nx + (pz * wx - px * wz) * ny + (px * wy - py * wx) * nz) / q;
  B[2] = ((uy * pz - uz * py) * nx + (uz * px - ux * pz) * ny + (ux * py - uy * px) * nz) / q;
  B[0] = 1 - B[1] - B[2]; f64 L = sqrt(q); nx /= L; ny /= L; nz /= L; B[3] = px * nx + py * ny + pz * nz; B[4] = nx; B[5] = ny; B[6] = nz; return 1;
}
static inline i32 clear(i32 q, i32 a, i32 b, i32 c, f64 sg, f64 gap) {
  a *= 3; b *= 3; c *= 3;
  f64 ax = x[a], ay = x[a + 1], az = x[a + 2], ux = x[b] - ax, uy = x[b + 1] - ay, uz = x[b + 2] - az, wx = x[c] - ax, wy = x[c + 1] - ay, wz = x[c + 2] - az;
  f64 nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, k = nx * nx + ny * ny + nz * nz, d = sg * ((x[q] - ax) * nx + (x[q + 1] - ay) * ny + (x[q + 2] - az) * nz);
  return d > 0 && d * d > gap * gap * 1.002 * k;
}
static inline void push3(i32 q, f64 k, f64 a, f64 b, f64 c) { x[q] += k * a; x[q + 1] += k * b; x[q + 2] += k * c; }

// Рука (soft.pull): t — вершины треугольника, w — веса, O и D — луч; ns точек пятна в si, sk
typedef struct { f64 w[3], O[3], D[3], k, base; i32 t[3], on, aim, ns; } Hand; static Hand H;
EX(hand) Hand *hand(void) { return &H; }
static void pull(f64 pullK) {
  if (!H.aim) return; f64 p[3], g[3];
  for (i32 k = 0; k < 3; k++) p[k] = H.w[0] * x[H.t[0] * 3 + k] + H.w[1] * x[H.t[1] * 3 + k] + H.w[2] * x[H.t[2] * 3 + k];
  f64 a = (p[0] - H.O[0]) * H.D[0] + (p[1] - H.O[1]) * H.D[1] + (p[2] - H.O[2]) * H.D[2]; for (i32 k = 0; k < 3; k++) g[k] = H.O[k] + a * H.D[k] - p[k];
  f64 l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); if (!(l > 0)) l = 1; f64 q = mn(1, H.k * pullK / l);
  for (i32 s = 0; s < H.ns; s++) { i32 i = si[s]; f64 k = sk[s]; x[i] += q * k * g[0]; x[i + 1] += q * k * g[1]; x[i + 2] += q * k * g[2]; }
}

// subs шагов решателя; free — гнутся ли складки (запоминают угол): 1 — все, 0 — только не названные планом (seam 1, но не 2)
EX(solve) f64 solve(i32 subs, f64 damp, f64 gap, f64 slip, f64 yield, f64 rimw, f64 shove, f64 speed, f64 pullK, i32 open, f64 bad0) {
  f64 sbad = bad0; const i32 n3 = N * 3;
  for (i32 s = 0; s < subs; s++) {
    for (i32 i = 0; i < n3; i++) { prev[i] = x[i]; v[i] *= damp; x[i] += v[i]; }
    for (i32 i = 0; i < NE; i++) {
      i32 a = ea[i * 2], b = ea[i * 2 + 1]; f64 dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz); if (!(l > 0)) l = 1e-12; f64 k = (l - len[i]) / l / 2;
      x[a] += k * dx; x[a + 1] += k * dy; x[a + 2] += k * dz; x[b] -= k * dx; x[b + 1] -= k * dy; x[b + 2] -= k * dz;
    }
    for (i32 h = 0; h < NH; h++) {
      i32 a = ha[h * 4], b = ha[h * 4 + 1], c = ha[h * 4 + 2], d = ha[h * 4 + 3]; f64 th = hinge(a, b, c, d); if (th != th) continue;
      f64 e = wrap(th - rest[h]); if (seam[h] && fabs(e) > yield && (open || seam[h] == 1)) rest[h] = wrap(th - sgn(e) * yield);
      f64 den = 0; for (i32 k = 0; k < 12; k++) den += G[k] * G[k];
      f64 l = -e / (den + inv[h]);
      x[a] += l * G[0]; x[a + 1] += l * G[1]; x[a + 2] += l * G[2]; x[b] += l * G[3]; x[b + 1] += l * G[4]; x[b + 2] += l * G[5]; x[c] += l * G[6]; x[c + 1] += l * G[7]; x[c + 2] += l * G[8]; x[d] += l * G[9]; x[d + 1] += l * G[10]; x[d + 2] += l * G[11];
    }
    if (H.on) pull(pullK);
    f64 bad = 0;
    for (i32 it = 0; it < 2 && (!it || bad > gap + slip); it++) {
      for (i32 i = 0; i < NP; i++) {
        const i32 *p = P + i * 6; i32 q = p[0] * 3, h = p[5] * 3; f64 sg = p[4]; if (clear(q, p[1], p[2], p[3], sg, gap) || !bary(x[q], x[q + 1], x[q + 2], p[1], p[2], p[3])) continue;
        f64 d = gap - sg * B[3]; if (d <= 0) continue;
        f64 wa = B[0], wb = B[1], wc = B[2]; if (wa * high[h] < -rimw || wb * high[h + 1] < -rimw || wc * high[h + 2] < -rimw) continue;
        if (it == 0 && d > bad && wa > 0.02 && wb > 0.02 && wc > 0.02) bad = d; d = mn(d, shove);
        if (wa < 0 || wb < 0 || wc < 0) { wa = mx(0, wa); wb = mx(0, wb); wc = mx(0, wc); f64 g = wa + wb + wc; wa /= g; wb /= g; wc /= g; }
        f64 k = sg * d / (1 + wa * wa + wb * wb + wc * wc), nx = B[4] * k, ny = B[5] * k, nz = B[6] * k; i32 a = p[1] * 3, b = p[2] * 3, c = p[3] * 3;
        x[q] += nx; x[q + 1] += ny; x[q + 2] += nz; x[a] -= wa * nx; x[a + 1] -= wa * ny; x[a + 2] -= wa * nz; x[b] -= wb * nx; x[b + 1] -= wb * ny; x[b + 2] -= wb * nz; x[c] -= wc * nx; x[c + 1] -= wc * ny; x[c + 2] -= wc * nz;
      }
      for (i32 i = 0; i < NR; i++) {
        f64 *q = Q + i * 9; i32 a = (i32)q[0], b = (i32)q[1], c = (i32)q[2], e = (i32)q[3]; if (!rod(a, b, c, e)) continue;
        f64 u = R[0], t = R[1], n0 = R[3], n1 = R[4], n2 = R[5]; if (q[4] * n0 + q[5] * n1 + q[6] * n2 < 0) q[7] = -q[7];
        q[4] = n0; q[5] = n1; q[6] = n2;
        if (u < 0 || u > 1 || t < 0 || t > 1) { if ((u < -0.1 || u > 1.1 || t < -0.1 || t > 1.1) && fabs(R[2]) > 4e-3) q[7] = sgn(R[2]); continue; }
        f64 d = gap - q[7] * R[2]; if (d <= 0) continue; if (it == 0 && d > bad) bad = d; d = mn(d, shove);
        f64 k = q[7] * d / ((1 - u) * (1 - u) + u * u + (1 - t) * (1 - t) + t * t);
        push3(a * 3, k * (1 - u), n0, n1, n2); push3(b * 3, k * u, n0, n1, n2); push3(c * 3, k * (t - 1), n0, n1, n2); push3(e * 3, -k * t, n0, n1, n2);
      }
    }
    if (H.on) { if (H.base != H.base) H.base = sbad; H.k = bad > mx(gap, H.base) + slip ? H.k * 0.6 : mn(1, H.k * 1.2 + 0.02); }
    sbad = bad;
    for (i32 i = 0; i < n3; i += 3) {
      f64 a = x[i] - prev[i], b = x[i + 1] - prev[i + 1], c = x[i + 2] - prev[i + 2], l = sqrt(a * a + b * b + c * c); if (!(l > 0)) l = 1; f64 k = mn(1, speed / l);
      v[i] = a * k; v[i + 1] = b * k; v[i + 2] = c * k;
    }
  }
  return sbad;
}

static f64 inside(i32 i) { return mn(mn(B[0] * high[i * 3], B[1] * high[i * 3 + 1]), B[2] * high[i * 3 + 2]); }
static i32 FL(f64 a) { return (i32)floor(a); }
// Соседи «вершина — треугольник» (soft.contacts). Нет места — −1: тогда их ищет soft.js
EX(contacts) i32 contacts(f64 r, f64 hold, i32 first) {
  const f64 c = 0.15; top = base; f64 low[3] = { INF, INF, INF }, up3[3] = { -INF, -INF, -INF };
  f64 *W = take(NF * 8), *D = take(NF * 8); i32 *hit = take(NF * 4), *fs = take(NF * 4), *span = take(NT * 24); u8 *keep = take(NF); if (!keep) return -1; fill32(hit, -1, NF); for (i32 i = 0; i < NF; i++) keep[i] = 0;
  for (i32 i = 0; i < N * 3; i++) { i32 k = i % 3; if (x[i] < low[k]) low[k] = x[i]; if (x[i] > up3[k]) up3[k] = x[i]; }
  i32 l0 = FL((low[0] - r) / c), l1 = FL((low[1] - r) / c), l2 = FL((low[2] - r) / c), n0 = FL((up3[0] + r) / c) - l0 + 1, n1 = FL((up3[1] + r) / c) - l1 + 1, n2 = FL((up3[2] + r) / c) - l2 + 1, cap = 0; if ((f64)n0 * n1 * n2 > 2e6 || !(low[0] == low[0])) return -1;
  for (i32 i = 0; i < NT; i++) { i32 size = 1; for (i32 k = 0; k < 3; k++) { f64 a = x[tri[i * 4] * 3 + k], b = x[tri[i * 4 + 1] * 3 + k], d = x[tri[i * 4 + 2] * 3 + k]; i32 lo = span[i * 6 + k] = FL((mn(mn(a, b), d) - r) / c), hi = span[i * 6 + 3 + k] = FL((mx(mx(a, b), d) + r) / c); size *= hi - lo + 1; } cap += size; }
  i32 size = n0 * n1 * n2, *head = take(size * 4), *tail = take(size * 4), *next = take(cap * 4), *val = take(cap * 4), ln = 0, np = 0;
  // плоскости граней — раз на всех; near — кто прошёл отбор у этой вершины: второй раз его не считать
  f64 *plane = take(NT * 112); i32 *near = take(NT * 4); if (!near) return -1; fill32(head, -1, size);
  for (i32 i = 0; i < NT; i++) {
    i32 a = tri[i * 4] * 3, b = tri[i * 4 + 1] * 3, d = tri[i * 4 + 2] * 3; f64 *p = plane + i * 14, ax = p[0] = x[a], ay = p[1] = x[a + 1], az = p[2] = x[a + 2], ux = x[b] - ax, uy = x[b + 1] - ay, uz = x[b + 2] - az, wx = x[d] - ax, wy = x[d + 1] - ay, wz = x[d + 2] - az;
    p[3] = uy * wz - uz * wy; p[4] = uz * wx - ux * wz; p[5] = ux * wy - uy * wx; p[13] = p[3] * p[3] + p[4] * p[4] + p[5] * p[5]; p[6] = r * r * 1.002 * p[13];
    p[7] = wy * p[5] - wz * p[4]; p[8] = wz * p[3] - wx * p[5]; p[9] = wx * p[4] - wy * p[3]; p[10] = p[4] * uz - p[5] * uy; p[11] = p[5] * ux - p[3] * uz; p[12] = p[3] * uy - p[4] * ux;
  }
  for (i32 i = 0; i < NT; i++) { i32 *q = span + i * 6; for (i32 a = q[0]; a <= q[3]; a++) for (i32 b = q[1]; b <= q[4]; b++) for (i32 d = q[2]; d <= q[5]; d++) { i32 e = ((a - l0) * n1 + b - l1) * n2 + d - l2; val[ln] = i; next[ln] = -1; if (head[e] < 0) head[e] = ln; else next[tail[e]] = ln; tail[e] = ln++; } }
  for (i32 w = 0; w < N; w++) {
    f64 X = x[w * 3], Y = x[w * 3 + 1], Z = x[w * 3 + 2]; i32 one = head[((FL(X / c) - l0) * n1 + FL(Y / c) - l1) * n2 + FL(Z / c) - l2], row = w * NF, nfs = 0, nn = 0;
    for (i32 z = one; z >= 0; z = next[z]) {
      i32 i = val[z], *t = tri + i * 4, f = t[3]; if (mine[row + f]) continue; f64 *p = plane + i * 14, px = X - p[0], py = Y - p[1], pz = Z - p[2], h = px * p[3] + py * p[4] + pz * p[5]; if (h * h > p[6]) continue;
      // сбоку от грани дальше r — без делений (с запасом на округление; спорные считаются полностью)
      f64 b1 = px * p[7] + py * p[8] + pz * p[9], b2 = px * p[10] + py * p[11] + pz * p[12], lim = -1.0001 * r * p[13]; if (b1 * high[i * 3 + 1] < lim || b2 * high[i * 3 + 2] < lim || (p[13] - b1 - b2) * high[i * 3] < lim || !bary(X, Y, Z, t[0], t[1], t[2])) continue;
      f64 dist = B[3]; if (fabs(dist) > r) continue; f64 q = inside(i); if (q > -r / 2) near[nn++] = i; if (q < -r || (hit[f] == w && q <= W[f])) continue;
      if (hit[f] != w) { hit[f] = w; fs[nfs++] = f; } W[f] = q; D[f] = dist;
    }
    if (!nfs) continue;
    for (i32 s = 0; s < nfs; s++) { i32 f = fs[s], e = row + f; if ((!side[e] && fabs(D[f]) > 1e-3) || ((first ? W[f] > 0 : W[f] < -hold) && fabs(D[f]) > 4e-3)) side[e] = (i8)sgn(D[f]); }
    for (i32 dir = 1; dir >= -1; dir -= 2) for (i32 q = 0; q < 3; q++) {
      i32 best = -1; f64 min = INF;
      for (i32 s = 0; s < nfs; s++) { i32 f = fs[s], e = row + f; if (side[e] * up[f] != dir || keep[f]) continue; f64 d = mx(0, side[e] * D[f]) + 2e-5 * lay[e] + (W[f] < 0 ? -W[f] : 0); if (d < min) { min = d; best = f; } }
      if (best < 0) break; keep[best] = 1;
    }
    for (i32 z = 0; z < nn; z++) {
      i32 i = near[z], *t = tri + i * 4, f = t[3], s = side[row + f];
      if (s && keep[f]) { if (np == CAPP) return -1; i32 *p = P + np++ * 6; p[0] = w; p[1] = t[0]; p[2] = t[1]; p[3] = t[2]; p[4] = s; p[5] = i; }
    }
    for (i32 s = 0; s < nfs; s++) keep[fs[s]] = 0;
  }
  NP = np; for (i32 i = 0; i < N * 3; i++) at_[i] = x[i];
  return np;
}
// Соседи «ребро — ребро» (soft.crossings). Прошлые пары — в Q и key: их стороны наследуются
EX(crossings) i32 crossings(f64 r) {
  const f64 c = 0.1; top = base; f64 *box = take(NB * 48), *N3 = take(NT * 24), *was = take(NR * 72); i32 *seen = take(NB * 4), hs = 16; while (hs < NR * 2) hs *= 2;
  i32 *hv = take(hs * 4); f64 *hk = take(hs * 8); if (!hk) return -1; fill32(seen, -1, NB); fill32(hv, -1, hs);
  for (i32 i = 0; i < NT * 3; i++) N3[i] = 0;
  for (i32 i = 0; i < NT; i++) if (bary(0, 0, 0, tri[i * 4], tri[i * 4 + 1], tri[i * 4 + 2])) for (i32 k = 0; k < 3; k++) N3[i * 3 + k] = B[4 + k];
  for (i32 i = 0; i < NR * 9; i++) was[i] = Q[i];
  for (i32 i = 0; i < NR; i++) { f64 ky = was[i * 9 + 8]; u32 h = ((u32)(u64)ky * 2654435761u) & (hs - 1); while (hv[h] >= 0 && hk[h] != ky) h = (h + 1) & (hs - 1); hv[h] = i; hk[h] = ky; }
  f64 low[3] = { INF, INF, INF }, hi3[3] = { -INF, -INF, -INF };
  for (i32 i = 0; i < NB; i++) for (i32 k = 0; k < 3; k++) { f64 p = x[ba[i * 5] * 3 + k], q = x[ba[i * 5 + 1] * 3 + k], l = box[i * 6 + k] = mn(p, q) - r * 0.35, h = box[i * 6 + 3 + k] = mx(p, q) + r * 0.35; if (l < low[k]) low[k] = l; if (h > hi3[k]) hi3[k] = h; }
  i32 l0 = FL(low[0] / c), l1 = FL(low[1] / c), l2 = FL(low[2] / c), n0 = FL(hi3[0] / c) - l0 + 1, n1 = FL(hi3[1] / c) - l1 + 1, n2 = FL(hi3[2] / c) - l2 + 1, cap = 0; if ((f64)n0 * n1 * n2 > 2e6) return -1; i32 size = n0 * n1 * n2;
  for (i32 i = 0; i < NB; i++) { f64 *q = box + i * 6; cap += (FL(q[3] / c) - FL(q[0] / c) + 1) * (FL(q[4] / c) - FL(q[1] / c) + 1) * (FL(q[5] / c) - FL(q[2] / c) + 1); }
  i32 *head = take(size * 8), *tail = take(size * 8), *next = take(cap * 8), *val = take(cap * 8), ln = 0, nr = 0; if (!val) return -1; fill32(head, -1, size * 2);
  for (i32 i = 0; i < NB; i++) {
    i32 *bi = ba + i * 5, a = bi[0], b = bi[1], f0 = bi[2], f1 = bi[3], ti = bi[4] * 3, edge = rim[i]; f64 *q = box + i * 6, x0 = q[0], y0 = q[1], z0 = q[2], x1 = q[3], y1 = q[4], z1 = q[5], u0 = N3[ti], u1 = N3[ti + 1], u2 = N3[ti + 2];
    i32 g0 = FL(y0 / c), g1 = FL(y1 / c), h0 = FL(z0 / c), h1 = FL(z1 / c), p1 = FL(x1 / c);
    for (i32 p = FL(x0 / c); p <= p1; p++) for (i32 g = g0; g <= g1; g++) for (i32 h = h0; h <= h1; h++) {
      i32 e = ((p - l0) * n1 + g - l1) * n2 + h - l2;
      for (i32 z = head[edge ? e : e + size]; z >= 0; z = next[z]) {
        i32 j = val[z]; if (seen[j] == i) continue; seen[j] = i; f64 *w = box + j * 6;
        if (x0 > w[3] || w[0] > x1 || y0 > w[4] || w[1] > y1 || z0 > w[5] || w[2] > z1) continue;
        i32 *bj = ba + j * 5, k = bj[0], d = bj[1], f2 = bj[2], f3 = bj[3], tj = bj[4] * 3;
        if (a == k || a == d || b == k || b == d || f2 == f0 || f2 == f1 || f3 == f0 || f3 == f1) continue;
        if (!(edge && rim[j]) && fabs(u0 * N3[tj] + u1 * N3[tj + 1] + u2 * N3[tj + 2]) > 0.94) continue;
        if (!rod(a, b, k, d) || R[0] < -0.3 || R[0] > 1.3 || R[1] < -0.3 || R[1] > 1.3 || fabs(R[2]) > r * 0.7) continue;
        f64 ky = (f64)i * NB + j, sg = 0; u32 s = ((u32)(u64)ky * 2654435761u) & (hs - 1); while (hv[s] >= 0 && hk[s] != ky) s = (s + 1) & (hs - 1);
        if (hv[s] >= 0) { f64 *o = was + hv[s] * 9; sg = o[7] * sgn(o[4] * R[3] + o[5] * R[4] + o[6] * R[5]); }
        else if (fabs(R[2]) > 1e-3) sg = sgn(R[2]);
        else {
          i32 a0 = facelayer[f0], a1 = facelayer[f1], b0 = facelayer[f2], b1 = facelayer[f3], over = (a0 < a1 ? a0 : a1) > (b0 > b1 ? b0 : b1) ? 1 : (a0 > a1 ? a0 : a1) < (b0 < b1 ? b0 : b1) ? -1 : 0, *t = face + f0 * 3; f64 r3 = R[3], r4 = R[4], r5 = R[5];
          if (over && bary(0, 0, 0, t[0], t[1], t[2])) sg = over * up[f0] * sgn(B[4] * r3 + B[5] * r4 + B[6] * r5);
        }
        if (sg != 0) { if (nr == (i32)CAPR) return -1; f64 *o = Q + nr++ * 9; o[0] = a; o[1] = b; o[2] = k; o[3] = d; o[4] = R[3]; o[5] = R[4]; o[6] = R[5]; o[7] = sg; o[8] = ky; }
      }
      val[ln] = i; next[ln] = -1; if (head[e] < 0) head[e] = ln; else next[tail[e]] = ln; tail[e] = ln++;
      if (edge) { i32 m = e + size; val[ln] = i; next[ln] = -1; if (head[m] < 0) head[m] = ln; else next[tail[m]] = ln; tail[m] = ln++; }
    }
  }
  NR = nr; return nr;
}
