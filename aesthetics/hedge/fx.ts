/**
 * Hedge — the gold ring, in 3D.
 *
 * A torus lit by reflection: each pixel looks up what it would mirror in a small made-up studio
 * (a bright overhead panel, a side strip in the character's accent colour, a dark floor) and tints
 * it gold. The studio stays put while the ring turns, so the highlights slide round the metal.
 *
 * It floats low and centred, the same spot as Cartomancer's symbol. Everything about
 * running the loop and cleaning up is in ../shared/stage.ts. ring.webp is a still of this same ring,
 * shown by theme.css for reduced motion or when WebGL isn't available.
 *
 * Every so often seven cut gems also fly across the top of the backdrop together: see GEMS below.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, facet, surface, rotate } from '../shared/stage.js';
import type { Pose, Spark, Vec3 } from '../shared/stage.js';

const R = 70, TUBE = 20;   // ring radius and thickness, px
const SCALE = 1.35;
const TURN_S = 13;
/** Where the key light's highlight sits: halfway between the light and the eye. */
const HALF: Vec3 = [-0.36, 0.5, 0.79];

const mesh: number[] = [];
surface(mesh, 0, 96, 36, (u, v) => {
  const a = u * Math.PI * 2, b = v * Math.PI * 2, d = R + TUBE * Math.cos(b);
  return [d * Math.cos(a), d * Math.sin(a), TUBE * Math.sin(b)];
});

const SHADE = `
vec3 studio(vec3 r) {
  float up = r.y * 0.5 + 0.5;
  vec3 c = mix(vec3(0.10, 0.055, 0.02), vec3(0.62, 0.60, 0.58), smoothstep(0.30, 0.95, up));
  c += vec3(0.55, 0.42, 0.26) * smoothstep(0.34, 0.0, up);                 // bounce off the floor
  c *= 1.0 - 0.62 * exp(-36.0 * (r.y + 0.06) * (r.y + 0.06));                    // dark horizon
  float key = smoothstep(0.30, 0.16, abs(r.y - 0.72)) * smoothstep(0.62, 0.40, abs(r.x + 0.42));
  c += vec3(2.1, 2.0, 1.85) * key;
  float strip = smoothstep(0.17, 0.06, abs(r.x - 0.80)) * smoothstep(0.75, 0.45, abs(r.y - 0.05));
  c += (uAccent * 1.1 + 0.35) * strip;
  c += uAccent * 0.35 * smoothstep(0.35, 0.9, -r.x) * smoothstep(0.3, -0.5, r.y);
  return c;
}
vec3 shade(vec3 n, vec3 v) {
  vec3 r = reflect(-v, n);
  float f = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 gold = mix(vec3(1.0, 0.70, 0.20), vec3(1.0, 0.93, 0.72), f);
  vec3 c = studio(r) * gold * 1.15 + vec3(0.20, 0.105, 0.012);
  return 1.0 - exp(-c * 1.5);
}`;

/** The two spots on a torus that face the key light: outer side, and across the hole. */
function sparks(pose: Pose, t: number): Spark[] {
  // Undo the pose by projecting onto the rotated axes.
  const axis = (a: Vec3): number => { const w = rotate(a, pose); return w[0] * HALF[0] + w[1] * HALF[1] + w[2] * HALF[2]; };
  const h: Vec3 = [axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])];
  const flat = Math.hypot(h[0], h[1]) || 1;
  const out: Spark[] = [];
  for (const side of [1, -1]) {
    const k = side * R / flat;
    const p = rotate([h[0] * k + h[0] * TUBE, h[1] * k + h[1] * TUBE, h[2] * TUBE], pose);
    const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * (side > 0 ? 1.9 : 2.7) + side), 3);
    if (side < 0 && Math.abs(h[2]) < 0.45) continue; // hidden behind the near side
    out.push({ x: pose.x + p[0] * SCALE, y: pose.y - p[1] * SCALE, size: side > 0 ? 78 : 48, alpha: 0.25 + 0.75 * twinkle, color: [1, 0.85, 0.45] });
  }
  return out;
}

const ring = createStage({
  key: 'hedge',
  canvasId: 'hedgeRingCanvas',
  css: 'left:50%;bottom:64px;width:340px;height:340px;margin-left:-170px;'
    + 'background:radial-gradient(closest-side, rgba(255,196,72,0.30), rgba(255,170,40,0.10) 55%, rgba(255,170,40,0) 100%);',
  mesh, shade: SHADE, eye: 620,
  pose(t) {
    const pose: Pose = { spin: (t / TURN_S) * Math.PI * 2, pitch: 0.16, lean: -0.14 + 0.04 * Math.sin(t * 0.7),
      x: 170, y: 170 + 5 * Math.sin(t * 0.8), scale: SCALE, sparks: [] };
    pose.sparks = sparks(pose, t);
    return pose;
  },
});

// ---- GEMS ----
// Seven hexagonal brilliants in the seven classic colours, each tumbling on its own axis. Every
// pixel is really traced: the eye's ray bends in through a facet, bounces off the inside of the
// stone up to four times, loses the other colours to the glass as it goes, and picks up whatever
// it points at on the way out. That's where the hard bright and dark facets come from.

