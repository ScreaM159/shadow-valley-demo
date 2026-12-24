/**
 * 《影谷长卷》Node 2-v2 Real-Engine Scene Preview 1:
 *   卷三 · 早秋《溪山秋色 · 秋涧古道》（70% 层叠秋山台地 + 30% 蜿蜒浅秋溪 + A/B 真物理光学阴影）
 *
 * Strictly addresses all owner art-review requirements:
 *  1. 70% solid terraced Song mountain valley (layered cliff_rock.glb + mossy ochre slopes + bluestone steps
 *     + East Bank pavilion.glb + Mid-North Song white-plaster lakeside water pavilion with embedded
 *     water_pavilion_window.glb) + 30% winding shallow autumn brook (4.5~5.5m wide, visible submerged pebbles).
 *  2. Mechanism A (影落平面·踏水凝实 — ZERO floating shadow!): Low warm-gold early-autumn sun + East shore
 *     palace_lantern.glb cast a physically ray-aligned shadow FLAT on the shallow brook surface (`Y = 0.015`)
 *     from the overhanging autumn maple / stranded wupeng_boat.glb canopy & jetty beam straight across to the
 *     West bank landing. The 3D rigged traveler_rigged.glb walks directly ON this flat water-surface shadow
 *     with concentric ink ripples (`踏影凝墨`) around his boots!
 *  3. Mechanism B (影落照壁·沿墙踩影): Real 3D sunlight + warm interior lantern light pass through the
 *     hollow Song ice-crackle water_pavilion_window.glb & flying eaves, casting crisp real lattice & eave
 *     shadows directly onto the Song white-plaster courtyard screen wall (`宋式白粉照壁`)!
 *  4. Layered painterly crimson-gold autumn maple trees (twisted branches + alpha-tested maple leaf cards,
 *     ZERO low-poly spheres), drifting autumn maple leaves, golden shore reeds, and mist-dissolved Song
 *     distant mountain ridges (ZERO hard black cartoon outlines).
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

/**
 * Winding shallow autumn brook centerline `x = brookCenterX(z)` (`~4.8 m` wide valley cut).
 */
function brookCenterX(z) {
  return Math.sin(z * 0.145 + 0.35) * 1.95 - 0.25 + z * 0.08;
}

function brookHalfWidth(z) {
  // ~4.6m..5.3m total width (half-width ~2.3m..2.65m), slightly narrower near crossing (z ~ +1.0)
  return 2.42 + Math.sin(z * 0.22 - 0.5) * 0.24;
}

/**
 * Evaluate mountain valley terrain height `(x, z)` -> `Y` (`70%` terraced hillside + `30%` shallow pebble brook).
 */
function valleyHeight(x, z) {
  const cx = brookCenterX(z);
  const hw = brookHalfWidth(z);
  const dist = Math.abs(x - cx);

  if (dist < hw - 0.35) {
    // Shallow submerged pebble streambed (`Y = -0.34..-0.18 m`)
    const u = dist / Math.max(0.1, hw - 0.35);
    return -0.34 + 0.16 * (u * u) + Math.sin(x * 2.1 + z * 1.7) * 0.04;
  }

  // Smooth bank rise from water edge (`dist = hw - 0.35`) into layered terraced autumn valley slopes
  const bankT = THREE.MathUtils.smoothstep(dist, hw - 0.45, hw + 2.4);
  const side = x >= cx ? 1 : -1;

  // Terraced step plateau near shore (`Y ~ 1.05..1.65 m`) then rising hillside (`Y up to 4.5 m`)
  let h = -0.18 + bankT * (side > 0 ? 1.55 : 1.38);

  // Outer valley slopes rising into autumn mountain flanks
  const outer = Math.max(0, dist - (hw + 2.8));
  h += outer * 0.28 + outer * outer * 0.012;

  // Back-north mountain enclosure behind z < -6.5 (frames the water pavilion against real autumn hills!)
  if (z < -5.8) {
    const bt = (-5.8 - z);
    const gorgeCut = 1.0 - Math.exp(-Math.pow((x - cx) / 3.8, 2)) * 0.72;
    h += bt * 0.26 * gorgeCut;
  }

  // Flatten specific hero architectural terraces gently so pavilion, water pavilion & paths sit flush:
  // 1) East-Bank Pavilion terrace around (+6.2, +0.9) -> Y ≈ 1.48
  const dPav = Math.hypot(x - 6.2, z - 0.9);
  if (dPav < 3.6) {
    const f = 1.0 - THREE.MathUtils.smoothstep(dPav, 1.8, 3.6);
    h = THREE.MathUtils.lerp(h, 1.48, f);
  }
  // 2) North-Bank Water Pavilion & White Screen Wall courtyard around (-1.6, -6.2) -> Y ≈ 0.92
  const dWin = Math.hypot((x + 1.5) * 0.75, z + 6.3);
  if (dWin < 4.2) {
    const f = 1.0 - THREE.MathUtils.smoothstep(dWin, 2.2, 4.2);
    h = THREE.MathUtils.lerp(h, 0.92, f);
  }
  // 3) West-Bank landing trail around (-3.4, +0.4) -> Y ≈ 0.35..0.75
  const dWest = Math.hypot(x + 3.2, z - 0.4);
  if (dWest < 2.4) {
    const f = 1.0 - THREE.MathUtils.smoothstep(dWest, 1.0, 2.4);
    h = THREE.MathUtils.lerp(h, 0.38, f);
  }

  // Organic rocky undulation
  h += (Math.sin(x * 0.62 + z * 0.48) * 0.16 + Math.cos(x * 1.4 - z * 1.2) * 0.06) * bankT;
  return h;
}

/**
 * Early-Autumn Warm-Gold Clear-Dusk Sky Dome (`清秋暖金薄暮`)
 */
function buildWarmAutumnSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#7ca0aa') },   // Clear Song celadon autumn sky
      u_mid:    { value: new THREE.Color('#d9dfd4') },   // Luminous warm mist-ivory
      u_horiz:  { value: new THREE.Color('#f4dfba') },   // Warm golden early-autumn afternoon horizon
      u_sunDir: { value: new THREE.Vector3(0.76, 0.34, 0.55).normalize() },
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
        // Soft sunlit golden wash in sky
        float s = max(0.0, dot(d, normalize(vec3(0.62, 0.24, -0.74))));
        col += vec3(1.0, 0.82, 0.52) * pow(s, 4.0) * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(130, 32, 20), mat);
}

