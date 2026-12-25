class_name Region10Scroll2D
extends Node2D

signal portal_threshold_crossed()

const PX_PER_METER := 64.0
const GROUND_Y := 790.0
const MOVE_SPEED_PX := 295.0
const GRAVITY_PX := 1150.0
const JUMP_VEL_PX := -430.0
const GATE_CENTER_X := 3150.0
const GATE_DOOR_W := 284.0
const GATE_DOOR_H := 436.0

var active_2d: bool = true
var sun_angle_deg: float = 22.0 # Default slightly angled so player immediately sees living pine shadow; Q/E dials -50..+50
var pressure_plate_pressed: bool = false
var breaking_wall: bool = false

var cam_2d: Camera2D
var backdrop_layer: CanvasLayer
var paper_rect: ColorRect
var brocade_top: ColorRect
var brocade_bot: ColorRect

var sun_node: Node2D
var pine1_shadow_poly: Polygon2D
var pine2_shadow_poly: Polygon2D
var chasm1_bridge_glow: Polygon2D
var chasm2_bridge_glow: Polygon2D
var pressure_plate_vis: Polygon2D
var pine2_root: Node2D

var portal_holder: Node2D
var portal_svc: SubViewportContainer
var portal_subviewport: SubViewport
var portal_cam_3d: Camera3D

var traveler_2d: Node2D
var traveler_sprite: Sprite2D
var ripple_container: Node2D

var _trav_pos: Vector2 = Vector2(360.0, GROUND_Y)
var _trav_vel: Vector2 = Vector2.ZERO
var _trav_on_ground: bool = true
var _facing_right: bool = true
var _anim_time: float = 0.0
var _ripple_timer: float = 0.0
var _dragging_sun: bool = false
var _chasm1_bridged: bool = false
var _chasm2_bridged: bool = false

func _ready() -> void:
	_build_backdrop()
	_build_parallax_song_mountains()
	_build_sun_disc()
	_build_foreground_scroll_and_portal()
	_build_traveler_2d()
	_build_camera_2d()
	_update_sun_and_shadows()

func attach_shared_3d_world(world_3d: World3D, gate_cam_xf: Transform3D) -> void:
	if portal_subviewport != null and world_3d != null:
		portal_subviewport.world_3d = world_3d
	if portal_cam_3d != null:
		portal_cam_3d.global_transform = gate_cam_xf

func set_active_mode(enabled: bool) -> void:
	active_2d = enabled
	visible = enabled
	if backdrop_layer != null:
		backdrop_layer.visible = enabled
	if cam_2d != null:
		cam_2d.enabled = enabled
	if portal_subviewport != null:
		portal_subviewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS if enabled else SubViewport.UPDATE_DISABLED

func pose_for_gate1_capture() -> void:
	# Frame 1 composition: Traveler standing near the Ancient Stone Mountain Gate while both pine shadow bridges & live 3D SubViewport portal are clearly visible!
	breaking_wall = false
	scale = Vector2.ONE
	modulate = Color.WHITE
	if paper_rect and paper_rect.material is ShaderMaterial:
		(paper_rect.material as ShaderMaterial).set_shader_parameter("u_dissolve", 0.0)
	pressure_plate_pressed = true
	sun_angle_deg = 28.0
	_trav_pos = Vector2(2760.0, GROUND_Y)
	_facing_right = true
	if traveler_2d != null:
		traveler_2d.position = _trav_pos
	if traveler_sprite != null:
		traveler_sprite.flip_h = false
		traveler_sprite.frame = 3
	if cam_2d != null:
		cam_2d.zoom = Vector2.ONE
		cam_2d.position = Vector2(2560.0, 540.0)
	_update_sun_and_shadows()

