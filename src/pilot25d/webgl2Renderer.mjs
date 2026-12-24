// Native Zero-Dependency WebGL2 (with WebGL1 Fallback) Physical Water-Ink 2.5D Renderer
// (`src/pilot25d/webgl2Renderer.mjs` — `《影谷长卷 · 夜渡》` 2.5D Indie-Game Quality Pilot)
//
// Four-Piece Physical Water-Ink Shader Pipeline:
//  1. Auto Heightfield Normal Maps (`Sobel` multi-scale relief) + Real-Time 3D Point Light `(lx, ly, lz)`:
//     Cinnabar warm diffuse + Southern Song crab-shell night ambient/backlight + post-rain moist bluestone
//     Blinn-Phong specular + Z4 cloak/hood directional rim glow.
//  2. Fullscreen Cold-Pressed Raw Xuan Paper Fiber + Capillary Ink-Edge Pooling + Subsurface Paper Glow.
//  3. GPU Vertex Shader Harmonic Wind Sway (`64 x 24` subdivided botanical grid for Z5 shore reeds & Z6 weeping willows).
//  4. Offscreen FBO Optical Water-Wave Normal Refraction Mirror (`reflectionFBO` + dual-octave GLSL wave normals
//     + broken-cinnabar warm specular dispersion).

import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { SCROLL_CONFIG } from '../logic/scroll2d.mjs';
import {
  REF_PX_TO_WORLD,
  InkTraveler2DRenderer,
  drawPendulumCinnabarLantern,
} from '../client/inkTraveler2d.mjs';
import { PILOT_CONFIG } from './pilotLogic.mjs';
import {
  PilotArchShadowProjector,
  buildTravelerNormalFrameMaps,
} from './layerExtractor.mjs';
import { RIG60_VERTEX_FLOATS } from './inkRig60fps.mjs';

const STAGE_W = PILOT_CONFIG.stageWidth;  // 1920
const STAGE_H = PILOT_CONFIG.stageHeight; // 756
const VIEW_W = PILOT_CONFIG.viewWidth;    // 1344
const VIEW_H = PILOT_CONFIG.viewHeight;   // 756
const VIEW_ASPECT = VIEW_W / VIEW_H;

// ============================================================================
// GLSL 300 ES Shaders (auto-downgraded to GLSL 100 only if WebGL2 unavailable)
// ============================================================================

const LIT_LAYER_VS_300 = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_uv;

uniform vec4 u_worldRect;     // (worldX, worldY, width, height) in 1920x756 stage space
uniform float u_cameraX;      // effective cameraX in [0..576]
uniform float u_parallax;     // layer parallax multiplier (0.15, 0.42, 1.00, 1.28)
uniform float u_microY;       // subtle vertical breathing offset in px
uniform vec2 u_viewSize;      // (1344, 756)
uniform float u_flipX;        // +1.0 normal, -1.0 horizontal sprite flip (Z4 traveler)
uniform float u_time;
uniform float u_windAmp;      // horizontal wind amplitude in world px
uniform int u_windMode;       // 0 = static, 1 = Z5 shore reeds, 2 = Z6 hanging willow (top) + rising reeds (bottom)

out vec2 v_uv;
out vec2 v_worldPos;
out vec2 v_screenPos;

void main() {
  vec2 uv = a_uv;
  if (u_flipX < 0.0) {
    uv.x = 1.0 - uv.x;
  }

  vec2 localPx = a_uv * u_worldRect.zw;
  vec2 worldPos = u_worldRect.xy + localPx;

  // GPU Vertex Shader Living Breeze
  if (u_windMode != 0 && u_windAmp > 0.01) {
    float weight = 0.0;
    if (u_windMode == 1) {
      // Z5 shoreline reeds (y: 455..525): roots anchored below, tips sway above, zero sway on rigid pavilion wood (x < 378 && y < 498)
      float reedBand = smoothstep(522.0, 456.0, worldPos.y) * (1.0 - smoothstep(440.0, 415.0, worldPos.y));
      float notPavilion = (worldPos.x >= 248.0 && worldPos.x <= 376.0 && worldPos.y < 499.0) ? 0.0 : 1.0;
      weight = reedBand * notPavilion;
    } else if (u_windMode == 2) {
      // Z6 near-lens bokeh: top hanging weeping willow tips (y: 0..275 pinned at y=0) + bottom wild reeds (y: 490..756 pinned at y=756)
      float topWillow = smoothstep(4.0, 245.0, worldPos.y) * (1.0 - smoothstep(260.0, 350.0, worldPos.y));
      float botReeds = smoothstep(752.0, 505.0, worldPos.y) * smoothstep(420.0, 495.0, worldPos.y);
      weight = max(topWillow * 1.15, botReeds);
    }

    float wave1 = sin(u_time * 1.38 + worldPos.x * 0.0115 + worldPos.y * 0.007);
    float wave2 = sin(u_time * 2.52 + worldPos.x * 0.026 - worldPos.y * 0.011);
    float gust = 0.78 + 0.22 * sin(u_time * 0.54 + worldPos.x * 0.004);
    float dx = (wave1 * 0.68 + wave2 * 0.32) * gust * u_windAmp * weight;
    float dy = abs(wave1) * 0.16 * u_windAmp * weight;
    worldPos.x += dx;
    worldPos.y += dy;
  }

  float screenX = worldPos.x - u_cameraX * u_parallax;
  float screenY = worldPos.y + u_microY * u_parallax;

  vec2 ndc = vec2(
    (screenX / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenY / u_viewSize.y) * 2.0
  );

  v_uv = uv;
  v_worldPos = worldPos;
  v_screenPos = vec2(screenX, screenY);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const LIT_LAYER_FS_300 = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
in vec2 v_screenPos;

uniform sampler2D u_colorTex;
uniform sampler2D u_normalTex;

uniform float u_useLighting;   // 1.0 = WebGL2 3D normal lighting, 0.0 = unlit
uniform float u_isTraveler;    // 1.0 = Z4 traveler directional rim & cloak normal pass
uniform float u_isMultiply;    // 1.0 = multiply shadow blend pre-shaping
uniform float u_flipX;         // flips normal.x when traveler faces left (-1.0)
uniform float u_opacity;
uniform vec3 u_lightWorld;     // (lx, ly, lz) in 1920x756 world px space!
uniform float u_lightRadius;   // ~540 px
uniform float u_lightIntensity;// pulsing warm lantern intensity (~1.0..1.18)
uniform vec3 u_ambientColor;   // Southern Song crab-shell night ambient
uniform vec3 u_lightColor;     // Cinnabar palace lantern warm radiance

out vec4 fragColor;

void main() {
  vec4 texel = texture(u_colorTex, v_uv);
  float rawA = texel.a;
  float alpha = rawA * u_opacity;
  if (alpha <= 0.003 || rawA <= 0.003) {
    discard;
  }

  // Recover exact unpremultiplied ink RGB from premultiplied-bilinear-filtered texture (0 dark/white edge fringe!)
  vec3 color = clamp(texel.rgb / rawA, 0.0, 1.0);

  if (u_useLighting > 0.5) {
    vec4 nSample = texture(u_normalTex, v_uv);
    vec3 N = normalize(nSample.xyz * 2.0 - 1.0);
    N.x *= u_flipX;
    float wetness = nSample.a;

    // 3D Vector from surface world pixel (worldX, worldY, 0) to Cinnabar Lantern (lx, ly, lz)
    // Note: in top-down screen coords, +Y is down, consistent with generateInkReliefNormalCanvas dBy!
    vec3 toLight = u_lightWorld - vec3(v_worldPos, 0.0);
    float dist = length(toLight);
    vec3 L = toLight / max(dist, 1.0);

    // Smooth inverse-square + artistic radius falloff
    float normD = dist / max(110.0, u_lightRadius);
    float rangeFade = 1.0 - smoothstep(0.55, 1.32, normD);
    float atten = (1.0 / (1.0 + 3.4 * normD * normD)) * rangeFade * u_lightIntensity;

    // 1. 3D Normal Diffuse vs Cool Crab-Shell Backlight
    float NdotL = dot(N, L);
    float warmDiff = max(NdotL, 0.0);
    float coolBack = max(-NdotL, 0.0);

    // Sculptural ambient: nocturnal Southern Song crab-shell blue-grey in shadow, lifted gently on upward faces
    float skyUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 ambient = mix(u_ambientColor * 0.84, u_ambientColor * 1.04, skyUp);
    ambient += vec3(-0.045, 0.015, 0.048) * coolBack * 0.48;

    // Focus warm Cinnabar radiance onto 3D normal-tilted rock facets, stair risers & brushwork bevels (never flat-white blowout!)
    float reliefEdge = clamp(length(N.xy) * 1.55, 0.0, 1.0);
    float wrapDiff = clamp((NdotL + 0.16) / 1.16, 0.0, 1.0);
    float facetBoost = 0.34 + 0.92 * reliefEdge;
    vec3 warmLight = u_lightColor * (0.28 * wrapDiff + 0.72 * warmDiff) * facetBoost * atten;

    // 2. Post-Rain Moist Bluestone Micro-Specular
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0) * wetness * atten * 0.42;
    vec3 specLight = vec3(0.98, 0.72, 0.50) * spec;

    // Preserve deep sumi charcoal while giving stone faces warm translucent amber-cinnabar tone
    float inkLum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 lit = color * ambient + warmLight * (0.24 + 0.58 * inkLum) + specLight;

    // Soft filmic highlight shoulder prevents flat white paper clipping while enriching warm cinnabar saturation!
    lit = lit / (vec3(1.0) + max(vec3(0.0), lit - vec3(0.68)) * 0.72);

    // 3. Z4 Traveler Dedicated Cloak/Hood Directional Warm Rim & Cool Night Backlight!
    if (u_isTraveler > 0.5) {
      // True outer cloak/hood rim (steep normal bevel + silhouette edge) keeps sumi garment interior deep charcoal!
      float outerSilhouette = smoothstep(0.99, 0.72, rawA);
      float bevelRim = smoothstep(0.42, 0.88, length(N.xy));
      float rimMask = clamp(max(outerSilhouette * 0.95, bevelRim * 0.68), 0.0, 1.0);
      float facingLight = clamp(dot(normalize(N.xy + vec2(1e-5)), normalize(L.xy + vec2(1e-5))), -1.0, 1.0);

      float distRimBoost = clamp(atten * 1.45 + 0.16 * rangeFade, 0.0, 1.15);
      float warmRim = pow(max(facingLight, 0.0), 1.35) * rimMask * distRimBoost;
      float coolRim = pow(max(-facingLight, 0.0), 1.25) * rimMask * 0.52;

      float isRedCore = smoothstep(0.10, 0.28, color.r - color.b);
      vec3 baseDarkCloak = color * (ambient * 0.92) + warmLight * 0.22;
      vec3 travelerLit = baseDarkCloak + u_lightColor * warmRim * 0.68 + vec3(0.50, 0.68, 0.78) * coolRim * 0.34;
      lit = mix(travelerLit, max(color, travelerLit), isRedCore);
    }

    color = clamp(lit, 0.0, 1.0);
  }

  if (u_isMultiply > 0.5) {
    // Convert shadow alpha into soft sumi darkness for premultiplied alpha blending
    fragColor = vec4(color * alpha, alpha);
  } else {
    fragColor = vec4(color * alpha, alpha);
  }
}
`;

// Dedicated 60 FPS Deformable Cloak Mesh + 2-Bone IK Limb + Person-in-Painting Harmonized Shader (`Z4` v2)
const RIG60_TRAVELER_VS_300 = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_worldPos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec2 a_alphaFlip; // x = partOpacity, y = normalFlipX (+1 right, -1 left)

uniform float u_cameraX;
uniform float u_microY;
uniform vec2 u_viewSize;

out vec2 v_uv;
out vec2 v_worldPos;
out float v_partAlpha;
out float v_normalFlipX;

void main() {
  float screenX = a_worldPos.x - u_cameraX;
  float screenY = a_worldPos.y + u_microY;
  vec2 ndc = vec2(
    (screenX / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenY / u_viewSize.y) * 2.0
  );
  v_uv = a_uv;
  v_worldPos = a_worldPos;
  v_partAlpha = a_alphaFlip.x;
  v_normalFlipX = a_alphaFlip.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const RIG60_TRAVELER_FS_300 = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
in float v_partAlpha;
in float v_normalFlipX;

uniform sampler2D u_colorTex;
uniform sampler2D u_normalTex;

uniform float u_useLighting;   // 1.0 = True 2.5D harmonized lighting, 0.0 = Flat 2D baseline
uniform vec3 u_lightWorld;     // (lx, ly, lz) in 1920x756 stage space
uniform float u_lightRadius;
uniform float u_lightIntensity;
uniform vec3 u_ambientColor;   // Shared Z3 Southern Song crab-shell nocturnal ambient
uniform vec3 u_lightColor;     // Cinnabar palace lantern radiance
uniform float u_aerialMist;    // Shared Z3 crab-shell atmospheric mist veil (0.06..0.12)

out vec4 fragColor;

void main() {
  vec4 texel = texture(u_colorTex, v_uv);
  float rawA = texel.a;
  float alpha = rawA * v_partAlpha;
  if (alpha <= 0.003 || rawA <= 0.003) {
    discard;
  }

  // Recover unpremultiplied wet-ink RGB cleanly (0 white/black edge halo!)
  vec3 color = clamp(texel.rgb / rawA, 0.0, 1.0);

  if (u_useLighting < 0.5) {
    float isRedFlat = smoothstep(0.14, 0.34, color.r - color.b);
    vec3 flatInk = mix(color * vec3(0.79, 0.83, 0.85), color, isRedFlat);
    fragColor = vec4(flatInk * alpha, alpha);
    return;
  }

  vec4 nSample = texture(u_normalTex, v_uv);
  vec3 N = normalize(nSample.xyz * 2.0 - 1.0);
  N.x *= v_normalFlipX;
  float rimProximity = nSample.a; // 1.0 on outer 2.5px hood/sleeve/cloak rim -> 0.0 inside garment body!

  vec3 toLight = u_lightWorld - vec3(v_worldPos, 0.0);
  float dist = length(toLight);
  vec3 L = toLight / max(dist, 1.0);

  float normD = dist / max(110.0, u_lightRadius);
  float rangeFade = 1.0 - smoothstep(0.55, 1.32, normD);
  float atten = (1.0 / (1.0 + 3.4 * normD * normD)) * rangeFade * u_lightIntensity;

  // 1. Same-Bracket Crab-Shell Nocturnal Ambient as Z3 West Pavilion & East Cliff (darkest ink ~ rgb(32, 39, 42)!)
  float skyUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(u_ambientColor * 0.88, u_ambientColor * 1.03, skyUp);
  float coolBack = max(-dot(N, L), 0.0);
  ambient += vec3(-0.024, 0.010, 0.030) * coolBack * 0.38;

  // 2. Drastically Restrained (~60% lower!) Garment Diffuse + Poetic Light-Facing Subsurface Rim Highlight!
  //    Keeps the wide sumi cloak calm crab-shell charcoal, catching a crisp, refined warm Cinnabar rim gleam
  //    strictly along the lantern-facing hood visor, front sleeve cuff & outer cloak edge!
  float warmDiff = max(dot(N, L), 0.0);
  vec3 warmBodyFill = u_lightColor * warmDiff * atten * 0.095;

  float outerFeather = smoothstep(0.996, 0.48, rawA);
  float tightRim = pow(clamp(rimProximity, 0.0, 1.0), 1.45);
  float rimZone = clamp(max(tightRim * 0.95, outerFeather * 0.90), 0.0, 1.0);
  vec2 nXY = N.xy;
  float nLen = length(nXY);
  float facingLight = nLen > 0.04 ? clamp(dot(nXY / nLen, normalize(L.xy + vec2(1e-5))), -1.0, 1.0) : 0.0;

  float warmRim = pow(max(facingLight, 0.0), 1.75) * rimZone * clamp(atten * 1.35 + 0.10 * rangeFade, 0.0, 1.05);
  float coolMoonRim = pow(max(-facingLight, 0.0), 1.65) * rimZone * 0.20;

  vec3 garmentLit =
    color * ambient +
    warmBodyFill +
    u_lightColor * warmRim * 0.58 +
    vec3(0.46, 0.61, 0.69) * coolMoonRim * 0.16;

  // 3. Same-Layer Crab-Shell Aerial Perspective Mist Veil (fuses traveler seamlessly into Z3 river & pavilion!)
  vec3 crabMist = vec3(0.35, 0.40, 0.41);
  garmentLit = mix(garmentLit, crabMist, u_aerialMist);

  // Preserve glowing warm flame inside the handheld Hexagonal Cinnabar Palace Lantern!
  float isRedCore = smoothstep(0.14, 0.34, color.r - color.b);
  vec3 lit = mix(garmentLit, max(color, garmentLit), isRedCore);

  fragColor = vec4(clamp(lit, 0.0, 1.0) * alpha, alpha);
}
`;

