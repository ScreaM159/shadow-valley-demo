shader_type spatial;
render_mode depth_draw_opaque, cull_back;

// Wang Ximeng `A Thousand Li of Rivers and Mountains` (`王希孟《千里江山图》`) 3D Mineral Blue-Green Triplanar Shader
// - Samples real 1024px hand-painted `ink_rock_cun_albedo.png` & `ink_rock_cun_normal.png` in world triplanar coordinates
// - Authentic Northern Song mineral pigment stratification:
//   * Upper Summits: Mineral Azurite (`石青 #2E6B8A`)
//   * Mid Slopes & Ridges: Mineral Malachite (`石绿 #4B8B6F`)
//   * Sunlit Cliff Bases & Paths: Warm Ochre (`暖赭石 #C89B62`)
//   * Facet Creases & Rim: Burnt Pine-Soot Ink (`#1B2428`) + Subtle Gold-Ochre Highlight (`泥金描边`)
// - Supports seamless `[Tab]` `u_flat_2d` (0.0 <-> 1.0) Xuan-paper scroll flattening!

global uniform float u_flat_2d;
global uniform vec3 u_focus_world_pos;

uniform sampler2D u_cun_albedo : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D u_cun_normal : hint_normal, filter_linear_mipmap, repeat_enable;

uniform vec3 u_azurite_top : source_color = vec3(0.180, 0.420, 0.541);   // #2E6B8A 石青
uniform vec3 u_malachite_mid : source_color = vec3(0.294, 0.545, 0.435); // #4B8B6F 石绿
uniform vec3 u_ochre_base : source_color = vec3(0.784, 0.608, 0.384);    // #C89B62 暖赭石
uniform vec3 u_ink_crease : source_color = vec3(0.105, 0.145, 0.158);
uniform vec3 u_gold_highlight : source_color = vec3(0.88, 0.76, 0.49);

uniform float u_height_min = 0.0;
uniform float u_height_max = 46.0;
uniform float u_triplanar_scale : hint_range(0.01, 0.5) = 0.055;
uniform float u_color_mode : hint_range(0.0, 2.0) = 0.0; // 0 = Full Azurite/Malachite/Ochre Peak, 1 = Dark Cave/Foreground Ink Crag, 2 = Mossy Ochre Promontory

varying vec3 v_wpos;
varying vec3 v_wnrm;
varying float v_cam_dist;

vec3 triplanar_rgb(sampler2D tex, vec3 p, vec3 n, float sc) {
	vec3 w = pow(abs(n), vec3(4.0));
	w /= max(w.x + w.y + w.z, 0.0001);
	vec3 cx = texture(tex, p.zy * vec2(sc, sc * 0.58)).rgb;
	vec3 cy = texture(tex, p.xz * sc).rgb;
	vec3 cz = texture(tex, p.xy * vec2(sc, sc * 0.58)).rgb;
	return cx * w.x + cy * w.y + cz * w.z;
}

