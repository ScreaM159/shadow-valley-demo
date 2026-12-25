class_name Ch1Pure2DMain
extends Node2D

## 《影谷长卷》Godot 4.8 第一章《早春 · 淡雾初行》Phase A 轻盈《GRIS》地形重塑与素材清场版主控 (`scripts/ch1_pure2d_main.gd`)
## - 100% 彻底清场反目标旧素材（0 残留：`stone_stele`, `plate_1_1_sprite`, `stone_lamp_pillar`, `inkstone_table`,
##   `lantern_rail_stand`+滑轨, `pine_13_upper_*`, `waterwheel*`, `cottage`, `bridge_emerged_intact`, `cliff_stepped`, `crag_island`）
## - 15,600 px 级连绵《GRIS》波浪细墨线长坡（暖宣纸素白底 + 极淡早春嫩青绿/浅青灰水彩 + ~1.8px 淡墨细线 + 圆润淡墨小孤石）
## - 全段柔边浅墨承影雾崖 + 消除平头黑矩形与树冠间隙虚空行走（实心连续湿墨影带上缘 1:1 贴合碰撞折线）
## - 天际暖金朱晕日轮 + 纤细淡金星弧轨迹线与折线连星点（调光柔亮浮现，松手 1.2s 平滑淡回微光）+ 4 道斜向水彩光束
## - 重置本关快捷键迁移至 `Backspace`（释放 `KEY_R` 供 Phase B 全自由指挥青鸟；保留 `[1]~[4]` 跳四段、`[5]` 跳大绝壁体验 3D 桃花源）

const VIEW_W := 1280.0
const VIEW_H := 720.0
const SCROLL_MAX_X := Ch1LevelLayout.SCROLL_MAX_X
const LEVEL_RECT := Ch1LevelLayout.LEVEL_RECT

# GRIS camera framing constants (1280x720 viewport)
const TRAVELER_CELL_CHAR_H := 396.0
const TRAVELER_SCALE := 0.1465 # World character height = 396 * 0.1465 = 58.014 px
const ZOOM_NORMAL := 0.88      # Normal cruise: 58.014 * 0.88 = 51.05 px = 7.09% of 720px (strictly within 6.5%..7.8%!)
const ZOOM_VISTA := 0.71       # Vista (1-2 & 1-4): 58.014 * 0.71 = 41.19 px = 5.72% of 720px (strictly within 5.2%..6.2%!)
const TARGET_SCREEN_Y_RATIO := 0.715 # Lower golden walking band (66%..76%), leaving 70%~75% airy Xuan sky & Song peaks!
const CAM_DEADZONE_HALF := Vector2(46.0, 26.0)
const CAM_LOOK_AHEAD_MAX := 82.0

# Traveler movement, platform feel & strict jump height (~57px max jump, ~136px reach)
const MOVE_SPEED := 228.0
const MOVE_ACCEL := 1720.0
const GRAVITY := 1280.0
const JUMP_VELOCITY := -382.0
const COYOTE_TIME_SEC := 0.10
const JUMP_BUFFER_SEC := 0.12
const WALK_CYCLE_STRIDE_PX := 62.0
const SAFE_EDGE_RETREAT_PX := 28.0

# Approved GRIS v2 Pale-White & Celadon Hero Assets (`res://assets/ch1_2d/gris_v2/`, kept pure & bright without dark prop_ink mud!)
const TEX_PATH_PAGODA_WHITE := "res://assets/ch1_2d/gris_v2/pagoda_white_tilted.png"
const TEX_PATH_BRIDGE_WHITE := "res://assets/ch1_2d/gris_v2/arch_bridge_white_intact.png"
const TEX_PATH_BRIDGE_RUINED := "res://assets/ch1_2d/gris_v2/arch_bridge_white_ruined.png"
const TEX_PATH_GATE_WHITE := "res://assets/ch1_2d/gris_v2/gate_1_4_prosperous.png"
const TEX_PATH_GATE_RUINED := "res://assets/ch1_2d/gris_v2/gate_1_4_ruined.png"
const TEX_PATH_PAVILION_PALE := "res://assets/ch1_2d/gris_v2/pavilion_gris_pale.png"
const TEX_PATH_CLOUD_ARCH := "res://assets/ch1_2d/gris_v2/cloud_arch_cliff_gris.png"
const TEX_PATH_MIST_RECEIVER := "res://assets/ch1_2d/mist_cliff_receiver.png"
const TEX_PATHS_MIST_VARIANTS := [
	"res://assets/ch1_2d/gris_v2/mist_cliff_receiver_a.png",
	"res://assets/ch1_2d/gris_v2/mist_cliff_receiver_b.png",
	"res://assets/ch1_2d/gris_v2/mist_cliff_receiver_c.png",
]

# Phase B Strong-Light Dissolve, Full-Freedom Lantern / Spirit Bird & Phase C Dual-Time (`R_time_anchor`) Constants
const R_DISSOLVE_HELD := 165.0
const R_DISSOLVE_PLACED := 225.0
const R_TIME_ANCHOR := 250.0
const MAX_BIRD_CMD_RADIUS := 560.0
const BIRD_MAGNET_SNAP_PX := 48.0
const HOOK_MAGNET_SNAP_PX := 44.0
const BIRD_RECALL_NEAR_PX := 90.0

# Core puzzle, dual-time & progression state flags
var sun_angle_deg: float = 74.0 # [12.0 .. 168.0]
var global_era_t: float = 0.0 # [0.0 = Morning Prosperous (<=52°), 1.0 = Dusk Ruined (>=128°)]
var time_anchor_active: bool = false # Strictly FALSE when carrying_lantern == true! Active ONLY when off-hand/settled!
var frozen_era_t: float = 0.0
var _time_anchor_halo_reveal: float = 0.0
var _last_latched_anchor_pos: Vector2 = Vector2(-99999.0, -99999.0)
var _auto_dusk_on_1_4_entry_done: bool = false
var dual_time_entities: Dictionary = {} # entity_id -> Dictionary
var bird_rescued: bool = false
var bird_location: String = "trapped" # "trapped" | "shoulder" | "left_pine" | "right_pine" | "shoal_hidden_branch" | "hover"
var has_lantern_unlocked: bool = false
var carrying_lantern: bool = false
var lantern_placed_1_3: bool = false
var lantern_state: String = "locked" # "locked" | "held" | "ground" | "hook_1_3b" | "bird" | "bird_returning"
var _placed_lantern_pos: Vector2 = Vector2.ZERO
var _bird_hover_pos: Vector2 = Vector2.ZERO
var collected_seals: Dictionary = {} # seal_id -> true (4 total across Ch.1; #1~#3 active in Phase B)
var finale_1_4_triggered: bool = false
var has_mountain_mirror: bool = false
var _mirror_picking_up_anim: bool = false
var in_3d_taohuayuan_mode: bool = false
var current_section_idx: int = 1

# Core sub-nodes (0 `canopy_frame_layer`, 0 banned legacy props!)
var sky_layer: CanvasLayer
var sky_rect: ColorRect
var sky_mat: ShaderMaterial
var sunbeam_holder: Node2D
var sunbeam_rect: ColorRect
var sunbeam_mat: ShaderMaterial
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

# Active Phase A & Phase B puzzle, collectible & landmark props
var niche_vines_node: Node2D
var pine_1_2_left_branch_pivot: Node2D
var pine_1_2_right_branch_pivot: Node2D
var pine_1_2_hidden_branch_pivot: Node2D
var _pine_1_2_tween: Tween
var cloud_wall_1_3_sprite: Sprite2D
var cloud_wall_1_3_rect: Rect2 = Ch1LevelLayout.CLOUD_WALL_RECT
var pavilion_low_1_3_sprite: Sprite2D
var pavilion_low_1_3_fg_sprite: Sprite2D
var low_pavilion_hanging_lantern: Sprite2D
var hook_1_3b_visual_node: Node2D
var world_lantern_node: Node2D
var world_lantern_sprite: Sprite2D
var world_lantern_dissolve_ring: Line2D
var world_lantern_time_halo_rect: ColorRect
var world_lantern_time_halo_mat: ShaderMaterial
var world_lantern_ground_shadow: Sprite2D
var bird_snap_ring_node: Node2D
var _seal_nodes: Dictionary = {}
var distant_pagoda_silhouette_node: Node2D
var pagoda_1_4_root: Node2D
var gate_1_4_sprite: Sprite2D
var gate_1_4_prosperous_sprite: Sprite2D
var _era_dissolve_shader: Shader
var _finale_gold_threads: Array[Line2D] = []
var cliff_crevice_glow: Sprite2D
var cliff_fissure_crack: Line2D
var ancient_mirror_sprite: Sprite2D
var _bird_anomaly_timer: float = 1.6
var _bird_phasing_into_cliff: bool = false
var _dissolve_vapor_cooldown: float = 0.0
var _era_shift_sfx_cooldown: float = 0.0

# Phase D 4-Zone Early-Spring Celadon Bloom, Camera Breathing & 3D Async Preload State
const TAOHUAYUAN_3D_SCENE_PATH := "res://scenes/taohuayuan_vol2_summer_3d.tscn"
var zone_bloom_unlocked: Array[bool] = [false, false, false, false]
var _zone_bloom_cur: Vector4 = Vector4.ZERO
var _zone_bloom_goal: Vector4 = Vector4.ZERO
var _camera_breath_zoom_offset: float = 0.0
var _camera_breath_tween: Tween
var _thy3d_preload_requested: bool = false
var _thy3d_preload_ready: bool = false
var _valley_mist_nodes_1_2: Array[CanvasItem] = []

# Classical Song calligraphy UI, soft ink-wash world prompt, Hidden Ink Seal tally & 5s minimal onboarding tutorial
var callig_font: Font
var world_prompt_node: Node2D
var world_prompt_bg: Sprite2D
var world_prompt_label: Label
var tutorial_move_holder: Control
var tutorial_move_label: Label
var tutorial_sun_holder: Control
var tutorial_sun_label: Label
var section_seal_holder: Control
var section_seal_tex: TextureRect
var section_title_label: Label
var ink_seal_hud_holder: Control
var ink_seal_hud_label: Label
var _ink_seal_hud_timer: float = 0.0
var finale_holder: Control
var finale_seal_tex: TextureRect
var finale_title_label: Label
var finale_poem_label: Label

# Phase D Real CC0 4-Stem `AudioStreamSynchronized` (`&"BGM"`) + 12 Natural CC0 SFX (`&"SFX"`)
var bgm_player: AudioStreamPlayer
var bgm_sync_stream: AudioStreamSynchronized
var _bgm_fade_tween: Tween
var _stem_cur_lin: Array[float] = [1.0, 0.001, 0.001, 0.001]
var _stem_goal_lin: Array[float] = [1.0, 0.001, 0.001, 0.001]
var _stem_fade_dur: Array[float] = [1.5, 2.8, 2.8, 3.0]
var sfx_chime_player: AudioStreamPlayer
var sfx_lantern_player: AudioStreamPlayer
var sfx_bird_player: AudioStreamPlayer
var sfx_bird_fly_player: AudioStreamPlayer
var sfx_era_shift_player: AudioStreamPlayer
var sfx_ink_step_player: AudioStreamPlayer
var sfx_stone_step_player: AudioStreamPlayer
var sfx_shadow_dissolve_player: AudioStreamPlayer
var sfx_seal_collect_player: AudioStreamPlayer

# Textures & Shaders cache
var _tex_traveler_empty: Texture2D
var _tex_traveler_lantern: Texture2D
var _tex_pav_low_lamp: Texture2D
var _tex_pav_low_nolamp: Texture2D
var _tex_pav_low_fg_lamp: Texture2D
var _tex_pav_low_fg_nolamp: Texture2D
var _tex_bird_frames: Array[Texture2D] = []
var _tex_radial_glow: Texture2D
var _tex_ink_ring: Texture2D
var _tex_prompt_vig: Texture2D
var _tex_rounded_pebbles: Texture2D
var _tex_paper_tile: Texture2D
var _tex_rock_cun: Texture2D
var _tex_bluestone: Texture2D
var _terrain_shader: Shader
var _prop_ink_shader: Shader

# Runtime animation, feel, star-arc fade, tutorial & frame-rate-independent camera state
var controls_enabled: bool = true
var manual_camera_override: bool = false
var _facing_right: bool = true
var _walk_cycle_px: float = 0.0
var _prev_walk_frame: int = 0
var _idle_time: float = 0.0
var _last_safe_pos: Vector2 = Ch1LevelLayout.SPAWN_SEC_1
var _coyote_timer: float = 0.0
var _jump_buffer_timer: float = 0.0
var _was_on_floor: bool = true
var _pre_land_vy: float = 0.0
var _landing_squash: Vector2 = Vector2.ONE
var _squash_tween: Tween
var _motion_lean_rad: float = 0.0
var _prev_vel_x: float = 0.0
var _gait_bob_y: float = 0.0

var _cam_focus: Vector2 = Ch1LevelLayout.SPAWN_SEC_1
var _prev_traveler_phys_pos: Vector2 = Ch1LevelLayout.SPAWN_SEC_1
var _cam_look_ahead_x: float = 0.0
var _cam_zoom_cur: float = ZOOM_NORMAL

var _tutorial_move_elapsed: float = 0.0
var _tutorial_move_dismissed: bool = false
var _tutorial_sun_ref_deg: float = 74.0
var _tutorial_sun_dismissed: bool = false
var _tutorial_sun_pulse_cur: float = 0.0

var _dragging_sun: bool = false
var _star_arc_hold_timer: float = 0.0
var _star_arc_reveal_cur: float = 0.0

var _jump_prev_pressed: bool = false
var _interact_prev_pressed: bool = false
var _bird_cmd_prev_pressed: bool = false
var _bird_anim_t: float = 0.0
var _bird_flight_tween: Tween
var _bird_is_flying: bool = false
var _seal_fade_timer: float = 0.0


func _ready() -> void:
	_load_core_resources()
	_build_l0_xuan_sky_layer()
	_build_l1_l2_parallax_mountains_and_mist()
	_build_angled_watercolor_sunbeam_layer()
	_build_l3_main_handscroll()
	_build_l4_foreground_bamboo_mist_and_weather()
	_build_global_xuan_paper_unify_layer()
	_build_classical_song_ui_layer()
	_build_audio_atmosphere()

	_sync_all_puzzle_visuals()
	shadow_engine.sun_angle_deg = sun_angle_deg
	shadow_engine.mark_all_dirty()
	shadow_engine.update_all_shadows(0.016)
	_snap_camera_to_traveler()
	_update_sky_sun_shader()
	_show_section_seal(1)


func _exit_tree() -> void:
	_kill_active_puzzle_tweens()
	for tw in [_squash_tween, _bgm_fade_tween, _camera_breath_tween]:
		if tw != null and tw.is_valid():
			tw.kill()
	for p in [
		bgm_player,
		sfx_chime_player,
		sfx_lantern_player,
		sfx_bird_player,
		sfx_bird_fly_player,
		sfx_era_shift_player,
		sfx_ink_step_player,
		sfx_stone_step_player,
		sfx_shadow_dissolve_player,
		sfx_seal_collect_player,
	]:
		if p != null:
			p.stop()
			p.stream = null
	bgm_sync_stream = null
	if taohuayuan_3d_world != null and is_instance_valid(taohuayuan_3d_world):
		if not taohuayuan_3d_world.is_queued_for_deletion():
			taohuayuan_3d_world.queue_free()
		taohuayuan_3d_world = null


func get_mirror_world_pos() -> Vector2:
	return Ch1LevelLayout.MIRROR_WORLD_POS


func _load_core_resources() -> void:
	_tex_traveler_empty = load("res://assets/ch1_2d/traveler_2d_empty.png") as Texture2D
	_tex_traveler_lantern = load("res://assets/ch1_2d/traveler_2d_lantern.png") as Texture2D
	if not ResourceLoader.exists(TEX_PATH_PAVILION_PALE):
		_tex_pav_low_lamp = load("res://assets/ch1_2d/pavilion_low.png") as Texture2D
		_tex_pav_low_nolamp = load("res://assets/ch1_2d/pavilion_low_nolamp.png") as Texture2D
		_tex_pav_low_fg_lamp = load("res://assets/ch1_2d/pavilion_low_fg.png") as Texture2D
		_tex_pav_low_fg_nolamp = load("res://assets/ch1_2d/pavilion_low_nolamp_fg.png") as Texture2D
	_tex_paper_tile = load("res://assets/ch1_2d/xuan_paper_tile.png") as Texture2D
	for i in range(4):
		_tex_bird_frames.append(load("res://assets/ch1_2d/bird_%d.png" % i) as Texture2D)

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
		sys_f.font_names = PackedStringArray(["STKaiti", "KaiTi", "FangSong", "SimSun", "Microsoft YaHei", "PingFang SC", "Noto Serif CJK SC"])
		callig_font = sys_f

	_tex_radial_glow = _create_soft_radial_texture(128, false)
	_tex_ink_ring = _create_soft_radial_texture(64, true)
	_tex_prompt_vig = _create_prompt_vignette_texture(220, 52)
	_tex_rounded_pebbles = _create_gris_rounded_pebble_texture(168, 76)
	_tex_rock_cun = load("res://assets/textures/ink_rock_cun_albedo.png") as Texture2D
	_tex_bluestone = load("res://assets/textures/bluestone_grain_albedo.png") as Texture2D
	_terrain_shader = load("res://shaders/ch1_2d_terrain.gdshader") as Shader
	_prop_ink_shader = load("res://shaders/ch1_2d_prop_ink.gdshader") as Shader


func _create_soft_radial_texture(sz: int, is_ring: bool) -> ImageTexture:
	var img := Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var c := float(sz) * 0.5
	for y in range(sz):
		for x in range(sz):
			var r := Vector2(float(x) - c + 0.5, float(y) - c + 0.5).length() / c
			var a := 0.0
			if is_ring:
				var dr := (r - 0.42) / 0.34
				var rr := r * 1.55
				a = (exp(-(dr * dr)) * 0.54 + exp(-(rr * rr)) * 0.46) * smoothstep(1.0, 0.56, r)
			else:
				var rg := r * 1.85
				a = exp(-(rg * rg)) * smoothstep(1.0, 0.72, r)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, clampf(a, 0.0, 1.0)))
	return ImageTexture.create_from_image(img)


func _create_prompt_vignette_texture(w: int, h: int) -> ImageTexture:
	var img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	var cx := float(w - 1) * 0.5
	var cy := float(h - 1) * 0.5
	for py in range(h):
		var ny := (float(py) - cy) / maxf(cy, 1.0)
		for px in range(w):
			var nx := (float(px) - cx) / maxf(cx, 1.0)
			var d2 := nx * nx * 1.05 + ny * ny * 1.35
			var va := exp(-d2 * 2.15) * smoothstep(1.0, 0.54, sqrt(maxf(d2, 0.0))) * 0.66
			img.set_pixel(px, py, Color(0.065, 0.082, 0.092, clampf(va, 0.0, 1.0)))
	return ImageTexture.create_from_image(img)


## Minimalist GRIS × Northern Song Rounded Pale-Ink Pebbles (`圆润淡墨小孤石`, 1.5px pale-ink outline + warm-celadon wash)
func _create_gris_rounded_pebble_texture(w: int, h: int) -> ImageTexture:
	var img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	for py in range(h):
		for px in range(w):
			var fx := float(px)
			var fy := float(py)
			# Stone A (larger smooth rounded stone on left)
			var ax := (fx - 64.0) / 36.0
			var ay := (fy - 44.0) / (21.0 if fy < 44.0 else 15.0)
			var da := sqrt(ax * ax + ay * ay) + sin(fx * 0.09 + fy * 0.07) * 0.035
			# Stone B (smaller companion pebble tucked lower-right)
			var bx := (fx - 116.0) / 22.0
			var by := (fy - 52.0) / (13.5 if fy < 52.0 else 10.0)
			var db := sqrt(bx * bx + by * by) + cos(fx * 0.11 - fy * 0.08) * 0.035

			var d := minf(da, db)
			var is_b := db < da
			if d <= 1.04:
				var fill_a := smoothstep(1.04, 0.96, d)
				var rim := exp(-pow((d - 0.965) / 0.048, 2.0)) * smoothstep(58.0, 32.0, fy)
				var shade := clampf(((fy - (36.0 if not is_b else 46.0)) / 24.0) * 0.5 + 0.35, 0.0, 1.0)
				var base_col := Color(0.845, 0.855, 0.838).lerp(Color(0.695, 0.725, 0.715), shade)
				var out_col := base_col.lerp(Color(0.35, 0.39, 0.40), rim * 0.68)
				# Soft ground contact dissolve at stone base
				var bot_soft := smoothstep(68.0, 54.0, fy) * 0.25 + 0.75
				img.set_pixel(px, py, Color(out_col.r, out_col.g, out_col.b, clampf(fill_a * 0.86 * bot_soft, 0.0, 1.0)))
	return ImageTexture.create_from_image(img)


# ---------------------------------------------------------------------------
# L0 (`CanvasLayer` layer = -20): Raw Xuan Paper + Warm-Gold Sun + Slender Pale-Gold Star-Arc & Constellation
# ---------------------------------------------------------------------------
func _build_l0_xuan_sky_layer() -> void:
	sky_layer = CanvasLayer.new()
	sky_layer.name = "L0_XuanSkyLayer"
	sky_layer.layer = -20
	add_child(sky_layer)

	sky_rect = ColorRect.new()
	sky_rect.name = "XuanPaperAndWarmGoldSun"
	sky_rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sky_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE

	sky_mat = ShaderMaterial.new()
	sky_mat.shader = load("res://shaders/ch1_2d_xuan_sky.gdshader") as Shader
	sky_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	sky_mat.set_shader_parameter("u_viewport_size", Vector2(VIEW_W, VIEW_H))
	sky_mat.set_shader_parameter("u_star_arc_reveal", 0.0)
	sky_rect.material = sky_mat
	sky_layer.add_child(sky_rect)


# ---------------------------------------------------------------------------
# L1 & L2: Northern Song Distant Pale-Ink Mountains, Ribbon Waterfall Peaks & 75% Open Xuan Sky Negative Space!
# ---------------------------------------------------------------------------
func _build_l1_l2_parallax_mountains_and_mist() -> void:
	var bg_tex := load("res://assets/ch1_2d/bg_distant_mountains_seamless.png") as Texture2D
	var peak_tex := load("res://assets/ch1_2d/peak_towering_mid.png") as Texture2D
	var mist_sh := load("res://shaders/ch1_2d_mist.gdshader") as Shader

	parallax_l1 = Parallax2D.new()
	parallax_l1.name = "L1_DistantGuoXiMountains"
	parallax_l1.scroll_scale = Vector2(0.20, 0.22)
	parallax_l1.repeat_size = Vector2(2688.0, 0.0)
	parallax_l1.repeat_times = 7
	add_child(parallax_l1)

	var mtn_sp := Sprite2D.new()
	mtn_sp.centered = false
	mtn_sp.texture = bg_tex
	mtn_sp.scale = Vector2(1.0, 1.06)
	mtn_sp.position = Vector2(0.0, 26.0)
	mtn_sp.modulate = Color(0.97, 0.98, 0.97, 0.78)
	parallax_l1.add_child(mtn_sp)

	parallax_l2 = Parallax2D.new()
	parallax_l2.name = "L2_MidValleyPeaksWaterfallAndMist"
	parallax_l2.scroll_scale = Vector2(0.46, 0.48)
	add_child(parallax_l2)

	# Restrained mid-distance Northern Song peaks (`peak_towering_mid.png` with natural rounded summits — ZERO flat-cut top edges!)
	if peak_tex != null:
		var peak_placements := [
			Vector4(420.0, 382.0, 0.88, 0.52),
			Vector4(1580.0, 368.0, 0.94, 0.56),
			Vector4(2680.0, 386.0, 0.90, 0.54),
			Vector4(3540.0, 392.0, 0.86, 0.50),
			Vector4(4880.0, 378.0, 0.92, 0.52),
			Vector4(6340.0, 372.0, 0.95, 0.54),
			Vector4(7080.0, 388.0, 0.86, 0.50),
		]
		for pp in peak_placements:
			var psp := Sprite2D.new()
			psp.texture = peak_tex
			psp.scale = Vector2(pp.z, pp.z * 0.96)
			psp.position = Vector2(pp.x, pp.y)
			psp.modulate = Color(0.95, 0.97, 0.96, pp.w)
			parallax_l2.add_child(psp)

	# First Glimpse of Pale-White Tilted Pagoda Silhouette in Eastern Mist from 1-3 High Cliff Solitary Pavilion (`world X ~ 10360` -> `L2 X ~ 5340`)!
	_build_distant_pagoda_mist_silhouette(Vector2(5340.0, 275.0))

	# Unified living valley mist bands drifting softly across all 4 sections
	var cloud_configs := [
		Vector4(280.0, 385.0, 1380.0, 0.32),
		Vector4(1650.0, 360.0, 1450.0, 0.44),
		Vector4(2950.0, 352.0, 1520.0, 0.50),
		Vector4(4420.0, 368.0, 1480.0, 0.46),
		Vector4(6050.0, 375.0, 1620.0, 0.42),
	]
	for idx_c in range(cloud_configs.size()):
		var cfg: Vector4 = cloud_configs[idx_c]
		var ch := 230.0 + float((idx_c * 43) % 45)
		var mist_tuft := ColorRect.new()
		mist_tuft.position = Vector2(cfg.x, cfg.y)
		mist_tuft.size = Vector2(cfg.z, ch)
		mist_tuft.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var mist_mat := ShaderMaterial.new()
		mist_mat.shader = mist_sh
		mist_mat.set_shader_parameter("u_mist_color", Color(0.950, 0.938, 0.906, cfg.w))
		mist_mat.set_shader_parameter("u_speed", 0.015 + float(idx_c % 3) * 0.004)
		mist_mat.set_shader_parameter("u_density", 0.64)
		mist_mat.set_shader_parameter("u_scale", 3.4)
		mist_mat.set_shader_parameter("u_aspect", cfg.z / ch)
		mist_mat.set_shader_parameter("u_edge_fade_x", 0.26)
		mist_tuft.material = mist_mat
		parallax_l2.add_child(mist_tuft)
		if idx_c == 1 or idx_c == 2:
			_valley_mist_nodes_1_2.append(mist_tuft)


func _build_distant_pagoda_mist_silhouette(l2_pos: Vector2) -> void:
	distant_pagoda_silhouette_node = Node2D.new()
	distant_pagoda_silhouette_node.name = "DistantTiltedPagodaMistSilhouette"
	distant_pagoda_silhouette_node.position = l2_pos
	parallax_l2.add_child(distant_pagoda_silhouette_node)

	if ResourceLoader.exists(TEX_PATH_PAGODA_WHITE):
		var sp := Sprite2D.new()
		sp.texture = load(TEX_PATH_PAGODA_WHITE) as Texture2D
		var sc := 285.0 / maxf(1.0, float(sp.texture.get_height()))
		sp.scale = Vector2(sc, sc)
		sp.position = Vector2(0.0, -135.0)
		sp.modulate = Color(0.95, 0.97, 0.96, 0.30)
		distant_pagoda_silhouette_node.add_child(sp)
	else:
		distant_pagoda_silhouette_node.rotation_degrees = Ch1LevelLayout.PAGODA_TILT_DEG
		# Whisper-faint 7-tier Song pagoda mist silhouette visible from 1-3 High Pavilion vista
		for tier in range(7):
			var tf := float(tier) / 6.0
			var ty := -float(tier) * 28.0
			var hw := lerpf(24.0, 10.0, tf)
			var body_p := Polygon2D.new()
			body_p.color = Color(0.76, 0.80, 0.79, lerpf(0.20, 0.08, tf))
			body_p.polygon = PackedVector2Array([
				Vector2(-hw * 0.78, ty), Vector2(hw * 0.78, ty),
				Vector2(hw * 0.70, ty - 22.0), Vector2(-hw * 0.70, ty - 22.0),
			])
			distant_pagoda_silhouette_node.add_child(body_p)
			var eave_p := Polygon2D.new()
			eave_p.color = Color(0.68, 0.73, 0.73, lerpf(0.24, 0.10, tf))
			eave_p.polygon = PackedVector2Array([
				Vector2(-hw * 1.18, ty - 20.0), Vector2(hw * 1.18, ty - 20.0),
				Vector2(hw * 0.75, ty - 26.0), Vector2(-hw * 0.75, ty - 26.0),
			])
			distant_pagoda_silhouette_node.add_child(eave_p)


