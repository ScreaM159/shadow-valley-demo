class_name Ch1ShadowEngine
extends Node2D

## Chapter 1 Authentic Hand-Painted Sprite Silhouette Wet-Ink Shadow & 1:1 Collision Engine
## - Projects REAL hand-painted Song PNG textures (`pine_upright`, `pine_slanted` + `stone_lamp_pillar`,
##   `stone_stele`, `pine_slender_trunk` + live-bending `pine_slender_branch`, `pine_13_base` + `pine_13_upper_filled`,
##   `willow`, and live-spinning 12-paddle `waterwheel_rotor` + `waterwheel_stand`) via subdivided deformed UV meshes!
## - `ch1_2d_ink_shadow.gdshader` renders raw-Xuan capillary wet-ink edge bleed + internal brushstroke墨韵 + cinnabar lantern rim,
##   with pixel-exact `wall_cloud_gap_mask.png` clipping in `1-3` (`0` floating pine needles inside the hollow cloud opening!).
## - Smooth walkable `ConvexPolygonShape2D` spine stays embedded along the main trunk/bough ridge (`0` foot-snagging!).

signal bridge_newly_connected(caster_id: String)

var sun_angle_deg: float = 78.0
var lantern_active_on_stand: bool = false
var lantern_stand_world_pos: Vector2 = Vector2.ZERO
var lantern_stand_depth_z: float = 0.0

var _paper_tile_tex: Texture2D
var _wall_mask_tex: Texture2D
var _wall_mask_img: Image
var _wall_world_rect: Rect2 = Rect2(6045.0, 55.0, 920.0, 665.0)
var _shadow_shader: Shader

var _tex_pine_upright: Texture2D
var _tex_pine_slanted: Texture2D
var _tex_stone_lamp: Texture2D
var _tex_stone_stele: Texture2D
var _tex_slender_full: Texture2D
var _tex_slender_trunk: Texture2D
var _tex_slender_branch: Texture2D
var _tex_p13_base: Texture2D
var _tex_p13_filled: Texture2D
var _tex_willow: Texture2D
var _tex_wheel_rotor: Texture2D
var _tex_wheel_stand: Texture2D

var _casters: Dictionary = {}


class ShadowCasterData:
	var id: String = ""
	var enabled: bool = true
	var mode: String = "parallel_bridge"
	var sprite_kind: String = "pine_upright" # "pine_upright" | "stele" | "slope_pine_lamp" | "niche_pine" | "slender_pine" | "cloud_pine_13" | "willow" | "waterwheel"
	var origin: Vector2 = Vector2.ZERO
	var secondary_origin: Vector2 = Vector2.ZERO
	var receiver_rect: Rect2 = Rect2(-99999, -99999, 199999, 199999)
	var use_cloud_wall_mask: bool = false

	# Optical & live deformation state
	var height_eff: float = 420.0
	var thickness: float = 140.0
	var facing_dir: float = 1.0
	var branch_bent: bool = false
	var branch_bend_ratio: float = 0.0 # Smooth 0.0 -> 1.0 live sync with visual branch bend Tween!
	var upper_branch_painted: bool = false
	var upper_branch_alpha: float = 0.0 # Smooth 0.0 -> 1.0 live sync with Spirit Bird ink brush Tween!
	var wheel_angle_rad: float = 0.0
	var wheel_radius: float = 145.0

	# Gap span validation
	var gap_start_x: float = 0.0
	var gap_end_x: float = 0.0
	var target_top_y: float = 540.0
	var is_bridged: bool = false
	var was_bridged_once: bool = false
	var last_tip_x: float = 0.0
	var last_tip_y: float = 0.0
	var last_cloud_gap_severed: bool = false
	var last_magnification: float = 1.0

	# Visual & physics nodes
	var mesh_inst: MeshInstance2D
	var extra_mesh_inst: MeshInstance2D
	var mat: ShaderMaterial
	var extra_mat: ShaderMaterial
	var body: StaticBody2D

	# Cached state to prevent unconditional every-frame ArrayMesh & physics collider rebuild flicker!
	var _cache_valid: bool = false
	var _cached_enabled: bool = false
	var _cached_sun_deg: float = -999.0
	var _cached_bend_ratio: float = -999.0
	var _cached_paint_alpha: float = -999.0
	var _cached_paint_done: bool = false
	var _cached_lantern_on: bool = false
	var _cached_lantern_pos: Vector2 = Vector2(-99999.0, -99999.0)
	var _cached_lantern_z: float = -99999.0

	# Waterwheel rotating sprite shadow nodes + smooth paddle colliders
	var wheel_stand_shadow: Sprite2D
	var wheel_rotor_holder: Node2D
	var wheel_rotor_shadow: Sprite2D
	var wheel_bodies: Array[AnimatableBody2D] = []
	var prev_paddle_centers: Array[Vector2] = [Vector2.ZERO, Vector2.ZERO, Vector2.ZERO]


