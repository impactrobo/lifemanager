/**
 * Frutiger Aero — a whole little world behind the app, in two layers.
 *
 * THE SCENE. scene.webp is painted in two halves (see art.gen.js): the sky and island, and the same
 * view from under the water. The shader joins them at a waterline that rolls by itself, with moving caustics and light shafts below and aurora ribbons above. Glass
 * bubbles rise through both halves. Each one looks the scene up again along a bent ray, so what you
 * see in a bubble really is what's behind it, upside down at the rim.
 *
 * THE PAN. Scrolling tilts the view: down the page looks down toward the reef, back up toward the
 * sky. It's a gentle fraction of the scroll, and nearer things (bubbles) shift a little more.
 *
 * THE FISH. Real meshes, in three species built from one body plan; the vertex shader bends them to
 * swim and the fragment shader paints the stripes.
 *
 * Under prefers-reduced-motion, or without WebGL, neither runs and theme.css's still.webp shows.
 * The loops and the cleanup are in ../shared/stage.ts.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet, surface } from '../shared/stage.js';
import type { Pose, Vec3 } from '../shared/stage.js';

// ---- THE SCENE ----
/** Where the water meets the air, as a share of the painting from the top. */
const WATER = 0.635;
/** How much of the painting's height is in view, where the view starts, and how far it can pan. */
const VIEW = 0.88, PAN_FROM = 0.03, PAN = 0.12;
/** Glass: across (share of width), radius px, seconds to rise, head start. */
const BUBBLES = [
  [0.80, 44, 46, 0.86], [0.14, 30, 38, 0.52], [0.52, 20, 30, 0.97], [0.93, 24, 34, 0.30], [0.33, 13, 25, 0.16],
  [0.68, 15, 27, 0.66], [0.06, 17, 29, 0.05], [0.44, 34, 42, 0.22], [0.24, 9, 21, 0.78], [0.88, 10, 22, 0.58],
];
const quad: number[] = [];
facet(quad, 0, [[-3000, -3000, 0], [3000, -3000, 0], [3000, 3000, 0], [-3000, 3000, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]]);

