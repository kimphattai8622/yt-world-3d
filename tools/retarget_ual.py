"""Retarget Quaternius Universal Animation Library clips (CC0) onto the MPFB 'default' rig of our characters.

Run inside Blender with a character .blend saved by build_character.py (--glb ... --blend ... --no-render):
    blender -b char.blend --python tools/retarget_ual.py -- --src UAL1_Standard.glb UAL2_Standard.glb \
        --out assets/anims/you_anims.glb [--only REGEX] [--exclude REGEX] [--with-mesh]

Method: both rigs face -Y with +X = character's left. Quaternius rests in a T-pose, MPFB in an A-pose, so first
each MPFB limb bone is swung (calibration) to point where its Quaternius counterpart points in rest. Then, per frame,
the world-space rotation delta of each source bone (posed vs rest) is applied to the calibrated target bone, and
converted back to local pose-bone quaternions. Pelvis translation is scaled by hip height.
Output: a GLB with the rig and one glTF animation per clip (three.js AnimationMixer clips; bind by bone name).
"""
import bpy, sys, re, argparse, os
from mathutils import Quaternion, Vector
from bpy_extras import anim_utils

ap = argparse.ArgumentParser()
ap.add_argument('--src', nargs='+', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--only', default=None)
ap.add_argument('--exclude', default=r'Sword|Pistol|Spell|Shield|Zombie|Melee|NinjaJump|A_TPose|Swim|Torch|Lantern|Punch|Roll|Slide')
ap.add_argument('--with-mesh', action='store_true')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])

sc = bpy.context.scene; sc.render.fps = 30; sc.render.fps_base = 1
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
if not A.with_mesh:
    for o in [o for o in bpy.data.objects if o.type != 'ARMATURE']: bpy.data.objects.remove(o, do_unlink=True)

# ---- bone map: MPFB bone -> Quaternius bone whose rotation delta drives it ----
MAP = {'root': 'pelvis', 'pelvis.L': 'pelvis', 'pelvis.R': 'pelvis', 'spine05': 'pelvis', 'spine04': 'spine_01', 'spine03': 'spine_01',
       'spine02': 'spine_02', 'spine01': 'spine_03', 'neck01': 'neck_01', 'neck02': 'neck_01', 'neck03': 'neck_01', 'head': 'Head'}
# ALIGN: MPFB bone -> (Quaternius joint from, joint to) giving the rest direction to calibrate the limb to
ALIGN = {}
FING = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'pinky'}
for S, s in (('L', 'l'), ('R', 'r')):
    MAP.update({f'clavicle.{S}': f'clavicle_{s}', f'shoulder01.{S}': f'clavicle_{s}',
                f'upperarm01.{S}': f'upperarm_{s}', f'upperarm02.{S}': f'upperarm_{s}',
                f'lowerarm01.{S}': f'lowerarm_{s}', f'lowerarm02.{S}': f'lowerarm_{s}', f'wrist.{S}': f'hand_{s}',
                f'upperleg01.{S}': f'thigh_{s}', f'upperleg02.{S}': f'thigh_{s}', f'lowerleg01.{S}': f'calf_{s}',
                f'lowerleg02.{S}': f'calf_{s}', f'foot.{S}': f'foot_{s}'})
    for i in range(1, 5): MAP[f'metacarpal{i}.{S}'] = f'hand_{s}'
    for t in range(1, 6):
        for k in (1, 2, 3): MAP[f'toe{t}-{k}.{S}'] = f'ball_{s}'
    for f, q in FING.items():
        for k in (1, 2, 3):
            MAP[f'finger{f}-{k}.{S}'] = f'{q}_0{k}_{s}'
            ALIGN[f'finger{f}-{k}.{S}'] = (f'{q}_0{k}_{s}', f'{q}_0{k + 1}_{s}' if k < 3 else f'{q}_04_leaf_{s}')
    ALIGN.update({f'upperarm01.{S}': (f'upperarm_{s}', f'lowerarm_{s}'), f'upperarm02.{S}': (f'upperarm_{s}', f'lowerarm_{s}'),
                  f'lowerarm01.{S}': (f'lowerarm_{s}', f'hand_{s}'), f'lowerarm02.{S}': (f'lowerarm_{s}', f'hand_{s}'),
                  f'wrist.{S}': (f'hand_{s}', f'middle_01_{s}'),
                  f'upperleg01.{S}': (f'thigh_{s}', f'calf_{s}'), f'upperleg02.{S}': (f'thigh_{s}', f'calf_{s}'),
                  f'lowerleg01.{S}': (f'calf_{s}', f'foot_{s}'), f'lowerleg02.{S}': (f'calf_{s}', f'foot_{s}'),
                  f'foot.{S}': (f'foot_{s}', f'ball_{s}')})

TB = rig.data.bones; Mt = rig.matrix_world.to_quaternion()
def order(bones):
    out = []
    def walk(b): out.append(b); [walk(c) for c in b.children]
    for b in bones:
        if b.parent is None: walk(b)
    return out
TORDER = order(TB)
Br = {b.name: Mt @ b.matrix_local.to_quaternion() for b in TB}          # target rest, world

