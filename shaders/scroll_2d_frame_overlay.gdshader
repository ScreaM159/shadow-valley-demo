shader_type canvas_item;

uniform float u_flat_2d : hint_range(0.0, 1.0) = 0.0;

float sc_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void fragment() {
	if (u_flat_2d <= 0.005) {
		COLOR = vec4(0.0);
	} else {
		// Cold-pressed Xuan paper subtle fiber overlay + Song brocade scroll mount borders ("四周宋锦画轴边")
		float fiber = sc_hash(floor(UV * vec2(960.0, 540.0))) * 0.04;
		float border_x = min(UV.x, 1.0 - UV.x);
		float border_y = min(UV.y, 1.0 - UV.y);

		// Top/bottom dark Song brocade scroll bars (3.2% height) & side silk trim (1.8% width)
		float slide_in = smoothstep(0.0, 1.0, u_flat_2d);
		float bar_h = 0.034 * slide_in;
		float bar_w = 0.018 * slide_in;

		bool in_outer = (border_y < bar_h) || (border_x < bar_w);
		bool in_gold_line = (abs(border_y - bar_h) < 0.0022 && border_x >= bar_w) || (abs(border_x - bar_w) < 0.0016 && border_y >= bar_h);

		if (in_outer) {
			vec3 brocade = mix(vec3(0.118, 0.110, 0.098), vec3(0.165, 0.153, 0.135), fiber * 8.0);
			COLOR = vec4(brocade, 0.96 * slide_in);
		} else if (in_gold_line) {
			COLOR = vec4(0.76, 0.67, 0.50, 0.85 * slide_in);
		} else {
			// Gentle cold-pressed Xuan vignette & paper fiber tint
			float vig = smoothstep(0.42, 0.02, min(border_x, border_y * 1.4));
			vec3 paper_wash = vec3(0.91, 0.88, 0.82) + vec3(fiber);
			COLOR = vec4(paper_wash, (0.06 + vig * 0.16) * slide_in);
		}
	}
}
