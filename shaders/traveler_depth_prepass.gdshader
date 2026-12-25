shader_type spatial;
render_mode blend_mix, depth_draw_always, cull_back, unshaded;

varying vec3 v_local_pos;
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
}

void fragment() {
	float hem_keep = eth_hem_feather(v_local_pos, v_mask.b);
	if (hem_keep < 0.06) {
		discard;
	}
	ALBEDO = vec3(0.0);
	// Minimal alpha puts Pass 1 in transparent queue at priority 10 while depth_draw_always seals front depth!
	ALPHA = 0.001;
}
