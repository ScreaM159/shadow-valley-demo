"""
Blender 5.3.0 Multi-Angle Warm Xuan-Paper Studio Renderer for 《影谷长卷》(Shadow Valley).

Imports the actual exported `.glb` assets (`assets/models/palace_lantern.glb` and
`assets/models/water_pavilion_window.glb`) via `bpy.ops.import_scene.gltf` to verify
end-to-end glTF roundtrip fidelity, sets up a soft warm Xuan-paper gray photography studio
(柔和淡宣纸暖灰摄影棚: three-point soft lighting + warm lantern wick light / through-lattice sun),
and renders 6 supersampled angles (3 for palace lantern, 3 for water pavilion window).
"""

from __future__ import annotations
import os
import sys
import math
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

PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
LANTERN_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "palace_lantern.glb")
WINDOW_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "water_pavilion_window.glb")
OUT_TMP_DIR = os.path.join(tempfile.gettempdir(), "shadow_valley_blender_poc_renders")


def setup_xuan_studio_world(scene: bpy.types.Scene, ambient_strength: float = 0.55) -> None:
    """Configure soft warm rice-paper studio ambient world illumination."""
    world = bpy.data.worlds.new("XuanPaperStudioWorld")
    scene.world = world
    tree = world.node_tree
    bg = tree.nodes.get("Background")
    if bg is None:
        bg = tree.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.78, 0.74, 0.67, 1.0)
    bg.inputs["Strength"].default_value = ambient_strength


def build_studio_backdrop(
    floor_z: float = 0.0,
    width: float = 12.0,
    depth_front: float = 6.0,
    depth_back: float = 3.2,
    height: float = 8.0,
    curve_radius: float = 1.6,
) -> bpy.types.Object:
    """Build a seamless curved L-cyclorama warm Xuan-paper gray studio backdrop."""
    bm = bmesh.new()
    profile_yz: list[tuple[float, float]] = []

    # Front floor edge (-Y) -> start of cove (+Y)
    y_cove_start = depth_back - curve_radius
    profile_yz.append((-depth_front, floor_z))
    profile_yz.append((y_cove_start, floor_z))

    # Quarter-circle smooth cyclorama cove
    n_arc = 14
    for i in range(1, n_arc):
        ang = (0.5 * math.pi * i) / n_arc
        py = y_cove_start + curve_radius * math.sin(ang)
        pz = floor_z + curve_radius * (1.0 - math.cos(ang))
        profile_yz.append((py, pz))

    profile_yz.append((depth_back, floor_z + curve_radius))
    profile_yz.append((depth_back, floor_z + height))

    left_verts = [bm.verts.new((-width * 0.5, y, z)) for (y, z) in profile_yz]
    right_verts = [bm.verts.new((width * 0.5, y, z)) for (y, z) in profile_yz]

    for i in range(len(profile_yz) - 1):
        bm.faces.new((left_verts[i], right_verts[i], right_verts[i + 1], left_verts[i + 1]))

    mat_xuan = create_pbr_material(
        name="Studio_WarmXuanPaper",
        base_color=(0.73, 0.685, 0.615, 1.0),
        roughness=0.92,
        metallic=0.0,
    )
    return new_mesh_object("StudioCyclorama", bm, material=mat_xuan, smooth=True, smooth_angle_deg=80.0)


def add_aimed_camera(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    lens_mm: float = 65.0,
) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens_mm
    cam_data.clip_start = 0.01
    cam_data.clip_end = 50.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    cam_obj.location = location

    direction = Vector(target) - Vector(location)
    rot_quat = direction.to_track_quat('-Z', 'Y')
    cam_obj.rotation_euler = rot_quat.to_euler()
    return cam_obj


def add_area_light(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    energy: float,
    size: float,
    color: tuple[float, float, float] = (1.0, 0.96, 0.90),
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.energy = energy
    ldata.shape = 'RECTANGLE'
    ldata.size = size
    ldata.size_y = size * 0.8
    ldata.color = color
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.scene.collection.objects.link(lobj)
    lobj.location = location
    direction = Vector(target) - Vector(location)
    lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return lobj


def render_view(scene: bpy.types.Scene, cam: bpy.types.Object, out_filename: str) -> str:
    os.makedirs(OUT_TMP_DIR, exist_ok=True)
    out_path = os.path.join(OUT_TMP_DIR, out_filename)
    scene.camera = cam
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"[StudioRender] Saved {out_path}")
    return out_path


