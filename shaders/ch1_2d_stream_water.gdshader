shader_type canvas_item;

// Northern Song Deep-Valley Clear Celadon-Jade Spring Stream Shader (`shaders/ch1_2d_stream_water.gdshader`)
// - 100% NaN-safe (`pow(max(..., 0.0001), exp)` preventing GPU fast-math `sin`/`cos` < -1.0 underflow NaN!)
// - Translucent celadon-jade valley stream water harmonizing with GRIS x Northern Song watercolor palette!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 u_shallow_col : source_color = vec4(0.725, 0.798, 0.778, 0.90);
uniform vec4 u_deep_col : source_color = vec4(0.455, 0.575, 0.568, 0.98);
uniform float u_flow_speed = 0.34;

varying vec2 v_wpos;

float sw_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sw_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(sw_hash(i), sw_hash(i + vec2(1.0, 0.0)), u.x),
		mix(sw_hash(i + vec2(0.0, 1.0)), sw_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sw_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.52;
	for (int i = 0; i < 3; i++) {
		v += a * sw_noise(p);
		p = p * 2.07 + vec2(7.3, 19.1);
		a *= 0.48;
	}
	return v;
}

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float t = TIME * u_flow_speed;
	float depth_v = clamp(UV.y, 0.0, 1.0);
	float mist_n = sw_fbm(vec2(v_wpos.x * 0.0075 - t * 0.14, v_wpos.y * 0.024));
	float mist_n2 = sw_noise(vec2(v_wpos.x * 0.016 + t * 0.10, v_wpos.y * 0.042));
	float left_fade = smoothstep(0.0, 0.24 + (mist_n - 0.5) * 0.09, UV.x);
	float right_fade = smoothstep(1.0, 0.56 + (mist_n - 0.5) * 0.13 + (mist_n2 - 0.5) * 0.06, UV.x);
	float edge_x = left_fade * right_fade;
	float top_fade = smoothstep(0.0, 0.16 + (mist_n2 - 0.5) * 0.05, depth_v);
	float bot_fade = smoothstep(1.0, 0.38 + (mist_n - 0.5) * 0.10, depth_v);

	vec3 water_col = mix(u_shallow_col.rgb, u_deep_col.rgb, smoothstep(0.05, 0.85, depth_v));

	vec2 peb_uv = vec2(v_wpos.x * 0.045, v_wpos.y * 0.088);
	float peb_n1 = sw_noise(peb_uv);
	float peb_n2 = sw_noise(peb_uv * 1.85 + vec2(4.1, 8.7));
	float pebble = smoothstep(0.58, 0.80, peb_n1 * 0.62 + peb_n2 * 0.38);
	float shallow_zone = (1.0 - smoothstep(0.08, 0.48, depth_v)) * smoothstep(0.02, 0.14, depth_v);
	vec3 peb_tint = mix(vec3(0.52, 0.57, 0.54), vec3(0.68, 0.66, 0.60), peb_n2);
	water_col = mix(water_col, peb_tint, pebble * shallow_zone * 0.36);

	float wave_warp = sw_fbm(vec2(v_wpos.x * 0.008 - t * 0.45, v_wpos.y * 0.032));
	float wave_phase = v_wpos.y * 0.24 + sin(v_wpos.x * 0.022 - t * 1.3 + wave_warp * 4.2) * 1.35;
	float ripple_base = clamp(0.5 + 0.5 * sin(wave_phase), 0.0001, 1.0);
	float ripple_line = pow(ripple_base, 7.0);
	float ripple_mask = smoothstep(0.32, 0.68, sw_noise(vec2(v_wpos.x * 0.014 - t * 0.6, v_wpos.y * 0.05)));

	water_col = mix(water_col, vec3(0.91, 0.93, 0.90), ripple_line * ripple_mask * max(0.0, 0.42 - depth_v * 0.14));
	float dark_base = clamp(0.5 + 0.5 * cos(wave_phase * 0.85 + 1.1), 0.0001, 1.0);
	float dark_thread = pow(dark_base, 9.0) * ripple_mask;
	water_col = mix(water_col, vec3(0.30, 0.41, 0.42), dark_thread * 0.24);

	vec3 paper = texture(u_paper_tile, v_wpos / 360.0).rgb;
	water_col += (paper - vec3(0.937, 0.922, 0.878)) * 0.20;

	// Soft warm Xuan-mist color attenuation into left/right banks & valley mist floor (zero vertical edge!)
	vec3 bank_mist = vec3(0.944, 0.930, 0.895);
	float mist_envelope = edge_x * bot_fade;
	water_col = mix(bank_mist, water_col, smoothstep(0.0, 0.78, mist_envelope));

	float alpha = mix(u_shallow_col.a, u_deep_col.a, smoothstep(0.08, 0.55, depth_v)) * top_fade * mist_envelope;
	COLOR = vec4(clamp(water_col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
