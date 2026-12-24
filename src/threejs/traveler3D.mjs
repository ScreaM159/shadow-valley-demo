// 60 FPS Deformable Water-Ink Traveler (`inkRig60fps.mjs`) & First-Person Held-Lantern Adapter for Three.js 3D
// (`src/threejs/traveler3D.mjs`)
//
// Directly reuses the verified 2x hand-painted modular sumi parts atlas (`pilot25d_traveler_parts.png`)
// and `TravelerInkRig60FPS` (`12x16` deformable cloak wave, `0.000px` world-pinned 2-bone IK legs,
// 2nd-order damped pendulum Cinnabar lantern, `0.15s` turnaround), lifting all 416 deformable triangles into
// Three.js 3D world space with:
//  - Pine-soot charcoal wet-ink toning matched to the 3D West Pavilion (`rgb ~ 34..43`)
//  - Drastically restrained garment diffuse + delicate light-facing warm Cinnabar rim gleam
//  - Slope-aligned dual-boot 3D grounding AO contact shadows
//  - Hardware 3D depth-buffer occlusion behind the West Pavilion front columns (`z = +1.04m`)
//  - Smooth `u_fpvSelfFade` zero-clipping transition + 3D handheld lower-right lantern in `winter_fpv_preview`!

import * as THREE from 'three';
import { clamp } from '../logic/ik2d.mjs';
import {
  RIG60_VERTEX_FLOATS,
  TravelerInkRig60FPS,
} from '../pilot25d/inkRig60fps.mjs';
import {
  loadPilotImage,
  buildSmoothGarmentAtlasNormalCanvas,
} from '../pilot25d/layerExtractor.mjs';
import { HANJIANG_3D_CONFIG } from './hanjiangLogic.mjs';

const MAX_VERTS = 432 * 3; // >= 416 * 3 vertices from TravelerInkRig60FPS

