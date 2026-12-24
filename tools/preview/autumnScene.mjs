/**
 * 《影谷长卷》Node 2 Real-Engine Scene Preview 1:
 *   卷三 · 早秋《寒江独钓》（45° 立体斜俯 · 清昼至淡金薄暮色调）
 *
 * Loads 100% real optimized `.glb` assets via official Three.js r170 `GLTFLoader`:
 *   - opt/cliff_rock.glb             (East Bank pier & West Bank rocky islet — zero grey potatoes!)
 *   - opt/wupeng_boat.glb            (4.30 m weathered bamboo wupeng boat stranded at East shoal)
 *   - opt/palace_lantern.glb         (true 3D hexagonal cinnabar palace lantern hung on curved bamboo pole)
 *   - opt/pavilion.glb               (4.40 m flying-eave ancient pavilion on West Bank cliff)
 *   - opt/water_pavilion_window.glb  (far-bank lakeside pavilion window with ajar ice-crackle leaves)
 *   - opt/traveler_rigged.glb        (true 3D 25-bone rigged protagonist in live Walk stride across ink bridge!)
 *
 * Features:
 *   - Real-time Planar Mirror Water Reflection FBO (`WebGLRenderTarget`) in celadon-jade (`蟹青碧水`)
 *   - Cross-river "一篷化虹桥" 3D translucent ink-shadow arch + "踏影凝墨" ripple under traveler's boots
 *   - Early-autumn clear-to-pale-gold dusk sky dome, pale ochre-gold reeds, layered Song ink mountains
 *   - Full-screen 4x MSAA Cold-Pressed Raw Xuan Paper + Capillary Ink-Edge + Subsurface Glow post-pass
 */

import * as THREE from '../../vendor/three.module.min.js';
import {
  Node2InkPostPass,
  harmonizeGlbModel,
  createWarmHaloSprite,
} from './inkPostAndShaders.mjs';

function seeded(n) {
  const x = Math.sin(n * 91.3458) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * Early-Autumn Clear-to-Pale-Gold Dusk Sky Dome (`早秋明暮 · 清昼至淡金薄暮`)
 */
function buildAutumnSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#7fa3aa') },     // Serene Song celadon-blue upper sky
      u_mid:    { value: new THREE.Color('#cedad5') },     // Airy misty pale celadon-ivory
      u_horiz:  { value: new THREE.Color('#eee0c4') },     // Warm pale Xuan-gold early-autumn dusk horizon
      u_sunDir: { value: new THREE.Vector3(0.58, 0.24, -0.78).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 u_zenith;
      uniform vec3 u_mid;
      uniform vec3 u_horiz;
      uniform vec3 u_sunDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(-0.02, 0.22, h));
        col = mix(col, u_zenith, smoothstep(0.18, 0.68, h));

        // Subtle warm golden autumn dusk wash around low sun direction
        float sunDot = max(0.0, dot(d, u_sunDir));
        col += vec3(0.98, 0.80, 0.50) * pow(sunDot, 5.0) * 0.24;
        col += vec3(1.00, 0.93, 0.78) * pow(sunDot, 42.0) * 0.30;

        // Soft drifting horizontal Xuan-mist cloud wisps
        float band = sin(d.x * 5.0 + d.z * 3.0) * cos(d.y * 18.0 - d.x * 2.0);
        col = mix(col, vec3(0.94, 0.90, 0.82), smoothstep(0.3, 0.95, band) * smoothstep(0.02, 0.26, h) * (1.0 - smoothstep(0.28, 0.58, h)) * 0.24);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), mat);
}

/**
 * Layered Song-Dynasty Ink-Wash Distant Mountains (`宋画淡墨远山`) fading into early-autumn mist.
 */