# ---------------------------------------------------------------------------
# L2.5 (`z_index = -2`): GRIS Translucent Angled Watercolor Light Shafts
# ---------------------------------------------------------------------------
func _build_angled_watercolor_sunbeam_layer() -> void:
	sunbeam_holder = Node2D.new()
	sunbeam_holder.name = "L2_5_AngledWatercolorSunbeams"
	sunbeam_holder.z_index = -2
	sunbeam_holder.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	add_child(sunbeam_holder)

	sunbeam_rect = ColorRect.new()
	sunbeam_rect.name = "WatercolorSunbeamQuad"
	sunbeam_rect.size = Vector2(VIEW_W, VIEW_H)
	sunbeam_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE

	sunbeam_mat = ShaderMaterial.new()
	sunbeam_mat.shader = load("res://shaders/ch1_2d_sunbeams.gdshader") as Shader
	sunbeam_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	sunbeam_mat.set_shader_parameter("u_viewport_size", Vector2(VIEW_W, VIEW_H))
	sunbeam_mat.set_shader_parameter("u_sun_angle_deg", sun_angle_deg)
	sunbeam_mat.set_shader_parameter("u_intensity", 0.90)
	sunbeam_rect.material = sunbeam_mat
	sunbeam_holder.add_child(sunbeam_rect)


# ---------------------------------------------------------------------------
# L3: Continuous 15,600 px GRIS × Song Handscroll
# ---------------------------------------------------------------------------
func _build_l3_main_handscroll() -> void:
	main_l3 = Node2D.new()
	main_l3.name = "L3_MainPlayScroll"
	add_child(main_l3)

	rear_walls_root = Node2D.new()
	rear_walls_root.name = "L3a_ReceivingMistCliffs"
	main_l3.add_child(rear_walls_root)

	shadow_engine = Ch1ShadowEngine.new()
	shadow_engine.name = "L3b_WetInkShadowEngine"
	shadow_engine.configure_cloud_wall_rect(cloud_wall_1_3_rect)
	shadow_engine.bridge_newly_connected.connect(_on_shadow_bridge_connected)
	main_l3.add_child(shadow_engine)

	terrain_art_root = Node2D.new()
	terrain_art_root.name = "L3c_GrisWavySongTerrainAndProps"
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
	fg_occluder_root.z_index = 13
	main_l3.add_child(fg_occluder_root)

	# 1. Build all Catmull-Rom wavy hairline slopes, receiving mist cliffs & rounded pale-ink pebble accents from `Ch1LevelLayout`
	_build_modular_terrain_and_mist_cliffs()

	# 2. Build the 4 thematic movements (0 banned legacy assets!) + Phase B World Lantern, Magnetic Cyan Snap Ring & Hidden Ink Seals!
	_build_section_1_1()
	_build_section_1_2()
	_build_section_1_3()
	_build_section_1_4()

	_build_world_lantern_and_hidden_ink_seals()
	_build_traveler_and_spirit_bird()
	_build_world_calligraphy_prompt()
	_build_camera_2d()


func _build_modular_terrain_and_mist_cliffs() -> void:
	var left_wall := CollisionShape2D.new()
	var wshape := WorldBoundaryShape2D.new()
	wshape.normal = Vector2.RIGHT
	wshape.distance = 40.0
	left_wall.shape = wshape
	terrain_body.add_child(left_wall)

	for rc in Ch1LevelLayout.get_receiving_mist_cliffs():
		_add_receiving_mist_cliff(
			float(rc["center_x"]),
			float(rc["top_y"]),
			float(rc["width"]),
			float(rc["height"]),
			int(rc["variant"]),
			float(rc["alpha"])
		)

	for sl in Ch1LevelLayout.get_terrain_slopes():
		_add_wavy_gris_slope(
			sl["pts"] as PackedVector2Array,
			float(sl["style"]),
			bool(sl["one_way"]),
			float(sl["ground_mode"]),
			float(sl["flank_l"]),
			float(sl["flank_r"]),
			bool(sl.get("visible_mesh", true)),
			true
		)

	for pb in Ch1LevelLayout.get_rounded_pebble_accents():
		var psp := Sprite2D.new()
		psp.name = "RoundedPaleInkPebbles"
		psp.texture = _tex_rounded_pebbles
		psp.scale = Vector2(pb.z, pb.z)
		psp.position = Vector2(pb.x, pb.y - 10.0 * pb.z)
		terrain_art_root.add_child(psp)


func _apply_song_prop_harmony(
	sp: Sprite2D,
	sway_amp: float = 0.0,
	hang_down: float = 0.0,
	ground_mist: float = 0.38,
	soften: float = 0.76,
	phase_seed: float = 0.0
) -> ShaderMaterial:
	if sp == null or _prop_ink_shader == null:
		return null
	var pm := ShaderMaterial.new()
	pm.shader = _prop_ink_shader
	pm.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	pm.set_shader_parameter("u_soften_contrast", soften)
	pm.set_shader_parameter("u_ground_mist", ground_mist)
	pm.set_shader_parameter("u_paper_bleed", 0.17)
	pm.set_shader_parameter("u_sway_amp", sway_amp)
	pm.set_shader_parameter("u_sway_speed", 1.12 + fmod(absf(phase_seed) * 0.0031, 0.34))
	pm.set_shader_parameter("u_phase", fmod(absf(phase_seed) * 0.0137, TAU))
	pm.set_shader_parameter("u_hang_down", hang_down)
	sp.material = pm
	return pm


func _add_soft_grounding_mist(parent: Node2D, pos: Vector2, width_px: float, height_px: float, alpha_val: float = 0.22) -> Sprite2D:
	var gsp := Sprite2D.new()
	gsp.texture = _tex_radial_glow
	gsp.position = pos
	gsp.scale = Vector2(width_px / 96.0, height_px / 96.0)
	gsp.modulate = Color(0.68, 0.73, 0.71, alpha_val)
	parent.add_child(gsp)
	return gsp


func _add_wavy_gris_slope(
	ctrl_pts: PackedVector2Array,
	style: float = 0.0,
	one_way: bool = false,
	ground_mode: float = 0.0,
	flank_left: float = 1.0,
	flank_right: float = 1.0,
	build_visual_mesh: bool = true,
	build_physics_col: bool = true
) -> void:
	var pts := Ch1LevelLayout.sample_catmull_rom_slope(ctrl_pts, 16.0)
	var n := pts.size()
	if n < 2:
		return

	# 1. Exact 1:1 smooth Catmull-Rom convex physics colliders (+ gentle 14px 45° rim bevels preventing vertical shin-snags!)
	if build_physics_col:
		if not one_way and flank_left > 0.5:
			var cl_bevel := CollisionPolygon2D.new()
			var p_l := pts[0]
			cl_bevel.polygon = PackedVector2Array([
				Vector2(p_l.x - 14.0, p_l.y + 14.0), p_l, Vector2(p_l.x, 965.0), Vector2(p_l.x - 14.0, 965.0)
			])
			terrain_body.add_child(cl_bevel)
		if not one_way and flank_right > 0.5:
			var cr_bevel := CollisionPolygon2D.new()
			var p_r := pts[n - 1]
			cr_bevel.polygon = PackedVector2Array([
				p_r, Vector2(p_r.x + 14.0, p_r.y + 14.0), Vector2(p_r.x + 14.0, 965.0), Vector2(p_r.x, 965.0)
			])
			terrain_body.add_child(cr_bevel)

		for i in range(n - 1):
			var a := pts[i]
			var b := pts[i + 1]
			if b.x - a.x < 0.5:
				continue
			if one_way:
				var seg_cs := CollisionShape2D.new()
				var seg_sh := SegmentShape2D.new()
				seg_sh.a = a
				seg_sh.b = b
				seg_cs.shape = seg_sh
				seg_cs.one_way_collision = true
				seg_cs.one_way_collision_margin = 14.0
				terrain_body.add_child(seg_cs)
			else:
				var col := CollisionPolygon2D.new()
				col.polygon = PackedVector2Array([
					a, b, Vector2(b.x, 965.0), Vector2(a.x, 965.0)
				])
				terrain_body.add_child(col)

	if not build_visual_mesh:
		return

	# 2. Ultra-light GRIS Xuan-white & pale-sage watercolor slope mesh (ZERO `cliff_stepped.png` or `fg_moss_rock.png`!)
	var span_w := absf(pts[n - 1].x - pts[0].x)
	var is_compact_boulder := one_way and (span_w < 240.0)
	var eff_ground_mode := 3.0 if (is_compact_boulder and ground_mode < 0.5) else ground_mode
	var min_pad_y := 46.0 if is_compact_boulder else 56.0
	var bot_y := (maxf(pts[0].y, pts[n - 1].y) + (58.0 if is_compact_boulder else 195.0)) if one_way else 965.0
	var verts := PackedVector2Array()
	var uvs := PackedVector2Array()
	for i in range(n - 1):
		var p0 := pts[i]
		var p1 := pts[i + 1]
		var b0 := Vector2(p0.x, maxf(p0.y + min_pad_y, bot_y))
		var b1 := Vector2(p1.x, maxf(p1.y + min_pad_y, bot_y))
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
	mi.name = "GrisWavySlopeMesh"
	mi.mesh = mesh
	var mat := ShaderMaterial.new()
	mat.shader = _terrain_shader
	mat.set_shader_parameter("u_rock_cun_tex", _tex_rock_cun)
	mat.set_shader_parameter("u_bluestone_tex", _tex_bluestone)
	mat.set_shader_parameter("u_style", style)
	mat.set_shader_parameter("u_ground_mode", eff_ground_mode)
	mat.set_shader_parameter("u_x_bounds", Vector2(pts[0].x, pts[n - 1].x))
	mat.set_shader_parameter("u_fade_flanks", Vector2(flank_left, flank_right))
	mi.material = mat
	terrain_art_root.add_child(mi)


func _add_receiving_mist_cliff(center_x: float, top_y: float, target_w: float, target_h: float, variant_idx: int = 0, alpha_val: float = 0.62) -> void:
	var m_tex: Texture2D = null
	var v_path: String = String(TEX_PATHS_MIST_VARIANTS[posmod(variant_idx, TEX_PATHS_MIST_VARIANTS.size())])
	if ResourceLoader.exists(v_path):
		m_tex = load(v_path) as Texture2D
	elif ResourceLoader.exists(TEX_PATH_MIST_RECEIVER):
		m_tex = load(TEX_PATH_MIST_RECEIVER) as Texture2D
	if m_tex == null:
		return

	var msp := Sprite2D.new()
	msp.name = "ReceivingMistCliff"
	msp.texture = m_tex
	msp.centered = false
	msp.flip_h = (variant_idx % 2 == 1)
	msp.scale = Vector2(target_w / float(m_tex.get_width()), target_h / float(m_tex.get_height()))
	msp.position = Vector2(center_x - target_w * 0.5, top_y)
	# Pure, crisp pale-ink & Xuan-mist watercolor transparency (ZERO dark prop_ink shader greying!)
	msp.modulate = Color(1.0, 1.0, 1.0, clampf(alpha_val * 1.12, 0.0, 0.92))
	rear_walls_root.add_child(msp)


func _place_prop_sprite(
	parent: Node2D,
	tex_path: String,
	foot_pos: Vector2,
	target_h: float,
	flip_x: bool = false,
	sway_amp: float = 0.0,
	hang_down: float = 0.0,
	ground_mist: float = 0.36,
	soften: float = 0.74
) -> Sprite2D:
	var tex := load(tex_path) as Texture2D
	var sp := Sprite2D.new()
	sp.texture = tex
	var sc := target_h / maxf(1.0, float(tex.get_height()))
	sp.scale = Vector2(sc, sc)
	sp.flip_h = flip_x
	sp.position = Vector2(foot_pos.x, foot_pos.y - target_h * 0.5 + 4.0)
	_apply_song_prop_harmony(sp, sway_amp, hang_down, ground_mist, soften, foot_pos.x)
	parent.add_child(sp)
	return sp


# ---------------------------------------------------------------------------
# Section 1-1: 卷一·壹《雾麓青石径》(`X: 0 .. 3900` · 1-1a First Mist-Cliff Pine + 1-1b Solitary Stone Reversal + Hidden Seal #1)
# ---------------------------------------------------------------------------
func _build_section_1_1() -> void:
	# 1-1a: Solitary Pine casting wet-ink shadow onto receiving mist cliff (`X: 1080 -> 1350`)
	_add_soft_grounding_mist(terrain_art_root, Vector2(1038.0, 538.0), 120.0, 28.0, 0.24)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_upright.png", Vector2(1038.0, 542.0), 252.0, false, 3.4, 0.0, 0.42, 0.68)

	shadow_engine.register_caster({
		"id": "c11a_first_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_upright",
		"origin": Vector2(1042.0, 537.0),
		"height_eff": 345.0,
		"facing_dir": 1.0,
		"gap_start_x": 1080.0,
		"gap_end_x": 1350.0,
		"target_top_y": 534.0,
		"mist_fade_y": Vector2(615.0, 715.0),
	})

	# 1-1b Left Brow Pine (`X = 2226, Y = 523` -> casts smooth uphill shadow onto Central Solitary Stone `2585..2715, Y=486` when sun < 45°,
	# AND stretches a long leftward uphill shadow to `1945, Y=488` under Hidden Seal #1 Spire when sun >= 154°!)
	_add_soft_grounding_mist(terrain_art_root, Vector2(2226.0, 523.0), 120.0, 28.0, 0.22)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(2226.0, 526.0), 202.0, false, 3.1, 0.0, 0.42, 0.68)

	shadow_engine.register_caster({
		"id": "c11b_left_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_slanted",
		"origin": Vector2(2230.0, 522.0),
		"height_eff": 395.0,
		"facing_dir": 1.0,
		"gap_start_x": 2260.0,
		"gap_end_x": 2595.0,
		"target_top_y": 488.0,
		"allow_reverse_bridge": true,
		"reverse_gap_end_x": 1945.0,
		"reverse_target_top_y": 488.0,
		"mist_fade_y": Vector2(605.0, 710.0),
	})

	# 1-1b Right High-Plateau Pine (`X = 3102, Y = 418` -> casts leftward uphill slope shadow down to Central Solitary Stone `2704, Y=488` when sun > 125°!)
	_add_soft_grounding_mist(terrain_art_root, Vector2(3102.0, 418.0), 130.0, 28.0, 0.24)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_upright.png", Vector2(3102.0, 422.0), 262.0, true, 3.5, 0.0, 0.42, 0.68)

	shadow_engine.register_caster({
		"id": "c11b_right_high_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_upright",
		"origin": Vector2(3098.0, 417.0),
		"height_eff": 425.0,
		"facing_dir": -1.0,
		"gap_start_x": 3060.0,
		"gap_end_x": 2704.0,
		"target_top_y": 488.0,
		"mist_fade_y": Vector2(590.0, 700.0),
	})


# ---------------------------------------------------------------------------
# Section 1-2: 卷一·贰《幽谷双松》(`X: 3900 .. 7800` · Valley Shoal Bird Rescue + Hidden Seal #2 Soft Branch + Upper Dual-Pine Abyss)
# ---------------------------------------------------------------------------
func _build_section_1_2() -> void:
	# Subtle pale-celadon shallow creek water shimmer along the valley shoal floor (`X: 5030 .. 5990`)
	var shoal_water := ColorRect.new()
	shoal_water.name = "ValleyShoalShallowStream"
	shoal_water.position = Vector2(5030.0, 588.0)
	shoal_water.size = Vector2(960.0, 138.0)
	shoal_water.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sw_mat := ShaderMaterial.new()
	sw_mat.shader = load("res://shaders/ch1_2d_stream_water.gdshader") as Shader
	sw_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	shoal_water.material = sw_mat
	shoal_water.modulate = Color(1.0, 1.0, 1.0, 0.48)
	rear_walls_root.add_child(shoal_water)

	# 1-2a Creek Crossing 1 (`5195 -> 5395`, crossed via low-left sun < 50° shadow)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(5158.0, 584.0), 174.0, false, 2.9, 0.0, 0.42, 0.68)
	shadow_engine.register_caster({
		"id": "c12a_shoal_pine_west",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_slanted",
		"origin": Vector2(5162.0, 580.0),
		"height_eff": 275.0,
		"facing_dir": 1.0,
		"gap_start_x": 5195.0,
		"gap_end_x": 5398.0,
		"target_top_y": 581.0,
		"mist_fade_y": Vector2(655.0, 745.0),
	})

	# Trapped Cyan-Green Spirit Bird delicate dry-twig tangle (`X = 5515, Y = 566`)
	niche_vines_node = Node2D.new()
	niche_vines_node.name = "TrappedBirdDryTwigs"
	niche_vines_node.position = Ch1LevelLayout.BIRD_TRAPPED_POS
	for k in range(5):
		var vine := Line2D.new()
		vine.width = 1.9
		vine.antialiased = true
		vine.default_color = Color(0.26, 0.31, 0.32, 0.76)
		var off := float(k - 2) * 7.5
		vine.points = PackedVector2Array([
			Vector2(off - 8.0, 14.0),
			Vector2(off + sin(float(k) * 1.7) * 7.0, -3.0),
			Vector2(off + 6.0, -20.0)
		])
		niche_vines_node.add_child(vine)
	terrain_art_root.add_child(niche_vines_node)

	# 1-2a Creek Crossing 2 (`5635 -> 5835`, crossed via complementary low-right sun > 130° shadow from east shoal pine!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(5872.0, 583.0), 178.0, true, 3.0, 0.0, 0.42, 0.68)
	shadow_engine.register_caster({
		"id": "c12a_shoal_pine_east",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_slanted",
		"origin": Vector2(5868.0, 579.0),
		"height_eff": 278.0,
		"facing_dir": -1.0,
		"gap_start_x": 5835.0,
		"gap_end_x": 5632.0,
		"target_top_y": 580.0,
		"mist_fade_y": Vector2(655.0, 745.0),
	})

	# Hidden Seal #2 Flexible Shoal Overhanging Branch (`X = 5910, Y = 576` -> Spirit Bird bends branch -18° to cast ramp toward `5755, Y=484`!)
	pine_1_2_hidden_branch_pivot = _build_articulated_slender_pine(Ch1LevelLayout.SHOAL_HIDDEN_PINE_FOOT, 198.0, true)
	shadow_engine.register_caster({
		"id": "c12_hidden_shoal_pine",
		"mode": "shoal_soft_branch_1_2",
		"sprite_kind": "slender_pine",
		"origin": Vector2(5906.0, 574.0),
		"facing_dir": -1.0,
		"gap_start_x": 5895.0,
		"gap_end_x": 5745.0,
		"target_top_y": 524.0,
		"mist_fade_y": Vector2(650.0, 740.0),
	})

	# 1-2b Upper High-Cliff Dual Slender Pines (`6340 -> 6795` & `6895 -> 7340`)
	_add_soft_grounding_mist(terrain_art_root, Vector2(6304.0, 477.0), 125.0, 28.0, 0.24)
	_add_soft_grounding_mist(terrain_art_root, Vector2(7378.0, 476.0), 125.0, 28.0, 0.24)
	pine_1_2_left_branch_pivot = _build_articulated_slender_pine(Vector2(6304.0, 480.0), 275.0, false)
	pine_1_2_right_branch_pivot = _build_articulated_slender_pine(Vector2(7378.0, 479.0), 282.0, true)

	shadow_engine.register_caster({
		"id": "c12_left_slender_pine",
		"mode": "dual_pine_1_2",
		"sprite_kind": "slender_pine",
		"origin": Vector2(6308.0, 475.0),
		"facing_dir": 1.0,
		"gap_start_x": 6340.0,
		"gap_end_x": 6802.0,
		"target_top_y": 476.0,
		"mist_fade_y": Vector2(600.0, 710.0),
	})

	shadow_engine.register_caster({
		"id": "c12_right_slender_pine",
		"mode": "dual_pine_1_2",
		"sprite_kind": "slender_pine",
		"origin": Vector2(7374.0, 474.0),
		"facing_dir": -1.0,
		"gap_start_x": 7340.0,
		"gap_end_x": 6888.0,
		"target_top_y": 476.0,
		"mist_fade_y": Vector2(600.0, 710.0),
	})


func _build_articulated_slender_pine(foot_pos: Vector2, target_h: float, mirrored: bool) -> Node2D:
	var tex_trunk := load("res://assets/ch1_2d/pine_slender_trunk.png") as Texture2D
	var tex_branch := load("res://assets/ch1_2d/pine_slender_branch.png") as Texture2D
	var sc := target_h / float(tex_trunk.get_height())
	var dir_x := -1.0 if mirrored else 1.0

	var root := Node2D.new()
	root.name = "ArticulatedSlenderPine"
	root.position = foot_pos
	terrain_art_root.add_child(root)

	var trunk_sp := Sprite2D.new()
	trunk_sp.texture = tex_trunk
	trunk_sp.centered = false
	trunk_sp.scale = Vector2(sc * dir_x, sc)
	trunk_sp.position = Vector2(-148.0 * sc * dir_x, -target_h + 4.0)
	_apply_song_prop_harmony(trunk_sp, 2.2, 0.0, 0.44, 0.68, foot_pos.x)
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
	_apply_song_prop_harmony(branch_sp, 2.6, 1.0, 0.0, 0.68, foot_pos.x + 170.0)
	pivot.add_child(branch_sp)

	var tip_marker := Marker2D.new()
	tip_marker.name = "BirdPerchTip"
	tip_marker.position = Vector2(172.0 * sc * dir_x, 22.0 * sc)
	pivot.add_child(tip_marker)

	return pivot


# ---------------------------------------------------------------------------
# Section 1-3: 卷一·叁《穿洞云门崖》(`X: 7800 .. 11600` · Low Pavilion + 1-3a Dissolve Aha + 1-3b Cloud-Gate Bird Ferry + Hidden Seal #3)
# ---------------------------------------------------------------------------
func _build_section_1_3() -> void:
	# 1. Cliff-Belly Low Pavilion (`X = 8460, Y = 590`, GRIS pale-white hexagonal double-eave pavilion + first warm vermilion lantern!)
	_add_soft_grounding_mist(terrain_art_root, Ch1LevelLayout.LOW_PAVILION_POS, 210.0, 28.0, 0.16)
	if ResourceLoader.exists(TEX_PATH_PAVILION_PALE):
		var pav_tex := load(TEX_PATH_PAVILION_PALE) as Texture2D
		pavilion_low_1_3_sprite = Sprite2D.new()
		pavilion_low_1_3_sprite.name = "LowPavilionGrisPale"
		pavilion_low_1_3_sprite.texture = pav_tex
		var sc_low := 258.0 / maxf(1.0, float(pav_tex.get_height()))
		pavilion_low_1_3_sprite.scale = Vector2(sc_low, sc_low)
		pavilion_low_1_3_sprite.position = Vector2(Ch1LevelLayout.LOW_PAVILION_POS.x, Ch1LevelLayout.LOW_PAVILION_POS.y - 297.0 * sc_low + 4.0)
		terrain_art_root.add_child(pavilion_low_1_3_sprite)

		low_pavilion_hanging_lantern = Sprite2D.new()
		low_pavilion_hanging_lantern.name = "LowPavilionHangingVermilionLantern"
		low_pavilion_hanging_lantern.texture = load("res://assets/ch1_2d/lantern_vermilion.png") as Texture2D
		low_pavilion_hanging_lantern.scale = Vector2(0.165, 0.165)
		low_pavilion_hanging_lantern.position = Ch1LevelLayout.LOW_PAVILION_POS + Vector2(0.0, -96.0)
		var lp_glow := Sprite2D.new()
		lp_glow.texture = _tex_radial_glow
		lp_glow.modulate = Color(0.96, 0.36, 0.18, 0.52)
		lp_glow.scale = Vector2(7.2, 7.2)
		low_pavilion_hanging_lantern.add_child(lp_glow)
		terrain_art_root.add_child(low_pavilion_hanging_lantern)
	else:
		pavilion_low_1_3_sprite = _place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pavilion_low.png", Ch1LevelLayout.LOW_PAVILION_POS + Vector2(0.0, 2.0), 224.0, false, 0.0, 0.0, 0.48, 0.84)
		if _tex_pav_low_fg_lamp != null:
			pavilion_low_1_3_fg_sprite = _place_prop_sprite(fg_occluder_root, "res://assets/ch1_2d/pavilion_low_fg.png", Ch1LevelLayout.LOW_PAVILION_POS + Vector2(0.0, 2.0), 224.0, false, 0.0, 0.0, 0.48, 0.84)

	# 2. `1-3a` Short Sunlight Pine-Shadow Bridge (`8735 -> 9025`, Wordless "Aha!" Strong-Light Dissolve!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_upright.png", Vector2(8702.0, 594.0), 242.0, false, 3.0, 0.0, 0.42, 0.68)
	shadow_engine.register_caster({
		"id": "c13a_low_bridge_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_upright",
		"origin": Vector2(8706.0, 589.0),
		"height_eff": 395.0,
		"facing_dir": 1.0,
		"gap_start_x": Ch1LevelLayout.BRIDGE_1_3A_START_X,
		"gap_end_x": Ch1LevelLayout.BRIDGE_1_3A_END_X + 4.0,
		"target_top_y": 556.0,
		"mist_fade_y": Vector2(648.0, 738.0),
	})

	# 3. `1-3b` Monumental GRIS Light Pale-Ink Natural Cloud-Gate Cavern Cliff (`cloud_arch_cliff_gris.png` + `cloud_arch_mask_gris.png`)
	var wall_tex := load(TEX_PATH_CLOUD_ARCH) as Texture2D
	cloud_wall_1_3_sprite = Sprite2D.new()
	cloud_wall_1_3_sprite.name = "NaturalCloudGateCavernCliff"
	cloud_wall_1_3_sprite.texture = wall_tex
	cloud_wall_1_3_sprite.centered = false
	cloud_wall_1_3_sprite.position = cloud_wall_1_3_rect.position
	cloud_wall_1_3_sprite.scale = Vector2(
		cloud_wall_1_3_rect.size.x / float(wall_tex.get_width()),
		cloud_wall_1_3_rect.size.y / float(wall_tex.get_height())
	)
	cloud_wall_1_3_sprite.modulate = Color(1.0, 1.0, 1.0, 0.96)
	rear_walls_root.add_child(cloud_wall_1_3_sprite)

	var cave_mist := ColorRect.new()
	cave_mist.position = Vector2(9440.0, 610.0)
	cave_mist.size = Vector2(780.0, 150.0)
	cave_mist.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var cm_mat := ShaderMaterial.new()
	cm_mat.shader = load("res://shaders/ch1_2d_mist.gdshader") as Shader
	cm_mat.set_shader_parameter("u_mist_color", Color(0.948, 0.936, 0.904, 0.54))
	cm_mat.set_shader_parameter("u_speed", 0.022)
	cm_mat.set_shader_parameter("u_density", 0.66)
	cm_mat.set_shader_parameter("u_aspect", 5.2)
	cm_mat.set_shader_parameter("u_edge_fade_x", 0.25)
	cave_mist.material = cm_mat
	rear_walls_root.add_child(cave_mist)

	# 3A. Hidden Seal #3 Cavern-Mouth Dwarf Pine (`(9658, 596)`: soft valley mist dissolves root base so zero horizontal line appears under archway!)
	_add_soft_grounding_mist(terrain_art_root, Ch1LevelLayout.CAVERN_NICHE_PINE_FOOT + Vector2(0.0, 2.0), 195.0, 38.0, 0.42)
	_add_soft_grounding_mist(terrain_art_root, Vector2(9845.0, 602.0), 260.0, 42.0, 0.36)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Ch1LevelLayout.CAVERN_NICHE_PINE_FOOT + Vector2(0.0, 2.0), 122.0, false, 2.2, 0.0, 0.56, 0.74)
	shadow_engine.register_caster({
		"id": "c13_niche_dwarf_pine",
		"mode": "cavern_niche_1_3",
		"sprite_kind": "pine_slanted",
		"origin": Ch1LevelLayout.CAVERN_NICHE_PINE_FOOT + Vector2(0.0, -1.0),
		"facing_dir": 1.0,
		"gap_start_x": 9672.0,
		"gap_end_x": 9822.0,
		"target_top_y": 483.0,
		"mist_fade_y": Vector2(598.0, 636.0),
	})

	# 3B. Natural Weathered Stone / Dry-Bough Hook (`HOOK_1_3B_POS = (9608, 404)`, ZERO mechanical slider rail!)
	hook_1_3b_visual_node = Node2D.new()
	hook_1_3b_visual_node.name = "NaturalWeatheredStoneBoughHook"
	hook_1_3b_visual_node.position = Ch1LevelLayout.HOOK_1_3B_STAND_POS
	var hook_rock := Sprite2D.new()
	hook_rock.texture = _tex_rounded_pebbles
	hook_rock.scale = Vector2(0.88, 0.96)
	hook_rock.position = Vector2(4.0, -10.0)
	hook_1_3b_visual_node.add_child(hook_rock)
	var hook_bough := Line2D.new()
	hook_bough.width = 2.6
	hook_bough.antialiased = true
	hook_bough.default_color = Color(0.27, 0.32, 0.33, 0.86)
	var h_rel := Ch1LevelLayout.HOOK_1_3B_POS - Ch1LevelLayout.HOOK_1_3B_STAND_POS
	hook_bough.points = PackedVector2Array([
		Vector2(30.0, -2.0),
		Vector2(18.0, -22.0),
		Vector2(h_rel.x + 5.0, h_rel.y - 8.0),
		Vector2(h_rel.x, h_rel.y - 4.0),
	])
	hook_1_3b_visual_node.add_child(hook_bough)
	terrain_art_root.add_child(hook_1_3b_visual_node)

	# Complete Natural Cliff Pine (`pine_slender.png` at `(9644, 412)`, ZERO dashed/filled "bird-painting" patch!)
	_add_soft_grounding_mist(terrain_art_root, Vector2(9644.0, 412.0), 115.0, 24.0, 0.18)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slender.png", Vector2(9644.0, 415.0), 218.0, false, 2.4, 0.0, 0.42, 0.68)

	# Left Span (`9648 -> 9702` onto Central Cavern-Top Solid Rock Ridge via 3× Lantern Point-Light Projection, self-shadow exempt!)
	shadow_engine.register_caster({
		"id": "c13_cloud_wall_pine",
		"mode": "cloud_wall_1_3",
		"sprite_kind": "pine_slender_full",
		"origin": Vector2(9642.0, 411.0),
		"use_cloud_wall_mask": true,
		"gap_start_x": 9648.0,
		"gap_end_x": 9702.0,
		"target_top_y": 352.0,
		"mist_fade_y": Vector2(565.0, 675.0),
	})

	# Right Span (`9716 -> 10124` from Central Cavern-Top Solid Rock Ridge up to High Cliff Pavilion `Y=286`:
	# lower 141px `9716..9857` falls inside `HOOK_1_3B_POS`'s `R_dissolve = 225px` until Spirit Bird ferries lantern away!)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(9704.0, 357.0), 158.0, false, 2.8, 0.0, 0.40, 0.68)
	shadow_engine.register_caster({
		"id": "c13b_right_span_pine",
		"mode": "parallel_bridge",
		"sprite_kind": "pine_slanted",
		"origin": Vector2(9706.0, 353.0),
		"height_eff": 485.0,
		"facing_dir": 1.0,
		"gap_start_x": 9716.0,
		"gap_end_x": 10124.0,
		"target_top_y": 286.0,
		"mist_fade_y": Vector2(545.0, 665.0),
	})

	# 4. Solitary High Cliff Pavilion (`X = 10360, Y = 286`, crisp pure GRIS pale-white hexagonal double-eave pavilion!)
	_add_soft_grounding_mist(terrain_art_root, Ch1LevelLayout.HIGH_PAVILION_POS, 235.0, 30.0, 0.16)
	if ResourceLoader.exists(TEX_PATH_PAVILION_PALE):
		var hp_tex := load(TEX_PATH_PAVILION_PALE) as Texture2D
		var hi_pav := Sprite2D.new()
		hi_pav.name = "HighPavilionGrisPale"
		hi_pav.texture = hp_tex
		var sc_hi := 292.0 / maxf(1.0, float(hp_tex.get_height()))
		hi_pav.scale = Vector2(sc_hi, sc_hi)
		hi_pav.position = Vector2(Ch1LevelLayout.HIGH_PAVILION_POS.x, Ch1LevelLayout.HIGH_PAVILION_POS.y - 297.0 * sc_hi + 4.0)
		terrain_art_root.add_child(hi_pav)
	else:
		_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pavilion_high.png", Ch1LevelLayout.HIGH_PAVILION_POS + Vector2(0.0, 4.0), 278.0, false, 0.0, 0.0, 0.50, 0.88)


