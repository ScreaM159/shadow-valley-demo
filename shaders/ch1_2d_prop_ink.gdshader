shader_type canvas_item;

// Northern Song × GRIS Translucent Watercolor Prop & Breeze Shader (`shaders/ch1_2d_prop_ink.gdshader`)
// - Calibrated for native pale `gris_v2` watercolor pines (`0.0%` dark pixels, crisp 1.4px `#536367` pencil lines,
//   and translucent `#88A7A6`~`#C8D7D3` shiqing-celadon cloud washes): preserves natural watercolor hue & fine linework
//   without double-washing out contrast, while breathing live Xuan-paper grain & 100% NaN-safe mountain breeze sway!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec3 u_ink_floor = vec3(0.325, 0.388, 0.404);
uniform vec3 u_highlight_cap = vec3(0.840, 0.885, 0.872);
uniform vec3 u_air_tint = vec3(0.805, 0.858, 0.846);
uniform float u_soften_contrast : hint_range(0.0, 1.0) = 0.10;
uniform float u_edge_soften : hint_range(0.0, 1.0) = 0.10;
uniform float u_ground_mist : hint_range(0.0, 1.0) = 0.20;
uniform float u_paper_bleed : hint_range(0.0, 0.35) = 0.14;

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
	vec2 r_uv = TEXTURE_PIXEL_SIZE * (1.75 + clamp(paper_delta.r * 8.0, -0.35, 0.50));
	vec4 tl = texture(TEXTURE, clamp(UV - vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0)));
	vec4 tr = texture(TEXTURE, clamp(UV + vec2(r_uv.x, 0.0), vec2(0.0), vec2(1.0)));
	vec4 tu = texture(TEXTURE, clamp(UV - vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0)));
	vec4 td = texture(TEXTURE, clamp(UV + vec2(0.0, r_uv.y), vec2(0.0), vec2(1.0)));
	vec4 t_ul = texture(TEXTURE, clamp(UV + vec2(-r_uv.x, -r_uv.y) * 0.72, vec2(0.0), vec2(1.0)));
	vec4 t_ur = texture(TEXTURE, clamp(UV + vec2(r_uv.x, -r_uv.y) * 0.72, vec2(0.0), vec2(1.0)));
	vec4 t_dl = texture(TEXTURE, clamp(UV + vec2(-r_uv.x, r_uv.y) * 0.72, vec2(0.0), vec2(1.0)));
	vec4 t_dr = texture(TEXTURE, clamp(UV + vec2(r_uv.x, r_uv.y) * 0.72, vec2(0.0), vec2(1.0)));

	float a_nb_avg = (tl.a + tr.a + tu.a + td.a) * 0.16 + (t_ul.a + t_ur.a + t_dl.a + t_dr.a) * 0.09;
	float a_nb_min = min(min(min(tl.a, tr.a), min(tu.a, td.a)), min(min(t_ul.a, t_ur.a), min(t_dl.a, t_dr.a)));

	float red_excess = tex.r - tex.b;
	float is_cinnabar = smoothstep(0.12, 0.28, red_excess);

	// Soften sharp cutout pine-needle / prop edges into delicate wet-watercolor brush tips
	float feathered_tex_a = mix(tex.a, mix(tex.a, a_nb_avg, 0.70), u_edge_soften * (1.0 - is_cinnabar));
	float a = feathered_tex_a * COLOR.a;

	// Blend color with wet 8-neighbor average on thin needle tips to eliminate 1px black cutout aliasing
	vec3 nb_sum = tl.rgb * tl.a + tr.rgb * tr.a + tu.rgb * tu.a + td.rgb * td.a
		+ (t_ul.rgb * t_ul.a + t_ur.rgb * t_ur.a + t_dl.rgb * t_dl.a + t_dr.rgb * t_dr.a) * 0.65;
	float nb_w = tl.a + tr.a + tu.a + td.a + (t_ul.a + t_ur.a + t_dl.a + t_dr.a) * 0.65;
	vec3 nb_rgb = nb_sum / max(nb_w, 0.001);
	vec3 base_rgb = mix(tex.rgb, nb_rgb, u_edge_soften * 0.36 * (1.0 - is_cinnabar));

	float lum = dot(base_rgb, vec3(0.299, 0.587, 0.114));
	vec3 chroma_offset = (base_rgb - vec3(lum)) * 0.82;
	vec3 song_toned = mix(u_ink_floor, u_highlight_cap, smoothstep(0.22, 0.92, lum)) + chroma_offset;

	// Gentle atmospheric celadon air kiss on outer tips (scaled strictly by `u_soften_contrast`)
	float outer_needle_air = (1.0 - smoothstep(0.06, 0.86, a_nb_min)) * u_edge_soften;
	song_toned = mix(song_toned, u_air_tint, outer_needle_air * 0.28);

	vec3 col = mix(base_rgb, song_toned, u_soften_contrast * (1.0 - is_cinnabar));
	col += paper_delta * (u_paper_bleed * 1.65) * (1.0 - is_cinnabar);

	// Soft root/foot mist-watercolor grounding along bottom 20% so props melt into the watercolor slope
	float foot_zone = smoothstep(0.80, 1.0, UV.y) * u_ground_mist * (1.0 - is_cinnabar);
	vec3 ground_wash = vec3(0.715, 0.762, 0.748) + paper_delta * 0.45;
	col = mix(col, ground_wash, foot_zone * 0.52);
	a *= (1.0 - foot_zone * 0.22);

	COLOR = vec4(clamp(col * COLOR.rgb, 0.0, 1.0), clamp(a, 0.0, 1.0));
}
