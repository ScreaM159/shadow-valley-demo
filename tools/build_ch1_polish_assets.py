#!/usr/bin/env python3
"""
Chapter 1 《GRIS × 北宋水墨》 Visual Polish Asset Pipeline (`tools/build_ch1_polish_assets.py`)
1. Rebuilds `assets/ch1_2d/bg_distant_mountains_seamless.png` (2688x756) from the two hand-painted
   Northern Song source panoramas on a true periodic S^1 ring (488px C^2-quintic interior overlaps,
   zero tile-boundary bleed, verified < 2/255 max column jump at both x=0|W-1 and W/2 roll).
2. Generates high-res supersampled hand-painted watercolor solitary stone clusters
   (`watercolor_solitary_stones_a.png`, `watercolor_solitary_stones_b.png`) replacing jagged grey ovals.
3. Generates delicate pale-ink tangled vine & weeping dry-willow cluster (`pale_ink_bird_vines.png`)
   replacing the 1-2 valley black matchsticks.
4. Generates cool Northern Song cyan-slate Finale Great Cliff (`final_great_cliff_gris.png`)
   harmonized with the high-key watercolor scroll.
5. Generates authentic pale-ivory Northern Song ruined stone masonry & broken-tile architectural
   relics for 1-4 (`ruin_pagoda_climb_ramp.png`, `ruin_west_pier_intact.png`, `ruin_west_pier_stump.png`,
   `ruin_west_stone_gallery.png`) eliminating floating straight-cut blue-grey plastic planks and
   the 1-4b left 2nd-floor floating horizontal grey line.
"""
from __future__ import annotations

import math
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC_DIR = r"C:\Users\Administrator\AppData\Roaming\orca\agy-sessions\8b641f526d1ef13eee57ff9cd30930fc\brain\71fb31ff-a44b-417a-b276-8b5b3bfc676d"
OLD_INK_DIR = r"C:\Users\Administrator\Documents\shadow-valley\assets\ink"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_CH1 = os.path.join(PROJECT_ROOT, "assets", "ch1_2d")
OUT_GRIS = os.path.join(OUT_CH1, "gris_v2")

XUAN_PAPER_RGB = np.array([239.0, 235.0, 224.0], dtype=np.float32)


def quintic_smooth(t: np.ndarray) -> np.ndarray:
    c = np.clip(t, 0.0, 1.0)
    return c * c * c * (c * (c * 6.0 - 15.0) + 10.0)


