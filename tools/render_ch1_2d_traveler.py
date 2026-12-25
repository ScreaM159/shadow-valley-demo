#!/usr/bin/env python3
"""
Rebuild Authentic Hand-Painted Wet-Ink 2D Traveler Sprite Sheets (`tools/render_ch1_2d_traveler.py`)
Stage 1 GRIS Upgrade:
1. Eliminates double-ghosted optical-flow phantom legs (strictly single-source premultiplied cubic remapping!).
2. Upgrades 16-frame Walk cycle (`frames 0..15`) using genuine wide-stride hand-painted keyframes (`character_ref` + `traveler_walk8`)
   with planted sole baseline (`y_foot = 466 px`, 0 hover!), bold leg stride (~205 px in 512px cell), and GRIS-style billowing cloak wave!
3. Deep `#151D21` pine-soot silhouette contrast + softened pale-ink hem + 0.0 white fringe + rich glowing Cinnabar red lantern!
"""
from __future__ import annotations

from collections import deque
import math
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

INK_SRC_DIR = r"C:\Users\Administrator\Documents\shadow-valley\assets\ink"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d")
CELL_SZ = 512


def detect_sorted_boxes(sheet_rgb: np.ndarray, row_div: int = 300) -> list[tuple[int, int, int, int]]:
    border = np.concatenate([sheet_rgb[0, :], sheet_rgb[-1, :], sheet_rgb[:, 0], sheet_rgb[:, -1]], axis=0)
    bg = np.median(border, axis=0)
    diff = np.linalg.norm(sheet_rgb.astype(np.float32) - bg, axis=2)
    fg = cv2.morphologyEx((diff > 16.0).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    num, _, stats, _ = cv2.connectedComponentsWithStats(fg)
    boxes = []
    for i in range(1, num):
        x, y, bw, bh, area = stats[i]
        if area > 1200:
            boxes.append((int(x), int(y), int(x + bw), int(y + bh)))
    boxes.sort(key=lambda b: (b[1] // row_div, b[0]))
    return boxes


def extract_clean_handpainted_frame(crop_rgb: np.ndarray, has_lantern: bool) -> np.ndarray:
    """
    Zero-fringe Exterior Flood-Fill + Interior Aperture Flood + Unpremultiply Color Decontamination
    + Deep `#151D21` Pine-Soot Ink Silhouette Enhancement (preserving 100% glowing warm vermilion lantern!).
    """
    rgb = crop_rgb.astype(np.float32).copy()
    h, w, _ = rgb.shape

    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    can_flood = (lum >= 244.0) & (sat <= 10.0) & ((rgb[:, :, 0] - rgb[:, :, 2]) <= 11.0)

    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        if can_flood[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if can_flood[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if can_flood[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if can_flood[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for dy in (-1, 0, 1):
            ny = cy + dy
            if ny < 0 or ny >= h:
                continue
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                nx = cx + dx
                if 0 <= nx < w and not bg_mask[ny, nx] and can_flood[ny, nx]:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))

    # Only punch genuine large structural apertures (triangle under lantern cord `x > 0.48*w` or gap between legs `y > 0.72*h`),
    # NEVER punching artistic pale dry-brush highlights inside the hood, chest, or cloak folds!
    unvisited = can_flood & (~bg_mask)
    num_cc, cc_lbl, cc_stats, cc_cent = cv2.connectedComponentsWithStats(unvisited.astype(np.uint8), connectivity=8)
    pure_white = (min_c >= 251.0) & (sat <= 5.0)
    for cid in range(1, num_cc):
        area = cc_stats[cid, cv2.CC_STAT_AREA]
        cx_c, cy_c = cc_cent[cid]
        is_leg_or_staff_aperture = (cy_c > h * 0.74 and area >= 35) or (cx_c > w * 0.48 and area >= 80)
        if is_leg_or_staff_aperture:
            pocket = cc_lbl == cid
            if np.any(pure_white & pocket):
                bg_mask |= pocket

    fg = ~bg_mask
    dist_to_bg = ndimage.distance_transform_edt(fg).astype(np.float32)
    interior = dist_to_bg >= 2.2
    if not np.any(interior):
        interior = fg

    _, nearest_idx = ndimage.distance_transform_edt(~interior, return_indices=True)
    ref_rgb = rgb[nearest_idx[0], nearest_idx[1]]
    ref_lum = 0.299 * ref_rgb[:, :, 0] + 0.587 * ref_rgb[:, :, 1] + 0.114 * ref_rgb[:, :, 2]

    bg_ref_lum = 254.2
    denom = np.maximum(bg_ref_lum - np.minimum(ref_lum, 220.0), 18.0)
    alpha_lum = np.clip((bg_ref_lum - lum) / denom, 0.0, 1.0)
    alpha_chroma = np.clip(sat / 34.0, 0.0, 1.0)
    edge_alpha = np.maximum(alpha_lum, alpha_chroma)

    interior_ramp = np.clip((dist_to_bg - 2.2) / 1.75, 0.0, 1.0)
    alpha = np.where(fg, np.maximum(edge_alpha * 0.88, interior_ramp), 0.0)

    red_excess = rgb[:, :, 0] - rgb[:, :, 2]
    is_red_zone = red_excess > 7.0
    is_pale_warm_glow = has_lantern & is_red_zone & (lum > 172.0) & (rgb[:, :, 1] > 118.0)
    glow_a = (np.clip((red_excess - 11.5) / 72.0, 0.0, 1.0) ** 1.28) * 0.82
    alpha = np.where(is_pale_warm_glow & fg, glow_a, alpha)

    bg_vec = np.array([254.5, 254.5, 254.5], dtype=np.float32)[None, None, :]
    safe_a = np.maximum(alpha[:, :, None], 0.12)
    unpremult = (rgb - (1.0 - alpha[:, :, None]) * bg_vec) / safe_a
    edge_w = np.clip(1.0 - (dist_to_bg - 0.7) / 1.9, 0.0, 1.0)[:, :, None]
    clean_rgb = np.where(
        (dist_to_bg[:, :, None] < 2.6) & (~is_pale_warm_glow[:, :, None]),
        unpremult * (1.0 - 0.55 * edge_w) + ref_rgb * (0.55 * edge_w),
        rgb,
    )
    max_allowed = np.maximum(ref_rgb + 6.0, rgb * 0.76)
    clean_rgb = np.where(
        (dist_to_bg[:, :, None] < 2.3) & (~is_red_zone[:, :, None]),
        np.minimum(clean_rgb, max_allowed),
        clean_rgb,
    )
    clean_rgb = np.where(
        (is_pale_warm_glow & fg)[:, :, None],
        np.array([245.0, 92.0, 44.0], dtype=np.float32)[None, None, :],
        clean_rgb,
    )

    # Rich, bold GRIS x Song deep pine-soot `#151D21` (RGB 21, 29, 33) silhouette calibration
    # True Cinnabar lantern requires strong vermilion R-G > 24 & R-B > 40 in front zone (`x > 0.48*w`),
    # so warm sepia dry-brush strokes on the hood/cloak convert cleanly into deep pine-soot ink (ZERO tan blotches!)
    c_lum = 0.299 * clean_rgb[:, :, 0] + 0.587 * clean_rgb[:, :, 1] + 0.114 * clean_rgb[:, :, 2]
    xx_grid = np.arange(w, dtype=np.float32)[None, :]
    is_true_lantern = (
        bool(has_lantern)
        & (xx_grid >= w * 0.48)
        & ((clean_rgb[:, :, 0] - clean_rgb[:, :, 1]) > 24.0)
        & ((clean_rgb[:, :, 0] - clean_rgb[:, :, 2]) > 38.0)
    )
    not_lantern = ~is_true_lantern
    norm_l = np.clip(c_lum / 255.0, 0.0, 1.0)
    # Compress blotchy mid-greys into deep pine-soot `[21..96]` while keeping delicate wet-ink fold sheen!
    deep_l = 19.0 + (norm_l ** 1.65) * 86.0
    cool_ink = np.stack([deep_l * 0.78, deep_l * 0.98, np.minimum(255.0, deep_l * 1.07 + 3.0)], axis=2)
    clean_rgb = np.where(
        not_lantern[:, :, None],
        cool_ink,
        np.clip(clean_rgb * np.array([1.06, 0.98, 0.92]), 0.0, 255.0),
    )

    # Outer 3.5px silhouette band converges cleanly to `#151D21` (21, 29, 33) -> 0.0 white fringe!
    dist_band = np.clip((3.5 - dist_to_bg) / 2.6, 0.0, 1.0)[:, :, None]
    alpha_band = np.clip((0.90 - alpha) / 0.72, 0.0, 1.0)[:, :, None]
    edge_band = np.maximum(dist_band, alpha_band)
    pine_edge_col = np.array([21.0, 29.0, 33.0], dtype=np.float32)[None, None, :]
    clean_rgb = np.where(
        not_lantern[:, :, None] & (alpha[:, :, None] > 0.005),
        np.minimum(clean_rgb, clean_rgb * (1.0 - edge_band * 0.88) + pine_edge_col * (edge_band * 0.88)),
        clean_rgb,
    )

    blur_a = cv2.GaussianBlur(alpha, (3, 3), 0.68)
    alpha = np.where(is_red_zone, alpha, alpha * 0.76 + blur_a * 0.24)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(clean_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    return out


def strip_lantern_for_empty_stride(rgba_with_lantern: np.ndarray) -> np.ndarray:
    """
    Cleanly remove the protruding bamboo rod + hanging red lantern (`y < 0.72*h`) on the right of a `character_ref.jpg`
    wide-stride frame with ZERO leftover vertical pixels (`||`) and 100% intact front striding boot!
    """
    out = rgba_with_lantern.copy()
    h, w, _ = out.shape
    y_upper_end = int(h * 0.72)
    r, b, a = out[:, :, 0].astype(int), out[:, :, 2].astype(int), out[:, :, 3]
    red_xs = np.where((a[:y_upper_end, :] > 40) & ((r[:y_upper_end, :] - b[:y_upper_end, :]) > 35) & (r[:y_upper_end, :] > 120))[1]
    red_xs = red_xs[red_xs >= int(w * 0.55)]
    cut_right = int(red_xs.min()) - 6 if len(red_xs) > 0 else int(w * 0.64)
    out[:y_upper_end, max(int(w * 0.57), cut_right) :, :] = 0

    # In the wrist-to-rod zone (`x >= 0.50*w`, `y in 0.18*h..0.66*h`), erase any thin horizontal rod columns (`height <= 28px`)
    y0_rod, y1_rod = int(h * 0.18), int(h * 0.66)
    x_rod_start = int(w * 0.50)
    for cx in range(x_rod_start, w):
        col_slice = out[y0_rod:y1_rod, cx, 3] > 10
        if not np.any(col_slice):
            continue
        num_r, r_lbl, r_stats, _ = cv2.connectedComponentsWithStats(col_slice[:, None].astype(np.uint8))
        for rid in range(1, num_r):
            if r_stats[rid, cv2.CC_STAT_HEIGHT] <= 28:
                mask_col = r_lbl[:, 0] == rid
                out[y0_rod:y1_rod, cx, :][mask_col] = 0

    # Softly round off the wrist cuff where the rod was detached (`x in x_rod_start-4 .. x_rod_start+4`)
    cuff_slice = out[y0_rod:y1_rod, max(0, x_rod_start - 4) : min(w, x_rod_start + 5), 3].astype(np.float32)
    if cuff_slice.size > 0:
        out[y0_rod:y1_rod, max(0, x_rod_start - 4) : min(w, x_rod_start + 5), 3] = np.clip(
            cv2.GaussianBlur(cuff_slice, (5, 5), 1.0), 0, 255
        ).astype(np.uint8)

    # Purge any disconnected floating fragments left after rod removal (keep only main body connected component!)
    fg_bin = (out[:, :, 3] > 8).astype(np.uint8)
    num_c, lbl_c, stats_c, _ = cv2.connectedComponentsWithStats(fg_bin, connectivity=8)
    if num_c > 1:
        main_cid = 1 + int(np.argmax(stats_c[1:, cv2.CC_STAT_AREA]))
        out[lbl_c != main_cid] = 0
    return out


def sharpen_512_brushwork(cell_arr: np.ndarray) -> np.ndarray:
    f = cell_arr.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    rgb = f[:, :, :3]
    is_red = (rgb[:, :, 0] - rgb[:, :, 2]) > 16.0

    blur_rgb = cv2.GaussianBlur(rgb, (0, 0), 1.05)
    detail = (rgb - blur_rgb) * 0.52
    interior_w = np.clip((a - 0.55) / 0.35, 0.0, 1.0)
    rgb_sharp = np.clip(rgb + detail * interior_w, 0.0, 255.0)

    outer_w = np.clip((0.86 - a) / 0.66, 0.0, 1.0) * (~is_red[:, :, None]).astype(np.float32)
    pine_rim = np.array([21.0, 29.0, 33.0], dtype=np.float32)[None, None, :]
    rgb_final = rgb_sharp * (1.0 - outer_w * 0.80) + pine_rim * (outer_w * 0.80)

    out = cell_arr.copy()
    out[:, :, :3] = np.clip(np.round(rgb_final), 0, 255).astype(np.uint8)
    return out


def align_into_512_cell(
    rgba: np.ndarray,
    target_char_h: int = 396,
    foot_baseline_y: int = 466,
    torso_center_x: int = 208,
    lift_px: int = 0,
) -> tuple[np.ndarray, tuple[float, float]]:
    a = rgba[:, :, 3]
    r, b = rgba[:, :, 0].astype(int), rgba[:, :, 2].astype(int)
    body_mask = (a > 100) & ((r - b) < 25)
    bys, _ = np.where(body_mask)
    if len(bys) == 0:
        return np.zeros((CELL_SZ, CELL_SZ, 4), dtype=np.uint8), (96.0, 88.0)

    y_top, y_bot = int(bys.min()), int(bys.max())
    raw_h = max(1, y_bot - y_top + 1)
    scale = target_char_h / float(raw_h)

    nw = max(1, int(round(rgba.shape[1] * scale)))
    nh = max(1, int(round(rgba.shape[0] * scale)))
    pil_scaled = Image.fromarray(rgba, mode="RGBA").resize((nw, nh), Image.Resampling.LANCZOS)
    sc_arr = np.array(pil_scaled, dtype=np.uint8)

    sa = sc_arr[:, :, 3]
    sr, sb = sc_arr[:, :, 0].astype(int), sc_arr[:, :, 2].astype(int)
    s_body = (sa > 100) & ((sr - sb) < 25)
    sbys, _ = np.where(s_body)
    sy_top, sy_bot = int(sbys.min()), int(sbys.max())

    # Align upper hood/shoulder centroid (`12%..48%` height) so trailing cloak never shifts torso center!
    t_y0 = sy_top + int((sy_bot - sy_top) * 0.12)
    t_y1 = sy_top + int((sy_bot - sy_top) * 0.48)
    torso_band = s_body[t_y0:t_y1, :]
    _, tb_xs = np.where(torso_band)
    torso_cx = float(np.percentile(tb_xs, 52)) if len(tb_xs) > 0 else nw * 0.35

    paste_x = int(round(torso_center_x - torso_cx))
    paste_y = int(round((foot_baseline_y - lift_px) - sy_bot))

    cell = Image.new("RGBA", (CELL_SZ, CELL_SZ), (0, 0, 0, 0))
    cell.alpha_composite(pil_scaled, (paste_x, paste_y))
    cell_arr = sharpen_512_brushwork(np.array(cell, dtype=np.uint8))

    sh_y = paste_y + sy_top + int((sy_bot - sy_top) * 0.235)
    sh_y = max(0, min(CELL_SZ - 1, sh_y))
    row_xs = np.where(cell_arr[sh_y, :, 3] > 110)[0]
    sh_x = float(row_xs.min() + 20.0) if len(row_xs) > 0 else float(torso_center_x - 28.0)
    return cell_arr, (sh_x * 0.5, float(sh_y) * 0.5)


def premul_remap(cell: np.ndarray, map_x: np.ndarray, map_y: np.ndarray) -> np.ndarray:
    """Single-source premultiplied-alpha cubic remap -> 100% razor-sharp limbs, ZERO double-ghosting, ZERO dark halo!"""
    f = cell.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    pm = np.concatenate([f[:, :, :3] * a, a], axis=2)
    warped_pm = cv2.remap(pm, map_x, map_y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    wa = np.clip(warped_pm[:, :, 3:4], 0.0, 1.0)
    wrgb = np.clip(warped_pm[:, :, :3] / np.maximum(wa, 1e-4), 0.0, 255.0)
    out = np.zeros_like(cell)
    out[:, :, :3] = np.round(wrgb).astype(np.uint8)
    out[:, :, 3] = np.round(wa[:, :, 0] * 255.0).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    return sharpen_512_brushwork(out)


def sculpt_gris_gait_frame(
    base_cell: np.ndarray,
    cycle_phase_rad: float,
    cloak_trail_px: float,
    stride_expand: float,
    bob_y_px: float,
    foot_baseline_y: int = 466,
) -> np.ndarray:
    """
    Apply GRIS-style flowing rear-cloak wave + crisp lower-leg stride expansion around `x_pivot = 208`
    while keeping the bamboo lantern staff & hood crisp and locking planted soles to `foot_baseline_y`!
    """
    h, w, _ = base_cell.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Protect front hand, bamboo rod & hanging red lantern (`x > 258`) from cloak/leg warp!
    rear_cloak_mask = (
        np.clip((228.0 - xx) / 72.0, 0.0, 1.0)
        * np.clip((yy - 145.0) / 165.0, 0.0, 1.0)
        * np.clip((432.0 - yy) / 38.0, 0.0, 1.0)
    )
    # Traveling silk wave down the trailing cloak hem (backward = negative X)
    cloak_wave = (
        cloak_trail_px * (0.68 + 0.32 * np.sin(cycle_phase_rad * 2.0 - (yy - 160.0) * 0.024))
    ) * rear_cloak_mask

    # Crisp lower-body horizontal stride stretch (`y in 295..468`, smoothly zeroed above waist and past lantern `x > 335`)
    leg_zone_y = np.clip((yy - 295.0) / 95.0, 0.0, 1.0)
    lantern_guard_x = 1.0 - np.clip((xx - 315.0) / 32.0, 0.0, 1.0)
    dx_stride = (xx - 208.0) * stride_expand * leg_zone_y * lantern_guard_x

    # Inverse mapping: to push cloak left (`-cloak_wave`) and expand stride (`+dx_stride`), sample from `xx + cloak_wave - dx_stride`
    map_x = xx + cloak_wave - dx_stride / max(1.0 + stride_expand, 0.35)
    # Subtle upper-body gait bob while keeping lowest foot row stable
    upper_bob_w = np.clip((445.0 - yy) / 120.0, 0.0, 1.0)
    map_y = yy - bob_y_px * upper_bob_w

    warped = premul_remap(base_cell, map_x.astype(np.float32), map_y.astype(np.float32))

    # Re-plant lowest body/boot pixel cleanly onto `foot_baseline_y` so planted feet NEVER float or sink!
    r_c, b_c, a_c = warped[:, :, 0].astype(int), warped[:, :, 2].astype(int), warped[:, :, 3]
    ys_b = np.where((a_c > 100) & ((r_c - b_c) < 25))[0]
    if len(ys_b) > 0:
        dy_fix = foot_baseline_y - int(ys_b.max())
        if dy_fix != 0 and abs(dy_fix) <= 18:
            shifted = np.zeros_like(warped)
            if dy_fix > 0:
                shifted[dy_fix:, :, :] = warped[: h - dy_fix, :, :]
            else:
                shifted[: h + dy_fix, :, :] = warped[-dy_fix:, :, :]
            warped = shifted
    return warped


def breathing_idle_variant(base_cell: np.ndarray, phase_rad: float) -> np.ndarray:
    h, w, _ = base_cell.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    hem_weight = (
        np.clip((238.0 - xx) / 85.0, 0.25, 1.0)
        * np.clip((yy - 175.0) / 210.0, 0.0, 1.0)
        * np.clip((436.0 - yy) / 48.0, 0.0, 1.0)
    )
    breath_y = math.sin(phase_rad) * 1.8 * np.clip((430.0 - yy) / 280.0, 0.0, 1.0)
    breeze_x = np.sin(phase_rad + yy * 0.016) * 4.2 * hem_weight
    return premul_remap(base_cell, (xx - breeze_x).astype(np.float32), (yy + breath_y).astype(np.float32))


def build_sheet(is_lantern: bool) -> dict:
    walk8_path = os.path.join(
        INK_SRC_DIR,
        "traveler_walk8_lantern.jpg" if is_lantern else "traveler_walk8_emptyhand.jpg",
    )
    ref4_path = os.path.join(INK_SRC_DIR, "character_ref.jpg")

    walk8_rgb = np.array(Image.open(walk8_path).convert("RGB"))
    ref4_rgb = np.array(Image.open(ref4_path).convert("RGB"))

    boxes8 = detect_sorted_boxes(walk8_rgb, row_div=300)
    boxes4 = detect_sorted_boxes(ref4_rgb, row_div=400)
    assert len(boxes8) == 8, f"Expected 8 walk frames, got {len(boxes8)}"
    assert len(boxes4) == 4, f"Expected 4 character_ref frames, got {len(boxes4)}"

    pad = 12
    h8, w8, _ = walk8_rgb.shape
    walk8_cells = []
    shoulders = []
    for x0, y0, x1, y1 in boxes8:
        crop = walk8_rgb[max(0, y0 - pad) : min(h8, y1 + pad), max(0, x0 - pad) : min(w8, x1 + pad)]
        clean = extract_clean_handpainted_frame(crop, has_lantern=is_lantern)
        cell, sh_pt = align_into_512_cell(clean, target_char_h=396, foot_baseline_y=466, torso_center_x=208)
        walk8_cells.append(cell)
        shoulders.append(sh_pt)

    hr, wr, _ = ref4_rgb.shape
    ref4_grounded = []
    ref4_airborne = []
    for idx_r, (x0, y0, x1, y1) in enumerate(boxes4):
        crop = ref4_rgb[max(0, y0 - pad) : min(hr, y1 + pad), max(0, x0 - pad) : min(wr, x1 + pad)]
        clean = extract_clean_handpainted_frame(crop, has_lantern=True)
        if not is_lantern:
            clean = strip_lantern_for_empty_stride(clean)
        g_cell, _ = align_into_512_cell(clean, target_char_h=396, foot_baseline_y=466, torso_center_x=208, lift_px=0)
        a_cell, _ = align_into_512_cell(
            clean, target_char_h=396, foot_baseline_y=466, torso_center_x=208, lift_px=[0, 8, 16, 6][idx_r]
        )
        ref4_grounded.append(g_cell)
        ref4_airborne.append(a_cell)

    # 16-Frame Crisp GRIS-Style Wide-Stride Walk Cycle (`frames 0..15`, ZERO optical-flow double-foot ghosting!):
    # Half-cycle A (frames 0..7): Wide Contact A (`ref4[1]`) -> Down/Recoil (`walk8[3]`) -> Lifted-Knee Pass (`ref4[2]`) -> High Reach (`walk8[3]`/reach)
    # Half-cycle B (frames 8..15): Wide Contact B (`ref4[3]`) -> Down/Recoil (`walk8[7]`) -> Lifted-Knee Pass (`ref4[2]`) -> High Reach (`walk8[6]`/reach)
    gait_recipe = [
        # (source_cell, cloak_trail_px, stride_expand, bob_y_px)
        (ref4_grounded[1], 18.0, 0.08,  1.5),  # F00: Full wide-stride Contact A (heel strike!)
        (ref4_grounded[1], 22.0, -0.06, 3.5),  # F01: Weight absorption / Down A
        (walk8_cells[3],   24.0, 0.34,  4.0),  # F02: Mid-stance push A
        (walk8_cells[3],   20.0, 0.16,  1.5),  # F03: Pre-pass transition A
        (ref4_grounded[2], 16.0, 0.02, -2.5),  # F04: Lifted-knee Passing A (high point!)
        (ref4_grounded[2], 19.0, 0.18, -3.0),  # F05: Swing-through A
        (walk8_cells[7],   21.0, 0.36, -1.0),  # F06: Forward leg reach A
        (ref4_grounded[3], 17.0, -0.08, 0.5),  # F07: Pre-contact extension -> B
        (ref4_grounded[3], 16.0, 0.08,  1.5),  # F08: Full wide-stride Contact B (opposite heel strike!)
        (ref4_grounded[3], 21.0, -0.06, 3.5),  # F09: Weight absorption / Down B
        (walk8_cells[7],   24.0, 0.38,  4.0),  # F10: Mid-stance push B
        (walk8_cells[6],   20.0, 0.22,  1.5),  # F11: Pre-pass transition B
        (ref4_grounded[2], 17.0, 0.05, -2.5),  # F12: Lifted-knee Passing B (high point!)
        (ref4_grounded[2], 20.0, 0.20, -3.0),  # F13: Swing-through B
        (walk8_cells[3],   22.0, 0.38, -1.0),  # F14: Forward leg reach B
        (ref4_grounded[1], 17.0, -0.08, 0.5),  # F15: Pre-contact extension -> A
    ]

    frames_28: list[np.ndarray] = []
    for idx_f, (src_c, trail_px, s_exp, bob_y) in enumerate(gait_recipe):
        ph = (idx_f / 16.0) * math.tau
        frames_28.append(sculpt_gris_gait_frame(src_c, ph, trail_px, s_exp, bob_y, foot_baseline_y=466))

    # 16..23: 8-frame living Idle cycle with gentle cloak breeze
    for k in range(8):
        frames_28.append(breathing_idle_variant(walk8_cells[0], (k / 8.0) * math.tau))

    # 24..27: 4-frame Airborne Leap / Cloak Sweep
    for k in range(4):
        frames_28.append(ref4_airborne[k])

    cols, rows = 7, 4
    sheet = np.zeros((rows * CELL_SZ, cols * CELL_SZ, 4), dtype=np.uint8)
    foot_ys = []
    boot_spans = []
    for idx, cell in enumerate(frames_28):
        if idx < 24:
            r_c, b_c, a_c = cell[:, :, 0].astype(int), cell[:, :, 2].astype(int), cell[:, :, 3]
            ys_b = np.where((a_c > 100) & ((r_c - b_c) < 25))[0]
            if len(ys_b):
                foot_ys.append(int(ys_b.max()))
        if idx < 16:
            _, bxs = np.where(cell[430:468, :, 3] > 100)
            if len(bxs):
                boot_spans.append(int(bxs.max() - bxs.min()))
        gx = (idx % cols) * CELL_SZ
        gy = (idx // cols) * CELL_SZ
        sheet[gy : gy + CELL_SZ, gx : gx + CELL_SZ] = cell

    out_fn = "traveler_2d_lantern.png" if is_lantern else "traveler_2d_empty.png"
    Image.fromarray(sheet, mode="RGBA").save(os.path.join(OUT_DIR, out_fn), optimize=True)

    avg_sh_x = float(np.median([p[0] for p in shoulders]))
    avg_sh_y = float(np.median([p[1] for p in shoulders]))
    return {
        "foot_y_min": min(foot_ys),
        "foot_y_max": max(foot_ys),
        "foot_y_median": int(np.median(foot_ys)),
        "walk_boot_span_min": min(boot_spans),
        "walk_boot_span_max": max(boot_spans),
        "shoulder_px_in_256": [round(avg_sh_x, 1), round(avg_sh_y, 1)],
    }


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Building Stage-1 GRIS wide-stride wet-ink 2D traveler sheets...")
    stats_empty = build_sheet(False)
    stats_lantern = build_sheet(True)
    print("Empty hand-painted sheet:", stats_empty)
    print("Lantern hand-painted sheet:", stats_lantern)

    e_im = Image.open(os.path.join(OUT_DIR, "traveler_2d_empty.png")).convert("RGBA")
    l_im = Image.open(os.path.join(OUT_DIR, "traveler_2d_lantern.png")).convert("RGBA")
    prev = Image.new("RGBA", (CELL_SZ * 8, CELL_SZ * 2), (239, 235, 224, 255))
    pdraw = ImageDraw.Draw(prev)
    for col_i, f_idx in enumerate([0, 2, 4, 6, 8, 12, 16, 25]):
        if col_i >= 4:
            pdraw.rectangle([col_i * CELL_SZ, 0, (col_i + 1) * CELL_SZ - 1, CELL_SZ * 2 - 1], fill=(198, 204, 201, 255))
        sx = (f_idx % 7) * CELL_SZ
        sy = (f_idx // 7) * CELL_SZ
        prev.alpha_composite(e_im.crop((sx, sy, sx + CELL_SZ, sy + CELL_SZ)), (col_i * CELL_SZ, 0))
        prev.alpha_composite(l_im.crop((sx, sy, sx + CELL_SZ, sy + CELL_SZ)), (col_i * CELL_SZ, CELL_SZ))
    fy = stats_empty["foot_y_median"]
    pdraw.line([(0, fy), (CELL_SZ * 8, fy)], fill=(186, 52, 34, 190), width=1)
    pdraw.line([(0, CELL_SZ + fy), (CELL_SZ * 8, CELL_SZ + fy)], fill=(186, 52, 34, 190), width=1)
    diag_p = os.path.join(PROJECT_ROOT, "shots", "_diag_ch1_2d_traveler.jpg")
    prev.convert("RGB").save(diag_p, quality=92)
    print(f"Saved 512x512/frame GRIS wide-stride traveler diagnostic strip to: {diag_p}")


if __name__ == "__main__":
    main()
