#!/usr/bin/env python3
"""
Blender 5.3 Cycles + Freestyle 《GRIS》× 北宋淡墨素白 Core 2D Hero Assets Pipeline
(`tools/render_gris_v2_hero_assets.py`)

Produces 7 museum-grade transparent RGBA PNG assets + 1 binary mask in
`assets/ch1_2d/gris_v2/` plus a <240KB diagnostic contact sheet in
`shots/_diag_gris_v2_hero_assets.jpg`:

1. `pagoda_white_tilted.png` (832x1248 RGBA)
   - Precision border flood-fill + anti-halo white-background decontamination cutout
     of the reference hand-painted 6-story leaning Song stone pagoda, preserving 100%
     of interior pale stone walls, with delicate cloud-mist dissolve at the base.
2. `arch_bridge_white_intact.png` (1440x520 RGBA)
3. `arch_bridge_white_ruined.png` (1440x520 RGBA, 1:1 pixel-locked with intact)
4. `gate_1_4_prosperous.png` (560x760 RGBA)
5. `gate_1_4_ruined.png` (560x760 RGBA, 1:1 pixel-locked with prosperous)
6. `cloud_arch_cliff_gris.png` (1440x760 RGBA) + `cloud_arch_mask_gris.png` (1440x760 L)
7. `pavilion_gris_pale.png` (640x680 RGBA)

Strictly headless (`blender.exe --background --python ...`), zero visible windows.
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile
from collections import deque

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "gris_v2")
XUAN_TILE_PATH = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "xuan_paper_tile.png")
DIAG_SHEET_PATH = os.path.join(PROJECT_ROOT, "shots", "_diag_gris_v2_hero_assets.jpg")
PAGODA_SRC_JPG = (
    r"C:\Users\Administrator\AppData\Roaming\orca\agy-sessions"
    r"\8b641f526d1ef13eee57ff9cd30930fc\brain\71fb31ff-a44b-417a-b276-8b5b3bfc676d"
    r"\song_leaning_pagoda_sprite_left_1798224884656.jpg"
)


# ==============================================================================
# 1. Precision Pagoda Cutout (Border Flood-Fill + White Decontamination + Mist)
# ==============================================================================
def extract_pagoda_rgba(src_path: str, out_path: str) -> tuple[int, int]:
    """
    Extract the hand-painted 6-story leaning Song pagoda from its pure #FFFFFF
    background WITHOUT punching any holes into its pale #EFEFE9 stone walls:
    - Border-seeded flood-fill identifies exterior pure-white background.
    - Also checks tiny pure-white (#FCFCFC+) sky triangles inside the bottom arch
      legs ONLY below y > 0.80*H and only if truly near-pure white (minRGB >= 251).
    - Exact linear white-background color decontamination on the 2.5px boundary halo
      eliminates any white JPEG fringe on both warm Xuan paper and dark twilight sky.
    - Delicate cloud-mist dissolve over the bottom ~8% base plinth.
    """
    im = Image.open(src_path).convert("RGB")
    rgb = np.array(im, dtype=np.float32)
    h, w, _ = rgb.shape

    # Background criterion for exterior flood-fill: bright neutral white
    min_c = rgb.min(axis=2)
    max_c = rgb.max(axis=2)
    sat = max_c - min_c
    is_bg_cand = (min_c >= 242.0) & (sat <= 12.0)

    # 4-connected flood-fill strictly seeded from image borders (never enters closed walls!)
    bg = np.zeros((h, w), dtype=np.uint8)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if is_bg_cand[0, x] and not bg[0, x]:
            bg[0, x] = 1
            q.append((0, x))
        if is_bg_cand[h - 1, x] and not bg[h - 1, x]:
            bg[h - 1, x] = 1
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg[y, 0]:
            bg[y, 0] = 1
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg[y, w - 1]:
            bg[y, w - 1] = 1
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        if cy > 0 and not bg[cy - 1, cx] and is_bg_cand[cy - 1, cx]:
            bg[cy - 1, cx] = 1
            q.append((cy - 1, cx))
        if cy + 1 < h and not bg[cy + 1, cx] and is_bg_cand[cy + 1, cx]:
            bg[cy + 1, cx] = 1
            q.append((cy + 1, cx))
        if cx > 0 and not bg[cy, cx - 1] and is_bg_cand[cy, cx - 1]:
            bg[cy, cx - 1] = 1
            q.append((cy, cx - 1))
        if cx + 1 < w and not bg[cy, cx + 1] and is_bg_cand[cy, cx + 1]:
            bg[cy, cx + 1] = 1
            q.append((cy, cx + 1))

    # Also check enclosed pure-white see-through sky gaps strictly in the bottom arch legs (y > 82% H)
    # where minRGB >= 251 and sat <= 5 and connected component area >= 45 px (skips tiny highlights).
    pure_white_lower = ((min_c >= 251.0) & (sat <= 5.0) & (bg == 0)).astype(np.uint8)
    pure_white_lower[: int(h * 0.82), :] = 0
    num_lbl, lbl_img, stats, _ = cv2.connectedComponentsWithStats(pure_white_lower, connectivity=4)
    for lid in range(1, num_lbl):
        area = int(stats[lid, cv2.CC_STAT_AREA])
        # Only open genuinely large sky-gaps inside the left/right base arches
        if area >= 80:
            # Expand 1px into near-white neighbors of this arch sky hole
            hole = (lbl_img == lid).astype(np.uint8)
            hole_dil = cv2.dilate(hole, np.ones((3, 3), np.uint8), iterations=1)
            bg[(hole_dil > 0) & is_bg_cand] = 1

    fg_hard = (bg == 0).astype(np.uint8)

    # Anti-halo white-background decontamination on the 2-pixel transition zone!
    # Interior core (eroded by 2px) is guaranteed 100% pure foreground color.
    k3 = np.ones((3, 3), np.uint8)
    core = cv2.erode(fg_hard, k3, iterations=2)
    outer_band = cv2.dilate(fg_hard, k3, iterations=1)
    halo = (outer_band > 0) & (core == 0)

    # Estimate true unblended foreground color C_fg at halo pixels by nearest core pixel
    _, nearest_idx = cv2.distanceTransformWithLabels(1 - core, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    # Build lookup from core pixels using OpenCV nearest-neighbor propagation via iterative dilation
    fg_est = rgb.copy()
    known = core.copy()
    for _ in range(5):
        if not np.any(halo & (known == 0)):
            break
        dil_known = cv2.dilate(known, k3, iterations=1)
        newly = (dil_known > 0) & (known == 0)
        # Average of known 3x3 neighbors
        k_f = known.astype(np.float32)
        denom = cv2.blur(k_f, (3, 3)) * 9.0
        for c in range(3):
            num = cv2.blur(fg_est[:, :, c] * k_f, (3, 3)) * 9.0
            fg_est[:, :, c] = np.where(newly, num / np.maximum(denom, 1e-4), fg_est[:, :, c])
        known[newly] = 1

    # Solve C_obs = alpha * C_fg + (1 - alpha) * 255 => alpha = (255 - C_obs) / (255 - C_fg)
    alpha = fg_hard.astype(np.float32)
    denom_c = np.maximum(255.0 - fg_est, 18.0)
    # Weighted channel estimate using the strongest non-white channel (usually ink line)
    est_a = np.max((255.0 - rgb) / denom_c, axis=2)
    est_a = np.clip(est_a, 0.0, 1.0)
    # Smoothly tighten outer background pixels that are pure white to 0
    white_dist = np.linalg.norm(255.0 - rgb, axis=2)
    est_a = np.where(white_dist < 4.5, 0.0, est_a)

    # Apply solved alpha & decontaminated foreground RGB strictly on the 2px boundary band
    alpha = np.where(halo, est_a, alpha)
    # Ensure core remains 100% opaque (never punches through white walls!)
    alpha = np.where(core > 0, 1.0, alpha)
    # Gentle 0.5px anti-alias smoothing only on the outer silhouette alpha
    alpha_blur = cv2.GaussianBlur(alpha, (3, 3), 0.55)
    alpha = np.where(core > 0, 1.0, np.where(outer_band > 0, alpha_blur, 0.0))

    # Replace RGB in semi-transparent halo with clean un-whited foreground ink/stone color
    clean_rgb = np.where(halo[:, :, None] & (alpha[:, :, None] < 0.96), fg_est, rgb)

    # Subtle bottom cloud-mist fade along the lowest ~7.5% of the pagoda plinth
    ys_fg = np.where(core > 0)[0]
    y_bot = float(ys_fg.max()) if len(ys_fg) else float(h - 1)
    y_top = float(ys_fg.min()) if len(ys_fg) else 0.0
    pagoda_h = max(1.0, y_bot - y_top)
    yy = np.arange(h, dtype=np.float32)[:, None]
    # Gentle upward feather starting right at y_bot over ~6.5% of pagoda height
    mist_zone = np.clip((y_bot + 2.0 - yy) / (pagoda_h * 0.068), 0.0, 1.0)
    mist_curve = mist_zone ** 1.15
    # Slight mist brightening at the very bottom foot (keeps top 93% 100% untouched!)
    mist_col = np.array([239.0, 240.0, 234.0], dtype=np.float32)[None, None, :]
    veil = (1.0 - mist_curve) * 0.42
    clean_rgb = clean_rgb * (1.0 - veil[:, :, None]) + mist_col * veil[:, :, None]
    alpha = alpha * (0.04 + 0.96 * mist_curve)
    # Force pure bottom fade to 0 right below y_bot
    alpha = np.where(yy > y_bot + 1.0, 0.0, alpha)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(clean_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(out_path)
    return w, h


# ==============================================================================
# 2. Headless Blender 5.3 Cycles + Freestyle Renderer Script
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


def srgb_to_lin(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_lin(hstr):
    hstr = hstr.lstrip("#")
    r = int(hstr[0:2], 16) / 255.0
    g = int(hstr[2:4], 16) / 255.0
    b = int(hstr[4:6], 16) / 255.0
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def hex_lin3(hstr):
    c = hex_lin(hstr)
    return (c[0], c[1], c[2])


def init_scene(res_x: int, res_y: int, use_freestyle: bool = True, line_thick: float = 1.20, crease_deg: float = 130.0):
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

    scn.cycles.samples = 48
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

    # Standard view transform keeps watercolor alabaster whites crisp & true to hex palette!
    scn.view_settings.view_transform = "Standard"
    scn.view_settings.look = "None"
    scn.view_settings.exposure = 0.0
    scn.view_settings.gamma = 1.0

    # High-key airy watercolor daylight world (matches reference pagoda luminosity!)
    world = bpy.data.worlds.new("GrisSongWorld")
    scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = hex_lin("#EEF0EC")
    bg.inputs["Strength"].default_value = 0.92

    # Top-left-front soft watercolor key sun (identical direction to reference pagoda!)
    sun_key = bpy.data.lights.new("KeySun", type="SUN")
    sun_key.energy = 1.45
    sun_key.angle = math.radians(26.0)
    sun_key.color = (1.0, 0.992, 0.968)
    o_key = bpy.data.objects.new("KeySun", sun_key)
    scn.collection.objects.link(o_key)
    o_key.rotation_euler = Euler((math.radians(42.0), math.radians(-22.0), math.radians(-30.0)), "XYZ")

    # Cool celadon-mist right-side fill so shaded planes stay luminous cool jade-grey (#C8D2D0)!
    sun_fill = bpy.data.lights.new("CoolFill", type="SUN")
    sun_fill.energy = 0.52
    sun_fill.angle = math.radians(52.0)
    sun_fill.color = (0.85, 0.93, 0.95)
    o_fill = bpy.data.objects.new("CoolFill", sun_fill)
    scn.collection.objects.link(o_fill)
    o_fill.rotation_euler = Euler((math.radians(68.0), math.radians(28.0), math.radians(38.0)), "XYZ")

    # Gentle frontal-upward cloud bounce so under-eaves and arch vaults never go black!
    sun_bounce = bpy.data.lights.new("CloudBounce", type="SUN")
    sun_bounce.energy = 0.34
    sun_bounce.angle = math.radians(65.0)
    sun_bounce.color = (0.92, 0.95, 0.94)
    o_bounce = bpy.data.objects.new("CloudBounce", sun_bounce)
    scn.collection.objects.link(o_bounce)
    o_bounce.rotation_euler = Euler((math.radians(118.0), 0.0, math.radians(-8.0)), "XYZ")

    # Freestyle: delicate hand-inked architectural pen lines (#445256, thin & refined!)
    scn.render.use_freestyle = use_freestyle
    if use_freestyle:
        scn.render.line_thickness_mode = "ABSOLUTE"
        scn.render.line_thickness = 1.0
        fs = bpy.context.view_layer.freestyle_settings
        fs.crease_angle = math.radians(crease_deg)
        for ls in list(fs.linesets):
            fs.linesets.remove(ls)

        # Primary contour + crease + architectural edge marks
        ls_main = fs.linesets.new("SongInkMain")
        ls_main.select_silhouette = True
        ls_main.select_border = True
        ls_main.select_crease = True
        ls_main.select_external_contour = True
        ls_main.select_edge_mark = True
        ls_main.select_material_boundary = True
        st = ls_main.linestyle
        st.color = hex_lin3("#445256")
        st.alpha = 0.80
        st.thickness = line_thick
        st.thickness_position = "CENTER"
        st.caps = "ROUND"
        mod = st.thickness_modifiers.new("HandTremor", "NOISE")
        mod.amplitude = line_thick * 0.22
        mod.period = 48.0
        mod.blend = "MIX"
        mod.influence = 0.45

    return scn


def add_ortho_camera(scn, loc, rot_deg, ortho_scale):
    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    scn.collection.objects.link(cam_obj)
    cam_obj.location = Vector(loc)
    cam_obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    scn.camera = cam_obj
    return cam_obj


# ==============================================================================
# Unified GRIS × Northern Song Watercolor Materials (Calibrated to Pagoda!)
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
    bump_strength: float = 0.035,
    pointiness_mix: float = 0.0,
    z_grad_light: bool = False,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.94
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # Macro organic watercolor wash blotches (matches the pagoda's warm/cool paper washes!)
    n_wash1 = nt.nodes.new("ShaderNodeTexNoise")
    n_wash1.inputs["Scale"].default_value = wash_scale
    n_wash1.inputs["Detail"].default_value = 4.5
    n_wash1.inputs["Roughness"].default_value = 0.62
    n_wash1.inputs["Distortion"].default_value = 0.55
    nt.links.new(geom.outputs["Position"], n_wash1.inputs["Vector"])

    n_wash2 = nt.nodes.new("ShaderNodeTexNoise")
    n_wash2.inputs["Scale"].default_value = wash_scale * 2.3
    n_wash2.inputs["Detail"].default_value = 5.0
    n_wash2.inputs["Roughness"].default_value = 0.58
    n_wash2.inputs["Distortion"].default_value = 0.35
    nt.links.new(geom.outputs["Position"], n_wash2.inputs["Vector"])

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
    cur_col = mix_w.outputs["Result"]

    # Optional upward-normal highlight boost (for sunlit stone arch top & ridges!)
    if z_grad_light:
        sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
        mr_z = nt.nodes.new("ShaderNodeMapRange")
        mr_z.inputs["From Min"].default_value = -0.35
        mr_z.inputs["From Max"].default_value = 0.65
        mr_z.inputs["To Min"].default_value = 0.0
        mr_z.inputs["To Max"].default_value = 1.0
        nt.links.new(sep_n.outputs["Z"], mr_z.inputs["Value"])

        ramp_z = nt.nodes.new("ShaderNodeValToRGB")
        ramp_z.color_ramp.elements[0].position = 0.0
        ramp_z.color_ramp.elements[0].color = hex_lin("#869598")  # Soft cool arch vault underside
        e_mid = ramp_z.color_ramp.elements.new(0.50)
        e_mid.color = hex_lin(hex_cool_wash)
        ramp_z.color_ramp.elements[2].position = 0.92
        ramp_z.color_ramp.elements[2].color = hex_lin("#F3F3EC")  # Luminous walkable sunlit ridge
        nt.links.new(mr_z.outputs["Result"], ramp_z.inputs["Fac"])

        mix_z = nt.nodes.new("ShaderNodeMix")
        mix_z.data_type = "RGBA"
        mix_z.blend_type = "MIX"
        mix_z.inputs["Factor"].default_value = 0.58
        nt.links.new(cur_col, mix_z.inputs["A"])
        nt.links.new(ramp_z.outputs["Color"], mix_z.inputs["B"])
        cur_col = mix_z.outputs["Result"]

    # Optional Pointiness ridge/crevice modulation (great for cliff rock planes!)
    if pointiness_mix > 0.0:
        ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
        ramp_pt.color_ramp.elements[0].position = 0.45
        ramp_pt.color_ramp.elements[0].color = hex_lin(hex_ao)
        ramp_pt.color_ramp.elements[1].position = 0.56
        ramp_pt.color_ramp.elements[1].color = hex_lin("#F4F4EE")
        nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

        mix_pt = nt.nodes.new("ShaderNodeMix")
        mix_pt.data_type = "RGBA"
        mix_pt.blend_type = "MULTIPLY"
        mix_pt.inputs["Factor"].default_value = pointiness_mix
        nt.links.new(cur_col, mix_pt.inputs["A"])
        nt.links.new(ramp_pt.outputs["Color"], mix_pt.inputs["B"])
        cur_col = mix_pt.outputs["Result"]

    # Ambient Occlusion watercolor pooling in crevices & moldings
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist
    ramp_ao = nt.nodes.new("ShaderNodeValToRGB")
    ramp_ao.color_ramp.elements[0].position = 0.15
    ramp_ao.color_ramp.elements[0].color = hex_lin(hex_ao)
    ramp_ao.color_ramp.elements[1].position = 0.92
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ramp_ao.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = ao_strength
    nt.links.new(cur_col, mix_ao.inputs["A"])
    nt.links.new(ramp_ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    # Delicate cold-press paper / limestone micro-grain bump
    n_grain = nt.nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = 16.0
    n_grain.inputs["Detail"].default_value = 6.0
    n_grain.inputs["Roughness"].default_value = 0.7
    nt.links.new(geom.outputs["Position"], n_grain.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(n_grain.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_palette():
    return {
        # Sunlit warm-alabaster Song limestone (calibrated directly to pagoda #ECEADE / #D3D2CD)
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
        # Slightly warmer ivory carved trim, lintels, reliefs, balustrades
        "carved": make_watercolor_material(
            "GrisCarvedStone",
            hex_light="#EEECE3",
            hex_warm_wash="#DED7C8",
            hex_cool_wash="#CDD6D4",
            hex_ao="#8C999B",
            wash_scale=0.95,
            ao_dist=0.45,
            ao_strength=0.42,
            bump_strength=0.035,
        ),
        # Pale celadon-slate Song roof tiles (calibrated directly to pagoda median roof [129,141,142]!)
        "roof": make_watercolor_material(
            "GrisCeladonRoof",
            hex_light="#A8B8B8",
            hex_warm_wash="#96A7A8",
            hex_cool_wash="#7D9193",
            hex_ao="#5D6F72",
            wash_scale=1.15,
            ao_dist=0.40,
            ao_strength=0.45,
            bump_strength=0.04,
        ),
        # Soft recessed slate (doorway jambs, recessed panels, deep vaults - NEVER pure black!)
        "recess": make_watercolor_material(
            "GrisRecessSlate",
            hex_light="#9AA6A8",
            hex_warm_wash="#879396",
            hex_cool_wash="#748285",
            hex_ao="#5D6B6E",
            wash_scale=1.1,
            ao_dist=0.50,
            ao_strength=0.32,
            bump_strength=0.02,
        ),
        # Fractured fresh-broken inner stone edges (pale chalky ivory)
        "fracture": make_watercolor_material(
            "GrisFractureStone",
            hex_light="#EAE8DF",
            hex_warm_wash="#D8D2C5",
            hex_cool_wash="#C4CDCD",
            hex_ao="#8B989A",
            wash_scale=1.6,
            ao_dist=0.35,
            ao_strength=0.42,
            bump_strength=0.06,
        ),
        # Airy Northern Song natural pierced limestone arch cliff (Panel 3 Cloud-Gate Cliff!)
        "cliff": make_watercolor_material(
            "GrisCloudCliff",
            hex_light="#ECEAE2",
            hex_warm_wash="#DBD8CC",
            hex_cool_wash="#C5D0CF",
            hex_ao="#7F9093",
            wash_scale=0.45,
            ao_dist=1.15,
            ao_strength=0.46,
            bump_strength=0.05,
            pointiness_mix=0.28,
            z_grad_light=True,
        ),
    }


def make_flat_mask_material():
    mat = bpy.data.materials.new("FlatSolidMask")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def create_obj_from_bmesh(scn, name: str, bm: bmesh.types.BMesh, mat, smooth_angle_deg: float = 35.0, mark_sharp_freestyle: bool = False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    # Auto-smooth style shading via edge sharpness
    mesh.polygons.foreach_set("use_smooth", [False] * len(mesh.polygons))
    if smooth_angle_deg > 0.0:
        # Smooth faces where dihedral angle < smooth_angle_deg
        bm2 = bmesh.new()
        bm2.from_mesh(mesh)
        bm2.edges.ensure_lookup_table()
        thresh = math.radians(smooth_angle_deg)
        fs_edges = []
        for idx, e in enumerate(bm2.edges):
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle(0.0)
                if ang < thresh:
                    e.smooth = True
                else:
                    e.smooth = False
                    if mark_sharp_freestyle:
                        fs_edges.append(idx)
            else:
                e.smooth = False
        for f in bm2.faces:
            f.smooth = all(e.smooth for e in f.edges)
        bm2.to_mesh(mesh)
        bm2.free()
        if mark_sharp_freestyle and fs_edges:
            attr = mesh.attributes.new("freestyle_edge", "BOOLEAN", "EDGE")
            vals = [False] * len(mesh.edges)
            for i in fs_edges:
                vals[i] = True
            attr.data.foreach_set("value", vals)

    obj = bpy.data.objects.new(name, mesh)
    scn.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def add_box(bm, center, size, rot_euler=(0.0, 0.0, 0.0)):
    sx, sy, sz = size
    mat = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_prism(bm, pts_2d_xz, y0, y1):
    """Extrude a closed 2D polygon in (x, z) along Y from y0 to y1."""
    n = len(pts_2d_xz)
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


def add_jagged_pillar_segment(bm, cx, cy, w, d, z_bot_l, z_bot_r, z_top_l, z_top_r, mid_jags_top=None, mid_jags_bot=None):
    """Build a crisp stone pillar segment with angled/jagged chiseled fracture ends."""
    hx, hy = w * 0.5, d * 0.5
    pts = []
    # Bottom edge from left to right
    pts.append((cx - hx, z_bot_l))
    if mid_jags_bot:
        for frac, dz in mid_jags_bot:
            pts.append((cx - hx + w * frac, z_bot_l + (z_bot_r - z_bot_l) * frac + dz))
    pts.append((cx + hx, z_bot_r))
    # Top edge from right to left
    pts.append((cx + hx, z_top_r))
    if mid_jags_top:
        for frac, dz in reversed(mid_jags_top):
            pts.append((cx - hx + w * frac, z_top_l + (z_top_r - z_top_l) * frac + dz))
    pts.append((cx - hx, z_top_l))
    add_prism(bm, pts, cy - hy, cy + hy)


def add_faceted_rock_chunk(bm, center, scale_xyz, seed: int, detail: int = 1):
    rng = random.Random(seed)
    res = bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)
    verts = res["verts"]
    rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ").to_matrix()
    sx, sy, sz = scale_xyz
    for v in verts:
        p = v.co.copy()
        n1 = math.sin(p.x * 3.1 + seed) * math.cos(p.z * 2.7 - seed * 0.5)
        n2 = math.cos(p.y * 4.2 + p.x * 2.1 + seed * 1.3)
        f = 0.84 + 0.20 * n1 + 0.12 * n2
        p = Vector((p.x * sx * f, p.y * sy * f, p.z * sz * f))
        p = rot @ p + Vector(center)
        v.co = p


def add_song_rock_slab(bm, center, size_xyz, rot_deg=(0.0, 0.0, 0.0), taper_top=0.82, skew_x=0.0, seed: int = 0):
    """Sculpt a bold, clean Northern Song angular limestone crag slab (beveled faceted prism)."""
    rng = random.Random(seed)
    sx, sy, sz = size_xyz
    # Create an 8-vertex tapered irregular limestone slab, then bevel its edges for crisp Song facets!
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    raw_pts = [
        (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
        (-hx * taper_top + skew_x, -hy * 0.88, hz),
        (hx * taper_top + skew_x, -hy * 0.88, hz),
        (hx * taper_top + skew_x, hy * 0.88, hz),
        (-hx * taper_top + skew_x, hy * 0.88, hz),
    ]
    rot = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
    ctr = Vector(center)
    vs = []
    for (x, y, z) in raw_pts:
        jx = rng.uniform(-0.08, 0.08) * sx
        jy = rng.uniform(-0.06, 0.06) * sy
        jz = rng.uniform(-0.07, 0.07) * sz
        p = rot @ Vector((x + jx, y + jy, z + jz)) + ctr
        vs.append(bm.verts.new(p))
    faces_idx = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    new_faces = []
    for fi in faces_idx:
        new_faces.append(bm.faces.new([vs[i] for i in fi]))
    # Subtle bevel on edges so light catches clean architectural-mineral rock planes!
    edges = list({e for f in new_faces for e in f.edges})
    bmesh.ops.bevel(bm, geom=edges, offset=min(sx, sy, sz) * 0.14, segments=1, affect="EDGES", clamp_overlap=True)


# ==============================================================================
# Asset 2 & 3: White Flying Arch Bridge (Intact & Ruined — 1:1 Pixel-Locked!)
# ==============================================================================
def bridge_deck_z(x: float) -> float:
    """Graceful walkable Song flying-arch deck curve across x in [-6.8, +6.8]."""
    t = abs(x) / 6.8
    # Smooth gentle arch cresting at z = +1.08 at x=0, curving gracefully down to z = +0.26 at abutments
    return 0.26 + 0.82 * math.exp(-((x / 3.95) ** 2) * 1.15)


def bridge_arch_z(x: float) -> float:
    """Wide, lofty central semicircular/segmental arch soffit across x in [-3.55, +3.55]."""
    R = 3.65
    if abs(x) >= 3.55:
        return -2.4
    # Segmental ellipse rising cleanly from z=-1.85 at piers to z=+0.56 at crown
    u = x / 3.55
    return -1.88 + 2.44 * math.sqrt(max(0.0, 1.0 - u * u))


def build_arch_bridge(scn, mats, ruined: bool = False):
    """
    Build the slender Northern Song white stone single-arch flying bridge.
    When `ruined=True`, keeps everything outside `|x| > 2.35` 100.0% vertex-identical
    to `ruined=False`, and collapses the central span into a dramatic open gap with
    jagged broken masonry and floating white stone shards!
    """
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_vault = bmesh.new()
    bm_frac = bmesh.new()

    bridge_depth = 0.86
    y0, y1 = -bridge_depth * 0.5, bridge_depth * 0.5

    # --- A. Flanking Left & Right Colonnade Approach Viaducts (|x| in [3.55, 6.75]) ---
    # 100% IDENTICAL between intact and ruined!
    for side in (-1.0, 1.0):
        # 2 graceful tall arched approach bays per side matching concept art!
        bay_centers = [side * 4.55, side * 5.95]
        bay_half_w = 0.46
        bay_top_z = 0.14

        # Pier pillars flanking the approach bays (extend deep past bottom frame for silky cloud-mist dissolve!)
        pier_xs = [side * 3.82, side * 5.25, side * 6.62]
        pier_ws = [0.54, 0.42, 0.40]
        pier_bot_z = -3.45
        for px, pw in zip(pier_xs, pier_ws):
            dz = bridge_deck_z(px)
            add_box(bm_stone, (px, 0.0, (dz + pier_bot_z) * 0.5), (pw, bridge_depth * 0.94, dz - pier_bot_z))
            add_box(bm_carved, (px, 0.0, bay_top_z - 0.18), (pw + 0.12, bridge_depth * 1.06, 0.11))
            if abs(px) < 4.0:
                add_box(bm_carved, (px, y0 - 0.03, (dz + pier_bot_z) * 0.5), (pw * 0.52, 0.08, dz - pier_bot_z))

        # Approach spandrel wall as ONE clean continuous polygon per bay (zero vertical stripe seams!)
        for bc in bay_centers:
            n_seg = 14
            poly = []
            for i in range(n_seg + 1):
                a = math.pi * (i / n_seg)
                xa = bc - bay_half_w * math.cos(a)
                za = (bay_top_z - 0.30) + bay_half_w * math.sin(a)
                poly.append((xa, za))
            # Top edge along deck back from right to left
            for i in range(n_seg, -1, -1):
                a = math.pi * (i / n_seg)
                xa = bc - bay_half_w * math.cos(a)
                poly.append((xa, bridge_deck_z(xa) - 0.08))
            add_prism(bm_stone, poly, y0, y1)

            # Sculpted arch ring trim around each small approach arch
            for i in range(n_seg):
                a0 = math.pi * (i / n_seg)
                a1 = math.pi * ((i + 1) / n_seg)
                xa = bc - bay_half_w * math.cos(a0)
                xb = bc - bay_half_w * math.cos(a1)
                za = (bay_top_z - 0.30) + bay_half_w * math.sin(a0)
                zb = (bay_top_z - 0.30) + bay_half_w * math.sin(a1)
                r_out = bay_half_w + 0.11
                xo0 = bc - r_out * math.cos(a0)
                xo1 = bc - r_out * math.cos(a1)
                zo0 = (bay_top_z - 0.30) + r_out * math.sin(a0)
                zo1 = (bay_top_z - 0.30) + r_out * math.sin(a1)
                add_prism(bm_carved, [(xa, za), (xb, zb), (xo1, zo1), (xo0, zo0)], y0 - 0.04, y0 + 0.06)

        # Continuous outer approach deck coping & handrail (|x| from 3.58 to 6.80)
        n_app = 14
        xs_app = [side * (3.58 + (6.80 - 3.58) * i / n_app) for i in range(n_app + 1)]
        if side < 0:
            xs_app = list(reversed(xs_app))
        # Single continuous deck coping ribbon & top/bottom balustrade rails!
        poly_deck = [(x, bridge_deck_z(x) - 0.11) for x in xs_app] + [(x, bridge_deck_z(x) + 0.04) for x in reversed(xs_app)]
        add_prism(bm_carved, poly_deck, y0 - 0.09, y1 + 0.09)
        rh = 0.34
        poly_rtop = [(x, bridge_deck_z(x) + rh - 0.045) for x in xs_app] + [(x, bridge_deck_z(x) + rh) for x in reversed(xs_app)]
        add_prism(bm_carved, poly_rtop, y0 - 0.05, y0 + 0.03)
        poly_rbot = [(x, bridge_deck_z(x) + 0.05) for x in xs_app] + [(x, bridge_deck_z(x) + 0.09) for x in reversed(xs_app)]
        add_prism(bm_carved, poly_rbot, y0 - 0.04, y0 + 0.02)

        # Approach balustrade posts (100% identical!)
        for k in range(7):
            px = side * (3.80 + k * 0.48)
            pz = bridge_deck_z(px)
            add_box(bm_carved, (px, y0 - 0.01, pz + 0.20), (0.065, 0.075, 0.34))
            add_box(bm_carved, (px, y0 - 0.01, pz + 0.39), (0.088, 0.095, 0.055))
            if k < 6:
                for sub in (0.16, 0.32):
                    bx = px + side * sub
                    bz = bridge_deck_z(bx)
                    add_box(bm_stone, (bx, y0 - 0.01, bz + 0.19), (0.028, 0.035, 0.24))

    # --- B. Main Grand Central Arch Span (x in [-3.58, +3.58]) ---
    # Continuous smooth stone spandrel polygons (zero vertical CG stripe lines!)
    # Intact = 1 full span [-3.58, +3.58]; Ruined = left [-3.58, -2.22] & right [+2.22, +3.58] with stepped broken ends!
    collapse_l, collapse_r = -2.22, 2.22

    def add_spandrel_span(xa_end, xb_end, jagged_right=False, jagged_left=False):
        n_s = max(10, int((xb_end - xa_end) * 8))
        xs_s = [xa_end + (xb_end - xa_end) * (i / n_s) for i in range(n_s + 1)]
        poly_sp = [(x, bridge_arch_z(x)) for x in xs_s]
        if jagged_right:
            # Stepped masonry fracture along right edge of left stump!
            z_a = bridge_arch_z(xb_end)
            z_d = bridge_deck_z(xb_end) - 0.08
            poly_sp.extend([
                (xb_end + 0.22, z_a + 0.18),
                (xb_end + 0.08, z_a + (z_d - z_a) * 0.46),
                (xb_end + 0.28, z_a + (z_d - z_a) * 0.68),
                (xb_end + 0.12, z_d),
            ])
        for x in reversed(xs_s):
            poly_sp.append((x, bridge_deck_z(x) - 0.08))
        if jagged_left:
            # Stepped masonry fracture along left edge of right stump!
            z_a = bridge_arch_z(xa_end)
            z_d = bridge_deck_z(xa_end) - 0.08
            poly_sp.extend([
                (xa_end - 0.14, z_d),
                (xa_end - 0.30, z_a + (z_d - z_a) * 0.64),
                (xa_end - 0.09, z_a + (z_d - z_a) * 0.38),
                (xa_end - 0.22, z_a + 0.16),
            ])
        add_prism(bm_stone, poly_sp, y0, y1)

        # Continuous inner shaded arch vault soffit ribbon
        poly_v = [(x, bridge_arch_z(x)) for x in xs_s] + [(x, bridge_arch_z(x) + 0.08) for x in reversed(xs_s)]
        add_prism(bm_vault, poly_v, y0 + 0.04, y1 - 0.04)

        # Continuous deck coping slab & balustrade rails (zero vertical stripe lines!)
        poly_d = [(x, bridge_deck_z(x) - 0.11) for x in xs_s] + [(x, bridge_deck_z(x) + 0.04) for x in reversed(xs_s)]
        add_prism(bm_carved, poly_d, y0 - 0.09, y1 + 0.09)
        rh = 0.34
        poly_rt = [(x, bridge_deck_z(x) + rh - 0.045) for x in xs_s] + [(x, bridge_deck_z(x) + rh) for x in reversed(xs_s)]
        add_prism(bm_carved, poly_rt, y0 - 0.05, y0 + 0.03)
        poly_rb = [(x, bridge_deck_z(x) + 0.05) for x in xs_s] + [(x, bridge_deck_z(x) + 0.09) for x in reversed(xs_s)]
        add_prism(bm_carved, poly_rb, y0 - 0.04, y0 + 0.02)
        poly_bk = [(x, bridge_deck_z(x) + rh - 0.04) for x in xs_s] + [(x, bridge_deck_z(x) + rh) for x in reversed(xs_s)]
        add_prism(bm_stone, poly_bk, y1 - 0.03, y1 + 0.03)

    if not ruined:
        add_spandrel_span(-3.58, 3.58)
    else:
        add_spandrel_span(-3.58, collapse_l, jagged_right=True)
        add_spandrel_span(collapse_r, 3.58, jagged_left=True)

    # Sculpted radial Arch Voussoir stones cleanly terminating right at the pier inner edges (|x| <= 3.36)!
    n_vous = 34
    vx_min, vx_max = -3.36, 3.36
    for i in range(n_vous):
        xa = vx_min + (vx_max - vx_min) * (i / n_vous)
        xb = vx_min + (vx_max - vx_min) * ((i + 1) / n_vous)
        xm = 0.5 * (xa + xb)
        if ruined and (collapse_l < xm < collapse_r):
            continue
        aza, azb = bridge_arch_z(xa), bridge_arch_z(xb)
        dx, dz = xb - xa, azb - aza
        seg_len = max(1e-4, math.hypot(dx, dz))
        nx, nz = -dz / seg_len, dx / seg_len
        v_thick = 0.165
        shrink = 0.055
        x0v, x1v = xa + dx * shrink, xb - dx * shrink
        z0v, z1v = aza + dz * shrink, azb - dz * shrink
        add_prism(
            bm_carved,
            [
                (x0v, z0v),
                (x1v, z1v),
                (x1v + nx * v_thick, z1v + nz * v_thick),
                (x0v + nx * v_thick, z0v + nz * v_thick),
            ],
            y0 - 0.045,
            y0 + 0.06,
        )

    # Balustrade posts & fine vertical balusters along the central arch span
    post_xs = [-3.32, -2.84, -2.36, -1.88, -1.40, -0.92, -0.44, 0.0, 0.44, 0.92, 1.40, 1.88, 2.36, 2.84, 3.32]
    for idx, px in enumerate(post_xs):
        if ruined and (collapse_l - 0.08 < px < collapse_r + 0.08):
            continue
        pz = bridge_deck_z(px)
        lean = 0.0
        if ruined and abs(abs(px) - 2.36) < 0.05:
            lean = -0.14 if px < 0 else 0.14
        add_box(bm_carved, (px, y0 - 0.01, pz + 0.20), (0.065, 0.075, 0.34), rot_euler=(0.0, lean, 0.0))
        add_box(bm_carved, (px + lean * 0.18, y0 - 0.01, pz + 0.39), (0.088, 0.095, 0.055), rot_euler=(0.0, lean, 0.0))
        if idx + 1 < len(post_xs):
            nxp = post_xs[idx + 1]
            if not (ruined and (collapse_l - 0.05 < 0.5 * (px + nxp) < collapse_r + 0.05)):
                for frac in (0.33, 0.67):
                    bx = px + (nxp - px) * frac
                    bz = bridge_deck_z(bx)
                    add_box(bm_stone, (bx, y0 - 0.01, bz + 0.19), (0.026, 0.032, 0.24))

    # --- C. Ruined Architectural Stone Debris Shards (Crisp Cut Ashlar Blocks + Slabs!) ---
    if ruined:
        for side, bx_edge in ((-1.0, collapse_l), (1.0, collapse_r)):
            az = bridge_arch_z(bx_edge)
            # Snapped hanging voussoir ashlar block tipping slightly off the fracture
            add_song_rock_slab(
                bm_carved,
                (bx_edge - side * 0.18, y0 + 0.04, az + 0.06),
                (0.30, 0.26, 0.18),
                rot_deg=(4.0, side * 24.0, 6.0),
                taper_top=0.88,
                seed=210 if side < 0 else 211,
            )

        # Clean carved stone ashlar blocks & fractured limestone slabs suspended gracefully across the gap
        debris_specs = [
            (-1.66, -0.04, 0.56, (0.30, 0.22, 0.15), (6, -18, 8), 301),
            (-1.26, 0.04, 0.16, (0.20, 0.16, 0.12), (-8, 22, -12), 302),
            (-1.54, -0.06, -0.26, (0.24, 0.18, 0.13), (5, -28, 10), 303),
            (-0.76, 0.02, -0.52, (0.16, 0.14, 0.10), (-10, 15, 18), 304),
            (-0.14, -0.04, -0.84, (0.22, 0.16, 0.11), (8, -14, -15), 305),
            (0.48, 0.05, -0.64, (0.15, 0.13, 0.09), (-6, 25, 12), 306),
            (1.16, -0.03, -0.18, (0.22, 0.18, 0.12), (9, 19, -8), 307),
            (1.62, 0.05, 0.44, (0.29, 0.21, 0.15), (-5, 22, -10), 308),
            (1.80, -0.05, -0.44, (0.18, 0.15, 0.11), (12, -20, 14), 309),
            (-0.92, 0.03, 0.72, (0.13, 0.11, 0.08), (-12, -16, 9), 310),
            (0.92, -0.02, 0.64, (0.14, 0.12, 0.09), (7, 14, -14), 311),
        ]
        for dx_c, dy_c, dz_c, sc, rot_d, sd in debris_specs:
            add_song_rock_slab(bm_frac, (dx_c, dy_c, dz_c), sc, rot_deg=rot_d, taper_top=0.84, seed=sd)

    create_obj_from_bmesh(scn, "BridgeStone", bm_stone, mats["stone"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "BridgeCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "BridgeVault", bm_vault, mats["recess"], smooth_angle_deg=35.0)
    if ruined:
        create_obj_from_bmesh(scn, "BridgeFracture", bm_frac, mats["fracture"], smooth_angle_deg=18.0)


# ==============================================================================
# Asset 4 & 5: Song White Stone Paifang Gate (Prosperous vs Ruined — 1:1 Locked!)
# ==============================================================================
def add_song_hip_gable_roof(bm_roof, bm_trim, center_xyz, span_x, depth_y, height_z, eave_lift=0.22, n_ribs=13):
    """Build an authentic concave Northern Song upturned hip-and-gable roof (歇山顶)."""
    cx, cy, cz = center_xyz
    nx, ny = 20, 12

    def roof_pt(u, v):
        # u in [-1, 1] along X, v in [-1, 1] along Y
        au, av = abs(u), abs(v)
        # Concave Song roof curve: steep near ridge, sweeping flat + upturned at eaves!
        # Hip taper near X ends
        ridge_half = 0.56
        hip_t = max(0.0, (au - ridge_half) / (1.0 - ridge_half))
        slope_dist = max(av, hip_t)
        # Concave catenary profile + upturned corner flare!
        z_curve = height_z * ((1.0 - slope_dist) ** 1.65)
        corner_flare = eave_lift * (au ** 2.4) * (0.45 + 0.55 * (av ** 1.6))
        # Subtle outward flare at eaves
        x = cx + u * (span_x * 0.5) * (1.0 + 0.07 * (slope_dist ** 2))
        y = cy + v * (depth_y * 0.5) * (1.0 + 0.06 * (slope_dist ** 2))
        z = cz + z_curve + corner_flare
        return (x, y, z)

    # Top and bottom surfaces for clean solid roof thickness
    thick = 0.085
    grid_t = []
    grid_b = []
    for iy in range(ny + 1):
        v = -1.0 + 2.0 * (iy / ny)
        row_t, row_b = [], []
        for ix in range(nx + 1):
            u = -1.0 + 2.0 * (ix / nx)
            px, py, pz = roof_pt(u, v)
            row_t.append(bm_roof.verts.new((px, py, pz)))
            row_b.append(bm_roof.verts.new((px, py, pz - thick)))
        grid_t.append(row_t)
        grid_b.append(row_b)

    for iy in range(ny):
        for ix in range(nx):
            bm_roof.faces.new([grid_t[iy][ix], grid_t[iy][ix + 1], grid_t[iy + 1][ix + 1], grid_t[iy + 1][ix]])
            bm_roof.faces.new([grid_b[iy][ix], grid_b[iy + 1][ix], grid_b[iy + 1][ix + 1], grid_b[iy][ix + 1]])

    # Close roof eave rim walls
    for ix in range(nx):
        bm_roof.faces.new([grid_b[0][ix], grid_b[0][ix + 1], grid_t[0][ix + 1], grid_t[0][ix]])
        bm_roof.faces.new([grid_t[ny][ix], grid_t[ny][ix + 1], grid_b[ny][ix + 1], grid_b[ny][ix]])
    for iy in range(ny):
        bm_roof.faces.new([grid_t[iy][0], grid_t[iy + 1][0], grid_b[iy + 1][0], grid_b[iy][0]])
        bm_roof.faces.new([grid_b[iy][nx], grid_b[iy + 1][nx], grid_t[iy + 1][nx], grid_t[iy][nx]])

    # Sculpted curved Song tile ribs (瓦垄) neatly trimmed to the hip triangle (zero stair-stepping!)
    ridge_half = 0.56
    for r in range(n_ribs):
        u = -0.82 + 1.64 * (r / max(1, n_ribs - 1))
        # Hip boundary starts at v_top = -max(0.05, (abs(u) - ridge_half) / (1.0 - ridge_half))
        hip_v_lim = max(0.05, (abs(u) - ridge_half) / max(1e-4, 1.0 - ridge_half))
        v_start = -0.95
        v_end = -min(0.88, hip_v_lim + 0.04)
        if v_end <= v_start + 0.08:
            continue
        for seg in range(5):
            v0 = v_start + (v_end - v_start) * (seg / 5.0)
            v1 = v_start + (v_end - v_start) * ((seg + 1) / 5.0)
            p0 = Vector(roof_pt(u, v0)) + Vector((0, 0, 0.02))
            p1 = Vector(roof_pt(u, v1)) + Vector((0, 0, 0.02))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            pitch = math.atan2(dv.z, max(1e-4, dv.y))
            add_box(bm_roof, mid, (0.030, dv.length * 1.04, 0.028), rot_euler=(pitch, 0.0, 0.0))

    # Crisp diagonal corner hip ridges (垂脊/戗脊) sweeping down to the 2 front upturned eaves!
    for s in (-1.0, 1.0):
        for seg in range(6):
            t0 = seg / 6.0
            t1 = (seg + 1) / 6.0
            u0 = s * (ridge_half + (0.98 - ridge_half) * t0)
            u1 = s * (ridge_half + (0.98 - ridge_half) * t1)
            v0 = -0.04 - 0.94 * t0
            v1 = -0.04 - 0.94 * t1
            p0 = Vector(roof_pt(u0, v0)) + Vector((0, 0, 0.038))
            p1 = Vector(roof_pt(u1, v1)) + Vector((0, 0, 0.038))
            mid = 0.5 * (p0 + p1)
            dv = p1 - p0
            yaw = math.atan2(dv.y, dv.x)
            pitch = -math.atan2(dv.z, max(1e-4, math.hypot(dv.x, dv.y)))
            add_box(bm_trim, mid, (dv.length * 1.06, 0.068, 0.064), rot_euler=(0.0, pitch, yaw))

    # Main roof ridge beam (正脊) + stylized Song upturned ridge finials (鸱吻)!
    ridge_len = span_x * 0.56
    ridge_z = cz + height_z + 0.07
    add_box(bm_trim, (cx, cy, ridge_z), (ridge_len, 0.14, 0.13))
    for s in (-1.0, 1.0):
        add_box(bm_trim, (cx + s * (ridge_len * 0.50), cy, ridge_z + 0.10), (0.14, 0.16, 0.22), rot_euler=(0.0, s * 0.18, 0.0))


def build_paifang_gate(scn, mats, ruined: bool = False):
    """
    Build the Northern Song white stone ceremonial Paifang Gate (1-4 盛世闭门 / 废墟洞开).
    100% pixel-locked shared outer frame, plinths, upper plaque, and celadon double-eave roof!
    """
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()
    bm_recess = bmesh.new()
    bm_frac = bmesh.new()

    px = 1.24  # Half-spacing between twin pillars
    z_ground = -2.65
    z_lintel = 0.72

    # --- A. Twin Stepped Sumi Stone Plinths (100% IDENTICAL) ---
    for s in (-1.0, 1.0):
        cx = s * px
        # Ground slab + 2-tier Sumi pedestal + base collar
        add_box(bm_stone, (cx, 0.0, z_ground + 0.10), (0.94, 0.96, 0.20))
        add_box(bm_carved, (cx, 0.0, z_ground + 0.28), (0.78, 0.80, 0.16))
        add_box(bm_stone, (cx, 0.0, z_ground + 0.44), (0.64, 0.66, 0.16))
        # Outer stone drum buttress (抱鼓石)
        add_box(bm_carved, (cx + s * 0.36, 0.0, z_ground + 0.46), (0.24, 0.40, 0.52))
        add_box(bm_carved, (cx + s * 0.42, 0.0, z_ground + 0.28), (0.20, 0.34, 0.26))

    # --- B. Twin Stone Pillars ---
    # Right pillar: 100% intact in both states (supports the roof heroically like concept art!)
    p_bot = z_ground + 0.52
    p_top = z_lintel + 0.58
    add_box(bm_stone, (px, 0.0, 0.5 * (p_bot + p_top)), (0.44, 0.46, p_top - p_bot))
    # Subtle carved relief strip on right pillar front face
    add_box(bm_carved, (px, -0.24, 0.5 * (p_bot + p_top)), (0.22, 0.04, p_top - p_bot - 0.28))

    if not ruined:
        # Left pillar: 100% intact in Prosperous state!
        add_box(bm_stone, (-px, 0.0, 0.5 * (p_bot + p_top)), (0.44, 0.46, p_top - p_bot))
        add_box(bm_carved, (-px, -0.24, 0.5 * (p_bot + p_top)), (0.22, 0.04, p_top - p_bot - 0.28))
    else:
        # Left pillar: dramatically shattered mid-shaft with authentic diagonal jagged stone fractures (like concept art!)
        z_lo_end = -1.24
        add_jagged_pillar_segment(
            bm_stone, -px, 0.0, 0.44, 0.46,
            z_bot_l=p_bot, z_bot_r=p_bot,
            z_top_l=z_lo_end + 0.30, z_top_r=z_lo_end - 0.02,
            mid_jags_top=[(0.32, 0.08), (0.64, -0.07)],
        )
        add_box(bm_carved, (-px, -0.24, 0.5 * (p_bot + z_lo_end - 0.12)), (0.22, 0.04, max(0.2, z_lo_end - p_bot - 0.22)))

        z_hi_start = -0.08
        add_jagged_pillar_segment(
            bm_stone, -px, 0.0, 0.44, 0.46,
            z_bot_l=z_hi_start - 0.04, z_bot_r=z_hi_start - 0.26,
            z_top_l=p_top, z_top_r=p_top,
            mid_jags_bot=[(0.35, -0.08), (0.68, 0.06)],
        )
        add_box(bm_carved, (-px, -0.24, 0.5 * (z_hi_start + 0.14 + p_top)), (0.22, 0.04, max(0.2, p_top - z_hi_start - 0.22)))

        # 6 crisp floating white limestone fragments hovering poetically around the shattered pillar & doorway!
        shards = [
            (-px + 0.02, -0.05, -0.66, (0.22, 0.18, 0.16), (8, -22, 12), 501),
            (-px - 0.36, 0.04, -0.48, (0.12, 0.10, 0.09), (-14, 28, -10), 502),
            (-px + 0.38, -0.06, -0.82, (0.14, 0.12, 0.09), (12, -16, 20), 503),
            (-0.46, -0.04, -0.96, (0.15, 0.12, 0.09), (-8, 18, -15), 504),
            (0.18, 0.03, -0.54, (0.13, 0.11, 0.08), (15, 14, 10), 505),
            (-px + 0.28, 0.05, -0.34, (0.10, 0.09, 0.07), (-10, -24, 8), 506),
        ]
        for sx_c, sy_c, sz_c, sc, rot_d, sd in shards:
            add_song_rock_slab(bm_frac, (sx_c, sy_c, sz_c), sc, rot_deg=rot_d, taper_top=0.80, seed=sd)

    # --- C. Upper Architrave, Brackets, Plaque & Double-Eave Celadon Roof (100% IDENTICAL) ---
    # Lower main beam (大额枋) + upper beam (小额枋)
    add_box(bm_stone, (0.0, 0.0, z_lintel), (2.74, 0.42, 0.28))
    add_box(bm_carved, (0.0, 0.0, z_lintel + 0.22), (2.86, 0.50, 0.12))
    # Corner cloud brackets (雀替) under lintel
    for s in (-1.0, 1.0):
        add_box(bm_carved, (s * (px - 0.36), 0.0, z_lintel - 0.22), (0.34, 0.24, 0.20))
        add_box(bm_carved, (s * (px - 0.28), 0.0, z_lintel - 0.36), (0.20, 0.20, 0.14))

    # Central Song stone inscription plaque box (牌匾楼)
    add_box(bm_stone, (0.0, 0.0, z_lintel + 0.72), (1.76, 0.44, 0.84))
    add_box(bm_carved, (0.0, -0.24, z_lintel + 0.72), (1.28, 0.06, 0.56))
    add_box(bm_recess, (0.0, -0.27, z_lintel + 0.72), (1.06, 0.03, 0.38))

    # Stepped Song bracket cornice (斗拱层) under main roof
    add_box(bm_carved, (0.0, 0.0, z_lintel + 1.24), (2.06, 0.62, 0.16))
    add_box(bm_carved, (0.0, 0.0, z_lintel + 1.38), (2.34, 0.76, 0.14))
    # Individual bracket teeth blocks for crisp architectural Freestyle lines
    for bx in (-0.90, -0.45, 0.0, 0.45, 0.90):
        add_box(bm_stone, (bx, -0.34, z_lintel + 1.24), (0.14, 0.18, 0.16))

    # Central Main Upturned Song Roof (celadon-slate tiles!)
    add_song_hip_gable_roof(
        bm_roof, bm_carved,
        center_xyz=(0.0, 0.0, z_lintel + 1.46),
        span_x=3.20, depth_y=1.42, height_z=0.92, eave_lift=0.28, n_ribs=15
    )

    # Lower Flanking Wing Eave Roofs over Left & Right Pillars (边楼小飞檐)
    for s in (-1.0, 1.0):
        add_box(bm_carved, (s * (px + 0.18), 0.0, z_lintel + 0.52), (0.86, 0.56, 0.14))
        add_song_hip_gable_roof(
            bm_roof, bm_carved,
            center_xyz=(s * (px + 0.24), 0.0, z_lintel + 0.62),
            span_x=1.44, depth_y=1.08, height_z=0.46, eave_lift=0.20, n_ribs=7
        )

    # --- D. Prosperous State ONLY: Tightly Closed Carved White Stone Double Doors! ---
    if not ruined:
        # Stone threshold sill (门槛)
        add_box(bm_carved, (0.0, 0.0, z_ground + 0.14), (2.10, 0.56, 0.28))
        # Inner door frame jambs
        for s in (-1.0, 1.0):
            add_box(bm_carved, (s * 0.96, 0.0, (z_ground + 0.28 + z_lintel - 0.14) * 0.5), (0.14, 0.34, (z_lintel - 0.14) - (z_ground + 0.28)))
        # Tightly closed Double-Leaf Carved Stone Doors (紧闭素白雕花石门板)
        door_bot = z_ground + 0.28
        door_top = z_lintel - 0.14
        door_h = door_top - door_bot
        door_mid_z = 0.5 * (door_bot + door_top)
        for s in (-1.0, 1.0):
            lx = s * 0.445
            # Solid stone leaf slab (slight 0.015 seam at x=0 so Freestyle draws crisp center meeting line!)
            add_box(bm_stone, (lx, 0.02, door_mid_z), (0.87, 0.20, door_h))
            # Recessed upper & lower carved panels on front face
            add_box(bm_carved, (lx, -0.09, door_mid_z + 0.62), (0.64, 0.05, 1.18))
            add_box(bm_recess, (lx, -0.115, door_mid_z + 0.62), (0.50, 0.02, 1.02))
            # Delicate Song geometric cross-fret relief inside upper panel
            add_box(bm_stone, (lx, -0.125, door_mid_z + 0.62), (0.06, 0.03, 0.96))
            add_box(bm_stone, (lx, -0.125, door_mid_z + 0.62), (0.46, 0.03, 0.06))
            add_box(bm_stone, (lx, -0.125, door_mid_z + 0.88), (0.46, 0.03, 0.05))
            add_box(bm_stone, (lx, -0.125, door_mid_z + 0.36), (0.46, 0.03, 0.05))

            add_box(bm_carved, (lx, -0.09, door_mid_z - 0.74), (0.64, 0.05, 0.96))
            add_box(bm_recess, (lx, -0.115, door_mid_z - 0.74), (0.50, 0.02, 0.80))

            # Central carved stone door boss / ring-knocker (铺首)
            add_box(bm_carved, (s * 0.14, -0.12, door_mid_z - 0.06), (0.14, 0.07, 0.14))
            add_box(bm_recess, (s * 0.14, -0.15, door_mid_z - 0.15), (0.09, 0.03, 0.09))

    create_obj_from_bmesh(scn, "GateStone", bm_stone, mats["stone"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "GateCarved", bm_carved, mats["carved"], smooth_angle_deg=22.0)
    create_obj_from_bmesh(scn, "GateRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)
    create_obj_from_bmesh(scn, "GateRecess", bm_recess, mats["recess"], smooth_angle_deg=20.0)
    if ruined:
        create_obj_from_bmesh(scn, "GateFracture", bm_frac, mats["fracture"], smooth_angle_deg=16.0)


# ==============================================================================
# Asset 6: Airy Natural Pierced Cloud-Gate Arch Cliff (Panel 3 Benchmark!)
# ==============================================================================
def build_cloud_arch_cliff(scn, cliff_mat):
    """
    Build a monolithic, organic, sculpted Northern Song × GRIS natural pierced
    stone arch cliff (`穿洞云门崖`, matching Storyboard Panel 3):
    - Continuous sculpted natural limestone rock arch (NO boxy bricks, NO extruded
      vertical tube bands, NO flat bottom edge!)
    - Broad, sturdy, gently ascending walkable stone spine across center (`x in [-2.6, +2.3]`)
    - Wide, lofty, completely hollow natural cavern arch underneath (`x in [-2.35, +2.35]`)
    - Organic axe-cut Northern Song strata cleavages (`斧劈皴`) sculpted via
      triangulated/decimated natural rock facets + deep cliff legs fading into mist!
    """
    # Build a high-detail closed solid monolithic arch mesh using a 2D-to-3D organic grid
    # around the arch spine, then sculpt geological crags & decimate cleanly into crisp Song rock planes!
    bm = bmesh.new()

    def top_profile(x: float) -> float:
        """Organic Storyboard Panel 3 top silhouette: gentle left ramp -> broad stable spine -> crisp right drop."""
        if x < -2.65:
            t = max(0.0, min(1.0, (x + 6.9) / 4.25))
            # Natural stepped rock ascent
            return -2.75 + 3.45 * (t ** 0.80) + 0.14 * math.sin(t * 8.2) + 0.08 * math.cos(t * 14.0)
        elif x <= 2.15:
            # Broad, sturdy, very gently ascending walkable central stone ridge (matches Panel 3!)
            t = (x + 2.65) / 4.80
            return 0.70 + 0.56 * t + 0.06 * math.sin(t * math.pi) + 0.03 * math.sin(x * 2.4)
        else:
            # Crisp craggy Song rock shoulder & descending cliff buttress on right
            t = max(0.0, min(1.0, (x - 2.15) / 4.75))
            return 1.26 - 4.10 * (t ** 1.08) + 0.16 * math.sin(t * 9.5 + 0.6)

    def bot_arch_profile(x: float) -> float:
        """Wide, natural, organic pierced stone cavern arch opening underneath."""
        ax = x - 0.06
        arch_w = 2.48
        if abs(ax) < arch_w:
            u = ax / arch_w
            # Lofty natural limestone arch peaking around z = +0.02 (leaving ~1.0-1.25 solid stone ridge above!)
            base = -4.65 + 4.68 * math.sqrt(max(0.0, 1.0 - (abs(u) ** 2.05)))
            crag = 0.11 * math.sin(ax * 3.4 + 0.7) + 0.06 * math.cos(ax * 6.2 - 0.3)
            return base + crag
        return -4.75

    def rock_noise(x: float, y: float, z: float) -> float:
        """Deterministic organic Northern Song layered limestone cleavage field."""
        # Diagonal bedding strata planes (tilted ~22 deg like Panel 3!)
        s1 = math.sin(x * 0.95 - z * 1.15 + y * 0.65)
        s2 = math.cos(x * 1.85 + z * 1.40 - y * 1.10 + 0.8)
        s3 = math.sin(x * 3.10 - z * 2.35 + y * 1.75 + 1.9)
        # Ridged rock cleavage accent
        ridge = 1.0 - abs(math.sin(x * 1.25 + z * 0.90 + 0.4))
        return 0.42 * s1 + 0.28 * s2 + 0.16 * s3 + 0.22 * (ridge - 0.5)

    # Create a dense organic grid along X and around cross-section (then sculpt & decimate into irregular natural rock planes!)
    nx = 84
    ny = 20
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
            ang = 2.0 * math.pi * (iy / ny)
            cs = math.cos(ang)
            sn = math.sin(ang)
            # Natural rounded-craggy cross-section
            y0 = math.copysign(abs(cs) ** 0.78, cs) * ry
            z0 = math.copysign(abs(sn) ** 0.82, sn) * rz
            z_raw = zc + z0

            # Calm displacement along top walking surface so it stays clean & walkable!
            is_top_walk = (sn > 0.55) and (-2.8 <= x <= 2.2)
            calm_z = 0.12 if is_top_walk else (0.35 if (sn < -0.45 and abs(x) < 2.45) else 1.0)
            calm_y = 0.45 if is_top_walk else 1.0

            n_val = rock_noise(x, y0, z_raw)
            n_val2 = rock_noise(x * 1.6 + 3.1, y0 * 1.4 - 1.7, z_raw * 1.5 + 2.2)

            # Diagonal overhanging rock crags on the front face (cs > 0)
            front_sculpt = max(0.0, cs) * (0.48 * n_val + 0.24 * n_val2) * calm_y
            x_shift = 0.16 * n_val2 * calm_z
            z_shift = (0.30 * n_val + 0.14 * n_val2) * calm_z

            # Extend rock feet deeply past the bottom of the camera frame for seamless cloud dissolve!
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

    # Triangulate & convert into irregular natural faceted limestone planes (eliminates vertical grid striping!)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new("CloudArchCliff")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("CloudArchCliff", mesh)
    scn.collection.objects.link(obj)
    obj.data.materials.append(cliff_mat)

    # Collapse-decimate into organic, bold, irregular Northern Song limestone rock planes (~24% ratio)!
    # This breaks ALL regular grid lines and produces authentic hand-sculpted mineral rock facets!
    dec = obj.modifiers.new("SongRockFacets", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = 0.20
    dec.use_collapse_triangulate = True

    # Apply decimate so we can set clean smooth/sharp rock facet crease angles!
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    new_mesh = bpy.data.meshes.new_from_object(eval_obj)
    obj.modifiers.clear()
    old_mesh = obj.data
    obj.data = new_mesh
    bpy.data.meshes.remove(old_mesh)

    # Smooth gentle surfaces (< 32 deg), keep bold geological fracture ridges crisp!
    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    thresh = math.radians(32.0)
    for e in bm2.edges:
        if len(e.link_faces) == 2:
            e.smooth = (e.calc_face_angle(0.0) < thresh)
        else:
            e.smooth = False
    for f in bm2.faces:
        f.smooth = all(e.smooth for e in f.edges)
    bm2.to_mesh(obj.data)
    bm2.free()
    obj.data.materials.clear()
    obj.data.materials.append(cliff_mat)
    return obj


# ==============================================================================
# Asset 7: Pale Northern Song Hexagonal Double-Eave Cliff Pavilion
# ==============================================================================
def add_hex_song_roof(bm_roof, bm_trim, z_base: float, r_outer: float, r_inner: float, h_roof: float, eave_lift: float, is_upper: bool):
    """Build an authentic hexagonal concave upturned Song pavilion roof (六角攒尖/重檐) with flat bay facing front (-Y)!"""
    n_sides = 6
    n_rad = 10
    n_sub = 4  # subdivisions per hexagonal edge for smooth concave wing curve

    # rot_offset = 0° puts vertices at 0°, 60°, 120°, 180°, 240°, 300° => flat open entrance bay directly facing -Y!
    for s in range(n_sides):
        a0 = math.radians(s * 60.0)
        a1 = math.radians((s + 1) * 60.0)
        p0_dir = Vector((math.cos(a0), math.sin(a0), 0.0))
        p1_dir = Vector((math.cos(a1), math.sin(a1), 0.0))

        grid_t = []
        grid_b = []
        thick = 0.075
        for ir in range(n_rad + 1):
            tr = ir / n_rad  # 0 at apex/inner, 1 at outer eave
            rad = r_inner + (r_outer - r_inner) * tr
            # Concave Song roof curve
            z_main = z_base + h_roof * ((1.0 - tr) ** 1.68)
            row_t, row_b = [], []
            for isub in range(n_sub + 1):
                ts = isub / n_sub
                # Corner proximity (0 at edge midpoint, 1 at hex corners)
                corner_k = abs(ts - 0.5) * 2.0
                # Upward flare at corners (飞檐翘角!)
                flare = eave_lift * (tr ** 2.3) * (0.28 + 0.72 * (corner_k ** 1.8))
                # Outward corner extension
                ext = 1.0 + 0.14 * (tr ** 2.0) * (corner_k ** 2.0)
                pt_xy = (p0_dir * (1.0 - ts) + p1_dir * ts) * (rad * ext)
                row_t.append(bm_roof.verts.new((pt_xy.x, pt_xy.y, z_main + flare)))
                row_b.append(bm_roof.verts.new((pt_xy.x, pt_xy.y, z_main + flare - thick)))
            grid_t.append(row_t)
            grid_b.append(row_b)

        for ir in range(n_rad):
            for isub in range(n_sub):
                bm_roof.faces.new([grid_t[ir][isub], grid_t[ir + 1][isub], grid_t[ir + 1][isub + 1], grid_t[ir][isub + 1]])
                bm_roof.faces.new([grid_b[ir][isub], grid_b[ir][isub + 1], grid_b[ir + 1][isub + 1], grid_b[ir + 1][isub]])
        # Close outer eave edge
        for isub in range(n_sub):
            bm_roof.faces.new([grid_b[n_rad][isub], grid_b[n_rad][isub + 1], grid_t[n_rad][isub + 1], grid_t[n_rad][isub]])

        # Raised hexagonal hip ridge rib along corner `a0` (戗脊!)
        for ir in range(n_rad):
            tr0 = ir / n_rad
            tr1 = (ir + 1) / n_rad
            rad0 = (r_inner + (r_outer - r_inner) * tr0) * (1.0 + 0.14 * (tr0 ** 2.0))
            rad1 = (r_inner + (r_outer - r_inner) * tr1) * (1.0 + 0.14 * (tr1 ** 2.0))
            z0 = z_base + h_roof * ((1.0 - tr0) ** 1.68) + eave_lift * (tr0 ** 2.3) + 0.035
            z1 = z_base + h_roof * ((1.0 - tr1) ** 1.68) + eave_lift * (tr1 ** 2.3) + 0.035
            q0 = p0_dir * rad0 + Vector((0, 0, z0))
            q1 = p0_dir * rad1 + Vector((0, 0, z1))
            mid = 0.5 * (q0 + q1)
            dv = q1 - q0
            yaw = math.atan2(dv.y, dv.x)
            pitch = -math.atan2(dv.z, max(1e-4, math.hypot(dv.x, dv.y)))
            add_box(bm_trim, mid, (dv.length * 1.06, 0.055, 0.055), rot_euler=(0.0, pitch, yaw))

        # Subtle radial celadon tile ribs across the slope
        for sub_rib in (0.25, 0.50, 0.75):
            r_dir = p0_dir * (1.0 - sub_rib) + p1_dir * sub_rib
            for ir in range(1, n_rad):
                tr0 = ir / n_rad
                tr1 = (ir + 1) / n_rad
                ck = abs(sub_rib - 0.5) * 2.0
                rad0 = (r_inner + (r_outer - r_inner) * tr0) * (1.0 + 0.14 * (tr0 ** 2.0) * (ck ** 2.0))
                rad1 = (r_inner + (r_outer - r_inner) * tr1) * (1.0 + 0.14 * (tr1 ** 2.0) * (ck ** 2.0))
                z0 = z_base + h_roof * ((1.0 - tr0) ** 1.68) + eave_lift * (tr0 ** 2.3) * (0.28 + 0.72 * (ck ** 1.8)) + 0.02
                z1 = z_base + h_roof * ((1.0 - tr1) ** 1.68) + eave_lift * (tr1 ** 2.3) * (0.28 + 0.72 * (ck ** 1.8)) + 0.02
                q0 = r_dir * rad0 + Vector((0, 0, z0))
                q1 = r_dir * rad1 + Vector((0, 0, z1))
                mid = 0.5 * (q0 + q1)
                dv = q1 - q0
                yaw = math.atan2(dv.y, dv.x)
                pitch = -math.atan2(dv.z, max(1e-4, math.hypot(dv.x, dv.y)))
                add_box(bm_roof, mid, (dv.length * 1.04, 0.024, 0.024), rot_euler=(0.0, pitch, yaw))


def add_hex_prism(bm, z0: float, z1: float, radius: float, rot_offset_deg: float = 0.0):
    bot = []
    top = []
    for s in range(6):
        a = math.radians(rot_offset_deg + s * 60.0)
        bot.append(bm.verts.new((radius * math.cos(a), radius * math.sin(a), z0)))
        top.append(bm.verts.new((radius * math.cos(a), radius * math.sin(a), z1)))
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    for s in range(6):
        s2 = (s + 1) % 6
        bm.faces.new([bot[s], bot[s2], top[s2], top[s]])


def build_hex_pavilion(scn, mats):
    """
    Build the pale Northern Song hexagonal double-eave cliff pavilion (`宋式六角重檐山崖孤亭`),
    100% matching the pagoda's white alabaster stone + celadon-slate roof + fine ink style!
    """
    bm_stone = bmesh.new()
    bm_carved = bmesh.new()
    bm_roof = bmesh.new()

    z0 = -2.30

    # 1. Stepped Hexagonal Stone Plinth (台基) + Front Stone Steps (台阶)
    add_hex_prism(bm_stone, z0, z0 + 0.24, 1.68)
    add_hex_prism(bm_carved, z0 + 0.24, z0 + 0.36, 1.56)
    add_hex_prism(bm_stone, z0 + 0.36, z0 + 0.62, 1.46)
    add_hex_prism(bm_carved, z0 + 0.62, z0 + 0.72, 1.52)

    # 4 delicate front stone steps leading up to the open front bay (-Y face)
    for st in range(4):
        sz = z0 + 0.09 + st * 0.17
        sy = -1.78 + st * 0.14
        add_box(bm_carved, (0.0, sy, sz), (0.86, 0.22, 0.16))
    # Low step cheek walls
    for side in (-1.0, 1.0):
        add_box(bm_stone, (side * 0.48, -1.56, z0 + 0.34), (0.10, 0.62, 0.56), rot_euler=(math.radians(-24.0), 0.0, 0.0))

    # 2. 6 Slender Hexagonal Pavilion Columns (open front entrance bay facing directly toward stairs & camera!)
    col_r = 1.24
    z_floor = z0 + 0.72
    z_beam = z_floor + 1.88
    col_pts = []
    for s in range(6):
        a = math.radians(s * 60.0)
        cx, cy = col_r * math.cos(a), col_r * math.sin(a)
        col_pts.append((cx, cy))
        # Carved drum base (柱础)
        bmesh.ops.create_cone(
            bm_carved, cap_ends=True, cap_tris=False, segments=12,
            radius1=0.14, radius2=0.11, depth=0.14,
            matrix=Matrix.Translation((cx, cy, z_floor + 0.07))
        )
        # Slender cylindrical stone/timber-white pillar
        bmesh.ops.create_cone(
            bm_stone, cap_ends=True, cap_tris=False, segments=14,
            radius1=0.088, radius2=0.080, depth=z_beam - z_floor - 0.10,
            matrix=Matrix.Translation((cx, cy, 0.5 * (z_floor + 0.10 + z_beam)))
        )

    # 3. Wrap-around Low Hexagonal Balustrade (寻杖栏杆) & Upper Carved Beams (额枋挂落)
    for s in range(6):
        p0 = Vector((col_pts[s][0], col_pts[s][1], 0.0))
        p1 = Vector((col_pts[(s + 1) % 6][0], col_pts[(s + 1) % 6][1], 0.0))
        mid = 0.5 * (p0 + p1)
        dv = p1 - p0
        yaw = math.atan2(dv.y, dv.x)
        bay_len = dv.length

        # Upper tie beam (额枋) + delicate hanging frieze strip (挂落) on ALL 6 bays
        add_box(bm_carved, (mid.x, mid.y, z_beam - 0.04), (bay_len, 0.14, 0.16), rot_euler=(0.0, 0.0, yaw))
        add_box(bm_stone, (mid.x, mid.y, z_beam - 0.24), (bay_len - 0.16, 0.07, 0.12), rot_euler=(0.0, 0.0, yaw))

        # Low balustrade railing on 5 bays (skip the front entrance bay where mid.y < -0.9!)
        if mid.y > -0.85:
            add_box(bm_carved, (mid.x, mid.y, z_floor + 0.48), (bay_len, 0.10, 0.07), rot_euler=(0.0, 0.0, yaw))
            add_box(bm_carved, (mid.x, mid.y, z_floor + 0.10), (bay_len, 0.10, 0.07), rot_euler=(0.0, 0.0, yaw))
            for frac in (0.22, 0.40, 0.60, 0.78):
                bp = p0 + dv * frac
                add_box(bm_stone, (bp.x, bp.y, z_floor + 0.29), (0.045, 0.055, 0.34), rot_euler=(0.0, 0.0, yaw))

    # 4. Stepped Bracket Cornice + Lower Sweeping Upturned Hexagonal Eave (下檐)
    add_hex_prism(bm_carved, z_beam + 0.04, z_beam + 0.18, 1.38)
    add_hex_prism(bm_stone, z_beam + 0.18, z_beam + 0.28, 1.48)
    add_hex_song_roof(
        bm_roof, bm_carved,
        z_base=z_beam + 0.26, r_outer=2.12, r_inner=0.98, h_roof=0.58, eave_lift=0.28, is_upper=False
    )

    # 5. Upper Clerestory Hexagonal Drum (平坐阁层) + Upper Sweeping Pyramid Roof (上檐攒尖顶)
    z_up = z_beam + 0.78
    add_hex_prism(bm_stone, z_up, z_up + 0.38, 0.98)
    add_hex_prism(bm_carved, z_up + 0.38, z_up + 0.50, 1.08)
    add_hex_song_roof(
        bm_roof, bm_carved,
        z_base=z_up + 0.48, r_outer=1.66, r_inner=0.06, h_roof=1.22, eave_lift=0.34, is_upper=True
    )

    # 6. Sculpted Song Lotus-Bud Jewel Finial (葫芦宝顶) at the Apex!
    z_apex = z_up + 0.48 + 1.22
    finial_tiers = [
        (0.00, 0.12, 0.20, 0.14),
        (0.12, 0.28, 0.15, 0.09),
        (0.28, 0.44, 0.11, 0.045),
        (0.44, 0.64, 0.048, 0.012),
    ]
    for za, zb, r1, r2 in finial_tiers:
        bmesh.ops.create_cone(
            bm_carved, cap_ends=True, cap_tris=False, segments=16,
            radius1=r1, radius2=r2, depth=zb - za,
            matrix=Matrix.Translation((0.0, 0.0, z_apex + 0.5 * (za + zb)))
        )

    create_obj_from_bmesh(scn, "PavilionStone", bm_stone, mats["stone"], smooth_angle_deg=26.0)
    create_obj_from_bmesh(scn, "PavilionCarved", bm_carved, mats["carved"], smooth_angle_deg=24.0)
    create_obj_from_bmesh(scn, "PavilionRoof", bm_roof, mats["roof"], smooth_angle_deg=32.0)


# ==============================================================================
# Render All 6 Blender Assets + Pixel-Exact Cloud Arch Mask
# ==============================================================================
def render_to(scn, filepath: str):
    scn.render.filepath = filepath
    bpy.ops.render.render(write_still=True)


def run_all():
    # --- 1. Arch Bridge Intact (1440x520) ---
    scn = init_scene(1440, 520, use_freestyle=True, line_thick=1.28, crease_deg=132.0)
    mats = make_palette()
    build_arch_bridge(scn, mats, ruined=False)
    add_ortho_camera(scn, loc=(0.0, -20.0, 0.45), rot_deg=(86.5, 0.0, 0.0), ortho_scale=14.4)
    render_to(scn, os.path.join(TMP_DIR, "arch_bridge_white_intact_raw.png"))

    # --- 2. Arch Bridge Ruined (1440x520 — EXACT SAME CAMERA!) ---
    scn = init_scene(1440, 520, use_freestyle=True, line_thick=1.28, crease_deg=132.0)
    mats = make_palette()
    build_arch_bridge(scn, mats, ruined=True)
    add_ortho_camera(scn, loc=(0.0, -20.0, 0.45), rot_deg=(86.5, 0.0, 0.0), ortho_scale=14.4)
    render_to(scn, os.path.join(TMP_DIR, "arch_bridge_white_ruined_raw.png"))

    # --- 3. Gate 1-4 Prosperous (560x760) ---
    scn = init_scene(560, 760, use_freestyle=True, line_thick=1.18, crease_deg=132.0)
    mats = make_palette()
    build_paifang_gate(scn, mats, ruined=False)
    add_ortho_camera(scn, loc=(-2.2, -18.5, 1.35), rot_deg=(86.2, 0.0, -6.8), ortho_scale=6.75)
    render_to(scn, os.path.join(TMP_DIR, "gate_1_4_prosperous_raw.png"))

    # --- 4. Gate 1-4 Ruined (560x760 — EXACT SAME CAMERA!) ---
    scn = init_scene(560, 760, use_freestyle=True, line_thick=1.18, crease_deg=132.0)
    mats = make_palette()
    build_paifang_gate(scn, mats, ruined=True)
    add_ortho_camera(scn, loc=(-2.2, -18.5, 1.35), rot_deg=(86.2, 0.0, -6.8), ortho_scale=6.75)
    render_to(scn, os.path.join(TMP_DIR, "gate_1_4_ruined_raw.png"))

    # --- 5. Cloud Arch Cliff (1440x760) + Pixel-Locked Binary Mask ---
    scn = init_scene(1440, 760, use_freestyle=True, line_thick=1.08, crease_deg=134.0)
    mats = make_palette()
    cliff_obj = build_cloud_arch_cliff(scn, mats["cliff"])
    add_ortho_camera(scn, loc=(0.0, -20.0, -0.55), rot_deg=(87.8, 0.0, 0.0), ortho_scale=14.0)
    render_to(scn, os.path.join(TMP_DIR, "cloud_arch_cliff_gris_raw.png"))

    # Clean pixel-locked solid mask pass (zero Freestyle overshoot, 4 samples flat emission!)
    scn.render.use_freestyle = False
    scn.cycles.samples = 4
    scn.cycles.use_denoising = False
    mask_mat = make_flat_mask_material()
    cliff_obj.data.materials.clear()
    cliff_obj.data.materials.append(mask_mat)
    render_to(scn, os.path.join(TMP_DIR, "cloud_arch_mask_raw.png"))

    # --- 6. Hexagonal Pale Cliff Pavilion (640x680 — full finial tip breathing room!) ---
    scn = init_scene(640, 680, use_freestyle=True, line_thick=1.12, crease_deg=132.0)
    mats = make_palette()
    build_hex_pavilion(scn, mats)
    add_ortho_camera(scn, loc=(0.0, -18.0, 2.52), rot_deg=(83.5, 0.0, 0.0), ortho_scale=6.78)
    render_to(scn, os.path.join(TMP_DIR, "pavilion_gris_pale_raw.png"))

    print("BLENDER_GRIS_V2_ALL_DONE")


if __name__ == "__main__":
    run_all()
'''


# ==============================================================================
# 3. Unified Watercolor Paper Micro-Grain, Mist Dissolve & Mask Post-Processing
# ==============================================================================
def load_paper_grain(h: int, w: int) -> np.ndarray:
    """Return zero-mean cold-press Xuan watercolor paper tooth in [-1, +1]."""
    if os.path.exists(XUAN_TILE_PATH):
        tile = np.array(Image.open(XUAN_TILE_PATH).convert("RGB"), dtype=np.float32)
        ty, tx, _ = tile.shape
        rep_y = (h + ty - 1) // ty
        rep_x = (w + tx - 1) // tx
        tiled = np.tile(tile, (rep_y, rep_x, 1))[:h, :w, :]
        # Center around median so it introduces ZERO color shift!
        med = np.median(tiled.reshape(-1, 3), axis=0)[None, None, :]
        return (tiled - med) / 255.0
    rng = np.random.default_rng(42)
    n = rng.normal(0.0, 0.015, size=(h, w, 1)).astype(np.float32)
    return np.repeat(n, 3, axis=2)


def post_grade_watercolor_sprite(
    raw_path: str,
    out_path: str,
    bottom_mist_ratio: float = 0.0,
    mist_lift: float = 0.45,
    paper_strength: float = 0.36,
) -> tuple[int, int]:
    """
    Harmonize Cycles+Freestyle RGBA render with the hand-painted pagoda:
    - Apply subtle cold-press watercolor paper tooth strictly on opaque RGB (zero halo!).
    - Gentle luminance floor protection (keeps deepest shadow tones >= ~70 lum, zero pure black!).
    - Optional smooth bottom cloud-mist dissolve for pier feet & cliff bases.
    """
    rgba = np.array(Image.open(raw_path).convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3]
    alpha = rgba[:, :, 3] / 255.0

    # Zero-mean cold-press Xuan paper micro-grain inside opaque foreground
    grain = load_paper_grain(h, w)
    rgb = rgb + grain * (255.0 * paper_strength) * np.clip(alpha[:, :, None] * 2.0, 0.0, 1.0)

    # Gentle shadow-floor lift so zero ugly black blocks ever appear (keeps cool slate ink feel!)
    slate_floor = np.array([68.0, 82.0, 86.0], dtype=np.float32)[None, None, :]
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    dark_lift = np.clip((76.0 - lum) / 76.0, 0.0, 1.0) * 0.52
    rgb = rgb * (1.0 - dark_lift[:, :, None]) + slate_floor * dark_lift[:, :, None]

    # Soft bottom cloud-mist dissolve (pier legs & cliff abutment feet melt into valley mist!)
    if bottom_mist_ratio > 0.0:
        yy = np.arange(h, dtype=np.float32)[:, None]
        fade_px = float(h) * bottom_mist_ratio
        bot_fade = np.clip((float(h - 3) - yy) / max(1.0, fade_px), 0.0, 1.0) ** 1.25
        mist_col = np.array([239.0, 240.0, 234.0], dtype=np.float32)[None, None, :]
        rgb = rgb * (1.0 - (1.0 - bot_fade[:, :, None]) * mist_lift) + mist_col * ((1.0 - bot_fade[:, :, None]) * mist_lift)
        alpha = alpha * bot_fade

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    Image.fromarray(out, mode="RGBA").save(out_path)
    return w, h


def export_cloud_arch_mask(mask_raw_path: str, out_mask_path: str) -> None:
    """Export strictly binary {0, 255} grayscale mask pixel-locked to cloud_arch_cliff_gris.png."""
    rgba = np.array(Image.open(mask_raw_path).convert("RGBA"), dtype=np.uint8)
    mask_u8 = np.where(rgba[:, :, 3] >= 128, 255, 0).astype(np.uint8)
    h, w = mask_u8.shape

    # Strict geometric sanity verification:
    # 1. Cavern opening in lower-middle MUST be 0!
    cavern_box = mask_u8[int(h * 0.62) : int(h * 0.96), int(w * 0.42) : int(w * 0.58)]
    assert np.all(cavern_box == 0), f"Expected hollow cavern (0), found max={cavern_box.max()}"

    # 2. Find exact solid walking arch spine vertically above cavern center (x = 42%..58%)
    center_col = mask_u8[:, int(w * 0.42) : int(w * 0.58)]
    row_solid = np.mean(center_col == 255, axis=1)
    solid_rows = np.where(row_solid >= 0.98)[0]
    assert len(solid_rows) >= 55, (
        f"Expected thick solid arch bridge above cavern (>=55px tall), got {len(solid_rows)}px"
    )
    print(f"      -> Cloud-Arch mask verified: solid central ridge y={solid_rows[0]}..{solid_rows[-1]} ({len(solid_rows)}px), cavern=0!")

    Image.fromarray(mask_u8, mode="L").save(out_mask_path)


# ==============================================================================
# 4. Automated Pixel Alignment & Quality Verification + Diagnostic Contact Sheet
# ==============================================================================
def verify_and_build_contact_sheet() -> None:
    names = [
        "pagoda_white_tilted.png",
        "arch_bridge_white_intact.png",
        "arch_bridge_white_ruined.png",
        "gate_1_4_prosperous.png",
        "gate_1_4_ruined.png",
        "cloud_arch_cliff_gris.png",
        "cloud_arch_mask_gris.png",
        "pavilion_gris_pale.png",
    ]
    imgs = {}
    print("\n=== GRIS V2 Hero Asset Quality Report ===")
    for fn in names:
        p = os.path.join(OUT_DIR, fn)
        im = Image.open(p)
        imgs[fn] = im
        arr = np.array(im)
        if im.mode == "RGBA":
            fg = arr[arr[:, :, 3] >= 200][:, :3].astype(np.float32)
            lum = 0.299 * fg[:, 0] + 0.587 * fg[:, 1] + 0.114 * fg[:, 2]
            # Pinkness check: R - G on opaque foreground (should stay near 0 or slightly negative/warm!)
            pink_ratio = float(np.mean((fg[:, 0] - fg[:, 1] > 14) & (fg[:, 0] - fg[:, 2] > 10)))
            print(
                f"  {fn:30s} {im.size[0]:4d}x{im.size[1]:4d} RGBA | "
                f"lum q02={np.percentile(lum, 2):5.1f} q50={np.percentile(lum, 50):5.1f} q95={np.percentile(lum, 95):5.1f} | "
                f"pink={pink_ratio*100:.2f}%"
            )
        else:
            uniq = np.unique(arr).tolist()
            print(f"  {fn:30s} {im.size[0]:4d}x{im.size[1]:4d} {im.mode:4s} | unique={uniq} | solid={np.mean(arr==255)*100:.1f}%")

    # 1:1 Pixel alignment check for Bridge Intact vs Ruined on left/right intact abutments (x < 28% and x > 72%)
    b_int = np.array(imgs["arch_bridge_white_intact.png"], dtype=np.float32)
    b_rui = np.array(imgs["arch_bridge_white_ruined.png"], dtype=np.float32)
    bw = b_int.shape[1]
    left_diff = float(np.mean(np.abs(b_int[:, : int(bw * 0.28), 3] - b_rui[:, : int(bw * 0.28), 3])))
    right_diff = float(np.mean(np.abs(b_int[:, int(bw * 0.72) :, 3] - b_rui[:, int(bw * 0.72) :, 3])))
    center_open = float(np.mean(b_rui[120:420, int(bw * 0.42) : int(bw * 0.58), 3] < 20))
    print(f"  [ALIGN Bridge] left_alpha_diff={left_diff:.3f}, right_alpha_diff={right_diff:.3f}, center_gap_clear={center_open*100:.1f}%")

    # 1:1 Pixel alignment check for Gate Prosperous vs Ruined on roof & right pillar (y < 36%)
    g_pro = np.array(imgs["gate_1_4_prosperous.png"], dtype=np.float32)
    g_rui = np.array(imgs["gate_1_4_ruined.png"], dtype=np.float32)
    gh, gw = g_pro.shape[:2]
    roof_diff = float(np.mean(np.abs(g_pro[: int(gh * 0.36), :, 3] - g_rui[: int(gh * 0.36), :, 3])))
    door_pro_solid = float(np.mean(g_pro[int(gh * 0.48) : int(gh * 0.80), int(gw * 0.38) : int(gw * 0.62), 3] > 200))
    door_rui_open = float(np.mean(g_rui[int(gh * 0.48) : int(gh * 0.80), int(gw * 0.38) : int(gw * 0.62), 3] < 20))
    print(f"  [ALIGN Gate]   roof_alpha_diff={roof_diff:.3f}, prosperous_closed={door_pro_solid*100:.1f}%, ruined_open={door_rui_open*100:.1f}%")

    # --- Build Warm Xuan Paper (#F3EFE4) Diagnostic Overview Sheet (< 240 KB) ---
    os.makedirs(os.path.dirname(DIAG_SHEET_PATH), exist_ok=True)
    sheet_w, sheet_h = 1920, 1280
    sheet = Image.new("RGB", (sheet_w, sheet_h), (0xF3, 0xEF, 0xE4))
    draw = ImageDraw.Draw(sheet)

    try:
        font_title = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 22)
        font_lbl = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 16)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.text((28, 16), "GRIS x Northern Song v2 Hero Assets Overview (Warm Xuan #F3EFE4)", fill=(66, 80, 85), font=font_title)

    def place_fit(im_in: Image.Image, box: tuple[int, int, int, int], label: str, dark_bg: bool = False):
        x0, y0, x1, y1 = box
        # Subtle card border
        bg_c = (38, 44, 48) if dark_bg else (246, 243, 234)
        draw.rectangle([x0, y0, x1, y1], fill=bg_c, outline=(205, 204, 194), width=1)
        pad_top, pad = 28, 10
        avail_w = (x1 - x0) - 2 * pad
        avail_h = (y1 - y0) - pad_top - pad
        iw, ih = im_in.size
        scale = min(avail_w / float(iw), avail_h / float(ih))
        nw, nh = max(1, int(iw * scale)), max(1, int(ih * scale))
        im_res = im_in.resize((nw, nh), Image.Resampling.LANCZOS)
        px = x0 + pad + (avail_w - nw) // 2
        py = y0 + pad_top + (avail_h - nh) // 2
        if im_res.mode == "RGBA":
            sheet.paste(im_res, (px, py), im_res)
        else:
            sheet.paste(im_res.convert("RGB"), (px, py))
        txt_col = (225, 230, 228) if dark_bg else (66, 80, 85)
        draw.text((x0 + 10, y0 + 5), f"{label} ({iw}x{ih})", fill=txt_col, font=font_lbl)

    # Row layout:
    # Left tall column: Pagoda
    place_fit(imgs["pagoda_white_tilted.png"], (24, 56, 460, 840), "1. pagoda_white_tilted.png")
    # Middle-top: Bridge Intact + Bridge Ruined stacked tightly to show 1:1 horizontal alignment!
    place_fit(imgs["arch_bridge_white_intact.png"], (476, 56, 1340, 396), "2. arch_bridge_white_intact.png")
    place_fit(imgs["arch_bridge_white_ruined.png"], (476, 412, 1340, 752), "3. arch_bridge_white_ruined.png (1:1 aligned)")
    # Right column top: Gate Prosperous + Gate Ruined side by side!
    place_fit(imgs["gate_1_4_prosperous.png"], (1356, 56, 1626, 420), "4. gate_prosperous")
    place_fit(imgs["gate_1_4_ruined.png"], (1638, 56, 1896, 420), "5. gate_ruined")
    # Right column mid: Pavilion
    place_fit(imgs["pavilion_gris_pale.png"], (1356, 434, 1896, 840), "7. pavilion_gris_pale.png")
    # Bottom full row: Cloud Arch Cliff + Cloud Arch Mask + Dark Twilight Fringe Check!
    place_fit(imgs["cloud_arch_cliff_gris.png"], (24, 856, 860, 1256), "6a. cloud_arch_cliff_gris.png")
    place_fit(imgs["cloud_arch_mask_gris.png"], (876, 856, 1480, 1256), "6b. cloud_arch_mask_gris.png (0/255)")
    # Small twilight dark-bg alpha-fringe verification strip for Pagoda & Gate!
    place_fit(imgs["pagoda_white_tilted.png"], (1496, 856, 1690, 1256), "Fringe check", dark_bg=True)
    place_fit(imgs["gate_1_4_ruined.png"], (1702, 856, 1896, 1256), "Fringe check", dark_bg=True)

    # Save JPEG strictly < 240 KB
    for qual in (84, 78, 72, 66, 60):
        sheet.save(DIAG_SHEET_PATH, format="JPEG", quality=qual, optimize=True, subsampling=2)
        sz = os.path.getsize(DIAG_SHEET_PATH)
        if sz < 240 * 1024:
            print(f"  Saved contact sheet: {DIAG_SHEET_PATH} ({sz/1024:.1f} KB, q={qual})")
            break


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)

    print("[1/4] Extracting zero-halo pagoda_white_tilted.png via border flood-fill...")
    pw, ph = extract_pagoda_rgba(PAGODA_SRC_JPG, os.path.join(OUT_DIR, "pagoda_white_tilted.png"))
    print(f"      -> pagoda_white_tilted.png ({pw}x{ph} RGBA)")

    with tempfile.TemporaryDirectory(prefix="sv_gris_v2_") as tmp_dir:
        script_path = os.path.join(tmp_dir, "_inner_gris_v2.py")
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(BLENDER_INNER_SCRIPT)

        cmd = [BLENDER_EXE, "--background", "--python", script_path, "--", tmp_dir]
        print("[2/4] Running headless Blender 5.3 Cycles + Freestyle render for 6 hero assets + mask...")
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if proc.returncode != 0 or "BLENDER_GRIS_V2_ALL_DONE" not in proc.stdout:
            print(proc.stdout[-4000:])
            print(proc.stderr[-4000:], file=sys.stderr)
            raise RuntimeError(f"Blender 5.3 failed with exit code {proc.returncode}")

        print("[3/4] Post-grading watercolor micro-grain, soft mist dissolves & binary mask...")
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "arch_bridge_white_intact_raw.png"),
            os.path.join(OUT_DIR, "arch_bridge_white_intact.png"),
            bottom_mist_ratio=0.28,
            mist_lift=0.52,
        )
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "arch_bridge_white_ruined_raw.png"),
            os.path.join(OUT_DIR, "arch_bridge_white_ruined.png"),
            bottom_mist_ratio=0.28,
            mist_lift=0.52,
        )
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "gate_1_4_prosperous_raw.png"),
            os.path.join(OUT_DIR, "gate_1_4_prosperous.png"),
            bottom_mist_ratio=0.0,
        )
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "gate_1_4_ruined_raw.png"),
            os.path.join(OUT_DIR, "gate_1_4_ruined.png"),
            bottom_mist_ratio=0.0,
        )
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "cloud_arch_cliff_gris_raw.png"),
            os.path.join(OUT_DIR, "cloud_arch_cliff_gris.png"),
            bottom_mist_ratio=0.24,
            mist_lift=0.48,
        )
        export_cloud_arch_mask(
            os.path.join(tmp_dir, "cloud_arch_mask_raw.png"),
            os.path.join(OUT_DIR, "cloud_arch_mask_gris.png"),
        )
        post_grade_watercolor_sprite(
            os.path.join(tmp_dir, "pavilion_gris_pale_raw.png"),
            os.path.join(OUT_DIR, "pavilion_gris_pale.png"),
            bottom_mist_ratio=0.0,
        )

    print("[4/4] Running alignment verification and composing _diag_gris_v2_hero_assets.jpg...")
    verify_and_build_contact_sheet()
    print("ALL GRIS V2 HERO ASSETS COMPLETE!")


if __name__ == "__main__":
    main()
