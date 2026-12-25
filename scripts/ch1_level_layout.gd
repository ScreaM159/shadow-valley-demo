class_name Ch1LevelLayout
extends RefCounted

## 《影谷长卷》第一章《早春 · 淡雾初行》Phase A + Phase B 模块化关卡布局与曲线骨架 (`scripts/ch1_level_layout.gd`)
## - 全章画幅 `15,600 px`，采用平滑 Catmull-Rom 波浪细墨线长坡（步长 <= 16 px）与柔边浅墨承影雾崖。
## - Phase B 完整落地 `1-1a`、`1-1b`（+ 隐墨 #1 圆石尖）、`1-2a`、`1-2b`（+ 隐墨 #2 浅滩软枝石台）、
##   `1-3a`（强光消影浅凹谷顿悟）、`1-3b`（天然石钩 3× 云门巨影 + 中央洞顶稳固岩脊 + 树下红灯余晕消融右跨 + 青鸟衔灯飞高亭 + 隐墨 #3 洞腹暗龛）。
## - 为 Phase C（1-4 残塔古渡双时流转 + 隐墨收集 #4）预留精确空间钩子。

const SCROLL_MAX_X := 15600.0
const LEVEL_RECT := Rect2(0.0, -420.0, 15600.0, 1380.0) # X: 0..15600, Y: -420..960 (0.71x vista 0 border leak!)

# Section X boundaries (4 major handscroll movements)
const SEC_1_END_X := 3900.0
const SEC_2_END_X := 7800.0
const SEC_3_END_X := 11600.0
const SEC_4_END_X := 15600.0

# Spawn coordinates for `[1]~[4]` section jumps & `[5]` Great Cliff Taohuayuan shortcut (`Backspace` resets active section)
const SPAWN_SEC_1 := Vector2(240.0, 538.0)
const SPAWN_SEC_2 := Vector2(3980.0, 428.0)
const SPAWN_SEC_3 := Vector2(7900.0, 488.0)
const SPAWN_SEC_4 := Vector2(11740.0, 504.0)
const SPAWN_SEC_5 := Vector2(15076.0, 533.0)

# Key interactive world landmarks (`1-2` & `1-3`)
const BIRD_TRAPPED_POS := Vector2(5515.0, 566.0)
const SHOAL_HIDDEN_PINE_FOOT := Vector2(5910.0, 576.0)

const LOW_PAVILION_POS := Vector2(8460.0, 590.0)
const BRIDGE_1_3A_START_X := 8735.0
const BRIDGE_1_3A_END_X := 9025.0

const HOOK_1_3B_POS := Vector2(9636.0, 382.0) # Natural weathered stone/branch hook behind left old pine `(9644, 412)`
const HOOK_1_3B_STAND_POS := Vector2(9614.0, 413.0)
const CLOUD_WALL_RECT := Rect2(9440.0, 265.0, 760.0, 401.0) # Isotropic 1440x760 scale 0.5278 for `cloud_arch_cliff_gris`
const CAVERN_NICHE_PINE_FOOT := Vector2(9658.0, 596.0)
const HIGH_PAVILION_POS := Vector2(10360.0, 286.0)
const HIGH_PAVILION_HOVER_POS := Vector2(10285.0, 72.0) # Soft-magnetic hover anchor beside High Pavilion upper eaves (`> 255px` above right-span landing!)

# Section 1-4 Pale-White Tilted Pagoda, Dual-Time Bridges, Doors, Reverse Broken Gallery & Stone Gate
const PRE_PAGODA_VIADUCT_X0 := 13245.0
const PRE_PAGODA_VIADUCT_X1 := 13575.0
const PRE_PAGODA_VIADUCT_Y := 536.0
const PRE_PAGODA_CHASM_X0 := 13315.0
const PRE_PAGODA_CHASM_X1 := 13515.0 # 200px central break (> 136px max jump -> blocked in Dusk!)

const PAGODA_FOOT_POS := Vector2(13640.0, 678.0)
const PAGODA_VISUAL_HEIGHT := 872.0 # 872 / 58.0 = 15.03x traveler height (strictly within 14x~18x / 750~920px spec!)
const PAGODA_TILT_DEG := 5.2
const PAGODA_DOOR_X := 13628.0
const PAGODA_GALLERY_BASE_Y := 536.0
const PAGODA_GALLERY_TOP_Y := 326.0 # 536 -> 326 = 210px climbable gallery delta (strictly within 200~230px spec!)

