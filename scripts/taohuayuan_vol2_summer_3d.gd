class_name TaohuayuanVol2Summer3D
extends Node3D

## 《影谷长卷》卷尾《桃花源记》2D→3D 破壁一线天山洞 + 10.5s 一镜到底运镜 + 卷二《千里江山图》真 3D 盛夏青绿全景
## Benchmarked 1:1 against Reference Image C (`peach_blossom_spring_2d_to_3d_storyboard_1798181681976.jpg`):
## - Panel 2 State (`awaiting_rift_entry`): Staggered front/rear axe-cut cliffs unfold (`u_flat_2d: 1.0 -> 0.0` over 0.8s)
##   revealing the 4.5m x 1.1m (`初极狭，才通人`) natural narrow sky-slit cavern rift pouring golden-jade sunbeams & mist (`[F] 侧身入缝`).
## - Continuous 11.5s Zero-Cut Single-Take Camera (`Path3D` / cubic Hermite, 0 black screens, 0 wall clipping):
##   * Shot A (`0.0s .. 3.5s`, Ref C Panel 3): Dim cave interior reverse-backlit shot looking +Z at traveler squeezing sideways
##     into the blazing 4.5m x 1.1m sky-slit carrying the glowing red Cinnabar Palace Lantern (`OmniLight3D` lighting damp rock walls).
##   * Shot B (`3.5s .. 6.5s`): Widened 4.2m gourd-belly stone chamber (`葫芦颈石腔`) 180° smooth orbit around traveler's lantern side
##     to over-the-shoulder follow as south exit brightens and cicada/waterfall/bamboo breeze swell.
##   * Shot C (`6.5s .. 10.5s`, Ref C Panel 4): Traveler steps onto sunlit mossy-ochre cliff promontory framed by bamboo, gnarled pine,
##     and pink peach-blossom branches; majestic Crane-Up Reveal (`FOV 38° -> 48°`) unveils true 3D Wang Ximeng `千里江山图`
##     Azurite/Malachite/Ochre peaks, turquoise Lotus Lake, Song single-arch stone bridge, waterside pavilions/corridors & 24m white-silk waterfall,
##     with top-right Cinnabar Seal `【卷二 · 盛夏青绿】`.
##   * Shot D (`10.5s .. 11.5s`): Smooth settle into 3rd-person 3D hiking camera (`WASD` + RMB orbit + `[Tab]` 2D/3D `u_flat_2d` toggle).

signal request_return_to_ch1_section(sec_idx: int)
signal request_replay_taohuayuan_2d()

var world_env: WorldEnvironment
var sun_light: DirectionalLight3D
var rift_backlight: SpotLight3D
var rift_rim_omni: OmniLight3D
var traveler: TravelerController
var main_cam: Camera3D
var camera_path_3d: Path3D

# Materials
var _mat_qianli_peak: ShaderMaterial
var _mat_qianli_far_peak: ShaderMaterial
var _mat_dark_cave_crag: ShaderMaterial
var _mat_moss_promontory: ShaderMaterial
var _mat_waterfall_silk: ShaderMaterial
var _mat_peach_blossom: StandardMaterial3D
var _mat_rift_sunbeam: ShaderMaterial

# UI & Audio
var ui_layer: CanvasLayer
var callig_font: Font
var prompt_holder: Control
var prompt_label: Label
var vol2_seal_holder: Control
var vol2_seal_tex: TextureRect
var vol2_title_label: Label
var sfx_chime: AudioStreamPlayer
var sfx_puzzle_solve: AudioStreamPlayer
var sfx_water_ambience: AudioStreamPlayer
var bgm_summer_guqin: AudioStreamPlayer
var _bgm_unfold_tween: Tween

# State machine: "unfolding_rift" -> "awaiting_rift_entry" -> "playing_cutscene" -> "free_roam_3d"
var phase: String = "awaiting_rift_entry"
var flat_2d_amount: float = 0.0
var is_2d_flat_mode: bool = false
var cutscene_time: float = 0.0
var manual_cutscene_scrub: bool = false
const CUTSCENE_TOTAL_DUR := 11.5

# Free-roam 3rd-person camera state
var free_cam_yaw_deg: float = -8.0
var free_cam_pitch_deg: float = -11.5
var free_cam_dist: float = 5.4
var _rmb_dragging: bool = false
var _interact_latch: bool = false
var _tab_latch: bool = false
var _flat_tween: Tween
var _rift_sky_backdrop: MeshInstance3D


func _ready() -> void:
	_load_font_and_materials()
	_build_environment_and_lighting()
	_build_narrow_rift_and_gourd_cave()
	_build_south_promontory_and_qianli_summer_panorama()
	_build_traveler_and_camera_path()
	_build_ui_and_audio()
	_apply_sun_globals()
	enter_rift_reveal_from_2d(false)


func _exit_tree() -> void:
	if _flat_tween != null and _flat_tween.is_valid():
		_flat_tween.kill()
	if _bgm_unfold_tween != null and _bgm_unfold_tween.is_valid():
		_bgm_unfold_tween.kill()
	for p in [bgm_summer_guqin, sfx_chime, sfx_puzzle_solve, sfx_water_ambience]:
		if p != null:
			p.stop()
			p.stream = null
	if DisplayServer.get_name() == "headless":
		OS.delay_msec(35)


func _load_font_and_materials() -> void:
	var ff := FontFile.new()
	for fp in ["C:/Windows/Fonts/STKAITI.TTF", "C:/Windows/Fonts/simkai.ttf", "C:/Windows/Fonts/FZSTK.TTF", "C:/Windows/Fonts/STSONG.TTF"]:
		if FileAccess.file_exists(fp) and ff.load_dynamic_font(fp) == OK:
			callig_font = ff
			break
	if callig_font == null:
		var sys_f := SystemFont.new()
		sys_f.font_names = PackedStringArray(["STKaiti", "KaiTi", "FangSong", "SimSun", "Microsoft YaHei", "PingFang SC", "Noto Serif CJK SC"])
		callig_font = sys_f

	var cun_alb := load("res://assets/textures/ink_rock_cun_albedo.png") as Texture2D
	var cun_nrm := load("res://assets/textures/ink_rock_cun_normal.png") as Texture2D
	var q_sh := load("res://shaders/vol2_qianli_shan_shui.gdshader") as Shader

	# 1. Wang Ximeng `千里江山图` Near/Mid Blue-Green Mineral Peaks (`石青 #2E6B8A + 石绿 #4B8B6F + 暖赭石 #C89B62`)
	_mat_qianli_peak = ShaderMaterial.new()
	_mat_qianli_peak.shader = q_sh
	_mat_qianli_peak.set_shader_parameter("u_cun_albedo", cun_alb)
	_mat_qianli_peak.set_shader_parameter("u_cun_normal", cun_nrm)
	_mat_qianli_peak.set_shader_parameter("u_azurite_top", Color("#2B6A8A"))
	_mat_qianli_peak.set_shader_parameter("u_malachite_mid", Color("#498C6E"))
	_mat_qianli_peak.set_shader_parameter("u_ochre_base", Color("#C99B62"))
	_mat_qianli_peak.set_shader_parameter("u_height_min", 0.0)
	_mat_qianli_peak.set_shader_parameter("u_height_max", 42.0)
	_mat_qianli_peak.set_shader_parameter("u_triplanar_scale", 0.052)
	_mat_qianli_peak.set_shader_parameter("u_color_mode", 0.0)

	# 2. Distant Atmospheric Azurite-Gold Peaks
	_mat_qianli_far_peak = _mat_qianli_peak.duplicate() as ShaderMaterial
	_mat_qianli_far_peak.set_shader_parameter("u_azurite_top", Color("#4A849B"))
	_mat_qianli_far_peak.set_shader_parameter("u_malachite_mid", Color("#6BA589"))
	_mat_qianli_far_peak.set_shader_parameter("u_ochre_base", Color("#D6B482"))
	_mat_qianli_far_peak.set_shader_parameter("u_height_max", 64.0)

	# 3. Dark Axe-Cut Ink-Ochre Rift & Cave Crags (Ref C Panels 2 & 3!)
	_mat_dark_cave_crag = _mat_qianli_peak.duplicate() as ShaderMaterial
	_mat_dark_cave_crag.set_shader_parameter("u_color_mode", 1.0)
	_mat_dark_cave_crag.set_shader_parameter("u_triplanar_scale", 0.085)

	# 4. Sunlit Mossy-Ochre South Cliff Promontory (`青苔赭石悬崖观景坪`, Ref C Panel 4!)
	_mat_moss_promontory = _mat_qianli_peak.duplicate() as ShaderMaterial
	_mat_moss_promontory.set_shader_parameter("u_color_mode", 2.0)
	_mat_moss_promontory.set_shader_parameter("u_triplanar_scale", 0.11)

	# 5. Animated White-Silk Waterfall Shader (`白练飞瀑`, soft plumed crest & misty plunge-pool dissolve)
	var wf_sh := Shader.new()
	wf_sh.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;
void fragment() {
	float flow = UV.y * 6.0 - TIME * 1.85;
	float s1 = sin(UV.x * 28.0 + sin(flow * 2.0) * 1.4) * 0.5 + 0.5;
	float s2 = cos(UV.x * 52.0 - flow * 3.1) * 0.5 + 0.5;
	float silk = clamp(0.58 + 0.26 * s1 + 0.18 * s2, 0.0, 1.0);
	float arch_top = 0.08 + 0.10 * pow(abs(UV.x - 0.5) * 2.0, 1.6);
	float edge_fade = smoothstep(0.0, 0.24, UV.x) * smoothstep(1.0, 0.76, UV.x);
	float top_fade = smoothstep(arch_top, arch_top + 0.16, UV.y);
	float bot_fade = smoothstep(1.0, 0.74, UV.y);
	vec3 col = mix(vec3(0.68, 0.85, 0.83), vec3(0.97, 0.99, 0.96), silk);
	ALBEDO = col;
	ALPHA = clamp(edge_fade * top_fade * bot_fade * (0.72 + 0.24 * silk), 0.0, 0.94);
}
"""
	_mat_waterfall_silk = ShaderMaterial.new()
	_mat_waterfall_silk.shader = wf_sh

	# 6. Volumetric Golden-Jade Rift Sunbeam Haze Shader
	var beam_sh := Shader.new()
	beam_sh.code = """
shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;
uniform vec4 u_beam_col : source_color = vec4(1.0, 0.93, 0.74, 0.30);
void fragment() {
	float cx = 1.0 - smoothstep(0.0, 0.5, abs(UV.x - 0.5));
	float cy = smoothstep(0.0, 0.22, UV.y) * smoothstep(1.0, 0.15, UV.y);
	float wisp = 0.78 + 0.22 * sin(UV.y * 12.0 - TIME * 0.9 + UV.x * 5.0);
	ALBEDO = u_beam_col.rgb;
	ALPHA = cx * cx * cy * wisp * u_beam_col.a;
}
"""
	_mat_rift_sunbeam = ShaderMaterial.new()
	_mat_rift_sunbeam.shader = beam_sh

	# 7. Blooming Early-Summer Pink Peach Blossoms (`早夏红桃花瓣`, Ref C Panel 4!)
	_mat_peach_blossom = StandardMaterial3D.new()
	_mat_peach_blossom.albedo_color = Color("#F39AA6")
	_mat_peach_blossom.emission_enabled = true
	_mat_peach_blossom.emission = Color("#E87A8C")
	_mat_peach_blossom.emission_energy_multiplier = 0.28
	_mat_peach_blossom.roughness = 0.75


func _build_environment_and_lighting() -> void:
	world_env = WorldEnvironment.new()
	world_env.name = "Vol2SummerEnvironment"
	var env := Environment.new()

	# Warm Northern Song silk-gold & pale celadon sky matching Reference Image C Panel 4!
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("#F5E6C4")
	sky_mat.sky_horizon_color = Color("#FFF8E6")
	sky_mat.ground_horizon_color = Color("#DDE8D6")
	sky_mat.ground_bottom_color = Color("#9AB8A6")
	sky_mat.sky_curve = 0.14
	sky_mat.sky_energy_multiplier = 1.30
	sky_mat.sun_angle_max = 24.0
	sky_mat.sun_curve = 0.16

	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky

	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#DDD8CA")
	env.ambient_light_energy = 0.62

	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.04
	env.ssao_enabled = true
	env.ssao_radius = 1.25
	env.ssao_intensity = 1.20

	env.fog_enabled = true
	env.fog_light_color = Color("#F2E8CF")
	env.fog_density = 0.0014
	env.fog_sky_affect = 0.16
	env.fog_height = 6.5
	env.fog_height_density = 0.024

	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0035
	env.volumetric_fog_albedo = Color("#F6EED8")
	env.volumetric_fog_emission = Color("#E8E2CE")
	env.volumetric_fog_emission_energy = 0.14
	env.volumetric_fog_anisotropy = 0.62
	env.volumetric_fog_length = 220.0

	env.glow_enabled = true
	env.glow_intensity = 0.38
	env.glow_bloom = 0.09

	world_env.environment = env
	add_child(world_env)

	sun_light = DirectionalLight3D.new()
	sun_light.name = "Vol2GoldenSummerSun"
	sun_light.light_color = Color("#FFF4DA")
	sun_light.light_energy = 1.42
	sun_light.shadow_enabled = true
	sun_light.shadow_blur = 1.25
	sun_light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun_light.directional_shadow_max_distance = 260.0
	sun_light.rotation_degrees = Vector3(-34.0, 26.0, 0.0)
	add_child(sun_light)


func _apply_sun_globals() -> void:
	if sun_light != null:
		var sun_dir := sun_light.global_transform.basis.z.normalized()
		RenderingServer.global_shader_parameter_set("u_sun_dir", sun_dir)


# ============================================================================
# 1. Staggered 2D->3D Cliffs + 4.5m x 1.1m Narrow Sky-Slit Rift + 4.2m Gourd Chamber
# ============================================================================
func _build_narrow_rift_and_gourd_cave() -> void:
	var cave_root := Node3D.new()
	cave_root.name = "TaohuayuanNarrowRiftAndGourdCave"
	add_child(cave_root)

	# Continuous walkable stone floor:
	# Entry ledge (`Z = +5.0 -> 0.0, Y = 8.0`) -> Narrow 1.1m Rift (`Z = 0.0 -> -4.6, Y = 8.0`)
	# -> 4.2m Gourd Chamber (`Z = -4.6 -> -11.5, Y = 8.0 -> 7.7`) -> South Mossy Cliff Promontory (`Z = -11.5 -> -18.2, Y = 7.7 -> 7.45`)!
	# Walkable stepped physics slab: `hide_visual = true` on the South Promontory slab so ZERO straight BoxMesh edge can ever appear,
	# while the visual promontory floor & irregular cliff rim are 100% sculpted Northern Song mossy boulders, bluestone slabs & grass tufts!
	_spawn_walkable_slab(cave_root, Vector3(0.0, 8.0, 5.2), Vector3(0.0, 8.0, -4.6), 7.5, _mat_dark_cave_crag, false)
	_spawn_walkable_slab(cave_root, Vector3(0.0, 8.0, -4.5), Vector3(0.0, 7.7, -12.8), 6.4, _mat_dark_cave_crag, false)
	_spawn_walkable_slab(cave_root, Vector3(-0.4, 7.7, -12.6), Vector3(-0.6, 7.42, -17.35), 6.6, _mat_moss_promontory, true)

	# A. Staggered Outer Cliffs (`前后错开绝壁`, Ref C Panel 2):
	# Native `CliffSlab_Steep` size is `6.0m x 5.5m x 3.2m` (`half_W = 3.0m`).
	# At `scale = (1.55, 2.25, 1.05)` (`half_W = 4.65m`), placing centers at `X = -5.23m` (front-left, `Z = +1.55m`)
	# and `X = +5.23m` (rear-right, `Z = +0.15m`) places their inner sheer rock edges at `X = -0.58m` and `X = +0.58m`,
	# carving an exact `4.5m` tall x `1.1m` wide (`初极狭，才通人`) natural sky-slit entrance!
	SVKitLoader.spawn_submesh(
		cave_root, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(-5.23, 6.9, 1.55), Vector3(0.0, 6.0, -4.5), Vector3(1.55, 2.25, 1.05),
		_mat_dark_cave_crag, true
	)
	SVKitLoader.spawn_submesh(
		cave_root, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(5.23, 6.9, 0.15), Vector3(0.0, -8.0, 5.0), Vector3(1.55, 2.25, 1.05),
		_mat_dark_cave_crag, true
	)
	# Foreground right low rocky outcrop (`Boulder_Angular_A` native `1.82m` wide) & emerald canyon mist matching Ref C Panel 2!
	SVKitLoader.spawn_submesh(
		cave_root, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
		Vector3(2.25, 7.82, 2.85), Vector3(0.0, -35.0, 0.0), Vector3(0.95, 0.72, 0.95),
		_mat_dark_cave_crag, false
	)

	# B. Narrow `4.5m x 1.1m` Sky-Slit Rock Walls (`Z = -0.3m .. -4.2m`) + Irregular Protruding Crag Ribs & Hanging Cave Vines!
	for seg in range(4):
		var sz := -0.35 - float(seg) * 1.22
		for side in [-1.0, 1.0]:
			SVKitLoader.spawn_submesh(
				cave_root, "mod_cliff_boulder_cluster.glb", "Boulder_ShorePillar_C",
				Vector3(side * 1.46, 7.75, sz),
				Vector3(sin(float(seg)) * 4.0, side * 18.0 + float(seg) * 19.0, side * 7.5),
				Vector3(1.05, 3.65, 1.12),
				_mat_dark_cave_crag, false
			)

	# Staggered irregular jutting rock ledges & fractured crag noses along both cleft faces (`消除两块平滑斜板感`, keeping `|X| < 0.50m` clear!)
	var crag_ribs := [
		["Boulder_Angular_A", Vector3(-1.14, 8.35, 1.95), Vector3(14.0, 28.0, -24.0), Vector3(0.68, 0.92, 0.75)],
		["Boulder_Flat_B", Vector3(1.18, 9.65, 1.15), Vector3(-18.0, -34.0, 32.0), Vector3(0.66, 0.85, 0.78)],
		["Boulder_Angular_A", Vector3(-1.12, 10.65, 0.45), Vector3(22.0, 48.0, -35.0), Vector3(0.64, 0.88, 0.72)],
		["Boulder_Angular_A", Vector3(1.10, 8.55, -0.85), Vector3(-12.0, -52.0, 26.0), Vector3(0.62, 0.95, 0.70)],
		["Boulder_Flat_B", Vector3(-1.08, 9.45, -1.65), Vector3(16.0, 36.0, -30.0), Vector3(0.60, 0.82, 0.72)],
		["Boulder_Angular_A", Vector3(1.12, 10.35, -2.55), Vector3(-20.0, 64.0, 34.0), Vector3(0.64, 0.90, 0.74)],
		["Boulder_Flat_B", Vector3(-1.10, 8.60, -3.25), Vector3(10.0, -26.0, -22.0), Vector3(0.58, 0.84, 0.68)],
	]
	for rb in crag_ribs:
		SVKitLoader.spawn_submesh(
			cave_root, "mod_cliff_boulder_cluster.glb", String(rb[0]),
			rb[1] as Vector3, rb[2] as Vector3, rb[3] as Vector3,
			_mat_dark_cave_crag, false
		)

	# Natural drooping cave-mouth moss vines (`洞口与岩缝自然垂蔓`) catching golden sky-slit rays & red lantern light!
	var vine_anchors := [
		[Vector3(-0.62, 12.15, 2.05), 2.25, 0.14],
		[Vector3(0.54, 12.25, 1.55), 1.95, -0.12],
		[Vector3(-0.48, 12.05, 0.65), 1.75, 0.10],
		[Vector3(0.58, 11.95, -0.25), 2.05, -0.15],
		[Vector3(-0.54, 11.85, -1.35), 1.65, 0.08],
		[Vector3(0.52, 11.90, -2.35), 1.80, -0.11],
	]
	for va in vine_anchors:
		_spawn_hanging_cave_vine(cave_root, va[0] as Vector3, float(va[1]), float(va[2]))
	# Heavy overarching crag roof above `Y = 12.5m` (`4.5m` above `Y = 8.0m` floor!) ending cleanly at South cave portal `Z = -11.0m`
	for seg_r in range(8):
		var rz := 0.5 - float(seg_r) * 1.50
		var ceil_mi := MeshInstance3D.new()
		var cbx := BoxMesh.new()
		cbx.size = Vector3(9.5, 2.6, 2.0)
		ceil_mi.mesh = cbx
		ceil_mi.position = Vector3(0.0, 13.75 - (0.30 if seg_r < 3 else 0.0), rz)
		ceil_mi.rotation_degrees = Vector3(0.0, 0.0, sin(float(seg_r) * 1.9) * 3.5)
		ceil_mi.material_override = _mat_dark_cave_crag
		cave_root.add_child(ceil_mi)

	# C. Gourd-Belly Wide Stone Chamber (`葫芦颈石腔`, `Z = -4.6m .. -11.4m`, clear width `4.6m` so 180° camera orbit has 0 wall-clip!)
	for seg_g in range(5):
		var gz := -5.0 - float(seg_g) * 1.58
		for side in [-1.0, 1.0]:
			SVKitLoader.spawn_submesh(
				cave_root, "mod_cliff_boulder_cluster.glb", "Boulder_ShorePillar_C",
				Vector3(side * 3.45, 7.45, gz),
				Vector3(0.0, side * 38.0 + float(seg_g) * 29.0, side * 6.0),
				Vector3(1.30, 3.85, 1.30),
				_mat_dark_cave_crag, true
			)
			# Low rugged cave floor boulders lining the outer wall base (Ref C Panel 3 foreground rocks, strictly outside `|X| > 1.85m`!)
			if seg_g <= 2:
				SVKitLoader.spawn_submesh(
					cave_root, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
					Vector3(side * 2.35, 7.78, gz + 0.35),
					Vector3(0.0, float(seg_g) * 45.0, 0.0),
					Vector3(0.72, 0.50, 0.72),
					_mat_dark_cave_crag, false
				)

	# D. Blazing Golden-Ivory Sky-Slit Backdrop & Volumetric Light Beams:
	# 1) When looking INTO the rift (`Panel 2`, camera at `Z = +5.65` looking `-Z`), golden light pours out from inside the cleft (`Z = -1.6m`):
	rift_backlight = SpotLight3D.new()
	rift_backlight.light_color = Color("#FFEAB4")
	rift_backlight.light_energy = 8.5
	rift_backlight.spot_range = 10.5
	rift_backlight.spot_angle = 24.0
	rift_backlight.position = Vector3(0.0, 10.2, -1.6)
	rift_backlight.rotation_degrees = Vector3(-8.0, 180.0, 0.0) # Narrow golden beam pouring +Z strictly through the 1.1m entrance slit!
	cave_root.add_child(rift_backlight)

	# 2) When shooting REVERSE BACKLIT from inside the dim cave (`Shot A / Panel 3`, camera at `Z = -6.0` looking `+Z`!),
	#    a warm golden emissive sky-curtain at `Z = +4.6m` + rim omni at `Z = +1.8m` blazes through the `4.5m x 1.1m` V-slit!
	_rift_sky_backdrop = MeshInstance3D.new()
	var sky_q := QuadMesh.new()
	sky_q.size = Vector2(5.5, 7.5)
	_rift_sky_backdrop.mesh = sky_q
	_rift_sky_backdrop.position = Vector3(0.0, 10.4, 4.8)
	_rift_sky_backdrop.rotation_degrees.y = 180.0 # Faces -Z into the cave for Shot A!
	var sb_mat := StandardMaterial3D.new()
	sb_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sb_mat.albedo_color = Color("#FFF4D4")
	sb_mat.cull_mode = BaseMaterial3D.CULL_BACK # Invisible from +Z (Panel 2), blazing bright from -Z (Shot A / Panel 3)!
	_rift_sky_backdrop.material_override = sb_mat
	cave_root.add_child(_rift_sky_backdrop)

	rift_rim_omni = OmniLight3D.new()
	rift_rim_omni.light_color = Color("#FFE7B0")
	rift_rim_omni.light_energy = 4.2
	rift_rim_omni.omni_range = 8.5
	rift_rim_omni.position = Vector3(0.0, 9.8, 1.3)
	cave_root.add_child(rift_rim_omni)

	# Delicate volumetric sunbeam & emerald-jade mist ribbons at the rift threshold (Ref C Panel 2 & 3!)
	for b_z in [0.8, -0.6, -2.0]:
		var beam_mi := MeshInstance3D.new()
		var bq := QuadMesh.new()
		bq.size = Vector2(1.65, 4.6)
		beam_mi.mesh = bq
		beam_mi.position = Vector3(0.0, 10.1, b_z)
		beam_mi.material_override = _mat_rift_sunbeam
		beam_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		cave_root.add_child(beam_mi)

	var emerald_mist_mat := _mat_rift_sunbeam.duplicate() as ShaderMaterial
	emerald_mist_mat.set_shader_parameter("u_beam_col", Color(0.68, 0.88, 0.78, 0.22))
	for mx in [-1.4, 1.3]:
		var em := MeshInstance3D.new()
		var eq := QuadMesh.new()
		eq.size = Vector2(3.4, 1.45)
		em.mesh = eq
		em.position = Vector3(mx, 8.65, 1.9)
		em.material_override = emerald_mist_mat
		cave_root.add_child(em)


# ============================================================================
# 2. South Promontory Frame + True 3D Wang Ximeng `千里江山图` Blue-Green Summer Valley
# ============================================================================
func _build_south_promontory_and_qianli_summer_panorama() -> void:
	var vista := Node3D.new()
	vista.name = "Vol2_QianliJiangshan_SummerPanorama"
	add_child(vista)

	# A. Foreground South Cave Exit Cliff Frame (`Z = -14.5m .. -19.0m`, Ref C Panel 4 Left Frame `0%..16%`!):
	# Native `CliffSlab_Steep` (`6.0m` wide) at `scale.x = 1.25` (`half_W = 3.75m`) placed at `X = -7.85m`
	# so its inner right cliff face stops at `X = -4.10m`, NEVER blocking the traveler on the promontory (`X = -1.16m`)!
	SVKitLoader.spawn_submesh(
		vista, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(-7.85, 5.2, -15.4), Vector3(0.0, 14.0, -4.0), Vector3(1.25, 2.45, 1.25),
		_mat_dark_cave_crag, true
	)
	# Organic Sculpted Mossy Promontory Floor & Irregular Bluestone Cliff Rim + Grass Clusters (ZERO straight BoxMesh plank!):
	SVKitLoader.spawn_submesh(
		vista, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
		Vector3(-0.8, 1.8, -16.2), Vector3(0.0, 18.0, 0.0), Vector3(3.6, 4.6, 3.0),
		_mat_moss_promontory, false
	)
	var promontory_boulders := [
		# Inner walkable promontory terrace (`Z = -13.2 .. -16.8`) under traveler's boots (`Y_top ~ 7.42..7.48`)
		["Boulder_Flat_B", Vector3(-1.85, 6.72, -14.85), 12.0, Vector3(1.85, 0.88, 1.95), false],
		["Boulder_Flat_B", Vector3(0.45, 6.70, -14.95), -18.0, Vector3(1.95, 0.88, 1.95), false],
		["Boulder_Flat_B", Vector3(-1.35, 6.74, -16.35), -8.0, Vector3(1.75, 0.86, 1.65), false],
		["Boulder_Flat_B", Vector3(0.85, 6.72, -16.25), 24.0, Vector3(1.75, 0.85, 1.65), false],
		# Irregular craggy outer Song axe-cut bluestone & mossy cliff lip (`Z = -17.8 .. -19.2`, framing bottom 9~12% of Shot C!)
		["Boulder_Angular_A", Vector3(-3.95, 6.76, -18.30), -24.0, Vector3(1.55, 0.84, 1.45), true],
		["Boulder_Flat_B", Vector3(-2.62, 6.80, -18.58), 19.0, Vector3(1.55, 0.82, 1.48), false],
		["Boulder_Angular_A", Vector3(-1.32, 6.70, -18.86), 34.0, Vector3(1.42, 0.76, 1.42), true],
		["Boulder_Flat_B", Vector3(-0.08, 6.73, -18.94), -22.0, Vector3(1.56, 0.78, 1.46), false],
		["Boulder_Angular_A", Vector3(1.24, 6.68, -18.80), 28.0, Vector3(1.45, 0.75, 1.38), true],
		["Boulder_Flat_B", Vector3(2.48, 6.64, -18.54), -16.0, Vector3(1.48, 0.72, 1.36), false],
		["Boulder_Angular_A", Vector3(3.55, 6.54, -18.22), 41.0, Vector3(1.32, 0.68, 1.28), true],
	]
	for lr in promontory_boulders:
		var use_dark_crag: bool = bool(lr[4])
		SVKitLoader.spawn_submesh(
			vista, "mod_cliff_boulder_cluster.glb", String(lr[0]),
			lr[1] as Vector3, Vector3(0.0, float(lr[2]), 0.0), lr[3] as Vector3,
			_mat_dark_cave_crag if use_dark_crag else _mat_moss_promontory, false
		)
	# Fine Song malachite-ink cliff-edge grass tufts nestled organically along the craggy promontory rim (`Z = -18.1 .. -18.9`)!
	var grass_spots := [
		Vector3(-3.35, 7.40, -18.18), Vector3(-2.45, 7.42, -18.46), Vector3(-1.72, 7.38, -18.70),
		Vector3(-0.55, 7.39, -18.80), Vector3(0.18, 7.40, -18.84), Vector3(0.92, 7.37, -18.72),
		Vector3(1.68, 7.34, -18.60), Vector3(2.55, 7.28, -18.40), Vector3(3.25, 7.20, -18.14),
	]
	for gs_i in range(grass_spots.size()):
		var gp: Vector3 = grass_spots[gs_i]
		_spawn_cliff_grass_tuft(vista, gp, 0.84 + float(gs_i % 3) * 0.14)

	# Walkable stepped descent path (physics-only BoxMesh + organic boulders so zero straight plank!)
	_spawn_walkable_slab(vista, Vector3(-2.8, 7.42, -16.9), Vector3(-11.5, 0.35, -36.0), 3.0, _mat_moss_promontory, true)

	# Foreground Left Tall Bamboo Grove (`summer_bamboo_cluster.glb`) + Gnarled Cliff Pine (`spring_ancient_pine.glb`)
	SVKitLoader.spawn_whole_glb(
		vista, "summer_bamboo_cluster.glb",
		Vector3(-3.75, 7.35, -15.4), Vector3(0.0, 22.0, -3.0), Vector3(0.86, 1.24, 0.86), true
	)
	SVKitLoader.spawn_whole_glb(
		vista, "spring_ancient_pine.glb",
		Vector3(-5.15, 7.25, -18.8), Vector3(4.0, -24.0, -8.0), Vector3(0.92, 0.92, 0.92), true
	)
	# Foreground Top-Left Overarching Peach Tree WITH Gnarled Trunk Visibly Rooted Into Left Cliff Wall Inside Camera Frustum (`X = -2.88 -> -1.78`)!
	_spawn_left_cliff_peach_trunk(vista)
	_spawn_peach_blossom_bough(vista, Vector3(-1.82, 11.24, -15.55), Vector3(6.0, -8.0, -8.0), 0.86)
	_spawn_peach_blossom_bough(vista, Vector3(-2.02, 10.86, -15.56), Vector3(4.0, -12.0, -11.0), 0.66)

	# B. Mid-Ground Shimmering Emerald-Turquoise Lotus Lake (`Y = 0.0m`, `Z = -20m .. -155m`)
	var lake_bed := MeshInstance3D.new()
	var lb_box := BoxMesh.new()
	lb_box.size = Vector3(160.0, 2.0, 150.0)
	lake_bed.mesh = lb_box
	lake_bed.position = Vector3(4.0, -1.6, -86.0)
	lake_bed.material_override = SVMaterials.summer_malachite_ground()
	vista.add_child(lake_bed)

	var water_mi := MeshInstance3D.new()
	var w_pm := PlaneMesh.new()
	w_pm.size = Vector2(156.0, 146.0)
	w_pm.subdivide_width = 32
	w_pm.subdivide_depth = 32
	water_mi.mesh = w_pm
	water_mi.position = Vector3(4.0, 0.0, -86.0)
	water_mi.material_override = SVMaterials.water_mirror_mat(true)
	water_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vista.add_child(water_mi)

	# Abundant Blooming Lotus Clusters (`summer_lotus_cluster.glb`) across the turquoise lake foreground & right bay!
	var lotus_coords := [
		Vector3(5.5, 0.03, -29.0), Vector3(9.2, 0.03, -33.5), Vector3(13.0, 0.03, -31.0),
		Vector3(7.0, 0.03, -39.0), Vector3(11.8, 0.03, -42.0), Vector3(15.5, 0.03, -37.5),
		Vector3(2.2, 0.03, -46.0), Vector3(8.5, 0.03, -49.5), Vector3(-2.5, 0.03, -53.0),
		Vector3(12.5, 0.03, -57.0), Vector3(4.8, 0.03, -63.0), Vector3(-4.5, 0.03, -66.0),
	]
	for idx_l in range(lotus_coords.size()):
		var lc: Vector3 = lotus_coords[idx_l]
		SVKitLoader.spawn_whole_glb(
			vista, "summer_lotus_cluster.glb",
			lc, Vector3(0.0, float(idx_l) * 43.0, 0.0), Vector3(2.35, 2.2, 2.35), true
		)

	# C. Single-Arch Northern Song Stone Bridge (`ArchBridge_Song` native `9.1m x 3.8m`) spanning the central lake narrows!
	SVKitLoader.spawn_submesh(
		vista, "mod_huizhou_wall_bridge_kit.glb", "ArchBridge_Song",
		Vector3(1.6, -0.20, -56.0), Vector3(0.0, 8.0, 0.0), Vector3(1.55, 1.45, 1.55),
		SVMaterials.bluestone_whitebox(), true
	)
	# Bridge abutment islets & flanking bridge-head pavilions (matching Ref C Panel 4!)
	for b_isl in [Vector3(-6.8, -0.3, -56.5), Vector3(10.2, -0.3, -55.5)]:
		SVKitLoader.spawn_submesh(
			vista, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
			b_isl, Vector3(0.0, b_isl.x * 4.0, 0.0), Vector3(1.05, 0.22, 0.95),
			_mat_qianli_peak, false
		)
	SVKitLoader.spawn_whole_glb(
		vista, "pavilion.glb",
		Vector3(-5.8, 0.28, -56.0), Vector3(0.0, 28.0, 0.0), Vector3(0.72, 0.72, 0.72), true
	)
	SVKitLoader.spawn_whole_glb(
		vista, "pavilion.glb",
		Vector3(10.8, 0.55, -59.5), Vector3(0.0, -24.0, 0.0), Vector3(0.78, 0.84, 0.78), true
	)

	# D. Right-Shore Waterside Pavilion Complex (`summer_water_pavilion.glb` native `10.26m` tall -> `scale 0.64`),
	#    Zigzag Rain Corridors, Peach Trees & 24m White-Silk Waterfall!
	SVKitLoader.spawn_submesh(
		vista, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(22.5, -0.4, -52.0), Vector3(0.0, -35.0, 0.0), Vector3(1.95, 0.26, 1.65),
		_mat_qianli_peak, true
	)
	SVKitLoader.spawn_whole_glb(
		vista, "summer_water_pavilion.glb",
		Vector3(21.8, 0.10, -49.5), Vector3(0.0, -34.0, 0.0), Vector3(0.62, 0.62, 0.62), true
	)
	for c_i in range(3):
		SVKitLoader.spawn_whole_glb(
			vista, "summer_rain_corridor.glb",
			Vector3(24.0 + float(c_i) * 2.8, 0.10, -53.5 - float(c_i % 2) * 2.2),
			Vector3(0.0, -25.0 + float(c_i) * 22.0, 0.0), Vector3(0.66, 0.66, 0.66), true
		)
	_spawn_peach_blossom_bough(vista, Vector3(19.2, 1.2, -45.0), Vector3(0.0, 145.0, 12.0), 1.25)
	SVKitLoader.spawn_whole_glb(
		vista, "mod_pine_cards.glb",
		Vector3(26.5, 0.4, -47.5), Vector3(0.0, -45.0, 0.0), Vector3(1.12, 1.18, 1.12), true
	)

	# Right-Center Waterfall Broad-Shouldered Cliff (`vol2_qianli_broad_peaks.glb`) + 24m Animated White-Silk Waterfall
	# positioned in the open lake vista (`X = 16.4, Z = -68.5`) so its plunge-pool mist & concentric ripples are 100% unobstructed!
	SVKitLoader.spawn_submesh(
		vista, "vol2_qianli_broad_peaks.glb", "Qianli_RollingRange_Left",
		Vector3(20.5, -0.6, -72.5), Vector3(0.0, -38.0, 0.0), Vector3(0.95, 1.62, 1.05),
		_mat_qianli_peak, false
	)
	var wf_mi := MeshInstance3D.new()
	wf_mi.name = "Vol2WhiteSilkWaterfall24m"
	var wf_q := QuadMesh.new()
	wf_q.size = Vector2(4.2, 22.6)
	wf_mi.mesh = wf_q
	wf_mi.position = Vector3(16.2, 10.6, -68.2)
	wf_mi.rotation_degrees = Vector3(7.0, -18.0, 0.0)
	wf_mi.material_override = _mat_waterfall_silk
	wf_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vista.add_child(wf_mi)

	# Billowing soft-edged white water-vapor puffs + rising mist particles + expanding concentric lake ripples at waterfall plunge pool!
	_spawn_waterfall_plunge_mist_and_ripples(vista, Vector3(15.8, 0.04, -66.0))

	# E. Broad-Shouldered, Rounded, Undulating Wang Ximeng `千里江山图` Blue-Green Mountain Ranges (`宽肩圆厚、峰峦叠翠`, ZERO pointy pillars!)
	var broad_peak_specs := [
		# Left-mid Broad Rolling Blue-Green River Range (`Qianli_RollingRange_Left` native `38m x 14.5m x 18m`)
		["Qianli_RollingRange_Left", Vector3(-24.0, -0.8, -86.0), 14.0, Vector3(1.38, 1.62, 1.45), false],
		["Qianli_GrandMassif_Main", Vector3(-48.0, -0.8, -76.0), -22.0, Vector3(1.15, 1.42, 1.25), false],
		# Right-grand Broad-Shouldered Azurite Main Massif crowning behind the Waterfall (`Qianli_GrandMassif_Main` native `34m x 18.5m x 20m`)
		["Qianli_GrandMassif_Main", Vector3(36.5, -0.8, -94.0), -18.0, Vector3(1.62, 1.88, 1.55), false],
		["Qianli_RollingRange_Left", Vector3(54.0, -0.8, -76.0), -46.0, Vector3(1.18, 1.48, 1.25), false],
		# Far misty sweeping horizon mountain ridges (`Qianli_DistantRidge_Soft` native `46m x 12m x 16m`, leaving ~36% silk-gold sky saddle!)
		["Qianli_DistantRidge_Soft", Vector3(3.0, -1.0, -142.0), 6.0, Vector3(1.48, 1.52, 1.35), true],
		["Qianli_GrandMassif_Main", Vector3(28.0, -1.0, -156.0), -15.0, Vector3(1.55, 1.62, 1.40), true],
		["Qianli_DistantRidge_Soft", Vector3(-44.0, -1.0, -144.0), 24.0, Vector3(1.42, 1.58, 1.35), true],
	]
	for ps in broad_peak_specs:
		SVKitLoader.spawn_submesh(
			vista,
			"vol2_qianli_broad_peaks.glb",
			String(ps[0]),
			ps[1] as Vector3,
			Vector3(0.0, float(ps[2]), 0.0),
			ps[3] as Vector3,
			_mat_qianli_far_peak if bool(ps[4]) else _mat_qianli_peak,
			false
		)

	# Drifting golden-white Song valley cloud ribbons around peak waists (`Y = 2.4m & 6.8m`)
	for c_pos in [Vector3(2.0, 1.8, -84.0), Vector3(14.0, 5.2, -112.0)]:
		var cm := MeshInstance3D.new()
		var cpm := PlaneMesh.new()
		cpm.size = Vector2(135.0, 54.0)
		cpm.subdivide_width = 24
		cpm.subdivide_depth = 24
		cm.mesh = cpm
		cm.position = c_pos
		cm.material_override = SVMaterials.cloud_sea_mat(0.68)
		cm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		vista.add_child(cm)


func _spawn_left_cliff_peach_trunk(parent: Node3D) -> void:
	# Gnarled Northern Song dark-ink peach tree trunk & rocky cliff crag hugging the upper-left margin (`X_left_frustum = -2.33m` at `Z = -15.6m`)!
	SVKitLoader.spawn_submesh(
		parent, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
		Vector3(-2.96, 10.35, -15.72), Vector3(14.0, 26.0, -18.0), Vector3(0.86, 1.55, 0.86),
		_mat_dark_cave_crag, false
	)
	var bark_mat := StandardMaterial3D.new()
	bark_mat.albedo_color = Color("#312722")
	bark_mat.roughness = 0.92
	var trunk_segs := [
		[Vector3(-2.46, 10.22, -15.62), Vector3(-2.18, 10.66, -15.59), 0.088, 0.068],
		[Vector3(-2.20, 10.64, -15.59), Vector3(-1.98, 10.98, -15.57), 0.068, 0.052],
		[Vector3(-2.00, 10.96, -15.57), Vector3(-1.80, 11.25, -15.55), 0.052, 0.036],
		[Vector3(-2.16, 10.70, -15.58), Vector3(-2.00, 10.87, -15.56), 0.045, 0.030],
	]
	for ts in trunk_segs:
		var p0: Vector3 = ts[0]
		var p1: Vector3 = ts[1]
		var mi := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.bottom_radius = float(ts[2])
		cyl.top_radius = float(ts[3])
		cyl.height = p0.distance_to(p1) + 0.03
		mi.mesh = cyl
		parent.add_child(mi)
		mi.look_at_from_position((p0 + p1) * 0.5, p1, Vector3.UP)
		mi.rotate_object_local(Vector3.RIGHT, PI * 0.5)
		mi.material_override = bark_mat


func _spawn_cliff_grass_tuft(parent: Node3D, pos: Vector3, scl: float = 1.0) -> void:
	var holder := Node3D.new()
	holder.position = pos
	holder.scale = Vector3.ONE * scl
	parent.add_child(holder)

	var g_mat := StandardMaterial3D.new()
	g_mat.albedo_color = Color("#375F46")
	g_mat.roughness = 0.86
	g_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	var blade := PrismMesh.new()
	blade.size = Vector3(0.036, 0.27, 0.014)
	for b_i in range(9):
		var ang := float(b_i) * 0.72 + pos.x * 1.9
		var mi := MeshInstance3D.new()
		mi.mesh = blade
		mi.position = Vector3(cos(ang) * 0.11, 0.10, sin(ang) * 0.09)
		mi.rotation_degrees = Vector3(sin(ang) * 28.0, rad_to_deg(ang), cos(ang) * 26.0)
		mi.material_override = g_mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		holder.add_child(mi)


func _spawn_peach_blossom_bough(parent: Node3D, pos: Vector3, rot_deg: Vector3, scl: float) -> void:
	var holder := Node3D.new()
	holder.position = pos
	holder.rotation_degrees = rot_deg
	holder.scale = Vector3.ONE * scl
	parent.add_child(holder)

	var twig_mat := StandardMaterial3D.new()
	twig_mat.albedo_color = Color("#312722")
	twig_mat.roughness = 0.92

	# Graceful gnarled calligraphy peach branch & crooked fine twigs (`holder.to_global` exact world transforms!)
	var segs := [
		[Vector3(0.0, 0.0, 0.0), Vector3(0.46, -0.05, -0.04), 0.036],
		[Vector3(0.44, -0.05, -0.04), Vector3(0.92, -0.17, -0.09), 0.028],
		[Vector3(0.90, -0.16, -0.09), Vector3(1.42, -0.28, -0.02), 0.021],
		[Vector3(1.40, -0.27, -0.02), Vector3(1.88, -0.44, 0.06), 0.015],
		[Vector3(1.86, -0.43, 0.06), Vector3(2.24, -0.52, 0.11), 0.010],
		# Upper crooked fork
		[Vector3(0.76, -0.13, -0.08), Vector3(1.18, 0.03, -0.18), 0.019],
		[Vector3(1.16, 0.03, -0.18), Vector3(1.62, 0.15, -0.28), 0.013],
		[Vector3(1.60, 0.15, -0.28), Vector3(1.94, 0.20, -0.34), 0.009],
		# Delicate side spurs
		[Vector3(0.48, -0.06, -0.04), Vector3(0.78, 0.11, -0.12), 0.014],
		[Vector3(1.32, -0.25, -0.03), Vector3(1.64, -0.14, -0.14), 0.012],
	]
	for sg in segs:
		var p0: Vector3 = sg[0]
		var p1: Vector3 = sg[1]
		var b_mi := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = float(sg[2]) * 0.68
		cyl.bottom_radius = float(sg[2])
		cyl.height = p0.distance_to(p1) + 0.018
		b_mi.mesh = cyl
		holder.add_child(b_mi)
		b_mi.look_at_from_position(holder.to_global((p0 + p1) * 0.5), holder.to_global(p1), Vector3.UP)
		b_mi.rotate_object_local(Vector3.RIGHT, PI * 0.5)
		b_mi.material_override = twig_mat

	# Abundant 5-petal Song peach-blossom clusters blooming directly along the tapered twigs!
	var blossom_pts := [
		Vector3(0.46, -0.04, -0.04), Vector3(0.76, 0.11, -0.12), Vector3(0.92, -0.16, -0.09),
		Vector3(1.18, -0.22, -0.05), Vector3(1.42, -0.28, -0.02), Vector3(1.64, -0.14, -0.14),
		Vector3(1.66, -0.36, 0.02), Vector3(1.88, -0.44, 0.06), Vector3(2.08, -0.48, 0.09),
		Vector3(2.24, -0.52, 0.11), Vector3(1.02, -0.03, -0.14), Vector3(1.22, 0.04, -0.19),
		Vector3(1.46, 0.11, -0.24), Vector3(1.66, 0.16, -0.29), Vector3(1.92, 0.20, -0.34),
	]
	var petal_disc := CylinderMesh.new()
	petal_disc.top_radius = 0.035
	petal_disc.bottom_radius = 0.035
	petal_disc.height = 0.007
	petal_disc.radial_segments = 8
	for idx_p in range(blossom_pts.size()):
		var b_center: Vector3 = blossom_pts[idx_p]
		for pet_i in range(5):
			var ang := float(pet_i) * TAU / 5.0 + float(idx_p) * 0.7
			var fl := MeshInstance3D.new()
			fl.mesh = petal_disc
			fl.position = b_center + Vector3(cos(ang) * 0.028, sin(ang) * 0.024, sin(ang * 2.0) * 0.012)
			fl.rotation_degrees = Vector3(68.0 + sin(ang) * 18.0, rad_to_deg(ang), 14.0)
			fl.material_override = _mat_peach_blossom
			fl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			holder.add_child(fl)


func _spawn_hanging_cave_vine(parent: Node3D, top_pos: Vector3, length_m: float, curve_x: float) -> void:
	var holder := Node3D.new()
	holder.position = top_pos
	parent.add_child(holder)

	var vine_mat := StandardMaterial3D.new()
	vine_mat.albedo_color = Color("#1F2E24")
	vine_mat.roughness = 0.88

	var leaf_mat := StandardMaterial3D.new()
	leaf_mat.albedo_color = Color("#3A5B45")
	leaf_mat.roughness = 0.78

	var n_seg := 6
	var prev_pt := Vector3.ZERO
	var leaf_mesh := BoxMesh.new()
	leaf_mesh.size = Vector3(0.085, 0.012, 0.036)
	for i in range(1, n_seg + 1):
		var u := float(i) / float(n_seg)
		var cur_pt := Vector3(
			sin(u * PI) * curve_x + sin(u * 5.2 + top_pos.z) * 0.04,
			-u * length_m,
			sin(u * 3.4) * 0.05
		)
		var seg_mi := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = lerpf(0.018, 0.007, u)
		cyl.bottom_radius = lerpf(0.016, 0.005, u)
		cyl.height = prev_pt.distance_to(cur_pt) + 0.01
		seg_mi.mesh = cyl
		seg_mi.position = (prev_pt + cur_pt) * 0.5
		seg_mi.material_override = vine_mat
		seg_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		holder.add_child(seg_mi)

		# Small damp moss-vine leaves along lower hanging tendril
		for side in [-1.0, 1.0]:
			if (i + int(side > 0.0)) % 2 == 0:
				var lf := MeshInstance3D.new()
				lf.mesh = leaf_mesh
				lf.position = cur_pt + Vector3(side * 0.042, 0.02, 0.0)
				lf.rotation_degrees = Vector3(18.0, side * 38.0 + float(i) * 25.0, side * -28.0)
				lf.material_override = leaf_mat
				lf.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				holder.add_child(lf)
		prev_pt = cur_pt


func _spawn_waterfall_plunge_mist_and_ripples(parent: Node3D, pool_center: Vector3) -> void:
	# 1. Expanding Concentric Water-Wave Ripples & Frothy Plunge Core on the Lotus Lake surface!
	var rip_sh := Shader.new()
	rip_sh.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;
void fragment() {
	vec2 p = (UV - vec2(0.5)) * 2.0;
	float r = length(p);
	if (r > 1.0) discard;
	float foam_core = exp(-r * r * 14.0) * 0.82;
	float waves = pow(0.5 + 0.5 * sin(r * 24.0 - TIME * 3.2 + sin(atan(p.y, p.x) * 5.0) * 0.35), 4.0);
	float ring_env = smoothstep(0.06, 0.24, r) * (1.0 - smoothstep(0.52, 0.98, r));
	float alpha = clamp(foam_core + waves * ring_env * 0.58, 0.0, 0.90);
	vec3 col = mix(vec3(0.76, 0.90, 0.88), vec3(0.98, 0.99, 0.97), clamp(foam_core * 1.3 + waves * 0.5, 0.0, 1.0));
	ALBEDO = col;
	ALPHA = alpha;
}
"""
	var rip_mat := ShaderMaterial.new()
	rip_mat.shader = rip_sh
	var rip_mi := MeshInstance3D.new()
	rip_mi.name = "WaterfallConcentricRipples"
	var rip_pm := PlaneMesh.new()
	rip_pm.size = Vector2(22.0, 22.0)
	rip_mi.mesh = rip_pm
	rip_mi.position = pool_center + Vector3(0.0, 0.03, 0.0)
	rip_mi.material_override = rip_mat
	rip_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(rip_mi)

	# 2. Billowing Multi-Puff Soft-Edged White Water-Vapor Clouds + Rising Mist Spray Particles!
	var puff_sh := Shader.new()
	puff_sh.code = """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;
void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(
		INV_VIEW_MATRIX[0],
		INV_VIEW_MATRIX[1],
		INV_VIEW_MATRIX[2],
		MODEL_MATRIX[3]
	);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(
		vec4(length(MODEL_MATRIX[0].xyz), 0.0, 0.0, 0.0),
		vec4(0.0, length(MODEL_MATRIX[1].xyz), 0.0, 0.0),
		vec4(0.0, 0.0, length(MODEL_MATRIX[2].xyz), 0.0),
		vec4(0.0, 0.0, 0.0, 1.0)
	);
}
void fragment() {
	vec2 p = (UV - vec2(0.5)) * 2.0;
	float r = length(p);
	float swirl = 0.85 + 0.15 * sin(p.x * 5.0 + TIME * 1.4) * cos(p.y * 5.0 - TIME * 1.1);
	float a = exp(-r * r * 3.2) * smoothstep(1.0, 0.45, r) * swirl * 0.56;
	if (a < 0.01) discard;
	ALBEDO = mix(vec3(0.85, 0.93, 0.91), vec3(0.99, 0.99, 0.97), exp(-r * r * 2.0));
	ALPHA = a;
}
"""
	var puff_mat := ShaderMaterial.new()
	puff_mat.shader = puff_sh
	var puff_q := QuadMesh.new()
	puff_q.size = Vector2(1.0, 1.0)
	var puff_offsets := [
		[Vector3(0.0, 1.1, 0.4), Vector3(7.5, 4.6, 1.0)],
		[Vector3(-2.1, 0.85, 1.2), Vector3(6.2, 3.8, 1.0)],
		[Vector3(2.2, 0.95, 0.9), Vector3(6.4, 4.0, 1.0)],
		[Vector3(-0.8, 2.25, 0.2), Vector3(5.8, 4.4, 1.0)],
		[Vector3(1.4, 1.85, 1.6), Vector3(5.4, 3.6, 1.0)],
	]
	for po in puff_offsets:
		var pm := MeshInstance3D.new()
		pm.mesh = puff_q
		pm.position = pool_center + (po[0] as Vector3)
		pm.scale = po[1] as Vector3
		pm.material_override = puff_mat
		pm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		parent.add_child(pm)

	var spray := CPUParticles3D.new()
	spray.name = "WaterfallSprayVaporParticles"
	spray.position = pool_center + Vector3(0.0, 0.6, 0.6)
	spray.amount = 22
	spray.lifetime = 2.6
	spray.preprocess = 1.5
	var sp_q := QuadMesh.new()
	sp_q.size = Vector2(2.8, 2.4)
	sp_q.material = puff_mat
	spray.mesh = sp_q
	spray.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	spray.emission_box_extents = Vector3(2.6, 0.4, 1.8)
	spray.direction = Vector3(-0.2, 1.0, 0.35)
	spray.spread = 32.0
	spray.gravity = Vector3(0.0, 0.45, 0.0)
	spray.initial_velocity_min = 0.8
	spray.initial_velocity_max = 1.6
	spray.scale_amount_min = 0.75
	spray.scale_amount_max = 1.35
	parent.add_child(spray)


