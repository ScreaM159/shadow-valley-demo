/**
 * 《影谷长卷》卷二·夏夜 60° 高空俯视真 3D《千里江山图》青绿荷塘三维场景构件库
 * (`src/fullgame/summer/summerSceneBuilders.mjs` — 零跨目录耦合，总 DrawCalls ~36..48 <= 75)
 *
 * 视觉与性能设计：
 *  1. 彻底摒弃旧版 2D 圆角管线与平面圆圈荷叶：全部采用真 3D 精模 (`cliff_rock`, `pavilion`, `water_pavilion_window`, `palace_lantern`) +
 *     青石叠涩步阶/九曲朱栏木水廊 + 3D 卷边凹杯荷叶与多层花瓣含苞青莲（均用 `InstancedMesh` 合批）；
 *  2. 零 4xMSAA 离屏 FBO：深靛碧玉荷塘水体采用单次绘制程序化微澜着色器，实时倒映石青流萤微光、朱砂宫灯暖晕与双色脚印涟漪；
 *  3. 机制 A 水面凝实影严格平铺于 `Y = 0.015`（零悬空），机制 B 宋式白粉照壁竖直贴墙投影墨影廊道，
 *     `2-3` 配备天窗月光体积光柱、两座可旋转 45° 的 3D 青石铜镜碑与穿雕窗二次折射月光束。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import {
  WATER_SHADOW_Y,
  DECK_SURFACE_Y,
  SUMMER_LOGIC_PER_METER,
  logicToWorldX,
  logicToWorldZ,
} from './summerLogic.mjs';
import {
  applyQingluMineralShader,
  harmonizeSummerSongModel,
  buildBakedWaterPavilionWindow,
} from './summerGlbLoader.mjs';

export function seeded(n) {
  const x = Math.sin(n * 91.3458 + 17.3) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * 轻量绢本宣纸暗夜微纹叠层（仅挂载时生成一次 256x256 DataURL，每帧 0 GPU 开销）
 */
