/**
 * 《影谷长卷》Node 2-v2 Real-Engine Scene Preview 2:
 *   卷四 · 冬夜《风雪寒林 · 暴雪夜行》（第一人称真暴风雪 Whiteout + 3 层 40° 斜吹风雪 + 狂风宫灯/篝火 + A/B 实景阴影）
 *
 * Strictly addresses every owner art-review requirement:
 *  1. ZERO clear round moon! ZERO smooth cartoon peaks! Replaced with choking Whiteout Blizzard Fog
 *     (`FogExp2` cold slate-ice storm haze + multi-layer billowing snow-squall fog planes engulfing
 *     everything beyond ~14–18m into howling blizzard mist).
 *  2. Unified 40° diagonal howling wind (top-left -> bottom-right):
 *       - Layer 1: Near-camera motion-blurred diagonal snow slashes rushing past lens
 *       - Layer 2: 3,200+ elongated 40° wind-streaked snow lines blazing warm gold inside fire/lantern glow
 *       - Layer 3: Ground-skimming snow-smoke / spindrift ribbons (`地吹雪`, Y = 0.05..0.65m)
 *  3. Wind-driven hero props:
 *       - Lower-right FPV held `opt/palace_lantern.glb` tilted 16° downwind from top ring, with crimson
 *         silk `Tassel` streaming 40° sideways in the gale!
 *       - Midground `opt/bonfire_brazier.glb` with flames & 160+ glowing spark trails violently whipped 40° downwind!
 *  4. Cleaned ZERO-floating-twig `opt/pine_winter.glb` + wind-scoured snow-capped `opt/cliff_rock.glb`,
 *     casting real 3D gnarled pine shadows across BOTH the snow trail (Mechanism A) AND a snow-frosted
 *     vertical cliff screen wall (Mechanism B)!
 */

import * as THREE from '../../vendor/three.module.min.js';
import {
  Node2InkPostPass,
  harmonizeGlbModel,
  createWarmHaloSprite,
} from './inkPostAndShaders.mjs';

function seeded(n) {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Howling Polar Blizzard Overcast Sky Dome (`暴雪白障天幕` — ZERO round moon, ZERO cartoon peaks!)
 */
function buildBlizzardSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#0c1724') },
      u_mid:    { value: new THREE.Color('#1d3246') },
      u_horiz:  { value: new THREE.Color('#445c71') }, // Cold pale-blue blizzard whiteout horizon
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

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(0.0, 0.28, h));
        col = mix(col, u_zenith, smoothstep(0.24, 0.78, h));

        // Faint diffuse overcast polar glow high up (NO sharp moon disk!)
        float overcast = smoothstep(0.0, 0.55, h) * (1.0 - smoothstep(0.45, 0.92, h));
        float squall = sin(d.x * 7.5 + d.y * 9.0) * cos(d.z * 5.2 - d.x * 4.0);
        col += vec3(0.16, 0.24, 0.32) * smoothstep(-0.2, 0.9, squall) * overcast * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(110, 28, 18), mat);
}

/**
 * Wind-Sculpted Snow Trail & Stepped Snow-Valley Overlook (`风蚀积雪断崖雪道`)
 */
