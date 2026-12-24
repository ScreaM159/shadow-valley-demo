// Song-Yuan Hand-Painted Water-Ink 3D Custom Shaders & Procedural Cunfa (`皴法`) Texture Suite
// (`src/threejs/inkMaterials.mjs`)
//
// Eliminates "plastic smooth 3D" completely: every 3D geometry in the Three.js scene uses custom GLSL
// sumi-wash 5-tone lighting, dry-brush silhouette edge pooling (`狼毫飞白墨骨`), procedural axe-cut rock /
// woven-bamboo / pine-soot wood brushwork textures, Southern Song crab-shell aerial mist, and real-time
// 3D Cinnabar Palace Lantern illumination.

import * as THREE from 'three';
import { clamp, smoothstep } from '../logic/ik2d.mjs';

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash2D(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function tileNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(x0, y0, period, seed);
  const n10 = hash2D(x0 + 1, y0, period, seed);
  const n01 = hash2D(x0, y0 + 1, period, seed);
  const n11 = hash2D(x0 + 1, y0 + 1, period, seed);
  return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
}

function makeCanvasTex(canvas, { repeat = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

/**
 * 1. Southern Song Ma Yuan / Xia Gui Axe-Cut Rock & Moist Bluestone Brush Texture (`大斧劈皴岩壁与青石贴图`)
 */
function buildAxeCutRockTexture(size = 512) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');

  // Base warm-cool crab-shell bluestone sumi wash
  ctx.fillStyle = '#6B777A';
  ctx.fillRect(0, 0, size, size);

  // Layered wet ink clouds
  for (let i = 0; i < 48; i++) {
    const cx = hash2D(i, 3, 256, 1.7) * size;
    const cy = hash2D(i, 9, 256, 3.1) * size;
    const r = 45 + hash2D(i, 15, 256, 5.3) * 110;
    const dark = i % 2 === 0;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, dark ? 'rgba(34, 41, 43, 0.34)' : 'rgba(154, 168, 170, 0.26)');
    g.addColorStop(1, 'rgba(80, 90, 92, 0)');
    ctx.fillStyle = g;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Diagonal Southern Song *Fupicun* (`斧劈皴`) dry-brush strokes
  for (let s = 0; s < 210; s++) {
    const x0 = hash2D(s, 21, 512, 7.9) * size;
    const y0 = hash2D(s, 33, 512, 11.2) * size;
    const ang = -0.52 + (hash2D(s, 41, 512, 13.7) - 0.5) * 0.28;
    const len = 28 + hash2D(s, 49, 512, 17.1) * 86;
    const w = 1.4 + hash2D(s, 57, 512, 19.4) * 5.2;
    const alpha = 0.14 + hash2D(s, 63, 512, 23.8) * 0.32;
    const lum = Math.round(24 + hash2D(s, 71, 512, 29.1) * 26);

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(x0 + ox, y0 + oy);
        ctx.rotate(ang);
        ctx.strokeStyle = `rgba(${lum}, ${lum + 5}, ${lum + 7}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = w;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, (hash2D(s, 79, 512, 31.3) - 0.5) * 5);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return makeCanvasTex(c);
}

/**
 * 2. Weathered Woven-Bamboo Wupeng Canopy Texture (`破旧竹编乌篷人字篾纹贴图`)
 */
function buildWupengBambooWeaveTexture(size = 512) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const strips = 28; // Herringbone woven bamboo splints across tile
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const su = u * strips;
      const sv = v * strips;
      const iu = Math.floor(su);
      const iv = Math.floor(sv);
      const fu = su - iu;
      const fv = sv - iv;

      // 2x2 twill herringbone bamboo splint weave (`人字篾编`)
      const over = ((iu + iv) % 4) < 2;
      const profile = over
        ? Math.sin(Math.PI * clamp(fu, 0.03, 0.97)) * (0.82 + 0.18 * Math.sin(Math.PI * fv))
        : Math.sin(Math.PI * clamp(fv, 0.03, 0.97)) * (0.76 + 0.24 * Math.sin(Math.PI * fu));

      // Fine longitudinal bamboo fiber striations + weathered soot/tung-oil sumi patina
      const fiber = over
        ? tileNoise(u * 2.0, v * 16.0, 64, 4.1)
        : tileNoise(u * 16.0, v * 2.0, 64, 8.3);
      const weatherPatch = tileNoise(u, v, 8, 12.7) * 0.65 + tileNoise(u, v, 16, 15.9) * 0.35;

      // Aged Wupeng charcoal-bamboo palette (`宿墨乌竹色`, matching Song painting dark ink ~30..78)
      const baseLum = 28 + profile * 34 + (fiber - 0.5) * 12 + (weatherPatch - 0.45) * 24;
      const crevice = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.075 ? 0.68 : 1.0;
      const r = clamp((baseLum + 5) * crevice, 18, 108);
      const g = clamp((baseLum + 4) * crevice, 20, 106);
      const b = clamp((baseLum + 1) * crevice, 20, 98);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(r);
      d[idx + 1] = Math.round(g);
      d[idx + 2] = Math.round(b);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeCanvasTex(c);
}

/**
 * 3. Aged Pine-Soot Boat Timber & Ancient Pavilion Wood/Tile Texture (`松烟炭青老船木与孤亭木瓦贴图`)
 */
function buildPineSootWoodTexture(size = 512) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain =
        tileNoise(u * 1.5, v * 14.0, 32, 2.2) * 0.55 +
        tileNoise(u * 3.0, v * 36.0, 64, 5.7) * 0.45;
      const plankSeam = Math.abs(((v * 6) % 1) - 0.5) > 0.465 ? 0.72 : 1.0;
      const patina = tileNoise(u, v, 8, 9.4);

      // Calibrated to match the West Pavilion & 60FPS Traveler pine-soot dark ink bracket (`rgb ~ 34..68`)!
      const lum = (33 + grain * 26 + patina * 14) * plankSeam;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(clamp(lum + 1.5, 22, 92));
      d[idx + 1] = Math.round(clamp(lum + 3.5, 25, 96));
      d[idx + 2] = Math.round(clamp(lum + 3.0, 25, 95));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeCanvasTex(c);
}

export function createSharedInkUniforms() {
  return {
    u_time: { value: 0.0 },
    u_lanternPos: { value: new THREE.Vector3(5.3, 2.8, 2.18) },
    u_lanternColor: { value: new THREE.Color(0.96, 0.39, 0.19) },
    u_lanternIntensity: { value: 1.08 },
    u_lanternRadius: { value: 10.5 },
    u_lanternActive: { value: 1.0 },
    u_crabSkyColor: { value: new THREE.Color(0.800, 0.839, 0.839) }, // `#CCD6D6` Southern Song crab-shell Xuan mist
    u_zenithDir: { value: new THREE.Vector3(-0.24, 0.88, 0.39).normalize() },
    u_boatCanopyCenter: { value: new THREE.Vector3(3.62, 0.84, 1.40) },
  };
}

export function buildInkTextureSuite() {
  return {
    rockTex: buildAxeCutRockTexture(512),
    bambooWeaveTex: buildWupengBambooWeaveTexture(512),
    pineWoodTex: buildPineSootWoodTexture(512),
  };
}

// ============================================================================
// Custom GLSL 3D Song-Yuan Water-Ink Surface Material (`createSongInkSurfaceMaterial`)
// ============================================================================

const SONG_SURFACE_VS = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SONG_SURFACE_FS = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  uniform sampler2D u_brushTex;
  uniform vec2 u_texScale;
  uniform float u_triplanarWeight;
  uniform vec3 u_baseTint;
  uniform float u_inkContrast;
  uniform float u_wetSpecular;
  uniform float u_rimInkStrength;
  uniform float u_warmReceive;
  uniform float u_mistFloorFade;
  uniform float u_emissiveWarm;

  uniform float u_time;
  uniform vec3 u_lanternPos;
  uniform vec3 u_lanternColor;
  uniform float u_lanternIntensity;
  uniform float u_lanternRadius;
  uniform vec3 u_crabSkyColor;
  uniform vec3 u_zenithDir;
  uniform vec3 u_boatCanopyCenter;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Blend mesh UV with world-space triplanar Fupicun brushwork so cliffs & boulders have 0 UV stretch!
    vec3 uvTex = texture2D(u_brushTex, vUv * u_texScale).rgb;
    vec3 triZ = texture2D(u_brushTex, vWorldPos.xy * 0.42).rgb;
    vec3 triX = texture2D(u_brushTex, vWorldPos.zy * 0.42).rgb;
    vec3 triY = texture2D(u_brushTex, vWorldPos.xz * 0.36).rgb;
    vec3 triW = abs(N);
    triW = triW / max(triW.x + triW.y + triW.z, 1e-4);
    vec3 triTex = triX * triW.x + triY * triW.y + triZ * triW.z;
    vec3 brushRgb = mix(uvTex, triTex, u_triplanarWeight);

    // Shape raw brushwork luminance through soft sumi ink contrast
    float brushLum = dot(brushRgb, vec3(0.299, 0.587, 0.114));
    vec3 baseInk = mix(u_baseTint * 0.62, u_baseTint * 1.24, pow(clamp(brushLum * 1.45, 0.0, 1.0), u_inkContrast));

    // 1. Five-Tone Sumi Wash Zenith Shading (five ink tones, zero plastic Lambert shading)
    float skyNdotL = dot(N, u_zenithDir) * 0.5 + 0.5;
    float steppedWash = mix(
      skyNdotL,
      smoothstep(0.18, 0.42, skyNdotL) * 0.45 + smoothstep(0.48, 0.78, skyNdotL) * 0.55,
      0.58
    );
    vec3 ambientInk = baseInk * mix(vec3(0.54, 0.59, 0.61), vec3(1.06, 1.09, 1.09), steppedWash);

    // 2. Real-Time 3D Cinnabar Palace Lantern Point-Light Illumination + Soft Boat Occlusion Cone
    vec3 toLight = u_lanternPos - vWorldPos;
    float distL = length(toLight);
    vec3 L = toLight / max(distL, 1e-4);
    float normD = distL / max(1.5, u_lanternRadius);
    float rangeFade = 1.0 - smoothstep(0.58, 1.35, normD);
    float atten = (1.0 / (1.0 + 3.1 * normD * normD)) * rangeFade * u_lanternIntensity;

    // Soft analytical occlusion behind the Wupeng canopy so rocks behind the hood sit naturally in shadow
    vec3 lightToBoat = u_boatCanopyCenter - u_lanternPos;
    float dLB = length(lightToBoat);
    float projT = dot(vWorldPos - u_lanternPos, lightToBoat / max(dLB, 1e-3));
    float shadowKeep = 1.0;
    if (projT > dLB + 0.25) {
      vec3 closestOnAxis = u_lanternPos + (lightToBoat / max(dLB, 1e-3)) * projT;
      float coneR = 0.72 * (projT / max(dLB, 0.4));
      float offAxis = length((vWorldPos - closestOnAxis) * vec3(0.52, 1.15, 0.9));
      shadowKeep = mix(0.28, 1.0, smoothstep(coneR * 0.65, coneR * 1.18, offAxis));
    }

    float NdotL = max(dot(N, L), 0.0);
    float wrapWarm = clamp((dot(N, L) + 0.14) / 1.14, 0.0, 1.0);
    vec3 warmDiffuse =
      u_lanternColor * (0.28 * wrapWarm + 0.72 * NdotL) * atten * shadowKeep * u_warmReceive * (0.36 + 0.64 * brushLum);

    // Post-rain moist bluestone & wet boat-plank micro-specular
    vec3 H = normalize(L + V);
    float upwardMask = clamp(N.y * 0.75 + 0.35, 0.0, 1.0);
    float spec = pow(max(dot(N, H), 0.0), 26.0) * u_wetSpecular * upwardMask * atten * shadowKeep;
    vec3 warmSpec = vec3(0.98, 0.68, 0.44) * spec * 0.46;

    vec3 color = ambientInk + warmDiffuse + warmSpec;

    // 3. Dry-Brush Calligraphy Silhouette Outline & Warm Cinnabar Rim
    float fresnel = 1.0 - abs(dot(N, V));
    float bristle = 0.55 + 0.45 * brushLum;
    float inkOutline = smoothstep(0.50, 0.92, fresnel * bristle) * u_rimInkStrength;
    color = mix(color, color * vec3(0.46, 0.50, 0.52), inkOutline);

    float warmRim = pow(clamp(fresnel, 0.0, 1.0), 2.2) * pow(max(dot(N, L), 0.0), 1.4) * atten * shadowKeep * u_warmReceive;
    color += u_lanternColor * warmRim * 0.34;

    // Optional warm glowing silk lantern core emission
    if (u_emissiveWarm > 0.001) {
      color = mix(color, vec3(0.99, 0.54, 0.24) * (0.95 + 0.15 * brushLum), clamp(u_emissiveWarm, 0.0, 1.0));
    }

    // 4. Southern Song Crab-Shell Aerial Perspective & Waterline Mist (anchored to painting -Z depth so portrait zoom stays rich!)
    float depthFog = smoothstep(3.5, 38.0, -vWorldPos.z) * 0.78;
    float farCamFog = smoothstep(34.0, 95.0, length(cameraPosition - vWorldPos)) * 0.22;
    float lowMist = (1.0 - smoothstep(-0.08, 0.52, vWorldPos.y)) * u_mistFloorFade * 0.24;
    float totalMist = clamp(depthFog + farCamFog + lowMist, 0.0, 0.88);
    color = mix(color, u_crabSkyColor, totalMist);

    // Filmic soft highlight roll-off preserves warm Xuan/Cinnabar richness
    color = color / (vec3(1.0) + max(vec3(0.0), color - vec3(0.72)) * 0.62);

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export function createSongInkSurfaceMaterial(sharedUniforms, brushTex, opts = {}) {
  const {
    texScale = [2.0, 2.0],
    triplanarWeight = 0.55,
    baseTint = [0.42, 0.47, 0.49],
    inkContrast = 1.15,
    wetSpecular = 0.48,
    rimInkStrength = 0.48,
    warmReceive = 0.82,
    mistFloorFade = 0.45,
    emissiveWarm = 0.0,
    side = THREE.FrontSide,
  } = opts;

  return new THREE.ShaderMaterial({
    vertexShader: SONG_SURFACE_VS,
    fragmentShader: SONG_SURFACE_FS,
    side,
    uniforms: {
      ...sharedUniforms,
      u_brushTex: { value: brushTex },
      u_texScale: { value: new THREE.Vector2(texScale[0], texScale[1]) },
      u_triplanarWeight: { value: triplanarWeight },
      u_baseTint: { value: new THREE.Color(baseTint[0], baseTint[1], baseTint[2]) },
      u_inkContrast: { value: inkContrast },
      u_wetSpecular: { value: wetSpecular },
      u_rimInkStrength: { value: rimInkStrength },
      u_warmReceive: { value: warmReceive },
      u_mistFloorFade: { value: mistFloorFade },
      u_emissiveWarm: { value: emissiveWarm },
    },
  });
}

// ============================================================================
// True 3D Boat-Canopy Shadow Bridge Material (`一篷化虹桥 · 近焦远淡 + 踏影凝墨`)
// ============================================================================

const BOAT_SHADOW_BRIDGE_VS = /* glsl */ `
  attribute vec3 a_bridgeMeta; // x = nearToFarT [0..1], y = crossV [-1..+1], z = role (0 = 3D arch deck, 1 = vertical mist curtain)

  varying vec3 vWorldPos;
  varying vec3 vMeta;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vMeta = a_bridgeMeta;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BOAT_SHADOW_BRIDGE_FS = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying vec3 vMeta;
  varying vec2 vUv;

  uniform sampler2D u_bambooTex;
  uniform float u_time;
  uniform float u_bridgeOpacity;
  uniform float u_onBridgeBlend;
  uniform vec3 u_footLeft3D;
  uniform vec3 u_footRight3D;
  uniform vec4 u_footRipples[6]; // xyz = 3D footstep point, w = ageSec (< 0 inactive)
  uniform vec3 u_crabSkyColor;

  void main() {
    if (u_bridgeOpacity <= 0.005) discard;

    float nearToFarT = clamp(vMeta.x, 0.0, 1.0); // 0 = near East Wupeng skiff, 1 = far West Islet
    float crossV = vMeta.y;                       // [-1..+1] across deck width, or [0..1] down mist veil
    float isMistCurtain = vMeta.z;

    // Sample projected woven-bamboo canopy ribs & weave pattern
    vec3 weaveSample = texture2D(u_bambooTex, vec2(nearToFarT * 5.5, crossV * 1.4 + 0.5)).rgb;
    float weaveLum = dot(weaveSample, vec3(0.299, 0.587, 0.114));
    // 7 projected curved bamboo canopy ribs — crisp near boat, softly diffused far across river!
    float ribWave = 0.5 + 0.5 * cos(nearToFarT * 3.14159265 * 14.0);
    float ribSharpness = mix(0.32, 0.06, nearToFarT);
    float ribBoost = smoothstep(0.62, 0.96, ribWave) * ribSharpness;

    // Physical Penumbra + Chinese Painting Near-Focal, Far-Dilute
    float penumbraSoft = mix(0.14, 0.44, nearToFarT);
    float baseDensity = mix(0.84, 0.52, pow(nearToFarT, 0.88)) + ribBoost + (0.5 - weaveLum) * mix(0.18, 0.05, nearToFarT);

    float alpha = 0.0;
    float edgeWaterline = 0.0;

    if (isMistCurtain < 0.5) {
      // 3D Walkable Ink-Arch Ribbon Deck (0.84m wide curved sumi arch deck)
      float absEdge = abs(crossV);
      float deckMask = 1.0 - smoothstep(1.0 - penumbraSoft, 1.0, absEdge);
      // Capillary wet-Xuan edge pooling right along the arch rim!
      edgeWaterline = smoothstep(0.55, 0.84, absEdge) * (1.0 - smoothstep(0.86, 0.99, absEdge));
      alpha = clamp((baseDensity + edgeWaterline * 0.22) * deckMask, 0.0, 0.94);
    } else {
      // Vertical Cold-River Night-Mist Curtain under the Arch Spine
      float topSpine = 1.0 - smoothstep(0.0, 0.22, crossV);
      float mistDrop = (1.0 - smoothstep(0.08, 0.98, crossV)) * (0.52 + 0.14 * sin(vWorldPos.x * 1.4 - u_time * 0.85));
      float waterFade = smoothstep(0.02, 0.30, vWorldPos.y);
      alpha = clamp(baseDensity * (topSpine * 0.56 + mistDrop * 0.46) * waterFade, 0.0, 0.78);
    }

    // Fade abutment ends gently into East Pier (+4.15m) & West Islet (-4.75m) rock faces
    float endFade = smoothstep(-5.25, -4.35, vWorldPos.x) * (1.0 - smoothstep(4.02, 4.38, vWorldPos.x));
    alpha *= mix(0.55, 1.0, endFade);

    // =========================================================================
    // Step-on-Shadow Ink Condensation within ~0.90m of traveler's boots!
    // =========================================================================
    float dLeft = length(vWorldPos - u_footLeft3D);
    float dRight = length(vWorldPos - u_footRight3D);
    float dBoot = min(dLeft, dRight);

    // ~0.90m radius soft sumi condensation cradle under the traveler's boots
    float condenseEnv = exp(-(dBoot * dBoot) / (0.52 * 0.52)) * (1.0 - smoothstep(0.65, 0.96, dBoot)) * u_onBridgeBlend;

    // Delicate concentric wet-ink capillary micro-ripples expanding from each footstep!
    float rippleInk = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 rp = u_footRipples[i];
      if (rp.w >= 0.0 && rp.w < 1.65) {
        float age = rp.w;
        float distR = length(vWorldPos - rp.xyz);
        float ringRadius = 0.10 + age * 0.52; // expands smoothly to ~0.95m!
        float ringBand = exp(-pow((distR - ringRadius) / 0.055, 2.0));
        float ringLife = (1.0 - age / 1.65);
        rippleInk += ringBand * ringLife * ringLife * 0.24;
      }
    }

    alpha = clamp(alpha + condenseEnv * 0.30 + rippleInk * (1.0 - 0.5 * isMistCurtain), 0.0, 0.96);
    alpha *= u_bridgeOpacity;

    if (alpha <= 0.008) discard;

    // Pine-soot ink color: deep focal sumi near East boat & under boots -> misty blue-charcoal wash near West shore
    vec3 focalSumi = vec3(0.090, 0.110, 0.118); // ~rgb(23, 28, 30) focal pine-soot ink
    vec3 diluteWash = vec3(0.205, 0.245, 0.258); // ~rgb(52, 62, 66) misty river wash
    vec3 inkRgb = mix(focalSumi, diluteWash, nearToFarT * 0.82);
    inkRgb = mix(inkRgb, focalSumi * 0.84, clamp(condenseEnv * 0.85 + edgeWaterline * 0.35 + rippleInk, 0.0, 1.0));

    // Blend subtle crab-shell river mist at distance
    float camDist = length(cameraPosition - vWorldPos);
    inkRgb = mix(inkRgb, u_crabSkyColor * 0.45, smoothstep(18.0, 48.0, camDist) * 0.35);

    gl_FragColor = vec4(inkRgb, alpha);
  }
`;

export function createBoatShadowBridgeMaterial(sharedUniforms, bambooTex) {
  const emptyRipples = [];
  for (let i = 0; i < 6; i++) {
    emptyRipples.push(new THREE.Vector4(0, -10, 0, -1));
  }
  return new THREE.ShaderMaterial({
    vertexShader: BOAT_SHADOW_BRIDGE_VS,
    fragmentShader: BOAT_SHADOW_BRIDGE_FS,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      u_time: sharedUniforms.u_time,
      u_crabSkyColor: sharedUniforms.u_crabSkyColor,
      u_bambooTex: { value: bambooTex },
      u_bridgeOpacity: { value: 0.0 },
      u_onBridgeBlend: { value: 0.0 },
      u_footLeft3D: { value: new THREE.Vector3(0, -10, 0) },
      u_footRight3D: { value: new THREE.Vector3(0, -10, 0) },
      u_footRipples: { value: emptyRipples },
    },
  });
}

