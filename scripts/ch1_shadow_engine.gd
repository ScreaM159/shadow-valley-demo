class_name Ch1ShadowEngine
extends Node2D

## Chapter 1 Phase B Wet-Ink Receiving-Mist-Cliff Shadow, Strong-Light Dissolution & 1:1 Flush Collision Engine (`scripts/ch1_shadow_engine.gd`)
## - 100% Visual + Physics Collision Synchronization for Strong-Light Shadow Dissolution (`强光消影`, `R_dissolve`):
##   * Sunlight-cast shadow bridges falling within `(dissolve_light_pos, dissolve_light_radius)` dissolve visually into warm Xuan-white/cinnabar vapor
##     and have their `ConvexPolygonShape2D` segments clipped/disabled on the exact same physics frame!
##   * Point-light shadows projected BY the Cinnabar Lantern itself (`1-3b` 3× Cloud-Gate giant pine & `1-3` cavern-niche pine)
##     dynamically set `exempt_dissolve = true` (`u_exempt_dissolve = 1.0`), while the lantern's bare light still dissolves nearby sunlight shadows!
## - Preserves dirty-state mesh & physics collider caching (`0` rebuilds on static frames -> `0` flicker!).

signal bridge_newly_connected(caster_id: String)

var sun_angle_deg: float = 74.0
var lantern_active_on_stand: bool = false
var lantern_stand_world_pos: Vector2 = Vector2.ZERO
var lantern_stand_depth_z: float = 2.0

# Phase B Strong-Light Shadow Dissolution (`强光消影`) & Free Ground-Lantern Point-Light Source
var dissolve_light_active: bool = false
var dissolve_light_pos: Vector2 = Vector2(-99999.0, -99999.0)
var dissolve_light_radius: float = 165.0

var free_ground_lantern_active: bool = false
var free_ground_lantern_pos: Vector2 = Vector2(-99999.0, -99999.0)

var _paper_tile_tex: Texture2D
var _wall_mask_tex: Texture2D
var _wall_mask_img: Image
var _wall_world_rect: Rect2 = Ch1LevelLayout.CLOUD_WALL_RECT
var _shadow_shader: Shader

var _tex_pine_upright: Texture2D
var _tex_pine_slanted: Texture2D
var _tex_slender_full: Texture2D
var _tex_slender_trunk: Texture2D
var _tex_slender_branch: Texture2D

var _casters: Dictionary = {}


class ShadowCasterData:
	var id: String = ""
	var enabled: bool = true
	var mode: String = "parallel_bridge" # "parallel_bridge" | "dual_pine_1_2" | "shoal_soft_branch_1_2" | "cloud_wall_1_3" | "cavern_niche_1_3"
	var sprite_kind: String = "pine_upright"
	var origin: Vector2 = Vector2.ZERO
	var use_cloud_wall_mask: bool = false
	var exempt_dissolve: bool = false

	# Optical & live deformation state
	var height_eff: float = 380.0
	var facing_dir: float = 1.0
	var branch_bent: bool = false
	var branch_bend_ratio: float = 0.0

	# Optional reverse-sun secondary bridge (e.g. `1-1b` left pine casting leftward at extreme right sun >= 152° for Hidden Seal #1!)
	var allow_reverse_bridge: bool = false
	var reverse_gap_end_x: float = 0.0
	var reverse_target_top_y: float = 456.0

	# Gap span validation
	var gap_start_x: float = 0.0
	var gap_end_x: float = 0.0
	var target_top_y: float = 536.0
	var mist_fade_y: Vector2 = Vector2(615.0, 725.0)
	var is_bridged: bool = false
	var is_reverse_bridged: bool = false
	var was_bridged_once: bool = false
	var last_tip_x: float = 0.0
	var last_tip_y: float = 0.0
	var last_cloud_gap_severed: bool = false
	var last_dissolved_by_light: bool = false
	var last_magnification: float = 1.0

	# Visual & physics nodes
	var mesh_inst: MeshInstance2D
	var extra_mesh_inst: MeshInstance2D
	var mat: ShaderMaterial
	var extra_mat: ShaderMaterial
	var body: StaticBody2D

	# Dirty-state cache (prevents every-frame ArrayMesh & physics collider rebuild flicker!)
	var _cache_valid: bool = false
	var _cached_enabled: bool = false
	var _cached_sun_deg: float = -999.0
	var _cached_bend_ratio: float = -999.0
	var _cached_lantern_on: bool = false
	var _cached_lantern_pos: Vector2 = Vector2(-99999.0, -99999.0)
	var _cached_lantern_z: float = -99999.0
	var _cached_free_on: bool = false
	var _cached_free_pos: Vector2 = Vector2(-99999.0, -99999.0)
	var _cached_dissolve_on: bool = false
	var _cached_dissolve_pos: Vector2 = Vector2(-99999.0, -99999.0)
	var _cached_dissolve_r: float = -1.0


