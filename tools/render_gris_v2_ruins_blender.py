#!/usr/bin/env python3
"""
Blender 5.3 Cycles OPTIX + Freestyle 《GRIS × 北宋素白观天古遗迹》 17-Asset Production Pipeline
(`tools/render_gris_v2_ruins_blender.py`)

100% homologous with `tools/render_gris_v2_hero_assets.py` (Cycles OPTIX + Orthographic Camera +
Transparent Film + Delicate `#445256` Freestyle Architectural Ink + Calibrated Northern Song
Alabaster Limestone / Celadon Glazed Tile / Antique Weathered Timber / Xuan Paper Watercolor Wash).

Re-renders all 17 Chapter 1 ruin, cliff, and cinnabar-seal RGBA assets in `assets/ch1_2d/gris_v2/`
with 1:1 pixel dimensions & exact gameplay anchor alignment:
  A. 1-1《观星残晷》 (5):
     - `sundial_gnomon_gris.png` (560x520)
     - `huabiao_pillar_left_gris.png` (340x580)
     - `huabiao_pillar_right_gris.png` (340x620)
     - `central_plinth_gris.png` (360x420)               [anchor: deck Y=66, center X=180]
     - `stone_lintel_occluder_gris.png` (560x580)        [anchor: ground Y=548, pier right, cantilever left]
  B. 1-2《断坊衡梁》 (6):
     - `archway_ruined_upper_gris.png` (460x560)         [anchor: ground Y=532, saddle (140, 80)]
     - `archway_ruined_lower_gris.png` (420x480)         [anchor: ground Y=454]
     - `valley_shrine_niche_gris.png` (340x340)          [anchor: ground Y=316, arch opening center X=170]
     - `valley_niche_tiles_gris.png` (240x220)           [anchor: centered over shrine mouth, airy peephole]
     - `balance_beam_gris.png` (640x240)                 [anchor: pivot (450, 96), perch tip (58, 94)]
     - `valley_lever_arm_gris.png` (340x220)             [anchor: pivot (232, 107), perch tip (54, 105)]
  C. 1-3《云门孤亭》 (2):
     - `cloud_arch_cliff_gris.png` (1440x760)            [smooth high-subdiv Song rock, aligned to cloud_arch_mask_gris.png]
     - `ruined_pillar_short_gris.png` (260x400)          [anchor: ground Y=378]
  D. 1-4《残塔古渡》 + 隐墨朱砂篆印 (4):
     - `pagoda_1f_rubble_blocker_gris.png` (360x420)     [anchor: ground Y=396]
     - `pagoda_2f_west_stairs_ruin_gris.png` (560x440)   [anchor: top-left (64,90) -> bot-right (488,378), 5.2 deg lean]
     - `pagoda_2f_east_gallery_dawn_gris.png` (560x280)  [anchor: deck Y=82 x=32..528, 5.2 deg left junction]
     - `ink_seal_cinnabar_gris.png` (256x256)            [Song warm-cinnabar seal medallion + Xuan halo + gold stardust]

Also exports dual-background high-res inspection sheet:
  `shots/_diag_gris_v2_ruins_blender.jpg` (< 220 KB)

Usage:
  python tools/render_gris_v2_ruins_blender.py
  python tools/render_gris_v2_ruins_blender.py --only cloud_arch_cliff_gris,balance_beam_gris
"""
from __future__ import annotations

import argparse
import math
import os
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "gris_v2")
XUAN_TILE_PATH = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "xuan_paper_tile.png")
SHOTS_DIR = os.path.join(PROJECT_ROOT, "shots")
DIAG_PATH = os.path.join(SHOTS_DIR, "_diag_gris_v2_ruins_blender.jpg")

ALL_ASSET_KEYS = [
    "sundial_gnomon_gris",
    "huabiao_pillar_left_gris",
    "huabiao_pillar_right_gris",
    "central_plinth_gris",
    "stone_lintel_occluder_gris",
    "archway_ruined_upper_gris",
    "archway_ruined_lower_gris",
    "valley_shrine_niche_gris",
    "valley_niche_tiles_gris",
    "balance_beam_gris",
    "valley_lever_arm_gris",
    "cloud_arch_cliff_gris",
    "ruined_pillar_short_gris",
    "pagoda_1f_rubble_blocker_gris",
    "pagoda_2f_west_stairs_ruin_gris",
    "pagoda_2f_east_gallery_dawn_gris",
    "ink_seal_cinnabar_gris",
]

# Post-grading config per asset: (bottom_mist_ratio, mist_lift, paper_strength, is_cinnabar)
POST_CONFIG: dict[str, tuple[float, float, float, bool]] = {
    "sundial_gnomon_gris": (0.12, 0.45, 0.34, False),
    "huabiao_pillar_left_gris": (0.11, 0.44, 0.34, False),
    "huabiao_pillar_right_gris": (0.11, 0.44, 0.34, False),
    "central_plinth_gris": (0.14, 0.48, 0.36, False),
    "stone_lintel_occluder_gris": (0.11, 0.44, 0.36, False),
    "archway_ruined_upper_gris": (0.10, 0.42, 0.34, False),
    "archway_ruined_lower_gris": (0.11, 0.44, 0.34, False),
    "valley_shrine_niche_gris": (0.11, 0.44, 0.34, False),
    "valley_niche_tiles_gris": (0.0, 0.0, 0.30, False),
    "balance_beam_gris": (0.0, 0.0, 0.30, False),
    "valley_lever_arm_gris": (0.0, 0.0, 0.30, False),
    "cloud_arch_cliff_gris": (0.20, 0.46, 0.38, False),
    "ruined_pillar_short_gris": (0.12, 0.44, 0.34, False),
    "pagoda_1f_rubble_blocker_gris": (0.13, 0.46, 0.36, False),
    "pagoda_2f_west_stairs_ruin_gris": (0.10, 0.44, 0.34, False),
    "pagoda_2f_east_gallery_dawn_gris": (0.12, 0.42, 0.34, False),
    "ink_seal_cinnabar_gris": (0.0, 0.0, 0.25, True),
}


