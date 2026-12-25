shader_type canvas_item;

// L0: Cold-Pressed Raw Xuan Paper (#F2EEE4) + Dual-Frequency Rotated Subtle Fiber Sheen
// + Poetic Northern Song Warm-Gold Core & Soft Cinnabar/Amber Watercolor Halo Sun Disc
// + Phase A GRIS Benchmark (`yinggu_1_4_cantagudu_concept` 1:1 alignment):
//   Slender Pale-Gold Celestial Star-Arc (`纤细淡金星弧线`) + Connected Constellation Star-Nodes (`折线微亮淡金连星细线`)!
//   (100% NaN-safe math: zero `atan(0,0)`, guarded `pow(max(..., 0.0001), exp)` & divisions, zero hard bullseye rings!)

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 u_paper_top : source_color = vec4(0.958, 0.945, 0.912, 1.0);
uniform vec4 u_paper_bot : source_color = vec4(0.942, 0.928, 0.892, 1.0);
uniform vec2 u_sun_uv = vec2(0.32, 0.22);
uniform float u_sun_radius = 0.039;
uniform float u_sun_pulse : hint_range(0.0, 1.0) = 0.0;
uniform float u_star_arc_reveal : hint_range(0.0, 1.0) = 0.0;
uniform float u_era_dusk_tint : hint_range(0.0, 1.0) = 0.0;
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform vec2 u_cam_offset = vec2(0.0, 0.0);

float sky_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sky_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(sky_hash(i), sky_hash(i + vec2(1.0, 0.0)), u.x),
		mix(sky_hash(i + vec2(0.0, 1.0)), sky_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sky_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		v += a * sky_noise(p);
		p = p * 2.03 + vec2(17.1, 31.4);
		a *= 0.5;
	}
	return v;
}

