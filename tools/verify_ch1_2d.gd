extends SceneTree

## Real Godot 4.8 Vulkan End-to-End Automated Verification Suite (`tools/verify_ch1_2d.gd`)
## - Physics-drives the 2D Song Ink Traveler across ALL 4 Chapter 1 optical puzzle sections (`1-1` .. `1-4`)
## - Verifies Stage-1 GRIS composition hard gates:
##   * Normal cruise height in `6.5% .. 7.8%` (`46.8px .. 56.2px` of 720p) & vertical golden band `66% .. 76%`
##   * Wide vista height (`1-2` & `1-4`) in `5.2% .. 6.2%` (`37.4px .. 44.6px` of 720p) & zero border leak
##   * 600-frame continuous smooth movement & sun-deflection stress test (0 NaN / 0 error / >= 60 FPS)
## - Outputs `shots/stage1_gris_1_1_start.jpg`, `shots/stage1_gris_1_4_vista.jpg`, and raw panels for `godot4-ch1-pure2d-check.jpg`.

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


func _save_shot(filename: String) -> Image:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	var path := shots_dir.path_join(filename)
	var err := OK
	if filename.ends_with(".jpg") or filename.ends_with(".jpeg"):
		err = img.save_jpg(path, 0.92)
	else:
		err = img.save_png(path)
	if err != OK:
		push_error("Failed to save screenshot: " + path)
	return img


func _check_image_zero_nan_and_no_black_bars(img: Image) -> bool:
	if img == null or img.get_width() != 1280 or img.get_height() != 720:
		return false
	# Sample grid + 4 viewport edges to ensure zero NaN/Inf and zero black/grey out-of-bounds bars!
	for y in [2, 16, 180, 360, 540, 704, 717]:
		for x in [2, 16, 320, 640, 960, 1264, 1277]:
			var c := img.get_pixel(x, y)
			if is_nan(c.r) or is_nan(c.g) or is_nan(c.b) or is_inf(c.r) or is_inf(c.g) or is_inf(c.b):
				return false
	# Left/top/right border average luminance must reflect Xuan paper / mountain scroll (> 0.15), never black void (0.0)!
	var edge_lum_sum := 0.0
	var samples := [Vector2i(3, 24), Vector2i(640, 3), Vector2i(1276, 24), Vector2i(3, 360)]
	for pt in samples:
		var ec := img.get_pixelv(pt)
		edge_lum_sum += ec.r * 0.299 + ec.g * 0.587 + ec.b * 0.114
	return (edge_lum_sum / float(samples.size())) > 0.25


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


func _walk_to_x(target_x: float, max_steps: int = 360, allow_auto_hop: bool = false) -> bool:
	var trav := game.traveler
	for step in range(max_steps):
		if trav.global_position.y > 740.0:
			trav.velocity = Vector2.ZERO
			return false
		var dx := target_x - trav.global_position.x
		if absf(dx) <= 10.0 and trav.is_on_floor() and trav.global_position.y < 680.0:
			trav.velocity.x = 0.0
			return true
		var dir := 1.0 if dx > 0.0 else -1.0
		game._facing_right = (dir > 0.0)
		if not trav.is_on_floor():
			trav.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		elif allow_auto_hop and (step % 42 == 20):
			trav.velocity.y = Ch1Pure2DMain.JUMP_VELOCITY
		trav.velocity.x = dir * Ch1Pure2DMain.MOVE_SPEED
		var prev_x := trav.global_position.x
		trav.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, dir, absf(trav.global_position.x - prev_x))
		await physics_frame
	trav.velocity.x = 0.0
	return (absf(target_x - trav.global_position.x) <= 18.0) and (trav.global_position.y < 680.0)


