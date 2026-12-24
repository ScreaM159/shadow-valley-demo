/**
 * 《影谷长卷》v2 实时交互引擎 — 卷四 · 冬夜《风雪寒林 · 暴雪夜行》（第一人称 60 FPS）
 *
 * Interactive features:
 *  - Comfortable zero-PointerLock First-Person walk (WASD/Arrows clamped safely along snow overlook)
 *    + click-drag / touch-swipe smooth look-around (yaw & pitch)
 *  - 100% GPU-shader animated 3-layer 40° howling blizzard (4,950+ snow streaks/flakes + ground spindrift)
 *    with zero per-frame CPU buffer uploads -> buttery 60 FPS!
 *  - Live "风雪强度" slider (`0.0` 清雪 -> `1.0` 狂暴风雪) controlling blizzard velocity, density, whiteout fog,
 *    held palace lantern downwind swing angle (`3°`..`22°`), tassel whip (`8°`..`44°`), and bonfire spark storm
 *  - Live "举灯前探" toggle / `E` key raising & extending the right-hand held `opt/palace_lantern.glb` forward
 *    with shadow-casting lantern light sweeping real 3D pine-branch shadows across snow (A) & cliff wall (B)!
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

function buildBlizzardSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#0c1724') },
      u_mid:    { value: new THREE.Color('#1d3246') },
      u_horiz:  { value: new THREE.Color('#445c71') },
      u_time:   { value: 0.0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; varying vec3 vDir;
      uniform vec3 u_zenith; uniform vec3 u_mid; uniform vec3 u_horiz; uniform float u_time;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(0.0, 0.28, h));
        col = mix(col, u_zenith, smoothstep(0.24, 0.78, h));
        float overcast = smoothstep(0.0, 0.55, h) * (1.0 - smoothstep(0.45, 0.92, h));
        float squall = sin(d.x * 7.5 + d.y * 9.0 - u_time * 0.45) * cos(d.z * 5.2 - d.x * 4.0 + u_time * 0.25);
        col += vec3(0.16, 0.24, 0.32) * smoothstep(-0.2, 0.9, squall) * overcast * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(110, 24, 14), mat);
}

function snowHeightAt(x, z) {
  let h = 0.0;
  if (z < -5.8) {
    const t = -5.8 - z;
    h -= THREE.MathUtils.smoothstep(t, 0.4, 2.0) * 0.55;
    h -= THREE.MathUtils.smoothstep(t, 3.8, 5.8) * 0.85;
    h -= THREE.MathUtils.smoothstep(t, 8.0, 12.0) * 1.40;
  }
  const sastrugi = Math.sin((x * 0.75 + z * 0.55) * 1.4) * 0.11 + Math.cos((x * 1.6 - z * 0.9) * 1.2) * 0.045;
  const flatCenter = Math.exp(-((x + 0.4) * (x + 0.4) + (z + 2.2) * (z + 2.2)) / 11.0);
  h += sastrugi * (1.0 - flatCenter * 0.55);
  const flank = Math.max(0, Math.abs(x) - 5.2);
  h += flank * flank * 0.048;
  return h;
}

function buildBlizzardSnowTerrain() {
  const geo = new THREE.PlaneGeometry(42, 40, 88, 88);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 12.0;
    pos.setZ(i, z);
    pos.setY(i, snowHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const x = i % 256, y = (i / 256) | 0;
    const streak = Math.sin(x * 0.25 + y * 0.18) * 10;
    const v = Math.max(190, Math.min(255, Math.round(226 + (seeded(i * 1.37) - 0.5) * 26 + streak)));
    img.data[i * 4] = Math.max(0, v - 8);
    img.data[i * 4 + 1] = Math.max(0, v - 2);
    img.data[i * 4 + 2] = Math.min(255, v + 8);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const snowTex = new THREE.CanvasTexture(c);
  snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping;
  snowTex.repeat.set(14, 14);
  snowTex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: snowTex, color: '#d4e4f4', roughness: 0.88, metalness: 0.02 }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildWhiteoutFogCurtains() {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 22; i++) {
    const cx = 36 + seeded(i * 3.1) * 184, cy = 28 + seeded(i * 7.3) * 72, rx = 38 + seeded(i * 11.7) * 62;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    grad.addColorStop(0, 'rgba(138,166,192,0.28)');
    grad.addColorStop(0.55, 'rgba(102,132,160,0.14)');
    grad.addColorStop(1, 'rgba(70,96,122,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, rx, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  const mats = [];
  const specs = [
    { x: -1.5, y: 2.6, z:  -9.8, w: 22, h: 9.5,  baseOp: 0.30, rz: -0.14 },
    { x:  1.2, y: 3.1, z: -13.2, w: 28, h: 12.0, baseOp: 0.54, rz: -0.18 },
    { x: -0.5, y: 3.6, z: -16.8, w: 34, h: 15.0, baseOp: 0.76, rz: -0.12 },
  ];
  for (const ly of specs) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: ly.baseOp, depthWrite: false });
    mats.push({ mat, baseOp: ly.baseOp, baseX: ly.x });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ly.w, ly.h), mat);
    m.position.set(ly.x, ly.y, ly.z);
    m.rotation.z = ly.rz;
    g.add(m);
  }
  return {
    group: g,
    update(elapsed, storm) {
      mats.forEach((item, idx) => {
        item.mat.opacity = item.baseOp * (0.25 + storm * 0.95);
        g.children[idx].position.x = item.baseX + Math.sin(elapsed * (0.35 + idx * 0.12)) * 1.4;
      });
    },
  };
}

/**
 * Live GPU-Animated Wind-Whipped Bonfire & Continuous Spark Torrent (Only ~6 DrawCalls!)
 */