const SCENE_SHADE = `
uniform vec4 uData[${BUBBLES.length + 1}];   // first: waterline, tilt, top of the view, screen height. Then bubbles: x, y, radius
// Everything below works in heights of the painting: x from the middle, y down from the top.
vec3 above(vec2 q) { return texture2D(uTex, vec2(q.x / 0.576 + 0.5, min(q.y / 0.72 * 0.625, 0.6235))).rgb; }
vec3 below(vec2 q) { return texture2D(uTex, vec2(q.x / 0.576 + 0.5, clamp(0.625 + (q.y - 0.568) / 0.432 * 0.375, 0.6265, 0.999))).rgb; }
float wave(float x, float s) {
  return 0.0055 * sin(x * 11.0 + uTime * 0.9 + s) + 0.0032 * sin(x * 23.0 - uTime * 1.4 + s * 2.3);
}
vec3 aurora(vec3 c, vec2 q) {
  for (int i = 0; i < 3; i++) {
    float f = float(i), x = q.x + 0.25;
    float y = 0.13 + 0.10 * f + (0.30 - 0.24 * f) * x + 0.050 * sin(x * (5.0 + f * 1.7) + uTime * (0.16 + 0.05 * f) + f * 2.1) + 0.02 * sin(x * 13.0 - uTime * 0.23 + f);
    float d = y - q.y;                                                  // above the ribbon's edge is positive
    vec3 tone = i == 0 ? vec3(0.42, 0.96, 0.30) : i == 1 ? vec3(0.16, 0.95, 0.78) : mix(uAccent, vec3(0.9, 1.0, 0.6), 0.35);
    float curtain = d > 0.0 ? exp(-d * 13.0) : exp(d * 420.0);
    float fan = 0.5 + 0.5 * sin(d * 520.0 / (0.5 + 2.5 * abs(x - 0.1 - 0.2 * f)) + f);
    float rays = 0.72 + 0.28 * sin(x * 46.0 + d * 30.0 + uTime * 0.5 + f * 4.0);
    c = mix(c, tone, curtain * rays * 1.05 * (1.0 - c.r));               // blue sky takes the colour, white cloud doesn't
    c += tone * (pow(fan, 5.0) * exp(-abs(d) * 34.0) * step(0.0, d) * 0.22) + vec3(0.75) * exp(-d * d * 260000.0) * (0.5 + 0.5 * sin(x * 7.0 - uTime * 0.6 + f * 2.0));
  }
  return c;
}
float caustic(vec2 p) {
  float t = uTime * 0.55; vec2 i = p; float c = 0.0;
  for (int n = 1; n <= 3; n++) {
    float f = t * (1.0 - 0.9 / float(n));
    i = p + vec2(cos(f - i.x) + sin(f + i.y), sin(f - i.y) + cos(f + i.x));
    c += 1.0 / max(length(vec2(p.x / (sin(i.x + f) * 200.0 + 0.001), p.y / (cos(i.y + f) * 200.0 + 0.001))), 0.001);
  }
  c = 1.17 - pow(c / 3.0, 1.4);
  return pow(abs(c), 8.0);
}
vec3 scene(vec2 q) {
  float line = uData[0].x + uData[0].y * q.x, front = line + wave(q.x, 0.0), back = line - 0.013 + 0.8 * wave(q.x * 0.8 + 0.3, 2.6);
  vec3 c = vec3(0.0);
  if (q.y < front) {
    c = aurora(above(q), q);
    if (q.y > back) {                                                   // the far side of the swell, seen through its skin
      float d = (q.y - back) / max(front - back, 0.002);
      c = mix(above(vec2(q.x + 0.02 * sin(q.y * 300.0), 2.0 * back - q.y - 0.05)), vec3(0.16, 0.66, 0.88), 0.55) + 0.55 * smoothstep(0.20, 0.0, d) + 0.18 * smoothstep(0.6, 1.0, d);
    }
  } else {
    float d = q.y - front;
    c = below(q + vec2(0.0035 * sin(q.y * 60.0 + uTime * 1.3), 0.0022 * sin(q.x * 50.0 - uTime)));
    float shaft = pow(0.5 + 0.5 * sin((q.x + q.y * 0.45) * 21.0 + 1.5 * sin(uTime * 0.25) + 2.0 * sin(q.x * 7.0 - uTime * 0.2)), 3.0);
    c += vec3(0.75, 0.95, 0.85) * shaft * 0.34 * exp(-d * 6.0);
    c += vec3(0.9, 1.0, 0.85) * clamp(caustic(vec2(q.x, (q.y - 0.5) * 1.8) * 30.0 - 250.0), 0.0, 1.2) * (0.10 + 0.10 * smoothstep(0.80, 0.88, q.y));
    // The skin of the water: a hard white line, then thick glass thinning out below it.
    c = mix(c, vec3(0.62, 0.93, 1.0), 0.75 * exp(-d * 90.0));
    c += vec3(0.95) * smoothstep(0.0030, 0.0008, d) + vec3(0.5) * exp(-pow((d - 0.011 - 0.003 * sin(q.x * 31.0 + uTime)) * 480.0, 2.0));
  }
  return c;
}
vec3 shade(vec3 n0, vec3 v0) {
  float h = uData[0].w;
  vec2 q = vec2(vPos.x / h, 0.5 - vPos.y / h) * ${VIEW} + vec2(0.0, uData[0].z);
  vec3 c; vec3 hit = vec3(0.0); float turn = 0.0;
  for (int i = 1; i <= ${BUBBLES.length}; i++) {
    vec2 d = (q - uData[i].xy) / uData[i].z;
    if (dot(d, d) < 1.0) { hit = vec3(d, uData[i].z); turn = float(i); }
  }
  if (hit.z <= 0.0) return scene(q);
  float r2 = dot(hit.xy, hit.xy), r = sqrt(r2), z = sqrt(1.0 - r2), rim = 1.0 - z;
  // Thick glass: nearly straight through the middle, swinging round to the far side by the edge.
  vec2 at = q - hit.xy * hit.z;
  c = scene(at + hit.xy * hit.z * (0.80 - 2.6 * r2 * r2 * r));
  vec3 film = 0.5 + 0.5 * cos(6.2832 * (1.6 * rim + 0.35 * hit.x - 0.25 * hit.y + 0.05 * uTime + turn * 0.17 + vec3(0.0, 0.33, 0.67)));
  c *= 1.0 - 0.22 * smoothstep(0.55, 0.95, r);
  c = mix(c, film + 0.15, 0.34 * smoothstep(0.35, 0.95, r));
  c += vec3(0.85, 0.97, 1.0) * smoothstep(0.86, 0.985, r) * 0.65;
  vec2 w = hit.xy - vec2(-0.40, -0.46); w = vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8);          // the window it reflects
  c += vec3(1.0) * smoothstep(1.0, 0.55, length(w / vec2(0.30, 0.16)));
  c += vec3(0.75) * smoothstep(0.16, 0.0, abs(r - 0.80)) * smoothstep(0.55, 0.95, dot(hit.xy / max(r, 0.01), vec2(0.64, 0.77)));
  float px = 1.5 / (hit.z * h);
  return mix(c, scene(q), smoothstep(1.0 - px, 1.0, r));                                                   // soft edge
}`;

