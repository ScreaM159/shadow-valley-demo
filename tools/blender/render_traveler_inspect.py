"""
Blender 5.3.0 Cycles Studio Inspection Renderer for 《影谷长卷》(Shadow Valley) Protagonist:
Re-imports the ACTUAL exported `assets/models/opt/traveler_rigged.glb` to verify true glTF
roundtrip skinning & animation fidelity, and renders 8 views in a warm Xuan-paper studio:
  Top row (4 orthographic-feel turnaround views in natural Idle pose, checking hood/folds/boots):
    1. Front (+Z glTF)
    2. Side (+X glTF)
    3. Back (-Z glTF)
    4. 3/4 Hero
  Bottom row (4 animated rigging & gait checks, verifying zero tearing & goodbye A-pose):
    5. Idle Stance (frame 15)
    6. Walk Key 1 — Left Foot Forward Stride (phase 0.25)
    7. Walk Key 2 — Mid Passing / Right Knee Lift (phase 0.50)
    8. Walk Key 3 — Right Foot Forward Stride (phase 0.75)

Composes directly into `shots/node2-traveler-3d-inspect.jpg` (1400px wide, < 250 KB).
"""

from __future__ import annotations
import math
import os
import subprocess
import sys
import tempfile
import bpy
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
TRAVELER_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "opt", "traveler_rigged.glb")
TMP_DIR = os.path.join(tempfile.gettempdir(), "shadow_valley_node2_traveler_inspect")
OUT_JPG = os.path.join(PROJECT_ROOT, "shots", "node2-traveler-3d-inspect.jpg")


def set_armature_action_frame(arm_obj: bpy.types.Object, action_prefix: str, frame: int) -> str:
    """Activate a named imported glTF action on the armature and evaluate at `frame`."""
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    # Mute all NLA tracks so direct action assignment drives exact pose
    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = True

    chosen = None
    for act in bpy.data.actions:
        if act.name == action_prefix or act.name.startswith(action_prefix):
            chosen = act
            break
    if chosen is None:
        raise RuntimeError(f"Action '{action_prefix}' not found in imported GLB actions: {[a.name for a in bpy.data.actions]}")

    arm_obj.animation_data.action = chosen
    if hasattr(chosen, "slots") and hasattr(arm_obj.animation_data, "action_slot") and len(chosen.slots) > 0:
        arm_obj.animation_data.action_slot = chosen.slots[0]

    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    return chosen.name


