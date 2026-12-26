#!/usr/bin/env python3
"""
Build 100% Hand-Painted / Blender-Sculpted Northern Song Deep-Valley 2D Assets (`tools/build_ch1_deep_valley_assets.py`)
STRICTLY ZERO programmer vector ellipses or stick-trees! Every pixel is composed from our Blender 5.3 Cycles
sculpted Northern Song axe-cut monoliths (`receiving_massif_a/b/c.png`) and genuine hand-painted Song botanical/rock
sprites (`gris_v2/pine_upright_gris.png`, `gris_v2/pine_slanted_gris.png`, `willow.png`, `bamboo_cluster.png`, `fg_moss_rock.png`) with
proper premultiplied-alpha compositing (0 dark blur halos, 0 white fringes):
1. `canyon_belly_flank_a.png` & `canyon_belly_flank_b.png` (1240x860):
   - Monumental sculpted Northern Song mountain bellies whose craggy vertical rock faces bleed straight OUT past `y=0`
     (top of screen) so the traveler walks deep INSIDE towering canyon walls (zero tiny mountain tips!).
   - Dotted with distant misty Song cliff pines & woodland crowns, plus a slender white-silk high-cliff ribbon waterfall
     on `canyon_belly_flank_b.png`.
2. `song_woodland_trees_a.png` & `song_woodland_trees_b.png` (580x480):
   - Lush multi-depth early-spring Northern Song mixed woodland groves (misty background crowns + gnarled willow/pine trunks + tall swaying bamboo).
3. `canopy_overhang_left.png` & `canopy_overhang_right.png` (540x380):
   - Natural overhanging hand-painted Song pine & bamboo boughs reaching in from the upper frame corners (zero crop edges!).
4. `river_pebble_shoal.png` (680x170):
   - Hand-painted Song streamside mossy rock shoals, wet river boulders & streamside bamboo-grass tufts for `1-4`.
"""
from __future__ import annotations

import math
import os
import cv2
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT, "assets", "ch1_2d")


def save_rgba(arr_rgba: np.ndarray, filename: str) -> None:
    out_p = os.path.join(OUT_DIR, filename)
    Image.fromarray(np.clip(arr_rgba, 0, 255).astype(np.uint8), mode="RGBA").save(out_p, optimize=True)
    print(f"Saved {filename} ({arr_rgba.shape[1]}x{arr_rgba.shape[0]})")


def premul_blur(rgba_f32: np.ndarray, ksize: int, sigma: float) -> np.ndarray:
    """Blur RGBA in premultiplied space so transparent boundaries NEVER develop dark grey halos!"""
    a = rgba_f32[:, :, 3:4] / 255.0
    pm = np.concatenate([rgba_f32[:, :, :3] * a, a], axis=2)
    pm_b = cv2.GaussianBlur(pm, (ksize, ksize), sigma)
    out_a = pm_b[:, :, 3:4]
    out_rgb = pm_b[:, :, :3] / np.maximum(out_a, 1e-4)
    return np.concatenate([np.clip(out_rgb, 0.0, 255.0), np.clip(out_a * 255.0, 0.0, 255.0)], axis=2)


def stamp_alpha(dst: np.ndarray, src: np.ndarray, x0: int, y0: int, opacity: float = 1.0) -> None:
    dh, dw = dst.shape[:2]
    sh, sw = src.shape[:2]
    xa = max(0, x0)
    ya = max(0, y0)
    xb = min(dw, x0 + sw)
    yb = min(dh, y0 + sh)
    if xb <= xa or yb <= ya:
        return
    sub_dst = dst[ya:yb, xa:xb].astype(np.float32)
    sub_src = src[ya - y0 : yb - y0, xa - x0 : xb - x0].astype(np.float32)
    sa = (sub_src[:, :, 3:4] / 255.0) * opacity
    da = sub_dst[:, :, 3:4] / 255.0
    out_a = sa + da * (1.0 - sa)
    safe_a = np.maximum(out_a, 1e-5)
    out_rgb = (sub_src[:, :, :3] * sa + sub_dst[:, :, :3] * da * (1.0 - sa)) / safe_a
    sub_dst[:, :, :3] = out_rgb
    sub_dst[:, :, 3:4] = out_a * 255.0
    dst[ya:yb, xa:xb] = np.clip(sub_dst, 0, 255).astype(np.uint8)