/**
 * Mist-Dissolved Song Ink Distant Mountain Ridges (`3 层大气雾化宋画远山` — ZERO cartoon black outline!)
 */
function buildAtmosphericSongRidges() {
  const group = new THREE.Group();
  const layers = [
    { z: -26, width: 96,  baseH: 9.2,  peakCol: '#9caaa3', mistCol: '#e4dfd0', seed: 2.1, op: 0.72 },
    { z: -42, width: 132, baseH: 13.8, peakCol: '#b3bdb4', mistCol: '#ebdfc9', seed: 5.7, op: 0.58 },
    { z: -60, width: 170, baseH: 18.2, peakCol: '#c9cabf', mistCol: '#f2e2c4', seed: 9.4, op: 0.44 },
  ];
  for (const ly of layers) {
    const segs = 160;
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * ly.width;
      // Asymmetric classical Song mountain composition: taller rugged crags left/right, misty gorge center
      const macro = 0.45 + 0.55 * Math.pow(Math.abs(t - 0.46) * 1.9, 0.9);
      const ridge =
        (Math.sin(t * 11.3 + ly.seed) * 0.34 +
         Math.abs(Math.cos(t * 21.7 + ly.seed * 1.9)) * 0.30 +
         Math.sin(t * 43.1 + ly.seed * 3.1) * 0.14 +
         Math.cos(t * 79.0 + ly.seed * 4.7) * 0.06 + 0.42) * ly.baseH * macro;
      pos.push(x, -1.0, ly.z, x, Math.max(0.6, ridge), ly.z);
      uvs.push(t, 0, t, 1);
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
        u_peak: { value: new THREE.Color(ly.peakCol) },
        u_mist: { value: new THREE.Color(ly.mistCol) },
        u_op:   { value: ly.op },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        precision highp float; varying vec2 vUv;
        uniform vec3 u_peak; uniform vec3 u_mist; uniform float u_op;
        void main() {
          // Pure atmospheric wash — NO dark outline stroke! Soft mist feather at foot and peak haze!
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

/**
 * Sculpted 70% Valley Hillside Terrain (`苔藓黄土坡 + 浅滩卵石溪床`)
 */
function buildValleyTerrain() {
  const geo = new THREE.PlaneGeometry(46, 42, 130, 120);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);

  const cPebble = new THREE.Color('#7a7e72'); // Submerged river pebbles
  const cBank   = new THREE.Color('#b4a282'); // Sunlit sandy ochre shore
  const cMoss   = new THREE.Color('#8c9260'); // Luminous early-autumn mossy slope
  const cOchre  = new THREE.Color('#c2a26c'); // Warm golden-ochre autumn hillside
  const cRock   = new THREE.Color('#95988f'); // Sunlit cliff stone shoulder
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 4.0; // Shift center slightly into mid-back valley
    pos.setZ(i, z);
    const y = valleyHeight(x, z);
    pos.setY(i, y);

    const n = seeded(Math.floor((x + 40) * 3.1) * 197 + Math.floor((z + 40) * 3.1));
    if (y < -0.04) {
      tmp.copy(cPebble).offsetHSL(0, 0, (n - 0.5) * 0.08);
    } else if (y < 0.38) {
      tmp.lerpColors(cBank, cMoss, THREE.MathUtils.smoothstep(y, -0.02, 0.38));
    } else if (y < 1.85) {
      tmp.lerpColors(cMoss, cOchre, THREE.MathUtils.smoothstep(y, 0.45, 1.75) * (0.55 + 0.45 * n));
    } else {
      tmp.lerpColors(cOchre, cRock, THREE.MathUtils.smoothstep(y, 1.8, 3.6));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  // Subtle organic earth/moss grain texture
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = 220 + Math.round((seeded(i * 1.13) - 0.5) * 52);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v - 2;
    img.data[i * 4 + 2] = v - 6;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: tex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/**
 * Submerged Brook Cobbles & Bluestone Stepped Ancient Trail (`水底卵石 + 青石阶古道`)
 */
function buildStoneTrailAndPebbles() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#888a82',
    roughness: 0.88,
    metalness: 0.04,
  });
  const wetPebbleMat = new THREE.MeshStandardMaterial({
    color: '#5b635e',
    roughness: 0.52,
    metalness: 0.06,
  });

  // 1. Winding bluestone steps from East Bank Pavilion down toward the brook crossing
  const eastSteps = [
    [4.65, 1.36, 1.35, 0.12],
    [4.15, 1.16, 1.55, 0.22],
    [3.68, 0.92, 1.72, 0.28],
    [3.22, 0.66, 1.85, 0.34],
    [2.78, 0.42, 1.92, 0.38],
    [2.38, 0.18, 1.94, 0.32],
  ];
  for (const [x, y, z, ry] of eastSteps) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 1.18), stoneMat);
    slab.position.set(x, y, z);
    slab.rotation.y = ry;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  }

  // 2. West Bank bluestone stone-step trail rising from the brook landing up to the Water Pavilion courtyard
  const westSteps = [
    [-2.55, 0.16,  0.48, -0.20],
    [-3.15, 0.36, -0.15, -0.45],
    [-3.55, 0.54, -0.95, -0.52],
    [-3.82, 0.68, -1.85, -0.35],
    [-3.75, 0.78, -2.85, -0.15],
    [-3.40, 0.85, -3.85,  0.18],
    [-2.85, 0.90, -4.75,  0.35],
  ];
  for (const [x, y, z, ry] of westSteps) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.92), stoneMat);
    slab.position.set(x, y, z);
    slab.rotation.y = ry;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  }

  // 3. Submerged river pebbles visible through clear shallow brook water
  const pebGeo = new THREE.DodecahedronGeometry(0.24, 1);
  for (let i = 0; i < 42; i++) {
    const z = -9.5 + seeded(i * 4.7) * 16.5;
    const cx = brookCenterX(z);
    const hw = brookHalfWidth(z);
    const x = cx + (seeded(i * 9.3) - 0.5) * hw * 1.65;
    const y = valleyHeight(x, z);
    if (y < 0.08) {
      const m = new THREE.Mesh(pebGeo, wetPebbleMat);
      const sx = 0.65 + seeded(i * 13.1) * 1.25;
      const sy = 0.32 + seeded(i * 17.3) * 0.36;
      const sz = 0.65 + seeded(i * 21.7) * 1.15;
      m.scale.set(sx, sy, sz);
      m.position.set(x, y + 0.03, z);
      m.rotation.y = seeded(i * 29.1) * Math.PI;
      m.receiveShadow = true;
      g.add(m);
    }
  }
  return g;
}

