# Renders the cover of a blog article to src/content/blog/<slug>/cover.webp.
#
#   python3.13 -m venv .venv && .venv/bin/pip install bpy==5.3.1
#   .venv/bin/python scripts/art/render-blog-cover.py <slug> [width] [samples]
#
# Every cover is one idea from the article, built from plain shapes in a single-colour studio with
# one large soft light. Add a scene for a new article as another branch below, and check it first at
# width 540 and 24 samples. The full size takes a few minutes on a laptop.
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

slug = sys.argv[1]
width = int(sys.argv[2]) if len(sys.argv) > 2 else 1320
output = Path(__file__).resolve().parents[2] / 'src/content/blog' / slug / 'cover.webp'
if not output.parent.is_dir(): sys.exit(f'No article at {output.parent}')

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = int(sys.argv[3]) if len(sys.argv) > 3 else 40
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.cycles.caustics_refractive = sc.cycles.caustics_reflective = False
sc.render.resolution_x, sc.render.resolution_y = width, width * 2 // 3
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Punchy'

def lin(h):
    h=h.lstrip('#');v=[int(h[i:i+2],16)/255 for i in(0,2,4)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in v)+(1,)
def mat(h,r=.5,trans=0,metal=0,coat=0,bump=0,sss=0):
    m=bpy.data.materials.new('m');m.use_nodes=True;n=m.node_tree;b=n.nodes.get('Principled BSDF')
    if b is None:
        n.nodes.clear();b=n.nodes.new('ShaderNodeBsdfPrincipled');o=n.nodes.new('ShaderNodeOutputMaterial');n.links.new(b.outputs[0],o.inputs[0])
    b.inputs['Base Color'].default_value=lin(h);b.inputs['Roughness'].default_value=r;b.inputs['Metallic'].default_value=metal
    b.inputs['Transmission Weight'].default_value=trans;b.inputs['Coat Weight'].default_value=coat;b.inputs['Coat Roughness'].default_value=.08
    if sss: b.inputs['Subsurface Weight'].default_value=sss;b.inputs['Subsurface Radius'].default_value=(.3,.2,.15)
    if bump:
        t=n.nodes.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=220;t.inputs['Detail'].default_value=4;p=n.nodes.new('ShaderNodeBump');p.inputs['Strength'].default_value=bump;p.inputs['Distance'].default_value=.01
        n.links.new(t.outputs[0],p.inputs['Height']);n.links.new(p.outputs[0],b.inputs['Normal'])
    return m
def fin(o,m,bev=0,seg=6,smooth=True):
    o.data.materials.clear();o.data.materials.append(m)
    if bev: x=o.modifiers.new('b','BEVEL');x.width=bev;x.segments=seg;x.limit_method='ANGLE'
    if smooth:
        for p in o.data.polygons:p.use_smooth=True
        if bev: o.modifiers.new('w','WEIGHTED_NORMAL')
    return o
def box(l,s,m,bev=.06,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=l,rotation=rot);o=bpy.context.object;o.scale=s;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);return fin(o,m,bev)
def ball(l,r,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=r,location=l);return fin(bpy.context.object,m)
def cyl(l,r,h,m,bev=.05,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=r,depth=h,location=l,rotation=rot);return fin(bpy.context.object,m,bev)
def cyc(h,y=6,r=.75):
    v=[];n=24;R=3
    prof=[(-30,0)]+[(y-R+R*math.sin(a),R-R*math.cos(a)) for a in [i/n*math.pi/2 for i in range(n+1)]]+[(y,30)]
    for (a,b) in prof: v+=[(-40,a,b),(40,a,b)]
    f=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(prof)-1)]
    me=bpy.data.meshes.new('c');me.from_pydata(v,[],f);o=bpy.data.objects.new('c',me);sc.collection.objects.link(o);return fin(o,mat(h,r))
def area(l,t,size,e,col='#ffffff',sy=None):
    d=bpy.data.lights.new('a','AREA');d.energy=e;d.size=size;d.color=lin(col)[:3]
    if sy: d.shape='RECTANGLE';d.size_y=sy
    o=bpy.data.objects.new('a',d);o.location=l;o.rotation_euler=(Vector(t)-Vector(l)).to_track_quat('-Z','Y').to_euler();sc.collection.objects.link(o)
def cam(l,t,f=70,fst=None):
    d=bpy.data.cameras.new('c');d.lens=f;o=bpy.data.objects.new('c',d);o.location=l;o.rotation_euler=(Vector(t)-Vector(l)).to_track_quat('-Z','Y').to_euler();sc.collection.objects.link(o);sc.camera=o
    if fst: d.dof.use_dof=True;d.dof.focus_distance=(Vector(t)-Vector(l)).length;d.dof.aperture_fstop=fst
def world(h,s):
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;b=w.node_tree.nodes.get('Background')
    if b is None:
        b=w.node_tree.nodes.new('ShaderNodeBackground');o=w.node_tree.nodes.new('ShaderNodeOutputWorld');w.node_tree.links.new(b.outputs[0],o.inputs[0])
    b.inputs[0].default_value=lin(h);b.inputs[1].default_value=s
def brighten(): sc.view_settings.gamma=1.16;sc.view_settings.exposure=.08
def cut(o,k):
    m=o.modifiers.new('x','BOOLEAN');m.object=k;m.operation='DIFFERENCE';m.solver='EXACT';k.hide_render=True;o.modifiers.move(len(o.modifiers)-1,0)
