shader_type canvas_item;

// Continuous Rolling Northern Song Mountain Slope, Bluestone Moss Trail & Pebbled Streambank Shader
// Benchmarked against Reference Image A (`song_ink_valley_screenshot_v1`):
// - Dual-scale non-repeating hand-painted Northern Song `ink_rock_cun_albedo.png` & `bluestone_grain_albedo.png`
// - 5%~10% Restrained Early-Spring Tender Sage-Moss (`#7E946C ~ #95A87E`) along trail shoulders & rock crevices
//   + Subtle Sunlit Warm Ochre (`#C2AD8D`) on dry earthen path & sunlit rock facets!
// - Broken dry-brush calligraphic top contour (eliminating flat ruler-black ground lines!)
// - Jagged axe-cut rock chasm flanks + Guo Xi canyon-mist root dissolve (`山脚没入云岚`).

uniform sampler2D u_rock_cun_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_bluestone_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform float u_style : hint_range(0.0, 2.0) = 0.0;
uniform float u_ground_mode : hint_range(0.0, 2.0) = 0.0; // 0 = High-Altitude Cloud Abyss (1-2/1-3), 1 = Solid Forest Earth Base (1-1), 2 = Valley Stream Shoreline (1-4)
uniform vec2 u_x_bounds = vec2(-99999.0, 99999.0);
uniform vec2 u_fade_flanks = vec2(1.0, 1.0);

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

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float depth_px = UV.y;
	float n_macro = tr_fbm(v_wpos * 0.0045);
	float n_moss = tr_fbm(v_wpos * 0.016 + vec2(4.2, 9.1));
	float n_edge = tr_fbm(vec2(v_wpos.x * 0.045, depth_px * 0.055));
	float n_cliff = tr_fbm(vec2(v_wpos.y * 0.028, v_wpos.x * 0.018));
	float n_fine = tr_noise(v_wpos * 0.14);

	vec3 cun_a = texture(u_rock_cun_tex, v_wpos / 340.0).rgb;
	vec3 cun_b = texture(u_rock_cun_tex, (v_wpos + vec2(173.0, 89.0)) / 590.0).rgb;
	vec3 cun_raw = mix(cun_a, cun_b, 0.42);
	float cun_lum = dot(cun_raw, vec3(0.299, 0.587, 0.114));

	vec3 blue_raw = texture(u_bluestone_tex, v_wpos / 210.0).rgb;
	float blue_lum = dot(blue_raw, vec3(0.299, 0.587, 0.114));

	// Northern Song rock ramp with subtle warm-ochre sunlit limestone undertone (#C2AD8D tint, Ref Image A!)
	float rock_t = clamp((cun_lum - 0.48) / 0.42 + (n_macro - 0.5) * 0.24, 0.0, 1.0);
	vec3 rock_dark = vec3(0.145, 0.158, 0.162);
	vec3 rock_mid = vec3(0.355, 0.362, 0.345);
	vec3 rock_lit = vec3(0.645, 0.612, 0.548); // Restrained warm ochre-stone highlight!
	vec3 rock_col = (rock_t < 0.5)
		? mix(rock_dark, rock_mid, rock_t * 2.0)
		: mix(rock_mid, rock_lit, (rock_t - 0.5) * 2.0);

	// Top 22px: Bluestone slabs + Warm Ochre forest earth (`#C2AD8D`) + Early-Spring Tender Sage-Moss (`#7E946C ~ #95A87E`)!
	float cap_thick = 17.0 + n_edge * 11.0;
	float in_cap = 1.0 - smoothstep(cap_thick - 5.0, cap_thick + 7.0, depth_px);
	vec3 bluestone_slab = mix(vec3(0.42, 0.45, 0.45), vec3(0.68, 0.69, 0.66), clamp((blue_lum - 0.52) * 2.4 + 0.5, 0.0, 1.0));
	vec3 warm_ochre_earth = vec3(0.745, 0.665, 0.545); // #BEA98B warm spring path soil
	vec3 tender_spring_moss = mix(vec3(0.494, 0.580, 0.424), vec3(0.584, 0.659, 0.494), n_fine); // #7E946C .. #95A87E

	// Alternate organically along world X between carved bluestone slabs, warm ochre earth, and mossy turf shoulders!
	float earth_patch = smoothstep(0.44, 0.72, n_macro);
	float moss_patch = smoothstep(0.40, 0.74, n_moss) * (0.55 + 0.45 * smoothstep(4.0, 22.0, depth_px));
	vec3 trail_col = mix(bluestone_slab, warm_ochre_earth, earth_patch * 0.62);
	trail_col = mix(trail_col, tender_spring_moss, moss_patch * 0.58);

	if (u_style > 1.5) {
		float peb = smoothstep(0.40, 0.72, tr_noise(v_wpos * 0.11));
		trail_col = mix(trail_col, vec3(0.60, 0.59, 0.54), peb * 0.42);
	}
	vec3 col = mix(rock_col, trail_col, in_cap * 0.86);

	// Delicate moss cushions clinging to upper rock crevices (`depth_px in 16..55`)
	float ledge_moss = exp(-pow((depth_px - (cap_thick + 8.0)) / 14.0, 2.0)) * smoothstep(0.46, 0.76, n_moss);
	col = mix(col, tender_spring_moss * 0.88, ledge_moss * 0.48);

	// Jagged axe-cut chasm rock flanks
	float depth_t = clamp(depth_px / 115.0, 0.0, 1.0);
	float crag_jag = (n_cliff * 28.0 + (1.0 - cun_lum) * 16.0 + sin(v_wpos.y * 0.055) * 7.0) * depth_t;

	float flank_alpha = 1.0;
	float flank_ink = 0.0;
	if (u_fade_flanks.x > 0.5) {
		float d_left = (v_wpos.x - u_x_bounds.x) - crag_jag;
		flank_alpha *= smoothstep(-1.2, 2.2, d_left);
		flank_ink = max(flank_ink, exp(-pow((d_left - 2.2) / 2.6, 2.0)) * step(0.0, d_left));
	}
	if (u_fade_flanks.y > 0.5) {
		float d_right = (u_x_bounds.y - v_wpos.x) - crag_jag;
		flank_alpha *= smoothstep(-1.2, 2.2, d_right);
		flank_ink = max(flank_ink, exp(-pow((d_right - 2.2) / 2.6, 2.0)) * step(0.0, d_right));
	}

	// Broken dry-brush calligraphic top stroke (modulated by `dry_skip` & softened over mossy patches -> ZERO flat black line!)
	float brush_w = 2.4 + n_edge * 2.8 + (n_fine - 0.5) * 1.2;
	float dry_skip = (0.32 + 0.68 * smoothstep(0.28, 0.68, n_edge)) * (1.0 - moss_patch * 0.48);
	float top_stroke = (1.0 - smoothstep(brush_w - 1.1, brush_w + 1.2, depth_px)) * dry_skip;
	float in_brush = max(top_stroke, flank_ink * 0.85);
	vec3 stroke_col = mix(vec3(0.125, 0.145, 0.155), vec3(0.22, 0.28, 0.20), moss_patch * 0.55);
	col = mix(col, stroke_col, in_brush * 0.84);

	float under_ledge = exp(-pow((depth_px - (cap_thick + 5.0)) / 9.0, 2.0)) * (0.28 + 0.22 * (1.0 - cun_lum));
	col *= (1.0 - under_ledge);

	// Elevation-Specific Screen Bottom Behavior (`严格按海拔区分屏幕底边表现`):
	float bot_alpha = 1.0;
	if (u_ground_mode > 1.5) {
		// Mode 2 (`1-4` Deep Valley Pebbled Stream Shoreline — ZERO white cloud-sea!):
		// Meets the clear celadon-jade spring stream along an organic wet mossy pebble waterline around Y ~ 584..602!
		float shore_y = 588.0 + (n_macro - 0.5) * 20.0 + sin(v_wpos.x * 0.019) * 5.5;
		float wet_band = smoothstep(shore_y - 24.0, shore_y + 4.0, v_wpos.y);
		vec3 wet_pebble_bank = mix(vec3(0.24, 0.30, 0.28), vec3(0.38, 0.48, 0.46), n_fine);
		col = mix(col, wet_pebble_bank, wet_band * 0.78);
		float water_rim = exp(-pow((v_wpos.y - shore_y) / 3.2, 2.0));
		col = mix(col, vec3(0.16, 0.22, 0.22), water_rim * 0.52);
		bot_alpha = 1.0 - smoothstep(shore_y - 2.0, shore_y + 26.0, v_wpos.y);
	} else if (u_ground_mode > 0.5) {
		// Mode 1 (`1-1` Low-Elevation Mountain-Foot Solid Forest Trail — ZERO white cloud-sea!):
		// Fills all the way to the bottom of the 720px screen with solid dark-ink woodland earth, bluestone strata & mossy undergrowth!
		float deep_earth = smoothstep(48.0, 175.0, depth_px);
		vec3 forest_under = mix(vec3(0.135, 0.162, 0.148), vec3(0.235, 0.278, 0.232), n_moss * 0.65 + rock_t * 0.35);
		col = mix(col, forest_under, deep_earth * 0.84);
		bot_alpha = 1.0;
	} else {
		// Mode 0 (`1-2` & `1-3` True High-Altitude Cliff Abyss — billowing Guo Xi canyon cloud-sea!):
		float mist_start = 582.0 + n_macro * 32.0;
		float mist_dissolve = smoothstep(mist_start, 714.0, v_wpos.y);
		vec3 xuan_mist = vec3(0.937, 0.922, 0.882);
		col = mix(col, xuan_mist, mist_dissolve * 0.92);
		bot_alpha = 1.0 - smoothstep(642.0 + n_macro * 24.0, 722.0, v_wpos.y);
	}

	float top_aa = smoothstep(0.0, 1.35, depth_px + 0.6);
	COLOR = vec4(clamp(col, 0.0, 1.0), top_aa * flank_alpha * bot_alpha);
}
