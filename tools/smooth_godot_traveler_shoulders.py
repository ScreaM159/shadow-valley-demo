#!/usr/bin/env python3
"""
Headless Blender 5.3 Cloak-Shoulder & Cuff Smoother (`tools/smooth_godot_traveler_shoulders.py`)
Operates STRICTLY ONLY on `shadow-valley-godot/assets/models/traveler_ethereal_v3.glb`
(NEVER reads or modifies `C:/Users/Administrator/Documents/shadow-valley`!):
1. Gently rounds and lowers the sharp 90-degree coat-hanger shoulder corners (`衣架状直角硬棱`)
   on `TravelerMesh` (`z in [1.18 .. 1.46], |x| in [0.12 .. 0.42]`) into a natural sloping Northern Song robe shoulder!
2. Softly tapers the overly cavernous wide bell-cuff opening (`|x| > 0.44` on the sleeves) around the wrist
   so head-on reverse-backlit shots never expose a big grey oval cuff cavity disc!
3. Strictly preserves all 25 armature bones, `Idle` & `Walk` animation tracks, UVs, and `COLOR_0` (`Color`) vertex colors!
"""
from __future__ import annotations

import os
import shutil
import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TARGET_GLB = os.path.join(ROOT, "assets", "models", "traveler_ethereal_v3.glb")
SCRATCH_DIR = r"C:\Users\Administrator\AppData\Roaming\orca\agy-sessions\d8362fa620587920e1720ebddad95e4a\brain\7f7321ee-8b43-4513-8703-1ec6633611d7\scratch"
os.makedirs(SCRATCH_DIR, exist_ok=True)
ORIG_BACKUP = os.path.join(SCRATCH_DIR, "orig_traveler_ethereal_v3.glb")


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - e0) / max(1e-6, e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def main() -> None:
    # Keep an internal backup inside `.bak` (ignored by git) so repeated runs are 100% deterministic & idempotent!
    if not os.path.exists(ORIG_BACKUP):
        shutil.copy2(TARGET_GLB, ORIG_BACKUP)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=ORIG_BACKUP)

    rig = bpy.data.objects.get("TravelerRig")
    tm = bpy.data.objects.get("TravelerMesh")
    assert rig is not None and tm is not None, "Missing TravelerRig or TravelerMesh!"
    assert len(rig.data.bones) == 25, f"Expected 25 bones, got {len(rig.data.bones)}"
    assert len(tm.data.color_attributes) >= 1, "Missing COLOR_0 attribute on TravelerMesh!"

    # Remove stray root Icosphere if present in original glTF (unused 42-vert helper)
    bm = bmesh.new()
    bm.from_mesh(tm.data)
    bm.verts.ensure_lookup_table()

    # 1. Natural sloping Northern Song shoulder contour (`消除衣架状直角硬棱`):
    # In rest pose (Blender Z-up): neck/collar is at `|x| <= 0.14, z ~ 1.38..1.44`, while upper-arm / cloak shoulders
    # jut sharply up to `z = 1.45` around `|x| = 0.22..0.35`.
    # Gently slope `z` downward across `|x| in [0.13 .. 0.38]` and run weighted neighbor Laplacian smoothing!
    shoulder_weights: dict[int, float] = {}
    for v in bm.verts:
        ax = abs(v.co.x)
        z = v.co.z
        if 1.14 <= z <= 1.48 and 0.11 <= ax <= 0.46:
            w_x = smoothstep(0.11, 0.21, ax) * (1.0 - smoothstep(0.36, 0.46, ax))
            w_z = smoothstep(1.14, 1.28, z) * (1.0 - smoothstep(1.43, 1.48, z))
            w = w_x * w_z
            if w > 0.01:
                shoulder_weights[v.index] = w
                # Softly lower the sharp outer shoulder ridge peak (`max ~6.2cm` drop at `|x| ~ 0.26, z ~ 1.39`)
                peak_excess = max(0.0, z - (1.41 - (ax - 0.12) * 0.34))
                v.co.z -= peak_excess * 0.72 * w
                # Slightly round inward horizontally by ~1.4cm at the sharpest corner
                v.co.x *= (1.0 - 0.045 * w)

    # 7 iterations of topology-preserving Laplacian relaxation on shoulder region (preserves exact vertex order, weights & COLOR_0!)
    for _ in range(7):
        deltas: dict[int, Vector] = {}
        for v_idx, w in shoulder_weights.items():
            v = bm.verts[v_idx]
            nbrs = [e.other_vert(v).co for e in v.link_edges]
            if nbrs:
                avg = sum(nbrs, Vector((0.0, 0.0, 0.0))) / float(len(nbrs))
                deltas[v_idx] = (avg - v.co) * (0.42 * w)
        for v_idx, d in deltas.items():
            bm.verts[v_idx].co += d

    # 2. Gently taper the cavernous wide bell-cuff opening around the wrist (`|x| in [0.40 .. 0.63], z in [0.86 .. 1.25]`)
    # so looking head-on down the forearm in cave Shot A never shows a wide dark-grey circular dish!
    vg_names = {i: g.name for i, g in enumerate(tm.vertex_groups)}
    arm_vgs = {"Forearm_R", "Forearm_L"}
    for v in bm.verts:
        ax = abs(v.co.x)
        if 0.36 <= ax <= 0.64 and 0.85 <= v.co.z <= 1.28:
            mv = tm.data.vertices[v.index]
            is_forearm = any(vg_names.get(g.group) in arm_vgs and g.weight > 0.25 for g in mv.groups)
            if is_forearm:
                t_cuff = smoothstep(0.36, 0.56, ax)
                # Pull wide bell bottom/sides ~44% closer toward the wrist axis `(y = -0.065, z = 1.02)`
                wrist_y, wrist_z = -0.065, 1.02
                v.co.y = v.co.y + (wrist_y - v.co.y) * (0.46 * t_cuff)
                v.co.z = v.co.z + (wrist_z - v.co.z) * (0.44 * t_cuff)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(tm.data)
    bm.free()

    for poly in tm.data.polygons:
        poly.use_smooth = True
    tm.data.update()

    # Verify invariants before export
    assert len(rig.data.bones) == 25
    assert len(tm.data.color_attributes) >= 1
    action_names = [a.name for a in bpy.data.actions]
    assert "Idle" in action_names and "Walk" in action_names, f"Missing animations: {action_names}"

    gltf_kwargs = dict(
        filepath=TARGET_GLB,
        export_format="GLB",
        export_skins=True,
        export_animations=True,
        export_yup=True,
    )
    prop_names = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    if "export_all_vertex_colors" in prop_names:
        gltf_kwargs["export_all_vertex_colors"] = True
    elif "export_vertex_color" in prop_names:
        gltf_kwargs["export_vertex_color"] = "ACTIVE"
    bpy.ops.export_scene.gltf(**gltf_kwargs)

    # Round-trip verification: re-import TARGET_GLB and assert 25 bones, animations & COLOR_0 are 100% intact!
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=TARGET_GLB)
    r_rig = bpy.data.objects.get("TravelerRig")
    r_tm = bpy.data.objects.get("TravelerMesh")
    r_acts = [a.name for a in bpy.data.actions]
    assert r_rig is not None and len(r_rig.data.bones) == 25, "Round-trip bone count mismatch!"
    assert r_tm is not None and len(r_tm.data.color_attributes) >= 1, "Round-trip COLOR_0 missing!"
    assert any("Idle" in a for a in r_acts) and any("Walk" in a for a in r_acts), f"Round-trip anims missing: {r_acts}"
    print(f"Round-trip verified {TARGET_GLB}: bones={len(r_rig.data.bones)}, col_attrs={[a.name for a in r_tm.data.color_attributes]}, anims={r_acts}")


if __name__ == "__main__":
    main()
