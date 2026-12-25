shader_type spatial;
render_mode blend_mix, depth_draw_never, depth_test_default, cull_front, unshaded;

global uniform vec3 u_lantern_world_pos;
global uniform float u_lantern_lit;

uniform float u_outline_width_px : hint_range(0.0, 4.0) = 1.45;
uniform vec3 u_outline_color : source_color = vec3(0.118, 0.133, 0.145); // #1E2225
uniform vec3 u_lantern_warm_outline_col : source_color = vec3(0.306, 0.157, 0.114);

varying vec3 v_local_pos;
varying vec3 v_world_pos;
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

	float n_stroke = eth_value_noise3d(VERTEX * 6.2 + vec3(1.7, 3.1, 5.3));
	float n_fine = eth_value_noise3d(VERTEX * 14.5);
	float brush_pressure = 0.78 + 0.44 * (n_stroke * 0.72 + n_fine * 0.28);
	float hem_taper = 1.0 - smoothstep(0.72, 0.99, COLOR.b) * 0.72;
	float hood_taper = 1.0 - smoothstep(0.45, 0.85, COLOR.r) * 0.75;
	float brush_mod = brush_pressure * hem_taper * hood_taper;

	vec4 clip_pos = PROJECTION_MATRIX * (MODELVIEW_MATRIX * vec4(VERTEX, 1.0));
	vec3 clip_normal = mat3(PROJECTION_MATRIX) * (mat3(MODELVIEW_MATRIX) * NORMAL);
	vec2 vp = max(VIEWPORT_SIZE, vec2(64.0));
	vec2 screen_dir = clip_normal.xy * vp;
	float s_len = length(screen_dir);
	screen_dir = s_len > 1e-5 ? (screen_dir / s_len) : vec2(0.0, 1.0);
	float eff_px = u_outline_width_px * brush_mod;
	clip_pos.xy += screen_dir * (eff_px * 2.0 / vp) * clip_pos.w;
	POSITION = clip_pos;
}

void fragment() {
	if (u_outline_width_px <= 0.02) {
		discard;
	}
	float hem_fade = eth_hem_feather(v_local_pos, v_mask.b);
	float dry_grain = 0.88 + 0.12 * eth_value_noise3d(v_local_pos * 28.0);
	float alpha = clamp(0.93 * hem_fade * dry_grain, 0.0, 0.96);
	if (alpha < 0.04) {
		discard;
	}
	float d_lantern = length(u_lantern_world_pos - v_world_pos);
	float warm_rim = pow(smoothstep(0.95, 0.22, d_lantern), 1.6) * u_lantern_lit * 0.35;
	vec3 stroke_col = mix(u_outline_color, u_lantern_warm_outline_col, clamp(warm_rim, 0.0, 0.35));

	ALBEDO = stroke_col;
	ALPHA = alpha;
}
