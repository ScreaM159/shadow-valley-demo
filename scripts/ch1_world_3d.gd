class_name Ch1World3D
extends Node3D

signal lantern_picked_up()
signal summer_vista_entered(active: bool)
signal interaction_hint_changed(hint_text: String)

var world_env: WorldEnvironment
var sun_light: DirectionalLight3D
var traveler: TravelerController
var main_cam: Camera3D

# Dynamic environment & puzzle state
var sun_azimuth_deg: float = -34.0
var sun_elevation_deg: float = 37.0
var flat_2d_amount: float = 0.0
var is_2d_mode: bool = false
var lower_pavilion_lantern_node: Node3D
var lower_pavilion_lantern_light: OmniLight3D
var lower_lantern_taken: bool = false
var in_summer_overlook: bool = false

# Camera rig state
var cam_focus_pos: Vector3 = Vector3.ZERO
var cam_yaw_deg: float = 0.0
var cam_pitch_deg: float = -12.0
var cam_distance: float = 6.8
var cam_base_fov: float = 48.0
var manual_cam_override: bool = false
var _flat_tween: Tween
var _rmb_dragging: bool = false
var _user_yaw_offset: float = 0.0
var _user_pitch_offset: float = 0.0

# Key landmarks & puzzle nodes
var pickup_lantern_pos: Vector3 = Vector3(-6.0, 14.3, -94.0)
var bird_rescue_pos: Vector3 = Vector3(-4.2, 4.1, -41.5)
var trapped_bird_prop: Node3D
var summer_vista_root: Node3D

func _ready() -> void:
	_build_environment_and_sun()
	_build_monumental_main_peaks_and_cloud_sea()
	_build_region_1_1_bamboo_gorge_and_stream()
	_build_region_1_2_cliff_courtyard()
	_build_region_1_3_semicircular_cliff_plank()
	_build_region_1_4_summit_pool_cave_and_summer_vista()
	_build_traveler_and_camera()
	_apply_sun_angles()

func get_portal_camera_transform() -> Transform3D:
	var eye := Vector3(0.0, 2.35, 16.2)
	var target := Vector3(-1.2, 7.2, -45.0)
	var xf := Transform3D.IDENTITY
	xf.origin = eye
	xf = xf.looking_at(target, Vector3.UP)
	return xf

# ============================================================================
# 1. Vulkan Forward+ Environment: 4096 CSM Sun, Volumetric Fog & 35%+ Sky Whitespace
# ============================================================================

func _build_environment_and_sun() -> void:
	world_env = WorldEnvironment.new()
	world_env.name = "WorldEnvironment"
	var env := Environment.new()

	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("#EDE9DF")
	sky_mat.sky_horizon_color = Color("#F5F2EA")
	sky_mat.ground_horizon_color = Color("#E8E4DA")
	sky_mat.ground_bottom_color = Color("#D6D3C9")
	sky_mat.sky_curve = 0.12
	sky_mat.sun_angle_max = 18.0
	sky_mat.sun_curve = 0.18

	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky

	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#E2DFD7")
	env.ambient_light_energy = 0.72

	# AgX / ACES gentle Northern Song filmic tonemap
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.02
	env.ssao_enabled = true
	env.ssao_radius = 1.35
	env.ssao_intensity = 1.15

	# Crisp Distance & Volumetric Mountain Mist (airy 35%~42% sky & cloud-sea whitespace!)
	env.fog_enabled = true
	env.fog_light_color = Color("#F1EDE3")
	env.fog_density = 0.0010
	env.fog_sky_affect = 0.12
	env.fog_height = 14.0
	env.fog_height_density = 0.015

	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0028
	env.volumetric_fog_albedo = Color("#F4F0E6")
	env.volumetric_fog_emission = Color("#EAE6DC")
	env.volumetric_fog_emission_energy = 0.16
	env.volumetric_fog_anisotropy = 0.55
	env.volumetric_fog_length = 240.0

	env.glow_enabled = true
	env.glow_intensity = 0.35
	env.glow_bloom = 0.08

	world_env.environment = env
	add_child(world_env)

	sun_light = DirectionalLight3D.new()
	sun_light.name = "NorthernSongSunLight"
	sun_light.light_color = Color("#FFF9EE")
	sun_light.light_energy = 1.32
	sun_light.shadow_enabled = true
	sun_light.shadow_blur = 1.35
	sun_light.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun_light.directional_shadow_max_distance = 280.0
	add_child(sun_light)

func _apply_sun_angles() -> void:
	if sun_light == null:
		return
	sun_light.rotation_degrees = Vector3(-sun_elevation_deg, sun_azimuth_deg, 0.0)
	var sun_dir := sun_light.global_transform.basis.z.normalized()
	RenderingServer.global_shader_parameter_set("u_sun_dir", sun_dir)

# ============================================================================
# 2. The ONLY 2 Towering Main Peaks (82m Cloud Summit & 55m Solitary Peak) + 3D Cloud Sea
#    Leaves 35%~42% Wide-Open Valley Saddle Whitespace ("山坳刻意留出 30%~40% 天光云海留白")!
# ============================================================================

func _build_monumental_main_peaks_and_cloud_sea() -> void:
	var peaks_root := Node3D.new()
	peaks_root.name = "MonumentalMainPeaksAndCloudSea"
	add_child(peaks_root)

	# MAIN PEAK #1: 82m Cloud-Summit Main Peak (`Y = 6m -> 88m`, net 82m!) towering at `(X = -24m, Z = -212m)` beside the 15m cave pass!
	SVKitLoader.spawn_submesh(
		peaks_root, "mod_song_peak_monolith.glb", "SongPeak_Monolith",
		Vector3(-24.0, 6.0, -212.0), Vector3(0.0, 18.0, 0.0), Vector3(6.8, 6.82, 6.2),
		SVMaterials.peak_beacon_whitebox(), false
	)
	# Asymmetric flanking shoulders buttressing the 82m Main Peak (leaving right sky X=+8..+95 completely open!)
	SVKitLoader.spawn_submesh(
		peaks_root, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(-46.0, 8.0, -216.0), Vector3(0.0, -28.0, 0.0), Vector3(4.2, 5.4, 3.8),
		SVMaterials.peak_beacon_whitebox(), false
	)
	SVKitLoader.spawn_submesh(
		peaks_root, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(10.0, 10.0, -214.0), Vector3(0.0, 35.0, 0.0), Vector3(2.8, 4.1, 2.8),
		SVMaterials.peak_beacon_whitebox(), false
	)

	# MAIN PEAK #2: 55m Razor-Cut Solitary Cliff Peak (`Y = 14m -> 69m`, net 55m!) at `(X = +46.0m, Z = -148.0m)`
	# Region 1-3's 120m semicircular cliff plank road wraps tightly around its sheer outer cliff face!
	SVKitLoader.spawn_submesh(
		peaks_root, "mod_song_peak_monolith.glb", "SongPeak_Monolith",
		Vector3(46.0, 14.0, -148.0), Vector3(0.0, -42.0, 0.0), Vector3(4.65, 4.58, 4.65),
		SVMaterials.cliff_whitebox(), true
	)
	# Sheer vertical axe-cut cliff slabs reinforcing the 55m Solitary Peak perimeter (`R ~ 24m`)
	for i in range(8):
		var ang := deg_to_rad(-15.0 + float(i) * 32.0)
		var sx := 46.0 - cos(ang) * 20.5
		var sz := -148.0 + sin(ang) * 20.5
		SVKitLoader.spawn_submesh(
			peaks_root, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
			Vector3(sx, 12.0 + float(i) * 1.6, sz),
			Vector3(0.0, rad_to_deg(ang) + 90.0, 0.0),
			Vector3(2.8, 5.8, 2.5),
			SVMaterials.cliff_whitebox(), true
		)

	# Layered 3D Billowing Sea of Clouds ("翻涌 3D 体积云海") filling the deep abyss below Y = 11m & Y = 17m
	_spawn_cloud_sea_sheet(peaks_root, Vector3(10.0, 9.5, -135.0), Vector2(360.0, 320.0), 0.88)
	_spawn_cloud_sea_sheet(peaks_root, Vector3(25.0, 16.2, -155.0), Vector2(320.0, 260.0), 0.62)

func _spawn_cloud_sea_sheet(parent: Node3D, pos: Vector3, sz: Vector2, op: float) -> void:
	var mi := MeshInstance3D.new()
	mi.name = "VolumetricCloudSeaLayer"
	var pm := PlaneMesh.new()
	pm.size = sz
	pm.subdivide_width = 48
	pm.subdivide_depth = 48
	mi.mesh = pm
	mi.position = pos
	mi.material_override = SVMaterials.cloud_sea_mat(op)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)

# ============================================================================
# 3. Region `1-1`：幽谷竹径与溪涧林道 (`Y: 0m -> 10m`, winding `-Z` ~110m, `Z = +16m -> -72m`)
# ============================================================================

