class_name Ch1Pure2DMain
extends Node2D

## 《影谷长卷》Godot 4.8 第一章《早春 · 淡雾初行》100% 纯 2D 原生手绘宋画横卷主控
## - 5 层 Parallax2D 郭熙《早春图》景深长卷（L0 宣纸+柔边墨晕日轮, L1 无缝远山, L2 云岚雾带, L3 10800px 连续主卷, L4 摇曳墨竹+春雨落花）
## - 0 3D 穿帮、0 [Tab] 提示、0 SubViewport 门洞、0 纯黑 Polygon2D 崖块、0 靶心日轮、0 现代白牌 UI
## - 完整 4 段光学解谜闭环：1-1 斜影成坡+升碑 | 1-2 救青鸟压弯细枝+孤石反转日轮 | 1-3 云隙断影+低亭拾朱砂灯+滑轨3x巨影+飞鸟沾墨补残松 | 1-4 旋转木水车动影+水面倒影浮桥+大绝壁落花微光收束

const VIEW_W := 1280.0
const VIEW_H := 720.0
const SCROLL_MAX_X := 10800.0

# Traveler movement & strict ~0.72x body-height jump physics (80px tall -> ~57px max jump, cannot jump 150px cliff!)
const MOVE_SPEED := 228.0
const MOVE_ACCEL := 1650.0
const GRAVITY := 1280.0
const JUMP_VELOCITY := -382.0 # Max jump height = 382^2 / (2 * 1280) = 57.0 px!

# Core puzzle state flags (accessible for automated verification in `tools/verify_ch1_2d.gd`)
var sun_angle_deg: float = 78.0 # [12.0 .. 168.0]
var stele_1_1_raised: bool = false
var bird_rescued: bool = false
var bird_location: String = "trapped" # "trapped" | "shoulder" | "left_pine" | "right_pine" | "painting_1_3"
var has_lantern_unlocked: bool = false
var carrying_lantern: bool = false
var lantern_on_rail_1_3: bool = false
var rail_1_3_t: float = 0.0 # [0.0 .. 1.0], 0=far from trunk (1.8x), 1=near trunk (3.04x)!
var has_pine_soot_ink: bool = false
var pine_1_3_completed: bool = false
var lantern_on_water_pole_1_4: bool = false
var water_bridge_1_4_active: bool = false
var water_bridge_1_4_progress: float = 0.0
var finale_1_4_triggered: bool = false
var has_mountain_mirror: bool = false
var _mirror_picking_up_anim: bool = false
var in_3d_taohuayuan_mode: bool = false
var current_section_idx: int = 1

# Core sub-nodes
var sky_layer: CanvasLayer
var sky_rect: ColorRect
var sky_mat: ShaderMaterial
var canopy_frame_layer: CanvasLayer
var canopy_left_tex: Sprite2D
var canopy_right_tex: Sprite2D
var paper_unify_layer: CanvasLayer
var paper_unify_mat: ShaderMaterial
var ui_layer: CanvasLayer

var parallax_l1: Parallax2D
var parallax_l2: Parallax2D
var main_l3: Node2D
var parallax_l4: Parallax2D

var rear_walls_root: Node2D
var shadow_engine: Ch1ShadowEngine
var terrain_art_root: Node2D
var terrain_body: StaticBody2D
var ripple_root: Node2D
var fx_root: Node2D
var fg_occluder_root: Node2D

var traveler: CharacterBody2D
var traveler_sprite: Sprite2D
var traveler_char_mat: ShaderMaterial
var traveler_foot_wash: Sprite2D
var traveler_cast_shadow: Sprite2D
var traveler_cast_shadow_mat: ShaderMaterial
var traveler_warm_glow: Sprite2D
var spirit_bird: Node2D
var spirit_bird_sprite: Sprite2D
var spirit_bird_char_mat: ShaderMaterial
var cam_2d: Camera2D
var taohuayuan_3d_world: TaohuayuanVol2Summer3D

# Dynamic puzzle scene props
var plate_1_1_sprite: Node2D
var stele_1_1_sprite: Sprite2D
var niche_vines_node: Node2D
var pine_1_2_left_branch_pivot: Node2D
var pine_1_2_right_branch_pivot: Node2D
var cloud_wall_1_3_sprite: Sprite2D
var cloud_wall_1_3_rect: Rect2 = Rect2(6045.0, 55.0, 920.0, 665.0)
var pavilion_low_1_3_sprite: Sprite2D
var pavilion_low_1_3_fg_sprite: Sprite2D
var rail_stand_1_3_node: Node2D
var rail_hanging_lantern_sprite: Sprite2D
var pine_1_3_dashed_sprite: Sprite2D
var pine_1_3_filled_sprite: Sprite2D
var waterwheel_rotor_sprite: Sprite2D
var waterwheel_splash_sprite: Sprite2D
var water_pole_lantern_sprite: Sprite2D
var bridge_reflection_sprite: Sprite2D
var bridge_emerged_sprite: Sprite2D
var bridge_emerged_fg_railing_sprite: Sprite2D
var bridge_emerged_body: StaticBody2D
var bridge_emerged_col: CollisionPolygon2D
var cliff_crevice_glow: Sprite2D
var cliff_fissure_crack: Line2D
var ancient_mirror_sprite: Sprite2D
var _bird_anomaly_timer: float = 1.6
var _bird_phasing_into_cliff: bool = false

# Classical Song calligraphy UI & prompts (strictly 0 modern white-card UI!)
var callig_font: Font
var world_prompt_node: Node2D
var world_prompt_label: Label
var section_seal_holder: Control
var section_seal_tex: TextureRect
var section_title_label: Label
var finale_holder: Control
var finale_seal_tex: TextureRect
var finale_title_label: Label
var finale_poem_label: Label

# Audio players
var bgm_player: AudioStreamPlayer
var sfx_chime_player: AudioStreamPlayer
var sfx_lantern_player: AudioStreamPlayer
var sfx_bird_player: AudioStreamPlayer
var sfx_brush_player: AudioStreamPlayer
var sfx_water_bridge_player: AudioStreamPlayer
var sfx_ink_step_player: AudioStreamPlayer
var sfx_stone_step_player: AudioStreamPlayer
var sfx_wheel_player: AudioStreamPlayer2D

# Textures cache
var _tex_traveler_empty: Texture2D
var _tex_traveler_lantern: Texture2D
var _tex_pav_low_lamp: Texture2D
var _tex_pav_low_nolamp: Texture2D
var _tex_pav_low_fg_lamp: Texture2D
var _tex_pav_low_fg_nolamp: Texture2D
var _tex_bird_frames: Array[Texture2D] = []
var _tex_radial_glow: Texture2D
var _tex_ink_ring: Texture2D
var _tex_paper_tile: Texture2D
var _tex_rock_cun: Texture2D
var _tex_bluestone: Texture2D
var _terrain_shader: Shader

# Runtime animation & control state
var controls_enabled: bool = true
var manual_camera_override: bool = false
var _facing_right: bool = true
var _walk_cycle_px: float = 0.0
var _idle_time: float = 0.0
var _step_accum_px: float = 0.0
var _last_safe_pos: Vector2 = Vector2(220.0, 540.0)
var _dragging_sun: bool = false
var _dragging_rail: bool = false
var _jump_prev_pressed: bool = false
var _interact_prev_pressed: bool = false
var _bird_cmd_prev_pressed: bool = false
var _reset_prev_pressed: bool = false
var _bird_anim_t: float = 0.0
var _bird_flight_tween: Tween
var _bird_is_flying: bool = false
var _wheel_angle: float = 0.0
var _seal_fade_timer: float = 0.0


func _ready() -> void:
	_load_core_resources()
	_build_l0_xuan_sky_layer()
	_build_l1_l2_parallax_mountains_and_mist()
	_build_l3_main_handscroll()
	_build_l4_foreground_bamboo_mist_and_weather()
	_build_screen_anchored_canopy_layer()
	_build_global_xuan_paper_unify_layer()
	_build_classical_song_ui_layer()
	_build_audio_atmosphere()

	_sync_all_puzzle_visuals()
	shadow_engine.sun_angle_deg = sun_angle_deg
	shadow_engine.update_all_shadows(0.016)
	_update_sky_sun_shader()
	_show_section_seal(1)


func _load_core_resources() -> void:
	_tex_traveler_empty = load("res://assets/ch1_2d/traveler_2d_empty.png") as Texture2D
	_tex_traveler_lantern = load("res://assets/ch1_2d/traveler_2d_lantern.png") as Texture2D
	_tex_pav_low_lamp = load("res://assets/ch1_2d/pavilion_low.png") as Texture2D
	_tex_pav_low_nolamp = load("res://assets/ch1_2d/pavilion_low_nolamp.png") as Texture2D
	_tex_pav_low_fg_lamp = load("res://assets/ch1_2d/pavilion_low_fg.png") as Texture2D
	_tex_pav_low_fg_nolamp = load("res://assets/ch1_2d/pavilion_low_nolamp_fg.png") as Texture2D
	_tex_paper_tile = load("res://assets/ch1_2d/xuan_paper_tile.png") as Texture2D
	for i in range(4):
		_tex_bird_frames.append(load("res://assets/ch1_2d/bird_%d.png" % i) as Texture2D)

	# Load authentic Chinese Kaiti / Songti brush typeface from Windows Fonts (zero modern sans-serif!)
	var ff := FontFile.new()
	var loaded_font := false
	for fp in ["C:/Windows/Fonts/STKAITI.TTF", "C:/Windows/Fonts/simkai.ttf", "C:/Windows/Fonts/FZSTK.TTF", "C:/Windows/Fonts/STSONG.TTF"]:
		if FileAccess.file_exists(fp):
			if ff.load_dynamic_font(fp) == OK:
				loaded_font = true
				break
	if loaded_font:
		callig_font = ff
	else:
		var sys_f := SystemFont.new()
		sys_f.font_names = PackedStringArray(["STKaiti", "KaiTi", "FangSong", "SimSun"])
		callig_font = sys_f

	_tex_radial_glow = _create_soft_radial_texture(128, false)
	_tex_ink_ring = _create_soft_radial_texture(64, true)
	_tex_rock_cun = load("res://assets/textures/ink_rock_cun_albedo.png") as Texture2D
	_tex_bluestone = load("res://assets/textures/bluestone_grain_albedo.png") as Texture2D
	_terrain_shader = load("res://shaders/ch1_2d_terrain.gdshader") as Shader


func _create_soft_radial_texture(sz: int, is_ring: bool) -> ImageTexture:
	var img := Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var c := float(sz) * 0.5
	for y in range(sz):
		for x in range(sz):
			var r := Vector2(float(x) - c + 0.5, float(y) - c + 0.5).length() / c
			var a := 0.0
			if is_ring:
				# Whisper-soft outward-diffusing misty Xuan ink wash bloom (ZERO hard hollow black oval ring!)
				a = (exp(-pow((r - 0.42) / 0.34, 2.0)) * 0.54 + exp(-pow(r * 1.55, 2.0)) * 0.46) * smoothstep(1.0, 0.56, r)
			else:
				a = exp(-pow(r * 1.85, 2.0)) * smoothstep(1.0, 0.72, r)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, clampf(a, 0.0, 1.0)))
	return ImageTexture.create_from_image(img)


# ---------------------------------------------------------------------------
# L0 (scroll_scale = 0.08): Raw Xuan Paper + Faint Sky Wash + Feathered Ink-Halo Sun
# ---------------------------------------------------------------------------
func _build_l0_xuan_sky_layer() -> void:
	sky_layer = CanvasLayer.new()
	sky_layer.name = "L0_XuanSkyLayer"
	sky_layer.layer = -20
	add_child(sky_layer)

	sky_rect = ColorRect.new()
	sky_rect.name = "XuanPaperAndInkSun"
	sky_rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sky_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE

	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/ch1_2d_xuan_sky.gdshader") as Shader
	sky_mat.set_shader_parameter("u_paper_tile", load("res://assets/ch1_2d/xuan_paper_tile.png") as Texture2D)
	sky_mat.set_shader_parameter("u_viewport_size", Vector2(VIEW_W, VIEW_H))
	sky_rect.material = sky_mat
	sky_layer.add_child(sky_rect)


# ---------------------------------------------------------------------------
# L1 (scroll_scale = 0.22) & L2 (scroll_scale = 0.50): Seamless Guo Xi Mountains & Mist
# ---------------------------------------------------------------------------
func _build_l1_l2_parallax_mountains_and_mist() -> void:
	var bg_tex := load("res://assets/ch1_2d/bg_distant_mountains_seamless.png") as Texture2D
	var peak_tex := load("res://assets/ch1_2d/peak_towering_mid.png") as Texture2D
	var mist_sh := load("res://shaders/ch1_2d_mist.gdshader") as Shader

	# L1: Towering 78%~85% Northern Song Main Peaks (`bg_distant_mountains_seamless.png`, 0 mirror symmetry, ~32% open Xuan saddles!)
	parallax_l1 = Parallax2D.new()
	parallax_l1.name = "L1_DistantGuoXiMountains"
	parallax_l1.scroll_scale = Vector2(0.22, 1.0)
	parallax_l1.repeat_size = Vector2(2688.0, 0.0)
	parallax_l1.repeat_times = 4
	add_child(parallax_l1)

	var mtn_sp := Sprite2D.new()
	mtn_sp.centered = false
	mtn_sp.texture = bg_tex
	mtn_sp.scale = Vector2(1.0, 1.04)
	mtn_sp.position = Vector2(0.0, -38.0)
	parallax_l1.add_child(mtn_sp)

	# L2: Asymmetric Mid-Distance Towering Song Monolith Peaks + Billowy Cloud-Tufts (strictly 0 `flip_h` butterfly symmetry!)
	parallax_l2 = Parallax2D.new()
	parallax_l2.name = "L2_MidValleyPeaksAndMist"
	parallax_l2.scroll_scale = Vector2(0.50, 1.0)
	add_child(parallax_l2)

	if peak_tex != null:
		var peak_placements := [
			Vector4(440.0, 395.0, 0.94, 0.72),
			Vector4(1690.0, 372.0, 1.06, 0.76),
			Vector4(3020.0, 405.0, 0.90, 0.68),
			Vector4(4360.0, 365.0, 1.10, 0.78),
			Vector4(5520.0, 388.0, 0.96, 0.74),
		]
		for pp in peak_placements:
			var psp := Sprite2D.new()
			psp.texture = peak_tex
			psp.flip_h = false # Strictly zero mirror symmetry!
			psp.scale = Vector2(pp.z, pp.z * 1.04)
			psp.position = Vector2(pp.x, pp.y)
			psp.modulate = Color(0.95, 0.96, 0.95, pp.w)
			parallax_l2.add_child(psp)

	# Organic drifting high-altitude valley cloud-tufts — STRICTLY restricted to high-altitude `1-2` & `1-3` (`X_L2 in 1560..3620` -> `X_world in 3120..7240`)!
	# ZERO L2 white cloud-sea in low-elevation `1-1` mountain foot or `1-4` valley stream!
	var cloud_tuft_xs := [1580.0, 2460.0, 3280.0]
	for idx_c in range(cloud_tuft_xs.size()):
		var cx := float(cloud_tuft_xs[idx_c])
		var cw := 1120.0 + float((idx_c * 137) % 220)
		var ch := 240.0 + float((idx_c * 53) % 50)
		var mist_tuft := ColorRect.new()
		mist_tuft.position = Vector2(cx, 335.0 + float((idx_c % 3) * 22))
		mist_tuft.size = Vector2(cw, ch)
		mist_tuft.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var mist_mat := ShaderMaterial.new()
		mist_mat.shader = mist_sh
		mist_mat.set_shader_parameter("u_mist_color", Color(0.942, 0.928, 0.892, 0.56))
		mist_mat.set_shader_parameter("u_speed", 0.014 + float(idx_c % 3) * 0.003)
		mist_mat.set_shader_parameter("u_density", 0.68)
		mist_mat.set_shader_parameter("u_scale", 3.4)
		mist_mat.set_shader_parameter("u_aspect", cw / ch)
		mist_mat.set_shader_parameter("u_edge_fade_x", 0.24)
		mist_tuft.material = mist_mat
		parallax_l2.add_child(mist_tuft)


# ---------------------------------------------------------------------------
# L3 (scroll_scale = 1.00): Continuous 10800px Handscroll, Shadows, Puzzles & Traveler
# ---------------------------------------------------------------------------
func _build_l3_main_handscroll() -> void:
	main_l3 = Node2D.new()
	main_l3.name = "L3_MainPlayScroll"
	add_child(main_l3)

	rear_walls_root = Node2D.new()
	rear_walls_root.name = "L3a_ReceivingMountainWalls"
	main_l3.add_child(rear_walls_root)

	shadow_engine = Ch1ShadowEngine.new()
	shadow_engine.name = "L3b_WetInkShadowEngine"
	shadow_engine.configure_cloud_wall_rect(cloud_wall_1_3_rect)
	shadow_engine.bridge_newly_connected.connect(_on_shadow_bridge_connected)
	main_l3.add_child(shadow_engine)

	terrain_art_root = Node2D.new()
	terrain_art_root.name = "L3c_HandPaintedSongTerrainAndProps"
	main_l3.add_child(terrain_art_root)

	terrain_body = StaticBody2D.new()
	terrain_body.name = "SolidCliffCollision"
	terrain_body.collision_layer = 1
	terrain_body.collision_mask = 0
	main_l3.add_child(terrain_body)

	ripple_root = Node2D.new()
	ripple_root.name = "FootWetInkRipples"
	main_l3.add_child(ripple_root)

	fx_root = Node2D.new()
	fx_root.name = "InkAndWaterFX"
	main_l3.add_child(fx_root)

	fg_occluder_root = Node2D.new()
	fg_occluder_root.name = "L3d_ForegroundDepthInterleaving"
	fg_occluder_root.z_index = 13 # Above traveler (`z_index = 10`) & spirit bird (`z_index = 11`)!
	main_l3.add_child(fg_occluder_root)

	_build_section_1_1()
	_build_section_1_2()
	_build_section_1_3()
	_build_section_1_4()

	_build_traveler_and_spirit_bird()
	_build_world_calligraphy_prompt()
	_build_camera_2d()


