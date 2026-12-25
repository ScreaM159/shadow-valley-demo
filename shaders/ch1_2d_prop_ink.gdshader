shader_type canvas_item;

// Northern Song Watercolor Prop Harmonization & Breeze Shader (`shaders/ch1_2d_prop_ink.gdshader`)
// Eliminates "sticker/collage feel" on retained props (`pavilion`, `stele`, `plate`, `steps`, `bridge`, `cottage`, `pines`, `willows`):
// - Softens harsh comic-black outlines into slender Northern Song cyan-slate pale ink (`u_ink_floor`)
// - Compresses glaring paper-white highlights into warm Xuan-ivory celadon glaze (`u_highlight_cap`), preserving glowing vermilion lanterns!
// - Infuses world-space `xuan_paper_tile.png` fiber grain & soft root mist/moss grounding (`u_ground_mist`)
// - Supports differentiated organic spring breeze vertex sway (`u_sway_amp > 0`) with 100% NaN-safe math!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec3 u_ink_floor = vec3(0.285, 0.328, 0.335);
uniform vec3 u_highlight_cap = vec3(0.845, 0.832, 0.786);
uniform float u_soften_contrast : hint_range(0.0, 1.0) = 0.80;
uniform float u_ground_mist : hint_range(0.0, 1.0) = 0.46;
uniform float u_paper_bleed : hint_range(0.0, 0.35) = 0.18;

uniform float u_sway_amp = 0.0;
uniform float u_sway_speed = 1.25;
uniform float u_phase = 0.0;
uniform float u_hang_down : hint_range(0.0, 1.0) = 0.0;

varying vec2 v_world_pos;

void vertex() {
	if (abs(u_sway_amp) > 0.001) {
		float up_t = max(clamp(1.0 - UV.y, 0.0, 1.0), 0.0001);
		float weight = (u_hang_down > 0.5)
			? (smoothstep(0.15, 0.95, 1.0 - UV.y) * 0.45 + smoothstep(0.30, 1.0, UV.y) * 0.70)
			: pow(up_t, 1.60);
		float gust = sin(TIME * u_sway_speed + u_phase) * 0.70 + sin(TIME * u_sway_speed * 2.13 + u_phase * 1.7) * 0.30;
		VERTEX.x += gust * u_sway_amp * weight;
		VERTEX.y += abs(gust) * abs(u_sway_amp) * 0.08 * weight;
	}
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

void fragment() {
	vec3 paper_a = texture(u_paper_tile, v_world_pos / 420.0).rgb;
	vec3 paper_b = texture(u_paper_tile, (v_world_pos + vec2(113.0, 67.0)) / 220.0).rgb;
	vec3 paper_sample = mix(paper_a, paper_b, 0.44);
	vec3 paper_delta = paper_sample - vec3(0.937, 0.922, 0.878);

	vec4 tex = texture(TEXTURE, UV);
	float a = tex.a * COLOR.a;

	float red_excess = tex.r - tex.b;
	float is_cinnabar = smoothstep(0.12, 0.28, red_excess);

	float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
	vec3 chroma_offset = (tex.rgb - vec3(lum)) * 0.72;
	vec3 song_toned = mix(u_ink_floor, u_highlight_cap, smoothstep(0.02, 0.95, lum)) + chroma_offset;

	vec3 col = mix(tex.rgb, song_toned, u_soften_contrast * (1.0 - is_cinnabar));
	col += paper_delta * (u_paper_bleed * 2.0) * (1.0 - is_cinnabar);

	// Soft root/foot mist-watercolor grounding along bottom 22% so props melt into the watercolor slope
	float foot_zone = smoothstep(0.76, 1.0, UV.y) * u_ground_mist * (1.0 - is_cinnabar);
	vec3 ground_wash = vec3(0.595, 0.628, 0.602) + paper_delta * 0.5;
	col = mix(col, ground_wash, foot_zone * 0.62);
	a *= (1.0 - foot_zone * 0.26);

	COLOR = vec4(clamp(col * COLOR.rgb, 0.0, 1.0), clamp(a, 0.0, 1.0));
}
