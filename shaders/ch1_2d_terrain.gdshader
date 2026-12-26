shader_type canvas_item;

// GRIS × Northern Song Watercolor Wash & Wavy Hairline Slope Shader (`shaders/ch1_2d_terrain.gdshader`)
// - Large-scale translucent cold/warm watercolor washes inside airy Xuan-paper hills:
//   warm rice-paper ochre + pale mineral Shiqing (`石青`) + muted lotus-ash (`藕灰`) + wet watercolor pigment edge backruns (`水痕渗化`)
// - Eliminates sterile flat vector-white blocks while preserving high-key Northern Song negative space
// - GRIS-grade Early-Spring Shiqing × Tender-Green Watercolor Bloom (`u_ch1_zone_bloom`) transforming cleared hills with vivid poetic spring vitality!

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

float tr_noise_2d(vec2 p) {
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
		v += a * tr_noise_2d(p);
		p = p * 2.09 + vec2(11.3, 23.7);
		a *= 0.48;
	}
	return v;
}

float sq_t(float x) {
	return x * x;
}

vec3 sample_tex_seamless_tr(sampler2D tex, vec2 raw_uv) {
	vec2 m_uv = abs(fract(raw_uv * 0.5) * 2.0 - 1.0);
	return textureGrad(tex, m_uv, dFdx(raw_uv), dFdy(raw_uv)).rgb;
}

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float depth_px = UV.y;
	float n_giant = tr_fbm(v_wpos * 0.0016 + vec2(2.7, 5.3));
	float n_macro = tr_fbm(v_wpos * 0.0036);
	float n_wash = tr_fbm(v_wpos * 0.0092 + vec2(4.2, 9.1));
	vec2 brush_uv = vec2(v_wpos.x * 0.0055 + v_wpos.y * 0.0032, v_wpos.y * 0.014 - v_wpos.x * 0.0021);
	float n_brush = tr_fbm(brush_uv + vec2(7.4, 1.9));
	float n_edge = tr_fbm(vec2(v_wpos.x * 0.026, depth_px * 0.032));
	float n_cliff = tr_fbm(vec2(v_wpos.y * 0.018, v_wpos.x * 0.013));
	float n_fine = tr_noise_2d(v_wpos * 0.082);

	vec3 cun_raw = sample_tex_seamless_tr(u_rock_cun_tex, v_wpos / 520.0);
	float cun_lum = dot(cun_raw, vec3(0.299, 0.587, 0.114));

	// 1. High-key Raw Xuan-Paper base layered with large-scale Warm/Cool Watercolor Washes (eliminates sterile flat white!)
	vec3 xuan_white_base = vec3(0.946, 0.932, 0.896);
	vec3 warm_tea_wash = vec3(0.908, 0.876, 0.816);      // 暖米宣纸水洗
	vec3 pale_shiqing_wash = vec3(0.792, 0.844, 0.838);  // 极淡石青洗色
	vec3 lotus_ash_wash = vec3(0.842, 0.822, 0.818);     // 淡雅藕灰水痕
	vec3 tender_spring_sage = vec3(0.794, 0.854, 0.782); // 早春嫩草青

	float depth_wash_t = smoothstep(4.0, 142.0, depth_px);
	float paper_mod = (cun_lum - 0.58) * 0.056 + (n_fine - 0.5) * 0.018;

	// Large-scale overlapping watercolor pools + authentic wet-edge pigment backruns (`水痕毛边`)
	float warm_pool = smoothstep(0.30, 0.74, n_giant);
	float cool_field = n_macro * 0.62 + n_brush * 0.38;
	float shiqing_pool = smoothstep(0.34, 0.76, cool_field);
	float shiqing_waterline = exp(-sq_t((cool_field - 0.54) / 0.045)) * smoothstep(6.0, 95.0, depth_px);
	float lotus_pool = smoothstep(0.42, 0.82, 1.0 - n_giant * 0.65 + n_wash * 0.35);
	float lotus_waterline = exp(-sq_t((n_wash - 0.58) / 0.042)) * (1.0 - smoothstep(40.0, 165.0, depth_px));
	float sage_pocket = smoothstep(0.38, 0.80, n_wash) * (1.0 - smoothstep(16.0, 130.0, depth_px) * 0.40);

	vec3 col = mix(xuan_white_base, warm_tea_wash, warm_pool * 0.44 + smoothstep(0.0, 32.0, depth_px) * 0.22);
	col = mix(col, lotus_ash_wash, lotus_pool * 0.34 + lotus_waterline * 0.22);
	col = mix(col, pale_shiqing_wash, depth_wash_t * 0.38 + shiqing_pool * 0.36 + shiqing_waterline * 0.24);
	col = mix(col, tender_spring_sage, sage_pocket * 0.36);

	// 2. GRIS-Grade Stage-Clear Early-Spring Shiqing × Tender-Green Watercolor Bloom (`早春石青 × 嫩绿全屏水彩洗色`)
	float w1 = 1.0 - smoothstep(3750.0, 4150.0, v_wpos.x);
	float w2 = smoothstep(3750.0, 4150.0, v_wpos.x) * (1.0 - smoothstep(7650.0, 8050.0, v_wpos.x));
	float w3 = smoothstep(7650.0, 8050.0, v_wpos.x) * (1.0 - smoothstep(11450.0, 11850.0, v_wpos.x));
	float w4 = smoothstep(11450.0, 11850.0, v_wpos.x);

	float wave_n = (n_macro - 0.5) * 320.0;
	float r1 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.x * 1.45 - abs(v_wpos.x + wave_n - u_ch1_bloom_wave_x.x) / 3600.0);
	float r2 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.y * 1.45 - abs(v_wpos.x + wave_n - u_ch1_bloom_wave_x.y) / 3800.0);
	float r3 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.z * 1.45 - abs(v_wpos.x + wave_n - u_ch1_bloom_wave_x.z) / 3800.0);
	float r4 = smoothstep(0.0, 1.0, u_ch1_zone_bloom.w * 1.45 - abs(v_wpos.x + wave_n - u_ch1_bloom_wave_x.w) / 5600.0);
	float bloom_amt = clamp(w1 * r1 + w2 * r2 + w3 * r3 + w4 * r4, 0.0, 1.0);

	if (bloom_amt > 0.005) {
		vec3 vivid_tender_willow = vec3(0.682, 0.838, 0.718);   // 清透嫩柳绿
		vec3 mineral_shiqing = vec3(0.648, 0.812, 0.808);       // 北宋石青花青水彩
		vec3 jade_celadon_deep = vec3(0.585, 0.768, 0.748);     // 水彩积色青绿水痕
		float crest_wash = (1.0 - smoothstep(4.0, 138.0, depth_px)) * (0.52 + 0.48 * smoothstep(0.22, 0.80, n_wash));
		vec3 zone_tint = mix(vivid_tender_willow, mineral_shiqing, clamp(shiqing_pool * 0.65 + w3 * 0.30 + w4 * 0.38, 0.0, 1.0));
		float bloom_waterline = exp(-sq_t((cool_field - 0.48) / 0.052)) + exp(-sq_t((depth_px - 22.0 - n_macro * 16.0) / 7.5)) * 0.55;
		zone_tint = mix(zone_tint, jade_celadon_deep, clamp(bloom_waterline * 0.45, 0.0, 0.55));
		// Expanding front pigment rim when bloom_amt is sweeping across the slope!
		float front_rim = sin(bloom_amt * 3.14159265) * smoothstep(0.05, 0.5, bloom_amt) * (1.0 - smoothstep(0.65, 0.99, bloom_amt));
		col = mix(col, zone_tint, clamp(bloom_amt * (crest_wash * 0.56 + 0.24) + front_rim * 0.35, 0.0, 0.78));
	}

	col = clamp(col + vec3(paper_mod), vec3(0.66), vec3(0.962));

	// 3. Internal flowing Northern Song watercolor contour hairlines & soft brush ridges inside the slope
	float inner_ridge_1 = 34.0 + sin(v_wpos.x * 0.012 + n_macro * 3.4) * 15.0;
	float inner_ridge_2 = 78.0 + cos(v_wpos.x * 0.0085 - n_wash * 3.0) * 20.0;
	float inner_line_1 = exp(-sq_t((depth_px - inner_ridge_1) / 1.25)) * smoothstep(0.34, 0.72, n_edge);
	float inner_line_2 = exp(-sq_t((depth_px - inner_ridge_2) / 1.35)) * smoothstep(0.40, 0.78, n_wash);
	float inner_shade_1 = smoothstep(inner_ridge_1 - 1.0, inner_ridge_1 + 14.0, depth_px) * (1.0 - smoothstep(inner_ridge_1 + 14.0, inner_ridge_1 + 38.0, depth_px));
	col = mix(col, vec3(0.76, 0.81, 0.80), inner_shade_1 * 0.16);
	col = mix(col, mix(vec3(0.54, 0.59, 0.59), vec3(0.42, 0.58, 0.55), bloom_amt * 0.6), clamp(inner_line_1 * 0.25 + inner_line_2 * 0.17, 0.0, 0.34));

	// 4. Soft, rounded, non-vertical chasm slope flanks (0% 90° vertical tofu-cut drops)
	float depth_span = (u_ground_mode > 2.5) ? 54.0 : 150.0;
	float depth_t = smoothstep(0.0, depth_span, depth_px);
	float recess_scale = (u_ground_mode > 2.5) ? 20.0 : ((u_ground_mode > 1.5) ? 11.0 : 46.0);
	float noise_scale = (u_ground_mode > 2.5) ? 8.0 : ((u_ground_mode > 1.5) ? 9.0 : 20.0);
	float rounded_recess = depth_t * depth_t * recess_scale + (n_cliff * noise_scale + (1.0 - cun_lum) * 7.0) * smoothstep(0.0, depth_span * 0.6, depth_px);

	float flank_alpha = 1.0;
	float flank_ink = 0.0;
	float flank_feather_w = (u_ground_mode > 1.5 && u_ground_mode < 2.5) ? 84.0 : ((u_ground_mode > 1.5) ? 26.0 : 16.0);
	float ink_depth_guard = (u_ground_mode > 1.5 && u_ground_mode < 2.5) ? (1.0 - smoothstep(2.0, 10.0, depth_px)) : (1.0 - depth_t * 0.78);
	if (u_fade_flanks.x > 0.5) {
		float d_left = (v_wpos.x - u_x_bounds.x) - rounded_recess;
		flank_alpha *= smoothstep(-4.0, flank_feather_w, d_left);
		if (d_left >= -1.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_left - 1.8) / 1.8)) * ink_depth_guard);
		}
	}
	if (u_fade_flanks.y > 0.5) {
		float d_right = (u_x_bounds.y - v_wpos.x) - rounded_recess;
		flank_alpha *= smoothstep(-4.0, flank_feather_w, d_right);
		if (d_right >= -1.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_right - 1.8) / 1.8)) * ink_depth_guard);
		}
	}

	// 5. Single slender ~1.6~2.1 px pale-ink hairline crest stroke + delicate sub-crest wet watercolor bleed
	float brush_w = 1.58 + n_edge * 0.52 + (n_fine - 0.5) * 0.22;
	float brush_conc = 0.54 + 0.44 * smoothstep(0.22, 0.74, n_edge);
	float top_stroke = (1.0 - smoothstep(brush_w - 0.60, brush_w + 0.78, depth_px)) * brush_conc;
	float sub_crest_bleed = exp(-sq_t((depth_px - 3.6) / 2.6)) * 0.16;
	float in_brush = max(top_stroke, flank_ink * 0.50);
	vec3 stroke_col = mix(vec3(0.30, 0.35, 0.36), vec3(0.36, 0.43, 0.39), sage_pocket * 0.40);
	stroke_col = mix(stroke_col, vec3(0.22, 0.40, 0.36), bloom_amt * 0.55);
	col = mix(col, stroke_col, clamp(in_brush * 0.60 + sub_crest_bleed, 0.0, 0.64));

	// 6. Seamless bottom dissolve into warm Xuan mist / pale spring-celadon mist across ALL modes
	vec3 xuan_mist = mix(vec3(0.944, 0.930, 0.895), vec3(0.885, 0.928, 0.908), bloom_amt * 0.42);
	float bot_alpha = 1.0;
	if (u_ground_mode > 2.5) {
		col = mix(col, pale_shiqing_wash, smoothstep(14.0, 44.0, depth_px) * 0.46);
		col = mix(col, xuan_mist, smoothstep(26.0, 56.0, depth_px) * 0.85);
		bot_alpha = 1.0 - smoothstep(28.0 + n_macro * 10.0, 56.0, depth_px);
	} else if (u_ground_mode > 1.5) {
		float shore_y = 595.0 + (n_macro - 0.5) * 10.0 + sin(v_wpos.x * 0.022) * 3.5;
		float wet_band = smoothstep(shore_y - 24.0, shore_y + 14.0, v_wpos.y);
		vec3 wet_bank = mix(vec3(0.735, 0.802, 0.786), vec3(0.555, 0.665, 0.658), smoothstep(shore_y - 8.0, shore_y + 24.0, v_wpos.y));
		col = mix(col, wet_bank, wet_band * 0.78 * flank_alpha);
		float water_line = exp(-sq_t((v_wpos.y - shore_y) / 1.35)) * (0.45 + 0.35 * n_edge) * flank_alpha;
		col = mix(col, vec3(0.38, 0.48, 0.48), water_line * 0.38);
		col = mix(xuan_mist, col, smoothstep(0.0, 0.85, flank_alpha));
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