vec2 rot2d(vec2 p, float rad) {
	float c = cos(rad);
	float s = sin(rad);
	return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

float sq_s(float x) {
	return x * x;
}

// NaN-safe distance in pixels from `p_px` to segment `(a_px, b_px)`
float sd_seg_px(vec2 p_px, vec2 a_px, vec2 b_px) {
	vec2 pa = p_px - a_px;
	vec2 ba = b_px - a_px;
	float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
	vec2 d = pa - ba * h;
	return sqrt(max(dot(d, d), 0.00001));
}

float dome_arc_v(float u) {
	float dx = max(abs(u - 0.5) * 2.0, 0.0001);
	return 0.122 + pow(dx, 1.85) * 0.142;
}

void fragment() {
	vec2 vp = max(u_viewport_size, vec2(1.0));
	vec2 px_coord = UV * vp;
	vec2 px = px_coord + u_cam_offset * 0.08;
	vec2 uv_a = rot2d(px / 512.0, 0.2967);
	vec2 uv_b = rot2d(px / 880.0, -0.5411) + vec2(0.37, 0.71);
	vec3 t_a = texture(u_paper_tile, uv_a).rgb - vec3(0.937, 0.922, 0.878);
	vec3 t_b = texture(u_paper_tile, uv_b).rgb - vec3(0.937, 0.922, 0.878);
	vec3 tile_delta = (t_a * 0.55 + t_b * 0.45);
	float paper_grain = clamp(tile_delta.r * 3.5, -0.06, 0.06);

	float wash_n = sky_fbm(UV * vec2(3.6, 2.2) + u_cam_offset * 0.00006);
	vec3 top_eff = mix(u_paper_top.rgb, vec3(0.896, 0.920, 0.922), u_era_dusk_tint * 0.85);
	vec3 bot_eff = mix(u_paper_bot.rgb, vec3(0.926, 0.930, 0.912), u_era_dusk_tint * 0.80);
	vec3 col = mix(top_eff, bot_eff, clamp(UV.y * 0.86 + wash_n * 0.12, 0.0, 1.0));
	col += tile_delta * 0.22;

	// Whisper-light pale celadon-mist sky wash in upper-right/top (deepens gently into cool twilight celadon in 1-4 Dusk!)
	float sky_celadon = smoothstep(0.52, 0.0, UV.y) * ((0.018 + 0.014 * wash_n) + u_era_dusk_tint * 0.045);
	col = mix(col, mix(vec3(0.835, 0.862, 0.855), vec3(0.775, 0.832, 0.842), u_era_dusk_tint), sky_celadon);

	// Safe aspect-corrected radial vector (ZERO `atan(0,0)` NaN at sun center!)
	vec2 aspect = vec2(vp.x / max(vp.y, 1.0), 1.0);
	vec2 d_vec = (UV - u_sun_uv) * aspect;
	float dist = sqrt(max(dot(d_vec, d_vec), 0.0000001));
	vec2 dir_unit = d_vec / max(dist, 0.0001);
	float r_base = max(u_sun_radius, 0.005);

	// -----------------------------------------------------------------------
	// GRIS Benchmark (`yinggu_1_4_cantagudu_concept`):
	// 1) Slender Pale-Gold Celestial Dome Arc (`u in [0.15, 0.85]`)
	// 2) Delicate Zig-Zag Constellation Polyline & Luminous Pale-Gold Star Points (`连星折线与星点`)
	// -----------------------------------------------------------------------
	float dome_x = max(abs(UV.x - 0.5) * 2.0, 0.0001);
	float arc_v = dome_arc_v(UV.x);
	float slope_dv_du = 1.85 * pow(dome_x, 0.85) * 0.284;
	float slope_px = slope_dv_du * (vp.y / max(vp.x, 1.0));
	float perp_px = abs(UV.y - arc_v) * vp.y / sqrt(1.0 + sq_s(slope_px));

	float arc_span = smoothstep(0.11, 0.175, UV.x) * smoothstep(0.89, 0.815, UV.x);
	float sun_clear = smoothstep(r_base * 0.85, r_base * 1.95, dist);
	float sun_prox_boost = exp(-sq_s((UV.x - u_sun_uv.x) / 0.22));

	float dash_wave = sin(UV.x * 96.0 + sky_noise(vec2(UV.x * 16.0, 3.7)) * 2.4);
	float broken_silk = 0.48 + 0.52 * smoothstep(-0.4, 0.5, dash_wave);
	float arc_core = exp(-sq_s(perp_px / 0.95)) * broken_silk;
	float arc_aura = exp(-sq_s(perp_px / 3.40)) * 0.28;

	// 8 poetic constellation nodes arching and zig-zagging delicately across the celestial dome (benchmark 1:1!)
	vec2 c_nodes[8] = vec2[8](
		vec2(0.245, dome_arc_v(0.245) + 0.012),
		vec2(0.355, dome_arc_v(0.355) - 0.016),
		vec2(0.492, dome_arc_v(0.492) + 0.002),
		vec2(0.548, dome_arc_v(0.548) + 0.036),
		vec2(0.588, dome_arc_v(0.588) - 0.024),
		vec2(0.648, dome_arc_v(0.648) + 0.004),
		vec2(0.684, dome_arc_v(0.684) + 0.056),
		vec2(0.744, dome_arc_v(0.744) + 0.014)
	);

	float constel_line = 0.0;
	float constel_stars = 0.0;
	if (UV.x > 0.20 && UV.x < 0.79 && UV.y > 0.04 && UV.y < 0.38) {
		for (int i = 0; i < 7; i++) {
			float seg_d = sd_seg_px(px_coord, c_nodes[i] * vp, c_nodes[i + 1] * vp);
			constel_line = max(constel_line, exp(-sq_s(seg_d / 0.78)) * 0.74 + exp(-sq_s(seg_d / 2.4)) * 0.18);
		}
		for (int i = 0; i < 8; i++) {
			vec2 dp = px_coord - c_nodes[i] * vp;
			float sr = sqrt(max(dot(dp, dp), 0.0001));
			float tw = 0.76 + 0.24 * sin(TIME * 1.65 + float(i) * 1.93);
			constel_stars = max(constel_stars, (exp(-sq_s(sr / 2.15)) * 1.0 + exp(-sq_s(sr / 5.4)) * 0.34) * tw);
		}
	}

	float reveal_eff = clamp(max(u_star_arc_reveal, u_sun_pulse * 0.75), 0.0, 1.0);
	// Whisper-delicate idle shimmer (0.24), glowing pale-gold & warm-ivory when dialing sun (0.82 -> 1.2s fade!)
	float vis_gain = mix(0.24, 0.82, reveal_eff) * (0.78 + 0.22 * sun_prox_boost);
	float geom_mask = (arc_core + arc_aura) * arc_span + constel_line * 0.88 + constel_stars * 1.05;
	float total_arc_mask = clamp(geom_mask * sun_clear * vis_gain, 0.0, 0.90);
	vec3 gold_line_col = mix(vec3(0.875, 0.735, 0.445), vec3(0.996, 0.972, 0.855), clamp(constel_stars + arc_core * 0.55, 0.0, 1.0));
	col = mix(col, gold_line_col, total_arc_mask);

	// -----------------------------------------------------------------------
	// Poetic Northern Song Warm-Gold Core & Soft Amber/Cinnabar Watercolor Halo Sun Disc
	// -----------------------------------------------------------------------
	float fbm_edge = sky_fbm(d_vec * 18.0 + vec2(TIME * 0.016, 0.0)) - 0.5;
	float radial_fiber = sky_noise(dir_unit * 4.2 + vec2(2.7, 5.1)) - 0.5;
	float bleed = fbm_edge * 0.0048 + radial_fiber * 0.0024 + paper_grain * 0.0020;
	float r_eff = max(0.0001, dist + bleed);

	float silk_amber_glow = exp(-pow(max(r_eff / max(r_base * 4.8, 0.0001), 0.0001), 1.26));
	col = mix(col, vec3(0.968, 0.904, 0.775), silk_amber_glow * 0.36);

	float cinnabar_wash = exp(-pow(max(r_eff / max(r_base * 2.05, 0.0001), 0.0001), 1.62));
	vec3 cinnabar_amber = mix(vec3(0.935, 0.655, 0.425), vec3(0.965, 0.765, 0.495), clamp(0.45 + fbm_edge * 1.1, 0.0, 1.0));
	col = mix(col, cinnabar_amber, cinnabar_wash * (0.38 + paper_grain * 0.40));

	float gold_body = exp(-pow(max(r_eff / max(r_base * 1.14, 0.0001), 0.0001), 1.95));
	col = mix(col, vec3(0.988, 0.845, 0.525), gold_body * 0.78);

	float bright_core = smoothstep(r_base * 0.98, r_base * 0.08, r_eff);
	col = mix(col, vec3(0.999, 0.972, 0.835), bright_core * 0.95);

	if (u_sun_pulse > 0.001) {
		for (int k = 0; k < 2; k++) {
			float cyc = fract(TIME * 0.34 + float(k) * 0.5);
			float rip_radius = r_base * (1.25 + cyc * 3.6);
			float rip_band = exp(-sq_s((r_eff - rip_radius) / max(r_base * 0.36, 0.001)));
			float rip_fade = sin(cyc * 3.14159265) * (1.0 - cyc * 0.55);
			col = mix(col, vec3(0.968, 0.755, 0.445), rip_band * rip_fade * u_sun_pulse * 0.32);
		}
	}

	float vig = smoothstep(0.40, 0.0, min(min(UV.x, 1.0 - UV.x), min(UV.y, 1.0 - UV.y) * 1.35));
	col = mix(col, vec3(0.896, 0.874, 0.822), vig * 0.11);

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