func _spawn_walkable_slab(parent: Node3D, p0: Vector3, p1: Vector3, width: float, mat: Material, hide_visual_box: bool = false) -> void:
	var diff := p1 - p0
	var len := diff.length()
	if len < 0.05:
		return
	var holder := Node3D.new()
	holder.position = (p0 + p1) * 0.5
	parent.add_child(holder)
	holder.look_at(p1, Vector3.UP)

	var bx := BoxMesh.new()
	bx.size = Vector3(width, 0.85, len + 0.35)
	if not hide_visual_box:
		var mi := MeshInstance3D.new()
		mi.mesh = bx
		mi.position = Vector3(0.0, -0.425, 0.0)
		mi.material_override = mat
		holder.add_child(mi)

	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	sb.position = Vector3(0.0, -0.425, 0.0)
	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = bx.size
	cs.shape = sh
	sb.add_child(cs)
	holder.add_child(sb)


# ============================================================================
# 3. v3.1 Ethereal Ink Traveler + Continuous `Path3D` Single-Take Camera
# ============================================================================
func _build_traveler_and_camera_path() -> void:
	traveler = TravelerController.new()
	traveler.name = "Traveler3D"
	traveler.position = Vector3(-0.32, 8.0, 2.35)
	add_child(traveler)
	traveler.set_has_lantern(true)
	traveler.set_has_spirit_bird(true)
	traveler.controls_enabled = false
	for lpart in ["SongPaperLantern_Frame", "SongPaperLantern_Paper", "BambooPole"]:
		var lmi := traveler.find_child(lpart, true, false) as GeometryInstance3D
		if lmi != null:
			lmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	main_cam = Camera3D.new()
	main_cam.name = "TaohuayuanCinemaCamera3D"
	main_cam.fov = 44.0
	main_cam.near = 0.12
	main_cam.far = 600.0
	main_cam.current = true
	add_child(main_cam)

	# Continuous 3D spline `Path3D` guaranteeing zero hard cuts & zero cave-wall clipping!
	camera_path_3d = Path3D.new()
	camera_path_3d.name = "ContinuousSingleTakeCameraPath3D"
	var c := Curve3D.new()
	# Keyframes mapped smoothly across progress `u in [0..1]`:
	# Shot A (cave reverse backlit) -> Shot B (4.2m gourd chamber 180° orbit via X=+1.35m) -> Shot C (South Crane-Up Reveal) -> Shot D (3rd-person settle)
	c.add_point(Vector3(0.16, 9.20, -5.55), Vector3.ZERO, Vector3(0.08, 0.02, -0.35))
	c.add_point(Vector3(0.32, 9.26, -6.35), Vector3(-0.10, 0.0, 0.35), Vector3(0.65, 0.05, -0.25))
	c.add_point(Vector3(1.38, 9.38, -7.25), Vector3(-0.35, 0.0, 0.65), Vector3(-0.35, 0.05, -0.75)) # Mid 180° orbit in 4.2m gourd chamber (0.8m wall clearance!)
	c.add_point(Vector3(-0.18, 9.52, -9.45), Vector3(0.45, 0.0, 0.55), Vector3(0.08, 0.14, -0.75)) # Locked behind traveler's back facing bright South exit!
	c.add_point(Vector3(0.22, 10.52, -12.15), Vector3(-0.15, -0.32, 0.65), Vector3(-0.22, -0.12, -0.35)) # Grand Crane-Up Reveal outside South portal framing traveler at 28% lower-left!
	c.add_point(Vector3(-0.95, 9.65, -11.95), Vector3(0.35, 0.25, 0.15), Vector3.ZERO) # Settle into 3rd-person hiking camera behind traveler at Z=-16.65!
	camera_path_3d.curve = c
	add_child(camera_path_3d)