func _build_region_1_1_bamboo_gorge_and_stream() -> void:
	var r11 := Node3D.new()
	r11.name = "Region_1_1_BambooGorge"
	add_child(r11)

	# A. 3D Ancient Mountain Gate Arch at Z = +16m (seen through 1-0 SubViewport and behind player upon entry)
	_spawn_stone_gate_3d(r11, Vector3(0.0, 0.0, 16.5), 0.0, 1.0)

	# B. Narrow Bamboo Gorge Floor & Stepped Bluestone Path (`Z = +17m -> -28m`, `Y = 0.0m -> 3.8m`, width `3.4m`)
	_spawn_walkable_ramp(r11, Vector3(0.0, 0.0, 17.0), Vector3(0.0, 3.8, -28.0), 5.2, SVMaterials.terrain_ground_whitebox())
	for i in range(18):
		var t := float(i) / 17.0
		var pz := lerpf(15.0, -27.5, t)
		var py := lerpf(0.0, 3.8, t)
		var px := sin(t * PI * 2.0) * 0.65
		var step_name := "Step_WideSlab_A" if (i % 2 == 0) else "Step_LandingFlat_D"
		SVKitLoader.spawn_submesh(
			r11, "mod_bluestone_step_kit.glb", step_name,
			Vector3(px, py - 0.05, pz), Vector3(0.0, sin(t * 5.0) * 8.0, 0.0), Vector3(1.55, 1.15, 1.85),
			SVMaterials.bluestone_whitebox(), false
		)

	# Towering 18~25m Bluestone Bamboo Cliffs flanking the narrow canyon (`Z = +16m -> -26m`)
	for i in range(7):
		var cz := 14.0 - float(i) * 6.6
		var cy := float(i) * 0.55
		# Left gorge cliff (19~24m high)
		SVKitLoader.spawn_submesh(
			r11, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
			Vector3(-9.2 - float(i % 2) * 1.4, cy - 0.5, cz),
			Vector3(0.0, 78.0 + float(i) * 11.0, 0.0),
			Vector3(1.65, 2.55 + float(i % 3) * 0.25, 1.75),
			SVMaterials.cliff_whitebox(), true
		)
		# Right gorge cliff (18~23m high)
		SVKitLoader.spawn_submesh(
			r11, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
			Vector3(9.4 + float(i % 2) * 1.3, cy - 0.5, cz),
			Vector3(0.0, -82.0 - float(i) * 9.0, 0.0),
			Vector3(1.60, 2.35 + float((i + 1) % 3) * 0.24, 1.70),
			SVMaterials.cliff_whitebox(), true
		)
		# Swaying tall Bamboo Groves (`11~14m` tall!) framing the narrow gorge sky slit
		SVKitLoader.spawn_whole_glb(
			r11, "summer_bamboo_cluster.glb",
			Vector3(-4.4 - float(i % 2) * 0.8, cy, cz - 1.2),
			Vector3(0.0, float(i) * 47.0, 4.0), Vector3(1.85, 2.15, 1.85), false
		)
		SVKitLoader.spawn_whole_glb(
			r11, "summer_bamboo_cluster.glb",
			Vector3(4.5 + float((i + 1) % 2) * 0.8, cy, cz - 2.0),
			Vector3(0.0, float(i) * -53.0, -4.0), Vector3(1.85, 2.10, 1.85), false
		)

	# C. `45m × 45m` Open Stream Valley Glade (`Z = -28m -> -73m`, `X = -22m .. +23m`, `Y = 3.8m -> 7.6m`)
	# South Glade Floor (`Z = -28m -> -57m`, before the 10m Rushing Mountain Stream!)
	_spawn_walkable_ramp(r11, Vector3(0.0, 3.8, -28.0), Vector3(-1.5, 4.4, -36.0), 22.0, SVMaterials.terrain_ground_whitebox())
	# Rustic Creek Timber Footbridge (`溪边木桥`, `3.2m` wide × `6.0m` long at `Z = -38.5m`)
	_spawn_walkable_ramp(r11, Vector3(-1.5, 4.4, -35.8), Vector3(-1.5, 4.7, -41.8), 3.4, SVMaterials.timber_plank_whitebox())
	SVKitLoader.spawn_whole_glb(
		r11, "winter_cliff_plank_way.glb",
		Vector3(-1.5, 2.3, -38.8), Vector3(0.0, 90.0, 0.0), Vector3(1.02, 0.9, 1.32),
		false, "snow"
	)
	# Small bubbling tributary creek under the timber footbridge
	_spawn_water_plane(r11, Vector3(0.0, 3.75, -38.8), Vector2(36.0, 4.8), false)

	# Mid Glade & Hidden 3D Boulder Bypass (`Z = -41.5m -> -58.0m`, `Y = 4.7m -> 5.6m`)
	_spawn_walkable_ramp(r11, Vector3(-1.5, 4.7, -41.5), Vector3(-2.0, 5.6, -58.0), 24.0, SVMaterials.terrain_ground_whitebox())

	# Fallen Dead Tree + Trapped Spirit Bird Point (`倒伏枯树受困灵鸟点` at `X = -4.5, Y = 4.8, Z = -43.5`)
	var fallen_trunk := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.34
	cyl.bottom_radius = 0.52
	cyl.height = 6.2
	fallen_trunk.mesh = cyl
	fallen_trunk.position = Vector3(-5.2, 5.25, -43.5)
	fallen_trunk.rotation_degrees = Vector3(12.0, 28.0, 82.0)
	fallen_trunk.material_override = SVMaterials.tree_bark_whitebox()
	r11.add_child(fallen_trunk)

	trapped_bird_prop = Node3D.new()
	trapped_bird_prop.position = bird_rescue_pos + Vector3(0.0, 0.95, 0.0)
	var b_mesh := MeshInstance3D.new()
	var bp := PrismMesh.new()
	bp.size = Vector3(0.24, 0.18, 0.48)
	b_mesh.mesh = bp
	b_mesh.material_override = SVMaterials.screen_wall_plaster()
	trapped_bird_prop.add_child(b_mesh)
	r11.add_child(trapped_bird_prop)

	# MASSIVE BLUESTONE BOULDER (`2D 彻底堵路 / 3D 背面留有 3.0m 窄暗道的巨型青岩` at `X = +0.8, Y = 5.0, Z = -51.0`)
	# Blocks X = -3.6 .. +6.8 (`10.4m` wide × `6.4m` tall!), while leaving a clean `3.2m` hidden cliffside alley at `X = -5.6m`!
	SVKitLoader.spawn_submesh(
		r11, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
		Vector3(1.4, 4.9, -51.0), Vector3(0.0, 16.0, 0.0), Vector3(5.6, 5.4, 4.8),
		SVMaterials.cliff_whitebox(), true
	)
	# Outer left cliff wall framing the 3.2m hidden 3D alley (`X = -9.6m`)
	SVKitLoader.spawn_submesh(
		r11, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(-10.8, 4.6, -51.0), Vector3(0.0, 88.0, 0.0), Vector3(2.2, 2.8, 1.8),
		SVMaterials.cliff_whitebox(), true
	)

	# D. `10m` Wide Rushing Mountain Stream (`Z = -58.0m .. -68.0m`) + Far-Cliff Ancient Shadow Pine (`13m` tall!)
	_spawn_water_plane(r11, Vector3(0.0, 4.85, -63.0), Vector2(46.0, 10.5), false)
	# Opposite North Bank (`Z = -68.0m -> -82.0m`, ascending `Y = 6.2m -> 11.5m` into Region 1-2!)
	_spawn_walkable_ramp(r11, Vector3(-2.0, 6.0, -68.0), Vector3(-6.0, 12.8, -86.0), 9.5, SVMaterials.terrain_ground_whitebox())
	# Also add stepped bluestone bridge/ford stones + 2D Flattened Far-Pine Shadow Bridge across the 10m Stream!
	_spawn_2d_shadow_bridge(
		r11, "Stream1_1_ShadowBridge",
		Vector3(-2.5, 5.65, -57.6), Vector3(-2.5, 6.10, -68.4), 3.4
	)
	# Far-cliff Slender Ancient Pine (`高 13m 核心投影古松`, crown span `15m`!) perched at `(X = +5.8, Y = 6.6, Z = -69.5)`
	SVKitLoader.spawn_whole_glb(
		r11, "mod_pine_cards.glb",
		Vector3(5.8, 6.5, -69.5), Vector3(0.0, -25.0, 0.0), Vector3(2.45, 2.85, 2.45), false
	)
	# Framing glade side pines & boulders (organic asymmetric clusters, leaving center `-Z` vista to 82m Main Peak wide open!)
	SVKitLoader.spawn_whole_glb(
		r11, "stage1_1_shadow_pine.glb",
		Vector3(-14.5, 4.5, -36.5), Vector3(0.0, 42.0, 0.0), Vector3(2.4, 2.9, 2.4), false
	)
	SVKitLoader.spawn_submesh(
		r11, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(17.5, 4.2, -45.0), Vector3(0.0, -68.0, 0.0), Vector3(2.8, 3.2, 2.2),
		SVMaterials.cliff_whitebox(), true
	)

# ============================================================================
# 4. Region `1-2`：半山崖庭与古灯低亭 (`Y: 10m -> 24m`, `65m × 65m` Two-Tier Courtyard)
#    Lower Tier (`Y = 12.8m`): Cliff Alcove Low Pavilion (6.5m) + Lone Glowing Cinnabar Palace Lantern!
#    Upper Tier (`Y = 20.6m`): Bluestone Terrace + 7.5m Pavilion + 18m×10m Song Screen Wall + 14m Incomplete Pine!
# ============================================================================