# ---------------------------------------------------------------------------
# Section 1-4: 卷一·肆《残塔古渡 · 一画双时》& Finale Great Cliff (`X: 11600 .. 15600`)
# Aligned 1:1 to `yinggu_1_4_cantagudu_concept_1798224229447.jpg` (0 waterwheel, 0 cottage, 0 pink brick bridge!)
# ---------------------------------------------------------------------------
func _build_section_1_4() -> void:
	_era_dissolve_shader = load("res://shaders/ch1_2d_era_dissolve.gdshader") as Shader
	dual_time_entities.clear()

	# 1. Windswept Slanted Pine perched on the left white wavy slope (`X = 13195, Y = 528` — exact 1-4 concept art placement!)
	_add_soft_grounding_mist(terrain_art_root, Vector2(13195.0, 528.0), 130.0, 26.0, 0.20)
	_place_prop_sprite(terrain_art_root, "res://assets/ch1_2d/pine_slanted.png", Vector2(13195.0, 531.0), 188.0, false, 3.6, 0.0, 0.40, 0.70)

	# 2. Permanent vs Dual-Time Physics Colliders for `1-4a` Pre-Pagoda Bridge (`13245..13575, Y=536`)
	#    & `1-4b` Post-Pagoda Grand Flying Bridge (`13655..14465, Y: 536->432`)
	var pre_chasm_cols: Array[CollisionShape2D] = []
	var pre_segs := [
		Vector2(Ch1LevelLayout.PRE_PAGODA_VIADUCT_X0, Ch1LevelLayout.PRE_PAGODA_CHASM_X0), # Permanent left abutment
		Vector2(Ch1LevelLayout.PRE_PAGODA_CHASM_X0, Ch1LevelLayout.PRE_PAGODA_CHASM_X1),   # 200px Dual-Time central arch!
		Vector2(Ch1LevelLayout.PRE_PAGODA_CHASM_X1, Ch1LevelLayout.PRE_PAGODA_VIADUCT_X1), # Permanent right abutment
	]
	for idx_s in range(pre_segs.size()):
		var sx: Vector2 = pre_segs[idx_s]
		var cs := CollisionShape2D.new()
		var sh := SegmentShape2D.new()
		sh.a = Vector2(sx.x, Ch1LevelLayout.PRE_PAGODA_VIADUCT_Y)
		sh.b = Vector2(sx.y, Ch1LevelLayout.PRE_PAGODA_VIADUCT_Y)
		cs.shape = sh
		cs.one_way_collision = true
		cs.one_way_collision_margin = 14.0
		terrain_body.add_child(cs)
		if idx_s == 1:
			pre_chasm_cols.append(cs)

	var post_chasm_cols: Array[CollisionShape2D] = []
	var fly_pts := Ch1LevelLayout.build_grand_flying_bridge_curve(36)
	for i in range(fly_pts.size() - 1):
		var a := fly_pts[i]
		var b := fly_pts[i + 1]
		var mid_x := (a.x + b.x) * 0.5
		var bcs := CollisionShape2D.new()
		var bsh := SegmentShape2D.new()
		bsh.a = a
		bsh.b = b
		bcs.shape = bsh
		bcs.one_way_collision = true
		bcs.one_way_collision_margin = 14.0
		terrain_body.add_child(bcs)
		if mid_x >= Ch1LevelLayout.POST_PAGODA_CHASM_X0 and mid_x <= Ch1LevelLayout.POST_PAGODA_CHASM_X1:
			post_chasm_cols.append(bcs)

	# Permanent Inner Pagoda 1st-Floor Masonry Core (`X = 13748..13778, Y = 462..565`):
	# Prevents walking flat through the ground floor — requires climbing the 210px Dusk Collapsed Eave Ramp (`1-4a` -> `1-4b`)!
	var inner_core := CollisionPolygon2D.new()
	inner_core.polygon = PackedVector2Array([
		Vector2(13748.0, 462.0), Vector2(13778.0, 462.0),
		Vector2(13778.0, 565.0), Vector2(13748.0, 565.0),
	])
	terrain_body.add_child(inner_core)

	# 3. Build 1-4 Dual-Time Architectural Visual & Physics Ensemble (`1-4a`, `1-4b` & Hidden Seal `#4`)
	pagoda_1_4_root = Node2D.new()
	pagoda_1_4_root.name = "CantaguduWhitePagodaAndBridges"
	terrain_art_root.add_child(pagoda_1_4_root)

	_build_1_4_white_viaduct_and_flying_bridge(pagoda_1_4_root, fly_pts, pre_chasm_cols, post_chasm_cols)
	_build_1_4_soaring_tilted_white_pagoda(pagoda_1_4_root)
	_build_1_4_dual_time_pagoda_door_eaves_and_seal4_gallery(pagoda_1_4_root)
	_build_1_4_pale_white_stone_gate(pagoda_1_4_root)
	_build_1_4_foreground_wavy_slope_veil()

	# Soft canyon clouds drifting below the soaring flying arch bridge (`Y: 575 .. 780`)
	var gorge_mist := ColorRect.new()
	gorge_mist.position = Vector2(13180.0, 565.0)
	gorge_mist.size = Vector2(1680.0, 240.0)
	gorge_mist.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var gm_mat := ShaderMaterial.new()
	gm_mat.shader = load("res://shaders/ch1_2d_mist.gdshader") as Shader
	gm_mat.set_shader_parameter("u_mist_color", Color(0.946, 0.935, 0.902, 0.68))
	gm_mat.set_shader_parameter("u_speed", 0.020)
	gm_mat.set_shader_parameter("u_density", 0.72)
	gm_mat.set_shader_parameter("u_aspect", 7.0)
	gm_mat.set_shader_parameter("u_edge_fade_x", 0.22)
	gorge_mist.material = gm_mat
	fg_occluder_root.add_child(gorge_mist)

	# 4. Dead-End Towering Finale Great Cliff (`X = 15210 .. 15640`, `Y: -390 .. +860`), Celestial Gold Silk Threads, Glowing Fissure & `观山古镜` (`0` 3D spoiler!)
	_finale_gold_threads.clear()
	for th_i in range(3):
		var gth := Line2D.new()
		gth.name = "FinaleCelestialGoldSilkThread_%d" % th_i
		gth.width = 1.35 - float(th_i) * 0.16
		gth.antialiased = true
		gth.default_color = Color(0.965, 0.855, 0.545, 0.36 - float(th_i) * 0.06)
		var t_pts := PackedVector2Array()
		var sx := 14880.0 + float(th_i) * 68.0
		var sy := 36.0 + float(th_i) * 28.0
		var ex := Ch1LevelLayout.FINALE_FISSURE_POS.x - 4.0
		var ey := Ch1LevelLayout.FINALE_FISSURE_POS.y - 18.0 + float(th_i) * 16.0
		for ks in range(18):
			var u := float(ks) / 17.0
			var bx := lerpf(sx, ex, u) + sin(u * PI) * (34.0 - float(th_i) * 9.0)
			var by := lerpf(sy, ey, u * u * 0.55 + u * 0.45) + sin(u * PI) * 26.0
			t_pts.append(Vector2(bx, by))
		gth.points = t_pts
		terrain_art_root.add_child(gth)
		_finale_gold_threads.append(gth)
	var tex_gc := load("res://assets/ch1_2d/final_great_cliff.png") as Texture2D
	var cliff_layers := [
		Vector3(15555.0, 690.0, 1.50),
		Vector3(15565.0, 480.0, 1.50),
		Vector3(15595.0, 225.0, 1.56),
		Vector3(15615.0, -30.0, 1.62),
		Vector3(15630.0, -285.0, 1.68),
	]
	for cl in cliff_layers:
		var gsp := Sprite2D.new()
		gsp.name = "FinaleGreatCliffLayer"
		gsp.texture = tex_gc
		gsp.scale = Vector2(cl.z, cl.z * 1.16)
		gsp.position = Vector2(cl.x, cl.y)
		var gmat := _apply_song_prop_harmony(gsp, 0.0, 0.0, 0.24, 0.66)
		if gmat != null:
			gmat.set_shader_parameter("u_ink_floor", Vector3(0.26, 0.30, 0.31))
		terrain_art_root.add_child(gsp)

	var end_wall := CollisionPolygon2D.new()
	end_wall.polygon = PackedVector2Array([
		Vector2(Ch1LevelLayout.FINALE_CLIFF_WALL_X, -440.0), Vector2(15700.0, -440.0),
		Vector2(15700.0, 920.0), Vector2(Ch1LevelLayout.FINALE_CLIFF_WALL_X, 920.0)
	])
	terrain_body.add_child(end_wall)

	var fis := Ch1LevelLayout.FINALE_FISSURE_POS
	cliff_crevice_glow = Sprite2D.new()
	cliff_crevice_glow.texture = _tex_radial_glow
	cliff_crevice_glow.position = fis
	cliff_crevice_glow.scale = Vector2(0.55, 1.95)
	cliff_crevice_glow.modulate = Color(1.0, 0.94, 0.76, 0.54)
	terrain_art_root.add_child(cliff_crevice_glow)

	cliff_fissure_crack = Line2D.new()
	cliff_fissure_crack.width = 4.2
	cliff_fissure_crack.antialiased = true
	cliff_fissure_crack.default_color = Color(1.0, 0.95, 0.78, 0.86)
	var cw_curve := Curve.new()
	cw_curve.add_point(Vector2(0.0, 0.15))
	cw_curve.add_point(Vector2(0.45, 1.0))
	cw_curve.add_point(Vector2(1.0, 0.18))
	cliff_fissure_crack.width_curve = cw_curve
	cliff_fissure_crack.points = PackedVector2Array([
		Vector2(fis.x - 6.0, fis.y - 70.0), Vector2(fis.x + 1.0, fis.y - 38.0), Vector2(fis.x - 4.0, fis.y - 6.0),
		Vector2(fis.x + 4.0, fis.y + 24.0), Vector2(fis.x - 2.0, fis.y + 56.0)
	])
	terrain_art_root.add_child(cliff_fissure_crack)

	if ResourceLoader.exists("res://assets/ch1_2d/ancient_mirror.png"):
		ancient_mirror_sprite = _place_prop_sprite(
			terrain_art_root,
			"res://assets/ch1_2d/ancient_mirror.png",
			Ch1LevelLayout.MIRROR_WORLD_POS + Vector2(0.0, 2.0),
			54.0, false, 0.0, 0.0, 0.25, 0.45
		)

	var crevice_petals := CPUParticles2D.new()
	crevice_petals.texture = load("res://assets/ch1_2d/plum_petal_single.png") as Texture2D
	crevice_petals.position = Vector2(fis.x - 260.0, fis.y - 12.0)
	crevice_petals.amount = 11
	crevice_petals.lifetime = 2.6
	crevice_petals.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	crevice_petals.emission_rect_extents = Vector2(120.0, 52.0)
	crevice_petals.direction = Vector2(1.0, 0.08)
	crevice_petals.spread = 12.0
	crevice_petals.gravity = Vector2(8.0, 4.0)
	crevice_petals.initial_velocity_min = 58.0
	crevice_petals.initial_velocity_max = 74.0
	crevice_petals.angular_velocity_min = -65.0
	crevice_petals.angular_velocity_max = 65.0
	crevice_petals.scale_amount_min = 0.42
	crevice_petals.scale_amount_max = 0.68
	var p_grad := Gradient.new()
	p_grad.offsets = PackedFloat32Array([0.0, 0.22, 0.84, 1.0])
	p_grad.colors = PackedColorArray([
		Color(0.95, 0.88, 0.86, 0.0),
		Color(0.95, 0.88, 0.86, 0.80),
		Color(0.95, 0.88, 0.86, 0.72),
		Color(0.95, 0.88, 0.86, 0.0)
	])
	crevice_petals.color_ramp = p_grad
	fx_root.add_child(crevice_petals)


func _make_era_dissolve_mat(seed_off: float, init_vis: float) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _era_dissolve_shader
	m.set_shader_parameter("u_seed_offset", seed_off)
	m.set_shader_parameter("u_visibility", init_vis)
	return m


func _register_dual_time_entity(cfg: Dictionary) -> void:
	var eid := String(cfg["id"])
	cfg["effective_era_t"] = float(cfg.get("effective_era_t", 0.0))
	cfg["prev_era_t"] = float(cfg["effective_era_t"])
	cfg["is_anchored"] = false
	cfg["door_closed"] = (String(cfg.get("open_in", "prosperous")) == "ruined")
	cfg["close_delay"] = 0.0
	cfg["anti_crush_triggered_count"] = 0
	dual_time_entities[eid] = cfg


func _build_1_4_white_viaduct_and_flying_bridge(
	parent: Node2D,
	fly_pts: PackedVector2Array,
	pre_chasm_cols: Array[CollisionShape2D],
	post_chasm_cols: Array[CollisionShape2D]
) -> void:
	if ResourceLoader.exists(TEX_PATH_BRIDGE_WHITE):
		var btex_intact := load(TEX_PATH_BRIDGE_WHITE) as Texture2D
		var btex_ruined := (load(TEX_PATH_BRIDGE_RUINED) as Texture2D) if ResourceLoader.exists(TEX_PATH_BRIDGE_RUINED) else btex_intact

		# A. `1-4a` Pre-Pagoda White Stone Arch Bridge (`13245 .. 13575`, 1:1 Intact ↔ Ruined cross-dissolve!)
		var pre_sc := 365.0 / 1354.0
		var pre_pos := Vector2(13415.0, 536.0 + 166.0 * (pre_sc * 0.96))

		var pre_intact := Sprite2D.new()
		pre_intact.name = "PrePagodaBridgeIntactSprite"
		pre_intact.texture = btex_intact
		pre_intact.scale = Vector2(pre_sc, pre_sc * 0.96)
		pre_intact.position = pre_pos
		var pre_mat_p := _make_era_dissolve_mat(1.1, 1.0)
		pre_intact.material = pre_mat_p
		parent.add_child(pre_intact)

		var pre_ruined := Sprite2D.new()
		pre_ruined.name = "PrePagodaBridgeRuinedSprite"
		pre_ruined.texture = btex_ruined
		pre_ruined.scale = Vector2(pre_sc, pre_sc * 0.96)
		pre_ruined.position = pre_pos
		var pre_mat_r := _make_era_dissolve_mat(4.7, 0.0)
		pre_ruined.material = pre_mat_r
		parent.add_child(pre_ruined)

		_register_dual_time_entity({
			"id": "bridge_1_4a_pre_pagoda",
			"anchor": Vector2(13415.0, 536.0),
			"open_in": "prosperous",
			"is_blocking_door": false,
			"prosperous_nodes": [pre_intact],
			"ruined_nodes": [pre_ruined],
			"prosperous_mats": [pre_mat_p],
			"ruined_mats": [pre_mat_r],
			"colliders": pre_chasm_cols,
		})

		# B. `1-4b` Post-Pagoda Grand Pale-White Flying Stone Arch Bridge (`13655 -> 14465`, 1:1 Intact ↔ Ruined!)
		var post_sc := 816.649 / 1354.0 # 0.60314 uniform scale!
		var post_pos := Vector2(14069.4, 557.0)

		var post_intact := Sprite2D.new()
		post_intact.name = "PostPagodaGrandFlyingBridgeIntactSprite"
		post_intact.texture = btex_intact
		post_intact.scale = Vector2(post_sc, post_sc)
		post_intact.rotation_degrees = -7.317
		post_intact.position = post_pos
		var post_mat_p := _make_era_dissolve_mat(2.3, 1.0)
		post_intact.material = post_mat_p
		parent.add_child(post_intact)

		var post_ruined := Sprite2D.new()
		post_ruined.name = "PostPagodaGrandFlyingBridgeRuinedSprite"
		post_ruined.texture = btex_ruined
		post_ruined.scale = Vector2(post_sc, post_sc)
		post_ruined.rotation_degrees = -7.317
		post_ruined.position = post_pos
		var post_mat_r := _make_era_dissolve_mat(6.9, 0.0)
		post_ruined.material = post_mat_r
		parent.add_child(post_ruined)

		_register_dual_time_entity({
			"id": "bridge_1_4b_grand_flying_arch",
			"anchor": Vector2(14115.0, 458.0),
			"open_in": "prosperous",
			"is_blocking_door": false,
			"prosperous_nodes": [post_intact],
			"ruined_nodes": [post_ruined],
			"prosperous_mats": [post_mat_p],
			"ruined_mats": [post_mat_r],
			"colliders": post_chasm_cols,
		})
		return

	# Clean, ultra-refined GRIS × Song Pale-White Multi-Arch Viaduct + Sweeping Grand Flying Arch (`yinggu_1_4_cantagudu_concept` 1:1!)
	var stone_lit := Color(0.935, 0.932, 0.914, 0.96)
	var stone_shade := Color(0.825, 0.842, 0.838, 0.94)
	var line_col := Color(0.35, 0.39, 0.40, 0.68)

	# A. Pre-pagoda + Post-pagoda colonnade piers (`X: 13260 .. 13850`, 6 tall slender round-headed arches)
	var pier_xs := [13275.0, 13355.0, 13435.0, 13705.0, 13775.0, 13845.0]
	for i in range(pier_xs.size()):
		var px: float = float(pier_xs[i])
		var pier := Polygon2D.new()
		pier.color = stone_shade
		pier.polygon = PackedVector2Array([
			Vector2(px - 10.0, 536.0), Vector2(px + 10.0, 536.0),
			Vector2(px + 12.0, 745.0), Vector2(px - 12.0, 745.0),
		])
		parent.add_child(pier)
		for side in [-1.0, 1.0]:
			var pl := Line2D.new()
			pl.width = 1.4
			pl.antialiased = true
			pl.default_color = line_col
			pl.points = PackedVector2Array([Vector2(px + side * 10.0, 548.0), Vector2(px + side * 12.0, 735.0)])
			parent.add_child(pl)

	# Spandrel arches between colonnade piers
	for pair in [Vector2(13275.0, 13355.0), Vector2(13355.0, 13435.0), Vector2(13435.0, 13525.0), Vector2(13705.0, 13775.0), Vector2(13775.0, 13845.0)]:
		var spandrel := PackedVector2Array([Vector2(pair.x, 536.0), Vector2(pair.y, 536.0)])
		var arch_line := Line2D.new()
		arch_line.width = 1.5
		arch_line.antialiased = true
		arch_line.default_color = line_col
		var arch_l_pts := PackedVector2Array()
		for k in range(13):
			var at := float(k) / 12.0
			var ax := lerpf(pair.y - 9.0, pair.x + 9.0, at)
			var ay := 574.0 - sin(at * PI) * 24.0
			spandrel.append(Vector2(ax, ay))
			arch_l_pts.append(Vector2(ax, ay))
		var sp_poly := Polygon2D.new()
		sp_poly.color = stone_lit
		sp_poly.polygon = spandrel
		parent.add_child(sp_poly)
		parent.add_child(arch_line)
		arch_line.points = arch_l_pts

	# Horizontal balustrade & thin deck (`13245 -> 13855`)
	var deck_l := Line2D.new()
	deck_l.width = 1.8
	deck_l.antialiased = true
	deck_l.default_color = line_col
	deck_l.points = PackedVector2Array([Vector2(13245.0, 536.0), Vector2(13855.0, 536.0)])
	parent.add_child(deck_l)

	var rail_l := Line2D.new()
	rail_l.width = 1.2
	rail_l.antialiased = true
	rail_l.default_color = Color(0.42, 0.46, 0.47, 0.56)
	rail_l.points = PackedVector2Array([Vector2(13250.0, 527.0), Vector2(13850.0, 527.0)])
	parent.add_child(rail_l)

	# B. Sweeping Grand Flying Stone Arch (`13845 -> 14465`, soaring graceful arch with slender Pale-White spandrel!)
	var upper_pts := PackedVector2Array()
	for p in fly_pts:
		if p.x >= 13840.0:
			upper_pts.append(p)
	var lower_pts := PackedVector2Array()
	var m_cnt := upper_pts.size()
	for i in range(m_cnt):
		var t := float(i) / float(maxi(1, m_cnt - 1))
		var up := upper_pts[i]
		# Slender at crown (`18px` thick), flaring gracefully into deep stone arch springings (`175px` left pier, `68px` right cliff abutment!)
		var left_spring := pow(1.0 - t, 2.6) * 185.0
		var right_spring := pow(t, 3.0) * 58.0
		var thickness := 17.0 + left_spring + right_spring
		lower_pts.append(Vector2(up.x, up.y + thickness))

	var bridge_poly := Polygon2D.new()
	bridge_poly.color = stone_lit
	var full_ring := PackedVector2Array()
	full_ring.append_array(upper_pts)
	for i in range(m_cnt - 1, -1, -1):
		full_ring.append(lower_pts[i])
	bridge_poly.polygon = full_ring
	parent.add_child(bridge_poly)

	var top_stroke := Line2D.new()
	top_stroke.width = 1.9
	top_stroke.antialiased = true
	top_stroke.default_color = line_col
	top_stroke.points = upper_pts
	parent.add_child(top_stroke)

	var soffit_stroke := Line2D.new()
	soffit_stroke.width = 1.7
	soffit_stroke.antialiased = true
	soffit_stroke.default_color = line_col
	soffit_stroke.points = lower_pts
	parent.add_child(soffit_stroke)


func _build_1_4_soaring_tilted_white_pagoda(parent: Node2D) -> void:
	var pag_holder := Node2D.new()
	pag_holder.name = "SoaringPaleWhiteTiltedPagoda"
	pag_holder.position = Ch1LevelLayout.PAGODA_FOOT_POS
	parent.add_child(pag_holder)

	if ResourceLoader.exists(TEX_PATH_PAGODA_WHITE):
		var ptex := load(TEX_PATH_PAGODA_WHITE) as Texture2D
		var psp := Sprite2D.new()
		psp.name = "PagodaWhiteTiltedSprite"
		psp.texture = ptex
		# Visible pagoda inside 832x1248 canvas is y=[85..1158] (1073px) -> sc=0.8127 makes visible height = 872px (15.03x traveler height!)
		var sc := Ch1LevelLayout.PAGODA_VISUAL_HEIGHT / 1073.0
		psp.scale = Vector2(sc, sc)
		# Place lower colonnade base (y=1158, +534px from center 624) at PAGODA_FOOT_POS (Y=678) so 1st-floor gallery aligns flush at Y=536!
		psp.position = Vector2(0.0, -534.0 * sc)
		pag_holder.add_child(psp)
		return

	# Crisp Pale-White 7-Tier Northern Song Tilted Octagonal Stone Pagoda (`~872 px` tall = `15.0x` traveler height, top dissolving into clouds!)
	pag_holder.rotation_degrees = Ch1LevelLayout.PAGODA_TILT_DEG
	var tiers := 7
	var cur_y := 85.0 # Extends down into misty gorge below viaduct
	var tier_heights := [145.0, 118.0, 106.0, 98.0, 90.0, 84.0, 78.0]
	var tier_half_ws := [92.0, 78.0, 68.0, 60.0, 53.0, 46.0, 39.0]

	for ti in range(tiers):
		var th: float = float(tier_heights[ti])
		var hw: float = float(tier_half_ws[ti])
		var top_y := cur_y - th
		var cloud_fade := lerpf(0.96, 0.34, smoothstep(3.0, 6.4, float(ti)))

		# Octagonal pale-white stone wall facets (sunlit left face, soft celadon-shaded right face)
		var left_face := Polygon2D.new()
		left_face.color = Color(0.948, 0.944, 0.926, cloud_fade)
		left_face.polygon = PackedVector2Array([
			Vector2(-hw, cur_y), Vector2(4.0, cur_y),
			Vector2(4.0, top_y), Vector2(-hw * 0.94, top_y),
		])
		pag_holder.add_child(left_face)

		var right_face := Polygon2D.new()
		right_face.color = Color(0.835, 0.855, 0.850, cloud_fade)
		right_face.polygon = PackedVector2Array([
			Vector2(4.0, cur_y), Vector2(hw, cur_y),
			Vector2(hw * 0.94, top_y), Vector2(4.0, top_y),
		])
		pag_holder.add_child(right_face)

		# Arched dark-slate doorway opening on each tier
		var arch_w := hw * 0.24
		var arch_h := th * 0.44
		var door := Polygon2D.new()
		door.color = Color(0.42, 0.47, 0.48, cloud_fade * 0.82)
		door.polygon = PackedVector2Array([
			Vector2(-arch_w, cur_y - 6.0), Vector2(arch_w, cur_y - 6.0),
			Vector2(arch_w, cur_y - arch_h), Vector2(0.0, cur_y - arch_h - arch_w * 0.8), Vector2(-arch_w, cur_y - arch_h),
		])
		pag_holder.add_child(door)

		# Delicate upturned Song flying eave (`飞檐`) — top 2 tiers partially weathered/broken into cloud mist!
		var eave_w := hw * (1.36 if ti < 5 else 1.16)
		var right_eave_w := eave_w * (0.72 if ti == 6 else 1.0)
		var eave := Polygon2D.new()
		eave.color = Color(0.755, 0.788, 0.784, cloud_fade)
		eave.polygon = PackedVector2Array([
			Vector2(-eave_w, top_y - 6.0),
			Vector2(-hw * 0.96, top_y + 3.0),
			Vector2(hw * 0.96, top_y + 3.0),
			Vector2(right_eave_w, top_y - 6.0),
			Vector2(hw * 0.82, top_y - 14.0),
			Vector2(-hw * 0.82, top_y - 14.0),
		])
		pag_holder.add_child(eave)

		var eave_outline := Line2D.new()
		eave_outline.width = 1.5
		eave_outline.antialiased = true
		eave_outline.default_color = Color(0.30, 0.35, 0.36, cloud_fade * 0.72)
		eave_outline.points = PackedVector2Array([
			Vector2(-eave_w, top_y - 6.0), Vector2(-hw * 0.82, top_y - 14.0),
			Vector2(hw * 0.82, top_y - 14.0), Vector2(right_eave_w, top_y - 6.0),
		])
		pag_holder.add_child(eave_outline)

		cur_y = top_y - 12.0

	# Misty weathered pinnacle spire (`塔刹`) reaching ~872 px into upper clouds
	var spire := Polygon2D.new()
	spire.color = Color(0.84, 0.86, 0.85, 0.28)
	spire.polygon = PackedVector2Array([
		Vector2(-16.0, cur_y), Vector2(16.0, cur_y), Vector2(2.0, cur_y - 92.0), Vector2(-2.0, cur_y - 92.0),
	])
	pag_holder.add_child(spire)


