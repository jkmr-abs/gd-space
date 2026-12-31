"""Builds the game's 3D models and exports src/assets/models.glb.  Run: blender -b -P tools/make-models.py
Blender is Z-up with +Y forward; the glTF export turns that into Y-up with -Z forward."""
import bpy, bmesh, math, os, random
from mathutils import Vector, noise

bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(7)
MATS = {}

def mat(name, rgb, rough=0.45, metal=0.0, emit=None, strength=1.0, alpha=1.0, vcol=False):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    lin = lambda c: tuple((v / 255) ** 2.2 for v in c)
    b.inputs['Base Color'].default_value = (*lin(rgb), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = strength
    if alpha < 1: b.inputs['Alpha'].default_value = alpha
    if vcol:
        a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    MATS[name] = m; return m

def finish(o, material, parent=None, smooth=True):
    o.data.materials.clear(); o.data.materials.append(material)
    for p in o.data.polygons: p.use_smooth = smooth
    if parent: o.parent = parent
    return o

def sphere(loc, scale, material, parent=None, seg=18, rings=12, cut=None):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1)
    if cut is not None:  # keep the part above z=cut
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut - 1e-4], context='VERTS')
    me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('s', me); bpy.context.collection.objects.link(o); o.location = loc; o.scale = scale
    return finish(o, material, parent)

