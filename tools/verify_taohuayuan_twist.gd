extends SceneTree

## Real Godot 4.8 Vulkan End-to-End Verification Suite for 1-4 Finale `《桃花源记》` 2D -> 3D Wall-Break (`tools/verify_taohuayuan_twist.gd`)
## Benchmarked against Reference Image C (`peach_blossom_spring_2d_to_3d_storyboard_1798181681976.jpg`):
## 1. Panel 1: 1-4 Pure 2D Towering Great Cliff + glowing golden fissure + Spirit Bird & petals phasing into cliff + gleaming `观山古镜` & `[Tab] · 观山`
## 2. Panel 2: First `[Tab]` 0.8s smooth scroll unfold (`u_flat_2d: 1.0 -> 0.0`, 0 black screen) into staggered 3D cliffs & `4.5m x 1.1m` narrow sky-slit rift
## 3. Panel 3: Single-take Shot A (`t = 1.85s`) — dim cave reverse-backlit view of traveler carrying warm red Cinnabar Lantern squeezing into the blazing slit
## 4. Shot B (`t = 5.0s`) — 4.2m gourd-neck stone chamber 180° smooth orbit with 0 rock-wall occlusion
## 5. Panel 4: Single-take Shot C (`t = 9.4s`) — emerging onto south mossy cliff promontory + Crane-Up Reveal over true 3D `《千里江山图》` Summer Valley + `【卷二 · 盛夏青绿】`
## 6. Shot D (`t = 11.5s`) -> `free_roam_3d` handoff + post-unlock manual `[Tab]` 2D/3D `u_flat_2d` toggle + `[5]` replay shortcut + `>= 60 FPS` Vulkan check!

var game: Ch1Pure2DMain
var shots_dir: String = ""


func _init() -> void:
	call_deferred("_run_all")


func _wait_frames(n: int) -> void:
	for _i in range(n):
		await process_frame


func _wait_physics(n: int) -> void:
	for _i in range(n):
		await physics_frame