func _build_ui_and_audio() -> void:
	ui_layer = CanvasLayer.new()
	ui_layer.name = "Vol2ClassicalOverlay"
	ui_layer.layer = 16
	add_child(ui_layer)

	# Soft dark-ink feathered vignette backing + crisp warm Xuan-ivory prompt (`确保在亮灰地面上一眼清晰可读`)!
	prompt_holder = Control.new()
	prompt_holder.position = Vector2(465.0, 620.0)
	prompt_holder.size = Vector2(350.0, 52.0)
	prompt_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_layer.add_child(prompt_holder)

	var vig_img := Image.create(176, 48, false, Image.FORMAT_RGBA8)
	for vy in range(48):
		var ny := (float(vy) - 23.5) / 23.5
		for vx in range(176):
			var nx := (float(vx) - 87.5) / 87.5
			var d2 := nx * nx * 1.05 + ny * ny * 1.35
			var va := exp(-d2 * 2.15) * smoothstep(1.0, 0.55, sqrt(maxf(d2, 0.0))) * 0.64
			vig_img.set_pixel(vx, vy, Color(0.06, 0.075, 0.085, clampf(va, 0.0, 1.0)))
	var vig_rect := TextureRect.new()
	vig_rect.texture = ImageTexture.create_from_image(vig_img)
	vig_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	vig_rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	prompt_holder.add_child(vig_rect)

	prompt_label = Label.new()
	prompt_label.text = "「[F] · 侧身入缝」"
	prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	prompt_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	prompt_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if callig_font != null:
		prompt_label.add_theme_font_override("font", callig_font)
	prompt_label.add_theme_font_size_override("font_size", 22)
	prompt_label.add_theme_color_override("font_color", Color(0.99, 0.96, 0.89, 0.98))
	prompt_label.add_theme_color_override("font_outline_color", Color(0.07, 0.09, 0.10, 0.94))
	prompt_label.add_theme_constant_override("outline_size", 5)
	prompt_label.add_theme_color_override("font_shadow_color", Color(0.04, 0.05, 0.06, 0.72))
	prompt_label.add_theme_constant_override("shadow_offset_x", 0)
	prompt_label.add_theme_constant_override("shadow_offset_y", 2)
	prompt_holder.add_child(prompt_label)

	# Top-right Volume 2 Cinnabar Seal & Vertical Inscription (`【卷二 · 盛夏青绿】`)
	vol2_seal_holder = Control.new()
	vol2_seal_holder.position = Vector2(1135.0, 36.0)
	vol2_seal_holder.size = Vector2(115.0, 290.0)
	vol2_seal_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vol2_seal_holder.modulate.a = 0.0
	vol2_seal_holder.visible = false
	ui_layer.add_child(vol2_seal_holder)

	vol2_seal_tex = TextureRect.new()
	vol2_seal_tex.texture = load("res://assets/ch1_2d/seal_vol2_summer.png") as Texture2D
	vol2_seal_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	vol2_seal_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	vol2_seal_tex.position = Vector2(24.0, 0.0)
	vol2_seal_tex.size = Vector2(62.0, 62.0)
	vol2_seal_holder.add_child(vol2_seal_tex)

	vol2_title_label = Label.new()
	vol2_title_label.text = "卷\n二\n·\n盛\n夏\n青\n绿"
	vol2_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vol2_title_label.position = Vector2(27.0, 72.0)
	vol2_title_label.size = Vector2(56.0, 210.0)
	if callig_font != null:
		vol2_title_label.add_theme_font_override("font", callig_font)
	vol2_title_label.add_theme_font_size_override("font_size", 23)
	vol2_title_label.add_theme_color_override("font_color", Color(0.14, 0.19, 0.21, 0.94))
	vol2_title_label.add_theme_constant_override("line_spacing", -1)
	vol2_seal_holder.add_child(vol2_title_label)

	sfx_chime = AudioStreamPlayer.new()
	sfx_chime.stream = load("res://assets/ch1_2d/audio_cc0/sfx_era_shift.wav") as AudioStream
	sfx_chime.bus = &"SFX"
	sfx_chime.volume_db = -8.5
	sfx_chime.max_polyphony = 4
	add_child(sfx_chime)

	sfx_puzzle_solve = AudioStreamPlayer.new()
	sfx_puzzle_solve.stream = load("res://assets/ch1_2d/audio_cc0/sfx_puzzle_solve.wav") as AudioStream
	sfx_puzzle_solve.bus = &"SFX"
	sfx_puzzle_solve.volume_db = -6.5
	sfx_puzzle_solve.max_polyphony = 4
	add_child(sfx_puzzle_solve)

	sfx_water_ambience = AudioStreamPlayer.new()
	sfx_water_ambience.stream = load("res://assets/ch1_2d/audio_cc0/sfx_shadow_dissolve.wav") as AudioStream
	sfx_water_ambience.bus = &"SFX"
	sfx_water_ambience.volume_db = -11.5
	sfx_water_ambience.max_polyphony = 4
	add_child(sfx_water_ambience)

	bgm_summer_guqin = AudioStreamPlayer.new()
	bgm_summer_guqin.name = "BGMVol2Shenxian"
	var bgm_st := load("res://assets/ch1_2d/audio_cc0/bgm_zone_14_shenxian.ogg") as AudioStreamOggVorbis
	if bgm_st != null:
		bgm_st.loop = true
		bgm_summer_guqin.stream = bgm_st
	bgm_summer_guqin.bus = &"BGM"
	bgm_summer_guqin.volume_db = 0.0
	add_child(bgm_summer_guqin)
	bgm_summer_guqin.play()


