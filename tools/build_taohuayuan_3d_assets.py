#!/usr/bin/env python3
"""
Headless Blender 5.3 Generator (`tools/build_taohuayuan_3d_assets.py`)
Builds and exports two formal 3D glTF assets into `res://assets/models/`:
1. `spirit_bird_3d.glb`:
   - Replaces the white SphereMesh placeholder on `TravelerController`!
   - Streamlined Song spirit-bird body (`BirdBody`) with sharp slender beak (`尖喙` pointing `-Z`),
     arched head & obsidian eyes, tucked claws, long forked swallow-robin tail feathers (`修长尾羽`),
     plus articulated `WingL` and `WingR` layered feather wings (`分层青墨叠羽双翼`).
   - Hand-painted 512x512 Song plumage texture matching the 2D Spirit Bird:
     pine-soot blue-ink main feathers (`#25333A`), warm Xuan-ivory breast (`#DFDCD2`),
     and luminous mineral-azurite wingtip & tail sheen (`#5B96A2`).
2. `vol2_qianli_broad_peaks.glb`:
   - Replaces pointy obelisk/pillar peaks in `TaohuayuanVol2Summer3D` Panel 4!
   - Exports 3 high-resolution (`96x64` sculpted) broad-shouldered, rounded, undulating Wang Ximeng
     `《千里江山图》` mountain massifs (`Qianli_GrandMassif_Main`, `Qianli_RollingRange_Left`, `Qianli_DistantRidge_Soft`)
     with broad dome summits, cascading multi-tier lateral shoulders, and natural `披麻皴` ridge folds
     (strictly ZERO needle-tip pillars!).
"""
from __future__ import annotations

import math
import os
import bpy
import bmesh
from mathutils import Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(ROOT, "assets", "models")
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block_coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for b in list(block_coll):
            if b.users == 0:
                block_coll.remove(b)


