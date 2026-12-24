"""
Procedural High-Detail Song-Dynasty Hollow Ice-Crackle Movable Wooden Window
(宋式冰裂纹 / 步步锦真正镂空可推开雕花木窗 — 秋 3-3《归阁·推窗入初雪》核心机关)
for 《影谷长卷》(Shadow Valley) — Blender 5.3.0 headless builder.

Outputs: assets/models/water_pavilion_window.glb
Specifications:
  - Grounded at Y = 0 in glTF Y-up (Blender Z = 0.000 m)
  - Overall dimensions: Width ~ 2.20 m, Height ~ 2.60 m
  - Triangle count budget: 6,000 ~ 25,000 triangles
  - Independent movable casement children: `WindowLeaf_Left`, `WindowLeaf_Right`
    with local pivots anchored strictly at their outer vertical wooden pivot pins (门枢),
    so Three.js simply sets `WindowLeaf_Left.rotation.y` / `WindowLeaf_Right.rotation.y`!
  - True 3D solid-modeled hollow Song Ice-Crackle (冰裂纹) + Bu-Bu-Jin (步步锦) lattice
    allowing real directional/point light rays to cast floral ice-lattice shadows!
"""

from __future__ import annotations
import os
import sys
import math
import random
from typing import Sequence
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
OUTPUT_GLB = os.path.join(PROJECT_ROOT, "assets", "models", "water_pavilion_window.glb")

# Key architectural coordinates (Blender Z-up; exported to glTF Y-up: X->X, Z->Y, -Y->Z)
LEAF_PIVOT_X = 0.708       # Outer vertical wooden pivot pin centerline X = +-0.708 m
LEAF_PIVOT_Z = 1.390       # Mid-height of movable casement leaf
LEAF_BOT_Z = 0.805
LEAF_TOP_Z = 1.975


def create_window_materials() -> dict[str, bpy.types.Material]:
    mats = {}
    # Warm aged Song cypress / nanmu structural timber (古朴老杉木/楠木窗框)
    mats["frame_wood"] = create_pbr_material(
        name="PavilionWood_AgedTimber",
        base_color=(0.205, 0.122, 0.074, 1.0),
        roughness=0.52,
        metallic=0.0,
        coat_weight=0.14,
        coat_roughness=0.36,
        procedural_grain="wood",
    )
    # Slightly richer oiled walnut/chestnut wood for movable leaves & ice-crackle lattice
    mats["leaf_wood"] = create_pbr_material(
        name="PavilionWood_CarvedLattice",
        base_color=(0.285, 0.162, 0.092, 1.0),
        roughness=0.44,
        metallic=0.0,
        coat_weight=0.22,
        coat_roughness=0.28,
        procedural_grain="wood",
    )
    # Darker joinery end-grain / exposed tenons & carved waist reliefs
    mats["dark_joinery"] = create_pbr_material(
        name="PavilionWood_TenonDark",
        base_color=(0.130, 0.075, 0.046, 1.0),
        roughness=0.56,
        metallic=0.0,
        procedural_grain="wood",
    )
    # Jiangnan weathered bluestone masonry sill & dwarf wall (江南青石矮槛)
    mats["bluestone"] = create_pbr_material(
        name="PavilionStone_Bluestone",
        base_color=(0.295, 0.315, 0.325, 1.0),
        roughness=0.74,
        metallic=0.0,
        procedural_grain="stone",
    )
    # Recessed lime-mortar & carved stone diaper core
    mats["stone_mortar"] = create_pbr_material(
        name="PavilionStone_Mortar",
        base_color=(0.195, 0.205, 0.212, 1.0),
        roughness=0.86,
        metallic=0.0,
        procedural_grain="stone",
    )
    # Song-dynasty dark ink-grey clay rain-eave tiles (宋式青灰小瓦)
    mats["eave_tile"] = create_pbr_material(
        name="PavilionTile_InkClay",
        base_color=(0.135, 0.145, 0.158, 1.0),
        roughness=0.54,
        metallic=0.03,
        coat_weight=0.12,
        coat_roughness=0.38,
    )
    # Patinated antique copper/bronze window latch & pull rings (精致铜质小窗扣)
    mats["copper_latch"] = create_pbr_material(
        name="PavilionBronze_Latch",
        base_color=(0.66, 0.47, 0.23, 1.0),
        roughness=0.32,
        metallic=0.88,
    )
    return mats


# ---------------------------------------------------------------------------
# 2D Half-Plane Convex Clipping & Lloyd-Relaxed Voronoi Ice-Crackle Generator
# ---------------------------------------------------------------------------

Poly2D = list[tuple[float, float]]


def clip_poly_halfplane(poly: Poly2D, nx: float, ny: float, c: float) -> Poly2D:
    """Keep points (x, y) where nx * x + ny * y <= c."""
    if not poly:
        return []
    out: Poly2D = []
    n = len(poly)
    for i in range(n):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % n]
        da = nx * ax + ny * ay - c
        db = nx * bx + ny * by - c
        if da <= 1e-9:
            out.append((ax, ay))
            if db > 1e-9:
                t = da / (da - db)
                out.append((ax + t * (bx - ax), ay + t * (by - ay)))
        elif db <= 1e-9:
            t = da / (da - db)
            out.append((ax + t * (bx - ax), ay + t * (by - ay)))
    return out


def poly_area_and_centroid(poly: Poly2D) -> tuple[float, tuple[float, float]]:
    if len(poly) < 3:
        return 0.0, (0.0, 0.0)
    a = 0.0
    cx = 0.0
    cy = 0.0
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        cross = x0 * y1 - x1 * y0
        a += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    a *= 0.5
    if abs(a) < 1e-10:
        mx = sum(p[0] for p in poly) / n
        my = sum(p[1] for p in poly) / n
        return 0.0, (mx, my)
    cx /= (6.0 * a)
    cy /= (6.0 * a)
    return abs(a), (cx, cy)


