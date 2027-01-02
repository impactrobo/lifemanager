// textures.gen.js — bakes the Runic aesthetic's three materials: stone.webp, wood.webp, iron.webp.
// Run: node aesthetics/runic/textures.gen.js   (needs playwright, only to encode the WebP)
//
// STONE: a height map lit from the upper left: cleft ledges where the slate has split, cracks, and grit.
// Every noise lookup wraps at its own period, so the tile repeats with no seam. theme.css shows it
// at 640px, the same tile as the runes, so a carving always sits on the same bit of stone.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const N = 1024;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647 - 1e6); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function noise(x, y, px, py, s) { // value noise, periodic in px by py cells
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a, p) => ((a % p) + p) % p, h = (a, b) => hash(w(a, px), w(b, py), s);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
function fbm(u, v, fx, fy, oct, s) { let a = 0.5, t = 0, n = 0; for (let i = 0; i < oct; i++) { t += a * noise(u * fx, v * fy, fx, fy, s + i); n += a; a *= 0.5; fx *= 2; fy *= 2; } return t / n; }
const H = new Float32Array(N * N), C = new Float32Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N;
  const wu = u + 0.10 * (fbm(u, v, 4, 4, 4, 11) - 0.5), wv = v + 0.10 * (fbm(u, v, 4, 4, 4, 23) - 0.5);
  const base = fbm(wu, wv, 3, 5, 6, 31) * 9;                       // broad form, in ledges
  const step = Math.floor(base), f = base - step;
  const ledge = step + Math.min(1, Math.max(0, (f - 0.78) / 0.22)) ** 1.5 + f * 0.25;
  const ridge = 1 - Math.abs(fbm(wu, wv, 4, 3, 5, 47) * 2 - 1);    // thin where the noise crosses its middle
  const where = Math.min(1, Math.max(0, (fbm(u, v, 3, 3, 2, 61) - 0.42) * 6));
  const crack = Math.max(0, (ridge - 0.972) / 0.028) * where;
  H[y * N + x] = ledge * 5.2 + fbm(u, v, 24, 40, 5, 71) * 9 + noise(u * 512, v * 512, 512, 512, 83) * 1.1 - crack * 9;
  C[y * N + x] = (0.72 + 0.56 * fbm(u, v, 5, 7, 4, 97)) * (1 - 0.72 * crack);
}
const stone = Buffer.alloc(N * N * 4);
const at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const nx = at(x - 1, y) - at(x + 1, y), ny = at(x, y - 1) - at(x, y + 1), l = Math.hypot(nx, ny, 2.6);
  const lit = Math.max(0, (nx * -0.55 + ny * -0.62 + 2.6 * 0.56) / l);
  const k = (10 + 82 * Math.pow(lit, 1.5)) * C[y * N + x], i = (y * N + x) * 4;
  stone[i] = k * 0.90; stone[i + 1] = k * 1.0; stone[i + 2] = k * 1.06; stone[i + 3] = 255;
}

// WOOD: shield planks, grain running up. Shown at 512px. Kept dark and low in contrast on purpose,
// because every panel's text sits on it; the seams, cracks and knots carry the realism instead.
const PLANKS = 5;
const wrap = d => d - Math.round(d);
const WH = new Float32Array(N * N), WC = new Float32Array(N * N), WR = new Float32Array(N * N);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N, i = y * N + x;
  const n = Math.floor(u * PLANKS), q = u * PLANKS - n, s = 200 + n * 37, r = k => hash(n, k, 501);
  let field = q * 5 + n * 9 + 2.6 * (fbm(q * 0.25 + 0.1, v, 4, 2, 3, s) - 0.5) + 0.9 * (fbm(q * 0.5, v, 6, 5, 3, s + 9) - 0.5);
  let knot = 0;
  for (let k = 0; k < 2; k++) {
    if (r(k) < 0.35) continue;
    const dx = (q - (0.25 + 0.5 * r(k + 4))) / 0.16, dy = wrap(v - r(k + 8)) / 0.045, d = dx * dx + dy * dy;
    field += 2.3 * Math.exp(-d * 0.55); knot = Math.max(knot, Math.exp(-d * 2.6));
  }
  const ring = field - Math.floor(field), late = ring ** 3 * (1 - Math.max(0, (ring - 0.93) / 0.07));   // dark latewood, sharp on one side
  const fibre = noise(u * 420, v * 14, 420, 14, 301) * 0.6 + noise(u * 200, v * 30, 200, 30, 307) * 0.4;
  const wear = fbm(u, v, 5, 4, 4, 331);
  let crack = 0;
  for (let k = 0; k < 3; k++) {                                    // splits that follow the grain
    const cy = wrap(v - r(k + 20)), len = 0.10 + 0.15 * r(k + 24), e = 1 - Math.abs(cy) / len;
    if (e <= 0 || r(k + 36) < 0.45) continue;                      // mildly cracked, not wrecked
    const cx = 0.14 + 0.72 * r(k + 28) + 0.10 * (fbm(0.5, v, 2, 9, 4, s + k * 5) - 0.5);
    crack = Math.max(crack, 1 - Math.abs(q - cx) / (0.004 + 0.017 * e ** 0.7 * (0.5 + r(k + 32))));
  }
  const edge = Math.min(q, 1 - q), seam = Math.max(0, 1 - edge / 0.022);
  crack = Math.max(0, crack);
  WH[i] = fibre * 1.5 - late * 1.3 - Math.min(1, crack * 1.6) * 7 - seam * 8 + knot * 2;
  WC[i] = (0.80 + 0.30 * r(40)) * (1.10 - 0.42 * late) * (0.78 + 0.34 * fibre) * (0.66 + 0.68 * wear) * (1 - 0.5 * knot) * (1 - 0.86 * Math.min(1, crack * 1.6)) * (1 - 0.8 * seam);
  WR[i] = Math.min(1, 0.35 * wear + 0.55 * r(44));                // how grey the plank has weathered
}
const wood = Buffer.alloc(N * N * 4);
const wat = (x, y) => WH[((y + N) % N) * N + ((x + N) % N)];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const i = y * N + x, nx = wat(x - 1, y) - wat(x + 1, y), ny = wat(x, y - 1) - wat(x, y + 1), l = Math.hypot(nx, ny, 4);
  const k = WC[i] * (0.35 + 0.95 * Math.max(0, (nx * -0.55 + ny * -0.5 + 4 * 0.67) / l)), g = WR[i] * 0.55;
  wood[i * 4] = k * (84 * (1 - g) + 62 * g); wood[i * 4 + 1] = k * (54 * (1 - g) + 52 * g); wood[i * 4 + 2] = k * (31 * (1 - g) + 42 * g); wood[i * 4 + 3] = 255;
}