func _build_region_1_2_cliff_courtyard() -> void:
	var r12 := Node3D.new()
	r12.name = "Region_1_2_CliffCourtyard"
	add_child(r12)

	# A. LOWER TIER (`Y = 12.8m`, `X = -15m .. +4m, Z = -84m .. -101m`):
	# Heavy Stepped Bluestone Foundation Platform (`厚重青石台基、台阶与护栏`) jutting from the cliff belly
	_spawn_architectural_plinth(r12, Vector3(-6.0, 12.8, -93.0), Vector3(16.0, 3.6, 15.0), true)

	# Dramatic overhanging cliff alcove rock shelter behind/left of the Lower Pavilion
	SVKitLoader.spawn_submesh(
		r12, "mod_cliff_slab_steep.glb", "CliffSlab_Steep",
		Vector3(-15.5, 11.0, -94.5), Vector3(0.0, 62.0, -8.0), Vector3(2.8, 3.4, 2.6),
		SVMaterials.cliff_whitebox(), true
	)

	# Lower Cliff Alcove Pavilion (`高 6.5m，宽 5.4m`!) on dedicated 0.8m raised carved stone dais
	_spawn_architectural_plinth(r12, Vector3(-6.0, 13.5, -94.0), Vector3(6.8, 0.8, 6.8), false)
	SVKitLoader.spawn_whole_glb(
		r12, "pavilion.glb",
		Vector3(-6.0, 13.5, -94.0), Vector3(0.0, 18.0, 0.0), Vector3(1.32, 1.48, 1.32), false
	)

	# THE LONE GLOWING HEXAGONAL CINNABAR PALACE LANTERN (`全卷第一盏六角朱砂宫灯`,唯一暖红视觉牵引!)
	lower_pavilion_lantern_node = SVKitLoader.spawn_whole_glb(
		r12, "palace_lantern.glb",
		Vector3(-6.0, 16.55, -94.0), Vector3.ZERO, Vector3(2.35, 2.35, 2.35), false
	)
	if lower_pavilion_lantern_node != null:
		_apply_cinnabar_palace_lantern_mats(lower_pavilion_lantern_node)
	lower_pavilion_lantern_light = OmniLight3D.new()
	lower_pavilion_lantern_light.name = "LowerPavilionCinnabarBeacon"
	lower_pavilion_lantern_light.light_color = Color("#FF5B28")
	lower_pavilion_lantern_light.light_energy = 4.2
	lower_pavilion_lantern_light.omni_range = 15.5
	lower_pavilion_lantern_light.shadow_enabled = true
	lower_pavilion_lantern_light.position = Vector3(-6.0, 15.65, -94.0)
	r12.add_child(lower_pavilion_lantern_light)

	# Broken Bluestone Stairs + Walkable Rope-Ladder Ascent Channel connecting Lower Tier (`Y=12.8m`) -> Upper Tier (`Y=20.6m`)!
	_spawn_walkable_ramp(
		r12,
		Vector3(-12.5, 12.8, -95.0),
		Vector3(-18.5, 20.6, -104.5),
		3.2,
		SVMaterials.bluestone_whitebox()
	)
	for i in range(14):
		var t := float(i) / 13.0
		var sp := Vector3(-12.5, 12.8, -95.0).lerp(Vector3(-18.5, 20.6, -104.5), t)
		if i == 6 or i == 7:
			# Wooden rope-ladder rungs bridging the broken stone stair gap!
			var rung := MeshInstance3D.new()
			var bx := BoxMesh.new()
			bx.size = Vector3(2.6, 0.14, 0.42)
			rung.mesh = bx
			rung.position = sp + Vector3(0.0, 0.08, 0.0)
			rung.rotation_degrees.y = 32.0
			rung.material_override = SVMaterials.timber_plank_whitebox()
			r12.add_child(rung)
		else:
			SVKitLoader.spawn_submesh(
				r12, "mod_bluestone_step_kit.glb", "Step_WideSlab_A",
				sp - Vector3(0.0, 0.1, 0.0), Vector3(0.0, 32.0, 0.0), Vector3(1.45, 1.35, 1.4),
				SVMaterials.bluestone_whitebox(), false
			)

	# B. UPPER TIER (`Y = 20.6m`, `65m × 65m` Grand Terrace: `X = -28m .. +18m, Z = -102m .. -130m`)
	# Stepped Heavy Bluestone Retaining Terrace Platform (`厚重青石砌筑半山观景坪`, 4.6m exposed upper fascia so Upper Pavilion & 18m Screen Wall tower clearly above!)
	_spawn_architectural_plinth(r12, Vector3(-5.0, 20.6, -115.5), Vector3(44.0, 4.8, 27.0), true)

	# Upper Flying-Eave Stone Pavilion (`高 7.5m，宽 5.8m` + Thick 3-Step Bluestone Pedestal + Painting Desk & Pine-Soot Inkstone!)
	_spawn_architectural_plinth(r12, Vector3(-16.5, 21.8, -108.5), Vector3(8.2, 1.2, 8.2), true)
	SVKitLoader.spawn_whole_glb(
		r12, "pavilion.glb",
		Vector3(-16.5, 21.8, -108.5), Vector3(0.0, 28.0, 0.0), Vector3(1.42, 1.70, 1.42), false
	)
	# Ancient Painting Desk & Pine-Soot Inkstone (`古画案与松烟墨砚台`) inside Upper Pavilion
	var desk := MeshInstance3D.new()
	var dbox := BoxMesh.new()
	dbox.size = Vector3(1.85, 0.82, 0.88)
	desk.mesh = dbox
	desk.position = Vector3(-16.5, 22.21, -108.5)
	desk.rotation_degrees.y = 28.0
	desk.material_override = SVMaterials.timber_plank_whitebox()
	r12.add_child(desk)

	var inkstone := MeshInstance3D.new()
	var ibox := BoxMesh.new()
	ibox.size = Vector3(0.42, 0.10, 0.30)
	inkstone.mesh = ibox
	inkstone.position = Vector3(-16.5, 22.67, -108.5)
	inkstone.material_override = SVMaterials.dark_tile_whitebox()
	r12.add_child(inkstone)

	# GRAND `18.0m` WIDE × `10.0m` HIGH NORTHERN SONG WHITE-PLASTER DARK-TILE SCREEN WALL (`宽 18m × 高 10m 宋式白粉黛瓦巨幅照壁`) on 1.6m Rear Stone Dais!
	_spawn_architectural_plinth(r12, Vector3(-1.5, 22.2, -122.0), Vector3(21.0, 1.6, 5.2), false)
	_spawn_song_grand_screen_wall(r12, Vector3(-1.5, 22.2, -122.0), 18.0, 10.0)

	# `14.0m` TALL ANCIENT INCOMPLETE PINE (`照壁前 8m 处高 14m 苍劲残松，上半枝为虚线残笔白模标示`!) at `(X = -2.2, Y = 20.6, Z = -114.0)`
	_spawn_incomplete_14m_pine(r12, Vector3(-2.2, 20.6, -114.0))

	# `6.5m` Wooden Sliding-Rail Lantern Track & Stand (`6.5m 滑轨灯桩`) at `Z = -111.5m`
	var rail := MeshInstance3D.new()
	var rbox := BoxMesh.new()
	rbox.size = Vector3(6.5, 0.16, 0.42)
	rail.mesh = rbox
	rail.position = Vector3(-3.0, 20.68, -111.5)
	rail.material_override = SVMaterials.timber_plank_whitebox()
	r12.add_child(rail)
	SVKitLoader.spawn_whole_glb(
		r12, "spring_lantern_stand.glb",
		Vector3(-4.2, 20.6, -111.5), Vector3(0.0, 0.0, 0.0), Vector3(1.15, 1.15, 1.15), false
	)

	# Right High-Cliff Stone Exit Gate (`右侧高位悬崖石门` at `X = +14.5m, Y = 24.2m, Z = -121.5m`) + Bluestone Terrace Steps + 2D Screen-Wall Shadow Ramp!
	_spawn_architectural_plinth(r12, Vector3(14.5, 24.2, -121.5), Vector3(8.5, 3.6, 8.5), true)
	_spawn_walkable_ramp(r12, Vector3(6.5, 20.6, -118.5), Vector3(11.5, 24.2, -121.0), 3.4, SVMaterials.bluestone_whitebox())
	_spawn_2d_shadow_bridge(
		r12, "ScreenWall1_2_ShadowStair",
		Vector3(-1.5, 20.65, -120.5), Vector3(10.8, 24.25, -122.5), 3.2
	)
	_spawn_stone_gate_3d(r12, Vector3(16.2, 24.2, -122.5), -65.0, 0.92)

# ============================================================================
# 5. Region `1-3`：云海绝壁悬栈 (`Y: 24m -> 40m`, `~120m` Grand Semicircular Cliff Plank Road
#    curving around the `55m` Solitary Peak + `18m` Collapsed Cloud-Chasm + `28m`-Depth Dual Pines!)
# ============================================================================