def ray_convex_poly_hit(
    ox: float,
    oy: float,
    dx: float,
    dy: float,
    poly: Poly2D,
) -> tuple[float, float]:
    """Intersect ray (ox, oy) + t*(dx, dy), t > 0, with boundary of convex polygon containing (ox, oy)."""
    best_t = 1e9
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        ex, ey = x1 - x0, y1 - y0
        denom = dx * ey - dy * ex
        if abs(denom) < 1e-12:
            continue
        rx, ry = x0 - ox, y0 - oy
        t = (rx * ey - ry * ex) / denom
        u = (rx * dy - ry * dx) / denom
        if t > 0.0 and -1e-6 <= u <= 1.0 + 1e-6:
            if t < best_t:
                best_t = t
    if best_t > 1e8:
        return (ox + dx * 0.01, oy + dy * 0.01)
    return (ox + best_t * dx, oy + best_t * dy)


def build_ice_crackle_bm(
    bm: bmesh.types.BMesh,
    u_min: float,
    u_max: float,
    v_min: float,
    v_max: float,
    y_center: float = 0.0,
    depth_outer: float = 0.016,
    depth_inner: float = 0.012,
    half_bar: float = 0.0040,
    seed: int = 3031,
    mirror_x: bool = False,
) -> None:
    """
    Generate true 3D solid-modeled hollow Song Ice-Crackle (宋代冰裂纹) lattice inside
    local leaf coordinates [u_min, u_max] x [v_min, v_max] with raised chamfered muntin spine!
    Zero booleans, 100% closed manifold hollow polygons.
    """
    w = u_max - u_min
    h = v_max - v_min
    base_rect: Poly2D = [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]

    # Seed initial structured-jitter grid (4 cols x 7 rows = 28 ice shards) then Lloyd-relax!
    rng = random.Random(seed)
    nx_grid, ny_grid = 4, 7
    seeds: list[tuple[float, float]] = []
    for iy in range(ny_grid):
        for ix in range(nx_grid):
            sx = (ix + 0.5 + rng.uniform(-0.32, 0.32)) * (w / nx_grid)
            sy = (iy + 0.5 + rng.uniform(-0.32, 0.32)) * (h / ny_grid)
            sx = max(0.035, min(w - 0.035, sx))
            sy = max(0.035, min(h - 0.035, sy))
            seeds.append((sx, sy))

    # 10 Lloyd relaxation iterations for natural Song carpenter polygonal balance (no thin slivers!)
    for _ in range(10):
        new_seeds: list[tuple[float, float]] = []
        for i, (si_x, si_y) in enumerate(seeds):
            cell = list(base_rect)
            for j, (sj_x, sj_y) in enumerate(seeds):
                if i == j:
                    continue
                vx, vy = sj_x - si_x, sj_y - si_y
                dist = math.hypot(vx, vy)
                if dist < 1e-8:
                    continue
                nx_h, ny_h = vx / dist, vy / dist
                mx, my = 0.5 * (si_x + sj_x), 0.5 * (si_y + sj_y)
                cell = clip_poly_halfplane(cell, nx_h, ny_h, nx_h * mx + ny_h * my)
                if not cell:
                    break
            _, cent = poly_area_and_centroid(cell)
            new_seeds.append(cent)
        seeds = new_seeds

    if mirror_x:
        seeds = [(w - sx, sy) for (sx, sy) in seeds]

    inset_border = half_bar * 1.15
    inset_rect: Poly2D = [
        (inset_border, inset_border),
        (w - inset_border, inset_border),
        (w - inset_border, h - inset_border),
        (inset_border, h - inset_border),
    ]

    yo = depth_outer * 0.5
    yi = depth_inner * 0.5

    for i, (si_x, si_y) in enumerate(seeds):
        cell_outer = list(base_rect)
        cell_inner = list(inset_rect)
        for j, (sj_x, sj_y) in enumerate(seeds):
            if i == j:
                continue
            vx, vy = sj_x - si_x, sj_y - si_y
            dist = math.hypot(vx, vy)
            if dist < 1e-8:
                continue
            nx_h, ny_h = vx / dist, vy / dist
            mx, my = 0.5 * (si_x + sj_x), 0.5 * (si_y + sj_y)
            c_val = nx_h * mx + ny_h * my
            cell_outer = clip_poly_halfplane(cell_outer, nx_h, ny_h, c_val)
            cell_inner = clip_poly_halfplane(cell_inner, nx_h, ny_h, c_val - half_bar)

        area_in, (ox, oy) = poly_area_and_centroid(cell_inner)
        if len(cell_outer) < 3 or len(cell_inner) < 3 or area_in < 1e-6:
            continue

        # Collect sorted ray angles from hole centroid (ox, oy) through all outer & inner vertices
        angles: list[float] = []
        for px, py in cell_outer + cell_inner:
            ang = math.atan2(py - oy, px - ox)
            angles.append(ang)
        angles.sort()

        # Deduplicate nearly identical ray angles
        uniq_angles: list[float] = []
        for ang in angles:
            if not uniq_angles or abs(ang - uniq_angles[-1]) > 1e-3:
                uniq_angles.append(ang)
        if len(uniq_angles) >= 2 and (2.0 * math.pi - (uniq_angles[-1] - uniq_angles[0])) <= 1e-3:
            uniq_angles.pop()

        m = len(uniq_angles)
        if m < 3:
            continue

        front_out = []
        front_in = []
        back_out = []
        back_in = []

        for ang in uniq_angles:
            dx, dy = math.cos(ang), math.sin(ang)
            po_x, po_y = ray_convex_poly_hit(ox, oy, dx, dy, cell_outer)
            pi_x, pi_y = ray_convex_poly_hit(ox, oy, dx, dy, cell_inner)

            uo, vo = u_min + po_x, v_min + po_y
            ui, vi = u_min + pi_x, v_min + pi_y

            front_out.append(bm.verts.new((uo, y_center - yo, vo)))
            front_in.append(bm.verts.new((ui, y_center - yi, vi)))
            back_out.append(bm.verts.new((uo, y_center + yo, vo)))
            back_in.append(bm.verts.new((ui, y_center + yi, vi)))

        for k in range(m):
            kn = (k + 1) % m
            # Front chamfered face (-Y normal)
            bm.faces.new((front_out[k], front_out[kn], front_in[kn], front_in[k]))
            # Back chamfered face (+Y normal)
            bm.faces.new((back_in[k], back_in[kn], back_out[kn], back_out[k]))
            # Inner hollow opening wall (facing toward hole centroid!)
            bm.faces.new((front_in[k], front_in[kn], back_in[kn], back_in[k]))

    # Cap the 4 outer boundary edges of the ice-crackle block so perimeter is completely sealed
    c00f = bm.verts.new((u_min, y_center - yo, v_min))
    c10f = bm.verts.new((u_max, y_center - yo, v_min))
    c11f = bm.verts.new((u_max, y_center - yo, v_max))
    c01f = bm.verts.new((u_min, y_center - yo, v_max))
    c00b = bm.verts.new((u_min, y_center + yo, v_min))
    c10b = bm.verts.new((u_max, y_center + yo, v_min))
    c11b = bm.verts.new((u_max, y_center + yo, v_max))
    c01b = bm.verts.new((u_min, y_center + yo, v_max))
    bm.faces.new((c00f, c00b, c10b, c10f))
    bm.faces.new((c10f, c10b, c11b, c11f))
    bm.faces.new((c11f, c11b, c01b, c01f))
    bm.faces.new((c01f, c01b, c00b, c00f))

    # Weld shared boundary vertices across adjacent ice-crackle bars
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)


