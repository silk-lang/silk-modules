# Writes rod.gltf: a rod on two bones with three clips and one morph target, for model_tests.silk.
import base64, json, math, struct

views, accessors, data = [], [], b""


def put(values, kind, shape, fmt, extra=None):
    global data
    raw = struct.pack("<%d%s" % (len(values), fmt), *values)
    views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(raw)})
    data += raw + b"\0" * (-len(raw) % 4)
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[shape]
    accessors.append({"bufferView": len(views) - 1, "componentType": kind, "count": len(values) // width, "type": shape, **(extra or {})})
    return len(accessors) - 1


points, normals, joints, weights, indices, fat = [], [], [], [], [], []
rows = 21
for side in range(4):
    turn = side * math.pi / 2
    n = (math.cos(turn), 0, math.sin(turn))
    t = (-n[2], 0, n[0])
    base = len(points) // 3
    for r in range(rows):
        y = 2 * r / (rows - 1)
        upper = min(max((y - 0.8) / 0.4, 0), 1)
        for e in (-0.1, 0.1):
            points += [n[0] * 0.1 + t[0] * e, y, n[2] * 0.1 + t[2] * e]
            normals += n
            joints += [0, 1, 0, 0]
            weights += [1 - upper, upper, 0, 0]
            fat += [points[-3] * 3, 0, points[-1] * 3]
    for r in range(rows - 1):
        a = base + r * 2
        indices += [a, a + 2, a + 1, a + 1, a + 2, a + 3]


def shift(y):
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -y, 0, 1]


FLOAT, SHORT, BYTE = 5126, 5123, 5121
half = math.sqrt(0.5)
low = [min(points[i::3]) for i in range(3)]
high = [max(points[i::3]) for i in range(3)]
position = put(points, FLOAT, "VEC3", "f", {"min": low, "max": high})
normal = put(normals, FLOAT, "VEC3", "f")
joint = put(joints, BYTE, "VEC4", "B")
weight = put(weights, FLOAT, "VEC4", "f")
index = put(indices, SHORT, "SCALAR", "H")
target = put(fat, FLOAT, "VEC3", "f", {"min": [min(fat[i::3]) for i in range(3)], "max": [max(fat[i::3]) for i in range(3)]})
inverse = put(shift(0) + shift(1), FLOAT, "MAT4", "f")
times = put([0, 1], FLOAT, "SCALAR", "f", {"min": [0], "max": [1]})
bend = put([0, 0, 0, 1, 0, 0, half, half], FLOAT, "VEC4", "f")
walk = put([0, 0, 0, 2, 0, 0], FLOAT, "VEC3", "f")
swell = put([0, 1], FLOAT, "SCALAR", "f")


def clip(name, output, node, path):
    return {"name": name, "samplers": [{"input": times, "output": output}], "channels": [{"sampler": 0, "target": {"node": node, "path": path}}]}


model = {
    "asset": {"version": "2.0"},
    "scene": 0,
    "scenes": [{"nodes": [0]}],
    "nodes": [
        {"name": "Rod", "children": [1, 2]},
        {"name": "Skin", "mesh": 0, "skin": 0},
        {"name": "Lower", "children": [3]},
        {"name": "Upper", "translation": [0, 1, 0], "children": [4]},
        {"name": "Tip", "translation": [0, 1, 0]},
    ],
    "meshes": [{"primitives": [{"attributes": {"POSITION": position, "NORMAL": normal, "JOINTS_0": joint, "WEIGHTS_0": weight}, "indices": index,
        "material": 0, "targets": [{"POSITION": target}]}], "weights": [0], "extras": {"targetNames": ["fat"]}}],
    "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [0.8, 0.1, 0.05, 1], "metallicFactor": 0, "roughnessFactor": 0.4}}],
    "skins": [{"joints": [2, 3], "inverseBindMatrices": inverse}],
    "animations": [clip("Bend", bend, 3, "rotation"), clip("Walk", walk, 2, "translation"), clip("Swell", swell, 1, "weights")],
    "bufferViews": views,
    "accessors": accessors,
    "buffers": [{"byteLength": len(data), "uri": "data:application/octet-stream;base64," + base64.b64encode(data).decode()}],
}
with open("rod.gltf", "w") as file:
    json.dump(model, file)