func _build_region_1_3_semicircular_cliff_plank() -> void:
	var r13 := Node3D.new()
	r13.name = "Region_1_3_CliffPlankRoad"
	add_child(r13)

	# Center of the 55m Razor-Cut Solitary Peak is `(X = 46.0, Z = -148.0)`.
	# Sweep a clean outer-western cliff-hugging semicircle (`124° -> 244°`, radius = 31.0m):
	#   124° = South-West entry `(X = 28.7, Z = -122.3)` right next to 1-2 High-Cliff Gate
	#   180° = Outer West sheer precipice `(X = 15.0, Z = -148.0)` overlooking 40%+ open Sea of Clouds
	#   244° = North-West exit `(X = 32.4, Z = -175.9)` hugging the north cliff directly into 1-4 Summit Basin (ZERO sky-crossing beam!)
	var center := Vector2(46.0, -148.0)
	var radius := 31.0
	var total_steps := 22
	var ang_start := deg_to_rad(124.0)
	var ang_end := deg_to_rad(244.0)

	# Entry connector from 1-2 High-Cliff Stone Gate (16.2, 24.2, -122.5) onto arc start
	var first_pt := Vector3(center.x + cos(ang_start) * radius, 24.5, center.y + sin(ang_start) * radius)
	_spawn_walkable_ramp(r13, Vector3(16.2, 24.2, -122.5), first_pt, 3.4, SVMaterials.bluestone_whitebox())

	# Mid-arc `18m` Collapsed Cloud-Chasm spans segments `9, 10, 11` (`~18.0m` chord gap right along the dramatic outer west cliff!)
	var chasm_start_idx := 9
	var chasm_end_idx := 12
	var chasm_p0 := Vector3.ZERO
	var chasm_p1 := Vector3.ZERO

	for i in range(total_steps):
		var t0 := float(i) / float(total_steps)
		var t1 := float(i + 1) / float(total_steps)
		var a0 := lerpf(ang_start, ang_end, t0)
		var a1 := lerpf(ang_start, ang_end, t1)
		var y0 := lerpf(24.5, 40.6, t0)
		var y1 := lerpf(24.5, 40.6, t1)
		var p0 := Vector3(center.x + cos(a0) * radius, y0, center.y + sin(a0) * radius)
		var p1 := Vector3(center.x + cos(a1) * radius, y1, center.y + sin(a1) * radius)

		if i == chasm_start_idx:
			chasm_p0 = p0
			# Small solid cliff stone ledge right before the 18m abyss
			_spawn_architectural_plinth(r13, p0, Vector3(4.6, 2.4, 4.6), false)
		if i == chasm_end_idx:
			chasm_p1 = p0
			# Solid landing stone ledge on the far side of the 18m abyss
			_spawn_architectural_plinth(r13, p0, Vector3(4.8, 2.4, 4.8), false)

		if i >= chasm_start_idx and i < chasm_end_idx:
			# Collapsed 18m Cloud-Chasm! Only spawn jagged broken plank stubs at both edges, NO 3D bridge!
			continue

		# Solid 3.2m wide cantilevered timber cliff plank way + heavy under-beams (`实体宽 3.2m 木栈挑梁`)!
		_spawn_walkable_ramp(r13, p0, p1, 3.25, SVMaterials.timber_plank_whitebox())
		var mid := (p0 + p1) * 0.5
		var dir := (p1 - p0).normalized()
		var yaw_deg := rad_to_deg(atan2(dir.x, dir.z)) + 90.0
		SVKitLoader.spawn_whole_glb(
			r13, "winter_cliff_plank_way.glb",
			mid - Vector3(0.0, 2.15, 0.0),
			Vector3(0.0, yaw_deg, 0.0),
			Vector3(0.95, 1.05, 1.32),
			false, "snow"
		)

	# THE SIGNATURE `28m`-DEPTH DUAL-PINE PARALLAX PUZZLE AT THE `18m` CLOUD-CHASM!
	# 1. Foreground Dwarf Cliff Pine (`前景矮松`, `Z = 近`, right beside `chasm_p0` cliff corner, `H = 9.8m`)
	SVKitLoader.spawn_whole_glb(
		r13, "stage1_1_shadow_pine.glb",
		chasm_p0 + Vector3(-2.6, -1.2, -1.8),
		Vector3(0.0, -35.0, 8.0),
		Vector3(2.2, 2.45, 2.2), false
	)
	# Cliff lantern hook stand right beside `chasm_p0`
	SVKitLoader.spawn_whole_glb(
		r13, "spring_lantern_stand.glb",
		chasm_p0 + Vector3(-1.2, 0.0, 1.1),
		Vector3(0.0, 65.0, 0.0),
		Vector3(1.1, 1.1, 1.1), false
	)

	# 2. Background Giant Crag Pine (`后景巨松`, `Z = 远` — `28.0m` deeper across the sea of clouds on an isolated rock spire, `H = 14.8m`!)
	var far_crag_pos := ((chasm_p0 + chasm_p1) * 0.5) + Vector3(-26.5, -4.2, -9.5) # exact ~28.1m radial/depth separation!
	SVKitLoader.spawn_submesh(
		r13, "mod_song_peak_monolith.glb", "SongPeak_Monolith",
		far_crag_pos - Vector3(0.0, 26.5, 0.0),
		Vector3(0.0, 25.0, 0.0),
		Vector3(2.4, 2.35, 2.4),
		SVMaterials.cliff_whitebox(), false
	)
	# Solid rock crown cap directly under the far pine roots so zero root tips float in air!
	SVKitLoader.spawn_submesh(
		r13, "mod_cliff_boulder_cluster.glb", "Boulder_FlatShelf_B",
		far_crag_pos - Vector3(-0.6, 2.3, 0.0),
		Vector3(0.0, 12.0, 0.0),
		Vector3(4.2, 3.2, 4.2),
		SVMaterials.cliff_whitebox(), false
	)
	SVKitLoader.spawn_whole_glb(
		r13, "mod_pine_cards.glb",
		far_crag_pos,
		Vector3(0.0, 15.0, -5.0),
		Vector3(2.65, 3.05, 2.65), false
	)

	# 3. 2D Flattened Dual-Pine Shadow Sky-Bridge across `chasm_p0 -> chasm_p1` (active on Layer 2 when `[Tab]` flattens Z-depth!)
	_spawn_2d_shadow_bridge(r13, "Chasm1_3_DualPineSkyBridge", chasm_p0, chasm_p1, 3.3)

	# Connector trail hugging the cliff shoulder from end of semicircular plank (`X=32.4, Z=-175.9`) into 1-4 Summit Basin (`X=4.5, Z=-181.0`) supported by cliff rocks below!
	var end_pt := Vector3(center.x + cos(ang_end) * radius, 40.6, center.y + sin(ang_end) * radius)
	_spawn_walkable_ramp(r13, end_pt, Vector3(4.5, 41.4, -181.0), 3.6, SVMaterials.bluestone_whitebox())
	SVKitLoader.spawn_submesh(
		r13, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(18.0, 10.0, -179.0), Vector3(0.0, 8.0, 0.0), Vector3(3.2, 3.9, 2.4),
		SVMaterials.cliff_whitebox(), true
	)

# ============================================================================
# 6. Region `1-4`：春溪幽潭与山巅云关 (`Y: 40m -> 48m`, `50m × 50m` Summit Basin +
#    `30m` Waterfall + Broken Stone Arch Mirror Pool + `15m` Dark Cave + South Wang Ximeng Summer Panorama!)
# ============================================================================

