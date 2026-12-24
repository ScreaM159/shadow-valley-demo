/**
 * 《影谷长卷》卷四 · 冬夜《风雪寒林 · 暴雪夜行》主章节模块
 * (`src/fullgame/winter/winterChapter.mjs`)
 *
 * 严格遵守 Stage 2 总装统一章节接口契约：
 *  - 导出 `CHAPTER_META` 与 `createChapter(ctx)`
 *  - 3 关第一人称真 3D 暴风雪光影解谜（4-1 雪·举灯松影 / 4-2 薪·屏风定火 / 4-3 巅·雪屏归案）
 *  - 性能大减负：无 4×MSAA 离屏 FBO、主屏直出 `antialias: true` + 轻量 CSS 冰雾宣纸层、
 *    单 `1024×1024` 聚光阴影 + 全 GPU 3 层 40° 暴风雪 + InstancedMesh 奇岩寒松，DrawCalls 稳压 <= 48！
 */

import * as THREE from '../../../vendor/three.module.min.js';
import {
  WINTER_LEVEL_SPECS,
  createInitialLevelState,
  applyAction,
  computeShadowProjection,
} from './winterLogic.mjs';
import { loadWinterOptModels } from './winterGltfLoader.mjs';
import {
  seeded,
  harmonizeWinterGlb,
  buildInstancedGlbMesh,
  createWarmHaloSprite,
  buildBlizzardSkyDome,
  buildWhiteoutFogCurtains,
  buildGpuThreeLayerBlizzard,
  buildAnimatedWindBonfire,
  buildPineShadowBridgeTexture,
  createSpiritWallShadowPainter,
} from './winterFx.mjs';

export const CHAPTER_META = {
  id: 'winter',
  title: '卷四 · 冬夜',
  subtitle: '风雪寒林 · 第一人称真 3D 举灯',
  homage: '北宋 · 范宽《雪景寒林图》',
  levels: [
    {
      id: '4-1',
      name: '雪·举灯松影',
      hint: '走至左首朔风石墩，按 F 高举宫灯前探、按 E 叩印凝影，踏枯松长影渡越冰裂雪壑',
    },
    {
      id: '4-2',
      name: '薪·屏风定火',
      hint: '按 E 转动西、北挡风石屏定住篝火投出前段松影，再登右侧石台按 F 举灯补齐覆雪峭壁侧影',
    },
    {
      id: '4-3',
      name: '巅·雪屏归案',
      hint: '按 E 调正三面镂空松石屏并将宫灯挂上坛侧铜钩拼合《雪景寒林》巨影，入墨门归灯古画案',
    },
  ],
};

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

function makeXuanGrainDataUrl() {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const g = c.getContext('2d');
  const img = g.createImageData(96, 96);
  for (let i = 0; i < 96 * 96; i++) {
    const v = 124 + Math.round((seeded(i * 1.73) - 0.5) * 44);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v + 4;
    img.data[i * 4 + 2] = Math.min(255, v + 10);
    img.data[i * 4 + 3] = 26;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function levelTerrainHeight(levelId, state, x, z) {
  const sastrugi =
    Math.sin((x * 0.72 + z * 0.54) * 1.3) * 0.06 +
    Math.cos((x * 1.45 - z * 0.85) * 1.1) * 0.03;

  if (levelId === '4-1') {
    if (z < -0.1 && z > -4.55) {
      if (state?.bridgeCondensed) {
        const dBridge = distToSegment2D(x, z, -0.45, 0.15, 1.35, -4.75);
        if (dBridge < 1.1) {
          const prog = Math.max(0, Math.min(1, (0.15 - z) / 4.9));
          return THREE.MathUtils.lerp(0.04, 0.20, prog);
        }
      }
      const depth = Math.sin(Math.max(0, Math.min(1, (-0.1 - z) / 4.45)) * Math.PI);
      return -2.75 * depth + sastrugi * 0.4;
    }
    if (z <= -4.55) {
      return 0.18 + Math.min(0.24, (-4.55 - z) * 0.07) + sastrugi * 0.5;
    }
    return sastrugi * 0.65;
  }

  if (levelId === '4-2') {
    // East side stone terrace elevation
    if (x > 1.25 && z > -2.75 && z < 0.75) {
      const ramp = THREE.MathUtils.smoothstep(x, 1.25, 1.85);
      return ramp * 0.34 + sastrugi * 0.35;
    }
    if (z < -0.85 && z > -7.1) {
      if (state?.bonfireStable) {
        const dFront = distToSegment2D(x, z, 0.35, -0.75, 1.72, -3.95);
        if (dFront < 1.08) return 0.08;
      }
      if (state?.bonfireStable && state?.cliffShadowCondensed) {
        if (x > 0.85 && x < 2.65 && z <= -3.55 && z >= -7.5) return 0.14;
      }
      const depth = Math.sin(Math.max(0, Math.min(1, (-0.85 - z) / 6.25)) * Math.PI);
      return -2.65 * depth + sastrugi * 0.4;
    }
    if (z <= -7.1) return 0.16 + sastrugi * 0.4;
    return sastrugi * 0.6;
  }

  // 4-3 Snow-Peak Ancient Altar
  const altarFlat = Math.exp(-(x * x + (z - 0.5) * (z - 0.5)) / 18.0);
  const sanctuaryRise = z < -3.55 ? Math.min(0.28, (-3.55 - z) * 0.09) : 0;
  return sanctuaryRise + sastrugi * (1.0 - altarFlat * 0.75);
}

function canWalkAt(levelId, state, x, z) {
  if (levelId === '4-1') {
    // Avoid hero pine & 3 stone plinth pillars
    if (Math.hypot(x - -0.45, z - -0.35) < 0.62) return false;
    for (const p of WINTER_LEVEL_SPECS['4-1'].plinths) {
      if (Math.hypot(x - p.x, z - p.z) < 0.46) return false;
    }
    // South snow ridge
    if (x >= -3.45 && x <= 3.45 && z >= 0.12 && z <= 4.55) return true;
    // Condensed Pine-Shadow Frost Bridge
    if (state.bridgeCondensed) {
      if (distToSegment2D(x, z, -0.45, 0.25, 1.35, -4.75) <= 0.96) return true;
      if (x >= -1.2 && x <= 3.3 && z >= -7.45 && z <= -4.45) return true;
    }
    return false;
  }

  if (levelId === '4-2') {
    // Avoid bonfire brazier & 2 stone wind-screens
    if (Math.hypot(x - -0.80, z - 1.00) < 0.76) return false;
    for (const s of WINTER_LEVEL_SPECS['4-2'].screens) {
      if (Math.hypot(x - s.x, z - s.z) < 0.52) return false;
    }
    if (Math.hypot(x - 0.35, z - -0.95) < 0.55) return false;

    // Main hearth yard
    if (x >= -3.45 && x <= 2.65 && z >= -0.65 && z <= 4.55) return true;
    // East Side Stone Terrace
    if (x >= 1.15 && x <= 3.25 && z >= -2.55 && z <= 0.65) return true;
    // Front Bonfire Pine Shadow Bridge (Mechanism A)
    if (state.bonfireStable) {
      if (distToSegment2D(x, z, 0.35, -0.65, 1.72, -3.95) <= 0.96) return true;
    }
    // Right Cliff Wall Lantern Shadow Ledge (Mechanism B) + Mountain Gate
    if (state.bonfireStable && state.cliffShadowCondensed) {
      if (x >= 0.85 && x <= 2.52 && z >= -7.95 && z <= -3.65) return true;
    }
    return false;
  }

  if (levelId === '4-3') {
    // Avoid central altar brazier, 3 openwork stone screens, bronze hook & desk body
    if (Math.hypot(x - 0.0, z - 0.65) < 0.80) return false;
    for (const s of WINTER_LEVEL_SPECS['4-3'].screens) {
      if (Math.hypot(x - s.x, z - s.z) < 0.56) return false;
    }
    if (Math.hypot(x - 3.05, z - 1.05) < 0.46) return false;
    if (Math.abs(x) < 0.95 && Math.abs(z - -6.35) < 0.46) return false;

    // Main snow-peak altar
    if (x >= -3.75 && x <= 3.75 && z >= -2.75 && z <= 4.55) return true;
    // Through the opened Wind-Snow Spirit-Wall portal to the Ancient Painting Desk
    if (state.portalOpen) {
      if (x >= -1.45 && x <= 1.45 && z >= -3.85 && z <= -2.65) return true;
      if (x >= -2.25 && x <= 2.25 && z >= -6.85 && z <= -3.75) return true;
    }
    return false;
  }

  return false;
}

function buildLevelSnowTerrainMesh(levelId, snowTex) {
  const geo = new THREE.PlaneGeometry(38, 34, 84, 84);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  // Carve static terrain with empty chasm state so the chasm gap is physically visible!
  const unbridgedState = createInitialLevelState(levelId);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 3.5;
    pos.setZ(i, z);
    let y = levelTerrainHeight(levelId, unbridgedState, x, z);
    const flank = Math.max(0, Math.abs(x) - 4.4);
    y += flank * flank * 0.055;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: snowTex,
    color: '#8aa4be',
    roughness: 0.90,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function createSharedSnowGroundTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const x = i % 256;
    const y = (i / 256) | 0;
    const streak = Math.sin(x * 0.24 + y * 0.17) * 10;
    const v = Math.max(188, Math.min(255, Math.round(226 + (seeded(i * 1.37) - 0.5) * 26 + streak)));
    img.data[i * 4] = Math.max(0, v - 8);
    img.data[i * 4 + 1] = Math.max(0, v - 2);
    img.data[i * 4 + 2] = Math.min(255, v + 8);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(13, 13);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCarvedSlateTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#46586a');
  bg.addColorStop(0.18, '#2d3b49');
  bg.addColorStop(0.85, '#232f3b');
  bg.addColorStop(1, '#19222c');
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 512);

  // Frost cap at top edge & axe-cut stone striations (`大斧劈皴古石碑纹`)
  g.fillStyle = 'rgba(220, 236, 250, 0.42)';
  g.fillRect(0, 0, 256, 22);
  for (let i = 0; i < 64; i++) {
    const x = seeded(i * 3.7) * 230;
    const y = 20 + seeded(i * 7.1) * 460;
    const w = 14 + seeded(i * 11.3) * 46;
    const h = 4 + seeded(i * 5.9) * 18;
    g.fillStyle = i % 3 === 0 ? 'rgba(176, 198, 218, 0.14)' : 'rgba(10, 16, 24, 0.28)';
    g.fillRect(x, y, w, h);
  }
  // Classical carved recessed border frame
  g.strokeStyle = 'rgba(168, 192, 214, 0.26)';
  g.lineWidth = 6;
  g.strokeRect(18, 26, 220, 460);
  g.strokeStyle = 'rgba(12, 18, 26, 0.55)';
  g.lineWidth = 3;
  g.strokeRect(24, 32, 208, 448);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Ancient intaglio weathered stone-carved seal (`古朴阴刻风蚀残朱砂石印`, transparent alpha, NO blue/red sticker box!)
 */
function createCinnabarSealTexture(charText) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 160, 160);

  // Subtle dark chiseled intaglio recess shadow into the slate
  const rec = g.createRadialGradient(80, 80, 18, 80, 80, 68);
  rec.addColorStop(0, 'rgba(8, 13, 19, 0.58)');
  rec.addColorStop(0.75, 'rgba(10, 16, 24, 0.32)');
  rec.addColorStop(1, 'rgba(10, 16, 24, 0)');
  g.fillStyle = rec;
  g.fillRect(10, 10, 140, 140);

  // Weathered broken-edge carved stone seal border (faded mineral cinnabar + dark groove)
  g.strokeStyle = 'rgba(138, 46, 32, 0.58)';
  g.lineWidth = 3.5;
  g.setLineDash([18, 5, 26, 4, 14, 6]);
  g.strokeRect(30, 30, 100, 100);
  g.setLineDash([]);

  // Deep intaglio dark shadow offset for chiseled depth
  g.font = 'bold 64px "STKaiti", "KaiTi", "Noto Serif SC", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(6, 10, 15, 0.85)';
  g.fillText(charText, 82, 84);

  // Muted weathered ancient cinnabar pigment inside the carved groove
  g.fillStyle = 'rgba(166, 56, 38, 0.78)';
  g.fillText(charText, 79, 81);

  // Stone erosion flecks erasing tiny spots so it blends naturally into the raw slate
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 55; i++) {
    const ex = 24 + seeded(i * 5.3) * 112;
    const ey = 24 + seeded(i * 9.7) * 112;
    const er = 1.2 + seeded(i * 3.1) * 3.2;
    g.beginPath();
    g.arc(ex, ey, er, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function tunePalaceLanternMaterials(lanternRoot) {
  lanternRoot.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const nm = m.name || '';
      if (nm.includes('LanternCore_Emissive')) {
        // Warm amber-vermilion glowing paper core (rich molten amber-red, zero white HDR clip!)
        m.color.set('#e0340c');
        m.emissive.set('#ff5c12');
        m.emissiveIntensity = 2.25;
        m.opacity = 0.96;
        m.roughness = 0.75;
      } else if (nm.includes('PalaceSilk_Vermilion')) {
        // Rich crimson-vermilion silk tassel (`朱红丝穗`, never bleached white!)
        m.color.set('#c8180e');
        m.emissive.set('#6e0a04');
        m.emissiveIntensity = 0.68;
        m.roughness = 0.55;
        m.metalness = 0.0;
      } else if (nm.includes('PalaceWood_CinnabarFret')) {
        // Translucent warm cinnabar-red lacquer fretwork glowing around the amber core!
        m.color.set('#8c160a');
        m.emissive.set('#680e04');
        m.emissiveIntensity = 0.72;
        m.roughness = 0.46;
      } else if (nm.includes('PalaceWood_Zitan') || nm.includes('PalaceRoof_InkTile')) {
        m.roughness = 0.42;
        m.metalness = 0.16;
      } else if (nm.includes('PalaceBronze_Antique')) {
        m.color.set('#d49238');
        m.emissive.set('#4c2406');
        m.emissiveIntensity = 0.45;
      }
    }
  });
}