def torus(loc, major, minor, material, parent=None, rot=(0, 0, 0), scale=(1, 1, 1), seg=32, mseg=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=seg, minor_segments=mseg, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = scale; return finish(o, material, parent)

def cyl(loc, r, depth, material, parent=None, rot=(0, 0, 0), r2=None, seg=24, bevel=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    if bevel:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier=md.name)
    return finish(o, material, parent, smooth=bevel > 0)

def box(loc, size, material, parent=None, rot=(0, 0, 0), bevel=0.05):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2
        bpy.ops.object.modifier_apply(modifier=md.name)
    return finish(o, material, parent, smooth=False)

def empty(name, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(o); o.location = loc; return o

def join(parts, name, parent):
    """merge meshes into one object (one draw call per material)"""
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.parent = None; o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.parent = parent; return o

white = mat('white', (240, 244, 255), 0.28, 0.15)
blue = mat('blue', (34, 110, 235), 0.3, 0.45)
navy = mat('navy', (22, 40, 110), 0.4, 0.5)
gold = mat('gold', (255, 190, 50), 0.3, 0.7)
steel = mat('steel', (170, 185, 215), 0.25, 0.85)
cyan = mat('cyan', (60, 230, 255), 0.3, 0.0, emit=(60, 220, 255), strength=3.0)
glass = mat('glass', (150, 215, 255), 0.04, 0.1, alpha=0.22)
fur = mat('fur', (255, 255, 255), .91, vcol=True)
skin = mat('skin', (255, 255, 255), .72, vcol=True)
cartilage = mat('ear-shadow', (111, 65, 52), .83)
dark = mat('dark', (41, 25, 22), .46)
eye = mat('eye', (239, 226, 210), .22)
iris_brown = mat('iris-brown', (112, 72, 37), .28)
suit = mat('suit', (170, 86, 39), .80)
fabric = mat('suit-fabric', (48, 54, 55), .84)
thread = mat('suit-thread', (207, 154, 101), .74)

def tinted_organ(loc, scales, is_fur, base, phase=0.0, seg=28, rings=18):
    o = sphere(loc, scales, fur if is_fur else skin, seg=seg, rings=rings)
    color = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for v in o.data.vertices:
        p = v.co.copy()
        drift = Vector((p.x * 7 + phase, p.y * 6 + p.z * 2, p.z * 4))
        broad = noise.noise(drift) * .098
        grain = noise.noise(Vector((p.x*23+phase,p.y*21+2*p.z,p.z*10))) * (.105 if is_fur else .031)
        dye = .96 + broad + grain + (.15*p.z + .09*p.y if is_fur else .062*p.z + .034*p.y)
        if is_fur: v.co *= 1 + broad*.26 + grain*.12
        color.data[v.index].color_srgb = (*(min(1,max(0,b * dye/255)) for b in base),1)
    return o

# ---------------------------------------------------------------- ship (nose towards +Y)
def airframe(name, rings, material):
    # Edged cross sections give the fuselage distinct top panels, chamfers and belly.
    verts = []
    for y, w, base, top in rings:
        verts.extend((x * w, y, base + (top - base) * z) for x, z in
                     [(-.68, 0), (-1, .24), (-1, .68), (-.70, 1), (.70, 1), (1, .68), (1, .24), (.68, 0)])
    n = len(verts)
    faces = [tuple(range(7, -1, -1)), tuple(range(n-8, n))]
    for i in range(0, n-8, 8):
        faces.extend((i+j, i+(j+1)%8, i+8+(j+1)%8, i+8+j) for j in range(8))
    data = bpy.data.meshes.new(name); data.from_pydata(verts, [], faces); data.update()
    bm = bmesh.new(); bm.from_mesh(data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(data); bm.free()
    o = bpy.data.objects.new(name,data); bpy.context.collection.objects.link(o)
    return finish(o, material, smooth=False)

ship = empty('ship')
engine = mat('thruster', (255,139,56), .39, .10, emit=(255,118,32), strength=2.8)
hull = [airframe('keel', [(-1.75,.70,-.43,.15),(-1.15,1.14,-.54,.37),(-.03,1.12,-.46,.54),(.89,.83,-.37,.37),(1.82,.42,-.22,.08),(2.13,.22,-.15,.01)], navy),
        airframe('armour', [(-1.39,.88,.13,.31),(-.50,1.16,.20,.47),(.21,1.03,.19,.56),(1.13,.70,.05,.32),(2.07,.24,-.02,.08)], white),
        box((0,-1.48,-.06),(1.39,.51,.46), steel, bevel=.08),
        box((0,-1.62,.22),(.86,.36,.20), gold, bevel=.035),
        box((0,-1.795,.255),(.74,.048,.113), navy, bevel=.017),
        box((0,1.32,.21),(.28,.92,.07), gold, rot=(-.18,0,0)),
        box((0,1.91,-.03),(.33,.23,.08), cyan),
        torus((0,.08,.47),.734,.047,steel,scale=(1,1.15,1),seg=32)]
for sx in (-1, 1):
    x=sx*.97
    hull.append(box((sx*1.31,-.58,-.03),(1.05,1.84,.18), white, rot=(0,.16*sx,-.27*sx),bevel=.12))
    hull.append(box((sx*1.67,-.90,.10),(.53,1.33,.25), blue, rot=(0,.16*sx,-.22*sx),bevel=.07))
    hull.append(box((sx*1.99,-1.04,.10),(.13,.81,.17), gold, rot=(0,0,-.22*sx)))
    hull.append(box((sx*2.07,-1.16,.11),(.081,.30,.10), cyan, rot=(0,0,-.22*sx)))
    hull.append(box((sx*1.20,-1.11,.36),(.12,.87,.54), white, rot=(.26,sx*.48,-sx*.15)))
    hull.append(cyl((x,-1.13,-.11),.40,1.17,blue,rot=(math.pi/2,0,0),seg=12,bevel=.086))
    hull.append(cyl((x,-1.63,-.11),.40,.31,steel,rot=(math.pi/2,0,0),seg=12,bevel=.046))
    hull.append(torus((x,-1.81,-.11),.28,.059,steel,rot=(math.pi/2,0,0),seg=24))
    hull.append(cyl((x,-1.79,-.11),.236,.037,engine,rot=(math.pi/2,0,0),seg=24))
    hull.append(torus((x,-1.818,-.11),.20,.025,engine,rot=(math.pi/2,0,0),seg=24,mseg=6))
    for a in (0.65,2.49,3.79,5.63):
        hull.append(cyl((x+.323*math.cos(a),-1.794,-.11+.323*math.sin(a)),.027,.044,navy,rot=(math.pi/2,0,0),seg=6))
    hull.append(box((sx*.52,-1.26,.29),(.26,.031,.039), gold, bevel=.007))
    hull.append(box((sx*.67,.66,.37),(.31,.48,.066), blue,rot=(-.16,0,-sx*.20)))
    hull.append(box((sx*.63,-.96,.44),(.31,.51,.10), navy,bevel=.02))
    for i in range(5):
        hull.append(box((sx*.63,-.75-i*.085,.499),(.265,.027,.019), steel,bevel=.008))
join(hull, 'hull', ship)

# Stylized macaque sculpt: tapered muzzle, inset ear folds and a textured short coat.
body = [sphere((0,0.02,.57),(.31,.29,.34),suit),
        sphere((0,-.204,.60),(.234,.11,.205),fabric),
        box((0,-.289,.61),(.28,.073,.29),steel,bevel=.035),
        box((0,-.335,.62),(.19,.025,.082),blue,bevel=.01),
        box((0,.302,.638),(.19,.045,.14),steel,bevel=.017),
        torus((0,.03,.79),.211,.052,fabric,seg=24),
        torus((0,.03,.814),.220,.026,white,seg=24)]
for x in (-.19,.19):
    body.append(box((x,-.238,.58),(.047,.034,.35),thread,rot=(0,.15 if x<0 else -.15,0),bevel=.016))
    body.append(box((x,-.259,.70),(.065,.033,.060),steel,bevel=.013))
join(body,'body',ship)
head = empty('head',(0,.04,1.08)); head.parent=ship
H = lambda x,y,z:(x,y+.04,z+1.08)
h = [tinted_organ(H(0,-.03,.027),(.326,.315,.323),True,(103,64,43),1,48,34),
     tinted_organ(H(0,.13,-.106),(.221,.205,.194),True,(137,86,53),8,32,22),
     tinted_organ(H(0,.225,-.118),(.190,.130,.117),False,(186,127,95),13,38,24),
     tinted_organ(H(0,.269,-.175),(.148,.096,.085),False,(172,113,87),18,32,20),
     tinted_organ(H(0,.287,-.027),(.082,.056,.064),False,(142,92,70),11,24,16)]
for sx in (-1,1):
    ear = tinted_organ(H(sx*.329,-.02,.012),(.105,.077,.133),True,(132,87,64),7*sx,28,20)
    ear.rotation_euler.y = -.19*sx; h.append(ear)
    cup = tinted_organ(H(sx*.349,.032,.011),(.073,.044,.10),False,(166,103,84),3,24,16)
    cup.rotation_euler.y = -.19*sx; h.append(cup)
    h.append(sphere(H(sx*.331,.061,.018),(.035,.019,.061),cartilage,seg=20,rings=14))
    h.append(tinted_organ(H(sx*.348,.055,-.061),(.052,.025,.050),False,(179,118,93),4,18,12))
    # Face mask and raised brow blend into the shorter cheek coat.
    h.append(tinted_organ(H(sx*.135,.190,.052),(.138,.112,.155),False,(189,135,106),2*sx,34,22))
    brow=tinted_organ(H(sx*.127,.213,.127),(.107,.074,.056),True,(111,68,47),3,25,15)
    brow.rotation_euler.y = sx*.19; h.append(brow)
    h.append(sphere(H(sx*.124,.276,.064),(.067,.039,.059),cartilage,seg=24,rings=16))
    h.append(sphere(H(sx*.124,.295,.065),(.055,.027,.044),eye,seg=24,rings=16))
    h.append(sphere(H(sx*.112,.314,.061),(.037,.014,.038),iris_brown,seg=20,rings=14))
    h.append(sphere(H(sx*.109,.327,.063),(.021,.008,.024),dark,seg=18,rings=10))
    h.append(sphere(H(sx*.112-.009,.333,.076),(.008,.005,.008),eye,seg=12,rings=8))
    nostril=sphere(H(sx*.039,.332,-.047),(.021,.009,.013),dark,seg=14,rings=10)
    nostril.rotation_euler.y = -sx*.27; h.append(nostril)
    corner=sphere(H(sx*.067,.345,-.143),(.050,.012,.011),cartilage,seg=20,rings=12)
    corner.rotation_euler.y = -sx*.19; h.append(corner)
    for j in range(3):
        h.append(sphere(H(sx*(.079+j*.020),.340-j*.010,-.101+j*.009),
                        (.004,.004,.004),cartilage,seg=8,rings=6))
h.append(sphere(H(0,.364,-.153),(.085,.012,.014),cartilage,seg=24,rings=14))
o = join(h,'headmesh',None)
o.data.transform(__import__('mathutils').Matrix.Translation((0,-.04,-1.08))); o.parent=head

for sx,nm in ((-1,'arm_l'),(1,'arm_r')):
    piv=empty(nm,(sx*.273,.04,.66)); piv.parent=ship
    up=sphere((sx*.057,.127,-.052),(.091,.184,.087),suit,seg=20,rings=15)
    cuff=torus((sx*.084,.245,-.071),.070,.022,fabric,rot=(math.pi/2,0,0),seg=16)
    hand=tinted_organ((sx*.093,.302,-.077),(.075,.093,.065),True,(114,72,49),6,20,14)
    thumb=tinted_organ((sx*.042,.322,-.051),(.032,.047,.034),False,(170,112,86),2,16,12)
    a=join([up,cuff,hand,thumb],nm+'mesh',None); a.parent=piv

dome = sphere((0,.08,.47),(.72,.83,1.00),glass,ship,seg=32,rings=20,cut=0.0); dome.name='dome'

# ---------------------------------------------------------------- asteroids (vertex coloured)
rockmat = mat('rock', (255, 255, 255), 0.92, 0.0, vcol=True)
for k in range(3):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    off = Vector((k * 11.3, k * 5.7, 2.1))
    craters = [(Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized(), random.uniform(0.28, 0.55)) for _ in range(6)]
    info = []
    for v in bm.verts:
        n = v.co.normalized()
        d = 1 + noise.noise(n * 1.3 + off) * 0.42 + noise.noise(n * 3.1 + off) * 0.16 + noise.noise(n * 7 + off) * 0.05
        pit = 0.0
        for cd, cr in craters:
            t = (n - cd).length / cr
            if t < 1: pit += (1 - t * t) * 0.17
            elif t < 1.3: pit -= (1.3 - t) * 0.12
        v.co = n * (d - pit)
        info.append((noise.noise(n * 2.4 + off * 2), pit, noise.noise(n * 2.0 + off * 3)))
    me = bpy.data.meshes.new(f'rock{k}'); bm.to_mesh(me); bm.free()
    col = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for i, (tone, pit, crack) in enumerate(info):
        r, g, b = 139 + tone * 67, 128 + tone * 58, 121 + tone * 51
        r, g, b = r * (1 - pit * 2.2), g * (1 - pit * 2.2), b * (1 - pit * 2.2)
        if abs(crack) < 0.037: r, g, b = 166, 133, 105
        col.data[i].color_srgb = (max(0, min(255, r)) / 255, max(0, min(255, g)) / 255, max(0, min(255, b)) / 255, 1)
    o = bpy.data.objects.new(f'rock{k}', me); bpy.context.collection.objects.link(o); finish(o, rockmat, smooth=False)

# ---------------------------------------------------------------- portal (stands upright, faces -Y)
gate = empty('gate')
gm = mat('gatemetal', (81, 97, 109), .44, .72)
ring = []
ring.append(torus((0, 0, 0), 3.2, 0.42, gm, rot=(math.pi / 2, 0, 0), seg=64, mseg=14))
ring.append(torus((0, -0.3, 0), 2.86, 0.11, cyan, rot=(math.pi / 2, 0, 0), seg=64))
ring.append(torus((0, 0.3, 0), 2.86, 0.11, cyan, rot=(math.pi / 2, 0, 0), seg=64))
ring.append(torus((0, 0, 0), 3.66, 0.065, gold, rot=(math.pi / 2, 0, 0), seg=64))
ring.append(torus((0,-.306,0),3.40,.048,navy,rot=(math.pi/2,0,0),seg=64))
ring.append(torus((0,-.295,0),3.07,.038,steel,rot=(math.pi/2,0,0),seg=64))
for i in range(8):
    a = i / 8 * math.tau + math.pi / 8
    ring.append(box((math.cos(a) * 3.34, 0, math.sin(a) * 3.34), (0.9, 1.05, 0.62), steel, rot=(0, -a + math.pi / 2, 0), bevel=0.14))
    ring.append(box((math.cos(a)*3.34,-.56,math.sin(a)*3.34),(.43,.055,.125),cyan,rot=(0,-a+math.pi/2,0),bevel=.022))
    for d in (-.087,.087):
        ring.append(cyl((math.cos(a+d)*3.33,-.513,math.sin(a+d)*3.33),.07,.08,navy,rot=(math.pi/2,0,0),seg=6))
join(ring, 'ring', gate)
iris = mat('iris', (58, 80, 160), 0.4, 0.6)
iris2 = mat('iris2', (100, 132, 220), 0.35, 0.6)
for i in range(6):
    a0, a1 = i / 6 * math.tau, (i + 1) / 6 * math.tau
    bm = bmesh.new()
    pts = [(0, 0)] + [(math.cos(a0 + (a1 - a0) * t / 4) * 2.82, math.sin(a0 + (a1 - a0) * t / 4) * 2.82) for t in range(5)]
    front = [bm.verts.new((x, -0.14 + (0.0 if i % 2 else 0.03), z)) for x, z in pts]
    bm.faces.new(front)
    r = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0.26, 0))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.inset_individual(bm, faces=list(bm.faces), thickness=0.07, depth=0.0)
    me = bpy.data.meshes.new(f'iris{i}'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(f'iris{i}', me); bpy.context.collection.objects.link(o); finish(o, iris2 if i % 2 else iris, gate, smooth=False)

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'models.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True)
print('WROTE', out, os.path.getsize(out))