# ==============================================================================
# Headless Blender 5.3 Cycles OPTIX + Freestyle Inner Script
# ==============================================================================
BLENDER_INNER_SCRIPT = r'''
import bpy
import bmesh
import math
import os
import random
import sys
from mathutils import Vector, Euler, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
TMP_DIR = argv[0]
TARGET_KEYS = set(argv[1].split(",")) if len(argv) > 1 and argv[1] else set()


def srgb_to_lin(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_lin(hstr: str):
    hstr = hstr.lstrip("#")
    r = int(hstr[0:2], 16) / 255.0
    g = int(hstr[2:4], 16) / 255.0
    b = int(hstr[4:6], 16) / 255.0
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def hex_lin3(hstr: str):
    c = hex_lin(hstr)
    return (c[0], c[1], c[2])


def init_scene(
    res_x: int,
    res_y: int,
    use_freestyle: bool = True,
    line_thick: float = 1.12,
    crease_deg: float = 132.0,
    silhouette_only: bool = False,
    samples: int = 48,
):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dev_type
            prefs.refresh_devices()
            if any(d.type == dev_type for d in prefs.devices):
                for d in prefs.devices:
                    d.use = (d.type == dev_type)
                scn.cycles.device = "GPU"
                break
        except Exception:
            pass

    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    scn.cycles.max_bounces = 6
    scn.cycles.diffuse_bounces = 4
    scn.cycles.glossy_bounces = 2
    scn.cycles.transparent_max_bounces = 8

    scn.render.resolution_x = res_x
    scn.render.resolution_y = res_y
    scn.render.resolution_percentage = 100
    scn.render.film_transparent = True
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGBA"
    scn.render.image_settings.color_depth = "8"

    scn.view_settings.view_transform = "Standard"
    scn.view_settings.look = "None"
    scn.view_settings.exposure = 0.0
    scn.view_settings.gamma = 1.0

    # High-key airy watercolor daylight world (100% calibrated to hero assets!)
    world = bpy.data.worlds.new("GrisSongWorld")
    scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = hex_lin("#EEF0EC")
    bg.inputs["Strength"].default_value = 0.94

    # Top-left-front soft watercolor key sun
    sun_key = bpy.data.lights.new("KeySun", type="SUN")
    sun_key.energy = 1.45
    sun_key.angle = math.radians(26.0)
    sun_key.color = (1.0, 0.992, 0.968)
    o_key = bpy.data.objects.new("KeySun", sun_key)
    scn.collection.objects.link(o_key)
    o_key.rotation_euler = Euler((math.radians(42.0), math.radians(-22.0), math.radians(-30.0)), "XYZ")

    # Cool celadon-mist right-side fill
    sun_fill = bpy.data.lights.new("CoolFill", type="SUN")
    sun_fill.energy = 0.54
    sun_fill.angle = math.radians(52.0)
    sun_fill.color = (0.85, 0.93, 0.95)
    o_fill = bpy.data.objects.new("CoolFill", sun_fill)
    scn.collection.objects.link(o_fill)
    o_fill.rotation_euler = Euler((math.radians(68.0), math.radians(28.0), math.radians(38.0)), "XYZ")

    # Frontal-upward cloud bounce so under-eaves and arch vaults stay luminous
    sun_bounce = bpy.data.lights.new("CloudBounce", type="SUN")
    sun_bounce.energy = 0.36
    sun_bounce.angle = math.radians(65.0)
    sun_bounce.color = (0.92, 0.95, 0.94)
    o_bounce = bpy.data.objects.new("CloudBounce", sun_bounce)
    scn.collection.objects.link(o_bounce)
    o_bounce.rotation_euler = Euler((math.radians(118.0), 0.0, math.radians(-8.0)), "XYZ")

    scn.render.use_freestyle = use_freestyle
    if use_freestyle:
        scn.render.line_thickness_mode = "ABSOLUTE"
        scn.render.line_thickness = 1.0
        fs = bpy.context.view_layer.freestyle_settings
        fs.crease_angle = math.radians(crease_deg)
        for ls in list(fs.linesets):
            fs.linesets.remove(ls)

        ls_main = fs.linesets.new("SongInkMain")
        ls_main.select_silhouette = True
        ls_main.select_border = True
        ls_main.select_external_contour = True
        ls_main.select_crease = (not silhouette_only)
        ls_main.select_edge_mark = True
        ls_main.select_material_boundary = (not silhouette_only)
        st = ls_main.linestyle
        st.color = hex_lin3("#47565A")
        st.alpha = 0.78 if not silhouette_only else 0.70
        st.thickness = line_thick
        st.thickness_position = "CENTER"
        st.caps = "ROUND"
        mod = st.thickness_modifiers.new("HandTremor", "NOISE")
        mod.amplitude = line_thick * 0.22
        mod.period = 44.0
        mod.blend = "MIX"
        mod.influence = 0.42

    return scn


def add_ortho_camera(scn, target_xyz, rot_deg, ortho_scale, dist: float = 20.0):
    """Place an orthographic camera aimed dead-on `target_xyz` so (0,0,0) always projects to exact image center!"""
    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    scn.collection.objects.link(cam_obj)
    rot_eul = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    fwd = rot_eul.to_matrix() @ Vector((0.0, 0.0, -1.0))
    cam_obj.location = Vector(target_xyz) - fwd * dist
    cam_obj.rotation_euler = rot_eul
    scn.camera = cam_obj
    return cam_obj


# ==============================================================================
# Unified GRIS x Northern Song Watercolor Materials
# ==============================================================================
def make_watercolor_material(
    name: str,
    hex_light: str,
    hex_warm_wash: str,
    hex_cool_wash: str,
    hex_ao: str,
    wash_scale: float = 0.85,
    ao_dist: float = 0.55,
    ao_strength: float = 0.36,
    bump_strength: float = 0.032,
    roughness: float = 0.94,
    metallic: float = 0.0,
    aniso_stretch=(1.0, 1.0, 1.0),
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08 if metallic < 0.05 else 0.28
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    vec_out = geom.outputs["Position"]
    if aniso_stretch != (1.0, 1.0, 1.0):
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = aniso_stretch
        nt.links.new(geom.outputs["Position"], mapping.inputs["Vector"])
        vec_out = mapping.outputs["Vector"]

    n_wash1 = nt.nodes.new("ShaderNodeTexNoise")
    n_wash1.inputs["Scale"].default_value = wash_scale
    n_wash1.inputs["Detail"].default_value = 4.5
    n_wash1.inputs["Roughness"].default_value = 0.62
    n_wash1.inputs["Distortion"].default_value = 0.52
    nt.links.new(vec_out, n_wash1.inputs["Vector"])

    n_wash2 = nt.nodes.new("ShaderNodeTexNoise")
    n_wash2.inputs["Scale"].default_value = wash_scale * 2.3
    n_wash2.inputs["Detail"].default_value = 5.0
    n_wash2.inputs["Roughness"].default_value = 0.58
    n_wash2.inputs["Distortion"].default_value = 0.35
    nt.links.new(vec_out, n_wash2.inputs["Vector"])

    ramp1 = nt.nodes.new("ShaderNodeValToRGB")
    ramp1.color_ramp.elements[0].position = 0.32
    ramp1.color_ramp.elements[0].color = hex_lin(hex_warm_wash)
    ramp1.color_ramp.elements[1].position = 0.72
    ramp1.color_ramp.elements[1].color = hex_lin(hex_light)
    nt.links.new(n_wash1.outputs["Fac"], ramp1.inputs["Fac"])

    ramp2 = nt.nodes.new("ShaderNodeValToRGB")
    ramp2.color_ramp.elements[0].position = 0.36
    ramp2.color_ramp.elements[0].color = hex_lin(hex_cool_wash)
    ramp2.color_ramp.elements[1].position = 0.74
    ramp2.color_ramp.elements[1].color = hex_lin(hex_light)
    nt.links.new(n_wash2.outputs["Fac"], ramp2.inputs["Fac"])

    mix_w = nt.nodes.new("ShaderNodeMix")
    mix_w.data_type = "RGBA"
    mix_w.blend_type = "MULTIPLY"
    mix_w.inputs["Factor"].default_value = 0.42
    nt.links.new(ramp1.outputs["Color"], mix_w.inputs["A"])
    nt.links.new(ramp2.outputs["Color"], mix_w.inputs["B"])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist
    ramp_ao = nt.nodes.new("ShaderNodeValToRGB")
    ramp_ao.color_ramp.elements[0].position = 0.16
    ramp_ao.color_ramp.elements[0].color = hex_lin(hex_ao)
    ramp_ao.color_ramp.elements[1].position = 0.92
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ramp_ao.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = ao_strength
    nt.links.new(mix_w.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ramp_ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    n_grain = nt.nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = 16.0
    n_grain.inputs["Detail"].default_value = 6.0
    n_grain.inputs["Roughness"].default_value = 0.70
    nt.links.new(vec_out, n_grain.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(n_grain.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_soft_song_cliff_material():
    """
    Silky Northern Song hemp-fiber & soft axe-cut watercolor rock shader (`披麻皴 / 斧劈软皴`):
    Zero low-poly harshness — blends organic tilted ink-wash strata with luminous sunlit alabaster ridge
    and cool celadon-mist arch vault underside.
    """
    mat = bpy.data.materials.new("GrisSongSoftCliff")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.95
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.04
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # 1. Macro organic watercolor paper wash (warm ivory <-> pale celadon)
    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 0.42
    n_macro.inputs["Detail"].default_value = 5.0
    n_macro.inputs["Roughness"].default_value = 0.58
    n_macro.inputs["Distortion"].default_value = 0.65
    nt.links.new(geom.outputs["Position"], n_macro.inputs["Vector"])

    ramp_macro = nt.nodes.new("ShaderNodeValToRGB")
    ramp_macro.color_ramp.elements[0].position = 0.25
    ramp_macro.color_ramp.elements[0].color = hex_lin("#B7C5C5")
    e_m = ramp_macro.color_ramp.elements.new(0.54)
    e_m.color = hex_lin("#DFDDD2")
    ramp_macro.color_ramp.elements[2].position = 0.80
    ramp_macro.color_ramp.elements[2].color = hex_lin("#F2F1EA")
    nt.links.new(n_macro.outputs["Fac"], ramp_macro.inputs["Fac"])

    # 2. Northern Song `披麻皴 / 斧劈软皴` tilted ink-brush strata strokes
    map_cun = nt.nodes.new("ShaderNodeMapping")
    map_cun.inputs["Rotation"].default_value = (0.0, math.radians(22.0), math.radians(-12.0))
    map_cun.inputs["Scale"].default_value = (0.42, 0.85, 2.15)
    nt.links.new(geom.outputs["Position"], map_cun.inputs["Vector"])

    wave_cun = nt.nodes.new("ShaderNodeTexWave")
    wave_cun.wave_type = "BANDS"
    wave_cun.bands_direction = "Z"
    wave_cun.wave_profile = "SIN"
    wave_cun.inputs["Scale"].default_value = 0.92
    wave_cun.inputs["Distortion"].default_value = 5.8
    wave_cun.inputs["Detail"].default_value = 5.0
    wave_cun.inputs["Detail Scale"].default_value = 1.8
    wave_cun.inputs["Detail Roughness"].default_value = 0.62
    nt.links.new(map_cun.outputs["Vector"], wave_cun.inputs["Vector"])

    ramp_cun = nt.nodes.new("ShaderNodeValToRGB")
    ramp_cun.color_ramp.elements[0].position = 0.20
    ramp_cun.color_ramp.elements[0].color = hex_lin("#97AAB0")  # Rich soft pale-ink `披麻/软斧劈` vein
    ramp_cun.color_ramp.elements[1].position = 0.70
    ramp_cun.color_ramp.elements[1].color = hex_lin("#F3F2EB")
    nt.links.new(wave_cun.outputs["Fac"], ramp_cun.inputs["Fac"])

    mix_cun = nt.nodes.new("ShaderNodeMix")
    mix_cun.data_type = "RGBA"
    mix_cun.blend_type = "MULTIPLY"
    mix_cun.inputs["Factor"].default_value = 0.50
    nt.links.new(ramp_macro.outputs["Color"], mix_cun.inputs["A"])
    nt.links.new(ramp_cun.outputs["Color"], mix_cun.inputs["B"])

    # 2b. Secondary finer hemp-fiber (`细披麻皴`) diagonal ink-wash dry-brush striations
    map_pima = nt.nodes.new("ShaderNodeMapping")
    map_pima.inputs["Rotation"].default_value = (0.0, math.radians(-18.0), math.radians(8.0))
    map_pima.inputs["Scale"].default_value = (0.35, 0.90, 3.40)
    nt.links.new(geom.outputs["Position"], map_pima.inputs["Vector"])

    n_pima = nt.nodes.new("ShaderNodeTexNoise")
    n_pima.inputs["Scale"].default_value = 1.65
    n_pima.inputs["Detail"].default_value = 6.0
    n_pima.inputs["Roughness"].default_value = 0.65
    n_pima.inputs["Distortion"].default_value = 1.2
    nt.links.new(map_pima.outputs["Vector"], n_pima.inputs["Vector"])

    ramp_pima = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pima.color_ramp.elements[0].position = 0.30
    ramp_pima.color_ramp.elements[0].color = hex_lin("#A7B7BB")
    ramp_pima.color_ramp.elements[1].position = 0.72
    ramp_pima.color_ramp.elements[1].color = hex_lin("#F6F5EF")
    nt.links.new(n_pima.outputs["Fac"], ramp_pima.inputs["Fac"])

    mix_pima = nt.nodes.new("ShaderNodeMix")
    mix_pima.data_type = "RGBA"
    mix_pima.blend_type = "MULTIPLY"
    mix_pima.inputs["Factor"].default_value = 0.34
    nt.links.new(mix_cun.outputs["Result"], mix_pima.inputs["A"])
    nt.links.new(ramp_pima.outputs["Color"], mix_pima.inputs["B"])

    # 3. Upward normal sunlight ridge vs soft cool celadon vault underside
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    mr_z = nt.nodes.new("ShaderNodeMapRange")
    mr_z.inputs["From Min"].default_value = -0.42
    mr_z.inputs["From Max"].default_value = 0.65
    mr_z.inputs["To Min"].default_value = 0.0
    mr_z.inputs["To Max"].default_value = 1.0
    nt.links.new(sep_n.outputs["Z"], mr_z.inputs["Value"])

    ramp_z = nt.nodes.new("ShaderNodeValToRGB")
    ramp_z.color_ramp.elements[0].position = 0.0
    ramp_z.color_ramp.elements[0].color = hex_lin("#829498")  # Luminous cool-celadon arch vault underside
    ez = ramp_z.color_ramp.elements.new(0.48)
    ez.color = hex_lin("#C8D4D4")
    ramp_z.color_ramp.elements[2].position = 0.90
    ramp_z.color_ramp.elements[2].color = hex_lin("#F4F3EC")  # Sunlit walkable alabaster ridge
    nt.links.new(mr_z.outputs["Result"], ramp_z.inputs["Fac"])

    mix_z = nt.nodes.new("ShaderNodeMix")
    mix_z.data_type = "RGBA"
    mix_z.blend_type = "MIX"
    mix_z.inputs["Factor"].default_value = 0.56
    nt.links.new(mix_pima.outputs["Result"], mix_z.inputs["A"])
    nt.links.new(ramp_z.outputs["Color"], mix_z.inputs["B"])

    # 4. Soft Ambient Occlusion watercolor pooling in arch vault & crevices
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 1.55
    ramp_ao = nt.nodes.new("ShaderNodeValToRGB")
    ramp_ao.color_ramp.elements[0].position = 0.14
    ramp_ao.color_ramp.elements[0].color = hex_lin("#788B90")
    ramp_ao.color_ramp.elements[1].position = 0.92
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ramp_ao.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.50
    nt.links.new(mix_z.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ramp_ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    # 5. Soft painterly limestone-strata bump (no harsh polygon edges)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.068
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(wave_cun.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_palette():
    return {
        "stone": make_watercolor_material(
            "GrisWhiteStone",
            hex_light="#F2F1EA",
            hex_warm_wash="#E2DDD0",
            hex_cool_wash="#D6DDDC",
            hex_ao="#9AA6A7",
            wash_scale=0.65,
            ao_dist=0.55,
            ao_strength=0.38,
            bump_strength=0.03,
        ),
        "carved": make_watercolor_material(
            "GrisCarvedStone",
            hex_light="#EEECE3",
            hex_warm_wash="#DED7C8",
            hex_cool_wash="#CDD6D4",
            hex_ao="#8C999B",
            wash_scale=0.95,
            ao_dist=0.45,
            ao_strength=0.42,
            bump_strength=0.034,
        ),
        "roof": make_watercolor_material(
            "GrisCeladonRoof",
            hex_light="#A9B9B9",
            hex_warm_wash="#97A8A9",
            hex_cool_wash="#7E9294",
            hex_ao="#627578",
            wash_scale=1.15,
            ao_dist=0.40,
            ao_strength=0.44,
            bump_strength=0.038,
        ),
        "roof_pale": make_watercolor_material(
            "GrisPaleTile",
            hex_light="#CBD5D2",
            hex_warm_wash="#B8C4C2",
            hex_cool_wash="#9BAEB0",
            hex_ao="#748689",
            wash_scale=1.25,
            ao_dist=0.35,
            ao_strength=0.38,
            bump_strength=0.036,
        ),
        "recess": make_watercolor_material(
            "GrisRecessSlate",
            hex_light="#9BA7A9",
            hex_warm_wash="#8A9699",
            hex_cool_wash="#79888B",
            hex_ao="#647376",
            wash_scale=1.1,
            ao_dist=0.48,
            ao_strength=0.28,
            bump_strength=0.02,
        ),
        "fracture": make_watercolor_material(
            "GrisFractureStone",
            hex_light="#EAE8DF",
            hex_warm_wash="#D8D2C5",
            hex_cool_wash="#C4CDCD",
            hex_ao="#8B989A",
            wash_scale=1.6,
            ao_dist=0.35,
            ao_strength=0.40,
            bump_strength=0.055,
        ),
        # Warm weathered antique Song timber (`#B8B3A6` ~ `#8F8B80` blended cleanly into white Song ink!)
        "wood": make_watercolor_material(
            "GrisAntiqueTimber",
            hex_light="#CEC7B8",
            hex_warm_wash="#B8B2A3",
            hex_cool_wash="#A29F94",
            hex_ao="#838075",
            wash_scale=1.1,
            ao_dist=0.38,
            ao_strength=0.36,
            bump_strength=0.042,
            roughness=0.90,
            aniso_stretch=(0.35, 1.8, 2.2),
        ),
        "wood_carved": make_watercolor_material(
            "GrisAntiqueTimberCarved",
            hex_light="#D8D1C2",
            hex_warm_wash="#C2BBB0",
            hex_cool_wash="#AAA79B",
            hex_ao="#88857A",
            wash_scale=1.35,
            ao_dist=0.32,
            ao_strength=0.38,
            bump_strength=0.036,
            roughness=0.88,
            aniso_stretch=(0.45, 1.5, 1.8),
        ),
        # Oxidized Song celadon-bronze collar / chain / bell
        "bronze": make_watercolor_material(
            "GrisPatinaBronze",
            hex_light="#A8B8B0",
            hex_warm_wash="#96A69D",
            hex_cool_wash="#83958F",
            hex_ao="#6B7C77",
            wash_scale=1.6,
            ao_dist=0.30,
            ao_strength=0.34,
            bump_strength=0.025,
            roughness=0.62,
            metallic=0.14,
        ),
        # Restrained pale antique gold (sundial celestial ticks, fulcrum axle boss, Song wind-bell)
        "gold": make_watercolor_material(
            "GrisPaleGold",
            hex_light="#E2D2A2",
            hex_warm_wash="#D2BE8A",
            hex_cool_wash="#BEAE82",
            hex_ao="#998A62",
            wash_scale=1.8,
            ao_dist=0.28,
            ao_strength=0.30,
            bump_strength=0.02,
            roughness=0.55,
            metallic=0.18,
        ),
        # Warm classical Song cinnabar seal-paste core
        "cinnabar": make_watercolor_material(
            "GrisWarmCinnabar",
            hex_light="#DF7B66",
            hex_warm_wash="#D16450",
            hex_cool_wash="#C45949",
            hex_ao="#A84A3E",
            wash_scale=1.8,
            ao_dist=0.35,
            ao_strength=0.28,
            bump_strength=0.032,
            roughness=0.86,
        ),
        "cinnabar_ink": make_watercolor_material(
            "GrisCinnabarCream",
            hex_light="#F5EFE5",
            hex_warm_wash="#EDE3D5",
            hex_cool_wash="#E6D9CA",
            hex_ao="#C99888",
            wash_scale=1.6,
            ao_dist=0.25,
            ao_strength=0.25,
            bump_strength=0.022,
            roughness=0.92,
        ),
        "cliff": make_soft_song_cliff_material(),
    }


# ==============================================================================
# Reusable 3D Architectural Primitives (BMesh)
# ==============================================================================
def create_obj_from_bmesh(scn, name: str, bm: bmesh.types.BMesh, mat, smooth_angle_deg: float = 30.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    if smooth_angle_deg > 0.0:
        bm2 = bmesh.new()
        bm2.from_mesh(mesh)
        thresh = math.radians(smooth_angle_deg)
        for e in bm2.edges:
            if len(e.link_faces) == 2:
                e.smooth = (e.calc_face_angle(0.0) < thresh)
            else:
                e.smooth = False
        for f in bm2.faces:
            f.smooth = all(e.smooth for e in f.edges)
        bm2.to_mesh(mesh)
        bm2.free()

    obj = bpy.data.objects.new(name, mesh)
    scn.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def add_box(bm, center, size, rot_euler=(0.0, 0.0, 0.0)):
    sx, sy, sz = size
    mat = (
        Matrix.Translation(Vector(center))
        @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_prism(bm, pts_2d_xz, y0, y1):
    n = len(pts_2d_xz)
    if n < 3:
        return
    vf = [bm.verts.new((x, y0, z)) for (x, z) in pts_2d_xz]
    vb = [bm.verts.new((x, y1, z)) for (x, z) in pts_2d_xz]
    try:
        bm.faces.new(vf)
    except ValueError:
        pass
    try:
        bm.faces.new(list(reversed(vb)))
    except ValueError:
        pass
    for i in range(n):
        j = (i + 1) % n
        try:
            bm.faces.new([vf[i], vf[j], vb[j], vb[i]])
        except ValueError:
            pass


def add_cyl(bm, center, r1, r2, depth, segs=16, rot_euler=(0.0, 0.0, 0.0)):
    mat = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r1, radius2=r2, depth=depth, matrix=mat
    )


def add_torus(bm, center, major_r, minor_r, maj_segs=24, min_segs=10, rot_euler=(0.0, 0.0, 0.0)):
    mat = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    rings = []
    for i in range(maj_segs):
        a = math.tau * i / maj_segs
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(min_segs):
            b = math.tau * j / min_segs
            r = major_r + minor_r * math.cos(b)
            x = r * ca
            y = r * sa
            z = minor_r * math.sin(b)
            ring.append(bm.verts.new(mat @ Vector((x, y, z))))
        rings.append(ring)
    for i in range(maj_segs):
        i2 = (i + 1) % maj_segs
        for j in range(min_segs):
            j2 = (j + 1) % min_segs
            bm.faces.new([rings[i][j], rings[i2][j], rings[i2][j2], rings[i][j2]])


def add_song_rock_slab(bm, center, size_xyz, rot_deg=(0.0, 0.0, 0.0), taper_top=0.84, seed: int = 0):
    rng = random.Random(seed)
    sx, sy, sz = size_xyz
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    raw_pts = [
        (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
        (-hx * taper_top, -hy * 0.88, hz), (hx * taper_top, -hy * 0.88, hz),
        (hx * taper_top, hy * 0.88, hz), (-hx * taper_top, hy * 0.88, hz),
    ]
    rot = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
    ctr = Vector(center)
    vs = []
    for (x, y, z) in raw_pts:
        p = rot @ Vector((
            x + rng.uniform(-0.07, 0.07) * sx,
            y + rng.uniform(-0.06, 0.06) * sy,
            z + rng.uniform(-0.06, 0.06) * sz,
        )) + ctr
        vs.append(bm.verts.new(p))
    faces_idx = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    new_faces = [bm.faces.new([vs[i] for i in fi]) for fi in faces_idx]
    edges = list({e for f in new_faces for e in f.edges})
    bmesh.ops.bevel(bm, geom=edges, offset=min(sx, sy, sz) * 0.14, segments=1, affect="EDGES", clamp_overlap=True)


def add_lotus_pedestal(bm_stone, bm_carved, cx, cy, z_bot, r_base, h_tot, segs=8):
    """Authentic Northern Song Sumeru pedestal with downturned & upturned carved lotus petals (`覆莲/仰莲石莲座`)."""
    # Ground slab
    add_cyl(bm_stone, (cx, cy, z_bot + h_tot * 0.14), r_base * 1.12, r_base * 1.06, h_tot * 0.28, segs=segs)
    # Lower upturned plinth trim
    add_cyl(bm_carved, (cx, cy, z_bot + h_tot * 0.34), r_base * 1.00, r_base * 0.86, h_tot * 0.16, segs=segs)
    # Recessed Sumeru waist (`束腰`)
    add_cyl(bm_stone, (cx, cy, z_bot + h_tot * 0.54), r_base * 0.78, r_base * 0.78, h_tot * 0.24, segs=segs)
    # Upper lotus bowl (`仰莲座`)
    add_cyl(bm_carved, (cx, cy, z_bot + h_tot * 0.78), r_base * 0.80, r_base * 0.98, h_tot * 0.24, segs=segs)
    # Top lotus rim cap
    add_cyl(bm_stone, (cx, cy, z_bot + h_tot * 0.94), r_base * 0.96, r_base * 0.84, h_tot * 0.12, segs=segs)

    # Sculpted ring of 12 upturned & downturned lotus petals around pedestal!
    n_petals = 12
    for i in range(n_petals):
        a = math.tau * i / n_petals
        ca, sa = math.cos(a), math.sin(a)
        # Upper upturned lotus petal
        px = cx + ca * (r_base * 0.89)
        py = cy + sa * (r_base * 0.89)
        add_box(
            bm_carved,
            (px, py, z_bot + h_tot * 0.77),
            (r_base * 0.28, r_base * 0.14, h_tot * 0.22),
            rot_euler=(math.radians(-18.0) * sa, math.radians(18.0) * ca, a + math.pi * 0.5),
        )
        # Lower downturned lotus petal
        px2 = cx + ca * (r_base * 0.94)
        py2 = cy + sa * (r_base * 0.94)
        add_box(
            bm_carved,
            (px2, py2, z_bot + h_tot * 0.33),
            (r_base * 0.28, r_base * 0.13, h_tot * 0.15),
            rot_euler=(math.radians(16.0) * sa, math.radians(-16.0) * ca, a + math.pi * 0.5),
        )


def add_jagged_oct_column(bm_stone, bm_carved, cx, cy, z_bot, z_top, r_bot, r_top, seed=1, with_reliefs=True):
    """Build a fluted octagonal Song stone column with weathered jagged top break & shallow cloud reliefs."""
    rng = random.Random(seed)
    n_seg = 8
    n_tiers = 10
    rings = []
    # Jagged top height offsets per octagonal vertex
    top_offs = [rng.uniform(-0.14, 0.14) * (z_top - z_bot) * 0.22 for _ in range(n_seg)]
    for t_i in range(n_tiers + 1):
        frac = t_i / n_tiers
        r = r_bot + (r_top - r_bot) * frac
        ring = []
        for s in range(n_seg):
            ang = math.tau * (s + 0.5) / n_seg
            zt = z_bot + (z_top - z_bot) * frac + (top_offs[s] * (frac ** 3.0))
            ring.append(bm_stone.verts.new((cx + r * math.cos(ang), cy + r * math.sin(ang), zt)))
        rings.append(ring)

    for t_i in range(n_tiers):
        r0, r1 = rings[t_i], rings[t_i + 1]
        for s in range(n_seg):
            s2 = (s + 1) % n_seg
            bm_stone.faces.new([r0[s], r0[s2], r1[s2], r1[s]])
    bm_stone.faces.new(list(reversed(rings[0])))
    # Chiseled faceted broken top cap with central fractured stone peak
    c_top = bm_stone.verts.new((cx, cy, z_top + rng.uniform(-0.04, 0.06)))
    for s in range(n_seg):
        s2 = (s + 1) % n_seg
        bm_stone.faces.new([rings[-1][s], rings[-1][s2], c_top])

    if with_reliefs:
        col_h = z_top - z_bot
        # Subtle carved Song stone collar rings & coiling cloud-dragon relief bands (`盘龙浅浮雕`)
        for frac in (0.24, 0.52, 0.78):
            zr = z_bot + col_h * frac
            rr = r_bot + (r_top - r_bot) * frac
            add_cyl(bm_carved, (cx, cy, zr), rr * 1.07, rr * 1.07, 0.055, segs=8)
        # Coiling sculpted dragon/cloud relief rib spiraling softly up the octagonal column
        n_coil = 26
        for k in range(n_coil):
            t0 = 0.08 + 0.78 * (k / n_coil)
            t1 = 0.08 + 0.78 * ((k + 1) / n_coil)
            a0 = t0 * math.tau * 1.85 + seed * 0.7
            a1 = t1 * math.tau * 1.85 + seed * 0.7
            r0 = (r_bot + (r_top - r_bot) * t0) * 1.02
            r1 = (r_bot + (r_top - r_bot) * t1) * 1.02
            p0 = Vector((cx + r0 * math.cos(a0), cy + r0 * math.sin(a0), z_bot + col_h * t0))
            p1 = Vector((cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), z_bot + col_h * t1))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            yaw = math.atan2(dv.y, dv.x)
            pitch = -math.atan2(dv.z, max(1e-4, math.hypot(dv.x, dv.y)))
            add_box(bm_carved, mid, (dv.length * 1.15, 0.055, 0.048), rot_euler=(0.0, pitch, yaw))


def add_song_curved_tile(bm, center, length, radius, arc_deg=145.0, thick=0.028, rot_deg=(0.0, 0.0, 0.0), broken_end=True, seed=1):
    """Build a true 3D curved Song ceramic barrel/pan roof tile (`筒瓦 / 板瓦`) with thickness & optional fractured end."""
    rng = random.Random(seed)
    mat = Matrix.Translation(Vector(center)) @ Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    nx = 10
    na = 10
    a_half = math.radians(arc_deg * 0.5)
    grid_o = []
    grid_i = []
    # Optional jagged ceramic fracture along +X end
    end_jags = [rng.uniform(-0.22, 0.08) * length if broken_end else 0.0 for _ in range(na + 1)]
    for ix in range(nx + 1):
        u = ix / nx
        row_o, row_i = [], []
        for ia in range(na + 1):
            v = ia / na
            ang = -a_half + 2.0 * a_half * v
            # Slight Song barrel-tile taper along length
            r_cur = radius * (1.0 - 0.12 * u)
            lx = -0.5 * length + (length + end_jags[ia]) * u
            po = mat @ Vector((lx, r_cur * math.sin(ang), r_cur * math.cos(ang)))
            pi = mat @ Vector((lx, (r_cur - thick) * math.sin(ang), (r_cur - thick) * math.cos(ang)))
            row_o.append(bm.verts.new(po))
            row_i.append(bm.verts.new(pi))
        grid_o.append(row_o)
        grid_i.append(row_i)

    for ix in range(nx):
        for ia in range(na):
            bm.faces.new([grid_o[ix][ia], grid_o[ix + 1][ia], grid_o[ix + 1][ia + 1], grid_o[ix][ia + 1]])
            bm.faces.new([grid_i[ix][ia], grid_i[ix][ia + 1], grid_i[ix + 1][ia + 1], grid_i[ix + 1][ia]])
    # Close side rims & ends
    for ix in range(nx):
        bm.faces.new([grid_i[ix][0], grid_o[ix][0], grid_o[ix + 1][0], grid_i[ix + 1][0]])
        bm.faces.new([grid_o[ix][na], grid_i[ix][na], grid_i[ix + 1][na], grid_o[ix + 1][na]])
    for ia in range(na):
        bm.faces.new([grid_i[0][ia], grid_i[0][ia + 1], grid_o[0][ia + 1], grid_o[0][ia]])
        bm.faces.new([grid_o[nx][ia], grid_o[nx][ia + 1], grid_i[nx][ia + 1], grid_i[nx][ia]])


def add_song_hip_gable_roof(
    bm_roof, bm_trim, center_xyz, span_x, depth_y, height_z,
    eave_lift=0.22, n_ribs=13, rot_y_rad=0.0, broken_left=False, broken_right=False
):
    """Authentic concave Northern Song upturned hip-and-gable roof (`歇山顶飞檐翘角`), with optional tilt & broken end."""
    cx, cy, cz = center_xyz
    nx, ny = 20, 12
    rot_m = Euler((0.0, rot_y_rad, 0.0), "XYZ").to_matrix()
    origin = Vector((cx, cy, cz))

    def roof_pt_local(u, v):
        au, av = abs(u), abs(v)
        ridge_half = 0.54
        hip_t = max(0.0, (au - ridge_half) / (1.0 - ridge_half))
        slope_dist = max(av, hip_t)
        z_curve = height_z * ((1.0 - slope_dist) ** 1.65)
        corner_flare = eave_lift * (au ** 2.3) * (0.45 + 0.55 * (av ** 1.6))
        x = u * (span_x * 0.5) * (1.0 + 0.07 * (slope_dist ** 2))
        y = v * (depth_y * 0.5) * (1.0 + 0.06 * (slope_dist ** 2))
        z = z_curve + corner_flare
        return Vector((x, y, z))

    def to_world(p_loc):
        return origin + (rot_m @ p_loc)

    u_min = -0.64 if broken_left else -1.0
    u_max = 0.64 if broken_right else 1.0
    thick = 0.075
    grid_t, grid_b = [], []
    for iy in range(ny + 1):
        v = -1.0 + 2.0 * (iy / ny)
        row_t, row_b = [], []
        for ix in range(nx + 1):
            u = u_min + (u_max - u_min) * (ix / nx)
            # Jagged broken edge profile if broken_left / broken_right
            u_eff = u
            if broken_left and ix == 0:
                u_eff += 0.08 * math.sin(v * 5.2)
            if broken_right and ix == nx:
                u_eff -= 0.08 * math.cos(v * 4.8)
            pl = roof_pt_local(u_eff, v)
            row_t.append(bm_roof.verts.new(to_world(pl)))
            row_b.append(bm_roof.verts.new(to_world(pl - Vector((0, 0, thick)))))
        grid_t.append(row_t)
        grid_b.append(row_b)

    for iy in range(ny):
        for ix in range(nx):
            bm_roof.faces.new([grid_t[iy][ix], grid_t[iy][ix + 1], grid_t[iy + 1][ix + 1], grid_t[iy + 1][ix]])
            bm_roof.faces.new([grid_b[iy][ix], grid_b[iy + 1][ix], grid_b[iy + 1][ix + 1], grid_b[iy][ix + 1]])
    for ix in range(nx):
        bm_roof.faces.new([grid_b[0][ix], grid_b[0][ix + 1], grid_t[0][ix + 1], grid_t[0][ix]])
        bm_roof.faces.new([grid_t[ny][ix], grid_t[ny][ix + 1], grid_b[ny][ix + 1], grid_b[ny][ix]])
    for iy in range(ny):
        bm_roof.faces.new([grid_t[iy][0], grid_t[iy + 1][0], grid_b[iy + 1][0], grid_b[iy][0]])
        bm_roof.faces.new([grid_b[iy][nx], grid_b[iy + 1][nx], grid_t[iy + 1][nx], grid_t[iy][nx]])

    # Sculpted curved Song tile ribs (`瓦垄`)
    ridge_half = 0.54
    for r in range(n_ribs):
        u = (u_min + 0.10) + ((u_max - 0.10) - (u_min + 0.10)) * (r / max(1, n_ribs - 1))
        hip_v_lim = max(0.05, (abs(u) - ridge_half) / max(1e-4, 1.0 - ridge_half))
        v_start = -0.94
        v_end = -min(0.86, hip_v_lim + 0.04)
        if v_end <= v_start + 0.08:
            continue
        for seg in range(5):
            v0 = v_start + (v_end - v_start) * (seg / 5.0)
            v1 = v_start + (v_end - v_start) * ((seg + 1) / 5.0)
            p0 = to_world(roof_pt_local(u, v0) + Vector((0, 0, 0.018)))
            p1 = to_world(roof_pt_local(u, v1) + Vector((0, 0, 0.018)))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            pitch = math.atan2(dv.z, max(1e-4, dv.y))
            add_box(bm_roof, mid, (0.028, dv.length * 1.05, 0.025), rot_euler=(pitch, rot_y_rad, 0.0))

    # Diagonal corner hip ridges (`戗脊`) on unbroken sides
    for s in (-1.0, 1.0):
        if (s < 0 and broken_left) or (s > 0 and broken_right):
            continue
        for seg in range(6):
            t0, t1 = seg / 6.0, (seg + 1) / 6.0
            u0 = s * (ridge_half + (0.98 - ridge_half) * t0)
            u1 = s * (ridge_half + (0.98 - ridge_half) * t1)
            v0 = -0.04 - 0.94 * t0
            v1 = -0.04 - 0.94 * t1
            p0 = to_world(roof_pt_local(u0, v0) + Vector((0, 0, 0.032)))
            p1 = to_world(roof_pt_local(u1, v1) + Vector((0, 0, 0.032)))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            yaw = math.atan2(dv.y, dv.x)
            pitch = -math.atan2(dv.z, max(1e-4, math.hypot(dv.x, dv.y)))
            add_box(bm_trim, mid, (dv.length * 1.06, 0.056, 0.054), rot_euler=(0.0, pitch, yaw))

    # Main roof ridge beam (`正脊`) + upturned Song finials (`鸱吻`) on intact ends
    r_u0 = max(-ridge_half, u_min + 0.05)
    r_u1 = min(ridge_half, u_max - 0.05)
    if r_u1 > r_u0 + 0.1:
        r_mid_u = 0.5 * (r_u0 + r_u1)
        r_len = (r_u1 - r_u0) * span_x * 0.5
        p_ridge = to_world(Vector((r_mid_u * span_x * 0.5, 0.0, height_z + 0.055)))
        add_box(bm_trim, p_ridge, (r_len, 0.11, 0.10), rot_euler=(0.0, rot_y_rad, 0.0))
        for s, u_end in ((-1.0, r_u0), (1.0, r_u1)):
            if (s < 0 and broken_left) or (s > 0 and broken_right):
                continue
            pf = to_world(Vector((u_end * span_x * 0.5, 0.0, height_z + 0.13)))
            add_box(bm_trim, pf, (0.11, 0.13, 0.18), rot_euler=(0.0, rot_y_rad + s * 0.18, 0.0))


def add_song_balustrade_post(bm_carved, center_base, height=0.38, lean_y_rad=0.0, with_lotus_cap=True):
    """Exquisite Northern Song carved balustrade post (`望柱`) with lotus-bud finial (`莲花头`), matching arch_bridge!"""
    rot_m = Euler((0.0, lean_y_rad, 0.0), "XYZ").to_matrix()
    base = Vector(center_base)
    p_mid = base + rot_m @ Vector((0, 0, height * 0.5))
    add_box(bm_carved, p_mid, (0.072, 0.078, height), rot_euler=(0.0, lean_y_rad, 0.0))
    if with_lotus_cap:
        p_col = base + rot_m @ Vector((0, 0, height + 0.032))
        add_box(bm_carved, p_col, (0.098, 0.102, 0.048), rot_euler=(0.0, lean_y_rad, 0.0))
        p_bud = base + rot_m @ Vector((0, 0, height + 0.095))
        add_cyl(bm_carved, p_bud, 0.044, 0.012, 0.088, segs=10, rot_euler=(0.0, lean_y_rad, 0.0))


# ==============================================================================
# Helper: Pixel-to-World Coordinate Mapper for Exact Anchor Lock!
# ==============================================================================
def make_px_mapper(res_x: int, res_y: int, ortho_scale: float, cam_x: float = 0.0, cam_z: float = 0.0):
    """Map exact target image pixel (px, py) [top-left origin] to world (x, z) on y=0 plane."""
    wpp = ortho_scale / float(max(res_x, res_y))
    def p2w(px: float, py: float):
        wx = cam_x + (px - res_x * 0.5) * wpp
        wz = cam_z + (res_y * 0.5 - py) * wpp
        return wx, wz
    return p2w, wpp


# ==============================================================================
# SUITE A (1-1 观星残晷): 5 Assets
# ==============================================================================
def build_sundial_gnomon(scn, mats):
    """1. Giant Northern Song tilted equatorial stone sundial (`sundial_gnomon_gris.png`, 560x520)."""
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_gold = bmesh.new()
    bm_recess = bmesh.new()

    p2w, wpp = make_px_mapper(560, 520, 5.6)
    cx, cz_base = p2w(265.0, 486.0)
    # 1. Half-buried carved Song lotus Sumeru stone base (`雕纹宋代石台底座`)
    add_lotus_pedestal(bm_stone, bm_carved, cx, 0.0, cz_base, r_base=1.18, h_tot=0.98, segs=8)
    # Carved cloud-scroll side buttresses (`云纹抱鼓`)
    for s in (-1.0, 1.0):
        add_box(bm_carved, (cx + s * 0.96, -0.05, cz_base + 0.42), (0.36, 0.44, 0.56), rot_euler=(0, s * 0.14, 0))
        add_song_rock_slab(bm_stone, (cx + s * 1.24, -0.10, cz_base + 0.16), (0.62, 0.46, 0.34), rot_deg=(4, s * 12, 8), seed=101 if s < 0 else 102)

    # Support cradle pier rising to hold the equatorial disc
    dcx, dcz = p2w(258.0, 344.0)
    add_box(bm_stone, (dcx + 0.08, 0.08, 0.5 * (cz_base + 0.85 + dcz)), (0.78, 0.72, max(0.3, dcz - cz_base - 0.65)))
    add_box(bm_carved, (dcx + 0.08, 0.0, dcz - 0.30), (0.98, 0.82, 0.22))

    # 2. Tilted Equatorial Stone Dial Disc (`环形赤道刻度晷盘`, oblique Song equatorial tilt showing thick rim + face!)
    disc_rot = Euler((math.radians(44.0), math.radians(24.0), math.radians(-14.0)), "XYZ").to_matrix()
    disc_ctr = Vector((dcx, 0.0, dcz))

    def d_world(lx, ly, lz):
        return disc_ctr + disc_rot @ Vector((lx, ly, lz))

    # Main beveled circular equatorial stone disc (with subtle weathered chip on outer-left edge)
    n_seg = 44
    r_out = 1.48
    r_in = 1.16
    thick = 0.26
    top_ring, bot_ring, mid_ring = [], [], []
    for k in range(n_seg):
        a = math.tau * k / n_seg
        chip = 0.90 if (2.6 < a < 3.3) else (0.95 if (3.3 <= a < 3.65) else 1.0)
        ro = r_out * chip
        top_ring.append(bm_stone.verts.new(d_world(math.cos(a) * ro, math.sin(a) * ro, thick * 0.5)))
        bot_ring.append(bm_stone.verts.new(d_world(math.cos(a) * ro, math.sin(a) * ro, -thick * 0.5)))
        mid_ring.append(bm_carved.verts.new(d_world(math.cos(a) * ro * 1.02, math.sin(a) * ro * 1.02, 0.0)))
    bm_stone.faces.new(top_ring)
    bm_stone.faces.new(list(reversed(bot_ring)))
    for k in range(n_seg):
        k2 = (k + 1) % n_seg
        bm_stone.faces.new([bot_ring[k], bot_ring[k2], top_ring[k2], top_ring[k]])

    # Raised carved stone outer bezel molding & recessed inner astronomical dial face
    add_torus(bm_carved, disc_ctr + disc_rot @ Vector((0, 0, thick * 0.5 + 0.02)), r_out * 0.90, 0.048, maj_segs=36, min_segs=8, rot_euler=disc_rot.to_euler())
    add_torus(bm_carved, disc_ctr + disc_rot @ Vector((0, 0, thick * 0.5 + 0.015)), r_out * 0.56, 0.032, maj_segs=32, min_segs=8, rot_euler=disc_rot.to_euler())

    # Delicate pale-gold inlaid star orbits & 24 Song时辰 graduation ticks (`极克制淡金微刻星轨与时辰纹`)
    add_torus(bm_gold, disc_ctr + disc_rot @ Vector((0, 0, thick * 0.5 + 0.026)), r_out * 0.78, 0.016, maj_segs=36, min_segs=6, rot_euler=disc_rot.to_euler())
    add_torus(bm_gold, disc_ctr + disc_rot @ Vector((0, 0, thick * 0.5 + 0.026)), r_out * 0.42, 0.014, maj_segs=28, min_segs=6, rot_euler=disc_rot.to_euler())
    for tk in range(24):
        if tk in (10, 11):
            continue  # ancient weathered gap
        a = math.tau * tk / 24.0
        r0 = r_out * (0.46 if tk % 3 == 0 else 0.60)
        r1 = r_out * 0.84
        p0 = d_world(math.cos(a) * r0, math.sin(a) * r0, thick * 0.5 + 0.024)
        p1 = d_world(math.cos(a) * r1, math.sin(a) * r1, thick * 0.5 + 0.024)
        mid = 0.5 * (p0 + p1)
        dv = p1 - p0
        q_rot = dv.to_track_quat("X", "Z").to_euler()
        add_box(bm_gold if tk % 2 == 0 else bm_recess, mid, (dv.length, 0.022 if tk % 3 == 0 else 0.015, 0.018), rot_euler=q_rot)

    # 3. Slender Graceful Song Stone Gnomon Needle (`纤长优雅的宋代素白石晷针`, pointing up-right to ~(442, 48)!)
    tip_x, tip_z = p2w(442.0, 48.0)
    g_start = d_world(0.0, 0.0, thick * 0.35)
    g_end = Vector((tip_x, -0.18, tip_z))
    g_dir = g_end - g_start
    g_len = g_dir.length
    g_quat = g_dir.to_track_quat("Z", "Y").to_euler()
    # Tapered octagonal stone needle
    add_cyl(bm_stone, g_start + g_dir * 0.5, 0.165, 0.036, g_len, segs=8, rot_euler=g_quat)
    # Carved Song decorative ring collar near gnomon base + subtle gold band 1/3 up
    add_cyl(bm_carved, g_start + g_dir * 0.07, 0.27, 0.19, 0.22, segs=8, rot_euler=g_quat)
    add_cyl(bm_gold, g_start + g_dir * 0.30, 0.135, 0.130, 0.045, segs=12, rot_euler=g_quat)
    # Cloud-scroll stone boss clamping gnomon root to dial center
    add_cyl(bm_carved, g_start, 0.34, 0.26, 0.18, segs=12, rot_euler=disc_rot.to_euler())

    create_obj_from_bmesh(scn, "SundialStone", bm_stone, mats["stone"], smooth_angle_deg=28.0)
    create_obj_from_bmesh(scn, "SundialCarved", bm_carved, mats["carved"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "SundialGold", bm_gold, mats["gold"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "SundialRecess", bm_recess, mats["recess"], smooth_angle_deg=30.0)


def build_huabiao(scn, mats, is_right: bool):
    """2 & 3. Northern Song Stargazing Huabiao Stone Pillar (`huabiao_pillar_left/right_gris.png`)."""
    h_px = 620 if is_right else 580
    ortho = 6.2 if is_right else 5.8
    p2w, _ = make_px_mapper(340, h_px, ortho)

    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_gold = bmesh.new()

    cx, z_bot = p2w(170.0, h_px - 22.0)
    _, z_top = p2w(170.0, 96.0 if is_right else 68.0)

    # 1. Exquisite Song Lotus Sumeru Pedestal (`覆莲/仰莲石莲座底座`)
    ped_h = 0.92
    add_lotus_pedestal(bm_stone, bm_carved, cx, 0.0, z_bot, r_base=0.76, h_tot=ped_h, segs=8)
    # Flanking ground weathering stones
    add_song_rock_slab(bm_stone, (cx - 0.72, -0.10, z_bot + 0.10), (0.44, 0.36, 0.22), rot_deg=(4, -10, 12), seed=201 if not is_right else 203)
    add_song_rock_slab(bm_stone, (cx + 0.74, 0.06, z_bot + 0.09), (0.40, 0.34, 0.20), rot_deg=(-5, 14, -8), seed=202 if not is_right else 204)

    # 2. Tall Octagonal Fluted Column with Coiling Cloud-Dragon Shallow Relief (`八角盘龙浅浮雕石柱`)
    add_jagged_oct_column(
        bm_stone, bm_carved, cx, 0.0, z_bot + ped_h - 0.04, z_top,
        r_bot=0.35, r_top=0.30, seed=31 if not is_right else 47, with_reliefs=True
    )

    # 3. Iconic Sculpted Song Auspicious Cloud-Board (`祥云云板 / 卷云残翅`)
    z_cb = z_top - 0.72
    # Carved stone cloud-collar wrapping column
    add_cyl(bm_carved, (cx, 0.0, z_cb), 0.42, 0.42, 0.40, segs=8)
    add_cyl(bm_stone, (cx, 0.0, z_cb + 0.22), 0.46, 0.38, 0.08, segs=8)
    add_cyl(bm_stone, (cx, 0.0, z_cb - 0.22), 0.38, 0.46, 0.08, segs=8)

    def add_cloud_wing(side: float, intact: bool):
        """Sculpt layered Song auspicious scroll-cloud wing (`祥云卷云翼`) from beveled organic lobes."""
        span = 0.88 if intact else 0.56
        # Main carved cloud board core slab
        pts = [
            (cx + side * 0.32, z_cb - 0.14),
            (cx + side * (0.32 + span * 0.72), z_cb - 0.15),
            (cx + side * (0.32 + span), z_cb - 0.04 if intact else z_cb - 0.08),
            (cx + side * (0.32 + span * 0.94), z_cb + 0.16 if intact else z_cb + 0.10),
            (cx + side * (0.32 + span * 0.65), z_cb + 0.20 if intact else z_cb + 0.13),
            (cx + side * 0.32, z_cb + 0.14),
        ]
        if side < 0:
            pts = list(reversed(pts))
        add_prism(bm_stone, pts, -0.075, 0.075)
        # Sculpted rolling cloud-scroll lobes (`祥云卷瓣`) curling upward at the tip!
        lobe_specs = (
            [(0.48, 0.05, 0.15), (0.72, 0.08, 0.18), (0.96, 0.15, 0.17), (1.10, 0.02, 0.13)]
            if intact else
            [(0.46, 0.04, 0.14), (0.68, 0.06, 0.15)]
        )
        for lx, lz, lr in lobe_specs:
            add_cyl(
                bm_carved,
                (cx + side * lx, 0.0, z_cb + lz),
                lr, lr * 0.92, 0.17, segs=12, rot_euler=(math.pi * 0.5, 0.0, 0.0)
            )
        # Front recessed scroll-curl ridge lines
        for lx, lz in ([(0.58, 0.02), (0.86, 0.10)] if intact else [(0.56, 0.02)]):
            add_torus(
                bm_carved, (cx + side * lx, -0.08, z_cb + lz),
                0.085, 0.024, maj_segs=14, min_segs=6, rot_euler=(math.pi * 0.5, 0.0, 0.0)
            )

    add_cloud_wing(-1.0, intact=True)
    add_cloud_wing(1.0, intact=is_right)

    # Right stargazing pillar crown: weathered Song stone armillary sighting crescent (`观天残环`)!
    if is_right:
        add_cyl(bm_carved, (cx, 0.0, z_top + 0.06), 0.36, 0.30, 0.14, segs=8)
        n_arc = 14
        r_ring = 0.34
        for k in range(n_arc):
            a0 = math.radians(-18.0 + 188.0 * (k / n_arc))
            a1 = math.radians(-18.0 + 188.0 * ((k + 1) / n_arc))
            p0 = Vector((cx + r_ring * math.cos(a0), 0.0, z_top + 0.32 + r_ring * math.sin(a0)))
            p1 = Vector((cx + r_ring * math.cos(a1), 0.0, z_top + 0.32 + r_ring * math.sin(a1)))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            pitch = -math.atan2(dv.z, max(1e-4, dv.x))
            add_box(bm_carved, mid, (dv.length * 1.12, 0.095, 0.078), rot_euler=(0.0, pitch, 0.0))
        add_cyl(bm_gold, (cx, -0.02, z_top + 0.30), 0.065, 0.065, 0.12, segs=12, rot_euler=(math.pi * 0.5, 0, 0))

    create_obj_from_bmesh(scn, "HuabiaoStone", bm_stone, mats["stone"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "HuabiaoCarved", bm_carved, mats["carved"], smooth_angle_deg=28.0)
    if is_right:
        create_obj_from_bmesh(scn, "HuabiaoGold", bm_gold, mats["gold"], smooth_angle_deg=35.0)


def build_central_plinth(scn, mats):
    """4. Song Stargazing High Stone Plinth (`central_plinth_gris.png`, 360x420; exact walkable deck at y=66!)."""
    p2w, _ = make_px_mapper(360, 420, 4.2)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_recess = bmesh.new()

    cx, z_deck = p2w(180.0, 66.0)
    _, z_bot = p2w(180.0, 404.0)

    # 1. Battered Song Ashlar Masonry Tower Body (`风化条石砌缝高台`)
    body_h = (z_deck - 0.62) - z_bot
    # Core battered wall
    pts_core = [
        (cx - 1.24, z_bot), (cx + 1.24, z_bot),
        (cx + 1.12, z_deck - 0.62), (cx - 1.12, z_deck - 0.62),
    ]
    add_prism(bm_stone, pts_core, -0.58, 0.58)

    # Sculpted ashlar masonry courses (`风化条石砌缝`) on front face with subtle relief
    rng = random.Random(1105)
    n_rows = 7
    row_h = body_h / n_rows
    for r in range(n_rows):
        rz0 = z_bot + r * row_h
        rz1 = rz0 + row_h - 0.025
        frac = (r + 0.5) / n_rows
        half_w = 1.24 + (1.12 - 1.24) * frac
        n_cols = 4 if r % 2 == 0 else 5
        cw = (2.0 * half_w) / n_cols
        for c in range(n_cols):
            bx0 = cx - half_w + c * cw + 0.018
            bx1 = cx - half_w + (c + 1) * cw - 0.018
            bm_x = 0.5 * (bx0 + bx1)
            # Skip blocks directly inside the central arched doorway opening!
            if abs(bm_x - cx) < 0.44 and rz0 < z_bot + 1.32:
                continue
            depth_off = rng.uniform(-0.015, 0.022)
            add_box(bm_stone, (bm_x, -0.59 - depth_off * 0.5, 0.5 * (rz0 + rz1)), (bx1 - bx0, 0.07 + depth_off, rz1 - rz0))

    # 2. Graceful Semicircular Song Stone Arch Doorway (`雅致圆拱石券门洞`)
    arch_r = 0.48
    arch_spring_z = z_bot + 0.86
    # Recessed luminous cool-slate doorway niche backing
    arch_pts = [(cx - arch_r, z_bot), (cx + arch_r, z_bot)]
    for k in range(17):
        a = math.pi * (k / 16.0)
        arch_pts.append((cx + math.cos(a) * arch_r, arch_spring_z + math.sin(a) * arch_r))
    add_prism(bm_recess, arch_pts, -0.60, -0.52)

    # Carved door jamb pilasters + individually sculpted radial arch voussoir stones (`拱券石`)!
    for s in (-1.0, 1.0):
        add_box(bm_carved, (cx + s * (arch_r + 0.08), -0.60, 0.5 * (z_bot + arch_spring_z)), (0.16, 0.14, arch_spring_z - z_bot))
        add_box(bm_carved, (cx + s * (arch_r + 0.09), -0.61, arch_spring_z), (0.20, 0.16, 0.09))
    n_vous = 11
    for i in range(n_vous):
        a0 = math.pi * (i / n_vous)
        a1 = math.pi * ((i + 1) / n_vous)
        am = 0.5 * (a0 + a1)
        r_mid = arch_r + 0.095
        vx = cx + math.cos(am) * r_mid
        vz = arch_spring_z + math.sin(am) * r_mid
        arc_w = (arch_r + 0.10) * (a1 - a0) * 0.90
        add_box(bm_carved, (vx, -0.61, vz), (0.175, 0.14, arc_w), rot_euler=(0.0, -am, 0.0))

    # 3. Corbelled Song Stone Cornice & Walkable Terrace Deck (`y = 66` EXACT!)
    add_box(bm_carved, (cx, 0.0, z_deck - 0.52), (2.46, 1.24, 0.22))
    add_box(bm_stone, (cx, 0.0, z_deck - 0.30), (2.72, 1.36, 0.22))
    # Corbel bracket teeth under deck coping
    for bx in (-1.10, -0.66, -0.22, 0.22, 0.66, 1.10):
        add_box(bm_carved, (cx + bx, -0.68, z_deck - 0.32), (0.14, 0.18, 0.20))
    # Flat top walkable bluestone terrace deck slab (top face right at z_deck!)
    add_box(bm_carved, (cx, 0.0, z_deck - 0.095), (2.94, 1.48, 0.19))

    # 4. Exquisite Fine Song Stone Balustrade & Lotus Posts (`顶部精致细石栏杆与望柱`, rising cleanly from z_deck!)
    post_xs = [-1.32, -0.88, -0.44, 0.44, 0.88, 1.32]
    for idx, px in enumerate(post_xs):
        add_song_balustrade_post(bm_carved, (cx + px, -0.32, z_deck), height=0.25, with_lotus_cap=True)
    # Left & right balustrade bays (leaving gentle open observatory entrance at center!)
    for (xa, xb) in ((-1.32, -0.44), (0.44, 1.32)):
        mx = 0.5 * (xa + xb)
        span = xb - xa
        add_box(bm_carved, (cx + mx, -0.32, z_deck + 0.21), (span, 0.06, 0.042))
        add_box(bm_carved, (cx + mx, -0.32, z_deck + 0.055), (span, 0.055, 0.04))
        for k in range(5):
            bx = xa + span * ((k + 1) / 6.0)
            add_box(bm_stone, (cx + bx, -0.32, z_deck + 0.135), (0.028, 0.035, 0.15))

    create_obj_from_bmesh(scn, "PlinthStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "PlinthCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "PlinthRecess", bm_recess, mats["recess"], smooth_angle_deg=26.0)


def build_stone_lintel_occluder(scn, mats):
    """
    5. Collapsed Northern Song Ancient Archway Lintel & Flying Eave (`stone_lintel_occluder_gris.png`, 560x580).
    Ground foot at y=548, weathered right stone gate-pier (`x=345..510`) cradling a slanted collapsed
    carved Song architrave + `斗拱` brackets + upturned celadon flying-eave roof (`x=46..480`).
    """
    p2w, _ = make_px_mapper(560, 580, 5.8)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_recess = bmesh.new()
    bm_frac = bmesh.new()

    pier_x, z_bot = p2w(426.0, 548.0)
    _, z_pier_top = p2w(426.0, 206.0)

    # 1. Weathered Grounded Right Song Gate-Pier (`右侧风化古石墩`)
    # Stepped Sumeru base + flanking drum stone (`抱鼓石`)
    add_box(bm_stone, (pier_x, 0.0, z_bot + 0.16), (1.76, 1.24, 0.32))
    add_box(bm_carved, (pier_x, 0.0, z_bot + 0.42), (1.52, 1.08, 0.22))
    add_box(bm_stone, (pier_x, 0.0, z_bot + 0.62), (1.36, 0.96, 0.20))
    for s in (-1.0, 1.0):
        add_cyl(bm_carved, (pier_x + s * 0.78, -0.05, z_bot + 0.48), 0.28, 0.26, 0.38, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
    # Main ashlar pier shaft with subtle carved recessed panel & masonry joints
    shaft_bot = z_bot + 0.72
    shaft_h = z_pier_top - shaft_bot
    add_box(bm_stone, (pier_x, 0.0, 0.5 * (shaft_bot + z_pier_top)), (1.18, 0.88, shaft_h))
    add_box(bm_carved, (pier_x, -0.45, 0.5 * (shaft_bot + z_pier_top)), (0.74, 0.06, shaft_h - 0.36))
    add_box(bm_recess, (pier_x, -0.48, 0.5 * (shaft_bot + z_pier_top)), (0.52, 0.03, shaft_h - 0.56))
    # Carved masonry belt bands
    for frac in (0.33, 0.66):
        add_box(bm_carved, (pier_x, 0.0, shaft_bot + shaft_h * frac), (1.24, 0.94, 0.08))

    # Tiered Song `斗拱` corbel bracket cluster jutting leftward to cradle the collapsed slanted lintel!
    add_box(bm_carved, (pier_x - 0.14, 0.0, z_pier_top + 0.06), (1.46, 0.94, 0.22))
    add_box(bm_stone, (pier_x - 0.32, 0.0, z_pier_top + 0.28), (1.76, 1.02, 0.22))
    for bx in (-0.98, -0.58, -0.18, 0.22):
        add_box(bm_carved, (pier_x + bx, -0.46, z_pier_top + 0.22), (0.18, 0.24, 0.22))
    # Sculpted hanging cloud-bracket (`雀替`) under the left overhang
    add_box(bm_carved, (pier_x - 0.82, 0.0, z_pier_top - 0.14), (0.54, 0.38, 0.24), rot_euler=(0, math.radians(-12.0), 0))
    add_box(bm_carved, (pier_x - 0.70, 0.0, z_pier_top - 0.34), (0.32, 0.32, 0.20))

    # 2. Collapsed Slanted Carved Song Archway Lintel & Broken Flying-Eave Roof (`崩塌古坊门楣`, tilted -10.5 deg!)
    # Matches exact cantilever span from right pier (468, 128) to left tip (54, 206)!
    p_l_x, p_l_z = p2w(60.0, 206.0)
    p_r_x, p_r_z = p2w(466.0, 130.0)
    l_ctr = Vector((0.5 * (p_l_x + p_r_x), 0.0, 0.5 * (p_l_z + p_r_z)))
    l_len = math.hypot(p_r_x - p_l_x, p_r_z - p_l_z)
    tilt_rad = -math.atan2(p_r_z - p_l_z, p_r_x - p_l_x)  # rot_y in Blender (positive Y tilts +X down, so negative tilts +X up!)
    rot_m = Euler((0.0, tilt_rad, 0.0), "XYZ").to_matrix()

    def l_world(lx, ly, lz):
        return l_ctr + rot_m @ Vector((lx, ly, lz))

    # Main carved architrave (`大额枋`) + lower molding + recessed carved floral/cloud plaque (`断石雕花`)
    add_box(bm_stone, l_world(0.0, 0.0, -0.06), (l_len * 0.96, 0.64, 0.44), rot_euler=(0.0, tilt_rad, 0.0))
    add_box(bm_carved, l_world(0.0, 0.0, -0.32), (l_len * 0.92, 0.72, 0.14), rot_euler=(0.0, tilt_rad, 0.0))
    add_box(bm_carved, l_world(0.0, -0.34, -0.04), (l_len * 0.80, 0.06, 0.28), rot_euler=(0.0, tilt_rad, 0.0))
    add_box(bm_recess, l_world(0.0, -0.37, -0.04), (l_len * 0.70, 0.03, 0.17), rot_euler=(0.0, tilt_rad, 0.0))
    # Carved Song floral/cloud fretwork relief medallions along the lintel plaque!
    for k in range(5):
        fx = -l_len * 0.30 + (l_len * 0.60) * (k / 4.0)
        add_box(bm_carved, l_world(fx, -0.38, -0.04), (0.28, 0.04, 0.10), rot_euler=(0.0, tilt_rad, 0.0))
        add_cyl(bm_stone, l_world(fx, -0.39, -0.04), 0.065, 0.065, 0.04, segs=10, rot_euler=(math.pi * 0.5, tilt_rad, 0.0))

    # Row of Song `斗拱` bracket blocks along the upper cornice beneath the slanted flying-eave roof
    add_box(bm_carved, l_world(0.08, 0.0, 0.22), (l_len * 0.94, 0.78, 0.16), rot_euler=(0.0, tilt_rad, 0.0))
    for k in range(7):
        bx = -l_len * 0.38 + (l_len * 0.80) * (k / 6.0)
        add_box(bm_stone, l_world(bx, -0.38, 0.24), (0.14, 0.22, 0.18), rot_euler=(0.0, tilt_rad, 0.0))

    # Upturned Concave Song Celadon-Tile Broken Flying-Eave Roof (`残破宋代飞檐翘角`) crowning the slanted lintel!
    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=l_world(0.14, 0.0, 0.32),
        span_x=l_len * 1.06, depth_y=1.34, height_z=0.58,
        eave_lift=0.28, n_ribs=15, rot_y_rad=tilt_rad,
        broken_left=True, broken_right=False,
    )

    # Jagged broken stone fracture chunks & slipped celadon curved roof tiles at snapped left lintel tip
    for idx, (lx, lz, sc, rd) in enumerate([
        (-l_len * 0.49, -0.08, (0.34, 0.52, 0.32), (8, -14, 10)),
        (-l_len * 0.46, 0.18, (0.28, 0.44, 0.22), (-6, 18, -8)),
    ]):
        add_song_rock_slab(bm_frac, l_world(lx, 0.0, lz), sc, rot_deg=rd, seed=401 + idx)
    add_song_curved_tile(bm_roof, l_world(-l_len * 0.34, -0.42, 0.38), 0.58, 0.10, arc_deg=150.0, rot_deg=(16, -24, 12), seed=405)
    add_song_curved_tile(bm_roof, l_world(-l_len * 0.28, -0.46, 0.44), 0.52, 0.095, arc_deg=145.0, rot_deg=(12, -16, -8), seed=406)

    add_song_rock_slab(bm_stone, (pier_x - 0.88, -0.10, z_bot + 0.14), (0.52, 0.40, 0.26), rot_deg=(5, -12, 10), seed=410)
    add_song_rock_slab(bm_stone, (pier_x + 0.86, 0.06, z_bot + 0.12), (0.46, 0.36, 0.22), rot_deg=(-4, 15, -8), seed=411)

    create_obj_from_bmesh(scn, "LintelStone", bm_stone, mats["stone"], smooth_angle_deg=25.0)
    create_obj_from_bmesh(scn, "LintelCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "LintelRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "LintelRecess", bm_recess, mats["recess"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "LintelFrac", bm_frac, mats["fracture"], smooth_angle_deg=18.0)


# ==============================================================================
# SUITE B (1-2 断坊衡梁): 6 Assets
# ==============================================================================
def build_archway_ruined_upper(scn, mats):
    """
    6. Upper Ruined Northern Song Stone Paifang (`archway_ruined_upper_gris.png`, 460x560).
    Exact anchors: ground Y=532, left main pillar X=140 with top carved fulcrum saddle at (140, 80),
    right broken pillar X=317. Benchmark craftsmanship = `gate_1_4_prosperous.png`!
    """
    p2w, _ = make_px_mapper(460, 560, 5.6)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_recess = bmesh.new()
    bm_frac = bmesh.new()

    x_l, z_bot = p2w(140.0, 532.0)
    x_r, _ = p2w(317.0, 532.0)
    _, z_saddle = p2w(140.0, 80.0)
    _, z_beam = p2w(140.0, 246.0)
    _, z_r_top = p2w(317.0, 168.0)

    # 1. Twin Stepped Song Sumeru Pedestals + Carved Drum Buttress Stones (`抱鼓石`)
    for px in (x_l, x_r):
        add_box(bm_stone, (px, 0.0, z_bot + 0.14), (0.86, 0.86, 0.28))
        add_box(bm_carved, (px, 0.0, z_bot + 0.34), (0.72, 0.72, 0.16))
        add_box(bm_stone, (px, 0.0, z_bot + 0.48), (0.58, 0.58, 0.14))
        for s in (-1.0, 1.0):
            add_cyl(bm_carved, (px + s * 0.36, -0.02, z_bot + 0.36), 0.20, 0.18, 0.28, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
            add_box(bm_carved, (px + s * 0.40, -0.02, z_bot + 0.18), (0.18, 0.26, 0.22))

    # 2. Left Main Tall Carved Pillar (`x = 140`, up to fulcrum saddle!)
    p_bot = z_bot + 0.54
    p_l_top = z_saddle - 0.12
    add_box(bm_stone, (x_l, 0.0, 0.5 * (p_bot + p_l_top)), (0.44, 0.46, p_l_top - p_bot))
    add_box(bm_carved, (x_l, -0.24, 0.5 * (p_bot + p_l_top)), (0.22, 0.04, p_l_top - p_bot - 0.30))

    # Carved U-shaped Song Lotus Stone Fulcrum Saddle (`衡梁石支点凹槽`) centered at (140, 80)!
    add_box(bm_carved, (x_l, 0.0, z_saddle - 0.09), (0.68, 0.58, 0.16))
    for s in (-1.0, 1.0):
        add_box(bm_stone, (x_l + s * 0.25, 0.0, z_saddle + 0.08), (0.16, 0.52, 0.24))
        add_cyl(bm_carved, (x_l + s * 0.25, 0.0, z_saddle + 0.22), 0.09, 0.05, 0.08, segs=10)

    # 3. Right Fractured Companion Pillar (`x = 317`)
    add_jagged_oct_column(bm_stone, bm_carved, x_r, 0.0, p_bot, z_r_top, r_bot=0.25, r_top=0.23, seed=602, with_reliefs=False)
    add_box(bm_carved, (x_r, -0.22, 0.5 * (p_bot + z_r_top - 0.28)), (0.20, 0.04, max(0.3, z_r_top - p_bot - 0.56)))

    # 4. Carved Song Architrave (`大额枋` + `雀替` cloud brackets) snapped across the bay!
    # Intact left half projecting from x_l across mid-span
    add_box(bm_stone, (x_l + 0.42, 0.0, z_beam), (1.62, 0.38, 0.28))
    add_box(bm_carved, (x_l + 0.38, 0.0, z_beam + 0.20), (1.70, 0.46, 0.12))
    add_box(bm_recess, (x_l + 0.38, -0.20, z_beam), (1.10, 0.03, 0.14))
    # Hanging `雀替` cloud brackets on both sides of left pillar
    for s in (-1.0, 1.0):
        add_box(bm_carved, (x_l + s * 0.36, 0.0, z_beam - 0.22), (0.30, 0.22, 0.18))
        add_box(bm_carved, (x_l + s * 0.28, 0.0, z_beam - 0.34), (0.18, 0.18, 0.12))
    # Right broken architrave stub sticking from x_r
    add_box(bm_stone, (x_r + 0.08, 0.0, z_beam), (0.86, 0.36, 0.26))
    add_box(bm_carved, (x_r + 0.10, 0.0, z_beam + 0.18), (0.90, 0.42, 0.10))
    add_box(bm_carved, (x_r - 0.32, 0.0, z_beam - 0.20), (0.26, 0.20, 0.16))
    # Jagged broken stone shards at the mid-archway break
    add_song_rock_slab(bm_frac, (x_l + 1.24, -0.02, z_beam + 0.02), (0.22, 0.24, 0.22), rot_deg=(10, -24, 14), seed=610)
    add_song_rock_slab(bm_frac, (x_r - 0.38, 0.04, z_beam - 0.03), (0.20, 0.22, 0.18), rot_deg=(-8, 20, -12), seed=611)

    # 5. Tiered Song `斗拱` Bracket Cluster + Sweeping Concave Celadon Flying-Eave Wing Roof (`飞檐翘角`) over left bay!
    add_box(bm_carved, (x_l + 0.10, 0.0, z_beam + 0.36), (1.42, 0.56, 0.16))
    for bx in (-0.46, -0.14, 0.18, 0.50):
        add_box(bm_stone, (x_l + bx, -0.28, z_beam + 0.36), (0.12, 0.16, 0.15))
    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=(x_l + 0.10, 0.0, z_beam + 0.46),
        span_x=2.06, depth_y=1.18, height_z=0.58,
        eave_lift=0.26, n_ribs=11, broken_left=False, broken_right=True,
    )

    create_obj_from_bmesh(scn, "ArchUpStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "ArchUpCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "ArchUpRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "ArchUpRecess", bm_recess, mats["recess"], smooth_angle_deg=22.0)
    create_obj_from_bmesh(scn, "ArchUpFrac", bm_frac, mats["fracture"], smooth_angle_deg=18.0)


def build_archway_ruined_lower(scn, mats):
    """7. Lower Single-Side Ruined Northern Song Stone Paifang (`archway_ruined_lower_gris.png`, 420x480)."""
    p2w, _ = make_px_mapper(420, 480, 4.8)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_recess = bmesh.new()
    bm_frac = bmesh.new()

    x_l, z_bot = p2w(104.0, 454.0)
    x_r, _ = p2w(294.0, 454.0)
    _, z_stump = p2w(104.0, 284.0)
    _, z_r_top = p2w(294.0, 108.0)
    _, z_beam = p2w(294.0, 192.0)

    # 1. Left Short Broken Pillar Stump with Stepped Base & Drum Stone
    add_box(bm_stone, (x_l, 0.0, z_bot + 0.13), (0.76, 0.78, 0.26))
    add_box(bm_carved, (x_l, 0.0, z_bot + 0.30), (0.62, 0.64, 0.14))
    add_cyl(bm_carved, (x_l - 0.32, 0.0, z_bot + 0.30), 0.17, 0.15, 0.24, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
    add_jagged_oct_column(bm_stone, bm_carved, x_l, 0.0, z_bot + 0.36, z_stump, r_bot=0.22, r_top=0.21, seed=701, with_reliefs=False)

    # 2. Right Tall Heroic Pillar with Sumeru Pedestal, Drum Buttresses & Relief Panel
    add_box(bm_stone, (x_r, 0.0, z_bot + 0.15), (0.88, 0.88, 0.30))
    add_box(bm_carved, (x_r, 0.0, z_bot + 0.36), (0.72, 0.74, 0.16))
    add_box(bm_stone, (x_r, 0.0, z_bot + 0.50), (0.58, 0.60, 0.14))
    for s in (-1.0, 1.0):
        add_cyl(bm_carved, (x_r + s * 0.37, 0.0, z_bot + 0.36), 0.20, 0.18, 0.28, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
    p_bot = z_bot + 0.56
    add_jagged_oct_column(bm_stone, bm_carved, x_r, 0.0, p_bot, z_r_top, r_bot=0.24, r_top=0.22, seed=702, with_reliefs=False)
    add_box(bm_carved, (x_r, -0.22, 0.5 * (p_bot + z_beam - 0.20)), (0.20, 0.04, max(0.3, z_beam - p_bot - 0.45)))

    # 3. Cantilevered Broken Carved Architrave (`额枋`), `雀替`, `斗拱`, & Upturned Celadon Flying Eave (`飞檐翘角`)!
    add_box(bm_stone, (x_r - 0.38, 0.0, z_beam), (1.68, 0.38, 0.28))
    add_box(bm_carved, (x_r - 0.36, 0.0, z_beam + 0.19), (1.76, 0.46, 0.12))
    add_box(bm_recess, (x_r - 0.36, -0.20, z_beam), (1.06, 0.03, 0.14))
    add_box(bm_carved, (x_r - 0.36, 0.0, z_beam - 0.22), (0.34, 0.22, 0.18))
    add_box(bm_carved, (x_r - 0.26, 0.0, z_beam - 0.34), (0.20, 0.18, 0.12))
    # Tiered `斗拱` brackets
    add_box(bm_carved, (x_r - 0.18, 0.0, z_beam + 0.35), (1.44, 0.56, 0.16))
    for bx in (-0.64, -0.32, 0.0, 0.32):
        add_box(bm_stone, (x_r + bx, -0.28, z_beam + 0.35), (0.12, 0.16, 0.15))

    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=(x_r - 0.20, 0.0, z_beam + 0.44),
        span_x=2.04, depth_y=1.18, height_z=0.58,
        eave_lift=0.26, n_ribs=11, broken_left=True, broken_right=False,
    )
    add_song_rock_slab(bm_frac, (x_r - 1.24, -0.02, z_beam - 0.02), (0.24, 0.26, 0.22), rot_deg=(8, -22, 12), seed=710)
    add_song_rock_slab(bm_stone, (x_l + 0.42, -0.06, z_bot + 0.12), (0.38, 0.30, 0.20), rot_deg=(4, 14, -10), seed=711)
    add_song_rock_slab(bm_stone, (x_r - 0.52, -0.08, z_bot + 0.12), (0.42, 0.32, 0.20), rot_deg=(-5, -12, 8), seed=712)

    create_obj_from_bmesh(scn, "ArchLowStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "ArchLowCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "ArchLowRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "ArchLowRecess", bm_recess, mats["recess"], smooth_angle_deg=22.0)
    create_obj_from_bmesh(scn, "ArchLowFrac", bm_frac, mats["fracture"], smooth_angle_deg=18.0)


def build_valley_shrine_niche(scn, mats):
    """8. Exquisite Song Valley Wayside Stone Shrine Niche (`valley_shrine_niche_gris.png`, 340x340)."""
    p2w, _ = make_px_mapper(340, 340, 3.4)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_recess = bmesh.new()

    cx, z_bot = p2w(170.0, 316.0)
    _, z_chamber_bot = p2w(170.0, 252.0)
    _, z_eave = p2w(170.0, 130.0)

    # 1. Stream Shoal Stones & Carved Song Stone Lotus Pedestal (`石莲基座`)
    add_song_rock_slab(bm_stone, (cx - 0.72, -0.08, z_bot + 0.12), (0.72, 0.56, 0.24), rot_deg=(4, -8, 12), seed=801)
    add_song_rock_slab(bm_stone, (cx + 0.72, -0.06, z_bot + 0.11), (0.74, 0.54, 0.24), rot_deg=(-3, 10, -9), seed=802)
    add_lotus_pedestal(bm_stone, bm_carved, cx, 0.0, z_bot + 0.04, r_base=0.92, h_tot=z_chamber_bot - z_bot - 0.02, segs=8)

    # 2. Hollowed Arched Song Stone Shrine Chamber (`拱形佛/灵龛洞`)
    # Outer side walls + back wall leaving a TRUE 3D recessed arched sanctuary opening!
    ch_h = z_eave - z_chamber_bot
    arch_r = 0.44
    arch_spring = z_chamber_bot + 0.56
    # Back luminous slate niche wall
    add_box(bm_recess, (cx, 0.34, z_chamber_bot + ch_h * 0.5), (1.16, 0.24, ch_h))
    # Left & right thick stone side walls + front corner pilasters
    for s in (-1.0, 1.0):
        add_box(bm_stone, (cx + s * 0.60, 0.0, z_chamber_bot + ch_h * 0.5), (0.34, 0.94, ch_h))
        add_box(bm_carved, (cx + s * 0.74, -0.44, z_chamber_bot + ch_h * 0.5), (0.14, 0.14, ch_h))
    # Upper spandrel wall above the arch curve (`x in [-0.46, +0.46]`)
    n_arc = 16
    spandrel_poly = []
    for k in range(n_arc + 1):
        a = math.pi * (k / n_arc)
        spandrel_poly.append((cx - math.cos(a) * arch_r, arch_spring + math.sin(a) * arch_r))
    spandrel_poly.extend([(cx + arch_r, z_eave), (cx - arch_r, z_eave)])
    add_prism(bm_stone, spandrel_poly, -0.47, 0.24)

    # Sculpted radial Song stone arch voussoirs (`拱券石`) framing the shrine opening!
    n_vous = 11
    for i in range(n_vous):
        a0 = math.pi * (i / n_vous)
        a1 = math.pi * ((i + 1) / n_vous)
        am = 0.5 * (a0 + a1)
        rm = arch_r + 0.08
        vx = cx + math.cos(am) * rm
        vz = arch_spring + math.sin(am) * rm
        arc_w = (arch_r + 0.09) * (a1 - a0) * 0.90
        add_box(bm_carved, (vx, -0.48, vz), (0.14, 0.12, arc_w), rot_euler=(0.0, -am, 0.0))

    # 3. Stepped Bracket Cornice + Concave Upturned Song Celadon-Tile Roof (`微翘青灰瓦顶檐角`) + Lotus Finial!
    add_box(bm_carved, (cx, 0.0, z_eave + 0.06), (1.76, 1.12, 0.14))
    for bx in (-0.64, -0.32, 0.0, 0.32, 0.64):
        add_box(bm_stone, (cx + bx, -0.54, z_eave + 0.06), (0.10, 0.14, 0.13))
    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=(cx, 0.0, z_eave + 0.14),
        span_x=2.36, depth_y=1.42, height_z=0.64,
        eave_lift=0.25, n_ribs=13,
    )
    # Delicate lotus-bud roof finial (`宝顶`)
    z_apex = z_eave + 0.14 + 0.64 + 0.08
    add_cyl(bm_carved, (cx, 0.0, z_apex + 0.08), 0.12, 0.07, 0.14, segs=12)
    add_cyl(bm_carved, (cx, 0.0, z_apex + 0.21), 0.065, 0.015, 0.15, segs=12)

    create_obj_from_bmesh(scn, "ShrineStone", bm_stone, mats["stone"], smooth_angle_deg=25.0)
    create_obj_from_bmesh(scn, "ShrineCarved", bm_carved, mats["carved"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "ShrineRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "ShrineRecess", bm_recess, mats["recess"], smooth_angle_deg=24.0)


def build_valley_niche_tiles(scn, mats):
    """
    9. Authentic 3D Curved Broken Song Celadon & White Ceramic Roof Tiles (`valley_niche_tiles_gris.png`, 240x220).
    ZERO flat wooden bars — real curved semi-cylindrical `筒瓦` & concave `板瓦` + scalloped `瓦当`
    leaning naturally across the shrine mouth with an airy central peephole revealing the bird!
    """
    bm_celadon = bmesh.new()
    bm_pale = bmesh.new()
    bm_carved = bmesh.new()

    # 6 curved 3D Song roof tiles leaning around the shrine opening (leaving airy central window!)
    # 1. Left leaning curved glazed celadon barrel tile (`筒瓦`)
    add_song_curved_tile(
        bm_celadon, center=(-0.48, -0.05, 0.02), length=1.32, radius=0.175,
        arc_deg=165.0, thick=0.032, rot_deg=(16.0, -68.0, 14.0), broken_end=True, seed=901
    )
    # Round carved lotus `瓦当` end-disc on lower-left tip of tile 1
    add_cyl(bm_carved, (-0.70, -0.08, -0.52), 0.165, 0.165, 0.048, segs=16, rot_euler=(math.radians(65), math.radians(-22), 0))
    add_torus(bm_celadon, (-0.70, -0.10, -0.52), 0.10, 0.020, maj_segs=14, min_segs=6, rot_euler=(math.radians(65), math.radians(-22), 0))

    # 2. Right leaning curved pale-celadon pan tile (`板瓦`)
    add_song_curved_tile(
        bm_pale, center=(0.48, -0.02, 0.00), length=1.28, radius=0.24,
        arc_deg=132.0, thick=0.030, rot_deg=(160.0, -112.0, -12.0), broken_end=True, seed=902
    )
    add_cyl(bm_carved, (0.68, -0.08, -0.50), 0.145, 0.145, 0.045, segs=16, rot_euler=(math.radians(68), math.radians(20), 0))

    # 3. Lower-diagonal broad curved weathered white-celadon tile (`素白板瓦`)
    add_song_curved_tile(
        bm_pale, center=(-0.02, -0.15, -0.34), length=1.22, radius=0.23,
        arc_deg=130.0, thick=0.030, rot_deg=(28.0, -22.0, 10.0), broken_end=True, seed=903
    )

    # 4. Upper-diagonal broken celadon barrel tile shard (`青灰筒瓦残片`)
    add_song_curved_tile(
        bm_celadon, center=(0.04, -0.12, 0.40), length=0.92, radius=0.165,
        arc_deg=160.0, thick=0.028, rot_deg=(24.0, 14.0, -10.0), broken_end=True, seed=904
    )

    # 5. Small fallen curved glazed drip-tile shard (`滴水瓦残片`) tucked bottom-right
    add_song_curved_tile(
        bm_celadon, center=(0.38, -0.20, -0.50), length=0.64, radius=0.18,
        arc_deg=148.0, thick=0.028, rot_deg=(32.0, 34.0, 18.0), broken_end=True, seed=905
    )

    # 6. Small upper-left pale curved ceramic shard
    add_song_curved_tile(
        bm_pale, center=(-0.42, -0.16, 0.42), length=0.58, radius=0.17,
        arc_deg=142.0, thick=0.026, rot_deg=(22.0, -32.0, -16.0), broken_end=True, seed=906
    )

    create_obj_from_bmesh(scn, "NicheTilesCeladon", bm_celadon, mats["roof"], smooth_angle_deg=42.0)
    create_obj_from_bmesh(scn, "NicheTilesPale", bm_pale, mats["roof_pale"], smooth_angle_deg=42.0)
    create_obj_from_bmesh(scn, "NicheTilesWadang", bm_carved, mats["carved"], smooth_angle_deg=32.0)


def build_balance_beam(scn, mats):
    """
    10. Antique Carved Song Timber Cantilever Balance Beam (`balance_beam_gris.png`, 640x240).
    EXACT ANCHORS:
      - Fulcrum bronze cloud-collar center = pixel `(450, 96)`!
      - Left outer bird perch & chain tip  = pixel `(58, 94)`!
      - Dangling delicate bronze chain & exquisite Song wind-bell (`58, 106 -> 218`)!
    """
    p2w, _ = make_px_mapper(640, 240, 6.4)
    bm_wood = bmesh.new()
    bm_wcarv = bmesh.new()
    bm_bronze = bmesh.new()
    bm_gold = bmesh.new()
    bm_stone = bmesh.new()

    x_left, z_beam = p2w(50.0, 96.0)
    x_perch, _ = p2w(58.0, 96.0)
    x_piv, z_piv = p2w(450.0, 96.0)
    x_right, _ = p2w(584.0, 96.0)

    # 1. Gracefully Sculpted Antique Song Timber Eave-Beam (`雕花老木挑檐残梁`)
    # Gently arched antique palace eave beam with graceful upward Song scroll-taper!
    n_x = 30
    rings = []
    for ix in range(n_x + 1):
        t = ix / n_x
        wx = x_left + (x_right - x_left) * t
        # Graceful subtle architectural camber + gentle upturned antique eave nose at outer left tip!
        camber = 0.055 * math.sin(t * math.pi) + 0.045 * ((1.0 - t) ** 3.2)
        dist_piv = abs(wx - x_piv) / max(1.0, (x_piv - x_left))
        half_z = 0.165 - 0.068 * (dist_piv ** 0.82)
        half_y = 0.148 - 0.046 * (dist_piv ** 0.82)
        cz = z_beam + camber
        c = 0.72
        prof = [
            (-half_y, -half_z * c), (-half_y * c, -half_z), (half_y * c, -half_z), (half_y, -half_z * c),
            (half_y, half_z * c), (half_y * c, half_z), (-half_y * c, half_z), (-half_y, half_z * c),
        ]
        rings.append([bm_wood.verts.new((wx, py, cz + pz)) for (py, pz) in prof])
    for ix in range(n_x):
        r0, r1 = rings[ix], rings[ix + 1]
        for k in range(8):
            k2 = (k + 1) % 8
            bm_wood.faces.new([r0[k], r1[k], r1[k2], r0[k2]])
    bm_wood.faces.new(list(reversed(rings[0])))
    bm_wood.faces.new(rings[-1])

    # Carved Song underside bracket-scroll apron (`挑檐云纹雀替`) near fulcrum + scrolling-vine side reliefs (`宋式卷草浅雕`)!
    add_box(bm_wcarv, (x_piv - 0.46, 0.0, z_beam - 0.18), (0.64, 0.18, 0.12), rot_euler=(0, math.radians(-10), 0))
    add_torus(bm_wcarv, (x_piv - 0.74, -0.05, z_beam - 0.16), 0.055, 0.020, maj_segs=14, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    for rx in [1.15, 0.55, -0.08, -0.72, -1.36, -1.96]:
        wx = x_piv - (x_piv - x_perch) * ((rx + 2.3) / 3.9)
        if x_perch + 0.32 < wx < x_piv - 0.42:
            t = (wx - x_left) / (x_right - x_left)
            cz = z_beam + 0.055 * math.sin(t * math.pi) + 0.045 * ((1.0 - t) ** 3.2)
            add_box(bm_wcarv, (wx, -0.125, cz), (0.36, 0.045, 0.095))
            for s in (-1.0, 1.0):
                add_torus(bm_wcarv, (wx + s * 0.13, -0.145, cz), 0.040, 0.014, maj_segs=12, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))

    # Carved Song upturned cloud-scroll wooden eave finial (`挑檐卷云雕头`) at left tip!
    add_cyl(bm_wcarv, (x_left - 0.04, 0.0, z_beam + 0.08), 0.125, 0.10, 0.21, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
    add_torus(bm_wcarv, (x_left - 0.04, -0.105, z_beam + 0.08), 0.068, 0.018, maj_segs=14, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    add_box(bm_wcarv, (x_left + 0.12, 0.0, z_beam - 0.05), (0.26, 0.16, 0.09), rot_euler=(0, math.radians(-16), 0))

    # 2. Ornate Antique Cloud-Scroll Bronze Fulcrum Collar (`支点云纹旧铜箍`) at EXACT `(450, 96)`!
    add_box(bm_bronze, (x_piv, 0.0, z_piv), (0.38, 0.36, 0.42))
    for sx in (-0.20, 0.20):
        add_box(bm_bronze, (x_piv + sx, 0.0, z_piv), (0.055, 0.40, 0.46))
        add_torus(bm_bronze, (x_piv + sx * 1.15, -0.16, z_piv + 0.14), 0.046, 0.014, maj_segs=12, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
        add_torus(bm_bronze, (x_piv + sx * 1.15, -0.16, z_piv - 0.14), 0.046, 0.014, maj_segs=12, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    # Raised cloud-scroll bronze border & pale-gold axle boss centered dead-on (450, 96)
    add_torus(bm_bronze, (x_piv, -0.185, z_piv), 0.130, 0.025, maj_segs=20, min_segs=8, rot_euler=(math.pi * 0.5, 0, 0))
    add_cyl(bm_gold, (x_piv, -0.195, z_piv), 0.082, 0.070, 0.055, segs=16, rot_euler=(math.pi * 0.5, 0, 0))

    # 3. Weathered Carved Song White-Stone Counterweight Ornament (`右尾古雕配重石`) tied gently to right tail!
    cw_x = 0.5 * (x_piv + x_right) + 0.24
    add_song_rock_slab(bm_stone, (cw_x, 0.0, z_beam - 0.34), (0.64, 0.44, 0.44), rot_deg=(4, -6, 5), taper_top=0.86, seed=1001)
    add_cyl(bm_stone, (cw_x, -0.22, z_beam - 0.34), 0.10, 0.10, 0.04, segs=12, rot_euler=(math.pi * 0.5, 0, 0))
    # Antique bronze/hemp binding collars wrapping the counterweight neatly to the right timber tail
    for bx in (cw_x - 0.18, cw_x + 0.18):
        add_box(bm_bronze, (bx, 0.0, z_beam - 0.06), (0.055, 0.34, 0.46))

    # 4. Left Outer Perch Bronze Collar + Delicate Fine 3D Bronze Chain & Exquisite Song Wind-Bell (`细铜链与玲珑古风铃`)!
    add_box(bm_bronze, (x_perch, 0.0, z_beam), (0.14, 0.24, 0.22))
    add_torus(bm_bronze, (x_perch, 0.0, z_beam - 0.14), 0.052, 0.014, maj_segs=14, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))

    # Fine alternating 3D bronze chain links descending gracefully from z_beam - 0.19 down to bell crown!
    z_bell_top = z_beam - 0.72
    n_links = 6
    for k in range(n_links):
        lz = (z_beam - 0.21) - k * 0.088
        rot_z = 0.0 if (k % 2 == 0) else math.pi * 0.5
        add_torus(
            bm_bronze, (x_perch + math.sin(k * 0.7) * 0.012, 0.0, lz),
            0.036, 0.011, maj_segs=12, min_segs=6, rot_euler=(math.pi * 0.5, 0.0, rot_z)
        )
    # Shorter delicate secondary broken chain wisp swaying beside main chain
    for k in range(3):
        lz = (z_beam - 0.20) - k * 0.082
        add_torus(
            bm_bronze, (x_perch + 0.10 + k * 0.016, 0.02, lz),
            0.028, 0.009, maj_segs=10, min_segs=5, rot_euler=(math.pi * 0.5, 0.0, (k % 2) * 1.4)
        )

    # Exquisite Hexagonal Flared Song Antique Wind-Bell (`玲珑宋代古风铃`)
    # Bell suspension loop -> domed crown -> flared hexagonal lotus-skirt body -> clapper & swaying wind-catcher leaf!
    add_torus(bm_gold, (x_perch, 0.0, z_bell_top + 0.03), 0.035, 0.011, maj_segs=12, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    add_cyl(bm_gold, (x_perch, 0.0, z_bell_top - 0.04), 0.09, 0.045, 0.09, segs=6)
    add_cyl(bm_gold, (x_perch, 0.0, z_bell_top - 0.16), 0.145, 0.092, 0.16, segs=6)
    add_torus(bm_bronze, (x_perch, 0.0, z_bell_top - 0.10), 0.108, 0.014, maj_segs=12, min_segs=6)
    add_torus(bm_bronze, (x_perch, 0.0, z_bell_top - 0.23), 0.148, 0.018, maj_segs=12, min_segs=6)
    # Clapper + delicate swaying antique bronze wind-catcher leaf (`风铎叶`)
    add_cyl(bm_gold, (x_perch, 0.0, z_bell_top - 0.28), 0.030, 0.022, 0.09, segs=8)
    add_box(bm_gold, (x_perch - 0.015, 0.0, z_bell_top - 0.42), (0.075, 0.016, 0.16), rot_euler=(0.0, math.radians(-10), 0.0))

    create_obj_from_bmesh(scn, "BeamWood", bm_wood, mats["wood"], smooth_angle_deg=34.0)
    create_obj_from_bmesh(scn, "BeamWoodCarved", bm_wcarv, mats["wood_carved"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "BeamBronze", bm_bronze, mats["bronze"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "BeamGold", bm_gold, mats["gold"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "BeamStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)


def build_valley_lever_arm(scn, mats):
    """
    11. Short Antique Carved Song Timber Lever Arm (`valley_lever_arm_gris.png`, 340x220).
    EXACT ANCHORS:
      - Fulcrum bronze cloud-collar center = pixel `(232, 107)`!
      - Left outer bird perch & mini wind-bell = pixel `(54, 105)`!
    """
    p2w, _ = make_px_mapper(340, 220, 3.4)
    bm_wood = bmesh.new()
    bm_wcarv = bmesh.new()
    bm_bronze = bmesh.new()
    bm_gold = bmesh.new()
    bm_stone = bmesh.new()

    x_left, z_beam = p2w(42.0, 107.0)
    x_perch, _ = p2w(54.0, 105.0)
    x_piv, z_piv = p2w(232.0, 107.0)
    x_right, _ = p2w(306.0, 107.0)

    # 1. Carved Antique Song Timber Lever Bar (tapered chamfered wood section)
    n_x = 20
    rings = []
    for ix in range(n_x + 1):
        t = ix / n_x
        wx = x_left + (x_right - x_left) * t
        camber = 0.030 * math.sin(t * math.pi)
        dist_piv = abs(wx - x_piv) / max(0.5, (x_piv - x_left))
        half_z = 0.138 - 0.048 * (dist_piv ** 0.85)
        half_y = 0.125 - 0.036 * (dist_piv ** 0.85)
        cz = z_beam + camber
        c = 0.72
        prof = [
            (-half_y, -half_z * c), (-half_y * c, -half_z), (half_y * c, -half_z), (half_y, -half_z * c),
            (half_y, half_z * c), (half_y * c, half_z), (-half_y * c, half_z), (-half_y, half_z * c),
        ]
        rings.append([bm_wood.verts.new((wx, py, cz + pz)) for (py, pz) in prof])
    for ix in range(n_x):
        r0, r1 = rings[ix], rings[ix + 1]
        for k in range(8):
            k2 = (k + 1) % 8
            bm_wood.faces.new([r0[k], r1[k], r1[k2], r0[k2]])
    bm_wood.faces.new(list(reversed(rings[0])))
    bm_wood.faces.new(rings[-1])

    # Carved Song cloud-scroll wood reliefs along the lever arm
    for frac in (0.28, 0.56):
        wx = x_perch + (x_piv - x_perch) * frac
        add_box(bm_wcarv, (wx, -0.105, z_beam + 0.02), (0.30, 0.04, 0.08))
        for s in (-1.0, 1.0):
            add_torus(bm_wcarv, (wx + s * 0.10, -0.12, z_beam + 0.02), 0.032, 0.011, maj_segs=12, min_segs=5, rot_euler=(math.pi * 0.5, 0, 0))

    # Carved left wooden scroll tip
    add_cyl(bm_wcarv, (x_left - 0.02, 0.0, z_beam + 0.02), 0.095, 0.08, 0.18, segs=12, rot_euler=(math.pi * 0.5, 0, 0))

    # 2. Ornate Antique Bronze Cloud-Scroll Fulcrum Collar at EXACT `(232, 107)`
    add_box(bm_bronze, (x_piv, 0.0, z_piv), (0.28, 0.30, 0.34))
    add_torus(bm_bronze, (x_piv, -0.155, z_piv), 0.10, 0.020, maj_segs=18, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    add_cyl(bm_gold, (x_piv, -0.165, z_piv), 0.068, 0.056, 0.048, segs=14, rot_euler=(math.pi * 0.5, 0, 0))

    # 3. Carved White-Stone Counterweight Block lashed to right tail
    cw_x = 0.5 * (x_piv + x_right) + 0.16
    add_song_rock_slab(bm_stone, (cw_x, 0.0, z_beam - 0.14), (0.40, 0.34, 0.38), rot_deg=(3, -5, 4), taper_top=0.86, seed=1101)
    add_box(bm_bronze, (cw_x - 0.12, 0.0, z_beam - 0.04), (0.045, 0.32, 0.36))

    # 4. Left Perch Bronze Collar + Mini Chain & Exquisite Tiny Song Wind-Bell at `(54, 105)`
    add_box(bm_bronze, (x_perch, 0.0, z_beam), (0.12, 0.22, 0.20))
    add_torus(bm_bronze, (x_perch, 0.0, z_beam - 0.12), 0.044, 0.012, maj_segs=14, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))
    for k in range(3):
        add_torus(
            bm_bronze, (x_perch, 0.0, z_beam - 0.19 - k * 0.072),
            0.030, 0.009, maj_segs=12, min_segs=5, rot_euler=(math.pi * 0.5, 0.0, (k % 2) * math.pi * 0.5)
        )
    zb = z_beam - 0.42
    add_cyl(bm_gold, (x_perch, 0.0, zb), 0.105, 0.055, 0.15, segs=6)
    add_torus(bm_bronze, (x_perch, 0.0, zb - 0.07), 0.108, 0.015, maj_segs=12, min_segs=6)
    add_cyl(bm_gold, (x_perch, 0.0, zb - 0.12), 0.022, 0.015, 0.07, segs=8)

    create_obj_from_bmesh(scn, "LeverWood", bm_wood, mats["wood"], smooth_angle_deg=34.0)
    create_obj_from_bmesh(scn, "LeverWoodCarved", bm_wcarv, mats["wood_carved"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "LeverBronze", bm_bronze, mats["bronze"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "LeverGold", bm_gold, mats["gold"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "LeverStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)


# ==============================================================================
# SUITE C (1-3 云门孤亭): 2 Assets
# ==============================================================================
def build_cloud_arch_cliff_smooth(scn, cliff_mat):
    """
    12. High-Subdivision Smooth Northern Song Pierced Cloud-Gate Arch Cliff (`cloud_arch_cliff_gris.png`, 1440x760).
    Uses the EXACT same spine profiles (`top_profile`, `bot_arch_profile`) and camera as
    `render_gris_v2_hero_assets.py` so the hollow cavern and central walkable flat stone ridge align 100%
    with `cloud_arch_mask_gris.png`, while COMPLETELY eliminating low-poly origami triangles via
    dense smooth quads + Catmull-Clark Subdivision + Smooth Shading + Song `披麻皴/软斧劈皴` wash!
    """
    bm = bmesh.new()

    def top_profile(x: float) -> float:
        if x < -2.65:
            t = max(0.0, min(1.0, (x + 6.9) / 4.25))
            return -2.75 + 3.45 * (t ** 0.80) + 0.11 * math.sin(t * 7.5) + 0.05 * math.cos(t * 12.0)
        elif x <= 2.15:
            t = (x + 2.65) / 4.80
            return 0.70 + 0.56 * t + 0.06 * math.sin(t * math.pi) + 0.025 * math.sin(x * 2.2)
        else:
            t = max(0.0, min(1.0, (x - 2.15) / 4.75))
            return 1.26 - 4.10 * (t ** 1.08) + 0.12 * math.sin(t * 8.5 + 0.6)

    def bot_arch_profile(x: float) -> float:
        ax = x - 0.06
        arch_w = 2.48
        if abs(ax) < arch_w:
            u = ax / arch_w
            base = -4.65 + 4.68 * math.sqrt(max(0.0, 1.0 - (abs(u) ** 2.05)))
            crag = 0.08 * math.sin(ax * 3.2 + 0.7) + 0.04 * math.cos(ax * 5.6 - 0.3)
            return base + crag
        return -4.75

    def soft_strata_field(x: float, y: float, z: float) -> float:
        """Smooth organic Northern Song geological undulations (NO jagged triangle spikes!)."""
        s1 = math.sin(x * 0.82 - z * 0.98 + y * 0.52)
        s2 = math.cos(x * 1.48 + z * 1.15 - y * 0.88 + 0.8)
        s3 = math.sin(x * 2.25 - z * 1.80 + y * 1.25 + 1.9)
        return 0.48 * s1 + 0.30 * s2 + 0.14 * s3

    nx = 128
    ny = 32
    xs = [-6.85 + 13.70 * (i / nx) for i in range(nx + 1)]

    rings = []
    for x in xs:
        zt = top_profile(x)
        zb = bot_arch_profile(x)
        if zt - zb < 0.96:
            zb = zt - 0.96
        zc = 0.5 * (zt + zb)
        rz = 0.5 * (zt - zb)
        ry = 1.35 + 0.65 * min(1.0, (abs(x) / 4.2) ** 1.4)

        ring = []
        for iy in range(ny):
            ang = math.tau * (iy / ny)
            cs = math.cos(ang)
            sn = math.sin(ang)
            # Smooth rounded organic limestone profile
            y0 = math.copysign(abs(cs) ** 0.86, cs) * ry
            z0 = math.copysign(abs(sn) ** 0.88, sn) * rz
            z_raw = zc + z0

            # Keep central walkable top ridge & cavern arch vault super clean & faithful to mask!
            is_top_walk = (sn > 0.52) and (-2.8 <= x <= 2.2)
            calm_z = 0.10 if is_top_walk else (0.28 if (sn < -0.45 and abs(x) < 2.45) else 0.72)
            calm_y = 0.40 if is_top_walk else 0.82

            n_val = soft_strata_field(x, y0, z_raw)
            n_val2 = soft_strata_field(x * 1.45 + 2.8, y0 * 1.25 - 1.4, z_raw * 1.35 + 1.9)

            front_sculpt = max(0.0, cs) * (0.42 * n_val + 0.18 * n_val2) * calm_y
            x_shift = 0.11 * n_val2 * calm_z
            z_shift = (0.22 * n_val + 0.09 * n_val2) * calm_z

            z_fin = z_raw + z_shift
            if abs(x) > 2.55 and sn < -0.30:
                z_fin = min(z_fin, -4.65)

            ring.append(bm.verts.new((x + x_shift, -(y0 + front_sculpt), z_fin)))
        rings.append(ring)

    for ix in range(nx):
        r0, r1 = rings[ix], rings[ix + 1]
        for iy in range(ny):
            iy2 = (iy + 1) % ny
            bm.faces.new([r0[iy], r1[iy], r1[iy2], r0[iy2]])

    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("CloudArchCliffSmooth")
    bm.to_mesh(mesh)
    bm.free()

    # 100% Smooth Shading across every polygon!
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    obj = bpy.data.objects.new("CloudArchCliffSmooth", mesh)
    scn.collection.objects.link(obj)
    obj.data.materials.append(cliff_mat)

    # Catmull-Clark Subdivision for velvety painterly Northern Song mountain silhouette & soft curved rock planes!
    sub = obj.modifiers.new("SmoothSubdiv", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    return obj


def build_ruined_pillar_short(scn, mats):
    """13. Weathered Short Song Stone Ruin Column (`ruined_pillar_short_gris.png`, 260x400)."""
    p2w, _ = make_px_mapper(260, 400, 4.0)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()

    cx, z_bot = p2w(130.0, 378.0)
    _, z_top = p2w(130.0, 68.0)

    # 1. Exquisite Song Lotus-Petal Stone Pedestal (`莲瓣石础`)
    ped_h = 0.72
    add_lotus_pedestal(bm_stone, bm_carved, cx, 0.0, z_bot, r_base=0.66, h_tot=ped_h, segs=8)

    # 2. Fluted Octagonal Weathered Short Column with Carved Necking Band & Natural Fracture Top!
    add_jagged_oct_column(
        bm_stone, bm_carved, cx, 0.0, z_bot + ped_h - 0.04, z_top,
        r_bot=0.35, r_top=0.32, seed=1301, with_reliefs=True
    )
    # Prominent Song carved necking collar (`云纹石箍`) upper third
    z_col = z_top - 0.72
    add_cyl(bm_carved, (cx, 0.0, z_col), 0.42, 0.42, 0.16, segs=8)
    add_cyl(bm_stone, (cx, 0.0, z_col + 0.10), 0.39, 0.35, 0.06, segs=8)
    add_cyl(bm_stone, (cx, 0.0, z_col - 0.10), 0.35, 0.39, 0.06, segs=8)

    # Base rubble stones
    add_song_rock_slab(bm_stone, (cx - 0.62, -0.08, z_bot + 0.10), (0.40, 0.32, 0.20), rot_deg=(4, -10, 12), seed=1310)
    add_song_rock_slab(bm_stone, (cx + 0.60, 0.06, z_bot + 0.09), (0.38, 0.30, 0.18), rot_deg=(-4, 14, -8), seed=1311)

    create_obj_from_bmesh(scn, "ShortPillarStone", bm_stone, mats["stone"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "ShortPillarCarved", bm_carved, mats["carved"], smooth_angle_deg=28.0)


# ==============================================================================
# SUITE D (1-4 残塔古渡 + 隐墨朱砂篆印): 4 Assets
# ==============================================================================
def build_pagoda_1f_rubble_blocker(scn, mats):
    """
    14. Collapsed Song Pagoda Masonry, Broken Balustrade & Celadon Roof-Tile Rubble Mound
    (`pagoda_1f_rubble_blocker_gris.png`, 360x420) — ZERO cardboard sticky notes!
    """
    p2w, _ = make_px_mapper(360, 420, 4.2)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_pale = bmesh.new()
    bm_frac = bmesh.new()

    cx, z_bot = p2w(180.0, 396.0)

    # 1. Interlocked Core Mound of Weathered Pagoda Ashlar Masonry Blocks (`风化砌石块`)
    masonry_blocks = [
        (-0.56, 0.15, 0.38, (0.95, 0.72, 0.68), (5, -8, 12), 1401),
        (0.44, 0.18, 0.42, (1.02, 0.76, 0.74), (-4, 10, -10), 1402),
        (-0.04, 0.25, 0.96, (1.14, 0.78, 0.76), (6, -12, 8), 1403),
        (-0.78, -0.05, 0.88, (0.76, 0.62, 0.56), (-6, 18, 14), 1404),
        (0.76, -0.04, 0.92, (0.82, 0.64, 0.62), (8, -16, -12), 1405),
        (-0.18, 0.10, 1.62, (0.92, 0.68, 0.64), (5, 14, -8), 1406),
        (0.46, 0.12, 1.54, (0.86, 0.64, 0.58), (-7, -18, 10), 1407),
        (-0.48, -0.14, 1.46, (0.68, 0.54, 0.50), (10, -24, 16), 1408),
        (0.12, 0.02, 2.22, (0.82, 0.58, 0.54), (-5, 16, -6), 1409),
    ]
    for dx, dy, dz, sz, rot_d, sd in masonry_blocks:
        add_song_rock_slab(bm_stone, (cx + dx, dy, z_bot + dz), sz, rot_deg=rot_d, taper_top=0.88, seed=sd)

    # 2. Toppled Fluted Octagonal Pagoda Pillar Drum (`倾倒八角石柱鼓`) resting obliquely in center-left!
    add_cyl(
        bm_carved, (cx - 0.30, -0.32, z_bot + 1.06), 0.30, 0.29, 1.04,
        segs=8, rot_euler=(math.radians(18.0), math.radians(52.0), math.radians(-14.0))
    )
    add_cyl(
        bm_stone, (cx - 0.30, -0.32, z_bot + 1.06), 0.34, 0.34, 0.10,
        segs=8, rot_euler=(math.radians(18.0), math.radians(52.0), math.radians(-14.0))
    )

    # 3. Tilted Broken Carved Song Stone Balustrade Slab with Lotus Post (`倾倒断石栏板`) protruding at crest!
    bal_ctr = Vector((cx - 0.26, -0.22, z_bot + 2.38))
    bal_rot = Euler((math.radians(8.0), math.radians(-26.0), math.radians(10.0)), "XYZ").to_matrix()
    add_box(bm_carved, bal_ctr, (1.16, 0.14, 0.42), rot_euler=(math.radians(8.0), math.radians(-26.0), math.radians(10.0)))
    add_box(bm_stone, bal_ctr + bal_rot @ Vector((0, -0.05, 0.22)), (1.22, 0.18, 0.08), rot_euler=(math.radians(8.0), math.radians(-26.0), math.radians(10.0)))
    add_box(bm_stone, bal_ctr + bal_rot @ Vector((0, -0.05, -0.20)), (1.18, 0.16, 0.08), rot_euler=(math.radians(8.0), math.radians(-26.0), math.radians(10.0)))
    # Carved lotus-bud finial post sticking proudly off the broken balustrade end!
    post_p = bal_ctr + bal_rot @ Vector((-0.56, 0.0, 0.06))
    add_box(bm_carved, post_p, (0.14, 0.16, 0.56), rot_euler=(math.radians(8.0), math.radians(-26.0), math.radians(10.0)))
    bud_p = bal_ctr + bal_rot @ Vector((-0.56, 0.0, 0.40))
    add_cyl(bm_carved, bud_p, 0.08, 0.02, 0.14, segs=10, rot_euler=(math.radians(8.0), math.radians(-26.0), math.radians(10.0)))

    # 4. Collapsed Pagoda Celadon Upturned Eave Fragment (`塌落飞檐残角`) wedged on upper-right!
    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=(cx + 0.44, -0.18, z_bot + 1.98),
        span_x=1.42, depth_y=0.82, height_z=0.38,
        eave_lift=0.22, n_ribs=7, rot_y_rad=math.radians(24.0),
        broken_left=True, broken_right=False,
    )

    # 5. Scattered 3D Curved Glazed Celadon `筒瓦 / 滴水瓦` Roof Tiles & Broken Stone Chunks tumbling across front!
    tile_specs = [
        (-0.82, -0.44, 0.44, 0.56, 0.11, (22, -28, 16), True, 1421),
        (-0.22, -0.52, 0.48, 0.62, 0.12, (16, 18, -14), False, 1422),
        (0.46, -0.48, 0.54, 0.58, 0.11, (28, -16, 22), True, 1423),
        (0.92, -0.36, 0.36, 0.52, 0.10, (14, 32, -18), False, 1424),
        (0.18, -0.46, 1.18, 0.60, 0.12, (20, -24, 12), True, 1425),
        (-0.62, -0.40, 1.56, 0.54, 0.11, (26, 22, -16), False, 1426),
        (0.68, -0.38, 1.38, 0.56, 0.11, (18, -30, 14), True, 1427),
        (-0.08, -0.38, 1.92, 0.52, 0.10, (24, 14, -20), True, 1428),
        (0.32, -0.34, 2.52, 0.48, 0.10, (16, -22, 18), False, 1429),
    ]
    for dx, dy, dz, ln, rad, rd, is_cel, sd in tile_specs:
        add_song_curved_tile(
            bm_roof if is_cel else bm_pale,
            center=(cx + dx, dy, z_bot + dz),
            length=ln, radius=rad, arc_deg=145.0, thick=0.024,
            rot_deg=rd, broken_end=True, seed=sd
        )

    # Foreground tumbled fractured ashlar rubble stones grounding the pile
    for dx, dz, sc, rd, sd in [
        (-1.02, 0.20, (0.48, 0.38, 0.32), (8, -14, 10), 1441),
        (-0.46, 0.18, (0.56, 0.44, 0.34), (-6, 12, -12), 1442),
        (0.16, 0.18, (0.58, 0.46, 0.34), (5, -10, 14), 1443),
        (0.76, 0.22, (0.52, 0.40, 0.32), (-8, 16, -8), 1444),
        (1.12, 0.16, (0.42, 0.34, 0.26), (10, -18, 12), 1445),
    ]:
        add_song_rock_slab(bm_frac, (cx + dx, -0.38, z_bot + dz), sc, rot_deg=rd, seed=sd)

    create_obj_from_bmesh(scn, "RubbleStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "RubbleCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "RubbleRoof", bm_roof, mats["roof"], smooth_angle_deg=36.0)
    create_obj_from_bmesh(scn, "RubblePaleTile", bm_pale, mats["roof_pale"], smooth_angle_deg=36.0)
    create_obj_from_bmesh(scn, "RubbleFrac", bm_frac, mats["fracture"], smooth_angle_deg=20.0)


def build_pagoda_2f_west_stairs_ruin(scn, mats):
    """
    15. Dusk-Ruin Switchback Stone Stair-Gallery (`pagoda_2f_west_stairs_ruin_gris.png`, 560x440).
    EXACT ANCHORS:
      - Walkable ascending stone steps start at top-left `(64, 90)` and descend to bottom-right `(488, 378)`!
    CRAFT: 100% replicates `arch_bridge_white_intact.png`'s fine Song balustrade, lotus posts, radial
    stone arch voussoirs & alabaster masonry, tilted at `5.2°` to interlock with `pagoda_white_tilted.png`!
    """
    p2w, _ = make_px_mapper(560, 440, 5.6)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_recess = bmesh.new()
    bm_roof = bmesh.new()
    bm_frac = bmesh.new()

    x_top, z_top = p2w(64.0, 90.0)
    x_bot, z_bot = p2w(488.0, 378.0)
    _, z_ground = p2w(280.0, 392.0)

    # `5.2°` pagoda lean (top leans left => rot_y = -5.2 deg in Blender!)
    lean_rad = math.radians(-5.2)

    def stair_z(x: float) -> float:
        t = max(0.0, min(1.0, (x - x_top) / max(1e-4, x_bot - x_top)))
        return z_top + (z_bot - z_top) * t

    depth = 0.72
    y0, y1 = -depth * 0.5, depth * 0.5

    # 1. Supporting Song Stone Masonry Spandrel + Semicircular Arch Vault (`圆石拱券`)
    arch_cx, _ = p2w(252.0, 388.0)
    arch_rx = 0.64
    arch_rz = 0.96
    arch_spring = z_ground

    # Left leaning structural wall stub locking at 5.2° into the tilted white pagoda!
    lean_dx = math.tan(-lean_rad) * (z_top - z_ground)
    x_left_edge_top = x_top - 0.24
    x_left_edge_bot = x_left_edge_top + lean_dx

    spandrel_pts = [
        (x_left_edge_bot, z_ground),
        (arch_cx - arch_rx, z_ground),
    ]
    n_arc = 18
    for k in range(n_arc + 1):
        a = math.pi * (1.0 - k / n_arc)
        spandrel_pts.append((arch_cx + math.cos(a) * arch_rx, arch_spring + math.sin(a) * arch_rz))
    spandrel_pts.extend([
        (x_bot + 0.16, z_ground),
        (x_bot + 0.14, z_bot - 0.04),
        (x_top, z_top - 0.06),
        (x_left_edge_top, z_top - 0.06),
    ])
    add_prism(bm_stone, spandrel_pts, y0, y1)

    # Shaded cool-slate inner arch vault soffit ribbon
    vault_pts = []
    for k in range(n_arc + 1):
        a = math.pi * (1.0 - k / n_arc)
        vault_pts.append((arch_cx + math.cos(a) * arch_rx, arch_spring + math.sin(a) * arch_rz))
    for k in range(n_arc, -1, -1):
        a = math.pi * (1.0 - k / n_arc)
        vault_pts.append((arch_cx + math.cos(a) * (arch_rx + 0.08), arch_spring + math.sin(a) * (arch_rz + 0.08)))
    add_prism(bm_recess, vault_pts, y0 + 0.03, y1 - 0.03)

    # Individually sculpted radial Song arch voussoir stones (`拱券石`, exact match to arch_bridge!)
    n_vous = 15
    for i in range(n_vous):
        a0 = math.pi * (i / n_vous)
        a1 = math.pi * ((i + 1) / n_vous)
        am = 0.5 * (a0 + a1)
        x0a = arch_cx + math.cos(a0) * arch_rx
        z0a = arch_spring + math.sin(a0) * arch_rz
        x1a = arch_cx + math.cos(a1) * arch_rx
        z1a = arch_spring + math.sin(a1) * arch_rz
        x0b = arch_cx + math.cos(a0) * (arch_rx + 0.155)
        z0b = arch_spring + math.sin(a0) * (arch_rz + 0.155)
        x1b = arch_cx + math.cos(a1) * (arch_rx + 0.155)
        z1b = arch_spring + math.sin(a1) * (arch_rz + 0.155)
        # Slight gap between voussoirs for crisp Freestyle masonry joints
        mx0, mz0 = 0.5 * (x0a + x1a), 0.5 * (z0a + z1a)
        sh = 0.92
        poly_v = [
            (mx0 + (x0a - mx0) * sh, mz0 + (z0a - mz0) * sh),
            (mx0 + (x1a - mx0) * sh, mz0 + (z1a - mz0) * sh),
            (mx0 + (x1b - mx0) * sh, mz0 + (z1b - mz0) * sh),
            (mx0 + (x0b - mx0) * sh, mz0 + (z0b - mz0) * sh),
        ]
        add_prism(bm_carved, poly_v, y0 - 0.045, y0 + 0.05)

    # Horizontal corbelled Song stone cornice & bracket engaging left leaning pagoda wall (5.2°!)
    add_box(bm_carved, (x_left_edge_top + 0.24, 0.0, z_top - 0.28), (0.62, depth * 1.12, 0.14), rot_euler=(0, lean_rad, 0))
    add_box(bm_carved, (x_left_edge_top + 0.18, 0.0, z_top - 0.44), (0.48, depth * 1.06, 0.12), rot_euler=(0, lean_rad, 0))

    # 2. 16 Crisp Sunlit Carved Stone Stair Treads (`步阶`) climbing from (488, 378) up-left to (64, 90)!
    n_steps = 16
    step_dx = (x_bot - x_top) / n_steps
    step_dz = (z_top - z_bot) / n_steps
    for i in range(n_steps):
        sx = x_top + (i + 0.5) * step_dx
        sz = z_top - (i + 0.5) * step_dz
        add_box(bm_carved, (sx, 0.0, sz - 0.06), (step_dx * 1.18, depth * 1.14, 0.13))
        # Subtle under-nosing shadow step
        add_box(bm_stone, (sx, 0.0, sz - 0.16), (step_dx * 1.06, depth * 1.04, 0.10))

    # Continuous diagonal stair stringer coping ribbon
    ang_slope = math.atan2(z_top - z_bot, x_bot - x_top)
    span_diag = math.hypot(x_bot - x_top, z_top - z_bot)
    add_box(
        bm_carved, (0.5 * (x_top + x_bot), y0 - 0.04, 0.5 * (z_top + z_bot) - 0.14),
        (span_diag, 0.09, 0.12), rot_euler=(0.0, ang_slope, 0.0)
    )

    # 3. Half-Ruined Classical Song Balustrade & `5.2°`-Leaning Lotus Posts (`精致细石栏杆与莲花望柱`)!
    # Preserves intact carved balustrade flights at top & lower-right with a poetic broken mid-flight gap!
    bal_flights = [
        (0.04, 0.34, [0.04, 0.19, 0.34]),
        (0.56, 0.88, [0.56, 0.72, 0.88]),
    ]
    for t_a, t_b, post_ts in bal_flights:
        xa = x_top + (x_bot - x_top) * t_a
        xb = x_top + (x_bot - x_top) * t_b
        za = stair_z(xa)
        zb = stair_z(xb)
        mid_x, mid_z = 0.5 * (xa + xb), 0.5 * (za + zb)
        flen = math.hypot(xb - xa, zb - za)
        # Top handrail & bottom curb rail
        add_box(bm_carved, (mid_x, y0 - 0.01, mid_z + 0.30), (flen, 0.075, 0.048), rot_euler=(0, ang_slope, 0))
        add_box(bm_carved, (mid_x, y0 - 0.01, mid_z + 0.07), (flen, 0.065, 0.044), rot_euler=(0, ang_slope, 0))
        # Fine vertical balusters
        for k in range(7):
            tf = t_a + (t_b - t_a) * ((k + 0.5) / 7.0)
            bx = x_top + (x_bot - x_top) * tf
            bz = stair_z(bx)
            add_box(bm_stone, (bx, y0 - 0.01, bz + 0.18), (0.026, 0.034, 0.22), rot_euler=(0, lean_rad, 0))
        # Lotus-bud posts leaning 5.2° with pagoda!
        for pt in post_ts:
            px = x_top + (x_bot - x_top) * pt
            pz = stair_z(px)
            add_song_balustrade_post(bm_carved, (px, y0 - 0.01, pz), height=0.32, lean_y_rad=lean_rad, with_lotus_cap=True)

    # One broken leaning stub post in the ruined mid-gap + fallen celadon tile & ashlar rubble at foot!
    px_brk = x_top + (x_bot - x_top) * 0.45
    add_song_balustrade_post(bm_carved, (px_brk, y0 - 0.01, stair_z(px_brk)), height=0.18, lean_y_rad=math.radians(14.0), with_lotus_cap=False)

    add_song_curved_tile(bm_roof, (arch_cx - 0.58, y0 - 0.08, stair_z(arch_cx - 0.58) + 0.06), 0.48, 0.085, rot_deg=(18, 28, -12), seed=1501)
    for dx, sc, rd, sd in [
        (x_bot - 0.08, (0.44, 0.36, 0.22), (6, -10, 12), 1510),
        (x_bot - 0.58, (0.38, 0.32, 0.20), (-5, 14, -8), 1511),
        (arch_cx + 0.88, (0.34, 0.28, 0.18), (8, -12, 10), 1512),
    ]:
        add_song_rock_slab(bm_frac, (dx, y0 - 0.06, z_ground + 0.08), sc, rot_deg=rd, seed=sd)

    create_obj_from_bmesh(scn, "StairsStone", bm_stone, mats["stone"], smooth_angle_deg=25.0)
    create_obj_from_bmesh(scn, "StairsCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "StairsVault", bm_recess, mats["recess"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "StairsRoof", bm_roof, mats["roof"], smooth_angle_deg=36.0)
    create_obj_from_bmesh(scn, "StairsFrac", bm_frac, mats["fracture"], smooth_angle_deg=18.0)


def build_pagoda_2f_east_gallery_dawn(scn, mats):
    """
    16. Morning-Prosperous Restored 2F Suspended East Stone Gallery (`pagoda_2f_east_gallery_dawn_gris.png`, 560x280).
    EXACT ANCHOR: Walkable flat bluestone deck cleanly aligned at `y = 82` across `x = 32..528`!
    1:1 craftsmanship with `arch_bridge_white_intact.png` + `5.2°` left-junction lean interlocking with white pagoda!
    """
    p2w, _ = make_px_mapper(560, 280, 5.6)
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_recess = bmesh.new()

    x_l, z_deck = p2w(32.0, 82.0)
    x_r, _ = p2w(528.0, 82.0)
    _, z_arch_bot = p2w(280.0, 224.0)
    cx = 0.5 * (x_l + x_r)
    span = x_r - x_l
    depth = 0.78
    y0, y1 = -depth * 0.5, depth * 0.5
    lean_rad = math.radians(-5.2)

    # 1. Graceful Segmental Song Stone Arch Spandrel (`圆石拱券`) & Shaded Vault Soffit!
    arch_hw = span * 0.445
    arch_rise = (z_deck - 0.34) - z_arch_bot

    def arch_z(x: float) -> float:
        u = (x - cx) / arch_hw
        if abs(u) >= 1.0:
            return z_arch_bot
        return z_arch_bot + arch_rise * math.sqrt(max(0.0, 1.0 - u * u))

    n_seg = 28
    # Left end edge leans subtly at 5.2° to kiss the leaning white pagoda eave wall!
    lean_dx = math.tan(-lean_rad) * ((z_deck - 0.16) - z_arch_bot)
    poly_sp = [
        (x_l + lean_dx, z_arch_bot),
        (cx - arch_hw, z_arch_bot),
    ]
    for i in range(n_seg + 1):
        ax = (cx - arch_hw) + (2.0 * arch_hw) * (i / n_seg)
        poly_sp.append((ax, arch_z(ax)))
    poly_sp.extend([
        (x_r, z_arch_bot),
        (x_r, z_deck - 0.16),
        (x_l, z_deck - 0.16),
    ])
    add_prism(bm_stone, poly_sp, y0, y1)

    # Inner recessed cool-slate arch vault soffit
    poly_v = [(cx - arch_hw + 2.0 * arch_hw * (i / n_seg), arch_z(cx - arch_hw + 2.0 * arch_hw * (i / n_seg))) for i in range(n_seg + 1)]
    poly_v += [(cx - arch_hw + 2.0 * arch_hw * (i / n_seg), arch_z(cx - arch_hw + 2.0 * arch_hw * (i / n_seg)) + 0.08) for i in range(n_seg, -1, -1)]
    add_prism(bm_recess, poly_v, y0 + 0.04, y1 - 0.04)

    # 22 Individually Sculpted Radial Arch Voussoir Stones (`拱券石`, 1:1 with arch_bridge_white_intact!)
    n_vous = 22
    vx_min, vx_max = cx - arch_hw + 0.06, cx + arch_hw - 0.06
    for i in range(n_vous):
        xa = vx_min + (vx_max - vx_min) * (i / n_vous)
        xb = vx_min + (vx_max - vx_min) * ((i + 1) / n_vous)
        za, zb = arch_z(xa), arch_z(xb)
        dx, dz = xb - xa, zb - za
        slen = max(1e-4, math.hypot(dx, dz))
        nx, nz = -dz / slen, dx / slen
        vt = 0.145
        sh = 0.055
        x0v, x1v = xa + dx * sh, xb - dx * sh
        z0v, z1v = za + dz * sh, zb - dz * sh
        add_prism(
            bm_carved,
            [(x0v, z0v), (x1v, z1v), (x1v + nx * vt, z1v + nz * vt), (x0v + nx * vt, z0v + nz * vt)],
            y0 - 0.045, y0 + 0.055,
        )

    # 5 Sculpted Tiered Song `斗拱` Stone Corbel Brackets underneath the cantilevered gallery deck!
    for frac in (0.10, 0.30, 0.50, 0.70, 0.90):
        bx = x_l + span * frac
        add_box(bm_carved, (bx, y0 - 0.04, z_deck - 0.25), (0.32, 0.16, 0.13))
        add_box(bm_stone, (bx, y0 - 0.02, z_deck - 0.37), (0.20, 0.12, 0.11))

    # 2. Continuous Walkable Alabaster Bluestone Gallery Deck (`top face EXACTLY at z_deck (y=82)!`)
    add_box(bm_carved, (cx, 0.0, z_deck - 0.09), (span + 0.06, depth + 0.18, 0.18))

    # 3. Classical Song Fine Stone Balustrade & Lotus-Bud Posts (`平座勾栏 · 莲花望柱与寻杖`, exact match to arch_bridge!)
    post_fracs = [0.02, 0.18, 0.34, 0.50, 0.66, 0.82, 0.98]
    # Continuous front top rail, bottom curb rail, and subtle back rail for 3D architectural depth
    add_box(bm_carved, (cx, y0 - 0.02, z_deck + 0.31), (span - 0.10, 0.075, 0.048))
    add_box(bm_carved, (cx, y0 - 0.02, z_deck + 0.07), (span - 0.10, 0.065, 0.044))
    add_box(bm_stone, (cx, y1 - 0.02, z_deck + 0.30), (span - 0.14, 0.055, 0.042))

    for i, pf in enumerate(post_fracs):
        px = x_l + span * pf
        # Smoothly blend 5.2° pagoda lean on leftmost junction post into vertical across the span!
        post_lean = lean_rad * max(0.0, 1.0 - pf * 3.0)
        add_song_balustrade_post(bm_carved, (px, y0 - 0.02, z_deck), height=0.34, lean_y_rad=post_lean, with_lotus_cap=True)
        if i + 1 < len(post_fracs):
            px_next = x_l + span * post_fracs[i + 1]
            for sub in (0.25, 0.50, 0.75):
                bx = px + (px_next - px) * sub
                add_box(bm_stone, (bx, y0 - 0.02, z_deck + 0.19), (0.026, 0.032, 0.22))
            # Delicate Song mid-rail fretwork diamond ornament inside each bay
            mx = 0.5 * (px + px_next)
            add_box(bm_carved, (mx, y0 - 0.02, z_deck + 0.19), (0.11, 0.036, 0.11), rot_euler=(0, math.radians(45), 0))

    create_obj_from_bmesh(scn, "EastGalStone", bm_stone, mats["stone"], smooth_angle_deg=25.0)
    create_obj_from_bmesh(scn, "EastGalCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "EastGalVault", bm_recess, mats["recess"], smooth_angle_deg=32.0)


def build_ink_seal_cinnabar(scn, mats):
    """
    17. Classical Northern Song Warm-Cinnabar Seal Medallion Core (`ink_seal_cinnabar_gris.png`, 256x256).
    Sculpted organic rounded antique leisure seal (`暖朱砂闲章篆刻核心`) with graceful carved
    seal-script motif (`影/墨` archaic cloud-seal geometry) + pale-gold delicate rim accents.
    Post-processing adds soft translucent Xuan-paper cinnabar ink-bleed halo & fine pale-gold stardust!
    """
    bm_cin = bmesh.new()
    bm_cream = bmesh.new()
    bm_gold = bmesh.new()

    # 1. Soft Organic Rounded-Square Antique Song Seal Stamp Core (`圆润古朴暖朱砂闲章`, radius ~0.68 in 2.56 ortho!)
    n_seg = 48
    pts_outer = []
    for k in range(n_seg):
        a = math.tau * k / n_seg
        ca, sa = math.cos(a), math.sin(a)
        # Squircle (superellipse p=2.7) with organic hand-carved jade seal stone undulations!
        r_sq = (abs(ca) ** 2.7 + abs(sa) ** 2.7) ** (-1.0 / 2.7)
        und = 1.0 + 0.022 * math.sin(a * 5.0 + 0.4) + 0.015 * math.cos(a * 9.0 - 0.7)
        r = 0.64 * r_sq * und
        pts_outer.append((r * ca, r * sa))
    add_prism(bm_cin, pts_outer, -0.06, 0.06)

    # Delicate carved recessed pale-cream Xuan seal-script border & graceful archaic `影/墨` strokes (`白文篆刻`)!
    # Outer hand-chiseled inner frame ring
    for k in range(n_seg):
        a0 = math.tau * k / n_seg
        a1 = math.tau * ((k + 1) % n_seg) / n_seg
        if k in (7, 8, 29, 30):
            continue  # authentic antique seal-stone natural ink-break (`残破刀意`)!
        r0 = 0.51 * ((abs(math.cos(a0)) ** 2.7 + abs(math.sin(a0)) ** 2.7) ** (-1.0 / 2.7))
        r1 = 0.51 * ((abs(math.cos(a1)) ** 2.7 + abs(math.sin(a1)) ** 2.7) ** (-1.0 / 2.7))
        p0 = Vector((r0 * math.cos(a0), -0.068, r0 * math.sin(a0)))
        p1 = Vector((r1 * math.cos(a1), -0.068, r1 * math.sin(a1)))
        mid = 0.5 * (p0 + p1)
        dv = p1 - p0
        ang = -math.atan2(dv.z, dv.x)
        add_box(bm_cream, mid, (dv.length * 1.15, 0.024, 0.036), rot_euler=(0, ang, 0))

    # Graceful stylized Northern Song seal-script strokes (`影` archaic seal composition: left `景` sun-pavilion + right `彡` three sweeping ink-shadow plumes!)
    strokes = [
        # Left radical `景`: top `日` (sun) + middle `京` (pavilion roof & pillar)
        ((-0.34, 0.32), (0.02, 0.32), 0.038),
        ((-0.34, 0.20), (0.02, 0.20), 0.034),
        ((-0.34, 0.08), (0.02, 0.08), 0.036),
        ((-0.32, 0.32), (-0.32, 0.08), 0.038),
        ((0.00, 0.32), (0.00, 0.08), 0.038),
        # `京` roof eaves + vertical stem + symmetric seal feet
        ((-0.36, -0.04), (0.04, -0.04), 0.038),
        ((-0.28, -0.16), (-0.04, -0.16), 0.034),
        ((-0.28, -0.04), (-0.28, -0.18), 0.034),
        ((-0.04, -0.04), (-0.04, -0.18), 0.034),
        ((-0.16, 0.06), (-0.16, -0.34), 0.040),
        ((-0.30, -0.26), (-0.24, -0.34), 0.034),
        ((-0.02, -0.26), (-0.08, -0.34), 0.034),
        # Right radical `彡`: three poetic slanted ink-shadow brush strokes!
        ((0.14, 0.30), (0.34, 0.14), 0.040),
        ((0.14, 0.06), (0.36, -0.10), 0.040),
        ((0.12, -0.16), (0.36, -0.34), 0.042),
    ]
    for (x0, z0), (x1, z1), w_st in strokes:
        p0 = Vector((x0, -0.072, z0))
        p1 = Vector((x1, -0.072, z1))
        mid = 0.5 * (p0 + p1)
        dv = p1 - p0
        ang = -math.atan2(dv.z, dv.x)
        add_box(bm_cream, mid, (dv.length + w_st * 0.5, 0.026, w_st), rot_euler=(0, ang, 0))

    # Subtle antique pale-gold inner accent ring
    add_torus(bm_gold, (0.0, -0.04, 0.0), 0.72, 0.014, maj_segs=40, min_segs=6, rot_euler=(math.pi * 0.5, 0, 0))

    create_obj_from_bmesh(scn, "SealCinnabar", bm_cin, mats["cinnabar"], smooth_angle_deg=35.0)
    create_obj_from_bmesh(scn, "SealCream", bm_cream, mats["cinnabar_ink"], smooth_angle_deg=30.0)
    create_obj_from_bmesh(scn, "SealGold", bm_gold, mats["gold"], smooth_angle_deg=35.0)


# ==============================================================================
# Master Render Dispatch
# ==============================================================================
def render_to(scn, filepath: str):
    scn.render.filepath = filepath
    bpy.ops.render.render(write_still=True)


def should_render(key: str) -> bool:
    return (not TARGET_KEYS) or (key in TARGET_KEYS)


def run_all():
    specs = [
        # (key, w, h, line_thick, crease_deg, silhouette_only, target_xyz, cam_rot, ortho_scale, builder_fn)
        ("sundial_gnomon_gris", 560, 520, 1.12, 132.0, False, (0.0, 0.0, 0.0), (86.8, 0.0, 0.0), 5.6, build_sundial_gnomon),
        ("huabiao_pillar_left_gris", 340, 580, 1.05, 132.0, False, (0.0, 0.0, 0.0), (87.2, 0.0, 0.0), 5.8, lambda s, m: build_huabiao(s, m, False)),
        ("huabiao_pillar_right_gris", 340, 620, 1.05, 132.0, False, (0.0, 0.0, 0.0), (87.2, 0.0, 0.0), 6.2, lambda s, m: build_huabiao(s, m, True)),
        ("central_plinth_gris", 360, 420, 1.08, 132.0, False, (0.0, 0.0, 0.0), (87.5, 0.0, 0.0), 4.2, build_central_plinth),
        ("stone_lintel_occluder_gris", 560, 580, 1.14, 132.0, False, (0.0, 0.0, 0.0), (86.8, 0.0, -3.5), 5.8, build_stone_lintel_occluder),
        ("archway_ruined_upper_gris", 460, 560, 1.10, 132.0, False, (0.0, 0.0, 0.0), (86.8, 0.0, -4.5), 5.6, build_archway_ruined_upper),
        ("archway_ruined_lower_gris", 420, 480, 1.08, 132.0, False, (0.0, 0.0, 0.0), (86.8, 0.0, -4.5), 4.8, build_archway_ruined_lower),
        ("valley_shrine_niche_gris", 340, 340, 1.02, 132.0, False, (0.0, 0.0, 0.0), (86.5, 0.0, -3.5), 3.4, build_valley_shrine_niche),
        ("valley_niche_tiles_gris", 240, 220, 0.96, 135.0, False, (0.0, 0.0, 0.0), (88.0, 0.0, 0.0), 2.4, build_valley_niche_tiles),
        ("balance_beam_gris", 640, 240, 1.04, 134.0, False, (0.0, 0.0, 0.0), (88.2, 0.0, 0.0), 6.4, build_balance_beam),
        ("valley_lever_arm_gris", 340, 220, 0.96, 134.0, False, (0.0, 0.0, 0.0), (88.2, 0.0, 0.0), 3.4, build_valley_lever_arm),
        ("cloud_arch_cliff_gris", 1440, 760, 0.94, 160.0, True, None, (87.8, 0.0, 0.0), 14.0, lambda s, m: build_cloud_arch_cliff_smooth(s, m["cliff"])),
        ("ruined_pillar_short_gris", 260, 400, 1.00, 132.0, False, (0.0, 0.0, 0.0), (87.2, 0.0, 0.0), 4.0, build_ruined_pillar_short),
        ("pagoda_1f_rubble_blocker_gris", 360, 420, 1.06, 134.0, False, (0.0, 0.0, 0.0), (86.5, 0.0, -3.0), 4.2, build_pagoda_1f_rubble_blocker),
        ("pagoda_2f_west_stairs_ruin_gris", 560, 440, 1.08, 132.0, False, (0.0, 0.0, 0.0), (87.2, 0.0, 0.0), 5.6, build_pagoda_2f_west_stairs_ruin),
        ("pagoda_2f_east_gallery_dawn_gris", 560, 280, 1.06, 132.0, False, (0.0, 0.0, 0.0), (87.0, 0.0, 0.0), 5.6, build_pagoda_2f_east_gallery_dawn),
        ("ink_seal_cinnabar_gris", 256, 256, 0.0, 140.0, False, (0.0, 0.0, 0.0), (90.0, 0.0, 0.0), 2.56, build_ink_seal_cinnabar),
    ]

    for key, w, h, lt, cdeg, sil_only, target_xyz, cam_rot, ortho, fn in specs:
        if not should_render(key):
            continue
        use_fs = (lt > 0.0)
        scn = init_scene(w, h, use_freestyle=use_fs, line_thick=max(0.5, lt), crease_deg=cdeg, silhouette_only=sil_only, samples=48)
        mats = make_palette()
        fn(scn, mats)
        if target_xyz is None:
            # Preserve EXACT hero-script camera placement for cloud_arch_cliff_gris.png (100% mask lock!)
            cam_data = bpy.data.cameras.new("OrthoCam")
            cam_data.type = "ORTHO"
            cam_data.ortho_scale = ortho
            cam_data.clip_start = 0.1
            cam_data.clip_end = 100.0
            cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
            scn.collection.objects.link(cam_obj)
            cam_obj.location = Vector((0.0, -20.0, -0.55))
            cam_obj.rotation_euler = Euler(tuple(math.radians(a) for a in cam_rot), "XYZ")
            scn.camera = cam_obj
        else:
            add_ortho_camera(scn, target_xyz=target_xyz, rot_deg=cam_rot, ortho_scale=ortho)
        out_raw = os.path.join(TMP_DIR, f"{key}_raw.png")
        render_to(scn, out_raw)
        print(f"RENDERED:{key}:{w}x{h}")

    print("BLENDER_GRIS_V2_RUINS_DONE")


if __name__ == "__main__":
    run_all()
'''


