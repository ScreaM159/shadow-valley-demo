/**
 * 《影谷长卷》卷四 · 冬夜 60FPS 高性能视觉与 GPU 特效模块 (`src/fullgame/winter/winterFx.mjs`)
 *
 * 严格遵循性能大减负契约：
 *  - 移除沉重的 4×MSAA 离屏 FBO 后处理，主相机直出 `antialias: true`
 *  - 40° 斜吹 3 层暴风雪全 GPU 合批（仅 3 DrawCalls，每帧 0 顶点上传）
 *  - 吹斜/定风动态石篝火 + GPU 火星洪流（仅 5 DrawCalls）
 *  - 单网格精模（`cliff_rock.glb`, 背景 `pine_winter.glb`）自动转为 `InstancedMesh`（各 1 DrawCall！）
 */

import * as THREE from '../../../vendor/three.module.min.js';

export function seeded(n) {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Harmonize GLB materials into Fan Kuan Song-dynasty snow-ink aesthetics.
 */
export function harmonizeWinterMaterial(origMat, {
  tint = null,
  roughnessFloor = 0.82,
  metalnessCap = 0.25,
  snowCover = 0.0,
  snowColor = '#e2effb',
  inkRim = 0.26,
  inkRimColor = '#0e1824',
  preserveEmissive = true,
} = {}) {
  const mat = origMat.clone();
  const isEmissive = preserveEmissive && (mat.emissiveIntensity > 0.4 || mat.name.includes('Emissive'));
  if (isEmissive) return mat;

  if (tint) mat.color.multiply(new THREE.Color(tint));
  mat.roughness = Math.max(roughnessFloor, mat.roughness);
  mat.metalness = Math.min(metalnessCap, mat.metalness);

  if (snowCover > 0.001 || inkRim > 0.001) {
    const snowCol = new THREE.Color(snowColor);
    const rimCol = new THREE.Color(inkRimColor);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.u_snowCover = { value: snowCover };
      shader.uniforms.u_snowColor = { value: snowCol };
      shader.uniforms.u_inkRim = { value: inkRim };
      shader.uniforms.u_inkRimColor = { value: rimCol };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vSvWorldNormal;
           varying vec3 vSvWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 svWp = vec4(transformed, 1.0);
           mat3 svNMat = mat3(modelMatrix);
           #ifdef USE_INSTANCING
             svWp = instanceMatrix * svWp;
             svNMat = mat3(modelMatrix) * mat3(instanceMatrix);
           #endif
           svWp = modelMatrix * svWp;
           vSvWorldPos = svWp.xyz;
           vSvWorldNormal = normalize(svNMat * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float u_snowCover;
           uniform vec3 u_snowColor;
           uniform float u_inkRim;
           uniform vec3 u_inkRimColor;
           varying vec3 vSvWorldNormal;
           varying vec3 vSvWorldPos;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           if (u_snowCover > 0.001) {
             float upMask = smoothstep(0.30, 0.78, vSvWorldNormal.y);
             float drift = 0.5 + 0.5 * sin(vSvWorldPos.x * 2.5 + vSvWorldPos.z * 2.1);
             float snowAmt = clamp(upMask * (0.72 + 0.36 * drift) * u_snowCover, 0.0, 0.93);
             diffuseColor.rgb = mix(diffuseColor.rgb, u_snowColor, snowAmt);
           }`
        )
        .replace(
          '#include <dithering_fragment>',
          `if (u_inkRim > 0.001) {
             vec3 svV = normalize(cameraPosition - vSvWorldPos);
             float rim = pow(1.0 - abs(dot(normalize(vSvWorldNormal), svV)), 2.7);
             gl_FragColor.rgb = mix(gl_FragColor.rgb, u_inkRimColor, rim * u_inkRim);
           }
           #include <dithering_fragment>`
        );
    };
    mat.customProgramCacheKey = () => `sv_win_${snowCover.toFixed(2)}_${inkRim.toFixed(2)}`;
  }
  return mat;
}