export function buildSilkScrollOverlayDataUrl(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const weft = Math.sin((y / size) * Math.PI * 2 * 64) * 7;
    for (let x = 0; x < size; x++) {
      const warp = Math.sin((x / size) * Math.PI * 2 * 64) * 6;
      const i = (y * size + x) * 4;
      const g = (seeded(x * 3.7 + y * 173.1) - 0.5) * 18;
      const v = Math.max(150, Math.min(245, Math.round(205 + weft + warp + g)));
      d[i] = Math.max(130, v - 14);
      d[i + 1] = v;
      d[i + 2] = Math.min(255, v + 8);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

/**
 * 《千里江山》夏夜石青星穹 + 远景三层泥金勾勒青绿群山（共 2 DrawCalls）
 */
export function buildSummerNightSkyAndPanorama(levelId, disposables) {
  const group = new THREE.Group();
  const isGrotto = levelId === '2-3';

  const skyGeo = new THREE.SphereGeometry(115, 24, 14);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color(isGrotto ? '#040d15' : '#061724') },
      u_mid: { value: new THREE.Color(isGrotto ? '#092030' : '#0d3144') },
      u_horiz: { value: new THREE.Color(isGrotto ? '#113447' : '#17495a') },
      u_moonDir: { value: new THREE.Vector3(isGrotto ? 0.55 : -0.35, 0.72, -0.45).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec3 vDir;
      uniform vec3 u_zenith;
      uniform vec3 u_mid;
      uniform vec3 u_horiz;
      uniform vec3 u_moonDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(-0.02, 0.28, h));
        col = mix(col, u_zenith, smoothstep(0.24, 0.78, h));
        float m = max(0.0, dot(d, u_moonDir));
        col += vec3(0.42, 0.72, 0.88) * pow(m, 6.0) * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.geos.push(skyGeo);
  disposables.mats.push(skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // 三层北宋青绿泥金远山合并为单 BufferGeometry (1 DrawCall)
  const layers = [
    { z: -34, width: 120, baseH: 13.5, baseCol: '#0b2d3c', peakCol: '#1f6c8c', gold: '#c99b52', seed: 8.1 },
    { z: -24, width: 96, baseH: 9.8, baseCol: '#0e3948', peakCol: '#247f6e', gold: '#dfb264', seed: 4.3 },
    { z: -16, width: 74, baseH: 6.8, baseCol: '#0a2a38', peakCol: '#1e6e5c', gold: '#d6a456', seed: 1.7 },
  ];
  const pos = [], uvs = [], cBase = [], cPeak = [], idx = [];
  let vOff = 0;

  for (const ly of layers) {
    const cb = new THREE.Color(ly.baseCol);
    const cp = new THREE.Color(ly.peakCol);
    const segs = 68;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      const ridge =
        (Math.sin(t * 12.7 + ly.seed) * 0.32 +
         Math.abs(Math.cos(t * 23.3 + ly.seed * 1.7)) * 0.34 +
         Math.sin(t * 47.9 + ly.seed * 2.9) * 0.14 + 0.42) * ly.baseH;
      pos.push(x, -1.0, ly.z, x, Math.max(0.8, ridge), ly.z);
      uvs.push(t, 0, t, 1);
      cBase.push(cb.r, cb.g, cb.b, cb.r, cb.g, cb.b);
      cPeak.push(cp.r, cp.g, cp.b, cp.r, cp.g, cp.b);
      if (i < segs) {
        const b = vOff + i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    vOff += (segs + 1) * 2;
  }

  const ridgeGeo = new THREE.BufferGeometry();
  ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ridgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  ridgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cBase, 3));
  ridgeGeo.setAttribute('aPeakCol', new THREE.Float32BufferAttribute(cPeak, 3));
  ridgeGeo.setIndex(idx);

  const ridgeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_mist: { value: new THREE.Color(isGrotto ? '#071c28' : '#0b2b3a') },
      u_gold: { value: new THREE.Color('#e2b365') },
    },
    vertexShader: `
      attribute vec3 color;
      attribute vec3 aPeakCol;
      varying vec2 vUv;
      varying vec3 vBase;
      varying vec3 vPeak;
      void main() {
        vUv = uv;
        vBase = color;
        vPeak = aPeakCol;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      varying vec3 vBase;
      varying vec3 vPeak;
      uniform vec3 u_mist;
      uniform vec3 u_gold;
      void main() {
        float h = vUv.y;
        vec3 col = mix(vBase, vPeak, smoothstep(0.20, 0.88, h));
        // 泥金勾山脊线
        float goldRim = smoothstep(0.86, 0.99, h);
        col = mix(col, u_gold, goldRim * 0.58);
        col = mix(u_mist, col, smoothstep(0.05, 0.55, h));
        float alpha = smoothstep(0.0, 0.25, h) * 0.82;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  disposables.geos.push(ridgeGeo);
  disposables.mats.push(ridgeMat);
  group.add(new THREE.Mesh(ridgeGeo, ridgeMat));

  return group;
}

/**
 * 荷塘湖底淤泥浅滩与外围青绿苔岸地形（1 DrawCall）
 */
export function buildLotusPondBedAndShores(levelId, disposables) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#12363e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 180; i++) {
    const x = seeded(i * 4.1) * size;
    const y = seeded(i * 8.3) * size;
    const r = 8 + seeded(i * 12.7) * 26;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(34, 114, 96, 0.30)' : 'rgba(12, 42, 56, 0.32)');
    g.addColorStop(1, 'rgba(18, 54, 62, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 细碎苔石与泥金矿脉颗粒
  for (let i = 0; i < 160; i++) {
    const x = seeded(i * 19.7) * size;
    const y = seeded(i * 29.3) * size;
    const rx = 2 + seeded(i * 31.1) * 5;
    ctx.fillStyle = i % 5 === 0 ? 'rgba(196, 152, 84, 0.25)' : 'rgba(64, 138, 122, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, rx, 0, Math.PI * 2);
    ctx.fill();
  }

  const bedTex = new THREE.CanvasTexture(c);
  bedTex.wrapS = bedTex.wrapT = THREE.RepeatWrapping;
  bedTex.repeat.set(8, 6);
  bedTex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(bedTex);

  const geo = new THREE.PlaneGeometry(34, 24, 88, 64);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  const cDeepBed = new THREE.Color('#061a24');
  const cShoal = new THREE.Color('#134848');
  const cMossShore = new THREE.Color('#1c5e50');
  const cAzuriteSlope = new THREE.Color('#1c5876');
  const cOchreCrest = new THREE.Color('#9e7c47');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // 池心水底 -0.58m，四周外岸自然隆起环抱青绿坡岸（南侧镜头前保持低矮不挡视线）
    const eastRim = Math.max(0, x - 6.6);
    const westRim = Math.max(0, -x - 6.9);
    const northRim = Math.max(0, -z - 3.3);
    const southRim = Math.max(0, z - 3.8);

    const rimFactor = eastRim * 0.65 + westRim * 0.68 + northRim * 0.72 + southRim * 0.28;
    const undulate = Math.sin(x * 0.75 + z * 0.9) * 0.10 + Math.cos(x * 1.3 - z * 1.1) * 0.07;

    let y = -0.56 + undulate * 0.45;
    if (rimFactor > 0.01) {
      y = Math.min(2.4, -0.32 + Math.pow(rimFactor, 1.12) * 0.85 + undulate);
    }
    pos.setY(i, y);

    if (y < -0.25) {
      tmp.lerpColors(cDeepBed, cShoal, THREE.MathUtils.smoothstep(y, -0.62, -0.22));
    } else if (y < 0.35) {
      tmp.lerpColors(cShoal, cMossShore, THREE.MathUtils.smoothstep(y, -0.25, 0.35));
    } else if (y < 1.25) {
      tmp.lerpColors(cMossShore, cAzuriteSlope, THREE.MathUtils.smoothstep(y, 0.35, 1.25));
    } else {
      tmp.lerpColors(cAzuriteSlope, cOchreCrest, THREE.MathUtils.smoothstep(y, 1.25, 2.2) * 0.65);
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: bedTex,
    roughness: 0.90,
    metalness: 0.04,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = `SummerPondTerrain_${levelId}`;
  return mesh;
}

/**
 * `cliff_rock.glb` 单次合批 `InstancedMesh` + 王希孟《千里江山图》石青/石绿/赭金矿物着色（仅 1 DrawCall！）
 */
export function buildInstancedQingluCliffs(cliffRockGltf, placements, isGrotto, disposables) {
  let srcMesh = null;
  cliffRockGltf.scene.traverse((o) => {
    if (o.isMesh && !srcMesh) srcMesh = o;
  });
  if (!srcMesh) return new THREE.Group();

  const mat = srcMesh.material.clone();
  applyQingluMineralShader(mat, { isGrotto });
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
  inst.name = 'QingluCliffInstanced';
  return inst;
}

/**
 * 生成青石凿纹步阶贴图与宋式楠木廊板贴图
 */
function createWalkwayTextures(disposables) {
  // 1. 青石条石拼缝纹理
  const sc = document.createElement('canvas');
  sc.width = 256;
  sc.height = 256;
  const sctx = sc.getContext('2d');
  sctx.fillStyle = '#33535c';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const x = seeded(i * 5.7) * 256;
    const y = seeded(i * 9.1) * 256;
    const r = 6 + seeded(i * 14.3) * 20;
    sctx.fillStyle = i % 2 === 0 ? 'rgba(88, 146, 142, 0.14)' : 'rgba(14, 32, 40, 0.18)';
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }
  sctx.strokeStyle = 'rgba(12, 26, 33, 0.55)';
  sctx.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.lineTo(256, y);
    sctx.stroke();
    const off = (row % 2) * 64;
    for (let col = 0; col < 2; col++) {
      const x = (off + col * 128) % 256;
      sctx.beginPath();
      sctx.moveTo(x, y);
      sctx.lineTo(x, y + 64);
      sctx.stroke();
    }
  }
  // 泥金青苔细缝点缀
  sctx.strokeStyle = 'rgba(122, 198, 182, 0.22)';
  sctx.lineWidth = 1;
  sctx.strokeRect(4, 4, 248, 248);

  const stoneTex = new THREE.CanvasTexture(sc);
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  stoneTex.colorSpace = THREE.SRGBColorSpace;

  // 2. 九曲木廊朱漆楠木板纹理
  const wc = document.createElement('canvas');
  wc.width = 256;
  wc.height = 256;
  const wctx = wc.getContext('2d');
  wctx.fillStyle = '#583b2c';
  wctx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const y = p * 32;
    wctx.fillStyle = p % 2 === 0 ? 'rgba(112, 74, 54, 0.28)' : 'rgba(64, 40, 30, 0.24)';
    wctx.fillRect(0, y + 1, 256, 29);
    wctx.fillStyle = 'rgba(22, 13, 10, 0.65)';
    wctx.fillRect(0, y, 256, 2);
  }
  const woodTex = new THREE.CanvasTexture(wc);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;

  disposables.texs.push(stoneTex, woodTex);
  return { stoneTex, woodTex };
}

/**
 * 真 3D 临水青石叠涩步阶 & 宋式九曲木石水廊（全部使用方整立体条石、折角方台、望柱与木栈桩合批，彻底绝迹圆角水管！共 4 DrawCalls）
 */
export function buildArchitecturalWalkways(levelId, staticCapsules, disposables) {
  const group = new THREE.Group();
  const { stoneTex, woodTex } = createWalkwayTextures(disposables);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: '#8ab4b2',
    roughness: 0.84,
    metalness: 0.06,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: '#c89b7e',
    roughness: 0.78,
    metalness: 0.05,
  });
  const postStoneMat = new THREE.MeshStandardMaterial({
    color: '#4c757c',
    roughness: 0.82,
    metalness: 0.08,
  });
  const postWoodMat = new THREE.MeshStandardMaterial({
    color: '#6b3428',
    roughness: 0.74,
    metalness: 0.08,
  });
  disposables.mats.push(stoneMat, woodMat, postStoneMat, postWoodMat);

  const slabGeo = new THREE.BoxGeometry(1, 1, 1);
  const postGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.geos.push(slabGeo, postGeo);

  const stoneSlabs = [];
  const woodSlabs = [];
  const stonePosts = [];
  const woodPosts = [];

  const dummy = new THREE.Object3D();
  const pushBox = (arr, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    arr.push(dummy.matrix.clone());
  };

  for (const cap of staticCapsules) {
    if (cap.surface !== 'stone') continue;
    const ax = logicToWorldX(cap.ax);
    const az = logicToWorldZ(cap.ay);
    const bx = logicToWorldX(cap.bx);
    const bz = logicToWorldZ(cap.by);
    const width = (cap.r * 2) / SUMMER_LOGIC_PER_METER;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const yaw = -Math.atan2(dz, dx);
    const isWood = cap.deckKind === 'wood';

    if (isWood) {
      // 宋式临水木曲廊：顶面厚木板 (Y=0.14..0.24) + 下方横梁 + 两侧压边木槛 + 水中木桩
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      pushBox(woodSlabs, mx, DECK_SURFACE_Y - 0.055, mz, len + width * 0.55, 0.11, width, yaw);
      // 两端折角方亭台连接座（方整榫卯转角，绝非圆头管！）
      pushBox(woodSlabs, ax, DECK_SURFACE_Y - 0.06, az, width * 1.04, 0.12, width * 1.04, 0);
      pushBox(woodSlabs, bx, DECK_SURFACE_Y - 0.06, bz, width * 1.04, 0.12, width * 1.04, 0);

      // 水下木桩与廊边低矮美人靠短柱
      const spanSteps = Math.max(1, Math.round(len / 1.15));
      const nx = len > 1e-4 ? -dz / len : 0;
      const nz = len > 1e-4 ? dx / len : 1;
      for (let s = 0; s <= spanSteps; s++) {
        const t = s / spanSteps;
        const px = THREE.MathUtils.lerp(ax, bx, t);
        const pz = THREE.MathUtils.lerp(az, bz, t);
        for (const side of [-1, 1]) {
          const ox = px + nx * (width * 0.44) * side;
          const oz = pz + nz * (width * 0.44) * side;
          // 入水木立桩 (Y = -0.45 .. +0.20)
          pushBox(woodPosts, ox, -0.12, oz, 0.11, 0.66, 0.11, yaw);
          // 顶部朱漆矮望柱头 (高出甲板仅 0.14m，精致且绝不阻挡人物跨越影桥)
          if (s > 0 && s < spanSteps) {
            pushBox(woodPosts, ox, DECK_SURFACE_Y + 0.07, oz, 0.09, 0.14, 0.09, yaw);
          }
        }
      }
    } else {
      // 北宋青石叠涩临水步阶：下层宽叠涩石基 (-0.42..0.10) + 上层精凿青石板 (0.10..0.24) + 转角青石方台 + 矮石望柱
      const segCount = Math.max(1, Math.round(len / 0.92));
      const segLen = len / segCount;
      const nx = len > 1e-4 ? -dz / len : 0;
      const nz = len > 1e-4 ? dx / len : 1;

      for (let s = 0; s < segCount; s++) {
        const t = (s + 0.5) / segCount;
        const sx = THREE.MathUtils.lerp(ax, bx, t);
        const sz = THREE.MathUtils.lerp(az, bz, t);
        // 下层入水叠涩条石基座
        pushBox(stonePosts, sx, -0.16, sz, segLen + 0.06, 0.52, width * 1.12, yaw);
        // 上层精凿青石台面（留出 2cm 真实石缝阴影感）
        pushBox(stoneSlabs, sx, DECK_SURFACE_Y - 0.07, sz, Math.max(0.2, segLen - 0.025), 0.14, width, yaw);
      }

      // 首尾方整折角青石月台 + 临水三级踏跺石阶
      for (const [ex, ez] of [[ax, az], [bx, bz]]) {
        pushBox(stonePosts, ex, -0.16, ez, width * 1.14, 0.52, width * 1.14, 0);
        pushBox(stoneSlabs, ex, DECK_SURFACE_Y - 0.07, ez, width * 1.02, 0.14, width * 1.02, 0);
      }

      // 外沿青石矮栏压条与莲瓣短望柱
      const postSteps = Math.max(1, Math.round(len / 1.35));
      for (let s = 0; s <= postSteps; s++) {
        const t = s / postSteps;
        const px = THREE.MathUtils.lerp(ax, bx, t);
        const pz = THREE.MathUtils.lerp(az, bz, t);
        for (const side of [-1, 1]) {
          if (s > 0 && s < postSteps) {
            const ox = px + nx * (width * 0.46) * side;
            const oz = pz + nz * (width * 0.46) * side;
            pushBox(stonePosts, ox, DECK_SURFACE_Y + 0.065, oz, 0.12, 0.13, 0.12, yaw);
          }
        }
      }
    }
  }

  // 2-2 专有：西侧断廊处参差断裂沉水残木（直观引导玩家借旁侧宋式白粉照壁墙影通行）
  if (levelId === '2-2') {
    const bx = logicToWorldX(275);
    const zSouth = logicToWorldZ(515);
    const zNorth = logicToWorldZ(350);
    pushBox(woodSlabs, bx - 0.05, 0.14, zSouth - 0.48, 0.52, 0.08, 0.36, 0.12, -0.22, 0.06);
    pushBox(woodSlabs, bx + 0.08, 0.05, zSouth - 0.72, 0.44, 0.07, 0.28, -0.18, -0.34, -0.10);
    pushBox(woodSlabs, bx - 0.04, 0.14, zNorth + 0.48, 0.50, 0.08, 0.34, -0.10, 0.24, 0.05);
    pushBox(woodSlabs, bx + 0.06, 0.05, zNorth + 0.72, 0.42, 0.07, 0.26, 0.20, 0.35, -0.08);
    pushBox(woodPosts, bx + 0.22, -0.08, (zSouth + zNorth) * 0.5 + 0.35, 0.10, 0.55, 0.10, 0.2, 0.18, -0.22);
  }

  // 在临水影桥交接岸口增设精致青石入水踏跺阶梯
  const stepLandings =
    levelId === '2-1'
      ? [
          { x: logicToWorldX(960) - 0.42, z: logicToWorldZ(490), yaw: 0 },
          { x: logicToWorldX(315) + 0.48, z: logicToWorldZ(515), yaw: Math.PI },
        ]
      : levelId === '2-2'
      ? [
          { x: logicToWorldX(845) - 0.42, z: logicToWorldZ(440), yaw: 0 },
          { x: logicToWorldX(365) + 0.42, z: logicToWorldZ(515), yaw: Math.PI },
        ]
      : [
          { x: logicToWorldX(990) - 0.42, z: logicToWorldZ(495), yaw: 0.1 },
          { x: logicToWorldX(565) + 0.42, z: logicToWorldZ(455), yaw: Math.PI },
          { x: logicToWorldX(515) - 0.42, z: logicToWorldZ(455), yaw: 0.2 },
          { x: logicToWorldX(255) + 0.42, z: logicToWorldZ(375), yaw: Math.PI + 0.2 },
        ];

  for (const ld of stepLandings) {
    const c = Math.cos(ld.yaw);
    const s = Math.sin(ld.yaw);
    for (let k = 0; k < 3; k++) {
      const dist = k * 0.16;
      const h = 0.17 - k * 0.055;
      pushBox(
        stoneSlabs,
        ld.x - c * dist,
        h * 0.5,
        ld.z + s * dist,
        0.18,
        h,
        0.76 - k * 0.06,
        ld.yaw
      );
    }
  }

  const makeInst = (geo, mat, matrices) => {
    if (matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    group.add(inst);
    return inst;
  };

  makeInst(slabGeo, stoneMat, stoneSlabs);
  makeInst(postGeo, postStoneMat, stonePosts);
  makeInst(slabGeo, woodMat, woodSlabs);
  makeInst(postGeo, postWoodMat, woodPosts);

  return group;
}

/**
 * 构建真 3D 碧翠卷边凹杯荷叶几何体（带真实荷叶缺口 V-Notch、荷脐凹窝、起伏荷裙卷边与放射叶脉顶点色）
 */
function createSculpted3DLotusLeafGeometry() {
  const segs = 26;
  const rings = 4;
  const cleftRad = 0.24;
  const span = Math.PI * 2 - cleftRad * 2;

  const positions = [];
  const colors = [];
  const indices = [];

  const cNavel = new THREE.Color('#8cd6ae');
  const cMid = new THREE.Color('#1f7a60');
  const cRim = new THREE.Color('#134e48');
  const cVein = new THREE.Color('#58b894');
  const tmp = new THREE.Color();

  // Center navel vertex (idx 0)
  positions.push(0, 0.018, 0);
  colors.push(cNavel.r, cNavel.g, cNavel.b);

  for (let r = 1; r <= rings; r++) {
    const rf = r / rings;
    for (let s = 0; s <= segs; s++) {
      const sf = s / segs;
      const theta = cleftRad + sf * span;
      // 边缘自然卷边荷裙起伏
      const wave = Math.sin(sf * Math.PI * 7.0) * 0.055 * Math.pow(rf, 2.0);
      const pinch = Math.sin(sf * Math.PI); // 缺口两侧自然收拢下垂
      const rad = rf * (0.90 + 0.10 * pinch + Math.sin(sf * Math.PI * 5.0) * 0.03 * rf);
      const cupY = 0.012 + Math.pow(rf, 1.85) * 0.085 * pinch + wave;

      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      positions.push(x, cupY, z);

      const veinPulse = Math.pow(Math.max(0, Math.cos(sf * Math.PI * 11.0)), 6.0) * (1.0 - rf * 0.35);
      if (rf < 0.45) {
        tmp.lerpColors(cNavel, cMid, rf / 0.45);
      } else {
        tmp.lerpColors(cMid, cRim, (rf - 0.45) / 0.55);
      }
      tmp.lerp(cVein, veinPulse * 0.35);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const rowStride = segs + 1;
  // Fan from center (0) to ring 1
  for (let s = 0; s < segs; s++) {
    indices.push(0, 1 + s + 1, 1 + s);
  }
  // Quad strips between rings
  for (let r = 1; r < rings; r++) {
    const baseA = 1 + (r - 1) * rowStride;
    const baseB = 1 + r * rowStride;
    for (let s = 0; s < segs; s++) {
      const a0 = baseA + s;
      const a1 = baseA + s + 1;
      const b0 = baseB + s;
      const b1 = baseB + s + 1;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建真 3D 含苞/盛放双层粉白青莲花冠几何体（14 瓣立体弧面莲瓣，玉白花托渐变胭脂粉尖）
 */
function createSculpted3DLotusFlowerGeometry() {
  const positions = [];
  const colors = [];
  const indices = [];
  let vOff = 0;

  const cBase = new THREE.Color('#e6f4ec');
  const cMid = new THREE.Color('#f7e8ec');
  const cTip = new THREE.Color('#eb8fa8');
  const tmp = new THREE.Color();

  const addPetal = (yaw, tiltOut, len, wid, yBase) => {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    // 4 rows along petal length: base(1) -> lower-mid(2) -> upper-mid(2) -> tip(1)
    const ptsLocal = [
      [0, 0, 0, 0.0],
      [-wid * 0.45, len * 0.34, len * 0.20 * tiltOut, 0.34],
      [wid * 0.45, len * 0.34, len * 0.20 * tiltOut, 0.34],
      [-wid * 0.50, len * 0.70, len * 0.46 * tiltOut, 0.70],
      [wid * 0.50, len * 0.70, len * 0.46 * tiltOut, 0.70],
      [0, len, len * 0.64 * tiltOut, 1.0],
    ];
    for (const [lx, ly, lz, t] of ptsLocal) {
      const wx = lx * -sy + lz * cy;
      const wz = lx * cy + lz * sy;
      positions.push(wx, yBase + ly, wz);
      if (t < 0.5) tmp.lerpColors(cBase, cMid, t * 2.0);
      else tmp.lerpColors(cMid, cTip, (t - 0.5) * 2.0);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    const b = vOff;
    indices.push(
      b + 0, b + 1, b + 2,
      b + 1, b + 3, b + 4,
      b + 1, b + 4, b + 2,
      b + 3, b + 5, b + 4
    );
    vOff += 6;
  };

  // 外轮 8 瓣舒展青莲瓣 + 内轮 6 瓣含苞立瓣
  for (let i = 0; i < 8; i++) {
    addPetal((i / 8) * Math.PI * 2, 1.15, 0.22, 0.11, 0.02);
  }
  for (let i = 0; i < 6; i++) {
    addPetal(((i + 0.5) / 6) * Math.PI * 2, 0.55, 0.24, 0.095, 0.03);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 真 3D 卷边荷叶群 + 亭亭荷茎 + 粉白青莲与金蕊莲蓬（全部 `InstancedMesh` 合批 = 3 DrawCalls！）
 */
export function build3DLotusPadsAndQinglianBlossoms(levelId, staticCapsules, disposables) {
  const group = new THREE.Group();

  const leafGeo = createSculpted3DLotusLeafGeometry();
  const flowerGeo = createSculpted3DLotusFlowerGeometry();
  const stamenGeo = new THREE.CylinderGeometry(0.045, 0.025, 0.09, 7);
  stamenGeo.translate(0, 0.065, 0);
  disposables.geos.push(leafGeo, flowerGeo, stamenGeo);

  const leafMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  // 着色器内实现零 CPU 开销夏夜荷风微摇
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.u_lotusTime = { value: 0 };
    leafMat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float u_lotusTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float instSeed = 0.0;
         #ifdef USE_INSTANCING
           instSeed = instanceMatrix[3][0] * 1.7 + instanceMatrix[3][2] * 2.3;
         #endif
         transformed.y += sin(u_lotusTime * 1.45 + instSeed + transformed.x * 2.5) * 0.016;`
      );
  };

  const flowerMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.04,
    emissive: new THREE.Color('#281822'),
    emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const stamenMat = new THREE.MeshStandardMaterial({
    color: '#f2c14e',
    emissive: new THREE.Color('#b87c1e'),
    emissiveIntensity: 0.55,
    roughness: 0.5,
  });
  disposables.mats.push(leafMat, flowerMat, stamenMat);

  // 严格避开影桥航道与石阶的精选池面荷丛簇
  const clusterCenters =
    levelId === '2-1'
      ? [
          [-2.95, -1.65], [-1.95, -1.45], [2.25, -0.75], [1.30, 2.85],
          [0.15, 3.15], [-3.10, 3.05], [-4.15, -0.25], [4.35, -0.55],
          [3.65, 2.95], [-5.35, -1.75], [-0.45, -2.55], [4.85, 2.85],
        ]
      : levelId === '2-2'
      ? [
          [-2.75, -1.85], [0.95, -2.15], [0.35, 2.75], [-2.45, 3.05],
          [-3.75, -0.65], [4.45, -1.85], [2.05, 2.85], [-4.65, -2.25],
          [-1.35, -2.65], [4.95, 0.45],
        ]
      : [
          [0.05, -2.05], [1.95, 2.75], [-3.45, 2.55], [-4.05, -1.65],
          [2.75, -0.85], [-1.55, -2.35], [-5.15, 1.95], [3.65, 2.55],
        ];

  const leafMatrices = [];
  const flowerMatrices = [];
  const dummy = new THREE.Object3D();

  const overlapsWalkway = (wx, wz) => {
    const lx = wx * SUMMER_LOGIC_PER_METER + 672;
    const ly = wz * SUMMER_LOGIC_PER_METER + 378;
    for (const cap of staticCapsules) {
      const vx = cap.bx - cap.ax;
      const vy = cap.by - cap.ay;
      const l2 = vx * vx + vy * vy;
      const t = l2 > 1e-4 ? Math.max(0, Math.min(1, ((lx - cap.ax) * vx + (ly - cap.ay) * vy) / l2)) : 0;
      const dx = lx - (cap.ax + t * vx);
      const dy = ly - (cap.ay + t * vy);
      if (Math.hypot(dx, dy) < cap.r + 34) return true;
    }
    return false;
  };

  let seedCounter = 1;
  for (const [cx, cz] of clusterCenters) {
    const leavesInCluster = 5;
    for (let k = 0; k < leavesInCluster; k++) {
      const s = seedCounter++;
      const ang = seeded(s * 5.1) * Math.PI * 2;
      const dist = (k === 0 ? 0.08 : 0.36 + seeded(s * 8.9) * 0.68);
      const wx = cx + Math.cos(ang) * dist;
      const wz = cz + Math.sin(ang) * dist;
      if (overlapsWalkway(wx, wz)) continue;

      const rad = 0.34 + seeded(s * 13.7) * 0.32;
      // 部分挺水高荷叶 (Y=0.08..0.24) + 部分浮水卷边荷叶 (Y=0.012)，营造真正 3D 参差荷塘层次！
      const liftY = k === 1 ? 0.11 + seeded(s * 17.3) * 0.12 : 0.008;
      dummy.position.set(wx, liftY, wz);
      dummy.rotation.set(
        (seeded(s * 19.1) - 0.5) * 0.14,
        seeded(s * 23.7) * Math.PI * 2,
        (seeded(s * 29.3) - 0.5) * 0.14
      );
      dummy.scale.set(rad, rad * (liftY > 0.05 ? 1.35 : 1.0), rad);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());

      if (k === 0 || (k === 2 && seeded(s * 31.7) > 0.35)) {
        dummy.position.set(wx + 0.10, liftY + 0.06 + seeded(s * 37.1) * 0.10, wz + 0.06);
        dummy.rotation.set(
          (seeded(s * 41.3) - 0.5) * 0.16,
          seeded(s * 43.9) * Math.PI * 2,
          (seeded(s * 47.1) - 0.5) * 0.16
        );
        const fScale = 0.85 + seeded(s * 53.3) * 0.42;
        dummy.scale.setScalar(fScale);
        dummy.updateMatrix();
        flowerMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
  leafMatrices.forEach((m, i) => leafInst.setMatrixAt(i, m));
  leafInst.instanceMatrix.needsUpdate = true;
  leafInst.castShadow = true;
  leafInst.receiveShadow = true;
  group.add(leafInst);

  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerMatrices.length);
  const stamenInst = new THREE.InstancedMesh(stamenGeo, stamenMat, flowerMatrices.length);
  flowerMatrices.forEach((m, i) => {
    flowerInst.setMatrixAt(i, m);
    stamenInst.setMatrixAt(i, m);
  });
  flowerInst.instanceMatrix.needsUpdate = true;
  stamenInst.instanceMatrix.needsUpdate = true;
  group.add(flowerInst, stamenInst);

  return {
    group,
    update(timeSec) {
      if (leafMat.userData.shader) {
        leafMat.userData.shader.uniforms.u_lotusTime.value = timeSec;
      }
    },
  };
}

