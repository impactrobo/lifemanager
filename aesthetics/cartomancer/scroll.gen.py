"""Renders scroll.webp (the rolled ends of a parchment scroll, for border-image) and parchment.webp (a tile).

  v/bin/python aesthetics/cartomancer/scroll.gen.py        # set up as in altar.gen.py

scroll.webp is 360 x 80 CSS px at 3x: a roll along the top 40, another along the bottom 40, clear between.
"""
import bpy, math, os, sys
import numpy as np
from mathutils import Vector
from PIL import Image
OUT = next((a[6:] for a in sys.argv if a.startswith('--out=')), os.path.dirname(os.path.abspath(__file__)))

# ---- the tile: handled, stained vellum, periodic both ways
T = 1024
rng = np.random.default_rng(5)
fx, fy = np.meshgrid(np.fft.fftfreq(T) * T, np.fft.fftfreq(T) * T)
def cloud(power, sx=1.0, sy=1.0, low=1.0, high=1e9):
    f = np.hypot(fx * sx, fy * sy); f[0, 0] = 1e9
    a = np.fft.ifft2(np.fft.fft2(rng.normal(size=(T, T))) / np.maximum(f, low) ** power * (f < high)).real
    return (a - a.mean()) / a.std()
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
yy, xx = np.mgrid[0:T, 0:T]
def near(cx, cy): return np.hypot((xx - cx + T / 2) % T - T / 2, (yy - cy + T / 2) % T - T / 2)
rough = cloud(1.3)
dirt = 0.30 - 0.10 * cloud(1.5) - 0.05 * cloud(1.0, 0.12, 1.0)                       # the old uneven tone and its fibres
dirt += 0.19 * step(0.35, 2.1, cloud(1.7, low=3)) + 0.10 * step(0.2, 0.9, cloud(0.9, low=14)) # grime, in patches and then mottled
for cx, cy, r, w in ((250, 330, 120, 9), (790, 800, 165, 12), (700, 190, 74, 7)):      # damp marks: a faint wash with a darker tideline
    d = near(cx, cy) + rough * 9
    dirt += 0.10 * step(r, r - 30, d) + 0.24 * np.exp(-((d - r) / w) ** 2) * (0.55 + 0.45 * step(-0.8, 0.8, cloud(1.2, low=3)))
for _ in range(240):                                                                  # foxing
    r = rng.gamma(1.6, 1.7) + 0.8; dirt += rng.uniform(0.12, 0.42) * np.exp(-(near(*rng.uniform(0, T, 2)) / r) ** 2)
crease = np.abs(cloud(1.9, low=2)); dirt += 0.13 * np.exp(-(crease / 0.012) ** 2)      # creases, along the contours of a slow noise
dirt += 0.035 * cloud(0.1)
base, deep = np.array([216, 181, 126.0]), np.array([98, 62, 28.0])
k = np.clip(dirt * 0.86, 0, 0.74)[..., None]
Image.fromarray(np.clip(base * (1 - k) + deep * k, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'parchment.webp'), quality=74, method=6)

