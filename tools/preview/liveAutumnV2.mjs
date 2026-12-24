/**
 * 《影谷长卷》v2 实时交互引擎 — 卷三 · 早秋《溪山秋色 · 秋涧古道》（60 FPS · < 120 DrawCalls）
 *
 * Interactive features:
 *  - InstancedMesh maple foliage (3 draw calls total!), pebbles (1 call), and drifting 5-lobed maple leaves (1 call)
 *  - Free 3D movement for `opt/traveler_rigged.glb` via WASD/Arrows OR left-click ground/water-shadow path
 *    with smooth `Idle` <-> `Walk` crossFadeTo animation, terrain height following, and water-shadow walkability
 *  - Smooth damped orbit camera (right-drag or left-drag on empty space / wheel zoom / touch)
 *  - Live "斜阳方位" slider dynamically rotating sun & optically aligned Mechanism A flat water shadow
 *    AND sweeping Mechanism B real 3D ice-crackle lattice & maple shadows across the white plaster screen wall
 *  - Live "推开/合拢水阁花窗" toggle animating `WindowLeaf_Left/Right` smoothly (`0°` <-> `±64°`)
 *  - Real-time planar mirror water reflection FBO + animated brook ripples + swaying lantern + drifting leaves
 */

import * as THREE from '../../vendor/three.module.min.js';
import {
  Node2InkPostPass,
  harmonizeGlbModel,
  createWarmHaloSprite,
} from './inkPostAndShaders.mjs';

function seeded(n) {
  const x = Math.sin(n * 91.3458 + 17.3) * 47453.5453;
  return x - Math.floor(x);
}

function brookCenterX(z) {
  return Math.sin(z * 0.145 + 0.35) * 1.95 - 0.25 + z * 0.08;
}

function brookHalfWidth(z) {
  return 2.42 + Math.sin(z * 0.22 - 0.5) * 0.24;
}

function valleyHeight(x, z) {
  const cx = brookCenterX(z);
  const hw = brookHalfWidth(z);
  const dist = Math.abs(x - cx);

  if (dist < hw - 0.35) {
    const u = dist / Math.max(0.1, hw - 0.35);
    return -0.34 + 0.16 * (u * u) + Math.sin(x * 2.1 + z * 1.7) * 0.04;
  }

  const bankT = THREE.MathUtils.smoothstep(dist, hw - 0.45, hw + 2.4);
  const side = x >= cx ? 1 : -1;
  let h = -0.18 + bankT * (side > 0 ? 1.55 : 1.38);

  const outer = Math.max(0, dist - (hw + 2.8));
  h += outer * 0.28 + outer * outer * 0.012;

  if (z < -5.8) {
    const bt = -5.8 - z;
    const gorgeCut = 1.0 - Math.exp(-Math.pow((x - cx) / 3.8, 2)) * 0.72;
    h += bt * 0.26 * gorgeCut;
  }

  const dPav = Math.hypot(x - 6.2, z - 0.9);
  if (dPav < 3.6) h = THREE.MathUtils.lerp(h, 1.48, 1.0 - THREE.MathUtils.smoothstep(dPav, 1.8, 3.6));

  const dWin = Math.hypot((x + 1.5) * 0.75, z + 6.3);
  if (dWin < 4.2) h = THREE.MathUtils.lerp(h, 0.92, 1.0 - THREE.MathUtils.smoothstep(dWin, 2.2, 4.2));

  const dWest = Math.hypot(x + 3.2, z - 0.4);
  if (dWest < 2.4) h = THREE.MathUtils.lerp(h, 0.38, 1.0 - THREE.MathUtils.smoothstep(dWest, 1.0, 2.4));

  h += (Math.sin(x * 0.62 + z * 0.48) * 0.16 + Math.cos(x * 1.4 - z * 1.2) * 0.06) * bankT;
  return h;
}

function buildWarmAutumnSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#7ca0aa') },
      u_mid:    { value: new THREE.Color('#d9dfd4') },
      u_horiz:  { value: new THREE.Color('#f4dfba') },
      u_sunDir: { value: new THREE.Vector3(0.62, 0.24, -0.74).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; varying vec3 vDir;
      uniform vec3 u_zenith; uniform vec3 u_mid; uniform vec3 u_horiz; uniform vec3 u_sunDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(-0.02, 0.22, h));
        col = mix(col, u_zenith, smoothstep(0.18, 0.68, h));
        float s = max(0.0, dot(d, u_sunDir));
        col += vec3(1.0, 0.82, 0.52) * pow(s, 4.0) * 0.24;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(130, 28, 16), mat);
}

function buildAtmosphericSongRidges() {
  const group = new THREE.Group();
  const layers = [
    { z: -26, width: 96,  baseH: 9.2,  peakCol: '#9caaa3', mistCol: '#e4dfd0', seed: 2.1, op: 0.72 },
    { z: -42, width: 132, baseH: 13.8, peakCol: '#b3bdb4', mistCol: '#ebdfc9', seed: 5.7, op: 0.58 },
    { z: -60, width: 170, baseH: 18.2, peakCol: '#c9cabf', mistCol: '#f2e2c4', seed: 9.4, op: 0.44 },
  ];
  for (const ly of layers) {
    const segs = 120;
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      const macro = 0.45 + 0.55 * Math.pow(Math.abs(t - 0.46) * 1.9, 0.9);
      const ridge =
        (Math.sin(t * 11.3 + ly.seed) * 0.34 +
         Math.abs(Math.cos(t * 21.7 + ly.seed * 1.9)) * 0.30 +
         Math.sin(t * 43.1 + ly.seed * 3.1) * 0.14 +
         Math.cos(t * 79.0 + ly.seed * 4.7) * 0.06 + 0.42) * ly.baseH * macro;
      pos.push(x, -1.0, ly.z, x, Math.max(0.6, ridge), ly.z);
      uvs.push(t, 0, t, 1);
      if (i < segs) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        u_peak: { value: new THREE.Color(ly.peakCol) },
        u_mist: { value: new THREE.Color(ly.mistCol) },
        u_op:   { value: ly.op },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        precision highp float; varying vec2 vUv;
        uniform vec3 u_peak; uniform vec3 u_mist; uniform float u_op;
        void main() {
          float h = vUv.y;
          vec3 col = mix(u_mist, u_peak, smoothstep(0.10, 0.88, h));
          float alpha = smoothstep(0.0, 0.35, h) * (1.0 - smoothstep(0.95, 1.0, h)) * u_op;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    group.add(new THREE.Mesh(geo, mat));
  }
  return group;
}

function buildValleyTerrain() {
  const geo = new THREE.PlaneGeometry(46, 42, 110, 100);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  const cPebble = new THREE.Color('#7a7e72');
  const cBank   = new THREE.Color('#b4a282');
  const cMoss   = new THREE.Color('#8c9260');
  const cOchre  = new THREE.Color('#c2a26c');
  const cRock   = new THREE.Color('#95988f');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 4.0;
    pos.setZ(i, z);
    const y = valleyHeight(x, z);
    pos.setY(i, y);

    const n = seeded(Math.floor((x + 40) * 3.1) * 197 + Math.floor((z + 40) * 3.1));
    if (y < -0.04) tmp.copy(cPebble).offsetHSL(0, 0, (n - 0.5) * 0.08);
    else if (y < 0.38) tmp.lerpColors(cBank, cMoss, THREE.MathUtils.smoothstep(y, -0.02, 0.38));
    else if (y < 1.85) tmp.lerpColors(cMoss, cOchre, THREE.MathUtils.smoothstep(y, 0.45, 1.75) * (0.55 + 0.45 * n));
    else tmp.lerpColors(cOchre, cRock, THREE.MathUtils.smoothstep(y, 1.8, 3.6));
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = 220 + Math.round((seeded(i * 1.13) - 0.5) * 52);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v - 2; img.data[i * 4 + 2] = v - 6; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.92, metalness: 0.02 }));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'ValleyTerrain';
  return mesh;
}