func _sample_rolling_spline(ctrl_pts: PackedVector2Array, step_px: float = 18.0) -> PackedVector2Array:
	if ctrl_pts.size() < 2:
		return ctrl_pts
	var dense := PackedVector2Array()
	for i in range(ctrl_pts.size() - 1):
		var p0 := ctrl_pts[i]
		var p1 := ctrl_pts[i + 1]
		var seg_w := maxf(1.0, absf(p1.x - p0.x))
		var n_sub := maxi(1, int(ceil(seg_w / step_px)))
		for s in range(n_sub):
			var t := float(s) / float(n_sub)
			# Cosine smooth-step preserves exact control-point anchor heights with zero overshoot!
			var st := 0.5 - 0.5 * cos(t * PI)
			var x := lerpf(p0.x, p1.x, t)
			var y := lerpf(p0.y, p1.y, st)
			if seg_w >= 85.0:
				# Micro organic earthen/stone undulation vanishing to 0.0 at control endpoints
				y += sin(t * PI) * sin(x * 0.037 + 0.8) * 3.2
			dense.append(Vector2(x, y))
	dense.append(ctrl_pts[ctrl_pts.size() - 1])
	return dense


func _add_rolling_mountain_slope(
	ctrl_pts: PackedVector2Array,
	style: float = 0.0,
	one_way: bool = false,
	dress_flora: bool = true,
	stepped_left_cap: bool = false,
	crag_right_cap: bool = false,
	ground_mode: float = 0.0,
	fade_left_override: float = -1.0,
	fade_right_override: float = -1.0
) -> void:
	var pts := _sample_rolling_spline(ctrl_pts, 18.0)
	var n := pts.size()
	if n < 2:
		return

	# 1. Exact convex segment physics colliders matching the smooth spline surface 1:1
	for i in range(n - 1):
		var a := pts[i]
		var b := pts[i + 1]
		if b.x - a.x < 0.5:
			continue
		var col := CollisionPolygon2D.new()
		if one_way:
			col.polygon = PackedVector2Array([
				a, b, b + Vector2(0.0, 22.0), a + Vector2(0.0, 22.0)
			])
			col.one_way_collision = true
			col.one_way_collision_margin = 12.0
		else:
			col.polygon = PackedVector2Array([
				a, b, Vector2(b.x, 820.0), Vector2(a.x, 820.0)
			])
		terrain_body.add_child(col)

	# 2. Vertical-column triangle-strip ArrayMesh with world-space Northern Song `ch1_2d_terrain.gdshader`!
	# Guarantees linear `UV.y = depth_px` across hills and valleys with 0 concave polygon distortion!
	var bot_y := (maxf(pts[0].y, pts[n - 1].y) + 185.0) if one_way else 755.0
	var verts := PackedVector2Array()
	var uvs := PackedVector2Array()
	for i in range(n - 1):
		var p0 := pts[i]
		var p1 := pts[i + 1]
		# If `stepped_left_cap` is true (`cliff_stepped.png` diagonal stone stairs on left), recess the visual mesh
		# behind the staircase slope over the first 122px so ZERO dark inverted-triangle slab ever pokes out!
		if stepped_left_cap:
			if p0.x - pts[0].x < 122.0:
				p0.y += lerpf(118.0, 0.0, clampf((p0.x - pts[0].x) / 122.0, 0.0, 1.0))
			if p1.x - pts[0].x < 122.0:
				p1.y += lerpf(118.0, 0.0, clampf((p1.x - pts[0].x) / 122.0, 0.0, 1.0))
		var b0 := Vector2(p0.x, maxf(p0.y + 52.0, bot_y))
		var b1 := Vector2(p1.x, maxf(p1.y + 52.0, bot_y))
		var u0 := p0.x / 256.0
		var u1 := p1.x / 256.0

		verts.append(p0)
		verts.append(p1)
		verts.append(b1)
		uvs.append(Vector2(u0, 0.0))
		uvs.append(Vector2(u1, 0.0))
		uvs.append(Vector2(u1, b1.y - p1.y))

		verts.append(p0)
		verts.append(b1)
		verts.append(b0)
		uvs.append(Vector2(u0, 0.0))
		uvs.append(Vector2(u1, b1.y - p1.y))
		uvs.append(Vector2(u0, b0.y - p0.y))

	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_TEX_UV] = uvs
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)

	var mi := MeshInstance2D.new()
	mi.mesh = mesh
	var mat := ShaderMaterial.new()
	mat.shader = _terrain_shader
	mat.set_shader_parameter("u_rock_cun_tex", _tex_rock_cun)
	mat.set_shader_parameter("u_bluestone_tex", _tex_bluestone)
	mat.set_shader_parameter("u_style", style)
	mat.set_shader_parameter("u_ground_mode", ground_mode)
	mat.set_shader_parameter("u_x_bounds", Vector2(pts[0].x, pts[n - 1].x))
	var fl := (1.0 if pts[0].x > 0.0 else 0.0) if fade_left_override < 0.0 else fade_left_override
	var fr := (1.0 if pts[n - 1].x < 10700.0 else 0.0) if fade_right_override < 0.0 else fade_right_override
	mat.set_shader_parameter("u_fade_flanks", Vector2(fl, fr))
	mi.material = mat
	terrain_art_root.add_child(mi)

	# 3. Hand-painted axe-cut cliff-rim boulders & mossy trail accents (`0` repetitive identical cliff blocks!)
	var tex_step := load("res://assets/ch1_2d/cliff_stepped.png") as Texture2D
	var tex_moss := load("res://assets/ch1_2d/fg_moss_rock.png") as Texture2D
	if stepped_left_cap and tex_step != null:
		var sp_l := Sprite2D.new()
		sp_l.texture = tex_step
		var sy := 0.86
		sp_l.scale = Vector2(0.84, sy)
		sp_l.position = Vector2(pts[0].x + 115.0, pts[0].y + float(tex_step.get_height()) * sy * 0.5 - 16.0 * sy)
		terrain_art_root.add_child(sp_l)
	elif tex_moss != null and pts[0].x > 20.0:
		var mr_l := Sprite2D.new()
		mr_l.texture = tex_moss
		mr_l.scale = Vector2(0.68, 0.72)
		mr_l.position = Vector2(pts[0].x + 42.0, pts[0].y + 42.0)
		terrain_art_root.add_child(mr_l)

	if crag_right_cap and tex_moss != null:
		var pend := pts[n - 1]
		var mr_r := Sprite2D.new()
		mr_r.texture = tex_moss
		mr_r.scale = Vector2(0.76, 0.82)
		mr_r.modulate = Color(0.92, 0.94, 0.94, 0.96)
		mr_r.position = Vector2(pend.x - 46.0, pend.y + 46.0)
		terrain_art_root.add_child(mr_r)

	if dress_flora and tex_moss != null:
		var span := pts[n - 1].x - pts[0].x
		var count := int(span / 290.0)
		for k in range(count):
			var sample_idx := clampi(int(round(float(k + 1) / float(count + 1) * float(n - 1))), 1, n - 2)
			var sp_pt := pts[sample_idx]
			var rock_acc := Sprite2D.new()
			rock_acc.texture = tex_moss
			var r_sc := 0.44 + float((k * 37 + int(sp_pt.x)) % 28) * 0.01
			rock_acc.scale = Vector2(r_sc, r_sc * (0.85 + float(k % 3) * 0.1))
			var shade := 0.84 + float((k * 19) % 16) * 0.01
			rock_acc.modulate = Color(shade, shade * 1.01, shade * 1.02, 0.92)
			rock_acc.position = sp_pt + Vector2(0.0, 28.0 + float((k * 23) % 36))
			terrain_art_root.add_child(rock_acc)
			if (k % 2) == 1:
				_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/plum_petals.png", sp_pt + Vector2(18.0, 3.0), 30.0 + float((k % 3) * 5))


func _add_solitary_crag_island(x0: float, x1: float, y_top: float) -> void:
	var poly := CollisionPolygon2D.new()
	poly.polygon = PackedVector2Array([
		Vector2(x0, y_top), Vector2(x1, y_top),
		Vector2(x1 + 6.0, 820.0), Vector2(x0 - 6.0, 820.0)
	])
	terrain_body.add_child(poly)

	var tex_crag := load("res://assets/ch1_2d/crag_island.png") as Texture2D
	var sp := Sprite2D.new()
	sp.texture = tex_crag
	var span := x1 - x0
	var sc := maxf(0.74, (span + 26.0) / float(tex_crag.get_width()))
	sp.scale = Vector2(sc, maxf(1.08, sc))
	sp.position = Vector2((x0 + x1) * 0.5, y_top + float(tex_crag.get_height()) * sp.scale.y * 0.5 - 14.0)
	terrain_art_root.add_child(sp)


func _add_painted_stone_ramp(x0: float, y0: float, x1: float, y1: float, one_way: bool = false) -> void:
	# Walkable carved bluestone steps using `cliff_stepped.png`
	var poly := CollisionPolygon2D.new()
	if one_way:
		poly.polygon = PackedVector2Array([
			Vector2(x0, y0), Vector2(x1, y1),
			Vector2(x1, y1 + 22.0), Vector2(x0, y0 + 22.0)
		])
		poly.one_way_collision = true
		poly.one_way_collision_margin = 10.0
	else:
		poly.polygon = PackedVector2Array([
			Vector2(x0, y0), Vector2(x1, y1),
			Vector2(x1, 820.0), Vector2(x0, 820.0)
		])
	terrain_body.add_child(poly)

	var tex_step := load("res://assets/ch1_2d/cliff_stepped.png") as Texture2D
	var sp := Sprite2D.new()
	sp.texture = tex_step
	var w := absf(x1 - x0) + 70.0
	var h := absf(y1 - y0) + 125.0
	var sx := w / float(tex_step.get_width())
	var sy := maxf(sx * 0.92, h / float(tex_step.get_height()))
	sp.scale = Vector2(sx, sy)
	sp.flip_h = (y1 > y0)
	var min_y := minf(y0, y1)
	sp.position = Vector2((x0 + x1) * 0.5, min_y + float(tex_step.get_height()) * sy * 0.5 - 18.0 * sy)
	terrain_art_root.add_child(sp)


func _add_rear_receiving_monolith_peak(center_x: float, top_y: float, target_w: float, target_h: float, variant_idx: int = 0, alpha_val: float = 0.94) -> void:
	# Independent soaring Blender 5.3 Cycles Northern Song monolith peak (`receiving_massif_a/b/c.png`, Benchmark: Reference Image A!)
	# Placed ONLY behind shadow-bridged chasms — leaving open Xuan sky, warm-white sun disc & distant misty saddles on the flanks!
	var massif_paths := [
		"res://assets/ch1_2d/receiving_massif_a.png",
		"res://assets/ch1_2d/receiving_massif_b.png",
		"res://assets/ch1_2d/receiving_massif_c.png",
	]
	var m_tex := load(massif_paths[posmod(variant_idx, 3)]) as Texture2D
	if m_tex == null:
		return
	var msp := Sprite2D.new()
	msp.texture = m_tex
	msp.centered = false
	msp.flip_h = false # Strictly never mirrored!
	msp.scale = Vector2(target_w / float(m_tex.get_width()), target_h / float(m_tex.get_height()))
	msp.position = Vector2(center_x - target_w * 0.5, top_y)
	msp.modulate = Color(1.0, 1.0, 1.0, clampf(alpha_val, 0.0, 1.0))
	rear_walls_root.add_child(msp)


func _add_towering_canyon_belly(center_x: float, top_y: float, target_w: float, target_h: float, with_waterfall: bool = false, alpha_val: float = 0.96) -> void:
	# Monumental Northern Song deep-canyon mountain belly (`canyon_belly_flank_a/b.png`) extending straight OUT past `Y = 0` (top of screen!),
	# wrapping the tiny traveler inside towering mountain flanks with distant cliff pines & a slender high-cliff waterfall!
	var p := "res://assets/ch1_2d/canyon_belly_flank_b.png" if with_waterfall else "res://assets/ch1_2d/canyon_belly_flank_a.png"
	var tex := load(p) as Texture2D
	if tex == null:
		return
	var sp := Sprite2D.new()
	sp.texture = tex
	sp.centered = false
	sp.scale = Vector2(target_w / float(tex.get_width()), target_h / float(tex.get_height()))
	sp.position = Vector2(center_x - target_w * 0.5, top_y)
	sp.modulate = Color(1.0, 1.0, 1.0, clampf(alpha_val, 0.0, 1.0))
	rear_walls_root.add_child(sp)


func _add_overhanging_corner_canopy(parent: Node2D, world_pos: Vector2, is_right: bool, target_w: float = 420.0, opacity: float = 0.92, sway_amp: float = 5.5) -> Sprite2D:
	var p := "res://assets/ch1_2d/canopy_overhang_right.png" if is_right else "res://assets/ch1_2d/canopy_overhang_left.png"
	var tex := load(p) as Texture2D
	if tex == null:
		return null
	var sp := Sprite2D.new()
	sp.texture = tex
	sp.centered = false
	var sc := target_w / float(tex.get_width())
	sp.scale = Vector2(sc, sc)
	sp.position = world_pos
	sp.modulate = Color(0.95, 0.98, 0.95, opacity)
	if sway_amp > 0.01:
		var sm := ShaderMaterial.new()
		sm.shader = load("res://shaders/ch1_2d_sway.gdshader") as Shader
		sm.set_shader_parameter("u_sway_amp", sway_amp)
		sm.set_shader_parameter("u_hang_down", 1.0)
		sm.set_shader_parameter("u_phase", fmod(absf(world_pos.x) * 0.011, TAU))
		sp.material = sm
	parent.add_child(sp)
	return sp


func _place_prop_sprite(parent: Node2D, tex_path: String, foot_pos: Vector2, target_h: float, flip_x: bool = false, sway_amp: float = 0.0) -> Sprite2D:
	var tex := load(tex_path) as Texture2D
	var sp := Sprite2D.new()
	sp.texture = tex
	var sc := target_h / maxf(1.0, float(tex.get_height()))
	sp.scale = Vector2(sc, sc)
	sp.flip_h = flip_x
	sp.position = Vector2(foot_pos.x, foot_pos.y - target_h * 0.5 + 4.0)
	if sway_amp > 0.01:
		var sm := ShaderMaterial.new()
		sm.shader = load("res://shaders/ch1_2d_sway.gdshader") as Shader
		sm.set_shader_parameter("u_sway_amp", sway_amp)
		sm.set_shader_parameter("u_phase", fmod(foot_pos.x * 0.013, TAU))
		sp.material = sm
	parent.add_child(sp)
	return sp


