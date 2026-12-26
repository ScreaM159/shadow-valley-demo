#!/usr/bin/env python3
"""
《GRIS × 北宋水彩》 Minimalist Translucent Watercolor Pine Asset Pipeline (`tools/build_gris_v2_pines.py`)

Renders at 2x supersampled resolution (2048x2048 float32 premultiplied RGBA) using:
  - Unified Smooth-Union (`smin`) Botanical Wood SDF for seamless trunk, root-flare, bough & twig forks
    (ZERO tube-joint caps, single delicate 1.3~1.7px `#536367` watercolor pencil outer contour!).
  - Unified Multi-Puff Wet-Watercolor Cloud Cluster Fields (ZERO concentric onion rings!) with genuine
    wet-on-wet shiqing/celadon pigment washes (`#84A3A2`, `#9EB9B6`, `#C5D6D2`, `alpha 0.50 ~ 0.83`),
    outer capillary backrun edges (`水痕微积色边`), cold-press Xuan paper fiber granulation, and soft
    nestled outer Song pine-needle fly-white brush fans (`#586A6E`, `alpha 0.32 ~ 0.48`).
  - Smooth bottom 15%~17% misty root feathering (`alpha -> 0.0`), zero white halo or dark cut edge.

Outputs 8 1024x1024 RGBA PNGs in `assets/ch1_2d/gris_v2/` + `shots/_diag_gris_v2_pines.jpg` (< 220 KB):
  1. `pine_upright_gris.png`
  2. `pine_slanted_gris.png`
  3. `pine_slender_gris.png` (exact 0/255 1:1 composite of trunk + branch)
  4. `pine_slender_trunk_gris.png`
  5. `pine_slender_branch_gris.png`
  6. `pine_cloud_gate_gris.png` (exact 0/255 1:1 composite of base + upper)
  7. `pine_cloud_gate_base_gris.png`
  8. `pine_cloud_gate_upper_gris.png`
"""
from __future__ import annotations

import math
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "gris_v2")
SHOTS_DIR = os.path.join(PROJECT_ROOT, "shots")
XUAN_TILE_PATH = os.path.join(PROJECT_ROOT, "assets", "ch1_2d", "xuan_paper_tile.png")
DIAG_PATH = os.path.join(SHOTS_DIR, "_diag_gris_v2_pines.jpg")

SS = 2
FINAL_SZ = 1024
HI_SZ = FINAL_SZ * SS  # 2048

# Exact 1024x1024 articulated coordinates for `_build_articulated_slender_pine` in `scripts/ch1_pure2d_main.gd`:
SLENDER_FOOT_X_1024 = 352.0
SLENDER_FORK_1024 = (368.0, 402.0)
SLENDER_PERCH_1024 = (922.0, 473.0)


def hex_rgb(h: str) -> np.ndarray:
    s = h.lstrip("#")
    return np.array([int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)], dtype=np.float32)


def quintic(t: np.ndarray | float) -> np.ndarray | float:
    c = np.clip(t, 0.0, 1.0)
    return c * c * c * (c * (c * 6.0 - 15.0) + 10.0)


def smin_poly(a: np.ndarray, b: np.ndarray, k: float) -> tuple[np.ndarray, np.ndarray]:
    """Polynomial smooth-min returning `(blended_dist, weight_of_b)`."""
    h = np.clip(0.5 + 0.5 * (a - b) / max(k, 1e-4), 0.0, 1.0)
    d = a * (1.0 - h) + b * h - k * h * (1.0 - h)
    return d, h


def fbm_2d(h: int, w: int, fy: int, fx: int, octaves: int = 4, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.56
    tot = 0.0
    for oc in range(octaves):
        gh = max(3, int(fy * (2 ** oc)))
        gw = max(3, int(fx * (2 ** oc)))
        grid = rng.uniform(0.0, 1.0, (gh, gw)).astype(np.float32)
        up = cv2.resize(grid, (w, h), interpolation=cv2.INTER_CUBIC)
        acc += up * amp
        tot += amp
        amp *= 0.50
    return np.clip(acc / max(tot, 1e-5), 0.0, 1.0)


def load_xuan_grain_hi(sz: int) -> np.ndarray:
    if os.path.exists(XUAN_TILE_PATH):
        tile = np.array(Image.open(XUAN_TILE_PATH).convert("L"), dtype=np.float32)
        th, tw = tile.shape
        tile_hi = cv2.resize(tile, (tw * 2, th * 2), interpolation=cv2.INTER_CUBIC)
        th2, tw2 = tile_hi.shape
        reps_y = (sz + th2 - 1) // th2
        reps_x = (sz + tw2 - 1) // tw2
        tiled = np.tile(tile_hi, (reps_y, reps_x))[:sz, :sz]
        centered = (tiled - float(np.mean(tiled))) / max(float(np.std(tiled)) * 3.2, 8.0)
        return np.clip(centered, -0.5, 0.5).astype(np.float32)
    return (fbm_2d(sz, sz, 48, 48, octaves=3, seed=777) - 0.5).astype(np.float32)


def catmull_rom_chain(ctrl_pts: list[tuple[float, float, float]], samples_per_seg: int = 20) -> np.ndarray:
    pts = [np.array(p, dtype=np.float32) * float(SS) for p in ctrl_pts]
    if len(pts) == 2:
        ts = np.linspace(0.0, 1.0, samples_per_seg, dtype=np.float32)[:, None]
        return pts[0][None, :] * (1.0 - ts) + pts[1][None, :] * ts
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        n_s = samples_per_seg if i < len(ext) - 3 else samples_per_seg + 1
        end_flag = (i == len(ext) - 3)
        ts = np.linspace(0.0, 1.0, n_s, endpoint=end_flag, dtype=np.float32)
        for t in ts:
            t2 = t * t
            t3 = t2 * t
            v = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(v)
    return np.array(out, dtype=np.float32)


def alpha_over_pm(dst_pm: np.ndarray, src_rgb: np.ndarray, src_a: np.ndarray, y0: int, y1: int, x0: int, x1: int) -> None:
    a = np.clip(src_a, 0.0, 1.0)[:, :, None]
    pm_rgb = src_rgb * a
    sub = dst_pm[y0:y1, x0:x1]
    inv_a = 1.0 - a
    sub[:, :, :3] = pm_rgb + sub[:, :, :3] * inv_a
    sub[:, :, 3:4] = a + sub[:, :, 3:4] * inv_a


def alpha_composite_u8(under_u8: np.ndarray, over_u8: np.ndarray) -> np.ndarray:
    """Exact PIL-compatible uint8 RGBA alpha-over composite (`0/255` drift)."""
    im = Image.fromarray(under_u8, mode="RGBA").copy()
    im.alpha_composite(Image.fromarray(over_u8, mode="RGBA"))
    out = np.array(im, dtype=np.uint8)
    out[out[:, :, 3] == 0, :3] = 0
    return out


def downsample_pm_to_u8(pm_hi: np.ndarray) -> np.ndarray:
    pm_lo = np.zeros((FINAL_SZ, FINAL_SZ, 4), dtype=np.float32)
    for c in range(4):
        ch_im = Image.fromarray(pm_hi[:, :, c], mode="F")
        pm_lo[:, :, c] = np.array(ch_im.resize((FINAL_SZ, FINAL_SZ), Image.Resampling.LANCZOS), dtype=np.float32)

    a_lo = np.clip(pm_lo[:, :, 3], 0.0, 1.0)
    a_lo = np.where(a_lo < (2.0 / 255.0), 0.0, a_lo)
    safe_a = np.maximum(a_lo[:, :, None], 1e-4)
    rgb_lo = np.clip(pm_lo[:, :, :3] / safe_a, 0.0, 255.0)

    active = a_lo > 0.0
    if np.any(active):
        lum = (0.299 * rgb_lo[:, :, 0] + 0.587 * rgb_lo[:, :, 1] + 0.114 * rgb_lo[:, :, 2]) / 255.0
        min_lum = 0.295
        need_lift = active & (lum < min_lum)
        if np.any(need_lift):
            gain = (min_lum / np.maximum(lum, 1e-4))[:, :, None]
            rgb_lo = np.where(need_lift[:, :, None], np.clip(rgb_lo * gain, 0.0, 255.0), rgb_lo)

    out = np.zeros((FINAL_SZ, FINAL_SZ, 4), dtype=np.uint8)
    out[:, :, :3] = np.where(active[:, :, None], np.clip(np.round(rgb_lo), 0, 255).astype(np.uint8), 0)
    out[:, :, 3] = np.clip(np.round(a_lo * 255.0), 0, 255).astype(np.uint8)
    out[out[:, :, 3] == 0, :3] = 0

    nz = out[:, :, 3] > 0
    if np.any(nz):
        q_lum = (0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]) / 255.0
        assert not np.any(nz & (q_lum < 0.25)), "FATAL: Dark pixel < 0.25 detected!"
    return out


