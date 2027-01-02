"""Renders the altar behind Cartomancer: one scene, lit four separate ways, packed into one picture.

  python3.13 -m venv v && v/bin/pip install bpy==5.2.6 pillow
  v/bin/python aesthetics/cartomancer/altar.gen.py rapidity            # writes altar-rapidity.webp
  v/bin/python aesthetics/cartomancer/altar.gen.py rapidity --draft    # small and quick, one flat preview
  --draft --zoom for the chalice close up.
  ... --blend --out=/some/folder                                       # just the scene, to open in Blender

The quarters of altar-<key>.webp are the same view lit ONLY by: the left candle, the right candle, the
carving's own glow, and the moon through a window. fx.ts adds them up with a flickering amount of each, so
light and shadows move like candlelight while nothing 3D is drawn on the phone. Each is stored as
sqrt(1 - exp(-light)), undone in the shader. Flames aren't in the picture; fx.ts draws them, at the
positions this prints.
"""
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
KEY = sys.argv[1]
DRAFT = '--draft' in sys.argv
OUT = next((a[6:] for a in sys.argv if a.startswith('--out=')), HERE)
# colours are linear RGB; paint fills the carving, glow is what it gives off when it wakes
LOOKS = {
    'rapidity': dict(sigil='flame', wax=(0.062, 0.0016, 0.0030), cloth=(0.085, 0.008, 0.010), trim=(0.60, 0.30, 0.07), gem=(0.80, 0.008, 0.022), paint=(0.105, 0.0010, 0.0030), glow=(1.0, 0.075, 0.030)),
}
L = LOOKS[KEY]
rnd = random.Random(7)
nprnd = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------------------------------------------------------------- materials
def mat(name, build):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    bsdf = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    build(t, bsdf)
    return m