# ---------------------------------------------------------------------------
# Section 1-1: `雾麓青石径` (`X: 0 .. 2500`)
# ---------------------------------------------------------------------------
func _build_section_1_1() -> void:
	# Left boundary invisible stopper at X = 40
	var left_wall := CollisionShape2D.new()
	var wshape := WorldBoundaryShape2D.new()
	wshape.normal = Vector2.RIGHT
	wshape.distance = 40.0
	left_wall.shape = wshape
	terrain_body.add_child(left_wall)

	# 0. Continuous Low-Elevation Mountain-Foot Forest Earth Backing (`X: -80..2600, Y: 548..755`):
	# Guarantees ZERO cream-white background leak anywhere along 1-1's lower slopes or beneath `cliff_stepped.png`!
	var base_1_1_earth := Polygon2D.new()
	base_1_1_earth.polygon = PackedVector2Array([
		Vector2(-80.0, 548.0), Vector2(2600.0, 548.0),
		Vector2(2600.0, 755.0), Vector2(-80.0, 755.0)
	])
	base_1_1_earth.color = Color(0.155, 0.185, 0.168, 1.0)
	rear_walls_root.add_child(base_1_1_earth)
	for gorge_band in [Vector2(540.0, 930.0), Vector2(1380.0, 1560.0), Vector2(1760.0, 2260.0)]:
		for gx_i in range(4):
			var rx := lerpf(gorge_band.x + 35.0, gorge_band.y - 35.0, float(gx_i) / 3.0)
			var gr := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/fg_moss_rock.png", Vector2(rx, 695.0 + float((gx_i % 2) * 24)), 135.0)
			gr.modulate = Color(0.46, 0.52, 0.46, 0.96)
			var gb := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(rx + 26.0, 742.0), 195.0, gx_i % 2 == 1, 4.0)
			gb.modulate = Color(0.26, 0.34, 0.28, 0.88)

	# 1. Rolling Northern Song Bluestone Forest Slope (`ground_mode = 1.0`, >= 105px solid horizontal overlap under `cliff_stepped.png` at X=1430..1535!)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(-60.0, 508.0), Vector2(115.0, 526.0), Vector2(220.0, 538.0),
		Vector2(385.0, 530.0), Vector2(525.0, 540.0), Vector2(620.0, 540.0)
	]), 0.0, false, true, false, true, 1.0)

	# Extended right end from 1445 -> 1535 (`105px >= 60px` overlap with 1430 plateau, `fade_right = 0.0` -> ZERO vertical crack!)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(870.0, 540.0), Vector2(975.0, 535.0), Vector2(1072.0, 540.0),
		Vector2(1182.0, 540.0), Vector2(1320.0, 544.0), Vector2(1435.0, 542.0), Vector2(1535.0, 542.0)
	]), 0.0, false, true, false, false, 1.0, 1.0, 0.0)

	# Steep 150px High Cliff Plateau (`X: 1430..1820, Y=390`, `fade_left = 0.0` so lower slope base locks seamlessly with 105px overlap!)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(1430.0, 390.0), Vector2(1520.0, 387.0), Vector2(1610.0, 390.0),
		Vector2(1725.0, 388.0), Vector2(1820.0, 390.0)
	]), 1.0, false, false, true, true, 1.0, 0.0, 1.0)

	# Continuous Winding Forested Mountain Trail bridging 1-1 Far Shore (`2190@420`) climbing up toward 1-2 High Cliff (`3340@520`)!
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(2190.0, 420.0), Vector2(2245.0, 420.0), Vector2(2360.0, 434.0),
		Vector2(2485.0, 482.0), Vector2(2580.0, 518.0)
	]), 0.0, false, true, false, false, 1.0)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(2565.0, 518.0), Vector2(2635.0, 520.0),
		Vector2(2785.0, 512.0), Vector2(2960.0, 522.0), Vector2(3145.0, 513.0),
		Vector2(3305.0, 518.0), Vector2(3340.0, 520.0)
	]), 0.0, false, true, false, true, 0.0)

	# Monumental Deep-Canyon Mountain Bellies (`山腹顶出画框`! `top_y = -95px` so craggy mountain flanks soar straight out past `Y = 0`!)
	# Leaves open sky window around `X = 760..1020` so the warm-white ink-halo sun disc at `20°` (`X_screen ~ 280`) shines unobstructed!
	_add_towering_canyon_belly(355.0, -85.0, 880.0, 810.0, false, 0.93)
	_add_towering_canyon_belly(1495.0, -95.0, 1180.0, 835.0, true, 0.96) # Soaring mountain belly + slender distant ribbon waterfall behind 1-1 slope!
	_add_towering_canyon_belly(2245.0, -75.0, 860.0, 795.0, false, 0.92)

	# Roadside Early-Spring Mixed Woodland Groves (`错落高大早春杂树林`) + Grounded Bottom-Edge Forest Boulders & Bamboo
	var wt1 := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_a.png", Vector2(255.0, 540.0), 340.0, false, 4.0)
	wt1.modulate = Color(0.92, 0.95, 0.92, 0.86)
	var wt2 := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_b.png", Vector2(965.0, 546.0), 355.0, false, 4.5)
	wt2.modulate = Color(0.90, 0.94, 0.90, 0.85)
	var wt3 := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_a.png", Vector2(1725.0, 396.0), 310.0, true, 4.0)
	wt3.modulate = Color(0.92, 0.95, 0.92, 0.86)
	var wt4 := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_b.png", Vector2(2385.0, 468.0), 335.0, false, 4.5)
	wt4.modulate = Color(0.92, 0.95, 0.92, 0.88)

	# Foreground bottom-edge mossy rocks & woodland shrubs anchoring 1-1's screen bottom (`z = 13`)
	for fg_x in [180.0, 725.0, 1085.0, 1545.0, 2120.0]:
		var fgr := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/fg_moss_rock.png", Vector2(fg_x, 736.0), 92.0)
		fgr.modulate = Color(0.42, 0.48, 0.42, 0.94)
	var fg_b1 := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(650.0, 742.0), 235.0, false, 7.5)
	fg_b1.modulate = Color(0.18, 0.23, 0.20, 0.86)

	# Scenic opening bamboo, mossy rocks & upright cliff pine #1 (`初识影桥`)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(135.0, 532.0), 285.0, false, 6.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/stone_lamp_pillar.png", Vector2(315.0, 538.0), 118.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_upright.png", Vector2(582.0, 546.0), 268.0, false, 3.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(2460.0, 488.0), 255.0, false, 5.5)

	shadow_engine.register_caster({
		"id": "c11_chasm1_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_upright",
		"origin": Vector2(586.0, 540.0),
		"receiver_rect": Rect2(535.0, 310.0, 430.0, 360.0),
		"height_eff": 485.0,
		"facing_dir": 1.0,
		"gap_start_x": 620.0,
		"gap_end_x": 875.0,
		"target_top_y": 540.0,
	})

	# 1-1B: 35-deg Slanted Dwarf Pine + Stone Lamp Pillar at Steep Cliff Foot (`斜影成坡`)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(1078.0, 545.0), 192.0, false, 2.5)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/stone_lamp_pillar.png", Vector2(1182.0, 544.0), 132.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/plum_petals.png", Vector2(1210.0, 545.0), 34.0)

	shadow_engine.register_caster({
		"id": "c11_slope_pine",
		"mode": "slope_1_1",
		"sprite_kind": "slope_pine_lamp",
		"origin": Vector2(1072.0, 540.0),
		"secondary_origin": Vector2(1182.0, 540.0),
		"receiver_rect": Rect2(995.0, 235.0, 515.0, 430.0),
		"gap_start_x": 1072.0,
		"gap_end_x": 1434.0,
		"target_top_y": 390.0,
	})

	# 1-1C: High Plateau Ancient Bluestone Pressure Mechanism + Far-Shore Rising Stone Stele (`机括升碑渡渊`)
	plate_1_1_sprite = Node2D.new()
	plate_1_1_sprite.position = Vector2(1610.0, 390.0)
	var plate_slab := Sprite2D.new()
	plate_slab.texture = load("res://assets/ch1_2d/inkstone_table.png") as Texture2D
	plate_slab.scale = Vector2(0.32, 0.16)
	plate_slab.position = Vector2(0.0, -4.0)
	plate_1_1_sprite.add_child(plate_slab)
	terrain_art_root.add_child(plate_1_1_sprite)

	stele_1_1_sprite = _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/stone_stele.png", Vector2(2232.0, 424.0), 226.0)
	stele_1_1_sprite.position.y += 145.0 # Sunken until mechanism stepped on!

	shadow_engine.register_caster({
		"id": "c11_stele_bridge",
		"enabled": false,
		"mode": "parallel_bridge",
		"sprite_kind": "stele",
		"origin": Vector2(2228.0, 420.0),
		"receiver_rect": Rect2(1730.0, 255.0, 550.0, 375.0),
		"height_eff": 690.0,
		"facing_dir": -1.0,
		"gap_start_x": 2190.0,
		"gap_end_x": 1814.0,
		"target_top_y": 390.0,
	})


# ---------------------------------------------------------------------------
# Section 1-2: `远山双松崖` (`X: 2500 .. 5200`)
# ---------------------------------------------------------------------------
func _build_section_1_2() -> void:
	# Left entry slope (2190..3340) already curves seamlessly from 1-1!
	# High Bird Stone Niche Outcrop (2835..2965, Y=412, one-way), Solitary Mid-Chasm Crag Island (3810..3910, Y=520),
	# and Continuous Rolling Mountain Slope across Right Dual-Pine Ridge into 1-3 (`4380..5425`)!
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(2835.0, 412.0), Vector2(2900.0, 411.0), Vector2(2965.0, 412.0)
	]), 1.0, true, false, true, false)

	_add_solitary_crag_island(3810.0, 3910.0, 520.0)

	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(4380.0, 520.0), Vector2(4420.0, 517.0), Vector2(4610.0, 506.0),
		Vector2(4810.0, 516.0), Vector2(5015.0, 498.0), Vector2(5165.0, 492.0),
		Vector2(5280.0, 498.0), Vector2(5395.0, 500.0), Vector2(5425.0, 500.0)
	]), 0.0, false, true, false, true)

	# Staggered Northern Song receiving monolith spires behind 1-2 Niche & Dual-Pine Chasm (with natural sky saddles — ZERO horizontal curtain!)
	_add_rear_receiving_monolith_peak(2785.0, 115.0, 640.0, 595.0, 2, 0.91)
	_add_rear_receiving_monolith_peak(3615.0, 52.0, 760.0, 658.0, 0, 0.94)
	_add_rear_receiving_monolith_peak(4195.0, 88.0, 740.0, 622.0, 1, 0.93)

	# 1-2A: Crag + Dwarf Slanted Pine casting slope shadow up to the Trapped Spirit Bird Niche (2895, 412)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(2635.0, 524.0), 178.0, false, 2.5)
	shadow_engine.register_caster({
		"id": "c12_niche_slope",
		"mode": "slope_1_1",
		"sprite_kind": "niche_pine",
		"origin": Vector2(2635.0, 520.0),
		"receiver_rect": Rect2(2585.0, 280.0, 395.0, 360.0),
		"gap_start_x": 2635.0,
		"gap_end_x": 2846.0,
		"target_top_y": 403.0,
	})

	# Dark residual-ink dry vines trapping the Spirit Bird at `(2900, 392)`
	niche_vines_node = Node2D.new()
	niche_vines_node.position = Vector2(2900.0, 394.0)
	for k in range(5):
		var vine := Line2D.new()
		vine.width = 2.6
		vine.default_color = Color(0.11, 0.13, 0.15, 0.88)
		var off := float(k - 2) * 8.5
		vine.points = PackedVector2Array([
			Vector2(off - 10.0, 18.0),
			Vector2(off + sin(float(k) * 1.7) * 9.0, -4.0),
			Vector2(off + 8.0, -26.0)
		])
		niche_vines_node.add_child(vine)
	terrain_art_root.add_child(niche_vines_node)

	# 1-2B: Dual Slender Cliff Pines with Articulated Bendable Branches (`pine_slender_trunk` + `pine_slender_branch`)!
	pine_1_2_left_branch_pivot = _build_articulated_slender_pine(Vector2(3302.0, 524.0), 275.0, false)
	pine_1_2_right_branch_pivot = _build_articulated_slender_pine(Vector2(4418.0, 524.0), 275.0, true)

	shadow_engine.register_caster({
		"id": "c12_left_slender_pine",
		"mode": "dual_pine_1_2",
		"sprite_kind": "slender_pine",
		"origin": Vector2(3305.0, 517.0),
		"receiver_rect": Rect2(3160.0, 260.0, 1420.0, 440.0),
		"facing_dir": 1.0,
		"gap_start_x": 3340.0,
		"gap_end_x": 3814.0,
		"target_top_y": 514.0,
	})

	shadow_engine.register_caster({
		"id": "c12_right_slender_pine",
		"mode": "dual_pine_1_2",
		"sprite_kind": "slender_pine",
		"origin": Vector2(4415.0, 515.0),
		"receiver_rect": Rect2(3160.0, 260.0, 1420.0, 440.0),
		"facing_dir": -1.0,
		"gap_start_x": 4380.0,
		"gap_end_x": 3906.0,
		"target_top_y": 515.0,
	})

	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/stone_lamp_pillar.png", Vector2(4720.0, 514.0), 124.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(4960.0, 506.0), 255.0, false, 5.5)


func _build_articulated_slender_pine(foot_pos: Vector2, target_h: float, mirrored: bool) -> Node2D:
	# Uses exact fork metadata from `build_ch1_2d_assets.py`:
	# full_size=[365, 318], fork_in_trunk=[153, 125], branch_size=[221, 87], fork_offset_in_branch=[9, 30]
	var tex_trunk := load("res://assets/ch1_2d/pine_slender_trunk.png") as Texture2D
	var tex_branch := load("res://assets/ch1_2d/pine_slender_branch.png") as Texture2D
	var sc := target_h / float(tex_trunk.get_height())
	var dir_x := -1.0 if mirrored else 1.0

	var root := Node2D.new()
	root.position = foot_pos
	terrain_art_root.add_child(root)

	var trunk_sp := Sprite2D.new()
	trunk_sp.texture = tex_trunk
	trunk_sp.centered = false
	trunk_sp.scale = Vector2(sc * dir_x, sc)
	trunk_sp.position = Vector2(-148.0 * sc * dir_x, -target_h + 4.0)
	root.add_child(trunk_sp)

	var pivot := Node2D.new()
	pivot.name = "SlenderBranchPivot"
	pivot.position = trunk_sp.position + Vector2(153.0 * sc * dir_x, 125.0 * sc)
	root.add_child(pivot)

	var branch_sp := Sprite2D.new()
	branch_sp.texture = tex_branch
	branch_sp.centered = false
	branch_sp.scale = Vector2(sc * dir_x, sc)
	branch_sp.position = Vector2(-9.0 * sc * dir_x, -30.0 * sc)
	pivot.add_child(branch_sp)

	# Record perch tip marker at outer end of slender branch
	var tip_marker := Marker2D.new()
	tip_marker.name = "BirdPerchTip"
	tip_marker.position = Vector2(172.0 * sc * dir_x, 22.0 * sc)
	pivot.add_child(tip_marker)

	return pivot


# ---------------------------------------------------------------------------
# Section 1-3: `崖亭青石阶` (`X: 5200 .. 8100` · Chapter 1 Climax!)
# ---------------------------------------------------------------------------
func _build_section_1_3() -> void:
	# Upper Entry Slope (4380..5425) flows continuously from 1-2!
	# Cliff-Belly Low Pavilion Valley Floor (5440..5975, Y~648) -> Carved Bluestone Return Stairs (5785..5965, Y=648->500, one-way)
	# -> Main Cloud-Gate Terrace (5840..6220, Y=500, one-way over steps)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(5440.0, 646.0), Vector2(5560.0, 645.0), Vector2(5715.0, 648.0),
		Vector2(5860.0, 646.0), Vector2(5975.0, 648.0)
	]), 0.0, false, false, false, false)
	_add_painted_stone_ramp(5785.0, 648.0, 5965.0, 500.0, true)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(5840.0, 500.0), Vector2(5895.0, 500.0), Vector2(6015.0, 500.0),
		Vector2(6158.0, 500.0), Vector2(6220.0, 500.0)
	]), 1.0, true, false, false, true)

	# High Cliff Pavilion Mountain Ridge (`6760..7960`, high-altitude `ground_mode=0.0`) descending into 1-4 Valley Stream Shoreline (`7945..8455`, `ground_mode=2.0`)!
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(6760.0, 395.0), Vector2(6920.0, 393.0), Vector2(7110.0, 395.0),
		Vector2(7360.0, 389.0), Vector2(7580.0, 396.0), Vector2(7765.0, 444.0),
		Vector2(7960.0, 502.0)
	]), 0.0, false, true, true, false, 0.0)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(7945.0, 498.0), Vector2(8120.0, 536.0), Vector2(8180.0, 538.0),
		Vector2(8315.0, 534.0), Vector2(8422.0, 540.0), Vector2(8455.0, 540.0)
	]), 2.0, false, true, false, true, 2.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(7830.0, 470.0), 255.0, false, 6.0)

	# Downward pine shadow ramp into Cliff-Belly Low Pavilion (`(5390, 500) -> (5560, 648)`)
	_add_rear_receiving_monolith_peak(5485.0, 215.0, 520.0, 495.0, 2, 0.89)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(5392.0, 504.0), 175.0, false, 2.0)
	shadow_engine.register_caster({
		"id": "c13_low_pav_descent",
		"mode": "parallel_bridge",
		"sprite_kind": "niche_pine",
		"origin": Vector2(5395.0, 500.0),
		"receiver_rect": Rect2(5345.0, 430.0, 280.0, 265.0),
		"height_eff": 240.0,
		"facing_dir": 1.0,
		"gap_start_x": 5420.0,
		"gap_end_x": 5545.0,
		"target_top_y": 644.0,
	})

	# Cliff-Belly Low Pavilion (`pavilion_low.png` + `z=13` foreground front columns/benches for Character-in-Painting depth interleaving!)
	pavilion_low_1_3_sprite = _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pavilion_low.png", Vector2(5715.0, 650.0), 228.0)
	if _tex_pav_low_fg_lamp != null:
		pavilion_low_1_3_fg_sprite = _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/pavilion_low_fg.png", Vector2(5715.0, 650.0), 228.0)

	# THE ROOTED NORTHERN SONG NATURAL CLOUD-GATE CAVERN CLIFF (`cloud_arch_cliff.png`, replacing floating Jiangnan white wall!)
	var wall_tex := load("res://assets/ch1_2d/cloud_arch_cliff.png") as Texture2D
	cloud_wall_1_3_sprite = Sprite2D.new()
	cloud_wall_1_3_sprite.name = "NaturalCloudGateCavernCliff"
	cloud_wall_1_3_sprite.texture = wall_tex
	cloud_wall_1_3_sprite.centered = false
	cloud_wall_1_3_sprite.position = cloud_wall_1_3_rect.position
	cloud_wall_1_3_sprite.scale = Vector2(
		cloud_wall_1_3_rect.size.x / float(wall_tex.get_width()),
		cloud_wall_1_3_rect.size.y / float(wall_tex.get_height())
	)
	rear_walls_root.add_child(cloud_wall_1_3_sprite)

	# Swirling mountain canyon cloud-mist around the rooted Cloud-Gate cavern base
	var cave_mist := ColorRect.new()
	cave_mist.position = Vector2(6160.0, 585.0)
	cave_mist.size = Vector2(720.0, 140.0)
	cave_mist.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var cm_mat := ShaderMaterial.new()
	cm_mat.shader = load("res://shaders/ch1_2d_mist.gdshader") as Shader
	cm_mat.set_shader_parameter("u_mist_color", Color(0.93, 0.92, 0.885, 0.54))
	cm_mat.set_shader_parameter("u_speed", 0.022)
	cm_mat.set_shader_parameter("u_density", 0.72)
	cm_mat.set_shader_parameter("u_aspect", 5.1)
	cm_mat.set_shader_parameter("u_edge_fade_x", 0.24)
	cave_mist.material = cm_mat
	rear_walls_root.add_child(cave_mist)

	# Ancient Stone Painting Table + Pine-Soot Inkstone (`inkstone_table.png` at X=5890, Y=500)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/inkstone_table.png", Vector2(5895.0, 504.0), 74.0)

	# Wooden Sliding Rail Stand (`lantern_rail_stand.png` sliding across X=6015..6102, Y=500)
	var rail_track := Line2D.new()
	rail_track.points = PackedVector2Array([Vector2(6000.0, 501.0), Vector2(6115.0, 501.0)])
	rail_track.width = 5.0
	rail_track.default_color = Color(0.18, 0.20, 0.21, 0.90)
	terrain_art_root.add_child(rail_track)

	rail_stand_1_3_node = Node2D.new()
	rail_stand_1_3_node.position = Vector2(6015.0, 502.0)
	terrain_art_root.add_child(rail_stand_1_3_node)
	_place_prop_sprite(rail_stand_1_3_node, "res://assets/ch1_2d/lantern_rail_stand.png", Vector2.ZERO, 134.0)

	rail_hanging_lantern_sprite = Sprite2D.new()
	rail_hanging_lantern_sprite.texture = load("res://assets/ch1_2d/lantern_vermilion.png") as Texture2D
	rail_hanging_lantern_sprite.scale = Vector2(0.18, 0.18)
	rail_hanging_lantern_sprite.position = Vector2(30.0, -76.0)
	rail_hanging_lantern_sprite.visible = false
	var r_glow := Sprite2D.new()
	r_glow.texture = _tex_radial_glow
	r_glow.modulate = Color(0.96, 0.36, 0.18, 0.55)
	r_glow.scale = Vector2(7.5, 7.5)
	rail_hanging_lantern_sprite.add_child(r_glow)
	rail_stand_1_3_node.add_child(rail_hanging_lantern_sprite)

	# 1-3 Incomplete Cliff Pine (`pine_13_base.png` + `pine_13_upper_dashed.png` -> `pine_13_upper_filled.png`)
	var tex_p13_base := load("res://assets/ch1_2d/pine_13_base.png") as Texture2D
	var p13_h := 242.0
	var p13_sc := p13_h / float(tex_p13_base.get_height())
	var p13_pos := Vector2(6162.0, 504.0 - p13_h * 0.5)

	var p13_base_sp := Sprite2D.new()
	p13_base_sp.texture = tex_p13_base
	p13_base_sp.scale = Vector2(p13_sc, p13_sc)
	p13_base_sp.position = p13_pos
	terrain_art_root.add_child(p13_base_sp)

	pine_1_3_dashed_sprite = Sprite2D.new()
	pine_1_3_dashed_sprite.texture = load("res://assets/ch1_2d/pine_13_upper_dashed.png") as Texture2D
	pine_1_3_dashed_sprite.scale = Vector2(p13_sc, p13_sc)
	pine_1_3_dashed_sprite.position = p13_pos
	terrain_art_root.add_child(pine_1_3_dashed_sprite)

	pine_1_3_filled_sprite = Sprite2D.new()
	pine_1_3_filled_sprite.texture = load("res://assets/ch1_2d/pine_13_upper_filled.png") as Texture2D
	pine_1_3_filled_sprite.scale = Vector2(p13_sc, p13_sc)
	pine_1_3_filled_sprite.position = p13_pos
	pine_1_3_filled_sprite.visible = false
	terrain_art_root.add_child(pine_1_3_filled_sprite)

	shadow_engine.register_caster({
		"id": "c13_cloud_wall_pine",
		"mode": "cloud_wall_1_3",
		"sprite_kind": "cloud_pine_13",
		"origin": Vector2(6158.0, 500.0),
		"receiver_rect": cloud_wall_1_3_rect,
		"use_cloud_wall_mask": true,
		"gap_start_x": 6215.0,
		"gap_end_x": 6762.0,
		"target_top_y": 395.0,
	})

	# High Cliff Lone Pavilion (`pavilion_high.png` crowning the upper terrace!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pavilion_high.png", Vector2(7110.0, 398.0), 305.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_upright.png", Vector2(7420.0, 399.0), 255.0, true, 2.5)