/**
 * 零 FBO 深靛碧玉荷塘水体着色器（夏夜微澜水波 + 石青流萤/朱砂宫灯/冷银月光实时波光倒影 + 旅人踏水双色涟漪，仅 1 DrawCall！）
 */
export function buildDeepIndigoLotusWater(levelId, disposables) {
  const isGrotto = levelId === '2-3';
  const geo = new THREE.PlaneGeometry(34, 24, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_waterDeep: { value: new THREE.Color(isGrotto ? '#061a28' : '#082230') },
      u_waterJade: { value: new THREE.Color(isGrotto ? '#0f384c' : '#144c5c') },
      u_skySheen: { value: new THREE.Color(isGrotto ? '#265c78' : '#2a7282') },
      u_fogColor: { value: new THREE.Color(isGrotto ? '#061520' : '#092230') },
      u_fireflyPos: { value: new THREE.Vector3(5, 0.8, 0) },
      u_lanternPosA: { value: new THREE.Vector3(5, 0.8, 2) },
      u_lanternPosB: { value: new THREE.Vector3(999, 0.8, 999) },
      u_moonSpotPos: { value: new THREE.Vector3(isGrotto ? 1.43 : 999, 0.5, -0.18) },
      u_travelerPos: { value: new THREE.Vector3(5, 0.2, 2) },
      u_onShadow: { value: 0.0 },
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
      uniform vec3 u_waterDeep;
      uniform vec3 u_waterJade;
      uniform vec3 u_skySheen;
      uniform vec3 u_fogColor;
      uniform vec3 u_fireflyPos;
      uniform vec3 u_lanternPosA;
      uniform vec3 u_lanternPosB;
      uniform vec3 u_moonSpotPos;
      uniform vec3 u_travelerPos;
      uniform float u_onShadow;
      uniform float u_time;

      void main() {
        vec2 p = vWorldPos.xz;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, V.y), 2.3);

        // 双频夏夜微澜水波
        float w1 = sin(p.x * 2.6 + p.y * 3.4 - u_time * 1.35);
        float w2 = cos(p.x * 4.1 - p.y * 4.8 + u_time * 1.05);
        float w3 = sin((p.x + p.y) * 6.5 - u_time * 1.9) * 0.35;
        float wave = 0.45 * w1 + 0.40 * w2 + 0.15 * w3;

        // 碧玉石绿浅滩晕染
        float shoal = smoothstep(5.8, 1.2, length(p * vec2(0.55, 0.95)));
        vec3 col = mix(u_waterDeep, u_waterJade, shoal * 0.62 + wave * 0.08);
        col = mix(col, u_skySheen, clamp(fresnel * 0.45 + smoothstep(0.65, 0.98, wave) * 0.12, 0.0, 0.65));

        // 1) 石青流萤群水面碎银青波倒影
        vec2 dFF = p - (u_fireflyPos.xz + vec2(wave * 0.12, 0.18));
        float ffDist = length(dFF * vec2(1.0, 0.82));
        float ffGlow = exp(-ffDist * 1.15) * (0.65 + 0.35 * sin(wave * 4.0 + u_time * 3.2));
        col += vec3(0.16, 0.88, 0.82) * ffGlow * 0.46;

        // 2) 朱砂宫灯暖红灯晕水波倒影
        for (int k = 0; k < 2; k++) {
          vec3 lp = k == 0 ? u_lanternPosA : u_lanternPosB;
          vec2 dL = p - (lp.xz + vec2(wave * 0.14, 0.22));
          float lDist = length(dL * vec2(1.0, 0.78));
          float lGlow = exp(-lDist * 1.05) * (0.68 + 0.32 * cos(wave * 3.6 - u_time * 2.6));
          col += vec3(0.96, 0.38, 0.16) * lGlow * 0.40;
        }

        // 3) 2-3 石窟冷银月光水波辉映
        float mDist = length((p - u_moonSpotPos.xz) * vec2(0.75, 1.0));
        float mGlow = exp(-mDist * 0.85) * (0.6 + 0.4 * smoothstep(0.1, 0.9, wave));
        col += vec3(0.55, 0.78, 0.96) * mGlow * 0.28;

        // 4) 行者踏影涉水时脚边荡开的石青×朱砂双色水墨涟漪
        float dFoot = length(p - u_travelerPos.xz);
        float rippleWave = sin(dFoot * 15.0 - u_time * 5.2);
        float ringCyan = smoothstep(0.52, 0.96, rippleWave) * exp(-dFoot * 1.75);
        float ringWarm = smoothstep(0.52, 0.96, -rippleWave) * exp(-dFoot * 1.95);
        float rippleAmp = 0.22 + 0.45 * u_onShadow;
        col += vec3(0.22, 0.90, 0.84) * ringCyan * rippleAmp;
        col += vec3(0.95, 0.44, 0.20) * ringWarm * rippleAmp * 0.82;

        float camDist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(camDist * 0.014, 2.0));
        col = mix(col, u_fogColor, clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, clamp(0.84 + fresnel * 0.10, 0.82, 0.95));
      }
    `,
  });

  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.0, 0);
  mesh.renderOrder = 2;
  mesh.name = 'SummerLotusWater';
  return mesh;
}

/**
 * 机制 A：严格贴合荷塘水面 `Y = 0.015` 的凝实水墨影桥网格（零悬空！支持冷青萤影 / 朱砂灯影 / 水阁雕窗菱格冷月影）
 */
export function buildCondensedWaterShadowMesh(disposables) {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 28, 8);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0.5, 0, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_travelerPos: { value: new THREE.Vector3(0, 0, 0) },
      u_time: { value: 0.0 },
      u_inkCore: { value: new THREE.Color('#051118') },
      u_rimPrimary: { value: new THREE.Color('#38e8d8') },
      u_rimSecondary: { value: new THREE.Color('#ff7238') },
      u_isMoonLattice: { value: 0.0 },
      u_lengthMeters: { value: 3.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform vec3 u_travelerPos;
      uniform float u_time;
      uniform vec3 u_inkCore;
      uniform vec3 u_rimPrimary;
      uniform vec3 u_rimSecondary;
      uniform float u_isMoonLattice;
      uniform float u_lengthMeters;

      void main() {
        float u = vUv.x;
        float vOff = abs(vUv.y - 0.5) * 2.0;

        // 水墨飞白晕染边缘轮廓
        float rippleShift = sin(u * 18.0 - u_time * 1.8 + vUv.y * 7.0) * 0.045;
        float halfProfile = mix(0.78, 0.92, sin(u * 3.14159));
        float mask = 1.0 - smoothstep(halfProfile - 0.24 + rippleShift, halfProfile + rippleShift, vOff);
        float endFade = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.95, 1.0, u));

        // 浓墨凝实影核 + 冷青/暖红水墨晕染光边
        vec3 col = u_inkCore;
        float rimBand = smoothstep(0.06, 0.42, mask) * (1.0 - smoothstep(0.42, 0.84, mask));
        col = mix(col, u_rimPrimary, rimBand * 0.66);

        // 投影内部建筑飞檐肋骨 或 2-3 水阁雕窗菱格冰裂纹月影
        float motif = 0.0;
        if (u_isMoonLattice > 0.5) {
          float gx = abs(fract(u * u_lengthMeters * 1.45 + (vUv.y - 0.5) * 1.6) - 0.5);
          float gy = abs(fract(u * u_lengthMeters * 1.45 - (vUv.y - 0.5) * 1.6) - 0.5);
          float lattice = 1.0 - smoothstep(0.035, 0.095, min(gx, gy));
          motif = lattice * smoothstep(0.35, 0.80, mask);
        } else {
          float rib = abs(sin(u * u_lengthMeters * 4.2 + cos(vOff * 2.6) * 0.6));
          motif = (1.0 - smoothstep(0.0, 0.14, rib)) * smoothstep(0.35, 0.78, mask) * 0.65;
        }
        col = mix(col, u_rimPrimary, motif * 0.42);

        // 踩踏影面时脚边荡开冷青×朱砂双色涟漪
        float dFoot = length(vWorldPos.xz - u_travelerPos.xz);
        float rw = sin(dFoot * 16.0 - u_time * 5.0);
        float r1 = smoothstep(0.50, 0.96, rw) * exp(-dFoot * 1.9);
        float r2 = smoothstep(0.50, 0.96, -rw) * exp(-dFoot * 2.1);
        col = mix(col, u_rimPrimary, r1 * 0.52);
        col = mix(col, u_rimSecondary, r2 * 0.42);

        float alpha = mask * endFade * 0.92 + (r1 + r2) * 0.14;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
      }
    `,
  });

  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.visible = false;
  return mesh;
}