def node(t, kind, **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items():
        if k.startswith('in_'):
            n.inputs[k[3:].replace('_', ' ')].default_value = v
        else:
            setattr(n, k, v)
    return n


def ramp(t, src, stops):
    r = t.nodes.new('ShaderNodeValToRGB')
    while len(r.color_ramp.elements) < len(stops):
        r.color_ramp.elements.new(0.5)
    for e, (p, c) in zip(r.color_ramp.elements, stops):
        e.position, e.color = p, (*c, 1) if len(c) == 3 else c
    t.links.new(src, r.inputs[0])
    return r.outputs[0]


def mapped(t, scale, per_object=True):
    co = t.nodes.new('ShaderNodeTexCoord')
    mp = t.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    t.links.new(co.outputs['Object'], mp.inputs[0])
    if per_object:
        info = t.nodes.new('ShaderNodeObjectInfo')
        mul = t.nodes.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; mul.inputs['Scale'].default_value = 37.0
        t.links.new(info.outputs['Random'], mul.inputs[0])
        t.links.new(mul.outputs[0], mp.inputs['Location'])
    return mp.outputs[0]


def bump(t, bsdf, heights):
    last = None
    for src, strength, dist in heights:
        b = node(t, 'ShaderNodeBump', in_Strength=strength, in_Distance=dist)
        t.links.new(src, b.inputs['Height'])
        if last: t.links.new(last, b.inputs['Normal'])
        last = b.outputs[0]
    t.links.new(last, bsdf.inputs['Normal'])


def wood(dark, mid, light, scale=1.0, rough=(0.42, 0.75)):
    def build(t, b):
        grain = node(t, 'ShaderNodeTexNoise', in_Scale=2.2 * scale, in_Detail=12.0, in_Roughness=0.66, in_Distortion=0.9)
        t.links.new(mapped(t, (0.34, 5.2, 5.2)), grain.inputs['Vector'])
        fine = node(t, 'ShaderNodeTexNoise', in_Scale=9.0 * scale, in_Detail=8.0, in_Roughness=0.7)
        t.links.new(mapped(t, (0.22, 9.0, 9.0)), fine.inputs['Vector'])
        stain = node(t, 'ShaderNodeTexNoise', in_Scale=0.8, in_Detail=4.0)
        t.links.new(mapped(t, (0.6, 1.0, 1.0)), stain.inputs['Vector'])
        base = ramp(t, grain.outputs[0], [(0.30, dark), (0.50, mid), (0.72, light)])
        pores = ramp(t, fine.outputs[0], [(0.36, (0.25, 0.25, 0.25)), (0.50, (1, 1, 1))])
        worn = ramp(t, stain.outputs[0], [(0.30, (0.45, 0.42, 0.40)), (0.70, (1.15, 1.1, 1.05))])
        m1 = node(t, 'ShaderNodeMixRGB', blend_type='MULTIPLY', in_Fac=0.8)
        m2 = node(t, 'ShaderNodeMixRGB', blend_type='MULTIPLY', in_Fac=0.9)
        t.links.new(base, m1.inputs[1]); t.links.new(pores, m1.inputs[2])
        t.links.new(m1.outputs[0], m2.inputs[1]); t.links.new(worn, m2.inputs[2])
        t.links.new(m2.outputs[0], b.inputs['Base Color'])
        t.links.new(ramp(t, grain.outputs[0], [(0.3, (rough[1],) * 3), (0.7, (rough[0],) * 3)]), b.inputs['Roughness'])
        bump(t, b, [(grain.outputs[0], 0.55, 0.05), (pores, 0.5, 0.012)])
    return build


def metal(color, rough=0.22, age=0.55):
    def build(t, b):
        n = node(t, 'ShaderNodeTexNoise', in_Scale=3.2, in_Detail=9.0, in_Roughness=0.68)
        t.links.new(mapped(t, (1, 1, 1)), n.inputs['Vector'])
        dull = tuple(c * (1 - age) * 0.55 for c in color)
        t.links.new(ramp(t, n.outputs[0], [(0.36, dull), (0.56, color)]), b.inputs['Base Color'])
        t.links.new(ramp(t, n.outputs[0], [(0.36, (rough + 0.30,) * 3), (0.60, (rough,) * 3)]), b.inputs['Roughness'])
        b.inputs['Metallic'].default_value = 1.0
        bump(t, b, [(n.outputs[0], 0.12, 0.02)])
    return build


def wax(color):
    def build(t, b):
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = 0.34
        b.inputs['Subsurface Weight'].default_value = 0.75
        b.inputs['Subsurface Radius'].default_value = (1.0, 0.16, 0.10)
        b.inputs['Subsurface Scale'].default_value = 0.20
        n = node(t, 'ShaderNodeTexNoise', in_Scale=5.0, in_Detail=5.0)
        t.links.new(mapped(t, (1, 1, 1)), n.inputs['Vector'])
        bump(t, b, [(n.outputs[0], 0.16, 0.04)])
    return build


def gem(color):
    """Clear, with a per-facet 'tint' standing in for the light a cut stone throws about inside itself."""
    def build(t, b):
        at = node(t, 'ShaderNodeAttribute', attribute_name='tint')
        mul = node(t, 'ShaderNodeVectorMath', operation='SCALE'); mul.inputs[0].default_value = color
        t.links.new(at.outputs['Fac'], mul.inputs['Scale'])
        pale = node(t, 'ShaderNodeMixRGB'); pale.inputs[2].default_value = (1.0, 0.50, 0.36, 1)      # the hottest facets wash out
        t.links.new(ramp(t, at.outputs['Fac'], [(0.80, (0, 0, 0)), (1.0, (0.55, 0.55, 0.55))]), pale.inputs[0])
        t.links.new(mul.outputs[0], pale.inputs[1])
        t.links.new(pale.outputs[0], b.inputs['Base Color']); t.links.new(pale.outputs[0], b.inputs['Emission Color'])
        b.inputs['Roughness'].default_value = 0.03
        b.inputs['IOR'].default_value = 1.76
        b.inputs['Transmission Weight'].default_value = 0.45
        b.inputs['Coat Weight'].default_value = 1.0
        b.inputs['Coat Roughness'].default_value = 0.01
    return build


def cloth(color):
    def build(t, b):
        co = mapped(t, (1, 1, 1), False)
        a = node(t, 'ShaderNodeTexWave', bands_direction='X', in_Scale=16.0, in_Distortion=0.6, in_Detail=2.0)
        c = node(t, 'ShaderNodeTexWave', bands_direction='Y', in_Scale=16.0, in_Distortion=0.6, in_Detail=2.0)
        n = node(t, 'ShaderNodeTexNoise', in_Scale=5.0, in_Detail=8.0)
        for x in (a, c, n): t.links.new(co, x.inputs['Vector'])
        add = node(t, 'ShaderNodeMath', operation='ADD')
        t.links.new(a.outputs[1], add.inputs[0]); t.links.new(c.outputs[1], add.inputs[1])
        t.links.new(ramp(t, n.outputs[0], [(0.3, tuple(v * 0.55 for v in color)), (0.7, tuple(v * 1.35 for v in color))]), b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.85
        b.inputs['Sheen Weight'].default_value = 0.35
        b.inputs['Sheen Tint'].default_value = (*[min(1, v * 5) for v in color], 1)
        bump(t, b, [(add.outputs[0], 0.35, 0.012)])
    return build


def plain(color, rough=0.6, metallic=0.0):
    def build(t, b):
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metallic
    return build


GOLD = mat('gold', metal((0.86, 0.50, 0.15)))
BRASS = mat('brass', metal((0.52, 0.30, 0.10), 0.30, 0.7))
GEM = mat('gem', gem(L['gem']))
WAX = mat('wax', wax(L['wax']))
TABLE = mat('table', wood((0.020, 0.009, 0.004), (0.075, 0.034, 0.014), (0.17, 0.085, 0.036)))
CLOTH = mat('cloth', cloth(L['cloth']))
TRIM = mat('trim', metal(L['trim'], 0.38, 0.5))


# ---------------------------------------------------------------- geometry
def obj(name, verts, faces, material, smooth=True, at=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    o.location = at
    scene.collection.objects.link(o)
    return o


def grid(name, nu, nv, fn, material, wrap=False, at=(0, 0, 0)):
    """fn(u, v) -> arrays x, y, z over a (nv+1) x (nu or nu+1) lattice."""
    cu = nu if wrap else nu + 1
    u, v = np.meshgrid(np.arange(cu) / nu, np.arange(nv + 1) / nv)
    P = np.stack([np.broadcast_to(c, u.shape) for c in fn(u, v)], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(nu), np.arange(nv))
    i, j = i.ravel(), j.ravel()
    k = (i + 1) % cu
    F = np.stack([j * cu + i, j * cu + k, (j + 1) * cu + k, (j + 1) * cu + i], -1)
    return obj(name, P, F.tolist(), material, at=at)


def lathe(name, profile, material, at=(0, 0, 0), seg=160):
    """profile: (radius, z) points, smoothed by Catmull-Rom; repeat a point to keep its corner."""
    p = np.array(profile, float)
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        if np.allclose(b, c): continue
        for t in np.linspace(0, 1, 10, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-1]); q = np.array(out)
    n = len(q) - 1
    return grid(name, seg, n, lambda u, v: (q[np.rint(v * n).astype(int), 0] * np.cos(u * 2 * np.pi), q[np.rint(v * n).astype(int), 0] * np.sin(u * 2 * np.pi), q[np.rint(v * n).astype(int), 1]), material, True, at)


def tube(name, pts, r, material, closed=False, seg=10):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = seg // 2; cu.use_fill_caps = True
    s = cu.splines.new('POLY'); s.points.add(len(pts) - 1)
    for q, p in zip(s.points, pts): q.co = (*map(float, p), 1)
    s.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu); cu.materials.append(material)
    scene.collection.objects.link(o)
    return o


def noise1(theta, seed, n=6):
    r = np.random.default_rng(seed)
    return sum(r.normal() / k * np.cos(k * theta + r.uniform(0, 6.28)) for k in range(1, n + 1))


# The table: planks across, each a little out of true.
y = -8.0
while y < 11.5:
    w = rnd.uniform(1.15, 1.75)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    me = bpy.data.meshes.new('plank'); bm.to_mesh(me); bm.free()
    me.materials.append(TABLE)
    o = bpy.data.objects.new('plank', me)
    o.scale = (16, w - 0.035, 0.4)
    me.transform(__import__('mathutils').Matrix.Diagonal((16, w - 0.035, 0.4, 1))); o.scale = (1, 1, 1)
    o.location = (rnd.uniform(-2, 2), y + w / 2, -0.2 + rnd.uniform(-0.02, 0.012))
    o.rotation_euler = (rnd.uniform(-0.008, 0.008), 0, rnd.uniform(-0.002, 0.002))
    b = o.modifiers.new('b', 'BEVEL'); b.width = 0.035; b.segments = 3
    scene.collection.objects.link(o)
    y += w

# The runner, hanging loosely over the boards, with a gold line and a fringe at each end.
# Nothing in this scene should only just touch: things overlap clearly or keep clear of each other.
CW, Y0, Y1 = 1.42, -4.75, 5.5
def drape(x, yy):
    return 0.044 + 0.016 * np.sin(x * 2.1 + yy * 0.8) * np.sin(yy * 1.3 - x) + 0.012 * np.sin(yy * 3.7 + x * 1.9) + 0.02 * np.exp(-((yy + 3.3 + 0.35 * x) / 0.10) ** 2) + 0.022 * np.exp(-((yy - 3.4 - 0.5 * x) / 0.13) ** 2)
def edge(yy): return CW + 0.03 * np.sin(yy * 1.7) + 0.012 * np.sin(yy * 5.1)
def run(u, v):
    yy = Y0 + (Y1 - Y0) * v
    x = (u * 2 - 1) * edge(yy)
    return x, yy, drape(x, yy) - 0.02 * np.abs(u * 2 - 1) ** 12
grid('runner', 260, 620, run, CLOTH)
for s in (-1, 1):
    for inset, r in ((0.14, 0.016), (0.20, 0.008)):
        ys = np.linspace(Y0 + inset, Y1 - inset, 500); xs = s * (edge(ys) - inset)
        tube('trim', np.stack([xs, ys, drape(xs, ys) + 0.004], -1), r, TRIM)
for inset, r in ((0.14, 0.016), (0.20, 0.008)):
    xs = np.linspace(-CW + inset, CW - inset, 160)
    for yy in (Y0 + inset, Y1 - inset): tube('trim', np.stack([xs, np.full_like(xs, yy), drape(xs, yy) + 0.004], -1), r, TRIM)
for k in range(86):
    x = -CW + 0.03 + k * (2 * CW - 0.06) / 85; n = rnd.uniform(-0.05, 0.05)
    t = np.linspace(0, 1, 8)
    tube('fringe', np.stack([x + n * t * t, Y0 + 0.02 - t * rnd.uniform(0.24, 0.34), 0.028 * (1 - t) + 0.014 + 0 * t], -1), 0.011, TRIM, seg=6)

# The disc: a heavy slab with the symbol really cut into it.
R, DZ, DC = 1.72, 0.28, (0.0, -1.35)
import re
src = open(os.path.join(HERE, f"sigil-{L['sigil']}.svg")).read()
path = re.search(r'<path d="([^"]+)"', src).group(1)
def flatten(d):
    """Just the commands art.gen.js writes: M L H V C Q A Z, absolute."""
    tok = re.findall(r'[A-Za-z]|-?\d*\.?\d+', d); i = 0; cur = (0, 0); start = cur; lines = []; line = []
    def num():
        nonlocal i; v = float(tok[i]); i += 1; return v
    cmd = None
    while i < len(tok):
        if tok[i].isalpha(): cmd = tok[i]; i += 1
        if cmd == 'M': cur = (num(), num()); start = cur; line = [cur]; lines.append(line); cmd = 'L'; continue
        if cmd in 'Zz': line.append(start); cur = start; line = [cur]; lines.append(line); continue
        if cmd == 'L': cur = (num(), num()); line.append(cur)
        elif cmd == 'H': cur = (num(), cur[1]); line.append(cur)
        elif cmd == 'V': cur = (cur[0], num()); line.append(cur)
        elif cmd in 'CQ':
            k = [(num(), num()) for _ in range(3 if cmd == 'C' else 2)]; p = [cur] + k
            for t in np.linspace(0, 1, 25)[1:]:
                q = [np.array(a) for a in p]
                while len(q) > 1: q = [q[a] * (1 - t) + q[a + 1] * t for a in range(len(q) - 1)]
                line.append(tuple(q[0]))
            cur = k[-1]
        elif cmd in 'Aa':
            rx, ry, _, big, sweep = num(), num(), num(), num(), num(); e = (num(), num())
            if cmd == 'a': e = (cur[0] + e[0], cur[1] + e[1])
            a, b = np.array(cur), np.array(e); m = (a + b) / 2; h = np.linalg.norm(b - a) / 2; r = max(rx, h)
            off = math.sqrt(max(0, r * r - h * h)); dr = (b - a) / (2 * h); nrm = np.array((-dr[1], dr[0]))
            c = m + nrm * off * (1 if big != sweep else -1)
            t0 = math.atan2(*(a - c)[::-1]); t1 = math.atan2(*(b - c)[::-1])
            if sweep and t1 < t0: t1 += 2 * math.pi
            if not sweep and t1 > t0: t1 -= 2 * math.pi
            for t in np.linspace(t0, t1, 30)[1:]: line.append((c[0] + r * math.cos(t), c[1] + r * math.sin(t)))
            cur = e
    return [l for l in lines if len(l) > 1]
S = 2048
def to_px(p, span=1.0): return ((p[0] - 100) / 100 * span * 0.5 * S * 0.62 + S / 2, (p[1] - 100) / 100 * span * 0.5 * S * 0.62 + S / 2)
im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im)
for l in flatten(path):
    q = [to_px(p) for p in l]; d.line(q, fill=255, width=34, joint='curve')
    for p in q: d.ellipse([p[0] - 17, p[1] - 17, p[0] + 17, p[1] + 17], fill=255)
