class_name TravelerController
extends CharacterBody3D

signal lantern_state_changed(has_lantern: bool)
signal safety_flashback_triggered()

const MOVE_SPEED := 5.6
const SPRINT_SPEED := 8.2
const JUMP_VELOCITY := 5.4
const GRAVITY := 14.5
const TURN_SPEED := 11.0
const COYOTE_TIME_SEC := 0.10
const JUMP_BUFFER_SEC := 0.12

var has_lantern: bool = false
var has_spirit_bird: bool = false
var is_2d_flat_mode: bool = false
var controls_enabled: bool = true
var camera_yaw_ref: float = 0.0

var model_root: Node3D
var anim_player: AnimationPlayer
var hand_lantern_socket: Node3D
var lantern_hang_socket: Node3D
var bamboo_pole_mesh: MeshInstance3D
var _default_hang_socket_pos: Vector3 = Vector3.ZERO
var lantern_light: OmniLight3D
var spirit_bird_node: Node3D
var footstep_player: AudioStreamPlayer3D

var last_safe_3d_pos: Vector3 = Vector3.ZERO
var _has_safe_pos: bool = false
var _current_anim: String = ""
var _step_timer: float = 0.0
var _bird_time: float = 0.0
var _jump_latch: bool = false
var _coyote_timer: float = 0.0
var _jump_buffer_timer: float = 0.0
var _ink_mat: ShaderMaterial

func _ready() -> void:
	floor_stop_on_slope = true
	floor_constant_speed = true
	floor_max_angle = deg_to_rad(58.0)
	floor_snap_length = 0.48

	# Collision capsule exact 1.75m height, radius 0.34m
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.75
	col.shape = cap
	col.position = Vector3(0.0, 0.875, 0.0)
	add_child(col)

	_build_visual_rig()
	_build_foot_contact_shadow()
	_build_spirit_bird()
	_build_audio()

	set_has_lantern(has_lantern)
	set_has_spirit_bird(has_spirit_bird)
	last_safe_3d_pos = global_position
	_has_safe_pos = true

func _build_visual_rig() -> void:
	var packed := load("res://assets/models/traveler_ethereal_v3.glb") as PackedScene
	if packed == null:
		push_error("Missing res://assets/models/traveler_ethereal_v3.glb")
		return
	model_root = packed.instantiate() as Node3D
	model_root.name = "TravelerVisual"
	# In glTF, character faces +Z; rotating PI makes local -Z forward match Godot look direction
	model_root.rotation.y = PI
	add_child(model_root)

	anim_player = _find_by_type(model_root, "AnimationPlayer") as AnimationPlayer
	if anim_player != null:
		for anim_name in anim_player.get_animation_list():
			var anim := anim_player.get_animation(anim_name)
			if anim != null:
				anim.loop_mode = Animation.LOOP_LINEAR
		_play_anim("Idle")

	var traveler_mesh := model_root.find_child("TravelerMesh", true, false) as MeshInstance3D
	if traveler_mesh != null:
		var pattern_tex: Texture2D = null
		var orig_mat := traveler_mesh.get_active_material(0)
		if orig_mat is BaseMaterial3D:
			pattern_tex = (orig_mat as BaseMaterial3D).albedo_texture

		# Build v3.1 3-Pass Ethereal Northern Song Ink Shader Chain:
		# Pass 1 (Depth Pre-pass, priority 10) -> Pass 2 (Ethereal Ink + 1024px Cloud-Mountain Atlas, priority 11) -> Pass 3 (#1E2225 Brush Outline, priority 12)
		var pass1_depth := ShaderMaterial.new()
		pass1_depth.resource_name = "TravelerV3_Pass1_DepthPrepass"
		pass1_depth.shader = load("res://shaders/traveler_depth_prepass.gdshader") as Shader
		pass1_depth.render_priority = 10

		_ink_mat = ShaderMaterial.new()
		_ink_mat.resource_name = "TravelerV3_Pass2_EtherealInk"
		_ink_mat.shader = load("res://shaders/traveler_ethereal_ink.gdshader") as Shader
		_ink_mat.render_priority = 11
		if pattern_tex != null:
			_ink_mat.set_shader_parameter("u_ink_pattern_map", pattern_tex)
			_ink_mat.set_shader_parameter("u_has_pattern_map", 1.0)
		else:
			_ink_mat.set_shader_parameter("u_has_pattern_map", 0.0)

		var pass3_outline := ShaderMaterial.new()
		pass3_outline.resource_name = "TravelerV3_Pass3_CalligraphicOutline"
		pass3_outline.shader = load("res://shaders/traveler_outline.gdshader") as Shader
		pass3_outline.render_priority = 12

		_ink_mat.next_pass = pass3_outline
		pass1_depth.next_pass = _ink_mat
		traveler_mesh.material_override = pass1_depth
		traveler_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON

	hand_lantern_socket = model_root.find_child("HandLanternSocket", true, false) as Node3D
	lantern_hang_socket = model_root.find_child("LanternHangSocket", true, false) as Node3D
	if lantern_hang_socket != null:
		_default_hang_socket_pos = lantern_hang_socket.position

	bamboo_pole_mesh = model_root.find_child("BambooPole", true, false) as MeshInstance3D
	if bamboo_pole_mesh != null:
		bamboo_pole_mesh.material_override = SVMaterials.lantern_part_mat(2)
	var lantern_frame := model_root.find_child("SongPaperLantern_Frame", true, false) as MeshInstance3D
	if lantern_frame != null:
		lantern_frame.material_override = SVMaterials.lantern_part_mat(1)
	var lantern_paper := model_root.find_child("SongPaperLantern_Paper", true, false) as MeshInstance3D
	if lantern_paper != null:
		lantern_paper.material_override = SVMaterials.lantern_part_mat(0)

	lantern_light = OmniLight3D.new()
	lantern_light.name = "CinnabarLanternLight"
	lantern_light.light_color = Color("#FF6A32")
	lantern_light.light_energy = 2.8
	lantern_light.omni_range = 12.5
	lantern_light.omni_attenuation = 1.35
	lantern_light.shadow_enabled = true
	if lantern_hang_socket != null:
		lantern_hang_socket.add_child(lantern_light)
		lantern_light.position = Vector3(0.0, -0.32, 0.0)
	else:
		add_child(lantern_light)
		lantern_light.position = Vector3(0.28, 1.15, -0.55)

