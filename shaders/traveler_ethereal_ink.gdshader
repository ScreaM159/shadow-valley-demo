shader_type spatial;
render_mode blend_mix, depth_draw_never, depth_test_default, cull_back, unshaded;

global uniform float u_flat_2d;
global uniform vec3 u_sun_dir;
global uniform vec3 u_lantern_world_pos;
global uniform float u_lantern_lit;

uniform sampler2D u_ink_pattern_map : source_color, filter_linear_mipmap, repeat_enable;
uniform float u_has_pattern_map = 1.0;
uniform float u_center_alpha : hint_range(0.30, 0.95) = 0.74;
uniform float u_ink_pattern_strength : hint_range(0.0, 1.6) = 1.05;

uniform vec3 u_wash_light_col : source_color = vec3(0.867, 0.839, 0.780);
uniform vec3 u_wash_mid_col : source_color = vec3(0.486, 0.518, 0.537);
uniform vec3 u_mountain_ink_col : source_color = vec3(0.259, 0.294, 0.318);
uniform vec3 u_edge_ink_col : source_color = vec3(0.118, 0.141, 0.161);
uniform vec3 u_hood_dark_col : source_color = vec3(0.071, 0.086, 0.098);
uniform vec3 u_boot_ink_col : source_color = vec3(0.196, 0.224, 0.247);
uniform vec3 u_lantern_tint_col : source_color = vec3(0.910, 0.353, 0.173);

varying vec3 v_local_pos;
varying vec3 v_world_pos;
varying vec3 v_world_normal;
varying vec4 v_mask;

float eth_hash31(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yxz + 33.33);
	return fract((p.x + p.y) * p.z);
}

