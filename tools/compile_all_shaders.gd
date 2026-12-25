extends SceneTree

## Headless Shader Compiler Gate (`tools/compile_all_shaders.gd`)
## Forces Godot 4.8's shader compiler to compile every `.gdshader` file in `res://`
## by calling `get_shader_uniform_list()` (since `load()` alone is lazy).

func _initialize() -> void:
	var paths := _find("res://", "gdshader")
	var failed := 0
	for path in paths:
		print("compiling ", path)
		var shader := load(path) as Shader
		if shader == null:
			push_error("FAIL load shader: " + path)
			failed += 1
			continue
		shader.get_shader_uniform_list()
	print("Compiled %d shaders (%d load failures)" % [paths.size(), failed])
	quit(1 if failed > 0 or paths.is_empty() else 0)


func _find(dir: String, ext: String) -> PackedStringArray:
	var found := PackedStringArray()
	for file in DirAccess.get_files_at(dir):
		if file.get_extension() == ext:
			found.append(dir.path_join(file))
	for sub in DirAccess.get_directories_at(dir):
		if not sub.begins_with("."):
			found.append_array(_find(dir.path_join(sub), ext))
	return found