function buildDistantSongMountains() {
  const group = new THREE.Group();
  const layers = [
    { z: -27, width: 96,  baseH: 7.4,  col: '#8fa4a5', mistCol: '#dce1d6', seed: 1.4, opacity: 0.88 },
    { z: -43, width: 125, baseH: 12.2, col: '#a6bab8', mistCol: '#e4e2d3', seed: 4.9, opacity: 0.84 },
    { z: -62, width: 162, baseH: 16.5, col: '#bcc8c1', mistCol: '#ece3cd', seed: 8.3, opacity: 0.78 },
  ];

  for (const ly of layers) {
    const segs = 140;
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      // Multi-octave rugged Song landscape mountain crags (Ma Yuan / Xia Gui distant silhouettes)
      const valley = 0.42 + 0.58 * Math.pow(Math.abs(Math.sin((t - 0.36) * Math.PI * 1.45)), 0.85);
      const crag =
        Math.abs(Math.sin(t * 7.8 + ly.seed)) * 0.46 +
        Math.abs(Math.sin(t * 17.3 + ly.seed * 2.1)) * 0.28 +
        Math.sin(t * 33.7 + ly.seed * 3.4) * 0.14 +
        Math.cos(t * 61.0 + ly.seed * 5.2) * 0.06 +
        0.22;
      const yTop = Math.max(0.35, crag * ly.baseH * (0.45 + 0.65 * valley));

      pos.push(x, -0.5, ly.z);
      uvs.push(t, 0);
      pos.push(x, yTop, ly.z);
      uvs.push(t, 1);

      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        u_peakCol: { value: new THREE.Color(ly.col) },
        u_mistCol: { value: new THREE.Color(ly.mistCol) },
        u_opacity: { value: ly.opacity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform vec3 u_peakCol;
        uniform vec3 u_mistCol;
        uniform float u_opacity;
        void main() {
          // Soft wet-ink Song wash: pale celadon-ink peaks dissolving softly into warm river mist
          float ridgeInk = smoothstep(0.08, 0.94, vUv.y);
          vec3 col = mix(u_mistCol, u_peakCol, ridgeInk * 0.86);
          float crest = smoothstep(0.88, 1.0, vUv.y);
          col = mix(col, u_peakCol * 0.90, crest * 0.35);
          float alpha = smoothstep(0.0, 0.30, vUv.y) * u_opacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    group.add(new THREE.Mesh(geo, mat));
  }
  return group;
}

/**
 * Early-Autumn Ochre-Gold Reed Cluster (`淡赭浅金早秋芦苇簇`) with delicate feathery plumes.
 */
function buildAutumnReedCluster(bladeCount = 34, radius = 0.95, hMin = 0.75, hMax = 1.55, seed = 10) {
  const positions = [];
  const colors = [];
  const indices = [];
  let vOff = 0;

  const colBase = new THREE.Color('#5a5b42');
  const colMid  = new THREE.Color('#b89763');
  const colTip  = new THREE.Color('#e2cba0');
  const tmpC = new THREE.Color();

  for (let b = 0; b < bladeCount; b++) {
    const ang = seeded(seed + b * 3.7) * Math.PI * 2;
    const rad = Math.sqrt(seeded(seed + b * 7.1)) * radius;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad * 0.78;
    const h = hMin + seeded(seed + b * 11.3) * (hMax - hMin);
    const leanX = (seeded(seed + b * 17.7) - 0.62) * 0.42;
    const leanZ = (seeded(seed + b * 23.1) - 0.5) * 0.24;
    const yaw = seeded(seed + b * 29.3) * Math.PI;
    const hw = 0.022 + seeded(seed + b * 31.7) * 0.015;
    const segs = 5;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const bend = t * t;
      const cx = bx + leanX * bend;
      const cy = h * t;
      const cz = bz + leanZ * bend;
      // Slightly fluff out near top (reed plume) then taper to point
      const plume = t > 0.72 ? (1.0 + Math.sin(((t - 0.72) / 0.28) * Math.PI) * 1.15) : 1.0;
      const w = hw * (1.0 - t * 0.80) * plume;
      const wx = Math.cos(yaw) * w;
      const wz = Math.sin(yaw) * w;

      if (t < 0.55) tmpC.lerpColors(colBase, colMid, t / 0.55);
      else tmpC.lerpColors(colMid, colTip, (t - 0.55) / 0.45);

      positions.push(cx - wx, cy, cz - wz, cx + wx, cy, cz + wz);
      colors.push(tmpC.r, tmpC.g, tmpC.b, tmpC.r, tmpC.g, tmpC.b);
    }

    for (let s = 0; s < segs; s++) {
      const i0 = vOff + s * 2;
      indices.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Curved Bamboo Lantern Pole (`东岸弯竹挑灯竿`) arching smoothly beside the wupeng boat.
 */
function buildCurvedBambooPole() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(7.15, 0.25, 2.55),
    new THREE.Vector3(6.92, 1.75, 2.35),
    new THREE.Vector3(6.48, 2.85, 2.18),
    new THREE.Vector3(5.85, 3.08, 2.02),
    new THREE.Vector3(5.28, 2.86, 1.92),
  ]);
  const geo = new THREE.TubeGeometry(curve, 32, 0.042, 8, false);
  // Taper pole gracefully toward tip
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ringIdx = Math.floor(i / 9);
    const t = ringIdx / 32;
    const center = curve.getPoint(t);
    const scale = 1.15 - t * 0.62;
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * scale,
      center.y + (pos.getY(i) - center.y) * scale,
      center.z + (pos.getZ(i) - center.z) * scale
    );
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: '#6b6a48',
    roughness: 0.72,
    metalness: 0.04,
  });
  const pole = new THREE.Mesh(geo, mat);
  pole.castShadow = true;
  pole.receiveShadow = true;
  const tipPos = curve.getPoint(1.0);
  return { pole, tipPos };
}

