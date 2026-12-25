shader_type canvas_item;

// GRIS x Northern Song Character Silhouette & Companion Shader (`shaders/ch1_2d_character_ink.gdshader`)
// - 100% Vulkan quad-derivative & NaN safe (uniform mipmap sampling before branches, zero `discard`, guarded `pow`/`sqrt`)
// - High-contrast Deep Pine-Soot Cloak Core (`#151D21` = `vec3(0.082, 0.114, 0.129)`) + Softened Pale-Ink Cloak Hem (`#2D393F`)
// - Zero-White-Fringe Wet-Ink Edge Convergence (`#151D21`..`#1E262A`)
// - Preserves vibrant warm Cinnabar Palace Lantern (`is_lantern`) & Azurite-Malachite Cyan-Green Spirit Bird (`u_is_spirit_bird`)!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_sun_dir_2d = vec2(-0.5, -0.86);
uniform float u_has_lantern : hint_range(0.0, 1.0) = 0.0;
uniform float u_facing_dir : hint_range(-1.0, 1.0) = 1.0;
uniform float u_paper_strength : hint_range(0.0, 0.35) = 0.14;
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

	vec2 r_px = TEXTURE_PIXEL_SIZE * 1.35;
	float a_l = texture(TEXTURE, clamp(UV - vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_r = texture(TEXTURE, clamp(UV + vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_u = texture(TEXTURE, clamp(UV - vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_d = texture(TEXTURE, clamp(UV + vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_avg = (a_l + a_r + a_u + a_d) * 0.25;

	float red_excess = tex.r - tex.b;
	float is_lantern = smoothstep(0.10, 0.26, red_excess) * (1.0 - u_is_spirit_bird);

	float feathered_a = mix(mix(tex.a, a_avg, 0.28 + 0.10 * (n_paper - 0.5)), tex.a, is_lantern);
	if (feathered_a <= 0.008) {
		COLOR = vec4(0.0);
	} else {
		float tex_lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
		vec3 col;
		float ink_body_mask = 1.0 - is_lantern;

		if (u_is_spirit_bird > 0.5) {
			// Azurite-Malachite Cyan-Green Spirit Bird (`青绿灵鸟`) visual anchor
			vec3 bird_dark = vec3(0.095, 0.185, 0.195);
			vec3 bird_jade = vec3(0.235, 0.565, 0.525);
			vec3 bird_breast = vec3(0.745, 0.855, 0.815);
			float b_t = clamp(tex_lum, 0.0, 1.0);
			col = (b_t < 0.52)
				? mix(bird_dark, bird_jade, b_t / 0.52)
				: mix(bird_jade, bird_breast, (b_t - 0.52) / 0.48);
		} else {
			// Deep Pine-Soot Cloak Silhouette (`#151D21` = `vec3(0.082, 0.114, 0.129)`) + Soft Pale-Ink Hem Edge
			vec2 cell_uv = fract(UV * vec2(7.0, 4.0));
			float hem_wash = smoothstep(0.62, 0.86, cell_uv.y) * (1.0 - smoothstep(0.87, 0.94, cell_uv.y));
			vec3 pine_core = vec3(0.082, 0.114, 0.129); // Exact `#151D21` deep pine-soot core!
			vec3 fold_highlight = vec3(0.205, 0.258, 0.278); // Restrained wet-ink fold sheen (keeps 6%~7.8% silhouette unmistakably bold!)
			vec3 cloak_ink = mix(pine_core, fold_highlight, pow(max(tex_lum, 0.0001), 1.35) * 0.78);
			// Softened pale-ink lower cloak hem wash (`柔化淡墨衣摆边`)
			cloak_ink = mix(cloak_ink, vec3(0.188, 0.238, 0.258), hem_wash * 0.45);
			// Warm luminous Cinnabar red lantern boost
			vec3 lantern_col = clamp(tex.rgb * vec3(1.06, 0.96, 0.90) + vec3(0.04, 0.01, 0.0), vec3(0.0), vec3(1.0));
			col = mix(cloak_ink, lantern_col, is_lantern);
		}

		// World-space Xuan paper grain translucency
		col += paper_delta * (u_paper_strength * 1.6) * ink_body_mask;
		col = mix(col, col * (paper_sample / vec3(0.937, 0.922, 0.878)), u_paper_strength * 0.85 * ink_body_mask);

		// Zero-White-Fringe Wet-Ink Edge Convergence (`#151D21`..`#1D262B`)
		float min_nb_a = min(min(a_l, a_r), min(a_u, a_d));
		float edge_bleed_t = smoothstep(0.90, 0.20, min(min(tex.a, feathered_a), min_nb_a)) * ink_body_mask;
		vec3 deep_edge = (u_is_spirit_bird > 0.5) ? vec3(0.105, 0.225, 0.225) : vec3(0.090, 0.122, 0.138);
		col = mix(col, min(col, deep_edge), edge_bleed_t * 0.94);

		// Safe gradient length (zero `length(0)` derivative NaN)
		vec2 grad_v2 = vec2((a_l - a_r) * u_facing_dir, a_u - a_d);
		float edge_mag = clamp(sqrt(max(dot(grad_v2, grad_v2), 0.000001)) * 1.55, 0.0, 1.0);

		// Restrained Foremost Sleeve/Lapel Cinnabar Rim when carrying lantern
		if (u_has_lantern > 0.01 && ink_body_mask > 0.05 && u_is_spirit_bird < 0.5) {
			vec2 cell_uv = fract(UV * vec2(7.0, 4.0));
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
