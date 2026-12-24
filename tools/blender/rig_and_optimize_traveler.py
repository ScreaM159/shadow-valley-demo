"""
Blender 5.3.0 Processing, Decimation, Song-Ink Texture Grading, Humanoid Auto-Rigging,
and 60 FPS Loop Animation Baking for 《影谷长卷》(Shadow Valley) Protagonist:
  Input (read-only):  assets/models/traveler_3d_raw.glb  (Tripo, 404,724 tris, static A-Pose)
  Output:             assets/models/opt/traveler_rigged.glb
                      - 14k~22k tris, 1024px PBR textures, < 2.5 MB
                      - Height normalized to 1.72 m, boots grounded at Y=0, front +Z (glTF)
                      - Song pine-soot damp-ink cloth toning & matte linen roughness calibration
                      - Full Humanoid Armature (Hips/Spine/Chest/Neck/Head, UpperArm/Forearm/Hand L/R,
                        HandLanternSocket on right hand, Thigh/Shin/Foot/Toe L/R + Cloak drape bones)
                      - Baked 60 FPS seamless loop animations: `Idle` & `Walk`
"""

from __future__ import annotations
import json
import math
import os
import shutil
import subprocess
import tempfile
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "traveler_3d_raw.glb")
DST_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "opt", "traveler_rigged.glb")
METRICS_JSON = os.path.join(tempfile.gettempdir(), "shadow_valley_traveler_rig_metrics.json")

TARGET_HEIGHT_M = 1.72
TARGET_TRIS = 18200
MIN_TRIS = 14000
MAX_TRIS = 22000
MAX_MB = 2.5
TEX_SIZE = 1024
JPEG_QUALITY = 85


def count_tris_verts(obj: bpy.types.Object) -> tuple[int, int]:
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    m = ev.to_mesh()
    m.calc_loop_triangles()
    t, v = len(m.loop_triangles), len(m.vertices)
    ev.to_mesh_clear()
    return t, v


def extract_face_shadow_uv_polys(obj: bpy.types.Object) -> list[dict]:
    """
    Identify all mesh triangles belonging to the recessed face & inner hood cavity in exact 3D space
    (Blender Z-up, 1.72m tall, character faces -Y) and emit BOTH their UV coordinates AND exact
    per-vertex 3D coordinates `(x, y, z)` so Pillow rasterizes a silky-smooth per-pixel barycentric
    shadow gradient across the face with ZERO faceted triangle artifacts!
    """
    mesh = obj.data
    if not mesh.uv_layers:
        return []
    uv_layer = mesh.uv_layers.active.data
    mesh.calc_loop_triangles()

    polys = []
    for tri in mesh.loop_triangles:
        vs = [mesh.vertices[vi].co for vi in tri.vertices]
        c = (vs[0] + vs[1] + vs[2]) / 3.0

        # Strictly target ONLY the recessed forward-facing inner face surface (`tri.normal.y < -0.55`)
        # so ZERO outer hood cloth exterior triangles are ever darkened!
        in_cavity = (
            abs(c.x) < 0.068
            and 1.412 <= c.z <= 1.615
            and -0.108 <= c.y <= -0.025
            and tri.normal.y < -0.55
        )
        if not in_cavity:
            continue

        uvs = [[round(float(uv_layer[li].uv.x), 5), round(float(uv_layer[li].uv.y), 5)] for li in tri.loops]
        pts3 = [[round(float(v.x), 4), round(float(v.y), 4), round(float(v.z), 4)] for v in vs]
        polys.append({
            "uv": uvs,
            "p3": pts3,
            "roof": False,
        })
    return polys


