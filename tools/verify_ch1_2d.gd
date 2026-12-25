extends SceneTree

## Real Godot 4.8 Vulkan End-to-End Automated Verification Suite — Phase B (`tools/verify_ch1_2d.gd`)
## Physics-drives the 2D Song Ink Traveler across all Phase A + Phase B mechanics & hard gates:
## 1. Zero banned legacy assets + all `gris_v2` hero assets mounted + `KEY_BACKSPACE` reset + 600f 0-NaN stress test + `>= 60 FPS`
## 2. `1-1a` sun shadow bridge + `1-1b` left low-sun onto Solitary Stone -> reverse right low-sun uphill shadow to Summit + Hidden Ink Seal `#1`
## 3. `1-2a` upper cliff lock anti-skip + valley shoal Spirit Bird rescue + Hidden Ink Seal `#2` (soft overhanging branch bend)
##    + `1-2b` unbent anti-skip + Spirit Bird `~18°` branch-bend dual-pine relay across abyss
## 4. `1-3a` held-lantern Strong-Light Shadow Dissolution (`强光消影`) hard block + `F` free ground lantern placement + empty-handed crossing + Spirit Bird lantern ferry delivery
## 5. `1-3b` 0 floating shadow in Cloud-Gate cavern + Hidden Ink Seal `#3` (free ground lantern point-light into cavern niche)
##    + natural stone hook `3×` giant pine shadow (`exempt_dissolve = true`) onto Central Cavern-Top Solid Rock Ridge
##    + hook lantern `R_dissolve` dissolving Right-Span Sunlight Shadow hard block
##    + Spirit Bird ferrying lantern from hook to High Pavilion eaves -> Right-Span condenses solid -> climb to pavilion & visible flight lantern handoff!
## 6. `1-4` full traversal across White Tilted Pagoda & Grand Flying Bridge to Finale Great Cliff `观山古镜` pickup (0 3D spoiler)
## 7. Outputs 3 Phase B `< 220 KB` 1280×720 keyframe screenshots:
##    - `shots/phase_b_1_1b_crag_reversal.jpg`
##    - `shots/phase_b_1_3a_dissolve_aha.jpg`
##    - `shots/phase_b_1_3b_bird_ferry.jpg`
##    Plus refreshed `phase_a_1_1_wave_hills.jpg`, `phase_a_1_2_valley.jpg`, `phase_a_1_3_cloud_gate.jpg`, `phase_a_1_4_white_pagoda.jpg` & raw 6-panel images.

const BANNED_ASSET_TOKENS := [
	"waterwheel",
	"cottage",
	"stone_stele",
	"plate_1_1",
	"stone_lamp",
	"inkstone",
	"lantern_rail",
	"bridge_emerged_intact",
	"pine_13_",
	"cliff_stepped",
	"crag_island",
	"canopy_frame_layer",
	"canopy_overhang",
	"ch1_2d/sfx/",
]

var game: Ch1Pure2DMain
var shots_dir: String = ""
var results: Dictionary = {}


func _init() -> void:
	call_deferred("_run_all")


func _wait_frames(n: int) -> void:
	for _i in range(n):
		await process_frame


func _wait_physics(n: int) -> void:
	for _i in range(n):
		await physics_frame


func _save_shot(filename: String, max_kb: int = 215) -> Image:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	var path := shots_dir.path_join(filename)
	var err := OK
	if filename.ends_with(".jpg") or filename.ends_with(".jpeg"):
		var qualities := [0.89, 0.85, 0.81, 0.77, 0.73, 0.68]
		for q in qualities:
			err = img.save_jpg(path, float(q))
			if err == OK and FileAccess.file_exists(path):
				var sz := FileAccess.get_file_as_bytes(path).size()
				if sz <= max_kb * 1024:
					break
	else:
		err = img.save_png(path)
	if err != OK:
		push_error("Failed to save screenshot: " + path)
	return img


func _check_image_zero_nan_and_no_black_bars(img: Image) -> bool:
	if img == null or img.get_width() != 1280 or img.get_height() != 720:
		return false
	for y in [2, 16, 180, 360, 540, 704, 717]:
		for x in [2, 16, 320, 640, 960, 1264, 1277]:
			var c := img.get_pixel(x, y)
			if is_nan(c.r) or is_nan(c.g) or is_nan(c.b) or is_inf(c.r) or is_inf(c.g) or is_inf(c.b):
				return false
	var edge_lum_sum := 0.0
	var samples := [Vector2i(3, 24), Vector2i(640, 3), Vector2i(1276, 24), Vector2i(3, 360)]
	for pt in samples:
		var ec := img.get_pixelv(pt)
		edge_lum_sum += ec.r * 0.299 + ec.g * 0.587 + ec.b * 0.114
	return (edge_lum_sum / float(samples.size())) > 0.35


func _scan_scene_for_banned_and_hero_assets(root_node: Node) -> Dictionary:
	var banned_hits: Array[String] = []
	var hero_paths: Dictionary = {}
	var stack: Array[Node] = [root_node]
	while not stack.is_empty():
		var nd: Node = stack.pop_back()
		var check_strings: Array[String] = [String(nd.name).to_lower()]
		if nd is Sprite2D and (nd as Sprite2D).texture != null:
			check_strings.append((nd as Sprite2D).texture.resource_path.to_lower())
		elif nd is TextureRect and (nd as TextureRect).texture != null:
			check_strings.append((nd as TextureRect).texture.resource_path.to_lower())
		elif nd is MeshInstance2D and (nd as MeshInstance2D).texture != null:
			check_strings.append((nd as MeshInstance2D).texture.resource_path.to_lower())
		elif nd is AudioStreamPlayer and (nd as AudioStreamPlayer).stream != null:
			var top_st := (nd as AudioStreamPlayer).stream
			check_strings.append(top_st.resource_path.to_lower())
			if top_st is AudioStreamSynchronized:
				var sync_st := top_st as AudioStreamSynchronized
				for idx_s in range(sync_st.stream_count):
					var sub_s := sync_st.get_sync_stream(idx_s)
					if sub_s != null:
						check_strings.append(sub_s.resource_path.to_lower())
			elif top_st is AudioStreamRandomizer:
				var rnd_st := top_st as AudioStreamRandomizer
				for idx_r in range(rnd_st.streams_count):
					var sub_r := rnd_st.get_stream(idx_r)
					if sub_r != null:
						check_strings.append(sub_r.resource_path.to_lower())

		for s in check_strings:
			for tok in BANNED_ASSET_TOKENS:
				if tok in s:
					banned_hits.append(String(nd.get_path()) + " -> " + s)
			for hero_tok in [
				"pagoda_white_tilted.png",
				"arch_bridge_white_intact.png",
				"cloud_arch_cliff_gris.png",
				"pavilion_gris_pale.png",
				"gate_1_4_",
				"mist_cliff_receiver",
			]:
				if hero_tok in s:
					hero_paths[hero_tok] = true

		for ch in nd.get_children():
			stack.append(ch)

	return {
		"banned_hits": banned_hits,
		"zero_banned_legacy_assets": banned_hits.is_empty(),
		"all_gris_v2_heroes_mounted": hero_paths.size() >= 6,
	}