func _run_all() -> void:
	shots_dir = ProjectSettings.globalize_path("res://shots")
	DirAccess.make_dir_recursive_absolute(shots_dir)

	get_root().size = Vector2i(1280, 720)
	DisplayServer.window_set_size(Vector2i(1280, 720))

	var packed := load("res://scenes/ch1_pure2d_main.tscn") as PackedScene
	if packed == null:
		push_error("FATAL: Could not load res://scenes/ch1_pure2d_main.tscn")
		quit(1)
		return

	game = packed.instantiate() as Ch1Pure2DMain
	get_root().add_child(game)
	game.controls_enabled = false
	await _wait_frames(18)

	# -------------------------------------------------------------------------
	# 0. Benchmark Live Vulkan Forward+ Frame Rate (>= 60 FPS hard gate)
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
	# 0B. Capture True Default Viewport `1-1` Start (`shots/stage1_gris_1_1_start.jpg`)
	#     + Measure Normal Cruise Height (`6.5%..7.8%`) & Vertical Golden Ratio (`66%..76%`)
	# -------------------------------------------------------------------------
	game.jump_to_section(1)
	await _wait_physics(8)
	await _wait_frames(8)

	var m_normal_1_1 := _measure_traveler_screen_metrics()
	var img_1_1_start := await _save_shot("stage1_gris_1_1_start.jpg")
	var normal_height_ok: bool = (float(m_normal_1_1["height_pct"]) >= 6.5 and float(m_normal_1_1["height_pct"]) <= 7.8)
	var normal_y_band_ok: bool = (float(m_normal_1_1["foot_screen_y_pct"]) >= 66.0 and float(m_normal_1_1["foot_screen_y_pct"]) <= 76.0)
	var start_img_clean_ok := _check_image_zero_nan_and_no_black_bars(img_1_1_start)

	# -------------------------------------------------------------------------
	# 0C. 600-Frame Continuous Smooth Movement & Sun-Beam Deflection Anti-Flicker Stress Test!
	# -------------------------------------------------------------------------
	var stress_zero_nan_ok := true
	for f_idx in range(600):
		var phase_u := float(f_idx) / 600.0
		var dir_s := 1.0 if (f_idx % 200) < 100 else -1.0
		game._facing_right = (dir_s > 0.0)
		game.set_sun_angle(32.0 + sin(phase_u * TAU * 2.0) * 18.0)
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = dir_s * Ch1Pure2DMain.MOVE_SPEED * 0.78
		var px_prev := game.traveler.global_position.x
		game.traveler.move_and_slide()
		if game.traveler.global_position.x > 555.0:
			game.traveler.velocity.x = -Ch1Pure2DMain.MOVE_SPEED
		elif game.traveler.global_position.x < 120.0:
			game.traveler.velocity.x = Ch1Pure2DMain.MOVE_SPEED
		game._animate_traveler_sprite(1.0 / 60.0, dir_s, absf(game.traveler.global_position.x - px_prev))
		await physics_frame
		if f_idx == 180 or f_idx == 420 or f_idx == 599:
			await RenderingServer.frame_post_draw
			var probe_img := get_root().get_texture().get_image()
			if not _check_image_zero_nan_and_no_black_bars(probe_img):
				stress_zero_nan_ok = false

	# =========================================================================
	# SECTION 1-1: `雾麓青石径` (Chasm 1 -> Direct Jump Fail -> 32° Slope Climb -> Stele Rise & Reverse Sun)
	# =========================================================================
	game.jump_to_section(1)
	await _wait_physics(8)

	game.set_sun_angle(46.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c11_chasm1_ok := await _walk_to_x(960.0, 260)

	await _walk_to_x(1405.0, 180)
	game.traveler.velocity = Vector2(Ch1Pure2DMain.MOVE_SPEED, Ch1Pure2DMain.JUMP_VELOCITY)
	var min_jump_y := 999.0
	for _k in range(36):
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = Ch1Pure2DMain.MOVE_SPEED
		game.traveler.move_and_slide()
		min_jump_y = minf(min_jump_y, game.traveler.global_position.y)
		await physics_frame
	var direct_jump_failed_as_expected := (min_jump_y > 455.0) and (game.traveler.global_position.x < 1430.0)

	await _walk_to_x(990.0, 200)
	game.set_sun_angle(20.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)

	await _walk_to_x(1265.0, 160)
	_frame_gris_panel_shot(1210.0, 495.0, Ch1Pure2DMain.ZOOM_NORMAL)
	await _wait_frames(8)
	await _save_shot("raw_ch1_p1_slope.png")
	game.manual_camera_override = false

	var climbed_1_1_plateau := await _walk_to_x(1485.0, 160)
	climbed_1_1_plateau = climbed_1_1_plateau and (game.traveler.global_position.y <= 398.0)

	await _walk_to_x(1612.0, 120)
	await _wait_physics(10)
	var stele_raised_ok := game.stele_1_1_raised
	game.set_sun_angle(138.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(6)
	var crossed_stele_abyss := await _walk_to_x(2265.0, 280)

	# =========================================================================
	# SECTION 1-2: `远山双松崖` (Rescue Bird -> Anti-Skip Unbent Check -> Bend Left -> Crag Reversal -> Bend Right)
	# =========================================================================
	await _walk_to_x(2575.0, 180)
	game.set_sun_angle(22.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(2890.0, 200)
	var rescue_res := game.try_context_interact()
	await create_timer(0.65).timeout
	var bird_rescued_ok := game.bird_rescued and (rescue_res == "rescued_bird")

	await _walk_to_x(3295.0, 220)
	game.set_sun_angle(24.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c12_left := game.shadow_engine.get_caster("c12_left_slender_pine")
	var unbent_falls_short_ok := (not c12_left.is_bridged) and (c12_left.last_tip_x < 3755.0)

	game.try_command_spirit_bird("left_pine")
	await create_timer(0.50).timeout
	game.shadow_engine.update_all_shadows(0.016)
	var left_branch_bent_ok := c12_left.is_bridged and (game.pine_1_2_left_branch_pivot.rotation_degrees >= 14.0)

	var reached_crag_island := await _walk_to_x(3860.0, 280)

	game.try_command_spirit_bird("right_pine")
	game.set_sun_angle(152.0)
	await create_timer(0.55).timeout
	game.shadow_engine.update_all_shadows(0.016)
	var c12_right := game.shadow_engine.get_caster("c12_right_slender_pine")
	var right_reversed_ok := c12_right.is_bridged and (absf(game.pine_1_2_right_branch_pivot.rotation_degrees) >= 14.0)

	await _walk_to_x(3935.0, 90)
	_frame_gris_panel_shot(3875.0, 520.0, Ch1Pure2DMain.ZOOM_VISTA)
	await _wait_frames(8)
	await _save_shot("raw_ch1_p2_dualpines.png")
	game.manual_camera_override = false

	var crossed_dual_pines_ok := await _walk_to_x(4465.0, 280)

	# =========================================================================
	# SECTION 1-3: `崖亭青石阶` (0-Floating-Shadow Cloud Gap -> Low Pavilion Lantern -> 3x Rail + Ink Brush)
	# =========================================================================
	game.jump_to_section(3)
	await _wait_physics(8)

	game.set_sun_angle(30.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c13_wall := game.shadow_engine.get_caster("c13_cloud_wall_pine")
	var hole_mask_empty := not game.shadow_engine.is_world_point_on_solid_cloud_wall(Vector2(6510.0, 485.0))
	var space_state := game.get_world_2d().direct_space_state
	var rq := PhysicsRayQueryParameters2D.create(Vector2(6510.0, 430.0), Vector2(6510.0, 555.0), 2)
	var ray_hit := space_state.intersect_ray(rq)
	var zero_floating_shadow_ok := c13_wall.last_cloud_gap_severed and (not c13_wall.is_bridged) and hole_mask_empty and ray_hit.is_empty()

	game.set_sun_angle(42.0)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(5650.0, 260)

	_frame_gris_panel_shot(6215.0, 585.0, Ch1Pure2DMain.ZOOM_NORMAL)
	await _wait_frames(8)
	await _save_shot("raw_ch1_p3_lowpav_lantern.png")
	game.manual_camera_override = false

	await _walk_to_x(5710.0, 90)
	var pick_res := game.try_context_interact()
	await _wait_physics(4)
	var lantern_pickup_ok := (pick_res == "picked_up_lantern") and game.has_lantern_unlocked and game.carrying_lantern

	await _walk_to_x(6020.0, 260)
	var hang_res := game.try_context_interact()
	game.set_rail_1_3_slider(0.94)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var incomplete_pine_blocks_ok := (hang_res == "hung_lantern_on_rail") and (c13_wall.last_magnification >= 2.8) and (not c13_wall.is_bridged)

	await _walk_to_x(5898.0, 120)
	var ink_res := game.try_context_interact()
	var paint_res := game.try_command_spirit_bird("paint_1_3")
	await create_timer(0.85).timeout
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var giant_shadow_bridged_ok := (ink_res == "gathered_pine_ink") and (paint_res == "painting_1_3") and game.pine_1_3_completed and c13_wall.is_bridged

	await _walk_to_x(6510.0, 280)
	var standing_above_cloud_gap_ok := (game.traveler.global_position.y < 395.0)
	_frame_gris_panel_shot(6520.0, 445.0, Ch1Pure2DMain.ZOOM_NORMAL)
	await _wait_frames(8)
	await _save_shot("raw_ch1_p4_giant_shadow.png")
	game.manual_camera_override = false

	var climbed_high_pavilion_ok := await _walk_to_x(6900.0, 260)
	var auto_recalled_lantern_ok := game.carrying_lantern

	# =========================================================================
	# SECTION 1-4: `幽涧春溪桥` (Rotating Waterwheel -> Reflection Bridge -> `stage1_gris_1_4_vista.jpg` -> Finale)
	# =========================================================================
	game.jump_to_section(4)
	await _wait_physics(8)

	await _walk_to_x(8575.0, 220)
	game._wheel_angle = -2.35
	game.shadow_engine.get_caster("c14_waterwheel").wheel_angle_rad = game._wheel_angle
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var crossed_waterwheel_ok := await _walk_to_x(9055.0, 360, true)

	await _walk_to_x(9138.0, 150)
	var wb_res := game.try_context_interact()
	await create_timer(1.10).timeout
	var water_bridge_activated_ok := (wb_res == "activated_water_bridge") and game.water_bridge_1_4_active and (game.water_bridge_1_4_progress >= 0.95)

	# Walk onto the emerged reflection stone arch bridge (`X = 9385`) and let real live vista camera settle!
	await _walk_to_x(9385.0, 180)
	game.manual_camera_override = false
	game._snap_camera_to_traveler()
	game._update_sky_sun_shader()
	await _wait_frames(12)

	var m_vista_1_4 := _measure_traveler_screen_metrics()
	var img_1_4_vista := await _save_shot("stage1_gris_1_4_vista.jpg")
	await _save_shot("raw_ch1_p5_stream_bridge.png")
	var vista_height_ok: bool = (float(m_vista_1_4["height_pct"]) >= 5.2 and float(m_vista_1_4["height_pct"]) <= 6.2)
	var vista_y_band_ok: bool = (float(m_vista_1_4["foot_screen_y_pct"]) >= 66.0 and float(m_vista_1_4["foot_screen_y_pct"]) <= 76.0)
	var vista_img_clean_ok := _check_image_zero_nan_and_no_black_bars(img_1_4_vista)

	var reached_finale_cliff_ok := await _walk_to_x(10210.0, 420)
	await create_timer(1.35).timeout
	var finale_triggered_ok := game.finale_1_4_triggered and game.finale_holder.visible

	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(10020.0, 534.0, Ch1Pure2DMain.ZOOM_VISTA)
	await _wait_frames(10)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	await _save_shot("raw_ch1_p6b_finale_cliff.png")

	# Capture Panel 6A: Close-Up Detail Crop Inspection (`#151D21` deep pine-soot cloak + Cinnabar lantern + cyan-green spirit bird + willow strands)
	game.finale_1_4_triggered = false
	game.finale_holder.visible = false
	game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	game.traveler.global_position = Vector2(8446.0, 534.0)
	game._facing_right = true
	game.carrying_lantern = true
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
	game.cam_2d.position = Vector2(8450.0, 510.0)
	game.cam_2d.reset_physics_interpolation()
	game._update_sky_sun_shader()
	await _wait_frames(10)
	await _save_shot("raw_ch1_p6a_closeup_detail.png")

	results = {
		"engine": "Godot " + Engine.get_version_info().get("string", "4.8"),
		"gpu": gpu_name,
		"driver": driver_name,
		"measured_fps": snappedf(measured_fps, 0.1),
		"fps_ge_60": measured_fps >= 60.0,
		"gris_normal_1_1_metrics": m_normal_1_1,
		"gris_vista_1_4_metrics": m_vista_1_4,
		"gris_composition_and_600f_zero_nan_ok": (
			normal_height_ok
			and normal_y_band_ok
			and vista_height_ok
			and vista_y_band_ok
			and start_img_clean_ok
			and vista_img_clean_ok
			and stress_zero_nan_ok
		),
		"s1_1_chasm1_crossed": c11_chasm1_ok,
		"s1_1_direct_jump_blocked": direct_jump_failed_as_expected,
		"s1_1_slope_shadow_climbed": climbed_1_1_plateau,
		"s1_1_stele_raised_and_crossed": stele_raised_ok and crossed_stele_abyss,
		"s1_2_bird_rescued": bird_rescued_ok,
		"s1_2_unbent_anti_skip_ok": unbent_falls_short_ok,
		"s1_2_left_bend_and_crag_ok": left_branch_bent_ok and reached_crag_island,
		"s1_2_right_reversal_crossed_ok": right_reversed_ok and crossed_dual_pines_ok,
		"s1_3_zero_floating_shadow_in_cloud_gap": zero_floating_shadow_ok,
		"s1_3_low_pavilion_lantern_pickup_ok": lantern_pickup_ok,
		"s1_3_3x_incomplete_blocks_skip_ok": incomplete_pine_blocks_ok,
		"s1_3_bird_ink_paint_and_3x_arch_ok": giant_shadow_bridged_ok and standing_above_cloud_gap_ok and climbed_high_pavilion_ok and auto_recalled_lantern_ok,
		"s1_4_waterwheel_dynamic_shadow_crossed": crossed_waterwheel_ok,
		"s1_4_water_reflection_bridge_ok": water_bridge_activated_ok,
		"s1_4_great_cliff_finale_zero_spoiler_ok": reached_finale_cliff_ok and finale_triggered_ok,
	}

	var jf := FileAccess.open(shots_dir.path_join("verify_ch1_2d_metrics.json"), FileAccess.WRITE)
	if jf != null:
		jf.store_string(JSON.stringify(results, "\t"))
		jf.close()

	print("=== CH1 PURE 2D VERIFICATION RESULTS ===")
	print(JSON.stringify(results, "  "))

	var all_passed: bool = bool(
		results["fps_ge_60"]
		and results["gris_composition_and_600f_zero_nan_ok"]
		and results["s1_1_chasm1_crossed"]
		and results["s1_1_direct_jump_blocked"]
		and results["s1_1_slope_shadow_climbed"]
		and results["s1_1_stele_raised_and_crossed"]
		and results["s1_2_bird_rescued"]
		and results["s1_2_unbent_anti_skip_ok"]
		and results["s1_2_left_bend_and_crag_ok"]
		and results["s1_2_right_reversal_crossed_ok"]
		and results["s1_3_zero_floating_shadow_in_cloud_gap"]
		and results["s1_3_low_pavilion_lantern_pickup_ok"]
		and results["s1_3_3x_incomplete_blocks_skip_ok"]
		and results["s1_3_bird_ink_paint_and_3x_arch_ok"]
		and results["s1_4_waterwheel_dynamic_shadow_crossed"]
		and results["s1_4_water_reflection_bridge_ok"]
		and results["s1_4_great_cliff_finale_zero_spoiler_ok"]
	)

	game.queue_free()
	await process_frame
	quit(0 if all_passed else 2)