func _build_region_1_4_summit_pool_cave_and_summer_vista() -> void:
	var r14 := Node3D.new()
	r14.name = "Region_1_4_SummitAndSummerReveal"
	add_child(r14)

	# A. `50m × 50m` Summit Pool Basin (`X = -22m .. +6m, Z = -178m .. -212m, Y = 41.2m`) — anchored on solid 35m cliff massif (ZERO floating boxes!)
	SVKitLoader.spawn_submesh(
		r14, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(-6.0, 8.0, -190.0), Vector3(0.0, 12.0, 0.0), Vector3(3.2, 4.2, 3.6),
		SVMaterials.cliff_whitebox(), true
	)
	# South Pool Bank (`Z = -178m .. -186m, Y = 41.4m`, `X = -17m .. +6m` tucked cleanly beside Main Peak so 1-3's cloud-sea vista is 100% open!)
	_spawn_architectural_plinth(r14, Vector3(-5.5, 41.4, -182.0), Vector3(23.0, 4.5, 9.0), false)
	# S-Shaped Clear Mirror Summit Pool (`Y = 41.15m, Z = -185m .. -201m`)
	_spawn_water_plane(r14, Vector3(-5.5, 41.15, -193.0), Vector2(24.0, 16.0), false)
	# North Pool Bank & Grand Ascent Steps to Cloud-Pass Gate (`Z = -199m -> -209m, Y = 41.6m -> 48.0m`)
	_spawn_architectural_plinth(r14, Vector3(-5.0, 41.6, -201.5), Vector3(21.0, 5.2, 7.0), false)
	_spawn_walkable_ramp(r14, Vector3(-4.0, 41.6, -201.0), Vector3(-4.0, 48.0, -208.5), 4.6, SVMaterials.bluestone_whitebox())
	for i in range(14):
		var t := float(i) / 13.0
		var sp := Vector3(-4.0, 41.6, -201.0).lerp(Vector3(-4.0, 48.0, -208.5), t)
		SVKitLoader.spawn_submesh(
			r14, "mod_bluestone_step_kit.glb", "Step_WideSlab_A",
			sp - Vector3(0.0, 0.08, 0.0), Vector3.ZERO, Vector3(2.1, 1.4, 1.3),
			SVMaterials.bluestone_whitebox(), false
		)

	# `30m` High Summit Waterfall cascading down the sheer face of the 82m Main Peak (`X = -15.5, Y = 41.2 .. 71.5, Z = -198.5`)
	var wf := MeshInstance3D.new()
	wf.name = "SummitWaterfall30m"
	var wbox := BoxMesh.new()
	wbox.size = Vector3(3.6, 30.5, 0.6)
	wf.mesh = wbox
	wf.position = Vector3(-15.5, 56.2, -198.5)
	wf.rotation_degrees = Vector3(4.0, 22.0, 0.0)
	wf.material_override = SVMaterials.screen_wall_plaster()
	r14.add_child(wf)

	# Broken Ancient Stone Arch Bridge (`中段残缺古石拱桥`) + Complete Inverted Mirror Reflection Arch under the clear pool!
	# Bridge spans `Z = -185.5m -> -199.0m` at `X = -3.0m`: two broken stone abutment halves + inverted underwater reflection!
	SVKitLoader.spawn_submesh(
		r14, "mod_huizhou_wall_bridge_kit.glb", "ArchBridge_Song",
		Vector3(-3.0, 39.8, -187.2), Vector3(0.0, 90.0, 0.0), Vector3(0.75, 0.95, 1.65),
		SVMaterials.bluestone_whitebox(), true
	)
	SVKitLoader.spawn_submesh(
		r14, "mod_huizhou_wall_bridge_kit.glb", "ArchBridge_Song",
		Vector3(-3.0, 39.8, -198.8), Vector3(0.0, -90.0, 0.0), Vector3(0.75, 0.95, 1.65),
		SVMaterials.bluestone_whitebox(), true
	)
	# Inverted complete mirror reflection arch glowing beneath `Y = 41.15m` clear water!
	SVKitLoader.spawn_submesh(
		r14, "mod_huizhou_wall_bridge_kit.glb", "ArchBridge_Song",
		Vector3(-3.0, 41.05, -193.0), Vector3(180.0, 90.0, 0.0), Vector3(1.52, 0.88, 1.62),
		SVMaterials.shadow_bridge_mat(), false
	)
	# 2D Water-Reflection Solidified Arch Bridge (`[Tab]` `u_flat_2d -> 1.0` lifts reflection to carry traveler across!)
	_spawn_2d_shadow_bridge(
		r14, "Pool1_4_ReflectionArchBridge",
		Vector3(-3.0, 41.5, -185.2), Vector3(-3.0, 41.7, -199.5), 3.4
	)
	# Also provide a shallow wet stepping-stone ford on the east edge of the pool so 3D exploration can inspect every angle freely!
	for k in range(5):
		var fz := lerpf(-186.5, -198.5, float(k) / 4.0)
		SVKitLoader.spawn_submesh(
			r14, "mod_cliff_boulder_cluster.glb", "Boulder_FlatShelf_B",
			Vector3(5.5 + sin(float(k)) * 0.8, 40.55, fz), Vector3(0.0, float(k) * 35.0, 0.0), Vector3(1.55, 1.1, 1.55),
			SVMaterials.bluestone_whitebox(), true
		)

	# B. Monumental Summit Cloud-Pass Stone Gate (`山巅云关石门`, `Y = 48.0m, X = -4.0m, Z = -208.8m`)
	_spawn_architectural_plinth(r14, Vector3(-4.0, 48.0, -209.0), Vector3(12.0, 6.5, 4.5), true)
	_spawn_stone_gate_3d(r14, Vector3(-4.0, 48.0, -209.2), 0.0, 1.18)

	# C. `15m` DARK MOUNTAIN-PIERCING ROCK CAVE TUNNEL (`15m 幽暗穿山岩洞`, `Z = -209.5m -> -224.5m, Y = 48.0m -> 46.8m`)
	# Walkable cave floor ending right at a dramatic cliff overlook lip (`Z = -224.5m -> -227.2m`) so Lotus Lake & Water Pavilion appear directly below!
	_spawn_walkable_ramp(r14, Vector3(-4.0, 48.0, -209.2), Vector3(-4.0, 46.8, -225.0), 4.8, SVMaterials.cave_rock_dark())
	_spawn_walkable_ramp(r14, Vector3(-4.0, 46.8, -225.0), Vector3(-4.0, 46.4, -227.4), 6.2, SVMaterials.summer_malachite_ground())

	# Sculpted dark damp cave walls & rugged stone ceiling framing the bright South Exit archway!
	for seg in range(7):
		var cz := -210.5 - float(seg) * 2.2
		var cy := lerpf(48.0, 46.9, float(seg) / 6.0)
		# Left & right rough cave walls (`width = 4.6m` clear interior, `height = 4.8m` arched ceiling)
		for side in [-1.0, 1.0]:
			var cw := MeshInstance3D.new()
			var cbox := BoxMesh.new()
			cbox.size = Vector3(2.8, 5.6, 2.5)
			cw.mesh = cbox
			cw.position = Vector3(-4.0 + side * 3.65 + sin(float(seg) * 1.7) * 0.22, cy + 2.5, cz)
			cw.rotation_degrees = Vector3(0.0, side * 6.0, side * -5.0)
			cw.material_override = SVMaterials.cave_rock_dark()
			r14.add_child(cw)

			var sb := StaticBody3D.new()
			var cs := CollisionShape3D.new()
			var bs := BoxShape3D.new()
			bs.size = cbox.size
			cs.shape = bs
			sb.add_child(cs)
			cw.add_child(sb)

		# Rugged dark cave ceiling arch (casts true dark shadow inside the 15m tunnel so the red lantern glows dramatically!)
		var ceil_mi := MeshInstance3D.new()
		var ceil_box := BoxMesh.new()
		ceil_box.size = Vector3(10.5, 2.6, 2.5)
		ceil_mi.mesh = ceil_box
		ceil_mi.position = Vector3(-4.0, cy + 5.65 + (0.45 if seg == 6 else 0.0), cz)
		ceil_mi.rotation_degrees.z = sin(float(seg) * 2.1) * 4.0
		ceil_mi.material_override = SVMaterials.cave_rock_dark()
		r14.add_child(ceil_mi)

	# Natural Jagged Faceted Rock Arch Framing the South Cave Mouth (`Z = -224.2m`) — high arch crest leaves 36%+ open summer sky!
	for side in [-1.0, 1.0]:
		SVKitLoader.spawn_submesh(
			r14, "mod_cliff_boulder_cluster.glb", "Boulder_ShorePillar_C",
			Vector3(-4.0 + side * 3.3, 46.5, -224.3),
			Vector3(0.0, side * 35.0, side * -10.0),
			Vector3(1.85, 4.4, 2.0),
			SVMaterials.cave_rock_dark(), false
		)
	SVKitLoader.spawn_submesh(
		r14, "mod_cliff_boulder_cluster.glb", "Boulder_Angular_A",
		Vector3(-4.0, 53.2, -224.4),
		Vector3(14.0, 10.0, 180.0),
		Vector3(4.8, 1.6, 2.2),
		SVMaterials.cave_rock_dark(), false
	)

	# Warm golden summer sunlight pouring into the South Cave Mouth (`Z = -225.2m`)
	var south_sun_fill := OmniLight3D.new()
	south_sun_fill.light_color = Color("#FFF0C8")
	south_sun_fill.light_energy = 2.4
	south_sun_fill.omni_range = 14.0
	south_sun_fill.position = Vector3(-4.0, 50.2, -226.5)
	r14.add_child(south_sun_fill)

	# D. SOUTH-SLOPE WANG XIMENG (`王希孟《千里江山图》淡石青/石绿体积色阶`) VAST SUMMER BASIN VISTA (`Z = -232m -> -360m`, revealed upon entering 15m cave!)
	var summer := Node3D.new()
	summer.name = "Vol2_SummerAzuriteMalachiteVista"
	summer.visible = false
	summer_vista_root = summer
	r14.add_child(summer)

	# Shimmering Lotus Pond Basin tucked cleanly behind the 82m Main Peak (`X = -46m .. +28m`, `Z = -232m .. -355m`)
	var pond_floor := MeshInstance3D.new()
	var pf_box := BoxMesh.new()
	pf_box.size = Vector3(78.0, 4.0, 128.0)
	pond_floor.mesh = pf_box
	pond_floor.position = Vector3(-8.0, 19.5, -294.0)
	pond_floor.material_override = SVMaterials.summer_malachite_ground()
	summer.add_child(pond_floor)

	# Shimmering Jade-Azurite Lotus Lake (`碧波荷塘`, `Y = 22.2m`)
	_spawn_water_plane(summer, Vector3(-8.0, 22.2, -290.0), Vector2(74.0, 116.0), true)

	# Malachite Terraced Shorelines & Islets inside the Summer Basin
	for isl in [
		Vector3(-24.0, 21.6, -258.0),
		Vector3(18.0, 21.6, -266.0),
		Vector3(-6.0, 21.6, -284.0),
		Vector3(28.0, 21.8, -298.0),
		Vector3(-34.0, 21.8, -302.0)
	]:
		SVKitLoader.spawn_submesh(
			summer, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
			isl, Vector3(0.0, isl.x * 3.0, 0.0), Vector3(2.4, 0.45, 2.2),
			SVMaterials.summer_malachite_ground(), false
		)

	# Grand Summer Water Pavilion & Zigzag Rain Corridors (`曲折水廊与临水水榭`) across the Lotus Lake!
	SVKitLoader.spawn_whole_glb(
		summer, "summer_water_pavilion.glb",
		Vector3(-5.0, 22.1, -276.0), Vector3(0.0, 14.0, 0.0), Vector3(1.55, 1.55, 1.55), true
	)
	for c_idx in range(6):
		var cx := -22.0 + float(c_idx) * 7.2
		var cz := -266.0 - float(c_idx % 2) * 5.2
		var cyaw := 32.0 if (c_idx % 2 == 0) else -32.0
		SVKitLoader.spawn_whole_glb(
			summer, "summer_rain_corridor.glb",
			Vector3(cx, 22.1, cz), Vector3(0.0, cyaw, 0.0), Vector3(1.35, 1.35, 1.35), true
		)

	# Blooming Lotus Clusters (`碧波荷塘`) & Swaying Weeping Willows / Summer Bamboo along the south cliff & pond!
	for l_idx in range(14):
		var lx := -32.0 + float(l_idx % 7) * 10.5 + sin(float(l_idx)) * 2.5
		var lz := -252.0 - float(l_idx / 7) * 18.0 - cos(float(l_idx)) * 4.0
		SVKitLoader.spawn_whole_glb(
			summer, "summer_lotus_cluster.glb",
			Vector3(lx, 22.15, lz), Vector3(0.0, float(l_idx) * 41.0, 0.0), Vector3(2.6, 2.4, 2.6), true
		)
	for w_idx in range(5):
		var wx := -26.0 + float(w_idx) * 12.0
		SVKitLoader.spawn_whole_glb(
			summer, "mod_willow_cards.glb",
			Vector3(wx, 22.3, -256.0 - float(w_idx % 2) * 12.0),
			Vector3(0.0, float(w_idx) * 55.0, 0.0), Vector3(2.2, 2.3, 2.2), true
		)
	# Lush green bamboo flanking the South Promontory path just outside the cave!
	SVKitLoader.spawn_whole_glb(
		summer, "summer_bamboo_cluster.glb",
		Vector3(-9.2, 43.2, -227.8), Vector3(0.0, 25.0, 0.0), Vector3(1.6, 1.75, 1.6), true
	)
	SVKitLoader.spawn_whole_glb(
		summer, "summer_bamboo_cluster.glb",
		Vector3(1.4, 43.2, -228.0), Vector3(0.0, -35.0, 0.0), Vector3(1.6, 1.75, 1.6), true
	)

	# Layered Wang Ximeng Azurite & Malachite Distant Peaks (`千里江山图石青/石绿群峰`, leaving 38%+ open center-right sky whitespace!)
	SVKitLoader.spawn_submesh(
		summer, "mod_song_peak_monolith.glb", "SongPeak_Monolith",
		Vector3(-48.0, 20.0, -318.0), Vector3(0.0, 22.0, 0.0), Vector3(5.8, 5.2, 5.2),
		SVMaterials.summer_azurite_peak(), false
	)
	SVKitLoader.spawn_submesh(
		summer, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(-22.0, 20.0, -335.0), Vector3(0.0, -18.0, 0.0), Vector3(4.8, 4.4, 4.2),
		SVMaterials.summer_distant_gold_ridge(), false
	)
	SVKitLoader.spawn_submesh(
		summer, "mod_song_peak_monolith.glb", "SongPeak_Monolith",
		Vector3(44.0, 20.0, -328.0), Vector3(0.0, -34.0, 0.0), Vector3(5.4, 4.8, 5.0),
		SVMaterials.summer_azurite_peak(), false
	)
	SVKitLoader.spawn_submesh(
		summer, "mod_song_peak_shoulder.glb", "SongPeak_Shoulder",
		Vector3(18.0, 20.0, -352.0), Vector3(0.0, 28.0, 0.0), Vector3(4.6, 3.6, 4.0),
		SVMaterials.summer_distant_gold_ridge(), false
	)

