shader_type canvas_item;

// Phase C Dual-Time Song Watercolor Dissolve Shader (`shaders/ch1_2d_era_dissolve.gdshader`)
// Smoothly materializes or dissolves `gris_v2` pale-white stone bridges & gates via soft wet-ink FBM clouds
// while keeping `u_visibility >= 0.98` 100% pure unmodified luminosity (zero dark mud, zero non-uniform `discard`).

uniform float u_visibility : hint_range(0.0, 1.0) = 1.0;
uniform float u_seed_offset = 0.0;

float ed_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float ed_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(ed_hash(i), ed_hash(i + vec2(1.0, 0.0)), u.x),
		mix(ed_hash(i + vec2(0.0, 1.0)), ed_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float ed_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.54;
	for (int i = 0; i < 3; i++) {
		v += a * ed_noise(p);
		p = p * 2.07 + vec2(13.7, 29.1);
		a *= 0.46;
	}
	return v;
}

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	float vis = clamp(u_visibility, 0.0, 1.0);
	float n = ed_fbm(UV * vec2(7.5, 5.5) + vec2(u_seed_offset, TIME * 0.05));

	// Center arch/doorway dissolves slightly first, abutments last (`center_bias` around UV.x = 0.5)
	float center_bias = (1.0 - abs(UV.x - 0.5) * 2.0) * 0.22;
	float field = clamp(n * 0.82 + (1.0 - center_bias) * 0.18, 0.0, 1.0);

	float thresh = 1.0 - vis;
	float soft_mask = smoothstep(thresh - 0.18, thresh + 0.16, field);
	float final_mask = mix(soft_mask, vis, smoothstep(0.86, 1.0, vis)) * smoothstep(0.0, 0.05, vis);
	final_mask = mix(final_mask, 1.0, step(0.985, vis));

	// Subtle warm Xuan-mist rim along the dissolving watercolor edge
	float rim = (1.0 - abs(soft_mask * 2.0 - 1.0)) * (1.0 - step(0.97, vis)) * step(0.03, vis);
	vec3 rgb = mix(tex.rgb, vec3(0.935, 0.928, 0.898), rim * 0.42);
	COLOR = vec4(rgb, tex.a * clamp(final_mask, 0.0, 1.0));
}
