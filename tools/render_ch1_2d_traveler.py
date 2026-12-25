#!/usr/bin/env python3
"""
Rebuild Authentic Hand-Painted Wet-Ink 2D Traveler Sprite Sheets (`tools/render_ch1_2d_traveler.py`)
Replaces the 3D Blender plastic render with the original hand-painted Northern Song wet-ink concept art
from `C:/Users/Administrator/Documents/shadow-valley/assets/ink/` (strictly READ-ONLY!):
- `traveler_walk8_emptyhand.jpg` (8 hand-painted walk/idle frames, empty-handed)
- `traveler_walk8_lantern.jpg` (8 hand-painted walk/idle frames, carrying glowing vermilion lantern)
- `character_ref.jpg` (4 expressive wide-stride / leap cloak frames)

Pipeline:
1. Exterior Flood-Fill + Unpremultiply Color Decontamination -> 0.0 white fringe on Xuan paper & dark rock!
2. Torso horizontal centroid alignment (`x_torso = 104 px`) + planted sole baseline (`y_foot = 233 px`) -> 0 jitter, 0 slip!
3. Deepened pine-soot hood cavity & rich wet-ink robe core contrast so traveler stands out against pale mountain rock!
4. Silky supersampled anti-aliased bamboo lantern staff + 100% rich warm glowing vermilion lantern!
5. Packs 28 frames (`16 Walk + 8 Idle + 4 Wide-Stride Jump`) into `7x4` (`1792x1024`, `256x256`/cell) RGBA sheets:
   - `res://assets/ch1_2d/traveler_2d_empty.png`
   - `res://assets/ch1_2d/traveler_2d_lantern.png`
"""
from __future__ import annotations

from collections import deque
import json
import math
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