class GrisWatercolorCanvas:
    """2048x2048 Supersampled GRIS x Northern Song Watercolor Botanical Painter."""

    def __init__(self, paper_grain: np.ndarray, seed: int = 101) -> None:
        self.paper = paper_grain
        self.n_macro = fbm_2d(HI_SZ, HI_SZ, 5, 5, octaves=4, seed=seed)
        self.n_med = fbm_2d(HI_SZ, HI_SZ, 14, 14, octaves=4, seed=seed + 17)
        self.n_fine = fbm_2d(HI_SZ, HI_SZ, 38, 38, octaves=3, seed=seed + 41)

        # Calibrated directly to `pagoda_white_tilted.png` & `pavilion_gris_pale.png`
        self.col_trunk_lit = hex_rgb("#C8CECB")      # Sunlit pale warm-stone wash
        self.col_trunk_mid = hex_rgb("#A3B1AF")      # Pale Song cyan-grey wash
        self.col_trunk_shd = hex_rgb("#748589")      # Shaded bark edge (>= #6E7E82)
        self.col_pencil_dk = hex_rgb("#536367")      # 1.4px soft pencil / pale-ink contour
        self.col_pencil_lt = hex_rgb("#627377")      # Airy sunlit pencil hairline

        self.col_cloud_sun = hex_rgb("#C8D7D3")      # Sunlit duck-egg celadon highlight
        self.col_cloud_mid = hex_rgb("#A7BFB9")      # Translucent GRIS celadon-jade body
        self.col_cloud_shd = hex_rgb("#88A7A6")      # Tranquil Song shiqing-celadon belly
        self.col_cloud_rim = hex_rgb("#779797")      # Capillary wet watercolor backrun rim
        self.col_needle_ink = hex_rgb("#586A6E")     # Sparse outer fly-white Song pine needle tint

    def draw_unified_wood_skeleton(
        self,
        pm: np.ndarray,
        splines_1024: list[list[tuple[float, float, float]]],
        fillet_k_1024: float = 7.5,
        suppress_start_outline_pts_1024: list[tuple[float, float, float]] | None = None,
        opacity: float = 0.94,
    ) -> None:
        """
        Render an entire tree's woody skeleton (trunk + root flares + boughs + Song deer-horn twigs)
        as ONE unified smooth-union (`smin`) pixel-distance field!
        - Branch forks and root flares merge with natural concave woody fillets (ZERO overlapping tube caps!).
        - Directional pale warm-grey/celadon watercolor wash derived from the true SDF gradient normal!
        - Single crisp 1.3~1.6px (`~2.8px` @ 2048) low-contrast `#536367` pencil contour tracing ONLY
          the unified outer silhouette!
        """
        chains = [catmull_rom_chain(sp, samples_per_seg=18) for sp in splines_1024 if len(sp) >= 2]
        if not chains:
            return

        all_pts = np.concatenate(chains, axis=0)
        max_r = float(np.max(all_pts[:, 2])) + 28.0
        x0 = max(0, int(math.floor(float(np.min(all_pts[:, 0])) - max_r)))
        x1 = min(HI_SZ, int(math.ceil(float(np.max(all_pts[:, 0])) + max_r)))
        y0 = max(0, int(math.floor(float(np.min(all_pts[:, 1])) - max_r)))
        y1 = min(HI_SZ, int(math.ceil(float(np.max(all_pts[:, 1])) + max_r)))
        if x1 <= x0 or y1 <= y0:
            return

        ph, pw = y1 - y0, x1 - x0
        sdf = np.full((ph, pw), 999.0, dtype=np.float32)
        local_rad = np.full((ph, pw), 8.0, dtype=np.float32)
        k_hi = fillet_k_1024 * SS

        for ch in chains:
            # Compute exact capsule chain SDF on local sub-bbox for speed
            c_rmax = float(np.max(ch[:, 2])) + k_hi + 24.0
            cx0 = max(x0, int(math.floor(float(np.min(ch[:, 0])) - c_rmax)))
            cx1 = min(x1, int(math.ceil(float(np.max(ch[:, 0])) + c_rmax)))
            cy0 = max(y0, int(math.floor(float(np.min(ch[:, 1])) - c_rmax)))
            cy1 = min(y1, int(math.ceil(float(np.max(ch[:, 1])) + c_rmax)))
            if cx1 <= cx0 or cy1 <= cy0:
                continue

            yy_c, xx_c = np.mgrid[cy0:cy1, cx0:cx1].astype(np.float32)
            ch_sdf = np.full((cy1 - cy0, cx1 - cx0), 999.0, dtype=np.float32)
            ch_rad = np.full((cy1 - cy0, cx1 - cx0), 4.0, dtype=np.float32)

            for i in range(len(ch) - 1):
                ax, ay, ar = ch[i]
                bx, by, br = ch[i + 1]
                vx, vy = bx - ax, by - ay
                L2 = vx * vx + vy * vy
                if L2 < 1e-4:
                    continue
                t = np.clip(((xx_c - ax) * vx + (yy_c - ay) * vy) / L2, 0.0, 1.0)
                px = ax + t * vx
                py = ay + t * vy
                rad = np.maximum(ar + t * (br - ar), 1.15)
                d = np.hypot(xx_c - px, yy_c - py) - rad
                better = d < ch_sdf
                if np.any(better):
                    ch_sdf = np.where(better, d, ch_sdf)
                    ch_rad = np.where(better, rad, ch_rad)

            sy0, sy1 = cy0 - y0, cy1 - y0
            sx0, sx1 = cx0 - x0, cx1 - x0
            cur_sub = sdf[sy0:sy1, sx0:sx1]
            rad_sub = local_rad[sy0:sy1, sx0:sx1]
            # Scale fillet radius gently by branch thickness so tiny twigs stay crisp while big forks fillet smoothly
            eff_k = np.minimum(k_hi, np.minimum(rad_sub, ch_rad) * 1.15)
            h = np.clip(0.5 + 0.5 * (cur_sub - ch_sdf) / np.maximum(eff_k, 1e-3), 0.0, 1.0)
            sdf[sy0:sy1, sx0:sx1] = cur_sub * (1.0 - h) + ch_sdf * h - eff_k * h * (1.0 - h)
            local_rad[sy0:sy1, sx0:sx1] = rad_sub * (1.0 - h) + ch_rad * h

        n_med_p = self.n_med[y0:y1, x0:x1]
        n_fine_p = self.n_fine[y0:y1, x0:x1]
        paper_p = self.paper[y0:y1, x0:x1]

        # Subtle hand-brushed bark contour perturbation in pixel units (scaled down on fine twigs)
        wobble_px = np.clip(local_rad * 0.11, 0.25, 2.4) * ((n_med_p - 0.5) * 1.5 + paper_p * 0.7)
        sdf_w = sdf + wobble_px

        # Compute true 2D SDF gradient normal `(gx, gy)` pointing outward from wood core!
        gy, gx = np.gradient(sdf_w)
        gnorm = np.maximum(np.hypot(gx, gy), 1e-4)
        nx, ny = gx / gnorm, gy / gnorm

        # Sunlight comes from upper-left `(-0.68, -0.73)` -> outward normal pointing bottom-right `(+0.68, +0.73)` is shaded!
        sun_dot = nx * 0.68 + ny * 0.73  # in [-1 (lit top-left), +1 (shaded bottom-right)]
        # Also blend depth inside trunk (`-sdf_w / local_rad`) so core has soft rounded watercolor volume
        depth_norm = np.clip(-sdf_w / np.maximum(local_rad, 1.5), 0.0, 1.0)

        # Antialiased watercolor wash fill (`sdf_w <= 0`)
        fill_a = quintic((1.55 - sdf_w) / 2.2)

        shade_t = np.clip(
            sun_dot * (0.42 + 0.18 * (1.0 - depth_norm))
            + 0.48
            + (n_med_p - 0.5) * 0.22
            + paper_p * 0.15,
            0.0,
            1.0,
        )
        col = np.where(
            shade_t[:, :, None] < 0.52,
            self.col_trunk_lit + (self.col_trunk_mid - self.col_trunk_lit) * (shade_t[:, :, None] / 0.52),
            self.col_trunk_mid + (self.col_trunk_shd - self.col_trunk_mid) * ((shade_t[:, :, None] - 0.52) / 0.48),
        )

        # Subtle wet-watercolor edge pigment pooling + restrained Song longitudinal brush-fiber flow (ZERO black dragon scales!)
        edge_pool = np.exp(-(((sdf_w + 2.2) / 2.6) ** 2)) * 0.18
        fiber_flow = np.exp(-(((np.sin(depth_norm * 7.0 + n_med_p * 4.2)) / 0.30) ** 2))
        fiber_flow *= np.clip((local_rad - 8.0) / 14.0, 0.0, 1.0) * fill_a * 0.13
        pool_w = np.clip(edge_pool + fiber_flow, 0.0, 0.28)[:, :, None]
        col = col * (1.0 - pool_w) + self.col_trunk_shd[None, None, :] * pool_w
        col = np.clip(col + paper_p[:, :, None] * 9.5, 110.0, 226.0)

        # Single unbroken 1.35~1.65px (`~2.8px` @ 2048) low-contrast pencil contour ONLY along unified outer boundary `sdf_w == 0`!
        pencil_band = np.exp(-(((sdf_w + 0.35) / 1.48) ** 2))
        is_shaded = quintic((sun_dot + 0.22) / 0.78)
        dry_mod = np.clip(0.44 + 0.54 * is_shaded + (n_fine_p - 0.45) * 0.38 + paper_p * 0.25, 0.18, 0.94)

        # Optional socket outline suppression (for articulated `pine_slender_branch_gris` at fork `(368, 402)` so zero seam ring appears!)
        if suppress_start_outline_pts_1024:
            yy_g, xx_g = np.mgrid[y0:y1, x0:x1].astype(np.float32)
            for sx_1024, sy_1024, sr_1024 in suppress_start_outline_pts_1024:
                d_sock = np.hypot(xx_g - sx_1024 * SS, yy_g - sy_1024 * SS)
                sock_gate = quintic((d_sock - sr_1024 * SS * 0.55) / (sr_1024 * SS * 0.85))
                dry_mod = dry_mod * sock_gate

        twig_core = np.clip((3.4 - local_rad) / 2.2, 0.0, 1.0) * fill_a * 0.52
        pencil_w = np.clip(pencil_band * dry_mod * 0.78 + twig_core, 0.0, 0.84)
        pencil_rgb = (
            self.col_pencil_lt[None, None, :] * (1.0 - is_shaded[:, :, None])
            + self.col_pencil_dk[None, None, :] * is_shaded[:, :, None]
        )
        col = col * (1.0 - pencil_w[:, :, None]) + pencil_rgb * pencil_w[:, :, None]

        total_a = np.clip(np.maximum(fill_a * opacity, pencil_band * dry_mod * 0.68), 0.0, 0.95)
        alpha_over_pm(pm, col, total_a, y0, y1, x0, x1)

    def paint_unified_cloud_shelf(
        self,
        pm: np.ndarray,
        cx_1024: float,
        cy_1024: float,
        w_1024: float,
        h_1024: float,
        tilt: float = 0.0,
        alpha_core: float = 0.66,
        seed: int = 10,
        needle_accents: tuple[str, ...] = ("left", "right", "top"),
    ) -> None:
        """
        Paint ONE cohesive, billowing GRIS x Northern Song horizontal watercolor cloud shelf (`层云松盖`)
        by smooth-uniting 7 asymmetric organic cloud puffs into a SINGLE wet watercolor wash field!
        - ZERO internal concentric onion rings!
        - ONE authentic outer capillary wet-watercolor backrun edge (`水痕微积色边`) around the whole cloud!
        - Rich translucent shiqing / celadon / sunlit duck-egg wet-into-wet internal blooming (`alpha 0.50 ~ 0.80`)!
        - Soft, gracefully curved Song `攒针` pine-needle brushwork nestled naturally along the outer cloud crests!
        """
        rng = np.random.default_rng(seed)
        cx, cy = cx_1024 * SS, cy_1024 * SS
        W_c, H_c = w_1024 * SS, h_1024 * SS

        pad_x = int(W_c * 0.78) + 28
        pad_y = int(H_c * 0.92) + 28
        x0, x1 = max(0, int(cx) - pad_x), min(HI_SZ, int(cx) + pad_x)
        y0, y1 = max(0, int(cy) - pad_y), min(HI_SZ, int(cy) + pad_y)
        if x1 <= x0 or y1 <= y0:
            return

        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        n1 = self.n_macro[y0:y1, x0:x1]
        n2 = self.n_med[y0:y1, x0:x1]
        nf = self.n_fine[y0:y1, x0:x1]
        paper_p = self.paper[y0:y1, x0:x1]

        ca, sa = math.cos(tilt), math.sin(tilt)
        dx0 = (xx - cx) * ca + (yy - cy) * sa
        dy0 = -(xx - cx) * sa + (yy - cy) * ca

        # Wet-watercolor domain warp so cloud edges breathe organically on cold-press Xuan paper
        wx = dx0 + (n1 - 0.5) * (W_c * 0.18) + (n2 - 0.5) * (W_c * 0.095)
        wy = dy0 + (n1 - 0.5) * (H_c * 0.24) + (n2 - 0.5) * (H_c * 0.125)

        # Asymmetric Song horizontal cloud-shelf puffs `(ox_norm, oy_norm, rx_norm, ry_up_norm, ry_dn_norm)`
        # Tighter smin (`0.11`) + varied heights/radii produces organic scalloped cloud-foliage lobes (ZERO mushroom domes!)
        asym = 1.0 if (seed % 2 == 0) else -1.0
        puffs = [
            (-0.37 + float(rng.uniform(-0.03, 0.02)), 0.11, 0.17, 0.25, 0.16),
            (-0.21 + float(rng.uniform(-0.03, 0.03)), -0.04 * asym, 0.21, 0.36, 0.20),
            (-0.04 * asym + float(rng.uniform(-0.03, 0.03)), -0.18, 0.22, 0.40, 0.23),
            (0.16 * asym + float(rng.uniform(-0.03, 0.03)), -0.07, 0.20, 0.34, 0.20),
            (0.24 + float(rng.uniform(-0.02, 0.03)), 0.03, 0.19, 0.30, 0.18),
            (0.39 + float(rng.uniform(-0.02, 0.03)), 0.12, 0.15, 0.22, 0.14),
            (-0.11 + float(rng.uniform(-0.03, 0.03)), 0.13, 0.24, 0.22, 0.17),
            (0.13 + float(rng.uniform(-0.03, 0.03)), 0.15, 0.22, 0.20, 0.15),
        ]

        # Smooth-union normalized field `f_cloud` (`< 0` inside cloud, `0` at wet rim, `> 0` outside)
        f_cloud = np.full_like(wx, 99.0)
        for ox_n, oy_n, rx_n, ryu_n, ryd_n in puffs:
            px = wx - ox_n * W_c
            py = wy - oy_n * H_c
            rx_p = max(rx_n * W_c, 8.0)
            ry_p = np.where(py < 0.0, max(ryu_n * H_c, 8.0), max(ryd_n * H_c, 8.0))
            ang_p = np.arctan2(py / ry_p, px / rx_p + 1e-5)
            lobe_mod = 0.075 * np.cos(ang_p * 3.0 + ox_n * 7.0) + 0.045 * np.sin(ang_p * 5.0 - oy_n * 9.0)
            d_p = np.sqrt((px / rx_p) ** 2 + (py / ry_p) ** 2) - 1.0 - lobe_mod
            f_cloud, _ = smin_poly(f_cloud, d_p, 0.115)

        f_cloud += paper_p * 0.045

        # Vary outer edge softness around cloud perimeter: crisp-soft capillary rim vs misty wet bleed
        ang_c = np.arctan2(dy0 / max(H_c, 1.0), dx0 / max(W_c, 1.0) + 1e-5)
        phase_r = float(rng.uniform(0.0, 6.28))
        bleed_w = 0.065 + 0.135 * quintic(0.5 + 0.5 * np.sin(ang_c * 2.0 + phase_r))
        cloud_mask = quintic((0.035 + bleed_w * 0.45 - f_cloud) / bleed_w)

        # Single authentic outer wet-watercolor capillary backrun rim (`水痕微积色边`) + internal wet-on-wet mottling
        backrun_outer = np.exp(-(((f_cloud + 0.045) / 0.055) ** 2)) * (0.48 + 0.52 * n2)
        # Soft secondary internal wet-into-wet watercolor bloom wave (organic, non-concentric!)
        inner_bloom = quintic((n1 * 0.65 + n2 * 0.35 - 0.34) / 0.42)
        depth_in = np.clip(-f_cloud / 0.55, 0.0, 1.0)

        wash_a = cloud_mask * (
            alpha_core * (0.68 + 0.24 * depth_in + 0.16 * inner_bloom + paper_p * 0.16)
            + backrun_outer * alpha_core * 0.30
        )
        wash_a = np.clip(wash_a, 0.0, 0.81)

        # Luminous GRIS x Song shiqing-celadon watercolor gradient (sunlit top-left `#C8D7D3` -> `#A7BFB9` -> `#88A7A6`)
        grad_t = np.clip(
            (dx0 / max(W_c * 0.5, 1.0)) * 0.16
            + (dy0 / max(H_c * 0.45, 1.0)) * 0.48
            + 0.48
            + (inner_bloom - 0.5) * 0.20
            + (n2 - 0.5) * 0.18,
            0.0,
            1.0,
        )
        col = np.where(
            grad_t[:, :, None] < 0.48,
            self.col_cloud_sun + (self.col_cloud_mid - self.col_cloud_sun) * (grad_t[:, :, None] / 0.48),
            self.col_cloud_mid + (self.col_cloud_shd - self.col_cloud_mid) * ((grad_t[:, :, None] - 0.48) / 0.52),
        )
        rim_w = np.clip(backrun_outer * 0.46, 0.0, 0.40)[:, :, None]
        col = col * (1.0 - rim_w) + self.col_cloud_rim[None, None, :] * rim_w
        col = np.clip(col + paper_p[:, :, None] * 10.5, 118.0, 232.0)

        # Whisper-thin broken GRIS watercolor pencil arc kissing 1~2 upper-sunlit cloud crests
        crest_gate = (
            quintic((-dy0 / max(H_c * 0.45, 1.0) - 0.12) / 0.45)
            * quintic((np.cos(ang_c * 2.0 - phase_r) - 0.32) / 0.48)
            * np.clip((nf - 0.34) / 0.44, 0.0, 1.0)
        )
        pencil_arc = np.exp(-(((f_cloud + 0.01) / 0.022) ** 2)) * crest_gate * 0.32
        col = col * (1.0 - pencil_arc[:, :, None]) + self.col_pencil_lt[None, None, :] * pencil_arc[:, :, None]
        wash_a = np.maximum(wash_a, pencil_arc * 0.80)

        alpha_over_pm(pm, col, wash_a, y0, y1, x0, x1)

        # Sparse outer perimeter Song `攒针` fly-white needle wisps kissing ONLY the outermost cloud tips
        s_base = seed * 37
        w_half = w_1024 * 0.46
        h_up = h_1024 * 0.42
        if "left" in needle_accents:
            self.draw_nestled_needle_fan(pm, cx_1024 - w_half * 0.96, cy_1024 + h_1024 * 0.10, -162.0, 62.0, 6, max(15.0, w_1024 * 0.064), 0.36, s_base + 1)
        if "right" in needle_accents:
            self.draw_nestled_needle_fan(pm, cx_1024 + w_half * 0.96, cy_1024 + h_1024 * 0.11, -18.0, 62.0, 6, max(15.0, w_1024 * 0.064), 0.36, s_base + 3)
        if "top" in needle_accents:
            self.draw_nestled_needle_fan(pm, cx_1024 - 0.04 * asym * w_1024, cy_1024 - h_up * 0.96, -88.0, 72.0, 6, max(13.5, w_1024 * 0.054), 0.32, s_base + 5)

    def draw_nestled_needle_fan(
        self,
        pm: np.ndarray,
        ox_1024: float,
        oy_1024: float,
        center_deg: float,
        spread_deg: float,
        n_needles: int,
        len_1024: float,
        alpha_max: float,
        seed: int,
    ) -> None:
        """
        Delicate Northern Song `攒针` crescent needle fan nestled inside the outer watercolor cloud rim:
        soft watercolor base cushion + slender curved fly-white brush tips (`#586A6E`, `alpha 0.30 ~ 0.44`).
        """
        rng = np.random.default_rng(seed)
        ox, oy = ox_1024 * SS, oy_1024 * SS
        base_len = len_1024 * SS

        pad = int(base_len * 1.4) + 12
        x0, x1 = max(0, int(ox) - pad), min(HI_SZ, int(ox) + pad)
        y0, y1 = max(0, int(oy) - pad), min(HI_SZ, int(oy) + pad)
        if x1 <= x0 or y1 <= y0:
            return

        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        nf = self.n_fine[y0:y1, x0:x1]
        paper_p = self.paper[y0:y1, x0:x1]

        acc_a = np.zeros_like(yy)
        angles = np.linspace(center_deg - spread_deg * 0.5, center_deg + spread_deg * 0.5, n_needles)
        for idx, deg in enumerate(angles):
            ang = math.radians(float(deg) + float(rng.uniform(-4.0, 4.0)))
            arch_env = 1.0 - 0.24 * (((idx - (n_needles - 1) * 0.5) / max(1.0, (n_needles - 1) * 0.5)) ** 2)
            L = base_len * arch_env * float(rng.uniform(0.84, 1.06))
            ux, uy = math.cos(ang), math.sin(ang)
            nx, ny = -uy, ux
            curve_bow = float(rng.uniform(1.4, 3.2)) * (1.0 if ux >= 0 else -1.0)

            dx = xx - ox
            dy = yy - oy
            t = (dx * ux + dy * uy) / max(L, 1.0)
            t_c = np.clip(t, 0.0, 1.0)
            perp = (dx * nx + dy * ny) - np.sin(t_c * math.pi) * curve_bow

            hw = 1.25 * (1.0 - 0.65 * t_c)
            in_span = quintic(t / 0.14) * quintic((1.03 - t) / 0.24)
            stroke = np.exp(-((perp / np.maximum(hw, 0.36)) ** 2)) * in_span
            feibai = np.clip(0.74 + 0.34 * (nf - 0.42) + paper_p * 0.34, 0.32, 1.0)
            acc_a = np.maximum(acc_a, stroke * feibai * alpha_max)

        col = np.broadcast_to(self.col_needle_ink[None, None, :], (y1 - y0, x1 - x0, 3)).copy()
        col = np.clip(col + paper_p[:, :, None] * 8.0, 82.0, 165.0)
        alpha_over_pm(pm, col, acc_a, y0, y1, x0, x1)

    def apply_root_mist_feather(self, pm: np.ndarray, y_tree_top_1024: float, y_root_end_1024: float) -> None:
        y_top = y_tree_top_1024 * SS
        y_end = y_root_end_1024 * SS
        tree_h = max(y_end - y_top, 200.0)
        fade_span = tree_h * 0.158  # 15.8% smooth bottom misty root feather!
        y_fade_start = y_end - fade_span

        y0 = max(0, int(y_fade_start - 44))
        yy = np.arange(y0, HI_SZ, dtype=np.float32)[:, None]
        n_mist = (self.n_macro[y0:HI_SZ, :] - 0.5) * (fade_span * 0.16) + (self.n_med[y0:HI_SZ, :] - 0.5) * (fade_span * 0.08)

        keep = quintic((y_end - (yy + n_mist)) / fade_span)
        hard_margin = quintic(((HI_SZ - 12.0) - yy) / 20.0)
        keep = keep * hard_margin

        sub = pm[y0:HI_SZ, :, :]
        a_cur = sub[:, :, 3:4]
        safe_a = np.maximum(a_cur, 1e-5)
        rgb_cur = sub[:, :, :3] / safe_a

        mist_rgb = hex_rgb("#B6C3C0")[None, None, :]
        mist_mix = (1.0 - keep[:, :, None]) * 0.36
        rgb_new = rgb_cur * (1.0 - mist_mix) + mist_rgb * mist_mix
        a_new = a_cur * keep[:, :, None]

        sub[:, :, :3] = rgb_new * a_new
        sub[:, :, 3:4] = a_new