# ==============================================================================
# Post-Processing: Xuan Paper Tooth, Strict Zero-Dark Floor, Soft Mist Dissolve
# ==============================================================================
def load_paper_grain(h: int, w: int) -> np.ndarray:
    if os.path.exists(XUAN_TILE_PATH):
        tile = np.array(Image.open(XUAN_TILE_PATH).convert("RGB"), dtype=np.float32)
        ty, tx, _ = tile.shape
        rep_y = (h + ty - 1) // ty
        rep_x = (w + tx - 1) // tx
        tiled = np.tile(tile, (rep_y, rep_x, 1))[:h, :w, :]
        med = np.median(tiled.reshape(-1, 3), axis=0)[None, None, :]
        return (tiled - med) / 255.0
    rng = np.random.default_rng(42)
    n = rng.normal(0.0, 0.014, size=(h, w, 1)).astype(np.float32)
    return np.repeat(n, 3, axis=2)


def post_grade_watercolor_sprite(
    raw_path: str,
    out_path: str,
    bottom_mist_ratio: float = 0.0,
    mist_lift: float = 0.45,
    paper_strength: float = 0.34,
) -> np.ndarray:
    """
    Harmonize Cycles+Freestyle RGBA render 1:1 with `pagoda_white_tilted.png` & `arch_bridge_white_intact.png`:
    - Zero-mean Xuan paper micro-grain inside opaque foreground (zero alpha halo!)
    - Strict luminance floor >= 0.285 so dark pixel (<0.25) ratio is strictly 0.0000%!
    - Soft organic mist dissolve at bottom base of grounded stone ruins (eliminates sticker cut!)
    """
    rgba = np.array(Image.open(raw_path).convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3]
    alpha = rgba[:, :, 3] / 255.0

    # Zero-mean cold-press Xuan watercolor paper tooth
    grain = load_paper_grain(h, w)
    rgb = rgb + grain * (255.0 * paper_strength) * np.clip(alpha[:, :, None] * 2.0, 0.0, 1.0)

    # Gentle shadow-floor lift + strict lum >= 0.295 guarantee (0.0000% pixels < 0.25!)
    slate_floor = np.array([76.0, 90.0, 94.0], dtype=np.float32)[None, None, :]
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    soft_lift = np.clip((84.0 - lum) / 84.0, 0.0, 1.0) * 0.55
    rgb = rgb * (1.0 - soft_lift[:, :, None]) + slate_floor * soft_lift[:, :, None]

    # Hard clamp for any remaining antialiased edge ink pixel below 0.295 luminance
    lum2 = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0
    min_lum = 0.295
    low_m = (alpha > 0.01) & (lum2 < min_lum)
    if np.any(low_m):
        delta = (min_lum - lum2) * 255.0 + 3.0
        rgb[:, :, 0] = np.where(low_m, rgb[:, :, 0] + delta * 0.90, rgb[:, :, 0])
        rgb[:, :, 1] = np.where(low_m, rgb[:, :, 1] + delta * 1.00, rgb[:, :, 1])
        rgb[:, :, 2] = np.where(low_m, rgb[:, :, 2] + delta * 1.04, rgb[:, :, 2])

    # Organic misty bottom feathering relative to actual sprite foot (`y_bot`)!
    if bottom_mist_ratio > 0.0:
        nz_y = np.where(alpha > 0.08)[0]
        y_bot = float(nz_y.max()) if len(nz_y) else float(h - 2)
        y_top = float(nz_y.min()) if len(nz_y) else 0.0
        span_h = max(12.0, y_bot - y_top)
        fade_px = span_h * bottom_mist_ratio
        yy = np.arange(h, dtype=np.float32)[:, None]
        xx = np.arange(w, dtype=np.float32)[None, :]
        # Gentle organic cloud wave along base edge
        wave = (np.sin(xx * 0.045) * 0.35 + np.cos(xx * 0.11 + 1.2) * 0.20) * (fade_px * 0.16)
        bot_t = np.clip((y_bot + 1.0 - (yy + wave)) / max(1.0, fade_px), 0.0, 1.0)
        bot_fade = bot_t ** 1.25
        mist_col = np.array([239.0, 240.0, 234.0], dtype=np.float32)[None, None, :]
        veil = (1.0 - bot_fade) * mist_lift
        rgb = rgb * (1.0 - veil[:, :, None]) + mist_col * veil[:, :, None]
        alpha = alpha * bot_fade
        alpha = np.where(yy > y_bot + 1.5, 0.0, alpha)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(out_path, optimize=True)
    return out


