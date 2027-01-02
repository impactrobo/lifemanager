/**
 * A small WebGL stage for themes that hang one real 3D object behind the app.
 *
 * Used by aesthetics/hedge/fx.ts (the ring) and aesthetics/runic/fx.ts (the sword). Each of those
 * supplies a mesh, a fragment shader and a per-frame pose; everything that is easy to get wrong
 * lives here once: the 30fps cap, stopping while hidden, reduced motion, resize, losing the GL
 * context (iOS takes it away from backgrounded apps) and releasing all of it on destroy().
 *
 * Units are CSS pixels throughout, with y UP inside a mesh and the object's own origin as the
 * centre of rotation and perspective.
 *
 * While an object is being drawn <html> carries data-fx3d, which each theme.css uses to hide its
 * still fallback picture. Under prefers-reduced-motion, or with no WebGL, nothing is drawn, the
 * attribute never appears, and the still stays.
 *
 * Compiled to stage.js by `npm run build:fx`; the .js is committed, as with every fx.js.
 */

const FPS = 30;
const MAX_DPR = 2;
const COLOR_REFRESH_MS = 500;
/** position 3, normal 3, uv 2, material 1 */
const STRIDE = 9;

export type Vec3 = [number, number, number];
export interface Spark { x: number; y: number; size: number; alpha: number; color: Vec3; }
export interface Pose {
  /** Rotations in radians, applied y (spin), then x, then z. */
  spin: number; pitch: number; lean: number;
  /** Where the object's origin lands, CSS px from the canvas's top left. */
  x: number; y: number;
  scale: number;
  sparks: Spark[];
  /** uTint in the shader, for a mesh drawn several times in different colours. */
  tint?: Vec3;
  /** Flat list for `uniform vec4 uData[n]`, if the shader declares one. */
  data?: number[];
}
export interface StageOptions {
  key: string;
  canvasId: string;
  /** Inline CSS for the canvas: its box, and any glow painted behind the object. */
  css: string;
  mesh: number[];
  /** Body of a fragment shader: `vec3 shade(vec3 n, vec3 v)` plus helpers. It may lower `gAlpha`. */
  shade: string;
  /** Distance of the eye from the object, px. Smaller is a stronger perspective. */
  eye: number;
  texture?: () => HTMLCanvasElement;
  /** A picture to fetch for uTex instead. Sides must be powers of two; it mirrors sideways past its
      edges. Nothing is drawn until it arrives. */
  textureUrl?: string | (() => string);
  /** With a function for textureUrl, which is asked again as colours change: '' means no picture, and this says whether one is up. */
  onPicture?(has: boolean): void;
  /** Repeat the texture both ways. Sides must be powers of two. */
  tile?: boolean;
  /** Replaces the vertex shader's `vec3 warp(vec3 p)`, which may bend the mesh. Has uTime, uTint, aMat. */
  warp?: string;
  /** One pose, or several to draw the mesh more than once. An empty list draws nothing. */
  pose(seconds: number, width: number, height: number): Pose | Pose[];
  /** Set when theme.css has no still for this object, so it leaves data-fx3d alone. */
  noStill?: boolean;
  /** Lower than the usual 2 for a shader that fills the screen. */
  maxDpr?: number;
}

/** Sweep fn(u, v), both 0..1, into triangles with smooth normals. */
export function surface(out: number[], material: number, nu: number, nv: number,
  fn: (u: number, v: number) => Vec3, uv?: (u: number, v: number) => [number, number]): void {
  const E = 1e-3;
  const vert = (u: number, v: number): void => {
    const p = fn(u, v);
    const a = fn(u + E, v), b = fn(u - E, v), c = fn(u, v + E), d = fn(u, v - E);
    const s: Vec3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], t: Vec3 = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    const n: Vec3 = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const w = uv ? uv(u, v) : [u, v];
    out.push(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, w[0], w[1], material);
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv;
    vert(u0, v0); vert(u1, v0); vert(u1, v1);
    vert(u0, v0); vert(u1, v1); vert(u0, v1);
  }
}

/** One flat-shaded quad, for hard-edged metal. Corners in order round the outline. */
export function facet(out: number[], material: number, q: Vec3[], uv: [number, number][]): void {
  const [a, b, c] = q;
  const s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  for (const i of [0, 1, 2, 0, 2, 3]) out.push(q[i][0], q[i][1], q[i][2], n[0] / l, n[1] / l, n[2] / l, uv[i][0], uv[i][1], material);
}

