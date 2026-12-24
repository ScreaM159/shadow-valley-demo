"""
Procedural High-Detail Chinese Hexagonal Vermilion Palace Lantern (六角朱砂宫灯)
for 《影谷长卷》(Shadow Valley) — Blender 5.3.0 headless builder.

Outputs: assets/models/palace_lantern.glb
Specifications:
  - Origin (0, 0, 0) anchored at top copper hanging ring suspension point
  - Total physical height ~ 0.420 m (Z: +0.002 m down to -0.418 m -> glTF Y: +0.002 m down to -0.418 m)
  - Triangle count budget: 4,000 ~ 18,000 triangles
  - Independent material slot & child object: `LanternCore_Emissive`
  - Independent child object for wind-swing physics: `Tassel` (local pivot at bottom attachment boss)
"""

from __future__ import annotations
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_utils import (
    reset_clean_scene,
    create_pbr_material,
    new_mesh_object,
    add_box_bm,
    add_prism_between,
    add_lathe_bm,
    add_tube_along_curve_bm,
    generate_box_uvs_all,
    count_scene_triangles,
    export_glb_53,
)

PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUTPUT_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "palace_lantern.glb")


def create_lantern_materials() -> dict[str, bpy.types.Material]:
    mats = {}
    # Deep aged rosewood / zitan lacquer for hexagonal pillars & main carved rails
    mats["rosewood"] = create_pbr_material(
        name="PalaceWood_Zitan",
        base_color=(0.135, 0.048, 0.032, 1.0),
        roughness=0.34,
        metallic=0.0,
        coat_weight=0.35,
        coat_roughness=0.22,
        procedural_grain="wood",
    )
    # Warm cinnabar-lacquered fine fretwork wood for strong readable contrast
    mats["cinnabar_wood"] = create_pbr_material(
        name="PalaceWood_CinnabarFret",
        base_color=(0.36, 0.075, 0.045, 1.0),
        roughness=0.38,
        metallic=0.0,
        coat_weight=0.28,
        coat_roughness=0.25,
        procedural_grain="wood",
    )
    # Dark ink-glazed roof tiles (黛瓦漆盖)
    mats["roof_tile"] = create_pbr_material(
        name="PalaceRoof_InkTile",
        base_color=(0.075, 0.078, 0.088, 1.0),
        roughness=0.36,
        metallic=0.05,
        coat_weight=0.25,
        coat_roughness=0.28,
    )
    # Aged antique gilded bronze for hanging ring, lotus finial, corner drops & tassel cap
    mats["bronze"] = create_pbr_material(
        name="PalaceBronze_Antique",
        base_color=(0.68, 0.49, 0.22, 1.0),
        roughness=0.30,
        metallic=0.88,
    )
    # Mutton-fat celadon jade bead in the tassel knot
    mats["jade"] = create_pbr_material(
        name="PalaceJade_Celadon",
        base_color=(0.74, 0.80, 0.71, 1.0),
        roughness=0.20,
        metallic=0.0,
        coat_weight=0.40,
        coat_roughness=0.12,
        subsurface_weight=0.35,
    )
    # REQUIRED slot: LanternCore_Emissive — warm vermilion translucent silk-paper core
    mats["core_emissive"] = create_pbr_material(
        name="LanternCore_Emissive",
        base_color=(0.94, 0.34, 0.14, 1.0),
        roughness=0.56,
        metallic=0.0,
        emission_color=(1.00, 0.39, 0.11, 1.0),
        emission_strength=2.5,
        alpha=0.90,
        subsurface_weight=0.45,
        blended=True,
    )
    # Rich crimson-vermilion silk thread for woven knot & flowing tassel
    mats["silk_tassel"] = create_pbr_material(
        name="PalaceSilk_Vermilion",
        base_color=(0.68, 0.085, 0.065, 1.0),
        roughness=0.46,
        metallic=0.0,
    )
    return mats