func _build_song_carved_ruin_eave_beam(
	parent: Node2D,
	p_left: Vector2,
	p_right: Vector2,
	upturned_left: bool,
	upturned_right: bool,
	num_ribs: int = 8
) -> void:
	# Authentic Northern Song Architectural Fallen Eave & Carved Stone Cornice Beam
	# Matches `pagoda_white_tilted.png` 1:1: ribbed celadon glazed roof tiles + upturned `飞檐` corner + carved pale limestone `斗拱` corbels!
	var chord := p_right - p_left
	var span_len := maxf(chord.length(), 1.0)
	var tang := chord / span_len
	var down_n := Vector2(-tang.y, tang.x) # Perpendicular downward into beam thickness
	if down_n.y < 0.0:
		down_n = -down_n

	var tip_l := p_left + (-tang * 11.0 - down_n * 6.5) if upturned_left else p_left
	var tip_r := p_right + (tang * 11.0 - down_n * 6.5) if upturned_right else p_right
	var sag_mid := p_left.lerp(p_right, 0.5) + down_n * 2.2

	var tile_lit := Color(0.548, 0.656, 0.664, 0.95)
	var tile_shd := Color(0.415, 0.520, 0.532, 0.93)
	var stone_lit := Color(0.902, 0.896, 0.874, 0.95)
	var stone_shd := Color(0.762, 0.782, 0.776, 0.93)
	var ink_outline := Color(0.26, 0.31, 0.32, 0.76)

	# 0. Soft underside Song ink-wash ambient shadow so the fallen cornice sits organically in space
	var under_wash := Polygon2D.new()
	under_wash.color = Color(0.30, 0.35, 0.37, 0.22)
	under_wash.polygon = PackedVector2Array([
		p_left + down_n * 19.5 + tang * 6.0,
		sag_mid + down_n * 21.5,
		p_right + down_n * 19.5 - tang * 6.0,
		p_right + down_n * 27.5 - tang * 12.0,
		sag_mid + down_n * 29.5,
		p_left + down_n * 27.5 + tang * 12.0,
	])
	parent.add_child(under_wash)

	# 1. Lower stepped Song `斗拱` corbel brackets & carved bluestone-textured stone beam (`18..25 px` deep)
	var beam_stone := Polygon2D.new()
	beam_stone.color = stone_lit
	if _tex_bluestone != null:
		beam_stone.texture = _tex_bluestone
		beam_stone.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
		beam_stone.texture_scale = Vector2(3.2, 3.2)
	beam_stone.polygon = PackedVector2Array([
		p_left + down_n * 6.5 - tang * 2.0,
		sag_mid + down_n * 7.2,
		p_right + down_n * 6.5 + tang * 2.0,
		p_right + down_n * 17.5 - tang * 4.0,
		sag_mid + down_n * 19.5,
		p_left + down_n * 17.5 + tang * 4.0,
	])
	parent.add_child(beam_stone)

	var soffit_band := Polygon2D.new()
	soffit_band.color = stone_shd
	if _tex_bluestone != null:
		soffit_band.texture = _tex_bluestone
		soffit_band.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
		soffit_band.texture_scale = Vector2(3.2, 3.2)
	soffit_band.polygon = PackedVector2Array([
		p_left + down_n * 14.5 + tang * 3.0,
		sag_mid + down_n * 16.0,
		p_right + down_n * 14.5 - tang * 3.0,
		p_right + down_n * 21.5 - tang * 9.0,
		sag_mid + down_n * 23.5,
		p_left + down_n * 21.5 + tang * 9.0,
	])
	parent.add_child(soffit_band)

	# Vertical carved stone masonry joints & `斗拱` bracket blocks under the cornice
	var n_corbels := maxi(3, int(num_ribs / 2))
	for ci in range(n_corbels):
		var ct := (float(ci) + 0.5) / float(n_corbels)
		var base_c := p_left.lerp(p_right, ct) + down_n * 18.0
		var seam_top := p_left.lerp(p_right, ct) + down_n * 7.2
		var v_joint := Line2D.new()
		v_joint.width = 1.0
		v_joint.antialiased = true
		v_joint.default_color = Color(0.34, 0.39, 0.40, 0.46)
		v_joint.points = PackedVector2Array([seam_top, base_c])
		parent.add_child(v_joint)

		var corb := Polygon2D.new()
		corb.color = stone_shd.darkened(0.08)
		corb.polygon = PackedVector2Array([
			base_c - tang * 7.2,
			base_c + tang * 7.2,
			base_c + tang * 4.6 + down_n * 6.8,
			base_c - tang * 4.6 + down_n * 6.8,
		])
		parent.add_child(corb)
		var cln := Line2D.new()
		cln.width = 1.1
		cln.antialiased = true
		cln.default_color = Color(0.30, 0.35, 0.36, 0.62)
		cln.points = PackedVector2Array([
			base_c - tang * 7.2,
			base_c - tang * 4.6 + down_n * 6.8,
			base_c + tang * 4.6 + down_n * 6.8,
			base_c + tang * 7.2,
		])
		parent.add_child(cln)

	# Ragged fractured rubble stones at broken non-upturned ends so fallen eaves look organically weathered
	if not upturned_left:
		var rub_l := Polygon2D.new()
		rub_l.color = stone_shd
		rub_l.polygon = PackedVector2Array([
			p_left - tang * 5.5 + down_n * 3.0,
			p_left + tang * 2.5 + down_n * 5.5,
			p_left + tang * 4.5 + down_n * 19.5,
			p_left - tang * 3.5 + down_n * 15.0,
		])
		parent.add_child(rub_l)
	if not upturned_right:
		var rub_r := Polygon2D.new()
		rub_r.color = stone_shd
		rub_r.polygon = PackedVector2Array([
			p_right - tang * 2.5 + down_n * 5.5,
			p_right + tang * 5.5 + down_n * 3.5,
			p_right + tang * 3.5 + down_n * 15.5,
			p_right - tang * 4.5 + down_n * 19.5,
		])
		parent.add_child(rub_r)

	# Carved horizontal molding seam along the pale limestone beam
	var mold_ln := Line2D.new()
	mold_ln.width = 1.05
	mold_ln.antialiased = true
	mold_ln.default_color = Color(0.38, 0.43, 0.44, 0.52)
	mold_ln.points = PackedVector2Array([
		p_left + down_n * 13.0 + tang * 4.0,
		sag_mid + down_n * 14.5,
		p_right + down_n * 13.0 - tang * 4.0,
	])
	parent.add_child(mold_ln)

	# 2. Upper celadon-glazed Song roof-tile eave cap (`浅青灰瓦檐`, `7.5 px` thick + upturned `飞檐` tip!)
	var tile_cap := Polygon2D.new()
	tile_cap.color = tile_lit
	tile_cap.polygon = PackedVector2Array([
		tip_l,
		p_left,
		sag_mid,
		p_right,
		tip_r,
		p_right + down_n * 7.2,
		sag_mid + down_n * 8.0,
		p_left + down_n * 7.2,
	])
	parent.add_child(tile_cap)

	# Transverse celadon roof-tile ribs (`筒瓦瓦垄`) & drip-tile roundels (`瓦当`)
	for ri in range(1, num_ribs):
		var rt := float(ri) / float(num_ribs)
		var rp_top := p_left.lerp(p_right, rt) + down_n * (sin(rt * PI) * 1.8)
		var rp_bot := rp_top + down_n * 7.2
		var rib := Line2D.new()
		rib.width = 1.1
		rib.antialiased = true
		rib.default_color = tile_shd
		rib.points = PackedVector2Array([rp_top, rp_bot])
		parent.add_child(rib)

	# 3. Crisp slender Northern Song pale-ink top & bottom outlines + weathered fracture stones at ends
	var top_ink := Line2D.new()
	top_ink.width = 1.5
	top_ink.antialiased = true
	top_ink.default_color = ink_outline
	top_ink.points = PackedVector2Array([tip_l, p_left, sag_mid, p_right, tip_r])
	parent.add_child(top_ink)

	var bot_ink := Line2D.new()
	bot_ink.width = 1.25
	bot_ink.antialiased = true
	bot_ink.default_color = Color(0.32, 0.37, 0.38, 0.58)
	bot_ink.points = PackedVector2Array([
		p_left + down_n * 21.5 + tang * 9.0,
		sag_mid + down_n * 23.5,
		p_right + down_n * 21.5 - tang * 9.0,
	])
	parent.add_child(bot_ink)


func _build_1_4_dual_time_pagoda_door_eaves_and_seal4_gallery(parent: Node2D) -> void:
	var stone_pale := Color(0.918, 0.914, 0.894, 0.88)
	var ink_hair := Color(0.32, 0.37, 0.38, 0.64)

	# 1. `1-4a` Pagoda 1st-Floor Dual-Time Stone Door:
	#    Recessed naturally inside the tilted pagoda's 1st-floor arched doorway `(13650, 520)` at `-4.8°` (zero white sticker protrusion!)
	var door_p_root := Node2D.new()
	door_p_root.name = "Pagoda1stFloorProsperousClosedDoor"
	door_p_root.position = Vector2(13650.0, 521.0)
	door_p_root.rotation_degrees = -4.8
	var door_leaf := Polygon2D.new()
	door_leaf.color = Color(0.845, 0.852, 0.836, 0.88)
	door_leaf.polygon = PackedVector2Array([
		Vector2(-12.0, 2.0), Vector2(12.0, 2.0),
		Vector2(12.0, -34.0), Vector2(0.0, -41.0), Vector2(-12.0, -34.0),
	])
	door_p_root.add_child(door_leaf)
	var door_seam := Line2D.new()
	door_seam.width = 1.2
	door_seam.antialiased = true
	door_seam.default_color = ink_hair
	door_seam.points = PackedVector2Array([Vector2(0.0, -40.0), Vector2(0.0, 2.0)])
	door_p_root.add_child(door_seam)
	for ry in [-14.0, -26.0]:
		var lat := Line2D.new()
		lat.width = 1.0
		lat.antialiased = true
		lat.default_color = Color(0.42, 0.48, 0.49, 0.55)
		lat.points = PackedVector2Array([Vector2(-9.0, ry), Vector2(9.0, ry)])
		door_p_root.add_child(lat)
	parent.add_child(door_p_root)

	var door_r_root := Node2D.new()
	door_r_root.name = "Pagoda1stFloorRuinedShatteredDoor"
	door_r_root.position = Vector2(13650.0, 521.0)
	for sh_off in [Vector3(-13.0, -10.0, 0.35), Vector3(12.0, -28.0, -0.42), Vector3(-6.0, -36.0, 0.22)]:
		var frag := Polygon2D.new()
		frag.color = stone_pale
		frag.position = Vector2(sh_off.x, sh_off.y)
		frag.rotation = sh_off.z
		frag.polygon = PackedVector2Array([Vector2(-3.8, -2.5), Vector2(4.2, -2.0), Vector2(3.2, 3.0), Vector2(-3.5, 2.4)])
		door_r_root.add_child(frag)
	parent.add_child(door_r_root)

	var door_col := CollisionPolygon2D.new()
	door_col.polygon = PackedVector2Array([
		Vector2(Ch1LevelLayout.PAGODA_DOOR_X - 11.0, 432.0),
		Vector2(Ch1LevelLayout.PAGODA_DOOR_X + 11.0, 432.0),
		Vector2(Ch1LevelLayout.PAGODA_DOOR_X + 11.0, 542.0),
		Vector2(Ch1LevelLayout.PAGODA_DOOR_X - 11.0, 542.0),
	])
	terrain_body.add_child(door_col)

	_register_dual_time_entity({
		"id": "door_1_4a_pagoda_entry",
		"anchor": Vector2(Ch1LevelLayout.PAGODA_DOOR_X, 495.0),
		"open_in": "ruined",
		"is_blocking_door": true,
		"door_x": Ch1LevelLayout.PAGODA_DOOR_X,
		"half_w": 11.0,
		"top_y": 432.0,
		"bot_y": 542.0,
		"prosperous_nodes": [door_p_root],
		"ruined_nodes": [door_r_root],
		"prosperous_mats": [],
		"ruined_mats": [],
		"colliders": [door_col],
	})

	# 2. `1-4a` Pagoda Collapsed Eave & Carved Stone Beam Ramp (`536 -> 326` = 210px climb, 2 overlapping Song carved-stone & celadon-tile eave tiers!)
	var eave_ramp_pts := PackedVector2Array([
		Vector2(13628.0, 536.0), Vector2(13688.0, 482.0), Vector2(13746.0, 426.0),
		Vector2(13792.0, 372.0), Vector2(13832.0, 326.0),
	])
	var eave_cols: Array[CollisionShape2D] = []
	var eave_r_root := Node2D.new()
	eave_r_root.name = "PagodaCollapsedRuinEaveRamp"
	for i in range(eave_ramp_pts.size() - 1):
		var pa := eave_ramp_pts[i]
		var pb := eave_ramp_pts[i + 1]
		var ecs := CollisionShape2D.new()
		var esh := SegmentShape2D.new()
		esh.a = pa
		esh.b = pb
		ecs.shape = esh
		ecs.one_way_collision = true
		ecs.one_way_collision_margin = 14.0
		terrain_body.add_child(ecs)
		eave_cols.append(ecs)

	# Two rich overlapping fallen Song pagoda eave-cornice tiers (`13626->13748` & `13734->13836`)
	_build_song_carved_ruin_eave_beam(eave_r_root, Vector2(13626.0, 536.0), Vector2(13748.0, 425.0), false, true, 9)
	_build_song_carved_ruin_eave_beam(eave_r_root, Vector2(13736.0, 434.0), Vector2(13836.0, 326.0), false, true, 8)
	parent.add_child(eave_r_root)

	_register_dual_time_entity({
		"id": "ramp_1_4a_pagoda_eaves",
		"anchor": Vector2(13705.0, 425.0),
		"open_in": "ruined",
		"is_blocking_door": false,
		"prosperous_nodes": [],
		"ruined_nodes": [eave_r_root],
		"prosperous_mats": [],
		"ruined_mats": [],
		"colliders": eave_cols,
	})

	# 3. Hidden Ink Seal `#4` Left-Wing Reverse Dual-Time Broken Gallery:
	#    - Entity A (`step_1_4_seal4_prosperous_pad`, `13430..13542, Y=424`): Slender Song stone balustrade balcony aligned to pagoda!
	var step_p_root := Node2D.new()
	step_p_root.name = "Seal4ProsperousCantileverStep"
	var step_poly := Polygon2D.new()
	step_poly.color = Color(0.922, 0.920, 0.902, 0.84)
	step_poly.polygon = PackedVector2Array([
		Vector2(13432.0, 424.0), Vector2(13538.0, 426.0),
		Vector2(13536.0, 433.0), Vector2(13488.0, 439.0), Vector2(13440.0, 431.0),
	])
	step_p_root.add_child(step_poly)
	var step_rail := Line2D.new()
	step_rail.width = 1.15
	step_rail.antialiased = true
	step_rail.default_color = Color(0.40, 0.45, 0.46, 0.56)
	step_rail.points = PackedVector2Array([Vector2(13436.0, 417.0), Vector2(13534.0, 419.0)])
	step_p_root.add_child(step_rail)
	for rx in [13444.0, 13468.0, 13492.0, 13516.0]:
		var post := Line2D.new()
		post.width = 1.1
		post.antialiased = true
		post.default_color = Color(0.40, 0.45, 0.46, 0.52)
		post.points = PackedVector2Array([Vector2(rx, 417.5), Vector2(rx, 425.0)])
		step_p_root.add_child(post)
	var step_ln := Line2D.new()
	step_ln.width = 1.4
	step_ln.antialiased = true
	step_ln.default_color = ink_hair
	step_ln.points = PackedVector2Array([Vector2(13428.0, 421.5), Vector2(13434.0, 424.0), Vector2(13538.0, 426.0)])
	step_p_root.add_child(step_ln)
	parent.add_child(step_p_root)

	var step_cs := CollisionShape2D.new()
	var step_sh := SegmentShape2D.new()
	step_sh.a = Vector2(13430.0, 424.0)
	step_sh.b = Vector2(13542.0, 426.0)
	step_cs.shape = step_sh
	step_cs.one_way_collision = true
	step_cs.one_way_collision_margin = 14.0
	terrain_body.add_child(step_cs)

	_register_dual_time_entity({
		"id": "step_1_4_seal4_prosperous_pad",
		"anchor": Vector2(13485.0, 425.0),
		"open_in": "prosperous",
		"is_blocking_door": false,
		"prosperous_nodes": [step_p_root],
		"ruined_nodes": [],
		"prosperous_mats": [],
		"ruined_mats": [],
		"colliders": [step_cs],
	})

	#    - Entity B (`beam_1_4_seal4_ruined_beam`, `(13388, 392) -> (13172, 326)`): Rich Song carved-stone & celadon-tile eave beam in Dusk!
	var beam_r_root := Node2D.new()
	beam_r_root.name = "Seal4CollapsedDuskUpperBeam"
	var ba := Vector2(13172.0, 326.0)
	var bb := Vector2(13388.0, 392.0)
	_build_song_carved_ruin_eave_beam(beam_r_root, ba, bb, true, false, 11)
	parent.add_child(beam_r_root)

	var beam_cs := CollisionShape2D.new()
	var beam_sh := SegmentShape2D.new()
	beam_sh.a = ba
	beam_sh.b = bb
	beam_cs.shape = beam_sh
	beam_cs.one_way_collision = true
	beam_cs.one_way_collision_margin = 14.0
	terrain_body.add_child(beam_cs)

	_register_dual_time_entity({
		"id": "beam_1_4_seal4_ruined_beam",
		"anchor": Vector2(13172.0, 326.0),
		"open_in": "ruined",
		"is_blocking_door": false,
		"prosperous_nodes": [],
		"ruined_nodes": [beam_r_root],
		"prosperous_mats": [],
		"ruined_mats": [],
		"colliders": [beam_cs],
	})


func _build_1_4_pale_white_stone_gate(parent: Node2D) -> void:
	var gpos := Ch1LevelLayout.STONE_GATE_POS
	var gate_col := CollisionPolygon2D.new()
	gate_col.polygon = PackedVector2Array([
		Vector2(gpos.x - 13.0, gpos.y - 190.0),
		Vector2(gpos.x + 13.0, gpos.y - 190.0),
		Vector2(gpos.x + 13.0, gpos.y + 8.0),
		Vector2(gpos.x - 13.0, gpos.y + 8.0),
	])
	terrain_body.add_child(gate_col)

	if ResourceLoader.exists(TEX_PATH_GATE_WHITE) and ResourceLoader.exists(TEX_PATH_GATE_RUINED):
		var gtex_p := load(TEX_PATH_GATE_WHITE) as Texture2D
		var gtex_r := load(TEX_PATH_GATE_RUINED) as Texture2D
		var sc := 232.0 / 687.0
		var sp_pos := Vector2(gpos.x, gpos.y - 316.0 * sc + 3.0)

		gate_1_4_prosperous_sprite = Sprite2D.new()
		gate_1_4_prosperous_sprite.name = "PaleWhiteStoneGateProsperousSprite"
		gate_1_4_prosperous_sprite.texture = gtex_p
		gate_1_4_prosperous_sprite.scale = Vector2(sc, sc)
		gate_1_4_prosperous_sprite.position = sp_pos
		var gmat_p := _make_era_dissolve_mat(3.4, 1.0)
		gate_1_4_prosperous_sprite.material = gmat_p
		parent.add_child(gate_1_4_prosperous_sprite)

		gate_1_4_sprite = Sprite2D.new()
		gate_1_4_sprite.name = "PaleWhiteStoneGateRuinedSprite"
		gate_1_4_sprite.texture = gtex_r
		gate_1_4_sprite.scale = Vector2(sc, sc)
		gate_1_4_sprite.position = sp_pos
		var gmat_r := _make_era_dissolve_mat(8.2, 0.0)
		gate_1_4_sprite.material = gmat_r
		parent.add_child(gate_1_4_sprite)

		_register_dual_time_entity({
			"id": "gate_1_4b_far_shore_pass",
			"anchor": Vector2(gpos.x, gpos.y - 38.0),
			"open_in": "ruined",
			"is_blocking_door": true,
			"door_x": gpos.x,
			"half_w": 13.0,
			"top_y": gpos.y - 190.0,
			"bot_y": gpos.y + 8.0,
			"prosperous_nodes": [gate_1_4_prosperous_sprite],
			"ruined_nodes": [gate_1_4_sprite],
			"prosperous_mats": [gmat_p],
			"ruined_mats": [gmat_r],
			"colliders": [gate_col],
		})
		return

	# Crisp Pale-White Northern Song Stone Archway Gate (`石关门`) perched on the right cliff promontory
	var gate := Node2D.new()
	gate.name = "PaleWhiteSongStoneGate"
	gate.position = gpos
	parent.add_child(gate)

	var lit := Color(0.942, 0.938, 0.920, 0.96)
	var shd := Color(0.822, 0.842, 0.838, 0.95)
	var ln := Color(0.32, 0.36, 0.37, 0.72)

	for px in [-42.0, 42.0]:
		var pil := Polygon2D.new()
		pil.color = lit if px < 0.0 else shd
		pil.polygon = PackedVector2Array([
			Vector2(px - 14.0, 2.0), Vector2(px + 14.0, 2.0),
			Vector2(px + 12.0, -172.0), Vector2(px - 12.0, -172.0),
		])
		gate.add_child(pil)
		var pl := Line2D.new()
		pl.width = 1.5
		pl.antialiased = true
		pl.default_color = ln
		pl.closed = true
		pl.points = pil.polygon
		gate.add_child(pl)

	var lintel := Polygon2D.new()
	lintel.color = lit
	lintel.polygon = PackedVector2Array([
		Vector2(-64.0, -158.0), Vector2(64.0, -158.0),
		Vector2(58.0, -188.0), Vector2(-58.0, -188.0),
	])
	gate.add_child(lintel)

	var roof := Polygon2D.new()
	roof.color = Color(0.75, 0.785, 0.782, 0.95)
	roof.polygon = PackedVector2Array([
		Vector2(-86.0, -188.0), Vector2(86.0, -188.0),
		Vector2(54.0, -216.0), Vector2(-54.0, -216.0),
	])
	gate.add_child(roof)

	var rl := Line2D.new()
	rl.width = 1.6
	rl.antialiased = true
	rl.default_color = ln
	rl.points = PackedVector2Array([Vector2(-86.0, -188.0), Vector2(-54.0, -216.0), Vector2(54.0, -216.0), Vector2(86.0, -188.0)])
	gate.add_child(rl)


func _build_1_4_foreground_wavy_slope_veil() -> void:
	# Sweeping foreground white wavy hill continuing down-right (`13080 -> 13960, Y: 518 -> 748`) in front of lower pagoda piers
	# — uses `_terrain_shader` (visual-only mesh, `flank_left=1, flank_right=1`) so there is ZERO vertical seam or bottom polygon cutoff!
	_add_wavy_gris_slope(
		PackedVector2Array([
			Vector2(13080.0, 518.0), Vector2(13240.0, 542.0), Vector2(13440.0, 612.0),
			Vector2(13670.0, 682.0), Vector2(13960.0, 756.0),
		]),
		0.0, false, 1.0, 1.0, 1.0, true, false
	)
	# Foreground rounded pale-ink pebble pair on the lower-left white slope (1:1 with `yinggu_1_4_cantagudu_concept`!)
	var fg_peb := Sprite2D.new()
	fg_peb.name = "FgCantaguduRoundedPebbles"
	fg_peb.texture = _tex_rounded_pebbles
	fg_peb.scale = Vector2(1.06, 1.06)
	fg_peb.position = Vector2(13305.0, 562.0)
	terrain_art_root.add_child(fg_peb)


func _build_world_lantern_and_hidden_ink_seals() -> void:
	# 1. Dynamic World Cinnabar Lantern (rendered at ground spot, natural stone hook, or carried LIVE in Spirit Bird's beak!)
	world_lantern_node = Node2D.new()
	world_lantern_node.name = "WorldCinnabarLantern"
	world_lantern_node.z_index = 11
	world_lantern_node.visible = false
	main_l3.add_child(world_lantern_node)

	world_lantern_dissolve_ring = Line2D.new()
	world_lantern_dissolve_ring.width = 1.35
	world_lantern_dissolve_ring.antialiased = true
	world_lantern_dissolve_ring.closed = true
	world_lantern_dissolve_ring.default_color = Color(0.92, 0.40, 0.24, 0.24)
	var d_pts := PackedVector2Array()
	for i in range(48):
		var ang := (float(i) / 48.0) * TAU
		d_pts.append(Vector2(cos(ang), sin(ang)) * R_DISSOLVE_PLACED)
	world_lantern_dissolve_ring.points = d_pts
	world_lantern_node.add_child(world_lantern_dissolve_ring)

	# Phase C `1-4` Golden-Cinnabar Dual-Layer Time-Anchor Halo (`R_time_anchor = 250 px`, 1:1 with `yinggu_1_4_cantagudu_concept`!)
	world_lantern_time_halo_rect = ColorRect.new()
	world_lantern_time_halo_rect.name = "TimeAnchorGoldenCinnabarHalo"
	world_lantern_time_halo_rect.size = Vector2(580.0, 580.0)
	world_lantern_time_halo_rect.position = Vector2(-290.0, -290.0)
	world_lantern_time_halo_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	world_lantern_time_halo_rect.visible = false
	world_lantern_time_halo_mat = ShaderMaterial.new()
	world_lantern_time_halo_mat.shader = load("res://shaders/ch1_2d_time_anchor_halo.gdshader") as Shader
	world_lantern_time_halo_mat.set_shader_parameter("u_radius_px", R_TIME_ANCHOR)
	world_lantern_time_halo_mat.set_shader_parameter("u_half_extent_px", 290.0)
	world_lantern_time_halo_mat.set_shader_parameter("u_reveal", 0.0)
	world_lantern_time_halo_rect.material = world_lantern_time_halo_mat
	world_lantern_node.add_child(world_lantern_time_halo_rect)

	world_lantern_ground_shadow = Sprite2D.new()
	world_lantern_ground_shadow.texture = _tex_radial_glow
	world_lantern_ground_shadow.scale = Vector2(0.38, 0.14)
	world_lantern_ground_shadow.position = Vector2(0.0, 14.0)
	world_lantern_ground_shadow.modulate = Color(0.10, 0.13, 0.14, 0.48)
	world_lantern_node.add_child(world_lantern_ground_shadow)

	var l_glow := Sprite2D.new()
	l_glow.texture = _tex_radial_glow
	l_glow.modulate = Color(0.97, 0.38, 0.19, 0.56)
	l_glow.scale = Vector2(1.45, 1.45)
	world_lantern_node.add_child(l_glow)

	world_lantern_sprite = Sprite2D.new()
	world_lantern_sprite.texture = load("res://assets/ch1_2d/lantern_vermilion.png") as Texture2D
	world_lantern_sprite.scale = Vector2(0.165, 0.165)
	world_lantern_node.add_child(world_lantern_sprite)

	# 2. Delicate `#5DA8B8` Pale-Cyan Soft-Magnetic Bird Anchor Snap Ring (`<= 48 px` mouse assist!)
	bird_snap_ring_node = Node2D.new()
	bird_snap_ring_node.name = "SpiritBirdMagneticCyanRing"
	bird_snap_ring_node.z_index = 22
	bird_snap_ring_node.visible = false
	main_l3.add_child(bird_snap_ring_node)

	var cyan_line := Line2D.new()
	cyan_line.width = 1.6
	cyan_line.antialiased = true
	cyan_line.closed = true
	cyan_line.default_color = Color("#5DA8B8")
	cyan_line.default_color.a = 0.78
	var c_pts := PackedVector2Array()
	for i in range(32):
		var ang := (float(i) / 32.0) * TAU
		c_pts.append(Vector2(cos(ang), sin(ang)) * 22.0)
	cyan_line.points = c_pts
	bird_snap_ring_node.add_child(cyan_line)

	var cyan_glow := Sprite2D.new()
	cyan_glow.texture = _tex_radial_glow
	cyan_glow.scale = Vector2(0.55, 0.55)
	cyan_glow.modulate = Color(0.365, 0.659, 0.722, 0.24)
	bird_snap_ring_node.add_child(cyan_glow)

	# 3. Minimalist Song Dynasty `隐墨印记` Collectibles (`#1 ~ #3` active in Phase B)
	var seal_tex := load("res://assets/ch1_2d/seal_1_1.png") as Texture2D
	for scfg in Ch1LevelLayout.HIDDEN_SEAL_ANCHORS:
		if not bool(scfg.get("active_in_phase_b", false)):
			continue
		var sid := String(scfg["id"])
		var spos := scfg["pos"] as Vector2
		var snode := Node2D.new()
		snode.name = "HiddenInkSeal_" + sid
		snode.position = spos
		snode.z_index = 9
		main_l3.add_child(snode)

		var halo := Sprite2D.new()
		halo.name = "WarmSealHalo"
		halo.texture = _tex_radial_glow
		halo.scale = Vector2(0.58, 0.58)
		halo.modulate = Color(0.95, 0.52, 0.32, 0.44)
		snode.add_child(halo)

		var ring := Sprite2D.new()
		ring.name = "InkRippleRing"
		ring.texture = _tex_ink_ring
		ring.scale = Vector2(0.46, 0.46)
		ring.modulate = Color(0.76, 0.26, 0.18, 0.38)
		snode.add_child(ring)

		var core := Sprite2D.new()
		core.name = "CinnabarSealMote"
		core.texture = seal_tex
		core.scale = Vector2(0.11, 0.11)
		core.modulate = Color(0.94, 0.32, 0.21, 0.92)
		snode.add_child(core)

		_seal_nodes[sid] = snode


