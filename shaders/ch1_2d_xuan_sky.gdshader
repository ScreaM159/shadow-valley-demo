shader_type canvas_item;

// L0: Cold-Pressed Raw Xuan Paper (#EFEBE0) + Dual-Frequency Rotated Subtle Fiber Sheen
// + Poetic Northern Song Warm-Gold Core & Soft Cinnabar/Amber Watercolor Halo Sun Disc
//   (100% NaN-safe math: zero `atan(0,0)`, guarded `pow(max(..., 0.0001), exp)` & divisions, zero hard bullseye rings!)

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 u_paper_top : source_color = vec4(0.948, 0.932, 0.892, 1.0);
uniform vec4 u_paper_bot : source_color = vec4(0.928, 0.910, 0.866, 1.0);
uniform vec2 u_sun_uv = vec2(0.32, 0.22);
uniform float u_sun_radius = 0.039;
uniform float u_sun_pulse : hint_range(0.0, 1.0) = 0.0;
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

float sq_s(float x) {
	return x * x;
}

void fragment() {
	vec2 vp = max(u_viewport_size, vec2(1.0));
	vec2 px = UV * vp + u_cam_offset * 0.08;
	vec2 uv_a = rot2d(px / 512.0, 0.2967);
	vec2 uv_b = rot2d(px / 880.0, -0.5411) + vec2(0.37, 0.71);
	vec3 t_a = texture(u_paper_tile, uv_a).rgb - vec3(0.937, 0.922, 0.878);
	vec3 t_b = texture(u_paper_tile, uv_b).rgb - vec3(0.937, 0.922, 0.878);
	vec3 tile_delta = (t_a * 0.55 + t_b * 0.45);
	float paper_grain = clamp(tile_delta.r * 3.5, -0.06, 0.06);

	float wash_n = sky_fbm(UV * vec2(3.6, 2.2) + u_cam_offset * 0.00006);
	vec3 col = mix(u_paper_top.rgb, u_paper_bot.rgb, clamp(UV.y * 0.88 + wash_n * 0.12, 0.0, 1.0));
	col += tile_delta * 0.26;

	float top_ink_wash = smoothstep(0.36, 0.0, UV.y) * (0.026 + 0.014 * wash_n);
	col = mix(col, vec3(0.80, 0.82, 0.81), top_ink_wash);

	// Safe aspect-corrected radial vector (ZERO `atan(0,0)` NaN at sun center!)
	vec2 aspect = vec2(vp.x / max(vp.y, 1.0), 1.0);
	vec2 d_vec = (UV - u_sun_uv) * aspect;
	float dist = sqrt(max(dot(d_vec, d_vec), 0.0000001));
	vec2 dir_unit = d_vec / max(dist, 0.0001);

	float r_base = max(u_sun_radius, 0.005);
	float fbm_edge = sky_fbm(d_vec * 18.0 + vec2(TIME * 0.016, 0.0)) - 0.5;
	float radial_fiber = sky_noise(dir_unit * 4.2 + vec2(2.7, 5.1)) - 0.5;
	float bleed = fbm_edge * 0.0052 + radial_fiber * 0.0026 + paper_grain * 0.0022;
	float r_eff = max(0.0001, dist + bleed);

	// 1. Wide silk-amber atmospheric sky warmth around sun disc
	float silk_amber_glow = exp(-pow(max(r_eff / max(r_base * 4.6, 0.0001), 0.0001), 1.28));
	col = mix(col, vec3(0.958, 0.884, 0.748), silk_amber_glow * 0.34);

	// 2. Soft Northern Song pale-cinnabar / warm-vermilion watercolor halo (`柔和淡朱砂/琥珀水彩晕圈`, zero hard ring!)
	float cinnabar_wash = exp(-pow(max(r_eff / max(r_base * 2.05, 0.0001), 0.0001), 1.62));
	vec3 cinnabar_amber = mix(vec3(0.915, 0.575, 0.375), vec3(0.945, 0.695, 0.445), clamp(0.45 + fbm_edge * 1.1, 0.0, 1.0));
	col = mix(col, cinnabar_amber, cinnabar_wash * (0.42 + paper_grain * 0.45));

	// 3. Gamboge warm-golden watercolor body (`藤黄暖金`)
	float gold_body = exp(-pow(max(r_eff / max(r_base * 1.14, 0.0001), 0.0001), 1.95));
	col = mix(col, vec3(0.982, 0.795, 0.455), gold_body * 0.76);

	// 4. Luminous warm-gold sunlit core (`暖金内核`, organically feathered into gamboge wash)
	float bright_core = smoothstep(r_base * 0.98, r_base * 0.06, r_eff);
	col = mix(col, vec3(0.998, 0.948, 0.755), bright_core * 0.92);

	// 5. Optional gentle tutorial golden watercolor ripple (`u_sun_pulse` when approaching 1-1 first chasm)
	if (u_sun_pulse > 0.001) {
		for (int k = 0; k < 2; k++) {
			float cyc = fract(TIME * 0.34 + float(k) * 0.5);
			float rip_radius = r_base * (1.25 + cyc * 3.6);
			float rip_band = exp(-sq_s((r_eff - rip_radius) / max(r_base * 0.36, 0.001)));
			float rip_fade = sin(cyc * 3.14159265) * (1.0 - cyc * 0.55);
			col = mix(col, vec3(0.965, 0.725, 0.415), rip_band * rip_fade * u_sun_pulse * 0.34);
		}
	}

	float vig = smoothstep(0.42, 0.0, min(min(UV.x, 1.0 - UV.x), min(UV.y, 1.0 - UV.y) * 1.35));
	col = mix(col, vec3(0.876, 0.850, 0.792), vig * 0.16);

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
