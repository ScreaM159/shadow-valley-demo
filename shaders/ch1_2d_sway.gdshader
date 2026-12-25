shader_type canvas_item;

// Gentle spring breeze vertex sway for foreground ink bamboo & streamside willow
// Pins bottom roots (UV.y = 1.0) firmly to ground!

uniform float u_sway_amp = 9.0;
uniform float u_sway_speed = 1.35;
uniform float u_phase = 0.0;
uniform float u_hang_down : hint_range(0.0, 1.0) = 0.0; // 0 = rooted at bottom (bamboo/pine), 1 = willow canopy sway

void vertex() {
	float weight = (u_hang_down > 0.5)
		? smoothstep(0.15, 0.95, 1.0 - UV.y) * 0.5 + smoothstep(0.35, 1.0, UV.y) * 0.65
		: pow(clamp(1.0 - UV.y, 0.0, 1.0), 1.65);
	float gust = sin(TIME * u_sway_speed + u_phase) * 0.72 + sin(TIME * u_sway_speed * 2.17 + u_phase * 1.7) * 0.28;
	VERTEX.x += gust * u_sway_amp * weight;
}