for k in range(12):                                                     # the dial's diamonds are painted too, and wake with the symbol
    a = 2 * math.pi * k / 12; d.polygon([((q * math.cos(a) - o * math.sin(a)) * S / 2 + S / 2, (q * math.sin(a) + o * math.cos(a)) * S / 2 + S / 2) for q, o in ((0.869, 0), (0.83, 0.029), (0.791, 0), (0.83, -0.029))], fill=255)
sig = np.asarray(im.filter(ImageFilter.GaussianBlur(2.2)), float) / 255
# Two rings and a round of notches, uncoloured.
im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im)
for rr, w in ((0.885, 9), (0.775, 9)):
    a = rr * S / 2; d.ellipse([S / 2 - a, S / 2 - a, S / 2 + a, S / 2 + a], outline=255, width=w)
for k in range(72):                                                     # a dial: ticks and dots, leaving room for the diamonds
    a = 2 * math.pi * k / 72; c_, s_ = math.cos(a), math.sin(a)
    at_ = lambda rr, off=0.0: ((rr * c_ - off * s_) * S / 2 + S / 2, (rr * s_ + off * c_) * S / 2 + S / 2)
    if k % 6 == 0: continue
    if k % 6 == 3: q = at_(0.83); d.ellipse([q[0] - 11, q[1] - 11, q[0] + 11, q[1] + 11], fill=255)
    else: d.line([at_(0.855), at_(0.805)], fill=255, width=8)