INK_SRC_DIR = r"C:\Users\Administrator\Documents\shadow-valley\assets\ink"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d")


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
    + Pine-Soot Ink Core Contrast Enhancement (preserving 100% glowing warm vermilion lantern!).
    """
    rgb = crop_rgb.astype(np.float32).copy()
    h, w, _ = rgb.shape

    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Candidate white background pixels (protects warm orange-red lantern halo where R - B > 10!)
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

    # Punch enclosed pure-white gaps (between legs, between arm/staff/cord and cloak!)
    unvisited = can_flood & (~bg_mask)
    num_cc, cc_lbl, cc_stats, _ = cv2.connectedComponentsWithStats(unvisited.astype(np.uint8), connectivity=8)
    pure_white = (min_c >= 250.0) & (sat <= 5.0)
    for cid in range(1, num_cc):
        if cc_stats[cid, cv2.CC_STAT_AREA] >= 5:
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

    # Convert pale peach paper-glow around red lantern into smooth zero-ring warm vermilion candle aura!
    # `can_flood` stops at `R - B > 11.0`, so setting `is_red_zone` to `R - B > 7.0` and starting `glow_a` at `R - B = 11.5`
    # guarantees `alpha == 0.0` at the outer boundary and 100% pure vermilion RGB with ZERO pale ring!
    red_excess = rgb[:, :, 0] - rgb[:, :, 2]
    is_red_zone = red_excess > 7.0
    is_pale_warm_glow = has_lantern & is_red_zone & (lum > 172.0) & (rgb[:, :, 1] > 118.0)
    glow_a = (np.clip((red_excess - 11.5) / 76.0, 0.0, 1.0) ** 1.35) * 0.76
    alpha = np.where(is_pale_warm_glow & fg, glow_a, alpha)

    # Unpremultiply / Color Decontamination on silhouette boundary
    bg_vec = np.array([254.5, 254.5, 254.5], dtype=np.float32)[None, None, :]
    safe_a = np.maximum(alpha[:, :, None], 0.12)
    unpremult = (rgb - (1.0 - alpha[:, :, None]) * bg_vec) / safe_a
    edge_w = np.clip(1.0 - (dist_to_bg - 0.7) / 1.9, 0.0, 1.0)[:, :, None]
    clean_rgb = np.where(
        (dist_to_bg[:, :, None] < 2.6) & (~is_pale_warm_glow[:, :, None]),
        unpremult * (1.0 - 0.55 * edge_w) + ref_rgb * (0.55 * edge_w),
        rgb,
    )
    max_allowed = np.maximum(ref_rgb + 8.0, rgb * 0.80)
    clean_rgb = np.where(
        (dist_to_bg[:, :, None] < 2.3) & (~is_red_zone[:, :, None]),
        np.minimum(clean_rgb, max_allowed),
        clean_rgb,
    )
    clean_rgb = np.where(
        (is_pale_warm_glow & fg)[:, :, None],
        np.array([242.0, 90.0, 44.0], dtype=np.float32)[None, None, :],
        clean_rgb,
    )

    # Deepen Pine-Soot Ink Core & Hood Cavity Contrast (exclusively on non-red ink pixels!)
    # Aligned to cool cyan-sage pine-soot ink (`#1D2427`, matching weeping willow & bamboo, 0 purple-grey cast!)
    c_lum = 0.299 * clean_rgb[:, :, 0] + 0.587 * clean_rgb[:, :, 1] + 0.114 * clean_rgb[:, :, 2]
    not_lantern = ~((clean_rgb[:, :, 0] - clean_rgb[:, :, 2]) > 12.0)
    norm_l = np.clip(c_lum / 255.0, 0.0, 1.0)
    deep_l = (norm_l ** 1.24) * 234.0
    cool_ink = np.stack([deep_l * 0.90, deep_l * 1.00, np.minimum(255.0, deep_l * 1.03 + 2.0)], axis=2)
    clean_rgb = np.where(not_lantern[:, :, None], cool_ink, np.clip(clean_rgb * np.array([1.04, 0.98, 0.94]), 0.0, 255.0))

    # Converge outer 3.4px silhouette band (`dist_to_bg < 3.4` or `alpha < 0.90`) toward deep pine-soot `#1E2528` (RGB 30, 37, 40) -> 0.0 white JPEG halo!
    dist_band = np.clip((3.4 - dist_to_bg) / 2.6, 0.0, 1.0)[:, :, None]
    alpha_band = np.clip((0.90 - alpha) / 0.72, 0.0, 1.0)[:, :, None]
    edge_band = np.maximum(dist_band, alpha_band)
    pine_edge_col = np.array([30.0, 37.0, 40.0], dtype=np.float32)[None, None, :]
    clean_rgb = np.where(
        not_lantern[:, :, None] & (alpha[:, :, None] > 0.005),
        np.minimum(clean_rgb, clean_rgb * (1.0 - edge_band * 0.85) + pine_edge_col * (edge_band * 0.85)),
        clean_rgb,
    )

    # 1.1px raw-Xuan soft edge feather on outer ink boundary
    blur_a = cv2.GaussianBlur(alpha, (3, 3), 0.70)
    alpha = np.where(is_red_zone, alpha, alpha * 0.74 + blur_a * 0.26)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(clean_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 4] = 0
    return out


def strip_lantern_for_empty_stride(rgba_with_lantern: np.ndarray) -> np.ndarray:
    """
    Cleanly remove the bamboo rod + hanging red lantern on the right of a `character_ref.jpg`
    wide-stride frame so `traveler_2d_empty.png` gets the exact same expressive jump/stride poses!
    """
    out = rgba_with_lantern.copy()
    h, w, _ = out.shape
    # Body cloak ends before ~58% width in `character_ref` crops (body is ~130px wide, rod+lantern extend to ~235px)
    r, b, a = out[:, :, 0].astype(int), out[:, :, 2].astype(int), out[:, :, 3]
    # Locate red lantern strictly on the front/right 38% of the crop (`x >= 0.60*w` and strong vermilion `r - b > 60`)
    red_xs = np.where((a > 60) & ((r - b) > 60) & (r > 150))[1]
    red_xs = red_xs[red_xs >= int(w * 0.60)]
    if len(red_xs) > 0:
        lan_min_x = int(red_xs.min())
        out[:, max(int(w * 0.62), lan_min_x - 8) :, :] = 0
        for cx in range(int(w * 0.54), max(int(w * 0.62), lan_min_x - 8)):
            col_fg = out[:, cx, 3] > 25
            num_r, r_lbl, r_stats, _ = cv2.connectedComponentsWithStats(col_fg[:, None].astype(np.uint8))
            for rid in range(1, num_r):
                run_h = r_stats[rid, cv2.CC_STAT_HEIGHT]
                run_y = r_stats[rid, cv2.CC_STAT_TOP]
                if run_h <= 15 and int(h * 0.25) <= run_y <= int(h * 0.62):
                    out[r_lbl[:, 0] == rid, cx, :] = 0
    return out


CELL_SZ = 512


def sharpen_512_brushwork(cell_arr: np.ndarray) -> np.ndarray:
    """
    Edge-preserving Northern Song ink brushwork sharpener at 512x512 resolution:
    Crisps fine cloak folds, hood contours, and bamboo lantern staff in Premultiplied space
    while re-clamping outer feathered pixels (`alpha < 215`) to `#1E2528` so ZERO white halo can ever form!
    """
    f = cell_arr.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    rgb = f[:, :, :3]
    is_red = (rgb[:, :, 0] - rgb[:, :, 2]) > 16.0

    # Sharpen interior RGB luminance (`a > 0.72`) via subtle unsharp mask so 512px brush lines match willow/bamboo crispness
    blur_rgb = cv2.GaussianBlur(rgb, (0, 0), 1.05)
    detail = (rgb - blur_rgb) * 0.58
    interior_w = np.clip((a - 0.55) / 0.35, 0.0, 1.0)
    rgb_sharp = np.clip(rgb + detail * interior_w, 0.0, 255.0)

    # Enforce dark pine-soot `#1E2528` (`30, 37, 40`) on outer feathered alpha band (`a < 0.85`)
    outer_w = np.clip((0.85 - a) / 0.65, 0.0, 1.0) * (~is_red[:, :, None]).astype(np.float32)
    pine_rim = np.array([30.0, 37.0, 40.0], dtype=np.float32)[None, None, :]
    rgb_final = rgb_sharp * (1.0 - outer_w * 0.75) + pine_rim * (outer_w * 0.75)

    out = cell_arr.copy()
    out[:, :, :3] = np.clip(np.round(rgb_final), 0, 255).astype(np.uint8)
    return out


def align_into_256_cell(
    rgba: np.ndarray,
    target_char_h: int = 396,
    foot_baseline_y: int = 466,
    torso_center_x: int = 208,
    lift_px: int = 0,
) -> tuple[np.ndarray, tuple[float, float]]:
    """
    Scale character cleanly to `target_char_h = 396` inside a `512x512` high-definition cell (`2x` linear = `4x` pixels!),
    plant lowest sole pixel on exact `foot_baseline_y - lift_px`, and align torso centroid to `torso_center_x`!
    Returns `(cell_512x512, shoulder_perch_px_in_256_equiv)`.
    """
    a = rgba[:, :, 3]
    r, b = rgba[:, :, 0].astype(int), rgba[:, :, 2].astype(int)
    body_mask = (a > 100) & ((r - b) < 25)
    bys, bxs = np.where(body_mask)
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
    sbys, sbxs = np.where(s_body)
    sy_top, sy_bot = int(sbys.min()), int(sbys.max())

    t_y0 = sy_top + int((sy_bot - sy_top) * 0.22)
    t_y1 = sy_top + int((sy_bot - sy_top) * 0.65)
    torso_band = s_body[t_y0:t_y1, :]
    _, tb_xs = np.where(torso_band)
    torso_cx = float(np.percentile(tb_xs, 46)) if len(tb_xs) > 0 else nw * 0.35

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


def morph_blend_cells(c0: np.ndarray, c1: np.ndarray, t: float = 0.5) -> np.ndarray:
    """Create a smooth intermediate walk frame via optical-flow / alpha-guided motion interpolation."""
    g0 = cv2.cvtColor(c0[:, :, :3], cv2.COLOR_RGB2GRAY)
    g1 = cv2.cvtColor(c1[:, :, :3], cv2.COLOR_RGB2GRAY)
    flow01 = cv2.calcOpticalFlowFarneback(g0, g1, None, 0.5, 3, 19, 3, 5, 1.2, 0)
    flow10 = cv2.calcOpticalFlowFarneback(g1, g0, None, 0.5, 3, 19, 3, 5, 1.2, 0)
    h, w, _ = c0.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    w0 = cv2.remap(c0.astype(np.float32), xx - flow01[:, :, 0] * t, yy - flow01[:, :, 1] * t, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    w1 = cv2.remap(c1.astype(np.float32), xx - flow10[:, :, 0] * (1.0 - t), yy - flow10[:, :, 1] * (1.0 - t), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    blended = w0 * (1.0 - t) + w1 * t
    return np.clip(np.round(blended), 0, 255).astype(np.uint8)


def breathing_idle_variant(base_cell: np.ndarray, phase_rad: float) -> np.ndarray:
    """Subtle organic cloak-hem breeze & breathing life for the 8 Idle frames (pinned feet at y=466 in 512x512!)."""
    h, w, _ = base_cell.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    hem_weight = np.clip((yy - 180.0) / 220.0, 0.0, 1.0) * np.clip((436.0 - yy) / 48.0, 0.0, 1.0)
    breath_y = math.sin(phase_rad) * 1.7 * np.clip((430.0 - yy) / 280.0, 0.0, 1.0)
    breeze_x = np.sin(phase_rad + yy * 0.015) * 2.9 * hem_weight
    warped = cv2.remap(
        base_cell.astype(np.float32),
        xx - breeze_x,
        yy + breath_y,
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
    )
    return np.clip(np.round(warped), 0, 255).astype(np.uint8)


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
        cell, sh_pt = align_into_256_cell(clean, target_char_h=396, foot_baseline_y=466, torso_center_x=208)
        walk8_cells.append(cell)
        shoulders.append(sh_pt)

    hr, wr, _ = ref4_rgb.shape
    ref4_cells = []
    for idx_r, (x0, y0, x1, y1) in enumerate(boxes4):
        crop = ref4_rgb[max(0, y0 - pad) : min(hr, y1 + pad), max(0, x0 - pad) : min(wr, x1 + pad)]
        clean = extract_clean_handpainted_frame(crop, has_lantern=True)
        if not is_lantern:
            clean = strip_lantern_for_empty_stride(clean)
        lift = [0, 8, 16, 6][idx_r]
        cell, _ = align_into_256_cell(clean, target_char_h=396, foot_baseline_y=466, torso_center_x=208, lift_px=lift)
        ref4_cells.append(cell)

    # Assemble 28 frames:
    # 0..15: 16-frame smooth Walk cycle (8 key hand-painted walk frames + 8 optical-flow intermediates!)
    frames_28: list[np.ndarray] = []
    for k in range(8):
        c_curr = walk8_cells[k]
        c_next = walk8_cells[(k + 1) % 8]
        frames_28.append(c_curr)
        frames_28.append(morph_blend_cells(c_curr, c_next, 0.5))

    # 16..23: 8-frame living Idle cycle from standing frame 0
    for k in range(8):
        frames_28.append(breathing_idle_variant(walk8_cells[0], (k / 8.0) * math.tau))

    # 24..27: 4-frame Wide-Stride Leap / Jump from `character_ref.jpg`!
    for k in range(4):
        frames_28.append(ref4_cells[k])

    cols, rows = 7, 4
    sheet = np.zeros((rows * CELL_SZ, cols * CELL_SZ, 4), dtype=np.uint8)
    foot_ys = []
    for idx, cell in enumerate(frames_28):
        if idx < 24:
            r_c, b_c, a_c = cell[:, :, 0].astype(int), cell[:, :, 2].astype(int), cell[:, :, 3]
            ys_b = np.where((a_c > 100) & ((r_c - b_c) < 25))[0]
            if len(ys_b):
                foot_ys.append(int(ys_b.max()))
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
        "shoulder_px_in_256": [round(avg_sh_x, 1), round(avg_sh_y, 1)],
    }


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Building hand-painted wet-ink 2D traveler sheets from original concept art...")
    stats_empty = build_sheet(False)
    stats_lantern = build_sheet(True)
    print("Empty hand-painted sheet:", stats_empty)
    print("Lantern hand-painted sheet:", stats_lantern)

    e_im = Image.open(os.path.join(OUT_DIR, "traveler_2d_empty.png")).convert("RGBA")
    l_im = Image.open(os.path.join(OUT_DIR, "traveler_2d_lantern.png")).convert("RGBA")
    prev = Image.new("RGBA", (CELL_SZ * 6, CELL_SZ * 2), (239, 235, 224, 255))
    pdraw = ImageDraw.Draw(prev)
    for col_i, f_idx in enumerate([0, 2, 6, 10, 16, 25]):
        if col_i >= 3:
            pdraw.rectangle([col_i * CELL_SZ, 0, (col_i + 1) * CELL_SZ - 1, CELL_SZ * 2 - 1], fill=(198, 204, 201, 255))
        sx = (f_idx % 7) * CELL_SZ
        sy = (f_idx // 7) * CELL_SZ
        prev.alpha_composite(e_im.crop((sx, sy, sx + CELL_SZ, sy + CELL_SZ)), (col_i * CELL_SZ, 0))
        prev.alpha_composite(l_im.crop((sx, sy, sx + CELL_SZ, sy + CELL_SZ)), (col_i * CELL_SZ, CELL_SZ))
    fy = stats_empty["foot_y_median"]
    pdraw.line([(0, fy), (CELL_SZ * 6, fy)], fill=(186, 52, 34, 190), width=1)
    pdraw.line([(0, CELL_SZ + fy), (CELL_SZ * 6, CELL_SZ + fy)], fill=(186, 52, 34, 190), width=1)
    diag_p = os.path.join(PROJECT_ROOT, "shots", "_diag_ch1_2d_traveler.jpg")
    prev.convert("RGB").save(diag_p, quality=92)
    print(f"Saved 512x512/frame hand-painted traveler diagnostic strip to: {diag_p}")


if __name__ == "__main__":
    main()