const GIRDLE = 30, TABLE = 17, CROWN = 15, DEPTH = 28;    // px, half-widths and heights
const COLORS: Vec3[] = [[0.95, 0.10, 0.02], [1.0, 0.80, 0.06], [0.16, 0.74, 0.06], [0.08, 0.80, 0.95],
  [0.04, 0.16, 1.0], [0.84, 0.05, 0.88], [0.80, 0.84, 0.88]];
const FIRST_S = 2.5;       // after the theme comes on
const EVERY_S = 24;
const SPEED = 170;         // px a second, on average
const GAP = 52;            // spacing along the line

const gemMesh: number[] = [];
const hex = (i: number, r: number, y: number): Vec3 => [r * Math.cos(i * Math.PI / 3), y, r * Math.sin(i * Math.PI / 3)];
const flat4: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]];
for (let i = 0; i < 6; i++) {
  facet(gemMesh, 0, [hex(i, GIRDLE, 0), hex(i, TABLE, CROWN), hex(i + 1, TABLE, CROWN), hex(i + 1, GIRDLE, 0)], flat4);
  facet(gemMesh, 0, [hex(i, GIRDLE, 0), hex(i + 1, GIRDLE, 0), [0, -DEPTH, 0], [0, -DEPTH, 0]], flat4);
  facet(gemMesh, 0, [[0, CROWN, 0], hex(i + 1, TABLE, CROWN), hex(i, TABLE, CROWN), [0, CROWN, 0]], flat4);
}
// The same solid as planes (outward normal, distance) for the tracer: radial part, height part.
const COS30 = Math.sqrt(3) / 2;
const plane = (r: number, y: number, rise: number, run: number): string => {
  const l = Math.hypot(rise, run);
  return `vec3(${(rise / l).toFixed(5)}, ${(run / l).toFixed(5)}, ${((r * rise + y * run) / l).toFixed(5)})`;
};
const GEM_SHADE = `
const vec3 UP = ${plane(GIRDLE * COS30, 0, CROWN, (GIRDLE - TABLE) * COS30)};
const vec3 DOWN = ${plane(GIRDLE * COS30, 0, DEPTH, -GIRDLE * COS30)};
vec3 lamps(vec3 r) {
  vec3 c = vec3(0.015) + vec3(0.22) * smoothstep(0.0, 1.0, r.y);
  c += vec3(2.9) * smoothstep(0.62, 0.74, dot(r, vec3(-0.50, 0.62, 0.60)));
  c += vec3(2.2) * smoothstep(0.80, 0.88, dot(r, vec3(0.78, 0.25, 0.57)));
  c += vec3(1.6) * smoothstep(0.55, 0.75, dot(r, vec3(0.20, -0.75, -0.63)));
  float s = sin(r.x * 9.0 + 0.7) * sin(r.y * 8.0 + 1.9) * sin(r.z * 7.0 + 0.4);
  return c + vec3(4.0) * smoothstep(0.42, 0.72, s);                          // a scatter of small lights
}
float best; vec3 bestN; float near1; float near2;
void side(vec3 p, vec3 d, vec3 n, float dist) {
  float gap = dist - dot(n, p), k = dot(n, d);
  if (gap < near1) { near2 = near1; near1 = gap; } else if (gap < near2) near2 = gap;
  if (k > 0.0001) { float t = max(gap, 0.0) / k; if (t < best && t > 0.01) { best = t; bestN = n; } }
}
void pair(vec3 p, vec3 d, vec2 a) {
  side(p, d, vec3(a.x * UP.x, UP.y, a.y * UP.x), UP.z); side(p, d, vec3(-a.x * UP.x, UP.y, -a.y * UP.x), UP.z);
  side(p, d, vec3(a.x * DOWN.x, DOWN.y, a.y * DOWN.x), DOWN.z); side(p, d, vec3(-a.x * DOWN.x, DOWN.y, -a.y * DOWN.x), DOWN.z);
}
void solid(vec3 p, vec3 d) {
  best = 1e4; bestN = vec3(0.0, 1.0, 0.0); near1 = 1e4; near2 = 1e4;
  side(p, d, vec3(0.0, 1.0, 0.0), ${CROWN}.0);
  pair(p, d, vec2(0.0, 1.0)); pair(p, d, vec2(${COS30.toFixed(5)}, 0.5)); pair(p, d, vec2(${COS30.toFixed(5)}, -0.5));
}
vec3 shade(vec3 n, vec3 v) {
  float facing = max(dot(n, v), 0.0);
  float fres = 0.05 + 0.80 * pow(1.0 - facing, 5.0);
  vec3 p = vObj, d = refract(-v * uRot, n * uRot, 0.60);                     // v * M is M's inverse here
  vec3 soak = (1.0 - uTint) * 0.085, sum = vec3(0.0);
  float left = 1.0, travelled = 0.0, edge = 0.0;
  for (int i = 0; i < 4; i++) {
    solid(p, d);
    if (i == 0) edge = smoothstep(0.75, 0.1, near2);
    p += d * best; travelled += best;
    vec3 o = refract(d, -bestN, 1.66);
    if (dot(o, o) > 0.01) { sum += left * 0.82 * lamps(uRot * o) * exp(-soak * travelled); left *= 0.18; }
    d = reflect(d, bestN);
  }
  sum += left * lamps(uRot * d) * exp(-soak * travelled);
  vec3 c = sum * 1.15 + uTint * uTint * 0.20;
  c = mix(c, lamps(reflect(-v, n)), fres) + (uTint * 0.8 + 0.2) * edge * 0.45;
  c = 1.0 - exp(-c * 1.5);
  gAlpha = clamp(0.72 + 0.5 * max(c.r, max(c.g, c.b)), 0.0, 1.0);           // the dark facets let the scene through
  return c;
}`;

