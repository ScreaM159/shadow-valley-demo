shader_type spatial;
render_mode depth_draw_always, cull_back, unshaded;

uniform int u_part_mode = 0; // 0 = Song vermilion paper, 1 = Wood frame, 2 = Bamboo pole
uniform vec3 u_core_gold_col : source_color = vec3(1.000, 0.894, 0.561);
uniform vec3 u_mid_amber_col : source_color = vec3(1.000, 0.427, 0.141);
uniform vec3 u_vermilion_col : source_color = vec3(0.875, 0.200, 0.082);
uniform vec3 u_deep_cinnabar_col : source_color = vec3(0.588, 0.098, 0.035);
uniform vec3 u_rib_ink_col : source_color = vec3(0.169, 0.071, 0.051);

void fragment() {
	float facing = clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0);
	float rim = 1.0 - facing;

	if (u_part_mode == 0) {
		float flicker = 1.0 + 0.045 * sin(TIME * 5.4) + 0.025 * cos(TIME * 9.1 + 1.3);
		float v_dist = abs(UV.y - 0.48) * 2.05;
		float core_spot = clamp(pow(facing, 2.75) * exp(-v_dist * v_dist * 3.85) * flicker, 0.0, 1.0);
		float amber_zone = clamp(pow(facing, 1.55) * exp(-v_dist * v_dist * 1.45) * flicker, 0.0, 1.0);

		vec3 col = mix(u_deep_cinnabar_col, u_vermilion_col, smoothstep(0.05, 0.62, facing) * (1.0 - 0.38 * pow(v_dist, 1.5)));
		col = mix(col, u_mid_amber_col, smoothstep(0.24, 0.84, amber_zone));
		col = mix(col, u_core_gold_col, smoothstep(0.42, 0.96, core_spot));

		float rib_wave = abs(sin(UV.x * 3.14159265 * 18.0));
		float rib_line = 1.0 - smoothstep(0.0, 0.24, rib_wave);
		float collar_shadow = smoothstep(0.86, 1.0, UV.y) + smoothstep(0.14, 0.0, UV.y);
		col = mix(col, mix(u_deep_cinnabar_col, u_rib_ink_col, 0.62), rib_line * 0.46);
		col = mix(col, u_rib_ink_col, clamp(collar_shadow * 0.60, 0.0, 0.72));
		col = mix(col, u_rib_ink_col, smoothstep(0.70, 0.94, rim) * 0.88);
		ALBEDO = col;
	} else if (u_part_mode == 1) {
		vec3 wood = mix(vec3(0.14, 0.10, 0.09), vec3(0.38, 0.15, 0.08), facing * 0.55);
		wood = mix(wood, vec3(0.08, 0.06, 0.05), smoothstep(0.55, 0.90, rim));
		ALBEDO = wood;
	} else {
		float node_ring = 0.0;
		float nr0 = (UV.y - 0.105) / 0.012;
		float nr1 = (UV.y - 0.302) / 0.012;
		float nr2 = (UV.y - 0.512) / 0.012;
		float nr3 = (UV.y - 0.721) / 0.012;
		float nr4 = (UV.y - 0.919) / 0.012;
		node_ring += exp(-(nr0 * nr0));
		node_ring += exp(-(nr1 * nr1));
		node_ring += exp(-(nr2 * nr2));
		node_ring += exp(-(nr3 * nr3));
		node_ring += exp(-(nr4 * nr4));
		vec3 bamboo = mix(vec3(0.18, 0.15, 0.12), vec3(0.45, 0.37, 0.27), facing);
		bamboo = mix(bamboo, vec3(0.11, 0.13, 0.14), clamp(node_ring * 0.65 + smoothstep(0.62, 0.92, rim) * 0.85, 0.0, 0.95));
		ALBEDO = bamboo;
	}
}