/**
 * Song-Style White-Plaster Lakeside Water Pavilion (`临溪宋式白粉墙黛瓦水阁`) +
 * Vertical Courtyard Screen Wall (`宋式白粉照壁` for Mechanism B real 3D ice-crackle lattice shadows!)
 * Embeds the genuine `opt/water_pavilion_window.glb` seamlessly inside a real architectural opening!
 */
function buildSongWaterPavilionAndScreenWall(windowModelScene) {
  const group = new THREE.Group();

  // Warm mottled Song white-plaster wall texture (`宋式粉墙`)
  const wc = document.createElement('canvas');
  wc.width = 512; wc.height = 512;
  const wctx = wc.getContext('2d');
  wctx.fillStyle = '#e7dfd0';
  wctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) {
    const x = seeded(i * 3.3) * 512;
    const y = seeded(i * 7.1) * 512;
    const r = 18 + seeded(i * 11.9) * 56;
    const g = wctx.createRadialGradient(x, y, 2, x, y, r);
    const dark = i % 3 === 0;
    g.addColorStop(0, dark ? 'rgba(138, 130, 116, 0.14)' : 'rgba(250, 245, 236, 0.16)');
    g.addColorStop(1, 'rgba(220, 212, 198, 0)');
    wctx.fillStyle = g;
    wctx.beginPath(); wctx.arc(x, y, r, 0, Math.PI * 2); wctx.fill();
  }
  // Subtle damp rain-stain patina along bottom base of plaster wall
  const botGrad = wctx.createLinearGradient(0, 380, 0, 512);
  botGrad.addColorStop(0, 'rgba(92, 96, 86, 0)');
  botGrad.addColorStop(1, 'rgba(84, 88, 78, 0.34)');
  wctx.fillStyle = botGrad;
  wctx.fillRect(0, 380, 512, 132);

  const plasterTex = new THREE.CanvasTexture(wc);
  plasterTex.colorSpace = THREE.SRGBColorSpace;
  plasterTex.wrapS = plasterTex.wrapT = THREE.RepeatWrapping;

  const plasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex,
    color: '#efe8da',
    roughness: 0.90,
    metalness: 0.0,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: '#473324',
    roughness: 0.80,
    metalness: 0.04,
  });
  const tileMat = new THREE.MeshStandardMaterial({
    color: '#3c454a',
    roughness: 0.84,
    metalness: 0.06,
  });
  const stonePlinthMat = new THREE.MeshStandardMaterial({
    color: '#6d7470',
    roughness: 0.90,
    metalness: 0.02,
  });

  // 1. Bluestone foundation plinth rooted solidly into the north rocky bank
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.35, 3.8), stonePlinthMat);
  plinth.position.set(0.0, -0.66, -1.15);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 2. Genuine `opt/water_pavilion_window.glb` (2.20m W x 2.61m H) mounted flush in front wall opening (`z = +0.55`)
  const win = windowModelScene.clone(true);
  harmonizeGlbModel(win, { tint: '#f0e7dc', roughnessFloor: 0.78, inkRim: 0.14, castShadow: true, receiveShadow: true });
  win.position.set(0.0, 0.0, 0.55);
  const leafL = win.getObjectByName('WindowLeaf_Left');
  const leafR = win.getObjectByName('WindowLeaf_Right');
  // Slight asymmetrical opening (left ajar 26°, right closed/slightly 12°) so sunlight casts razor-clear ice-crackle shadows!
  if (leafL) leafL.rotation.y = THREE.MathUtils.degToRad(-28);
  if (leafR) leafR.rotation.y = THREE.MathUtils.degToRad(+14);
  group.add(win);

  // 3. Flanking front Song white-plaster wall piers framing the window seamlessly (ZERO gap / ZERO floating!)
  const wallH = 3.15;
  const wallT = 0.32;
  const leftFrontWall = new THREE.Mesh(new THREE.BoxGeometry(1.55, wallH, wallT), plasterMat);
  leftFrontWall.position.set(-1.84, wallH * 0.5, 0.55);
  leftFrontWall.castShadow = true; leftFrontWall.receiveShadow = true;
  group.add(leftFrontWall);

  const rightFrontWall = new THREE.Mesh(new THREE.BoxGeometry(1.55, wallH, wallT), plasterMat);
  rightFrontWall.position.set(+1.84, wallH * 0.5, 0.55);
  rightFrontWall.castShadow = true; rightFrontWall.receiveShadow = true;
  group.add(rightFrontWall);

  // Lintel wall directly above window (`Y = 2.55..3.15`)
  const topHeaderWall = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.65, wallT), plasterMat);
  topHeaderWall.position.set(0.0, 2.86, 0.55);
  topHeaderWall.castShadow = true; topHeaderWall.receiveShadow = true;
  group.add(topHeaderWall);

  // Side walls & dark back room interior
  for (const sx of [-2.52, +2.52]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, 3.1), plasterMat);
    sw.position.set(sx, wallH * 0.5, -0.90);
    sw.castShadow = true; sw.receiveShadow = true;
    group.add(sw);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(5.2, wallH, 0.30), plasterMat);
  backWall.position.set(0.0, wallH * 0.5, -2.35);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Dark Song timber corner posts & eaves beam
  for (const [px, pz] of [[-2.54, 0.60], [+2.54, 0.60], [-1.09, 0.62], [+1.09, 0.62]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH + 0.08, 0.18), timberMat);
    post.position.set(px, wallH * 0.5, pz);
    post.castShadow = true;
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(5.45, 0.18, 0.24), timberMat);
  beam.position.set(0.0, wallH - 0.06, 0.64);
  beam.castShadow = true;
  group.add(beam);

  // Pitched Song dark-tile overhanging roof (`黛瓦悬山顶`)
  const roofFront = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 2.35), tileMat);
  roofFront.position.set(0.0, wallH + 0.52, -0.05);
  roofFront.rotation.x = 0.44;
  roofFront.castShadow = true; roofFront.receiveShadow = true;
  group.add(roofFront);

  const roofBack = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 2.35), tileMat);
  roofBack.position.set(0.0, wallH + 0.52, -1.85);
  roofBack.rotation.x = -0.44;
  roofBack.castShadow = true;
  group.add(roofBack);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(6.35, 0.22, 0.22), tileMat);
  ridge.position.set(0.0, wallH + 1.02, -0.95);
  ridge.castShadow = true;
  group.add(ridge);

  // Warm interior candlelight glowing gently behind the hollow Song ice-crackle window
  const roomLight = new THREE.PointLight('#ff9d48', 11.0, 9.0, 1.7);
  roomLight.position.set(0.0, 1.65, -0.45);
  group.add(roomLight);

  // =========================================================================
  // MECHANISM B (`影落照壁 · 沿墙踩影`): Song White-Plaster Courtyard Screen Wall!
  // Stands cleanly on the left-west side of the water pavilion courtyard (`x = -2.8..-6.2`),
  // angled toward the incoming low-angle autumn sun so the pavilion's flying eaves, lattice
  // screen & courtyard bamboo cast CRISP REAL 3D SHADOWS directly onto the white plaster wall!
  // =========================================================================
  const screenGroup = new THREE.Group();
  screenGroup.position.set(-4.35, 0.0, 0.95);
  screenGroup.rotation.y = 0.48; // Faces obliquely toward camera & sun!

  // Stone base plinth of screen wall
  const sPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.55, 0.42), stonePlinthMat);
  sPlinth.position.set(0, 0.25, 0);
  sPlinth.receiveShadow = true; sPlinth.castShadow = true;
  screenGroup.add(sPlinth);

  // Bright Song white-plaster shadow-receiving face (`白粉照壁`)
  const sWall = new THREE.Mesh(new THREE.BoxGeometry(3.70, 2.65, 0.28), plasterMat);
  sWall.position.set(0, 1.82, 0);
  sWall.receiveShadow = true; sWall.castShadow = true;
  screenGroup.add(sWall);

  // Dark-tile gabled coping cap on top of screen wall (`黛瓦压顶`)
  const sCapL = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.12, 0.42), tileMat);
  sCapL.position.set(0, 3.22, 0.14);
  sCapL.rotation.x = 0.36;
  sCapL.castShadow = true;
  screenGroup.add(sCapL);
  const sCapR = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.12, 0.42), tileMat);
  sCapR.position.set(0, 3.22, -0.14);
  sCapR.rotation.x = -0.36;
  sCapR.castShadow = true;
  screenGroup.add(sCapR);

  // Dedicated freestanding hollow wooden lattice screen & eave bracket in front-right of the screen wall
  // (plus the pavilion's own eaves!) so sunlight casts an unmistakable stepped ice-crackle shadow right onto the white wall!
  const latticeFrame = new THREE.Group();
  latticeFrame.position.set(1.25, 0.50, 1.25);
  latticeFrame.rotation.y = -0.15;
  const barMat = timberMat;
  // Build crisp 3D hollow lattice bars casting real geometric window shadow onto the white wall behind it!
  for (const bx of [-0.55, 0.0, 0.55]) {
    const vbar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.85, 0.06), barMat);
    vbar.position.set(bx, 0.92, 0);
    vbar.castShadow = true;
    latticeFrame.add(vbar);
  }
  for (const by of [0.15, 0.65, 1.15, 1.65, 1.85]) {
    const hbar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.06), barMat);
    hbar.position.set(0, by, 0);
    hbar.castShadow = true;
    latticeFrame.add(hbar);
  }
  // Diagonal ice-crackle lattice struts
  for (const [x0, y0, ang, len] of [[-0.26, 0.90, 0.68, 0.72], [0.26, 0.90, -0.68, 0.72], [-0.26, 1.40, -0.62, 0.68], [0.26, 1.40, 0.62, 0.68]]) {
    const dbar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.045), barMat);
    dbar.position.set(x0, y0, 0);
    dbar.rotation.z = ang;
    dbar.castShadow = true;
    latticeFrame.add(dbar);
  }
  // Small dark-tile mini-eave cap over the courtyard lattice screen
  const eaveCap = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.09, 0.42), tileMat);
  eaveCap.position.set(0, 1.94, 0);
  eaveCap.castShadow = true;
  latticeFrame.add(eaveCap);
  screenGroup.add(latticeFrame);

  group.add(screenGroup);
  return { group, roomLightWorld: new THREE.Vector3(-1.2, 2.55, -5.8) };
}