/**
 * Cross-River "一篷化虹桥" 3D Ink-Shadow Rainbow Bridge (`跨江乌篷巨影虹桥`)
 * Stretches from East Bank stranded wupeng canopy (`x = +4.4`) to West Bank rocky islet (`x = -4.2`),
 * with feathered "近焦远淡" penumbra, dark pine-soot core, and "踏影凝墨" ripple under traveler's boots!
 */
function buildInkShadowRainbowBridge(travelerX = 0.55) {
  const group = new THREE.Group();
  const segsU = 72;
  const segsV = 12;
  const xStart = 4.35;
  const xEnd = -4.35;
  const zCenter = 0.25;
  const archPeakY = 1.92;
  const yStart = 0.55;
  const yEnd = 1.18;

  const evalSpine = (u) => {
    const x = THREE.MathUtils.lerp(xStart, xEnd, u);
    const base = THREE.MathUtils.lerp(yStart, yEnd, u);
    const arch = Math.sin(u * Math.PI) * (archPeakY - 0.5 * (yStart + yEnd));
    const z = zCenter + Math.sin(u * Math.PI) * 0.22;
    return new THREE.Vector3(x, base + arch, z);
  };

  const pos = [];
  const uvs = [];
  const idx = [];
  for (let i = 0; i <= segsU; i++) {
    const u = i / segsU;
    const p = evalSpine(u);
    // Wider & softer penumbra as shadow expands westward ("近焦远淡")
    const halfW = THREE.MathUtils.lerp(0.68, 1.18, u);
    for (let j = 0; j <= segsV; j++) {
      const v = j / segsV;
      const zOff = (v - 0.5) * 2.0 * halfW;
      // Subtle transverse arch crown like bamboo canopy silhouette
      const crown = Math.cos((v - 0.5) * Math.PI) * 0.14;
      pos.push(p.x, p.y + crown, p.z + zOff);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < segsU; i++) {
    for (let j = 0; j < segsV; j++) {
      const a = i * (segsV + 1) + j;
      const b = (i + 1) * (segsV + 1) + j;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      u_travelerX: { value: travelerX },
      u_inkDeep: { value: new THREE.Color('#192429') },
      u_inkEdge: { value: new THREE.Color('#344950') },
      u_warmRim: { value: new THREE.Color('#d97d42') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float u_travelerX;
      uniform vec3 u_inkDeep;
      uniform vec3 u_inkEdge;
      uniform vec3 u_warmRim;

      void main() {
        // Transverse feathered brush edge (crisp near boat u=0, softly feathered westward u=1)
        float edgeDist = abs(vUv.y - 0.5) * 2.0;
        float feather = mix(0.18, 0.44, vUv.x);
        float brushNoise = sin(vUv.x * 46.0 + vUv.y * 12.0) * 0.045 + cos(vUv.x * 92.0 - vUv.y * 20.0) * 0.025;
        float coreMask = 1.0 - smoothstep(1.0 - feather + brushNoise, 1.0, edgeDist);
        float endFade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));

        // Subtle arched bamboo-rib shadow striations inherited from the Wupeng canopy
        float ribs = 0.5 + 0.5 * sin(vUv.x * 3.14159 * 13.0);
        vec3 col = mix(u_inkEdge, u_inkDeep, smoothstep(0.0, 0.65, coreMask) * (0.78 + 0.22 * ribs));

        // Warm backlit lantern rim on the boat-facing eastern edge
        float nearLantern = exp(-vUv.x * 3.2) * smoothstep(0.35, 0.92, edgeDist);
        col = mix(col, u_warmRim, nearLantern * 0.28);

        // "踏影凝墨" concentrated ink condensation ripple directly beneath the traveler's boots!
        float dFoot = abs(vWorldPos.x - u_travelerX);
        float condense = exp(-(dFoot * dFoot) / (0.92 * 0.92));
        float ripple = 0.5 + 0.5 * sin(dFoot * 15.0);
        col = mix(col, vec3(0.07, 0.10, 0.12), condense * (0.55 + 0.20 * ripple));

        float alpha = coreMask * endFade * mix(0.84, 0.68, vUv.x) + condense * coreMask * 0.14;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.93));
      }
    `,
  });

  const bridgeMesh = new THREE.Mesh(geo, mat);
  bridgeMesh.renderOrder = 2;
  group.add(bridgeMesh);

  // Subtle projected shadow ribbon on the water surface right under the arch
  const waterShadGeo = new THREE.PlaneGeometry(8.8, 2.0, 24, 4);
  waterShadGeo.rotateX(-Math.PI / 2);
  const waterShadMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float m = exp(-(p.x * p.x * 1.4 + p.y * p.y * 3.6));
        gl_FragColor = vec4(0.11, 0.17, 0.19, m * 0.28);
      }
    `,
  });
  const waterShad = new THREE.Mesh(waterShadGeo, waterShadMat);
  waterShad.position.set(0.0, 0.025, zCenter + 0.1);
  group.add(waterShad);

  return { group, evalSpine };
}