func _ready() -> void:
	_shadow_shader = load("res://shaders/ch1_2d_ink_shadow.gdshader") as Shader
	_paper_tile_tex = load("res://assets/ch1_2d/xuan_paper_tile.png") as Texture2D
	_wall_mask_tex = load("res://assets/ch1_2d/wall_cloud_gap_mask.png") as Texture2D
	if _wall_mask_tex != null:
		_wall_mask_img = _wall_mask_tex.get_image()

	_tex_pine_upright = load("res://assets/ch1_2d/pine_upright.png") as Texture2D
	_tex_pine_slanted = load("res://assets/ch1_2d/pine_slanted.png") as Texture2D
	_tex_stone_lamp = load("res://assets/ch1_2d/stone_lamp_pillar.png") as Texture2D
	_tex_stone_stele = load("res://assets/ch1_2d/stone_stele.png") as Texture2D
	_tex_slender_full = load("res://assets/ch1_2d/pine_slender.png") as Texture2D
	_tex_slender_trunk = load("res://assets/ch1_2d/pine_slender_trunk.png") as Texture2D
	_tex_slender_branch = load("res://assets/ch1_2d/pine_slender_branch.png") as Texture2D
	_tex_p13_base = load("res://assets/ch1_2d/pine_13_base.png") as Texture2D
	_tex_p13_filled = load("res://assets/ch1_2d/pine_13_upper_filled.png") as Texture2D
	_tex_willow = load("res://assets/ch1_2d/willow.png") as Texture2D
	_tex_wheel_rotor = load("res://assets/ch1_2d/waterwheel_rotor.png") as Texture2D
	_tex_wheel_stand = load("res://assets/ch1_2d/waterwheel_stand.png") as Texture2D


func mark_all_dirty() -> void:
	for cid in _casters.keys():
		var c: ShadowCasterData = _casters[cid]
		c._cache_valid = false


func configure_cloud_wall_rect(rect: Rect2) -> void:
	_wall_world_rect = rect
	var v4 := Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y)
	for cid in _casters.keys():
		var c: ShadowCasterData = _casters[cid]
		c._cache_valid = false
		if c.mat != null:
			c.mat.set_shader_parameter("u_wall_rect", v4)
		if c.extra_mat != null:
			c.extra_mat.set_shader_parameter("u_wall_rect", v4)


func register_caster(cfg: Dictionary) -> ShadowCasterData:
	var c := ShadowCasterData.new()
	c.id = String(cfg.get("id", "caster_" + str(_casters.size())))
	c.enabled = bool(cfg.get("enabled", true))
	c.mode = String(cfg.get("mode", "parallel_bridge"))
	c.sprite_kind = String(cfg.get("sprite_kind", "pine_upright"))
	c.origin = cfg.get("origin", Vector2.ZERO) as Vector2
	c.secondary_origin = cfg.get("secondary_origin", c.origin + Vector2(105.0, 0.0)) as Vector2
	c.receiver_rect = cfg.get("receiver_rect", Rect2(0, 0, 12000, 900)) as Rect2
	c.use_cloud_wall_mask = bool(cfg.get("use_cloud_wall_mask", false))
	c.height_eff = float(cfg.get("height_eff", 420.0))
	c.thickness = float(cfg.get("thickness", 145.0))
	c.facing_dir = float(cfg.get("facing_dir", 1.0))
	c.wheel_radius = float(cfg.get("wheel_radius", 145.0))
	c.gap_start_x = float(cfg.get("gap_start_x", c.origin.x))
	c.gap_end_x = float(cfg.get("gap_end_x", c.origin.x + 200.0))
	c.target_top_y = float(cfg.get("target_top_y", c.origin.y))

	c.mat = _make_shadow_material(c)
	c.extra_mat = _make_shadow_material(c)

	if c.mode == "waterwheel_1_4":
		# Authentic spinning 12-spoke hand-painted wooden waterwheel shadow + sheared stand shadow!
		c.wheel_stand_shadow = Sprite2D.new()
		c.wheel_stand_shadow.name = c.id + "_StandShadow"
		c.wheel_stand_shadow.texture = _tex_wheel_stand
		c.wheel_stand_shadow.material = c.mat
		add_child(c.wheel_stand_shadow)

		c.wheel_rotor_holder = Node2D.new()
		c.wheel_rotor_holder.name = c.id + "_RotorShadowHolder"
		add_child(c.wheel_rotor_holder)

		c.wheel_rotor_shadow = Sprite2D.new()
		c.wheel_rotor_shadow.name = c.id + "_RotorShadow"
		c.wheel_rotor_shadow.texture = _tex_wheel_rotor
		c.wheel_rotor_shadow.material = c.mat
		c.wheel_rotor_holder.add_child(c.wheel_rotor_shadow)

		for i in range(3):
			var ab := AnimatableBody2D.new()
			ab.name = c.id + "_PaddleBody_" + str(i)
			ab.sync_to_physics = false
			ab.collision_layer = 2
			ab.collision_mask = 0
			ab.set_meta("is_ink_shadow", true)
			add_child(ab)
			c.wheel_bodies.append(ab)
	else:
		c.mesh_inst = MeshInstance2D.new()
		c.mesh_inst.name = c.id + "_PrimarySpriteShadow"
		c.mesh_inst.material = c.mat
		c.mesh_inst.texture = _select_primary_texture(c)
		add_child(c.mesh_inst)

		var sec_tex := _select_secondary_texture(c)
		if sec_tex != null:
			c.extra_mesh_inst = MeshInstance2D.new()
			c.extra_mesh_inst.name = c.id + "_SecondarySpriteShadow"
			c.extra_mesh_inst.material = c.extra_mat
			c.extra_mesh_inst.texture = sec_tex
			add_child(c.extra_mesh_inst)

		c.body = StaticBody2D.new()
		c.body.name = c.id + "_InkShadowBody"
		c.body.collision_layer = 2
		c.body.collision_mask = 0
		c.body.set_meta("is_ink_shadow", true)
		add_child(c.body)

	_casters[c.id] = c
	return c