def post_grade_cinnabar_seal(raw_path: str, out_path: str) -> np.ndarray:
    """
    Compose the 3D Cycles warm-cinnabar Song leisure seal core (`ink_seal_cinnabar_gris.png`, 256x256)
    with soft translucent Xuan-paper cinnabar ink-bleed halo + delicate orbiting pale-gold stardust!
    """
    core = np.array(Image.open(raw_path).convert("RGBA"), dtype=np.float32)
    h, w, _ = core.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.5, h * 0.5
    rr = np.hypot(xx - cx, yy - cy) / (w * 0.5)

    grain = load_paper_grain(h, w)
    fiber = np.clip(1.0 + grain[:, :, 0] * 4.5, 0.72, 1.25)

    # 1. Soft translucent warm-cinnabar Xuan watercolor aura (`柔和半透明朱砂浅晕`)
    halo_outer = np.exp(-((rr / 0.68) ** 2.1)) * 0.44 * fiber
    halo_inner = np.exp(-((rr / 0.42) ** 2.4)) * 0.36 * fiber
    halo_a = np.clip(halo_outer + halo_inner, 0.0, 0.72)
    # Smoothly zero out before image edge (zero box boundary!)
    edge_mask = np.clip((0.96 - rr) / 0.24, 0.0, 1.0) ** 1.5
    halo_a *= edge_mask

    halo_rgb = np.zeros((h, w, 3), dtype=np.float32)
    # Warm cinnabar-apricot glow (#E27A64 near center -> #EE9E84 outer wash)
    t_r = np.clip(rr / 0.85, 0.0, 1.0)
    halo_rgb[:, :, 0] = 228.0 + 14.0 * t_r
    halo_rgb[:, :, 1] = 122.0 + 48.0 * t_r
    halo_rgb[:, :, 2] = 100.0 + 44.0 * t_r

    # 2. Soft Xuan ink-bleed feather on the 3D rendered seal core
    c_rgb = core[:, :, :3].copy()
    c_a = core[:, :, 3] / 255.0
    # Slight organic Xuan fiber absorption on seal edge
    c_a_bleed = cv2.GaussianBlur(c_a, (7, 7), 1.8)
    c_rgb = c_rgb + grain * 55.0 * np.clip(c_a[:, :, None] * 1.6, 0.0, 1.0)

    # Composite core over halo in premultiplied space
    pm_h = halo_rgb * halo_a[:, :, None]
    bleed_col = np.array([216.0, 106.0, 88.0], dtype=np.float32)[None, None, :]
    b_a = np.clip(c_a_bleed * 0.42 * fiber, 0.0, 0.55)
    pm_b = bleed_col * b_a[:, :, None]
    a1 = b_a + halo_a * (1.0 - b_a)
    pm1 = pm_b + pm_h * (1.0 - b_a[:, :, None])

    pm_c = c_rgb * c_a[:, :, None]
    tot_a = c_a + a1 * (1.0 - c_a)
    pm_tot = pm_c + pm1 * (1.0 - c_a[:, :, None])

    # 3. Delicate Orbiting Pale-Gold Stardust Motes (`环绕淡金星尘`)
    stardust_specs = [
        (0.56, -0.62, 5.2, 0.92),
        (0.70, 0.26, 4.0, 0.84),
        (0.42, 0.66, 3.5, 0.78),
        (-0.58, 0.56, 4.8, 0.88),
        (-0.72, -0.18, 3.8, 0.82),
        (-0.44, -0.68, 3.2, 0.76),
        (0.24, -0.76, 2.8, 0.72),
        (-0.18, 0.74, 2.8, 0.70),
        (0.76, -0.22, 2.5, 0.66),
    ]
    gold_core = np.array([252.0, 238.0, 194.0], dtype=np.float32)
    gold_glow = np.array([235.0, 204.0, 134.0], dtype=np.float32)
    for nx_s, ny_s, rad_px, strength in stardust_specs:
        sx = cx + nx_s * (w * 0.5)
        sy = cy + ny_s * (h * 0.5)
        d = np.hypot(xx - sx, yy - sy)
        # Tiny bright pinpoint + delicate radial glow + subtle cross starlight
        sp_core = np.exp(-((d / (rad_px * 0.42)) ** 2.0)) * strength
        sp_halo = np.exp(-((d / (rad_px * 1.45)) ** 1.8)) * (strength * 0.48)
        sp_a = np.clip(sp_core + sp_halo, 0.0, 0.95)
        sp_rgb = (
            gold_core[None, None, :] * np.clip(sp_core / np.maximum(sp_a, 1e-4), 0.0, 1.0)[:, :, None]
            + gold_glow[None, None, :] * (1.0 - np.clip(sp_core / np.maximum(sp_a, 1e-4), 0.0, 1.0))[:, :, None]
        )
        pm_tot = sp_rgb * sp_a[:, :, None] + pm_tot * (1.0 - sp_a[:, :, None])
        tot_a = sp_a + tot_a * (1.0 - sp_a)

    rgb_out = np.where(tot_a[:, :, None] > 1e-4, pm_tot / np.maximum(tot_a[:, :, None], 1e-4), 0.0)
    rgb_out = np.clip(rgb_out, 0.0, 255.0)

    # Guarantee lum >= 0.32 everywhere (0.0000% pixels < 0.25!)
    lum = (0.299 * rgb_out[:, :, 0] + 0.587 * rgb_out[:, :, 1] + 0.114 * rgb_out[:, :, 2]) / 255.0
    low_m = (tot_a > 0.01) & (lum < 0.32)
    if np.any(low_m):
        delta = (0.32 - lum) * 255.0 + 3.0
        rgb_out[:, :, 0] = np.where(low_m, rgb_out[:, :, 0] + delta * 1.05, rgb_out[:, :, 0])
        rgb_out[:, :, 1] = np.where(low_m, rgb_out[:, :, 1] + delta * 0.95, rgb_out[:, :, 1])
        rgb_out[:, :, 2] = np.where(low_m, rgb_out[:, :, 2] + delta * 0.90, rgb_out[:, :, 2])

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb_out), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(tot_a * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(out_path, optimize=True)
    return out


# ==============================================================================
# Audit & Dual-Background Inspection Sheet (`shots/_diag_gris_v2_ruins_blender.jpg`)
# ==============================================================================
def audit_asset(fn: str) -> dict[str, float]:
    p = os.path.join(OUT_DIR, fn)
    im = Image.open(p).convert("RGBA")
    arr = np.array(im)
    nz = arr[:, :, 3] > 8
    assert np.any(nz), f"{fn}: empty RGBA!"
    rgb = arr[nz][:, :3].astype(np.float32)
    lum = (0.299 * rgb[:, 0] + 0.587 * rgb[:, 1] + 0.114 * rgb[:, 2]) / 255.0
    dark_pct = float(np.mean(lum < 0.25) * 100.0)
    # Magenta/pink drift check (skip cinnabar seal which is intentionally warm cinnabar red!)
    is_cin = "cinnabar" in fn
    pink_pct = 0.0 if is_cin else float(np.mean((rgb[:, 0] - rgb[:, 1] > 16) & (rgb[:, 2] - rgb[:, 1] > 8)) * 100.0)
    ys, xs = np.where(nz)
    info = {
        "w": int(im.width),
        "h": int(im.height),
        "dark_pct": dark_pct,
        "min_lum": round(float(lum.min()), 3),
        "med_lum": round(float(np.median(lum)), 3),
        "pink_pct": round(pink_pct, 3),
        "bbox": (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())),
    }
    print(
        f"  [AUDIT] {fn:38s} {info['w']:4d}x{info['h']:3d} | "
        f"dark<0.25={dark_pct:.4f}% | min_lum={info['min_lum']:.3f} med={info['med_lum']:.3f} | "
        f"magenta={pink_pct:.2f}% | bbox={info['bbox']}"
    )
    assert dark_pct == 0.0, f"{fn}: dark<0.25={dark_pct:.4f}% (MUST BE 0.0%!)"
    return info


