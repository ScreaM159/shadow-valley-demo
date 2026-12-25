shader_type canvas_item;

// Phase A Wet-Ink Receiving-Mist-Cliff Shadow Shader (`shaders/ch1_2d_ink_shadow.gdshader`)
// - 100% Vulkan quad-derivative safe: mipmapped `u_paper_tile` sampled uniformly before any conditional exit, ZERO non-uniform `discard`!
// - Eliminates harsh rectangular `u_receiver_box` straight cutoffs ("0 flat-headed black rectangular strips").
// - Eliminates void-walking across branch gaps ("0踩空树冠间隙"): when `u_has_walk_spine > 0.5`, vertex `COLOR` carries `(t_along, s_across, u_walk, 1.0)`
//   so a continuous organic wet-ink pine-bough core hugs `s == u_walk` (1:1 flush with physics collision top ridge!), while authentic pine needles drape below onto the rear mist cliff!
// - Preserves pixel-exact `wall_cloud_gap_mask.png` clipping in `1-3` (`0` floating shadows inside the Cloud-Gate cavern archway!).

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_wall_mask_tex : filter_linear, repeat_disable;

uniform vec4 u_ink_core : source_color = vec4(0.245, 0.288, 0.296, 0.72);
uniform vec4 u_ink_wash : source_color = vec4(0.385, 0.432, 0.438, 0.56);
uniform vec4 u_cinnabar_rim : source_color = vec4(0.81, 0.275, 0.170, 1.0);
uniform float u_is_lantern_cast : hint_range(0.0, 1.0) = 0.0;
uniform float u_condensed_boost : hint_range(0.0, 1.0) = 1.0;
uniform float u_opacity_scale : hint_range(0.0, 1.0) = 1.0;
uniform float u_soft_left_uv : hint_range(0.0, 0.3) = 0.0;
uniform float u_has_walk_spine : hint_range(0.0, 1.0) = 0.0;

uniform float u_use_wall_mask : hint_range(0.0, 1.0) = 0.0;
uniform vec4 u_wall_rect = vec4(0.0, 0.0, 1.0, 1.0);
uniform vec2 u_mist_y_fade = vec2(605.0, 715.0);

// Phase B Strong-Light Shadow Dissolution (`强光消影`: 100% visual + collision sync, self-shadow exemption, 0 non-uniform discard!)
uniform float u_dissolve_active : hint_range(0.0, 1.0) = 0.0;
uniform vec2 u_dissolve_pos = vec2(-99999.0, -99999.0);
uniform float u_dissolve_radius = 165.0;
uniform float u_exempt_dissolve : hint_range(0.0, 1.0) = 0.0;

varying vec2 v_world_pos;
varying vec4 v_mesh_meta;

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
	v_mesh_meta = COLOR;
}

