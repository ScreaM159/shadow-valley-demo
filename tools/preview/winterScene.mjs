/**
 * 《影谷长卷》Node 2 Real-Engine Scene Preview 2:
 *   卷四 · 冬夜《雪景寒林》（真 3D 第一人称视角 · 极夜暖火色调）
 *
 * Loads 100% real optimized `.glb` assets via official Three.js r170 `GLTFLoader`:
 *   - opt/palace_lantern.glb   (first-person right-hand held glowing cinnabar palace lantern in lower-right foreground!)
 *   - opt/cliff_rock.glb       (snow-frosted axe-cut cliff walls & valley ledges)
 *   - opt/pine_winter.glb      (Song《雪景寒林图》gnarled winter pines casting massive dramatic shadows on snow steps!)
 *   - opt/bonfire_brazier.glb  (ancient carved stone brazier with flickering warm pine-soot fire & glowing embers)
 *
 * Features:
 *   - True 3D First-Person Eye-Level Camera (FOV 54°) standing on a snow-blanketed cliff overlook
 *   - Procedural upward-normal snow/frost accumulation on cliff rocks & winter pines (`onBeforeCompile`)
 *   - Real 2048x2048 PointLight shadow map from bonfire casting gnarled pine shadows across snow cliff steps
 *   - Drifting ink-white snowflakes (`THREE.Points`) dynamically blooming into warm gold near bonfire & held lantern
 *   - Full-screen 4x MSAA Cold-Pressed Raw Xuan Paper + Capillary Ink-Edge + Subsurface Warm Glow post-pass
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
 * Polar Winter Night Sky Dome (`极夜冰蓝松烟苍穹` + Cold Moon & Frost Mist)
 */
function buildWinterNightSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      u_zenith: { value: new THREE.Color('#070e19') },
      u_mid:    { value: new THREE.Color('#132438') },
      u_horiz:  { value: new THREE.Color('#253c54') },
      u_moonDir: { value: new THREE.Vector3(-0.34, 0.34, -0.88).normalize() },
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
      uniform vec3 u_moonDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        vec3 col = mix(u_horiz, u_mid, smoothstep(-0.04, 0.24, h));
        col = mix(col, u_zenith, smoothstep(0.20, 0.72, h));

        // Pale frosty winter moon + wide silver-blue ice halo
        float mDot = max(0.0, dot(d, u_moonDir));
        float halo = pow(mDot, 9.0) * 0.26 + pow(mDot, 48.0) * 0.28;
        float disk = smoothstep(0.9986, 0.9993, mDot);
        col += vec3(0.72, 0.85, 0.98) * halo;
        col = mix(col, vec3(0.95, 0.97, 1.0), disk * 0.92);

        // Faint nocturnal winter mist clouds
        float cloud = sin(d.x * 6.5 - d.z * 3.5) * cos(d.y * 16.0 + d.x * 2.5);
        col += vec3(0.18, 0.28, 0.38) * smoothstep(0.35, 0.95, cloud) * smoothstep(0.0, 0.35, h) * (1.0 - smoothstep(0.32, 0.65, h)) * 0.32;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), mat);
}

/**
 * Stepped Snow-Covered Cliff Overlook & Snow-Valley Terraces (`覆雪断崖与雪谷断阶`)
 * Receives crisp real-time bonfire & moonlight shadows of the gnarled winter pines!
 */
