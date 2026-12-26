extends SceneTree

## Real Godot 4.8 Vulkan End-to-End Automated Verification Suite (`tools/verify_ch1_2d.gd`)
## Physics-drives the 2D Song Ink Traveler across ALL Chapter 1 Zero-Tree Pale-White Song Ruin gates:
## 1. Zero-Tree Hard Gate (`scene_and_shadow_tree_node_count == 0`, `BANNED_ASSET_TOKENS` blocking all Chapter 1 trees/vines,
##    retired 2D tree PNGs deleted on disk, and all 15 new `gris_v2` pale-white Song ruin RGBA assets mounted).
## 2. `1-1《观星残晷》`: `1-1a` giant half-buried stone sundial gnomon shadow bridge + `1-1b` Stone Lintel Geometric Ray-Clipping
##    (`门楣光线截断` hard-blocking direct low-slope crossing at all sun angles) -> climb Central High Stone Plinth (`Y=462`)
##    -> reverse right-low sun (`152°`) passing under lintel to climb Right High Plateau (`Y=408`) + Hidden Ink Seal `#1`.
## 3. `1-2《断坊衡梁》`: `1-2a` holding `D` onto Upper Left Stone Archway hits absolute physical dead-end (`+26°` upward balance beam)
##    -> fold back left (`A`) down switchback slope to lower valley creek -> lift broken white roof tiles off stone shrine niche (`F`)
##    to rescue Spirit Bird (verifying `「鼠标指向 · R 唤青鸟落栖」` hint & auto-dismissal on `R`) + Hidden Ink Seal `#2`
##    -> `1-2b` perch bird on balance beam (`-8°`), walk onto mid-bridge, prove single-depression STILL physically blocks jumping onto
##    Right High Stone Archway (`94px` step > `60px` max jump), then release bird (`R`/`Shift+R`) and verify frame-by-frame smooth recoil
##    elevator (`-8° -> +14.5°`, 0 fall-through / 0 catapulting) lifting traveler cleanly onto Right High Stone Archway (`Y=304`)!
## 4. `1-3《云门孤亭》`: `1-3a` held-lantern Strong-Light Dissolve (`强光消影`) hard block + `「F 随地放灯 · R 唤鸟衔灯」` light hint
##    + `F` ground lantern placement + empty-handed crossing + Spirit Bird lantern retrieval + Hidden Ink Seal `#3`
##    + `1-3b` ZERO trees ("以亭影为桥"): hang lantern on back stone hook of Cloud-Gate Hexagonal Stone Pavilion -> `3.0×` magnified
##    pavilion flying-eave shadow bridge (`exempt_dissolve = true`) onto Cloud-Gate Cavern-Top Central Ridge + hook lantern `R_dissolve`
##    hard-blocking right span -> Spirit Bird ferries lantern to High Pavilion eaves -> right span condenses -> climb & handoff!
## 5. `1-4《残塔古渡》`: `1-4a` Dusk Pre-Pagoda bridge block -> Morning bridge cross & closed 1F West Door block -> Dusk open 1F Door
##    -> prove 1F East Collapsed Rubble Blockade (`pagoda_1f_rubble_blocker_gris.png`) 100% physically blocks holding `D` on 1F in BOTH
##    Dusk and Morning -> Dusk leftward switchback climb (`A` key, `14704 -> 14480, Y: 536 -> 368`) onto Pagoda 2F West Platform
##    + Hidden Ink Seal `#4` (`4/4` seals!) -> Morning restored 2F East Stone Gallery onto 2F Grand Flying Bridge!
## 6. `1-4b` Ultimate Time-Anchor Gate Deadlock + `2.5s` Anti-Stuck Guidance: prove closed Morning Far-Shore Stone Gate hard-blocks passage,
##    dwell `> 2.5s` to verify Spirit Bird circle + faint warm-gold silk thread + `「R 唤青鸟衔灯定格光阴」` light hint, retreat & dial Dusk,
##    command bird (`R`) to hover with lantern at gate (`R_time_anchor = 250px` golden-cinnabar halo freezing open Dusk gate & permanently
##    fading anti-stuck hint/thread), dial Morning to reform 2F Grand Flying Bridge, verify anti-crush push-out, cross gate & pick up `观山古镜`!
## 7. Captures all required `< 220 KB` 1280×720 high-res screenshots:
##    - `shots/ruins_01_sundial_lintel.jpg`
##    - `shots/ruins_02_archway_beam.jpg`
##    - `shots/ruins_03_pavilion_shadow_bridge.jpg`
##    - `shots/ruins_04_pagoda_2f_switchback.jpg`
##    - `shots/ruins_05_time_anchor_gate.jpg`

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
	"ch1_2d/pine_",
	"gris_v2/pine_",
	"gris_v2/tree_",
	"pine_",
	"willow",
	"bamboo",
	"song_woodland",
	"bird_vines",
	"cliff_stepped",
	"crag_island",
	"canopy_frame_layer",
	"canopy_overhang",
	"ch1_2d/sfx/",
	"stem_0",
	"wind_howl",
	"drips.ogg",
	"sfx_bird_fly",
	"sfx_bridge_chime",
	"sfx_seal_collect",
]

const RETIRED_CH1_TREE_FILES := [
	"res://assets/ch1_2d/pine_upright.png",
	"res://assets/ch1_2d/pine_slanted.png",
	"res://assets/ch1_2d/pine_slender.png",
	"res://assets/ch1_2d/pine_slender_trunk.png",
	"res://assets/ch1_2d/pine_slender_branch.png",
	"res://assets/ch1_2d/pine_13_base.png",
	"res://assets/ch1_2d/pine_13_upper_filled.png",
	"res://assets/ch1_2d/pine_13_upper_dashed.png",
	"res://assets/ch1_2d/gris_v2/pine_upright_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_slanted_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_slender_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_slender_trunk_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_slender_branch_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_cloud_gate_gris.png",
	"res://assets/ch1_2d/gris_v2/pine_distant_gris.png",
	"res://assets/ch1_2d/gris_v2/pale_ink_bird_vines.png",
	"res://assets/ch1_2d/bamboo_cluster.png",
	"res://assets/ch1_2d/willow.png",
	"res://assets/ch1_2d/willow_fg_strands.png",
	"res://assets/ch1_2d/song_woodland_trees_a.png",
	"res://assets/ch1_2d/song_woodland_trees_b.png",
	"res://assets/ch1_2d/canopy_overhang_left.png",
	"res://assets/ch1_2d/canopy_overhang_right.png",
]