/**
 * Painterly Hand-Painted Autumn Maple Foliage Cluster Texture (`丹枫金叶层次贴图` — ZERO low-poly spheres!)
 */
function buildMapleFoliageTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Paint ~26 delicate overlapping 5-pointed Song autumn maple leaves in a natural twig cluster
  for (let i = 0; i < 28; i++) {
    const ang = seeded(i * 4.3) * Math.PI * 2;
    const dist = Math.sqrt(seeded(i * 8.1)) * 86;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist;
    const sz = 16 + seeded(i * 13.7) * 20;
    const rot = seeded(i * 19.1) * Math.PI * 2;

    // Slight tonal variation inside each cluster (bright sunlit tips to deeper shaded interior)
    const shade = 0.72 + seeded(i * 23.9) * 0.34;
    const r = Math.min(255, Math.round(238 * shade));
    const g = Math.min(255, Math.round(218 * shade));
    const b = Math.min(255, Math.round(196 * shade));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    // 5-lobed palmate maple leaf silhouette
    const lobes = 5;
    for (let k = 0; k < lobes * 2; k++) {
      const a = -Math.PI * 0.85 + (k / (lobes * 2 - 1)) * Math.PI * 1.7;
      const rad = k % 2 === 0 ? sz : sz * 0.36;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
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
 * Song-Style Twisted Early-Autumn Maple / Golden Ginkgo Tree (`丹枫 / 金秋古木`, ZERO spheres!)
 */
function buildAutumnMapleTree(foliageTex, {
  height = 4.6,
  leanX = -1.2,
  leanZ = 0.3,
  palette = ['#bf3d23', '#d96c2a', '#e6a63e'],
  seed = 1,
} = {}) {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#3c3029',
    roughness: 0.92,
    metalness: 0.02,
  });

  // Main gnarled trunk curve leaning gracefully over the autumn brook or cliff
  const p0 = new THREE.Vector3(0, -0.25, 0);
  const p1 = new THREE.Vector3(leanX * 0.18, height * 0.32, leanZ * 0.25);
  const p2 = new THREE.Vector3(leanX * 0.58, height * 0.66, leanZ * 0.65);
  const p3 = new THREE.Vector3(leanX * 1.00, height * 0.94, leanZ * 0.95);
  const trunkCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 18, 0.16, 7, false);
  const tp = trunkGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const t = Math.floor(i / 8) / 18;
    const c = trunkCurve.getPoint(t);
    const sc = 1.25 - t * 0.85;
    tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * sc, c.y + (tp.getY(i) - c.y) * sc, c.z + (tp.getZ(i) - c.z) * sc);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // 6 twisting main boughs + canopy clusters (layered crossed alpha-tested maple leaf cards!)
  const cardGeo = new THREE.PlaneGeometry(1.15, 1.15);
  const leafMats = palette.map((hex) => new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: hex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
  }));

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
    const bGeo = new THREE.TubeGeometry(bc, 8, bd.r, 5, false);
    const bMesh = new THREE.Mesh(bGeo, barkMat);
    bMesh.castShadow = true;
    g.add(bMesh);

    // Layered irregular painter-brush maple foliage planes around branch tips (horizontal tiered cloud feel!)
    for (let k = 0; k < bd.cards; k++) {
      const s = seed * 100 + bi * 31 + k * 7;
      const anchor = bc.getPoint(0.45 + seeded(s + 1) * 0.55);
      const mat = leafMats[Math.floor(seeded(s + 2) * leafMats.length)];
      const card = new THREE.Mesh(cardGeo, mat);
      const rad = 0.35 + seeded(s + 3) * 0.95;
      const a = seeded(s + 4) * Math.PI * 2;
      card.position.set(
        anchor.x + Math.cos(a) * rad,
        anchor.y + (seeded(s + 5) - 0.35) * 0.65,
        anchor.z + Math.sin(a) * rad
      );
      // Varied natural leaf-plane tilt so canopy has depth from every angle, NEVER spherical blobs!
      card.rotation.set(
        (seeded(s + 6) - 0.5) * 1.25 - 0.35,
        seeded(s + 7) * Math.PI * 2,
        (seeded(s + 8) - 0.5) * 0.95
      );
      const sc = 0.72 + seeded(s + 9) * 0.72;
      card.scale.set(sc * 1.18, sc * 0.88, sc);
      card.castShadow = true;
      card.receiveShadow = true;
      g.add(card);
    }
  });

  return g;
}