# ---------------------------------------------------------------------------
# Section 1-4: `幽涧春溪桥` (`X: 8100 .. 10800` · Pure 2D Finale + Zero-Spoiler Great Cliff)
# ---------------------------------------------------------------------------
func _build_section_1_4() -> void:
	# Left Pebbled Streambank (6760..8455) flows continuously down from 1-3!
	# Mid-Stream Broken Bridge Stone Pier (`8980..9165, Y=528`) & Rolling Pebbled Cottage Shoreline (`9595..10820`, `ground_mode = 2.0`: meets clear spring stream, ZERO white cloud-sea!)
	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(8980.0, 528.0), Vector2(9065.0, 526.0), Vector2(9142.0, 528.0), Vector2(9165.0, 528.0)
	]), 2.0, false, false, false, true, 2.0)

	_add_rolling_mountain_slope(PackedVector2Array([
		Vector2(9595.0, 536.0), Vector2(9765.0, 540.0), Vector2(9915.0, 526.0),
		Vector2(10045.0, 538.0), Vector2(10155.0, 531.0), Vector2(10245.0, 536.0),
		Vector2(10460.0, 538.0), Vector2(10820.0, 540.0)
	]), 2.0, false, true, false, false, 2.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(10255.0, 542.0), 255.0, false, 5.5)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/fg_moss_rock.png", Vector2(10025.0, 566.0), 64.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/fg_moss_rock.png", Vector2(10225.0, 568.0), 72.0)

	# Monumental Deep-Canyon Mountain Bellies (`山腹顶出画框`! Soaring straight past `Y = 0` behind waterwheel, stone arch bridge & cottage!)
	_add_towering_canyon_belly(8735.0, -90.0, 1180.0, 825.0, true, 0.94)  # With slender distant mountain waterfall!
	_add_towering_canyon_belly(9845.0, -85.0, 1160.0, 815.0, false, 0.92) # Deep valley mountain belly enveloping the thatched cottage!

	# Staggered Early-Spring Roadside Woodland Groves (`早春杂树林`) behind `1-4` stream banks & thatched cottage
	var wt14_a := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_b.png", Vector2(8255.0, 544.0), 345.0, false, 4.5)
	wt14_a.modulate = Color(0.91, 0.95, 0.91, 0.86)
	var wt14_b := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_a.png", Vector2(9635.0, 544.0), 335.0, false, 4.0)
	wt14_b.modulate = Color(0.91, 0.95, 0.91, 0.85)
	var wt14_c := _place_prop_sprite(rear_walls_root, "res://assets/ch1_2d/song_woodland_trees_b.png", Vector2(9965.0, 538.0), 350.0, true, 4.5)
	wt14_c.modulate = Color(0.92, 0.95, 0.92, 0.86)

	# Continuous Clear Celadon-Jade Spring Stream Surface (`X: 7980..10550, Y: 566..738` — fills entire bottom of 1-4, ZERO white cloud-sea!)
	var water_band := ColorRect.new()
	water_band.position = Vector2(7980.0, 566.0)
	water_band.size = Vector2(2580.0, 174.0)
	water_band.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var w_mat := ShaderMaterial.new()
	w_mat.shader = load("res://shaders/ch1_2d_stream_water.gdshader") as Shader
	w_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	water_band.material = w_mat
	rear_walls_root.add_child(water_band)

	# Shimmering Water Reflections of the Wooden Waterwheel, Thatched Cottage & Weeping Willows + Shallow Pebble Shoals!
	var water_refl_sh := load("res://shaders/ch1_2d_sway.gdshader") as Shader
	var cot_refl := Sprite2D.new()
	cot_refl.texture = load("res://assets/ch1_2d/cottage.png") as Texture2D
	var cot_sc := 226.0 / float(cot_refl.texture.get_height())
	cot_refl.scale = Vector2(cot_sc, -cot_sc * 0.56)
	cot_refl.position = Vector2(9775.0, 648.0)
	cot_refl.modulate = Color(0.58, 0.68, 0.66, 0.34)
	var cr_mat := ShaderMaterial.new()
	cr_mat.shader = water_refl_sh
	cr_mat.set_shader_parameter("u_sway_amp", 3.6)
	cr_mat.set_shader_parameter("u_sway_speed", 1.8)
	cr_mat.set_shader_parameter("u_hang_down", 1.0)
	cot_refl.material = cr_mat
	rear_walls_root.add_child(cot_refl)

	for wr_x in [8418.0, 10065.0]:
		var w_refl := Sprite2D.new()
		w_refl.texture = load("res://assets/ch1_2d/willow.png") as Texture2D
		var w_sc := 248.0 / float(w_refl.texture.get_height())
		w_refl.scale = Vector2(w_sc, -w_sc * 0.48)
		w_refl.position = Vector2(wr_x, 642.0)
		w_refl.modulate = Color(0.52, 0.66, 0.60, 0.30)
		w_refl.material = cr_mat
		rear_walls_root.add_child(w_refl)

	var ww_refl := Sprite2D.new()
	ww_refl.texture = load("res://assets/ch1_2d/waterwheel_rotor.png") as Texture2D
	ww_refl.scale = Vector2(0.86, -0.46)
	ww_refl.position = Vector2(8755.0, 652.0)
	ww_refl.modulate = Color(0.46, 0.56, 0.55, 0.28)
	ww_refl.material = cr_mat
	rear_walls_root.add_child(ww_refl)

	# Hand-painted shallow river pebble & mossy rock shoals (`river_pebble_shoal.png`) lining `1-4` shoreline & cottage bank!
	for shoal_x in [8210.0, 9055.0, 9740.0, 10135.0]:
		var sh_sp := _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/river_pebble_shoal.png", Vector2(shoal_x, 614.0), 108.0, int(shoal_x) % 2 == 1)
		sh_sp.modulate = Color(0.92, 0.95, 0.93, 0.90)
	for fg_sx in [8840.0, 9645.0, 10045.0]:
		var fgs := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/fg_moss_rock.png", Vector2(fg_sx, 738.0), 86.0)
		fgs.modulate = Color(0.38, 0.46, 0.44, 0.88)

	# 1-4A: Streamside Tender Willow (`willow.png` + `z=14` foreground hanging strands gently brushing across traveler's cloak!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/willow.png", Vector2(8418.0, 545.0), 255.0, false, 7.5)
	if ResourceLoader.exists("res://assets/ch1_2d/willow_fg_strands.png"):
		var wfg1 := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/willow_fg_strands.png", Vector2(8418.0, 545.0), 255.0, false, 8.5)
		wfg1.z_index = 1
		# Fine outer lower drooping willow strands (`z=14`) draping gracefully across the streamside trail (`X ~ 8440..8475`) so they lightly brush the traveler's cloak!
		var wfg1_low := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/willow_fg_strands.png", Vector2(8398.0, 588.0), 235.0, false, 9.0)
		wfg1_low.modulate = Color(0.94, 0.98, 0.94, 0.84)
		wfg1_low.z_index = 2
	shadow_engine.register_caster({
		"id": "c14_willow",
		"mode": "willow_1_4",
		"sprite_kind": "willow",
		"origin": Vector2(8422.0, 540.0),
		"receiver_rect": Rect2(8375.0, 380.0, 310.0, 280.0),
		"gap_start_x": 8455.0,
		"gap_end_x": 8605.0,
		"target_top_y": 536.0,
	})

	var wheel_hub := Vector2(8755.0, 528.0)
	waterwheel_rotor_sprite = Sprite2D.new()
	waterwheel_rotor_sprite.texture = load("res://assets/ch1_2d/waterwheel_rotor.png") as Texture2D
	waterwheel_rotor_sprite.scale = Vector2(0.88, 0.88)
	waterwheel_rotor_sprite.position = wheel_hub
	terrain_art_root.add_child(waterwheel_rotor_sprite)

	var wheel_stand_sp := Sprite2D.new()
	wheel_stand_sp.texture = load("res://assets/ch1_2d/waterwheel_stand.png") as Texture2D
	wheel_stand_sp.scale = Vector2(0.88, 0.88)
	wheel_stand_sp.position = wheel_hub
	terrain_art_root.add_child(wheel_stand_sp)

	# Cascading stream water & delicate white foam splash beneath the wooden waterwheel (`waterwheel_splash.png`)
	var splash_tex := load("res://assets/ch1_2d/waterwheel_splash.png") as Texture2D
	if splash_tex != null:
		waterwheel_splash_sprite = Sprite2D.new()
		waterwheel_splash_sprite.texture = splash_tex
		waterwheel_splash_sprite.scale = Vector2(0.92, 0.92)
		waterwheel_splash_sprite.position = wheel_hub + Vector2(8.0, 62.0)
		terrain_art_root.add_child(waterwheel_splash_sprite)

	shadow_engine.register_caster({
		"id": "c14_waterwheel",
		"mode": "waterwheel_1_4",
		"sprite_kind": "waterwheel",
		"origin": wheel_hub,
		"receiver_rect": Rect2(8510.0, 320.0, 535.0, 360.0),
		"wheel_radius": 145.0,
	})

	# 1-4B: Broken Stone Arch Bridge (`bridge_broken.png`) + Intact Water Reflection (`bridge_reflection_intact.png`)
	var bridge_center_x := 9380.0
	var tex_brk := load("res://assets/ch1_2d/bridge_broken.png") as Texture2D
	var b_scale := 500.0 / float(tex_brk.get_width())

	# Underwater intact bridge reflection (crisp, clear shimmering stone arch reflection at Y ~ 628!)
	bridge_reflection_sprite = Sprite2D.new()
	bridge_reflection_sprite.texture = load("res://assets/ch1_2d/bridge_reflection_intact.png") as Texture2D
	bridge_reflection_sprite.scale = Vector2(b_scale, b_scale * 0.88)
	bridge_reflection_sprite.position = Vector2(bridge_center_x, 628.0)
	bridge_reflection_sprite.modulate = Color(0.95, 0.98, 0.99, 0.90)
	var refl_mat := ShaderMaterial.new()
	refl_mat.shader = load("res://shaders/ch1_2d_sway.gdshader") as Shader
	refl_mat.set_shader_parameter("u_sway_amp", 3.4)
	refl_mat.set_shader_parameter("u_sway_speed", 1.7)
	refl_mat.set_shader_parameter("u_hang_down", 1.0)
	bridge_reflection_sprite.material = refl_mat
	rear_walls_root.add_child(bridge_reflection_sprite)

	# Emerged luminous wet-ink intact stone arch bridge + `z=13` foreground balustrade railing (`bridge_fg_railing.png`)!
	bridge_emerged_sprite = Sprite2D.new()
	bridge_emerged_sprite.texture = load("res://assets/ch1_2d/bridge_emerged_intact.png") as Texture2D
	bridge_emerged_sprite.scale = Vector2(b_scale, b_scale)
	bridge_emerged_sprite.position = Vector2(bridge_center_x, 615.0)
	bridge_emerged_sprite.modulate = Color(1.0, 0.98, 0.96, 0.0)
	terrain_art_root.add_child(bridge_emerged_sprite)

	if ResourceLoader.exists("res://assets/ch1_2d/bridge_fg_railing.png"):
		bridge_emerged_fg_railing_sprite = Sprite2D.new()
		bridge_emerged_fg_railing_sprite.texture = load("res://assets/ch1_2d/bridge_fg_railing.png") as Texture2D
		bridge_emerged_fg_railing_sprite.scale = Vector2(b_scale, b_scale)
		bridge_emerged_fg_railing_sprite.position = Vector2(bridge_center_x, 615.0)
		bridge_emerged_fg_railing_sprite.modulate = Color(1.0, 0.98, 0.96, 0.0)
		fg_occluder_root.add_child(bridge_emerged_fg_railing_sprite)

	var brk_sp := Sprite2D.new()
	brk_sp.texture = tex_brk
	brk_sp.scale = Vector2(b_scale, b_scale)
	brk_sp.position = Vector2(bridge_center_x, 528.0)
	terrain_art_root.add_child(brk_sp)

	# Low streamside lantern hanging pole (`低挑杆`) at `(9142, 528)` leaning down near the stream surface!
	var low_pole := _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/lantern_rail_stand.png", Vector2(9142.0, 562.0), 96.0)
	low_pole.rotation_degrees = 22.0

	water_pole_lantern_sprite = Sprite2D.new()
	water_pole_lantern_sprite.texture = load("res://assets/ch1_2d/lantern_vermilion.png") as Texture2D
	water_pole_lantern_sprite.scale = Vector2(0.17, 0.17)
	water_pole_lantern_sprite.position = Vector2(9174.0, 558.0)
	water_pole_lantern_sprite.visible = false
	var wp_glow := Sprite2D.new()
	wp_glow.texture = _tex_radial_glow
	wp_glow.modulate = Color(0.98, 0.38, 0.18, 0.62)
	wp_glow.scale = Vector2(8.5, 6.0)
	water_pole_lantern_sprite.add_child(wp_glow)
	terrain_art_root.add_child(water_pole_lantern_sprite)

	# Arched walkable physics body for the emerged reflection bridge (`X: 9130 .. 9625`, arch crown `Y = 472`)
	bridge_emerged_body = StaticBody2D.new()
	bridge_emerged_body.name = "EmergedReflectionBridgeBody"
	bridge_emerged_body.collision_layer = 2
	bridge_emerged_body.collision_mask = 0
	bridge_emerged_body.set_meta("is_ink_shadow", true)
	main_l3.add_child(bridge_emerged_body)

	var arch_pts := PackedVector2Array()
	var arch_steps := 16
	for i in range(arch_steps + 1):
		var t := float(i) / float(arch_steps)
		var ax := lerpf(9132.0, 9618.0, t)
		# Crown Y = 462.0 matches the exact stone bridge walkway floor inside the balustrade of `bridge_emerged_intact.png` (0 floating feet!)
		var ay := lerpf(528.0, 535.0, t) - sin(t * PI) * 69.0
		arch_pts.append(Vector2(ax, ay))
	for i in range(arch_steps, -1, -1):
		arch_pts.append(arch_pts[i] + Vector2(0.0, 22.0))
	bridge_emerged_col = CollisionPolygon2D.new()
	bridge_emerged_col.polygon = arch_pts
	bridge_emerged_col.one_way_collision = true
	bridge_emerged_col.disabled = true
	bridge_emerged_body.add_child(bridge_emerged_col)

	# Peaceful Streamside Thatched Cottage (`cottage.png` right beside the rolling spring bridge bank!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/cottage.png", Vector2(9775.0, 542.0), 226.0)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/willow.png", Vector2(10065.0, 540.0), 248.0, false, 6.0)
	if ResourceLoader.exists("res://assets/ch1_2d/willow_fg_strands.png"):
		var wfg2 := _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/willow_fg_strands.png", Vector2(10065.0, 540.0), 248.0, false, 7.0)
		wfg2.z_index = 1
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/plum_petals.png", Vector2(10135.0, 535.0), 34.0)

	# Ground-hugging foreground spring mist wisp ONLY in high-altitude `1-3` (`5580.0`), strictly ZERO white fog in `1-4` valley stream!
	var ankle_mist_sh := load("res://shaders/ch1_2d_mist.gdshader") as Shader
	for am_x in [5580.0]:
		var am := ColorRect.new()
		am.position = Vector2(am_x, 505.0 if am_x > 8000.0 else 612.0)
		am.size = Vector2(380.0, 58.0)
		am.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var am_mat := ShaderMaterial.new()
		am_mat.shader = ankle_mist_sh
		am_mat.set_shader_parameter("u_mist_color", Color(0.94, 0.928, 0.892, 0.25))
		am_mat.set_shader_parameter("u_speed", 0.026)
		am_mat.set_shader_parameter("u_density", 0.58)
		am_mat.set_shader_parameter("u_aspect", 6.5)
		am_mat.set_shader_parameter("u_edge_fade_x", 0.28)
		am.material = am_mat
		fg_occluder_root.add_child(am)

	# 1-4C: Towering Floor-to-Sky Northern Song Great Cliff Finale (`final_great_cliff.png` sealing X >= 10465, 0 3D spoilers!)
	var tex_gc := load("res://assets/ch1_2d/final_great_cliff.png") as Texture2D
	var cliff_layers := [
		Vector3(10625.0, 515.0, 1.45),
		Vector3(10665.0, 265.0, 1.52),
		Vector3(10690.0, 25.0, 1.58),
	]
	for cl in cliff_layers:
		var gsp := Sprite2D.new()
		gsp.texture = tex_gc
		gsp.scale = Vector2(cl.z, cl.z * 1.12)
		gsp.position = Vector2(cl.x, cl.y)
		terrain_art_root.add_child(gsp)

	# Solid Great Cliff blocker wall at X = 10248 (right at the visible foot of the Towering Great Cliff!)
	var end_wall := CollisionPolygon2D.new()
	end_wall.polygon = PackedVector2Array([
		Vector2(10248.0, -200.0), Vector2(10850.0, -200.0),
		Vector2(10850.0, 820.0), Vector2(10248.0, 820.0)
	])
	terrain_body.add_child(end_wall)

	# Faint warm-golden breathing light fissure deep inside the Great Cliff (`绝壁深处微光裂隙`, Benchmark: Reference Image C Panel 1!)
	cliff_crevice_glow = Sprite2D.new()
	cliff_crevice_glow.texture = _tex_radial_glow
	cliff_crevice_glow.position = Vector2(10262.0, 462.0)
	cliff_crevice_glow.scale = Vector2(0.55, 1.95)
	cliff_crevice_glow.modulate = Color(1.0, 0.94, 0.76, 0.54)
	terrain_art_root.add_child(cliff_crevice_glow)

	cliff_fissure_crack = Line2D.new()
	cliff_fissure_crack.width = 4.2
	cliff_fissure_crack.default_color = Color(1.0, 0.95, 0.78, 0.86)
	var cw_curve := Curve.new()
	cw_curve.add_point(Vector2(0.0, 0.15))
	cw_curve.add_point(Vector2(0.45, 1.0))
	cw_curve.add_point(Vector2(1.0, 0.18))
	cliff_fissure_crack.width_curve = cw_curve
	cliff_fissure_crack.points = PackedVector2Array([
		Vector2(10256.0, 392.0), Vector2(10263.0, 424.0), Vector2(10258.0, 456.0),
		Vector2(10266.0, 486.0), Vector2(10260.0, 518.0)
	])
	terrain_art_root.add_child(cliff_fissure_crack)

	# Ancient Mountain-Viewing Mirror (`观山古镜`, `ancient_mirror.png`) resting on mossy rock before the Great Cliff!
	if ResourceLoader.exists("res://assets/ch1_2d/ancient_mirror.png"):
		ancient_mirror_sprite = _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/ancient_mirror.png", Vector2(10186.0, 537.0), 58.0)

	# Delicate pink blossom petals drifting rightward and vanishing directly INTO the solid black Great Cliff fissure!
	var crevice_petals := CPUParticles2D.new()
	crevice_petals.texture = load("res://assets/ch1_2d/plum_petal_single.png") as Texture2D
	crevice_petals.position = Vector2(10095.0, 456.0)
	crevice_petals.amount = 9
	crevice_petals.lifetime = 2.35
	crevice_petals.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	crevice_petals.emission_rect_extents = Vector2(18.0, 34.0)
	crevice_petals.direction = Vector2(1.0, 0.08)
	crevice_petals.spread = 10.0
	crevice_petals.gravity = Vector2(8.0, 4.0)
	crevice_petals.initial_velocity_min = 62.0
	crevice_petals.initial_velocity_max = 74.0
	crevice_petals.angular_velocity_min = -65.0
	crevice_petals.angular_velocity_max = 65.0
	crevice_petals.scale_amount_min = 0.42
	crevice_petals.scale_amount_max = 0.68
	var p_grad := Gradient.new()
	p_grad.offsets = PackedFloat32Array([0.0, 0.22, 0.84, 1.0])
	p_grad.colors = PackedColorArray([
		Color(0.92, 0.88, 0.85, 0.0),
		Color(0.92, 0.88, 0.85, 0.78),
		Color(0.92, 0.88, 0.85, 0.72),
		Color(0.92, 0.88, 0.85, 0.0) # Vanishes right at X ~ 10474 inside the rock crevice!
	])
	crevice_petals.color_ramp = p_grad
	fx_root.add_child(crevice_petals)


