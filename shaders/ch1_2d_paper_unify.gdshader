shader_type canvas_item;
render_mode blend_mul;

// Global Top-Layer Raw-Xuan Paper Unify Shader (`shaders/ch1_2d_paper_unify.gdshader`)
// Presses distant mountains, cliffs, wet-ink shadows, spirit bird, and traveler into ONE authentic Song Xuan-paper scroll!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_cam_offset = vec2(640.0, 360.0);
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform float u_strength : hint_range(0.0, 0.25) = 0.095;

void fragment() {
	vec2 world_px = UV * u_viewport_size + (u_cam_offset - u_viewport_size * 0.5);
	vec3 p1 = texture(u_paper_tile, world_px / 480.0).rgb;
	vec3 p2 = texture(u_paper_tile, vec2(world_px.y, -world_px.x) / 290.0 + vec2(0.31, 0.67)).rgb;
	vec3 paper = mix(p1, p2, 0.42);
	// Normalize slightly so white point stays near 1.0 and fibers softly press at `u_strength` (0.07..0.11)
	vec3 mul_col = mix(vec3(1.0), clamp(paper / vec3(0.955, 0.945, 0.915), vec3(0.84), vec3(1.0)), u_strength * 10.0 * 0.10);
	// Direct linear blend between pure white (1.0) and raw Xuan paper fiber tint:
	vec3 target_mul = clamp(vec3(1.0) - (vec3(0.96, 0.948, 0.912) - paper) * (u_strength * 2.6) - vec3(0.008, 0.012, 0.022) * (u_strength * 4.0), vec3(0.86), vec3(1.0));
	COLOR = vec4(mix(mul_col, target_mul, 0.75), 1.0);
}
