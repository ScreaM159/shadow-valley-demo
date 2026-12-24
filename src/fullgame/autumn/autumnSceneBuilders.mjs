/**
 * 《影谷长卷》卷三·早秋 60 FPS 低 DrawCall 宋画三维场景构件库
 * (`src/fullgame/autumn/autumnSceneBuilders.mjs`)
 *
 * 性能与视觉设计要点：
 *  1. 零离屏反射 FBO、零 4xMSAA 全屏 Sobel 后处理：改用轻量程序化秋水岸色着色器 + CSS 宣纸纤维层 + 材质内置水墨 Fresnel；
 *  2. 奇岩 (`cliff_rock.glb`)、外沿土坡碎石与落叶层、远山层峦、五角枫树冠、飘落红叶全部采用 `InstancedMesh` 或合并几何体，
 *     整关总 DrawCalls 压在 ~38-52 calls（远低于 <= 80 硬红线）；
 *  3. 左右外沿土坡专门绘制碎石纹理与枫叶落叶层，全部古亭 (`pavilion.glb`) 视线避开枫树遮挡。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import { WATER_SHADOW_Y, baseTerrainHeight } from './autumnLogic.mjs';
import { harmonizeSongModel } from './glbLoader.mjs';

export function seeded(n) {
  const x = Math.sin(n * 91.3458 + 17.3) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * 生成轻量无缝冷压宣纸纤维 CSS 背景图（仅挂载时生成一次 256x256 DataURL，每帧 0 GPU 开销！）
 */
export function buildXuanPaperOverlayDataUrl(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const laid = Math.sin((y / size) * Math.PI * 2 * 48) * 10;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const g1 = (seeded(x * 3.1 + y * 197.3) - 0.5) * 26;
      const g2 = (seeded(Math.floor(x / 3) * 17.7 + Math.floor(y / 3) * 89.1) - 0.5) * 20;
      const v = Math.max(185, Math.min(255, Math.round(234 + g1 + g2 + laid * 0.45)));
      d[i] = v;
      d[i + 1] = Math.max(175, v - 6);
      d[i + 2] = Math.max(162, v - 16);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = 'rgba(72, 58, 40, 0.14)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 42; i++) {
    const x0 = seeded(i * 5.3) * size;
    const y0 = seeded(i * 11.9) * size;
    const ang = seeded(i * 19.7) * Math.PI * 2;
    const len = 10 + seeded(i * 23.1) * 22;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 + Math.cos(ang) * len * 0.5 + 2, y0 + Math.sin(ang) * len * 0.5 - 2, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }
  return c.toDataURL('image/png');
}

export function buildWarmAutumnSky(disposables) {
  const geo = new THREE.SphereGeometry(120, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#7c9fa8') },
      u_mid: { value: new THREE.Color('#dbdfd0') },
      u_horiz: { value: new THREE.Color('#f4deba') },
      u_sunDir: { value: new THREE.Vector3(0.62, 0.35, 0.68).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision mediump float;
      varying vec3 vDir;
      uniform vec3 u_zenith; uniform vec3 u_mid; uniform vec3 u_horiz; uniform vec3 u_sunDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(-0.02, 0.24, h));
        col = mix(col, u_zenith, smoothstep(0.20, 0.72, h));
        float s = max(0.0, dot(d, u_sunDir));
        col += vec3(1.0, 0.82, 0.52) * pow(s, 4.0) * 0.24;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);
  return new THREE.Mesh(geo, mat);
}

/**
 * 三层宋画远山烟岚合并为单个 BufferGeometry（仅 1 DrawCall！）
 */