func reset_to_opening() -> void:
	breaking_wall = false
	scale = Vector2.ONE
	modulate = Color.WHITE
	if paper_rect and paper_rect.material is ShaderMaterial:
		(paper_rect.material as ShaderMaterial).set_shader_parameter("u_dissolve", 0.0)
	if brocade_top:
		brocade_top.modulate.a = 1.0
	if brocade_bot:
		brocade_bot.modulate.a = 1.0
	pressure_plate_pressed = false
	sun_angle_deg = 10.0
	_trav_pos = Vector2(360.0, GROUND_Y)
	_trav_vel = Vector2.ZERO
	_facing_right = true
	if traveler_2d:
		traveler_2d.position = _trav_pos
	if cam_2d:
		cam_2d.zoom = Vector2.ONE
		cam_2d.position = Vector2(960.0, 540.0)
	_update_sun_and_shadows()

func _build_backdrop() -> void:
	backdrop_layer = CanvasLayer.new()
	backdrop_layer.layer = -10
	add_child(backdrop_layer)

	paper_rect = ColorRect.new()
	paper_rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/song_2d_paper.gdshader") as Shader
	paper_rect.material = mat
	backdrop_layer.add_child(paper_rect)

	# Song Brocade Top & Bottom Horizontal Scroll Mount Borders ("宋锦画轴上下绫边")
	brocade_top = ColorRect.new()
	brocade_top.color = Color("#1B1916")
	brocade_top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	brocade_top.offset_bottom = 34.0
	backdrop_layer.add_child(brocade_top)

	brocade_bot = ColorRect.new()
	brocade_bot.color = Color("#1B1916")
	brocade_bot.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	brocade_bot.offset_top = -34.0
	backdrop_layer.add_child(brocade_bot)

func _build_parallax_song_mountains() -> void:
	# Far Pale Northern Song Mountain Silhouette (40%+ open Xuan sky whitespace!)
	var p_far := Parallax2D.new()
	p_far.scroll_scale = Vector2(0.22, 1.0)
	add_child(p_far)
	p_far.add_child(_make_mountain_poly([
		Vector2(-200, 760), Vector2(-200, 470), Vector2(180, 340), Vector2(460, 420),
		Vector2(820, 230), Vector2(1140, 380), Vector2(1520, 280), Vector2(1880, 430),
		Vector2(2260, 210), Vector2(2620, 390), Vector2(2980, 460), Vector2(3400, 760)
	], Color(0.74, 0.77, 0.76, 0.42), Color(0.92, 0.90, 0.85, 0.0)))

	# Mid Wet-Ink Axe-Cut Mountain Ridges
	var p_mid := Parallax2D.new()
	p_mid.scroll_scale = Vector2(0.48, 1.0)
	add_child(p_mid)
	p_mid.add_child(_make_mountain_poly([
		Vector2(-200, 820), Vector2(-200, 560), Vector2(140, 460), Vector2(430, 540),
		Vector2(760, 390), Vector2(1060, 530), Vector2(1440, 450), Vector2(1780, 570),
		Vector2(2150, 370), Vector2(2520, 510), Vector2(2920, 430), Vector2(3450, 820)
	], Color(0.51, 0.56, 0.57, 0.56), Color(0.91, 0.89, 0.84, 0.04)))

	# Drifting Xuan-paper Mist Band
	var mist := Polygon2D.new()
	mist.polygon = PackedVector2Array([
		Vector2(-200, 620), Vector2(3600, 620), Vector2(3600, 830), Vector2(-200, 830)
	])
	mist.vertex_colors = PackedColorArray([
		Color(0.93, 0.91, 0.86, 0.0), Color(0.93, 0.91, 0.86, 0.0),
		Color(0.93, 0.91, 0.86, 0.72), Color(0.93, 0.91, 0.86, 0.72)
	])
	p_mid.add_child(mist)

func _make_mountain_poly(pts: Array, top_col: Color, bot_col: Color) -> Polygon2D:
	var poly := Polygon2D.new()
	var arr := PackedVector2Array()
	var cols := PackedColorArray()
	var min_y := 9999.0
	var max_y := -9999.0
	for p in pts:
		var v := p as Vector2
		min_y = minf(min_y, v.y)
		max_y = maxf(max_y, v.y)
	for p in pts:
		var v := p as Vector2
		arr.append(v)
		var t := clampf((v.y - min_y) / maxf(1.0, max_y - min_y), 0.0, 1.0)
		cols.append(top_col.lerp(bot_col, pow(t, 0.85)))
	poly.polygon = arr
	poly.vertex_colors = cols
	return poly