const REQUIRED_RUIN_HERO_TOKENS := [
	"sundial_gnomon_gris.png",
	"huabiao_pillar_left_gris.png",
	"huabiao_pillar_right_gris.png",
	"stone_lintel_occluder_gris.png",
	"central_plinth_gris.png",
	"archway_ruined_upper_gris.png",
	"archway_ruined_lower_gris.png",
	"balance_beam_gris.png",
	"valley_shrine_niche_gris.png",
	"valley_niche_tiles_gris.png",
	"valley_lever_arm_gris.png",
	"ruined_pillar_short_gris.png",
	"pavilion_gris_pale.png",
	"pagoda_white_tilted.png",
	"pagoda_1f_rubble_blocker_gris.png",
	"pagoda_2f_west_stairs_ruin_gris.png",
	"pagoda_2f_east_gallery_dawn_gris.png",
	"ink_seal_cinnabar_gris.png",
	"arch_bridge_white_intact.png",
	"cloud_arch_cliff_gris.png",
	"gate_1_4_",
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


func _settle_traveler_gravity(n: int = 36) -> void:
	var trav := game.traveler
	for _i in range(n):
		if not trav.is_on_floor():
			trav.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		trav.velocity.x = 0.0
		trav.move_and_slide()
		await physics_frame


func _save_shot(filename: String, max_kb: int = 215) -> Image:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	var path := shots_dir.path_join(filename)
	var err := OK
	if filename.ends_with(".jpg") or filename.ends_with(".jpeg"):
		var qualities := [0.89, 0.85, 0.81, 0.77, 0.73, 0.68, 0.63]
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


func _contains_tree_word(raw_l: String) -> bool:
	var cleaned := raw_l.replace("spine", "").replace("scenetree", "")
	for w in ["pine", "willow", "bamboo", "woodland", "bird_vines", "branch", "tree"]:
		if w in cleaned:
			return true
	return false


func _scan_scene_for_zero_trees_and_ruin_heroes(root_node: Node) -> Dictionary:
	var banned_hits: Array[String] = []
	var tree_nodes_found: Array[String] = []
	var hero_paths: Dictionary = {}
	var stack: Array[Node] = [root_node]
	while not stack.is_empty():
		var nd: Node = stack.pop_back()
		var node_name_l := String(nd.name).to_lower()
		var check_strings: Array[String] = [node_name_l]
		var tex_path_l := ""
		if nd is Sprite2D and (nd as Sprite2D).texture != null:
			tex_path_l = (nd as Sprite2D).texture.resource_path.to_lower()
			check_strings.append(tex_path_l)
		elif nd is TextureRect and (nd as TextureRect).texture != null:
			tex_path_l = (nd as TextureRect).texture.resource_path.to_lower()
			check_strings.append(tex_path_l)
		elif nd is MeshInstance2D and (nd as MeshInstance2D).texture != null:
			tex_path_l = (nd as MeshInstance2D).texture.resource_path.to_lower()
			check_strings.append(tex_path_l)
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

		if _contains_tree_word(node_name_l) or (tex_path_l != "" and _contains_tree_word(tex_path_l)):
			tree_nodes_found.append(String(nd.get_path()) + " -> " + (tex_path_l if tex_path_l != "" else node_name_l))

		for s in check_strings:
			for tok in BANNED_ASSET_TOKENS:
				if tok in s:
					banned_hits.append(String(nd.get_path()) + " -> " + s)
			for hero_tok in REQUIRED_RUIN_HERO_TOKENS:
				if hero_tok in s:
					hero_paths[hero_tok] = true

		for ch in nd.get_children():
			stack.append(ch)

	# Also inspect every registered caster inside `Ch1ShadowEngine` for zero tree kinds/IDs/textures!
	if game != null and game.shadow_engine != null:
		for cid in game.shadow_engine._casters.keys():
			var c = game.shadow_engine._casters[cid]
			var cid_l := String(cid).to_lower()
			var sk_l := String(c.sprite_kind).to_lower()
			if _contains_tree_word(cid_l) or _contains_tree_word(sk_l):
				tree_nodes_found.append("Ch1ShadowEngine.caster -> " + cid_l + ":" + sk_l)

	# Verify Chapter 1 & Volume 2 GDScript files contain zero tree asset path tokens AND zero retired D-minor / wind_howl / drip audio tokens
	var script_banned_hits: Array[String] = []
	for spath in [
		"res://scripts/ch1_level_layout.gd",
		"res://scripts/ch1_pure2d_main.gd",
		"res://scripts/ch1_shadow_engine.gd",
		"res://scripts/taohuayuan_vol2_summer_3d.gd",
	]:
		var stext := FileAccess.get_file_as_string(spath).to_lower()
		for s_tok in [
			"ch1_2d/pine_",
			"gris_v2/pine_",
			"gris_v2/tree_",
			"willow.png",
			"bamboo_cluster.png",
			"song_woodland_trees",
			"pale_ink_bird_vines",
			"ch1_2d/sfx/",
			"stem_0",
			"wind_howl",
			"drips.ogg",
			"water dripping",
			"sfx_bird_fly",
			"sfx_bridge_chime",
			"sfx_seal_collect",
		]:
			if s_tok in stext:
				script_banned_hits.append(spath + " -> " + s_tok)
				banned_hits.append(spath + " -> " + s_tok)

	# Verify retired D-minor stems / wind_howl / drip / old synthetic SFX are completely purged from disk
	var sfx_legacy_abs := ProjectSettings.globalize_path("res://assets/ch1_2d/sfx")
	if DirAccess.dir_exists_absolute(sfx_legacy_abs):
		banned_hits.append("DISK_LEGACY_SFX_DIR_EXISTS -> res://assets/ch1_2d/sfx")
	var audio_cc0_dir := DirAccess.open("res://assets/ch1_2d/audio_cc0")
	if audio_cc0_dir != null:
		for afn in audio_cc0_dir.get_files():
			var afl := afn.to_lower()
			for bad_a in ["stem_0", "wind_howl", "drip", "sfx_bird_fly", "sfx_bridge_chime", "sfx_seal_collect"]:
				if bad_a in afl:
					banned_hits.append("DISK_AUDIO_CC0_LEGACY -> " + afn)

	# Verify all retired Chapter 1 2D tree/vine PNGs (& `.import`) are removed from disk
	var lingering_disk_trees: Array[String] = []
	for p_res in RETIRED_CH1_TREE_FILES:
		var p_abs := ProjectSettings.globalize_path(p_res)
		if FileAccess.file_exists(p_res) or FileAccess.file_exists(p_abs) or FileAccess.file_exists(p_abs + ".import"):
			lingering_disk_trees.append(p_res)
			banned_hits.append("DISK_EXISTS -> " + p_res)

	for dir_res in ["res://assets/ch1_2d", "res://assets/ch1_2d/gris_v2"]:
		var d := DirAccess.open(dir_res)
		if d != null:
			for fn in d.get_files():
				var fl := fn.to_lower()
				if fl.begins_with("pine_") or fl.begins_with("tree_") or "willow" in fl or "bamboo" in fl or "bird_vines" in fl:
					lingering_disk_trees.append(dir_res + "/" + fn)
					banned_hits.append("DISK_DIR_SCAN -> " + dir_res + "/" + fn)

	var missing_heroes: Array[String] = []
	for h_tok in REQUIRED_RUIN_HERO_TOKENS:
		if not hero_paths.has(h_tok):
			missing_heroes.append(h_tok)

	return {
		"tree_node_count": tree_nodes_found.size(),
		"tree_nodes_found": tree_nodes_found,
		"banned_hits": banned_hits,
		"script_banned_hits": script_banned_hits,
		"lingering_disk_trees": lingering_disk_trees,
		"missing_ruin_heroes": missing_heroes,
		"ch1_zero_tree_nodes_ok": tree_nodes_found.size() == 0,
		"ch1_zero_tree_assets_on_disk_and_scripts_ok": banned_hits.is_empty() and script_banned_hits.is_empty() and lingering_disk_trees.is_empty(),
		"all_gris_v2_ruin_heroes_mounted": missing_heroes.is_empty(),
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
	var scaled_steps := maxi(max_steps, int(ceil(float(max_steps) * 1.80)))
	for step in range(scaled_steps):
		if trav.global_position.y > 745.0:
			trav.global_position = game._last_safe_pos + Vector2(0.0, -4.0)
			trav.velocity = Vector2.ZERO
			trav.reset_physics_interpolation()
			game._reset_verlet_cloak(trav.global_position)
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
		var spd := Ch1Pure2DMain.MOVE_SPEED if trav.is_on_floor() else Ch1Pure2DMain.AIR_MOVE_SPEED
		trav.velocity.x = dir * spd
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
	trav.velocity = Vector2(dir * Ch1Pure2DMain.AIR_MOVE_SPEED, Ch1Pure2DMain.JUMP_VELOCITY)
	for _i in range(maxi(max_steps, 130)):
		if trav.global_position.y > 745.0:
			trav.global_position = game._last_safe_pos + Vector2(0.0, -4.0)
			trav.velocity = Vector2.ZERO
			trav.reset_physics_interpolation()
			game._reset_verlet_cloak(trav.global_position)
			return false
		var dx := target_x - trav.global_position.x
		if absf(dx) <= 12.0 and trav.is_on_floor():
			game._record_safe_ground()
			trav.velocity.x = 0.0
			return true
		var cur_dir := 1.0 if dx > 0.0 else -1.0
		if not trav.is_on_floor():
			trav.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		var spd := Ch1Pure2DMain.MOVE_SPEED if trav.is_on_floor() else Ch1Pure2DMain.AIR_MOVE_SPEED
		trav.velocity.x = cur_dir * spd
		var px := trav.global_position.x
		trav.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, cur_dir, absf(trav.global_position.x - px))
		await physics_frame
	trav.velocity.x = 0.0
	return absf(target_x - trav.global_position.x) <= 20.0


func _verify_seamless_bg_continuity() -> Dictionary:
	var tex := load("res://assets/ch1_2d/bg_distant_mountains_seamless.png") as Texture2D
	if tex == null:
		return {"ok": false, "max_col_diff_255": 999.0}
	var img := tex.get_image()
	var w := img.get_width()
	var h := img.get_height()
	var paper := Vector3(239.0, 235.0, 224.0)
	var max_diff := 0.0
	for seam_pair in [Vector2i(w - 1, 0), Vector2i(w / 2 - 1, w / 2)]:
		var x0: int = seam_pair.x
		var x1: int = seam_pair.y
		for y in range(h):
			var c0 := img.get_pixel(x0, y)
			var c1 := img.get_pixel(x1, y)
			var p0 := Vector3(c0.r * 255.0, c0.g * 255.0, c0.b * 255.0) * c0.a + paper * (1.0 - c0.a)
			var p1 := Vector3(c1.r * 255.0, c1.g * 255.0, c1.b * 255.0) * c1.a + paper * (1.0 - c1.a)
			var d := maxf(absf(p0.x - p1.x), maxf(absf(p0.y - p1.y), absf(p0.z - p1.z)))
			if d > max_diff:
				max_diff = d
	return {"ok": max_diff < 2.0, "max_col_diff_255": snappedf(max_diff, 0.01)}


func _has_node_named(root_node: Node, target_name: String) -> bool:
	var stack: Array[Node] = [root_node]
	while not stack.is_empty():
		var nd: Node = stack.pop_back()
		if String(nd.name) == target_name:
			return true
		for ch in nd.get_children():
			stack.append(ch)
	return false


func _verify_v3_audio_assets_and_crossfade() -> Dictionary:
	# 1. Verify Master Limiter (`ceiling_db == -1.0`), BGM Bus (`0.0 dB`), SFX Bus (`-5.5 .. -4.5 dB`)
	var bgm_bus_idx := AudioServer.get_bus_index(&"BGM")
	var sfx_bus_idx := AudioServer.get_bus_index(&"SFX")
	var master_limiter_ok := false
	if AudioServer.get_bus_effect_count(0) >= 1 and AudioServer.is_bus_effect_enabled(0, 0):
		var eff := AudioServer.get_bus_effect(0, 0)
		if eff is AudioEffectLimiter:
			master_limiter_ok = is_equal_approx((eff as AudioEffectLimiter).ceiling_db, -1.0)
	var bus_mix_ok := (
		master_limiter_ok
		and bgm_bus_idx != -1
		and sfx_bus_idx != -1
		and is_equal_approx(AudioServer.get_bus_volume_db(bgm_bus_idx), 0.0)
		and AudioServer.get_bus_volume_db(sfx_bus_idx) >= -5.55
		and AudioServer.get_bus_volume_db(sfx_bus_idx) <= -4.45
	)

	# 2. Verify all 3 pure-Eastern BGM tracks (`!= null`, `get_length() > 70s`, `loop == true`, `bus == &"BGM"`)
	var expected_bgms := [
		[game.bgm_zone_11_12_player, "res://assets/ch1_2d/audio_cc0/bgm_zone_11_12_guqin.ogg"],
		[game.bgm_zone_13_player, "res://assets/ch1_2d/audio_cc0/bgm_zone_13_xiao.ogg"],
		[game.bgm_zone_14_player, "res://assets/ch1_2d/audio_cc0/bgm_zone_14_shenxian.ogg"],
	]
	var bgm_3_tracks_ok := (game.bgm_zone_players.size() == 3)
	for pair in expected_bgms:
		var p: AudioStreamPlayer = pair[0]
		var exp_path: String = pair[1]
		if p == null or p.bus != &"BGM" or p.stream == null:
			bgm_3_tracks_ok = false
			continue
		var ogg := p.stream as AudioStreamOggVorbis
		if ogg == null or (not ogg.loop) or ogg.get_length() < 70.0 or ogg.resource_path != exp_path:
			bgm_3_tracks_ok = false

	# 3. Verify all 7 studio SFX categories (15 WAV assets: 4 stone steps, 4 ink steps, place/pickup, chirp/flutter, dissolve, era_shift, puzzle_solve)
	var sfx_7_studio_ok := true
	for rnd_pair in [
		[game.sfx_stone_step_player, 4],
		[game.sfx_ink_step_player, 4],
	]:
		var rp: AudioStreamPlayer = rnd_pair[0]
		var exp_cnt: int = rnd_pair[1]
		if rp == null or rp.bus != &"SFX" or rp.max_polyphony != 4 or not (rp.stream is AudioStreamRandomizer):
			sfx_7_studio_ok = false
			continue
		var rnd := rp.stream as AudioStreamRandomizer
		if rnd.streams_count != exp_cnt:
			sfx_7_studio_ok = false
			continue
		for s_i in range(exp_cnt):
			var sub := rnd.get_stream(s_i)
			if sub == null or sub.get_length() <= 0.05:
				sfx_7_studio_ok = false

	for single_p in [
		game.sfx_lantern_place_player,
		game.sfx_lantern_pickup_player,
		game.sfx_bird_chirp_player,
		game.sfx_bird_flutter_player,
		game.sfx_shadow_dissolve_player,
		game.sfx_era_shift_player,
		game.sfx_puzzle_solve_player,
	]:
		var sp := single_p as AudioStreamPlayer
		if sp == null or sp.bus != &"SFX" or sp.max_polyphony != 4 or sp.stream == null or sp.stream.get_length() <= 0.05:
			sfx_7_studio_ok = false

	# 4. Verify `audio_preview/.gdignore` and `CREDITS_AUDIO.md` exist on disk
	var gdignore_abs := ProjectSettings.globalize_path("res://audio_preview/.gdignore")
	var credits_abs := ProjectSettings.globalize_path("res://assets/ch1_2d/audio_cc0/CREDITS_AUDIO.md")
	var docs_and_gdignore_ok := FileAccess.file_exists(gdignore_abs) and FileAccess.file_exists(credits_abs)

	# 5. Deterministically verify Hysteresis & 2.25s Equal-Power Crossfade (`1-1/1-2 -> 1-3 -> 1-4`)
	var saved_zone := game.active_bgm_zone
	game.switch_bgm_zone(0, true)
	var hyst_ok := (
		game.compute_target_bgm_zone_for_x(7840.0, 0) == 0
		and game.compute_target_bgm_zone_for_x(7895.0, 0) == 1
		and game.compute_target_bgm_zone_for_x(7750.0, 1) == 1
		and game.compute_target_bgm_zone_for_x(7700.0, 1) == 0
		and game.compute_target_bgm_zone_for_x(11640.0, 1) == 1
		and game.compute_target_bgm_zone_for_x(11695.0, 1) == 2
		and game.compute_target_bgm_zone_for_x(11550.0, 2) == 2
		and game.compute_target_bgm_zone_for_x(11500.0, 2) == 1
	)

	# Crossfade 0 -> 1 (`2.25s` -> midpoint `1.125s`)
	game.switch_bgm_zone(1, false)
	var xf_started_01 := game.bgm_crossfade_active and (game.active_bgm_zone == 1) and game.bgm_zone_11_12_player.playing and game.bgm_zone_13_player.playing
	for _k in range(22):
		game._update_synchronized_stems_and_bloom(0.05)
	game._update_synchronized_stems_and_bloom(0.025) # exact 1.125s (t = 0.5)
	var g0_mid := game.get_bgm_zone_gain(0)
	var g1_mid := game.get_bgm_zone_gain(1)
	var pwr_mid_01 := g0_mid * g0_mid + g1_mid * g1_mid
	var xf_mid_01_ok := (absf(g0_mid - 0.7071) < 0.025) and (absf(g1_mid - 0.7071) < 0.025) and (absf(pwr_mid_01 - 1.0) < 0.02)
	for _k in range(24):
		game._update_synchronized_stems_and_bloom(0.05)
	var xf_end_01_ok := (not game.bgm_crossfade_active) and is_equal_approx(game.get_bgm_zone_gain(1), 1.0) and game.bgm_zone_11_12_player.stream_paused

	# Crossfade 1 -> 2 (`2.25s` -> midpoint `1.125s` -> finish)
	game.switch_bgm_zone(2, false)
	for _k in range(22):
		game._update_synchronized_stems_and_bloom(0.05)
	game._update_synchronized_stems_and_bloom(0.025)
	var g1_mid2 := game.get_bgm_zone_gain(1)
	var g2_mid2 := game.get_bgm_zone_gain(2)
	var pwr_mid_12 := g1_mid2 * g1_mid2 + g2_mid2 * g2_mid2
	var xf_mid_12_ok := (absf(g1_mid2 - 0.7071) < 0.025) and (absf(g2_mid2 - 0.7071) < 0.025) and (absf(pwr_mid_12 - 1.0) < 0.02)
	for _k in range(24):
		game._update_synchronized_stems_and_bloom(0.05)
	var xf_end_12_ok := (not game.bgm_crossfade_active) and is_equal_approx(game.get_bgm_zone_gain(2), 1.0) and game.bgm_zone_13_player.stream_paused and game.bgm_zone_14_player.playing

	game.switch_bgm_zone(saved_zone, true)
	return {
		"bus_mix_ok": bus_mix_ok,
		"bgm_3_tracks_ok": bgm_3_tracks_ok,
		"sfx_7_studio_ok": sfx_7_studio_ok,
		"docs_and_gdignore_ok": docs_and_gdignore_ok,
		"crossfade_equal_power_ok": hyst_ok and xf_started_01 and xf_mid_01_ok and xf_end_01_ok and xf_mid_12_ok and xf_end_12_ok,
		"midpoint_power_01": snappedf(pwr_mid_01, 0.001),
		"midpoint_power_12": snappedf(pwr_mid_12, 0.001),
	}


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

	var asset_audit := _scan_scene_for_zero_trees_and_ruin_heroes(game)
	var bg_seam_audit := _verify_seamless_bg_continuity()
	var zero_ghost_mini_pagoda_ok := not _has_node_named(game, "DistantTiltedPagodaMistSilhouette")
	var step_freq_hz := Ch1Pure2DMain.MOVE_SPEED / (Ch1Pure2DMain.WALK_CYCLE_STRIDE_PX * 0.5)
	var gait_speed_and_stride_ok := (
		Ch1Pure2DMain.MOVE_SPEED >= 142.0 and Ch1Pure2DMain.MOVE_SPEED <= 148.0
		and Ch1Pure2DMain.WALK_CYCLE_STRIDE_PX >= 124.0 and Ch1Pure2DMain.WALK_CYCLE_STRIDE_PX <= 130.0
		and step_freq_hz >= 2.15 and step_freq_hz <= 2.50
		and game.traveler_cloak_main_line != null
		and game.traveler_cloak_main_line.points.size() >= 20
	)

	# -------------------------------------------------------------------------
	# 0A. Benchmark Live Vulkan Forward+ Frame Rate (>= 60 FPS hard gate)
	#     Keep VSYNC_DISABLED during automated suite so `--fixed-fps 60` runs deterministically at uncapped GPU speed!
	# -------------------------------------------------------------------------
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	await _wait_frames(6)
	var t0 := Time.get_ticks_usec()
	var bench_frames := 48
	await _wait_frames(bench_frames)
	var elapsed_s := float(Time.get_ticks_usec() - t0) / 1000000.0
	var measured_fps := float(bench_frames) / maxf(elapsed_s, 0.0005)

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
	# SECTION 1-1: 卷一·壹《观星残晷》 (`1-1a` Sundial + `1-1b` Stone Lintel Ray-Clipping + Seal #1)
	# =========================================================================
	game.jump_to_section(1)
	game.reset_collected_seals()
	await _wait_physics(8)

	var zero_intrusive_tutorial_1_1a_ok := (
		game.tutorial_move_holder != null and (not game.tutorial_move_holder.visible)
		and game.tutorial_sun_holder != null and (not game.tutorial_sun_holder.visible)
	)

	await _walk_to_x(1055.0, 260)
	game.set_sun_angle(82.0)
	game.shadow_engine.update_all_shadows(0.016)
	var c11a := game.shadow_engine.get_caster("c11a_sundial_gnomon")
	var unbridged_1_1a_blocks_ok := (c11a != null) and (not c11a.is_bridged)

	game.set_sun_angle(28.0, true)
	game._star_arc_reveal_cur = 0.88
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var s11a_crossed_ok := await _walk_to_x(2225.0, 460)

	# `1-1b` HARD ANTI-SKIP GATE: Stone Lintel Geometric Ray-Clipping (`门楣光线截断`)!
	# Prove from Left Low Slope (`X = 2225, Y = 526`) that pulling the sun to ANY low right angle (`120°..168°`)
	# causes the collapsed stone lintel to physically clip `c11b_right_huabiao`'s shadow well short of `X = 2260`,
	# AND physically attempting to walk/jump right cannot reach Central High Plinth or Right High Plateau!
	var c11b_l := game.shadow_engine.get_caster("c11b_left_huabiao")
	var c11b_r := game.shadow_engine.get_caster("c11b_right_huabiao")
	var lintel_clips_all_low_angles_ok := (c11b_r != null)
	for test_ang in [120.0, 138.0, 152.0, 162.0, 168.0]:
		game.set_sun_angle(test_ang, false)
		game.shadow_engine.update_all_shadows(0.016)
		if c11b_r.last_tip_x <= 2480.0:
			lintel_clips_all_low_angles_ok = false
		if test_ang >= 152.0 and (not c11b_r.last_occluded_by_lintel or c11b_r.last_clipped_reach >= c11b_r.last_unoccluded_reach):
			lintel_clips_all_low_angles_ok = false

	game.set_sun_angle(164.0, false)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var low_slope_skip_attempt := await _walk_to_x(2620.0, 140, true)
	var lintel_blocks_low_slope_skip_ok := (
		lintel_clips_all_low_angles_ok
		and (not low_slope_skip_attempt)
		and (game.traveler.global_position.x < 2520.0)
	)
	await _walk_to_x(2225.0, 160)

	# `1-1b` UNIQUE SOLUTION Step 1: Left-low sun (`25°`) casts `c11b_left_huabiao` uphill onto Central High Stone Plinth (`2650, Y=462`)
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var s11b_reached_plinth_ok := (c11b_l != null and c11b_l.is_bridged) and (await _walk_to_x(2650.0, 240))
	s11b_reached_plinth_ok = s11b_reached_plinth_ok and (game.traveler.global_position.y <= 472.0)

	# `1-1b` UNIQUE SOLUTION Step 2: Reverse sun across zenith to right-low (`152°`) -> rays pass UNDER the slanted stone lintel
	# connecting Central High Stone Plinth (`Y=462`) up to Right High Plateau (`Y=408`)!
	game.set_sun_angle(152.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var s11b_under_lintel_reversal_ok := (not c11b_l.is_bridged) and c11b_r.is_bridged

	# Capture Deliverable #2: `shots/ruins_01_sundial_lintel.jpg` (< 220 KB)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(2485.0, 468.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.86
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_ruins_01 := await _save_shot("ruins_01_sundial_lintel.jpg", 215)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	var s11b_climbed_plateau_ok := await _walk_to_x(3140.0, 280)
	s11b_climbed_plateau_ok = s11b_climbed_plateau_ok and (game.traveler.global_position.y <= 420.0)

	# Hidden Ink Seal `#1` (`seal_1_spire` at `(1945, 432)`): fold back to Left Huabiao & dial extreme right-low sun (`164°`)!
	await _walk_to_x(2650.0, 260)
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(2215.0, 240)
	game.set_sun_angle(164.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(1985.0, 180)
	await _hop_toward_x(1945.0, 90)
	await _wait_physics(6)
	var seal_1_collected_ok := game.is_seal_collected("seal_1_spire") and (game.get_collected_seal_count() == 1)

	# Return across 1-1b to Right High Plateau (`3140`)
	await _walk_to_x(2225.0, 180)
	game.set_sun_angle(25.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(2650.0, 240)
	game.set_sun_angle(152.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(3140.0, 260)
	print("[RUINS] 1-1 ok: 11a=", s11a_crossed_ok, " lintel_blk=", lintel_blocks_low_slope_skip_ok, " plinth=", s11b_reached_plinth_ok, " climb=", s11b_climbed_plateau_ok, " seal1=", seal_1_collected_ok)

	# =========================================================================
	# SECTION 1-2: 卷一·贰《断坊衡梁》 (`1-2a` Two-Tier Foldback + Tiles Rescue + `1-2b` Seesaw Elevator + Seal #2)
	# =========================================================================
	# Walk straight right (`D`) onto Upper Left Ruined Stone Archway (`X = 5080, Y = 392`)
	var reached_upper_left_arch_ok := await _walk_to_x(5080.0, 900)
	reached_upper_left_arch_ok = reached_upper_left_arch_ok and (game.traveler.global_position.y <= 406.0)

	# `1-2a` HARD ANTI-SKIP GATE #1: Unloaded `+26°` Ancient Wood Balance Beam points into high sky at ALL sun angles!
	var c12b := game.shadow_engine.get_caster("c12b_balance_beam")
	var unloaded_beam_never_bridges_ok := (c12b != null)
	for test_ang in [20.0, 45.0, 80.0, 120.0, 148.0, 164.0]:
		game.set_sun_angle(test_ang, false)
		game.shadow_engine.update_all_shadows(0.016)
		if c12b.is_bridged:
			unloaded_beam_never_bridges_ok = false

	# Fold back LEFT (`A`) down `s12_switchback_descent` (`4715 -> 4240`) onto the lower valley floor (`Y >= 560`)!
	var folded_back_down_to_valley_ok := await _walk_to_x(4195.0, 460)
	folded_back_down_to_valley_ok = folded_back_down_to_valley_ok and (game.traveler.global_position.y >= 552.0)

	# Walk right along lower valley floor to Creek Pillar (`5270`), cast shadow (`28°`) across creek (`5315..5518`), lift broken white tiles (`F`)!
	await _walk_to_x(5270.0, 480)
	game.set_sun_angle(28.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	await _walk_to_x(5618.0, 220)

	var rescue_res := game.try_context_interact()
	await _wait_physics(6)
	game._update_contextual_prompt(0.25)
	var bird_hint_shown_ok := game._hint_bird_perch_shown and (not game._hint_bird_perch_dismissed) and ("R 唤青鸟落栖" in game.world_prompt_label.text)
	await create_timer(0.55).timeout
	var bird_rescued_ok := game.bird_rescued and (rescue_res == "rescued_bird") and bird_hint_shown_ok and (game.niche_tiles_node != null and not game.niche_tiles_node.visible)

	# Hidden Ink Seal `#2` (`seal_2_shoal_ledge` at `(5635, 467)`): Perch Spirit Bird on `valley_lever_pivot` + right-low sun (`154°`)!
	game.set_sun_angle(154.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var lv_tip := (game.valley_lever_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	var cmd_lv := game.command_spirit_bird_at(lv_tip + Vector2(12.0, -10.0), false)
	var bird_hint_faded_after_r_ok := game._hint_bird_perch_dismissed
	await create_timer(0.46).timeout
	await _wait_physics(6)
	var c12_hid := game.shadow_engine.get_caster("c12_hidden_lever_arm")
	await _walk_to_x(5782.0, 120)
	await _walk_to_x(5665.0, 160)
	await _hop_toward_x(5635.0, 90)
	await _wait_physics(6)
	var seal_2_collected_ok := (cmd_lv == "valley_lever") and bird_hint_faded_after_r_ok and c12_hid.is_bridged and game.is_seal_collected("seal_2_shoal_ledge") and (game.get_collected_seal_count() == 2)

	# Recall bird (`Shift+R`), cross lower creek back left (`sun = 28°`) to `3945`, and climb `s12_upper_viaduct` back to Upper Left Stone Archway (`5080, Y=392`)!
	game.command_spirit_bird_at(game.traveler.global_position, true)
	game.set_sun_angle(28.0, true)
	await _wait_physics(6)
	await _walk_to_x(3945.0, 760)
	var returned_upper_arch_ok := await _walk_to_x(5080.0, 560)
	returned_upper_arch_ok = returned_upper_arch_ok and (game.traveler.global_position.y <= 406.0)

	# `1-2b` STEP 1: Dial right-low sun (`148°`) & command Spirit Bird (`R`) onto `balance_beam_pivot` (`BirdPerchTip`) -> smooth `-8.0°` depression!
	game.set_sun_angle(148.0, true)
	var bm_tip := (game.balance_beam_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	var cmd_bm := game.command_spirit_bird_at(bm_tip + Vector2(-12.0, 8.0), false)
	await _wait_physics(105)
	var beam_depressed_connected_ok := (
		(cmd_bm == "balance_beam")
		and (absf(game._beam_1_2_angle_deg - Ch1LevelLayout.BEAM_ANGLE_DEPRESSED_DEG) <= 0.45)
		and c12b.is_bridged
		and (not c12b.is_elevated_bridged)
	)

	# Walk traveler onto mid-span of the depressed balance-beam shadow bridge (`X = 5535`)
	var stepped_onto_mid_beam_ok := await _walk_to_x(5535.0, 240)

	# Capture Deliverable #3: `shots/ruins_02_archway_beam.jpg` (< 220 KB)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	_frame_gris_panel_shot(5475.0, 480.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.84
	game._update_sky_sun_shader()
	await _wait_frames(8)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	var img_ruins_02 := await _save_shot("ruins_02_archway_beam.jpg", 215)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	# `1-2b` HARD ANTI-SKIP GATE #2: Single depression (`-8.0°`) STILL cannot reach Right High Stone Archway (`Y = 304`, `94px` step > `60px` max jump)!
	var depressed_only_attempt := await _walk_to_x(5885.0, 120, true)
	await _settle_traveler_gravity(36)
	var single_depression_blocks_high_arch_ok := (
		stepped_onto_mid_beam_ok
		and (not depressed_only_attempt)
		and (game.traveler.global_position.x < 5839.0)
		and (game.traveler.global_position.y > 365.0)
	)

	# Walk cleanly back to mid-bridge (`X = 5560`), stand steady, and press `R` (toggle on `balance_beam` anchor / recall) to release counterweight!
	await _walk_to_x(5560.0, 140)
	await _wait_physics(6)
	var pre_lift_y := game.traveler.global_position.y
	var cur_bm_tip := (game.balance_beam_pivot.get_node("BirdPerchTip") as Marker2D).global_position
	var release_bm_res := game.command_spirit_bird_at(cur_bm_tip, false)

	# Frame-by-frame physics verification across 88 frames of `-8.0° -> +14.5°` seesaw shadow elevator lift (0 tunneling, 0 catapulting!)
	var lift_min_vy := 0.0
	var lift_max_y := pre_lift_y
	var lift_zero_fallthrough_ok := true
	for _lf in range(88):
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = 0.0
		game.traveler.move_and_slide()
		if game.traveler.velocity.y < lift_min_vy:
			lift_min_vy = game.traveler.velocity.y
		if game.traveler.global_position.y > lift_max_y:
			lift_max_y = game.traveler.global_position.y
		if game.traveler.global_position.y > 420.0:
			lift_zero_fallthrough_ok = false
		await physics_frame

	var post_lift_y := game.traveler.global_position.y
	var seesaw_elevator_lift_physics_ok := (
		(release_bm_res == "shoulder")
		and game._beam_1_2_elevator_latched
		and (game._beam_1_2_angle_deg >= 12.0 and game._beam_1_2_angle_deg <= 16.0)
		and c12b.is_elevated_bridged
		and lift_zero_fallthrough_ok
		and (lift_min_vy >= -65.0)
		and (post_lift_y <= pre_lift_y - 45.0)
	)

	var climbed_right_high_archway_ok := await _walk_to_x(5940.0, 220)
	climbed_right_high_archway_ok = climbed_right_high_archway_ok and (game.traveler.global_position.y <= 314.0)
	var bgm_zone_in_1_2_ok := (game.active_bgm_zone == 0) and game.bgm_zone_11_12_player.playing and (not game.bgm_zone_11_12_player.stream_paused)
	print("[RUINS] 1-2 ok: unloaded_blk=", unloaded_beam_never_bridges_ok, " fold=", folded_back_down_to_valley_ok, " bird=", bird_rescued_ok, " seal2=", seal_2_collected_ok, " dep_blk=", single_depression_blocks_high_arch_ok, " lift=", seesaw_elevator_lift_physics_ok, " high_arch=", climbed_right_high_archway_ok)

	# =========================================================================
	# SECTION 1-3: 卷一·叁《云门孤亭》 (`1-3a` Strong-Light Dissolve + Seal #3 + `1-3b` 3× Pavilion Shadow Bridge)
	# =========================================================================
	await _walk_to_x(8435.0, 1100)
	var bgm_zone_switched_to_1_3_ok := (game.active_bgm_zone == 1) and game.bgm_zone_13_player.playing and (not game.bgm_zone_13_player.stream_paused)
	game.set_sun_angle(30.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)

	# Verify 0 floating shadow inside Cloud-Gate Cavern hollow archway (`X = 9820, Y = 490`)
	var c13_wall := game.shadow_engine.get_caster("c13_cloud_wall_pavilion")
	var hole_mask_empty := not game.shadow_engine.is_world_point_on_solid_cloud_wall(Vector2(9820.0, 490.0))
	var space_state := game.get_world_2d().direct_space_state
	var rq := PhysicsRayQueryParameters2D.create(Vector2(9820.0, 435.0), Vector2(9820.0, 545.0), 2)
	var ray_hit := space_state.intersect_ray(rq)
	var zero_floating_shadow_ok := (c13_wall != null) and c13_wall.last_cloud_gap_severed and (not c13_wall.is_bridged) and hole_mask_empty and ray_hit.is_empty()

	# Pick up Cinnabar Lantern in Low Pavilion (`X = 8460`)
	await _walk_to_x(8458.0, 80)
	var pick_res := game.try_context_interact()
	await _wait_physics(4)
	var lantern_pickup_ok := (pick_res == "picked_up_lantern") and game.has_lantern_unlocked and (game.lantern_state == "held")

	# `1-3a` STEP 1: Walk onto `1-3a` (`8735..9025`) HOLDING the lit Cinnabar Lantern -> melts bridge & triggers `「F 随地放灯 · R 唤鸟衔灯」`!
	var c13a := game.shadow_engine.get_caster("c13a_low_ruin_pillar")
	var held_cross_attempt := await _walk_to_x(9060.0, 145, false)
	await _hop_toward_x(9060.0, 48)
	await _wait_physics(18)
	game._update_contextual_prompt(0.25)
	var dissolve_hint_shown_ok := game._hint_lantern_dissolve_shown and ("F 随地放灯" in game.world_prompt_label.text)
	var s13a_held_dissolve_blocked_ok := (
		(not held_cross_attempt)
		and c13a.last_dissolved_by_light
		and (not c13a.is_bridged)
		and dissolve_hint_shown_ok
		and (game.traveler.global_position.x < 9022.0)
		and (game.traveler.global_position.y >= 640.0)
	)

	# `1-3a` STEP 2: Walk back left to `8490`, press `F` to place lantern on ground -> cross empty-handed -> `Shift+R` Spirit Bird fetches lantern!
	await _walk_to_x(8490.0, 340)
	var place_ground_res := game.try_context_interact()
	await _wait_physics(4)
	var s13a_ground_place_ok := (place_ground_res == "placed_lantern_on_ground") and (game.lantern_state == "ground") and c13a.is_bridged and (not c13a.last_dissolved_by_light)

	var s13a_empty_crossed_ok := await _walk_to_x(9065.0, 260)
	var ferry_13a_res := game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.20).timeout
	await _wait_physics(6)
	var s13a_bird_ferry_returned_ok := (ferry_13a_res == "fetched_placed_lantern_to_hand") and (game.lantern_state == "held") and game.carrying_lantern and game._hint_lantern_dissolve_dismissed

	# Hidden Ink Seal `#3` (`seal_3_cavern_niche` at `(9845, 456)`): ground lantern at cavern mouth (`9555`) magnifies short ruined stone pillar!
	await _walk_to_x(9555.0, 240)
	game._facing_right = true
	var c13_niche := game.shadow_engine.get_caster("c13_niche_short_pillar")
	var niche_unlit_ok := (c13_niche != null) and (not c13_niche.is_bridged)
	var place_niche_res := game.try_context_interact()
	await _wait_physics(4)
	var niche_lit_ok := (place_niche_res == "placed_lantern_on_ground") and c13_niche.exempt_dissolve and c13_niche.is_bridged
	await _walk_to_x(9845.0, 220)
	await _wait_physics(6)
	var seal_3_collected_ok := niche_unlit_ok and niche_lit_ok and game.is_seal_collected("seal_3_cavern_niche") and (game.get_collected_seal_count() == 3)

	# Retrieve ground lantern & climb `s13_cloud_gate_upper_ramp` to Cloud-Gate Hexagonal Stone Pavilion Hook (`9604, Y=413`)!
	await _walk_to_x(9568.0, 200)
	var pick_niche_res := game.try_context_interact()
	var retrieved_niche_lamp_ok := (pick_niche_res == "picked_up_placed_lantern") and (game.lantern_state == "held")
	await _walk_to_x(9145.0, 260)
	await _hop_toward_x(9235.0, 85)

	# `1-3b` STEP 1 ("以亭影为桥"): First prove unhung Pavilion Left Chasm (`9584..9682`, `74px` vertical step > `60px` max jump) blocks direct jump,
	# then hang Cinnabar Lantern on Pavilion Stone Hook (`9552`, `F`) -> `3.0×` Pavilion Flying-Eave Shadow Bridge!
	await _walk_to_x(9578.0, 260)
	await _hop_toward_x(9695.0, 65)
	await _settle_traveler_gravity(24)
	var unhung_pavilion_chasm_blocks_ok := (game.traveler.global_position.y > 490.0)
	await _walk_to_x(9145.0, 320)
	await _hop_toward_x(9235.0, 85)
	await _walk_to_x(9570.0, 260)
	var hang_hook_res := game.try_context_interact()
	await _wait_physics(4)
	var s13b_pavilion_3x_exempt_ok := (
		unhung_pavilion_chasm_blocks_ok
		and (hang_hook_res == "hung_lantern_on_hook_1_3b")
		and (game.lantern_state == "hook_1_3b")
		and c13_wall.exempt_dissolve
		and (c13_wall.last_magnification >= 2.95)
		and c13_wall.is_bridged
	)

	var reached_cavern_ridge_ok := await _walk_to_x(9698.0, 180)
	reached_cavern_ridge_ok = reached_cavern_ridge_ok and (game.traveler.global_position.y <= 364.0)

	# `1-3b` STEP 2: Dial sun `26°` for Right Span -> verify Hook Lantern `R_dissolve` melts Right-Span Ruined Pillar Shadow with organic arc!
	game.set_sun_angle(26.0, true)
	game.shadow_engine.update_all_shadows(0.016)
	await _wait_physics(4)
	var c13b_right := game.shadow_engine.get_caster("c13b_right_span_pillar")
	var hook_dissolves_right_span_flags_ok := (c13b_right != null) and c13b_right.last_dissolved_by_light and (not c13b_right.is_bridged)

	# Capture Deliverable #4: `shots/ruins_03_pavilion_shadow_bridge.jpg` (< 220 KB)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	_frame_gris_panel_shot(9845.0, 388.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.80
	game._update_sky_sun_shader()
	await _wait_frames(8)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	var img_ruins_03 := await _save_shot("ruins_03_pavilion_shadow_bridge.jpg", 215)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	# Prove jumping right off Cavern-Top Central Ridge while lantern stays on hook fails (falls >= 120px into cavern below Y=430)!
	await _hop_toward_x(9865.0, 65)
	await _settle_traveler_gravity(28)
	var hook_blocks_right_span_jump_ok := hook_dissolves_right_span_flags_ok and (game.traveler.global_position.x < 10040.0) and (game.traveler.global_position.y > 430.0)

	# Re-climb `3.0×` pavilion shadow onto Cavern-Top Central Ridge (`9698, Y=354`) & command Spirit Bird (`R`) to High Pavilion eaves!
	await _walk_to_x(9145.0, 380)
	await _hop_toward_x(9235.0, 85)
	await _walk_to_x(9698.0, 320)

	var ferry_13b_res := game.command_spirit_bird_at(Ch1LevelLayout.HIGH_PAVILION_HOVER_POS + Vector2(12.0, -10.0), false)
	await create_timer(1.25).timeout
	await _wait_physics(6)
	var right_span_condensed_ok := (ferry_13b_res == "bird_ferry_from_placed") and (game.lantern_state == "bird") and (not c13b_right.last_dissolved_by_light) and c13b_right.is_bridged

	var climbed_high_pavilion_ok := await _walk_to_x(10355.0, 340)
	climbed_high_pavilion_ok = climbed_high_pavilion_ok and (game.traveler.global_position.y <= 296.0)
	await create_timer(0.75).timeout
	await _wait_physics(6)
	var pavilion_bird_handoff_ok := (game.lantern_state == "held") and game.carrying_lantern
	print("[RUINS] 1-3 ok: 13a_blk=", s13a_held_dissolve_blocked_ok, " 13a_ferry=", s13a_bird_ferry_returned_ok, " seal3=", seal_3_collected_ok, " pav3x=", s13b_pavilion_3x_exempt_ok, " 13b_blk=", hook_blocks_right_span_jump_ok, " condense=", right_span_condensed_ok, " handoff=", pavilion_bird_handoff_ok)

	# =========================================================================
	# SECTION 1-4: 卷一·肆《残塔古渡》 (`1-4a` 1F Rubble Block + 2F Left Switchback + Seal #4 + `1-4b` Time-Anchor & 2.5s Anti-Stuck)
	# =========================================================================
	var reached_14a_bridgehead_ok := await _walk_to_x(13795.0, 1650)
	await _wait_physics(16)
	var bgm_zone_switched_to_1_4_ok := (game.active_bgm_zone == 2) and game.bgm_zone_14_player.playing and (not game.bgm_zone_14_player.stream_paused)
	var pre_ent := game.get_dual_time_entity("bridge_1_4a_pre_pagoda")
	var door_14a_ent := game.get_dual_time_entity("door_1_4a_pagoda_entry")
	var stairs_2f_ent := game.get_dual_time_entity("stairs_1_4a_2f_west_switchback")
	var gal_2f_ent := game.get_dual_time_entity("gallery_1_4a_2f_east_dawn")
	var post_ent := game.get_dual_time_entity("bridge_1_4b_grand_flying_arch")
	var gate_14b_ent := game.get_dual_time_entity("gate_1_4b_far_shore_pass")

	# 1. Prove Dusk collapsed Pre-Pagoda Bridge physically blocks crossing
	var dusk_pre_blocked_attempt := await _walk_to_x(14320.0, 160)
	var s14a_dusk_bridge_blocks_ok := (game.global_era_t >= 0.95) and (not bool(pre_ent.get("collider_solid", true))) and (not dusk_pre_blocked_attempt)
	await _walk_to_x(13795.0, 180)

	# 2. Dial Morning (`34°`), cross Pre-Pagoda Bridge holding lantern (`time_anchor_active == false`), prove closed 1F West Door blocks entry
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	var held_time_anchor_sleeps_ok := game.carrying_lantern and (not game.time_anchor_active)
	var morning_door_attempt := await _walk_to_x(14560.0, 320)
	var s14a_morning_cross_and_door_blocks_ok := (
		held_time_anchor_sleeps_ok
		and (game.global_era_t <= 0.05)
		and bool(pre_ent.get("collider_solid", false))
		and (not morning_door_attempt)
		and bool(door_14a_ent.get("door_closed", false))
		and (game.traveler.global_position.x >= 14460.0 and game.traveler.global_position.x < Ch1LevelLayout.PAGODA_DOOR_X - 2.0)
	)

	# 3. Dial Dusk (`142°`) to crumble 1F West Door open, step inside Pagoda 1F Hall (`14620, Y=536`),
	#    and PHYSICALLY PROVE holding `D` + jumping on 1F is 100% hard-blocked at `X < 14742` in BOTH Dusk AND Morning!
	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	await _walk_to_x(14620.0, 140)
	var dusk_1f_direct_attempt := await _walk_to_x(14890.0, 140, true)
	var dusk_1f_blocked_ok := (not dusk_1f_direct_attempt) and (game.traveler.global_position.x < Ch1LevelLayout.PAGODA_1F_RUBBLE_WALL_X)

	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	var morning_1f_direct_attempt := await _walk_to_x(14890.0, 140, true)
	var morning_1f_blocked_ok := (not morning_1f_direct_attempt) and (game.traveler.global_position.x < Ch1LevelLayout.PAGODA_1F_RUBBLE_WALL_X)
	var pagoda_1f_rubble_hard_block_ok := dusk_1f_blocked_ok and morning_1f_blocked_ok

	# 4. `1-4a` UNIQUE SOLUTION: Dial Dusk (`142°`) inside 1F Hall (`X ~ 14725`), fold back LEFT (`A`) up the Dusk Switchback Stairs (`14704 -> 14480, Y: 536 -> 368`)!
	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	await _walk_to_x(14726.0, 90)
	await _walk_to_x(14575.0, 180)

	# Capture Deliverable #5: `shots/ruins_04_pagoda_2f_switchback.jpg` (< 220 KB)
	# (Showcases 1F East collapsed pale-white rubble blockade + Dusk leftward-ascending ruined stone switchback stairs + 1448px white pagoda!)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	_frame_gris_panel_shot(14615.0, 456.0, Ch1Pure2DMain.ZOOM_VISTA)
	game._star_arc_reveal_cur = 0.84
	game._update_sky_sun_shader()
	await _wait_frames(8)
	var img_ruins_04 := await _save_shot("ruins_04_pagoda_2f_switchback.jpg", 215)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	# Finish ascending leftward switchback stairs onto Pagoda 2F West Platform (`X = 14468, Y = 368`)!
	var climbed_2f_west_platform_ok := await _walk_to_x(14468.0, 180)
	climbed_2f_west_platform_ok = climbed_2f_west_platform_ok and bool(stairs_2f_ent.get("collider_solid", false)) and (game.traveler.global_position.y <= 376.0)

	# 5. Hidden Ink Seal `#4` (`seal_4_pagoda_west_eave` at `(14058, 284)` -> `4/4` seals!) from Pagoda 2F West Wing (`Y = 368`):
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	await _walk_to_x(14415.0, 140)
	await _wait_physics(6)
	game._facing_right = false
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
	await _walk_to_x(14310.0, 140)
	await _hop_toward_x(14235.0, 100)
	await _walk_to_x(14058.0, 220)
	await _wait_physics(8)
	var seal_4_collected_ok := seal4_dual_state_ok and game.is_seal_collected("seal_4_pagoda_west_eave") and (game.get_collected_seal_count() == 4)

	# Walk right across Dusk West Beam (`14075..14265`) + anchored Morning West Watch-Pier (`14290..14454`)
	# FIRST onto the permanent Pagoda 2F West Platform (`14485, Y=368`), THEN recall lantern (`Shift+R`) and dial Morning (`34°`)
	# to restore 2F East Stone Gallery (`14510..14858, Y=368`) and walk RIGHT onto the 2F Grand Flying Bridge!
	await _walk_to_x(14255.0, 180)
	await _hop_toward_x(14320.0, 90)
	await _walk_to_x(14492.0, 180)
	game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.25).timeout
	await _wait_physics(8)
	game.set_sun_angle(34.0, true)
	await _wait_physics(26)
	var crossed_2f_east_gallery_ok := bool(gal_2f_ent.get("collider_solid", false)) and (await _walk_to_x(14885.0, 260))
	crossed_2f_east_gallery_ok = crossed_2f_east_gallery_ok and (game.traveler.global_position.y <= 382.0)

	# 6. `1-4b` HARD ANTI-SKIP & 2.5s ANTI-STUCK GUIDANCE VERIFICATION:
	#    Walk in Morning across 2F Grand Flying Bridge (`14885 -> 16125`) up to the closed Far-Shore Stone Pass Gate (`16155`),
	#    prove gate hard-blocks walking/jumping, then dwell `> 2.5s` (`165` physics frames) and verify anti-stuck bird circle + warm-gold thread + hint!
	await _walk_to_x(16125.0, 720)
	var morning_gate_skip_attempt := await _walk_to_x(16220.0, 120, true)
	await _settle_traveler_gravity(32)
	var morning_unanchored_gate_blocks_ok := (
		(not morning_gate_skip_attempt)
		and bool(gate_14b_ent.get("door_closed", false))
		and (game.traveler.global_position.x < Ch1LevelLayout.STONE_GATE_POS.x - 10.0)
	)
	await _wait_physics(168)
	var antistuck_2_5s_guidance_triggered_ok := (
		game._gate_1_4_antistuck_triggered
		and game._gate_1_4_antistuck_bird_circled
		and (game._gate_1_4_gold_thread_line != null and game._gate_1_4_gold_thread_line.visible)
		and game.world_prompt_node.visible
		and ("R 唤青鸟衔灯定格光阴" in game.world_prompt_label.text)
	)
	await create_timer(1.15).timeout

	# Walk back across 2F Grand Flying Bridge to 2F East Gallery bridgehead (`14845, Y=368`), dial Dusk (`142°`),
	# command Spirit Bird (`R`) to hover with lantern at open Dusk Far-Shore Stone Gate (`GATE_1_4_HOVER_POS`)!
	await _walk_to_x(14845.0, 760)
	game.set_sun_angle(142.0, true)
	await _wait_physics(28)
	var dusk_flying_bridge_collapsed_ok := (not bool(post_ent.get("collider_solid", true))) and (not bool(gate_14b_ent.get("door_closed", true)))

	var cmd_14b_res := game.command_spirit_bird_at(Ch1LevelLayout.GATE_1_4_HOVER_POS + Vector2(12.0, -10.0), false)
	await create_timer(1.25).timeout
	await _wait_physics(26)
	var bird_froze_dusk_gate_ok := (
		(cmd_14b_res == "bird_ferry_from_hand")
		and (game.lantern_state == "bird")
		and game.time_anchor_active
		and (game.frozen_era_t >= 0.95)
		and bool(gate_14b_ent.get("is_anchored", false))
	)
	var antistuck_permanently_faded_ok := (
		game._gate_1_4_ever_anchored
		and (not game._gate_1_4_gold_thread_line.visible)
		and (not game.world_prompt_node.visible)
		and (not ("R 唤青鸟衔灯定格光阴" in game.world_prompt_label.text))
	)

	# Dial Sun back to Morning Prosperity (`20°`): 2F Grand Flying Bridge condenses SOLID while Stone Gate stays FROZEN OPEN!
	game.set_sun_angle(20.0, true)
	await _wait_physics(28)
	var dual_era_coexist_ok := (
		bird_froze_dusk_gate_ok
		and (game.global_era_t <= 0.05)
		and bool(post_ent.get("collider_solid", false))
		and bool(gate_14b_ent.get("is_anchored", false))
		and (not bool(gate_14b_ent.get("door_closed", true)))
	)

	var on_flying_bridge_ok := await _walk_to_x(15340.0, 260)
	game.manual_camera_override = false
	game._snap_camera_to_traveler()
	game._star_arc_reveal_cur = 0.88
	game._update_sky_sun_shader()
	await _wait_frames(8)

	var m_vista_1_4 := _measure_traveler_screen_metrics()
	var vista_height_ok: bool = (float(m_vista_1_4["height_pct"]) >= 5.2 and float(m_vista_1_4["height_pct"]) <= 6.2)
	var vista_y_band_ok: bool = (float(m_vista_1_4["foot_screen_y_pct"]) >= 66.0 and float(m_vista_1_4["foot_screen_y_pct"]) <= 76.0)

	# Capture Deliverable #6: `shots/ruins_05_time_anchor_gate.jpg` (< 220 KB)
	# (Morning 2F Grand Flying Bridge + 1448px White Pagoda piercing top frame + Spirit Bird golden-cinnabar dual-silk halo freezing open Dusk Gate
	#  + Full-Screen Shiqing-Green Watercolor Bloom Wave!)
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	for _s05 in range(22):
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = Ch1Pure2DMain.MOVE_SPEED
		var px05 := game.traveler.global_position.x
		game.traveler.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, 1.0, absf(game.traveler.global_position.x - px05))
		await physics_frame
	game.traveler.velocity.x = 0.0
	game._facing_right = true
	game.traveler_sprite.flip_h = false
	game.traveler_sprite.frame = 3
	_frame_gris_panel_shot(15385.0, 438.0, Ch1Pure2DMain.ZOOM_VISTA)
	var pagoda_spire_world_y := Ch1LevelLayout.PAGODA_FOOT_POS.y - Ch1LevelLayout.PAGODA_VISUAL_HEIGHT
	var pagoda_spire_screen_y := 360.0 + (pagoda_spire_world_y - game.cam_2d.position.y) * game.cam_2d.zoom.y
	var epic_pagoda_pierces_top_frame_ok := (Ch1LevelLayout.PAGODA_VISUAL_HEIGHT >= 1350.0) and (pagoda_spire_screen_y < -80.0)

	var saved_bloom_cur := game._zone_bloom_cur
	game._zone_bloom_cur = Vector4(1.0, 1.0, 1.0, 0.92)
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", game._zone_bloom_cur)
	game._sync_spring_bloom_atmosphere()
	game._bloom_wave_origin = game.traveler.global_position
	game._bloom_wave_radius = 680.0
	game._bloom_wave_alpha = 0.94
	game._star_arc_reveal_cur = 0.88
	game._time_anchor_halo_reveal = 1.0
	if game.world_lantern_time_halo_rect != null and game.world_lantern_time_halo_mat != null:
		game.world_lantern_time_halo_rect.visible = true
		game.world_lantern_time_halo_mat.set_shader_parameter("u_reveal", 1.0)
	game._update_sky_sun_shader()
	await _wait_frames(8)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	var img_ruins_05 := await _save_shot("ruins_05_time_anchor_gate.jpg", 215)
	game._bloom_wave_alpha = 0.0
	game._bloom_wave_radius = 0.0
	game._zone_bloom_cur = saved_bloom_cur
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", game._zone_bloom_cur)
	game._sync_spring_bloom_atmosphere()
	if game.section_seal_holder != null:
		game.section_seal_holder.visible = true
	game.manual_camera_override = false

	# 7. Verify Anti-Crush Safe Push-Out inside Stone Pass Gate doorway (`X = 16153`), then re-open & pass through to Finale Great Cliff!
	var stepped_into_open_gate_ok := await _walk_to_x(Ch1LevelLayout.STONE_GATE_POS.x - 2.0, 380)
	game.command_spirit_bird_at(game.traveler.global_position, true)
	await create_timer(1.25).timeout
	await _wait_physics(12)
	var anti_crush_pushout_ok := (
		stepped_into_open_gate_ok
		and (int(gate_14b_ent.get("anti_crush_triggered_count", 0)) >= 1)
		and bool(gate_14b_ent.get("door_closed", false))
		and (absf(game.traveler.global_position.x - Ch1LevelLayout.STONE_GATE_POS.x) >= 22.0)
	)

	if game.traveler.global_position.x < Ch1LevelLayout.STONE_GATE_POS.x:
		await _walk_to_x(Ch1LevelLayout.STONE_GATE_POS.x - 155.0, 160)
		game.set_sun_angle(142.0, true)
		await _wait_physics(28)
		game.command_spirit_bird_at(Ch1LevelLayout.GATE_1_4_HOVER_POS, false)
		await create_timer(1.15).timeout
		await _wait_physics(8)
		game.set_sun_angle(32.0, true)
		await _wait_physics(28)

	var reached_finale_cliff_ok := await _walk_to_x(Ch1LevelLayout.MIRROR_WORLD_POS.x - 6.0, 720)
	await create_timer(1.30).timeout
	game._update_contextual_prompt(0.25)
	var post_gate_bird_handoff_ok := (game.lantern_state == "held") and game.carrying_lantern
	var finale_zero_spoiler_ok := (
		game.finale_1_4_triggered
		and game.finale_holder.visible
		and (not game.has_mountain_mirror)
		and (not ("Tab" in game.world_prompt_label.text))
	)
	print("[RUINS] 1-4 ok: 1f_blk=", pagoda_1f_rubble_hard_block_ok, " 2f_sw=", climbed_2f_west_platform_ok, " 2f_gal=", crossed_2f_east_gallery_ok, " seal4=", seal_4_collected_ok, " antistuck=", antistuck_2_5s_guidance_triggered_ok and antistuck_permanently_faded_ok, " coexist=", dual_era_coexist_ok, " finale=", reached_finale_cliff_ok and post_gate_bird_handoff_ok)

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
	game._zone_bloom_cur = Vector4.ONE
	RenderingServer.global_shader_parameter_set("u_ch1_zone_bloom", Vector4.ONE)
	game._sync_spring_bloom_atmosphere()

	var v3_audio_audit := _verify_v3_audio_assets_and_crossfade()
	var audio_v3_eastern_bgm_and_crossfade_ok := (
		bool(v3_audio_audit["bus_mix_ok"])
		and bool(v3_audio_audit["bgm_3_tracks_ok"])
		and bool(v3_audio_audit["docs_and_gdignore_ok"])
		and bool(v3_audio_audit["crossfade_equal_power_ok"])
		and bgm_zone_in_1_2_ok
		and bgm_zone_switched_to_1_3_ok
		and bgm_zone_switched_to_1_4_ok
	)
	var sfx_7_studio_foley_wired_ok := bool(v3_audio_audit["sfx_7_studio_ok"])
	var thy3d_async_preload_ready_ok := (
		game._thy3d_preload_requested
		and game._thy3d_preload_ready
		and game.taohuayuan_3d_world != null
		and (not game.taohuayuan_3d_world.visible)
		and (game.taohuayuan_3d_world.ui_layer != null and not game.taohuayuan_3d_world.ui_layer.visible)
	)

	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	_frame_gris_panel_shot(Ch1LevelLayout.MIRROR_WORLD_POS.x - 220.0, 534.0, Ch1Pure2DMain.ZOOM_VISTA)
	await _wait_frames(10)
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	await _save_shot("raw_ch1_p6b_finale_cliff.png")
	game.manual_camera_override = false

	game.traveler.global_position = Vector2(Ch1LevelLayout.MIRROR_WORLD_POS.x - 6.0, 520.0)
	for _sm in range(6):
		game.traveler.velocity = Vector2(0.0, 120.0)
		game.traveler.move_and_slide()
		await physics_frame
	game.traveler.velocity = Vector2.ZERO

	var mirror_pick_res := game.try_context_interact()
	game._update_contextual_prompt(0.25)
	var mirror_pickup_ok := (mirror_pick_res == "picked_up_mountain_mirror") and game.has_mountain_mirror and ("Tab" in game.world_prompt_label.text)

	# Capture Panel 6A 100% Verlet Cloak Close-up Detail across open Xuan-sky hillcrest east of the western Huabiao (`ZERO` trees!):
	game.finale_1_4_triggered = false
	game.finale_holder.visible = false
	game.section_seal_holder.visible = false
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	if game.ink_seal_hud_holder != null:
		game.ink_seal_hud_holder.visible = false
	game.set_sun_angle(28.0, false)
	game.traveler.global_position = Vector2(13295.0, 494.0)
	game._facing_right = true
	game.lantern_state = "held"
	game.bird_location = "shoulder"
	game._bird_is_flying = false
	game._sync_all_puzzle_visuals()
	for _s in range(6):
		game.traveler.velocity = Vector2(0.0, 120.0)
		game.traveler.move_and_slide()
		await physics_frame
	game._reset_verlet_cloak(game.traveler.global_position)
	for _run_f in range(46):
		if not game.traveler.is_on_floor():
			game.traveler.velocity.y += Ch1Pure2DMain.GRAVITY * (1.0 / 60.0)
		game.traveler.velocity.x = Ch1Pure2DMain.MOVE_SPEED
		var prev_rx := game.traveler.global_position.x
		game.traveler.move_and_slide()
		game._animate_traveler_sprite(1.0 / 60.0, 1.0, absf(game.traveler.global_position.x - prev_rx))
		await physics_frame
	game.traveler.velocity = Vector2.ZERO
	game.traveler_sprite.frame = 0
	game.manual_camera_override = true
	game.cam_2d.zoom = Vector2(3.25, 3.25)
	game.cam_2d.position = game.traveler.global_position + Vector2(-14.0, -28.0)
	game.cam_2d.reset_physics_interpolation()
	game._update_sky_sun_shader()
	if game.world_prompt_node != null:
		game.world_prompt_node.visible = false
	await RenderingServer.frame_post_draw
	var img_p6a := await _save_shot("polish_06_hero_cloak_closeup.jpg", 215)
	await _save_shot("raw_ch1_p6a_closeup_detail.png")

	var cloak_span_px := 0.0
	if game.traveler_cloak_main_line != null and game.traveler_cloak_main_line.points.size() >= 2:
		var cpts := game.traveler_cloak_main_line.points
		cloak_span_px = cpts[0].distance_to(cpts[cpts.size() - 1])
	var verlet_cloak_flowing_ok := (cloak_span_px >= 18.0)

	var deliverable_shot_sizes_kb := {}
	var all_deliverable_shots_under_220kb := true
	for sname in [
		"_diag_gris_v2_ruins.jpg",
		"ruins_01_sundial_lintel.jpg",
		"ruins_02_archway_beam.jpg",
		"ruins_03_pavilion_shadow_bridge.jpg",
		"ruins_04_pagoda_2f_switchback.jpg",
		"ruins_05_time_anchor_gate.jpg",
	]:
		var spath := shots_dir.path_join(sname)
		var bsz := FileAccess.get_file_as_bytes(spath).size() if FileAccess.file_exists(spath) else 999999
		deliverable_shot_sizes_kb[sname] = snappedf(float(bsz) / 1024.0, 0.1)
		if bsz <= 0 or bsz >= 220 * 1024:
			all_deliverable_shots_under_220kb = false

	var imgs_clean_ok := (
		_check_image_zero_nan_and_no_black_bars(img_ruins_01)
		and _check_image_zero_nan_and_no_black_bars(img_ruins_02)
		and _check_image_zero_nan_and_no_black_bars(img_ruins_03)
		and _check_image_zero_nan_and_no_black_bars(img_ruins_04)
		and _check_image_zero_nan_and_no_black_bars(img_ruins_05)
		and _check_image_zero_nan_and_no_black_bars(img_p6a)
	)

	results = {
		"engine": "Godot " + Engine.get_version_info().get("string", "4.8"),
		"gpu": gpu_name,
		"driver": driver_name,
		"measured_fps": snappedf(measured_fps, 0.1),
		"fps_ge_60": measured_fps >= 60.0,
		"move_speed_px_s": Ch1Pure2DMain.MOVE_SPEED,
		"walk_cycle_stride_px": Ch1Pure2DMain.WALK_CYCLE_STRIDE_PX,
		"measured_step_freq_hz": snappedf(step_freq_hz, 0.01),
		"gait_speed_and_stride_ok": gait_speed_and_stride_ok,
		"verlet_cloak_span_px": snappedf(cloak_span_px, 0.1),
		"verlet_cloak_flowing_ok": verlet_cloak_flowing_ok,
		"pagoda_visual_height_px": Ch1LevelLayout.PAGODA_VISUAL_HEIGHT,
		"pagoda_spire_screen_y_px": snappedf(pagoda_spire_screen_y, 0.1),
		"epic_pagoda_pierces_top_frame_ok": epic_pagoda_pierces_top_frame_ok,
		"zero_ghost_mini_pagoda_ok": zero_ghost_mini_pagoda_ok,
		"seamless_bg_max_col_diff_255": bg_seam_audit["max_col_diff_255"],
		"seamless_bg_continuity_ok": bool(bg_seam_audit["ok"]),
		"layout_graph_ok": layout_graph_ok,
		"ch1_tree_node_count": int(asset_audit["tree_node_count"]),
		"ch1_zero_tree_nodes_ok": bool(asset_audit["ch1_zero_tree_nodes_ok"]),
		"ch1_zero_tree_assets_on_disk_and_scripts_ok": bool(asset_audit["ch1_zero_tree_assets_on_disk_and_scripts_ok"]),
		"all_gris_v2_ruin_heroes_mounted": bool(asset_audit["all_gris_v2_ruin_heroes_mounted"]),
		"missing_ruin_heroes": asset_audit["missing_ruin_heroes"],
		"banned_hits": asset_audit["banned_hits"],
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
		"p1_1a_sundial_natural_onboarding_ok": zero_intrusive_tutorial_1_1a_ok and unbridged_1_1a_blocks_ok and s11a_crossed_ok,
		"p1_1b_lintel_ray_clipping_hard_block_ok": lintel_blocks_low_slope_skip_ok,
		"p1_1b_plinth_and_under_lintel_climb_ok": s11b_reached_plinth_ok and s11b_under_lintel_reversal_ok and s11b_climbed_plateau_ok,
		"p1_1_hidden_seal_1_collected_ok": seal_1_collected_ok,
		"p1_2a_upper_deadend_foldback_and_tile_rescue_ok": reached_upper_left_arch_ok and unloaded_beam_never_bridges_ok and folded_back_down_to_valley_ok and bird_rescued_ok,
		"p1_2_hidden_seal_2_collected_ok": seal_2_collected_ok,
		"p1_2b_single_depression_anti_skip_ok": returned_upper_arch_ok and beam_depressed_connected_ok and single_depression_blocks_high_arch_ok,
		"p1_2b_seesaw_elevator_smooth_lift_ok": seesaw_elevator_lift_physics_ok and climbed_right_high_archway_ok,
		"p1_2b_lift_min_vy": snappedf(lift_min_vy, 0.1),
		"p1_3a_held_lantern_dissolve_and_ferry_ok": lantern_pickup_ok and s13a_held_dissolve_blocked_ok and s13a_ground_place_ok and s13a_empty_crossed_ok and s13a_bird_ferry_returned_ok,
		"p1_3_hidden_seal_3_cavern_niche_ok": seal_3_collected_ok and retrieved_niche_lamp_ok,
		"p1_3b_pavilion_3x_shadow_bridge_ok": zero_floating_shadow_ok and s13b_pavilion_3x_exempt_ok and reached_cavern_ridge_ok,
		"p1_3b_hook_dissolve_and_bird_ferry_condense_ok": hook_blocks_right_span_jump_ok and right_span_condensed_ok and climbed_high_pavilion_ok and pavilion_bird_handoff_ok,
		"p1_4a_1f_rubble_hard_block_ok": reached_14a_bridgehead_ok and s14a_dusk_bridge_blocks_ok and s14a_morning_cross_and_door_blocks_ok and pagoda_1f_rubble_hard_block_ok,
		"p1_4a_2f_left_switchback_and_east_gallery_ok": climbed_2f_west_platform_ok and crossed_2f_east_gallery_ok,
		"p1_4_hidden_seal_4_reverse_gallery_ok": seal_4_collected_ok,
		"p1_4b_unanchored_gate_block_and_2_5s_antistuck_ok": morning_unanchored_gate_blocks_ok and antistuck_2_5s_guidance_triggered_ok and antistuck_permanently_faded_ok,
		"p1_4b_time_anchor_coexist_and_anticrush_ok": dusk_flying_bridge_collapsed_ok and dual_era_coexist_ok and on_flying_bridge_ok and anti_crush_pushout_ok,
		"p1_4_finale_celestial_threads_and_mirror_ok": reached_finale_cliff_ok and post_gate_bird_handoff_ok and finale_zero_spoiler_ok and mirror_pickup_ok,
		"collected_seals_count": game.get_collected_seal_count(),
		"all_4_hidden_seals_collected_ok": game.get_collected_seal_count() == 4,
		"audio_v3_eastern_bgm_and_crossfade_ok": audio_v3_eastern_bgm_and_crossfade_ok,
		"sfx_7_studio_foley_wired_ok": sfx_7_studio_foley_wired_ok,
		"v3_audio_audit": v3_audio_audit,
		"all_4_zones_spring_bloom_ok": all_4_zones_spring_bloom_ok,
		"thy3d_async_preload_ready_ok": thy3d_async_preload_ready_ok,
		"deliverable_shot_sizes_kb": deliverable_shot_sizes_kb,
		"all_deliverable_shots_under_220kb": all_deliverable_shots_under_220kb,
	}

	var jf := FileAccess.open(shots_dir.path_join("verify_ch1_2d_metrics.json"), FileAccess.WRITE)
	if jf != null:
		jf.store_string(JSON.stringify(results, "\t"))
		jf.close()

	print("=== CH1 ZERO-TREE PALE-WHITE SONG RUINS & ANTI-SKIP PUZZLE VERIFICATION RESULTS ===")
	print(JSON.stringify(results, "  "))

	var all_passed: bool = bool(
		results["fps_ge_60"]
		and results["gait_speed_and_stride_ok"]
		and results["verlet_cloak_flowing_ok"]
		and results["epic_pagoda_pierces_top_frame_ok"]
		and results["zero_ghost_mini_pagoda_ok"]
		and results["seamless_bg_continuity_ok"]
		and results["layout_graph_ok"]
		and results["ch1_zero_tree_nodes_ok"]
		and results["ch1_zero_tree_assets_on_disk_and_scripts_ok"]
		and results["all_gris_v2_ruin_heroes_mounted"]
		and results["backspace_reset_migration_ok"]
		and results["star_arc_reveal_and_1_2s_fade_ok"]
		and results["gris_composition_and_600f_zero_nan_ok"]
		and results["p1_1a_sundial_natural_onboarding_ok"]
		and results["p1_1b_lintel_ray_clipping_hard_block_ok"]
		and results["p1_1b_plinth_and_under_lintel_climb_ok"]
		and results["p1_1_hidden_seal_1_collected_ok"]
		and results["p1_2a_upper_deadend_foldback_and_tile_rescue_ok"]
		and results["p1_2_hidden_seal_2_collected_ok"]
		and results["p1_2b_single_depression_anti_skip_ok"]
		and results["p1_2b_seesaw_elevator_smooth_lift_ok"]
		and results["p1_3a_held_lantern_dissolve_and_ferry_ok"]
		and results["p1_3_hidden_seal_3_cavern_niche_ok"]
		and results["p1_3b_pavilion_3x_shadow_bridge_ok"]
		and results["p1_3b_hook_dissolve_and_bird_ferry_condense_ok"]
		and results["p1_4a_1f_rubble_hard_block_ok"]
		and results["p1_4a_2f_left_switchback_and_east_gallery_ok"]
		and results["p1_4_hidden_seal_4_reverse_gallery_ok"]
		and results["p1_4b_unanchored_gate_block_and_2_5s_antistuck_ok"]
		and results["p1_4b_time_anchor_coexist_and_anticrush_ok"]
		and results["p1_4_finale_celestial_threads_and_mirror_ok"]
		and results["all_4_hidden_seals_collected_ok"]
		and results["audio_v3_eastern_bgm_and_crossfade_ok"]
		and results["sfx_7_studio_foley_wired_ok"]
		and results["all_4_zones_spring_bloom_ok"]
		and results["thy3d_async_preload_ready_ok"]
		and results["all_deliverable_shots_under_220kb"]
	)

	game.queue_free()
	await process_frame
	await process_frame
	quit(0 if all_passed else 2)
