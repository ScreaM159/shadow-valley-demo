shader_type canvas_item;

// Billowy Isotropic Northern Song Cloud-Vapor Mist Shader (`ch1_2d_mist.gdshader`)
// Eliminates horizontal white scanline bars & sharp rectangular vertical cut-edges!

uniform vec4 u_mist_color : source_color = vec4(0.937, 0.922, 0.882, 0.56);
uniform float u_speed = 0.016;
uniform float u_density : hint_range(0.0, 1.5) = 0.65;
uniform float u_aspect = 6.0; // Width / Height ratio so cloud puffs stay round & billowy, NEVER stretched into horizontal scanlines!
uniform float u_edge_fade_x : hint_range(0.0, 0.45) = 0.14;

float m_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float m_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(m_hash(i), m_hash(i + vec2(1.0, 0.0)), u.x),
		mix(m_hash(i + vec2(0.0, 1.0)), m_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float m_fbm(vec2 p) {
	float v = 0.0;
	float a = 0.52;
	for (int i = 0; i < 4; i++) {
		v += a * m_noise(p);
		p = p * 2.05 + vec2(13.7, 29.3);
		a *= 0.48;
	}
	return v;
}

void fragment() {
	// Isotropic cloud coordinates (zero horizontal scanline stretching!)
	vec2 iso = vec2(UV.x * u_aspect, UV.y * 1.65);
	float n1 = m_fbm(iso * 1.45 + vec2(TIME * u_speed, 0.0));
	float n2 = m_fbm(iso * 2.35 - vec2(TIME * u_speed * 0.55, 0.15) + vec2(5.2, 3.1));
	float cloud = n1 * 0.64 + n2 * 0.36;

	// Undulating cloud crest & base + smooth left/right horizontal feathering (0 rectangular cut edges!)
	float crest_wave = (n1 - 0.5) * 0.24;
	float v_fade = smoothstep(0.06, 0.46 + crest_wave, UV.y) * smoothstep(1.0, 0.54 - crest_wave * 0.5, UV.y);
	float h_fade = 1.0;
	if (u_edge_fade_x > 0.001) {
		h_fade = smoothstep(0.0, u_edge_fade_x, UV.x) * smoothstep(1.0, 1.0 - u_edge_fade_x, UV.x);
	}

	float puff = smoothstep(0.38, 0.76, cloud) * v_fade * h_fade * u_density;
	COLOR = vec4(u_mist_color.rgb, clamp(puff * u_mist_color.a, 0.0, 1.0));
}