# ============================================================================
# 7. Reusable Architectural Whitebox Builders (Zero Bare-Slope Ant Pavilions!)
# ============================================================================

func _spawn_walkable_ramp(parent: Node3D, p0: Vector3, p1: Vector3, width: float, mat: Material) -> MeshInstance3D:
	var diff := p1 - p0
	var len := diff.length()
	if len < 0.05:
		return null
	var mid := (p0 + p1) * 0.5
	var thickness := 0.90

	var holder := Node3D.new()
	holder.position = mid
	parent.add_child(holder)
	holder.look_at(p1, Vector3.UP)

	var mi := MeshInstance3D.new()
	var bx := BoxMesh.new()
	bx.size = Vector3(width, thickness, len + 0.35)
	mi.mesh = bx
	mi.position = Vector3(0.0, -thickness * 0.5, 0.0)
	mi.material_override = mat
	holder.add_child(mi)

	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = bx.size
	cs.shape = shape
	sb.add_child(cs)
	mi.add_child(sb)
	return mi

func _spawn_2d_shadow_bridge(parent: Node3D, bridge_name: String, p0: Vector3, p1: Vector3, width: float) -> Node3D:
	var diff := p1 - p0
	var len := diff.length()
	var holder := Node3D.new()
	holder.name = bridge_name
	holder.position = (p0 + p1) * 0.5
	parent.add_child(holder)
	holder.look_at(p1, Vector3.UP)

	var mi := MeshInstance3D.new()
	var bx := BoxMesh.new()
	bx.size = Vector3(width, 0.24, len + 0.5)
	mi.mesh = bx
	mi.position = Vector3(0.0, -0.12, 0.0)
	mi.material_override = SVMaterials.shadow_bridge_mat()
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	holder.add_child(mi)

	# Collision Layer 2: ONLY solid when player switches `[Tab]` into 2D Scroll Flattening Mode!
	var sb := StaticBody3D.new()
	sb.collision_layer = 2
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(width, 0.5, len + 0.6)
	cs.shape = shape
	sb.add_child(cs)
	mi.add_child(sb)
	return holder

func _spawn_architectural_plinth(parent: Node3D, top_center: Vector3, size: Vector3, with_balustrade: bool) -> Node3D:
	var holder := Node3D.new()
	holder.position = top_center
	parent.add_child(holder)

	var mi := MeshInstance3D.new()
	var bx := BoxMesh.new()
	bx.size = size
	mi.mesh = bx
	mi.position = Vector3(0.0, -size.y * 0.5, 0.0)
	mi.material_override = SVMaterials.bluestone_whitebox()
	holder.add_child(mi)

	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	cs.shape = shape
	sb.add_child(cs)
	mi.add_child(sb)

	if with_balustrade:
		# Carved Song bluestone perimeter curb & corner posts
		var curb_h := 0.26
		for edge in [
			Vector3(0.0, curb_h * 0.5, -size.z * 0.5 + 0.2),
			Vector3(0.0, curb_h * 0.5, size.z * 0.5 - 0.2)
		]:
			var rail := MeshInstance3D.new()
			var rbx := BoxMesh.new()
			rbx.size = Vector3(size.x - 0.4, curb_h, 0.28)
			rail.mesh = rbx
			rail.position = edge
			rail.material_override = SVMaterials.bluestone_whitebox()
			holder.add_child(rail)
	return holder