# ==============================================================================
# 1. `pine_upright_gris.png` — 北宋清瘦乔松（直松）
# ==============================================================================
def build_pine_upright(paper: np.ndarray) -> np.ndarray:
    cv = GrisWatercolorCanvas(paper, seed=108)
    pm = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)

    # Rear misty foliage cushions (boughs sit naturally inside translucent clouds!)
    cv.paint_unified_cloud_shelf(pm, 486, 134, 415, 138, tilt=-0.03, alpha_core=0.34, seed=101, needle_accents=())
    cv.paint_unified_cloud_shelf(pm, 694, 286, 355, 118, tilt=-0.03, alpha_core=0.32, seed=102, needle_accents=())
    cv.paint_unified_cloud_shelf(pm, 284, 358, 325, 112, tilt=0.04, alpha_core=0.32, seed=103, needle_accents=())

    # Unified Smooth-Union Song Literati Pine Skeleton (ZERO tube-joint caps!)
    splines = [
        # Poised, slender Northern Song S-inflected main trunk (centered root at x ~ 496)
        [(498, 1004, 18.5), (486, 912, 14.2), (452, 792, 11.6), (438, 668, 9.8), (468, 536, 8.2), (498, 396, 6.4), (490, 252, 4.6), (474, 138, 2.5), (462, 92, 1.3)],
        # Smooth root flares melting into slope mist
        [(490, 916, 12.0), (460, 968, 6.8), (416, 1004, 2.4)],
        [(502, 922, 11.4), (534, 972, 6.4), (576, 1004, 2.3)],
        [(494, 944, 8.5), (492, 988, 4.5), (486, 1006, 2.0)],
        # Left counter-bough (`y ~ 546 -> 352`) + natural elbow sub-twigs
        [(462, 552, 6.6), (408, 496, 5.0), (354, 418, 3.6), (282, 368, 2.2), (212, 354, 1.2)],
        [(366, 434, 3.0), (322, 458, 1.8), (280, 450, 1.0)],
        [(312, 386, 2.2), (274, 344, 1.3)],
        # Poetic Song dry deer-horn twig (`鹿角寒枝`) on lower right trunk
        [(446, 636, 3.8), (502, 610, 2.3), (552, 622, 1.3), (582, 608, 0.85)],
        [(514, 614, 1.8), (538, 592, 0.95)],
        # Expressive mid-right reaching Song arm (`y ~ 468 -> 454`)
        [(480, 474, 6.4), (558, 444, 4.8), (646, 452, 3.4), (736, 464, 2.1), (812, 454, 1.2)],
        [(624, 449, 2.5), (674, 426, 1.4), (716, 428, 0.9)],
        # Upper-right major canopy bough (`y ~ 358 -> 282`)
        [(496, 362, 5.5), (568, 320, 4.1), (652, 294, 2.8), (742, 286, 1.7), (804, 278, 1.1)],
        [(634, 298, 2.2), (682, 318, 1.2)],
        # Upper-left crown arm & top crown fork
        [(491, 248, 4.2), (426, 206, 2.9), (358, 184, 1.9), (298, 178, 1.1)],
        [(482, 172, 3.1), (546, 140, 2.0), (608, 132, 1.1)],
    ]
    cv.draw_unified_wood_skeleton(pm, splines, fillet_k_1024=7.5)

    # Front translucent GRIS x Song shiqing-celadon watercolor cloud shelves + nestled needle fans
    cv.paint_unified_cloud_shelf(pm, 484, 126, 435, 146, tilt=-0.03, alpha_core=0.66, seed=11, needle_accents=("left", "right", "top"))
    cv.paint_unified_cloud_shelf(pm, 362, 202, 290, 102, tilt=0.04, alpha_core=0.60, seed=12, needle_accents=("left",))
    cv.paint_unified_cloud_shelf(pm, 698, 284, 370, 122, tilt=-0.03, alpha_core=0.65, seed=13, needle_accents=("right", "top"))
    cv.paint_unified_cloud_shelf(pm, 278, 356, 340, 114, tilt=0.04, alpha_core=0.64, seed=14, needle_accents=("left", "top"))
    cv.paint_unified_cloud_shelf(pm, 742, 456, 320, 104, tilt=0.05, alpha_core=0.62, seed=15, needle_accents=("right",))

    cv.apply_root_mist_feather(pm, y_tree_top_1024=36.0, y_root_end_1024=1008.0)
    return downsample_pm_to_u8(pm)


