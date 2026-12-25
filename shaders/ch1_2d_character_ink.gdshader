shader_type canvas_item;

// Character-in-Painting Deep Integration Shader (`shaders/ch1_2d_character_ink.gdshader`)
// Mounted on `traveler_sprite` and `spirit_bird_sprite`:
// 1. Cool Cyan-Sage Pine-Soot Black Calibration (`vec3(0.115, 0.142, 0.152)`): unifies cloak & feathers with weeping willow/bamboo
//    while preserving 100% vibrant warm red on the Cinnabar Palace Lantern (`is_lantern`).
// 2. Zero-White-Fringe Wet-Ink Edge Convergence: no Western 3D white rim light; outer feather band (`tex.a < 0.85`)
//    converges cleanly to deep pine-soot `#1E2528` (`vec3(0.118, 0.145, 0.157)`), reading like brush ink bleeding into Xuan paper!
// 3. World-Space Raw-Xuan Fiber Translucency (`xuan_paper_tile.png`).
// 4. Restrained Foremost Sleeve/Lapel Cinnabar Rim (`pow(lamp_proximity, 2.2) * edge_mag * facing_lamp`, zero broad torso wash!).

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_sun_dir_2d = vec2(-0.5, -0.86);
uniform float u_has_lantern : hint_range(0.0, 1.0) = 0.0;
uniform float u_facing_dir : hint_range(-1.0, 1.0) = 1.0; // +1 = right, -1 = left
uniform float u_paper_strength : hint_range(0.0, 0.35) = 0.18;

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
	float n_paper = ci_noise(v_world_pos * 0.18);
	vec2 jitter = (vec2(n_paper, ci_noise(v_world_pos * 0.31 + 11.3)) - vec2(0.5)) * TEXTURE_PIXEL_SIZE * 0.75;
	vec4 tex = texture(TEXTURE, clamp(UV + jitter, vec2(0.0), vec2(1.0)));

	// Raw-Xuan capillary alpha feathering at outer ink boundary
	vec2 r_px = TEXTURE_PIXEL_SIZE * 1.40;
	float a_l = texture(TEXTURE, clamp(UV - vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_r = texture(TEXTURE, clamp(UV + vec2(r_px.x, 0.0), vec2(0.0), vec2(1.0))).a;
	float a_u = texture(TEXTURE, clamp(UV - vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_d = texture(TEXTURE, clamp(UV + vec2(0.0, r_px.y), vec2(0.0), vec2(1.0))).a;
	float a_avg = (a_l + a_r + a_u + a_d) * 0.25;

	// Detect vibrant warm Cinnabar Palace Lantern pixels (never wash out red lantern!)
	float red_excess = tex.r - tex.b;
	float is_lantern = smoothstep(0.10, 0.26, red_excess);

	float feathered_a = mix(mix(tex.a, a_avg, 0.32 + 0.12 * (n_paper - 0.5)), tex.a, is_lantern);
	if (feathered_a <= 0.01) {
		discard;
	}

	// 1. Cool Cyan-Sage Pine-Soot Black Calibration (`vec3(0.115, 0.142, 0.152)`, matching scene willows & bamboo!)
	vec3 pine_soot_floor = vec3(0.115, 0.142, 0.152);
	vec3 ink_lift = pine_soot_floor + tex.rgb * (vec3(0.92, 0.96, 0.97) - pine_soot_floor);
	vec3 col = mix(ink_lift, tex.rgb, is_lantern);
	float ink_body_mask = 1.0 - is_lantern;

	// 2. World-space `xuan_paper_tile.png` fiber translucency growing naturally across cloak & feathers
	vec3 paper_a = texture(u_paper_tile, v_world_pos / 380.0).rgb;
	vec3 paper_b = texture(u_paper_tile, (v_world_pos + vec2(97.0, 53.0)) / 190.0).rgb;
	vec3 paper_sample = mix(paper_a, paper_b, 0.42);
	vec3 paper_delta = paper_sample - vec3(0.937, 0.922, 0.878);
	col += paper_delta * (u_paper_strength * 2.1) * ink_body_mask;
	col = mix(col, col * (paper_sample / vec3(0.937, 0.922, 0.878)), u_paper_strength * ink_body_mask);

	// 3. Zero-White-Fringe Wet-Ink Edge Convergence:
	// Converge both semi-transparent (`tex.a < 0.85`) AND 1.8px outer contour pixels (`min_neighbor_a < 0.90`)
	// to deep pine-soot `#1E2528` (`vec3(0.118, 0.145, 0.157)`) to completely eliminate any cutout/JPEG light rim!
	float min_nb_a = min(min(a_l, a_r), min(a_u, a_d));
	float edge_bleed_t = smoothstep(0.90, 0.22, min(min(tex.a, feathered_a), min_nb_a)) * ink_body_mask;
	vec3 deep_pine_edge = vec3(0.118, 0.145, 0.157);
	col = mix(col, min(col, deep_pine_edge), edge_bleed_t * 0.92);

	// Local silhouette gradient
	float grad_u = (a_l - a_r) * u_facing_dir;
	float grad_v = (a_u - a_d);
	float edge_mag = clamp(length(vec2(grad_u, grad_v)) * 1.55, 0.0, 1.0);

	// 4. Restrained Foremost Sleeve Cuff & Front Lapel Cinnabar Rim (`pow(lamp_proximity, 2.2) * edge_mag * facing_lamp`):
	// Strictly zero broad 0.38 torso wash — leaves only a crisp delicate warm-vermilion rim on the foremost edge facing the lamp!
	if (u_has_lantern > 0.01 && ink_body_mask > 0.05) {
		vec2 cell_uv = fract(UV * vec2(7.0, 4.0));
		float dist_to_lamp = length((cell_uv - vec2(0.61, 0.55)) * vec2(1.25, 1.05));
		float lamp_proximity = exp(-pow(dist_to_lamp / 0.24, 1.75));
		float facing_lamp = clamp((a_l - a_r) * 1.95, 0.0, 1.0);
		float cinnabar_rim = pow(lamp_proximity, 2.2) * edge_mag * facing_lamp * u_has_lantern * ink_body_mask;
		vec3 cinnabar_light = vec3(0.90, 0.35, 0.19);
		col = mix(col, cinnabar_light, clamp(cinnabar_rim * 0.72, 0.0, 0.44));
	}

	COLOR = vec4(clamp(col, 0.0, 1.0), clamp(feathered_a * COLOR.a, 0.0, 1.0));
}