const TRAVELER_3D_VS = /* glsl */ `
  attribute vec2 a_alphaFlip; // x = partOpacity, y = normalFlipX

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPartAlpha;
  varying float vNormalFlipX;

  void main() {
    vUv = uv;
    vPartAlpha = a_alphaFlip.x;
    vNormalFlipX = a_alphaFlip.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const TRAVELER_3D_FS = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPartAlpha;
  varying float vNormalFlipX;

  uniform sampler2D u_colorTex;
  uniform sampler2D u_normalTex;
  uniform float u_fpvSelfFade;
  uniform vec3 u_lanternPos;
  uniform vec3 u_lanternColor;
  uniform float u_lanternIntensity;
  uniform float u_lanternRadius;
  uniform vec3 u_crabSkyColor;

  void main() {
    // Flip V from top-down Canvas UV (v=0 at top of atlas) to WebGL CanvasTexture (flipY = false below)
    vec4 texel = texture2D(u_colorTex, vUv);
    float rawA = texel.a;
    float alpha = rawA * vPartAlpha * u_fpvSelfFade;
    if (alpha <= 0.004 || rawA <= 0.004) {
      discard;
    }

    // Recover unpremultiplied wet-ink RGB cleanly (0 white/black edge fringe!)
    vec3 color = clamp(texel.rgb, 0.0, 1.0);

    vec4 nSample = texture2D(u_normalTex, vUv);
    vec3 N2 = normalize(nSample.xyz * 2.0 - 1.0);
    // Convert top-down 2D garment normal (+Y down) to Three.js 3D world normal (+X East, +Y Up, +Z Viewer)
    vec3 N = normalize(vec3(N2.x * vNormalFlipX, -N2.y, N2.z));
    float rimProximity = nSample.a;

    vec3 toLight = u_lanternPos - vWorldPos;
    float dist = length(toLight);
    vec3 L = toLight / max(dist, 1e-4);
    float normD = dist / max(1.5, u_lanternRadius);
    float rangeFade = 1.0 - smoothstep(0.56, 1.35, normD);
    float atten = (1.0 / (1.0 + 3.2 * normD * normD)) * rangeFade * u_lanternIntensity;

    // 1. Same-Bracket Pine-Soot Crab-Shell Ambient as 3D West Pavilion (darkest ink ~ rgb(34..42))
    float skyUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 baseAmbient = vec3(0.75, 0.80, 0.82);
    vec3 ambient = mix(baseAmbient * 0.88, baseAmbient * 1.04, skyUp);
    float coolBack = max(-dot(N, L), 0.0);
    ambient += vec3(-0.022, 0.010, 0.028) * coolBack * 0.36;

    // 2. Restrained Garment Diffuse + Delicate Lantern-Facing Warm Cinnabar Rim Gleam
    float warmDiff = max(dot(N, L), 0.0);
    vec3 warmBodyFill = u_lanternColor * warmDiff * atten * 0.092;

    float outerFeather = 1.0 - smoothstep(0.48, 0.995, rawA);
    float tightRim = pow(clamp(rimProximity, 0.0, 1.0), 1.45);
    float rimZone = clamp(max(tightRim * 0.94, outerFeather * 0.88), 0.0, 1.0);
    vec2 nXY = N.xy;
    float nLen = length(nXY);
    float facingLight = nLen > 0.04 ? clamp(dot(nXY / nLen, normalize(L.xy + vec2(1e-5))), -1.0, 1.0) : 0.0;

    float warmRim = pow(max(facingLight, 0.0), 1.75) * rimZone * clamp(atten * 1.35 + 0.10 * rangeFade, 0.0, 1.05);
    float coolMoonRim = pow(max(-facingLight, 0.0), 1.65) * rimZone * 0.20;

    vec3 garmentLit =
      color * ambient +
      warmBodyFill +
      u_lanternColor * warmRim * 0.56 +
      vec3(0.46, 0.61, 0.69) * coolMoonRim * 0.16;

    // 3. Same-Layer Crab-Shell Aerial Mist Veil
    float camDist = length(cameraPosition - vWorldPos);
    float mistAmt = clamp(0.085 + smoothstep(16.0, 42.0, camDist) * 0.35, 0.0, 0.52);
    garmentLit = mix(garmentLit, vec3(0.36, 0.41, 0.42), 0.085);
    garmentLit = mix(garmentLit, u_crabSkyColor, smoothstep(20.0, 48.0, camDist) * 0.45);

    // Preserve warm glowing flame inside the handheld Hexagonal Cinnabar Palace Lantern!
    float isRedCore = smoothstep(0.14, 0.34, color.r - color.b);
    vec3 lit = mix(garmentLit, max(color, garmentLit), isRedCore);

    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), alpha);
  }
`;

const BOOT_AO_VS = /* glsl */ `
  varying vec2 vLocal;
  void main() {
    vLocal = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BOOT_AO_FS = /* glsl */ `
  precision highp float;
  varying vec2 vLocal;
  uniform float u_strength;
  void main() {
    float r = length(vLocal);
    if (r >= 1.0 || u_strength <= 0.005) discard;
    float core = exp(-r * r * 7.2) * 0.62;
    float penumbra = pow(1.0 - r, 1.85) * 0.38;
    float a = clamp((core + penumbra) * u_strength, 0.0, 0.68);
    gl_FragColor = vec4(vec3(0.075, 0.092, 0.100), a);
  }
