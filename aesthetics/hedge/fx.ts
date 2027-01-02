/**
 * Hedge — the gold ring, in 3D.
 *
 * A torus lit by reflection: each pixel looks up what it would mirror in a small made-up studio
 * (a bright overhead panel, a side strip in the character's accent colour, a dark floor) and tints
 * it gold. The studio stays put while the ring turns, so the highlights slide round the metal.
 *
 * It floats low and centred, the same spot as Cartomancer's symbol. Everything about
 * running the loop and cleaning up is in ../shared/gl.ts. ring.webp is a still of this same ring,
 * shown by theme.css for reduced motion or when WebGL isn't available.
 *
 * Compiled to fx.js via `npm run build:fx` — the .js is committed; see tsconfig.fx.json.
 */
import { createStage, surface, rotate } from '../shared/gl.js';
import type { Pose, Spark, Vec3 } from '../shared/gl.js';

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

export default createStage({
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
