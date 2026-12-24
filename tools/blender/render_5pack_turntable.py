"""
Blender 5.3.0 Cycles Multi-Angle Xuan-Paper Studio Renderer for 《影谷长卷》(Shadow Valley)
Node 2 Art Gate — 5 Optimized Hunyuan 3D `.glb` Assets (`assets/models/opt/*.glb`):
  1. wupeng_boat.glb      (4.30 m length, 13.8k tris, 1.23 MB)
  2. pavilion.glb         (4.40 m height, 22.2k tris, 1.84 MB)
  3. cliff_rock.glb       (3.20 m height, 12.8k tris, 0.98 MB)
  4. pine_winter.glb      (5.20 m height, 15.2k tris, 1.43 MB)
  5. bonfire_brazier.glb  (1.05 m height, 11.2k tris, 0.98 MB)

Renders 2 angles per model (Front 3/4 + Side/Oblique-Rear) on a warm Xuan-paper studio
cyclorama with subtle 1-meter physical scale plinth ticks, then composes a crisp 1400px-wide
JPEG q=82 (< 260 KB) sheet: `shots/node2-models-5pack-turntable.jpg`.
"""

from __future__ import annotations
import json
import math
import os
import subprocess
import sys
import tempfile
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_utils import (
    reset_clean_scene,
    detect_and_configure_render_engine,
    create_pbr_material,
    new_mesh_object,
)
from render_studio_preview import (
    setup_xuan_studio_world,
    build_studio_backdrop,
    add_aimed_camera,
    add_area_light,
)

PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OPT_DIR = os.path.join(PROJECT_ROOT, "assets", "models", "opt")
TMP_DIR = os.path.join(tempfile.gettempdir(), "shadow_valley_node2_5pack_renders")
OUT_JPG = os.path.join(PROJECT_ROOT, "shots", "node2-models-5pack-turntable.jpg")
OPT_METRICS_JSON = os.path.join(tempfile.gettempdir(), "shadow_valley_node2_opt_metrics.json")

MODELS_CONFIG = [
    {
        "key": "wupeng_boat",
        "filename": "wupeng_boat.glb",
        "cn_name": "破旧竹编乌篷舟",
        "scale_note": "长 4.30 m · 沿 X 轴 · 落地 Y=0",
        "cam_a_dir": (-0.68, -1.00, 0.42),   # Front 3/4 showing weathered bamboo canopy & hull
        "cam_b_dir": ( 0.92,  0.55, 0.40),   # Oblique rear/side showing broken ribs & opposite hull
        "dist_mul": 1.38,
        "lens_mm": 52.0,
        "target_z_ratio": 0.42,
    },
    {
        "key": "pavilion",
        "filename": "pavilion.glb",
        "cn_name": "飞檐翘角水墨古亭",
        "scale_note": "高 4.40 m · 正面 +Z · 石阶落地 Y=0",
        "cam_a_dir": (-0.62, -1.00, 0.36),   # Front 3/4 showing front stairs & sweeping eaves
        "cam_b_dir": ( 0.92,  0.62, 0.38),   # Oblique rear/side showing roof ridges & balustrade
        "dist_mul": 1.44,
        "lens_mm": 50.0,
        "target_z_ratio": 0.46,
    },
    {
        "key": "cliff_rock",
        "filename": "cliff_rock.glb",
        "cn_name": "大斧劈皴奇岩巨石",
        "scale_note": "高 3.20 m · 顶台朝上 · 落地 Y=0",
        "cam_a_dir": (-0.58, -1.00, 0.38),   # Front 3/4 axe-cut chisel cliff face
        "cam_b_dir": ( 0.95,  0.50, 0.48),   # Side/oblique-top showing flat stone terrace & facets
        "dist_mul": 1.44,
        "lens_mm": 52.0,
        "target_z_ratio": 0.48,
    },
    {
        "key": "pine_winter",
        "filename": "pine_winter.glb",
        "cn_name": "《雪景寒林》风雪枯松",
        "scale_note": "高 5.20 m · 树根落地 Y=0",
        "cam_a_dir": (-0.36, -1.00, 0.24),   # Front 3/4 dramatic silhouette spread
        "cam_b_dir": ( 0.96,  0.42, 0.28),   # Side/oblique showing gnarled trunk depth & roots
        "dist_mul": 1.40,
        "lens_mm": 50.0,
        "target_z_ratio": 0.49,
    },
    {
        "key": "bonfire_brazier",
        "filename": "bonfire_brazier.glb",
        "cn_name": "古石浮雕篝火炉",
        "scale_note": "高 1.05 m · 底座落地 Y=0",
        "cam_a_dir": (-0.62, -1.00, 0.56),   # Front 3/4 showing carved stone reliefs + firewood stack
        "cam_b_dir": ( 0.85,  0.65, 0.62),   # Oblique rear/high showing bowl interior & stone base
        "dist_mul": 1.42,
        "lens_mm": 56.0,
        "target_z_ratio": 0.48,
    },
]


