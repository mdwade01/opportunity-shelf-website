# Converts the Roblox Studio export into web-ready GLB files (room.glb + rig.glb in public/models/glb).
# Needs Blender's Python module:  pip install bpy
# usage: python3 scripts/build-models.py <your.blend with "roblox rig"> <custom_room.obj (textures + .mtl beside it)> public/models/glb
import bpy, bmesh, sys, os
from mathutils import Vector, Matrix

blend, room_obj, out = sys.argv[-3:]
MAX_TEX = 1024

# ---------- rig: split into movable parts ----------
bpy.ops.wm.open_mainfile(filepath=blend)
rig = bpy.data.objects['roblox rig']
src = bmesh.new(); src.from_mesh(rig.data); src.transform(rig.matrix_world)
src.faces.ensure_lookup_table()

def islands(bm):
    seen, out_ = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        stack, isl = [f], []
        while stack:
            g = stack.pop()
            if g.index in seen: continue
            seen.add(g.index); isl.append(g.index)
            stack += [h for e in g.edges for h in e.link_faces if h.index not in seen]
        out_.append(isl)
    return out_

def bounds(idx):
    vs = [v.co for i in idx for v in src.faces[i].verts]
    return Vector([min(v[k] for v in vs) for k in range(3)]), Vector([max(v[k] for v in vs) for k in range(3)])

all_min, all_max = bounds(range(len(src.faces)))
cy = (all_min.y + all_max.y) / 2
groups = {k: [] for k in ('head', 'torso', 'armL', 'armR', 'legL', 'legR')}
for isl in islands(src):
    mn, mx = bounds(isl); c = (mn + mx) / 2
    if mn.z >= 10.1: k = 'head'  # head starts at 10.14; the flat top faces of torso and arms sit at 10.06
    elif c.z < 7.8: k = 'legL' if c.y > cy else 'legR'
    elif abs(c.y - cy) < 1.05: k = 'torso'
    else: k = 'armL' if c.y > cy else 'armR'
    groups[k] += isl

# Blender world: Z up, rig faces +X, width along Y. Recenter so feet sit at origin.
offset = Vector(((all_min.x + all_max.x) / 2, cy, all_min.z))
rig_col = bpy.data.collections.new('rig_export'); bpy.context.scene.collection.children.link(rig_col)
mat = rig.data.materials[0]
for name, idx in groups.items():
    keep = set(idx)
    bm = src.copy(); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context='FACES')
    bm.transform(Matrix.Translation(-offset))
    vs = [v.co for v in bm.verts]
    mn = Vector([min(v[k] for v in vs) for k in range(3)]); mx = Vector([max(v[k] for v in vs) for k in range(3)])
    # pivot: neck for head, shoulder/hip for limbs, centre for torso
    pivot = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z if name == 'head' else (mx.z if name != 'torso' else (mn.z + mx.z) / 2)))
    if name.startswith('arm'): pivot.z = mx.z - 0.5
    bm.transform(Matrix.Translation(-pivot))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); ob.location = pivot
    rig_col.objects.link(ob)
for ob in list(bpy.context.scene.objects):
    ob.select_set(ob.name in groups)
tex_dir = os.path.dirname(os.path.abspath(room_obj))
for im in bpy.data.images:
    if im.source == 'FILE' and not im.has_data:
        im.filepath = os.path.join(tex_dir, os.path.basename(im.filepath)); im.reload()
for im in bpy.data.images:
    if not im.has_data: continue
    if im.size[0] > MAX_TEX: im.scale(MAX_TEX, MAX_TEX * im.size[1] // im.size[0])
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'rig.glb'), use_selection=True, export_format='GLB',
                          export_image_format='WEBP', export_apply=True)
print('rig parts', {k: len(v) for k, v in groups.items()})

# ---------- room: keep every named part so the site can make them clickable ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=room_obj, use_split_groups=True)
for ob in list(bpy.data.objects):
    if ob.name.startswith('Baseplate'):
        bpy.data.objects.remove(ob)
kd = {}
cur = None
for line in open(os.path.splitext(room_obj)[0] + '.mtl'):
    t = line.split()
    if not t: continue
    if t[0] == 'newmtl': cur = t[1]
    elif t[0] == 'Kd' and cur: kd[cur] = [float(x) for x in t[1:4]]
for m in bpy.data.materials:
    base = m.name.split('.')[0]
    if base in kd: m['kd'] = kd[base]   # Roblox part colour; the site multiplies it over the texture
    if not m.node_tree: continue
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if not bsdf: continue
    alpha = bsdf.inputs['Alpha']
    # Roblox exports map_d = the colour texture, which would make everything see-through.
    for link in list(alpha.links): m.node_tree.links.remove(link)
    alpha.default_value = 0.35 if m.name.startswith('Bulb') else 1.0
    m.surface_render_method = 'BLENDED' if m.name.startswith('Bulb') else 'DITHERED'
missing = set()
for m in bpy.data.materials:
    if not m.node_tree: continue
    nt = m.node_tree
    dead = [n for n in nt.nodes if n.type == 'TEX_IMAGE' and (n.image is None or not os.path.exists(bpy.path.abspath(n.image.filepath)))]
    extra = []
    for n in dead:
        missing.add(n.image.name if n.image else '?')
        extra += [l.to_node for l in n.outputs[0].links if l.to_node.type == 'NORMAL_MAP']
    for n in {id(x): x for x in dead + extra}.values():
        nt.nodes.remove(n)
print('missing textures', sorted(missing))
for im in bpy.data.images:
    if os.path.exists(bpy.path.abspath(im.filepath)) and im.size[0] > MAX_TEX: im.scale(MAX_TEX, MAX_TEX * im.size[1] // im.size[0])
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'room.glb'), export_format='GLB', export_extras=True,
                          export_image_format='WEBP', export_apply=True)
print('room objects', len(bpy.data.objects))