# ==============================================================================
# 2. `pine_slanted_gris.png` — 临水偃盖斜松（斜松）
# ==============================================================================
def build_pine_slanted(paper: np.ndarray) -> np.ndarray:
    cv = GrisWatercolorCanvas(paper, seed=216)
    pm = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)

    cv.paint_unified_cloud_shelf(pm, 504, 168, 430, 144, tilt=-0.04, alpha_core=0.33, seed=201, needle_accents=())
    cv.paint_unified_cloud_shelf(pm, 742, 328, 375, 122, tilt=0.03, alpha_core=0.32, seed=202, needle_accents=())
    cv.paint_unified_cloud_shelf(pm, 784, 514, 360, 114, tilt=0.05, alpha_core=0.30, seed=203, needle_accents=())

    # Root anchored at x ~ 338 (grounds cleanly on every creek bank & cliff brow!)
    splines = [
        [(338, 1004, 19.5), (330, 906, 14.8), (346, 786, 12.2), (396, 654, 10.2), (466, 524, 8.4), (526, 396, 6.5), (536, 274, 4.5), (514, 178, 2.6), (492, 122, 1.3)],
        [(330, 918, 11.8), (292, 972, 6.6), (246, 1004, 2.4)],
        [(344, 926, 11.0), (382, 976, 6.2), (426, 1004, 2.3)],
        # Left poetic counter-sprig (`x: 414 -> 174`)
        [(414, 608, 6.0), (354, 538, 4.4), (290, 456, 3.0), (224, 412, 1.8), (172, 402, 1.1)],
        [(312, 482, 2.4), (268, 498, 1.3)],
        # Sweeping lower-right overhanging creek bough (`x: 458 -> 892`)
        [(458, 538, 7.0), (562, 502, 5.2), (674, 508, 3.8), (784, 524, 2.4), (890, 516, 1.3)],
        [(626, 506, 3.0), (682, 548, 1.8), (734, 556, 1.0)],
        [(746, 518, 2.1), (802, 492, 1.2)],
        # Sweeping mid-upper rightward bough (`x: 520 -> 882`)
        [(520, 408, 5.8), (612, 360, 4.3), (710, 334, 3.0), (808, 328, 1.8), (880, 320, 1.1)],
        [(682, 340, 2.2), (736, 362, 1.2)],
        # Upper crown forks
        [(530, 266, 3.9), (452, 214, 2.7), (376, 190, 1.5)],
        [(526, 222, 3.4), (598, 184, 2.2), (662, 174, 1.2)],
    ]
    cv.draw_unified_wood_skeleton(pm, splines, fillet_k_1024=7.5)

    cv.paint_unified_cloud_shelf(pm, 504, 164, 445, 148, tilt=-0.04, alpha_core=0.66, seed=21, needle_accents=("left", "right", "top"))
    cv.paint_unified_cloud_shelf(pm, 240, 404, 290, 102, tilt=-0.05, alpha_core=0.62, seed=22, needle_accents=("left", "top"))
    cv.paint_unified_cloud_shelf(pm, 744, 326, 385, 126, tilt=0.03, alpha_core=0.65, seed=23, needle_accents=("right", "top"))
    cv.paint_unified_cloud_shelf(pm, 786, 514, 370, 118, tilt=0.05, alpha_core=0.64, seed=24, needle_accents=("right",))

    cv.apply_root_mist_feather(pm, y_tree_top_1024=66.0, y_root_end_1024=1008.0)
    return downsample_pm_to_u8(pm)


