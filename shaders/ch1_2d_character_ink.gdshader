shader_type canvas_item;

// GRIS x Northern Song Character Silhouette & Companion Shader (`shaders/ch1_2d_character_ink.gdshader`)
// - 100% Vulkan quad-derivative & NaN safe (uniform mipmap sampling before branches, zero `discard`, guarded `pow`/`sqrt`)
// - Deep Pine-Soot Cloak Core (`#182226`) + Softened Pale-Ink Cloak Hem + Subtle Boot Ground-Mist Air Integration
// - Restrained Cool-Celadon / Warm Xuan-Paper Sunlit Air Rim (`冷青/暖白宣纸受光层次`, strictly interior — zero outer white fringe!)
// - Preserves vibrant warm Cinnabar Palace Lantern (`is_lantern`) & Azurite-Malachite Cyan-Green Spirit Bird (`u_is_spirit_bird`)!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_sun_dir_2d = vec2(-0.5, -0.86);
uniform float u_has_lantern : hint_range(0.0, 1.0) = 0.0;
uniform float u_facing_dir : hint_range(-1.0, 1.0) = 1.0;
uniform float u_paper_strength : hint_range(0.0, 0.35) = 0.15;
uniform float u_is_spirit_bird : hint_range(0.0, 1.0) = 0.0;

varying vec2 v_world_pos;

