#!/usr/bin/env python3
"""
Chapter 1 Pure 2D Song Dynasty Asset Pipeline (`tools/build_ch1_2d_assets.py`)
Processes the 5 Guo Xi "Early Spring" hand-painted sheets into zero-fringe RGBA sprites,
seamless 2688x756 distant mountain scroll, 512x512 seamless Xuan paper fiber tile,
cloud-gap binary collision/shader mask, lamp-removed lower pavilion, intact bridge reflection,
rotational waterwheel rotor/stand split, slender pine bendable branch, and Song cinnabar seals.
"""
from __future__ import annotations

import json
import math
import os
from collections import deque

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

SRC_DIR = r"C:\Users\Administrator\AppData\Roaming\orca\agy-sessions\8b641f526d1ef13eee57ff9cd30930fc\brain\71fb31ff-a44b-417a-b276-8b5b3bfc676d"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d")

XUAN_PAPER_RGB = np.array([239.0, 235.0, 224.0], dtype=np.float32)  # #EFEBE0


def ensure_dirs() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# 1. Seamless 512x512 Cold-Pressed Xuan Paper Fiber & Water-Stain Tile
# ---------------------------------------------------------------------------
def build_xuan_paper_tile() -> None:
    size = 512
    rng = np.random.default_rng(20260401)

    # Periodic multi-octave water-stain wash via FFT filtering (100% seamless wrap)
    white = rng.standard_normal((size, size)).astype(np.float32)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    freq = np.sqrt(fx * fx + fy * fy)
    freq[0, 0] = 1.0

    spec = np.fft.fft2(white)
    low_wash = np.real(np.fft.ifft2(spec * (1.0 / (1.0 + (freq * 28.0) ** 2.4))))
    mid_grain = np.real(np.fft.ifft2(spec * np.exp(-((freq - 0.045) ** 2) / (2 * 0.025 ** 2))))
    fine_grain = rng.standard_normal((size, size)).astype(np.float32)

    low_wash = (low_wash - low_wash.mean()) / (low_wash.std() + 1e-6)
    mid_grain = (mid_grain - mid_grain.mean()) / (mid_grain.std() + 1e-6)

    base = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        base[:, :, c] = (
            XUAN_PAPER_RGB[c]
            + low_wash * (3.6 if c < 2 else 4.2)
            + mid_grain * 2.0
            + fine_grain * 1.6
        )

    # Add seamless mulberry bark fibers (wrapping across 512x512 torus)
    fiber_layer = np.zeros((size, size), dtype=np.float32)
    for _ in range(420):
        x0 = rng.uniform(0, size)
        y0 = rng.uniform(0, size)
        ang = rng.uniform(0, math.pi * 2.0)
        length = rng.uniform(8.0, 34.0)
        curve = rng.uniform(-0.04, 0.04)
        strength = rng.uniform(-7.5, 4.5)
        steps = int(length * 1.5)
        for s in range(steps):
            t = s / max(1, steps - 1)
            ang_t = ang + curve * s
            px = int(round(x0 + math.cos(ang_t) * t * length)) % size
            py = int(round(y0 + math.sin(ang_t) * t * length)) % size
            taper = math.sin(t * math.pi)
            fiber_layer[py, px] += strength * taper

    fiber_layer = cv2.GaussianBlur(fiber_layer, (3, 3), 0.55)
    for c in range(3):
        base[:, :, c] += fiber_layer * (1.0 if c < 2 else 1.12)

    out = np.clip(base, 0, 255).astype(np.uint8)
    Image.fromarray(out, mode="RGB").save(os.path.join(OUT_DIR, "xuan_paper_tile.png"))


# ---------------------------------------------------------------------------
# 2. Seamless 2688x756 Guo Xi Distant Mountains Scroll (#EFEBE0 Calibrated)
# ---------------------------------------------------------------------------
def calibrate_panorama_to_xuan(im_f32: np.ndarray) -> np.ndarray:
    sky_patch = im_f32[10:75, :, :]
    src_paper = np.percentile(sky_patch.reshape(-1, 3), 72, axis=0)
    gain = XUAN_PAPER_RGB / np.maximum(src_paper, 1.0)
    cal = np.clip(im_f32 * gain[None, None, :], 0.0, 255.0)
    lum = 0.299 * cal[:, :, 0] + 0.587 * cal[:, :, 1] + 0.114 * cal[:, :, 2]
    ink_weight = np.clip((228.0 - lum) / 145.0, 0.0, 1.0)
    gray = lum[:, :, None]
    cool_target = np.concatenate([gray * 0.95, gray * 0.99, np.minimum(255.0, gray * 1.04)], axis=2)
    return cal * (1.0 - 0.58 * ink_weight[:, :, None]) + cool_target * (0.58 * ink_weight[:, :, None])


