shader_type canvas_item;

// L0: Cold-Pressed Raw Xuan Paper (#EFEBE0) + Dual-Frequency Rotated Subtle Fiber Sheen (0.28 weight, 0 wallpaper speckle!)
// + Traditional Song Painting Warm-White Bright-Core Sun Disc (#FFFDF5 diffusing softly outward, ZERO grey donut ring!)

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 u_paper_top : source_color = vec4(0.944, 0.928, 0.888, 1.0);
uniform vec4 u_paper_bot : source_color = vec4(0.926, 0.908, 0.864, 1.0);
uniform vec2 u_sun_uv = vec2(0.32, 0.22);
uniform float u_sun_radius = 0.036;
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform vec2 u_cam_offset = vec2(0.0, 0.0);

float sky_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sky_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(sky_hash(i), sky_hash(i + vec2(1.0, 0.0)), u.x),
		mix(sky_hash(i + vec2(0.0, 1.0)), sky_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sky_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		v += a * sky_noise(p);
		p = p * 2.03 + vec2(17.1, 31.4);
		a *= 0.5;
	}
	return v;
}

vec2 rot2d(vec2 p, float rad) {
	float c = cos(rad);
	float s = sin(rad);
	return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

void fragment() {
	vec2 px = UV * u_viewport_size + u_cam_offset * 0.08;
	// Dual-frequency rotated & offset sampling of `xuan_paper_tile.png` -> 0 repeating wallpaper grid or speckle!
	vec2 uv_a = rot2d(px / 512.0, 0.2967);
	vec2 uv_b = rot2d(px / 880.0, -0.5411) + vec2(0.37, 0.71);
	vec3 t_a = texture(u_paper_tile, uv_a).rgb - vec3(0.937, 0.922, 0.878);
	vec3 t_b = texture(u_paper_tile, uv_b).rgb - vec3(0.937, 0.922, 0.878);
	vec3 tile_delta = (t_a * 0.55 + t_b * 0.45);

	float wash_n = sky_fbm(UV * vec2(3.6, 2.2) + u_cam_offset * 0.00006);
	vec3 col = mix(u_paper_top.rgb, u_paper_bot.rgb, clamp(UV.y * 0.88 + wash_n * 0.12, 0.0, 1.0));
	// Delicate 0.28 paper grain modulation — warm silky Xuan paper without mottled blotches!
	col += tile_delta * 0.28;

	float top_ink_wash = smoothstep(0.38, 0.0, UV.y) * (0.032 + 0.018 * wash_n);
	col = mix(col, vec3(0.79, 0.81, 0.80), top_ink_wash);

	// Traditional Song Dynasty Sun Disc:
	// Luminous warm raw-Xuan bright core (#FFFDF5) monotonically diffusing outward (0 dark grey donut ring!)
	vec2 aspect = vec2(u_viewport_size.x / max(1.0, u_viewport_size.y), 1.0);
	vec2 d_vec = (UV - u_sun_uv) * aspect;
	float dist = length(d_vec);
	float ang = atan(d_vec.y, d_vec.x);

	float bleed = (sky_fbm(d_vec * 22.0 + vec2(TIME * 0.02, 0.0)) - 0.5) * 0.0038
		+ (sky_noise(vec2(cos(ang), sin(ang)) * 4.5) - 0.5) * 0.0018;
	float r_eff = max(0.0, dist + bleed);

	// Monotonic subtle warm-ochre sky cushion + #FFFDF5 warm-white luminous center
	float outer_cushion = exp(-pow(r_eff / (u_sun_radius * 2.85), 1.50)) * 0.15;
	col = mix(col, vec3(0.825, 0.792, 0.732), outer_cushion);

	float warm_glow = exp(-pow(r_eff / (u_sun_radius * 1.32), 1.85));
	col = mix(col, vec3(0.988, 0.960, 0.895), warm_glow * 0.76);

	float bright_core = smoothstep(u_sun_radius * 1.10, u_sun_radius * 0.02, r_eff);
	col = mix(col, vec3(1.0, 0.992, 0.961), bright_core * 0.98);

	float vig = smoothstep(0.42, 0.0, min(min(UV.x, 1.0 - UV.x), min(UV.y, 1.0 - UV.y) * 1.35));
	col = mix(col, vec3(0.872, 0.846, 0.788), vig * 0.18);

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
