shader_type canvas_item;

uniform vec4 u_paper_top : source_color = vec4(0.945, 0.929, 0.886, 1.0);
uniform vec4 u_paper_bot : source_color = vec4(0.902, 0.878, 0.824, 1.0);
uniform float u_dissolve : hint_range(0.0, 1.0) = 0.0;

float p2_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float p2_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(p2_hash(i), p2_hash(i + vec2(1.0, 0.0)), u.x), mix(p2_hash(i + vec2(0.0, 1.0)), p2_hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void fragment() {
	float n1 = p2_noise(UV * vec2(18.0, 10.0));
	float n2 = p2_noise(UV * vec2(85.0, 52.0));
	float fiber = p2_hash(floor(UV * vec2(1200.0, 680.0)));

	vec3 col = mix(u_paper_top.rgb, u_paper_bot.rgb, UV.y * 0.85 + n1 * 0.15);
	col += (n2 - 0.5) * 0.024 + (fiber - 0.5) * 0.018;

	// Subtle antique Song scroll edge wash
	float vig = smoothstep(0.45, 0.0, min(min(UV.x, 1.0 - UV.x), min(UV.y, 1.0 - UV.y) * 1.3));
	col = mix(col, vec3(0.835, 0.804, 0.737), vig * 0.35);

	float alpha = 1.0 - u_dissolve;
	COLOR = vec4(col, clamp(alpha, 0.0, 1.0));
}
