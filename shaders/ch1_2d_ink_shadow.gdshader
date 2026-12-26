shader_type canvas_item;

// Poetic Northern Song Freehand Splashed-Ink (`写意泼墨/淡墨水彩影脊`) & Organic Vapor-Arc Dissolve Shader
// (`shaders/ch1_2d_ink_shadow.gdshader`)
// - 100% Vulkan quad-derivative safe: mipmapped `u_paper_tile` sampled uniformly before any conditional exit, ZERO `discard`!
// - Eliminates "straight horizontal grey bar + upside-down flipped water-reflection pine tree" (`无直线横杠倒挂树`):
//   Heavily diffuses raw sprite samples into soft painterly dappled ink clouds blended with five-tone Song splashed-ink
//   (`墨分五色: 浓/重/淡/清/雾`), featuring a soft brush-feathered walkable upper crest (`1:1` flush with `SegmentShape2D` spine)
//   and undulating misty ink washes melting organically down into the receiving mist cliff (`有虚有实`)!
// - Upgrades Strong-Light Shadow Dissolution (`1-3a` `R_dissolve`) from a stiff vertical orange line into a sweeping,
//   organic concave water-vapor dissolution arc (`有机柔和的水雾消融弧边`) with delicate warm-ivory/amber glow & fiber speckles,
//   strictly anchored at `d == u_dissolve_radius` along the walkable top ridge (`down_s == 0`) for 1:1 physics synchronization!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_wall_mask_tex : filter_linear, repeat_disable;

uniform vec4 u_ink_core : source_color = vec4(0.285, 0.342, 0.352, 0.68);
uniform vec4 u_ink_wash : source_color = vec4(0.475, 0.542, 0.548, 0.44);
uniform vec4 u_cinnabar_rim : source_color = vec4(0.82, 0.315, 0.205, 1.0);
uniform float u_is_lantern_cast : hint_range(0.0, 1.0) = 0.0;
uniform float u_condensed_boost : hint_range(0.0, 1.0) = 1.0;
uniform float u_opacity_scale : hint_range(0.0, 1.0) = 1.0;
uniform float u_soft_left_uv : hint_range(0.0, 0.3) = 0.0;
uniform float u_has_walk_spine : hint_range(0.0, 1.0) = 0.0;
uniform float u_is_pavilion_3x : hint_range(0.0, 1.0) = 0.0;

uniform float u_use_wall_mask : hint_range(0.0, 1.0) = 0.0;
uniform vec4 u_wall_rect = vec4(0.0, 0.0, 1.0, 1.0);
uniform vec2 u_mist_y_fade = vec2(605.0, 715.0);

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

float sq_sh(float x) {
	return x * x;
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
	v_mesh_meta = COLOR;
}