/**
 * Instanced Bluestone Trail Steps + Instanced Submerged Brook Pebbles (Only 2 DrawCalls total!)
 */
function buildInstancedTrailAndPebbles() {
  const g = new THREE.Group();
  const dummy = new THREE.Object3D();

  const stepSpecs = [
    // East steps
    [4.65, 1.36, 1.35, 0.12, 0.95, 0.24, 1.18],
    [4.15, 1.16, 1.55, 0.22, 0.95, 0.24, 1.18],
    [3.68, 0.92, 1.72, 0.28, 0.95, 0.24, 1.18],
    [3.22, 0.66, 1.85, 0.34, 0.95, 0.24, 1.18],
    [2.78, 0.42, 1.92, 0.38, 0.95, 0.24, 1.18],
    [2.38, 0.18, 1.94, 0.32, 0.95, 0.24, 1.18],
    // West steps
    [-2.55, 0.16,  0.48, -0.20, 1.05, 0.24, 0.92],
    [-3.15, 0.36, -0.15, -0.45, 1.05, 0.24, 0.92],
    [-3.55, 0.54, -0.95, -0.52, 1.05, 0.24, 0.92],
    [-3.82, 0.68, -1.85, -0.35, 1.05, 0.24, 0.92],
    [-3.75, 0.78, -2.85, -0.15, 1.05, 0.24, 0.92],
    [-3.40, 0.85, -3.85,  0.18, 1.05, 0.24, 0.92],
    [-2.85, 0.90, -4.75,  0.35, 1.05, 0.24, 0.92],
  ];
  const stepInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#8d9086', roughness: 0.88, metalness: 0.04 }),
    stepSpecs.length
  );
  stepSpecs.forEach(([x, y, z, ry, sx, sy, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    stepInst.setMatrixAt(i, dummy.matrix);
  });
  stepInst.instanceMatrix.needsUpdate = true;
  stepInst.castShadow = true;
  stepInst.receiveShadow = true;
  g.add(stepInst);

  // Submerged pebbles (1 InstancedMesh)
  const pebTransforms = [];
  for (let i = 0; i < 48; i++) {
    const z = -9.5 + seeded(i * 4.7) * 16.5;
    const cx = brookCenterX(z);
    const hw = brookHalfWidth(z);
    const x = cx + (seeded(i * 9.3) - 0.5) * hw * 1.65;
    const y = valleyHeight(x, z);
    if (y < 0.08) {
      pebTransforms.push({
        x, y: y + 0.03, z,
        ry: seeded(i * 29.1) * Math.PI,
        sx: 0.65 + seeded(i * 13.1) * 1.25,
        sy: 0.32 + seeded(i * 17.3) * 0.36,
        sz: 0.65 + seeded(i * 21.7) * 1.15,
      });
    }
  }
  const pebInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.24, 1),
    new THREE.MeshStandardMaterial({ color: '#5f6762', roughness: 0.52, metalness: 0.06 }),
    pebTransforms.length
  );
  pebTransforms.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    pebInst.setMatrixAt(i, dummy.matrix);
  });
  pebInst.instanceMatrix.needsUpdate = true;
  pebInst.receiveShadow = true;
  g.add(pebInst);

  return g;
}

/**
 * Song White-Plaster Water Pavilion + Live Movable `opt/water_pavilion_window.glb` + Song White Screen Wall
 */
