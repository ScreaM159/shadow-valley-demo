class_name SVMaterials
extends RefCounted

static var _cache: Dictionary = {}

static func _get_shader(path: String) -> Shader:
	var key := "sh:" + path
	if _cache.has(key):
		return _cache[key]
	var sh := load(path) as Shader
	_cache[key] = sh
	return sh

static func clay_preset(
	preset_name: String,
	lit: Color,
	mid: Color,
	shadow: Color,
	flat_2d: Color,
	edge_strength: float = 0.40,
	tri_scale: float = 0.35
) -> ShaderMaterial:
	if _cache.has(preset_name):
		return _cache[preset_name]
	var mat := ShaderMaterial.new()
	mat.resource_name = preset_name
	mat.shader = _get_shader("res://shaders/whitebox_song_clay.gdshader")
	mat.set_shader_parameter("u_clay_lit", lit)
	mat.set_shader_parameter("u_clay_mid", mid)
	mat.set_shader_parameter("u_clay_shadow", shadow)
	mat.set_shader_parameter("u_flat_2d_ink", flat_2d)
	mat.set_shader_parameter("u_ink_edge_col", Color(0.155, 0.182, 0.200))
	mat.set_shader_parameter("u_edge_strength", edge_strength)
	mat.set_shader_parameter("u_triplanar_scale", tri_scale)
	_cache[preset_name] = mat
	return mat

static func cliff_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_CliffWhitebox",
		Color("#EFECE3"),
		Color("#C0C7C8"),
		Color("#7F8A8F"),
		Color("#343C40"),
		0.44,
		0.28
	)

static func terrain_ground_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_TerrainGround",
		Color("#EAE6DC"),
		Color("#B9C0BF"),
		Color("#7E878A"),
		Color("#3D4549"),
		0.30,
		0.32
	)

static func peak_beacon_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_PeakBeacon",
		Color("#ECE9DF"),
		Color("#B6C0C3"),
		Color("#748288"),
		Color("#485258"),
		0.46,
		0.18
	)

static func bluestone_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_Bluestone",
		Color("#E5E2DA"),
		Color("#AEB6B8"),
		Color("#6E787D"),
		Color("#252B2F"),
		0.48,
		0.55
	)

static func screen_wall_plaster() -> ShaderMaterial:
	return clay_preset(
		"Clay_ScreenWallPlaster",
		Color("#F8F5EE"),
		Color("#DCDAD2"),
		Color("#9FA6A8"),
		Color("#E4DFD3"),
		0.35,
		0.40
	)

static func dark_tile_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_DarkTileRoof",
		Color("#7D8589"),
		Color("#586065"),
		Color("#383F43"),
		Color("#1C2124"),
		0.50,
		0.60
	)

static func timber_plank_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_TimberPlank",
		Color("#DFD8CB"),
		Color("#A9A398"),
		Color("#6E6A63"),
		Color("#2C2925"),
		0.45,
		0.65
	)

static func tree_bark_whitebox() -> ShaderMaterial:
	return clay_preset(
		"Clay_TreeBark",
		Color("#9A978F"),
		Color("#6A6964"),
		Color("#424341"),
		Color("#1E2224"),
		0.52,
		0.75
	)

static func cave_rock_dark() -> ShaderMaterial:
	return clay_preset(
		"Clay_CaveInterior",
		Color("#72797C"),
		Color("#495054"),
		Color("#282D30"),
		Color("#1A1E21"),
		0.46,
		0.42
	)

# 1-4 South-Slope Wang Ximeng (王希孟《千里江山图》) Pale Azurite & Malachite Summer Vista Grades
static func summer_malachite_ground() -> ShaderMaterial:
	return clay_preset(
		"Summer_MalachiteGround",
		Color("#98CBB5"),
		Color("#5C9983"),
		Color("#376859"),
		Color("#457566"),
		0.34,
		0.25
	)

static func summer_azurite_peak() -> ShaderMaterial:
	return clay_preset(
		"Summer_AzuritePeak",
		Color("#86BCC6"),
		Color("#478394"),
		Color("#2A5869"),
		Color("#3B6A7A"),
		0.42,
		0.18
	)

static func summer_distant_gold_ridge() -> ShaderMaterial:
	return clay_preset(
		"Summer_GoldMineralRidge",
		Color("#C4D7B8"),
		Color("#73A894"),
		Color("#3F7269"),
		Color("#528277"),
		0.36,
		0.20
	)

static func foliage_cards_mat(tex: Texture2D, is_summer: bool = false, wind_amp: float = 0.08) -> ShaderMaterial:
	var tex_id := "notex" if tex == null else str(tex.get_rid().get_id())
	var key := "Fol_%s_%s_%.2f" % [tex_id, str(is_summer), wind_amp]
	if _cache.has(key):
		return _cache[key]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/whitebox_foliage_cards.gdshader")
	if tex != null:
		mat.set_shader_parameter("u_foliage_tex", tex)
		mat.set_shader_parameter("u_use_tex", 1.0)
	else:
		mat.set_shader_parameter("u_use_tex", 0.0)
	if is_summer:
		mat.set_shader_parameter("u_tint_lit", Color("#5E9D84"))
		mat.set_shader_parameter("u_tint_dark", Color("#2D5E4F"))
		mat.set_shader_parameter("u_flat_2d_ink", Color("#2B5548"))
	else:
		mat.set_shader_parameter("u_tint_lit", Color("#6B7575"))
		mat.set_shader_parameter("u_tint_dark", Color("#333B3D"))
		mat.set_shader_parameter("u_flat_2d_ink", Color("#1F2527"))
	mat.set_shader_parameter("u_wind_amp", wind_amp)
	_cache[key] = mat
	return mat

