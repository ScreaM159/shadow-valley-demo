/**
 * 《影谷长卷》卷二 · 夏夜 — Three.js r170 60° 高空俯视真 3D《千里江山图》青绿荷塘流萤（完整 3 关主入口）
 * (`src/fullgame/summer/summerChapter.mjs` — 零跨目录耦合，100% 兼容 `appShell.mjs` 统一章节接口契约)
 *
 * 致敬：北宋 · 王希孟《千里江山图》石青石绿泥金夜色荷塘
 *
 * 核心技术与美术指标：
 *  1. 真 60° 高空俯视 3D 视角（俯角 59°~60.5°，FOV 40° 轻微长焦高远构图），支持鼠标右键微旋赏画、滚轮缩放、
 *     WASD/方向键与左键 3D 射线点击青石阶/九曲木廊/贴水凝影自由四向漫步；
 *  2. 全套真 3D 精模复用 + 北宋矿物青绿着色：`cliff_rock.glb` (`InstancedMesh`)、`pavilion.glb`、`water_pavilion_window.glb`、
 *     `palace_lantern.glb`（烘焙 2-DrawCall 实例）、`traveler_rigged.glb`（25 骨双常驻轨道连续混合，脚骨交替摆幅 >= 0.45m）；
 *  3. 真 3D 卷边凹杯荷叶、双层粉白青莲、方整青石叠涩步阶与九曲木廊（全部 `InstancedMesh` 合批，彻底绝迹 2D 圆角水管！）；
 *  4. 机制 A 水面凝实影严格平铺于 `Y = 0.015`（零悬空），机制 B 宋式白粉照壁贴墙墨影廊，`2-3` 双青石铜镜碑 45° 实时 3D 体积光折月穿雕窗；
 *  5. 60 FPS 红线：`smooth` DPR <= 1.15（`fine` <= 1.5），零 4xMSAA 离屏 FBO，`1024²` 按需阴影更新 (`autoUpdate = false`)，总 DrawCalls <= 75。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import {
  SUMMER_PANEL_W,
  SUMMER_PANEL_H,
  SUMMER_LEVELS,
  SUMMER_LOGIC_PER_METER,
  WATER_SHADOW_Y,
  DECK_SURFACE_Y,
  clamp,
  lerp,
  logicToWorldX,
  logicToWorldZ,
  worldToLogic,
  getSummerLevelConfig,
  createSummerLevelState,
  evaluateSummerState,
  sampleSummerSurfaceAt,
  clampSummerMove2D,
  findSummerWaypointPath,
  solveSummerLevelBFS,
  solveAllSummerLevels,
} from './summerLogic.mjs';
import { SummerChapterAudio } from './summerAudio.mjs';
import {
  SummerPathB21Renderer,
  loadAndPreparePathB21Assets,
} from './summerPathB21.mjs';
import {
  fetchGlbAsset,
  buildBakedPalaceLanternGeometries,
  buildBakedWaterPavilionWindow,
} from './summerGlbLoader.mjs';
import { createSummerTravelerController } from './summerTravelerController.mjs';
import {
  buildSilkScrollOverlayDataUrl,
  buildSummerNightSkyAndPanorama,
  buildLotusPondBedAndShores,
  buildInstancedQingluCliffs,
  buildArchitecturalWalkways,
  build3DLotusPadsAndQinglianBlossoms,
  buildDeepIndigoLotusWater,
  buildCondensedWaterShadowMesh,
  syncCondensedWaterShadowMesh,
  buildConfluenceHaloMesh,
  buildAzuriteFireflySwarm,
  buildSongWatersidePavilion,
  buildQinglianFireflyAltar,
  buildEastShoreLanternPost,
  buildRotatableDoubleLanternStand,
  buildLevel22ScreenWallAndMoonGate,
  buildBronzeMirrorStele,
  buildVolumetricBeamMesh,
  syncVolumetricBeamMesh,
} from './summerSceneBuilders.mjs';

export { solveSummerLevelBFS, solveAllSummerLevels };

export const CHAPTER_META = {
  id: 'summer',
  title: '卷二 · 夏夜',
  subtitle: '荷塘流萤 · 60° 俯视 2.5D',
  homage: '北宋 · 王希孟《千里江山图》',
  levels: SUMMER_LEVELS.map((lv) => ({
    id: lv.id,
    name: lv.name,
    hint: lv.hint,
  })),
};

const SUMMER_GLB_NAMES = [
  'cliff_rock',
  'pavilion',
  'water_pavilion_window',
  'palace_lantern',
  'traveler_rigged',
];

const SUMMER_STYLE_CSS = `
.sv-summer-wrap {
  position: relative; width: 100%; height: 100%; overflow: hidden;
  content-visibility: auto; contain-intrinsic-size: auto 1280px auto 720px;
  background: #061824; font-family: "KaiTi", "STKaiti", "Songti SC", "Microsoft YaHei", serif;
  user-select: none; -webkit-user-select: none;
}
.sv-summer-canvas {
  display: block; width: 100%; height: 100%; touch-action: none; cursor: pointer;
}
.sv-summer-silk {
  position: absolute; inset: 0; pointer-events: none; z-index: 2;
  mix-blend-mode: soft-light; opacity: 0.10; background-repeat: repeat; background-size: 240px 240px;
}
.sv-summer-bar {
  position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%); z-index: 10;
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center;
  background: rgba(7, 24, 34, 0.80); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(94, 218, 206, 0.30); border-radius: 999px;
  padding: 6px 15px; color: #e8f4f2; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.38);
  max-width: calc(100% - 24px);
}
.sv-summer-seal {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; border-radius: 4px;
  background: rgba(196, 56, 38, 0.92); border: 1px solid rgba(248, 238, 220, 0.72);
  color: #fff8ee; font-size: 13px; font-weight: 700; line-height: 1;
}
.sv-summer-lvtag {
  font-size: 13px; color: #8fe8de; padding-right: 10px;
  border-right: 1px solid rgba(142, 224, 216, 0.22); white-space: nowrap; letter-spacing: 0.5px;
}
.sv-summer-btn {
  border: 1px solid rgba(124, 222, 212, 0.34); background: rgba(24, 72, 84, 0.38);
  color: #eaf6f4; padding: 4px 12px; border-radius: 999px; cursor: pointer;
  font-family: inherit; font-size: 12.5px; white-space: nowrap; transition: all 0.16s ease;
}
.sv-summer-btn:hover {
  background: rgba(42, 118, 128, 0.56); border-color: rgba(156, 244, 234, 0.62);
}
.sv-summer-btn.is-warm {
  border-color: rgba(244, 134, 82, 0.48); background: rgba(112, 42, 28, 0.44);
}
.sv-summer-btn.is-warm:hover {
  background: rgba(164, 62, 38, 0.68);
}
.sv-summer-btn.is-active {
  background: rgba(34, 152, 146, 0.82); border-color: rgba(186, 255, 246, 0.80); color: #ffffff;
}
.sv-summer-btn.is-warm.is-active {
  background: rgba(196, 68, 38, 0.88); border-color: rgba(255, 216, 168, 0.80); color: #fffaf0;
}
.sv-summer-tip {
  font-size: 11.5px; color: rgba(196, 228, 226, 0.76); padding-left: 4px; white-space: nowrap;
}
.sv-summer-prompt {
  position: absolute; left: 50%; bottom: 68px; transform: translateX(-50%); z-index: 10;
  background: rgba(16, 98, 104, 0.92); color: #f2fffd; border: 1px solid rgba(132, 244, 232, 0.65);
  border-radius: 999px; padding: 5px 15px; font-size: 13px; letter-spacing: 0.5px;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.36); cursor: pointer; display: none; white-space: nowrap;
}
`;

/**
 * 构建环抱荷塘的《千里江山图》多层青绿群山奇峰 + 池心投射阴影的太湖奇石布局
 */
function getLevelCliffPlacements(levelId) {
  const outerRing = [
    // 北岸重峦叠嶂青绿主峰群
    { pos: [-7.6, -0.35, -4.6], scale: [1.85, 1.45, 1.65], rotY: 0.35 },
    { pos: [-4.8, -0.40, -4.9], scale: [2.10, 1.72, 1.75], rotY: 1.15 },
    { pos: [-1.6, -0.42, -5.1], scale: [1.95, 1.55, 1.65], rotY: 2.25 },
    { pos: [1.8, -0.38, -4.8], scale: [2.05, 1.68, 1.70], rotY: -0.75 },
    { pos: [5.0, -0.35, -4.6], scale: [1.90, 1.52, 1.60], rotY: 0.85 },
    { pos: [7.9, -0.30, -4.2], scale: [2.00, 1.62, 1.72], rotY: -1.45 },
    // 东岸青绿峭壁群
    { pos: [8.4, -0.32, -1.6], scale: [1.75, 1.38, 1.65], rotY: -0.55 },
    { pos: [8.6, -0.30, 1.4], scale: [1.85, 1.46, 1.70], rotY: 1.35 },
    { pos: [8.0, -0.35, 3.8], scale: [1.65, 1.12, 1.50], rotY: 2.40 },
    // 西岸彼岸青绿叠翠崖岸
    { pos: [-8.5, -0.32, -2.0], scale: [1.85, 1.48, 1.68], rotY: 0.65 },
    { pos: [-8.7, -0.30, 0.8], scale: [1.90, 1.42, 1.72], rotY: -1.10 },
    { pos: [-8.1, -0.35, 3.5], scale: [1.65, 1.10, 1.52], rotY: 1.95 },
    // 南侧前景左右低矮压角青绿矶石（高度压低 <= 1.2m，绝不遮挡 60° 俯视镜头！）
    { pos: [-5.6, -0.48, 4.4], scale: [1.35, 0.52, 1.15], rotY: 0.45 },
    { pos: [5.8, -0.48, 4.5], scale: [1.40, 0.54, 1.18], rotY: -0.65 },
  ];

  if (levelId === '2-1') {
    return [
      ...outerRing,
      // 池心青莲荷亭下的青绿太湖石矶岛底座 (645, 338)
      { pos: [logicToWorldX(645), -0.42, logicToWorldZ(338)], scale: [0.92, 0.28, 0.86], rotY: 0.4 },
      // 东岸灯桩西侧投射暖红水影的玲珑太湖奇石 (918, 490)
      { pos: [logicToWorldX(918), -0.22, logicToWorldZ(490)], scale: [0.38, 0.52, 0.36], rotY: 0.95 },
      // 点缀池畔礁石
      { pos: [logicToWorldX(860), -0.45, logicToWorldZ(145)], scale: [0.75, 0.58, 0.68], rotY: -0.5 },
      { pos: [logicToWorldX(210), -0.42, logicToWorldZ(375)], scale: [0.72, 0.54, 0.66], rotY: 1.3 },
    ];
  }

  if (levelId === '2-2') {
    return [
      ...outerRing,
      // 双面灯架投向中洲的太湖奇石屏 (760, 390)
      { pos: [logicToWorldX(760), -0.24, logicToWorldZ(390)], scale: [0.32, 0.45, 0.30], rotY: 0.65 },
      // 双面灯架投出暖半桥的奇石屏 (735, 452)
      { pos: [logicToWorldX(735), -0.24, logicToWorldZ(452)], scale: [0.34, 0.46, 0.32], rotY: -0.85 },
      // 中洲流萤投出冷半桥的青莲奇石 (560, 410)
      { pos: [logicToWorldX(560), -0.24, logicToWorldZ(410)], scale: [0.33, 0.45, 0.32], rotY: 1.45 },
      // 临水照壁前投射墙影的瘦漏透太湖立峰 (430, 430)
      { pos: [logicToWorldX(430), -0.20, logicToWorldZ(430)], scale: [0.34, 0.58, 0.34], rotY: 0.35 },
    ];
  }

  // 2-3 石窟高耸岩壁环抱 + 池心流萤末段影奇石 (435, 428)
  return [
    ...outerRing.map((r, i) =>
      i < 12
        ? { ...r, scale: [r.scale[0] * 1.12, r.scale[1] * 1.32, r.scale[2] * 1.12] }
        : r
    ),
    { pos: [logicToWorldX(435), -0.22, logicToWorldZ(428)], scale: [0.34, 0.48, 0.34], rotY: 1.1 },
    { pos: [logicToWorldX(775), -0.42, logicToWorldZ(365)], scale: [0.82, 0.25, 0.72], rotY: 0.2 },
  ];
}