def tone_and_resize_textures(
    max_dim: int,
    jpeg_quality: int,
    face_uv_polys: list[dict] | None = None,
) -> tuple[list[dict], str]:
    """
    Downscale Tripo 2048px basecolor/normal/rm textures to 1024px using Pillow LANCZOS,
    and gently grade:
      - basecolor -> richer Song pine-soot damp-ink cloth + deep matte hood shadow over upper face
                     (forehead/eyes/upper nose completely hidden in #0c0e11 pine-soot shadow;
                     calm lower nose-tip & chin softly revealed in warm Xuan terracotta-ivory!)
      - rm        -> matte woven cloth roughness (>= 0.80), ultra-matte hood/face shadow (>= 0.97)
      - normal    -> crisp 4:4:4 JPEG
    """
    tmp_dir = tempfile.mkdtemp(prefix="sv_trav_tex_")
    old_to_new: dict[bpy.types.Image, bpy.types.Image] = {}
    info = []

    polys_json_path = os.path.join(tmp_dir, "face_uv_polys.json")
    with open(polys_json_path, "w", encoding="utf-8") as f:
        json.dump(face_uv_polys or [], f)

    base_images: set[bpy.types.Image] = set()
    rm_images: set[bpy.types.Image] = set()
    normal_images: set[bpy.types.Image] = set()

    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for link in mat.node_tree.links:
            if link.to_node.type == 'BSDF_PRINCIPLED' and link.to_socket.name == 'Base Color':
                if link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                    base_images.add(link.from_node.image)
            elif link.to_node.type == 'NORMAL_MAP':
                if link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                    normal_images.add(link.from_node.image)
            elif link.to_node.type == 'SEPARATE_COLOR':
                if link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                    rm_images.add(link.from_node.image)

    pil_script = r"""
import json, sys
from PIL import Image, ImageDraw, ImageFilter

src, dst, w, h, q, sub, mode, polys_path = (
    sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]),
    int(sys.argv[5]), int(sys.argv[6]), sys.argv[7], sys.argv[8]
)
im = Image.open(src).convert('RGB').resize((w, h), Image.Resampling.LANCZOS)
polys = json.load(open(polys_path, 'r', encoding='utf-8'))

# Build smooth per-pixel barycentric UV-space face-shadow & exposed-jaw masks
# (Evaluates exact interpolated 3D (x, y, z) at EVERY texel inside every face triangle -> ZERO facet seams!)
shadow_mask = Image.new('L', (w, h), 0)
jaw_mask = Image.new('L', (w, h), 0)
if polys and mode in ('basecolor', 'rm', 'normal'):
    sh_buf = shadow_mask.load()
    jw_buf = jaw_mask.load()

    def smoothstep(e0, e1, val):
        t = max(0.0, min(1.0, (val - e0) / max(1e-6, e1 - e0)))
        return t * t * (3.0 - 2.0 * t)

    for p in polys:
        (u0, v0), (u1, v1), (u2, v2) = p['uv']
        p0, p1, p2 = p['p3']
        x0, y0 = u0 * (w - 1), (1.0 - v0) * (h - 1)
        x1, y1 = u1 * (w - 1), (1.0 - v1) * (h - 1)
        x2, y2 = u2 * (w - 1), (1.0 - v2) * (h - 1)

        min_x = max(0, int(min(x0, x1, x2)) - 2)
        max_x = min(w - 1, int(max(x0, x1, x2)) + 2)
        min_y = max(0, int(min(y0, y1, y2)) - 2)
        max_y = min(h - 1, int(max(y0, y1, y2)) + 2)

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        is_roof = p.get('roof', False)

        # Handle ultra-thin UV triangles (Tripo micro-islands) directly by painting their 2px bounding box
        if abs(denom) < 1e-4:
            cz = (p0[2] + p1[2] + p2[2]) / 3.0
            cx = (p0[0] + p1[0] + p2[0]) / 3.0
            cy = (p0[1] + p1[1] + p2[1]) / 3.0
            arc_z = cz + (cx * cx) * 9.0
            sh_val = 1.0 if is_roof else min(1.0, max(smoothstep(1.452, 1.486, arc_z), smoothstep(0.036, 0.064, abs(cx)) * 0.90))
            sv = int(round(sh_val * 255))
            for py in range(min_y, max_y + 1):
                for px_i in range(min_x, max_x + 1):
                    if sv > sh_buf[px_i, py]:
                        sh_buf[px_i, py] = sv
            continue

        inv_d = 1.0 / denom
        for py in range(min_y, max_y + 1):
            for px_i in range(min_x, max_x + 1):
                w0 = ((y1 - y2) * (px_i - x2) + (x2 - x1) * (py - y2)) * inv_d
                w1 = ((y2 - y0) * (px_i - x2) + (x0 - x2) * (py - y2)) * inv_d
                w2 = 1.0 - w0 - w1
                # Generous UV gutter padding prevents JPEG/mipmap bright-seam bleed on tiny Tripo UV islands!
                if w0 >= -0.35 and w1 >= -0.35 and w2 >= -0.35:
                    cw0 = max(0.0, w0); cw1 = max(0.0, w1); cw2 = max(0.0, w2)
                    cs = cw0 + cw1 + cw2
                    if cs < 1e-6:
                        cw0 = cw1 = cw2 = 1.0 / 3.0
                    else:
                        cw0 /= cs; cw1 /= cs; cw2 /= cs
                    wx = cw0 * p0[0] + cw1 * p1[0] + cw2 * p2[0]
                    wy = cw0 * p0[1] + cw1 * p1[1] + cw2 * p2[1]
                    wz = cw0 * p0[2] + cw1 * p1[2] + cw2 * p2[2]

                    # Curved hood shadow arc: silky per-pixel barycentric transition (NO blur dilution!)
                    arc_z = wz + (wx * wx) * 9.0
                    s_vert = smoothstep(1.452, 1.486, arc_z)
                    s_side = smoothstep(0.036, 0.064, abs(wx)) * 0.90
                    s_depth = smoothstep(-0.088, -0.050, wy) * 0.72
                    sh_val = 1.0 if is_roof else min(1.0, max(s_vert, s_side, s_depth))

                    sv = int(round(sh_val * 255))
                    if sv > sh_buf[px_i, py]:
                        sh_buf[px_i, py] = sv

                    if not is_roof and wz < 1.468 and abs(wx) < 0.054:
                        jv = int(round((1.0 - smoothstep(1.450, 1.468, arc_z)) * 255))
                        if jv > jw_buf[px_i, py]:
                            jw_buf[px_i, py] = jv

    # Dilate 1px cleanly into UV island gutters (MaxFilter(3)) WITHOUT ever diluting interior 255 values!
    shadow_mask = shadow_mask.filter(ImageFilter.MaxFilter(3))
    jaw_mask = jaw_mask.filter(ImageFilter.MaxFilter(3))

sh_px = shadow_mask.load()
jw_px = jaw_mask.load()

if mode == 'basecolor':
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            sh = sh_px[x, y] / 255.0
            jw = jw_px[x, y] / 255.0
            warmth = (r - b) + 0.35 * (r - g)
            if warmth > 16 and r > 90:
                # Warm Xuan-ivory skin/hands tone
                nr = r * 0.94
                ng = g * 0.90
                nb = b * 0.85
            else:
                # Deepen pale grey cloth toward Song pine-soot damp ink
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                t = lum / 255.0
                scale = 0.60 + 0.14 * (1.0 - t)
                nr = max(14.0, r * scale * 0.94)
                ng = max(16.0, g * scale * 0.98)
                nb = max(18.0, b * scale * 1.04)

            # Subtle warm terracotta-ivory lift on exposed lower jaw/chin so it catches warm lantern/sun light calmly
            if jw > 0.02 and sh < 0.65:
                lift = jw * (1.0 - sh) * 0.48
                nr = nr * (1.0 - lift) + 202.0 * lift
                ng = ng * (1.0 - lift) + 174.0 * lift
                nb = nb * (1.0 - lift) + 148.0 * lift

            # Deep matte Song pine-soot shadow across upper face (forehead, eyes, upper nose bridge) -> #07080b
            if sh > 0.01:
                sh_c = min(1.0, sh ** 0.72)
                nr = nr * (1.0 - sh_c) + 7.0 * sh_c
                ng = ng * (1.0 - sh_c) + 8.0 * sh_c
                nb = nb * (1.0 - sh_c) + 11.0 * sh_c

            px[x, y] = (int(max(0, min(255, nr))), int(max(0, min(255, ng))), int(max(0, min(255, nb))))
elif mode == 'rm':
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            sh = sh_px[x, y] / 255.0
            jw = jw_px[x, y] / 255.0
            # Matte woven Song linen ink cloth roughness >= 0.80, metallic <= 0.06
            ng = max(206, min(248, int(192 + g * 0.24)))
            nb = min(14, int(b * 0.15))
            # Ultra-matte velvet-ink roughness on upper-face hood shadow (0.996 -> ZERO specular highlight!)
            if sh > 0.04:
                ng = int(max(ng, 250 + 5 * sh))
                nb = 0
            elif jw > 0.1:
                ng = max(ng, 224)
                nb = 0
            px[x, y] = (r, min(255, ng), nb)
elif mode == 'normal':
    # Gently smooth micro-bumps inside deep upper-face shadow so zero grazing facet sheen appears
    px = im.load()
    for y in range(h):
        for x in range(w):
            sh = sh_px[x, y] / 255.0
            if sh > 0.15:
                r, g, b = px[x, y]
                a = min(0.85, sh * 0.85)
                px[x, y] = (
                    int(r * (1.0 - a) + 128 * a),
                    int(g * (1.0 - a) + 128 * a),
                    int(b * (1.0 - a) + 255 * a),
                )

im.save(dst, format='JPEG', quality=q, optimize=True, subsampling=sub)
"""

    for idx, img in enumerate(list(bpy.data.images)):
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        orig_w, orig_h = img.size[0], img.size[1]
        cspace = img.colorspace_settings.name
        if img in base_images:
            mode = "basecolor"
            q, sub = jpeg_quality, 1
            tag = "Traveler_BaseColor_1k"
        elif img in rm_images:
            mode = "rm"
            q, sub = jpeg_quality, 1
            tag = "Traveler_ORM_1k"
        elif img in normal_images:
            mode = "normal"
            q, sub = min(90, jpeg_quality + 4), 0
            tag = "Traveler_Normal_1k"
        else:
            mode = "other"
            q, sub = jpeg_quality, 1
            tag = f"Traveler_Tex{idx}_1k"

        scale = min(1.0, max_dim / float(max(orig_w, orig_h)))
        nw = max(64, int(round(orig_w * scale)))
        nh = max(64, int(round(orig_h * scale)))

        raw_path = os.path.join(tmp_dir, f"raw_{idx}.bin")
        opt_path = os.path.join(tmp_dir, f"{tag}.jpg")
        if img.packed_file is not None:
            with open(raw_path, "wb") as f:
                f.write(img.packed_file.data)
        else:
            img.save_render(raw_path)

        subprocess.run(
            ["python", "-c", pil_script, raw_path, opt_path, str(nw), str(nh), str(q), str(sub), mode, polys_json_path],
            check=True,
        )

        new_img = bpy.data.images.load(opt_path, check_existing=False)
        new_img.name = tag
        new_img.colorspace_settings.name = cspace
        new_img.pack()
        old_to_new[img] = new_img
        info.append({
            "name": tag,
            "mode": mode,
            "orig": [orig_w, orig_h],
            "opt": [new_img.size[0], new_img.size[1]],
            "jpg_kb": round(os.path.getsize(opt_path) / 1024.0, 1),
        })

    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image in old_to_new:
                node.image = old_to_new[node.image]
        mat.name = "Mat_Traveler_SongInk"

    for old_img in list(old_to_new.keys()):
        bpy.data.images.remove(old_img, do_unlink=True)

    return info, tmp_dir