export function syncCondensedWaterShadowMesh(mesh, ws, travelerPos, timeSec) {
  if (!ws) {
    mesh.visible = false;
    return;
  }
  const ax = logicToWorldX(ws.ax);
  const az = logicToWorldZ(ws.ay);
  const bx = logicToWorldX(ws.bx);
  const bz = logicToWorldZ(ws.by);
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len <= 0.04) {
    mesh.visible = false;
    return;
  }

  mesh.visible = true;
  mesh.position.set(ax, WATER_SHADOW_Y, az);
  mesh.rotation.y = -Math.atan2(dz, dx);
  const widthM = (ws.width / SUMMER_LOGIC_PER_METER) * 1.32;
  mesh.scale.set(len, 1, widthM);

  const u = mesh.material.uniforms;
  u.u_travelerPos.value.copy(travelerPos);
  u.u_time.value = timeSec;
  u.u_lengthMeters.value = len;

  if (ws.tone === 'cyan') {
    u.u_inkCore.value.set('#051720');
    u.u_rimPrimary.value.set('#38e8d8');
    u.u_rimSecondary.value.set('#ff7638');
    u.u_isMoonLattice.value = 0.0;
  } else if (ws.tone === 'moon') {
    u.u_inkCore.value.set('#071626');
    u.u_rimPrimary.value.set('#bce2ff');
    u.u_rimSecondary.value.set('#38e8d8');
    u.u_isMoonLattice.value = 1.0;
  } else {
    u.u_inkCore.value.set('#180c0b');
    u.u_rimPrimary.value.set('#ff7436');
    u.u_rimSecondary.value.set('#38e8d8');
    u.u_isMoonLattice.value = 0.0;
  }
}

