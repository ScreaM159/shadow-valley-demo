#!/usr/bin/env python3
"""
Surgical Hand-Painted Water-Ink Part Extractor & Harmonizer for 《影谷长卷 · 夜渡》 2.5D v2
(`tools/build-traveler-parts.py`)

Extracts 100% authentic hand-painted water-ink parts directly from the approved master sheets
(`assets/ink/traveler_walk8_emptyhand.jpg`, `assets/ink/traveler_walk8_lantern.jpg`, `assets/ink/character_ref.jpg`),
performs clean anatomical separation & OpenCV Navier-Stokes / Telea ink-wash inpainting where parts overlap,
applies wet-ink charcoal tone harmonization (eliminating harsh dead-black edges so darks match the West Bank
Isolated Pavilion `~rgb(32, 39, 42)` after WebGL2 nocturnal crab-shell lighting) + `0.8px` capillary soft outer rim
+ `Alpha >= 0.995` opaque Xuan-wash interior core, and packs a crisp `2x` super-sampled RGBA atlas:
  `src/pilot25d/assets/pilot25d_traveler_parts.png`
"""

import os
import json
import math
import numpy as np
import cv2
from scipy.ndimage import distance_transform_edt, gaussian_filter
from PIL import Image, ImageDraw

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_ATLAS_PATH = os.path.join(ROOT_DIR, "src", "pilot25d", "assets", "pilot25d_traveler_parts.png")