# ---------------------------------------------------------------------------
# Small, Crisp `#151D21` GRIS-Proportioned Traveler (`58px` world -> `7.09%` / `5.72%` screen!) + Cyan-Green Spirit Bird
# ---------------------------------------------------------------------------
func _build_traveler_and_spirit_bird() -> void:
	traveler = CharacterBody2D.new()
	traveler.name = "Traveler2D"
	traveler.z_index = 10
	traveler.collision_layer = 4
	traveler.collision_mask = 1 | 2
	traveler.floor_stop_on_slope = true
	traveler.floor_constant_speed = true
	traveler.floor_max_angle = deg_to_rad(50.0)
	traveler.floor_snap_length = 12.0
	traveler.position = Ch1LevelLayout.SPAWN_SEC_1
	main_l3.add_child(traveler)

	var col := CollisionShape2D.new()
	var cap := CapsuleShape2D.new()
	cap.radius = 9.5
	cap.height = 56.0
	col.shape = cap
	col.position = Vector2(0.0, -28.0)
	traveler.add_child(col)

	traveler_cast_shadow = Sprite2D.new()
	traveler_cast_shadow.name = "TravelerDirectionalInkShadow"
	traveler_cast_shadow.texture = _tex_traveler_empty
	traveler_cast_shadow.hframes = 7
	traveler_cast_shadow.vframes = 4
	traveler_cast_shadow.frame = 16
	traveler_cast_shadow_mat = ShaderMaterial.new()
	traveler_cast_shadow_mat.shader = load("res://shaders/ch1_2d_ink_shadow.gdshader") as Shader
	traveler_cast_shadow_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	traveler_cast_shadow_mat.set_shader_parameter("u_opacity_scale", 0.26)
	traveler_cast_shadow_mat.set_shader_parameter("u_condensed_boost", 0.68)
	traveler_cast_shadow_mat.set_shader_parameter("u_has_walk_spine", 0.0)
	traveler_cast_shadow_mat.set_shader_parameter("u_mist_y_fade", Vector2(780.0, 880.0))
	traveler_cast_shadow.material = traveler_cast_shadow_mat
	traveler_cast_shadow.scale = Vector2(TRAVELER_SCALE, TRAVELER_SCALE * 0.50)
	traveler_cast_shadow.position = Vector2(-9.0, -12.5)
	traveler.add_child(traveler_cast_shadow)

	var sole_img := Image.create(96, 48, false, Image.FORMAT_RGBA8)
	for sy in range(48):
		var ny := (float(sy) - 23.5) / 23.5
		for sx in range(96):
			var nx := (float(sx) - 47.5) / 47.5
			var r2 := nx * nx * 1.15 + ny * ny * 1.35
			var a_core := exp(-r2 * 4.4) * 0.70
			var a_halo := exp(-r2 * 1.55) * 0.30 * smoothstep(1.0, 0.62, sqrt(maxf(r2, 0.0)))
			sole_img.set_pixel(sx, sy, Color(1.0, 1.0, 1.0, clampf(a_core + a_halo, 0.0, 1.0)))
	traveler_foot_wash = Sprite2D.new()
	traveler_foot_wash.texture = ImageTexture.create_from_image(sole_img)
	traveler_foot_wash.modulate = Color(0.082, 0.114, 0.129, 0.80)
	traveler_foot_wash.scale = Vector2(0.42, 0.21)
	traveler_foot_wash.position = Vector2(0.0, 1.8)
	traveler.add_child(traveler_foot_wash)

	traveler_warm_glow = Sprite2D.new()
	traveler_warm_glow.texture = _tex_radial_glow
	traveler_warm_glow.modulate = Color(0.98, 0.40, 0.20, 0.20)
	traveler_warm_glow.scale = Vector2(0.88, 0.76)
	traveler_warm_glow.position = Vector2(15.5, -29.0)
	traveler_warm_glow.visible = false
	traveler.add_child(traveler_warm_glow)

	var char_sh := load("res://shaders/ch1_2d_character_ink.gdshader") as Shader
	traveler_char_mat = ShaderMaterial.new()
	traveler_char_mat.shader = char_sh
	traveler_char_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	traveler_char_mat.set_shader_parameter("u_paper_strength", 0.13)
	traveler_char_mat.set_shader_parameter("u_is_spirit_bird", 0.0)

	traveler_sprite = Sprite2D.new()
	traveler_sprite.texture = _tex_traveler_empty
	traveler_sprite.material = traveler_char_mat
	traveler_sprite.hframes = 7
	traveler_sprite.vframes = 4
	traveler_sprite.frame = 16
	traveler_sprite.scale = Vector2(TRAVELER_SCALE, TRAVELER_SCALE)
	traveler_sprite.position = Vector2(0.0, -210.0 * TRAVELER_SCALE + 2.4)
	traveler.add_child(traveler_sprite)

	spirit_bird = Node2D.new()
	spirit_bird.name = "SpiritBirdCompanion"
	spirit_bird.z_index = 11
	spirit_bird.position = Ch1LevelLayout.BIRD_TRAPPED_POS
	main_l3.add_child(spirit_bird)

	spirit_bird_char_mat = ShaderMaterial.new()
	spirit_bird_char_mat.shader = char_sh
	spirit_bird_char_mat.set_shader_parameter("u_paper_tile", _tex_paper_tile)
	spirit_bird_char_mat.set_shader_parameter("u_paper_strength", 0.12)
	spirit_bird_char_mat.set_shader_parameter("u_has_lantern", 0.0)
	spirit_bird_char_mat.set_shader_parameter("u_is_spirit_bird", 1.0)

	spirit_bird_sprite = Sprite2D.new()
	spirit_bird_sprite.texture = _tex_bird_frames[1]
	spirit_bird_sprite.material = spirit_bird_char_mat
	spirit_bird_sprite.scale = Vector2(0.072, 0.072)
	spirit_bird.add_child(spirit_bird_sprite)


func _build_world_calligraphy_prompt() -> void:
	world_prompt_node = Node2D.new()
	world_prompt_node.name = "ContextualSongInkPrompt"
	world_prompt_node.visible = false
	world_prompt_node.z_index = 25
	main_l3.add_child(world_prompt_node)

	world_prompt_bg = Sprite2D.new()
	world_prompt_bg.texture = _tex_prompt_vig
	world_prompt_bg.scale = Vector2(1.08, 0.92)
	world_prompt_node.add_child(world_prompt_bg)

	world_prompt_label = Label.new()
	world_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	world_prompt_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	world_prompt_label.position = Vector2(-130.0, -22.0)
	world_prompt_label.size = Vector2(260.0, 44.0)
	if callig_font != null:
		world_prompt_label.add_theme_font_override("font", callig_font)
	world_prompt_label.add_theme_font_size_override("font_size", 20)
	world_prompt_label.add_theme_color_override("font_color", Color(0.99, 0.96, 0.89, 0.98))
	world_prompt_label.add_theme_color_override("font_outline_color", Color(0.07, 0.09, 0.10, 0.94))
	world_prompt_label.add_theme_constant_override("outline_size", 5)
	world_prompt_label.add_theme_color_override("font_shadow_color", Color(0.04, 0.05, 0.06, 0.70))
	world_prompt_label.add_theme_constant_override("shadow_offset_x", 0)
	world_prompt_label.add_theme_constant_override("shadow_offset_y", 2)
	world_prompt_node.add_child(world_prompt_label)


func _build_camera_2d() -> void:
	cam_2d = Camera2D.new()
	cam_2d.name = "ScrollCamera2D"
	cam_2d.physics_interpolation_mode = Node.PHYSICS_INTERPOLATION_MODE_OFF
	cam_2d.position_smoothing_enabled = false
	cam_2d.limit_left = int(LEVEL_RECT.position.x)
	cam_2d.limit_right = int(LEVEL_RECT.end.x)
	cam_2d.limit_top = int(LEVEL_RECT.position.y)
	cam_2d.limit_bottom = int(LEVEL_RECT.end.y)
	cam_2d.zoom = Vector2(ZOOM_NORMAL, ZOOM_NORMAL)
	cam_2d.enabled = true
	main_l3.add_child(cam_2d)


# ---------------------------------------------------------------------------
# L4: Ultra-Restrained Mist & Living Spring Petals Across All 4 Sections (0 corner canopy patches!)
# ---------------------------------------------------------------------------
func _build_l4_foreground_bamboo_mist_and_weather() -> void:
	parallax_l4 = Parallax2D.new()
	parallax_l4.name = "L4_ForegroundMistAndPetals"
	parallax_l4.scroll_scale = Vector2(1.16, 0.94)
	add_child(parallax_l4)

	var chasm_vapor_xs := [5850.0, 7750.0, 11250.0, 15950.0]
	var mist_sh := load("res://shaders/ch1_2d_mist.gdshader") as Shader
	for idx_v in range(chasm_vapor_xs.size()):
		var fg_mist := ColorRect.new()
		var vw := 920.0 + float((idx_v % 3) * 140)
		var vh := 185.0
		fg_mist.position = Vector2(float(chasm_vapor_xs[idx_v]), 585.0)
		fg_mist.size = Vector2(vw, vh)
		fg_mist.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var fm_mat := ShaderMaterial.new()
		fm_mat.shader = mist_sh
		fm_mat.set_shader_parameter("u_mist_color", Color(0.946, 0.934, 0.900, 0.40))
		fm_mat.set_shader_parameter("u_speed", 0.021)
		fm_mat.set_shader_parameter("u_density", 0.56)
		fm_mat.set_shader_parameter("u_scale", 3.6)
		fm_mat.set_shader_parameter("u_aspect", vw / vh)
		fm_mat.set_shader_parameter("u_edge_fade_x", 0.26)
		fg_mist.material = fm_mat
		parallax_l4.add_child(fg_mist)

	var petal_tex := load("res://assets/ch1_2d/plum_petal_single.png") as Texture2D
	for px in [1650.0, 6250.0, 11200.0, 16200.0]:
		var petals := CPUParticles2D.new()
		petals.texture = petal_tex
		petals.position = Vector2(px, -60.0)
		petals.amount = 10
		petals.lifetime = 7.4
		petals.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
		petals.emission_rect_extents = Vector2(1550.0, 30.0)
		petals.direction = Vector2(0.84, 0.52)
		petals.spread = 20.0
		petals.gravity = Vector2(5.5, 7.5)
		petals.initial_velocity_min = 34.0
		petals.initial_velocity_max = 58.0
		petals.angular_velocity_min = -42.0
		petals.angular_velocity_max = 42.0
		petals.scale_amount_min = 0.36
		petals.scale_amount_max = 0.62
		petals.color = Color(0.95, 0.90, 0.88, 0.56)
		parallax_l4.add_child(petals)


# ---------------------------------------------------------------------------
# Global Top-Layer Raw-Xuan Paper Unify (`CanvasLayer` layer=10, pure `blend_mul`, ZERO `hint_screen_texture`!)
# ---------------------------------------------------------------------------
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
	paper_unify_mat.set_shader_parameter("u_cam_zoom", ZOOM_NORMAL)
	paper_unify_mat.set_shader_parameter("u_strength", 0.072)
	prect.material = paper_unify_mat
	paper_unify_layer.add_child(prect)


# ---------------------------------------------------------------------------
# Classical Song Cinnabar Seal, Vertical Finale Calligraphy & 5-Second Minimal Onboarding Tutorial
# ---------------------------------------------------------------------------
func _build_classical_song_ui_layer() -> void:
	ui_layer = CanvasLayer.new()
	ui_layer.name = "SongCalligraphyOverlay"
	ui_layer.layer = 15
	add_child(ui_layer)

	section_seal_holder = Control.new()
	section_seal_holder.position = Vector2(28.0, 24.0)
	section_seal_holder.size = Vector2(260.0, 90.0)
	section_seal_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(section_seal_holder)

	section_seal_tex = TextureRect.new()
	section_seal_tex.texture = load("res://assets/ch1_2d/seal_1_1.png") as Texture2D
	section_seal_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	section_seal_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	section_seal_tex.size = Vector2(52.0, 52.0)
	section_seal_holder.add_child(section_seal_tex)

	section_title_label = Label.new()
	section_title_label.position = Vector2(64.0, 12.0)
	if callig_font != null:
		section_title_label.add_theme_font_override("font", callig_font)
	section_title_label.add_theme_font_size_override("font_size", 22)
	section_title_label.add_theme_color_override("font_color", Color(0.15, 0.17, 0.19, 0.88))
	section_seal_holder.add_child(section_title_label)

	tutorial_move_holder = Control.new()
	tutorial_move_holder.position = Vector2(440.0, 656.0)
	tutorial_move_holder.size = Vector2(400.0, 42.0)
	tutorial_move_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(tutorial_move_holder)

	var move_bg := TextureRect.new()
	move_bg.texture = _tex_prompt_vig
	move_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	move_bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	move_bg.modulate = Color(1.0, 1.0, 1.0, 0.56)
	tutorial_move_holder.add_child(move_bg)

	tutorial_move_label = Label.new()
	tutorial_move_label.text = "「A / D 移步 · 空格 轻跃」"
	tutorial_move_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tutorial_move_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tutorial_move_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if callig_font != null:
		tutorial_move_label.add_theme_font_override("font", callig_font)
	tutorial_move_label.add_theme_font_size_override("font_size", 19)
	tutorial_move_label.add_theme_color_override("font_color", Color(0.98, 0.95, 0.88, 0.94))
	tutorial_move_label.add_theme_color_override("font_outline_color", Color(0.08, 0.10, 0.11, 0.88))
	tutorial_move_label.add_theme_constant_override("outline_size", 4)
	tutorial_move_holder.add_child(tutorial_move_label)

	tutorial_sun_holder = Control.new()
	tutorial_sun_holder.position = Vector2(400.0, 174.0)
	tutorial_sun_holder.size = Vector2(480.0, 46.0)
	tutorial_sun_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tutorial_sun_holder.modulate.a = 0.0
	tutorial_sun_holder.visible = false
	ui_layer.add_child(tutorial_sun_holder)

	var sun_halo_bg := TextureRect.new()
	sun_halo_bg.texture = _tex_radial_glow
	sun_halo_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	sun_halo_bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sun_halo_bg.modulate = Color(0.968, 0.952, 0.912, 0.72)
	tutorial_sun_holder.add_child(sun_halo_bg)

	tutorial_sun_label = Label.new()
	tutorial_sun_label.text = "「拖曳日轮 或 Q / E 移影成路」"
	tutorial_sun_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tutorial_sun_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	tutorial_sun_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if callig_font != null:
		tutorial_sun_label.add_theme_font_override("font", callig_font)
	tutorial_sun_label.add_theme_font_size_override("font_size", 21)
	# Crisp readable pale pine-soot ink `#364449` (`alpha ~ 0.80`) + soft warm Xuan outer halo!
	tutorial_sun_label.add_theme_color_override("font_color", Color(0.212, 0.267, 0.286, 0.82))
	tutorial_sun_label.add_theme_color_override("font_outline_color", Color(0.968, 0.952, 0.912, 0.95))
	tutorial_sun_label.add_theme_constant_override("outline_size", 6)
	tutorial_sun_holder.add_child(tutorial_sun_label)

	# Top-Right Minimalist Classical Cinnabar Seal Counter (`隐墨 · 壹 / 肆`, fades in briefly on pickup then fades out!)
	ink_seal_hud_holder = Control.new()
	ink_seal_hud_holder.position = Vector2(1062.0, 26.0)
	ink_seal_hud_holder.size = Vector2(190.0, 46.0)
	ink_seal_hud_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ink_seal_hud_holder.modulate.a = 0.0
	ink_seal_hud_holder.visible = false
	ui_layer.add_child(ink_seal_hud_holder)

	var hud_seal_icon := TextureRect.new()
	hud_seal_icon.texture = load("res://assets/ch1_2d/seal_1_1.png") as Texture2D
	hud_seal_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	hud_seal_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	hud_seal_icon.position = Vector2(0.0, 7.0)
	hud_seal_icon.size = Vector2(30.0, 30.0)
	ink_seal_hud_holder.add_child(hud_seal_icon)

	ink_seal_hud_label = Label.new()
	ink_seal_hud_label.position = Vector2(38.0, 7.0)
	ink_seal_hud_label.size = Vector2(148.0, 32.0)
	if callig_font != null:
		ink_seal_hud_label.add_theme_font_override("font", callig_font)
	ink_seal_hud_label.add_theme_font_size_override("font_size", 20)
	ink_seal_hud_label.add_theme_color_override("font_color", Color(0.212, 0.267, 0.286, 0.88))
	ink_seal_hud_label.add_theme_color_override("font_outline_color", Color(0.965, 0.948, 0.908, 0.92))
	ink_seal_hud_label.add_theme_constant_override("outline_size", 4)
	ink_seal_hud_holder.add_child(ink_seal_hud_label)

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
# Phase D Real CC0 4-Stem `AudioStreamSynchronized` (`&"BGM"`) + 12 Natural CC0 SFX (`&"SFX"`)
# (100% ZERO legacy `assets/ch1_2d/sfx/*.wav` references in Ch.1!)
# ---------------------------------------------------------------------------
func _build_audio_atmosphere() -> void:
	bgm_sync_stream = AudioStreamSynchronized.new()
	bgm_sync_stream.stream_count = 4
	bgm_sync_stream.set_sync_stream(0, load("res://assets/ch1_2d/audio_cc0/stem_01_wind_ambient.ogg") as AudioStream)
	bgm_sync_stream.set_sync_stream(1, load("res://assets/ch1_2d/audio_cc0/stem_02_guqin_base.ogg") as AudioStream)
	bgm_sync_stream.set_sync_stream(2, load("res://assets/ch1_2d/audio_cc0/stem_03_stream_birds.ogg") as AudioStream)
	bgm_sync_stream.set_sync_stream(3, load("res://assets/ch1_2d/audio_cc0/stem_04_xiao_climax.ogg") as AudioStream)

	_stem_cur_lin = [1.0, 0.001, 0.001, 0.001]
	_stem_goal_lin = [1.0, 0.001, 0.001, 0.001]
	_stem_fade_dur = [1.5, 2.8, 2.8, 3.0]
	for idx_s in range(4):
		bgm_sync_stream.set_sync_stream_volume(idx_s, _lin_to_safe_db(_stem_cur_lin[idx_s]))

	bgm_player = AudioStreamPlayer.new()
	bgm_player.name = "Synchronized4StemSongBGM"
	bgm_player.stream = bgm_sync_stream
	bgm_player.bus = &"BGM"
	bgm_player.volume_db = 0.0
	add_child(bgm_player)
	bgm_player.play()

	# 12 Real Natural CC0 Interaction SFX (all routed to `&"SFX"`, `max_polyphony = 4`, subtle pitch variation!)
	sfx_stone_step_player = _make_randomized_sfx_player([
		"res://assets/ch1_2d/audio_cc0/sfx_step_stone_01.wav",
		"res://assets/ch1_2d/audio_cc0/sfx_step_stone_02.wav",
		"res://assets/ch1_2d/audio_cc0/sfx_step_stone_03.wav",
	], -9.5)
	sfx_ink_step_player = _make_randomized_sfx_player([
		"res://assets/ch1_2d/audio_cc0/sfx_step_ink_01.wav",
		"res://assets/ch1_2d/audio_cc0/sfx_step_ink_02.wav",
	], -8.5)
	sfx_lantern_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_lantern_place.wav", -4.5)
	sfx_bird_fly_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_bird_fly.wav", -5.5)
	sfx_bird_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_bird_chirp.wav", -5.5)
	sfx_shadow_dissolve_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_shadow_dissolve.wav", -6.5)
	sfx_era_shift_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_era_shift.wav", -5.0)
	sfx_seal_collect_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_seal_collect.wav", -4.5)
	sfx_chime_player = _make_sfx_player("res://assets/ch1_2d/audio_cc0/sfx_bridge_chime.wav", -5.5)


func _lin_to_safe_db(lin_val: float) -> float:
	# Guard against `linear_to_db(0.0) == -inf` per `godot-audio` skill!
	return clampf(linear_to_db(clampf(lin_val, 0.001, 1.0)), -60.0, 0.0)


func get_bgm_stem_volume_db(stem_idx: int) -> float:
	if bgm_sync_stream == null or stem_idx < 0 or stem_idx >= 4:
		return -60.0
	return bgm_sync_stream.get_sync_stream_volume(stem_idx)


func set_bgm_stem_target_db(stem_idx: int, target_db: float, fade_sec: float = 2.8, instant: bool = false) -> void:
	if stem_idx < 0 or stem_idx >= 4:
		return
	var lin_goal := clampf(db_to_linear(clampf(target_db, -60.0, 0.0)), 0.001, 1.0)
	_stem_goal_lin[stem_idx] = lin_goal
	_stem_fade_dur[stem_idx] = maxf(fade_sec, 0.1)
	if instant:
		_stem_cur_lin[stem_idx] = lin_goal
		if bgm_sync_stream != null:
			bgm_sync_stream.set_sync_stream_volume(stem_idx, _lin_to_safe_db(lin_goal))


func _make_sfx_player(path: String, vol_db: float) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.stream = load(path) as AudioStream
	p.bus = &"SFX"
	p.volume_db = vol_db
	p.max_polyphony = 4
	add_child(p)
	return p


func _make_randomized_sfx_player(paths: Array[String], vol_db: float) -> AudioStreamPlayer:
	var rnd := AudioStreamRandomizer.new()
	rnd.random_pitch = 1.06
	rnd.random_volume_offset_db = 1.2
	for idx_p in range(paths.size()):
		rnd.add_stream(idx_p, load(paths[idx_p]) as AudioStream)
	var p := AudioStreamPlayer.new()
	p.stream = rnd
	p.bus = &"SFX"
	p.volume_db = vol_db
	p.max_polyphony = 4
	add_child(p)
	return p


# ---------------------------------------------------------------------------
# Input (`Backspace` Reset Migration!), 60Hz Physics Loop & Display-Rate Smooth Camera/Sky Sync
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
				KEY_BACKSPACE:
					# Spec Sec 5: Reset section migrated from KEY_R -> KEY_BACKSPACE (0 soft-locks!)
					jump_to_section(current_section_idx)
				KEY_R:
					if bird_rescued:
						command_spirit_bird_at(get_global_mouse_position(), ke.shift_pressed)
				KEY_TAB:
					if has_mountain_mirror:
						trigger_taohuayuan_3d_unfold()
						return

	if not controls_enabled:
		return

	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			set_sun_angle(sun_angle_deg - 4.5, true)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			set_sun_angle(sun_angle_deg + 4.5, true)
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			if bird_rescued:
				command_spirit_bird_at(get_global_mouse_position(), false)
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				if mb.position.y < VIEW_H * 0.48:
					_dragging_sun = true
					_star_arc_hold_timer = 0.12
			else:
				_dragging_sun = false
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _dragging_sun:
			set_sun_angle(sun_angle_deg + mm.relative.x * 0.22, true)


func _physics_process(delta: float) -> void:
	if in_3d_taohuayuan_mode:
		return
	if traveler != null:
		_prev_traveler_phys_pos = traveler.global_position

	var c12_l := shadow_engine.get_caster("c12_left_slender_pine")
	if c12_l != null and pine_1_2_left_branch_pivot != null:
		c12_l.branch_bend_ratio = clampf(pine_1_2_left_branch_pivot.rotation_degrees / 18.0, 0.0, 1.15)
	var c12_r := shadow_engine.get_caster("c12_right_slender_pine")
	if c12_r != null and pine_1_2_right_branch_pivot != null:
		c12_r.branch_bend_ratio = clampf(absf(pine_1_2_right_branch_pivot.rotation_degrees) / 18.0, 0.0, 1.15)
	var c12_h := shadow_engine.get_caster("c12_hidden_shoal_pine")
	if c12_h != null and pine_1_2_hidden_branch_pivot != null:
		c12_h.branch_bend_ratio = clampf(absf(pine_1_2_hidden_branch_pivot.rotation_degrees) / 18.0, 0.0, 1.15)

	if controls_enabled:
		_handle_continuous_controls(delta)
		_process_traveler_movement(delta)

	_update_spirit_bird(delta)
	_sync_lantern_dissolve_and_point_lights(delta)
	_update_1_4_dual_time_system(delta, false)
	shadow_engine.update_all_shadows(delta)
	_check_dissolve_vapor_feedback(delta)
	_check_automatic_triggers(delta)
	_update_character_painting_integration(delta)
	_update_ripples_and_ambience(delta)
	_update_magnetic_bird_snap_ring()
	_update_contextual_prompt()
	_update_minimal_onboarding_tutorial(delta)


func _process(delta: float) -> void:
	_poll_taohuayuan_3d_async_preload()
	if in_3d_taohuayuan_mode:
		return
	_update_synchronized_stems_and_bloom(delta)
	_update_star_arc_reveal_envelope(delta)
	_update_camera_and_sky(delta)


func _update_star_arc_reveal_envelope(delta: float) -> void:
	var dt := clampf(delta, 0.0, 0.1)
	if _dragging_sun:
		_star_arc_hold_timer = 0.10
	if _star_arc_hold_timer > 0.0:
		_star_arc_hold_timer = maxf(0.0, _star_arc_hold_timer - dt)
		_star_arc_reveal_cur = lerpf(_star_arc_reveal_cur, 1.0, 1.0 - exp(-12.0 * dt))
	else:
		# Smooth 1.2-second fade back to delicate idle shimmer after releasing sun drag or Q/E!
		_star_arc_reveal_cur = move_toward(_star_arc_reveal_cur, 0.0, dt / 1.2)