cut = np.asarray(im.filter(ImageFilter.GaussianBlur(1.5)), float) / 255
def sample(a, x, yy):
    fx, fy = np.clip((x / R * 0.5 + 0.5) * (S - 1), 0, S - 2), np.clip((0.5 - yy / R * 0.5) * (S - 1), 0, S - 2)
    i, j = fx.astype(int), fy.astype(int); u, v = fx - i, fy - j
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
N = 600 if DRAFT else 1500
def face(u, v):
    a, b = u * 2 - 1, v * 2 - 1                                         # a square grid bent round into a disc
    x, yy = a * np.sqrt(1 - b * b / 2) * R, b * np.sqrt(1 - a * a / 2) * R
    r = np.hypot(x, yy) / R
    z = DZ - 0.085 * np.clip(sample(sig, x, yy) * 1.3, 0, 1) - 0.030 * sample(cut, x, yy)
    z = z - 0.07 * np.clip((r - 0.955) / 0.045, 0, 1) ** 2 + 0.012 * np.clip((r - 0.90) / 0.02, 0, 1)
    return x, yy, z
OAK = (0.055, 0.022, 0.008), (0.17, 0.075, 0.026), (0.32, 0.155, 0.058)
sig_img = bpy.data.images.new('sig', S, S, float_buffer=True, is_data=True)
rgba = np.ones((S, S, 4), np.float32); rgba[..., 0] = np.flipud(sig); rgba[..., 1] = np.flipud(cut); rgba[..., 2] = 0
sig_img.pixels.foreach_set(rgba.ravel()); sig_img.pack()
def carved(t, b):
    wood(*OAK, rough=(0.36, 0.62))(t, b)
    co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.5 / R, 0.5 / R, 0); mp.inputs['Location'].default_value = (0.5, 0.5, 0)
    tx = t.nodes.new('ShaderNodeTexImage'); tx.image = sig_img; tx.extension = 'CLIP'
    t.links.new(co.outputs['Object'], mp.inputs[0]); t.links.new(mp.outputs[0], tx.inputs[0])
    sep = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(tx.outputs[0], sep.inputs[0])
    mx = t.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'; t.links.new(sep.outputs[0], mx.inputs[0]); t.links.new(sep.outputs[1], mx.inputs[1])
    burn = ramp(t, mx.outputs[0], [(0.05, (1, 1, 1)), (0.55, (0.10, 0.07, 0.06))])
    old = b.inputs['Base Color'].links[0].from_socket
    m = node(t, 'ShaderNodeMixRGB', blend_type='MULTIPLY', in_Fac=1.0)
    t.links.new(old, m.inputs[1]); t.links.new(burn, m.inputs[2])
    pt = node(t, 'ShaderNodeMixRGB'); pt.inputs[2].default_value = (*L['paint'], 1)
    t.links.new(ramp(t, sep.outputs[0], [(0.35, (0, 0, 0)), (0.60, (1, 1, 1))]), pt.inputs[0])
    t.links.new(m.outputs[0], pt.inputs[1]); t.links.new(pt.outputs[0], b.inputs['Base Color'])
    core = ramp(t, sep.outputs[0], [(0.45, (0, 0, 0)), (0.95, (1, 1, 1))])
    pw = node(t, 'ShaderNodeMath', operation='MULTIPLY'); pw.name = 'GLOW'; pw.inputs[1].default_value = 0.0
    t.links.new(core, pw.inputs[0]); t.links.new(pw.outputs[0], b.inputs['Emission Strength'])
    b.inputs['Emission Color'].default_value = (*L['glow'], 1)
