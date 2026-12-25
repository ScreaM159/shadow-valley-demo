extends SceneTree

var main_ctrl: MainGameController
var shots_dir: String = ""
var metrics: Dictionary = {}

func _init() -> void:
	call_deferred("_run_verification")

func _wait_frames(count: int) -> void:
	for _i in range(count):
		await process_frame

func _wait_physics(count: int) -> void:
	for _i in range(count):
		await physics_frame

func _save_viewport_png(filename: String) -> String:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	var full_path := shots_dir.path_join(filename)
	var err := img.save_png(full_path)
	if err != OK:
		push_error("Failed saving screenshot: " + full_path)
	return full_path

func _run_verification() -> void:
	shots_dir = ProjectSettings.globalize_path("res://shots")
	DirAccess.make_dir_recursive_absolute(shots_dir)

	get_root().size = Vector2i(1920, 1080)
	DisplayServer.window_set_size(Vector2i(1920, 1080))

	var main_packed := load("res://scenes/main_game.tscn") as PackedScene
	if main_packed == null:
		push_error("FATAL: Cannot load res://scenes/main_game.tscn")
		quit(1)
		return

	main_ctrl = main_packed.instantiate() as MainGameController
	get_root().add_child(main_ctrl)

	# Warm up Vulkan Forward+ pipelines, VolumetricFog & SubViewport
	await _wait_frames(20)

	var r10 := main_ctrl.region_1_0
	var w3 := main_ctrl.world_3d
	var trav := w3.traveler

	# ------------------------------------------------------------------------
	# 1. Measure Real Vulkan Forward+ Frame Rate (36 live rendered frames)
	# ------------------------------------------------------------------------
	var t0_usec := Time.get_ticks_usec()
	var sample_frames := 36
	await _wait_frames(sample_frames)
	var dt_sec := float(Time.get_ticks_usec() - t0_usec) / 1000000.0
	var measured_fps := float(sample_frames) / maxf(dt_sec, 0.001)
	var renderer_name := RenderingServer.get_video_adapter_name()
	var renderer_api := RenderingServer.get_current_rendering_driver_name()

	# ------------------------------------------------------------------------
	# 2. Panel 1 (`1-0` Native 2D Northern Song Scroll + Live 3D SubViewport Gate Portal)
	# ------------------------------------------------------------------------
	main_ctrl.switch_to_opening_1_0()
	r10.pose_for_gate1_capture()
	await _wait_frames(10)

	var portal_img := r10.portal_subviewport.get_texture().get_image()
	var portal_ok := (portal_img != null and portal_img.get_width() > 100 and portal_img.get_height() > 100)
	await _save_viewport_png("raw_panel1_1_0_portal.png")

	# Verify 1-0 -> 1-1 Portal Wall-Break switch
	main_ctrl._on_portal_wall_broken()
	await _wait_physics(8)
	var portal_switched_ok := (not main_ctrl.in_opening_2d) and (not trav.has_lantern)

	# ------------------------------------------------------------------------
	# 3. Panel 2 (`1-1` Real Player Camera: Emerging from Bamboo Gorge -> 82m Cloud-Summit Main Peak!)
	# ------------------------------------------------------------------------
	trav.visible = true
	trav.controls_enabled = false
	w3.manual_cam_override = true
	w3.toggle_flat_2d_mode(0, true)
	trav.set_has_lantern(false) # 1-1 strictly pure ink without lantern!
	trav.set_has_spirit_bird(false)
	trav.teleport_to(Vector3(-0.65, 4.35, -31.8), 4.0)
	await _wait_physics(14)
	for _k in range(18):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_1 := trav.is_on_floor()
	trav.force_pose("Walk", 0.22)

	# Player over-the-shoulder pilgrimage framing (`1.75m` traveler in foreground, 45x45m stream glade, boulder & pine midground, 82m & 55m peaks + 38% sky whitespace ahead!)
	var p11 := trav.global_position
	w3.main_cam.fov = 52.0
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(p11 + Vector3(0.95, 1.88, 4.15)).looking_at(
		Vector3(-1.5, 25.0, -160.0), Vector3.UP
	)
	await _wait_frames(12)
	await _save_viewport_png("raw_panel2_1_1_beacon.png")

	# ------------------------------------------------------------------------
	# 4. Panel 3 (`1-2` Real Player Camera: 65x65m Two-Tier Cliff Courtyard Upward Vista + Lone Cinnabar Palace Lantern!)
	# ------------------------------------------------------------------------
	w3.lower_lantern_taken = false
	if w3.lower_pavilion_lantern_node:
		w3.lower_pavilion_lantern_node.visible = true
	if w3.lower_pavilion_lantern_light:
		w3.lower_pavilion_lantern_light.visible = true
	trav.set_has_lantern(false)
	trav.set_has_spirit_bird(true)
	trav.teleport_to(Vector3(-2.0, 13.2, -85.8), 12.0)
	for _k in range(18):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_2_lower := trav.is_on_floor()
	trav.force_pose("Idle", 0.15)

	var p12 := trav.global_position
	w3.main_cam.fov = 54.0
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(p12 + Vector3(2.85, 2.35, 5.65)).looking_at(
		Vector3(-4.5, 22.8, -114.0), Vector3.UP
	)
	await _wait_frames(12)
	await _save_viewport_png("raw_panel3_1_2_courtyard.png")

	# Verify `[E]` Cinnabar Lantern Pickup State Transition in 1-2 Lower Pavilion!
	trav.teleport_to(w3.pickup_lantern_pos + Vector3(0.0, 0.2, 2.2), 0.0)
	await _wait_physics(4)
	var pickup_ok := w3.try_pickup_cinnabar_lantern()
	var lantern_lit_ok := pickup_ok and trav.has_lantern and trav.hand_lantern_socket.visible and (not w3.lower_pavilion_lantern_node.visible)

	# Also verify Upper Tier (`Y = 20.6m`) solid collision
	trav.teleport_to(Vector3(-6.0, 21.1, -110.0), 0.0)
	for _k in range(16):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_2_upper := trav.is_on_floor()

	# ------------------------------------------------------------------------
	# 5. Panel 4 (`1-3` Real Player Camera: Semicircular Cliff Plank around 55m Peak + Cloud Abyss + 28m Dual Pines!)
	# ------------------------------------------------------------------------
	if w3.summer_vista_root != null:
		w3.summer_vista_root.visible = false
	var center13 := Vector2(46.0, -148.0)
	var radius13 := 31.0
	var ang_start13 := deg_to_rad(124.0)
	var ang_end13 := deg_to_rad(244.0)
	var t_stand := 7.0 / 22.0
	var a_stand := lerpf(ang_start13, ang_end13, t_stand)
	var y_stand := lerpf(24.5, 40.6, t_stand)
	var pos_13 := Vector3(center13.x + cos(a_stand) * radius13, y_stand + 0.35, center13.y + sin(a_stand) * radius13)

	var t_cam_back := 5.4 / 22.0
	var a_cam_back := lerpf(ang_start13, ang_end13, t_cam_back)
	var pos_cam13 := Vector3(center13.x + cos(a_cam_back) * (radius13 + 1.15), lerpf(24.5, 40.6, t_cam_back) + 2.35, center13.y + sin(a_cam_back) * (radius13 + 1.15))

	var t_look := 10.6 / 22.0
	var a_look := lerpf(ang_start13, ang_end13, t_look)
	var pos_chasm_mid := Vector3(center13.x + cos(a_look) * radius13, lerpf(24.5, 40.6, t_look), center13.y + sin(a_look) * radius13)
	var fwd13 := (pos_chasm_mid - pos_13).normalized()
	var yaw13 := rad_to_deg(atan2(-fwd13.x, -fwd13.z))

	trav.set_has_lantern(true)
	trav.teleport_to(pos_13, yaw13)
	for _k in range(20):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_3_plank := trav.is_on_floor()
	trav.force_pose("Walk", 0.35)

	w3.main_cam.fov = 54.0
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(pos_cam13).looking_at(
		pos_chasm_mid + Vector3(-14.5, 3.8, -12.0), Vector3.UP
	)
	await _wait_frames(12)
	await _save_viewport_png("raw_panel4_1_3_cliff_abyss.png")

	# ------------------------------------------------------------------------
	# 6. Panel 6A (`[Tab]` 2D Flattened Scroll Painting Mode `u_flat_2d = 1.0` + Walkability on 18m Chasm Dual-Pine Shadow Bridge!)
	# ------------------------------------------------------------------------
	w3.toggle_flat_2d_mode(1, true)
	if main_ctrl.scroll_frame_overlay and main_ctrl.scroll_frame_overlay.material is ShaderMaterial:
		(main_ctrl.scroll_frame_overlay.material as ShaderMaterial).set_shader_parameter("u_flat_2d", 1.0)

	var t_bridge := 10.4 / 22.0
	var a_bridge := lerpf(ang_start13, ang_end13, t_bridge)
	var pos_bridge := Vector3(center13.x + cos(a_bridge) * radius13, lerpf(24.5, 40.6, t_bridge) + 0.45, center13.y + sin(a_bridge) * radius13)
	trav.teleport_to(pos_bridge, yaw13)
	for _k in range(18):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_2d_shadow_bridge := trav.is_on_floor()
	trav.force_pose("Walk", 0.18)

	# Orthographic / Telephoto side-scroll elevation compressing the 28m near & far pines onto one Xuan-paper plane!
	var side_dir := Vector3(-1.0, 0.05, 0.24).normalized()
	w3.main_cam.fov = 6.2
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(pos_bridge + side_dir * 135.0 + Vector3(0.0, 3.0, 0.0)).looking_at(
		pos_bridge + Vector3(2.0, 3.2, -1.0), Vector3.UP
	)
	await _wait_frames(12)
	await _save_viewport_png("raw_panel6a_tab_flat2d.png")

	# Restore 3D mode
	w3.toggle_flat_2d_mode(0, true)
	if main_ctrl.scroll_frame_overlay and main_ctrl.scroll_frame_overlay.material is ShaderMaterial:
		(main_ctrl.scroll_frame_overlay.material as ShaderMaterial).set_shader_parameter("u_flat_2d", 0.0)

	# ------------------------------------------------------------------------
	# 7. Panel 5 (`1-4` Real Player Camera: Emerging from 15m Dark Cave -> Vast Wang Ximeng Summer Panorama + Vol 2 Seal!)
	# ------------------------------------------------------------------------
	# First verify 1-4 Summit Basin South Bank (`Y = 41.4m`) solid collision
	trav.teleport_to(Vector3(-2.0, 41.60, -182.0), 0.0)
	for _k in range(22):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_4_pool := trav.is_on_floor()

	# Place traveler right on the sunlit South Cliff Threshold emerging from the jagged 15m Dark Cave!
	if w3.summer_vista_root != null:
		w3.summer_vista_root.visible = true
	trav.set_has_lantern(true)
	trav.set_has_spirit_bird(true)
	trav.teleport_to(Vector3(-4.0, 46.85, -225.4), 0.0)
	for _k in range(20):
		trav.velocity.y -= 14.5 * (1.0 / 60.0)
		trav.move_and_slide()
		await physics_frame
	var floor_1_4_cave_exit := trav.is_on_floor()
	trav.force_pose("Walk", 0.28)
	main_ctrl.summer_seal_box.visible = true

	# Camera sits 3.5m behind traveler inside the dark jagged cave mouth (`Z = -221.9m`), framing dark lantern-lit cave rim + full Lotus Lake, Water Pavilion, Zigzag Corridors, Azurite Peaks & 36% Summer Sky!
	var p14 := trav.global_position
	w3.main_cam.fov = 56.0
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(p14 + Vector3(0.42, 2.18, 3.55)).looking_at(
		Vector3(-5.0, 31.5, -290.0), Vector3.UP
	)
	await _wait_frames(14)
	await _save_viewport_png("raw_panel5_1_4_summer_reveal.png")

	# ------------------------------------------------------------------------
	# 8. Panel 6B (`260m x 280m` True 3D Winding Mountain Topology Silhouette Verification — crisp fog-free architecture check!)
	# ------------------------------------------------------------------------
	main_ctrl.summer_seal_box.visible = false
	var prev_fog := w3.world_env.environment.fog_enabled
	var prev_vfog := w3.world_env.environment.volumetric_fog_enabled
	w3.world_env.environment.fog_enabled = false
	w3.world_env.environment.volumetric_fog_enabled = false
	trav.teleport_to(Vector3(-4.0, 48.3, -208.0), 0.0)
	await _wait_physics(6)
	w3.main_cam.fov = 44.0
	w3.main_cam.global_transform = Transform3D.IDENTITY.translated(Vector3(-118.0, 134.0, 42.0)).looking_at(
		Vector3(8.0, 22.0, -135.0), Vector3.UP
	)
	await _wait_frames(12)
	await _save_viewport_png("raw_panel6b_topology_260x280.png")
	w3.world_env.environment.fog_enabled = prev_fog
	w3.world_env.environment.volumetric_fog_enabled = prev_vfog

	metrics = {
		"engine": "Godot " + Engine.get_version_info().get("string", "4.8"),
		"gpu": renderer_name,
		"driver": renderer_api,
		"measured_fps": snappedf(measured_fps, 0.1),
		"portal_3d_subviewport_ok": portal_ok,
		"portal_wall_break_ok": portal_switched_ok,
		"lantern_pickup_1_2_ok": lantern_lit_ok,
		"tab_u_flat_2d_bridge_ok": floor_2d_shadow_bridge,
		"floor_checks": {
			"1_1_glade": floor_1_1,
			"1_2_lower": floor_1_2_lower,
			"1_2_upper": floor_1_2_upper,
			"1_3_cliff_plank": floor_1_3_plank,
			"1_3_flat2d_skybridge": floor_2d_shadow_bridge,
			"1_4_summit_pool": floor_1_4_pool,
			"1_4_cave_exit": floor_1_4_cave_exit
		}
	}

	var jf := FileAccess.open(shots_dir.path_join("verify_metrics.json"), FileAccess.WRITE)
	if jf != null:
		jf.store_string(JSON.stringify(metrics, "\t"))
		jf.close()

	print("=== GATE 1 VERIFICATION METRICS ===")
	print(JSON.stringify(metrics, "  "))

	var all_ok := (
		portal_ok and portal_switched_ok and lantern_lit_ok and
		floor_1_1 and floor_1_2_lower and floor_1_2_upper and
		floor_1_3_plank and floor_2d_shadow_bridge and floor_1_4_pool and floor_1_4_cave_exit
	)
	quit(0 if all_ok else 2)