random.seed(4)
if slug=='s3-cloudfront-private-bucket':   # one wall, one opening, one thing passes
    world('#3f63d8',.35);cyc('#1c3fc4',9)
    wall=mat('#2449d6',.55,bump=.12)
    w=box((0,0,3),(14,1.3,9),wall,.05)
    bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=1.22,depth=4,location=(.95,0,1.72),rotation=(math.pi/2,0,0));cut(w,bpy.context.object)
    box((.95,-1.4,.24),(.62,7.4,.48),mat('#f3f5fb',.35),.05)
    ball((.95,-1.75,1.12),.64,mat('#ff5a36',.22,coat=.6))
    ball((.95,2.3,1.12),.64,mat('#ff5a36',.22,coat=.6))
    area((-5,-7,8),(1,0,1),3.2,1500);area((3,5,6),(1,1.5,1),3,1300,'#ffd9c4');area((7,-6,3),(1,0,1),4,180,'#b9c8ff')
    cam((-3.6,-10.2,3.3),(.15,0,1.75),58)
elif slug=='nextjs-static-export-cloudflare-pages':   # sheets leaving a stack
    brighten();world('#ffffff',.55);cyc('#f4f1ea',7)
    N=34
    for i in range(N):
        t=i/(N-1);h=.055+i*.105;col='#ffffff' if i!=21 else '#2f5bff'
        a=(t**1.7)*1.15
        box((.1+math.sin(a)*1.0,0,h),(3.5,2.5,.062),mat(col,.42 if i!=21 else .3),.028,(0,0,a*.95))
    area((-6,-3,7),(0,0,1.5),2.2,1500);area((6,-5,5),(0,0,1.5),5,150,'#cfdcff')
    cam((-5.8,-9.6,5.1),(.35,0,1.72),62)
elif slug=='lambda-cold-start':   # the first one is still cold
    world('#ffc7a6',.6);cyc('#ff9a63',7,.8)
    cols=['#e4f3ff','#ffe3d0','#ffc29b','#ffa06a','#ff7d3d','#f55f1c','#e44508']
    for i,h in enumerate(cols):
        x=-3.6+i*1.2;H=1.15+i*.36
        cyl((x,0,H/2),.46,H,mat(h,.1,trans=.95) if i==0 else mat(h,.3,coat=.35),.44)
    area((-6,-5,7),(0,0,1),2.6,1700);area((6,-5,5),(0,0,1),4,420,'#ffe9da')
    cam((-3.9,-12.6,3.6),(-.2,0,1.5),50)
elif slug=='dynamodb-keys':  # one row, lifted by its key
    world('#9fd6bd',.4);cyc('#0f7a57',9)
    a=mat('#1b9169',.42,coat=.15);b=mat('#f4efe2',.3,coat=.3);y2=mat('#ffc83d',.25,coat=.5)
    for i in range(9):
        for j in range(8):
            hit=j==3;x=(i-4)*1.02;y=(j-3.5)*1.02;h=1.75 if hit else .55+.1*random.random()
            box((x,y,h/2),(.92,.92,h),(y2 if i==2 else b) if hit else a,.09)
    area((-7,-4,8),(0,0,0),2.4,1500);area((5,-8,6),(0,0,0),5,260,'#dfffee')
    cam((-6.4,-8.8,7.4),(.1,-.2,.62),62)
elif slug=='decide-before-ai':  # one shape chosen by hand, a field of identical ones
    world('#d9d4f2',.45);cyc('#c9c1ee',12,.7)
    m=mat('#efecfb',.38,coat=.2)
    for i in range(-9,10):
        for j in range(-5,11):
            x=i*.98+(.49 if j%2 else 0);y=j*.86
            if (x-1.05)**2+(y+.9)**2<1.75: continue
            ball((x,y,.4),.4,m)
    box((1.05,-.9,.86),(1.45,1.45,1.45),mat('#1d1740',.28,coat=.5),.07,(0,0,.5))
    area((-6,-2,7),(1,0,0),2,1300);area((6,-8,6),(1,0,0),5,230)
    cam((-1.6,-10.6,5.6),(.45,-.1,.45),62,None)
elif slug=='order-of-asking-ai':  # steps, taken in order
    brighten();world('#fff0c4',.75);cyc('#ffd042',8,.75)
    st=mat('#ffd95e',.5,bump=.06)
    for i in range(6): box((-3.1+i*1.2,0,(i+1)*.24),(1.2,3.0,(i+1)*.48),st,.03)
    ball((-1.95,-.5,.96+.42),.42,mat('#16202e',.2,coat=.6))
    arch=box((2.95,.1,3.63),(.5,2.2,1.5),mat('#fffaf0',.45),.04)
    bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=.52,depth=3,location=(2.95,.1,3.55),rotation=(0,math.pi/2,0));cut(arch,bpy.context.object)
    area((-7,-5,8),(0,0,1),2.4,2300);area((5,-8,4),(0,0,2),5,420)
    cam((-7.2,-11.2,5.4),(.15,0,2.05),50)
elif slug=='cloudfront-cost':  # weights set out before anything is spent
    world('#bfe9ea',.55);cyc('#5cc3c6',7,.75)
    for i,n in enumerate([1,2,4,7,11]):
        for k in range(n):
            cyl((-3.3+i*1.62+(random.random()-.5)*.07,(random.random()-.5)*.07,.11+k*.225),.68,.21,mat('#f2a03d' if (i==4 and k==10) else ('#fbf7ec' if k%2==0 else '#17808a'),.35,coat=.25),.045)
    area((-6,-5,7),(0,0,1),2.4,1700);area((6,-6,5),(0,0,1),5,380)
    cam((-4.6,-12,4.6),(0,0,1.15),56)
else: sys.exit(f'Add a scene for "{slug}"')

sc.render.image_settings.file_format = 'WEBP'
sc.render.image_settings.quality = 94
sc.render.filepath = str(output)
bpy.ops.render.render(write_still=True)
