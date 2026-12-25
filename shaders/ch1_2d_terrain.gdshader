shader_type canvas_item;

// Phase A Ultra-Light GRIS × Northern Song Wavy Hairline Slope Shader (`shaders/ch1_2d_terrain.gdshader`)
// Aligned 1:1 to Owner Visual Benchmark (`yinggu_1_4_cantagudu_concept` & `yinggu_ch1_storyboard_sheet_v2`):
// - Warm raw Xuan-paper white base (`#F2EEE5`) + ultra-translucent early-spring tender sage & pale celadon watercolor wash
// - Single crisp, slender pale-ink hairline crest (~1.6~2.1 px) + whisper-faint secondary internal Song contour hairlines
// - Completely eliminates dark muddy grey slopes and 90° tofu-cut cliffs!

uniform sampler2D u_rock_cun_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_bluestone_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform float u_style : hint_range(0.0, 2.0) = 0.0;
uniform float u_ground_mode : hint_range(0.0, 3.0) = 0.0; // 0 = Cloud Mist, 1 = Valley Mist, 2 = Stream Shoreline, 3 = Compact Floating Boulder
uniform vec2 u_x_bounds = vec2(-99999.0, 99999.0);
uniform vec2 u_fade_flanks = vec2(1.0, 1.0);
global uniform vec4 u_ch1_zone_bloom;
global uniform vec4 u_ch1_bloom_wave_x;

varying vec2 v_wpos;

float tr_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float tr_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(tr_hash(i), tr_hash(i + vec2(1.0, 0.0)), u.x),
		mix(tr_hash(i + vec2(0.0, 1.0)), tr_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float tr_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.52;
	for (int i = 0; i < 3; i++) {
		v += a * tr_noise(p);
		p = p * 2.09 + vec2(11.3, 23.7);
		a *= 0.48;
	}
	return v;
}