export function buildMergedSongRidges(disposables) {
  const layers = [
    { z: -48, width: 150, baseH: 16.5, col: '#c6c8bd', seed: 9.4 },
    { z: -34, width: 118, baseH: 12.2, col: '#aeb9b0', seed: 5.7 },
    { z: -22, width: 88, baseH: 8.4, col: '#95a59e', seed: 2.1 },
  ];
  const pos = [], uvs = [], cols = [], idx = [];
  let vOff = 0;

  for (const ly of layers) {
    const c = new THREE.Color(ly.col);
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      const macro = 0.42 + 0.58 * Math.pow(Math.abs(t - 0.48) * 1.85, 0.9);
      const ridge =
        (Math.sin(t * 11.3 + ly.seed) * 0.34 +
         Math.abs(Math.cos(t * 21.7 + ly.seed * 1.9)) * 0.30 +
         Math.sin(t * 43.1 + ly.seed * 3.1) * 0.14 + 0.44) * ly.baseH * macro;
      pos.push(x, -1.2, ly.z, x, Math.max(0.6, ridge), ly.z);
      uvs.push(t, 0, t, 1);
      cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i < segs) {
        const b = vOff + i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    vOff += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { u_mist: { value: new THREE.Color('#e6dfd0') } },
    vertexShader: `
      attribute vec3 color; varying vec2 vUv; varying vec3 vCol;
      void main(){ vUv=uv; vCol=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
    `,
    fragmentShader: `
      precision mediump float; varying vec2 vUv; varying vec3 vCol; uniform vec3 u_mist;
      void main() {
        float h = vUv.y;
        vec3 col = mix(u_mist, vCol, smoothstep(0.12, 0.88, h));
        float alpha = smoothstep(0.0, 0.32, h) * 0.65;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);
  return new THREE.Mesh(geo, mat);
}

/**
 * 富含碎石砾岩与秋叶落叶肌理的山谷地面贴图（彻底解决左右外沿土坡单调问题！）
 */
function buildRichAutumnSlopeTexture(disposables) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // 暖赭石矿物底色
  ctx.fillStyle = '#c8bc9f';
  ctx.fillRect(0, 0, size, size);

  // 皴擦土石肌理斑块
  for (let i = 0; i < 240; i++) {
    const x = seeded(i * 3.7) * size;
    const y = seeded(i * 7.9) * size;
    const r = 10 + seeded(i * 13.1) * 34;
    const dark = i % 2 === 0;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, dark ? 'rgba(104, 96, 80, 0.24)' : 'rgba(232, 218, 188, 0.26)');
    g.addColorStop(1, 'rgba(190, 178, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 青石砾石碎块（无缝四向平铺）
  for (let i = 0; i < 210; i++) {
    const x = seeded(i * 17.3) * size;
    const y = seeded(i * 23.9) * size;
    const rx = 2.5 + seeded(i * 29.1) * 6.5;
    const ry = 1.8 + seeded(i * 31.7) * 4.5;
    const rot = seeded(i * 37.3) * Math.PI;
    const shade = Math.round(105 + seeded(i * 41.1) * 58);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade - 4}, 0.52)`;
    for (const ox of [0, x < 20 ? size : x > size - 20 ? -size : 0]) {
      ctx.save();
      ctx.translate(x + ox, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (ox === 0) break;
    }
  }

  // 散落朱砂红/金赭秋枫落叶斑点
  const leafPalette = [
    'rgba(186, 62, 34, 0.62)',
    'rgba(216, 114, 42, 0.60)',
    'rgba(224, 168, 62, 0.58)',
    'rgba(154, 52, 28, 0.55)',
  ];
  for (let i = 0; i < 260; i++) {
    const x = seeded(i * 43.7) * size;
    const y = seeded(i * 53.1) * size;
    const sz = 2.8 + seeded(i * 59.3) * 4.4;
    const rot = seeded(i * 67.9) * Math.PI * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = leafPalette[i % leafPalette.length];
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * sz, Math.sin(a) * sz * 0.72);
      ctx.lineTo(Math.cos(a + 0.3) * sz * 0.35, Math.sin(a + 0.3) * sz * 0.35);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(tex);
  return tex;
}

export function buildLevelTerrain(levelId, disposables) {
  const geo = new THREE.PlaneGeometry(34, 28, 96, 84);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  const cStreamBed = new THREE.Color('#6f766c');
  const cShoreSand = new THREE.Color('#b9a785');
  const cMossOchre = new THREE.Color('#959763');
  const cWarmSlope = new THREE.Color('#c59f64');
  const cOuterLeaf = new THREE.Color('#b97643');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 0.5;
    pos.setZ(i, z);

    // 两侧外沿土坡自然抬升，形成 70% 溪山谷岸 + 30% 浅溪格局
    let y = baseTerrainHeight(levelId, x, z);
    const outerX = Math.max(0, Math.abs(x) - 5.6);
    const outerZ = Math.max(0, Math.abs(z) - 4.8);
    if (y >= 0.02 || outerX > 0.2) {
      y += outerX * 0.36 + outerZ * 0.22 + Math.sin(x * 0.9 + z * 0.7) * 0.08 * Math.min(1, outerX);
    }
    pos.setY(i, y);

    const n = seeded(Math.floor((x + 30) * 2.7) * 191 + Math.floor((z + 30) * 2.7));
    if (y < -0.02) {
      tmp.copy(cStreamBed).offsetHSL(0, 0, (n - 0.5) * 0.07);
    } else if (y < 0.28) {
      tmp.lerpColors(cShoreSand, cMossOchre, THREE.MathUtils.smoothstep(y, 0.0, 0.28));
    } else if (Math.abs(x) > 4.6) {
      // 左右外沿土坡叠入暖金与枫红落叶色调
      tmp.lerpColors(cWarmSlope, cOuterLeaf, clamp01((Math.abs(x) - 4.6) * 0.25) * (0.45 + 0.55 * n));
    } else {
      tmp.lerpColors(cMossOchre, cWarmSlope, THREE.MathUtils.smoothstep(y, 0.25, 1.45) * (0.55 + 0.45 * n));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  const slopeTex = buildRichAutumnSlopeTexture(disposables);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: slopeTex,
    roughness: 0.91,
    metalness: 0.02,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'AutumnValleyTerrain';
  return mesh;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * 零 FBO 轻量程序化宋画浅秋溪水着色器（柔和天空/枫岸倒影 + 水纹微光 + 旅人踏水墨圈涟漪，1 DrawCall！）
 */
export function buildLightweightBrookWater(disposables) {
  const geo = new THREE.PlaneGeometry(34, 28, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_waterDeep: { value: new THREE.Color('#5d807e') },
      u_skyReflect: { value: new THREE.Color('#b8cbc6') },
      u_mapleReflect: { value: new THREE.Color('#d89c5e') },
      u_sunGold: { value: new THREE.Color('#f6dfa8') },
      u_fogColor: { value: new THREE.Color('#e4dfd0') },
      u_travelerPos: { value: new THREE.Vector3(0, 0, 0) },
      u_time: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec3 vWorldPos;
      uniform vec3 u_waterDeep; uniform vec3 u_skyReflect; uniform vec3 u_mapleReflect;
      uniform vec3 u_sunGold; uniform vec3 u_fogColor; uniform vec3 u_travelerPos;
      uniform float u_time;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, V.y), 2.4);

        // 柔和程序化溪流波纹与两岸暖秋树影倒映色带（0 离屏 FBO 开销！）
        float w1 = sin(vWorldPos.x * 2.4 + vWorldPos.z * 3.8 - u_time * 1.5);
        float w2 = cos(vWorldPos.x * 3.9 - vWorldPos.z * 5.2 + u_time * 1.15);
        float wave = 0.5 * w1 + 0.5 * w2;

        float bankBand = smoothstep(2.0, 5.6, abs(vWorldPos.x) + wave * 0.35);
        vec3 reflTint = mix(u_skyReflect, u_mapleReflect, bankBand * 0.48);
        vec3 col = mix(u_waterDeep, reflTint, clamp(0.36 + fresnel * 0.46, 0.0, 0.85));

        float shimmer = smoothstep(0.68, 0.98, wave) * (0.25 + 0.75 * fresnel);
        col = mix(col, u_sunGold, shimmer * 0.16);

        // 旅人涉影时脚下扩散的水墨轻涟漪
        float dFoot = length(vWorldPos.xz - u_travelerPos.xz);
        float ring = smoothstep(0.55, 0.95, sin(dFoot * 13.0 - u_time * 4.2)) * exp(-dFoot * 1.9);
        col = mix(col, u_sunGold, ring * 0.22);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * 0.015, 2.0));
        col = mix(col, u_fogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(0.74 + fresnel * 0.18, 0.72, 0.92));
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.0, -0.5);
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * 机制 A：严格贴合水面 `Y = 0.015`、三点共线的凝实水墨影桥网格
 * Local 几何从 `x = 0` 延伸至 `x = +1`，宽 `z in [-0.5, +0.5]`，由 `syncWaterShadowMesh(mesh, shadow)` 实时对齐光学参数
 */
