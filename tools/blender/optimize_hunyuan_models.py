"""
Blender 5.3.0 Batch Optimization & Normalization Pipeline for 《影谷长卷》(Shadow Valley)
Node 2 Art Gate — 5 Hunyuan 3D `.glb` Assets -> `assets/models/opt/`.

Never modifies original `assets/models/*.glb` files (read-only input).
Outputs normalized, real-world metric, grounded (Y=0 in glTF Y-up), decimated,
1024px-textured core glTF 2.0 `.glb` files to `assets/models/opt/`, and also copies
the two precision Blender PoC assets (`palace_lantern.glb`, `water_pavilion_window.glb`)
into `assets/models/opt/` for a unified runtime asset directory.
"""

from __future__ import annotations
from collections import deque
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import bpy
import bmesh
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SRC_DIR = os.path.join(PROJECT_ROOT, "assets", "models")
OPT_DIR = os.path.join(SRC_DIR, "opt")
REPORT_JSON = os.path.join(tempfile.gettempdir(), "shadow_valley_node2_opt_metrics.json")

# Normalization specs (dimensions in meters; Blender Z-up -> glTF Y-up on export)
MODEL_SPECS = [
    {
        "filename": "wupeng_boat.glb",
        "obj_name": "WupengBoat",
        "mat_name": "Mat_WupengBoat",
        # Raw boat runs along Blender Y; +90 deg around Z aligns length along X,
        # placing the weathered bamboo-canopy side facing Blender -Y (glTF +Z front).
        "rot_z_deg": 90.0,
        "scale_axis": "X",
        "target_m": 4.30,
        "target_tris": 13500,
        "min_tris": 10000,
        "max_tris": 16000,
        "max_mb": 2.5,
        "tex_size": 1024,
        "jpeg_quality": 84,
    },
    {
        "filename": "pavilion.glb",
        "obj_name": "Pavilion",
        "mat_name": "Mat_Pavilion",
        # Raw pavilion front stone stairs already face Blender -Y (glTF +Z).
        "rot_z_deg": 0.0,
        "scale_axis": "Z",
        "target_m": 4.40,
        "target_tris": 20500,
        "min_tris": 16000,
        "max_tris": 24000,
        "max_mb": 3.0,
        "tex_size": 1024,
        "jpeg_quality": 85,
    },
    {
        "filename": "cliff_rock.glb",
        "obj_name": "CliffRock",
        "mat_name": "Mat_CliffRock",
        # Raw cliff rock already has axe-cut front facing -Y (glTF +Z) and flat top terrace at +Z.
        "rot_z_deg": 0.0,
        "scale_axis": "Z",
        "target_m": 3.20,
        "target_tris": 12800,
        "min_tris": 10000,
        "max_tris": 15000,
        "max_mb": 2.5,
        "tex_size": 1024,
        "jpeg_quality": 85,
    },
    {
        "filename": "pine_winter.glb",
        "obj_name": "PineWinter",
        "mat_name": "Mat_PineWinter",
        # Raw gnarled winter pine spreads widest along X, facing -Y (glTF +Z).
        "rot_z_deg": 0.0,
        "scale_axis": "Z",
        "target_m": 5.20,
        "target_tris": 15200,
        "min_tris": 12000,
        "max_tris": 18000,
        "max_mb": 2.0,
        "tex_size": 1024,
        "jpeg_quality": 85,
        "keep_main_component_only": True,
    },
    {
        "filename": "bonfire_brazier.glb",
        "obj_name": "BonfireBrazier",
        "mat_name": "Mat_BonfireBrazier",
        "rot_z_deg": 0.0,
        "scale_axis": "Z",
        "target_m": 1.05,
        "target_tris": 11200,
        "min_tris": 8000,
        "max_tris": 14000,
        "max_mb": 2.0,
        "tex_size": 1024,
        "jpeg_quality": 85,
    },
]

POC_COPY_FILES = [
    "palace_lantern.glb",
    "water_pavilion_window.glb",
]