function buildSnowCliffTerrain() {
  const group = new THREE.Group();

  // Main snow terrace ground with gentle drifted relief & stepped cliff descent ahead
  const geo = new THREE.PlaneGeometry(46, 44, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i); // Player stands around (0, 0, +1.5), looking toward -Z!

    // Foreground flat snow overlook (z > -5.5), then dramatic stepped snow-valley terraces descending toward -Z
    let h = 0.0;
    if (z < -5.2) {
      const t = (-5.2 - z);
      // 3 distinct poetic snow-valley cliff steps (`雪谷断阶`) catching long pine shadows
      const step1 = THREE.MathUtils.smoothstep(t, 0.4, 1.9) * -0.58;
      const step2 = THREE.MathUtils.smoothstep(t, 3.6, 5.4) * -0.78;
      const step3 = THREE.MathUtils.smoothstep(t, 8.2, 11.5) * -1.25;
      h += step1 + step2 + step3;
    }
    // Slight banked snow canyon rise on far left/right flanks
    const flank = Math.max(0, Math.abs(x) - 4.8);
    h += flank * flank * 0.045;

    // Soft wind-sculpted snow drifts
    const drift =
      Math.sin(x * 0.55 + z * 0.42) * 0.14 +
      Math.cos(x * 1.35 - z * 1.15) * 0.06 +
      Math.sin(x * 2.8 + z * 2.2) * 0.025;
    // Keep immediate bonfire & player path gently smooth
    const flatZone = Math.exp(-((x + 0.6) * (x + 0.6) + (z + 1.5) * (z + 1.5)) / 12.0);
    h += drift * (1.0 - flatZone * 0.65);

    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  // Cold-blue snow with subtle sparkly frost micro-grain
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const n = seeded(i * 1.37);
    const v = 212 + Math.round(n * 34);
    img.data[i * 4]     = Math.min(255, v - 8);
    img.data[i * 4 + 1] = Math.min(255, v - 2);
    img.data[i * 4 + 2] = Math.min(255, v + 10);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const snowTex = new THREE.CanvasTexture(c);
  snowTex.wrapS = snowTex.wrapT = THREE.RepeatWrapping;
  snowTex.repeat.set(14, 14);
  snowTex.colorSpace = THREE.SRGBColorSpace;

  const snowMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    color: '#d8e9f8',
    roughness: 0.88,
    metalness: 0.02,
  });
  const terrain = new THREE.Mesh(geo, snowMat);
  terrain.position.set(0, 0, -14);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Far snowy mountain peaks silhouettes across the dark abyss (`雪谷远峦`)
  const ridgePos = [];
  const ridgeUv = [];
  const ridgeIdx = [];
  const segs = 72;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = (t - 0.5) * 95;
    const peak =
      (Math.sin(t * 10.5 + 0.8) * 0.45 +
       Math.cos(t * 23.0 + 2.1) * 0.25 +
       Math.sin(t * 41.0 + 0.4) * 0.12 + 0.72) * 14.5;
    ridgePos.push(x, -4.5, -36, x, peak, -36);
    ridgeUv.push(t, 0, t, 1);
    if (i < segs) {
      const b = i * 2;
      ridgeIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.Float32BufferAttribute(ridgePos, 3));
  rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ridgeUv, 2));
  rGeo.setIndex(ridgeIdx);
  const rMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; varying vec2 vUv;
      void main() {
        vec3 base = vec3(0.09, 0.15, 0.23);
        vec3 snowCrest = vec3(0.42, 0.54, 0.68);
        vec3 col = mix(base, snowCrest, smoothstep(0.62, 0.98, vUv.y));
        gl_FragColor = vec4(col, smoothstep(0.0, 0.22, vUv.y) * 0.88);
      }
    `,
  });
  group.add(new THREE.Mesh(rGeo, rMat));

  return group;
}

/**
 * Stylized Pine-Soot Bonfire Flames, Glowing Ember Bed, Rising Sparks & Smoke Wisps
 * sitting cleanly inside `opt/bonfire_brazier.glb` firewood bowl (`y ≈ 0.96 m`).
 */
function buildBonfireFX() {
  const g = new THREE.Group();

  // Glowing coal bed tucked deep UNDER the firewood logs so the carved logs stay crisp & silhouetted!
  const emberBed = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#ff6418' })
  );
  emberBed.scale.set(1.15, 0.28, 1.15);
  emberBed.position.y = 0.78;
  g.add(emberBed);

  // Layered curling flame tongues (crossed curved billboards with warm gold-to-vermilion gradient)
  const flameCanvas = document.createElement('canvas');
  flameCanvas.width = 128; flameCanvas.height = 192;
  const fCtx = flameCanvas.getContext('2d');
  const fg = fCtx.createRadialGradient(64, 148, 6, 64, 114, 68);
  fg.addColorStop(0.0, 'rgba(255, 250, 214, 1.0)');
  fg.addColorStop(0.28, 'rgba(255, 180, 68, 0.92)');
  fg.addColorStop(0.62, 'rgba(238, 82, 24, 0.62)');
  fg.addColorStop(1.0, 'rgba(140, 24, 8, 0.0)');
  fCtx.fillStyle = fg;
  fCtx.beginPath();
  fCtx.moveTo(64, 10);
  fCtx.bezierCurveTo(96, 66, 108, 134, 64, 184);
  fCtx.bezierCurveTo(20, 134, 32, 66, 64, 10);
  fCtx.fill();
  const flameTex = new THREE.CanvasTexture(flameCanvas);
  flameTex.colorSpace = THREE.SRGBColorSpace;

  const flameSpecs = [
    { x:  0.00, y: 1.24, z:  0.00, sx: 0.46, sy: 0.88, rz:  0.04 },
    { x: -0.11, y: 1.16, z:  0.05, sx: 0.34, sy: 0.66, rz: -0.18 },
    { x:  0.12, y: 1.18, z: -0.04, sx: 0.36, sy: 0.70, rz:  0.16 },
    { x:  0.03, y: 1.13, z:  0.08, sx: 0.32, sy: 0.60, rz: -0.07 },
  ];
  for (const fs of flameSpecs) {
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

  // Soft warm atmospheric glow around the bonfire
  const glow = createWarmHaloSprite('rgba(255,190,104,0.86)', 'rgba(242,84,26,0.34)', 2.45, 0.88);
  glow.position.set(0, 1.24, 0);
  g.add(glow);

  // Subtle curling pine-smoke wisps rising above the fire
  const smokeCanvas = document.createElement('canvas');
  smokeCanvas.width = 128; smokeCanvas.height = 128;
  const sCtx = smokeCanvas.getContext('2d');
  const sg = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sg.addColorStop(0.0, 'rgba(130, 142, 160, 0.26)');
  sg.addColorStop(0.55, 'rgba(92, 108, 128, 0.12)');
  sg.addColorStop(1.0, 'rgba(60, 74, 92, 0.0)');
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 128, 128);
  const smokeTex = new THREE.CanvasTexture(smokeCanvas);

  for (let i = 0; i < 6; i++) {
    const sm = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48 - i * 0.055,
      })
    );
    sm.position.set(Math.sin(i * 1.1) * 0.28 + i * 0.08, 1.65 + i * 0.42, -i * 0.06);
    sm.scale.set(0.75 + i * 0.28, 0.72 + i * 0.24, 1);
    g.add(sm);
  }

  // Rising warm ember sparks
  const sparkPos = [];
  for (let i = 0; i < 42; i++) {
    const a = seeded(i * 5.3) * Math.PI * 2;
    const r = 0.08 + seeded(i * 9.1) * 0.55;
    const y = 1.05 + seeded(i * 13.7) * 2.45;
    sparkPos.push(Math.cos(a) * r + (y - 1.0) * 0.12, y, Math.sin(a) * r);
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.Float32BufferAttribute(sparkPos, 3));
  const spMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 2.5, 9.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 3.8);
        vec3 col = mix(vec3(1.0, 0.38, 0.10), vec3(1.0, 0.90, 0.58), exp(-d * d * 6.0));
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  g.add(new THREE.Points(spGeo, spMat));

  return g;
}

/**
 * Water-Ink Falling Snowflakes (`细密水墨雪花 · 飘近灯火染暖金`)
 */
function buildWarmLitSnowflakes(bonfirePos, lanternWorldPos) {
  const count = 950;
  const pos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = (seeded(i * 3.1 + 1.0) - 0.5) * 24.0;
    const y = 0.15 + seeded(i * 7.3 + 2.0) * 9.5;
    const z = 1.2 - seeded(i * 11.7 + 3.0) * 24.0;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    sizes[i] = 2.8 + seeded(i * 17.9) * 5.2;
  }

  // Add extra delicate flakes right near the held palace lantern & bonfire so warm-gold tint sparkles visibly!
  for (let i = 0; i < 90; i++) {
    const idx = i * 3;
    const nearFire = i < 55;
    const c = nearFire ? bonfirePos : lanternWorldPos;
    const spread = nearFire ? 3.2 : 1.15;
    pos[idx]     = c.x + (seeded(i * 23.1) - 0.5) * spread * 2.0;
    pos[idx + 1] = c.y + (seeded(i * 29.3) - 0.35) * spread * 1.4;
    pos[idx + 2] = c.z + (seeded(i * 37.7) - 0.5) * spread * 2.0;
    sizes[i] = nearFire ? (3.5 + seeded(i * 41.1) * 4.5) : (2.6 + seeded(i * 41.1) * 3.0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('a_size', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      u_bonfirePos: { value: bonfirePos.clone() },
      u_lanternPos: { value: lanternWorldPos.clone() },
      u_coolSnow: { value: new THREE.Color('#d7e6f6') },
      u_warmGold: { value: new THREE.Color('#ffbe66') },
    },
    vertexShader: /* glsl */ `
      attribute float a_size;
      uniform vec3 u_bonfirePos;
      uniform vec3 u_lanternPos;
      varying float vWarmth;
      varying float vDepthAlpha;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float dFire = length(wp.xyz - u_bonfirePos);
        float dLan  = length(wp.xyz - u_lanternPos);
        float wFire = exp(-(dFire * dFire) / (3.8 * 3.8));
        float wLan  = exp(-(dLan * dLan) / (1.55 * 1.55));
        vWarmth = clamp(max(wFire, wLan * 1.15), 0.0, 1.0);

        vec4 mv = viewMatrix * wp;
        float dist = max(0.6, -mv.z);
        vDepthAlpha = smoothstep(0.35, 1.2, dist) * (1.0 - smoothstep(14.0, 25.0, dist));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((a_size * 10.5) / dist, 2.2, 15.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 u_coolSnow;
      uniform vec3 u_warmGold;
      varying float vWarmth;
      varying float vDepthAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        // Soft ink-paper snowflake dab
        float soft = exp(-d * d * 2.2);
        vec3 col = mix(u_coolSnow, u_warmGold, vWarmth);
        float alpha = soft * vDepthAlpha * mix(0.76, 0.98, vWarmth);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return new THREE.Points(geo, mat);
}

