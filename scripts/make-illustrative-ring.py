"""Generate public/models/illustrative-ring.glb — a GENERIC solitaire ring shape.
It is not a model of any real piece or brand design; the UI labels it
"Illustrative model — not a scan of this piece". Deterministic, no inputs."""
import json, math, struct, sys

def torus(R=1.0, r=0.12, seg=96, side=24):
    pos, nrm, idx = [], [], []
    for i in range(seg + 1):
        u = 2 * math.pi * i / seg
        for j in range(side + 1):
            v = 2 * math.pi * j / side
            # band lies in XY plane, axis = Z; flatten slightly (comfort fit)
            cx, cy = R * math.cos(u), R * math.sin(u)
            nx, ny, nz = math.cos(v) * math.cos(u), math.cos(v) * math.sin(u), math.sin(v)
            pos += [cx + r * nx, cy + r * ny, r * 1.6 * nz]
            l = math.sqrt(nx*nx + ny*ny + (nz/1.6)**2)
            nrm += [nx/l, ny/l, (nz/1.6)/l]
    for i in range(seg):
        for j in range(side):
            a = i * (side + 1) + j; b = a + side + 1
            idx += [a, b, a + 1, b, b + 1, a + 1]
    return pos, nrm, idx

def gem(cy=1.38, crown=0.18, pav=0.32, rad=0.30, facets=16):
    pos, nrm, idx = [], [], []
    top = (0, cy + crown, 0); table_r = rad * 0.55
    girdle = [(rad*math.cos(2*math.pi*k/facets), cy, rad*math.sin(2*math.pi*k/facets)) for k in range(facets)]
    table = [(table_r*math.cos(2*math.pi*(k+.5)/facets), cy+crown, table_r*math.sin(2*math.pi*(k+.5)/facets)) for k in range(facets)]
    culet = (0, cy - pav, 0)
    def tri(a, b, c):
        ux, uy, uz = b[0]-a[0], b[1]-a[1], b[2]-a[2]
        vx, vy, vz = c[0]-a[0], c[1]-a[1], c[2]-a[2]
        n = (uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx); l = math.sqrt(sum(t*t for t in n)) or 1
        base = len(pos)//3
        for p in (a, b, c): pos.extend(p); nrm.extend([t/l for t in n])
        idx.extend([base, base+1, base+2])
    for k in range(facets):
        g0, g1 = girdle[k], girdle[(k+1) % facets]
        t0, tm1 = table[k], table[k-1]
        tri(g0, culet, g1)            # pavilion
        tri(g0, g1, t0)               # crown
        tri(g0, t0, tm1)
        tri(t0, top, tm1) if False else tri(tm1, t0, top)  # table fan
    return pos, nrm, idx

def prongs(cy=1.38, rad=0.30, n=4):
    pos, nrm, idx = [], [], []
    for k in range(n):
        a = 2*math.pi*(k+.5)/n
        x, z = rad*1.02*math.cos(a), rad*1.02*math.sin(a)
        p, q, i = cylinder((x*0.7, 1.02, z*0.7), (x, cy+0.12, z), 0.035)
        base = len(pos)//3; pos += p; nrm += q; idx += [t+base for t in i]
    return pos, nrm, idx

def cylinder(a, b, r, seg=10):
    pos, nrm, idx = [], [], []
    d = [b[t]-a[t] for t in range(3)]; L = math.sqrt(sum(t*t for t in d)); d = [t/L for t in d]
    up = [0,0,1] if abs(d[2]) < .9 else [1,0,0]
    u = [d[1]*up[2]-d[2]*up[1], d[2]*up[0]-d[0]*up[2], d[0]*up[1]-d[1]*up[0]]; ul = math.sqrt(sum(t*t for t in u)); u=[t/ul for t in u]
    v = [d[1]*u[2]-d[2]*u[1], d[2]*u[0]-d[0]*u[2], d[0]*u[1]-d[1]*u[0]]
    for end in (a, b):
        for s in range(seg+1):
            t = 2*math.pi*s/seg; n = [math.cos(t)*u[i]+math.sin(t)*v[i] for i in range(3)]
            pos += [end[i]+r*n[i] for i in range(3)]; nrm += n
    for s in range(seg):
        a0, a1, b0, b1 = s, s+1, s+seg+1, s+seg+2
        idx += [a0, b0, a1, a1, b0, b1]
    return pos, nrm, idx

meshes = [("band", torus(), 0), ("prongs", prongs(), 0), ("stone", gem(), 1)]
buf = bytearray(); views=[]; accessors=[]; gltf_meshes=[]; nodes=[]
def add(data, fmt, target):
    global buf
    while len(buf) % 4: buf.append(0)
    off = len(buf); raw = struct.pack("<%d%s" % (len(data), fmt), *data); buf += raw
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target}); return len(views)-1
for name, (p, n, i), mat in meshes:
    pv = add(p, "f", 34962); nv = add(n, "f", 34962); iv = add(i, "I", 34963)
    xs, ys, zs = p[0::3], p[1::3], p[2::3]
    accessors += [
        {"bufferView": pv, "componentType": 5126, "count": len(p)//3, "type": "VEC3", "min": [min(xs),min(ys),min(zs)], "max": [max(xs),max(ys),max(zs)]},
        {"bufferView": nv, "componentType": 5126, "count": len(n)//3, "type": "VEC3"},
        {"bufferView": iv, "componentType": 5125, "count": len(i), "type": "SCALAR"},
    ]
    a = len(accessors)-3
    gltf_meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": a, "NORMAL": a+1}, "indices": a+2, "material": mat}]})
    nodes.append({"mesh": len(gltf_meshes)-1, "name": name})
while len(buf) % 4: buf.append(0)
doc = {
  "asset": {"version": "2.0", "generator": "goharon make-illustrative-ring.py", "copyright": "Goharon house — generic illustrative shape, not a real piece"},
  "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gltf_meshes,
  "materials": [
    {"name": "Yellow gold (illustrative)", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 0.78, 0.38, 1], "metallicFactor": 1.0, "roughnessFactor": 0.18}},
    {"name": "Clear stone (illustrative)", "pbrMetallicRoughness": {"baseColorFactor": [0.92, 0.96, 1.0, 1], "metallicFactor": 0.0, "roughnessFactor": 0.02}},
  ],
  "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buf)}],
}
js = json.dumps(doc, separators=(",", ":")).encode()
while len(js) % 4: js += b" "
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(buf))
out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(buf), 0x004E4942) + bytes(buf)
open(sys.argv[1], "wb").write(out)
print(len(out), "bytes")