static func water_mirror_mat(is_summer: bool = false) -> ShaderMaterial:
	var key := "Water_" + str(is_summer)
	if _cache.has(key):
		return _cache[key]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/water_and_cloud_fx.gdshader")
	mat.set_shader_parameter("u_mode", 0)
	if is_summer:
		mat.set_shader_parameter("u_water_shallow", Color("#9EC8BF"))
		mat.set_shader_parameter("u_water_deep", Color("#4F8582"))
		mat.set_shader_parameter("u_opacity", 0.84)
	else:
		mat.set_shader_parameter("u_water_shallow", Color("#CFD7D6"))
		mat.set_shader_parameter("u_water_deep", Color("#7E9093"))
		mat.set_shader_parameter("u_opacity", 0.80)
	mat.render_priority = 1
	_cache[key] = mat
	return mat

static func cloud_sea_mat(opacity: float = 0.86) -> ShaderMaterial:
	var key := "CloudSea_%.2f" % opacity
	if _cache.has(key):
		return _cache[key]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/water_and_cloud_fx.gdshader")
	mat.set_shader_parameter("u_mode", 1)
	mat.set_shader_parameter("u_opacity", opacity)
	mat.render_priority = 2
	_cache[key] = mat
	return mat

static func dashed_ghost_pine_mat() -> ShaderMaterial:
	if _cache.has("DashedGhostPine"):
		return _cache["DashedGhostPine"]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/water_and_cloud_fx.gdshader")
	mat.set_shader_parameter("u_mode", 2)
	mat.render_priority = 3
	_cache["DashedGhostPine"] = mat
	return mat

static func shadow_bridge_mat() -> ShaderMaterial:
	if _cache.has("ShadowBridgeMat"):
		return _cache["ShadowBridgeMat"]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/water_and_cloud_fx.gdshader")
	mat.set_shader_parameter("u_mode", 3)
	mat.set_shader_parameter("u_opacity", 0.94)
	mat.render_priority = 2
	_cache["ShadowBridgeMat"] = mat
	return mat

static func lantern_part_mat(part_mode: int) -> ShaderMaterial:
	var key := "LanternPart_%d" % part_mode
	if _cache.has(key):
		return _cache[key]
	var mat := ShaderMaterial.new()
	mat.shader = _get_shader("res://shaders/traveler_lantern.gdshader")
	mat.set_shader_parameter("u_part_mode", part_mode)
	_cache[key] = mat
	return mat

static func apply_whitebox_to_hierarchy(root: Node, is_summer: bool = false) -> void:
	if root is MeshInstance3D:
		var mi := root as MeshInstance3D
		var nm := mi.name.to_lower()
		if mi.mesh != null:
			for s in range(mi.mesh.get_surface_count()):
				var orig := mi.get_active_material(s)
				var is_alpha_foliage := false
				var fol_tex: Texture2D = null
				if orig is BaseMaterial3D:
					var bm := orig as BaseMaterial3D
					if bm.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED and bm.albedo_texture != null:
						is_alpha_foliage = true
						fol_tex = bm.albedo_texture
				if nm.contains("foliage") or nm.contains("leaves") or nm.contains("cards") or nm.contains("lotus_blossoms") or nm.contains("needle"):
					if fol_tex == null and orig is BaseMaterial3D:
						fol_tex = (orig as BaseMaterial3D).albedo_texture
					is_alpha_foliage = (fol_tex != null)

				if is_alpha_foliage:
					mi.set_surface_override_material(s, foliage_cards_mat(fol_tex, is_summer, 0.09))
				elif nm.contains("trunk") or nm.contains("culm") or nm.contains("bark") or nm.contains("bough"):
					mi.set_surface_override_material(s, tree_bark_whitebox())
				elif nm.contains("tile") or nm.contains("roof"):
					mi.set_surface_override_material(s, dark_tile_whitebox())
				elif nm.contains("plank") or nm.contains("timber") or nm.contains("walnut") or nm.contains("rope"):
					mi.set_surface_override_material(s, timber_plank_whitebox())
				elif nm.contains("wall"):
					mi.set_surface_override_material(s, screen_wall_plaster())
				elif nm.contains("step") or nm.contains("bridge") or nm.contains("plinth") or nm.contains("pavilion") or nm.contains("stone"):
					mi.set_surface_override_material(s, bluestone_whitebox())
				elif is_summer:
					mi.set_surface_override_material(s, summer_azurite_peak())
				else:
					mi.set_surface_override_material(s, cliff_whitebox())
	for c in root.get_children():
		apply_whitebox_to_hierarchy(c, is_summer)