func _ready() -> void:
	_shadow_shader = load("res://shaders/ch1_2d_ink_shadow.gdshader") as Shader
	_paper_tile_tex = load("res://assets/ch1_2d/xuan_paper_tile.png") as Texture2D
	if ResourceLoader.exists("res://assets/ch1_2d/gris_v2/cloud_arch_mask_gris.png"):
		_wall_mask_tex = load("res://assets/ch1_2d/gris_v2/cloud_arch_mask_gris.png") as Texture2D
	else:
		_wall_mask_tex = load("res://assets/ch1_2d/wall_cloud_gap_mask.png") as Texture2D
	if _wall_mask_tex != null:
		_wall_mask_img = _wall_mask_tex.get_image()

	_tex_pine_upright = load("res://assets/ch1_2d/pine_upright.png") as Texture2D
	_tex_pine_slanted = load("res://assets/ch1_2d/pine_slanted.png") as Texture2D
	_tex_slender_full = load("res://assets/ch1_2d/pine_slender.png") as Texture2D
	_tex_slender_trunk = load("res://assets/ch1_2d/pine_slender_trunk.png") as Texture2D
	_tex_slender_branch = load("res://assets/ch1_2d/pine_slender_branch.png") as Texture2D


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
	c.use_cloud_wall_mask = bool(cfg.get("use_cloud_wall_mask", false))
	c.height_eff = float(cfg.get("height_eff", 380.0))
	c.facing_dir = float(cfg.get("facing_dir", 1.0))
	c.gap_start_x = float(cfg.get("gap_start_x", c.origin.x))
	c.gap_end_x = float(cfg.get("gap_end_x", c.origin.x + 240.0))
	c.target_top_y = float(cfg.get("target_top_y", c.origin.y))
	c.mist_fade_y = cfg.get("mist_fade_y", Vector2(635.0, 735.0)) as Vector2
	c.allow_reverse_bridge = bool(cfg.get("allow_reverse_bridge", false))
	c.reverse_gap_end_x = float(cfg.get("reverse_gap_end_x", c.origin.x - 280.0))
	c.reverse_target_top_y = float(cfg.get("reverse_target_top_y", c.origin.y))

	c.mat = _make_shadow_material(c)
	c.extra_mat = _make_shadow_material(c)

	c.mesh_inst = MeshInstance2D.new()
	c.mesh_inst.name = c.id + "_PrimaryPineShadow"
	c.mesh_inst.material = c.mat
	c.mesh_inst.texture = _select_primary_texture(c)
	add_child(c.mesh_inst)

	var sec_tex := _select_secondary_texture(c)
	if sec_tex != null:
		c.extra_mesh_inst = MeshInstance2D.new()
		c.extra_mesh_inst.name = c.id + "_BranchPineShadow"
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
		"pine_slanted":
			return _tex_pine_slanted
		"pine_slender_full":
			return _tex_slender_full
		"slender_pine":
			return _tex_slender_trunk
		_:
			return _tex_pine_upright


func _select_secondary_texture(c: ShadowCasterData) -> Texture2D:
	if c.sprite_kind == "slender_pine":
		return _tex_slender_branch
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
	m.set_shader_parameter("u_mist_y_fade", c.mist_fade_y)
	m.set_shader_parameter("u_has_walk_spine", 1.0)
	m.set_shader_parameter("u_is_lantern_cast", 0.0)
	m.set_shader_parameter("u_condensed_boost", 0.85)
	m.set_shader_parameter("u_opacity_scale", 1.0)
	m.set_shader_parameter("u_dissolve_active", 0.0)
	m.set_shader_parameter("u_dissolve_pos", Vector2(-99999.0, -99999.0))
	m.set_shader_parameter("u_dissolve_radius", 165.0)
	m.set_shader_parameter("u_exempt_dissolve", 0.0)
	return m


func _sync_caster_dissolve_uniforms(c: ShadowCasterData) -> void:
	var d_act := 1.0 if dissolve_light_active else 0.0
	var ex := 1.0 if c.exempt_dissolve else 0.0
	for m in [c.mat, c.extra_mat]:
		if m != null:
			m.set_shader_parameter("u_dissolve_active", d_act)
			m.set_shader_parameter("u_dissolve_pos", dissolve_light_pos)
			m.set_shader_parameter("u_dissolve_radius", dissolve_light_radius)
			m.set_shader_parameter("u_exempt_dissolve", ex)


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