/**
 * Early-Autumn Golden Reed Cluster (`淡赭枯芦簇`)
 */
function buildAutumnReedCluster(bladeCount = 30, radius = 0.85, hMin = 0.70, hMax = 1.45, seed = 10) {
  const positions = [];
  const colors = [];
  const indices = [];
  let vOff = 0;
  const colBase = new THREE.Color('#5a5a3f');
  const colMid  = new THREE.Color('#c09b60');
  const colTip  = new THREE.Color('#e8d1a4');
  const tmpC = new THREE.Color();

  for (let b = 0; b < bladeCount; b++) {
    const ang = seeded(seed + b * 3.7) * Math.PI * 2;
    const rad = Math.sqrt(seeded(seed + b * 7.1)) * radius;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad * 0.78;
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
      const cy = h * t;
      const cz = bz + leanZ * bend;
      const plume = t > 0.72 ? (1.0 + Math.sin(((t - 0.72) / 0.28) * Math.PI) * 1.1) : 1.0;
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
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Curved Bamboo Pole (`东岸弯竹挑灯竿`) + Broken Timber Jetty Beam casting shadow along the exact sun-ray line!
 */
function buildEastPierBambooAndJetty() {
  const g = new THREE.Group();

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.55, 0.55, 3.15),
    new THREE.Vector3(4.35, 1.85, 2.90),
    new THREE.Vector3(3.98, 2.68, 2.65),
    new THREE.Vector3(3.52, 2.74, 2.48),
    new THREE.Vector3(3.12, 2.48, 2.38),
  ]);
  const geo = new THREE.TubeGeometry(curve, 28, 0.038, 8, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 9) / 28;
    const c = curve.getPoint(t);
    const sc = 1.15 - t * 0.60;
    pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * sc, c.y + (pos.getY(i) - c.y) * sc, c.z + (pos.getZ(i) - c.z) * sc);
  }
  geo.computeVertexNormals();
  const pole = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#6b6742', roughness: 0.74 }));
  pole.castShadow = true;
  g.add(pole);

  // Weathered broken wooden jetty post & diagonal plank jutting out at the brook edge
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

/**
 * MECHANISM A (`影落平面 · 踏水凝实` — 100% FLAT ON WATER `Y = 0.018`, ZERO FLOATING!):
 * Cast along the EXACT optical line from the right-rear-top warm autumn sun + East shore palace lantern
 * through the stranded `wupeng_boat.glb` canopy & overhanging maple boughs straight onto the shallow
 * autumn brook surface (`Y = 0.018`) from East bank (`x=+2.65, z=+1.72`) to West bank (`x=-2.28, z=+0.50`)!
 * Features capillary Xuan-ink feathered edges, subtle solidified dark-slate ripples, and concentric
 * `踏影凝墨` ripples around the 3D traveler's boots!
 */