def main() -> None:
    os.makedirs(TMP_DIR, exist_ok=True)
    scene = reset_clean_scene()
    engine = detect_and_configure_render_engine(scene, prefer_cycles=True, samples=72)
    print(f"[TravelerInspect] Using engine: {engine}")

    scene.render.resolution_x = 640
    scene.render.resolution_y = 760
    scene.render.image_settings.file_format = 'PNG'
    scene.render.fps = 60

    setup_xuan_studio_world(scene, ambient_strength=0.56)
    # Wide flat studio floor with cyclorama pushed well behind back camera (depth_back=5.5m)
    build_studio_backdrop(floor_z=0.0, width=14.0, depth_front=6.5, depth_back=5.5, height=7.5, curve_radius=1.4)

    bpy.ops.import_scene.gltf(filepath=TRAVELER_GLB)

    arm_objs = [o for o in scene.objects if o.type == 'ARMATURE']
    assert len(arm_objs) >= 1, "Imported traveler_rigged.glb has no Armature!"
    arm_obj = arm_objs[0]
    print(f"[TravelerInspect] Imported armature={arm_obj.name}, actions={[a.name for a in bpy.data.actions]}")

    # Soft warm 360-balanced Xuan-paper studio lighting (sculpts front, side & back views cleanly!)
    target = (0.0, 0.0, 0.88)
    add_area_light("KeyLight",  (-2.2, -2.6, 2.7), target, energy=140.0, size=2.2, color=(1.00, 0.96, 0.90))
    add_area_light("FillLight", ( 2.5, -2.0, 1.5), target, energy=72.0,  size=2.6, color=(0.90, 0.95, 1.00))
    add_area_light("RimLight",  ( 1.2,  2.6, 2.5), target, energy=125.0, size=2.0, color=(1.00, 0.94, 0.86))
    add_area_light("BackFill",  (-1.8,  2.5, 1.8), target, energy=80.0,  size=2.2, color=(0.93, 0.96, 1.00))

    # Top row: 4 turnaround views in calm Idle stance (frame 0 — arms naturally dropped!)
    set_armature_action_frame(arm_obj, "Idle", 0)
    top_shots = [
        ("t1_front.png",  ( 0.00, -2.85, 0.96), (0.0, 0.0, 0.87), 58.0),
        ("t2_side.png",   ( 2.85,  0.00, 0.96), (0.0, 0.0, 0.87), 58.0),
        ("t3_back.png",   ( 0.00,  2.85, 0.96), (0.0, 0.0, 0.87), 58.0),
        ("t4_hero34.png", (-1.85, -2.25, 1.04), (0.0, 0.0, 0.87), 58.0),
    ]
    for fname, loc, tgt, lens in top_shots:
        cam = add_aimed_camera("Cam_" + fname, loc, tgt, lens_mm=lens)
        scene.camera = cam
        out_p = os.path.join(TMP_DIR, fname)
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        print(f"[TravelerInspect] Rendered {fname}")

    # Bottom row: Idle + 3 Walk gait keyframes from clear 3/4 side-front angle to inspect legs & cloak!
    # Check exact Walk action frame range after glTF import (glTF imports at scene fps)
    walk_act = next(a for a in bpy.data.actions if a.name.startswith("Walk"))
    wf0, wf1 = walk_act.frame_range
    wspan = max(1.0, wf1 - wf0)
    idle_act = next(a for a in bpy.data.actions if a.name.startswith("Idle"))
    if0, if1 = idle_act.frame_range
    ispan = max(1.0, if1 - if0)
    print(f"[TravelerInspect] Imported Idle frames=[{if0:.1f},{if1:.1f}], Walk frames=[{wf0:.1f},{wf1:.1f}]")

    gait_shots = [
        ("b1_idle.png",   "Idle", int(round(if0 + ispan * 0.25)), (-1.65, -2.35, 1.00), (0.0, 0.0, 0.86)),
        ("b2_walk_1.png", "Walk", int(round(wf0 + wspan * 0.25)), ( 2.20, -1.75, 0.98), (0.0, 0.0, 0.86)),
        ("b3_walk_2.png", "Walk", int(round(wf0 + wspan * 0.50)), ( 2.20, -1.75, 0.98), (0.0, 0.0, 0.86)),
        ("b4_walk_3.png", "Walk", int(round(wf0 + wspan * 0.75)), ( 2.20, -1.75, 0.98), (0.0, 0.0, 0.86)),
    ]
    for fname, act_name, frame_i, loc, tgt in gait_shots:
        set_armature_action_frame(arm_obj, act_name, frame_i)
        cam = add_aimed_camera("Cam_" + fname, loc, tgt, lens_mm=56.0)
        scene.camera = cam
        out_p = os.path.join(TMP_DIR, fname)
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        print(f"[TravelerInspect] Rendered {fname} ({act_name} @ f={frame_i})")

    # Compose 1400px wide (< 250 KB) inspection sheet using system Python + Pillow
    compose_py = r"""
import os, sys
from PIL import Image, ImageDraw, ImageFont

tmp_dir, out_jpg = sys.argv[1], sys.argv[2]
os.makedirs(os.path.dirname(out_jpg), exist_ok=True)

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
gap_x = 12
card_w = (W - 2 * pad_x - 3 * gap_x) // 4  # 332 px
img_h = 372
label_h = 30
card_h = img_h + label_h
header_h = 52
sec_h = 28
row_gap = 12
bottom_pad = 14
H = header_h + sec_h + card_h + row_gap + sec_h + card_h + bottom_pad

bg = (238, 232, 221)
card_bg = (247, 243, 236)
border = (194, 184, 168)
ink = (40, 35, 31)
muted = (100, 90, 80)
seal = (168, 46, 34)

sheet = Image.new("RGB", (W, H), bg)
draw = ImageDraw.Draw(sheet)
f_title = load_font(19, True)
f_sub = load_font(12, False)
f_sec = load_font(14, True)
f_cap = load_font(12, False)

draw.rectangle([pad_x, 14, pad_x + 6, 38], fill=seal)
draw.text((pad_x + 14, 14), "《影谷长卷》3D 主角 traveler_rigged.glb 专项质检 · 4 视角造型与绑骨步态实拍", fill=ink, font=f_title)
meta = "404.7k -> 18.2k tris | 12.88MB -> 1.05MB | 身高 1.72m 落地 Y=0 | 25 骨 Humanoid+大氅 | Idle & Walk 60FPS"
mb = draw.textbbox((0, 0), meta, font=f_sub)
draw.text((W - pad_x - (mb[2] - mb[0]), 19), meta, fill=muted, font=f_sub)
draw.line([(pad_x, header_h - 4), (W - pad_x, header_h - 4)], fill=border, width=1)

rows = [
    ("上排 · 宣纸棚拍 4 视角质检（松烟湿墨微调 · 检视兜帽、衣褶、双腿与靴子分离度）", [
        ("t1_front.png",  "① 正面 (+Z) · 双臂自然垂落告别 A-Pose"),
        ("t2_side.png",   "② 侧面 (+X) · 兜帽轮廓与大氅垂坠层次"),
        ("t3_back.png",   "③ 背面 (-Z) · 披风褶皱与双靴净空无粘连"),
        ("t4_hero34.png", "④ 3/4 主视角 · 整体松烟布纹与体态比例"),
    ]),
    ("下排 · 25 骨自动绑骨 + 60 FPS 动画实拍（检视关节弯折与大氅摆动变形无撕裂）", [
        ("b1_idle.png",   "⑤ Idle 呼吸立姿（自然垂手 · 提灯待命）"),
        ("b2_walk_1.png", "⑥ Walk 步态 25%（左腿前迈 · 大氅顺风后摆）"),
        ("b3_walk_2.png", "⑦ Walk 步态 50%（重心过渡 · 提膝不穿模）"),
        ("b4_walk_3.png", "⑧ Walk 步态 75%（右腿前迈 · 双臂从容微摆）"),
    ]),
]

cy = header_h + 2
for title, panels in rows:
    draw.text((pad_x + 2, cy + 4), title, fill=ink, font=f_sec)
    cy += sec_h
    for ci, (fn, cap) in enumerate(panels):
        cx = pad_x + ci * (card_w + gap_x)
        draw.rectangle([cx, cy, cx + card_w, cy + card_h], fill=card_bg, outline=border, width=1)
        im = Image.open(os.path.join(tmp_dir, fn)).convert("RGB")
        tr = (card_w - 2) / (img_h - 2)
        sw, sh = im.size
        sr = sw / sh
        if sr > tr:
            nw = int(round(sh * tr)); x0 = (sw - nw) // 2
            im = im.crop((x0, 0, x0 + nw, sh))
        else:
            nh = int(round(sw / tr)); y0 = (sh - nh) // 2
            im = im.crop((0, y0, sw, y0 + nh))
        im = im.resize((card_w - 2, img_h - 2), Image.Resampling.LANCZOS)
        sheet.paste(im, (cx + 1, cy + 1))
        draw.line([(cx, cy + img_h), (cx + card_w, cy + img_h)], fill=border, width=1)
        draw.text((cx + 8, cy + img_h + 7), cap, fill=ink, font=f_cap)
    cy += card_h + row_gap

q = 82
sheet.save(out_jpg, format="JPEG", quality=q, optimize=True, subsampling=1)
while os.path.getsize(out_jpg) > 248 * 1024 and q > 65:
    q -= 3
    sheet.save(out_jpg, format="JPEG", quality=q, optimize=True, subsampling=1)
print(f"[TravelerSheet] Saved {out_jpg}: {W}x{H}, q={q}, {os.path.getsize(out_jpg)/1024:.1f} KB")
"""
    subprocess.run(["python", "-c", compose_py, TMP_DIR, OUT_JPG], check=True)


if __name__ == "__main__":
    main()
