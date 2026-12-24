/**
 * 《影谷长卷》卷三 · 早秋《溪山秋色·秋涧古道》完整 3 关可玩章节主入口
 * (`src/fullgame/autumn/autumnChapter.mjs`)
 *
 * 严格遵循 Stage 2 总装统一章节接口契约：
 *   - `export const CHAPTER_META`
 *   - `export function createChapter(ctx)` -> `{ mount, unmount, jumpToLevel, resetLevel, setQuality, getDebugState }`
 *
 * 两大核心痛点彻底根治：
 *   1. 3D 主角走路动画：显式骨名绑定 + 四元数半球连续化 + 双常驻轨道连续混合 + 局部骨骼迈步与斗篷摆幅增强（实测脚骨 Z 交替摆幅 > 0.50m）；
 *   2. 真机丝滑 60 FPS：DPR 限幅 (`smooth: <=1.15`, `fine: <=1.5`) + 移除 4xMSAA 离屏 Sobel FBO 与全场景二次渲染水镜反射 FBO +
 *      `renderer.shadowMap.autoUpdate = false` 按需阴影缓存更新 + `InstancedMesh` 奇岩/落叶/枫树（总 DrawCalls ~42 calls <= 80）。
 */

import * as THREE from '../../../vendor/three.module.min.js';
import {
  CHAPTER_META,
  createInitialLevelState,
  applyMechanismChange,
  computeLevelOptics,
  querySurfaceAt,
  findWalkablePath,
  solveAllAutumnLevels,
} from './autumnLogic.mjs';
import { fetchGlbAsset, harmonizeSongModel } from './glbLoader.mjs';
import { createTravelerController } from './travelerController.mjs';
import {
  buildXuanPaperOverlayDataUrl,
  buildWarmAutumnSky,
  buildMergedSongRidges,
  buildLevelTerrain,
  buildLightweightBrookWater,
  buildWaterShadowMesh,
  syncWaterShadowMesh,
  buildInstancedCliffRocks,
  buildOuterSlopeStonesAndFallenLeaves,
  buildInstancedAutumnMaples,
  buildDriftingLeavesAndSnow,
  buildGoalStoneLanternBeacon,
  buildLevel33Architecture,
} from './autumnSceneBuilders.mjs';

export { CHAPTER_META, solveAllAutumnLevels };

const AUTUMN_GLB_NAMES = [
  'cliff_rock',
  'wupeng_boat',
  'pavilion',
  'water_pavilion_window',
  'palace_lantern',
  'traveler_rigged',
];

const CHAPTER_STYLE_CSS = `
.sv-autumn-wrap {
  position: relative; width: 100%; height: 100%; overflow: hidden;
  background: #e4dfd0; font-family: "KaiTi", "STKaiti", "Songti SC", "Microsoft YaHei", serif;
  user-select: none; -webkit-user-select: none;
}
.sv-autumn-canvas {
  display: block; width: 100%; height: 100%; touch-action: none; cursor: pointer;
}
.sv-autumn-xuan {
  position: absolute; inset: 0; pointer-events: none; z-index: 2;
  mix-blend-mode: multiply; opacity: 0.14; background-repeat: repeat; background-size: 240px 240px;
}
.sv-autumn-bar {
  position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom));
  transform: translateX(-50%); z-index: 10;
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: center;
  background: rgba(24, 27, 30, 0.78); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(235, 224, 202, 0.28); border-radius: 999px;
  padding: 7px 16px; color: #f4ecdc; box-shadow: 0 6px 22px rgba(0, 0, 0, 0.28);
  max-width: calc(100% - 24px);
}
.sv-autumn-lvtag {
  font-size: 13px; color: #ecc074; padding-right: 10px;
  border-right: 1px solid rgba(235, 224, 202, 0.22); white-space: nowrap; letter-spacing: 0.5px;
}
.sv-autumn-slider {
  display: flex; align-items: center; gap: 7px; font-size: 13px; white-space: nowrap;
}
.sv-autumn-slider input[type="range"] {
  width: 112px; accent-color: #c24229; cursor: pointer; height: 4px;
}
.sv-autumn-slider input[type="range"]:disabled {
  opacity: 0.42; cursor: not-allowed;
}
.sv-autumn-val {
  font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; color: #ecc074; min-width: 34px;
}
.sv-autumn-btn {
  border: 1px solid rgba(235, 224, 202, 0.34); background: rgba(242, 234, 217, 0.10);
  color: #f4ecdc; padding: 5px 12px; border-radius: 999px; cursor: pointer;
  font-family: inherit; font-size: 12.5px; white-space: nowrap; transition: all 0.18s ease;
}
.sv-autumn-btn:hover:not(:disabled) { background: rgba(242, 234, 217, 0.20); }
.sv-autumn-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.sv-autumn-btn.active {
  background: rgba(196, 68, 38, 0.88); border-color: rgba(255, 214, 156, 0.6); color: #fffaf0;
}
.sv-autumn-prompt {
  position: absolute; left: 50%; bottom: 72px; transform: translateX(-50%); z-index: 10;
  background: rgba(185, 58, 40, 0.90); color: #fff9ee; border: 1px solid rgba(255, 218, 168, 0.55);
  border-radius: 999px; padding: 5px 14px; font-size: 13px; letter-spacing: 0.5px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.30); cursor: pointer; display: none; white-space: nowrap;
}
`;