# ============================================================================
# 4. State Transitions: 0.8s 2D->3D Rift Unfold, 11.5s Single-Take Cutscene, Free 3D Roam
# ============================================================================
func _set_3d_bgm_equal_power_u(u: float) -> void:
	if bgm_summer_guqin == null:
		return
	var gain := sin(clampf(u, 0.0, 1.0) * PI * 0.5)
	bgm_summer_guqin.volume_db = linear_to_db(maxf(gain, 0.0001))


func enter_rift_reveal_from_2d(animate_unfold: bool = true, inherit_bgm_pos: float = -1.0) -> void:
	phase = "awaiting_rift_entry"
	cutscene_time = 0.0
	is_2d_flat_mode = false
	if vol2_seal_holder != null:
		vol2_seal_holder.visible = false
		vol2_seal_holder.modulate.a = 0.0
	if prompt_holder != null:
		prompt_holder.visible = true
	if prompt_label != null:
		prompt_label.visible = true
		prompt_label.text = "「[F] · 侧身入缝」"

	traveler.controls_enabled = false
	traveler.set_has_lantern(true)
	traveler.set_cave_squeeze_lantern_mode(false)
	traveler.set_has_spirit_bird(true)
	# Over-the-shoulder composition matching Reference Image C Panel 2!
	traveler.teleport_to(Vector3(-0.42, 8.0, 3.05), -14.0)
	traveler.force_pose("Idle", 0.2)
	var foot_disc := traveler.get_node_or_null("FootWetInkShadow") as Node3D
	if foot_disc != null:
		foot_disc.visible = true

	main_cam.current = true
	main_cam.fov = 47.0
	main_cam.global_transform = Transform3D.IDENTITY.translated(Vector3(-0.98, 9.58, 5.65)).looking_at(Vector3(0.08, 9.65, -1.6), Vector3.UP)
	main_cam.reset_physics_interpolation()

	if _bgm_unfold_tween != null and _bgm_unfold_tween.is_valid():
		_bgm_unfold_tween.kill()
	if bgm_summer_guqin != null and bgm_summer_guqin.stream != null:
		bgm_summer_guqin.stream_paused = false
		var stream_len := maxf(bgm_summer_guqin.stream.get_length(), 0.1)
		if inherit_bgm_pos >= 0.0:
			bgm_summer_guqin.play(fposmod(inherit_bgm_pos, stream_len))
		elif not bgm_summer_guqin.playing:
			bgm_summer_guqin.play()
		if animate_unfold and inherit_bgm_pos >= 0.0:
			_set_3d_bgm_equal_power_u(0.0)
			_bgm_unfold_tween = create_tween()
			_bgm_unfold_tween.tween_method(_set_3d_bgm_equal_power_u, 0.0, 1.0, 1.0)
		else:
			bgm_summer_guqin.volume_db = 0.0

	if _flat_tween != null and _flat_tween.is_valid():
		_flat_tween.kill()
	if animate_unfold:
		_set_flat_2d_amount(1.0)
		_flat_tween = create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
		_flat_tween.tween_method(_set_flat_2d_amount, 1.0, 0.0, 0.80)
	else:
		_set_flat_2d_amount(0.0)