# ==============================================================================
# 3. `pine_slender_gris.png` + Exact 0/255 1:1 `trunk` & `branch` Parts
# ==============================================================================
def build_pine_slender_set(paper: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    cv = GrisWatercolorCanvas(paper, seed=324)
    pm_trunk = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)
    pm_branch = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)

    fx, fy = SLENDER_FORK_1024  # (368.0, 402.0)

    # --- A. TRUNK & UPPER/LEFT CROWN (`pm_trunk`) ---
    cv.paint_unified_cloud_shelf(pm_trunk, 362, 126, 400, 136, tilt=-0.03, alpha_core=0.33, seed=301, needle_accents=())
    cv.paint_unified_cloud_shelf(pm_trunk, 202, 298, 290, 102, tilt=-0.05, alpha_core=0.31, seed=302, needle_accents=())

    trunk_splines = [
        [(SLENDER_FOOT_X_1024, 1004, 18.2), (338, 902, 14.0), (322, 774, 11.4), (330, 636, 9.6), (352, 508, 8.0), (fx, fy, 6.7), (362, 294, 5.0), (348, 192, 3.2), (336, 110, 1.5)],
        [(344, 920, 11.2), (308, 974, 6.2), (266, 1004, 2.3)],
        [(358, 926, 10.6), (394, 976, 5.9), (434, 1004, 2.2)],
        # Left counter-bough
        [(346, 518, 5.8), (294, 446, 4.3), (236, 362, 2.9), (176, 314, 1.8), (124, 302, 1.1)],
        [(258, 392, 2.3), (214, 412, 1.3)],
        # Poetic small lower-left dry twig
        [(326, 676, 3.2), (282, 654, 1.9), (248, 662, 1.0)],
        # Upper-right crown bough (well above y=260 so +18 deg branch rotation has 100% clearance)
        [(363, 302, 4.7), (432, 256, 3.4), (508, 230, 2.3), (582, 222, 1.3)],
        # Top-left crown fork
        [(352, 212, 3.5), (290, 166, 2.3), (232, 150, 1.2)],
    ]
    cv.draw_unified_wood_skeleton(pm_trunk, trunk_splines, fillet_k_1024=7.2)

    cv.paint_unified_cloud_shelf(pm_trunk, 362, 124, 410, 140, tilt=-0.03, alpha_core=0.66, seed=31, needle_accents=("left", "right", "top"))
    cv.paint_unified_cloud_shelf(pm_trunk, 200, 298, 300, 106, tilt=-0.05, alpha_core=0.63, seed=32, needle_accents=("left", "top"))
    cv.paint_unified_cloud_shelf(pm_trunk, 526, 222, 305, 104, tilt=0.04, alpha_core=0.63, seed=33, needle_accents=("right", "top"))

    cv.apply_root_mist_feather(pm_trunk, y_tree_top_1024=36.0, y_root_end_1024=1008.0)

    # --- B. SUPPLE ARTICULATED OVERHANGING RIGHT BRANCH (`pm_branch`) ---
    # Notice `suppress_start_outline_pts_1024=[(fx, fy, 12.0)]` suppresses the closed socket cap inside
    # the trunk overlap so the fork joint looks 100% seamless both at 0 deg and when bent +18 deg!
    cv.paint_unified_cloud_shelf(pm_branch, 654, 424, 265, 88, tilt=0.07, alpha_core=0.30, seed=304, needle_accents=())
    cv.paint_unified_cloud_shelf(pm_branch, 858, 466, 280, 92, tilt=0.09, alpha_core=0.31, seed=305, needle_accents=())

    branch_splines = [
        [(fx - 2.0, fy + 1.0, 6.0), (fx + 54.0, fy - 10.0, 5.0), (518.0, 396.0, 4.2), (632.0, 418.0, 3.4), (752.0, 446.0, 2.6), (860.0, 466.0, 1.9), (SLENDER_PERCH_1024[0], SLENDER_PERCH_1024[1], 1.45), (972.0, 479.0, 0.95)],
        [(576.0, 408.0, 2.5), (636.0, 390.0, 1.6), (694.0, 396.0, 0.95)],
        [(730.0, 442.0, 2.2), (788.0, 476.0, 1.4), (838.0, 486.0, 0.9)],
    ]
    cv.draw_unified_wood_skeleton(
        pm_branch,
        branch_splines,
        fillet_k_1024=5.5,
        suppress_start_outline_pts_1024=[(fx, fy, 13.5)],
    )

    cv.paint_unified_cloud_shelf(pm_branch, 654, 424, 275, 92, tilt=0.07, alpha_core=0.62, seed=34, needle_accents=("top", "right"))
    cv.paint_unified_cloud_shelf(pm_branch, 858, 466, 290, 96, tilt=0.09, alpha_core=0.65, seed=35, needle_accents=("right", "top"))

    trunk_u8 = downsample_pm_to_u8(pm_trunk)
    branch_u8 = downsample_pm_to_u8(pm_branch)
    full_u8 = alpha_composite_u8(trunk_u8, branch_u8)
    return full_u8, trunk_u8, branch_u8