CARVED = mat('carved', carved)
def put_disc(o): o.location = (*DC, 0.05); o.rotation_euler = (0, 0, 0.0)
put_disc(grid('disc', N, N, face, CARVED))
side = lathe('rim', [(R * 0.999, DZ - 0.058), (R * 0.999, DZ - 0.058), (R * 1.012, DZ - 0.10), (R * 1.012, 0.05), (R * 0.985, 0.0), (0.1, 0.0)], mat('rimwood', wood(*OAK)), seg=220)
put_disc(side)

# Two candles, burnt down unevenly, in brass dishes.
FLAMES = []
def candle(x, yy, r, h, seed):
    n = np.random.default_rng(seed)
    drips = [(n.uniform(0, 2 * np.pi), n.uniform(0.09, 0.16), n.uniform(0.25, 0.95)) for _ in range(13)]
    def body(u, v):
        th = u * 2 * np.pi
        top = h + 0.018 * noise1(th, seed)
        s = np.clip(v / 0.72, 0, 1); w = np.clip((v - 0.72) / 0.28, 0, 1)              # up the side, then over and into the bowl
        z = top * s
        rr = r * (1 + 0.02 * noise1(th, seed + 1) + 0.05 * np.exp(-z / 0.10))
        for a, wid, ln in drips:
            dth = (th - a + np.pi) % (2 * np.pi) - np.pi; g = np.exp(-(dth / wid) ** 2); tip = top * (1 - ln)
            rr = rr + r * g * (0.10 * (1 / (1 + np.exp(-(z - tip) / 0.02))) + 0.10 * np.exp(-((z - tip - 0.03) / 0.07) ** 2))
        lip = np.sqrt(np.clip(1 - ((s - 1) / 0.05 + 1).clip(0, 1) ** 2, 0, 1)) * 0.0
        rr = np.where(w > 0, rr * (1 - w) ** 0.8, rr - lip)
        z = np.where(w > 0, top + 0.035 * np.sin(np.clip(w / 0.16, 0, 1) * np.pi) - (top - (h - 0.09)) * np.clip((w - 0.08) / 0.34, 0, 1) ** 1.5, z)
        return rr * np.cos(th), rr * np.sin(th), z
    grid('candle', 260, 220, body, WAX, True, (x, yy, 0.10))
    lathe('dish', [(0.05, 0.02), (r * 1.1, 0.02), (r * 1.32, 0.05), (r * 1.48, 0.17), (r * 1.53, 0.20), (r * 1.57, 0.17), (r * 1.42, 0.02), (r * 1.2, -0.02), (r * 1.2, -0.02)], BRASS, (x, yy, 0.06))
    zt = 0.10 + h - 0.09
    tube('wick', [(x, yy, zt - 0.03), (x + 0.004, yy, zt + 0.07), (x + 0.018, yy + 0.008, zt + 0.15), (x + 0.045, yy + 0.014, zt + 0.19)], 0.017, mat('wick', plain((0.008, 0.006, 0.005), 0.9)), seg=8)
    FLAMES.append(Vector((x + 0.03, yy, zt + 0.17)))