// Dedicated Slope-Aligned Dual-Kernel AO Grounding Contact Shadow Shader (`Z4` boot grounding!)
const AO_SHADOW_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;

uniform vec2 u_centerWorld;
uniform vec2 u_radiiPx;       // (rx, ry)
uniform float u_slopeAngle;   // terrain tangent slope in radians!
uniform float u_cameraX;
uniform float u_microY;
uniform vec2 u_viewSize;

out vec2 v_local;

void main() {
  vec2 local = a_uv * 2.0 - 1.0; // [-1, +1]
  vec2 scaled = local * u_radiiPx;
  float c = cos(u_slopeAngle);
  float s = sin(u_slopeAngle);
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 worldPos = u_centerWorld + rotated;

  vec2 screenPos = vec2(worldPos.x - u_cameraX, worldPos.y + u_microY);
  vec2 ndc = vec2(
    (screenPos.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPos.y / u_viewSize.y) * 2.0
  );
  v_local = local;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const AO_SHADOW_FS_300 = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_strength;
out vec4 fragColor;

void main() {
  float r = length(v_local);
  if (r >= 1.0) discard;
  // Tight dark boot-sole contact core + soft ambient penumbra
  float core = exp(-r * r * 7.5) * 0.62;
  float penumbra = pow(1.0 - r, 1.85) * 0.38;
  float a = clamp((core + penumbra) * u_strength, 0.0, 0.68);
  vec3 inkShadow = vec3(0.08, 0.095, 0.105);
  fragColor = vec4(inkShadow * a, a);
}
`;

// Z2 Offscreen FBO Optical Water-Wave Normal Refraction Shader (`GLSL Water Mirror`)
const WATER_MIRROR_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;

uniform vec2 u_stageSize;     // (1920, 756)
uniform float u_cameraX;
uniform float u_microY;
uniform vec2 u_viewSize;      // (1344, 756)

out vec2 v_stageUv;
out vec2 v_worldPos;
out vec2 v_screenPos;

void main() {
  vec2 worldPos = a_uv * u_stageSize;
  // Subtle perspective depth parallax across the water plane (0.92x at far horizon -> 1.00x in near foreground!)
  float waterDepthT = clamp((worldPos.y - 488.0) / 268.0, 0.0, 1.0);
  float waterParallax = mix(0.92, 1.00, waterDepthT);

  float screenX = worldPos.x - u_cameraX * waterParallax;
  float screenY = worldPos.y + u_microY * waterParallax;

  vec2 ndc = vec2(
    (screenX / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenY / u_viewSize.y) * 2.0
  );
  v_stageUv = a_uv;
  v_worldPos = worldPos;
  v_screenPos = vec2(screenX, screenY);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const WATER_MIRROR_FS_300 = `#version 300 es
precision highp float;

in vec2 v_stageUv;
in vec2 v_worldPos;
in vec2 v_screenPos;

uniform sampler2D u_waterMaskTex; // A = open-water mask, G = normalized depth
uniform sampler2D u_reflFboTex;   // Rendered above-water main stage (Z0 + Z1 + Z3 + Z4)
uniform vec2 u_viewSize;          // (1344, 756)
uniform float u_time;
uniform vec3 u_lightScreen;       // (lx - cameraX, ly + microY, lz)
uniform float u_lightIntensity;
uniform float u_lanternActive;

out vec4 fragColor;

// Dual-octave organic interfering water-wave normal field (ZERO rigid horizontal stripes!)
vec2 computeWaterWaveNormal(vec2 wp, float depthT, float t) {
  // Perspective frequency: tighter delicate ripples near far horizon (depthT=0), broader swells near foreground (depthT=1)
  float freqY = mix(0.34, 0.105, depthT);
  float freqX = mix(0.052, 0.024, depthT);

  float p1 = wp.y * freqY + wp.x * freqX - t * 2.05;
  float p2 = wp.y * (freqY * 1.68) - wp.x * (freqX * 1.37) + t * 1.58;
  float p3 = (wp.x * 0.038 + wp.y * 0.19) + sin(wp.x * 0.015 - t * 0.75) * 1.6 - t * 1.15;

  float nx = cos(p1) * 0.48 - cos(p2) * 0.34 + cos(p3) * 0.22;
  float ny = sin(p1) * 0.52 + sin(p2) * 0.30 + sin(p3) * 0.24;
  return vec2(nx, ny);
}

void main() {
  vec4 maskSample = texture(u_waterMaskTex, v_stageUv);
  float maskA = maskSample.a;
  if (maskA <= 0.004) {
    discard;
  }

  float depthT = clamp((v_worldPos.y - 492.0) / 264.0, 0.0, 1.0);
  // Local waterline transitions smoothly from main river (y=498) to West rocky shore (y=558 at x<365)
  float westShoreShift = (1.0 - smoothstep(260.0, 415.0, v_worldPos.x)) * 58.0;
  float localWaterY = 498.0 + westShoreShift;
  float dy = max(0.0, v_screenPos.y - localWaterY);

  vec2 waveN = computeWaterWaveNormal(v_worldPos, depthT, u_time);

  // Optical normal-refracted mirror lookup into reflectionFBO (-20% horizontal wave sway for calmer cold-river reflection!)
  float refractAmpX = mix(3.36, 13.2, depthT);
  float refractAmpY = mix(1.8, 7.2, depthT);
  float mirrorScreenX = v_screenPos.x + waveN.x * refractAmpX;
  float mirrorScreenY = localWaterY - dy * 0.88 + waveN.y * refractAmpY;

  vec2 reflUv = vec2(
    clamp(mirrorScreenX / u_viewSize.x, 0.002, 0.998),
    1.0 - clamp(mirrorScreenY / u_viewSize.y, 0.002, 0.998)
  );
  vec4 reflected = texture(u_reflFboTex, reflUv);

  // Base cold-river crab-shell water body
  vec3 deepWater = mix(vec3(0.765, 0.812, 0.824), vec3(0.682, 0.742, 0.762), depthT);

  // Distance & mist attenuation along water surface
  float fresnelClarity = (0.76 - 0.34 * depthT) * (1.0 - smoothstep(145.0, 245.0, dy) * 0.45);
  vec3 waterColor = mix(deepWater, reflected.rgb * vec3(0.91, 0.94, 0.95), clamp(fresnelClarity, 0.14, 0.78));

  // Subtle silvery moonlight capillary wave sheen
  float crest = smoothstep(0.46, 0.92, waveN.y * 0.6 + waveN.x * 0.4);
  waterColor += vec3(0.075, 0.088, 0.092) * crest * (0.35 + 0.45 * (1.0 - depthT));

  // Real-time 3D Point-Light Broken-Cinnabar Specular Dispersion!
  if (u_lanternActive > 0.5) {
    // Lantern reflection axis shifts naturally across the water as player drags the lantern!
    float reflAxisX = u_lightScreen.x - 36.0;
    float dxLight = (v_screenPos.x - reflAxisX) / mix(48.0, 108.0, depthT);
    float dyLight = (v_screenPos.y - (localWaterY + 78.0)) / 128.0;
    float columnEnv = exp(-(dxLight * dxLight * 1.15 + dyLight * dyLight * 0.85));

    vec3 N3 = normalize(vec3(waveN.x * 0.55, waveN.y * 0.75, 1.0));
    vec3 L3 = normalize(vec3(u_lightScreen.x - v_screenPos.x, localWaterY - v_screenPos.y, u_lightScreen.z + 110.0));
    vec3 H3 = normalize(L3 + vec3(0.0, 0.25, 0.968));
    float waveGlint = pow(max(dot(N3, H3), 0.0), 14.0);
    float softWarmPool = columnEnv * 0.22;
    float brokenShimmer = columnEnv * (0.28 + 1.35 * waveGlint) * smoothstep(-0.15, 0.55, waveN.y);

    vec3 cinnabarWater = vec3(0.94, 0.38, 0.20) * (softWarmPool + brokenShimmer * 0.48) * u_lightIntensity;
    waterColor += cinnabarWater;
  }

  float outA = clamp(maskA * smoothstep(0.0, 10.0, dy + 3.0), 0.0, 0.96);
  fragColor = vec4(clamp(waterColor, 0.0, 1.0) * outA, outA);
}
`;

// Fullscreen Cold-Pressed Raw Xuan Paper Fiber + Ink-Edge Pooling + Subsurface Paper Glow Post-Process
const XUAN_POST_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;
out vec2 v_screenUv;
void main() {
  v_screenUv = a_uv;
  vec2 ndc = vec2(a_uv.x * 2.0 - 1.0, 1.0 - a_uv.y * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const XUAN_POST_FS_300 = `#version 300 es
precision highp float;

in vec2 v_screenUv;

uniform sampler2D u_sceneFboTex;
uniform sampler2D u_xuanPaperTex;
uniform vec2 u_viewSize;       // (1344, 756)
uniform float u_cameraX;
uniform vec3 u_lightScreen;    // (lx - cameraX, ly, lz)
uniform float u_lightIntensity;
uniform float u_mode25d;       // 1.0 = full Xuan + subsurface + ink pooling, 0.0 = raw flat 2D passthrough

out vec4 fragColor;

void main() {
  vec2 fboUv = vec2(v_screenUv.x, 1.0 - v_screenUv.y);
  vec3 scene = texture(u_sceneFboTex, fboUv).rgb;

  if (u_mode25d < 0.5) {
    fragColor = vec4(scene, 1.0);
    return;
  }

  // Sample world-anchored Cold-Pressed Raw Xuan Paper (512x512 tileable) so paper texture moves seamlessly with the scroll!
  vec2 screenPx = v_screenUv * u_viewSize;
  vec2 paperWorldPx = vec2(screenPx.x + u_cameraX * 0.85, screenPx.y);
  vec3 paper = texture(u_xuanPaperTex, paperWorldPx / 384.0).rgb;
  vec3 paperFine = texture(u_xuanPaperTex, paperWorldPx / 156.0).rgb;

  float grain = mix(paper.r, paperFine.r, 0.45) - 0.5;       // [-0.5, +0.5] cold-pressed relief
  float mulberryFiber = paper.g;                             // [0..1] long tangled bark fibers
  float cloudTranslucency = paper.b;                         // [0..1] handmade sheet thickness

  // 1. Capillary Ink-Edge Darkening: subtle Laplacian edge detection on ink density
  vec2 texel = 1.25 / u_viewSize;
  float lumC = dot(scene, vec3(0.299, 0.587, 0.114));
  float lumL = dot(texture(u_sceneFboTex, fboUv - vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lumR = dot(texture(u_sceneFboTex, fboUv + vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lumU = dot(texture(u_sceneFboTex, fboUv + vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114));
  float lumD = dot(texture(u_sceneFboTex, fboUv - vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114));
  float avgN = 0.25 * (lumL + lumR + lumU + lumD);

  // Darken outer ink wash rim slightly where wet pigment pools along Xuan fibers
  float inkDensity = 1.0 - lumC;
  float edgePool = clamp((avgN - lumC) * 2.1, 0.0, 0.12) * smoothstep(0.08, 0.55, inkDensity);
  vec3 color = scene * (1.0 - edgePool * 0.65);

  // 2. Pigment-in-Fiber Absorption
  // In dark sumi areas, pigment settles deeper in fiber valleys while dry-brush fiber ridges peek subtly
  float fiberMod = grain * 0.052 + (mulberryFiber - 0.35) * 0.028;
  float darkInkWeight = smoothstep(0.18, 0.78, inkDensity);
  color += fiberMod * mix(0.68, 0.42, darkInkWeight);

  // 3. Warm Subsurface Xuan Paper Glow
  float distToLight = length(screenPx - u_lightScreen.xy);
  float subsurfaceEnv = exp(-(distToLight * distToLight) / (230.0 * 230.0));
  float paperGlowMask = (0.45 + 0.55 * lumC) * (0.76 + 0.48 * cloudTranslucency + 0.24 * mulberryFiber);
  vec3 subsurfaceGlow = vec3(0.96, 0.44, 0.21) * subsurfaceEnv * paperGlowMask * 0.155 * u_lightIntensity;
  color += subsurfaceGlow;

  // Gentle classical vignette framing the nocturnal scroll without darkening text
  vec2 vigUv = v_screenUv * 2.0 - 1.0;
  float vig = 1.0 - dot(vigUv * vec2(0.55, 0.68), vigUv * vec2(0.55, 0.68)) * 0.085;
  color *= vig;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function downgradeShader300To100(src, isVertex) {
  let s = src.replace(/^#version 300 es\s*/, '');
  s = s.replace(/layout\s*\(\s*location\s*=\s*\d+\s*\)\s*in\s+/g, 'attribute ');
  if (isVertex) {
    s = s.replace(/\bin\s+/g, 'attribute ');
    s = s.replace(/\bout\s+/g, 'varying ');
  } else {
    s = s.replace(/\bin\s+/g, 'varying ');
    s = s.replace(/out\s+vec4\s+fragColor\s*;/g, '');
    s = s.replace(/\bfragColor\b/g, 'gl_FragColor');
  }
  s = s.replace(/\btexture\s*\(/g, 'texture2D(');
  return s;
}

export class PilotWebGL2Renderer {
  constructor(container, assets) {
    this.container = container;
    this.assets = assets;

    this.viewWidth = Math.max(1, container.clientWidth || window.innerWidth || VIEW_W);
    this.viewHeight = Math.max(1, container.clientHeight || window.innerHeight || VIEW_H);
    this.renderDpr = this._computeOptimalDpr(this.viewWidth, this.viewHeight);

    this.glCanvas = document.createElement('canvas');
    this.glCanvas.id = 'pilot25d-webgl-canvas';
    this.glCanvas.style.display = 'block';
    this.glCanvas.style.width = '100%';
    this.glCanvas.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(this.glCanvas);

    const glAttribs = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true, // Enables direct zero-flicker readPixels & screenshot auditing!
      powerPreference: 'high-performance',
    };

    this.gl = this.glCanvas.getContext('webgl2', glAttribs);
    this.webglVersion = 'webgl2';
    if (!this.gl) {
      this.gl =
        this.glCanvas.getContext('webgl', glAttribs) ||
        this.glCanvas.getContext('experimental-webgl', glAttribs);
      this.webglVersion = this.gl ? 'webgl1' : 'none';
    }
    if (!this.gl) {
      throw new Error('WebGL2 / WebGL1 context unavailable');
    }

    this.shaderLogs = [];
    this.frameTimesMs = [];
    this.lastLayerScreenOffsets = {};
    this.lastLightWorld = { x: 0, y: 0, z: 0 };

    // Dynamic Z3 helpers: 3.07x arch shadow projector + crisp Bamboo Pole / Lantern / Seal / Fluff overlay
    this.archShadowProjector = new PilotArchShadowProjector(assets.ferryArchSilhouette, 1344, 756);
    this.travelerHelper = new InkTraveler2DRenderer(
      null,
      null,
      assets.walk8LanternImg,
      assets.walk8EmptyImg
    );
    this.calibratedSheets = this.travelerHelper.calibrated;
    this.travelerNormalMaps = buildTravelerNormalFrameMaps(this.calibratedSheets);

    // Dynamic Z3 Props Canvas (`1344 x 756`: Bamboo Pole, Hanging Cinnabar Lantern, Pavilion Seal, Lantern-Lit Reed Fluff)
    this.propsCanvas = document.createElement('canvas');
    this.propsCanvas.width = 1344;
    this.propsCanvas.height = 756;
    this.propsCtx = this.propsCanvas.getContext('2d');

    // Drifting night-river reed-fluff motes (warmly illuminated near the 3D Cinnabar Lantern!)
    this.reedFluffs = Array.from({ length: 14 }, (_, i) => ({
      x0: 210 + (((i * 137 + 43) % 100) / 100) * 1120,
      y0: 295 + (((i * 79 + 19) % 100) / 100) * 350,
      vx: -(8.5 + (i % 4) * 3.1),
      vy: 3.2 + (i % 3) * 1.9,
      r: 1.25 + (i % 3) * 0.42,
      phase: i * 1.47,
      alpha: 0.24 + (i % 3) * 0.07,
    }));

    this._initGLResources();
    this.viewportRect = { drawX: 0, drawY: 0, drawW: this.viewWidth, drawH: this.viewHeight };
    this.resize(this.viewWidth, this.viewHeight);
  }

  _isMobileViewport(w = this.viewWidth, h = this.viewHeight) {
    const coarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    return Boolean(coarse || Math.min(w, h) <= 540);
  }

  _computeOptimalDpr(w, h) {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    if (this._isMobileViewport(w, h)) {
      return Math.min(2.5, Math.max(1.5, raw));
    }
    return Math.min(2.5, Math.max(2.0, raw));
  }

  _compileProgram(name, vs300, fs300) {
    const gl = this.gl;
    const isGL2 = this.webglVersion === 'webgl2';
    const vsSrc = isGL2 ? vs300 : downgradeShader300To100(vs300, true);
    const fsSrc = isGL2 ? fs300 : downgradeShader300To100(fs300, false);

    const compile = (type, src, label) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      const log = (gl.getShaderInfoLog(sh) || '').trim();
      if (log) this.shaderLogs.push(`${label}: ${log}`);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(`Shader compile error [${label}]: ${log}`);
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc, `${name}.vs`);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc, `${name}.fs`);
    const prog = gl.createProgram();
    if (!isGL2) {
      if (name === 'rig60Traveler') {
        gl.bindAttribLocation(prog, 0, 'a_worldPos');
        gl.bindAttribLocation(prog, 1, 'a_uv');
        gl.bindAttribLocation(prog, 2, 'a_alphaFlip');
      } else {
        gl.bindAttribLocation(prog, 0, 'a_uv');
      }
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    const pLog = (gl.getProgramInfoLog(prog) || '').trim();
    if (pLog) this.shaderLogs.push(`${name}.link: ${pLog}`);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error [${name}]: ${pLog}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  _createTextureFromSource(source, { wrap = 'clamp', linear = true, premultiply = true } = {}) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, Boolean(premultiply));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    const filter = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrapMode = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    return tex;
  }

  _createFlatNeutralNormalTex() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const flat = new Uint8Array([128, 128, 255, 0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, flat);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  _createFBO(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Incomplete WebGL FBO (${w}x${h}): status=0x${status.toString(16)}`);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width: w, height: h };
  }

  _buildSubdividedGridBuffer(cols, rows) {
    const gl = this.gl;
    const verts = [];
    for (let ry = 0; ry < rows; ry++) {
      const v0 = ry / rows;
      const v1 = (ry + 1) / rows;
      for (let cx = 0; cx < cols; cx++) {
        const u0 = cx / cols;
        const u1 = (cx + 1) / cols;
        verts.push(u0, v0, u1, v0, u0, v1, u0, v1, u1, v0, u1, v1);
      }
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    return { buf, count: cols * rows * 6 };
  }

  _initGLResources() {
    this.litProg = this._compileProgram('litLayer', LIT_LAYER_VS_300, LIT_LAYER_FS_300);
    this.rig60Prog = this._compileProgram('rig60Traveler', RIG60_TRAVELER_VS_300, RIG60_TRAVELER_FS_300);
    this.aoProg = this._compileProgram('aoContactShadow', AO_SHADOW_VS_300, AO_SHADOW_FS_300);
    this.waterProg = this._compileProgram('waterMirror', WATER_MIRROR_VS_300, WATER_MIRROR_FS_300);
    this.postProg = this._compileProgram('xuanPost', XUAN_POST_VS_300, XUAN_POST_FS_300);

    // Quad mesh (`1x1`), GPU wind-sway subdivided botanical mesh (`64x24`), and Dynamic VBO for 60 FPS Deformable Traveler Rig
    this.quadMesh = this._buildSubdividedGridBuffer(1, 1);
    this.windMesh = this._buildSubdividedGridBuffer(64, 24);
    this.rig60Vbo = this.gl.createBuffer();
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.rig60Vbo);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, 420 * 3 * RIG60_VERTEX_FLOATS * 4, this.gl.DYNAMIC_DRAW);

    const a = this.assets;
    this.flatNeutralNormalTex = this._createFlatNeutralNormalTex();
    this.flat2DBaseTex = this._createTextureFromSource(a.flat2DBaseCanvas);
    this.z0Tex = this._createTextureFromSource(a.z0SkyFarCanvas);
    this.z1Tex = this._createTextureFromSource(a.z1MidMistyShoreCanvas);
    this.z2WaterMaskTex = this._createTextureFromSource(a.z2WaterMaskCanvas, { premultiply: false });
    this.z3Tex = this._createTextureFromSource(a.z3StageBackCanvas);
    this.z3NormalTex = this._createTextureFromSource(a.z3NormalCanvas, { premultiply: false });
    this.z5Tex = this._createTextureFromSource(a.z5ForegroundOccluderCanvas);
    this.z5NormalTex = this._createTextureFromSource(a.z5NormalCanvas, { premultiply: false });
    this.z6Tex = this._createTextureFromSource(a.z6NearBokehWillowCanvas);
    this.xuanPaperTex = this._createTextureFromSource(a.xuanPaperCanvas, { wrap: 'repeat', premultiply: false });

    // 60 FPS Modular Hand-Painted Traveler Parts Atlas (`768x640`) + Smooth Cylindrical Rim Normal Map
    this.travelerPartsTex = a.travelerPartsCanvas
      ? this._createTextureFromSource(a.travelerPartsCanvas, { premultiply: true })
      : null;
    this.travelerPartsNormalTex = a.travelerPartsNormalCanvas
      ? this._createTextureFromSource(a.travelerPartsNormalCanvas, { premultiply: false })
      : this.flatNeutralNormalTex;

    // Dynamic textures (`3.07x` arch shadow + Bamboo Pole/Lantern/Seal props)
    this.archShadowTex = this._createTextureFromSource(this.archShadowProjector.canvas);
    this.propsTex = this._createTextureFromSource(this.propsCanvas);

    // Pre-upload all 16 calibrated traveler frames + 16 relief normal maps ONCE (`0` uploads during walk!)
    const lanternFrames = this.calibratedSheets?.lanternSet?.frames || [];
    const emptyFrames = this.calibratedSheets?.emptySet?.frames || [];
    this.travelerLanternTex = lanternFrames.map((f) => this._createTextureFromSource(f.canvas));
    this.travelerEmptyTex = emptyFrames.map((f) => this._createTextureFromSource(f.canvas));
    this.travelerLanternNormTex = this.travelerNormalMaps.lanternNormals.map((c) =>
      this._createTextureFromSource(c, { premultiply: false })
    );
    this.travelerEmptyNormTex = this.travelerNormalMaps.emptyNormals.map((c) =>
      this._createTextureFromSource(c, { premultiply: false })
    );

    // Offscreen FBOs:
    //  1. `reflectionFBO` (`1344 x 756`): captures live above-water stage + striding traveler for Z2 optical water refraction!
    //  2. `sceneFBO` (`>= 2688 x 1512` HiDPI Retina): full 6+1 Z-stage scene fed into the Xuan Paper & Subsurface Glow post-pass!
    this.reflectionFBO = this._createFBO(VIEW_W, VIEW_H);
    this.sceneFBO = null;
  }

  resize(width, height) {
    this.viewWidth = Math.max(1, width);
    this.viewHeight = Math.max(1, height);
    this.renderDpr = this._computeOptimalDpr(this.viewWidth, this.viewHeight);

    const physW = Math.max(2, Math.round(this.viewWidth * this.renderDpr));
    const physH = Math.max(2, Math.round(this.viewHeight * this.renderDpr));
    this.glCanvas.width = physW;
    this.glCanvas.height = physH;

    // Maintain internal scene FBO at native Retina resolution (`2688 x 1512` on desktop / `2016 x 1134` on mobile)
    const fboScale = this._isMobileViewport(width, height) ? 1.5 : 2.0;
    const targetSceneW = Math.round(VIEW_W * fboScale);
    const targetSceneH = Math.round(VIEW_H * fboScale);
    if (!this.sceneFBO || this.sceneFBO.width !== targetSceneW || this.sceneFBO.height !== targetSceneH) {
      if (this.sceneFBO) {
        this.gl.deleteFramebuffer(this.sceneFBO.fbo);
        this.gl.deleteTexture(this.sceneFBO.tex);
      }
      this.sceneFBO = this._createFBO(targetSceneW, targetSceneH);
    }

    this._updateViewportRect();
  }

  _updateViewportRect() {
    const vW = this.viewWidth;
    const vH = this.viewHeight;
    const viewAspect = vW / vH;
    const isPortrait = viewAspect < 1.08;
    const isMobile = this._isMobileViewport(vW, vH);

    let drawW;
    let drawH;
    if (isPortrait) {
      drawW = vW;
      drawH = drawW / VIEW_ASPECT;
    } else if (viewAspect >= VIEW_ASPECT) {
      drawH = vH;
      drawW = drawH * VIEW_ASPECT;
    } else {
      drawW = vW;
      drawH = drawW / VIEW_ASPECT;
    }
    const drawX = (vW - drawW) * 0.5;
    const drawY = (vH - drawH) * 0.5;
    this.viewportRect = { drawX, drawY, drawW, drawH, isPortrait, isMobile };
  }

  clientToWorld(clientX, clientY, effectiveCameraX) {
    const rect = this.glCanvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const ndcX = (lx / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((ly / Math.max(1, rect.height)) * 2 - 1);

    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    const rawU = (lx - drawX) / Math.max(1, drawW);
    const rawV = (ly - drawY) / Math.max(1, drawH);
    const screenU = clamp(rawU, 0, 1);
    const screenV = clamp(rawV, 0, 1);
    const inBounds = rawU >= -0.06 && rawU <= 1.06 && rawV >= -0.08 && rawV <= 1.08;

    return {
      screenX: screenU * VIEW_W,
      screenY: screenV * VIEW_H,
      worldX: effectiveCameraX + screenU * VIEW_W,
      worldY: screenV * VIEW_H,
      ndcX,
      ndcY,
      inBounds,
      cssPerWorldPx: drawW / VIEW_W,
    };
  }

  worldToClient(worldX, worldY, effectiveCameraX) {
    const rect = this.glCanvas.getBoundingClientRect();
    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    const u = (worldX - effectiveCameraX) / VIEW_W;
    const v = worldY / VIEW_H;
    return {
      clientX: rect.left + drawX + u * drawW,
      clientY: rect.top + drawY + v * drawH,
      cssPerWorldPx: drawW / VIEW_W,
    };
  }

  /**
   * Draw crisp sumi-e Bamboo Pole, Hanging Hexagonal Cinnabar Palace Lantern, Restrained Water-Ink Breathing Aura
   * (ZERO dashed circles/lines!), Pavilion Interior Seal Ceremony, and Lantern-Lit Drifting Reed Fluff onto `propsCanvas`.
   */
  _updateDynamicZ3PropsTexture({
    evaluation,
    lightWorld,
    poleHover = 0,
    activeDrag = false,
    sealProgress = 1,
    footRipples = [],
    mode25d = true,
    timeSec = 0,
  }) {
    const ctx = this.propsCtx;
    ctx.clearRect(0, 0, 1344, 756);

    const f = evaluation.ferry;
    const baseX = 0.832 * 1344;
    const baseY = 0.654 * 756;
    const sweetX = SCROLL_CONFIG.act4LanternSweetUV.u * 1344;
    const sweetY = SCROLL_CONFIG.act4LanternSweetUV.v * 756;
    const initX = SCROLL_CONFIG.act4LanternInitialUV.u * 1344;
    const initY = SCROLL_CONFIG.act4LanternInitialUV.v * 756;

    const pB0 = { x: baseX, y: baseY - 8 };
    const pB1 = { x: 0.862 * 1344, y: 0.432 * 756 };
    const pB2 = { x: 0.774 * 1344, y: 0.416 * 756 };
    const pB3 = { x: 0.692 * 1344, y: 0.494 * 756 };

    const evalBamboo = (t) => {
      const inv = 1 - t;
      return {
        x: inv * inv * inv * pB0.x + 3 * inv * inv * t * pB1.x + 3 * inv * t * t * pB2.x + t * t * t * pB3.x,
        y: inv * inv * inv * pB0.y + 3 * inv * inv * t * pB1.y + 3 * inv * t * t * pB2.y + t * t * t * pB3.y,
      };
    };

    const poleArchAtU = (u) => {
      const tx = u * 1344;
      let bestY = pB2.y;
      let bestD = Infinity;
      for (let i = 0; i <= 36; i++) {
        const pt = evalBamboo(i / 36);
        const d = Math.abs(pt.x - tx);
        if (d < bestD) {
          bestD = d;
          bestY = pt.y;
        }
      }
      return bestY;
    };

    // 1. Footstep ink/water rings on stone & river arch
    for (const rp of footRipples) {
      if (rp.x < 0 || rp.x > 1344) continue;
      const p = clamp(rp.age / Math.max(0.1, rp.maxAge || 0.55), 0, 1);
      const fade = Math.pow(1 - p, 1.35);
      if (fade <= 0.01) continue;
      ctx.save();
      ctx.translate(rp.x, rp.y + 1);
      ctx.scale(1.0, 0.36);
      ctx.strokeStyle = `rgba(38, 44, 46, ${(0.38 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, 2.5 + p * 13.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Hand-Brushed Curved Sumi-e Bamboo Suspension Pole (`竹挑悬灯架`)
    ctx.save();
    ctx.fillStyle = 'rgba(46, 48, 48, 0.86)';
    ctx.strokeStyle = 'rgba(22, 24, 24, 0.90)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(baseX - 12, baseY + 2);
    ctx.quadraticCurveTo(baseX - 9, baseY - 13, baseX + 1, baseY - 11);
    ctx.quadraticCurveTo(baseX + 11, baseY - 9, baseX + 12, baseY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.lineCap = 'round';
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const a = evalBamboo(t0);
      const b = evalBamboo(t1);
      const w = 4.4 * (1 - t0 * 0.56);
      ctx.strokeStyle = `rgba(30, 32, 32, ${(0.90 - t0 * 0.14).toFixed(3)})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (const jt of [0.18, 0.36, 0.55, 0.74, 0.90]) {
      const p = evalBamboo(jt);
      const pNext = evalBamboo(Math.min(1, jt + 0.03));
      const dx = pNext.x - p.x;
      const dy = pNext.y - p.y;
      const len = Math.max(0.5, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const hw = 3.0 * (1 - jt * 0.42);
      ctx.strokeStyle = 'rgba(18, 20, 20, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * hw, p.y - ny * hw);
      ctx.lineTo(p.x + nx * hw, p.y + ny * hw);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Restrained Water-Ink Breathing Micro-Halo (`极克制的水墨呼吸微光环`, ZERO dashed guide circles!)
    const breath = 0.5 + 0.5 * Math.sin(timeSec * 2.35);
    if (!f.lanternHungOnPole) {
      const hookPoleY = poleArchAtU(SCROLL_CONFIG.act4LanternInitialUV.u);
      ctx.save();
      ctx.strokeStyle = '#202222';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(initX, hookPoleY);
      ctx.lineTo(initX, initY - 5);
      ctx.arc(initX - 3, initY - 2, 3.5, 0, Math.PI * 1.15);
      ctx.stroke();

      // Soft ink-and-cinnabar wash breathing aura at the hook
      const haloR = 16 + 4.5 * breath + 4.0 * poleHover;
      const hg = ctx.createRadialGradient(initX, initY + 2, 1.5, initX, initY + 2, haloR);
      const a0 = 0.26 + 0.14 * breath + 0.18 * poleHover;
      hg.addColorStop(0, `rgba(224, 84, 46, ${a0.toFixed(3)})`);
      hg.addColorStop(0.52, `rgba(212, 72, 40, ${(a0 * 0.36).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(212, 72, 40, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(initX, initY + 2, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const lx = f.lanternPx.x;
      const ly = f.lanternPx.y;
      const runnerY = Math.min(ly - 14, poleArchAtU(f.lanternLocalUv.u));

      // Ultra-faint ink wash silk thread hinting the forward sweet-spot resonance (0 dashed lines!)
      if (!f.bridgeConnected || activeDrag || poleHover > 0.05) {
        const resA = f.bridgeConnected ? 0.22 : 0.16 + 0.12 * breath + 0.18 * poleHover;
        const sg = ctx.createRadialGradient(sweetX, sweetY, 1.2, sweetX, sweetY, 17 + 3 * breath);
        sg.addColorStop(0, `rgba(232, 92, 50, ${resA.toFixed(3)})`);
        sg.addColorStop(0.55, `rgba(216, 76, 42, ${(resA * 0.35).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(216, 76, 42, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sweetX, sweetY, 17 + 3 * breath, 0, Math.PI * 2);
        ctx.fill();
      }

      // Volumetric warm lantern mist halo around the hanging Cinnabar Palace Lantern
      const glowR = f.bridgeConnected ? 74 : 58;
      const lg = ctx.createRadialGradient(lx, ly + 4, 3, lx, ly + 4, glowR);
      lg.addColorStop(0, 'rgba(255, 196, 128, 0.34)');
      lg.addColorStop(0.38, 'rgba(238, 102, 54, 0.16)');
      lg.addColorStop(1, 'rgba(228, 84, 44, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly + 4, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Bamboo runner ring & cord
      ctx.save();
      ctx.strokeStyle = '#1E2020';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(lx, runnerY, 3.1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(lx, runnerY + 3);
      ctx.lineTo(lx, ly - 15);
      ctx.stroke();
      ctx.restore();

      const swayTheta = activeDrag
        ? 0.045 * Math.sin(timeSec * 6.8)
        : 0.048 * Math.sin(timeSec * 1.95 + 0.4);
      const lanternBody = drawPendulumCinnabarLantern(ctx, lx, ly - 15, swayTheta, {
        scale: 0.98,
        cordLen: 3.2,
        focalInk: '#1E1D1B',
        glowScale: f.bridgeConnected ? 1.35 : 1.15,
      });

      // Flowing silk cinnabar lantern tassel (`灯笼丝穗微风轻摆`)
      const tasselSway = Math.sin(timeSec * 2.6 + 0.8) * 3.4 + swayTheta * 24;
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 48, 32, 0.88)';
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lanternBody.x, lanternBody.y + 8.5);
      ctx.quadraticCurveTo(
        lanternBody.x + tasselSway * 0.45,
        lanternBody.y + 15.5,
        lanternBody.x + tasselSway,
        lanternBody.y + 22.5
      );
      ctx.stroke();
      ctx.restore();

      // Soft warm touch halo when actively dragging on touch/mouse (solid feathered wash, 0 dashed lines!)
      if (activeDrag || poleHover > 0.15) {
        const ringA = (activeDrag ? 0.34 : 0.18 * poleHover) * (0.85 + 0.15 * breath);
        const tg = ctx.createRadialGradient(lx, ly + 3, 12, lx, ly + 3, 34);
        tg.addColorStop(0, 'rgba(236, 98, 52, 0)');
        tg.addColorStop(0.65, `rgba(236, 98, 52, ${ringA.toFixed(3)})`);
        tg.addColorStop(1, 'rgba(236, 98, 52, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(lx, ly + 3, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Pavilion Interior Bluestone Pedestal Seal (`孤亭内青石印台朱砂终印`)
    const sealX = PILOT_CONFIG.sealPedestalX;
    const sealY = PILOT_CONFIG.sealPedestalY - 12;
    if (!evaluation.isSolved) {
      const size = 18;
      ctx.save();
      ctx.globalAlpha = 0.34 + 0.12 * breath;
      ctx.drawImage(this.assets.sealGhostCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
      ctx.restore();
    } else {
      const pavGlow = ctx.createRadialGradient(sealX - 6, sealY + 4, 2, sealX - 6, sealY + 4, 48);
      pavGlow.addColorStop(0, 'rgba(242, 112, 60, 0.42)');
      pavGlow.addColorStop(0.58, 'rgba(228, 92, 50, 0.16)');
      pavGlow.addColorStop(1, 'rgba(228, 92, 50, 0)');
      ctx.fillStyle = pavGlow;
      ctx.beginPath();
      ctx.arc(sealX - 6, sealY + 4, 48, 0, Math.PI * 2);
      ctx.fill();

      const stampT = clamp((sealProgress - 0.10) / 0.45, 0, 1);
      const scale = 1 + (1 - smoothstep(0, 1, stampT)) * 0.42;
      const size = 22 * scale;
      ctx.save();
      ctx.globalAlpha = 0.96 * smoothstep(0, 0.25, sealProgress + 0.2);
      ctx.drawImage(this.assets.sealStampedCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
      ctx.restore();
    }

    // 5. Drifting Fine Reed-Fluff / Mist Motes (`缓落细芦花/微尘在灯光附近被暖光照亮`)
    if (mode25d) {
      const spanX = 1120;
      const spanY = 360;
      for (const fl of this.reedFluffs) {
        const fx =
          180 +
          ((((fl.x0 - 180 + timeSec * fl.vx) % spanX) + spanX) % spanX) +
          Math.sin(timeSec * 0.92 + fl.phase) * 11;
        const fy =
          280 +
          ((((fl.y0 - 280 + timeSec * fl.vy) % spanY) + spanY) % spanY) +
          Math.cos(timeSec * 0.78 + fl.phase) * 6;
        if (fx >= 1340) continue;

        const dLight = Math.hypot(fx - lightWorld.x, fy - lightWorld.y);
        const warmMix = clamp(1 - dLight / 255, 0, 1);
        const rCol = Math.round(226 + 29 * warmMix);
        const gCol = Math.round(234 - 66 * warmMix);
        const bCol = Math.round(234 - 128 * warmMix);
        const fa = fl.alpha * (0.72 + 0.55 * warmMix) * (0.8 + 0.2 * Math.sin(timeSec * 1.6 + fl.phase));

        ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${fa.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, fl.r * (1 + 0.35 * warmMix), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.propsTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.propsCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  _drawLitLayer({
    mesh,
    colorTex,
    normalTex,
    worldRect,
    cameraX,
    parallax = 1.0,
    microY = 0,
    flipX = 1.0,
    useLighting = false,
    isTraveler = false,
    isMultiply = false,
    opacity = 1.0,
    lightWorld,
    lightIntensity = 1.0,
    windAmp = 0.0,
    windMode = 0,
    timeSec = 0,
  }) {
    const gl = this.gl;
    const prog = this.litProg;
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, colorTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_colorTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, normalTex || this.flatNeutralNormalTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_normalTex'), 1);

    gl.uniform4f(
      gl.getUniformLocation(prog, 'u_worldRect'),
      worldRect[0],
      worldRect[1],
      worldRect[2],
      worldRect[3]
    );
    gl.uniform1f(gl.getUniformLocation(prog, 'u_cameraX'), cameraX);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_parallax'), parallax);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_microY'), microY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_viewSize'), VIEW_W, VIEW_H);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_flipX'), flipX);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_time'), timeSec);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_windAmp'), windAmp);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_windMode'), windMode);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_useLighting'), useLighting ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_isTraveler'), isTraveler ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_isMultiply'), isMultiply ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_opacity'), opacity);
    gl.uniform3f(
      gl.getUniformLocation(prog, 'u_lightWorld'),
      lightWorld.x,
      lightWorld.y,
      lightWorld.z
    );
    gl.uniform1f(gl.getUniformLocation(prog, 'u_lightRadius'), PILOT_CONFIG.lightRadiusPx);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_lightIntensity'), lightIntensity);
    // Nocturnal Southern Song crab-shell ambient + warm Cinnabar palace lantern radiance
    gl.uniform3f(gl.getUniformLocation(prog, 'u_ambientColor'), 0.72, 0.78, 0.82);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_lightColor'), 0.96, 0.41, 0.20);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  _drawAOEllipse({ centerX, centerY, rx, ry, slopeAngle, cameraX, microY, strength }) {
    if (strength <= 0.01) return;
    const gl = this.gl;
    const prog = this.aoProg;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadMesh.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(gl.getUniformLocation(prog, 'u_centerWorld'), centerX, centerY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_radiiPx'), rx, ry);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_slopeAngle'), slopeAngle);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_cameraX'), cameraX);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_microY'), microY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_viewSize'), VIEW_W, VIEW_H);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_strength'), strength);
    gl.drawArrays(gl.TRIANGLES, 0, this.quadMesh.count);
  }

  _drawTravelerZ4({
    travelerPose,
    traveler60fps = true,
    rig60 = null,
    evaluation,
    cameraX,
    microY,
    lightWorld,
    lightIntensity,
    useLighting,
    drawAOShadow,
  }) {
    const gl = this.gl;
    const scale = travelerPose?.scale || evaluation.traveler.scale || 0.88;
    const slopeAngle = evaluation.traveler.slopeAngle || 0;

    // =========================================================================
    // PATH A (Default v2): 60 FPS Hand-Painted Modular Rig + 12x16 Deformable Cloak Mesh + Harmonized Shader
    // =========================================================================
    if (traveler60fps && rig60 && this.travelerPartsTex && rig60.vertexCount > 0) {
      if (drawAOShadow) {
        const baseStr = evaluation.traveler.onRiverBridge ? 0.80 : 0.94;
        const bodyX = travelerPose?.x ?? evaluation.traveler.x;
        const groundY = evaluation.traveler.y;
        const lightShiftX = clamp((bodyX - lightWorld.x) * 0.022, -4.0, 4.0);

        // Soft overarching garment-hem ambient penumbra
        this._drawAOEllipse({
          centerX: bodyX + lightShiftX * 0.45,
          centerY: groundY + 1.1 * scale,
          rx: 13.5 * scale,
          ry: 3.9 * scale,
          slopeAngle,
          cameraX,
          microY,
          strength: baseStr * 0.56,
        });

        // Individual wet-ink boot sole contact cores tracking both IK boots (`0.00px` locked to planted sole!)
        const fb = travelerPose?.footBackWorld;
        const ff = travelerPose?.footFrontWorld;
        if (fb) {
          const wB = Math.exp(-(travelerPose.footLiftBackPx || 0) * 0.34);
          this._drawAOEllipse({
            centerX: fb.x + lightShiftX * 0.25,
            centerY: fb.y + (travelerPose.footLiftBackPx || 0) + 0.65 * scale,
            rx: 6.6 * scale,
            ry: 2.2 * scale,
            slopeAngle,
            cameraX,
            microY,
            strength: baseStr * 0.68 * wB,
          });
        }
        if (ff) {
          const wF = Math.exp(-(travelerPose.footLiftFrontPx || 0) * 0.34);
          this._drawAOEllipse({
            centerX: ff.x + lightShiftX * 0.25,
            centerY: ff.y + (travelerPose.footLiftFrontPx || 0) + 0.65 * scale,
            rx: 6.8 * scale,
            ry: 2.3 * scale,
            slopeAngle,
            cameraX,
            microY,
            strength: baseStr * 0.74 * wF,
          });
        }
      }

      const prog = this.rig60Prog;
      gl.useProgram(prog);

      const vCount = rig60.vertexCount;
      const slice = rig60.vertexBufferData.subarray(0, vCount * RIG60_VERTEX_FLOATS);
      const strideBytes = RIG60_VERTEX_FLOATS * 4;

      gl.bindBuffer(gl.ARRAY_BUFFER, this.rig60Vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, slice);

      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, strideBytes, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, strideBytes, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, strideBytes, 16);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.travelerPartsTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_colorTex'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.travelerPartsNormalTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_normalTex'), 1);

      gl.uniform1f(gl.getUniformLocation(prog, 'u_cameraX'), cameraX);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_microY'), microY);
      gl.uniform2f(gl.getUniformLocation(prog, 'u_viewSize'), VIEW_W, VIEW_H);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_useLighting'), useLighting ? 1.0 : 0.0);
      gl.uniform3f(gl.getUniformLocation(prog, 'u_lightWorld'), lightWorld.x, lightWorld.y, lightWorld.z);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_lightRadius'), PILOT_CONFIG.lightRadiusPx);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_lightIntensity'), lightIntensity);
      gl.uniform3f(gl.getUniformLocation(prog, 'u_ambientColor'), 0.72, 0.78, 0.82);
      gl.uniform3f(gl.getUniformLocation(prog, 'u_lightColor'), 0.96, 0.41, 0.20);

      // Subtle atmospheric crab-shell mist increases gently as traveler crosses the misty river toward West Pavilion
      const westMistT = 1.0 - smoothstep(320.0, 1180.0, evaluation.traveler.x);
      const aerialMist = 0.032 + 0.042 * westMistT;
      gl.uniform1f(gl.getUniformLocation(prog, 'u_aerialMist'), aerialMist);

      gl.drawArrays(gl.TRIANGLES, 0, vCount);

      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
      return;
    }

    // =========================================================================
    // PATH B (`旧 6 帧对照`): Legacy 6-Frame 7.7 FPS Sprite + v1 Unharmonized Shader
    // =========================================================================
    const carrying = evaluation.traveler.hasLantern;
    const frames = this.travelerHelper.getCalibratedFrames(carrying);
    if (!frames || frames.length < 8) return;

    const frameIdx = clamp(travelerPose?.frameIndex0 ?? 0, 0, 7);
    const frame = frames[frameIdx];
    const colorTex = carrying ? this.travelerLanternTex[frameIdx] : this.travelerEmptyTex[frameIdx];
    const normalTex = carrying
      ? this.travelerLanternNormTex[frameIdx]
      : this.travelerEmptyNormTex[frameIdx];
    if (!colorTex || !frame) return;

    const dir = (travelerPose?.facing ?? -1) >= 0 ? 1 : -1;
    const rawX = travelerPose?.x ?? evaluation.traveler.x;
    const drawWorldX = rawX + (travelerPose?.stancePinWorldDX ?? 0);
    const groundY = evaluation.traveler.y;
    const bobY = travelerPose?.bobOffsetY ?? 0;
    const drawWorldY = groundY + bobY;

    if (drawAOShadow) {
      const lightShiftX = clamp((drawWorldX - lightWorld.x) * 0.025, -4.5, 4.5);
      this._drawAOEllipse({
        centerX: drawWorldX + lightShiftX * 0.5,
        centerY: groundY + 1.0 * scale,
        rx: 13.8 * scale,
        ry: 4.2 * scale,
        slopeAngle,
        cameraX,
        microY,
        strength: evaluation.traveler.onRiverBridge ? 0.85 : 1.0,
      });
    }

    const drawScale = REF_PX_TO_WORLD * scale * frame.normScale;
    const w = frame.width * drawScale;
    const h = frame.height * drawScale;
    const topY = drawWorldY - frame.cropAnchorY * drawScale;
    const leftX =
      dir >= 0
        ? drawWorldX - frame.cropAnchorX * drawScale
        : drawWorldX - (frame.width - frame.cropAnchorX) * drawScale;

    this._drawLitLayer({
      mesh: this.quadMesh,
      colorTex,
      normalTex,
      worldRect: [leftX, topY, w, h],
      cameraX,
      parallax: 1.0,
      microY,
      flipX: dir >= 0 ? 1.0 : -1.0,
      useLighting,
      isTraveler: true,
      opacity: 1.0,
      lightWorld,
      lightIntensity,
    });
  }

  _drawWaterMirrorZ2({ cameraX, microY, lightScreen, lightIntensity, lanternActive, timeSec }) {
    const gl = this.gl;
    const prog = this.waterProg;
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadMesh.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.z2WaterMaskTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_waterMaskTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.reflectionFBO.tex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_reflFboTex'), 1);

    gl.uniform2f(gl.getUniformLocation(prog, 'u_stageSize'), STAGE_W, STAGE_H);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_cameraX'), cameraX);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_microY'), microY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_viewSize'), VIEW_W, VIEW_H);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_time'), timeSec);
    gl.uniform3f(
      gl.getUniformLocation(prog, 'u_lightScreen'),
      lightScreen.x,
      lightScreen.y,
      lightScreen.z
    );
    gl.uniform1f(gl.getUniformLocation(prog, 'u_lightIntensity'), lightIntensity);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_lanternActive'), lanternActive ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, this.quadMesh.count);
  }

  /**
   * Compute active 3D Cinnabar Palace Lantern coordinates `(lx, ly, lz)` in `1920 x 756` stage space!
   */
  computeActive3DLight(evaluation, travelerPose, timeSec = 0, traveler60fps = true) {
    const f = evaluation.ferry;
    const flicker = 1.0 + 0.035 * Math.sin(timeSec * 3.6) + 0.018 * Math.cos(timeSec * 7.1);
    if (f.lanternHungOnPole) {
      return {
        x: f.lanternPx.x,
        y: f.lanternPx.y + 4,
        z: PILOT_CONFIG.poleLanternZ,
        intensity: (f.bridgeConnected ? 1.24 : 1.10) * flicker,
      };
    }
    if (traveler60fps && travelerPose?.lanternWorldCenter) {
      return {
        x: travelerPose.lanternWorldCenter.x,
        y: travelerPose.lanternWorldCenter.y,
        z: PILOT_CONFIG.carriedLanternZ,
        intensity: 1.08 * flicker,
      };
    }
    const staff = this.travelerHelper.computeStaffGeometry(travelerPose, true);
    return {
      x: staff.lanternCenter.x,
      y: staff.lanternCenter.y,
      z: PILOT_CONFIG.carriedLanternZ,
      intensity: 1.08 * flicker,
    };
  }

  renderFrame({
    evaluation,
    cameraState,
    travelerPose,
    traveler60fps = true,
    rig60 = null,
    mode25d = true,
    poleHover = 0,
    activeDrag = false,
    sealProgress = 1,
    footRipples = [],
    timeSec = 0,
  }) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const gl = this.gl;

    const cameraX = mode25d ? cameraState.effectiveCameraX : cameraState.baseCameraX;
    const microY = mode25d ? cameraState.microOffsetY : 0;

    // 1. Update dynamic `3.07x` giant stone-arch shadow texture if lantern UV changed
    if (this.archShadowProjector.update(evaluation.ferry)) {
      gl.bindTexture(gl.TEXTURE_2D, this.archShadowTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.archShadowProjector.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    // 2. Compute active 3D Cinnabar Lantern `(lx, ly, lz)` (coupled live to 60 FPS pendulum lantern!) & update Z3 props
    const lightWorld = this.computeActive3DLight(evaluation, travelerPose, timeSec, traveler60fps);
    this.lastLightWorld = lightWorld;
    const lightScreen = {
      x: lightWorld.x - cameraX,
      y: lightWorld.y + microY,
      z: lightWorld.z,
    };

    this._updateDynamicZ3PropsTexture({
      evaluation,
      lightWorld,
      poleHover,
      activeDrag,
      sealProgress,
      footRipples,
      mode25d,
      timeSec,
    });

    // Record exact 6+1 parallax pixel offsets for live telemetry & headless quantitative verification!
    const pCfg = PILOT_CONFIG.parallax;
    this.lastLayerScreenOffsets = mode25d
      ? {
          z0FarSky: -cameraX * pCfg.z0FarSky,
          z1MidMistyShore: -cameraX * pCfg.z1MidMistyShore,
          z2WaterMid: -cameraX * 0.96,
          z3StageBack: -cameraX * pCfg.z3StageBack,
          z4Traveler: -cameraX * pCfg.z4Traveler,
          z5StageFrontOccluder: -cameraX * pCfg.z5StageFrontOccluder,
          z6NearLensBokeh: -cameraX * pCfg.z6NearLensBokeh,
        }
      : {
          z0FarSky: -cameraX,
          z1MidMistyShore: -cameraX,
          z2WaterMid: -cameraX,
          z3StageBack: -cameraX,
          z4Traveler: -cameraX,
          z5StageFrontOccluder: -cameraX,
          z6NearLensBokeh: -cameraX,
        };

    gl.enable(gl.BLEND);
    // Premultiplied alpha blending (`ONE, ONE_MINUS_SRC_ALPHA`) eliminates dark/white alpha fringes completely!
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // =========================================================================
    // PASS 1 (2.5D Only): Offscreen Reflection FBO (`reflectionFBO`, 1344x756)
    // Captures live above-water stage (`Z0` + `Z1` + `Z3` arch shadow & landforms + `Z3` pole/lantern + `Z4` traveler)
    // =========================================================================
    if (mode25d) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflectionFBO.fbo);
      gl.viewport(0, 0, this.reflectionFBO.width, this.reflectionFBO.height);
      gl.clearColor(0.76, 0.81, 0.82, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const cloudDriftX = Math.sin(timeSec * 0.14) * 18.0;
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z0Tex,
        worldRect: [cloudDriftX, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z0FarSky,
        microY,
        lightWorld,
      });
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z1Tex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z1MidMistyShore,
        microY,
        lightWorld,
      });
      if (evaluation.ferry.lanternHungOnPole) {
        this._drawLitLayer({
          mesh: this.quadMesh,
          colorTex: this.archShadowTex,
          worldRect: [0, 0, 1344, 756],
          cameraX,
          parallax: 1.0,
          microY,
          isMultiply: true,
          opacity: 0.92,
          lightWorld,
        });
      }
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z3Tex,
        normalTex: this.z3NormalTex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: 1.0,
        microY,
        useLighting: true,
        lightWorld,
        lightIntensity: lightWorld.intensity,
      });
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.propsTex,
        worldRect: [0, 0, 1344, 756],
        cameraX,
        parallax: 1.0,
        microY,
        lightWorld,
      });
      this._drawTravelerZ4({
        travelerPose,
        traveler60fps,
        rig60,
        evaluation,
        cameraX,
        microY,
        lightWorld,
        lightIntensity: lightWorld.intensity,
        useLighting: true,
        drawAOShadow: false,
      });
    }

    // =========================================================================
    // PASS 2: HiDPI Scene FBO (`sceneFBO`: Full 6+1 Z-Depth Stage vs Flat 2D Baseline)
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
    gl.viewport(0, 0, this.sceneFBO.width, this.sceneFBO.height);
    gl.clearColor(0.76, 0.81, 0.82, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!mode25d) {
      // 「原 2D」 Flat Baseline Mode: 1.00x static single-plane background, unlit traveler pasted on top,
      // ZERO Z5 front-pillar occlusion, ZERO Z6 foreground bokeh, ZERO normal lighting, ZERO FBO water refraction!
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.flat2DBaseTex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: 1.0,
        microY: 0,
        lightWorld,
      });
      if (evaluation.ferry.lanternHungOnPole) {
        this._drawLitLayer({
          mesh: this.quadMesh,
          colorTex: this.archShadowTex,
          worldRect: [0, 0, 1344, 756],
          cameraX,
          parallax: 1.0,
          microY: 0,
          isMultiply: true,
          opacity: 0.85,
          lightWorld,
        });
      }
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.propsTex,
        worldRect: [0, 0, 1344, 756],
        cameraX,
        parallax: 1.0,
        microY: 0,
        lightWorld,
      });
      this._drawTravelerZ4({
        travelerPose,
        traveler60fps,
        rig60,
        evaluation,
        cameraX,
        microY: 0,
        lightWorld,
        lightIntensity: 1.0,
        useLighting: false,
        drawAOShadow: false,
      });
    } else {
      // 「真 2.5D」 Full 6+1 Z-Depth Physical Water-Ink Stage!
      const cloudDriftX = Math.sin(timeSec * 0.14) * 18.0;

      // Z0 (`0.15x`): Crab-shell night sky, distant pale mountains & drifting silk clouds
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z0Tex,
        worldRect: [cloudDriftX, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z0FarSky,
        microY,
        lightWorld,
      });

      // Z1 (`0.42x`): Opposite-shore peaks, misty trees & warm distant fishing-boat sparks
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z1Tex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z1MidMistyShore,
        microY,
        lightWorld,
      });

      // Z2 (`0.92x~1.00x`): Cold River Optical FBO Water-Wave Normal Refraction Mirror
      this._drawWaterMirrorZ2({
        cameraX,
        microY,
        lightScreen,
        lightIntensity: lightWorld.intensity,
        lanternActive: true,
        timeSec,
      });

      // Z3a (`1.00x`): Dynamic `3.07x` Magnified Stone-Arch Shadow Bridge across Cold River
      if (evaluation.ferry.lanternHungOnPole) {
        this._drawLitLayer({
          mesh: this.quadMesh,
          colorTex: this.archShadowTex,
          worldRect: [0, 0, 1344, 756],
          cameraX,
          parallax: 1.0,
          microY,
          isMultiply: true,
          opacity: 0.96,
          lightWorld,
        });
      }

      // Z3b (`1.00x`, behind Traveler): Normal-Lit East Cliff/Stairs, West Islet & Pavilion BACK Half
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.z3Tex,
        normalTex: this.z3NormalTex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z3StageBack,
        microY,
        useLighting: true,
        lightWorld,
        lightIntensity: lightWorld.intensity,
      });

      // Z3c (`1.00x`): Bamboo Suspension Pole, Hanging Cinnabar Lantern, Pavilion Interior Seal & Lit Reed Fluff
      this._drawLitLayer({
        mesh: this.quadMesh,
        colorTex: this.propsTex,
        worldRect: [0, 0, 1344, 756],
        cameraX,
        parallax: 1.0,
        microY,
        lightWorld,
      });

      // Z4 (`1.00x`): Slope-Aligned AO Contact Shadow + Normal & Warm-Rim-Lit 70px Opaque Water-Ink Traveler
      this._drawTravelerZ4({
        travelerPose,
        traveler60fps,
        rig60,
        evaluation,
        cameraX,
        microY,
        lightWorld,
        lightIntensity: lightWorld.intensity,
        useLighting: true,
        drawAOShadow: true,
      });

      // Z5 (`1.00x`, IN FRONT OF Traveler!): Pavilion FRONT Two Pillars, Front Carved Eave & Front Balustrade,
      //     East Stairs Near-Cliff Black Boulders + GPU Wind-Swayed Shoreline Reeds (also 3D Normal-Lit!)
      this._drawLitLayer({
        mesh: this.windMesh,
        colorTex: this.z5Tex,
        normalTex: this.z5NormalTex,
        worldRect: [0, 0, STAGE_W, STAGE_H],
        cameraX,
        parallax: pCfg.z5StageFrontOccluder,
        microY,
        useLighting: true,
        lightWorld,
        lightIntensity: lightWorld.intensity,
        windAmp: 4.8,
        windMode: 1,
        timeSec,
      });

      // Z6 (`1.28x`, Near-Lens Bokeh Foreground): Deep Wet-Ink Hanging Weeping Willow Tips & Wild River Reeds
      //     with Depth-of-Field Bokeh & GPU Vertex Harmonic Wind Sway!
      this._drawLitLayer({
        mesh: this.windMesh,
        colorTex: this.z6Tex,
        worldRect: [0, 0, 2160, STAGE_H],
        cameraX,
        parallax: pCfg.z6NearLensBokeh,
        microY,
        useLighting: false,
        opacity: 0.92,
        lightWorld,
        windAmp: 10.5,
        windMode: 2,
        timeSec,
      });
    }

    // =========================================================================
    // PASS 3: Final Screen Output + Cold-Pressed Raw Xuan Paper Fiber, Capillary Ink-Edge
    //         Pooling & Warm Subsurface Paper Glow Post-Processing!
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const physW = this.glCanvas.width;
    const physH = this.glCanvas.height;

    // Fill letterbox margins (e.g. mobile portrait mode) with warm crab-shell Xuan paper tone
    gl.viewport(0, 0, physW, physH);
    gl.clearColor(0.815, 0.851, 0.855, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    const vpX = Math.round(drawX * this.renderDpr);
    const vpY = Math.round((this.viewHeight - (drawY + drawH)) * this.renderDpr);
    const vpW = Math.max(1, Math.round(drawW * this.renderDpr));
    const vpH = Math.max(1, Math.round(drawH * this.renderDpr));
    gl.viewport(vpX, vpY, vpW, vpH);

    gl.disable(gl.BLEND);
    const post = this.postProg;
    gl.useProgram(post);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadMesh.buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
    gl.uniform1i(gl.getUniformLocation(post, 'u_sceneFboTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.xuanPaperTex);
    gl.uniform1i(gl.getUniformLocation(post, 'u_xuanPaperTex'), 1);

    gl.uniform2f(gl.getUniformLocation(post, 'u_viewSize'), VIEW_W, VIEW_H);
    gl.uniform1f(gl.getUniformLocation(post, 'u_cameraX'), cameraX);
    gl.uniform3f(
      gl.getUniformLocation(post, 'u_lightScreen'),
      lightScreen.x,
      lightScreen.y,
      lightScreen.z
    );
    gl.uniform1f(gl.getUniformLocation(post, 'u_lightIntensity'), lightWorld.intensity);
    gl.uniform1f(gl.getUniformLocation(post, 'u_mode25d'), mode25d ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, this.quadMesh.count);

    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    this.frameTimesMs.push(elapsed);
    if (this.frameTimesMs.length > 120) this.frameTimesMs.shift();
  }

  /**
   * Read an RGBA patch in `1344 x 756` logical stage-screen coordinates directly from `sceneFBO` or default framebuffer,
   * enabling deterministic headless pixel verification of normal lighting, pavilion front-pillar occlusion & water refraction!
   */
  sampleScreenRectStats(screenX, screenY, width, height) {
    const gl = this.gl;
    const fbo = this.sceneFBO;
    const scaleX = fbo.width / VIEW_W;
    const scaleY = fbo.height / VIEW_H;
    const px = clamp(Math.round(screenX * scaleX), 0, fbo.width - 2);
    const pw = clamp(Math.round(width * scaleX), 1, fbo.width - px);
    const ph = clamp(Math.round(height * scaleY), 1, fbo.height - 1);
    const py = clamp(Math.round((VIEW_H - (screenY + height)) * scaleY), 0, fbo.height - ph);

    const buf = new Uint8Array(pw * ph * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fbo);
    gl.readPixels(px, py, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let lumSum = 0;
    let warmPixels = 0;
    const count = pw * ph;
    for (let i = 0; i < buf.length; i += 4) {
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      rSum += r;
      gSum += g;
      bSum += b;
      lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
      if (r > b + 12 && r > g + 6) warmPixels++;
    }
    return {
      meanR: rSum / count,
      meanG: gSum / count,
      meanB: bSum / count,
      meanLum: lumSum / count,
      warmRatio: warmPixels / count,
      sampleCount: count,
    };
  }

  /**
   * Detailed dark-ink & warm-chroma percentile audit on `sceneFBO` for Person-in-Painting harmony verification.
   */
  sampleScreenRectHarmonyStats(screenX, screenY, width, height) {
    const gl = this.gl;
    const fbo = this.sceneFBO;
    const scaleX = fbo.width / VIEW_W;
    const scaleY = fbo.height / VIEW_H;
    const px = clamp(Math.round(screenX * scaleX), 0, fbo.width - 2);
    const pw = clamp(Math.round(width * scaleX), 1, fbo.width - px);
    const ph = clamp(Math.round(height * scaleY), 1, fbo.height - 1);
    const py = clamp(Math.round((VIEW_H - (screenY + height)) * scaleY), 0, fbo.height - ph);

    const buf = new Uint8Array(pw * ph * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fbo);
    gl.readPixels(px, py, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const pixels = [];
    let warmExcessSum = 0;
    let maxWarmChroma = 0;
    let orangePixels = 0;
    const count = pw * ph;

    for (let i = 0; i < buf.length; i += 4) {
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const warmChroma = r - b;
      pixels.push({ r, g, b, lum, warmChroma });
      if (warmChroma > 0) warmExcessSum += warmChroma;
      if (warmChroma > maxWarmChroma) maxWarmChroma = warmChroma;
      if (warmChroma > 24 && r > g + 10) orangePixels++;
    }

    pixels.sort((a, b) => a.lum - b.lum);
    // Darkest 2%..14% ink stroke band (captures true dark outline & deep sumi strokes, excluding outlier 1px noise)
    const i0 = Math.floor(count * 0.02);
    const i1 = Math.max(i0 + 1, Math.floor(count * 0.14));
    let dr = 0;
    let dg = 0;
    let db = 0;
    let dl = 0;
    const nDark = i1 - i0;
    for (let i = i0; i < i1; i++) {
      dr += pixels[i].r;
      dg += pixels[i].g;
      db += pixels[i].b;
      dl += pixels[i].lum;
    }

    return {
      darkBandRgb: [
        Number((dr / nDark).toFixed(2)),
        Number((dg / nDark).toFixed(2)),
        Number((db / nDark).toFixed(2)),
      ],
      darkBandLum: Number((dl / nDark).toFixed(2)),
      darkBandCoolBiasBR: Number(((db - dr) / nDark).toFixed(2)),
      minLum: Number(pixels[0].lum.toFixed(2)),
      meanWarmExcessRB: Number((warmExcessSum / count).toFixed(3)),
      maxWarmChromaRB: Number(maxWarmChroma.toFixed(2)),
      orangePixelRatio: Number((orangePixels / count).toFixed(4)),
      sampleCount: count,
    };
  }

  /**
   * Quantitatively measure the exact percentage of the Traveler's opaque silhouette pixels at the current pose
   * that are genuinely occluded in front by `Z5` (`Pavilion front pillars/eave/balustrade` or `East Bank near-cliff rocks`)!
   */
  measureTravelerOcclusionByZ5(evaluation, travelerPose, { traveler60fps = false, rig60 = null } = {}) {
    if (traveler60fps && rig60 && rig60.vertexCount > 0 && this.assets.travelerPartsCanvas) {
      const bounds = travelerPose?.worldBounds || {
        leftX: evaluation.traveler.x - 40,
        topY: evaluation.traveler.y - 75,
        rightX: evaluation.traveler.x + 40,
        bottomY: evaluation.traveler.y + 4,
      };
      const leftX = clamp(Math.floor(bounds.leftX) - 2, 0, STAGE_W - 2);
      const topY = clamp(Math.floor(bounds.topY) - 2, 0, STAGE_H - 2);
      const w = clamp(Math.ceil(bounds.rightX - leftX) + 4, 2, STAGE_W - leftX);
      const h = clamp(Math.ceil(bounds.bottomY - topY) + 4, 2, STAGE_H - topY);

      if (!this._occAtlasData) {
        const pC = this.assets.travelerPartsCanvas;
        this._occAtlasW = pC.width;
        this._occAtlasH = pC.height;
        this._occAtlasData = pC.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, pC.width, pC.height).data;
      }

      const mask = new Uint8Array(w * h);
      const verts = rig60.vertexBufferData;
      const triCount = Math.floor(rig60.vertexCount / 3);
      const atlasW = this._occAtlasW;
      const atlasH = this._occAtlasH;
      const atlasD = this._occAtlasData;

      for (let t = 0; t < triCount; t++) {
        const b0 = t * 3 * RIG60_VERTEX_FLOATS;
        const b1 = b0 + RIG60_VERTEX_FLOATS;
        const b2 = b1 + RIG60_VERTEX_FLOATS;
        const partA = verts[b0 + 4];
        if (partA < 0.35) continue;

        const x0 = verts[b0] - leftX;
        const y0 = verts[b0 + 1] - topY;
        const u0 = verts[b0 + 2];
        const v0 = verts[b0 + 3];

        const x1 = verts[b1] - leftX;
        const y1 = verts[b1 + 1] - topY;
        const u1 = verts[b1 + 2];
        const v1 = verts[b1 + 3];

        const x2 = verts[b2] - leftX;
        const y2 = verts[b2 + 1] - topY;
        const u2 = verts[b2 + 2];
        const v2 = verts[b2 + 3];

        const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
        const maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
        const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
        const maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
        const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
        if (Math.abs(denom) < 1e-4) continue;
        const invD = 1.0 / denom;

        for (let py = minY; py <= maxY; py++) {
          const cy = py + 0.5;
          for (let px = minX; px <= maxX; px++) {
            if (mask[py * w + px]) continue;
            const cx = px + 0.5;
            const w0 = ((y1 - y2) * (cx - x2) + (x2 - x1) * (cy - y2)) * invD;
            const w1 = ((y2 - y0) * (cx - x2) + (x0 - x2) * (cy - y2)) * invD;
            const w2 = 1.0 - w0 - w1;
            if (w0 >= -1e-3 && w1 >= -1e-3 && w2 >= -1e-3) {
              const tu = clamp(Math.round((w0 * u0 + w1 * u1 + w2 * u2) * (atlasW - 1)), 0, atlasW - 1);
              const tv = clamp(Math.round((w0 * v0 + w1 * v1 + w2 * v2) * (atlasH - 1)), 0, atlasH - 1);
              if (atlasD[(tv * atlasW + tu) * 4 + 3] * partA >= 140) {
                mask[py * w + px] = 1;
              }
            }
          }
        }
      }

      const z5Ctx = this.assets.z5ForegroundOccluderCanvas.getContext('2d');
      const z5Data = z5Ctx.getImageData(leftX, topY, w, h).data;
      let totalTravelerPixels = 0;
      let occludedPixels = 0;
      for (let i = 0; i < w * h; i++) {
        if (mask[i]) {
          totalTravelerPixels++;
          if (z5Data[i * 4 + 3] >= 110) occludedPixels++;
        }
      }
      return {
        worldBox: { leftX, topY, w, h },
        totalTravelerPixels,
        occludedPixels,
        occlusionRatio: totalTravelerPixels > 0 ? occludedPixels / totalTravelerPixels : 0,
      };
    }

    const carrying = evaluation.traveler.hasLantern;
    const frames = this.travelerHelper.getCalibratedFrames(carrying);
    if (!frames) return { occludedPixels: 0, totalTravelerPixels: 0, occlusionRatio: 0 };

    const frameIdx = clamp(travelerPose?.frameIndex0 ?? 0, 0, 7);
    const frame = frames[frameIdx];
    const scale = travelerPose?.scale || evaluation.traveler.scale || 0.76;
    const dir = (travelerPose?.facing ?? -1) >= 0 ? 1 : -1;
    const drawWorldX = (travelerPose?.x ?? evaluation.traveler.x) + (travelerPose?.stancePinWorldDX ?? 0);
    const drawWorldY = evaluation.traveler.y + (travelerPose?.bobOffsetY ?? 0);

    const drawScale = REF_PX_TO_WORLD * scale * frame.normScale;
    const w = Math.max(1, Math.round(frame.width * drawScale));
    const h = Math.max(1, Math.round(frame.height * drawScale));
    const leftX = Math.round(
      dir >= 0
        ? drawWorldX - frame.cropAnchorX * drawScale
        : drawWorldX - (frame.width - frame.cropAnchorX) * drawScale
    );
    const topY = Math.round(drawWorldY - frame.cropAnchorY * drawScale);

    const tmpT = document.createElement('canvas');
    tmpT.width = w;
    tmpT.height = h;
    const tCtx = tmpT.getContext('2d');
    tCtx.save();
    if (dir < 0) {
      tCtx.translate(w, 0);
      tCtx.scale(-1, 1);
    }
    tCtx.drawImage(frame.canvas, 0, 0, w, h);
    tCtx.restore();
    const tData = tCtx.getImageData(0, 0, w, h).data;

    const z5Ctx = this.assets.z5ForegroundOccluderCanvas.getContext('2d');
    const sx = clamp(leftX, 0, STAGE_W - 1);
    const sy = clamp(topY, 0, STAGE_H - 1);
    const sw = clamp(w, 1, STAGE_W - sx);
    const sh = clamp(h, 1, STAGE_H - sy);
    const z5Data = z5Ctx.getImageData(sx, sy, sw, sh).data;

    let totalTravelerPixels = 0;
    let occludedPixels = 0;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const ti = ((y + (sy - topY)) * w + (x + (sx - leftX))) * 4;
        const zi = (y * sw + x) * 4;
        if (tData[ti + 3] >= 140) {
          totalTravelerPixels++;
          if (z5Data[zi + 3] >= 110) {
            occludedPixels++;
          }
        }
      }
    }

    return {
      worldBox: { leftX, topY, w, h },
      totalTravelerPixels,
      occludedPixels,
      occlusionRatio: totalTravelerPixels > 0 ? occludedPixels / totalTravelerPixels : 0,
    };
  }

  getDiagnostics() {
    const avgFrameMs =
      this.frameTimesMs.length > 0
        ? this.frameTimesMs.reduce((a, b) => a + b, 0) / this.frameTimesMs.length
        : 0;
    return {
      webglVersion: this.webglVersion,
      glError: this.gl.getError(),
      shaderLogs: [...this.shaderLogs],
      canvasSize: [this.glCanvas.width, this.glCanvas.height],
      sceneFboSize: [this.sceneFBO.width, this.sceneFBO.height],
      reflFboSize: [this.reflectionFBO.width, this.reflectionFBO.height],
      renderDpr: this.renderDpr,
      avgFrameMs: Number(avgFrameMs.toFixed(3)),
      layerScreenOffsets: { ...this.lastLayerScreenOffsets },
      lightWorld: { ...this.lastLightWorld },
    };
  }
}