float eth_value_noise3d(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	vec3 u = f * f * (3.0 - 2.0 * f);
	float n000 = eth_hash31(i + vec3(0.0, 0.0, 0.0));
	float n100 = eth_hash31(i + vec3(1.0, 0.0, 0.0));
	float n010 = eth_hash31(i + vec3(0.0, 1.0, 0.0));
	float n110 = eth_hash31(i + vec3(1.0, 1.0, 0.0));
	float n001 = eth_hash31(i + vec3(0.0, 0.0, 1.0));
	float n101 = eth_hash31(i + vec3(1.0, 0.0, 1.0));
	float n011 = eth_hash31(i + vec3(0.0, 1.0, 1.0));
	float n111 = eth_hash31(i + vec3(1.0, 1.0, 1.0));
	float nx00 = mix(n000, n100, u.x);
	float nx10 = mix(n010, n110, u.x);
	float nx01 = mix(n001, n101, u.x);
	float nx11 = mix(n011, n111, u.x);
	return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float eth_wash_fbm(vec3 local_p, vec3 world_p, float t) {
	vec3 p_broad = local_p * 3.6 + vec3(0.0, -t * 0.04, 0.0);
	vec3 p_fine = local_p * 9.8 + world_p * 0.85;
	float f1 = eth_value_noise3d(p_broad);
	float f2 = eth_value_noise3d(p_broad * 2.13 + vec3(4.7, 2.3, 8.1));
	float f3 = eth_value_noise3d(p_fine);
	return clamp(f1 * 0.54 + f2 * 0.30 + f3 * 0.16, 0.0, 1.0);
}

float eth_hem_feather(vec3 local_p, float mask_b) {
	if (mask_b <= 0.82) {
		return 1.0;
	}
	float feather_zone = smoothstep(0.82, 1.00, mask_b);
	vec3 brush_coord = vec3(local_p.x * 26.0, local_p.y * 5.6, local_p.z * 26.0);
	float streak1 = eth_value_noise3d(brush_coord);
	float streak2 = eth_value_noise3d(brush_coord * 2.4 + vec3(11.3, 3.7, 7.9));
	float blotch = eth_value_noise3d(local_p * 7.2 + vec3(2.1, 5.4, 9.2));
	float brush_tex = streak1 * 0.54 + streak2 * 0.28 + blotch * 0.18;
	float fade_curve = 1.0 - smoothstep(0.10 + brush_tex * 0.56, 0.92 + brush_tex * 0.16, feather_zone);
	return clamp(fade_curve, 0.0, 1.0);
}

void vertex() {
	v_local_pos = VERTEX;
	v_mask = COLOR;
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 n_view = normalize(NORMAL);
	vec3 v_view = normalize(VIEW);
	vec3 wn = normalize(v_world_normal);

	float rim = clamp(1.0 - abs(dot(n_view, v_view)), 0.0, 1.0);

	float wash_noise = eth_wash_fbm(v_local_pos, v_world_pos, TIME);
	float fine_granule = eth_value_noise3d(v_local_pos * 24.0);
	float feibai_coarse = eth_value_noise3d(vec3(v_local_pos.x * 46.0, v_local_pos.y * 11.5, v_local_pos.z * 46.0));
	float feibai_fine = eth_value_noise3d(vec3(v_local_pos.x * 96.0, v_local_pos.y * 22.0, v_local_pos.z * 96.0));
	float feibai_fiber = clamp(feibai_coarse * 0.62 + feibai_fine * 0.38, 0.0, 1.0);
	float silk_weave = 0.5 + 0.5 * sin(v_local_pos.y * 420.0 + feibai_coarse * 3.0);

	float atlas_ink_density = 0.0;
	if (u_has_pattern_map > 0.5) {
		vec3 tex_lin = texture(u_ink_pattern_map, UV).rgb;
		float tex_perceptual = pow(clamp(dot(tex_lin, vec3(0.299, 0.587, 0.114)), 0.0001, 1.0), 0.4545);
		atlas_ink_density = clamp((0.855 - tex_perceptual) / 0.74, 0.0, 1.0);
	}

	float cavity_dark = clamp(1.0 - v_mask.a, 0.0, 1.0);
	float br_d = (wash_noise - 0.535) / 0.040;
	float backrun_bloom = exp(-(br_d * br_d)) * 0.22;
	float dry_crease_rub = cavity_dark * smoothstep(0.36, 0.80, feibai_fiber) * 0.42;
	float pattern_ink = clamp(
		(atlas_ink_density * (0.84 + 0.32 * feibai_fiber) + backrun_bloom + dry_crease_rub) * u_ink_pattern_strength,
		0.0,
		1.0
	);

	vec3 sun_d = length(u_sun_dir) > 0.01 ? normalize(u_sun_dir) : normalize(vec3(0.45, 0.62, 0.64));
	float sun_half_lambert = clamp(dot(wn, sun_d) * 0.38 + 0.62, 0.0, 1.0);
	float base_cloth_shade = clamp(
		0.18 + 0.30 * wash_noise + 0.24 * (1.0 - sun_half_lambert) + 0.30 * cavity_dark + (silk_weave - 0.5) * 0.05,
		0.0,
		1.0
	);

	vec3 ink_color = mix(u_wash_light_col, u_wash_mid_col, base_cloth_shade);
	ink_color = mix(ink_color, u_mountain_ink_col, smoothstep(0.08, 0.56, pattern_ink) * 0.86);
	ink_color = mix(ink_color, u_edge_ink_col, smoothstep(0.50, 0.92, pattern_ink) * 0.90);

	// 3-tier "上实下虚、随风化墨" stratified opacity
	float opacity_scale = u_center_alpha / 0.74;
	float t_skirt = smoothstep(0.05, 0.23, v_mask.b);
	float t_cloak_tail = smoothstep(0.34, 0.66, v_mask.b);
	float stratified_center = mix(0.745, 0.640, t_skirt);
	stratified_center = mix(stratified_center, 0.405, t_cloak_tail);

	float tail_feibai_mod = t_cloak_tail * (feibai_fiber - 0.50) * 0.10;
	float zone_center_alpha = clamp(
		stratified_center * opacity_scale + (wash_noise - 0.50) * 0.045 + pattern_ink * 0.048 + tail_feibai_mod,
		0.16,
		0.93
	);

	float rim_curve = pow(rim, 1.85);
	float capillary_line = smoothstep(0.64, 0.90, rim + (wash_noise - 0.5) * 0.10);
	float crease_stroke = smoothstep(0.34, 0.60, cavity_dark) * 0.56;
	float raw_edge_weight = clamp(
		max(mix(rim_curve, capillary_line, 0.26) * (0.88 + 0.20 * fine_granule), crease_stroke),
		0.0,
		1.0
	);

	ink_color = mix(ink_color, u_edge_ink_col, smoothstep(0.14, 0.86, raw_edge_weight + cavity_dark * 0.24));
	float rim_target_alpha = mix(mix(0.89, 0.95, fine_granule), 0.59, t_cloak_tail * 0.88);
	float eff_edge_weight = raw_edge_weight * mix(0.68, 0.36, t_cloak_tail);
	float alpha = mix(zone_center_alpha, rim_target_alpha, eff_edge_weight);

	// Boot grounding
	float boot_mask = smoothstep(0.15, 0.80, v_mask.g);
	if (boot_mask > 0.001) {
		float boot_alpha_target = mix(0.87, 0.935, 0.50 * wash_noise + 0.50 * rim_curve);
		alpha = mix(alpha, max(alpha, boot_alpha_target), boot_mask);
		ink_color = mix(ink_color, mix(u_boot_ink_col, u_edge_ink_col, 0.50 * rim_curve), boot_mask * 0.62);
	}

	// Vermilion lantern warm watercolor rim glow when has_lantern is active
	if (u_lantern_lit > 0.01) {
		vec3 to_lantern = u_lantern_world_pos - v_world_pos;
		float lantern_dist = length(to_lantern);
		vec3 lantern_dir = to_lantern / max(lantern_dist, 1e-4);
		float ndl_lantern = clamp(dot(wn, lantern_dir) * 0.82 + 0.18, 0.0, 1.0);
		float dist_atten = pow(smoothstep(1.25, 0.18, lantern_dist), 1.55);
		float rim_boost = 0.28 + 0.72 * pow(rim, 1.25);
		float hood_exclude = 1.0 - smoothstep(0.20, 0.55, v_mask.r);
		float ink_preserve = 1.0 - 0.36 * smoothstep(0.45, 0.90, pattern_ink);
		float warm_wash = clamp(
			dist_atten * ndl_lantern * rim_boost * u_lantern_lit * hood_exclude * ink_preserve * (0.86 + 0.24 * wash_noise),
			0.0,
			0.46
		);
		ink_color = mix(ink_color, u_lantern_tint_col, warm_wash);
		alpha = clamp(alpha + warm_wash * 0.05, 0.0, 0.98);
	}

	// Hood interior faceless shadow cavity
	float hood_mask = smoothstep(0.30, 0.64, v_mask.r);
	if (hood_mask > 0.001) {
		ink_color = mix(ink_color, u_hood_dark_col, hood_mask);
		alpha = mix(alpha, 0.975, hood_mask);
	}

	// 2D Scroll Flattening Mode (`[Tab]` u_flat_2d: 0.0 -> 1.0): flatten into crisp hand-painted 2D Song ink silhouette
	if (u_flat_2d > 0.001) {
		vec3 flat_ink = mix(vec3(0.16, 0.19, 0.21), vec3(0.09, 0.11, 0.13), clamp(pattern_ink * 0.7 + rim * 0.5, 0.0, 1.0));
		if (u_lantern_lit > 0.01) {
			float d2 = length(u_lantern_world_pos - v_world_pos);
			flat_ink = mix(flat_ink, u_lantern_tint_col, smoothstep(1.1, 0.2, d2) * 0.38 * u_lantern_lit);
		}
		ink_color = mix(ink_color, flat_ink, u_flat_2d);
		alpha = mix(alpha, 0.96, u_flat_2d);
	}

	float hem_feather = eth_hem_feather(v_local_pos, v_mask.b);
	alpha *= hem_feather;
	if (alpha < 0.015) {
		discard;
	}

	ALBEDO = ink_color;
	ALPHA = alpha;
}