func _select_primary_texture(c: ShadowCasterData) -> Texture2D:
	match c.sprite_kind:
		"stele":
			return _tex_stone_stele
		"slope_pine_lamp", "niche_pine":
			return _tex_pine_slanted
		"slender_pine":
			return _tex_slender_trunk
		"cloud_pine_13":
			return _tex_p13_base
		"willow":
			return _tex_willow
		_:
			return _tex_pine_upright


func _select_secondary_texture(c: ShadowCasterData) -> Texture2D:
	match c.sprite_kind:
		"slope_pine_lamp":
			return _tex_stone_lamp
		"slender_pine":
			return _tex_slender_branch
		"cloud_pine_13":
			return _tex_p13_filled
		_:
			return null


func get_caster(caster_id: String) -> ShadowCasterData:
	return _casters.get(caster_id, null) as ShadowCasterData


func _make_shadow_material(c: ShadowCasterData) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _shadow_shader
	if _paper_tile_tex != null:
		m.set_shader_parameter("u_paper_tile", _paper_tile_tex)
	if _wall_mask_tex != null:
		m.set_shader_parameter("u_wall_mask_tex", _wall_mask_tex)
	m.set_shader_parameter("u_use_wall_mask", 1.0 if c.use_cloud_wall_mask else 0.0)
	m.set_shader_parameter(
		"u_wall_rect",
		Vector4(_wall_world_rect.position.x, _wall_world_rect.position.y, _wall_world_rect.size.x, _wall_world_rect.size.y)
	)
	m.set_shader_parameter("u_use_receiver_box", 1.0)
	m.set_shader_parameter(
		"u_receiver_box",
		Vector4(
			c.receiver_rect.position.x,
			c.receiver_rect.position.y,
			c.receiver_rect.position.x + c.receiver_rect.size.x,
			c.receiver_rect.position.y + c.receiver_rect.size.y
		)
	)
	m.set_shader_parameter("u_is_lantern_cast", 0.0)
	m.set_shader_parameter("u_condensed_boost", 0.85)
	m.set_shader_parameter("u_opacity_scale", 1.0)
	return m


func is_world_point_on_solid_cloud_wall(pt: Vector2) -> bool:
	if not _wall_world_rect.has_point(pt):
		return false
	if _wall_mask_img == null:
		return true
	var u := clampf((pt.x - _wall_world_rect.position.x) / maxf(1.0, _wall_world_rect.size.x), 0.0, 0.9999)
	var v := clampf((pt.y - _wall_world_rect.position.y) / maxf(1.0, _wall_world_rect.size.y), 0.0, 0.9999)
	var px := int(u * float(_wall_mask_img.get_width()))
	var py := int(v * float(_wall_mask_img.get_height()))
	return _wall_mask_img.get_pixel(px, py).r > 0.5


func is_point_inside_receiver(c: ShadowCasterData, pt: Vector2) -> bool:
	if not c.receiver_rect.has_point(pt):
		return false
	if c.use_cloud_wall_mask:
		return is_world_point_on_solid_cloud_wall(pt)
	return true


func update_all_shadows(delta: float = 0.016) -> void:
	var clamped_sun := clampf(sun_angle_deg, 12.0, 168.0)
	var rad := deg_to_rad(clamped_sun)
	var cot_val := cos(rad) / maxf(0.18, sin(rad))
	cot_val = clampf(cot_val, -3.6, 3.6)

	for cid in _casters.keys():
		var c: ShadowCasterData = _casters[cid]
		if not c.enabled:
			if not c._cache_valid or c._cached_enabled:
				_clear_caster_geometry(c)
				c.is_bridged = false
				c._cached_enabled = false
				c._cache_valid = true
			continue

		if c.mode == "waterwheel_1_4":
			c._cached_enabled = true
			c._cache_valid = true
			_update_waterwheel_1_4_caster(c, cot_val, delta)
			continue

		var bend_eff := clampf(c.branch_bend_ratio, 0.0, 1.15)
		if c.branch_bent and bend_eff < 0.05:
			bend_eff = 1.0
		var paint_eff := clampf(c.upper_branch_alpha, 0.0, 1.0)
		if c.upper_branch_painted and paint_eff < 0.05:
			paint_eff = 1.0

		var same_state := (
			c._cache_valid
			and c._cached_enabled == c.enabled
			and absf(clamped_sun - c._cached_sun_deg) < 0.0005
			and absf(bend_eff - c._cached_bend_ratio) < 0.0005
			and absf(paint_eff - c._cached_paint_alpha) < 0.0005
			and c._cached_paint_done == c.upper_branch_painted
		)
		if same_state and c.mode == "cloud_wall_1_3":
			same_state = (
				c._cached_lantern_on == lantern_active_on_stand
				and (not lantern_active_on_stand or (
					c._cached_lantern_pos.distance_squared_to(lantern_stand_world_pos) < 0.001
					and absf(c._cached_lantern_z - lantern_stand_depth_z) < 0.001
				))
			)
		if same_state:
			continue

		c._cache_valid = true
		c._cached_enabled = c.enabled
		c._cached_sun_deg = clamped_sun
		c._cached_bend_ratio = bend_eff
		c._cached_paint_alpha = paint_eff
		c._cached_paint_done = c.upper_branch_painted
		c._cached_lantern_on = lantern_active_on_stand
		c._cached_lantern_pos = lantern_stand_world_pos
		c._cached_lantern_z = lantern_stand_depth_z

		match c.mode:
			"parallel_bridge":
				_update_parallel_sprite_caster(c, cot_val)
			"slope_1_1":
				_update_slope_sprite_caster(c)
			"dual_pine_1_2":
				_update_dual_pine_1_2_caster(c)
			"cloud_wall_1_3":
				_update_cloud_wall_1_3_caster(c, cot_val)
			"willow_1_4":
				_update_willow_1_4_caster(c, cot_val)