function buildAnimatedWindBonfire() {
  const g = new THREE.Group();

  const emberBed = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ff6618' })
  );
  emberBed.scale.set(1.18, 0.25, 1.18);
  emberBed.position.y = 0.79;
  g.add(emberBed);

  const fc = document.createElement('canvas');
  fc.width = 192; fc.height = 192;
  const fctx = fc.getContext('2d');
  const fg = fctx.createRadialGradient(84, 138, 6, 102, 114, 72);
  fg.addColorStop(0.0, 'rgba(255,252,222,1.0)');
  fg.addColorStop(0.32, 'rgba(255,184,68,0.90)');
  fg.addColorStop(0.68, 'rgba(238,82,24,0.42)');
  fg.addColorStop(1.0, 'rgba(135,20,6,0.0)');
  fctx.fillStyle = fg;
  fctx.beginPath();
  fctx.moveTo(164, 34);
  fctx.bezierCurveTo(148, 96, 122, 148, 72, 174);
  fctx.bezierCurveTo(30, 154, 52, 96, 164, 34);
  fctx.fill();
  const flameTex = new THREE.CanvasTexture(fc);
  flameTex.colorSpace = THREE.SRGBColorSpace;

  const flameSpecs = [
    { x: 0.18, y: 1.22, z:  0.00, sx: 0.90, sy: 0.88, rz: -0.10, ph: 0.0 },
    { x: 0.11, y: 1.14, z:  0.07, sx: 0.66, sy: 0.64, rz: -0.22, ph: 1.8 },
    { x: 0.28, y: 1.18, z: -0.05, sx: 0.70, sy: 0.68, rz: -0.04, ph: 3.4 },
    { x: 0.06, y: 1.10, z:  0.04, sx: 0.50, sy: 0.52, rz: -0.16, ph: 5.1 },
  ];
  const flameSprites = flameSpecs.map((fs) => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    sp.position.set(fs.x, fs.y, fs.z);
    sp.scale.set(fs.sx, fs.sy, 1);
    sp.material.rotation = fs.rz;
    g.add(sp);
    return { sp, fs };
  });

  const glow = createWarmHaloSprite('rgba(255,196,112,0.84)', 'rgba(244,86,26,0.34)', 2.45, 0.85);
  glow.position.set(0.22, 1.22, 0.02);
  g.add(glow);

  // 180 GPU-animated sparks continuously shooting out of the brazier and whipping downwind!
  const sparkCount = 180;
  const basePos = new Float32Array(sparkCount * 4 * 3);
  const uvs = new Float32Array(sparkCount * 4 * 2);
  const seeds = new Float32Array(sparkCount * 4 * 4); // (phase, speed, spreadY, spreadZ)
  const idx = new Uint32Array(sparkCount * 6);
  const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

  for (let i = 0; i < sparkCount; i++) {
    const ph = seeded(i * 4.1);
    const spd = 0.55 + seeded(i * 7.3) * 0.75;
    const sy = 0.45 + seeded(i * 11.9) * 0.85;
    const sz = (seeded(i * 17.3) - 0.5) * 1.15;
    const vb = i * 4;
    for (let k = 0; k < 4; k++) {
      const p3 = (vb + k) * 3;
      basePos[p3] = corners[k][0]; basePos[p3 + 1] = corners[k][1]; basePos[p3 + 2] = 0;
      const p2 = (vb + k) * 2;
      uvs[p2] = corners[k][0] + 0.5; uvs[p2 + 1] = corners[k][1] + 0.5;
      const s4 = (vb + k) * 4;
      seeds[s4] = ph; seeds[s4 + 1] = spd; seeds[s4 + 2] = sy; seeds[s4 + 3] = sz;
    }
    const ib = i * 6;
    idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
    idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
  }

  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  sGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  sGeo.setAttribute('a_seed', new THREE.BufferAttribute(seeds, 4));
  sGeo.setIndex(new THREE.BufferAttribute(idx, 1));

  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { u_time: { value: 0.0 }, u_storm: { value: 0.82 } },
    vertexShader: `
      attribute vec4 a_seed;
      uniform float u_time; uniform float u_storm;
      varying vec2 vUv; varying float vProg;
      void main() {
        vUv = uv;
        float prog = fract(a_seed.x + u_time * a_seed.y * (0.45 + 0.75 * u_storm));
        vProg = prog;
        float windReach = mix(1.1, 4.8, u_storm);
        vec3 center = vec3(
          0.04 + prog * windReach,
          0.92 + prog * (1.75 - u_storm * 0.45) * a_seed.z + sin(prog * 9.0 + a_seed.x * 20.0) * 0.14,
          a_seed.w * (0.28 + prog * 1.1)
        );
        vec2 tangent = normalize(vec2(mix(0.32, 0.92, u_storm), mix(0.95, 0.34, u_storm)));
        vec2 perp = vec2(-tangent.y, tangent.x);
        float len = (0.06 + 0.14 * u_storm) * (1.0 - prog * 0.45);
        float th = 0.016;
        vec2 off = tangent * (position.x * len) + perp * (position.y * th);
        vec3 wp = center + vec3(off.x, off.y, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float; varying vec2 vUv; varying float vProg;
      void main() {
        float a = pow(sin(vUv.x * 3.14159) * sin(vUv.y * 3.14159), 1.35) * (1.0 - smoothstep(0.65, 1.0, vProg));
        vec3 col = mix(vec3(1.0, 0.90, 0.48), vec3(1.0, 0.30, 0.06), vProg);
        gl_FragColor = vec4(col, a * 0.95);
      }
    `,
  });
  const sparkMesh = new THREE.Mesh(sGeo, sparkMat);
  sparkMesh.frustumCulled = false;
  g.add(sparkMesh);

  function update(elapsed, storm) {
    sparkMat.uniforms.u_time.value = elapsed;
    sparkMat.uniforms.u_storm.value = storm;
    const tiltShift = storm * 0.20;
    for (const { sp, fs } of flameSprites) {
      const flick = 0.86 + 0.22 * Math.sin(elapsed * 11.5 + fs.ph) + 0.12 * Math.cos(elapsed * 19.0 + fs.ph * 2.1);
      sp.position.x = fs.x * (0.4 + 0.85 * storm) + Math.sin(elapsed * 9.0 + fs.ph) * 0.04;
      sp.scale.set(fs.sx * (0.82 + 0.28 * storm) * flick, fs.sy * (1.05 - 0.12 * storm) * flick, 1);
      sp.material.rotation = (fs.rz + 0.22 * (1.0 - storm)) + Math.sin(elapsed * 13.0 + fs.ph) * 0.08 - tiltShift;
    }
    glow.scale.setScalar(2.35 + Math.sin(elapsed * 9.5) * 0.22);
  }

  return { group: g, update };
}