float sq_t(float x) {
	return x * x;
}

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float depth_px = UV.y;
	float n_macro = tr_fbm(v_wpos * 0.0032);
	float n_wash = tr_fbm(v_wpos * 0.0095 + vec2(4.2, 9.1));
	float n_edge = tr_fbm(vec2(v_wpos.x * 0.026, depth_px * 0.032));
	float n_cliff = tr_fbm(vec2(v_wpos.y * 0.018, v_wpos.x * 0.013));
	float n_fine = tr_noise(v_wpos * 0.082);

	vec3 cun_raw = texture(u_rock_cun_tex, v_wpos / 520.0).rgb;
	float cun_lum = dot(cun_raw, vec3(0.299, 0.587, 0.114));

	// 1. Ultra-light, luminous Raw Xuan-Paper White base (`#F3EFE6`) — zero dark grey mud!
	vec3 xuan_white_base = vec3(0.948, 0.935, 0.902);
	vec3 pale_celadon_wash = vec3(0.838, 0.858, 0.848);
	vec3 tender_spring_sage = vec3(0.812, 0.862, 0.794);
	vec3 warm_ochre_tint = vec3(0.916, 0.892, 0.842);

	float depth_wash_t = smoothstep(8.0, 135.0, depth_px);
	float paper_mod = (cun_lum - 0.58) * 0.045 + (n_fine - 0.5) * 0.016;

	// Whisper-translucent watercolor wash pockets (exactly like 1-1 & 1-4 benchmark slopes!)
	float sage_pocket = smoothstep(0.42, 0.82, n_wash) * (1.0 - smoothstep(18.0, 125.0, depth_px) * 0.45);
	float celadon_pocket = smoothstep(0.32, 0.76, n_macro);

	vec3 col = mix(xuan_white_base, warm_ochre_tint, smoothstep(0.0, 26.0, depth_px) * 0.35);
	col = mix(col, pale_celadon_wash, (depth_wash_t * 0.42 + celadon_pocket * 0.24));
	col = mix(col, tender_spring_sage, sage_pocket * 0.38);

	// Phase D GRIS Emotional Reward: Early-Spring Tender Willow & Mineral Celadon Watercolor Bloom (`早春嫩青绿水彩晕染`)
	// Expanding gently outward from each cleared milestone while preserving > 78% airy Xuan-paper lightness!
	float w1 = 1.0 - smoothstep(3750.0, 4150.0, v_wpos.x);
	float w2 = smoothstep(3750.0, 4150.0, v_wpos.x) * (1.0 - smoothstep(7650.0, 8050.0, v_wpos.x));
	float w3 = smoothstep(7650.0, 8050.0, v_wpos.x) * (1.0 - smoothstep(11450.0, 11850.0, v_wpos.x));
	float w4 = smoothstep(11450.0, 11850.0, v_wpos.x);

	float r1 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.x * 1.35 - abs(v_wpos.x - u_ch1_bloom_wave_x.x) / 3400.0);
	float r2 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.y * 1.35 - abs(v_wpos.x - u_ch1_bloom_wave_x.y) / 3600.0);
	float r3 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.z * 1.35 - abs(v_wpos.x - u_ch1_bloom_wave_x.z) / 3600.0);
	float r4 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.w * 1.35 - abs(v_wpos.x - u_ch1_bloom_wave_x.w) / 3800.0);
	float bloom_amt = clamp(w1 * r1 + w2 * r2 + w3 * r3 + w4 * r4, 0.0, 1.0);

	if (bloom_amt > 0.005) {
		vec3 spring_willow = vec3(0.742, 0.836, 0.748);
		vec3 mineral_shiqing = vec3(0.726, 0.818, 0.806);
		vec3 warm_cinnabar_mist = vec3(0.892, 0.832, 0.785);
		float crest_wash = (1.0 - smoothstep(6.0, 108.0, depth_px)) * (0.58 + 0.42 * smoothstep(0.26, 0.78, n_wash));
		vec3 zone_tint = mix(spring_willow, mineral_shiqing, clamp(w3 * 0.65 + w4 * 0.48 + celadon_pocket * 0.25, 0.0, 1.0));
		zone_tint = mix(zone_tint, warm_cinnabar_mist, w3 * (1.0 - crest_wash) * 0.22);
		col = mix(col, zone_tint, bloom_amt * (crest_wash * 0.46 + 0.12));
	}

	col = clamp(col + vec3(paper_mod), vec3(0.75), vec3(0.97));

	// 2. Whisper-faint internal flowing Song contour hairlines inside the slope (matching 1-1 & 1-2 storyboard!)
	float inner_ridge_1 = 34.0 + sin(v_wpos.x * 0.012 + n_macro * 3.2) * 14.0;
	float inner_ridge_2 = 76.0 + cos(v_wpos.x * 0.0085 - n_wash * 2.8) * 18.0;
	float inner_line_1 = exp(-sq_t((depth_px - inner_ridge_1) / 1.15)) * smoothstep(0.36, 0.72, n_edge);
	float inner_line_2 = exp(-sq_t((depth_px - inner_ridge_2) / 1.25)) * smoothstep(0.44, 0.78, n_wash);
	col = mix(col, vec3(0.56, 0.60, 0.59), clamp(inner_line_1 * 0.24 + inner_line_2 * 0.16, 0.0, 0.32));

	// 3. Soft, rounded, non-vertical chasm slope flanks (0% 90° vertical tofu-cut drops; gentler widened bank for stream islands & compact rounded ledges!)
	float depth_span = (u_ground_mode > 2.5) ? 54.0 : 150.0;
	float depth_t = smoothstep(0.0, depth_span, depth_px);
	float recess_scale = (u_ground_mode > 2.5) ? 20.0 : ((u_ground_mode > 1.5) ? 11.0 : 46.0);
	float noise_scale = (u_ground_mode > 2.5) ? 8.0 : ((u_ground_mode > 1.5) ? 9.0 : 20.0);
	float rounded_recess = depth_t * depth_t * recess_scale + (n_cliff * noise_scale + (1.0 - cun_lum) * 7.0) * smoothstep(0.0, depth_span * 0.6, depth_px);

	float flank_alpha = 1.0;
	float flank_ink = 0.0;
	float flank_feather_w = (u_ground_mode > 1.5) ? 26.0 : 16.0;
	if (u_fade_flanks.x > 0.5) {
		float d_left = (v_wpos.x - u_x_bounds.x) - rounded_recess;
		flank_alpha *= smoothstep(-4.0, flank_feather_w, d_left);
		if (d_left >= -1.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_left - 1.8) / 1.8)) * (1.0 - depth_t * 0.78));
		}
	}
	if (u_fade_flanks.y > 0.5) {
		float d_right = (u_x_bounds.y - v_wpos.x) - rounded_recess;
		flank_alpha *= smoothstep(-4.0, flank_feather_w, d_right);
		if (d_right >= -1.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_right - 1.8) / 1.8)) * (1.0 - depth_t * 0.78));
		}
	}

	// 4. Single slender ~1.6~2.1 px pale-ink hairline crest stroke (`极纤细淡墨描线`)
	float brush_w = 1.62 + n_edge * 0.52 + (n_fine - 0.5) * 0.22;
	float brush_conc = 0.56 + 0.44 * smoothstep(0.22, 0.74, n_edge);
	float top_stroke = (1.0 - smoothstep(brush_w - 0.60, brush_w + 0.75, depth_px)) * brush_conc;
	float in_brush = max(top_stroke, flank_ink * 0.52);
	vec3 stroke_col = mix(vec3(0.26, 0.30, 0.31), vec3(0.34, 0.40, 0.36), sage_pocket * 0.35);
	stroke_col = mix(stroke_col, vec3(0.24, 0.37, 0.33), bloom_amt * 0.45);
	col = mix(col, stroke_col, in_brush * 0.64);

	// 5. Seamless bottom dissolve into warm Xuan mist / pale celadon mist across ALL modes
	vec3 xuan_mist = vec3(0.944, 0.930, 0.895);
	float bot_alpha = 1.0;
	if (u_ground_mode > 2.5) {
		// Compact overhanging cliff boulder / spire knoll: rounded underside melting softly into mist (zero tall V-cone!)
		col = mix(col, pale_celadon_wash, smoothstep(14.0, 44.0, depth_px) * 0.46);
		col = mix(col, xuan_mist, smoothstep(26.0, 56.0, depth_px) * 0.85);
		bot_alpha = 1.0 - smoothstep(28.0 + n_macro * 10.0, 56.0, depth_px);
	} else if (u_ground_mode > 1.5) {
		// Valley shoal shoreline: soft celadon-slate wet watercolor bank + waterline ripple hairline melting naturally into stream & mist!
		float shore_y = 595.0 + (n_macro - 0.5) * 10.0 + sin(v_wpos.x * 0.022) * 3.5;
		float wet_band = smoothstep(shore_y - 24.0, shore_y + 14.0, v_wpos.y);
		vec3 wet_bank = mix(vec3(0.735, 0.802, 0.786), vec3(0.555, 0.665, 0.658), smoothstep(shore_y - 8.0, shore_y + 24.0, v_wpos.y));
		col = mix(col, wet_bank, wet_band * 0.78);
		float water_line = exp(-sq_t((v_wpos.y - shore_y) / 1.35)) * (0.45 + 0.35 * n_edge);
		col = mix(col, vec3(0.38, 0.48, 0.48), water_line * 0.38);
		bot_alpha = 1.0 - smoothstep(shore_y - 2.0, shore_y + 42.0, v_wpos.y + (n_wash - 0.5) * 12.0);
	} else if (u_ground_mode > 0.5) {
		float mist_fade = smoothstep(95.0, 245.0, depth_px + n_macro * 24.0);
		col = mix(col, xuan_mist, mist_fade * 0.95);
		bot_alpha = 1.0 - smoothstep(655.0 + n_macro * 22.0, 735.0, v_wpos.y);
	} else {
		float depth_mist = smoothstep(72.0, 185.0, depth_px + n_macro * 18.0);
		float world_mist = smoothstep(585.0 + n_macro * 26.0, 708.0, v_wpos.y);
		col = mix(col, xuan_mist, clamp(max(depth_mist * 0.90, world_mist), 0.0, 1.0) * 0.96);
		bot_alpha = (1.0 - smoothstep(130.0, 208.0, depth_px)) * (1.0 - smoothstep(642.0 + n_macro * 20.0, 718.0, v_wpos.y));
	}

	float top_aa = smoothstep(0.0, 1.18, depth_px + 0.55);
	COLOR = vec4(clamp(col, 0.0, 1.0), clamp(top_aa * flank_alpha * bot_alpha, 0.0, 1.0));
}