# ---- the rolls
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
def material(name, color, rough, metallic=0.0, grain=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metallic
    if grain:
        co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = grain
        n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 0.06; n.inputs['Detail'].default_value = 12; n.inputs['Roughness'].default_value = 0.65
        r = t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.32; r.color_ramp.elements[1].position = 0.66
        r.color_ramp.elements[0].color = (*[c * 0.24 for c in color], 1); r.color_ramp.elements[1].color = (*color, 1)
        bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35; bp.inputs['Distance'].default_value = 0.8
        t.links.new(co.outputs['Object'], mp.inputs[0]); t.links.new(mp.outputs[0], n.inputs[0]); t.links.new(n.outputs[0], r.inputs[0])
        t.links.new(r.outputs[0], b.inputs['Base Color']); t.links.new(n.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal'])
    return m
VELLUM = material('vellum', (0.56, 0.355, 0.155), 0.8, grain=(0.9, 1.9, 1.9))
EDGE = material('edge', (0.30, 0.17, 0.065), 0.8)
ROD = material('rod', (0.10, 0.035, 0.014), 0.35)
KNOB = material('knob', (0.80, 0.46, 0.14), 0.22, 1.0)
def spin(profile, mat, y):
    """Profile of (x, radius), turned about the x axis."""
    p = np.array(profile, float); n = 72; V = []; F = []
    for x, r in p:
        for a in range(n): t = a * 2 * math.pi / n; V.append((x, y + r * math.cos(t), r * math.sin(t)))
    for i in range(len(p) - 1):
        for a in range(n): b = (a + 1) % n; F.append((i * n + a, i * n + b, (i + 1) * n + b, (i + 1) * n + a))
    me = bpy.data.meshes.new('m'); me.from_pydata(V, [], F); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(mat)
    o = bpy.data.objects.new('m', me); sc.collection.objects.link(o)
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = 0.7
for s in (1, -1):
    y = s * 26.0
    xs = np.linspace(-168, 168, 90)
    wob = 0.22 * np.sin(xs * 0.05 + s) + 0.16 * np.sin(xs * 0.13 + 2 * s)
    spin([(x, 7.0 + w) for x, w in zip(xs, wob)], VELLUM, y)
    for e in (-1, 1):                                                   # the wound layers at each end, then the rod and its knob
        spin([(e * 168, 7.0), (e * 168, 6.1)], VELLUM, y)
        for k in range(4): spin([(e * (168 - 0.5 * (k % 2)), 6.1 - k), (e * (168 - 0.5 * (k % 2)), 5.1 - k)], EDGE if k % 2 else VELLUM, y)
        spin([(e * 167, 3.1), (e * 171.5, 3.1)], ROD, y)
        spin([(e * 171, 3.2), (e * 171.3, 4.6), (e * 172.4, 4.9), (e * 173.2, 4.2), (e * 173.6, 3.2), (e * 174.6, 4.0), (e * 176.0, 4.5), (e * 177.6, 3.9), (e * 178.7, 2.4), (e * 179.1, 0.01)], KNOB, y)
    # the sheet coming off the roll, seen only as the shadow under it
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 360; cam.location = (0, 0, 200); cam.data.clip_end = 500
def sun(d, e, c, a):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.color = c; l.angle = a
    o = bpy.data.objects.new('s', l); o.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
sun((-0.35, 0.75, 0.9), 3.6, (1.0, 0.86, 0.66), 0.25); sun((0.5, -0.6, 0.5), 0.5, (1.0, 0.6, 0.35), 0.5)
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
b = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = (1, 0.85, 0.7, 1); b.inputs[1].default_value = 0.22
r = sc.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = 1080, 240; r.film_transparent = True
sc.view_settings.view_transform = 'Standard'
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
sc.cycles.samples = 128; sc.cycles.use_denoising = True
r.filepath = os.path.join(OUT, '_scroll.png'); bpy.ops.render.render(write_still=True)
im = np.asarray(Image.open(r.filepath).convert('RGBA'), float) / 255; os.remove(r.filepath)
# a soft shadow below each roll, drawn here so it stays out of the alpha edge
a = im[..., 3]; sh = np.roll(a, 9, 0); sh[:9] = 0
for ax in (0, 1):
    for _ in range(3): sh = sum(np.roll(sh, q, ax) for q in range(-5, 6)) / 11
sh = np.clip(sh * 0.62, 0, 1) * (1 - a); o = a + sh
rgb = (im[..., :3] * a[..., None] + np.array([0.10, 0.045, 0.01]) * sh[..., None]) / np.maximum(o, 1e-4)[..., None]
Image.fromarray((np.dstack([rgb, o]) * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(os.path.join(OUT, 'scroll.webp'), quality=88, method=6)