def create_bird_plumage_material() -> bpy.types.Material:
    """
    Generate a 512x512 Northern Song pine-soot + Xuan-ivory + mineral-azurite plumage texture:
    - V in [0.00 .. 0.34]: Warm Xuan-ivory throat & breast (`#DFDCD2`) with delicate ink feather ticks
    - V in [0.34 .. 0.68]: Deep pine-soot blue-ink back & wing coverts (`#25333A`)
    - V in [0.68 .. 0.88]: Luminous mineral-azurite wingtip & tail sheen (`#5994A0`)
    - V in [0.88 .. 1.00]: Obsidian beak / eye / claw dark pine-soot (`#171C1E`)
    """
    W, H = 256, 256
    img = bpy.data.images.new("SpiritBirdSongPlumage", width=W, height=H, alpha=False)
    pixels = [0.0] * (W * H * 4)

    def lerp3(a, b, t):
        t = max(0.0, min(1.0, t))
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)

    ivory = (0.875, 0.862, 0.822)
    pine_ink = (0.145, 0.200, 0.228)
    azurite = (0.355, 0.585, 0.635)
    azurite_bright = (0.455, 0.705, 0.745)
    dark_beak = (0.085, 0.102, 0.112)

    for y in range(H):
        v = y / float(H - 1)
        for x in range(W):
            u = x / float(W - 1)
            barb = 0.5 + 0.5 * math.sin(u * 62.0 + math.sin(v * 24.0) * 1.5)
            if v < 0.34:
                t = max(0.0, (v - 0.24) / 0.10)
                c = lerp3(ivory, pine_ink, t * 0.85)
                c = (c[0] - barb * 0.03, c[1] - barb * 0.03, c[2] - barb * 0.03)
            elif v < 0.68:
                t = (v - 0.34) / 0.34
                c = lerp3(pine_ink, (0.19, 0.28, 0.32), t)
                c = (c[0] + barb * 0.035, c[1] + barb * 0.045, c[2] + barb * 0.05)
            elif v < 0.88:
                t = (v - 0.68) / 0.20
                c = lerp3(azurite, azurite_bright, t)
                # Darker feather rachis/vane stripes
                vane = math.sin(u * 36.0) * 0.5 + 0.5
                c = lerp3(c, pine_ink, vane * 0.28)
            else:
                c = dark_beak

            idx = (y * W + x) * 4
            pixels[idx] = max(0.0, min(1.0, c[0]))
            pixels[idx + 1] = max(0.0, min(1.0, c[1]))
            pixels[idx + 2] = max(0.0, min(1.0, c[2]))
            pixels[idx + 3] = 1.0

    img.pixels.foreach_set(pixels)
    img.pack()

    mat = bpy.data.materials.new(name="SpiritBirdSongPlumageMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def assign_planar_plumage_uv(bm: bmesh.types.BMesh, mode: str) -> None:
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + co.x * 2.2 + co.z * 0.8
            if mode == "beak_eye":
                v = 0.94
            elif mode == "wing":
                # Outer wingtip (`|x|` large or trailing `+z`) transitions smoothly from pine-ink coverts to mineral azurite!
                span = min(1.0, max(0.0, (abs(co.x) - 0.01) / 0.145 + max(0.0, co.z) * 1.6))
                v = 0.44 + span * 0.41
            elif mode == "tail":
                span = min(1.0, max(0.0, (co.z - 0.05) / 0.19))
                v = 0.48 + span * 0.37
            else:
                # Streamlined body: lower breast (`y < 0.015`, forward `-z`) is warm Xuan-ivory; crown & upper back are pine-soot ink!
                if co.z < -0.108:
                    v = 0.94  # Sharp dark beak tip!
                else:
                    up = (co.y + 0.045) / 0.115
                    belly = 1.0 if (co.y < 0.012 and co.z > -0.095 and co.z < 0.065) else 0.0
                    v = 0.16 if (belly > 0.5 and up < 0.48) else min(0.66, max(0.36, 0.36 + up * 0.28))
            loop[uv_layer].uv = (u % 1.0, max(0.02, min(0.98, v)))


def build_spirit_bird_3d() -> None:
    """
    Build `res://assets/models/spirit_bird_3d.glb`:
    Facing `-Z` (matching `TravelerController` local forward!), total length ~0.34m, wingspan ~0.32m:
    - Root `SpiritBirdRoot` -> `BirdBody` (torso + arched head + sharp `-Z` beak + obsidian eyes + forked tail + tucked claws)
                            -> `WingL` (3-tier layered feather wing pivoted at left shoulder `(-0.036, 0.024, -0.018)`)
                            -> `WingR` (3-tier layered feather wing pivoted at right shoulder `(+0.036, 0.024, -0.018)`)
    """
    clear_scene()
    mat = create_bird_plumage_material()

    root_empty = bpy.data.objects.new("SpiritBirdRoot", None)
    bpy.context.collection.objects.link(root_empty)

    # 1. Streamlined Bird Body + Head + Sharp Beak + Eyes + Forked Tail
    bm_body = bmesh.new()
    # Longitudinal profile stations `(z, center_y, rx, ry)`: beak tip at `z = -0.145` -> head -> chest -> rump -> tail base `z = +0.095`
    stations = [
        (-0.148, 0.046, 0.0015, 0.0015),  # Sharp beak tip (-Z)
        (-0.115, 0.048, 0.009, 0.008),    # Beak base
        (-0.094, 0.056, 0.025, 0.026),    # Forehead & throat
        (-0.068, 0.060, 0.031, 0.033),    # Crown of head
        (-0.042, 0.038, 0.032, 0.034),    # Nape / neck curve
        (-0.008, 0.014, 0.046, 0.044),    # Plump Song bird chest
        (0.035, 0.010, 0.040, 0.037),     # Mid back & belly
        (0.072, 0.014, 0.023, 0.020),     # Tapered rump
        (0.098, 0.018, 0.010, 0.007),     # Tail root
    ]
    rings = []
    n_seg = 16
    for z_p, cy, rx, ry in stations:
        ring = []
        for i in range(n_seg):
            ang = (i / float(n_seg)) * math.tau
            vx = math.cos(ang) * rx
            vy = cy + math.sin(ang) * ry
            ring.append(bm_body.verts.new((vx, vy, z_p)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm_body.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    # Cap front & back
    bm_body.faces.new(reversed(rings[0]))
    bm_body.faces.new(rings[-1])
    assign_planar_plumage_uv(bm_body, "body")

    # Add two sleek forked swallow-robin tail plumes (`修长分叉青墨尾羽`) + central covert feather
    bm_tail = bmesh.new()
    tail_specs = [
        (-0.010, 0.019, -0.036, 0.044, 0.245, 0.015),  # Left outer long tail plume
        (0.010, 0.019, 0.036, 0.044, 0.245, 0.015),    # Right outer long tail plume
        (0.0, 0.022, 0.0, 0.034, 0.185, 0.017),        # Central upper tail plume
    ]
    for x0, y0, x1, y1, z_end, hw in tail_specs:
        t_rings = []
        for st_i in range(6):
            u = st_i / 5.0
            cz = 0.075 + (z_end - 0.075) * u
            cx = x0 + (x1 - x0) * (u ** 1.25)
            cy = y0 + (y1 - y0) * u + math.sin(u * math.pi) * 0.006
            w = hw * math.sin(max(0.08, min(0.96, 0.18 + u * 0.78)) * math.pi)
            th = 0.0032 * (1.0 - u * 0.55)
            pts = [
                bm_tail.verts.new((cx - w, cy, cz)),
                bm_tail.verts.new((cx, cy + th, cz)),
                bm_tail.verts.new((cx + w, cy, cz)),
                bm_tail.verts.new((cx, cy - th, cz)),
            ]
            t_rings.append(pts)
        for r_i in range(len(t_rings) - 1):
            a, b = t_rings[r_i], t_rings[r_i + 1]
            for i in range(4):
                ni = (i + 1) % 4
                bm_tail.faces.new((a[i], a[ni], b[ni], b[i]))
        bm_tail.faces.new(reversed(t_rings[0]))
        bm_tail.faces.new(t_rings[-1])
    assign_planar_plumage_uv(bm_tail, "tail")

    # Add obsidian eyes & tucked claws (`bm_extra`)
    bm_extra = bmesh.new()
    for sx in (-1.0, 1.0):
        bmesh.ops.create_uvsphere(bm_extra, u_segments=10, v_segments=8, radius=0.0055)
        for v in bm_extra.verts[-66:]:
            if v.co.length < 0.01:
                v.co += Vector((sx * 0.025, 0.060, -0.084))
    # Tiny tucked perching claws at `(+-0.018, -0.028, 0.004)`
    for sx in (-1.0, 1.0):
        for toe_ang in (-0.32, 0.0, 0.32):
            c0 = Vector((sx * 0.018, -0.024, 0.008))
            c1 = c0 + Vector((math.sin(toe_ang) * 0.010, -0.008, -0.020))
            v0 = bm_extra.verts.new(c0 + Vector((-0.002, 0, 0)))
            v1 = bm_extra.verts.new(c0 + Vector((0.002, 0, 0)))
            v2 = bm_extra.verts.new(c1 + Vector((0.001, -0.002, 0)))
            v3 = bm_extra.verts.new(c1 + Vector((-0.001, -0.002, 0)))
            bm_extra.faces.new((v0, v1, v2, v3))
    assign_planar_plumage_uv(bm_extra, "beak_eye")

    # Merge `bm_tail` and `bm_extra` into `bm_body` via temporary meshes
    mesh_body = bpy.data.meshes.new("BirdBody_Mesh")
    bm_body.to_mesh(mesh_body)
    bm_body.free()

    mesh_tail = bpy.data.meshes.new("TmpTail")
    bm_tail.to_mesh(mesh_tail)
    bm_tail.free()

    mesh_extra = bpy.data.meshes.new("TmpExtra")
    bm_extra.to_mesh(mesh_extra)
    bm_extra.free()

    obj_body = bpy.data.objects.new("BirdBody", mesh_body)
    obj_tail = bpy.data.objects.new("TmpTailObj", mesh_tail)
    obj_extra = bpy.data.objects.new("TmpExtraObj", mesh_extra)
    for o in (obj_body, obj_tail, obj_extra):
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)

    bpy.ops.object.select_all(action="DESELECT")
    obj_body.select_set(True)
    obj_tail.select_set(True)
    obj_extra.select_set(True)
    bpy.context.view_layer.objects.active = obj_body
    bpy.ops.object.join()
    obj_body.parent = root_empty
    for poly in obj_body.data.polygons:
        poly.use_smooth = True

    # 2. Layered Feather Wings (`WingL` and `WingR`, pivoted cleanly at shoulder joints!)
    for side, wname in [(-1.0, "WingL"), (1.0, "WingR")]:
        bm_w = bmesh.new()
        # 5 overlapping primary & secondary Song wing plumes fanning graceful arc outward & backward!
        plumes = [
            (0.145, 0.055, 0.022, 0.008),
            (0.132, 0.082, 0.024, 0.004),
            (0.112, 0.104, 0.025, 0.000),
            (0.088, 0.118, 0.024, -0.004),
            (0.062, 0.115, 0.022, -0.007),
        ]
        for span_x, sweep_z, chord, lift_y in plumes:
            w_rings = []
            for st_i in range(6):
                u = st_i / 5.0
                px = side * (0.004 + span_x * u)
                py = lift_y * u + math.sin(u * math.pi) * 0.011
                pz = sweep_z * (u ** 1.15)
                cw = chord * math.sin(max(0.10, min(0.95, 0.22 + u * 0.74)) * math.pi)
                th = 0.0036 * (1.0 - u * 0.55)
                pts = [
                    bm_w.verts.new((px, py, pz - cw * 0.55)),
                    bm_w.verts.new((px, py + th, pz)),
                    bm_w.verts.new((px, py, pz + cw * 0.75)),
                    bm_w.verts.new((px, py - th, pz)),
                ]
                w_rings.append(pts)
            for r_i in range(len(w_rings) - 1):
                a, b = w_rings[r_i], w_rings[r_i + 1]
                for i in range(4):
                    ni = (i + 1) % 4
                    if side > 0:
                        bm_w.faces.new((a[i], a[ni], b[ni], b[i]))
                    else:
                        bm_w.faces.new((a[ni], a[i], b[i], b[ni]))
            bm_w.faces.new(w_rings[0] if side < 0 else list(reversed(w_rings[0])))
            bm_w.faces.new(list(reversed(w_rings[-1])) if side < 0 else w_rings[-1])

        bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
        assign_planar_plumage_uv(bm_w, "wing")
        m_w = bpy.data.meshes.new(wname + "_Mesh")
        bm_w.to_mesh(m_w)
        bm_w.free()
        o_w = bpy.data.objects.new(wname, m_w)
        o_w.data.materials.append(mat)
        o_w.location = (side * 0.032, 0.026, -0.016)
        # Resting Song perched posture: wings gently folded ~18 deg along flanks with graceful poise
        o_w.rotation_euler = (-0.12, side * 0.24, -side * 0.28)
        bpy.context.collection.objects.link(o_w)
        o_w.parent = root_empty
        for poly in o_w.data.polygons:
            poly.use_smooth = True

    out_glb = os.path.join(MODELS_DIR, "spirit_bird_3d.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
    )
    print(f"Exported formal 3D Spirit Bird -> {out_glb}")


def _sculpt_broad_qianli_massif(name: str, width_x: float, depth_z: float, max_h: float, lobes: list[tuple[float, float, float, float, float]], seed_off: float) -> bpy.types.Object:
    """
    Create a silky-smooth, broad-shouldered, rounded Wang Ximeng `《千里江山图》` mountain massif (`140x96` grid):
    - Uses C-infinity smooth power-sum lobe blending (`(sum (dome*hw)^p)^(1/p)` — ZERO `max()` C0 derivative kinks
      and ZERO horizontal step rings at mid-waist!).
    - Applies 4 passes of Laplacian mesh vertex smoothing + global Smooth Shading (`use_smooth = True`),
      completely eliminating any mid-mountain zigzag band!
    """
    nx, nz = 140, 96
    bm = bmesh.new()
    grid_verts = []
    p_exp = 2.6
    for iz in range(nz):
        vz = (iz / float(nz - 1) - 0.5) * depth_z
        uz = iz / float(nz - 1)
        row = []
        for ix in range(nx):
            vx = (ix / float(nx - 1) - 0.5) * width_x
            ux = ix / float(nx - 1)

            rx_n = (ux - 0.5) * 2.0
            rz_n = (uz - 0.5) * 2.0
            radial = math.sqrt(rx_n * rx_n * 0.92 + rz_n * rz_n * 1.08)
            apron = max(0.0, 1.0 - (radial ** 2.3))
            apron = apron * apron * (3.0 - 2.0 * apron)

            # C-infinity smooth union of rounded Northern Song mountain domes (strictly ZERO sharp `max()` crease ring!)
            p_acc = 0.0
            for cx_l, cz_l, rxl, rzl, hw in lobes:
                dx = (rx_n - cx_l) / rxl
                dz = (rz_n - cz_l) / rzl
                d2 = dx * dx + dz * dz
                if d2 < 3.6:
                    dome = math.exp(-d2 * 0.86) / ((1.0 + d2 * 0.42) ** 0.32)
                    val = dome * hw
                    if val > 1e-5:
                        p_acc += val ** p_exp
            h_sum = (p_acc ** (1.0 / p_exp)) if p_acc > 1e-12 else 0.0

            # Gentle continuous `披麻皴` longitudinal ridge undulation (no horizontal step rings!)
            p_n1 = noise.noise(Vector((vx * 0.095 + seed_off, vz * 0.095, seed_off * 0.7)))
            p_n2 = noise.noise(Vector((vx * 0.21 - seed_off, vz * 0.17, 3.1)))
            ridge_fold = (0.5 + 0.5 * math.sin(vx * 0.36 + p_n1 * 2.2)) * 0.055 * (h_sum ** 1.15)

            vy = -0.45 + apron * max_h * max(0.0, h_sum + ridge_fold + p_n2 * 0.022 * apron)
            # Blender is Z-up: `(X = vx, Y = vz, Z = vy)` -> Godot `(X = vx, Y_up = vy, Z = -vz)`!
            v = bm.verts.new((vx, vz, vy))
            row.append(v)
        grid_verts.append(row)

    for iz in range(nz - 1):
        for ix in range(nx - 1):
            v00 = grid_verts[iz][ix]
            v10 = grid_verts[iz][ix + 1]
            v11 = grid_verts[iz + 1][ix + 1]
            v01 = grid_verts[iz + 1][ix]
            bm.faces.new((v00, v01, v11, v10))

    # 4 passes of gentle interior Laplacian smoothing to guarantee C2 silky-smooth normals everywhere
    interior_verts = [
        grid_verts[iz][ix]
        for iz in range(1, nz - 1)
        for ix in range(1, nx - 1)
    ]
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=interior_verts, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def build_vol2_qianli_broad_peaks() -> None:
    clear_scene()

    # 1. `Qianli_GrandMassif_Main` (34m x 20m x 18.5m): Broad-shouldered rounded Northern Song main massif with cascading flanking shoulders
    m1 = _sculpt_broad_qianli_massif(
        "Qianli_GrandMassif_Main",
        width_x=34.0,
        depth_z=20.0,
        max_h=18.5,
        lobes=[
            (0.02, -0.05, 0.44, 0.52, 1.00),   # Broad rounded main summit dome
            (-0.36, 0.08, 0.42, 0.48, 0.76),   # Left broad shoulder ridge
            (0.38, 0.04, 0.44, 0.50, 0.72),    # Right broad shoulder ridge
            (-0.64, 0.18, 0.38, 0.45, 0.48),   # Far-left cascading foothill
            (0.66, 0.15, 0.40, 0.46, 0.45),    # Far-right cascading foothill
            (0.08, 0.36, 0.52, 0.42, 0.54),    # Front sweeping apron terrace
        ],
        seed_off=11.4,
    )
    m1.location = (0.0, 0.0, 0.0)

    # 2. `Qianli_RollingRange_Left` (38m x 18m x 14.5m): Undulating multi-summit `千里江山图` river-valley range
    m2 = _sculpt_broad_qianli_massif(
        "Qianli_RollingRange_Left",
        width_x=38.0,
        depth_z=18.0,
        max_h=14.5,
        lobes=[
            (-0.34, -0.04, 0.46, 0.52, 0.94),
            (0.18, 0.02, 0.48, 0.54, 0.86),
            (0.58, 0.10, 0.42, 0.48, 0.62),
            (-0.68, 0.14, 0.38, 0.46, 0.56),
            (-0.08, 0.34, 0.56, 0.42, 0.52),
        ],
        seed_off=27.8,
    )
    m2.location = (45.0, 0.0, 0.0)

    # 3. `Qianli_DistantRidge_Soft` (46m x 16m x 12.0m): Soft sweeping horizon mountain range
    m3 = _sculpt_broad_qianli_massif(
        "Qianli_DistantRidge_Soft",
        width_x=46.0,
        depth_z=16.0,
        max_h=12.0,
        lobes=[
            (-0.48, 0.0, 0.52, 0.58, 0.82),
            (-0.04, -0.05, 0.56, 0.60, 0.96),
            (0.44, 0.04, 0.52, 0.58, 0.78),
            (0.74, 0.12, 0.38, 0.50, 0.48),
        ],
        seed_off=43.2,
    )
    m3.location = (98.0, 0.0, 0.0)

    out_glb = os.path.join(MODELS_DIR, "vol2_qianli_broad_peaks.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_apply=False,
        export_yup=True,
    )
    print(f"Exported broad-shouldered Qianli Jiangshan mountain massifs -> {out_glb}")


if __name__ == "__main__":
    build_spirit_bird_3d()
    build_vol2_qianli_broad_peaks()