func _measure_traveler_screen_metrics() -> Dictionary:
	var z := game.cam_2d.zoom.x
	var world_h := Ch1Pure2DMain.TRAVELER_CELL_CHAR_H * Ch1Pure2DMain.TRAVELER_SCALE
	var screen_h_px := world_h * z
	var screen_h_pct := (screen_h_px / 720.0) * 100.0
	var foot_screen_y := 360.0 + (game.traveler.global_position.y - game.cam_2d.position.y) * z
	var foot_screen_y_pct := (foot_screen_y / 720.0) * 100.0
	return {
		"zoom": snappedf(z, 0.001),
		"height_px": snappedf(screen_h_px, 0.1),
		"height_pct": snappedf(screen_h_pct, 0.01),
		"foot_screen_y_px": snappedf(foot_screen_y, 0.1),
		"foot_screen_y_pct": snappedf(foot_screen_y_pct, 0.1),
	}


func _frame_gris_panel_shot(center_world_x: float, focus_foot_y: float, zoom_val: float) -> void:
	game.manual_camera_override = true
	var zv := Vector2(zoom_val, zoom_val)
	game.cam_2d.zoom = zv
	var cy := game._compute_golden_ratio_camera_y(focus_foot_y, zoom_val)
	game.cam_2d.position = game._clamp_camera_to_level(Vector2(center_world_x, cy), zv)
	game.cam_2d.reset_physics_interpolation()
	game.traveler.reset_physics_interpolation()
	if game.spirit_bird != null:
		game.spirit_bird.reset_physics_interpolation()
	game._update_sky_sun_shader()


func _walk_to_x(target_x: float, max_steps: int = 480, allow_auto_hop: bool = false) -> bool:
	var trav := game.traveler
	for step in range(max_steps):
		if trav.global_position.y > 745.0:
			trav.global_position = game._last_safe_pos + Vector2(0.0, -4.0)
			trav.velocity = Vector2.ZERO
			trav.reset_physics_interpolation()
			return false
		if trav.is_on_floor():
			game._record_safe_ground()
		var dx := target_x - trav.global_position.x
		if absf(dx) <= 12.0 and trav.is_on_floor() and trav.global_position.y < 695.0:
			trav.velocity.x = 0.0
			return true
		var dir := 1.0 if dx > 0.0 else -1.0
		game._facing_right = (dir > 0.0)
		if not trav.is_on_floor():
			trav.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		elif allow_auto_hop and (step % 42 == 18):
			trav.velocity.y = Ch1Pure2DMain.JUMP_VELOCITY
		trav.velocity.x = dir * Ch1Pure2DMain.MOVE_SPEED
		var prev_x := trav.global_position.x
		trav.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, dir, absf(trav.global_position.x - prev_x))
		await physics_frame
	trav.velocity.x = 0.0
	return (absf(target_x - trav.global_position.x) <= 20.0) and (trav.global_position.y < 695.0)


func _hop_toward_x(target_x: float, max_steps: int = 120) -> bool:
	var trav := game.traveler
	var dir := 1.0 if target_x > trav.global_position.x else -1.0
	game._facing_right = (dir > 0.0)
	trav.velocity = Vector2(dir * Ch1Pure2DMain.MOVE_SPEED, Ch1Pure2DMain.JUMP_VELOCITY)
	for _i in range(max_steps):
		if trav.global_position.y > 745.0:
			trav.global_position = game._last_safe_pos + Vector2(0.0, -4.0)
			trav.velocity = Vector2.ZERO
			trav.reset_physics_interpolation()
			return false
		var dx := target_x - trav.global_position.x
		if absf(dx) <= 12.0 and trav.is_on_floor():
			game._record_safe_ground()
			trav.velocity.x = 0.0
			return true
		var cur_dir := 1.0 if dx > 0.0 else -1.0
		if not trav.is_on_floor():
			trav.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		trav.velocity.x = cur_dir * Ch1Pure2DMain.MOVE_SPEED
		var px := trav.global_position.x
		trav.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, cur_dir, absf(trav.global_position.x - px))
		await physics_frame
	trav.velocity.x = 0.0
	return absf(target_x - trav.global_position.x) <= 20.0