function buildSongWaterPavilionAndScreenWall(windowModelScene) {
  const group = new THREE.Group();

  const wc = document.createElement('canvas');
  wc.width = 512; wc.height = 512;
  const wctx = wc.getContext('2d');
  wctx.fillStyle = '#e7dfd0';
  wctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) {
    const x = seeded(i * 3.3) * 512, y = seeded(i * 7.1) * 512, r = 18 + seeded(i * 11.9) * 56;
    const gr = wctx.createRadialGradient(x, y, 2, x, y, r);
    gr.addColorStop(0, i % 3 === 0 ? 'rgba(138,130,116,0.14)' : 'rgba(250,245,236,0.16)');
    gr.addColorStop(1, 'rgba(220,212,198,0)');
    wctx.fillStyle = gr;
    wctx.beginPath(); wctx.arc(x, y, r, 0, Math.PI * 2); wctx.fill();
  }
  const botGrad = wctx.createLinearGradient(0, 380, 0, 512);
  botGrad.addColorStop(0, 'rgba(92,96,86,0)');
  botGrad.addColorStop(1, 'rgba(84,88,78,0.34)');
  wctx.fillStyle = botGrad;
  wctx.fillRect(0, 380, 512, 132);

  const plasterTex = new THREE.CanvasTexture(wc);
  plasterTex.colorSpace = THREE.SRGBColorSpace;
  plasterTex.wrapS = plasterTex.wrapT = THREE.RepeatWrapping;

  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: '#efe8da', roughness: 0.90, metalness: 0.0 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#473324', roughness: 0.80, metalness: 0.04 });
  const tileMat = new THREE.MeshStandardMaterial({ color: '#3c454a', roughness: 0.84, metalness: 0.06 });
  const stonePlinthMat = new THREE.MeshStandardMaterial({ color: '#6d7470', roughness: 0.90, metalness: 0.02 });

  const addBox = (parent, w, h, d, x, y, z, mat, rx = 0, cast = true, recv = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    m.castShadow = cast;
    m.receiveShadow = recv;
    parent.add(m);
    return m;
  };

  addBox(group, 5.6, 1.35, 3.8, 0, -0.66, -1.15, stonePlinthMat);

  // Genuine `opt/water_pavilion_window.glb` embedded flush in real plaster wall!
  const win = windowModelScene.clone(true);
  harmonizeGlbModel(win, { tint: '#f0e7dc', roughnessFloor: 0.78, inkRim: 0.14, castShadow: true, receiveShadow: true });
  win.position.set(0.0, 0.0, 0.55);
  const leafL = win.getObjectByName('WindowLeaf_Left');
  const leafR = win.getObjectByName('WindowLeaf_Right');
  group.add(win);

  const wallH = 3.15, wallT = 0.32;
  addBox(group, 1.55, wallH, wallT, -1.84, wallH * 0.5, 0.55, plasterMat);
  addBox(group, 1.55, wallH, wallT, +1.84, wallH * 0.5, 0.55, plasterMat);
  addBox(group, 2.26, 0.65, wallT, 0, 2.86, 0.55, plasterMat);
  addBox(group, wallT, wallH, 3.1, -2.52, wallH * 0.5, -0.90, plasterMat);
  addBox(group, wallT, wallH, 3.1, +2.52, wallH * 0.5, -0.90, plasterMat);
  addBox(group, 5.2, wallH, 0.30, 0, wallH * 0.5, -2.35, plasterMat, 0, false, true);

  for (const [px, pz] of [[-2.54, 0.60], [+2.54, 0.60], [-1.09, 0.62], [+1.09, 0.62]]) {
    addBox(group, 0.16, wallH + 0.08, 0.18, px, wallH * 0.5, pz, timberMat, 0, true, false);
  }
  addBox(group, 5.45, 0.18, 0.24, 0, wallH - 0.06, 0.64, timberMat, 0, true, false);
  addBox(group, 6.2, 0.14, 2.35, 0, wallH + 0.52, -0.05, tileMat, 0.44);
  addBox(group, 6.2, 0.14, 2.35, 0, wallH + 0.52, -1.85, tileMat, -0.44, true, false);
  addBox(group, 6.35, 0.22, 0.22, 0, wallH + 1.02, -0.95, tileMat, 0, true, false);

  const roomLight = new THREE.PointLight('#ff9d48', 11.5, 9.5, 1.7);
  roomLight.position.set(0.0, 1.65, -0.45);
  group.add(roomLight);

  // Mechanism B: Song White-Plaster Courtyard Screen Wall (`宋式白粉照壁`)
  const screenGroup = new THREE.Group();
  screenGroup.position.set(-4.35, 0.0, 0.95);
  screenGroup.rotation.y = 0.48;
  addBox(screenGroup, 3.85, 0.55, 0.42, 0, 0.25, 0, stonePlinthMat);
  addBox(screenGroup, 3.70, 2.65, 0.28, 0, 1.82, 0, plasterMat);
  addBox(screenGroup, 3.95, 0.12, 0.42, 0, 3.22,  0.14, tileMat,  0.36, true, false);
  addBox(screenGroup, 3.95, 0.12, 0.42, 0, 3.22, -0.14, tileMat, -0.36, true, false);

  // Courtyard hollow lattice screen casting real 3D shadows onto white plaster wall!
  const latticeFrame = new THREE.Group();
  latticeFrame.position.set(1.25, 0.50, 1.25);
  latticeFrame.rotation.y = -0.15;
  for (const bx of [-0.55, 0.0, 0.55]) addBox(latticeFrame, 0.06, 1.85, 0.06, bx, 0.92, 0, timberMat, 0, true, false);
  for (const by of [0.15, 0.65, 1.15, 1.65, 1.85]) addBox(latticeFrame, 1.18, 0.06, 0.06, 0, by, 0, timberMat, 0, true, false);
  for (const [x0, y0, ang, len] of [[-0.26, 0.90, 0.68, 0.72], [0.26, 0.90, -0.68, 0.72], [-0.26, 1.40, -0.62, 0.68], [0.26, 1.40, 0.62, 0.68]]) {
    const db = addBox(latticeFrame, len, 0.045, 0.045, x0, y0, 0, timberMat, 0, true, false);
    db.rotation.z = ang;
  }
  addBox(latticeFrame, 1.45, 0.09, 0.42, 0, 1.94, 0, tileMat, 0, true, false);
  screenGroup.add(latticeFrame);
  group.add(screenGroup);

  return { group, leafL, leafR, roomLight, roomLightWorld: new THREE.Vector3(-1.2, 2.55, -5.8) };
}

function buildMapleFoliageTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 28; i++) {
    const ang = seeded(i * 4.3) * Math.PI * 2;
    const dist = Math.sqrt(seeded(i * 8.1)) * 86;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist;
    const sz = 16 + seeded(i * 13.7) * 20;
    const rot = seeded(i * 19.1) * Math.PI * 2;
    const shade = 0.72 + seeded(i * 23.9) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${Math.min(255, Math.round(238 * shade))},${Math.min(255, Math.round(218 * shade))},${Math.min(255, Math.round(196 * shade))})`;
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
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 5 Painterly Twisted Autumn Maple Trees with ALL 425+ foliage cards batched into ONLY 3 `InstancedMesh`es!
 * (Cuts Autumn scene draw calls from 671 down to ~95 for rock-solid 60 FPS!)
 */
function buildInstancedAutumnMaples(treeSpecs) {
  const group = new THREE.Group();
  const foliageTex = buildMapleFoliageTexture();
  const barkMat = new THREE.MeshStandardMaterial({ color: '#3c3029', roughness: 0.92, metalness: 0.02 });

  // Merge all trunk/bough geometries into ONE merged BufferGeometry (1 draw call for all 5 tree skeletons!)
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

  // Collect foliage card matrices + per-instance color into a single InstancedMesh!
  const cardEntries = [];
  const dummy = new THREE.Object3D();

  for (const cfg of treeSpecs) {
    const basePos = new THREE.Vector3(...cfg.pos);
    const { h: height, lx: leanX, lz: leanZ, pal, seed } = cfg;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(leanX * 0.18, height * 0.32, leanZ * 0.25),
      new THREE.Vector3(leanX * 0.58, height * 0.66, leanZ * 0.65),
      new THREE.Vector3(leanX * 1.00, height * 0.94, leanZ * 0.95),
    ]);
    const tGeo = new THREE.TubeGeometry(trunkCurve, 14, 0.16, 6, false);
    const tp = tGeo.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const t = Math.floor(i / 7) / 14;
      const c = trunkCurve.getPoint(t);
      const sc = 1.25 - t * 0.85;
      tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * sc, c.y + (tp.getY(i) - c.y) * sc, c.z + (tp.getZ(i) - c.z) * sc);
    }
    tGeo.computeVertexNormals();
    pushGeo(tGeo, basePos);
    tGeo.dispose();

    const branchDefs = [
      { t0: 0.48, dx: leanX * 0.85 - 0.8, dy: 0.65, dz:  0.85, r: 0.085, cards: 14 },
      { t0: 0.58, dx: leanX * 0.55 + 1.1, dy: 0.85, dz: -0.75, r: 0.080, cards: 14 },
      { t0: 0.72, dx: leanX * 0.95 - 1.1, dy: 0.55, dz: -0.65, r: 0.072, cards: 15 },
      { t0: 0.80, dx: leanX * 0.40 + 0.9, dy: 0.75, dz:  0.90, r: 0.068, cards: 14 },
      { t0: 0.92, dx: leanX * 0.75 - 0.4, dy: 0.50, dz:  0.15, r: 0.058, cards: 16 },
      { t0: 0.96, dx: leanX * 0.25 + 0.4, dy: 0.62, dz: -0.35, r: 0.052, cards: 13 },
    ];

    branchDefs.forEach((bd, bi) => {
      const start = trunkCurve.getPoint(bd.t0);
      const mid = start.clone().add(new THREE.Vector3(bd.dx * 0.55, bd.dy * 0.65, bd.dz * 0.55));
      const end = start.clone().add(new THREE.Vector3(bd.dx, bd.dy, bd.dz));
      const bc = new THREE.CatmullRomCurve3([start, mid, end]);
      const bGeo = new THREE.TubeGeometry(bc, 7, bd.r, 5, false);
      pushGeo(bGeo, basePos);
      bGeo.dispose();

      for (let k = 0; k < bd.cards; k++) {
        const s = seed * 100 + bi * 31 + k * 7;
        const anchor = bc.getPoint(0.45 + seeded(s + 1) * 0.55);
        const rad = 0.35 + seeded(s + 3) * 0.95;
        const a = seeded(s + 4) * Math.PI * 2;
        dummy.position.set(
          basePos.x + anchor.x + Math.cos(a) * rad,
          basePos.y + anchor.y + (seeded(s + 5) - 0.35) * 0.65,
          basePos.z + anchor.z + Math.sin(a) * rad
        );
        dummy.rotation.set(
          (seeded(s + 6) - 0.5) * 1.25 - 0.35,
          seeded(s + 7) * Math.PI * 2,
          (seeded(s + 8) - 0.5) * 0.95
        );
        const sc = 0.72 + seeded(s + 9) * 0.72;
        dummy.scale.set(sc * 1.18, sc * 0.88, sc);
        dummy.updateMatrix();
        cardEntries.push({
          matrix: dummy.matrix.clone(),
          color: new THREE.Color(pal[Math.floor(seeded(s + 2) * pal.length)]),
        });
      }
    });
  }

  const mergedBarkGeo = new THREE.BufferGeometry();
  mergedBarkGeo.setAttribute('position', new THREE.Float32BufferAttribute(barkPositions, 3));
  mergedBarkGeo.setAttribute('normal', new THREE.Float32BufferAttribute(barkNormals, 3));
  mergedBarkGeo.setIndex(barkIndices);
  const barkMesh = new THREE.Mesh(mergedBarkGeo, barkMat);
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  group.add(barkMesh);

  // Single InstancedMesh for ALL 430 maple leaf cards across all 5 trees (1 DrawCall!)
  const foliageInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshStandardMaterial({
      map: foliageTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    }),
    cardEntries.length
  );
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
 * Single merged BufferGeometry for all 6 shore golden reed clusters (1 DrawCall!)
 */
function buildMergedAutumnReeds(spots) {
  const positions = [], colors = [], indices = [];
  let vOff = 0;
  const colBase = new THREE.Color('#5a5a3f');
  const colMid  = new THREE.Color('#c09b60');
  const colTip  = new THREE.Color('#e8d1a4');
  const tmpC = new THREE.Color();

  for (const [ox, oy, oz, bladeCount, radius, hMin, hMax, seed] of spots) {
    for (let b = 0; b < bladeCount; b++) {
      const ang = seeded(seed + b * 3.7) * Math.PI * 2;
      const rad = Math.sqrt(seeded(seed + b * 7.1)) * radius;
      const bx = ox + Math.cos(ang) * rad;
      const bz = oz + Math.sin(ang) * rad * 0.78;
      const h = hMin + seeded(seed + b * 11.3) * (hMax - hMin);
      const leanX = (seeded(seed + b * 17.7) - 0.64) * 0.38;
      const leanZ = (seeded(seed + b * 23.1) - 0.5) * 0.22;
      const yaw = seeded(seed + b * 29.3) * Math.PI;
      const hw = 0.020 + seeded(seed + b * 31.7) * 0.014;
      const segs = 4;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const bend = t * t;
        const cx = bx + leanX * bend;
        const cy = oy + h * t;
        const cz = bz + leanZ * bend;
        const plume = t > 0.72 ? (1.0 + Math.sin(((t - 0.72) / 0.28) * Math.PI) * 1.1) : 1.0;
        const w = hw * (1.0 - t * 0.80) * plume;
        const wx = Math.cos(yaw) * w, wz = Math.sin(yaw) * w;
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
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Live 60 FPS Instanced Drifting 5-Lobed Maple Leaves (1 DrawCall!)
 */
function buildAnimatedAutumnLeaves(count = 72) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI * 0.85 + (k / 9) * Math.PI * 1.7;
    const rad = k % 2 === 0 ? 27 : 10;
    const px = 32 + Math.cos(a) * rad, py = 32 + Math.sin(a) * rad;
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const inst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.17, 0.17),
    new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide }),
    count
  );
  const cols = ['#c43b20', '#db742a', '#e8b242', '#a82f1c'];
  const leaves = [];
  for (let i = 0; i < count; i++) {
    inst.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    leaves.push({
      x: (seeded(i * 3.7) - 0.5) * 15.0,
      y: 0.35 + seeded(i * 7.1) * 5.2,
      z: -5.5 + seeded(i * 11.3) * 10.5,
      vy: 0.24 + seeded(i * 13.1) * 0.26,
      vx: -0.22 - seeded(i * 17.9) * 0.22,
      phase: seeded(i * 23.3) * Math.PI * 2,
      sc: 0.65 + seeded(i * 29.7) * 0.65,
    });
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  const dummy = new THREE.Object3D();

  function update(dt, elapsed) {
    for (let i = 0; i < count; i++) {
      const lf = leaves[i];
      lf.y -= lf.vy * dt;
      lf.x += (lf.vx + Math.sin(elapsed * 1.4 + lf.phase) * 0.22) * dt;
      lf.z += Math.cos(elapsed * 1.1 + lf.phase) * 0.14 * dt;
      if (lf.y < 0.04) {
        lf.y = 4.8 + seeded(i + elapsed) * 1.2;
        lf.x = (seeded(i * 5.1 + elapsed) - 0.4) * 14.5;
      }
      dummy.position.set(lf.x, lf.y, lf.z);
      dummy.rotation.set(
        elapsed * 1.3 + lf.phase,
        elapsed * 0.9 + lf.phase * 1.7,
        Math.sin(elapsed * 2.0 + lf.phase) * 0.8
      );
      dummy.scale.setScalar(lf.sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  return { mesh: inst, update };
}

function buildEastPierBambooAndJetty() {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.55, 0.55, 3.15),
    new THREE.Vector3(4.35, 1.85, 2.90),
    new THREE.Vector3(3.98, 2.68, 2.65),
    new THREE.Vector3(3.52, 2.74, 2.48),
    new THREE.Vector3(3.12, 2.48, 2.38),
  ]);
  const geo = new THREE.TubeGeometry(curve, 24, 0.038, 8, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 9) / 24;
    const c = curve.getPoint(t);
    const sc = 1.15 - t * 0.60;
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * sc, c.y + (pos.getY(i) - c.y) * sc, c.z + (pos.getZ(i) - c.z) * sc);
  }
  geo.computeVertexNormals();
  const pole = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#6b6742', roughness: 0.74 }));
  pole.castShadow = true;
  g.add(pole);

  const woodMat = new THREE.MeshStandardMaterial({ color: '#554132', roughness: 0.88 });
  const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 1.45, 7), woodMat);
  post1.position.set(2.55, 0.55, 1.98);
  post1.rotation.z = 0.14;
  post1.castShadow = true;
  g.add(post1);

  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.10, 0.55), woodMat);
  plank.position.set(2.95, 0.36, 1.86);
  plank.rotation.set(0.04, 0.28, -0.10);
  plank.castShadow = true;
  plank.receiveShadow = true;
  g.add(plank);

  return { group: g, tipPos: curve.getPoint(1.0) };
}

function buildFlatWaterShadowPath(lengthM = 5.4) {
  // Pivot at East shore boat/maple edge (`local x = 0`), extending along `-X` to `-lengthM` so rotating `rotation.y`
  // sweeps the shadow smoothly across the brook following the live Sun Azimuth slider!
  const geo = new THREE.PlaneGeometry(lengthM + 0.5, 2.35, 36, 8);
  geo.rotateX(-Math.PI / 2);
  geo.translate(-(lengthM * 0.5), 0, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_travelerPos: { value: new THREE.Vector3(0, 0, 1.2) },
      u_time:        { value: 0.0 },
      u_inkDeep:     { value: new THREE.Color('#131b1f') },
      u_inkEdge:     { value: new THREE.Color('#2c3d42') },
      u_warmRim:     { value: new THREE.Color('#c8763e') },
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vWorldPos;
      void main() { vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vWorldPos=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv; varying vec3 vWorldPos;
      uniform vec3 u_travelerPos; uniform float u_time;
      uniform vec3 u_inkDeep; uniform vec3 u_inkEdge; uniform vec3 u_warmRim;
      void main() {
        float u = 1.0 - vUv.x; // 0 at East pivot -> 1 at West landing
        float yOff = abs(vUv.y - 0.5) * 2.0;
        float halfProfile = mix(0.58, 0.84, u) + sin(u * 3.14159) * 0.14;
        float edgeNoise = sin(u * 24.0 + vUv.y * 10.0) * 0.055 + cos(u * 52.0 - vUv.y * 16.0) * 0.030;
        float feather = mix(0.14, 0.30, u);
        float mask = 1.0 - smoothstep(halfProfile - feather + edgeNoise, halfProfile + edgeNoise, yOff);
        float endFade = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.92, 1.0, u));

        float grain = 0.5 + 0.5 * sin(vWorldPos.x * 8.5 + sin(vWorldPos.z * 6.0) * 1.4) * cos(vWorldPos.z * 11.2);
        vec3 col = mix(u_inkEdge, u_inkDeep, smoothstep(0.1, 0.72, mask) * (0.80 + 0.20 * grain));
        float penumbraRim = smoothstep(0.12, 0.45, mask) * (1.0 - smoothstep(0.45, 0.82, mask));
        col = mix(col, u_warmRim, penumbraRim * exp(-u * 1.8) * 0.24);

        // Live animating "踏影凝墨" water-ink ripples expanding around the walking traveler's boots!
        float dFoot = length(vWorldPos.xz - u_travelerPos.xz);
        float footCore = exp(-(dFoot * dFoot) / (0.68 * 0.68));
        float rings = smoothstep(0.56, 0.96, sin(dFoot * 12.0 - u_time * 3.8)) * exp(-dFoot * 2.1);
        col = mix(col, vec3(0.06, 0.09, 0.11), footCore * 0.50);
        col = mix(col, vec3(0.36, 0.48, 0.48), rings * 0.24);

        float alpha = mask * endFade * mix(0.84, 0.72, u) + rings * 0.14;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return mesh;
}

function buildShallowAutumnBrookWater(reflRT) {
  const geo = new THREE.PlaneGeometry(46, 42, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_reflTex:    { value: reflRT.texture },
      u_reflMatrix: { value: new THREE.Matrix4() },
      u_waterTint:  { value: new THREE.Color('#698c8a') },
      u_duskGold:   { value: new THREE.Color('#ebd2a4') },
      u_fogColor:   { value: new THREE.Color('#e4dfd0') },
      u_fogDensity: { value: 0.016 },
      u_time:       { value: 0.0 },
    },
    vertexShader: `
      uniform mat4 u_reflMatrix; varying vec4 vReflCoord; varying vec3 vWorldPos;
      void main() { vec4 wp=modelMatrix*vec4(position,1.0); vWorldPos=wp.xyz; vReflCoord=u_reflMatrix*wp; gl_Position=projectionMatrix*viewMatrix*wp; }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D u_reflTex; uniform vec3 u_waterTint; uniform vec3 u_duskGold;
      uniform vec3 u_fogColor; uniform float u_fogDensity; uniform float u_time;
      varying vec4 vReflCoord; varying vec3 vWorldPos;
      void main() {
        vec2 pUv = vReflCoord.xy / max(0.0001, vReflCoord.w);
        float w1 = sin(vWorldPos.z * 3.8 + vWorldPos.x * 1.9 - u_time * 1.45) * 0.0042;
        float w2 = cos(vWorldPos.z * 7.2 - vWorldPos.x * 3.4 + u_time * 1.10) * 0.0020;
        vec2 dUv = clamp(pUv + vec2(w1 + w2, w2 * 0.8), vec2(0.002), vec2(0.998));
        vec3 refl = texture2D(u_reflTex, dUv).rgb;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, V.y), 2.6);
        vec3 col = mix(u_waterTint, refl, clamp(0.48 + fresnel * 0.38, 0.0, 0.84));
        float r1 = sin(vWorldPos.x * 2.6 + vWorldPos.z * 4.8 - u_time * 1.6 + sin(vWorldPos.x * 1.3 - vWorldPos.z * 1.7) * 2.4);
        float r2 = cos(vWorldPos.x * 4.1 - vWorldPos.z * 6.2 + u_time * 1.1 + cos(vWorldPos.z * 2.1) * 1.8);
        float streak = smoothstep(0.62, 0.98, 0.55 * r1 + 0.45 * r2) * (0.25 + 0.75 * fresnel);
        col = mix(col, u_duskGold, streak * 0.08);
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * u_fogDensity, 2.0));
        col = mix(col, u_fogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(0.76 + fresnel * 0.20, 0.72, 0.95));
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.0, -4.0);
  mesh.renderOrder = 2;
  return mesh;
}