func _build_sun_disc() -> void:
	var sun_parallax := Parallax2D.new()
	sun_parallax.scroll_scale = Vector2(0.15, 1.0)
	add_child(sun_parallax)

	sun_node = Node2D.new()
	sun_node.name = "InkHaloSunDisc"
	sun_node.position = Vector2(1180.0, 185.0)
	sun_parallax.add_child(sun_node)

	# Concentric breathing wet-ink sun halo rings
	sun_node.add_child(_make_circle_poly(78.0, Color(0.76, 0.73, 0.66, 0.18)))
	sun_node.add_child(_make_circle_poly(52.0, Color(0.55, 0.53, 0.48, 0.26)))
	sun_node.add_child(_make_circle_poly(31.0, Color(0.28, 0.30, 0.31, 0.74)))
	sun_node.add_child(_make_circle_poly(24.0, Color(0.92, 0.89, 0.82, 0.88)))

func _make_circle_poly(radius: float, col: Color, segs: int = 36) -> Polygon2D:
	var p := Polygon2D.new()
	var pts := PackedVector2Array()
	for i in range(segs):
		var a := TAU * float(i) / float(segs)
		pts.append(Vector2(cos(a), sin(a)) * radius)
	p.polygon = pts
	p.color = col
	return p

func _build_foreground_scroll_and_portal() -> void:
	var fg := Node2D.new()
	fg.name = "ScrollForeground"
	add_child(fg)

	# 1. Dynamic Cast Shadow Polygons (drawn onto chasm mist plane before cliffs)
	pine1_shadow_poly = Polygon2D.new()
	pine1_shadow_poly.color = Color(0.16, 0.19, 0.21, 0.74)
	fg.add_child(pine1_shadow_poly)

	pine2_shadow_poly = Polygon2D.new()
	pine2_shadow_poly.color = Color(0.16, 0.19, 0.21, 0.74)
	fg.add_child(pine2_shadow_poly)

	chasm1_bridge_glow = Polygon2D.new()
	chasm1_bridge_glow.color = Color(0.13, 0.16, 0.18, 0.90)
	fg.add_child(chasm1_bridge_glow)

	chasm2_bridge_glow = Polygon2D.new()
	chasm2_bridge_glow.color = Color(0.13, 0.16, 0.18, 0.90)
	fg.add_child(chasm2_bridge_glow)

	# 2. Three Solid Northern Song Cliff Banks separated by Chasm 1 (980..1360) and Chasm 2 (1960..2480)
	# Bank A (Left Water Bank: X = 0 .. 980)
	fg.add_child(_make_cliff_bank(0.0, 980.0, GROUND_Y))

	# High-Contrast Wet-Ink Cliff Pine #1 (11.5m tall = ~735px!)
	var pine1 := Sprite2D.new()
	pine1.texture = load("res://assets/ink2d/routeB_pine.png") as Texture2D
	pine1.position = Vector2(860.0, GROUND_Y - 285.0)
	pine1.scale = Vector2(0.64, 0.68)
	fg.add_child(pine1)

	# Bank B (Middle Islet + Ancient Bluestone Pressure Plate: X = 1360 .. 1960)
	fg.add_child(_make_cliff_bank(1360.0, 1960.0, GROUND_Y))
	pressure_plate_vis = Polygon2D.new()
	pressure_plate_vis.polygon = PackedVector2Array([
		Vector2(-46, -14), Vector2(46, -14), Vector2(54, 0), Vector2(-54, 0)
	])
	pressure_plate_vis.color = Color("#394246")
	pressure_plate_vis.position = Vector2(1620.0, GROUND_Y)
	fg.add_child(pressure_plate_vis)

	# High-Contrast Wet-Ink Cliff Pine #2 (12.5m tall!)
	pine2_root = Node2D.new()
	pine2_root.position = Vector2(1855.0, GROUND_Y)
	fg.add_child(pine2_root)
	var pine2 := Sprite2D.new()
	pine2.texture = load("res://assets/ink2d/routeB_pine.png") as Texture2D
	pine2.position = Vector2(0.0, -305.0)
	pine2.scale = Vector2(0.68, 0.72)
	pine2_root.add_child(pine2)

	# Bank C (Right Foothill & Ancient Bluestone Mountain Gate: X = 2480 .. 3700)
	fg.add_child(_make_cliff_bank(2480.0, 3700.0, GROUND_Y))

	# Flanking Wet-Ink Pine behind the Ancient Mountain Gate for majestic Song composition!
	var gate_pine := Sprite2D.new()
	gate_pine.texture = load("res://assets/ink2d/routeB_pine.png") as Texture2D
	gate_pine.position = Vector2(2640.0, GROUND_Y - 295.0)
	gate_pine.scale = Vector2(-0.66, 0.70)
	gate_pine.modulate = Color(0.85, 0.87, 0.86, 0.92)
	fg.add_child(gate_pine)

	# 3. THE ANCIENT BLUESTONE MOUNTAIN GATE + EMBEDDED LIVE 3D SUBVIEWPORT PORTAL!
	_build_ancient_gate_with_3d_portal(fg)

	ripple_container = Node2D.new()
	ripple_container.name = "FootInkRipples"
	fg.add_child(ripple_container)