float ci_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float ci_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(ci_hash(i), ci_hash(i + vec2(1.0, 0.0)), u.x),
		mix(ci_hash(i + vec2(0.0, 1.0)), ci_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	// Sample mipmapped paper BEFORE any branch for 100% uniform Vulkan quad derivatives
	vec3 paper_a = texture(u_paper_tile, v_world_pos / 380.0).rgb;
	vec3 paper_b = texture(u_paper_tile, (v_world_pos + vec2(97.0, 53.0)) / 190.0).rgb;
	vec3 paper_sample = mix(paper_a, paper_b, 0.42);
	vec3 paper_delta = paper_sample - vec3(0.937, 0.922, 0.878);

	float n_paper = ci_noise(v_world_pos * 0.18);
	vec2 jitter = (vec2(n_paper, ci_noise(v_world_pos * 0.31 + 11.3)) - vec2(0.5)) * TEXTURE_PIXEL_SIZE * 0.65;
	vec4 tex = texture(TEXTURE, clamp(UV + jitter, vec2(0.0), vec2(1.0)));

	vec2 r_px = TEXTURE_PIXEL_SIZE * 1.40;
	float a_l = texture(TEXTURE, clamp(UV - vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_r = texture(TEXTURE, clamp(UV + vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_u = texture(TEXTURE, clamp(UV - vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_d = texture(TEXTURE, clamp(UV + vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_avg = (a_l + a_r + a_u + a_d) * 0.25;

	// Wider 9.5-texel probe for soft interior sunlit Xuan/celadon air rim on hood, shoulder & cloak fold (readable in Vista & 3.25x close-up!)
	vec2 r_wide = TEXTURE_PIXEL_SIZE * 9.50;
	float aw_l = texture(TEXTURE, clamp(UV - vec2(r_wide.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float aw_r = texture(TEXTURE, clamp(UV + vec2(r_wide.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float aw_u = texture(TEXTURE, clamp(UV - vec2(0.0, r_wide.y), vec2(0.0), vec2(1.0))).a;
	float aw_d = texture(TEXTURE, clamp(UV + vec2(0.0, r_wide.y), vec2(0.0), vec2(1.0))).a;

	float red_excess = tex.r - tex.b;
	float is_lantern = smoothstep(0.10, 0.26, red_excess) * (1.0 - u_is_spirit_bird);

	float feathered_a = mix(mix(tex.a, a_avg, 0.34 + 0.10 * (n_paper - 0.5)), tex.a, is_lantern);
	if (feathered_a <= 0.008) {
		COLOR = vec4(0.0);
	} else {
		float tex_lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
		vec3 col;
		float ink_body_mask = 1.0 - is_lantern;
		vec2 cell_uv = fract(UV * vec2(7.0, 4.0));

		if (u_is_spirit_bird > 0.5) {
			vec3 bird_dark = vec3(0.095, 0.185, 0.195);
			vec3 bird_jade = vec3(0.235, 0.565, 0.525);
			vec3 bird_breast = vec3(0.745, 0.855, 0.815);
			float b_t = clamp(tex_lum, 0.0, 1.0);
			col = (b_t < 0.52)
				? mix(bird_dark, bird_jade, b_t / 0.52)
				: mix(bird_jade, bird_breast, (b_t - 0.52) / 0.48);
		} else {
			// Poetic Pine-Soot Cloak (`#172125` lifted subtly off dead pitch-black) + Soft Celadon-Ink Folds & Hem
			float hem_wash = smoothstep(0.58, 0.85, cell_uv.y) * (1.0 - smoothstep(0.87, 0.95, cell_uv.y));
			float boot_mist = smoothstep(0.78, 0.94, cell_uv.y);
			vec3 pine_core = vec3(0.092, 0.132, 0.148);
			vec3 fold_highlight = vec3(0.245, 0.308, 0.328);
			vec3 cloak_ink = mix(pine_core, fold_highlight, pow(max(tex_lum, 0.0001), 1.25) * 0.84);
			cloak_ink = mix(cloak_ink, vec3(0.225, 0.285, 0.305), hem_wash * 0.50);
			// Gentle slope air-mist grounding near boots so hero sits inside watercolor atmosphere
			cloak_ink = mix(cloak_ink, vec3(0.265, 0.325, 0.335), boot_mist * 0.28);

			vec3 lantern_col = clamp(tex.rgb * vec3(1.06, 0.96, 0.90) + vec3(0.04, 0.01, 0.0), vec3(0.0), vec3(1.0));
			col = mix(cloak_ink, lantern_col, is_lantern);
		}

		// World-space Xuan paper grain translucency
		col += paper_delta * (u_paper_strength * 1.7) * ink_body_mask;
		col = mix(col, col * (paper_sample / vec3(0.937, 0.922, 0.878)), u_paper_strength * 0.88 * ink_body_mask);

		// Safe world-space outward normal for delicate Sunlit Cool-Celadon / Warm-Xuan Air-Light Rim
		vec2 grad_wide = vec2((aw_l - aw_r) * u_facing_dir, aw_u - aw_d);
		float wide_len = sqrt(max(dot(grad_wide, grad_wide), 0.000001));
		vec2 outward_n = grad_wide / max(wide_len, 0.001);
		float sun_len = sqrt(max(dot(u_sun_dir_2d, u_sun_dir_2d), 0.000001));
		vec2 sun_unit = u_sun_dir_2d / max(sun_len, 0.001);

		float rim_keep = 0.0;
		if (u_is_spirit_bird < 0.5 && ink_body_mask > 0.05) {
			float sun_align = clamp(dot(outward_n, sun_unit) * 0.85 + 0.25, 0.0, 1.0);
			float min_wide_a = min(min(aw_l, aw_r), min(aw_u, aw_d));
			// Strictly interior air-light band (`tex.a` solid, `min_wide_a` near edge) -> ZERO harsh white outline outside alpha!
			float inner_rim_band = (1.0 - smoothstep(0.06, 0.86, min_wide_a))
				* smoothstep(0.38, 0.88, tex.a)
				* (1.0 - smoothstep(0.76, 0.93, cell_uv.y));
			vec3 celadon_air = vec3(0.585, 0.728, 0.735);
			vec3 warm_xuan_light = vec3(0.868, 0.864, 0.812);
			vec3 sunlit_rim_col = mix(celadon_air, warm_xuan_light, 0.44 + 0.24 * n_paper);
			float rim_amt = clamp(inner_rim_band * pow(max(sun_align, 0.0001), 1.22) * (0.58 + 0.16 * n_paper), 0.0, 0.60);
			col = mix(col, sunlit_rim_col, rim_amt * ink_body_mask);
			rim_keep = rim_amt;
		}

		// Zero-White-Fringe Wet-Ink Outer Subpixel Convergence (preserves interior sunlit air rim!)
		float min_nb_a = min(min(a_l, a_r), min(a_u, a_d));
		float edge_bleed_t = smoothstep(0.66, 0.08, min(min(tex.a, feathered_a), min_nb_a)) * ink_body_mask * (1.0 - rim_keep * 0.74);
		vec3 deep_edge = (u_is_spirit_bird > 0.5) ? vec3(0.105, 0.225, 0.225) : vec3(0.125, 0.172, 0.190);
		col = mix(col, min(col, deep_edge), edge_bleed_t * 0.74);

		// Restrained Foremost Sleeve/Lapel Cinnabar Rim when carrying lantern
		vec2 grad_v2 = vec2((a_l - a_r) * u_facing_dir, a_u - a_d);
		float edge_mag = clamp(sqrt(max(dot(grad_v2, grad_v2), 0.000001)) * 1.55, 0.0, 1.0);
		if (u_has_lantern > 0.01 && ink_body_mask > 0.05 && u_is_spirit_bird < 0.5) {
			vec2 d_lamp = (cell_uv - vec2(0.61, 0.55)) * vec2(1.25, 1.05);
			float dist_to_lamp = sqrt(max(dot(d_lamp, d_lamp), 0.000001));
			float lamp_proximity = exp(-pow(max(dist_to_lamp / 0.25, 0.0001), 1.75));
			float facing_lamp = clamp((a_l - a_r) * 1.95, 0.0, 1.0);
			float cinnabar_rim = pow(max(lamp_proximity, 0.0001), 2.1) * edge_mag * facing_lamp * u_has_lantern * ink_body_mask;
			col = mix(col, vec3(0.93, 0.36, 0.19), clamp(cinnabar_rim * 0.78, 0.0, 0.48));
		}

		COLOR = vec4(clamp(col, 0.0, 1.0), clamp(feathered_a * COLOR.a, 0.0, 1.0));
	}
}