func _clear_caster_geometry(c: ShadowCasterData) -> void:
	if c.mesh_inst != null:
		c.mesh_inst.mesh = null
	if c.extra_mesh_inst != null:
		c.extra_mesh_inst.mesh = null
	if c.body != null:
		for ch in c.body.get_children():
			(ch as CollisionShape2D).disabled = true
	if c.wheel_rotor_holder != null:
		c.wheel_rotor_holder.visible = false
	if c.wheel_stand_shadow != null:
		c.wheel_stand_shadow.visible = false


# ---------------------------------------------------------------------------
# 1. Parallel Upright Pine / Stone Stele / Low-Pavilion Descent Sprite Projection
# ---------------------------------------------------------------------------
func _update_parallel_sprite_caster(c: ShadowCasterData, cot_val: float) -> void:
	var reach := cot_val * c.height_eff
	var signed_reach := reach * c.facing_dir
	var tip_x := c.origin.x + reach
	var span_needed := absf(c.gap_end_x - c.origin.x)

	if signed_reach < 32.0:
		tip_x = c.origin.x + reach * 0.45

	var end_y := lerpf(c.origin.y, c.target_top_y, clampf(signed_reach / maxf(1.0, span_needed), 0.0, 1.0))
	c.last_tip_x = tip_x
	c.last_tip_y = end_y

	var spine := _build_smooth_spine(c.origin, Vector2(tip_x, end_y), 22, -2.0)
	c.is_bridged = (signed_reach >= span_needed - 8.0) and (signed_reach <= span_needed + 340.0)
	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.68)

	var is_stele := (c.sprite_kind == "stele")
	var w_root := 96.0 if is_stele else 108.0
	var w_crown := 104.0 if is_stele else 168.0
	var u_root := 0.24 if is_stele else 0.44
	var u_crown := 0.22 if is_stele else 0.29

	c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, w_root, w_crown, u_root, u_crown, c.facing_dir < 0.0, false)
	_apply_spine_collision(c, spine, true)
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 2. `1-1` Steep Cliff 32° Slanted Pine + Stone Lamp Pillar Composite Sprite Projection!
# ---------------------------------------------------------------------------
func _update_slope_sprite_caster(c: ShadowCasterData) -> void:
	if sun_angle_deg >= 88.0:
		var back_tip := Vector2(c.origin.x - clampf((sun_angle_deg - 90.0) * 2.4, 45.0, 155.0), c.origin.y + 4.0)
		var sp_back := _build_smooth_spine(c.origin, back_tip, 14, 0.0)
		c.is_bridged = false
		c.last_tip_x = back_tip.x
		c.last_tip_y = back_tip.y
		c.mat.set_shader_parameter("u_condensed_boost", 0.58)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(sp_back, 105.0, 140.0, 0.45, 0.34, true, false)
		if c.extra_mesh_inst != null:
			c.extra_mesh_inst.mesh = null
		_apply_spine_collision(c, sp_back, false)
		return

	var low_t := clampf((54.0 - sun_angle_deg) / 28.0, 0.0, 1.08)
	var start_pt := Vector2(c.origin.x - 18.0, c.origin.y + 7.0)
	var base_reach_x := 125.0
	var full_reach_x := (c.gap_end_x + 32.0) - start_pt.x
	var cur_dx := lerpf(base_reach_x, full_reach_x, clampf(low_t, 0.0, 1.04))
	var cur_dy := lerpf(-22.0, (c.target_top_y - 4.0) - start_pt.y, clampf(low_t, 0.0, 1.01))

	var tip := start_pt + Vector2(cur_dx, cur_dy)
	c.last_tip_x = tip.x
	c.last_tip_y = tip.y

	var steps := 24
	var spine := PackedVector2Array()
	for i in range(steps + 1):
		var t := float(i) / float(steps)
		var t_y := clampf(t / 0.88, 0.0, 1.0)
		var px := lerpf(start_pt.x, tip.x, t)
		var py := lerpf(start_pt.y, tip.y, t_y) - sin(t_y * PI) * 3.0
		spine.append(Vector2(px, py))

	c.is_bridged = (sun_angle_deg >= 12.0 and sun_angle_deg <= 27.5)
	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.72)

	# 1. Projected 35° Slanted Dwarf Pine (`pine_slanted.png`) forming the main gnarled bough & needle ramp
	# (`u_root=0.52, u_crown=0.38` aligns the dense dark wet-ink pine bough core directly onto the walkable `spine` so boots plant flush with 0 hover!)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 118.0, 178.0, 0.52, 0.38, false, false)

	# 2. Composite Stone Lamp Pillar (`stone_lamp_pillar.png`) projecting its hexagonal pagoda roof & lattice window onto the slope!
	if c.extra_mesh_inst != null and c.sprite_kind == "slope_pine_lamp":
		c.extra_mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.72)
		var lamp_tip := c.secondary_origin + Vector2(cur_dx * 0.62, cur_dy * 0.68)
		var lamp_spine := _build_smooth_spine(c.secondary_origin + Vector2(0.0, 4.0), lamp_tip, 14, -4.0)
		c.extra_mesh_inst.mesh = _build_projected_sprite_mesh(lamp_spine, 72.0, 96.0, 0.48, 0.38, false, false)

	_apply_spine_collision(c, spine, true)
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 3. `1-2` Dual Slender Pines + Live Bending Branch Sprite Projection!
# ---------------------------------------------------------------------------
func _update_dual_pine_1_2_caster(c: ShadowCasterData) -> void:
	var sun_on_correct_side := (sun_angle_deg < 86.0) if c.facing_dir > 0.0 else (sun_angle_deg > 94.0)
	var bend_t := clampf(c.branch_bend_ratio, 0.0, 1.15)
	if c.branch_bent and bend_t < 0.05:
		bend_t = 1.0

	if not sun_on_correct_side:
		var away_dir := -c.facing_dir
		var short_tip := Vector2(c.origin.x + away_dir * 135.0, c.origin.y + 4.0)
		var sp_short := _build_smooth_spine(c.origin, short_tip, 12, 0.0)
		c.is_bridged = false
		c.last_tip_x = short_tip.x
		c.last_tip_y = short_tip.y
		c.mat.set_shader_parameter("u_condensed_boost", 0.58)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(sp_short, 110.0, 150.0, 0.46, 0.35, away_dir < 0.0, false)
		if c.extra_mesh_inst != null:
			c.extra_mesh_inst.mesh = null
		_apply_spine_collision(c, sp_short, false)
		return

	var elev_deg := sun_angle_deg if c.facing_dir > 0.0 else (180.0 - sun_angle_deg)
	var sun_stretch := clampf((78.0 - elev_deg) / 44.0, 0.18, 1.0)

	# Smooth live elongation as `bend_t` animates 0.0 -> 1.0 (unbent max 428px -> bent max 542px!)
	var max_reach := lerpf(428.0, 542.0, clampf(bend_t, 0.0, 1.05))
	var cur_reach := max_reach * sun_stretch
	var root_x := c.origin.x - c.facing_dir * 18.0
	var tip_x := c.origin.x + c.facing_dir * cur_reach

	c.last_tip_x = tip_x
	c.last_tip_y = c.target_top_y

	# Walkable collision spine ordered left-to-right (take-off Y=523.5 -> landing Y=515.5 for zero snag!)
	var left_x := minf(root_x, tip_x)
	var right_x := maxf(root_x, tip_x)
	var p_left := Vector2(left_x, 523.5)
	var p_right := Vector2(right_x, 515.5)

	var col_spine := PackedVector2Array()
	var steps := 22
	for i in range(steps + 1):
		var t := float(i) / float(steps)
		col_spine.append(Vector2(lerpf(p_left.x, p_right.x, t), lerpf(p_left.y, p_right.y, t) - sin(t * PI) * 2.5))

	c.is_bridged = (bend_t >= 0.82) and (cur_reach >= 506.0)
	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.76)
	c.extra_mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.extra_mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.76)

	# 1. Trunk & Main Upper Pine Canopy (`pine_slender_trunk.png`) spanning the near 62% from `root_x`
	var trunk_tip_x := lerpf(root_x, tip_x, 0.62)
	var trunk_root_y := 523.5 if c.facing_dir > 0.0 else 516.5
	var trunk_tip_y := 518.5
	var trunk_spine := _build_smooth_spine(Vector2(root_x, trunk_root_y), Vector2(trunk_tip_x, trunk_tip_y), 16, -3.0)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(trunk_spine, 118.0, 176.0, 0.46, 0.32, c.facing_dir < 0.0, false)

	# 2. Live-Bending Long Slender Pine Branch (`pine_slender_branch.png`, horizontal UV: fork u=0 -> tip u=1!)
	# Anchored near trunk (`14%` out from root, tucked behind cliff rim) with `u_soft_left_uv = 0.16` so ZERO vertical crop cut ever appears!
	if c.extra_mesh_inst != null:
		c.extra_mat.set_shader_parameter("u_soft_left_uv", 0.16)
		var fork_x := lerpf(root_x, tip_x, 0.14)
		var fork_y := 516.0 - (1.0 - clampf(bend_t, 0.0, 1.0)) * 12.0
		var b_tip_y := (516.0 if c.facing_dir > 0.0 else 522.0) - (1.0 - clampf(bend_t, 0.0, 1.0)) * 18.0
		var branch_arch := -6.0 + clampf(bend_t, 0.0, 1.0) * 9.0
		var branch_spine := _build_smooth_spine(Vector2(fork_x, fork_y), Vector2(tip_x, b_tip_y), 20, branch_arch)
		c.extra_mesh_inst.mesh = _build_projected_sprite_mesh(branch_spine, 92.0, 126.0, 0.28, 0.34, false, true)

	_apply_spine_collision(c, col_spine, true)
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 4. `1-3` White-Plaster Cloud-Gap Wall + 3× Point-Light Giant Pine Crown Projection!
# ---------------------------------------------------------------------------
func _update_cloud_wall_1_3_caster(c: ShadowCasterData, cot_val: float) -> void:
	var paint_a := clampf(c.upper_branch_alpha, 0.0, 1.0)
	if c.upper_branch_painted and paint_a < 0.05:
		paint_a = 1.0

	if not lantern_active_on_stand:
		# PARALLEL SUNLIGHT MODE: pine shadow projects horizontally across the left rock face and severs cleanly at the Natural Cloud-Gate Cavern (`cloud_arch_cliff_mask == 0`)!
		c.last_magnification = 1.0
		var reach := clampf(cot_val * 465.0, -140.0, 650.0)
		var tip_x := c.origin.x + maxf(65.0, reach)
		var base_y := c.origin.y - 18.0
		var spine := _build_smooth_spine(Vector2(c.origin.x - 12.0, base_y + 10.0), Vector2(tip_x, base_y - 10.0), 28, -12.0)

		c.last_tip_x = tip_x
		c.last_tip_y = base_y
		c.is_bridged = false

		c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
		c.mat.set_shader_parameter("u_condensed_boost", 0.88)
		c.mesh_inst.texture = _tex_slender_full if paint_a >= 0.98 else _tex_p13_base
		c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 148.0, 206.0, 0.40, 0.32, false, false)

		if c.extra_mesh_inst != null:
			c.extra_mat.set_shader_parameter("u_is_lantern_cast", 0.0)
			c.extra_mat.set_shader_parameter("u_opacity_scale", paint_a)
			c.extra_mesh_inst.mesh = _build_projected_sprite_mesh(spine, 148.0, 206.0, 0.40, 0.32, false, false) if (paint_a > 0.01 and paint_a < 0.98) else null

		_apply_spine_collision(c, spine, true)
		return

	# POINT-LIGHT 3× CENTRAL PERSPECTIVE MODE (`lantern_active_on_stand == true`):
	var z_wall := 300.0
	var z_tree := 100.0
	var z_light := clampf(lantern_stand_depth_z, -150.0, 8.0)
	var mag := (z_wall - z_light) / maxf(25.0, z_tree - z_light) # 1.80x .. 3.04x!
	c.last_magnification = mag

	var light_pos := lantern_stand_world_pos
	var start_x := c.origin.x - 6.0
	var start_y := c.origin.y + 3.0

	# Full 3x canvas span shared identically by `pine_13_base.png` and `pine_13_upper_filled.png` (and unbroken `pine_slender.png` once painted!)
	var full_proj_end_x := maxf(light_pos.x + mag * ((c.origin.x + 214.0) - light_pos.x), c.gap_end_x + 24.0 if mag >= 2.75 else 0.0)
	var arch_lift := clampf((mag - 1.45) * 96.0, 38.0, 136.0)

	var full_spine := PackedVector2Array()
	var steps := 32
	for i in range(steps + 1):
		var t := float(i) / float(steps)
		var fx := lerpf(start_x, full_proj_end_x, t)
		var base_y := lerpf(start_y, c.target_top_y - 3.5, t)
		var arch_off := sin(t * PI) * arch_lift
		var fy := maxf(_wall_world_rect.position.y + 95.0, base_y - arch_off)
		full_spine.append(Vector2(fx, fy))

	# Giant 3x magnified pine crown breadth + `t_uv_gamma = 0.56` so gnarled pine boughs & needles start right from the left rock shoulder
	# (eliminating the old bare diagonal black bar while keeping root connected to the real tree trunk — Benchmark Reference Image B!)
	var giant_w_root := 192.0 * clampf(mag * 0.55, 1.0, 1.62)
	var giant_w_crown := 196.0 * clampf(mag * 0.62, 1.10, 1.82)

	c.mat.set_shader_parameter("u_is_lantern_cast", 1.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0)
	c.mesh_inst.texture = _tex_slender_full if paint_a >= 0.98 else _tex_p13_base
	var shared_giant_mesh := _build_projected_sprite_mesh(full_spine, giant_w_root, giant_w_crown, 0.35, 0.28, true, false, 0.56)
	c.mesh_inst.mesh = shared_giant_mesh

	if c.extra_mesh_inst != null:
		c.extra_mat.set_shader_parameter("u_is_lantern_cast", 1.0)
		c.extra_mat.set_shader_parameter("u_condensed_boost", 1.0)
		c.extra_mat.set_shader_parameter("u_opacity_scale", paint_a)
		c.extra_mesh_inst.mesh = shared_giant_mesh if (paint_a > 0.01 and paint_a < 0.98) else null

	# Physics walkable spine: only spans the full arch once `upper_branch_painted` is true; otherwise ends at 56% of arch!
	var col_spine := PackedVector2Array()
	var max_col_idx := steps if c.upper_branch_painted else int(steps * 0.56)
	for i in range(max_col_idx + 1):
		col_spine.append(full_spine[i])

	var end_pt := col_spine[col_spine.size() - 1]
	c.last_tip_x = end_pt.x
	c.last_tip_y = end_pt.y

	var continuous_ok := _apply_spine_collision(c, col_spine, true)
	c.is_bridged = c.upper_branch_painted and (mag >= 2.75) and (end_pt.x >= c.gap_end_x - 8.0) and continuous_ok
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 5. `1-4` Weeping Willow Sprite Shadow + Spinning 12-Spoke Wooden Waterwheel Sprite Shadow!
# ---------------------------------------------------------------------------
func _update_willow_1_4_caster(c: ShadowCasterData, cot_val: float) -> void:
	var reach := clampf(maxf(188.0, cot_val * 242.0), 188.0, 232.0)
	var tip := Vector2(c.origin.x + reach, c.origin.y - 4.0)
	c.last_tip_x = tip.x
	c.last_tip_y = tip.y

	var spine := _build_smooth_spine(c.origin + Vector2(-12.0, 4.0), tip, 16, -5.0)
	c.is_bridged = true
	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 0.96)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 122.0, 174.0, 0.44, 0.26, false, false)
	_apply_spine_collision(c, spine, true)