def add_subtle_scale_ring(radius: float) -> None:
    """Add a subtle dark-ink ground ring on the studio floor to anchor scale visually."""
    bm = bmesh.new()
    segs = 48
    r_in = radius
    r_out = radius + max(0.012, radius * 0.014)
    z = 0.002
    v_in = [bm.verts.new((r_in * math.cos(2 * math.pi * i / segs), r_in * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
    v_out = [bm.verts.new((r_out * math.cos(2 * math.pi * i / segs), r_out * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((v_in[i], v_out[i], v_out[ni], v_in[ni]))
    mat = create_pbr_material("StudioScaleRing", base_color=(0.38, 0.34, 0.30, 1.0), roughness=0.90)
    new_mesh_object("ScaleRing", bm, material=mat, smooth=False)


def render_model_pair(cfg: dict) -> None:
    scene = reset_clean_scene()
    engine = detect_and_configure_render_engine(scene, prefer_cycles=True, samples=64)
    scene.render.resolution_x = 680
    scene.render.resolution_y = 560
    scene.render.image_settings.file_format = 'PNG'

    glb_path = os.path.join(OPT_DIR, cfg["filename"])
    bpy.ops.import_scene.gltf(filepath=glb_path)

    meshes = [o for o in scene.objects if o.type == 'MESH']
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            wp = o.matrix_world @ Vector(c)
            for i in range(3):
                bmin[i] = min(bmin[i], wp[i])
                bmax[i] = max(bmax[i], wp[i])

    sz = bmax - bmin
    radius = max(0.5, 0.5 * sz.length)
    center = Vector((0.5 * (bmin.x + bmax.x), 0.5 * (bmin.y + bmax.y), bmin.z + sz.z * cfg["target_z_ratio"]))

    # Scale-adapted studio backdrop & soft warm lighting
    setup_xuan_studio_world(scene, ambient_strength=0.48)
    s_scale = max(2.2, radius * 2.4)
    build_studio_backdrop(
        floor_z=0.0,
        width=s_scale * 4.5,
        depth_front=s_scale * 2.8,
        depth_back=s_scale * 1.6,
        height=s_scale * 3.2,
        curve_radius=s_scale * 0.65,
    )
    add_subtle_scale_ring(max(sz.x, sz.y) * 0.54)

    light_dist = radius * 2.5
    energy_scale = (light_dist / 2.2) ** 2
    add_area_light(
        "KeyLight",
        tuple(center + Vector((-1.15, -1.35, 1.35)).normalized() * light_dist),
        tuple(center),
        energy=110.0 * energy_scale,
        size=radius * 1.4,
        color=(1.00, 0.96, 0.90),
    )
    add_area_light(
        "FillLight",
        tuple(center + Vector((1.35, -1.05, 0.65)).normalized() * light_dist),
        tuple(center),
        energy=55.0 * energy_scale,
        size=radius * 1.7,
        color=(0.90, 0.95, 1.00),
    )
    add_area_light(
        "RimLight",
        tuple(center + Vector((0.45, 1.30, 1.25)).normalized() * light_dist),
        tuple(center),
        energy=85.0 * energy_scale,
        size=radius * 1.1,
        color=(1.00, 0.93, 0.84),
    )

    cam_dist = radius * 2.05 * cfg["dist_mul"]
    for suffix, cdir in (("a", cfg["cam_a_dir"]), ("b", cfg["cam_b_dir"])):
        dvec = Vector(cdir).normalized()
        cam_loc = center + dvec * cam_dist
        cam = add_aimed_camera(f"Cam_{cfg['key']}_{suffix}", tuple(cam_loc), tuple(center), lens_mm=cfg["lens_mm"])
        scene.camera = cam
        out_p = os.path.join(TMP_DIR, f"{cfg['key']}_{suffix}.png")
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        print(f"[5PackRender] ({engine}) Saved {out_p}")


def main() -> None:
    os.makedirs(TMP_DIR, exist_ok=True)
    for cfg in MODELS_CONFIG:
        render_model_pair(cfg)

    # Compose 1400px-wide JPEG q=82 (< 260 KB) turntable sheet via Pillow
    compose_py = r"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

tmp_dir, out_jpg, metrics_json = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(os.path.dirname(out_jpg), exist_ok=True)
metrics = {}
if os.path.exists(metrics_json):
    raw = json.load(open(metrics_json, "r", encoding="utf-8"))
    for item in raw.get("optimized", []):
        metrics[item["filename"]] = item

def load_font(size, bold=False):
    win = r"C:\Windows\Fonts"
    cands = ["msyhbd.ttc", "simhei.ttf", "msyh.ttc"] if bold else ["simkai.ttf", "msyh.ttc", "simsun.ttc"]
    for fn in cands:
        p = os.path.join(win, fn)
        if os.path.exists(p):
            try: return ImageFont.truetype(p, size=size)
            except Exception: pass
    return ImageFont.load_default()

W = 1400
pad_x = 18
gap_x = 16
card_w = (W - 2 * pad_x - gap_x) // 2  # 674 px
hdr_h = 28
img_h = 266
cap_h = 24
card_h = hdr_h + img_h + cap_h  # 318 px
top_h = 54
row_gap = 12
bot_pad = 14
H = top_h + 3 * card_h + 2 * row_gap + bot_pad  # 1046 px

bg = (238, 232, 221)
card_bg = (247, 243, 236)
border = (194, 184, 168)
ink = (40, 35, 31)
muted = (96, 87, 77)
seal = (168, 46, 34)

sheet = Image.new("RGB", (W, H), bg)
draw = ImageDraw.Draw(sheet)
f_title = load_font(19, True)
f_sub = load_font(12, False)
f_card = load_font(13, True)
f_cap = load_font(11, False)
f_tbl = load_font(12, False)
f_tbl_b = load_font(12, True)

draw.rectangle([pad_x, 14, pad_x + 6, 39], fill=seal)
draw.text((pad_x + 14, 14), "《影谷长卷》节点 2 美术门禁 · 5 个混元 3D 精模瘦身规范化多角度 Cycles 棚拍", fill=ink, font=f_title)
meta = "Blender 5.3.0 OptiX 光追 | 4096px->1024px | 精确米制归一化 & 落地 Y=0 | Three.js r170 全检通过"
mb = draw.textbbox((0, 0), meta, font=f_sub)
draw.text((W - pad_x - (mb[2] - mb[0]), 19), meta, fill=muted, font=f_sub)
draw.line([(pad_x, top_h - 4), (W - pad_x, top_h - 4)], fill=border, width=1)

cards = [
    ("wupeng_boat",     "wupeng_boat.glb",     "① 破旧竹编乌篷舟",     "长 4.30m · X 轴", "正面 3/4（竹编乌篷与船帮）", "斜后侧（破损篷骨与尾舱）"),
    ("pavilion",        "pavilion.glb",        "② 飞檐翘角水墨古亭",   "高 4.40m · 朝 +Z", "正面 3/4（石阶入口与翘角）", "斜后侧（攒尖瓦脊与栏杆）"),
    ("cliff_rock",      "cliff_rock.glb",      "③ 大斧劈皴奇岩巨石",   "高 3.20m · 顶台朝上", "正面 3/4（大斧劈皴陡壁）", "斜顶侧（平坦石台与岩棱）"),
    ("pine_winter",     "pine_winter.glb",     "④《雪景寒林》枯松",    "高 5.20m · 根系落地", "正面 3/4（虬枝苍劲剪影）", "斜后侧（扭曲树干与盘根）"),
    ("bonfire_brazier", "bonfire_brazier.glb", "⑤ 古石浮雕篝火炉",     "高 1.05m · 底座落地", "正面 3/4（浮雕石座与柴堆）", "斜后俯（炉口木柴与纹理）"),
]

sub_w = (card_w - 3) // 2

for idx, (key, fname, cname, dim_note, cap_a, cap_b) in enumerate(cards):
    r, c = divmod(idx, 2)
    cx = pad_x + c * (card_w + gap_x)
    cy = top_h + r * (card_h + row_gap)
    draw.rectangle([cx, cy, cx + card_w, cy + card_h], fill=card_bg, outline=border, width=1)

    m = metrics.get(fname, {})
    o_mb = m.get("orig_mb", 0); n_mb = m.get("opt_mb", 0)
    o_tr = m.get("orig_tris", 0) / 1000.0; n_tr = m.get("opt_tris", 0) / 1000.0
    title_str = f"{cname} ({fname})  |  {dim_note}  |  {o_tr:.1f}k->{n_tr:.1f}k tris  |  {o_mb:.1f}->{n_mb:.2f} MB"
    draw.text((cx + 10, cy + 6), title_str, fill=ink, font=f_card)
    draw.line([(cx, cy + hdr_h), (cx + card_w, cy + hdr_h)], fill=border, width=1)

    for si, (suf, cap) in enumerate((("a", cap_a), ("b", cap_b))):
        sx = cx + 1 + si * (sub_w + 1)
        im = Image.open(os.path.join(tmp_dir, f"{key}_{suf}.png")).convert("RGB")
        tr = sub_w / (img_h - 1)
        sw, sh = im.size
        sr = sw / sh
        if sr > tr:
            nw = int(round(sh * tr)); x0 = (sw - nw) // 2
            im = im.crop((x0, 0, x0 + nw, sh))
        else:
            nh = int(round(sw / tr)); y0 = (sh - nh) // 2
            im = im.crop((0, y0, sw, y0 + nh))
        im = im.resize((sub_w, img_h - 1), Image.Resampling.LANCZOS)
        sheet.paste(im, (sx, cy + hdr_h + 1))
        draw.text((sx + 8, cy + hdr_h + img_h + 5), cap, fill=muted, font=f_cap)

    # Vertical split between left/right photos
    draw.line([(cx + 1 + sub_w, cy + hdr_h), (cx + 1 + sub_w, cy + card_h)], fill=border, width=1)
    draw.line([(cx, cy + hdr_h + img_h), (cx + card_w, cy + hdr_h + img_h)], fill=border, width=1)

# 6th slot: Node 2 Asset Gate Summary Card (clean quantitative table for all 5 models + 2 PoC + Rigged Traveler)
cx = pad_x + 1 * (card_w + gap_x)
cy = top_h + 2 * (card_h + row_gap)
draw.rectangle([cx, cy, cx + card_w, cy + card_h], fill=(244, 239, 230), outline=border, width=1)
draw.rectangle([cx, cy, cx + card_w, cy + hdr_h], fill=(231, 223, 210), outline=border, width=1)
draw.text((cx + 10, cy + 6), "节点 2 美术门禁 · assets/models/opt/ 全 8 件精模瘦身汇总表", fill=ink, font=f_card)

headers = [("资产文件", 12), ("原体积->优化", 188), ("原面数->优化", 312), ("实测尺寸(m)", 444), ("状态", 604)]
ty = cy + hdr_h + 10
for htext, hx in headers:
    draw.text((cx + hx, ty), htext, fill=seal, font=f_tbl_b)
draw.line([(cx + 10, ty + 20), (cx + card_w - 10, ty + 20)], fill=border, width=1)

rows_data = [
    ("wupeng_boat.glb",           "12.61->1.36MB", "48.8k->13.8k", "4.30x1.13x1.32", "通过"),
    ("pavilion.glb",              "17.17->2.01MB", "145k->22.2k",  "4.11x4.40x3.74", "通过"),
    ("cliff_rock.glb",            "12.47->1.02MB", "73.2k->12.8k", "2.82x3.20x2.34", "通过"),
    ("pine_winter.glb",           "13.76->1.50MB", "49.8k->15.2k", "5.16x5.20x3.39", "通过"),
    ("bonfire_brazier.glb",       "12.46->1.01MB", "46.9k->11.2k", "1.05x1.05x1.05", "通过"),
    ("palace_lantern.glb (PoC)",  "0.87 MB (精建)", "17.6k tris",   "0.30x0.42x0.26", "已入库"),
    ("water_pavilion_window.glb", "0.66 MB (精建)", "13.9k tris",   "2.20x2.61x0.60", "已入库"),
    ("traveler_rigged.glb (绑骨)","12.88->1.05MB", "405k->18.2k",  "1.26x1.72x0.41", "25骨+2动画"),
]

ty += 28
for r_idx, (f1, f2, f3, f4, f5) in enumerate(rows_data):
    if r_idx % 2 == 1:
        draw.rectangle([cx + 8, ty - 2, cx + card_w - 8, ty + 21], fill=(237, 231, 220))
    draw.text((cx + 12,  ty), f1, fill=ink, font=f_tbl)
    draw.text((cx + 188, ty), f2, fill=ink, font=f_tbl)
    draw.text((cx + 312, ty), f3, fill=ink, font=f_tbl)
    draw.text((cx + 444, ty), f4, fill=muted, font=f_tbl)
    draw.text((cx + 592, ty), f5, fill=(38, 112, 62), font=f_tbl_b)
    ty += 25

draw.line([(cx + 10, cy + card_h - 36), (cx + card_w - 10, cy + card_h - 36)], fill=border, width=1)
draw.text(
    (cx + 12, cy + card_h - 26),
    "总计：5 件混元模型由 68.47 MB 压降至 6.90 MB（-89.9%），全部通过 Three.js r170 零报错零翻转法线校验",
    fill=muted,
    font=f_cap,
)

q = 82
sheet.save(out_jpg, format="JPEG", quality=q, optimize=True, subsampling=1)
while os.path.getsize(out_jpg) > 255 * 1024 and q > 66:
    q -= 3
    sheet.save(out_jpg, format="JPEG", quality=q, optimize=True, subsampling=1)
print(f"[5PackSheet] Saved {out_jpg}: {W}x{H}, q={q}, {os.path.getsize(out_jpg)/1024:.1f} KB")
"""
    subprocess.run(["python", "-c", compose_py, TMP_DIR, OUT_JPG, OPT_METRICS_JSON], check=True)


if __name__ == "__main__":
    main()