# ==============================================================================
# 4. `pine_cloud_gate_gris.png` + Exact 0/255 1:1 `base` & `upper` (`1-3b` 云门松)
# ==============================================================================
def build_pine_cloud_gate_set(paper: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    cv = GrisWatercolorCanvas(paper, seed=432)
    pm_base = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)
    pm_upper = np.zeros((HI_SZ, HI_SZ, 4), dtype=np.float32)

    # --- A. LOWER BASE (`pm_base`) ---
    cv.paint_unified_cloud_shelf(pm_base, 256, 472, 295, 100, tilt=-0.04, alpha_core=0.31, seed=401, needle_accents=())

    base_splines = [
        [(468, 1004, 19.2), (454, 906, 14.6), (416, 782, 11.8), (396, 652, 10.0), (418, 536, 8.4), (446, 444, 7.0)],
        [(458, 922, 11.4), (420, 974, 6.4), (376, 1004, 2.3)],
        [(474, 928, 10.8), (512, 978, 6.0), (554, 1004, 2.2)],
        [(406, 598, 6.0), (344, 540, 4.4), (278, 492, 3.0), (210, 474, 1.8), (162, 468, 1.1)],
        [(306, 512, 2.3), (262, 528, 1.2)],
    ]
    cv.draw_unified_wood_skeleton(
        pm_base,
        base_splines,
        fillet_k_1024=7.2,
        suppress_start_outline_pts_1024=[(446.0, 444.0, 11.0)],
    )
    cv.paint_unified_cloud_shelf(pm_base, 256, 472, 310, 106, tilt=-0.04, alpha_core=0.63, seed=41, needle_accents=("left", "top"))
    cv.apply_root_mist_feather(pm_base, y_tree_top_1024=38.0, y_root_end_1024=1008.0)

    # --- B. UPPER SOARING CROWN (`pm_upper`) ---
    cv.paint_unified_cloud_shelf(pm_upper, 494, 122, 415, 138, tilt=-0.03, alpha_core=0.33, seed=402, needle_accents=())
    cv.paint_unified_cloud_shelf(pm_upper, 740, 270, 370, 118, tilt=0.03, alpha_core=0.32, seed=403, needle_accents=())

    upper_splines = [
        [(444, 450, 7.0), (484, 356, 5.6), (504, 246, 4.2), (490, 150, 2.6), (474, 96, 1.3)],
        [(464, 412, 5.6), (564, 396, 4.2), (672, 408, 3.0), (776, 424, 1.8), (854, 418, 1.1)],
        [(638, 404, 2.2), (692, 384, 1.2)],
        [(496, 312, 5.0), (594, 280, 3.7), (700, 268, 2.5), (802, 270, 1.5), (870, 264, 1.0)],
        [(498, 220, 3.6), (422, 174, 2.4), (348, 156, 1.3)],
    ]
    cv.draw_unified_wood_skeleton(
        pm_upper,
        upper_splines,
        fillet_k_1024=7.0,
        suppress_start_outline_pts_1024=[(444.0, 450.0, 12.0)],
    )

    cv.paint_unified_cloud_shelf(pm_upper, 494, 120, 430, 144, tilt=-0.03, alpha_core=0.66, seed=42, needle_accents=("left", "right", "top"))
    cv.paint_unified_cloud_shelf(pm_upper, 742, 268, 385, 124, tilt=0.03, alpha_core=0.65, seed=43, needle_accents=("right", "top"))
    cv.paint_unified_cloud_shelf(pm_upper, 766, 418, 335, 108, tilt=0.05, alpha_core=0.63, seed=44, needle_accents=("right",))

    base_u8 = downsample_pm_to_u8(pm_base)
    upper_u8 = downsample_pm_to_u8(pm_upper)
    full_u8 = alpha_composite_u8(base_u8, upper_u8)
    return full_u8, base_u8, upper_u8


