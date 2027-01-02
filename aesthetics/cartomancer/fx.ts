/**
 * Cartomancer — an altar by candlelight, behind the cards.
 *
 * The table isn't drawn here: altar-<colour>.webp holds one rendered view of it lit four separate ways
 * (left candle, right candle, the carving's glow, the moon), made by altar.gen.py. This adds the four
 * up with a flickering amount of each, so light and shadow move together as real candlelight's do,
 * then draws the flames, the glints on the gems and a few embers on top.
 *
 * A colour with no altar yet gets the embers only, over theme.css's glowing sigil.
 * Under reduced motion theme.css shows still-<colour>.webp. The loop and cleanup are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet } from '../shared/stage.js';
import type { Spark, Vec3 } from '../shared/stage.js';

const ALTARS = new Set(['rapidity']);
/** Printed by altar.gen.py, as shares of the picture: where each flame's heart is, and every gem that faces us. */
const FLAMES: [number, number][] = [[0.1449, 0.1970], [0.8706, 0.2345]];
const GEMS: [number, number][] = [[0.4537, 0.2744], [0.5558, 0.2744], [0.3767, 0.2530], [0.6327, 0.2530], [0.5047, 0.2837], [0.3963, 0.2535],
  [0.5343, 0.3003], [0.4453, 0.2832], [0.5302, 0.3454], [0.5993, 0.3217], [0.4103, 0.3047], [0.4346, 0.3367]];
const ASPECT = 390 / 844;