func _trigger_landing_squash(impact_vy: float) -> void:
	if _squash_tween != null and _squash_tween.is_valid():
		_squash_tween.kill()
	var intensity := clampf((impact_vy - 120.0) / 380.0, 0.25, 1.0)
	_landing_squash = Vector2(1.0 + 0.16 * intensity, 1.0 - 0.15 * intensity)
	_squash_tween = create_tween().set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_squash_tween.tween_property(self, "_landing_squash", Vector2.ONE, 0.18)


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

	var on_flr := traveler.is_on_floor()
	var on_ink_sh := is_traveler_on_ink_shadow()
	var fn := traveler.get_floor_normal() if on_flr else Vector2.UP
	var slope_ang := atan2(fn.x, -fn.y)
	var target_shadow_sink := (3.2 + absf(slope_ang) * 1.4) if on_ink_sh else (absf(slope_ang) * 1.2)
	var base_sp_y := -210.0 * TRAVELER_SCALE + 2.4

	var smooth_sink_t := 1.0 - exp(-16.0 * delta)
	var cur_base_y := traveler_sprite.position.y - _gait_bob_y
	cur_base_y = lerpf(cur_base_y, base_sp_y + target_shadow_sink, smooth_sink_t)
	var cur_sink := cur_base_y - base_sp_y

	var sp_h_world := TRAVELER_CELL_CHAR_H * TRAVELER_SCALE
	var squash_dy := (1.0 - _landing_squash.y) * sp_h_world * 0.45
	traveler_sprite.scale = Vector2(TRAVELER_SCALE * _landing_squash.x, TRAVELER_SCALE * _landing_squash.y)
	traveler_sprite.position.y = cur_base_y + _gait_bob_y + squash_dy

	if traveler_foot_wash != null:
		traveler_foot_wash.visible = on_flr
		traveler_foot_wash.position.y = 1.8 + cur_sink
		traveler_foot_wash.rotation = lerpf(traveler_foot_wash.rotation, slope_ang, 1.0 - exp(-14.0 * delta))

	var accel_x := (traveler.velocity.x - _prev_vel_x) / maxf(delta, 0.001)
	_prev_vel_x = traveler.velocity.x
	var vel_norm := clampf(traveler.velocity.x / MOVE_SPEED, -1.0, 1.0)
	var accel_impulse := clampf(accel_x / MOVE_ACCEL, -1.0, 1.0) * deg_to_rad(2.6)
	var target_motion_lean := vel_norm * deg_to_rad(3.2) + accel_impulse
	_motion_lean_rad = lerpf(_motion_lean_rad, target_motion_lean, 1.0 - exp(-11.0 * delta))

	var slope_lean := 0.0
	if on_flr:
		if (f_sign > 0.0 and slope_ang < -0.12) or (f_sign < 0.0 and slope_ang > 0.12):
			slope_lean = f_sign * deg_to_rad(5.5) * clampf(absf(slope_ang) / 0.52, 0.35, 1.05)
		else:
			slope_lean = clampf(slope_ang * 0.16, -0.06, 0.06)
	traveler_sprite.rotation = lerpf(traveler_sprite.rotation, slope_lean + _motion_lean_rad, 1.0 - exp(-13.0 * delta))

	if traveler_cast_shadow != null:
		traveler_cast_shadow.visible = on_flr
		traveler_cast_shadow.texture = traveler_sprite.texture
		traveler_cast_shadow.frame = traveler_sprite.frame
		traveler_cast_shadow.flip_h = traveler_sprite.flip_h
		var skew_val := clampf(cos(s_rad) / maxf(0.32, sin(s_rad)) * 0.42, -0.78, 0.78)
		if carrying_lantern:
			skew_val = -f_sign * 0.52
		traveler_cast_shadow.skew = lerpf(traveler_cast_shadow.skew, skew_val, 1.0 - exp(-10.0 * delta))
		traveler_cast_shadow.rotation = traveler_foot_wash.rotation * 0.65
		traveler_cast_shadow.scale = Vector2(TRAVELER_SCALE, TRAVELER_SCALE * 0.50)
		traveler_cast_shadow.position = Vector2(skew_val * 13.5, -13.0 + cur_sink + absf(slope_ang) * 2.2)
		if traveler_cast_shadow_mat != null:
			traveler_cast_shadow_mat.set_shader_parameter("u_is_lantern_cast", 0.55 if carrying_lantern else 0.0)


func _handle_continuous_controls(delta: float) -> void:
	var dial := 0.0
	if Input.is_key_pressed(KEY_Q):
		dial -= 1.0
	if Input.is_key_pressed(KEY_E):
		dial += 1.0
	if absf(dial) > 0.01:
		set_sun_angle(sun_angle_deg + dial * 56.0 * delta, true)

	var f_now := Input.is_key_pressed(KEY_F)
	if f_now and not _interact_prev_pressed:
		try_context_interact()
	_interact_prev_pressed = f_now


func _process_traveler_movement(delta: float) -> void:
	var move_dir := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move_dir -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move_dir += 1.0

	var on_floor := traveler.is_on_floor()
	if on_floor:
		_coyote_timer = COYOTE_TIME_SEC
		_record_safe_ground()
	else:
		_coyote_timer = maxf(0.0, _coyote_timer - delta)
		traveler.velocity.y += GRAVITY * delta

	var jump_now := Input.is_key_pressed(KEY_SPACE) or Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP)
	if jump_now and not _jump_prev_pressed:
		_jump_buffer_timer = JUMP_BUFFER_SEC
	else:
		_jump_buffer_timer = maxf(0.0, _jump_buffer_timer - delta)
	_jump_prev_pressed = jump_now

	if _jump_buffer_timer > 0.0 and _coyote_timer > 0.0:
		traveler.velocity.y = JUMP_VELOCITY
		_jump_buffer_timer = 0.0
		_coyote_timer = 0.0

	traveler.velocity.x = move_toward(traveler.velocity.x, move_dir * MOVE_SPEED, MOVE_ACCEL * delta)
	_pre_land_vy = traveler.velocity.y
	var prev_x := traveler.global_position.x
	traveler.move_and_slide()
	var moved_dx := absf(traveler.global_position.x - prev_x)

	var now_on_floor := traveler.is_on_floor()
	if now_on_floor and not _was_on_floor and _pre_land_vy > 135.0:
		_trigger_landing_squash(_pre_land_vy)
		_spawn_ink_ripple(traveler.global_position, false, 0.75)
	_was_on_floor = now_on_floor

	if traveler.global_position.y > 765.0:
		traveler.global_position = _last_safe_pos + Vector2(0.0, -4.0)
		_prev_traveler_phys_pos = traveler.global_position
		traveler.velocity = Vector2.ZERO
		_coyote_timer = 0.0
		_jump_buffer_timer = 0.0
		traveler.reset_physics_interpolation()
		_spawn_ink_ripple(traveler.global_position, true)

	_animate_traveler_sprite(delta, move_dir, moved_dx)


func _animate_traveler_sprite(delta: float, move_dir: float, moved_dx: float) -> void:
	if absf(move_dir) > 0.05:
		_facing_right = move_dir > 0.0
	traveler_sprite.flip_h = not _facing_right
	traveler_warm_glow.position.x = 15.5 if _facing_right else -15.5

	if not traveler.is_on_floor():
		_gait_bob_y = lerpf(_gait_bob_y, 0.0, 1.0 - exp(-14.0 * delta))
		if traveler.velocity.y < -150.0:
			traveler_sprite.frame = 25
		elif absf(traveler.velocity.y) <= 150.0:
			traveler_sprite.frame = 26
		else:
			traveler_sprite.frame = 27
		return

	if absf(traveler.velocity.x) > 12.0 and moved_dx > 0.04:
		var prev_cycle := _walk_cycle_px
		_walk_cycle_px = fmod(_walk_cycle_px + moved_dx * (16.0 / WALK_CYCLE_STRIDE_PX), 16.0)
		var cur_frame := int(_walk_cycle_px)
		traveler_sprite.frame = cur_frame

		var two_step_phase := (_walk_cycle_px / 8.0) * PI
		_gait_bob_y = -absf(sin(two_step_phase)) * 1.35

		var wrapped := _walk_cycle_px < prev_cycle
		var hit_step_a := wrapped or (prev_cycle < 0.5 and _walk_cycle_px >= 0.5)
		var hit_step_b := (prev_cycle < 8.0 and _walk_cycle_px >= 8.0)
		if (hit_step_a or hit_step_b) and cur_frame != _prev_walk_frame:
			var on_ink := is_traveler_on_ink_shadow()
			var step_off_x := 4.5 if _facing_right else -4.5
			if on_ink:
				_spawn_ink_ripple(traveler.global_position + Vector2(step_off_x, 0.0), false, 1.0)
				if sfx_ink_step_player != null:
					sfx_ink_step_player.pitch_scale = randf_range(0.95, 1.05)
					sfx_ink_step_player.play()
			else:
				_spawn_ink_ripple(traveler.global_position + Vector2(step_off_x, 0.0), false, 0.45)
				if sfx_stone_step_player != null:
					sfx_stone_step_player.pitch_scale = randf_range(0.96, 1.05)
					sfx_stone_step_player.play()
		_prev_walk_frame = cur_frame
	else:
		_gait_bob_y = lerpf(_gait_bob_y, 0.0, 1.0 - exp(-12.0 * delta))
		_idle_time += delta
		traveler_sprite.frame = 16 + (int(_idle_time * 5.2) % 8)


func _record_safe_ground() -> void:
	var on_solid_terrain := false
	for i in range(traveler.get_slide_collision_count()):
		var kc := traveler.get_slide_collision(i)
		if kc.get_collider() == terrain_body:
			on_solid_terrain = true
			break
	if not on_solid_terrain:
		return

	var pos := traveler.global_position
	var sp := get_world_2d().direct_space_state
	var q_left := PhysicsRayQueryParameters2D.create(
		Vector2(pos.x - SAFE_EDGE_RETREAT_PX, pos.y - 26.0),
		Vector2(pos.x - SAFE_EDGE_RETREAT_PX, pos.y + 34.0),
		1
	)
	var q_right := PhysicsRayQueryParameters2D.create(
		Vector2(pos.x + SAFE_EDGE_RETREAT_PX, pos.y - 26.0),
		Vector2(pos.x + SAFE_EDGE_RETREAT_PX, pos.y + 34.0),
		1
	)
	var hit_l := sp.intersect_ray(q_left)
	var hit_r := sp.intersect_ray(q_right)

	if not hit_l.is_empty() and not hit_r.is_empty():
		_last_safe_pos = pos
	elif not hit_l.is_empty():
		_last_safe_pos = hit_l["position"] as Vector2
	elif not hit_r.is_empty():
		_last_safe_pos = hit_r["position"] as Vector2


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
# Phase B Full-Freedom Lantern (`F`), Spirit Bird (`R`/Right-Click/`Shift+R`), Strong-Light Dissolve & Hidden Ink Seals
# ---------------------------------------------------------------------------
func set_sun_angle(deg: float, trigger_star_arc: bool = false) -> void:
	var prev := sun_angle_deg
	sun_angle_deg = clampf(deg, 12.0, 168.0)
	if trigger_star_arc and absf(sun_angle_deg - prev) > 0.001:
		_star_arc_hold_timer = 0.12
	shadow_engine.sun_angle_deg = sun_angle_deg
	_update_sky_sun_shader()


func get_active_lantern_world_pos() -> Vector2:
	match lantern_state:
		"held":
			var f_sign := 1.0 if _facing_right else -1.0
			return traveler.global_position + Vector2(15.5 * f_sign, -28.0)
		"ground":
			return _placed_lantern_pos
		"hook_1_3b":
			return Ch1LevelLayout.HOOK_1_3B_POS
		"bird", "bird_returning":
			return spirit_bird.global_position + Vector2(0.0, 14.0)
		_:
			return Vector2(-99999.0, -99999.0)


func _sync_lantern_dissolve_and_point_lights(_delta: float = 0.016) -> void:
	carrying_lantern = (lantern_state == "held")
	lantern_placed_1_3 = (lantern_state == "hook_1_3b")

	if world_lantern_node != null:
		var show_world_lamp := lantern_state in ["ground", "hook_1_3b", "bird", "bird_returning"]
		world_lantern_node.visible = show_world_lamp
		if show_world_lamp:
			world_lantern_node.global_position = get_active_lantern_world_pos()
			if world_lantern_ground_shadow != null:
				world_lantern_ground_shadow.visible = (lantern_state == "ground")
			var in_1_4_zone := (world_lantern_node.global_position.x >= Ch1LevelLayout.SEC_3_END_X)
			if world_lantern_dissolve_ring != null:
				world_lantern_dissolve_ring.visible = (not in_1_4_zone) and (lantern_state in ["ground", "hook_1_3b", "bird"])
				var pulse := 0.20 + 0.08 * sin(Time.get_ticks_msec() * 0.0032)
				world_lantern_dissolve_ring.modulate.a = pulse

	if shadow_engine != null:
		var is_lit := has_lantern_unlocked and (lantern_state != "locked")
		shadow_engine.dissolve_light_active = is_lit
		if is_lit:
			shadow_engine.dissolve_light_pos = get_active_lantern_world_pos()
			shadow_engine.dissolve_light_radius = R_DISSOLVE_HELD if lantern_state == "held" else R_DISSOLVE_PLACED
		else:
			shadow_engine.dissolve_light_pos = Vector2(-99999.0, -99999.0)

		shadow_engine.lantern_active_on_stand = (lantern_state == "hook_1_3b")
		if lantern_state == "hook_1_3b":
			shadow_engine.lantern_stand_world_pos = Ch1LevelLayout.HOOK_1_3B_POS
			shadow_engine.lantern_stand_depth_z = 2.0

		shadow_engine.free_ground_lantern_active = (lantern_state in ["ground", "bird"])
		if shadow_engine.free_ground_lantern_active:
			shadow_engine.free_ground_lantern_pos = get_active_lantern_world_pos()


func _check_dissolve_vapor_feedback(delta: float) -> void:
	if _dissolve_vapor_cooldown > 0.0:
		_dissolve_vapor_cooldown = maxf(0.0, _dissolve_vapor_cooldown - delta)
		return
	if lantern_state != "held" or shadow_engine == null:
		return
	# When traveler carries lit lantern onto/into a sunlight shadow bridge (`1-3a` etc.), emit warm-white vapor smoke!
	var c13a := shadow_engine.get_caster("c13a_low_bridge_pine")
	if c13a != null and c13a.last_dissolved_by_light and absf(traveler.global_position.x - 8780.0) < 165.0:
		_dissolve_vapor_cooldown = 0.68
		_spawn_dissolve_vapor_puff(get_active_lantern_world_pos() + Vector2(18.0, 22.0))
		if sfx_shadow_dissolve_player != null:
			sfx_shadow_dissolve_player.pitch_scale = randf_range(0.96, 1.06)
			sfx_shadow_dissolve_player.play()


func _spawn_dissolve_vapor_puff(world_pt: Vector2) -> void:
	if ripple_root == null:
		return
	for i in range(5):
		var vsp := Sprite2D.new()
		vsp.texture = _tex_radial_glow
		vsp.position = world_pt + Vector2(randf_range(-24.0, 32.0), randf_range(-8.0, 14.0))
		var sc := randf_range(0.32, 0.56)
		vsp.scale = Vector2(sc, sc * 0.72)
		vsp.modulate = Color(0.98, 0.88, 0.76, 0.58)
		vsp.set_meta("is_vapor_puff", true)
		ripple_root.add_child(vsp)


func try_context_interact() -> String:
	var p := traveler.global_position

	# 1. Rescue trapped Spirit Bird in `1-2a`
	if not bird_rescued and p.distance_to(Ch1LevelLayout.BIRD_TRAPPED_POS + Vector2(0.0, 12.0)) < 115.0:
		_rescue_spirit_bird()
		return "rescued_bird"

	# 2. Pick up Finale `观山古镜` in `1-4`
	if not has_mountain_mirror and p.distance_to(Ch1LevelLayout.MIRROR_WORLD_POS) < 118.0:
		_pickup_ancient_mountain_mirror()
		return "picked_up_mountain_mirror"

	# 3. First pickup of Cinnabar Lantern in `1-3` Low Pavilion
	if not has_lantern_unlocked and p.distance_to(Ch1LevelLayout.LOW_PAVILION_POS) < 120.0:
		_pickup_low_pavilion_lantern()
		return "picked_up_lantern"

	# 4. If not currently holding lantern, pick it up if nearby on ground or on natural hook (`<= 95 px`)!
	if has_lantern_unlocked and lantern_state in ["ground", "hook_1_3b"]:
		var lpos := get_active_lantern_world_pos()
		var near_hook := (lantern_state == "hook_1_3b") and (p.distance_to(Ch1LevelLayout.HOOK_1_3B_STAND_POS) <= 78.0 or p.distance_to(lpos) <= 95.0)
		if near_hook or p.distance_to(lpos) <= 95.0:
			lantern_state = "held"
			_sync_all_puzzle_visuals()
			shadow_engine.update_all_shadows(0.016)
			if sfx_lantern_player != null:
				sfx_lantern_player.play()
			return "picked_up_placed_lantern"

	# 5. If holding Cinnabar Lantern (`lantern_state == "held"`):
	#    - Soft-magnetic hang on `1-3b` Natural Stone/Bough Hook (`<= 44 px` horizontal / `<= 58 px` from stand spot)!
	#    - Otherwise freely set down on any gentle solid ground in front of traveler's feet!
	if has_lantern_unlocked and lantern_state == "held":
		if absf(p.x - Ch1LevelLayout.HOOK_1_3B_POS.x) <= HOOK_MAGNET_SNAP_PX and absf(p.y - Ch1LevelLayout.HOOK_1_3B_STAND_POS.y) <= 46.0:
			lantern_state = "hook_1_3b"
			_sync_all_puzzle_visuals()
			shadow_engine.update_all_shadows(0.016)
			if sfx_lantern_player != null:
				sfx_lantern_player.play()
			return "hung_lantern_on_hook_1_3b"

		if traveler.is_on_floor() and not is_traveler_on_ink_shadow():
			var fn := traveler.get_floor_normal()
			var slope_deg := rad_to_deg(absf(atan2(fn.x, -fn.y)))
			if slope_deg <= 34.0:
				var f_sign := 1.0 if _facing_right else -1.0
				var probe_x := p.x + f_sign * 16.0
				var sp := get_world_2d().direct_space_state
				var rq := PhysicsRayQueryParameters2D.create(Vector2(probe_x, p.y - 24.0), Vector2(probe_x, p.y + 32.0), 1)
				var hit := sp.intersect_ray(rq)
				var ground_pt := (hit["position"] as Vector2) if not hit.is_empty() else p
				_placed_lantern_pos = ground_pt + Vector2(0.0, -14.0)
				lantern_state = "ground"
				_sync_all_puzzle_visuals()
				shadow_engine.update_all_shadows(0.016)
				_spawn_ink_ripple(ground_pt, false, 0.8)
				if sfx_lantern_player != null:
					sfx_lantern_player.play()
				return "placed_lantern_on_ground"

	return ""


func get_magnetic_bird_anchors() -> Array[Dictionary]:
	var anchors: Array[Dictionary] = []
	if pine_1_2_hidden_branch_pivot != null:
		var t_sh := pine_1_2_hidden_branch_pivot.get_node("BirdPerchTip") as Marker2D
		anchors.append({"kind": "shoal_hidden_branch", "pos": t_sh.global_position})
	if pine_1_2_left_branch_pivot != null:
		var t_l := pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D
		anchors.append({"kind": "left_pine", "pos": t_l.global_position})
	if pine_1_2_right_branch_pivot != null:
		var t_r := pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D
		anchors.append({"kind": "right_pine", "pos": t_r.global_position})
	if has_lantern_unlocked and lantern_state in ["ground", "hook_1_3b"]:
		anchors.append({"kind": "pickup_lantern", "pos": get_active_lantern_world_pos()})
	anchors.append({"kind": "pavilion_hover_1_3b", "pos": Ch1LevelLayout.HIGH_PAVILION_HOVER_POS})
	anchors.append({"kind": "gate_hover_1_4", "pos": Ch1LevelLayout.GATE_1_4_HOVER_POS})
	return anchors


func _find_nearest_magnetic_bird_anchor(world_pt: Vector2, snap_radius: float = BIRD_MAGNET_SNAP_PX) -> Dictionary:
	var best := {}
	var best_d := snap_radius
	for a in get_magnetic_bird_anchors():
		var apos := a["pos"] as Vector2
		var d := world_pt.distance_to(apos)
		if d <= best_d:
			best_d = d
			best = a
	return best


func _update_magnetic_bird_snap_ring() -> void:
	if bird_snap_ring_node == null:
		return
	if not controls_enabled or not bird_rescued or in_3d_taohuayuan_mode:
		bird_snap_ring_node.visible = false
		return
	var mpos := get_global_mouse_position()
	var hit := _find_nearest_magnetic_bird_anchor(mpos, BIRD_MAGNET_SNAP_PX)
	if hit.is_empty():
		bird_snap_ring_node.visible = false
	else:
		bird_snap_ring_node.visible = true
		bird_snap_ring_node.global_position = hit["pos"] as Vector2
		var s := 1.0 + 0.08 * sin(Time.get_ticks_msec() * 0.006)
		bird_snap_ring_node.scale = Vector2(s, s)


func _sanitize_bird_hover_point(raw_target: Vector2) -> Vector2:
	var origin := traveler.global_position + Vector2(0.0, -28.0)
	var offset := raw_target - origin
	if offset.length() > MAX_BIRD_CMD_RADIUS:
		raw_target = origin + offset.normalized() * MAX_BIRD_CMD_RADIUS
	# Push hover point safely above any solid `terrain_body` cliff/slope so the Spirit Bird never clips inside rock!
	var sp := get_world_2d().direct_space_state
	var pq := PhysicsPointQueryParameters2D.new()
	pq.position = raw_target
	pq.collision_mask = 1
	if not sp.intersect_point(pq, 1).is_empty():
		var rq := PhysicsRayQueryParameters2D.create(Vector2(raw_target.x, raw_target.y - 260.0), raw_target + Vector2(0.0, 20.0), 1)
		var hit := sp.intersect_ray(rq)
		if not hit.is_empty():
			raw_target.y = (hit["position"] as Vector2).y - 34.0
	return raw_target


func command_spirit_bird_at(world_target: Vector2, force_recall: bool = false) -> String:
	if not bird_rescued:
		return ""
	var p := traveler.global_position

	# 1. Explicit `Shift+R` One-Key Recall always recalls immediately
	if force_recall:
		return _recall_bird_and_lantern_with_flight()

	# 2. Check soft-magnetic anchor snap (`<= 48 px`) BEFORE generic near-body recall so clicking a nearby gate/branch anchor always dispatches!
	var snapped := _find_nearest_magnetic_bird_anchor(world_target, BIRD_MAGNET_SNAP_PX)
	if snapped.is_empty() and world_target.distance_to(p + Vector2(0.0, -24.0)) <= BIRD_RECALL_NEAR_PX:
		return _recall_bird_and_lantern_with_flight()
	var anchor_kind := String(snapped.get("kind", ""))
	var dest := (snapped["pos"] as Vector2) if not snapped.is_empty() else _sanitize_bird_hover_point(world_target)

	# 3. Pine branch bending (`1-2b` left/right slender pines & `1-2a` hidden shoal soft branch)
	if anchor_kind in ["left_pine", "right_pine", "shoal_hidden_branch"]:
		if lantern_state == "bird":
			# Place lantern safely at traveler's hand before perching on flexible pine tip
			lantern_state = "held"
			_sync_all_puzzle_visuals()
		_set_bird_perch_on_slender_pine(anchor_kind)
		return anchor_kind

	# 4. Clicking directly on a placed ground/hook lantern fetches it back to the traveler's hand!
	if anchor_kind == "pickup_lantern":
		return _recall_bird_and_lantern_with_flight()

	# 5. Free-air or Pavilion/Gate Hover Command (supports Spirit Bird Lantern Ferrying!)
	_release_any_bent_branches()
	bird_location = "hover"
	_bird_hover_pos = dest

	if sfx_bird_player != null:
		sfx_bird_player.play()

	if has_lantern_unlocked and lantern_state == "held":
		# Bird swoops to traveler's hand, takes Cinnabar Lantern in beak, and flies to `dest`!
		var hand_pt := get_active_lantern_world_pos()
		spirit_bird.global_position = p + _get_shoulder_bird_offset()
		lantern_state = "bird"
		_sync_all_puzzle_visuals()
		_fly_bird_waypoints([hand_pt, dest], [0.14, clampf(hand_pt.distance_to(dest) / 720.0, 0.34, 0.68)])
		return "bird_ferry_from_hand"
	elif has_lantern_unlocked and lantern_state in ["ground", "hook_1_3b"]:
		# Bird flies first to the ground/hook lantern, plucks it into its beak, then flies to `dest`!
		var lamp_pt := get_active_lantern_world_pos()
		if _bird_flight_tween != null and _bird_flight_tween.is_valid():
			_bird_flight_tween.kill()
		_bird_is_flying = true
		spirit_bird_sprite.flip_h = (lamp_pt.x < spirit_bird.global_position.x)
		var d1 := clampf(spirit_bird.global_position.distance_to(lamp_pt) / 760.0, 0.24, 0.52)
		var d2 := clampf(lamp_pt.distance_to(dest) / 760.0, 0.32, 0.68)
		_bird_flight_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		_bird_flight_tween.tween_property(spirit_bird, "global_position", lamp_pt + Vector2(0.0, -14.0), d1)
		_bird_flight_tween.tween_callback(func() -> void:
			lantern_state = "bird"
			_sync_all_puzzle_visuals()
			spirit_bird_sprite.flip_h = (dest.x < spirit_bird.global_position.x)
			if sfx_lantern_player != null:
				sfx_lantern_player.play()
		)
		_bird_flight_tween.tween_property(spirit_bird, "global_position", dest, d2)
		_bird_flight_tween.tween_callback(func() -> void:
			_bird_is_flying = false
		)
		return "bird_ferry_from_placed"
	elif has_lantern_unlocked and lantern_state == "bird":
		var d_move := clampf(spirit_bird.global_position.distance_to(dest) / 760.0, 0.24, 0.62)
		_fly_bird_to(dest, d_move)
		return "bird_relocate_lantern"
	else:
		_fly_bird_to(dest, clampf(spirit_bird.global_position.distance_to(dest) / 760.0, 0.25, 0.58))
		return "bird_hover_free"


func _recall_bird_and_lantern_with_flight() -> String:
	_release_any_bent_branches()
	if sfx_bird_player != null:
		sfx_bird_player.play()

	# Case A: Bird is already holding lantern in mid-air -> fly visibly to traveler's front and hand it over!
	if has_lantern_unlocked and lantern_state in ["bird", "bird_returning"]:
		lantern_state = "bird_returning"
		bird_location = "shoulder"
		if _bird_flight_tween != null and _bird_flight_tween.is_valid():
			_bird_flight_tween.kill()
		_bird_is_flying = true
		var hand_dest := traveler.global_position + Vector2(14.0 if _facing_right else -14.0, -32.0)
		spirit_bird_sprite.flip_h = (hand_dest.x < spirit_bird.global_position.x)
		var dur := clampf(spirit_bird.global_position.distance_to(hand_dest) / 760.0, 0.24, 0.56)
		_bird_flight_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		_bird_flight_tween.tween_property(spirit_bird, "global_position", hand_dest, dur)
		_bird_flight_tween.tween_callback(func() -> void:
			_bird_is_flying = false
			lantern_state = "held"
			_sync_all_puzzle_visuals()
			shadow_engine.update_all_shadows(0.016)
			if sfx_lantern_player != null:
				sfx_lantern_player.play()
		)
		return "recalled_bird_with_lantern"

	# Case B: Lantern was left on ground/hook within range (`<= 980 px`) -> Bird flies back, scoops it up, and delivers it to traveler!
	if has_lantern_unlocked and lantern_state in ["ground", "hook_1_3b"]:
		var lamp_pt := get_active_lantern_world_pos()
		if lamp_pt.distance_to(traveler.global_position) <= 980.0:
			bird_location = "shoulder"
			if _bird_flight_tween != null and _bird_flight_tween.is_valid():
				_bird_flight_tween.kill()
			_bird_is_flying = true
			spirit_bird_sprite.flip_h = (lamp_pt.x < spirit_bird.global_position.x)
			var d1 := clampf(spirit_bird.global_position.distance_to(lamp_pt) / 780.0, 0.22, 0.50)
			var hand_dest := traveler.global_position + Vector2(14.0 if _facing_right else -14.0, -32.0)
			var d2 := clampf(lamp_pt.distance_to(hand_dest) / 780.0, 0.28, 0.58)
			_bird_flight_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
			_bird_flight_tween.tween_property(spirit_bird, "global_position", lamp_pt + Vector2(0.0, -14.0), d1)
			_bird_flight_tween.tween_callback(func() -> void:
				lantern_state = "bird_returning"
				_sync_all_puzzle_visuals()
				spirit_bird_sprite.flip_h = (traveler.global_position.x < spirit_bird.global_position.x)
			)
			_bird_flight_tween.tween_property(spirit_bird, "global_position", hand_dest, d2)
			_bird_flight_tween.tween_callback(func() -> void:
				_bird_is_flying = false
				lantern_state = "held"
				_sync_all_puzzle_visuals()
				shadow_engine.update_all_shadows(0.016)
				if sfx_lantern_player != null:
					sfx_lantern_player.play()
			)
			return "fetched_placed_lantern_to_hand"

	_set_bird_perch_on_slender_pine("shoulder")
	return "shoulder"


func _fly_bird_waypoints(pts: Array[Vector2], durs: Array[float]) -> void:
	if _bird_flight_tween != null and _bird_flight_tween.is_valid():
		_bird_flight_tween.kill()
	_bird_is_flying = true
	if sfx_bird_fly_player != null:
		sfx_bird_fly_player.pitch_scale = randf_range(0.95, 1.06)
		sfx_bird_fly_player.play()
	_bird_flight_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	for i in range(pts.size()):
		var dst := pts[i]
		var dur := durs[i] if i < durs.size() else 0.35
		_bird_flight_tween.tween_callback(func() -> void:
			spirit_bird_sprite.flip_h = (dst.x < spirit_bird.global_position.x)
		)
		_bird_flight_tween.tween_property(spirit_bird, "global_position", dst, dur)
	_bird_flight_tween.tween_callback(func() -> void:
		_bird_is_flying = false
	)


func try_command_spirit_bird(explicit_target: String = "") -> String:
	if not bird_rescued:
		return ""
	match explicit_target:
		"left_pine", "right_pine", "shoal_hidden_branch":
			_set_bird_perch_on_slender_pine(explicit_target)
			return explicit_target
		"shoulder", "recall":
			return _recall_bird_and_lantern_with_flight()
		"pavilion_hover_1_3b":
			return command_spirit_bird_at(Ch1LevelLayout.HIGH_PAVILION_HOVER_POS, false)
	return command_spirit_bird_at(get_global_mouse_position(), false)