def build_distant_mountains_seamless() -> None:
    """
    Combine TWO distinct hand-painted Northern Song panoramas (`song_misty_mountains_panorama` + `routeA_spring_panorama`)
    with ZERO `flip_h` butterfly mirroring! Elevate the majestic main peaks to soar to 75%~85% screen height
    while keeping ~30% open Xuan-paper cloud-saddle whitespace!
    """
    src_a = os.path.join(SRC_DIR, "song_misty_mountains_panorama_1798176889377.jpg")
    src_b = r"C:\Users\Administrator\Documents\shadow-valley\assets\ink\routeA_spring_panorama.jpg"

    im_a = calibrate_panorama_to_xuan(np.array(Image.open(src_a).convert("RGB"), dtype=np.float32))
    im_b = calibrate_panorama_to_xuan(
        np.array(Image.open(src_b).convert("RGB").resize((1344, 756), Image.Resampling.LANCZOS), dtype=np.float32)
    )
    h, w, _ = im_a.shape

    # Elevate mountain majesty vertically (stretch mountain band [185..756] upward so grand peaks reach y ~ 92px = 87% height!)
    def elevate_peaks(src_cal: np.ndarray, top_y_dest: int) -> np.ndarray:
        mtn_band = src_cal[215:, :, :]  # 541 x 1344
        target_h = h - top_y_dest
        stretched = cv2.resize(mtn_band, (w, target_h), interpolation=cv2.INTER_CUBIC)
        canvas = np.full((h, w, 3), XUAN_PAPER_RGB[None, None, :], dtype=np.float32)
        canvas[top_y_dest:, :, :] = stretched
        # Soft feather at top_y_dest sky junction
        feather = np.clip((np.arange(h, dtype=np.float32) - top_y_dest) / 36.0, 0.0, 1.0)[:, None, None]
        return XUAN_PAPER_RGB[None, None, :] * (1.0 - feather) + canvas * feather

    seg_a = elevate_peaks(im_a, top_y_dest=42)   # Towering 82% main peak range!
    seg_b = elevate_peaks(im_b, top_y_dest=105)  # Asymmetric secondary peaks + ~32% open cloud saddle!

    w2 = 2 * w
    ring_a = np.tile(seg_a, (1, 2, 1))
    ring_b = np.tile(seg_b, (1, 2, 1))

    blend_half = 210.0
    xs_ring = np.arange(w2, dtype=np.float32)
    d_to_b = np.abs(((xs_ring - (w + w * 0.5) + w) % w2) - w)
    t_b = np.clip((d_to_b - (w * 0.5 - blend_half)) / (2.0 * blend_half), 0.0, 1.0)
    w_a = 0.5 - 0.5 * np.cos(t_b * math.pi)
    pano = ring_a * w_a[None, :, None] + ring_b * (1.0 - w_a[None, :, None])

    pano_lum = 0.299 * pano[:, :, 0] + 0.587 * pano[:, :, 1] + 0.114 * pano[:, :, 2]
    paper_lum = float(0.299 * XUAN_PAPER_RGB[0] + 0.587 * XUAN_PAPER_RGB[1] + 0.114 * XUAN_PAPER_RGB[2])
    ink_diff = np.maximum(0.0, paper_lum - pano_lum)

    y_norm = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    mist_floor_alpha = np.clip((y_norm - 0.48) / 0.42, 0.0, 1.0) ** 1.5 * 0.85
    mountain_alpha = np.clip((ink_diff - 3.0) / 21.0, 0.0, 1.0)
    alpha = np.clip(np.maximum(mountain_alpha, mist_floor_alpha), 0.0, 1.0)
    bot_fade = np.clip((1.0 - y_norm) / 0.08, 0.0, 1.0)
    alpha = alpha * (0.35 + 0.65 * bot_fade)

    rgba = np.zeros((h, w2, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(pano, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(rgba, mode="RGBA").save(os.path.join(OUT_DIR, "bg_distant_mountains_seamless.png"))


# ---------------------------------------------------------------------------
# 3. Core Zero-Fringe Exterior Flood-Fill + Unpremultiply Color Decontamination
# ---------------------------------------------------------------------------
def extract_zero_fringe_rgba(
    rgb_crop: np.ndarray,
    component_keep_mask: np.ndarray | None = None,
    punch_interior_white_holes: bool = True,
    extra_seed_points: list[tuple[int, int]] | None = None,
    tone_mode: str = "cool_ink",  # "cool_ink" | "preserve_red" | "bird_cyan" | "petals"
    bg_lum_thresh: float = 245.5,
    bg_sat_thresh: float = 9.0,
) -> np.ndarray:
    """
    1. Exterior Flood-Fill from crop perimeter across pure paper-white background pixels.
    2. Optional aperture flood for enclosed pure-white structural holes (min_rgb >= 251, sat <= 5).
    3. Distance-band coverage alpha estimation + nearest-interior-guided Unpremultiply Color Decontamination
       guaranteeing ZERO white halo on both #EFEBE0 Xuan paper and #1D2226 dark wet ink!
    """
    rgb = rgb_crop.astype(np.float32).copy()
    h, w, _ = rgb.shape

    if component_keep_mask is not None:
        # Outside keep mask is forced to pure white background before flood fill
        outside = ~component_keep_mask
        rgb[outside] = 255.0

    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Candidate background pixels: bright white and low chroma (protects warm red lantern glow!)
    can_flood = (lum >= bg_lum_thresh) & (sat <= bg_sat_thresh)

    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    # Seed all 4 perimeter edges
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

    if extra_seed_points:
        for sx, sy in extra_seed_points:
            if 0 <= sx < w and 0 <= sy < h and not bg_mask[sy, sx]:
                bg_mask[sy, sx] = True
                q.append((sy, sx))

    # 8-connected exterior flood fill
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

    # Punch true enclosed pure-white structural apertures (between pine needles, pavilion pillars, wheel spokes, rail slot)
    if punch_interior_white_holes:
        unvisited_bg = can_flood & (~bg_mask)
        num_cc, cc_labels, cc_stats, _ = cv2.connectedComponentsWithStats(unvisited_bg.astype(np.uint8), connectivity=8)
        pure_core = (min_c >= 251.0) & (sat <= 5.0)
        for cid in range(1, num_cc):
            area = cc_stats[cid, cv2.CC_STAT_AREA]
            if area >= 6:
                pocket = cc_labels == cid
                # Only punch if pocket genuinely contains pure paper-white core [251+, 251+, 251+]
                if np.any(pure_core & pocket):
                    bg_mask |= pocket

    fg_binary = ~bg_mask
    if not np.any(fg_binary):
        return np.zeros((h, w, 4), dtype=np.uint8)

    # Distance from each foreground pixel to nearest flooded background pixel
    dist_to_bg = ndimage.distance_transform_edt(fg_binary).astype(np.float32)

    # Identify reliable uncontaminated interior foreground pixels
    interior = dist_to_bg >= 2.4
    if not np.any(interior):
        interior = dist_to_bg >= 1.3
    if not np.any(interior):
        interior = fg_binary

    # Map every pixel to its nearest clean interior foreground pixel
    _, nearest_idx = ndimage.distance_transform_edt(~interior, return_indices=True)
    ref_rgb = rgb[nearest_idx[0], nearest_idx[1]]
    ref_lum = 0.299 * ref_rgb[:, :, 0] + 0.587 * ref_rgb[:, :, 1] + 0.114 * ref_rgb[:, :, 2]

    # Estimate subpixel coverage alpha along the 0..2.8px anti-aliased boundary
    bg_ref_lum = 254.2
    denom = np.maximum(bg_ref_lum - np.minimum(ref_lum, 222.0), 18.0)
    alpha_lum = np.clip((bg_ref_lum - lum) / denom, 0.0, 1.0)
    alpha_chroma = np.clip(sat / 36.0, 0.0, 1.0)
    edge_alpha = np.maximum(alpha_lum, alpha_chroma)

    # Blend smoothly to solid alpha=1.0 inside interior (dist_to_bg >= 2.6)
    interior_ramp = np.clip((dist_to_bg - 1.05) / 1.55, 0.0, 1.0)
    alpha = np.where(fg_binary, np.maximum(edge_alpha, interior_ramp), 0.0)

    # Soft glow preservation & paper-glow decontamination for vermilion lantern halo
    if tone_mode == "preserve_red":
        # Pixels that are bright warm paper-glow (outside the solid dark/deep-red lantern body):
        # e.g. RGB ~ [252, 231, 221] -> convert opaque peach paper into translucent warm vermilion light!
        is_pale_warm_glow = (lum > 205.0) & ((rgb[:, :, 0] - rgb[:, :, 2]) > 10.0) & (rgb[:, :, 1] > 175.0)
        glow_strength = np.clip((254.5 - np.minimum(rgb[:, :, 1], rgb[:, :, 2])) / 82.0, 0.0, 0.82)
        alpha = np.where(is_pale_warm_glow & fg_binary, glow_strength, alpha)
        rgb = np.where(
            (is_pale_warm_glow & fg_binary)[:, :, None],
            np.array([238.0, 88.0, 46.0], dtype=np.float32)[None, None, :],
            rgb,
        )

    # Unpremultiply / Color Decontamination on edge band (0 < alpha < 0.99, dist_to_bg < 3.2)
    bg_vec = np.array([254.5, 254.5, 254.5], dtype=np.float32)[None, None, :]
    safe_a = np.maximum(alpha[:, :, None], 0.12)
    unpremult = (rgb - (1.0 - alpha[:, :, None]) * bg_vec) / safe_a

    # Guide edge RGB between unpremultiplied color and nearest interior color so zero white residue can survive!
    edge_weight = np.clip(1.0 - (dist_to_bg - 0.8) / 2.0, 0.0, 1.0)[:, :, None]
    clean_rgb = np.where(
        dist_to_bg[:, :, None] < 2.8,
        unpremult * (1.0 - 0.55 * edge_weight) + ref_rgb * (0.55 * edge_weight),
        rgb,
    )
    # Prevent unpremultiply from ever brightening a pixel brighter than its interior reference on dark ink edges
    if tone_mode != "preserve_red":
        max_allowed = np.maximum(ref_rgb + 10.0, rgb * 0.82)
        clean_rgb = np.where(dist_to_bg[:, :, None] < 2.4, np.minimum(clean_rgb, max_allowed), clean_rgb)

    clean_rgb = np.clip(clean_rgb, 0.0, 255.0)

    # Song Dynasty Tone Calibration
    clean_rgb = apply_song_color_calibration(clean_rgb, tone_mode)

    # Clean zero-alpha pixels to 0 RGB
    alpha_u8 = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    alpha_u8[alpha_u8 < 4] = 0

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(clean_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = alpha_u8
    out[alpha_u8 == 0, :3] = 0
    return out


def apply_song_color_calibration(rgb: np.ndarray, tone_mode: str) -> np.ndarray:
    """
    Unify rocks, architecture, and plants into cool Northern Song burnt-ink / cyan-grey wash,
    while preserving warm vermilion palace lantern and pale mineral-azurite bird wing sheen.
    """
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    if tone_mode == "cool_ink":
        # Benchmark Reference Image A: restrained Northern Song burnt-ink + subtle 6%~8% sunlit warm ochre (#C2AD8D)
        # on bright rock facets (`lum in 135..225`) and delicate sage-slate undertone in mid-shadows!
        ochre_band = np.exp(-(((lum - 178.0) / 52.0) ** 2))
        cool_r = lum * (0.968 + 0.045 * ochre_band)
        cool_g = lum * (0.990 + 0.015 * ochre_band)
        cool_b = np.minimum(255.0, lum * (1.018 - 0.055 * ochre_band) + 1.0)
        out = np.stack(
            [
                r * 0.36 + cool_r * 0.64,
                g * 0.36 + cool_g * 0.64,
                b * 0.34 + cool_b * 0.66,
            ],
            axis=2,
        )
        return np.clip(out, 0.0, 255.0)

    if tone_mode == "botanical_spring":
        # Benchmark Reference Image A: restrained 6%~9% early-spring tender sage-pine green (#7E946C / #55694D)
        # on pine needle & bamboo leaf midtones while keeping trunk bark warm-umber Song ink!
        foliage_mid = np.exp(-(((lum - 108.0) / 56.0) ** 2))
        bark_warm = np.exp(-(((lum - 154.0) / 42.0) ** 2)) * np.clip((r - b) / 28.0, 0.0, 1.0)
        sp_r = lum * (0.92 - 0.07 * foliage_mid + 0.09 * bark_warm)
        sp_g = np.minimum(255.0, lum * (0.99 + 0.095 * foliage_mid + 0.02 * bark_warm) + 2.5 * foliage_mid)
        sp_b = np.minimum(255.0, lum * (0.98 - 0.085 * foliage_mid - 0.05 * bark_warm) + 1.0)
        out = np.stack(
            [
                r * 0.30 + sp_r * 0.70,
                g * 0.30 + sp_g * 0.70,
                b * 0.28 + sp_b * 0.72,
            ],
            axis=2,
        )
        return np.clip(out, 0.0, 255.0)

    if tone_mode == "preserve_red":
        # Keep warm vermilion lantern rich & glowing; cool down surrounding wood/stone
        redness = np.clip(((r - b) - 22.0) / 36.0, 0.0, 1.0)
        cool = apply_song_color_calibration(rgb, "cool_ink")
        # Slightly enrich vermilion warmth (#D83A22 / #FF6A38)
        warm = np.stack(
            [
                np.minimum(255.0, r * 1.04),
                g * 0.97,
                b * 0.92,
            ],
            axis=2,
        )
        w3 = redness[:, :, None]
        return np.clip(cool * (1.0 - w3) + warm * w3, 0.0, 255.0)

    if tone_mode == "bird_cyan":
        # Preserve cool ink plumage while gently accentuating mineral-cyan (石青) wing sheen
        cyan_hint = np.clip((g + b) * 0.5 - r + 8.0, 0.0, 32.0) / 32.0
        mid_mask = np.clip(1.0 - np.abs(lum - 165.0) / 95.0, 0.0, 1.0)
        sheen = (cyan_hint * mid_mask)[:, :, None]
        base = apply_song_color_calibration(rgb, "cool_ink")
        azurite = np.stack([base[:, :, 0] * 0.90, np.minimum(255.0, base[:, :, 1] * 1.03 + 3.0), np.minimum(255.0, base[:, :, 2] * 1.08 + 6.0)], axis=2)
        return np.clip(base * (1.0 - 0.55 * sheen) + azurite * (0.55 * sheen), 0.0, 255.0)

    # "petals" - keep subtle pale blush ivory
    return np.clip(rgb, 0.0, 255.0)


def trim_rgba(rgba: np.ndarray, pad: int = 4) -> tuple[np.ndarray, tuple[int, int]]:
    ys, xs = np.where(rgba[:, :, 3] > 0)
    if len(xs) == 0:
        return rgba, (0, 0)
    h, w, _ = rgba.shape
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(w, int(xs.max()) + 1 + pad)
    y1 = min(h, int(ys.max()) + 1 + pad)
    return rgba[y0:y1, x0:x1].copy(), (x0, y0)


def isolate_components(sheet_rgb: np.ndarray, min_area: int = 600) -> tuple[np.ndarray, list[dict]]:
    border = np.concatenate([sheet_rgb[0, :], sheet_rgb[-1, :], sheet_rgb[:, 0], sheet_rgb[:, -1]], axis=0)
    bg_med = np.median(border, axis=0)
    diff = np.linalg.norm(sheet_rgb.astype(np.float32) - bg_med, axis=2)
    fg = (diff > 13.0).astype(np.uint8)
    fg_closed = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    num, labels, stats, _ = cv2.connectedComponentsWithStats(fg_closed, connectivity=8)
    comps = []
    for cid in range(1, num):
        x, y, bw, bh, area = stats[cid]
        if area >= min_area:
            comps.append({"id": cid, "box": (int(x), int(y), int(x + bw), int(y + bh)), "area": int(area)})
    return labels, comps


def crop_component_clean(
    sheet_rgb: np.ndarray,
    labels: np.ndarray,
    comp: dict,
    pad: int = 12,
    **extract_kwargs,
) -> np.ndarray:
    h, w, _ = sheet_rgb.shape
    x0, y0, x1, y1 = comp["box"]
    cx0, cy0 = max(0, x0 - pad), max(0, y0 - pad)
    cx1, cy1 = min(w, x1 + pad), min(h, y1 + pad)

    sub_rgb = sheet_rgb[cy0:cy1, cx0:cx1]
    sub_lbl = labels[cy0:cy1, cx0:cx1]
    # Keep pixels belonging to this component OR neutral background (0); exclude neighboring components!
    other_comp = (sub_lbl != 0) & (sub_lbl != comp["id"])
    other_comp_dil = cv2.dilate(other_comp.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    keep_mask = ~other_comp_dil

    rgba = extract_zero_fringe_rgba(sub_rgb, component_keep_mask=keep_mask, **extract_kwargs)
    trimmed, _ = trim_rgba(rgba, pad=4)
    return trimmed


# ---------------------------------------------------------------------------
# 4. Sheet 2: Cliffs, Stele & Hollow Cloud-Gap Wall + Binary Mask
# ---------------------------------------------------------------------------
def process_cliff_sheet(meta: dict) -> None:
    path = os.path.join(SRC_DIR, "song_ink_cliff_assets_sheet_1798176887808.jpg")
    sheet = np.array(Image.open(path).convert("RGB"))
    labels, comps = isolate_components(sheet)
    # Sort top-to-bottom rows, left-to-right
    comps.sort(key=lambda c: (c["box"][1] // 320, c["box"][0]))
    assert len(comps) == 5, f"Expected 5 cliff components, got {len(comps)}"

    # 1. cliff_stepped.png
    cliff_stepped = crop_component_clean(sheet, labels, comps[0], punch_interior_white_holes=False)
    Image.fromarray(cliff_stepped).save(os.path.join(OUT_DIR, "cliff_stepped.png"))

    # 2. wall_cloud_gap.png & wall_cloud_gap_mask.png
    # Ensure central cloud opening is 100% alpha=0 and white-plaster wall stays solid alpha=255!
    x0, y0, x1, y1 = comps[1]["box"]
    pad = 12
    sub_wall = sheet[y0 - pad : y1 + pad, x0 - pad : x1 + pad]
    # Center of hollow cloud opening in local crop coords
    hole_seed = ((x1 - x0) // 2 + pad, int((y1 - y0) * 0.72) + pad)
    wall_rgba = extract_zero_fringe_rgba(
        sub_wall,
        punch_interior_white_holes=False,
        extra_seed_points=[hole_seed],
        tone_mode="cool_ink",
        bg_lum_thresh=246.0,
    )
    wall_rgba, _ = trim_rgba(wall_rgba, pad=4)
    Image.fromarray(wall_rgba).save(os.path.join(OUT_DIR, "wall_cloud_gap.png"))

    # Exact binary mask: solid white-plaster wall & dark tile roof = 255, cloud gap & exterior = 0
    mask_u8 = np.where(wall_rgba[:, :, 3] >= 128, 255, 0).astype(np.uint8)
    Image.fromarray(mask_u8, mode="L").save(os.path.join(OUT_DIR, "wall_cloud_gap_mask.png"))

    # Measure normalized cloud-gap bounding region for runtime verification & shader alignment
    wh, ww = mask_u8.shape
    mid_row = mask_u8[int(wh * 0.68), :]
    solid_xs = np.where(mid_row > 0)[0]
    gap_xs = np.where((np.arange(ww) > solid_xs.min()) & (np.arange(ww) < solid_xs.max()) & (mid_row == 0))[0]
    meta["wall_cloud_gap"] = {
        "size": [int(ww), int(wh)],
        "gap_x_norm_at_mid": [round(float(gap_xs.min() / ww), 4), round(float(gap_xs.max() / ww), 4)],
    }

    # 3. crag_island.png
    crag = crop_component_clean(sheet, labels, comps[2], punch_interior_white_holes=False)
    Image.fromarray(crag).save(os.path.join(OUT_DIR, "crag_island.png"))

    # 4. stone_stele.png
    stele = crop_component_clean(sheet, labels, comps[3], punch_interior_white_holes=False)
    Image.fromarray(stele).save(os.path.join(OUT_DIR, "stone_stele.png"))

    # 5. final_great_cliff.png
    great_cliff = crop_component_clean(sheet, labels, comps[4], punch_interior_white_holes=False)
    Image.fromarray(great_cliff).save(os.path.join(OUT_DIR, "final_great_cliff.png"))


# ---------------------------------------------------------------------------
# 5. Sheet 3: Botanical Sprites + Bendable Slender Branch + 1-3 Dashed Incomplete Pine
# ---------------------------------------------------------------------------
def process_botanical_sheet(meta: dict) -> None:
    path = os.path.join(SRC_DIR, "song_ink_botanical_spritesheet_1798176886570.jpg")
    sheet = np.array(Image.open(path).convert("RGB"))
    labels, comps = isolate_components(sheet)
    # Sort strictly left-to-right by box center X
    comps.sort(key=lambda c: (c["box"][0] + c["box"][2]) * 0.5)
    assert len(comps) == 5, f"Expected 5 botanical components, got {len(comps)}"

    names = ["pine_upright.png", "pine_slanted.png", "pine_slender.png", "willow.png", "bamboo_cluster.png"]
    extracted = {}
    for comp, fn in zip(comps, names):
        if fn == "willow.png":
            # Special celadon/pale-ink optical transmittance extraction for weeping willow tendrils (0 frosty white cobwebs!)
            x0, y0, x1, y1 = comp["box"]
            w_sub = sheet[max(0, y0 - 8) : min(sheet.shape[0], y1 + 8), max(0, x0 - 8) : min(sheet.shape[1], x1 + 8)].astype(np.float32)
            wlum = 0.299 * w_sub[:, :, 0] + 0.587 * w_sub[:, :, 1] + 0.114 * w_sub[:, :, 2]
            # Smooth ink absorption alpha: pure white (>=247) -> 0.0, dark trunk (<80) -> 1.0
            w_alpha = np.clip((246.5 - wlum) / 154.0, 0.0, 1.0) ** 0.86
            # Dark burnt-ink trunk stays deep charcoal; delicate hanging leaf threads get restrained early-spring tender willow-sage green!
            trunk_w = np.clip((115.0 - wlum) / 70.0, 0.0, 1.0)
            celadon_r = wlum * 0.29 + 28.0
            celadon_g = wlum * 0.40 + 44.0
            celadon_b = wlum * 0.31 + 32.0
            trunk_r = wlum * 0.84
            trunk_g = wlum * 0.86
            trunk_b = wlum * 0.85
            w_rgba = np.zeros((w_sub.shape[0], w_sub.shape[1], 4), dtype=np.uint8)
            w_rgba[:, :, 0] = np.clip(celadon_r * (1.0 - trunk_w) + trunk_r * trunk_w, 16, 102).astype(np.uint8)
            w_rgba[:, :, 1] = np.clip(celadon_g * (1.0 - trunk_w) + trunk_g * trunk_w, 22, 122).astype(np.uint8)
            w_rgba[:, :, 2] = np.clip(celadon_b * (1.0 - trunk_w) + trunk_b * trunk_w, 18, 102).astype(np.uint8)
            w_rgba[:, :, 3] = np.clip(np.round(w_alpha * 255.0), 0, 255).astype(np.uint8)
            w_rgba[w_rgba[:, :, 3] < 5] = 0
            rgba, _ = trim_rgba(w_rgba, pad=4)

            # Foreground hanging willow strands (`willow_fg_strands.png`, z_index = 14) for Character-in-Painting depth interleaving!
            wh_t, ww_t, _ = rgba.shape
            wy_g, wx_g = np.mgrid[0:wh_t, 0:ww_t].astype(np.float32)
            # Keep only outer translucent hanging leaf curtains (exclude central solid dark trunk!)
            not_trunk = ~((np.abs(wx_g - ww_t * 0.50) < ww_t * 0.20) & (wy_g > wh_t * 0.28))
            strand_band = (np.sin(wx_g * 0.14) > -0.15).astype(np.float32)
            fg_willow = rgba.copy()
            fg_willow[:, :, 3] = np.clip(
                rgba[:, :, 3].astype(np.float32) * not_trunk.astype(np.float32) * (0.45 + 0.45 * strand_band) * 0.78,
                0,
                210,
            ).astype(np.uint8)
            fg_willow[fg_willow[:, :, 3] < 5] = 0
            Image.fromarray(fg_willow, mode="RGBA").save(os.path.join(OUT_DIR, "willow_fg_strands.png"))
        else:
            rgba = crop_component_clean(sheet, labels, comp, punch_interior_white_holes=True, tone_mode="botanical_spring")
        Image.fromarray(rgba).save(os.path.join(OUT_DIR, fn))
        extracted[fn] = rgba

    # Special split for `pine_slender`:
    # Separate the long slender right branch (`pine_slender_branch.png`) and main body (`pine_slender_trunk.png`)
    # so in 1-2 when the spirit bird lands on the branch tip, the branch bends smoothly by 15 degrees!
    slender = extracted["pine_slender.png"]
    sh, sw, _ = slender.shape
    # In trimmed `pine_slender` (~365x318), the fork is at ~42% width, ~38% height,
    # and the right branch occupies x >= 0.425*sw and y between y_sep(x) and 0.68*sh
    yy, xx = np.mgrid[0:sh, 0:sw]
    fork_x = int(round(sw * 0.418))
    fork_y = int(round(sh * 0.392))
    # Sloping separation line cleanly dividing upper canopy (above) from long slender right branch (below)
    y_sep = (sh * 0.345) - (xx - fork_x) * 0.10
    branch_region = (xx >= fork_x - 3) & (yy >= y_sep) & (yy <= sh * 0.66)

    # Feather 2px around fork seam so rotation never leaves a gap
    branch_mask_f = cv2.GaussianBlur(branch_region.astype(np.float32), (5, 5), 0.9)
    trunk_keep_region = ~((xx >= fork_x + 4) & (yy >= y_sep + 2) & (yy <= sh * 0.66))
    trunk_mask_f = cv2.GaussianBlur(trunk_keep_region.astype(np.float32), (3, 3), 0.6)

    trunk_rgba = slender.copy()
    trunk_rgba[:, :, 3] = np.clip(slender[:, :, 3].astype(np.float32) * trunk_mask_f, 0, 255).astype(np.uint8)
    trunk_rgba[trunk_rgba[:, :, 3] == 0, :3] = 0
    Image.fromarray(trunk_rgba).save(os.path.join(OUT_DIR, "pine_slender_trunk.png"))

    branch_full = slender.copy()
    branch_full[:, :, 3] = np.clip(slender[:, :, 3].astype(np.float32) * branch_mask_f, 0, 255).astype(np.uint8)
    branch_full[branch_full[:, :, 3] == 0, :3] = 0
    branch_crop, (bx0, by0) = trim_rgba(branch_full, pad=4)
    Image.fromarray(branch_crop).save(os.path.join(OUT_DIR, "pine_slender_branch.png"))

    meta["pine_slender"] = {
        "full_size": [int(sw), int(sh)],
        "fork_in_trunk": [int(fork_x), int(fork_y)],
        "branch_size": [int(branch_crop.shape[1]), int(branch_crop.shape[0])],
        "fork_offset_in_branch": [int(fork_x - bx0), int(fork_y - by0)],
    }

    # Special 1-3 Incomplete Pine (`顺枝干自然渐隐的极淡松烟起稿细线` — 0 straight diagonal cut, 0 grey fan patch!):
    rad_from_fork = np.hypot((xx - sw * 0.36) * 0.85, (yy - sh * 0.52) * 1.15)
    angle_from_fork = np.degrees(np.arctan2(yy - sh * 0.56, xx - sw * 0.36))
    in_upper_right_fan = (angle_from_fork >= -88.0) & (angle_from_fork <= 14.0) & (xx >= sw * 0.36)
    # Organic noisy radial transition along the branch skeleton so zero straight ruler cut exists!
    rng_p = np.random.default_rng(1313)
    org_noise = cv2.GaussianBlur(rng_p.uniform(-18.0, 18.0, (sh, sw)).astype(np.float32), (15, 15), 4.5)
    inc_f = np.clip((rad_from_fork + org_noise - 36.0) / 34.0, 0.0, 1.0) * cv2.GaussianBlur(in_upper_right_fan.astype(np.float32), (13, 13), 3.8)

    base_13 = slender.copy()
    base_13[:, :, 3] = np.clip(slender[:, :, 3].astype(np.float32) * (1.0 - inc_f * 0.99), 0, 255).astype(np.uint8)
    base_13[base_13[:, :, 3] == 0, :3] = 0
    Image.fromarray(base_13).save(os.path.join(OUT_DIR, "pine_13_base.png"))

    filled_13 = slender.copy()
    filled_13[:, :, 3] = np.clip(slender[:, :, 3].astype(np.float32) * inc_f, 0, 255).astype(np.uint8)
    filled_13[filled_13[:, :, 3] == 0, :3] = 0
    Image.fromarray(filled_13).save(os.path.join(OUT_DIR, "pine_13_upper_filled.png"))

    # Pure delicate dry-brush pine-soot draft lines ONLY (0.0 grey area fill!), fading organically toward outer twigs
    full_edges = cv2.Canny(slender[:, :, 3], 55, 145)
    full_edges = cv2.dilate(full_edges, np.ones((2, 2), dtype=np.uint8), iterations=1)
    sl_lum = 0.299 * slender[:, :, 0] + 0.587 * slender[:, :, 1] + 0.114 * slender[:, :, 2]
    branch_core = ((slender[:, :, 3] > 150) & (sl_lum < 68.0)).astype(np.uint8) * 190
    draft_stroke = np.maximum(full_edges.astype(np.float32) * 0.78, branch_core.astype(np.float32) * 0.62)
    dash_break = np.clip((np.sin(xx * 0.27 + yy * 0.19) + np.cos(xx * 0.14 - yy * 0.26) + 0.35) * 0.85, 0.0, 1.0)
    outer_taper = np.clip(1.26 - rad_from_fork / (sw * 0.66), 0.28, 1.0)
    dashed_a = np.clip(draft_stroke * dash_break * inc_f * outer_taper, 0, 168).astype(np.uint8)
    dashed_13 = np.zeros_like(filled_13)
    dashed_13[:, :, 0] = 52
    dashed_13[:, :, 1] = 58
    dashed_13[:, :, 2] = 62
    dashed_13[:, :, 3] = dashed_a
    dashed_13[dashed_a < 5] = 0
    Image.fromarray(dashed_13).save(os.path.join(OUT_DIR, "pine_13_upper_dashed.png"))


# ---------------------------------------------------------------------------
# 6. Sheet 4: Architecture, Lamp-less Pavilion, Rotating Waterwheel & Intact Bridge Reflection
# ---------------------------------------------------------------------------
def process_architectural_sheet(meta: dict) -> None:
    path = os.path.join(SRC_DIR, "song_architectural_spritesheet_1798176888649.jpg")
    sheet = np.array(Image.open(path).convert("RGB"))
    labels, comps = isolate_components(sheet)
    comps.sort(key=lambda c: (c["box"][1] // 320, c["box"][0]))
    assert len(comps) == 5, f"Expected 5 architectural components, got {len(comps)}"

    # 1. pavilion_high.png
    pav_high = crop_component_clean(sheet, labels, comps[0], punch_interior_white_holes=True, tone_mode="cool_ink")
    Image.fromarray(pav_high).save(os.path.join(OUT_DIR, "pavilion_high.png"))

    # 2. pavilion_low.png (preserve warm vermilion hanging lantern!) & pavilion_low_nolamp.png
    pav_low = crop_component_clean(sheet, labels, comps[1], punch_interior_white_holes=True, tone_mode="preserve_red")
    Image.fromarray(pav_low).save(os.path.join(OUT_DIR, "pavilion_low.png"))

    # Cleanly remove central hanging red lantern from `pavilion_low` to create `pavilion_low_nolamp.png`
    nolamp = pav_low.copy()
    ph, pw, _ = nolamp.shape
    # Locate the red lantern core inside central bay (x in 36%..64%, y in 42%..88%)
    yy, xx = np.mgrid[0:ph, 0:pw]
    central_bay = (xx >= int(pw * 0.36)) & (xx <= int(pw * 0.64)) & (yy >= int(ph * 0.425)) & (yy <= int(ph * 0.89))
    # Find topmost row of hanging cord below horizontal tie-beam:
    # Horizontal tie-beam spans the whole central bay width, whereas hanging cord is only 3..6px wide!
    for row in range(int(ph * 0.38), int(ph * 0.55)):
        bay_alpha = nolamp[row, int(pw * 0.38) : int(pw * 0.62), 3] > 60
        if np.sum(bay_alpha) < pw * 0.08:  # Below solid horizontal beam, on thin cord!
            cord_top_y = row
            break
    else:
        cord_top_y = int(ph * 0.45)

    # Floor shadow sits near bottom ~90%..100%; lantern tassel ends above ~88%
    erase_box = (xx >= int(pw * 0.37)) & (xx <= int(pw * 0.63)) & (yy >= cord_top_y) & (yy <= int(ph * 0.885))
    nolamp[erase_box] = 0
    # Also cool-calibrate any faint warm glow cast on the beam/pillars of nolamp
    nolamp[:, :, :3] = np.clip(apply_song_color_calibration(nolamp[:, :, :3].astype(np.float32), "cool_ink"), 0, 255).astype(np.uint8)
    nolamp[nolamp[:, :, 3] == 0, :3] = 0
    Image.fromarray(nolamp).save(os.path.join(OUT_DIR, "pavilion_low_nolamp.png"))

    # Foreground front columns & outer balustrade benches (`pavilion_low_fg.png` & `pavilion_low_nolamp_fg.png`, z_index = 13)!
    # Outer left & right bays (`x < 0.35*pw` or `x > 0.65*pw`) below `0.42*ph` hold the front corner columns & low wooden railings!
    side_rail_mask = ((xx < int(pw * 0.345)) | (xx > int(pw * 0.655))) & (yy >= int(ph * 0.40))
    side_rail_f = cv2.GaussianBlur(side_rail_mask.astype(np.float32), (5, 5), 1.0)
    for src_pav, fg_fn in ((pav_low, "pavilion_low_fg.png"), (nolamp, "pavilion_low_nolamp_fg.png")):
        p_fg = src_pav.copy()
        p_fg[:, :, 3] = np.clip(src_pav[:, :, 3].astype(np.float32) * side_rail_f, 0, 255).astype(np.uint8)
        p_fg[p_fg[:, :, 3] < 4] = 0
        Image.fromarray(p_fg, mode="RGBA").save(os.path.join(OUT_DIR, fg_fn))

    # 3. waterwheel.png + rotational rotor/stand split (`waterwheel_rotor.png`, `waterwheel_stand.png`)
    ww = crop_component_clean(sheet, labels, comps[2], punch_interior_white_holes=True, tone_mode="cool_ink")
    Image.fromarray(ww).save(os.path.join(OUT_DIR, "waterwheel.png"))

    wh, ww_w, _ = ww.shape
    ww_gray = cv2.cvtColor(ww[:, :, :3], cv2.COLOR_RGB2GRAY)
    # Detect exact wheel hub center inside trimmed `waterwheel.png`
    circles = cv2.HoughCircles(
        ww_gray, cv2.HOUGH_GRADIENT, dp=1.0, minDist=50, param1=90, param2=25, minRadius=95, maxRadius=135
    )
    if circles is not None:
        cx, cy, r_rim = float(circles[0][0][0]), float(circles[0][0][1]), float(circles[0][0][2])
    else:
        cx, cy, r_rim = ww_w * 0.5, wh * 0.49, min(ww_w, wh) * 0.40

    # Reconstruct pure 360-degree spinning wheel rotor by rotating the clean upper half (y <= cy - 6)
    # 180 degrees around (cx, cy) to replace the A-frame legs in the lower half!
    rotor_dim = int(math.ceil(max(ww_w, wh))) + 8
    if rotor_dim % 2 == 1:
        rotor_dim += 1
    rc = rotor_dim * 0.5
    rotor_canvas = np.zeros((rotor_dim, rotor_dim, 4), dtype=np.uint8)
    ox = int(round(rc - cx))
    oy = int(round(rc - cy))
    for sy in range(wh):
        dy = sy + oy
        if 0 <= dy < rotor_dim:
            for sx in range(ww_w):
                dx = sx + ox
                if 0 <= dx < rotor_dim:
                    rotor_canvas[dy, dx] = ww[sy, sx]

    # Upper clean sector vs lower A-frame sector
    ry, rx = np.mgrid[0:rotor_dim, 0:rotor_dim]
    ang_deg = np.degrees(np.arctan2(ry - rc, rx - rc))  # -180..180, -90 is top, +90 is bottom
    dist_c = np.hypot(rx - rc, ry - rc)
    rot180 = cv2.rotate(rotor_canvas, cv2.ROTATE_180)
    # A-frame legs sit in bottom wedge: ang_deg in [25, 155] and central bracket dist_c < 26
    leg_wedge = ((ang_deg >= 18.0) & (ang_deg <= 162.0)) | (dist_c <= 22.0)
    blend_w = cv2.GaussianBlur(leg_wedge.astype(np.float32), (9, 9), 2.0)[:, :, None]
    clean_rotor = np.clip(rotor_canvas.astype(np.float32) * (1.0 - blend_w) + rot180.astype(np.float32) * blend_w, 0, 255).astype(np.uint8)
    # Mask out anything beyond outer paddle radius
    clean_rotor[dist_c > r_rim + 27.0] = 0
    # Draw clean wooden axle hub at center of rotor
    cv2.circle(clean_rotor, (int(round(rc)), int(round(rc))), 13, (88, 94, 98, 255), -1, lineType=cv2.LINE_AA)
    cv2.circle(clean_rotor, (int(round(rc)), int(round(rc))), 13, (34, 38, 42, 255), 2, lineType=cv2.LINE_AA)
    Image.fromarray(clean_rotor).save(os.path.join(OUT_DIR, "waterwheel_rotor.png"))

    # Build authentic hand-painted wood-grain timber posts & bluestone rock plinth base (`waterwheel_stand.png`)
    # (Replaces flat grey vector polygons with genuine hand-painted wood fibers + carved Song stone foundation!)
    stand_pil = Image.new("RGBA", (rotor_dim, rotor_dim), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(stand_pil)
    foot_y = min(rotor_dim - 6, int(round(rc + r_rim + 22)))
    for sign in (-1, 1):
        top_x = rc + sign * 11
        top_y = rc + 4
        bot_x = rc + sign * 56
        poly = [
            (top_x - sign * 8, top_y),
            (top_x + sign * 8, top_y),
            (bot_x + sign * 10, foot_y - 10),
            (bot_x - sign * 9, foot_y - 10),
        ]
        sdraw.polygon(poly, fill=(84, 90, 92, 255), outline=(22, 26, 29, 255))
    sdraw.rectangle([rc - 38, rc + 8, rc + 38, rc + 20], fill=(78, 84, 87, 255), outline=(22, 26, 29, 255), width=2)
    sdraw.ellipse([rc - 16, rc - 16, rc + 16, rc + 16], fill=(96, 102, 104, 255), outline=(20, 24, 27, 255), width=2)
    sdraw.ellipse([rc - 7, rc - 7, rc + 7, rc + 7], fill=(42, 46, 49, 255), outline=(18, 22, 25, 255), width=2)

    # Modulate timber posts with organic wood-grain brushwork & composite a hand-painted Song bluestone rock foundation!
    st_arr = np.array(stand_pil, dtype=np.float32)
    rng_w = np.random.default_rng(1414)
    wood_grain = cv2.GaussianBlur(rng_w.standard_normal((rotor_dim, rotor_dim)).astype(np.float32), (3, 21), 4.2)
    wood_mask = st_arr[:, :, 3] > 20
    for c_i in range(3):
        st_arr[:, :, c_i] = np.where(wood_mask, np.clip(st_arr[:, :, c_i] + wood_grain * 18.0, 18.0, 145.0), 0.0)
    stand_pil = Image.fromarray(st_arr.astype(np.uint8), mode="RGBA")

    cliff_ref = Image.open(os.path.join(OUT_DIR, "cliff_stepped.png")).convert("RGBA")
    rock_base = cliff_ref.crop((0, int(cliff_ref.height * 0.52), cliff_ref.width, cliff_ref.height))
    rock_base = rock_base.resize((196, 56), Image.Resampling.LANCZOS)
    stand_pil.alpha_composite(rock_base, (int(round(rc - 98)), foot_y - 38))
    stand_pil.save(os.path.join(OUT_DIR, "waterwheel_stand.png"))

    # Build hand-brushed cascading stream water & pale-white splash (`waterwheel_splash.png`)
    sp_w, sp_h = 260, 110
    sp_arr = np.zeros((sp_h, sp_w, 4), dtype=np.uint8)
    sy_g, sx_g = np.mgrid[0:sp_h, 0:sp_w].astype(np.float32)
    # Cascading water streams falling from paddles + frothy Xuan-white creek foam at water impact line (y ~ 72)
    fall_streams = (
        np.exp(-(((sx_g - 68.0 - np.sin(sy_g * 0.14) * 4.0) / 7.5) ** 2)) * np.clip(1.0 - np.abs(sy_g - 38.0) / 36.0, 0.0, 1.0)
        + np.exp(-(((sx_g - 182.0 + np.sin(sy_g * 0.12) * 3.5) / 6.5) ** 2)) * np.clip(1.0 - np.abs(sy_g - 42.0) / 34.0, 0.0, 1.0)
    )
    foam_pool = np.exp(-(((sy_g - 74.0) / 14.0) ** 2)) * np.exp(-(((sx_g - 130.0) / 92.0) ** 2))
    foam_n = cv2.GaussianBlur(rng_w.uniform(0.0, 1.0, (sp_h, sp_w)).astype(np.float32), (7, 5), 1.6)
    splash_a = np.clip((fall_streams * 0.62 + foam_pool * (0.45 + 0.55 * foam_n)) * 225.0, 0, 220).astype(np.uint8)
    sp_arr[:, :, 0] = 242
    sp_arr[:, :, 1] = 244
    sp_arr[:, :, 2] = 240
    sp_arr[:, :, 3] = splash_a
    sp_arr[splash_a < 6] = 0
    Image.fromarray(sp_arr, mode="RGBA").save(os.path.join(OUT_DIR, "waterwheel_splash.png"))

    meta["waterwheel"] = {
        "rotor_size": [rotor_dim, rotor_dim],
        "rim_radius": round(r_rim, 1),
        "paddle_outer_radius": round(r_rim + 23.0, 1),
    }

    # 4. bridge_broken.png + bridge_reflection_intact.png + bridge_emerged_intact.png
    bridge_broken = crop_component_clean(sheet, labels, comps[3], punch_interior_white_holes=True, tone_mode="cool_ink")
    Image.fromarray(bridge_broken).save(os.path.join(OUT_DIR, "bridge_broken.png"))
    build_intact_bridge_variants(bridge_broken)

    # 5. cottage.png
    cottage = crop_component_clean(sheet, labels, comps[4], punch_interior_white_holes=False, tone_mode="cool_ink")
    Image.fromarray(cottage).save(os.path.join(OUT_DIR, "cottage.png"))


def build_intact_bridge_variants(bridge_broken: np.ndarray) -> None:
    """
    Reconstruct the missing middle arch crown of `bridge_broken.png` symmetrically into a complete
    Song stone arch bridge, then export:
    - `bridge_emerged_intact.png`: upright translucent wet-ink luminous arch bridge (for emerged walkable state)
    - `bridge_reflection_intact.png`: vertically inverted rippling clear water-ink reflection (`清透水墨倒影图`)
    """
    bh, bw, _ = bridge_broken.shape
    # Add 26px headroom at top so reconstructed central crown & keystone posts never clip!
    top_pad = 26
    canvas = np.zeros((bh + top_pad, bw, 4), dtype=np.uint8)
    canvas[top_pad:, :, :] = bridge_broken
    ch = bh + top_pad

    pil_intact = Image.fromarray(canvas, mode="RGBA")
    draw = ImageDraw.Draw(pil_intact)

    # Measure arch underside & deck curves from intact left/right wings (x ~ 0.30..0.41 and 0.59..0.70)
    cx = bw * 0.5
    # Fit circular underside arch passing through inner arch springings at base (~x=0.22*bw, y=ch-10) and (~x=0.39*bw, y=top_pad+84)
    # In `bridge_broken` (~509x222 -> ch=248), arch base inner points are around dx = +-146 at y = ch - 12,
    # and broken arch ring inner tips are around dx = +-52 at y = top_pad + 86.
    # Circle through (146, 236) and (52, 112):
    # (146^2 + (236-yc)^2) = (52^2 + (112-yc)^2) => 21316 - 2704 + (236-yc)^2 - (112-yc)^2 = 0
    # 18612 + (124)*(348 - 2*yc) = 0 => 348 - 2*yc = -150.1 => yc = 249.0, R_in = sqrt(146^2 + 13^2) = 146.6!
    # Let's measure exact inner arch pixels dynamically from `canvas` so the fit is 100% surgical!
    sample_pts_inner = []
    sample_pts_top = []
    for dx_frac in (0.14, 0.17, 0.20, 0.23, 0.26):
        for side in (-1, 1):
            sx = int(round(cx + side * dx_frac * bw))
            col_a = np.where(canvas[:, sx, 3] > 120)[0]
            if len(col_a) > 10:
                sample_pts_top.append((sx - cx, float(col_a.min())))
                sample_pts_inner.append((sx - cx, float(col_a.max())))

    # Quadratic curve fit y = a * dx^2 + c for deck top and inner arch ring
    if len(sample_pts_inner) >= 4:
        dxs_in = np.array([p[0] ** 2 for p in sample_pts_inner])
        ys_in = np.array([p[1] for p in sample_pts_inner])
        a_in, c_in = np.polyfit(dxs_in, ys_in, 1)

        dxs_top = np.array([p[0] ** 2 for p in sample_pts_top])
        ys_top = np.array([p[1] for p in sample_pts_top])
        a_top, c_top = np.polyfit(dxs_top, ys_top, 1)
    else:
        a_in, c_in = 0.0042, top_pad + 72.0
        a_top, c_top = 0.0028, top_pad + 14.0

    # Paint the reconstructed stone arch crown across dx in [-0.14*bw, +0.14*bw]
    gap_half = int(bw * 0.145)
    arr = np.array(pil_intact)
    rng = np.random.default_rng(104)

    for ix in range(int(cx - gap_half), int(cx + gap_half) + 1):
        dx = ix - cx
        blend = np.clip(1.0 - max(0.0, abs(dx) - bw * 0.075) / (bw * 0.07), 0.0, 1.0)
        if blend <= 0.01:
            continue
        y_arch_in = a_in * (dx * dx) + c_in
        y_arch_ring_top = y_arch_in - 16.0
        y_deck = a_top * (dx * dx) + c_top + 28.0
        y_rail_top = y_deck - 24.0
        y_rail_bot = y_deck - 17.0

        for iy in range(max(2, int(y_rail_top) - 6), min(ch - 2, int(y_arch_in) + 3)):
            if arr[iy, ix, 3] > 200 and abs(dx) > bw * 0.07:
                continue
            ink_val = None
            # Parapet top rail
            if y_rail_top <= iy <= y_rail_bot:
                ink_val = 188 if (iy > y_rail_top + 1 and iy < y_rail_bot - 1) else 44
            # Baluster panels & central keystone pillar
            elif y_rail_bot < iy < y_deck:
                in_post = (abs(dx) < 5.5) or (abs(abs(dx) - 34.0) < 4.5)
                if in_post:
                    ink_val = 178 if abs(abs(dx) - (0.0 if abs(dx) < 6 else 34.0)) < 3.2 else 42
                elif (iy > y_rail_bot + 3) and (iy < y_deck - 3) and (abs(dx) % 34 > 6):
                    # Subtle carved balustrade panel
                    ink_val = 196 if (iy > y_rail_bot + 4 and iy < y_deck - 4) else 68
            # Spandrel stone masonry courses between deck and arch ring
            elif y_deck <= iy < y_arch_ring_top:
                course = int((iy - y_deck) // 11)
                brick_joint = ((int(dx + course * 13) % 24) == 0) or ((int(iy - y_deck) % 11) == 0)
                if iy <= y_deck + 2:
                    ink_val = 46
                elif brick_joint:
                    ink_val = 74
                else:
                    ink_val = int(172 + rng.integers(-8, 9))
            # Voussoir arch ring stones
            elif y_arch_ring_top <= iy <= y_arch_in:
                radial_joint = (int(dx + 200) % 16) == 0
                if iy <= y_arch_ring_top + 1.8 or iy >= y_arch_in - 2.0 or radial_joint:
                    ink_val = 38
                else:
                    ink_val = int(156 + rng.integers(-6, 7))

            if ink_val is not None:
                c_r = int(ink_val * 0.96)
                c_g = int(ink_val * 0.99)
                c_b = min(255, int(ink_val * 1.03))
                new_px = np.array([c_r, c_g, c_b, 255], dtype=np.float32)
                old_px = arr[iy, ix].astype(np.float32)
                if old_px[3] < 40:
                    arr[iy, ix] = np.clip(new_px * np.array([1, 1, 1, blend]), 0, 255).astype(np.uint8)
                else:
                    arr[iy, ix] = np.clip(old_px * (1.0 - blend * 0.65) + new_px * (blend * 0.65), 0, 255).astype(np.uint8)

    # Save upright luminous condensed ink bridge (`bridge_emerged_intact.png`) with subtle warm cinnabar water-ripple shimmer!
    emerged = arr.copy().astype(np.float32)
    eh, ew, _ = emerged.shape
    ey, ex = np.mgrid[0:eh, 0:ew].astype(np.float32)
    em_lum = 0.299 * emerged[:, :, 0] + 0.587 * emerged[:, :, 1] + 0.114 * emerged[:, :, 2]
    stroke_darkness = np.clip((220.0 - em_lum) / 155.0, 0.34, 1.0)
    # Warm cinnabar water-wave shimmer across the condensed middle arch (`微暖朱砂水纹的半透明水墨拱桥`)
    mid_span = np.exp(-(((ex - ew * 0.5) / (ew * 0.26)) ** 2))
    water_wave = (0.5 + 0.5 * np.sin(ey * 0.36 + ex * 0.05)) * mid_span
    emerged[:, :, 0] = np.clip(emerged[:, :, 0] * (1.0 - 0.26 * water_wave) + 216.0 * (0.26 * water_wave), 0, 255)
    emerged[:, :, 1] = np.clip(emerged[:, :, 1] * (1.0 - 0.14 * water_wave) + 92.0 * (0.14 * water_wave), 0, 255)
    emerged[:, :, 3] = np.clip(emerged[:, :, 3] * (0.72 + 0.26 * stroke_darkness), 0, 248)
    Image.fromarray(emerged.astype(np.uint8), mode="RGBA").save(os.path.join(OUT_DIR, "bridge_emerged_intact.png"))

    # Foreground carved stone balustrade railing (`bridge_fg_railing.png`, z_index = 13) so traveler walks INSIDE the bridge railings!
    y_deck_curve = a_top * ((ex - cx) ** 2) + c_top + 28.0
    fg_rail_w = np.clip((y_deck_curve + 2.5 - ey) / 3.5, 0.0, 1.0)
    fg_rail = emerged.copy()
    fg_rail[:, :, 3] = np.clip(emerged[:, :, 3] * fg_rail_w * 0.90, 0, 245)
    fg_rail_u8 = fg_rail.astype(np.uint8)
    fg_rail_u8[fg_rail_u8[:, :, 3] < 5] = 0
    Image.fromarray(fg_rail_u8, mode="RGBA").save(os.path.join(OUT_DIR, "bridge_fg_railing.png"))

    # Build crisp, high-clarity vertically flipped water-ink reflection (`bridge_reflection_intact.png`)
    refl = arr[::-1, :, :].copy().astype(np.float32)
    rh, rw, _ = refl.shape
    yy, xx = np.mgrid[0:rh, 0:rw]
    ripple_dx = (np.sin(yy * 0.26) * 1.8 + np.sin(yy * 0.58 + xx * 0.02) * 0.9).astype(np.float32)
    map_x = np.clip(xx.astype(np.float32) + ripple_dx, 0, rw - 1)
    map_y = yy.astype(np.float32)
    refl_warped = cv2.remap(refl, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)

    rlum = 0.299 * refl_warped[:, :, 0] + 0.587 * refl_warped[:, :, 1] + 0.114 * refl_warped[:, :, 2]
    depth_fade = np.clip(1.12 - (yy / float(rh)) * 0.42, 0.48, 1.0)
    ripple_bands = 0.88 + 0.12 * np.sin(yy * 0.40)
    refl_out = np.zeros((rh, rw, 4), dtype=np.uint8)
    refl_out[:, :, 0] = np.clip(rlum * 0.58, 0, 255).astype(np.uint8)
    refl_out[:, :, 1] = np.clip(rlum * 0.68, 0, 255).astype(np.uint8)
    refl_out[:, :, 2] = np.clip(rlum * 0.74 + 6.0, 0, 255).astype(np.uint8)
    ink_presence = np.clip((236.0 - rlum) / 145.0, 0.45, 1.0)
    refl_out[:, :, 3] = np.clip(
        refl_warped[:, :, 3] * 0.88 * depth_fade * ripple_bands * ink_presence, 0, 236
    ).astype(np.uint8)
    refl_out[refl_out[:, :, 3] < 4, :3] = 0
    Image.fromarray(refl_out, mode="RGBA").save(os.path.join(OUT_DIR, "bridge_reflection_intact.png"))


# ---------------------------------------------------------------------------
# 7. Sheet 5: Spirit Bird (4 Frames), Vermilion Lantern, Rail Stand, Inkstone Table, Stone Lamp & Petals
# ---------------------------------------------------------------------------
def process_sprite_prop_sheet() -> None:
    path = os.path.join(SRC_DIR, "song_dynasty_sprite_sheet_1798176889822.jpg")
    sheet = np.array(Image.open(path).convert("RGB"))
    labels, comps = isolate_components(sheet)

    top_row = [c for c in comps if c["box"][1] < 350]
    bot_row = [c for c in comps if c["box"][1] >= 350]
    top_row.sort(key=lambda c: c["box"][0])
    bot_row.sort(key=lambda c: c["box"][0])
    assert len(top_row) == 4, f"Expected 4 bird frames, got {len(top_row)}"
    assert len(bot_row) == 4, f"Expected 4 bottom props, got {len(bot_row)}"

    # 1. bird_0.png .. bird_3.png (preserve mineral-cyan wing sheen!)
    for idx, comp in enumerate(top_row):
        bird = crop_component_clean(sheet, labels, comp, punch_interior_white_holes=True, tone_mode="bird_cyan")
        Image.fromarray(bird).save(os.path.join(OUT_DIR, f"bird_{idx}.png"))

    # 2. lantern_vermilion.png (preserve full warm vermilion red & soft glow!)
    lantern = crop_component_clean(sheet, labels, bot_row[0], punch_interior_white_holes=False, tone_mode="preserve_red")
    Image.fromarray(lantern).save(os.path.join(OUT_DIR, "lantern_vermilion.png"))

    # 3. lantern_rail_stand.png (punch vertical rail slot cleanly!)
    rail = crop_component_clean(sheet, labels, bot_row[1], punch_interior_white_holes=True, tone_mode="cool_ink")
    Image.fromarray(rail).save(os.path.join(OUT_DIR, "lantern_rail_stand.png"))

    # 4. inkstone_table.png
    table = crop_component_clean(sheet, labels, bot_row[2], punch_interior_white_holes=True, tone_mode="cool_ink")
    Image.fromarray(table).save(os.path.join(OUT_DIR, "inkstone_table.png"))

    # 5. stone_lamp_pillar.png + plum_petals.png (split bottom-right floral cluster cleanly!)
    x0, y0, x1, y1 = bot_row[3]["box"]
    pad = 10
    sub_rgb = sheet[y0 - pad : y1 + pad, x0 - pad : x1 + pad].copy()
    sh, sw, _ = sub_rgb.shape
    yy, xx = np.mgrid[0:sh, 0:sw]
    sheet_x = xx + (x0 - pad)
    sheet_y = yy + (y0 - pad)
    # Stone lamp base ends at sheet_y ~ 692 and sheet_x <= 1198; blossoms sit to the right & bottom-right
    petal_only_zone = (
        ((sheet_y >= 650) & (sheet_x >= 1201))
        | ((sheet_y >= 677) & (sheet_x >= 1192))
        | ((sheet_y >= 693) & (sheet_x >= 1174))
    )
    lamp_erase_zone = (
        ((sheet_y >= 648) & (sheet_x >= 1196))
        | ((sheet_y >= 674) & (sheet_x >= 1188))
        | (sheet_y >= 692)
    )

    # Extract `plum_petals.png`
    petal_rgb = sub_rgb.copy()
    petal_rgb[~petal_only_zone] = 255
    petals_rgba = extract_zero_fringe_rgba(petal_rgb, punch_interior_white_holes=False, tone_mode="petals", bg_lum_thresh=247.0)
    petals_rgba, _ = trim_rgba(petals_rgba, pad=3)
    Image.fromarray(petals_rgba).save(os.path.join(OUT_DIR, "plum_petals.png"))

    # Also build a single delicate blossom petal sprite (`plum_petal_single.png`, 32x32) for drifting wind particles!
    single_p = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(single_p)
    pdraw.ellipse([7, 10, 25, 22], fill=(236, 222, 214, 225), outline=(92, 86, 84, 200), width=1)
    pdraw.line([(9, 16), (17, 15)], fill=(175, 132, 124, 180), width=1)
    single_p = single_p.filter(ImageFilter.GaussianBlur(0.4))
    single_p.save(os.path.join(OUT_DIR, "plum_petal_single.png"))

    # Extract `stone_lamp_pillar.png` with bottom-right base healed symmetrically from bottom-left base
    lamp_rgb = sub_rgb.copy()
    lamp_rgb[lamp_erase_zone] = 255
    center_lx = 1152 - (x0 - pad)
    for py, px in zip(*np.where(lamp_erase_zone)):
        mirror_x = 2 * center_lx - px
        if 0 <= mirror_x < sw and sheet_y[py, px] <= 691:
            lamp_rgb[py, px] = lamp_rgb[py, mirror_x]
    lamp_rgba = extract_zero_fringe_rgba(lamp_rgb, punch_interior_white_holes=True, tone_mode="cool_ink")
    lamp_rgba, _ = trim_rgba(lamp_rgba, pad=4)
    Image.fromarray(lamp_rgba).save(os.path.join(OUT_DIR, "stone_lamp_pillar.png"))


# ---------------------------------------------------------------------------
# 8. Authentic Hand-Carved Song Cinnabar Seals (`朱砂篆印`)
# ---------------------------------------------------------------------------
def build_cinnabar_seals() -> None:
    """
    Generate weathered Northern Song cinnabar seal stamps (朱文/白文印) with Xuan paper bleed
    for the 4 region transitions and Chapter 1 finale so zero modern UI cards ever appear!
    """
    font_candidates = [
        r"C:\Windows\Fonts\FZSTK.TTF",
        r"C:\Windows\Fonts\STKAITI.TTF",
        r"C:\Windows\Fonts\STLITI.TTF",
        r"C:\Windows\Fonts\simkai.ttf",
    ]
    font_path = next((p for p in font_candidates if os.path.exists(p)), None)

    seals = {
        "seal_1_1.png": ("雾麓", "石径"),
        "seal_1_2.png": ("双松", "云崖"),
        "seal_1_3.png": ("崖亭", "朱灯"),
        "seal_1_4.png": ("春溪", "浮桥"),
        "seal_ch1_finale.png": ("早春", "初行"),
        "seal_vol2_summer.png": ("盛夏", "青绿"),
    }
    rng = np.random.default_rng(909)
    for fn, (col_r, col_l) in seals.items():
        w, h = 92, 92
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        # Cinnabar red stamp block (#B93222)
        cinnabar = (186, 48, 32, 232)
        d.rounded_rectangle([8, 8, w - 9, h - 9], radius=5, fill=cinnabar)
        d.rounded_rectangle([12, 12, w - 13, h - 13], radius=3, outline=(239, 235, 224, 215), width=2)

        fnt = ImageFont.truetype(font_path, 25) if font_path else ImageFont.load_default()
        # Traditional right-to-left vertical seal columns
        chars = [
            (col_r[0], (50, 15)),
            (col_r[1], (50, 46)),
            (col_l[0], (18, 15)),
            (col_l[1], (18, 46)),
        ]
        for ch_txt, pos in chars:
            d.text(pos, ch_txt, fill=(242, 237, 226, 240), font=fnt)

        arr = np.array(im, dtype=np.float32)
        # Add subtle antique stone carving grain / dry paper texture dropouts
        grain = cv2.GaussianBlur(rng.uniform(0.0, 1.0, (h, w)).astype(np.float32), (3, 3), 0.7)
        wear = np.where(grain > 0.79, 0.35, 1.0)
        arr[:, :, 3] *= wear
        Image.fromarray(arr.astype(np.uint8), mode="RGBA").save(os.path.join(OUT_DIR, fn))


# ---------------------------------------------------------------------------
# 8c. `1-3` Natural Cloud-Gate Cavern Cliff (`cloud_arch_cliff.png` + mask)
#     + Asymmetric Towering Peaks & Receiving Massifs (Zero Butterfly Symmetry!)
# ---------------------------------------------------------------------------
def build_ancient_mountain_mirror() -> None:
    """
    Build `ancient_mirror.png` (`观山古镜`, 140x140 RGBA, Benchmark: Reference Image C Panel 1!):
    Hand-painted Northern Song patinated bronze & dark-jade ring mirror resting upright at a slight tilt
    in a mossy stone cradle, with a warm golden-ivory celestial reflection gleaming across its mirror face!
    """
    w, h = 140, 140
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Tilted elliptical Song bronze mirror centered at (70, 62), rx=31, ry=37, tilted +14 deg like Ref C Panel 1!
    ang = math.radians(-14.0)
    dx = xx - 70.0
    dy = yy - 62.0
    ux = (dx * math.cos(ang) - dy * math.sin(ang)) / 30.0
    uy = (dx * math.sin(ang) + dy * math.cos(ang)) / 37.0
    r_ell = np.hypot(ux, uy)

    rgba = np.zeros((h, w, 4), dtype=np.float32)

    # 1. Soft outer golden-ivory mystical aura around the mirror
    aura = np.exp(-((np.maximum(0.0, r_ell - 0.85) / 0.52) ** 1.8)) * 0.44
    rgba[:, :, 0] = 248.0
    rgba[:, :, 1] = 232.0
    rgba[:, :, 2] = 186.0
    rgba[:, :, 3] = aura * 255.0

    # 2. Mossy rock cradle at base (`y: 86..124, x: 26..114`)
    rx_n = (xx - 70.0) / 42.0
    rock_top = 92.0 + 18.0 * (rx_n ** 2) + 3.2 * np.sin(xx * 0.16)
    rock_bot = 120.0 - 6.0 * (rx_n ** 2) + 2.0 * np.cos(xx * 0.21)
    in_rock = (np.abs(rx_n) < 1.02) & (yy >= rock_top) & (yy <= rock_bot)
    rock_a = np.clip((yy - rock_top + 1.5) / 2.5, 0.0, 1.0) * np.clip((rock_bot - yy + 1.5) / 3.5, 0.0, 1.0) * np.clip((1.04 - np.abs(rx_n)) / 0.14, 0.0, 1.0)
    moss_blend = np.clip(1.0 - (yy - rock_top) / 11.0, 0.0, 1.0)
    r_col_r = 74.0 * (1.0 - moss_blend) + 118.0 * moss_blend
    r_col_g = 78.0 * (1.0 - moss_blend) + 144.0 * moss_blend
    r_col_b = 76.0 * (1.0 - moss_blend) + 98.0 * moss_blend
    rock_rim = np.exp(-(((yy - rock_top - 1.2) / 1.6) ** 2)) * 0.75
    r_col_r = r_col_r * (1.0 - rock_rim) + 28.0 * rock_rim
    r_col_g = r_col_g * (1.0 - rock_rim) + 32.0 * rock_rim
    r_col_b = r_col_b * (1.0 - rock_rim) + 33.0 * rock_rim

    # 3. Ornate Song patinated bronze-ochre & celadon-jade mirror frame (`0.78 <= r_ell <= 1.04`) + luminous mirror face (`r_ell < 0.80`)
    mirror_a = np.clip((1.04 - r_ell) / 0.055, 0.0, 1.0)
    in_frame = np.clip((r_ell - 0.77) / 0.045, 0.0, 1.0)
    # Warm golden-ochre bronze rim with dark burnt-ink outer & inner calligraphic brush lines
    outer_ink = np.exp(-(((r_ell - 1.00) / 0.038) ** 2))
    inner_ink = np.exp(-(((r_ell - 0.79) / 0.032) ** 2))
    ink_line = np.clip(np.maximum(outer_ink, inner_ink * 0.85), 0.0, 1.0)

    # Mirror glass interior: luminous warm ivory-gold sky reflection + diagonal sheen streak!
    sheen = np.exp(-(((ux + uy * 0.65 + 0.12) / 0.22) ** 2)) * 0.55 + np.exp(-(((ux + uy * 0.65 - 0.32) / 0.10) ** 2)) * 0.35
    glass_r = np.clip(236.0 + 19.0 * sheen - 18.0 * (uy * 0.5 + 0.5), 0, 255)
    glass_g = np.clip(229.0 + 22.0 * sheen - 16.0 * (uy * 0.5 + 0.5), 0, 255)
    glass_b = np.clip(204.0 + 32.0 * sheen - 12.0 * (uy * 0.5 + 0.5), 0, 255)

    frame_r = 174.0 + 36.0 * np.cos(ux * 3.0 - uy * 2.0)
    frame_g = 152.0 + 28.0 * np.cos(ux * 3.0 - uy * 2.0)
    frame_b = 108.0 + 18.0 * np.cos(ux * 3.0 - uy * 2.0)

    m_r = glass_r * (1.0 - in_frame) + frame_r * in_frame
    m_g = glass_g * (1.0 - in_frame) + frame_g * in_frame
    m_b = glass_b * (1.0 - in_frame) + frame_b * in_frame
    m_r = m_r * (1.0 - ink_line * 0.86) + 26.0 * (ink_line * 0.86)
    m_g = m_g * (1.0 - ink_line * 0.86) + 30.0 * (ink_line * 0.86)
    m_b = m_b * (1.0 - ink_line * 0.86) + 31.0 * (ink_line * 0.86)

    # Alpha-composite mirror over aura, then rock cradle in front of bottom rim!
    pil = Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), mode="RGBA")
    m_layer = np.dstack([m_r, m_g, m_b, mirror_a * 255.0]).clip(0, 255).astype(np.uint8)
    pil.alpha_composite(Image.fromarray(m_layer, mode="RGBA"))
    r_layer = np.dstack([r_col_r, r_col_g, r_col_b, np.where(in_rock, rock_a * 255.0, 0.0)]).clip(0, 255).astype(np.uint8)
    pil.alpha_composite(Image.fromarray(r_layer, mode="RGBA"))
    pil.save(os.path.join(OUT_DIR, "ancient_mirror.png"))


def build_cloud_arch_cliff_and_mountain_kits(meta: dict) -> None:
    # NOTE: `cloud_arch_cliff.png`, `cloud_arch_cliff_mask.png`, `wall_cloud_gap_mask.png`,
    # and `receiving_massif_a/b/c.png` are rendered in 3D by `tools/render_ch1_blender_mountains.py`
    # (Blender 5.3 Cycles + Freestyle). Here we build `ancient_mirror.png`, `peak_towering_mid.png`, and `fg_moss_rock.png`!
    build_ancient_mountain_mirror()
    meta["cloud_arch_cliff"] = {"size": [920, 665]}

    # --- Extract Towering Monolith Peak (`peak_towering_mid.png`) & Moss Rock (`fg_moss_rock.png`) from `fg_props.jpg` ---
    fg_props_path = r"C:\Users\Administrator\Documents\shadow-valley\assets\ink\fg_props.jpg"
    if os.path.exists(fg_props_path):
        fg_im = np.array(Image.open(fg_props_path).convert("RGB"))
        peak_crop = fg_im[65:725, 680:1290]
        peak_rgba = extract_zero_fringe_rgba(peak_crop, punch_interior_white_holes=False, tone_mode="cool_ink")
        peak_rgba, _ = trim_rgba(peak_rgba, pad=4)

        ph_p, pw_p, _ = peak_rgba.shape
        boulder = peak_rgba[int(ph_p * 0.56) :, int(pw_p * 0.24) : int(pw_p * 0.92), :].copy()
        bh_b, bw_b, _ = boulder.shape
        by_g, bx_g = np.mgrid[0:bh_b, 0:bw_b].astype(np.float32)
        bu = bx_g / max(1.0, float(bw_b - 1))
        bv = by_g / max(1.0, float(bh_b - 1))
        dome_crest = 0.14 + 0.52 * ((bu - 0.52) ** 2) * 3.4 + 0.06 * np.sin(bu * 15.0) + 0.035 * np.cos(bu * 31.0)
        in_dome = np.clip((bv - dome_crest) / 0.08, 0.0, 1.0)
        side_dome = np.clip(bu / 0.14, 0.0, 1.0) * np.clip((1.0 - bu) / 0.14, 0.0, 1.0)
        bot_dome = np.clip((1.0 - bv) / 0.26, 0.0, 1.0) ** 1.2
        boulder[:, :, 3] = np.clip(boulder[:, :, 3].astype(np.float32) * in_dome * side_dome * bot_dome, 0, 255).astype(np.uint8)
        boulder[boulder[:, :, 3] < 4] = 0
        boulder, _ = trim_rgba(boulder, pad=2)
        Image.fromarray(boulder, mode="RGBA").save(os.path.join(OUT_DIR, "fg_moss_rock.png"))

        pk_f = peak_rgba.astype(np.float32)
        pk_y = np.linspace(0.0, 1.0, ph_p, dtype=np.float32)[:, None]
        mist_veil = 0.48 + 0.38 * (pk_y ** 1.4)
        for c_i in range(3):
            pk_f[:, :, c_i] = pk_f[:, :, c_i] * (1.0 - mist_veil) + XUAN_PAPER_RGB[c_i] * mist_veil
        pk_f[:, :, 3] *= np.clip((1.05 - pk_y) / 0.28, 0.0, 1.0) * 0.88
        pk_u8 = np.clip(np.round(pk_f), 0, 255).astype(np.uint8)
        pk_u8[pk_u8[:, :, 3] < 4] = 0
        Image.fromarray(pk_u8, mode="RGBA").save(os.path.join(OUT_DIR, "peak_towering_mid.png"))
# ---------------------------------------------------------------------------
# 8b. Seamless Pale Cyan-Grey / Xuan-White Mid-Ground Receiving Cliff Wall (`承影远山壁`)
# ---------------------------------------------------------------------------
def build_receiving_cliff_wall() -> None:
    """
    Build a 1024x460 horizontally-seamless mid-ground Northern Song receiving mountain wall
    (`receiving_cliff_wall.png`): soft pale cyan-grey / warm Xuan-white stone tone (#DCDAD0 ~ #BCC3C2)
    with delicate authentic axe-cut (`斧劈皴`) rock texture derived from `final_great_cliff.png`,
    clearly receding behind dark foreground cliffs so cast wet-ink pine shadows sit solidly on rock!
    """
    w, h = 1024, 460
    gc = np.array(Image.open(os.path.join(OUT_DIR, "final_great_cliff.png")).convert("RGBA"), dtype=np.float32)
    paper = np.array(Image.open(os.path.join(OUT_DIR, "xuan_paper_tile.png")).convert("RGB"), dtype=np.float32)

    # Extract two asymmetric rock crops from `final_great_cliff.png` so zero mirror axis exists!
    gh, gw, _ = gc.shape
    core_a = gc[int(gh * 0.12) : int(gh * 0.82), int(gw * 0.10) : int(gw * 0.68), :3]
    core_b = gc[int(gh * 0.22) : int(gh * 0.90), int(gw * 0.30) : int(gw * 0.88), :3]
    tile_a = cv2.resize(core_a, (w // 2 + 160, h), interpolation=cv2.INTER_CUBIC)
    tile_b = cv2.resize(core_b, (w // 2 + 160, h), interpolation=cv2.INTER_CUBIC)

    # Periodic 160px raised-cosine horizontal crossfade across 1024px ring -> 100% seamless in X!
    half = w // 2
    ring = np.zeros((h, w, 3), dtype=np.float32)
    ring[:, :half, :] = tile_a[:, 80 : 80 + half, :]
    ring[:, half:, :] = tile_b[:, 80 : 80 + half, :]
    pad = 96
    wrapped = np.concatenate([ring[:, -pad:, :], ring, ring[:, :pad, :]], axis=1)
    smooth_wrap = cv2.GaussianBlur(wrapped, (45, 1), 11.0)[:, pad:-pad, :]
    xs = np.arange(w, dtype=np.float32)
    seam_d = np.minimum(np.abs(xs - half), np.minimum(xs, w - xs))
    seam_w = (0.5 + 0.5 * np.cos(np.clip(seam_d / 72.0, 0.0, 1.0) * math.pi))[None, :, None]
    rock_src = ring * (1.0 - 0.72 * seam_w) + smooth_wrap * (0.72 * seam_w)

    lum = 0.299 * rock_src[:, :, 0] + 0.587 * rock_src[:, :, 1] + 0.114 * rock_src[:, :, 2]
    # Normalize rock luminance to [0..1] while preserving sharp axe-cut (`斧劈皴`) crevices!
    l_norm = np.clip((lum - 24.0) / 165.0, 0.0, 1.0)

    # Remap into soft Pale Cyan-Grey / Xuan-White mid-ground cliff palette:
    # Crevices: RGB(158, 168, 170) -> Mid stone: RGB(198, 204, 201) -> Xuan-white lit facets: RGB(225, 222, 212)
    c_dark = np.array([158.0, 167.0, 169.0], dtype=np.float32)
    c_mid = np.array([199.0, 204.0, 200.0], dtype=np.float32)
    c_light = np.array([226.0, 223.0, 213.0], dtype=np.float32)

    low_blend = np.clip(l_norm / 0.52, 0.0, 1.0)[:, :, None]
    high_blend = np.clip((l_norm - 0.52) / 0.48, 0.0, 1.0)[:, :, None]
    wall_rgb = np.where(
        l_norm[:, :, None] < 0.52,
        c_dark[None, None, :] * (1.0 - low_blend) + c_mid[None, None, :] * low_blend,
        c_mid[None, None, :] * (1.0 - high_blend) + c_light[None, None, :] * high_blend,
    )

    # Blend subtle raw Xuan paper fiber grain
    paper_tiled = np.tile(paper, (1, 2, 1))[:h, :w, :]
    wall_rgb += (paper_tiled - XUAN_PAPER_RGB[None, None, :]) * 0.65

    # Periodic flat-shouldered Northern Song mountain ridge crest at top (`y ~ 22..54`)
    theta = (xs / float(w)) * math.tau
    crest_y = (
        36.0
        + 10.5 * np.sin(theta * 2.0 + 0.4)
        + 6.0 * np.cos(theta * 3.0 - 0.8)
        + 3.2 * np.sin(theta * 7.0 + 1.2)
    )
    yy = np.arange(h, dtype=np.float32)[:, None]
    dist_below_crest = yy - crest_y[None, :]

    # Subtle pale-ink top ridge brush line (`2.5px` soft dark-slate rim along the crest)
    rim_stroke = np.exp(-((dist_below_crest - 1.4) / 1.9) ** 2) * 0.30
    wall_rgb = wall_rgb * (1.0 - rim_stroke[:, :, None]) + np.array([112.0, 120.0, 123.0])[None, None, :] * rim_stroke[:, :, None]

    # Top crisp anti-aliased edge above crest, solid 0.94 opacity across rock wall, soft mist dissolve at bottom
    top_alpha = np.clip((dist_below_crest + 1.2) / 2.4, 0.0, 1.0)
    bot_fade = np.clip((float(h - 6) - yy) / 76.0, 0.0, 1.0) ** 1.25
    # Lighten lower cliff base gently into `#EFEBE0` valley mist as it fades out
    mist_lift = (1.0 - bot_fade)[:, :, None] * 0.55
    wall_rgb = wall_rgb * (1.0 - mist_lift) + XUAN_PAPER_RGB[None, None, :] * mist_lift

    alpha = top_alpha * bot_fade * 0.94
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(wall_rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 3, :3] = 0
    Image.fromarray(out, mode="RGBA").save(os.path.join(OUT_DIR, "receiving_cliff_wall.png"))


# ---------------------------------------------------------------------------
# 9. Diagnostic Dual-Background Zero-Fringe Contact Sheet
# ---------------------------------------------------------------------------
def build_diagnostic_sheet() -> str:
    check_files = [
        "cliff_stepped.png",
        "cloud_arch_cliff.png",
        "peak_towering_mid.png",
        "receiving_massif_a.png",
        "fg_moss_rock.png",
        "crag_island.png",
        "stone_stele.png",
        "final_great_cliff.png",
        "pine_upright.png",
        "pine_slanted.png",
        "pine_slender_trunk.png",
        "pine_slender_branch.png",
        "pine_13_upper_dashed.png",
        "willow.png",
        "bamboo_cluster.png",
        "pavilion_high.png",
        "pavilion_low.png",
        "pavilion_low_nolamp.png",
        "waterwheel_rotor.png",
        "waterwheel_stand.png",
        "waterwheel_splash.png",
        "bridge_broken.png",
        "bridge_reflection_intact.png",
        "bridge_emerged_intact.png",
        "cottage.png",
        "bird_0.png",
        "lantern_vermilion.png",
        "lantern_rail_stand.png",
        "inkstone_table.png",
        "stone_lamp_pillar.png",
    ]
    cols = 7
    rows = math.ceil(len(check_files) / cols)
    cw, ch = 190, 155
    sheet = Image.new("RGBA", (cols * cw, rows * ch), (239, 235, 224, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, fn in enumerate(check_files):
        gx = (idx % cols) * cw
        gy = (idx // cols) * ch
        # Left half of cell = #EFEBE0 Xuan paper, Right half of cell = #181C1F dark wet ink!
        draw.rectangle([gx + cw // 2, gy, gx + cw - 1, gy + ch - 1], fill=(24, 28, 31, 255))
        draw.rectangle([gx, gy, gx + cw - 1, gy + ch - 1], outline=(160, 155, 145, 255), width=1)

        sp = Image.open(os.path.join(OUT_DIR, fn)).convert("RGBA")
        scale = min((cw - 16) / max(1, sp.width), (ch - 26) / max(1, sp.height))
        nw, nh = max(1, int(sp.width * scale)), max(1, int(sp.height * scale))
        sp_r = sp.resize((nw, nh), Image.Resampling.LANCZOS)
        px = gx + (cw - nw) // 2
        py = gy + 4 + (ch - 24 - nh) // 2
        sheet.alpha_composite(sp_r, (px, py))
        draw.text((gx + 5, gy + ch - 16), fn.replace(".png", "")[:22], fill=(95, 45, 30, 255))

    diag_path = os.path.join(PROJECT_ROOT, "shots", "_diag_ch1_2d_sprites.jpg")
    os.makedirs(os.path.dirname(diag_path), exist_ok=True)
    sheet.convert("RGB").save(diag_path, quality=90)
    return diag_path


def main() -> None:
    ensure_dirs()
    meta: dict = {}
    print("[1/7] Building seamless Xuan paper fiber tile...")
    build_xuan_paper_tile()
    print("[2/7] Building 2688x756 zero-seam distant Song mountains panorama...")
    build_distant_mountains_seamless()
    print("[3/7] Extracting zero-fringe cliff sprites & hollow cloud-gap mask...")
    process_cliff_sheet(meta)
    print("[4/7] Extracting zero-fringe botanical sprites, bendable branch & dashed pine...")
    process_botanical_sheet(meta)
    print("[5/7] Extracting architectural sprites, no-lamp pavilion, spinning waterwheel & bridge reflection...")
    process_architectural_sheet(meta)
    print("[6/7] Extracting spirit bird frames, vermilion lantern, rail stand, inkstone table, lamp & petals...")
    process_sprite_prop_sheet()
    print("[7/8] Generating Song cinnabar seals & metadata...")
    build_cinnabar_seals()
    print("[8/9] Building pale cyan-grey axe-cut mid-ground receiving cliff wall...")
    build_receiving_cliff_wall()
    print("[9/9] Building 1-3 Natural Cloud-Gate Cavern Cliff & asymmetric 75-85% Northern Song peak kits...")
    build_cloud_arch_cliff_and_mountain_kits(meta)

    with open(os.path.join(OUT_DIR, "ch1_2d_asset_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)

    diag = build_diagnostic_sheet()
    print(f"DONE! Diagnostic zero-fringe verification sheet saved to: {diag}")


if __name__ == "__main__":
    main()