const mesh: number[] = [];
facet(mesh, 0, [[-3000, -3000, 0], [3000, -3000, 0], [3000, 3000, 0], [-3000, 3000, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);

const SHADE = `
uniform vec4 uData[3];      // picture width and height, px, is there one, how awake the carving is; then per flame x, y (0..1), brightness, lean
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0;
  return mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y); }
vec3 light(vec2 uv, vec2 cell) {
  vec3 q = texture2D(uTex, (cell + clamp(uv, 0.003, 0.997)) * 0.5, -0.8).rgb;
  return -log(max(vec3(0.004), 1.0 - q * q));                                    // undoes altar.gen.py's sqrt(1 - exp(-x))
}
/** Colour a flame adds at p, px from its heart, y up; u is one flame-width. */
vec3 flame(vec2 p, float u, vec4 f, float seed) {
  p /= u;
  float up = clamp((p.y + 0.9) / 3.5, 0.0, 1.0);                                  // 0 at the wick, 1 at the tip
  p.x -= f.w * up * up + (noise(vec2(p.y * 0.9 - uTime * 3.2, seed)) - 0.5) * 0.75 * up * up;
  float tall = 2.75 * (0.84 + 0.22 * f.z), y = (p.y + 0.9) / tall;
  float w = 1.75 * sqrt(max(0.0, y)) * pow(max(0.0, 1.0 - y), 0.95);
  float d = abs(p.x) / max(w, 0.001), body = (1.0 - smoothstep(0.55, 1.0, d)) * step(0.0, y) * step(y, 1.0);
  vec3 c = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.90, 0.56), smoothstep(1.0, 0.15, d + y * 0.42)) * body * (5.5 - 2.0 * y);
  c *= mix(0.12, 1.0, smoothstep(0.02, 0.30, y));                                 // thin and see-through down by the wick
  c += vec3(0.10, 0.22, 0.90) * body * 0.7 * smoothstep(0.24, 0.02, y);
  float r = length(p * vec2(1.0, 0.8) - vec2(0.0, 0.4));
  return c + vec3(1.0, 0.46, 0.13) * f.z * (0.50 * exp(-r * 0.62) + 0.018 * exp(-r * 0.16));
}
vec3 shade(vec3 n, vec3 v) {
  if (uData[0].z < 0.5) { gAlpha = 0.0; return vec3(0.0); }
  vec2 size = uData[0].xy, uv = vec2(vPos.x, -vPos.y) / size + 0.5;
  vec3 x = light(uv, vec2(0.0, 0.0)) * uData[1].z + light(uv, vec2(1.0, 0.0)) * uData[2].z + light(uv, vec2(1.0, 1.0)) * 0.9;
  // The carving is painted, and mostly just sits there. Now and then it wakes: heat creeps through it in patches, then dies back.
  float patchy = noise(uv * vec2(7.0, 15.0) + vec2(uTime * 0.16, uTime * 0.42));
  x += light(uv, vec2(0.0, 1.0)) * (0.038 + uData[0].w * (0.30 + 0.95 * smoothstep(0.15, 0.85, patchy)));
  for (int i = 0; i < 2; i++) { vec4 f = uData[1 + i]; x += flame((uv - f.xy) * size * vec2(1.0, -1.0), size.x * 0.030, f, float(i) * 7.0 + 1.0); }
  x *= smoothstep(-0.10, 0.10, uv.x) * smoothstep(1.10, 0.90, uv.x);              // a wide screen runs off the table's edge into the dark
  vec3 c = pow(1.0 - exp(-x * 1.25), vec3(1.0 / 2.2));
  return clamp(mix(c, c * c * (3.0 - 2.0 * c), 0.55), 0.0, 1.0);                   // a little more depth in the shadows
}`;

/** A candle's brightness: slow breathing, quick shiver, and now and then a dip. Mean about 1. */
function flicker(t: number, seed: number): number {
  const s = (f: number, p: number): number => Math.sin(t * f + p + seed * 1.7);
  const gust = Math.max(0, s(0.37, 0) * s(0.83, 2) - 0.45);
  return 1 + 0.05 * s(1.3, 0) + 0.035 * s(5.1, 1) * s(0.9, 3) + 0.03 * s(11.3, 2) - gust * (0.35 + 0.25 * s(13, 0));
}
/** 0 at rest; every 14s or so it swells to 1 and sinks back over about 6s. Starts partway in, so the first one comes soon. */
function waking(t: number): number {
  const k = t / 14 + 0.72, n = Math.floor(k), p = (k - n) * 14 - 3 * frac(Math.sin(n * 7.7) * 437.5);
  const up = Math.max(0, Math.min(1, p / 2)), down = Math.max(0, Math.min(1, (6.5 - p) / 4));
  return Math.pow(up * up * (3 - 2 * up) * down, 1.2) * (0.7 + 0.3 * frac(Math.sin(n * 3.1) * 91.7));
}
const frac = (x: number): number => x - Math.floor(x);

let shown = false;
const cartomancerFX = createStage({
  key: 'cartomancer',
  canvasId: 'cartomancerCanvas',
  // lvh: the height with the browser's own bars hidden, so it doesn't change as they come and go.
  css: 'left:0;top:0;width:100%;height:100%;height:100lvh;',
  mesh, shade: SHADE, eye: 1000, maxDpr: 2,
  textureUrl: () => {
    const key = document.documentElement.dataset.accent || '';
    return ALTARS.has(key) ? new URL(`altar-${key}.webp`, import.meta.url).href : '';
  },
  onPicture: has => { shown = has; },
  pose(t, w, h) {
    // Fills the screen on a phone; on a wide one it stops growing while most of the altar still shows.
    const ph = Math.max(h, Math.min(w / ASPECT, h * 1.5)), pw = ph * ASPECT;
    const at = ([x, y]: [number, number]): [number, number] => [w / 2 + (x - 0.5) * pw, h / 2 + (y - 0.5) * ph];
    const sparks: Spark[] = [];
    const glow: Vec3 = [1, 0.55, 0.22];
    if (shown) GEMS.forEach((g, i) => {
      const a = Math.pow(Math.max(0, Math.sin(t * (0.5 + 0.13 * (i % 5)) + i * 2.4)), 14) * flicker(t, i);
      if (a > 0.02) { const [x, y] = at(g); sparks.push({ x, y, size: 17 + 9 * (i % 3), alpha: a, color: glow }); }
    });
    for (let i = 0; i < 16; i++) {
      const life = 9 + (i * 3.7) % 8, k = t / life + i * 0.377, n = Math.floor(k), p = k - n, r = frac(Math.sin(n * 12.9 + i * 78.2) * 43758.5);
      sparks.push({ x: r * w + Math.sin(t * 0.7 + i * 2) * 16, y: h * (0.95 - p * (0.55 + 0.35 * r)), size: 5 + 5 * frac(r * 7), alpha: Math.sin(p * Math.PI) * (0.45 + 0.35 * Math.sin(t * 6 + i)), color: glow });
    }
    const lean = (s: number): number => 0.22 * Math.sin(t * 0.8 + s) + 0.14 * Math.sin(t * 2.3 + s * 2);
    return { spin: 0, pitch: 0, lean: 0, x: w / 2, y: h / 2, scale: 1, sparks,
      data: [pw, ph, shown ? 1 : 0, waking(t), ...FLAMES[0], flicker(t, 0), lean(0), ...FLAMES[1], flicker(t, 5), lean(4)] };
  },
});
export default cartomancerFX;
