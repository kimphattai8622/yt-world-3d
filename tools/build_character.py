"""Build a realistic character with Blender + MPFB 2 from a JSON config, render previews, optionally export GLB.

Usage (bpy as a Python module, or inside Blender):
    python3 tools/build_character.py characters/you.json [--out renders/you] [--glb assets/you.glb] [--samples 48] [--blend out.blend]

Config keys (see characters/*.json):
    extends   another config to start from (merged, child wins; dicts merge one level deep)
    macro     MPFB macro sliders: gender, age, muscle, weight, height, proportions, caucasian/asian/african (0..1)
    targets   {target_name: weight}  extra MPFB modelling targets
    skin      .mhmat file name under skins/
    brows, hair  .mhclo file names
    clothes   list of .mhclo file names (beards are 'clothes' too)
    tint      {object-name-substring: [r,g,b]} multiplies that asset's base colour (outfit colour coding)
    face      {faceunit: weight}  ARKit-style face units from the faceunits01 pack (expressions)
    arm       upper-arm drop in degrees (default 64)
    pose      {bone: [x,y,z] degrees}  extra pose-bone rotations (spine01..05, neck01..03, head, upperarm01.L ...)
    iris      unused (eye texture is kept; we only fix the shader)
Requires MPFB 2 installed as the Blender extension 'bl_ext.user_default.mpfb' with asset packs unzipped into its data folder
(see README.md, "Asset packs").
"""
import bpy, sys, os, addon_utils, importlib, json, math, time, argparse
from mathutils import Vector, Euler

def load_cfg(path):
    cfg = json.load(open(path))
    if 'extends' in cfg:
        base = load_cfg(os.path.join(os.path.dirname(path), cfg.pop('extends')))
        for k, v in cfg.items():
            base[k] = {**base.get(k, {}), **v} if isinstance(v, dict) and isinstance(base.get(k), dict) else v
        cfg = base
    return cfg

ap = argparse.ArgumentParser()
ap.add_argument('config'); ap.add_argument('--out', default=None); ap.add_argument('--glb', default=None)
ap.add_argument('--samples', type=int, default=48); ap.add_argument('--blend', default=None); ap.add_argument('--no-render', action='store_true')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
A = ap.parse_args(argv)
CFG = load_cfg(A.config); CID = os.path.splitext(os.path.basename(A.config))[0]
OUT = A.out or f'renders/{CID}'; os.makedirs(OUT, exist_ok=True)
t0 = time.time()

addon_utils.enable('bl_ext.user_default.mpfb', default_set=True, handle_error=None)
def imp(p, k):
    for m in list(sys.modules):
        if m.endswith(p): return getattr(importlib.import_module(m), k)
HS = imp('mpfb.services.humanservice', 'HumanService'); AS = imp('mpfb.services.assetservice', 'AssetService')
TS = imp('mpfb.services.targetservice', 'TargetService'); HOP = imp('mpfb.entities.objectproperties', 'HumanObjectProperties')
LS = imp('mpfb.services.locationservice', 'LocationService')
DATA = LS.get_user_data()

for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
h = HS.create_human()
for k, v in CFG.get('macro', {}).items(): HOP.set_value(k, v, entity_reference=h)
TS.reapply_macro_details(h)
for tname, w in CFG.get('targets', {}).items():
    p = TS.target_full_path(tname)
    if p: TS.load_target(h, p, weight=w)
    else: print('WARN no target', tname)
HS.add_builtin_rig(h, 'default'); rig = h.parent

def asset(sub, fn, typ):
    p = AS.find_asset_absolute_path(fn, asset_subdir=sub)
    if not p: print('WARN missing asset', sub, fn); return None
    return HS.add_mhclo_asset(p, h, asset_type=typ, subdiv_levels=1)
asset('eyes', 'high-poly.mhclo', 'Eyes'); asset('eyelashes', 'eyelashes01.mhclo', 'Eyelashes'); asset('teeth', 'teeth_base.mhclo', 'Teeth')
asset('eyebrows', CFG['brows'], 'Eyebrows'); asset('hair', CFG['hair'], 'Hair')
for c in CFG.get('clothes', []): asset('clothes', c, 'Clothes')
HS.set_character_skin(AS.find_asset_absolute_path(CFG['skin'], asset_subdir='skins'), h, skin_type=CFG.get('skin_type', 'ENHANCED_SSS'))
for fu, w in CFG.get('face', {}).items():
    p = f'{DATA}/targets/faceunits/{fu}.target'
    if os.path.exists(p): TS.load_target(h, p, weight=w)
    else: print('WARN no face unit', fu)

