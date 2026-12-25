class_name MainGameController
extends Node

var world_3d: Ch1World3D
var region_1_0: Region10Scroll2D

var ui_layer: CanvasLayer
var scroll_frame_overlay: ColorRect
var hint_label: Label
var interact_prompt: PanelContainer
var interact_label: Label
var diag_bar: Label
var summer_seal_box: PanelContainer

var in_opening_2d: bool = true
var show_diag: bool = false
var _tab_latch: bool = false
var _m_latch: bool = false
var _num_latch: Dictionary = {}

func _ready() -> void:
	# 1. Instantiate True 3D Winding Mountain World (`1-1 .. 1-4`)
	var w3_packed := load("res://scenes/ch1_world_3d.tscn") as PackedScene
	world_3d = w3_packed.instantiate() as Ch1World3D
	add_child(world_3d)

	# 2. Instantiate Native 2D Northern Song Scroll (`1-0`) & share live 3D World3D into the Ancient Gate SubViewport!
	var r10_packed := load("res://scenes/region_1_0_2d.tscn") as PackedScene
	region_1_0 = r10_packed.instantiate() as Region10Scroll2D
	add_child(region_1_0)
	region_1_0.attach_shared_3d_world(get_viewport().world_3d, world_3d.get_portal_camera_transform())
	region_1_0.portal_threshold_crossed.connect(_on_portal_wall_broken)

	world_3d.interaction_hint_changed.connect(_on_interaction_hint)
	world_3d.summer_vista_entered.connect(_on_summer_vista_entered)

	_build_minimalist_hud()
	switch_to_opening_1_0()

func _build_minimalist_hud() -> void:
	ui_layer = CanvasLayer.new()
	ui_layer.layer = 15
	add_child(ui_layer)

	# 1. 2D Scroll Flattening Song Brocade Mount Overlay (`四周宋锦画轴边`, active when `u_flat_2d > 0`)
	scroll_frame_overlay = ColorRect.new()
	scroll_frame_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	scroll_frame_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var fmat := ShaderMaterial.new()
	fmat.shader = load("res://shaders/scroll_2d_frame_overlay.gdshader") as Shader
	scroll_frame_overlay.material = fmat
	ui_layer.add_child(scroll_frame_overlay)

	# 2. Upper-Right Cinnabar Seal Stamp (`右上角朱砂篆印 【卷二 · 盛夏青绿】`) — hidden until 1-4 South Cave Exit!
	summer_seal_box = PanelContainer.new()
	summer_seal_box.name = "Vol2CinnabarSeal"
	summer_seal_box.visible = false
	summer_seal_box.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	summer_seal_box.offset_left = -236.0
	summer_seal_box.offset_right = -36.0
	summer_seal_box.offset_top = 34.0
	summer_seal_box.offset_bottom = 92.0

	var seal_style := StyleBoxFlat.new()
	seal_style.bg_color = Color(0.796, 0.212, 0.118, 0.94) # Traditional Cinnabar Vermilion #CB361E
	seal_style.border_width_left = 2
	seal_style.border_width_top = 2
	seal_style.border_width_right = 2
	seal_style.border_width_bottom = 2
	seal_style.border_color = Color(0.98, 0.94, 0.87, 0.92)
	seal_style.corner_radius_top_left = 3
	seal_style.corner_radius_top_right = 3
	seal_style.corner_radius_bottom_left = 3
	seal_style.corner_radius_bottom_right = 3
	seal_style.content_margin_left = 14
	seal_style.content_margin_right = 14
	seal_style.content_margin_top = 8
	seal_style.content_margin_bottom = 8
	summer_seal_box.add_theme_stylebox_override("panel", seal_style)

	var seal_lbl := Label.new()
	seal_lbl.text = "【卷二 · 盛夏青绿】"
	seal_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	seal_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	seal_lbl.add_theme_color_override("font_color", Color("#FFF8EE"))
	seal_lbl.add_theme_font_size_override("font_size", 19)
	summer_seal_box.add_child(seal_lbl)
	ui_layer.add_child(summer_seal_box)

	# 3. Context-sensitive floating interaction prompt (e.g. `[E] 拾取六角朱砂宫灯`)
	interact_prompt = PanelContainer.new()
	interact_prompt.visible = false
	interact_prompt.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	interact_prompt.offset_left = -120.0
	interact_prompt.offset_right = 120.0
	interact_prompt.offset_top = -120.0
	interact_prompt.offset_bottom = -82.0
	var pstyle := StyleBoxFlat.new()
	pstyle.bg_color = Color(0.11, 0.11, 0.10, 0.80)
	pstyle.border_width_left = 1
	pstyle.border_width_right = 1
	pstyle.border_width_top = 1
	pstyle.border_width_bottom = 1
	pstyle.border_color = Color(0.88, 0.34, 0.18, 0.85)
	pstyle.corner_radius_top_left = 3
	pstyle.corner_radius_top_right = 3
	pstyle.corner_radius_bottom_left = 3
	pstyle.corner_radius_bottom_right = 3
	interact_prompt.add_theme_stylebox_override("panel", pstyle)
	interact_label = Label.new()
	interact_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	interact_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	interact_label.add_theme_color_override("font_color", Color("#F8EFE4"))
	interact_label.add_theme_font_size_override("font_size", 15)
	interact_prompt.add_child(interact_label)
	ui_layer.add_child(interact_prompt)

	# 4. Whisper-minimal Bottom-Right Micro Key-Hint (preserves >95% pure art frame!)
	hint_label = Label.new()
	hint_label.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	hint_label.offset_left = -640.0
	hint_label.offset_right = -20.0
	hint_label.offset_top = -34.0
	hint_label.offset_bottom = -10.0
	hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hint_label.add_theme_color_override("font_color", Color(0.18, 0.20, 0.21, 0.72))
	hint_label.add_theme_font_size_override("font_size", 13)
	ui_layer.add_child(hint_label)

	# 5. Optional `[M]` Diagnostic Bar (hidden by default!)
	diag_bar = Label.new()
	diag_bar.visible = false
	diag_bar.position = Vector2(20.0, 18.0)
	diag_bar.add_theme_color_override("font_color", Color("#1C2023"))
	diag_bar.add_theme_font_size_override("font_size", 14)
	ui_layer.add_child(diag_bar)