# ---------------------------------------------------------------------------
# Traveler (28-Frame Blender Song Ink Sprite) + Loyal Spirit Bird Companion
# ---------------------------------------------------------------------------
func _build_traveler_and_spirit_bird() -> void:
	traveler = CharacterBody2D.new()
	traveler.name = "Traveler2D"
	traveler.z_index = 10 # Interleaved below foreground railings/willow strands (`z_index = 13..14`)!
	traveler.collision_layer = 4
	traveler.collision_mask = 1 | 2
	traveler.floor_stop_on_slope = true
	traveler.floor_constant_speed = true
	traveler.floor_max_angle = deg_to_rad(50.0)
	traveler.floor_snap_length = 12.0
	traveler.position = Vector2(220.0, 540.0)
	main_l3.add_child(traveler)

	var col := CollisionShape2D.new()
	var cap := CapsuleShape2D.new()
	cap.radius = 12.0
	cap.height = 78.0
	col.shape = cap
	col.position = Vector2(0.0, -39.0)
	traveler.add_child(col)

	# 1. Traveler's own directional wet-ink cast shadow (`透明度 0.28 + 湿墨渗边羽化`, dynamically angled by sun/lantern!)
	traveler_cast_shadow = Sprite2D.new()
	traveler_cast_shadow.name = "TravelerDirectionalInkShadow"
	traveler_cast_shadow.texture = _tex_traveler_empty
	traveler_cast_shadow.hframes = 7
	traveler_cast_shadow.vframes = 4
	traveler_cast_shadow.frame = 16
	traveler_cast_shadow_mat = ShaderMaterial.new()
	traveler_cast_shadow_mat.shader = load("res://shaders/ch1_2d_ink_shadow.gdshader") as Shader
	traveler_cast_shadow_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	traveler_cast_shadow_mat.set_shader_parameter("u_opacity_scale", 0.30)
	traveler_cast_shadow_mat.set_shader_parameter("u_condensed_boost", 0.72)
	traveler_cast_shadow_mat.set_shader_parameter("u_use_receiver_box", 0.0)
	traveler_cast_shadow.material = traveler_cast_shadow_mat
	traveler_cast_shadow.scale = Vector2(0.21, 0.105)
	traveler_cast_shadow.position = Vector2(-12.0, -18.0)
	traveler.add_child(traveler_cast_shadow)

	# 2. Compact, dense-core + soft-feathered wet-ink sole contact shadow (`小而实、向外柔和羽化`, rotates with `get_floor_normal()`)!
	var sole_img := Image.create(96, 48, false, Image.FORMAT_RGBA8)
	for sy in range(48):
		var ny := (float(sy) - 23.5) / 23.5
		for sx in range(96):
			var nx := (float(sx) - 47.5) / 47.5
			var r2 := nx * nx * 1.15 + ny * ny * 1.35
			# Dense planted ink core directly under both soles + soft outer raw-Xuan capillary bleed
			var a_core := exp(-r2 * 4.4) * 0.72
			var a_halo := exp(-r2 * 1.55) * 0.34 * smoothstep(1.0, 0.62, sqrt(r2))
			sole_img.set_pixel(sx, sy, Color(1.0, 1.0, 1.0, clampf(a_core + a_halo, 0.0, 1.0)))
	traveler_foot_wash = Sprite2D.new()
	traveler_foot_wash.texture = ImageTexture.create_from_image(sole_img)
	traveler_foot_wash.modulate = Color(0.085, 0.108, 0.116, 0.88)
	traveler_foot_wash.scale = Vector2(0.56, 0.28)
	traveler_foot_wash.position = Vector2(0.0, 2.2)
	traveler.add_child(traveler_foot_wash)

	# 3. Subtle restrained warm vermilion candle aura (shrunk & softened so rear cliffs NEVER smear pink!)
	traveler_warm_glow = Sprite2D.new()
	traveler_warm_glow.texture = _tex_radial_glow
	traveler_warm_glow.modulate = Color(0.96, 0.38, 0.19, 0.10)
	traveler_warm_glow.scale = Vector2(1.05, 0.90)
	traveler_warm_glow.position = Vector2(22.0, -42.0)
	traveler_warm_glow.visible = false
	traveler.add_child(traveler_warm_glow)

	# 4. 512x512/Frame High-Sharpness Hand-Painted Wet-Ink Traveler (`tsc = 0.2125` preserves exact screen height & physics!)
	var char_sh := load("res://shaders/ch1_2d_character_ink.gdshader") as Shader
	traveler_char_mat = ShaderMaterial.new()
	traveler_char_mat.shader = char_sh
	traveler_char_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	traveler_char_mat.set_shader_parameter("u_paper_strength", 0.18)

	traveler_sprite = Sprite2D.new()
	traveler_sprite.texture = _tex_traveler_empty
	traveler_sprite.material = traveler_char_mat
	traveler_sprite.hframes = 7
	traveler_sprite.vframes = 4
	traveler_sprite.frame = 16
	var tsc := 0.2125
	traveler_sprite.scale = Vector2(tsc, tsc)
	traveler_sprite.position = Vector2(0.0, -210.0 * tsc + 3.5)
	traveler.add_child(traveler_sprite)

	# 5. Delicate Spirit Bird Companion (`0.088` scale, `z_index = 11`, also mounted with `ch1_2d_character_ink.gdshader`!)
	spirit_bird = Node2D.new()
	spirit_bird.name = "SpiritBirdCompanion"
	spirit_bird.z_index = 11
	spirit_bird.position = Vector2(2900.0, 392.0)
	main_l3.add_child(spirit_bird)

	spirit_bird_char_mat = ShaderMaterial.new()
	spirit_bird_char_mat.shader = char_sh
	spirit_bird_char_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	spirit_bird_char_mat.set_shader_parameter("u_paper_strength", 0.16)
	spirit_bird_char_mat.set_shader_parameter("u_has_lantern", 0.0)

	spirit_bird_sprite = Sprite2D.new()
	spirit_bird_sprite.texture = _tex_bird_frames[1]
	spirit_bird_sprite.material = spirit_bird_char_mat
	spirit_bird_sprite.scale = Vector2(0.088, 0.088)
	spirit_bird.add_child(spirit_bird_sprite)


func _build_world_calligraphy_prompt() -> void:
	world_prompt_node = Node2D.new()
	world_prompt_node.name = "ContextualSongInkPrompt"
	world_prompt_node.visible = false
	world_prompt_node.z_index = 25
	main_l3.add_child(world_prompt_node)

	world_prompt_label = Label.new()
	world_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	world_prompt_label.position = Vector2(-110.0, -18.0)
	world_prompt_label.size = Vector2(220.0, 36.0)
	if callig_font != null:
		world_prompt_label.add_theme_font_override("font", callig_font)
	world_prompt_label.add_theme_font_size_override("font_size", 19)
	world_prompt_label.add_theme_color_override("font_color", Color(0.14, 0.16, 0.18, 0.92))
	world_prompt_label.add_theme_color_override("font_outline_color", Color(0.95, 0.93, 0.88, 0.85))
	world_prompt_label.add_theme_constant_override("outline_size", 4)
	world_prompt_node.add_child(world_prompt_label)


func _build_camera_2d() -> void:
	cam_2d = Camera2D.new()
	cam_2d.name = "ScrollCamera2D"
	cam_2d.position = Vector2(640.0, 360.0)
	cam_2d.limit_left = 0
	cam_2d.limit_right = int(SCROLL_MAX_X)
	cam_2d.limit_top = 0
	cam_2d.limit_bottom = int(VIEW_H)
	cam_2d.enabled = true
	main_l3.add_child(cam_2d)


# ---------------------------------------------------------------------------
# L4 (scroll_scale = 1.24): Foreground Swaying Ink Bamboo, Spring Mist, Rain & Petals
# ---------------------------------------------------------------------------
func _build_l4_foreground_bamboo_mist_and_weather() -> void:
	parallax_l4 = Parallax2D.new()
	parallax_l4.name = "L4_ForegroundBambooAndWeather"
	parallax_l4.scroll_scale = Vector2(1.24, 1.0)
	add_child(parallax_l4)

	# Scenic foreground swaying ink bamboo silhouettes — strictly framing LEFT/RIGHT borders in 1-4 (`10735` & `11925`),
	# leaving the central Stone Arch Bridge & Traveler (`X_L4 ~ 11100..11700`) 100% open and unobstructed!
	var bamboo_xs := [95.0, 1280.0, 2120.0, 3020.0, 5620.0, 6480.0, 8920.0, 10240.0, 10735.0, 11925.0, 12680.0]
	for idx_b in range(bamboo_xs.size()):
		var bx := float(bamboo_xs[idx_b])
		var bsp := _place_prop_sprite(parallax_l4, "res://assets/ch1_2d/bamboo_cluster.png", Vector2(bx, 748.0), 325.0 + float((idx_b % 3) * 28), false, 10.5)
		bsp.modulate = Color(0.13, 0.15, 0.17, 0.76)

	# High-altitude chasm cloud-vapor tufts — STRICTLY ONLY in high-altitude `1-2` & `1-3` (`X_L4 in 4120..8150` -> `X_world in 3320..6570`)!
	# ZERO white cloud-sea fog at the bottom of low-elevation `1-1` mountain foot or `1-4` valley stream!
	var chasm_vapor_xs := [4180.0, 5480.0, 7860.0]
	var mist_sh := load("res://shaders/ch1_2d_mist.gdshader") as Shader
	for idx_v in range(chasm_vapor_xs.size()):
		var fg_mist := ColorRect.new()
		var vw := 820.0 + float((idx_v % 3) * 140)
		var vh := 175.0
		fg_mist.position = Vector2(float(chasm_vapor_xs[idx_v]), 568.0)
		fg_mist.size = Vector2(vw, vh)
		fg_mist.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var fm_mat := ShaderMaterial.new()
		fm_mat.shader = mist_sh
		fm_mat.set_shader_parameter("u_mist_color", Color(0.935, 0.922, 0.885, 0.48))
		fm_mat.set_shader_parameter("u_speed", 0.024)
		fm_mat.set_shader_parameter("u_density", 0.62)
		fm_mat.set_shader_parameter("u_scale", 3.6)
		fm_mat.set_shader_parameter("u_aspect", vw / vh)
		fm_mat.set_shader_parameter("u_edge_fade_x", 0.25)
		fg_mist.material = fm_mat
		parallax_l4.add_child(fg_mist)

	# Delicate slanted early-spring rain threads in `1-1` and `1-4` (`微细斜落春雨丝`)
	for rx in [1200.0, 11600.0]:
		var rain := CPUParticles2D.new()
		rain.position = Vector2(rx, -20.0)
		rain.amount = 38
		rain.lifetime = 1.65
		rain.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
		rain.emission_rect_extents = Vector2(1350.0, 10.0)
		rain.direction = Vector2(-0.22, 1.0)
		rain.spread = 2.0
		rain.gravity = Vector2.ZERO
		rain.initial_velocity_min = 430.0
		rain.initial_velocity_max = 510.0
		rain.scale_amount_min = 0.8
		rain.scale_amount_max = 1.2
		rain.color = Color(0.32, 0.36, 0.38, 0.16)
		parallax_l4.add_child(rain)

	# Gentle spring blossom petals drifting in the breeze across `1-3` / `1-4`
	for px in [8600.0, 11800.0]:
		var petals := CPUParticles2D.new()
		petals.texture = load("res://assets/ch1_2d/plum_petal_single.png") as Texture2D
		petals.position = Vector2(px, 40.0)
		petals.amount = 14
		petals.lifetime = 6.5
		petals.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
		petals.emission_rect_extents = Vector2(1100.0, 30.0)
		petals.direction = Vector2(0.85, 0.52)
		petals.spread = 18.0
		petals.gravity = Vector2(6.0, 9.0)
		petals.initial_velocity_min = 38.0
		petals.initial_velocity_max = 64.0
		petals.angular_velocity_min = -45.0
		petals.angular_velocity_max = 45.0
		petals.scale_amount_min = 0.40
		petals.scale_amount_max = 0.70
		petals.color = Color(0.95, 0.91, 0.89, 0.65)
		parallax_l4.add_child(petals)


# ---------------------------------------------------------------------------
# Global Top-Layer Raw-Xuan Paper Unify (`CanvasLayer` layer=10, above world/character, below UI seals!)
# ---------------------------------------------------------------------------
func _build_screen_anchored_canopy_layer() -> void:
	# Dedicated Screen-Corner Overhanging Pine & Bamboo Canopy Layer (`layer = 9`, below Global Xuan Paper Unify `layer = 10`!):
	# Physically locks left & right overhanging bough roots to the viewport's exact top-left (`X = -18`) & top-right (`X = 1298`) edges
	# in low-elevation woodland/valley sections (`1-1` & `1-4`) — guaranteeing ZERO mid-sky floating branches at ANY camera position!
	canopy_frame_layer = CanvasLayer.new()
	canopy_frame_layer.name = "ScreenCornerForestCanopyLayer"
	canopy_frame_layer.layer = 9
	add_child(canopy_frame_layer)

	var holder := Node2D.new()
	canopy_frame_layer.add_child(holder)
	canopy_left_tex = _add_overhanging_corner_canopy(holder, Vector2(-18.0, -20.0), false, 385.0, 0.88, 5.0)
	canopy_right_tex = _add_overhanging_corner_canopy(holder, Vector2(VIEW_W - 395.0 + 18.0, -20.0), true, 405.0, 0.88, 5.0)


func _build_global_xuan_paper_unify_layer() -> void:
	paper_unify_layer = CanvasLayer.new()
	paper_unify_layer.name = "GlobalRawXuanPaperUnifyLayer"
	paper_unify_layer.layer = 10
	add_child(paper_unify_layer)

	var prect := ColorRect.new()
	prect.name = "XuanPaperMultiplyUnifier"
	prect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	prect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	paper_unify_mat = ShaderMaterial.new()
	paper_unify_mat.shader = load("res://shaders/ch1_2d_paper_unify.gdshader") as Shader
	paper_unify_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	paper_unify_mat.set_shader_parameter("u_viewport_size", Vector2(VIEW_W, VIEW_H))
	paper_unify_mat.set_shader_parameter("u_strength", 0.095)
	prect.material = paper_unify_mat
	paper_unify_layer.add_child(prect)


