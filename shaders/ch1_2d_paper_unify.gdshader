shader_type canvas_item;
render_mode blend_mul;

// Global Top-Layer Raw-Xuan Paper Unify Shader (`shaders/ch1_2d_paper_unify.gdshader`)
// Pure multiplicative (`render_mode blend_mul;`) raw-Xuan fiber overlay — STRICTLY ZERO `hint_screen_texture`
// screen-buffer readback, preventing Forward+ Vulkan + MSAA 2D / FXAA subpass flicker!

uniform sampler2D u_paper_tile : source_color, filter_linear_mipmap, repeat_enable;
uniform vec2 u_cam_offset = vec2(640.0, 360.0);
uniform vec2 u_viewport_size = vec2(1280.0, 720.0);
uniform float u_cam_zoom = 1.0;
uniform float u_strength : hint_range(0.0, 0.25) = 0.082;

vec3 sample_paper_seamless_pu(sampler2D tex, vec2 raw_uv) {
	vec2 m_uv = abs(fract(raw_uv * 0.5) * 2.0 - 1.0);
	return textureGrad(tex, m_uv, dFdx(raw_uv), dFdy(raw_uv)).rgb;
}

void fragment() {
	float safe_zoom = max(u_cam_zoom, 0.15);
	vec2 view_world = max(u_viewport_size, vec2(1.0)) / safe_zoom;
	vec2 world_px = (UV - vec2(0.5)) * view_world + u_cam_offset;
	vec3 p1 = sample_paper_seamless_pu(u_paper_tile, world_px / 480.0);
	vec3 p2 = sample_paper_seamless_pu(u_paper_tile, vec2(world_px.y, -world_px.x) / 290.0 + vec2(0.31, 0.67));
	vec3 paper = mix(p1, p2, 0.42);
	vec3 mul_col = mix(vec3(1.0), clamp(paper / vec3(0.955, 0.945, 0.915), vec3(0.86), vec3(1.0)), u_strength);
	vec3 target_mul = clamp(
		vec3(1.0) - (vec3(0.96, 0.948, 0.912) - paper) * (u_strength * 2.4) - vec3(0.006, 0.010, 0.018) * (u_strength * 3.6),
		vec3(0.88),
		vec3(1.0)
	);
	COLOR = vec4(mix(mul_col, target_mul, 0.75), 1.0);
}