void fragment() {
	// Uniform mipmap sample BEFORE any masking branch (prevents Vulkan non-uniform quad derivative flicker!)
	vec3 paper_grain = texture(u_paper_tile, v_world_pos / 460.0).rgb;
	float paper_mod = (paper_grain.r - 0.935) * 1.6;
	float n_swell = sh_fbm(v_world_pos * 0.015 + vec2(3.1, 7.4));
	float n_cloud = sh_fbm(v_world_pos * 0.034 + vec2(11.2, 4.6));
	float n_fiber = sh_fbm(v_world_pos * 0.072);
	float n_fine = sh_noise(v_world_pos * 0.24);

	float clip_alpha = 1.0;
	float mist_y_n = (n_swell - 0.5) * 52.0 + (n_cloud - 0.5) * 24.0;
	clip_alpha *= 1.0 - smoothstep(u_mist_y_fade.x - 18.0, max(u_mist_y_fade.x + 28.0, u_mist_y_fade.y), v_world_pos.y + mist_y_n);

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
		float down_s = 0.0;
		float raw_alpha = 0.0;
		float stroke_dark = 0.0;
		float cinnabar_rim_mask = 0.0;

		if (u_has_walk_spine > 0.5) {
			// Freehand Splashed-Ink & Multi-Wash Shadow Ridge (`写意泼墨/淡墨水彩影脊`, ZERO inverted sharp pine tree!)
			float t_along = v_mesh_meta.x;
			float s_across = v_mesh_meta.y;
			float u_walk = v_mesh_meta.z;
			down_s = clamp((s_across - u_walk) / max(1.0 - u_walk, 0.05), 0.0, 1.0);

			// Wide-kernel watercolor diffusion of the caster sprite so it acts purely as organic dappled foliage density
			// (completely erasing sharp upside-down pine needle fans!)
			vec2 blur_r1 = TEXTURE_PIXEL_SIZE * (8.5 + n_cloud * 7.5);
			vec2 blur_r2 = TEXTURE_PIXEL_SIZE * (18.0 + n_swell * 12.0);
			vec2 uv_warp = UV + vec2((n_cloud - 0.5) * 0.08, (n_swell - 0.5) * 0.07);
			float d1 = texture(TEXTURE, clamp(uv_warp + vec2(blur_r1.x, blur_r1.y), vec2(0.0), vec2(1.0))).a;
			float d2 = texture(TEXTURE, clamp(uv_warp - vec2(blur_r1.x, blur_r1.y), vec2(0.0), vec2(1.0))).a;
			float d3 = texture(TEXTURE, clamp(uv_warp + vec2(blur_r1.x, -blur_r1.y), vec2(0.0), vec2(1.0))).a;
			float d4 = texture(TEXTURE, clamp(uv_warp + vec2(-blur_r1.x, blur_r1.y), vec2(0.0), vec2(1.0))).a;
			float d5 = texture(TEXTURE, clamp(uv_warp + vec2(blur_r2.x, 0.0), vec2(0.0), vec2(1.0))).a;
			float d6 = texture(TEXTURE, clamp(uv_warp - vec2(blur_r2.x, 0.0), vec2(0.0), vec2(1.0))).a;
			float dappled_foliage = (d1 + d2 + d3 + d4 + d5 + d6) / 6.0;

			// 1. Organic wet-brush upper crest centered on `s_across == u_walk` (zero laser-straight grey bar!)
			float crest_undulate = (n_cloud - 0.5) * 0.048 + (n_fiber - 0.5) * 0.026 + sin(t_along * 15.0 + n_swell * 4.0) * 0.014;
			float s_rel = s_across - (u_walk + crest_undulate * 0.55);

			// Soft pale-ink capillary halo bleeding gently 4~7px above `u_walk`, transitioning into firm walkable ink core
			float upper_capillary = smoothstep(-0.068, -0.006, s_rel) * (1.0 - smoothstep(0.010, 0.085, s_rel));
			float enter_core = smoothstep(-0.024, 0.026, s_rel);

			// 2. Diagonal calligraphic brush entry/exit feathering at root (`t -> 0`) and tip (`t -> 1`)
			//    curving gracefully inward along `down_s` so there are ZERO vertical cut lines at chasm flanks!
			float root_curve = mix(0.035, 0.30, pow(down_s, 0.85)) + (n_cloud - 0.5) * 0.095;
			float tip_curve = mix(0.965, 0.66, pow(down_s, 0.85)) + (n_cloud - 0.5) * 0.105;
			float along_env = smoothstep(0.0, max(0.028, root_curve), t_along)
				* (1.0 - smoothstep(min(0.975, tip_curve), 1.0, t_along));

			// 3. Undulating splashed-ink curtain depth draping down the mist cliff (`有虚有实`, `墨分五色`)
			float curtain_reach = 0.22 + 0.52 * smoothstep(0.18, 0.84, n_swell)
				+ 0.20 * smoothstep(0.15, 0.75, dappled_foliage)
				+ sin(t_along * 9.5 + n_cloud * 3.2) * 0.08;
			curtain_reach *= (0.72 + 0.28 * sin(clamp(t_along, 0.0, 1.0) * 3.14159265));

			// Walkable ink ridge core (`浓/重墨`, tapers naturally like a Chinese calligraphy brush stroke)
			float ridge_band_h = mix(0.155, 0.095, smoothstep(0.15, 0.95, t_along)) + (n_cloud - 0.5) * 0.045;
			float ridge_core = enter_core * (1.0 - smoothstep(ridge_band_h * 0.48, ridge_band_h + 0.085, max(s_rel, 0.0)));

			// Lower misty ink-wash body (`淡/清墨`) with Xuan-fiber dry-brush `飞白` & watercolor backrun contours
			float wash_body = enter_core * (1.0 - smoothstep(curtain_reach * 0.42, max(curtain_reach, 0.16), down_s + (n_fiber - 0.5) * 0.14));
			float feibai_grain = 0.70 + 0.30 * smoothstep(0.28, 0.76, n_cloud * 0.6 + dappled_foliage * 0.4 + paper_mod * 0.5);
			float water_backrun = exp(-sq_sh((down_s - curtain_reach * 0.76) / 0.055)) * enter_core * 0.22;

			raw_alpha = clamp((max(ridge_core * 0.92, wash_body * 0.68 * feibai_grain) + upper_capillary * 0.34 + water_backrun) * along_env, 0.0, 1.0);
			stroke_dark = clamp(ridge_core * 0.88 + wash_body * 0.32 * dappled_foliage + water_backrun * 0.5, 0.0, 1.0);
			cinnabar_rim_mask = clamp((upper_capillary * 0.85 + water_backrun * 1.3 + (1.0 - stroke_dark) * raw_alpha * 0.55) * along_env, 0.0, 1.0);
		} else if (u_is_pavilion_3x > 0.5) {
			// 1-3b "Pavilion Shadow as Bridge" (`以亭影为桥`): 3.0× Northern Song Freehand Ink-Wash Giant Pavilion Silhouette
			// Preserves unmistakable double upturned flying-eave horns (`重檐翘角飞檐`), concave roof curves, pyramidal lotus finial spire
			// (`攒尖宝顶`) & airy hexagonal colonnade bays while diffusing crisp 3D edges into authentic wet Xuan-ink brushwork!
			vec2 uv_p = UV + vec2((n_cloud - 0.5) * 0.0085, (n_swell - 0.5) * 0.0075);
			vec2 r1 = TEXTURE_PIXEL_SIZE * (2.6 + n_cloud * 2.2);
			vec2 r2 = TEXTURE_PIXEL_SIZE * (5.8 + n_swell * 3.4);
			vec4 c0 = texture(TEXTURE, clamp(uv_p, vec2(0.0), vec2(1.0)));
			vec4 c1 = texture(TEXTURE, clamp(uv_p + vec2(r1.x, 0.0), vec2(0.0), vec2(1.0)));
			vec4 c2 = texture(TEXTURE, clamp(uv_p - vec2(r1.x, 0.0), vec2(0.0), vec2(1.0)));
			vec4 c3 = texture(TEXTURE, clamp(uv_p + vec2(0.0, r1.y), vec2(0.0), vec2(1.0)));
			vec4 c4 = texture(TEXTURE, clamp(uv_p - vec2(0.0, r1.y), vec2(0.0), vec2(1.0)));
			vec4 c5 = texture(TEXTURE, clamp(uv_p + vec2(r2.x, r2.y) * 0.72, vec2(0.0), vec2(1.0)));
			vec4 c6 = texture(TEXTURE, clamp(uv_p - vec2(r2.x, r2.y) * 0.72, vec2(0.0), vec2(1.0)));
			vec4 c7 = texture(TEXTURE, clamp(uv_p + vec2(r2.x, -r2.y) * 0.72, vec2(0.0), vec2(1.0)));
			vec4 c8 = texture(TEXTURE, clamp(uv_p + vec2(-r2.x, r2.y) * 0.72, vec2(0.0), vec2(1.0)));

			float a_tight = (c0.a * 1.4 + c1.a + c2.a + c3.a + c4.a) / 5.4;
			float a_soft = (c1.a + c2.a + c3.a + c4.a + c5.a + c6.a + c7.a + c8.a) * 0.125;
			vec3 rgb_avg = (c0.rgb * c0.a + c1.rgb * c1.a + c2.rgb * c2.a + c3.rgb * c3.a + c4.rgb * c4.a)
				/ max(c0.a + c1.a + c2.a + c3.a + c4.a, 0.001);
			float tex_lum = dot(rgb_avg, vec3(0.299, 0.587, 0.114));

			// Emphasize iconic double flying eaves & pyramidal roof crown (`UV.y < 0.52`), soften lower balustrade/base (`UV.y > 0.68`) into mist
			float roof_crown_zone = 1.0 - smoothstep(0.46, 0.68, UV.y);
			float lower_base_fade = 1.0 - smoothstep(0.68, 0.93, UV.y + (n_swell - 0.5) * 0.08);

			// Attenuate gently inside the hollow Cloud-Gate cavern archway (`v_world_pos.y > 412`) so shadow is rich ink on solid white rock
			// and ethereal misty ink-gauze across cavern air!
			vec2 wuv_p = (v_world_pos - u_wall_rect.xy) / max(u_wall_rect.zw, vec2(1.0));
			float solid_arch = texture(u_wall_mask_tex, clamp(wuv_p, vec2(0.0), vec2(1.0))).r;
			float cavern_air_zone = smoothstep(408.0, 446.0, v_world_pos.y);
			float surface_density = mix(1.0, mix(0.44, 1.0, smoothstep(0.35, 0.72, solid_arch)), cavern_air_zone);

			float feibai = 0.80 + 0.20 * smoothstep(0.24, 0.78, n_cloud * 0.58 + n_fiber * 0.42 + paper_mod * 0.45);
			float eave_rim = clamp(a_soft - a_tight * 0.58, 0.0, 1.0);
			float ink_body = mix(a_tight, a_soft, 0.36) * (0.64 + 0.34 * roof_crown_zone) * lower_base_fade * surface_density * feibai;

			raw_alpha = clamp(ink_body + eave_rim * 0.24 * lower_base_fade, 0.0, 0.92);
			stroke_dark = clamp((1.0 - tex_lum) * 0.72 + roof_crown_zone * 0.34 + a_tight * 0.24, 0.0, 1.0);

			// Warm cinnabar-amber lantern rim light kissing the left lantern-facing eaves (`UV.x < 0.46`)
			float left_lantern_kiss = (1.0 - smoothstep(0.06, 0.48, UV.x)) * (0.55 + 0.45 * roof_crown_zone);
			cinnabar_rim_mask = clamp((eave_rim * 1.65 + (1.0 - a_tight * 0.55) * raw_alpha * 0.62) * left_lantern_kiss, 0.0, 1.0);
		} else {
			// Generic non-spine soft ink shadow fallback
			vec2 r_uv = TEXTURE_PIXEL_SIZE * 2.2;
			vec4 c0 = texture(TEXTURE, UV);
			float h_avg = (
				texture(TEXTURE, clamp(UV + vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0))).a +
				texture(TEXTURE, clamp(UV - vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0))).a +
				texture(TEXTURE, clamp(UV + vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0))).a +
				texture(TEXTURE, clamp(UV - vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0))).a
			) * 0.25;
			raw_alpha = mix(c0.a, h_avg, 0.45);
			stroke_dark = clamp(1.0 - dot(c0.rgb, vec3(0.299, 0.587, 0.114)) * 0.8, 0.0, 1.0);
			cinnabar_rim_mask = clamp(h_avg - c0.a * 0.5, 0.0, 1.0);
		}

		// Five-tone Northern Song pine-soot cyan-grey watercolor ink (`墨分五色`)
		vec3 pale_mist_ink = vec3(0.575, 0.635, 0.638);
		vec3 mid_wash_ink = u_ink_wash.rgb;
		vec3 deep_ridge_ink = u_ink_core.rgb;
		vec3 col = (stroke_dark < 0.45)
			? mix(pale_mist_ink, mid_wash_ink, stroke_dark / 0.45)
			: mix(mid_wash_ink, deep_ridge_ink, (stroke_dark - 0.45) / 0.55);
		col *= (1.0 + paper_mod * 0.14);

		float density_a = mix(u_ink_wash.a * 0.78, u_ink_core.a, smoothstep(0.08, 0.88, stroke_dark));

		if (u_is_lantern_cast > 0.01) {
			float cin_bleed = cinnabar_rim_mask * (0.70 + 0.30 * n_fiber) * u_is_lantern_cast;
			col = mix(col, u_cinnabar_rim.rgb, clamp(cin_bleed * 0.64, 0.0, 0.65));
			raw_alpha = max(raw_alpha, cin_bleed * 0.44);
		}

		// Organic Concave Water-Vapor Dissolution Arc (`1-3a` `强光消影`: 1:1 physics-aligned at `down_s == 0`,
		// curving organically across the hanging mist body with soft warm-ivory halo & fibrous stipple!)
		float dissolve_keep = 1.0;
		float ember_vapor_a = 0.0;
		if (u_dissolve_active > 0.5 && u_exempt_dissolve < 0.5) {
			float d_light = distance(v_world_pos, u_dissolve_pos);
			// At `down_s == 0.0` (walkable top spine), `arc_bow == 0.0` so visual endpoint matches `SegmentShape2D` 1:1!
			// Below the walkable spine (`down_s > 0.0`), warm light carves a sweeping concave watercolor arc!
			float arc_bow = down_s * 24.0 + down_s * down_s * 46.0 + sin(down_s * 3.14159265) * 16.0;
			float plume_macro = (sh_fbm(v_world_pos * 0.028 + vec2(TIME * 0.26, -TIME * 0.38)) - 0.5) * (14.0 + 34.0 * down_s);
			float fiber_stipple = (n_fiber - 0.5) * 15.0 + (n_fine - 0.5) * 8.5;
			float eff_d = d_light - arc_bow + plume_macro + fiber_stipple;

			float feather_half = 11.0 + 22.0 * down_s;
			dissolve_keep = smoothstep(u_dissolve_radius - feather_half, u_dissolve_radius + feather_half * 1.25, eff_d);

			// Soft, luminous warm Xuan-ivory & pale amber-cinnabar watercolor mist halo (zero harsh neon-orange stripe!)
			float halo_band = smoothstep(u_dissolve_radius - feather_half * 1.8, u_dissolve_radius - 2.0, eff_d)
				* (1.0 - smoothstep(u_dissolve_radius + 4.0, u_dissolve_radius + feather_half * 2.1 + 18.0, eff_d));
			float mote_flecks = smoothstep(0.56, 0.86, n_fiber * 0.65 + n_fine * 0.35) * halo_band;
			vec3 warm_vapor_ivory = vec3(0.976, 0.942, 0.878);
			vec3 soft_amber_rose = vec3(0.925, 0.695, 0.535);
			vec3 vapor_col = mix(warm_vapor_ivory, soft_amber_rose, 0.32 + 0.34 * n_cloud);
			col = mix(col, vapor_col, clamp(halo_band * 0.78 + mote_flecks * 0.25, 0.0, 0.88));
			ember_vapor_a = (halo_band * 0.28 + mote_flecks * 0.22) * raw_alpha;
		}

		float vertex_a = (u_has_walk_spine > 0.5) ? 1.0 : v_mesh_meta.a;
		float base_ink_a = raw_alpha * density_a * mix(0.70, 1.0, u_condensed_boost) * dissolve_keep;
		float final_a = (base_ink_a + ember_vapor_a) * u_opacity_scale * clip_alpha * vertex_a;
		final_a *= step(0.006, final_a) * step(0.010, raw_alpha);
		COLOR = vec4(clamp(col, 0.0, 1.0), clamp(final_a, 0.0, 0.82));
	}
}