func _build_foot_contact_shadow() -> void:
	var disc := MeshInstance3D.new()
	disc.name = "FootWetInkShadow"
	var q := PlaneMesh.new()
	q.size = Vector2(0.92, 0.68)
	disc.mesh = q
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;
void fragment() {
	float r = length((UV - vec2(0.5)) * 2.0);
	float a = smoothstep(1.0, 0.12, r) * 0.34;
	if (a < 0.01) discard;
	ALBEDO = vec3(0.11, 0.14, 0.16);
	ALPHA = a;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = sh
	disc.material_override = mat
	disc.position = Vector3(0.0, 0.018, 0.0)
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(disc)

func _build_spirit_bird() -> void:
	spirit_bird_node = Node3D.new()
	spirit_bird_node.name = "SpiritBirdCompanion"
	var bird_ps := load("res://assets/models/spirit_bird_3d.glb") as PackedScene
	if bird_ps != null:
		var bird_inst := bird_ps.instantiate() as Node3D
		bird_inst.name = "SpiritBird3DVisual"
		bird_inst.scale = Vector3.ONE * 0.86
		bird_inst.rotation_degrees = Vector3(5.0, -8.0, 0.0)
		spirit_bird_node.add_child(bird_inst)
	spirit_bird_node.position = Vector3(-0.22, 1.46, 0.02)
	add_child(spirit_bird_node)

func _build_audio() -> void:
	footstep_player = AudioStreamPlayer3D.new()
	footstep_player.stream = load("res://assets/sfx/stone_00.wav") as AudioStream
	footstep_player.max_db = -6.0
	footstep_player.unit_size = 6.0
	add_child(footstep_player)

func set_has_lantern(enabled: bool) -> void:
	has_lantern = enabled
	if hand_lantern_socket != null:
		hand_lantern_socket.visible = enabled
	if lantern_light != null:
		lantern_light.visible = enabled
	RenderingServer.global_shader_parameter_set("u_lantern_lit", 1.0 if enabled else 0.0)
	_update_lantern_shader_pos()
	lantern_state_changed.emit(enabled)

func set_cave_squeeze_lantern_mode(active: bool) -> void:
	# During narrow sky-slit squeeze (Shots A/B/C), hide the diagonal `BambooPole` stick & tuck the glowing
	# Cinnabar Palace Lantern cleanly beneath the hand so zero grey rod/disc clips across the right sleeve!
	if bamboo_pole_mesh != null:
		bamboo_pole_mesh.visible = not active
	if lantern_hang_socket != null:
		lantern_hang_socket.position = Vector3(0.04, 0.24, -0.10) if active else _default_hang_socket_pos
	_update_lantern_shader_pos()

func set_has_spirit_bird(enabled: bool) -> void:
	has_spirit_bird = enabled
	if spirit_bird_node != null:
		spirit_bird_node.visible = enabled

func teleport_to(pos: Vector3, facing_yaw_deg: float = 0.0) -> void:
	global_position = pos
	velocity = Vector3.ZERO
	rotation.y = deg_to_rad(facing_yaw_deg)
	last_safe_3d_pos = pos
	_has_safe_pos = true
	_coyote_timer = 0.0
	_jump_buffer_timer = 0.0
	reset_physics_interpolation()
	_play_anim("Idle")
	_update_lantern_shader_pos()

func force_pose(anim_name: String, time_sec: float = 0.25) -> void:
	if anim_player != null and anim_player.has_animation(anim_name):
		anim_player.play(anim_name)
		anim_player.seek(time_sec, true)
		_current_anim = anim_name
	_update_lantern_shader_pos()

func _physics_process(delta: float) -> void:
	_bird_time += delta
	if spirit_bird_node != null and spirit_bird_node.visible:
		var breathe_flap := sin(_bird_time * 4.6) * 7.5
		var wl := spirit_bird_node.find_child("WingL", true, false) as Node3D
		var wr := spirit_bird_node.find_child("WingR", true, false) as Node3D
		if wl:
			wl.rotation_degrees.z = 16.0 + breathe_flap
		if wr:
			wr.rotation_degrees.z = -16.0 - breathe_flap
		spirit_bird_node.position.y = 1.46 + sin(_bird_time * 2.8) * 0.018

	if not controls_enabled:
		_update_lantern_shader_pos()
		return

	var on_flr := is_on_floor()
	if on_flr:
		_coyote_timer = COYOTE_TIME_SEC
	else:
		_coyote_timer = maxf(0.0, _coyote_timer - delta)
		velocity.y -= GRAVITY * delta

	var space_down := Input.is_key_pressed(KEY_SPACE)
	if space_down and not _jump_latch:
		_jump_buffer_timer = JUMP_BUFFER_SEC
	else:
		_jump_buffer_timer = maxf(0.0, _jump_buffer_timer - delta)
	_jump_latch = space_down

	if _jump_buffer_timer > 0.0 and _coyote_timer > 0.0:
		velocity.y = JUMP_VELOCITY
		_jump_buffer_timer = 0.0
		_coyote_timer = 0.0

	var input_vec := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		input_vec.y -= 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		input_vec.y += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		input_vec.x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		input_vec.x += 1.0

	if input_vec.length_squared() > 0.001:
		input_vec = input_vec.normalized()
		var yaw_basis := Basis(Vector3.UP, camera_yaw_ref)
		var move_dir := (yaw_basis * Vector3(input_vec.x, 0.0, input_vec.y)).normalized()
		var spd := SPRINT_SPEED if Input.is_key_pressed(KEY_SHIFT) else MOVE_SPEED
		velocity.x = move_dir.x * spd
		velocity.z = move_dir.z * spd

		var target_yaw := atan2(-move_dir.x, -move_dir.z)
		rotation.y = lerp_angle(rotation.y, target_yaw, 1.0 - exp(-TURN_SPEED * delta))
		_play_anim("Walk")

		if is_on_floor():
			_step_timer += delta * (1.35 if spd > MOVE_SPEED else 1.0)
			if _step_timer >= 0.44:
				_step_timer = 0.0
				if footstep_player != null and not footstep_player.playing:
					footstep_player.pitch_scale = randf_range(0.94, 1.07)
					footstep_player.play()
	else:
		velocity.x = move_toward(velocity.x, 0.0, MOVE_SPEED * 10.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, MOVE_SPEED * 10.0 * delta)
		_play_anim("Idle")

	move_and_slide()

	# Record safe solid 3D cliff/terrace position (collision layer bit 1 = solid 3D terrain, bit 2 = 2D flattened shadow bridges)
	if is_on_floor() and not is_2d_flat_mode:
		last_safe_3d_pos = global_position
		_has_safe_pos = true

	# Safety anti-softlock flashback if falling into chasm
	if _has_safe_pos and (global_position.y < last_safe_3d_pos.y - 9.5 or global_position.y < -8.0):
		global_position = last_safe_3d_pos + Vector3(0.0, 0.25, 0.0)
		velocity = Vector3.ZERO
		_coyote_timer = 0.0
		_jump_buffer_timer = 0.0
		reset_physics_interpolation()
		safety_flashback_triggered.emit()

	_update_lantern_shader_pos()

func Input_is_jump() -> bool:
	return Input.is_key_pressed(KEY_SPACE)

func _play_anim(anim_name: String) -> void:
	if anim_player == null or _current_anim == anim_name:
		return
	if anim_player.has_animation(anim_name):
		anim_player.play(anim_name, 0.18)
		_current_anim = anim_name

func _update_lantern_shader_pos() -> void:
	RenderingServer.global_shader_parameter_set("u_focus_world_pos", global_position)
	if has_lantern and lantern_light != null:
		RenderingServer.global_shader_parameter_set("u_lantern_world_pos", lantern_light.global_position)
	else:
		RenderingServer.global_shader_parameter_set("u_lantern_world_pos", Vector3(0.0, -200.0, 0.0))

func _find_by_type(n: Node, cls_name: String) -> Node:
	if n.get_class() == cls_name:
		return n
	for c in n.get_children():
		var res := _find_by_type(c, cls_name)
		if res != null:
			return res
	return null