func _get_shoulder_bird_offset() -> Vector2:
	return Vector2(-9.2 if _facing_right else 9.2, -50.2 + sin(_bird_anim_t * 3.4) * 0.9)


func _rescue_spirit_bird() -> void:
	bird_rescued = true
	bird_location = "shoulder"
	if niche_vines_node != null:
		niche_vines_node.visible = false
	for _i in range(6):
		_spawn_ink_ripple(Ch1LevelLayout.BIRD_TRAPPED_POS + Vector2(randf_range(-24.0, 24.0), randf_range(-16.0, 16.0)), true)
	if sfx_bird_player != null:
		sfx_bird_player.pitch_scale = randf_range(0.96, 1.05)
		sfx_bird_player.play()
	# Phase D Milestone 2A: Rescuing the Spirit Bird fades in Track 2 (`stem_03_stream_birds.ogg`) over 2.8s!
	set_bgm_stem_target_db(2, 0.0, 2.8, false)
	_fly_bird_to(traveler.global_position + _get_shoulder_bird_offset(), 0.52)


func _release_any_bent_branches() -> void:
	for cid in ["c12_left_slender_pine", "c12_right_slender_pine", "c12_hidden_shoal_pine"]:
		var c := shadow_engine.get_caster(cid)
		if c != null:
			c.branch_bent = false
	if _pine_1_2_tween != null and _pine_1_2_tween.is_valid():
		_pine_1_2_tween.kill()
	_pine_1_2_tween = create_tween().set_parallel(true).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if pine_1_2_left_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_left_branch_pivot, "rotation_degrees", 0.0, 0.34)
	if pine_1_2_right_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_right_branch_pivot, "rotation_degrees", 0.0, 0.34)
	if pine_1_2_hidden_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_hidden_branch_pivot, "rotation_degrees", 0.0, 0.34)


func _set_bird_perch_on_slender_pine(target_loc: String) -> void:
	bird_location = target_loc
	var c_left := shadow_engine.get_caster("c12_left_slender_pine")
	var c_right := shadow_engine.get_caster("c12_right_slender_pine")
	var c_hid := shadow_engine.get_caster("c12_hidden_shoal_pine")
	if c_left != null:
		c_left.branch_bent = (target_loc == "left_pine")
	if c_right != null:
		c_right.branch_bent = (target_loc == "right_pine")
	if c_hid != null:
		c_hid.branch_bent = (target_loc == "shoal_hidden_branch")

	if _pine_1_2_tween != null and _pine_1_2_tween.is_valid():
		_pine_1_2_tween.kill()
	_pine_1_2_tween = create_tween().set_parallel(true).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if pine_1_2_left_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_left_branch_pivot, "rotation_degrees", 18.0 if target_loc == "left_pine" else 0.0, 0.38)
	if pine_1_2_right_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_right_branch_pivot, "rotation_degrees", -18.0 if target_loc == "right_pine" else 0.0, 0.38)
	if pine_1_2_hidden_branch_pivot != null:
		_pine_1_2_tween.tween_property(pine_1_2_hidden_branch_pivot, "rotation_degrees", -18.0 if target_loc == "shoal_hidden_branch" else 0.0, 0.38)

	if sfx_bird_player != null:
		sfx_bird_player.play()

	if target_loc == "left_pine" and pine_1_2_left_branch_pivot != null:
		var tip := pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D
		_fly_bird_to(tip.global_position + Vector2(0.0, 20.0), 0.42)
	elif target_loc == "right_pine" and pine_1_2_right_branch_pivot != null:
		var tip := pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D
		_fly_bird_to(tip.global_position + Vector2(0.0, 20.0), 0.46)
	elif target_loc == "shoal_hidden_branch" and pine_1_2_hidden_branch_pivot != null:
		var tip := pine_1_2_hidden_branch_pivot.get_node("BirdPerchTip") as Marker2D
		_fly_bird_to(tip.global_position + Vector2(0.0, 16.0), 0.38)
	else:
		_fly_bird_to(traveler.global_position + _get_shoulder_bird_offset(), 0.40)

	shadow_engine.update_all_shadows(0.016)


func _pickup_low_pavilion_lantern() -> void:
	has_lantern_unlocked = true
	lantern_state = "held"
	_sync_all_puzzle_visuals()
	shadow_engine.update_all_shadows(0.016)
	if sfx_lantern_player != null:
		sfx_lantern_player.play()


func get_collected_seal_count() -> int:
	return collected_seals.size()


func is_seal_collected(seal_id: String) -> bool:
	return collected_seals.has(seal_id)


func reset_collected_seals() -> void:
	collected_seals.clear()
	for sid in _seal_nodes.keys():
		var nd := _seal_nodes[sid] as Node2D
		if nd != null:
			nd.visible = true
			nd.modulate.a = 1.0
	if ink_seal_hud_holder != null:
		ink_seal_hud_holder.visible = false
		ink_seal_hud_holder.modulate.a = 0.0
	_ink_seal_hud_timer = 0.0


func _collect_hidden_ink_seal(seal_id: String, world_pos: Vector2) -> void:
	if collected_seals.has(seal_id):
		return
	collected_seals[seal_id] = true
	var nd := _seal_nodes.get(seal_id, null) as Node2D
	if nd != null:
		var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		tw.tween_property(nd, "scale", Vector2(1.65, 1.65), 0.42)
		tw.tween_property(nd, "modulate:a", 0.0, 0.42)
		tw.chain().tween_callback(func() -> void:
			if nd != null:
				nd.visible = false
				nd.scale = Vector2.ONE
		)
	for _k in range(5):
		_spawn_ink_ripple(world_pos + Vector2(randf_range(-16.0, 16.0), randf_range(-10.0, 10.0)), true, 1.1)
	if sfx_seal_collect_player != null:
		sfx_seal_collect_player.play()

	var numerals := ["零", "壹", "贰", "叁", "肆"]
	var cnt := clampi(collected_seals.size(), 1, 4)
	if ink_seal_hud_label != null and ink_seal_hud_holder != null:
		ink_seal_hud_label.text = "隐墨 · %s / 肆" % numerals[cnt]
		ink_seal_hud_holder.visible = true
		ink_seal_hud_holder.modulate.a = 1.0
		_ink_seal_hud_timer = 3.6


func _check_automatic_triggers(_delta: float) -> void:
	var px := traveler.global_position.x
	var py := traveler.global_position.y

	# Auto-pickup touch check for active `隐墨印记` collectibles (`<= 42 px`)
	var t_center := traveler.global_position + Vector2(0.0, -26.0)
	for scfg in Ch1LevelLayout.HIDDEN_SEAL_ANCHORS:
		if not bool(scfg.get("active_in_phase_b", false)):
			continue
		var sid := String(scfg["id"])
		if not collected_seals.has(sid):
			var spos := scfg["pos"] as Vector2
			if t_center.distance_to(spos) <= 44.0 or traveler.global_position.distance_to(spos) <= 44.0:
				_collect_hidden_ink_seal(sid, spos)

	if bird_rescued and bird_location in ["left_pine", "right_pine", "shoal_hidden_branch"] and px >= 7480.0:
		_set_bird_perch_on_slender_pine("shoulder")

	# Auto-transition sun to Dusk Ruin (`138°`) once upon first natural entry into `1-4` (`X >= 12050`),
	# so the player discovers `1-4a` Pre-Pagoda Bridge in its default collapsed Dusk state!
	if not _auto_dusk_on_1_4_entry_done and px >= 12050.0 and px < 13150.0:
		_auto_dusk_on_1_4_entry_done = true
		set_sun_angle(138.0, false)

	# When traveler steps onto High Cliff Solitary Pavilion (`1-3b` Step 3) OR passes through `1-4b` Stone Pass Gate (`px >= 14635`)
	# while Spirit Bird is hovering with the lantern, Spirit Bird visibly swoops in and hands the Cinnabar Lantern back (ZERO instant teleport!)
	if has_lantern_unlocked and bird_rescued and lantern_state == "bird" and not _bird_is_flying:
		if traveler.is_on_floor() and traveler.global_position.distance_to(Ch1LevelLayout.HIGH_PAVILION_POS) <= 96.0:
			_recall_bird_and_lantern_with_flight()
		elif traveler.is_on_floor() and px >= 14635.0 and spirit_bird.global_position.distance_to(Ch1LevelLayout.GATE_1_4_HOVER_POS) <= 105.0:
			_recall_bird_and_lantern_with_flight()

	# Phase D Emotional Closed Loop: 4-Zone Early-Spring Celadon Bloom + Vista Camera Breath + Synchronized Stems + 1-4 Async 3D Preload!
	if not zone_bloom_unlocked[0] and px >= 3065.0 and py <= 438.0:
		zone_bloom_unlocked[0] = true
		_zone_bloom_goal.x = 1.0
		set_bgm_stem_target_db(1, 0.0, 2.8, false) # Stem 1: Guqin base fades in over 2.8s!
		_trigger_vista_camera_breath(-0.065, 2.4)
	if not zone_bloom_unlocked[1] and bird_rescued and px >= 7345.0:
		zone_bloom_unlocked[1] = true
		_zone_bloom_goal.y = 1.0
		set_bgm_stem_target_db(2, 0.0, 2.8, false)
		_soften_1_2_valley_mist()
		_trigger_vista_camera_breath(-0.055, 2.2)
	if not zone_bloom_unlocked[2] and px >= 10125.0 and py <= 305.0:
		zone_bloom_unlocked[2] = true
		_zone_bloom_goal.z = 1.0
		set_bgm_stem_target_db(3, -5.0, 3.0, false) # Stem 3: Bamboo Xiao enters gently at -5.0 dB over 3.0s!
		_trigger_vista_camera_breath(-0.050, 2.6)
	if not zone_bloom_unlocked[3] and px >= 14545.0:
		zone_bloom_unlocked[3] = true
		_zone_bloom_goal = Vector4(1.0, 1.0, 1.0, 1.0) # Full-scroll Early-Spring Celadon Bloom!
		set_bgm_stem_target_db(1, 0.0, 2.0, false)
		set_bgm_stem_target_db(2, 0.0, 2.0, false)
		set_bgm_stem_target_db(3, 0.0, 2.4, false) # Full Guqin + Xiao ensemble climax (0.0 dB)!

	if px >= 11400.0:
		_request_taohuayuan_3d_async_preload()

	var new_sec := 1
	if px >= Ch1LevelLayout.SEC_3_END_X:
		new_sec = 4
	elif px >= Ch1LevelLayout.SEC_2_END_X:
		new_sec = 3
	elif px >= Ch1LevelLayout.SEC_1_END_X:
		new_sec = 2
	if new_sec != current_section_idx:
		current_section_idx = new_sec
		_show_section_seal(new_sec)

	if not finale_1_4_triggered and px >= Ch1LevelLayout.FINALE_TRIGGER_X and py < 680.0:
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
	carrying_lantern = (lantern_state == "held")
	lantern_placed_1_3 = (lantern_state == "hook_1_3b")
	if low_pavilion_hanging_lantern != null:
		low_pavilion_hanging_lantern.visible = not has_lantern_unlocked
	elif pavilion_low_1_3_sprite != null and _tex_pav_low_lamp != null:
		pavilion_low_1_3_sprite.texture = _tex_pav_low_nolamp if has_lantern_unlocked else _tex_pav_low_lamp
	if pavilion_low_1_3_fg_sprite != null and _tex_pav_low_fg_lamp != null:
		pavilion_low_1_3_fg_sprite.texture = _tex_pav_low_fg_nolamp if has_lantern_unlocked else _tex_pav_low_fg_lamp
	if ancient_mirror_sprite != null and not _mirror_picking_up_anim:
		ancient_mirror_sprite.visible = not has_mountain_mirror
		if not has_mountain_mirror:
			ancient_mirror_sprite.modulate.a = 1.0
			ancient_mirror_sprite.position = Vector2(Ch1LevelLayout.MIRROR_WORLD_POS.x, Ch1LevelLayout.MIRROR_WORLD_POS.y - 54.0 * 0.5 + 6.0)
	if traveler_sprite != null:
		traveler_sprite.texture = _tex_traveler_lantern if carrying_lantern else _tex_traveler_empty
	if traveler_warm_glow != null:
		traveler_warm_glow.visible = carrying_lantern
	_sync_lantern_dissolve_and_point_lights(0.016)


func _pickup_ancient_mountain_mirror() -> void:
	has_mountain_mirror = true
	_mirror_picking_up_anim = true
	_sync_all_puzzle_visuals()
	_spawn_ink_ripple(Ch1LevelLayout.MIRROR_WORLD_POS, true)
	if sfx_chime_player != null:
		sfx_chime_player.play()
	if ancient_mirror_sprite != null:
		ancient_mirror_sprite.visible = true
		var mtw := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		mtw.tween_property(ancient_mirror_sprite, "position:y", Ch1LevelLayout.MIRROR_WORLD_POS.y - 42.0, 0.72)
		mtw.tween_property(ancient_mirror_sprite, "modulate:a", 0.0, 0.42).set_delay(0.34)
		mtw.chain().tween_callback(func() -> void:
			_mirror_picking_up_anim = false
			if ancient_mirror_sprite != null:
				ancient_mirror_sprite.visible = not has_mountain_mirror
		)
	if finale_holder != null and finale_holder.visible:
		var tw := create_tween()
		tw.tween_property(finale_holder, "modulate:a", 0.0, 0.45)


func _request_taohuayuan_3d_async_preload() -> void:
	if taohuayuan_3d_world != null or _thy3d_preload_requested:
		return
	if ResourceLoader.exists(TAOHUAYUAN_3D_SCENE_PATH):
		var err := ResourceLoader.load_threaded_request(TAOHUAYUAN_3D_SCENE_PATH)
		if err == OK:
			_thy3d_preload_requested = true


func _set_taohuayuan_3d_dormant(dormant: bool) -> void:
	if taohuayuan_3d_world == null:
		return
	taohuayuan_3d_world.visible = not dormant
	taohuayuan_3d_world.process_mode = Node.PROCESS_MODE_DISABLED if dormant else Node.PROCESS_MODE_INHERIT
	if taohuayuan_3d_world.ui_layer != null:
		taohuayuan_3d_world.ui_layer.visible = not dormant
	for ch in taohuayuan_3d_world.get_children():
		if ch is CanvasLayer:
			(ch as CanvasLayer).visible = not dormant
	if dormant:
		if taohuayuan_3d_world.main_cam != null:
			taohuayuan_3d_world.main_cam.current = false
		for p3d in [taohuayuan_3d_world.bgm_summer_guqin, taohuayuan_3d_world.sfx_chime, taohuayuan_3d_world.sfx_water_ambience]:
			if p3d != null:
				p3d.stop()


func _mount_dormant_taohuayuan_3d(packed_3d: PackedScene) -> void:
	if packed_3d == null or taohuayuan_3d_world != null:
		return
	taohuayuan_3d_world = packed_3d.instantiate() as TaohuayuanVol2Summer3D
	taohuayuan_3d_world.request_return_to_ch1_section.connect(_on_return_from_3d_to_ch1)
	taohuayuan_3d_world.request_replay_taohuayuan_2d.connect(_on_replay_taohuayuan_from_3d)
	get_tree().root.add_child(taohuayuan_3d_world)
	# Immediately put 3D world AND its independent `CanvasLayer` (`ui_layer`) + 3D audio into dormant sleep!
	_set_taohuayuan_3d_dormant(true)
	_thy3d_preload_ready = true


func _poll_taohuayuan_3d_async_preload() -> void:
	if not _thy3d_preload_requested or taohuayuan_3d_world != null:
		return
	var st := ResourceLoader.load_threaded_get_status(TAOHUAYUAN_3D_SCENE_PATH)
	if st == ResourceLoader.THREAD_LOAD_LOADED:
		var packed_3d := ResourceLoader.load_threaded_get(TAOHUAYUAN_3D_SCENE_PATH) as PackedScene
		_mount_dormant_taohuayuan_3d(packed_3d)
	elif st == ResourceLoader.THREAD_LOAD_FAILED or st == ResourceLoader.THREAD_LOAD_INVALID_RESOURCE:
		_thy3d_preload_requested = false


func trigger_taohuayuan_3d_unfold(instant: bool = false) -> TaohuayuanVol2Summer3D:
	if in_3d_taohuayuan_mode and taohuayuan_3d_world != null:
		return taohuayuan_3d_world
	in_3d_taohuayuan_mode = true
	controls_enabled = false

	if taohuayuan_3d_world == null:
		var packed_3d: PackedScene = null
		if _thy3d_preload_requested:
			packed_3d = ResourceLoader.load_threaded_get(TAOHUAYUAN_3D_SCENE_PATH) as PackedScene
		else:
			packed_3d = load(TAOHUAYUAN_3D_SCENE_PATH) as PackedScene
		_mount_dormant_taohuayuan_3d(packed_3d)

	_set_2d_layers_visible(false)

	# Smooth 1.4s volume fade-out into 3D Taohuayuan instead of abrupt hard `stop()`!
	if bgm_player != null:
		if _bgm_fade_tween != null and _bgm_fade_tween.is_valid():
			_bgm_fade_tween.kill()
		if instant:
			bgm_player.volume_linear = 0.001
			bgm_player.stream_paused = true
		else:
			_bgm_fade_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
			_bgm_fade_tween.tween_property(bgm_player, "volume_linear", 0.001, 1.4)
			_bgm_fade_tween.tween_callback(func() -> void:
				if bgm_player != null and in_3d_taohuayuan_mode:
					bgm_player.stream_paused = true
			)

	if taohuayuan_3d_world != null:
		_set_taohuayuan_3d_dormant(false)
		taohuayuan_3d_world.enter_rift_reveal_from_2d(not instant)
	return taohuayuan_3d_world


func _set_2d_layers_visible(vis: bool) -> void:
	visible = vis
	if sky_layer != null:
		sky_layer.visible = vis
	if paper_unify_layer != null:
		paper_unify_layer.visible = vis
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
		_set_taohuayuan_3d_dormant(true)
	in_3d_taohuayuan_mode = false
	controls_enabled = true
	_set_2d_layers_visible(true)
	if bgm_player != null:
		if _bgm_fade_tween != null and _bgm_fade_tween.is_valid():
			_bgm_fade_tween.kill()
		bgm_player.stream_paused = false
		bgm_player.volume_linear = 1.0
		if not bgm_player.playing:
			bgm_player.play()


# ---------------------------------------------------------------------------
# Spirit Bird Flight & Perch Animation + Wet-Ink Ripples + Contextual Prompts + 5s Tutorial
# ---------------------------------------------------------------------------
func _fly_bird_to(dest: Vector2, dur: float = 0.42) -> void:
	if _bird_flight_tween != null and _bird_flight_tween.is_valid():
		_bird_flight_tween.kill()
	_bird_is_flying = true
	if sfx_bird_fly_player != null:
		sfx_bird_fly_player.pitch_scale = randf_range(0.95, 1.06)
		sfx_bird_fly_player.play()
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
		spirit_bird.global_position = Ch1LevelLayout.BIRD_TRAPPED_POS + Vector2(0.0, sin(_bird_anim_t * 7.0) * 2.8)
		spirit_bird_sprite.texture = _tex_bird_frames[1 + (int(_bird_anim_t * 9.0) % 3)]
		spirit_bird_sprite.flip_h = true
		return

	if _bird_is_flying:
		spirit_bird_sprite.texture = _tex_bird_frames[1 + (int(_bird_anim_t * 15.0) % 3)]
		return

	if bird_location == "left_pine" and pine_1_2_left_branch_pivot != null:
		var tip := pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D
		spirit_bird.global_position = tip.global_position + Vector2(0.0, -5.2 + sin(_bird_anim_t * 3.0) * 0.8)
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = false
		spirit_bird_sprite.rotation_degrees = 0.0
	elif bird_location == "right_pine" and pine_1_2_right_branch_pivot != null:
		var tip := pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D
		spirit_bird.global_position = tip.global_position + Vector2(0.0, -5.2 + sin(_bird_anim_t * 3.0) * 0.8)
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = true
		spirit_bird_sprite.rotation_degrees = 0.0
	elif bird_location == "shoal_hidden_branch" and pine_1_2_hidden_branch_pivot != null:
		var tip := pine_1_2_hidden_branch_pivot.get_node("BirdPerchTip") as Marker2D
		spirit_bird.global_position = tip.global_position + Vector2(0.0, -5.0 + sin(_bird_anim_t * 3.0) * 0.8)
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = true
		spirit_bird_sprite.rotation_degrees = 0.0
	elif bird_location == "hover":
		var hover_bob := Vector2(sin(_bird_anim_t * 2.2) * 3.2, sin(_bird_anim_t * 5.2) * 3.8)
		spirit_bird.global_position = spirit_bird.global_position.lerp(_bird_hover_pos + hover_bob, 1.0 - exp(-12.0 * delta))
		spirit_bird_sprite.texture = _tex_bird_frames[1 + (int(_bird_anim_t * 12.0) % 3)]
		spirit_bird_sprite.flip_h = (traveler.global_position.x < spirit_bird.global_position.x)
		spirit_bird_sprite.rotation_degrees = 0.0
	else:
		var target_sh := traveler.global_position + _get_shoulder_bird_offset()
		if spirit_bird.global_position.distance_to(target_sh) > 140.0:
			spirit_bird.global_position = target_sh
			spirit_bird.reset_physics_interpolation()
		else:
			spirit_bird.global_position = spirit_bird.global_position.lerp(target_sh, 1.0 - exp(-18.0 * delta))
		spirit_bird_sprite.texture = _tex_bird_frames[0]
		spirit_bird_sprite.flip_h = not _facing_right
		if finale_1_4_triggered:
			spirit_bird_sprite.flip_h = false
			spirit_bird_sprite.rotation_degrees = sin(_bird_anim_t * 2.4) * 11.0 + 6.0
		else:
			spirit_bird_sprite.rotation_degrees = 0.0


func _spawn_ink_ripple(pos: Vector2, is_splash: bool, opacity_mul: float = 1.0) -> void:
	if ripple_root == null:
		return
	var sp := Sprite2D.new()
	sp.texture = _tex_ink_ring
	sp.position = pos + Vector2(0.0, 1.6)
	sp.scale = Vector2(0.28, 0.09) if not is_splash else Vector2(0.44, 0.20)
	var base_a := (0.24 if not is_splash else 0.34) * opacity_mul
	sp.modulate = Color(0.16, 0.20, 0.22, base_a)
	ripple_root.add_child(sp)


func _update_ripples_and_ambience(delta: float) -> void:
	for ch in ripple_root.get_children():
		var sp := ch as Sprite2D
		if sp.has_meta("is_stone_crumb"):
			var cv: Vector2 = sp.get_meta("crumb_vel", Vector2(0.0, 22.0))
			cv.y += 42.0 * delta
			sp.set_meta("crumb_vel", cv)
			sp.position += cv * delta
			sp.rotation += delta * 1.8
			sp.modulate.a -= delta * 0.65
		elif sp.has_meta("is_vapor_puff"):
			sp.position.y -= delta * 26.0
			sp.scale += Vector2(delta * 0.45, delta * 0.36)
			sp.modulate.a -= delta * 0.72
		else:
			sp.scale += Vector2(delta * 0.72, delta * 0.20)
			sp.modulate.a -= delta * 0.44
		if sp.modulate.a <= 0.015:
			sp.queue_free()

	for th_idx in range(_finale_gold_threads.size()):
		var gth := _finale_gold_threads[th_idx]
		if gth != null:
			var base_a := 0.34 - float(th_idx) * 0.05
			gth.default_color.a = base_a + 0.10 * sin(float(Time.get_ticks_msec()) * 0.0022 + float(th_idx) * 1.4)

	# Animate breathing `隐墨印记` warm-cinnabar seal motes
	var t_sec := float(Time.get_ticks_msec()) * 0.001
	for sid in _seal_nodes.keys():
		if collected_seals.has(sid):
			continue
		var snode := _seal_nodes[sid] as Node2D
		if snode != null and snode.visible:
			var halo := snode.get_node_or_null("WarmSealHalo") as Sprite2D
			var ring := snode.get_node_or_null("InkRippleRing") as Sprite2D
			var core := snode.get_node_or_null("CinnabarSealMote") as Sprite2D
			if halo != null:
				var hs := 0.54 + 0.10 * sin(t_sec * 2.6 + snode.position.x * 0.01)
				halo.scale = Vector2(hs, hs)
				halo.modulate.a = 0.38 + 0.14 * sin(t_sec * 2.6)
			if ring != null:
				var rp := fmod(t_sec * 0.55 + snode.position.x * 0.003, 1.0)
				ring.scale = Vector2(lerpf(0.26, 0.76, rp), lerpf(0.26, 0.76, rp))
				ring.modulate.a = (1.0 - rp) * 0.46
			if core != null:
				core.position.y = sin(t_sec * 2.4 + snode.position.x * 0.02) * 2.4

	if _ink_seal_hud_timer > 0.0:
		_ink_seal_hud_timer -= delta
		if _ink_seal_hud_timer <= 1.1 and ink_seal_hud_holder != null:
			ink_seal_hud_holder.modulate.a = clampf(_ink_seal_hud_timer / 1.1, 0.0, 1.0)
			if ink_seal_hud_holder.modulate.a <= 0.01:
				ink_seal_hud_holder.visible = false

	if cliff_crevice_glow != null:
		var pulse := 0.42 + 0.18 * sin(Time.get_ticks_msec() * 0.0024)
		cliff_crevice_glow.modulate.a = pulse
		if cliff_fissure_crack != null:
			cliff_fissure_crack.modulate.a = 0.65 + 0.30 * sin(Time.get_ticks_msec() * 0.0024)

	if bird_rescued and not _bird_is_flying and not _bird_phasing_into_cliff and traveler.global_position.x >= (Ch1LevelLayout.MIRROR_WORLD_POS.x - 190.0) and bird_location == "shoulder":
		_bird_anomaly_timer -= delta
		if _bird_anomaly_timer <= 0.0:
			_bird_anomaly_timer = 3.2
			_play_bird_phase_into_cliff_anomaly()

	if _seal_fade_timer > 0.0:
		_seal_fade_timer -= delta
		if _seal_fade_timer <= 1.2 and section_seal_holder != null:
			section_seal_holder.modulate.a = clampf(_seal_fade_timer / 1.2, 0.0, 1.0)


# ---------------------------------------------------------------------------
# Phase C `1-4` Dual-Time Flow (`era_t`), Cinnabar Lantern Time-Anchor (`R_time_anchor = 250 px`) & Anti-Crush Protection
# ---------------------------------------------------------------------------
func compute_global_era_t() -> float:
	# Spec Sec 1.1: <= 52° Morning Prosperous (`0.0`), >= 128° Dusk Ruined (`1.0`), smooth S-curve transition in between!
	return smoothstep(52.0, 128.0, sun_angle_deg)


func get_dual_time_entity(entity_id: String) -> Dictionary:
	return dual_time_entities.get(entity_id, {}) as Dictionary


func _set_dual_time_collider_enabled(col_obj: Object, enabled: bool) -> void:
	if col_obj is CollisionShape2D:
		(col_obj as CollisionShape2D).disabled = not enabled
	elif col_obj is CollisionPolygon2D:
		(col_obj as CollisionPolygon2D).disabled = not enabled


func _spawn_stone_crumb_motes(world_pt: Vector2) -> void:
	if ripple_root == null:
		return
	for _k in range(5):
		var sp := Sprite2D.new()
		sp.texture = _tex_rounded_pebbles
		sp.position = world_pt + Vector2(randf_range(-44.0, 44.0), randf_range(-24.0, 18.0))
		var sc := randf_range(0.14, 0.26)
		sp.scale = Vector2(sc, sc)
		sp.rotation = randf_range(-PI, PI)
		sp.modulate = Color(0.95, 0.94, 0.92, 0.72)
		sp.set_meta("is_stone_crumb", true)
		sp.set_meta("crumb_vel", Vector2(randf_range(-16.0, 16.0), randf_range(12.0, 32.0)))
		ripple_root.add_child(sp)