let pan = 0;     // 0 at the top of a page, easing toward 1 as you go down
const scene = createStage({
  key: 'frutigeraero',
  canvasId: 'aeroSceneCanvas',
  css: 'left:0;top:0;width:100%;height:100%;',
  mesh: quad, shade: SCENE_SHADE, eye: 1000, maxDpr: 1.5,
  textureUrl: new URL('scene.webp', import.meta.url).href,
  pose(t, w, h) {
    // Levels off, so a long page doesn't run out of painting. Eased, so a new screen glides there.
    pan += (1 - Math.exp(-Math.max(0, window.scrollY) / (h * 1.2)) - pan) * 0.16;
    const top = PAN_FROM + PAN * pan;
    const data = [WATER, 0.016 * Math.sin(t * 0.31), top, h];
    for (const [cx, r, rise, start] of BUBBLES) {
      const k = (t / rise + start) % 1;
      data.push((w * VIEW * (cx - 0.5 + 0.05 * Math.sin(t * 0.5 + start * 20))) / h, 1.10 - 1.18 * k - PAN * pan * r / 60, (r * VIEW * (1 + 0.02 * Math.sin(t * 1.7 + start * 9))) / h, 0);
    }
    return { spin: 0, pitch: 0, lean: 0, x: w / 2, y: h / 2, scale: 1, sparks: [], data };
  },
});

// ---- THE FISH ----
const L = 92;                                    // nose to the root of the tail, px
/** Height, thickness, and how far the top and bottom fins stand out, as shares of the length. */
const SPECIES = [
  { high: 0.25, wide: 0.15, top: 0.13, under: 0.10 },    // clownfish
  { high: 0.38, wide: 0.10, top: 0.15, under: 0.14 },    // butterflyfish
  { high: 0.27, wide: 0.10, top: 0.10, under: 0.09 },    // blue tang
];
const fishMesh: number[] = [];
SPECIES.forEach((s, kind) => {
  const body = kind * 2, fin = body + 1;
  const girth = (v: number): number => Math.pow(Math.sin(Math.PI * Math.pow(Math.max(0, v) * 0.93, 0.62)), 0.75);
  surface(fishMesh, body, 28, 26, (u, v) => {
    const a = u * Math.PI * 2, k = girth(Math.min(v, 1));
    return [L * (0.5 - Math.max(0, v)), k * s.high * L * Math.sin(a), k * s.wide * L * Math.cos(a)];
  });
  surface(fishMesh, fin, 14, 8, (u, v) => {             // tail
    const a = (u - 0.5) * 1.5, r = L * 0.34 * (0.1 + 0.9 * v) * (1 - (kind ? 0.28 : 0.06) * Math.cos(a * 2.1));
    return [-L * 0.46 - r * Math.cos(a), r * 1.12 * Math.sin(a), 0];
  });
  for (const side of [1, -1]) surface(fishMesh, fin, 22, 5, (u, v) => { // along the back, then the belly
    const from = side > 0 ? 0.24 : 0.52, at = from + (0.93 - from) * u, out = (side > 0 ? s.top : s.under) * L;
    const notch = kind === 0 && side > 0 ? 1 - 0.45 * Math.exp(-Math.pow((u - 0.55) / 0.1, 2)) : 1;
    return [L * (0.5 - at) - v * 9, side * (girth(at) * s.high * L * 0.93 + v * out * notch * Math.pow(Math.max(0, Math.sin(Math.PI * (0.06 + 0.9 * u))), 0.6)), 0];
  });
  for (const side of [1, -1]) surface(fishMesh, fin, 8, 5, (u, v) => {  // the pair at the sides
    const a = -0.5 + (u - 0.5) * 1.3, r = L * 0.19 * v;
    return [L * 0.12 - r * Math.cos(a), -L * 0.05 + r * Math.sin(a), side * (s.wide * L * 0.93 + r * 0.45)];
  });
});