func start_taohuayuan_single_take_cutscene() -> void:
	if phase == "playing_cutscene":
		return
	phase = "playing_cutscene"
	cutscene_time = 0.0
	_set_flat_2d_amount(0.0)
	if prompt_holder != null:
		prompt_holder.visible = false
	if prompt_label != null:
		prompt_label.visible = false
	traveler.controls_enabled = false
	traveler.set_cave_squeeze_lantern_mode(true)
	if sfx_chime != null:
		sfx_chime.play()
	seek_cutscene_time(0.0)


func seek_cutscene_time(t_sec: float) -> void:
	"""
	Deterministic continuous evaluation of the 11.5s single-take cutscene at any `t_sec in [0.0 .. 11.5]`!
	Used both by live `_physics_process(delta)` AND by `tools/verify_taohuayuan_twist.gd`!
	"""
	cutscene_time = clampf(t_sec, 0.0, CUTSCENE_TOTAL_DUR)
	var t := cutscene_time

	# 1. Traveler continuous motion from narrow 1.1m rift (`Z = +0.55`) -> gourd chamber (`Z = -4.8`) -> south cliff promontory (`Z = -16.65`)!
	var trav_pos: Vector3
	var trav_yaw_deg: float
	var is_walking := true
	if t <= 3.5:
		# Shot A (`0.0s .. 3.5s`): Squeezing sideways-forward into the narrow backlit 4.5m x 1.1m rock cleft!
		var u := smoothstep(0.0, 1.0, t / 3.5)
		trav_pos = Vector3(-0.08, 8.0, lerpf(0.65, -4.15, u))
		trav_yaw_deg = lerpf(24.0, 18.0, u) # Slight sideways shoulder-first squeeze holding red lantern forward!
	elif t <= 6.5:
		# Shot B (`3.5s .. 6.5s`): Striding smoothly through the 4.2m gourd chamber toward the brightening South exit!
		var u := (t - 3.5) / 3.0
		trav_pos = Vector3(lerpf(-0.08, -0.62, u), lerpf(8.0, 7.72, u), lerpf(-4.15, -12.4, u))
		trav_yaw_deg = lerpf(18.0, 4.0, smoothstep(0.0, 0.7, u))
	elif t <= 8.6:
		# Shot C1 (`6.5s .. 8.6s`): Emerging out of the South cave mouth onto the sunlit mossy-ochre cliff promontory!
		var u := smoothstep(0.0, 1.0, (t - 6.5) / 2.1)
		trav_pos = Vector3(lerpf(-0.62, -1.16, u), lerpf(7.72, 7.47, u), lerpf(-12.4, -16.65, u))
		trav_yaw_deg = lerpf(4.0, -12.0, u)
	else:
		# Shot C2 & D (`8.6s .. 11.5s`): Standing calmly on the foreground-left cliff promontory gazing across the vast Blue-Green Summer valley!
		trav_pos = Vector3(-1.16, 7.47, -16.65)
		trav_yaw_deg = -12.0
		is_walking = false

	traveler.global_position = trav_pos
	traveler.rotation_degrees.y = trav_yaw_deg
	traveler.force_pose("Walk" if is_walking else "Idle", fmod(t * 1.15, 1.2) if is_walking else 0.35)
	# Keep right-hand diagonal stick hidden during Shots A/B/C (`t < 10.5s`), restoring full lantern pole in Shot D / free roam!
	traveler.set_cave_squeeze_lantern_mode(t < 10.45)
	if traveler.lantern_light != null:
		var cave_boost := 1.0 - smoothstep(5.4, 7.2, t)
		traveler.lantern_light.light_color = Color("#FF461B").lerp(Color("#FF6A32"), 1.0 - cave_boost)
		traveler.lantern_light.light_energy = lerpf(2.8, 6.4, cave_boost)
	var foot_disc := traveler.get_node_or_null("FootWetInkShadow") as Node3D
	if foot_disc != null:
		foot_disc.visible = (t >= 6.4)

	# 2. Continuous zero-cut camera position, look-target & FOV along `camera_path_3d`!
	var curve := camera_path_3d.curve
	var total_len := curve.get_baked_length()
	var path_u := 0.0
	var look_target: Vector3
	var fov_val := 42.0

	if t <= 3.5:
		# Shot A (`0.0s .. 3.5s`, Ref C Panel 3): Reverse-backlit cave interior shot looking +Z at traveler & blazing sky-slit!
		var u := smoothstep(0.0, 1.0, t / 3.5)
		path_u = lerpf(0.0, 0.14, u)
		look_target = Vector3(0.02, 9.28, lerpf(0.35, -1.65, u))
		fov_val = 42.0
	elif t <= 6.5:
		# Shot B (`3.5s .. 6.5s`): 180° smooth gourd-chamber orbit around traveler's lantern side to over-the-shoulder follow!
		var u := smoothstep(0.0, 1.0, (t - 3.5) / 3.0)
		path_u = lerpf(0.14, 0.62, u)
		var early_look := trav_pos + Vector3(0.12, 1.28, 0.25)
		var south_exit_look := Vector3(-0.35, 8.95, -24.0)
		look_target = early_look.lerp(south_exit_look, smoothstep(0.28, 1.0, u))
		fov_val = lerpf(42.0, 38.0, u)
	elif t <= 10.5:
		# Shot C (`6.5s .. 10.5s`, Ref C Panel 4): Crane-Up Reveal (`FOV 38° -> 48.5°`) over Wang Ximeng `千里江山图` Blue-Green Summer Panorama!
		var u := smoothstep(0.0, 1.0, (t - 6.5) / 4.0)
		path_u = lerpf(0.62, 0.89, u)
		var vista_look := Vector3(4.9, 5.5, -68.0) # Frames traveler at ~28% lower-left + lotus lake + arch bridge + pavilions + waterfall + azurite peaks!
		look_target = Vector3(-0.55, 8.95, -24.0).lerp(vista_look, smoothstep(0.0, 0.72, u))
		fov_val = lerpf(38.0, 48.5, smoothstep(0.0, 0.82, (t - 6.5) / 4.0))
	else:
		# Shot D (`10.5s .. 11.5s`): Smooth settle into 3rd-person 3D hiking camera behind traveler!
		var u := smoothstep(0.0, 1.0, (t - 10.5) / 1.0)
		path_u = lerpf(0.89, 1.0, u)
		var hiking_look := trav_pos + Vector3(0.35, 1.15, -6.5)
		look_target = Vector3(4.9, 5.5, -68.0).lerp(hiking_look, u)
		fov_val = lerpf(48.5, 46.0, u)

	var cam_pos := curve.sample_baked(path_u * total_len, true)
	main_cam.fov = fov_val
	main_cam.global_transform = Transform3D.IDENTITY.translated(cam_pos).looking_at(look_target, Vector3.UP)
	if manual_cutscene_scrub or t <= 0.001:
		traveler.reset_physics_interpolation()
		main_cam.reset_physics_interpolation()

	# 3. `【卷二 · 盛夏青绿】` Cinnabar Seal fade-in during Shot C (`7.1s -> 10.4s`, full alpha at `t = 9.5s`!)
	if vol2_seal_holder != null:
		if t >= 7.0 and t <= 11.2:
			vol2_seal_holder.visible = true
			var fade_in := smoothstep(7.0, 8.1, t)
			var fade_out := 1.0 - smoothstep(10.2, 11.2, t)
			vol2_seal_holder.modulate.a = fade_in * fade_out
		else:
			vol2_seal_holder.visible = false
			vol2_seal_holder.modulate.a = 0.0

	if t >= CUTSCENE_TOTAL_DUR - 0.001 and phase == "playing_cutscene":
		_enter_free_roam_3d()