# ---------------------------------------------------------------------------
# Classical Song Cinnabar Seal & Vertical Calligraphy UI (Zero Modern Cards, Zero 3D Spoilers!)
# ---------------------------------------------------------------------------
func _build_classical_song_ui_layer() -> void:
	ui_layer = CanvasLayer.new()
	ui_layer.name = "SongCalligraphyOverlay"
	ui_layer.layer = 15
	add_child(ui_layer)

	# Top-left minimal Cinnabar Seal + Classical Section Name (fades in/out smoothly on region entry)
	section_seal_holder = Control.new()
	section_seal_holder.position = Vector2(28.0, 24.0)
	section_seal_holder.size = Vector2(240.0, 90.0)
	section_seal_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(section_seal_holder)

	section_seal_tex = TextureRect.new()
	section_seal_tex.texture = load("res://assets/ch1_2d/seal_1_1.png") as Texture2D
	section_seal_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	section_seal_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	section_seal_tex.size = Vector2(54.0, 54.0)
	section_seal_holder.add_child(section_seal_tex)

	section_title_label = Label.new()
	section_title_label.position = Vector2(66.0, 12.0)
	if callig_font != null:
		section_title_label.add_theme_font_override("font", callig_font)
	section_title_label.add_theme_font_size_override("font_size", 22)
	section_title_label.add_theme_color_override("font_color", Color(0.15, 0.17, 0.19, 0.88))
	section_seal_holder.add_child(section_title_label)

	# Chapter 1 Finale Cinnabar Seal & Vertical Song Inscription framed on open Xuan sky beside the Towering Great Cliff!
	finale_holder = Control.new()
	finale_holder.position = Vector2(560.0, 46.0)
	finale_holder.size = Vector2(190.0, 360.0)
	finale_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	finale_holder.modulate.a = 0.0
	finale_holder.visible = false
	ui_layer.add_child(finale_holder)

	finale_seal_tex = TextureRect.new()
	finale_seal_tex.texture = load("res://assets/ch1_2d/seal_ch1_finale.png") as Texture2D
	finale_seal_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	finale_seal_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	finale_seal_tex.position = Vector2(104.0, 0.0)
	finale_seal_tex.size = Vector2(60.0, 60.0)
	finale_holder.add_child(finale_seal_tex)

	finale_title_label = Label.new()
	finale_title_label.text = "卷\n一\n·\n早\n春\n初\n行\n·\n终"
	finale_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	finale_title_label.position = Vector2(110.0, 70.0)
	finale_title_label.size = Vector2(48.0, 260.0)
	if callig_font != null:
		finale_title_label.add_theme_font_override("font", callig_font)
	finale_title_label.add_theme_font_size_override("font_size", 22)
	finale_title_label.add_theme_color_override("font_color", Color(0.14, 0.16, 0.18, 0.92))
	finale_title_label.add_theme_constant_override("line_spacing", -2)
	finale_holder.add_child(finale_title_label)

	finale_poem_label = Label.new()
	finale_poem_label.text = "春\n山\n尽\n处\n，\n仿\n佛\n若\n有\n光"
	finale_poem_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	finale_poem_label.position = Vector2(66.0, 82.0)
	finale_poem_label.size = Vector2(36.0, 240.0)
	if callig_font != null:
		finale_poem_label.add_theme_font_override("font", callig_font)
	finale_poem_label.add_theme_font_size_override("font_size", 16)
	finale_poem_label.add_theme_color_override("font_color", Color(0.28, 0.31, 0.33, 0.84))
	finale_poem_label.add_theme_constant_override("line_spacing", -2)
	finale_holder.add_child(finale_poem_label)


# ---------------------------------------------------------------------------
# Audio Suite (Pentatonic Guqin Loop + Tactile Wet-Ink & Waterwheel SFX)
# ---------------------------------------------------------------------------
func _build_audio_atmosphere() -> void:
	bgm_player = _make_audio_player("res://assets/ch1_2d/sfx/bgm_spring_guqin.wav", -10.5, true)
	bgm_player.play()

	sfx_chime_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_guqin_chime.wav", -6.0, false)
	sfx_lantern_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_lantern_pickup.wav", -4.5, false)
	sfx_bird_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_bird_chirp.wav", -6.5, false)
	sfx_brush_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_ink_brush.wav", -5.0, false)
	sfx_water_bridge_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_water_bridge.wav", -4.5, false)
	sfx_ink_step_player = _make_audio_player("res://assets/ch1_2d/sfx/sfx_ink_step.wav", -11.0, false)
	sfx_stone_step_player = _make_audio_player("res://assets/sfx/stone_00.wav", -12.0, false)

	sfx_wheel_player = AudioStreamPlayer2D.new()
	var ws := load("res://assets/ch1_2d/sfx/sfx_waterwheel_creak.wav") as AudioStreamWAV
	if ws != null:
		ws.loop_mode = AudioStreamWAV.LOOP_FORWARD
		ws.loop_end = int(ws.get_length() * float(ws.mix_rate))
		sfx_wheel_player.stream = ws
	sfx_wheel_player.position = Vector2(8755.0, 528.0)
	sfx_wheel_player.max_distance = 1350.0
	sfx_wheel_player.volume_db = -7.0
	main_l3.add_child(sfx_wheel_player)
	sfx_wheel_player.play()


func _make_audio_player(path: String, vol_db: float, looped: bool) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	var st := load(path) as AudioStream
	if looped and st is AudioStreamWAV:
		var wav := st as AudioStreamWAV
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_end = int(wav.get_length() * float(wav.mix_rate))
	p.stream = st
	p.volume_db = vol_db
	add_child(p)
	return p


# ---------------------------------------------------------------------------
# Input & Frame Loop (Sun Disc Drag, Rail Slide, [F] Interact, [C] Bird, [1]~[4] Jump & [R] Reset)
# ---------------------------------------------------------------------------
func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		if ke.keycode == KEY_F11 or (ke.keycode == KEY_ENTER and ke.alt_pressed):
			var cur_mode := DisplayServer.window_get_mode()
			DisplayServer.window_set_mode(
				DisplayServer.WINDOW_MODE_WINDOWED if cur_mode == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN
			)
			return
		if in_3d_taohuayuan_mode:
			return
		if controls_enabled:
			match ke.keycode:
				KEY_1:
					jump_to_section(1)
				KEY_2:
					jump_to_section(2)
				KEY_3:
					jump_to_section(3)
				KEY_4:
					jump_to_section(4)
				KEY_5:
					jump_to_section(5)
				KEY_R:
					jump_to_section(current_section_idx)
				KEY_TAB:
					if has_mountain_mirror:
						trigger_taohuayuan_3d_unfold()
						return

	if not controls_enabled:
		return

	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			if _is_near_active_rail_1_3():
				set_rail_1_3_slider(rail_1_3_t + 0.08)
			else:
				set_sun_angle(sun_angle_deg - 4.5)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			if _is_near_active_rail_1_3():
				set_rail_1_3_slider(rail_1_3_t - 0.08)
			else:
				set_sun_angle(sun_angle_deg + 4.5)
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				var world_click := get_global_mouse_position()
				if _try_click_bird_target(world_click):
					return
				if lantern_on_rail_1_3 and world_click.distance_to(rail_stand_1_3_node.global_position + Vector2(0.0, -55.0)) < 95.0:
					_dragging_rail = true
					return
				if mb.position.y < VIEW_H * 0.42:
					_dragging_sun = true
			else:
				_dragging_sun = false
				_dragging_rail = false
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _dragging_sun:
			set_sun_angle(sun_angle_deg + mm.relative.x * 0.22)
		elif _dragging_rail:
			set_rail_1_3_slider(rail_1_3_t + mm.relative.x * 0.009)


func _physics_process(delta: float) -> void:
	if in_3d_taohuayuan_mode:
		return
	# Rotate `1-4` wooden waterwheel steadily at 0.45 rad/s
	_wheel_angle = fmod(_wheel_angle + 0.45 * delta, TAU)
	if waterwheel_rotor_sprite != null:
		waterwheel_rotor_sprite.rotation = _wheel_angle
	var ww_caster := shadow_engine.get_caster("c14_waterwheel")
	if ww_caster != null:
		ww_caster.wheel_angle_rad = _wheel_angle

	# Live-sync 1-2 slender pine branch bend & 1-3 Spirit Bird ink-brush fill alpha into shadow projection meshes!
	var c12_l := shadow_engine.get_caster("c12_left_slender_pine")
	if c12_l != null and pine_1_2_left_branch_pivot != null:
		c12_l.branch_bend_ratio = clampf(pine_1_2_left_branch_pivot.rotation_degrees / 16.0, 0.0, 1.15)
	var c12_r := shadow_engine.get_caster("c12_right_slender_pine")
	if c12_r != null and pine_1_2_right_branch_pivot != null:
		c12_r.branch_bend_ratio = clampf(absf(pine_1_2_right_branch_pivot.rotation_degrees) / 16.0, 0.0, 1.15)
	var c13_w := shadow_engine.get_caster("c13_cloud_wall_pine")
	if c13_w != null:
		if pine_1_3_filled_sprite != null and pine_1_3_filled_sprite.visible:
			c13_w.upper_branch_alpha = pine_1_3_filled_sprite.modulate.a
		else:
			c13_w.upper_branch_alpha = 1.0 if pine_1_3_completed else 0.0

	if controls_enabled:
		_handle_continuous_controls(delta)
		_process_traveler_movement(delta)

	_check_automatic_triggers(delta)
	shadow_engine.update_all_shadows(delta)
	_update_character_painting_integration(delta)
	_update_spirit_bird(delta)
	_update_ripples_and_ambience(delta)
	_update_contextual_prompt()
	_update_camera_and_sky(delta)


func _update_character_painting_integration(delta: float) -> void:
	if traveler == null or traveler_sprite == null:
		return
	var f_sign := 1.0 if _facing_right else -1.0
	var s_rad := deg_to_rad(sun_angle_deg)
	var sun_dir := Vector2(-cos(s_rad), -sin(s_rad)).normalized()

	if traveler_char_mat != null:
		traveler_char_mat.set_shader_parameter("u_sun_dir_2d", sun_dir)
		traveler_char_mat.set_shader_parameter("u_has_lantern", 1.0 if carrying_lantern else 0.0)
		traveler_char_mat.set_shader_parameter("u_facing_dir", f_sign)
	if spirit_bird_char_mat != null:
		spirit_bird_char_mat.set_shader_parameter("u_sun_dir_2d", sun_dir)
		spirit_bird_char_mat.set_shader_parameter("u_facing_dir", -1.0 if spirit_bird_sprite.flip_h else 1.0)

	# Slope-aligned contact shadow, +7.2px shadow-spine sole sink & uphill forward lean (`向下贴合 6~8px 并紧贴脚底接触墨影`)!
	var on_flr := traveler.is_on_floor()
	var on_ink_sh := is_traveler_on_ink_shadow()
	var fn := traveler.get_floor_normal() if on_flr else Vector2.UP
	var slope_ang := atan2(fn.x, -fn.y)
	var target_shadow_sink := (7.4 + absf(slope_ang) * 2.2) if on_ink_sh else (absf(slope_ang) * 2.0)
	var base_sp_y := -210.0 * 0.2125 + 3.5
	traveler_sprite.position.y = lerpf(traveler_sprite.position.y, base_sp_y + target_shadow_sink, clampf(delta * 16.0, 0.0, 1.0))
	var cur_sink := traveler_sprite.position.y - base_sp_y

	if traveler_foot_wash != null:
		traveler_foot_wash.visible = on_flr
		traveler_foot_wash.position.y = 2.2 + cur_sink
		traveler_foot_wash.rotation = lerpf(traveler_foot_wash.rotation, slope_ang, clampf(delta * 14.0, 0.0, 1.0))

	var target_lean := 0.0
	if on_flr:
		# Climbing uphill (`f_sign > 0` on `slope_ang < -0.15` or `f_sign < 0` on `slope_ang > 0.15`) leans forward +6 deg!
		if (f_sign > 0.0 and slope_ang < -0.12) or (f_sign < 0.0 and slope_ang > 0.12):
			target_lean = f_sign * deg_to_rad(6.2) * clampf(absf(slope_ang) / 0.52, 0.35, 1.05)
		else:
			target_lean = clampf(slope_ang * 0.16, -0.07, 0.07)
	traveler_sprite.rotation = lerpf(traveler_sprite.rotation, target_lean, clampf(delta * 12.0, 0.0, 1.0))

	# Traveler's own directional pale wet-ink cast shadow obeying sky sun / handheld Cinnabar Lantern optics!
	if traveler_cast_shadow != null:
		traveler_cast_shadow.visible = on_flr
		traveler_cast_shadow.texture = traveler_sprite.texture
		traveler_cast_shadow.frame = traveler_sprite.frame
		traveler_cast_shadow.flip_h = traveler_sprite.flip_h
		var skew_val := clampf(cos(s_rad) / maxf(0.32, sin(s_rad)) * 0.42, -0.78, 0.78)
		if carrying_lantern:
			# Handheld front lantern casts soft shadow backward-away from the lantern!
			skew_val = -f_sign * 0.52
		traveler_cast_shadow.skew = lerpf(traveler_cast_shadow.skew, skew_val, clampf(delta * 10.0, 0.0, 1.0))
		traveler_cast_shadow.rotation = traveler_foot_wash.rotation * 0.65
		traveler_cast_shadow.scale = Vector2(0.21, 0.105)
		traveler_cast_shadow.position = Vector2(skew_val * 19.0, -18.5 + cur_sink + absf(slope_ang) * 3.0)
		if traveler_cast_shadow_mat != null:
			traveler_cast_shadow_mat.set_shader_parameter("u_is_lantern_cast", 0.55 if carrying_lantern else 0.0)


func _handle_continuous_controls(delta: float) -> void:
	# Q / E dials the sliding rail when standing right next to the lit 1-3 rail stand, otherwise dials the sky sun disc!
	var dial := 0.0
	if Input.is_key_pressed(KEY_Q):
		dial -= 1.0
	if Input.is_key_pressed(KEY_E):
		dial += 1.0
	if absf(dial) > 0.01:
		if _is_near_active_rail_1_3():
			set_rail_1_3_slider(rail_1_3_t + dial * 0.72 * delta)
		else:
			set_sun_angle(sun_angle_deg + dial * 54.0 * delta)

	var f_now := Input.is_key_pressed(KEY_F)
	if f_now and not _interact_prev_pressed:
		try_context_interact()
	_interact_prev_pressed = f_now

	var c_now := Input.is_key_pressed(KEY_C)
	if c_now and not _bird_cmd_prev_pressed:
		try_command_spirit_bird()
	_bird_cmd_prev_pressed = c_now


func _process_traveler_movement(delta: float) -> void:
	var move_dir := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move_dir -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move_dir += 1.0

	var on_floor := traveler.is_on_floor()
	if not on_floor:
		traveler.velocity.y += GRAVITY * delta
	else:
		_record_safe_ground()

	var jump_now := Input.is_key_pressed(KEY_SPACE) or Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP)
	if jump_now and not _jump_prev_pressed and on_floor:
		traveler.velocity.y = JUMP_VELOCITY
	_jump_prev_pressed = jump_now

	traveler.velocity.x = move_toward(traveler.velocity.x, move_dir * MOVE_SPEED, MOVE_ACCEL * delta)
	var prev_x := traveler.global_position.x
	traveler.move_and_slide()
	var moved_dx := absf(traveler.global_position.x - prev_x)

	# Safety chasm-fall recovery (0 softlock!)
	if traveler.global_position.y > 736.0:
		traveler.global_position = _last_safe_pos + Vector2(0.0, -4.0)
		traveler.velocity = Vector2.ZERO
		_spawn_ink_ripple(traveler.global_position, true)

	_animate_traveler_sprite(delta, move_dir, moved_dx)


func _animate_traveler_sprite(delta: float, move_dir: float, moved_dx: float) -> void:
	if absf(move_dir) > 0.05:
		_facing_right = move_dir > 0.0
	traveler_sprite.flip_h = not _facing_right
	traveler_warm_glow.position.x = 22.0 if _facing_right else -22.0

	if not traveler.is_on_floor():
		# Frames 24..27: Jump / Airborne cloak sweep
		if traveler.velocity.y < -160.0:
			traveler_sprite.frame = 25
		elif absf(traveler.velocity.y) <= 160.0:
			traveler_sprite.frame = 26
		else:
			traveler_sprite.frame = 27
		return

	if absf(traveler.velocity.x) > 14.0 and moved_dx > 0.05:
		# Exact stride-matched walk cycle (`16 frames` per ~132px stride -> 0 foot sliding!)
		_walk_cycle_px = fmod(_walk_cycle_px + moved_dx * (16.0 / 132.0), 16.0)
		traveler_sprite.frame = int(_walk_cycle_px)

		_step_accum_px += moved_dx
		if _step_accum_px >= 56.0:
			_step_accum_px = 0.0
			var on_ink := is_traveler_on_ink_shadow()
			if on_ink:
				_spawn_ink_ripple(traveler.global_position, false)
				if sfx_ink_step_player != null:
					sfx_ink_step_player.pitch_scale = randf_range(0.93, 1.08)
					sfx_ink_step_player.play()
			else:
				if sfx_stone_step_player != null and not sfx_stone_step_player.playing:
					sfx_stone_step_player.pitch_scale = randf_range(0.95, 1.06)
					sfx_stone_step_player.play()
	else:
		_idle_time += delta
		traveler_sprite.frame = 16 + (int(_idle_time * 5.5) % 8)


func _record_safe_ground() -> void:
	# Record solid cliff bank position (`collision_layer == 1`) for anti-fall safety
	for i in range(traveler.get_slide_collision_count()):
		var kc := traveler.get_slide_collision(i)
		var col := kc.get_collider()
		if col == terrain_body:
			_last_safe_pos = traveler.global_position
			return


func is_traveler_on_ink_shadow() -> bool:
	if not traveler.is_on_floor():
		return false
	for i in range(traveler.get_slide_collision_count()):
		var kc := traveler.get_slide_collision(i)
		var col := kc.get_collider() as Object
		if col != null and col.has_meta("is_ink_shadow"):
			return true
	return false