def render_lantern_views(res_x: int, res_y: int) -> None:
    """Render 3 studio views of the imported `palace_lantern.glb`."""
    scene = reset_clean_scene()
    engine = detect_and_configure_render_engine(scene, prefer_cycles=True, samples=112)
    print(f"[StudioRender] Lantern scene using engine: {engine}")

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.image_settings.file_format = 'PNG'

    setup_xuan_studio_world(scene, ambient_strength=0.46)
    build_studio_backdrop(floor_z=-0.47, width=4.0, depth_front=2.5, depth_back=0.85, height=3.0, curve_radius=0.55)

    # Import actual exported palace_lantern.glb!
    bpy.ops.import_scene.gltf(filepath=LANTERN_GLB)

    # Add subtle antique bamboo/bronze suspension hook arc above (0,0,0) just outside top edge so it hangs naturally
    hook_bm = bmesh.new()
    from common_utils import add_tube_along_curve_bm
    add_tube_along_curve_bm(
        hook_bm,
        [Vector((0.0, 0.015, 0.14)), Vector((0.0, 0.006, 0.025)), Vector((0.0, 0.0, -0.001)), Vector((0.0, -0.006, 0.004))],
        radii=0.0022,
        sides=8,
        closed_loop=False,
        cap_ends=True,
    )
    hook_mat = create_pbr_material("StudioHook_Bronze", base_color=(0.35, 0.25, 0.13, 1.0), roughness=0.40, metallic=0.82)
    new_mesh_object("StudioSuspensionCord", hook_bm, material=hook_mat)

    # Three-point soft studio lighting + warm internal vermilion candle-wick point light!
    target_mid = (0.0, 0.0, -0.185)
    add_area_light("KeyLight",  (-0.85, -1.05,  0.48), target_mid, energy=42.0, size=0.95, color=(1.00, 0.96, 0.90))
    add_area_light("FillLight", ( 1.05, -0.85,  0.10), target_mid, energy=18.0, size=1.25, color=(0.90, 0.94, 1.00))
    add_area_light("RimLight",  ( 0.35,  0.75,  0.52), target_mid, energy=28.0, size=0.75, color=(1.00, 0.93, 0.84))

    # Warm candle-wick point light inside the lantern casting real fretwork glow!
    wick_data = bpy.data.lights.new(name="LanternWickGlow", type='POINT')
    wick_data.energy = 3.8
    wick_data.color = (1.00, 0.38, 0.10)
    wick_data.shadow_soft_size = 0.014
    wick_obj = bpy.data.objects.new("LanternWickGlow", wick_data)
    scene.collection.objects.link(wick_obj)
    wick_obj.location = (0.0, 0.0, -0.176)

    # Boost emissive slightly for daylight studio balance so warm vermilion silk glows richly
    for mat in bpy.data.materials:
        if mat.name.startswith("LanternCore_Emissive") and mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED' and 'Emission Strength' in n.inputs:
                    n.inputs['Emission Strength'].default_value = 3.4

    # Shot 1: 3/4 Hero Full View (hanging ring at (0,0,0) down to silk tassel at -0.42m with full margin)
    cam1 = add_aimed_camera("Cam_Lantern_34", location=(-0.44, -0.80, -0.135), target=(0.0, 0.0, -0.208), lens_mm=62.0)
    render_view(scene, cam1, "lantern_1_hero34.png")

    # Shot 2: Front Macro Detail Close-Up (lotus finial + flying eaves + true hollow fretwork + glowing silk)
    cam2 = add_aimed_camera("Cam_Lantern_FrontMacro", location=(0.0, -0.46, -0.135), target=(0.0, 0.0, -0.135), lens_mm=75.0)
    render_view(scene, cam2, "lantern_2_front_macro.png")

    # Shot 3: Oblique Rear/Side Breeze View (demonstrating `Tassel` child pivot swing + see-through hollow lattice!)
    tassel = bpy.data.objects.get("Tassel")
    if tassel is not None:
        tassel.rotation_mode = 'XYZ'
        tassel.rotation_euler = (math.radians(5.0), math.radians(15.0), 0.0)
    bpy.context.view_layer.update()

    cam3 = add_aimed_camera("Cam_Lantern_ObliqueBreeze", location=(0.50, -0.58, -0.305), target=(0.012, 0.0, -0.222), lens_mm=58.0)
    render_view(scene, cam3, "lantern_3_oblique_tassel.png")


