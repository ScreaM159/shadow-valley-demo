shader_type canvas_item;

// Chapter 1 Authentic Hand-Painted Sprite Silhouette Wet-Ink Shadow Shader (`ch1_2d_ink_shadow.gdshader`)
// - Rich Northern Song wet pine-soot ink interior (#161A1D)
// - Raw-Xuan capillary bleed & brushstroke gradation
// - Restrained warm Cinnabar-Vermilion outer ink bleed (`u_is_lantern_cast`, strictly matching Reference Image B!)
// - Smooth UV-border feathering (`u_feather_uv_edges`) eliminating rectangular crop cuts on `1-2` bent pine branch!
// - Pixel-exact `wall_cloud_gap_mask.png` clipping in `1-3` (`0` floating pine needles inside the Cloud-Gate cavern!).

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_wall_mask_tex : filter_linear, repeat_disable;

uniform vec4 u_ink_core : source_color = vec4(0.088, 0.104, 0.114, 0.91);
uniform vec4 u_ink_wash : source_color = vec4(0.176, 0.198, 0.208, 0.80);
uniform vec4 u_cinnabar_rim : source_color = vec4(0.79, 0.255, 0.155, 1.0);
uniform float u_is_lantern_cast : hint_range(0.0, 1.0) = 0.0;
uniform float u_condensed_boost : hint_range(0.0, 1.0) = 1.0;
uniform float u_opacity_scale : hint_range(0.0, 1.0) = 1.0;
uniform float u_soft_left_uv : hint_range(0.0, 0.3) = 0.0;

uniform float u_use_wall_mask : hint_range(0.0, 1.0) = 0.0;
uniform vec4 u_wall_rect = vec4(0.0, 0.0, 1.0, 1.0);
uniform float u_use_receiver_box : hint_range(0.0, 1.0) = 0.0;
uniform vec4 u_receiver_box = vec4(-99999.0, -99999.0, 99999.0, 99999.0);

varying vec2 v_world_pos;