# ---------------------------------------------------------------------------
# All 4 Sections Puzzle Interactions & Automatic Triggers (0 Softlock!)
# ---------------------------------------------------------------------------
func set_sun_angle(deg: float) -> void:
	sun_angle_deg = clampf(deg, 12.0, 168.0)
	shadow_engine.sun_angle_deg = sun_angle_deg
	_update_sky_sun_shader()


func set_rail_1_3_slider(t_val: float) -> void:
	rail_1_3_t = clampf(t_val, 0.0, 1.0)
	if rail_stand_1_3_node != null:
		rail_stand_1_3_node.position.x = lerpf(6010.0, 6102.0, rail_1_3_t)
	_sync_rail_point_light()


func _sync_rail_point_light() -> void:
	shadow_engine.lantern_active_on_stand = lantern_on_rail_1_3
	if lantern_on_rail_1_3 and rail_stand_1_3_node != null:
		# Lantern world position moves rightward & closer in depth Z toward the pine trunk (`rail_1_3_t`: 0 -> 1 => M: 1.80x -> 3.04x!)
		shadow_engine.lantern_stand_world_pos = rail_stand_1_3_node.global_position + Vector2(30.0, 14.0)
		shadow_engine.lantern_stand_depth_z = lerpf(-150.0, 2.0, rail_1_3_t)


func _is_near_active_rail_1_3() -> bool:
	return lantern_on_rail_1_3 and traveler.global_position.distance_to(rail_stand_1_3_node.global_position) < 96.0


func try_context_interact() -> String:
	var p := traveler.global_position

	# 1. `1-2` Rescue Trapped Spirit Bird (`解救飞鸟`)
	if not bird_rescued and p.distance_to(Vector2(2900.0, 412.0)) < 105.0:
		_rescue_spirit_bird()
		return "rescued_bird"

	# 2. `1-3` Cliff-Belly Low Pavilion: Pick up the Hexagonal Cinnabar Palace Lantern (`拾取六角朱砂宫灯`)
	if not has_lantern_unlocked and p.distance_to(Vector2(5715.0, 648.0)) < 115.0:
		_pickup_low_pavilion_lantern()
		return "picked_up_lantern"

	# 3. `1-3` Ancient Stone Painting Table: Gather Pine-Soot Ink (`蘸取松烟墨`)
	if not has_pine_soot_ink and not pine_1_3_completed and p.distance_to(Vector2(5895.0, 500.0)) < 92.0:
		has_pine_soot_ink = true
		_spawn_ink_ripple(Vector2(5910.0, 472.0), true)
		if sfx_ink_step_player != null:
			sfx_ink_step_player.play()
		return "gathered_pine_ink"

	# 4. `1-3` Wooden Sliding Rail Stand: Hang or Retrieve the Cinnabar Palace Lantern (`挂灯 / 取灯`)
	if has_lantern_unlocked and p.distance_to(rail_stand_1_3_node.global_position) < 105.0:
		if not lantern_on_rail_1_3 and carrying_lantern:
			carrying_lantern = false
			lantern_on_rail_1_3 = true
			_sync_all_puzzle_visuals()
			shadow_engine.update_all_shadows(0.016)
			if sfx_lantern_player != null:
				sfx_lantern_player.play()
			return "hung_lantern_on_rail"
		elif lantern_on_rail_1_3:
			lantern_on_rail_1_3 = false
			carrying_lantern = true
			_sync_all_puzzle_visuals()
			shadow_engine.update_all_shadows(0.016)
			return "retrieved_lantern_from_rail"

	# 5. `1-4` Low Streamside Hanging Pole: Hang Cinnabar Lantern close to stream to raise intact reflection bridge!
	if has_lantern_unlocked and not water_bridge_1_4_active and p.distance_to(Vector2(9142.0, 528.0)) < 145.0:
		_activate_water_reflection_bridge()
		return "activated_water_bridge"

	# 6. `1-4` Great Cliff Foot: Pick up the Ancient Mountain-Viewing Mirror (`拾取观山古镜`, unlocks `[Tab] 观山`!)
	if not has_mountain_mirror and p.distance_to(Vector2(10186.0, 536.0)) < 118.0:
		_pickup_ancient_mountain_mirror()
		return "picked_up_mountain_mirror"

	return ""


func try_command_spirit_bird(explicit_target: String = "") -> String:
	if not bird_rescued:
		return ""
	var p := traveler.global_position

	# 1. `1-3` Paint Incomplete Dashed Pine with Pine-Soot Ink!
	if (explicit_target == "paint_1_3" or p.distance_to(Vector2(6100.0, 500.0)) < 340.0) and has_pine_soot_ink and not pine_1_3_completed:
		_command_bird_paint_pine_1_3()
		return "painting_1_3"

	# 2. `1-2` Dual Slender Pines Branch-Bending Relay!
	if explicit_target == "left_pine":
		_set_bird_perch_on_slender_pine("left_pine")
		return "left_pine"
	if explicit_target == "right_pine":
		_set_bird_perch_on_slender_pine("right_pine")
		return "right_pine"

	if p.x >= 3120.0 and p.x <= 4520.0:
		if p.x < 3720.0:
			# On left cliff -> toggle left slender pine branch
			var next_loc := "shoulder" if bird_location == "left_pine" else "left_pine"
			_set_bird_perch_on_slender_pine(next_loc)
			return next_loc
		elif p.x >= 3760.0 and p.x <= 3960.0:
			# Standing on Mid-Chasm Crag Island -> dispatch bird to bend Right Slender Pine!
			var next_loc := "right_pine" if bird_location != "right_pine" else "left_pine"
			_set_bird_perch_on_slender_pine(next_loc)
			return next_loc
		else:
			# Safely on right cliff -> recall bird back to shoulder
			_set_bird_perch_on_slender_pine("shoulder")
			return "shoulder"

	if bird_location != "shoulder":
		_set_bird_perch_on_slender_pine("shoulder")
		return "shoulder"
	return ""


func _try_click_bird_target(world_pos: Vector2) -> bool:
	if not bird_rescued:
		return false
	if world_pos.distance_to(Vector2(3420.0, 405.0)) < 110.0:
		try_command_spirit_bird("left_pine")
		return true
	if world_pos.distance_to(Vector2(4300.0, 405.0)) < 110.0:
		try_command_spirit_bird("right_pine")
		return true
	if has_pine_soot_ink and not pine_1_3_completed and world_pos.distance_to(Vector2(6215.0, 355.0)) < 125.0:
		try_command_spirit_bird("paint_1_3")
		return true
	return false


func _rescue_spirit_bird() -> void:
	bird_rescued = true
	bird_location = "shoulder"
	if niche_vines_node != null:
		niche_vines_node.visible = false
	for i in range(6):
		_spawn_ink_ripple(Vector2(2900.0 + randf_range(-24.0, 24.0), 392.0 + randf_range(-18.0, 18.0)), true)
	if sfx_bird_player != null:
		sfx_bird_player.play()
	_fly_bird_to(traveler.global_position + Vector2(-14.0, -68.0), 0.55)


func _set_bird_perch_on_slender_pine(target_loc: String) -> void:
	bird_location = target_loc
	var c_left := shadow_engine.get_caster("c12_left_slender_pine")
	var c_right := shadow_engine.get_caster("c12_right_slender_pine")
	if c_left != null:
		c_left.branch_bent = (target_loc == "left_pine")
	if c_right != null:
		c_right.branch_bent = (target_loc == "right_pine")

	# Visibly bend the slender pine branch downward by 16 degrees with spring elasticity!
	var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if pine_1_2_left_branch_pivot != null:
		tw.tween_property(pine_1_2_left_branch_pivot, "rotation_degrees", 16.0 if target_loc == "left_pine" else 0.0, 0.38)
	if pine_1_2_right_branch_pivot != null:
		tw.tween_property(pine_1_2_right_branch_pivot, "rotation_degrees", -16.0 if target_loc == "right_pine" else 0.0, 0.38)

	if sfx_bird_player != null:
		sfx_bird_player.play()

	if target_loc == "left_pine" and pine_1_2_left_branch_pivot != null:
		var tip := pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D
		_fly_bird_to(tip.global_position + Vector2(0.0, 18.0), 0.42)
	elif target_loc == "right_pine" and pine_1_2_right_branch_pivot != null:
		var tip := pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D
		_fly_bird_to(tip.global_position + Vector2(0.0, 18.0), 0.46)
	else:
		_fly_bird_to(traveler.global_position + Vector2(-12.5 if _facing_right else 12.5, -70.8), 0.40)

	shadow_engine.update_all_shadows(0.016)


func _pickup_low_pavilion_lantern() -> void:
	has_lantern_unlocked = true
	carrying_lantern = true
	lantern_on_rail_1_3 = false
	_sync_all_puzzle_visuals()
	if sfx_lantern_player != null:
		sfx_lantern_player.play()


func _command_bird_paint_pine_1_3() -> void:
	has_pine_soot_ink = false
	pine_1_3_completed = true
	bird_location = "painting_1_3"
	if sfx_bird_player != null:
		sfx_bird_player.play()
	if sfx_brush_player != null:
		sfx_brush_player.play()

	var c13 := shadow_engine.get_caster("c13_cloud_wall_pine")
	if c13 != null:
		c13.upper_branch_painted = true

	# Wet-ink brush flourish: Spirit Bird circles the dashed upper-right crown while ink fills in!
	if pine_1_3_filled_sprite != null:
		pine_1_3_filled_sprite.visible = true
		pine_1_3_filled_sprite.modulate.a = 0.0
	var center := Vector2(6222.0, 352.0)
	for k in range(7):
		_spawn_ink_ripple(center + Vector2(randf_range(-42.0, 42.0), randf_range(-26.0, 26.0)), true)

	if _bird_flight_tween != null and _bird_flight_tween.is_valid():
		_bird_flight_tween.kill()
	_bird_is_flying = true
	_bird_flight_tween = create_tween()
	_bird_flight_tween.tween_property(spirit_bird, "global_position", center + Vector2(-36.0, -18.0), 0.24)
	_bird_flight_tween.tween_property(spirit_bird, "global_position", center + Vector2(44.0, -8.0), 0.24)
	_bird_flight_tween.parallel().tween_property(pine_1_3_filled_sprite, "modulate:a", 1.0, 0.45)
	_bird_flight_tween.parallel().tween_property(pine_1_3_dashed_sprite, "modulate:a", 0.0, 0.45)
	_bird_flight_tween.tween_property(spirit_bird, "global_position", center + Vector2(0.0, 24.0), 0.22)
	_bird_flight_tween.tween_callback(func() -> void:
		if pine_1_3_dashed_sprite != null:
			pine_1_3_dashed_sprite.visible = false
		bird_location = "shoulder"
		_bird_is_flying = false
	)
	shadow_engine.update_all_shadows(0.016)


func _activate_water_reflection_bridge(instant: bool = false) -> void:
	water_bridge_1_4_active = true
	lantern_on_water_pole_1_4 = true
	carrying_lantern = false
	_sync_all_puzzle_visuals()
	if bridge_emerged_col != null:
		bridge_emerged_col.disabled = false
	if sfx_water_bridge_player != null and not instant:
		sfx_water_bridge_player.play()

	for k in range(5):
		_spawn_ink_ripple(Vector2(9185.0 + float(k) * 85.0, 582.0), false)

	if instant:
		water_bridge_1_4_progress = 1.0
		if bridge_emerged_sprite != null:
			bridge_emerged_sprite.position.y = 515.2
			bridge_emerged_sprite.modulate.a = 0.96
		if bridge_emerged_fg_railing_sprite != null:
			bridge_emerged_fg_railing_sprite.position.y = 515.2
			bridge_emerged_fg_railing_sprite.modulate.a = 0.92
		if bridge_reflection_sprite != null:
			bridge_reflection_sprite.modulate.a = 0.42
	else:
		var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		tw.tween_property(self, "water_bridge_1_4_progress", 1.0, 0.95)
		if bridge_emerged_sprite != null:
			tw.tween_property(bridge_emerged_sprite, "position:y", 515.2, 0.95)
			tw.tween_property(bridge_emerged_sprite, "modulate:a", 0.96, 0.95)
		if bridge_emerged_fg_railing_sprite != null:
			tw.tween_property(bridge_emerged_fg_railing_sprite, "position:y", 515.2, 0.95)
			tw.tween_property(bridge_emerged_fg_railing_sprite, "modulate:a", 0.92, 0.95)
		if bridge_reflection_sprite != null:
			tw.tween_property(bridge_reflection_sprite, "modulate:a", 0.42, 0.95)


func _check_automatic_triggers(_delta: float) -> void:
	var px := traveler.global_position.x
	var py := traveler.global_position.y

	# 1. `1-1` High Plateau Ancient Bluestone Pressure Mechanism (`X ~ 1610, Y ~ 390`)
	if not stele_1_1_raised and absf(px - 1610.0) < 48.0 and absf(py - 390.0) < 28.0 and traveler.is_on_floor():
		stele_1_1_raised = true
		if plate_1_1_sprite != null:
			plate_1_1_sprite.position.y = 396.0
		var c_stele := shadow_engine.get_caster("c11_stele_bridge")
		if c_stele != null:
			c_stele.enabled = true
		if stele_1_1_sprite != null:
			var tw := create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
			tw.tween_property(stele_1_1_sprite, "position:y", 424.0 - 226.0 * 0.5 + 4.0, 0.55)
		if sfx_chime_player != null:
			sfx_chime_player.play()

	# 2. `1-2` Auto-recall Spirit Bird to shoulder once safely past Dual Pines (`X >= 4550`)
	if bird_rescued and (bird_location == "left_pine" or bird_location == "right_pine") and px >= 4560.0:
		_set_bird_perch_on_slender_pine("shoulder")

	# 3. `1-3` Anti-Softlock Lantern Auto-Recall: once traveler climbs onto High Cliff Pavilion (`X >= 6860`),
	# loyal Spirit Bird brings the Cinnabar Palace Lantern back into traveler's hand so 1-4 is never softlocked!
	if has_lantern_unlocked and lantern_on_rail_1_3 and px >= 6860.0:
		lantern_on_rail_1_3 = false
		carrying_lantern = true
		_sync_all_puzzle_visuals()

	# 4. `1-4` Once across the emerged reflection bridge (`X >= 9660`), return lantern to traveler's hand for the Cottage & Finale walk!
	if has_lantern_unlocked and lantern_on_water_pole_1_4 and px >= 9660.0:
		lantern_on_water_pole_1_4 = false
		carrying_lantern = true
		_sync_all_puzzle_visuals()

	# 5. Section transition seal notifications (`1-1` .. `1-4`)
	var new_sec := 1
	if px >= 8050.0:
		new_sec = 4
	elif px >= 5180.0:
		new_sec = 3
	elif px >= 2480.0:
		new_sec = 2
	if new_sec != current_section_idx:
		current_section_idx = new_sec
		_show_section_seal(new_sec)

	# 6. `1-4` Towering Great Cliff Zero-Spoiler Finale (`X >= 10185`, strictly on solid ground `py < 680`)
	if not finale_1_4_triggered and px >= 10185.0 and py < 680.0:
		_trigger_ch1_finale()


func _trigger_ch1_finale() -> void:
	finale_1_4_triggered = true
	if finale_holder != null:
		finale_holder.visible = true
		var tw := create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
		tw.tween_property(finale_holder, "modulate:a", 1.0, 1.2)
	if sfx_chime_player != null:
		sfx_chime_player.play()
	if sfx_bird_player != null and bird_rescued:
		sfx_bird_player.play()


func _sync_all_puzzle_visuals() -> void:
	if pavilion_low_1_3_sprite != null:
		pavilion_low_1_3_sprite.texture = _tex_pav_low_nolamp if has_lantern_unlocked else _tex_pav_low_lamp
	if pavilion_low_1_3_fg_sprite != null:
		pavilion_low_1_3_fg_sprite.texture = _tex_pav_low_fg_nolamp if has_lantern_unlocked else _tex_pav_low_fg_lamp
	if ancient_mirror_sprite != null and not _mirror_picking_up_anim:
		ancient_mirror_sprite.visible = not has_mountain_mirror
		if not has_mountain_mirror:
			ancient_mirror_sprite.modulate.a = 1.0
			ancient_mirror_sprite.position = Vector2(10186.0, 537.0)
	if traveler_sprite != null:
		traveler_sprite.texture = _tex_traveler_lantern if carrying_lantern else _tex_traveler_empty
	if traveler_warm_glow != null:
		traveler_warm_glow.visible = carrying_lantern
	if rail_hanging_lantern_sprite != null:
		rail_hanging_lantern_sprite.visible = lantern_on_rail_1_3
	if water_pole_lantern_sprite != null:
		water_pole_lantern_sprite.visible = lantern_on_water_pole_1_4
	_sync_rail_point_light()


func _pickup_ancient_mountain_mirror() -> void:
	has_mountain_mirror = true
	_mirror_picking_up_anim = true
	_sync_all_puzzle_visuals()
	_spawn_ink_ripple(Vector2(10186.0, 535.0), true)
	if sfx_chime_player != null:
		sfx_chime_player.play()
	if ancient_mirror_sprite != null:
		ancient_mirror_sprite.visible = true
		var mtw := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		mtw.tween_property(ancient_mirror_sprite, "position:y", 516.0, 0.72)
		mtw.tween_property(ancient_mirror_sprite, "modulate:a", 0.0, 0.42).set_delay(0.34)
		mtw.chain().tween_callback(func() -> void:
			_mirror_picking_up_anim = false
			if ancient_mirror_sprite != null:
				ancient_mirror_sprite.visible = not has_mountain_mirror
		)
	if finale_holder != null and finale_holder.visible:
		var tw := create_tween()
		tw.tween_property(finale_holder, "modulate:a", 0.0, 0.45)