def build_hanging_ring_and_lotus_finial(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Top copper hanging ring with suspension point right at (0, 0, 0),
    swivel collar, turned flame-pearl finial, and 12 sculpted 3D lotus petals.
    Z range: +0.0020 m down to -0.058 m.
    """
    bm = bmesh.new()

    # 1. Vertical copper hanging ring: inner top tangent right at (0, 0, 0)!
    # Major radius R = 0.0110, minor wire radius r = 0.0020 -> center at Z = -0.0110
    ring_pts = []
    n_ring = 28
    R_ring = 0.0110
    for i in range(n_ring):
        a = (2.0 * math.pi * i) / n_ring
        ring_pts.append(Vector((R_ring * math.cos(a), 0.0, -0.0110 + R_ring * math.sin(a))))
    add_tube_along_curve_bm(bm, ring_pts, radii=0.0020, sides=10, closed_loop=True, cap_ends=False)

    # 2. Perpendicular small bronze bail loop interlocking bottom of hanging ring (Z = -0.020 to -0.030)
    bail_pts = []
    n_bail = 18
    for i in range(n_bail):
        a = (2.0 * math.pi * i) / n_bail
        bail_pts.append(Vector((0.0, 0.0052 * math.cos(a), -0.0240 + 0.0058 * math.sin(a))))
    add_tube_along_curve_bm(bm, bail_pts, radii=0.0016, sides=8, closed_loop=True, cap_ends=False)

    # 3. Turned bronze flame-pearl finial (宝珠顶) & lotus receptacle pedestal (Z = -0.027 to -0.057)
    finial_profile = [
        (0.0000, -0.0575),
        (0.0215, -0.0575),
        (0.0235, -0.0545),
        (0.0185, -0.0515),
        (0.0145, -0.0480),
        (0.0092, -0.0445),
        (0.0128, -0.0395),
        (0.0132, -0.0355),
        (0.0095, -0.0315),
        (0.0042, -0.0285),
        (0.0000, -0.0265),
    ]
    add_lathe_bm(bm, finial_profile, segments=24, center=(0.0, 0.0, 0.0))

    # 4. 12 Sculpted 3D Lotus Petals (雕饰莲花宝顶: 6 inner upper + 6 outer lower staggered 30 deg)
    for tier in range(2):
        n_petals = 6
        z_base = -0.0505 if tier == 0 else -0.0548
        r_base = 0.0115 if tier == 0 else 0.0155
        petal_len = 0.0175 if tier == 0 else 0.0225
        petal_w = 0.0068 if tier == 0 else 0.0092
        pitch = 0.34 if tier == 0 else 0.16
        ang_off = 0.0 if tier == 0 else (math.pi / 6.0)

        for k in range(n_petals):
            az = ang_off + k * (math.pi / 3.0)
            ca, sa = math.cos(az), math.sin(az)
            rad_dir = Vector((ca, sa, 0.0))
            tan_dir = Vector((-sa, ca, 0.0))
            up_dir = Vector((0.0, 0.0, 1.0))

            # Build a genuine 3D double-sided lotus petal (5 length stations x 5 width stations)
            u_steps = 5
            v_steps = 5
            top_grid = []
            bot_grid = []
            for iu in range(u_steps):
                u = iu / (u_steps - 1)  # 0 at root -> 1 at pointed lotus tip
                # Width envelope: rounded belly tapering to pointed tip
                half_w = petal_w * math.sin(math.pi * (0.12 + 0.88 * u)) * (1.0 - 0.35 * u * u)
                if iu == u_steps - 1:
                    half_w = 0.0007
                # Radial reach + graceful upturned tip curl
                r_dist = r_base + petal_len * u
                z_lift_val = petal_len * (pitch * u - 0.20 * u * u + 0.42 * (u ** 3.2))
                thick = 0.0016 * (1.0 - 0.55 * u)

                row_t = []
                row_b = []
                for iv in range(v_steps):
                    v = (iv / (v_steps - 1)) * 2.0 - 1.0  # -1 .. +1
                    # Cupped lotus cross-section + central keel ridge
                    cup = 0.0018 * (1.0 - v * v) * math.sin(math.pi * min(1.0, u * 1.1))
                    keel = 0.0008 * max(0.0, 1.0 - abs(v) * 2.2)
                    base_pt = (
                        rad_dir * r_dist
                        + tan_dir * (v * half_w)
                        + up_dir * (z_base + z_lift_val + cup)
                    )
                    row_t.append(bm.verts.new(base_pt + up_dir * (thick * 0.5 + keel)))
                    row_b.append(bm.verts.new(base_pt - up_dir * (thick * 0.5)))
                top_grid.append(row_t)
                bot_grid.append(row_b)

            for iu in range(u_steps - 1):
                for iv in range(v_steps - 1):
                    bm.faces.new((
                        top_grid[iu][iv],
                        top_grid[iu + 1][iv],
                        top_grid[iu + 1][iv + 1],
                        top_grid[iu][iv + 1],
                    ))
                    bm.faces.new((
                        bot_grid[iu][iv],
                        bot_grid[iu][iv + 1],
                        bot_grid[iu + 1][iv + 1],
                        bot_grid[iu + 1][iv],
                    ))
                # Side edges
                bm.faces.new((top_grid[iu][0], bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0]))
                bm.faces.new((top_grid[iu][-1], top_grid[iu + 1][-1], bot_grid[iu + 1][-1], bot_grid[iu][-1]))
            # Root & tip caps
            for iv in range(v_steps - 1):
                bm.faces.new((top_grid[0][iv], top_grid[0][iv + 1], bot_grid[0][iv + 1], bot_grid[0][iv]))
                bm.faces.new((top_grid[-1][iv], bot_grid[-1][iv], bot_grid[-1][iv + 1], top_grid[-1][iv + 1]))

    # 5. 6 Delicate Bronze Corner Bell-Drops hanging under the 6 flying eave tips!
    # Eave tip corners sit at r = 0.138, z = -0.0935
    for k in range(6):
        az = k * (math.pi / 3.0)
        cx, cy = 0.136 * math.cos(az), 0.136 * math.sin(az)
        bell_prof = [
            (0.0000, -0.1125),
            (0.0014, -0.1100),
            (0.0040, -0.1065),
            (0.0032, -0.1020),
            (0.0015, -0.0985),
            (0.0012, -0.0945),
            (0.0000, -0.0935),
        ]
        add_lathe_bm(bm, bell_prof, segments=10, center=(cx, cy, 0.0))

    return new_mesh_object("LanternBronze_FinialAndRing", bm, material=mats["bronze"], parent=parent)


def roof_surface_point(r_norm: float, local_angle: float) -> Vector:
    """
    Evaluate 3D coordinates on one 60-degree hexagonal roof sector:
      r_norm in [0, 1] (apex collar r=0.018 -> flying eave drip edge r=0.134)
      local_angle in [-pi/6, +pi/6] (0 = mid-face, +-pi/6 = hip corner rays)
    Includes authentic Chinese concave roof sag (反宇) + upturned corner eaves (起翘)!
    """
    r_inner = 0.018
    r_outer = 0.132
    # Slight outward flare at the corners (翼角冲出)
    corner_factor = (abs(local_angle) / (math.pi / 6.0)) ** 2.0
    r = r_inner + (r_outer - r_inner + 0.007 * corner_factor) * r_norm

    # Concave slope from z = -0.0565 down to z = -0.1025 at mid-eave, curving up at outer tip
    z_top = -0.0565
    drop = 0.0475
    sag_curve = 1.0 - ((1.0 - r_norm) ** 1.62)
    eave_flare_up = 0.0055 * (r_norm ** 3.4)
    corner_upturn = 0.0085 * corner_factor * (r_norm ** 2.4)
    z = z_top - drop * sag_curve + eave_flare_up + corner_upturn

    return Vector((r * math.cos(local_angle), r * math.sin(local_angle), z))


def build_hexagonal_flying_roof(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """
    6 curved upturned roof tile sectors with radial barrel-tile flutes +瓦当 drip caps,
    plus 6 graceful upturned corner hip ridges (翼角戗脊).
    """
    bm_tiles = bmesh.new()
    bm_ridges = bmesh.new()

    nu = 8   # radial subdivisions for smooth concave sweep
    nv = 7   # angular subdivisions across each 60-deg sector
    slab_thick = 0.0030

    for k in range(6):
        sector_az = k * (math.pi / 3.0) + (math.pi / 6.0)  # mid-face at 30, 90, 150... so corners at 0, 60, 120...
        rot_z = Matrix.Rotation(sector_az, 4, 'Z')

        top_grid = []
        bot_grid = []
        for iu in range(nu):
            u = iu / (nu - 1)
            row_t = []
            row_b = []
            for iv in range(nv):
                la = ((iv / (nv - 1)) - 0.5) * (math.pi / 3.0)
                pt = rot_z @ roof_surface_point(u, la)
                # Subtle scalloped tile-flute wave across each sector (4 flutes)
                flute = 0.0011 * abs(math.sin(4.0 * math.pi * (iv / (nv - 1)))) * (0.25 + 0.75 * u)
                row_t.append(bm_tiles.verts.new(pt + Vector((0.0, 0.0, flute))))
                row_b.append(bm_tiles.verts.new(pt - Vector((0.0, 0.0, slab_thick))))
            top_grid.append(row_t)
            bot_grid.append(row_b)

        for iu in range(nu - 1):
            for iv in range(nv - 1):
                bm_tiles.faces.new((
                    top_grid[iu][iv],
                    top_grid[iu + 1][iv],
                    top_grid[iu + 1][iv + 1],
                    top_grid[iu][iv + 1],
                ))
                bm_tiles.faces.new((
                    bot_grid[iu][iv],
                    bot_grid[iu][iv + 1],
                    bot_grid[iu + 1][iv + 1],
                    bot_grid[iu + 1][iv],
                ))
            bm_tiles.faces.new((top_grid[iu][0], bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0]))
            bm_tiles.faces.new((top_grid[iu][-1], top_grid[iu + 1][-1], bot_grid[iu + 1][-1], bot_grid[iu][-1]))

        for iv in range(nv - 1):
            bm_tiles.faces.new((top_grid[0][iv], top_grid[0][iv + 1], bot_grid[0][iv + 1], bot_grid[0][iv]))
            bm_tiles.faces.new((top_grid[-1][iv], bot_grid[-1][iv], bot_grid[-1][iv + 1], top_grid[-1][iv + 1]))

        # Add 3 distinct raised barrel-tile ribs (筒瓦垄 + 瓦当圆头) per roof sector
        for rib_idx in (-1, 0, 1):
            la = rib_idx * (math.pi / 11.5)
            rib_pts = []
            rib_radii = []
            for iu in range(6):
                u = 0.08 + 0.92 * (iu / 5.0)
                pt = rot_z @ roof_surface_point(u, la)
                rib_pts.append(pt + Vector((0.0, 0.0, 0.0016)))
                rib_radii.append(0.0016 + 0.0008 * u)
            add_tube_along_curve_bm(bm_tiles, rib_pts, radii=rib_radii, sides=5, closed_loop=False, cap_ends=True)

        # 6 Graceful Upturned Corner Hip Ridges (翼角脊线 + 卷云翘头) along corner ray k * 60 deg
        corner_az = k * (math.pi / 3.0)
        rot_corner = Matrix.Rotation(corner_az, 4, 'Z')
        ridge_pts = []
        ridge_radii = []
        n_ridge = 10
        for ir in range(n_ridge):
            t = ir / (n_ridge - 1)
            if t <= 0.82:
                u = t / 0.82
                base_p = roof_surface_point(u, math.pi / 6.0)
                # Convert from sector local (+30 deg) back to X-axis ray before rotating by corner_az
                r_xy = math.hypot(base_p.x, base_p.y)
                p_local = Vector((r_xy, 0.0, base_p.z + 0.0022))
                rad = 0.0024 + 0.0008 * u
            else:
                # Dramatic upward-curling flying cloud tip (翘角飞脊)
                s = (t - 0.82) / 0.18
                end_p = roof_surface_point(1.0, math.pi / 6.0)
                r_end = math.hypot(end_p.x, end_p.y)
                p_local = Vector((
                    r_end + 0.0095 * math.sin(s * math.pi * 0.55),
                    0.0,
                    end_p.z + 0.0022 + 0.0115 * (s ** 1.45),
                ))
                rad = 0.0032 * (1.0 - 0.68 * s) + 0.0006
            ridge_pts.append(rot_corner @ p_local)
            ridge_radii.append(rad)

        add_tube_along_curve_bm(bm_ridges, ridge_pts, radii=ridge_radii, sides=8, closed_loop=False, cap_ends=True)

    tiles_obj = new_mesh_object("LanternRoof_Tiles", bm_tiles, material=mats["roof_tile"], parent=parent)
    ridges_obj = new_mesh_object("LanternRoof_FlyingRidges", bm_ridges, material=mats["rosewood"], parent=parent)
    return tiles_obj, ridges_obj


def build_hexagonal_frame_and_pedestal(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """
    Build:
      1) Upper & lower hexagonal molded rails, 6 chamfered fine pillars with carved cloud-head
         spandrels (挑头), and bottom Sumeru hexagonal pedestal base (须弥承托座).
      2) 6 faces of TRUE 3D HOLLOW diamond-blossom & Hui-fret Chinese latticework (回纹/菱花镂空窗棂).
    """
    bm_frame = bmesh.new()
    bm_fret = bmesh.new()

    r_pillar = 0.0880  # Hexagonal corner radius of the 6 pillars
    z_top_rail = -0.1040
    z_win_top = -0.1160
    z_win_bot = -0.2360
    z_bot_rail = -0.2480

    # 1. 6 Chamfered Pillars (octagonal/beveled fine columns) + Top/Bottom Carved Cloud Spandrel Heads
    for k in range(6):
        az = k * (math.pi / 3.0)
        ca, sa = math.cos(az), math.sin(az)
        px, py = r_pillar * ca, r_pillar * sa

        # Octagonal chamfered pillar from z = -0.097 to -0.254
        pillar_prof = [
            (0.0000, -0.2550),
            (0.0056, -0.2540),
            (0.0046, -0.2480),
            (0.0044, -0.1040),
            (0.0056, -0.0980),
            (0.0000, -0.0970),
        ]
        add_lathe_bm(bm_frame, pillar_prof, segments=8, center=(px, py, 0.0), angle_offset=az + math.pi / 8.0)

        # Outward-projecting Palace Lantern Carved Cloud-Scroll Spandrels (上下雕饰云头挑角)
        rot_az = Matrix.Rotation(az, 4, 'Z')
        for z_sp, flip in ((z_top_rail - 0.0045, 1.0), (z_bot_rail + 0.0045, -1.0)):
            sp_pts = []
            sp_rad = []
            for i in range(8):
                t = i / 7.0
                x_out = r_pillar + 0.003 + 0.021 * t
                z_cur = z_sp + flip * (0.0035 * math.sin(t * math.pi * 1.15) + 0.0045 * (t ** 2.2))
                sp_pts.append(rot_az @ Vector((x_out, 0.0, z_cur)))
                sp_rad.append(0.0036 * (1.0 - 0.45 * t) + 0.0011 * math.sin(t * math.pi))
            add_tube_along_curve_bm(bm_frame, sp_pts, radii=sp_rad, sides=6, closed_loop=False, cap_ends=True)

    # 2. Hexagonal Molded Top Cornice, Upper/Lower Window Rails & Stepped Sumeru Pedestal Base
    # Build each of the 6 hexagonal sides cleanly with beveled moldings
    face_apothem = r_pillar * math.cos(math.pi / 6.0)  # ~0.07621 m
    side_len = r_pillar  # chord length of regular hexagon = R = 0.0880 m

    def add_hex_ring_beam(z_center: float, radial_center: float, thickness_r: float, height_z: float, length_scale: float = 1.0):
        for k in range(6):
            face_az = k * (math.pi / 3.0) + (math.pi / 6.0)
            rot_f = Matrix.Rotation(face_az, 4, 'Z')
            add_box_bm(
                bm_frame,
                center=(radial_center, 0.0, z_center),
                size=(thickness_r, side_len * length_scale, height_z),
                bevel_width=min(thickness_r, height_z) * 0.18,
                bevel_segments=1,
                matrix=rot_f,
            )

    # Upper neck frieze & molded top window rail
    add_hex_ring_beam(-0.0985, face_apothem - 0.002, 0.0110, 0.0075, 1.02)
    add_hex_ring_beam(-0.1065, face_apothem, 0.0095, 0.0085, 1.00)
    add_hex_ring_beam(-0.1135, face_apothem, 0.0068, 0.0055, 0.96)

    # Lower molded window rail
    add_hex_ring_beam(-0.2385, face_apothem, 0.0068, 0.0055, 0.96)
    add_hex_ring_beam(-0.2455, face_apothem, 0.0098, 0.0085, 1.01)

    # Bottom Hexagonal Sumeru Pedestal Base (底部六角须弥承托座: Z = -0.250 down to -0.280)
    add_hex_ring_beam(-0.2530, face_apothem * 0.95, 0.0135, 0.0065, 0.96)  # Upper lotus lip
    add_hex_ring_beam(-0.2600, face_apothem * 0.84, 0.0140, 0.0080, 0.85)  # Recessed waist (束腰)
    add_hex_ring_beam(-0.2675, face_apothem * 0.96, 0.0155, 0.0070, 0.98)  # Flared lower base

    # Solid hexagonal bottom floor plate + turned center attachment boss at Z = -0.280
    ped_profile = [
        (0.0000, -0.2810),
        (0.0105, -0.2800),
        (0.0150, -0.2760),
        (0.0480, -0.2730),
        (0.0730, -0.2705),
        (0.0730, -0.2500),
        (0.0000, -0.2500),
    ]
    add_lathe_bm(bm_frame, ped_profile, segments=6, center=(0.0, 0.0, 0.0), angle_offset=0.0)

    # 6 miniature carved cabriole scroll feet under the 6 pedestal corners (Z = -0.269 to -0.279)
    for k in range(6):
        az = k * (math.pi / 3.0)
        rot_az = Matrix.Rotation(az, 4, 'Z')
        add_box_bm(
            bm_frame,
            center=(r_pillar * 0.92, 0.0, -0.2740),
            size=(0.011, 0.0085, 0.0085),
            bevel_width=0.0018,
            bevel_segments=1,
            matrix=rot_az,
        )

    # 3. SIX FACES OF TRUE 3D HOLLOW CHINESE LATTICEWORK (回纹 + 八角菱花步步锦镂空窗棂)
    # Clear opening on each face: width W = 0.076 m (y_local in [-0.038, +0.038]),
    # height H = 0.116 m (z_local in [-0.234, -0.118], center z_mid = -0.176).
    w_half = 0.0375
    h_half = 0.0575
    z_mid = -0.1760
    bar_w = 0.00155   # Ultra-fine 1.55 mm delicate fretwork muntin width!
    bar_d = 0.00280   # 2.8 mm radial depth for crisp 3D parallax & light-shadow cuts

    for k in range(6):
        face_az = k * (math.pi / 3.0) + (math.pi / 6.0)
        rot_f = Matrix.Rotation(face_az, 4, 'Z')
        normal_out = rot_f @ Vector((1.0, 0.0, 0.0))

        def P(u: float, v: float) -> Vector:
            """Map 2D face coordinates (u in [-w_half, w_half], v in [-h_half, h_half]) to 3D world."""
            return rot_f @ Vector((face_apothem, u, z_mid + v))

        def bar(u0: float, v0: float, u1: float, v1: float, w_scale: float = 1.0):
            add_prism_between(
                bm_fret,
                P(u0, v0),
                P(u1, v1),
                width=bar_d,
                depth=bar_w * w_scale,
                up_hint=normal_out,
                bevel_width=0.0,
            )

        # (a) Outer inset perimeter border frame inside the window opening
        bar(-w_half, -h_half,  w_half, -h_half, 1.25)
        bar(-w_half,  h_half,  w_half,  h_half, 1.25)
        bar(-w_half, -h_half, -w_half,  h_half, 1.25)
        bar( w_half, -h_half,  w_half,  h_half, 1.25)

        # (b) Upper & Lower Horizontal Fretwork Frieze Dividers (上下回纹绦环分隔栏)
        v_band = 0.0385
        bar(-w_half,  v_band, w_half,  v_band, 1.15)
        bar(-w_half, -v_band, w_half, -v_band, 1.15)

        # Upper & Lower Classical Chinese Hui-Scroll Interlocking Fretwork (上下镂空回纹)
        for sv in (1.0, -1.0):
            vb0 = sv * v_band
            vb1 = sv * h_half
            vm = 0.5 * (vb0 + vb1)
            vd = 0.26 * (vb1 - vb0)
            # Central diamond lozenge in frieze + left/right spiral Hui-scroll hooks
            bar(-0.009, vm, 0.0, vm + vd, 0.92)
            bar( 0.0, vm + vd, 0.009, vm, 0.92)
            bar( 0.009, vm, 0.0, vm - vd, 0.92)
            bar( 0.0, vm - vd, -0.009, vm, 0.92)
            bar(-0.013, vb0, -0.013, vb1, 0.95)
            bar( 0.013, vb0,  0.013, vb1, 0.95)

            for su in (-1.0, 1.0):
                # Spiral Hui-fret hook in each corner of the frieze band
                u_outer = su * (w_half - 0.0055)
                u_inner = su * 0.0185
                u_mid = 0.5 * (u_outer + u_inner)
                bar(u_outer, vb0 + sv * 0.0045, u_outer, vb1 - sv * 0.0045, 0.90)
                bar(u_outer, vb1 - sv * 0.0045, u_inner, vb1 - sv * 0.0045, 0.90)
                bar(u_inner, vb1 - sv * 0.0045, u_inner, vm - sv * 0.0020, 0.90)
                bar(u_inner, vm - sv * 0.0020, u_mid,   vm - sv * 0.0020, 0.90)

        # (c) Central Main Panel: Bu-Bu-Jin Stepped Corner Lattice + Octagonal Linghua Diamond-Blossom
        # Central octagonal floral ring (八角菱花心)
        r_oct = 0.0185
        oct_pts = []
        for i in range(8):
            ang = (2.0 * math.pi * i) / 8.0 + (math.pi / 8.0)
            oct_pts.append((r_oct * math.cos(ang), r_oct * math.sin(ang)))
        for i in range(8):
            u0, v0 = oct_pts[i]
            u1, v1 = oct_pts[(i + 1) % 8]
            bar(u0, v0, u1, v1, 1.05)

        # Inner rotated hollow diamond blossom (内嵌菱花格心)
        r_dia = 0.0105
        dia_pts = [(0.0, r_dia), (r_dia, 0.0), (0.0, -r_dia), (-r_dia, 0.0)]
        for i in range(4):
            u0, v0 = dia_pts[i]
            u1, v1 = dia_pts[(i + 1) % 4]
            bar(u0, v0, u1, v1, 0.95)

        # Cardinal & diagonal radiating muntins (米字交格连接八角框与外框)
        bar(0.0,  r_dia, 0.0,  v_band, 1.0)
        bar(0.0, -r_dia, 0.0, -v_band, 1.0)
        bar( r_dia, 0.0,  w_half, 0.0, 1.0)
        bar(-r_dia, 0.0, -w_half, 0.0, 1.0)

        # 4 Bu-Bu-Jin stepped corner brackets (四角步步锦拐子纹)
        for su in (-1.0, 1.0):
            for sv in (-1.0, 1.0):
                # Connect diagonal octagon corner out to stepped corner fret
                bar(su * 0.0131, sv * 0.0131, su * 0.0245, sv * 0.0245, 0.92)
                bar(su * 0.0245, sv * 0.0110, su * 0.0245, sv * 0.0275, 0.92)
                bar(su * 0.0110, sv * 0.0275, su * 0.0245, sv * 0.0275, 0.92)
                bar(su * 0.0245, sv * 0.0160, su * w_half, sv * 0.0160, 0.92)
                bar(su * 0.0160, sv * 0.0275, su * 0.0160, sv * v_band, 0.92)

    frame_obj = new_mesh_object("LanternFrame_Rosewood", bm_frame, material=mats["rosewood"], parent=parent, smooth_angle_deg=40.0)
    fret_obj = new_mesh_object("LanternLattice_HollowFret", bm_fret, material=mats["cinnabar_wood"], parent=parent, smooth=False)
    return frame_obj, fret_obj


def build_emissive_silk_core(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Independent child object `LanternCore_Emissive` with material slot `LanternCore_Emissive`.
    Inset hexagonal translucent vermilion silk-paper core (r = 0.078 m, cleanly inside the
    r = 0.088 m hollow wooden lattice so light glows softly through the open fretwork).
    """
    bm = bmesh.new()
    # Slightly curved lantern-silk profile with top/bottom caps
    core_profile = [
        (0.0000, -0.2370),
        (0.0715, -0.2370),
        (0.0765, -0.2150),
        (0.0782, -0.1760),
        (0.0765, -0.1370),
        (0.0715, -0.1150),
        (0.0000, -0.1150),
    ]
    # 12-gon (chamfered hexagon) for soft silk sheen without harsh sharp creases
    add_lathe_bm(bm, core_profile, segments=12, center=(0.0, 0.0, 0.0), angle_offset=0.0)
    return new_mesh_object(
        "LanternCore_Emissive",
        bm,
        material=mats["core_emissive"],
        parent=parent,
        smooth=True,
    )