# ---- materials: eye shader fix + outfit tints ----
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    for ms in o.material_slots:
        m = ms.material
        if not m or not m.node_tree: continue
        nt = m.node_tree; p = nt.nodes.get('Principled BSDF')
        if 'high-poly' in o.name.lower():
            mx = nt.nodes.get('diffuseIntensity')
            if mx: mx.inputs[0].default_value = 1.0
            for k, v in (('Subsurface Weight', 0.0), ('Roughness', 0.15), ('Coat Weight', 0.6), ('Coat Roughness', 0.05)):
                if p and k in p.inputs: p.inputs[k].default_value = v
        for key, col in CFG.get('tint', {}).items():
            if key in o.name and p:
                bc = p.inputs['Base Color']; mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
                mul.inputs['Factor'].default_value = 1.0; mul.inputs[7].default_value = (*col, 1)
                if bc.links:
                    src = bc.links[0].from_socket; nt.links.remove(bc.links[0]); nt.links.new(src, mul.inputs[6])
                else: mul.inputs[6].default_value = bc.default_value
                nt.links.new(mul.outputs[2], bc); print('tinted', o.name)

# ---- pose ----
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='POSE'); pb = rig.pose.bones
def rot(name, x=0, y=0, z=0):
    if name in pb: b = pb[name]; b.rotation_mode = 'XYZ'; b.rotation_euler = Euler([math.radians(v) for v in (x, y, z)])
    else: print('WARN no bone', name)
for side, s in (('L', 1), ('R', -1)): rot(f'upperarm01.{side}', 0, s * CFG.get('arm', 64), 0)
for b, v in CFG.get('pose', {}).items(): rot(b, *v)
bpy.ops.object.mode_set(mode='OBJECT')

if A.glb:
    # real-time export: rest pose, bake shape keys, apply hide/delete masks, drop subdivision
    for b in rig.pose.bones: b.rotation_euler = (0, 0, 0); b.rotation_quaternion = (1, 0, 0, 0)
    TS.bake_targets(h)
    for o in [x for x in bpy.data.objects if x.type == 'MESH']:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            if m.type == 'SUBSURF': o.modifiers.remove(m)
            elif m.type == 'MASK': bpy.ops.object.modifier_apply(modifier=m.name)
    os.makedirs(os.path.dirname(A.glb) or '.', exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=A.glb, export_format='GLB', use_visible=True, export_skins=True, export_morph=False, export_apply=False)
    print('GLB', A.glb)

if not A.no_render:
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    bgm = bpy.data.materials.new('bg'); bgm.use_nodes = True; bp = bgm.node_tree.nodes['Principled BSDF']
    bp.inputs['Base Color'].default_value = CFG.get('bg', (0.62, 0.66, 0.72, 1)); bp.inputs['Roughness'].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0)); bpy.context.object.data.materials.append(bgm)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 8, 10), rotation=(math.radians(90), 0, 0)); bpy.context.object.data.materials.append(bgm)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    def area(name, loc, energy, size, col=(1, 1, 1)):
        l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = col
        o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area('key', (-2.2, -3.2, 2.6), 380, 2.2, (1, 0.96, 0.9)); area('fill', (2.8, -2.6, 1.6), 140, 3, (0.85, 0.9, 1)); area('rim', (1.2, 3.0, 2.8), 420, 1.5)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    dg = bpy.context.evaluated_depsgraph_get(); he = h.evaluated_get(dg); height = max((he.matrix_world @ v.co).z for v in he.to_mesh().vertices)
    def shoot(name, res, tz, dist, lens, zoff=0.0, side=0.35, tx=0.0, ty=0.0):
        sc.render.resolution_x, sc.render.resolution_y = res; cam.data.lens = lens
        cam.location = (tx + side * dist / 4, ty - dist, tz + zoff); cam.rotation_euler = (Vector((tx, ty, tz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{OUT}/{CID}_{name}.png'; bpy.ops.render.render(write_still=True)
    shoot('full', (720, 1080), height * 0.5, 3.9, 50, 0.1)
    hb = rig.pose.bones['head']; hp = rig.matrix_world @ ((hb.head + hb.tail) / 2)
    shoot('face', (720, 720), hp.z - 0.02, 1.05, 85, zoff=-0.08, tx=hp.x, ty=hp.y)
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.blend))
print('DONE', CID, round(time.time() - t0), 's')