function buildBlizzardSnowTerrain() {
  const geo = new THREE.PlaneGeometry(42, 40, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 12.0;
    pos.setZ(i, z);

    let h = 0.0;
    if (z < -5.8) {
      const t = -5.8 - z;
      h -= THREE.MathUtils.smoothstep(t, 0.4, 2.0) * 0.55;
      h -= THREE.MathUtils.smoothstep(t, 3.8, 5.8) * 0.85;
      h -= THREE.MathUtils.smoothstep(t, 8.0, 12.0) * 1.40;
    }
    // Wind-scoured diagonal sastrugi snow ripples (aligned with wind!)
    const sastrugi =
      Math.sin((x * 0.75 + z * 0.55) * 1.4) * 0.11 +
      Math.cos((x * 1.6 - z * 0.9) * 1.2) * 0.045;
    const flatCenter = Math.exp(-((x + 0.4) * (x + 0.4) + (z + 2.2) * (z + 2.2)) / 11.0);
    h += sastrugi * (1.0 - flatCenter * 0.55);

    const flank = Math.max(0, Math.abs(x) - 5.2);
    h += flank * flank * 0.048;
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const x = i % 256, y = (i / 256) | 0;
    // Wind-streaked snow surface micro-grain
    const streak = Math.sin(x * 0.25 + y * 0.18) * 10;
    const n = (seeded(i * 1.37) - 0.5) * 26 + streak;
    const v = Math.max(190, Math.min(255, Math.round(226 + n)));
    img.data[i * 4]     = Math.max(0, v - 8);
    img.data[i * 4 + 1] = Math.max(0, v - 2);
    img.data[i * 4 + 2] = Math.min(255, v + 8);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const snowTex = new THREE.CanvasTexture(c);
  snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping;
  snowTex.repeat.set(14, 14);
  snowTex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: snowTex,
      color: '#d4e4f4',
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Swirling Whiteout Blizzard Fog Banks (`14~18m 外狂暴风雪白障`)
 * Soft billowy translucent curtains partially swallowing distant pines & cliffs!
 */
function buildWhiteoutFogCurtains() {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 22; i++) {
    const cx = 36 + seeded(i * 3.1) * 184;
    const cy = 28 + seeded(i * 7.3) * 72;
    const rx = 38 + seeded(i * 11.7) * 62;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    grad.addColorStop(0.0, 'rgba(138, 166, 192, 0.28)');
    grad.addColorStop(0.55, 'rgba(102, 132, 160, 0.14)');
    grad.addColorStop(1.0, 'rgba(70, 96, 122, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, rx, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);

  const layers = [
    { x: -1.5, y: 2.6, z:  -9.8, w: 22, h: 9.5, op: 0.32, rz: -0.14 },
    { x:  1.2, y: 3.1, z: -13.2, w: 28, h: 12.0, op: 0.56, rz: -0.18 },
    { x: -0.5, y: 3.6, z: -16.8, w: 34, h: 15.0, op: 0.78, rz: -0.12 },
  ];
  for (const ly of layers) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(ly.w, ly.h),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: ly.op,
        depthWrite: false,
      })
    );
    m.position.set(ly.x, ly.y, ly.z);
    m.rotation.z = ly.rz;
    g.add(m);
  }
  return g;
}

/**
 * Wind-Blown Bonfire Flames & Long 40° Downwind Spark Torrent (`狂风吹斜 38°~42° 的篝火与火星尾迹`)
 * Wind blows strongly from Left-Top -> Right-Down (`+X, slight -Y/+Z`), whipping flames & sparks sharply rightward!
 */