# ==============================================================================
# 5. Pixel Audit & Dual-Background Diagnostic Sheet (`shots/_diag_gris_v2_pines.jpg`)
# ==============================================================================
def audit_pine_rgba(name: str, rgba: np.ndarray) -> dict[str, float]:
    assert rgba.shape == (FINAL_SZ, FINAL_SZ, 4), f"{name}: bad shape {rgba.shape}"
    a = rgba[:, :, 3].astype(np.float32) / 255.0
    nz = rgba[:, :, 3] > 0
    assert np.any(nz), f"{name}: empty image!"
    rgb_nz = rgba[nz][:, :3].astype(np.float32)
    lum_nz = (0.299 * rgb_nz[:, 0] + 0.587 * rgb_nz[:, 1] + 0.114 * rgb_nz[:, 2]) / 255.0

    dark_lt_025_pct = float(np.mean(lum_nz < 0.25) * 100.0)
    assert dark_lt_025_pct == 0.0, f"{name}: dark_lt_025_pct={dark_lt_025_pct}% (MUST BE 0.0%!)"
    assert int(rgba[-1, :, 3].max()) == 0, f"{name}: bottom row alpha not zero!"

    upper_a = a[: int(FINAL_SZ * 0.55), :]
    canopy_px = upper_a[upper_a > 0.22]
    p50_a = float(np.percentile(canopy_px, 50)) if len(canopy_px) else 0.0
    p85_a = float(np.percentile(canopy_px, 85)) if len(canopy_px) else 0.0

    info = {
        "dark_lt_025_pct": dark_lt_025_pct,
        "min_lum": round(float(lum_nz.min()), 3),
        "median_lum": round(float(np.median(lum_nz)), 3),
        "canopy_a_p50": round(p50_a, 2),
        "canopy_a_p85": round(p85_a, 2),
    }
    print(f"  [AUDIT PASS] {name:32s} -> lum<0.25: {dark_lt_025_pct:.4f}% | min_lum={info['min_lum']:.3f} | med_lum={info['median_lum']:.3f} | canopy_a={p50_a:.2f}..{p85_a:.2f}")
    return info


def load_cjk_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simkai.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def build_bent_slender_preview(trunk_u8: np.ndarray, branch_u8: np.ndarray, angle_deg: float = 18.0) -> Image.Image:
    base_im = Image.fromarray(trunk_u8, mode="RGBA")
    br_im = Image.fromarray(branch_u8, mode="RGBA")
    br_rot = br_im.rotate(-angle_deg, resample=Image.Resampling.BICUBIC, center=SLENDER_FORK_1024)
    out = base_im.copy()
    out.alpha_composite(br_rot)
    return out


