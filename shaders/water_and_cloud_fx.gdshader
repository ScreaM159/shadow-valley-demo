shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

global uniform float u_flat_2d;

uniform vec3 u_water_shallow : source_color = vec3(0.76, 0.81, 0.80);
uniform vec3 u_water_deep : source_color = vec3(0.46, 0.55, 0.56);
uniform float u_opacity : hint_range(0.1, 0.98) = 0.78;
uniform float u_flow_speed : hint_range(0.0, 3.0) = 0.45;
uniform int u_mode = 0; // 0 = Mirror water, 1 = Volumetric sea of clouds, 2 = Dashed incomplete pine ghost, 3 = Solidified shadow bridge

varying vec3 v_world_pos;

float ws_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float ws_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(ws_hash(i), ws_hash(i + vec2(1.0, 0.0)), u.x), mix(ws_hash(i + vec2(0.0, 1.0)), ws_hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	if (u_mode == 1) {
		float billow = sin(v_world_pos.x * 0.08 + TIME * 0.45) * cos(v_world_pos.z * 0.07 - TIME * 0.32);
		VERTEX.y += billow * 0.95;
	}
}

void fragment() {
	if (u_mode == 0) {
		// Mirror spring stream / mountain pool
		float n1 = ws_noise(v_world_pos.xz * 0.85 + vec2(0.0, TIME * u_flow_speed));
		float n2 = ws_noise(v_world_pos.xz * 2.4 - vec2(TIME * u_flow_speed * 0.4, 0.0));
		float ripple = smoothstep(0.62, 0.78, n1 * 0.6 + n2 * 0.4);
		float fres = pow(1.0 - abs(dot(normalize(NORMAL), normalize(VIEW))), 2.2);
		vec3 col = mix(u_water_deep, u_water_shallow, clamp(fres * 0.65 + n1 * 0.35, 0.0, 1.0));
		col = mix(col, vec3(0.95, 0.94, 0.90), ripple * 0.38);
		vec3 flat_col = mix(vec3(0.84, 0.83, 0.79), vec3(0.55, 0.60, 0.61), ripple);
		ALBEDO = mix(col, flat_col, u_flat_2d);
		ALPHA = mix(u_opacity, 0.92, u_flat_2d);
	} else if (u_mode == 1) {
		// Rolling 3D sea of clouds ("翻涌 3D 体积云海")
		float c1 = ws_noise(v_world_pos.xz * 0.045 + vec2(TIME * 0.06, -TIME * 0.04));
		float c2 = ws_noise(v_world_pos.xz * 0.11 - vec2(TIME * 0.03, TIME * 0.05));
		float cloud = clamp(c1 * 0.62 + c2 * 0.38, 0.0, 1.0);
		vec3 col = mix(vec3(0.85, 0.85, 0.82), vec3(0.96, 0.95, 0.92), smoothstep(0.25, 0.82, cloud));
		ALBEDO = mix(col, vec3(0.92, 0.90, 0.85), u_flat_2d);
		ALPHA = clamp(smoothstep(0.18, 0.75, cloud) * u_opacity, 0.0, 0.92) * (1.0 - u_flat_2d * 0.35);
	} else if (u_mode == 2) {
		// Dashed incomplete brush-stroke pine guide ("虚线残笔白模标示")
		float dash = sin((v_world_pos.x + v_world_pos.y * 1.4 + v_world_pos.z) * 9.5);
		if (dash < 0.10) {
			discard;
		}
		float rim = 1.0 - abs(dot(normalize(NORMAL), normalize(VIEW)));
		ALBEDO = vec3(0.32, 0.36, 0.38);
		ALPHA = clamp(0.22 + smoothstep(0.45, 0.92, rim) * 0.58, 0.18, 0.78);
	} else {
		// Solidified ink shadow bridge (resonates strongly when u_flat_2d -> 1.0!)
		float ripple = ws_noise(v_world_pos.xz * 1.8 + vec2(TIME * 0.3, 0.0));
		vec3 ink_bridge = mix(vec3(0.15, 0.18, 0.20), vec3(0.24, 0.28, 0.30), ripple);
		ALBEDO = ink_bridge;
		ALPHA = mix(0.32, 0.92, u_flat_2d) * u_opacity;
	}
}