func _is_dissolve_relevant_to_caster(c: ShadowCasterData, d_on: bool, d_pos: Vector2, d_r: float) -> bool:
	if not d_on:
		return false
	var min_x := minf(c.origin.x, minf(c.gap_start_x, c.gap_end_x))
	var max_x := maxf(c.origin.x, maxf(c.gap_start_x, c.gap_end_x))
	if c.allow_reverse_bridge:
		min_x = minf(min_x, c.reverse_gap_end_x)
		max_x = maxf(max_x, c.reverse_gap_end_x)
	var pad := d_r + 160.0
	return (d_pos.x >= min_x - pad) and (d_pos.x <= max_x + pad)


func update_all_shadows(_delta: float = 0.016) -> void:
	var clamped_sun := clampf(sun_angle_deg, 12.0, 168.0)
	var rad := deg_to_rad(clamped_sun)
	var cot_val := clampf(cos(rad) / maxf(0.18, sin(rad)), -3.6, 3.6)

	for cid in _casters.keys():
		var c: ShadowCasterData = _casters[cid]
		if not c.enabled:
			if not c._cache_valid or c._cached_enabled:
				_clear_caster_geometry(c)
				c.is_bridged = false
				c._cached_enabled = false
				c._cache_valid = true
			continue

		var bend_eff := clampf(c.branch_bend_ratio, 0.0, 1.15)
		if c.branch_bent and bend_eff < 0.05:
			bend_eff = 1.0

		var rel_now := _is_dissolve_relevant_to_caster(c, dissolve_light_active, dissolve_light_pos, dissolve_light_radius)
		var rel_prev := _is_dissolve_relevant_to_caster(c, c._cached_dissolve_on, c._cached_dissolve_pos, c._cached_dissolve_r)
		var dissolve_same := true
		if rel_now or rel_prev:
			dissolve_same = (
				c._cached_dissolve_on == dissolve_light_active
				and (not dissolve_light_active or (
					c._cached_dissolve_pos.distance_squared_to(dissolve_light_pos) < 0.25
					and absf(c._cached_dissolve_r - dissolve_light_radius) < 0.05
				))
			)

		var same_state := (
			c._cache_valid
			and c._cached_enabled == c.enabled
			and absf(clamped_sun - c._cached_sun_deg) < 0.0005
			and absf(bend_eff - c._cached_bend_ratio) < 0.0005
			and dissolve_same
		)
		if same_state and c.mode == "cloud_wall_1_3":
			same_state = (
				c._cached_lantern_on == lantern_active_on_stand
				and (not lantern_active_on_stand or (
					c._cached_lantern_pos.distance_squared_to(lantern_stand_world_pos) < 0.01
					and absf(c._cached_lantern_z - lantern_stand_depth_z) < 0.01
				))
			)
		if same_state and c.mode == "cavern_niche_1_3":
			same_state = (
				c._cached_free_on == free_ground_lantern_active
				and (not free_ground_lantern_active or c._cached_free_pos.distance_squared_to(free_ground_lantern_pos) < 0.25)
			)
		if same_state:
			continue

		c._cache_valid = true
		c._cached_enabled = c.enabled
		c._cached_sun_deg = clamped_sun
		c._cached_bend_ratio = bend_eff
		c._cached_lantern_on = lantern_active_on_stand
		c._cached_lantern_pos = lantern_stand_world_pos
		c._cached_lantern_z = lantern_stand_depth_z
		c._cached_free_on = free_ground_lantern_active
		c._cached_free_pos = free_ground_lantern_pos
		c._cached_dissolve_on = dissolve_light_active
		c._cached_dissolve_pos = dissolve_light_pos
		c._cached_dissolve_r = dissolve_light_radius

		match c.mode:
			"parallel_bridge":
				_update_parallel_pine_caster(c, cot_val)
			"dual_pine_1_2":
				_update_dual_pine_1_2_caster(c)
			"shoal_soft_branch_1_2":
				_update_shoal_soft_branch_caster(c)
			"cloud_wall_1_3":
				_update_cloud_wall_1_3_caster(c, cot_val)
			"cavern_niche_1_3":
				_update_cavern_niche_1_3_caster(c, cot_val)


func _clear_caster_geometry(c: ShadowCasterData) -> void:
	if c.mesh_inst != null:
		c.mesh_inst.mesh = null
	if c.extra_mesh_inst != null:
		c.extra_mesh_inst.mesh = null
	if c.body != null:
		for ch in c.body.get_children():
			(ch as CollisionShape2D).disabled = true