func trigger_taohuayuan_3d_unfold(instant: bool = false) -> TaohuayuanVol2Summer3D:
	if in_3d_taohuayuan_mode and taohuayuan_3d_world != null:
		return taohuayuan_3d_world
	in_3d_taohuayuan_mode = true
	controls_enabled = false

	if taohuayuan_3d_world == null:
		var packed_3d := load("res://scenes/taohuayuan_vol2_summer_3d.tscn") as PackedScene
		if packed_3d != null:
			taohuayuan_3d_world = packed_3d.instantiate() as TaohuayuanVol2Summer3D
			taohuayuan_3d_world.request_return_to_ch1_section.connect(_on_return_from_3d_to_ch1)
			taohuayuan_3d_world.request_replay_taohuayuan_2d.connect(_on_replay_taohuayuan_from_3d)
			get_tree().root.add_child(taohuayuan_3d_world)

	_set_2d_layers_visible(false)
	if bgm_player != null:
		bgm_player.stop()
	if sfx_wheel_player != null:
		sfx_wheel_player.stop()

	if taohuayuan_3d_world != null:
		taohuayuan_3d_world.visible = true
		taohuayuan_3d_world.process_mode = Node.PROCESS_MODE_INHERIT
		taohuayuan_3d_world.enter_rift_reveal_from_2d(not instant)
	return taohuayuan_3d_world


func _set_2d_layers_visible(vis: bool) -> void:
	visible = vis
	if sky_layer != null:
		sky_layer.visible = vis
	if paper_unify_layer != null:
		paper_unify_layer.visible = vis
	if canopy_frame_layer != null:
		canopy_frame_layer.visible = vis
	if ui_layer != null:
		ui_layer.visible = vis
	if cam_2d != null:
		cam_2d.enabled = vis


func _on_return_from_3d_to_ch1(sec_idx: int) -> void:
	_exit_3d_taohuayuan_back_to_2d()
	jump_to_section(sec_idx)


func _on_replay_taohuayuan_from_3d() -> void:
	_exit_3d_taohuayuan_back_to_2d()
	jump_to_section(5)


func _exit_3d_taohuayuan_back_to_2d() -> void:
	if taohuayuan_3d_world != null:
		taohuayuan_3d_world.visible = false
		taohuayuan_3d_world.process_mode = Node.PROCESS_MODE_DISABLED
		if taohuayuan_3d_world.main_cam != null:
			taohuayuan_3d_world.main_cam.current = false
		if taohuayuan_3d_world.bgm_summer_guqin != null:
			taohuayuan_3d_world.bgm_summer_guqin.stop()
	in_3d_taohuayuan_mode = false
	controls_enabled = true
	_set_2d_layers_visible(true)
	if bgm_player != null and not bgm_player.playing:
		bgm_player.play()
	if sfx_wheel_player != null and not sfx_wheel_player.playing:
		sfx_wheel_player.play()


# ---------------------------------------------------------------------------
# Spirit Bird Flight & Perch Animation + Wet-Ink Ripples + Contextual Prompts
# ---------------------------------------------------------------------------
func _fly_bird_to(dest: Vector2, dur: float = 0.42) -> void:
	if _bird_flight_tween != null and _bird_flight_tween.is_valid():
		_bird_flight_tween.kill()
	_bird_is_flying = true
	spirit_bird_sprite.flip_h = (dest.x < spirit_bird.global_position.x)
	_bird_flight_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_bird_flight_tween.tween_property(spirit_bird, "global_position", dest, dur)
	_bird_flight_tween.tween_callback(func() -> void:
		_bird_is_flying = false
	)


func _update_spirit_bird(delta: float) -> void:
	_bird_anim_t += delta
	if spirit_bird == null:
		return

	if not bird_rescued:
		# Fluttering inside 1-2 high stone niche behind dark ink vines
		spirit_bird.global_position = Vector2(2900.0, 392.0 + sin(_bird_anim_t * 7.0) * 3.0)
		spirit_bird_sprite.texture = _tex_bird_frames[1 + (int(_bird_anim_t * 9.0) % 3)]
		spirit_bird_sprite.flip_h = true
		return

	if _bird_is_flying:
		spirit_bird_sprite.texture = _tex_bird_frames[1 + (int(_bird_anim_t * 15.0) % 3)]
		return

	if bird_location == "left_pine" and pine_1_2_left_branch_pivot != null:
		var tip := pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D
		spirit_bird.global_position = tip.global_position + Vector2(0.0, -6.2 + sin(_bird_anim_t * 3.0) * 0.8)
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = false
		spirit_bird_sprite.rotation_degrees = 0.0
	elif bird_location == "right_pine" and pine_1_2_right_branch_pivot != null:
		var tip := pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D
		spirit_bird.global_position = tip.global_position + Vector2(0.0, -6.2 + sin(_bird_anim_t * 3.0) * 0.8)
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = true
		spirit_bird_sprite.rotation_degrees = 0.0
	else:
		# Claws planted directly on traveler's back pine-soot shoulder (`shoulder_px = [97, 82]` -> `(-12.5, -70.8)` for 0.088 bird)!
		var sh_off := Vector2(-12.5 if _facing_right else 12.5, -70.8 + sin(_bird_anim_t * 3.4) * 1.1)
		var target_sh := traveler.global_position + sh_off
		if spirit_bird.global_position.distance_to(target_sh) > 140.0:
			spirit_bird.global_position = target_sh
		else:
			spirit_bird.global_position = spirit_bird.global_position.lerp(target_sh, clampf(delta * 18.0, 0.0, 1.0))
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = not _facing_right
		# Curious head-tilt at the 1-4 Great Cliff light crevice (`肩头灵鸟歪头好奇张望`)
		if finale_1_4_triggered:
			spirit_bird_sprite.flip_h = false
			spirit_bird_sprite.rotation_degrees = sin(_bird_anim_t * 2.4) * 11.0 + 6.0
		else:
			spirit_bird_sprite.rotation_degrees = 0.0


func _spawn_ink_ripple(pos: Vector2, is_splash: bool) -> void:
	if ripple_root == null:
		return
	var sp := Sprite2D.new()
	sp.texture = _tex_ink_ring
	sp.position = pos + Vector2(0.0, 2.0)
	sp.scale = Vector2(0.36, 0.12) if not is_splash else Vector2(0.52, 0.24)
	sp.modulate = Color(0.16, 0.19, 0.21, 0.25 if not is_splash else 0.34)
	ripple_root.add_child(sp)


func _update_ripples_and_ambience(delta: float) -> void:
	for ch in ripple_root.get_children():
		var sp := ch as Sprite2D
		sp.scale += Vector2(delta * 0.85, delta * 0.24)
		sp.modulate.a -= delta * 0.42
		if sp.modulate.a <= 0.015:
			sp.queue_free()

	if cliff_crevice_glow != null:
		var pulse := 0.42 + 0.18 * sin(Time.get_ticks_msec() * 0.0024)
		cliff_crevice_glow.modulate.a = pulse
		if cliff_fissure_crack != null:
			cliff_fissure_crack.modulate.a = 0.65 + 0.30 * sin(Time.get_ticks_msec() * 0.0024)

	# 1-4 Great Cliff Anomaly (`每隔 ~3 秒落花与青鸟径直飞入看似实心的黑墨绝壁中消失`, Ref C Panel 1!)
	if bird_rescued and not _bird_is_flying and not _bird_phasing_into_cliff and traveler.global_position.x >= 9980.0 and bird_location == "shoulder":
		_bird_anomaly_timer -= delta
		if _bird_anomaly_timer <= 0.0:
			_bird_anomaly_timer = 3.2
			_play_bird_phase_into_cliff_anomaly()
	if waterwheel_splash_sprite != null:
		var sp_t := Time.get_ticks_msec() * 0.0055
		waterwheel_splash_sprite.scale = Vector2(0.92 + 0.05 * sin(sp_t), 0.90 + 0.07 * cos(sp_t * 1.3))
		waterwheel_splash_sprite.modulate.a = 0.84 + 0.12 * sin(sp_t * 1.7)

	if _seal_fade_timer > 0.0:
		_seal_fade_timer -= delta
		if _seal_fade_timer <= 1.2 and section_seal_holder != null:
			section_seal_holder.modulate.a = clampf(_seal_fade_timer / 1.2, 0.0, 1.0)


func _update_contextual_prompt() -> void:
	if world_prompt_node == null:
		return
	var p := traveler.global_position
	var txt := ""
	var anchor := Vector2.ZERO

	if not bird_rescued and p.distance_to(Vector2(2900.0, 412.0)) < 105.0:
		txt = "「断藤救鸟 · F」"
		anchor = Vector2(2900.0, 348.0)
	elif not has_lantern_unlocked and p.distance_to(Vector2(5715.0, 648.0)) < 115.0:
		txt = "「拾朱砂灯 · F」"
		anchor = Vector2(5715.0, 520.0)
	elif not has_pine_soot_ink and not pine_1_3_completed and p.distance_to(Vector2(5895.0, 500.0)) < 92.0:
		txt = "「蘸松烟墨 · F」"
		anchor = Vector2(5895.0, 445.0)
	elif has_pine_soot_ink and not pine_1_3_completed and p.distance_to(Vector2(6110.0, 500.0)) < 240.0:
		txt = "「唤鸟补松 · C」"
		anchor = Vector2(6195.0, 325.0)
	elif has_lantern_unlocked and p.distance_to(rail_stand_1_3_node.global_position) < 100.0:
		txt = "「推轨 Q/E · 取灯 F」" if lantern_on_rail_1_3 else "「挂灯滑轨 · F」"
		anchor = rail_stand_1_3_node.global_position + Vector2(0.0, -148.0)
	elif bird_rescued and p.x >= 3210.0 and p.x <= 3420.0 and bird_location != "left_pine":
		txt = "「唤鸟压枝 · C」"
		anchor = Vector2(3385.0, 382.0)
	elif bird_rescued and p.x >= 3770.0 and p.x <= 3940.0 and bird_location != "right_pine":
		txt = "「唤鸟落右松 · C」"
		anchor = Vector2(3860.0, 432.0)
	elif has_lantern_unlocked and not water_bridge_1_4_active and p.distance_to(Vector2(9142.0, 528.0)) < 145.0:
		txt = "「挂灯映水 · F」"
		anchor = Vector2(9155.0, 468.0)
	elif not has_mountain_mirror and p.distance_to(Vector2(10186.0, 536.0)) < 118.0:
		txt = "「拾观山古镜 · F」"
		anchor = Vector2(10186.0, 468.0)
	elif has_mountain_mirror and p.x >= 10040.0:
		txt = "「[Tab] · 观山」"
		anchor = Vector2(10198.0, 366.0)
		world_prompt_node.modulate.a = 0.84 + 0.15 * sin(Time.get_ticks_msec() * 0.0035)

	if txt != "":
		if txt != "「[Tab] · 观山」":
			world_prompt_node.modulate.a = 1.0
		world_prompt_node.visible = true
		world_prompt_node.position = anchor
		world_prompt_label.text = txt
	else:
		world_prompt_node.visible = false


func _show_section_seal(sec_idx: int) -> void:
	if section_seal_holder == null:
		return
	var titles := {
		1: "壹 · 雾麓青石径",
		2: "贰 · 远山双松崖",
		3: "叁 · 崖亭青石阶",
		4: "肆 · 幽涧春溪桥",
	}
	section_seal_tex.texture = load("res://assets/ch1_2d/seal_1_%d.png" % clampi(sec_idx, 1, 4)) as Texture2D
	section_title_label.text = String(titles.get(sec_idx, ""))
	section_seal_holder.modulate.a = 1.0
	_seal_fade_timer = 4.2


func _update_camera_and_sky(delta: float) -> void:
	if cam_2d != null and not manual_camera_override:
		var look_ahead := 135.0 if _facing_right else -90.0
		var target_x := clampf(traveler.global_position.x + look_ahead, VIEW_W * 0.5, SCROLL_MAX_X - VIEW_W * 0.5)
		cam_2d.position.x = lerpf(cam_2d.position.x, target_x, clampf(delta * 5.2, 0.0, 1.0))
		cam_2d.position.y = VIEW_H * 0.5

	_update_sky_sun_shader()


func _update_sky_sun_shader() -> void:
	if sky_mat == null:
		return
	var t_sun := clampf((sun_angle_deg - 12.0) / 156.0, 0.0, 1.0)
	var sun_u := lerpf(0.14, 0.86, t_sun)
	# Gentle celestial dome arc across the top Xuan sky whitespace
	var sun_v := 0.145 + pow(absf(sun_u - 0.5) * 2.0, 1.85) * 0.125
	sky_mat.set_shader_parameter("u_sun_uv", Vector2(sun_u, sun_v))
	if cam_2d != null:
		sky_mat.set_shader_parameter("u_cam_offset", cam_2d.position)
		if paper_unify_mat != null:
			paper_unify_mat.set_shader_parameter("u_cam_offset", cam_2d.position)
		# Smoothly show viewport-edge forest canopies in deep woodland `1-1` (`cam.x < 2250`) and valley stream `1-4` (`cam.x > 8200`),
		# fading out in high-altitude `1-2`/`1-3` and hiding at `2.35x` close-up zoom so close-up crops stay pure!
		var zoom_ok := 1.0 - clampf((cam_2d.zoom.x - 1.15) / 0.35, 0.0, 1.0)
		var cx := cam_2d.position.x
		var in_valley := maxf(1.0 - smoothstep(1950.0, 2450.0, cx), smoothstep(8150.0, 8650.0, cx))
		if canopy_left_tex != null:
			canopy_left_tex.modulate.a = 0.88 * in_valley * zoom_ok
		if canopy_right_tex != null:
			canopy_right_tex.modulate.a = 0.88 * in_valley * zoom_ok


func _play_bird_phase_into_cliff_anomaly() -> void:
	if spirit_bird == null or spirit_bird_sprite == null:
		return
	_bird_phasing_into_cliff = true
	_bird_is_flying = true
	spirit_bird_sprite.flip_h = false
	spirit_bird_sprite.rotation_degrees = -6.0
	var fissure_pt := Vector2(10262.0, 462.0)
	if _bird_flight_tween != null and _bird_flight_tween.is_valid():
		_bird_flight_tween.kill()
	_bird_flight_tween = create_tween()
	_bird_flight_tween.tween_property(spirit_bird, "global_position", fissure_pt, 0.52)
	_bird_flight_tween.parallel().tween_property(spirit_bird_sprite, "modulate:a", 0.0, 0.22).set_delay(0.30)
	_bird_flight_tween.tween_interval(0.45)
	_bird_flight_tween.tween_callback(func() -> void:
		spirit_bird.global_position = fissure_pt + Vector2(-8.0, -14.0)
		spirit_bird_sprite.flip_h = true
	)
	_bird_flight_tween.tween_property(spirit_bird_sprite, "modulate:a", 1.0, 0.20)
	_bird_flight_tween.parallel().tween_property(
		spirit_bird,
		"global_position",
		traveler.global_position + Vector2(-12.5 if _facing_right else 12.5, -70.8),
		0.45
	)
	_bird_flight_tween.tween_callback(func() -> void:
		_bird_is_flying = false
		_bird_phasing_into_cliff = false
		spirit_bird_sprite.modulate.a = 1.0
	)


func _on_shadow_bridge_connected(_caster_id: String) -> void:
	if sfx_chime_player != null and not sfx_chime_player.playing:
		sfx_chime_player.play()


# ---------------------------------------------------------------------------
# Quick Section Jump (`[1]~[4]` & `[R]` Reset) + Verification Helper API
# ---------------------------------------------------------------------------
func jump_to_section(sec_idx: int) -> void:
	if in_3d_taohuayuan_mode:
		_exit_3d_taohuayuan_back_to_2d()
	var is_taohuayuan_shortcut := (sec_idx == 5)
	current_section_idx = 4 if is_taohuayuan_shortcut else clampi(sec_idx, 1, 4)
	finale_1_4_triggered = false
	if is_taohuayuan_shortcut:
		has_mountain_mirror = false
	if finale_holder != null:
		finale_holder.visible = false
		finale_holder.modulate.a = 0.0

	match sec_idx:
		1:
			set_sun_angle(78.0)
			stele_1_1_raised = false
			if plate_1_1_sprite != null:
				plate_1_1_sprite.position.y = 390.0
			if stele_1_1_sprite != null:
				stele_1_1_sprite.position.y = 424.0 - 226.0 * 0.5 + 149.0
			var cs := shadow_engine.get_caster("c11_stele_bridge")
			if cs != null:
				cs.enabled = false
			traveler.global_position = Vector2(220.0, 538.0)
		2:
			set_sun_angle(62.0)
			_set_bird_perch_on_slender_pine("shoulder")
			traveler.global_position = Vector2(2580.0, 518.0)
		3:
			if not bird_rescued:
				bird_rescued = true
				if niche_vines_node != null:
					niche_vines_node.visible = false
			bird_location = "shoulder"
			set_sun_angle(42.0)
			traveler.global_position = Vector2(5280.0, 498.0)
		4:
			if not bird_rescued:
				bird_rescued = true
				if niche_vines_node != null:
					niche_vines_node.visible = false
			bird_location = "shoulder"
			has_lantern_unlocked = true
			carrying_lantern = true
			lantern_on_rail_1_3 = false
			set_sun_angle(45.0)
			traveler.global_position = Vector2(8180.0, 538.0)
		5:
			# `[5]` Shortcut directly to `1-4` Towering Great Cliff right before the Ancient Mountain-Viewing Mirror!
			bird_rescued = true
			if niche_vines_node != null:
				niche_vines_node.visible = false
			bird_location = "shoulder"
			has_lantern_unlocked = true
			carrying_lantern = true
			lantern_on_rail_1_3 = false
			lantern_on_water_pole_1_4 = false
			if not water_bridge_1_4_active:
				_activate_water_reflection_bridge(true)
				lantern_on_water_pole_1_4 = false
				carrying_lantern = true
			has_mountain_mirror = false
			set_sun_angle(46.0)
			_facing_right = true
			traveler.global_position = Vector2(10118.0, 534.0)
			spirit_bird.global_position = traveler.global_position + Vector2(-12.5, -70.8)

	traveler.velocity = Vector2.ZERO
	_last_safe_pos = traveler.global_position
	_sync_all_puzzle_visuals()
	shadow_engine.update_all_shadows(0.016)
	if cam_2d != null and not manual_camera_override:
		cam_2d.position.x = clampf(traveler.global_position.x + 120.0, VIEW_W * 0.5, SCROLL_MAX_X - VIEW_W * 0.5)
	_show_section_seal(current_section_idx)