`;

export async function loadTraveler3DAtlasTextures() {
  const partsImg = await loadPilotImage('./src/pilot25d/assets/pilot25d_traveler_parts.png');
  const { partsCanvas, partsNormalCanvas } = buildSmoothGarmentAtlasNormalCanvas(partsImg);

  const colorTex = new THREE.CanvasTexture(partsCanvas);
  // Keep `flipY = false` because `TRAVELER_PART_ATLAS_SPEC` stores exact top-down image UVs `[u0..u1, v0..v1]`!
  colorTex.flipY = false;
  colorTex.premultiplyAlpha = false;
  colorTex.wrapS = THREE.ClampToEdgeWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.minFilter = THREE.LinearFilter;
  colorTex.magFilter = THREE.LinearFilter;

  const normalTex = new THREE.CanvasTexture(partsNormalCanvas);
  normalTex.flipY = false;
  normalTex.premultiplyAlpha = false;
  normalTex.wrapS = THREE.ClampToEdgeWrapping;
  normalTex.wrapT = THREE.ClampToEdgeWrapping;
  normalTex.minFilter = THREE.LinearFilter;
  normalTex.magFilter = THREE.LinearFilter;

  return { colorTex, normalTex };
}

export class TravelerThreeJSAdapter {
  constructor(sharedUniforms, { colorTex, normalTex }) {
    this.rig = new TravelerInkRig60FPS();
    this.pxPerMeter = HANJIANG_3D_CONFIG.pxPerMeter; // 36.94 px/m (`1.66m` height)
    this.group = new THREE.Group();
    this.group.name = 'TravelerInk60FPSGroup';

    // Dynamic 3D BufferGeometry updated every frame from `this.rig.vertexBufferData`
    this.positions = new Float32Array(MAX_VERTS * 3);
    this.uvs = new Float32Array(MAX_VERTS * 2);
    this.alphaFlips = new Float32Array(MAX_VERTS * 2);

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uvs, 2);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.afAttr = new THREE.BufferAttribute(this.alphaFlips, 2);
    this.afAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('uv', this.uvAttr);
    this.geometry.setAttribute('a_alphaFlip', this.afAttr);

    this.material = new THREE.ShaderMaterial({
      vertexShader: TRAVELER_3D_VS,
      fragmentShader: TRAVELER_3D_FS,
      transparent: true,
      depthTest: true,
      depthWrite: false, // Preserves silky 0.8px feathered ink edges while honoring opaque 3D Pavilion pillar depth!
      side: THREE.DoubleSide,
      uniforms: {
        u_colorTex: { value: colorTex },
        u_normalTex: { value: normalTex },
        u_fpvSelfFade: { value: 1.0 },
        u_lanternPos: sharedUniforms.u_lanternPos,
        u_lanternColor: sharedUniforms.u_lanternColor,
        u_lanternIntensity: sharedUniforms.u_lanternIntensity,
        u_lanternRadius: sharedUniforms.u_lanternRadius,
        u_crabSkyColor: sharedUniforms.u_crabSkyColor,
      },
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.group.add(this.mesh);

    // Dual-Boot Slope-Aligned 3D AO Contact Shadows (`脚底实时 AO 接触湿影`)
    const aoGeo = new THREE.PlaneGeometry(1, 1);
    aoGeo.rotateX(-Math.PI * 0.5);
    this.bootAOMats = [
      new THREE.ShaderMaterial({
        vertexShader: BOOT_AO_VS,
        fragmentShader: BOOT_AO_FS,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        uniforms: { u_strength: { value: 0.58 } },
      }),
      new THREE.ShaderMaterial({
        vertexShader: BOOT_AO_VS,
        fragmentShader: BOOT_AO_FS,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        uniforms: { u_strength: { value: 0.58 } },
      }),
    ];
    this.bootAOMeshes = this.bootAOMats.map((mat) => {
      const m = new THREE.Mesh(aoGeo, mat);
      m.renderOrder = 11;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });

    // Subtle First-Person Held Cinnabar Lantern (`winter_fpv_preview` lower-right hand preview when `hasLantern`)
    this.fpvLanternGroup = this._buildFirstPersonHeldLantern();
    this.fpvLanternGroup.visible = false;

    this.lastPose3D = null;
    this._currentZPathSampler = () => 0;
  }

  _buildFirstPersonHeldLantern() {
    const g = new THREE.Group();
    const rodMat = new THREE.MeshBasicMaterial({ color: 0x262d2f });
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x1e2426 });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xf46a34 });
    const silkMat = new THREE.MeshBasicMaterial({
      color: 0xe64828,
      transparent: true,
      opacity: 0.88,
    });

    // Bamboo carry staff entering from lower-right foreground
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.58, 8), rodMat);
    rod.position.set(0.14, 0.10, 0.18);
    rod.rotation.set(0.65, 0.15, 0.52);
    g.add(rod);

    // Hanging hexagonal Cinnabar silk body
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.060, 0.15, 6), silkMat);
    body.position.set(0, -0.09, 0);
    g.add(body);

    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), coreMat);
    flame.position.set(0, -0.09, 0);
    g.add(flame);

    const capTop = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.048, 6), frameMat);
    capTop.position.set(0, -0.002, 0);
    g.add(capTop);

    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.042, 0.026, 6), frameMat);
    capBot.position.set(0, -0.172, 0);
    g.add(capBot);

    const tassel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.016, 0.085, 6),
      new THREE.MeshBasicMaterial({ color: 0xbc3226 })
    );
    tassel.position.set(0, -0.228, 0);
    g.add(tassel);

    return g;
  }

  attachFirstPersonLanternToCamera(camera) {
    camera.add(this.fpvLanternGroup);
    this.fpvLanternGroup.position.set(0.28, -0.18, -0.62);
  }

  _toRigPos(pos3D, s = 0) {
    return {
      x: pos3D.x * this.pxPerMeter,
      y: -pos3D.y * this.pxPerMeter,
      s,
    };
  }

  placeAt3D(pos3D, facing = -1, sampleAhead3DFn = null, hasLantern = true, zAtXFn = null) {
    if (zAtXFn) this._currentZPathSampler = zAtXFn;
    const samplePxFn = sampleAhead3DFn
      ? (dxPx) => {
          const p3 = sampleAhead3DFn(dxPx / this.pxPerMeter);
          return { x: p3.x * this.pxPerMeter, y: -p3.y * this.pxPerMeter };
        }
      : null;

    const rigPose = this.rig.placeAt(
      this._toRigPos(pos3D, pos3D.s ?? 0),
      facing,
      samplePxFn,
      0.88,
      hasLantern
    );
    return this._syncThreeGeometryFromRigPose(rigPose, pos3D, 0, 1.0);
  }

  update3D(
    dt,
    {
      pos3D,
      rigSlopeAngle = 0,
      isMoving = false,
      facing = undefined,
      hasLantern = true,
      sampleAhead3DFn = null,
      zAtXFn = null,
      timeSec = 0,
      fpvSelfFade = 1.0,
    } = {}
  ) {
    if (zAtXFn) this._currentZPathSampler = zAtXFn;
    const samplePxFn = sampleAhead3DFn
      ? (dxPx) => {
          const p3 = sampleAhead3DFn(dxPx / this.pxPerMeter);
          return { x: p3.x * this.pxPerMeter, y: -p3.y * this.pxPerMeter };
        }
      : null;

    const rigPose = this.rig.update(dt, {
      bodyPos: this._toRigPos(pos3D, pos3D.s ?? 0),
      scale: 0.88,
      groundSlope: rigSlopeAngle,
      isMoving,
      facing,
      hasLantern,
      sampleWorldAheadPxFn: samplePxFn,
      timeSec,
    });

    return this._syncThreeGeometryFromRigPose(rigPose, pos3D, rigSlopeAngle, fpvSelfFade, timeSec);
  }

  _syncThreeGeometryFromRigPose(rigPose, pos3D, rigSlopeAngle = 0, fpvSelfFade = 1.0, timeSec = 0) {
    const src = this.rig.vertexBufferData;
    const vCount = Math.min(MAX_VERTS, this.rig.vertexCount);
    const invScale = 1.0 / this.pxPerMeter;
    const baseZ = pos3D.z ?? 0;

    // Subtle monotonic anatomical Z relief (`-0.04m -> +0.05m`) gives true 3D layering without altering XY foot pinning!
    for (let i = 0; i < vCount; i++) {
      const si = i * RIG60_VERTEX_FLOATS;
      const wx = src[si] * invScale;
      const wy = -src[si + 1] * invScale;
      const u = src[si + 2];
      const v = src[si + 3];
      const partA = src[si + 4];
      const flipX = src[si + 5];

      const layerProgress = i / Math.max(1, vCount - 1);
      const zPath = this._currentZPathSampler ? this._currentZPathSampler(wx, baseZ) : baseZ;
      const zRelief = (layerProgress - 0.45) * 0.075;

      const p3 = i * 3;
      this.positions[p3] = wx;
      this.positions[p3 + 1] = wy;
      this.positions[p3 + 2] = zPath + zRelief;

      const p2 = i * 2;
      this.uvs[p2] = u;
      this.uvs[p2 + 1] = v;
      this.alphaFlips[p2] = partA;
      this.alphaFlips[p2 + 1] = flipX;
    }

    this.geometry.setDrawRange(0, vCount);
    this.posAttr.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
    this.afAttr.needsUpdate = true;

    this.material.uniforms.u_fpvSelfFade.value = fpvSelfFade;
    this.mesh.visible = fpvSelfFade > 0.015;

    // Convert key anatomical & foot landmarks to exact 3D meters (`0.00000m` stance foot lock!)
    const footBack3D = {
      x: rigPose.footBackWorld.x * invScale,
      y: -rigPose.footBackWorld.y * invScale,
      z: this._currentZPathSampler(rigPose.footBackWorld.x * invScale, baseZ) - 0.018,
    };
    const footFront3D = {
      x: rigPose.footFrontWorld.x * invScale,
      y: -rigPose.footFrontWorld.y * invScale,
      z: this._currentZPathSampler(rigPose.footFrontWorld.x * invScale, baseZ) + 0.018,
    };
    const stanceFoot3D = rigPose.stanceSide === 'F' ? footFront3D : footBack3D;
    const swingFoot3D = rigPose.stanceSide === 'F' ? footBack3D : footFront3D;

    const lantern3D = {
      x: rigPose.lanternWorldCenter.x * invScale,
      y: -rigPose.lanternWorldCenter.y * invScale,
      z: baseZ + 0.08,
    };

    // Update dual-boot 3D grounding AO contact shadow discs
    const worldSlope = -rigSlopeAngle;
    const boots = [
      { pt: footBack3D, liftPx: rigPose.footLiftBackPx },
      { pt: footFront3D, liftPx: rigPose.footLiftFrontPx },
    ];
    for (let b = 0; b < 2; b++) {
      const liftM = boots[b].liftPx * invScale;
      const groundY = boots[b].pt.y - liftM + 0.012;
      const strength = clamp((0.62 - liftM * 2.4) * fpvSelfFade, 0.0, 0.64);
      const m = this.bootAOMeshes[b];
      m.position.set(boots[b].pt.x, groundY, boots[b].pt.z);
      m.rotation.set(0, 0, worldSlope);
      const rx = 0.28 + liftM * 0.45;
      const rz = 0.17 + liftM * 0.25;
      m.scale.set(rx * 2, 1, rz * 2);
      this.bootAOMats[b].uniforms.u_strength.value = strength;
      m.visible = strength > 0.01;
    }

    // Update first-person lower-right held lantern when camera glides inside traveler hood!
    const showFpvLantern = fpvSelfFade < 0.55 && rigPose.lanternCarryBlend > 0.25;
    this.fpvLanternGroup.visible = showFpvLantern;
    if (showFpvLantern) {
      this.fpvLanternGroup.rotation.z = rigPose.lanternAngleRad * 0.65;
      this.fpvLanternGroup.position.set(
        0.27 + Math.sin(timeSec * 1.52) * 0.006,
        -0.17 + Math.sin(rigPose.walkPhase * Math.PI * 4) * 0.008 * rigPose.walkBlend,
        -0.60
      );
    }

    this.lastPose3D = {
      ...rigPose,
      pos3D: { x: pos3D.x, y: pos3D.y, z: baseZ },
      footBack3D,
      footFront3D,
      stanceFoot3D,
      swingFoot3D,
      lantern3D,
    };
    return this.lastPose3D;
  }

  /**
   * Snapshot `[x_px, y_px, ...]` of all active rig vertices for 30-frame 60 FPS continuous evolution auditing.
   */
  getRig60VertexSnapshotPx() {
    const vCount = this.rig.vertexCount;
    const out = new Float32Array(vCount * 2);
    const src = this.rig.vertexBufferData;
    for (let i = 0; i < vCount; i++) {
      out[i * 2] = src[i * RIG60_VERTEX_FLOATS];
      out[i * 2 + 1] = src[i * RIG60_VERTEX_FLOATS + 1];
    }
    return out;
  }
}