func _update_waterwheel_1_4_caster(c: ShadowCasterData, cot_val: float, delta: float) -> void:
	# Project the ACTUAL 12-paddle spoked `waterwheel_rotor.png` + `waterwheel_stand.png` onto the rear gorge cliff wall!
	var shift_x := clampf(cot_val * 26.0, -20.0, 40.0)
	var shadow_hub := c.origin + Vector2(32.0 + shift_x * 0.40, -22.0)

	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 0.95)

	if c.wheel_stand_shadow != null:
		c.wheel_stand_shadow.visible = true
		c.wheel_stand_shadow.global_position = shadow_hub + Vector2(8.0, 12.0)
		c.wheel_stand_shadow.scale = Vector2(1.06, 0.98)
		c.wheel_stand_shadow.skew = 0.14

	if c.wheel_rotor_holder != null and c.wheel_rotor_shadow != null:
		c.wheel_rotor_holder.visible = true
		c.wheel_rotor_holder.global_position = shadow_hub
		# Perspective wall-projection stretch on holder while child `wheel_rotor_shadow` spins cleanly at `wheel_angle_rad`!
		c.wheel_rotor_holder.scale = Vector2(1.18, 1.04)
		c.wheel_rotor_holder.skew = 0.13
		c.wheel_rotor_shadow.rotation = c.wheel_angle_rad

	# Smooth moving paddle platforms orbiting right along the projected wooden wheel rim paddles (Y in 490..542 so traveler steps cleanly onto Y=528 broken pier)!
	var col_hub := c.origin + Vector2(16.0, -12.0)
	for i in range(3):
		var ang := c.wheel_angle_rad + float(i) * (TAU / 3.0)
		var p_center := col_hub + Vector2(cos(ang) * 152.0, sin(ang) * 26.0)
		var ab := c.wheel_bodies[i]
		if c.prev_paddle_centers[i] != Vector2.ZERO and delta > 0.0001:
			ab.constant_linear_velocity = (p_center - c.prev_paddle_centers[i]) / delta
		c.prev_paddle_centers[i] = p_center
		ab.global_position = p_center
		_ensure_local_paddle_collision(ab)