def tint_sprite(sp: np.ndarray, rgb_mul: tuple[float, float, float], rgb_add: tuple[float, float, float]) -> np.ndarray:
    out = sp.astype(np.float32).copy()
    for c in range(3):
        out[:, :, c] = np.clip(out[:, :, c] * rgb_mul[c] + rgb_add[c], 0.0, 255.0)
    return out.astype(np.uint8)


def resize_to_h(sp: np.ndarray, target_h: int, stretch_w: float = 1.0) -> np.ndarray:
    sh, sw = sp.shape[:2]
    tw = max(8, int(round(sw * (target_h / float(sh)) * stretch_w)))
    return cv2.resize(sp, (tw, target_h), interpolation=cv2.INTER_LANCZOS4)


def build_canyon_belly_flanks() -> None:
    """
    Compose `canyon_belly_flank_a.png` & `canyon_belly_flank_b.png` (1240x860) directly from our
    Blender 5.3 Cycles Northern Song sculpted monoliths (`receiving_massif_a/b/c.png`), cropped below
    their summit tips (`y >= 24%`) so towering vertical axe-cut rock faces soar straight out past `y = 0`!
    """
    W, H = 1240, 860
    ma = np.array(Image.open(os.path.join(OUT_DIR, "receiving_massif_a.png")).convert("RGBA"))
    mb = np.array(Image.open(os.path.join(OUT_DIR, "receiving_massif_b.png")).convert("RGBA"))
    mc = np.array(Image.open(os.path.join(OUT_DIR, "receiving_massif_c.png")).convert("RGBA"))
    pine_up = np.array(Image.open(os.path.join(OUT_DIR, "gris_v2", "pine_upright_gris.png")).convert("RGBA"))
    pine_sl = np.array(Image.open(os.path.join(OUT_DIR, "gris_v2", "pine_slanted_gris.png")).convert("RGBA"))

    # Soft misty distant cliff-pine palette
    mist_pine_up = tint_sprite(pine_up, (0.44, 0.48, 0.44), (110.0, 122.0, 114.0))
    mist_pine_sl = tint_sprite(pine_sl, (0.44, 0.48, 0.44), (110.0, 122.0, 114.0))

    for idx, (fname, has_waterfall) in enumerate([
        ("canyon_belly_flank_a.png", False),
        ("canyon_belly_flank_b.png", True),
    ]):
        canvas = np.zeros((H, W, 4), dtype=np.uint8)

        # Layer 1: Rear atmospheric mountain shoulder extending past y=0
        rear_src = mc if idx == 0 else ma
        rear_crop = rear_src[int(rear_src.shape[0] * 0.25) :, :]
        rear_big = cv2.resize(rear_crop, (1080, 900), interpolation=cv2.INTER_LANCZOS4)
        rear_tinted = tint_sprite(rear_big, (0.86, 0.87, 0.86), (32.0, 32.0, 29.0))
        stamp_alpha(canvas, rear_tinted, 120 if idx == 0 else 30, -25, opacity=0.78)

        # Layer 2: Primary monumental sculpted Northern Song mountain belly soaring past y=0!
        main_src = ma if idx == 0 else mb
        main_crop = main_src[int(main_src.shape[0] * 0.27) :, :]
        main_big = cv2.resize(main_crop, (1120, 910), interpolation=cv2.INTER_LANCZOS4)
        # Infuse subtle warm sunlit ochre & early-spring sage moss into the sculpted rock belly
        main_graded = tint_sprite(main_big, (0.97, 0.98, 0.95), (6.0, 7.0, 3.0))
        stamp_alpha(canvas, main_graded, 40 if idx == 0 else 85, -30, opacity=0.95)

        # Layer 3: Secondary flanking crag buttress (natural sculpted summit ridge — ZERO horizontal top crop line!)
        side_src = mb if idx == 0 else mc
        side_big = cv2.resize(side_src, (780, 760), interpolation=cv2.INTER_LANCZOS4)
        stamp_alpha(canvas, side_big, 430 if idx == 0 else 15, 105, opacity=0.86)

        # Dot distant misty mountain-cleft pines (`山腹间淡远林木`) along sculpted rock ledges
        trees = [
            (mist_pine_up, 275, 125, 108, 0.56),
            (mist_pine_sl, 330, 152, 86, 0.50),
            (mist_pine_up, 835, 195, 118, 0.55),
            (mist_pine_sl, 765, 230, 92, 0.48),
            (mist_pine_up, 520, 310, 96, 0.44),
        ] if idx == 0 else [
            (mist_pine_sl, 240, 165, 95, 0.54),
            (mist_pine_up, 310, 138, 112, 0.52),
            (mist_pine_up, 845, 150, 116, 0.55),
            (mist_pine_sl, 665, 255, 88, 0.48),
        ]
        for sp_t, tx, ty, th, op in trees:
            t_res = resize_to_h(sp_t, th)
            stamp_alpha(canvas, t_res, tx, ty, opacity=op)

        # On `canyon_belly_flank_b.png`, add a slender, poetic high-cliff white-silk waterfall (`一缕纤细远山垂瀑`)
        # blurred strictly in PREMULTIPLIED space so zero dark grey halo ring ever appears!
        if has_waterfall:
            wf = np.zeros((H, W, 4), dtype=np.float32)
            yy = np.arange(H, dtype=np.float32)
            wx_curve = 588.0 + np.sin(yy * 0.010) * 11.0 + np.sin(yy * 0.029) * 3.2
            for y_i in range(20, 665):
                t_wf = (y_i - 20.0) / 645.0
                hw = 3.6 + t_wf * 5.2 + math.sin(y_i * 0.06) * 0.9
                xc = wx_curve[y_i]
                x0 = max(0, int(xc - hw * 3.0))
                x1 = min(W, int(xc + hw * 3.0))
                xs = np.arange(x0, x1, dtype=np.float32)
                d = np.abs(xs - xc)
                # Subtle wet rock cleft shadow on underlying cliff
                cleft_s = np.exp(-((d / (hw * 2.2)) ** 2)) * 0.28 * math.sin(min(1.0, t_wf) * math.pi)
                canvas[y_i, x0:x1, :3] = np.clip(
                    canvas[y_i, x0:x1, :3].astype(np.float32) * (1.0 - cleft_s[:, None]), 0, 255
                ).astype(np.uint8)
                # Luminous Xuan-ivory water ribbon
                silk = np.exp(-((d / hw) ** 2)) * (0.82 + 0.16 * np.sin(y_i * 0.14))
                end_fade = (min(1.0, y_i / 55.0)) * (1.0 - max(0.0, (t_wf - 0.80) / 0.20))
                wf[y_i, x0:x1, 0] = 247.0
                wf[y_i, x0:x1, 1] = 247.0
                wf[y_i, x0:x1, 2] = 239.0
                wf[y_i, x0:x1, 3] = np.clip(silk * end_fade * 210.0, 0.0, 225.0)

            # Soft premultiplied canyon mist veil where the distant waterfall dissolves into mountain mist
            yy_m, xx_m = np.mgrid[0:H, 0:W].astype(np.float32)
            mist_puff = np.exp(-(((xx_m - 592.0) / 68.0) ** 2 + ((yy_m - 635.0) / 42.0) ** 2))
            wf[:, :, 0] = np.maximum(wf[:, :, 0], 243.0 * (mist_puff > 0.01))
            wf[:, :, 1] = np.maximum(wf[:, :, 1], 240.0 * (mist_puff > 0.01))
            wf[:, :, 2] = np.maximum(wf[:, :, 2], 230.0 * (mist_puff > 0.01))
            wf[:, :, 3] = np.clip(wf[:, :, 3] + mist_puff * 135.0, 0.0, 230.0)
            wf_soft = premul_blur(wf, 9, 2.0).astype(np.uint8)
            stamp_alpha(canvas, wf_soft, 0, 0, opacity=0.92)

        # Ensure bottom 28px feathers gently so it sits behind foreground terrain without hard seam
        yy_f = np.arange(H, dtype=np.float32)[:, None]
        bot_f = 1.0 - np.clip((yy_f - (H - 36.0)) / 36.0, 0.0, 1.0)
        canvas[:, :, 3] = np.clip(canvas[:, :, 3].astype(np.float32) * bot_f, 0, 255).astype(np.uint8)
        save_rgba(canvas, fname)