func _save_shot(filename: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	var path := shots_dir.path_join(filename)
	var err := img.save_png(path)
	if err != OK:
		push_error("Failed to save screenshot: " + path)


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
	await _wait_frames(14)

	# =========================================================================
	# 1. PANEL 1: Pure 2D Great Cliff Anomaly + `观山古镜` Pickup + `[Tab] · 观山`
	# =========================================================================
	game.jump_to_section(5)
	await _wait_physics(8)
	for _pw in range(90):
		if game._thy3d_preload_ready:
			break
		await process_frame
	var async_preload_dormant_ready_ok := (
		game._thy3d_preload_requested
		and game._thy3d_preload_ready
		and (game.taohuayuan_3d_world != null)
		and (not game.taohuayuan_3d_world.visible)
		and (game.taohuayuan_3d_world.ui_layer != null and not game.taohuayuan_3d_world.ui_layer.visible)
	)

	# Assert zero `[Tab]` spoiler BEFORE picking up `观山古镜`!
	game._update_contextual_prompt()
	var pre_mirror_zero_tab_spoiler := (
		(not game.has_mountain_mirror)
		and (game.ancient_mirror_sprite != null and game.ancient_mirror_sprite.visible)
		and (not ("Tab" in game.world_prompt_label.text))
	)

	# Step traveler right before the mossy rock mirror (`get_mirror_world_pos()`), trigger Spirit Bird phasing into the golden cliff fissure,
	# and pick up `观山古镜` so the gleaming bronze-jade mirror floats gently while `「[Tab] · 观山」` breathes into view!
	var mirror_pos := game.get_mirror_world_pos()
	game.traveler.global_position = Vector2(mirror_pos.x - 10.0, mirror_pos.y)
	for _s in range(6):
		game.traveler.velocity = Vector2(0.0, 100.0)
		game.traveler.move_and_slide()
		await physics_frame
	game.traveler.velocity = Vector2.ZERO
	game._facing_right = true
	game.section_seal_holder.visible = false
	game._update_character_painting_integration(0.2)

	game._play_bird_phase_into_cliff_anomaly()
	var pick_mirror_res := game.try_context_interact()
	await create_timer(0.20).timeout
	game._update_contextual_prompt()
	var mirror_unlocked_tab_ok := (
		(pick_mirror_res == "picked_up_mountain_mirror")
		and game.has_mountain_mirror
		and ("Tab" in game.world_prompt_label.text)
	)
	var pre_unfold_2d_shenxian_playing_ok := (
		game.active_bgm_zone == 2
		and game.bgm_zone_14_player != null
		and game.bgm_zone_14_player.bus == &"BGM"
		and game.bgm_zone_14_player.playing
		and (not game.bgm_zone_14_player.stream_paused)
		and (game.bgm_zone_14_player.stream is AudioStreamOggVorbis)
		and (game.bgm_zone_14_player.stream as AudioStreamOggVorbis).loop
	)

	game.manual_camera_override = true
	game.cam_2d.zoom = Vector2.ONE
	game.cam_2d.position = Vector2(mirror_pos.x - 10.0, 360.0)
	game._update_sky_sun_shader()
	await _wait_frames(4)
	await _save_shot("raw_thy_p1_2d_cliff_mirror.png")
	game.manual_camera_override = false

	# =========================================================================
	# 2. PANEL 2: First `[Tab]` Smooth 0.8s Unfold (`u_flat_2d: 1.0 -> 0.0`) into `4.5m x 1.1m` Narrow Sky-Slit Rift
	# =========================================================================
	var t_unfold_0 := Time.get_ticks_usec()
	var world3d := game.trigger_taohuayuan_3d_unfold(false)
	var first_tab_unfold_call_ms := float(Time.get_ticks_usec() - t_unfold_0) / 1000.0
	var async_instant_unfold_ok := async_preload_dormant_ready_ok and (first_tab_unfold_call_ms < 25.0)
	var world3d_loaded_ok := (world3d != null) and game.in_3d_taohuayuan_mode and async_instant_unfold_ok
	await create_timer(0.24).timeout
	var mid_unfold_val := world3d.flat_2d_amount if world3d != null else -1.0
	var smooth_unfold_tween_ok := (mid_unfold_val > 0.12 and mid_unfold_val < 0.96)
	await create_timer(0.75).timeout
	await _wait_frames(12)

	var rift_ready_ok := (
		world3d != null
		and world3d.phase == "awaiting_rift_entry"
		and world3d.flat_2d_amount <= 0.02
		and world3d.prompt_label.visible
		and ("侧身入缝" in world3d.prompt_label.text)
	)
	var shenxian_3d_seamless_handoff_ok := (
		pre_unfold_2d_shenxian_playing_ok
		and world3d != null
		and world3d.bgm_summer_guqin != null
		and world3d.bgm_summer_guqin.bus == &"BGM"
		and world3d.bgm_summer_guqin.stream != null
		and world3d.bgm_summer_guqin.stream.resource_path == "res://assets/ch1_2d/audio_cc0/bgm_zone_14_shenxian.ogg"
		and (world3d.bgm_summer_guqin.stream is AudioStreamOggVorbis)
		and (world3d.bgm_summer_guqin.stream as AudioStreamOggVorbis).loop
		and world3d.bgm_summer_guqin.playing
		and (not world3d.bgm_summer_guqin.stream_paused)
		and world3d.bgm_summer_guqin.volume_db >= -0.2
		and world3d.sfx_chime != null and world3d.sfx_chime.bus == &"SFX" and world3d.sfx_chime.stream != null
		and world3d.sfx_puzzle_solve != null and world3d.sfx_puzzle_solve.bus == &"SFX" and world3d.sfx_puzzle_solve.stream != null
		and world3d.sfx_water_ambience != null and world3d.sfx_water_ambience.bus == &"SFX" and world3d.sfx_water_ambience.stream != null
	)
	await _save_shot("raw_thy_p2_3d_narrow_rift.png")

	# =========================================================================
	# 3. PANEL 3: Continuous Single-Take Shot A (`t = 1.85s`) — Cave Interior Reverse-Backlit Squeeze with Red Lantern
	# =========================================================================
	world3d.manual_cutscene_scrub = true
	world3d.start_taohuayuan_single_take_cutscene()
	world3d.seek_cutscene_time(1.85)
	await _wait_frames(14) # Let Vulkan Volumetric Fog, red lantern OmniLight3D shadows & AgX converge cleanly!

	var shot_a_cam_pos := world3d.main_cam.global_position
	var shot_a_trav_pos := world3d.traveler.global_position
	# Verify reverse-backlit framing: camera is deeper inside cave (`Z < -5.0`) looking `+Z` toward traveler (`Z ~ -1.9`) & blazing slit!
	var shot_a_reverse_backlit_ok := (
		shot_a_cam_pos.z < -5.0
		and shot_a_trav_pos.z > -3.0
		and world3d.traveler.has_lantern
		and world3d.traveler.lantern_light.visible
	)
	await _save_shot("raw_thy_p3_shot_a_backlit.png")

	# =========================================================================
	# 4. SHOT B (`t = 5.05s`): Gourd-Neck Stone Chamber 180° Smooth Orbit Zero-Wall-Clip Assertion
	# =========================================================================
	world3d.seek_cutscene_time(5.05)
	await _wait_physics(4)
	var shot_b_cam := world3d.main_cam.global_position
	var shot_b_trav := world3d.traveler.global_position + Vector3(0.0, 1.25, 0.0)
	var sp3d := world3d.get_world_3d().direct_space_state
	var rq3d := PhysicsRayQueryParameters3D.create(shot_b_cam, shot_b_trav, 1)
	rq3d.exclude = [world3d.traveler.get_rid()]
	var orbit_hit := sp3d.intersect_ray(rq3d)
	var shot_b_orbit_zero_clip_ok := orbit_hit.is_empty() and (absf(shot_b_cam.x) < 2.2)

	# =========================================================================
	# 5. PANEL 4: Continuous Single-Take Shot C (`t = 9.45s`) — Crane-Up Reveal over True 3D `《千里江山图》` Summer Valley
	# =========================================================================
	world3d.seek_cutscene_time(9.45)
	await _wait_frames(16) # Let water reflections, lotus lake, waterfall silk & volumetric valley haze settle!
	var shot_c_crane_and_seal_ok := (
		world3d.main_cam.fov >= 46.5
		and world3d.vol2_seal_holder.visible
		and world3d.vol2_seal_holder.modulate.a >= 0.90
		and world3d.traveler.global_position.z < -15.5
	)
	await _save_shot("raw_thy_p4_shot_c_qianli_summer.png")

	# =========================================================================
	# 6. SHOT D (`10.5s -> 11.5s`) Live Playback Handoff to Free 3D Roam + Manual `[Tab]` Toggle + Vulkan 3D FPS Benchmark
	# =========================================================================
	world3d.manual_cutscene_scrub = false
	await create_timer(2.35).timeout
	var free_roam_handoff_ok := (world3d.phase == "free_roam_3d") and world3d.traveler.controls_enabled

	# Test post-cutscene manual `[Tab]` 2D/3D `u_flat_2d` toggle (and restore 3D)!
	world3d.toggle_manual_2d_3d_mode(true)
	await _wait_frames(3)
	var tab_flatten_ok := is_equal_approx(world3d.flat_2d_amount, 1.0) and world3d.is_2d_flat_mode
	world3d.toggle_manual_2d_3d_mode(true)
	await _wait_frames(3)
	var tab_unflatten_ok := is_equal_approx(world3d.flat_2d_amount, 0.0) and (not world3d.is_2d_flat_mode)

	# Benchmark Live 3D `《千里江山图》` Vulkan Forward+ Frame Rate (`>= 60 FPS` hard gate)
	var prev_vsync := DisplayServer.window_get_vsync_mode()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	await _wait_frames(6)
	var t0 := Time.get_ticks_usec()
	var bench_frames := 48
	await _wait_frames(bench_frames)
	var elapsed_s := float(Time.get_ticks_usec() - t0) / 1000000.0
	var measured_3d_fps := float(bench_frames) / maxf(elapsed_s, 0.0005)
	DisplayServer.window_set_vsync_mode(prev_vsync)

	# Test `[5]` replay shortcut returning cleanly to `1-4` 2D Great Cliff!
	world3d.request_replay_taohuayuan_2d.emit()
	await _wait_frames(4)
	var shortcut_5_replay_ok := (
		(not game.in_3d_taohuayuan_mode)
		and (not game.has_mountain_mirror)
		and (game.traveler.global_position.x >= (game.get_mirror_world_pos().x - 120.0))
		and (game.active_bgm_zone == 2)
		and game.bgm_zone_14_player.playing
		and (not game.bgm_zone_14_player.stream_paused)
	)

	var results := {
		"engine": "Godot " + Engine.get_version_info().get("string", "4.8"),
		"gpu": RenderingServer.get_video_adapter_name(),
		"driver": RenderingServer.get_current_rendering_driver_name(),
		"measured_3d_fps": snappedf(measured_3d_fps, 0.1),
		"fps_3d_ge_60": measured_3d_fps >= 60.0,
		"async_preload_dormant_ready_ok": async_preload_dormant_ready_ok,
		"first_tab_unfold_call_ms": snappedf(first_tab_unfold_call_ms, 0.05),
		"p1_pre_mirror_zero_tab_spoiler": pre_mirror_zero_tab_spoiler,
		"p1_mirror_pickup_unlocks_tab": mirror_unlocked_tab_ok,
		"p2_smooth_2d_to_3d_rift_unfold": world3d_loaded_ok and smooth_unfold_tween_ok and rift_ready_ok,
		"p3_shot_a_cave_reverse_backlit_lantern": shot_a_reverse_backlit_ok,
		"shot_b_gourd_orbit_zero_wall_clip": shot_b_orbit_zero_clip_ok,
		"p4_shot_c_qianli_crane_and_vol2_seal": shot_c_crane_and_seal_ok,
		"shot_d_free_roam_and_manual_tab_toggle": free_roam_handoff_ok and tab_flatten_ok and tab_unflatten_ok,
		"shenxian_3d_seamless_handoff_ok": shenxian_3d_seamless_handoff_ok,
		"shortcut_5_replay_ok": shortcut_5_replay_ok,
	}

	var jf := FileAccess.open(shots_dir.path_join("verify_taohuayuan_metrics.json"), FileAccess.WRITE)
	if jf != null:
		jf.store_string(JSON.stringify(results, "\t"))
		jf.close()

	print("=== TAOHUAYUAN 2D->3D TWIST VERIFICATION RESULTS ===")
	print(JSON.stringify(results, "  "))

	var all_passed: bool = bool(
		results["fps_3d_ge_60"]
		and results["p1_pre_mirror_zero_tab_spoiler"]
		and results["p1_mirror_pickup_unlocks_tab"]
		and results["p2_smooth_2d_to_3d_rift_unfold"]
		and results["p3_shot_a_cave_reverse_backlit_lantern"]
		and results["shot_b_gourd_orbit_zero_wall_clip"]
		and results["p4_shot_c_qianli_crane_and_vol2_seal"]
		and results["shot_d_free_roam_and_manual_tab_toggle"]
		and results["shenxian_3d_seamless_handoff_ok"]
		and results["shortcut_5_replay_ok"]
	)

	game.queue_free()
	await process_frame
	await process_frame
	quit(0 if all_passed else 2)