/**
 * 冷青萤影与朱砂暖影在水面交汇处的琉璃双色光晕盘 (`Y = 0.017`)
 */
export function buildConfluenceHaloMesh(disposables) {
  const geo = new THREE.PlaneGeometry(1.65, 1.65);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { u_time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      uniform float u_time;
      void main() {
        vec2 d = (vUv - 0.5) * 2.0;
        float r = length(d);
        float ang = atan(d.y, d.x);
        float ring = exp(-r * 2.4) * (0.65 + 0.35 * sin(r * 10.0 - u_time * 3.4));
        vec3 cyan = vec3(0.22, 0.92, 0.85);
        vec3 warm = vec3(0.98, 0.45, 0.22);
        vec3 col = mix(cyan, warm, 0.5 + 0.5 * sin(ang * 2.0 + u_time * 1.8));
        gl_FragColor = vec4(col, clamp(ring * 0.65, 0.0, 0.75));
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  mesh.visible = false;
  return mesh;
}

/**
 * 石青流萤群 (`石青流萤群`：28 粒 3D 空间灵动盘旋发光体 `InstancedMesh` + 真实 `#38e8d8` `THREE.PointLight`，仅 1 DrawCall！)
 */
export function buildAzuriteFireflySwarm(disposables, count = 28) {
  const group = new THREE.Group();
  const geo = new THREE.OctahedronGeometry(0.055, 1);
  const mat = new THREE.MeshBasicMaterial({
    color: '#76fff2',
    transparent: true,
    opacity: 0.95,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const inst = new THREE.InstancedMesh(geo, mat, count);
  inst.frustumCulled = false;
  const cCyan = new THREE.Color('#38e8d8');
  const cPale = new THREE.Color('#b6fff6');
  const motes = [];
  for (let i = 0; i < count; i++) {
    inst.setColorAt(i, i % 3 === 0 ? cPale : cCyan);
    motes.push({
      x: 0,
      y: 0.75,
      z: 0,
      phase: i * 0.67,
      orbitR: 0.22 + (i % 7) * 0.09,
      speed: 1.55 + (i % 5) * 0.34,
      yBase: 0.42 + (i % 6) * 0.16,
      sc: 0.65 + (i % 4) * 0.24,
    });
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  group.add(inst);

  const light = new THREE.PointLight('#38e8d8', 7.5, 9.2, 1.55);
  light.position.set(0, 0.85, 0);
  group.add(light);

  const dummy = new THREE.Object3D();
  const anchorWorld = new THREE.Vector3();

  function snapTo(wx, wz) {
    anchorWorld.set(wx, 0.75, wz);
    light.position.set(wx, 0.92, wz);
    for (const m of motes) {
      m.x = wx + Math.cos(m.phase) * m.orbitR;
      m.z = wz + Math.sin(m.phase) * m.orbitR;
      m.y = m.yBase;
    }
  }

  function update(dt, timeSec, targetWx, targetWz, isSettled = false) {
    const k = Math.min(1, dt * 5.8);
    anchorWorld.x += (targetWx - anchorWorld.x) * k;
    anchorWorld.z += (targetWz - anchorWorld.z) * k;
    light.position.set(anchorWorld.x, isSettled ? 1.05 : 0.92, anchorWorld.z);
    light.intensity = (isSettled ? 9.2 : 7.0) + Math.sin(timeSec * 3.8) * 0.8;

    for (let i = 0; i < count; i++) {
      const m = motes[i];
      const a = timeSec * m.speed + m.phase;
      const rad = m.orbitR * (isSettled ? 0.78 : 1.05);
      const tx = targetWx + Math.cos(a) * rad + Math.sin(a * 1.7) * 0.08;
      const tz = targetWz + Math.sin(a) * rad + Math.cos(a * 1.4) * 0.08;
      const ty = (isSettled ? 0.58 : 0.42) + m.yBase * 0.65 + Math.sin(a * 1.5 + i) * 0.18;

      m.x += (tx - m.x) * Math.min(1, dt * 6.2);
      m.y += (ty - m.y) * Math.min(1, dt * 6.2);
      m.z += (tz - m.z) * Math.min(1, dt * 6.2);

      const pulse = m.sc * (0.72 + 0.36 * Math.sin(timeSec * 5.2 + m.phase * 2.1));
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(a * 0.5, a, 0);
      dummy.scale.setScalar(pulse);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  return { group, light, anchorWorld, snapTo, update };
}

/**
 * 复用烘焙后的 2-DrawCall `palace_lantern.glb` 创建场景悬挂宫灯实例
 */
export function createBakedPalaceLanternInstance(bakedLantern, disposables, {
  scale = 1.32,
  lit = true,
  withPointLight = true,
  lightIntensity = 8.4,
  lightDistance = 9.5,
} = {}) {
  const group = new THREE.Group();
  const frameMesh = new THREE.Mesh(bakedLantern.frameGeo, bakedLantern.frameMat);
  frameMesh.scale.setScalar(scale);
  frameMesh.castShadow = true;

  const coreMat = new THREE.MeshStandardMaterial({
    color: '#ffb660',
    emissive: new THREE.Color(lit ? '#ff7432' : '#2a1a14'),
    emissiveIntensity: lit ? 4.4 : 0.15,
    roughness: 0.35,
  });
  disposables.mats.push(coreMat);
  const coreMesh = new THREE.Mesh(bakedLantern.coreGeo, coreMat);
  coreMesh.scale.setScalar(scale);
  group.add(frameMesh, coreMesh);

  let ptLight = null;
  if (withPointLight) {
    ptLight = new THREE.PointLight('#ff7c3a', lit ? lightIntensity : 0.0, lightDistance, 1.65);
    ptLight.position.set(0, -0.22 * scale, 0);
    group.add(ptLight);
  }

  function setLit(isLit) {
    coreMat.emissive.set(isLit ? '#ff7432' : '#2a1a14');
    coreMat.emissiveIntensity = isLit ? 4.4 : 0.15;
    if (ptLight) ptLight.intensity = isLit ? lightIntensity : 0.0;
  }

  return { group, frameMesh, coreMesh, ptLight, setLit };
}

/**
 * `pavilion.glb` 碧瓦临水荷亭（带八角青石基座与飞檐悬暖灯）
 */
export function buildSongWatersidePavilion(models, bakedLantern, disposables, {
  x,
  y = DECK_SURFACE_Y,
  z,
  scale = 0.66,
  rotY = 0,
  tint = '#cde6e0',
  withEaveLantern = true,
  withPointLight = false,
} = {}) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  // 八角青石须弥亭台底座
  const plinthGeo = new THREE.CylinderGeometry(2.15 * scale, 2.35 * scale, 0.36, 8);
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#395d66', roughness: 0.85, metalness: 0.06 });
  disposables.geos.push(plinthGeo);
  disposables.mats.push(plinthMat);
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.16;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  const pav = models.pavilion.scene.clone(true);
  harmonizeSummerSongModel(pav, {
    tint,
    roughnessFloor: 0.78,
    metalnessCap: 0.12,
    inkRim: 0.24,
    inkRimColor: '#071a24',
    castShadow: true,
    receiveShadow: true,
    clonedMaterialsOut: disposables.mats,
  });
  pav.scale.setScalar(scale);
  group.add(pav);

  let eaveLantern = null;
  if (withEaveLantern) {
    eaveLantern = createBakedPalaceLanternInstance(bakedLantern, disposables, {
      scale: 1.15 * Math.max(0.75, scale),
      lit: true,
      withPointLight,
      lightIntensity: 7.5,
      lightDistance: 8.5,
    });
    eaveLantern.group.position.set(0, 2.35 * scale, 1.38 * scale);
    group.add(eaveLantern.group);
  }

  return { group, pav, eaveLantern };
}

/**
 * 青莲引萤石台 / 中洲驻萤石墩（雕刻仰覆青莲瓣石座 + 碧玉萤火灯盏）
 */
export function buildQinglianFireflyAltar(disposables, x, z, y = DECK_SURFACE_Y) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#3b646b', roughness: 0.84, metalness: 0.08 });
  const orbMat = new THREE.MeshStandardMaterial({
    color: '#2fd8c8',
    emissive: new THREE.Color('#135856'),
    emissiveIntensity: 0.65,
    roughness: 0.28,
    transparent: true,
    opacity: 0.92,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#38e8d8',
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.mats.push(stoneMat, orbMat, ringMat);

  const colGeo = new THREE.CylinderGeometry(0.16, 0.26, 0.54, 8);
  const bowlGeo = new THREE.CylinderGeometry(0.28, 0.15, 0.14, 8);
  const orbGeo = new THREE.OctahedronGeometry(0.095, 1);
  const ringGeo = new THREE.RingGeometry(0.34, 0.44, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(colGeo, bowlGeo, orbGeo, ringGeo);

  const col = new THREE.Mesh(colGeo, stoneMat);
  col.position.y = 0.27;
  col.castShadow = true;
  const bowl = new THREE.Mesh(bowlGeo, stoneMat);
  bowl.position.y = 0.58;
  bowl.castShadow = true;
  const orb = new THREE.Mesh(orbGeo, orbMat);
  orb.position.y = 0.72;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.022;

  group.add(col, bowl, orb, ring);

  function setSettled(settled, timeSec = 0) {
    orbMat.emissive.set(settled ? '#28ccb8' : '#144c4a');
    orbMat.emissiveIntensity = settled ? 1.85 + Math.sin(timeSec * 3.5) * 0.25 : 0.55;
    orb.rotation.y = timeSec * 1.4;
    ring.scale.setScalar(settled ? 1.04 + Math.sin(timeSec * 3.2) * 0.06 : 0.90);
    ringMat.opacity = settled ? 0.72 : 0.36;
  }

  return { group, orb, ring, setSettled };
}

/**
 * 2-1 东岸青石鹤颈灯桩（可挂/取 `palace_lantern.glb`）
 */
export function buildEastShoreLanternPost(bakedLantern, disposables, x, z, y = DECK_SURFACE_Y) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#496e75', roughness: 0.84, metalness: 0.08 });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ff7c3a',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.mats.push(stoneMat, ringMat);

  const baseGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.22, 8);
  const poleGeo = new THREE.CylinderGeometry(0.065, 0.085, 1.85, 8);
  const armGeo = new THREE.BoxGeometry(0.58, 0.08, 0.08);
  const ringGeo = new THREE.RingGeometry(0.36, 0.48, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(baseGeo, poleGeo, armGeo, ringGeo);

  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 0.11;
  const pole = new THREE.Mesh(poleGeo, stoneMat);
  pole.position.set(0.14, 1.02, 0);
  pole.castShadow = true;
  const arm = new THREE.Mesh(armGeo, stoneMat);
  arm.position.set(-0.08, 1.88, 0);
  arm.castShadow = true;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.025;

  const hungLantern = createBakedPalaceLanternInstance(bakedLantern, disposables, {
    scale: 1.32,
    lit: true,
    withPointLight: true,
    lightIntensity: 9.2,
    lightDistance: 10.5,
  });
  hungLantern.group.position.set(-0.32, 1.84, 0);

  group.add(base, pole, arm, ring, hungLantern.group);

  function sync(isHung, timeSec = 0) {
    hungLantern.group.visible = isHung;
    hungLantern.setLit(isHung);
    if (isHung) {
      hungLantern.group.rotation.z = Math.sin(timeSec * 1.9) * 0.04;
    }
    ringMat.opacity = isHung ? 0.85 : 0.48 + 0.18 * Math.sin(timeSec * 3.4);
  }

  return { group, hungLantern, sync };
}

/**
 * 2-2 可旋转 3D 双面镂空宫灯架（石刻罗盘底座 + 紫檀双挑臂 + 双面 `palace_lantern.glb`）
 */
export function buildRotatableDoubleLanternStand(bakedLantern, disposables, x, z, y = DECK_SURFACE_Y) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#486c73', roughness: 0.84 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5c2d22', roughness: 0.72, metalness: 0.12 });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ff8240',
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.mats.push(stoneMat, woodMat, ringMat);

  const dialGeo = new THREE.CylinderGeometry(0.42, 0.50, 0.16, 12);
  const mastGeo = new THREE.CylinderGeometry(0.065, 0.08, 1.92, 8);
  const crossArmGeo = new THREE.BoxGeometry(1.16, 0.09, 0.09);
  const fretFrameGeo = new THREE.TorusGeometry(0.28, 0.03, 6, 16);
  const ringGeo = new THREE.RingGeometry(0.50, 0.62, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposables.geos.push(dialGeo, mastGeo, crossArmGeo, fretFrameGeo, ringGeo);

  const dial = new THREE.Mesh(dialGeo, stoneMat);
  dial.position.y = 0.08;
  dial.receiveShadow = true;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.025;
  group.add(dial, ring);

  const rotor = new THREE.Group();
  const mast = new THREE.Mesh(mastGeo, woodMat);
  mast.position.y = 1.02;
  mast.castShadow = true;
  const crossArm = new THREE.Mesh(crossArmGeo, woodMat);
  crossArm.position.y = 1.88;
  crossArm.castShadow = true;
  const fret = new THREE.Mesh(fretFrameGeo, woodMat);
  fret.position.y = 1.56;
  rotor.add(mast, crossArm, fret);

  const lanA = createBakedPalaceLanternInstance(bakedLantern, disposables, {
    scale: 1.24,
    lit: true,
    withPointLight: true,
    lightIntensity: 8.6,
    lightDistance: 10.5,
  });
  lanA.group.position.set(-0.52, 1.84, 0);

  const lanB = createBakedPalaceLanternInstance(bakedLantern, disposables, {
    scale: 1.24,
    lit: true,
    withPointLight: false,
  });
  lanB.group.position.set(0.52, 1.84, 0);

  rotor.add(lanA.group, lanB.group);
  group.add(rotor);

  function sync(visualDeg, timeSec = 0) {
    rotor.rotation.y = THREE.MathUtils.degToRad(-visualDeg + 25);
    lanA.group.rotation.z = Math.sin(timeSec * 2.0) * 0.035;
    lanB.group.rotation.z = -Math.sin(timeSec * 2.0) * 0.035;
    ring.scale.setScalar(0.96 + 0.06 * Math.sin(timeSec * 3.0));
  }

  return { group, rotor, lanA, lanB, sync };
}

/**
 * 2-2 机制 B：临水宋式白粉照壁 + 嵌入 `water_pavilion_window.glb` 镂空花窗 + 竖直墙面投影墨影与贴墙凝墨栈道 + 彼岸月洞门
 */
export function buildLevel22ScreenWallAndMoonGate(models, disposables) {
  const root = new THREE.Group();

  // 宋式温润灰白粉墙石灰肌理（抑制强光过曝，使投射其上的墨影清晰如画！）
  const wc = document.createElement('canvas');
  wc.width = 256;
  wc.height = 256;
  const wctx = wc.getContext('2d');
  wctx.fillStyle = '#c8c4b8';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    const x = seeded(i * 3.9) * 256;
    const y = seeded(i * 8.1) * 256;
    const r = 10 + seeded(i * 12.3) * 30;
    const g = wctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(104, 112, 112, 0.16)' : 'rgba(232, 228, 218, 0.18)');
    g.addColorStop(1, 'rgba(200, 196, 184, 0)');
    wctx.fillStyle = g;
    wctx.beginPath();
    wctx.arc(x, y, r, 0, Math.PI * 2);
    wctx.fill();
  }
  const plasterTex = new THREE.CanvasTexture(wc);
  plasterTex.colorSpace = THREE.SRGBColorSpace;
  disposables.texs.push(plasterTex);

  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: '#bcc8c6', roughness: 0.94, metalness: 0.0 });
  const dadoMat = new THREE.MeshStandardMaterial({ color: '#33525b', roughness: 0.86 });
  const tileMat = new THREE.MeshStandardMaterial({ color: '#1b4d52', roughness: 0.76, metalness: 0.10 });
  disposables.mats.push(plasterMat, dadoMat, tileMat);

  const wallX = logicToWorldX(275) - 0.42;
  const zSouth = logicToWorldZ(515);
  const zNorth = logicToWorldZ(350);
  const wallMidZ = (zSouth + zNorth) * 0.5;
  const wallLen = zSouth - zNorth + 0.56;

  const dadoGeo = new THREE.BoxGeometry(0.38, 0.68, wallLen + 0.16);
  const wallGeo = new THREE.BoxGeometry(0.30, 2.15, wallLen);
  const eaveGeo = new THREE.BoxGeometry(0.62, 0.16, wallLen + 0.36);
  disposables.geos.push(dadoGeo, wallGeo, eaveGeo);

  const dado = new THREE.Mesh(dadoGeo, dadoMat);
  dado.position.set(wallX, -0.08, wallMidZ);
  const screenWall = new THREE.Mesh(wallGeo, plasterMat);
  screenWall.position.set(wallX, 1.32, wallMidZ);
  screenWall.castShadow = true;
  screenWall.receiveShadow = true;
  const eave = new THREE.Mesh(eaveGeo, tileMat);
  eave.position.set(wallX, 2.46, wallMidZ);
  eave.castShadow = true;
  root.add(dado, screenWall, eave);

  // 北段曲廊白粉花墙嵌入真实 3D 烘焙 `water_pavilion_window.glb` 镂空雕窗（仅 3 DrawCalls！）
  const bakedWin = buildBakedWaterPavilionWindow(models.water_pavilion_window, disposables, {
    openAngleRad: 0.38,
    tintHex: '#c8dcd8',
  });
  bakedWin.root.scale.setScalar(0.62);
  bakedWin.root.rotation.y = Math.PI * 0.5;
  bakedWin.root.position.set(wallX + 0.04, 0.42, zNorth - 0.68);
  root.add(bakedWin.root);

  // 彼岸终点正统宋式方墙圆洞【月洞门】(`ShapeGeometry` 方粉墙内挖圆门洞 + 碧瓦屋脊帽)
  const goalX = logicToWorldX(264);
  const goalGateZ = logicToWorldZ(284);
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-1.35, 0.0);
  wallShape.lineTo(1.35, 0.0);
  wallShape.lineTo(1.35, 2.28);
  wallShape.lineTo(-1.35, 2.28);
  wallShape.closePath();
  const moonHole = new THREE.Path();
  moonHole.absarc(0, 1.06, 0.78, 0, Math.PI * 2, true);
  wallShape.holes.push(moonHole);

  const moonWallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.24, bevelEnabled: false, curveSegments: 24 });
  moonWallGeo.translate(0, 0, -0.12);
  const moonFrameGeo = new THREE.TorusGeometry(0.78, 0.055, 8, 28);
  const moonCapGeo = new THREE.BoxGeometry(2.96, 0.16, 0.52);
  disposables.geos.push(moonWallGeo, moonFrameGeo, moonCapGeo);

  const moonArch = new THREE.Mesh(moonWallGeo, plasterMat);
  moonArch.position.set(goalX, DECK_SURFACE_Y - 0.04, goalGateZ);
  moonArch.castShadow = true;
  moonArch.receiveShadow = true;
  const moonTrim = new THREE.Mesh(moonFrameGeo, tileMat);
  moonTrim.position.set(goalX, DECK_SURFACE_Y + 1.02, goalGateZ);
  const moonCap = new THREE.Mesh(moonCapGeo, tileMat);
  moonCap.position.set(goalX, DECK_SURFACE_Y + 2.28, goalGateZ);
  moonCap.castShadow = true;
  root.add(moonArch, moonTrim, moonCap);

  // 竖直白粉照壁东立面上的实时浓墨飞檐垂柳墙影（高对比浓墨核 + 朱砂暖边）
  const wallShadowGeo = new THREE.PlaneGeometry(wallLen - 0.12, 1.85);
  wallShadowGeo.rotateY(Math.PI * 0.5);
  const wallShadowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_active: { value: 0.0 },
      u_time: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      uniform float u_active;
      uniform float u_time;
      void main() {
        if (u_active < 0.02) discard;
        // 廊檐与太湖石浓墨实影横贯照壁下半部，上方垂柳疏影轻拂
        float eaveWave = 0.52 + 0.06 * sin(vUv.x * 12.5);
        float bridgeBand = smoothstep(0.03, 0.12, vUv.y) * (1.0 - smoothstep(eaveWave - 0.08, eaveWave + 0.04, vUv.y));
        float willow = sin(vUv.x * 26.0 + sin(vUv.y * 9.0 + u_time * 1.5)) * 0.5 + 0.5;
        float branches = smoothstep(0.50, 0.96, vUv.y) * smoothstep(0.42, 0.86, willow) * 0.65;
        float mask = clamp(bridgeBand + branches * 0.72, 0.0, 1.0);
        vec3 ink = vec3(0.03, 0.06, 0.08);
        float warmRim = smoothstep(eaveWave - 0.09, eaveWave - 0.02, vUv.y) * (1.0 - smoothstep(eaveWave - 0.02, eaveWave + 0.06, vUv.y));
        vec3 col = mix(ink, vec3(0.96, 0.38, 0.16), warmRim * 0.78);
        gl_FragColor = vec4(col, mask * 0.95 * u_active);
      }
    `,
  });
  disposables.geos.push(wallShadowGeo);
  disposables.mats.push(wallShadowMat);
  const wallShadowMesh = new THREE.Mesh(wallShadowGeo, wallShadowMat);
  wallShadowMesh.position.set(wallX + 0.165, 1.06, wallMidZ);
  wallShadowMesh.renderOrder = 3;
  root.add(wallShadowMesh);

  // 紧贴照壁东立面的可踏凝墨影廊踏板 (Y = DECK_SURFACE_Y, 零悬空连接断廊南北端！)
  const ledgeGeo = new THREE.BoxGeometry(0.62, 0.08, zSouth - zNorth + 0.12);
  const ledgeMat = new THREE.MeshStandardMaterial({
    color: '#081218',
    emissive: new THREE.Color('#7a2b14'),
    emissiveIntensity: 0.48,
    roughness: 0.68,
    transparent: true,
    opacity: 0.94,
  });
  disposables.geos.push(ledgeGeo);
  disposables.mats.push(ledgeMat);
  const ledgeMesh = new THREE.Mesh(ledgeGeo, ledgeMat);
  ledgeMesh.position.set(logicToWorldX(275) - 0.06, DECK_SURFACE_Y - 0.03, wallMidZ);
  ledgeMesh.visible = false;
  root.add(ledgeMesh);

  let blend = 0;
  function sync(active, dt, timeSec) {
    const tgt = active ? 1.0 : 0.0;
    blend += (tgt - blend) * Math.min(1, dt * 8.0);
    wallShadowMat.uniforms.u_active.value = blend;
    wallShadowMat.uniforms.u_time.value = timeSec;
    ledgeMesh.visible = blend > 0.25;
    ledgeMat.opacity = 0.94 * blend;
  }

  return { root, sync };
}

/**
 * 2-3 可旋转 45° 步进的 3D 青石铜镜碑 (`青石铜镜碑·壹 / 贰`)
 */
export function buildBronzeMirrorStele(disposables, x, z, labelIdx = 1, y = DECK_SURFACE_Y) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#3b616b', roughness: 0.84, metalness: 0.08 });
  const bronzeRimMat = new THREE.MeshStandardMaterial({
    color: '#9e8452',
    roughness: 0.36,
    metalness: 0.82,
  });
  const mirrorFaceMat = new THREE.MeshStandardMaterial({
    color: '#d8eeff',
    emissive: new THREE.Color('#5a98c8'),
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.92,
  });
  const dialRingMat = new THREE.MeshBasicMaterial({
    color: '#9ad4ff',
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.mats.push(stoneMat, bronzeRimMat, mirrorFaceMat, dialRingMat);

  // 八卦罗盘青石碑座
  const plinthGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.22, 8);
  const dialGeo = new THREE.RingGeometry(0.50, 0.62, 16);
  dialGeo.rotateX(-Math.PI / 2);
  const yokeGeo = new THREE.BoxGeometry(0.68, 0.82, 0.16);
  const bezelGeo = new THREE.TorusGeometry(0.36, 0.055, 8, 24);
  const mirrorGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24);
  mirrorGeo.rotateX(Math.PI * 0.5);
  disposables.geos.push(plinthGeo, dialGeo, yokeGeo, bezelGeo, mirrorGeo);

  const plinth = new THREE.Mesh(plinthGeo, stoneMat);
  plinth.position.y = 0.11;
  plinth.receiveShadow = true;
  const dial = new THREE.Mesh(dialGeo, dialRingMat);
  dial.position.y = 0.025;
  group.add(plinth, dial);

  const rotor = new THREE.Group();
  const yoke = new THREE.Mesh(yokeGeo, stoneMat);
  yoke.position.y = 0.56;
  yoke.castShadow = true;
  const bezel = new THREE.Mesh(bezelGeo, bronzeRimMat);
  bezel.position.y = 1.02;
  bezel.castShadow = true;
  const mirror = new THREE.Mesh(mirrorGeo, mirrorFaceMat);
  mirror.position.y = 1.02;
  rotor.add(yoke, bezel, mirror);
  group.add(rotor);

  const baseYaw = labelIdx === 1 ? 0.52 : -0.78;
  function sync(visualDeg, isAligned, timeSec = 0) {
    rotor.rotation.y = baseYaw + THREE.MathUtils.degToRad(visualDeg);
    mirrorFaceMat.emissiveIntensity = isAligned
      ? 2.4 + Math.sin(timeSec * 3.8) * 0.35
      : 0.75;
    dialRingMat.opacity = isAligned ? 0.90 : 0.48;
  }

  return { group, rotor, mirror, sync };
}

/**
 * 实时 3D 体积光束（用于 2-3 天窗倾泻冷银月光柱 & 铜镜碑二次折射穿雕窗体积光路！）
 */
export function buildVolumetricBeamMesh(disposables, colorHex = '#c6e6ff') {
  const geo = new THREE.CylinderGeometry(0.14, 0.22, 1.0, 16, 1, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI * 0.5);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      u_color: { value: new THREE.Color(colorHex) },
      u_opacity: { value: 0.36 },
      u_time: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      uniform vec3 u_color;
      uniform float u_opacity;
      uniform float u_time;
      void main() {
        vec3 V = normalize(cameraPosition - vPosW);
        // 高斯雾化丁达尔光束截面，边缘彻底消融于夜雾，绝无硬塑料管感！
        float ndv = abs(dot(normalize(vNormalW), V));
        float softHalo = pow(ndv, 2.2);
        float brightCore = pow(ndv, 6.5);
        float endFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
        float dust = 0.85 + 0.15 * sin(vUv.y * 22.0 - u_time * 2.8 + vPosW.x * 3.0);
        vec3 col = u_color * (0.72 + 0.45 * brightCore) * dust;
        gl_FragColor = vec4(col, (softHalo * 0.65 + brightCore * 0.45) * endFade * u_opacity);
      }
    `,
  });
  disposables.geos.push(geo);
  disposables.mats.push(mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;
  mesh.visible = false;
  return mesh;
}

export function syncVolumetricBeamMesh(mesh, fromVec3, toVec3, {
  radiusScale = 1.0,
  opacity = 0.44,
  colorHex = null,
  timeSec = 0,
} = {}) {
  const dist = fromVec3.distanceTo(toVec3);
  if (dist < 0.05) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.copy(fromVec3);
  mesh.lookAt(toVec3);
  mesh.scale.set(radiusScale, radiusScale, dist);
  if (colorHex) mesh.material.uniforms.u_color.value.set(colorHex);
  mesh.material.uniforms.u_opacity.value = opacity;
  mesh.material.uniforms.u_time.value = timeSec;
}
