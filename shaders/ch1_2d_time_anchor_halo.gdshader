shader_type canvas_item;

// Phase C `1-4` Cinnabar Lantern Time-Anchor Halo Shader (`shaders/ch1_2d_time_anchor_halo.gdshader`)
// 1:1 Proportioned & Color-Matched to `yinggu_1_4_cantagudu_concept_1798224229447.jpg`:
// - Crisp, ultra-slender ivory-gold twin filament ring (`visual ring r ~ 136 px`, hugging Spirit Bird + shattered Stone Gate pillar 1:1!)
// - Whisper-delicate warm peach-cinnabar & amber watercolor aura (never heavy orange paint, keeps frozen gate & mountains crystal clear!)
// - Slowly orbiting tiny golden time-dust motes (`微小缓缓旋浮的金色时间光尘`)

uniform float u_radius_px = 250.0;
uniform float u_half_extent_px = 290.0;
uniform float u_reveal : hint_range(0.0, 1.0) = 0.0;
uniform float u_frozen_era : hint_range(0.0, 1.0) = 1.0;

float ta_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float ta_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(ta_hash(i), ta_hash(i + vec2(1.0, 0.0)), u.x),
		mix(ta_hash(i + vec2(0.0, 1.0)), ta_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sq_ta(float x) {
	return x * x;
}

void fragment() {
	float rev = clamp(u_reveal, 0.0, 1.0);
	float bloom = mix(0.72, 1.0, rev * rev * (3.0 - 2.0 * rev));
	vec2 p_px = (UV - vec2(0.5)) * (u_half_extent_px * 2.0);
	float r_px = sqrt(max(dot(p_px, p_px), 0.0001));
	vec2 dir_u = p_px / max(r_px, 0.01);

	// Visual focal ring at `0.545 * R_time_anchor` (`~136 px`, matching concept art's exact gate-framing ring diameter!)
	float r_ring = max(u_radius_px * 0.545 * bloom, 12.0);
	float r_inner = r_ring * 0.915;
	float r_norm = r_px / r_ring;

	float silk_wave = 0.80 + 0.20 * sin(dir_u.x * 5.2 + dir_u.y * 4.7 + TIME * 1.55);
	float wash_n = ta_noise(p_px * 0.025 + vec2(TIME * 0.05, -TIME * 0.04));

	// 1. Slender luminous ivory-gold outer ring (`~1.25 px` crisp silk thread + soft warm peach outer glow)
	float outer_core = exp(-sq_ta((r_px - r_ring) / 1.28)) * silk_wave;
	float outer_aura = exp(-sq_ta((r_px - r_ring) / 9.5)) * 0.34;

	// 2. Whisper-fine twin inner gold filament (`0.915 * r_ring`, 1:1 with concept art!)
	float inner_wave = 0.72 + 0.28 * cos(dir_u.y * 6.1 - dir_u.x * 4.3 - TIME * 1.30);
	float inner_thread = exp(-sq_ta((r_px - r_inner) / 0.95)) * inner_wave * 0.62;

	// 3. Airy translucent warm peach-cinnabar watercolor wash + whisper-faint outer field fading to `u_radius_px`
	float inside_mask = 1.0 - smoothstep(r_ring - 4.0, r_ring + 16.0, r_px);
	float rim_warmth = smoothstep(0.45, 0.99, r_norm) * inside_mask * (0.14 + 0.05 * wash_n);
	float center_warmth = exp(-r_norm * 2.2) * inside_mask * 0.15;
	float outer_field = (1.0 - smoothstep(r_ring, u_radius_px * bloom, r_px)) * 0.045;

	// 4. 10 tiny slowly orbiting golden time-dust motes
	float motes = 0.0;
	if (r_px < r_ring + 18.0) {
		for (int i = 0; i < 10; i++) {
			float fi = float(i);
			float orbit_r = r_ring * (0.28 + 0.64 * fract(fi * 0.371 + 0.17));
			float spd = (0.15 + 0.07 * fract(fi * 0.613)) * ((i % 2 == 0) ? 1.0 : -1.0);
			float ang = fi * 0.6283 + TIME * spd;
			vec2 m_pos = vec2(cos(ang), sin(ang)) * orbit_r;
			vec2 dm = p_px - m_pos;
			float dr = sqrt(max(dot(dm, dm), 0.0001));
			float tw = 0.62 + 0.38 * sin(TIME * 2.3 + fi * 1.9);
			motes = max(motes, (exp(-sq_ta(dr / 1.65)) * 0.95 + exp(-sq_ta(dr / 4.6)) * 0.26) * tw);
		}
	}

	vec3 peach_cinnabar = mix(vec3(0.975, 0.545, 0.365), vec3(0.992, 0.805, 0.565), clamp(r_norm * 0.70, 0.0, 1.0));
	vec3 ivory_gold = mix(vec3(0.992, 0.845, 0.545), vec3(1.0, 0.985, 0.915), clamp(outer_core + motes, 0.0, 1.0));

	float wash_a = rim_warmth + center_warmth + outer_aura * 0.72 + outer_field;
	float line_a = outer_core * 0.90 + inner_thread + motes * 0.88;
	float total_a = clamp((wash_a + line_a) * rev, 0.0, 0.92);

	vec3 final_rgb = mix(peach_cinnabar, ivory_gold, clamp(line_a / max(wash_a + line_a, 0.0001), 0.0, 1.0));
	COLOR = vec4(final_rgb, total_a);
}