// IRON: a 9-slice frame for border-image. 120px square at 3x: 24px corners, 72px edges that tile,
// an 8px band, a plate across each corner, domed rivets, and rust and soot where they'd gather.
const Z = 3, F = 120, M = F * Z, BAND = 8;
const iron = Buffer.alloc(M * M * 4);
const RIV = [];
for (const c of [9.5, F - 9.5]) for (const d of [9.5, F - 9.5]) RIV.push([c, d, 3.5]);
for (const e of [42, 78]) for (const b of [4, F - 4]) RIV.push([e, b, 2.5], [b, e, 2.5]);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Signed distance into the metal, px: positive inside. */
function into(x, y) {
  const a = Math.min(x, F - x), b = Math.min(y, F - y);
  let out = Math.min(a, b);
  if (a < 4 && b < 4) out = 4 - Math.hypot(4 - a, 4 - b);
  return Math.min(out, Math.max(BAND - Math.min(a, b), (29 - a - b) / 1.414));
}
const tile = (x, y, f, s) => fbm(((x - 24) / 72 % 1 + 1) % 1, ((y - 24) / 72 % 1 + 1) % 1, f, f, 4, s);
function height(x, y) {
  let h = Math.min(1.5, Math.max(0, into(x, y))) * 1.1 + tile(x, y, 7, 401) * 2.2 + tile(x, y, 26, 409) * 0.7;
  for (const [cx, cy, r] of RIV) { const d = Math.hypot(x - cx, y - cy); if (d < r) h += 0.5 + Math.sqrt(r * r - d * d) * 1.15; else if (d < r + 1) h -= 0.7 * (r + 1 - d); }
  return h;
}
for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
  const X = (x + 0.5) / Z, Y = (y + 0.5) / Z, d = into(X, Y), i = (y * M + x) * 4, e = 0.34;
  const a = smooth(-0.2, 0.2, d);
  const nx = (height(X - e, Y) - height(X + e, Y)) / (2 * e), ny = (height(X, Y - e) - height(X, Y + e)) / (2 * e), l = Math.hypot(nx, ny, 1);
  const lit = Math.max(0, (-0.5 * nx - 0.62 * ny + 0.6) / l), spec = lit ** 9;
  let near = 9, on = 0;
  for (const [cx, cy, r] of RIV) { const q = Math.hypot(X - cx, Y - cy); near = Math.min(near, Math.abs(q - r)); if (q < r) on = 1; }
  const rust = smooth(0.50, 0.68, tile(X, Y, 5, 421) + 0.10 * Math.exp(-near * 0.8)) * (on ? 0.45 : 0.85);
  const soot = (0.62 + 0.55 * tile(X, Y, 9, 433)) * (1 - 0.45 * Math.exp(-near * 1.3) * (on ? 0.3 : 1)) * (0.72 + 0.28 * smooth(0, 1.6, d));
  const k = (0.28 + 1.0 * lit) * soot, c = [[104, 108, 108], [112, 62, 34]].reduce((t, m, j) => t.map((v, q) => v + m[q] * (j ? rust : 1 - rust)), [0, 0, 0]);
  const inner = Math.min(X, F - X, Y, F - Y) > 2 ? Math.max(0, 1 + d / 3.2) ** 2 * 0.62 : 0;       // shadow it drops on the wood
  for (let q = 0; q < 3; q++) iron[i + q] = a * Math.min(255, c[q] * k + spec * 105 * (1 - rust * 0.7));
  iron[i + 3] = 255 * Math.min(1, a + (1 - a) * inner);
  if (a > 0) for (let q = 0; q < 3; q++) iron[i + q] = Math.min(255, iron[i + q] / Math.min(1, a + (1 - a) * inner));
}

(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const [name, px, size, quality] of [['stone', stone, N, 0.6], ['wood', wood, N, 0.6], ['iron', iron, M, 0.85]]) {
    const url = await p.evaluate(({ s, size, quality }) => { const c = document.createElement('canvas'); c.width = c.height = size;
      const raw = atob(s), d = new Uint8ClampedArray(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw.charCodeAt(i);
      c.getContext('2d').putImageData(new ImageData(d, size, size), 0, 0); return c.toDataURL('image/webp', quality); }, { s: px.toString('base64'), size, quality });
    fs.writeFileSync(path.join(__dirname, name + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await b.close();
})();