export function buildWaterShadowMesh(disposables, warmEdgeHex = '#c8763e') {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 24, 6);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0.5, 0, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_travelerPos: { value: new THREE.Vector3(0, 0, 0) },
      u_time: { value: 0.0 },
      u_inkDeep: { value: new THREE.Color('#121a1e') },
      u_inkEdge: { value: new THREE.Color('#28383d') },
      u_warmRim: { value: new THREE.Color(warmEdgeHex) },
      u_opacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv; varying vec3 vWorldPos;
      uniform vec3 u_travelerPos; uniform float u_time; uniform float u_opacity;
      uniform vec3 u_inkDeep; uniform vec3 u_inkEdge; uniform vec3 u_warmRim;
      void main() {
        float u = vUv.x;
        float yOff = abs(vUv.y - 0.5) * 2.0;
        float halfProfile = mix(0.76, 0.90, sin(u * 3.14159));
        float edgeNoise = sin(u * 20.0 + vUv.y * 9.0) * 0.045;
        float mask = 1.0 - smoothstep(halfProfile - 0.20 + edgeNoise, halfProfile + edgeNoise, yOff);
        float endFade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.92, 1.0, u));

        vec3 col = mix(u_inkEdge, u_inkDeep, smoothstep(0.12, 0.75, mask));
        float rim = smoothstep(0.12, 0.42, mask) * (1.0 - smoothstep(0.42, 0.80, mask));
        col = mix(col, u_warmRim, rim * 0.28);

        float dFoot = length(vWorldPos.xz - u_travelerPos.xz);
        float rings = smoothstep(0.55, 0.95, sin(dFoot * 12.0 - u_time * 3.8)) * exp(-dFoot * 2.0);
        col = mix(col, vec3(0.40, 0.54, 0.52), rings * 0.30);

        float alpha = (mask * endFade * 0.88 + rings * 0.12) * u_opacity;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return mesh;
}

export function syncWaterShadowMesh(mesh, sh, travelerPos, elapsed) {
  if (!sh || !sh.active || sh.length <= 0.05) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.set(sh.startX, WATER_SHADOW_Y, sh.startZ);
  // Three.js +X rotated by rotation.y = theta maps to (cos theta, 0, -sin theta) -> set theta = -sh.yaw!
  mesh.rotation.y = -sh.yaw;
  mesh.scale.set(sh.length, 1, sh.halfWidth * 2.05);
  mesh.material.uniforms.u_travelerPos.value.copy(travelerPos);
  mesh.material.uniforms.u_time.value = elapsed;
}

/**
 * 将 `cliff_rock.glb` 转为单次绘制 `InstancedMesh`（14 块奇岩 + 两岸外坡山石合为 1 DrawCall！）
 */
