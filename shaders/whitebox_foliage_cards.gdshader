shader_type spatial;
render_mode depth_draw_opaque, cull_disabled;

global uniform float u_flat_2d;
global uniform vec3 u_focus_world_pos;

uniform sampler2D u_foliage_tex : source_color, filter_linear_mipmap;
uniform float u_use_tex = 1.0;
uniform vec3 u_tint_lit : source_color = vec3(0.42, 0.47, 0.47);
uniform vec3 u_tint_dark : source_color = vec3(0.18, 0.22, 0.23);
uniform vec3 u_flat_2d_ink : source_color = vec3(0.16, 0.20, 0.21);
uniform float u_wind_amp : hint_range(0.0, 0.5) = 0.08;

varying float v_cam_dist;
varying vec3 v_world_pos;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float sway_weight = clamp(VERTEX.y * 0.25, 0.0, 1.0);
	float phase = v_world_pos.x * 0.35 + v_world_pos.z * 0.28 + TIME * 1.65;
	VERTEX.x += sin(phase) * u_wind_amp * sway_weight;
	VERTEX.z += cos(phase * 0.83) * u_wind_amp * 0.6 * sway_weight;
	v_cam_dist = length((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz);
}

void fragment() {
	float alpha = 1.0;
	float tex_luma = 0.6;
	if (u_use_tex > 0.5) {
		vec4 t = texture(u_foliage_tex, UV);
		alpha = t.a;
		tex_luma = dot(t.rgb, vec3(0.299, 0.587, 0.114));
	}
	ALPHA = alpha;
	ALPHA_SCISSOR_THRESHOLD = 0.34;

	vec3 col_3d = mix(u_tint_dark, u_tint_lit, clamp(tex_luma * 1.35 + 0.15, 0.0, 1.0));
	float focus_cam_dist = length(CAMERA_POSITION_WORLD - u_focus_world_pos);
	float depth_layer = smoothstep(-6.0, 95.0, v_cam_dist - focus_cam_dist);
	vec3 flat_ink = mix(u_flat_2d_ink, vec3(0.86, 0.84, 0.79), depth_layer * 0.72);

	ALBEDO = mix(col_3d, vec3(0.0), u_flat_2d);
	EMISSION = flat_ink * u_flat_2d;
	ROUGHNESS = 0.88;
	SPECULAR = 0.08;
}