float sh_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sh_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(sh_hash(i), sh_hash(i + vec2(1.0, 0.0)), u.x),
		mix(sh_hash(i + vec2(0.0, 1.0)), sh_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sh_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.55;
	for (int i = 0; i < 3; i++) {
		v += a * sh_noise(p);
		p = p * 2.13 + vec2(19.4, 7.8);
		a *= 0.45;
	}
	return v;
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	float clip_alpha = 1.0;

	if (u_use_receiver_box > 0.5) {
		// Wide 64px organic FBM mist-fade at receiver bounds -> STRICTLY ZERO vertical rectangular shadow cut-offs!
		float edge_n = (sh_fbm(v_world_pos * 0.035) - 0.5) * 28.0;
		float in_x = smoothstep(u_receiver_box.x - 16.0, u_receiver_box.x + 56.0, v_world_pos.x + edge_n)
			* smoothstep(u_receiver_box.z + 16.0, u_receiver_box.z - 56.0, v_world_pos.x + edge_n);
		float in_y = smoothstep(u_receiver_box.y - 16.0, u_receiver_box.y + 44.0, v_world_pos.y + edge_n)
			* smoothstep(u_receiver_box.w + 16.0, u_receiver_box.w - 44.0, v_world_pos.y + edge_n);
		clip_alpha *= in_x * in_y;
	}

	if (u_use_wall_mask > 0.5) {
		vec2 wuv = (v_world_pos - u_wall_rect.xy) / max(u_wall_rect.zw, vec2(1.0));
		if (wuv.x < 0.0 || wuv.x > 1.0 || wuv.y < 0.0 || wuv.y > 1.0) {
			discard;
		}
		float solid_wall = texture(u_wall_mask_tex, wuv).r;
		if (solid_wall < 0.54) {
			discard;
		}
		clip_alpha *= smoothstep(0.54, 0.78, solid_wall);
	}

	if (u_soft_left_uv > 0.001) {
		clip_alpha *= smoothstep(0.0, u_soft_left_uv, UV.x);
	}

	if (clip_alpha <= 0.005) {
		discard;
	}

	float n_fiber = sh_fbm(v_world_pos * 0.065);
	float n_fine = sh_noise(v_world_pos * 0.25);
	vec3 paper_grain = texture(u_paper_tile, v_world_pos / 512.0).rgb;
	float paper_mod = (paper_grain.r - 0.93) * 1.4;

	vec2 jitter = (vec2(n_fiber, n_fine) - vec2(0.48)) * TEXTURE_PIXEL_SIZE * 1.4;
	vec4 c0 = texture(TEXTURE, clamp(UV + jitter, vec2(0.0), vec2(1.0)));

	// Tight wet-ink capillary bleed (1.8..3.8 texels)
	vec2 r_uv = TEXTURE_PIXEL_SIZE * (1.8 + n_fiber * 2.0);
	float h1 = texture(TEXTURE, clamp(UV + vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float h2 = texture(TEXTURE, clamp(UV - vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float h3 = texture(TEXTURE, clamp(UV + vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0))).a;
	float h4 = texture(TEXTURE, clamp(UV - vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0))).a;
	float h5 = texture(TEXTURE, clamp(UV + r_uv * 0.72, vec2(0.0), vec2(1.0))).a;
	float h6 = texture(TEXTURE, clamp(UV - r_uv * 0.72, vec2(0.0), vec2(1.0))).a;
	float h7 = texture(TEXTURE, clamp(UV + vec2(r_uv.x, -r_uv.y) * 0.72, vec2(0.0), vec2(1.0))).a;
	float h8 = texture(TEXTURE, clamp(UV + vec2(-r_uv.x, r_uv.y) * 0.72, vec2(0.0), vec2(1.0))).a;

	float halo_avg = (h1 + h2 + h3 + h4 + h5 + h6 + h7 + h8) * 0.125;
	float halo_max = max(max(max(h1, h2), max(h3, h4)), max(max(h5, h6), max(h7, h8)));
	float capillary_bleed = mix(halo_avg, halo_max, 0.42) * (0.56 + 0.36 * n_fiber);

	// Wider outer Cinnabar-Vermilion Xuan bleed sample (4.2..7.2 texels) when cast by Cinnabar Palace Lantern (Ref Image B)!
	float cin_halo = 0.0;
	if (u_is_lantern_cast > 0.01) {
		vec2 rc = TEXTURE_PIXEL_SIZE * (4.4 + n_fiber * 3.0);
		float c1 = texture(TEXTURE, clamp(UV + vec2(rc.x, 0.0), vec2(0.0), vec2(1.0))).a;
		float c2 = texture(TEXTURE, clamp(UV - vec2(rc.x, 0.0), vec2(0.0), vec2(1.0))).a;
		float c3 = texture(TEXTURE, clamp(UV + vec2(0.0, rc.y), vec2(0.0), vec2(1.0))).a;
		float c4 = texture(TEXTURE, clamp(UV - vec2(0.0, rc.y), vec2(0.0), vec2(1.0))).a;
		float c5 = texture(TEXTURE, clamp(UV + rc * 0.72, vec2(0.0), vec2(1.0))).a;
		float c6 = texture(TEXTURE, clamp(UV - rc * 0.72, vec2(0.0), vec2(1.0))).a;
		cin_halo = max(max(max(c1, c2), max(c3, c4)), max(c5, c6));
	}

	float core_a = c0.a;
	float raw_alpha = clamp(max(core_a, capillary_bleed), 0.0, 1.0);

	float orig_lum = dot(c0.rgb, vec3(0.299, 0.587, 0.114));
	float stroke_dark = clamp(1.0 - orig_lum * 0.80, 0.0, 1.0);
	vec3 col = mix(u_ink_wash.rgb, u_ink_core.rgb, stroke_dark * core_a);

	float bleed_margin = clamp((capillary_bleed - core_a * 0.70) * 1.8, 0.0, 1.0);
	col *= (1.0 - bleed_margin * 0.12 + paper_mod * 0.08);
	float density_a = mix(u_ink_wash.a, u_ink_core.a, stroke_dark * 0.75 + 0.25);

	// Poetic Northern Song Cinnabar-Vermilion warm ink bleed around outer bough & pine-needle fringes (Ref Image B)!
	if (u_is_lantern_cast > 0.01) {
		float outer_zone = 1.0 - smoothstep(0.22, 0.74, core_a);
		float cinnabar_bleed = clamp(max(cin_halo - core_a * 0.55, halo_max - core_a * 0.45) * 1.25, 0.0, 1.0)
			* outer_zone * (0.72 + 0.28 * n_fiber) * u_is_lantern_cast;
		col = mix(col, u_cinnabar_rim.rgb, clamp(cinnabar_bleed * 0.78, 0.0, 0.76));
		raw_alpha = max(raw_alpha, cinnabar_bleed * 0.64);
	}

	if (raw_alpha <= 0.012) {
		discard;
	}

	float final_a = raw_alpha * density_a * mix(0.70, 1.0, u_condensed_boost) * u_opacity_scale * clip_alpha * COLOR.a;
	if (final_a <= 0.008) {
		discard;
	}
	COLOR = vec4(clamp(col, 0.0, 1.0), clamp(final_a, 0.0, 0.94));
}
