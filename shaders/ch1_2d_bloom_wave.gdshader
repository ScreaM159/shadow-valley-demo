shader_type canvas_item;
render_mode blend_mix;

// GRIS-Grade Stage-Clear Full-Screen Early-Spring Shiqing × Tender-Green Watercolor Ripple Wash
// (`shaders/ch1_2d_bloom_wave.gdshader`)
// - Pure `blend_mix` translucent mineral watercolor wave expanding radially in world space from the hero's feet!
// - ZERO `hint_screen_texture` readback -> 100% Forward+ Vulkan subpass safe & zero flicker!
// - Features an organic wet-watercolor deckle/cauliflower leading wave front (`水彩晕边前锋波纹`),
//   a secondary trailing ripple ring, and a crystal-clear Azurite-Celadon × Tender-Willow (`石青 × 嫩绿`)
//   atmospheric watercolor wash wake across slopes, mist cliffs, and foreground clouds!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_cam_offset = vec2(640.0, 360.0);
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform float u_cam_zoom = 0.88;
uniform vec2 u_wave_origin = vec2(0.0, 0.0);
uniform float u_wave_radius = 0.0;
uniform float u_wave_alpha : hint_range(0.0, 1.0) = 0.0;

float bw_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float bw_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(bw_hash(i), bw_hash(i + vec2(1.0, 0.0)), u.x),
		mix(bw_hash(i + vec2(0.0, 1.0)), bw_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float bw_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.54;
	for (int i = 0; i < 3; i++) {
		v += a * bw_noise(p);
		p = p * 2.07 + vec2(14.3, 27.9);
		a *= 0.46;
	}
	return v;
}

float sq_bw(float x) {
	return x * x;
}

vec3 sample_paper_seamless_bw(sampler2D tex, vec2 raw_uv) {
	vec2 m_uv = abs(fract(raw_uv * 0.5) * 2.0 - 1.0);
	return textureGrad(tex, m_uv, dFdx(raw_uv), dFdy(raw_uv)).rgb;
}

void fragment() {
	// Uniform seamless mirror-folded mipmap sample before early-out (ZERO 420px tile-wrap block edges!)
	float safe_zoom = max(u_cam_zoom, 0.15);
	vec2 view_world = max(u_viewport_size, vec2(1.0)) / safe_zoom;
	vec2 world_px = (UV - vec2(0.5)) * view_world + u_cam_offset;
	vec3 paper = sample_paper_seamless_bw(u_paper_tile, world_px / 460.0);

	if (u_wave_alpha <= 0.003 || u_wave_radius <= 1.0) {
		COLOR = vec4(0.0);
	} else {
		vec2 rel = world_px - u_wave_origin;
		float dist = sqrt(max(dot(rel, rel), 0.0001));
		float n_macro = bw_fbm(world_px * 0.0046 + vec2(TIME * 0.06, -TIME * 0.04));
		float n_cauli = bw_fbm(world_px * 0.015 - vec2(TIME * 0.08, 0.0));
		float n_fiber = bw_fbm(world_px * 0.042 + vec2(5.1, 8.7));
		float paper_mod = clamp((paper.r - 0.935) * 0.85 + (n_fiber - 0.5) * 0.12, -0.08, 0.09);

		// Organic liquid watercolor edge perturbation (`±74 px` wet cauliflower wave front!)
		float d_eff = dist + (n_macro - 0.5) * 96.0 + (n_cauli - 0.5) * 42.0;
		float front_w = max(58.0, 34.0 + u_wave_radius * 0.042);

		// 1. Leading wet-watercolor pigment accumulation crest (`水彩积色前锋波纹`)
		float lead_crest = exp(-sq_bw((d_eff - u_wave_radius) / front_w));
		float sharp_pigment_edge = exp(-sq_bw((d_eff - u_wave_radius - front_w * 0.32) / (front_w * 0.28)));

		// 2. Secondary harmonic trailing watercolor ripple (`内圈余波水痕`)
		float trail_r = max(12.0, u_wave_radius * 0.68);
		float trail_ripple = exp(-sq_bw((d_eff - trail_r) / (front_w * 1.15))) * 0.58;

		// 3. Translucent interior spring青绿 watercolor wash wake behind the expanding wave front
		float inside_wake = (1.0 - smoothstep(u_wave_radius - front_w * 1.4, u_wave_radius + front_w * 0.3, d_eff))
			* smoothstep(0.0, max(120.0, u_wave_radius * 0.35), d_eff);

		vec3 mineral_shiqing = vec3(0.325, 0.658, 0.642);   // 清透石青花青
		vec3 tender_willow = vec3(0.495, 0.772, 0.558);     // 早春嫩柳绿
		vec3 celadon_glaze = vec3(0.645, 0.848, 0.792);     // 淡青绿水彩洗色

		float hue_mix = clamp(n_macro * 0.75 + UV.x * 0.25, 0.0, 1.0);
		vec3 crest_col = mix(tender_willow, mineral_shiqing, hue_mix);
		crest_col = mix(crest_col, vec3(0.245, 0.575, 0.565), sharp_pigment_edge * 0.55);
		vec3 final_col = mix(celadon_glaze, crest_col, clamp(lead_crest * 0.85 + sharp_pigment_edge * 0.6 + trail_ripple * 0.5, 0.0, 1.0));
		final_col += vec3(paper_mod * 0.08);

		float raw_a = lead_crest * 0.30 + sharp_pigment_edge * 0.24 + trail_ripple * 0.16 + inside_wake * (0.11 + 0.06 * n_cauli);
		float out_a = clamp(raw_a * u_wave_alpha * (0.90 + paper_mod), 0.0, 0.52);
		COLOR = vec4(clamp(final_col, 0.0, 1.0), out_a);
	}
}