func switch_to_opening_1_0() -> void:
	in_opening_2d = true
	summer_seal_box.visible = false
	interact_prompt.visible = false
	world_3d.toggle_flat_2d_mode(0, true)
	world_3d.set_active_3d_mode(false)
	if world_3d.traveler != null:
		world_3d.traveler.visible = false
	region_1_0.set_active_mode(true)
	region_1_0.reset_to_opening()
	hint_label.text = "A/D 漫步 · Q/E 或拖拽拨日轮 · 穿古山门入 3D · [1~5] 跳区 · [M] 诊断"
	hint_label.add_theme_color_override("font_color", Color(0.92, 0.89, 0.83, 0.78))

func _on_portal_wall_broken() -> void:
	in_opening_2d = false
	region_1_0.set_active_mode(false)
	if world_3d.traveler != null:
		world_3d.traveler.visible = true
	world_3d.set_active_3d_mode(true)
	world_3d.traveler.set_has_lantern(false)
	world_3d.traveler.teleport_to(Vector3(0.0, 0.22, 13.5), 0.0)
	world_3d.cam_yaw_deg = 0.0
	world_3d.cam_pitch_deg = -5.0
	world_3d.cam_distance = 5.0
	world_3d.cam_focus_pos = world_3d.traveler.global_position + Vector3(0.0, 1.4, -0.8)
	world_3d._update_camera_immediate()
	_refresh_3d_hint_text()

func jump_to_hotkey_zone(idx: int) -> void:
	if idx == 1:
		switch_to_opening_1_0()
	else:
		in_opening_2d = false
		region_1_0.set_active_mode(false)
		if world_3d.traveler != null:
			world_3d.traveler.visible = true
		world_3d.set_active_3d_mode(true)
		world_3d.jump_to_region_checkpoint(idx)
		summer_seal_box.visible = (idx == 5)
		_refresh_3d_hint_text()

func _refresh_3d_hint_text() -> void:
	hint_label.text = "WASD 徒步 · 右键环视 · Q/E 拨日轮 · [Tab/V] 2D↔3D 退画成卷 · [1~5] 跳区 · [M] 诊断"
	hint_label.add_theme_color_override("font_color", Color(0.16, 0.19, 0.21, 0.75))

func _on_interaction_hint(txt: String) -> void:
	if in_opening_2d or txt == "":
		interact_prompt.visible = false
	else:
		interact_label.text = txt
		interact_prompt.visible = true

func _on_summer_vista_entered(active: bool) -> void:
	summer_seal_box.visible = active

func _process(_delta: float) -> void:
	# Sync Song Brocade 2D Frame Overlay with `u_flat_2d`
	if scroll_frame_overlay != null and scroll_frame_overlay.material is ShaderMaterial:
		var flat_v := 0.0 if in_opening_2d else world_3d.flat_2d_amount
		(scroll_frame_overlay.material as ShaderMaterial).set_shader_parameter("u_flat_2d", flat_v)

	# `[Tab]` or `[V]` toggles True 3D Hiking <-> 2D Flattened Scroll Painting!
	var tab_down := Input.is_key_pressed(KEY_TAB) or Input.is_key_pressed(KEY_V)
	if tab_down and not _tab_latch and not in_opening_2d:
		world_3d.toggle_flat_2d_mode()
	_tab_latch = tab_down

	# `[M]` toggles FPS & Coordinates Diagnostic Bar
	var m_down := Input.is_key_pressed(KEY_M)
	if m_down and not _m_latch:
		show_diag = not show_diag
		diag_bar.visible = show_diag
	_m_latch = m_down

	# `[1]` ~ `[5]` Instant Zone Jump Hotkeys
	var keys := {1: KEY_1, 2: KEY_2, 3: KEY_3, 4: KEY_4, 5: KEY_5}
	for k in keys.keys():
		var kd := Input.is_key_pressed(keys[k])
		var prev: bool = _num_latch.get(k, false)
		if kd and not prev:
			jump_to_hotkey_zone(k)
		_num_latch[k] = kd

	if show_diag and diag_bar != null:
		var fps := Engine.get_frames_per_second()
		if in_opening_2d:
			diag_bar.text = "FPS: %d | 1-0 纯2D宋画+3D门洞 | X=%.0fpx | 日轮=%.1f°" % [
				fps, region_1_0._trav_pos.x, region_1_0.sun_angle_deg
			]
		else:
			var p := world_3d.traveler.global_position
			diag_bar.text = "FPS: %d | Pos: (%.1f, %.1f, %.1f) | u_flat_2d: %.2f | 红灯: %s" % [
				fps, p.x, p.y, p.z, world_3d.flat_2d_amount, str(world_3d.traveler.has_lantern)
			]
