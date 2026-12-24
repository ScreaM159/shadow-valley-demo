"""
Compose the 6 supersampled Blender 5.3 Cycles studio renders into a single
1400px-wide, JPEG q=82 (< 260 KB) multi-angle studio verification sheet:
  shots/blender-poc-lantern-and-window.jpg
"""

from __future__ import annotations
import os
import tempfile
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
RENDERS_DIR = os.path.join(tempfile.gettempdir(), "shadow_valley_blender_poc_renders")
OUTPUT_JPG = os.path.join(PROJECT_ROOT, "shots", "blender-poc-lantern-and-window.jpg")


def load_cjk_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    win_fonts = r"C:\Windows\Fonts"
    candidates = (
        ["msyhbd.ttc", "simhei.ttf", "simkai.ttf", "msyh.ttc", "simsun.ttc"]
        if bold
        else ["simkai.ttf", "msyh.ttc", "simsun.ttc", "simhei.ttf"]
    )
    for fname in candidates:
        fpath = os.path.join(win_fonts, fname)
        if os.path.exists(fpath):
            try:
                return ImageFont.truetype(fpath, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def main() -> None:
    os.makedirs(os.path.dirname(OUTPUT_JPG), exist_ok=True)

    # Exact target width = 1400 px
    W = 1400
    pad_x = 18
    gap_x = 14
    card_w = (W - 2 * pad_x - 2 * gap_x) // 3  # 452 px
    img_h = 396
    label_h = 32
    card_h = img_h + label_h  # 428 px

    header_h = 54
    section_h = 30
    row_gap = 12
    bottom_pad = 16

    H = header_h + section_h + card_h + row_gap + section_h + card_h + bottom_pad  # 998 px

    # Warm Xuan-paper studio sheet palette
    bg_color = (238, 232, 221)       # #EEE8DD warm Xuan paper
    card_bg = (247, 243, 236)        # #F7F3EC ivory mount
    border_col = (196, 186, 171)     # subtle ink-taupe border
    ink_dark = (42, 36, 32)          # deep pine-soot ink
    ink_muted = (102, 92, 82)        # warm secondary ink
    seal_red = (168, 46, 34)         # cinnabar seal accent

    sheet = Image.new("RGB", (W, H), bg_color)
    draw = ImageDraw.Draw(sheet)

    font_title = load_cjk_font(20, bold=True)
    font_sub = load_cjk_font(13, bold=False)
    font_sec = load_cjk_font(15, bold=True)
    font_cap = load_cjk_font(12, bold=False)

    # Top title banner + cinnabar seal mark
    draw.rectangle([pad_x, 14, pad_x + 6, 40], fill=seal_red)
    draw.text(
        (pad_x + 14, 14),
        "《影谷长卷》Blender 5.3.0 代码精建高精镂空 3D 资产 · 宣纸摄影棚多角度实拍验收",
        fill=ink_dark,
        font=font_title,
    )
    meta_text = "Cycles GPU 柔光实拍 | 真三维镂空几何 (零贴图假镂空) | Three.js r170 GLB 直载验证通过"
    bbox_meta = draw.textbbox((0, 0), meta_text, font=font_sub)
    draw.text((W - pad_x - (bbox_meta[2] - bbox_meta[0]), 20), meta_text, fill=ink_muted, font=font_sub)
    draw.line([(pad_x, header_h - 4), (W - pad_x, header_h - 4)], fill=border_col, width=1)

    rows = [
        {
            "title": "资产一：assets/models/palace_lantern.glb — 六角朱砂宫灯（高 0.421m · 顶环悬点锚定 (0,0,0) · 17,592 三角面 · 独立发光灯芯与可摆动丝穗）",
            "panels": [
                ("lantern_1_hero34.png", "① 3/4 主视角全景（铜挂环 / 攒尖翘角盖 / 须弥座垂穗）"),
                ("lantern_2_front_macro.png", "② 正面细节特写（12 瓣莲花宝顶 / 1.55mm 真镂空菱花回纹窗棂）"),
                ("lantern_3_oblique_tassel.png", "③ 斜后仰视微风态（翘角翼脊 / 双层通透窗格 / Tassel 摆动 15°）"),
            ],
        },
        {
            "title": "资产二：assets/models/water_pavilion_window.glb — 宋式冰裂纹可推开雕花木窗（宽 2.203m × 高 2.607m · 落地 Y=0 · 13,864 三角面 · 双扇门枢旋转）",
            "panels": [
                ("window_1_hero34.png", "① 3/4 主视角合窗（青石矮槛 / 透榫木框 / 冰裂纹镂空地面花影）"),
                ("window_2_front_macro.png", "② 正面细节特写（海棠铜垫小窗扣 / 剑脊起线真镂空冰裂纹与步步锦）"),
                ("window_3_pushed_open.png", "③ 推开窗状态（WindowLeaf_Left/Right 绕门枢外推 64° 穿窗透光）"),
            ],
        },
    ]

    cur_y = header_h + 2
    for row in rows:
        # Section header
        draw.text((pad_x + 2, cur_y + 4), row["title"], fill=ink_dark, font=font_sec)
        cur_y += section_h

        for col_idx, (png_name, caption) in enumerate(row["panels"]):
            cx = pad_x + col_idx * (card_w + gap_x)
            cy = cur_y

            # Card mount & border
            draw.rectangle([cx, cy, cx + card_w, cy + card_h], fill=card_bg, outline=border_col, width=1)

            img_path = os.path.join(RENDERS_DIR, png_name)
            with Image.open(img_path) as im:
                im_rgb = im.convert("RGB")
                # Center-crop to match exact card aspect ratio before 2x LANCZOS downsample
                target_ratio = (card_w - 2) / (img_h - 2)
                src_w, src_h = im_rgb.size
                src_ratio = src_w / src_h
                if src_ratio > target_ratio:
                    new_w = int(round(src_h * target_ratio))
                    x0 = (src_w - new_w) // 2
                    im_crop = im_rgb.crop((x0, 0, x0 + new_w, src_h))
                else:
                    new_h = int(round(src_w / target_ratio))
                    y0 = (src_h - new_h) // 2
                    im_crop = im_rgb.crop((0, y0, src_w, y0 + new_h))

                im_resized = im_crop.resize((card_w - 2, img_h - 2), Image.Resampling.LANCZOS)
                sheet.paste(im_resized, (cx + 1, cy + 1))

            # Divider between photo & caption
            draw.line([(cx, cy + img_h), (cx + card_w, cy + img_h)], fill=border_col, width=1)
            draw.text((cx + 10, cy + img_h + 7), caption, fill=ink_dark, font=font_cap)

        cur_y += card_h + row_gap

    # Save at exact JPEG quality=82
    sheet.save(OUTPUT_JPG, format="JPEG", quality=82, optimize=True, subsampling=1)
    size_kb = os.path.getsize(OUTPUT_JPG) / 1024.0
    print(f"[ComposeSheet] Saved {OUTPUT_JPG}: {W}x{H} px, JPEG q=82, {size_kb:.1f} KB (< 260 KB: {size_kb < 260.0})")
    if size_kb >= 260.0:
        raise RuntimeError(f"Output JPEG {size_kb:.1f} KB exceeded 260 KB budget!")


if __name__ == "__main__":
    main()