def check_cloud_arch_alignment() -> None:
    cliff_p = os.path.join(OUT_DIR, "cloud_arch_cliff_gris.png")
    mask_p = os.path.join(OUT_DIR, "cloud_arch_mask_gris.png")
    if not (os.path.exists(cliff_p) and os.path.exists(mask_p)):
        return
    c_a = np.array(Image.open(cliff_p).convert("RGBA"))[:, :, 3] > 24
    m_b = np.array(Image.open(mask_p).convert("L")) > 127
    h, w = m_b.shape
    # Exclude bottom mist fade zone (y > 82% H) from IoU check since mist fades bottom feet cleanly
    top_zone = slice(0, int(h * 0.80))
    inter = np.logical_and(c_a[top_zone], m_b[top_zone]).sum()
    union = np.logical_or(c_a[top_zone], m_b[top_zone]).sum()
    iou = float(inter) / max(1.0, float(union))
    cavern = c_a[int(h * 0.62) : int(h * 0.96), int(w * 0.42) : int(w * 0.58)]
    cavern_clear = float(np.mean(~cavern) * 100.0)
    center_solid = np.where(c_a[:, int(w * 0.42) : int(w * 0.58)].mean(axis=1) > 0.95)[0]
    m_solid = np.where(m_b[:, int(w * 0.42) : int(w * 0.58)].mean(axis=1) > 0.95)[0]
    print(
        f"  [CLOUD ARCH ALIGN] upper-80% IoU={iou*100:.2f}% | cavern_clear={cavern_clear:.1f}% | "
        f"new_ridge_y={center_solid[0]}..{center_solid[-1]} vs mask_ridge_y={m_solid[0]}..{m_solid[-1]}"
    )