def export_diagnostic_sheet(assets: dict[str, np.ndarray], stats: dict[str, dict[str, float]]) -> None:
    os.makedirs(SHOTS_DIR, exist_ok=True)
    W, H = 1440, 880
    bg_xuan = (243, 239, 230)   # #F3EFE6 Warm Xuan paper
    bg_dark = (30, 37, 40)      # #1E2528 Deep slate-charcoal

    sheet = Image.new("RGBA", (W, H), (*bg_xuan, 255))
    draw = ImageDraw.Draw(sheet)

    f_title = load_cjk_font(19, bold=True)
    f_sub = load_cjk_font(13, bold=False)
    f_cell = load_cjk_font(13, bold=True)
    f_meta = load_cjk_font(11, bold=False)

    draw.rectangle([0, 0, W, 62], fill=(235, 230, 219, 255))
    draw.rectangle([16, 12, 21, 50], fill=(122, 152, 150, 255))
    draw.text(
        (30, 10),
        "《影谷长卷》GRIS × 北宋水彩全新 `gris_v2` 松树资产双底色诊断拼图 (2048→1024 2×超采样 · 0.0% 暗黑像素)",
        fill=(44, 54, 58, 255),
        font=f_title,
    )
    draw.text(
        (30, 36),
        "双底色零毛刺/零白边检视：上半行 = 米白宣纸底 #F3EFE6 | 下半行 = 深青灰底 #1E2528 | 全套 8 张 RGBA 亮度 <0.25 占比严格 = 0.0000%",
        fill=(84, 96, 100, 255),
        font=f_sub,
    )
    draw.line([(0, 62), (W, 62)], fill=(205, 198, 185, 255), width=1)

    bent_preview = np.array(build_bent_slender_preview(assets["pine_slender_trunk_gris.png"], assets["pine_slender_branch_gris.png"], 18.0))

    columns = [
        ("1. 直松 pine_upright_gris", assets["pine_upright_gris.png"], stats["pine_upright_gris.png"]),
        ("2. 斜松 pine_slanted_gris", assets["pine_slanted_gris.png"], stats["pine_slanted_gris.png"]),
        ("3. 柔枝松 pine_slender_gris", assets["pine_slender_gris.png"], stats["pine_slender_gris.png"]),
        ("4. 树干分件 slender_trunk", assets["pine_slender_trunk_gris.png"], stats["pine_slender_trunk_gris.png"]),
        ("5. 柔枝+18°压弯无缝联检", bent_preview, stats["pine_slender_branch_gris.png"]),
        ("6. 云门松 pine_cloud_gate", assets["pine_cloud_gate_gris.png"], stats["pine_cloud_gate_gris.png"]),
    ]

    pad_x = 16
    gap_x = 12
    cols = len(columns)
    cell_w = (W - pad_x * 2 - gap_x * (cols - 1)) // cols
    row_h = 386
    top_y0 = 76
    bot_y0 = top_y0 + row_h + 14

    for c_idx, (label, arr_u8, st) in enumerate(columns):
        cx0 = pad_x + c_idx * (cell_w + gap_x)
        sp_im = Image.fromarray(arr_u8, mode="RGBA")
        thumb_sz = min(cell_w - 12, row_h - 54)
        sp_res = sp_im.resize((thumb_sz, thumb_sz), Image.Resampling.LANCZOS)

        # Row 1: Warm Xuan #F3EFE6
        draw.rectangle([cx0, top_y0, cx0 + cell_w - 1, top_y0 + row_h - 1], fill=(*bg_xuan, 255), outline=(202, 196, 184, 255), width=1)
        sheet.alpha_composite(sp_res, (cx0 + (cell_w - thumb_sz) // 2, top_y0 + 30))
        draw.text((cx0 + 8, top_y0 + 7), label, fill=(58, 70, 74, 255), font=f_cell)
        meta_txt = f"1024² | lum≥{st['min_lum']:.2f} | dark=0.0%"
        draw.text((cx0 + 8, top_y0 + row_h - 20), meta_txt, fill=(96, 110, 113, 255), font=f_meta)

        # Row 2: Deep Slate #1E2528
        draw.rectangle([cx0, bot_y0, cx0 + cell_w - 1, bot_y0 + row_h - 1], fill=(*bg_dark, 255), outline=(64, 76, 80, 255), width=1)
        sheet.alpha_composite(sp_res, (cx0 + (cell_w - thumb_sz) // 2, bot_y0 + 30))
        short_lbl = label.split(" ")[0] + " " + label.split(" ")[1][:14] + " · #1E2528"
        draw.text((cx0 + 8, bot_y0 + 7), short_lbl, fill=(214, 224, 222, 255), font=f_cell)
        meta_txt2 = f"冠α≈{st['canopy_a_p50']:.2f}~{st['canopy_a_p85']:.2f} | 根雾化0白边"
        draw.text((cx0 + 8, bot_y0 + row_h - 20), meta_txt2, fill=(162, 182, 180, 255), font=f_meta)

    rgb_sheet = sheet.convert("RGB")
    for q in (88, 84, 80, 76, 72, 68):
        rgb_sheet.save(DIAG_PATH, format="JPEG", quality=q, optimize=True, subsampling=1)
        sz_kb = os.path.getsize(DIAG_PATH) / 1024.0
        if sz_kb < 215.0:
            print(f"  [DIAG SAVED] {DIAG_PATH} ({W}x{H}) at quality={q}, size={sz_kb:.1f} KB (< 220 KB PASS!)")
            break


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Building 2x-supersampled (2048->1024) GRIS x Northern Song `gris_v2` watercolor pines (Unified smin SDF)...")
    paper = load_xuan_grain_hi(HI_SZ)

    upright = build_pine_upright(paper)
    slanted = build_pine_slanted(paper)
    slender_full, slender_trunk, slender_branch = build_pine_slender_set(paper)
    cg_full, cg_base, cg_upper = build_pine_cloud_gate_set(paper)

    outputs = {
        "pine_upright_gris.png": upright,
        "pine_slanted_gris.png": slanted,
        "pine_slender_gris.png": slender_full,
        "pine_slender_trunk_gris.png": slender_trunk,
        "pine_slender_branch_gris.png": slender_branch,
        "pine_cloud_gate_gris.png": cg_full,
        "pine_cloud_gate_base_gris.png": cg_base,
        "pine_cloud_gate_upper_gris.png": cg_upper,
    }

    stats: dict[str, dict[str, float]] = {}
    for fn, arr in outputs.items():
        out_p = os.path.join(OUT_DIR, fn)
        Image.fromarray(arr, mode="RGBA").save(out_p, optimize=True)
        stats[fn] = audit_pine_rgba(fn, arr)

    for full_fn, part_a_fn, part_b_fn in [
        ("pine_slender_gris.png", "pine_slender_trunk_gris.png", "pine_slender_branch_gris.png"),
        ("pine_cloud_gate_gris.png", "pine_cloud_gate_base_gris.png", "pine_cloud_gate_upper_gris.png"),
    ]:
        comp_u8 = alpha_composite_u8(outputs[part_a_fn], outputs[part_b_fn])
        max_diff = int(np.max(np.abs(comp_u8.astype(np.int16) - outputs[full_fn].astype(np.int16))))
        print(f"  [1:1 ALIGNMENT] {part_a_fn} + {part_b_fn} vs {full_fn}: max_rgba_diff = {max_diff}/255")
        assert max_diff == 0, f"1:1 alignment drift: {max_diff}"

    export_diagnostic_sheet(outputs, stats)
    print("All 8 `gris_v2` watercolor pine assets generated & verified with 0.0000% dark pixels!")


if __name__ == "__main__":
    main()