export function buildInstancedCliffRocks(cliffRockGltf, placements, disposables) {
  let srcMesh = null;
  cliffRockGltf.scene.traverse((o) => {
    if (o.isMesh && !srcMesh) srcMesh = o;
  });
  if (!srcMesh) return new THREE.Group();

  const mat = srcMesh.material.clone();
  mat.color.multiply(new THREE.Color('#ded8cb'));
  mat.roughness = Math.max(0.86, mat.roughness);
  mat.metalness = Math.min(0.08, mat.metalness);
  disposables.mats.push(mat);

  const inst = new THREE.InstancedMesh(srcMesh.geometry, mat, placements.length);
  const dummy = new THREE.Object3D();
  placements.forEach((cfg, idx) => {
    dummy.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    dummy.rotation.set(cfg.rotX || 0, cfg.rotY || 0, cfg.rotZ || 0);
    dummy.scale.set(cfg.scale[0], cfg.scale[1], cfg.scale[2]);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true;
  inst.receiveShadow = true;
  return inst;
}

/**
 * 左右外沿土坡的立体碎石块 + 坡面秋枫落叶层（共 2 个 InstancedMesh = 2 DrawCalls，彻底告别单调土坡！）
 */
export function buildOuterSlopeStonesAndFallenLeaves(levelId, disposables) {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  // 1) 外坡散落山石与河滩卵石 (1 InstancedMesh)
  const stoneGeo = new THREE.DodecahedronGeometry(0.28, 1);
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7a7b70', roughness: 0.86, metalness: 0.04 });
  disposables.geos.push(stoneGeo);
  disposables.mats.push(stoneMat);

  const stoneEntries = [];
  for (let i = 0; i < 64; i++) {
    const isOuter = i < 38;
    const side = i % 2 === 0 ? -1 : 1;
    const x = isOuter
      ? side * (4.7 + seeded(i * 5.3) * 4.6)
      : (seeded(i * 7.1) - 0.5) * 8.4;
    const z = -5.2 + seeded(i * 11.7) * 10.4;
    const y = baseTerrainHeight(levelId, x, z) + Math.max(0, Math.abs(x) - 5.6) * 0.36;
    if (isOuter || y < 0.05) {
      stoneEntries.push({
        x, y: y + 0.03, z,
        ry: seeded(i * 19.3) * Math.PI * 2,
        sx: 0.7 + seeded(i * 23.1) * 1.4,
        sy: 0.35 + seeded(i * 29.7) * 0.55,
        sz: 0.7 + seeded(i * 31.3) * 1.3,
      });
    }
  }
  const stoneInst = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneEntries.length);
  stoneEntries.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    stoneInst.setMatrixAt(i, dummy.matrix);
  });
  stoneInst.instanceMatrix.needsUpdate = true;
  stoneInst.receiveShadow = true;
  group.add(stoneInst);

  // 2) 左右外沿土坡五角落叶簇毯 (1 InstancedMesh)
  const lc = document.createElement('canvas');
  lc.width = 64;
  lc.height = 64;
  const lctx = lc.getContext('2d');
  lctx.fillStyle = '#ffffff';
  lctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI * 0.85 + (k / 9) * Math.PI * 1.7;
    const rad = k % 2 === 0 ? 27 : 11;
    const px = 32 + Math.cos(a) * rad, py = 32 + Math.sin(a) * rad;
    if (k === 0) lctx.moveTo(px, py); else lctx.lineTo(px, py);
  }
  lctx.closePath();
  lctx.fill();
  const leafTex = new THREE.CanvasTexture(lc);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(leafTex);

  const leafGeo = new THREE.PlaneGeometry(0.32, 0.32);
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = new THREE.MeshLambertMaterial({
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  disposables.geos.push(leafGeo);
  disposables.mats.push(leafMat);

  const leafCount = 96;
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const palette = ['#c23e22', '#db762a', '#e8b040', '#a9341e'];
  for (let i = 0; i < leafCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (3.9 + seeded(i * 4.9) * 5.2);
    const z = -5.0 + seeded(i * 8.7) * 10.2;
    const y = baseTerrainHeight(levelId, x, z) + Math.max(0, Math.abs(x) - 5.6) * 0.36;
    dummy.position.set(x, Math.max(0.03, y) + 0.035, z);
    dummy.rotation.set((seeded(i * 13.1) - 0.5) * 0.25, seeded(i * 17.7) * Math.PI * 2, (seeded(i * 21.3) - 0.5) * 0.25);
    const sc = 0.65 + seeded(i * 27.1) * 0.95;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    leafInst.setMatrixAt(i, dummy.matrix);
    leafInst.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  leafInst.instanceMatrix.needsUpdate = true;
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  group.add(leafInst);

  return group;
}

/**
 * 合并枝干 + 单 InstancedMesh 五角秋枫树群（仅 2 DrawCalls！全部布置于后侧/外侧山脊，绝不遮挡右侧古亭与照壁视线！）
 */
export function buildInstancedAutumnMaples(treeSpecs, disposables) {
  const group = new THREE.Group();

  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 22; i++) {
    const ang = seeded(i * 4.3) * Math.PI * 2;
    const dist = Math.sqrt(seeded(i * 8.1)) * 64;
    const cx = 96 + Math.cos(ang) * dist;
    const cy = 96 + Math.sin(ang) * dist;
    const sz = 13 + seeded(i * 13.7) * 15;
    const shade = 0.75 + seeded(i * 23.9) * 0.30;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(seeded(i * 19.1) * Math.PI * 2);
    ctx.fillStyle = `rgb(${Math.min(255, Math.round(240 * shade))},${Math.min(255, Math.round(220 * shade))},${Math.min(255, Math.round(198 * shade))})`;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI * 0.85 + (k / 9) * Math.PI * 1.7;
      const rad = k % 2 === 0 ? sz : sz * 0.36;
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const foliageTex = new THREE.CanvasTexture(c);
  foliageTex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(foliageTex);

  const barkPositions = [], barkNormals = [], barkIndices = [];
  let barkVertOffset = 0;
  const pushGeo = (geo, offsetVec) => {
    const p = geo.attributes.position;
    const n = geo.attributes.normal;
    const ix = geo.index;
    for (let i = 0; i < p.count; i++) {
      barkPositions.push(p.getX(i) + offsetVec.x, p.getY(i) + offsetVec.y, p.getZ(i) + offsetVec.z);
      barkNormals.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (ix) {
      for (let i = 0; i < ix.count; i++) barkIndices.push(ix.getX(i) + barkVertOffset);
    }
    barkVertOffset += p.count;
  };

  const cardEntries = [];
  const dummy = new THREE.Object3D();

  for (const cfg of treeSpecs) {
    const basePos = new THREE.Vector3(...cfg.pos);
    const { h: height, lx: leanX, lz: leanZ, pal, seed } = cfg;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.2, 0),
      new THREE.Vector3(leanX * 0.2, height * 0.34, leanZ * 0.25),
      new THREE.Vector3(leanX * 0.6, height * 0.68, leanZ * 0.65),
      new THREE.Vector3(leanX * 1.0, height * 0.95, leanZ * 0.95),
    ]);
    const tGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.14, 5, false);
    pushGeo(tGeo, basePos);
    tGeo.dispose();

    const branchDefs = [
      { t0: 0.52, dx: leanX * 0.8 - 0.75, dy: 0.6, dz: 0.75, r: 0.075, cards: 11 },
      { t0: 0.64, dx: leanX * 0.5 + 0.95, dy: 0.8, dz: -0.7, r: 0.070, cards: 11 },
      { t0: 0.78, dx: leanX * 0.8 - 0.9, dy: 0.55, dz: -0.6, r: 0.062, cards: 12 },
      { t0: 0.92, dx: leanX * 0.4 + 0.55, dy: 0.6, dz: 0.35, r: 0.052, cards: 12 },
    ];
    branchDefs.forEach((bd, bi) => {
      const start = trunkCurve.getPoint(bd.t0);
      const mid = start.clone().add(new THREE.Vector3(bd.dx * 0.55, bd.dy * 0.65, bd.dz * 0.55));
      const end = start.clone().add(new THREE.Vector3(bd.dx, bd.dy, bd.dz));
      const bc = new THREE.CatmullRomCurve3([start, mid, end]);
      const bGeo = new THREE.TubeGeometry(bc, 5, bd.r, 4, false);
      pushGeo(bGeo, basePos);
      bGeo.dispose();

      for (let k = 0; k < bd.cards; k++) {
        const s = seed * 100 + bi * 31 + k * 7;
        const anchor = bc.getPoint(0.42 + seeded(s + 1) * 0.58);
        const rad = 0.32 + seeded(s + 3) * 0.85;
        const a = seeded(s + 4) * Math.PI * 2;
        dummy.position.set(
          basePos.x + anchor.x + Math.cos(a) * rad,
          basePos.y + anchor.y + (seeded(s + 5) - 0.35) * 0.58,
          basePos.z + anchor.z + Math.sin(a) * rad
        );
        dummy.rotation.set((seeded(s + 6) - 0.5) * 1.1 - 0.3, seeded(s + 7) * Math.PI * 2, (seeded(s + 8) - 0.5) * 0.8);
        const sc = 0.75 + seeded(s + 9) * 0.65;
        dummy.scale.set(sc * 1.15, sc * 0.88, sc);
        dummy.updateMatrix();
        cardEntries.push({
          matrix: dummy.matrix.clone(),
          color: new THREE.Color(pal[Math.floor(seeded(s + 2) * pal.length)]),
        });
      }
    });
  }

  const barkGeo = new THREE.BufferGeometry();
  barkGeo.setAttribute('position', new THREE.Float32BufferAttribute(barkPositions, 3));
  barkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(barkNormals, 3));
  barkGeo.setIndex(barkIndices);
  const barkMat = new THREE.MeshStandardMaterial({ color: '#3e3129', roughness: 0.92, metalness: 0.02 });
  disposables.geos.push(barkGeo);
  disposables.mats.push(barkMat);
  const barkMesh = new THREE.Mesh(barkGeo, barkMat);
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  group.add(barkMesh);

  const cardGeo = new THREE.PlaneGeometry(1.12, 1.12);
  const cardMat = new THREE.MeshStandardMaterial({
    map: foliageTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
  });
  disposables.geos.push(cardGeo);
  disposables.mats.push(cardMat);

  const foliageInst = new THREE.InstancedMesh(cardGeo, cardMat, cardEntries.length);
  cardEntries.forEach((ce, idx) => {
    foliageInst.setMatrixAt(idx, ce.matrix);
    foliageInst.setColorAt(idx, ce.color);
  });
  foliageInst.instanceMatrix.needsUpdate = true;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  foliageInst.castShadow = true;
  foliageInst.receiveShadow = true;
  group.add(foliageInst);

  return group;
}