func _ensure_local_paddle_collision(ab: AnimatableBody2D) -> void:
	if ab.get_child_count() > 0:
		return
	var cs := CollisionShape2D.new()
	var conv := ConvexPolygonShape2D.new()
	conv.points = PackedVector2Array([
		Vector2(-74.0, -4.0),
		Vector2(74.0, -4.0),
		Vector2(74.0, 16.0),
		Vector2(-74.0, 16.0)
	])
	cs.shape = conv
	cs.one_way_collision = true
	cs.one_way_collision_margin = 14.0
	ab.add_child(cs)


# ---------------------------------------------------------------------------
# Subdivided Deformed Sprite Projection Mesh & 1:1 Mask-Clipped Spine Collision
# ---------------------------------------------------------------------------
func _build_smooth_spine(p0: Vector2, p1: Vector2, steps: int, mid_arch_y: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in range(steps + 1):
		var t := float(i) / float(steps)
		var p := p0.lerp(p1, t)
		p.y += sin(t * PI) * mid_arch_y
		pts.append(p)
	return pts


func _build_projected_sprite_mesh(
	spine: PackedVector2Array,
	span_at_root: float,
	span_at_tip: float,
	u_walk_root: float,
	u_walk_tip: float,
	flip_u: bool,
	horizontal_sprite: bool,
	t_uv_gamma: float = 1.0
) -> ArrayMesh:
	var nt := spine.size()
	if nt < 2:
		return null
	var nu := 10 # 10 lateral subdivisions x ~24 longitudinal steps = crisp curved sprite projection!

	var grid_pts: Array[Vector2] = []
	var grid_uvs: Array[Vector2] = []
	grid_pts.resize(nt * (nu + 1))
	grid_uvs.resize(nt * (nu + 1))

	for i in range(nt):
		var t := float(i) / float(nt - 1)
		var p := spine[i]

		# Blend perpendicular normal gently with vertical Vector2.DOWN so sloped trees shear naturally onto vertical walls
		var prev_p := spine[maxi(0, i - 1)]
		var next_p := spine[mini(nt - 1, i + 1)]
		var tang := (next_p - prev_p).normalized()
		if tang.length_squared() < 0.01:
			tang = Vector2.RIGHT
		var perp_down := Vector2(-tang.y, tang.x)
		if perp_down.y < 0.0:
			perp_down = -perp_down
		var lat_dir := (perp_down * 0.42 + Vector2.DOWN * 0.58).normalized()

		var span := lerpf(span_at_root, span_at_tip, smoothstep(0.0, 0.72, t))
		var u_walk := lerpf(u_walk_root, u_walk_tip, smoothstep(0.0, 0.50, t))

		for j in range(nu + 1):
			var s := float(j) / float(nu) # 0.0 = upper feathery needle tips, u_walk = walkable spine, 1.0 = lower hanging boughs
			var offset := (s - u_walk) * span
			var world_pt := p + lat_dir * offset

			var uv: Vector2
			if horizontal_sprite:
				# `pine_slender_branch.png`: X (0->1) is fork->tip, Y (0->1) is upper->lower needles
				var vs := (1.0 - s) if flip_u else s
				var t_safe := clampf(t, 0.0, 1.0)
				var u_prog := pow(t_safe, t_uv_gamma) if t_safe > 0.0001 else 0.0
				uv = Vector2(u_prog, vs)
			else:
				# Upright tree / stele / lamp: Y (1->0) is root->crown tip, X (0->1) is transverse canopy breadth
				var us := (1.0 - s) if flip_u else s
				var t_safe := clampf(t, 0.0, 1.0)
				var u_prog := pow(t_safe, t_uv_gamma) if t_safe > 0.0001 else 0.0
				uv = Vector2(us, 1.0 - u_prog)

			var idx := i * (nu + 1) + j
			grid_pts[idx] = world_pt
			grid_uvs[idx] = uv

	var verts := PackedVector2Array()
	var uvs := PackedVector2Array()
	for i in range(nt - 1):
		for j in range(nu):
			var i00 := i * (nu + 1) + j
			var i10 := (i + 1) * (nu + 1) + j
			var i11 := (i + 1) * (nu + 1) + (j + 1)
			var i01 := i * (nu + 1) + (j + 1)

			verts.append(grid_pts[i00])
			verts.append(grid_pts[i10])
			verts.append(grid_pts[i11])
			uvs.append(grid_uvs[i00])
			uvs.append(grid_uvs[i10])
			uvs.append(grid_uvs[i11])

			verts.append(grid_pts[i00])
			verts.append(grid_pts[i11])
			verts.append(grid_pts[i01])
			uvs.append(grid_uvs[i00])
			uvs.append(grid_uvs[i11])
			uvs.append(grid_uvs[i01])

	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_TEX_UV] = uvs

	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