/** Turn a mesh-space vector the way the vertex shader does. */
export function rotate(p: Vec3, pose: Pose): Vec3 {
  const m = matrix(pose);
  return [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]];
}

/** Column-major 3x3: lean * pitch * spin. */
function matrix(p: Pose): number[] {
  const cy = Math.cos(p.spin), sy = Math.sin(p.spin), cx = Math.cos(p.pitch), sx = Math.sin(p.pitch), cz = Math.cos(p.lean), sz = Math.sin(p.lean);
  const col = (x: number, y: number, z: number): number[] => {
    const X = cy * x + sy * z, Z = -sy * x + cy * z;
    const Y2 = cx * y - sx * Z, Z2 = sx * y + cx * Z;
    return [cz * X - sz * Y2, sz * X + cz * Y2, Z2];
  };
  return [...col(1, 0, 0), ...col(0, 1, 0), ...col(0, 0, 1)];
}

const VERT = `
precision highp float;
attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUv; attribute float aMat;
uniform mat3 uRot; uniform vec2 uAt; uniform vec2 uView; uniform float uScale; uniform float uEye; uniform float uTime; uniform vec3 uTint;
varying vec3 vNor; varying vec3 vPos; varying vec2 vUv; varying float vMat; varying vec3 vObj;
//WARP
void main() {
  vec3 p = uRot * (warp(aPos) * uScale);
  vNor = uRot * aNor; vPos = p; vUv = aUv; vMat = aMat; vObj = aPos;
  float w = 1.0 - p.z / uEye;
  vec2 at = vec2(uAt.x - uView.x * 0.5, uView.y * 0.5 - uAt.y);
  gl_Position = vec4((at * w + p.xy) * 2.0 / uView, -0.9 * p.z / uEye, w);
}`;
const FRAG_HEAD = `
precision highp float;
uniform mat3 uRot; uniform vec3 uTint; float gAlpha = 1.0;
uniform float uTime; uniform float uEye; uniform vec3 uAccent; uniform vec3 uGood; uniform sampler2D uTex;
varying vec3 vNor; varying vec3 vPos; varying vec2 vUv; varying float vMat; varying vec3 vObj;
`;
const FRAG_TAIL = `
void main() {
  vec3 v = normalize(vec3(0.0, 0.0, uEye) - vPos);
  vec3 n = normalize(vNor);
  if (dot(n, v) < 0.0) n = -n;
  vec3 c = clamp(shade(n, v), 0.0, 1.0);
  gl_FragColor = vec4(c, gAlpha);
}`;
const SPARK_VERT = `
attribute vec4 aSpark; attribute vec3 aCol; uniform vec2 uView; uniform float uDpr;
varying float vA; varying vec3 vC;
void main() { vA = aSpark.w; vC = aCol; gl_PointSize = aSpark.z * uDpr;
  gl_Position = vec4(aSpark.x / uView.x * 2.0 - 1.0, 1.0 - aSpark.y / uView.y * 2.0, -1.0, 1.0); }`;
/** A four-point star with a soft core. Alpha 0 on premultiplied output means it only adds light. */
const SPARK_FRAG = `
precision mediump float; varying float vA; varying vec3 vC;
void main() {
  vec2 p = abs(gl_PointCoord * 2.0 - 1.0); float r = length(p);
  float star = max(0.0, 1.0 - r) * (0.016 / (p.x * p.y + 0.016)) * (1.0 - r);
  float core = exp(-r * r * 40.0);
  vec3 c = (vec3(1.0) * (star + core) + vC * exp(-r * r * 9.0) * 0.3) * vA * smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)) * 0.6);
}`;

function parseHex(raw: string, fallback: Vec3): Vec3 {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(raw.trim());
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : fallback;
}

