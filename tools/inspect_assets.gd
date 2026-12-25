extends SceneTree

func _init() -> void:
	var dir := DirAccess.open("res://assets/models")
	if dir == null:
		printerr("Cannot open res://assets/models")
		quit(1)
		return
	var files: Array[String] = []
	dir.list_dir_begin()
	var f := dir.get_next()
	while f != "":
		if not dir.current_is_dir() and f.ends_with(".glb"):
			files.append(f)
		f = dir.get_next()
	dir.list_dir_end()
	files.sort()

	for fname in files:
		var path := "res://assets/models/" + fname
		var packed := load(path) as PackedScene
		if packed == null:
			print("FAILED LOAD: ", path)
			continue
		var inst := packed.instantiate()
		print("=== ASSET: ", fname, " ===")
		_dump_node(inst, "  ", Transform3D.IDENTITY)
		inst.free()
	quit(0)

func _dump_node(n: Node, indent: String, parent_xf: Transform3D) -> void:
	var xf := parent_xf
	if n is Node3D:
		xf = parent_xf * (n as Node3D).transform
	var info := indent + n.name + " [" + n.get_class() + "]"
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		if mi.mesh:
			var aabb := xf * mi.mesh.get_aabb()
			info += " AABB_pos=%s size=%s surf=%d" % [
				_v3s(aabb.position),
				_v3s(aabb.size),
				mi.mesh.get_surface_count()
			]
			for s in range(mi.mesh.get_surface_count()):
				var mat := mi.get_active_material(s)
				var fmt: int = int(mi.mesh.surface_get_format(s))
				var has_col: bool = (fmt & Mesh.ARRAY_FORMAT_COLOR) != 0
				var mat_desc := "none"
				if mat is BaseMaterial3D:
					var bm := mat as BaseMaterial3D
					var tex_str := "no_tex"
					if bm.albedo_texture != null:
						tex_str = "tex(%dx%d)" % [bm.albedo_texture.get_width(), bm.albedo_texture.get_height()]
					mat_desc = "%s(%s, alpha=%d)" % [bm.resource_name, tex_str, bm.transparency]
				elif mat != null:
					mat_desc = mat.get_class()
				info += " [s%d col=%s mat=%s]" % [s, str(has_col), mat_desc]
	elif n is Skeleton3D:
		var sk := n as Skeleton3D
		info += " bones=%d" % sk.get_bone_count()
	elif n is AnimationPlayer:
		var ap := n as AnimationPlayer
		info += " anims=" + str(ap.get_animation_list())
	print(info)
	for c in n.get_children():
		_dump_node(c, indent + "  ", xf)

func _v3s(v: Vector3) -> String:
	return "(%.2f,%.2f,%.2f)" % [v.x, v.y, v.z]