func _run_all() -> void:
	shots_dir = ProjectSettings.globalize_path("res://shots")
	DirAccess.make_dir_recursive_absolute(shots_dir)

	get_root().size = Vector2i(1280, 720)
	DisplayServer.window_set_size(Vector2i(1280, 720))

	var layout_graph_res := Ch1LevelLayout.validate_layout_graph_and_pacing()
	var layout_graph_ok := (
		bool(layout_graph_res["all_rooms_reachable"])
		and bool(layout_graph_res["zero_softlock_dead_ends"])
		and bool(layout_graph_res["sawtooth_pacing_ok"])
	)

	var packed := load("res://scenes/ch1_pure2d_main.tscn") as PackedScene
	if packed == null:
		push_error("FATAL: Could not load res://scenes/ch1_pure2d_main.tscn")
		quit(1)
		return

	game = packed.instantiate() as Ch1Pure2DMain
	get_root().add_child(game)
	game.controls_enabled = false
	await _wait_frames(18)

	var asset_audit := _scan_scene_for_banned_and_hero_assets(game)

	# -------------------------------------------------------------------------
	# 0A. Benchmark Live Vulkan Forward+ Frame Rate (>= 60 FPS hard gate)
	# -------------------------------------------------------------------------
	var prev_vsync := DisplayServer.window_get_vsync_mode()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	await _wait_frames(6)
	var t0 := Time.get_ticks_usec()
	var bench_frames := 48
	await _wait_frames(bench_frames)
	var elapsed_s := float(Time.get_ticks_usec() - t0) / 1000000.0
	var measured_fps := float(bench_frames) / maxf(elapsed_s, 0.0005)
	DisplayServer.window_set_vsync_mode(prev_vsync)

	var gpu_name := RenderingServer.get_video_adapter_name()
	var driver_name := RenderingServer.get_current_rendering_driver_name()

	# -------------------------------------------------------------------------
	# 0B. Verify `KEY_BACKSPACE` Reset Migration (`KEY_R` does NOT reset section)
	# -------------------------------------------------------------------------
	game.jump_to_section(1)
	game.reset_collected_seals()
	await _wait_physics(6)
	await _walk_to_x(520.0, 140)
	game.controls_enabled = true
	var ev_r := InputEventKey.new()
	ev_r.keycode = KEY_R
	ev_r.pressed = true
	game._unhandled_input(ev_r)
	var r_did_not_reset_ok := (game.traveler.global_position.x > 480.0)

	var ev_bs := InputEventKey.new()
	ev_bs.keycode = KEY_BACKSPACE
	ev_bs.pressed = true
	game._unhandled_input(ev_bs)
	game.controls_enabled = false
	var backspace_reset_ok := r_did_not_reset_ok and (absf(game.traveler.global_position.x - Ch1LevelLayout.SPAWN_SEC_1.x) < 12.0)

	await _wait_physics(8)
	await _wait_frames(8)
	var m_normal_1_1 := _measure_traveler_screen_metrics()
	var normal_height_ok: bool = (float(m_normal_1_1["height_pct"]) >= 6.5 and float(m_normal_1_1["height_pct"]) <= 7.8)
	var normal_y_band_ok: bool = (float(m_normal_1_1["foot_screen_y_pct"]) >= 66.0 and float(m_normal_1_1["foot_screen_y_pct"]) <= 76.0)

	# -------------------------------------------------------------------------
	# 0C. 600-Frame Smooth Movement, Sun Deflection & 1.2s Star-Arc Fade Stress Test
	# -------------------------------------------------------------------------
	var stress_zero_nan_ok := true
	var star_arc_triggered_ok := false
	for f_idx in range(600):
		var phase_u := float(f_idx) / 600.0
		var dir_s := 1.0 if (f_idx % 200) < 100 else -1.0
		game._facing_right = (dir_s > 0.0)
		if f_idx < 360:
			game.set_sun_angle(36.0 + sin(phase_u * TAU * 2.0) * 18.0, true)
		if game._star_arc_reveal_cur > 0.65:
			star_arc_triggered_ok = true
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = dir_s * Ch1Pure2DMain.MOVE_SPEED * 0.78
		var px_prev := game.traveler.global_position.x
		game.traveler.move_and_slide()
		if game.traveler.global_position.x > 640.0:
			game.traveler.velocity.x = -Ch1Pure2DMain.MOVE_SPEED
		elif game.traveler.global_position.x < 140.0:
			game.traveler.velocity.x = Ch1Pure2DMain.MOVE_SPEED
		game._animate_traveler_sprite(1.0 / 60.0, dir_s, absf(game.traveler.global_position.x - px_prev))
		await physics_frame
		if f_idx == 180 or f_idx == 420 or f_idx == 599:
			await RenderingServer.frame_post_draw
			var probe_img := get_root().get_texture().get_image()
			if not _check_image_zero_nan_and_no_black_bars(probe_img):
				stress_zero_nan_ok = false
	var star_arc_faded_back_ok := star_arc_triggered_ok and (game._star_arc_reveal_cur < 0.05)

	# =========================================================================
	# SECTION 1-1 (`1-1a` + `1-1b` + Hidden Ink Seal `#1`)
	# =========================================================================
	game.jump_to_section(1)
	game.reset_collected_seals()
	await _wait_physics(8)

	await _walk_to_x(1055.0, 260)
	game.set_sun_angle(82.0)
	game.shadow_engine.update_all_shadows(0.016)
	var c11a := game.shadow_engine.get_caster("c11a_first_pine")
	var unbridged_1_1a_blocks_ok := (not c11a.is_bridged)

	game.set_sun_angle(28.0, true)
	game._star_arc_reveal_cur = 0.90
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(1185.0, 120)

	# Show readable `#364449` sun prompt in `phase_a_1_1_wave_hills.jpg` to verify Section 0 #2 & #3!
	if game.tutorial_move_holder != null:
		game.tutorial_move_holder.visible = false
	game._tutorial_sun_ref_deg = game.sun_angle_deg
	game._tutorial_sun_dismissed = false
	game._tutorial_sun_pulse_cur = 1.0
	if game.tutorial_sun_holder != null:
		game.tutorial_sun_holder.visible = true
		game.tutorial_sun_holder.modulate.a = 1.0
	game.manual_camera_override = false
	game._snap_camera_to_traveler()
	game._star_arc_reveal_cur = 0.90
	game._update_sky_sun_shader()
	await _wait_frames(8)
	await _save_shot("phase_a_1_1_wave_hills.jpg", 215)
	game._tutorial_sun_dismissed = true
	if game.tutorial_sun_holder != null:
		game.tutorial_sun_holder.visible = false

	var s11a_crossed_ok := await _walk_to_x(2210.0, 380)

	# 1-1b Step 1: Left low sun (< 45°) onto Central Solitary Stone (`X = 2650, Y = 486`)
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var s11b_reached_stone_ok := await _walk_to_x(2650.0, 220)

	# 1-1b Step 2: Reverse sun across sky dome (`152° > 125°`) -> Left shadow retracts, Right high pine projects uphill leftward shadow!
	game.set_sun_angle(152.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c11b_l := game.shadow_engine.get_caster("c11b_left_pine")
	var c11b_r := game.shadow_engine.get_caster("c11b_right_high_pine")
	var s11b_optical_reversal_ok := (not c11b_l.is_bridged) and c11b_r.is_bridged

	# Capture Phase B Keyframe 1: `shots/phase_b_1_1b_crag_reversal.jpg` (< 220 KB)
	_frame_gris_panel_shot(2510.0, 486.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.88
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_b1 := await _save_shot("phase_b_1_1b_crag_reversal.jpg", 215)
	game.manual_camera_override = false

	var s11b_climbed_plateau_ok := await _walk_to_x(3140.0, 280)
	s11b_climbed_plateau_ok = s11b_climbed_plateau_ok and (game.traveler.global_position.y <= 430.0)

	# Hidden Ink Seal #1 (`seal_1_spire` at `(1935, 386)`): Fold back from summit & pull extreme right low sun (`164°`)!
	await _walk_to_x(2650.0, 280)
	# Showcase unlocked Zone 0 Early-Spring tender green bloom + Solitary Stone optical reversal for Panel 1 (`raw_ch1_p1_slope.png`)!
	game._zone_bloom_cur.x = 1.0
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", game._zone_bloom_cur)
	_frame_gris_panel_shot(2510.0, 486.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.88
	game._update_sky_sun_shader()
	await _wait_frames(8)
	await _save_shot("raw_ch1_p1_slope.png")
	game.manual_camera_override = false
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(2215.0, 260)

	game.set_sun_angle(164.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(1985.0, 180)
	await _hop_toward_x(1945.0, 90)
	await _wait_physics(6)
	var seal_1_collected_ok := game.is_seal_collected("seal_1_spire") and (game.get_collected_seal_count() == 1)

	# Return across 1-1b to Summit (`3140`)
	await _walk_to_x(2215.0, 180)
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(2650.0, 240)
	game.set_sun_angle(152.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(3140.0, 260)
	print("[PHASE B] 1-1 ok: 11a=", s11a_crossed_ok, " stone=", s11b_reached_stone_ok, " rev=", s11b_optical_reversal_ok, " climb=", s11b_climbed_plateau_ok, " seal1=", seal_1_collected_ok)

	# =========================================================================
	# SECTION 1-2 (`1-2a` Lock + Bird Rescue + Hidden Ink Seal `#2` + `1-2b` Dual Pines)
	# =========================================================================
	await _walk_to_x(4952.0, 680)
	# Verify Upper Cliff Lock Anti-Skip: jumping rightward from `(4952, 470)` drops into valley (`Y > 502`, `X < 5200`), cannot skip to `6340`!
	await _hop_toward_x(5085.0, 90)
	var upper_lock_blocks_skip_ok := (game.traveler.global_position.x < 5220.0) and (game.traveler.global_position.y >= 502.0)

	await _walk_to_x(5092.0, 160)
	game.set_sun_angle(30.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)

	# Refresh `phase_a_1_2_valley.jpg` showcasing Section 0 #1 wet celadon watercolor shoreline & rounded river pebbles!
	_frame_gris_panel_shot(5560.0, 565.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.75
	game._update_sky_sun_shader()
	await _wait_frames(8)
	await _save_shot("phase_a_1_2_valley.jpg", 215)
	game.manual_camera_override = false

	# Cross Creek 1 -> Rescue Spirit Bird (`X = 5515`)
	await _walk_to_x(5495.0, 220)
	var rescue_res := game.try_context_interact()
	await create_timer(0.55).timeout
	var bird_rescued_ok := game.bird_rescued and (rescue_res == "rescued_bird")

	# Cross Creek 2 (`sun 154°`) -> Command Spirit Bird to bend Hidden Shoal Soft Branch (`<= 48px` magnetic snap) -> Collect Hidden Seal #2!
	game.set_sun_angle(154.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(5885.0, 220)

	var sh_tip := (game.pine_1_2_hidden_branch_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	var cmd_hid := game.command_spirit_bird_at(sh_tip + Vector2(18.0, -14.0), false)
	await create_timer(0.48).timeout
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c12_hid := game.shadow_engine.get_caster("c12_hidden_shoal_pine")
	await _walk_to_x(5788.0, 140)
	await _hop_toward_x(5755.0, 90)
	await _wait_physics(6)
	var seal_2_collected_ok := (cmd_hid == "shoal_hidden_branch") and c12_hid.is_bridged and game.is_seal_collected("seal_2_shoal_ledge") and (game.get_collected_seal_count() == 2)

	# Ascend to `1-2b` (`6295`) -> Unbent anti-skip check -> Mouse-pointed `18°` branch bend relay across abyss!
	var returned_to_high_cliff_ok := await _walk_to_x(6295.0, 420)
	game.set_sun_angle(22.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c12_left := game.shadow_engine.get_caster("c12_left_slender_pine")
	var unbent_falls_short_ok := (not c12_left.is_bridged)

	var l_tip := (game.pine_1_2_left_branch_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	game.command_spirit_bird_at(l_tip + Vector2(-16.0, 12.0), false)
	await create_timer(0.48).timeout
	game.shadow_engine.update_all_shadows(0.016)
	var left_branch_bent_ok := c12_left.is_bridged and (game.pine_1_2_left_branch_pivot.rotation_degrees >= 16.5)
	var reached_crag_ok := await _walk_to_x(6845.0, 320)

	var r_tip := (game.pine_1_2_right_branch_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	game.command_spirit_bird_at(r_tip + Vector2(14.0, 10.0), false)
	game.set_sun_angle(154.0, true)
	await create_timer(0.52).timeout
	game.shadow_engine.update_all_shadows(0.016)
	var c12_right := game.shadow_engine.get_caster("c12_right_slender_pine")
	var right_reversed_ok := c12_right.is_bridged and (absf(game.pine_1_2_right_branch_pivot.rotation_degrees) >= 16.5)

	_frame_gris_panel_shot(6845.0, 488.0, Ch1Pure2DMain.ZOOM_VISTA)
	await _wait_frames(8)
	await _save_shot("raw_ch1_p2_dualpines.png")
	game.manual_camera_override = false

	var crossed_dual_pines_ok := await _walk_to_x(7420.0, 320)
	print("[PHASE B] 1-2 ok: lock=", upper_lock_blocks_skip_ok, " bird=", bird_rescued_ok, " seal2=", seal_2_collected_ok, " dual=", crossed_dual_pines_ok)

	# =========================================================================
	# SECTION 1-3 (`1-3a` Strong-Light Dissolve Aha + Hidden Seal `#3` + `1-3b` Cloud-Gate Bird Ferry)
	# =========================================================================
	await _walk_to_x(8435.0, 460)
	game.set_sun_angle(30.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)

	# Verify 0 floating shadow inside Cloud-Gate Cavern hollow archway (`X = 9820, Y = 490`)
	var c13_wall := game.shadow_engine.get_caster("c13_cloud_wall_pine")
	var hole_mask_empty := not game.shadow_engine.is_world_point_on_solid_cloud_wall(Vector2(9820.0, 490.0))
	var space_state := game.get_world_2d().direct_space_state
	var rq := PhysicsRayQueryParameters2D.create(Vector2(9820.0, 435.0), Vector2(9820.0, 545.0), 2)
	var ray_hit := space_state.intersect_ray(rq)
	var zero_floating_shadow_ok := c13_wall.last_cloud_gap_severed and (not c13_wall.is_bridged) and hole_mask_empty and ray_hit.is_empty()

	# Pick up Cinnabar Lantern in Low Pavilion (`X = 8460`)
	await _walk_to_x(8458.0, 80)
	var pick_res := game.try_context_interact()
	await _wait_physics(4)
	var lantern_pickup_ok := (pick_res == "picked_up_lantern") and game.has_lantern_unlocked and (game.lantern_state == "held")

	# `1-3a` STEP 1: Walk onto `1-3a` (`8735..9025`) HOLDING the lit Cinnabar Lantern -> Strong-Light Dissolve MUST melt bridge & block passage!
	var c13a := game.shadow_engine.get_caster("c13a_low_bridge_pine")
	await _walk_to_x(8732.0, 160)
	game._spawn_dissolve_vapor_puff(game.get_active_lantern_world_pos() + Vector2(20.0, 18.0))
	await _wait_physics(3)

	# Capture Phase B Keyframe 2: `shots/phase_b_1_3a_dissolve_aha.jpg` (< 220 KB)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(8810.0, 588.0, Ch1Pure2DMain.ZOOM_NORMAL)
	await _wait_frames(6)
	var img_b2 := await _save_shot("phase_b_1_3a_dissolve_aha.jpg", 215)
	await _save_shot("raw_ch1_p3_lowpav_lantern.png")
	game.manual_camera_override = false

	var held_cross_attempt := await _walk_to_x(9060.0, 135, false)
	await _hop_toward_x(9060.0, 48)
	await _wait_physics(22)
	var s13a_held_dissolve_blocked_ok := (
		(not held_cross_attempt)
		and c13a.last_dissolved_by_light
		and (not c13a.is_bridged)
		and (game.traveler.global_position.x < 9022.0)
		and (game.traveler.global_position.y >= 640.0)
	)

	# `1-3a` STEP 2: Walk back left to `8490`, press `F` to place lantern on ground -> cross empty-handed -> `Shift+R` Spirit Bird ferries lantern back!
	await _walk_to_x(8490.0, 340)
	var place_ground_res := game.try_context_interact()
	await _wait_physics(4)
	var s13a_ground_place_ok := (place_ground_res == "placed_lantern_on_ground") and (game.lantern_state == "ground") and c13a.is_bridged and (not c13a.last_dissolved_by_light)

	var s13a_empty_crossed_ok := await _walk_to_x(9065.0, 260)
	var ferry_13a_res := game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.20).timeout
	await _wait_physics(6)
	var s13a_bird_ferry_returned_ok := (ferry_13a_res == "fetched_placed_lantern_to_hand") and (game.lantern_state == "held") and game.carrying_lantern

	# Hidden Ink Seal `#3` (`seal_3_cavern_niche` at `(9845, 456)`): Free ground lantern placement on cavern-mouth meadow (`X = 9555, Y = 588`)!
	await _walk_to_x(9555.0, 240)
	game._facing_right = true
	var c13_niche := game.shadow_engine.get_caster("c13_niche_dwarf_pine")
	var niche_unlit_ok := (not c13_niche.is_bridged)
	var place_niche_res := game.try_context_interact()
	await _wait_physics(4)
	var niche_lit_ok := (place_niche_res == "placed_lantern_on_ground") and c13_niche.exempt_dissolve and c13_niche.is_bridged
	await _walk_to_x(9845.0, 220)
	await _wait_physics(6)
	var seal_3_collected_ok := niche_unlit_ok and niche_lit_ok and game.is_seal_collected("seal_3_cavern_niche") and (game.get_collected_seal_count() == 3)

	# Retrieve ground lantern & walk back to `9145` to hop onto `s13_cloud_gate_upper_ramp` (`9195, Y=535`)!
	await _walk_to_x(9568.0, 200)
	var pick_niche_res := game.try_context_interact()
	var retrieved_niche_lamp_ok := (pick_niche_res == "picked_up_placed_lantern") and (game.lantern_state == "held")
	await _walk_to_x(9145.0, 260)
	await _hop_toward_x(9235.0, 85)

	# `1-3b` STEP 1: Ascend upper ramp to Natural Stone Hook (`X = 9616, Y = 413`), press `F` (`<= 44px` magnetic hook hang!)
	# -> 3× giant pine shadow (`exempt_dissolve = true`) arches onto Central Cavern-Top Solid Rock Ridge (`X = 9698, Y = 354`)!
	await _walk_to_x(9616.0, 260)
	var hang_hook_res := game.try_context_interact()
	await _wait_physics(4)
	var s13b_hook_3x_exempt_ok := (
		(hang_hook_res == "hung_lantern_on_hook_1_3b")
		and (game.lantern_state == "hook_1_3b")
		and c13_wall.exempt_dissolve
		and (c13_wall.last_magnification >= 2.65)
		and c13_wall.is_bridged
	)

	var reached_cavern_ridge_ok := await _walk_to_x(9698.0, 160)
	reached_cavern_ridge_ok = reached_cavern_ridge_ok and (game.traveler.global_position.y <= 364.0)

	# `1-3b` STEP 2: Dial sun `26°` for Right Span -> verify Hook Lantern `R_dissolve` melts Right-Span lower end & blocks jump/walk!
	game.set_sun_angle(26.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c13b_right := game.shadow_engine.get_caster("c13b_right_span_pine")
	var hook_dissolves_right_span_flags_ok := c13b_right.last_dissolved_by_light and (not c13b_right.is_bridged)

	# Physically prove even a running jump off the Central Rock Ridge cannot cross while lantern stays on hook!
	await _hop_toward_x(9920.0, 65)
	var hook_blocks_right_span_jump_ok := hook_dissolves_right_span_flags_ok and (game.traveler.global_position.x < 10040.0) and (game.traveler.global_position.y > 420.0)

	# Re-climb `3×` giant pine shadow back onto Central Cavern-Top Solid Rock Ridge (`X = 9698, Y = 354`)
	await _walk_to_x(9145.0, 380)
	await _hop_toward_x(9235.0, 85)
	await _walk_to_x(9698.0, 320)

	# `1-3b` STEP 3: Point at High Pavilion Hover Anchor (`(10275, 196)`, `<= 48px` magnetic snap) & command Spirit Bird (`R`)!
	var ferry_13b_res := game.command_spirit_bird_at(Ch1LevelLayout.HIGH_PAVILION_HOVER_POS + Vector2(12.0, -10.0), false)
	await create_timer(1.25).timeout
	await _wait_physics(6)
	var right_span_condensed_ok := (ferry_13b_res == "bird_ferry_from_placed") and (game.lantern_state == "bird") and (not c13b_right.last_dissolved_by_light) and c13b_right.is_bridged

	# Capture Phase B Keyframe 3: `shots/phase_b_1_3b_bird_ferry.jpg` (< 220 KB) + refreshed `phase_a_1_3_cloud_gate.jpg`
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(9960.0, 382.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.78
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_b3 := await _save_shot("phase_b_1_3b_bird_ferry.jpg", 215)
	await _save_shot("phase_a_1_3_cloud_gate.jpg", 215)
	await _save_shot("raw_ch1_p4_giant_shadow.png")
	game.manual_camera_override = false

	# Walk empty-handed across condensed Right-Span Sunlight Shadow onto High Pavilion (`X = 10355, Y = 286`) -> Spirit Bird hands lantern back!
	var climbed_high_pavilion_ok := await _walk_to_x(10355.0, 340)
	climbed_high_pavilion_ok = climbed_high_pavilion_ok and (game.traveler.global_position.y <= 296.0)
	await create_timer(0.75).timeout
	await _wait_physics(6)
	var pavilion_bird_handoff_ok := (game.lantern_state == "held") and game.carrying_lantern
	print("[PHASE B] 1-3 ok: 13a_block=", s13a_held_dissolve_blocked_ok, " 13a_ferry=", s13a_bird_ferry_returned_ok, " seal3=", seal_3_collected_ok, " 13b_block=", hook_blocks_right_span_jump_ok, " 13b_condense=", right_span_condensed_ok, " handoff=", pavilion_bird_handoff_ok)

	# =========================================================================
	# SECTION 1-4 (`11600 .. 15600`): Phase C Dual-Time (`1-4a` + `1-4b` + Hidden Seal `#4` + `R_time_anchor` + Anti-Crush + Finale Mirror)
	# =========================================================================
	# 1. Walk across the big GRIS wavy breather hills (`10355 -> 13275`), verifying natural entry sets Dusk Ruin (`era_t = 1.0`)!
	var reached_14a_bridgehead_ok := await _walk_to_x(13275.0, 1280)
	await _wait_physics(16)
	var pre_ent := game.get_dual_time_entity("bridge_1_4a_pre_pagoda")
	var door_14a_ent := game.get_dual_time_entity("door_1_4a_pagoda_entry")
	var post_ent := game.get_dual_time_entity("bridge_1_4b_grand_flying_arch")
	var gate_14b_ent := game.get_dual_time_entity("gate_1_4b_far_shore_pass")

	# Prove `1-4a` Dusk collapsed Pre-Pagoda Bridge physically blocks crossing!
	var dusk_pre_blocked_attempt := await _walk_to_x(13555.0, 125)
	var s14a_dusk_bridge_blocks_ok := (game.global_era_t >= 0.95) and (not bool(pre_ent.get("collider_solid", true))) and (not dusk_pre_blocked_attempt)
	await _walk_to_x(13275.0, 140)

	# 2. `1-4a` Step 1: Dial Sun to Morning Prosperity (`34° <= 52°`, `era_t -> 0.0`) -> Bridge reforms!
	#    Walk across HOLDING the lit Cinnabar Lantern (`carrying_lantern == true` -> `time_anchor_active == false` sleeping!)
	#    and prove Morning closed Pagoda 1st-Floor Door physically blocks rightward entry!
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	var held_time_anchor_sleeps_ok := game.carrying_lantern and (not game.time_anchor_active)
	var morning_door_attempt := await _walk_to_x(13665.0, 220)
	var s14a_morning_cross_and_door_blocks_ok := (
		held_time_anchor_sleeps_ok
		and (game.global_era_t <= 0.05)
		and bool(pre_ent.get("collider_solid", false))
		and (not morning_door_attempt)
		and bool(door_14a_ent.get("door_closed", false))
		and (game.traveler.global_position.x >= 13585.0 and game.traveler.global_position.x < 13626.0)
	)

	# 3. `1-4a` Step 2: Standing on Pagoda 1st-Floor Terrace, dial Sun to Dusk Ruin (`142° >= 128°`, `era_t -> 1.0`)
	#    -> Pagoda Door crumbles open & Collapsed Eave Ramp (`536 -> 326` = 210px) deploys!
	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	var climbed_mid_eave_ok := await _walk_to_x(13752.0, 190)

	# Capture Phase C Keyframe 2: `shots/phase_c_1_4a_dusk_ruin_pagoda.jpg` (< 220 KB, Dusk Ruined Pagoda, Collapsed Bridges & Eave Ramp!)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(13860.0, 485.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.85
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_c1 := await _save_shot("phase_c_1_4a_dusk_ruin_pagoda.jpg", 215)
	game.manual_camera_override = false

	# 4. HIDDEN INK SEAL `#4` (`seal_4_pagoda_west_eave` at `(13165, 300)` -> `隐墨 · 肆 / 肆`!):
	#    Branch left onto West-Wing Balcony, dial Morning (`34°`), step onto `step_1_4_seal4_prosperous_pad`,
	#    press `F` to freeze pad in Morning (`R_time_anchor = 250px`), dial Dusk (`142°`) to collapse upper beam, hop & collect Seal #4!
	await _walk_to_x(13555.0, 170)
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	await _walk_to_x(13485.0, 120)
	await _wait_physics(6)
	game._facing_right = true
	var place_seal4_res := game.try_context_interact()
	await _wait_physics(6)
	var pad_seal4_ent := game.get_dual_time_entity("step_1_4_seal4_prosperous_pad")
	var beam_seal4_ent := game.get_dual_time_entity("beam_1_4_seal4_ruined_beam")
	var seal4_frozen_morning_ok := (place_seal4_res == "placed_lantern_on_ground") and game.time_anchor_active and (game.frozen_era_t <= 0.05)

	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	var seal4_dual_state_ok := (
		seal4_frozen_morning_ok
		and bool(pad_seal4_ent.get("is_anchored", false))
		and bool(pad_seal4_ent.get("collider_solid", false))
		and (not bool(beam_seal4_ent.get("is_anchored", true)))
		and bool(beam_seal4_ent.get("collider_solid", false))
	)
	await _walk_to_x(13440.0, 80)
	await _hop_toward_x(13365.0, 85)
	await _walk_to_x(13165.0, 200)
	await _wait_physics(8)
	var seal_4_collected_ok := seal4_dual_state_ok and game.is_seal_collected("seal_4_pagoda_west_eave") and (game.get_collected_seal_count() == 4)

	# Recall lantern (`Shift+R`), return via Morning terrace & Dusk 210px climb to Pagoda Mid-Tier East Gallery (`X = 13845, Y = 326`)!
	game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.25).timeout
	await _wait_physics(8)
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	await _walk_to_x(13600.0, 260)
	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	var climbed_pagoda_gallery_ok := await _walk_to_x(13845.0, 280)
	climbed_pagoda_gallery_ok = climbed_pagoda_gallery_ok and climbed_mid_eave_ok and (game.traveler.global_position.y <= 338.0)

	# 5. `1-4b` GRAND CLIMAX (`R_time_anchor` Spirit Bird Freeze on Dusk Stone Pass Gate + Morning Grand Flying Bridge!):
	await _walk_to_x(13942.0, 140)
	var dusk_flying_bridge_collapsed_ok := (not bool(post_ent.get("collider_solid", true))) and (not bool(gate_14b_ent.get("door_closed", true)))

	# Point at Far-Shore Stone Pass Gate Hover Anchor (`(14468, 368)`, `<= 48px` magnetic snap) & command Spirit Bird (`R`) in Dusk!
	var cmd_14b_res := game.command_spirit_bird_at(Ch1LevelLayout.GATE_1_4_HOVER_POS + Vector2(12.0, -10.0), false)
	await create_timer(1.15).timeout
	await _wait_physics(10)
	var bird_froze_dusk_gate_ok := (
		(cmd_14b_res == "bird_ferry_from_hand")
		and (game.lantern_state == "bird")
		and game.time_anchor_active
		and (game.frozen_era_t >= 0.95)
		and bool(gate_14b_ent.get("is_anchored", false))
	)

	# Dial Sun back to Morning Prosperity (`20° <= 52°`, `global_era_t -> 0.0`, sun glowing in open sky left of pagoda spire 1:1 with benchmark!):
	# -> Grand Flying Bridge condenses SOLID while Golden-Cinnabar Halo keeps Stone Pass Gate FROZEN OPEN!
	game.set_sun_angle(20.0, true)
	await _wait_physics(28)
	var dual_era_coexist_ok := (
		bird_froze_dusk_gate_ok
		and (game.global_era_t <= 0.05)
		and bool(post_ent.get("collider_solid", false))
		and bool(gate_14b_ent.get("is_anchored", false))
		and (not bool(gate_14b_ent.get("door_closed", true)))
	)

	# Walk traveler empty-handed onto the soaring Morning Grand Flying Stone Arch Bridge (`X = 14125`)!
	var on_flying_bridge_ok := await _walk_to_x(14125.0, 220)
	game.manual_camera_override = false
	game._snap_camera_to_traveler()
	game._star_arc_reveal_cur = 0.88
	game._update_sky_sun_shader()
	await _wait_frames(8)

	var m_vista_1_4 := _measure_traveler_screen_metrics()
	var vista_height_ok: bool = (float(m_vista_1_4["height_pct"]) >= 5.2 and float(m_vista_1_4["height_pct"]) <= 6.2)
	var vista_y_band_ok: bool = (float(m_vista_1_4["foot_screen_y_pct"]) >= 66.0 and float(m_vista_1_4["foot_screen_y_pct"]) <= 76.0)

	# Capture Phase C Keyframe 1: `shots/phase_c_1_4b_time_anchor_climax.jpg` (< 220 KB, 1:1 with `yinggu_1_4_cantagudu_concept`!)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	game._facing_right = true
	game.traveler_sprite.flip_h = false
	game.traveler_sprite.frame = 3
	_frame_gris_panel_shot(13970.0, 485.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.90
	game._time_anchor_halo_reveal = 1.0
	if game.world_lantern_time_halo_rect != null and game.world_lantern_time_halo_mat != null:
		game.world_lantern_time_halo_rect.visible = true
		game.world_lantern_time_halo_mat.set_shader_parameter("u_reveal", 1.0)
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_c2 := await _save_shot("phase_c_1_4b_time_anchor_climax.jpg", 215)
	await _save_shot("phase_a_1_4_white_pagoda.jpg", 215)
	await _save_shot("raw_ch1_p5_stream_bridge.png")
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	# 6. Verify Anti-Crush Safe Push-Out inside Stone Pass Gate doorway (`X = 14533`), then re-open & pass through to Finale Great Cliff!
	var stepped_into_open_gate_ok := await _walk_to_x(14533.0, 280)
	game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.15).timeout
	await _wait_physics(12)
	var anti_crush_pushout_ok := (
		stepped_into_open_gate_ok
		and (int(gate_14b_ent.get("anti_crush_triggered_count", 0)) >= 1)
		and bool(gate_14b_ent.get("door_closed", false))
		and (absf(game.traveler.global_position.x - Ch1LevelLayout.STONE_GATE_POS.x) >= 22.0)
	)

	if game.traveler.global_position.x < Ch1LevelLayout.STONE_GATE_POS.x:
		await _walk_to_x(14380.0, 140)
		game.set_sun_angle(142.0, true)
		await _wait_physics(28)
		game.command_spirit_bird_at(Ch1LevelLayout.GATE_1_4_HOVER_POS, false)
		await create_timer(1.10).timeout
		await _wait_physics(8)
		game.set_sun_angle(32.0, true)
		await _wait_physics(28)

	var reached_finale_cliff_ok := await _walk_to_x(15140.0, 620)
	await create_timer(1.30).timeout
	game._update_contextual_prompt()
	var post_gate_bird_handoff_ok := (game.lantern_state == "held") and game.carrying_lantern
	var finale_zero_spoiler_ok := (
		game.finale_1_4_triggered
		and game.finale_holder.visible
		and (not game.has_mountain_mirror)
		and (not ("Tab" in game.world_prompt_label.text))
	)
	print("[PHASE C] 1-4 ok: 14a_dusk_blk=", s14a_dusk_bridge_blocks_ok, " 14a_morn_door=", s14a_morning_cross_and_door_blocks_ok, " climb=", climbed_pagoda_gallery_ok, " seal4=", seal_4_collected_ok, " 14b_coexist=", dual_era_coexist_ok, " anticrush=", anti_crush_pushout_ok, " finale=", reached_finale_cliff_ok and post_gate_bird_handoff_ok)

	# Ensure background threaded 3D Taohuayuan preload finishes cleanly while in `1-4`
	for _pw in range(90):
		if game._thy3d_preload_ready:
			break
		await process_frame

	var all_4_zones_spring_bloom_ok := (
		game.zone_bloom_unlocked.size() == 4
		and game.zone_bloom_unlocked[0]
		and game.zone_bloom_unlocked[1]
		and game.zone_bloom_unlocked[2]
		and game.zone_bloom_unlocked[3]
	)
	# Force full converged bloom (`1.0`) for crisp Phase D final bloom showcase screenshot (`shots/phase_d_final_1_4_bloom.jpg`)
	game._zone_bloom_cur = Vector4.ONE
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", Vector4.ONE)

	var audio_4stems_sync_ready_ok := (
		game.bgm_sync_stream != null
		and game.bgm_sync_stream.stream_count == 4
		and game.bgm_player != null
		and game.bgm_player.bus == &"BGM"
		and game.bgm_player.playing
		and game.get_bgm_stem_volume_db(0) >= -0.5
		and game._stem_goal_lin[1] >= 0.95
		and game._stem_goal_lin[2] >= 0.95
		and game._stem_goal_lin[3] >= 0.95
	)
	var sfx_12_cc0_wired_ok := (
		game.sfx_stone_step_player != null
		and (game.sfx_stone_step_player.stream is AudioStreamRandomizer)
		and (game.sfx_stone_step_player.stream as AudioStreamRandomizer).streams_count == 3
		and game.sfx_ink_step_player != null
		and (game.sfx_ink_step_player.stream is AudioStreamRandomizer)
		and (game.sfx_ink_step_player.stream as AudioStreamRandomizer).streams_count == 2
		and game.sfx_lantern_player != null
		and game.sfx_bird_fly_player != null
		and game.sfx_bird_player != null
		and game.sfx_shadow_dissolve_player != null
		and game.sfx_era_shift_player != null
		and game.sfx_seal_collect_player != null
		and game.sfx_chime_player != null
	)
	var thy3d_async_preload_ready_ok := (
		game._thy3d_preload_requested
		and game._thy3d_preload_ready
		and game.taohuayuan_3d_world != null
		and (not game.taohuayuan_3d_world.visible)
		and (game.taohuayuan_3d_world.ui_layer != null and not game.taohuayuan_3d_world.ui_layer.visible)
	)

	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(14980.0, 534.0, Ch1Pure2DMain.ZOOM_VISTA)
	await _wait_frames(10)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	await _save_shot("raw_ch1_p6b_finale_cliff.png")

	# Capture Phase D Final Full-Scroll Early-Spring Celadon Bloom Keyframe (`shots/phase_d_final_1_4_bloom.jpg`, < 220 KB):
	# Framing the Soaring Tilted White Pagoda, Morning Grand Flying Bridge, Stone Pass Gate, Early-Spring Celadon-Bloomed hills,
	# Traveler with Cinnabar Lantern & Spirit Bird, and Finale Great Cliff golden celestial threads!
	game.finale_holder.visible = false
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	game.set_sun_angle(22.0, true)
	game._update_1_4_dual_time_system(0.016, true)
	game.traveler.global_position = Vector2(14685.0, 502.0)
	for _sb in range(8):
		game.traveler.velocity = Vector2(0.0, 120.0)
		game.traveler.move_and_slide()
		await physics_frame
	game.traveler.velocity = Vector2.ZERO
	game._facing_right = true
	game.traveler_sprite.flip_h = false
	game.traveler_sprite.frame = 3
	if game.spirit_bird != null:
		game.spirit_bird.global_position = game.traveler.global_position + Vector2(24.0, -56.0)
		game.spirit_bird.reset_physics_interpolation()
	_frame_gris_panel_shot(14360.0, 496.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.86
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_d_bloom := await _save_shot("phase_d_final_1_4_bloom.jpg", 215)
	game.finale_holder.visible = true
	game.manual_camera_override = false

	game.traveler.global_position = Vector2(15140.0, 520.0)
	for _sm in range(6):
		game.traveler.velocity = Vector2(0.0, 120.0)
		game.traveler.move_and_slide()
		await physics_frame
	game.traveler.velocity = Vector2.ZERO

	var mirror_pick_res := game.try_context_interact()
	game._update_contextual_prompt()
	var mirror_pickup_ok := (mirror_pick_res == "picked_up_mountain_mirror") and game.has_mountain_mirror and ("Tab" in game.world_prompt_label.text)

	# Panel 6A 100% 1:1 Close-up Detail Crop
	game.finale_1_4_triggered = false
	game.finale_holder.visible = false
	game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	game.traveler.global_position = Vector2(13160.0, 522.0)
	game._facing_right = true
	game.lantern_state = "held"
	game.bird_location = "shoulder"
	game._bird_is_flying = false
	game._sync_all_puzzle_visuals()
	for _s in range(8):
		game.traveler.velocity = Vector2(0.0, 120.0)
		game.traveler.move_and_slide()
		await physics_frame
	game.traveler.velocity = Vector2.ZERO
	game.traveler.reset_physics_interpolation()
	game._update_character_painting_integration(0.25)
	game._update_spirit_bird(0.016)
	if game.spirit_bird != null:
		game.spirit_bird.reset_physics_interpolation()
	game.traveler_sprite.frame = 0
	game.manual_camera_override = true
	game.cam_2d.zoom = Vector2(3.35, 3.35)
	game.cam_2d.position = Vector2(13172.0, 498.0)
	game.cam_2d.reset_physics_interpolation()
	game._update_sky_sun_shader()
	await _wait_frames(10)
	await _save_shot("raw_ch1_p6a_closeup_detail.png")

	var phase_c_shot_sizes_kb := {}
	var all_phase_c_shots_under_220kb := true
	for sname in [
		"phase_b_1_1b_crag_reversal.jpg",
		"phase_b_1_3a_dissolve_aha.jpg",
		"phase_b_1_3b_bird_ferry.jpg",
		"phase_c_1_4a_dusk_ruin_pagoda.jpg",
		"phase_c_1_4b_time_anchor_climax.jpg",
		"phase_d_final_1_4_bloom.jpg",
	]:
		var spath := shots_dir.path_join(sname)
		var bsz := FileAccess.get_file_as_bytes(spath).size() if FileAccess.file_exists(spath) else 999999
		phase_c_shot_sizes_kb[sname] = snappedf(float(bsz) / 1024.0, 0.1)
		if bsz <= 0 or bsz >= 220 * 1024:
			all_phase_c_shots_under_220kb = false

	var imgs_clean_ok := (
		_check_image_zero_nan_and_no_black_bars(img_b1)
		and _check_image_zero_nan_and_no_black_bars(img_b2)
		and _check_image_zero_nan_and_no_black_bars(img_b3)
		and _check_image_zero_nan_and_no_black_bars(img_c1)
		and _check_image_zero_nan_and_no_black_bars(img_c2)
		and _check_image_zero_nan_and_no_black_bars(img_d_bloom)
	)

	results = {
		"engine": "Godot " + Engine.get_version_info().get("string", "4.8"),
		"gpu": gpu_name,
		"driver": driver_name,
		"measured_fps": snappedf(measured_fps, 0.1),
		"fps_ge_60": measured_fps >= 60.0,
		"layout_graph_ok": layout_graph_ok,
		"zero_banned_legacy_assets": bool(asset_audit["zero_banned_legacy_assets"]),
		"all_gris_v2_heroes_mounted": bool(asset_audit["all_gris_v2_heroes_mounted"]),
		"backspace_reset_migration_ok": backspace_reset_ok,
		"star_arc_reveal_and_1_2s_fade_ok": star_arc_faded_back_ok,
		"gris_normal_1_1_metrics": m_normal_1_1,
		"gris_vista_1_4_metrics": m_vista_1_4,
		"gris_composition_and_600f_zero_nan_ok": (
			normal_height_ok
			and normal_y_band_ok
			and vista_height_ok
			and vista_y_band_ok
			and imgs_clean_ok
			and stress_zero_nan_ok
		),
		"p1_1_mist_cliff_and_crag_optical_reversal_ok": unbridged_1_1a_blocks_ok and s11a_crossed_ok and s11b_reached_stone_ok and s11b_optical_reversal_ok and s11b_climbed_plateau_ok,
		"p1_1_hidden_seal_1_collected_ok": seal_1_collected_ok,
		"p1_2_upper_lock_and_bird_rescue_ok": upper_lock_blocks_skip_ok and bird_rescued_ok,
		"p1_2_hidden_seal_2_collected_ok": seal_2_collected_ok,
		"p1_2b_unbent_anti_skip_and_18deg_dual_pines_ok": returned_to_high_cliff_ok and unbent_falls_short_ok and left_branch_bent_ok and reached_crag_ok and right_reversed_ok and crossed_dual_pines_ok,
		"p1_3a_held_lantern_dissolve_blocks_ok": lantern_pickup_ok and s13a_held_dissolve_blocked_ok,
		"p1_3a_ground_place_cross_and_bird_ferry_ok": s13a_ground_place_ok and s13a_empty_crossed_ok and s13a_bird_ferry_returned_ok,
		"p1_3_hidden_seal_3_cavern_niche_ok": seal_3_collected_ok and retrieved_niche_lamp_ok,
		"p1_3b_zero_float_and_hook_3x_self_exempt_ok": zero_floating_shadow_ok and s13b_hook_3x_exempt_ok and reached_cavern_ridge_ok,
		"p1_3b_hook_dissolve_blocks_and_bird_ferry_condenses_ok": hook_blocks_right_span_jump_ok and right_span_condensed_ok and climbed_high_pavilion_ok and pavilion_bird_handoff_ok,
		"p1_4a_dusk_bridge_morning_held_sleep_and_eave_climb_ok": reached_14a_bridgehead_ok and s14a_dusk_bridge_blocks_ok and s14a_morning_cross_and_door_blocks_ok and climbed_pagoda_gallery_ok,
		"p1_4_hidden_seal_4_reverse_gallery_ok": seal_4_collected_ok,
		"p1_4b_time_anchor_bird_freeze_and_flying_bridge_ok": dusk_flying_bridge_collapsed_ok and dual_era_coexist_ok and on_flying_bridge_ok,
		"p1_4_anti_crush_safe_pushout_ok": anti_crush_pushout_ok,
		"p1_4_finale_celestial_threads_and_mirror_ok": reached_finale_cliff_ok and post_gate_bird_handoff_ok and finale_zero_spoiler_ok and mirror_pickup_ok,
		"collected_seals_count": game.get_collected_seal_count(),
		"all_4_hidden_seals_collected_ok": game.get_collected_seal_count() == 4,
		"audio_4stems_sync_ready_ok": audio_4stems_sync_ready_ok,
		"sfx_12_cc0_wired_ok": sfx_12_cc0_wired_ok,
		"all_4_zones_spring_bloom_ok": all_4_zones_spring_bloom_ok,
		"thy3d_async_preload_ready_ok": thy3d_async_preload_ready_ok,
		"phase_c_shot_sizes_kb": phase_c_shot_sizes_kb,
		"all_phase_c_shots_under_220kb": all_phase_c_shots_under_220kb,
	}

	var jf := FileAccess.open(shots_dir.path_join("verify_ch1_2d_metrics.json"), FileAccess.WRITE)
	if jf != null:
		jf.store_string(JSON.stringify(results, "\t"))
		jf.close()

	print("=== CH1 PHASE D FINAL PURE 2D VERIFICATION RESULTS ===")
	print(JSON.stringify(results, "  "))

	var all_passed: bool = bool(
		results["fps_ge_60"]
		and results["layout_graph_ok"]
		and results["zero_banned_legacy_assets"]
		and results["all_gris_v2_heroes_mounted"]
		and results["backspace_reset_migration_ok"]
		and results["star_arc_reveal_and_1_2s_fade_ok"]
		and results["gris_composition_and_600f_zero_nan_ok"]
		and results["p1_1_mist_cliff_and_crag_optical_reversal_ok"]
		and results["p1_1_hidden_seal_1_collected_ok"]
		and results["p1_2_upper_lock_and_bird_rescue_ok"]
		and results["p1_2_hidden_seal_2_collected_ok"]
		and results["p1_2b_unbent_anti_skip_and_18deg_dual_pines_ok"]
		and results["p1_3a_held_lantern_dissolve_blocks_ok"]
		and results["p1_3a_ground_place_cross_and_bird_ferry_ok"]
		and results["p1_3_hidden_seal_3_cavern_niche_ok"]
		and results["p1_3b_zero_float_and_hook_3x_self_exempt_ok"]
		and results["p1_3b_hook_dissolve_blocks_and_bird_ferry_condenses_ok"]
		and results["p1_4a_dusk_bridge_morning_held_sleep_and_eave_climb_ok"]
		and results["p1_4_hidden_seal_4_reverse_gallery_ok"]
		and results["p1_4b_time_anchor_bird_freeze_and_flying_bridge_ok"]
		and results["p1_4_anti_crush_safe_pushout_ok"]
		and results["p1_4_finale_celestial_threads_and_mirror_ok"]
		and results["all_4_hidden_seals_collected_ok"]
		and results["audio_4stems_sync_ready_ok"]
		and results["sfx_12_cc0_wired_ok"]
		and results["all_4_zones_spring_bloom_ok"]
		and results["thy3d_async_preload_ready_ok"]
		and results["all_phase_c_shots_under_220kb"]
	)

	game.queue_free()
	await process_frame
	await process_frame
	quit(0 if all_passed else 2)