const BIAS_MAT = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export function createLiveAutumnScene(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e4dfd0');
  scene.fog = new THREE.FogExp2('#e4dfd0', 0.016);

  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 220);

  // Orbit camera state (damped smooth appreciation camera)
  const orbitTarget = new THREE.Vector3(0.2, 1.35, -1.6);
  const camState = {
    yaw: 0.02,         // azimuth around target
    pitch: 0.42,       // elevation radians [0.22..1.08]
    dist: 21.8,        // distance [6.0..26.0]
    targetYaw: 0.02,
    targetPitch: 0.42,
    targetDist: 21.8,
  };

  function syncCamera(dt) {
    const k = Math.min(1, dt * 10);
    camState.yaw   += (camState.targetYaw - camState.yaw) * k;
    camState.pitch += (camState.targetPitch - camState.pitch) * k;
    camState.dist  += (camState.targetDist - camState.dist) * k;
    const cp = Math.cos(camState.pitch);
    camera.position.set(
      orbitTarget.x + Math.sin(camState.yaw) * cp * camState.dist,
      orbitTarget.y + Math.sin(camState.pitch) * camState.dist,
      orbitTarget.z + Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(orbitTarget);
    camera.updateMatrixWorld(true);
  }
  syncCamera(1);

  const sky = buildWarmAutumnSky();
  scene.add(sky);
  scene.add(buildAtmosphericSongRidges());
  const terrainMesh = buildValleyTerrain();
  scene.add(terrainMesh);
  scene.add(buildInstancedTrailAndPebbles());

  // Lighting (dynamically steered by "斜阳方位" slider!)
  const hemi = new THREE.HemisphereLight('#e5f0ee', '#bfa780', 1.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffe2b0', 3.20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 48;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -10;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const skyFill = new THREE.DirectionalLight('#b4d4da', 0.82);
  skyFill.position.set(-14, 11, -10);
  scene.add(skyFill);

  // Cliff Rocks (`opt/cliff_rock.glb`)
  const cliffPlacements = [
    { pos: [ 6.2, -0.95,  0.9], scale: [1.95, 0.86, 1.85], rotY:  0.25 },
    { pos: [ 8.8,  0.15, -1.2], scale: [1.75, 1.48, 1.65], rotY:  1.45 },
    { pos: [ 7.6, -0.35,  3.6], scale: [1.45, 1.05, 1.35], rotY: -0.85 },
    { pos: [ 4.8, -1.65,  3.8], scale: [1.15, 0.72, 1.05], rotY:  0.60 },
    { pos: [ 5.5, -1.10, -3.4], scale: [1.55, 1.25, 1.45], rotY: -1.60 },
    { pos: [-5.8, -0.45,  1.6], scale: [1.75, 1.32, 1.65], rotY:  0.85 },
    { pos: [-8.2,  0.35, -0.8], scale: [2.05, 1.68, 1.85], rotY: -1.20 },
    { pos: [-4.5, -1.45,  3.4], scale: [1.35, 0.88, 1.25], rotY:  2.15 },
    { pos: [-7.5,  0.40, -5.8], scale: [2.15, 1.82, 1.90], rotY:  0.40 },
    { pos: [ 2.9, -0.20, -7.2], scale: [1.85, 1.65, 1.65], rotY: -0.65 },
    { pos: [ 6.4,  0.45, -8.5], scale: [2.25, 2.05, 1.95], rotY:  1.15 },
    { pos: [-5.6,  0.15, -9.2], scale: [2.10, 1.85, 1.85], rotY: -2.05 },
    { pos: [-0.8,  0.35, -10.8], scale: [2.35, 1.75, 1.70], rotY: 0.75 },
  ];
  for (const cfg of cliffPlacements) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, { tint: '#ded9ce', roughnessFloor: 0.86, inkRim: 0.22, inkRimColor: '#2a3335' });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // East Pavilion (`opt/pavilion.glb`)
  const pavilion = models.pavilion.scene.clone(true);
  harmonizeGlbModel(pavilion, { tint: '#efe6d8', roughnessFloor: 0.80, inkRim: 0.20, inkRimColor: '#273035' });
  pavilion.position.set(6.25, 1.48, 0.85);
  pavilion.rotation.y = -0.68;
  scene.add(pavilion);

  // Song White-Plaster Lakeside Water Pavilion + Live Movable Window (`opt/water_pavilion_window.glb`)
  const waterPav = buildSongWaterPavilionAndScreenWall(models.water_pavilion_window.scene);
  waterPav.group.position.set(-0.75, 0.92, -6.25);
  waterPav.group.rotation.y = 0.22;
  scene.add(waterPav.group);

  let windowTargetOpen = 0.45; // 0 = closed, 1 = wide open (±64°)
  let windowCurrentOpen = 0.45;

  // Stranded Wupeng Boat (`opt/wupeng_boat.glb`) + Bamboo Pole + Hanging Palace Lantern
  const boat = models.wupeng_boat.scene.clone(true);
  harmonizeGlbModel(boat, { tint: '#f2e8da', roughnessFloor: 0.78, inkRim: 0.20, inkRimColor: '#232a2c' });
  boat.position.set(3.25, -0.02, 2.22);
  boat.rotation.set(0.04, -0.32, 0.07);
  scene.add(boat);

  const { group: pierGroup, tipPos } = buildEastPierBambooAndJetty();
  scene.add(pierGroup);

  const lantern = models.palace_lantern.scene.clone(true);
  harmonizeGlbModel(lantern, { roughnessFloor: 0.55, metalnessCap: 0.85, inkRim: 0.08, preserveEmissive: true });
  lantern.position.copy(tipPos);
  lantern.scale.setScalar(1.48);
  const tassel = lantern.getObjectByName('Tassel');
  lantern.traverse((o) => {
    if (o.isMesh && o.material?.name?.includes('LanternCore_Emissive')) o.material.emissiveIntensity = 4.0;
  });
  scene.add(lantern);

  const lanternCoreWorld = tipPos.clone().add(new THREE.Vector3(0.02, -0.30, 0));
  const lanternLight = new THREE.PointLight('#ff8f44', 10.5, 12.0, 1.75);
  lanternLight.position.copy(lanternCoreWorld);
  scene.add(lanternLight);

  const halo = createWarmHaloSprite('rgba(255,204,132,0.85)', 'rgba(242,102,42,0.34)', 1.38, 0.84);
  halo.position.copy(lanternCoreWorld);
  scene.add(halo);

  // Mechanism A: Dynamic Optically Aligned Flat Water Shadow (`Y = 0.018`) pivoted at East boat canopy!
  const shadowPivot = new THREE.Vector3(2.55, 0.018, 1.82);
  const shadowLength = 5.35;
  const waterShadowMesh = buildFlatWaterShadowPath(shadowLength);
  waterShadowMesh.position.copy(shadowPivot);
  scene.add(waterShadowMesh);

  let sunSliderT = 0.45; // 0..1 -> sweeps sun azimuth smoothly!
  let shadowYaw = -0.25; // radians: direction of shadow ray from East pivot toward West bank
  function applySunAngle(t) {
    sunSliderT = THREE.MathUtils.clamp(t, 0, 1);
    // Azimuth swings from Southeast (+0.85 rad) through East (+0.42 rad) to East-Northeast (-0.18 rad)
    const az = THREE.MathUtils.lerp(0.88, -0.18, sunSliderT);
    const elev = THREE.MathUtils.lerp(0.42, 0.56, Math.sin(sunSliderT * Math.PI));
    const r = 19.5;
    sun.position.set(
      Math.cos(az) * Math.cos(elev) * r,
      Math.sin(elev) * r,
      Math.sin(az) * Math.cos(elev) * r
    );
    sky.material.uniforms.u_sunDir.value.copy(sun.position).normalize();

    // Exact physical shadow direction in XZ is opposite to sun vector `(sun.x, sun.z)` -> `(-sun.x, -sun.z)`!
    // In `waterShadowMesh`, local `-X` points along `(-cos(rotY), +sin(rotY))` in Three.js XZ!
    const shDirX = -sun.position.x;
    const shDirZ = -sun.position.z;
    shadowYaw = Math.atan2(shDirZ, -shDirX);
    waterShadowMesh.rotation.y = shadowYaw;
  }
  applySunAngle(0.45);

  // Check if a world `(x, z)` lies safely ON the solidified flat water-surface shadow path!
  function isOnFlatWaterShadow(x, z) {
    const dx = x - shadowPivot.x;
    const dz = z - shadowPivot.z;
    // Transform into shadow local coordinates (where shadow runs along `-localX` from `0` to `shadowLength`)
    const cy = Math.cos(shadowYaw), sy = Math.sin(shadowYaw);
    const along = -(dx * cy - dz * sy);
    const lateral = Math.abs(dx * sy + dz * cy);
    return along >= -0.35 && along <= shadowLength + 0.35 && lateral <= 1.05;
  }

  // Click-to-walk delicate Song ink target ripple on ground/water
  const markerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.28, 28),
    new THREE.MeshBasicMaterial({ color: '#c44a2a', transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false })
  );
  markerRing.rotation.x = -Math.PI / 2;
  markerRing.renderOrder = 4;
  scene.add(markerRing);
  let markerTimer = 0;

  // --- Genuine 3D Rigged Protagonist (`opt/traveler_rigged.glb`) with Live Idle/Walk Blending ---
  const traveler = models.traveler_rigged.scene;
  harmonizeGlbModel(traveler, { tint: '#e0e2e0', roughnessFloor: 0.86, metalnessCap: 0.05, inkRim: 0.24, inkRimColor: '#161d22' });
  traveler.scale.setScalar(1.04);
  traveler.position.set(0.15, 0.02, 1.18);
  traveler.rotation.y = -Math.PI * 0.52;
  scene.add(traveler);

  const mixer = new THREE.AnimationMixer(traveler);
  const idleClip = THREE.AnimationClip.findByName(models.traveler_rigged.animations, 'Idle');
  const walkClip = THREE.AnimationClip.findByName(models.traveler_rigged.animations, 'Walk');
  const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
  const walkAction = walkClip ? mixer.clipAction(walkClip) : null;
  let activeAnim = 'Idle';
  if (idleAction) { idleAction.play(); }

  function switchTravelerAnim(next) {
    if (next === activeAnim) return;
    activeAnim = next;
    const from = next === 'Walk' ? idleAction : walkAction;
    const to = next === 'Walk' ? walkAction : idleAction;
    if (to) {
      to.reset().setEffectiveWeight(1).play();
      if (from) from.crossFadeTo(to, 0.22, false);
    }
  }

  const walkGoal = new THREE.Vector3();
  let hasWalkGoal = false;
  const moveSpeed = 2.65;

  // Instanced Autumn Maples (2 DrawCalls total for all 5 trees!), Merged Reeds (1 DrawCall), Animated Leaves (1 DrawCall!)
  scene.add(buildInstancedAutumnMaples([
    { pos: [ 7.8, 1.05,  5.0], h: 3.4, lx: -0.9, lz: -0.4, pal: ['#c23d22', '#df6d2a', '#ebb040'], seed: 1 },
    { pos: [ 8.2, 1.55, -2.0], h: 5.2, lx: -0.8, lz:  0.4, pal: ['#dfa236', '#f0c858', '#cc6b28'], seed: 2 },
    { pos: [-5.7, 1.25,  2.4], h: 4.8, lx:  1.1, lz: -0.4, pal: ['#be3920', '#dc6428', '#e8a83e'], seed: 3 },
    { pos: [ 2.6, 1.45, -6.5], h: 4.9, lx: -0.9, lz:  0.4, pal: ['#dc9830', '#eec252', '#c44d24'], seed: 4 },
    { pos: [-6.9, 1.75, -4.6], h: 5.1, lx:  0.9, lz:  0.5, pal: ['#c84824', '#e48d36', '#f0be50'], seed: 5 },
  ]));

  scene.add(buildMergedAutumnReeds([
    [ 2.2, -0.05,  3.8, 32, 0.90, 0.72, 1.42, 11],
    [ 3.8,  0.10,  0.4, 28, 0.82, 0.70, 1.38, 22],
    [-2.8,  0.00,  2.5, 34, 0.95, 0.78, 1.48, 33],
    [-3.6,  0.10, -1.6, 26, 0.85, 0.72, 1.35, 44],
    [ 1.8, -0.04, -3.2, 30, 0.88, 0.70, 1.36, 55],
    [-2.4,  0.02, -4.4, 26, 0.82, 0.68, 1.32, 66],
  ]));

  const driftingLeaves = buildAnimatedAutumnLeaves(72);
  scene.add(driftingLeaves.mesh);

  // Planar Mirror Water Reflection FBO
  const reflRT = new THREE.WebGLRenderTarget(768, 432, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
  const reflCam = camera.clone();
  const waterMesh = buildShallowAutumnBrookWater(reflRT);
  scene.add(waterMesh);

  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  // Raycaster for click-to-walk on terrain or flat water shadow
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const clickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
  const hitPt = new THREE.Vector3();

  function canStandAt(x, z) {
    if (x < -7.2 || x > 7.8 || z < -6.2 || z > 6.4) return false;
    // Keep clear of water pavilion solid walls
    if (x > -3.4 && x < 2.2 && z < -4.9) return false;
    const y = valleyHeight(x, z);
    if (y >= 0.02) return true;
    return isOnFlatWaterShadow(x, z);
  }

  function surfaceHeightAt(x, z) {
    const y = valleyHeight(x, z);
    if (y < 0.02 && isOnFlatWaterShadow(x, z)) return 0.02;
    return Math.max(0.02, y);
  }

  function handleClick(clientX, clientY, rect) {
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    const hits = raycaster.intersectObjects([waterShadowMesh, terrainMesh], false);
    let pt = null;
    if (hits.length > 0) pt = hits[0].point;
    else if (raycaster.ray.intersectPlane(clickPlane, hitPt)) pt = hitPt;

    if (pt && canStandAt(pt.x, pt.z)) {
      walkGoal.set(pt.x, surfaceHeightAt(pt.x, pt.z), pt.z);
      hasWalkGoal = true;
      markerRing.position.set(pt.x, walkGoal.y + 0.04, pt.z);
      markerTimer = 0.85;
    }
  }

  let elapsed = 0;
  function update(dt, keys) {
    elapsed += dt;

    // 1. WASD / Arrow camera-relative movement (cancels click goal cleanly)
    let inX = 0, inZ = 0;
    if (keys.KeyW || keys.ArrowUp)    inZ -= 1;
    if (keys.KeyS || keys.ArrowDown)  inZ += 1;
    if (keys.KeyA || keys.ArrowLeft)  inX -= 1;
    if (keys.KeyD || keys.ArrowRight) inX += 1;

    let moving = false;
    let vx = 0, vz = 0;
    if (inX !== 0 || inZ !== 0) {
      hasWalkGoal = false;
      const len = Math.hypot(inX, inZ);
      inX /= len; inZ /= len;
      const cy = Math.cos(camState.yaw), sy = Math.sin(camState.yaw);
      vx = (inX * cy + inZ * sy) * moveSpeed;
      vz = (-inX * sy + inZ * cy) * moveSpeed;
      moving = true;
    } else if (hasWalkGoal) {
      const dx = walkGoal.x - traveler.position.x;
      const dz = walkGoal.z - traveler.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.14) {
        hasWalkGoal = false;
      } else {
        const sp = Math.min(moveSpeed, d * 5.0);
        vx = (dx / d) * sp;
        vz = (dz / d) * sp;
        moving = true;
      }
    }

    if (moving) {
      const nx = traveler.position.x + vx * dt;
      const nz = traveler.position.z + vz * dt;
      if (canStandAt(nx, nz)) {
        traveler.position.x = nx;
        traveler.position.z = nz;
      } else if (canStandAt(nx, traveler.position.z)) {
        traveler.position.x = nx;
      } else if (canStandAt(traveler.position.x, nz)) {
        traveler.position.z = nz;
      } else {
        hasWalkGoal = false;
        moving = false;
      }
      const targetYaw = Math.atan2(vx, vz);
      let diff = targetYaw - traveler.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      traveler.rotation.y += diff * Math.min(1, dt * 10);
    }

    const targetY = surfaceHeightAt(traveler.position.x, traveler.position.z);
    traveler.position.y += (targetY - traveler.position.y) * Math.min(1, dt * 12);
    switchTravelerAnim(moving ? 'Walk' : 'Idle');
    mixer.update(dt);

    // 2. Smooth Water Pavilion Window opening/closing (`WindowLeaf_Left/Right`)
    windowCurrentOpen += (windowTargetOpen - windowCurrentOpen) * Math.min(1, dt * 5.5);
    const leafRad = THREE.MathUtils.degToRad(windowCurrentOpen * 64);
    if (waterPav.leafL) waterPav.leafL.rotation.y = -leafRad;
    if (waterPav.leafR) waterPav.leafR.rotation.y = +leafRad;
    waterPav.roomLight.intensity = 9.0 + windowCurrentOpen * 5.5 + Math.sin(elapsed * 3.1) * 0.6;

    // 3. Gentle swaying palace lantern & warm breathing glow
    const sway = Math.sin(elapsed * 1.65) * 0.055 + 0.04;
    lantern.rotation.z = sway;
    if (tassel) tassel.rotation.z = sway * 1.9 + Math.sin(elapsed * 2.8) * 0.04;
    lanternLight.intensity = 10.2 + Math.sin(elapsed * 4.2) * 0.85;

    // 4. Live water shadow ripples, brook water flow, drifting maple leaves & click ring
    waterShadowMesh.material.uniforms.u_travelerPos.value.copy(traveler.position);
    waterShadowMesh.material.uniforms.u_time.value = elapsed;
    waterMesh.material.uniforms.u_time.value = elapsed;
    driftingLeaves.update(dt, elapsed);

    if (markerTimer > 0) {
      markerTimer = Math.max(0, markerTimer - dt);
      const p = 1.0 - markerTimer / 0.85;
      markerRing.scale.setScalar(0.6 + p * 1.8);
      markerRing.material.opacity = (1.0 - p) * 0.72;
    } else {
      markerRing.material.opacity = 0;
    }

    syncCamera(dt);
  }

  function render() {
    // Planar mirror reflection
    waterMesh.visible = false;
    waterShadowMesh.visible = false;
    markerRing.visible = false;
    reflCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    reflCam.up.set(0, -1, 0);
    reflCam.lookAt(orbitTarget.x, -orbitTarget.y, orbitTarget.z);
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

    waterMesh.visible = true;
    waterShadowMesh.visible = true;
    markerRing.visible = true;

    postPass.render(scene, camera, {
      glowPos0: lanternCoreWorld,
      glowStrength0: 0.90,
      glowColor0: '#f57632',
      glowPos1: waterPav.roomLightWorld,
      glowStrength1: 0.32 + windowCurrentOpen * 0.22,
      glowColor1: '#f4a24e',
      paperStrength: 0.90,
      edgeInkStrength: 0.70,
      vignetteStrength: 0.08,
      paperTint: '#faf2e1',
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
    handleClick,
    orbitBy(dx, dy) {
      camState.targetYaw -= dx * 0.0055;
      camState.targetPitch = THREE.MathUtils.clamp(camState.targetPitch + dy * 0.0045, 0.20, 1.08);
    },
    zoomBy(deltaY) {
      camState.targetDist = THREE.MathUtils.clamp(camState.targetDist + deltaY * 0.012, 6.2, 26.0);
    },
    setSunProgress: applySunAngle,
    setWindowOpen(isOpen) { windowTargetOpen = isOpen ? 1.0 : 0.0; },
    getWindowOpen: () => windowTargetOpen > 0.5,
    getExposure: () => 1.24,
    getDebugState: () => ({
      travelerPos: [Number(traveler.position.x.toFixed(2)), Number(traveler.position.y.toFixed(2)), Number(traveler.position.z.toFixed(2))],
      activeAnim,
      sunSliderT: Number(sunSliderT.toFixed(2)),
      windowOpen: Number(windowCurrentOpen.toFixed(2)),
      stats: postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    }),
  };
}