const POST_PAGODA_BRIDGE_X0 := 13655.0
const POST_PAGODA_BRIDGE_X1 := 14465.0
const POST_PAGODA_BRIDGE_END_Y := 432.0
const POST_PAGODA_CHASM_X0 := 13965.0
const POST_PAGODA_CHASM_X1 := 14265.0 # 300px central flying-arch break (> 136px max jump -> blocked in Dusk!)

const STONE_GATE_POS := Vector2(14535.0, 432.0)
const GATE_1_4_HOVER_POS := Vector2(14468.0, 368.0) # 1:1 with `yinggu_1_4_cantagudu_concept` Spirit Bird + Lantern Time-Anchor Halo!

const FINALE_CLIFF_WALL_X := 15210.0
const FINALE_TRIGGER_X := 15050.0
const FINALE_FISSURE_POS := Vector2(15224.0, 460.0)
const MIRROR_WORLD_POS := Vector2(15146.0, 535.0)

# 4 Hidden Ink Seals (`隐墨印记 #1 ~ #4`; all 4 active in Phase C!)
const HIDDEN_SEAL_ANCHORS := [
	{"id": "seal_1_spire", "index": 1, "pos": Vector2(1945.0, 432.0), "section": 1, "active_in_phase_b": true},
	{"id": "seal_2_shoal_ledge", "index": 2, "pos": Vector2(5755.0, 458.0), "section": 2, "active_in_phase_b": true},
	{"id": "seal_3_cavern_niche", "index": 3, "pos": Vector2(9845.0, 456.0), "section": 3, "active_in_phase_b": true},
	{"id": "seal_4_pagoda_west_eave", "index": 4, "pos": Vector2(13165.0, 300.0), "section": 4, "active_in_phase_b": true},
]


## Smooth Catmull-Rom spline sampler (`step_px <= 16.0` -> zero polygonal corners, zero 90-deg tofu cuts!)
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


## Sweeping 1-4 Grand Flying Stone Arch Bridge curve (`X: 13655 -> 14465`), 1:1 registered to `arch_bridge_white_intact.png` stone deck!
static func build_grand_flying_bridge_curve(steps: int = 36) -> PackedVector2Array:
	var pts := PackedVector2Array()
	var p0 := Vector2(POST_PAGODA_BRIDGE_X0, PRE_PAGODA_VIADUCT_Y)
	var p1 := Vector2(POST_PAGODA_BRIDGE_X1, POST_PAGODA_BRIDGE_END_Y)
	var chord := p1 - p0
	var unit_t := chord.normalized()
	var unit_up := Vector2(unit_t.y, -unit_t.x)
	for i in range(steps + 1):
		var u := float(i) / float(maxi(1, steps))
		var s := sin(u * PI)
		var pt := p0.lerp(p1, u) + unit_up * (47.6 * s * s)
		pts.append(pt)
	return pts