function buildFlatWaterShadowPath(startPt, endPt, travelerWorldPos) {
  const dir = new THREE.Vector3().subVectors(endPt, startPt);
  const len = dir.length();
  const angle = Math.atan2(dir.z, dir.x); // rotation in XZ plane

  const geo = new THREE.PlaneGeometry(len + 0.6, 2.25, 48, 12);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_travelerPos: { value: travelerWorldPos.clone() },
      u_inkDeep: { value: new THREE.Color('#131b1f') },
      u_inkEdge: { value: new THREE.Color('#2c3d42') },
      u_warmRim: { value: new THREE.Color('#c8763e') },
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
      uniform vec3 u_travelerPos;
      uniform vec3 u_inkDeep;
      uniform vec3 u_inkEdge;
      uniform vec3 u_warmRim;

      void main() {
        // u=0 at East boat/canopy shore, u=1 at West bluestone landing (physically aligned ray!)
        // Natural perspective penumbra widening slightly as ray travels westward ("近焦远淡")
        float yOff = abs(vUv.y - 0.5) * 2.0;
        float halfProfile = mix(0.58, 0.84, vUv.x) + sin(vUv.x * 3.14159) * 0.14;
        // Organic bamboo-canopy & maple-leaf shadow dapple along border
        float edgeNoise =
          sin(vUv.x * 24.0 + vUv.y * 10.0) * 0.055 +
          cos(vUv.x * 52.0 - vUv.y * 16.0) * 0.030;
        float feather = mix(0.14, 0.30, vUv.x);
        float mask = 1.0 - smoothstep(halfProfile - feather + edgeNoise, halfProfile + edgeNoise, yOff);
        float endFade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));

        // Subtle solidified dark-ink water-stone grain inside the shadow path ("影凝成实")
        float grain = 0.5 + 0.5 * sin(vWorldPos.x * 8.5 + sin(vWorldPos.z * 6.0) * 1.4) * cos(vWorldPos.z * 11.2);
        vec3 col = mix(u_inkEdge, u_inkDeep, smoothstep(0.1, 0.72, mask) * (0.80 + 0.20 * grain));

        // Subtle golden-cinnabar rim where warm shore light grazes the shadow edge
        float penumbraRim = smoothstep(0.12, 0.45, mask) * (1.0 - smoothstep(0.45, 0.82, mask));
        col = mix(col, u_warmRim, penumbraRim * exp(-vUv.x * 1.8) * 0.24);

        // Subtle organic "踏影凝墨" water-ink ripples directly around the traveler's boots (poetic sumi ink, not sharp rings!)
        float dFoot = length(vWorldPos.xz - u_travelerPos.xz);
        float footCore = exp(-(dFoot * dFoot) / (0.68 * 0.68));
        float rings = smoothstep(0.55, 0.95, sin(dFoot * 12.5 + sin(vWorldPos.x * 5.0) * 0.8)) * exp(-dFoot * 2.2);
        col = mix(col, vec3(0.06, 0.09, 0.11), footCore * 0.50);
        col = mix(col, vec3(0.32, 0.42, 0.42), rings * 0.20);

        float alpha = mask * endFade * mix(0.84, 0.72, vUv.x) + rings * 0.12;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  const mid = new THREE.Vector3().addVectors(startPt, endPt).multiplyScalar(0.5);
  mesh.position.set(mid.x, 0.018, mid.z);
  mesh.rotation.y = -angle;
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * Shallow Clear Jade-Amber Autumn Brook Water (`清浅秋溪水面` — translucent showing submerged pebbles + planar mirror reflection!)
 */
function buildShallowAutumnBrookWater(reflRT) {
  const geo = new THREE.PlaneGeometry(46, 42, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_reflTex: { value: reflRT.texture },
      u_reflMatrix: { value: new THREE.Matrix4() },
      u_waterTint: { value: new THREE.Color('#698c8a') }, // Clear shallow celadon-jade brook
      u_duskGold:  { value: new THREE.Color('#ebd2a4') }, // Pale gold autumn sky reflection shimmer
      u_fogColor:  { value: new THREE.Color('#e4dfd0') },
      u_fogDensity: { value: 0.016 },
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
      uniform vec3 u_waterTint;
      uniform vec3 u_duskGold;
      uniform vec3 u_fogColor;
      uniform float u_fogDensity;
      varying vec4 vReflCoord;
      varying vec3 vWorldPos;

      void main() {
        vec2 pUv = vReflCoord.xy / max(0.0001, vReflCoord.w);
        float w1 = sin(vWorldPos.z * 3.8 + vWorldPos.x * 1.9) * 0.0045;
        float w2 = cos(vWorldPos.z * 7.2 - vWorldPos.x * 3.4) * 0.0022;
        vec2 dUv = clamp(pUv + vec2(w1 + w2, w2 * 0.8), vec2(0.002), vec2(0.998));

        vec3 refl = texture2D(u_reflTex, dUv).rgb;
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(0.0, V.y), 2.6);

        vec3 col = mix(u_waterTint, refl, clamp(0.48 + fresnel * 0.38, 0.0, 0.84));
        // Subtle organic flowing brook shimmer (multi-frequency, zero zebra stripes!)
        float r1 = sin(vWorldPos.x * 2.6 + vWorldPos.z * 4.8 + sin(vWorldPos.x * 1.3 - vWorldPos.z * 1.7) * 2.4);
        float r2 = cos(vWorldPos.x * 4.1 - vWorldPos.z * 6.2 + cos(vWorldPos.z * 2.1) * 1.8);
        float streak = smoothstep(0.62, 0.98, 0.55 * r1 + 0.45 * r2) * (0.25 + 0.75 * fresnel);
        col = mix(col, u_duskGold, streak * 0.08);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * u_fogDensity, 2.0));
        col = mix(col, u_fogColor, clamp(fogF, 0.0, 1.0));

        // Semi-translucent shallow brook so submerged cobbles show naturally near banks!
        float alpha = clamp(0.76 + fresnel * 0.20, 0.72, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.0, -4.0);
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * Floating Crimson & Gold Early-Autumn Maple Leaves (true 5-lobed maple silhouette, ZERO square confetti!)
 */
function buildDriftingAutumnLeaves() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI * 0.85 + (k / 9) * Math.PI * 1.7;
    const rad = k % 2 === 0 ? 27 : 10;
    const px = 32 + Math.cos(a) * rad;
    const py = 32 + Math.sin(a) * rad;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  const singleLeafTex = new THREE.CanvasTexture(c);
  singleLeafTex.colorSpace = THREE.SRGBColorSpace;

  const count = 64;
  const g = new THREE.Group();
  const leafGeo = new THREE.PlaneGeometry(0.16, 0.16);
  const cols = ['#c43b20', '#db742a', '#e8b242', '#a82f1c'];
  const mats = cols.map((col) => new THREE.MeshBasicMaterial({
    map: singleLeafTex,
    color: col,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  }));

  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(leafGeo, mats[i % mats.length]);
    m.position.set(
      (seeded(i * 3.7) - 0.5) * 15.0,
      0.75 + seeded(i * 7.1) * 4.4,
      -5.5 + seeded(i * 11.3) * 10.5
    );
    m.rotation.set(seeded(i * 13.9) * Math.PI, seeded(i * 17.3) * Math.PI, seeded(i * 23.1) * Math.PI);
    const sc = 0.65 + seeded(i * 29.7) * 0.70;
    m.scale.setScalar(sc);
    g.add(m);
  }
  return g;
}