func _make_cliff_bank(x0: float, x1: float, y_top: float) -> Node2D:
	var n := Node2D.new()
	var body := Polygon2D.new()
	body.polygon = PackedVector2Array([
		Vector2(x0 + 10, y_top), Vector2(x1 - 10, y_top),
		Vector2(x1 + 24, y_top + 95), Vector2(x1 + 40, 1120),
		Vector2(x0 - 40, 1120), Vector2(x0 - 24, y_top + 95)
	])
	body.vertex_colors = PackedColorArray([
		Color("#2A3033"), Color("#2A3033"),
		Color("#3E464A"), Color("#868D8E"),
		Color("#868D8E"), Color("#3E464A")
	])
	n.add_child(body)

	# Axe-cut (`斧劈皴`) vertical wet-ink rock facets fading smoothly into mist below
	var span := x1 - x0
	var facet_cnt := maxi(3, int(span / 160.0))
	for i in range(facet_cnt):
		var fx0 := x0 + 30.0 + float(i) * ((span - 70.0) / float(facet_cnt))
		var fw := 55.0 + float((i * 37) % 45)
		var fh := 150.0 + float((i * 53) % 110)
		var facet := Polygon2D.new()
		facet.polygon = PackedVector2Array([
			Vector2(fx0, y_top + 8), Vector2(fx0 + fw, y_top + 14),
			Vector2(fx0 + fw * 0.78, y_top + fh), Vector2(fx0 - 12.0, y_top + fh * 0.86)
		])
		facet.vertex_colors = PackedColorArray([
			Color(0.11, 0.13, 0.15, 0.42), Color(0.22, 0.25, 0.27, 0.25),
			Color(0.45, 0.49, 0.50, 0.0), Color(0.35, 0.39, 0.41, 0.05)
		])
		n.add_child(facet)

	# Crisp dark calligraphic brush top ledge stroke
	var top_stroke := Polygon2D.new()
	top_stroke.polygon = PackedVector2Array([
		Vector2(x0 + 6, y_top - 3), Vector2(x1 - 6, y_top - 3),
		Vector2(x1 - 2, y_top + 7), Vector2(x0 + 2, y_top + 7)
	])
	top_stroke.color = Color("#181C1E")
	n.add_child(top_stroke)
	return n