## All continuous wavy terrain segments across the 15,600 px scroll
static func get_terrain_slopes() -> Array[Dictionary]:
	return [
		# ==================== SECTION 1-1: 雾麓青石径 (X: 0 ~ 3900) ====================
		{
			"id": "s11_opening_wave",
			"pts": PackedVector2Array([
				Vector2(-80.0, 512.0), Vector2(85.0, 528.0), Vector2(240.0, 538.0),
				Vector2(435.0, 522.0), Vector2(650.0, 542.0), Vector2(865.0, 525.0),
				Vector2(1015.0, 535.0), Vector2(1080.0, 538.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 0.0, "flank_r": 1.0,
		},
		{
			"id": "s11_mid_breather_wave",
			"pts": PackedVector2Array([
				Vector2(1350.0, 534.0), Vector2(1525.0, 544.0), Vector2(1745.0, 526.0),
				Vector2(1945.0, 534.0), Vector2(2110.0, 518.0), Vector2(2260.0, 524.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Hidden Seal #1 High Rounded Stone Spire (`1895..1995, Y=458`, 76px above valley floor -> unjumpable without extreme right sun >= 154° back-shadow!)
		{
			"id": "s11_hidden1_spire_knoll",
			"pts": PackedVector2Array([
				Vector2(1895.0, 466.0), Vector2(1922.0, 460.0), Vector2(1945.0, 458.0),
				Vector2(1968.0, 460.0), Vector2(1995.0, 466.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 3.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s11b_central_solitary_stone",
			"pts": PackedVector2Array([
				Vector2(2585.0, 496.0), Vector2(2620.0, 488.0), Vector2(2650.0, 486.0),
				Vector2(2682.0, 488.0), Vector2(2715.0, 495.0),
			]),
			"style": 1.0, "one_way": false, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s11_summit_to_s12_descent",
			"pts": PackedVector2Array([
				Vector2(3060.0, 418.0), Vector2(3210.0, 408.0), Vector2(3420.0, 416.0),
				Vector2(3640.0, 404.0), Vector2(3860.0, 418.0), Vector2(4080.0, 444.0),
				Vector2(4320.0, 474.0), Vector2(4560.0, 492.0), Vector2(4780.0, 472.0),
				Vector2(4960.0, 470.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},

		# ==================== SECTION 1-2: 幽谷双松 (X: 3900 ~ 7800) ====================
		{
			"id": "s12_valley_step_a",
			"pts": PackedVector2Array([
				Vector2(4935.0, 508.0), Vector2(4995.0, 505.0), Vector2(5055.0, 510.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s12_valley_shoal_west",
			"pts": PackedVector2Array([
				Vector2(5015.0, 548.0), Vector2(5095.0, 574.0), Vector2(5155.0, 580.0), Vector2(5195.0, 582.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 2.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s12a_bird_shoal_island",
			"pts": PackedVector2Array([
				Vector2(5395.0, 582.0), Vector2(5465.0, 576.0), Vector2(5515.0, 578.0),
				Vector2(5575.0, 575.0), Vector2(5635.0, 581.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 2.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Hidden Seal #2 Shoal Overhanging Branch Ledge (`5700..5810, Y=484`, 96px above shoal -> reachable via Spirit Bird bending shoal soft branch!)
		{
			"id": "s12_hidden2_branch_ledge",
			"pts": PackedVector2Array([
				Vector2(5700.0, 488.0), Vector2(5755.0, 484.0), Vector2(5810.0, 488.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s12_return_to_high_cliff",
			"pts": PackedVector2Array([
				Vector2(5835.0, 580.0), Vector2(5935.0, 572.0), Vector2(6055.0, 534.0),
				Vector2(6175.0, 494.0), Vector2(6275.0, 476.0), Vector2(6340.0, 476.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 2.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s12b_central_mist_crag",
			"pts": PackedVector2Array([
				Vector2(6795.0, 480.0), Vector2(6825.0, 474.0), Vector2(6845.0, 473.0),
				Vector2(6870.0, 474.0), Vector2(6895.0, 480.0),
			]),
			"style": 1.0, "one_way": false, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s12_east_to_s13_low_pavilion",
			"pts": PackedVector2Array([
				Vector2(7340.0, 475.0), Vector2(7490.0, 466.0), Vector2(7660.0, 478.0),
				Vector2(7840.0, 484.0), Vector2(8040.0, 514.0), Vector2(8240.0, 558.0),
				Vector2(8390.0, 586.0), Vector2(8520.0, 590.0), Vector2(8715.0, 590.0),
				Vector2(8775.0, 624.0), Vector2(8835.0, 662.0), Vector2(8945.0, 664.0),
				Vector2(9024.0, 664.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 0.0,
		},

		# ==================== SECTION 1-3: 穿洞云门崖 (X: 7800 ~ 11600) ====================
		# Lower Cavern-Mouth Meadow (`9025 -> 9535` visible mesh dissolves softly into mist before Cloud-Gate left leg -> zero horizontal line under arch!)
		{
			"id": "s13_cavern_mouth_lower_meadow",
			"pts": PackedVector2Array([
				Vector2(9025.0, 556.0), Vector2(9150.0, 558.0), Vector2(9215.0, 588.0),
				Vector2(9290.0, 596.0), Vector2(9465.0, 598.0), Vector2(9535.0, 610.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Invisible Physics Floor inside Cloud-Gate Cavern Belly (`9445..10060, Y=596`, 0 visible bottom line!)
		{
			"id": "s13_cavern_belly_physics_floor",
			"pts": PackedVector2Array([
				Vector2(9445.0, 596.0), Vector2(9750.0, 596.0), Vector2(10060.0, 596.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Upper Cloud-Gate Hook Approach Ramp (`one_way` stone slope starting at `9195, Y=522` -> 20px jump margin from `(9145, 558)` & rises to `9648, Y=412`!)
		{
			"id": "s13_cloud_gate_upper_ramp",
			"pts": PackedVector2Array([
				Vector2(9195.0, 522.0), Vector2(9255.0, 520.0), Vector2(9385.0, 474.0),
				Vector2(9535.0, 424.0), Vector2(9648.0, 412.0),
			]),
			"style": 0.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		# Hidden Seal #3 Dark Cavern Belly Upper Niche (`9805..9885, Y=482`, physics-only inside cavern belly!)
		{
			"id": "s13_hidden3_cavern_niche",
			"pts": PackedVector2Array([
				Vector2(9805.0, 485.0), Vector2(9845.0, 482.0), Vector2(9888.0, 486.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# 1-3b Central Cavern-Top Solid Rock Ridge (`9682..9716, Y=354`, physics-only on `cloud_arch_cliff_gris.png` arch crown!)
		{
			"id": "s13b_cavern_top_central_ridge",
			"pts": PackedVector2Array([
				Vector2(9682.0, 357.0), Vector2(9698.0, 354.0), Vector2(9716.0, 354.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# High Cliff Solitary Pavilion Summit (`10120, Y=286`) & Grand Wavy Descent into Section 1-4 (`-> 13255, Y=536`)
		{
			"id": "s13_high_pavilion_to_s14_wave_hills",
			"pts": PackedVector2Array([
				Vector2(10120.0, 286.0), Vector2(10240.0, 284.0), Vector2(10360.0, 286.0),
				Vector2(10560.0, 288.0), Vector2(10820.0, 332.0), Vector2(11120.0, 396.0),
				Vector2(11420.0, 458.0), Vector2(11680.0, 498.0), Vector2(11920.0, 520.0),
				Vector2(12160.0, 502.0), Vector2(12420.0, 530.0), Vector2(12680.0, 506.0),
				Vector2(12940.0, 524.0), Vector2(13135.0, 520.0), Vector2(13255.0, 536.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 1.0,
		},

		# ==================== SECTION 1-4: 残塔古渡 · 一画双时 & 卷尾大绝壁 (X: 11600 ~ 15600) ====================
		# Permanent Pagoda 1st-Floor Stone Terrace (`13565..13710, Y=536`, physics-only under pagoda colonnade)
		{
			"id": "s14a_pagoda_base_terrace",
			"pts": PackedVector2Array([
				Vector2(13565.0, 536.0), Vector2(13640.0, 536.0), Vector2(13710.0, 536.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Permanent Pagoda Mid-Tier East Stone Gallery (`13815..13885, Y=326` = 210px climb!) + East Steps onto Grand Flying Bridge West Pier
		{
			"id": "s14_pagoda_mid_east_gallery",
			"pts": PackedVector2Array([
				Vector2(13815.0, 326.0), Vector2(13855.0, 326.0), Vector2(13885.0, 328.0),
				Vector2(13918.0, 386.0), Vector2(13952.0, 462.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Permanent West-Wing Mid-Tier Balcony (`13530..13758, Y=426`) branching left off mid-pagoda climb toward Hidden Seal #4!
		{
			"id": "s14_west_wing_balcony",
			"pts": PackedVector2Array([
				Vector2(13530.0, 426.0), Vector2(13640.0, 426.0), Vector2(13758.0, 426.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 0.0, "flank_l": 1.0, "flank_r": 1.0, "visible_mesh": false,
		},
		# Hidden Seal #4 High West Finial Stone Ledge (`13135..13192, Y=326`, reached via frozen Morning pad + collapsed Dusk upper beam!)
		{
			"id": "s14_seal4_finial_ledge",
			"pts": PackedVector2Array([
				Vector2(13135.0, 328.0), Vector2(13165.0, 326.0), Vector2(13195.0, 328.0),
			]),
			"style": 1.0, "one_way": true, "ground_mode": 3.0, "flank_l": 1.0, "flank_r": 1.0,
		},
		{
			"id": "s14_gate_promontory_to_finale_cliff",
			"pts": PackedVector2Array([
				Vector2(14460.0, 432.0), Vector2(14540.0, 432.0), Vector2(14635.0, 436.0),
				Vector2(14765.0, 476.0), Vector2(14915.0, 518.0), Vector2(15055.0, 533.0),
				Vector2(15175.0, 535.0), Vector2(15360.0, 536.0), Vector2(15640.0, 538.0),
			]),
			"style": 0.0, "one_way": false, "ground_mode": 1.0, "flank_l": 1.0, "flank_r": 0.0,
		},
	]


## Continuous soft-edged pale-ink receiving mist cliffs placed behind EVERY shadow-bridge chasm (`0` void shadows!)
static func get_receiving_mist_cliffs() -> Array[Dictionary]:
	return [
		# 1-1a First Sun-Shadow Mist-Cliff Gap (`1080 .. 1350`)
		{"id": "rc_1_1a", "center_x": 1215.0, "top_y": 235.0, "width": 760.0, "height": 565.0, "variant": 0, "alpha": 0.66},
		# 1-1 Hidden #1 Left Spire Back-Shadow Receiving Mist Cliff (`1880 .. 2260`)
		{"id": "rc_1_1_spire", "center_x": 2065.0, "top_y": 210.0, "width": 640.0, "height": 560.0, "variant": 2, "alpha": 0.56},
		# 1-1b Dual-Segment Solitary-Stone Reversal Chasm (`2260 .. 3060`)
		{"id": "rc_1_1b_left", "center_x": 2465.0, "top_y": 195.0, "width": 820.0, "height": 605.0, "variant": 1, "alpha": 0.66},
		{"id": "rc_1_1b_right", "center_x": 2885.0, "top_y": 175.0, "width": 840.0, "height": 625.0, "variant": 2, "alpha": 0.68},
		# 1-2a Valley Shoal Complementary Low-Sun Creek Crossings & Hidden #2 Soft Branch (`5120 .. 5980`)
		{"id": "rc_1_2a_shoal", "center_x": 5545.0, "top_y": 275.0, "width": 1160.0, "height": 525.0, "variant": 0, "alpha": 0.60},
		# 1-2b High-Cliff Dual-Pine Wide Abyss (`6340 .. 7340`)
		{"id": "rc_1_2b_left", "center_x": 6610.0, "top_y": 160.0, "width": 880.0, "height": 640.0, "variant": 0, "alpha": 0.66},
		{"id": "rc_1_2b_right", "center_x": 7115.0, "top_y": 168.0, "width": 880.0, "height": 632.0, "variant": 1, "alpha": 0.66},
		# 1-3a Short Sunlight Pine-Shadow Bridge Outside Low Pavilion (`8760 .. 9025`)
		{"id": "rc_1_3a", "center_x": 8890.0, "top_y": 265.0, "width": 720.0, "height": 535.0, "variant": 2, "alpha": 0.64},
		# 1-3b Inner Dark Cavern Belly Wall behind Hidden #3 Niche + Right-Span Mist Cliff (`9640 .. 10280`)
		{"id": "rc_1_3b_cavern_inner", "center_x": 9765.0, "top_y": 335.0, "width": 520.0, "height": 445.0, "variant": 0, "alpha": 0.56},
		{"id": "rc_1_3b_east", "center_x": 9960.0, "top_y": 145.0, "width": 760.0, "height": 625.0, "variant": 1, "alpha": 0.66},
		# 1-4 Distant Misty Gorge Peak behind Flying Bridge (`14250`)
		{"id": "rc_1_4_gorge_peak", "center_x": 14250.0, "top_y": 215.0, "width": 740.0, "height": 585.0, "variant": 0, "alpha": 0.46},
	]


## Restrained GRIS Rounded Pale-Ink Pebbles (`圆润淡墨小孤石` + `1-2a` shoreline stones!)
static func get_rounded_pebble_accents() -> Array[Vector3]:
	return [
		Vector3(415.0, 526.0, 0.88),
		Vector3(1745.0, 528.0, 0.94),
		Vector3(2632.0, 490.0, 0.78),
		Vector3(4360.0, 478.0, 0.90),
		# 1-2a Valley Shoal river-shoreline rounded stone clusters (natural watercolor bank transition!)
		Vector3(5178.0, 588.0, 0.82),
		Vector3(5416.0, 587.0, 0.76),
		Vector3(5618.0, 587.0, 0.80),
		Vector3(5854.0, 586.0, 0.84),
		Vector3(7515.0, 470.0, 0.86),
		Vector3(9215.0, 566.0, 0.84),
		Vector3(12110.0, 508.0, 0.92),
	]


## Smooth GRIS Vista Camera Zoom Factor (`0.0` = normal `0.88`, `1.0` = wide vista `0.71`)
static func compute_vista_blend(wx: float) -> float:
	var v_11_summit := smoothstep(3040.0, 3320.0, wx) * (1.0 - smoothstep(3740.0, 4060.0, wx)) * 0.65
	var v_12_valley := smoothstep(4620.0, 5040.0, wx) * (1.0 - smoothstep(7420.0, 7820.0, wx))
	var v_13_pavilion := smoothstep(9620.0, 9980.0, wx) * (1.0 - smoothstep(10980.0, 11420.0, wx)) * 0.88
	var v_14_pagoda := smoothstep(11620.0, 12120.0, wx)
	return clampf(maxf(maxf(v_11_summit, v_12_valley), maxf(v_13_pavilion, v_14_pagoda)), 0.0, 1.0)


## `level-design` Pattern 2 & 3: Reachability Graph & Sawtooth Pacing Data (including Hidden Seals #1~#3!)
const ROOMS := {
	"r11_start": {"grants": ["sun_dial"], "exits": {"r11a_crossed": ["sun_dial"]}},
	"r11a_crossed": {"grants": [], "exits": {"r11_start": [], "r11b_stone": ["sun_dial"], "r11_seal_1": ["sun_dial", "sun_reversal_mastery"]}},
	"r11b_stone": {"grants": [], "exits": {"r11a_crossed": ["sun_dial"], "r11_summit": ["sun_dial"]}},
	"r11_summit": {"grants": ["sun_reversal_mastery"], "exits": {"r11b_stone": ["sun_dial"], "r12_west_lock": []}},
	"r11_seal_1": {"grants": ["seal_1"], "exits": {"r11a_crossed": []}},
	"r12_west_lock": {"grants": [], "exits": {"r12_shoal_west": []}},
	"r12_shoal_west": {"grants": [], "exits": {"r12_west_lock": [], "r12_bird_island": ["sun_dial"]}},
	"r12_bird_island": {"grants": ["spirit_bird"], "exits": {"r12_shoal_west": ["sun_dial"], "r12_seal_2": ["sun_dial", "spirit_bird"], "r12_dual_pine_west": ["sun_dial"]}},
	"r12_seal_2": {"grants": ["seal_2"], "exits": {"r12_bird_island": []}},
	"r12_dual_pine_west": {"grants": [], "exits": {"r12_bird_island": [], "r12_dual_pine_crag": ["sun_dial", "spirit_bird"]}},
	"r12_dual_pine_crag": {"grants": [], "exits": {"r12_dual_pine_west": ["sun_dial", "spirit_bird"], "r13_low_pavilion": ["sun_dial", "spirit_bird"]}},
	"r13_low_pavilion": {"grants": ["cinnabar_lantern"], "exits": {"r13a_crossed": ["sun_dial", "spirit_bird", "cinnabar_lantern"]}},
	"r13a_crossed": {"grants": [], "exits": {"r13_low_pavilion": ["sun_dial"], "r13_seal_3": ["cinnabar_lantern"], "r13_hook_ledge": ["cinnabar_lantern"]}},
	"r13_seal_3": {"grants": ["seal_3"], "exits": {"r13a_crossed": []}},
	"r13_hook_ledge": {"grants": [], "exits": {"r13a_crossed": [], "r13_cavern_ridge": ["cinnabar_lantern"]}},
	"r13_cavern_ridge": {"grants": [], "exits": {"r13_hook_ledge": [], "r13_high_pavilion": ["sun_dial", "spirit_bird", "cinnabar_lantern"]}},
	"r13_high_pavilion": {"grants": ["dual_era_sight"], "exits": {"r14_pagoda_approach": []}},
	"r14_pagoda_approach": {"grants": [], "exits": {"r14a_pagoda_terrace": ["sun_dial", "dual_era_sight"]}},
	"r14a_pagoda_terrace": {"grants": [], "exits": {"r14_pagoda_approach": ["sun_dial"], "r14_pagoda_mid_gallery": ["sun_dial", "dual_era_sight"]}},
	"r14_pagoda_mid_gallery": {"grants": ["time_anchor_mastery"], "exits": {"r14a_pagoda_terrace": [], "r14_seal_4": ["sun_dial", "cinnabar_lantern", "time_anchor_mastery"], "r14b_flying_bridge": ["sun_dial", "spirit_bird", "cinnabar_lantern", "time_anchor_mastery"]}},
	"r14_seal_4": {"grants": ["seal_4"], "exits": {"r14_pagoda_mid_gallery": []}},
	"r14b_flying_bridge": {"grants": [], "exits": {"r14_pagoda_mid_gallery": ["sun_dial"], "r14_finale_cliff": ["sun_dial", "spirit_bird", "cinnabar_lantern", "time_anchor_mastery"]}},
	"r14_finale_cliff": {"grants": ["mountain_mirror"], "exits": {"r14b_flying_bridge": [], "vol2_taohuayuan_3d": ["mountain_mirror"]}},
	"vol2_taohuayuan_3d": {"grants": [], "exits": {"r14_finale_cliff": []}},
}

const BEATS := [
	{"name": "1-1 Opening Wavy Breather", "x_range": Vector2(0.0, 1080.0), "intensity": 0.18, "teaches": "move_jump"},
	{"name": "1-1a First Mist-Cliff Sun Bridge", "x_range": Vector2(1080.0, 1350.0), "intensity": 0.38, "teaches": "sun_shadow_bridge"},
	{"name": "1-1 Mid Wavy Breather", "x_range": Vector2(1350.0, 2260.0), "intensity": 0.22, "teaches": ""},
	{"name": "1-1b Solitary Stone Sun Reversal & Seal #1", "x_range": Vector2(2260.0, 3060.0), "intensity": 0.72, "teaches": "sun_full_arc_reversal"},
	{"name": "1-1 Summit Waterfall Vista & Descent", "x_range": Vector2(3060.0, 4960.0), "intensity": 0.20, "teaches": ""},
	{"name": "1-2a Valley Shoal Rescue Bird & Seal #2", "x_range": Vector2(4960.0, 5835.0), "intensity": 0.52, "teaches": "lock_and_key_bird"},
	{"name": "1-2 Pre-Abyss Climb Rest", "x_range": Vector2(5835.0, 6340.0), "intensity": 0.26, "teaches": ""},
	{"name": "1-2b Dual-Pine High-Cliff Relay", "x_range": Vector2(6340.0, 7340.0), "intensity": 0.78, "teaches": "bird_bend_branch"},
	{"name": "1-3 Scenic Descent to Low Pavilion", "x_range": Vector2(7340.0, 8760.0), "intensity": 0.22, "teaches": "cinnabar_lantern"},
	{"name": "1-3a Shadow-Dissolve Wordless Aha", "x_range": Vector2(8760.0, 9440.0), "intensity": 0.28, "teaches": "strong_light_dissolve"},
	{"name": "1-3b Cloud-Gate Cavern Ridge & Bird Ferry Climax", "x_range": Vector2(9440.0, 10360.0), "intensity": 0.88, "teaches": "point_light_3x_and_bird_ferry"},
	{"name": "1-3 High Pavilion & 1-4 Wavy Hills Breather", "x_range": Vector2(10360.0, 13245.0), "intensity": 0.16, "teaches": ""},
	{"name": "1-4a Pre-Pagoda Morning Bridge & Dusk Ruin Door", "x_range": Vector2(13245.0, 13815.0), "intensity": 0.48, "teaches": "dual_era_sun_flow"},
	{"name": "1-4 Pagoda Mid-Tier Gallery & Seal #4 Breather", "x_range": Vector2(13815.0, 13965.0), "intensity": 0.24, "teaches": "ground_lantern_time_anchor"},
	{"name": "1-4b Time-Anchor Flying Bridge & Pass Gate Climax", "x_range": Vector2(13965.0, 14580.0), "intensity": 0.92, "teaches": "bird_lantern_time_anchor"},
	{"name": "1-4 Finale Approach & Ancient Mirror", "x_range": Vector2(14580.0, 15600.0), "intensity": 0.30, "teaches": "ancient_mirror"},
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