func _spawn_song_grand_screen_wall(parent: Node3D, base_center: Vector3, wall_w: float, wall_h: float) -> void:
	# Monumental 18.0m wide x 10.0m high Northern Song White-Plaster Dark-Tile Screen Wall (`宋式白粉黛瓦巨幅照壁`)!
	var wall := Node3D.new()
	wall.name = "GrandSongScreenWall_18x10m"
	wall.position = base_center
	parent.add_child(wall)

	# 1. Heavy 1.25m Stepped Bluestone Plinth Base
	var base_mi := MeshInstance3D.new()
	var base_bx := BoxMesh.new()
	base_bx.size = Vector3(wall_w + 1.2, 1.25, 1.9)
	base_mi.mesh = base_bx
	base_mi.position = Vector3(0.0, 0.625, 0.0)
	base_mi.material_override = SVMaterials.bluestone_whitebox()
	wall.add_child(base_mi)

	# 2. Clean 18m x 8.0m Raw-Xuan White-Plaster Wall Body (massive unbroken shadow-projection canvas!)
	var body_mi := MeshInstance3D.new()
	var body_bx := BoxMesh.new()
	body_bx.size = Vector3(wall_w, wall_h - 2.0, 1.25)
	body_mi.mesh = body_bx
	body_mi.position = Vector3(0.0, 1.25 + (wall_h - 2.0) * 0.5, 0.0)
	body_mi.material_override = SVMaterials.screen_wall_plaster()
	wall.add_child(body_mi)

	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(wall_w + 1.2, wall_h, 1.8)
	cs.shape = bs
	cs.position = Vector3(0.0, wall_h * 0.5, 0.0)
	sb.add_child(cs)
	wall.add_child(sb)

	# 3. Flanking Bluestone Pilaster Columns
	for side in [-1.0, 1.0]:
		var col_mi := MeshInstance3D.new()
		var col_bx := BoxMesh.new()
		col_bx.size = Vector3(0.95, wall_h - 0.8, 1.55)
		col_mi.mesh = col_bx
		col_mi.position = Vector3(side * (wall_w * 0.5), (wall_h - 0.8) * 0.5, 0.0)
		col_mi.material_override = SVMaterials.bluestone_whitebox()
		wall.add_child(col_mi)

	# 4. Sweeping Song Dark-Tile Roof Crest & Upturned Flying Eaves (`黛瓦压顶飞檐`, top at `Y = 10.0m`)
	var roof_mi := MeshInstance3D.new()
	var roof_prism := PrismMesh.new()
	roof_prism.size = Vector3(2.5, 1.15, wall_w + 2.6)
	roof_mi.mesh = roof_prism
	roof_mi.rotation_degrees.y = 90.0
	roof_mi.position = Vector3(0.0, wall_h - 0.35, 0.0)
	roof_mi.material_override = SVMaterials.dark_tile_whitebox()
	wall.add_child(roof_mi)

func _spawn_incomplete_14m_pine(parent: Node3D, base_pos: Vector3) -> void:
	# 14.0m Tall Ancient Incomplete Pine (`高 14m 苍劲残松，上半枝为虚线残笔白模标示`)!
	var holder := Node3D.new()
	holder.name = "IncompleteAncientPine_14m"
	holder.position = base_pos
	parent.add_child(holder)

	# Solid Lower Gnarled Trunk & Lower-Left Bough (`Y = 0 .. 8.2m`)
	SVKitLoader.spawn_whole_glb(
		holder, "stage1_1_shadow_pine.glb",
		Vector3(0.0, 0.0, 0.0), Vector3(0.0, 15.0, 0.0), Vector3(2.25, 2.15, 2.25), false
	)

	# Dashed Ghost Upper Trunk & Sweeping Right-Reaching Giant Bough (`Y = 6.5m .. 14.2m`, crown reach `15m`!)
	var ghost_upper := SVKitLoader.spawn_whole_glb(
		holder, "spring_ancient_pine.glb",
		Vector3(0.8, 5.6, 0.0), Vector3(0.0, -12.0, -6.0), Vector3(2.65, 2.10, 2.45), false
	)
	if ghost_upper != null:
		_force_material_recursive(ghost_upper, SVMaterials.dashed_ghost_pine_mat(), false)

func _force_material_recursive(n: Node, mat: Material, cast_sh: bool) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		mi.material_override = mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if cast_sh else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for c in n.get_children():
		_force_material_recursive(c, mat, cast_sh)

func _spawn_stone_gate_3d(parent: Node3D, pos: Vector3, yaw_deg: float, scl: float) -> Node3D:
	var gate := Node3D.new()
	gate.name = "AncientStoneGate3D"
	gate.position = pos
	gate.rotation_degrees.y = yaw_deg
	gate.scale = Vector3.ONE * scl
	parent.add_child(gate)

	# Two massive 6.8m carved bluestone pillars (4.4m clear doorway width so traveler + camera pass effortlessly)
	for side in [-1.0, 1.0]:
		var p_mi := MeshInstance3D.new()
		var p_bx := BoxMesh.new()
		p_bx.size = Vector3(1.25, 6.8, 1.35)
		p_mi.mesh = p_bx
		p_mi.position = Vector3(side * 2.85, 3.4, 0.0)
		p_mi.material_override = SVMaterials.bluestone_whitebox()
		gate.add_child(p_mi)

		var sb := StaticBody3D.new()
		sb.collision_layer = 1
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = p_bx.size
		cs.shape = bs
		sb.add_child(cs)
		p_mi.add_child(sb)

	# Heavy Carved Stone Lintel + Sweeping Double-Eave Dark-Tile Roof (`总高 ~9.6m`)
	var lintel := MeshInstance3D.new()
	var l_bx := BoxMesh.new()
	l_bx.size = Vector3(7.6, 1.05, 1.55)
	lintel.mesh = l_bx
	lintel.position = Vector3(0.0, 7.25, 0.0)
	lintel.material_override = SVMaterials.bluestone_whitebox()
	gate.add_child(lintel)

	var roof := MeshInstance3D.new()
	var r_pr := PrismMesh.new()
	r_pr.size = Vector3(2.8, 1.85, 9.2)
	roof.mesh = r_pr
	roof.rotation_degrees.y = 90.0
	roof.position = Vector3(0.0, 8.65, 0.0)
	roof.material_override = SVMaterials.dark_tile_whitebox()
	gate.add_child(roof)
	return gate

func _spawn_water_plane(parent: Node3D, pos: Vector3, sz: Vector2, is_summer: bool) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = sz
	pm.subdivide_width = 16
	pm.subdivide_depth = 16
	mi.mesh = pm
	mi.position = pos
	mi.material_override = SVMaterials.water_mirror_mat(is_summer)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi

func _apply_cinnabar_palace_lantern_mats(n: Node) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		var nm := mi.name.to_lower()
		if nm.contains("core") or nm.contains("tassel") or nm.contains("lattice"):
			mi.material_override = SVMaterials.lantern_part_mat(0)
		else:
			mi.material_override = SVMaterials.lantern_part_mat(1)
	for c in n.get_children():
		_apply_cinnabar_palace_lantern_mats(c)

# ============================================================================
# 8. Traveler Spawning, `[Tab]` 0.6s 2D↔3D Real-Time Flattening & Cinematic Hiking Camera
# ============================================================================

func _build_traveler_and_camera() -> void:
	traveler = TravelerController.new()
	traveler.name = "Traveler3D"
	traveler.position = Vector3(0.0, 0.15, 13.5)
	add_child(traveler)
	traveler.set_has_lantern(false) # 1-0 / 1-1 pure ink without lantern!
	traveler.set_collision_mask_value(1, true)
	traveler.set_collision_mask_value(2, false)

	main_cam = Camera3D.new()
	main_cam.name = "MainWorldCamera3D"
	main_cam.fov = 48.0
	main_cam.near = 0.15
	main_cam.far = 750.0
	main_cam.current = true
	add_child(main_cam)

	cam_focus_pos = traveler.global_position + Vector3(0.0, 1.35, 0.0)
	_update_camera_immediate()

func set_active_3d_mode(enabled: bool) -> void:
	if traveler != null:
		traveler.controls_enabled = enabled
	if main_cam != null:
		main_cam.current = enabled

func toggle_flat_2d_mode(force_target: int = -1, instant: bool = false) -> void:
	var target_2d: bool = (not is_2d_mode) if force_target < 0 else (force_target == 1)
	is_2d_mode = target_2d
	if traveler != null:
		traveler.is_2d_flat_mode = is_2d_mode
		traveler.set_collision_mask_value(2, is_2d_mode)

	var target_val := 1.0 if is_2d_mode else 0.0
	if _flat_tween != null and _flat_tween.is_valid():
		_flat_tween.kill()

	if instant:
		_set_flat_2d_progress(target_val)
	else:
		_flat_tween = create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN_OUT)
		_flat_tween.tween_method(_set_flat_2d_progress, flat_2d_amount, target_val, 0.60)

func _set_flat_2d_progress(v: float) -> void:
	flat_2d_amount = clampf(v, 0.0, 1.0)
	RenderingServer.global_shader_parameter_set("u_flat_2d", flat_2d_amount)
	if world_env != null and world_env.environment != null:
		world_env.environment.volumetric_fog_enabled = (flat_2d_amount < 0.85)
		world_env.environment.fog_enabled = (flat_2d_amount < 0.92)