func _build_ancient_gate_with_3d_portal(parent: Node2D) -> void:
	portal_holder = Node2D.new()
	portal_holder.name = "AncientMountainGatePortal"
	portal_holder.position = Vector2(GATE_CENTER_X, GROUND_Y)
	parent.add_child(portal_holder)

	# A. Stepped Bluestone Threshold Plinth
	var plinth := Polygon2D.new()
	plinth.polygon = PackedVector2Array([
		Vector2(-265, 0), Vector2(265, 0), Vector2(248, -26), Vector2(-248, -26)
	])
	plinth.color = Color("#2C3337")
	portal_holder.add_child(plinth)

	# B. REAL-TIME 3D `SubViewportContainer` -> `SubViewport` embedded inside the Stone Doorway!
	portal_svc = SubViewportContainer.new()
	portal_svc.name = "Portal3DSubViewportContainer"
	portal_svc.stretch = true
	portal_svc.size = Vector2(GATE_DOOR_W, GATE_DOOR_H)
	portal_svc.position = Vector2(-GATE_DOOR_W * 0.5, -26.0 - GATE_DOOR_H)
	portal_holder.add_child(portal_svc)

	portal_subviewport = SubViewport.new()
	portal_subviewport.name = "Portal3DSubViewport"
	portal_subviewport.size = Vector2i(int(GATE_DOOR_W * 2.0), int(GATE_DOOR_H * 2.0))
	portal_subviewport.msaa_3d = Viewport.MSAA_4X
	portal_subviewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	portal_svc.add_child(portal_subviewport)

	portal_cam_3d = Camera3D.new()
	portal_cam_3d.name = "GatePortalCamera3D"
	portal_cam_3d.fov = 46.0
	portal_cam_3d.near = 0.15
	portal_cam_3d.far = 650.0
	portal_cam_3d.current = true
	portal_subviewport.add_child(portal_cam_3d)

	# Subtle warm inner stone-arch shadow frame around the 3D viewport edges so 2D & 3D meld organically
	var arch_inner_shadow := Line2D.new()
	arch_inner_shadow.points = PackedVector2Array([
		Vector2(-GATE_DOOR_W * 0.5, -26.0),
		Vector2(-GATE_DOOR_W * 0.5, -26.0 - GATE_DOOR_H),
		Vector2(GATE_DOOR_W * 0.5, -26.0 - GATE_DOOR_H),
		Vector2(GATE_DOOR_W * 0.5, -26.0)
	])
	arch_inner_shadow.width = 8.0
	arch_inner_shadow.default_color = Color(0.11, 0.13, 0.15, 0.88)
	portal_holder.add_child(arch_inner_shadow)

	# C. Heavy Carved Bluestone Pillars flanking the 3D doorway (`7.5m` total width, `10.5m` total height!)
	for side in [-1.0, 1.0]:
		var px0: float = side * (GATE_DOOR_W * 0.5 + 42.0) - 42.0
		var px1: float = px0 + 84.0
		var pillar := Polygon2D.new()
		pillar.polygon = PackedVector2Array([
			Vector2(px0, -26), Vector2(px1, -26),
			Vector2(px1 - 4, -26 - GATE_DOOR_H - 34), Vector2(px0 + 4, -26 - GATE_DOOR_H - 34)
		])
		pillar.vertex_colors = PackedColorArray([
			Color("#31383D"), Color("#475055"), Color("#3B4348"), Color("#262C30")
		])
		portal_holder.add_child(pillar)

		var outline := Line2D.new()
		outline.points = PackedVector2Array([
			Vector2(px0, -26), Vector2(px0 + 4, -26 - GATE_DOOR_H - 34),
			Vector2(px1 - 4, -26 - GATE_DOOR_H - 34), Vector2(px1, -26)
		])
		outline.width = 3.2
		outline.default_color = Color("#171B1E")
		portal_holder.add_child(outline)

	# D. Stone Lintel Beam + Inscribed Plaque ("影谷山门") + Double-Eave Song Flying Dark-Tile Roof!
	var lintel_y := -26.0 - GATE_DOOR_H
	var lintel := Polygon2D.new()
	lintel.polygon = PackedVector2Array([
		Vector2(-245, lintel_y), Vector2(245, lintel_y),
		Vector2(252, lintel_y - 46), Vector2(-252, lintel_y - 46)
	])
	lintel.color = Color("#2D3438")
	portal_holder.add_child(lintel)

	# Lower Flying Eave (飞檐下层)
	var eave1 := Polygon2D.new()
	eave1.polygon = PackedVector2Array([
		Vector2(-315, lintel_y - 42), Vector2(-275, lintel_y - 58), Vector2(275, lintel_y - 58), Vector2(315, lintel_y - 42),
		Vector2(265, lintel_y - 96), Vector2(-265, lintel_y - 96)
	])
	eave1.color = Color("#1D2225")
	portal_holder.add_child(eave1)

	# Upper Song Main Roof Ridge (重檐庑殿/歇山飞檐上层)
	var eave2 := Polygon2D.new()
	eave2.polygon = PackedVector2Array([
		Vector2(-255, lintel_y - 98), Vector2(-220, lintel_y - 112), Vector2(220, lintel_y - 112), Vector2(255, lintel_y - 98),
		Vector2(148, lintel_y - 178), Vector2(-148, lintel_y - 178)
	])
	eave2.color = Color("#171B1E")
	portal_holder.add_child(eave2)

	# Stone Plaque on Lintel
	var plaque := Polygon2D.new()
	plaque.polygon = PackedVector2Array([
		Vector2(-68, lintel_y - 8), Vector2(68, lintel_y - 8),
		Vector2(68, lintel_y - 40), Vector2(-68, lintel_y - 40)
	])
	plaque.color = Color("#E7E1D3")
	portal_holder.add_child(plaque)

	var plaque_lbl := Label.new()
	plaque_lbl.text = "影 谷 山 门"
	plaque_lbl.position = Vector2(-56, lintel_y - 38)
	plaque_lbl.add_theme_color_override("font_color", Color("#1E2225"))
	plaque_lbl.add_theme_font_size_override("font_size", 19)
	portal_holder.add_child(plaque_lbl)