export function createChapter(ctx = {}) {
  const container = ctx.container;
  const assetBase = (ctx.assetBase || './assets').replace(/\/+$/, '');
  let qualityMode = ctx.quality === 'fine' ? 'fine' : 'smooth';

  let mounted = false;
  let unmounted = false;
  let sceneReady = false;
  let pausedByVisibility = false;
  let rafId = 0;

  let styleEl = null;
  let wrapEl = null;
  let canvas = null;
  let silkOverlayEl = null;
  let barEl = null;
  let promptEl = null;
  let resizeObserver = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let moonDirLight = null;
  let models = null;
  let preparedPathB21Assets = null;
  let pathB21 = null;
  let canvasListeners = [];
  let audio = null;

  let state = createSummerLevelState(0);
  let evalResult = evaluateSummerState(state);
  let levelDisposables = { geos: [], mats: [], texs: [] };
  let travelerCtrl = null;
  let levelHooks = null;
  let uiRefs = {};

  // Navigation & 60° overhead camera state
  const keysDown = new Set();
  let waypointQueue = [];
  let pendingInteractTarget = null;
  let velX = 0;
  let velY = 0;
  let walkPhase = 0;
  let lastFootHalf = 0;
  let levelTransitionTimer = 0;
  let chapterCompleteFired = false;
  let lastTrailX = -999;
  let lastTrailY = -999;

  const orbitTarget = new THREE.Vector3(0, 0.2, 0.15);
  const camState = {
    yaw: 0.04,
    pitch: THREE.MathUtils.degToRad(60.0), // 严格落在 58° ~ 62° 黄金高空俯视区间！
    dist: 14.8,
    targetYaw: 0.04,
    targetPitch: THREE.MathUtils.degToRad(60.0),
    targetDist: 14.8,
    canonicalYaw: 0.04,
    canonicalPitch: THREE.MathUtils.degToRad(60.0),
    canonicalDist: 14.8,
  };

  // Performance & on-demand shadow telemetry
  let lastFrameTs = 0;
  let timeSec = 0;
  let frameCounter = 0;
  let shadowDirty = true;
  let shadowUpdatesCount = 0;
  let lastDrawCalls = 0;
  let lastTriangles = 0;
  let fpsSmooth = 60;
  const recentFrameMs = [];

  function computeTargetDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    // 硬红线：smooth 档 DPR 上限 1.15，fine 档上限 1.5
    return qualityMode === 'fine' ? Math.min(1.5, Math.max(1, raw)) : Math.min(1.15, Math.max(1, raw));
  }

  function getViewportSize() {
    const rect = (wrapEl || container)?.getBoundingClientRect?.();
    return {
      w: Math.max(320, Math.round(rect?.width || window.innerWidth || 1280)),
      h: Math.max(240, Math.round(rect?.height || window.innerHeight || 720)),
    };
  }

  function markShadowDirty() {
    shadowDirty = true;
  }

  function emitStatus(text) {
    if (typeof ctx.onStatusText === 'function' && text) {
      ctx.onStatusText(text);
    }
  }

  function emitTrail(force = false) {
    if (typeof ctx.onTrailPoint !== 'function') return;
    if (!force && Math.hypot(state.playerX - lastTrailX, state.playerY - lastTrailY) < 20) return;
    lastTrailX = state.playerX;
    lastTrailY = state.playerY;
    ctx.onTrailPoint({
      chapterId: 'summer',
      levelIdx: state.levelIdx,
      levelId: state.levelId,
      x: Number(state.playerX.toFixed(1)),
      y: Number(state.playerY.toFixed(1)),
      u: Number((state.playerX / SUMMER_PANEL_W).toFixed(4)),
      v: Number((state.playerY / SUMMER_PANEL_H).toFixed(4)),
      hasLantern: state.lanternState === 'carried',
    });
  }

  function getFireflyAnchorLogic() {
    const cfg = getSummerLevelConfig(state.levelIdx);
    if (state.fireflyState === 'following') {
      return { x: state.playerX - state.facingX * 16, y: state.playerY - 12 };
    }
    if (cfg.id === '2-1') {
      return state.fireflyState === 'lotus_pedestal' ? cfg.lotusPedestalPos : cfg.fireflyNestPos;
    }
    if (cfg.id === '2-2') {
      return state.fireflyState === 'perchB' ? cfg.perchBPos : cfg.perchAPos;
    }
    return state.fireflyState === 'midPerch' ? cfg.midPerchPos : cfg.fireflyNestPos;
  }

  function disposeCanvasListeners() {
    while (canvasListeners.length > 0) {
      const off = canvasListeners.pop();
      try { off(); } catch {}
    }
  }

  function bindInteractiveCanvasEvents(targetCanvas) {
    disposeCanvasListeners();
    if (!targetCanvas) return;

    const onC = (type, fn, opts) => {
      targetCanvas.addEventListener(type, fn, opts);
      canvasListeners.push(() => targetCanvas.removeEventListener(type, fn, opts));
    };

    let dragging = false;
    let dragBtn = 0;
    let lastX = 0;
    let lastY = 0;
    let dragDist = 0;

    onC('contextmenu', (e) => e.preventDefault());
    onC('pointerdown', (e) => {
      dragging = true;
      dragBtn = e.button;
      lastX = e.clientX;
      lastY = e.clientY;
      dragDist = 0;
      try { targetCanvas.setPointerCapture(e.pointerId); } catch {}
    });
    onC('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      dragDist += Math.hypot(dx, dy);
      if (dragBtn === 2 || dragBtn === 1 || dragDist > 14) {
        if (pathB21) {
          pathB21.panByClientDelta(dx, dy);
        } else {
          camState.targetYaw = clamp(camState.targetYaw - dx * 0.0045, -0.58, 0.58);
          camState.targetPitch = clamp(
            camState.targetPitch + dy * 0.0040,
            THREE.MathUtils.degToRad(48),
            THREE.MathUtils.degToRad(68)
          );
        }
      }
    });
    onC('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try { targetCanvas.releasePointerCapture(e.pointerId); } catch {}
      if (dragBtn === 0 && dragDist <= 14) {
        handleCanvasLeftClick(e.clientX, e.clientY);
      }
    });
    onC(
      'wheel',
      (e) => {
        e.preventDefault();
        if (pathB21) {
          pathB21.wheelZoom(e.deltaY);
        } else {
          camState.targetDist = clamp(camState.targetDist + e.deltaY * 0.010, 9.2, 21.5);
        }
      },
      { passive: false }
    );
  }

  function teardownActiveEngineCanvas() {
    disposeCanvasListeners();
    if (pathB21) {
      pathB21.dispose();
      pathB21 = null;
    }
    if (renderer) {
      try {
        renderer.renderLists?.dispose?.();
        renderer.dispose();
      } catch {}
      renderer = null;
    }
    scene = null;
    camera = null;
    if (canvas && canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
    canvas = null;
  }

  function ensureFreshStageCanvas() {
    canvas = document.createElement('canvas');
    canvas.className = 'sv-summer-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${CHAPTER_META.title} · ${CHAPTER_META.subtitle}`);
    if (wrapEl) {
      wrapEl.insertBefore(canvas, wrapEl.firstChild);
    }
    bindInteractiveCanvasEvents(canvas);
    return canvas;
  }

  function disposeCurrentLevel() {
    if (pathB21) {
      pathB21.dispose();
      pathB21 = null;
    }
    if (scene) {
      while (scene.children.length > 0) {
        scene.remove(scene.children[0]);
      }
    }
    for (const g of levelDisposables.geos) {
      try { g.dispose(); } catch {}
    }
    for (const m of levelDisposables.mats) {
      try { m.dispose(); } catch {}
    }
    for (const t of levelDisposables.texs) {
      try { t.dispose(); } catch {}
    }
    levelDisposables = { geos: [], mats: [], texs: [] };
    travelerCtrl = null;
    levelHooks = null;
    moonDirLight = null;
  }

  function getLevelInteractablesList() {
    const cfg = getSummerLevelConfig(state.levelIdx);
    if (cfg.id === '2-1') {
      return [
        {
          tag: 'fireflies',
          pos: cfg.fireflyNestPos,
          active: state.fireflyState === 'nest' && state.lanternState === 'carried',
          label: '按 [E] 以朱砂暖灯引石青流萤随行',
        },
        {
          tag: 'pedestal',
          pos: cfg.lotusPedestalPos,
          active: state.fireflyState === 'following',
          label: '按 [E] 令流萤定驻青莲台（投冷青贴水影）',
        },
        {
          tag: 'east_post',
          pos: cfg.eastPostPos,
          active: true,
          label: state.lanternState === 'carried' ? '按 [E] 挂朱砂宫灯于东岸石桩' : '按 [E] 从石桩取回朱砂宫灯',
        },
      ];
    }
    if (cfg.id === '2-2') {
      return [
        {
          tag: 'lantern_stand',
          pos: cfg.lanternStandPos,
          active: true,
          label: `按 [E] 旋转双面镂空宫灯架（当前档位 ${state.standAngle + 1}/3）`,
        },
        {
          tag: 'perchA',
          pos: cfg.perchAPos,
          active: state.fireflyState === 'perchA',
          label: '按 [E] 引东廊流萤随行',
        },
        {
          tag: 'perchB',
          pos: cfg.perchBPos,
          active: state.fireflyState === 'following',
          label: '按 [E] 令流萤定驻中洲石墩（投冷青水影）',
        },
      ];
    }
    return [
      {
        tag: 'stele1',
        pos: cfg.stele1Pos,
        active: true,
        label: `按 [E] 旋转青石铜镜碑·壹 +45°（当前 ${state.stele1 * 45}°）`,
      },
      {
        tag: 'stele2',
        pos: cfg.stele2Pos,
        active: true,
        label: `按 [E] 旋转青石铜镜碑·贰 +45°（当前 ${state.stele2 * 45}°）`,
      },
      {
        tag: 'fireflies',
        pos: cfg.fireflyNestPos,
        active: state.fireflyState === 'nest',
        label: '按 [E] 引石窟流萤随行',
      },
      {
        tag: 'midPerch',
        pos: cfg.midPerchPos,
        active: state.fireflyState === 'following',
        label: '按 [E] 令流萤驻池心石台（补齐末段出窟青影）',
      },
    ];
  }

  function tryInteractNearPlayer(explicitTarget = null) {
    if (state.solved) return false;
    const cfg = getSummerLevelConfig(state.levelIdx);
    const px = state.playerX;
    const py = state.playerY;

    if (cfg.id === '2-1') {
      if (
        state.fireflyState === 'nest' &&
        state.lanternState === 'carried' &&
        Math.hypot(px - cfg.fireflyNestPos.x, py - cfg.fireflyNestPos.y) <= 88
      ) {
        state.fireflyState = 'following';
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        emitStatus('石青流萤循暖灯随行！引流萤前往北岸【青莲台】。');
        return true;
      }
      if (
        state.fireflyState === 'following' &&
        Math.hypot(px - cfg.lotusPedestalPos.x, py - cfg.lotusPedestalPos.y) <= 84
      ) {
        state.fireflyState = 'lotus_pedestal';
        state.stepCount += 1;
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        emitStatus('流萤定驻北岸青莲台，冷青贴水影凝于荷塘！再回东岸灯桩挂上朱砂宫灯。');
        return true;
      }
      if (
        (!explicitTarget || explicitTarget === 'east_post') &&
        Math.hypot(px - cfg.eastPostPos.x, py - cfg.eastPostPos.y) <= 84
      ) {
        state.lanternState = state.lanternState === 'carried' ? 'east_post' : 'carried';
        state.stepCount += 1;
        audio?.playLanternPickup();
        travelerCtrl?.setCarryingLantern(state.lanternState === 'carried');
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        emitTrail(true);
        if (evalResult.bridgeConnected) {
          emitStatus('冷青萤影与朱砂暖影交汇成桥！踏水影西渡彼岸青莲水榭。');
        } else if (state.lanternState === 'east_post') {
          emitStatus('朱砂宫灯已挂东桩（提示：需提着朱砂灯方可吸引东岸荷苇流萤）。');
        } else {
          emitStatus('已取回朱砂宫灯，靠近东北荷苇流萤群引其随行。');
        }
        return true;
      }
    }

    if (cfg.id === '2-2') {
      if (
        state.fireflyState === 'perchA' &&
        Math.hypot(px - cfg.perchAPos.x, py - cfg.perchAPos.y) <= 84
      ) {
        state.fireflyState = 'following';
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        syncBottomBarUI();
        emitStatus('流萤随行！先旋转水廊双面镂空灯架搭桥，引萤定驻中洲石墩。');
        return true;
      }
      if (
        state.fireflyState === 'following' &&
        Math.hypot(px - cfg.perchBPos.x, py - cfg.perchBPos.y) <= 84
      ) {
        state.fireflyState = 'perchB';
        state.stepCount += 1;
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        emitStatus('中洲流萤投出冷青水影！返回双面灯架再转一格，拼出琉璃双影与白粉照壁墙影。');
        return true;
      }
      if (
        (!explicitTarget || explicitTarget === 'lantern_stand') &&
        Math.hypot(px - cfg.lanternStandPos.x, py - cfg.lanternStandPos.y) <= 84
      ) {
        state.standAngle = (state.standAngle + 1) % 3;
        state.stepCount += 1;
        audio?.playSteleTurn();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        if (evalResult.bridgeConnected) {
          emitStatus('琉璃双色水影与宋式白粉照壁墙影皆成！踏影绕过断廊步入月洞门。');
        } else if (state.standAngle === 1) {
          emitStatus('双面灯架转向中洲：暖红贴水影已接通中洲石墩，快引东廊流萤渡墩！');
        } else {
          emitStatus('双面镂空灯架已旋转。');
        }
        return true;
      }
    }

    if (cfg.id === '2-3') {
      if (
        (!explicitTarget || explicitTarget === 'stele1') &&
        Math.hypot(px - cfg.stele1Pos.x, py - cfg.stele1Pos.y) <= 84
      ) {
        state.stele1 = (state.stele1 + 1) % 8;
        state.stepCount += 1;
        audio?.playSteleTurn();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        if (evalResult.stele1HitsStele2) {
          emitStatus('青石铜镜碑·壹已将天窗冷月折向北岸【铜镜碑·贰】！前往旋转贰号碑。');
        } else {
          emitStatus(`青石铜镜碑·壹转至 ${state.stele1 * 45}°（转至 90° 可对准北岸贰号铜镜碑）。`);
        }
        return true;
      }
      if (
        (!explicitTarget || explicitTarget === 'stele2') &&
        Math.hypot(px - cfg.stele2Pos.x, py - cfg.stele2Pos.y) <= 84
      ) {
        state.stele2 = (state.stele2 + 1) % 8;
        state.stepCount += 1;
        audio?.playSteleTurn();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        if (evalResult.moonlightWindowShadow) {
          emitStatus('二次折月穿过 3D 镂空水阁雕窗投下菱格长影！引东壁流萤驻池心石台补齐末段青影。');
        } else {
          emitStatus(`青石铜镜碑·贰转至 ${state.stele2 * 45}°（转至 90° 可令月光穿过水阁雕窗）。`);
        }
        return true;
      }
      if (
        state.fireflyState === 'nest' &&
        Math.hypot(px - cfg.fireflyNestPos.x, py - cfg.fireflyNestPos.y) <= 86
      ) {
        state.fireflyState = 'following';
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        syncBottomBarUI();
        emitStatus('石窟流萤随行！踏水阁雕窗菱格月影，引流萤定驻池心石台。');
        return true;
      }
      if (
        state.fireflyState === 'following' &&
        Math.hypot(px - cfg.midPerchPos.x, py - cfg.midPerchPos.y) <= 84
      ) {
        state.fireflyState = 'midPerch';
        state.stepCount += 1;
        audio?.playFireflyChime();
        evalResult = evaluateSummerState(state);
        markShadowDirty();
        syncBottomBarUI();
        emitStatus('三光接力圆满！末段流萤青影已通，踏影步入西侧暖金终点亭切入早秋！');
        return true;
      }
    }

    return false;
  }

  function navigateToAndInteract(targetLogicPt, interactTag = null) {
    if (state.solved) return false;
    const cfg = getSummerLevelConfig(state.levelIdx);
    let resolvedPt = { x: targetLogicPt.x, y: targetLogicPt.y };

    // Normalize 2-1 semantic targets & legacy test coordinates cleanly onto calibrated Path B painting landmarks
    if (cfg.id === '2-1') {
      if (interactTag === 'fireflies') resolvedPt = { ...cfg.fireflyNestPos };
      else if (interactTag === 'pedestal') resolvedPt = { ...cfg.lotusPedestalPos };
      else if (interactTag === 'east_post') resolvedPt = { ...cfg.eastPostPos };
      else if (!interactTag) {
        if (Math.hypot(resolvedPt.x - 604, resolvedPt.y - 464) <= 24) {
          resolvedPt = { ...cfg.pondConfluencePos };
        } else if (Math.hypot(resolvedPt.x - 220, resolvedPt.y - 515) <= 22 && evalResult.bridgeConnected) {
          resolvedPt = { ...cfg.goalPos };
        }
      }
    }

    if (
      interactTag &&
      Math.hypot(state.playerX - resolvedPt.x, state.playerY - resolvedPt.y) <= 78
    ) {
      return tryInteractNearPlayer(interactTag);
    }
    waypointQueue = findSummerWaypointPath(
      evalResult,
      { x: state.playerX, y: state.playerY },
      resolvedPt
    );
    pendingInteractTarget = interactTag;

    if (waypointQueue.length > 0) {
      const dest = waypointQueue[waypointQueue.length - 1];
      if (pathB21) {
        pathB21.triggerClickRing(dest.x, dest.y);
      } else if (levelHooks) {
        const surf = sampleSummerSurfaceAt(evalResult, dest.x, dest.y);
        levelHooks.triggerClickRing(
          logicToWorldX(dest.x),
          surf.heightY,
          logicToWorldZ(dest.y)
        );
      }
    }
    return waypointQueue.length > 0;
  }

  function rebuildBottomBarUI() {
    if (!barEl) return;
    barEl.innerHTML = '';
    uiRefs = {};

    const cfg = getSummerLevelConfig(state.levelIdx);
    const seal = document.createElement('span');
    seal.className = 'sv-summer-seal';
    seal.textContent = cfg.sealChar;
    barEl.appendChild(seal);

    const tag = document.createElement('span');
    tag.className = 'sv-summer-lvtag';
    tag.textContent = `${cfg.id} · ${cfg.name}`;
    barEl.appendChild(tag);

    const makeBtn = (label, isWarm, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sv-summer-btn${isWarm ? ' is-warm' : ''}`;
      b.textContent = label;
      b.addEventListener('click', () => {
        audio?.ensureContext();
        onClick();
      });
      barEl.appendChild(b);
      return b;
    };

    if (cfg.id === '2-1') {
      uiRefs.ffBtn = makeBtn('引东岸流萤', false, () => {
        if (state.fireflyState === 'nest') navigateToAndInteract(cfg.fireflyNestPos, 'fireflies');
        else navigateToAndInteract(cfg.lotusPedestalPos, 'pedestal');
      });
      uiRefs.postBtn = makeBtn('东桩挂朱砂灯 (E)', true, () => {
        navigateToAndInteract(cfg.eastPostPos, 'east_post');
      });
      uiRefs.goalBtn = makeBtn('渡影赴青莲榭', false, () => {
        navigateToAndInteract(cfg.goalPos, null);
      });
    } else if (cfg.id === '2-2') {
      uiRefs.standBtn = makeBtn('转双面灯架 (E)', true, () => {
        navigateToAndInteract(cfg.lanternStandPos, 'lantern_stand');
      });
      uiRefs.ffBtn = makeBtn('引萤驻中洲', false, () => {
        if (state.fireflyState === 'perchA') navigateToAndInteract(cfg.perchAPos, 'perchA');
        else navigateToAndInteract(cfg.perchBPos, 'perchB');
      });
      uiRefs.goalBtn = makeBtn('循照壁赴月洞亭', false, () => {
        navigateToAndInteract(cfg.goalPos, null);
      });
    } else {
      uiRefs.s1Btn = makeBtn('转铜镜碑·壹 +45°', false, () => {
        navigateToAndInteract(cfg.stele1Pos, 'stele1');
      });
      uiRefs.s2Btn = makeBtn('转铜镜碑·贰 +45°', false, () => {
        navigateToAndInteract(cfg.stele2Pos, 'stele2');
      });
      uiRefs.ffBtn = makeBtn('引萤驻池心台', false, () => {
        if (state.fireflyState === 'nest') navigateToAndInteract(cfg.fireflyNestPos, 'fireflies');
        else navigateToAndInteract(cfg.midPerchPos, 'midPerch');
      });
      uiRefs.goalBtn = makeBtn('出窟入早秋', true, () => {
        navigateToAndInteract(cfg.goalPos, null);
      });
    }

    const tip = document.createElement('span');
    tip.className = 'sv-summer-tip';
    tip.textContent = '左键点石阶/影桥漫步 · 右键微旋赏画 · 滚轮缩放';
    barEl.appendChild(tip);

    syncBottomBarUI();
  }

  function syncBottomBarUI() {
    if (!barEl) return;
    if (state.levelId === '2-1') {
      if (uiRefs.ffBtn) {
        const done = state.fireflyState === 'lotus_pedestal';
        uiRefs.ffBtn.classList.toggle('is-active', done);
        uiRefs.ffBtn.textContent = done
          ? '青莲台流萤 · 已定驻'
          : state.fireflyState === 'following'
          ? '引萤至北岸青莲台'
          : '引东岸流萤';
      }
      if (uiRefs.postBtn) {
        const hung = state.lanternState === 'east_post';
        uiRefs.postBtn.classList.toggle('is-active', hung);
        uiRefs.postBtn.textContent = hung ? '东桩朱砂灯 · 已挂' : '东桩挂朱砂灯 (E)';
      }
      if (uiRefs.goalBtn) {
        uiRefs.goalBtn.classList.toggle('is-active', evalResult.bridgeConnected);
      }
    } else if (state.levelId === '2-2') {
      if (uiRefs.standBtn) {
        uiRefs.standBtn.classList.toggle('is-active', state.standAngle === 2);
        uiRefs.standBtn.textContent = `转双面灯架 (${state.standAngle + 1}/3)`;
      }
      if (uiRefs.ffBtn) {
        const done = state.fireflyState === 'perchB';
        uiRefs.ffBtn.classList.toggle('is-active', done);
        uiRefs.ffBtn.textContent = done
          ? '中洲流萤 · 已定驻'
          : state.fireflyState === 'following'
          ? '引萤驻中洲石墩'
          : '引东廊流萤';
      }
      if (uiRefs.goalBtn) {
        uiRefs.goalBtn.classList.toggle('is-active', evalResult.bridgeConnected);
      }
    } else if (state.levelId === '2-3') {
      if (uiRefs.s1Btn) {
        uiRefs.s1Btn.classList.toggle('is-active', state.stele1 === 2);
        uiRefs.s1Btn.textContent = `铜镜碑·壹 (${state.stele1 * 45}°)`;
      }
      if (uiRefs.s2Btn) {
        uiRefs.s2Btn.classList.toggle('is-active', state.stele2 === 2);
        uiRefs.s2Btn.textContent = `铜镜碑·贰 (${state.stele2 * 45}°)`;
      }
      if (uiRefs.ffBtn) {
        const done = state.fireflyState === 'midPerch';
        uiRefs.ffBtn.classList.toggle('is-active', done);
        uiRefs.ffBtn.textContent = done
          ? '池心台流萤 · 已定驻'
          : state.fireflyState === 'following'
          ? '引萤驻池心石台'
          : '引石窟流萤';
      }
      if (uiRefs.goalBtn) {
        uiRefs.goalBtn.classList.toggle('is-active', evalResult.bridgeConnected);
      }
    }
  }

  function buildLevelScene(idx) {
    disposeCurrentLevel();
    const clampedIdx = clamp(idx | 0, 0, SUMMER_LEVELS.length - 1);
    state = createSummerLevelState(clampedIdx);
    evalResult = evaluateSummerState(state);
    waypointQueue = [];
    pendingInteractTarget = null;
    velX = 0;
    velY = 0;
    walkPhase = 0;
    lastFootHalf = 0;
    levelTransitionTimer = 0;
    lastTrailX = -999;
    lastTrailY = -999;

    const cfg = getSummerLevelConfig(clampedIdx);

    // ========================================================================
    // Level 2-1 (`荷·萤引青莲`): Path B Museum-Grade WebGL2 2.5D Painting Stage
    // ========================================================================
    if (cfg.id === '2-1') {
      teardownActiveEngineCanvas();
      const c21 = ensureFreshStageCanvas();
      if (silkOverlayEl) silkOverlayEl.style.display = 'none';

      const sz = getViewportSize();
      pathB21 = new SummerPathB21Renderer({
        canvas: c21,
        assetBase,
        preparedAssets: preparedPathB21Assets,
        qualityMode,
        initialState: state,
      });
      pathB21.resize(sz.w, sz.h, qualityMode);
      sceneReady = true;

      rebuildBottomBarUI();
      const lvMeta = CHAPTER_META.levels[clampedIdx];
      if (typeof ctx.onLevelChange === 'function') {
        ctx.onLevelChange(
          { chapterId: 'summer', levelIdx: clampedIdx, levelId: lvMeta.id, name: lvMeta.name, hint: lvMeta.hint },
          clampedIdx,
          lvMeta
        );
      }
      emitStatus(lvMeta.hint);
      emitTrail(true);
      return;
    }

    // ========================================================================
    // Levels 2-2 & 2-3: Ensure Three.js WebGLRenderer is active (single context!)
    // ========================================================================
    if (!renderer) {
      teardownActiveEngineCanvas();
      const c3d = ensureFreshStageCanvas();
      if (silkOverlayEl) silkOverlayEl.style.display = '';
      const sz = getViewportSize();
      renderer = new THREE.WebGLRenderer({
        canvas: c3d,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(computeTargetDpr());
      renderer.setSize(sz.w, sz.h, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.24;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(40, sz.w / Math.max(1, sz.h), 0.1, 200);
    }

    const isGrotto = cfg.id === '2-3';

    scene.background = new THREE.Color(isGrotto ? '#05131d' : '#081f2d');
    scene.fog = new THREE.FogExp2(isGrotto ? '#061520' : '#092230', 0.0145);

    // 1. 烘焙共享 2-DrawCall 3D 朱砂宫灯几何模板
    const bakedLantern = buildBakedPalaceLanternGeometries(models.palace_lantern, levelDisposables);

    // 2. 《千里江山》夏夜星穹、泥金青绿远山、湖床苔岸与青绿 `cliff_rock.glb` 群峰
    scene.add(buildSummerNightSkyAndPanorama(cfg.id, levelDisposables));
    const terrainMesh = buildLotusPondBedAndShores(cfg.id, levelDisposables);
    scene.add(terrainMesh);
    scene.add(buildInstancedQingluCliffs(models.cliff_rock, getLevelCliffPlacements(cfg.id), isGrotto, levelDisposables));

    // 3. 1024² 按需更新月色主光源 + 青绿天光环境照明
    const hemi = new THREE.HemisphereLight(
      isGrotto ? '#5fa8c8' : '#72c2cc',
      isGrotto ? '#102933' : '#163c42',
      1.65
    );
    scene.add(hemi);

    moonDirLight = new THREE.DirectionalLight(isGrotto ? '#b8dcff' : '#a8d8e8', isGrotto ? 2.35 : 2.15);
    moonDirLight.position.set(isGrotto ? 9.5 : -6.5, 13.5, isGrotto ? -7.5 : -6.0);
    moonDirLight.castShadow = true;
    moonDirLight.shadow.mapSize.set(1024, 1024); // 硬红线：1024² 按需阴影贴图
    moonDirLight.shadow.camera.near = 2.0;
    moonDirLight.shadow.camera.far = 38.0;
    moonDirLight.shadow.camera.left = -11.5;
    moonDirLight.shadow.camera.right = 11.5;
    moonDirLight.shadow.camera.top = 9.5;
    moonDirLight.shadow.camera.bottom = -9.5;
    moonDirLight.shadow.bias = -0.0005;
    moonDirLight.shadow.normalBias = 0.024;
    scene.add(moonDirLight);

    const rimFill = new THREE.DirectionalLight('#348c98', 0.75);
    rimFill.position.set(8.0, 7.0, 8.5);
    scene.add(rimFill);

    // 4. 真 3D 青石叠涩步阶 / 九曲朱栏木水廊 + 3D 卷边凹杯荷叶与双层粉白青莲 + 深靛碧玉荷塘水体
    const staticCapsules = evalResult.capsules.filter((c) => c.surface === 'stone');
    scene.add(buildArchitecturalWalkways(cfg.id, staticCapsules, levelDisposables));

    const lotusSystem = build3DLotusPadsAndQinglianBlossoms(cfg.id, staticCapsules, levelDisposables);
    scene.add(lotusSystem.group);

    const waterMesh = buildDeepIndigoLotusWater(cfg.id, levelDisposables);
    scene.add(waterMesh);

    // 5. 机制 A 贴水凝实影桥网格池 (`Y = 0.015`, 零悬空) + 冷暖琉璃交汇光晕
    const shadowMeshA = buildCondensedWaterShadowMesh(levelDisposables);
    const shadowMeshB = buildCondensedWaterShadowMesh(levelDisposables);
    const confluenceHalo = buildConfluenceHaloMesh(levelDisposables);
    scene.add(shadowMeshA, shadowMeshB, confluenceHalo);

    // 6. 石青流萤群 (`InstancedMesh` + `#38e8d8` PointLight)
    const fireflySwarm = buildAzuriteFireflySwarm(levelDisposables, 28);
    const initFF = getFireflyAnchorLogic();
    fireflySwarm.snapTo(logicToWorldX(initFF.x), logicToWorldZ(initFF.y));
    scene.add(fireflySwarm.group);

    // 7. 左键点击水墨青金涟漪环
    const clickRingGeo = new THREE.RingGeometry(0.18, 0.28, 24);
    clickRingGeo.rotateX(-Math.PI / 2);
    const clickRingMat = new THREE.MeshBasicMaterial({
      color: '#52f2e2',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    levelDisposables.geos.push(clickRingGeo);
    levelDisposables.mats.push(clickRingMat);
    const clickRing = new THREE.Mesh(clickRingGeo, clickRingMat);
    clickRing.renderOrder = 5;
    scene.add(clickRing);
    let clickRingTimer = 0;

    // 8. 实例化 25 骨 3D 旅人与手持朱砂宫灯
    travelerCtrl = createSummerTravelerController(models.traveler_rigged, bakedLantern, levelDisposables);
    const startSurf = sampleSummerSurfaceAt(evalResult, state.playerX, state.playerY);
    travelerCtrl.resetPose(
      logicToWorldX(state.playerX),
      startSurf.heightY,
      logicToWorldZ(state.playerY),
      -Math.PI * 0.5
    );
    travelerCtrl.setCarryingLantern(state.lanternState === 'carried');
    scene.add(travelerCtrl.rootGroup);

    // 9. 三关专属 3D 古亭、花窗、灯架、白粉照壁与青石铜镜碑
    let updateLevelSpecific = () => {};

    if (cfg.id === '2-1') {
      // 池心青莲水阁荷亭（投射西段冷青贴水影）
      const centerPav = buildSongWatersidePavilion(models, bakedLantern, levelDisposables, {
        x: logicToWorldX(645),
        y: 0.22,
        z: logicToWorldZ(338),
        scale: 0.52,
        rotY: 0.25,
        tint: '#bce6dc',
        withEaveLantern: false,
      });
      scene.add(centerPav.group);

      // 西岸彼岸终点青莲水榭 (`pavilion.glb` + 飞檐暖灯)
      const westGoalPav = buildSongWatersidePavilion(models, bakedLantern, levelDisposables, {
        x: logicToWorldX(182),
        y: DECK_SURFACE_Y,
        z: logicToWorldZ(515),
        scale: 0.70,
        rotY: Math.PI * 0.5,
        tint: '#cceae2',
        withEaveLantern: true,
        withPointLight: true,
      });
      scene.add(westGoalPav.group);

      const northAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.lotusPedestalPos.x),
        logicToWorldZ(cfg.lotusPedestalPos.y)
      );
      const eastNestAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.fireflyNestPos.x),
        logicToWorldZ(cfg.fireflyNestPos.y)
      );
      const eastPost = buildEastShoreLanternPost(
        bakedLantern,
        levelDisposables,
        logicToWorldX(cfg.eastPostPos.x),
        logicToWorldZ(cfg.eastPostPos.y)
      );
      scene.add(northAltar.group, eastNestAltar.group, eastPost.group);

      camState.canonicalYaw = 0.04;
      camState.canonicalPitch = THREE.MathUtils.degToRad(60.0); // 60.0° 高空俯视
      camState.canonicalDist = 14.8;

      updateLevelSpecific = () => {
        northAltar.setSettled(state.fireflyState === 'lotus_pedestal', timeSec);
        eastNestAltar.setSettled(state.fireflyState === 'nest', timeSec);
        eastPost.sync(state.lanternState === 'east_post', timeSec);

        confluenceHalo.visible = evalResult.bridgeConnected;
        if (confluenceHalo.visible) {
          confluenceHalo.position.set(logicToWorldX(602), WATER_SHADOW_Y + 0.003, logicToWorldZ(462));
          confluenceHalo.material.uniforms.u_time.value = timeSec;
        }

        const u = waterMesh.material.uniforms;
        if (state.lanternState === 'east_post') {
          u.u_lanternPosA.value.set(logicToWorldX(cfg.eastPostPos.x), 1.5, logicToWorldZ(cfg.eastPostPos.y));
        } else {
          travelerCtrl.getHandLanternWorldPos(u.u_lanternPosA.value);
        }
        u.u_lanternPosB.value.set(logicToWorldX(182), 1.4, logicToWorldZ(515));
      };
    } else if (cfg.id === '2-2') {
      // 东南岸起程荷亭 & 西北月洞门终点亭
      const sePav = buildSongWatersidePavilion(models, bakedLantern, levelDisposables, {
        x: logicToWorldX(1188),
        y: DECK_SURFACE_Y,
        z: logicToWorldZ(565),
        scale: 0.56,
        rotY: -Math.PI * 0.45,
        tint: '#c4e6de',
        withEaveLantern: true,
        withPointLight: false,
      });
      const nwGoalPav = buildSongWatersidePavilion(models, bakedLantern, levelDisposables, {
        x: logicToWorldX(238),
        y: DECK_SURFACE_Y,
        z: logicToWorldZ(176),
        scale: 0.68,
        rotY: 0.18,
        tint: '#d4ece4',
        withEaveLantern: true,
        withPointLight: true,
      });
      scene.add(sePav.group, nwGoalPav.group);

      const stand = buildRotatableDoubleLanternStand(
        bakedLantern,
        levelDisposables,
        logicToWorldX(cfg.lanternStandPos.x),
        logicToWorldZ(cfg.lanternStandPos.y)
      );
      const perchAAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.perchAPos.x),
        logicToWorldZ(cfg.perchAPos.y)
      );
      const perchBAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.perchBPos.x),
        logicToWorldZ(cfg.perchBPos.y)
      );
      const screenWallB = buildLevel22ScreenWallAndMoonGate(models, levelDisposables);
      scene.add(stand.group, perchAAltar.group, perchBAltar.group, screenWallB.root);

      // 双面镂空灯架实时暖红体积光束
      const warmBeamA = buildVolumetricBeamMesh(levelDisposables, '#ff8644');
      const warmBeamB = buildVolumetricBeamMesh(levelDisposables, '#ff8644');
      scene.add(warmBeamA, warmBeamB);
      const tmpFrom = new THREE.Vector3();
      const tmpTo = new THREE.Vector3();

      camState.canonicalYaw = 0.15; // 微偏东南向西北俯瞰，使西侧竖直宋式白粉照壁墙影一览无余！
      camState.canonicalPitch = THREE.MathUtils.degToRad(59.0); // 59.0° (严格处于 58°~62°)
      camState.canonicalDist = 15.0;

      updateLevelSpecific = (dt) => {
        stand.sync(state.standVisualDeg, timeSec);
        perchAAltar.setSettled(state.fireflyState === 'perchA', timeSec);
        perchBAltar.setSettled(state.fireflyState === 'perchB', timeSec);
        screenWallB.sync(evalResult.warmRelayAndWall, dt, timeSec);

        // 同步双面灯架的两束暖红光路
        const cinnabarBeams = evalResult.lightBeams.filter((b) => b.kind === 'cinnabar');
        if (cinnabarBeams[0]) {
          tmpFrom.set(logicToWorldX(cinnabarBeams[0].from.x), 1.68, logicToWorldZ(cinnabarBeams[0].from.y));
          tmpTo.set(logicToWorldX(cinnabarBeams[0].to.x), 0.32, logicToWorldZ(cinnabarBeams[0].to.y));
          syncVolumetricBeamMesh(warmBeamA, tmpFrom, tmpTo, { radiusScale: 0.85, opacity: 0.28, timeSec });
        } else {
          warmBeamA.visible = false;
        }
        if (cinnabarBeams[1]) {
          tmpFrom.set(logicToWorldX(cinnabarBeams[1].from.x), 1.68, logicToWorldZ(cinnabarBeams[1].from.y));
          const hitWall = evalResult.warmRelayAndWall;
          tmpTo.set(
            hitWall ? logicToWorldX(275) - 0.25 : logicToWorldX(cinnabarBeams[1].to.x),
            hitWall ? 1.05 : 0.32,
            hitWall ? logicToWorldZ(430) : logicToWorldZ(cinnabarBeams[1].to.y)
          );
          syncVolumetricBeamMesh(warmBeamB, tmpFrom, tmpTo, { radiusScale: 0.85, opacity: hitWall ? 0.34 : 0.22, timeSec });
        } else {
          warmBeamB.visible = false;
        }

        confluenceHalo.visible = evalResult.bridgeConnected;
        if (confluenceHalo.visible) {
          confluenceHalo.position.set(logicToWorldX(550), WATER_SHADOW_Y + 0.003, logicToWorldZ(476));
          confluenceHalo.material.uniforms.u_time.value = timeSec;
        }

        const u = waterMesh.material.uniforms;
        travelerCtrl.getHandLanternWorldPos(u.u_lanternPosA.value);
        u.u_lanternPosB.value.set(logicToWorldX(cfg.lanternStandPos.x), 1.7, logicToWorldZ(cfg.lanternStandPos.y));
      };
    } else {
      // 2-3 窟·转碑折月：水阁镂空雕窗 (`water_pavilion_window.glb`) + 双青石铜镜碑 + 3D 体积光折月 + 西侧暖金早秋出口亭
      const winGroup = new THREE.Group();
      const winX = logicToWorldX(775);
      const winZ = logicToWorldZ(365);
      winGroup.position.set(winX, 0.22, winZ);
      // 垂直于 Stele2 (945,220) -> Window (775,365) 的月光折射轴线
      const beamYaw = Math.atan2(
        logicToWorldX(775) - logicToWorldX(945),
        logicToWorldZ(365) - logicToWorldZ(220)
      );
      winGroup.rotation.y = beamYaw;

      const winPlinthGeo = new THREE.BoxGeometry(2.35, 0.56, 0.92);
      const winPlinthMat = new THREE.MeshStandardMaterial({ color: '#355864', roughness: 0.85 });
      levelDisposables.geos.push(winPlinthGeo);
      levelDisposables.mats.push(winPlinthMat);
      const winPlinth = new THREE.Mesh(winPlinthGeo, winPlinthMat);
      winPlinth.position.y = -0.18;
      winGroup.add(winPlinth);

      const bakedWin23 = buildBakedWaterPavilionWindow(models.water_pavilion_window, levelDisposables, {
        openAngleRad: 0.52,
        tintHex: '#d6eaf2',
      });
      bakedWin23.root.scale.setScalar(0.84);
      winGroup.add(bakedWin23.root);
      scene.add(winGroup);

      // 西窟口暖金早秋终点亭 (`pavilion.glb` + 暖金早秋晨曦灯晕)
      const autumnExitPav = buildSongWatersidePavilion(models, bakedLantern, levelDisposables, {
        x: logicToWorldX(150),
        y: DECK_SURFACE_Y,
        z: logicToWorldZ(352),
        scale: 0.68,
        rotY: Math.PI * 0.46,
        tint: '#f2dfc2',
        withEaveLantern: true,
        withPointLight: false,
      });
      const autumnGlow = new THREE.PointLight('#ffb84d', 12.5, 11.5, 1.5);
      autumnGlow.position.set(logicToWorldX(155), 1.9, logicToWorldZ(352));
      scene.add(autumnExitPav.group, autumnGlow);

      const stele1Obj = buildBronzeMirrorStele(
        levelDisposables,
        logicToWorldX(cfg.stele1Pos.x),
        logicToWorldZ(cfg.stele1Pos.y),
        1
      );
      const stele2Obj = buildBronzeMirrorStele(
        levelDisposables,
        logicToWorldX(cfg.stele2Pos.x),
        logicToWorldZ(cfg.stele2Pos.y),
        2
      );
      const grottoNestAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.fireflyNestPos.x),
        logicToWorldZ(cfg.fireflyNestPos.y)
      );
      const midPoolAltar = buildQinglianFireflyAltar(
        levelDisposables,
        logicToWorldX(cfg.midPerchPos.x),
        logicToWorldZ(cfg.midPerchPos.y)
      );
      scene.add(stele1Obj.group, stele2Obj.group, grottoNestAltar.group, midPoolAltar.group);

      // 三段实时 3D 冷银月光体积光束（天窗倾泻柱 -> 壹号碑一次反射 -> 贰号碑二次折射穿镂空水阁花窗！）
      const beamSkylight = buildVolumetricBeamMesh(levelDisposables, '#d4ecff');
      const beamRefl1 = buildVolumetricBeamMesh(levelDisposables, '#c2e4ff');
      const beamRefl2 = buildVolumetricBeamMesh(levelDisposables, '#d8f0ff');
      scene.add(beamSkylight, beamRefl1, beamRefl2);

      const vSky = new THREE.Vector3(logicToWorldX(cfg.skylightPos.x), 6.8, logicToWorldZ(cfg.skylightPos.y));
      const vS1 = new THREE.Vector3(logicToWorldX(cfg.stele1Pos.x), DECK_SURFACE_Y + 1.02, logicToWorldZ(cfg.stele1Pos.y));
      const vS2 = new THREE.Vector3(logicToWorldX(cfg.stele2Pos.x), DECK_SURFACE_Y + 1.02, logicToWorldZ(cfg.stele2Pos.y));
      const vWin = new THREE.Vector3(winX, 1.08, winZ);
      const vTmpEnd = new THREE.Vector3();

      camState.canonicalYaw = -0.03;
      camState.canonicalPitch = THREE.MathUtils.degToRad(60.5); // 60.5° 高空俯视石窟荷池
      camState.canonicalDist = 15.1;

      updateLevelSpecific = () => {
        stele1Obj.sync(state.stele1VisualDeg, evalResult.stele1HitsStele2, timeSec);
        stele2Obj.sync(state.stele2VisualDeg, evalResult.moonlightWindowShadow, timeSec);
        grottoNestAltar.setSettled(state.fireflyState === 'nest', timeSec);
        midPoolAltar.setSettled(state.fireflyState === 'midPerch', timeSec);

        // 1) 窟顶天窗倾泻月光柱 -> 壹号青石铜镜碑
        syncVolumetricBeamMesh(beamSkylight, vSky, vS1, {
          radiusScale: 1.45,
          opacity: 0.44,
          timeSec,
        });

        // 2) 壹号碑 45° 实时反射光路
        if (evalResult.stele1HitsStele2) {
          syncVolumetricBeamMesh(beamRefl1, vS1, vS2, {
            radiusScale: 0.95,
            opacity: 0.48,
            colorHex: '#cdeaff',
            timeSec,
          });
        } else {
          const a1 = -Math.PI * 0.15 - THREE.MathUtils.degToRad(state.stele1VisualDeg);
          vTmpEnd.set(vS1.x + Math.cos(a1) * 3.6, 0.55, vS1.z + Math.sin(a1) * 2.9);
          syncVolumetricBeamMesh(beamRefl1, vS1, vTmpEnd, {
            radiusScale: 0.80,
            opacity: 0.26,
            colorHex: '#92c2e8',
            timeSec,
          });
        }

        // 3) 贰号碑二次折月穿过真实 3D 镂空水阁花窗投向深池水面！
        if (evalResult.stele1HitsStele2) {
          if (evalResult.moonlightWindowShadow) {
            vTmpEnd.set(
              logicToWorldX(665),
              0.08,
              logicToWorldZ(468)
            );
            // 先穿过花窗中心 vWin 并延伸落于池水影桥中心
            syncVolumetricBeamMesh(beamRefl2, vS2, vTmpEnd, {
              radiusScale: 1.12,
              opacity: 0.50,
              colorHex: '#daf0ff',
              timeSec,
            });
          } else {
            const a2 = Math.PI * 0.92 - THREE.MathUtils.degToRad(state.stele2VisualDeg);
            vTmpEnd.set(vS2.x + Math.cos(a2) * 3.4, 0.55, vS2.z + Math.sin(a2) * 2.7);
            syncVolumetricBeamMesh(beamRefl2, vS2, vTmpEnd, {
              radiusScale: 0.80,
              opacity: 0.26,
              colorHex: '#92c2e8',
              timeSec,
            });
          }
        } else {
          beamRefl2.visible = false;
        }

        confluenceHalo.visible = false;
        const u = waterMesh.material.uniforms;
        travelerCtrl.getHandLanternWorldPos(u.u_lanternPosA.value);
        u.u_lanternPosB.value.set(logicToWorldX(155), 1.6, logicToWorldZ(352));
        u.u_moonSpotPos.value.copy(evalResult.moonlightWindowShadow ? vWin : vS1);
      };
    }

    // 初始化相机与轨道焦点
    camState.yaw = camState.targetYaw = camState.canonicalYaw;
    camState.pitch = camState.targetPitch = camState.canonicalPitch;
    camState.dist = camState.targetDist = camState.canonicalDist;
    orbitTarget.set(
      logicToWorldX(state.playerX) * 0.24,
      0.18,
      logicToWorldZ(state.playerY) * 0.20 + 0.10
    );

    levelHooks = {
      terrainMesh,
      waterMesh,
      lotusSystem,
      fireflySwarm,
      shadowMeshA,
      shadowMeshB,
      confluenceHalo,
      clickRing,
      triggerClickRing(wx, wy, wz) {
        clickRing.position.set(wx, wy + 0.03, wz);
        clickRingTimer = 0.72;
      },
      updateClickRing(dt) {
        if (clickRingTimer > 0) {
          clickRingTimer = Math.max(0, clickRingTimer - dt);
          const p = 1.0 - clickRingTimer / 0.72;
          clickRing.scale.setScalar(0.65 + p * 1.75);
          clickRing.material.opacity = (1.0 - p) * 0.78;
        } else {
          clickRing.material.opacity = 0.0;
        }
      },
      updateLevelSpecific,
    };

    rebuildBottomBarUI();
    markShadowDirty();
    sceneReady = true;

    const lvMeta = CHAPTER_META.levels[clampedIdx];
    if (typeof ctx.onLevelChange === 'function') {
      ctx.onLevelChange(
        { chapterId: 'summer', levelIdx: clampedIdx, levelId: lvMeta.id, name: lvMeta.name, hint: lvMeta.hint },
        clampedIdx,
        lvMeta
      );
    }
    emitStatus(lvMeta.hint);
    emitTrail(true);
  }

  function syncCamera(dt) {
    if (!camera || !travelerCtrl) return;
    const tp = travelerCtrl.rootGroup.position;
    const desiredX = tp.x * 0.26;
    const desiredY = 0.18 + tp.y * 0.25;
    const desiredZ = tp.z * 0.22 + 0.08;
    const fk = Math.min(1, dt * 4.8);
    orbitTarget.x += (desiredX - orbitTarget.x) * fk;
    orbitTarget.y += (desiredY - orbitTarget.y) * fk;
    orbitTarget.z += (desiredZ - orbitTarget.z) * fk;

    const ck = Math.min(1, dt * 9.5);
    camState.yaw += (camState.targetYaw - camState.yaw) * ck;
    camState.pitch += (camState.targetPitch - camState.pitch) * ck;
    camState.dist += (camState.targetDist - camState.dist) * ck;

    const cp = Math.cos(camState.pitch);
    camera.position.set(
      orbitTarget.x + Math.sin(camState.yaw) * cp * camState.dist,
      orbitTarget.y + Math.sin(camState.pitch) * camState.dist,
      orbitTarget.z + Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(orbitTarget);
    camera.updateMatrixWorld(true);
  }

  function stepSimulation(dtRaw) {
    const isPathB = Boolean(pathB21);
    if (!isPathB && (!travelerCtrl || !levelHooks)) return;
    const dt = clamp(dtRaw, 0.001, 0.05);
    timeSec += dt;
    frameCounter++;

    // 1. 机关平滑旋转插值 & 按需阴影脏标记
    if (!isPathB) {
      const prevStandDeg = state.standVisualDeg;
      const prevS1Deg = state.stele1VisualDeg;
      const prevS2Deg = state.stele2VisualDeg;
      state.standVisualDeg += (state.standAngle * 120 - state.standVisualDeg) * Math.min(1, dt * 10);
      state.stele1VisualDeg += (state.stele1 * 45 - state.stele1VisualDeg) * Math.min(1, dt * 11);
      state.stele2VisualDeg += (state.stele2 * 45 - state.stele2VisualDeg) * Math.min(1, dt * 11);
      if (
        Math.abs(state.standVisualDeg - prevStandDeg) > 0.25 ||
        Math.abs(state.stele1VisualDeg - prevS1Deg) > 0.25 ||
        Math.abs(state.stele2VisualDeg - prevS2Deg) > 0.25
      ) {
        markShadowDirty();
      }
    }

    // 2. WASD / 方向键 或左键多节点路径寻路
    let inX = 0;
    let inY = 0;
    if (!state.solved) {
      let rawX = 0;
      let rawZ = 0;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) rawX -= 1;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) rawX += 1;
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) rawZ -= 1;
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) rawZ += 1;

      if (rawX !== 0 || rawZ !== 0) {
        const len = Math.hypot(rawX, rawZ);
        rawX /= len;
        rawZ /= len;
        if (isPathB) {
          inX = rawX;
          inY = rawZ;
        } else {
          const cy = Math.cos(camState.yaw);
          const sy = Math.sin(camState.yaw);
          inX = rawX * cy + rawZ * sy;
          inY = -rawX * sy + rawZ * cy;
        }
        waypointQueue = [];
        pendingInteractTarget = null;
      } else if (waypointQueue.length > 0) {
        const wp = waypointQueue[0];
        const dx = wp.x - state.playerX;
        const dy = wp.y - state.playerY;
        const dist = Math.hypot(dx, dy);
        if (dist <= 7.2) {
          const snap = clampSummerMove2D(evalResult, state.playerX, state.playerY, wp.x, wp.y);
          state.playerX = snap.x;
          state.playerY = snap.y;
          waypointQueue.shift();
          if (waypointQueue.length === 0 && pendingInteractTarget) {
            const tgt = pendingInteractTarget;
            pendingInteractTarget = null;
            tryInteractNearPlayer(tgt);
          }
        } else {
          inX = dx / dist;
          inY = dy / dist;
        }
      }
    }

    const maxSpeed = isPathB ? 228 : 202;
    velX = lerp(velX, inX * maxSpeed, Math.min(1, dt * 13.5));
    velY = lerp(velY, inY * maxSpeed, Math.min(1, dt * 13.5));
    const speed = Math.hypot(velX, velY);
    let isMoving = false;
    let yawDelta = 0;

    if (speed > 3.0 && !state.solved) {
      const nextX = state.playerX + velX * dt;
      const nextY = state.playerY + velY * dt;
      const clamped = clampSummerMove2D(evalResult, state.playerX, state.playerY, nextX, nextY);
      const stepDist = Math.hypot(clamped.x - state.playerX, clamped.y - state.playerY);
      state.playerX = clamped.x;
      state.playerY = clamped.y;

      if (clamped.blocked && waypointQueue.length > 0) {
        waypointQueue = [];
        if (pendingInteractTarget) {
          const tgt = pendingInteractTarget;
          pendingInteractTarget = null;
          tryInteractNearPlayer(tgt);
        }
      } else if (stepDist > 0.10) {
        isMoving = true;
        if (Math.abs(velX) > 5) state.facingX = velX >= 0 ? 1 : -1;
        state.facingY = clamp(velY / maxSpeed, -1, 1);

        if (!isPathB && travelerCtrl) {
          const desiredYaw = Math.atan2(velX, velY);
          let diff = desiredYaw - travelerCtrl.rootGroup.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          travelerCtrl.rootGroup.rotation.y += diff * Math.min(1, dt * 12.0);
          yawDelta = diff;
          if (frameCounter % 2 === 0) markShadowDirty();
        }

        walkPhase = (walkPhase + stepDist / 48) % 1;
        const halfIdx = Math.floor(walkPhase * 2);
        if (halfIdx !== lastFootHalf) {
          lastFootHalf = halfIdx;
          const surfInfo = sampleSummerSurfaceAt(evalResult, state.playerX, state.playerY);
          audio?.playFootstep(surfInfo.surface === 'shadow' ? 'water' : 'stone');
        }
        emitTrail(false);
      }
    }

    // 3. 靠近流萤群或青莲石台时的自然近身感应定驻
    if (!state.solved) {
      const cfg = getSummerLevelConfig(state.levelIdx);
      if (cfg.id === '2-1') {
        if (
          state.fireflyState === 'nest' &&
          state.lanternState === 'carried' &&
          Math.hypot(state.playerX - cfg.fireflyNestPos.x, state.playerY - cfg.fireflyNestPos.y) <= 72
        ) {
          tryInteractNearPlayer('fireflies');
        } else if (
          state.fireflyState === 'following' &&
          Math.hypot(state.playerX - cfg.lotusPedestalPos.x, state.playerY - cfg.lotusPedestalPos.y) <= 70
        ) {
          tryInteractNearPlayer('pedestal');
        }
      } else if (cfg.id === '2-2') {
        if (
          state.fireflyState === 'perchA' &&
          Math.hypot(state.playerX - cfg.perchAPos.x, state.playerY - cfg.perchAPos.y) <= 70
        ) {
          tryInteractNearPlayer('perchA');
        } else if (
          state.fireflyState === 'following' &&
          Math.hypot(state.playerX - cfg.perchBPos.x, state.playerY - cfg.perchBPos.y) <= 70
        ) {
          tryInteractNearPlayer('perchB');
        }
      } else if (cfg.id === '2-3') {
        if (
          state.fireflyState === 'nest' &&
          Math.hypot(state.playerX - cfg.fireflyNestPos.x, state.playerY - cfg.fireflyNestPos.y) <= 70
        ) {
          tryInteractNearPlayer('fireflies');
        } else if (
          state.fireflyState === 'following' &&
          Math.hypot(state.playerX - cfg.midPerchPos.x, state.playerY - cfg.midPerchPos.y) <= 70
        ) {
          tryInteractNearPlayer('midPerch');
        }
      }
    }

    evalResult = evaluateSummerState(state);

    // 4. 更新角色与场景（2-1 Path B 2.5D 管线 vs 2-2/2-3 Three.js 管线）
    const curSurf = sampleSummerSurfaceAt(evalResult, state.playerX, state.playerY);
    if (isPathB && pathB21) {
      pathB21.update(dt, {
        state,
        evalResult,
        isMoving,
        onWaterShadow: curSurf.deckKind === 'water_shadow',
        timeSec,
      });
    } else if (travelerCtrl && levelHooks) {
      const pWx = logicToWorldX(state.playerX);
      const pWz = logicToWorldZ(state.playerY);
      travelerCtrl.rootGroup.position.x = pWx;
      travelerCtrl.rootGroup.position.z = pWz;
      travelerCtrl.rootGroup.position.y += (curSurf.heightY - travelerCtrl.rootGroup.position.y) * Math.min(1, dt * 16);

      const speedRatio = isMoving ? clamp(speed / maxSpeed, 0.55, 1.25) : 1.0;
      travelerCtrl.update(dt, isMoving, speedRatio, yawDelta, timeSec);

      const ffLogic = getFireflyAnchorLogic();
      const ffSettled =
        state.fireflyState === 'lotus_pedestal' ||
        state.fireflyState === 'perchB' ||
        state.fireflyState === 'midPerch';
      levelHooks.fireflySwarm.update(
        dt,
        timeSec,
        logicToWorldX(ffLogic.x),
        logicToWorldZ(ffLogic.y),
        ffSettled
      );

      levelHooks.lotusSystem.update(timeSec);

      const tPos = travelerCtrl.rootGroup.position;
      syncCondensedWaterShadowMesh(levelHooks.shadowMeshA, evalResult.waterShadows[0] || null, tPos, timeSec);
      syncCondensedWaterShadowMesh(levelHooks.shadowMeshB, evalResult.waterShadows[1] || null, tPos, timeSec);

      const wu = levelHooks.waterMesh.material.uniforms;
      wu.u_time.value = timeSec;
      wu.u_travelerPos.value.copy(tPos);
      wu.u_fireflyPos.value.copy(levelHooks.fireflySwarm.anchorWorld);
      wu.u_onShadow.value = curSurf.deckKind === 'water_shadow' ? 1.0 : 0.0;

      levelHooks.updateLevelSpecific(dt);
      levelHooks.updateClickRing(dt);
    }

    // 6. 近身 [E] 提示气泡
    if (promptEl) {
      let nearest = null;
      let bestD = 84;
      if (!state.solved) {
        for (const it of getLevelInteractablesList()) {
          if (!it.active) continue;
          const d = Math.hypot(state.playerX - it.pos.x, state.playerY - it.pos.y);
          if (d <= bestD) {
            bestD = d;
            nearest = it;
          }
        }
      }
      if (nearest) {
        promptEl.style.display = 'block';
        promptEl.textContent = nearest.label;
        promptEl.onclick = () => {
          audio?.ensureContext();
          tryInteractNearPlayer(nearest.tag);
        };
      } else {
        promptEl.style.display = 'none';
      }
    }

    // 7. 过关判定与章节衔接
    if (!state.solved && evalResult.isSolved) {
      state.solved = true;
      state.stepCount += 1;
      waypointQueue = [];
      velX = 0;
      velY = 0;
      audio?.playVictory();
      emitTrail(true);
      syncBottomBarUI();

      if (state.levelIdx < SUMMER_LEVELS.length - 1) {
        levelTransitionTimer = 1.10;
        emitStatus(`【${CHAPTER_META.levels[state.levelIdx].name}】水影已渡，展卷入下一折……`);
      } else {
        emitStatus('三光接力踏出青绿石窟，夏夜萤火渐隐，步入暖金早秋！');
        if (!chapterCompleteFired) {
          chapterCompleteFired = true;
          if (typeof ctx.onChapterComplete === 'function') {
            ctx.onChapterComplete({
              chapterId: 'summer',
              levelsCompleted: 3,
              stepCount: state.stepCount,
            });
          }
        }
      }
    }

    if (levelTransitionTimer > 0) {
      levelTransitionTimer -= dt;
      if (levelTransitionTimer <= 0 && state.levelIdx < SUMMER_LEVELS.length - 1) {
        buildLevelScene(state.levelIdx + 1);
      }
    }

    if (!isPathB) {
      syncCamera(dt);
    }
  }

  function renderFrame() {
    if (pathB21) {
      pathB21.render(state, timeSec);
      lastDrawCalls = pathB21.drawCallsLastFrame;
      lastTriangles = pathB21.trianglesLastFrame;
      return;
    }
    if (!renderer || !scene || !camera) return;
    if (shadowDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
      shadowUpdatesCount++;
    }
    renderer.render(scene, camera);
    lastDrawCalls = renderer.info.render.calls;
    lastTriangles = renderer.info.render.triangles;
  }

  function onRaf(ts) {
    if (!mounted || unmounted || pausedByVisibility) {
      rafId = 0;
      return;
    }
    rafId = window.requestAnimationFrame(onRaf);
    const dt = lastFrameTs > 0 ? (ts - lastFrameTs) / 1000 : 1 / 60;
    lastFrameTs = ts;
    if (dt > 0.002 && dt < 0.25) {
      fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.12);
    }

    const t0 = performance.now();
    stepSimulation(dt);
    renderFrame();
    const frameMs = performance.now() - t0;
    recentFrameMs.push(frameMs);
    if (recentFrameMs.length > 60) recentFrameMs.shift();
  }

  // ==========================================================================
  // 3D Raycast 点击漫步 / 机关交互 + 右键微旋赏画 & 滚轮缩放
  // ==========================================================================
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const deckHitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DECK_SURFACE_Y);
  const waterHitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_SHADOW_Y);
  const tmpHit = new THREE.Vector3();
  const tmpPropVec = new THREE.Vector3();

  function handleCanvasLeftClick(clientX, clientY) {
    if (!mounted || !canvas || state.solved) return;
    audio?.ensureContext();

    if (pathB21) {
      const pt = pathB21.clientToLogic(clientX, clientY);
      const cfg = getSummerLevelConfig(state.levelIdx);
      // 1. Check direct click on East Wooden Lantern Post or Hanging Lantern bulb
      const hitPostBox = pt.x >= 872 && pt.x <= 952 && pt.y >= 460 && pt.y <= 586;
      if (hitPostBox || Math.hypot(pt.x - cfg.eastPostPos.x, pt.y - cfg.eastPostPos.y) <= 38) {
        navigateToAndInteract(cfg.eastPostPos, 'east_post');
        return;
      }
      // 2. Check direct click on North Qinglian Glowing Lotus Disk
      if (state.fireflyState === 'following' && Math.hypot(pt.x - cfg.lotusPedestalPos.x, pt.y - cfg.lotusPedestalPos.y) <= 58) {
        navigateToAndInteract(cfg.lotusPedestalPos, 'pedestal');
        return;
      }
      // 3. Check direct click on Stone-Cyan Firefly Swarm
      if (
        state.fireflyState === 'nest' &&
        state.lanternState === 'carried' &&
        Math.hypot(pt.x - cfg.fireflyNestPos.x, pt.y - cfg.fireflyNestPos.y) <= 54
      ) {
        navigateToAndInteract(cfg.fireflyNestPos, 'fireflies');
        return;
      }
      navigateToAndInteract(pt, null);
      return;
    }

    if (!camera) return;
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // 1. 优先检测是否点击了 3D 机关柱/青莲台/铜镜碑/灯架本体
    for (const it of getLevelInteractablesList()) {
      tmpPropVec.set(logicToWorldX(it.pos.x), DECK_SURFACE_Y + 0.65, logicToWorldZ(it.pos.y));
      if (raycaster.ray.distanceToPoint(tmpPropVec) <= 0.85) {
        navigateToAndInteract(it.pos, it.tag);
        return;
      }
    }

    // 2. 射线投射至石阶层 (Y=0.24) 或贴水影层 (Y=0.015)
    let targetLogic = null;
    if (raycaster.ray.intersectPlane(deckHitPlane, tmpHit)) {
      const cand = worldToLogic(tmpHit.x, tmpHit.z);
      const surf = sampleSummerSurfaceAt(evalResult, cand.x, cand.y);
      if (surf.walkable && surf.deckKind !== 'water_shadow') {
        targetLogic = cand;
      }
    }
    if (!targetLogic && raycaster.ray.intersectPlane(waterHitPlane, tmpHit)) {
      targetLogic = worldToLogic(tmpHit.x, tmpHit.z);
    }
    if (targetLogic) {
      navigateToAndInteract(targetLogic, null);
    }
  }

  function worldToClient(lx, ly) {
    if (pathB21) {
      return pathB21.logicToClient(lx, ly);
    }
    if (!canvas || !camera) return { clientX: 0, clientY: 0 };
    const rect = canvas.getBoundingClientRect();
    const surf = sampleSummerSurfaceAt(evalResult, lx, ly);
    const v = new THREE.Vector3(logicToWorldX(lx), surf.heightY, logicToWorldZ(ly));
    v.project(camera);
    return {
      clientX: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      clientY: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  function handleResize() {
    const sz = getViewportSize();
    if (pathB21) {
      pathB21.resize(sz.w, sz.h, qualityMode);
      return;
    }
    if (!renderer || !camera) return;
    renderer.setPixelRatio(computeTargetDpr());
    renderer.setSize(sz.w, sz.h, false);
    camera.aspect = sz.w / Math.max(1, sz.h);
    camera.updateProjectionMatrix();
    markShadowDirty();
  }

  const boundListeners = [];
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    boundListeners.push(() => target.removeEventListener(type, fn, opts));
  }

  return {
    async mount(startLevelIdx = 0) {
      if (mounted) {
        this.jumpToLevel(startLevelIdx);
        return;
      }
      if (!container) throw new Error('summerChapter.mount requires ctx.container');
      mounted = true;
      unmounted = false;
      sceneReady = false;
      chapterCompleteFired = false;

      audio = new SummerChapterAudio(assetBase);

      styleEl = document.createElement('style');
      styleEl.textContent = SUMMER_STYLE_CSS;
      document.head.appendChild(styleEl);

      wrapEl = document.createElement('div');
      wrapEl.className = 'sv-summer-wrap';

      silkOverlayEl = document.createElement('div');
      silkOverlayEl.className = 'sv-summer-silk';
      silkOverlayEl.style.backgroundImage = `url("${buildSilkScrollOverlayDataUrl(256)}")`;
      wrapEl.appendChild(silkOverlayEl);

      promptEl = document.createElement('button');
      promptEl.type = 'button';
      promptEl.className = 'sv-summer-prompt';
      wrapEl.appendChild(promptEl);

      barEl = document.createElement('div');
      barEl.className = 'sv-summer-bar';
      wrapEl.appendChild(barEl);

      container.innerHTML = '';
      container.appendChild(wrapEl);

      emitStatus('正在展卷载入《千里江山图》夏夜荷塘手绘真迹与法线光影层…');
      const [pathBAssets, loadedEntries] = await Promise.all([
        loadAndPreparePathB21Assets(assetBase),
        Promise.all(
          SUMMER_GLB_NAMES.map(async (name) => {
            const gltf = await fetchGlbAsset(`${assetBase}/models/opt/${name}.glb`);
            return [name, gltf];
          })
        ),
      ]);
      if (unmounted) {
        for (const [, g] of loadedEntries) g.disposeSource();
        return;
      }
      preparedPathB21Assets = pathBAssets;
      models = Object.fromEntries(loadedEntries);

      // 键盘与窗口事件
      listen(window, 'keydown', (e) => {
        if (!mounted) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        audio?.ensureContext();
        keysDown.add(e.code);
        if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) {
          tryInteractNearPlayer(null);
        } else if (e.code === 'KeyR' && !e.repeat) {
          buildLevelScene(state.levelIdx);
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
      });
      listen(window, 'keyup', (e) => {
        keysDown.delete(e.code);
      });
      listen(window, 'blur', () => {
        keysDown.clear();
      });
      listen(window, 'resize', handleResize);
      listen(wrapEl, 'contentvisibilityautostatechange', (e) => {
        pausedByVisibility = Boolean(e.skipped);
        if (!pausedByVisibility && mounted && !rafId) {
          lastFrameTs = 0;
          rafId = window.requestAnimationFrame(onRaf);
        }
      });

      if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(() => handleResize());
        resizeObserver.observe(wrapEl);
      }

      buildLevelScene(startLevelIdx);
      stepSimulation(1 / 60);
      renderFrame();
      lastFrameTs = 0;
      rafId = window.requestAnimationFrame(onRaf);
    },

    unmount() {
      if (unmounted) return;
      unmounted = true;
      mounted = false;
      sceneReady = false;

      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resizeObserver) {
        try { resizeObserver.disconnect(); } catch {}
        resizeObserver = null;
      }
      while (boundListeners.length > 0) {
        const off = boundListeners.pop();
        try { off(); } catch {}
      }
      keysDown.clear();
      waypointQueue = [];

      disposeCurrentLevel();
      teardownActiveEngineCanvas();
      preparedPathB21Assets = null;

      if (models) {
        for (const gltf of Object.values(models)) {
          try { gltf.disposeSource(); } catch {}
        }
        models = null;
      }

      if (audio) {
        audio.dispose();
        audio = null;
      }

      if (wrapEl && wrapEl.parentNode) wrapEl.parentNode.removeChild(wrapEl);
      if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      if (container) container.innerHTML = '';
      wrapEl = null;
      styleEl = null;
      canvas = null;
      silkOverlayEl = null;
      barEl = null;
      promptEl = null;
    },

    jumpToLevel(levelIdx) {
      if (!mounted || !models) return;
      chapterCompleteFired = false;
      buildLevelScene(levelIdx);
      stepSimulation(1 / 60);
      renderFrame();
    },

    resetLevel() {
      if (!mounted || !models) return;
      buildLevelScene(state.levelIdx);
      stepSimulation(1 / 60);
      renderFrame();
    },

    setQuality(mode) {
      qualityMode = mode === 'fine' ? 'fine' : 'smooth';
      if (mounted && (pathB21 || renderer)) {
        handleResize();
        renderFrame();
      }
    },

    getDebugState() {
      const avgFrameMs = recentFrameMs.length
        ? recentFrameMs.reduce((a, b) => a + b, 0) / recentFrameMs.length
        : 0;

      if (pathB21) {
        const pb = pathB21.getDebugTelemetry();
        return {
          chapterId: 'summer',
          sceneReady,
          levelIdx: state.levelIdx,
          levelId: state.levelId,
          levelName: CHAPTER_META.levels[state.levelIdx]?.name || '',
          solved: state.solved,
          chapterCompleteFired,
          chapterCompleted: chapterCompleteFired,
          playerPos: { x: Number(state.playerX.toFixed(2)), y: Number(state.playerY.toFixed(2)) },
          playerUv: {
            u: Number((state.playerX / SUMMER_PANEL_W).toFixed(4)),
            v: Number((state.playerY / SUMMER_PANEL_H).toFixed(4)),
          },
          playerWorldPos: [
            Number(logicToWorldX(state.playerX).toFixed(3)),
            0,
            Number(logicToWorldZ(state.playerY).toFixed(3)),
          ],
          ...pb,
          fps: Number(fpsSmooth.toFixed(1)),
          avgFrameMs: Number(avgFrameMs.toFixed(2)),
          stepCount: state.stepCount,
          quality: qualityMode,
          shadowUpdatesCount,
          cameraYawDeg: 0,
          cameraDist: Number((14.8 / pb.zoom).toFixed(2)),
          lanternState: state.lanternState,
          fireflyState: state.fireflyState,
          standAngle: state.standAngle,
          stele1: state.stele1,
          stele2: state.stele2,
          bridgeConnected: evalResult.bridgeConnected,
        };
      }

      const animDbg = travelerCtrl
        ? travelerCtrl.getAnimDebug()
        : { animState: 'Idle', walkBlend: 0, footLZ: 0, footRZ: 0, footDiffZ: 0, legStrideDelta: 0 };
      const wPos = travelerCtrl ? travelerCtrl.rootGroup.position : new THREE.Vector3();
      const dpr = renderer ? Number(renderer.getPixelRatio().toFixed(2)) : computeTargetDpr();
      const glErr = renderer ? renderer.getContext().getError() : 0;

      return {
        chapterId: 'summer',
        sceneReady,
        levelIdx: state.levelIdx,
        levelId: state.levelId,
        levelName: CHAPTER_META.levels[state.levelIdx]?.name || '',
        solved: state.solved,
        chapterCompleteFired,
        chapterCompleted: chapterCompleteFired,
        playerPos: { x: Number(state.playerX.toFixed(2)), y: Number(state.playerY.toFixed(2)) },
        playerWorldPos: [Number(wPos.x.toFixed(3)), Number(wPos.y.toFixed(3)), Number(wPos.z.toFixed(3))],
        rendererMode: renderer ? 'threejs_3d' : 'loading',
        ...animDbg,
        fps: Number(fpsSmooth.toFixed(1)),
        avgFrameMs: Number(avgFrameMs.toFixed(2)),
        drawCalls: lastDrawCalls,
        triangles: lastTriangles,
        stepCount: state.stepCount,
        quality: qualityMode,
        dpr,
        renderDpr: dpr,
        shadowAutoUpdate: renderer ? renderer.shadowMap.autoUpdate : false,
        shadowMapSize: moonDirLight ? moonDirLight.shadow.mapSize.x : 1024,
        shadowUpdatesCount,
        glError: glErr,
        cameraFov: camera ? camera.fov : 40,
        cameraPitchDeg: Number(THREE.MathUtils.radToDeg(camState.pitch).toFixed(2)),
        cameraYawDeg: Number(THREE.MathUtils.radToDeg(camState.yaw).toFixed(2)),
        cameraDist: Number(camState.dist.toFixed(2)),
        waterShadowY: WATER_SHADOW_Y,
        lanternState: state.lanternState,
        fireflyState: state.fireflyState,
        standAngle: state.standAngle,
        stele1: state.stele1,
        stele2: state.stele2,
        bridgeConnected: evalResult.bridgeConnected,
      };
    },

    // Deterministic & real-time automation hooks for E2E verification
    advanceFrames(count = 1, dt = 1 / 60) {
      for (let i = 0; i < count; i++) stepSimulation(dt);
      renderFrame();
      return this.getDebugState();
    },
    worldToClient,
    walkTo(lx, ly, interactTag = null) {
      return navigateToAndInteract({ x: lx, y: ly }, interactTag);
    },
    walkToWorld(wx, wz, interactTag = null) {
      const pt = worldToLogic(wx, wz);
      return navigateToAndInteract(pt, interactTag);
    },
    interact(explicitTag = null) {
      const ok = tryInteractNearPlayer(explicitTag);
      renderFrame();
      return ok;
    },
    triggerInteract(explicitTag = null) {
      return this.interact(explicitTag);
    },
    setCameraZoom(dist, focusPlayer = false) {
      if (pathB21) {
        // Support both zoom multiplier (1.0..2.2) and 3D-style dist (~8.0 -> 1.85x zoom)
        const zoomFactor = dist <= 3.0 ? dist : clamp(14.8 / Math.max(6.5, dist), 1.0, 2.25);
        pathB21.setZoom(zoomFactor, focusPlayer, { x: state.playerX, y: state.playerY });
        renderFrame();
        return;
      }
      camState.dist = camState.targetDist = clamp(dist, 7.5, 22.0);
      if (focusPlayer && travelerCtrl) {
        orbitTarget.copy(travelerCtrl.rootGroup.position);
        orbitTarget.y += 0.65;
        const cp = Math.cos(camState.pitch);
        camera.position.set(
          orbitTarget.x + Math.sin(camState.yaw) * cp * camState.dist,
          orbitTarget.y + Math.sin(camState.pitch) * camState.dist,
          orbitTarget.z + Math.cos(camState.yaw) * cp * camState.dist
        );
        camera.lookAt(orbitTarget);
        camera.updateMatrixWorld(true);
      } else {
        syncCamera(0.2);
      }
      renderFrame();
    },
    resetCamera() {
      if (pathB21) {
        pathB21.resetCamera({ x: state.playerX, y: state.playerY });
        renderFrame();
        return;
      }
      camState.yaw = camState.targetYaw = camState.canonicalYaw;
      camState.pitch = camState.targetPitch = camState.canonicalPitch;
      camState.dist = camState.targetDist = camState.canonicalDist;
      syncCamera(0.2);
      renderFrame();
    },
    setKeyState(code, down) {
      if (down) keysDown.add(code);
      else keysDown.delete(code);
    },
  };
}
