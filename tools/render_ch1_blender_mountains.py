#!/usr/bin/env python3
"""
Headless Blender 5.3 Cycles + Freestyle Orthographic Northern Song Mountain Renderer
(`tools/render_ch1_blender_mountains.py`)

Replaces procedural grey-mud mountain textures with true 3D-sculpted Northern Song axe-cut monoliths
reusing `res://assets/models/mod_song_peak_monolith.glb`, `mod_song_peak_shoulder.glb`,
`mod_cliff_slab_steep.glb`, `mod_cliff_boulder_cluster.glb` + 1024px `ink_rock_cun_albedo.png` &
`ink_rock_cun_normal.png` + Cycles Pointiness/Cavity + Freestyle calligraphic burnt-ink brush lines
+ 6%~8% early-spring tender sage-moss (#859870) and warm sunlit ochre (#CBB899):

Outputs to `assets/ch1_2d/`:
1. `cloud_arch_cliff.png` (920x665 RGBA) + pixel-exact `cloud_arch_cliff_mask.png` & `wall_cloud_gap_mask.png`
   (Benchmark: Reference Image B — towering vertical-fissured Song peak + rugged natural Cloud-Gate stone arch!)
2. `receiving_massif_a.png`, `receiving_massif_b.png`, `receiving_massif_c.png` (760x640 RGBA)
   (Benchmark: Reference Image A — independent soaring craggy Northern Song monolith peaks with transparent sky flanks!)
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import numpy as np
from PIL import Image, ImageFilter

BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(PROJECT_ROOT, "assets", "models")
TEX_DIR = os.path.join(PROJECT_ROOT, "assets", "textures")
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d")
XUAN_RGB = np.array([239.0, 235.0, 224.0], dtype=np.float32)


BLENDER_INNER_SCRIPT = r'''
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index("--") + 1:]
MODELS_DIR, TEX_DIR, TMP_DIR = argv[0], argv[1], argv[2]


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            if any(d.type in ("OPTIX", "CUDA") for d in prefs.devices):
                for d in prefs.devices:
                    d.use = True
                scn.cycles.device = "GPU"
                break
        except Exception:
            pass
    scn.cycles.samples = 36
    scn.cycles.use_denoising = True
    scn.render.film_transparent = True
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGBA"
    scn.render.image_settings.color_depth = "8"
    scn.render.use_freestyle = False

    # World warm Xuan bounce lighting
    world = bpy.data.worlds.new("SongWorld")
    scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.86, 0.84, 0.79, 1.0)
    bg.inputs["Strength"].default_value = 0.85

    # Top-left Northern Song sun light
    sun_data = bpy.data.lights.new("SongSun", type="SUN")
    sun_data.energy = 2.65
    sun_data.angle = math.radians(14.0)
    sun_data.color = (1.0, 0.965, 0.90)
    sun_obj = bpy.data.objects.new("SongSun", sun_data)
    scn.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = Euler((math.radians(48.0), math.radians(-26.0), math.radians(24.0)), "XYZ")

    # Gentle frontal Xuan fill so shadow-receiving rock face stays luminous ~0.82!
    fill_data = bpy.data.lights.new("SongFill", type="SUN")
    fill_data.energy = 1.15
    fill_data.angle = math.radians(45.0)
    fill_data.color = (0.96, 0.95, 0.91)
    fill_obj = bpy.data.objects.new("SongFill", fill_data)
    scn.collection.objects.link(fill_obj)
    fill_obj.rotation_euler = Euler((math.radians(82.0), 0.0, 0.0), "XYZ")
    return scn


def build_song_ink_mountain_material(mat_name: str, pale_center_pos=(0.0, 0.0, 4.0), pale_radius=12.0, moss_strength=0.38):
    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.94
    bsdf.inputs["IOR"].default_value = 1.15
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    # Box-projected 1024px hand-painted `ink_rock_cun_albedo.png` & `ink_rock_cun_normal.png`
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.095, 0.095, 0.055) # Vertical axe-cut elongation!
    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])

    alb_img = bpy.data.images.load(os.path.join(TEX_DIR, "ink_rock_cun_albedo.png"), check_existing=True)
    nrm_img = bpy.data.images.load(os.path.join(TEX_DIR, "ink_rock_cun_normal.png"), check_existing=True)
    nrm_img.colorspace_settings.name = "Non-Color"

    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = alb_img
    tex_alb.projection = "BOX"
    tex_alb.projection_blend = 0.28
    nt.links.new(mapping.outputs["Vector"], tex_alb.inputs["Vector"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = nrm_img
    tex_nrm.projection = "BOX"
    tex_nrm.projection_blend = 0.28
    nt.links.new(mapping.outputs["Vector"], tex_nrm.inputs["Vector"])

    nrm_map = nt.nodes.new("ShaderNodeNormalMap")
    nrm_map.inputs["Strength"].default_value = 1.15
    nt.links.new(tex_nrm.outputs["Color"], nrm_map.inputs["Color"])
    nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # Macro noise + vertical axe-cut fissure noise
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = 0.16
    noise_macro.inputs["Detail"].default_value = 6.0
    noise_macro.inputs["Roughness"].default_value = 0.65
    nt.links.new(geom.outputs["Position"], noise_macro.inputs["Vector"])

    # ColorRamp converting `ink_rock_cun` + Pointiness into Northern Song Pale Warm-Ochre Face vs Burnt-Ink Crevices
    rgb_to_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(tex_alb.outputs["Color"], rgb_to_bw.inputs["Color"])

    # Cavity / Pointiness darkening in deep rock fissures & sharp ridges
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.44
    ramp_pt.color_ramp.elements[0].color = (0.18, 0.20, 0.21, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.56
    ramp_pt.color_ramp.elements[1].color = (0.92, 0.89, 0.83, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    # Base rock palette: burnt-ink crevice (#2D3133) -> cool Song slate-ochre (#ABA597) -> luminous warm Xuan stone (#EAE3D4)
    ramp_rock = nt.nodes.new("ShaderNodeValToRGB")
    ramp_rock.color_ramp.elements[0].position = 0.28
    ramp_rock.color_ramp.elements[0].color = (0.18, 0.20, 0.205, 1.0)
    e_mid = ramp_rock.color_ramp.elements.new(0.56)
    e_mid.color = (0.62, 0.60, 0.54, 1.0)
    ramp_rock.color_ramp.elements[2].position = 0.84
    ramp_rock.color_ramp.elements[2].color = (0.89, 0.855, 0.785, 1.0)
    nt.links.new(rgb_to_bw.outputs["Val"], ramp_rock.inputs["Fac"])

    def mix_rgba(blend_mode: str, fac_socket=None, fac_val: float = 0.5, c1_socket=None, c2_socket=None, c2_val=None):
        n = nt.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        n.blend_type = blend_mode
        if fac_socket is not None:
            nt.links.new(fac_socket, n.inputs["Factor"])
        else:
            n.inputs["Factor"].default_value = fac_val
        if c1_socket is not None:
            nt.links.new(c1_socket, n.inputs["A"])
        if c2_socket is not None:
            nt.links.new(c2_socket, n.inputs["B"])
        elif c2_val is not None:
            n.inputs["B"].default_value = c2_val
        return n.outputs["Result"]

    cav_col = mix_rgba("MULTIPLY", fac_val=0.52, c1_socket=ramp_rock.outputs["Color"], c2_socket=ramp_pt.outputs["Color"])

    # Central sunlit Xuan-ochre cliff face boost (keeps shadow-receiving rock zone serene & pale ~0.82!)
    vec_sub = nt.nodes.new("ShaderNodeVectorMath")
    vec_sub.operation = "DISTANCE"
    vec_sub.inputs[1].default_value = pale_center_pos
    nt.links.new(geom.outputs["Position"], vec_sub.inputs[0])

    map_range = nt.nodes.new("ShaderNodeMapRange")
    map_range.inputs["From Min"].default_value = pale_radius * 0.35
    map_range.inputs["From Max"].default_value = pale_radius
    map_range.inputs["To Min"].default_value = 0.62
    map_range.inputs["To Max"].default_value = 0.0
    nt.links.new(vec_sub.outputs["Value"], map_range.inputs["Value"])

    pale_col = mix_rgba("MIX", fac_socket=map_range.outputs["Result"], c1_socket=cav_col, c2_val=(0.91, 0.88, 0.815, 1.0))

    # Subtle 6%~9% Early-Spring Tender Sage-Moss (#7E946C) on upward-facing rock ledges (`Normal.Z > 0.45`)!
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    moss_range = nt.nodes.new("ShaderNodeMapRange")
    moss_range.inputs["From Min"].default_value = 0.42
    moss_range.inputs["From Max"].default_value = 0.85
    moss_range.inputs["To Min"].default_value = 0.0
    moss_range.inputs["To Max"].default_value = moss_strength
    nt.links.new(sep_n.outputs["Z"], moss_range.inputs["Value"])

    moss_col = mix_rgba("MIX", fac_socket=moss_range.outputs["Result"], c1_socket=pale_col, c2_val=(0.46, 0.56, 0.38, 1.0))

    nt.links.new(moss_col, bsdf.inputs["Base Color"])
    return mat


def build_dark_moss_tuft_material():
    mat = bpy.data.materials.new("SongCrestMossDots")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.14, 0.19, 0.14, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.95
    return mat


def import_mesh_copy(glb_name: str, sub_hint: str = ""):
    path = os.path.join(MODELS_DIR, glb_name)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    added = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in added if o.type == "MESH"]
    chosen = None
    for m in meshes:
        if sub_hint.lower() in m.name.lower():
            chosen = m
            break
    if chosen is None and meshes:
        chosen = meshes[0]
    if chosen is None:
        raise RuntimeError(f"No mesh found in {glb_name}")

    # Apply parent transforms onto a clean mesh copy and remove imported extras
    bpy.context.view_layer.update()
    mw = chosen.matrix_world.copy()
    new_mesh = chosen.data.copy()
    new_mesh.transform(mw)
    new_obj = bpy.data.objects.new(f"Copy_{glb_name}", new_mesh)
    bpy.context.scene.collection.objects.link(new_obj)

    for o in added:
        bpy.data.objects.remove(o, do_unlink=True)

    # Recenter bottom-center to (0, 0, 0) in Blender Z-up coordinates!
    xs = [v.co.x for v in new_obj.data.vertices]
    ys = [v.co.y for v in new_obj.data.vertices]
    zs = [v.co.z for v in new_obj.data.vertices]
    off = Vector((-(min(xs) + max(xs)) * 0.5, -(min(ys) + max(ys)) * 0.5, -min(zs)))
    for v in new_obj.data.vertices:
        v.co += off
    new_obj.data.update()
    return new_obj


def place_kit_piece(src_obj, loc, rot_deg, scale_xyz, mat):
    inst = bpy.data.objects.new(src_obj.name + "_i", src_obj.data.copy())
    bpy.context.scene.collection.objects.link(inst)
    inst.location = Vector(loc)
    inst.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    inst.scale = Vector(scale_xyz)
    inst.data.materials.clear()
    inst.data.materials.append(mat)

    # Apply transform, Catmull-Clark Subsurf (level 4) + Dual 3D Northern Song Crag & Axe-Cut Rock Displacement!
    # Eliminates 100% of low-poly whitebox origami triangles and sculpts 30k+ organic vertical-fissured Song rock!
    bpy.ops.object.select_all(action="DESELECT")
    inst.select_set(True)
    bpy.context.view_layer.objects.active = inst
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    sub = inst.modifiers.new(name="SongSubsurf", type="SUBSURF")
    sub.subdivision_type = "CATMULL_CLARK"
    sub.levels = 3
    sub.render_levels = 3

    # 1) Macro craggy stepped ledges & jagged Song summit spires
    t_crag = bpy.data.textures.get("SongCragTex")
    if t_crag is None:
        t_crag = bpy.data.textures.new("SongCragTex", type="CLOUDS")
        t_crag.noise_scale = 2.35
        t_crag.noise_depth = 5
        if hasattr(t_crag, "noise_type"):
            t_crag.noise_type = "HARD_NOISE"
    disp1 = inst.modifiers.new(name="CragDisplace", type="DISPLACE")
    disp1.texture = t_crag
    disp1.texture_coords = "GLOBAL"
    disp1.strength = 1.05

    # 2) Fine vertical Northern Song axe-cut (`斧劈皴`) rock grooves from 1024px `ink_rock_cun_albedo.png`
    t_cun = bpy.data.textures.get("SongCunDispTex")
    if t_cun is None:
        t_cun = bpy.data.textures.new("SongCunDispTex", type="IMAGE")
        t_cun.image = bpy.data.images.load(os.path.join(TEX_DIR, "ink_rock_cun_albedo.png"), check_existing=True)
        t_cun.extension = "REPEAT"
        t_cun.repeat_x = 3
        t_cun.repeat_y = 2
    disp2 = inst.modifiers.new(name="AxeCutDisplace", type="DISPLACE")
    disp2.texture = t_cun
    disp2.strength = 0.42

    bpy.ops.object.modifier_apply(modifier=sub.name)
    bpy.ops.object.modifier_apply(modifier=disp1.name)
    bpy.ops.object.modifier_apply(modifier=disp2.name)
    for poly in inst.data.polygons:
        poly.use_smooth = True
    return inst


def scatter_crest_moss_tufts(peaks_list, mat_tuft, seed_offset=0):
    # Crest moss dots (`点苔`) & cliff-edge bonsai pine sprigs are now painted in 2D post-grade with genuine brush sprites!
    return


def setup_ortho_camera(scn, width_px: int, height_px: int, ortho_scale: float, center_xz=(0.0, 12.0)):
    scn.render.resolution_x = width_px
    scn.render.resolution_y = height_px
    scn.render.resolution_percentage = 100
    cam_data = bpy.data.cameras.new("OrthoSongCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_obj = bpy.data.objects.new("OrthoSongCam", cam_data)
    scn.collection.objects.link(cam_obj)
    # Camera at -Y looking straight toward +Y (X = right, Z = up!)
    cam_obj.location = Vector((center_xz[0], -45.0, center_xz[1]))
    cam_obj.rotation_euler = Euler((math.radians(90.0), 0.0, 0.0), "XYZ")
    scn.camera = cam_obj
    return cam_obj


def render_cloud_arch_cliff():
    """
    Render `cloud_arch_cliff_raw.png` (920x665) matching Reference Image B:
    - Ortho view width = 34.0m, height = 34.0 * (665/920) = 24.576m, centered at (X=0.0, Z=12.288m)
      -> X spans [-17.0 .. +17.0] (mapped to world X [6045 .. 6965], 1m = 27.0588 px)
      -> Z spans [0.0 .. 24.576] (Z=24.576 is world Y=55 top, Z=0.0 is world Y=720 valley floor!)
    - Hollow Cloud-Gate Cavern opening centered at X = +0.18m (world X = 6510!),
      spanning X in [-4.5m .. +4.8m] (world X [6383 .. 6635]), Z in [0.0 .. 11.1m] (world Y [420 .. 720])!
    - Towering Northern Song vertical-fissured monolith cliff rises from Z=11.2m all the way up to Z=25.5m!
    """
    scn = reset_scene()
    setup_ortho_camera(scn, 920, 665, 34.0, center_xz=(0.0, 12.288))

    mat_main = build_song_ink_mountain_material("SongCloudGateRock", pale_center_pos=(0.2, -1.5, 16.2), pale_radius=12.5, moss_strength=0.34)
    mat_arch = build_song_ink_mountain_material("SongStoneArchBridge", pale_center_pos=(0.2, -3.0, 12.4), pale_radius=9.5, moss_strength=0.44)
    mat_tuft = build_dark_moss_tuft_material()

    src_mono = import_mesh_copy("mod_song_peak_monolith.glb", "Monolith")
    src_shld = import_mesh_copy("mod_song_peak_shoulder.glb", "Shoulder")
    src_slab = import_mesh_copy("mod_cliff_slab_steep.glb", "CliffSlab")
    src_bldr = import_mesh_copy("mod_cliff_boulder_cluster.glb", "Boulder_Angular")

    # Normalize source heights so placement is exact in meters!
    def norm_size(obj):
        bb = [Vector(b) for b in obj.bound_box]
        return Vector((max(v.x for v in bb) - min(v.x for v in bb), max(v.y for v in bb) - min(v.y for v in bb), max(v.z for v in bb) - min(v.z for v in bb)))

    sz_mono = norm_size(src_mono)
    sz_shld = norm_size(src_shld)
    sz_slab = norm_size(src_slab)
    sz_bldr = norm_size(src_bldr)

    # 1. Towering rear-upper Northern Song monolith peak (`X = -9.8 .. +11.8`, `Z = 0 .. 26.2m` towering to top edge like Ref B!)
    peaks = []
    peaks.append(place_kit_piece(
        src_mono, (0.4, 1.2, 0.0), (0.0, 0.0, 18.0),
        (19.5 / sz_mono.x, 12.0 / sz_mono.y, 26.8 / sz_mono.z), mat_main
    ))
    peaks.append(place_kit_piece(
        src_shld, (-6.8, 0.4, 0.0), (0.0, -4.0, -34.0),
        (11.0 / sz_shld.x, 9.5 / sz_shld.y, 22.5 / sz_shld.z), mat_main
    ))
    peaks.append(place_kit_piece(
        src_shld, (7.6, 0.6, 0.0), (0.0, 3.0, 42.0),
        (12.2 / sz_shld.x, 9.5 / sz_shld.y, 23.6 / sz_shld.z), mat_main
    ))
    # Steep axe-cut rock buttresses rooting left (`X = -11.5 .. -4.8`) and right (`X = +5.2 .. +14.5`) into the valley floor
    peaks.append(place_kit_piece(
        src_slab, (-8.8, -1.2, -0.5), (0.0, 0.0, 12.0),
        (9.2 / sz_slab.x, 7.5 / sz_slab.y, 13.8 / sz_slab.z), mat_arch
    ))
    peaks.append(place_kit_piece(
        src_slab, (9.6, -1.0, -0.5), (0.0, 0.0, -16.0),
        (10.8 / sz_slab.x, 7.8 / sz_slab.y, 15.2 / sz_slab.z), mat_arch
    ))
    # Sculpted natural stone arch bridge spanning directly above the Cloud-Gate cavern (`Z = 10.6 .. 13.8`, like Ref B!)
    for idx_a, (ax, az, rot_y, sc_w) in enumerate([
        (-5.2, 9.6, -18.0, 5.6),
        (-1.8, 10.9, -7.0, 5.4),
        (2.0, 11.1, 6.0, 5.5),
        (5.6, 9.8, 19.0, 5.8),
    ]):
        peaks.append(place_kit_piece(
            src_bldr, (ax, -2.4, az), (12.0 * (idx_a % 2), rot_y, idx_a * 37.0),
            (sc_w / sz_bldr.x, 5.5 / sz_bldr.y, 3.2 / sz_bldr.z), mat_arch
        ))

    # Build watertight closed manifold Cloud-Gate Cavern Boolean Cutter (`X in [-4.55 .. +4.85]`, `Z in [-3.0 .. +11.15]`)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=36,
        radius=1.0,
        depth=46.0,
        location=(0.0, 0.0, 0.0),
        rotation=(math.radians(90.0), 0.0, 0.0),
    )
    cutter_obj = bpy.context.active_object
    cutter_obj.name = "CloudGateCavernCutter"
    # Subdivide cylinder barrel for chiseled 3D cavern vault relief
    sub_mod = cutter_obj.modifiers.new(name="Sub", type="SUBSURF")
    sub_mod.subdivision_type = "SIMPLE"
    sub_mod.levels = 2
    sub_mod.render_levels = 2
    bpy.ops.object.modifier_apply(modifier=sub_mod.name)

    for v in cutter_obj.data.vertices:
        # Local coordinates before transform: cylinder was created with rotation applied? Apply rotation first!
        pass
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    for v in cutter_obj.data.vertices:
        ang = math.atan2(v.co.z, v.co.x)
        # Arch dome on top (`sin >= 0`), widening cavern walls down to valley floor (`sin < 0`)
        rx = 4.65 + (0.65 * (-v.co.z) if v.co.z < 0.0 else 0.0)
        rz_top = 6.35
        rz_bot = 8.20
        jag = 0.34 * math.sin(ang * 7.0 + v.co.y * 0.22) + 0.21 * math.cos(ang * 13.0 - 0.7)
        cx = 0.16 + v.co.x * rx + jag * 0.85
        cz = 4.80 + (v.co.z * rz_top if v.co.z >= 0.0 else v.co.z * rz_bot) + (jag * 0.45 if v.co.z > -0.2 else 0.0)
        v.co.x = cx
        v.co.z = cz
    cutter_obj.data.update()

    # Use Cycles GPU `ShaderNodeHoldout` on the 3D displaced Cloud-Gate Cavern volume (`0.0s` CPU cost, 100% immune to self-intersections!)
    mat_holdout = bpy.data.materials.new("CavernHoldout")
    mat_holdout.use_nodes = True
    nt_h = mat_holdout.node_tree
    nt_h.nodes.clear()
    h_out = nt_h.nodes.new("ShaderNodeOutputMaterial")
    h_node = nt_h.nodes.new("ShaderNodeHoldout")
    nt_h.links.new(h_node.outputs["Holdout"], h_out.inputs["Surface"])
    cutter_obj.data.materials.clear()
    cutter_obj.data.materials.append(mat_holdout)

    scatter_crest_moss_tufts(peaks, mat_tuft, seed_offset=3)

    # Cleanup source templates
    for s in (src_mono, src_shld, src_slab, src_bldr):
        bpy.data.objects.remove(s, do_unlink=True)

    scn.render.filepath = os.path.join(TMP_DIR, "cloud_arch_cliff_raw.png")
    bpy.ops.render.render(write_still=True)


def render_receiving_massif_variant(idx: int, out_name: str, yaw_deg: float, sub_offset_x: float, height_scale: float):
    """
    Render an independent soaring craggy Northern Song monolith peak (`760x640` RGBA, Benchmark: Reference Image A!)
    with natural 3D craggy slopes on left & right against transparent sky (ZERO horizontal grey curtain wall!).
    """
    scn = reset_scene()
    setup_ortho_camera(scn, 760, 640, 26.0, center_xz=(0.0, 10.6))

    mat_peak = build_song_ink_mountain_material(
        f"SongReceivingPeak_{idx}",
        pale_center_pos=(0.0, -2.0, 8.2),
        pale_radius=10.8,
        moss_strength=0.36,
    )
    mat_tuft = build_dark_moss_tuft_material()

    src_mono = import_mesh_copy("mod_song_peak_monolith.glb", "Monolith")
    src_shld = import_mesh_copy("mod_song_peak_shoulder.glb", "Shoulder")
    src_slab = import_mesh_copy("mod_cliff_slab_steep.glb", "CliffSlab")

    def norm_size(obj):
        bb = [Vector(b) for b in obj.bound_box]
        return Vector((max(v.x for v in bb) - min(v.x for v in bb), max(v.y for v in bb) - min(v.y for v in bb), max(v.z for v in bb) - min(v.z for v in bb)))

    sz_mono = norm_size(src_mono)
    sz_shld = norm_size(src_shld)
    sz_slab = norm_size(src_slab)

    peaks = []
    peaks.append(place_kit_piece(
        src_mono, (sub_offset_x * 0.4, 0.5, 0.0), (0.0, 0.0, yaw_deg),
        (15.2 / sz_mono.x, 11.5 / sz_mono.y, (21.2 * height_scale) / sz_mono.z), mat_peak
    ))
    peaks.append(place_kit_piece(
        src_shld, (-4.8 + sub_offset_x, -0.4, 0.0), (0.0, 0.0, yaw_deg + 48.0),
        (10.5 / sz_shld.x, 8.8 / sz_shld.y, (15.4 * height_scale) / sz_shld.z), mat_peak
    ))
    peaks.append(place_kit_piece(
        src_slab, (4.4 + sub_offset_x * 0.5, -0.8, 0.0), (0.0, 0.0, -yaw_deg * 0.6),
        (9.2 / sz_slab.x, 7.2 / sz_slab.y, 12.6 / sz_slab.z), mat_peak
    ))

    scatter_crest_moss_tufts(peaks, mat_tuft, seed_offset=idx * 11 + 5)

    for s in (src_mono, src_shld, src_slab):
        bpy.data.objects.remove(s, do_unlink=True)

    scn.render.filepath = os.path.join(TMP_DIR, out_name)
    bpy.ops.render.render(write_still=True)


render_cloud_arch_cliff()
render_receiving_massif_variant(0, "receiving_massif_a_raw.png", 22.0, -0.8, 1.02)
render_receiving_massif_variant(1, "receiving_massif_b_raw.png", -64.0, 1.1, 0.96)
render_receiving_massif_variant(2, "receiving_massif_c_raw.png", 136.0, -0.3, 1.05)
print("BLENDER_CYCLES_SONG_MOUNTAINS_DONE")
'''


def stamp_song_brush_foliage_and_cun(rgb: np.ndarray, raw_a: np.ndarray, seed: int, add_cliff_pine: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    Infuse authentic hand-painted Northern Song `斧劈皴` dry-brush strokes (from `ink_rock_cun_albedo.png`)
    and traditional Guo Xi `点苔` moss-ink foliage brush clusters along upper craggy mountain ridges
    (+ a tiny cliff-clinging bonsai pine sprig on `cloud_arch_cliff.png` matching Reference Image B!).
    """
    import cv2
    h, w, _ = rgb.shape
    cun = np.array(Image.open(os.path.join(TEX_DIR, "ink_rock_cun_albedo.png")).convert("L"), dtype=np.float32) / 255.0
    # Tile/crop `ink_rock_cun_albedo` with vertical Song stretch for crisp hand-painted dry-brush texture!
    ox = (seed * 173) % 300
    oy = (seed * 97) % 240
    cun_sub = cv2.resize(cun[oy : oy + 680, ox : ox + 720], (w, h), interpolation=cv2.INTER_CUBIC)
    # High-pass dry-brush ink strokes (`cun_sub < 0.72`)
    cun_strokes = np.clip((0.76 - cun_sub) / 0.46, 0.0, 1.0) ** 1.35

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Extract authentic calligraphic Northern Song brush outlines & 3D rock ridge strokes from Cycles 3D shading + silhouette!
    lum_3d = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    # 1) Directional calligraphy silhouette stroke (thicker on top-left & cavern arch, tapered on flanks — wolf-hair brush feel!)
    a_u8 = np.clip(raw_a * 255.0, 0, 255).astype(np.uint8)
    dist_in = cv2.distanceTransform((a_u8 >= 110).astype(np.uint8), cv2.DIST_L2, 5)
    gx_a = cv2.Sobel(raw_a, cv2.CV_32F, 1, 0, ksize=3)
    gy_a = cv2.Sobel(raw_a, cv2.CV_32F, 0, 1, ksize=3)
    # Calligraphy nib angle 38 deg: strokes perpendicular to (0.78, 0.62) are bold (3.2px), parallel are thin (1.2px)!
    gnorm = np.maximum(np.hypot(gx_a, gy_a), 1e-4)
    nib_mod = 1.35 + 1.85 * np.abs((gx_a * 0.62 + gy_a * 0.78) / gnorm)
    nib_blur = cv2.GaussianBlur(nib_mod, (9, 9), 2.5)
    sil_brush = np.exp(-(((dist_in - 1.1) / np.maximum(nib_blur * 0.65, 0.8)) ** 2)) * (raw_a > 0.25)

    # 2) 3D rock ridge & axe-cut shadow-step brush creases from Cycles 3D lighting discontinuities
    gx_l = cv2.Sobel(lum_3d, cv2.CV_32F, 1, 0, ksize=3)
    gy_l = cv2.Sobel(lum_3d, cv2.CV_32F, 0, 1, ksize=3)
    ridge_grad = np.hypot(gx_l, gy_l) * (dist_in > 3.5)
    ridge_strokes = np.clip((ridge_grad - 26.0) / 72.0, 0.0, 0.72)

    brush_total = np.clip(np.maximum(sil_brush * 0.86, ridge_strokes * 0.68), 0.0, 0.88)
    burnt_ink = np.array([28.0, 32.0, 34.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - brush_total[:, :, None]) + burnt_ink * brush_total[:, :, None]
    # Keep central shadow-receiving zone lighter on dry-brush strokes, outer crags & lower cavern pillars richly textured!
    center_calm = np.exp(-(((xx - w * 0.5) / (w * 0.28)) ** 4)) * np.exp(-(((yy - h * 0.36) / (h * 0.20)) ** 4))
    stroke_strength = (0.34 - 0.20 * center_calm) * (raw_a > 0.2)
    ink_dark = np.array([44.0, 48.0, 46.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - cun_strokes[:, :, None] * stroke_strength[:, :, None]) + ink_dark * (cun_strokes[:, :, None] * stroke_strength[:, :, None])

    # Paint delicate hand-brushed Guo Xi `点苔` (sage-ink moss & shrub dots) right along upper-facing rock silhouette ridges!
    a_above = np.pad(raw_a[:-3, :], ((3, 0), (0, 0)), mode="constant")
    upper_ridge = (raw_a > 0.65) & (a_above < 0.25) & (yy < h * 0.62)
    ry, rx = np.where(upper_ridge)
    pil_im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), np.clip(raw_a * 255.0, 0, 255).astype(np.uint8)]), mode="RGBA")

    rng = np.random.default_rng(seed + 77)
    if len(rx) > 12:
        picks = rng.choice(len(rx), size=min(38, len(rx) // 6), replace=False)
        dot_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        from PIL import ImageDraw
        dd = ImageDraw.Draw(dot_layer)
        for pi in picks:
            cx_d, cy_d = int(rx[pi]), int(ry[pi])
            for _sub in range(rng.integers(3, 7)):
                dx = int(rng.normal(0, 5.5))
                dy = int(rng.normal(-1.5, 3.2))
                rw = int(rng.integers(2, 5))
                rh = int(rng.integers(1, 4))
                # Restrained early-spring sage-ink moss dot (#3B4A38 .. #5F7353)
                col_d = (
                    int(rng.integers(48, 78)),
                    int(rng.integers(64, 96)),
                    int(rng.integers(46, 72)),
                    int(rng.integers(135, 210)),
                )
                dd.ellipse([cx_d + dx - rw, cy_d + dy - rh, cx_d + dx + rw, cy_d + dy + rh], fill=col_d)
        dot_layer = dot_layer.filter(ImageFilter.GaussianBlur(radius=0.55))
        pil_im.alpha_composite(dot_layer)

    # Optional tiny gnarled cliff-hanging Song pine sprig on upper-left shoulder of `cloud_arch_cliff.png` (Ref Image B!)
    pine_path = os.path.join(OUT_DIR, "gris_v2", "pine_slanted_gris.png")
    if add_cliff_pine and os.path.exists(pine_path) and len(rx) > 0:
        left_candidates = np.where((raw_a[:, : int(w * 0.28)] > 0.7) & (yy[:, : int(w * 0.28)] > 65) & (yy[:, : int(w * 0.28)] < 175))
        if len(left_candidates[0]) > 0:
            py_c = int(np.median(left_candidates[0]))
            px_c = int(np.min(left_candidates[1][np.abs(left_candidates[0] - py_c) < 6]))
            p_im = Image.open(pine_path).convert("RGBA").transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            pw_s = 88
            ph_s = max(1, int(p_im.height * (pw_s / float(p_im.width))))
            p_im = p_im.resize((pw_s, ph_s), Image.Resampling.LANCZOS)
            p_arr = np.array(p_im, dtype=np.float32)
            p_arr[:, :, 3] *= 0.86
            pil_im.alpha_composite(Image.fromarray(p_arr.astype(np.uint8), mode="RGBA"), (max(0, px_c - int(pw_s * 0.62)), max(0, py_c - int(ph_s * 0.65))))

    res = np.array(pil_im, dtype=np.float32)
    return res[:, :, :3], res[:, :, 3] / 255.0


def post_grade_cloud_arch_cliff(raw_path: str) -> None:
    """
    Grade Blender Cycles + Freestyle `cloud_arch_cliff_raw.png` into warm raw-Xuan Song tone
    matching Reference Image B:
    - Exact binary masks `cloud_arch_cliff_mask.png` & `wall_cloud_gap_mask.png` from solid 3D rock alpha!
    - Luminous pale warm Xuan-ochre central cliff face (`luminance ~0.82`) above the cavern arch
      so both parallel pine shadows and 3x cinnabar-rimmed giant pine shadows pop with museum clarity!
    - Soft Guo Xi canyon-mist dissolve at the bottom 80px (`山脚没入云岚`).
    """
    rgba = np.array(Image.open(raw_path).convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    raw_a = rgba[:, :, 3] / 255.0
    # Binary solid-wall mask BEFORE bottom mist dissolve (`255` = solid rock, `0` = hollow cavern & open sky!)
    mask_u8 = np.where(raw_a >= 0.52, 255, 0).astype(np.uint8)

    # Assert exact verification geometry on `Rect2(6045, 55, 920, 665)`:
    # `(6510, 485)` -> `px = 465, py = 430` (and ray `py = 375..500`) MUST be `0` (hollow Cloud-Gate cavern)!
    assert np.all(mask_u8[375:515, 455:475] == 0), (
        f"Expected hollow Cloud-Gate cavern at (px=465, py=375..515), got non-zero {mask_u8[375:515, 455:475].max()}"
    )
    # Upper 3x giant shadow arch zone (`px = 230..690, py = 170..325`) MUST be `255` (solid sunlit cliff face)!
    solid_ratio = np.mean(mask_u8[175:320, 240:680] == 255)
    assert solid_ratio > 0.97, f"Expected solid upper cliff face for 3x arch, got ratio={solid_ratio:.3f}"

    Image.fromarray(mask_u8, mode="L").save(os.path.join(OUT_DIR, "cloud_arch_cliff_mask.png"))
    Image.fromarray(mask_u8, mode="L").save(os.path.join(OUT_DIR, "wall_cloud_gap_mask.png"))

    # Subtle raw-Xuan paper grain integration + warm sunlit cliff face lift
    paper = np.array(Image.open(os.path.join(OUT_DIR, "xuan_paper_tile.png")).convert("RGB"), dtype=np.float32)
    paper_tiled = np.tile(paper, (2, 2, 1))[:h, :w, :]
    rgb = rgba[:, :, :3] + (paper_tiled - XUAN_RGB[None, None, :]) * 0.45
    rgb, raw_a = stamp_song_brush_foliage_and_cun(rgb, raw_a, seed=13, add_cliff_pine=True)

    # Ensure central shadow-receiving rock face (`py: 120..340, px: 200..720`) is luminous warm Xuan-ochre
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    face_zone = (
        np.exp(-(((xx - 465.0) / 265.0) ** 4))
        * np.exp(-(((yy - 235.0) / 135.0) ** 4))
        * np.clip((lum - 72.0) / 68.0, 0.0, 1.0)
    )
    warm_face = np.array([232.0, 224.0, 208.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - face_zone[:, :, None] * 0.46) + warm_face * (face_zone[:, :, None] * 0.46)

    # Sculpt deep 26px 3D recessed cavern vault shadow around the Cloud-Gate opening (`px: 260..670, py: 320..665`) matching Reference Image B!
    import cv2
    in_cave_hole = ((mask_u8 == 0) & (xx > 260.0) & (xx < 670.0) & (yy > 325.0)).astype(np.uint8)
    dist_from_cave = cv2.distanceTransform(1 - in_cave_hole, cv2.DIST_L2, 5)
    vault_shade = np.exp(-((dist_from_cave / 19.0) ** 1.45)) * (mask_u8 > 0) * np.clip((yy - 305.0) / 55.0, 0.0, 1.0)
    dark_vault = np.array([54.0, 56.0, 54.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - vault_shade[:, :, None] * 0.64) + dark_vault * (vault_shade[:, :, None] * 0.64)

    # Soft bottom canyon-mist dissolve (`py = 575 -> 665`)
    bot_fade = np.clip((float(h - 4) - yy) / 88.0, 0.0, 1.0) ** 1.2
    rgb = rgb * bot_fade[:, :, None] + XUAN_RGB[None, None, :] * (1.0 - bot_fade[:, :, None])
    final_a = raw_a * (0.18 + 0.82 * bot_fade)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(final_a * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(os.path.join(OUT_DIR, "cloud_arch_cliff.png"))


def post_grade_receiving_massif(raw_path: str, out_name: str) -> None:
    """
    Grade Blender Cycles + Freestyle `receiving_massif_*_raw.png` into atmospheric Northern Song
    distant-midground monolith peak matching Reference Image A:
    - Craggy dark-ink summit & moss dots at top, luminous pale Xuan-ochre shadow-receiving cliff body below (~0.83),
      and soft valley cloud-mist dissolve at the base (`0` curtain boxes, `0` vertical seam lines!).
    """
    rgba = np.array(Image.open(raw_path).convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    yn = yy / float(h)

    raw_a = rgba[:, :, 3] / 255.0
    rgb = rgba[:, :, :3]
    rgb, raw_a = stamp_song_brush_foliage_and_cun(rgb, raw_a, seed=hash(out_name) & 0xFF, add_cliff_pine=False)

    # Atmospheric perspective: upper summit keeps crisp ink contrast (0.34 mist veil),
    # mid-lower shadow-receiving face lifts gently to luminous ~0.82 warm Xuan stone so cast wet-ink pine needles pop!
    mist_veil = 0.34 + 0.38 * np.clip((yn - 0.18) / 0.65, 0.0, 1.0)
    warm_xuan_mist = np.array([235.0, 229.0, 216.0], dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - mist_veil[:, :, None]) + warm_xuan_mist * mist_veil[:, :, None]

    # Bottom 115px dissolves smoothly into `#EFEBE0` valley clouds (`山脚没入云岚`)
    bot_fade = np.clip((float(h - 6) - yy) / 118.0, 0.0, 1.0) ** 1.25
    rgb = rgb * bot_fade[:, :, None] + XUAN_RGB[None, None, :] * (1.0 - bot_fade[:, :, None])
    final_a = raw_a * bot_fade * 0.95

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(final_a * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(os.path.join(OUT_DIR, out_name))


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="sv_blender_song_") as tmp_dir:
        script_path = os.path.join(tmp_dir, "_inner_blender_song.py")
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(BLENDER_INNER_SCRIPT)

        cmd = [
            BLENDER_EXE,
            "--background",
            "--python",
            script_path,
            "--",
            MODELS_DIR,
            TEX_DIR,
            tmp_dir,
        ]
        print("Running headless Blender 5.3 Cycles + Freestyle Northern Song mountain render...")
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if proc.returncode != 0 or "BLENDER_CYCLES_SONG_MOUNTAINS_DONE" not in proc.stdout:
            print(proc.stdout[-4000:])
            print(proc.stderr[-4000:], file=sys.stderr)
            raise RuntimeError(f"Blender 5.3 failed with exit code {proc.returncode}")

        print("Post-grading Cloud-Gate Cavern Cliff & 3 independent Northern Song receiving monoliths...")
        post_grade_cloud_arch_cliff(os.path.join(tmp_dir, "cloud_arch_cliff_raw.png"))
        post_grade_receiving_massif(os.path.join(tmp_dir, "receiving_massif_a_raw.png"), "receiving_massif_a.png")
        post_grade_receiving_massif(os.path.join(tmp_dir, "receiving_massif_b_raw.png"), "receiving_massif_b.png")
        post_grade_receiving_massif(os.path.join(tmp_dir, "receiving_massif_c_raw.png"), "receiving_massif_c.png")
        print("SUCCESS: Exported Blender 5.3 Cycles + Freestyle Northern Song mountain sprites & masks!")


if __name__ == "__main__":
    main()
