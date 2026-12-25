shader_type canvas_item;
render_mode blend_mix;

// GRIS-Inspired Translucent Diagonal Watercolor Sunbeams (`shaders/ch1_2d_sunbeams.gdshader`)
// Uses `blend_mix` warm gamboge-amber watercolor glaze (NOT `blend_add` which washes out on bright #EFEBE0 Xuan paper!),
// so 4 distinct, ultra-soft diagonal pale-gold watercolor light shafts read clearly across BOTH open Xuan sky
// AND distant Northern Song mountains, rotating continuously with `u_sun_angle_deg` (`12°..168°`)!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_sun_uv = vec2(0.43, 0.15);
uniform float u_sun_angle_deg = 74.0;
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform float u_intensity : hint_range(0.0, 1.0) = 0.90;

float sb_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float sb_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(sb_hash(i), sb_hash(i + vec2(1.0, 0.0)), u.x),
		mix(sb_hash(i + vec2(0.0, 1.0)), sb_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float sb_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.54;
	for (int i = 0; i < 3; i++) {
		v += a * sb_noise(p);
		p = p * 2.07 + vec2(11.4, 23.9);
		a *= 0.46;
	}
	return v;
}

float sq_b(float x) {
	return x * x;
}

void fragment() {
	vec2 vp = max(u_viewport_size, vec2(1.0));
	vec2 aspect = vec2(vp.x / max(vp.y, 1.0), 1.0);
	vec2 p = UV * aspect;
	vec2 sun_p = u_sun_uv * aspect;

	// Continuous optical ray direction matching tree shadow stretch (`20°` left sun -> slants down-right; `150°` right sun -> slants down-left!)
	// When sun is near zenith (`70°..110°`), keep a graceful poetic diagonal slant (`+0.36` when `<90°`, smooth across zenith) so shafts always read as angled beams!
	float rad = radians(clamp(u_sun_angle_deg, 12.0, 168.0));
	float horiz_slant = cos(rad) * 1.32 + (1.0 - smoothstep(55.0, 105.0, u_sun_angle_deg)) * 0.26 - smoothstep(75.0, 125.0, u_sun_angle_deg) * 0.22;
	vec2 raw_dir = vec2(horiz_slant, max(sin(rad) * 0.92, 0.28));
	float raw_len = sqrt(max(dot(raw_dir, raw_dir), 0.0001));
	vec2 ray_dir = raw_dir / raw_len;
	vec2 perp_dir = vec2(-ray_dir.y, ray_dir.x);

	vec2 rel = p - sun_p;
	float along = dot(rel, ray_dir);
	float across = dot(rel, perp_dir);

	// Graceful crepuscular fan widening down into the valley mist
	float spread_scale = max(0.19 + max(along, 0.0) * 0.62, 0.05);
	float fan_u = across / spread_scale;

	float drift = TIME * 0.022;
	float wash = sb_fbm(vec2(fan_u * 2.8 + drift, along * 1.4 - drift * 0.45));
	float fine_wisp = sb_noise(vec2(fan_u * 7.2 - drift * 0.7, along * 2.4));

	// 4 distinct, soft-edged diagonal watercolor light shafts (GRIS-style separated translucent shafts!)
	float b1 = exp(-sq_b((fan_u + 0.40) / 0.078)) * 0.84;
	float b2 = exp(-sq_b((fan_u + 0.13) / 0.096)) * 1.00;
	float b3 = exp(-sq_b((fan_u - 0.15) / 0.086)) * 0.92;
	float b4 = exp(-sq_b((fan_u - 0.43) / 0.072)) * 0.74;
	// Subtle broad golden atmospheric veil tying the 4 shafts to the sun halo
	float veil = exp(-sq_b(fan_u / 0.58)) * 0.22;

	float shafts = (b1 + b2 + b3 + b4) * (0.72 + 0.38 * wash) * (0.86 + 0.20 * fine_wisp) + veil;

	float along_env = smoothstep(-0.02, 0.14, along) * (1.0 - smoothstep(0.48, 1.42, along));
	float screen_env = (1.0 - smoothstep(0.58, 0.94, UV.y)) * smoothstep(0.0, 0.06, UV.x) * smoothstep(1.0, 0.94, UV.x);

	vec3 paper = texture(u_paper_tile, UV * vec2(2.5, 1.4)).rgb;
	float paper_mod = 0.92 + clamp((paper.r - 0.92) * 1.8, -0.08, 0.10);

	float beam_alpha = clamp(shafts * along_env * screen_env * paper_mod * u_intensity * 0.34, 0.0, 0.42);
	// Warm Song gamboge-gold & pale-apricot watercolor pigment (`藤黄 + 淡朱砂水彩光柱`)
	vec3 beam_pigment = mix(vec3(0.992, 0.885, 0.595), vec3(0.978, 0.812, 0.485), clamp(along * 0.75, 0.0, 1.0));
	COLOR = vec4(beam_pigment, beam_alpha);
}