export function harmonizeWinterGlb(root, opts = {}) {
  const { castShadow = false, receiveShadow = true, ...matOpts } = opts;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => harmonizeWinterMaterial(m, matOpts));
    } else if (obj.material) {
      obj.material = harmonizeWinterMaterial(obj.material, matOpts);
    }
  });
  return root;
}

/**
 * Collapse multiple placements of a 1-primitive `.glb` (`cliff_rock.glb`, background `pine_winter.glb`)
 * into a single 1-DrawCall `THREE.InstancedMesh` while preserving exact internal node transforms!
 */
export function buildInstancedGlbMesh(glbAsset, placements, opts = {}) {
  let srcMesh = null;
  glbAsset.scene.updateMatrixWorld(true);
  glbAsset.scene.traverse((o) => {
    if (!srcMesh && o.isMesh) srcMesh = o;
  });
  if (!srcMesh || placements.length === 0) return null;

  const localMat = srcMesh.matrixWorld.clone();
  const mat = harmonizeWinterMaterial(srcMesh.material, opts);
  const inst = new THREE.InstancedMesh(srcMesh.geometry, mat, placements.length);
  inst.castShadow = Boolean(opts.castShadow);
  inst.receiveShadow = opts.receiveShadow ?? true;

  const dummy = new THREE.Object3D();
  const finalM = new THREE.Matrix4();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.pos[0], p.pos[1], p.pos[2]);
    dummy.rotation.set(p.rotX || 0, p.rotY || 0, p.rotZ || 0);
    if (Array.isArray(p.scale)) {
      dummy.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    } else {
      dummy.scale.setScalar(p.scale ?? 1);
    }
    dummy.updateMatrix();
    finalM.multiplyMatrices(dummy.matrix, localMat);
    inst.setMatrixAt(i, finalM);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

export function createWarmHaloSprite(innerRgba, midRgba, size = 1.0, opacity = 0.88) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.38, midRgba);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sp.scale.set(size, size, 1);
  return sp;
}

export function buildBlizzardSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#040a12') },
      u_mid: { value: new THREE.Color('#0c1a2a') },
      u_horiz: { value: new THREE.Color('#1a2f44') },
      u_time: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 u_zenith;
      uniform vec3 u_mid;
      uniform vec3 u_horiz;
      uniform float u_time;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(0.0, 0.28, h));
        col = mix(col, u_zenith, smoothstep(0.24, 0.80, h));
        float overcast = smoothstep(0.0, 0.55, h) * (1.0 - smoothstep(0.45, 0.92, h));
        float squall = sin(d.x * 7.2 + d.y * 8.6 - u_time * 0.42) * cos(d.z * 5.0 - d.x * 3.8 + u_time * 0.24);
        col += vec3(0.07, 0.12, 0.18) * smoothstep(-0.2, 0.9, squall) * overcast * 0.40;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(95, 20, 12), mat);
}

/**
 * 15m Whiteout Fog Curtains (`15m 浓雾白障`, only 2 DrawCalls!)
 */
export function buildWhiteoutFogCurtains() {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 20; i++) {
    const cx = 32 + seeded(i * 3.1) * 192;
    const cy = 24 + seeded(i * 7.3) * 80;
    const rx = 38 + seeded(i * 11.7) * 60;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    grad.addColorStop(0, 'rgba(38, 62, 88, 0.36)');
    grad.addColorStop(0.55, 'rgba(24, 42, 62, 0.20)');
    grad.addColorStop(1, 'rgba(14, 26, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rx, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  const specs = [
    { x: -0.8, y: 2.8, z: -11.5, w: 28, h: 11.5, baseOp: 0.42, rz: -0.14 },
    { x: 0.6, y: 3.5, z: -15.4, w: 36, h: 14.5, baseOp: 0.74, rz: -0.16 },
  ];
  const items = specs.map((ly) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: ly.baseOp,
      depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ly.w, ly.h), mat);
    m.position.set(ly.x, ly.y, ly.z);
    m.rotation.z = ly.rz;
    g.add(m);
    return { mesh: m, mat, baseOp: ly.baseOp, baseX: ly.x };
  });

  return {
    group: g,
    update(elapsed, storm) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        it.mat.opacity = it.baseOp * (0.32 + storm * 0.88);
        it.mesh.position.x = it.baseX + Math.sin(elapsed * (0.34 + i * 0.14)) * 1.35;
      }
    },
  };
}