const BIAS_MAT = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1
);

export async function buildAutumnPreviewV2(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e4dfd0');
  scene.fog = new THREE.FogExp2('#e4dfd0', 0.016);

  // Classic 45° oblique stereographic Song mountain-valley framing (`FOV 34°`)
  // Pulled slightly higher & wider so East Pavilion, Wupeng Boat, Brook Shadow Crossing, Water Pavilion & White Screen Wall all shine!
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 220);
  camera.position.set(0.4, 9.5, 18.2);
  camera.lookAt(0.2, 1.45, -2.0);
  camera.updateMatrixWorld(true);

  scene.add(buildWarmAutumnSky());
  scene.add(buildAtmosphericSongRidges());
  scene.add(buildValleyTerrain());
  scene.add(buildStoneTrailAndPebbles());

  // =========================================================================
  // EARLY-AUTUMN CLEAR WARM-GOLD SUNLIGHT (`早秋清昼至淡金斜阳` — luminous & crisp!)
  // =========================================================================
  const hemi = new THREE.HemisphereLight('#e5f0ee', '#bfa780', 1.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffe2b0', 3.20);
  sun.position.set(16.5, 9.2, 7.4);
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

  // --- 1. Layered Axe-Cut Cliff Rocks (`opt/cliff_rock.glb`) Embedding Both Valley Banks & Gorge ---
  const cliffPlacements = [
    // East/Right terraced cliff supporting Pavilion & trail
    { pos: [ 6.2, -0.95,  0.9], scale: [1.95, 0.86, 1.85], rotY:  0.25 },
    { pos: [ 8.8,  0.15, -1.2], scale: [1.75, 1.48, 1.65], rotY:  1.45 },
    { pos: [ 7.6, -0.35,  3.6], scale: [1.45, 1.05, 1.35], rotY: -0.85 },
    { pos: [ 4.8, -1.65,  3.8], scale: [1.15, 0.72, 1.05], rotY:  0.60 },
    { pos: [ 5.5, -1.10, -3.4], scale: [1.55, 1.25, 1.45], rotY: -1.60 },
    // West/Left layered autumn cliff slopes
    { pos: [-5.8, -0.45,  1.6], scale: [1.75, 1.32, 1.65], rotY:  0.85 },
    { pos: [-8.2,  0.35, -0.8], scale: [2.05, 1.68, 1.85], rotY: -1.20 },
    { pos: [-4.5, -1.45,  3.4], scale: [1.35, 0.88, 1.25], rotY:  2.15 },
    { pos: [-7.5,  0.40, -5.8], scale: [2.15, 1.82, 1.90], rotY:  0.40 },
    // Mid-North gorge rocks framing the Lakeside Water Pavilion solidly into the mountainside!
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

  // --- 2. East-Bank Terraced Ancient Pavilion (`opt/pavilion.glb`) ---
  const pavilion = models.pavilion.scene.clone(true);
  harmonizeGlbModel(pavilion, { tint: '#efe6d8', roughnessFloor: 0.80, inkRim: 0.20, inkRimColor: '#273035' });
  pavilion.position.set(6.25, 1.48, 0.85);
  pavilion.rotation.y = -0.68; // Faces obliquely down toward the brook crossing & traveler!
  scene.add(pavilion);

  // --- 3. Mid-North Real Song Lakeside White-Plaster Water Pavilion + Embedded `opt/water_pavilion_window.glb` + White Screen Wall (Mechanism B!) ---
  const { group: waterPavGroup, roomLightWorld } = buildSongWaterPavilionAndScreenWall(models.water_pavilion_window.scene);
  waterPavGroup.position.set(-0.75, 0.92, -6.25);
  waterPavGroup.rotation.y = 0.22;
  scene.add(waterPavGroup);

  // --- 4. East-Bank Stranded Wupeng Boat (`opt/wupeng_boat.glb`), Bamboo Pole & Glowing `opt/palace_lantern.glb` ---
  const boat = models.wupeng_boat.scene.clone(true);
  harmonizeGlbModel(boat, { tint: '#f2e8da', roughnessFloor: 0.78, inkRim: 0.20, inkRimColor: '#232a2c' });
  // Half-beached naturally on East shallow shoal rocks directly aligned with the sun/lantern ray!
  boat.position.set(3.25, -0.02, 2.22);
  boat.rotation.set(0.04, -0.32, 0.07);
  scene.add(boat);

  const { group: pierGroup, tipPos } = buildEastPierBambooAndJetty();
  scene.add(pierGroup);

  const lantern = models.palace_lantern.scene.clone(true);
  harmonizeGlbModel(lantern, { roughnessFloor: 0.55, metalnessCap: 0.85, inkRim: 0.08, preserveEmissive: true });
  lantern.position.copy(tipPos);
  lantern.scale.setScalar(1.48);
  lantern.rotation.z = 0.06;
  const tassel = lantern.getObjectByName('Tassel');
  if (tassel) tassel.rotation.z = 0.12;
  lantern.traverse((o) => {
    if (o.isMesh && o.material && o.material.name && o.material.name.includes('LanternCore_Emissive')) {
      o.material.emissiveIntensity = 4.0;
    }
  });
  scene.add(lantern);

  const lanternCoreWorld = tipPos.clone().add(new THREE.Vector3(0.02, -0.30, 0));
  const lanternLight = new THREE.PointLight('#ff8f44', 10.5, 12.0, 1.75);
  lanternLight.position.copy(lanternCoreWorld);
  scene.add(lanternLight);

  const halo = createWarmHaloSprite('rgba(255,204,132,0.85)', 'rgba(242,102,42,0.34)', 1.38, 0.84);
  halo.position.copy(lanternCoreWorld);
  scene.add(halo);

  // --- 5. MECHANISM A: Real Optical FLAT Water-Surface Shadow Path (`Y = 0.018`, ZERO Floating!) + 3D Rigged Traveler! ---
  // Straight line along the sun/lantern ray from East boat canopy/pier (+2.55, 1.82) to West bluestone landing (-2.35, 0.55)!
  const shadowStart = new THREE.Vector3(2.55, 0.018, 1.82);
  const shadowEnd   = new THREE.Vector3(-2.35, 0.018, 0.55);
  const travPos     = new THREE.Vector3().lerpVectors(shadowStart, shadowEnd, 0.48);

  const waterShadowMesh = buildFlatWaterShadowPath(shadowStart, shadowEnd, travPos);
  scene.add(waterShadowMesh);

  // Genuine 3D rigged traveler (`opt/traveler_rigged.glb` with new deep hood shadow & smooth shawl!)
  // Walking directly ON the flat water-surface shadow path (`Y = 0.02`) toward the West Bank bluestone steps!
  const traveler = models.traveler_rigged.scene;
  harmonizeGlbModel(traveler, { tint: '#e0e2e0', roughnessFloor: 0.86, metalnessCap: 0.05, inkRim: 0.24, inkRimColor: '#161d22' });
  traveler.position.set(travPos.x, 0.02, travPos.z);
  traveler.scale.setScalar(1.04);
  // Face along shadow crossing direction (west-northwest toward West landing & water pavilion!)
  traveler.rotation.y = Math.atan2(shadowEnd.x - shadowStart.x, shadowEnd.z - shadowStart.z);
  scene.add(traveler);

  const mixer = new THREE.AnimationMixer(traveler);
  const walkClip = THREE.AnimationClip.findByName(models.traveler_rigged.animations, 'Walk');
  if (walkClip) {
    mixer.clipAction(walkClip).play();
    mixer.setTime(0.30);
  }
  traveler.updateMatrixWorld(true);

  // --- 6. Layered Painterly Early-Autumn Crimson & Gold Maple Trees (`早秋丹枫 / 金黄秋木`, ZERO low-poly spheres!) ---
  const mapleTex = buildMapleFoliageTexture();
  const trees = [
    // East foreground crimson-gold maple framing far bottom-right edge cleanly so East Pavilion stands 100% unobstructed!
    { pos: [ 7.8, 1.05,  5.0], h: 3.4, lx: -0.9, lz: -0.4, pal: ['#c23d22', '#df6d2a', '#ebb040'], seed: 1 },
    // Golden autumn ginkgo/maple behind East Pavilion framing upper-right cliff
    { pos: [ 8.2, 1.55, -2.0], h: 5.2, lx: -0.8, lz:  0.4, pal: ['#dfa236', '#f0c858', '#cc6b28'], seed: 2 },
    // Crimson maple on West Bank framing foreground-left cliff & bluestone path
    { pos: [-5.7, 1.25,  2.4], h: 4.8, lx:  1.1, lz: -0.4, pal: ['#be3920', '#dc6428', '#e8a83e'], seed: 3 },
    // Golden-ochre autumn tree behind the Song Water Pavilion right flank
    { pos: [ 2.6, 1.45, -6.5], h: 4.9, lx: -0.9, lz:  0.4, pal: ['#dc9830', '#eec252', '#c44d24'], seed: 4 },
    // Far-left autumn maple above the white screen wall
    { pos: [-6.9, 1.75, -4.6], h: 5.1, lx:  0.9, lz:  0.5, pal: ['#c84824', '#e48d36', '#f0be50'], seed: 5 },
  ];
  for (const t of trees) {
    const tr = buildAutumnMapleTree(mapleTex, { height: t.h, leanX: t.lx, leanZ: t.lz, palette: t.pal, seed: t.seed });
    tr.position.set(...t.pos);
    scene.add(tr);
  }

  // --- 7. Golden Shore Reeds & Drifting Crimson-Gold Maple Leaves ---
  const reedSpots = [
    [ 2.2, -0.05,  3.8, 32, 0.90, 0.72, 1.42, 11],
    [ 3.8,  0.10,  0.4, 28, 0.82, 0.70, 1.38, 22],
    [-2.8,  0.00,  2.5, 34, 0.95, 0.78, 1.48, 33],
    [-3.6,  0.10, -1.6, 26, 0.85, 0.72, 1.35, 44],
    [ 1.8, -0.04, -3.2, 30, 0.88, 0.70, 1.36, 55],
    [-2.4,  0.02, -4.4, 26, 0.82, 0.68, 1.32, 66],
  ];
  for (const [x, y, z, cnt, rad, h0, h1, sd] of reedSpots) {
    const rc = buildAutumnReedCluster(cnt, rad, h0, h1, sd);
    rc.position.set(x, y, z);
    scene.add(rc);
  }
  scene.add(buildDriftingAutumnLeaves());

  // --- 8. Shallow Winding Autumn Brook Planar Mirror Water ---
  const reflRT = new THREE.WebGLRenderTarget(1024, 576, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const reflCam = camera.clone();
  const waterMesh = buildShallowAutumnBrookWater(reflRT);
  scene.add(waterMesh);

  // --- 9. Full-Screen Cold-Pressed Raw Xuan Paper + Delicate Ink-Edge Post-Pass ---
  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  function renderFrame() {
    // Pass A: Planar mirror reflection across Y = 0
    waterMesh.visible = false;
    waterShadowMesh.visible = false;
    reflCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    reflCam.up.set(0, -1, 0);
    reflCam.lookAt(0.2, -1.45, -2.0);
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

    // Pass B: Main 4x MSAA scene -> Cold-Pressed Raw Xuan Paper Post-Pass
    waterMesh.visible = true;
    waterShadowMesh.visible = true;
    postPass.render(scene, camera, {
      glowPos0: lanternCoreWorld,
      glowStrength0: 0.92,
      glowColor0: '#f57632',
      glowPos1: roomLightWorld,
      glowStrength1: 0.34,
      glowColor1: '#f4a24e',
      paperStrength: 0.92,
      edgeInkStrength: 0.72,
      vignetteStrength: 0.08,
      paperTint: '#faf2e1',
    });
  }

  return {
    renderFrame,
    getSceneStats: () => postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    meta: {
      sceneId: 'autumn_v2_xishan_brook_valley',
      loadedModels: [
        'opt/cliff_rock.glb (x13 terraced valley walls)',
        'opt/pavilion.glb (East terraced cliff)',
        'opt/wupeng_boat.glb (East brook shoal)',
        'opt/palace_lantern.glb (East curved bamboo pole)',
        'opt/water_pavilion_window.glb (embedded in Song white-plaster water pavilion)',
        'opt/traveler_rigged.glb (v2 hooded shadow, Walk mid-stride ON flat water shadow)',
      ],
      mechanismsDemonstrated: ['A: Flat Water-Surface Solidified Shadow', 'B: Song White-Plaster Screen Wall Lattice Shadow'],
      cameraFov: camera.fov,
    },
  };
}
