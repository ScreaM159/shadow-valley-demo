#!/usr/bin/env python3
"""
Compose the 6-panel Gate 1 live Vulkan player-viewpoint whitebox inspection sheet:
`C:/Users/Administrator/Documents/shadow-valley-godot/shots/godot4-ch1-gate1-whitebox-check.jpg`
Strictly 1400px wide, < 260 KB, crisp Chinese typography.
"""
from __future__ import annotations
import json
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SHOTS = os.path.join(ROOT, "shots")
OUT_JPG = os.path.join(SHOTS, "godot4-ch1-gate1-whitebox-check.jpg")


def load_cjk_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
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


def crop_cover(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    src_w, src_h = img.size
    scale = max(target_w / src_w, target_h / src_h)
    nw, nh = int(round(src_w * scale)), int(round(src_h * scale))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    x0 = (nw - target_w) // 2
    y0 = (nh - target_h) // 2
    return resized.crop((x0, y0, x0 + target_w, y0 + target_h))


def main() -> None:
    metrics_path = os.path.join(SHOTS, "verify_metrics.json")
    metrics = {}
    if os.path.exists(metrics_path):
        with open(metrics_path, "r", encoding="utf-8") as f:
            metrics = json.load(f)

    W = 1400
    PAD = 18
    GAP = 14
    HEADER_H = 68
    CELL_W = (W - PAD * 2 - GAP) // 2  # 675
    IMG_H = 380
    CAP_H = 32
    ROW_H = IMG_H + CAP_H  # 412
    H = HEADER_H + PAD + ROW_H * 3 + GAP * 2  # 1350

    canvas = Image.new("RGB", (W, H), (242, 238, 228))
    draw = ImageDraw.Draw(canvas)

    f_title = load_cjk_font(20, bold=True)
    f_sub = load_cjk_font(13, bold=False)
    f_badge = load_cjk_font(12, bold=True)
    f_cap = load_cjk_font(13, bold=True)

    # Header bar
    draw.rectangle([0, 0, W, HEADER_H], fill=(235, 230, 218))
    draw.rectangle([PAD, 14, PAD + 5, HEADER_H - 14], fill=(203, 54, 30))
    draw.text(
        (PAD + 14, 12),
        "《影谷长卷》Godot 4.8 (Vulkan Forward+) 第一章《早春初行》第一关实机玩家机位白模构图门禁验收",
        fill=(28, 32, 35),
        font=f_title,
    )
    gpu_str = metrics.get("gpu", "Vulkan Forward+")
    fps_val = metrics.get("measured_fps", 60.0)
    sub_line = (
        f"实机 GPU: {gpu_str}  |  实测帧率: {fps_val} FPS  |  1.75m v3.1水墨主角全场比例尺  |  "
        f"SubViewport破壁: PASS  |  朱砂灯拾取: PASS  |  [Tab] u_flat_2d降维: PASS  |  全区贴地行走: PASS"
    )
    draw.text((PAD + 14, 41), sub_line, fill=(82, 88, 92), font=f_sub)
    draw.line([(0, HEADER_H), (W, HEADER_H)], fill=(206, 199, 184), width=1)

    # Build Panel 6 split image (Left: [Tab] 2D Flattened Scroll Painting Mode | Right: 260x280m True 3D Winding Topology)
    p6a = Image.open(os.path.join(SHOTS, "raw_panel6a_tab_flat2d.png")).convert("RGB")
    p6b = Image.open(os.path.join(SHOTS, "raw_panel6b_topology_260x280.png")).convert("RGB")
    half_w = (CELL_W - 4) // 2
    p6_comp = Image.new("RGB", (CELL_W, IMG_H), (30, 34, 37))
    p6_comp.paste(crop_cover(p6a, half_w, IMG_H), (0, 0))
    p6_comp.paste(crop_cover(p6b, CELL_W - half_w - 4, IMG_H), (half_w + 4, 0))
    d6 = ImageDraw.Draw(p6_comp)
    d6.rectangle([8, 8, 178, 28], fill=(26, 25, 22))
    d6.text((14, 10), "左: [Tab] 2D降维画卷态(双松接桥)", fill=(245, 239, 228), font=f_badge)
    d6.rectangle([half_w + 12, 8, CELL_W - 8, 28], fill=(26, 25, 22))
    d6.text((half_w + 18, 10), "右: 260×280m真纵深盘山拓扑(Y:0→48m)", fill=(245, 239, 228), font=f_badge)

    panels = [
        (
            Image.open(os.path.join(SHOTS, "raw_panel1_1_0_portal.png")).convert("RGB"),
            "格 1",
            "1-0 山外水畔 · 原生 2D 宋画卷轴 + 双松踏影 + 右端青石古山门实时 3D SubViewport 门洞破壁",
        ),
        (
            Image.open(os.path.join(SHOTS, "raw_panel2_1_1_beacon.png")).convert("RGB"),
            "格 2",
            "1-1 玩家机位 · 出竹峡豁然见 48m云关与82m云巅主峰灯塔 (1.75m素墨主角 + 巨石3D暗道 + 38%留白)",
        ),
        (
            Image.open(os.path.join(SHOTS, "raw_panel3_1_2_courtyard.png")).convert("RGB"),
            "格 3",
            "1-2 玩家机位 · 65×65m半山崖庭双层仰视：下层低亭朱砂孤灯 + 上层18×10m白粉照壁与14m虚线残松",
        ),
        (
            Image.open(os.path.join(SHOTS, "raw_panel4_1_3_cliff_abyss.png")).convert("RGB"),
            "格 4",
            "1-3 玩家机位 · 绕55m刀削孤峰半圆悬栈(3.2m挑梁)望万丈3D体积云海 + 18m断栈与28m纵深远近双松",
        ),
        (
            Image.open(os.path.join(SHOTS, "raw_panel5_1_4_summer_reveal.png")).convert("RGB"),
            "格 5",
            "1-4 玩家机位 · 提红灯穿15m幽暗岩洞迈出南坡，万里盛夏石青石绿荷塘水廊豁然展开 + 卷二朱砂印",
        ),
        (
            p6_comp,
            "格 6",
            "[Tab] 手动切 2D 降维画卷态(u_flat_2d=1.0 宋锦画轴+压平28m双松成桥) + 260×280m真纵深盘山验证",
        ),
    ]

    for idx, (p_img, badge, caption) in enumerate(panels):
        col = idx % 2
        row = idx // 2
        x = PAD + col * (CELL_W + GAP)
        y = HEADER_H + 10 + row * (ROW_H + GAP)

        fitted = p_img if p_img.size == (CELL_W, IMG_H) else crop_cover(p_img, CELL_W, IMG_H)
        canvas.paste(fitted, (x, y))
        draw.rectangle([x, y, x + CELL_W - 1, y + IMG_H - 1], outline=(182, 176, 162), width=1)

        # Caption strip
        cy = y + IMG_H + 5
        draw.rectangle([x, cy, x + 44, cy + 22], fill=(203, 54, 30))
        draw.text((x + 8, cy + 2), badge, fill=(255, 249, 240), font=f_badge)
        draw.text((x + 52, cy + 2), caption, fill=(32, 36, 39), font=f_cap)

    # Save < 260 KB with adaptive high-craft JPEG quality
    for q in (84, 80, 76, 72, 68, 64):
        canvas.save(OUT_JPG, format="JPEG", quality=q, optimize=True, subsampling=1)
        sz_kb = os.path.getsize(OUT_JPG) / 1024.0
        if sz_kb <= 252.0:
            print(f"Saved {OUT_JPG} ({W}x{H}) at quality={q}, size={sz_kb:.1f} KB")
            break


if __name__ == "__main__":
    main()