/**
 * 100% GPU-Animated 40° 3-Layer Howling Blizzard (`3` DrawCalls total:
 *   1. Near + Mid 40° Snow Streaks merged GPU quad cloud
 *   2. Swirling Soft Snowflakes GPU quad cloud
 *   3. Ground-Skimming Spindrift `InstancedMesh`)
 */
export function buildGpuThreeLayerBlizzard(quality = 'smooth') {
  const group = new THREE.Group();
  const streakMats = [];

  function makeGpuSnowCloud(count, cfg) {
    const quadLocal = new Float32Array(count * 4 * 2);
    const uvs = new Float32Array(count * 4 * 2);
    const anchors = new Float32Array(count * 4 * 3);
    const params = new Float32Array(count * 4 * 3);
    const idx = new Uint32Array(count * 6);
    const corners = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ];

    for (let i = 0; i < count; i++) {
      const s = cfg.seedOff + i * 13.7;
      const ax = seeded(s + 1);
      const ay = seeded(s + 2);
      const az = seeded(s + 3);
      const isNear = i < (cfg.nearCount || 0);
      const len = isNear
        ? 0.18 + seeded(s + 4) * 0.26
        : cfg.lenMin + seeded(s + 4) * (cfg.lenMax - cfg.lenMin);
      const th = isNear
        ? 0.022 + seeded(s + 5) * 0.028
        : cfg.thickMin + seeded(s + 5) * (cfg.thickMax - cfg.thickMin);
      const sp = (0.76 + seeded(s + 6) * 0.58) * (isNear ? 1.28 : 1.0);
      const vb = i * 4;
      for (let k = 0; k < 4; k++) {
        const p2 = (vb + k) * 2;
        quadLocal[p2] = corners[k][0];
        quadLocal[p2 + 1] = corners[k][1];
        uvs[p2] = corners[k][0] + 0.5;
        uvs[p2 + 1] = corners[k][1] + 0.5;
        const p3 = (vb + k) * 3;
        anchors[p3] = ax;
        anchors[p3 + 1] = ay;
        anchors[p3 + 2] = az;
        params[p3] = len;
        params[p3 + 1] = th;
        params[p3 + 2] = sp;
      }
      const ib = i * 6;
      idx[ib] = vb;
      idx[ib + 1] = vb + 1;
      idx[ib + 2] = vb + 2;
      idx[ib + 3] = vb;
      idx[ib + 4] = vb + 2;
      idx[ib + 5] = vb + 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(anchors, 3));
    geo.setAttribute('a_quad', new THREE.BufferAttribute(quadLocal, 2));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('a_param', new THREE.BufferAttribute(params, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        u_time: { value: 0.0 },
        u_storm: { value: 0.84 },
        u_boxSize: { value: new THREE.Vector3(cfg.xSpan, cfg.ySpan, cfg.zSpan) },
        u_boxCenter: { value: new THREE.Vector3(0, cfg.ySpan * 0.45, cfg.zCenter) },
        u_bonfirePos: { value: new THREE.Vector3(0, -50, 0) },
        u_lanternPos: { value: new THREE.Vector3(0, 1.5, 2) },
        u_coolCol: { value: new THREE.Color('#9ab8d8') },
        u_warmCol: { value: new THREE.Color('#ff9d3b') },
        u_opacity: { value: cfg.baseOpacity },
        u_speedMul: { value: cfg.speedMul },
      },
      vertexShader: `
        attribute vec2 a_quad;
        attribute vec3 a_param;
        uniform float u_time;
        uniform float u_storm;
        uniform vec3 u_boxSize;
        uniform vec3 u_boxCenter;
        uniform vec3 u_bonfirePos;
        uniform vec3 u_lanternPos;
        uniform float u_speedMul;
        varying vec2 vUv;
        varying float vWarmth;
        varying float vFog;
        void main() {
          vUv = uv;
          // 40 deg (0.70 rad) howling wind slant in blizzard, calming when sheltered
          float windAngle = mix(0.24, 0.72, u_storm);
          vec3 windVel = vec3(sin(windAngle), -cos(windAngle), 0.09) * mix(2.1, 9.0, u_storm) * u_speedMul * a_param.z;
          vec3 normPos = fract(position + (windVel * u_time) / u_boxSize);
          vec3 center = (normPos - 0.5) * u_boxSize + u_boxCenter;

          vec3 wDir = normalize(windVel);
          vec3 wPerp = normalize(vec3(-wDir.y, wDir.x, 0.0));
          float len = a_param.x * mix(0.46, 1.16, u_storm);
          vec3 wp = center + wDir * (a_quad.x * len) + wPerp * (a_quad.y * a_param.y);

          float dFire = length(center - u_bonfirePos);
          float dLan = length(center - u_lanternPos);
          float wf = exp(-(dFire * dFire) / 22.0);
          float wl = exp(-(dLan * dLan) / 7.5);
          vWarmth = clamp(max(wf * 1.15, wl * 1.35), 0.0, 1.0);

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float dist = max(0.2, -mv.z);
          vFog = smoothstep(0.26, 0.78, dist) * (1.0 - smoothstep(12.5, 20.0, dist));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 u_coolCol;
        uniform vec3 u_warmCol;
        uniform float u_opacity;
        uniform float u_storm;
        varying vec2 vUv;
        varying float vWarmth;
        varying float vFog;
        void main() {
          float shape = pow(sin(vUv.x * 3.14159), 0.85) * pow(sin(vUv.y * 3.14159), 1.35);
          vec3 col = mix(u_coolCol, u_warmCol, vWarmth);
          float a = shape * vFog * u_opacity * mix(0.52, 1.14, u_storm) * mix(0.78, 1.28, vWarmth);
          if (a < 0.018) discard;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.92));
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    streakMats.push(mat);
    return mesh;
  }

  const densityScale = quality === 'fine' ? 1.15 : 0.92;
  // Layer 1 + 2A: Near motion-blurred slashes + dense 40° wind-driven snow streaks (1 DrawCall!)
  group.add(
    makeGpuSnowCloud(Math.round(4200 * densityScale), {
      nearCount: 280,
      xSpan: 20.0,
      ySpan: 8.5,
      zSpan: 17.0,
      zCenter: -2.0,
      lenMin: 0.16,
      lenMax: 0.36,
      thickMin: 0.015,
      thickMax: 0.030,
      speedMul: 1.06,
      baseOpacity: 0.76,
      seedOff: 1200,
    })
  );

  // Layer 2B: Soft swirling snowflakes (1 DrawCall!)
  group.add(
    makeGpuSnowCloud(Math.round(1800 * densityScale), {
      nearCount: 0,
      xSpan: 18.0,
      ySpan: 7.2,
      zSpan: 15.5,
      zCenter: -2.2,
      lenMin: 0.036,
      lenMax: 0.076,
      thickMin: 0.026,
      thickMax: 0.052,
      speedMul: 0.76,
      baseOpacity: 0.78,
      seedOff: 9400,
    })
  );

  // Layer 3: Ground-skimming Spindrift Ribbons (`地吹雪烟`, 1 DrawCall InstancedMesh!)
  const dc = document.createElement('canvas');
  dc.width = 256;
  dc.height = 64;
  const dCtx = dc.getContext('2d');
  for (let i = 0; i < 11; i++) {
    const cx = 28 + seeded(i * 4.7) * 200;
    const cy = 22 + seeded(i * 8.3) * 22;
    const gr = dCtx.createRadialGradient(cx, cy, 2, cx, cy, 44);
    gr.addColorStop(0, 'rgba(208,228,246,0.34)');
    gr.addColorStop(0.5, 'rgba(164,192,218,0.16)');
    gr.addColorStop(1, 'rgba(120,152,184,0)');
    dCtx.fillStyle = gr;
    dCtx.fillRect(0, 0, 256, 64);
  }
  const driftTex = new THREE.CanvasTexture(dc);
  const driftCount = 16;
  const driftMat = new THREE.MeshBasicMaterial({
    map: driftTex,
    color: '#6b8eae',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const driftInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.0, 0.75), driftMat, driftCount);
  driftInst.frustumCulled = false;
  const drifts = [];
  for (let i = 0; i < driftCount; i++) {
    drifts.push({
      x: (seeded(i * 5.9 + 1) - 0.5) * 14.0,
      y: 0.16 + seeded(i * 13.1 + 3) * 0.36,
      z: 3.5 - seeded(i * 9.7 + 2) * 12.0,
      spd: 2.1 + seeded(i * 17.3) * 2.3,
      ry: (seeded(i * 29.1) - 0.5) * 0.25,
    });
  }
  group.add(driftInst);
  const dummy = new THREE.Object3D();

  return {
    group,
    setBonfirePos(pos) {
      for (const m of streakMats) {
        if (pos) m.uniforms.u_bonfirePos.value.copy(pos);
        else m.uniforms.u_bonfirePos.value.set(0, -50, 0);
      }
    },
    update(dt, elapsed, storm, lanternWorldPos, playerZ = 0) {
      for (const m of streakMats) {
        m.uniforms.u_time.value = elapsed;
        m.uniforms.u_storm.value = storm;
        m.uniforms.u_lanternPos.value.copy(lanternWorldPos);
        m.uniforms.u_boxCenter.value.z = playerZ - 3.2;
      }
      driftMat.opacity = 0.09 + storm * 0.32;
      for (let i = 0; i < driftCount; i++) {
        const dr = drifts[i];
        dr.x += dr.spd * (0.28 + storm * 1.1) * dt;
        if (dr.x > 7.2) dr.x = -7.2;
        dummy.position.set(dr.x, dr.y, dr.z);
        dummy.rotation.set(-0.2, dr.ry, -0.09);
        dummy.scale.set(1, 0.78 + storm * 0.42, 1);
        dummy.updateMatrix();
        driftInst.setMatrixAt(i, dummy.matrix);
      }
      driftInst.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Wind-Responsive Stone Bonfire Fire & GPU Spark Torrent (`5` DrawCalls!)
 * Responds dramatically when wind-screens block the gale (`storm` 0.92 -> 0.28):
 *  - Wind-battered (`storm > 0.7`): flames lean 40° sideways & flicker erratically; sparks whip horizontally
 *  - Wind-stabilized (`storm <= 0.35`): flames surge tall, upright & bright warm gold; sparks rise straight skyward!
 */
export function buildAnimatedWindBonfire() {
  const g = new THREE.Group();

  const emberBed = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ff6a1c' })
  );
  emberBed.scale.set(1.18, 0.25, 1.18);
  emberBed.position.y = 0.79;
  g.add(emberBed);

  const fc = document.createElement('canvas');
  fc.width = 160;
  fc.height = 160;
  const fctx = fc.getContext('2d');
  const fg = fctx.createRadialGradient(78, 118, 5, 84, 96, 62);
  fg.addColorStop(0.0, 'rgba(255,252,224,1.0)');
  fg.addColorStop(0.34, 'rgba(255,186,68,0.92)');
  fg.addColorStop(0.70, 'rgba(238,84,24,0.44)');
  fg.addColorStop(1.0, 'rgba(135,20,6,0.0)');
  fctx.fillStyle = fg;
  fctx.beginPath();
  fctx.moveTo(86, 18);
  fctx.bezierCurveTo(126, 72, 118, 130, 80, 148);
  fctx.bezierCurveTo(42, 130, 44, 72, 86, 18);
  fctx.fill();
  const flameTex = new THREE.CanvasTexture(fc);
  flameTex.colorSpace = THREE.SRGBColorSpace;

  const flameSpecs = [
    { x: 0.06, y: 1.22, z: 0.0, sx: 0.88, sy: 0.94, ph: 0.0 },
    { x: 0.14, y: 1.15, z: 0.05, sx: 0.68, sy: 0.72, ph: 2.1 },
  ];
  const flames = flameSpecs.map((fs) => {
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
    g.add(sp);
    return { sp, fs };
  });

  const glow = createWarmHaloSprite('rgba(255,198,116,0.88)', 'rgba(244,88,26,0.36)', 2.45, 0.88);
  glow.position.set(0.10, 1.24, 0.02);
  g.add(glow);

  const sparkCount = 150;
  const basePos = new Float32Array(sparkCount * 4 * 3);
  const uvs = new Float32Array(sparkCount * 4 * 2);
  const seeds = new Float32Array(sparkCount * 4 * 4);
  const idx = new Uint32Array(sparkCount * 6);
  const corners = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];

  for (let i = 0; i < sparkCount; i++) {
    const ph = seeded(i * 4.1);
    const spd = 0.55 + seeded(i * 7.3) * 0.72;
    const sy = 0.55 + seeded(i * 11.9) * 0.85;
    const sz = (seeded(i * 17.3) - 0.5) * 0.95;
    const vb = i * 4;
    for (let k = 0; k < 4; k++) {
      const p3 = (vb + k) * 3;
      basePos[p3] = corners[k][0];
      basePos[p3 + 1] = corners[k][1];
      basePos[p3 + 2] = 0;
      const p2 = (vb + k) * 2;
      uvs[p2] = corners[k][0] + 0.5;
      uvs[p2 + 1] = corners[k][1] + 0.5;
      const s4 = (vb + k) * 4;
      seeds[s4] = ph;
      seeds[s4 + 1] = spd;
      seeds[s4 + 2] = sy;
      seeds[s4 + 3] = sz;
    }
    const ib = i * 6;
    idx[ib] = vb;
    idx[ib + 1] = vb + 1;
    idx[ib + 2] = vb + 2;
    idx[ib + 3] = vb;
    idx[ib + 4] = vb + 2;
    idx[ib + 5] = vb + 3;
  }

  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  sGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  sGeo.setAttribute('a_seed', new THREE.BufferAttribute(seeds, 4));
  sGeo.setIndex(new THREE.BufferAttribute(idx, 1));

  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { u_time: { value: 0.0 }, u_storm: { value: 0.85 } },
    vertexShader: `
      attribute vec4 a_seed;
      uniform float u_time;
      uniform float u_storm;
      varying vec2 vUv;
      varying float vProg;
      void main() {
        vUv = uv;
        float prog = fract(a_seed.x + u_time * a_seed.y * (0.52 + 0.65 * u_storm));
        vProg = prog;
        float windReach = mix(0.35, 4.4, u_storm);
        float riseReach = mix(2.65, 1.35, u_storm);
        vec3 center = vec3(
          0.02 + prog * windReach + sin(prog * 8.0 + a_seed.x * 16.0) * 0.12,
          0.90 + prog * riseReach * a_seed.z,
          a_seed.w * (0.24 + prog * 0.85)
        );
        vec2 tangent = normalize(vec2(mix(0.14, 0.92, u_storm), mix(0.99, 0.36, u_storm)));
        vec2 perp = vec2(-tangent.y, tangent.x);
        float len = (0.07 + 0.12 * u_storm) * (1.0 - prog * 0.4);
        vec2 off = tangent * (position.x * len) + perp * (position.y * 0.017);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(center + vec3(off, 0.0), 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      varying float vProg;
      void main() {
        float a = pow(sin(vUv.x * 3.14159) * sin(vUv.y * 3.14159), 1.3) * (1.0 - smoothstep(0.65, 1.0, vProg));
        vec3 col = mix(vec3(1.0, 0.92, 0.52), vec3(1.0, 0.32, 0.08), vProg);
        gl_FragColor = vec4(col, a * 0.95);
      }
    `,
  });
  const sparkMesh = new THREE.Mesh(sGeo, sparkMat);
  sparkMesh.frustumCulled = false;
  g.add(sparkMesh);

  return {
    group: g,
    update(elapsed, localStorm) {
      sparkMat.uniforms.u_time.value = elapsed;
      sparkMat.uniforms.u_storm.value = localStorm;
      const calm = 1.0 - localStorm;
      for (const { sp, fs } of flames) {
        const erratic = localStorm * (0.26 * Math.sin(elapsed * 16.0 + fs.ph) + 0.16 * Math.cos(elapsed * 25.0));
        const steady = calm * (0.08 * Math.sin(elapsed * 7.5 + fs.ph));
        const flick = 0.88 + erratic + steady;
        sp.position.x = fs.x + localStorm * 0.24 + Math.sin(elapsed * 10.0 + fs.ph) * 0.035;
        sp.position.y = fs.y + calm * 0.22;
        sp.scale.set(
          fs.sx * (0.85 + calm * 0.28) * Math.max(0.55, flick),
          fs.sy * (0.78 + calm * 0.52) * Math.max(0.55, flick),
          1
        );
        sp.material.rotation = -localStorm * 0.56 + Math.sin(elapsed * 12.0 + fs.ph) * (0.04 + localStorm * 0.10);
      }
      glow.scale.setScalar((2.2 + calm * 0.85) + Math.sin(elapsed * 9.0) * 0.18);
    },
  };
}

/**
 * Procedural Song-ink twisted pine trunk & frost-bridge texture for Mechanism A & B shadow paths.
 */
export function buildPineShadowBridgeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  // Soft ink aura
  const aura = ctx.createLinearGradient(0, 0, 256, 0);
  aura.addColorStop(0.0, 'rgba(12,22,34,0)');
  aura.addColorStop(0.26, 'rgba(14,24,36,0.58)');
  aura.addColorStop(0.5, 'rgba(10,18,28,0.94)');
  aura.addColorStop(0.74, 'rgba(14,24,36,0.58)');
  aura.addColorStop(1.0, 'rgba(12,22,34,0)');
  ctx.fillStyle = aura;

  ctx.beginPath();
  ctx.moveTo(86, 508);
  ctx.bezierCurveTo(64, 370, 166, 240, 108, 12);
  ctx.lineTo(156, 12);
  ctx.bezierCurveTo(208, 240, 114, 370, 170, 508);
  ctx.closePath();
  ctx.fill();

  // Gnarled side boughs along the shadow trunk
  ctx.strokeStyle = 'rgba(10, 17, 26, 0.88)';
  ctx.lineCap = 'round';
  const boughs = [
    [122, 410, 42, 355, 18],
    [136, 330, 218, 275, 16],
    [132, 225, 44, 170, 15],
    [128, 125, 212, 74, 14],
  ];
  for (const [x0, y0, x1, y1, w] of boughs) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 - 18, x1, y1);
    ctx.stroke();
    // Pine needle clusters
    ctx.fillStyle = 'rgba(11, 19, 30, 0.72)';
    ctx.beginPath();
    ctx.ellipse(x1, y1, 28, 14, (x1 > 128 ? 0.25 : -0.25), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dynamic CanvasTexture for Level 4-3's giant Wind-Snow Spirit-Wall (`风雪照壁`),
 * rendering the 3 openwork pine shadow fragments + side-lantern halo & bough in real time!
 */
export function createSpiritWallShadowPainter() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let lastKey = '';

  function redraw(screen0, screen1, screen2, hookLit, fused) {
    const key = `${screen0}_${screen1}_${screen2}_${hookLit ? 1 : 0}_${fused ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;

    // Snow-frosted pale Xuan stone background
    const bg = ctx.createLinearGradient(0, 0, 0, 384);
    bg.addColorStop(0, '#c7d9ea');
    bg.addColorStop(0.55, '#d7e5f2');
    bg.addColorStop(1, '#abc2d8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 384);

    // Subtle axe-cut stone texture (`大斧劈皴`)
    ctx.fillStyle = 'rgba(46, 68, 90, 0.08)';
    for (let i = 0; i < 26; i++) {
      const x = seeded(i * 5.1) * 480;
      const y = seeded(i * 9.3) * 350;
      ctx.fillRect(x, y, 28 + seeded(i * 2.7) * 54, 3 + seeded(i * 4.3) * 8);
    }

    // Warm bonfire & side-lantern glow projected onto the snow wall
    const fireGlow = ctx.createRadialGradient(256, 236, 16, 256, 220, 220);
    fireGlow.addColorStop(0, fused ? 'rgba(255, 198, 122, 0.56)' : 'rgba(255, 168, 92, 0.30)');
    fireGlow.addColorStop(1, 'rgba(255, 140, 64, 0)');
    ctx.fillStyle = fireGlow;
    ctx.fillRect(0, 0, 512, 384);

    const drawSegment = (notch, ox, oy, rotOff, drawFn) => {
      const aligned = notch === 1;
      const deltaIdx = notch === 0 ? -1 : notch === 2 ? 1 : 0;
      ctx.save();
      ctx.translate(ox + deltaIdx * 48, oy + Math.abs(deltaIdx) * 18);
      ctx.rotate(deltaIdx * rotOff);
      ctx.globalAlpha = aligned ? 0.92 : 0.48;
      ctx.strokeStyle = fused ? '#141e28' : aligned ? '#182430' : '#33485c';
      ctx.fillStyle = fused ? '#141e28' : aligned ? '#182430' : '#33485c';
      drawFn(ctx);
      if (aligned) {
        ctx.strokeStyle = fused ? 'rgba(232, 164, 72, 0.65)' : 'rgba(210, 92, 58, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    };

    // Piece 0 (Left screen): Gnarled roots & lower crag (`苍根`)
    drawSegment(screen0, 240, 326, 0.34, (g) => {
      g.lineWidth = 22;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-72, 44);
      g.quadraticCurveTo(-24, 6, 8, -36);
      g.moveTo(46, 46);
      g.quadraticCurveTo(18, 12, 4, -36);
      g.stroke();
    });

    // Piece 1 (Center screen): Monumental twisted main trunk (`盘干`)
    drawSegment(screen1, 252, 212, -0.32, (g) => {
      g.lineWidth = 24;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-6, 82);
      g.bezierCurveTo(-36, 30, 34, -22, -4, -78);
      g.stroke();
      g.lineWidth = 13;
      g.beginPath();
      g.moveTo(-12, 14);
      g.quadraticCurveTo(-76, -8, -118, -24);
      g.stroke();
    });

    // Piece 2 (Right screen): Sweeping wintry pine crown (`寒冠`)
    drawSegment(screen2, 254, 108, 0.36, (g) => {
      g.lineWidth = 16;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-8, 30);
      g.quadraticCurveTo(-48, -18, -126, -26);
      g.moveTo(-6, 24);
      g.quadraticCurveTo(22, -26, 86, -34);
      g.stroke();
      for (const [cx, cy, rx, ry] of [
        [-116, -32, 48, 18],
        [-38, -42, 54, 20],
        [68, -38, 52, 19],
      ]) {
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
      }
    });

    // Piece 3 (Side Bronze Hook Palace Lantern): Warm cinnabar moon-halo & eastern twin bough
    if (hookLit || fused) {
      ctx.save();
      ctx.strokeStyle = '#16202b';
      ctx.fillStyle = '#16202b';
      ctx.lineCap = 'round';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(254, 196);
      ctx.quadraticCurveTo(332, 170, 398, 148);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(392, 144, 46, 17, -0.12, 0, Math.PI * 2);
      ctx.fill();

      // Cinnabar seal / warm lantern sun-moon disc behind bough
      ctx.fillStyle = 'rgba(212, 74, 44, 0.72)';
      ctx.beginPath();
      ctx.arc(366, 96, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle classical border frame
    ctx.strokeStyle = fused ? 'rgba(218, 152, 68, 0.75)' : 'rgba(42, 62, 82, 0.35)';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 492, 364);

    tex.needsUpdate = true;
  }

  redraw(0, 0, 0, false, false);
  return { texture: tex, redraw };
}
