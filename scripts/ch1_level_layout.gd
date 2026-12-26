class_name Ch1LevelLayout
extends RefCounted

## 《影谷长卷》第一章《早春 · 淡雾初行》彻底「去树化」素白北宋观天古遗迹布局 (`scripts/ch1_level_layout.gd`)
## - 全章零树木（树木与竹海完整留予卷二盛夏 3D《千里江山》），四关统一为与 `1448 px` 冲天倾斜白塔 100% 同美学的素白观天古遗迹。
## - 四关立体防无脑解谜骨架：
##   1. `1-1《观星残晷》`：半埋石日晷自然教学 + 右观天石柱高空残石门楣真实光线截断（必须先登中央高石墩再反转右低日）。
##   2. `1-2《断坊衡梁》`：上下双层立体折返（上层 `+26°` 翘起古木悬梁死局 -> 折返下谷底浅溪石龛掀素白残瓦救青鸟 -> 上层唤鸟压梁 `-8°` 上桥 -> 桥中段释鸟回抬 `+14.5°` 水墨跷跷板电梯直达右高石坊）。
##   3. `1-3《云门孤亭》`：提灯融化残石柱影 1 秒顿悟 + 六角素白古石亭背石钩挂灯 `3×` 飞檐巨影成桥 + 唤鸟移灯凝实右跨石柱影。
##   4. `1-4《残塔古渡》`：白塔底层东侧断垣硬阻断防直穿 + 暮色左折返断石残阶登二层 + 切朝阳复原二层悬空东廊踏上二层大飞桥 + `R_time_anchor = 250 px` 青鸟衔灯定格敞开石关门。

const SCROLL_MAX_X := 17800.0
const LEVEL_RECT := Rect2(0.0, -480.0, 17800.0, 1440.0) # X: 0..17800, Y: -480..960 (0.71x vista 0 border leak!)

# Section X boundaries (4 major handscroll movements)
const SEC_1_END_X := 3900.0
const SEC_2_END_X := 7800.0
const SEC_3_END_X := 11600.0
const SEC_4_END_X := 17800.0

# Spawn coordinates for `[1]~[4]` section jumps & `[5]` Great Cliff Taohuayuan shortcut (`Backspace` resets active section)
const SPAWN_SEC_1 := Vector2(240.0, 538.0)
const SPAWN_SEC_2 := Vector2(3935.0, 506.0)
const SPAWN_SEC_3 := Vector2(7900.0, 488.0)
const SPAWN_SEC_4 := Vector2(11740.0, 504.0)
const SPAWN_SEC_5 := Vector2(17246.0, 533.0)

# Section 1-1《观星残晷》landmarks
const CENTRAL_PLINTH_CENTER_X := 2650.0
const CENTRAL_PLINTH_TOP_Y := 462.0
const RIGHT_PLATEAU_1_1_Y := 408.0

# Section 1-2《断坊衡梁》two-tier vertical foldback & dynamic balance beam landmarks
const UPPER_ARCH_LEFT_EDGE_X := 5110.0
const UPPER_ARCH_LEFT_Y := 392.0
const UPPER_ARCH_RIGHT_EDGE_X := 5840.0
const UPPER_ARCH_RIGHT_Y := 304.0
const BALANCE_BEAM_PIVOT_POS := Vector2(5865.0, 152.0)
const BEAM_ANGLE_UNLOADED_DEG := 26.0
const BEAM_ANGLE_BIRD_WEIGHTED_DEG := -8.0
const BEAM_ANGLE_DEPRESSED_DEG := -8.0
const BEAM_ANGLE_ELEVATOR_LIFT_DEG := 14.5
const BEAM_ANGLE_ELEVATED_DEG := 14.5

const BIRD_TRAPPED_POS := Vector2(5635.0, 582.0)
const VALLEY_LEVER_PIVOT_POS := Vector2(5795.0, 552.0)

# Section 1-3《云门孤亭》landmarks ("Pavilion Shadow as Bridge", zero trees!)
const LOW_PAVILION_POS := Vector2(8460.0, 590.0)
const BRIDGE_1_3A_START_X := 8735.0
const BRIDGE_1_3A_END_X := 9025.0