func _build_traveler_2d() -> void:
	traveler_2d = Node2D.new()
	traveler_2d.name = "Traveler2D"
	traveler_2d.position = _trav_pos
	add_child(traveler_2d)

	# Soft wet-ink contact shadow
	var shadow := _make_circle_poly(22.0, Color(0.14, 0.17, 0.19, 0.34), 20)
	shadow.scale = Vector2(1.15, 0.28)
	traveler_2d.add_child(shadow)

	# Pure Ink 2D Traveler Sprite (1.75m = 112px tall, zero lantern in 1-0!)
	traveler_sprite = Sprite2D.new()
	traveler_sprite.texture = load("res://assets/ink2d/routeB_traveler_sheet.png") as Texture2D
	traveler_sprite.hframes = 7
	traveler_sprite.vframes = 4
	traveler_sprite.frame = 16
	# Baseline at 315/340 -> offset upward so feet touch Y=0, scaled to 112px (1.75m)
	traveler_sprite.scale = Vector2(0.39, 0.39)
	traveler_sprite.position = Vector2(0.0, -56.0)
	traveler_sprite.modulate = Color(0.95, 0.96, 0.96, 0.96)
	traveler_2d.add_child(traveler_sprite)

func _build_camera_2d() -> void:
	cam_2d = Camera2D.new()
	cam_2d.name = "ScrollCamera2D"
	cam_2d.position = Vector2(960.0, 540.0)
	cam_2d.limit_left = 0
	cam_2d.limit_right = 3680
	cam_2d.limit_top = 0
	cam_2d.limit_bottom = 1080
	add_child(cam_2d)

func _input(event: InputEvent) -> void:
	if not active_2d or breaking_wall:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed and mb.position.y < 360.0:
				_dragging_sun = true
			elif not mb.pressed:
				_dragging_sun = false
	elif event is InputEventMouseMotion and _dragging_sun:
		var mm := event as InputEventMouseMotion
		sun_angle_deg = clampf(sun_angle_deg - mm.relative.x * 0.22, -52.0, 52.0)
		_update_sun_and_shadows()