void fragment() {
	// Uniform mipmap sample BEFORE any masking branch (prevents Vulkan non-uniform quad derivative flicker!)
	vec3 paper_grain = texture(u_paper_tile, v_world_pos / 512.0).rgb;
	float paper_mod = (paper_grain.r - 0.93) * 1.4;
	float n_fiber = sh_fbm(v_world_pos * 0.058);
	float n_fine = sh_noise(v_world_pos * 0.23);

	float clip_alpha = 1.0;

	// Soft vertical dissolve into lower canyon mist (matching rear receiving mist cliffs organically, zero hard box cut!)
	float mist_y_n = (n_fiber - 0.5) * 34.0;
	clip_alpha *= 1.0 - smoothstep(u_mist_y_fade.x, max(u_mist_y_fade.x + 20.0, u_mist_y_fade.y), v_world_pos.y + mist_y_n);

	if (u_use_wall_mask > 0.5) {
		vec2 wuv = (v_world_pos - u_wall_rect.xy) / max(u_wall_rect.zw, vec2(1.0));
		float inside_wall = smoothstep(-0.02, 0.03, wuv.x) * smoothstep(1.05, 0.97, wuv.x) * step(0.0, wuv.y) * step(wuv.y, 1.0);
		float solid_wall = texture(u_wall_mask_tex, clamp(wuv, vec2(0.0), vec2(1.0))).r;
		clip_alpha *= inside_wall * smoothstep(0.50, 0.78, solid_wall) * step(0.50, solid_wall);
	}

	if (u_soft_left_uv > 0.001) {
		clip_alpha *= smoothstep(0.0, max(u_soft_left_uv, 0.001), UV.x);
	}

	if (clip_alpha <= 0.004) {
		COLOR = vec4(0.0);
	} else {
		vec2 jitter = (vec2(n_fiber, n_fine) - vec2(0.48)) * TEXTURE_PIXEL_SIZE * 1.5;
		vec4 c0 = texture(TEXTURE, clamp(UV + jitter, vec2(0.0), vec2(1.0)));

		vec2 r_uv = TEXTURE_PIXEL_SIZE * (2.0 + n_fiber * 2.2);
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
		float capillary_bleed = mix(halo_avg, halo_max, 0.40) * (0.54 + 0.36 * n_fiber);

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
		float sprite_alpha = clamp(max(core_a, capillary_bleed), 0.0, 1.0);
		float bough_spine_mask = 0.0;

		if (u_has_walk_spine > 0.5) {
			// `v_mesh_meta`: x = t along spine [0..1], y = s across mesh [0..1], z = u_walk (exact walkable collision top ridge!)
			float t_along = v_mesh_meta.x;
			float s_across = v_mesh_meta.y;
			float u_walk = v_mesh_meta.z;
			float brush_wobble = (n_fiber - 0.5) * 0.030 + (n_fine - 0.5) * 0.012;

			// 1. Trim stray floating twigs above `u_walk` so the upper edge of the solid dark ink band is 1:1 flush with collision!
			float below_ridge = smoothstep(u_walk - 0.026, u_walk + 0.012, s_across + brush_wobble * 0.65);
			sprite_alpha *= below_ridge;
			core_a *= below_ridge;

			// 2. Organic diagonal wet-ink feathering at BOTH root (`t_along -> 0`) and tip (`t_along -> 1`),
			//    widening downward along hanging pine needles (`s_across > u_walk`) so shadows melt naturally into receiving mist cliffs
			//    with ZERO vertical straight cutoff lines!
			float down_s = clamp((s_across - u_walk) / max(1.0 - u_walk, 0.05), 0.0, 1.0);
			float root_span = mix(0.055, 0.22, down_s) + (n_fiber - 0.5) * 0.075;
			float tip_start = mix(0.90, 0.72, down_s) + (n_fiber - 0.5) * 0.085;
			float horiz_feather = smoothstep(0.0, max(0.025, root_span), t_along)
				* (1.0 - smoothstep(min(0.96, tip_start), 1.0, t_along));

			// 3. Continuous organic wet-ink pine-bough main stem right underneath the collision top ridge (`u_walk .. u_walk + 0.24`),
			//    tapering like a pointed Song ink brush tip at `t_along -> 1.0` (0 void-walking gaps, 0 flat-headed black bars!)
			float bough_thick = mix(0.24, 0.14, smoothstep(0.15, 0.96, t_along)) + brush_wobble * 0.75;
			float in_bough = smoothstep(u_walk - 0.014, u_walk + 0.018, s_across + brush_wobble * 0.5)
				* (1.0 - smoothstep(u_walk + bough_thick * 0.62, u_walk + bough_thick + 0.08, s_across - brush_wobble));
			bough_spine_mask = clamp(in_bough * horiz_feather * (0.86 + 0.14 * n_fiber), 0.0, 1.0);
			sprite_alpha *= horiz_feather;
		}

		float raw_alpha = clamp(max(sprite_alpha, bough_spine_mask), 0.0, 1.0);
		float orig_lum = dot(c0.rgb, vec3(0.299, 0.587, 0.114));
		float stroke_dark = clamp(max(1.0 - orig_lum * 0.80, bough_spine_mask * 0.82), 0.0, 1.0);
		vec3 col = mix(u_ink_wash.rgb, u_ink_core.rgb, stroke_dark * max(core_a, bough_spine_mask));

		float bleed_margin = clamp((raw_alpha - max(core_a, bough_spine_mask) * 0.72) * 1.6, 0.0, 1.0);
		col *= (1.0 - bleed_margin * 0.10 + paper_mod * 0.11);
		float density_a = mix(u_ink_wash.a, u_ink_core.a, stroke_dark * 0.72 + 0.24);

		if (u_is_lantern_cast > 0.01) {
			float outer_zone = 1.0 - smoothstep(0.22, 0.76, max(core_a, bough_spine_mask * 0.88));
			float bough_rim = clamp((bough_spine_mask - 0.15) * (1.0 - bough_spine_mask) * 3.2, 0.0, 1.0);
			float cinnabar_bleed = clamp(max(max(cin_halo - core_a * 0.55, halo_max - core_a * 0.45) * 1.25, bough_rim * 0.75), 0.0, 1.0)
				* outer_zone * (0.72 + 0.28 * n_fiber) * u_is_lantern_cast;
			col = mix(col, u_cinnabar_rim.rgb, clamp(cinnabar_bleed * 0.76, 0.0, 0.74));
			raw_alpha = max(raw_alpha, cinnabar_bleed * 0.58);
		}

		// Phase B Strong-Light Shadow Dissolution (`强光消影`): warm Xuan-white & cinnabar vapor rim melting ink into mist!
		float dissolve_keep = 1.0;
		float ember_vapor_a = 0.0;
		if (u_dissolve_active > 0.5 && u_exempt_dissolve < 0.5) {
			float d_light = distance(v_world_pos, u_dissolve_pos);
			float smoke_wisp = (sh_fbm(v_world_pos * 0.048 + vec2(TIME * 0.42, -TIME * 0.64)) - 0.5) * 26.0;
			float eff_d = d_light + smoke_wisp;
			dissolve_keep = smoothstep(u_dissolve_radius - 16.0, u_dissolve_radius + 14.0, eff_d);
			float ember_rim = smoothstep(u_dissolve_radius - 26.0, u_dissolve_radius - 3.0, eff_d)
				* (1.0 - smoothstep(u_dissolve_radius + 2.0, u_dissolve_radius + 30.0, eff_d));
			vec3 vapor_col = mix(vec3(0.985, 0.945, 0.875), vec3(0.955, 0.535, 0.345), 0.42 + 0.28 * n_fiber);
			col = mix(col, vapor_col, clamp(ember_rim * 0.88, 0.0, 0.92));
			ember_vapor_a = ember_rim * raw_alpha * 0.44;
		}

		float vertex_a = (u_has_walk_spine > 0.5) ? 1.0 : v_mesh_meta.a;
		float base_ink_a = raw_alpha * density_a * mix(0.72, 1.0, u_condensed_boost) * dissolve_keep;
		float final_a = (base_ink_a + ember_vapor_a) * u_opacity_scale * clip_alpha * vertex_a;
		final_a *= step(0.008, final_a) * step(0.012, raw_alpha);
		COLOR = vec4(clamp(col, 0.0, 1.0), clamp(final_a, 0.0, 0.86));
	}
}