def measure_meshes(mesh_objs: list[bpy.types.Object]) -> dict:
    deps = bpy.context.evaluated_depsgraph_get()
    tris = 0
    verts = 0
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for obj in mesh_objs:
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
        verts += len(mesh.vertices)
        for v in mesh.vertices:
            wp = obj.matrix_world @ v.co
            if wp.x < bmin.x: bmin.x = wp.x
            if wp.y < bmin.y: bmin.y = wp.y
            if wp.z < bmin.z: bmin.z = wp.z
            if wp.x > bmax.x: bmax.x = wp.x
            if wp.y > bmax.y: bmax.y = wp.y
            if wp.z > bmax.z: bmax.z = wp.z
        ev.to_mesh_clear()
    sz = bmax - bmin
    return {
        "tris": tris,
        "verts": verts,
        "bmin": [bmin.x, bmin.y, bmin.z],
        "bmax": [bmax.x, bmax.y, bmax.z],
        "size_blender_xyz": [sz.x, sz.y, sz.z],
        # glTF Y-up mapping: (X_gltf, Y_gltf, Z_gltf) = (X_bl, Z_bl, -Y_bl)
        "size_gltf_xyz": [sz.x, sz.z, sz.y],
    }


def resize_and_replace_images(max_dim: int, jpeg_quality: int) -> tuple[list[dict], str]:
    """
    Extract packed 4096px textures, high-quality LANCZOS downsample to <= max_dim JPEG
    using system Python + Pillow, load fresh images into Blender, rebind all shader nodes,
    and purge old 4096px image datablocks.
    """
    info = []
    tmp_dir = tempfile.mkdtemp(prefix="sv_tex_opt_")
    old_to_new: dict[bpy.types.Image, bpy.types.Image] = {}

    # Detect which images are used as Normal maps (give them higher chroma/quality)
    normal_images: set[bpy.types.Image] = set()
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for link in mat.node_tree.links:
            if link.to_node.type == 'NORMAL_MAP' and link.from_node.type == 'TEX_IMAGE' and link.from_node.image:
                normal_images.add(link.from_node.image)

    pil_script = (
        "import sys; from PIL import Image; "
        "src, dst, w, h, q, sub = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]); "
        "im = Image.open(src).convert('RGB'); "
        "im = im.resize((w, h), Image.Resampling.LANCZOS); "
        "im.save(dst, format='JPEG', quality=q, optimize=True, subsampling=sub)"
    )

    for idx, img in enumerate(list(bpy.data.images)):
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        orig_w, orig_h = img.size[0], img.size[1]
        cspace = img.colorspace_settings.name
        is_normal = img in normal_images

        scale = min(1.0, max_dim / float(max(orig_w, orig_h)))
        new_w = max(64, int(round(orig_w * scale)))
        new_h = max(64, int(round(orig_h * scale)))

        raw_path = os.path.join(tmp_dir, f"raw_{idx}.bin")
        opt_path = os.path.join(tmp_dir, f"opt_{idx}.jpg")

        if img.packed_file is not None:
            with open(raw_path, "wb") as f:
                f.write(img.packed_file.data)
        else:
            img.save_render(raw_path)

        q = min(90, jpeg_quality + 4) if is_normal else jpeg_quality
        sub = 0 if is_normal else 1
        subprocess.run(
            ["python", "-c", pil_script, raw_path, opt_path, str(new_w), str(new_h), str(q), str(sub)],
            check=True,
        )

        new_img = bpy.data.images.load(opt_path, check_existing=False)
        new_img.name = f"{img.name}_1k"
        new_img.colorspace_settings.name = cspace
        new_img.pack()
        old_to_new[img] = new_img

        info.append({
            "name": new_img.name,
            "orig": [orig_w, orig_h],
            "opt": [new_img.size[0], new_img.size[1]],
            "colorspace": cspace,
            "is_normal": is_normal,
            "jpg_kb": round(os.path.getsize(opt_path) / 1024.0, 1),
        })

    # Rebind all ShaderNodeTexImage nodes from old 4k images to new 1k images
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image in old_to_new:
                node.image = old_to_new[node.image]

    # Remove old 4k image datablocks so they cannot leak into GLB
    for old_img in list(old_to_new.keys()):
        bpy.data.images.remove(old_img, do_unlink=True)

    return info, tmp_dir