// ============================================================================
// Cold-River Planar Reflection + Dual-Layer Wave Normal Refraction Water Shader
// ============================================================================

const COLD_RIVER_WATER_VS = /* glsl */ `
  uniform mat4 u_reflTextureMatrix;
  varying vec3 vWorldPos;
  varying vec4 vReflCoord;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflCoord = u_reflTextureMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const COLD_RIVER_WATER_FS = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying vec4 vReflCoord;

  uniform sampler2D u_reflTex;
  uniform float u_time;
  uniform vec3 u_lanternPos;
  uniform vec3 u_lanternColor;
  uniform float u_lanternIntensity;
  uniform vec3 u_crabSkyColor;
  uniform float u_waterShadowActive;
  uniform vec4 u_waterShadowBounds; // (minX, maxX, centerZ, halfWidthZ) for high-lantern water shadow puddle!

  // Serene, restrained dual-octave cold-river wave normal field
  vec2 computeRiverWaveNormal(vec2 xz, float t) {
    float p1 = xz.y * 2.35 + xz.x * 0.42 - t * 1.55;
    float p2 = xz.y * 3.85 - xz.x * 0.64 + t * 1.18;
    float p3 = (xz.x * 0.28 + xz.y * 1.45) + sin(xz.x * 0.22 - t * 0.62) * 1.25 - t * 0.88;

    float nx = cos(p1) * 0.45 - cos(p2) * 0.32 + cos(p3) * 0.20;
    float nz = sin(p1) * 0.50 + sin(p2) * 0.28 + sin(p3) * 0.22;
    return vec2(nx, nz);
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float camDist = length(cameraPosition - vWorldPos);
    vec2 waveN = computeRiverWaveNormal(vWorldPos.xz, u_time);

    // Restrained planar mirror normal refraction
    float distAtten = 1.0 - smoothstep(6.0, 38.0, camDist) * 0.65;
    vec2 projUv = vReflCoord.xy / max(0.001, vReflCoord.w);
    vec2 reflUv = clamp(
      projUv + vec2(waveN.x * 0.0105, waveN.y * 0.0075) * distAtten,
      vec2(0.002),
      vec2(0.998)
    );
    vec3 reflected = texture2D(u_reflTex, reflUv).rgb;

    // Southern Song Ma Yuan crab-shell jade-grey cold river body
    float horizonT = 1.0 - smoothstep(-34.0, -2.0, vWorldPos.z);
    vec3 baseWater = mix(vec3(0.715, 0.768, 0.780), u_crabSkyColor, horizonT * 0.86);

    // Fresnel mirror clarity: grazing angles reflect misty mountains & arch bridge crisply
    float fresnel = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 1.85);
    float mirrorMix = clamp(0.36 + 0.44 * fresnel - horizonT * 0.28, 0.14, 0.78);
    vec3 waterColor = mix(baseWater, reflected * vec3(0.91, 0.94, 0.95), mirrorMix);

    // Delicate silvery moonlit capillary wave crests
    float crest = smoothstep(0.48, 0.92, waveN.y * 0.58 + waveN.x * 0.42);
    waterColor += vec3(0.055, 0.068, 0.072) * crest * distAtten * (1.0 - horizonT * 0.6);

    // High-lantern East-shallows Wupeng Boat Canopy Shadow Puddle
    if (u_waterShadowActive > 0.01) {
      float minX = u_waterShadowBounds.x;
      float maxX = u_waterShadowBounds.y;
      float cz = u_waterShadowBounds.z;
      float hz = max(0.35, u_waterShadowBounds.w);

      // Perturb water shadow contour gently with live river ripples!
      float wx = vWorldPos.x + waveN.x * 0.09;
      float wz = vWorldPos.z + waveN.y * 0.07;
      float uBoat = clamp((maxX - wx) / max(0.25, maxX - minX), 0.0, 1.0);
      float inX = smoothstep(minX - 0.18, minX + 0.26, wx) * (1.0 - smoothstep(maxX - 0.22, maxX + 0.16, wx));
      // Curved Wupeng boat-hood silhouette width on water
      float archHalfZ = hz * (0.42 + 0.72 * sin(3.14159265 * uBoat));
      float inZ = 1.0 - smoothstep(archHalfZ * 0.68, archHalfZ * 1.12, abs(wz - cz));
      float ribPattern = 0.86 + 0.14 * cos(uBoat * 3.14159265 * 14.0);
      float puddleInk = inX * inZ * ribPattern * u_waterShadowActive * 0.58;
      waterColor = mix(waterColor, vec3(0.14, 0.17, 0.185), puddleInk);
    }

    // Real-time 3D Point-Light Broken-Cinnabar Warm Reflection Shimmer (restrained warm silk shimmer, zero white blowout!)
    vec3 toLantern = u_lanternPos - vWorldPos;
    float horizDistL = length(toLantern.xz);
    vec3 N3 = normalize(vec3(waveN.x * 0.42, 1.0, waveN.y * 0.52));
    vec3 L3 = normalize(toLantern + vec3(0.0, 0.55, 0.0));
    vec3 H3 = normalize(L3 + V);
    float specGlint = pow(max(dot(N3, H3), 0.0), 18.0);
    float warmPool = exp(-(horizDistL * horizDistL) / (3.8 * 3.8));
    float brokenColumn =
      exp(-pow((vWorldPos.x - u_lanternPos.x) / 1.45, 2.0)) *
      exp(-pow((vWorldPos.z - (u_lanternPos.z + 0.65)) / 3.8, 2.0));
    float waveMask = smoothstep(-0.15, 0.62, waveN.y * 0.7 + waveN.x * 0.3);
    vec3 rawGlow =
      u_lanternColor * (warmPool * 0.11 + (warmPool * 0.45 + brokenColumn * 0.75) * specGlint * waveMask * 0.38) * u_lanternIntensity;
    // Soft filmic shoulder keeps water shimmer rich Cinnabar-amber without harsh white clipping
    vec3 cinnabarWater = rawGlow / (vec3(1.0) + rawGlow * 1.35);
    waterColor += cinnabarWater;

    // Distant horizon mist dissolve
    float radialEdge = smoothstep(26.0, 48.0, length(vWorldPos.xz));
    waterColor = mix(waterColor, u_crabSkyColor, clamp(radialEdge + horizonT * 0.45, 0.0, 1.0));

    gl_FragColor = vec4(clamp(waterColor, 0.0, 1.0), 1.0);
  }
`;