func _process(delta: float) -> void:
	if not active_2d:
		return

	# Update ripples fade
	for r in ripple_container.get_children():
		var rp := r as Node2D
		rp.scale += Vector2(delta * 1.4, delta * 0.45)
		rp.modulate.a -= delta * 0.85
		if rp.modulate.a <= 0.02:
			rp.queue_free()

	if breaking_wall:
		return

	# Q / E dials the sky ink sun disc smoothly!
	var sun_delta := 0.0
	if Input.is_key_pressed(KEY_Q):
		sun_delta -= 44.0 * delta
	if Input.is_key_pressed(KEY_E):
		sun_delta += 44.0 * delta
	if absf(sun_delta) > 0.0001:
		sun_angle_deg = clampf(sun_angle_deg + sun_delta, -52.0, 52.0)
		_update_sun_and_shadows()

	# A / D horizontal movement along the 2D Northern Song handscroll
	var move_x := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move_x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move_x += 1.0

	if Input.is_key_pressed(KEY_SPACE) and _trav_on_ground:
		_trav_vel.y = JUMP_VEL_PX
		_trav_on_ground = false

	_trav_vel.y += GRAVITY_PX * delta
	var next_x := clampf(_trav_pos.x + move_x * MOVE_SPEED_PX * delta, 90.0, GATE_CENTER_X + 40.0)

	# Prevent walking over an unbridged chasm unless jumping or shadow bridge is condensed!
	if not _is_x_supported(next_x) and _trav_on_ground:
		next_x = _trav_pos.x
		move_x = 0.0

	_trav_pos.x = next_x
	_trav_pos.y += _trav_vel.y * delta

	if _is_x_supported(_trav_pos.x) and _trav_pos.y >= GROUND_Y:
		_trav_pos.y = GROUND_Y
		_trav_vel.y = 0.0
		_trav_on_ground = true
	elif _trav_pos.y > 1060.0:
		# Gentle ink safety return to nearest bank edge
		_trav_pos = Vector2(930.0 if _trav_pos.x < 1360.0 else 1900.0, GROUND_Y)
		_trav_vel = Vector2.ZERO
		_trav_on_ground = true

	# Check Middle Islet Ancient Bluestone Pressure Plate (`X = 1560 .. 1680`)
	if not pressure_plate_pressed and absf(_trav_pos.x - 1620.0) < 58.0 and _trav_on_ground:
		pressure_plate_pressed = true
		_update_sun_and_shadows()

	traveler_2d.position = _trav_pos

	# Animate 28-frame 2D Ink Traveler Sprite
	_anim_time += delta
	if absf(move_x) > 0.01:
		_facing_right = move_x > 0.0
		traveler_sprite.flip_h = not _facing_right
		traveler_sprite.frame = int(fmod(_anim_time * 18.0, 16.0))
		if _trav_on_ground:
			_ripple_timer += delta
			if _ripple_timer >= 0.24:
				_ripple_timer = 0.0
				_spawn_ink_ripple(_trav_pos)
	else:
		traveler_sprite.frame = 16 + int(fmod(_anim_time * 6.0, 8.0))

	# Smoothly pan Camera2D
	if cam_2d != null:
		var target_cx := clampf(_trav_pos.x + 220.0, 960.0, 2720.0)
		cam_2d.position.x = lerpf(cam_2d.position.x, target_cx, clampf(delta * 4.5, 0.0, 1.0))

	# Check Ancient Stone Mountain Gate Threshold -> Trigger 0.8s Wall-Breaking Transition into True 3D `1-1`!
	if _trav_pos.x >= GATE_CENTER_X - 42.0:
		_trigger_wall_break_transition()

func _is_x_supported(x: float) -> bool:
	if x <= 984.0:
		return true
	if x >= 1356.0 and x <= 1964.0:
		return true
	if x >= 2476.0:
		return true
	if x > 984.0 and x < 1356.0:
		return _chasm1_bridged
	if x > 1964.0 and x < 2476.0:
		return _chasm2_bridged
	return false

func _spawn_ink_ripple(pos: Vector2) -> void:
	if ripple_container == null:
		return
	var r := _make_circle_poly(18.0, Color(0.15, 0.19, 0.21, 0.52), 20)
	r.scale = Vector2(1.0, 0.24)
	r.position = pos + Vector2(0.0, 2.0)
	ripple_container.add_child(r)

