/**
 * Hunny — the honey is real now. Strands ooze down the comb from under the header, swell at the tip
 * and let go; the drop falls into a pool above the bottom bar and the pool takes the splash slowly.
 * All of it is behind the cards. comb.svg is still the backdrop and shows through the honey.
 *
 * It's one screen-filling shader. Every strand, drop and the pool is a round solid written as its
 * HEIGHT SQUARED at each pixel (r² - d²), which is what lets them melt together: a smooth maximum of
 * those is still a round solid, and its slope gives the normal to light it by.
 *
 * lip.webp (honey over the header's edge) and cap.webp (the same on a card) are still pictures baked
 * with this same shader by art.gen.js, so they match. They are all there is under reduced motion.
 * The loop and the cleanup are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet } from '../shared/stage.js';
export const mesh = [];
facet(mesh, 0, [[-3000, -3000, 0], [3000, -3000, 0], [3000, 3000, 0], [-3000, 3000, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
/** x as a share of the width, how far it hangs at rest and at full stretch (share of the height), bulb radius, seconds per drop, head start. */
const STRANDS = [
    [0.030, 0.30, 0.52, 12, 19, 0.15], [0.300, 0.06, 0.16, 10, 15, 0.62], [0.560, 0.12, 0.34, 14, 23, 0.40],
    [0.800, 0.05, 0.13, 9, 13, 0.85], [0.968, 0.22, 0.60, 13, 21, 0.02],
];
export const COUNT = 7;
/** uData: [0] = top edge, pool surface, shadow strength, unused (y down, px). Then per strand (x, tip y, bulb r, neck r) and per drop (x, y, r, splash 0..1). */
export const shader = (count) => `
uniform vec4 uData[${1 + count * 2}];
// Far-off solids are hugely negative; held at a floor, or their size swamps the precision and bands the slope.
float melt(float a, float b, float k) { a = max(a, -4000.0); b = max(b, -4000.0); float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
float body(vec2 p) {
  float top = uData[0].x, edge = top + 5.0 + 1.5 * sin(p.x * 0.0322 + 1.0);
  float q = 90.0 - pow(max(0.0, p.y - edge + 9.5), 2.0);                         // the roll it all hangs from
  for (int i = 0; i < ${count}; i++) {
    vec4 s = uData[1 + i]; if (s.z <= 0.0) continue;
    float dx = p.x - s.x - sin(p.y * 0.021 + s.x) * 1.5, up = s.y - p.y;
    float r = s.w + 9.0 * exp(-max(0.0, p.y - top) / 9.0) + (s.z - s.w) * 0.55 * exp(-max(0.0, up) / (s.z * 2.6));
    float neck = r * r - dx * dx - pow(max(0.0, -up), 2.0) * 4.0;
    float bulb = s.z * s.z - dx * dx - up * up * (up > 0.0 ? 0.42 : 1.0);         // longer above than below: a hanging drop
    q = melt(q, melt(neck, bulb, 30.0), 46.0);
  }
  float pool = uData[0].y;
  for (int i = 0; i < ${count}; i++) {
    vec4 d = uData[${1 + count} + i]; float dx = p.x - d.x;
    if (d.w > 0.0) pool += (6.0 * sin(d.w * 9.0) - 9.0 * (1.0 - d.w)) * d.w * exp(-dx * dx / (900.0 + 5200.0 * (1.0 - d.w)));
    if (d.z > 0.0) { float dy = p.y - d.y; q = melt(q, d.z * d.z - dx * dx - dy * dy * (dy < 0.0 ? 0.5 : 1.0), 46.0); }
  }
  pool += 2.4 * sin(p.x * 0.021 + uTime * 0.35) + 1.4 * sin(p.x * 0.047 - uTime * 0.27);
  float in_ = p.y - pool;
  return melt(q, in_ > 22.0 ? 484.0 + (in_ - 22.0) * 2.0 : 484.0 - pow(22.0 - in_, 2.0), 90.0);
}
vec3 shade(vec3 n0, vec3 v0) {
  vec2 p = vec2(vPos.x, -vPos.y);
  float q = body(p);
  float under = body(p - vec2(3.0, 9.0));                                       // what would cast onto this spot
  float dark = uData[0].z * smoothstep(-90.0, 60.0, under);
  float cover = smoothstep(-5.0, 7.0, q);
  if (cover <= 0.0) { gAlpha = dark; return vec3(0.17, 0.06, 0.0) * dark; }
  float e = 0.75, h = sqrt(max(q, 0.0));
  vec2 g = vec2(body(p + vec2(e, 0.0)) - body(p - vec2(e, 0.0)), body(p + vec2(0.0, e)) - body(p - vec2(0.0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-g.x * 0.5, g.y * 0.5, max(h, 0.6)));                   // y up from here on
  float deep = clamp(h / 17.0, 0.0, 1.0);
  // Light goes in at the top left and comes out at the bottom right, so that's the side that glows.
  float through = clamp(dot(n.xy, normalize(vec2(0.45, -0.9))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 amber = mix(vec3(0.98, 0.62, 0.10), uAccent, 0.30);
  vec3 c = mix(amber * vec3(1.06, 1.06, 0.90), amber * vec3(0.93, 0.68, 0.34), deep * 0.9);
  c *= 0.70 + 0.55 * through;
  c += vec3(1.0, 0.72, 0.20) * 0.42 * pow(through, 4.0) * (1.0 - n.z * 0.6);
  c *= 0.56 + 0.44 * smoothstep(0.0, 0.42, n.z);                                  // the rim, where you look through most honey
  // The pool: lit from just under its surface, with slow light moving in it.
  float sunk = clamp((h - 20.0) / 12.0, 0.0, 1.0);
  c = mix(c, amber * (vec3(1.08, 1.06, 0.72) - sunk * vec3(0.12, 0.36, 0.42) + 0.10 * sin(p.x * 0.030 + uTime * 0.4 + sin(p.x * 0.013 - uTime * 0.3 + p.y * 0.05) * 2.0)), step(20.0, h) * 0.85);
  // Reflections: a soft lamp high on the left, its long streak down a strand, an echo low right, and sky.
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec2 w = (r.xy - vec2(-0.48, 0.60)) / vec2(0.24, 0.32);
  c = mix(c, vec3(1.0, 0.985, 0.93), 0.92 * smoothstep(1.0, 0.60, length(w)));
  c = mix(c, vec3(1.0, 0.95, 0.78), 0.62 * smoothstep(0.17, 0.06, abs(r.x + 0.62)) * smoothstep(0.75, 0.30, abs(r.y)));
  c += vec3(1.0, 0.86, 0.55) * 0.34 * smoothstep(0.35, 0.0, length(r.xy - vec2(0.62, -0.60)));
  c += vec3(1.0, 0.90, 0.66) * 0.34 * smoothstep(0.35, 0.95, r.y);
  float a = mix(0.86, 0.97, deep);
  gAlpha = cover * a + dark * (1.0 - cover * a);
  return clamp(c, 0.0, 1.0) * cover * a + vec3(0.17, 0.06, 0.0) * dark * (1.0 - cover * a);
}`;
const ease = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
let top = 50, bottom = 72, checked = -1;
const honeyFX = createStage({
    key: 'honey',
    canvasId: 'honeyCanvas',
    // lvh: the height with the browser's own bars hidden, so it doesn't change as they come and go.
    css: 'left:0;top:0;width:100%;height:100%;height:100lvh;',
    mesh, shade: shader(COUNT), eye: 1000, maxDpr: 1.5,
    pose(t, w, h) {
        if (t < checked || t - checked > 0.5) { // sizes, never positions: a phone reports those late during a scroll
            checked = t;
            const tall = (sel) => { const el = document.querySelector(sel); return el ? el.offsetHeight : 0; };
            top = tall('.topbar');
            bottom = tall('.tabbar');
        }
        const pool = h - bottom - 34, room = pool - top;
        const strands = [], drops = [];
        // Wider screens get the two outer strands at the edges and the rest spread between.
        for (let i = 0; i < COUNT; i++) {
            const s = STRANDS[i];
            if (!s) {
                strands.push(0, 0, 0, 0);
                drops.push(0, 0, 0, 0);
                continue;
            }
            const [fx, rest, full, R, period, head] = s;
            const phase = (t / period + head) % 1, GROW = 0.74;
            const x = fx * w, long = top + full * room, short = top + rest * room;
            const since = (phase - GROW) * period; // seconds after letting go
            const swell = since < 0 ? ease(phase / GROW) : 1 - clamp01(since / 0.35);
            const reach = since < 0 ? ease(phase / GROW) : 1 - ease(clamp01(since / ((1 - GROW) * period)));
            strands.push(x, short + (long - short) * reach, R * (0.52 + 0.48 * swell), R * (0.54 - 0.18 * reach));
            // Honey lets go slowly, then it's just a falling thing.
            const fall = since < 0 ? -1 : 14 * since + 210 * since * since, y = long + fall;
            const landed = Math.sqrt(Math.max(0, pool + 10 - long) / 210);
            drops.push(x, y, since >= 0 && y < pool + 24 ? R * 0.96 : 0, since > landed ? clamp01(1 - (since - landed) / 1.5) : 0);
        }
        return { spin: 0, pitch: 0, lean: 0, x: 0, y: 0, scale: 1, sparks: [], data: [top, pool, 0.42, 0, ...strands, ...drops] };
    },
});
export default honeyFX;