export function createStage(opts: StageOptions): AestheticFX {
  let root: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | null = null;
  let main: WebGLProgram | null = null;
  let spark: WebGLProgram | null = null;
  let meshBuf: WebGLBuffer | null = null;
  let sparkBuf: WebGLBuffer | null = null;
  let reduceMotion: MediaQueryList | null = null;
  let rafId = 0;
  let retry = 0;
  let refusals = 0;
  let last = 0;
  let clock = 0;
  let colorAge = Infinity;
  let accent: Vec3 = [1, 1, 1];
  let good: Vec3 = [1, 1, 1];
  let width = 0, height = 0, dpr = 1;
  let resized = true;
  let blank = false;
  let ready = false;
  let pictureUrl: string | null = null;
  let pictured = false;
  let tex: WebGLTexture | null = null;

  function program(g: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
    const p = g.createProgram();
    if (!p) return null;
    for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]] as [number, string][]) {
      const s = g.createShader(type);
      if (!s) return null;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) { console.warn(opts.key + ' fx shader:', g.getShaderInfoLog(s)); return null; }
      g.attachShader(p, s);
    }
    g.linkProgram(p);
    return g.getProgramParameter(p, g.LINK_STATUS) ? p : null;
  }

  function build(): void {
    if (canvas || !root) return;
    const el = document.createElement('canvas');
    el.id = opts.canvasId;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;z-index:0;pointer-events:none;' + opts.css;
    root.appendChild(el);
    canvas = el;
    resized = true;
    if (reduceMotion && reduceMotion.matches) { el.style.display = 'none'; return; }
    // preserveDrawingBuffer so the picture can be read back between frames (the FX test does).
    const g = el.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    main = g && program(g, VERT.replace('//WARP', opts.warp || 'vec3 warp(vec3 p) { return p; }'), FRAG_HEAD + opts.shade + FRAG_TAIL);
    spark = g && program(g, SPARK_VERT, SPARK_FRAG);
    if (!g || !main || !spark) {
      // A phone can refuse a context, or hand over one that is already lost, in the moment after
      // another theme's was released. So ask again a few times before settling for the still.
      el.style.display = 'none';
      main = null;
      if (++refusals <= 4) retry = window.setTimeout(rebuild, 700 * refusals);
      return;
    }
    refusals = 0;
    gl = g;
    meshBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, meshBuf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(opts.mesh), g.STATIC_DRAW);
    sparkBuf = g.createBuffer();
    ready = !opts.textureUrl;
    pictured = ready;
    pictureUrl = null;
    if (opts.texture) fill(g, opts.texture());
    loadPicture();
    el.addEventListener('webglcontextlost', onLost);
  }

  function fill(g: WebGLRenderingContext, picture: TexImageSource): void {
    if (tex) g.deleteTexture(tex);
    tex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, picture);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, opts.tile ? g.REPEAT : opts.textureUrl ? g.MIRRORED_REPEAT : g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, opts.tile ? g.REPEAT : g.CLAMP_TO_EDGE);
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
  }
  /** Fetch the picture if there is one and it isn't the one already asked for. */
  function loadPicture(): void {
    const g = gl, url = typeof opts.textureUrl === 'function' ? opts.textureUrl() : opts.textureUrl;
    if (!g || url === undefined || url === pictureUrl) return;
    pictureUrl = url;
    const show = (has: boolean): void => {
      pictured = has;
      ready = true;
      if (!has && !opts.noStill) delete document.documentElement.dataset.fx3d;
      if (opts.onPicture) opts.onPicture(has);
      start();
    };
    if (!url) { show(false); return; }
    const img = new Image();
    img.onload = () => { if (gl === g && pictureUrl === url && !g.isContextLost()) { fill(g, img); show(true); } }; // unless torn down or overtaken since
    img.src = url;
  }

  function teardown(): void {
    stop();
    if (!opts.noStill) delete document.documentElement.dataset.fx3d;
    if (canvas) { canvas.removeEventListener('webglcontextlost', onLost); canvas.remove(); }
    // Browsers allow only a handful of live contexts, so hand this one back now, not at GC.
    if (gl && !gl.isContextLost()) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    canvas = null; gl = null; tex = null; main = spark = null; meshBuf = sparkBuf = null;
  }

  /** The still fallback shows straight away; the object comes back with a fresh context. */
  function onLost(): void {
    teardown();
    retry = window.setTimeout(rebuild, 1000);
  }
  function rebuild(): void {
    retry = 0;
    teardown();
    build();
    start();
  }

  function attribute(g: WebGLRenderingContext, p: WebGLProgram, name: string, size: number, stride: number, offset: number): void {
    const loc = g.getAttribLocation(p, name);
    if (loc < 0) return;
    g.enableVertexAttribArray(loc);
    g.vertexAttribPointer(loc, size, g.FLOAT, false, stride * 4, offset * 4);
  }

  function draw(): void {
    if (!gl || !main || !spark || !canvas) return;
    const g = gl;
    if (resized) {
      resized = false;
      blank = false;
      width = canvas.clientWidth; height = canvas.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || MAX_DPR);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      g.viewport(0, 0, canvas.width, canvas.height);
    }
    const posed = opts.pose(clock, width, height);
    const poses = Array.isArray(posed) ? posed : [posed];
    if (!poses.length && blank) return; // already clear, nothing to do until the next one
    blank = !poses.length;
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.enable(g.DEPTH_TEST);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.useProgram(main);
    g.bindBuffer(g.ARRAY_BUFFER, meshBuf);
    attribute(g, main, 'aPos', 3, STRIDE, 0);
    attribute(g, main, 'aNor', 3, STRIDE, 3);
    attribute(g, main, 'aUv', 2, STRIDE, 6);
    attribute(g, main, 'aMat', 1, STRIDE, 8);
    const at = (p: WebGLProgram, n: string): WebGLUniformLocation | null => g.getUniformLocation(p, n);
    g.uniform2f(at(main, 'uView'), width, height);
    g.uniform1f(at(main, 'uEye'), opts.eye);
    g.uniform1f(at(main, 'uTime'), clock);
    g.uniform3fv(at(main, 'uAccent'), accent);
    g.uniform3fv(at(main, 'uGood'), good);
    const uRot = at(main, 'uRot'), uAt = at(main, 'uAt'), uScale = at(main, 'uScale'), uTint = at(main, 'uTint');
    const sparks: Spark[] = [];
    for (const pose of poses) {
      g.uniformMatrix3fv(uRot, false, matrix(pose));
      g.uniform2f(uAt, pose.x, pose.y);
      g.uniform1f(uScale, pose.scale);
      g.uniform3fv(uTint, pose.tint || [1, 1, 1]);
      if (pose.data) g.uniform4fv(at(main, 'uData'), pose.data);
      g.drawArrays(g.TRIANGLES, 0, opts.mesh.length / STRIDE);
      sparks.push(...pose.sparks);
    }

    if (!sparks.length) return;
    g.disable(g.DEPTH_TEST);
    g.useProgram(spark);
    g.bindBuffer(g.ARRAY_BUFFER, sparkBuf);
    const data: number[] = [];
    for (const s of sparks) data.push(s.x, s.y, s.size, s.alpha, s.color[0], s.color[1], s.color[2]);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.DYNAMIC_DRAW);
    attribute(g, spark, 'aSpark', 4, 7, 0);
    attribute(g, spark, 'aCol', 3, 7, 4);
    g.uniform2f(at(spark, 'uView'), width, height);
    g.uniform1f(at(spark, 'uDpr'), dpr);
    g.drawArrays(g.POINTS, 0, sparks.length);
  }

  function step(now: number): void {
    rafId = requestAnimationFrame(step);
    const dt = now - last;
    if (dt < 1000 / FPS - 2) return;
    last = now;
    const spent = Math.min(dt, 100); // a backgrounded tab can hand us a huge gap
    clock += spent / 1000;
    colorAge += spent;
    if (colorAge >= COLOR_REFRESH_MS) { // changing accent doesn't reload the module
      colorAge = 0;
      const cs = getComputedStyle(document.documentElement);
      accent = parseHex(cs.getPropertyValue('--accent'), accent);
      good = parseHex(cs.getPropertyValue('--good'), good);
      loadPicture();
    }
    draw();
    if (!opts.noStill && pictured) document.documentElement.dataset.fx3d = opts.key;
  }
  function start(): void {
    if (rafId !== 0 || !gl || !ready || document.hidden) return;
    last = performance.now() - 1000;
    rafId = requestAnimationFrame(step);
  }
  function stop(): void {
    if (rafId !== 0) cancelAnimationFrame(rafId);
    rafId = 0;
  }
  function onVisibility(): void {
    if (document.hidden) stop();
    else start();
  }
  function onResize(): void { resized = true; }

  return {
    key: opts.key,
    init(mount: HTMLElement): void {
      if (root) return; // idempotent
      root = mount;
      reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      colorAge = Infinity;
      refusals = 0;
      clock = 0;
      build();
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('resize', onResize);
      start();
    },
    destroy(): void {
      if (retry) clearTimeout(retry);
      retry = 0;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      teardown();
      root = null;
      reduceMotion = null;
    },
  };
}