func jump_to_region_checkpoint(region_idx: int) -> void:
	manual_cam_override = false
	_user_yaw_offset = 0.0
	_user_pitch_offset = 0.0
	toggle_flat_2d_mode(0, true)

	match region_idx:
		2: # 1-1 出竹峡见主峰 (Pure Ink, No Lantern!)
			traveler.set_has_lantern(false)
			traveler.teleport_to(Vector3(-0.4, 4.05, -29.5), 0.0)
			cam_yaw_deg = 2.0
			cam_pitch_deg = -3.0
			cam_distance = 5.4
		3: # 1-2 半山崖庭双层仰视 (Near Lower Alcove Pavilion before/at Cinnabar Lantern pickup!)
			if not lower_lantern_taken:
				traveler.set_has_lantern(false)
			traveler.teleport_to(Vector3(-2.6, 12.95, -88.2), 16.0)
			cam_yaw_deg = 12.0
			cam_pitch_deg = 6.5
			cam_distance = 6.4
		4: # 1-3 云海绝壁悬栈 (Carrying Glowing Vermilion Lantern on 3.2m Cliff Plank overlooking Abyss & 28m Dual Pines!)
			_grant_lantern_state()
			traveler.set_has_spirit_bird(true)
			if summer_vista_root != null:
				summer_vista_root.visible = false
			var center := Vector2(46.0, -148.0)
			var ang := deg_to_rad(124.0 + (244.0 - 124.0) * (7.2 / 22.0))
			var p_cliff := Vector3(center.x + cos(ang) * 31.0, lerpf(24.5, 40.6, 7.2 / 22.0) + 0.15, center.y + sin(ang) * 31.0)
			traveler.teleport_to(p_cliff, -10.0)
			cam_yaw_deg = -12.0
			cam_pitch_deg = -5.0
			cam_distance = 5.8
		5: # 1-4 穿 15m 幽暗岩洞迈出南坡见万里盛夏青绿
			_grant_lantern_state()
			traveler.set_has_spirit_bird(true)
			if summer_vista_root != null:
				summer_vista_root.visible = true
			traveler.teleport_to(Vector3(-4.0, 47.05, -225.2), 0.0)
			cam_yaw_deg = 0.0
			cam_pitch_deg = -10.5
			cam_distance = 5.2

	cam_focus_pos = traveler.global_position + Vector3(0.0, 1.38, 0.0)
	_update_camera_immediate()

func _grant_lantern_state() -> void:
	lower_lantern_taken = true
	if lower_pavilion_lantern_node != null:
		lower_pavilion_lantern_node.visible = false
	if lower_pavilion_lantern_light != null:
		lower_pavilion_lantern_light.visible = false
	if traveler != null:
		traveler.set_has_lantern(true)

func try_pickup_cinnabar_lantern() -> bool:
	if lower_lantern_taken or traveler == null:
		return false
	if traveler.global_position.distance_to(pickup_lantern_pos) <= 6.2:
		_grant_lantern_state()
		lantern_picked_up.emit()
		return true
	return false

func _unhandled_input(event: InputEvent) -> void:
	if traveler == null or not traveler.controls_enabled:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_RIGHT:
			_rmb_dragging = mb.pressed
	elif event is InputEventMouseMotion and _rmb_dragging:
		var mm := event as InputEventMouseMotion
		_user_yaw_offset = clampf(_user_yaw_offset - mm.relative.x * 0.22, -165.0, 165.0)
		_user_pitch_offset = clampf(_user_pitch_offset - mm.relative.y * 0.16, -28.0, 32.0)

func _process(delta: float) -> void:
	if traveler == null:
		return

	if traveler.controls_enabled:
		# Q / E dials the 3D Northern Song sky sun disc! (And near 1-2 lower pavilion, pressing E picks up the Cinnabar Palace Lantern!)
		var near_lantern := (not lower_lantern_taken) and (traveler.global_position.distance_to(pickup_lantern_pos) <= 5.5)
		if near_lantern:
			interaction_hint_changed.emit("[E] 拾取六角朱砂宫灯")
			if Input.is_key_pressed(KEY_E):
				try_pickup_cinnabar_lantern()
		else:
			interaction_hint_changed.emit("")
			var sun_changed := false
			if Input.is_key_pressed(KEY_Q):
				sun_azimuth_deg -= 36.0 * delta
				sun_changed = true
			if Input.is_key_pressed(KEY_E):
				sun_azimuth_deg += 36.0 * delta
				sun_changed = true
			if sun_changed:
				_apply_sun_angles()

		# Auto-rescue Spirit Bird companion when approaching fallen tree in 1-1
		if not traveler.has_spirit_bird and traveler.global_position.distance_to(bird_rescue_pos) < 5.2:
			traveler.set_has_spirit_bird(true)
			if trapped_bird_prop != null:
				trapped_bird_prop.visible = false

		# Reveal South-Slope Summer Basin seamlessly once player approaches Cloud-Pass Cave (`Z <= -206.0m`)
		if summer_vista_root != null:
			summer_vista_root.visible = (traveler.global_position.z <= -206.0)

		# Check South-Slope Summer Reveal trigger (`Z <= -222.5m`)
		var now_summer := traveler.global_position.z <= -222.5
		if now_summer != in_summer_overlook:
			in_summer_overlook = now_summer
			summer_vista_entered.emit(in_summer_overlook)

	if not manual_cam_override:
		_update_cinematic_camera(delta)

func _update_cinematic_camera(delta: float) -> void:
	var p := traveler.global_position
	# Region-adaptive pilgrimage camera framing (Herdling / OPUS deep mountain sightlines!)
	var target_yaw := 0.0
	var target_pitch := -7.5
	var target_dist := 6.2
	var focus_offset := Vector3(0.0, 1.45, -0.8)

	if p.z > -26.0:
		# 1-1 Narrow Bamboo Gorge
		target_yaw = 0.0
		target_pitch = -6.0
		target_dist = 5.2
	elif p.z > -74.0:
		# 1-1 Stream Glade: camera lifts slightly to frame the towering 82m Cloud-Summit Main Peak ahead!
		target_yaw = 3.0
		target_pitch = -2.5
		target_dist = 5.8
		focus_offset = Vector3(0.0, 1.65, -1.4)
	elif p.z > -126.0 and p.x < 15.0:
		# 1-2 65x65m Two-Tier Cliff Courtyard: true 3D over-the-shoulder upward vista!
		target_yaw = 10.0
		target_pitch = 3.5 if p.y < 16.5 else -4.5
		target_dist = 6.5
		focus_offset = Vector3(0.35, 1.65, -1.2)
	elif p.z > -176.0 and p.x > 10.0:
		# 1-3 Semicircular Cliff Plank Road around 55m Peak: tangent yaw following the curved cliff!
		var to_center := Vector2(p.x - 46.0, p.z - (-148.0)).normalized()
		var tangent := Vector2(to_center.y, -to_center.x) # clockwise forward tangent along arc
		target_yaw = rad_to_deg(atan2(-tangent.x, -tangent.y)) - 8.0
		target_pitch = -6.5
		target_dist = 6.0
		focus_offset = Vector3(0.0, 1.45, 0.0)
	elif p.z > -209.5:
		# 1-4 Summit Waterfall & Mirror Pool Basin
		target_yaw = -4.0
		target_pitch = -6.0
		target_dist = 6.4
	elif p.z > -222.5:
		# 1-4 Inside 15m Dark Mountain-Piercing Cave Tunnel (tight intimate lantern-lit framing!)
		target_yaw = 0.0
		target_pitch = -4.0
		target_dist = 3.9
		focus_offset = Vector3(0.0, 1.38, -1.2)
	else:
		# 1-4 South-Slope Cliff Mouth -> Grand Sweeping Wang Ximeng Summer Panorama!
		target_yaw = 0.0
		target_pitch = -11.5
		target_dist = 6.6
		focus_offset = Vector3(0.0, 1.55, -2.2)

	var eff_yaw := target_yaw + _user_yaw_offset
	var eff_pitch := clampf(target_pitch + _user_pitch_offset, -42.0, 26.0)

	# In 2D Scroll Flattening Mode, gently level pitch toward 0° scroll elevation so depth planes compress cleanly!
	eff_pitch = lerpf(eff_pitch, -2.0, flat_2d_amount * 0.82)

	cam_yaw_deg = rad_to_deg(lerp_angle(deg_to_rad(cam_yaw_deg), deg_to_rad(eff_yaw), clampf(delta * 3.8, 0.0, 1.0)))
	cam_pitch_deg = lerpf(cam_pitch_deg, eff_pitch, clampf(delta * 3.8, 0.0, 1.0))
	cam_distance = lerpf(cam_distance, target_dist, clampf(delta * 3.8, 0.0, 1.0))
	cam_focus_pos = cam_focus_pos.lerp(p + focus_offset, clampf(delta * 6.5, 0.0, 1.0))

	traveler.camera_yaw_ref = deg_to_rad(cam_yaw_deg)
	_apply_camera_rig_transform()

func _update_camera_immediate() -> void:
	if traveler != null:
		traveler.camera_yaw_ref = deg_to_rad(cam_yaw_deg)
	_apply_camera_rig_transform()

func _apply_camera_rig_transform() -> void:
	if main_cam == null:
		return
	# Seamless 0.6s Dolly-Zoom Compression: FOV 48° (3D Perspective) -> FOV 5.2° (Telephoto/Orthographic 2D Flattened Scroll!)
	var half_h := cam_distance * tan(deg_to_rad(cam_base_fov * 0.5))
	var cur_fov := lerpf(cam_base_fov, 5.2, flat_2d_amount)
	var eff_dist := half_h / tan(deg_to_rad(cur_fov * 0.5))

	main_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	main_cam.fov = cur_fov

	var rot_basis := Basis.from_euler(Vector3(deg_to_rad(cam_pitch_deg), deg_to_rad(cam_yaw_deg), 0.0))
	var cam_pos := cam_focus_pos + rot_basis.z * eff_dist
	main_cam.global_transform = Transform3D(rot_basis, cam_pos)