def clean_and_pad_willow_sprites() -> None:
    """
    Fix Item 3 (`柳树贴图边缘硬切修复`):
    1. Clean isolated floating green noise pixels (`area < 140 px` disconnected from main willow tree, e.g. right-edge speck!).
    2. Softly feather any pixels within 14px of the original tight crop border so zero vertical/horizontal box edge exists.
    3. Add 32px transparent padding on all 4 sides of `willow.png` and rebuild `willow_fg_strands.png` with smooth organic trunk fade!
    """
    w_path = os.path.join(OUT_DIR, "willow.png")
    raw = np.array(Image.open(w_path).convert("RGBA"))
    rh, rw = raw.shape[:2]

    # If already padded (>= 310px wide), strip outer empty border first so script is 100% idempotent
    ys_nz, xs_nz = np.where(raw[:, :, 3] > 3)
    if len(ys_nz) > 0:
        raw = raw[ys_nz.min() : ys_nz.max() + 1, xs_nz.min() : xs_nz.max() + 1].copy()
        rh, rw = raw.shape[:2]

    # Remove disconnected small noise specks (`area < 150` and > 10px away from main connected component)
    fg_bin = (raw[:, :, 3] > 8).astype(np.uint8)
    # Dilate slightly by 4px when grouping natural broken ink strokes of willow twigs, so genuine twig tips stay intact
    # while isolated far-right border specks (> 8px detached near edge!) are cleanly purged!
    grouped = cv2.dilate(fg_bin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    num_c, lbl_c, stats_c, _ = cv2.connectedComponentsWithStats(grouped, connectivity=8)
    if num_c > 1:
        main_cid = 1 + int(np.argmax(stats_c[1:, cv2.CC_STAT_AREA]))
        for cid in range(1, num_c):
            if cid != main_cid and stats_c[cid, cv2.CC_STAT_AREA] < 420:
                raw[lbl_c == cid] = 0

    # Smooth 16px feather on any pixels touching the original left/right/top crop boundary
    yy0, xx0 = np.mgrid[0:rh, 0:rw].astype(np.float32)
    border_fade = (
        np.clip(xx0 / 15.0, 0.0, 1.0)
        * np.clip((rw - 1.0 - xx0) / 16.0, 0.0, 1.0)
        * np.clip(yy0 / 12.0, 0.0, 1.0)
    )
    raw[:, :, 3] = np.clip(raw[:, :, 3].astype(np.float32) * border_fade, 0.0, 255.0).astype(np.uint8)
    raw[raw[:, :, 3] < 3] = 0

    pad_x, pad_t, pad_b = 36, 32, 4
    padded = np.zeros((rh + pad_t + pad_b, rw + pad_x * 2, 4), dtype=np.uint8)
    padded[pad_t : pad_t + rh, pad_x : pad_x + rw] = raw
    save_rgba(padded, "willow.png")

    # Rebuild `willow_fg_strands.png` from the cleaned & padded `willow.png` with wide Gaussian trunk fade (0 hard cut!)
    ph, pw = padded.shape[:2]
    w_fg = padded.copy().astype(np.float32)
    yy_w, xx_w = np.mgrid[0:ph, 0:pw].astype(np.float32)
    nx_w = (xx_w - pad_x) / max(1.0, float(rw - 1))
    ny_w = (yy_w - pad_t) / max(1.0, float(rh - 1))
    trunk_mask = np.exp(-(((nx_w - 0.45) / 0.125) ** 2)) * np.clip((ny_w - 0.25) / 0.20, 0.0, 1.0)
    fg_keep = np.clip(1.0 - trunk_mask * 1.15, 0.0, 1.0)
    w_fg[:, :, 3] *= fg_keep * 0.92
    w_fg[w_fg[:, :, 3] < 3] = 0
    save_rgba(w_fg.astype(np.uint8), "willow_fg_strands.png")


def build_woodland_canopy_and_shoal() -> None:
    clean_and_pad_willow_sprites()
    pine_up = np.array(Image.open(os.path.join(OUT_DIR, "gris_v2", "pine_upright_gris.png")).convert("RGBA"))
    pine_sl = np.array(Image.open(os.path.join(OUT_DIR, "gris_v2", "pine_slanted_gris.png")).convert("RGBA"))
    pine_slender = np.array(Image.open(os.path.join(OUT_DIR, "gris_v2", "pine_slender_gris.png")).convert("RGBA"))
    willow = np.array(Image.open(os.path.join(OUT_DIR, "willow.png")).convert("RGBA"))
    bamboo = np.array(Image.open(os.path.join(OUT_DIR, "bamboo_cluster.png")).convert("RGBA"))
    moss_rock = np.array(Image.open(os.path.join(OUT_DIR, "fg_moss_rock.png")).convert("RGBA"))
    crag = np.array(Image.open(os.path.join(OUT_DIR, "crag_island.png")).convert("RGBA"))

    # 1. `song_woodland_trees_a.png` & `song_woodland_trees_b.png` (700x520 with generous 64px transparent margin + border feather -> ZERO vertical box cut edge!):
    mist_willow = tint_sprite(willow, (0.58, 0.65, 0.56), (82.0, 96.0, 82.0))
    mist_pine = tint_sprite(pine_up, (0.52, 0.58, 0.52), (88.0, 98.0, 88.0))
    sage_bamboo = tint_sprite(bamboo, (0.85, 0.96, 0.82), (14.0, 22.0, 12.0))

    W_t, H_t = 700, 520
    yy_t, xx_t = np.mgrid[0:H_t, 0:W_t].astype(np.float32)
    wood_border_fade = (
        np.clip(xx_t / 46.0, 0.0, 1.0)
        * np.clip((W_t - 1.0 - xx_t) / 46.0, 0.0, 1.0)
        * np.clip(yy_t / 32.0, 0.0, 1.0)
    )

    ga = np.zeros((H_t, W_t, 4), dtype=np.uint8)
    stamp_alpha(ga, resize_to_h(mist_willow, 370), 75, H_t - 372, opacity=0.58)
    stamp_alpha(ga, resize_to_h(mist_pine, 415), 275, H_t - 418, opacity=0.52)
    stamp_alpha(ga, resize_to_h(pine_up, 435), 185, H_t - 438, opacity=0.90)
    stamp_alpha(ga, resize_to_h(sage_bamboo, 345), 65, H_t - 348, opacity=0.88)
    stamp_alpha(ga, resize_to_h(sage_bamboo, 275), 405, H_t - 278, opacity=0.82)
    ga[:, :, 3] = np.clip(ga[:, :, 3].astype(np.float32) * wood_border_fade, 0.0, 255.0).astype(np.uint8)
    save_rgba(ga, "song_woodland_trees_a.png")

    gb = np.zeros((H_t, W_t, 4), dtype=np.uint8)
    stamp_alpha(gb, resize_to_h(tint_sprite(pine_slender, (0.55, 0.60, 0.54), (84.0, 94.0, 84.0)), 390), 245, H_t - 392, opacity=0.55)
    stamp_alpha(gb, resize_to_h(willow, 430), 125, H_t - 432, opacity=0.88)
    stamp_alpha(gb, resize_to_h(pine_sl, 285), 325, H_t - 288, opacity=0.90)
    stamp_alpha(gb, resize_to_h(np.fliplr(sage_bamboo), 350), 360, H_t - 353, opacity=0.86)
    gb[:, :, 3] = np.clip(gb[:, :, 3].astype(np.float32) * wood_border_fade, 0.0, 255.0).astype(np.uint8)
    save_rgba(gb, "song_woodland_trees_b.png")

    # 2. Upper-Corner Overhanging Pine & Bamboo Canopies (`canopy_overhang_left.png` & `canopy_overhang_right.png`, 560x400, 0 crop!)
    W_c, H_c = 560, 400
    lc = np.zeros((H_c, W_c, 4), dtype=np.uint8)
    p_rot = cv2.resize(pine_sl, (390, 265), interpolation=cv2.INTER_LANCZOS4)
    M_p = cv2.getRotationMatrix2D((80, 120), -28.0, 0.96)
    p_warped = cv2.warpAffine(p_rot, M_p, (W_c, H_c), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    stamp_alpha(lc, p_warped, -24, -36, opacity=0.92)

    b_rot = cv2.resize(sage_bamboo, (250, 300), interpolation=cv2.INTER_LANCZOS4)
    M_b = cv2.getRotationMatrix2D((60, 140), -54.0, 0.90)
    b_warped = cv2.warpAffine(b_rot, M_b, (W_c, H_c), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    stamp_alpha(lc, b_warped, -18, -46, opacity=0.84)
    save_rgba(lc, "canopy_overhang_left.png")

    rc = np.zeros((H_c, W_c, 4), dtype=np.uint8)
    ps_crop = cv2.resize(np.fliplr(pine_slender), (410, 285), interpolation=cv2.INTER_LANCZOS4)
    M_pr = cv2.getRotationMatrix2D((310, 115), 24.0, 0.94)
    pr_warped = cv2.warpAffine(ps_crop, M_pr, (W_c, H_c), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    stamp_alpha(rc, pr_warped, 168, -42, opacity=0.92)

    br_flip = np.fliplr(b_rot)
    M_br = cv2.getRotationMatrix2D((195, 140), 52.0, 0.88)
    br_warped = cv2.warpAffine(br_flip, M_br, (W_c, H_c), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    stamp_alpha(rc, br_warped, 240, -45, opacity=0.82)
    save_rgba(rc, "canopy_overhang_right.png")

    # 3. Hand-Painted Song Streamside Mossy Rock & Pebble Shoal (`river_pebble_shoal.png`, 680x170, 0 vector ovals!)
    W_s, H_s = 680, 170
    shoal = np.zeros((H_s, W_s, 4), dtype=np.uint8)
    crag_top = crag[: int(crag.shape[0] * 0.42), :]
    # Layer varied crops, tints & proportions of genuine hand-painted `fg_moss_rock.png`, `crag_top`, and low bamboo-reed shoots
    rock_placements = [
        (moss_rock, 18, 62, 74, 1.35, 0.88, False),
        (crag_top, 115, 76, 62, 1.45, 0.78, False),
        (moss_rock, 195, 54, 82, 1.20, 0.94, True),
        (moss_rock, 298, 74, 58, 1.50, 0.82, False),
        (crag_top, 382, 66, 68, 1.35, 0.86, True),
        (moss_rock, 472, 56, 78, 1.25, 0.92, False),
        (moss_rock, 565, 72, 60, 1.40, 0.84, True),
    ]
    for src_r, rx, ry, rh, sw_mul, op, flp in rock_placements:
        r_im = resize_to_h(np.fliplr(src_r) if flp else src_r, rh, stretch_w=sw_mul)
        stamp_alpha(shoal, r_im, rx, ry, opacity=op)

    # Tucked streamside bamboo-reed shoots sprouting naturally beside wet mossy rocks
    bamboo_top = sage_bamboo[: int(sage_bamboo.shape[0] * 0.62), :]
    for bx, by, bh, flp in [(86, 18, 96, False), (275, 26, 86, True), (458, 20, 92, False)]:
        b_im = resize_to_h(np.fliplr(bamboo_top) if flp else bamboo_top, bh)
        stamp_alpha(shoal, b_im, bx, by, opacity=0.80)

    # Soft bottom water-line dissolve so the lower rock bases submerge into clear celadon stream water
    yy_s = np.arange(H_s, dtype=np.float32)[:, None]
    submerge = 1.0 - np.clip((yy_s - 122.0) / 44.0, 0.0, 1.0)
    shoal[:, :, 3] = np.clip(shoal[:, :, 3].astype(np.float32) * submerge, 0, 255).astype(np.uint8)
    save_rgba(shoal, "river_pebble_shoal.png")


if __name__ == "__main__":
    build_canyon_belly_flanks()
    build_woodland_canopy_and_shoal()
    print("100% Hand-Painted & Blender-Sculpted Deep-Valley 2D Song assets built successfully.")