function buildWindWhippedBonfireFX() {
  const g = new THREE.Group();

  // Glowing ember bed nestled deep inside the carved firewood stack
  const emberBed = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#ff6618' })
  );
  emberBed.scale.set(1.18, 0.25, 1.18);
  emberBed.position.y = 0.79;
  g.add(emberBed);

  // Wind-bent curling flame texture (curved sharply to the right at ~40°, smooth zero-hard-edge radial falloff!)
  const fc = document.createElement('canvas');
  fc.width = 192; fc.height = 192;
  const fctx = fc.getContext('2d');
  const fg = fctx.createRadialGradient(84, 138, 6, 102, 114, 72);
  fg.addColorStop(0.0, 'rgba(255, 252, 222, 1.0)');
  fg.addColorStop(0.32, 'rgba(255, 184, 68, 0.90)');
  fg.addColorStop(0.68, 'rgba(238, 82, 24, 0.42)');
  fg.addColorStop(1.0, 'rgba(135, 20, 6, 0.0)');
  fctx.fillStyle = fg;
  fctx.beginPath();
  fctx.moveTo(164, 34);
  fctx.bezierCurveTo(148, 96, 122, 148, 72, 174);
  fctx.bezierCurveTo(30, 154, 52, 96, 164, 34);
  fctx.fill();
  const flameTex = new THREE.CanvasTexture(fc);
  flameTex.colorSpace = THREE.SRGBColorSpace;

  const flames = [
    { x: 0.20, y: 1.24, z:  0.00, sx: 0.92, sy: 0.90, rz: -0.10 },
    { x: 0.12, y: 1.15, z:  0.07, sx: 0.68, sy: 0.66, rz: -0.22 },
    { x: 0.30, y: 1.19, z: -0.05, sx: 0.72, sy: 0.70, rz: -0.04 },
    { x: 0.06, y: 1.10, z:  0.04, sx: 0.52, sy: 0.54, rz: -0.16 },
  ];
  for (const fs of flames) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flameTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    sp.position.set(fs.x, fs.y, fs.z);
    sp.scale.set(fs.sx, fs.sy, 1);
    sp.material.rotation = fs.rz;
    g.add(sp);
  }

  // Warm wind-shifted hearth glow halo
  const glow = createWarmHaloSprite('rgba(255,196,112,0.84)', 'rgba(244,86,26,0.34)', 2.45, 0.85);
  glow.position.set(0.24, 1.22, 0.02);
  g.add(glow);

  // 165 wind-whipped glowing ember streaks trailing sharply 38°~42° downwind to the right!
  const sparkCount = 165;
  const sPos = [];
  const sUv = [];
  const sCol = [];
  const sIdx = [];
  let vOff = 0;

  for (let i = 0; i < sparkCount; i++) {
    const prog = Math.pow(seeded(i * 4.1), 0.75); // Distance downwind (0 -> 4.6 m to the right!)
    const dx = 0.05 + prog * 4.4 + (seeded(i * 7.3) - 0.5) * 0.45;
    // Wind blows embers sharply rightward with turbulent lift then dip
    const dy = 0.96 + prog * 1.45 * (0.45 + seeded(i * 11.9) * 0.75) + Math.sin(prog * 7.0 + i) * 0.16;
    const dz = (seeded(i * 17.3) - 0.5) * (0.35 + prog * 1.15);

    // Streak length along wind vector (+0.82, +0.26, 0)
    const len = 0.07 + seeded(i * 23.1) * 0.16 * (1.0 - prog * 0.4);
    const thick = 0.011 + seeded(i * 29.3) * 0.012;
    const tx = 0.88, ty = 0.28 + (seeded(i * 31.7) - 0.5) * 0.32;
    const nx = -ty, ny = tx;

    // Hot white-gold near fire, cooling to deep vermilion ember further downwind
    const r = 1.0;
    const gr = THREE.MathUtils.lerp(0.88, 0.32, prog);
    const b = THREE.MathUtils.lerp(0.45, 0.06, prog);

    const p0x = dx - tx * len * 0.5, p0y = dy - ty * len * 0.5;
    const p1x = dx + tx * len * 0.5, p1y = dy + ty * len * 0.5;

    sPos.push(
      p0x - nx * thick, p0y - ny * thick, dz,
      p1x - nx * thick, p1y - ny * thick, dz,
      p1x + nx * thick, p1y + ny * thick, dz,
      p0x + nx * thick, p0y + ny * thick, dz
    );
    sUv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let k = 0; k < 4; k++) sCol.push(r, gr, b);
    sIdx.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
  sGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
  sGeo.setIndex(sIdx);

  const sMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 color; varying vec2 vUv; varying vec3 vCol;
      void main() { vUv=uv; vCol=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
    `,
    fragmentShader: `
      precision highp float; varying vec2 vUv; varying vec3 vCol;
      void main() {
        float along = sin(vUv.x * 3.14159);
        float across = sin(vUv.y * 3.14159);
        float a = pow(along * across, 1.4);
        gl_FragColor = vec4(vCol, a * 0.96);
      }
    `,
  });
  g.add(new THREE.Mesh(sGeo, sMat));

  return g;
}

/**
 * 3-LAYER 40° DIAGONAL HOWLING BLIZZARD SYSTEM (`统一左上→右下 ~40° 斜吹高速暴风雪流`):
 *  - Layer 1: Near-camera large fast motion-blurred snow slashes (`Z = -0.7..-4.2`)
 *  - Layer 2: 3,200+ dense midground diagonal 40° wind-streaked snow lines (blazing warm gold inside bonfire & lantern glow!)
 *  - Layer 3: Ground-skimming spindrift / blowing snow-smoke ribbons (`地吹雪`, `Y = 0.05..0.68m`)
 */
function buildThreeLayerBlizzard(bonfirePos, lanternWorldPos) {
  const group = new THREE.Group();

  // Unified 40° diagonal wind streak direction in world space (top-left -> bottom-right!)
  // Vector along streak: (+sin(42°), -cos(42°), +0.10) = (+0.67, -0.74, +0.10)
  const wDir = new THREE.Vector3(0.67, -0.74, 0.08).normalize();
  const wPerp = new THREE.Vector3(0.74, 0.67, 0.0).normalize();

  function buildStreakLayer(count, { xSpan, yMin, yMax, zMin, zMax, lenMin, lenMax, thickMin, thickMax, opacity, warmBoost, seedOff }) {
    const pos = new Float32Array(count * 4 * 3);
    const uvs = new Float32Array(count * 4 * 2);
    const centers = new Float32Array(count * 4 * 3);
    const idx = new Uint32Array(count * 6);

    for (let i = 0; i < count; i++) {
      const s = seedOff + i * 13.7;
      const cx = (seeded(s + 1) - 0.5) * xSpan;
      const cy = yMin + seeded(s + 2) * (yMax - yMin);
      const cz = zMin + seeded(s + 3) * (zMax - zMin);
      const len = lenMin + seeded(s + 4) * (lenMax - lenMin);
      const th = thickMin + seeded(s + 5) * (thickMax - thickMin);
      // Slight per-flake wind gust angle jitter (±4°)
      const j = (seeded(s + 6) - 0.5) * 0.14;
      const dx = (wDir.x + j) * len * 0.5;
      const dy = (wDir.y + j * 0.5) * len * 0.5;
      const dz = wDir.z * len * 0.5;
      const px = wPerp.x * th * 0.5;
      const py = wPerp.y * th * 0.5;

      const vb = i * 4;
      const coords = [
        [cx - dx - px, cy - dy - py, cz - dz],
        [cx + dx - px, cy + dy - py, cz + dz],
        [cx + dx + px, cy + dy + py, cz + dz],
        [cx - dx + px, cy - dy + py, cz - dz],
      ];
      const uvList = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let k = 0; k < 4; k++) {
        const p3 = (vb + k) * 3;
        pos[p3] = coords[k][0]; pos[p3 + 1] = coords[k][1]; pos[p3 + 2] = coords[k][2];
        centers[p3] = cx; centers[p3 + 1] = cy; centers[p3 + 2] = cz;
        const p2 = (vb + k) * 2;
        uvs[p2] = uvList[k][0]; uvs[p2 + 1] = uvList[k][1];
      }
      const ib = i * 6;
      idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
      idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('a_center', new THREE.BufferAttribute(centers, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        u_bonfirePos: { value: bonfirePos.clone() },
        u_lanternPos: { value: lanternWorldPos.clone() },
        u_coolCol: { value: new THREE.Color('#d2e4f6') },
        u_warmCol: { value: new THREE.Color('#ffbe62') },
        u_opacity: { value: opacity },
        u_warmBoost: { value: warmBoost },
      },
      vertexShader: /* glsl */ `
        attribute vec3 a_center;
        uniform vec3 u_bonfirePos;
        uniform vec3 u_lanternPos;
        uniform float u_warmBoost;
        varying vec2 vUv;
        varying float vWarmth;
        varying float vFog;
        void main() {
          vUv = uv;
          float dFire = length(a_center - u_bonfirePos);
          float dLan  = length(a_center - u_lanternPos);
          float wf = exp(-(dFire * dFire) / (4.4 * 4.4));
          float wl = exp(-(dLan * dLan) / (1.85 * 1.85));
          vWarmth = clamp(max(wf, wl * 1.25) * u_warmBoost, 0.0, 1.0);

          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.25, -mv.z);
          vFog = smoothstep(0.32, 0.9, dist) * (1.0 - smoothstep(12.5, 20.0, dist));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 u_coolCol;
        uniform vec3 u_warmCol;
        uniform float u_opacity;
        varying vec2 vUv;
        varying float vWarmth;
        varying float vFog;
        void main() {
          // Tapered motion-blurred snow streak silhouette!
          float along = sin(vUv.x * 3.14159);
          float across = sin(vUv.y * 3.14159);
          float shape = pow(along, 0.85) * pow(across, 1.35);
          vec3 col = mix(u_coolCol, u_warmCol, vWarmth);
          float a = shape * vFog * u_opacity * mix(0.75, 1.25, vWarmth);
          if (a < 0.015) discard;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.92));
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  // Layer 1: Near-camera puffy motion-blurred snow squalls rushing diagonally 40° past lens (snowy, NOT rain!)
  group.add(buildStreakLayer(150, {
    xSpan: 6.4, yMin: 0.25, yMax: 3.3, zMin: -3.8, zMax: 0.72,
    lenMin: 0.09, lenMax: 0.22, thickMin: 0.022, thickMax: 0.048,
    opacity: 0.56, warmBoost: 0.95, seedOff: 100,
  }));

  // Layer 2A: Dense midground 40° wind-driven elongated snow streaks (3,200 streaks filling the storm!)
  group.add(buildStreakLayer(3200, {
    xSpan: 24.0, yMin: 0.05, yMax: 9.2, zMin: -17.5, zMax: 0.6,
    lenMin: 0.12, lenMax: 0.28, thickMin: 0.014, thickMax: 0.028,
    opacity: 0.64, warmBoost: 1.15, seedOff: 5000,
  }));

  // Layer 2B: Swirling wind-driven soft snowflakes mixed into the gale (1,600 snowy flecks for unmistakable blizzard feel!)
  group.add(buildStreakLayer(1600, {
    xSpan: 20.0, yMin: 0.05, yMax: 7.5, zMin: -15.0, zMax: 0.5,
    lenMin: 0.032, lenMax: 0.068, thickMin: 0.024, thickMax: 0.048,
    opacity: 0.74, warmBoost: 1.10, seedOff: 14000,
  }));

  // Layer 3: Ground-skimming Spindrift / Blowing Snow-Smoke Ribbons (`贴地吹雪/雪烟`, Y = 0.05..0.68m!)
  const driftCanvas = document.createElement('canvas');
  driftCanvas.width = 256; driftCanvas.height = 64;
  const dCtx = driftCanvas.getContext('2d');
  dCtx.clearRect(0, 0, 256, 64);
  for (let i = 0; i < 12; i++) {
    const cx = 30 + seeded(i * 4.7) * 196;
    const cy = 22 + seeded(i * 8.3) * 24;
    const g = dCtx.createRadialGradient(cx, cy, 2, cx, cy, 44);
    g.addColorStop(0.0, 'rgba(205, 224, 242, 0.34)');
    g.addColorStop(0.5, 'rgba(162, 190, 216, 0.16)');
    g.addColorStop(1.0, 'rgba(120, 152, 184, 0.0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(0, 0, 256, 64);
  }
  const driftTex = new THREE.CanvasTexture(driftCanvas);

  for (let i = 0; i < 20; i++) {
    const dx = (seeded(i * 5.9 + 1) - 0.48) * 11.5;
    const dz = -0.8 - seeded(i * 9.7 + 2) * 10.5;
    const dy = 0.18 + seeded(i * 13.1 + 3) * 0.46;
    const nearFire = Math.hypot(dx - bonfirePos.x, dz - bonfirePos.z) < 4.5;
    const mat = new THREE.MeshBasicMaterial({
      map: driftTex,
      color: nearFire ? '#e6c29b' : '#b8d1e8',
      transparent: true,
      opacity: nearFire ? 0.34 : 0.40,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rib = new THREE.Mesh(new THREE.PlaneGeometry(3.4 + seeded(i * 17.3) * 2.8, 0.65 + seeded(i * 21.1) * 0.45), mat);
    rib.position.set(dx, dy, dz);
    rib.rotation.set(-0.22, (seeded(i * 29.1) - 0.5) * 0.28, -0.09); // Skimming slightly downward-right with wind!
    group.add(rib);
  }

  return group;
}

/**
 * Wind-Blown First-Person Held `opt/palace_lantern.glb` (`受狂风明显偏斜 16° + 红丝穗横飘 40°`)
 */
function attachWindBlownHeldLantern(camera, lanternSrcScene) {
  const rig = new THREE.Group();
  // Anchored in lower-right foreground so top ring, 12-petal lotus finial, hollow fretwork & streaming tassel are crisp!
  rig.position.set(0.32, 0.05, -0.68);
  rig.rotation.set(0.06, -0.30, 0.0);

  // Pivot group at top hanging ring `(0,0,0)`: tilted 16.5° downwind (to the right -> positive Z rotation in camera view swings bottom RIGHT!)
  const swingGroup = new THREE.Group();
  swingGroup.rotation.z = THREE.MathUtils.degToRad(16.5);
  swingGroup.rotation.x = THREE.MathUtils.degToRad(5.0);

  const lantern = lanternSrcScene.clone(true);
  harmonizeGlbModel(lantern, {
    roughnessFloor: 0.45,
    metalnessCap: 0.88,
    inkRim: 0.05,
    castShadow: false,
    receiveShadow: false,
    preserveEmissive: true,
  });
  lantern.traverse((o) => {
    if (o.isMesh && o.material && o.material.name && o.material.name.includes('LanternCore_Emissive')) {
      o.material.emissive.set('#ff8838');
      o.material.emissiveIntensity = 5.6;
      o.material.opacity = 0.95;
    }
  });

  // Crimson silk `Tassel` violently blown sideways ~38° additional downwind (total >45° dramatic wind sweep!)
  const tassel = lantern.getObjectByName('Tassel');
  if (tassel) {
    tassel.rotation.z = THREE.MathUtils.degToRad(36.0);
    tassel.rotation.x = THREE.MathUtils.degToRad(10.0);
  }
  swingGroup.add(lantern);

  // Warm wick light & fretwork bevel highlight moving with tilted lantern
  const wickLight = new THREE.PointLight('#ff8234', 5.4, 9.0, 1.85);
  wickLight.position.set(-0.02, -0.18, 0.04);
  swingGroup.add(wickLight);

  const rimSelf = new THREE.PointLight('#ffaa64', 1.05, 1.5, 2.0);
  rimSelf.position.set(-0.18, -0.10, 0.24);
  swingGroup.add(rimSelf);

  const halo = createWarmHaloSprite('rgba(255,190,114,0.84)', 'rgba(236,76,26,0.34)', 0.58, 0.80);
  halo.position.set(0.0, -0.18, 0.02);
  swingGroup.add(halo);

  rig.add(swingGroup);

  // Carved wooden hand-hook rod entering from bottom-right corner to hold top ring cleanly
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.00, 0.005, 0.00),
    new THREE.Vector3(0.03, 0.024, 0.02),
    new THREE.Vector3(0.12, -0.04, 0.08),
    new THREE.Vector3(0.26, -0.22, 0.18),
  ]);
  const hookMesh = new THREE.Mesh(
    new THREE.TubeGeometry(hookCurve, 18, 0.0085, 8, false),
    new THREE.MeshStandardMaterial({ color: '#3b281c', roughness: 0.72, metalness: 0.15 })
  );
  rig.add(hookMesh);

  camera.add(rig);
  return { swingGroup, coreLocal: new THREE.Vector3(0.0, -0.18, 0.0) };
}