/**
 * Cold River Planar Mirror Water Plane (`寒江蟹青碧水平面镜面倒影`)
 */
function buildColdRiverWater(reflRT) {
  const geo = new THREE.PlaneGeometry(160, 110, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      u_reflTex: { value: reflRT.texture },
      u_reflMatrix: { value: new THREE.Matrix4() },
      u_deepColor: { value: new THREE.Color('#5c7d80') },    // Southern Song crab-shell celadon river (`蟹青碧水`)
      u_shallowColor: { value: new THREE.Color('#95b0ab') }, // Luminous mist-jade water surface
      u_duskTint: { value: new THREE.Color('#e6d4b3') },     // Pale gold early-autumn sky shimmer
      u_fogColor: { value: new THREE.Color('#d9e0d7') },
      u_fogDensity: { value: 0.017 },
      u_time: { value: 1.8 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 u_reflMatrix;
      varying vec4 vReflCoord;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vReflCoord = u_reflMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D u_reflTex;
      uniform vec3 u_deepColor;
      uniform vec3 u_shallowColor;
      uniform vec3 u_duskTint;
      uniform vec3 u_fogColor;
      uniform float u_fogDensity;
      uniform float u_time;

      varying vec4 vReflCoord;
      varying vec3 vWorldPos;

      void main() {
        vec2 projUv = vReflCoord.xy / max(0.0001, vReflCoord.w);

        // Gentle horizontal Song-river ripple distortion
        float w1 = sin(vWorldPos.x * 1.45 + vWorldPos.z * 2.8 + u_time * 1.1) * 0.0042;
        float w2 = cos(vWorldPos.x * 3.1 - vWorldPos.z * 5.2 + u_time * 1.6) * 0.0024;
        vec2 distUv = clamp(projUv + vec2(w1 + w2, w2 * 0.7), vec2(0.002), vec2(0.998));

        vec3 refl = texture2D(u_reflTex, distUv).rgb;

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, V.y), 3.0);
        vec3 baseWater = mix(u_deepColor, u_shallowColor, clamp(fresnel * 0.72 + 0.18, 0.0, 1.0));

        // Blend true planar mirror reflection with celadon-jade Song river body
        float reflWeight = clamp(0.46 + fresnel * 0.36, 0.0, 0.84);
        vec3 col = mix(baseWater, refl, reflWeight);

        // Organic horizontal Song-river silk ripples catching early-autumn pale-gold dusk sky (zero grid dots!)
        float rA = sin(vWorldPos.z * 5.2 + sin(vWorldPos.x * 0.45) * 2.2 + u_time);
        float rB = sin(vWorldPos.z * 11.4 - sin(vWorldPos.x * 0.85) * 1.6 - u_time * 0.7);
        float streak = smoothstep(0.55, 0.98, 0.55 * rA + 0.45 * rB) * (0.35 + 0.65 * fresnel);
        col = mix(col, u_duskTint, streak * 0.14);

        // Exponential distance mist into horizon
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * u_fogDensity, 2.0));
        col = mix(col, u_fogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0;
  return mesh;
}