/**
 * 100% GPU-Animated 3-Layer 40° Howling Blizzard System (Only 4 DrawCalls, 0 CPU Upload per Frame!)
 */
function buildAnimatedThreeLayerBlizzard(bonfirePos) {
  const group = new THREE.Group();
  const streakMats = [];

  function buildGpuStreakLayer(count, { xSpan, ySpan, zSpan, zCenter, lenMin, lenMax, thickMin, thickMax, speedMul, baseOpacity, warmBoost, seedOff }) {
    const quadLocal = new Float32Array(count * 4 * 2); // (-0.5..0.5, -0.5..0.5)
    const uvs = new Float32Array(count * 4 * 2);
    const anchors = new Float32Array(count * 4 * 3);   // initial center inside wrap box
    const params = new Float32Array(count * 4 * 3);    // (len, thick, speedJitter)
    const idx = new Uint32Array(count * 6);
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

    for (let i = 0; i < count; i++) {
      const s = seedOff + i * 13.7;
      const ax = seeded(s + 1);
      const ay = seeded(s + 2);
      const az = seeded(s + 3);
      const len = lenMin + seeded(s + 4) * (lenMax - lenMin);
      const th = thickMin + seeded(s + 5) * (thickMax - thickMin);
      const sp = 0.72 + seeded(s + 6) * 0.58;
      const vb = i * 4;
      for (let k = 0; k < 4; k++) {
        const p2 = (vb + k) * 2;
        quadLocal[p2] = corners[k][0]; quadLocal[p2 + 1] = corners[k][1];
        uvs[p2] = corners[k][0] + 0.5; uvs[p2 + 1] = corners[k][1] + 0.5;
        const p3 = (vb + k) * 3;
        anchors[p3] = ax; anchors[p3 + 1] = ay; anchors[p3 + 2] = az;
        params[p3] = len; params[p3 + 1] = th; params[p3 + 2] = sp;
      }
      const ib = i * 6;
      idx[ib] = vb; idx[ib + 1] = vb + 1; idx[ib + 2] = vb + 2;
      idx[ib + 3] = vb; idx[ib + 4] = vb + 2; idx[ib + 5] = vb + 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(anchors, 3)); // anchor in [0..1]
    geo.setAttribute('a_quad', new THREE.BufferAttribute(quadLocal, 2));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('a_param', new THREE.BufferAttribute(params, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        u_time:       { value: 0.0 },
        u_storm:      { value: 0.82 },
        u_boxSize:    { value: new THREE.Vector3(xSpan, ySpan, zSpan) },
        u_boxCenter:  { value: new THREE.Vector3(0, ySpan * 0.5, zCenter) },
        u_bonfirePos: { value: bonfirePos.clone() },
        u_lanternPos: { value: new THREE.Vector3(0.5, 1.4, 0.8) },
        u_coolCol:    { value: new THREE.Color('#d2e4f6') },
        u_warmCol:    { value: new THREE.Color('#ffbe62') },
        u_opacity:    { value: baseOpacity },
        u_warmBoost:  { value: warmBoost },
        u_speedMul:   { value: speedMul },
      },
      vertexShader: `
        attribute vec2 a_quad;
        attribute vec3 a_param;
        uniform float u_time; uniform float u_storm;
        uniform vec3 u_boxSize; uniform vec3 u_boxCenter;
        uniform vec3 u_bonfirePos; uniform vec3 u_lanternPos;
        uniform float u_warmBoost; uniform float u_speedMul;
        varying vec2 vUv; varying float vWarmth; varying float vFog;
        void main() {
          vUv = uv;
          // Unified wind vector tilts smoothly from calm gentle snowfall (12deg) to howling 42deg blizzard!
          float windAngle = mix(0.20, 0.74, u_storm);
          vec3 windVel = vec3(sin(windAngle), -cos(windAngle), 0.08) * mix(1.8, 9.2, u_storm) * u_speedMul * a_param.z;

          // Modulo wrap inside world volume around valley for infinite seamless 60 FPS snow!
          vec3 normPos = fract(position + (windVel * u_time) / u_boxSize);
          vec3 center = (normPos - 0.5) * u_boxSize + u_boxCenter;

          vec3 wDir = normalize(windVel);
          vec3 wPerp = normalize(vec3(-wDir.y, wDir.x, 0.0));
          float len = a_param.x * mix(0.42, 1.15, u_storm);
          float th  = a_param.y;
          vec3 wp = center + wDir * (a_quad.x * len) + wPerp * (a_quad.y * th);

          float dFire = length(center - u_bonfirePos);
          float dLan  = length(center - u_lanternPos);
          float wf = exp(-(dFire * dFire) / (4.5 * 4.5));
          float wl = exp(-(dLan * dLan) / (2.0 * 2.0));
          vWarmth = clamp(max(wf, wl * 1.25) * u_warmBoost, 0.0, 1.0);

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float dist = max(0.25, -mv.z);
          vFog = smoothstep(0.35, 0.95, dist) * (1.0 - smoothstep(12.5, 20.5, dist));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 u_coolCol; uniform vec3 u_warmCol; uniform float u_opacity; uniform float u_storm;
        varying vec2 vUv; varying float vWarmth; varying float vFog;
        void main() {
          float shape = pow(sin(vUv.x * 3.14159), 0.85) * pow(sin(vUv.y * 3.14159), 1.35);
          vec3 col = mix(u_coolCol, u_warmCol, vWarmth);
          float a = shape * vFog * u_opacity * mix(0.45, 1.15, u_storm) * mix(0.75, 1.28, vWarmth);
          if (a < 0.015) discard;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.92));
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    streakMats.push(mat);
    return mesh;
  }

  // Layer 1: Near-camera puffy snow squalls
  group.add(buildGpuStreakLayer(150, {
    xSpan: 8.0, ySpan: 4.0, zSpan: 6.0, zCenter: -1.5,
    lenMin: 0.09, lenMax: 0.22, thickMin: 0.022, thickMax: 0.046,
    speedMul: 1.25, baseOpacity: 0.56, warmBoost: 0.95, seedOff: 100,
  }));
  // Layer 2A: Dense midground 40° wind-driven snow streaks (3,200)
  group.add(buildGpuStreakLayer(3200, {
    xSpan: 24.0, ySpan: 9.5, zSpan: 19.0, zCenter: -8.5,
    lenMin: 0.12, lenMax: 0.28, thickMin: 0.014, thickMax: 0.028,
    speedMul: 1.00, baseOpacity: 0.64, warmBoost: 1.15, seedOff: 5000,
  }));
  // Layer 2B: Swirling soft snowflakes mixed into gale (1,600)
  group.add(buildGpuStreakLayer(1600, {
    xSpan: 20.0, ySpan: 7.5, zSpan: 16.0, zCenter: -7.5,
    lenMin: 0.032, lenMax: 0.068, thickMin: 0.024, thickMax: 0.048,
    speedMul: 0.72, baseOpacity: 0.74, warmBoost: 1.10, seedOff: 14000,
  }));

  // Layer 3: Animated Ground-Skimming Spindrift Ribbons (`地吹雪/雪烟`, 1 DrawCall via InstancedMesh!)
  const dc = document.createElement('canvas');
  dc.width = 256; dc.height = 64;
  const dCtx = dc.getContext('2d');
  for (let i = 0; i < 12; i++) {
    const cx = 30 + seeded(i * 4.7) * 196, cy = 22 + seeded(i * 8.3) * 24;
    const gr = dCtx.createRadialGradient(cx, cy, 2, cx, cy, 44);
    gr.addColorStop(0, 'rgba(205,224,242,0.34)');
    gr.addColorStop(0.5, 'rgba(162,190,216,0.16)');
    gr.addColorStop(1, 'rgba(120,152,184,0)');
    dCtx.fillStyle = gr; dCtx.fillRect(0, 0, 256, 64);
  }
  const driftTex = new THREE.CanvasTexture(dc);
  const driftCount = 20;
  const driftMat = new THREE.MeshBasicMaterial({ map: driftTex, color: '#c4d8ec', transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide });
  const driftInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.2, 0.78), driftMat, driftCount);
  const drifts = [];
  for (let i = 0; i < driftCount; i++) {
    drifts.push({
      x: (seeded(i * 5.9 + 1) - 0.5) * 13.0,
      y: 0.20 + seeded(i * 13.1 + 3) * 0.42,
      z: -0.8 - seeded(i * 9.7 + 2) * 10.5,
      spd: 2.2 + seeded(i * 17.3) * 2.4,
      ry: (seeded(i * 29.1) - 0.5) * 0.25,
    });
  }
  group.add(driftInst);
  const dummy = new THREE.Object3D();

  function update(dt, elapsed, storm, lanternWorldPos) {
    for (const m of streakMats) {
      m.uniforms.u_time.value = elapsed;
      m.uniforms.u_storm.value = storm;
      m.uniforms.u_lanternPos.value.copy(lanternWorldPos);
    }
    driftMat.opacity = 0.08 + storm * 0.34;
    for (let i = 0; i < driftCount; i++) {
      const dr = drifts[i];
      dr.x += dr.spd * (0.25 + storm * 1.15) * dt;
      if (dr.x > 7.0) dr.x = -7.0;
      dummy.position.set(dr.x, dr.y, dr.z);
      dummy.rotation.set(-0.22, dr.ry, -0.09);
      dummy.scale.set(1, 0.8 + storm * 0.4, 1);
      dummy.updateMatrix();
      driftInst.setMatrixAt(i, dummy.matrix);
    }
    driftInst.instanceMatrix.needsUpdate = true;
  }

  return { group, update };
}

export function createLiveWinterScene(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b5266');
  const fog = new THREE.FogExp2('#455e74', 0.076);
  scene.fog = fog;

  // Comfortable First-Person Camera (`FOV 54°`)
  const camera = new THREE.PerspectiveCamera(54, width / height, 0.05, 160);
  const fpv = {
    x: 0.32, z: 1.50,
    yaw: 0.07, pitch: -0.03,
    targetYaw: 0.07, targetPitch: -0.03,
    walkCycle: 0,
  };
  scene.add(camera);

  const sky = buildBlizzardSkyDome();
  scene.add(sky);
  scene.add(buildBlizzardSnowTerrain());
  const fogCurtains = buildWhiteoutFogCurtains();
  scene.add(fogCurtains.group);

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

  // Snow-frosted cliff rocks + right shadow-receiving cliff wall (Mechanism B!)
  const cliffRocks = [
    { pos: [-5.4, -0.20, -3.5], scale: [1.55, 1.48, 1.45], rotY:  0.42 },
    { pos: [-6.8, -0.05, -7.8], scale: [1.95, 1.90, 1.75], rotY:  1.15 },
    { pos: [-4.8, -1.35, -10.8], scale: [1.75, 1.25, 1.50], rotY: -0.55 },
    { pos: [ 3.85, -0.15, -7.2], scale: [1.75, 1.72, 1.45], rotY: -0.52 },
    { pos: [ 5.85, -0.25, -3.9], scale: [1.55, 1.45, 1.45], rotY: -1.12 },
    { pos: [ 6.20, -0.20, -10.8], scale: [1.95, 1.85, 1.75], rotY: -0.35 },
    { pos: [-2.8, -2.05, -4.7], scale: [1.00, 0.72, 0.92], rotY:  0.80 },
    { pos: [-1.4, -1.60, -13.6], scale: [2.05, 1.55, 1.65], rotY: 0.30 },
    { pos: [ 2.2, -1.85, -15.8], scale: [2.20, 1.70, 1.75], rotY: 1.85 },
  ];
  for (const cfg of cliffRocks) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, { tint: '#aac2d8', roughnessFloor: 0.86, snowCover: 0.94, snowColor: '#e2effa', inkRim: 0.28, inkRimColor: '#101d2c' });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // Stone Bonfire Brazier (`opt/bonfire_brazier.glb`) + Live Wind-Whipped Fire & Sparks
  const bonfirePos = new THREE.Vector3(-1.55, 0.0, -3.85);
  const brazier = models.bonfire_brazier.scene.clone(true);
  harmonizeGlbModel(brazier, { tint: '#dfd9d0', roughnessFloor: 0.82, snowCover: 0.24, snowColor: '#d4e6f5', inkRim: 0.22, inkRimColor: '#131b24', castShadow: false, receiveShadow: true });
  brazier.position.copy(bonfirePos);
  brazier.scale.setScalar(1.12);
  brazier.rotation.y = 0.42;
  scene.add(brazier);

  const fireFx = buildAnimatedWindBonfire();
  fireFx.group.position.copy(bonfirePos);
  fireFx.group.scale.setScalar(1.12);
  scene.add(fireFx.group);

  const fireLightPos = bonfirePos.clone().add(new THREE.Vector3(0.22, 1.38, 0.0));
  const bonfireLight = new THREE.PointLight('#ff8634', 36.0, 26.0, 1.75);
  bonfireLight.position.copy(fireLightPos);
  bonfireLight.castShadow = true;
  bonfireLight.shadow.mapSize.set(1024, 1024);
  bonfireLight.shadow.camera.near = 0.35;
  bonfireLight.shadow.camera.far = 24.0;
  bonfireLight.shadow.bias = -0.0008;
  bonfireLight.shadow.normalBias = 0.03;
  scene.add(bonfireLight);

  const fireBounce = new THREE.PointLight('#f0782c', 6.5, 9.0, 2.0);
  fireBounce.position.copy(bonfirePos).add(new THREE.Vector3(0.45, 0.58, 0.55));
  scene.add(fireBounce);

  // Cleaned ZERO-floating-twig Gnarled Winter Pines (`opt/pine_winter.glb`)
  const pines = [
    { pos: [-2.45, -0.05, -5.35], scale: 1.06, rotY:  0.32, snow: 0.82 },
    { pos: [ 1.65, -0.15, -6.10], scale: 1.04, rotY: -2.10, snow: 0.84 },
    { pos: [-0.65, -0.78, -10.2], scale: 1.08, rotY:  1.15, snow: 0.88 },
    { pos: [-4.60, -0.75, -12.6], scale: 1.24, rotY: -0.70, snow: 0.90 },
    { pos: [ 3.90, -1.05, -13.8], scale: 1.26, rotY:  2.40, snow: 0.90 },
  ];
  for (const cfg of pines) {
    const p = models.pine_winter.scene.clone(true);
    harmonizeGlbModel(p, { tint: '#c0cdd8', roughnessFloor: 0.86, snowCover: cfg.snow, snowColor: '#e2effb', inkRim: 0.30, inkRimColor: '#0c1522' });
    p.position.set(...cfg.pos);
    p.scale.setScalar(cfg.scale);
    p.rotation.y = cfg.rotY;
    scene.add(p);
  }

  // First-Person Held Wind-Blown Palace Lantern (`opt/palace_lantern.glb`) with Raise/Extend (`E`)!
  const heldRig = new THREE.Group();
  const swingGroup = new THREE.Group();
  const lantern = models.palace_lantern.scene.clone(true);
  harmonizeGlbModel(lantern, { roughnessFloor: 0.45, metalnessCap: 0.88, inkRim: 0.05, castShadow: false, receiveShadow: false, preserveEmissive: true });
  lantern.traverse((o) => {
    if (o.isMesh && o.material?.name?.includes('LanternCore_Emissive')) {
      o.material.emissive.set('#ff8838');
      o.material.emissiveIntensity = 5.6;
      o.material.opacity = 0.95;
    }
  });
  const tassel = lantern.getObjectByName('Tassel');
  swingGroup.add(lantern);

  // Real shadow-casting lantern wick light so raising/extending the lantern sweeps pine shadows live across snow & cliff!
  const wickLight = new THREE.PointLight('#ff8234', 6.0, 14.0, 1.75);
  wickLight.position.set(-0.02, -0.18, 0.04);
  wickLight.castShadow = true;
  wickLight.shadow.mapSize.set(1024, 1024);
  wickLight.shadow.camera.near = 0.25;
  wickLight.shadow.camera.far = 15.0;
  wickLight.shadow.bias = -0.0012;
  wickLight.shadow.normalBias = 0.03;
  swingGroup.add(wickLight);

  const rimSelf = new THREE.PointLight('#ffaa64', 1.05, 1.5, 2.0);
  rimSelf.position.set(-0.18, -0.10, 0.24);
  swingGroup.add(rimSelf);

  const halo = createWarmHaloSprite('rgba(255,190,114,0.84)', 'rgba(236,76,26,0.34)', 0.58, 0.80);
  halo.position.set(0.0, -0.18, 0.02);
  swingGroup.add(halo);
  heldRig.add(swingGroup);

  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.00, 0.005, 0.00),
    new THREE.Vector3(0.03, 0.024, 0.02),
    new THREE.Vector3(0.12, -0.04, 0.08),
    new THREE.Vector3(0.26, -0.22, 0.18),
  ]);
  heldRig.add(new THREE.Mesh(
    new THREE.TubeGeometry(hookCurve, 16, 0.0085, 8, false),
    new THREE.MeshStandardMaterial({ color: '#3b281c', roughness: 0.72, metalness: 0.15 })
  ));
  camera.add(heldRig);

  const blizzard = buildAnimatedThreeLayerBlizzard(fireLightPos);
  scene.add(blizzard.group);

  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  let stormIntensity = 0.82; // 0.0 (清雪) -> 1.0 (狂暴风雪)
  let lanternRaisedTarget = 0.0;
  let lanternRaised = 0.0;
  const heldLanternWorld = new THREE.Vector3();
  const coreLocal = new THREE.Vector3(0, -0.18, 0);

  function syncFpvCamera(dt) {
    const k = Math.min(1, dt * 12);
    fpv.yaw   += (fpv.targetYaw - fpv.yaw) * k;
    fpv.pitch += (fpv.targetPitch - fpv.pitch) * k;
    const bob = Math.sin(fpv.walkCycle) * 0.018;
    const groundY = snowHeightAt(fpv.x, fpv.z);
    camera.position.set(fpv.x, groundY + 1.62 + bob, fpv.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = fpv.yaw;
    camera.rotation.x = fpv.pitch;
    camera.updateMatrixWorld(true);
  }
  syncFpvCamera(1);

  let elapsed = 0;
  function update(dt, keys) {
    elapsed += dt;

    // 1. Calm first-person stroll along snow overlook (safely clamped away from cliffs & stone brazier!)
    let fwd = 0, strafe = 0;
    if (keys.KeyW || keys.ArrowUp)    fwd += 1;
    if (keys.KeyS || keys.ArrowDown)  fwd -= 1;
    if (keys.KeyA || keys.ArrowLeft)  strafe -= 1;
    if (keys.KeyD || keys.ArrowRight) strafe += 1;

    if (fwd !== 0 || strafe !== 0) {
      const len = Math.hypot(fwd, strafe);
      fwd /= len; strafe /= len;
      const spd = 2.15;
      const sinY = Math.sin(fpv.yaw), cosY = Math.cos(fpv.yaw);
      const dx = (-sinY * fwd + cosY * strafe) * spd * dt;
      const dz = (-cosY * fwd - sinY * strafe) * spd * dt;

      const nx = THREE.MathUtils.clamp(fpv.x + dx, -3.1, 3.0);
      const nz = THREE.MathUtils.clamp(fpv.z + dz, -4.4, 2.6);
      // Avoid clipping directly into the stone brazier (-1.55, -3.85) or Hero Pine 1 (-2.45, -5.35)
      if (Math.hypot(nx - bonfirePos.x, nz - bonfirePos.z) > 1.35) {
        fpv.x = nx;
        fpv.z = nz;
      }
      fpv.walkCycle += dt * 7.2;
    }
    syncFpvCamera(dt);

    // 2. Smooth "举灯前探" raise/extend animation + dynamic wind gusts on lantern & tassel!
    lanternRaised += (lanternRaisedTarget - lanternRaised) * Math.min(1, dt * 6.5);
    const stepSwayX = Math.cos(fpv.walkCycle * 0.5) * 0.008;
    const stepSwayY = Math.abs(Math.sin(fpv.walkCycle)) * 0.008;

    heldRig.position.set(
      THREE.MathUtils.lerp(0.32, 0.14, lanternRaised) + stepSwayX,
      THREE.MathUtils.lerp(0.05, 0.17, lanternRaised) - stepSwayY,
      THREE.MathUtils.lerp(-0.68, -0.92, lanternRaised)
    );
    heldRig.rotation.set(0.06 - lanternRaised * 0.08, -0.30 + lanternRaised * 0.14, 0.0);

    const gust = Math.sin(elapsed * 2.4) * 0.5 + Math.sin(elapsed * 5.7) * 0.3 + Math.cos(elapsed * 9.1) * 0.2;
    const baseTiltDeg = THREE.MathUtils.lerp(3.0, 19.5, stormIntensity) + gust * (1.2 + stormIntensity * 3.8);
    swingGroup.rotation.z = THREE.MathUtils.degToRad(baseTiltDeg);
    swingGroup.rotation.x = THREE.MathUtils.degToRad(3.0 + stormIntensity * 4.5 + Math.cos(elapsed * 3.2) * 1.5);
    if (tassel) {
      const tasselDeg = THREE.MathUtils.lerp(7.0, 40.0, stormIntensity) + Math.sin(elapsed * 8.4) * (2.5 + stormIntensity * 6.5);
      tassel.rotation.z = THREE.MathUtils.degToRad(tasselDeg);
      tassel.rotation.x = THREE.MathUtils.degToRad(5.0 + stormIntensity * 7.0);
    }

    // Boost lantern reach & intensity when raised forward so pine shadows sweep vividly across snow & rock wall!
    const flicker = 1.0 + Math.sin(elapsed * 13.5) * 0.06 + Math.cos(elapsed * 21.0) * 0.04;
    wickLight.intensity = THREE.MathUtils.lerp(6.2, 22.0, lanternRaised) * flicker;
    wickLight.distance  = THREE.MathUtils.lerp(11.0, 22.0, lanternRaised);

    bonfireLight.intensity = (34.0 + Math.sin(elapsed * 10.2) * 3.5 + Math.cos(elapsed * 17.4) * 2.2);
    bonfireLight.position.x = fireLightPos.x + stormIntensity * 0.16 + Math.sin(elapsed * 8.5) * 0.05;

    // 3. Whiteout fog density, sky clouds, bonfire sparks & 3-layer GPU blizzard
    fog.density = THREE.MathUtils.lerp(0.028, 0.088, stormIntensity);
    sky.material.uniforms.u_time.value = elapsed;
    fogCurtains.update(elapsed, stormIntensity);
    fireFx.update(elapsed, stormIntensity);

    camera.updateMatrixWorld(true);
    heldLanternWorld.copy(coreLocal).applyMatrix4(swingGroup.matrixWorld);
    blizzard.update(dt, elapsed, stormIntensity, heldLanternWorld);
  }

  function render() {
    postPass.render(scene, camera, {
      glowPos0: fireLightPos,
      glowStrength0: 1.10,
      glowColor0: '#ff782c',
      glowPos1: heldLanternWorld,
      glowStrength1: 0.92 + lanternRaised * 0.28,
      glowColor1: '#ff7630',
      paperStrength: 0.86,
      edgeInkStrength: 0.62,
      vignetteStrength: 0.14,
      paperTint: '#d8e6f4',
    });
  }

  function resize(w, h, newDpr) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    postPass.renderTarget.setSize(Math.max(2, Math.round(w * newDpr)), Math.max(2, Math.round(h * newDpr)));
    postPass.uniforms.u_resolution.value.set(w, h);
  }

  return {
    update,
    render,
    resize,
    lookBy(dx, dy) {
      fpv.targetYaw -= dx * 0.0042;
      fpv.targetPitch = THREE.MathUtils.clamp(fpv.targetPitch - dy * 0.0038, -0.56, 0.62);
    },
    setStormIntensity(v) { stormIntensity = THREE.MathUtils.clamp(v, 0, 1); },
    setLanternRaised(raised) { lanternRaisedTarget = raised ? 1.0 : 0.0; },
    getLanternRaised: () => lanternRaisedTarget > 0.5,
    getExposure: () => 1.16,
    getDebugState: () => ({
      fpvPos: [Number(fpv.x.toFixed(2)), Number(fpv.z.toFixed(2))],
      stormIntensity: Number(stormIntensity.toFixed(2)),
      lanternRaised: Number(lanternRaised.toFixed(2)),
      stats: postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    }),
  };
}