const HOOK_1_3B_POS := Vector2(9588.0, 390.0) # Natural carved stone corbel hook on front-eave pillar of Cloud-Gate Hexagonal Stone Pavilion
const HOOK_1_3B_STAND_POS := Vector2(9568.0, 428.0)
const CLOUD_GATE_PAVILION_POS := Vector2(9576.0, 428.0)
const CLOUD_WALL_RECT := Rect2(9440.0, 265.0, 760.0, 401.0)
const CAVERN_NICHE_PILLAR_FOOT := Vector2(9658.0, 596.0)
const HIGH_PAVILION_POS := Vector2(10360.0, 286.0)
const HIGH_PAVILION_HOVER_POS := Vector2(10285.0, 72.0)

# Section 1-4《残塔古渡》1448px Soaring Pale-White Tilted Pagoda, 1F East Hard Blocker & 2F Switchback
const RUIN_1_4_WEST_KNOLL_POS := Vector2(13260.0, 492.0)

const PRE_PAGODA_VIADUCT_X0 := 13760.0
const PRE_PAGODA_VIADUCT_X1 := 14465.0
const PRE_PAGODA_VIADUCT_Y := 536.0
const PRE_PAGODA_CHASM_X0 := 13990.0
const PRE_PAGODA_CHASM_X1 := 14230.0 # 240px central break (> 136px max jump -> blocked in Dusk!)

const PAGODA_FOOT_POS := Vector2(14660.0, 772.16)
const PAGODA_VISUAL_HEIGHT := 1448.0 # 1448px tall -> tilted upper tiers & spire pierce above top frame into sky clouds!
const PAGODA_TILT_DEG := 5.2
const PAGODA_DOOR_X := 14505.0
const PAGODA_1F_RUBBLE_WALL_X := 14742.0 # Permanent collapsed masonry blockade sealing 1F East direct passage!
const PAGODA_GALLERY_BASE_Y := 536.0
const PAGODA_GALLERY_TOP_Y := 368.0 # 2nd-floor switchback elevation (168px above 1F terrace!)

const POST_PAGODA_BRIDGE_X0 := 14855.0
const POST_PAGODA_BRIDGE_X1 := 16065.0
const POST_PAGODA_BRIDGE_START_Y := 368.0 # Springs directly from Pagoda 2nd-Floor Restored East Stone Gallery!
const POST_PAGODA_BRIDGE_END_Y := 432.0
const POST_PAGODA_CHASM_X0 := 15265.0
const POST_PAGODA_CHASM_X1 := 15665.0 # 400px central flying-arch break (> 136px max jump -> blocked in Dusk!)

const STONE_GATE_POS := Vector2(16155.0, 432.0)
const GATE_1_4_HOVER_POS := Vector2(16085.0, 368.0) # Spirit Bird + Lantern Time-Anchor Halo hover anchor (`<= 250px`!)

const FINALE_CLIFF_WALL_X := 17380.0
const FINALE_TRIGGER_X := 17180.0
const FINALE_FISSURE_POS := Vector2(17394.0, 460.0)
const MIRROR_WORLD_POS := Vector2(17316.0, 535.0)

# 4 Hidden Ink Seals (`隐墨印记 #1 ~ #4`)
const HIDDEN_SEAL_ANCHORS := [
	{"id": "seal_1_spire", "index": 1, "pos": Vector2(1945.0, 432.0), "section": 1, "active_in_phase_b": true},
	{"id": "seal_2_shoal_ledge", "index": 2, "pos": Vector2(5635.0, 467.0), "section": 2, "active_in_phase_b": true},
	{"id": "seal_3_cavern_niche", "index": 3, "pos": Vector2(9845.0, 456.0), "section": 3, "active_in_phase_b": true},
	{"id": "seal_4_pagoda_west_eave", "index": 4, "pos": Vector2(14058.0, 284.0), "section": 4, "active_in_phase_b": true},
]


