"""Write ribbon.glb: a skinned, morphing 160x160 vertex ribbon for the glTF benchmark.

Three joints bend the ribbon along Y, a POSITION morph target ripples it, and one
animation drives the two upper joint rotations (LINEAR, 9 keys), the root
translation (STEP) and the morph weight (LINEAR) over two seconds.
"""
import json, math, struct, sys
from pathlib import Path

W = H = 160
pos, nrm, uv, joints, weights, morph = [], [], [], [], [], []
for j in range(H):
    y = 4.0 * j / (H - 1)
    for i in range(W):
        x = 2.0 * i / (W - 1) - 1.0
        pos += [x, y, 0.0]
        nrm += [0.0, 0.0, 1.0]
        uv += [i / (W - 1), 1.0 - j / (H - 1)]
        t = y / 4.0
        # Blend the three joints by height.
        w0 = max(0.0, 1.0 - 2.0 * t)
        w2 = max(0.0, 2.0 * t - 1.0)
        w1 = 1.0 - w0 - w2
        joints += [0, 1, 2, 0]
        weights += [w0, w1, w2, 0.0]
        morph += [0.0, 0.0, 0.25 * math.sin(6.0 * x) * t]
idx = []
for j in range(H - 1):
    for i in range(W - 1):
        a = j * W + i
        b, c, d = a + 1, a + W, a + W + 1
        idx += [a, b, d, a, d, c]


def mat_t(ty):
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, ty, 0, 1]


ibm = mat_t(0.0) + mat_t(-1.5) + mat_t(-3.0)
times = [2.0 * k / 8 for k in range(9)]
rot1, rot2 = [], []
for k in range(9):
    a = 0.35 * math.sin(math.pi * k / 4)
    rot1 += [math.sin(a / 2), 0.0, 0.0, math.cos(a / 2)]
    b = -0.5 * math.sin(math.pi * k / 4)
    rot2 += [0.0, 0.0, math.sin(b / 2), math.cos(b / 2)]
stimes = [0.0, 1.0]
trans = [0.0, 0.0, 0.0, 0.25, 0.0, 0.0]
mweights = [0.5 - 0.5 * math.cos(math.pi * k / 4) for k in range(9)]

blobs = []  # (bytes, componentType, count, type, target)
def add(fmt, values, ctype, count, typ, target=None):
    blobs.append((struct.pack("<%d%s" % (len(values), fmt), *values), ctype, count, typ, target))
    return len(blobs) - 1

n = W * H
A_POS = add("f", pos, 5126, n, "VEC3", 34962)
A_NRM = add("f", nrm, 5126, n, "VEC3", 34962)
A_UV = add("f", uv, 5126, n, "VEC2", 34962)
A_J = add("H", joints, 5123, n, "VEC4", 34962)
A_W = add("f", weights, 5126, n, "VEC4", 34962)
A_M = add("f", morph, 5126, n, "VEC3", 34962)
A_I = add("H", idx, 5123, len(idx), "SCALAR", 34963)
A_IBM = add("f", ibm, 5126, 3, "MAT4")
A_T = add("f", times, 5126, 9, "SCALAR")
A_R1 = add("f", rot1, 5126, 9, "VEC4")
A_R2 = add("f", rot2, 5126, 9, "VEC4")
A_ST = add("f", stimes, 5126, 2, "SCALAR")
A_TR = add("f", trans, 5126, 2, "VEC3")
A_MW = add("f", mweights, 5126, 9, "SCALAR")

bin_data = b""
views, accessors = [], []
for k, (data, ctype, count, typ, target) in enumerate(blobs):
    while len(bin_data) % 4:
        bin_data += b"\0"
    view = {"buffer": 0, "byteOffset": len(bin_data), "byteLength": len(data)}
    if target:
        view["target"] = target
    views.append(view)
    acc = {"bufferView": k, "componentType": ctype, "count": count, "type": typ}
    if k == A_POS:
        acc["min"] = [-1.0, 0.0, 0.0]
        acc["max"] = [1.0, 4.0, 0.0]
    accessors.append(acc)
    bin_data += data
while len(bin_data) % 4:
    bin_data += b"\0"

doc = {
    "asset": {"version": "2.0", "generator": "silk-modules gfx bench"},
    "scene": 0,
    "scenes": [{"nodes": [0, 1]}],
    "nodes": [
        {"mesh": 0, "skin": 0},
        {"name": "root", "children": [2]},
        {"name": "mid", "translation": [0.0, 1.5, 0.0], "children": [3]},
        {"name": "tip", "translation": [0.0, 1.5, 0.0]},
    ],
    "skins": [{"joints": [1, 2, 3], "inverseBindMatrices": A_IBM}],
    "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [0.9, 0.4, 0.2, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.5}}],
    "meshes": [{"weights": [0.0], "primitives": [{
        "attributes": {"POSITION": A_POS, "NORMAL": A_NRM, "TEXCOORD_0": A_UV, "JOINTS_0": A_J, "WEIGHTS_0": A_W},
        "indices": A_I, "material": 0, "targets": [{"POSITION": A_M}]}]}],
    "animations": [{
        "samplers": [
            {"input": A_T, "output": A_R1, "interpolation": "LINEAR"},
            {"input": A_T, "output": A_R2, "interpolation": "LINEAR"},
            {"input": A_ST, "output": A_TR, "interpolation": "STEP"},
            {"input": A_T, "output": A_MW, "interpolation": "LINEAR"},
        ],
        "channels": [
            {"sampler": 0, "target": {"node": 2, "path": "rotation"}},
            {"sampler": 1, "target": {"node": 3, "path": "rotation"}},
            {"sampler": 2, "target": {"node": 1, "path": "translation"}},
            {"sampler": 3, "target": {"node": 0, "path": "weights"}},
        ],
    }],
    "buffers": [{"byteLength": len(bin_data)}],
    "bufferViews": views,
    "accessors": accessors,
}
js = json.dumps(doc, separators=(",", ":")).encode()
while len(js) % 4:
    js += b" "
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_data))
out += struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(bin_data), 0x004E4942) + bin_data
Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "fixtures/ribbon.glb").write_bytes(out)