def build_silk_tassel(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Independent child object `Tassel` anchored at local pivot (0, 0, -0.280)
    so Three.js can rotate `Tassel` directly around its top suspension knot!
    Local Z spans 0.000 down to -0.138 m (world Z: -0.280 down to -0.418 m -> total height 0.420 m).
    Multi-material single mesh (`Tassel`) with silk cord, 3D woven Pan-Chang Chinese knot,
    celadon jade bead, bronze-gold thread collar, and 24 draped silk strands!
    """
    bm = bmesh.new()

    # Helper to tag newly added faces with a specific material slot index
    def tag_new_faces(existing_count: int, mat_idx: int):
        bm.faces.ensure_lookup_table()
        for f in bm.faces[existing_count:]:
            f.material_index = mat_idx

    # Slot 0: silk_tassel, Slot 1: jade, Slot 2: bronze
    # 1. Top suspension braided silk cord (local Z: 0.000 -> -0.014)
    f0 = len(bm.faces)
    add_tube_along_curve_bm(
        bm,
        [Vector((0.0, 0.0, 0.001)), Vector((0.0, 0.0, -0.014))],
        radii=0.0018,
        sides=8,
        closed_loop=False,
        cap_ends=True,
    )

    # 2. 3D Woven Chinese Mystic Knot (盘长中国结, local Z: -0.013 -> -0.036)
    # Build interwoven diamond knot + 4 corner ear loops (吉祥四耳结)
    knot_z = -0.0245
    # Central woven diamond cushion
    for i in (-1, 0, 1):
        off = i * 0.0036
        p_a = Vector((-0.0095 + abs(i) * 0.002, -0.0012 * (i % 2), knot_z + off - 0.006))
        p_b = Vector(( 0.0095 - abs(i) * 0.002,  0.0012 * (i % 2), knot_z + off + 0.006))
        add_tube_along_curve_bm(bm, [p_a, p_b], radii=0.0015, sides=6)
        p_c = Vector((-0.0095 + abs(i) * 0.002,  0.0012 * (i % 2), knot_z + off + 0.006))
        p_d = Vector(( 0.0095 - abs(i) * 0.002, -0.0012 * (i % 2), knot_z + off - 0.006))
        add_tube_along_curve_bm(bm, [p_c, p_d], radii=0.0015, sides=6)

    # 4 delicate decorative silk ear-loops radiating from the Chinese knot
    for ear_sign_x, ear_z_off, r_loop in ((-1.0, 0.003, 0.0065), (1.0, 0.003, 0.0065), (-1.0, -0.003, 0.0052), (1.0, -0.003, 0.0052)):
        loop_pts = []
        n_lp = 14
        for i in range(n_lp):
            a = (2.0 * math.pi * i) / n_lp
            lx = ear_sign_x * (0.0095 + r_loop * (0.55 - 0.55 * math.cos(a)))
            ly = 0.0016 * math.sin(2.0 * a)
            lz = knot_z + ear_z_off + r_loop * 0.58 * math.sin(a)
            loop_pts.append(Vector((lx, ly, lz)))
        add_tube_along_curve_bm(bm, loop_pts, radii=0.0011, sides=6, closed_loop=True, cap_ends=False)
    tag_new_faces(f0, 0)

    # 3. Celadon Mutton-Jade Bead (温润青白玉珠, local Z: -0.035 -> -0.047) -> Slot 1
    f1 = len(bm.faces)
    jade_prof = [
        (0.0000, -0.0470),
        (0.0045, -0.0462),
        (0.0074, -0.0435),
        (0.0080, -0.0410),
        (0.0074, -0.0385),
        (0.0045, -0.0358),
        (0.0000, -0.0350),
    ]
    add_lathe_bm(bm, jade_prof, segments=16, center=(0.0, 0.0, 0.0))
    tag_new_faces(f1, 1)

    # 4. Gold-Bronze Wrapped Tassel Bell Cap (金线箍穗帽, local Z: -0.0465 -> -0.0565) -> Slot 2
    f2 = len(bm.faces)
    cap_prof = [
        (0.0000, -0.0565),
        (0.0082, -0.0565),
        (0.0086, -0.0535),
        (0.0072, -0.0495),
        (0.0048, -0.0470),
        (0.0000, -0.0465),
    ]
    add_lathe_bm(bm, cap_prof, segments=16, center=(0.0, 0.0, 0.0))
    tag_new_faces(f2, 2)

    # 5. 24 Individual Gently Draped Crimson Silk Tassel Strands (local Z: -0.055 -> -0.138) -> Slot 0
    f3 = len(bm.faces)
    strand_configs = [
        (16, 0.0064, 0.0094, 0.00105),  # Outer ring of 16 flowing silk threads
        (8,  0.0030, 0.0048, 0.00115),  # Inner core ring of 8 silk threads
    ]
    for count, r_top, r_bot, strand_rad in strand_configs:
        for i in range(count):
            az = (2.0 * math.pi * i) / count + (0.19 if count == 8 else 0.0)
            ca, sa = math.cos(az), math.sin(az)
            pts = []
            rads = []
            n_seg = 5
            # Subtle organic length micro-variation (within 1.5 mm) so bottom looks silky & alive
            len_var = 0.0825 + 0.0010 * math.sin(i * 2.7)
            for j in range(n_seg):
                t = j / (n_seg - 1)
                # Natural bell flare out from cap then soft vertical gravity drape
                r_cur = r_top + (r_bot - r_top) * math.sin(t * math.pi * 0.62)
                sway = 0.0009 * math.sin(t * math.pi * 1.4 + i * 1.1)
                px = r_cur * ca - sway * sa
                py = r_cur * sa + sway * ca
                pz = -0.0555 - len_var * t
                pts.append(Vector((px, py, pz)))
                rads.append(strand_rad * (1.0 - 0.18 * t))
            add_tube_along_curve_bm(bm, pts, radii=rads, sides=5, closed_loop=False, cap_ends=True)
    tag_new_faces(f3, 0)

    tassel_obj = new_mesh_object(
        "Tassel",
        bm,
        material=mats["silk_tassel"],
        parent=parent,
        location=(0.0, 0.0, -0.2800),
        smooth=True,
    )
    tassel_obj.data.materials.append(mats["jade"])
    tassel_obj.data.materials.append(mats["bronze"])
    return tassel_obj


def build_palace_lantern_scene() -> bpy.types.Object:
    scene = reset_clean_scene()
    mats = create_lantern_materials()

    root = bpy.data.objects.new("PalaceLantern_Root", None)
    root.location = (0.0, 0.0, 0.0)
    scene.collection.objects.link(root)

    finial = build_hanging_ring_and_lotus_finial(root, mats)
    tiles, ridges = build_hexagonal_flying_roof(root, mats)
    frame, fret = build_hexagonal_frame_and_pedestal(root, mats)
    core = build_emissive_silk_core(root, mats)
    tassel = build_silk_tassel(root, mats)

    mesh_objs = [finial, tiles, ridges, frame, fret, core, tassel]
    generate_box_uvs_all(mesh_objs, scale=4.0)

    bpy.context.view_layer.update()
    tris = count_scene_triangles(mesh_objs)

    # Compute world bounding box
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in mesh_objs:
        for v in obj.data.vertices:
            wv = obj.matrix_world @ v.co
            min_v.x = min(min_v.x, wv.x)
            min_v.y = min(min_v.y, wv.y)
            min_v.z = min(min_v.z, wv.z)
            max_v.x = max(max_v.x, wv.x)
            max_v.y = max(max_v.y, wv.y)
            max_v.z = max(max_v.z, wv.z)

    dims = max_v - min_v
    print(f"[PalaceLantern] Triangles: {tris}")
    print(f"[PalaceLantern] World BBox min={tuple(round(x, 4) for x in min_v)} max={tuple(round(x, 4) for x in max_v)}")
    print(f"[PalaceLantern] Dimensions (W x D x H): {dims.x:.4f}m x {dims.y:.4f}m x {dims.z:.4f}m")
    return root


def main() -> None:
    build_palace_lantern_scene()
    export_glb_53(OUTPUT_GLB)
    size_kb = os.path.getsize(OUTPUT_GLB) / 1024.0
    print(f"[PalaceLantern] Exported {OUTPUT_GLB} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