void vertex() {
	v_wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	v_cam_dist = length((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz);
}

void fragment() {
	vec3 wn = normalize(v_wnrm);
	vec3 cun_rgb = triplanar_rgb(u_cun_albedo, v_wpos, wn, u_triplanar_scale);
	vec3 cun_nrm = triplanar_rgb(u_cun_normal, v_wpos, wn, u_triplanar_scale * 1.25) * 2.0 - 1.0;
	float cun_lum = dot(cun_rgb, vec3(0.299, 0.587, 0.114));

	float h_norm = clamp((v_wpos.y - u_height_min) / max(1.0, u_height_max - u_height_min), 0.0, 1.0);
	float upness = clamp(wn.y, 0.0, 1.0);

	// Screen-space axe-cut facet crease (strictly suppressed on smooth `u_color_mode < 0.5` `千里江山图` mountains so low-poly triangle edges NEVER form dark zipper bands!)
	vec3 dnx = dFdx(wn);
	vec3 dny = dFdy(wn);
	float raw_crease = clamp((length(dnx) + length(dny)) * 2.2, 0.0, 1.0);
	float is_qianli_mtn = 1.0 - step(0.5, u_color_mode);
	float facet_crease = mix(raw_crease, smoothstep(0.55, 0.95, raw_crease) * 0.12, is_qianli_mtn);
	float rim = 1.0 - abs(dot(normalize(NORMAL), normalize(VIEW)));
	float dist_fade = 1.0 - smoothstep(45.0, 220.0, v_cam_dist);
	float ink_outline = smoothstep(0.72, 0.95, rim) * mix(0.65, 0.42, is_qianli_mtn) * dist_fade;

	vec3 base_col;
	if (u_color_mode > 1.5) {
		// Foreground sunlit mossy ochre cliff promontory (`青苔赭石悬崖坪`, Ref C Panel 4!)
		vec3 ochre_rock = mix(vec3(0.38, 0.33, 0.27), u_ochre_base, clamp((cun_lum - 0.32) / 0.55, 0.0, 1.0));
		vec3 moss_cap = mix(vec3(0.35, 0.50, 0.33), vec3(0.52, 0.66, 0.45), cun_lum);
		base_col = mix(ochre_rock, moss_cap, smoothstep(0.52, 0.86, upness) * 0.82);
	} else if (u_color_mode > 0.5) {
		// Deep moody Northern Song pine-soot & damp slate cave / rift crag (Ref C Panels 2 & 3!)
		float rock_v = pow(clamp((cun_lum - 0.42) / 0.52, 0.0, 1.0), 1.65);
		vec3 dark_crag = mix(vec3(0.032, 0.038, 0.042), vec3(0.185, 0.176, 0.156), rock_v);
		vec3 damp_moss = vec3(0.12, 0.19, 0.15);
		base_col = mix(dark_crag, damp_moss, smoothstep(0.62, 0.92, upness) * 0.34);
	} else {
		// Wang Ximeng `千里江山图` Mineral Azurite + Malachite + Warm Ochre Stratification (Ref C Panel 4!)
		float tex_shift = (cun_lum - 0.55) * 0.26;
		float band_low = smoothstep(0.08, 0.48, h_norm + tex_shift);
		float band_high = smoothstep(0.46, 0.86, h_norm + tex_shift * 0.8 + (1.0 - upness) * 0.12);

		vec3 mineral = mix(u_ochre_base, u_malachite_mid, band_low);
		mineral = mix(mineral, u_azurite_top, band_high);
		// Lush malachite terrace highlight on upward ledges + gold-ochre sunlit ridge sheen
		mineral = mix(mineral, u_malachite_mid * 1.16, smoothstep(0.55, 0.90, upness) * (1.0 - band_high * 0.45) * 0.45);
		mineral = mix(mineral, u_gold_highlight, facet_crease * h_norm * 0.28);
		// Deep axe-cut ink crevices from hand-painted `ink_rock_cun_albedo`
		float crevice_ink = clamp((0.52 - cun_lum) * 2.1, 0.0, 0.72);
		base_col = mix(mineral, u_ink_crease, crevice_ink);
	}

	base_col = mix(base_col, u_ink_crease, clamp(facet_crease * 0.34 * dist_fade + ink_outline, 0.0, 0.82));

	// Perturb view-space normal subtly with hand-painted axe-cut normal map
	NORMAL = normalize(NORMAL + cun_nrm * 0.24);

	// 2D Xuan-Paper Scroll Flattening (`[Tab]` `u_flat_2d: 0.0 <-> 1.0`)
	float focus_dist = length(CAMERA_POSITION_WORLD - u_focus_world_pos);
	float depth_t = smoothstep(-5.0, 125.0, v_cam_dist - focus_dist);
	vec3 xuan_paper = vec3(0.925, 0.902, 0.848);
	vec3 flat_pigment = mix(base_col * 0.88, xuan_paper, depth_t * 0.74);
	float flat_stroke = clamp(smoothstep(0.48, 0.84, rim) * 0.88 + facet_crease * 0.62, 0.0, 1.0) * (1.0 - depth_t * 0.5);
	flat_pigment = mix(flat_pigment, u_ink_crease, flat_stroke);

	ALBEDO = mix(base_col, vec3(0.0), u_flat_2d);
	EMISSION = flat_pigment * u_flat_2d;
	ROUGHNESS = 0.88;
	METALLIC = 0.0;
	SPECULAR = 0.14;
}

void light() {
	float ndl = clamp(dot(NORMAL, LIGHT), 0.0, 1.0);
	float wrap = clamp(dot(NORMAL, LIGHT) * 0.5 + 0.5, 0.0, 1.0);
	vec3 lit = LIGHT_COLOR * ATTENUATION * (ndl * 0.76 + wrap * 0.24) / 3.14159;
	DIFFUSE_LIGHT += lit * (1.0 - u_flat_2d);
}