def render_window_views(res_x: int, res_y: int) -> None:
    """Render 3 studio views of the imported `water_pavilion_window.glb` (including pushed-open state!)."""
    scene = reset_clean_scene()
    engine = detect_and_configure_render_engine(scene, prefer_cycles=True, samples=112)
    print(f"[StudioRender] Window scene using engine: {engine}")

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.image_settings.file_format = 'PNG'

    setup_xuan_studio_world(scene, ambient_strength=0.28)
    build_studio_backdrop(floor_z=0.0, width=14.0, depth_front=7.5, depth_back=3.2, height=8.5, curve_radius=1.5)

    # Import actual exported water_pavilion_window.glb!
    bpy.ops.import_scene.gltf(filepath=WINDOW_GLB)

    target_mid = (0.0, 0.0, 1.32)
    # Balanced three-point soft studio fill so the golden through-lattice sun beam casts rich floor patterns!
    add_area_light("WinKeyLight",  (-3.4, -3.8, 3.8), target_mid, energy=165.0, size=3.4, color=(1.00, 0.96, 0.91))
    add_area_light("WinFillLight", ( 3.6, -3.2, 2.1), target_mid, energy=85.0,  size=3.8, color=(0.90, 0.95, 1.00))
    add_area_light("WinRimLight",  ( 1.2,  2.6, 3.6), target_mid, energy=130.0, size=2.4, color=(1.00, 0.93, 0.84))

    # Crisp Slanted Winter-Sun Spotlight inside studio (Y=+1.85m, Z=+3.75m) casting REAL hollow
    # ice-crackle lattice shadows right across Y = -0.54m .. -2.00m on the visible Xuan studio floor!
    sun_data = bpy.data.lights.new(name="ThroughLatticeSun", type='SPOT')
    sun_data.energy = 4600.0
    sun_data.color = (1.00, 0.89, 0.73)
    sun_data.shadow_soft_size = 0.032
    sun_data.spot_size = math.radians(68.0)
    sun_data.spot_blend = 0.28
    sun_obj = bpy.data.objects.new("ThroughLatticeSun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.location = (-0.30, 1.85, 3.75)
    sun_dir = Vector((0.08, -1.15, 0.20)) - Vector(sun_obj.location)
    sun_obj.rotation_euler = sun_dir.to_track_quat('-Z', 'Y').to_euler()

    # Shot 1: 3/4 Hero Architectural View (closed window casting full Song ice-crackle lattice light pattern on floor!)
    cam1 = add_aimed_camera("Cam_Window_34", location=(-2.70, -4.55, 2.12), target=(0.05, -0.45, 1.12), lens_mm=48.0)
    render_view(scene, cam1, "window_1_hero34.png")

    # Shot 2: Front Macro Detail Close-Up (patinated copper latch & pull rings + true 3D hollow Song ice-crackle muntins!)
    cam2 = add_aimed_camera("Cam_Window_FrontMacro", location=(0.0, -1.65, 1.43), target=(0.0, 0.0, 1.43), lens_mm=68.0)
    render_view(scene, cam2, "window_2_front_macro.png")

    # Shot 3: Oblique Pushed-Open State (`WindowLeaf_Left` & `WindowLeaf_Right` swung outward 64 deg around outer pivots!)
    leaf_l = bpy.data.objects.get("WindowLeaf_Left")
    leaf_r = bpy.data.objects.get("WindowLeaf_Right")
    if leaf_l is not None:
        leaf_l.rotation_mode = 'XYZ'
        leaf_l.rotation_euler = (0.0, 0.0, math.radians(-64.0))
    if leaf_r is not None:
        leaf_r.rotation_mode = 'XYZ'
        leaf_r.rotation_euler = (0.0, 0.0, math.radians(64.0))
    bpy.context.view_layer.update()

    cam3 = add_aimed_camera("Cam_Window_OpenOblique", location=(2.65, -4.40, 2.08), target=(-0.05, -0.42, 1.12), lens_mm=48.0)
    render_view(scene, cam3, "window_3_pushed_open.png")


def main() -> None:
    # Render each panel at 2x supersampled resolution (900 x 840) for razor-sharp 1400px sheet downsampling
    render_lantern_views(res_x=900, res_y=840)
    render_window_views(res_x=900, res_y=840)
    print("[StudioRender] All 6 multi-angle studio renders finished successfully.")


if __name__ == "__main__":
    main()