# ---- import sources ----
clips = []  # (name, src_armature, action)
for path in A.src:
    before_o, before_a = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    new = [o for o in bpy.data.objects if o not in before_o]
    arm = next(o for o in new if o.type == 'ARMATURE')
    for o in new:
        if o.type != 'ARMATURE': bpy.data.objects.remove(o, do_unlink=True)
    for a in [a for a in bpy.data.actions if a not in before_a]:
        if A.exclude and re.search(A.exclude, a.name): continue
        if A.only and not re.search(A.only, a.name): continue
        clips.append((a.name, arm, a))
print('clips', len(clips))

def src_rest(arm):
    Ms = arm.matrix_world
    rot = {b.name: Ms.to_quaternion() @ b.matrix_local.to_quaternion() for b in arm.data.bones}
    pos = {b.name: Ms @ b.head_local for b in arm.data.bones}
    return rot, pos
SRC_REST = {}

# ---- calibration: swing MPFB limbs to the Quaternius rest directions ----
def calibrate(arm):
    rot, pos = SRC_REST[arm.name]
    swing = {}
    for b in TORDER:
        if b.name in ALIGN:
            a, z = ALIGN[b.name]
            dt = (rig.matrix_world @ b.tail_local - rig.matrix_world @ b.head_local).normalized()
            ds = (pos[z] - pos[a]).normalized()
            swing[b.name] = dt.rotation_difference(ds)
        else:
            swing[b.name] = swing.get(b.parent.name, Quaternion()) if b.parent else Quaternion()
    return {n: swing[n] @ Br[n] for n in Br}
CAL = {}

# ---- write target actions ----
for b in rig.pose.bones: b.rotation_mode = 'QUATERNION'
rig.animation_data_create(); rig.animation_data.action = None
for tr in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(tr)
scale = None
for name, arm, act in clips:
    if arm.name not in SRC_REST:
        SRC_REST[arm.name] = src_rest(arm); CAL[arm.name] = calibrate(arm)
    Sr, Spos = SRC_REST[arm.name]; Tt = CAL[arm.name]
    if scale is None: scale = (rig.matrix_world @ TB['upperleg01.L'].head_local).z / Spos['thigh_l'].z
    arm.animation_data_create(); arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
    f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
    keys = {}; loc = []; Ms = arm.matrix_world; Msq = Ms.to_quaternion()
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        P = arm.pose.bones
        D = {s: (Msq @ P[s].matrix.to_quaternion()) @ Sr[s].inverted() for s in set(MAP.values())}
        posed = {}
        for b in TORDER:
            n = b.name
            if n in MAP: W = D[MAP[n]] @ Tt[n]
            elif b.parent: W = posed[b.parent.name] @ Br[b.parent.name].inverted() @ Br[n]
            else: W = Br[n]
            posed[n] = W
            if n not in MAP: continue
            base = (posed[b.parent.name] @ Br[b.parent.name].inverted() @ Br[n]) if b.parent else Br[n]
            q = base.inverted() @ W; q.normalize()
            prev = keys.setdefault(n, [])
            if prev and prev[-1].dot(q) < 0: q.negate()
            prev.append(q)
        d = ((Ms @ P['pelvis'].head) - Spos['pelvis']) * scale
        loc.append(Br['root'].inverted() @ (Mt.inverted() @ d))
    n = f1 - f0 + 1
    out = bpy.data.actions.new(name); out.use_fake_user = True
    slot = out.slots.new(id_type='OBJECT', name=rig.name)
    cb = anim_utils.action_ensure_channelbag_for_slot(out, slot)
    def curve(path, i, vals):
        fc = cb.fcurves.new(path, index=i); fc.keyframe_points.add(n)
        co = [v for k, val in enumerate(vals) for v in (k, val)]
        fc.keyframe_points.foreach_set('co', co); fc.keyframe_points.foreach_set('interpolation', [1] * n); fc.update()
    for bn, qs in keys.items():
        for i in range(4): curve(f'pose.bones["{bn}"].rotation_quaternion', i, [q[i] for q in qs])
    for i in range(3): curve('pose.bones["root"].location', i, [v[i] for v in loc])
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, 0, out)
    if hasattr(st, 'action_slot'): st.action_slot = slot
    print(f'retargeted {name}: {n} frames')

# ---- clean up sources and export ----
for arm in {c[1] for c in clips}:
    bpy.data.objects.remove(arm, do_unlink=True)
for _, _, a in clips: bpy.data.actions.remove(a)
for a in [a for a in bpy.data.actions if a.users == 0 or (a.use_fake_user and a.users == 1 and a.name not in [t.name for t in rig.animation_data.nla_tracks])]:
    if a.name not in [t.name for t in rig.animation_data.nla_tracks]: bpy.data.actions.remove(a)
for b in rig.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
os.makedirs(os.path.dirname(os.path.abspath(A.out)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(A.out), export_format='GLB', export_skins=True, export_morph=False,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True,
                          export_frame_range=False, export_optimize_animation_size=True)
print('GLB', A.out, len(rig.animation_data.nla_tracks), 'clips')