export function createChapter(ctx = {}) {
  const container = ctx.container;
  if (!container) {
    throw new Error('winterChapter.createChapter requires ctx.container');
  }

  let qualityMode = ctx.quality === 'fine' ? 'fine' : 'smooth';
  let mounted = false;
  let disposed = false;
  let rafId = 0;

  let rootEl = null;
  let styleEl = null;
  let canvas = null;
  let hudTitleEl = null;
  let hudHintEl = null;
  let hudPromptEl = null;
  let hudToastEl = null;
  let reticleEl = null;
  let btnRaiseEl = null;
  let btnInteractEl = null;
  let joyZoneEl = null;
  let joyKnobEl = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let fog = null;
  let skyMesh = null;
  let fogCurtains = null;
  let blizzard = null;
  let keySpotLight = null;
  let keySpotTarget = null;

  let heldRig = null;
  let swingGroup = null;
  let heldLanternMesh = null;
  let heldTassel = null;
  let wickFillLight = null;

  let models = null;
  let sharedSnowTex = null;
  let sharedBridgeTex = null;
  let sharedSlateTex = null;
  let levelGroup = null;
  let levelRefs = null;
  let resizeObserver = null;

  let currentLevelIdx = 0;
  let currentLevelId = '4-1';
  let logicState = createInitialLevelState('4-1');
  let chapterCompletedFired = false;
  let transitionTimer = 0;

  const fpv = {
    x: 0.35,
    z: 3.75,
    yaw: 0.06,
    pitch: -0.04,
    targetYaw: 0.06,
    targetPitch: -0.04,
    walkCycle: 0,
  };
  let lanternRaisedAnim = 0;
  let lastTrailX = 999;
  let lastTrailZ = 999;
  let currentInteractTarget = null;
  let lastStatusSent = '';

  const keys = Object.create(null);
  const joyVec = { x: 0, y: 0, active: false, pointerId: null };
  let lookDrag = { active: false, pointerId: null, lastX: 0, lastY: 0 };

  let elapsed = 0;
  let lastNow = 0;
  let currentFps = 60;
  let fpsAccum = 0;
  let fpsFrames = 0;
  const recentFrameMs = [];
  let lastDrawCalls = 0;
  let lastTriangles = 0;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  const heldLanternWorld = new THREE.Vector3();
  const coreLocal = new THREE.Vector3(0, -0.18, 0);

  function getDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    return qualityMode === 'fine' ? Math.min(1.5, raw) : Math.min(1.15, raw);
  }

  function getViewportSize() {
    const rect = rootEl?.getBoundingClientRect?.() || container.getBoundingClientRect?.();
    return {
      w: Math.max(320, Math.round(rect?.width || window.innerWidth || 1280)),
      h: Math.max(240, Math.round(rect?.height || window.innerHeight || 720)),
    };
  }

  function emitStatus(text, showToast = true) {
    if (!text) return;
    if (text !== lastStatusSent) {
      lastStatusSent = text;
      ctx.onStatusText?.(text);
    }
    if (showToast && hudToastEl) {
      hudToastEl.textContent = text;
      hudToastEl.classList.add('visible');
    }
  }

  function emitTrailIfMoved(force = false) {
    const d = Math.hypot(fpv.x - lastTrailX, fpv.z - lastTrailZ);
    if (!force && d < 0.36) return;
    lastTrailX = fpv.x;
    lastTrailZ = fpv.z;
    // Map each level into its own 1/3 slice of the Winter scroll segment [0.04..0.96]
    const zProgress = THREE.MathUtils.clamp((4.2 - fpv.z) / 11.6, 0, 1);
    const normX = THREE.MathUtils.clamp(
      0.05 + ((currentLevelIdx + zProgress) / 3.0) * 0.90,
      0.03,
      0.97
    );
    const normY = THREE.MathUtils.clamp(0.50 + (fpv.x / 4.2) * 0.24, 0.18, 0.82);
    ctx.onTrailPoint?.({
      x: Number(normX.toFixed(4)),
      y: Number(normY.toFixed(4)),
      worldX: Number(fpv.x.toFixed(2)),
      worldZ: Number(fpv.z.toFixed(2)),
      levelIdx: currentLevelIdx,
      levelId: currentLevelId,
      chapterId: 'winter',
    });
  }

  function disposeObject3D(root) {
    if (!root) return;
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          if (m[k] && m[k] !== sharedSnowTex && m[k] !== sharedBridgeTex && m[k] !== sharedSlateTex) {
            // Do not dispose shared GLB base textures while chapter is still mounted
            if (!m[k].userData?.fromSharedGlb) m[k].dispose();
          }
        }
        m.dispose();
      }
    });
  }

  function markSharedGlbTextures(loadedModels) {
    for (const asset of Object.values(loadedModels)) {
      for (const t of asset.textures || []) {
        t.userData = { ...(t.userData || {}), fromSharedGlb: true };
      }
    }
  }

  function buildDOM() {
    const grainUrl = makeXuanGrainDataUrl();
    styleEl = document.createElement('style');
    styleEl.textContent = `
      .sv-winter-root {
        position: relative; width: 100%; height: 100%; overflow: hidden;
        background: #1a2c3d; user-select: none; touch-action: none;
        font-family: "STKaiti", "KaiTi", "Noto Serif SC", "Songti SC", serif;
        color: #eef5fc;
      }
      .sv-winter-canvas {
        display: block; width: 100%; height: 100%; cursor: grab;
      }
      .sv-winter-canvas:active { cursor: grabbing; }
      .sv-winter-ice-overlay {
        position: absolute; inset: 0; pointer-events: none;
        background:
          radial-gradient(ellipse at 50% 52%, rgba(16,28,42,0) 48%, rgba(10,20,32,0.46) 86%, rgba(6,13,22,0.74) 100%),
          url("${grainUrl}");
      }
      .sv-winter-header {
        position: absolute; top: 16px; left: 20px; pointer-events: none;
        padding: 10px 16px; border-left: 3px solid #c6412b;
        background: linear-gradient(90deg, rgba(11,21,32,0.74), rgba(11,21,32,0.18));
        backdrop-filter: blur(3px); border-radius: 0 6px 6px 0; max-width: min(520px, 78vw);
      }
      .sv-winter-title {
        font-size: 18px; letter-spacing: 2px; color: #f4f8fc; font-weight: 600;
      }
      .sv-winter-sub {
        margin-top: 4px; font-size: 13.5px; line-height: 1.45; color: #c7daec;
      }
      .sv-winter-reticle {
        position: absolute; left: 50%; top: 50%; width: 12px; height: 12px;
        transform: translate(-50%, -50%); border-radius: 50%; pointer-events: none;
        border: 1.5px solid rgba(226, 238, 248, 0.55);
        background: rgba(255, 244, 228, 0.16);
        transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease;
      }
      .sv-winter-reticle.active {
        transform: translate(-50%, -50%) scale(1.45);
        border-color: #e45538; background: rgba(212, 64, 40, 0.45);
        box-shadow: 0 0 12px rgba(236, 98, 56, 0.72);
      }
      .sv-winter-prompt {
        position: absolute; left: 50%; top: calc(50% + 26px); transform: translateX(-50%);
        pointer-events: none; opacity: 0; transition: opacity 0.18s ease;
        display: flex; align-items: center; gap: 8px;
        padding: 6px 14px; border-radius: 4px;
        background: rgba(14, 23, 34, 0.82); border: 1px solid rgba(214, 78, 52, 0.72);
        font-size: 14px; letter-spacing: 1px; color: #fbeee2; white-space: nowrap;
      }
      .sv-winter-prompt.visible { opacity: 1; }
      .sv-winter-seal-badge {
        display: inline-flex; align-items: center; justify-content: center;
        width: 22px; height: 22px; background: #bc3824; color: #fff6ea;
        border: 1px solid rgba(255,235,214,0.7); border-radius: 2px; font-size: 13px; font-weight: 700;
      }
      .sv-winter-toast {
        position: absolute; left: 50%; bottom: 86px; transform: translateX(-50%);
        pointer-events: none; opacity: 0; transition: opacity 0.35s ease;
        padding: 8px 20px; border-radius: 20px;
        background: rgba(12, 22, 34, 0.78); border: 1px solid rgba(226, 168, 98, 0.52);
        color: #fcebd6; font-size: 15px; letter-spacing: 1.5px; text-align: center;
      }
      .sv-winter-toast.visible { opacity: 1; }
      .sv-winter-actions {
        position: absolute; right: 20px; bottom: 20px; display: flex; gap: 10px; z-index: 4;
      }
      .sv-winter-btn {
        appearance: none; border: 1px solid rgba(206, 224, 240, 0.42);
        background: rgba(13, 24, 36, 0.76); color: #eaf3fb;
        font-family: inherit; font-size: 14px; letter-spacing: 1px;
        padding: 9px 15px; border-radius: 6px; cursor: pointer;
        transition: background 0.16s ease, border-color 0.16s ease, transform 0.1s ease;
      }
      .sv-winter-btn:hover { background: rgba(24, 40, 58, 0.88); border-color: rgba(235, 190, 132, 0.75); }
      .sv-winter-btn:active { transform: scale(0.97); }
      .sv-winter-btn.lit {
        background: rgba(168, 52, 34, 0.84); border-color: #f3b58a; color: #fff8ef;
        box-shadow: 0 0 14px rgba(214, 76, 44, 0.45);
      }
      .sv-winter-joy {
        position: absolute; left: 22px; bottom: 20px; width: 78px; height: 78px;
        border-radius: 50%; border: 1px solid rgba(196, 218, 238, 0.28);
        background: rgba(12, 23, 35, 0.36); z-index: 4;
        display: flex; align-items: center; justify-content: center;
      }
      .sv-winter-joy-knob {
        width: 28px; height: 28px; border-radius: 50%;
        background: rgba(226, 238, 248, 0.42); border: 1px solid rgba(255,255,255,0.55);
        pointer-events: none; transition: transform 0.05s linear;
      }
    `;

    rootEl = document.createElement('div');
    rootEl.className = 'sv-winter-root';
    rootEl.appendChild(styleEl);

    canvas = document.createElement('canvas');
    canvas.className = 'sv-winter-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '影谷长卷 卷四·冬夜 风雪寒林第一人称3D场景');
    rootEl.appendChild(canvas);

    const overlay = document.createElement('div');
    overlay.className = 'sv-winter-ice-overlay';
    rootEl.appendChild(overlay);

    const header = document.createElement('div');
    header.className = 'sv-winter-header';
    hudTitleEl = document.createElement('div');
    hudTitleEl.className = 'sv-winter-title';
    hudHintEl = document.createElement('div');
    hudHintEl.className = 'sv-winter-sub';
    header.append(hudTitleEl, hudHintEl);
    rootEl.appendChild(header);

    reticleEl = document.createElement('div');
    reticleEl.className = 'sv-winter-reticle';
    rootEl.appendChild(reticleEl);

    hudPromptEl = document.createElement('div');
    hudPromptEl.className = 'sv-winter-prompt';
    rootEl.appendChild(hudPromptEl);

    hudToastEl = document.createElement('div');
    hudToastEl.className = 'sv-winter-toast';
    rootEl.appendChild(hudToastEl);

    const actions = document.createElement('div');
    actions.className = 'sv-winter-actions';
    btnInteractEl = document.createElement('button');
    btnInteractEl.type = 'button';
    btnInteractEl.className = 'sv-winter-btn';
    btnInteractEl.textContent = '[E] 互动机关';
    btnInteractEl.addEventListener('click', () => triggerInteractE());

    btnRaiseEl = document.createElement('button');
    btnRaiseEl.type = 'button';
    btnRaiseEl.className = 'sv-winter-btn';
    btnRaiseEl.textContent = '[F] 举灯前探';
    btnRaiseEl.addEventListener('click', () => triggerToggleLanternF());

    actions.append(btnInteractEl, btnRaiseEl);
    rootEl.appendChild(actions);

    joyZoneEl = document.createElement('div');
    joyZoneEl.className = 'sv-winter-joy';
    joyZoneEl.title = '拖动摇杆或按 WASD 漫步雪道';
    joyKnobEl = document.createElement('div');
    joyKnobEl.className = 'sv-winter-joy-knob';
    joyZoneEl.appendChild(joyKnobEl);
    rootEl.appendChild(joyZoneEl);

    container.appendChild(rootEl);
  }

  function buildCoreThreeScene() {
    const sz = getViewportSize();
    const dpr = getDpr();

    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(dpr);
    renderer.setSize(sz.w, sz.h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1826');
    fog = new THREE.FogExp2('#122336', 0.072);
    scene.fog = fog;

    camera = new THREE.PerspectiveCamera(54, sz.w / sz.h, 0.06, 130);
    scene.add(camera);

    skyMesh = buildBlizzardSkyDome();
    scene.add(skyMesh);

    fogCurtains = buildWhiteoutFogCurtains();
    scene.add(fogCurtains.group);

    // Polar Midnight Blue Ambient (deep dark-indigo unlit snow & cliffs for dramatic warm-vs-cold contrast!)
    const hemi = new THREE.HemisphereLight('#385678', '#08101a', 0.34);
    scene.add(hemi);

    const moonFill = new THREE.DirectionalLight('#4a6d92', 0.24);
    moonFill.position.set(-8, 13, 6);
    scene.add(moonFill);

    // Single primary 1024×1024 SpotLight shadow caster (rich warm amber-crimson fire/lantern projection!)
    keySpotLight = new THREE.SpotLight('#ff7626', 28.0, 25.0, Math.PI * 0.44, 0.58, 1.5);
    keySpotLight.castShadow = true;
    keySpotLight.shadow.mapSize.set(1024, 1024);
    keySpotLight.shadow.camera.near = 0.35;
    keySpotLight.shadow.camera.far = 24.0;
    keySpotLight.shadow.bias = -0.0008;
    keySpotLight.shadow.normalBias = 0.025;
    keySpotTarget = new THREE.Object3D();
    scene.add(keySpotLight);
    scene.add(keySpotTarget);
    keySpotLight.target = keySpotTarget;

    // First-person held wind-tilted Cinnabar Palace Lantern (`opt/palace_lantern.glb`)
    heldRig = new THREE.Group();
    swingGroup = new THREE.Group();
    heldLanternMesh = models.palace_lantern.scene.clone(true);
    harmonizeWinterGlb(heldLanternMesh, {
      roughnessFloor: 0.45,
      metalnessCap: 0.86,
      inkRim: 0.04,
      castShadow: false,
      receiveShadow: false,
      preserveEmissive: true,
    });
    tunePalaceLanternMaterials(heldLanternMesh);
    heldTassel = heldLanternMesh.getObjectByName('Tassel');
    swingGroup.add(heldLanternMesh);

    // Offset warm lantern fill slightly forward/down + subtle rim highlight on flying roof & crimson tassel
    wickFillLight = new THREE.PointLight('#ff6218', 4.2, 11.0, 1.75);
    wickFillLight.position.set(-0.18, -0.22, -0.28);
    swingGroup.add(wickFillLight);

    const rimSelf = new THREE.PointLight('#ff7628', 1.15, 1.45, 2.0);
    rimSelf.position.set(-0.18, -0.08, 0.25);
    swingGroup.add(rimSelf);

    const halo = createWarmHaloSprite('rgba(255,154,56,0.72)', 'rgba(224,56,16,0.34)', 0.68, 0.78);
    halo.position.set(0, -0.18, -0.03);
    swingGroup.add(halo);
    heldRig.add(swingGroup);

    // Extended curved zitan wooden hand-pole reaching cleanly off-screen past the bottom-right corner even when raised!
    const hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.005, 0.0),
      new THREE.Vector3(0.04, 0.026, 0.02),
      new THREE.Vector3(0.16, -0.05, 0.10),
      new THREE.Vector3(0.38, -0.28, 0.26),
      new THREE.Vector3(0.86, -0.78, 0.58),
    ]);
    heldRig.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(hookCurve, 16, 0.009, 7, false),
        new THREE.MeshStandardMaterial({
          color: '#2e1b12',
          emissive: '#180a04',
          emissiveIntensity: 0.35,
          roughness: 0.68,
          metalness: 0.12,
        })
      )
    );
    camera.add(heldRig);

    sharedSnowTex = createSharedSnowGroundTexture();
    sharedBridgeTex = buildPineShadowBridgeTexture();
    sharedSlateTex = createCarvedSlateTexture();

    blizzard = buildGpuThreeLayerBlizzard(qualityMode);
    scene.add(blizzard.group);
  }

  function buildStoneScreenMesh(sealChar, openwork = false) {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      map: sharedSlateTex,
      color: '#5a6d80',
      roughness: 0.94,
      metalness: 0.04,
    });
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(openwork ? 1.24 : 1.36, 2.08, 0.18),
      stoneMat
    );
    slab.position.y = 1.08;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    // Carved snow-capped stone cornice top (`覆雪碑额`)
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(openwork ? 1.38 : 1.50, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ color: '#647b92', roughness: 0.92, metalness: 0.02 })
    );
    cap.position.y = 2.16;
    cap.receiveShadow = true;
    g.add(cap);

    const sealTex = createCinnabarSealTexture(sealChar);
    const sealMat = new THREE.MeshStandardMaterial({
      map: sealTex,
      transparent: true,
      roughness: 0.92,
      metalness: 0.02,
      depthWrite: false,
    });
    const sealPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), sealMat);
    sealPlate.position.set(0, 1.16, 0.094);
    g.add(sealPlate);

    const sealBack = sealPlate.clone();
    sealBack.position.z = -0.102;
    sealBack.rotation.y = Math.PI;
    g.add(sealBack);

    const glowRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.54, 0.18, 12),
      new THREE.MeshStandardMaterial({
        color: '#2d3b48',
        emissive: '#000000',
        roughness: 0.88,
      })
    );
    glowRing.position.y = 0.09;
    g.add(glowRing);

    return { group: g, baseRingMat: glowRing.material };
  }

  function buildLevelScene(levelIdx) {
    if (levelGroup) {
      scene.remove(levelGroup);
      disposeObject3D(levelGroup);
      levelGroup = null;
    }

    currentLevelIdx = THREE.MathUtils.clamp(levelIdx, 0, CHAPTER_META.levels.length - 1);
    const meta = CHAPTER_META.levels[currentLevelIdx];
    currentLevelId = meta.id;
    logicState = createInitialLevelState(currentLevelId);
    const spec = WINTER_LEVEL_SPECS[currentLevelId];

    fpv.x = spec.spawn.x;
    fpv.z = spec.spawn.z;
    fpv.yaw = fpv.targetYaw = spec.spawn.yaw;
    fpv.pitch = fpv.targetPitch = spec.spawn.pitch;
    fpv.walkCycle = 0;
    lanternRaisedAnim = 0;
    transitionTimer = 0;
    heldRig.visible = true;

    if (hudTitleEl) hudTitleEl.textContent = `${CHAPTER_META.title} · ${meta.id} ${meta.name}`;
    if (hudHintEl) hudHintEl.textContent = meta.hint;
    emitStatus(`【${meta.name}】${meta.hint}`, true);
    ctx.onLevelChange?.(currentLevelIdx, meta);

    levelGroup = new THREE.Group();
    levelGroup.name = `WinterLevel_${currentLevelId}`;
    levelGroup.add(buildLevelSnowTerrainMesh(currentLevelId, sharedSnowTex));

    levelRefs = { levelId: currentLevelId };

    // Shared atmospheric perimeter cliff rocks (1 single DrawCall via InstancedMesh!)
    const rockPlacements = [
      { pos: [-5.6, -0.3, 1.8], scale: [1.55, 1.5, 1.45], rotY: 0.4 },
      { pos: [-6.4, -0.2, -3.0], scale: [1.85, 1.8, 1.65], rotY: 1.1 },
      { pos: [-5.4, -0.3, -7.8], scale: [1.9, 1.75, 1.7], rotY: -0.5 },
      { pos: [5.6, -0.3, 1.6], scale: [1.55, 1.45, 1.45], rotY: -1.1 },
      { pos: [5.8, -0.2, -3.2], scale: [1.85, 1.8, 1.6], rotY: -0.45 },
      { pos: [5.4, -0.2, -8.2], scale: [1.95, 1.85, 1.7], rotY: 0.65 },
      { pos: [-1.8, -1.2, -12.4], scale: [2.2, 1.9, 1.8], rotY: 0.3 },
      { pos: [2.4, -1.3, -13.2], scale: [2.3, 2.0, 1.85], rotY: 1.8 },
    ];
    if (currentLevelId === '4-2') {
      // Right vertical snow-frosted cliff wall rocks for Mechanism B!
      rockPlacements.push(
        { pos: [3.65, 0.25, -4.6], scale: [1.35, 2.15, 1.55], rotY: -1.52 },
        { pos: [3.60, 0.25, -6.5], scale: [1.35, 2.15, 1.55], rotY: -1.60 }
      );
    }
    const rockInst = buildInstancedGlbMesh(models.cliff_rock, rockPlacements, {
      tint: '#6e87a0',
      roughnessFloor: 0.88,
      snowCover: 0.86,
      snowColor: '#9ab4ce',
      inkRim: 0.34,
      inkRimColor: '#060d16',
      castShadow: false,
      receiveShadow: true,
    });
    if (rockInst) levelGroup.add(rockInst);

    // Background framing pines (1 single DrawCall via InstancedMesh!)
    const bgPines = [
      { pos: [-4.6, -0.1, -1.8], scale: 1.08, rotY: 0.6 },
      { pos: [4.5, -0.1, 0.8], scale: 1.04, rotY: -1.8 },
      { pos: [-4.3, -0.2, -8.8], scale: 1.22, rotY: -0.7 },
      { pos: [4.4, -0.2, -9.4], scale: 1.20, rotY: 2.2 },
    ];
    const pineInst = buildInstancedGlbMesh(models.pine_winter, bgPines, {
      tint: '#7c90a4',
      roughnessFloor: 0.88,
      snowCover: 0.80,
      snowColor: '#9ab4ce',
      inkRim: 0.34,
      inkRimColor: '#060d16',
      castShadow: false,
      receiveShadow: false,
    });
    if (pineInst) levelGroup.add(pineInst);

    if (currentLevelId === '4-1') {
      blizzard.setBonfirePos(null);

      // Giant gnarled Hero Winter Pine on chasm brink (`castShadow = true`)
      const heroPine = models.pine_winter.scene.clone(true);
      harmonizeWinterGlb(heroPine, {
        tint: '#c0ceda',
        snowCover: 0.82,
        inkRim: 0.30,
        castShadow: true,
        receiveShadow: true,
      });
      heroPine.position.set(spec.pinePos.x, -0.06, spec.pinePos.z);
      heroPine.scale.setScalar(1.22);
      heroPine.rotation.y = 0.38;
      levelGroup.add(heroPine);

      // 3 Cinnabar Lantern Stone Plinths (`左 / 中 / 右提灯石墩`)
      const plinthMat = new THREE.MeshStandardMaterial({ color: '#64778a', roughness: 0.86 });
      levelRefs.plinthObjs = spec.plinths.map((p) => {
        const pg = new THREE.Group();
        pg.position.set(p.x, 0, p.z);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.96, 10), plinthMat);
        col.position.y = 0.48;
        col.receiveShadow = true;
        pg.add(col);

        const sealPlate = new THREE.Mesh(
          new THREE.PlaneGeometry(0.42, 0.42),
          new THREE.MeshStandardMaterial({
            map: createCinnabarSealTexture(p.seal),
            transparent: true,
            roughness: 0.92,
            depthWrite: false,
          })
        );
        sealPlate.rotation.x = -Math.PI / 2;
        sealPlate.position.y = 0.97;
        pg.add(sealPlate);
        levelGroup.add(pg);
        return { spec: p, group: pg };
      });

      // Live Dynamic Pine-Trunk Ground Shadow & Frost-Ink Bridge (Mechanism A)
      const bridgeGeo = new THREE.PlaneGeometry(1.75, 1.0);
      bridgeGeo.translate(0, 0.5, 0);
      bridgeGeo.rotateX(-Math.PI / 2);
      const bridgeMat = new THREE.MeshBasicMaterial({
        map: sharedBridgeTex,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        color: '#1b2a3a',
      });
      const shadowRibbon = new THREE.Mesh(bridgeGeo, bridgeMat);
      shadowRibbon.position.set(spec.pinePos.x, 0.08, spec.pinePos.z);
      levelGroup.add(shadowRibbon);
      levelRefs.shadowRibbon = shadowRibbon;

      // Opposite Bank Stone Pavilion & Warm Goal Beacon
      const pav = models.pavilion.scene.clone(true);
      harmonizeWinterGlb(pav, {
        tint: '#c8d6e4',
        snowCover: 0.86,
        inkRim: 0.26,
        castShadow: false,
        receiveShadow: true,
      });
      pav.position.set(spec.goalBeacon.x, 0.22, spec.goalBeacon.z - 0.85);
      pav.scale.setScalar(1.05);
      pav.rotation.y = 0.15;
      levelGroup.add(pav);

      const beaconHalo = createWarmHaloSprite('rgba(255,196,118,0.92)', 'rgba(228,74,32,0.44)', 1.65, 0.9);
      beaconHalo.position.set(spec.goalBeacon.x, 1.35, spec.goalBeacon.z);
      levelGroup.add(beaconHalo);
      levelRefs.goalHalo = beaconHalo;
    } else if (currentLevelId === '4-2') {
      // Stone Bonfire Brazier + Wind-Whipped / Wind-Stabilized Fire & Sparks
      const bfPos = new THREE.Vector3(spec.bonfirePos.x, 0, spec.bonfirePos.z);
      const brazier = models.bonfire_brazier.scene.clone(true);
      harmonizeWinterGlb(brazier, {
        tint: '#ded8ce',
        snowCover: 0.25,
        inkRim: 0.22,
        castShadow: false,
        receiveShadow: true,
      });
      brazier.position.copy(bfPos);
      brazier.scale.setScalar(1.12);
      levelGroup.add(brazier);

      const fireFx = buildAnimatedWindBonfire();
      fireFx.group.position.copy(bfPos);
      fireFx.group.scale.setScalar(1.12);
      levelGroup.add(fireFx.group);
      levelRefs.fireFx = fireFx;
      levelRefs.fireLightWorld = bfPos.clone().add(new THREE.Vector3(0.08, 1.35, 0));
      blizzard.setBonfirePos(levelRefs.fireLightWorld);

      const fireOmni = new THREE.PointLight('#ff6e1e', 18.0, 16.0, 1.65);
      fireOmni.position.copy(levelRefs.fireLightWorld);
      levelGroup.add(fireOmni);
      levelRefs.fireOmni = fireOmni;

      // Warm amber hearth snow-glow pool around the brazier base (matches v2 fiery amber snow contrast!)
      const snowPool = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 6.8),
        new THREE.MeshBasicMaterial({
          map: createWarmHaloSprite('rgba(255,124,28,0.52)', 'rgba(214,52,12,0.20)', 1, 1).material.map,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      snowPool.rotation.x = -Math.PI / 2;
      snowPool.position.set(bfPos.x + 0.15, 0.05, bfPos.z - 0.15);
      levelGroup.add(snowPool);

      // Two Rotatable Stone Wind-Screens (`西屏 / 北屏`)
      levelRefs.windScreens = spec.screens.map((s) => {
        const built = buildStoneScreenMesh(s.seal, false);
        built.group.position.set(s.x, 0, s.z);
        built.group.rotation.y = s.anglesRad[0];
        levelGroup.add(built.group);
        return { spec: s, ...built, currentRotY: s.anglesRad[0] };
      });

      // Front Pine (casts Mechanism A ground shadow when bonfire stabilizes) + Side Pine (casts Mechanism B cliff shadow)
      const frontPine = models.pine_winter.scene.clone(true);
      harmonizeWinterGlb(frontPine, { snowCover: 0.80, castShadow: true, receiveShadow: true });
      frontPine.position.set(spec.frontPinePos.x, -0.05, spec.frontPinePos.z);
      frontPine.scale.setScalar(1.08);
      levelGroup.add(frontPine);

      const sidePine = models.pine_winter.scene.clone(true);
      harmonizeWinterGlb(sidePine, { snowCover: 0.84, castShadow: true, receiveShadow: true });
      sidePine.position.set(spec.sidePinePos.x, -0.18, spec.sidePinePos.z);
      sidePine.scale.setScalar(1.02);
      sidePine.rotation.y = -1.45;
      levelGroup.add(sidePine);

      // Front Span Shadow Bridge A (`雪道前段松影`)
      const frontGeo = new THREE.PlaneGeometry(1.75, 3.8);
      frontGeo.rotateX(-Math.PI / 2);
      const frontMat = new THREE.MeshBasicMaterial({
        map: sharedBridgeTex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        color: '#1b2b3b',
      });
      const frontBridge = new THREE.Mesh(frontGeo, frontMat);
      frontBridge.position.set(1.05, 0.10, -2.35);
      frontBridge.rotation.y = -0.38;
      levelGroup.add(frontBridge);
      levelRefs.frontBridge = frontBridge;

      // Right Vertical Snow Cliff Wall + Projected Pine Side-Branch Shadow B (`右侧覆雪直立岩壁`)
      const cliffWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 3.8, 4.4),
        new THREE.MeshStandardMaterial({ color: '#c4d7ea', roughness: 0.90 })
      );
      cliffWall.position.set(2.92, 1.35, -5.55);
      cliffWall.receiveShadow = true;
      levelGroup.add(cliffWall);

      const cliffShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(4.1, 2.2),
        new THREE.MeshBasicMaterial({
          map: sharedBridgeTex,
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          color: '#13202e',
        })
      );
      cliffShadow.position.set(2.68, 1.32, -5.55);
      cliffShadow.rotation.y = -Math.PI / 2;
      cliffShadow.rotation.z = Math.PI / 2;
      levelGroup.add(cliffShadow);
      levelRefs.cliffShadow = cliffShadow;

      const cliffLedge = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 4.0),
        new THREE.MeshBasicMaterial({
          map: sharedBridgeTex,
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          color: '#22384e',
        })
      );
      cliffLedge.rotateX(-Math.PI / 2);
      cliffLedge.position.set(1.82, 0.16, -5.65);
      levelGroup.add(cliffLedge);
      levelRefs.cliffLedge = cliffLedge;

      // Snow-Peak Mountain Gate Beacon
      const gateHalo = createWarmHaloSprite('rgba(255,200,122,0.94)', 'rgba(226,76,34,0.45)', 1.85, 0.92);
      gateHalo.position.set(spec.goalGate.x, 1.5, spec.goalGate.z);
      levelGroup.add(gateHalo);
      levelRefs.goalHalo = gateHalo;
    } else if (currentLevelId === '4-3') {
      // Central Blazing Altar Bonfire (`雪巅古坛中央篝火`)
      const bfPos = new THREE.Vector3(spec.bonfirePos.x, 0, spec.bonfirePos.z);
      const brazier = models.bonfire_brazier.scene.clone(true);
      harmonizeWinterGlb(brazier, { tint: '#e2dcd2', snowCover: 0.20, castShadow: false, receiveShadow: true });
      brazier.position.copy(bfPos);
      brazier.scale.setScalar(1.18);
      levelGroup.add(brazier);

      const fireFx = buildAnimatedWindBonfire();
      fireFx.group.position.copy(bfPos);
      fireFx.group.scale.setScalar(1.22);
      levelGroup.add(fireFx.group);
      levelRefs.fireFx = fireFx;
      levelRefs.fireLightWorld = bfPos.clone().add(new THREE.Vector3(0.05, 1.42, 0));
      blizzard.setBonfirePos(levelRefs.fireLightWorld);

      const fireOmni = new THREE.PointLight('#ff8a38', 26.0, 22.0, 1.65);
      fireOmni.position.copy(levelRefs.fireLightWorld);
      levelGroup.add(fireOmni);
      levelRefs.fireOmni = fireOmni;

      // 3 Openwork Carved Pine-Stone Screens (`三面雕有松石镂空的石屏`)
      levelRefs.openworkScreens = spec.screens.map((s) => {
        const built = buildStoneScreenMesh(s.seal, true);
        built.group.position.set(s.x, 0, s.z);
        built.group.rotation.y = s.anglesRad[0];
        levelGroup.add(built.group);
        return { spec: s, ...built, currentRotY: s.anglesRad[0] };
      });

      // Altar-Side Bronze Lantern Pillar & Hook (`坛侧铜钩`)
      const hookPillar = new THREE.Group();
      hookPillar.position.set(spec.bronzeHook.x, 0, spec.bronzeHook.z);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.14, 1.75, 8),
        new THREE.MeshStandardMaterial({ color: '#4c3a28', roughness: 0.55, metalness: 0.65 })
      );
      post.position.y = 0.875;
      hookPillar.add(post);
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.06, 0.06),
        post.material
      );
      arm.position.set(-0.20, 1.68, 0);
      hookPillar.add(arm);

      const hookLantern = models.palace_lantern.scene.clone(true);
      harmonizeWinterGlb(hookLantern, { roughnessFloor: 0.45, metalnessCap: 0.85, inkRim: 0.04, castShadow: false });
      tunePalaceLanternMaterials(hookLantern);
      hookLantern.position.set(-0.38, 1.46, 0);
      hookLantern.scale.setScalar(0.88);
      hookLantern.visible = false;
      hookPillar.add(hookLantern);
      levelGroup.add(hookPillar);
      levelRefs.hookLanternMesh = hookLantern;

      // Giant Wind-Snow Spirit-Wall (`风雪照壁`, split into left & right sliding ink-portal doors!)
      const wallPainter = createSpiritWallShadowPainter();
      levelRefs.wallPainter = wallPainter;

      const makeDoorHalf = (isLeft) => {
        const geo = new THREE.BoxGeometry(3.6, 4.3, 0.28);
        const uvAttr = geo.attributes.uv;
        for (let i = 0; i < uvAttr.count; i++) {
          const u = uvAttr.getX(i);
          uvAttr.setX(i, isLeft ? u * 0.5 : 0.5 + u * 0.5);
        }
        const mat = new THREE.MeshStandardMaterial({
          map: wallPainter.texture,
          roughness: 0.86,
          metalness: 0.04,
        });
        const door = new THREE.Mesh(geo, mat);
        door.position.set(isLeft ? -1.8 : 1.8, 2.12, spec.spiritWallZ);
        door.receiveShadow = true;
        levelGroup.add(door);
        return door;
      };
      levelRefs.leftWallDoor = makeDoorHalf(true);
      levelRefs.rightWallDoor = makeDoorHalf(false);
      levelRefs.doorSlide = 0;

      // Snow-Peak Ancient Painting Desk (`雪巅古画案`) behind the Spirit-Wall!
      const deskGroup = new THREE.Group();
      deskGroup.position.set(spec.paintingDesk.x, 0.22, spec.paintingDesk.z);
      const woodMat = new THREE.MeshStandardMaterial({ color: '#3c271c', roughness: 0.72, metalness: 0.12 });
      const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.10, 0.86), woodMat);
      tableTop.position.y = 0.84;
      tableTop.receiveShadow = true;
      deskGroup.add(tableTop);

      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.82, 0.72), woodMat);
      legL.position.set(-0.76, 0.41, 0);
      const legR = legL.clone();
      legR.position.x = 0.76;
      deskGroup.add(legL, legR);

      // Unfurled Song raw-Xuan painting scroll on the desk
      const scrollPaper = new THREE.Mesh(
        new THREE.PlaneGeometry(1.36, 0.52),
        new THREE.MeshBasicMaterial({ color: '#efe4cf' })
      );
      scrollPaper.rotation.x = -Math.PI / 2;
      scrollPaper.position.set(0, 0.896, 0);
      deskGroup.add(scrollPaper);

      // Resting Cinnabar Palace Lantern on the desk (revealed when returned!)
      const deskLantern = models.palace_lantern.scene.clone(true);
      harmonizeWinterGlb(deskLantern, { roughnessFloor: 0.45, metalnessCap: 0.85, inkRim: 0.04, castShadow: false });
      tunePalaceLanternMaterials(deskLantern);
      deskLantern.position.set(0.42, 1.24, 0.06);
      deskLantern.scale.setScalar(0.84);
      deskLantern.visible = false;
      deskGroup.add(deskLantern);
      levelRefs.deskLanternMesh = deskLantern;

      const deskHalo = createWarmHaloSprite('rgba(255,204,128,0.9)', 'rgba(224,78,36,0.42)', 1.5, 0.88);
      deskHalo.position.set(0, 1.28, 0);
      deskGroup.add(deskHalo);
      levelGroup.add(deskGroup);
    }

    scene.add(levelGroup);
    syncFpvCamera(1);
    emitTrailIfMoved(true);
  }

  function findNearestInteractable() {
    if (logicState.completed) return null;
    const spec = WINTER_LEVEL_SPECS[currentLevelId];

    if (currentLevelId === '4-1') {
      let best = null;
      let bestD = 1.75;
      for (const p of spec.plinths) {
        const d = Math.hypot(fpv.x - p.x, fpv.z - p.z);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (!best) return null;
      if (best.isCorrect) {
        if (logicState.bridgeCondensed) {
          return { type: 'info', seal: best.seal, label: '松影已凝成雪桥——径直踏影渡壑' };
        }
        if (!logicState.lanternRaised) {
          return { type: 'need_raise', plinth: best, seal: best.seal, label: '[F] 高举宫灯前探，引松影触达对岸' };
        }
        return { type: 'condense_plinth', plinth: best, seal: '印', label: '[E] 叩印暂挂凝影 · 化松影为实桥' };
      }
      return { type: 'wrong_plinth', plinth: best, seal: best.seal, label: `[E] 试探${best.label}` };
    }

    if (currentLevelId === '4-2') {
      let best = null;
      let bestD = 1.90;
      for (let i = 0; i < spec.screens.length; i++) {
        const s = spec.screens[i];
        const d = Math.hypot(fpv.x - s.x, fpv.z - s.z);
        if (d < bestD) {
          bestD = d;
          const act = i === 0 ? 'rotate_west_screen' : 'rotate_north_screen';
          const aligned = (i === 0 ? logicState.westAngle : logicState.northAngle) === 1;
          best = {
            type: 'action',
            actionId: act,
            seal: s.seal,
            label: aligned ? `[E] ${s.label}（已正挡朔风）` : `[E] 推动${s.label}挡风定火`,
          };
        }
      }
      const dTerr = Math.hypot(fpv.x - spec.sideTerrace.x, fpv.z - spec.sideTerrace.z);
      if (dTerr < Math.min(1.65, bestD)) {
        if (!logicState.bonfireStable) {
          best = { type: 'info', seal: '台', label: '篝火未定，前段松影尚散——先回炉旁转正双屏' };
        } else if (!logicState.lanternRaised) {
          best = { type: 'raise_on_terrace', seal: '灯', label: '[F / E] 高举宫灯补投右侧覆雪峭壁松影' };
        } else {
          best = { type: 'info', seal: '渡', label: '火灯双影已接——循前段松影与峭壁侧影入山门' };
        }
      }
      return best;
    }

    if (currentLevelId === '4-3') {
      let best = null;
      let bestD = 1.95;
      if (logicState.portalOpen) {
        const dDesk = Math.hypot(fpv.x - spec.paintingDesk.x, fpv.z - spec.paintingDesk.z);
        if (dDesk < bestD) {
          bestD = dDesk;
          best = {
            type: 'action',
            actionId: 'return_lantern_to_desk',
            seal: '归',
            label: '[E] 亲手将朱砂宫灯放回雪巅古画案 · 岁终归卷',
          };
        }
      }
      for (let i = 0; i < spec.screens.length; i++) {
        const s = spec.screens[i];
        const d = Math.hypot(fpv.x - s.x, fpv.z - s.z);
        if (d < Math.min(1.85, bestD)) {
          bestD = d;
          const curVal = logicState[`screen${i}`];
          best = {
            type: 'action',
            actionId: `rotate_screen_${i}`,
            seal: s.seal,
            label: curVal === 1 ? `[E] ${s.label}（影已正位）` : `[E] 转动${s.label}拼合寒松影`,
          };
        }
      }
      const dHook = Math.hypot(fpv.x - spec.bronzeHook.x, fpv.z - spec.bronzeHook.z);
      if (dHook < Math.min(1.85, bestD)) {
        bestD = dHook;
        best = {
          type: 'action',
          actionId: 'toggle_hook_lantern',
          seal: '钩',
          label: logicState.hookLantern
            ? '[E] 取下坛侧铜钩宫灯'
            : '[E] 将朱砂宫灯挂上坛侧铜钩补齐侧光',
        };
      }
      return best;
    }

    return null;
  }

  function triggerToggleLanternF() {
    if (!mounted || disposed || logicState.completed) return;
    if (currentLevelId === '4-1' || currentLevelId === '4-2') {
      const prevCliff = logicState.cliffShadowCondensed;
      logicState = applyAction(currentLevelId, logicState, 'toggle_lantern');
      if (currentLevelId === '4-2' && !prevCliff && logicState.cliffShadowCondensed) {
        emitStatus('火灯双影无缝相接，可踏影越寒渊入雪巅山门', true);
      } else {
        emitStatus(logicState.lanternRaised ? '高举朱砂宫灯前探，枯松长影随光伸展' : '收灯护火，敛光入怀', false);
      }
    } else {
      // In 4-3, allow cosmetic/light raise inspection too
      logicState = { ...logicState, lanternRaised: !logicState.lanternRaised };
    }
  }

  function triggerInteractE() {
    if (!mounted || disposed || logicState.completed) return;
    const target = findNearestInteractable();
    if (!target) return;

    if (target.type === 'need_raise') {
      triggerToggleLanternF();
      emitStatus('宫灯高举，枯松主干长影已斜跨雪壑——再按 [E] 叩印凝桥', true);
      return;
    }
    if (target.type === 'condense_plinth') {
      logicState = { ...logicState, zone: 'plinth_left' };
      logicState = applyAction('4-1', logicState, 'condense_plinth');
      emitStatus('松影凝雪，可渡', true);
      return;
    }
    if (target.type === 'wrong_plinth') {
      emitStatus(
        target.plinth.id === 'plinth_center'
          ? '寒中位松影直落断崖，未及对岸石阶——试寻左首朔风石墩'
          : '东崖位松影斜偏西壁，难搭彼岸——试寻左首朔风石墩',
        true
      );
      return;
    }
    if (target.type === 'raise_on_terrace') {
      if (!logicState.lanternRaised) {
        logicState = applyAction('4-2', logicState, 'toggle_lantern');
      }
      if (logicState.cliffShadowCondensed) {
        emitStatus('火灯双影无缝相接，可踏影越寒渊入雪巅山门', true);
      }
      return;
    }
    if (target.type === 'action') {
      const prevStable = logicState.bonfireStable;
      const prevPortal = logicState.portalOpen;
      logicState = applyAction(currentLevelId, logicState, target.actionId);

      if (currentLevelId === '4-2' && !prevStable && logicState.bonfireStable) {
        emitStatus('双屏定风，炉火腾跃！前段松影已凝，速登右侧石台举灯 [F]', true);
      } else if (currentLevelId === '4-3' && !prevPortal && logicState.portalOpen) {
        emitStatus('《雪景寒林》苍松巨影合璧，照壁墨门洞开——携灯归雪巅古画案 [E]', true);
      } else if (currentLevelId === '4-3' && logicState.completed) {
        heldRig.visible = false;
        if (levelRefs?.deskLanternMesh) levelRefs.deskLanternMesh.visible = true;
        if (levelRefs?.hookLanternMesh) levelRefs.hookLanternMesh.visible = false;
        emitStatus('孤灯归案，四季墨迹入卷', true);
        if (!chapterCompletedFired) {
          chapterCompletedFired = true;
          transitionTimer = 0.65;
        }
      }
    }
  }

  function syncFpvCamera(dt) {
    const k = Math.min(1, dt * 13);
    fpv.yaw += (fpv.targetYaw - fpv.yaw) * k;
    fpv.pitch += (fpv.targetPitch - fpv.pitch) * k;
    const bob = prefersReducedMotion ? 0 : Math.sin(fpv.walkCycle) * 0.012;
    const groundY = levelTerrainHeight(currentLevelId, logicState, fpv.x, fpv.z);
    camera.position.set(fpv.x, groundY + 1.62 + bob, fpv.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = fpv.yaw;
    camera.rotation.x = fpv.pitch;
    camera.updateMatrixWorld(true);
  }

  function updateSimulation(dt) {
    elapsed += dt;

    // 1. Steady zero-motion-sickness first-person walk (`WASD` / Arrows / touch thumbstick)
    let fwd = -joyVec.y;
    let strafe = joyVec.x;
    if (keys.KeyW || keys.ArrowUp) fwd += 1;
    if (keys.KeyS || keys.ArrowDown) fwd -= 1;
    if (keys.KeyA || keys.ArrowLeft) strafe -= 1;
    if (keys.KeyD || keys.ArrowRight) strafe += 1;

    if (!logicState.completed && (Math.abs(fwd) > 0.02 || Math.abs(strafe) > 0.02)) {
      const mag = Math.max(1, Math.hypot(fwd, strafe));
      fwd /= mag;
      strafe /= mag;
      const spd = 2.48;
      const sinY = Math.sin(fpv.yaw);
      const cosY = Math.cos(fpv.yaw);
      const dx = (-sinY * fwd + cosY * strafe) * spd * dt;
      const dz = (-cosY * fwd - sinY * strafe) * spd * dt;

      if (canWalkAt(currentLevelId, logicState, fpv.x + dx, fpv.z + dz)) {
        fpv.x += dx;
        fpv.z += dz;
      } else if (canWalkAt(currentLevelId, logicState, fpv.x + dx, fpv.z)) {
        fpv.x += dx;
      } else if (canWalkAt(currentLevelId, logicState, fpv.x, fpv.z + dz)) {
        fpv.z += dz;
      }
      fpv.walkCycle += dt * 6.8;
      emitTrailIfMoved(false);
    }

    // Sync spatial zones from live player position
    if (currentLevelId === '4-1' && !logicState.completed) {
      for (const p of WINTER_LEVEL_SPECS['4-1'].plinths) {
        if (Math.hypot(fpv.x - p.x, fpv.z - p.z) < 1.55) {
          logicState.zone = p.id;
        }
      }
      const g = WINTER_LEVEL_SPECS['4-1'].goalBeacon;
      if (logicState.bridgeCondensed && Math.hypot(fpv.x - g.x, fpv.z - g.z) < g.radius) {
        logicState = applyAction('4-1', logicState, 'cross_shadow_bridge');
        emitStatus('已踏松影登临彼岸寒亭 · 步入狂风峡谷', true);
        transitionTimer = 0.45;
      }
    } else if (currentLevelId === '4-2' && !logicState.completed) {
      const st = WINTER_LEVEL_SPECS['4-2'].sideTerrace;
      const onTerr = Math.hypot(fpv.x - st.x, fpv.z - st.z) < st.radius;
      if (onTerr && logicState.zone !== 'side_terrace') {
        const prevCliff = logicState.cliffShadowCondensed;
        logicState = applyAction('4-2', logicState, 'move_side_terrace');
        if (!prevCliff && logicState.cliffShadowCondensed) {
          emitStatus('火灯双影无缝相接，可踏影越寒渊入雪巅山门', true);
        }
      } else if (!onTerr && fpv.z > -0.7 && logicState.zone === 'side_terrace') {
        logicState = applyAction('4-2', logicState, 'move_hearth_yard');
      }
      const g = WINTER_LEVEL_SPECS['4-2'].goalGate;
      if (
        logicState.bonfireStable &&
        logicState.cliffShadowCondensed &&
        Math.hypot(fpv.x - g.x, fpv.z - g.z) < g.radius
      ) {
        logicState = applyAction('4-2', logicState, 'cross_to_mountain_gate');
        emitStatus('已越寒渊火灯双影 · 登临雪巅古坛', true);
        transitionTimer = 0.45;
      }
    }

    // Handle smooth level advancement & chapter completion callback
    if (transitionTimer > 0) {
      transitionTimer -= dt;
      if (transitionTimer <= 0) {
        transitionTimer = 0;
        if (currentLevelIdx < 2 && logicState.completed) {
          buildLevelScene(currentLevelIdx + 1);
          return;
        }
        if (currentLevelIdx === 2 && logicState.completed && chapterCompletedFired) {
          ctx.onChapterComplete?.({
            chapterId: 'winter',
            completedLevels: ['4-1', '4-2', '4-3'],
          });
        }
      }
    }

    syncFpvCamera(dt);

    // 2. Compute live shadow projection & local blizzard intensity
    const raisedTarget = logicState.lanternRaised ? 1.0 : 0.0;
    lanternRaisedAnim += (raisedTarget - lanternRaisedAnim) * Math.min(1, dt * 7.0);
    const proj = computeShadowProjection(currentLevelId, logicState, fpv, lanternRaisedAnim);
    const storm = proj.stormIntensity;

    // 3. Held 16° wind-tilted Palace Lantern & whipping vermilion silk tassel
    const stepX = prefersReducedMotion ? 0 : Math.cos(fpv.walkCycle * 0.5) * 0.006;
    const stepY = prefersReducedMotion ? 0 : Math.abs(Math.sin(fpv.walkCycle)) * 0.006;
    // Keep raised lantern positioned cleanly in lower-right foreground so the wooden pole always exits bottom-right edge!
    heldRig.position.set(
      THREE.MathUtils.lerp(0.33, 0.24, lanternRaisedAnim) + stepX,
      THREE.MathUtils.lerp(0.03, 0.11, lanternRaisedAnim) - stepY,
      THREE.MathUtils.lerp(-0.68, -0.84, lanternRaisedAnim)
    );
    heldRig.rotation.set(0.05 - lanternRaisedAnim * 0.05, -0.28 + lanternRaisedAnim * 0.08, 0);

    const gust =
      Math.sin(elapsed * 2.4) * 0.5 +
      Math.sin(elapsed * 5.6) * 0.3 +
      Math.cos(elapsed * 8.9) * 0.2;
    const lanternTiltDeg = THREE.MathUtils.lerp(5.0, 16.5, storm) + gust * (1.2 + storm * 3.4);
    swingGroup.rotation.z = THREE.MathUtils.degToRad(lanternTiltDeg);
    swingGroup.rotation.x = THREE.MathUtils.degToRad(3.2 + storm * 4.2 + Math.cos(elapsed * 3.1) * 1.4);
    if (heldTassel) {
      const tasselDeg = THREE.MathUtils.lerp(9.0, 36.0, storm) + Math.sin(elapsed * 8.2) * (2.5 + storm * 6.0);
      heldTassel.rotation.z = THREE.MathUtils.degToRad(tasselDeg);
      heldTassel.rotation.x = THREE.MathUtils.degToRad(5.0 + storm * 6.5);
    }

    camera.updateMatrixWorld(true);
    heldLanternWorld.copy(coreLocal).applyMatrix4(swingGroup.matrixWorld);
    wickFillLight.intensity = THREE.MathUtils.lerp(3.2, 6.2, lanternRaisedAnim);

    // Forward-offset projection origin so keySpotLight never back-illuminates or bleaches the held lantern mesh!
    const spotOrigin = heldLanternWorld.clone();
    spotOrigin.x -= Math.sin(fpv.yaw) * 0.42;
    spotOrigin.z -= Math.cos(fpv.yaw) * 0.42;

    // 4. Update level-specific 3D puzzle visuals & aim the single 1024×1024 shadow-casting SpotLight!
    if (currentLevelId === '4-1' && levelRefs?.shadowRibbon) {
      const rib = levelRefs.shadowRibbon;
      rib.scale.y = proj.shadowReach;
      rib.rotation.y = proj.shadowAngleY + Math.PI;
      if (proj.bridgeActive) {
        rib.material.color.set('#2c445c');
        rib.material.opacity = 0.94;
      } else if (proj.alignment > 0.72) {
        rib.material.color.set('#4c382e');
        rib.material.opacity = 0.85;
      } else {
        rib.material.color.set('#162330');
        rib.material.opacity = 0.62;
      }
      const sp = WINTER_LEVEL_SPECS['4-1'];
      keySpotLight.position.copy(spotOrigin);
      keySpotLight.intensity = THREE.MathUtils.lerp(18.0, 34.0, lanternRaisedAnim);
      keySpotTarget.position.set(sp.pinePos.x, 0.7, sp.pinePos.z - 1.2);
    } else if (currentLevelId === '4-2' && levelRefs) {
      levelRefs.fireFx.update(elapsed, storm);
      levelRefs.fireOmni.intensity = logicState.bonfireStable
        ? 14.5 + Math.sin(elapsed * 8.0) * 1.4
        : 8.5 + Math.sin(elapsed * 19.0) * 3.5;

      // Smoothly animate rotating stone wind-screens
      const angles = [logicState.westAngle, logicState.northAngle];
      levelRefs.windScreens.forEach((ws, idx) => {
        const targetY = ws.spec.anglesRad[angles[idx]];
        ws.currentRotY += (targetY - ws.currentRotY) * Math.min(1, dt * 8.5);
        ws.group.rotation.y = ws.currentRotY;
        ws.baseRingMat.emissive.set(angles[idx] === 1 ? '#922a1a' : '#000000');
      });

      levelRefs.frontBridge.material.opacity = logicState.bonfireStable ? 0.92 : 0.16 + Math.sin(elapsed * 14) * 0.06;
      levelRefs.frontBridge.material.color.set(logicState.bonfireStable ? '#273f56' : '#15202c');
      levelRefs.cliffShadow.material.opacity = proj.cliffStrength * 0.88;
      levelRefs.cliffLedge.material.opacity = logicState.cliffShadowCondensed ? 0.90 : proj.cliffStrength * 0.35;

      const sp = WINTER_LEVEL_SPECS['4-2'];
      if (logicState.zone === 'side_terrace' && lanternRaisedAnim > 0.3) {
        keySpotLight.position.copy(spotOrigin);
        keySpotLight.intensity = 24.0;
        keySpotTarget.position.set(2.8, 1.2, -5.2);
      } else {
        keySpotLight.position.copy(levelRefs.fireLightWorld);
        keySpotLight.intensity = logicState.bonfireStable ? 26.0 : 14.0;
        keySpotTarget.position.set(sp.frontPinePos.x + 0.4, 0.5, sp.frontPinePos.z - 1.5);
      }
    } else if (currentLevelId === '4-3' && levelRefs) {
      levelRefs.fireFx.update(elapsed, storm);
      const notches = [logicState.screen0, logicState.screen1, logicState.screen2];
      levelRefs.openworkScreens.forEach((os, idx) => {
        const targetY = os.spec.anglesRad[notches[idx]];
        os.currentRotY += (targetY - os.currentRotY) * Math.min(1, dt * 8.5);
        os.group.rotation.y = os.currentRotY;
        os.baseRingMat.emissive.set(notches[idx] === 1 ? '#962c1c' : '#000000');
      });

      const showHookLantern = logicState.hookLantern && !logicState.portalOpen;
      levelRefs.hookLanternMesh.visible = showHookLantern;
      if (!logicState.completed) {
        heldRig.visible = !showHookLantern;
      }

      levelRefs.wallPainter.redraw(
        logicState.screen0,
        logicState.screen1,
        logicState.screen2,
        logicState.hookLantern || logicState.portalOpen,
        logicState.portalOpen
      );

      const targetSlide = logicState.portalOpen ? 1.62 : 0.0;
      levelRefs.doorSlide += (targetSlide - levelRefs.doorSlide) * Math.min(1, dt * 3.8);
      levelRefs.leftWallDoor.position.x = -1.8 - levelRefs.doorSlide;
      levelRefs.rightWallDoor.position.x = 1.8 + levelRefs.doorSlide;

      keySpotLight.position.copy(levelRefs.fireLightWorld);
      keySpotLight.intensity = 42.0;
      keySpotTarget.position.set(0, 1.6, WINTER_LEVEL_SPECS['4-3'].spiritWallZ);
    }

    // 5. Update polar-night fog, sky, 15m whiteout curtains & 3-layer GPU 40° blizzard
    fog.density = THREE.MathUtils.lerp(0.048, 0.088, storm);
    skyMesh.material.uniforms.u_time.value = elapsed;
    fogCurtains.update(elapsed, storm);
    blizzard.update(dt, elapsed, storm, heldLanternWorld, fpv.z);

    // 6. Sync HUD reticle, cinnabar seal prompt & action button states
    currentInteractTarget = findNearestInteractable();
    if (reticleEl) reticleEl.classList.toggle('active', Boolean(currentInteractTarget));
    if (hudPromptEl) {
      if (currentInteractTarget) {
        hudPromptEl.innerHTML = `<span class="sv-winter-seal-badge">${currentInteractTarget.seal}</span><span>${currentInteractTarget.label}</span>`;
        hudPromptEl.classList.add('visible');
      } else {
        hudPromptEl.classList.remove('visible');
      }
    }
    if (btnRaiseEl) {
      btnRaiseEl.classList.toggle('lit', Boolean(logicState.lanternRaised));
      btnRaiseEl.textContent = logicState.lanternRaised ? '[F] 收灯护火' : '[F] 举灯前探';
    }
    if (btnInteractEl) {
      btnInteractEl.classList.toggle('lit', Boolean(currentInteractTarget));
    }
  }

  function renderFrame() {
    renderer.render(scene, camera);
    lastDrawCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
  }

  function tick(now) {
    if (disposed || !mounted) return;
    rafId = requestAnimationFrame(tick);
    const rawDt = lastNow > 0 ? (now - lastNow) * 0.001 : 0.016;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    const t0 = performance.now();
    updateSimulation(dt);
    renderFrame();
    const ms = performance.now() - t0;
    recentFrameMs.push(ms);
    if (recentFrameMs.length > 60) recentFrameMs.shift();

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys[e.code] = true;
    if (!e.repeat) {
      if (e.code === 'KeyF') triggerToggleLanternF();
      else if (e.code === 'KeyE') triggerInteractE();
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  }
  function onKeyUp(e) {
    keys[e.code] = false;
  }
  function onWindowBlur() {
    for (const k of Object.keys(keys)) keys[k] = false;
  }

  function handleResize() {
    if (!renderer || !camera || disposed) return;
    const sz = getViewportSize();
    const dpr = getDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(sz.w, sz.h, false);
    camera.aspect = sz.w / sz.h;
    camera.updateProjectionMatrix();
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('resize', handleResize);

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => handleResize());
      resizeObserver.observe(rootEl);
    }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      lookDrag = { active: true, pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!lookDrag.active || lookDrag.pointerId !== e.pointerId) return;
      const dx = e.clientX - lookDrag.lastX;
      const dy = e.clientY - lookDrag.lastY;
      lookDrag.lastX = e.clientX;
      lookDrag.lastY = e.clientY;
      fpv.targetYaw -= dx * 0.0042;
      fpv.targetPitch = THREE.MathUtils.clamp(fpv.targetPitch - dy * 0.0036, -0.52, 0.56);
    });
    const endLook = (e) => {
      if (!lookDrag.active || lookDrag.pointerId !== e.pointerId) return;
      lookDrag.active = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
    };
    canvas.addEventListener('pointerup', endLook);
    canvas.addEventListener('pointercancel', endLook);

    // Lightweight touch/pointer virtual joystick
    joyZoneEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      joyVec.active = true;
      joyVec.pointerId = e.pointerId;
      try {
        joyZoneEl.setPointerCapture(e.pointerId);
      } catch {}
    });
    joyZoneEl.addEventListener('pointermove', (e) => {
      if (!joyVec.active || joyVec.pointerId !== e.pointerId) return;
      const r = joyZoneEl.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      const maxR = r.width * 0.38;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dy = (dy / d) * maxR;
      }
      joyVec.x = dx / maxR;
      joyVec.y = dy / maxR;
      joyKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    });
    const endJoy = (e) => {
      if (!joyVec.active || joyVec.pointerId !== e.pointerId) return;
      joyVec.active = false;
      joyVec.x = 0;
      joyVec.y = 0;
      joyKnobEl.style.transform = 'translate(0px, 0px)';
      try {
        joyZoneEl.releasePointerCapture(e.pointerId);
      } catch {}
    };
    joyZoneEl.addEventListener('pointerup', endJoy);
    joyZoneEl.addEventListener('pointercancel', endJoy);
  }

  return {
    async mount(startLevelIdx = 0) {
      if (mounted) return;
      disposed = false;
      buildDOM();
      emitStatus('展卷载入范宽《雪景寒林》精模与风雪粒子…', true);

      models = await loadWinterOptModels(ctx.assetBase, (idx, total, label) => {
        ctx.onStatusText?.(`载入冬夜精模 (${idx + 1}/${total}) · ${label}`);
      });
      if (disposed) return;
      markSharedGlbTextures(models);

      buildCoreThreeScene();
      bindEvents();
      mounted = true;
      chapterCompletedFired = false;

      buildLevelScene(startLevelIdx);
      updateSimulation(0.016);
      renderFrame();

      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    },

    unmount() {
      disposed = true;
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }

      if (scene) {
        disposeObject3D(scene);
        scene.clear();
        scene = null;
      }
      if (sharedSnowTex) {
        sharedSnowTex.dispose();
        sharedSnowTex = null;
      }
      if (sharedBridgeTex) {
        sharedBridgeTex.dispose();
        sharedBridgeTex = null;
      }
      if (sharedSlateTex) {
        sharedSlateTex.dispose();
        sharedSlateTex = null;
      }
      if (models) {
        for (const asset of Object.values(models)) {
          for (const t of asset.textures || []) t.dispose();
          for (const m of asset.materials || []) m.dispose();
          for (const g of asset.geometries || []) g.dispose();
          for (const bmp of asset.decodedImages || []) {
            if (bmp && typeof bmp.close === 'function') {
              try {
                bmp.close();
              } catch {}
            }
          }
        }
        models = null;
      }
      if (renderer) {
        renderer.renderLists?.dispose?.();
        renderer.dispose();
        renderer = null;
      }
      if (rootEl && rootEl.parentNode) {
        rootEl.parentNode.removeChild(rootEl);
      }
      rootEl = null;
      canvas = null;
    },

    jumpToLevel(levelIdx) {
      if (!mounted || disposed) return;
      chapterCompletedFired = false;
      buildLevelScene(levelIdx);
      updateSimulation(0.016);
      renderFrame();
    },

    resetLevel() {
      if (!mounted || disposed) return;
      if (currentLevelIdx === 2) chapterCompletedFired = false;
      buildLevelScene(currentLevelIdx);
      updateSimulation(0.016);
      renderFrame();
    },

    setQuality(mode) {
      qualityMode = mode === 'fine' ? 'fine' : 'smooth';
      if (!mounted || disposed || !renderer) return;
      if (blizzard) {
        scene.remove(blizzard.group);
        disposeObject3D(blizzard.group);
        blizzard = buildGpuThreeLayerBlizzard(qualityMode);
        if (levelRefs?.fireLightWorld) blizzard.setBonfirePos(levelRefs.fireLightWorld);
        scene.add(blizzard.group);
      }
      handleResize();
    },

    // Safe first-person navigation/control helpers for deterministic testing & accessibility
    teleportTo(x, z, yaw = fpv.yaw, pitch = fpv.pitch) {
      if (!mounted || disposed) return;
      fpv.x = x;
      fpv.z = z;
      fpv.yaw = fpv.targetYaw = yaw;
      fpv.pitch = fpv.targetPitch = pitch;
      emitTrailIfMoved(false);
      updateSimulation(0.016);
      renderFrame();
    },

    pressAction(key) {
      if (key === 'F') triggerToggleLanternF();
      else if (key === 'E') triggerInteractE();
      updateSimulation(0.016);
      renderFrame();
    },

    getDebugState() {
      const avgFrameMs = recentFrameMs.length
        ? recentFrameMs.reduce((a, b) => a + b, 0) / recentFrameMs.length
        : 0;
      const glErr = renderer ? renderer.getContext().getError() : 0;
      return {
        chapterId: 'winter',
        mounted,
        disposed,
        quality: qualityMode,
        pixelRatio: renderer ? Number(renderer.getPixelRatio().toFixed(2)) : getDpr(),
        levelIdx: currentLevelIdx,
        levelId: currentLevelId,
        fps: currentFps,
        avgFrameMs: Number(avgFrameMs.toFixed(2)),
        drawCalls: lastDrawCalls,
        triangles: lastTriangles,
        glError: glErr,
        playerPos: [Number(fpv.x.toFixed(2)), Number(fpv.z.toFixed(2))],
        yaw: Number(fpv.yaw.toFixed(2)),
        pitch: Number(fpv.pitch.toFixed(2)),
        lanternRaised: Boolean(logicState.lanternRaised),
        interactPrompt: currentInteractTarget?.label || null,
        puzzleState: { ...logicState },
        chapterCompletedFired,
      };
    },
  };
}