const BIAS_MAT = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1
);

export async function buildAutumnPreview(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dce2d9');
  scene.fog = new THREE.FogExp2('#d9e0d7', 0.017);

  // 45° oblique stereographic/isometric feel camera (`FOV 34°`)
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 220);
  camera.position.set(5.4, 8.9, 17.6);
  camera.lookAt(-0.7, 1.85, -0.4);
  camera.updateMatrixWorld(true);

  // Sky & Distant Song Ink Mountains
  scene.add(buildAutumnSkyDome());
  scene.add(buildDistantSongMountains());

  // Early-Autumn Clear-to-Pale-Gold Dusk Lighting (`早秋明暮` — airy, luminous, never muddy black!)
  const hemi = new THREE.HemisphereLight('#d7e7e7', '#9b896d', 1.18);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffdead', 2.35);
  sun.position.set(16, 17, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 52;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -10;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // Subtle cool celadon sky back-fill so shadow sides remain poetic ink-blue, never crushed black
  const fill = new THREE.DirectionalLight('#9dc1c7', 0.62);
  fill.position.set(-14, 9, -12);
  scene.add(fill);

  // --- 1. East Bank Rocky Pier (`东岸石矶`) using REAL `opt/cliff_rock.glb`! ---
  // Positioned cleanly behind/beside the beached Wupeng boat so the entire 4.30 m woven bamboo boat is unobstructed!
  const eastRocks = [
    { pos: [ 8.2, -0.75,  0.6], scale: [1.38, 1.18, 1.38], rotY:  0.35 },
    { pos: [10.0, -0.40, -1.0], scale: [1.55, 1.40, 1.45], rotY:  1.45 },
    { pos: [ 7.5, -1.55,  3.1], scale: [1.18, 0.85, 1.10], rotY: -0.75 },
    { pos: [ 9.4, -1.05,  3.5], scale: [1.30, 1.00, 1.25], rotY:  2.30 },
    { pos: [11.4, -0.35,  1.6], scale: [1.65, 1.55, 1.50], rotY: -1.60 },
    { pos: [ 7.2, -1.60, -1.2], scale: [1.12, 0.82, 1.08], rotY:  0.90 },
  ];
  for (const cfg of eastRocks) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, { tint: '#dde2df', roughnessFloor: 0.84, inkRim: 0.26, inkRimColor: '#25353a' });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // --- 2. West Bank Rocky Islet (`西岸孤礁`) using REAL `opt/cliff_rock.glb`! ---
  const westRocks = [
    { pos: [-6.8, -1.62, -0.35], scale: [2.20, 0.96, 2.05], rotY:  0.22 }, // Wide flat stone terrace supporting Pavilion!
    { pos: [-4.5, -1.78,  0.40], scale: [1.32, 0.84, 1.25], rotY: -0.68 }, // Bridge landing ledge!
    { pos: [-9.2, -0.95, -1.80], scale: [1.55, 1.35, 1.45], rotY:  1.85 },
    { pos: [-8.1, -1.50,  1.65], scale: [1.25, 0.90, 1.15], rotY: -1.95 },
    { pos: [-5.6, -1.70, -2.25], scale: [1.38, 1.02, 1.30], rotY:  0.95 },
  ];
  for (const cfg of westRocks) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, { tint: '#dce2df', roughnessFloor: 0.84, inkRim: 0.26, inkRimColor: '#25353a' });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // Far-bank rocky shoal supporting Water Pavilion Window
  for (const cfg of [
    { pos: [-1.4, -2.35, -10.8], scale: [2.15, 0.85, 1.35], rotY: 0.4 },
    { pos: [ 1.8, -2.05, -11.6], scale: [1.45, 1.10, 1.25], rotY: 2.1 },
    { pos: [-4.4, -1.95, -11.4], scale: [1.50, 1.15, 1.30], rotY: -1.1 },
  ]) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, { tint: '#cfd9d7', roughnessFloor: 0.86, inkRim: 0.18 });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // --- 3. Stranded Weathered Wupeng Boat (`opt/wupeng_boat.glb`, 4.30 m) ---
  // Clearly beached along the East Bank shoal edge so its full 4.30 m hull & woven bamboo canopy gleam cleanly!
  const boat = models.wupeng_boat.scene.clone(true);
  harmonizeGlbModel(boat, { tint: '#f3eadf', roughnessFloor: 0.78, inkRim: 0.22, inkRimColor: '#20282a' });
  boat.position.set(4.55, -0.02, 1.95);
  boat.rotation.set(0.05, -0.34, 0.06);
  scene.add(boat);

  // --- 4. Curved Bamboo Pole + Glowing `opt/palace_lantern.glb` ---
  const { pole, tipPos } = buildCurvedBambooPole();
  scene.add(pole);

  const lantern = models.palace_lantern.scene.clone(true);
  harmonizeGlbModel(lantern, { roughnessFloor: 0.55, metalnessCap: 0.85, inkRim: 0.10, preserveEmissive: true });
  lantern.position.copy(tipPos);
  lantern.scale.setScalar(1.65);
  lantern.rotation.z = 0.07; // Gentle autumn-river breeze swing
  const tassel = lantern.getObjectByName('Tassel');
  if (tassel) tassel.rotation.z = 0.14;
  // Boost inner vermilion silk lantern glow for bright dusk clarity
  lantern.traverse((o) => {
    if (o.isMesh && o.material && o.material.name && o.material.name.includes('LanternCore_Emissive')) {
      o.material.emissiveIntensity = 4.2;
    }
  });
  scene.add(lantern);

  const lanternCoreWorld = tipPos.clone().add(new THREE.Vector3(0.03, -0.34, 0));
  const lanternLight = new THREE.PointLight('#ff9246', 11.5, 13.5, 1.75);
  lanternLight.position.copy(lanternCoreWorld);
  scene.add(lanternLight);

  const halo = createWarmHaloSprite('rgba(255,204,132,0.88)', 'rgba(242,102,42,0.36)', 1.55, 0.88);
  halo.position.copy(lanternCoreWorld);
  scene.add(halo);

  // --- 5. West Bank Flying-Eave Ancient Pavilion (`opt/pavilion.glb`, 4.40 m) ---
  const pavilion = models.pavilion.scene.clone(true);
  harmonizeGlbModel(pavilion, { tint: '#ebe7e0', roughnessFloor: 0.78, inkRim: 0.24, inkRimColor: '#233036' });
  pavilion.position.set(-6.75, 1.38, -0.35);
  pavilion.rotation.y = 0.52; // Front stone steps open toward bridge & 45° camera!
  scene.add(pavilion);

  // Subtle warm candle glow inside the West Bank pavilion waiting for the traveler
  const pavGlowPos = new THREE.Vector3(-6.75, 2.55, -0.35);
  const pavLight = new THREE.PointLight('#ffa050', 6.5, 8.0, 1.8);
  pavLight.position.copy(pavGlowPos);
  scene.add(pavLight);

  // --- 6. Far-Bank Water Pavilion Window (`opt/water_pavilion_window.glb`) ---
  const win = models.water_pavilion_window.scene.clone(true);
  harmonizeGlbModel(win, { tint: '#e4dfd7', roughnessFloor: 0.76, inkRim: 0.16 });
  win.position.set(-1.35, 0.30, -10.55);
  win.scale.setScalar(1.08);
  win.rotation.y = 0.18;
  const leafL = win.getObjectByName('WindowLeaf_Left');
  const leafR = win.getObjectByName('WindowLeaf_Right');
  if (leafL) leafL.rotation.y = THREE.MathUtils.degToRad(-42);
  if (leafR) leafR.rotation.y = THREE.MathUtils.degToRad(+42);
  scene.add(win);

  // Warm paper-lantern glow behind the open far-bank water pavilion window
  const winHalo = createWarmHaloSprite('rgba(255,204,132,0.82)', 'rgba(232,118,52,0.34)', 1.6, 0.78);
  winHalo.position.set(-1.35, 1.85, -10.95);
  scene.add(winHalo);

  // --- 7. Cross-River "一篷化虹桥" 3D Ink-Shadow Arch Bridge + TRUE 3D RIGGED TRAVELER (`opt/traveler_rigged.glb`)! ---
  const travelerU = 0.44; // Right near the graceful arch crest striding westward toward the pavilion!
  const { group: bridgeGroup, evalSpine } = buildInkShadowRainbowBridge(0.0);
  const travPos = evalSpine(travelerU);
  // Update "踏影凝墨" condensation uniform to exact traveler X
  bridgeGroup.children[0].material.uniforms.u_travelerX.value = travPos.x;
  scene.add(bridgeGroup);

  // Load & pose genuine 3D rigged traveler (`opt/traveler_rigged.glb`) in mid-stride `Walk`!
  const traveler = models.traveler_rigged.scene;
  harmonizeGlbModel(traveler, { tint: '#d8dfe2', roughnessFloor: 0.84, metalnessCap: 0.06, inkRim: 0.28, inkRimColor: '#161e24' });
  traveler.position.set(travPos.x, travPos.y + 0.08, travPos.z);
  traveler.scale.setScalar(1.06); // Crisp human 1.82m silhouette readability at 45° overview
  traveler.rotation.y = -Math.PI * 0.52; // Facing westward across the shadow bridge toward West Bank pavilion!
  scene.add(traveler);

  // Evaluate live `Walk` AnimationClip at mid-stride (t = 0.30s -> clear stride, lowered arms, flowing cloak!)
  const mixer = new THREE.AnimationMixer(traveler);
  const walkClip = THREE.AnimationClip.findByName(models.traveler_rigged.animations, 'Walk');
  if (walkClip) {
    const action = mixer.clipAction(walkClip);
    action.play();
    mixer.setTime(0.30);
  }
  traveler.updateMatrixWorld(true);

  // --- 8. Early-Autumn Ochre-Gold Reeds (`淡赭浅金早秋芦苇`) along East, West & Far Shores ---
  const reedSpots = [
    [ 6.6, -0.05,  3.2, 36, 1.05, 0.85, 1.65, 11],
    [ 8.2,  0.10,  2.1, 30, 0.90, 0.80, 1.50, 22],
    [ 4.2, -0.05,  2.4, 24, 0.72, 0.72, 1.35, 33],
    [-4.3, -0.05,  1.8, 32, 0.95, 0.82, 1.55, 44],
    [-8.6,  0.02,  2.2, 36, 1.10, 0.88, 1.68, 55],
    [-9.5,  0.15, -0.6, 28, 0.95, 0.85, 1.52, 66],
    [ 0.6, -0.05, -10.2, 34, 1.25, 0.80, 1.48, 77],
    [-3.6, -0.05, -10.0, 32, 1.15, 0.78, 1.45, 88],
  ];
  for (const [x, y, z, cnt, rad, h0, h1, sd] of reedSpots) {
    const rc = buildAutumnReedCluster(cnt, rad, h0, h1, sd);
    rc.position.set(x, y, z);
    scene.add(rc);
  }

  // --- 9. Cold River Planar Mirror Reflection FBO (`WebGLRenderTarget`) ---
  const reflRT = new THREE.WebGLRenderTarget(1024, 576, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const reflCam = camera.clone();
  const waterMesh = buildColdRiverWater(reflRT);
  scene.add(waterMesh);

  // --- 10. Full-Screen Raw Xuan Paper + Ink-Edge + Subsurface Cinnabar Glow Post-Pass ---
  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  function renderFrame() {
    // Pass A: Planar mirror reflection across Y = 0
    waterMesh.visible = false;
    reflCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    reflCam.up.set(0, -1, 0);
    reflCam.lookAt(-0.7, -1.85, -0.4);
    reflCam.aspect = camera.aspect;
    reflCam.fov = camera.fov;
    reflCam.updateProjectionMatrix();
    reflCam.updateMatrixWorld(true);

    waterMesh.material.uniforms.u_reflMatrix.value
      .copy(BIAS_MAT)
      .multiply(reflCam.projectionMatrix)
      .multiply(reflCam.matrixWorldInverse);

    renderer.setRenderTarget(reflRT);
    renderer.clear(true, true, false);
    renderer.render(scene, reflCam);

    // Pass B: Main 4x MSAA scene -> Cold-Pressed Raw Xuan Paper & Ink-Edge Post-Pass
    waterMesh.visible = true;
    postPass.render(scene, camera, {
      glowPos0: lanternCoreWorld,
      glowStrength0: 1.05,
      glowColor0: '#f56c2a',
      glowPos1: pavGlowPos,
      glowStrength1: 0.28,
      glowColor1: '#f09c4a',
      paperStrength: 0.95,
      edgeInkStrength: 0.92,
      vignetteStrength: 0.085,
      paperTint: '#faf3e4',
    });
  }

  return {
    renderFrame,
    getSceneStats: () => postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    meta: {
      sceneId: 'autumn_hanjiang_preview',
      loadedModels: [
        'opt/cliff_rock.glb (x14)',
        'opt/wupeng_boat.glb',
        'opt/palace_lantern.glb',
        'opt/pavilion.glb',
        'opt/water_pavilion_window.glb',
        'opt/traveler_rigged.glb (Walk t=0.30s)',
      ],
      cameraFov: camera.fov,
    },
  };
}