candle(-1.50, 1.66, 0.43, 1.75, 3)
candle(1.52, 1.52, 0.43, 1.42, 11)

# The chalice, crusted with gems.
CX, CY = 0.02, 1.95
SPARKLE = []
cup = [(0.56, 0.0), (0.56, 0.0), (0.58, 0.035), (0.53, 0.07), (0.40, 0.10), (0.22, 0.17), (0.115, 0.30), (0.10, 0.42), (0.17, 0.47), (0.215, 0.55), (0.17, 0.63), (0.10, 0.68), (0.11, 0.78), (0.24, 0.87), (0.43, 1.02), (0.545, 1.25), (0.565, 1.50), (0.60, 1.66), (0.612, 1.685), (0.590, 1.69), (0.545, 1.50), (0.52, 1.28), (0.40, 1.07), (0.20, 0.96), (0.0, 0.94)]
CUP = lathe('cup', cup, GOLD, (CX, CY, 0.05), 200)
def radius_at(z):
    o = cup[:19]
    for a, b in zip(o, o[1:]):
        if a[1] <= z <= b[1] and b[1] > a[1]: return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), (b[0] - a[0]) / (b[1] - a[1])
    return 0.5, 0
# Outlines of each cut, going round, in units of its half-height; y is up the cup.
CUTS = {
    'radiant': [(0.78, 0.66), (0.50, 1.0), (-0.50, 1.0), (-0.78, 0.66), (-0.78, -0.66), (-0.50, -1.0), (0.50, -1.0), (0.78, -0.66)],
    'trillion': [(0.0, -1.0), (0.56, -0.33), (0.95, 0.55), (0.0, 0.67), (-0.95, 0.55), (-0.56, -0.33)],
    'marquise': [(0.0, 1.0), (-0.27, 0.58), (-0.40, 0.0), (-0.27, -0.58), (0.0, -1.0), (0.27, -0.58), (0.40, 0.0), (0.27, 0.58)],
}
def set_gem(cut, ang, size, rr, z, slope, lift=0.0, sunk=False):
    """Cut as a brilliant: a flat table, kites down to each corner of the girdle, triangles between."""
    nrm = Vector((math.cos(ang), math.sin(ang), -slope)).normalized()
    p = Vector((CX + rr * math.cos(ang), CY + rr * math.sin(ang), 0.05 + z)) + nrm * lift
    side = Vector((-math.sin(ang), math.cos(ang), 0)); up = nrm.cross(side).normalized()
    o = CUTS[cut]; n = len(o)
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(o, o[1:] + o[:1])) < 0: o = o[::-1]
    flat = min(max(abs(q[0]) for q in o), max(abs(q[1]) for q in o))                     # depth goes by the narrow way across
    mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(o, o[1:] + o[:1])]
    at_ = lambda q, k, h: p + (side * q[0] * k + up * q[1] * k + nrm * h * flat) * size
    V = [at_(q, 0.56, 0.30) for q in o] + [at_(q, 0.86, 0.20) for q in mid] + [at_(q, 1.0, 0.04) for q in o] + [at_(q, 0.9, -0.06) for q in o]   # shallow: the cup's wall is thin, and a deep back shows inside it
    F = [tuple(range(n))]
    for k in range(n):
        e, b = (k + 1) % n, (k - 1) % n
        F += [(k, n + k, e), (k, n + b, 2 * n + k), (k, 2 * n + k, n + k), (n + k, 2 * n + k, 2 * n + e), (2 * n + k, 3 * n + k, 3 * n + e, 2 * n + e)]
    g = obj('gem', V, F, GEM, False)
    tint = g.data.attributes.new('tint', 'FLOAT', 'FACE')
    levels = [0.42]
    for k in range(n): levels += [rnd.choice((0.30, 0.62, 1.0)), *(rnd.choice((0.16, 0.34, 0.75)),) * 2, rnd.choice((0.12, 0.28, 0.55)), 0.1]
    tint.data.foreach_set('value', levels)
    # A table that's one flat patch looks like plastic: split it into the reflections seen down through it.
    c = at_((0, 0), 0, 0.305); V2 = [c] + [at_(q, 0.555, 0.305) for q in o] + [at_(q, 0.25, 0.305) for q in mid]; F2 = []
    for k in range(n): e = (k + 1) % n; F2 += [(0, 1 + n + (k - 1) % n, 1 + n + k), (1 + k, 1 + n + k, 1 + n + (k - 1) % n), (1 + k, 1 + e, 1 + n + k)]
    g2 = obj('table', V2, F2, GEM, False); t2 = g2.data.attributes.new('tint', 'FLOAT', 'FACE')
    t2.data.foreach_set('value', [v for _ in range(n) for v in (rnd.choice((0.35, 0.60)), rnd.choice((0.14, 0.45, 0.85)), rnd.choice((0.20, 0.40)))])
    ring = []
    for a, b in zip(o, o[1:] + o[:1]):
        for t in np.linspace(0, 1, 6, endpoint=False): ring.append(at_((a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t), 1.05, 0.03))
    if nrm.y < 0.1: SPARKLE.append(at_(rnd.choice(o), 0.5, 0.33))
    if sunk:                                                                             # a pocket cut into the gold, so the stone sits in it rather than on it
        m = len(ring); lo = [at_(((a - p).dot(side) / size * 1.07, (a - p).dot(up) / size * 1.07), 1, -0.12) for a in ring]; hi = [q + nrm * 0.12 for q in lo]
        cut = obj('pocket', lo + hi, [tuple(range(m))[::-1], tuple(range(m, 2 * m))] + [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)], GOLD, False)
        cut.hide_render = cut.hide_viewport = True
        b = CUP.modifiers.new('pocket', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = cut; b.solver = 'EXACT'
    tube('bezel', ring, 0.008 if sunk else 0.011, GOLD, True, 8)
    if sunk: return
    foot = []                                                                            # the setting's wall, down to wherever the cup is
    for q in ring:
        q = q.copy()
        for _ in range(45):
            if math.hypot(q.x - CX, q.y - CY) < radius_at(q.z - 0.05)[0] - 0.006: break
            q -= nrm * 0.003
        foot.append(q)
    m = len(ring); obj('collet', ring + foot, [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)], GOLD)