export function createColdRiverWaterMaterial(sharedUniforms, reflTexture) {
  return new THREE.ShaderMaterial({
    vertexShader: COLD_RIVER_WATER_VS,
    fragmentShader: COLD_RIVER_WATER_FS,
    uniforms: {
      u_time: sharedUniforms.u_time,
      u_lanternPos: sharedUniforms.u_lanternPos,
      u_lanternColor: sharedUniforms.u_lanternColor,
      u_lanternIntensity: sharedUniforms.u_lanternIntensity,
      u_crabSkyColor: sharedUniforms.u_crabSkyColor,
      u_reflTex: { value: reflTexture },
      u_reflTextureMatrix: { value: new THREE.Matrix4() },
      u_waterShadowActive: { value: 0.0 },
      u_waterShadowBounds: { value: new THREE.Vector4(1.4, 5.0, 1.05, 0.62) },
    },
  });
}

// ============================================================================
// GPU Wind-Swaying 3D Botanical Ink Material (`枯芦与岸柳微风摇曳着色器`)
// ============================================================================

const BOTANICAL_SWAY_VS = /* glsl */ `
  attribute float a_swayWeight; // 0.0 at root -> 1.0 at tip

  uniform float u_time;
  uniform float u_windAmp;

  varying vec3 vWorldPos;
  varying float vTip;

  void main() {
    vTip = a_swayWeight;
    vec4 wp = modelMatrix * vec4(position, 1.0);

    float w1 = sin(u_time * 1.40 + wp.x * 0.85 + wp.z * 0.65);
    float w2 = sin(u_time * 2.54 + wp.x * 1.75 - wp.z * 1.15 + 1.05);
    float gust = 0.80 + 0.20 * sin(u_time * 0.54 + wp.x * 0.25);
    float sway = (w1 * 0.68 + w2 * 0.32) * gust * u_windAmp * a_swayWeight;

    wp.x += sway;
    wp.z += sway * 0.32;
    wp.y -= abs(sway) * 0.14 * a_swayWeight;

    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BOTANICAL_SWAY_FS = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying float vTip;

  uniform vec3 u_inkRootColor;
  uniform vec3 u_inkTipColor;
  uniform vec3 u_lanternPos;
  uniform vec3 u_lanternColor;
  uniform float u_lanternIntensity;
  uniform vec3 u_crabSkyColor;
  uniform float u_opacity;

  void main() {
    vec3 base = mix(u_inkRootColor, u_inkTipColor, vTip);
    float distL = length(u_lanternPos - vWorldPos);
    float warm = exp(-(distL * distL) / (4.6 * 4.6)) * u_lanternIntensity * (0.25 + 0.45 * vTip);
    vec3 col = base + u_lanternColor * warm * 0.28;

    float camDist = length(cameraPosition - vWorldPos);
    col = mix(col, u_crabSkyColor, smoothstep(16.0, 46.0, camDist) * 0.78);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), u_opacity);
  }
`;

export function createBotanicalSwayMaterial(sharedUniforms, opts = {}) {
  const {
    rootColor = [0.15, 0.18, 0.19],
    tipColor = [0.28, 0.33, 0.34],
    windAmp = 0.11,
    opacity = 0.94,
  } = opts;

  return new THREE.ShaderMaterial({
    vertexShader: BOTANICAL_SWAY_VS,
    fragmentShader: BOTANICAL_SWAY_FS,
    transparent: opacity < 0.999,
    depthTest: true,
    depthWrite: opacity >= 0.999,
    side: THREE.DoubleSide,
    uniforms: {
      u_time: sharedUniforms.u_time,
      u_lanternPos: sharedUniforms.u_lanternPos,
      u_lanternColor: sharedUniforms.u_lanternColor,
      u_lanternIntensity: sharedUniforms.u_lanternIntensity,
      u_crabSkyColor: sharedUniforms.u_crabSkyColor,
      u_windAmp: { value: windAmp },
      u_inkRootColor: { value: new THREE.Color(rootColor[0], rootColor[1], rootColor[2]) },
      u_inkTipColor: { value: new THREE.Color(tipColor[0], tipColor[1], tipColor[2]) },
      u_opacity: { value: opacity },
    },
  });
}