def build_humanoid_armature() -> bpy.types.Object:
    """
    Build a clean, anatomically aligned Humanoid + Cloak drape armature for the 1.72m traveler.
    Blender Z-up, character faces -Y (exports to glTF +Z).
    Character's RIGHT side is -X; Character's LEFT side is +X.
    """
    arm_data = bpy.data.armatures.new("TravelerRig_Armature")
    arm_obj = bpy.data.objects.new("TravelerRig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)

    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones

    def add_bone(name: str, head: tuple[float, float, float], tail: tuple[float, float, float],
                 parent_name: str | None = None, connected: bool = False, deform: bool = True,
                 roll_deg: float = 0.0):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.use_deform = deform
        b.roll = math.radians(roll_deg)
        if parent_name:
            b.parent = eb[parent_name]
            b.use_connect = connected
        return b

    # Core Spine Chain
    add_bone("Hips",  (0.0,  0.00, 0.87), (0.0,  0.00, 1.03), None,   False, True)
    add_bone("Spine", (0.0,  0.00, 1.03), (0.0,  0.00, 1.19), "Hips", True,  True)
    add_bone("Chest", (0.0,  0.00, 1.19), (0.0,  0.00, 1.38), "Spine", True, True)
    add_bone("Neck",  (0.0, -0.01, 1.38), (0.0, -0.01, 1.47), "Chest", True, True)
    add_bone("Head",  (0.0, -0.02, 1.47), (0.0, -0.02, 1.69), "Neck",  True, True)

    # Arms (Left = +X, Right = -X; rest pose matches A-Pose sleeve centerline!)
    for side, sx in (("L", +1.0), ("R", -1.0)):
        add_bone(f"UpperArm_{side}", (sx * 0.17,  0.00, 1.33), (sx * 0.36, -0.01, 1.16), "Chest", False, True)
        add_bone(f"Forearm_{side}",  (sx * 0.36, -0.01, 1.16), (sx * 0.51, -0.08, 0.99), f"UpperArm_{side}", True, True)
        add_bone(f"Hand_{side}",     (sx * 0.51, -0.08, 0.99), (sx * 0.60, -0.11, 0.90), f"Forearm_{side}", True, True)

    # Right-hand lantern socket (non-deforming bone child of Hand_R at right palm grip)
    add_bone("HandLanternSocket", (-0.56, -0.115, 0.935), (-0.56, -0.115, 0.84), "Hand_R", False, False)

    # Legs (Left = +X, Right = -X; aligned with exact measured leg centerline)
    for side, sx in (("L", +1.0), ("R", -1.0)):
        add_bone(f"Thigh_{side}", (sx * 0.125, -0.015, 0.86), (sx * 0.145, -0.010, 0.46), "Hips", False, True)
        add_bone(f"Shin_{side}",  (sx * 0.145, -0.010, 0.46), (sx * 0.165,  0.010, 0.12), f"Thigh_{side}", True, True)
        add_bone(f"Foot_{side}",  (sx * 0.165,  0.010, 0.12), (sx * 0.195, -0.090, 0.04), f"Shin_{side}", True, True)
        add_bone(f"Toe_{side}",   (sx * 0.195, -0.090, 0.04), (sx * 0.210, -0.155, 0.03), f"Foot_{side}", True, True)

    # Back Cloak Drape Chain (prevents back cloak from sticking to thighs/knees during walk!)
    add_bone("Cloak_Upper", ( 0.00, 0.115, 1.32), ( 0.00, 0.135, 1.00), "Chest", False, True)
    add_bone("Cloak_Mid",   ( 0.00, 0.135, 1.00), ( 0.00, 0.145, 0.72), "Cloak_Upper", True, True)
    add_bone("Cloak_Hem_C", ( 0.00, 0.145, 0.72), ( 0.00, 0.155, 0.40), "Cloak_Mid", False, True)
    add_bone("Cloak_Hem_L", (+0.21, 0.135, 0.72), (+0.26, 0.135, 0.40), "Cloak_Mid", False, True)
    add_bone("Cloak_Hem_R", (-0.21, 0.135, 0.72), (-0.26, 0.135, 0.40), "Cloak_Mid", False, True)

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


def assign_and_refine_weights(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> dict:
    """
    Bind mesh to armature via Blender Automatic Bone Heat (`ARMATURE_AUTO`),
    then apply deterministic anatomical cleanup so:
      - Zero unweighted vertices exist
      - Back cloak panel never sticks to Thigh/Shin (prevents leg-stride cloak tearing!)
      - Outer arms never drag cloak hem
      - Hood/head stays rigidly clean on Head/Neck
      - Smooth Laplacian weight blending & glTF-standard max 4 bone influences per vertex
    """
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bone_heat_ok = True
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except Exception as exc:
        print(f"[RigWarn] ARMATURE_AUTO raised: {exc}; falling back to ARMATURE_ENVELOPE")
        bone_heat_ok = False
        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')

    mesh = mesh_obj.data
    deform_bones = [b for b in arm_obj.data.bones if b.use_deform]
    # Precompute bone segment endpoints in object space
    bone_segs = {
        b.name: (b.head_local.copy(), b.tail_local.copy())
        for b in deform_bones
    }
    vg_by_name = {vg.name: vg for vg in mesh_obj.vertex_groups}
    for b in deform_bones:
        if b.name not in vg_by_name:
            vg_by_name[b.name] = mesh_obj.vertex_groups.new(name=b.name)

    def dist_point_to_seg(p: Vector, a: Vector, b: Vector) -> float:
        ab = b - a
        l2 = ab.length_squared
        if l2 < 1e-10:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
        return (p - (a + ab * t)).length

    # Read current weights into per-vertex dict
    n_verts = len(mesh.vertices)
    v_weights: list[dict[str, float]] = [{} for _ in range(n_verts)]
    idx_to_name = {vg.index: vg.name for vg in mesh_obj.vertex_groups}

    unweighted_before = 0
    for v in mesh.vertices:
        wd = {}
        tot = 0.0
        for g in v.groups:
            bname = idx_to_name.get(g.group)
            if bname in bone_segs and g.weight > 1e-5:
                wd[bname] = g.weight
                tot += g.weight
        if tot < 1e-4:
            unweighted_before += 1
            # Assign smoothly to 2 nearest deform bones
            dists = sorted(
                ((dist_point_to_seg(v.co, a, b), bn) for bn, (a, b) in bone_segs.items()),
                key=lambda x: x[0],
            )
            d0, b0 = dists[0]
            d1, b1 = dists[1]
            w0 = 1.0 / max(1e-4, d0 * d0)
            w1 = 1.0 / max(1e-4, d1 * d1)
            wd = {b0: w0 / (w0 + w1), b1: w1 / (w0 + w1)}
        v_weights[v.index] = wd

    # Strict anatomical region separation (eliminates cloak-to-leg snagging & arm-to-cloak wing drag!)
    leg_bones = {"Thigh_L", "Shin_L", "Foot_L", "Toe_L", "Thigh_R", "Shin_R", "Foot_R", "Toe_R"}
    cloak_bones = {"Cloak_Upper", "Cloak_Mid", "Cloak_Hem_C", "Cloak_Hem_L", "Cloak_Hem_R"}
    arm_bones = {"UpperArm_L", "Forearm_L", "Hand_L", "UpperArm_R", "Forearm_R", "Hand_R"}

    def assign_smooth_cloak_weights(p: Vector) -> dict[str, float]:
        # Smoothly blend Cloak_Upper -> Cloak_Mid -> Cloak_Hem_L/C/R by height z and lateral x
        w: dict[str, float] = {}
        if p.z >= 1.02:
            t = max(0.0, min(1.0, (p.z - 1.02) / 0.24))
            w["Chest"] = t * 0.45
            w["Cloak_Upper"] = 1.0 - t * 0.45
        elif p.z >= 0.74:
            t = (p.z - 0.74) / 0.28
            w["Cloak_Upper"] = t
            w["Cloak_Mid"] = 1.0 - t
        else:
            t = max(0.0, min(1.0, (p.z - 0.50) / 0.24))
            w["Cloak_Mid"] = t * 0.55
            rem = 1.0 - w["Cloak_Mid"]
            # Lateral blend across L / C / R hem bones
            if p.x > 0.06:
                lat = min(1.0, (p.x - 0.06) / 0.14)
                w["Cloak_Hem_L"] = rem * lat
                w["Cloak_Hem_C"] = rem * (1.0 - lat)
            elif p.x < -0.06:
                lat = min(1.0, (-p.x - 0.06) / 0.14)
                w["Cloak_Hem_R"] = rem * lat
                w["Cloak_Hem_C"] = rem * (1.0 - lat)
            else:
                w["Cloak_Hem_C"] = rem
        return w

    cloak_fixed = 0
    arm_fixed = 0
    v_region = ["torso"] * n_verts  # Prevents cross-region Laplacian bleed!

    for v in mesh.vertices:
        p = v.co
        wd = v_weights[v.index]

        # Region A: Rear & flared side cloak cape (strictly below shoulder shawl Z <= 1.06 or behind torso Y > 0.072;
        # leave shoulder/upper-arm shawl crease zone Z in [1.05, 1.32], |X| > 0.18 softly blended with UpperArm/Chest
        # so dropping the arms from A-pose never creates sharp protruding cape pinches!)
        is_shawl_armpit_zone = (1.03 <= p.z <= 1.30 and abs(p.x) >= 0.175 and p.y <= 0.115)
        is_rear_cloak = (0.34 <= p.z <= 1.24 and p.y > 0.052 and abs(p.x) < 0.44 and not is_shawl_armpit_zone)
        is_side_cloak = (0.34 <= p.z <= 0.85 and abs(p.x) > 0.232)
        if is_rear_cloak or is_side_cloak:
            v_region[v.index] = "cloak"
            cloak_fixed += 1
            v_weights[v.index] = assign_smooth_cloak_weights(p)
            continue

        # Smooth shoulder-shawl bridge zone (`Z ~ 1.03..1.30`, outer upper arm / shawl overlap):
        # blend UpperArm + Chest + Cloak_Upper smoothly so no sudden crease pops out!
        if is_shawl_armpit_zone:
            v_region[v.index] = "torso"
            side = "L" if p.x > 0 else "R"
            # Distance along arm outward from shoulder (0.18 -> 0.34)
            t_arm = max(0.0, min(1.0, (abs(p.x) - 0.18) / 0.15))
            t_back = max(0.0, min(1.0, (p.y - 0.03) / 0.085))
            w_arm = t_arm * (1.0 - 0.35 * t_back)
            w_cloak = t_back * 0.45 * (1.0 - 0.45 * t_arm)
            w_chest = max(0.05, 1.0 - w_arm - w_cloak)
            v_weights[v.index] = {
                f"UpperArm_{side}": w_arm,
                "Chest": w_chest,
                "Cloak_Upper": w_cloak,
            }
            arm_fixed += 1
            continue

        # Region B: Outer arms / forearms / hands (Z >= 0.86 and |X| > 0.24)
        if p.z >= 0.86 and abs(p.x) > 0.24:
            v_region[v.index] = "torso"  # Allow smooth Laplacian blend across shoulder/armpit!
            bad = cloak_bones | leg_bones
            stolen = sum(wd.pop(bb, 0.0) for bb in bad if bb in wd)
            if stolen > 0.005:
                arm_fixed += 1
                side = "L" if p.x > 0 else "R"
                target_ab = f"Hand_{side}" if abs(p.x) > 0.50 else (f"Forearm_{side}" if abs(p.x) > 0.36 else f"UpperArm_{side}")
                wd[target_ab] = wd.get(target_ab, 0.0) + stolen
            continue

        # Region C: Legs & Boots (Z < 0.85 and Y <= 0.048 and |X| <= 0.235)
        if p.z < 0.85:
            v_region[v.index] = "leg"
            for bb in cloak_bones | arm_bones:
                wd.pop(bb, None)
            # Enforce left/right leg isolation so left & right inner thighs/boots never pull each other
            if p.x > 0.025:
                for rb in ("Thigh_R", "Shin_R", "Foot_R", "Toe_R"):
                    wd.pop(rb, None)
            elif p.x < -0.025:
                for lb in ("Thigh_L", "Shin_L", "Foot_L", "Toe_L"):
                    wd.pop(lb, None)
            if not wd:
                side = "L" if p.x >= 0 else "R"
                if p.z < 0.11:
                    wd[f"Foot_{side}"] = 1.0
                elif p.z < 0.45:
                    wd[f"Shin_{side}"] = 1.0
                else:
                    wd[f"Thigh_{side}"] = 1.0
            continue

        # Region D: Hood / Head (Z > 1.44)
        if p.z > 1.44:
            v_region[v.index] = "head"
            stolen = sum(wd.pop(ab, 0.0) for ab in arm_bones | cloak_bones if ab in wd)
            if stolen > 0.0:
                wd["Head"] = wd.get("Head", 0.0) + stolen

        if not wd:
            nearest = min(bone_segs.items(), key=lambda kv: dist_point_to_seg(p, kv[1][0], kv[1][1]))[0]
            wd[nearest] = 1.0

    # Same-region 3-pass topological Laplacian smoothing (silky shoulder & sleeve drape, ZERO cloak-to-leg bleed!)
    adj: list[list[int]] = [[] for _ in range(n_verts)]
    for e in mesh.edges:
        a, b = e.vertices[0], e.vertices[1]
        # Allow smooth blend between torso/arm and upper cloak above Z=1.04, while strictly isolating lower cloak from legs!
        same_ok = (v_region[a] == v_region[b]) or (
            mesh.vertices[a].co.z > 1.04 and mesh.vertices[b].co.z > 1.04
            and {v_region[a], v_region[b]} == {"torso", "cloak"}
        )
        if same_ok:
            adj[a].append(b)
            adj[b].append(a)

    for _ in range(3):
        new_weights: list[dict[str, float]] = [{} for _ in range(n_verts)]
        for vi in range(n_verts):
            nbrs = adj[vi]
            if not nbrs:
                new_weights[vi] = dict(v_weights[vi])
                continue
            acc: dict[str, float] = {}
            for k, val in v_weights[vi].items():
                acc[k] = acc.get(k, 0.0) + val * 0.65
            inv_n = 0.35 / len(nbrs)
            for ni in nbrs:
                for k, val in v_weights[ni].items():
                    acc[k] = acc.get(k, 0.0) + val * inv_n
            new_weights[vi] = acc
        v_weights = new_weights

    # Limit to top 4 bone influences per vertex and normalize to 1.0 (glTF 2.0 standard)
    # Clear existing groups and write clean normalized weights
    for vg in mesh_obj.vertex_groups:
        vg.remove(range(n_verts))

    for vi, wd in enumerate(v_weights):
        top4 = sorted(wd.items(), key=lambda kv: kv[1], reverse=True)[:4]
        s = sum(w for _, w in top4)
        if s <= 1e-8:
            continue
        for bname, w in top4:
            nw = w / s
            if nw > 1e-4:
                vg_by_name[bname].add([vi], nw, 'REPLACE')

    return {
        "bone_heat_ok": bone_heat_ok,
        "unweighted_repaired": unweighted_before,
        "cloak_verts_separated": cloak_fixed,
        "arm_verts_cleaned": arm_fixed,
        "deform_bone_count": len(deform_bones),
    }


def set_bone_rot_deg(pb: bpy.types.PoseBone, rx: float, ry: float, rz: float, frame: int) -> None:
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ')
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def set_bone_loc(pb: bpy.types.PoseBone, x: float, y: float, z: float, frame: int) -> None:
    pb.location = Vector((x, y, z))
    pb.keyframe_insert(data_path="location", frame=frame)


def build_action_and_push_nla(arm_obj: bpy.types.Object, action_name: str, num_frames: int, pose_fn) -> bpy.types.Action:
    """
    Bake a smooth 60 FPS looping action (frames 0..num_frames, exact loop frame 0 == num_frames)
    and push it onto its own NLA track so Blender 5.3 glTF exporter writes a cleanly named clip.
    """
    action = bpy.data.actions.new(name=action_name)
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    # Blender 5.x slotted action support (bind first compatible slot if available)
    if hasattr(action, "slots") and hasattr(arm_obj.animation_data, "action_slot"):
        if len(action.slots) == 0:
            slot = action.slots.new(id_type='OBJECT', name=arm_obj.name)
            arm_obj.animation_data.action_slot = slot
        else:
            arm_obj.animation_data.action_slot = action.slots[0]

    # Reset all pose bones before baking
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    # Key every 2 frames for silky 60 FPS curve fidelity (and exact loop endpoints)
    sample_frames = list(range(0, num_frames, 2)) + [num_frames]
    for f in sample_frames:
        phase = (f % num_frames) / float(num_frames)  # exact wrap: phase(num_frames) == phase(0)
        pose_fn(arm_obj.pose.bones, phase, f)

    # Push to dedicated NLA track named identically to action_name
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = action_name
    strip = track.strips.new(name=action_name, start=0, action=action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    strip.frame_start = 0
    strip.frame_end = num_frames
    if hasattr(strip, "action_slot") and hasattr(action, "slots") and len(action.slots) > 0:
        strip.action_slot = action.slots[0]
    track.mute = False

    # Clear active action before next bake
    arm_obj.animation_data.action = None
    return action


def compute_arm_drop_euler_deg(arm_obj: bpy.types.Object, bone_name: str, world_axis_rot: Matrix) -> tuple[float, float, float]:
    """
    Convert a desired world-space rotation matrix (e.g., drop arm downward toward torso)
    into the pose bone's local XYZ Euler degrees so bone roll never causes twisted elbows!
    """
    rest_mat = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    local_rot = rest_mat.inverted() @ world_axis_rot @ rest_mat
    e = local_rot.to_euler('XYZ')
    return (math.degrees(e.x), math.degrees(e.y), math.degrees(e.z))


def bake_idle_and_walk_animations(arm_obj: bpy.types.Object) -> None:
    scene = bpy.context.scene
    scene.render.fps = 60

    def local_rot_deg(bname: str, wx_deg: float, wy_deg: float, wz_deg: float) -> tuple[float, float, float]:
        # World rotation: X = pitch (positive tilts top toward -Y front / bottom toward +Y back),
        # Y = roll (in X-Z plane: +Y rotates +X downward toward -Z!), Z = yaw around vertical.
        wmat = Euler((math.radians(wx_deg), math.radians(wy_deg), math.radians(wz_deg)), 'XYZ').to_matrix()
        return compute_arm_drop_euler_deg(arm_obj, bname, wmat)

    # 1. `Idle` (120 frames @ 60 FPS = 2.0 s serene breathing stance; arms naturally relaxed down, NOT A-pose!)
    def pose_idle(pbs, phase: float, f: int) -> None:
        s1 = math.sin(2.0 * math.pi * phase)
        c1 = math.cos(2.0 * math.pi * phase)
        s2 = math.sin(4.0 * math.pi * phase)

        # Gentle breathing weight shift on Hips/Spine/Chest
        set_bone_loc(pbs["Hips"], 0.004 * s1, 0.0, 0.004 * s1, f)
        set_bone_rot_deg(pbs["Hips"],  *local_rot_deg("Hips",  0.8 * s1, 0.5 * c1, 1.2 * s1), f)
        set_bone_rot_deg(pbs["Spine"], *local_rot_deg("Spine", 1.4 * s1, 0.0, -0.8 * s1), f)
        set_bone_rot_deg(pbs["Chest"], *local_rot_deg("Chest", 1.8 * s1, 0.0, -0.8 * s1), f)
        set_bone_rot_deg(pbs["Neck"],  *local_rot_deg("Neck", -0.8 * s1, 0.0,  1.4 * c1), f)
        set_bone_rot_deg(pbs["Head"],  *local_rot_deg("Head", -1.2 * s1, 0.6 * c1, 2.0 * c1), f)

        # Arms comfortably lowered from 45° A-pose down along torso!
        set_bone_rot_deg(pbs["UpperArm_L"], *local_rot_deg("UpperArm_L",  2.0 + 1.0 * s1, +30.0 + 1.0 * c1, -4.0), f)
        set_bone_rot_deg(pbs["Forearm_L"],  *local_rot_deg("Forearm_L",  -12.0 + 1.2 * s1, +3.0, -7.0), f)
        set_bone_rot_deg(pbs["Hand_L"],     *local_rot_deg("Hand_L",     -3.0, 0.0, 0.0), f)

        # Right arm relaxed & subtly poised forward for carrying lantern
        set_bone_rot_deg(pbs["UpperArm_R"], *local_rot_deg("UpperArm_R",  4.0 + 1.0 * s1, -29.0 - 1.0 * c1, +6.0), f)
        set_bone_rot_deg(pbs["Forearm_R"],  *local_rot_deg("Forearm_R",  -18.0 + 1.2 * c1, -3.0, +9.0), f)
        set_bone_rot_deg(pbs["Hand_R"],     *local_rot_deg("Hand_R",     -4.0, 0.0, 0.0), f)

        # Subtle grounded leg poise
        set_bone_rot_deg(pbs["Thigh_L"], *local_rot_deg("Thigh_L",  0.6 * s1, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Shin_L"],  *local_rot_deg("Shin_L",  -0.8 * s1, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Foot_L"],  *local_rot_deg("Foot_L",   0.3 * s1, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Thigh_R"], *local_rot_deg("Thigh_R", -0.6 * s1, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Shin_R"],  *local_rot_deg("Shin_R",   0.8 * s1, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Foot_R"],  *local_rot_deg("Foot_R",  -0.3 * s1, 0.0, 0.0), f)

        # Graceful natural cloak drape (smoothly hanging behind legs without boxiness)
        set_bone_rot_deg(pbs["Cloak_Upper"], *local_rot_deg("Cloak_Upper", +2.0 + 1.0 * s1, 0.0, 0.6 * c1), f)
        set_bone_rot_deg(pbs["Cloak_Mid"],   *local_rot_deg("Cloak_Mid",   +2.8 + 1.5 * c1, 0.0, 1.0 * s1), f)
        set_bone_rot_deg(pbs["Cloak_Hem_C"], *local_rot_deg("Cloak_Hem_C", +3.2 + 2.0 * s2, 0.0, 1.2 * c1), f)
        set_bone_rot_deg(pbs["Cloak_Hem_L"], *local_rot_deg("Cloak_Hem_L", +3.2 + 1.6 * s1, -3.0, 1.0 * c1), f)
        set_bone_rot_deg(pbs["Cloak_Hem_R"], *local_rot_deg("Cloak_Hem_R", +3.2 + 1.6 * c1, +3.0, 1.0 * s1), f)

    # 2. `Walk` (72 frames @ 60 FPS = 1.20 s calm, dignified Song-scholar walking loop)
    def pose_walk(pbs, phase: float, f: int) -> None:
        w = 2.0 * math.pi * phase
        s = math.sin(w)
        c = math.cos(w)
        s2 = math.sin(2.0 * w)
        c2 = math.cos(2.0 * w)

        # Subtle vertical bob + dignified calm posture
        bob_z = 0.016 * (1.0 - c2) * 0.5 - 0.010
        sway_x = 0.010 * s
        set_bone_loc(pbs["Hips"], sway_x, 0.0, bob_z, f)
        set_bone_rot_deg(pbs["Hips"],  *local_rot_deg("Hips",  2.5 + 0.9 * c2,  1.6 * s,  4.5 * s), f)
        set_bone_rot_deg(pbs["Spine"], *local_rot_deg("Spine", 1.8 + 0.6 * c2, -0.9 * s, -2.8 * s), f)
        set_bone_rot_deg(pbs["Chest"], *local_rot_deg("Chest", 1.2 - 0.6 * c2, -0.8 * s, -3.5 * s), f)
        set_bone_rot_deg(pbs["Neck"],  *local_rot_deg("Neck", -2.0, 0.0,  1.5 * s), f)
        set_bone_rot_deg(pbs["Head"],  *local_rot_deg("Head", -2.5 - 0.6 * c2, 0.0, 1.2 * s), f)

        # Dignified Song-scholar unhurried stride (negative X swings leg forward toward -Y;
        # positive X bends knee backward cleanly without ever clipping the trailing cloak!)
        l_thigh_fwd = -15.5 * s
        r_thigh_fwd = +15.5 * s

        # Knee flex gently peaks during mid-swing (max ~21 deg — natural unhurried gait)
        l_knee = 3.0 + 18.0 * (max(0.0, math.cos(w - 0.35)) ** 1.5)
        r_knee = 3.0 + 18.0 * (max(0.0, math.cos(w + math.pi - 0.35)) ** 1.5)

        l_foot = -5.0 * c - 0.22 * l_knee
        r_foot = +5.0 * c - 0.22 * r_knee

        set_bone_rot_deg(pbs["Thigh_L"], *local_rot_deg("Thigh_L", l_thigh_fwd, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Shin_L"],  *local_rot_deg("Shin_L",  l_knee,      0.0, 0.0), f)
        set_bone_rot_deg(pbs["Foot_L"],  *local_rot_deg("Foot_L",  l_foot,      0.0, 0.0), f)
        set_bone_rot_deg(pbs["Toe_L"],   *local_rot_deg("Toe_L",  -3.5 * max(0.0, -s), 0.0, 0.0), f)

        set_bone_rot_deg(pbs["Thigh_R"], *local_rot_deg("Thigh_R", r_thigh_fwd, 0.0, 0.0), f)
        set_bone_rot_deg(pbs["Shin_R"],  *local_rot_deg("Shin_R",  r_knee,      0.0, 0.0), f)
        set_bone_rot_deg(pbs["Foot_R"],  *local_rot_deg("Foot_R",  r_foot,      0.0, 0.0), f)
        set_bone_rot_deg(pbs["Toe_R"],   *local_rot_deg("Toe_R",  -3.5 * max(0.0,  s), 0.0, 0.0), f)

        # Natural lowered arms with opposite-phase gentle scholar swing (goodbye A-pose!)
        l_arm_swing = +11.5 * s
        r_arm_swing = -8.5 * s - 8.0   # Right arm subtly poised forward as lantern hand
        set_bone_rot_deg(pbs["UpperArm_L"], *local_rot_deg("UpperArm_L", l_arm_swing, +31.0, -4.0), f)
        set_bone_rot_deg(pbs["Forearm_L"],  *local_rot_deg("Forearm_L", -13.0 - 4.0 * max(0.0, -s), +3.0, -6.0), f)
        set_bone_rot_deg(pbs["Hand_L"],     *local_rot_deg("Hand_L",    -3.0, 0.0, 0.0), f)

        set_bone_rot_deg(pbs["UpperArm_R"], *local_rot_deg("UpperArm_R", r_arm_swing, -30.0, +5.0), f)
        set_bone_rot_deg(pbs["Forearm_R"],  *local_rot_deg("Forearm_R", -24.0 - 4.0 * max(0.0, s), -3.0, +8.0), f)
        set_bone_rot_deg(pbs["Hand_R"],     *local_rot_deg("Hand_R",    -5.0, 0.0, 0.0), f)

        # Flowing cloak trailing gracefully behind stride (+X tilts cloak bottom backward toward +Y!)
        set_bone_rot_deg(pbs["Cloak_Upper"], *local_rot_deg("Cloak_Upper",  +7.0 + 1.8 * c2, 0.0, -2.0 * s), f)
        set_bone_rot_deg(pbs["Cloak_Mid"],   *local_rot_deg("Cloak_Mid",    +9.5 + 2.4 * s2, 0.0, -3.0 * c), f)
        set_bone_rot_deg(pbs["Cloak_Hem_C"], *local_rot_deg("Cloak_Hem_C", +11.5 + 3.2 * c2, 0.0, -3.5 * s), f)
        set_bone_rot_deg(pbs["Cloak_Hem_L"], *local_rot_deg("Cloak_Hem_L", +12.0 + 3.5 * max(0.0, -s), -5.0, -2.0 * s), f)
        set_bone_rot_deg(pbs["Cloak_Hem_R"], *local_rot_deg("Cloak_Hem_R", +12.0 + 3.5 * max(0.0,  s), +5.0, -2.0 * s), f)

    build_action_and_push_nla(arm_obj, "Idle", 120, pose_idle)
    build_action_and_push_nla(arm_obj, "Walk", 72, pose_walk)


def main() -> None:
    assert os.path.exists(SRC_GLB), f"Missing {SRC_GLB}"
    orig_bytes = os.path.getsize(SRC_GLB)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0

    bpy.ops.import_scene.gltf(filepath=SRC_GLB)
    mesh_objs = [o for o in scene.objects if o.type == 'MESH']
    assert len(mesh_objs) >= 1
    obj = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in mesh_objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.join()

    for o in list(scene.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    obj.name = "TravelerMesh"
    obj.data.name = "TravelerMesh_Data"
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    orig_tris, orig_verts = count_tris_verts(obj)

    # 1. Scale to exact 1.72 m, center X/Y, ground boots at Z=0, weld duplicate verts, recalc outward normals
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    zs = [v.co.z for v in bm.verts]
    scale_factor = TARGET_HEIGHT_M / (max(zs) - min(zs))
    bmesh.ops.scale(bm, vec=(scale_factor, scale_factor, scale_factor), verts=bm.verts)

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    bmesh.ops.translate(bm, vec=(-0.5 * (min(xs) + max(xs)), -0.5 * (min(ys) + max(ys)), -min(zs)), verts=bm.verts)

    # Weld vertices & clean degenerate geometry for clean Bone Heat + Decimate
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.validate(verbose=False, clean_customdata=False)
    obj.data.update()

    # 2. Uniform decimate 404k -> ~18,000 tris for balanced body/cloak/limb topology
    cur_tris, _ = count_tris_verts(obj)
    mod = obj.modifiers.new(name="TravelerDecimate", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.use_collapse_triangulate = True
    mod.ratio = TARGET_TRIS / float(max(1, cur_tris))

    eval_t, _ = count_tris_verts(obj)
    if eval_t > MAX_TRIS or eval_t < MIN_TRIS:
        lo, hi = 0.01, 0.25
        for _ in range(8):
            mid = 0.5 * (lo + hi)
            mod.ratio = mid
            t, _ = count_tris_verts(obj)
            if t > TARGET_TRIS:
                hi = mid
            else:
                lo = mid

    bpy.ops.object.modifier_apply(modifier=mod.name)

    # Post-decimate exact height (1.72m) & grounding (Z=0) + clean degenerate faces & outward normals
    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(bm2, edges=bm2.edges, dist=1e-5)
    zs2 = [v.co.z for v in bm2.verts]
    corr = TARGET_HEIGHT_M / (max(zs2) - min(zs2))
    if abs(corr - 1.0) > 0.001:
        bmesh.ops.scale(bm2, vec=(corr, corr, corr), verts=bm2.verts)
    xs2 = [v.co.x for v in bm2.verts]
    ys2 = [v.co.y for v in bm2.verts]
    zs2 = [v.co.z for v in bm2.verts]
    bmesh.ops.translate(bm2, vec=(-0.5 * (min(xs2) + max(xs2)), -0.5 * (min(ys2) + max(ys2)), -min(zs2)), verts=bm2.verts)

    # Sculptural refinements on decimated 1.72m mesh:
    # (a) Pull front-top hood cowl brim forward (~3.0 cm) & slightly downward (~2.6 cm) for deep mysterious brow overhang!
    # (b) Gently smooth & tuck protruding A-pose underarm shawl corner (`Z ~ 1.06..1.24, |X| ~ 0.22..0.33, Y > 0.02`)!
    hood_pulled = 0
    shawl_tucked = 0
    for v in bm2.verts:
        p = v.co
        if p.z >= 1.545 and p.y <= -0.105 and abs(p.x) < 0.135:
            # Smooth bell falloff centered on front-top hood peak (x=0, y=-0.19, z=1.64)
            fx = max(0.0, 1.0 - (abs(p.x) / 0.135) ** 2)
            fz = max(0.0, 1.0 - ((p.z - 1.635) / 0.090) ** 2)
            fy = max(0.0, min(1.0, (-p.y - 0.105) / 0.085))
            w = fx * fz * fy
            if w > 0.01:
                v.co.y -= 0.032 * w
                v.co.z -= 0.028 * w
                hood_pulled += 1
        elif 1.04 <= p.z <= 1.24 and 0.21 <= abs(p.x) <= 0.34 and 0.025 <= p.y <= 0.135:
            fz = max(0.0, 1.0 - ((p.z - 1.14) / 0.10) ** 2)
            fy = max(0.0, 1.0 - ((p.y - 0.08) / 0.06) ** 2)
            w = fz * fy
            if w > 0.01:
                v.co.x *= (1.0 - 0.11 * w)
                v.co.y += 0.014 * w
                shawl_tucked += 1

    # (c) Locally subdivide & gently smooth ONLY the recessed face triangles (+~200 tris)
    #     so the face curvature has zero coarse flat low-poly facets!
    face_edges = set()
    for f in bm2.faces:
        c = f.calc_center_median()
        if abs(c.x) < 0.088 and 1.405 <= c.z <= 1.650 and -0.145 <= c.y <= -0.020:
            for e in f.edges:
                face_edges.add(e)
    if face_edges:
        bmesh.ops.subdivide_edges(bm2, edges=list(face_edges), cuts=1, smooth=0.45, use_grid_fill=True)
        bmesh.ops.triangulate(bm2, faces=bm2.faces)

    print(f"[TravelerSculpt] hood_brim_verts_pulled={hood_pulled}, shawl_armpit_verts_smoothed={shawl_tucked}, face_edges_subdivided={len(face_edges)}")

    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    for f in bm2.faces:
        f.smooth = True
    bm2.to_mesh(obj.data)
    bm2.free()
    obj.data.validate(verbose=False, clean_customdata=False)
    obj.data.update()

    opt_tris, opt_verts = count_tris_verts(obj)

    # 3. Extract exact 3D-to-UV face-shadow polygons, resize textures to 1024px & bake upper-face pine-soot shadow!
    face_uv_polys = extract_face_shadow_uv_polys(obj)
    print(f"[TravelerFaceShadow] extracted {len(face_uv_polys)} recessed face/hood UV triangles")
    tex_info, tmp_tex_dir = tone_and_resize_textures(TEX_SIZE, JPEG_QUALITY, face_uv_polys=face_uv_polys)

    # 4. Build Humanoid + Cloak Armature, bind with Bone Heat + anatomical weight cleanup
    arm_obj = build_humanoid_armature()
    rig_stats = assign_and_refine_weights(obj, arm_obj)

    # 5. Bake 60 FPS looping `Idle` & `Walk` animations into NLA tracks
    bake_idle_and_walk_animations(arm_obj)

    # Reset pose to rest pose cleanly before export (animations remain on NLA tracks!)
    for pb in arm_obj.pose.bones:
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    # 6. Export glTF 2.0 binary `.glb` with skins & NLA animations (`Idle`, `Walk`)
    os.makedirs(os.path.dirname(DST_GLB), exist_ok=True)
    try:
        bpy.ops.export_scene.gltf(
            filepath=DST_GLB,
            export_format='GLB',
            export_yup=True,
            export_apply=False,  # Must be False so Armature modifier & skinning export intact!
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            export_image_format='AUTO',
            export_skins=True,
            export_all_influences=False,  # Max 4 joints/weights per vertex (glTF standard)
            export_animations=True,
            export_animation_mode='NLA_TRACKS',
            export_nla_strips_merged_animation_name='',
            export_frame_step=1,
            export_cameras=False,
            export_lights=False,
            export_unused_images=False,
            export_unused_textures=False,
        )
    finally:
        shutil.rmtree(tmp_tex_dir, ignore_errors=True)

    opt_bytes = os.path.getsize(DST_GLB)
    xs_f = [v.co.x for v in obj.data.vertices]
    ys_f = [v.co.y for v in obj.data.vertices]
    zs_f = [v.co.z for v in obj.data.vertices]

    report = {
        "file": "assets/models/opt/traveler_rigged.glb",
        "orig_mb": round(orig_bytes / (1024 * 1024), 3),
        "opt_mb": round(opt_bytes / (1024 * 1024), 3),
        "orig_tris": orig_tris,
        "orig_verts": orig_verts,
        "opt_tris": opt_tris,
        "opt_verts": opt_verts,
        "size_gltf_m": [round(max(xs_f) - min(xs_f), 4), round(max(zs_f) - min(zs_f), 4), round(max(ys_f) - min(ys_f), 4)],
        "min_y_gltf_m": round(min(zs_f), 6),
        "bones": [b.name for b in arm_obj.data.bones],
        "rig_stats": rig_stats,
        "textures": tex_info,
        "animations_baked": ["Idle", "Walk"],
        "within_tri_budget": MIN_TRIS <= opt_tris <= MAX_TRIS,
        "within_size_budget": opt_bytes <= MAX_MB * 1024 * 1024,
    }
    with open(METRICS_JSON, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(
        f"[TravelerRig] {report['orig_mb']:.2f}MB ({orig_tris} tris) -> "
        f"{report['opt_mb']:.2f}MB ({opt_tris} tris) | size={report['size_gltf_m']} m | "
        f"bones={len(report['bones'])} | rig={rig_stats} | OK={report['within_tri_budget'] and report['within_size_budget']}"
    )
    if not (report["within_tri_budget"] and report["within_size_budget"]):
        raise RuntimeError(f"Traveler budget check failed: {report}")


if __name__ == "__main__":
    main()
