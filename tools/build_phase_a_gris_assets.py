#!/usr/bin/env python3
"""
Phase A GRIS x Northern Song Pale-Ink Receiving Mist Cliff Generator (`tools/build_phase_a_gris_assets.py`)
Generates ultra-light, asymmetric, soft-edged watercolor receiving mist cliffs (`mist_cliff_receiver*.png`)
with zero hard rectangular edges, zero dark mud, and delicate ~1.6px pale-ink mountain contour hairlines
that blend 100% seamlessly with `assets/ch1_2d/gris_v2/` hero assets and the raw Xuan-paper sky.
"""
from __future__ import annotations

import math
import os
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CH1_DIR = os.path.join(ROOT, "assets", "ch1_2d")
GRIS_V2_DIR = os.path.join(CH1_DIR, "gris_v2")


def fbm_1d(xs: np.ndarray, seed: float) -> np.ndarray:
    y = (
        0.50 * np.sin(xs * 2.1 + seed)
        + 0.27 * np.sin(xs * 4.7 - seed * 1.37 + 0.8)
        + 0.15 * np.cos(xs * 9.3 + seed * 2.11)
        + 0.08 * np.sin(xs * 17.5 - seed * 0.73)
    )
    return y


def fbm_2d(xx: np.ndarray, yy: np.ndarray, seed: float) -> np.ndarray:
    n = (
        0.48 * np.sin(xx * 3.2 + yy * 2.4 + seed)
        + 0.28 * np.cos(xx * 6.7 - yy * 5.1 + seed * 1.7)
        + 0.15 * np.sin(xx * 13.5 + yy * 11.2 - seed * 0.9)
        + 0.09 * np.cos(xx * 24.0 - yy * 19.0 + seed * 2.3)
    )
    return n


def build_mist_cliff_variant(w: int, h: int, seed: float, peak_bias: float) -> Image.Image:
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Asymmetric Northern Song misty mountain ridge profile (top contour in v=[0.07 .. 0.34])
    bell = np.exp(-((u - peak_bias) ** 2) / 0.145)
    ridge_v = 0.29 - 0.18 * bell + 0.048 * fbm_1d(u * math.pi, seed)
    ridge_v = np.clip(ridge_v, 0.06, 0.42)[None, :]

    # Secondary internal mist-ridge contour line for subtle GRIS x Song depth
    sub_ridge_v = ridge_v + 0.14 + 0.032 * fbm_1d(u * math.pi * 1.3 + 1.2, seed + 2.4)[None, :]

    # Signed vertical distance below ridge (in pixels)
    dy_px = (vv - ridge_v) * float(h)
    inside = 1.0 / (1.0 + np.exp(-dy_px / 1.35))
    inside = np.where(dy_px < -4.0, 0.0, inside)

    # Horizontal & bottom soft mist feathering (ZERO rectangular cutoff on left, right, or bottom!)
    left_fade = np.clip(uu / 0.19, 0.0, 1.0)
    left_fade = left_fade * left_fade * (3.0 - 2.0 * left_fade)
    right_fade = np.clip((1.0 - uu) / 0.19, 0.0, 1.0)
    right_fade = right_fade * right_fade * (3.0 - 2.0 * right_fade)
    flank_env = left_fade * right_fade

    bot_fade = np.clip((0.96 - vv) / 0.34, 0.0, 1.0)
    bot_fade = bot_fade * bot_fade * (3.0 - 2.0 * bot_fade)

    wash_noise = fbm_2d(uu * 3.1, vv * 2.6, seed)
    cun_tex = fbm_2d(uu * 9.5 + vv * 2.2, vv * 4.2, seed + 4.1)

    # Whisper-light pale celadon-slate watercolor wash (harmonized with Xuan sky #F3EFE6)
    depth_t = np.clip(dy_px / (float(h) * 0.55), 0.0, 1.0)
    r = 0.858 + 0.045 * depth_t + 0.016 * wash_noise
    g = 0.878 + 0.034 * depth_t + 0.015 * wash_noise
    b = 0.866 + 0.028 * depth_t + 0.012 * wash_noise

    # Faint vertical Song axe-cut / mist-wash veins
    vein = np.clip(cun_tex * 0.5 + 0.5, 0.0, 1.0) * (1.0 - depth_t * 0.65)
    r -= vein * 0.036
    g -= vein * 0.030
    b -= vein * 0.028

    # Delicate ~1.7px pale-ink ridge hairline + whisper secondary contour
    crest_line = np.exp(-((dy_px - 0.9) ** 2) / (1.55 ** 2)) * flank_env
    sub_dy_px = (vv - sub_ridge_v) * float(h)
    sub_line = np.exp(-(sub_dy_px ** 2) / (1.45 ** 2)) * flank_env * np.clip(0.5 + 0.5 * wash_noise, 0.0, 1.0) * 0.42

    line_mix = np.clip(crest_line * 0.58 + sub_line * 0.35, 0.0, 0.68)
    r = r * (1.0 - line_mix) + 0.44 * line_mix
    g = g * (1.0 - line_mix) + 0.49 * line_mix
    b = b * (1.0 - line_mix) + 0.49 * line_mix

    # Smooth translucent watercolor alpha (max ~0.64 at upper ridge, melting softly into Xuan mist!)
    body_alpha = inside * flank_env * bot_fade * (0.54 - 0.14 * depth_t + 0.06 * wash_noise)
    alpha = np.clip(body_alpha + crest_line * 0.24 * bot_fade, 0.0, 0.72)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(r * 255.0, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(g * 255.0, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(b * 255.0, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    img = Image.fromarray(rgba, mode="RGBA")
    return img.filter(ImageFilter.GaussianBlur(radius=0.45))


def main() -> None:
    os.makedirs(GRIS_V2_DIR, exist_ok=True)
    configs = [
        ("mist_cliff_receiver_a.png", 960, 640, 1.15, 0.42),
        ("mist_cliff_receiver_b.png", 960, 640, 2.85, 0.58),
        ("mist_cliff_receiver_c.png", 960, 640, 4.60, 0.49),
    ]
    for idx, (fname, w, h, seed, bias) in enumerate(configs):
        im = build_mist_cliff_variant(w, h, seed, bias)
        out_v2 = os.path.join(GRIS_V2_DIR, fname)
        im.save(out_v2, optimize=True)
        print(f"Generated {out_v2} ({w}x{h}, {os.path.getsize(out_v2)} bytes)")
        if idx == 0:
            out_main = os.path.join(CH1_DIR, "mist_cliff_receiver.png")
            im.save(out_main, optimize=True)
            print(f"Generated {out_main} ({w}x{h}, {os.path.getsize(out_main)} bytes)")


if __name__ == "__main__":
    main()