func _enter_free_roam_3d() -> void:
	phase = "free_roam_3d"
	traveler.set_cave_squeeze_lantern_mode(false)
	traveler.controls_enabled = true
	free_cam_yaw_deg = -8.0
	free_cam_pitch_deg = -11.5
	free_cam_dist = 5.4
	if prompt_holder != null:
		prompt_holder.visible = false
	if prompt_label != null:
		prompt_label.visible = false


func _set_flat_2d_amount(v: float) -> void:
	flat_2d_amount = clampf(v, 0.0, 1.0)
	RenderingServer.global_shader_parameter_set("u_flat_2d", flat_2d_amount)
	if world_env != null and world_env.environment != null:
		world_env.environment.volumetric_fog_enabled = (flat_2d_amount < 0.85)
		world_env.environment.fog_enabled = (flat_2d_amount < 0.92)


func toggle_manual_2d_3d_mode(instant: bool = false) -> void:
	is_2d_flat_mode = not is_2d_flat_mode
	traveler.is_2d_flat_mode = is_2d_flat_mode
	var target_v := 1.0 if is_2d_flat_mode else 0.0
	if _flat_tween != null and _flat_tween.is_valid():
		_flat_tween.kill()
	if instant:
		_set_flat_2d_amount(target_v)
	else:
		_flat_tween = create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN_OUT)
		_flat_tween.tween_method(_set_flat_2d_amount, flat_2d_amount, target_v, 0.55)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		match ke.keycode:
			KEY_1:
				request_return_to_ch1_section.emit(1)
				return
			KEY_2:
				request_return_to_ch1_section.emit(2)
				return
			KEY_3:
				request_return_to_ch1_section.emit(3)
				return
			KEY_4:
				request_return_to_ch1_section.emit(4)
				return
			KEY_5:
				request_replay_taohuayuan_2d.emit()
				return
			KEY_TAB:
				if phase == "free_roam_3d":
					toggle_manual_2d_3d_mode(false)
					return

	if phase == "free_roam_3d":
		if event is InputEventMouseButton:
			var mb := event as InputEventMouseButton
			if mb.button_index == MOUSE_BUTTON_RIGHT:
				_rmb_dragging = mb.pressed
		elif event is InputEventMouseMotion and _rmb_dragging:
			var mm := event as InputEventMouseMotion
			free_cam_yaw_deg -= mm.relative.x * 0.24
			free_cam_pitch_deg = clampf(free_cam_pitch_deg - mm.relative.y * 0.18, -42.0, 18.0)