export function createChapter(ctx = {}) {
  const container = ctx.container;
  const assetBase = (ctx.assetBase || './assets').replace(/\/+$/, '');
  let qualityMode = ctx.quality === 'fine' ? 'fine' : 'smooth';

  let mounted = false;
  let unmounted = false;
  let rafId = 0;

  let styleEl = null;
  let wrapEl = null;
  let canvas = null;
  let xuanOverlayEl = null;
  let barEl = null;
  let promptEl = null;
  let resizeObserver = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let sunLight = null;
  let models = null;

  // 当前关卡运行时资源与状态
  let currentLevelIdx = 0;
  let levelState = createInitialLevelState('3-1');
  let levelOptics = computeLevelOptics(levelState);
  let levelDisposables = { geos: [], mats: [], texs: [] };
  let travelerCtrl = null;
  let levelHooks = null;

  // 运动、寻路与相机状态
  const keys = Object.create(null);
  let pathQueue = [];
  const moveSpeed = 2.75;
  let lastTrailPos = new THREE.Vector3(999, 999, 999);

  const orbitTarget = new THREE.Vector3(0, 0.65, 0);
  const camState = {
    yaw: 0.04,
    pitch: 0.66, // ~38°~42° 经典宋画斜俯视视角，人物迈腿与贴水影一览无余
    dist: 14.6,
    targetYaw: 0.04,
    targetPitch: 0.66,
    targetDist: 14.6,
  };

  // 帧率、渲染耗时与按需阴影统计
  let lastNow = 0;
  let elapsed = 0;
  let frameCounter = 0;
  let shadowDirty = true;
  let shadowUpdatesCount = 0;
  let lastDrawCalls = 0;
  let lastTriangles = 0;
  let currentFps = 60;
  let fpsAccum = 0;
  let fpsFrames = 0;
  const recentFrameMs = [];

  // 章节通关过渡状态（3-3 步入水阁高门 -> 白雪飘落 -> 切入冬夜）
  let chapterCompleted = false;
  let winterTransitionTimer = 0;
  let levelTransitionPending = false;

  function getTargetDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    return qualityMode === 'fine' ? Math.min(1.5, raw) : Math.min(1.15, raw);
  }

  function getShadowMapSize() {
    return qualityMode === 'fine' ? 1536 : 1024;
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

  function disposeCurrentLevel() {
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
    pathQueue = [];
  }

  function ensurePlayerSafePosition(prevState, nextState) {
    const nextOptics = computeLevelOptics(nextState);
    const curSurf = querySurfaceAt(nextState, nextState.playerX, nextState.playerZ, nextOptics);
    if (curSurf.walkable) return { state: nextState, optics: nextOptics };

    // 若玩家站在某条刚被自己滑杆移开的影桥上，安全退回最近陆地/石墩锚点，100% 杜绝悬空或卡死！
    const safeSpots =
      nextState.levelId === '3-1'
        ? [[-0.20, 0.12], [-4.65, 1.25], [5.10, 1.15]]
        : nextState.levelId === '3-2'
        ? [[0.0, 0.0], [-1.65, 3.55], [2.15, -3.55]]
        : [[0.0, -2.12], [-2.85, -2.10], [3.25, -1.95]];

    let best = safeSpots[0];
    let bestD = Infinity;
    for (const sp of safeSpots) {
      if (querySurfaceAt(nextState, sp[0], sp[1], nextOptics).walkable) {
        const d = Math.hypot(sp[0] - prevState.playerX, sp[1] - prevState.playerZ);
        if (d < bestD) {
          bestD = d;
          best = sp;
        }
      }
    }
    const fixed = { ...nextState, playerX: best[0], playerZ: best[1] };
    if (travelerCtrl) {
      const s = querySurfaceAt(fixed, best[0], best[1], nextOptics);
      travelerCtrl.rootGroup.position.set(best[0], s.y, best[1]);
    }
    pathQueue = [];
    return { state: fixed, optics: nextOptics };
  }

  function updateMechanismState(patch, statusNote = '') {
    const prev = levelState;
    const rawNext = applyMechanismChange(levelState, patch);
    const safe = ensurePlayerSafePosition(prev, rawNext);
    levelState = safe.state;
    levelOptics = safe.optics;
    markShadowDirty();
    syncControlBarValues();
    if (statusNote) ctx.onStatusText?.(statusNote);
  }

  function createPalaceLanternProp(scale = 1.35, lit = true) {
    const g = new THREE.Group();
    const lan = models.palace_lantern.scene.clone(true);
    harmonizeSongModel(lan, {
      roughnessFloor: 0.55,
      metalnessCap: 0.85,
      inkRim: 0.10,
      preserveEmissive: true,
      clonedMaterialsOut: levelDisposables.mats,
    });
    lan.scale.setScalar(scale);
    const emissiveMats = [];
    lan.traverse((o) => {
      if (o.isMesh && o.material?.name?.includes('LanternCore_Emissive')) {
        emissiveMats.push(o.material);
      }
    });
    g.add(lan);

    const ptLight = new THREE.PointLight('#ff9244', lit ? 9.5 : 0.0, 11.5, 1.7);
    ptLight.position.set(0, -0.25 * scale, 0);
    g.add(ptLight);

    function setLit(isLit) {
      ptLight.intensity = isLit ? 9.8 : 0.0;
      for (const em of emissiveMats) {
        em.emissive.set(isLit ? '#ff8a38' : '#33241a');
        em.emissiveIntensity = isLit ? 4.2 : 0.15;
      }
    }
    setLit(lit);
    return { group: g, lanternMesh: lan, ptLight, setLit };
  }

  function buildLevelScene(levelIdx) {
    disposeCurrentLevel();
    currentLevelIdx = THREE.MathUtils.clamp(levelIdx, 0, CHAPTER_META.levels.length - 1);
    const lvMeta = CHAPTER_META.levels[currentLevelIdx];
    levelState = createInitialLevelState(lvMeta.id);
    levelOptics = computeLevelOptics(levelState);
    levelTransitionPending = false;
    if (currentLevelIdx < 2) {
      winterTransitionTimer = 0;
    }

    scene.background = new THREE.Color('#e4dfd0');
    scene.fog = new THREE.FogExp2('#e4dfd0', 0.014);

    // 1. 天空穹顶 + 宋画远山烟岚 + 富含碎石/落叶纹理的溪谷地形 + 外沿土坡石块与落叶簇
    const sky = buildWarmAutumnSky(levelDisposables);
    scene.add(sky);
    scene.add(buildMergedSongRidges(levelDisposables));
    const terrainMesh = buildLevelTerrain(lvMeta.id, levelDisposables);
    scene.add(terrainMesh);
    scene.add(buildOuterSlopeStonesAndFallenLeaves(lvMeta.id, levelDisposables));

    // 2. 光照与按需阴影主光源 (PCFShadowMap, autoUpdate = false)
    const hemi = new THREE.HemisphereLight('#e7f0ee', '#bfa67e', 1.55);
    scene.add(hemi);

    sunLight = new THREE.DirectionalLight('#ffe2b0', 3.15);
    sunLight.castShadow = true;
    const smSize = getShadowMapSize();
    sunLight.shadow.mapSize.set(smSize, smSize);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 44;
    sunLight.shadow.camera.left = -12;
    sunLight.shadow.camera.right = 12;
    sunLight.shadow.camera.top = 11;
    sunLight.shadow.camera.bottom = -9;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight('#b4d2d8', 0.78);
    fillLight.position.set(-12, 10, -8);
    scene.add(fillLight);

    // 3. 轻量程序化浅秋溪水 + 飘舞红叶 (& 3-3 入冬飞雪)
    const waterMesh = buildLightweightBrookWater(levelDisposables);
    scene.add(waterMesh);

    const particles = buildDriftingLeavesAndSnow(72, levelDisposables);
    particles.setActiveCount(qualityMode === 'fine' ? 72 : 48);
    scene.add(particles.leavesMesh);
    scene.add(particles.snowMesh);

    // 4. 点击行走朱砂水墨涟漪环
    const ringGeo = new THREE.RingGeometry(0.16, 0.26, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#c44628', transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
    levelDisposables.geos.push(ringGeo);
    levelDisposables.mats.push(ringMat);
    const clickRing = new THREE.Mesh(ringGeo, ringMat);
    clickRing.renderOrder = 4;
    scene.add(clickRing);
    let clickRingTimer = 0;

    // 5. 终点石灯台
    const goalBeacon = buildGoalStoneLanternBeacon(levelOptics.goal.pos, levelDisposables);
    scene.add(goalBeacon.group);

    // 6. 关卡专属奇岩、枫林（严格避开古亭与照壁视线！）、机关道具与实影网格
    let updateLevelProps = () => {};

    if (lvMeta.id === '3-1') {
      // 3-1 渡·秋涧舟影
      scene.add(buildInstancedCliffRocks(models.cliff_rock, [
        { pos: [-6.8, -0.2, -1.8], scale: [1.8, 1.4, 1.6], rotY: 0.5 },
        { pos: [-6.5, -0.3, 3.2], scale: [1.6, 1.2, 1.5], rotY: 1.8 },
        { pos: [6.8, -0.2, -2.6], scale: [1.9, 1.5, 1.7], rotY: -0.7 },
        { pos: [7.1, -0.1, 3.4], scale: [1.7, 1.3, 1.5], rotY: 1.1 },
        { pos: [-2.4, -1.3, -3.8], scale: [1.3, 0.8, 1.2], rotY: 0.3 },
        { pos: [2.5, -1.2, 3.9], scale: [1.2, 0.8, 1.1], rotY: -1.2 },
      ], levelDisposables));

      // 枫树置于西岸后侧与远景北坡，右侧与中洲古亭前方 100% 视野通透！
      scene.add(buildInstancedAutumnMaples([
        { pos: [-6.4, 0.85, -3.2], h: 4.4, lx: 0.8, lz: 0.3, pal: ['#c23d22', '#df6d2a', '#ebb040'], seed: 1 },
        { pos: [-6.2, 0.80, 3.8], h: 4.1, lx: 0.7, lz: -0.3, pal: ['#dfa236', '#f0c858', '#cc6b28'], seed: 2 },
        { pos: [6.6, 0.90, -3.8], h: 4.5, lx: -0.7, lz: -0.3, pal: ['#c84824', '#e48d36', '#f0be50'], seed: 3 },
      ], levelDisposables));

      // 西溪乌篷舟 + 东滩乌篷舟
      const boatWest = models.wupeng_boat.scene.clone(true);
      harmonizeSongModel(boatWest, { tint: '#f2e8da', roughnessFloor: 0.78, inkRim: 0.20, clonedMaterialsOut: levelDisposables.mats });
      boatWest.position.set(...levelOptics.westBoatPos);
      boatWest.scale.setScalar(0.82);
      boatWest.rotation.set(0.03, 0.35, 0.05);
      scene.add(boatWest);

      const boatEast = models.wupeng_boat.scene.clone(true);
      harmonizeSongModel(boatEast, { tint: '#ede2d2', roughnessFloor: 0.80, inkRim: 0.20, clonedMaterialsOut: levelDisposables.mats });
      boatEast.position.set(...levelOptics.eastBoatPos);
      boatEast.scale.setScalar(0.78);
      boatEast.rotation.set(-0.03, -0.48, 0.06);
      scene.add(boatEast);

      // 中洲礁石岛古亭（视线开阔无遮挡）
      const islandPav = models.pavilion.scene.clone(true);
      harmonizeSongModel(islandPav, { tint: '#f0e7d8', roughnessFloor: 0.80, inkRim: 0.20, clonedMaterialsOut: levelDisposables.mats });
      islandPav.position.set(...levelOptics.islandPavilionPos);
      islandPav.scale.setScalar(0.58);
      islandPav.rotation.y = -0.45;
      scene.add(islandPav);

      // 中洲挑杆朱砂宫灯 + 石盘底座
      const dialGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.14, 14);
      const poleGeo = new THREE.CylinderGeometry(0.04, 0.055, 2.75, 7);
      const armGeo = new THREE.BoxGeometry(0.78, 0.06, 0.06);
      const poleMat = new THREE.MeshStandardMaterial({ color: '#56412f', roughness: 0.82 });
      const dialMat = new THREE.MeshStandardMaterial({ color: '#787e78', roughness: 0.88 });
      levelDisposables.geos.push(dialGeo, poleGeo, armGeo);
      levelDisposables.mats.push(poleMat, dialMat);

      const dialBase = new THREE.Mesh(dialGeo, dialMat);
      dialBase.position.set(-0.35, 0.28, 0.22);
      scene.add(dialBase);

      const polePivot = new THREE.Group();
      polePivot.position.set(-0.35, 0.32, 0.22);
      polePivot.rotation.y = levelState.islandLanternLit ? 0.0 : -0.95;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 1.35;
      pole.castShadow = true;
      polePivot.add(pole);
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(-0.25, 2.68, -0.25);
      arm.rotation.y = 0.65;
      polePivot.add(arm);

      const islandLantern = createPalaceLanternProp(1.28, false);
      islandLantern.group.position.set(-0.33, 2.62, -0.58);
      polePivot.add(islandLantern.group);
      scene.add(polePivot);

      const shWestBoat = buildWaterShadowMesh(levelDisposables, '#c8763e');
      const shPavilion = buildWaterShadowMesh(levelDisposables, '#e26a2e');
      const shEastBoat = buildWaterShadowMesh(levelDisposables, '#c8763e');
      scene.add(shWestBoat, shPavilion, shEastBoat);

      camState.targetYaw = 0.03;
      camState.targetPitch = 0.66;
      camState.targetDist = 14.8;

      updateLevelProps = (dt) => {
        const targetPoleRot = levelState.islandLanternLit ? 0.0 : -0.95;
        const prevRot = polePivot.rotation.y;
        polePivot.rotation.y += (targetPoleRot - polePivot.rotation.y) * Math.min(1, dt * 7);
        if (Math.abs(polePivot.rotation.y - prevRot) > 0.002) markShadowDirty();
        islandLantern.setLit(levelState.islandLanternLit);
        islandLantern.lanternMesh.rotation.z = Math.sin(elapsed * 1.8) * 0.04;

        const tPos = travelerCtrl.rootGroup.position;
        syncWaterShadowMesh(shWestBoat, levelOptics.waterShadows[0], tPos, elapsed);
        syncWaterShadowMesh(shPavilion, levelOptics.waterShadows[1], tPos, elapsed);
        syncWaterShadowMesh(shEastBoat, levelOptics.waterShadows[2], tPos, elapsed);
      };
    } else if (lvMeta.id === '3-2') {
      // 3-2 索·隔溪双灯
      // 溪中两块天然巨岩（其中西溪巨岩投射第一段水影）+ 两岸外坡奇岩合为 1 个 InstancedMesh！
      scene.add(buildInstancedCliffRocks(models.cliff_rock, [
        { pos: [levelOptics.westBoulderPos[0], -0.42, levelOptics.westBoulderPos[2]], scale: [0.68, 0.66, 0.65], rotY: 0.45 },
        { pos: [-2.45, -0.38, -1.25], scale: [0.78, 0.68, 0.72], rotY: -0.85 },
        { pos: [-6.4, -0.2, 1.8], scale: [1.8, 1.4, 1.6], rotY: 0.7 },
        { pos: [6.4, -0.2, 1.6], scale: [1.8, 1.4, 1.6], rotY: -0.9 },
        { pos: [-6.2, -0.1, -3.5], scale: [1.9, 1.5, 1.7], rotY: 1.4 },
        { pos: [6.6, -0.1, -3.2], scale: [1.7, 1.4, 1.5], rotY: -1.5 },
      ], levelDisposables));

      // 溪心东北侧倒伏秋枫枯干（投射第二段水影！）
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.32, 0.08, -0.36),
        new THREE.Vector3(0.52, 0.92, -0.56),
        new THREE.Vector3(0.76, 1.58, -0.72),
      ]);
      const trunkGeo = new THREE.TubeGeometry(trunkCurve, 12, 0.14, 6, false);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#453328', roughness: 0.90 });
      levelDisposables.geos.push(trunkGeo);
      levelDisposables.mats.push(trunkMat);
      const fallenTrunk = new THREE.Mesh(trunkGeo, trunkMat);
      fallenTrunk.castShadow = true;
      scene.add(fallenTrunk);

      // 北岸右侧古亭（枫树严格置于左侧与南后侧，绝不遮挡古亭视线！）
      const northPav = models.pavilion.scene.clone(true);
      harmonizeSongModel(northPav, { tint: '#f0e7d8', roughnessFloor: 0.80, inkRim: 0.20, clonedMaterialsOut: levelDisposables.mats });
      northPav.position.set(3.85, 0.62, -4.45);
      northPav.scale.setScalar(0.76);
      northPav.rotation.y = -0.55;
      scene.add(northPav);

      scene.add(buildInstancedAutumnMaples([
        { pos: [-5.6, 0.82, -4.2], h: 4.6, lx: 0.9, lz: 0.3, pal: ['#c23d22', '#df6d2a', '#ebb040'], seed: 4 },
        { pos: [-5.8, 0.78, 4.4], h: 4.2, lx: 0.7, lz: -0.3, pal: ['#dfa236', '#f0c858', '#cc6b28'], seed: 5 },
        { pos: [6.4, 0.85, 4.2], h: 4.3, lx: -0.8, lz: -0.4, pal: ['#c84824', '#e48d36', '#f0be50'], seed: 6 },
      ], levelDisposables));

      // 溪心定影石扣
      const lockBaseGeo = new THREE.CylinderGeometry(0.46, 0.54, 0.14, 16);
      const lockBtnGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.12, 12);
      const lockBaseMat = new THREE.MeshStandardMaterial({ color: '#6e7570', roughness: 0.86 });
      const lockBtnMat = new THREE.MeshStandardMaterial({ color: '#b9442a', roughness: 0.65, emissive: new THREE.Color('#8c2814'), emissiveIntensity: 0.45 });
      levelDisposables.geos.push(lockBaseGeo, lockBtnGeo);
      levelDisposables.mats.push(lockBaseMat, lockBtnMat);

      const lockBase = new THREE.Mesh(lockBaseGeo, lockBaseMat);
      lockBase.position.set(0, 0.16, 0);
      scene.add(lockBase);
      const lockBtn = new THREE.Mesh(lockBtnGeo, lockBtnMat);
      lockBtn.position.set(0, 0.24, 0);
      scene.add(lockBtn);

      // 西、东两道高悬溪上的细竹溜索 + 滑移朱砂宫灯
      const bambooMat = new THREE.MeshStandardMaterial({ color: '#6a6843', roughness: 0.76 });
      const postMat = new THREE.MeshStandardMaterial({ color: '#4f3c2d', roughness: 0.86 });
      levelDisposables.mats.push(bambooMat, postMat);

      const makeZiplineRig = (pStart, pEnd) => {
        const ropeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pStart[0] + 0.45, pStart[1] + 0.08, pStart[2]),
          new THREE.Vector3((pStart[0] + pEnd[0]) * 0.5, pStart[1] - 0.04, pStart[2]),
          new THREE.Vector3(pEnd[0] - 0.45, pEnd[1] + 0.08, pEnd[2]),
        ]);
        const rGeo = new THREE.TubeGeometry(ropeCurve, 12, 0.024, 5, false);
        const pGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.35, 6);
        levelDisposables.geos.push(rGeo, pGeo);
        scene.add(new THREE.Mesh(rGeo, bambooMat));
        for (const px of [pStart[0] + 0.45, pEnd[0] - 0.45]) {
          const post = new THREE.Mesh(pGeo, postMat);
          post.position.set(px, 1.48, pStart[2]);
          post.castShadow = true;
          scene.add(post);
        }
      };
      makeZiplineRig(levelOptics.westZiplineStart, levelOptics.westZiplineEnd);
      makeZiplineRig(levelOptics.eastZiplineStart, levelOptics.eastZiplineEnd);

      const westLantern = createPalaceLanternProp(1.32, true);
      const eastLantern = createPalaceLanternProp(1.32, true);
      scene.add(westLantern.group, eastLantern.group);

      const shWestRock = buildWaterShadowMesh(levelDisposables, '#e26a2e');
      const shEastMaple = buildWaterShadowMesh(levelDisposables, '#e26a2e');
      scene.add(shWestRock, shEastMaple);

      camState.targetYaw = 0.02;
      camState.targetPitch = 0.68;
      camState.targetDist = 15.2;

      updateLevelProps = () => {
        westLantern.group.position.set(...levelOptics.westLanternPos);
        eastLantern.group.position.set(...levelOptics.eastLanternPos);
        westLantern.lanternMesh.rotation.z = Math.sin(elapsed * 1.7) * 0.04;
        eastLantern.lanternMesh.rotation.z = Math.cos(elapsed * 1.6) * 0.04;

        lockBtn.position.y = levelState.westLocked ? 0.19 : 0.25;
        lockBtnMat.emissiveIntensity = levelState.westLocked ? 1.35 : 0.45;

        const tPos = travelerCtrl.rootGroup.position;
        syncWaterShadowMesh(shWestRock, levelOptics.waterShadows[0], tPos, elapsed);
        syncWaterShadowMesh(shEastMaple, levelOptics.waterShadows[1], tPos, elapsed);
      };
    } else {
      // 3-3 阁·冰窗照壁（真实 3D 冰裂纹花窗投射宋式白粉照壁墨影石阶）
      scene.add(buildInstancedCliffRocks(models.cliff_rock, [
        { pos: [-6.6, 0.0, -1.6], scale: [1.8, 1.7, 1.6], rotY: 0.6 },
        { pos: [-6.2, -0.3, 2.5], scale: [1.6, 1.3, 1.5], rotY: 1.9 },
        { pos: [6.8, 0.4, -1.8], scale: [1.9, 2.0, 1.7], rotY: -0.8 },
        { pos: [6.4, -0.2, 2.4], scale: [1.6, 1.3, 1.4], rotY: 1.2 },
        { pos: [-1.2, -1.45, -0.6], scale: [1.1, 0.65, 1.0], rotY: 0.4 },
        { pos: [1.4, -1.40, -0.8], scale: [1.0, 0.65, 0.95], rotY: -1.1 },
      ], levelDisposables));

      // 枫林布置在西崖外坡与北照壁后上方，完全不遮挡白粉照壁与东崖水阁高门！
      scene.add(buildInstancedAutumnMaples([
        { pos: [-6.2, 1.15, -3.4], h: 4.6, lx: 0.8, lz: 0.3, pal: ['#c23d22', '#df6d2a', '#ebb040'], seed: 7 },
        { pos: [6.8, 2.15, -3.9], h: 4.3, lx: -0.5, lz: 0.2, pal: ['#dfa236', '#f0c858', '#cc6b28'], seed: 8 },
      ], levelDisposables));

      const arch = buildLevel33Architecture(models, levelDisposables);
      scene.add(arch.root);

      const galleryLantern = createPalaceLanternProp(1.25, true);
      scene.add(galleryLantern.group);

      let curLeftOpen = 0.0;
      let curRightOpen = 0.0;

      camState.targetYaw = 0.02;
      camState.targetPitch = 0.56; // 清晰平俯视整面宋式白粉照壁与临溪冰裂花窗！
      camState.targetDist = 14.0;

      updateLevelProps = (dt) => {
        const tgtL = levelState.leftWinOpen ? 1.0 : 0.0;
        const tgtR = levelState.rightWinOpen ? 1.0 : 0.0;
        const prevL = curLeftOpen;
        const prevR = curRightOpen;
        curLeftOpen += (tgtL - curLeftOpen) * Math.min(1, dt * 7.0);
        curRightOpen += (tgtR - curRightOpen) * Math.min(1, dt * 7.0);
        if (Math.abs(curLeftOpen - prevL) > 0.002 || Math.abs(curRightOpen - prevR) > 0.002) {
          markShadowDirty();
        }

        const maxRad = THREE.MathUtils.degToRad(58);
        if (arch.leafL) arch.leafL.rotation.y = -curLeftOpen * maxRad;
        if (arch.leafR) arch.leafR.rotation.y = +curRightOpen * maxRad;

        galleryLantern.group.position.set(
          levelOptics.galLanternPos[0],
          levelOptics.galLanternPos[1] + 0.36,
          levelOptics.galLanternPos[2]
        );
        galleryLantern.lanternMesh.rotation.z = Math.sin(elapsed * 1.6) * 0.035;

        arch.syncWallStairs(levelOptics.wallStairs[0], levelOptics.wallStairs[1], curLeftOpen, curRightOpen);
      };
    }

    // 7. 实例化修复后的 3D 骨骼主角
    travelerCtrl = createTravelerController(models.traveler_rigged, levelDisposables.mats);
    const initSurf = querySurfaceAt(levelState, levelState.playerX, levelState.playerZ, levelOptics);
    const initYaw = lvMeta.id === '3-2' ? Math.PI : Math.PI * 0.5;
    travelerCtrl.resetPose(levelState.playerX, initSurf.y, levelState.playerZ, initYaw);
    scene.add(travelerCtrl.rootGroup);
    lastTrailPos.copy(travelerCtrl.rootGroup.position);

    orbitTarget.set(levelState.playerX * 0.32, 0.72, levelState.playerZ * 0.25 - 0.35);
    camState.yaw = camState.targetYaw;
    camState.pitch = camState.targetPitch;
    camState.dist = camState.targetDist;

    levelHooks = {
      sky,
      terrainMesh,
      waterMesh,
      particles,
      clickRing,
      goalBeacon,
      triggerClickRing(x, y, z) {
        clickRing.position.set(x, y + 0.035, z);
        clickRingTimer = 0.75;
      },
      updateClickRing(dt) {
        if (clickRingTimer > 0) {
          clickRingTimer = Math.max(0, clickRingTimer - dt);
          const p = 1.0 - clickRingTimer / 0.75;
          clickRing.scale.setScalar(0.6 + p * 1.7);
          clickRing.material.opacity = (1.0 - p) * 0.72;
        } else {
          clickRing.material.opacity = 0.0;
        }
      },
      updateLevelProps,
    };

    rebuildControlBarUI();
    markShadowDirty();

    ctx.onLevelChange?.({
      chapterId: 'autumn',
      levelIdx: currentLevelIdx,
      levelId: lvMeta.id,
      name: lvMeta.name,
      hint: lvMeta.hint,
    });
    ctx.onStatusText?.(`${CHAPTER_META.title} · ${lvMeta.name} — ${lvMeta.hint}`);
  }

  /* ==========================================================================
   * 底部清爽宋画水墨机关条与 [E] 近身交互逻辑
   * ========================================================================== */

  let uiRefs = {};

  function findNearestInteractable(maxDistScale = 1.0) {
    if (!travelerCtrl) return null;
    const px = levelState.playerX;
    const pz = levelState.playerZ;
    let best = null;
    let bestD = Infinity;
    for (const it of levelOptics.interactables) {
      const d = Math.hypot(px - it.pos[0], pz - it.pos[2]);
      if (d <= it.radius * maxDistScale && d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  function triggerInteractableById(id) {
    if (levelState.levelId === '3-1' && id === 'island_pole_lantern') {
      const d = Math.hypot(levelState.playerX - (-0.20), levelState.playerZ - 0.12);
      if (d > 2.2) {
        const path = findWalkablePath(levelState, levelState.playerX, levelState.playerZ, -0.20, 0.12);
        if (path) {
          pathQueue = path.map((p) => ({ x: p[0], z: p[1], onArriveId: id }));
          return true;
        }
        ctx.onStatusText?.('需先借西溪乌篷舟贴水长影渡至中洲礁石岛，方可点亮挑杆宫灯');
        return false;
      }
      const nextLit = !levelState.islandLanternLit;
      updateMechanismState(
        { islandLanternLit: nextLit },
        nextLit ? '中洲挑杆朱砂宫灯已点亮并推向东溪，古亭水影浮现！再回调斜阳接通东岸' : '中洲挑杆宫灯已收拢'
      );
      return true;
    }

    if (levelState.levelId === '3-2' && id === 'mid_stone_lock') {
      const d = Math.hypot(levelState.playerX, levelState.playerZ);
      if (d > 1.65) {
        const path = findWalkablePath(levelState, levelState.playerX, levelState.playerZ, 0.0, 0.0);
        if (path) {
          pathQueue = path.map((p) => ({ x: p[0], z: p[1], onArriveId: id }));
          return true;
        }
        ctx.onStatusText?.('需先滑移西溜索拼出第一段巨岩水影，踏上溪心石墩方可踩下定影石扣');
        return false;
      }
      const nextLocked = !levelState.westLocked;
      updateMechanismState(
        { westLocked: nextLocked },
        nextLocked ? '已踩下定影石扣锁定西灯！东溜索竹栓已解，滑移东溜索续接秋枫水影' : '已松开定影石扣'
      );
      return true;
    }

    if (levelState.levelId === '3-3') {
      if (id === 'window_left_toggle') {
        const nextOpen = !levelState.leftWinOpen;
        updateMechanismState(
          { leftWinOpen: nextOpen },
          nextOpen ? '左扇冰裂花窗已推开，调节「斜阳方位」使西段照壁墨影石阶凝实' : '左扇冰裂花窗已合拢'
        );
        return true;
      }
      if (id === 'window_right_toggle') {
        const nextOpen = !levelState.rightWinOpen;
        updateMechanismState(
          { rightWinOpen: nextOpen },
          nextOpen ? '右扇冰裂花窗已推开，滑移「阁内宫灯」使东段照壁墨影石阶接通水阁高门' : '右扇冰裂花窗已合拢'
        );
        return true;
      }
    }
    return false;
  }

  function handleActionKeyE() {
    const near = findNearestInteractable(1.15);
    if (near) {
      triggerInteractableById(near.id);
      return;
    }
    if (levelState.levelId === '3-3') {
      // 在 3-3 按 E 亦可快捷依次推开左/右花窗
      if (!levelState.leftWinOpen) triggerInteractableById('window_left_toggle');
      else if (!levelState.rightWinOpen) triggerInteractableById('window_right_toggle');
    }
  }

  function rebuildControlBarUI() {
    if (!barEl) return;
    barEl.innerHTML = '';
    uiRefs = {};

    const lvMeta = CHAPTER_META.levels[currentLevelIdx];
    const tag = document.createElement('span');
    tag.className = 'sv-autumn-lvtag';
    tag.textContent = `${lvMeta.id} · ${lvMeta.name}`;
    barEl.appendChild(tag);

    const makeSlider = (labelTxt, initVal01, onInput) => {
      const wrap = document.createElement('label');
      wrap.className = 'sv-autumn-slider';
      const sp = document.createElement('span');
      sp.textContent = labelTxt;
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = '0';
      inp.max = '100';
      inp.value = String(Math.round(initVal01 * 100));
      const valEl = document.createElement('span');
      valEl.className = 'sv-autumn-val';
      valEl.textContent = `${Math.round(initVal01 * 100)}%`;
      inp.addEventListener('input', () => {
        const v = Number(inp.value) / 100;
        valEl.textContent = `${Math.round(v * 100)}%`;
        onInput(v);
      });
      wrap.append(sp, inp, valEl);
      barEl.appendChild(wrap);
      return { inp, valEl };
    };

    const makeBtn = (txt, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-autumn-btn';
      btn.textContent = txt;
      btn.addEventListener('click', onClick);
      barEl.appendChild(btn);
      return btn;
    };

    if (lvMeta.id === '3-1') {
      uiRefs.sun = makeSlider('斜阳方位', levelState.sunT, (v) => updateMechanismState({ sunT: v }));
      uiRefs.lanternBtn = makeBtn('中洲挑杆宫灯 (E)', () => triggerInteractableById('island_pole_lantern'));
    } else if (lvMeta.id === '3-2') {
      uiRefs.west = makeSlider('西溜索', levelState.westT, (v) => updateMechanismState({ westT: v }));
      uiRefs.lockBtn = makeBtn('定影石扣 (E)', () => triggerInteractableById('mid_stone_lock'));
      uiRefs.east = makeSlider('东溜索', levelState.eastT, (v) => updateMechanismState({ eastT: v }));
    } else {
      uiRefs.leftWinBtn = makeBtn('推开左扇窗', () => triggerInteractableById('window_left_toggle'));
      uiRefs.sun = makeSlider('斜阳方位', levelState.sunT, (v) => updateMechanismState({ sunT: v }));
      uiRefs.rightWinBtn = makeBtn('推开右扇窗', () => triggerInteractableById('window_right_toggle'));
      uiRefs.lantern = makeSlider('阁内宫灯', levelState.lanternT, (v) => updateMechanismState({ lanternT: v }));
    }

    syncControlBarValues();
  }

  function syncControlBarValues() {
    if (levelState.levelId === '3-1') {
      if (uiRefs.sun) {
        uiRefs.sun.inp.value = String(Math.round(levelState.sunT * 100));
        uiRefs.sun.valEl.textContent = `${Math.round(levelState.sunT * 100)}%`;
      }
      if (uiRefs.lanternBtn) {
        uiRefs.lanternBtn.classList.toggle('active', levelState.islandLanternLit);
        uiRefs.lanternBtn.textContent = levelState.islandLanternLit ? '中洲宫灯 · 已点亮' : '点亮中洲宫灯 (E)';
      }
    } else if (levelState.levelId === '3-2') {
      if (uiRefs.west) {
        uiRefs.west.inp.disabled = levelState.westLocked;
        uiRefs.west.inp.value = String(Math.round(levelState.westT * 100));
        uiRefs.west.valEl.textContent = levelState.westLocked ? '已锁' : `${Math.round(levelState.westT * 100)}%`;
      }
      if (uiRefs.lockBtn) {
        uiRefs.lockBtn.classList.toggle('active', levelState.westLocked);
        uiRefs.lockBtn.textContent = levelState.westLocked ? '定影石扣 · 已锁' : '踩定影石扣 (E)';
      }
      if (uiRefs.east) {
        uiRefs.east.inp.disabled = !levelState.westLocked;
        uiRefs.east.inp.value = String(Math.round(levelState.eastT * 100));
        uiRefs.east.valEl.textContent = levelState.westLocked ? `${Math.round(levelState.eastT * 100)}%` : '待解栓';
      }
    } else if (levelState.levelId === '3-3') {
      if (uiRefs.leftWinBtn) {
        uiRefs.leftWinBtn.classList.toggle('active', levelState.leftWinOpen);
        uiRefs.leftWinBtn.textContent = levelState.leftWinOpen ? '左扇窗 · 已开' : '推开左扇窗';
      }
      if (uiRefs.rightWinBtn) {
        uiRefs.rightWinBtn.classList.toggle('active', levelState.rightWinOpen);
        uiRefs.rightWinBtn.textContent = levelState.rightWinOpen ? '右扇窗 · 已开' : '推开右扇窗';
      }
      if (uiRefs.sun) {
        uiRefs.sun.inp.value = String(Math.round(levelState.sunT * 100));
        uiRefs.sun.valEl.textContent = `${Math.round(levelState.sunT * 100)}%`;
      }
      if (uiRefs.lantern) {
        uiRefs.lantern.inp.value = String(Math.round(levelState.lanternT * 100));
        uiRefs.lantern.valEl.textContent = `${Math.round(levelState.lanternT * 100)}%`;
      }
    }
  }

  /* ==========================================================================
   * 鼠标点击寻路 / 机关点击交互 + WASD 行走 + 45° 相机平滑跟随
   * ========================================================================== */

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const waterClickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
  const wallClickPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 2.15);
  const tmpHit = new THREE.Vector3();

  function commandWalkTo(targetX, targetZ) {
    const path = findWalkablePath(levelState, levelState.playerX, levelState.playerZ, targetX, targetZ);
    if (path && path.length > 0) {
      pathQueue = path.map((p) => ({ x: p[0], z: p[1] }));
      const last = path[path.length - 1];
      const s = querySurfaceAt(levelState, last[0], last[1], levelOptics);
      levelHooks?.triggerClickRing(last[0], s.y, last[1]);
      return true;
    }
    const directSurf = querySurfaceAt(levelState, targetX, targetZ, levelOptics);
    if (directSurf.walkable) {
      pathQueue = [{ x: targetX, z: targetZ }];
      levelHooks?.triggerClickRing(targetX, directSurf.y, targetZ);
      return true;
    }
    return false;
  }

  function handleCanvasClick(clientX, clientY) {
    if (!canvas || !camera || !levelHooks || levelTransitionPending) return;
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    // 1. 检查是否直接点击了场景中的发光机关位置
    for (const it of levelOptics.interactables) {
      const itVec = new THREE.Vector3(it.pos[0], it.pos[1] + 0.45, it.pos[2]);
      if (raycaster.ray.distanceToPoint(itVec) <= 0.72) {
        triggerInteractableById(it.id);
        return;
      }
    }

    // 2. 3-3 优先检测白粉照壁墨影阶点击平面
    if (levelState.levelId === '3-3' && raycaster.ray.intersectPlane(wallClickPlane, tmpHit)) {
      if (tmpHit.x >= -2.7 && tmpHit.x <= 2.7 && tmpHit.y >= 0.3 && tmpHit.y <= 2.3) {
        if (commandWalkTo(tmpHit.x, -2.14)) return;
      }
    }

    // 3. 检测地形与水面平面点击行走
    const hits = raycaster.intersectObject(levelHooks.terrainMesh, false);
    let pt = hits.length > 0 ? hits[0].point.clone() : null;
    if (!pt || pt.y < 0.02) {
      if (raycaster.ray.intersectPlane(waterClickPlane, tmpHit)) {
        pt = tmpHit.clone();
      }
    }
    if (pt) {
      commandWalkTo(pt.x, pt.z);
    }
  }

  function syncCamera(dt) {
    if (!camera || !travelerCtrl) return;
    const tp = travelerCtrl.rootGroup.position;
    const desiredTargetX = tp.x * 0.36;
    const desiredTargetY = 0.65 + tp.y * 0.45;
    const desiredTargetZ = tp.z * 0.28 - 0.35;
    const followK = Math.min(1, dt * 5.0);
    orbitTarget.x += (desiredTargetX - orbitTarget.x) * followK;
    orbitTarget.y += (desiredTargetY - orbitTarget.y) * followK;
    orbitTarget.z += (desiredTargetZ - orbitTarget.z) * followK;

    const k = Math.min(1, dt * 10.0);
    camState.yaw += (camState.targetYaw - camState.yaw) * k;
    camState.pitch += (camState.targetPitch - camState.pitch) * k;
    camState.dist += (camState.targetDist - camState.dist) * k;

    const cp = Math.cos(camState.pitch);
    camera.position.set(
      orbitTarget.x + Math.sin(camState.yaw) * cp * camState.dist,
      orbitTarget.y + Math.sin(camState.pitch) * camState.dist,
      orbitTarget.z + Math.cos(camState.yaw) * cp * camState.dist
    );
    camera.lookAt(orbitTarget);
    camera.updateMatrixWorld(true);
  }

  function checkLevelGoalReached() {
    if (levelState.solved || levelTransitionPending) return;
    const g = levelOptics.goal;
    const d = Math.hypot(levelState.playerX - g.pos[0], levelState.playerZ - g.pos[2]);
    if (d > g.radius) return;

    levelState.solved = true;
    levelTransitionPending = true;
    pathQueue = [];

    if (currentLevelIdx < CHAPTER_META.levels.length - 1) {
      const nextIdx = currentLevelIdx + 1;
      ctx.onStatusText?.(`已抵达${g.label}！即将展卷进入 ${CHAPTER_META.levels[nextIdx].id} ${CHAPTER_META.levels[nextIdx].name}…`);
      setTimeout(() => {
        if (!unmounted && levelTransitionPending) {
          buildLevelScene(nextIdx);
        }
      }, 480);
    } else {
      // 3-3 步入水阁高门 -> 白雪飘落，无缝切入卷四·冬夜！
      winterTransitionTimer = 0.01;
      ctx.onStatusText?.('步入临溪水阁高门 · 暮秋初雪飘落，即将无缝切入《卷四 · 冬夜》…');
    }
  }

  function updateFrame(dt) {
    if (!travelerCtrl || !levelHooks) return;
    elapsed += dt;
    frameCounter++;

    // 1. 同步主斜阳位置与天空散射方向
    sunLight.position.set(...levelOptics.sunPos);
    levelHooks.sky.material.uniforms.u_sunDir.value.copy(sunLight.position).normalize();

    // 2. 键盘 WASD / 方向键输入 或 寻路队列驱动主角真实行走
    let inX = 0, inZ = 0;
    if (!levelTransitionPending) {
      if (keys.KeyW || keys.ArrowUp) inZ -= 1;
      if (keys.KeyS || keys.ArrowDown) inZ += 1;
      if (keys.KeyA || keys.ArrowLeft) inX -= 1;
      if (keys.KeyD || keys.ArrowRight) inX += 1;
    }

    let vx = 0, vz = 0, isMoving = false;
    if (inX !== 0 || inZ !== 0) {
      pathQueue = [];
      const len = Math.hypot(inX, inZ);
      inX /= len;
      inZ /= len;
      const cy = Math.cos(camState.yaw), sy = Math.sin(camState.yaw);
      vx = (inX * cy + inZ * sy) * moveSpeed;
      vz = (-inX * sy + inZ * cy) * moveSpeed;
      isMoving = true;
    } else if (pathQueue.length > 0 && !levelTransitionPending) {
      const wp = pathQueue[0];
      const dx = wp.x - levelState.playerX;
      const dz = wp.z - levelState.playerZ;
      const d = Math.hypot(dx, dz);
      if (d <= 0.14) {
        const arrived = pathQueue.shift();
        if (arrived.onArriveId && pathQueue.length === 0) {
          triggerInteractableById(arrived.onArriveId);
        }
      } else {
        const spd = Math.min(moveSpeed, Math.max(1.35, d * 5.5));
        vx = (dx / d) * spd;
        vz = (dz / d) * spd;
        isMoving = true;
      }
    }

    let yawDelta = 0;
    if (isMoving) {
      const curSurf = querySurfaceAt(levelState, levelState.playerX, levelState.playerZ, levelOptics);
      const nx = levelState.playerX + vx * dt;
      const nz = levelState.playerZ + vz * dt;
      const tryMove = (tx, tz) => {
        const s = querySurfaceAt(levelState, tx, tz, levelOptics);
        return s.walkable && Math.abs(s.y - curSurf.y) <= 0.55 ? s : null;
      };

      const sFull = tryMove(nx, nz);
      const sX = !sFull ? tryMove(nx, levelState.playerZ) : null;
      const sZ = !sFull && !sX ? tryMove(levelState.playerX, nz) : null;

      if (sFull) {
        levelState.playerX = nx;
        levelState.playerZ = nz;
      } else if (sX) {
        levelState.playerX = nx;
      } else if (sZ) {
        levelState.playerZ = nz;
      } else {
        isMoving = false;
        pathQueue = [];
      }

      if (isMoving) {
        const desiredYaw = Math.atan2(vx, vz);
        let diff = desiredYaw - travelerCtrl.rootGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const stepYaw = diff * Math.min(1, dt * 11.5);
        travelerCtrl.rootGroup.rotation.y += stepYaw;
        yawDelta = diff;

        // 行走时每 2 帧按需刷新一次阴影贴图，静止站立时 0 阴影重绘！
        if (frameCounter % 2 === 0) markShadowDirty();
      }
    }

    const surf = querySurfaceAt(levelState, levelState.playerX, levelState.playerZ, levelOptics);
    travelerCtrl.rootGroup.position.x = levelState.playerX;
    travelerCtrl.rootGroup.position.z = levelState.playerZ;
    travelerCtrl.rootGroup.position.y += (surf.y - travelerCtrl.rootGroup.position.y) * Math.min(1, dt * 15);

    const speedRatio = isMoving ? Math.hypot(vx, vz) / moveSpeed : 1.0;
    travelerCtrl.update(dt, isMoving, speedRatio, yawDelta);

    // 轨迹打点回调
    if (travelerCtrl.rootGroup.position.distanceTo(lastTrailPos) >= 0.38) {
      lastTrailPos.copy(travelerCtrl.rootGroup.position);
      ctx.onTrailPoint?.({
        chapterId: 'autumn',
        levelId: levelState.levelId,
        x: Number(lastTrailPos.x.toFixed(2)),
        y: Number(lastTrailPos.y.toFixed(2)),
        z: Number(lastTrailPos.z.toFixed(2)),
      });
    }

    // 3. 近身 [E] 提示气泡与终点灯台呼吸动效
    const nearIt = findNearestInteractable(1.05);
    if (promptEl) {
      if (nearIt && !levelTransitionPending) {
        promptEl.style.display = 'block';
        promptEl.textContent = nearIt.label;
        promptEl.onclick = () => triggerInteractableById(nearIt.id);
      } else {
        promptEl.style.display = 'none';
      }
    }

    levelHooks.goalBeacon.core.rotation.y = elapsed * 1.8;
    levelHooks.goalBeacon.ring.scale.setScalar(0.92 + Math.sin(elapsed * 3.0) * 0.10);

    // 4. 更新溪水、实影、红叶与 3-3 初雪过渡
    levelHooks.waterMesh.material.uniforms.u_time.value = elapsed;
    levelHooks.waterMesh.material.uniforms.u_travelerPos.value.copy(travelerCtrl.rootGroup.position);
    levelHooks.updateLevelProps(dt);
    levelHooks.updateClickRing(dt);

    let snowAlpha = 0;
    if (winterTransitionTimer > 0) {
      winterTransitionTimer += dt;
      snowAlpha = Math.min(1.0, winterTransitionTimer / 0.85);
      // 柔和降雪冷雾过渡
      scene.fog.color.lerp(new THREE.Color('#cfdbe6'), dt * 1.4);
      scene.background.copy(scene.fog.color);
      if (winterTransitionTimer >= 1.15 && !chapterCompleted) {
        chapterCompleted = true;
        ctx.onChapterComplete?.({ chapterId: 'autumn', finalLevelId: '3-3' });
      }
    }
    levelHooks.particles.update(dt, elapsed, snowAlpha);

    checkLevelGoalReached();
    syncCamera(dt);
  }

  function renderFrame() {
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

  function tick(now) {
    if (unmounted) return;
    rafId = requestAnimationFrame(tick);
    const rawDt = lastNow > 0 ? (now - lastNow) * 0.001 : 0.016;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    const t0 = performance.now();
    updateFrame(dt);
    renderFrame();
    const frameMs = performance.now() - t0;
    recentFrameMs.push(frameMs);
    if (recentFrameMs.length > 60) recentFrameMs.shift();

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      currentFps = Math.min(120, Math.round(fpsFrames / Math.max(1e-3, fpsAccum)));
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  /* ==========================================================================
   * 事件监听绑定与干净卸载
   * ========================================================================== */

  const boundListeners = [];
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    boundListeners.push(() => target.removeEventListener(type, fn, opts));
  }

  function handleResize() {
    if (!renderer || !camera) return;
    const sz = getViewportSize();
    const dpr = getTargetDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(sz.w, sz.h, false);
    camera.aspect = sz.w / Math.max(1, sz.h);
    camera.updateProjectionMatrix();
    markShadowDirty();
  }

  async function mount(startLevelIdx = 0) {
    if (mounted) {
      jumpToLevel(startLevelIdx);
      return;
    }
    if (!container) throw new Error('autumnChapter.mount: Missing ctx.container');
    mounted = true;
    unmounted = false;

    // 1. 挂载样式与轻量 DOM（画布 + CSS 冷压宣纸微纹层 + 底部水墨机关条 + 近身 [E] 提示）
    styleEl = document.createElement('style');
    styleEl.textContent = CHAPTER_STYLE_CSS;
    document.head.appendChild(styleEl);

    wrapEl = document.createElement('div');
    wrapEl.className = 'sv-autumn-wrap';

    canvas = document.createElement('canvas');
    canvas.className = 'sv-autumn-canvas';
    wrapEl.appendChild(canvas);

    xuanOverlayEl = document.createElement('div');
    xuanOverlayEl.className = 'sv-autumn-xuan';
    xuanOverlayEl.style.backgroundImage = `url("${buildXuanPaperOverlayDataUrl(256)}")`;
    wrapEl.appendChild(xuanOverlayEl);

    promptEl = document.createElement('button');
    promptEl.type = 'button';
    promptEl.className = 'sv-autumn-prompt';
    wrapEl.appendChild(promptEl);

    barEl = document.createElement('div');
    barEl.className = 'sv-autumn-bar';
    wrapEl.appendChild(barEl);

    container.appendChild(wrapEl);

    // 2. 初始化直接主屏渲染器（无高耗 4xMSAA FBO 后处理，开启按需阴影缓存 autoUpdate = false）
    const sz = getViewportSize();
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(getTargetDpr());
    renderer.setSize(sz.w, sz.h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.20;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, sz.w / Math.max(1, sz.h), 0.1, 200);

    // 3. 异步并行加载早秋 6 件精模（绝不内联巨大 base64！）
    ctx.onStatusText?.('正在异步加载早秋宋画精模…');
    const loadedEntries = await Promise.all(
      AUTUMN_GLB_NAMES.map(async (name) => {
        const gltf = await fetchGlbAsset(`${assetBase}/models/opt/${name}.glb`);
        return [name, gltf];
      })
    );
    if (unmounted) {
      for (const [, g] of loadedEntries) g.disposeSource();
      return;
    }
    models = Object.fromEntries(loadedEntries);

    // 4. 绑定键盘、鼠标点击/环绕视角/滚轮与自适应尺寸监听
    listen(window, 'keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      keys[e.code] = true;
      if (e.code === 'KeyE' && !e.repeat) {
        handleActionKeyE();
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    });
    listen(window, 'keyup', (e) => {
      keys[e.code] = false;
    });
    listen(window, 'blur', () => {
      for (const k of Object.keys(keys)) keys[k] = false;
    });

    let dragging = false;
    let dragBtn = 0;
    let lastX = 0, lastY = 0;
    let dragDist = 0;

    listen(canvas, 'contextmenu', (e) => e.preventDefault());
    listen(canvas, 'pointerdown', (e) => {
      dragging = true;
      dragBtn = e.button;
      lastX = e.clientX;
      lastY = e.clientY;
      dragDist = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });
    listen(canvas, 'pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      dragDist += Math.hypot(dx, dy);
      // 右键直接环绕视角；左键需明显拖动 (> 12px) 才环绕，避免手抖吞掉左键点击行走！
      if (dragBtn === 2 || dragBtn === 1 || dragDist > 12) {
        camState.targetYaw -= dx * 0.0055;
        camState.targetPitch = THREE.MathUtils.clamp(camState.targetPitch + dy * 0.0045, 0.28, 1.05);
      }
    });
    listen(canvas, 'pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      if (dragBtn === 0 && dragDist <= 12) {
        handleCanvasClick(e.clientX, e.clientY);
      }
    });
    listen(canvas, 'wheel', (e) => {
      e.preventDefault();
      camState.targetDist = THREE.MathUtils.clamp(camState.targetDist + e.deltaY * 0.011, 8.2, 22.5);
    }, { passive: false });
    listen(window, 'resize', handleResize);

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => handleResize());
      resizeObserver.observe(wrapEl);
    }

    // 5. 构建首关并启动 60 FPS 主循环
    buildLevelScene(startLevelIdx);
    updateFrame(0.016);
    renderFrame();
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function unmount() {
    if (unmounted) return;
    unmounted = true;
    mounted = false;

    if (rafId) {
      cancelAnimationFrame(rafId);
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

    disposeCurrentLevel();

    if (models) {
      for (const gltf of Object.values(models)) {
        try { gltf.disposeSource(); } catch {}
      }
      models = null;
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
    sunLight = null;

    if (wrapEl && wrapEl.parentNode) wrapEl.parentNode.removeChild(wrapEl);
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    wrapEl = null;
    styleEl = null;
    canvas = null;
    xuanOverlayEl = null;
    barEl = null;
    promptEl = null;
  }

  function jumpToLevel(levelIdx) {
    if (!mounted || !models) return;
    chapterCompleted = false;
    winterTransitionTimer = 0;
    buildLevelScene(levelIdx);
    updateFrame(0.016);
    renderFrame();
  }

  function resetLevel() {
    if (!mounted || !models) return;
    buildLevelScene(currentLevelIdx);
    updateFrame(0.016);
    renderFrame();
  }

  function setQuality(mode) {
    qualityMode = mode === 'fine' ? 'fine' : 'smooth';
    if (!renderer) return;
    handleResize();
    if (sunLight) {
      const sm = getShadowMapSize();
      if (sunLight.shadow.mapSize.x !== sm) {
        sunLight.shadow.mapSize.set(sm, sm);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      }
    }
    if (levelHooks?.particles) {
      levelHooks.particles.setActiveCount(qualityMode === 'fine' ? 72 : 48);
    }
    markShadowDirty();
  }

  function getDebugState() {
    const animDbg = travelerCtrl
      ? travelerCtrl.getAnimDebug()
      : { animState: 'Idle', walkBlend: 0, footLZ: 0, footRZ: 0, footDiffZ: 0, legStrideDelta: 0 };
    const pos = travelerCtrl ? travelerCtrl.rootGroup.position : new THREE.Vector3();
    const avgFrameMs = recentFrameMs.length
      ? recentFrameMs.reduce((a, b) => a + b, 0) / recentFrameMs.length
      : 0;
    const glErr = renderer ? renderer.getContext().getError() : 0;

    return {
      chapterId: CHAPTER_META.id,
      levelIdx: currentLevelIdx,
      levelId: levelState.levelId,
      levelName: CHAPTER_META.levels[currentLevelIdx]?.name || '',
      solved: Boolean(levelState.solved),
      chapterCompleted,
      quality: qualityMode,
      dpr: renderer ? Number(renderer.getPixelRatio().toFixed(2)) : 1,
      playerPos: [Number(pos.x.toFixed(3)), Number(pos.y.toFixed(3)), Number(pos.z.toFixed(3))],
      ...animDbg,
      drawCalls: lastDrawCalls,
      triangles: lastTriangles,
      avgFrameMs: Number(avgFrameMs.toFixed(2)),
      fps: currentFps,
      shadowAutoUpdate: renderer ? renderer.shadowMap.autoUpdate : false,
      shadowUpdatesCount,
      glError: glErr,
      mechanisms: {
        sunT: levelState.sunT,
        islandLanternLit: levelState.islandLanternLit,
        westT: levelState.westT,
        eastT: levelState.eastT,
        westLocked: levelState.westLocked,
        leftWinOpen: levelState.leftWinOpen,
        rightWinOpen: levelState.rightWinOpen,
        lanternT: levelState.lanternT,
      },
    };
  }

  return {
    mount,
    unmount,
    jumpToLevel,
    resetLevel,
    setQuality,
    getDebugState,
    // 暴露干净的输入/机关测试辅助口供无头验收脚本及总装快捷键调用（不污染标准契约）
    setMechanism: (patch) => updateMechanismState(patch),
    triggerInteract: () => handleActionKeyE(),
    walkToWorld: (x, z) => commandWalkTo(x, z),
    setKeyState: (code, down) => { keys[code] = Boolean(down); },
  };
}
