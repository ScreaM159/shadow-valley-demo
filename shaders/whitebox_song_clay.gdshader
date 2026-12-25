shader_type spatial;
render_mode depth_draw_opaque, cull_back;

global uniform float u_flat_2d;
global uniform vec3 u_focus_world_pos;

// Warm Xuan-paper architectural clay whitebox + crisp axe-cut facet bevels + 2D Song scroll flattening
uniform vec3 u_clay_lit : source_color = vec3(0.935, 0.918, 0.878);
uniform vec3 u_clay_mid : source_color = vec3(0.765, 0.784, 0.780);
uniform vec3 u_clay_shadow : source_color = vec3(0.545, 0.578, 0.592);
uniform vec3 u_flat_2d_ink : source_color = vec3(0.280, 0.315, 0.335);
uniform vec3 u_ink_edge_col : source_color = vec3(0.165, 0.192, 0.210);
uniform float u_edge_strength : hint_range(0.0, 1.0) = 0.42;
uniform float u_triplanar_scale : hint_range(0.05, 2.0) = 0.35;

varying vec3 v_world_pos;
varying vec3 v_world_normal;
varying float v_cam_dist;

float wb_hash(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yxz + 33.33);
	return fract((p.x + p.y) * p.z);
}

float wb_noise(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	vec3 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(mix(wb_hash(i), wb_hash(i + vec3(1, 0, 0)), u.x), mix(wb_hash(i + vec3(0, 1, 0)), wb_hash(i + vec3(1, 1, 0)), u.x), u.y),
		mix(mix(wb_hash(i + vec3(0, 0, 1)), wb_hash(i + vec3(1, 0, 1)), u.x), mix(wb_hash(i + vec3(0, 1, 1)), wb_hash(i + vec3(1, 1, 1)), u.x), u.y),
		u.z
	);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	v_cam_dist = length((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz);
}

void fragment() {
	vec3 wn = normalize(v_world_normal);
	// Subtle raw-Xuan paper fiber grain (clean, crisp, zero muddiness!)
	float grain = wb_noise(v_world_pos * u_triplanar_scale * 5.0) * 0.6 + wb_noise(v_world_pos * u_triplanar_scale * 14.0) * 0.4;
	float up_factor = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);

	// Facet edge highlight/ink crease using screen-space derivatives of world normal!
	vec3 dnx = dFdx(wn);
	vec3 dny = dFdy(wn);
	float facet_crease = clamp((length(dnx) + length(dny)) * 2.4, 0.0, 1.0);
	float dist_fade = 1.0 - smoothstep(35.0, 165.0, v_cam_dist);

	float rim = 1.0 - abs(dot(normalize(NORMAL), normalize(VIEW)));
	float ink_rim = smoothstep(0.72, 0.94, rim) * u_edge_strength * dist_fade;

	vec3 clay_base = mix(u_clay_mid, u_clay_lit, smoothstep(0.32, 0.88, up_factor));
	clay_base *= (0.965 + 0.055 * grain);
	clay_base = mix(clay_base, u_ink_edge_col, clamp(facet_crease * 0.28 * dist_fade + ink_rim * 0.65, 0.0, 0.72));

	// 2D Scroll Flattening (`[Tab]` u_flat_2d: 0 -> 1) — depth relative to traveler's scroll plane so telephoto dolly-zoom stays high-contrast!
	float focus_cam_dist = length(CAMERA_POSITION_WORLD - u_focus_world_pos);
	float rel_depth = v_cam_dist - focus_cam_dist;
	float depth_layer = smoothstep(-6.0, 95.0, rel_depth);
	vec3 flat_paper_mist = vec3(0.905, 0.882, 0.830);
	vec3 flat_ink = mix(u_flat_2d_ink, flat_paper_mist, depth_layer * 0.76);
	float flat_brush_outline = clamp(smoothstep(0.50, 0.85, rim) * 0.92 + facet_crease * 0.65, 0.0, 1.0) * (1.0 - depth_layer * 0.55);
	flat_ink = mix(flat_ink, u_ink_edge_col, flat_brush_outline);
	flat_ink *= (0.95 + 0.08 * grain);

	ALBEDO = mix(clay_base, vec3(0.0), u_flat_2d);
	EMISSION = flat_ink * u_flat_2d;
	ROUGHNESS = 0.90;
	METALLIC = 0.0;
	SPECULAR = 0.10;
}

void light() {
	float ndl = clamp(dot(NORMAL, LIGHT), 0.0, 1.0);
	float wrap = clamp(dot(NORMAL, LIGHT) * 0.5 + 0.5, 0.0, 1.0);
	// Crisp architectural clay shadow step + real 4096 CSM shadow attenuation!
	vec3 lit_term = LIGHT_COLOR * ATTENUATION * (ndl * 0.78 + wrap * 0.22) / 3.14159;
	vec3 shadow_fill = u_clay_shadow * 0.12 * (1.0 - ndl);
	DIFFUSE_LIGHT += (lit_term + shadow_fill) * (1.0 - u_flat_2d);
}