## Smooth Catmull-Rom spline sampler (`step_px <= 16.0` -> zero polygonal corners, zero 90-deg cuts!)
static func sample_catmull_rom_slope(ctrl_pts: PackedVector2Array, step_px: float = 16.0) -> PackedVector2Array:
	var n := ctrl_pts.size()
	if n < 2:
		return ctrl_pts
	var dense := PackedVector2Array()
	for i in range(n - 1):
		var p0 := ctrl_pts[maxi(0, i - 1)]
		var p1 := ctrl_pts[i]
		var p2 := ctrl_pts[i + 1]
		var p3 := ctrl_pts[mini(n - 1, i + 2)]
		var seg_w := maxf(1.0, absf(p2.x - p1.x))
		var n_sub := maxi(1, int(ceil(seg_w / maxf(4.0, step_px))))
		for s in range(n_sub):
			var t := float(s) / float(n_sub)
			var t2 := t * t
			var t3 := t2 * t
			var x := lerpf(p1.x, p2.x, t)
			var y := 0.5 * (
				(2.0 * p1.y)
				+ (-p0.y + p2.y) * t
				+ (2.0 * p0.y - 5.0 * p1.y + 4.0 * p2.y - p3.y) * t2
				+ (-p0.y + 3.0 * p1.y - 3.0 * p2.y + p3.y) * t3
			)
			if seg_w >= 110.0:
				y += sin(t * PI) * sin(x * 0.024 + 0.65) * 2.2
			dense.append(Vector2(x, y))
	dense.append(ctrl_pts[n - 1])
	return dense


## 1-4a Pre-Pagoda White Stone Arch Viaduct curve (`X: 13760 -> 14465`), 1:1 registered to `arch_bridge_white_intact.png` deck!
static func build_pre_pagoda_bridge_curve(steps: int = 24) -> PackedVector2Array:
	var pts := PackedVector2Array()
	var p0 := Vector2(PRE_PAGODA_VIADUCT_X0, PRE_PAGODA_VIADUCT_Y)
	var p1 := Vector2(PRE_PAGODA_VIADUCT_X1, PRE_PAGODA_VIADUCT_Y)
	var chord_len := (p1 - p0).length()
	var crown_lift := 0.05834 * chord_len
	for i in range(steps + 1):
		var u := float(i) / float(maxi(1, steps))
		var s := sin(u * PI)
		var pt := p0.lerp(p1, u) + Vector2(0.0, -crown_lift * s * s)
		pts.append(pt)
	return pts


## Sweeping 1-4b 2nd-Floor Grand Flying Stone Arch Bridge curve (`X: 14855, Y=368 -> X: 16065, Y=432`), 1:1 registered to `arch_bridge_white_intact.png`!
static func build_grand_flying_bridge_curve(steps: int = 44) -> PackedVector2Array:
	var pts := PackedVector2Array()
	var p0 := Vector2(POST_PAGODA_BRIDGE_X0, POST_PAGODA_BRIDGE_START_Y)
	var p1 := Vector2(POST_PAGODA_BRIDGE_X1, POST_PAGODA_BRIDGE_END_Y)
	var chord := p1 - p0
	var chord_len := chord.length()
	var unit_t := chord / maxf(chord_len, 1.0)
	var unit_up := Vector2(unit_t.y, -unit_t.x)
	var crown_lift := 0.05829 * chord_len
	for i in range(steps + 1):
		var u := float(i) / float(maxi(1, steps))
		var s := sin(u * PI)
		var pt := p0.lerp(p1, u) + unit_up * (crown_lift * s * s)
		pts.append(pt)
	return pts