FRONT = -math.pi / 2
for k in range(6): set_gem('radiant', FRONT + k * math.pi / 3, 0.140, *(lambda q: (q[0], 1.35, q[1]))(radius_at(1.35)), lift=0.004)
for k in range(4): set_gem('trillion', FRONT + (k + 0.5) * math.pi / 2, 0.082, 0.209, 0.575, 0.15, lift=-0.017, sunk=True)
for k in range(6): set_gem('marquise', FRONT + k * math.pi / 3, 0.158, 0.380, 0.108, -2.8, lift=0.006)
lathe('wine', [(0.0, 1.43), (0.50, 1.43), (0.545, 1.44)], mat('wine', plain(tuple(c * 0.25 for c in L['wax']), 0.05)), (CX, CY, 0.05))

# A coil of cord and a bundle of cinnamon at the foot.
CORD = mat('cord', cloth((0.34, 0.012, 0.016)))
def strand(fn, n, r, twist, name):
    """Two-ply rope along fn(t)."""
    t = np.linspace(0, 1, n); c = np.stack(fn(t), -1); tg = np.gradient(c, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None]
    a = np.cross(tg, (0, 0, 1.0)); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(tg, a)
    for ph in (0, 2.094, 4.189):
        w = t * twist * 2 * np.pi + ph
        tube(name, c + r * 0.62 * (a * np.cos(w)[:, None] + b * np.sin(w)[:, None]), r * 0.66, CORD, seg=6)
def coil(t):
    k = t * 7; a = k * 2 * np.pi; rr = 0.44 + 0.075 * np.sin(k * 2.4 + 1) + 0.04 * np.sin(a * 2 + k)
    tail = np.clip((t - 0.93) / 0.07, 0, 1)
    return (-1.14 + rr * np.cos(a) + 0.05 * np.sin(k * 3) + tail * 0.55, -4.00 + rr * np.sin(a) * 0.95 + 0.04 * np.cos(k * 5) - tail * 0.35,
            (0.11 + 0.075 * (k % 3) + 0.03 * np.sin(a * 3 + k)) * (1 - tail) + 0.08 * tail)
strand(coil, 1500, 0.042, 150, 'cord')
BARK = mat('bark', wood((0.10, 0.030, 0.010), (0.27, 0.095, 0.032), (0.46, 0.20, 0.078), 1.6))
def stick(cx, cy, z, ang, ln, r, seed):
    def roll(u, v):
        s = u * 2 - 1; th = s * 2 * np.pi * 1.25; rr = r * (1 - 0.55 * np.abs(s)) * (1 + 0.05 * np.sin(v * 9 + seed))
        x = (v - 0.5) * ln; cyy = np.sign(s) * r * 0.5 * np.abs(s)
        return x, cyy + rr * np.sin(th) + 0.012 * np.sin(v * 5 + seed), rr * np.cos(th)
    o = grid('stick', 120, 60, roll, BARK, at=(cx, cy, z)); o.rotation_euler = (rnd.uniform(0, 6), 0, ang)
    m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.016
for k, (dx, dy, z, a) in enumerate([(0, 0, 0.13, 0.42), (0.10, -0.19, 0.13, 0.36), (-0.06, 0.20, 0.13, 0.50), (0.02, -0.08, 0.32, 0.40), (0.02, 0.12, 0.32, 0.47)]):
    stick(0.98 + dx, -3.98 + dy, z, a, rnd.uniform(1.25, 1.45), 0.088, k)
def tie(t): a = t * 2 * np.pi * 3; return 0.98 + 0.30 * np.cos(a) * -0.42 + 0.06 * (t - 0.5), -3.98 + 0.30 * np.cos(a) * 0.90, 0.22 + 0.21 * np.sin(a)
strand(tie, 260, 0.026, 26, 'tie')

# ---------------------------------------------------------------- camera and lights
ZOOM = '--zoom' in sys.argv                                              # with --draft: just the chalice, large
W, H = (1950, 4220) if ZOOM else (390, 844) if DRAFT else (936, 2026)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
aim = Vector((0, -0.42, 0.25)); tilt = math.radians(38); dist = 17.0
cam.location = aim + Vector((0, -math.sin(tilt), math.cos(tilt))) * dist
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam.data.sensor_fit = 'HORIZONTAL'; cam.data.angle = 2 * math.atan(4.15 / 2 / dist)
cam.data.clip_end = 100

