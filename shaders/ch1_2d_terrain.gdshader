shader_type canvas_item;

// Clean, Soft GRIS-Inspired Northern Song Xuan-Watercolor Mountain Slope Shader (`shaders/ch1_2d_terrain.gdshader`)
// - 100% NaN-safe (`sq()` instead of `pow(negative, 2.0)`, guarded denominators)
// - Low-contrast, airy pale celadon-slate & warm Xuan-ochre watercolor wash harmonizing with distant Song peaks
// - Slender pale-ink hairline top contour (no thick black marker line, no cluttered dark rock blotches)
// - Smooth vertical watercolor feathering at 1-1 bottom, 1-2/1-3 cloud abyss, and 1-4 stream shoreline!

uniform sampler2D u_rock_cun_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_bluestone_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform float u_style : hint_range(0.0, 2.0) = 0.0;
uniform float u_ground_mode : hint_range(0.0, 2.0) = 0.0; // 0 = High-Altitude Cloud Abyss (1-2/1-3), 1 = Feathered Valley Slope Base (1-1), 2 = Stream Shoreline (1-4)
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

float sq_t(float x) {
	return x * x;
}

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float depth_px = UV.y;
	float n_macro = tr_fbm(v_wpos * 0.0036);
	float n_wash = tr_fbm(v_wpos * 0.011 + vec2(4.2, 9.1));
	float n_edge = tr_fbm(vec2(v_wpos.x * 0.032, depth_px * 0.042));
	float n_cliff = tr_fbm(vec2(v_wpos.y * 0.022, v_wpos.x * 0.015));
	float n_fine = tr_noise(v_wpos * 0.095);

	vec3 cun_a = texture(u_rock_cun_tex, v_wpos / 420.0).rgb;
	vec3 cun_b = texture(u_rock_cun_tex, (v_wpos + vec2(173.0, 89.0)) / 720.0).rgb;
	vec3 cun_raw = mix(cun_a, cun_b, 0.45);
	float cun_lum = dot(cun_raw, vec3(0.299, 0.587, 0.114));

	vec3 blue_raw = texture(u_bluestone_tex, v_wpos / 260.0).rgb;
	float blue_lum = dot(blue_raw, vec3(0.299, 0.587, 0.114));

	// Airy, low-contrast GRIS x Northern Song pale cyan-slate & warm Xuan-ochre watercolor slope body
	float rock_t = clamp((cun_lum - 0.46) / 0.48 + (n_macro - 0.5) * 0.28, 0.0, 1.0);
	vec3 wc_deep = vec3(0.495, 0.532, 0.526); // Soft misty pine-slate wash (zero harsh black blotches!)
	vec3 wc_mid  = vec3(0.648, 0.672, 0.654); // Harmonized pale cyan-grey mountain belly tone
	vec3 wc_lit  = vec3(0.798, 0.782, 0.736); // Warm Xuan-ochre sunlit watercolor glaze
	vec3 rock_col = (rock_t < 0.5)
		? mix(wc_deep, wc_mid, rock_t * 2.0)
		: mix(wc_mid, wc_lit, (rock_t - 0.5) * 2.0);

	// Subtle layered watercolor tide-band granulation (`水彩水痕层次`)
	float tide_line = exp(-sq_t((fract(depth_px * 0.011 + n_macro * 0.55) - 0.5) / 0.085));
	rock_col = mix(rock_col, wc_deep * 0.94, tide_line * 0.10);

	// Top 20px walkable trail glaze: pale bluestone, warm Xuan ochre, and tender early-spring sage watercolor
	float cap_thick = 16.0 + n_edge * 9.0;
	float in_cap = 1.0 - smoothstep(cap_thick - 5.0, cap_thick + 8.0, depth_px);
	vec3 bluestone_glaze = mix(vec3(0.60, 0.64, 0.63), vec3(0.78, 0.79, 0.75), clamp((blue_lum - 0.50) * 1.8 + 0.5, 0.0, 1.0));
	vec3 warm_ochre_wash = vec3(0.815, 0.762, 0.672);
	vec3 tender_sage_wash = mix(vec3(0.605, 0.682, 0.565), vec3(0.688, 0.748, 0.632), n_fine);

	float earth_patch = smoothstep(0.42, 0.74, n_macro);
	float moss_patch = smoothstep(0.38, 0.76, n_wash) * (0.50 + 0.50 * smoothstep(4.0, 22.0, depth_px));
	vec3 trail_col = mix(bluestone_glaze, warm_ochre_wash, earth_patch * 0.56);
	trail_col = mix(trail_col, tender_sage_wash, moss_patch * 0.48);

	if (u_style > 1.5) {
		float peb = smoothstep(0.46, 0.76, tr_noise(v_wpos * 0.085));
		trail_col = mix(trail_col, vec3(0.70, 0.70, 0.65), peb * 0.28);
	}
	vec3 col = mix(rock_col, trail_col, in_cap * 0.84);

	// Whisper-soft sage watercolor bloom just below trail shoulder
	float ledge_moss = exp(-sq_t((depth_px - (cap_thick + 9.0)) / 16.0)) * smoothstep(0.46, 0.78, n_wash);
	col = mix(col, tender_sage_wash * 0.94, ledge_moss * 0.34);

	// Organic chasm rock flanks (100% NaN-safe `sq_t`)
	float depth_t = clamp(depth_px / 120.0, 0.0, 1.0);
	float crag_jag = (n_cliff * 26.0 + (1.0 - cun_lum) * 14.0 + sin(v_wpos.y * 0.05) * 6.0) * depth_t;

	float flank_alpha = 1.0;
	float flank_ink = 0.0;
	if (u_fade_flanks.x > 0.5) {
		float d_left = (v_wpos.x - u_x_bounds.x) - crag_jag;
		flank_alpha *= smoothstep(-1.5, 2.5, d_left);
		if (d_left >= 0.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_left - 2.0) / 2.8)));
		}
	}
	if (u_fade_flanks.y > 0.5) {
		float d_right = (u_x_bounds.y - v_wpos.x) - crag_jag;
		flank_alpha *= smoothstep(-1.5, 2.5, d_right);
		if (d_right >= 0.0) {
			flank_ink = max(flank_ink, exp(-sq_t((d_right - 2.0) / 2.8)));
		}
	}

	// Slender, refined pale-ink dry-brush top hairline (keeps `#151D21` traveler silhouette crisp above!)
	float brush_w = 1.6 + n_edge * 1.6 + (n_fine - 0.5) * 0.6;
	float dry_skip = (0.36 + 0.64 * smoothstep(0.28, 0.68, n_edge)) * (1.0 - moss_patch * 0.42);
	float top_stroke = (1.0 - smoothstep(brush_w - 0.8, brush_w + 1.1, depth_px)) * dry_skip;
	float in_brush = max(top_stroke, flank_ink * 0.72);
	vec3 stroke_col = mix(vec3(0.28, 0.32, 0.33), vec3(0.35, 0.42, 0.34), moss_patch * 0.55);
	col = mix(col, stroke_col, in_brush * 0.52);

	float under_ledge = exp(-sq_t((depth_px - (cap_thick + 5.0)) / 11.0)) * (0.10 + 0.08 * (1.0 - cun_lum));
	col *= (1.0 - under_ledge);

	// Elevation-specific bottom transition
	float bot_alpha = 1.0;
	if (u_ground_mode > 1.5) {
		// Mode 2 (`1-4` Valley Stream Shoreline): soft celadon watercolor submergence into spring stream
		float shore_y = 588.0 + (n_macro - 0.5) * 18.0 + sin(v_wpos.x * 0.019) * 5.0;
		float wet_band = smoothstep(shore_y - 26.0, shore_y + 4.0, v_wpos.y);
		vec3 wet_pebble_bank = mix(vec3(0.42, 0.51, 0.49), vec3(0.56, 0.66, 0.64), n_fine);
		col = mix(col, wet_pebble_bank, wet_band * 0.72);
		float water_rim = exp(-sq_t((v_wpos.y - shore_y) / 3.8));
		col = mix(col, vec3(0.32, 0.42, 0.42), water_rim * 0.32);
		bot_alpha = 1.0 - smoothstep(shore_y - 2.0, shore_y + 28.0, v_wpos.y);
	} else if (u_ground_mode > 0.5) {
		// Mode 1 (`1-1` Low-Elevation Mountain-Foot): smooth pale celadon-mist watercolor transition downward (ZERO dark horizontal seam!)
		float deep_wash = smoothstep(42.0, 220.0, depth_px);
		vec3 valley_base = mix(vec3(0.475, 0.518, 0.504), vec3(0.575, 0.612, 0.585), n_wash * 0.60 + rock_t * 0.40);
		col = mix(col, valley_base, deep_wash * 0.86);
		bot_alpha = 1.0;
	} else {
		// Mode 0 (`1-2` & `1-3` High-Altitude Cloud Abyss): dissolves softly into raw Xuan canyon cloud-mist
		float mist_start = 576.0 + n_macro * 32.0;
		float mist_dissolve = smoothstep(mist_start, 708.0, v_wpos.y);
		vec3 xuan_mist = vec3(0.938, 0.922, 0.882);
		col = mix(col, xuan_mist, mist_dissolve * 0.94);
		bot_alpha = 1.0 - smoothstep(638.0 + n_macro * 24.0, 718.0, v_wpos.y);
	}

	float top_aa = smoothstep(0.0, 1.35, depth_px + 0.6);
	COLOR = vec4(clamp(col, 0.0, 1.0), clamp(top_aa * flank_alpha * bot_alpha, 0.0, 1.0));
}