def optimize_single_model(spec: dict) -> dict:
    src_path = os.path.join(SRC_DIR, spec["filename"])
    dst_path = os.path.join(OPT_DIR, spec["filename"])
    assert os.path.exists(src_path), f"Missing source GLB: {src_path}"

    orig_bytes = os.path.getsize(src_path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0

    bpy.ops.import_scene.gltf(filepath=src_path)

    mesh_objs = [o for o in scene.objects if o.type == 'MESH']
    assert len(mesh_objs) >= 1, f"No meshes found in {src_path}"

    # Remove non-mesh empties by baking world transforms into meshes first
    for o in mesh_objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw

    for o in list(scene.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)

    # Join if multiple mesh objects exist
    bpy.ops.object.select_all(action='DESELECT')
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = spec["obj_name"]
    obj.data.name = spec["obj_name"] + "_Mesh"

    # Apply any existing transform into mesh geometry
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Clear imported custom split normals so post-decimation normals always match triangle winding!
    if obj.data.has_custom_normals:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bpy.ops.object.mode_set(mode='OBJECT')

    raw_stats = measure_meshes([obj])

    # 1. Orient, uniformly scale to physical meters, center X/Y, ground min Z = 0
    rot_z = math.radians(spec["rot_z_deg"])
    bm = bmesh.new()
    bm.from_mesh(obj.data)

    if abs(rot_z) > 1e-6:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0.0, 0.0, 0.0), matrix=Matrix.Rotation(rot_z, 3, 'Z'))

    # Compute bounds after rotation
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    sx = max(xs) - min(xs)
    sy = max(ys) - min(ys)
    sz = max(zs) - min(zs)

    axis_map = {"X": sx, "Y": sy, "Z": sz}
    cur_span = axis_map[spec["scale_axis"]]
    scale_factor = spec["target_m"] / cur_span

    # Scale uniformly around origin
    bmesh.ops.scale(bm, vec=(scale_factor, scale_factor, scale_factor), verts=bm.verts)

    # Recompute bounds and ground Z=0, center X=0, Y=0
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    bmesh.ops.translate(bm, vec=(-cx, -cy, -min_z), verts=bm.verts)

    # Weld coincident UV-split vertices so Decimate collapses cleanly without cracking seams!
    # BMesh preserves per-loop UV coordinates during remove_doubles.
    before_verts = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00025)
    after_weld_verts = len(bm.verts)

    # Optionally strip disconnected floating debris islands (e.g. pine_winter floating twig specks!)
    removed_islands = 0
    removed_island_verts = 0
    if spec.get("keep_main_component_only"):
        bm.verts.ensure_lookup_table()
        visited = [False] * len(bm.verts)
        comps = []
        for i, v in enumerate(bm.verts):
            if visited[i]:
                continue
            q = deque([v])
            visited[i] = True
            comp_verts = []
            while q:
                cur = q.popleft()
                comp_verts.append(cur)
                for e in cur.link_edges:
                    ov = e.other_vert(cur)
                    if not visited[ov.index]:
                        visited[ov.index] = True
                        q.append(ov)
            comps.append(comp_verts)
        comps.sort(key=len, reverse=True)
        if len(comps) > 1:
            to_del = []
            for comp in comps[1:]:
                removed_islands += 1
                removed_island_verts += len(comp)
                to_del.extend(comp)
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
            print(f"[CleanIslands] {spec['filename']}: removed {removed_islands} floating islands ({removed_island_verts} verts); kept main trunk ({len(comps[0])} verts)")

    # Ensure all faces have clean smooth shading with sharp-angle crease support
    for f in bm.faces:
        f.smooth = True

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # 2. Decimate to hit exact target triangle budget while preserving UVs and silhouette
    cur_tris = measure_meshes([obj])["tris"]
    ratio = min(1.0, spec["target_tris"] / float(max(1, cur_tris)))

    mod = obj.modifiers.new(name="OptimizeDecimate", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.use_collapse_triangulate = True
    mod.ratio = ratio

    # Test evaluated triangle count; refine ratio once if needed
    eval_tris = measure_meshes([obj])["tris"]
    if eval_tris > spec["max_tris"] or eval_tris < spec["min_tris"]:
        # Binary search ratio cleanly in 6 steps
        lo, hi = 0.04, 1.0
        best_r = ratio
        for _ in range(7):
            mid = 0.5 * (lo + hi)
            mod.ratio = mid
            t = measure_meshes([obj])["tris"]
            best_r = mid
            if t > spec["target_tris"]:
                hi = mid
            else:
                lo = mid
        mod.ratio = best_r

    bpy.ops.object.modifier_apply(modifier=mod.name)

    # Re-normalize exact target physical dimension & re-ground min Z = 0 after decimation
    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    bmesh.ops.dissolve_degenerate(bm2, edges=bm2.edges, dist=1e-5)

    # Second island sweep post-decimation in case collapse pinched off any tiny loose twig
    if spec.get("keep_main_component_only"):
        bm2.verts.ensure_lookup_table()
        visited2 = [False] * len(bm2.verts)
        comps2 = []
        for i, v in enumerate(bm2.verts):
            if visited2[i]:
                continue
            q = deque([v])
            visited2[i] = True
            cv = []
            while q:
                cur = q.popleft()
                cv.append(cur)
                for e in cur.link_edges:
                    ov = e.other_vert(cur)
                    if not visited2[ov.index]:
                        visited2[ov.index] = True
                        q.append(ov)
            comps2.append(cv)
        comps2.sort(key=len, reverse=True)
        if len(comps2) > 1:
            extra_del = [v for comp in comps2[1:] for v in comp]
            bmesh.ops.delete(bm2, geom=extra_del, context='VERTS')
            print(f"[CleanIslandsPost] {spec['filename']}: removed {len(comps2)-1} post-decimate loose islands ({len(extra_del)} verts)")

    xs2 = [v.co.x for v in bm2.verts]
    ys2 = [v.co.y for v in bm2.verts]
    zs2 = [v.co.z for v in bm2.verts]
    span2 = {"X": max(xs2) - min(xs2), "Y": max(ys2) - min(ys2), "Z": max(zs2) - min(zs2)}[spec["scale_axis"]]
    if span2 > 1e-6:
        corr = spec["target_m"] / span2
        if abs(corr - 1.0) > 0.002:
            bmesh.ops.scale(bm2, vec=(corr, corr, corr), verts=bm2.verts)
            scale_factor *= corr

    xs2 = [v.co.x for v in bm2.verts]
    ys2 = [v.co.y for v in bm2.verts]
    zs2 = [v.co.z for v in bm2.verts]
    cx2 = 0.5 * (min(xs2) + max(xs2))
    cy2 = 0.5 * (min(ys2) + max(ys2))
    min_z2 = min(zs2)
    bmesh.ops.translate(bm2, vec=(-cx2, -cy2, -min_z2), verts=bm2.verts)

    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    sharp_thresh = math.radians(62.0)
    for f in bm2.faces:
        f.smooth = True
    for e in bm2.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) <= sharp_thresh
        else:
            e.smooth = False
    bm2.to_mesh(obj.data)
    bm2.free()
    obj.data.validate(verbose=False, clean_customdata=False)
    obj.data.update()

    # Rename material cleanly
    for mat in obj.data.materials:
        if mat is not None:
            mat.name = spec["mat_name"]

    # 3. Downscale embedded textures to 1024px LANCZOS JPEG and purge old 4k images
    tex_info, tmp_tex_dir = resize_and_replace_images(spec["tex_size"], spec["jpeg_quality"])

    try:
        # 4. Export core glTF 2.0 binary `.glb` (`AUTO` keeps our pre-encoded 1k JPEGs intact!)
        os.makedirs(OPT_DIR, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=dst_path,
            export_format='GLB',
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            export_image_format='AUTO',
            export_cameras=False,
            export_lights=False,
            export_unused_images=False,
            export_unused_textures=False,
        )

        opt_stats = measure_meshes([obj])
        opt_bytes = os.path.getsize(dst_path)

        # If file size still exceeds budget, re-export with JPEG quality reduction
        q = spec["jpeg_quality"]
        while opt_bytes > spec["max_mb"] * 1024 * 1024 and q >= 68:
            q -= 6
            bpy.ops.export_scene.gltf(
                filepath=dst_path,
                export_format='GLB',
                export_yup=True,
                export_apply=True,
                export_texcoords=True,
                export_normals=True,
                export_materials='EXPORT',
                export_image_format='JPEG',
                export_jpeg_quality=q,
                export_cameras=False,
                export_lights=False,
                export_unused_images=False,
                export_unused_textures=False,
            )
            opt_bytes = os.path.getsize(dst_path)
    finally:
        shutil.rmtree(tmp_tex_dir, ignore_errors=True)

    result = {
        "filename": spec["filename"],
        "orig_bytes": orig_bytes,
        "orig_mb": round(orig_bytes / (1024 * 1024), 3),
        "opt_bytes": opt_bytes,
        "opt_mb": round(opt_bytes / (1024 * 1024), 3),
        "orig_tris": raw_stats["tris"],
        "orig_verts": raw_stats["verts"],
        "weld_verts_before": before_verts,
        "weld_verts_after": after_weld_verts,
        "opt_tris": opt_stats["tris"],
        "opt_verts": opt_stats["verts"],
        "scale_factor": round(scale_factor, 4),
        "rot_z_deg": spec["rot_z_deg"],
        "size_gltf_m": [round(v, 4) for v in opt_stats["size_gltf_xyz"]],
        "min_y_gltf_m": round(opt_stats["bmin"][2], 6),
        "jpeg_quality": q,
        "textures": tex_info,
        "within_tri_budget": spec["min_tris"] <= opt_stats["tris"] <= spec["max_tris"],
        "within_size_budget": opt_bytes <= spec["max_mb"] * 1024 * 1024,
        "removed_floating_islands": removed_islands,
        "removed_island_verts": removed_island_verts,
    }
    print(
        f"[Optimize] {spec['filename']}: {result['orig_mb']:.2f}MB ({result['orig_tris']} tris) -> "
        f"{result['opt_mb']:.2f}MB ({result['opt_tris']} tris) | glTF size={result['size_gltf_m']} m | "
        f"minY={result['min_y_gltf_m']} | OK={result['within_tri_budget'] and result['within_size_budget']}"
    )
    return result


def main() -> None:
    os.makedirs(OPT_DIR, exist_ok=True)
    results = []
    for spec in MODEL_SPECS:
        results.append(optimize_single_model(spec))

    # Copy the two Blender PoC precision models into `assets/models/opt/`
    copied = []
    for fname in POC_COPY_FILES:
        src = os.path.join(SRC_DIR, fname)
        dst = os.path.join(OPT_DIR, fname)
        shutil.copy2(src, dst)
        copied.append({
            "filename": fname,
            "bytes": os.path.getsize(dst),
            "kb": round(os.path.getsize(dst) / 1024.0, 1),
        })
        print(f"[CopyPoC] {fname} -> assets/models/opt/{fname} ({copied[-1]['kb']} KB)")

    summary = {"optimized": results, "copied": copied}
    with open(REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    print(f"[Done] Wrote optimization metrics to {REPORT_JSON}")

    for r in results:
        if not r["within_tri_budget"] or not r["within_size_budget"]:
            raise RuntimeError(f"Budget check failed for {r['filename']}: {r}")


if __name__ == "__main__":
    main()