## All continuous wavy terrain segments across the 17,800 px scroll
static func get_terrain_slopes() -> Array[Dictionary]:
	return [
		# ==================== SECTION 1-1: 观星残晷 (X: 0 ~ 3900) ====================
		{
			"id": "s11_opening_wave",
			"pts": PackedVector2Array([
				Vector2(-80.0, 504.0), Vector2(85.0, 524.0), Vector2(240.0, 538.0),
				Vector2(455.0, 504.0), Vector2(685.0, 552.0), Vector2(885.0, 514.0),
				Vector2(1015.0, 535.0), Vector2(1080.0, 538.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 0.0, "flank_r": 1.0,
		},
		{
			"id": "s11_mid_breather_wave",
			"pts": PackedVector2Array([
				Vector2(1350.0, 534.0), Vector2(1545.0, 558.0), Vector2(1755.0, 512.0),
				Vector2(1945.0, 534.0), Vector2(2115.0, 514.0), Vector2(2260.0, 526.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s11_hidden1_spire_knoll",
			"pts": PackedVector2Array([
				Vector2(1895.0, 466.0), Vector2(1922.0, 460.0), Vector2(1945.0, 458.0),
				Vector2(1968.0, 460.0), Vector2(1995.0, 466.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 3.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Central High Stone Plinth (`中央高石墩中转高台`, rendered by `central_plinth_gris.png`, elevated at Y=462!)
		{
			"id": "s11b_central_plinth",
			"pts": PackedVector2Array([
				Vector2(2585.0, 462.0), Vector2(2650.0, 462.0), Vector2(2715.0, 462.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Right High Plateau (`Y = 408`) rolling into Section 1-2 entry fork (`X = 3955, Y = 509`)
		{
			"id": "s11_summit_to_s12_descent",
			"pts": PackedVector2Array([
				Vector2(3060.0, 408.0), Vector2(3210.0, 402.0), Vector2(3440.0, 434.0),
				Vector2(3680.0, 412.0), Vector2(3880.0, 492.0), Vector2(3955.0, 509.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 0.0,
		},

		# ==================== SECTION 1-2: 断坊衡梁 · 真上下双层立体折返 (X: 3900 ~ 7800) ====================
		# Upper Path A: Holding `D` from `SPAWN_SEC_2` naturally climbs this upper stone causeway to the Upper Left Ruined Archway!
		{
			"id": "s12_upper_viaduct",
			"pts": PackedVector2Array([
				Vector2(3948.0, 509.0), Vector2(4055.0, 498.0), Vector2(4260.0, 452.0),
				Vector2(4485.0, 396.0), Vector2(4695.0, 366.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Upper Left Stone Archway Terrace (`4715..5110, Y=392`): faces the 730px upper chasm & `+26°` upward-tilted Balance Beam dead-end!
		{
			"id": "s12_upper_arch_west",
			"pts": PackedVector2Array([
				Vector2(4715.0, 392.0), Vector2(4910.0, 392.0), Vector2(5110.0, 392.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Switchback Wave Ramp (`4240, Y=544 <-> 4715, Y=392`): folding back left (`A`) from Upper Left Archway descends smoothly into the valley!
		{
			"id": "s12_switchback_descent",
			"pts": PackedVector2Array([
				Vector2(4240.0, 544.0), Vector2(4400.0, 492.0), Vector2(4560.0, 438.0), Vector2(4715.0, 392.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Lower Valley Floor West Bank (`3945..5315, Y: 509 -> 596`): passes underneath upper archway down to the shallow valley creek
		{
			"id": "s12_valley_floor_west",
			"pts": PackedVector2Array([
				Vector2(3945.0, 509.0), Vector2(4045.0, 534.0), Vector2(4220.0, 566.0),
				Vector2(4560.0, 592.0), Vector2(4940.0, 595.0), Vector2(5315.0, 596.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 2.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Lower Valley Stone Shrine Niche Island (`5515..5838, Y=592..596`, sealed on east by the sheer cliff of the Y=304 High Archway!)
		{
			"id": "s12a_bird_shoal_island",
			"pts": PackedVector2Array([
				Vector2(5515.0, 595.0), Vector2(5585.0, 591.0), Vector2(5650.0, 592.0),
				Vector2(5745.0, 594.0), Vector2(5838.0, 596.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 2.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Hidden Seal #2 Dark Shrine Overhang Eave (`5595..5675, Y=493`)
		{
			"id": "s12_hidden2_shrine_eave",
			"pts": PackedVector2Array([
				Vector2(5595.0, 496.0), Vector2(5635.0, 493.0), Vector2(5675.0, 496.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 3.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Upper Right High Stone Archway Promontory (`5840, Y=304` — 88px above Left Archway & 94px above `-8°` depressed beam!)
		# Rolls gracefully across GRIS pilgrimage waves into Section 1-3 Low Pavilion (`9024`)
		{
			"id": "s12_east_to_s13_low_pavilion",
			"pts": PackedVector2Array([
				Vector2(5840.0, 304.0), Vector2(6040.0, 304.0), Vector2(6340.0, 358.0),
				Vector2(6680.0, 434.0), Vector2(7020.0, 408.0), Vector2(7340.0, 475.0),
				Vector2(7510.0, 452.0), Vector2(7710.0, 506.0), Vector2(7900.0, 488.0),
				Vector2(8070.0, 468.0), Vector2(8250.0, 548.0), Vector2(8390.0, 586.0),
				Vector2(8520.0, 590.0), Vector2(8715.0, 590.0), Vector2(8775.0, 624.0),
				Vector2(8835.0, 662.0), Vector2(8945.0, 664.0), Vector2(9024.0, 664.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 0.0, "flank_l": 0.0, "flank_r": 0.0,
		},

		# ==================== SECTION 1-3: 云门孤亭 · 以亭影为桥 (X: 7800 ~ 11600) ====================
		{
			"id": "s13_cavern_mouth_lower_meadow",
			"pts": PackedVector2Array([
				Vector2(9025.0, 556.0), Vector2(9150.0, 558.0), Vector2(9215.0, 588.0),
				Vector2(9290.0, 596.0), Vector2(9465.0, 598.0), Vector2(9535.0, 610.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s13_cavern_belly_physics_floor",
			"pts": PackedVector2Array([
				Vector2(9445.0, 596.0), Vector2(9750.0, 596.0), Vector2(10060.0, 596.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		{
			"id": "s13_cloud_gate_upper_ramp",
			"pts": PackedVector2Array([
				Vector2(9195.0, 522.0), Vector2(9255.0, 520.0), Vector2(9385.0, 474.0),
				Vector2(9505.0, 436.0), Vector2(9584.0, 428.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s13_hidden3_cavern_niche",
			"pts": PackedVector2Array([
				Vector2(9805.0, 485.0), Vector2(9845.0, 482.0), Vector2(9888.0, 486.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		{
			"id": "s13b_cavern_top_central_ridge",
			"pts": PackedVector2Array([
				Vector2(9682.0, 357.0), Vector2(9698.0, 354.0), Vector2(9716.0, 354.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		{
			"id": "s13_high_pavilion_to_s14_wave_hills",
			"pts": PackedVector2Array([
				Vector2(10120.0, 286.0), Vector2(10240.0, 284.0), Vector2(10360.0, 286.0),
				Vector2(10540.0, 290.0), Vector2(10820.0, 368.0), Vector2(11140.0, 464.0),
				Vector2(11440.0, 422.0), Vector2(11740.0, 504.0), Vector2(12060.0, 554.0),
				Vector2(12420.0, 466.0), Vector2(12780.0, 542.0), Vector2(13060.0, 514.0),
				Vector2(13260.0, 492.0), Vector2(13520.0, 526.0), Vector2(13770.0, 536.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},

		# ==================== SECTION 1-4: 残塔古渡 · 塔腹左折返登二层 + 一画双时 (X: 11600 ~ 17800) ====================
		# Permanent Pagoda 1st-Floor Stone Terrace (`14455..14746, Y=536`, blocked on east at X=14742 by solid collapsed masonry!)
		{
			"id": "s14a_pagoda_base_terrace",
			"pts": PackedVector2Array([
				Vector2(14455.0, 536.0), Vector2(14600.0, 536.0), Vector2(14746.0, 536.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Permanent Pagoda 2nd-Floor West Platform (`14425..14515, Y=368`) reached by climbing Dusk leftward switchback stairs!
		{
			"id": "s14_pagoda_2f_west_platform",
			"pts": PackedVector2Array([
				Vector2(14425.0, 368.0), Vector2(14470.0, 368.0), Vector2(14515.0, 368.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Permanent Pagoda 2nd-Floor East Bridgehead Pier (`14845..14875, Y=368`, start abutment of 2F Grand Flying Bridge)
		{
			"id": "s14_pagoda_2f_east_pier",
			"pts": PackedVector2Array([
				Vector2(14845.0, 368.0), Vector2(14860.0, 368.0), Vector2(14875.0, 368.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Hidden Seal #4 High West Finial Stone Pillar Cap (`14022..14095, Y=310`)
		{
			"id": "s14_seal4_finial_ledge",
			"pts": PackedVector2Array([
				Vector2(14022.0, 311.0), Vector2(14058.0, 310.0), Vector2(14095.0, 311.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 3.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Spacious eastern pilgrimage slope from Stone Pass Gate (`16155`) to Finale Great Cliff (`17380`)
		{
			"id": "s14_gate_promontory_to_finale_cliff",
			"pts": PackedVector2Array([
				Vector2(16055.0, 432.0), Vector2(16160.0, 432.0), Vector2(16280.0, 440.0),
				Vector2(16480.0, 502.0), Vector2(16720.0, 546.0), Vector2(16960.0, 516.0),
				Vector2(17180.0, 532.0), Vector2(17340.0, 535.0), Vector2(17560.0, 536.0),
				Vector2(17840.0, 538.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 0.0,
		},
	]


## Continuous soft-edged pale-ink receiving mist cliffs placed behind EVERY shadow-bridge chasm
static func get_receiving_mist_cliffs() -> Array[Dictionary]:
	return [
		{"id": "rc_1_1a", "center_x": 1215.0, "top_y": 235.0, "width": 760.0, "height": 565.0, "variant": 0, "alpha": 0.66},
		{"id": "rc_1_1_spire", "center_x": 2065.0, "top_y": 210.0, "width": 640.0, "height": 560.0, "variant": 2, "alpha": 0.56},
		{"id": "rc_1_1b_left", "center_x": 2465.0, "top_y": 185.0, "width": 820.0, "height": 615.0, "variant": 1, "alpha": 0.66},
		{"id": "rc_1_1b_right", "center_x": 2885.0, "top_y": 165.0, "width": 840.0, "height": 635.0, "variant": 2, "alpha": 0.68},
		{"id": "rc_1_2_two_tier_gorge", "center_x": 5490.0, "top_y": 145.0, "width": 1240.0, "height": 655.0, "variant": 0, "alpha": 0.66},
		{"id": "rc_1_3a", "center_x": 8890.0, "top_y": 265.0, "width": 720.0, "height": 535.0, "variant": 2, "alpha": 0.64},
		{"id": "rc_1_3b_cavern_inner", "center_x": 9765.0, "top_y": 335.0, "width": 520.0, "height": 445.0, "variant": 0, "alpha": 0.56},
		{"id": "rc_1_3b_east", "center_x": 9960.0, "top_y": 145.0, "width": 760.0, "height": 625.0, "variant": 1, "alpha": 0.66},
		{"id": "rc_1_4_gorge_peak", "center_x": 15460.0, "top_y": 365.0, "width": 1080.0, "height": 455.0, "variant": 0, "alpha": 0.28},
	]


## Low-density hand-painted Northern Song watercolor solitary stones (`水彩孤石岩簇`)
static func get_rounded_pebble_accents() -> Array[Vector3]:
	return [
		Vector3(385.0, 514.0, 0.42),
		Vector3(1765.0, 514.0, 0.45),
		Vector3(4565.0, 594.0, 0.40),
		Vector3(5182.0, 597.0, 0.38),
		Vector3(5735.0, 596.0, 0.36),
		Vector3(7515.0, 456.0, 0.42),
		Vector3(9165.0, 562.0, 0.40),
		Vector3(12430.0, 468.0, 0.46),
		Vector3(16955.0, 518.0, 0.44),
	]


## Smooth GRIS Vista Camera Zoom Factor (`0.0` = normal `0.88`, `1.0` = wide vista `0.71`)
static func compute_vista_blend(wx: float) -> float:
	var v_11_summit := smoothstep(2850.0, 3220.0, wx) * (1.0 - smoothstep(3740.0, 4040.0, wx)) * 0.65
	var v_12_valley := smoothstep(4520.0, 4940.0, wx) * (1.0 - smoothstep(6620.0, 7120.0, wx))
	var v_13_pavilion := smoothstep(9620.0, 9980.0, wx) * (1.0 - smoothstep(10980.0, 11420.0, wx)) * 0.88
	var v_14_pagoda := smoothstep(11620.0, 12220.0, wx)
	return clampf(maxf(maxf(v_11_summit, v_12_valley), maxf(v_13_pavilion, v_14_pagoda)), 0.0, 1.0)


## Reachability Graph & Sawtooth Pacing Data (Zero softlocks, zero unprepped difficulty spikes)
const ROOMS := {
	"r11_start": {"grants": ["sun_dial"], "exits": {"r11a_crossed": ["sun_dial"]}},
	"r11a_crossed": {"grants": [], "exits": {"r11_start": [], "r11b_central_plinth": ["sun_dial"], "r11_seal_1": ["sun_dial", "lintel_reversal_mastery"]}},
	"r11b_central_plinth": {"grants": [], "exits": {"r11a_crossed": ["sun_dial"], "r11_summit": ["sun_dial"]}},
	"r11_summit": {"grants": ["lintel_reversal_mastery"], "exits": {"r11b_central_plinth": ["sun_dial"], "r12_upper_arch_deadend": []}},
	"r11_seal_1": {"grants": ["seal_1"], "exits": {"r11a_crossed": []}},
	"r12_upper_arch_deadend": {"grants": [], "exits": {"r12_valley_west": [], "r12b_seesaw_mid": ["sun_dial", "spirit_bird"]}},
	"r12_valley_west": {"grants": [], "exits": {"r12_upper_arch_deadend": [], "r12_shrine_niche": ["sun_dial"]}},
	"r12_shrine_niche": {"grants": ["spirit_bird"], "exits": {"r12_valley_west": ["sun_dial"], "r12_seal_2": ["sun_dial", "spirit_bird"]}},
	"r12_seal_2": {"grants": ["seal_2"], "exits": {"r12_shrine_niche": []}},
	"r12b_seesaw_mid": {"grants": [], "exits": {"r12_upper_arch_deadend": ["sun_dial"], "r13_low_pavilion": ["sun_dial", "spirit_bird"]}},
	"r13_low_pavilion": {"grants": ["cinnabar_lantern"], "exits": {"r13a_crossed": ["sun_dial", "spirit_bird", "cinnabar_lantern"]}},
	"r13a_crossed": {"grants": [], "exits": {"r13_low_pavilion": ["sun_dial"], "r13_seal_3": ["cinnabar_lantern"], "r13_pavilion_hook": ["cinnabar_lantern"]}},
	"r13_seal_3": {"grants": ["seal_3"], "exits": {"r13a_crossed": []}},
	"r13_pavilion_hook": {"grants": [], "exits": {"r13a_crossed": [], "r13_cavern_ridge": ["cinnabar_lantern"]}},
	"r13_cavern_ridge": {"grants": [], "exits": {"r13_pavilion_hook": [], "r13_high_pavilion": ["sun_dial", "spirit_bird", "cinnabar_lantern"]}},
	"r13_high_pavilion": {"grants": ["dual_era_sight"], "exits": {"r14_pagoda_approach": []}},
	"r14_pagoda_approach": {"grants": [], "exits": {"r14a_pagoda_1f_hall": ["sun_dial", "dual_era_sight"]}},
	"r14a_pagoda_1f_hall": {"grants": [], "exits": {"r14_pagoda_approach": ["sun_dial"], "r14_pagoda_2f_west": ["sun_dial", "dual_era_sight"]}},
	"r14_pagoda_2f_west": {"grants": ["time_anchor_mastery"], "exits": {"r14a_pagoda_1f_hall": [], "r14_seal_4": ["sun_dial", "cinnabar_lantern", "time_anchor_mastery"], "r14b_flying_bridge": ["sun_dial", "dual_era_sight", "spirit_bird", "cinnabar_lantern", "time_anchor_mastery"]}},
	"r14_seal_4": {"grants": ["seal_4"], "exits": {"r14_pagoda_2f_west": []}},
	"r14b_flying_bridge": {"grants": [], "exits": {"r14_pagoda_2f_west": ["sun_dial"], "r14_finale_cliff": ["sun_dial", "spirit_bird", "cinnabar_lantern", "time_anchor_mastery"]}},
	"r14_finale_cliff": {"grants": ["mountain_mirror"], "exits": {"r14b_flying_bridge": [], "vol2_taohuayuan_3d": ["mountain_mirror"]}},
	"vol2_taohuayuan_3d": {"grants": [], "exits": {"r14_finale_cliff": []}},
}

const BEATS := [
	{"name": "1-1 Opening Wavy Breather", "x_range": Vector2(0.0, 1080.0), "intensity": 0.18, "teaches": "move_jump"},
	{"name": "1-1a Sundial Gnomon Natural Onboarding", "x_range": Vector2(1080.0, 1350.0), "intensity": 0.36, "teaches": "sundial_shadow_bridge"},
	{"name": "1-1 Mid Wavy Breather", "x_range": Vector2(1350.0, 2260.0), "intensity": 0.22, "teaches": ""},
	{"name": "1-1b Stone Lintel Ray-Clipping & Central Plinth Reversal", "x_range": Vector2(2260.0, 3060.0), "intensity": 0.74, "teaches": "lintel_ray_clipping_reversal"},
	{"name": "1-1 Summit Vista & Descent to Ruined Archways", "x_range": Vector2(3060.0, 3950.0), "intensity": 0.20, "teaches": ""},
	{"name": "1-2a Upper Archway Dead-End & Valley Shrine Tile Rescue", "x_range": Vector2(3950.0, 5840.0), "intensity": 0.54, "teaches": "two_tier_foldback_rescue"},
	{"name": "1-2 Switchback Return to Upper Archway Breather", "x_range": Vector2(4200.0, 5110.0), "intensity": 0.26, "teaches": ""},
	{"name": "1-2b Dynamic Seesaw Balance-Beam Shadow Elevator", "x_range": Vector2(5110.0, 5840.0), "intensity": 0.84, "teaches": "seesaw_beam_elevator"},
	{"name": "1-3 Scenic Descent to Low Pavilion", "x_range": Vector2(5840.0, 8760.0), "intensity": 0.22, "teaches": "cinnabar_lantern"},
	{"name": "1-3a Ruined Pillar Strong-Light Dissolve Aha", "x_range": Vector2(8760.0, 9440.0), "intensity": 0.28, "teaches": "strong_light_dissolve"},
	{"name": "1-3b Hexagonal Pavilion 3x Shadow Bridge & Bird Ferry", "x_range": Vector2(9440.0, 10360.0), "intensity": 0.88, "teaches": "pavilion_3x_shadow_bridge"},
	{"name": "1-3 High Pavilion & 1-4 Wavy Hills Breather", "x_range": Vector2(10360.0, 13760.0), "intensity": 0.16, "teaches": ""},
	{"name": "1-4a Pagoda 1F Rubble Blockade & Dusk 2F Left Switchback", "x_range": Vector2(13760.0, 14855.0), "intensity": 0.58, "teaches": "pagoda_2f_switchback_dual_era"},
	{"name": "1-4 Pagoda 2F West Wing & Seal #4 Breather", "x_range": Vector2(14050.0, 14865.0), "intensity": 0.24, "teaches": "ground_lantern_time_anchor"},
	{"name": "1-4b Time-Anchor 2F Flying Bridge & Stone Gate Climax", "x_range": Vector2(14855.0, 16220.0), "intensity": 0.92, "teaches": "bird_lantern_time_anchor"},
	{"name": "1-4 Finale Approach & Ancient Mirror", "x_range": Vector2(16220.0, 17800.0), "intensity": 0.30, "teaches": "ancient_mirror"},
]


static func validate_layout_graph_and_pacing() -> Dictionary:
	var have: Dictionary = {}
	var reached: Dictionary = {}
	var start_room := "r11_start"
	var changed := true
	while changed:
		changed = false
		var stack: Array[String] = [start_room]
		var seen: Dictionary = {}
		while not stack.is_empty():
			var r: String = stack.pop_back()
			if seen.has(r):
				continue
			seen[r] = true
			for g in ROOMS[r]["grants"]:
				if not have.has(g):
					have[g] = true
					changed = true
			var exits: Dictionary = ROOMS[r]["exits"]
			for dst in exits.keys():
				var reqs: Array = exits[dst]
				var ok := true
				for req in reqs:
					if not have.has(req):
						ok = false
						break
				if ok:
					stack.append(String(dst))
		reached = seen

	var unreachable: Array[String] = []
	for r_key in ROOMS.keys():
		if not reached.has(r_key):
			unreachable.append(String(r_key))

	var dead_ends: Array[String] = []
	for r_key in reached.keys():
		var exits: Dictionary = ROOMS[r_key]["exits"]
		var can_leave := false
		for dst in exits.keys():
			var ok := true
			for req in exits[dst]:
				if not have.has(req):
					ok = false
					break
			if ok:
				can_leave = true
				break
		if not can_leave:
			dead_ends.append(String(r_key))

	var unprepped_spikes: Array[String] = []
	for i in range(BEATS.size()):
		var cur_i := float(BEATS[i]["intensity"])
		if cur_i >= 0.70:
			var prev_i := float(BEATS[i - 1]["intensity"]) if i > 0 else 0.0
			if prev_i > 0.30:
				unprepped_spikes.append(String(BEATS[i]["name"]))

	return {
		"all_rooms_reachable": unreachable.is_empty(),
		"zero_softlock_dead_ends": dead_ends.is_empty(),
		"sawtooth_pacing_ok": unprepped_spikes.is_empty(),
		"room_count": ROOMS.size(),
		"beat_count": BEATS.size(),
	}