func _physics_process(delta: float) -> void:
	_apply_sun_globals()

	if phase == "awaiting_rift_entry":
		var f_now := Input.is_key_pressed(KEY_F) or Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP)
		if f_now and not _interact_latch:
			start_taohuayuan_single_take_cutscene()
		_interact_latch = f_now
		return

	if phase == "playing_cutscene":
		if manual_cutscene_scrub:
			return
		var prev_t := cutscene_time
		seek_cutscene_time(cutscene_time + delta)
		if prev_t < 6.5 and cutscene_time >= 6.5:
			if sfx_puzzle_solve != null:
				sfx_puzzle_solve.play()
			if sfx_water_ambience != null:
				sfx_water_ambience.play()
		return

	if phase == "free_roam_3d":
		traveler.camera_yaw_ref = deg_to_rad(free_cam_yaw_deg)
		var focus := traveler.global_position + Vector3(0.0, 1.35, 0.0)
		var yaw_rad := deg_to_rad(free_cam_yaw_deg)
		var pitch_rad := deg_to_rad(free_cam_pitch_deg)
		var offset := Vector3(
			sin(yaw_rad) * cos(pitch_rad),
			-sin(pitch_rad),
			cos(yaw_rad) * cos(pitch_rad)
		) * free_cam_dist
		var desired_pos := focus + offset
		main_cam.global_position = main_cam.global_position.lerp(desired_pos, clampf(delta * 8.0, 0.0, 1.0))
		main_cam.look_at(focus + Vector3(0.0, 0.15, 0.0), Vector3.UP)