# ---------------------------------------------------------------------------
# 1. Authentic Parallel Sunlight Pine Projection (Supports Optional Reverse-Sun Bridge for Hidden Seal #1!)
# ---------------------------------------------------------------------------
func _update_parallel_pine_caster(c: ShadowCasterData, cot_val: float) -> void:
	c.exempt_dissolve = false
	_sync_caster_dissolve_uniforms(c)

	var raw_reach := cot_val * c.height_eff
	var signed_reach := raw_reach * c.facing_dir
	var span_needed := absf(c.gap_end_x - c.origin.x)
	c.is_reverse_bridged = false

	if signed_reach <= 24.0:
		# Check if this pine supports reverse-sun walkable long shadow (e.g. `1-1b` left pine stretching leftward at extreme right sun >= 152°!)
		var rev_dir := -c.facing_dir
		var rev_reach := raw_reach * rev_dir
		if c.allow_reverse_bridge and rev_reach > 48.0:
			var rev_span := absf(c.reverse_gap_end_x - c.origin.x)
			var clamped_rev := minf(rev_reach, rev_span + 28.0)
			var rev_tip_x := c.origin.x + rev_dir * clamped_rev
			var rev_prog := clampf(clamped_rev / maxf(1.0, rev_span), 0.0, 1.0)
			var rev_start_y := c.origin.y - 2.0
			var rev_end_y := lerpf(rev_start_y, c.reverse_target_top_y - 2.0, rev_prog)
			var rev_spine := _build_smooth_spine(Vector2(c.origin.x - rev_dir * 16.0, rev_start_y), Vector2(rev_tip_x, rev_end_y), 32, -3.5)
			c.is_bridged = false
			c.last_tip_x = rev_tip_x
			c.last_tip_y = rev_end_y
			c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
			var rev_conn := _apply_spine_collision(c, rev_spine, true)
			c.is_reverse_bridged = (rev_reach >= rev_span - 12.0) and rev_conn
			c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_reverse_bridged else 0.72)
			c.mesh_inst.mesh = _build_projected_sprite_mesh(rev_spine, 110.0, 158.0, 0.17, 0.16, rev_dir < 0.0, false)
			return

		var back_reach := clampf(raw_reach * 0.42, -145.0, 145.0)
		if absf(back_reach) < 34.0:
			back_reach = -c.facing_dir * 38.0
		var back_tip := Vector2(c.origin.x + back_reach, c.origin.y + 5.0)
		var sp_back := _build_smooth_spine(c.origin, back_tip, 14, 0.0)
		c.is_bridged = false
		c.last_tip_x = back_tip.x
		c.last_tip_y = back_tip.y
		c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
		c.mat.set_shader_parameter("u_condensed_boost", 0.56)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(sp_back, 96.0, 132.0, 0.17, 0.16, back_reach < 0.0, false)
		_apply_spine_collision(c, sp_back, false)
		_check_newly_bridged(c)
		return

	var clamped_reach := minf(signed_reach, span_needed + 36.0)
	var tip_x := c.origin.x + c.facing_dir * clamped_reach
	var bridge_prog := clampf(clamped_reach / maxf(1.0, span_needed), 0.0, 1.0)
	var start_y := c.origin.y - 2.0
	var end_y := lerpf(start_y, c.target_top_y - 2.0, bridge_prog)

	c.last_tip_x = tip_x
	c.last_tip_y = end_y

	var root_pt := Vector2(c.origin.x - c.facing_dir * 16.0, start_y)
	var arch_y := -3.5 if absf(c.target_top_y - c.origin.y) < 35.0 else -6.0
	var spine := _build_smooth_spine(root_pt, Vector2(tip_x, end_y), 36, arch_y)

	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	var connected := _apply_spine_collision(c, spine, true)
	c.is_bridged = (signed_reach >= span_needed - 8.0) and connected
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.72)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 114.0, 166.0, 0.17, 0.16, c.facing_dir < 0.0, false)
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 2. `1-2b` High-Cliff Dual Slender Pines + Live Spirit-Bird Bending Branch Projection (`~18°` bend!)
# ---------------------------------------------------------------------------
func _update_dual_pine_1_2_caster(c: ShadowCasterData) -> void:
	c.exempt_dissolve = false
	_sync_caster_dissolve_uniforms(c)

	var sun_on_correct_side := (sun_angle_deg < 86.0) if c.facing_dir > 0.0 else (sun_angle_deg > 94.0)
	var bend_t := clampf(c.branch_bend_ratio, 0.0, 1.15)
	if c.branch_bent and bend_t < 0.05:
		bend_t = 1.0

	if not sun_on_correct_side:
		var away_dir := -c.facing_dir
		var short_tip := Vector2(c.origin.x + away_dir * 128.0, c.origin.y + 4.0)
		var sp_short := _build_smooth_spine(c.origin, short_tip, 12, 0.0)
		c.is_bridged = false
		c.last_tip_x = short_tip.x
		c.last_tip_y = short_tip.y
		c.mat.set_shader_parameter("u_condensed_boost", 0.56)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(sp_short, 106.0, 144.0, 0.17, 0.16, away_dir < 0.0, false)
		if c.extra_mesh_inst != null:
			c.extra_mesh_inst.mesh = null
		_apply_spine_collision(c, sp_short, false)
		return

	var elev_deg := sun_angle_deg if c.facing_dir > 0.0 else (180.0 - sun_angle_deg)
	var sun_stretch := clampf((78.0 - elev_deg) / 44.0, 0.18, 1.0)
	var span_needed := absf(c.gap_end_x - c.origin.x)

	var max_reach := lerpf(maxf(250.0, span_needed - 108.0), span_needed + 34.0, clampf(bend_t, 0.0, 1.05))
	var cur_reach := max_reach * sun_stretch
	var root_x := c.origin.x - c.facing_dir * 16.0
	var tip_x := c.origin.x + c.facing_dir * cur_reach

	var root_y := c.origin.y - 2.0
	var tip_y := lerpf(root_y - 12.0 * (1.0 - clampf(bend_t, 0.0, 1.0)), c.target_top_y - 2.0, clampf(cur_reach / maxf(1.0, span_needed), 0.0, 1.0))
	c.last_tip_x = tip_x
	c.last_tip_y = tip_y

	var col_spine := _build_smooth_spine(Vector2(root_x, root_y), Vector2(tip_x, tip_y), 32, -2.5)
	var connected := _apply_spine_collision(c, col_spine, true)
	c.is_bridged = (bend_t >= 0.80) and (cur_reach >= span_needed - 8.0) and connected

	c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.74)
	c.extra_mat.set_shader_parameter("u_is_lantern_cast", 0.0)
	c.extra_mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.74)

	var trunk_tip := Vector2(root_x, root_y).lerp(Vector2(tip_x, tip_y), 0.62)
	var trunk_spine := _build_smooth_spine(Vector2(root_x, root_y), trunk_tip, 16, -2.5)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(trunk_spine, 114.0, 164.0, 0.17, 0.16, c.facing_dir < 0.0, false)

	if c.extra_mesh_inst != null:
		c.extra_mat.set_shader_parameter("u_soft_left_uv", 0.16)
		var fork_pt := Vector2(root_x, root_y).lerp(Vector2(tip_x, tip_y), 0.16)
		var branch_arch := -4.5 + clampf(bend_t, 0.0, 1.0) * 6.5
		var branch_spine := _build_smooth_spine(fork_pt, Vector2(tip_x, tip_y), 20, branch_arch)
		c.extra_mesh_inst.mesh = _build_projected_sprite_mesh(branch_spine, 88.0, 118.0, 0.17, 0.17, false, true)

	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 2B. `1-2a` Hidden Seal #2 Flexible Shoal Overhanging Branch (`c12_hidden_shoal_pine`)