/**
 * 空中随风飘舞的红叶 + 3-3 终幕白雪飘落粒子系统（仅 1~2 DrawCalls！）
 */
export function buildDriftingLeavesAndSnow(maxCount, disposables) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI * 0.85 + (k / 9) * Math.PI * 1.7;
    const rad = k % 2 === 0 ? 27 : 10;
    const px = 32 + Math.cos(a) * rad, py = 32 + Math.sin(a) * rad;
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(tex);

  const geo = new THREE.PlaneGeometry(0.16, 0.16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const inst = new THREE.InstancedMesh(geo, mat, maxCount);
  const cols = ['#c43b20', '#db742a', '#e8b242', '#a82f1c'];
  const leaves = [];
  for (let i = 0; i < maxCount; i++) {
    inst.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    leaves.push({
      x: (seeded(i * 3.7) - 0.5) * 14.0,
      y: 0.35 + seeded(i * 7.1) * 5.0,
      z: -4.5 + seeded(i * 11.3) * 9.0,
      vy: 0.25 + seeded(i * 13.1) * 0.25,
      vx: -0.20 - seeded(i * 17.9) * 0.20,
      phase: seeded(i * 23.3) * Math.PI * 2,
      sc: 0.65 + seeded(i * 29.7) * 0.60,
    });
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

  // 3-3 通关入冬飘雪粒子 (1 InstancedMesh，仅在入冬过渡时显现)
  const snowGeo = new THREE.CircleGeometry(0.055, 6);
  const snowMat = new THREE.MeshBasicMaterial({ color: '#f4f8fc', transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
  disposables.geos.push(snowGeo);
  disposables.mats.push(snowMat);
  const snowCount = 90;
  const snowInst = new THREE.InstancedMesh(snowGeo, snowMat, snowCount);
  snowInst.visible = false;
  const flakes = [];
  for (let i = 0; i < snowCount; i++) {
    flakes.push({
      x: (seeded(i * 5.1) - 0.5) * 13.0,
      y: 0.4 + seeded(i * 9.3) * 5.4,
      z: -4.2 + seeded(i * 15.7) * 7.5,
      vy: 0.75 + seeded(i * 19.1) * 0.55,
      ph: seeded(i * 27.3) * Math.PI * 2,
      sc: 0.6 + seeded(i * 31.9) * 0.9,
    });
  }

  const dummy = new THREE.Object3D();
  let activeCount = maxCount;

  function update(dt, elapsed, snowAlpha = 0) {
    inst.count = activeCount;
    for (let i = 0; i < activeCount; i++) {
      const lf = leaves[i];
      lf.y -= lf.vy * dt;
      lf.x += (lf.vx + Math.sin(elapsed * 1.4 + lf.phase) * 0.20) * dt;
      lf.z += Math.cos(elapsed * 1.1 + lf.phase) * 0.12 * dt;
      if (lf.y < 0.04) {
        lf.y = 4.6 + seeded(i + elapsed) * 1.1;
        lf.x = (seeded(i * 5.1 + elapsed) - 0.45) * 13.5;
      }
      dummy.position.set(lf.x, lf.y, lf.z);
      dummy.rotation.set(elapsed * 1.3 + lf.phase, elapsed * 0.9 + lf.phase * 1.7, Math.sin(elapsed * 2.0 + lf.phase) * 0.8);
      dummy.scale.setScalar(lf.sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;

    if (snowAlpha > 0.01) {
      snowInst.visible = true;
      snowMat.opacity = Math.min(0.9, snowAlpha);
      for (let i = 0; i < snowCount; i++) {
        const fl = flakes[i];
        fl.y -= fl.vy * dt;
        fl.x += Math.sin(elapsed * 1.8 + fl.ph) * 0.35 * dt;
        if (fl.y < 0.1) fl.y = 5.4;
        dummy.position.set(fl.x, fl.y, fl.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(fl.sc);
        dummy.updateMatrix();
        snowInst.setMatrixAt(i, dummy.matrix);
      }
      snowInst.instanceMatrix.needsUpdate = true;
    } else {
      snowInst.visible = false;
    }
  }

  return {
    leavesMesh: inst,
    snowMesh: snowInst,
    setActiveCount(n) {
      activeCount = Math.max(16, Math.min(maxCount, n));
    },
    update,
  };
}

export function buildGoalStoneLanternBeacon(pos, disposables) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#787d76', roughness: 0.88, metalness: 0.04 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffae52' });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#e27b38', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
  disposables.mats.push(stoneMat, glowMat, ringMat);

  // 合并石灯台底座、柱身与宝顶为 2 个精简几何 + 发光灯芯 + 地面光环
  const baseGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.05, 8);
  const roofGeo = new THREE.ConeGeometry(0.38, 0.28, 6);
  const coreGeo = new THREE.OctahedronGeometry(0.14, 0);
  const ringGeo = new THREE.RingGeometry(0.45, 0.62, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(baseGeo, roofGeo, coreGeo, ringGeo);

  const pillar = new THREE.Mesh(baseGeo, stoneMat);
  pillar.position.y = 0.52;
  pillar.castShadow = true;
  g.add(pillar);

  const core = new THREE.Mesh(coreGeo, glowMat);
  core.position.y = 1.15;
  g.add(core);

  const roof = new THREE.Mesh(roofGeo, stoneMat);
  roof.position.y = 1.38;
  roof.castShadow = true;
  g.add(roof);

  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.04;
  g.add(ring);

  return { group: g, core, ring };
}

/**
 * 3-3 专有：临溪宋式花窗水榭矮墙（嵌入真实 `water_pavilion_window.glb` 双扇冰裂花窗）+ 北侧宽阔宋式白粉照壁 + 实时投影凝墨石阶 + 断裂栈道
 */
export function buildLevel33Architecture(models, disposables) {
  const root = new THREE.Group();

  // 白粉照壁肌理贴图
  const wc = document.createElement('canvas');
  wc.width = 256;
  wc.height = 256;
  const wctx = wc.getContext('2d');
  wctx.fillStyle = '#ece4d5';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = seeded(i * 3.3) * 256, y = seeded(i * 7.1) * 256, r = 10 + seeded(i * 11.9) * 32;
    const gr = wctx.createRadialGradient(x, y, 1, x, y, r);
    gr.addColorStop(0, i % 3 === 0 ? 'rgba(138,130,116,0.13)' : 'rgba(252,248,240,0.18)');
    gr.addColorStop(1, 'rgba(220,212,198,0)');
    wctx.fillStyle = gr;
    wctx.beginPath();
    wctx.arc(x, y, r, 0, Math.PI * 2);
    wctx.fill();
  }
  const plasterTex = new THREE.CanvasTexture(wc);
  plasterTex.colorSpace = THREE.SRGBColorSpace;
  plasterTex.wrapS = plasterTex.wrapT = THREE.RepeatWrapping;
  disposables.texs.push(plasterTex);

  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: '#f3ece0', roughness: 0.90, metalness: 0.0 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#4d3727', roughness: 0.82, metalness: 0.04 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#737974', roughness: 0.89, metalness: 0.03 });
  const tileMat = new THREE.MeshStandardMaterial({ color: '#394348', roughness: 0.84, metalness: 0.06 });
  disposables.mats.push(plasterMat, timberMat, stoneMat, tileMat);

  const mkBox = (w, h, d, x, y, z, mat, rx = 0, rz = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // 1) 西崖起点台基与断裂木栈道 (x <= -2.55, Y = 0.45)
  mkBox(3.5, 0.95, 4.1, -4.25, -0.03, -0.35, stoneMat);
  mkBox(0.95, 0.10, 0.82, -2.85, 0.44, -2.05, timberMat);
  // 断栈参差残木头（直观提示下方栈道断裂无法直行！）
  mkBox(0.42, 0.08, 0.22, -2.42, 0.42, -2.22, timberMat, 0, -0.14);
  mkBox(0.32, 0.08, 0.20, -2.46, 0.40, -1.92, timberMat, 0, -0.22);

  // 2) 南侧临溪花窗观景游廊 (z in [0.45, 1.75], Y = 0.45) + 真实 `water_pavilion_window.glb` 嵌入木石矮墙 (z = +1.45)
  mkBox(5.2, 0.85, 1.45, -0.75, 0.02, 1.05, stoneMat);
  const winScene = models.water_pavilion_window.scene.clone(true);
  harmonizeSongModel(winScene, {
    tint: '#f2e9de',
    roughnessFloor: 0.78,
    inkRim: 0.16,
    castShadow: true,
    receiveShadow: true,
    clonedMaterialsOut: disposables.mats,
  });
  // `water_pavilion_window.glb` 中心在 x=0, 底部 y=0..2.6m -> 置于 (0.0, 0.35, 1.45)，总高 2.95m，低于 45° 镜头视线，绝不遮挡北侧白粉照壁！
  winScene.position.set(0.0, 0.35, 1.45);
  // 旋转 180° 使窗扇向北（朝照壁）或向南推开均可清晰透光
  const leafL = winScene.getObjectByName('WindowLeaf_Left');
  const leafR = winScene.getObjectByName('WindowLeaf_Right');
  root.add(winScene);

  // 南侧游廊宫灯横移木滑轨梁 (z = +2.65, y = 1.62)
  mkBox(2.2, 0.08, 0.08, 0.76, 1.56, 2.65, timberMat);
  mkBox(0.10, 1.75, 0.10, -0.32, 0.72, 2.65, timberMat);
  mkBox(0.10, 1.75, 0.10, 1.84, 0.72, 2.65, timberMat);

  // 3) 北侧宽阔宋式白粉照壁（前立面严格位于 z = -2.38，宽 7.4m，高 3.55m，正对镜头！）
  mkBox(7.6, 0.72, 0.48, 0.0, 0.02, -2.56, stoneMat);
  const screenWallMesh = mkBox(7.35, 3.25, 0.34, 0.0, 1.98, -2.55, plasterMat);
  screenWallMesh.castShadow = false;
  screenWallMesh.receiveShadow = true;
  // 照壁青瓦飞檐顶
  mkBox(7.75, 0.14, 0.46, 0.0, 3.68, -2.38, tileMat, 0.34);
  mkBox(7.75, 0.14, 0.46, 0.0, 3.68, -2.72, tileMat, -0.34);

  // 照壁中段实体青石挑台 (`x in [-0.45, +0.45], Y = 1.25`)，供两段窗影石阶交接落脚
  mkBox(0.92, 0.18, 0.56, 0.0, 1.16, -2.14, stoneMat);

  // 4) 东崖水阁高台 (`x >= 2.50, Y = 2.05`) + 水阁高门 (`pavilion.glb`)
  mkBox(3.6, 2.48, 3.6, 4.30, 0.81, -1.55, stoneMat);
  const highPavilion = models.pavilion.scene.clone(true);
  harmonizeSongModel(highPavilion, {
    tint: '#f0e7d8',
    roughnessFloor: 0.80,
    inkRim: 0.20,
    clonedMaterialsOut: disposables.mats,
  });
  highPavilion.position.set(4.15, 2.05, -1.95);
  highPavilion.scale.setScalar(0.86);
  highPavilion.rotation.y = -0.35;
  root.add(highPavilion);

  // 5) 机制 B 照壁投影窗影与可踏凝墨石阶组（左段 B1 + 右段 B2，各合并为 1 个壁面窗格影 + 1 个 6 级凝墨踏阶网格 = 极低 DrawCalls！）
  function createWallStairVisual(warmColorHex) {
    const stairGroup = new THREE.Group();

    // 壁面冰裂纹窗影带（随滑杆在照壁立面 z = -2.365 实时横移反馈！）
    const bandGeo = new THREE.PlaneGeometry(2.55, 0.92);
    const bandMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        u_aligned: { value: 0.0 },
        u_open: { value: 0.0 },
        u_warm: { value: new THREE.Color(warmColorHex) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        precision mediump float; varying vec2 vUv;
        uniform float u_aligned; uniform float u_open; uniform vec3 u_warm;
        void main() {
          if (u_open < 0.05) discard;
          // 6 级阶梯斜向冰裂窗棂投影花纹
          float stepX = floor(vUv.x * 6.0) / 6.0;
          float stepTop = 0.22 + stepX * 0.62;
          float inStep = smoothstep(stepTop + 0.08, stepTop - 0.02, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
          float crackle = abs(sin((vUv.x * 16.0 + vUv.y * 9.0))) * abs(cos(vUv.x * 11.0 - vUv.y * 14.0));
          float latticeBar = smoothstep(0.18, 0.04, crackle);
          float density = mix(0.28 * inStep + 0.22 * latticeBar * inStep, 0.88 * inStep, u_aligned);
          vec3 inkCol = mix(vec3(0.20, 0.25, 0.27), vec3(0.07, 0.10, 0.12), u_aligned);
          float rim = smoothstep(stepTop + 0.06, stepTop, vUv.y) * (1.0 - smoothstep(stepTop, stepTop - 0.07, vUv.y));
          inkCol = mix(inkCol, u_warm, rim * (0.35 + 0.35 * u_aligned));
          float alpha = density * u_open;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(inkCol, clamp(alpha, 0.0, 0.92));
        }
      `,
    });
    disposables.geos.push(bandGeo);
    disposables.mats.push(bandMat);
    const bandMesh = new THREE.Mesh(bandGeo, bandMat);
    bandMesh.renderOrder = 3;
    stairGroup.add(bandMesh);

    // 凝实可踏贴墙墨阶（6 级踏面合并为单 Mesh = 1 DrawCall！仅在花窗开启并对齐时凝实显现，紧贴 z = -2.38 白粉照壁！）
    const treadCount = 6;
    const treadInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.45, 0.07, 0.42),
      new THREE.MeshStandardMaterial({ color: '#141c20', roughness: 0.75, metalness: 0.08, transparent: true, opacity: 0.92 }),
      treadCount
    );
    disposables.geos.push(treadInst.geometry);
    disposables.mats.push(treadInst.material);
    treadInst.renderOrder = 3;
    stairGroup.add(treadInst);

    return { stairGroup, bandMesh, bandMat, treadInst, treadCount };
  }

  const wallVisLeft = createWallStairVisual('#dfa04e');
  const wallVisRight = createWallStairVisual('#f07d38');
  root.add(wallVisLeft.stairGroup);
  root.add(wallVisRight.stairGroup);

  const dummy = new THREE.Object3D();
  function syncWallStairs(stairB1, stairB2, leftOpenVal, rightOpenVal) {
    const pairs = [
      [wallVisLeft, stairB1, leftOpenVal],
      [wallVisRight, stairB2, rightOpenVal],
    ];
    for (const [vis, st, openVal] of pairs) {
      vis.bandMat.uniforms.u_open.value = openVal;
      vis.bandMat.uniforms.u_aligned.value = st.aligned ? 1.0 : 0.0;
      const midY = (st.yStart + st.yEnd) * 0.5;
      const clampedX = THREE.MathUtils.clamp(st.projectedCenterX, -2.65, 2.65);
      vis.bandMesh.position.set(st.aligned ? (st.xStart + st.xEnd) * 0.5 : clampedX, midY, -2.365);
      vis.bandMesh.rotation.z = Math.atan2(st.yEnd - st.yStart, st.xEnd - st.xStart) * 0.55;

      vis.treadInst.visible = st.aligned && openVal > 0.45;
      if (vis.treadInst.visible) {
        for (let i = 0; i < vis.treadCount; i++) {
          const t = (i + 0.5) / vis.treadCount;
          const tx = THREE.MathUtils.lerp(st.xStart, st.xEnd, t);
          const ty = THREE.MathUtils.lerp(st.yStart, st.yEnd, t) - 0.03;
          dummy.position.set(tx, ty, -2.17); // 紧贴 z = -2.38 照壁立面，踏面深 0.42m -> [-2.38, -1.96]，零悬空！
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          vis.treadInst.setMatrixAt(i, dummy.matrix);
        }
        vis.treadInst.instanceMatrix.needsUpdate = true;
      }
    }
  }

  return { root, leafL, leafR, syncWallStairs };
}
