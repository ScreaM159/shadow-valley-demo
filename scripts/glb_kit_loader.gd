class_name SVKitLoader
extends RefCounted

static var _packed_cache: Dictionary = {}
static var _submesh_cache: Dictionary = {}

static func _load_packed(glb_name: String) -> PackedScene:
	if _packed_cache.has(glb_name):
		return _packed_cache[glb_name]
	var path := "res://assets/models/" + glb_name
	var ps := load(path) as PackedScene
	_packed_cache[glb_name] = ps
	return ps

static func spawn_whole_glb(
	parent: Node3D,
	glb_name: String,
	pos: Vector3,
	rot_deg: Vector3 = Vector3.ZERO,
	scl: Vector3 = Vector3.ONE,
	is_summer: bool = false,
	skip_name_substr: String = ""
) -> Node3D:
	var ps := _load_packed(glb_name)
	if ps == null:
		return null
	var inst := ps.instantiate() as Node3D
	if skip_name_substr != "":
		_prune_matching(inst, skip_name_substr.to_lower())
	SVMaterials.apply_whitebox_to_hierarchy(inst, is_summer)
	inst.position = pos
	inst.rotation_degrees = rot_deg
	inst.scale = scl
	parent.add_child(inst)
	return inst

static func _prune_matching(n: Node, sub: String) -> void:
	for c in n.get_children():
		if c.name.to_lower().contains(sub):
			c.free()
		else:
			_prune_matching(c, sub)

static func spawn_submesh(
	parent: Node3D,
	glb_name: String,
	mesh_node_name: String,
	pos: Vector3,
	rot_deg: Vector3 = Vector3.ZERO,
	scl: Vector3 = Vector3.ONE,
	mat_override: Material = null,
	add_trimesh_col: bool = false
) -> Node3D:
	var key := glb_name + "::" + mesh_node_name
	var entry: Dictionary
	if _submesh_cache.has(key):
		entry = _submesh_cache[key]
	else:
		var ps := _load_packed(glb_name)
		if ps == null:
			return null
		var tmp := ps.instantiate()
		var target := tmp.find_child(mesh_node_name, true, false) as MeshInstance3D
		if target == null or target.mesh == null:
			tmp.free()
			return null
		var mesh_res: Mesh = target.mesh
		var aabb: AABB = mesh_res.get_aabb()
		# Compute bottom-center offset so the extracted submesh pivots cleanly at (center_x, bottom_y, center_z)
		var pivot_offset := Vector3(
			-(aabb.position.x + aabb.size.x * 0.5),
			-aabb.position.y,
			-(aabb.position.z + aabb.size.z * 0.5)
		)
		entry = {
			"mesh": mesh_res,
			"offset": pivot_offset,
			"size": aabb.size
		}
		_submesh_cache[key] = entry
		tmp.free()

	var holder := Node3D.new()
	holder.name = mesh_node_name + "_Inst"
	holder.position = pos
	holder.rotation_degrees = rot_deg
	holder.scale = scl

	var mi := MeshInstance3D.new()
	mi.name = mesh_node_name
	mi.mesh = entry["mesh"]
	mi.position = entry["offset"]
	if mat_override != null:
		mi.material_override = mat_override
	else:
		mi.material_override = SVMaterials.cliff_whitebox()
	holder.add_child(mi)

	if add_trimesh_col and mi.mesh != null:
		var sb := StaticBody3D.new()
		sb.collision_layer = 1
		var cs := CollisionShape3D.new()
		cs.shape = mi.mesh.create_trimesh_shape()
		sb.add_child(cs)
		mi.add_child(sb)

	parent.add_child(holder)
	return holder