#     When Spirit Bird bends this overhanging soft branch & sun is low-right (`> 136°`), arches up toward `s12_hidden2_branch_ledge`!
# ---------------------------------------------------------------------------
func _update_shoal_soft_branch_caster(c: ShadowCasterData) -> void:
	c.exempt_dissolve = false
	_sync_caster_dissolve_uniforms(c)

	var bend_t := clampf(c.branch_bend_ratio, 0.0, 1.15)
	if c.branch_bent and bend_t < 0.05:
		bend_t = 1.0
	var sun_right := sun_angle_deg > 115.0
	if not sun_right or bend_t < 0.45:
		var short_tip := Vector2(c.origin.x - 86.0, c.origin.y + 2.0)
		var sp_idle := _build_smooth_spine(c.origin, short_tip, 12, -2.0)
		c.is_bridged = false
		c.mat.set_shader_parameter("u_condensed_boost", 0.62)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(sp_idle, 84.0, 112.0, 0.17, 0.16, true, false)
		if c.extra_mesh_inst != null:
			c.extra_mesh_inst.mesh = null
		_apply_spine_collision(c, sp_idle, false)
		return

	var stretch := clampf((sun_angle_deg - 115.0) / 38.0, 0.25, 1.0)
	var span_needed := absf(c.gap_end_x - c.origin.x)
	var cur_reach := (span_needed + 20.0) * stretch * clampf(bend_t, 0.0, 1.0)
	var tip_x := c.origin.x - cur_reach
	var tip_y := lerpf(c.origin.y - 2.0, c.target_top_y - 2.0, clampf(cur_reach / maxf(1.0, span_needed), 0.0, 1.0))
	var col_spine := _build_smooth_spine(Vector2(c.origin.x + 12.0, c.origin.y - 2.0), Vector2(tip_x, tip_y), 26, -8.0)
	var conn := _apply_spine_collision(c, col_spine, true)
	c.is_bridged = (bend_t >= 0.78) and (stretch >= 0.72) and conn
	c.mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.72)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(col_spine, 92.0, 126.0, 0.17, 0.16, true, false)
	if c.extra_mesh_inst != null:
		c.extra_mat.set_shader_parameter("u_soft_left_uv", 0.16)
		c.extra_mat.set_shader_parameter("u_condensed_boost", 1.0 if c.is_bridged else 0.72)
		c.extra_mesh_inst.mesh = _build_projected_sprite_mesh(col_spine, 76.0, 98.0, 0.17, 0.17, false, true)
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 3. `1-3b` Natural Cloud-Gate Cavern Cliff + 3× Cinnabar Lantern Giant Complete Pine Projection (`exempt_dissolve = true`!)
# ---------------------------------------------------------------------------
func _update_cloud_wall_1_3_caster(c: ShadowCasterData, cot_val: float) -> void:
	if not lantern_active_on_stand:
		# PARALLEL SUNLIGHT MODE: horizontal pine shadow severs cleanly at the hollow cavern archway!
		c.exempt_dissolve = false
		_sync_caster_dissolve_uniforms(c)
		c.last_magnification = 1.0
		var reach := clampf(cot_val * 380.0, -110.0, 420.0)
		var tip_x := c.origin.x + maxf(58.0, reach)
		var base_y := c.origin.y + 8.0
		var spine := _build_smooth_spine(Vector2(c.origin.x - 10.0, base_y + 4.0), Vector2(tip_x, base_y - 6.0), 30, -6.0)

		c.last_tip_x = tip_x
		c.last_tip_y = base_y
		c.is_bridged = false

		c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
		c.mat.set_shader_parameter("u_condensed_boost", 0.84)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 126.0, 174.0, 0.18, 0.17, false, false)
		_apply_spine_collision(c, spine, true)
		return

	# POINT-LIGHT 3× CENTRAL PERSPECTIVE MODE (`exempt_dissolve = true`: self-shadow exemption!):
	c.exempt_dissolve = true
	_sync_caster_dissolve_uniforms(c)

	var z_wall := 300.0
	var z_tree := 100.0
	var z_light := clampf(lantern_stand_depth_z, -150.0, 8.0)
	var mag := (z_wall - z_light) / maxf(25.0, z_tree - z_light)
	c.last_magnification = mag

	var light_pos := lantern_stand_world_pos
	var start_x := c.origin.x - 28.0
	var start_y := c.origin.y - 1.0
	var full_proj_end_x := (c.gap_end_x + 12.0) if mag >= 2.65 else (light_pos.x + mag * ((c.origin.x + 80.0) - light_pos.x))
	var arch_lift := clampf((mag - 1.45) * 2.4, 3.0, 5.0)

	var full_spine := PackedVector2Array()
	var steps := 32
	for i in range(steps + 1):
		var t := float(i) / float(steps)
		var fx := lerpf(start_x, full_proj_end_x, t)
		var base_y := lerpf(start_y, c.target_top_y - 2.0, t)
		var arch_off := sin(t * PI) * arch_lift
		var fy := maxf(_wall_world_rect.position.y + 80.0, base_y - arch_off)
		full_spine.append(Vector2(fx, fy))

	var giant_w_root := 148.0 * clampf(mag * 0.48, 1.0, 1.42)
	var giant_w_crown := 162.0 * clampf(mag * 0.52, 1.05, 1.56)

	c.mat.set_shader_parameter("u_is_lantern_cast", 1.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(full_spine, giant_w_root, giant_w_crown, 0.17, 0.16, true, false, 0.58)

	var end_pt := full_spine[full_spine.size() - 1]
	c.last_tip_x = end_pt.x
	c.last_tip_y = end_pt.y

	var continuous_ok := _apply_spine_collision(c, full_spine, true)
	c.is_bridged = (mag >= 2.65) and (end_pt.x >= c.gap_end_x - 8.0) and continuous_ok
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# 3B. `1-3` Hidden Seal #3 Cavern-Mouth Dwarf Pine (`cavern_niche_1_3`)
#     Freely placing the Cinnabar Lantern on the cavern-mouth ground (`X in [9440..9630], Y in [525..615]`)
#     projects an upward-angled point-light pine shadow ramp (`exempt_dissolve = true`) right into the dark cavern niche!
# ---------------------------------------------------------------------------
func _update_cavern_niche_1_3_caster(c: ShadowCasterData, cot_val: float) -> void:
	var lit_by_ground_lantern := (
		free_ground_lantern_active
		and free_ground_lantern_pos.x >= (c.origin.x - 195.0)
		and free_ground_lantern_pos.x <= (c.origin.x - 12.0)
		and absf(free_ground_lantern_pos.y - c.origin.y) <= 68.0
	)
	if not lit_by_ground_lantern:
		c.exempt_dissolve = false
		_sync_caster_dissolve_uniforms(c)
		var flat_reach := clampf(cot_val * 115.0, -75.0, 125.0)
		var flat_tip := Vector2(c.origin.x + (flat_reach if absf(flat_reach) > 30.0 else 48.0), c.origin.y + 3.0)
		var flat_sp := _build_smooth_spine(c.origin, flat_tip, 12, 0.0)
		c.is_bridged = false
		c.mat.set_shader_parameter("u_is_lantern_cast", 0.0)
		c.mat.set_shader_parameter("u_condensed_boost", 0.58)
		c.mesh_inst.mesh = _build_projected_sprite_mesh(flat_sp, 82.0, 108.0, 0.17, 0.16, flat_tip.x < c.origin.x, false)
		_apply_spine_collision(c, flat_sp, false)
		return

	c.exempt_dissolve = true
	_sync_caster_dissolve_uniforms(c)
	var spine := _build_smooth_spine(
		Vector2(c.origin.x - 24.0, c.origin.y - 2.0),
		Vector2(c.gap_end_x + 18.0, c.target_top_y - 2.0),
		28,
		-4.0
	)
	c.mat.set_shader_parameter("u_is_lantern_cast", 1.0)
	c.mat.set_shader_parameter("u_condensed_boost", 1.0)
	c.mesh_inst.mesh = _build_projected_sprite_mesh(spine, 118.0, 152.0, 0.17, 0.16, false, false, 0.72)
	var conn := _apply_spine_collision(c, spine, true)
	c.is_bridged = conn
	_check_newly_bridged(c)


# ---------------------------------------------------------------------------
# Subdivided Deformed Sprite Projection Mesh + `ARRAY_COLOR` Walk-Spine Metadata + 1:1 Mask & Dissolve Clipped Collision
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
	var nu := 10

	var grid_pts: Array[Vector2] = []
	var grid_uvs: Array[Vector2] = []
	var grid_cols: Array[Color] = []
	grid_pts.resize(nt * (nu + 1))
	grid_uvs.resize(nt * (nu + 1))
	grid_cols.resize(nt * (nu + 1))

	for i in range(nt):
		var t := float(i) / float(nt - 1)
		var p := spine[i]

		var prev_p := spine[maxi(0, i - 1)]
		var next_p := spine[mini(nt - 1, i + 1)]
		var tang := (next_p - prev_p).normalized()
		if tang.length_squared() < 0.01:
			tang = Vector2.RIGHT
		var perp_down := Vector2(-tang.y, tang.x)
		if perp_down.y < 0.0:
			perp_down = -perp_down
		var lat_dir := (perp_down * 0.40 + Vector2.DOWN * 0.60).normalized()

		var span := lerpf(span_at_root, span_at_tip, smoothstep(0.0, 0.72, t))
		var u_walk := lerpf(u_walk_root, u_walk_tip, smoothstep(0.0, 0.50, t))

		for j in range(nu + 1):
			var s := float(j) / float(nu)
			var offset := (s - u_walk) * span
			var world_pt := p + lat_dir * offset

			var uv: Vector2
			if horizontal_sprite:
				var vs := (1.0 - s) if flip_u else s
				var t_safe := clampf(t, 0.0, 1.0)
				var u_prog := pow(t_safe, t_uv_gamma) if t_safe > 0.0001 else 0.0
				uv = Vector2(u_prog, vs)
			else:
				var us := (1.0 - s) if flip_u else s
				var t_safe := clampf(t, 0.0, 1.0)
				var u_prog := pow(t_safe, t_uv_gamma) if t_safe > 0.0001 else 0.0
				uv = Vector2(us, 1.0 - u_prog)

			var idx := i * (nu + 1) + j
			grid_pts[idx] = world_pt
			grid_uvs[idx] = uv
			grid_cols[idx] = Color(t, s, u_walk, 1.0)

	var verts := PackedVector2Array()
	var uvs := PackedVector2Array()
	var cols := PackedColorArray()
	for i in range(nt - 1):
		for j in range(nu):
			var i00 := i * (nu + 1) + j
			var i10 := (i + 1) * (nu + 1) + j
			var i11 := (i + 1) * (nu + 1) + (j + 1)
			var i01 := i * (nu + 1) + (j + 1)

			for vi in [i00, i10, i11, i00, i11, i01]:
				verts.append(grid_pts[vi])
				uvs.append(grid_uvs[vi])
				cols.append(grid_cols[vi])

	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_COLOR] = cols
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