def lamp(name, kind, at, energy, color, **kw):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color
    for k, v in kw.items(): setattr(l, k, v)
    o = bpy.data.objects.new(name, l); o.location = at; o.visible_camera = False
    scene.collection.objects.link(o); return o
FIRE = (1.0, 0.50, 0.17)
LIGHTS = {'left': lamp('left', 'POINT', FLAMES[0] + Vector((0, 0, 0.42)), 520, FIRE, shadow_soft_size=0.11),
          'right': lamp('right', 'POINT', FLAMES[1] + Vector((0, 0, 0.42)), 520, FIRE, shadow_soft_size=0.11)}
moon = lamp('moon', 'SUN', (-6, 9, 12), 0.55, (0.45, 0.62, 1.0), angle=0.02)
moon.rotation_euler = (Vector((0, 0, 0)) - Vector((-5, 7.5, 9))).to_track_quat('-Z', 'Y').to_euler()
LIGHTS['moon'] = moon
# A window frame for the moon to come through, high and out of shot.
BLACK = mat('black', plain((0, 0, 0), 1))
mdir = Vector((-5, 7.5, 9)).normalized()
def bar(a, b, w):
    o = tube('mullion', [a, b], w, BLACK, seg=4); o.visible_camera = False; o.visible_diffuse = False; o.visible_glossy = False
side_ = mdir.cross(Vector((0, 0, 1))).normalized(); up_ = side_.cross(mdir)
c0 = Vector((-0.4, 0.6, 0)) + mdir * 11
for k in (-1, 0, 1): bar(c0 + side_ * k * 1.5 - up_ * 5, c0 + side_ * k * 1.5 + up_ * 5, 0.10)
for k in range(-3, 4): bar(c0 - side_ * 1.5 + up_ * k * 1.5, c0 + side_ * 1.5 + up_ * k * 1.5, 0.08)
for s in (-1, 1): bar(c0 + side_ * s * 6.6 - up_ * 9, c0 + side_ * s * 6.6 + up_ * 9, 5.0)

scene.world = bpy.data.worlds.new('w'); scene.world.use_nodes = True
bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
r = scene.render
r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = W, H; r.resolution_percentage = 100
r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'
if ZOOM: r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = 0.33, 0.67, 0.62, 0.86
c = scene.cycles
c.device = 'CPU'; c.samples = 24 if DRAFT else 64; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02
c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
c.max_bounces = 6; c.diffuse_bounces = 3; c.sample_clamp_indirect = 4.0; c.caustics_reflective = False; c.caustics_refractive = False

bpy.context.view_layer.update()
def project(p):
    q = world_to_camera_view(scene, cam, p); return round(q.x, 4), round(1 - q.y, 4)

def shoot(which):
    for k, o in LIGHTS.items(): o.hide_render = k != which
    glow = which == 'glow'
    CARVED.node_tree.nodes['GLOW'].inputs[1].default_value = 4.5 if glow else 0.0
    next(n for n in GEM.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = {'glow': 0.06, 'moon': 0.02}.get(which, 0.30)
    bg.inputs[0].default_value = (0.30, 0.42, 0.75, 1); bg.inputs[1].default_value = 0.035 if which == 'moon' else 0.0
    r.filepath = os.path.join(OUT, f'_{KEY}_{which}.exr')
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(r.filepath); img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a)
    os.remove(r.filepath)
    return np.flipud(a.reshape(h, w, 4)[..., :3])

print('FLAMES', [project(p) for p in FLAMES], 'flame height 0.42 =', round(project(FLAMES[0])[1] - project(FLAMES[0] + Vector((0, 0, 0.42)))[1], 4))
print('SPARKLE', [project(p) for p in SPARKLE])
print('DISC', project(Vector((*DC, 0.3))))
if '--blend' in sys.argv:
    CARVED.node_tree.nodes['GLOW'].inputs[1].default_value = 4.5
    r.image_settings.file_format = 'PNG'; r.filepath = '//altar.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'altar-{KEY}.blend'), compress=True)
    sys.exit()
passes = {k: shoot(k) for k in ('left', 'right', 'glow', 'moon')}
if DRAFT:
    x = passes['left'] + passes['right'] + passes['glow'] * (0.06 if '--rest' in sys.argv else 0.8) + passes['moon']
    Image.fromarray((np.clip((1 - np.exp(-x * 1.2)) ** (1 / 2.2), 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, f'draft-{KEY}.png'))
else:
    sheet = Image.new('RGB', (2048, 4096))
    for k, name in enumerate(('left', 'right', 'glow', 'moon')):
        q = np.sqrt(np.clip(1 - np.exp(-passes[name]), 0, 1))
        sheet.paste(Image.fromarray((q * 255 + 0.5).astype(np.uint8)).resize((1024, 2048), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, 45, 2)), (k % 2 * 1024, k // 2 * 2048))
    sheet.save(os.path.join(OUT, f'altar-{KEY}.webp'), quality=86, method=6)