func _update_sun_and_shadows() -> void:
	if sun_node != null:
		sun_node.position = Vector2(1280.0 - sun_angle_deg * 13.5, 175.0 + absf(sun_angle_deg) * 1.1)

	if pressure_plate_vis != null:
		pressure_plate_vis.position.y = GROUND_Y + (8.0 if pressure_plate_pressed else 0.0)
	if pine2_root != null:
		pine2_root.position.y = GROUND_Y - (42.0 if pressure_plate_pressed else 0.0)

	var shear := tan(deg_to_rad(sun_angle_deg)) * 560.0

	# Pine #1 shadow (base X = 860) across Chasm 1 (980 .. 1360)
	var p1_tip := 860.0 + shear
	pine1_shadow_poly.polygon = PackedVector2Array([
		Vector2(845.0, GROUND_Y - 2.0),
		Vector2(885.0, GROUND_Y - 2.0),
		Vector2(p1_tip + 55.0, GROUND_Y + 14.0),
		Vector2(p1_tip - 35.0, GROUND_Y + 14.0)
	])
	_chasm1_bridged = (p1_tip >= 1335.0)
	if _chasm1_bridged:
		chasm1_bridge_glow.visible = true
		chasm1_bridge_glow.polygon = PackedVector2Array([
			Vector2(972.0, GROUND_Y - 4.0), Vector2(1368.0, GROUND_Y - 4.0),
			Vector2(1368.0, GROUND_Y + 14.0), Vector2(972.0, GROUND_Y + 14.0)
		])
	else:
		chasm1_bridge_glow.visible = false

	# Pine #2 shadow (base X = 1855) across Chasm 2 (1960 .. 2480) — reaches full 520px span once elevated by Middle Islet pressure plate!
	var reach_mult := 1.28 if pressure_plate_pressed else 0.82
	var p2_tip := 1855.0 + shear * reach_mult
	pine2_shadow_poly.polygon = PackedVector2Array([
		Vector2(1840.0, GROUND_Y - 2.0),
		Vector2(1880.0, GROUND_Y - 2.0),
		Vector2(p2_tip + 65.0, GROUND_Y + 14.0),
		Vector2(p2_tip - 35.0, GROUND_Y + 14.0)
	])
	_chasm2_bridged = (p2_tip >= 2455.0)
	if _chasm2_bridged:
		chasm2_bridge_glow.visible = true
		chasm2_bridge_glow.polygon = PackedVector2Array([
			Vector2(1950.0, GROUND_Y - 5.0), Vector2(2490.0, GROUND_Y - 5.0),
			Vector2(2490.0, GROUND_Y + 18.0), Vector2(1950.0, GROUND_Y + 18.0)
		])
	else:
		chasm2_bridge_glow.visible = false

func _trigger_wall_break_transition() -> void:
	if breaking_wall:
		return
	breaking_wall = true

	# 0.8s Seamless Wall-Breaking Transition:
	# Camera2D zooms straight into the live 3D SubViewport doorway while 2D Xuan paper & brocade borders dissolve outward!
	var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN_OUT)
	if cam_2d != null:
		tw.tween_property(cam_2d, "position", Vector2(GATE_CENTER_X, GROUND_Y - 244.0), 0.8)
		tw.tween_property(cam_2d, "zoom", Vector2(3.6, 3.6), 0.8)
	if paper_rect != null and paper_rect.material is ShaderMaterial:
		tw.tween_method(func(v: float) -> void:
			(paper_rect.material as ShaderMaterial).set_shader_parameter("u_dissolve", v),
			0.0, 1.0, 0.78
		)
	if brocade_top != null:
		tw.tween_property(brocade_top, "modulate:a", 0.0, 0.45)
	if brocade_bot != null:
		tw.tween_property(brocade_bot, "modulate:a", 0.0, 0.45)
	tw.tween_property(self, "modulate:a", 0.0, 0.78)
	tw.chain().tween_callback(func() -> void:
		portal_threshold_crossed.emit()
	)