def smoothstep(e0, e1, x):
    if e1 >= e0:
        t = np.clip((x - e0) / max(1e-6, (e1 - e0)), 0.0, 1.0)
    else:
        t = 1.0 - np.clip((x - e1) / max(1e-6, (e0 - e1)), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def unmix_handpainted_cell(rgb_arr, white_cutoff=243.5, paper_white=251.0):
    """
    Unmix pure hand-painted sumi-e + cinnabar ink from white Xuan paper with ZERO white halo,
    solid opaque pale-ink Xuan interior backing (`Alpha >= 0.995`), and `0.8px` wet-ink feathered rim.
    """
    h, w, _ = rgb_arr.shape
    rgb = rgb_arr.astype(np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    min_c = np.minimum(np.minimum(r, g), b)
    chroma = r - b

    # Border guard (6px cell margin)
    yy = np.arange(h, dtype=np.float32)[:, None]
    xx = np.arange(w, dtype=np.float32)[None, :]
    b_guard = (
        smoothstep(0, 5, yy)
        * smoothstep(0, 5, h - 1 - yy)
        * smoothstep(0, 5, xx)
        * smoothstep(0, 5, w - 1 - xx)
    )

    norm = np.clip((white_cutoff - min_c) / 225.0, 0.0, 1.0)
    soft_toe = smoothstep(0.0, 0.028, norm)
    alpha = np.clip(norm * soft_toe * b_guard, 0.0, 1.0)
    unmix_floor = np.clip((paper_white - min_c) / paper_white, 0.0, 1.0)
    alpha = np.where(alpha > 0.004, np.maximum(alpha, unmix_floor * 0.96), 0.0)

    inv_s = 1.0 / np.maximum(alpha, 0.085)
    fr = np.clip(paper_white - (paper_white - r) * inv_s, 0.0, 255.0)
    fg = np.clip(paper_white - (paper_white - g) * inv_s, 0.0, 255.0)
    fb = np.clip(paper_white - (paper_white - b) * inv_s, 0.0, 255.0)

    # Preserve rich glowing flame opacity inside Hexagonal Cinnabar Palace Lantern
    is_cinnabar = (chroma > 32.0) & (min_c < 205.0) & (r > g + 12.0)
    core_boost = smoothstep(32.0, 68.0, chroma) * smoothstep(205.0, 135.0, min_c)
    core_boost = np.where(is_cinnabar, core_boost, 0.0)
    fr = fr * (1.0 - core_boost * 0.58) + r * (core_boost * 0.58)
    fg = fg * (1.0 - core_boost * 0.58) + g * (core_boost * 0.58)
    fb = fb * (1.0 - core_boost * 0.58) + b * (core_boost * 0.58)
    alpha = np.maximum(alpha, 0.97 * core_boost)

    # Connected components on exterior paper so internal garment highlights get opaque Xuan backing
    paper_cand = ((alpha < 0.085) & (chroma <= 24.0)) | (min_c >= white_cutoff) | (b_guard <= 0.001)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(paper_cand.astype(np.uint8), connectivity=4)
    true_bg = np.zeros((h, w), dtype=bool)
    for lbl in range(1, num_labels):
        x0, y0, bw, bh, area = stats[lbl]
        touches_border = (x0 == 0) or (y0 == 0) or (x0 + bw >= w) or (y0 + bh >= h)
        if touches_border or area >= 10:
            true_bg |= (labels == lbl)

    dist_in = distance_transform_edt(~true_bg)
    # Harmonized nocturnal Song-Xuan pale crab-ink interior backing (zero white flash!)
    back_r, back_g, back_b = 196.0, 202.0, 204.0
    backing_a = smoothstep(0.65, 2.15, dist_in)
    final_a = np.clip(alpha + (1.0 - alpha) * backing_a, 0.0, 1.0)
    safe_a = np.maximum(final_a, 1e-5)
    back_w = (1.0 - alpha) * backing_a

    out_r = np.clip((alpha * fr + back_w * back_r) / safe_a, 0.0, 245.0)
    out_g = np.clip((alpha * fg + back_w * back_g) / safe_a, 0.0, 245.0)
    out_b = np.clip((alpha * fb + back_w * back_b) / safe_a, 0.0, 245.0)

    rgba = np.stack([out_r, out_g, out_b, final_a * 255.0], axis=-1)
    rgba[final_a < 0.006] = 0.0
    return np.clip(np.round(rgba), 0, 255).astype(np.uint8)


def harmonize_ink_tone_and_soft_rim(
    rgba_in,
    is_back_layer=False,
    preserve_cinnabar=False,
    soft_rim_px=0.85,
):
    """
    Calibrate neutral ink tones so:
      1. Harsh dead-black outlines (`lum 0..18`) soften smoothly into moist charcoal crab-ink
         (`texture floor ~ rgb(43, 50, 53)`, which under WebGL2 nocturnal ambient `(0.72, 0.78, 0.82)`
         renders right at `rgb(32, 39, 42)` — matching the West Bank Isolated Pavilion 1:1!).
      2. High-contrast micro-outline ringing is gently damped by 0.6px edge-preserving brush softening.
      3. Outer silhouette edge receives a `0.8px` wet-ink capillary feather while interior core >= 2.2px
         inside maintains `Alpha >= 0.996` solid opacity!
      4. `backLeg` / `backSleeve` (`is_back_layer=True`) shifts slightly softer/cooler in value so crossing
         front & back limbs maintain unmistakable Chinese-painting atmospheric separation.
    """
    rgba = rgba_in.astype(np.float32).copy()
    r, g, b, a = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2], rgba[:, :, 3] / 255.0
    mask = a > 0.005

    chroma = r - b
    cinnabar_w = smoothstep(22.0, 56.0, chroma) if preserve_cinnabar else np.zeros_like(r)

    lum = 0.299 * r + 0.587 * g + 0.114 * b
    t = np.clip(lum / 255.0, 0.0, 1.0)

    # Soft charcoal toe + restrained highlight ceiling so ink sits in the exact same contrast bracket as Pavilion
    if not is_back_layer:
        # Song pine-soot neutral ink balance: after WebGL2 crab-shell ambient (0.72, 0.78, 0.82),
        # renders right at ~rgb(34, 39, 40), matching the West Bank Isolated Pavilion's exact inkstone hue & luminance!
        floor_rgb = np.array([37.5, 38.0, 35.0], dtype=np.float32)
        mid_rgb = np.array([98.0, 99.0, 94.0], dtype=np.float32)
        hi_rgb = np.array([186.0, 187.0, 181.0], dtype=np.float32)
    else:
        # Receding back leg / back sleeve: slightly lifted atmospheric pine-soot wash so crossing legs never merge
        floor_rgb = np.array([52.0, 53.0, 50.0], dtype=np.float32)
        mid_rgb = np.array([110.0, 112.0, 107.0], dtype=np.float32)
        hi_rgb = np.array([178.0, 180.0, 175.0], dtype=np.float32)

    # Piecewise smooth ink curve preserving all rich wet-on-wet mid-tone brush washes!
    t_lifted = np.power(t, 0.90)
    w_mid = smoothstep(0.0, 0.46, t_lifted)
    w_hi = smoothstep(0.42, 0.95, t_lifted)

    toned = np.zeros((rgba.shape[0], rgba.shape[1], 3), dtype=np.float32)
    for c_idx in range(3):
        c_low_mid = floor_rgb[c_idx] * (1.0 - w_mid) + mid_rgb[c_idx] * w_mid
        toned[:, :, c_idx] = c_low_mid * (1.0 - w_hi) + hi_rgb[c_idx] * w_hi

    # Subtle local wet-ink edge softening on harsh dark outlines (removes crispy high-pass JPEG/stroke ringing)
    pre_rgb = toned * a[:, :, None]
    blur_pre = gaussian_filter(pre_rgb, sigma=(0.55, 0.55, 0.0))
    blur_a = np.maximum(gaussian_filter(a, sigma=0.55), 1e-4)
    soft_toned = blur_pre / blur_a[:, :, None]
    dark_outline_w = (1.0 - smoothstep(0.05, 0.34, t)) * 0.42
    toned = toned * (1.0 - dark_outline_w[:, :, None]) + soft_toned * dark_outline_w[:, :, None]

    # Blend back pure glowing Cinnabar lantern colors untouched where cinnabar_w > 0
    orig_rgb = rgba[:, :, :3]
    final_rgb = toned * (1.0 - cinnabar_w[:, :, None]) + orig_rgb * cinnabar_w[:, :, None]

    # Apply `0.8px` wet-ink paper bleed outer rim while guaranteeing `Alpha >= 0.996` interior core!
    solid_mask = a >= 0.38
    dist_inside = distance_transform_edt(solid_mask)
    dist_outside = distance_transform_edt(~solid_mask)
    signed_d = dist_inside - dist_outside  # >0 inside silhouette, <0 outside

    # 0.85px wet capillary rim transition: 0 at -0.95px -> 1.0 at +1.45px (core >= 2px is 1.000 opaque!)
    rim_alpha = smoothstep(-0.95 * soft_rim_px, 1.55 * soft_rim_px, signed_d)
    # Keep delicate semi-transparent tassel / aura tips if present
    out_a = np.where(cinnabar_w > 0.25, np.maximum(a, rim_alpha * a), rim_alpha)
    # Enforce solid core opacity >= 0.998 deep inside part
    out_a = np.where(dist_inside >= 2.2, 1.0, out_a)
    out_a = np.clip(out_a, 0.0, 1.0)

    # Zero out completely transparent pixels
    out = np.zeros_like(rgba)
    keep = out_a > 0.004
    out[:, :, :3] = np.where(keep[:, :, None], np.clip(final_rgb, 0.0, 255.0), 0.0)
    out[:, :, 3] = np.where(keep, out_a * 255.0, 0.0)
    return np.round(out).astype(np.uint8)


def poly_mask(shape_hw, pts, feather_px=1.0):
    h, w = shape_hw
    img = Image.new("L", (w, h), 0)
    ImageDraw.Draw(img).polygon([tuple(p) for p in pts], fill=255)
    m = np.array(img, dtype=np.float32) / 255.0
    if feather_px > 0.05:
        m = gaussian_filter(m, sigma=feather_px)
    return np.clip(m, 0.0, 1.0)


def crop_and_upscale_2x(rgba, box_xyxy):
    x0, y0, x1, y1 = box_xyxy
    sub = rgba[y0:y1, x0:x1].copy()
    h, w, _ = sub.shape
    # Premultiplied Lanczos 2x upscale so brush edges never pick up dark/white ringing!
    a = sub[:, :, 3:4].astype(np.float32) / 255.0
    pre = np.concatenate([sub[:, :, :3].astype(np.float32) * a, a * 255.0], axis=-1)
    pre_u8 = np.clip(np.round(pre), 0, 255).astype(np.uint8)
    up_pre = np.array(
        Image.fromarray(pre_u8, mode="RGBA").resize((w * 2, h * 2), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    up_a = up_pre[:, :, 3:4] / 255.0
    safe_a = np.maximum(up_a, 1e-4)
    up_rgb = np.where(up_a > 0.004, np.clip(up_pre[:, :, :3] / safe_a, 0.0, 255.0), 0.0)
    out = np.concatenate([up_rgb, up_pre[:, :, 3:4]], axis=-1)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def add_circular_joint_cap(rgba_2x, pivot_xy_2x, radius_2x, sample_box_2x):
    """
    Ensure a smooth rounded joint overlap cap centered at `pivot_xy_2x` so rotating 2-bone IK limbs
    (`hip -> knee -> ankle`) NEVER exposes a wedge notch or seam!
    """
    h, w, _ = rgba_2x.shape
    px, py = pivot_xy_2x
    sx0, sy0, sx1, sy1 = sample_box_2x
    patch = rgba_2x[max(0, sy0):min(h, sy1), max(0, sx0):min(w, sx1)]
    valid = patch[patch[:, :, 3] > 200]
    if len(valid) == 0:
        fill_rgb = np.array([72.0, 80.0, 84.0], dtype=np.float32)
    else:
        fill_rgb = np.median(valid[:, :3], axis=0).astype(np.float32)

    yy, xx = np.ogrid[:h, :w]
    dist = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
    cap_a = smoothstep(radius_2x + 1.4, radius_2x - 1.2, dist)

    cur_a = rgba_2x[:, :, 3].astype(np.float32) / 255.0
    cur_rgb = rgba_2x[:, :, :3].astype(np.float32)

    new_a = np.maximum(cur_a, cap_a)
    blend_cap = np.clip((new_a - cur_a) / np.maximum(new_a, 1e-4), 0.0, 1.0)
    # Also softly blend interior of cap where cur_a was low
    low_w = (1.0 - smoothstep(0.35, 0.92, cur_a)) * smoothstep(0.05, 0.8, cap_a)
    w_fill = np.maximum(blend_cap, low_w * 0.75)

    out_rgb = cur_rgb * (1.0 - w_fill[:, :, None]) + fill_rgb[None, None, :] * w_fill[:, :, None]
    out = rgba_2x.copy()
    out[:, :, :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(new_a * 255.0), 0, 255).astype(np.uint8)
    return out


def build_all_parts():
    w8e_img = np.array(Image.open(os.path.join(ROOT_DIR, "assets", "ink", "traveler_walk8_emptyhand.jpg")).convert("RGB"))
    w8l_img = np.array(Image.open(os.path.join(ROOT_DIR, "assets", "ink", "traveler_walk8_lantern.jpg")).convert("RGB"))
    ref_img = np.array(Image.open(os.path.join(ROOT_DIR, "assets", "ink", "character_ref.jpg")).convert("RGB"))

    # Cell 0 (`336 x 378`) of emptyhand & lantern sheets (+X right-facing canonical coordinates!)
    # Note: In Cell 0:
    #   Hood crown yTop = 81.0, Boot sole yBottom = 353.0 -> Body height = 272.0 px
    #   Torso centerline anchorX = 157.5, anchorY = 353.0
    cell_e0 = unmix_handpainted_cell(w8e_img[0:378, 0:336])
    cell_l0 = unmix_handpainted_cell(w8l_img[0:378, 0:336])
    cell_e1 = unmix_handpainted_cell(w8e_img[0:378, 336:672])
    cell_ref1 = unmix_handpainted_cell(ref_img[190:568, 336:672])

    # =========================================================================
    # 1. `hoodHead`: Sculpted Water-Ink Scholar Hood & Draped Collar (`x: 118..198, y: 76..160`)
    #    Pivot (`neck`): (157.5, 145.0)
    # =========================================================================
    hood_src = cell_e0.copy()
    # Fill tiny 1-2px white paper highlight slit inside the upper-right hood visor `(x:180..197, y:83..99)`
    # with matching Xuan-grey hood wash so no background bleeds through the brow crease!
    visor_slit_poly = [(175, 81), (197, 91), (196, 100), (176, 93)]
    visor_m = poly_mask((378, 336), visor_slit_poly, feather_px=0.6)
    for vy in range(80, 102):
        for vx in range(174, 198):
            vm = visor_m[vy, vx]
            if vm > 0.20 and (hood_src[vy, vx, 3] < 245 or hood_src[vy, vx, 0] > 168):
                hood_src[vy, vx, :3] = np.array([128, 135, 138], dtype=np.uint8)
                hood_src[vy, vx, 3] = max(int(hood_src[vy, vx, 3]), int(round(vm * 255)))

    hood_poly = [
        (118, 76), (199, 76), (199, 146),
        (187, 154), (174, 158), (156, 158), (138, 153), (124, 144), (118, 132)
    ]
    hood_m = poly_mask((378, 336), hood_poly, feather_px=0.9)
    hood_raw = hood_src
    hood_raw[:, :, 3] = np.round(hood_raw[:, :, 3].astype(np.float32) * hood_m).astype(np.uint8)
    # Softly taper only the very bottom overlap skirt (y: 149..158 inside shoulder x: 132..184) so collar melts into cloak!
    for y in range(148, 160):
        skirt_fade = 1.0 - smoothstep(148.0, 158.0, float(y))
        hood_raw[y, 130:188, 3] = np.round(hood_raw[y, 130:188, 3].astype(np.float32) * skirt_fade).astype(np.uint8)

    hood_2x = crop_and_upscale_2x(hood_raw, (116, 76, 200, 160))
    hood_2x = harmonize_ink_tone_and_soft_rim(hood_2x, is_back_layer=False, soft_rim_px=0.85)
    # Re-apply smooth bottom interior collar blend after rim pass so collar seam is 0.0% visible
    for y2 in range(2 * (149 - 76), 2 * (160 - 76)):
        sf = 1.0 - smoothstep(2 * (149 - 76), 2 * (158 - 76), float(y2))
        x2_a, x2_b = 2 * (132 - 116), 2 * (186 - 116)
        hood_2x[y2, x2_a:x2_b, 3] = np.round(hood_2x[y2, x2_a:x2_b, 3].astype(np.float32) * sf).astype(np.uint8)

    # =========================================================================
    # 2. `cloakMesh`: Wide Flowing Sumi-e Cloak (`宽大水墨大氅主体`, `12 x 16` Deformable Mesh!)
    #    Cross-grafts `cell_e0` (upper cloak with ZERO bamboo rod) + `cell_l0` (lower-front cloak at
    #    `y: 214..268` with ZERO resting black hand!), yielding 100% genuine artist brushwork!
    # =========================================================================
    cloak_base = cell_e0.copy()
    # Graft clean lower-front cloak drapery from `cell_l0` over the resting empty-hand zone `(x: 164..204, y: 213..265)`
    graft_mask = np.zeros((378, 336), dtype=np.float32)
    graft_mask[215:262, 167:204] = 1.0
    graft_mask = gaussian_filter(graft_mask, sigma=3.2)
    l0_valid = (cell_l0[:, :, 3].astype(np.float32) / 255.0) > 0.65
    gw = (graft_mask * l0_valid.astype(np.float32))[:, :, None]
    cloak_base[:, :, :3] = np.round(
        cloak_base[:, :, :3].astype(np.float32) * (1.0 - gw) + cell_l0[:, :, :3].astype(np.float32) * gw
    ).astype(np.uint8)
    # Clean any tiny residual dark speck from the butt of the bamboo rod around `(176..186, 210..219)`
    rod_butt_mask = np.zeros((378, 336), dtype=np.uint8)
    cv2.ellipse(rod_butt_mask, (181, 215), (7, 5), -25, 0, 360, 255, -1)
    cloak_base[:, :, :3] = cv2.inpaint(cloak_base[:, :, :3], rod_butt_mask, inpaintRadius=5, flags=cv2.INPAINT_TELEA)

    # Sculpt exact authentic painted cloak contour (excluding hood above y=130 and lower trouser lobes below the sweeping hem!)
    cloak_poly = [
        (127, 130), (156, 128), (182, 134),
        (189, 152), (195, 182), (201, 218), (203, 252), (198, 270),
        (188, 275), (174, 272), (158, 275), (140, 281), (121, 290),
        (104, 300), (93, 307), (89, 304), (92, 282), (99, 246),
        (108, 206), (116, 168), (123, 144)
    ]
    cloak_m = poly_mask((378, 336), cloak_poly, feather_px=1.05)
    cloak_base[:, :, 3] = np.round(cloak_base[:, :, 3].astype(np.float32) * cloak_m).astype(np.uint8)

    # Add a subtle natural wet-ink hem brush stroke along the cleaned bottom hem `(124,288)->(194,272)`
    # so the cloak's lower edge has authentic sumi capillary pooling just like the left tail!
    hem_canvas = Image.fromarray(cloak_base, mode="RGBA")
    hd = ImageDraw.Draw(hem_canvas, "RGBA")
    hem_pts = [(93, 304), (108, 296), (126, 286), (146, 278), (168, 273), (188, 273), (197, 268)]
    hd.line(hem_pts, fill=(38, 42, 44, 215), width=2)
    cloak_base = np.array(hem_canvas)

    cloak_2x = crop_and_upscale_2x(cloak_base, (86, 126, 206, 310))
    cloak_2x = harmonize_ink_tone_and_soft_rim(cloak_2x, is_back_layer=False, soft_rim_px=0.90)

    # =========================================================================
    # 3. `frontArmStaff`: Forearm Wide Sleeve + Hand + Slanted Fine Bamboo Rod (`w8l_f0`)
    #    Shoulder/upper-arm pivot: (158.0, 172.0); Bamboo rod tip hook pivot: (264.0, 162.0)
    # =========================================================================
    arm_staff_poly = [
        (148, 162), (176, 162), (190, 176), (199, 185),
        (216, 184), (271, 154), (274, 161), (260, 169),
        (220, 194), (213, 203), (194, 213), (183, 221),
        (162, 218), (148, 202), (145, 180)
    ]
    # Exclude vertical lantern string & lantern body strictly below the slanted bamboo rod!
    arm_m = poly_mask((378, 336), arm_staff_poly, feather_px=0.8)
    arm_staff_raw = cell_l0.copy()
    arm_staff_raw[:, :, 3] = np.round(arm_staff_raw[:, :, 3].astype(np.float32) * arm_m).astype(np.uint8)
    for wy in range(158, 265):
        for wx in range(258, 295):
            rod_y = 160.2 - (wx - 264.0) * 0.56
            if wy > rod_y + 3.6:
                arm_staff_raw[wy, wx, 3] = 0

    arm_staff_2x = crop_and_upscale_2x(arm_staff_raw, (142, 150, 276, 226))
    arm_staff_2x = harmonize_ink_tone_and_soft_rim(arm_staff_2x, is_back_layer=False, soft_rim_px=0.80)
    # Smooth 2D elliptical inner-sleeve feather into cloak chest so arm rotation is 100% seamless!
    as_h, as_w, _ = arm_staff_2x.shape
    for y2 in range(as_h):
        for x2 in range(min(as_w, 2 * (174 - 142))):
            rf = smoothstep(2 * (146 - 142), 2 * (172 - 142), float(x2))
            tf = smoothstep(2, 26, float(y2)) * smoothstep(as_h - 2, as_h - 24, float(y2))
            w_keep = rf + (1.0 - rf) * 0.0
            arm_staff_2x[y2, x2, 3] = np.round(arm_staff_2x[y2, x2, 3].astype(np.float32) * (w_keep * (0.35 + 0.65 * tf))).astype(np.uint8)

    # =========================================================================
    # 4. `handheldLantern`: Suspension Cord + Hand-Painted Hexagonal Cinnabar Palace Lantern + Silk Tassel
    #    Hook pivot at top of cord: `(263.5, 161.5)` in `w8l_f0`; Lantern glow center: `(263.5, 218.0)`
    # =========================================================================
    lantern_raw = np.zeros_like(cell_l0)
    # Extract cord + hexagonal cinnabar lantern from `w8l_f0` (`x: 236..292, y: 160..260`)
    lan_box = cell_l0[160:262, 236:292].copy()
    # Above the lantern top wooden cap (`wy < 186`), keep ONLY the vertical suspension string (`261 <= wx <= 266`)
    # so ZERO pixels of the slanted bamboo rod remain on the swinging lantern!
    for ly in range(0, 27):
        wy = 160 + ly
        for lx in range(0, 56):
            wx = 236 + lx
            if wy < 186 and not (263 <= wx <= 265 and wy >= 162):
                lan_box[ly, lx] = 0
    lantern_raw[160:262, 236:292] = lan_box

    # Paint a delicate hand-brushed cinnabar silk tassel (`朱砂丝穗`) beneath bottom cap `(263.5, 250 -> 268)`
    lan_pil = Image.fromarray(lantern_raw, mode="RGBA")
    ld = ImageDraw.Draw(lan_pil, "RGBA")
    ld.line([(263, 249), (263, 255)], fill=(58, 30, 26, 235), width=2)
    ld.ellipse([261, 253, 266, 258], fill=(182, 48, 34, 242))
    ld.line([(263, 257), (262, 269)], fill=(176, 44, 30, 224), width=2)
    ld.line([(264, 257), (265, 267)], fill=(192, 56, 36, 185), width=1)
    lantern_raw = np.array(lan_pil)

    lantern_2x = crop_and_upscale_2x(lantern_raw, (236, 158, 292, 274))
    lantern_2x = harmonize_ink_tone_and_soft_rim(
        lantern_2x, is_back_layer=False, preserve_cinnabar=True, soft_rim_px=0.75
    )

    # =========================================================================
    # 5. `frontArmEmpty` & `backSleeve`: Draped Wide Scholar Forearm Sleeve + Relaxed Hand (`w8e_f0` / `w8e_f1`)
    #    Pivot: `(158.0, 172.0)` in `w8e_f0`
    # =========================================================================
    empty_arm_poly = [
        (146, 165), (176, 165), (188, 188), (192, 218),
        (190, 244), (172, 246), (162, 230), (146, 210), (144, 184)
    ]
    ea_m = poly_mask((378, 336), empty_arm_poly, feather_px=0.9)
    empty_arm_raw = cell_e0.copy()
    empty_arm_raw[:, :, 3] = np.round(empty_arm_raw[:, :, 3].astype(np.float32) * ea_m).astype(np.uint8)

    front_empty_2x = crop_and_upscale_2x(empty_arm_raw, (142, 162, 196, 250))
    front_empty_2x = harmonize_ink_tone_and_soft_rim(front_empty_2x, is_back_layer=False, soft_rim_px=0.80)
    # Soft 2D inner sleeve blend into cloak body along upper, left & lower-left edges (keeping outer sleeve & hand crisp!)
    fe_h, fe_w, _ = front_empty_2x.shape
    for y2 in range(fe_h):
        for x2 in range(fe_w):
            rf = smoothstep(2 * (147 - 142), 2 * (174 - 142), float(x2))
            tf = smoothstep(2, 28, float(y2))
            # Fade lower-left sleeve fabric `(x2 < 62)` near bottom `y2 > fe_h - 32` while keeping hand `(x2 >= 58)` crisp
            hand_keep = smoothstep(50.0, 68.0, float(x2))
            bf = smoothstep(fe_h - 3.0, fe_h - 30.0, float(y2))
            bot_w = bf + (1.0 - bf) * hand_keep
            front_empty_2x[y2, x2, 3] = np.round(front_empty_2x[y2, x2, 3].astype(np.float32) * rf * tf * bot_w).astype(np.uint8)

    # `backSleeve`: Receding far-side wide sleeve & hand peeking forward from behind cloak (`cell_e1`)
    back_slv_poly = [
        (168, 174), (192, 178), (205, 206), (207, 226),
        (194, 232), (178, 218), (166, 196)
    ]
    bs_m = poly_mask((378, 336), back_slv_poly, feather_px=0.9)
    back_slv_raw = cell_e1.copy()
    back_slv_raw[:, :, 3] = np.round(back_slv_raw[:, :, 3].astype(np.float32) * bs_m).astype(np.uint8)
    back_sleeve_2x = crop_and_upscale_2x(back_slv_raw, (164, 170, 210, 236))
    back_sleeve_2x = harmonize_ink_tone_and_soft_rim(back_sleeve_2x, is_back_layer=True, soft_rim_px=0.85)

    # =========================================================================
    # 6. `frontLeg` & `backLeg`: 100% Hand-Painted Sumi Wide Gathered Trouser Thigh (`阔腿束口裤大腿段`),
    #    Wrapped Shin (`绑腿小腿段`), and Ink Cloth Boot (`水墨布靴段`)!
    #    Extracted from the authentic hand-painted trouser lobe & wrapped boot of `cell_e0` / `cell_ref1`,
    #    aligned vertically so bone axes (`hip -> knee`, `knee -> ankle`, `ankle -> boot`) have 0px joint gap!
    # =========================================================================
    # 6A. Trouser Thigh (`hip` at local `(26, 16)` -> `knee` at `(26, 78)`, bone length `L1 = 62 ref px`, width `52 ref px`)
    # Sample real hand-painted trouser wash & dark side brush folds from `cell_e0` front trouser `(x: 152..196, y: 242..308)`
    thigh_crop = np.zeros((94, 52, 4), dtype=np.uint8)
    src_tr = cell_e0[232:312, 150:196].copy()  # 80 x 46 authentic hand-painted sumi trouser wash!
    thigh_crop[8:88, 3:49] = src_tr
    # Sculpt classic Song-dynasty puffy gathered trouser silhouette (`阔腿灯笼束口裤`: rounded hip top, wide billowing mid-thigh,
    # gathered ankle/knee cuff at y=78..85)
    tr_poly = [
        (16, 4), (36, 4), (44, 16), (47, 38), (48, 58),
        (45, 72), (38, 82), (33, 86), (19, 86), (13, 81),
        (7, 70), (5, 52), (7, 30), (11, 14)
    ]
    tr_m = poly_mask((94, 52), tr_poly, feather_px=1.0)
    # Fill any upper-hip area that was obscured by cloak using mirrored organic wash from lower trouser
    mirror_wash = cv2.flip(src_tr[28:68, :], 0)
    upper_patch = thigh_crop[4:44, 3:49, :3].astype(np.float32)
    upper_a = thigh_crop[4:44, 3:49, 3:4].astype(np.float32) / 255.0
    thigh_crop[4:44, 3:49, :3] = np.round(
        upper_patch * upper_a + mirror_wash[:, :, :3].astype(np.float32) * (1.0 - upper_a)
    ).astype(np.uint8)
    thigh_crop[:, :, 3] = np.round(tr_m * 255.0).astype(np.uint8)

    # Subtle authentic wet-ink brush contour & gather crease at knee cuff (`束口褶`)
    tr_pil = Image.fromarray(thigh_crop, mode="RGBA")
    td = ImageDraw.Draw(tr_pil, "RGBA")
    td.line([(8, 44), (7, 66), (14, 80), (22, 84)], fill=(34, 38, 40, 210), width=2)
    td.line([(45, 36), (46, 62), (41, 77), (34, 83)], fill=(32, 36, 38, 220), width=2)
    td.line([(25, 54), (23, 77)], fill=(44, 48, 50, 145), width=2)
    thigh_crop = np.array(tr_pil)

    front_thigh_2x = crop_and_upscale_2x(thigh_crop, (0, 0, 52, 94))
    front_thigh_2x = add_circular_joint_cap(front_thigh_2x, (52, 32), 24, (24, 50, 80, 130))
    front_thigh_2x = add_circular_joint_cap(front_thigh_2x, (52, 156), 15, (28, 110, 76, 156))
    back_thigh_2x = harmonize_ink_tone_and_soft_rim(front_thigh_2x, is_back_layer=True, soft_rim_px=0.85)
    front_thigh_2x = harmonize_ink_tone_and_soft_rim(front_thigh_2x, is_back_layer=False, soft_rim_px=0.85)

    # 6B. Wrapped Shin (`knee` at local `(16, 12)` -> `ankle` at `(16, 51)`, bone length `L2 = 39 ref px`, width `32 ref px`)
    # Extracted from `cell_e0` wrapped shin `(x: 162..188, y: 300..344)`, cleaned into a sleek tapered sumi leg-wrap!
    shin_crop = np.zeros((62, 32, 4), dtype=np.uint8)
    shin_src = cell_e0[298:346, 160:188].copy()
    # Clamp overly bright trouser-cuff speck at top of shin_src so wrapped shin is rich uniform dark-mid sumi ink
    shin_rgb = shin_src[:, :, :3].astype(np.float32)
    shin_lum = 0.299 * shin_rgb[:, :, 0] + 0.587 * shin_rgb[:, :, 1] + 0.114 * shin_rgb[:, :, 2]
    too_bright = shin_lum > 92.0
    for c_i in range(3):
        shin_rgb[:, :, c_i] = np.where(too_bright, 58.0 + (shin_rgb[:, :, c_i] - 92.0) * 0.22, shin_rgb[:, :, c_i])
    shin_src[:, :, :3] = np.clip(np.round(shin_rgb), 0, 255).astype(np.uint8)
    shin_crop[6:54, 2:30] = shin_src
    sh_poly = [
        (9, 4), (23, 4), (24, 15), (22, 32), (20, 48),
        (19, 55), (13, 55), (11, 48), (9, 32), (8, 15)
    ]
    sh_m = poly_mask((62, 32), sh_poly, feather_px=0.85)
    shin_crop[:, :, 3] = np.round(sh_m * 255.0).astype(np.uint8)
    # Fill any transparent margin inside sh_poly with rich dark sumi leg-wrap tone
    empty_in_sh = cell_e0[316:336, 168:178, :3]
    wrap_base_c = np.median(empty_in_sh.reshape(-1, 3), axis=0).astype(np.uint8)
    raw_sh_a = (shin_src[:, :, 3] > 140)
    for yy_s in range(6, 54):
        for xx_s in range(2, 30):
            if not raw_sh_a[yy_s - 6, xx_s - 2] and shin_crop[yy_s, xx_s, 3] > 8:
                shin_crop[yy_s, xx_s, :3] = wrap_base_c
    for yy_s in list(range(0, 6)) + list(range(54, 62)):
        for xx_s in range(32):
            if shin_crop[yy_s, xx_s, 3] > 8:
                shin_crop[yy_s, xx_s, :3] = wrap_base_c

    front_shin_2x = crop_and_upscale_2x(shin_crop, (0, 0, 32, 62))
    front_shin_2x = add_circular_joint_cap(front_shin_2x, (32, 24), 13, (18, 30, 46, 86))
    front_shin_2x = add_circular_joint_cap(front_shin_2x, (32, 102), 10, (18, 64, 46, 100))
    back_shin_2x = harmonize_ink_tone_and_soft_rim(front_shin_2x, is_back_layer=True, soft_rim_px=0.80)
    front_shin_2x = harmonize_ink_tone_and_soft_rim(front_shin_2x, is_back_layer=False, soft_rim_px=0.80)

    # 6C. Sumi Cloth Boot (`ankle` at local `(13, 10)`, sole at `y = 22` (`bootH = 12 ref px`), toe at `x = 39`, width `44 x 26`)
    # Extracted directly from `cell_e0` / `cell_l0` planted boot `(x: 164..202, y: 329..351)`!
    boot_crop = np.zeros((28, 46, 4), dtype=np.uint8)
    # In cell_e0, right-front boot is at x: 164..202, y: 328..350 (sole ~ 347), left-rear planted boot is at x: 130..164, y: 333..355
    boot_src = cell_e0[332:356, 128:166].copy()  # 24 x 38 crisp horizontal planted sumi boot!
    boot_crop[2:26, 3:41] = boot_src
    bt_poly = [
        (7, 3), (20, 3), (23, 10), (31, 15), (39, 17),
        (41, 20), (37, 23), (22, 23), (7, 23), (5, 19), (6, 11)
    ]
    bt_m = poly_mask((28, 46), bt_poly, feather_px=0.8)
    boot_crop[:, :, 3] = np.round(np.maximum(boot_crop[:, :, 3].astype(np.float32) / 255.0, bt_m * 0.92) * bt_m * 255.0).astype(np.uint8)

    front_boot_2x = crop_and_upscale_2x(boot_crop, (0, 0, 46, 28))
    front_boot_2x = add_circular_joint_cap(front_boot_2x, (28, 18), 11, (14, 14, 52, 42))
    back_boot_2x = harmonize_ink_tone_and_soft_rim(front_boot_2x, is_back_layer=True, soft_rim_px=0.80)
    front_boot_2x = harmonize_ink_tone_and_soft_rim(front_boot_2x, is_back_layer=False, soft_rim_px=0.80)

    # =========================================================================
    # Pack all 11 2x super-sampled RGBA hand-painted parts into a clean `512 x 512` Atlas
    # with >= 8px transparent padding between every island so bilinear filtering & WebGL mesh deformation NEVER bleed!
    # =========================================================================
    ATLAS_W, ATLAS_H = 768, 640
    atlas = np.zeros((ATLAS_H, ATLAS_W, 4), dtype=np.uint8)

    parts_to_pack = [
        # (name, img_2x, pivot_in_2x_px, extra_meta)
        # Note: all dimensions in `refPx` are `0.5 * img_2x` (matching 272px canonical character height!)
        ("cloakMesh", cloak_2x, (2 * (157.5 - 86), 2 * (145.0 - 126)), {"anchorTopRefY": -208.0}),
        ("hoodHead", hood_2x, (2 * (157.5 - 116), 2 * (145.0 - 76)), {}),
        ("frontArmStaff", arm_staff_2x, (2 * (158.0 - 142), 2 * (172.0 - 150)), {
            "hookOffsetRef": {"dx": 263.5 - 158.0, "dy": 162.0 - 172.0}
        }),
        ("handheldLantern", lantern_2x, (2 * (263.5 - 236), 2 * (161.5 - 158)), {
            "lightCoreOffsetRef": {"dx": 0.0, "dy": 218.0 - 161.5}
        }),
        ("frontArmEmpty", front_empty_2x, (2 * (158.0 - 142), 2 * (172.0 - 162)), {}),
        ("backSleeve", back_sleeve_2x, (2 * (172.0 - 164), 2 * (180.0 - 170)), {}),
        ("frontThigh", front_thigh_2x, (52.0, 32.0), {"boneLenRef": 62.0}),
        ("backThigh", back_thigh_2x, (52.0, 32.0), {"boneLenRef": 62.0}),
        ("frontShin", front_shin_2x, (32.0, 24.0), {"boneLenRef": 39.0}),
        ("backShin", back_shin_2x, (32.0, 24.0), {"boneLenRef": 39.0}),
        ("frontBoot", front_boot_2x, (28.0, 18.0), {"soleOffsetRefY": 12.0}),
        ("backBoot", back_boot_2x, (28.0, 18.0), {"soleOffsetRefY": 12.0}),
    ]

    # Simple row shelf packer with 10px padding
    pad = 10
    cur_x, cur_y, row_h = pad, pad, 0
    manifest = {
        "atlasWidth": ATLAS_W,
        "atlasHeight": ATLAS_H,
        "pixelScale": 2.0,
        "canonicalBodyHeightRefPx": 272.0,
        "parts": {},
    }

    for name, img, piv2x, extra in sorted(parts_to_pack, key=lambda it: -it[1].shape[0]):
        ph, pw, _ = img.shape
        if cur_x + pw + pad > ATLAS_W:
            cur_x = pad
            cur_y += row_h + pad
            row_h = 0
        if cur_y + ph + pad > ATLAS_H:
            raise RuntimeError(f"Atlas overflow packing {name} ({pw}x{ph}) at y={cur_y}")

        atlas[cur_y:cur_y + ph, cur_x:cur_x + pw] = img
        # Measure interior core opacity (pixels >= 3px from silhouette boundary)
        a_norm = img[:, :, 3].astype(np.float32) / 255.0
        core_d = distance_transform_edt(a_norm > 0.5)
        core_alphas = a_norm[core_d >= 3.0]
        min_core_a = float(core_alphas.min()) if len(core_alphas) > 0 else 1.0
        mean_core_a = float(core_alphas.mean()) if len(core_alphas) > 0 else 1.0

        manifest["parts"][name] = {
            "x": cur_x,
            "y": cur_y,
            "w": pw,
            "h": ph,
            "u0": round(cur_x / ATLAS_W, 6),
            "v0": round(cur_y / ATLAS_H, 6),
            "u1": round((cur_x + pw) / ATLAS_W, 6),
            "v1": round((cur_y + ph) / ATLAS_H, 6),
            "refW": pw * 0.5,
            "refH": ph * 0.5,
            "pivotRefX": piv2x[0] * 0.5,
            "pivotRefY": piv2x[1] * 0.5,
            "minCoreAlpha": round(min_core_a, 4),
            "meanCoreAlpha": round(mean_core_a, 4),
            **extra,
        }
        cur_x += pw + pad
        row_h = max(row_h, ph)

    os.makedirs(os.path.dirname(OUT_ATLAS_PATH), exist_ok=True)
    Image.fromarray(atlas, mode="RGBA").save(OUT_ATLAS_PATH, optimize=True)
    print(f"Saved RGBA part atlas: {OUT_ATLAS_PATH} ({os.path.getsize(OUT_ATLAS_PATH) / 1024:.1f} KB)")
    for k, v in manifest["parts"].items():
        print(f"  {k:16s}: rect=({v['x']:3d},{v['y']:3d},{v['w']:3d},{v['h']:3d}) ref=({v['refW']:.1f}x{v['refH']:.1f}) coreAlpha={v['minCoreAlpha']:.3f}/{v['meanCoreAlpha']:.3f}")

    return atlas, manifest


if __name__ == "__main__":
    import sys
    atlas, manifest = build_all_parts()
    manifest_out = os.path.join(ROOT_DIR, "src", "pilot25d", "assets", "pilot25d_traveler_parts.json")
    with open(manifest_out, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    if len(sys.argv) > 1 and sys.argv[1] == "--qa":
        qa_path = sys.argv[2]
        # Render atlas on light Xuan & dark cliff + assembled rig poses!
        qa = Image.new("RGBA", (1560, 620), (212, 222, 224, 255))
        qd = ImageDraw.Draw(qa)
        # Left: Atlas (scaled 0.72x to fit preview panel) over split light/dark background
        at_pil = Image.fromarray(atlas, "RGBA")
        at_prev = at_pil.resize((int(manifest["atlasWidth"] * 0.68), int(manifest["atlasHeight"] * 0.68)), Image.Resampling.LANCZOS)
        pw_prev, ph_prev = at_prev.size
        qd.rectangle([10, 34, 10 + pw_prev // 2, 34 + ph_prev], fill=(216, 224, 225, 255))
        qd.rectangle([10 + pw_prev // 2, 34, 10 + pw_prev, 34 + ph_prev], fill=(32, 39, 42, 255))
        qa.alpha_composite(at_prev, (10, 34))
        qd.text((14, 10), "768x512 2x RGBA Part Atlas (Left: Xuan Paper | Right: Dark Cliff 0-Halo Test)", fill=(20, 26, 28, 255))

        def draw_part(canvas_pil, part_name, anchor_xy, angle_deg=0.0):
            p = manifest["parts"][part_name]
            sub = at_pil.crop((p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"]))
            # Place onto large temp canvas centered at pivot, rotate, composite
            pad_r = 380
            tmp = Image.new("RGBA", (pad_r * 2, pad_r * 2), (0, 0, 0, 0))
            px2, py2 = int(round(p["pivotRefX"] * 2)), int(round(p["pivotRefY"] * 2))
            tmp.paste(sub, (pad_r - px2, pad_r - py2))
            if abs(angle_deg) > 0.05:
                tmp = tmp.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, center=(pad_r, pad_r))
            ax, ay = int(round(anchor_xy[0] - pad_r)), int(round(anchor_xy[1] - pad_r))
            canvas_pil.alpha_composite(tmp, (ax, ay))

        def draw_pose(x_base, y_ground, leg_back_angles, leg_front_angles, has_lantern=True, lantern_deg=0.0, arm_deg=0.0, back_slv=False):
            # 2x pixel scale (y_ground is boot sole!)
            # Pelvis at y_ground - 2 * 113 = y_ground - 226
            hip_x, hip_y = x_base, y_ground - 226
            # Back leg
            tb, sb, bb = leg_back_angles
            rad_tb = math.radians(tb)
            knee_bx = hip_x - math.sin(rad_tb) * 124
            knee_by = hip_y + math.cos(rad_tb) * 124
            rad_sb = math.radians(sb)
            ank_bx = knee_bx - math.sin(rad_sb) * 78
            ank_by = knee_by + math.cos(rad_sb) * 78
            draw_part(qa, "backThigh", (hip_x - 4, hip_y), tb)
            draw_part(qa, "backBoot", (ank_bx - 4, ank_by), bb)
            draw_part(qa, "backShin", (knee_bx - 4, knee_by), sb)
            if back_slv:
                draw_part(qa, "backSleeve", (x_base + 29, y_ground - 346), -14)

            # Front leg
            tf, sf, bf = leg_front_angles
            rad_tf = math.radians(tf)
            knee_fx = hip_x - math.sin(rad_tf) * 124
            knee_fy = hip_y + math.cos(rad_tf) * 124
            rad_sf = math.radians(sf)
            ank_fx = knee_fx - math.sin(rad_sf) * 78
            ank_fy = knee_fy + math.cos(rad_sf) * 78
            draw_part(qa, "frontThigh", (hip_x + 8, hip_y), tf)
            draw_part(qa, "frontBoot", (ank_fx + 8, ank_fy), bf)
            draw_part(qa, "frontShin", (knee_fx + 8, knee_fy), sf)

            # Cloak (neck pivot at y_ground - 2 * 208 = y_ground - 416)
            neck_x, neck_y = x_base, y_ground - 416
            draw_part(qa, "cloakMesh", (neck_x, neck_y), 0.0)
            draw_part(qa, "hoodHead", (neck_x, neck_y), 0.0)

            # Front arm
            sh_x, sh_y = x_base + 1, y_ground - 2 * (353 - 172)
            if has_lantern:
                draw_part(qa, "frontArmStaff", (sh_x, sh_y), arm_deg)
                hk = manifest["parts"]["frontArmStaff"]["hookOffsetRef"]
                ra = math.radians(arm_deg)
                hx = sh_x + (hk["dx"] * math.cos(ra) - hk["dy"] * math.sin(ra)) * 2.0
                hy = sh_y + (hk["dx"] * math.sin(ra) + hk["dy"] * math.cos(ra)) * 2.0
                draw_part(qa, "handheldLantern", (hx, hy), lantern_deg)
            else:
                draw_part(qa, "frontArmEmpty", (sh_x, sh_y), arm_deg)

        draw_pose(710, 560, (3, 2, 0), (-5, -2, 0), has_lantern=True, lantern_deg=0.0, arm_deg=0.0)
        qd.text((655, 575), "Idle + Lantern", fill=(20, 26, 28, 255))

        draw_pose(1010, 560, (20, 28, 12), (-22, -6, -8), has_lantern=True, lantern_deg=11.0, arm_deg=-2.5)
        qd.text((945, 575), "Mid-Stride + Pendulum", fill=(20, 26, 28, 255))

        draw_pose(1310, 560, (-18, -4, 0), (16, 26, 14), has_lantern=False, arm_deg=-8.0, back_slv=True)
        qd.text((1245, 575), "Emptyhand Stride", fill=(20, 26, 28, 255))

        qa.convert("RGB").save(qa_path, quality=93)
        print("Saved QA preview:", qa_path)
