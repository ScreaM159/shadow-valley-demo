// True 3D Water-Ink Scene Modeler & Real-Time Optical Shadow Bridge Updater for
// 《影谷长卷》 Three.js Milestone 1 — 卷三·秋 3-1《渡 · 一篷化虹桥》 (`src/threejs/hanjiangScene.mjs`)
//
// Strictly adheres to the First Law (`零迷你小石拱`):
//  1. East Bank Ferry Pier (`东岸青石渡口石矶`): Axe-cut Song-dynasty cliff rocks, 12 winding 3D bluestone steps,
//     aged wooden mooring stake & rope, swaying dry autumn reeds, and a natural human-scale weathered Wupeng skiff
//     (`半搁浅破旧竹编乌篷小舟`, wedged into shoal boulders with broken hull plank & broken punting oar).
//  2. Curved Bamboo Lantern Pole & True 3D Hexagonal Cinnabar Palace Lantern + `THREE.PointLight`:
//     Slides along the 3D bamboo arc (`poleT: 0.0 -> 1.0`), magnifying the 2.85m bamboo canopy ~3.12x (`2.77x` vs far)
//     across the Cold-River Night-Mist Veil into a walkable ink-arch bridge (`近焦远淡` + `踏影凝墨`).
//  3. Cold River Planar Reflection FBO (`WebGLRenderTarget`) + Dual-Layer Wave Normal Refraction.
//  4. West Bank Rocky Islet + 3/4-Oblique True 3D Four-Pillar Flying-Eave Ancient Pavilion (`真 3D 飞檐水墨古亭`)
//     with foreground wooden column (`x = -6.36, z = +1.36`), *Meirenkao* balustrade, interior Seal Pedestal, & weeping willow.

import * as THREE from 'three';
import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { createCinnabarSealCanvas } from '../client/assets.mjs';
import {
  HANJIANG_3D_CONFIG,
  sampleWupengCanopySpine3D,
  sampleBambooPoleRail3D,
  sampleHanjiangPath3D,
  compute3DBoatCanopyProjection,
} from './hanjiangLogic.mjs';
import {
  createSharedInkUniforms,
  buildInkTextureSuite,
  createSongInkSurfaceMaterial,
  createBoatShadowBridgeMaterial,
  createColdRiverWaterMaterial,
  createBotanicalSwayMaterial,
} from './inkMaterials.mjs';

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0
);

function seededVal(seed) {
  const x = Math.sin(seed * 91.3458) * 47453.5453;
  return x - Math.floor(x);
}

/**
 * Sculpt an angular Southern Song *Fupicun* (`斧劈皴`) faceted rock geometry (never smooth plastic spheres!).
 */
function createAxeCutRockGeometry(rx, ry, rz, seed = 1, detail = 1) {
  const geo = new THREE.DodecahedronGeometry(1.0, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Chisel angular planar facets inspired by Ma Yuan / Xia Gui axe-cut rocks
    const n1 = Math.sin(x * 3.1 + seed * 1.7) * 0.16 + Math.cos(z * 2.7 + seed * 2.3) * 0.14;
    const shear = y * 0.18 * (seededVal(seed + 5) - 0.35);
    // Flatten underside slightly and flatten top terrace ledges
    if (y < -0.35) y = -0.35 + (y + 0.35) * 0.35;
    if (y > 0.55) y = 0.55 + (y - 0.55) * 0.45;

    pos.setXYZ(
      i,
      (x + n1 + shear) * rx,
      (y + n1 * 0.45) * ry,
      (z - n1 * 0.6) * rz
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a GPU wind-swaying 3D dry-reed cluster (`岸边风摆枯芦簇`) with `a_swayWeight` attribute.
 */
function createReedClusterGeometry(bladeCount = 26, radius = 0.75, heightMin = 0.65, heightMax = 1.28, seed = 10) {
  const positions = [];
  const swayWeights = [];
  const indices = [];
  let vOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const ang = seededVal(seed + b * 3.1) * Math.PI * 2;
    const rad = Math.sqrt(seededVal(seed + b * 7.3)) * radius;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad * 0.72;
    const h = heightMin + seededVal(seed + b * 11.7) * (heightMax - heightMin);
    const leanX = (seededVal(seed + b * 17.9) - 0.62) * 0.34; // Slight natural autumn river-wind lean westward
    const leanZ = (seededVal(seed + b * 23.3) - 0.5) * 0.18;
    const yaw = seededVal(seed + b * 29.1) * Math.PI;
    const hw = 0.020 + seededVal(seed + b * 31.7) * 0.012;
    const segs = 4;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const bend = t * t;
      const cx = bx + leanX * bend;
      const cy = h * t;
      const cz = bz + leanZ * bend;
      const w = hw * (1.0 - t * 0.86);
      const wx = Math.cos(yaw) * w;
      const wz = Math.sin(yaw) * w;

      positions.push(cx - wx, cy, cz - wz);
      positions.push(cx + wx, cy, cz + wz);
      swayWeights.push(bend, bend);
    }

    for (let s = 0; s < segs; s++) {
      const i0 = vOffset + s * 2;
      indices.push(i0, i0 + 1, i0 + 2);
      indices.push(i0 + 2, i0 + 1, i0 + 3);
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('a_swayWeight', new THREE.Float32BufferAttribute(swayWeights, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build true 3D Hexagonal Cinnabar Palace Lantern (`真 3D 六角朱砂宫灯`).
 */
function build3DCinnabarLanternGroup(woodMat, silkGlowMat) {
  const g = new THREE.Group();

  // Suspension cord & brass ring
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6),
    new THREE.MeshBasicMaterial({ color: 0x22282a })
  );
  cord.position.y = -0.08;
  g.add(cord);

  // Hexagonal curved wooden top canopy
  const topCap = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.095, 6), woodMat);
  topCap.position.y = -0.185;
  topCap.castShadow = true;
  g.add(topCap);

  // Glowing warm Cinnabar silk body
  const silkBody = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.112, 0.25, 6), silkGlowMat);
  silkBody.position.y = -0.34;
  g.add(silkBody);

  // Inner bright flame core
  const flameCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffb067 })
  );
  flameCore.position.y = -0.34;
  g.add(flameCore);

  // Soft outer warm halo sprite plane
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hCtx = haloCanvas.getContext('2d');
  const grad = hCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 168, 96, 0.85)');
  grad.addColorStop(0.35, 'rgba(232, 86, 42, 0.36)');
  grad.addColorStop(1.0, 'rgba(218, 64, 32, 0.0)');
  hCtx.fillStyle = grad;
  hCtx.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  haloSprite.position.y = -0.34;
  haloSprite.scale.set(0.88, 0.88, 1.0);
  haloSprite.material.opacity = 0.62;
  g.add(haloSprite);

  // 6 Vertical wooden ribs around silk panels
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5), woodMat);
    rib.position.set(Math.cos(ang) * 0.122, -0.34, Math.sin(ang) * 0.122);
    g.add(rib);
  }

  // Bottom hexagonal wooden base & crimson silk tassel
  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.076, 0.048, 6), woodMat);
  botCap.position.y = -0.485;
  g.add(botCap);

  const tassel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.026, 0.16, 8),
    new THREE.MeshBasicMaterial({ color: 0xb83022 })
  );
  tassel.position.y = -0.585;
  g.add(tassel);

  return { group: g, flameOffsetLocalY: -0.34, haloSprite };
}