/**
 * First-Person Traveler Hand-Rod & Foreground Held `opt/palace_lantern.glb`
 * Attached cleanly to camera space in lower-right foreground!
 */
function attachHeldPalaceLantern(camera, lanternSrcScene) {
  const rig = new THREE.Group();
  // Position right-lower foreground so lotus finial, flying eaves, hollow fretwork,
  // glowing core & hanging tassel peek cleanly into frame!
  rig.position.set(0.35, 0.03, -0.68);
  rig.rotation.set(0.05, -0.34, 0.05);

  const lantern = lanternSrcScene.clone(true);
  harmonizeGlbModel(lantern, {
    roughnessFloor: 0.45,
    metalnessCap: 0.88,
    inkRim: 0.06,
    castShadow: false,
    receiveShadow: false,
    preserveEmissive: true,
  });
  // Boost emissive vermilion silk core so lattice silhouettes glow richly against dark winter sky!
  lantern.traverse((o) => {
    if (o.isMesh && o.material && o.material.name && o.material.name.includes('LanternCore_Emissive')) {
      o.material.emissive.set('#ff8838');
      o.material.emissiveIntensity = 5.4;
      o.material.opacity = 0.94;
    }
  });
  const tassel = lantern.getObjectByName('Tassel');
  if (tassel) {
    tassel.rotation.z = 0.14;
    tassel.rotation.x = 0.08;
  }
  rig.add(lantern);

  // Subtle dark carved wooden hand-hook rod entering from bottom-right corner to hold top ring at (0,0,0)
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.00, 0.005, 0.00),
    new THREE.Vector3(0.03, 0.022, 0.02),
    new THREE.Vector3(0.11, -0.04, 0.08),
    new THREE.Vector3(0.24, -0.22, 0.18),
  ]);
  const hookMesh = new THREE.Mesh(
    new THREE.TubeGeometry(hookCurve, 18, 0.0085, 8, false),
    new THREE.MeshStandardMaterial({ color: '#3b281c', roughness: 0.72, metalness: 0.15 })
  );
  rig.add(hookMesh);

  // Warm intimate lantern wick light illuminating the intricate lotus finial & foreground snow!
  const wickLight = new THREE.PointLight('#ff8438', 4.6, 8.0, 1.9);
  wickLight.position.set(-0.02, -0.18, 0.04);
  rig.add(wickLight);

  // Inner subtle highlight right in front of the fretwork so carved lattice & bronze bevels gleam
  const rimSelfLight = new THREE.PointLight('#ffa862', 0.95, 1.4, 2.0);
  rimSelfLight.position.set(-0.18, -0.10, 0.24);
  rig.add(rimSelfLight);

  // Soft warm vermilion glow halo centered on lantern core
  const halo = createWarmHaloSprite('rgba(255,186,108,0.82)', 'rgba(235,72,24,0.34)', 0.56, 0.78);
  halo.position.set(0.0, -0.18, 0.02);
  rig.add(halo);

  camera.add(rig);
  return { rig, coreLocal: new THREE.Vector3(0.0, -0.18, 0.0) };
}

