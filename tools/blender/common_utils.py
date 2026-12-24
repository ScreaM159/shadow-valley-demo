"""
Shared Blender 5.3.0 procedural geometry & PBR material utilities for Shadow Valley (《影谷长卷》).
Strictly uses Blender 5.3 Python API (zero deprecated Blender 3.x calls).
"""

from __future__ import annotations
import math
from typing import Iterable, Sequence
import bpy
import bmesh
from mathutils import Vector, Matrix


def reset_clean_scene() -> bpy.types.Scene:
    """Clear all objects, meshes, materials, lights, and cameras cleanly."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


def detect_and_configure_render_engine(
    scene: bpy.types.Scene,
    prefer_cycles: bool = True,
    samples: int = 96,
) -> str:
    """
    Dynamically detect available render engines in Blender 5.3.0 (CYCLES / BLENDER_EEVEE)
    without hardcoding deprecated Blender 3.x engine names or properties.
    """
    rna_engines = {
        item.identifier
        for item in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items
    }
    subclass_engines = {
        getattr(cls, 'bl_idname', '')
        for cls in bpy.types.RenderEngine.__subclasses__()
        if getattr(cls, 'bl_idname', '')
    }
    available = rna_engines | subclass_engines
    if 'cycles' in bpy.context.preferences.addons:
        available.add('CYCLES')

    chosen = None
    if prefer_cycles and 'CYCLES' in available:
        try:
            scene.render.engine = 'CYCLES'
            chosen = 'CYCLES'
        except Exception:
            chosen = None

    if chosen is None:
        for candidate in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
            if candidate in available:
                scene.render.engine = candidate
                chosen = candidate
                break

    if chosen is None:
        chosen = scene.render.engine

    if chosen == 'CYCLES':
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            gpu_enabled = False
            for dev_type in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
                try:
                    prefs.compute_device_type = dev_type
                    prefs.get_devices()
                    gpus = [d for d in prefs.devices if d.type != 'CPU']
                    if gpus:
                        for d in prefs.devices:
                            d.use = True
                        scene.cycles.device = 'GPU'
                        gpu_enabled = True
                        break
                except Exception:
                    continue
            if not gpu_enabled:
                scene.cycles.device = 'CPU'
        except Exception:
            scene.cycles.device = 'CPU'

        scene.cycles.samples = samples
        if hasattr(scene.cycles, 'use_denoising'):
            scene.cycles.use_denoising = True
        if hasattr(scene.cycles, 'max_bounces'):
            scene.cycles.max_bounces = 8
            scene.cycles.transmission_bounces = 8
            scene.cycles.transparent_max_bounces = 8
    else:
        if hasattr(scene, 'eevee') and hasattr(scene.eevee, 'taa_render_samples'):
            scene.eevee.taa_render_samples = max(64, samples)

    # Color management: use AgX if available in Blender 5.3, fallback cleanly
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            scene.view_settings.view_transform = 'AgX'
        except Exception:
            pass

    return chosen


def create_pbr_material(
    name: str,
    base_color: tuple[float, float, float, float] = (0.5, 0.5, 0.5, 1.0),
    roughness: float = 0.5,
    metallic: float = 0.0,
    emission_color: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.15,
    subsurface_weight: float = 0.0,
    transmission_weight: float = 0.0,
    blended: bool = False,
    procedural_grain: str | None = None,
) -> bpy.types.Material:
    """
    Create a Blender 5.3 Principled BSDF material cleanly (no deprecated `mat.use_nodes = True`).
    Exports cleanly to glTF 2.0 PBR metallic-roughness + emissive + alphaMode.
    """
    mat = bpy.data.materials.new(name=name)
    tree = mat.node_tree
    bsdf = None
    for node in tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            bsdf = node
            break
    if bsdf is None:
        bsdf = tree.nodes.new('ShaderNodeBsdfPrincipled')

    def set_socket(sock_name: str, val):
        if sock_name in bsdf.inputs:
            bsdf.inputs[sock_name].default_value = val

    set_socket('Base Color', base_color)
    set_socket('Roughness', roughness)
    set_socket('Metallic', metallic)
    set_socket('Alpha', alpha)
    if coat_weight > 0.0:
        set_socket('Coat Weight', coat_weight)
        set_socket('Coat Roughness', coat_roughness)
    if subsurface_weight > 0.0:
        set_socket('Subsurface Weight', subsurface_weight)
    if transmission_weight > 0.0:
        set_socket('Transmission Weight', transmission_weight)
    if emission_color is not None and emission_strength > 0.0:
        set_socket('Emission Color', emission_color)
        set_socket('Emission Strength', emission_strength)

    if blended or alpha < 0.999:
        if hasattr(mat, 'surface_render_method'):
            mat.surface_render_method = 'BLENDED'

    # Optional subtle procedural variation for Blender studio renders
    # (glTF exporter cleanly reads the Principled BSDF base values / sockets)
    if procedural_grain == 'wood':
        tex_coord = tree.nodes.new('ShaderNodeTexCoord')
        mapping = tree.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (6.0, 6.0, 28.0)
        noise = tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 18.0
        noise.inputs['Detail'].default_value = 6.0
        noise.inputs['Roughness'].default_value = 0.65
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.06
        bump.inputs['Distance'].default_value = 0.002
        tree.links.new(tex_coord.outputs['Object'], mapping.inputs['Vector'])
        tree.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
        tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        if 'Normal' in bsdf.inputs:
            tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    elif procedural_grain == 'stone':
        tex_coord = tree.nodes.new('ShaderNodeTexCoord')
        noise = tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 34.0
        noise.inputs['Detail'].default_value = 8.0
        noise.inputs['Roughness'].default_value = 0.75
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.14
        bump.inputs['Distance'].default_value = 0.004
        tree.links.new(tex_coord.outputs['Object'], noise.inputs['Vector'])
        tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        if 'Normal' in bsdf.inputs:
            tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def new_mesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    material: bpy.types.Material | None = None,
    parent: bpy.types.Object | None = None,
    location: tuple[float, float, float] = (0.0, 0.0, 0.0),
    smooth: bool = True,
    smooth_angle_deg: float | None = 44.0,
    auto_recalc_normals: bool = True,
    collection: bpy.types.Collection | None = None,
) -> bpy.types.Object:
    """Finalize a BMesh into a Blender 5.3 Object with clean split normals and zero deprecated calls."""
    if auto_recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    for f in bm.faces:
        f.smooth = smooth

    if smooth and smooth_angle_deg is not None:
        thresh = math.radians(smooth_angle_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0.0) <= thresh
            else:
                e.smooth = False

    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    target_col = collection or bpy.context.scene.collection
    target_col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if material is not None:
        obj.data.materials.append(material)
    return obj


def add_box_bm(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel_width: float = 0.0,
    bevel_segments: int = 1,
    matrix: Matrix | None = None,
) -> list[bmesh.types.BMVert]:
    """Add an axis-aligned or transformed box (optionally beveled) to an existing BMesh."""
    sx, sy, sz = size
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret['verts']
    scale_mat = Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.transform(bm, matrix=scale_mat, verts=verts)

    if bevel_width > 0.0:
        # Collect edges belonging strictly to these vertices
        vset = set(verts)
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel_width,
            offset_type='OFFSET',
            segments=bevel_segments,
            profile=0.5,
            affect='EDGES',
        )
        verts = list({v for f in bev['faces'] for v in f.verts} | vset)
        verts = [v for v in verts if v.is_valid]

    xf = Matrix.Translation(Vector(center))
    if matrix is not None:
        xf = matrix @ xf
    bmesh.ops.transform(bm, matrix=xf, verts=verts)
    return verts


def add_prism_between(
    bm: bmesh.types.BMesh,
    p0: Vector,
    p1: Vector,
    width: float,
    depth: float,
    up_hint: Vector = Vector((0.0, 1.0, 0.0)),
    bevel_width: float = 0.0,
) -> None:
    """Add a 3D rectangular bar connecting p0 -> p1 with cross-section width x depth."""
    axis = p1 - p0
    length = axis.length
    if length < 1e-6:
        return
    z_dir = axis / length
    x_dir = up_hint.cross(z_dir)
    if x_dir.length < 1e-5:
        x_dir = Vector((1.0, 0.0, 0.0)).cross(z_dir)
    x_dir.normalize()
    y_dir = z_dir.cross(x_dir).normalized()

    rot = Matrix((
        (x_dir.x, y_dir.x, z_dir.x, 0.0),
        (x_dir.y, y_dir.y, z_dir.y, 0.0),
        (x_dir.z, y_dir.z, z_dir.z, 0.0),
        (0.0,     0.0,     0.0,     1.0),
    ))
    mid = (p0 + p1) * 0.5
    xf = Matrix.Translation(mid) @ rot
    add_box_bm(
        bm,
        center=(0.0, 0.0, 0.0),
        size=(width, depth, length),
        bevel_width=bevel_width,
        bevel_segments=1,
        matrix=xf,
    )


def add_lathe_bm(
    bm: bmesh.types.BMesh,
    profile_rz: Sequence[tuple[float, float]],
    segments: int = 18,
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    angle_offset: float = 0.0,
    cap_ends: bool = True,
) -> None:
    """Revolve a (r, z) profile around the Z axis."""
    cx, cy, cz = center
    rings: list[list[bmesh.types.BMVert]] = []
    tip_bottom = None
    tip_top = None

    pts = list(profile_rz)
    if cap_ends and pts[0][0] <= 1e-6:
        tip_bottom = bm.verts.new((cx, cy, cz + pts[0][1]))
        pts = pts[1:]
    if cap_ends and pts and pts[-1][0] <= 1e-6:
        tip_top = bm.verts.new((cx, cy, cz + pts[-1][1]))
        pts = pts[:-1]

    for r, z in pts:
        ring = []
        for s in range(segments):
            ang = angle_offset + (2.0 * math.pi * s) / segments
            ring.append(bm.verts.new((cx + r * math.cos(ang), cy + r * math.sin(ang), cz + z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if rings:
        if tip_bottom is not None:
            r0 = rings[0]
            for s in range(segments):
                sn = (s + 1) % segments
                bm.faces.new((tip_bottom, r0[sn], r0[s]))
        elif cap_ends and len(rings[0]) >= 3:
            bm.faces.new(list(reversed(rings[0])))

        if tip_top is not None:
            rl = rings[-1]
            for s in range(segments):
                sn = (s + 1) % segments
                bm.faces.new((rl[s], rl[sn], tip_top))
        elif cap_ends and len(rings[-1]) >= 3:
            bm.faces.new(rings[-1])


def add_tube_along_curve_bm(
    bm: bmesh.types.BMesh,
    points: Sequence[Vector],
    radii: Sequence[float] | float,
    sides: int = 8,
    closed_loop: bool = False,
    cap_ends: bool = True,
) -> None:
    """Sweep a circular/polygonal cross-section along a 3D polyline using parallel transport."""
    n = len(points)
    if n < 2:
        return
    if isinstance(radii, (int, float)):
        r_list = [float(radii)] * n
    else:
        r_list = list(radii)

    tangents: list[Vector] = []
    for i in range(n):
        if closed_loop:
            t = points[(i + 1) % n] - points[(i - 1) % n]
        elif i == 0:
            t = points[1] - points[0]
        elif i == n - 1:
            t = points[-1] - points[-2]
        else:
            t = points[i + 1] - points[i - 1]
        if t.length < 1e-8:
            t = Vector((0.0, 0.0, 1.0))
        else:
            t.normalize()
        tangents.append(t)

    # Initial normal frame
    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    normal = t0.cross(ref).normalized()

    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(n):
        t = tangents[i]
        if i > 0:
            proj = normal - t * normal.dot(t)
            if proj.length > 1e-6:
                normal = proj.normalized()
        binorm = t.cross(normal).normalized()
        rad = max(1e-5, r_list[i])
        p = points[i]
        ring = []
        for s in range(sides):
            ang = (2.0 * math.pi * s) / sides
            offset = (normal * math.cos(ang) + binorm * math.sin(ang)) * rad
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    ring_count = n if closed_loop else n - 1
    for i in range(ring_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if not closed_loop and cap_ends:
        if r_list[0] > 1e-5:
            bm.faces.new(list(reversed(rings[0])))
        if r_list[-1] > 1e-5:
            bm.faces.new(rings[-1])


def generate_planar_uvs(obj: bpy.types.Object, scale: float = 2.0) -> None:
    """Assign clean box-projected UVs to a mesh so glTF always includes TEXCOORD_0."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh):
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv = (co.y * scale, co.z * scale)
            else:
                uv = (co.x * scale, co.z * scale)
            loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()


def generate_box_uvs_all(objects: Iterable[bpy.types.Object], scale: float = 2.0) -> None:
    for obj in objects:
        if obj.type == 'MESH':
            generate_planar_uvs(obj, scale=scale)


def count_scene_triangles(objects: Iterable[bpy.types.Object] | None = None) -> int:
    """Evaluate exact triangle count across all mesh objects in the scene."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    targets = objects if objects is not None else bpy.context.scene.objects
    for obj in targets:
        if obj.type == 'MESH':
            eval_obj = obj.evaluated_get(depsgraph)
            mesh = eval_obj.to_mesh()
            mesh.calc_loop_triangles()
            total += len(mesh.loop_triangles)
            eval_obj.to_mesh_clear()
    return total


def export_glb_53(filepath: str) -> None:
    """Export current scene to binary glTF 2.0 (.glb) using Blender 5.3.0 API."""
    import os
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
    )