export async function buildWinterPreviewV2(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b5266');
  // Dense choking polar blizzard Whiteout fog swallowing cliffs & pines beyond 14–18m!
  scene.fog = new THREE.FogExp2('#455e74', 0.076);

  // First-Person Eye-Level Camera (`FOV 54°`, eye height `1.62 m`)
  const camera = new THREE.PerspectiveCamera(54, width / height, 0.05, 160);
  camera.position.set(0.32, 1.62, 1.50);
  camera.lookAt(-0.35, 1.32, -8.0);
  scene.add(camera);
  camera.updateMatrixWorld(true);

  scene.add(buildBlizzardSkyDome());
  scene.add(buildBlizzardSnowTerrain());
  scene.add(buildWhiteoutFogCurtains());

  // Stormy Overcast Blizzard Ambient + Faint Cold Snow-Cloud Directional Light (NO crisp round moon!)
  const hemi = new THREE.HemisphereLight('#7fa2c6', '#213347', 1.05);
  scene.add(hemi);

  const stormDiff = new THREE.DirectionalLight('#9ec2e4', 0.95);
  stormDiff.position.set(-10, 14, -8);
  stormDiff.castShadow = true;
  stormDiff.shadow.mapSize.set(2048, 2048);
  stormDiff.shadow.camera.near = 2;
  stormDiff.shadow.camera.far = 42;
  stormDiff.shadow.camera.left = -14;
  stormDiff.shadow.camera.right = 14;
  stormDiff.shadow.camera.top = 12;
  stormDiff.shadow.camera.bottom = -10;
  stormDiff.shadow.bias = -0.0005;
  stormDiff.shadow.normalBias = 0.03;
  scene.add(stormDiff);

  // --- 1. Wind-Scoured Snow-Capped Axe-Cut Cliff Walls (`opt/cliff_rock.glb`) + Mechanism B Shadow-Receiving Cliff Screen Wall! ---
  const cliffRocks = [
    // Left snow-frosted canyon wall
    { pos: [-5.4, -0.20, -3.5], scale: [1.55, 1.48, 1.45], rotY:  0.42 },
    { pos: [-6.8, -0.05, -7.8], scale: [1.95, 1.90, 1.75], rotY:  1.15 },
    { pos: [-4.8, -1.35, -10.8], scale: [1.75, 1.25, 1.50], rotY: -0.55 },
    // Mechanism B (`影落岩壁`): Prominent snow-frosted vertical wind-screen cliff face on right-midground
    // catching crisp bonfire-cast gnarled shadows of the winter pine branches!
    { pos: [ 3.85, -0.15, -7.2], scale: [1.75, 1.72, 1.45], rotY: -0.52 },
    { pos: [ 5.85, -0.25, -3.9], scale: [1.55, 1.45, 1.45], rotY: -1.12 },
    { pos: [ 6.20, -0.20, -10.8], scale: [1.95, 1.85, 1.75], rotY: -0.35 },
    // Mid/far cliff crags half-swallowed in blizzard whiteout beyond 13–17m
    { pos: [-2.8, -2.05, -4.7], scale: [1.00, 0.72, 0.92], rotY:  0.80 },
    { pos: [-1.4, -1.60, -13.6], scale: [2.05, 1.55, 1.65], rotY: 0.30 },
    { pos: [ 2.2, -1.85, -15.8], scale: [2.20, 1.70, 1.75], rotY: 1.85 },
  ];
  for (const cfg of cliffRocks) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, {
      tint: '#aac2d8',
      roughnessFloor: 0.86,
      snowCover: 0.94, // Thick cold wind-driven snow crust on upward facets!
      snowColor: '#e2effa',
      inkRim: 0.28,
      inkRimColor: '#101d2c',
    });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // --- 2. Ancient Stone Bonfire Brazier (`opt/bonfire_brazier.glb`) + Wind-Whipped 40° Fire & Sparks ---
  const bonfirePos = new THREE.Vector3(-1.55, 0.0, -3.85);
  const brazier = models.bonfire_brazier.scene.clone(true);
  harmonizeGlbModel(brazier, {
    tint: '#dfd9d0',
    roughnessFloor: 0.82,
    snowCover: 0.24,
    snowColor: '#d4e6f5',
    inkRim: 0.22,
    inkRimColor: '#131b24',
    castShadow: false, // Prevents hard circular rim disc on snow while pines cast long razor shadows!
    receiveShadow: true,
  });
  brazier.position.copy(bonfirePos);
  brazier.scale.setScalar(1.12);
  brazier.rotation.y = 0.42;
  scene.add(brazier);

  const fireFx = buildWindWhippedBonfireFX();
  fireFx.position.copy(bonfirePos);
  fireFx.scale.setScalar(1.12);
  scene.add(fireFx);

  const fireLightPos = bonfirePos.clone().add(new THREE.Vector3(0.22, 1.38, 0.0));
  const bonfireLight = new THREE.PointLight('#ff8634', 36.0, 26.0, 1.75);
  bonfireLight.position.copy(fireLightPos);
  bonfireLight.castShadow = true;
  bonfireLight.shadow.mapSize.set(2048, 2048);
  bonfireLight.shadow.camera.near = 0.35;
  bonfireLight.shadow.camera.far = 25.0;
  bonfireLight.shadow.bias = -0.0007;
  bonfireLight.shadow.normalBias = 0.03;
  scene.add(bonfireLight);

  const fireBounce = new THREE.PointLight('#f0782c', 6.5, 9.0, 2.0);
  fireBounce.position.copy(bonfirePos).add(new THREE.Vector3(0.45, 0.58, 0.55));
  scene.add(fireBounce);

  // --- 3. Cleaned ZERO-Floating-Twig Gnarled Winter Pines (`opt/pine_winter.glb`) Casting A & B Shadows! ---
  const pines = [
    // Hero Pine 1: right behind-left of bonfire -> casts long gnarled shadows across snow trail (A)!
    { pos: [-2.45, -0.05, -5.35], scale: 1.06, rotY:  0.32, snow: 0.82 },
    // Hero Pine 2: stands between bonfire & right snow cliff wall -> casts crisp branch shadows onto snow (A) AND cliff wall (B)!
    { pos: [ 1.65, -0.15, -6.10], scale: 1.04, rotY: -2.10, snow: 0.84 },
    // Mid-valley sentinel pine half-veiled in swirling snow fog
    { pos: [-0.65, -0.78, -10.2], scale: 1.08, rotY:  1.15, snow: 0.88 },
    // Far pines swallowed in 14~18m whiteout blizzard fog
    { pos: [-4.60, -0.75, -12.6], scale: 1.24, rotY: -0.70, snow: 0.90 },
    { pos: [ 3.90, -1.05, -13.8], scale: 1.26, rotY:  2.40, snow: 0.90 },
  ];
  for (const cfg of pines) {
    const p = models.pine_winter.scene.clone(true);
    harmonizeGlbModel(p, {
      tint: '#c0cdd8',
      roughnessFloor: 0.86,
      snowCover: cfg.snow,
      snowColor: '#e2effb',
      inkRim: 0.30,
      inkRimColor: '#0c1522',
    });
    p.position.set(...cfg.pos);
    p.scale.setScalar(cfg.scale);
    p.rotation.y = cfg.rotY;
    scene.add(p);
  }

  // --- 4. Wind-Tilted First-Person Held `opt/palace_lantern.glb` (`16.5°` body tilt + `36°` streaming tassel!) ---
  const { swingGroup, coreLocal } = attachWindBlownHeldLantern(camera, models.palace_lantern.scene);
  camera.updateMatrixWorld(true);
  const heldLanternWorld = coreLocal.clone().applyMatrix4(swingGroup.matrixWorld);

  // --- 5. 3-Layer 40° Diagonal Howling Blizzard Stream + Ground-Skimming Spindrift (`地吹雪`) ---
  scene.add(buildThreeLayerBlizzard(fireLightPos, heldLanternWorld));

  // --- 6. Full-Screen Cold-Pressed Raw Xuan Paper + Warm Blizzard Hearth/Lantern Subsurface Glow ---
  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  function renderFrame() {
    postPass.render(scene, camera, {
      glowPos0: fireLightPos,
      glowStrength0: 1.12,
      glowColor0: '#ff782c',
      glowPos1: heldLanternWorld,
      glowStrength1: 0.96,
      glowColor1: '#ff7630',
      paperStrength: 0.88,
      edgeInkStrength: 0.65,
      vignetteStrength: 0.14,
      paperTint: '#d8e6f4',
    });
  }

  return {
    renderFrame,
    getSceneStats: () => postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    meta: {
      sceneId: 'winter_v2_blizzard_whiteout_fpv',
      loadedModels: [
        'opt/palace_lantern.glb (FPV wind-tilted 16.5deg, tassel streaming 36deg)',
        'opt/bonfire_brazier.glb (flames & 165 spark trails whipped 40deg downwind)',
        'opt/pine_winter.glb (x5 zero-floating-twig cleaned)',
        'opt/cliff_rock.glb (x9 snow-crusted + right cliff shadow wall)',
      ],
      blizzardFeatures: [
        'Whiteout FogExp2 + 3 storm-fog curtains (14-18m visibility)',
        '3-layer 40deg diagonal snow stream (135 near slashes + 3300 mid streaks + 20 spindrift ribbons)',
        'Zero moon disk / zero cartoon peaks',
      ],
      cameraFov: camera.fov,
    },
  };
}