def build_bluestone_dwarf_wall(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Coursed Song-style Jiangnan bluestone half-wall dwarf sill (底部石砌半墙矮槛).
    Grounded strictly at Z = 0.000 m (glTF Y = 0.000 m), height 0.000 -> 0.720 m, width 2.12 m.
    """
    bm = bmesh.new()

    def tag_from(start_idx: int, mat_idx: int):
        bm.faces.ensure_lookup_table()
        for f in bm.faces[start_idx:]:
            f.material_index = mat_idx

    # Slot 0: bluestone, Slot 1: stone_mortar
    # 1. Ground base plinth (压阑台基石: Z = 0.000 -> 0.120 m, bottom strictly at Z = 0.000!)
    f0 = len(bm.faces)
    add_box_bm(bm, center=(0.0, 0.0, 0.060), size=(2.12, 0.42, 0.120), bevel_width=0.008, bevel_segments=1)
    # Force exact bottom Z = 0.0000 after bevel so ground contact is mathematically 0.0000 m
    for v in bm.verts:
        if v.co.z < 0.0001:
            v.co.z = 0.0

    # Inner recessed mortar core behind ashlar blocks (Z = 0.120 -> 0.635 m)
    f_m = len(bm.faces)
    add_box_bm(bm, center=(0.0, 0.0, 0.3775), size=(1.94, 0.30, 0.515), bevel_width=0.0)
    tag_from(f_m, 1)

    # 2. 4 Staggered Running-Bond Courses of Beveled Bluestone Blocks (错缝青石砌块)
    f_b = len(bm.faces)
    course_z = [(0.120, 0.248), (0.248, 0.376), (0.376, 0.504), (0.504, 0.632)]
    wall_w = 1.98
    for ci, (z0, z1) in enumerate(course_z):
        zc = 0.5 * (z0 + z1)
        hz = (z1 - z0) - 0.006  # 6 mm mortar joint
        # Stagger joints between even and odd stone courses
        splits = [-0.99, -0.52, 0.0, 0.52, 0.99] if (ci % 2 == 0) else [-0.99, -0.68, -0.22, 0.24, 0.70, 0.99]
        for bi in range(len(splits) - 1):
            xa, xb = splits[bi], splits[bi + 1]
            xc = 0.5 * (xa + xb)
            wx = (xb - xa) - 0.006
            add_box_bm(bm, center=(xc, 0.0, zc), size=(wx, 0.335, hz), bevel_width=0.006, bevel_segments=1)

    # Corner stone pilasters (青石抱角蜀柱) & Song carved waist apron molding frame
    for sx in (-1.0, 1.0):
        add_box_bm(bm, center=(sx * 0.955, 0.0, 0.376), size=(0.095, 0.358, 0.512), bevel_width=0.007, bevel_segments=1)

    # 3. Overhanging Carved Bluestone Drip Sill (挑出青石窗台槛石: Z = 0.632 -> 0.720 m)
    add_box_bm(bm, center=(0.0, 0.0, 0.676), size=(2.08, 0.43, 0.088), bevel_width=0.009, bevel_segments=1)
    # Decorative drip molding lip under stone sill
    add_box_bm(bm, center=(0.0, 0.0, 0.626), size=(2.02, 0.385, 0.024), bevel_width=0.004, bevel_segments=1)
    tag_from(f_b, 0)

    stone_obj = new_mesh_object(
        "WindowBase_BluestoneWall",
        bm,
        material=mats["bluestone"],
        parent=parent,
        smooth_angle_deg=38.0,
    )
    stone_obj.data.materials.append(mats["stone_mortar"])
    return stone_obj


def build_mortise_tenon_frame_and_eave(
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """
    Build:
      1) Song mortise-and-tenon wooden window frame (古朴榫卯木窗框: side columns, protruding
         through-tenons with locking pegs, lower/middle/upper sills, wooden pivot sockets 门臼,
         hollow Bu-Bu-Jin transom frieze 横披亮子, carved sparrow braces 雀替, and eave rafters).
      2) Gently upturned Song clay-tile rain eave (微翘雨檐小瓦: concave pan tiles + barrel tiles
         + round lotus 瓦当 end caps + upturned ridge scrolls reaching Width = 2.20 m, Height = 2.60 m).
    """
    bm_wood = bmesh.new()
    bm_tiles = bmesh.new()

    def tag_wood(start_idx: int, mat_idx: int):
        bm_wood.faces.ensure_lookup_table()
        for f in bm_wood.faces[start_idx:]:
            f.material_index = mat_idx

    # Wood slots: 0 = frame_wood, 1 = dark_joinery, 2 = leaf_wood
    # 1. Main Side Columns (抹角方柱: X = +-0.805 m) & Outer Jamb Posts (X = +-0.935 m)
    f0 = len(bm_wood.faces)
    for sx in (-1.0, 1.0):
        # Main heavy mortised frame column
        add_box_bm(bm_wood, center=(sx * 0.805, 0.0, 1.495), size=(0.115, 0.165, 1.550), bevel_width=0.014, bevel_segments=1)
        # Outer wall jamb post & carved flank panel
        add_box_bm(bm_wood, center=(sx * 0.935, 0.0, 1.495), size=(0.085, 0.140, 1.550), bevel_width=0.010, bevel_segments=1)
        # Flank recessed wood board between inner & outer column
        add_box_bm(bm_wood, center=(sx * 0.875, 0.0, 1.495), size=(0.055, 0.055, 1.490), bevel_width=0.0)

    # 2. Horizontal Sills & Lintels (下窗槛、中槛连楹枋、上额枋)
    # Lower wooden sill resting on bluestone sill (Z = 0.720 -> 0.800 m)
    add_box_bm(bm_wood, center=(0.0, 0.0, 0.760), size=(1.74, 0.175, 0.080), bevel_width=0.008, bevel_segments=1)
    # Middle transom sill above movable casement leaves (Z = 1.980 -> 2.045 m)
    add_box_bm(bm_wood, center=(0.0, 0.0, 2.0125), size=(1.72, 0.155, 0.065), bevel_width=0.007, bevel_segments=1)
    # Upper main lintel beam (上额枋: Z = 2.185 -> 2.275 m)
    add_box_bm(bm_wood, center=(0.0, 0.0, 2.230), size=(1.98, 0.180, 0.090), bevel_width=0.009, bevel_segments=1)

    # 3. Wooden Pivot Socket Blocks (上下门臼与连楹: holding the outer vertical pivot pins at X = +-0.708!)
    for sx in (-1.0, 1.0):
        px = sx * LEAF_PIVOT_X
        # Bottom & top protruding mortised socket blocks with turned cup collar
        add_box_bm(bm_wood, center=(px - sx * 0.015, 0.0, 0.788), size=(0.085, 0.105, 0.036), bevel_width=0.005, bevel_segments=1)
        add_box_bm(bm_wood, center=(px - sx * 0.015, 0.0, 1.992), size=(0.085, 0.105, 0.036), bevel_width=0.005, bevel_segments=1)

    # 4. Carved Song Sparrow-Braces (雀替云托) & Cantilever Brackets (挑檐撑拱)
    for sx in (-1.0, 1.0):
        # Carved stepped Que-Ti under middle/upper lintel
        add_box_bm(bm_wood, center=(sx * 0.695, 0.0, 1.955), size=(0.105, 0.042, 0.048), bevel_width=0.008, bevel_segments=1)
        add_box_bm(bm_wood, center=(sx * 0.720, 0.0, 1.922), size=(0.055, 0.038, 0.038), bevel_width=0.006, bevel_segments=1)
        # Forward & backward eave cantilever bracket arms (挑檐斗拱昂臂) supporting the rain eave!
        for sy in (-1.0, 1.0):
            arm_len = 0.23 if sy < 0 else 0.16
            add_prism_between(
                bm_wood,
                Vector((sx * 0.805, sy * 0.06, 2.13)),
                Vector((sx * 0.805, sy * (0.06 + arm_len), 2.27)),
                width=0.062,
                depth=0.054,
                up_hint=Vector((0.0, 0.0, 1.0)),
                bevel_width=0.006,
            )
            # Dou-block (升斗) atop cantilever arm
            add_box_bm(
                bm_wood,
                center=(sx * 0.805, sy * (0.06 + arm_len * 0.88), 2.275),
                size=(0.092, 0.092, 0.048),
                bevel_width=0.005,
                bevel_segments=1,
            )
    tag_wood(f0, 0)

    # 5. Exposed Protruding Through-Tenons & Wedge Pins (出头透榫 + 楔钉销) -> Slot 1 (dark_joinery)
    f1 = len(bm_wood.faces)
    for sx in (-1.0, 1.0):
        for z_tenon in (0.760, 2.0125, 2.230):
            # Protruding tenon head sticking out past outer jamb post
            add_box_bm(bm_wood, center=(sx * 1.002, 0.0, z_tenon), size=(0.056, 0.078, 0.046), bevel_width=0.006, bevel_segments=1)
            # Vertical tapered wooden locking peg (榫销楔钉)
            add_box_bm(bm_wood, center=(sx * 1.012, 0.0, z_tenon), size=(0.014, 0.018, 0.076), bevel_width=0.002, bevel_segments=1)
    tag_wood(f1, 1)

    # 6. Upper Hollow Transom Frieze (横披亮子镂空步步锦格栅: Z = 2.045 -> 2.185 m, X in [-0.745, +0.745]) -> Slot 2
    f2 = len(bm_wood.faces)
    zt_bot, zt_top = 2.045, 2.185
    zt_mid = 0.5 * (zt_bot + zt_top)
    # Center vertical mullion in transom + symmetrical Song Bu-Bu-Jin stepped transom fretwork
    for x_post in (-0.740, -0.370, 0.0, 0.370, 0.740):
        add_box_bm(bm_wood, center=(x_post, 0.0, zt_mid), size=(0.016, 0.024, 0.140), bevel_width=0.0)
    for bay_cx in (-0.555, -0.185, 0.185, 0.555):
        # Stepped brocade hollow frame inside each of the 4 transom bays
        add_box_bm(bm_wood, center=(bay_cx, 0.0, zt_mid + 0.032), size=(0.240, 0.018, 0.011), bevel_width=0.0)
        add_box_bm(bm_wood, center=(bay_cx, 0.0, zt_mid - 0.032), size=(0.240, 0.018, 0.011), bevel_width=0.0)
        add_box_bm(bm_wood, center=(bay_cx - 0.115, 0.0, zt_mid), size=(0.011, 0.018, 0.075), bevel_width=0.0)
        add_box_bm(bm_wood, center=(bay_cx + 0.115, 0.0, zt_mid), size=(0.011, 0.018, 0.075), bevel_width=0.0)
        for sx in (-1.0, 1.0):
            add_box_bm(bm_wood, center=(bay_cx + sx * 0.145, 0.0, zt_mid), size=(0.068, 0.018, 0.011), bevel_width=0.0)
        for sz in (-1.0, 1.0):
            add_box_bm(bm_wood, center=(bay_cx, 0.0, zt_mid + sz * 0.052), size=(0.011, 0.018, 0.038), bevel_width=0.0)
    tag_wood(f2, 2)

    # 7. Rain-Eave Wooden Purlins & 15 Exposed Rafters (微翘披檐檩条与檐椽: Width = 2.20 m!) -> Slot 0
    f3 = len(bm_wood.faces)

    def eave_lift_x(x_val: float) -> float:
        """Classical Song corner rise (生起与起翘) across X in [-1.10, +1.10] m."""
        u = min(1.0, abs(x_val) / 1.10)
        return 0.062 * (u ** 2.6)

    def roof_deck_pt(x_val: float, s_slope: float, side_y: float) -> Vector:
        """
        Evaluate curved Song eave surface:
          side_y = -1.0 (front primary rain eave projecting to Y = -0.34 m -> glTF +Z = +0.34 m)
          side_y = +1.0 (shorter rear counter-eave projecting to Y = +0.21 m -> glTF -Z = -0.21 m)
          s_slope in [0, 1] (0 at ridge crest, 1 at outer drip edge)
        """
        reach = 0.345 if side_y < 0 else 0.215
        drop = 0.235 if side_y < 0 else 0.175
        y = side_y * reach * s_slope
        # Concave Song roof curve (反宇弧度)
        sag = 1.0 - ((1.0 - s_slope) ** 1.52)
        tip_flare = 0.016 * (s_slope ** 3.2)
        z = 2.505 - drop * sag + tip_flare + eave_lift_x(x_val) * (0.35 + 0.65 * s_slope)
        return Vector((x_val, y, z))

    # Ridge purlin & front/back eave purlins
    add_box_bm(bm_wood, center=(0.0, 0.0, 2.455), size=(2.06, 0.085, 0.085), bevel_width=0.008, bevel_segments=1)
    add_box_bm(bm_wood, center=(0.0, -0.22, 2.305), size=(2.08, 0.065, 0.065), bevel_width=0.006, bevel_segments=1)
    add_box_bm(bm_wood, center=(0.0,  0.14, 2.335), size=(2.06, 0.058, 0.058), bevel_width=0.006, bevel_segments=1)

    # 15 Exposed Rafters (椽子) front and back
    n_rafters = 15
    for ir in range(n_rafters):
        rx = -1.02 + (2.04 * ir) / (n_rafters - 1)
        for side_y in (-1.0, 1.0):
            p_top = roof_deck_pt(rx, 0.06, side_y) - Vector((0.0, 0.0, 0.022))
            p_end = roof_deck_pt(rx, 0.98, side_y) - Vector((0.0, 0.0, 0.022))
            add_prism_between(bm_wood, p_top, p_end, width=0.030, depth=0.032, up_hint=Vector((1.0, 0.0, 0.0)))
    tag_wood(f3, 0)

    # 8. Song Clay-Tile Rain Eave (微翘雨檐小瓦: 板瓦 + 筒瓦 + 莲纹瓦当 + 翘角正脊)
    # Exact outer eave span X in [-1.100, +1.100] -> Width = 2.200 m; ridge finial Z = 2.600 m!
    nx_roof = 17
    ns_roof = 7
    deck_thick = 0.016

    for side_y in (-1.0, 1.0):
        top_g = []
        bot_g = []
        for ix in range(nx_roof):
            xv = -1.100 + (2.200 * ix) / (nx_roof - 1)
            rt = []
            rb = []
            for is_ in range(ns_roof):
                sv = is_ / (ns_roof - 1)
                pt = roof_deck_pt(xv, sv, side_y)
                # Concave pan-tile valley wave across the 16 tile bays
                pan_dip = -0.007 * abs(math.sin(14.0 * math.pi * (ix / (nx_roof - 1))))
                rt.append(bm_tiles.verts.new(pt + Vector((0.0, 0.0, pan_dip))))
                rb.append(bm_tiles.verts.new(pt - Vector((0.0, 0.0, deck_thick))))
            top_g.append(rt)
            bot_g.append(rb)

        for ix in range(nx_roof - 1):
            for is_ in range(ns_roof - 1):
                if side_y < 0:
                    bm_tiles.faces.new((top_g[ix][is_], top_g[ix + 1][is_], top_g[ix + 1][is_ + 1], top_g[ix][is_ + 1]))
                    bm_tiles.faces.new((bot_g[ix][is_], bot_g[ix][is_ + 1], bot_g[ix + 1][is_ + 1], bot_g[ix + 1][is_]))
                else:
                    bm_tiles.faces.new((top_g[ix][is_], top_g[ix][is_ + 1], top_g[ix + 1][is_ + 1], top_g[ix + 1][is_]))
                    bm_tiles.faces.new((bot_g[ix][is_], bot_g[ix + 1][is_], bot_g[ix + 1][is_ + 1], bot_g[ix][is_ + 1]))
            # Drip edge & ridge edge caps
            if side_y < 0:
                bm_tiles.faces.new((top_g[ix][-1], top_g[ix + 1][-1], bot_g[ix + 1][-1], bot_g[ix][-1]))
                bm_tiles.faces.new((top_g[ix][0], bot_g[ix][0], bot_g[ix + 1][0], top_g[ix + 1][0]))
            else:
                bm_tiles.faces.new((top_g[ix][-1], bot_g[ix][-1], bot_g[ix + 1][-1], top_g[ix + 1][-1]))
                bm_tiles.faces.new((top_g[ix][0], top_g[ix + 1][0], bot_g[ix + 1][0], bot_g[ix][0]))

        for is_ in range(ns_roof - 1):
            if side_y < 0:
                bm_tiles.faces.new((top_g[0][is_], top_g[0][is_ + 1], bot_g[0][is_ + 1], bot_g[0][is_]))
                bm_tiles.faces.new((top_g[-1][is_], bot_g[-1][is_], bot_g[-1][is_ + 1], top_g[-1][is_ + 1]))
            else:
                bm_tiles.faces.new((top_g[0][is_], bot_g[0][is_], bot_g[0][is_ + 1], top_g[0][is_ + 1]))
                bm_tiles.faces.new((top_g[-1][is_], top_g[-1][is_ + 1], bot_g[-1][is_ + 1], bot_g[-1][is_]))

        # 15 Raised Song Barrel-Tile Rows (筒瓦垄 + 檐口圆瓦当)
        n_barrels = 15
        for ib in range(n_barrels):
            bx = -1.035 + (2.070 * ib) / (n_barrels - 1)
            b_pts = []
            b_rads = []
            for is_ in range(6):
                sv = 0.04 + 0.96 * (is_ / 5.0)
                pt = roof_deck_pt(bx, sv, side_y) + Vector((0.0, 0.0, 0.014))
                b_pts.append(pt)
                b_rads.append(0.022 if is_ < 5 else 0.026)  # Flared round Wa-Dang cap at drip edge!
            add_tube_along_curve_bm(bm_tiles, b_pts, radii=b_rads, sides=7, closed_loop=False, cap_ends=True)

    # Top Arched Song Main Ridge & Upturned End Scroll Finials (正脊筒与微翘吻兽: Z_max = 2.600 m!)
    ridge_pts = []
    ridge_rads = []
    n_rg = 19
    for i in range(n_rg):
        t = (i / (n_rg - 1)) * 2.0 - 1.0  # -1 .. +1
        xv = 1.095 * t
        upturn = 0.058 * (abs(t) ** 3.0)
        zv = 2.516 + eave_lift_x(xv) * 0.42 + upturn
        ridge_pts.append(Vector((xv, 0.0, min(2.570, zv))))
        ridge_rads.append(0.030 * (1.0 + 0.22 * (abs(t) ** 4.0)))
    add_tube_along_curve_bm(bm_tiles, ridge_pts, radii=ridge_rads, sides=8, closed_loop=False, cap_ends=True)

    # Ensure top of upturned end finials touches Z = 2.600 m cleanly
    for sx in (-1.0, 1.0):
        finial_pts = [
            Vector((sx * 1.03, 0.0, 2.535)),
            Vector((sx * 1.075, 0.0, 2.565)),
            Vector((sx * 1.095, 0.0, 2.592)),
        ]
        add_tube_along_curve_bm(bm_tiles, finial_pts, radii=[0.024, 0.018, 0.008], sides=7, closed_loop=False, cap_ends=True)

    wood_obj = new_mesh_object(
        "WindowFrame_MortiseTimber",
        bm_wood,
        material=mats["frame_wood"],
        parent=parent,
        smooth_angle_deg=40.0,
    )
    wood_obj.data.materials.append(mats["dark_joinery"])
    wood_obj.data.materials.append(mats["leaf_wood"])

    tile_obj = new_mesh_object(
        "WindowEave_SongTiles",
        bm_tiles,
        material=mats["eave_tile"],
        parent=parent,
        smooth_angle_deg=46.0,
    )
    return wood_obj, tile_obj


def build_movable_window_leaf(
    name: str,
    side_sign: float,
    parent: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """
    Build one independent movable casement window leaf (`WindowLeaf_Left` or `WindowLeaf_Right`):
      - Object origin / pivot strictly at (side_sign * LEAF_PIVOT_X, 0.0, LEAF_PIVOT_Z)!
      - Outer vertical wooden pivot stile with cylindrical top & bottom pivot pins (转轴门枢)
        aligned along local X = 0, Y = 0 so Three.js `leaf.rotation.y` rotates cleanly!
      - Lower carved Song waist apron panel (裙板/绦环板)
      - Main tall hollow lattice panel combining a `步步锦` stepped brocade outer gallery
        around a 28-shard Lloyd-relaxed true 3D hollow Song `冰裂纹` (ice-crackle) core!
      - Exquisite copper rosette plate, pull ring & hook/catch latch (精致铜质小窗扣)!
    """
    bm = bmesh.new()

    def tag_from(start_idx: int, mat_idx: int):
        bm.faces.ensure_lookup_table()
        for f in bm.faces[start_idx:]:
            f.material_index = mat_idx

    # Local coordinates relative to pivot (side_sign * 0.708, 0.0, 1.390):
    # Inward direction toward window center (X = 0) is `-side_sign`!
    # Leaf spans from outer pivot edge `x_hinge = 0.0` inward to meeting stile `x_meet = -side_sign * 0.705`
    in_dir = -side_sign
    leaf_w = 0.705
    half_h = (LEAF_TOP_Z - LEAF_BOT_Z) * 0.5  # 0.585 m (total leaf height = 1.170 m)
    frame_thick = 0.042

    def u_to_x(u: float) -> float:
        """Map u in [0 (outer pivot centerline), leaf_w (center meeting edge)] -> local X."""
        return in_dir * u

    def box_leaf(u0: float, u1: float, z0: float, z1: float, depth_y: float, y_off: float = 0.0, bev: float = 0.0):
        uc = 0.5 * (u0 + u1)
        wu = abs(u1 - u0)
        zc = 0.5 * (z0 + z1)
        hz = abs(z1 - z0)
        add_box_bm(
            bm,
            center=(u_to_x(uc), y_off, zc),
            size=(wu, depth_y, hz),
            bevel_width=bev,
            bevel_segments=1,
        )

    # Slot 0: leaf_wood, Slot 1: dark_joinery, Slot 2: copper_latch
    f0 = len(bm.faces)

    # 1. Outer Rounded Pivot Stile + Cylindrical Top & Bottom Pivot Pins (外侧转轴门枢: exact X=0, Y=0!)
    pivot_pin_prof = [
        (0.000, -half_h - 0.032),
        (0.015, -half_h - 0.030),
        (0.016, -half_h + 0.002),
        (0.022, -half_h + 0.004),
        (0.022,  half_h - 0.004),
        (0.016,  half_h - 0.002),
        (0.015,  half_h + 0.030),
        (0.000,  half_h + 0.032),
    ]
    add_lathe_bm(bm, pivot_pin_prof, segments=14, center=(0.0, 0.0, 0.0))

    # Outer frame stile body (u: 0.000 -> 0.052)
    box_leaf(0.000, 0.052, -half_h, half_h, frame_thick, bev=0.004)
    # Inner meeting stile body (中缝边挺, u: leaf_w - 0.052 -> leaf_w) + overlapping rabbet bead (搭口压条)
    box_leaf(leaf_w - 0.052, leaf_w, -half_h, half_h, frame_thick, bev=0.004)
    rabbet_y = -0.011 if side_sign > 0 else 0.011
    box_leaf(leaf_w - 0.006, leaf_w + 0.005, -half_h + 0.01, half_h - 0.01, 0.016, y_off=rabbet_y, bev=0.002)

    # Top rail, bottom rail & lower waist divider rail (上下抹头与腰枋)
    z_waist_top = -half_h + 0.245
    box_leaf(0.048, leaf_w - 0.048,  half_h - 0.052,  half_h, frame_thick, bev=0.004)
    box_leaf(0.048, leaf_w - 0.048, -half_h, -half_h + 0.056, frame_thick, bev=0.004)
    box_leaf(0.048, leaf_w - 0.048, z_waist_top - 0.038, z_waist_top, frame_thick, bev=0.004)

    # 2. Lower Carved Waist Apron Panel (宋式起线海棠角裙板: z in [-half_h + 0.056, z_waist_top - 0.038])
    zw0 = -half_h + 0.054
    zw1 = z_waist_top - 0.036
    # Raised molded perimeter bead inside waist panel
    box_leaf(0.052, leaf_w - 0.052, zw0, zw1, 0.016, bev=0.0)
    # Central raised carved lozenge tablet (浮雕海棠绦环心)
    box_leaf(0.115, leaf_w - 0.115, zw0 + 0.032, zw1 - 0.032, 0.025, bev=0.005)

    # 3. Main Tall Open Lattice Zone: u in [0.052, 0.653] (width 0.601 m), z in [z_waist_top, half_h - 0.052] (height 0.888 m)
    lu0, lu1 = 0.052, leaf_w - 0.052
    lz0, lz1 = z_waist_top, half_h - 0.052
    border_g = 0.064  # Outer `步步锦` stepped brocade gallery width around central ice-crackle core!

    iu0, iu1 = lu0 + border_g, lu1 - border_g
    iz0, iz1 = lz0 + border_g, lz1 - border_g
    bar_depth = 0.020
    bar_thick = 0.010

    # Inner sub-frame enclosing the central Song Ice-Crackle panel
    box_leaf(iu0 - 0.005, iu1 + 0.005, iz0 - 0.005, iz0 + 0.005, bar_depth)
    box_leaf(iu0 - 0.005, iu1 + 0.005, iz1 - 0.005, iz1 + 0.005, bar_depth)
    box_leaf(iu0 - 0.005, iu0 + 0.005, iz0 - 0.005, iz1 + 0.005, bar_depth)
    box_leaf(iu1 - 0.005, iu1 + 0.005, iz0 - 0.005, iz1 + 0.005, bar_depth)

    # Authentic `步步锦` (Stepped Brocade) orthogonal hollow fret bars in the 64 mm perimeter gallery!
    um = 0.5 * (lu0 + lu1)
    zm = 0.5 * (lz0 + lz1)
    # Cardinal cross muntins across gallery
    box_leaf(um - 0.005, um + 0.005, lz0, iz0, bar_depth)
    box_leaf(um - 0.005, um + 0.005, iz1, lz1, bar_depth)
    box_leaf(lu0, iu0, zm - 0.005, zm + 0.005, bar_depth)
    box_leaf(iu1, lu1, zm - 0.005, zm + 0.005, bar_depth)

    # 4 Corner Stepped Bu-Bu-Jin Hooks + Mid-Side Stepped Tees (真正镂空步步锦拐子纹)
    for is_right in (False, True):
        u_out = lu1 if is_right else lu0
        u_in = iu1 if is_right else iu0
        u_mid_g = 0.5 * (u_out + u_in)
        s_u = -1.0 if is_right else 1.0
        # Two intermediate horizontal rungs on left/right gallery
        for z_off in (-0.21, 0.21):
            box_leaf(min(u_out, u_in), max(u_out, u_in), zm + z_off - 0.0045, zm + z_off + 0.0045, bar_depth * 0.92)
            # Stepped vertical short fret bar (步步锦错步短棂)
            box_leaf(
                u_mid_g - 0.0045,
                u_mid_g + 0.0045,
                zm + z_off,
                zm + z_off + (0.085 if z_off < 0 else -0.085),
                bar_depth * 0.92,
            )

        for is_top in (False, True):
            z_out = lz1 if is_top else lz0
            z_in = iz1 if is_top else iz0
            z_mid_g = 0.5 * (z_out + z_in)
            s_z = -1.0 if is_top else 1.0
            # Corner L-hook inside each corner square of the gallery
            u_corner_step = u_out + s_u * 0.135
            z_corner_step = z_out + s_z * 0.145
            box_leaf(min(u_mid_g, u_corner_step), max(u_mid_g, u_corner_step), z_mid_g - 0.0045, z_mid_g + 0.0045, bar_depth * 0.92)
            box_leaf(u_mid_g - 0.0045, u_mid_g + 0.0045, min(z_mid_g, z_corner_step), max(z_mid_g, z_corner_step), bar_depth * 0.92)
            box_leaf(u_corner_step - 0.0045, u_corner_step + 0.0045, min(z_out, z_in), max(z_out, z_in), bar_depth * 0.92)
            box_leaf(min(u_out, u_in), max(u_out, u_in), z_corner_step - 0.0045, z_corner_step + 0.0045, bar_depth * 0.92)

    # 4. Central True 3D Hollow Song Ice-Crackle Lattice (宋代冰裂纹镂空格心)!
    x_a, x_b = u_to_x(iu0), u_to_x(iu1)
    xmin_ice, xmax_ice = min(x_a, x_b), max(x_a, x_b)
    build_ice_crackle_bm(
        bm,
        u_min=xmin_ice,
        u_max=xmax_ice,
        v_min=iz0,
        v_max=iz1,
        y_center=0.0,
        depth_outer=0.018,
        depth_inner=0.013,
        half_bar=0.0042,
        seed=3031,
        mirror_x=(side_sign > 0),  # Book-matched left/right Song master carpentry!
    )
    tag_from(f0, 0)

    # 5. Dark recessed waist panel accent groove -> Slot 1
    f1 = len(bm.faces)
    box_leaf(0.095, leaf_w - 0.095, zw0 + 0.018, zw1 - 0.018, 0.019, bev=0.0)
    tag_from(f1, 1)

    # 6. Exquisite Copper Window Latch & Ring Pulls (精致铜质小窗扣: Front & Back!) -> Slot 2
    f2 = len(bm.faces)
    u_latch = leaf_w - 0.028
    xl = u_to_x(u_latch)
    zl = 0.015  # Right near comfortable hand height (~1.405 m world Z)

    for sy in (-1.0, 1.0):
        yf = sy * (frame_thick * 0.5 + 0.002)
        # Sculpted hexagonal bronze rosette escutcheon plate (六角海棠铜垫花片)
        add_box_bm(bm, center=(xl, yf, zl), size=(0.032, 0.004, 0.072), bevel_width=0.005, bevel_segments=1)
        # Small bronze eye stud
        add_box_bm(bm, center=(xl, yf + sy * 0.005, zl - 0.014), size=(0.009, 0.010, 0.009), bevel_width=0.002, bevel_segments=1)

        # Delicate hanging copper pull-ring (小铜拉环)
        ring_pts = []
        n_rp = 16
        r_pull = 0.0135
        for i in range(n_rp):
            a = (2.0 * math.pi * i) / n_rp
            ring_pts.append(Vector((xl + r_pull * math.cos(a), yf + sy * 0.009, zl - 0.014 - r_pull + r_pull * math.sin(a))))
        add_tube_along_curve_bm(bm, ring_pts, radii=0.0022, sides=7, closed_loop=True, cap_ends=False)

        # Central bronze hook latch bridging from Right leaf to Left leaf catch staple!
        if side_sign > 0:
            # Pivoted curved Song copper hook latch (铜风钩/搭扣钩) on Right leaf
            hook_pts = [
                Vector((xl, yf + sy * 0.006, zl + 0.016)),
                Vector((xl - 0.016, yf + sy * 0.010, zl + 0.021)),
                Vector((xl - 0.036, yf + sy * 0.010, zl + 0.018)),
                Vector((xl - 0.046, yf + sy * 0.007, zl + 0.008)),
            ]
            add_tube_along_curve_bm(bm, hook_pts, radii=[0.0032, 0.0028, 0.0026, 0.0020], sides=7, closed_loop=False, cap_ends=True)
        else:
            # Raised copper catch staple loop (铜扣鼻) on Left leaf
            staple_pts = [
                Vector((xl, yf + sy * 0.002, zl + 0.022)),
                Vector((xl, yf + sy * 0.013, zl + 0.019)),
                Vector((xl, yf + sy * 0.013, zl + 0.009)),
                Vector((xl, yf + sy * 0.002, zl + 0.006)),
            ]
            add_tube_along_curve_bm(bm, staple_pts, radii=0.0024, sides=6, closed_loop=False, cap_ends=True)

    tag_from(f2, 2)

    leaf_obj = new_mesh_object(
        name,
        bm,
        material=mats["leaf_wood"],
        parent=parent,
        location=(side_sign * LEAF_PIVOT_X, 0.0, LEAF_PIVOT_Z),
        smooth_angle_deg=38.0,
    )
    leaf_obj.data.materials.append(mats["dark_joinery"])
    leaf_obj.data.materials.append(mats["copper_latch"])
    return leaf_obj


def build_water_pavilion_window_scene() -> bpy.types.Object:
    scene = reset_clean_scene()
    mats = create_window_materials()

    root = bpy.data.objects.new("WaterPavilionWindow_Root", None)
    root.location = (0.0, 0.0, 0.0)
    scene.collection.objects.link(root)

    stone = build_bluestone_dwarf_wall(root, mats)
    wood_frame, roof_tiles = build_mortise_tenon_frame_and_eave(root, mats)
    leaf_left = build_movable_window_leaf("WindowLeaf_Left", -1.0, root, mats)
    leaf_right = build_movable_window_leaf("WindowLeaf_Right", +1.0, root, mats)

    mesh_objs = [stone, wood_frame, roof_tiles, leaf_left, leaf_right]
    generate_box_uvs_all(mesh_objs, scale=1.5)

    bpy.context.view_layer.update()
    tris = count_scene_triangles(mesh_objs)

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
    print(f"[WaterPavilionWindow] Triangles: {tris}")
    print(f"[WaterPavilionWindow] World BBox min={tuple(round(x, 4) for x in min_v)} max={tuple(round(x, 4) for x in max_v)}")
    print(f"[WaterPavilionWindow] Dimensions (W x D x H): {dims.x:.4f}m x {dims.y:.4f}m x {dims.z:.4f}m")
    return root


def main() -> None:
    build_water_pavilion_window_scene()
    export_glb_53(OUTPUT_GLB)
    size_kb = os.path.getsize(OUTPUT_GLB) / 1024.0
    print(f"[WaterPavilionWindow] Exported {OUTPUT_GLB} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