/** Steady random numbers for one pass, different every time the theme comes on. */
let luck = 1;
const roll = (pass: number, n: number): number => {
  const x = Math.sin(pass * 127.1 + n * 311.7 + luck * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Where a pass comes from and goes to. Any side, any height, sometimes diving in from the top, but
 * one end is always up by the header, where no card is in the way.
 */
function route(pass: number, w: number, h: number): { x: number; y: number; dx: number; dy: number; length: number; bow: number } {
  const high = 60 + roll(pass, 1) * 110, low = h * (0.22 + 0.48 * roll(pass, 2));
  let from: [number, number] = [0, high], to: [number, number] = [w, low];
  const kind = roll(pass, 3);
  if (kind < 0.3) { from = [0, low]; to = [w, high]; }                       // climbs
  else if (kind < 0.55) { from = [w * (0.05 + 0.4 * roll(pass, 4)), 0]; to = [w, low]; } // dives from the top
  if (roll(pass, 5) < 0.5) { from[0] = w - from[0]; to[0] = w - to[0]; }
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return { x: from[0], y: from[1], dx: (to[0] - from[0]) / length, dy: (to[1] - from[1]) / length, length, bow: (roll(pass, 6) - 0.5) * 120 };
}

const gems = createStage({
  key: 'hedge',
  canvasId: 'hedgeGemCanvas',
  css: 'left:0;top:0;width:100%;height:100%;',
  mesh: gemMesh, shade: GEM_SHADE, eye: 420, noStill: true,
  pose(t, w, h) {
    const since = t - FIRST_S, pass = Math.floor(since / EVERY_S);
    if (since < 0) return [];
    const way = route(pass, w, h), train = GAP * (COLORS.length - 1) + 120;
    const k = (since - pass * EVERY_S) / Math.min(EVERY_S - 2, (way.length + train + 60) / SPEED);
    if (k > 1) return [];
    const dir = way.dx < 0 ? -1 : 1;
    // Quick in, easing through the middle, quick out.
    const along = k + 0.11 * Math.sin(k * Math.PI * 2);
    const lead = -60 + along * (way.length + train + 60);
    return COLORS.map((tint, i) => {
      const back = i * GAP, a = t * 1.7 - i * 0.55;
      const at = (b: number): [number, number] => {
        const d = lead - b;
        const off = way.bow * Math.sin(Math.PI * Math.max(0, Math.min(1, d / way.length))) + 22 * Math.sin(t * 1.7 - b * 0.0125) + 6 * Math.sin(t * 2.3 + b);
        return [way.x + way.dx * d - way.dy * off * dir, way.y + way.dy * d + way.dx * off * dir];
      };
      const [x, y] = at(back);
      const pose: Pose = { spin: dir * (t * 2.1 + i * 0.9), pitch: 0.30 + 0.22 * Math.sin(a), lean: dir * -0.16 + 0.2 * Math.sin(a * 0.8 + i),
        x, y, scale: 0.9, tint, sparks: [] };
      // A glint on the crown that comes and goes, and a short wake of glitter in the stone's colour.
      const c = rotate([-TABLE * 0.7, CROWN, TABLE * 0.5], pose);
      pose.sparks.push({ x: x + c[0] * 0.9, y: y - c[1] * 0.9, size: 46, alpha: Math.pow(0.5 + 0.5 * Math.sin(t * 4.3 + i * 2.1), 5), color: tint });
      for (let j = 1; j <= 5; j++) {
        const [tx, ty] = at(back + 14 + j * 11), tw = 0.5 + 0.5 * Math.sin(t * 9 + i * 3.1 + j * 1.7);
        pose.sparks.push({ x: tx, y: ty + 13 * Math.sin(i * 5 + j * 2.4), size: 15 - j * 1.4, alpha: 0.75 * tw * (1 - j / 7), color: tint });
      }
      return pose;
    });
  },
});

const hedgeFX: AestheticFX = {
  key: 'hedge',
  init(root) { luck = Math.random() * 100; ring.init(root); gems.init(root); },
  destroy() { gems.destroy(); ring.destroy(); },
};
export default hedgeFX;