export class HanjiangThreeJSScene {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xccd6d6); // Southern Song crab-shell raw Xuan sky (`#CCD6D6`)

    this.sharedUniforms = createSharedInkUniforms();
    this.textures = buildInkTextureSuite();

    // Offscreen Planar Water Reflection RenderTarget (`寒江水镜离屏反射 FBO`)
    const reflW = Math.max(256, Math.round(width * 0.75));
    const reflH = Math.max(256, Math.round(height * 0.75));
    this.reflectionRenderTarget = new THREE.WebGLRenderTarget(reflW, reflH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    this.reflectionCamera = new THREE.PerspectiveCamera(32, width / Math.max(1, height), 0.15, 160);

    // Real Three.js 3D PointLight + Subtle Ambient Fill (`THREE.PointLight` + `PCFSoftShadowMap`)
    this.ambientLight = new THREE.AmbientLight(0x9fb0b4, 0.65);
    this.scene.add(this.ambientLight);

    this.cinnabarPointLight = new THREE.PointLight(0xf26430, 3.2, 16.0, 1.6);
    this.cinnabarPointLight.castShadow = true;
    this.cinnabarPointLight.shadow.mapSize.width = 1024;
    this.cinnabarPointLight.shadow.mapSize.height = 1024;
    this.cinnabarPointLight.shadow.bias = -0.0015;
    this.cinnabarPointLight.shadow.camera.near = 0.20;
    this.cinnabarPointLight.shadow.camera.far = 18.0;
    this.scene.add(this.cinnabarPointLight);

    // Materials
    this.cliffRockMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.rockTex, {
      texScale: [1.8, 1.8],
      triplanarWeight: 0.72,
      baseTint: [0.34, 0.39, 0.41],
      inkContrast: 1.22,
      wetSpecular: 0.32,
      rimInkStrength: 0.56,
      warmReceive: 0.85,
      mistFloorFade: 0.65,
    });

    this.bluestoneStepMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.rockTex, {
      texScale: [1.4, 1.4],
      triplanarWeight: 0.48,
      baseTint: [0.43, 0.48, 0.50],
      inkContrast: 1.08,
      wetSpecular: 0.66, // Moist post-rain bluestone tread sheen!
      rimInkStrength: 0.46,
      warmReceive: 0.94,
      mistFloorFade: 0.25,
    });

    this.wupengCanopyMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.bambooWeaveTex, {
      texScale: [2.6, 1.6],
      triplanarWeight: 0.08,
      baseTint: [0.22, 0.25, 0.25],
      inkContrast: 1.18,
      wetSpecular: 0.24,
      rimInkStrength: 0.58,
      warmReceive: 0.92,
      mistFloorFade: 0.10,
      side: THREE.DoubleSide,
    });

    this.boatTimberMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.pineWoodTex, {
      texScale: [2.2, 1.4],
      triplanarWeight: 0.25,
      baseTint: [0.25, 0.28, 0.29],
      inkContrast: 1.15,
      wetSpecular: 0.36,
      rimInkStrength: 0.52,
      warmReceive: 0.88,
      mistFloorFade: 0.30,
      side: THREE.DoubleSide,
    });

    // Pavilion dark pine-soot woodwork calibrated to match 60FPS traveler dark ink (`rgb ~ 34..43`)!
    this.pavilionWoodMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.pineWoodTex, {
      texScale: [1.5, 2.5],
      triplanarWeight: 0.22,
      baseTint: [0.21, 0.24, 0.25],
      inkContrast: 1.12,
      wetSpecular: 0.26,
      rimInkStrength: 0.54,
      warmReceive: 0.72,
      mistFloorFade: 0.12,
    });

    this.pavilionRoofMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.pineWoodTex, {
      texScale: [4.5, 4.5],
      triplanarWeight: 0.15,
      baseTint: [0.23, 0.27, 0.28],
      inkContrast: 1.26,
      wetSpecular: 0.44,
      rimInkStrength: 0.64,
      warmReceive: 0.76,
      mistFloorFade: 0.0,
      side: THREE.DoubleSide,
    });

    this.bambooCulmMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.pineWoodTex, {
      texScale: [1.0, 4.0],
      triplanarWeight: 0.10,
      baseTint: [0.28, 0.33, 0.31],
      inkContrast: 1.05,
      wetSpecular: 0.42,
      rimInkStrength: 0.48,
      warmReceive: 0.95,
      mistFloorFade: 0.10,
    });

    this.lanternSilkMat = createSongInkSurfaceMaterial(this.sharedUniforms, this.textures.bambooWeaveTex, {
      texScale: [1.0, 1.0],
      triplanarWeight: 0.0,
      baseTint: [0.95, 0.36, 0.18],
      emissiveWarm: 0.94,
    });

    this.walkablePickMeshes = [];
    this.pavilionForegroundOccluders = [];
    this.cloudRibbons = [];
    this.distantSparks = [];
    this.footRipples3D = []; // `{ x, y, z, age }`

    this._buildFarMountainAndMistBackdrop();
    this._buildColdRiverWaterMirror();
    this._buildEastBankPierAndStairs();
    this._buildStrandedWupengSkiff();
    this._buildCurvedBambooPoleAndLantern();
    this._buildDynamicBoatShadowBridge();
    this._buildWestIsletAnd3DPavilion();
  }

  // ===========================================================================
  // 1. Ma Yuan Negative-Space Far Mountains, Drifting Cloud-Mist & Fishing Sparks
  // ===========================================================================
  _buildFarMountainAndMistBackdrop() {
    const backdropGroup = new THREE.Group();
    backdropGroup.name = 'FarSongVista';

    const ranges = [
      {
        z: -42.0,
        spanX: 96,
        baseY: -0.2,
        topColor: [0.64, 0.70, 0.72],
        botColor: [0.80, 0.84, 0.84],
        peaks: [
          [-48, 3.2], [-34, 7.6], [-21, 4.4], [-9, 8.8], [4, 3.8], [18, 6.9], [32, 9.4], [48, 4.8],
        ],
      },
      {
        z: -29.5,
        spanX: 82,
        baseY: -0.2,
        topColor: [0.55, 0.62, 0.64],
        botColor: [0.80, 0.84, 0.84],
        peaks: [
          [-41, 4.8], [-27, 2.6], [-15, 6.2], [-3, 2.4], [10, 2.9], [23, 5.8], [35, 3.5], [41, 5.1],
        ],
      },
      {
        z: -19.5,
        spanX: 68,
        baseY: -0.1,
        topColor: [0.46, 0.53, 0.55],
        botColor: [0.79, 0.835, 0.838],
        peaks: [
          [-34, 3.4], [-22, 4.9], [-12, 1.8], [-2, 0.9], [9, 1.1], [20, 4.2], [34, 2.8],
        ],
      },
    ];

    const evalRidge = (x, pts) => {
      if (x <= pts[0][0]) return pts[0][1];
      const last = pts[pts.length - 1];
      if (x >= last[0]) return last[1];
      for (let i = 0; i < pts.length - 1; i++) {
        if (x >= pts[i][0] && x <= pts[i + 1][0]) {
          const t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
          const st = t * t * (3 - 2 * t);
          return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * st;
        }
      }
      return last[1];
    };

    for (const r of ranges) {
      const cols = 72;
      const positions = [];
      const colors = [];
      const indices = [];
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const x = (u - 0.5) * r.spanX;
        const h =
          evalRidge(x, r.peaks) +
          Math.sin(x * 0.45) * 0.28 +
          Math.cos(x * 1.15) * 0.12;
        positions.push(x, r.baseY, r.z);
        colors.push(r.botColor[0], r.botColor[1], r.botColor[2]);
        positions.push(x, Math.max(0.2, h), r.z);
        colors.push(r.topColor[0], r.topColor[1], r.topColor[2]);
      }
      for (let i = 0; i < cols; i++) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1);
        indices.push(b + 1, b + 2, b + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        depthWrite: true,
      });
      backdropGroup.add(new THREE.Mesh(geo, mat));
    }

    // Soft Silk Cloud-Mist Veils (`缓慢流淌云岚`)
    const cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = 256;
    cloudCanvas.height = 64;
    const cCtx = cloudCanvas.getContext('2d');
    const cg = cCtx.createRadialGradient(128, 32, 6, 128, 32, 120);
    cg.addColorStop(0.0, 'rgba(232, 238, 237, 0.52)');
    cg.addColorStop(0.55, 'rgba(222, 230, 230, 0.24)');
    cg.addColorStop(1.0, 'rgba(208, 218, 218, 0.0)');
    cCtx.fillStyle = cg;
    cCtx.fillRect(0, 0, 256, 64);
    const cloudTex = new THREE.CanvasTexture(cloudCanvas);

    const cloudSpecs = [
      { x: -16.0, y: 2.2, z: -21.0, w: 22.0, h: 2.4, speed: 0.16 },
      { x: 6.5, y: 2.8, z: -26.0, w: 26.0, h: 2.8, speed: -0.12 },
      { x: -4.0, y: 1.5, z: -15.5, w: 18.0, h: 1.8, speed: 0.11 },
      { x: 19.0, y: 3.4, z: -32.0, w: 28.0, h: 3.1, speed: 0.14 },
    ];
    for (const cs of cloudSpecs) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(cs.w, cs.h),
        new THREE.MeshBasicMaterial({
          map: cloudTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.72,
        })
      );
      m.position.set(cs.x, cs.y, cs.z);
      m.renderOrder = 2;
      backdropGroup.add(m);
      this.cloudRibbons.push({ mesh: m, baseX: cs.x, speed: cs.speed });
    }

    // Tiny Distant Misty Skiff Silhouettes + Warm Fishing-Boat Sparks (`远岸孤舟微弱渔火`)
    const sparkSpecs = [
      { x: -11.6, y: 0.11, z: -18.5, phase: 0.4 },
      { x: 3.4, y: 0.10, z: -22.4, phase: 2.1 },
    ];
    const distantBoatMat = new THREE.MeshBasicMaterial({ color: 0x616f73, transparent: true, opacity: 0.62 });
    for (const sp of sparkSpecs) {
      const skiffSil = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 0.26), distantBoatMat);
      skiffSil.position.set(sp.x + 0.22, sp.y - 0.04, sp.z);
      backdropGroup.add(skiffSil);

      const hoodSil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.46, 8, 1, false, 0, Math.PI), distantBoatMat);
      hoodSil.rotation.z = Math.PI * 0.5;
      hoodSil.rotation.y = Math.PI * 0.5;
      hoodSil.position.set(sp.x + 0.26, sp.y + 0.02, sp.z);
      backdropGroup.add(hoodSil);

      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xea8b4e, transparent: true, opacity: 0.85 })
      );
      dot.position.set(sp.x, sp.y + 0.05, sp.z + 0.05);
      backdropGroup.add(dot);
      this.distantSparks.push({ mesh: dot, phase: sp.phase });
    }

    this.scene.add(backdropGroup);
  }

  // ===========================================================================
  // 2. Cold River Planar Reflection Water Plane (`寒江镜面真水波倒影`)
  // ===========================================================================
  _buildColdRiverWaterMirror() {
    this.waterMaterial = createColdRiverWaterMaterial(
      this.sharedUniforms,
      this.reflectionRenderTarget.texture
    );
    const waterGeo = new THREE.PlaneGeometry(116, 96, 1, 1);
    waterGeo.rotateX(-Math.PI * 0.5);
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMaterial);
    this.waterMesh.position.set(0, HANJIANG_3D_CONFIG.waterLevelY, -10.0);
    this.waterMesh.name = 'ColdRiverWaterPlane';
    this.scene.add(this.waterMesh);

    // Invisible broad ground pick plane at y = 0.40m for tap-to-walk convenience across the river
    const pickGeo = new THREE.PlaneGeometry(36, 14);
    pickGeo.rotateX(-Math.PI * 0.5);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    this.groundPickPlane = new THREE.Mesh(pickGeo, pickMat);
    this.groundPickPlane.position.set(1.5, 0.42, 0.2);
    this.scene.add(this.groundPickPlane);
    this.walkablePickMeshes.push(this.groundPickPlane);
  }

  // ===========================================================================
  // 3. East Bank Cliff, 12 Bluestone Steps, Mooring Stake & Autumn Reeds
  // ===========================================================================
  _buildEastBankPierAndStairs() {
    const eastGroup = new THREE.Group();
    eastGroup.name = 'EastBankFerryPier';

    // Sculpted Song-dynasty axe-cut cliff masses & shore rock spit (`东岸山石与石矶`)
    const rockSpecs = [
      { x: 14.2, y: 2.3, z: -0.9, rx: 3.2, ry: 3.6, rz: 2.8, seed: 11 },
      { x: 11.8, y: 1.4, z: -1.4, rx: 2.7, ry: 2.5, rz: 2.2, seed: 19 },
      { x: 9.2, y: 0.9, z: -1.2, rx: 2.5, ry: 1.8, rz: 2.0, seed: 27 },
      { x: 6.7, y: 0.35, z: -0.9, rx: 2.4, ry: 1.1, rz: 1.9, seed: 35 },
      { x: 5.0, y: 0.10, z: -0.2, rx: 1.65, ry: 0.58, rz: 1.35, seed: 43 },
      { x: 13.4, y: 1.2, z: 2.2, rx: 2.6, ry: 2.1, rz: 1.8, seed: 51 },
      { x: 10.2, y: 0.65, z: 1.95, rx: 2.2, ry: 1.35, rz: 1.5, seed: 59 },
      { x: 7.4, y: 0.28, z: 1.85, rx: 1.95, ry: 0.85, rz: 1.55, seed: 67 },
    ];
    for (const rs of rockSpecs) {
      const m = new THREE.Mesh(
        createAxeCutRockGeometry(rs.rx, rs.ry, rs.rz, rs.seed, 2),
        this.cliffRockMat
      );
      m.position.set(rs.x, rs.y, rs.z);
      m.castShadow = true;
      m.receiveShadow = true;
      eastGroup.add(m);
      this.walkablePickMeshes.push(m);
    }

    // Continuous Stone Ramp Spine under the 14 Chiseled Bluestone Steps so steps sit embedded in living cliff stone!
    const rampCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(12.3, 2.30, 0.94),
      new THREE.Vector3(9.65, 1.48, 0.58),
      new THREE.Vector3(7.15, 0.52, 0.16),
      new THREE.Vector3(5.10, 0.20, 0.00),
    ]);
    const rampBed = new THREE.Mesh(
      new THREE.TubeGeometry(rampCurve, 20, 0.56, 6, false),
      this.cliffRockMat
    );
    rampBed.scale.set(1.0, 0.65, 1.15);
    rampBed.receiveShadow = true;
    eastGroup.add(rampBed);

    // 14 Chiseled 3D Bluestone Steps & Pier Slabs following `HANJIANG_PATH` East Bank descent!
    const dummyProj = compute3DBoatCanopyProjection({ x: 5.3, y: 2.8, z: 2.18 }, false, 0);
    const stairCount = 14;
    for (let i = 0; i <= stairCount; i++) {
      const s = (i / stairCount) * 8.55;
      const pt = sampleHanjiangPath3D(s, dummyProj);
      const isPierSlab = pt.x <= 6.25;
      const slabW = isPierSlab ? 1.15 : 0.86;
      const slabD = isPierSlab ? 1.48 : 1.16;
      const slabH = 0.26;
      const stepGeo = new THREE.BoxGeometry(slabW, slabH, slabD);
      const stepMesh = new THREE.Mesh(stepGeo, this.bluestoneStepMat);
      stepMesh.position.set(pt.x, pt.y - slabH * 0.5, pt.z);
      stepMesh.rotation.y = (seededVal(i * 13 + 3) - 0.5) * 0.06;
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      eastGroup.add(stepMesh);
      this.walkablePickMeshes.push(stepMesh);
    }

    // Broad Pier Capstone at East Brink (`x = 4.10..5.65, y = 0.40`)
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.42, 1.56), this.bluestoneStepMat);
    pierDeck.position.set(4.86, 0.19, 0.0);
    pierDeck.receiveShadow = true;
    eastGroup.add(pierDeck);
    this.walkablePickMeshes.push(pierDeck);

    // Aged Wooden Mooring Post (`系船旧木桩`) + Slack Hemp Mooring Line to the Wupeng Skiff
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.86, 9), this.boatTimberMat);
    post.position.set(4.88, 0.54, 0.72);
    post.rotation.set(0.08, 0.2, -0.06);
    post.castShadow = true;
    eastGroup.add(post);

    const ropeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(4.88, 0.72, 0.72),
      new THREE.Vector3(4.98, 0.46, 0.98),
      new THREE.Vector3(5.22, 0.48, 1.24),
    ]);
    const ropeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(ropeCurve, 12, 0.016, 6, false),
      this.boatTimberMat
    );
    eastGroup.add(ropeMesh);

    // Swaying Dry Autumn Reeds (`东岸枯芦`)
    this.reedMat = createBotanicalSwayMaterial(this.sharedUniforms, {
      rootColor: [0.16, 0.19, 0.20],
      tipColor: [0.34, 0.38, 0.37],
      windAmp: 0.10,
      opacity: 0.95,
    });
    const eastReedsA = new THREE.Mesh(createReedClusterGeometry(28, 0.85, 0.75, 1.35, 101), this.reedMat);
    eastReedsA.position.set(6.05, 0.12, 2.25);
    eastGroup.add(eastReedsA);

    const eastReedsB = new THREE.Mesh(createReedClusterGeometry(22, 0.72, 0.65, 1.18, 202), this.reedMat);
    eastReedsB.position.set(5.45, 0.08, -1.25);
    eastGroup.add(eastReedsB);

    this.scene.add(eastGroup);
  }

  // ===========================================================================
  // 4. Natural Stranded Weathered Bamboo-Hooded Wupeng Skiff (`半搁浅破旧竹编乌篷小舟`)
  //    (ZERO miniature stone arch! Half-sunk on jagged shoal rocks, visibly unseaworthy!)
  // ===========================================================================
  _buildStrandedWupengSkiff() {
    const boatCfg = HANJIANG_3D_CONFIG.wupengBoat;
    const skiffGroup = new THREE.Group();
    skiffGroup.name = 'StrandedWupengSkiff';

    // 4A. Jagged East Shoal Rocks Half-Burying the Boat Hull (`滩石半掩船底，彻底杜绝坐船冲突`)
    const shoalRocks = [
      { x: 4.95, y: 0.10, z: 1.48, rx: 0.68, ry: 0.36, rz: 0.55, seed: 71 },
      { x: 3.72, y: 0.08, z: 1.16, rx: 0.58, ry: 0.34, rz: 0.46, seed: 77 },
      { x: 2.55, y: 0.06, z: 1.54, rx: 0.54, ry: 0.30, rz: 0.48, seed: 83 },
      { x: 3.25, y: 0.14, z: 1.62, rx: 0.44, ry: 0.38, rz: 0.36, seed: 89 }, // Wedged right into the broken starboard plank!
      { x: 5.55, y: 0.16, z: 1.25, rx: 0.62, ry: 0.40, rz: 0.52, seed: 95 },
    ];
    for (const sr of shoalRocks) {
      const rm = new THREE.Mesh(
        createAxeCutRockGeometry(sr.rx, sr.ry, sr.rz, sr.seed, 0),
        this.cliffRockMat
      );
      rm.position.set(sr.x, sr.y, sr.z);
      rm.castShadow = true;
      rm.receiveShadow = true;
      skiffGroup.add(rm);
    }

    // 4B. Parametric Traditional Pointed-Bow Wooden Skiff Hull (`沧桑木质船身 + 船帮破损裂口`)
    const lenSegs = 28;
    const crossSegs = 10;
    const hullPos = [];
    const hullUv = [];
    const hullIdx = [];

    for (let i = 0; i <= lenSegs; i++) {
      const t = i / lenSegs; // 0 = East stern (5.78m) -> 1 = West upturned bow (1.48m)
      const x = boatCfg.hullSternX + (boatCfg.hullBowX - boatCfg.hullSternX) * t;
      const zCenter = boatCfg.canopyCenterZ + (t - 0.5) * 0.11;

      // Traditional Jiangnan skiff beam profile: tapered bow & slightly squared stern
      const widthEnv = Math.pow(Math.sin(Math.PI * clamp(t * 0.92 + 0.05, 0.02, 0.98)), 0.68);
      const halfBeam = 0.61 * widthEnv;
      const sheerLift = Math.pow(Math.abs(t - 0.46) * 2.0, 2.2) * 0.24 + t * 0.11; // Upturned bow (`翘首`)
      const keelY = 0.07 + sheerLift * 0.55;
      const gunwaleY = 0.52 + sheerLift;

      for (let j = 0; j <= crossSegs; j++) {
        const s = (j / crossSegs) * 2 - 1; // -1 (north port gunwale) -> +1 (south starboard gunwale)
        // Flat-bottomed bilge chine cross-section
        const flatBot = Math.pow(Math.abs(s), 1.85);
        let localY = keelY + (gunwaleY - keelY) * flatBot;
        let localZ = s * halfBeam;

        // Visibly stove-in / broken starboard gunwale gap (`t ∈ [0.52..0.68], s > 0.55`) wedged on shoal rock!
        if (t > 0.52 && t < 0.68 && s > 0.55) {
          const dent = Math.sin(((t - 0.52) / 0.16) * Math.PI) * ((s - 0.55) / 0.45);
          localY -= dent * 0.22;
          localZ -= dent * 0.11;
        }

        // Apply stranded roll (`~10.6°`) around boat longitudinal axis
        const cosR = Math.cos(boatCfg.hullRollRad);
        const sinR = Math.sin(boatCfg.hullRollRad);
        const cy = 0.32;
        const ry = cy + (localY - cy) * cosR - localZ * sinR;
        const rz = zCenter + (localY - cy) * sinR + localZ * cosR;

        hullPos.push(x, ry, rz);
        hullUv.push(t * 2.0, j / crossSegs);
      }
    }
    const stride = crossSegs + 1;
    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < crossSegs; j++) {
        const a = i * stride + j;
        const b = a + stride;
        hullIdx.push(a, b, a + 1);
        hullIdx.push(a + 1, b, b + 1);
      }
    }
    const hullGeo = new THREE.BufferGeometry();
    hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3));
    hullGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hullUv, 2));
    hullGeo.setIndex(hullIdx);
    hullGeo.computeVertexNormals();

    const hullMesh = new THREE.Mesh(hullGeo, this.boatTimberMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    skiffGroup.add(hullMesh);

    // Interior wooden cross-thwarts (`船舱旧木坐板`) & broken bamboo punting oar (`残篙断楫`)
    for (const tx of [5.28, 2.02]) {
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.78), this.boatTimberMat);
      thwart.position.set(tx, 0.48, boatCfg.canopyCenterZ);
      thwart.rotation.x = boatCfg.hullRollRad;
      skiffGroup.add(thwart);
    }
    const brokenOar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.15, 7), this.bambooCulmMat);
    brokenOar.position.set(4.85, 0.54, 1.56);
    brokenOar.rotation.set(0.24, 0.35, 1.38);
    brokenOar.castShadow = true;
    skiffGroup.add(brokenOar);

    // 4C. Exact 3D Woven-Bamboo Arched Canopy (`竹编乌篷圆弧顶盖`, matching `sampleWupengCanopySpine3D(u)` 1:1!)
    const cSegU = 32;
    const cSegV = 14;
    const canPos = [];
    const canUv = [];
    const canIdx = [];

    for (let iu = 0; iu <= cSegU; iu++) {
      const u = iu / cSegU;
      const spine = sampleWupengCanopySpine3D(u);
      const archRise = Math.max(0.14, spine.y - spine.baseY + 0.06);
      const halfW = boatCfg.canopyHalfWidthZ * (0.94 + 0.06 * Math.sin(Math.PI * u));

      // Subtle weathered frayed bamboo edge on East-South corner
      const fray = u < 0.12 ? Math.sin(u * 65.0) * 0.025 : 0.0;

      for (let iv = 0; iv <= cSegV; iv++) {
        const phi = (iv / cSegV) * Math.PI; // 0 (north gunwale) -> PI/2 (crown `spine.y`) -> PI (south gunwale)
        const localZ = -Math.cos(phi) * halfW;
        const localArchY = spine.baseY + Math.sin(phi) * archRise;

        // Slight roll continuity at canopy skirts while keeping top crown aligned with `spine.y`!
        const skirtWeight = Math.abs(Math.cos(phi));
        const wy = localArchY - Math.cos(phi) * 0.05 * skirtWeight;
        const wz = spine.z + localZ;

        canPos.push(spine.x + fray * skirtWeight, wy, wz);
        canUv.push(u, iv / cSegV);
      }
    }
    const cStride = cSegV + 1;
    for (let iu = 0; iu < cSegU; iu++) {
      for (let iv = 0; iv < cSegV; iv++) {
        const a = iu * cStride + iv;
        const b = a + cStride;
        canIdx.push(a, a + 1, b);
        canIdx.push(a + 1, b + 1, b);
      }
    }
    const canopyGeo = new THREE.BufferGeometry();
    canopyGeo.setAttribute('position', new THREE.Float32BufferAttribute(canPos, 3));
    canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(canUv, 2));
    canopyGeo.setIndex(canIdx);
    canopyGeo.computeVertexNormals();

    this.wupengCanopyMesh = new THREE.Mesh(canopyGeo, this.wupengCanopyMat);
    this.wupengCanopyMesh.castShadow = true;
    this.wupengCanopyMesh.receiveShadow = true;
    skiffGroup.add(this.wupengCanopyMesh);

    // 7 Sculpted 3D Curved Bamboo Arch Ribs (`七道立体乌篷竹篾拱骨`)
    for (let r = 0; r < 7; r++) {
      const u = r / 6;
      const sp = sampleWupengCanopySpine3D(u);
      const archRise = Math.max(0.14, sp.y - sp.baseY + 0.075);
      const ribPts = [];
      for (let k = 0; k <= 12; k++) {
        const phi = (k / 12) * Math.PI;
        ribPts.push(
          new THREE.Vector3(
            sp.x,
            sp.baseY + Math.sin(phi) * archRise,
            sp.z - Math.cos(phi) * (boatCfg.canopyHalfWidthZ + 0.014)
          )
        );
      }
      const ribCurve = new THREE.CatmullRomCurve3(ribPts);
      const ribMesh = new THREE.Mesh(
        new THREE.TubeGeometry(ribCurve, 14, 0.018, 6, false),
        this.bambooCulmMat
      );
      ribMesh.castShadow = true;
      skiffGroup.add(ribMesh);
    }

    this.scene.add(skiffGroup);
  }

  // ===========================================================================
  // 5. Curved Bamboo Lantern Pole (`古朴弯竹挑灯竿`) & 3D Hanging Cinnabar Lantern
  // ===========================================================================
  _buildCurvedBambooPoleAndLantern() {
    const poleCfg = HANJIANG_3D_CONFIG.bambooPole;
    const poleGroup = new THREE.Group();
    poleGroup.name = 'CurvedBambooLanternPole';

    // Chiseled stone socket anchoring the bamboo pole root
    const socket = new THREE.Mesh(createAxeCutRockGeometry(0.42, 0.34, 0.42, 121, 0), this.cliffRockMat);
    socket.position.set(poleCfg.baseRoot.x, poleCfg.baseRoot.y - 0.12, poleCfg.baseRoot.z);
    poleGroup.add(socket);

    // Main Structural Curved Bamboo Culm rising from `baseRoot` up to the high tip `poleT = 0`
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(poleCfg.baseRoot.x, poleCfg.baseRoot.y - 0.05, poleCfg.baseRoot.z),
      new THREE.Vector3(6.38, 1.55, 2.24),
      new THREE.Vector3(5.85, 2.58, 2.21),
      new THREE.Vector3(5.30, 3.05, 2.18),
    ]);
    const stemMesh = new THREE.Mesh(
      new THREE.TubeGeometry(stemCurve, 24, 0.042, 8, false),
      this.bambooCulmMat
    );
    stemMesh.castShadow = true;
    poleGroup.add(stemMesh);

    // Bamboo Nodal Rings (`立体竹节环`) along the main bamboo stem
    for (let n = 1; n <= 7; n++) {
      const pt = stemCurve.getPoint(n / 8);
      const tan = stemCurve.getTangent(n / 8);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.010, 6, 12), this.pavilionWoodMat);
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      poleGroup.add(ring);
    }

    // Flexible Slotted Bamboo Sliding Arc Rail (`弧形挑灯导轨`, exact `sampleBambooPoleRail3D(0..1)`!)
    const railPts = [];
    for (let i = 0; i <= 24; i++) {
      const p = sampleBambooPoleRail3D(i / 24);
      railPts.push(new THREE.Vector3(p.x, p.y + 0.18, p.z));
    }
    // Tie lower end of curved bamboo rail cleanly back to a short bamboo brace near the shoal rock
    railPts.push(new THREE.Vector3(5.78, 0.62, 2.12));
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    const railMesh = new THREE.Mesh(
      new THREE.TubeGeometry(railCurve, 28, 0.021, 7, false),
      this.bambooCulmMat
    );
    railMesh.castShadow = true;
    poleGroup.add(railMesh);

    // Subtle Cinnabar Silk Hook Marker at `poleT = 0` (pulses softly before lantern is hung!)
    const hookPt = sampleBambooPoleRail3D(0.0);
    this.hookHintRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.016, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xd9482b, transparent: true, opacity: 0.78 })
    );
    this.hookHintRing.position.set(hookPt.x, hookPt.y + 0.06, hookPt.z);
    poleGroup.add(this.hookHintRing);

    // Sweet-spot subtle silk knot marker near `poleT = 0.98` beside the Wupeng hood
    const sweetPt = sampleBambooPoleRail3D(poleCfg.sweetSpotSnapT);
    this.sweetKnotRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.065, 0.011, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0xc83e26, transparent: true, opacity: 0.45 })
    );
    this.sweetKnotRing.position.set(sweetPt.x, sweetPt.y + 0.17, sweetPt.z);
    poleGroup.add(this.sweetKnotRing);

    // 3D Hanging Hexagonal Cinnabar Palace Lantern (`挂上竹挑后的真 3D 朱砂宫灯`)
    const builtLantern = build3DCinnabarLanternGroup(this.pavilionWoodMat, this.lanternSilkMat);
    this.poleLanternGroup = builtLantern.group;
    this.poleLanternFlameOffsetY = builtLantern.flameOffsetLocalY;
    this.poleLanternHalo = builtLantern.haloSprite;
    this.poleLanternGroup.visible = false;
    poleGroup.add(this.poleLanternGroup);

    this.scene.add(poleGroup);
  }

  // ===========================================================================
  // 6. Real-Time 3D Ray-Projected Boat-Canopy Shadow Bridge (`一篷化虹桥`)
  // ===========================================================================
  _buildDynamicBoatShadowBridge() {
    const segs = 48; // Matches `mistSamples` count in `compute3DBoatCanopyProjection`!
    this.bridgeSegs = segs;

    // Part A: 3D Walkable Ink-Arch Ribbon Deck (`segs` x `4` cross-strips)
    // Part B: Vertical Cold-River Night-Mist Shadow Veil (`segs` x `3` vertical strips)
    const deckCols = 5;
    const curtainRows = 4;
    const deckVerts = (segs + 1) * deckCols;
    const curtainVerts = (segs + 1) * curtainRows;
    const totalVerts = deckVerts + curtainVerts;

    this.bridgePositions = new Float32Array(totalVerts * 3);
    this.bridgeUvs = new Float32Array(totalVerts * 2);
    this.bridgeMetas = new Float32Array(totalVerts * 3);

    const indices = [];
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < deckCols - 1; j++) {
        const a = i * deckCols + j;
        const b = a + deckCols;
        indices.push(a, b, a + 1);
        indices.push(a + 1, b, b + 1);
      }
    }
    const cBase = deckVerts;
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < curtainRows - 1; j++) {
        const a = cBase + i * curtainRows + j;
        const b = a + curtainRows;
        indices.push(a, b, a + 1);
        indices.push(a + 1, b, b + 1);
      }
    }

    this.bridgeGeo = new THREE.BufferGeometry();
    this.bridgePosAttr = new THREE.BufferAttribute(this.bridgePositions, 3);
    this.bridgePosAttr.setUsage(THREE.DynamicDrawUsage);
    this.bridgeUvAttr = new THREE.BufferAttribute(this.bridgeUvs, 2);
    this.bridgeMetaAttr = new THREE.BufferAttribute(this.bridgeMetas, 3);

    this.bridgeGeo.setAttribute('position', this.bridgePosAttr);
    this.bridgeGeo.setAttribute('uv', this.bridgeUvAttr);
    this.bridgeGeo.setAttribute('a_bridgeMeta', this.bridgeMetaAttr);
    this.bridgeGeo.setIndex(indices);

    this.bridgeMat = createBoatShadowBridgeMaterial(this.sharedUniforms, this.textures.bambooWeaveTex);
    this.bridgeMesh = new THREE.Mesh(this.bridgeGeo, this.bridgeMat);
    this.bridgeMesh.name = 'BoatCanopyShadowBridge3D';
    this.bridgeMesh.frustumCulled = false;
    this.bridgeMesh.renderOrder = 6;
    this.bridgeMesh.visible = false;
    this.scene.add(this.bridgeMesh);
    this.walkablePickMeshes.push(this.bridgeMesh);
  }

  _updateBridgeGeometryFromProjection(projection) {
    const samples = projection.mistSamples;
    const showMistArch =
      projection.lanternHungOnPole &&
      projection.shadowMode === 'mist_arch' &&
      samples.length >= 2;

    // Smooth opacity ramp as lantern descends below canopy crown (`poleT: 0.25 -> 0.72`)
    const archOpacity = showMistArch ? smoothstep(0.22, 0.68, projection.poleT) : 0.0;
    this.bridgeMat.uniforms.u_bridgeOpacity.value = archOpacity;
    this.bridgeMesh.visible = archOpacity > 0.01;

    // Update high-lantern East-shallows water shadow puddle (`灯远时浅滩乌篷短影`)
    if (projection.lanternHungOnPole && projection.waterSamples.length >= 2) {
      let minX = Infinity;
      let maxX = -Infinity;
      let sumZ = 0;
      for (const ws of projection.waterSamples) {
        minX = Math.min(minX, ws.x);
        maxX = Math.max(maxX, ws.x);
        sumZ += ws.z;
      }
      const cz = sumZ / projection.waterSamples.length;
      const puddleWeight = 1.0 - smoothstep(0.32, 0.72, projection.poleT);
      this.waterMaterial.uniforms.u_waterShadowActive.value = puddleWeight;
      this.waterMaterial.uniforms.u_waterShadowBounds.value.set(minX, maxX, cz, 0.64);
    } else {
      this.waterMaterial.uniforms.u_waterShadowActive.value = 0.0;
    }

    if (!this.bridgeMesh.visible) return;

    const segs = this.bridgeSegs;
    const deckCols = 5;
    const curtainRows = 4;
    const halfWidthZ = 0.44;
    const deckVerts = (segs + 1) * deckCols;

    for (let i = 0; i <= segs; i++) {
      const sIdx = Math.min(samples.length - 1, Math.round((i / segs) * (samples.length - 1)));
      const ms = samples[sIdx];
      // Use exact walkable bridge curve inside `[westBrinkX, eastBrinkX]` and smooth outer wash beyond
      const clampedInSpan =
        ms.x <= HANJIANG_3D_CONFIG.eastBrinkX && ms.x >= HANJIANG_3D_CONFIG.westBrinkX;
      const topY = clampedInSpan ? projection.sampleBridge3DAtX(ms.x).y : ms.y;
      const nearToFarT = clamp(
        (HANJIANG_3D_CONFIG.eastBrinkX - ms.x) /
          (HANJIANG_3D_CONFIG.eastBrinkX - HANJIANG_3D_CONFIG.westBrinkX),
        0,
        1
      );

      // 1. 3D Walkable Ink-Arch Ribbon Deck (`z ∈ [-0.44, +0.44]`)
      for (let j = 0; j < deckCols; j++) {
        const crossV = (j / (deckCols - 1)) * 2 - 1; // -1 .. +1
        const crownDrop = (crossV * crossV) * 0.035;
        const wz = crossV * (halfWidthZ + nearToFarT * 0.10);
        const wy = topY - crownDrop;

        const vIdx = i * deckCols + j;
        this.bridgePositions[vIdx * 3] = ms.x;
        this.bridgePositions[vIdx * 3 + 1] = wy;
        this.bridgePositions[vIdx * 3 + 2] = wz;
        this.bridgeUvs[vIdx * 2] = nearToFarT;
        this.bridgeUvs[vIdx * 2 + 1] = j / (deckCols - 1);
        this.bridgeMetas[vIdx * 3] = nearToFarT;
        this.bridgeMetas[vIdx * 3 + 1] = crossV;
        this.bridgeMetas[vIdx * 3 + 2] = 0.0; // deck role
      }

      // 2. Vertical Cold-River Night-Mist Shadow Veil (`寒江夜雾水幕承影`)
      const dropDepth = Math.max(0.32, Math.min(1.38, topY - 0.04));
      for (let j = 0; j < curtainRows; j++) {
        const dropT = j / (curtainRows - 1); // 0 at arch spine -> 1 down into river mist
        const wy = topY - dropDepth * dropT;
        const vIdx = deckVerts + i * curtainRows + j;
        this.bridgePositions[vIdx * 3] = ms.x;
        this.bridgePositions[vIdx * 3 + 1] = wy;
        this.bridgePositions[vIdx * 3 + 2] = 0.0;
        this.bridgeUvs[vIdx * 2] = nearToFarT;
        this.bridgeUvs[vIdx * 2 + 1] = dropT;
        this.bridgeMetas[vIdx * 3] = nearToFarT;
        this.bridgeMetas[vIdx * 3 + 1] = dropT;
        this.bridgeMetas[vIdx * 3 + 2] = 1.0; // mist curtain role
      }
    }

    this.bridgePosAttr.needsUpdate = true;
    this.bridgeUvAttr.needsUpdate = true;
    this.bridgeMetaAttr.needsUpdate = true;
    this.bridgeGeo.computeBoundingSphere();
  }

  // ===========================================================================
  // 7. West Bank Rocky Islet, True 3D 3/4-Oblique Four-Pillar Flying-Eave Pavilion & Willow
  // ===========================================================================
  _buildWestIsletAnd3DPavilion() {
    const westGroup = new THREE.Group();
    westGroup.name = 'WestIsletAnd3DPavilion';

    // 7A. Sculpted West River Islet Rocks (`西岸江心孤礁`)
    const isletRocks = [
      { x: -6.55, y: 0.22, z: 0.0, rx: 2.35, ry: 0.72, rz: 2.15, seed: 131 },
      { x: -5.05, y: 0.16, z: 0.05, rx: 1.15, ry: 0.56, rz: 1.25, seed: 137 },
      { x: -8.15, y: 0.36, z: -0.65, rx: 1.85, ry: 1.05, rz: 1.75, seed: 143 },
      { x: -7.75, y: 0.24, z: 1.45, rx: 1.45, ry: 0.75, rz: 1.35, seed: 149 },
      { x: -5.65, y: 0.08, z: -1.45, rx: 1.25, ry: 0.48, rz: 1.10, seed: 157 },
    ];
    for (const ir of isletRocks) {
      const m = new THREE.Mesh(
        createAxeCutRockGeometry(ir.rx, ir.ry, ir.rz, ir.seed, 1),
        this.cliffRockMat
      );
      m.position.set(ir.x, ir.y, ir.z);
      m.castShadow = true;
      m.receiveShadow = true;
      westGroup.add(m);
      this.walkablePickMeshes.push(m);
    }

    // 3 Ascending Bluestone Landing Steps from `W_brink (-4.60, 0.62, 0)` onto Pavilion Plinth (`y = 0.84`)
    const westSteps = [
      { x: -4.62, y: 0.49, w: 0.76, h: 0.26, d: 1.22 },
      { x: -5.12, y: 0.60, w: 0.76, h: 0.28, d: 1.26 },
      { x: -5.56, y: 0.70, w: 0.72, h: 0.28, d: 1.28 },
    ];
    for (const st of westSteps) {
      const sm = new THREE.Mesh(new THREE.BoxGeometry(st.w, st.h, st.d), this.bluestoneStepMat);
      sm.position.set(st.x, st.y, 0.0);
      sm.receiveShadow = true;
      westGroup.add(sm);
      this.walkablePickMeshes.push(sm);
    }

    // 7B. True 3D Song-Dynasty Four-Pillar Flying-Eave Pavilion (`36°` Classical Oblique Orientation!)
    //     Center `(-6.50, 0.84, 0.0)`, rotated `36°` around Y so:
    //      - Southeast bay (facing East bridge arrival `z = 0`) is the wide-open entrance!
    //      - South-Foreground Corner Pillar stands at `(-6.36, y, +1.36)` + front *Meirenkao* balustrade,
    //        providing genuine 3D hardware depth-buffer occlusion of the traveler at `(-6.58, 0.84, 0.0)`
    //        in BOTH `autumn_iso` AND `summer_25d` (`斜俯旋镜亦零穿帮`)!
    const pavCenter = new THREE.Vector3(-6.50, 0.84, 0.0);
    const pavRotY = 0.61; // ~35 deg classical Song-painting oblique pavilion angle
    const pavGroup = new THREE.Group();
    pavGroup.position.copy(pavCenter);
    pavGroup.rotation.y = pavRotY;
    pavGroup.name = 'True3DFlyingEavePavilion';

    // Octagonal / Square Bluestone Plinth (`青石台基`)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.34, 2.36), this.bluestoneStepMat);
    plinth.position.set(0, -0.17, 0);
    plinth.receiveShadow = true;
    pavGroup.add(plinth);
    this.walkablePickMeshes.push(plinth);

    // 4 Real 3D Cylindrical Wooden Columns (`四根真实立体木柱`, local `(±1.00, y, ±1.00)`)
    // Verify world coords at `rotY = 0.61 rad` (`cos = 0.8196, sin = 0.5729`):
    //  - Corner (+1, +1) [South-Foreground Pillar!]:
    //    `worldX = -6.50 + (1.00*0.8196 + 1.00*0.5729)`? Wait: in Three.js `rotation.y = θ`:
    //    `worldX = cx + lx * cos(θ) + lz * sin(θ)`, `worldZ = cz - lx * sin(θ) + lz * cos(θ)`!
    //    Let's check `(-0.52, +1.28)` vs `(-1, +1)`:
    //    For `(-1.00, +1.00)` with `θ = +0.66 rad` (`cos = 0.790, sin = 0.613`):
    //      `dx = -1*0.790 + 1*0.613 = -0.177` -> `worldX = -6.50 - 0.177 = -6.677`? Wait: we want `worldX ≈ -6.38, worldZ ≈ +1.36`!
    //      Let's solve `dx = +0.12, dz = +1.40`:
    //      `lx * cos(θ) + lz * sin(θ) = +0.12`, `-lx * sin(θ) + lz * cos(θ) = +1.40` (radius `1.405` = `0.994 * sqrt(2)`):
    //      At `lx = +0.994, lz = +0.994`:
    //      `dx = 0.994 * (cos θ + sin θ) = +0.12` -> `cos θ + sin θ = 0.12` -> let's test `lx = -0.994, lz = +0.994` with `θ = +0.86 rad` (`49.3°`, `cos = 0.652, sin = 0.758`):
    //      - Corner `(-1, +1)` [South-Foreground Pillar!]:
    //        `dx = -0.652 + 0.758 = +0.106` -> **`worldX = -6.39 m`**!
    //        `dz = +0.758 + 0.652 = +1.410` -> **`worldZ = +1.41 m`**!!
    //      - Corner `(+1, +1)` [East-Entrance Right Pillar]:
    //        `dx = +0.652 + 0.758 = +1.410` -> `worldX = -5.09 m`, `dz = -0.758 + 0.652 = -0.106` -> `worldZ = -0.11 m`?
    //        Wait: then the entrance bay between `(-1, +1)` `(-6.39, +1.41)` and `(+1, +1)` `(-5.09, -0.11)` faces **Southeast (`+X, +Z`)**, AND wait: what about `z = 0, x = -5.5`?
    //        At `x = -5.50, z = 0.00` (`dx = +1.00, dz = 0.00`):
    //        Local `lx = dx * cos(0.86) - dz * sin(0.86) = +0.652`, `lz = dx * sin(0.86) + dz * cos(0.86) = +0.758`!
    //        Both `|lx| < 0.99` and `|lz| < 0.99` — so the traveler walking straight West along `z = 0` (`x: -4.60 -> -6.58`) enters **right through the open `(+X, +Z)` entrance bay** (`lx ∈ [-1..+1], lz = +1` has NO railing!) without touching a single pillar!
    pavGroup.rotation.y = 0.86;

    const pillarH = 2.24;
    const halfSpan = 1.00;
    const corners = [
      { lx: -halfSpan, lz: +halfSpan, isFrontOccluder: true },  // South-Foreground Pillar (`world: x=-6.39, z=+1.41`)!
      { lx: +halfSpan, lz: +halfSpan, isFrontOccluder: false }, // East Entrance Pillar (`world: x=-5.09, z=-0.11`)
      { lx: -halfSpan, lz: -halfSpan, isFrontOccluder: true },  // West-Southwest Pillar (`world: x=-7.91, z=+0.11`)
      { lx: +halfSpan, lz: -halfSpan, isFrontOccluder: false }, // North-Back Pillar (`world: x=-6.61, z=-1.41`)
    ];

    for (const c of corners) {
      // Stone column base (`柱础`)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 10), this.bluestoneStepMat);
      base.position.set(c.lx, 0.06, c.lz);
      pavGroup.add(base);

      // Cylindrical wooden pillar (`立柱`)
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.134, pillarH, 12), this.pavilionWoodMat);
      col.position.set(c.lx, pillarH * 0.5 + 0.06, c.lz);
      col.castShadow = true;
      col.receiveShadow = true;
      pavGroup.add(col);
      if (c.isFrontOccluder) {
        this.pavilionForegroundOccluders.push(col);
      }
    }

    // Carved Wooden *Meirenkao* Balustrades (`美人靠木栏杆`) on the 3 non-entrance bays:
    //  - Leave `lz = +halfSpan` (the Southeast entrance bay facing the river bridge!) WIDE OPEN!
    //  - Build balustrades on:
    //    1) `lx = -halfSpan` (Southwest front-left bay, connecting the South-Foreground Pillar to the West Pillar — IN FRONT of traveler!)
    //    2) `lz = -halfSpan` (Northwest back-left bay)
    //    3) `lx = +halfSpan` (Northeast back-right bay)
    const railBays = [
      { axis: 'z', fixedX: -halfSpan, isFront: true },
      { axis: 'x', fixedZ: -halfSpan, isFront: false },
      { axis: 'z', fixedX: +halfSpan, isFront: false },
    ];
    for (const rb of railBays) {
      const bayLen = halfSpan * 2 - 0.18;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(bayLen, 0.075, 0.11), this.pavilionWoodMat);
      const midLattice = new THREE.Mesh(new THREE.BoxGeometry(bayLen, 0.24, 0.045), this.pavilionWoodMat);
      const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(bayLen, 0.065, 0.24), this.pavilionWoodMat);

      if (rb.axis === 'z') {
        topRail.rotation.y = Math.PI * 0.5;
        midLattice.rotation.y = Math.PI * 0.5;
        benchSeat.rotation.y = Math.PI * 0.5;
        // Lean *Meirenkao* backrest slightly outward (`鹅颈靠背`)
        topRail.position.set(rb.fixedX + Math.sign(rb.fixedX) * 0.05, 0.62, 0);
        midLattice.position.set(rb.fixedX + Math.sign(rb.fixedX) * 0.02, 0.42, 0);
        benchSeat.position.set(rb.fixedX - Math.sign(rb.fixedX) * 0.06, 0.26, 0);
      } else {
        topRail.position.set(0, 0.62, rb.fixedZ + Math.sign(rb.fixedZ) * 0.05);
        midLattice.position.set(0, 0.42, rb.fixedZ + Math.sign(rb.fixedZ) * 0.02);
        benchSeat.position.set(0, 0.26, rb.fixedZ - Math.sign(rb.fixedZ) * 0.06);
      }
      pavGroup.add(topRail, midLattice, benchSeat);
      if (rb.isFront) {
        this.pavilionForegroundOccluders.push(topRail, midLattice, benchSeat);
      }
    }

    // Upper Eave Lintels (`檐枋与雕花雀替`) connecting the 4 column tops at `y = 2.22m`
    for (let side = 0; side < 4; side++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.12, 0.16, 0.14), this.pavilionWoodMat);
      if (side < 2) {
        const z = side === 0 ? halfSpan : -halfSpan;
        beam.position.set(0, pillarH + 0.02, z);
      } else {
        const x = side === 2 ? -halfSpan : halfSpan;
        beam.rotation.y = Math.PI * 0.5;
        beam.position.set(x, pillarH + 0.02, 0);
      }
      pavGroup.add(beam);
      if (side === 0 || side === 2) {
        this.pavilionForegroundOccluders.push(beam);
      }
    }

    // Sculpted Curved 4-Sided Song-Dynasty Upturned Flying-Eave Roof (`真 3D 攒尖翘角飞檐`)!
    const roofRings = 12;
    const roofSides = 4;
    const rPos = [];
    const rUv = [];
    const rIdx = [];
    for (let ir = 0; ir <= roofRings; ir++) {
      const t = ir / roofRings; // 0 = top finial apex -> 1 = sweeping upturned outer eave tips
      // Concave Song-dynasty roof sag + dramatic outer flying-eave upturn (`反宇飞檐`)
      const rad = 0.04 + t * 2.18;
      const sagY = pillarH + 1.52 - Math.pow(t, 0.82) * 1.48 + Math.pow(Math.max(0, t - 0.62) / 0.38, 2.2) * 0.30;

      for (let is = 0; is <= roofSides * 6; is++) {
        const frac = is / (roofSides * 6);
        const ang = frac * Math.PI * 2 + Math.PI * 0.25;
        // Map circle onto square plan with upturned corner horns (`翼角起翘`)!
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const sqScale = 1.0 / Math.max(Math.abs(ca), Math.abs(sa));
        const cornerFactor = (sqScale - 1.0) / 0.4142; // 0 at mid-eave -> 1 at 4 diagonal corners!
        const rActual = rad * (0.76 + 0.24 * sqScale) * (1.0 + cornerFactor * t * 0.11);
        const cornerUpturn = cornerFactor * Math.pow(t, 2.4) * 0.34;

        rPos.push(ca * rActual, sagY + cornerUpturn, sa * rActual);
        rUv.push(frac * 4.0, t * 2.0);
      }
    }
    const rStride = roofSides * 6 + 1;
    for (let ir = 0; ir < roofRings; ir++) {
      for (let is = 0; is < roofSides * 6; is++) {
        const a = ir * rStride + is;
        const b = a + rStride;
        rIdx.push(a, b, a + 1);
        rIdx.push(a + 1, b, b + 1);
      }
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    roofGeo.setIndex(rIdx);
    roofGeo.computeVertexNormals();

    const roofMesh = new THREE.Mesh(roofGeo, this.pavilionRoofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    pavGroup.add(roofMesh);

    // Top lotus finial (`宝顶`) & 4 Sculpted Curved Hip Ridges (`四条攒尖飞檐垂脊`)
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 8), this.pavilionWoodMat);
    finial.position.set(0, pillarH + 1.66, 0);
    pavGroup.add(finial);

    for (let hr = 0; hr < 4; hr++) {
      const ang = (hr / 4) * Math.PI * 2 + Math.PI * 0.25;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const ridgePts = [];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const rad = (0.04 + t * 2.18) * (0.76 + 0.24 * 1.4142) * (1.0 + t * 0.11);
        const sagY =
          pillarH +
          1.54 -
          Math.pow(t, 0.82) * 1.48 +
          Math.pow(Math.max(0, t - 0.62) / 0.38, 2.2) * 0.30 +
          Math.pow(t, 2.4) * 0.34;
        ridgePts.push(new THREE.Vector3(ca * rad, sagY, sa * rad));
      }
      const ridgeMesh = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ridgePts), 12, 0.028, 6, false),
        this.pavilionWoodMat
      );
      pavGroup.add(ridgeMesh);
    }

    westGroup.add(pavGroup);

    // 7C. Interior Chiseled Bluestone Seal Pedestal (`亭内盖印石台` at `(-6.86, y, -0.05)`)
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.68, 0.42), this.bluestoneStepMat);
    pedestal.position.set(-6.88, 0.84 + 0.34, -0.06);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    westGroup.add(pedestal);
    this.walkablePickMeshes.push(pedestal);

    // Floating Ghost Seal (`【秋】`) -> Stamped Red Cinnabar Seal on Completion!
    const ghostSealTex = new THREE.CanvasTexture(createCinnabarSealCanvas('秋', true));
    const stampedSealTex = new THREE.CanvasTexture(createCinnabarSealCanvas('秋', false));
    this.pedestalGhostSeal = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: ghostSealTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    this.pedestalGhostSeal.position.set(-6.88, 1.82, -0.06);
    this.pedestalGhostSeal.scale.set(0.46, 0.46, 1.0);
    westGroup.add(this.pedestalGhostSeal);

    this.pedestalStampedSeal = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: stampedSealTex, transparent: true, opacity: 0.0, depthWrite: false })
    );
    this.pedestalStampedSeal.position.set(-6.88, 1.82, -0.06);
    this.pedestalStampedSeal.scale.set(0.52, 0.52, 1.0);
    westGroup.add(this.pedestalStampedSeal);

    // 7D. Gnarled 3D Weeping Willow Framing the Left Shore of the West Islet (`西岸临江飘曳垂柳`, clear of pavilion interior!)
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-8.35, 0.50, 1.15),
      new THREE.Vector3(-8.65, 1.75, 1.25),
      new THREE.Vector3(-9.05, 2.95, 1.10),
      new THREE.Vector3(-9.45, 3.65, 0.85),
    ]);
    const subBranchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-8.72, 2.15, 1.20),
      new THREE.Vector3(-8.35, 3.05, 1.45),
      new THREE.Vector3(-7.95, 3.55, 1.55),
    ]);
    const trunkMesh = new THREE.Mesh(
      new THREE.TubeGeometry(trunkCurve, 18, 0.13, 8, false),
      this.pavilionWoodMat
    );
    const branchMesh = new THREE.Mesh(
      new THREE.TubeGeometry(subBranchCurve, 12, 0.07, 7, false),
      this.pavilionWoodMat
    );
    trunkMesh.castShadow = true;
    westGroup.add(trunkMesh, branchMesh);

    // Gracefully Curved Hanging Ink Willow Fronds (`弧形垂柳丝绦`)
    this.willowFrondMat = createBotanicalSwayMaterial(this.sharedUniforms, {
      rootColor: [0.16, 0.21, 0.22],
      tipColor: [0.28, 0.35, 0.35],
      windAmp: 0.18,
      opacity: 0.84,
    });
    const frondPositions = [];
    const frondSway = [];
    const frondIndices = [];
    let fVert = 0;
    for (let f = 0; f < 42; f++) {
      const useSub = f % 3 === 0;
      const bt = 0.35 + seededVal(f * 5 + 1) * 0.65;
      const anchor = (useSub ? subBranchCurve : trunkCurve).getPoint(bt);
      const ax = anchor.x + (seededVal(f * 7 + 2) - 0.55) * 1.15;
      const ay = anchor.y + (seededVal(f * 11 + 3) - 0.25) * 0.45;
      const az = anchor.z + (seededVal(f * 13 + 4) - 0.5) * 1.15;
      const dropH = 1.35 + seededVal(f * 17 + 5) * 1.45;
      const driftX = -0.32 - seededVal(f * 19 + 7) * 0.38; // Graceful river-breeze arc westward!
      const driftZ = (seededVal(f * 23 + 9) - 0.4) * 0.28;
      const segs = 6;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const curve = t * t;
        const leafWidth = 0.026 * Math.sin(Math.PI * clamp(t * 0.85 + 0.12, 0.08, 0.96));
        const px = ax + driftX * curve;
        const py = ay - dropH * t;
        const pz = az + driftZ * curve;
        frondPositions.push(px - leafWidth, py, pz);
        frondPositions.push(px + leafWidth, py, pz + leafWidth * 0.6);
        frondSway.push(curve, curve);
      }
      for (let s = 0; s < segs; s++) {
        const i0 = fVert + s * 2;
        frondIndices.push(i0, i0 + 1, i0 + 2);
        frondIndices.push(i0 + 2, i0 + 1, i0 + 3);
      }
      fVert += (segs + 1) * 2;
    }
    const frondGeo = new THREE.BufferGeometry();
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
    frondGeo.setAttribute('a_swayWeight', new THREE.Float32BufferAttribute(frondSway, 1));
    frondGeo.setIndex(frondIndices);
    const frondMesh = new THREE.Mesh(frondGeo, this.willowFrondMat);
    westGroup.add(frondMesh);

    const westReeds = new THREE.Mesh(createReedClusterGeometry(22, 0.75, 0.65, 1.22, 303), this.reedMat);
    westReeds.position.set(-4.85, 0.08, 1.45);
    westGroup.add(westReeds);

    this.scene.add(westGroup);
  }

  // ===========================================================================
  // 8. Per-Frame Live Update & Planar Water Reflection Render Pass
  // ===========================================================================
  recordBridgeFootstepRipple(foot3D) {
    this.footRipples3D.unshift({ x: foot3D.x, y: foot3D.y, z: foot3D.z, age: 0.0 });
    if (this.footRipples3D.length > 6) this.footRipples3D.length = 6;
  }

  update(dt, { timeSec, evaluation, travelerPose3D, sealStampProgress = 0 }) {
    this.sharedUniforms.u_time.value = timeSec;

    // 1. Pulse & position the real 3D Cinnabar Palace Lantern PointLight
    const flicker =
      1.06 +
      0.06 * Math.sin(timeSec * 3.4) +
      0.03 * Math.cos(timeSec * 7.1 + 0.8);
    this.sharedUniforms.u_lanternIntensity.value = flicker;

    const lightPos = evaluation.activeLight3D;
    this.sharedUniforms.u_lanternPos.value.set(lightPos.x, lightPos.y, lightPos.z);
    this.cinnabarPointLight.position.set(lightPos.x, lightPos.y, lightPos.z);
    this.cinnabarPointLight.intensity = 3.1 * flicker;

    // 2. Sync Curved Bamboo Pole Hanging 3D Lantern vs Hook Hint Ring
    if (evaluation.state.lanternHungOnPole) {
      this.poleLanternGroup.visible = true;
      this.hookHintRing.visible = false;
      const railPt = evaluation.poleLight3D;
      // Anchor top of suspension cord above flame center so flame sits at exact `railPt`!
      this.poleLanternGroup.position.set(
        railPt.x,
        railPt.y - this.poleLanternFlameOffsetY,
        railPt.z
      );
      this.poleLanternGroup.rotation.z = Math.sin(timeSec * 1.65) * 0.045;
      this.poleLanternGroup.rotation.x = Math.cos(timeSec * 1.28) * 0.025;
      this.sweetKnotRing.material.opacity = evaluation.projection.bridgeConnected
        ? 0.0
        : 0.35 + 0.25 * Math.sin(timeSec * 3.0);
    } else {
      this.poleLanternGroup.visible = false;
      this.hookHintRing.visible = true;
      this.hookHintRing.material.opacity = 0.45 + 0.32 * Math.sin(timeSec * 2.8);
      this.hookHintRing.rotation.y = timeSec * 0.8;
    }

    // 3. Rebuild Real-Time 3D Ray-Projected Boat-Canopy Shadow Bridge & "踏影凝墨" Boot Condensation!
    this._updateBridgeGeometryFromProjection(evaluation.projection);

    const targetBridgeBlend = evaluation.traveler.onRiverBridge ? 1.0 : 0.0;
    const curBlend = this.bridgeMat.uniforms.u_onBridgeBlend.value;
    this.bridgeMat.uniforms.u_onBridgeBlend.value =
      curBlend + (targetBridgeBlend - curBlend) * Math.min(1, dt * 10.0);

    if (travelerPose3D) {
      this.bridgeMat.uniforms.u_footLeft3D.value.set(
        travelerPose3D.footBack3D.x,
        travelerPose3D.footBack3D.y,
        travelerPose3D.footBack3D.z
      );
      this.bridgeMat.uniforms.u_footRight3D.value.set(
        travelerPose3D.footFront3D.x,
        travelerPose3D.footFront3D.y,
        travelerPose3D.footFront3D.z
      );
    }

    // Age & upload up to 6 concentric sumi footstep micro-ripples on the shadow bridge
    const rippleUniformArr = this.bridgeMat.uniforms.u_footRipples.value;
    for (let i = this.footRipples3D.length - 1; i >= 0; i--) {
      this.footRipples3D[i].age += dt;
      if (this.footRipples3D[i].age >= 1.65) {
        this.footRipples3D.splice(i, 1);
      }
    }
    for (let k = 0; k < 6; k++) {
      if (k < this.footRipples3D.length) {
        const rp = this.footRipples3D[k];
        rippleUniformArr[k].set(rp.x, rp.y, rp.z, rp.age);
      } else {
        rippleUniformArr[k].set(0, -10, 0, -1);
      }
    }

    // 4. Pavilion Seal Pedestal Floating Ghost -> Stamped Red Cinnabar Seal Animation
    const bobY = 1.76 + Math.sin(timeSec * 2.1) * 0.04;
    this.pedestalGhostSeal.position.y = bobY;
    this.pedestalStampedSeal.position.y = 1.76;
    if (evaluation.isSolved) {
      this.pedestalGhostSeal.material.opacity = Math.max(0, (1 - sealStampProgress) * 0.5);
      this.pedestalStampedSeal.material.opacity = clamp(sealStampProgress, 0, 0.96);
      const stampScale = 0.50 + (1.0 - clamp(sealStampProgress, 0, 1)) * 0.24;
      this.pedestalStampedSeal.scale.set(stampScale, stampScale, 1.0);
    } else {
      this.pedestalGhostSeal.material.opacity = 0.58 + 0.18 * Math.sin(timeSec * 2.4);
      this.pedestalStampedSeal.material.opacity = 0.0;
    }

    // 5. Drift Silk Cloud-Mist Ribbons & Flicker Distant Fishing Sparks
    for (const cr of this.cloudRibbons) {
      const offset = ((timeSec * cr.speed + 20) % 40) - 20;
      cr.mesh.position.x = cr.baseX + offset * 0.25;
    }
    for (const sp of this.distantSparks) {
      const s = 0.75 + 0.30 * Math.sin(timeSec * 2.7 + sp.phase);
      sp.mesh.scale.setScalar(s);
    }
  }

  /**
   * Render Planar Mirror Reflection across `y = 0` into `this.reflectionRenderTarget`!
   */
  renderWaterReflectionPass(mainCamera, camLookAt) {
    const waterY = HANJIANG_3D_CONFIG.waterLevelY;
    this.reflectionCamera.fov = mainCamera.fov;
    this.reflectionCamera.aspect = mainCamera.aspect;
    this.reflectionCamera.near = mainCamera.near;
    this.reflectionCamera.far = mainCamera.far;

    // Mirror camera position & lookAt across `y = waterY` with standard `up = (0, 1, 0)` (preserves triangle winding!)
    this.reflectionCamera.position.set(
      mainCamera.position.x,
      2 * waterY - mainCamera.position.y,
      mainCamera.position.z
    );
    this.reflectionCamera.up.set(0, 1, 0);
    this.reflectionCamera.lookAt(
      camLookAt.x,
      2 * waterY - camLookAt.y,
      camLookAt.z
    );
    this.reflectionCamera.updateProjectionMatrix();
    this.reflectionCamera.updateMatrixWorld();

    // Update projective reflection matrix `Bias * P_refl * V_refl`
    const texMat = this.waterMaterial.uniforms.u_reflTextureMatrix.value;
    texMat.copy(BIAS_MATRIX);
    texMat.multiply(this.reflectionCamera.projectionMatrix);
    texMat.multiply(this.reflectionCamera.matrixWorldInverse);

    const prevWaterVis = this.waterMesh.visible;
    const prevHaloVis = this.poleLanternHalo ? this.poleLanternHalo.visible : false;
    this.waterMesh.visible = false;
    if (this.poleLanternHalo) this.poleLanternHalo.visible = false;

    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.reflectionRenderTarget);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.reflectionCamera);
    this.renderer.setRenderTarget(prevTarget);

    this.waterMesh.visible = prevWaterVis;
    if (this.poleLanternHalo) this.poleLanternHalo.visible = prevHaloVis;
  }

  setSize(width, height) {
    const reflW = Math.max(256, Math.round(width * 0.75));
    const reflH = Math.max(256, Math.round(height * 0.75));
    this.reflectionRenderTarget.setSize(reflW, reflH);
  }
}