const FISH_SHADE = `
vec3 shade(vec3 n, vec3 v) {
  float kind = floor(vMat / 2.0 + 0.01), fin = step(0.5, vMat - kind * 2.0);
  float x = vObj.x / ${L}.0, y = vObj.y / ${L}.0;
  vec3 c; float e;
  float fan = 0.84 + 0.16 * sin(vUv.x * (fin > 0.5 ? 90.0 : 0.0));
  if (kind < 0.5) {
    c = mix(vec3(1.0, 0.40, 0.03), vec3(1.0, 0.60, 0.12), smoothstep(0.05, -0.25, y));
    float b = min(abs(x - 0.235 - 1.2 * y * y) - 0.045, min(abs(x + 0.02 + 0.03 * cos(y * 12.0)) - 0.055, abs(x + 0.36) - 0.028));
    if (fin < 0.5 || x > -0.43) { c = mix(c, vec3(0.03), smoothstep(0.022, 0.012, b)); c = mix(c, vec3(0.97, 0.99, 1.0), smoothstep(0.004, -0.006, b)); }
    if (fin > 0.5) c = mix(c, vec3(0.03), smoothstep(0.78, 0.88, vUv.y));
  } else if (kind < 1.5) {
    c = mix(vec3(1.0, 0.84, 0.04), vec3(0.97, 0.98, 0.95), smoothstep(-0.20, -0.02, x - y * 0.35) * (1.0 - fin));
    float lines = smoothstep(0.55, 0.85, sin((x * 0.8 + abs(y + 0.03) * 0.9) * 75.0));
    c = mix(c, vec3(0.10, 0.11, 0.16), lines * 0.75 * smoothstep(-0.16, -0.05, x) * smoothstep(0.30, 0.24, x) * (1.0 - fin));
    c = mix(c, vec3(0.02), smoothstep(0.040, 0.028, abs(x - 0.315 + 0.10 * y)) * (1.0 - fin));
    if (fin > 0.5) c = mix(c, vec3(0.03), smoothstep(0.03, 0.0, abs(vUv.y - 0.82)) * step(x, 0.1));
  } else {
    c = mix(vec3(0.02, 0.22, 0.95), vec3(0.10, 0.50, 1.0), smoothstep(0.1, -0.2, y));
    float swoosh = smoothstep(0.035, 0.0, abs(y - 0.10 + 0.9 * (x - 0.02) * (x - 0.02)) - 0.045) * step(x, 0.33);
    c = mix(c, vec3(0.01, 0.02, 0.09), swoosh * (1.0 - fin));
    if (fin > 0.5) c = x < -0.45 ? mix(vec3(1.0, 0.85, 0.05), vec3(0.01, 0.02, 0.09), smoothstep(0.30, 0.42, abs(vUv.x - 0.5))) : mix(c, vec3(0.01, 0.02, 0.09), smoothstep(0.7, 0.85, vUv.y));
  }
  c *= fan;
  // Scales, then the eye.
  if (fin < 0.5) {
    vec2 s = vec2(x * 46.0, y * 46.0); s.x += 0.5 * mod(floor(s.y), 2.0); s = fract(s) - 0.5;
    c *= 0.93 + 0.12 * smoothstep(0.5, 0.15, length(s));
    e = length(vec2(x - 0.335, y - 0.035));
    c = mix(c, kind < 0.5 ? vec3(1.0, 0.72, 0.30) : vec3(0.95), smoothstep(0.038, 0.032, e)); c = mix(c, vec3(0.01), smoothstep(0.027, 0.022, e));
    c += vec3(1.0) * smoothstep(0.011, 0.006, length(vec2(x - 0.343, y - 0.045)));
  }
  float web = pow(0.5 + 0.5 * sin(vPos.x * 0.10 + uTime * 1.7 + 2.0 * sin(vPos.y * 0.09 - uTime)), 4.0);
  float lit = 0.62 + 0.42 * n.y + 0.28 * max(n.z, 0.0) * (1.0 - fin) + 0.25 * fin;
  c = c * lit + c * web * 0.30 * max(n.y + 0.4, 0.0);
  c += vec3(0.8, 0.95, 1.0) * pow(max(dot(n, normalize(vec3(-0.25, 0.85, 0.5))), 0.0), 26.0) * 0.5 * (1.0 - fin);
  c = mix(c, vec3(0.25, 0.75, 0.90), 0.10 + 0.22 * pow(1.0 - abs(dot(n, v)), 2.0) * (1.0 - fin));         // water between us
  gAlpha = mix(1.0, 0.90 - 0.25 * vUv.y, fin);
  return c * gAlpha;
}`;
/** uTint carries the species and where this fish is in its stroke. */
const WARP = `vec3 warp(vec3 p) {
  if (abs(floor(aMat / 2.0 + 0.01) - uTint.x) > 0.5) return vec3(0.0);
  float back = clamp(0.25 - p.x / ${L}.0, 0.0, 1.3);
  p.z += back * back * 17.0 * sin(uTime * uTint.z + uTint.y + p.x * 0.045);
  return p;
}`;
/** Their canvas is the bottom of the screen, this much of it. */
const FISH_BOX = 0.5;
/** species, size, depth down the water (0-1), px a second, head start */
const SHOAL = [[0, 0.72, 0.20, 34, 0.35], [1, 0.86, 0.50, 25, 0.62], [2, 0.64, 0.34, 40, 0.10], [0, 0.44, 0.62, 29, 0.85], [2, 0.42, 0.12, 31, 0.55]];
const chance = (n: number): number => { const x = Math.sin(n * 91.7) * 43758.5453; return x - Math.floor(x); };