func _apply_spine_collision(c: ShadowCasterData, spine: PackedVector2Array, build_collision: bool) -> bool:
	if not build_collision or spine.size() < 2:
		for ch in c.body.get_children():
			(ch as CollisionShape2D).disabled = true
		return false

	var runs: Array[PackedVector2Array] = []
	var cur_run := PackedVector2Array()
	var severed_by_hole := false

	for i in range(spine.size()):
		var pt := spine[i]
		var is_root_anchor := (i <= 2) or (i >= spine.size() - 2 and not c.use_cloud_wall_mask)
		var probe := pt + Vector2(0.0, 8.0)
		var valid := true if is_root_anchor else is_point_inside_receiver(c, probe)
		if valid:
			cur_run.append(pt)
		else:
			if c.use_cloud_wall_mask and _wall_world_rect.has_point(probe):
				severed_by_hole = true
			if cur_run.size() >= 2:
				runs.append(cur_run)
			cur_run = PackedVector2Array()

	if cur_run.size() >= 2:
		runs.append(cur_run)

	c.last_cloud_gap_severed = severed_by_hole

	var quad_list: Array[PackedVector2Array] = []
	for run in runs:
		var ordered := run
		if ordered[0].x > ordered[ordered.size() - 1].x:
			ordered = PackedVector2Array()
			for k in range(run.size() - 1, -1, -1):
				ordered.append(run[k])
		for k in range(ordered.size() - 1):
			var p0 := ordered[k]
			var p1 := ordered[k + 1]
			if p1.x - p0.x > 0.4:
				quad_list.append(PackedVector2Array([
					p0,
					p1,
					p1 + Vector2(0.0, 18.0),
					p0 + Vector2(0.0, 18.0)
				]))

	while c.body.get_child_count() < quad_list.size():
		var cs_new := CollisionShape2D.new()
		cs_new.shape = ConvexPolygonShape2D.new()
		cs_new.one_way_collision = true
		cs_new.one_way_collision_margin = 16.0
		c.body.add_child(cs_new)

	for idx in range(c.body.get_child_count()):
		var cs := c.body.get_child(idx) as CollisionShape2D
		if idx >= quad_list.size():
			cs.disabled = true
			continue
		var conv := cs.shape as ConvexPolygonShape2D
		conv.points = quad_list[idx]
		cs.disabled = false

	return (runs.size() == 1) and (not severed_by_hole)


func _check_newly_bridged(c: ShadowCasterData) -> void:
	if c.is_bridged and not c.was_bridged_once:
		c.was_bridged_once = true
		bridge_newly_connected.emit(c.id)
	elif not c.is_bridged:
		c.was_bridged_once = false