export async function buildWinterPreview(renderer, models, width, height, dpr) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c1726');
  scene.fog = new THREE.FogExp2('#162638', 0.036);

  // True 3D First-Person Eye-Level Camera (`FOV 54°`, eye height `1.64 m`)
  const camera = new THREE.PerspectiveCamera(54, width / height, 0.05, 180);
  camera.position.set(0.35, 1.64, 1.45);
  camera.lookAt(-0.45, 1.38, -8.5);
  scene.add(camera);
  camera.updateMatrixWorld(true);

  scene.add(buildWinterNightSky());
  scene.add(buildSnowCliffTerrain());

  // Polar Winter Night Lighting (`极夜暖火` — crisp cold moonlight blue-white snow vs warm golden-vermilion firelight!)
  const hemi = new THREE.HemisphereLight('#6f96c4', '#1d2d40', 0.96);
  scene.add(hemi);

  // Cold silver-blue moonlight from upper-left rear casting long crisp cliff shadows
  const moonLight = new THREE.DirectionalLight('#a8d0f6', 1.55);
  moonLight.position.set(-12, 16, -15);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 48;
  moonLight.shadow.camera.left = -16;
  moonLight.shadow.camera.right = 16;
  moonLight.shadow.camera.top = 14;
  moonLight.shadow.camera.bottom = -10;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.03;
  scene.add(moonLight);

  // --- 1. Snow-Frosted Axe-Cut Cliff Walls & Overlook Rocks (`opt/cliff_rock.glb`) ---
  const cliffRocks = [
    // Left canyon cliff wall & rocky spur framing bonfire
    { pos: [-5.6, -0.25, -3.4], scale: [1.55, 1.45, 1.45], rotY:  0.45 },
    { pos: [-7.2, -0.10, -7.8], scale: [1.95, 1.85, 1.75], rotY:  1.15 },
    { pos: [-4.6, -1.60, -9.8], scale: [1.65, 1.15, 1.45], rotY: -0.55 },
    // Right snowy cliff buttress & canyon edge
    { pos: [ 5.8, -0.35, -3.8], scale: [1.50, 1.35, 1.40], rotY: -1.10 },
    { pos: [ 6.8, -0.20, -8.6], scale: [1.85, 1.75, 1.65], rotY: -0.35 },
    { pos: [ 4.5, -1.45, -12.5], scale: [1.70, 1.25, 1.55], rotY: 2.10 },
    // Foreground cliff rim boulders & stepped snow-valley crags ahead
    { pos: [-3.4, -2.15, -4.6], scale: [1.05, 0.78, 0.95], rotY:  0.80 },
    { pos: [ 2.7, -2.35, -5.2], scale: [0.95, 0.78, 0.90], rotY: -1.65 },
    { pos: [-1.8, -2.55, -14.8], scale: [2.10, 1.45, 1.75], rotY: 0.30 },
    { pos: [ 2.4, -2.75, -17.5], scale: [2.25, 1.65, 1.80], rotY: 1.85 },
    { pos: [-6.4, -1.80, -16.2], scale: [2.30, 2.05, 1.90], rotY: -0.85 },
  ];
  for (const cfg of cliffRocks) {
    const r = models.cliff_rock.scene.clone(true);
    harmonizeGlbModel(r, {
      tint: '#99b0c6',
      roughnessFloor: 0.85,
      snowCover: 0.88,
      snowColor: '#d7e6f5',
      inkRim: 0.34,
      inkRimColor: '#0b1420',
    });
    r.position.set(...cfg.pos);
    r.scale.set(...cfg.scale);
    r.rotation.y = cfg.rotY;
    scene.add(r);
  }

  // --- 2. Ancient Stone Bonfire Brazier (`opt/bonfire_brazier.glb`, 1.05 m) + Fire FX + Shadow-Casting PointLight ---
  const bonfirePos = new THREE.Vector3(-1.45, 0.0, -3.85);
  const brazier = models.bonfire_brazier.scene.clone(true);
  harmonizeGlbModel(brazier, {
    tint: '#dfd9d0',
    roughnessFloor: 0.82,
    snowCover: 0.22,
    snowColor: '#d0e2f2',
    inkRim: 0.24,
    inkRimColor: '#131922',
    castShadow: false, // Prevents solid circular rim-shadow disc around base so snow bathes in hearth glow while pines cast giant shadows!
    receiveShadow: true,
  });
  brazier.position.copy(bonfirePos);
  brazier.scale.setScalar(1.12);
  brazier.rotation.y = 0.42;
  scene.add(brazier);

  const fireFx = buildBonfireFX();
  fireFx.position.copy(bonfirePos);
  fireFx.scale.setScalar(1.12);
  scene.add(fireFx);

  const fireLightPos = bonfirePos.clone().add(new THREE.Vector3(0.0, 1.38, 0.0));
  const bonfireLight = new THREE.PointLight('#ff8432', 32.0, 26.0, 1.80);
  bonfireLight.position.copy(fireLightPos);
  bonfireLight.castShadow = true;
  bonfireLight.shadow.mapSize.set(2048, 2048);
  bonfireLight.shadow.camera.near = 0.35;
  bonfireLight.shadow.camera.far = 26.0;
  bonfireLight.shadow.bias = -0.0008;
  bonfireLight.shadow.normalBias = 0.03;
  scene.add(bonfireLight);

  // Subtle warm fill bounce onto carved brazier pedestal & immediate snow
  const fireBounce = new THREE.PointLight('#f0782c', 6.5, 9.0, 2.0);
  fireBounce.position.copy(bonfirePos).add(new THREE.Vector3(0.45, 0.58, 0.55));
  scene.add(fireBounce);

  // --- 3. Gnarled Winter Pines (`opt/pine_winter.glb`, 5.20 m — 《雪景寒林图》风雪枯松) ---
  // Hero shadow-casting pines placed right around the bonfire & cliff steps so their giant gnarled shadows
  // stretch dramatically across the snow-valley cliff steps ahead!
  const pines = [
    // Hero Pine 1: stands right behind-left of bonfire -> bonfire projects its HUGE dramatic gnarled shadow across central snow valley steps!
    { pos: [-2.45, -0.06, -5.35], scale: 1.06, rotY:  0.32, snow: 0.68 },
    // Hero Pine 2: stands on right cliff rim framing the snowy valley overlook
    { pos: [ 2.95, -0.18, -6.45], scale: 1.14, rotY: -2.25, snow: 0.72 },
    // Mid-valley sentinel pine on lower snow step catching warm fire rim + cold moonlight
    { pos: [-0.35, -0.78, -9.80], scale: 1.02, rotY:  1.18, snow: 0.78 },
    // Far flanking pines dissolving into winter night mist
    { pos: [-5.10, -0.72, -11.4], scale: 1.24, rotY: -0.70, snow: 0.80 },
    { pos: [ 4.85, -0.95, -12.8], scale: 1.28, rotY:  2.45, snow: 0.82 },
    { pos: [-2.20, -1.65, -16.8], scale: 1.35, rotY:  0.85, snow: 0.85 },
  ];
  for (const cfg of pines) {
    const p = models.pine_winter.scene.clone(true);
    harmonizeGlbModel(p, {
      tint: '#b8c3cc',
      roughnessFloor: 0.86,
      snowCover: cfg.snow,
      snowColor: '#d9e8f6',
      inkRim: 0.36,
      inkRimColor: '#09111b',
    });
    p.position.set(...cfg.pos);
    p.scale.setScalar(cfg.scale);
    p.rotation.y = cfg.rotY;
    scene.add(p);
  }

  // --- 4. First-Person Held `opt/palace_lantern.glb` in Lower-Right Foreground! ---
  const { rig: heldRig, coreLocal } = attachHeldPalaceLantern(camera, models.palace_lantern.scene);
  camera.updateMatrixWorld(true);
  const heldLanternWorld = coreLocal.clone().applyMatrix4(heldRig.matrixWorld);

  // --- 5. Falling Water-Ink Snowflakes (`飘近灯火染暖金`) ---
  const snowPoints = buildWarmLitSnowflakes(fireLightPos, heldLanternWorld);
  scene.add(snowPoints);

  // --- 6. Full-Screen 4x MSAA Raw Xuan Paper + Ink-Edge + Dual Warm Subsurface Paper Glow ---
  const postPass = new Node2InkPostPass(renderer, width, height, dpr);

  function renderFrame() {
    postPass.render(scene, camera, {
      glowPos0: fireLightPos,
      glowStrength0: 1.15,
      glowColor0: '#ff6c24',
      glowPos1: heldLanternWorld,
      glowStrength1: 0.92,
      glowColor1: '#ff702c',
      paperStrength: 0.92,
      edgeInkStrength: 0.88,
      vignetteStrength: 0.135,
      paperTint: '#dce6f2',
    });
  }

  return {
    renderFrame,
    getSceneStats: () => postPass.lastSceneRenderInfo || { calls: 0, triangles: 0 },
    meta: {
      sceneId: 'winter_xuejing_fpv_preview',
      loadedModels: [
        'opt/palace_lantern.glb (FPV right-hand held)',
        'opt/bonfire_brazier.glb',
        'opt/cliff_rock.glb (x11 snow-frosted)',
        'opt/pine_winter.glb (x6 snow-frosted)',
      ],
      cameraFov: camera.fov,
    },
  };
}
