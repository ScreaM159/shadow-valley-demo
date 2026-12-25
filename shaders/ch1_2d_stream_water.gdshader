shader_type canvas_item;

// Northern Song Deep-Valley Clear Celadon-Jade Spring Stream Shader (`shaders/ch1_2d_stream_water.gdshader`)
// Used across Section 1-4 (`X: 8000 .. 10480, Y: 564 .. 738`):
// - Completely replaces bottom white cloud-sea in 1-4 with translucent celadon-jade valley stream water,
//   submerged shallow-shoal river pebbles near the shoreline, and delicate calligraphic flowing water ripples!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 u_shallow_col : source_color = vec4(0.685, 0.768, 0.748, 0.88); // Clear shallow celadon-jade
uniform vec4 u_deep_col : source_color = vec4(0.395, 0.518, 0.515, 0.98);    // Deep valley emerald-slate stream
uniform float u_flow_speed = 0.36;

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
	float depth_v = clamp(UV.y, 0.0, 1.0);
	float edge_x = smoothstep(0.0, 0.04, UV.x) * smoothstep(1.0, 0.96, UV.x);
	float top_fade = smoothstep(0.0, 0.14, depth_v);

	// Base celadon-jade depth gradient (100% solid water to bottom of screen -> 0 white cloud-sea!)
	vec3 water_col = mix(u_shallow_col.rgb, u_deep_col.rgb, smoothstep(0.06, 0.88, depth_v));

	// Submerged rounded shallow-shoal river pebbles shimmering faintly in upper 48% of stream
	vec2 peb_uv = vec2(v_wpos.x * 0.048, v_wpos.y * 0.095);
	float peb_n1 = sw_noise(peb_uv);
	float peb_n2 = sw_noise(peb_uv * 1.85 + vec2(4.1, 8.7));
	float pebble = smoothstep(0.56, 0.78, peb_n1 * 0.62 + peb_n2 * 0.38);
	float shallow_zone = (1.0 - smoothstep(0.10, 0.56, depth_v)) * smoothstep(0.03, 0.16, depth_v);
	vec3 peb_tint = mix(vec3(0.46, 0.50, 0.47), vec3(0.64, 0.62, 0.55), peb_n2);
	water_col = mix(water_col, peb_tint, pebble * shallow_zone * 0.44);

	// Delicate Northern Song calligraphic horizontal flowing water-wave threads (`水波纹`)
	float t = TIME * u_flow_speed;
	float wave_warp = sw_fbm(vec2(v_wpos.x * 0.008 - t * 0.45, v_wpos.y * 0.032));
	float wave_phase = v_wpos.y * 0.24 + sin(v_wpos.x * 0.022 - t * 1.3 + wave_warp * 4.2) * 1.35;
	float ripple_line = pow(0.5 + 0.5 * sin(wave_phase), 7.0);
	float ripple_mask = smoothstep(0.32, 0.68, sw_noise(vec2(v_wpos.x * 0.014 - t * 0.6, v_wpos.y * 0.05)));

	// Luminous Xuan-jade surface highlight threads + subtle dark pine-ink wave trough lines
	water_col = mix(water_col, vec3(0.89, 0.92, 0.89), ripple_line * ripple_mask * (0.46 - depth_v * 0.16));
	float dark_thread = pow(0.5 + 0.5 * cos(wave_phase * 0.85 + 1.1), 9.0) * ripple_mask;
	water_col = mix(water_col, vec3(0.24, 0.34, 0.35), dark_thread * 0.30);

	// Subtle Xuan paper weave harmony
	vec3 paper = texture(u_paper_tile, v_wpos / 360.0).rgb;
	water_col += (paper - vec3(0.937, 0.922, 0.878)) * 0.22;

	float alpha = mix(u_shallow_col.a, u_deep_col.a, smoothstep(0.08, 0.55, depth_v)) * top_fade * edge_x;
	COLOR = vec4(clamp(water_col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