const fish = createStage({
  key: 'frutigeraero',
  canvasId: 'aeroFishCanvas',
  css: `left:0;bottom:0;width:100%;height:${FISH_BOX * 100}%;`,
  mesh: fishMesh, shade: FISH_SHADE, warp: WARP, eye: 620, noStill: true,
  pose(t, w, h) {
    return SHOAL.map(([kind, size, depth, pace, start], i): Pose => {
      const across = w + 260, k = (t * pace) / across + start, lap = Math.floor(k), dir = chance(lap * 7 + i) < 0.5 ? -1 : 1;
      const x = -130 + (k - lap) * across + 14 * Math.sin(t * 0.6 + i * 2);
      // Depth in the painting, then through the view onto this canvas, so they pan with the water.
      const deep = WATER + 0.045 + 0.19 * Math.min(1, Math.max(0, depth + 0.3 * (chance(lap * 13 + i + 50) - 0.5)));
      const y = ((deep - PAN_FROM - PAN * pan) / VIEW - (1 - FISH_BOX)) * (h / FISH_BOX);
      const bob = t * 0.5 + i * 1.9;
      const tint: Vec3 = [kind, i * 2.3, 4.2 + pace * 0.09];
      return { spin: (dir > 0 ? 0 : Math.PI) + 0.38 * Math.sin(t * 0.33 + i * 1.3), pitch: 0.06, lean: dir * 0.10 * Math.cos(bob),
        x: dir > 0 ? x : w - x, y: y - 9 * Math.sin(bob), scale: size, tint, sparks: [] };
    });
  },
});

const aeroFX: AestheticFX = {
  key: 'frutigeraero',
  init(root) { scene.init(root); fish.init(root); },
  destroy() { fish.destroy(); scene.destroy(); pan = 0; },
};
export default aeroFX;