func _update_1_4_dual_time_system(delta: float, instant: bool = false) -> void:
	global_era_t = compute_global_era_t()
	carrying_lantern = (lantern_state == "held")

	# Spec Sec 1.2 Hard Rule:
	# - Hand-held (`carrying_lantern == true`) or in-flight/locked -> Time-Anchor SLEEPS (`time_anchor_active = false`)!
	# - Off-hand (`ground`, `hook_1_3b`, or `bird` settled at hover point) -> Immediately activates & latches `frozen_era_t = global_era_t`!
	var lamp_pos := get_active_lantern_world_pos()
	var should_anchor := (
		(not carrying_lantern)
		and has_lantern_unlocked
		and (
			lantern_state in ["ground", "hook_1_3b"]
			or (lantern_state == "bird" and not _bird_is_flying)
		)
	)
	if should_anchor:
		var moved_new_spot := (lantern_state in ["ground", "hook_1_3b"]) and (lamp_pos.distance_to(_last_latched_anchor_pos) > 4.0)
		if (not time_anchor_active) or moved_new_spot:
			time_anchor_active = true
			frozen_era_t = global_era_t
			_last_latched_anchor_pos = lamp_pos
	else:
		time_anchor_active = false
		_last_latched_anchor_pos = Vector2(-99999.0, -99999.0)

	# Update `1-4` Golden-Cinnabar Dual-Layer Time-Anchor Halo (`R_time_anchor = 250 px`)
	var show_1_4_halo := time_anchor_active and (lamp_pos.x >= Ch1LevelLayout.SEC_3_END_X)
	var target_halo_rev := 1.0 if show_1_4_halo else 0.0
	_time_anchor_halo_reveal = target_halo_rev if instant else move_toward(_time_anchor_halo_reveal, target_halo_rev, delta * 3.4)
	if world_lantern_time_halo_rect != null and world_lantern_time_halo_mat != null:
		world_lantern_time_halo_rect.visible = _time_anchor_halo_reveal > 0.01
		if world_lantern_time_halo_rect.visible:
			world_lantern_time_halo_mat.set_shader_parameter("u_reveal", _time_anchor_halo_reveal)
			world_lantern_time_halo_mat.set_shader_parameter("u_frozen_era", frozen_era_t)

	if dual_time_entities.is_empty():
		return

	for eid in dual_time_entities.keys():
		var ent: Dictionary = dual_time_entities[eid]
		var anchor_pt: Vector2 = ent["anchor"] as Vector2
		var is_anchored := time_anchor_active and (lamp_pos.distance_to(anchor_pt) <= R_TIME_ANCHOR)
		ent["is_anchored"] = is_anchored

		var goal_era: float = frozen_era_t if is_anchored else global_era_t
		var prev_era: float = float(ent["effective_era_t"])
		var cur_era: float = goal_era if instant else move_toward(prev_era, goal_era, delta * 3.8)
		ent["prev_era_t"] = prev_era
		ent["effective_era_t"] = cur_era

		# Emit gentle floating pale-white stone-crumb motes & ancient bell resonance (`1.1s` cooldown) when crossing era midpoint
		if not instant and ((prev_era < 0.50 and cur_era >= 0.50) or (prev_era > 0.50 and cur_era <= 0.50)):
			_spawn_stone_crumb_motes(anchor_pt)
			if _era_shift_sfx_cooldown <= 0.0 and sfx_era_shift_player != null:
				_era_shift_sfx_cooldown = 1.15
				sfx_era_shift_player.pitch_scale = randf_range(0.97, 1.04)
				sfx_era_shift_player.play()

		var vis_p := clampf(1.0 - cur_era, 0.0, 1.0)
		var vis_r := clampf(cur_era, 0.0, 1.0)

		var p_mats: Array = ent.get("prosperous_mats", [])
		for pm in p_mats:
			if pm != null:
				(pm as ShaderMaterial).set_shader_parameter("u_visibility", vis_p)
		var r_mats: Array = ent.get("ruined_mats", [])
		for rm in r_mats:
			if rm != null:
				(rm as ShaderMaterial).set_shader_parameter("u_visibility", vis_r)

		var p_nodes: Array = ent.get("prosperous_nodes", [])
		for pn in p_nodes:
			var nd := pn as CanvasItem
			if nd != null:
				nd.visible = vis_p > 0.015
				if p_mats.is_empty():
					nd.modulate.a = vis_p
		var r_nodes: Array = ent.get("ruined_nodes", [])
		for rn in r_nodes:
			var nd := rn as CanvasItem
			if nd != null:
				nd.visible = vis_r > 0.015
				if r_mats.is_empty():
					nd.modulate.a = vis_r

		# Physics Collider Hysteresis (`< 0.45` vs `>= 0.55`) + Anti-Crush Safe Horizontal Push-Out!
		var cols: Array = ent.get("colliders", [])
		var is_door := bool(ent.get("is_blocking_door", false))
		var open_in := String(ent.get("open_in", "prosperous"))

		if is_door:
			if cur_era >= 0.55:
				ent["door_closed"] = false
				ent["close_delay"] = 0.0
				for c_obj in cols:
					_set_dual_time_collider_enabled(c_obj, false)
			elif cur_era < 0.45:
				if not bool(ent["door_closed"]):
					var dx_door := float(ent["door_x"])
					var hw_door := float(ent["half_w"])
					var top_y := float(ent["top_y"])
					var bot_y := float(ent["bot_y"])
					if traveler != null:
						var tx := traveler.global_position.x
						var ty := traveler.global_position.y
						var overlap_x := absf(tx - dx_door) < (hw_door + 13.5)
						var overlap_y := (ty > top_y) and ((ty - 54.0) < bot_y)
						if overlap_x and overlap_y:
							var push_dir := -1.0 if tx <= dx_door else 1.0
							traveler.global_position.x = dx_door + push_dir * (hw_door + 17.5)
							traveler.velocity.x = 0.0
							traveler.reset_physics_interpolation()
							ent["anti_crush_triggered_count"] = int(ent.get("anti_crush_triggered_count", 0)) + 1
							ent["close_delay"] = maxf(float(ent["close_delay"]), 0.10)
					var cd := float(ent["close_delay"])
					if cd > 0.0 and not instant:
						ent["close_delay"] = maxf(0.0, cd - delta)
						for c_obj in cols:
							_set_dual_time_collider_enabled(c_obj, false)
					else:
						ent["door_closed"] = true
						for c_obj in cols:
							_set_dual_time_collider_enabled(c_obj, true)
				else:
					for c_obj in cols:
						_set_dual_time_collider_enabled(c_obj, true)
		else:
			var cur_solid: bool = bool(ent.get("collider_solid", open_in == "prosperous"))
			if open_in == "prosperous":
				if cur_era < 0.45:
					cur_solid = true
				elif cur_era >= 0.55:
					cur_solid = false
			else:
				if cur_era >= 0.55:
					cur_solid = true
				elif cur_era < 0.45:
					cur_solid = false
			ent["collider_solid"] = cur_solid
			for c_obj in cols:
				_set_dual_time_collider_enabled(c_obj, cur_solid)


func _update_minimal_onboarding_tutorial(delta: float) -> void:
	if traveler == null:
		return
	var px := traveler.global_position.x
	var fade_rate := 1.0 - exp(-4.5 * delta)

	if controls_enabled and absf(traveler.velocity.x) > 20.0:
		_tutorial_move_elapsed += delta
	if px >= 540.0 or _tutorial_move_elapsed >= 5.0 or current_section_idx != 1:
		_tutorial_move_dismissed = true
	if tutorial_move_holder != null:
		var target_move_a := 0.0 if _tutorial_move_dismissed else 1.0
		tutorial_move_holder.modulate.a = lerpf(tutorial_move_holder.modulate.a, target_move_a, fade_rate)
		tutorial_move_holder.visible = tutorial_move_holder.modulate.a > 0.015

	if absf(sun_angle_deg - _tutorial_sun_ref_deg) >= 10.0 or px > 1210.0:
		_tutorial_sun_dismissed = true
	var show_sun_hint := (current_section_idx == 1) and (not _tutorial_sun_dismissed) and (px >= 720.0 and px <= 1210.0)
	var target_sun_a := 1.0 if show_sun_hint else 0.0
	_tutorial_sun_pulse_cur = lerpf(_tutorial_sun_pulse_cur, target_sun_a, fade_rate)
	if tutorial_sun_holder != null:
		tutorial_sun_holder.modulate.a = _tutorial_sun_pulse_cur
		tutorial_sun_holder.visible = _tutorial_sun_pulse_cur > 0.015


func _update_contextual_prompt() -> void:
	if world_prompt_node == null:
		return
	var p := traveler.global_position
	var txt := ""
	var anchor := Vector2.ZERO

	if not bird_rescued and p.distance_to(Ch1LevelLayout.BIRD_TRAPPED_POS + Vector2(0.0, 12.0)) < 115.0:
		txt = "「断藤救鸟 · F」"
		anchor = Ch1LevelLayout.BIRD_TRAPPED_POS + Vector2(0.0, -56.0)
	elif not has_lantern_unlocked and p.distance_to(Ch1LevelLayout.LOW_PAVILION_POS) < 120.0:
		txt = "「拾朱砂灯 · F」"
		anchor = Ch1LevelLayout.LOW_PAVILION_POS + Vector2(0.0, -112.0)
	elif has_lantern_unlocked and lantern_state == "held" and absf(p.x - Ch1LevelLayout.HOOK_1_3B_POS.x) <= HOOK_MAGNET_SNAP_PX and absf(p.y - Ch1LevelLayout.HOOK_1_3B_STAND_POS.y) <= 46.0:
		txt = "「挂灯石钩 · F」"
		anchor = Ch1LevelLayout.HOOK_1_3B_POS + Vector2(0.0, -48.0)
	elif has_lantern_unlocked and lantern_state in ["ground", "hook_1_3b"] and p.distance_to(get_active_lantern_world_pos()) <= 95.0:
		txt = "「拾回朱砂灯 · F」"
		anchor = get_active_lantern_world_pos() + Vector2(0.0, -48.0)
	elif has_lantern_unlocked and lantern_state == "ground" and p.x >= 9020.0 and p.x <= 9160.0 and bird_rescued:
		txt = "「唤鸟衔灯 · Shift+R」"
		anchor = p + Vector2(0.0, -76.0)
	elif has_lantern_unlocked and lantern_state == "hook_1_3b" and p.x >= 9665.0 and p.x <= 9730.0 and bird_rescued:
		txt = "「指孤亭唤鸟移灯 · R」"
		anchor = Ch1LevelLayout.HIGH_PAVILION_HOVER_POS + Vector2(0.0, -28.0)
	elif bird_rescued and p.x >= 6200.0 and p.x <= 6420.0 and bird_location != "left_pine":
		txt = "「指枝唤鸟 · R」"
		anchor = Vector2(6380.0, 352.0)
	elif bird_rescued and p.x >= 6770.0 and p.x <= 6930.0 and bird_location != "right_pine":
		txt = "「指右松唤鸟 · R」"
		anchor = Vector2(6845.0, 396.0)
	elif p.x >= 13160.0 and p.x <= 13325.0 and global_era_t > 0.55:
		txt = "「移日朝阳 · 复原古渡」"
		anchor = Vector2(13320.0, 476.0)
	elif p.x >= 13555.0 and p.x <= 13635.0 and global_era_t < 0.45:
		txt = "「移日暮色 · 残檐成阶」"
		anchor = Vector2(13628.0, 444.0)
	elif has_lantern_unlocked and bird_rescued and lantern_state == "held" and p.x >= 13810.0 and p.x <= 13975.0:
		txt = "「暮色开石门 · 指门唤鸟定光阴 [R]」"
		anchor = Ch1LevelLayout.GATE_1_4_HOVER_POS + Vector2(0.0, -44.0)
	elif not has_mountain_mirror and p.distance_to(Ch1LevelLayout.MIRROR_WORLD_POS) < 118.0:
		txt = "「拾观山古镜 · F」"
		anchor = Ch1LevelLayout.MIRROR_WORLD_POS + Vector2(0.0, -68.0)
	elif has_mountain_mirror and p.x >= (Ch1LevelLayout.MIRROR_WORLD_POS.x - 150.0):
		txt = "「[Tab] · 观山」"
		anchor = Ch1LevelLayout.MIRROR_WORLD_POS + Vector2(12.0, -156.0)
		world_prompt_node.modulate.a = 0.86 + 0.14 * sin(Time.get_ticks_msec() * 0.0035)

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
		2: "贰 · 幽谷双松",
		3: "叁 · 穿洞云门崖",
		4: "肆 · 残塔古渡",
	}
	section_seal_tex.texture = load("res://assets/ch1_2d/seal_1_%d.png" % clampi(sec_idx, 1, 4)) as Texture2D
	section_title_label.text = String(titles.get(sec_idx, ""))
	section_seal_holder.modulate.a = 1.0
	_seal_fade_timer = 4.2


# ---------------------------------------------------------------------------
# GRIS Frame-Rate-Independent Camera Rig (Deadzone + Eased Look-Ahead + Vista Zoom + View Bounds Clamp)
# ---------------------------------------------------------------------------
func _compute_target_zoom_for_x(wx: float) -> float:
	var base_z := lerpf(ZOOM_NORMAL, ZOOM_VISTA, Ch1LevelLayout.compute_vista_blend(wx))
	return clampf(base_z + _camera_breath_zoom_offset, 0.665, ZOOM_NORMAL)


func _trigger_vista_camera_breath(zoom_delta: float = -0.06, total_dur: float = 2.4) -> void:
	if _camera_breath_tween != null and _camera_breath_tween.is_valid():
		_camera_breath_tween.kill()
	_camera_breath_tween = create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_camera_breath_tween.tween_property(self, "_camera_breath_zoom_offset", zoom_delta, total_dur * 0.45)
	_camera_breath_tween.tween_property(self, "_camera_breath_zoom_offset", 0.0, total_dur * 0.55)


func _soften_1_2_valley_mist() -> void:
	for mn in _valley_mist_nodes_1_2:
		if mn != null:
			var tw := create_tween().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
			tw.tween_property(mn, "modulate:a", 0.72, 2.2)


func _update_synchronized_stems_and_bloom(delta: float) -> void:
	var dt := clampf(delta, 0.0, 0.1)
	if _era_shift_sfx_cooldown > 0.0:
		_era_shift_sfx_cooldown = maxf(0.0, _era_shift_sfx_cooldown - dt)

	# Smoothly advance 4-Stem `AudioStreamSynchronized` linear volumes without `-inf` or NaN
	if bgm_sync_stream != null:
		for idx_s in range(4):
			var cur_l := _stem_cur_lin[idx_s]
			var goal_l := _stem_goal_lin[idx_s]
			if absf(cur_l - goal_l) > 0.0002:
				var next_l := move_toward(cur_l, goal_l, dt / maxf(_stem_fade_dur[idx_s], 0.1))
				_stem_cur_lin[idx_s] = next_l
				bgm_sync_stream.set_sync_stream_volume(idx_s, _lin_to_safe_db(next_l))

	# Smoothly expand 4-Zone Early-Spring Celadon Watercolor Bloom (`2.5s` watercolor spread)
	var bloom_step := dt / 2.5
	var next_b := Vector4(
		move_toward(_zone_bloom_cur.x, _zone_bloom_goal.x, bloom_step),
		move_toward(_zone_bloom_cur.y, _zone_bloom_goal.y, bloom_step),
		move_toward(_zone_bloom_cur.z, _zone_bloom_goal.z, bloom_step),
		move_toward(_zone_bloom_cur.w, _zone_bloom_goal.w, bloom_step)
	)
	if next_b != _zone_bloom_cur:
		_zone_bloom_cur = next_b
		RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", _zone_bloom_cur)


func _get_viewport_logical_size() -> Vector2:
	if not is_inside_tree():
		return Vector2(VIEW_W, VIEW_H)
	var vr := get_viewport_rect().size
	if vr.x < 16.0 or vr.y < 16.0:
		return Vector2(VIEW_W, VIEW_H)
	return vr


func _clamp_camera_to_level(center: Vector2, cur_zoom: Vector2) -> Vector2:
	var vp := _get_viewport_logical_size()
	var zx := maxf(cur_zoom.x, 0.15)
	var zy := maxf(cur_zoom.y, 0.15)
	var half_view := Vector2(vp.x * 0.5 / zx, vp.y * 0.5 / zy)
	var min_x := LEVEL_RECT.position.x + half_view.x
	var max_x := LEVEL_RECT.end.x - half_view.x
	var min_y := LEVEL_RECT.position.y + half_view.y
	var max_y := LEVEL_RECT.end.y - half_view.y
	var cx := (LEVEL_RECT.position.x + LEVEL_RECT.end.x) * 0.5 if min_x > max_x else clampf(center.x, min_x, max_x)
	var cy := (LEVEL_RECT.position.y + LEVEL_RECT.end.y) * 0.5 if min_y > max_y else clampf(center.y, min_y, max_y)
	return Vector2(cx, cy)


func _compute_golden_ratio_camera_y(foot_y: float, zoom_scalar: float) -> float:
	var vp := _get_viewport_logical_size()
	var screen_offset_px := (TARGET_SCREEN_Y_RATIO - 0.5) * vp.y
	return foot_y - screen_offset_px / maxf(zoom_scalar, 0.15)


func _snap_camera_to_traveler() -> void:
	if traveler == null or cam_2d == null:
		return
	var tpos: Vector2 = traveler.global_position
	_prev_traveler_phys_pos = tpos
	_cam_focus = tpos
	_cam_look_ahead_x = 0.0
	_cam_zoom_cur = _compute_target_zoom_for_x(tpos.x)
	var z_vec := Vector2(_cam_zoom_cur, _cam_zoom_cur)
	cam_2d.zoom = z_vec
	var desired := Vector2(_cam_focus.x, _compute_golden_ratio_camera_y(_cam_focus.y, _cam_zoom_cur))
	cam_2d.position = _clamp_camera_to_level(desired, z_vec)
	cam_2d.reset_smoothing()
	cam_2d.reset_physics_interpolation()


func _update_camera_and_sky(delta: float) -> void:
	if cam_2d != null and traveler != null and not manual_camera_override:
		var dt: float = clampf(delta, 0.0, 0.1)
		var interp_f: float = clampf(Engine.get_physics_interpolation_fraction(), 0.0, 1.0)
		var target_pos: Vector2 = _prev_traveler_phys_pos.lerp(traveler.global_position, interp_f)

		var to_target: Vector2 = target_pos - _cam_focus
		_cam_focus.x += clampf(absf(to_target.x) - CAM_DEADZONE_HALF.x, 0.0, INF) * signf(to_target.x)
		_cam_focus.y += clampf(absf(to_target.y) - CAM_DEADZONE_HALF.y, 0.0, INF) * signf(to_target.y)

		var look_goal := clampf(traveler.velocity.x / MOVE_SPEED, -1.0, 1.0) * CAM_LOOK_AHEAD_MAX
		_cam_look_ahead_x = lerpf(_cam_look_ahead_x, look_goal, 1.0 - exp(-2.8 * dt))

		var goal_zoom := _compute_target_zoom_for_x(target_pos.x)
		_cam_zoom_cur = lerpf(_cam_zoom_cur, goal_zoom, 1.0 - exp(-2.4 * dt))
		var z_vec := Vector2(_cam_zoom_cur, _cam_zoom_cur)
		cam_2d.zoom = z_vec

		var desired_center := Vector2(
			_cam_focus.x + _cam_look_ahead_x,
			_compute_golden_ratio_camera_y(_cam_focus.y, _cam_zoom_cur)
		)
		var clamped_goal := _clamp_camera_to_level(desired_center, z_vec)
		var follow_t := 1.0 - exp(-6.8 * dt)
		var next_pos := cam_2d.position.lerp(clamped_goal, follow_t)
		cam_2d.position = _clamp_camera_to_level(next_pos, z_vec)

	_update_sky_sun_shader()


func _update_sky_sun_shader() -> void:
	if sky_mat == null:
		return
	var vp := _get_viewport_logical_size()
	var t_sun := clampf((sun_angle_deg - 12.0) / 156.0, 0.0, 1.0)
	var sun_u := lerpf(0.15, 0.85, t_sun)
	var dome_base := maxf(absf(sun_u - 0.5) * 2.0, 0.0001)
	var sun_v := 0.122 + pow(dome_base, 1.85) * 0.142
	var sun_uv := Vector2(sun_u, sun_v)

	# Smooth cubic easing on the 1.2s star-arc reveal curve + Phase C 1-4 subtle twilight celadon sky shift
	var arc_smooth := _star_arc_reveal_cur * _star_arc_reveal_cur * (3.0 - 2.0 * _star_arc_reveal_cur)
	var in_1_4_sky_blend := smoothstep(11450.0, 11850.0, traveler.global_position.x) if traveler != null else 0.0
	sky_mat.set_shader_parameter("u_sun_uv", sun_uv)
	sky_mat.set_shader_parameter("u_sun_pulse", _tutorial_sun_pulse_cur)
	sky_mat.set_shader_parameter("u_star_arc_reveal", arc_smooth)
	sky_mat.set_shader_parameter("u_era_dusk_tint", global_era_t * in_1_4_sky_blend)
	sky_mat.set_shader_parameter("u_viewport_size", vp)

	if cam_2d != null:
		var z := maxf(cam_2d.zoom.x, 0.15)
		var cam_center := cam_2d.position
		sky_mat.set_shader_parameter("u_cam_offset", cam_center)
		if paper_unify_mat != null:
			paper_unify_mat.set_shader_parameter("u_cam_offset", cam_center)
			paper_unify_mat.set_shader_parameter("u_viewport_size", vp)
			paper_unify_mat.set_shader_parameter("u_cam_zoom", z)
		if sunbeam_holder != null and sunbeam_rect != null and sunbeam_mat != null:
			var view_world := vp / z
			sunbeam_holder.global_position = cam_center - view_world * 0.5
			sunbeam_rect.size = view_world
			sunbeam_mat.set_shader_parameter("u_sun_uv", sun_uv)
			sunbeam_mat.set_shader_parameter("u_sun_angle_deg", sun_angle_deg)
			sunbeam_mat.set_shader_parameter("u_viewport_size", vp)


func _play_bird_phase_into_cliff_anomaly() -> void:
	if spirit_bird == null or spirit_bird_sprite == null:
		return
	_bird_phasing_into_cliff = true
	_bird_is_flying = true
	spirit_bird_sprite.flip_h = false
	spirit_bird_sprite.rotation_degrees = -6.0
	var fissure_pt := Ch1LevelLayout.FINALE_FISSURE_POS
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
		traveler.global_position + _get_shoulder_bird_offset(),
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
# Complete Section Jump `[1]..[5]` & `[Backspace]` Full-Mechanism Reset
# ---------------------------------------------------------------------------
func _kill_active_puzzle_tweens() -> void:
	for tw in [_pine_1_2_tween, _bird_flight_tween]:
		if tw != null and tw.is_valid():
			tw.kill()
	_bird_is_flying = false
	_bird_phasing_into_cliff = false
	_mirror_picking_up_anim = false
	if spirit_bird_sprite != null:
		spirit_bird_sprite.modulate.a = 1.0
		spirit_bird_sprite.rotation_degrees = 0.0


func _reset_1_2_branches_unbent() -> void:
	if pine_1_2_left_branch_pivot != null:
		pine_1_2_left_branch_pivot.rotation_degrees = 0.0
	if pine_1_2_right_branch_pivot != null:
		pine_1_2_right_branch_pivot.rotation_degrees = 0.0
	if pine_1_2_hidden_branch_pivot != null:
		pine_1_2_hidden_branch_pivot.rotation_degrees = 0.0
	for cid in ["c12_left_slender_pine", "c12_right_slender_pine", "c12_hidden_shoal_pine"]:
		var c := shadow_engine.get_caster(cid)
		if c != null:
			c.branch_bent = false
			c.branch_bend_ratio = 0.0


func jump_to_section(sec_idx: int) -> void:
	if in_3d_taohuayuan_mode:
		_exit_3d_taohuayuan_back_to_2d()
	_kill_active_puzzle_tweens()

	var is_taohuayuan_shortcut := (sec_idx == 5)
	current_section_idx = 4 if is_taohuayuan_shortcut else clampi(sec_idx, 1, 4)
	finale_1_4_triggered = false
	if finale_holder != null:
		finale_holder.visible = false
		finale_holder.modulate.a = 0.0

	_facing_right = true

	match sec_idx:
		1:
			set_sun_angle(74.0, false)
			_tutorial_move_elapsed = 0.0
			_tutorial_move_dismissed = false
			_tutorial_sun_ref_deg = 74.0
			_tutorial_sun_dismissed = false
			_tutorial_sun_pulse_cur = 0.0
			if tutorial_move_holder != null:
				tutorial_move_holder.visible = true
				tutorial_move_holder.modulate.a = 1.0
			if tutorial_sun_holder != null:
				tutorial_sun_holder.visible = false
				tutorial_sun_holder.modulate.a = 0.0

			bird_rescued = false
			bird_location = "trapped"
			if niche_vines_node != null:
				niche_vines_node.visible = true
			_reset_1_2_branches_unbent()
			has_lantern_unlocked = false
			lantern_state = "locked"
			has_mountain_mirror = false
			traveler.global_position = Ch1LevelLayout.SPAWN_SEC_1
			if spirit_bird != null:
				spirit_bird.global_position = Ch1LevelLayout.BIRD_TRAPPED_POS
		2:
			set_sun_angle(62.0, false)
			bird_rescued = false
			bird_location = "trapped"
			if niche_vines_node != null:
				niche_vines_node.visible = true
			_reset_1_2_branches_unbent()
			has_lantern_unlocked = false
			lantern_state = "locked"
			has_mountain_mirror = false
			traveler.global_position = Ch1LevelLayout.SPAWN_SEC_2
			if spirit_bird != null:
				spirit_bird.global_position = Ch1LevelLayout.BIRD_TRAPPED_POS
		3:
			bird_rescued = true
			if niche_vines_node != null:
				niche_vines_node.visible = false
			bird_location = "shoulder"
			_reset_1_2_branches_unbent()
			has_lantern_unlocked = false
			lantern_state = "locked"
			has_mountain_mirror = false
			set_sun_angle(48.0, false)
			traveler.global_position = Ch1LevelLayout.SPAWN_SEC_3
			if spirit_bird != null:
				spirit_bird.global_position = traveler.global_position + _get_shoulder_bird_offset()
		4:
			bird_rescued = true
			if niche_vines_node != null:
				niche_vines_node.visible = false
			bird_location = "shoulder"
			_reset_1_2_branches_unbent()
			has_lantern_unlocked = true
			lantern_state = "held"
			has_mountain_mirror = false
			_auto_dusk_on_1_4_entry_done = true
			set_sun_angle(138.0, false)
			traveler.global_position = Ch1LevelLayout.SPAWN_SEC_4
			if spirit_bird != null:
				spirit_bird.global_position = traveler.global_position + _get_shoulder_bird_offset()
		5:
			bird_rescued = true
			if niche_vines_node != null:
				niche_vines_node.visible = false
			bird_location = "shoulder"
			_reset_1_2_branches_unbent()
			has_lantern_unlocked = true
			lantern_state = "held"
			has_mountain_mirror = false
			set_sun_angle(38.0, false)
			traveler.global_position = Ch1LevelLayout.SPAWN_SEC_5
			if spirit_bird != null:
				spirit_bird.global_position = traveler.global_position + _get_shoulder_bird_offset()

	traveler.velocity = Vector2.ZERO
	_prev_vel_x = 0.0
	_motion_lean_rad = 0.0
	_gait_bob_y = 0.0
	_coyote_timer = 0.0
	_jump_buffer_timer = 0.0
	_dragging_sun = false
	_star_arc_hold_timer = 0.0
	_star_arc_reveal_cur = 0.0
	_last_safe_pos = traveler.global_position
	_prev_traveler_phys_pos = traveler.global_position
	traveler.reset_physics_interpolation()
	if spirit_bird != null:
		spirit_bird.reset_physics_interpolation()

	if sec_idx < 4:
		_auto_dusk_on_1_4_entry_done = false
	if sec_idx >= 4:
		_request_taohuayuan_3d_async_preload()

	# Sync 4-Zone Early-Spring Bloom & 4 Synchronized Audio Stems to match `sec_idx`!
	zone_bloom_unlocked = [sec_idx >= 2, sec_idx >= 3, sec_idx >= 4, sec_idx >= 5]
	_zone_bloom_goal = Vector4(
		1.0 if zone_bloom_unlocked[0] else 0.0,
		1.0 if zone_bloom_unlocked[1] else 0.0,
		1.0 if zone_bloom_unlocked[2] else 0.0,
		1.0 if zone_bloom_unlocked[3] else 0.0
	)
	_zone_bloom_cur = _zone_bloom_goal
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", _zone_bloom_cur)
	_camera_breath_zoom_offset = 0.0
	if _camera_breath_tween != null and _camera_breath_tween.is_valid():
		_camera_breath_tween.kill()

	set_bgm_stem_target_db(0, 0.0, 1.0, true)
	set_bgm_stem_target_db(1, 0.0 if sec_idx >= 2 else -60.0, 2.8, true)
	set_bgm_stem_target_db(2, 0.0 if sec_idx >= 3 else -60.0, 2.8, true)
	set_bgm_stem_target_db(3, (0.0 if sec_idx >= 5 else (-5.0 if sec_idx >= 4 else -60.0)), 3.0, true)
	if bgm_player != null:
		bgm_player.stream_paused = false
		bgm_player.volume_linear = 1.0
		if not bgm_player.playing:
			bgm_player.play()

	time_anchor_active = false
	_time_anchor_halo_reveal = 0.0
	_sync_all_puzzle_visuals()
	_update_1_4_dual_time_system(0.016, true)
	shadow_engine.mark_all_dirty()
	shadow_engine.update_all_shadows(0.016)
	if not manual_camera_override:
		_snap_camera_to_traveler()
	_update_sky_sun_shader()
	_show_section_seal(current_section_idx)