func _apply_spine_collision(c: ShadowCasterData, spine: PackedVector2Array, build_collision: bool) -> bool:
	if not build_collision or spine.size() < 2:
		c.last_dissolved_by_light = false
		for ch in c.body.get_children():
			(ch as CollisionShape2D).disabled = true
		return false

	var runs: Array[PackedVector2Array] = []
	var cur_run := PackedVector2Array()
	var severed_by_hole := false
	var severed_by_dissolve := false
	var check_dissolve := dissolve_light_active and (not c.exempt_dissolve)
	var r_sq := dissolve_light_radius * dissolve_light_radius
	var chasm_min_x := minf(c.gap_start_x, c.gap_end_x) + 3.0
	var chasm_max_x := maxf(c.gap_start_x, c.gap_end_x) - 3.0
	if c.allow_reverse_bridge and spine[spine.size() - 1].x < c.origin.x:
		chasm_min_x = minf(c.reverse_gap_end_x, c.origin.x) + 3.0
		chasm_max_x = maxf(c.reverse_gap_end_x, c.origin.x) - 3.0

	for i in range(spine.size()):
		var pt := spine[i]
		var is_root_anchor := (i <= 2) or (i >= spine.size() - 2 and not c.use_cloud_wall_mask)
		var probe := pt + Vector2(0.0, 8.0)
		var valid := true
		if not is_root_anchor and c.use_cloud_wall_mask and _wall_world_rect.has_point(probe):
			if not is_world_point_on_solid_cloud_wall(probe):
				valid = false
				severed_by_hole = true
		if valid and check_dissolve:
			if pt.distance_squared_to(dissolve_light_pos) < r_sq:
				valid = false
				if pt.x >= chasm_min_x and pt.x <= chasm_max_x:
					severed_by_dissolve = true

		if valid:
			cur_run.append(pt)
		else:
			if cur_run.size() >= 2:
				runs.append(cur_run)
			cur_run = PackedVector2Array()

	if cur_run.size() >= 2:
		runs.append(cur_run)

	c.last_cloud_gap_severed = severed_by_hole
	c.last_dissolved_by_light = severed_by_dissolve

	var seg_list: Array[Vector2] = []
	for run in runs:
		var ordered := run
		if ordered[0].x > ordered[ordered.size() - 1].x:
			ordered = PackedVector2Array()
			for k in range(run.size() - 1, -1, -1):
				ordered.append(run[k])
		for k in range(ordered.size() - 1):
			var p0 := ordered[k]
			var p1 := ordered[k + 1]
			var mid_pt := p0.lerp(p1, 0.5)
			if check_dissolve and mid_pt.distance_squared_to(dissolve_light_pos) < r_sq:
				if mid_pt.x >= chasm_min_x and mid_pt.x <= chasm_max_x:
					severed_by_dissolve = true
				continue
			if p1.x - p0.x > 0.4:
				seg_list.append(p0)
				seg_list.append(p1)

	c.last_dissolved_by_light = severed_by_dissolve

	var n_segs := int(seg_list.size() / 2)
	while c.body.get_child_count() < n_segs:
		var cs_new := CollisionShape2D.new()
		cs_new.shape = SegmentShape2D.new()
		cs_new.one_way_collision = true
		cs_new.one_way_collision_margin = 14.0
		c.body.add_child(cs_new)

	for idx in range(c.body.get_child_count()):
		var cs := c.body.get_child(idx) as CollisionShape2D
		if idx >= n_segs:
			cs.disabled = true
			continue
		var seg := cs.shape as SegmentShape2D
		seg.a = seg_list[idx * 2]
		seg.b = seg_list[idx * 2 + 1]
		cs.disabled = false

	var chasm_spanned := false
	if runs.size() == 1 and (not severed_by_hole) and (not severed_by_dissolve):
		var r0_min := minf(runs[0][0].x, runs[0][runs[0].size() - 1].x)
		var r0_max := maxf(runs[0][0].x, runs[0][runs[0].size() - 1].x)
		chasm_spanned = (r0_min <= chasm_min_x + 8.0) and (r0_max >= chasm_max_x - 8.0)
	return chasm_spanned


func _check_newly_bridged(c: ShadowCasterData) -> void:
	if c.is_bridged and not c.was_bridged_once:
		c.was_bridged_once = true
		bridge_newly_connected.emit(c.id)
	elif not c.is_bridged:
		c.was_bridged_once = false