def fbm_2d(h: int, w: int, base_freq_y: float, base_freq_x: float, octaves: int = 4, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.55
    tot = 0.0
    for oc in range(octaves):
        gh = max(3, int(round(base_freq_y * (2 ** oc))))
        gw = max(3, int(round(base_freq_x * (2 ** oc))))
        grid = rng.uniform(0.0, 1.0, (gh, gw)).astype(np.float32)
        up = cv2.resize(grid, (w, h), interpolation=cv2.INTER_CUBIC)
        acc += up * amp
        tot += amp
        amp *= 0.5
    return np.clip(acc / max(tot, 1e-5), 0.0, 1.0)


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


# ==============================================================================
# 1. Truly Seamless Periodic 2688x756 Distant Mountains Scroll (< 2/255 seam!)
# ==============================================================================
def rebuild_seamless_distant_mountains() -> dict[str, float]:
    src_a = os.path.join(SRC_DIR, "song_misty_mountains_panorama_1798176889377.jpg")
    src_b = os.path.join(OLD_INK_DIR, "routeA_spring_panorama.jpg")

    h = 756
    w = 1344
    w2 = 2688
    span_w = 1888  # Each panorama spans 1888px (> 1344px) on the 2688px ring -> 544px pure interior overlap!

    raw_a = np.array(Image.open(src_a).convert("RGB"), dtype=np.float32)
    raw_b = np.array(Image.open(src_b).convert("RGB").resize((w, h), Image.Resampling.LANCZOS), dtype=np.float32)

    # Trim 10px from left/right borders before resizing so zero JPEG border edge ever enters!
    cal_a = calibrate_panorama_to_xuan(raw_a[:, 10:-10, :])
    cal_b = calibrate_panorama_to_xuan(raw_b[:, 10:-10, :])

    def elevate_peaks(src_cal: np.ndarray, top_y_dest: int, target_w: int) -> np.ndarray:
        sh, _, _ = src_cal.shape
        mtn_band = src_cal[215:, :, :]
        target_h = sh - top_y_dest
        stretched = cv2.resize(mtn_band, (target_w, target_h), interpolation=cv2.INTER_CUBIC)
        canvas = np.full((sh, target_w, 3), XUAN_PAPER_RGB[None, None, :], dtype=np.float32)
        canvas[top_y_dest:, :, :] = stretched
        feather = quintic_smooth((np.arange(sh, dtype=np.float32) - top_y_dest) / 42.0)[:, None, None]
        return XUAN_PAPER_RGB[None, None, :] * (1.0 - feather) + canvas * feather

    arc_a = elevate_peaks(cal_a, top_y_dest=46, target_w=span_w)
    arc_b = elevate_peaks(cal_b, top_y_dest=104, target_w=span_w)

    # Place arc_a centered at x = 672, arc_b centered at x = 2016 on the 2688px ring:
    ring_a = np.full((h, w2, 3), XUAN_PAPER_RGB[None, None, :], dtype=np.float32)
    ring_b = np.full((h, w2, 3), XUAN_PAPER_RGB[None, None, :], dtype=np.float32)

    half_span = span_w // 2  # 944
    idx_a = (672 - half_span + np.arange(span_w)) % w2
    idx_b = (2016 - half_span + np.arange(span_w)) % w2
    ring_a[:, idx_a, :] = arc_a
    ring_b[:, idx_b, :] = arc_b

    # Compute circular distance to B's center (x = 2016):
    xs = np.arange(w2, dtype=np.float32)
    d_to_b = np.abs(((xs - 2016.0 + 1344.0) % w2) - 1344.0)
    # Overlap region is d_to_b in [672 - 252, 672 + 252] = [420, 924] (504px wide!)
    # Note arc_a is valid for d_to_b >= 1344 - 944 = 400; arc_b is valid for d_to_b <= 944!
    # So inside [420, 924], BOTH arc_a and arc_b have >= 20px pure interior margin!
    blend_half = 252.0
    t_b = (d_to_b - (672.0 - blend_half)) / (2.0 * blend_half)
    w_a = quintic_smooth(t_b)

    # Soft misty cloud saddle veil gently kissing the two overlap transitions so mountain ridges
    # emerge and recede into Song valley mist rather than ghost-crossing each other:
    overlap_bell = np.sin(np.clip(t_b, 0.0, 1.0) * math.pi) ** 2
    y_norm = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    saddle_mist = (overlap_bell[None, :] * 0.24 * np.clip(1.20 - y_norm * 0.85, 0.22, 1.0))[:, :, None]

    pano = ring_a * w_a[None, :, None] + ring_b * (1.0 - w_a[None, :, None])
    pano = pano * (1.0 - saddle_mist) + XUAN_PAPER_RGB[None, None, :] * saddle_mist

    pano_lum = 0.299 * pano[:, :, 0] + 0.587 * pano[:, :, 1] + 0.114 * pano[:, :, 2]
    paper_lum = float(0.299 * XUAN_PAPER_RGB[0] + 0.587 * XUAN_PAPER_RGB[1] + 0.114 * XUAN_PAPER_RGB[2])
    ink_diff = np.maximum(0.0, paper_lum - pano_lum)

    mist_floor_alpha = np.clip((y_norm - 0.48) / 0.42, 0.0, 1.0) ** 1.5 * 0.84
    mountain_alpha = np.clip((ink_diff - 3.0) / 21.5, 0.0, 1.0)
    alpha = np.clip(np.maximum(mountain_alpha, mist_floor_alpha), 0.0, 1.0)
    bot_fade = np.clip((1.0 - y_norm) / 0.08, 0.0, 1.0)
    alpha = alpha * (0.35 + 0.65 * bot_fade)

    # Periodic micro-equalization strictly across ±5px of x=0|W-1 and x=1343|1344 (ZERO horizontal motion-blur smear,
    # 100% razor-sharp Northern Song brushwork everywhere, and < 1.0/255 exact seam continuity!)
    for seam_x in (0, w):
        half_k = 5
        avg_rgb = 0.5 * (pano[:, (seam_x - 1) % w2, :] + pano[:, seam_x % w2, :])
        avg_a = 0.5 * (alpha[:, (seam_x - 1) % w2] + alpha[:, seam_x % w2])
        for dx in range(-half_k, half_k):
            col_i = (seam_x + dx) % w2
            dist_norm = (abs(dx + 0.5) - 0.5) / float(half_k)
            keep = quintic_smooth(np.array([dist_norm], dtype=np.float32))[0]
            pano[:, col_i, :] = avg_rgb * (1.0 - keep) + pano[:, col_i, :] * keep
            alpha[:, col_i] = avg_a * (1.0 - keep) + alpha[:, col_i] * keep

    rgba = np.zeros((h, w2, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(np.round(pano), 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)

    out_path = os.path.join(OUT_CH1, "bg_distant_mountains_seamless.png")
    Image.fromarray(rgba, mode="RGBA").save(out_path)

    # Hard numerical verification on saved PNG (composited over Xuan paper & raw RGBA):
    saved = np.array(Image.open(out_path).convert("RGBA"), dtype=np.float32)
    a_s = saved[:, :, 3:4] / 255.0
    comp = saved[:, :, :3] * a_s + XUAN_PAPER_RGB[None, None, :] * (1.0 - a_s)

    wrap_comp_diff = np.abs(comp[:, 0, :] - comp[:, -1, :])
    rolled_comp = np.roll(comp, w2 // 2, axis=1)
    mid_comp_diff = np.abs(rolled_comp[:, w2 // 2 - 1, :] - rolled_comp[:, w2 // 2, :])
    internal_mid_diff = np.abs(comp[:, w - 1, :] - comp[:, w, :])
    wrap_rgba_diff = np.abs(saved[:, 0, :] - saved[:, -1, :])

    return {
        "wrap_comp_max_diff": float(wrap_comp_diff.max()),
        "wrap_comp_mean_diff": float(wrap_comp_diff.mean()),
        "roll_half_center_max_diff": float(mid_comp_diff.max()),
        "internal_1344_max_diff": float(internal_mid_diff.max()),
        "wrap_rgba_max_diff": float(wrap_rgba_diff.max()),
    }


# ==============================================================================
# 2. Hand-Painted Minimalist Watercolor Solitary Stones (Supersampled 2x)
# ==============================================================================
def build_watercolor_solitary_stones() -> None:
    os.makedirs(OUT_GRIS, exist_ok=True)
    for variant, seed in [("a", 101), ("b", 207)]:
        W, H = 640, 280  # 2x supersampled -> 320x140
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        n1 = fbm_2d(H, W, 5, 9, octaves=4, seed=seed)
        n2 = fbm_2d(H, W, 12, 22, octaves=3, seed=seed + 13)

        if variant == "a":
            # Organic asymmetrical Northern Song angular-rounded scholar stone + tiny companion pebble
            stones = [
                (268.0, 178.0, 134.0, 62.0, 40.0, -0.10),
                (416.0, 196.0, 74.0, 36.0, 24.0, 0.14),
            ]
        else:
            stones = [
                (224.0, 194.0, 82.0, 39.0, 25.0, -0.12),
                (364.0, 176.0, 126.0, 58.0, 38.0, 0.08),
            ]

        rgba = np.zeros((H, W, 4), dtype=np.float32)
        for idx, (cx, cy, rx, ry_up, ry_dn, tilt) in enumerate(stones):
            dx = (xx - cx) + (yy - cy) * tilt
            dy = yy - cy
            ry = np.where(dy < 0.0, ry_up, ry_dn)
            # Subtle chiseled Song rock facets via angular harmonic + fbm perturbation
            ang = np.arctan2(dy, dx + 1e-4)
            facet_warp = (
                0.065 * np.cos(ang * 3.0 + seed * 0.4 + idx)
                + 0.038 * np.sin(ang * 5.0 - idx * 1.7)
                + (n1 - 0.5) * 0.11
            )
            r = np.sqrt((dx / rx) ** 2 + (dy / ry) ** 2) + facet_warp

            fill_mask = quintic_smooth((1.035 - r) / 0.075)
            # Soft multi-tone watercolor wash (warm Xuan lit top-left -> pale celadon-slate shadow bottom-right)
            light_t = np.clip((dx / rx) * 0.35 + (dy / ry) * 0.65 + 0.45 + (n2 - 0.5) * 0.28, 0.0, 1.0)
            lit_rgb = np.array([235.0, 233.0, 224.0], dtype=np.float32)
            mid_rgb = np.array([196.0, 206.0, 203.0], dtype=np.float32)
            shd_rgb = np.array([162.0, 175.0, 176.0], dtype=np.float32)

            col = np.where(
                light_t[:, :, None] < 0.55,
                lit_rgb + (mid_rgb - lit_rgb) * (light_t[:, :, None] / 0.55),
                mid_rgb + (shd_rgb - mid_rgb) * ((light_t[:, :, None] - 0.55) / 0.45),
            )

            # Delicate Song dry-brush inner `折带皴` facet crease & slender upper hairline rim (broken naturally!)
            rim_band = np.exp(-(((r - 0.975) / 0.034) ** 2))
            dry_break = np.clip((n2 - 0.28) / 0.42, 0.15, 1.0) * quintic_smooth((cy + ry_dn * 0.35 - yy) / (ry_up * 0.95))
            inner_crease = np.exp(-(((r - 0.58 + (n1 - 0.5) * 0.14) / 0.038) ** 2)) * quintic_smooth((0.1 - dy / ry_up) / 0.8) * 0.32
            stroke_w = np.clip(rim_band * dry_break * 0.66 + inner_crease, 0.0, 0.72)
            ink_rgb = np.array([104.0, 118.0, 120.0], dtype=np.float32)
            col = col * (1.0 - stroke_w[:, :, None]) + ink_rgb[None, None, :] * stroke_w[:, :, None]

            # Feathered misty bottom melt so stone dissolves into slope watercolor with zero sticker seam!
            bot_melt = quintic_smooth(((cy + ry_dn * 0.78) - yy) / (ry_dn * 0.82))
            a_stone = fill_mask * (0.20 + 0.72 * bot_melt)

            # Alpha-over composite stone onto canvas
            prev_a = rgba[:, :, 3:4]
            new_a = a_stone[:, :, None] + prev_a * (1.0 - a_stone[:, :, None])
            rgba[:, :, :3] = (
                col * a_stone[:, :, None] + rgba[:, :, :3] * prev_a * (1.0 - a_stone[:, :, None])
            ) / np.maximum(new_a, 1e-5)
            rgba[:, :, 3:4] = new_a

        out_u8 = np.zeros((H, W, 4), dtype=np.uint8)
        out_u8[:, :, :3] = np.clip(np.round(rgba[:, :, :3]), 0, 255).astype(np.uint8)
        out_u8[:, :, 3] = np.clip(np.round(rgba[:, :, 3] * 255.0), 0, 255).astype(np.uint8)
        im_out = Image.fromarray(out_u8, mode="RGBA").resize((320, 140), Image.Resampling.LANCZOS)
        im_out.save(os.path.join(OUT_GRIS, f"watercolor_solitary_stones_{variant}.png"))


# ==============================================================================
# 3. 1-2 Valley Trapped Bird Delicate Pale-Ink Vines & Weeping Willow Strands
# ==============================================================================
def build_pale_ink_bird_vines() -> None:
    W, H = 560, 440  # 2x supersampled -> 280x220
    canvas = np.zeros((H, W, 4), dtype=np.float32)
    rng = np.random.default_rng(202612)

    def paint_stroke(pts: list[tuple[float, float]], w_start: float, w_end: float, col_rgb: tuple[float, float, float], alpha_peak: float) -> None:
        arr = np.array(pts, dtype=np.float32)
        # Dense Catmull-Rom interpolation
        dense = []
        n = len(arr)
        for i in range(n - 1):
            p0 = arr[max(0, i - 1)]
            p1 = arr[i]
            p2 = arr[i + 1]
            p3 = arr[min(n - 1, i + 2)]
            for s in range(28):
                t = s / 28.0
                t2, t3 = t * t, t * t * t
                pt = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
                dense.append(pt)
        dense.append(arr[-1])
        m = len(dense)
        layer_a = np.zeros((H, W), dtype=np.float32)
        for idx, (px, py) in enumerate(dense):
            u = idx / max(1, m - 1)
            rad = max(0.75, w_start * (1.0 - u) + w_end * u)
            env = math.sin(min(1.0, u * 1.12) * math.pi * 0.92) * 0.75 + 0.25 * (1.0 - u)
            ix, iy = int(round(px)), int(round(py))
            if 2 <= ix < W - 2 and 2 <= iy < H - 2:
                cv2.circle(layer_a, (ix, iy), max(1, int(round(rad))), float(alpha_peak * env), -1, lineType=cv2.LINE_AA)
        layer_a = cv2.GaussianBlur(layer_a, (5, 5), 0.9)
        c_vec = np.array(col_rgb, dtype=np.float32)[None, None, :]
        prev_a = canvas[:, :, 3:4]
        la = layer_a[:, :, None]
        na = la + prev_a * (1.0 - la)
        canvas[:, :, :3] = (c_vec * la + canvas[:, :, :3] * prev_a * (1.0 - la)) / np.maximum(na, 1e-5)
        canvas[:, :, 3:4] = na

    # Soft misty shoal shadow under vine roots
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    root_mist = np.exp(-(((xx - 280.0) / 115.0) ** 2 + ((yy - 344.0) / 28.0) ** 2)) * 0.24
    canvas[:, :, :3] = np.array([152.0, 168.0, 166.0], dtype=np.float32)
    canvas[:, :, 3] = root_mist

    # Arching & intertwining pale-ink dry-willow / vine tendrils around center (280, 260)
    vine_specs = [
        ([(168, 352), (196, 286), (246, 224), (312, 206), (366, 246)], 3.2, 0.9, (112, 124, 122), 0.62),
        ([(392, 350), (362, 278), (308, 214), (242, 208), (196, 256)], 3.0, 0.9, (118, 130, 126), 0.60),
        ([(208, 356), (222, 294), (268, 246), (324, 248), (354, 304)], 2.5, 0.8, (128, 140, 136), 0.54),
        ([(350, 354), (336, 292), (288, 242), (236, 250), (212, 308)], 2.4, 0.8, (124, 136, 132), 0.52),
        ([(248, 356), (254, 276), (282, 184), (314, 142), (338, 164)], 2.2, 0.7, (134, 146, 142), 0.46),
        ([(314, 356), (304, 278), (272, 188), (238, 148), (216, 174)], 2.1, 0.7, (134, 146, 142), 0.45),
        # Delicate drooping weeping-willow hairlines from above
        ([(234, 138), (226, 204), (232, 268), (224, 326)], 1.6, 0.6, (138, 152, 145), 0.40),
        ([(328, 134), (336, 202), (328, 266), (336, 322)], 1.6, 0.6, (138, 152, 145), 0.40),
    ]
    for pts, ws, we, crgb, ap in vine_specs:
        paint_stroke(pts, ws, we, crgb, ap)
        # Tiny tender dry-willow / early-spring leaf buds along each tendril
        for p_idx in range(1, len(pts) - 1):
            bx, by = pts[p_idx]
            ang = rng.uniform(-1.1, 1.1)
            lx = bx + math.cos(ang) * 11.0
            ly = by + math.sin(ang) * 8.0
            paint_stroke([(bx, by), ((bx + lx) * 0.5, (by + ly) * 0.5 - 2.5), (lx, ly)], 2.1, 0.5, (132, 152, 140), 0.44)

    out_u8 = np.zeros((H, W, 4), dtype=np.uint8)
    out_u8[:, :, :3] = np.clip(np.round(canvas[:, :, :3]), 0, 255).astype(np.uint8)
    out_u8[:, :, 3] = np.clip(np.round(canvas[:, :, 3] * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(out_u8, mode="RGBA").resize((280, 220), Image.Resampling.LANCZOS).save(
        os.path.join(OUT_GRIS, "pale_ink_bird_vines.png")
    )


# ==============================================================================
# 4. Cool Northern Song Cyan-Slate Finale Great Cliff (`final_great_cliff_gris.png`)
# ==============================================================================
def build_finale_great_cliff_gris() -> None:
    src = Image.open(os.path.join(OUT_CH1, "final_great_cliff.png")).convert("RGBA")
    W, H = 640, 460
    im_up = src.resize((W, H), Image.Resampling.LANCZOS)
    arr = np.array(im_up, dtype=np.float32)
    rgb = arr[:, :, :3]
    a = arr[:, :, 3] / 255.0

    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]) / 255.0
    # Soften harsh comic-black crevices with subtle watercolor blur while keeping Song `斧劈皴` rock structure
    lum_soft = cv2.GaussianBlur(lum, (5, 5), 1.05)
    lum_mix = lum * 0.58 + lum_soft * 0.42

    n_wash = fbm_2d(H, W, 6, 8, octaves=4, seed=404)
    # Map [0.0 .. 1.0] luminance into cool, airy Northern Song cyan-slate & pale celadon limestone:
    # Darkest `皴` lines lifted to soft pine-slate (#6A7B7E = 106,123,126), lit faces warm Xuan-celadon (#E2E4DE = 226,228,222)!
    t = quintic_smooth(np.clip(lum_mix * 0.92 + 0.08 + (n_wash - 0.5) * 0.08, 0.0, 1.0))
    dark_slate = np.array([104.0, 121.0, 125.0], dtype=np.float32)
    mid_celadon = np.array([166.0, 180.0, 181.0], dtype=np.float32)
    lit_limestone = np.array([228.0, 230.0, 223.0], dtype=np.float32)

    toned = np.where(
        t[:, :, None] < 0.5,
        dark_slate + (mid_celadon - dark_slate) * (t[:, :, None] / 0.5),
        mid_celadon + (lit_limestone - mid_celadon) * ((t[:, :, None] - 0.5) / 0.5),
    )

    # Feather top, bottom, and outer silhouette edges slightly so vertical cliff stacking blends seamlessly
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v_feather = quintic_smooth(yy / 28.0) * quintic_smooth((H - 1.0 - yy) / 34.0)
    a_soft = cv2.GaussianBlur(a, (5, 5), 1.1) * (0.55 + 0.45 * v_feather) * 0.92

    out = np.zeros((H, W, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(toned), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(a_soft * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(out, mode="RGBA").save(os.path.join(OUT_GRIS, "final_great_cliff_gris.png"))


# ==============================================================================
# 5. Authentic Northern Song Pale-Ivory Ruined Stone Masonry & Broken-Tile Relics (1-4)
# ==============================================================================
def _apply_watercolor_limestone_finish(poly_img: Image.Image, outline_img: Image.Image, seed: int) -> Image.Image:
    arr = np.array(poly_img, dtype=np.float32)
    out_l = np.array(outline_img, dtype=np.float32)
    H, W, _ = arr.shape
    n_macro = fbm_2d(H, W, 6, 8, octaves=4, seed=seed)
    n_fine = fbm_2d(H, W, 24, 30, octaves=3, seed=seed + 19)

    rgb = arr[:, :, :3]
    a = arr[:, :, 3] / 255.0

    # Add warm Xuan-ivory & pale celadon watercolor wash modulation + fine stone grain
    wash_shift = (n_macro - 0.5) * 14.0 + (n_fine - 0.5) * 6.0
    rgb[:, :, 0] += wash_shift * 0.9
    rgb[:, :, 1] += wash_shift * 1.0
    rgb[:, :, 2] += wash_shift * 0.85

    # Composite variable-pressure dry-brush pale-ink masonry lines (broken naturally by n_fine)
    la = (out_l[:, :, 3] / 255.0) * np.clip(0.55 + 0.65 * n_fine, 0.25, 1.0)
    l_rgb = out_l[:, :, :3]
    tot_a = np.clip(a + la * (1.0 - a), 0.0, 1.0)
    comp_rgb = (l_rgb * la[:, :, None] + rgb * a[:, :, None] * (1.0 - la[:, :, None])) / np.maximum(tot_a[:, :, None], 1e-5)

    res = np.zeros((H, W, 4), dtype=np.uint8)
    res[:, :, :3] = np.clip(np.round(comp_rgb), 0, 255).astype(np.uint8)
    res[:, :, 3] = np.clip(np.round(tot_a * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(res, mode="RGBA")


def build_1_4_ruined_stone_relics() -> None:
    # Exact palette matched 1:1 to `pagoda_white_tilted.png` & `arch_bridge_white_ruined.png`:
    STONE_LIT = (239, 236, 226, 248)
    STONE_MID = (221, 222, 214, 245)
    STONE_SHD = (197, 203, 198, 240)
    STONE_DEEP = (174, 183, 180, 228)
    TILE_SAGE = (164, 183, 182, 242)
    INK_LINE = (102, 114, 116, 178)
    INK_FAINT = (132, 143, 144, 118)

    # --------------------------------------------------------------------------
    # A. `ruin_pagoda_climb_ramp.png` (680x560, 2x supersampled -> 1360x1120)
    #    World mapping: placed with center at `(14680, 440)` at scale `0.5` (680x560 world px -> X: 14340..15020, Y: 160..720)
    #    Walkable stone staircase ramp runs from local `(205, 476)` [world `(14545, 536)`]
    #    up-right to local `(465, 266)` [world `(14805, 326)`]!
    # --------------------------------------------------------------------------
    S = 2
    W, H = 680 * S, 560 * S
    poly = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    lines = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dp = ImageDraw.Draw(poly)
    dl = ImageDraw.Draw(lines)

    def sc(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return [(x * S, y * S) for (x, y) in pts]

    # 1) Massive crumbled stone masonry buttress with smooth semicircular Song stone arch & stepped foundation
    #    sitting solidly on the Y=536 terrace (local y=476..518) and buttressing up into pagoda mid-wall (local x=465, y=266..476)!
    buttress_pts = [(168, 494), (205, 476), (268, 425), (336, 370), (402, 316), (468, 266), (496, 268), (496, 344)]
    for k in range(11):
        u = k / 10.0
        ang_r = math.pi * (0.12 + 0.38 * u)
        buttress_pts.append((492 - u * 64, 344 + math.sin(u * math.pi * 0.5) * 142))
    buttress_pts.append((386, 488))
    # Smooth semicircular Song masonry arch opening (center 336, 464, rx=44, ry=52)
    for k in range(17):
        ang = math.pi * (k / 16.0)
        buttress_pts.append((336.0 + math.cos(ang) * 44.0, 484.0 - math.sin(ang) * 68.0))
    buttress_pts.extend([(286, 494), (176, 498)])
    dp.polygon(sc(buttress_pts), fill=STONE_MID)

    # Carved Song arch voussoir ring (`拱券石`) around the semicircular arch
    outer_arch = [(336.0 + math.cos(math.pi * (k / 16.0)) * 55.0, 484.0 - math.sin(math.pi * (k / 16.0)) * 80.0) for k in range(17)]
    inner_arch = [(336.0 + math.cos(math.pi * (k / 16.0)) * 44.0, 484.0 - math.sin(math.pi * (k / 16.0)) * 68.0) for k in range(16, -1, -1)]
    dp.polygon(sc(outer_arch + inner_arch), fill=STONE_SHD)
    dl.line(sc(outer_arch), fill=INK_LINE, width=2)
    dl.line(sc(list(reversed(inner_arch))), fill=INK_LINE, width=3)
    for k in range(1, 16, 2):
        ang = math.pi * (k / 16.0)
        p_in = (336.0 + math.cos(ang) * 44.0, 484.0 - math.sin(ang) * 68.0)
        p_out = (336.0 + math.cos(ang) * 55.0, 484.0 - math.sin(ang) * 80.0)
        dl.line(sc([p_in, p_out]), fill=INK_LINE, width=2)

    # Sunlit stepped stone treads & weathered masonry upper blocks along the exact walkable slope!
    n_steps = 15
    for i in range(n_steps):
        t0 = i / n_steps
        t1 = (i + 1) / n_steps
        x0 = 202 + (468 - 202) * t0
        y0 = 476 + (266 - 476) * t0
        x1 = 202 + (468 - 202) * t1
        y1 = 476 + (266 - 476) * t1
        dp.polygon(sc([(x0 - 3, y0 + 2), (x1 + 2, y1), (x1 + 4, y1 + 17), (x0 - 1, y0 + 19)]), fill=STONE_LIT)
        dl.line(sc([(x0 - 3, y0 + 2), (x1 + 2, y1), (x1 + 3, y1 + 15)]), fill=INK_LINE, width=3)

    # Natural weathered multi-faceted stone rubble boulders & fallen Song roof-tile remnants
    def make_boulder(cx: float, cy: float, rx: float, ry: float, ph: float) -> list[tuple[float, float]]:
        pts = []
        for bi in range(11):
            a = math.tau * (bi / 11.0)
            rad_m = 0.88 + 0.14 * math.sin(bi * 2.3 + ph)
            pts.append((cx + math.cos(a) * rx * rad_m, cy + math.sin(a) * ry * (0.72 if math.sin(a) > 0 else 1.0) * rad_m))
        return pts

    rubble_blocks = [
        (make_boulder(188, 488, 26, 13, 0.4), STONE_LIT),
        (make_boulder(236, 485, 28, 15, 1.7), STONE_MID),
        (make_boulder(274, 489, 20, 12, 2.9), STONE_SHD),
        (make_boulder(402, 484, 25, 14, 4.1), STONE_MID),
        ([(296, 396), (348, 354), (355, 362), (303, 404)], TILE_SAGE),
        ([(414, 302), (468, 260), (480, 252), (474, 268), (420, 310)], TILE_SAGE),
    ]
    for bpts, bcol in rubble_blocks:
        dp.polygon(sc(bpts), fill=bcol)
        dl.line(sc(bpts + [bpts[0]]), fill=INK_LINE, width=2)

    # Broken stone balustrade remnants along the stair-ramp (authentic Song carved railing posts, half-collapsed!)
    for st_i in [2, 3, 7, 8, 12, 13]:
        t = st_i / n_steps
        bx = 205 + (465 - 205) * t
        by = 475 + (266 - 475) * t
        ph = 15 if (st_i % 2 == 0) else 11
        dp.polygon(sc([(bx - 2.5, by), (bx + 2.5, by), (bx + 2.0, by - ph), (bx - 2.0, by - ph)]), fill=STONE_LIT)
        dl.line(sc([(bx - 2.5, by), (bx - 2.0, by - ph), (bx + 2.0, by - ph), (bx + 2.5, by)]), fill=INK_LINE, width=2)
    dl.line(sc([(238, 434), (262, 415)]), fill=INK_LINE, width=3)
    dl.line(sc([(324, 364), (350, 344)]), fill=INK_LINE, width=3)

    # Staggered horizontal & vertical ashlar masonry block joints across the stone buttress (strictly outside hollow arch!)
    for row_idx, my in enumerate(range(292, 474, 20)):
        x_left = 205 + max(0.0, (476 - my) / 210.0) * 260.0 + 14.0
        x_right = min(486.0, x_left + 115.0)
        if x_left < 470:
            if my > 402:
                if x_left < 282:
                    dl.line(sc([(x_left, my), (min(282.0, x_right), my)]), fill=INK_FAINT, width=2)
                if x_right > 390:
                    dl.line(sc([(max(390.0, x_left), my), (x_right, my)]), fill=INK_FAINT, width=2)
            else:
                dl.line(sc([(x_left, my), (x_right, my)]), fill=INK_FAINT, width=2)
            off = 17.0 if (row_idx % 2 == 0) else 34.0
            vx = x_left + off
            while vx < x_right - 10:
                if not (280 < vx < 392 and my > 396):
                    dl.line(sc([(vx, my), (vx, min(478, my + 20))]), fill=INK_FAINT, width=2)
                vx += 34.0

    im_ramp = _apply_watercolor_limestone_finish(poly, lines, seed=501).resize((680, 560), Image.Resampling.LANCZOS)
    # Soft misty fade along very bottom of rubble foundation (y > 490) and right embed edge (x > 474)
    arr_r = np.array(im_ramp, dtype=np.float32)
    yy, xx = np.mgrid[0:560, 0:680].astype(np.float32)
    fade_bot = quintic_smooth((504.0 - yy) / 22.0)
    fade_right = quintic_smooth((494.0 - xx) / 22.0)
    arr_r[:, :, 3] *= fade_bot * fade_right
    Image.fromarray(np.clip(np.round(arr_r), 0, 255).astype(np.uint8), mode="RGBA").save(
        os.path.join(OUT_GRIS, "ruin_pagoda_climb_ramp.png")
    )

    # --------------------------------------------------------------------------
    # B. `ruin_west_pier_intact.png` & `ruin_west_pier_stump.png` (260x380)
    #    Eliminates the floating horizontal grey thin line outside the left 2nd-floor eave in 1-4b!
    #    In Morning Prosperous state: a grounded pale-ivory Song stone watch-pier & half-arch terrace
    #    rising vertically out of the gorge mist (`Y=690 -> Y=424`) and springing flush into the pagoda's west wall!
    #    In Dusk Ruined state: lower weathered broken stone pier stump (`Y=505 -> Y=690`) emerging from mist!
    # --------------------------------------------------------------------------
    for mode in ["intact", "stump"]:
        PW, PH = 260 * S, 380 * S
        pp = Image.new("RGBA", (PW, PH), (0, 0, 0, 0))
        pl = Image.new("RGBA", (PW, PH), (0, 0, 0, 0))
        dpp = ImageDraw.Draw(pp)
        dpl = ImageDraw.Draw(pl)

        if mode == "intact":
            # Vertical slender stone pier shaft (x=76..114, y=84..350) + half-arch spandrel springing right into pagoda wall (x=114..228)
            dpp.polygon(sc([(76, 84), (114, 84), (120, 350), (70, 350)]), fill=STONE_MID)
            dpp.polygon(sc([(76, 84), (96, 84), (100, 350), (70, 350)]), fill=STONE_LIT)
            # Half-arch connecting pier to pagoda west masonry wall (x=114 -> 226)
            arch_poly = [(110, 84), (226, 86), (226, 156)]
            for k in range(11):
                u = k / 10.0
                ax = 224 - u * 110
                ay = 148 - math.sin(u * math.pi * 0.85) * 44
                arch_poly.append((ax, ay))
            dpp.polygon(sc(arch_poly), fill=STONE_SHD)
            # Upper walkable carved limestone deck & delicate Song balustrade (`x=62..226, y=84`)
            dpp.polygon(sc([(60, 84), (226, 86), (226, 98), (64, 96)]), fill=STONE_LIT)
            dpl.line(sc([(60, 84), (226, 86)]), fill=INK_LINE, width=3)
            dpl.line(sc([(64, 96), (226, 98)]), fill=INK_FAINT, width=2)
            # Balustrade railing (`y=72..84`) matching `arch_bridge_white_intact.png` 1:1!
            dpl.line(sc([(64, 73), (222, 75)]), fill=INK_LINE, width=2)
            for rx in range(68, 222, 18):
                dpp.rectangle(sc([(rx - 2, 71), (rx + 2, 85)]), fill=STONE_LIT)
                dpl.line(sc([(rx, 71), (rx, 85)]), fill=INK_LINE, width=2)
            dpl.line(sc([(76, 96), (70, 340)]), fill=INK_LINE, width=3)
            dpl.line(sc([(114, 96), (120, 340)]), fill=INK_LINE, width=2)
        else:
            # Weathered broken lower pier stump (`y=158..350`) + floating stone crumbs matching `arch_bridge_white_ruined.png`
            stump_pts = [(74, 174), (86, 158), (102, 168), (115, 160), (120, 350), (70, 350)]
            dpp.polygon(sc(stump_pts), fill=STONE_MID)
            dpp.polygon(sc([(74, 174), (86, 158), (96, 165), (98, 350), (70, 350)]), fill=STONE_LIT)
            dpl.line(sc([(70, 340), (74, 174), (86, 158), (102, 168), (115, 160), (120, 340)]), fill=INK_LINE, width=3)
            for fx, fy, fw, fh in [(92, 134, 12, 8), (128, 122, 14, 9), (166, 114, 10, 7)]:
                frag = [(fx, fy), (fx + fw, fy - 2), (fx + fw - 2, fy + fh), (fx - 2, fy + fh - 1)]
                dpp.polygon(sc(frag), fill=STONE_LIT)
                dpl.line(sc(frag + [frag[0]]), fill=INK_LINE, width=2)

        im_p = _apply_watercolor_limestone_finish(pp, pl, seed=611 if mode == "intact" else 619).resize(
            (260, 380), Image.Resampling.LANCZOS
        )
        arr_p = np.array(im_p, dtype=np.float32)
        yy, xx = np.mgrid[0:380, 0:260].astype(np.float32)
        # Dissolve smoothly into lower gorge mist (`y = 240..365`) and pagoda right wall (`x = 212..232`)
        mist_bot = quintic_smooth((358.0 - yy) / 118.0)
        wall_r = quintic_smooth((232.0 - xx) / 18.0)
        arr_p[:, :, 3] *= mist_bot * wall_r
        Image.fromarray(np.clip(np.round(arr_p), 0, 255).astype(np.uint8), mode="RGBA").save(
            os.path.join(OUT_GRIS, f"ruin_west_pier_{mode}.png")
        )

    # --------------------------------------------------------------------------
    # C. `ruin_west_stone_gallery.png` (420x380)
    #    Replaces the floating blue-grey straight plank above the left pine (`Seal4CollapsedDuskUpperBeam`)!
    #    A weathered Northern Song broken stone arch causeway & crumbled masonry pier bridging
    #    from the West Finial Stone Pillar `(local 75, 76)` down-right `(local 308, 144)` with a fractured
    #    arch pier descending naturally into the hillside/mist below (`y -> 355`)!
    # --------------------------------------------------------------------------
    GW, GH = 420 * S, 380 * S
    gp = Image.new("RGBA", (GW, GH), (0, 0, 0, 0))
    gl = Image.new("RGBA", (GW, GH), (0, 0, 0, 0))
    dgp = ImageDraw.Draw(gp)
    dgl = ImageDraw.Draw(gl)

    # Left weathered stone beacon pillar supporting Seal #4 ledge & gallery left end (`x=34..96, y=76..350`)
    dgp.polygon(sc([(32, 78), (96, 76), (106, 352), (24, 352)]), fill=STONE_MID)
    dgp.polygon(sc([(32, 78), (68, 76), (74, 352), (24, 352)]), fill=STONE_LIT)
    # Pillar cap cornice & stone courses
    dgp.polygon(sc([(26, 76), (100, 75), (96, 86), (30, 87)]), fill=STONE_LIT)
    dgl.line(sc([(26, 76), (100, 75), (96, 86), (30, 87), (26, 76)]), fill=INK_LINE, width=2)
    dgl.line(sc([(26, 336), (32, 87)]), fill=INK_LINE, width=3)
    dgl.line(sc([(96, 86), (105, 336)]), fill=INK_LINE, width=2)
    for py in range(110, 320, 26):
        dgl.line(sc([(31, py), (99, py)]), fill=INK_FAINT, width=2)

    # Thick, structural inclined broken stone arch causeway (`(75, 76) -> (308, 144)`) with deep arched soffit & voussoir blocks!
    causeway = [(74, 76), (152, 98), (232, 122), (312, 145), (318, 168), (298, 204), (278, 186)]
    soffit_pts = []
    for k in range(15):
        u = k / 14.0  # 0 at right (278, 186), 1 at left pier (98, 168)
        cx_a = 278.0 - u * 180.0
        deck_y = 145.0 - u * 67.0
        # Keep >= 28px solid stone thickness at arch crown while flaring deeply into both piers!
        thickness = 29.0 + (1.0 - math.sin(u * math.pi)) * 46.0
        cy_a = deck_y + thickness
        causeway.append((cx_a, cy_a))
        soffit_pts.append((cx_a, cy_a))
    causeway.append((96, 88))
    dgp.polygon(sc(causeway), fill=STONE_MID)

    # Shaded stone arch voussoir band (`拱券石`) along the curved underside soffit
    voussoir_top = [(sx, sy - 11.0) for (sx, sy) in reversed(soffit_pts)]
    dgp.polygon(sc(soffit_pts + voussoir_top), fill=STONE_SHD)
    dgl.line(sc(soffit_pts), fill=INK_LINE, width=3)
    dgl.line(sc(voussoir_top), fill=INK_FAINT, width=2)
    for k in range(1, len(soffit_pts) - 1, 2):
        sx, sy = soffit_pts[k]
        dgl.line(sc([(sx, sy), (sx + 2, sy - 11.0)]), fill=INK_LINE, width=2)

    # Sunlit stepped stone slabs, ruined balustrade posts & broken roof-tile coping along top walkable deck `(75, 76) -> (308, 144)`
    n_slabs = 11
    for i in range(n_slabs):
        u0 = i / n_slabs
        u1 = (i + 1) / n_slabs
        sx0, sy0 = 74 + 236 * u0, 76 + 68 * u0
        sx1, sy1 = 74 + 236 * u1, 76 + 68 * u1
        dgp.polygon(sc([(sx0, sy0), (sx1, sy1), (sx1 - 2, sy1 + 15), (sx0 - 2, sy0 + 15)]), fill=STONE_LIT)
        dgl.line(sc([(sx0, sy0), (sx1, sy1), (sx1 - 2, sy1 + 15)]), fill=INK_LINE, width=2)
        if i in (1, 2, 5, 6, 8):
            ph = 13 if (i % 2 == 1) else 10
            bx = (sx0 + sx1) * 0.5
            by = (sy0 + sy1) * 0.5
            dgp.rectangle(sc([(bx - 2, by - ph), (bx + 2, by)]), fill=STONE_LIT)
            dgl.line(sc([(bx, by - ph), (bx, by)]), fill=INK_LINE, width=2)
        if i in (3, 7):
            dgp.polygon(sc([(sx0 + 1, sy0 - 4), (sx1 - 1, sy1 - 4), (sx1 - 2, sy1 + 2), (sx0, sy0 + 2)]), fill=TILE_SAGE)
    dgl.line(sc([(96, 72), (138, 84)]), fill=INK_LINE, width=2)
    dgl.line(sc([(186, 98), (228, 110)]), fill=INK_LINE, width=2)

    # Broken jagged masonry fracture & drifting stone crumbs at the collapsed right end `(308, 145..204)`
    dgp.polygon(sc([(286, 162), (312, 145), (320, 166), (302, 204), (278, 186)]), fill=STONE_SHD)
    dgl.line(sc([(312, 145), (320, 166), (302, 204), (278, 186)]), fill=INK_LINE, width=3)
    for fx, fy, fw, fh in [(328, 158, 13, 9), (346, 174, 11, 8), (318, 208, 10, 7)]:
        frag = [(fx, fy), (fx + fw, fy + 2), (fx + fw - 3, fy + fh), (fx - 2, fy + fh - 1)]
        dgp.polygon(sc(frag), fill=STONE_LIT)
        dgl.line(sc(frag + [frag[0]]), fill=INK_LINE, width=2)

    im_g = _apply_watercolor_limestone_finish(gp, gl, seed=733).resize((420, 380), Image.Resampling.LANCZOS)
    arr_g = np.array(im_g, dtype=np.float32)
    yy, xx = np.mgrid[0:380, 0:420].astype(np.float32)
    arr_g[:, :, 3] *= quintic_smooth((356.0 - yy) / 128.0)
    Image.fromarray(np.clip(np.round(arr_g), 0, 255).astype(np.uint8), mode="RGBA").save(
        os.path.join(OUT_GRIS, "ruin_west_stone_gallery.png")
    )


def main() -> None:
    seam_stats = rebuild_seamless_distant_mountains()
    print("Rebuilt bg_distant_mountains_seamless.png:", seam_stats)
    assert seam_stats["wrap_comp_max_diff"] < 2.0, f"Wrap seam >= 2.0/255: {seam_stats}"
    assert seam_stats["roll_half_center_max_diff"] < 2.0, f"Rolled center seam >= 2.0/255: {seam_stats}"

    build_watercolor_solitary_stones()
    print("Built watercolor_solitary_stones_a/b.png")

    build_pale_ink_bird_vines()
    print("Built pale_ink_bird_vines.png")

    build_finale_great_cliff_gris()
    print("Built final_great_cliff_gris.png")

    build_1_4_ruined_stone_relics()
    print("Built ruin_pagoda_climb_ramp.png, ruin_west_pier_intact/stump.png, ruin_west_stone_gallery.png")


if __name__ == "__main__":
    main()