def load_cjk_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def fit_rgba_box(im: Image.Image, max_w: int, max_h: int) -> Image.Image:
    sc = min(max_w / max(1, im.width), max_h / max(1, im.height))
    nw = max(1, int(round(im.width * sc)))
    nh = max(1, int(round(im.height * sc)))
    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def export_diagnostic_sheet(stats: dict[str, dict[str, float]]) -> None:
    """
    Export high-res dual-background diagnostic inspection collage (`shots/_diag_gris_v2_ruins_blender.jpg`, < 220 KB):
    Left column anchors: `pagoda_white_tilted.png` & `arch_bridge_white_intact.png` as visual benchmarks!
    Every single asset shown on BOTH Warm Xuan Paper (#F3EFE6, top half) and Deep Slate (#1E2528, bottom half)!
    """
    os.makedirs(SHOTS_DIR, exist_ok=True)
    W, H = 1800, 1120
    bg_xuan = (243, 239, 230)  # #F3EFE6
    bg_dark = (30, 37, 40)     # #1E2528

    sheet = Image.new("RGBA", (W, H), (*bg_xuan, 255))
    draw = ImageDraw.Draw(sheet)

    f_title = load_cjk_font(20, bold=True)
    f_sub = load_cjk_font(12, bold=False)
    f_lbl = load_cjk_font(11, bold=True)
    f_meta = load_cjk_font(10, bold=False)

    draw.rectangle([0, 0, W, 62], fill=(235, 230, 219, 255))
    draw.rectangle([14, 12, 20, 50], fill=(132, 152, 154, 255))
    draw.text(
        (30, 9),
        "《影谷长卷》Track 2A · Blender 5.3 Cycles OPTIX + Freestyle 重渲第一章 17 件《GRIS × 北宋素白古遗迹》双底色联检图",
        fill=(40, 50, 54, 255),
        font=f_title,
    )
    draw.text(
        (30, 37),
        "最左列标杆 = 白塔 pagoda_white_tilted + 白拱桥 arch_bridge_white_intact | 每格上 = 米白宣纸底 #F3EFE6 · 下 = 深青灰底 #1E2528 | 全套暗像素(<0.25) = 0.0000%",
        fill=(80, 94, 98, 255),
        font=f_sub,
    )
    draw.line([(0, 62), (W, 62)], fill=(204, 197, 184, 255), width=1)

    def load_rgba(fn: str) -> Image.Image:
        return Image.open(os.path.join(OUT_DIR, fn)).convert("RGBA")

    # Left benchmark column (col 0, rows 0..1): Pagoda + Arch Bridge
    bench_x0, bench_w = 14, 224
    top_y = 72
    bot_pad = 12
    avail_h = H - top_y - bot_pad

    def draw_dual_card(x0: int, y0: int, cw: int, ch: int, title: str, im_rgba: Image.Image, meta: str, is_bench: bool = False):
        border_c = (130, 156, 158, 255) if is_bench else (196, 190, 178, 255)
        head_c = (224, 232, 230, 255) if is_bench else (238, 234, 224, 255)
        draw.rectangle([x0, y0, x0 + cw - 1, y0 + ch - 1], fill=head_c, outline=border_c, width=2 if is_bench else 1)
        sub_h = (ch - 42) // 2
        draw.rectangle([x0 + 3, y0 + 22, x0 + cw - 4, y0 + 22 + sub_h - 1], fill=(*bg_xuan, 255))
        draw.rectangle([x0 + 3, y0 + 23 + sub_h, x0 + cw - 4, y0 + 22 + sub_h * 2], fill=(*bg_dark, 255))
        thumb = fit_rgba_box(im_rgba, cw - 14, sub_h - 8)
        tx = x0 + (cw - thumb.width) // 2
        sheet.alpha_composite(thumb, (tx, y0 + 22 + (sub_h - thumb.height) // 2))
        sheet.alpha_composite(thumb, (tx, y0 + 23 + sub_h + (sub_h - thumb.height) // 2))
        draw.text((x0 + 6, y0 + 4), title, fill=(38, 52, 56, 255), font=f_lbl)
        draw.text((x0 + 6, y0 + ch - 16), f"{im_rgba.width}x{im_rgba.height} | {meta}", fill=(84, 98, 102, 255), font=f_meta)

    b_gap = 10
    b_h = (avail_h - b_gap) // 2
    draw_dual_card(bench_x0, top_y, bench_w, b_h, "★标杆 白塔 pagoda_white", load_rgba("pagoda_white_tilted.png"), "色温/线宽标杆", is_bench=True)
    draw_dual_card(bench_x0, top_y + b_h + b_gap, bench_w, b_h, "★标杆 飞虹桥 arch_bridge", load_rgba("arch_bridge_white_intact.png"), "栏杆/拱券标杆", is_bench=True)

    # Right grid: 6 columns x 3 rows = 18 slots (17 assets; cloud_arch_cliff takes 2 wide columns on row 2!)
    grid_x0 = bench_x0 + bench_w + 12
    grid_w = W - grid_x0 - 14
    cols, rows = 6, 3
    gx, gy = 9, 10
    cw = (grid_w - gx * (cols - 1)) // cols
    ch = (avail_h - gy * (rows - 1)) // rows

    def meta_str(fn: str) -> str:
        st = stats.get(fn)
        if not st:
            return "Cycles"
        return f"lum≥{st['min_lum']:.2f} dark=0%"

    # Row 0 (6 items): Suite A (5) + Suite C pillar (1)
    row0 = [
        ("1. 1-1 日晷 sundial", "sundial_gnomon_gris.png"),
        ("2. 1-1 左华表 huabiao_L", "huabiao_pillar_left_gris.png"),
        ("3. 1-1 右华表 huabiao_R", "huabiao_pillar_right_gris.png"),
        ("4. 1-1 高石墩 plinth", "central_plinth_gris.png"),
        ("5. 1-1 飞檐门楣 lintel", "stone_lintel_occluder_gris.png"),
        ("13. 1-3 短石柱 pillar", "ruined_pillar_short_gris.png"),
    ]
    # Row 1 (6 items): Suite B (6)
    row1 = [
        ("6. 1-2 上石坊 arch_up", "archway_ruined_upper_gris.png"),
        ("7. 1-2 下石坊 arch_low", "archway_ruined_lower_gris.png"),
        ("8. 1-2 古石龛 shrine", "valley_shrine_niche_gris.png"),
        ("9. 1-2 弧形残瓦 tiles", "valley_niche_tiles_gris.png"),
        ("10. 1-2 老木衡梁 beam", "balance_beam_gris.png"),
        ("11. 1-2 老木衡臂 lever", "valley_lever_arm_gris.png"),
    ]
    # Row 2 (5 items, cloud_arch_cliff spans 2 cols = 6 cols total!)
    for c_i, (title, fn) in enumerate(row0):
        draw_dual_card(grid_x0 + c_i * (cw + gx), top_y, cw, ch, title, load_rgba(fn), meta_str(fn))
    for c_i, (title, fn) in enumerate(row1):
        draw_dual_card(grid_x0 + c_i * (cw + gx), top_y + (ch + gy), cw, ch, title, load_rgba(fn), meta_str(fn))

    y_r2 = top_y + 2 * (ch + gy)
    # Col 0..1 combined wide card for Cloud Arch Cliff!
    draw_dual_card(
        grid_x0, y_r2, cw * 2 + gx, ch,
        "12. 1-3 平滑水彩云门拱岩 cloud_arch_cliff_gris (高细分+披麻软皴)",
        load_rgba("cloud_arch_cliff_gris.png"),
        meta_str("cloud_arch_cliff_gris.png"),
    )
    row2_rest = [
        ("14. 1-4 瓦堆 1f_rubble", "pagoda_1f_rubble_blocker_gris.png"),
        ("15. 1-4 西残阶 2f_stairs", "pagoda_2f_west_stairs_ruin_gris.png"),
        ("16. 1-4 东石廊 2f_dawn", "pagoda_2f_east_gallery_dawn_gris.png"),
        ("17. 朱砂篆印 ink_seal", "ink_seal_cinnabar_gris.png"),
    ]
    for idx, (title, fn) in enumerate(row2_rest):
        c_i = idx + 2
        draw_dual_card(grid_x0 + c_i * (cw + gx), y_r2, cw, ch, title, load_rgba(fn), meta_str(fn))

    rgb_sheet = sheet.convert("RGB")
    for q in (88, 84, 80, 76, 72, 68, 64, 60):
        rgb_sheet.save(DIAG_PATH, format="JPEG", quality=q, optimize=True, subsampling=2)
        sz_kb = os.path.getsize(DIAG_PATH) / 1024.0
        if sz_kb < 216.0:
            print(f"  [DIAG SAVED] {DIAG_PATH} ({W}x{H}) q={q}, size={sz_kb:.1f} KB (< 220 KB PASS!)")
            break


def main() -> None:
    parser = argparse.ArgumentParser(description="Blender 5.3 Cycles OPTIX + Freestyle GRIS v2 Ruins Renderer")
    parser.add_argument("--only", type=str, default="", help="Comma-separated asset keys to render (default: all 17)")
    args = parser.parse_args()

    selected = [k.strip() for k in args.only.split(",") if k.strip()] if args.only else list(ALL_ASSET_KEYS)
    for k in selected:
        if k not in POST_CONFIG:
            raise ValueError(f"Unknown asset key: {k}")

    os.makedirs(OUT_DIR, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="sv_gris_ruins_blender_") as tmp_dir:
        script_path = os.path.join(tmp_dir, "_inner_gris_v2_ruins.py")
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(BLENDER_INNER_SCRIPT)

        cmd = [BLENDER_EXE, "--background", "--python", script_path, "--", tmp_dir, ",".join(selected)]
        print(f"[1/3] Running headless Blender 5.3 Cycles OPTIX + Freestyle for {len(selected)} asset(s)...")
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if proc.returncode != 0 or "BLENDER_GRIS_V2_RUINS_DONE" not in proc.stdout:
            print(proc.stdout[-4000:])
            print(proc.stderr[-4000:], file=sys.stderr)
            raise RuntimeError(f"Blender 5.3 failed with exit code {proc.returncode}")

        for line in proc.stdout.splitlines():
            if line.startswith("RENDERED:"):
                print("  " + line)

        print("[2/3] Post-grading Xuan watercolor paper tooth, zero-dark floor & soft mist dissolves...")
        for key in selected:
            raw_p = os.path.join(tmp_dir, f"{key}_raw.png")
            out_p = os.path.join(OUT_DIR, f"{key}.png")
            bm_ratio, mist_lift, p_str, is_cin = POST_CONFIG[key]
            if is_cin:
                post_grade_cinnabar_seal(raw_p, out_p)
            else:
                post_grade_watercolor_sprite(raw_p, out_p, bottom_mist_ratio=bm_ratio, mist_lift=mist_lift, paper_strength=p_str)

    print("[3/3] Auditing all 17 RGBA assets & exporting dual-background diagnostic sheet...")
    stats: dict[str, dict[str, float]] = {}
    for key in ALL_ASSET_KEYS:
        fn = f"{key}.png"
        if os.path.exists(os.path.join(OUT_DIR, fn)):
            stats[fn] = audit_asset(fn)
    check_cloud_arch_alignment()
    export_diagnostic_sheet(stats)
    print("ALL GRIS V2 RUINS BLENDER ASSETS COMPLETE!")


if __name__ == "__main__":
    main()
