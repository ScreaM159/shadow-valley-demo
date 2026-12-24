// 《影谷长卷》 Three.js (WebGL2) Unified Engine Milestone 1 Entry Controller
// — 卷三·秋 3-1《寒江独钓 · 一篷化虹桥》 (`src/threejs/hanjiangMain.mjs`)
//
// Integrates:
//  - Official Three.js (`THREE.WebGLRenderer` WebGL2 + `PCFSoftShadowMap` + `THREE.PointLight`)
//  - Unified Four-Season Camera Evolution (`autumn_iso` <-> `summer_25d` <-> `winter_fpv_preview`, 1.2s glide)
//  - Offscreen `WebGLRenderTarget` Cold-Pressed Raw Xuan Paper + Ink-Edge Darkening + Subsurface Glow
//  - Offscreen Planar Water Mirror `WebGLRenderTarget` + Dual-Layer Wave Normal Refraction
//  - 60 FPS Deformable Water-Ink Traveler (`inkRig60fps.mjs`) + v10.1 Guqin/Xiao & 23 CC0 WAV Foley
//  - Dual-End Desktop Mouse & Mobile Landscape/Portrait Touch (`>= 68 CSS px` lantern hit area, tap-walk,
//    long-press continuous walk, damped micro-orbit)

import * as THREE from 'three';
import { clamp } from '../logic/ik2d.mjs';
import { createCinnabarSealCanvas } from '../client/assets.mjs';
import { classicalAudio } from '../client/classicalAudio.mjs';
import {
  HANJIANG_3D_CONFIG,
  HANJIANG_PATH,
  sampleBambooPoleRail3D,
  sampleWupengCanopySpine3D,
  sampleHanjiangPath3D,
  clampTargetSForBridgeSafety,
  findNearestPathSAt3DPoint,
  createInitialHanjiangState,
  canDragBambooPoleLantern,
  applyBambooPoleLanternDrag,
  evaluateHanjiangState,
} from './hanjiangLogic.mjs';
import {
  SEASON_CAMERA_MODES,
  UnifiedSeasonCameraController,
} from './seasonCamera.mjs';
import { SongInkPostProcessor } from './inkPostPass.mjs';
import { HanjiangThreeJSScene } from './hanjiangScene.mjs';
import {
  loadTraveler3DAtlasTextures,
  TravelerThreeJSAdapter,
} from './traveler3D.mjs';

function computeOptimalPixelRatio(w, h) {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const maxDim = Math.max(w, h);
  if (maxDim > 1600) return Math.min(raw, 1.75);
  return Math.min(raw, 2.0);
}

async function bootHanjiangThreeJS() {
  const container = document.getElementById('canvas-container');
  const colophonWrap = document.getElementById('ink-colophon-poem');
  const colophonLinesEl = document.getElementById('colophon-lines');
  const colophonEndingSeal = document.getElementById('colophon-ending-seal');
  const guideSlip = document.getElementById('ink-guide-slip');
  const sealMenuBtn = document.getElementById('btn-cinnabar-seal');
  const sealMenuCanvas = document.getElementById('seal-menu-canvas');
  const sealPopover = document.getElementById('seal-xuan-popover');
  const btnToggleAudio = document.getElementById('btn-toggle-audio');
  const btnResetStage = document.getElementById('btn-reset-stage');
  const btnToggleGuide = document.getElementById('btn-toggle-guide');
  const btnPortraitTip = document.getElementById('btn-portrait-tip');
  const srStatus = document.getElementById('sr-status');

  const camButtons = Array.from(document.querySelectorAll('.cam-evo-btn'));

  // Paint top-right Cinnabar Seal (`影`) and ending colophon stamp (`秋`)
  if (sealMenuCanvas) {
    const ctx = sealMenuCanvas.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(createCinnabarSealCanvas('影', false), 0, 0, 64, 64);
  }
  if (colophonEndingSeal) {
    const ctx = colophonEndingSeal.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(createCinnabarSealCanvas('秋', false), 0, 0, 64, 64);
  }

  let viewWidth = Math.max(1, container.clientWidth || window.innerWidth || 1344);
  let viewHeight = Math.max(1, container.clientHeight || window.innerHeight || 756);
  let pixelRatio = computeOptimalPixelRatio(viewWidth, viewHeight);

  // Official Three.js WebGL2 Renderer
  const renderer = new THREE.WebGLRenderer({
    antialias: false, // Handled cleanly by our WebGL2 4x MSAA offscreen `SongInkPostProcessor` renderTarget!
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(viewWidth, viewHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);

  const seasonCamera = new UnifiedSeasonCameraController(viewWidth / viewHeight);
  const hanjiangScene = new HanjiangThreeJSScene(renderer, viewWidth, viewHeight);
  // Add camera into scene so First-Person lower-right held lantern child renders cleanly in `winter_fpv_preview`
  hanjiangScene.scene.add(seasonCamera.camera);

  const postProcessor = new SongInkPostProcessor(renderer, viewWidth, viewHeight, pixelRatio);
  const travelerTextures = await loadTraveler3DAtlasTextures();
  const traveler3D = new TravelerThreeJSAdapter(hanjiangScene.sharedUniforms, travelerTextures);
  hanjiangScene.scene.add(traveler3D.group);
  traveler3D.attachFirstPersonLanternToCamera(seasonCamera.camera);

  // Live Gameplay State
  let state = createInitialHanjiangState();
  let evaluation = evaluateHanjiangState(state);

  function make3DGroundSampler(currentS, projNow) {
    // Near currentS, `ds` along path moves negatively in X (`East -> West`), so `dS / dWorldX ≈ -1`
    const pMinus = sampleHanjiangPath3D(currentS - 0.12, projNow);
    const pPlus = sampleHanjiangPath3D(currentS + 0.12, projNow);
    const spanX = pPlus.x - pMinus.x;
    const dsPerMeterX = Math.abs(spanX) > 1e-3 ? 0.24 / spanX : -1.0;

    return (worldDxMeters) => {
      const candS = clampTargetSForBridgeSafety(
        currentS,
        clamp(currentS + worldDxMeters * dsPerMeterX, 0, HANJIANG_PATH.totalLen),
        projNow.bridgeConnected
      );
      return sampleHanjiangPath3D(candS, projNow);
    };
  }

  function makeZPathLookup(projNow) {
    return (worldX, fallbackZ = 0) => {
      if (worldX <= HANJIANG_3D_CONFIG.eastBrinkX + 1.3) return 0.0;
      const tStair = clamp((worldX - 5.38) / (12.10 - 5.38), 0, 1);
      return tStair * 0.92 || fallbackZ;
    };
  }

  let latestPose3D = traveler3D.placeAt3D(
    evaluation.traveler,
    -1,
    make3DGroundSampler(state.s, evaluation.projection),
    evaluation.traveler.hasLantern,
    makeZPathLookup(evaluation.projection)
  );
  evaluation = evaluateHanjiangState(state, latestPose3D.lantern3D);

  let cameraTelemetry = seasonCamera.update(
    0.016,
    {
      travelerPos: evaluation.traveler,
      travelerFacing: latestPose3D.facing,
      lanternHungOnPole: state.lanternHungOnPole,
      bridgeConnected: evaluation.projection.bridgeConnected,
    },
    0
  );

  // Movement & Interaction State
  let targetWalkS = null;
  let pendingAutoHang = false;
  let walkSpeedRatio = 0;
  let timeSec = 0;
  let sealStampProgress = 0;
  let airWalkViolationFrames = 0;
  let currentPoemKey = '';
  let poemSwapTimer = null;

  // Pointer / Touch State
  let activePointerId = null;
  let pointerMode = null; // 'lantern' | 'pending_tap_or_orbit' | 'orbit'
  let pointerDownCss = { x: 0, y: 0 };
  let lastPointerCss = { x: 0, y: 0 };
  let lanternGrabOffsetCss = { x: 0, y: 0 };
  let wasSnappedDuringDrag = false;
  let holdTimerSec = 0;
  let isLongPressWalking = false;
  let holdWalkDirS = 0; // +1 Westward (`+s`), -1 Eastward (`-s`)
  const keysDown = new Set();

  // Frame-time telemetry
  let lastFrameMs = 0.8;
  let avgFrameMs = 0.8;

  const raycaster = new THREE.Raycaster();
  const tmpVec3 = new THREE.Vector3();

  function announce(msg) {
    if (srStatus) srStatus.textContent = msg;
  }

  function syncColophonPoem(evalNow, immediate = false) {
    if (evalNow.poemKey === currentPoemKey && !immediate) return;
    currentPoemKey = evalNow.poemKey;

    const applyDom = () => {
      if (!colophonLinesEl) return;
      colophonLinesEl.innerHTML = '';
      for (const line of evalNow.poemLines) {
        const p = document.createElement('p');
        p.className = 'colophon-line';
        p.textContent = line;
        colophonLinesEl.appendChild(p);
      }
      if (colophonEndingSeal) {
        colophonEndingSeal.hidden = !evalNow.isSolved;
      }
      if (colophonWrap) colophonWrap.classList.remove('fading');
    };

    if (immediate || !colophonWrap) {
      applyDom();
      return;
    }
    colophonWrap.classList.add('fading');
    if (poemSwapTimer) clearTimeout(poemSwapTimer);
    poemSwapTimer = setTimeout(applyDom, 220);
  }
  syncColophonPoem(evaluation, true);

  function syncCameraButtons(activeMode) {
    for (const btn of camButtons) {
      const match = btn.dataset.cam === activeMode;
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    }
  }
  syncCameraButtons(seasonCamera.mode);

  function unlockAudioOnFirstGesture() {
    classicalAudio.ensureContext({ startMusicIfEnabled: true });
    syncAudioLabel();
  }

  function syncAudioLabel() {
    if (!btnToggleAudio) return;
    btnToggleAudio.textContent = classicalAudio.isMusicActive() ? '琴箫：奏' : '琴箫：寂';
  }

  function closeSealPopover() {
    if (!sealPopover || !sealMenuBtn) return;
    sealPopover.hidden = true;
    sealMenuBtn.setAttribute('aria-expanded', 'false');
  }

  // Project any 3D point `(x, y, z)` to CSS viewport pixels `{ x, y, inFront }`
  function project3DToCss(pt3D) {
    const rect = renderer.domElement.getBoundingClientRect();
    const w = rect.width || viewWidth;
    const h = rect.height || viewHeight;
    tmpVec3.set(pt3D.x, pt3D.y, pt3D.z).project(seasonCamera.camera);
    return {
      x: rect.left + (tmpVec3.x * 0.5 + 0.5) * w,
      y: rect.top + (-tmpVec3.y * 0.5 + 0.5) * h,
      inFront: tmpVec3.z <= 1.0,
    };
  }

  /**
   * Screen-Space Hit-Test for Bamboo Lantern Pole & Hanging 3D Cinnabar Lantern (`>= 68 CSS px` touch diameter!)
   */
  function hitTestBambooPoleOrLanternCss(clientX, clientY) {
    const HIT_RADIUS_CSS = 36; // 72 CSS px diameter >= 58 CSS px spec!
    if (!state.lanternHungOnPole) {
      // Check hook tip `poleT=0`, mid-rail `poleT=0.45`, and pole stand zone
      const candidates = [
        sampleBambooPoleRail3D(0.0),
        sampleBambooPoleRail3D(0.35),
        { x: 5.75, y: 1.45, z: 2.15 },
      ];
      for (const c of candidates) {
        const sc = project3DToCss(c);
        if (sc.inFront && Math.hypot(clientX - sc.x, clientY - sc.y) <= HIT_RADIUS_CSS) {
          return { kind: 'bambooHook', screenPt: sc };
        }
      }
      return null;
    }

    // Lantern is hung on pole: test both flame core & upper lantern canopy in CSS pixels
    const flamePt = evaluation.poleLight3D;
    const scFlame = project3DToCss(flamePt);
    const scCap = project3DToCss({ x: flamePt.x, y: flamePt.y + 0.16, z: flamePt.z });
    const d1 = scFlame.inFront ? Math.hypot(clientX - scFlame.x, clientY - scFlame.y) : Infinity;
    const d2 = scCap.inFront ? Math.hypot(clientX - scCap.x, clientY - scCap.y) : Infinity;
    if (Math.min(d1, d2) <= HIT_RADIUS_CSS + 4) {
      return { kind: 'poleLantern', screenPt: scFlame };
    }
    return null;
  }

  /**
   * Find closest `poleT ∈ [0, 1]` along the 3D curved bamboo rail to target CSS pixel `(targetCssX, targetCssY)`.
   */
  function findClosestPoleTFromCss(targetCssX, targetCssY) {
    let bestT = state.poleT;
    let bestDistSq = Infinity;
    const steps = 56;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sc = project3DToCss(sampleBambooPoleRail3D(t));
      if (!sc.inFront) continue;
      const dx = sc.x - targetCssX;
      const dy = sc.y - targetCssY;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestT = t;
      }
    }
    return bestT;
  }

  /**
   * Raycast CSS `(clientX, clientY)` into the 3D walkable world (`walkablePickMeshes` + fallback `z = 0` plane).
   */
  function raycastClientTo3DWorld(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, rect.width || viewWidth);
    const h = Math.max(1, rect.height || viewHeight);
    const ndcX = ((clientX - rect.left) / w) * 2 - 1;
    const ndcY = -((clientY - rect.top) / h) * 2 + 1;

    raycaster.setFromCamera({ x: ndcX, y: ndcY }, seasonCamera.camera);
    const hits = raycaster.intersectObjects(hanjiangScene.walkablePickMeshes, false);
    if (hits.length > 0) {
      return hits[0].point;
    }

    // Fallback intersection with vertical scroll plane `z = 0` or horizontal water plane `y = 0.4`
    const ray = raycaster.ray;
    if (Math.abs(ray.direction.z) > 1e-3) {
      const tZ = -ray.origin.z / ray.direction.z;
      if (tZ > 0.2) {
        return new THREE.Vector3(
          ray.origin.x + ray.direction.x * tZ,
          ray.origin.y + ray.direction.y * tZ,
          0
        );
      }
    }
    if (Math.abs(ray.direction.y) > 1e-3) {
      const tY = (0.4 - ray.origin.y) / ray.direction.y;
      if (tY > 0.2) {
        return new THREE.Vector3(
          ray.origin.x + ray.direction.x * tY,
          0.4,
          ray.origin.z + ray.direction.z * tY
        );
      }
    }
    return null;
  }

  function tryHangLanternNow() {
    if (state.lanternHungOnPole) return true;
    evaluation = evaluateHanjiangState(state, latestPose3D?.lantern3D);
    if (evaluation.canHangNow) {
      state = Object.freeze({
        ...state,
        lanternHungOnPole: true,
        hasLantern: false,
        poleT: 0.0,
      });
      pendingAutoHang = false;
      evaluation = evaluateHanjiangState(state);
      classicalAudio.playLanternHang();
      syncColophonPoem(evaluation);
      announce('朱砂宫灯已悬上弯竹挑竿，沿弧轨将灯推近搁浅乌篷小舟即可化出跨江虹桥');
      return true;
    }
    return false;
  }

  function triggerTapWalkAtCss(clientX, clientY) {
    const worldPt = raycastClientTo3DWorld(clientX, clientY);
    if (!worldPt) return;
    pendingAutoHang = false;
    const rawS = findNearestPathSAt3DPoint(worldPt.x, worldPt.y, worldPt.z, evaluation.projection);
    const safeS = clampTargetSForBridgeSafety(state.s, rawS, evaluation.projection.bridgeConnected);
    if (
      Math.abs(rawS - safeS) > 0.35 &&
      !evaluation.projection.bridgeConnected &&
      rawS > HANJIANG_PATH.landmarks.eastBrink
    ) {
      if (Math.abs(state.s - HANJIANG_PATH.landmarks.eastBrink) < 0.30) {
        classicalAudio.playBlocked();
      }
    }
    targetWalkS = safeS;
  }

  // ===========================================================================
  // UI Controls & Pointer / Touch Events
  // ===========================================================================
  if (sealMenuBtn && sealPopover) {
    sealMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      const willOpen = sealPopover.hidden;
      sealPopover.hidden = !willOpen;
      sealMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
  }

  if (btnToggleAudio) {
    btnToggleAudio.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.ensureContext({ startMusicIfEnabled: false });
      const muted = classicalAudio.toggleMute();
      if (!muted && !classicalAudio.musicEnabled) {
        classicalAudio.setMusicEnabled(true);
      }
      syncAudioLabel();
      closeSealPopover();
    });
  }

  function resetStage() {
    state = createInitialHanjiangState();
    evaluation = evaluateHanjiangState(state);
    targetWalkS = null;
    pendingAutoHang = false;
    walkSpeedRatio = 0;
    sealStampProgress = 0;
    hanjiangScene.footRipples3D.length = 0;
    seasonCamera.resetOrbit();

    latestPose3D = traveler3D.placeAt3D(
      evaluation.traveler,
      -1,
      make3DGroundSampler(state.s, evaluation.projection),
      evaluation.traveler.hasLantern,
      makeZPathLookup(evaluation.projection)
    );
    evaluation = evaluateHanjiangState(state, latestPose3D.lantern3D);
    syncColophonPoem(evaluation, true);
    closeSealPopover();
    renderSingleFrame(0);
    announce('已重展卷三·秋《寒江独钓 · 一篷化虹桥》');
  }

  if (btnResetStage) {
    btnResetStage.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      resetStage();
    });
  }

  if (btnToggleGuide && guideSlip) {
    btnToggleGuide.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      guideSlip.hidden = !guideSlip.hidden;
      closeSealPopover();
    });
  }

  for (const btn of camButtons) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      const targetMode = btn.dataset.cam;
      seasonCamera.setMode(targetMode, { immediate: false });
      syncCameraButtons(seasonCamera.mode);
      const labelMap = {
        [SEASON_CAMERA_MODES.AUTUMN_ISO]: '已平滑切换至秋·45°等距斜俯视角',
        [SEASON_CAMERA_MODES.SUMMER_25D]: '已平滑切换至夏·2.5D横卷视差视角',
        [SEASON_CAMERA_MODES.WINTER_FPV]: '已平滑推镜至冬·第一人称3D预览视角',
      };
      announce(labelMap[targetMode] || '已切换视角');
    });
  }

  if (btnPortraitTip) {
    if (window.__safeStorage && window.__safeStorage.get('threejs_m1_hide_orient_tip') === '1') {
      btnPortraitTip.hidden = true;
    }
    btnPortraitTip.addEventListener('click', (e) => {
      e.stopPropagation();
      btnPortraitTip.hidden = true;
      if (window.__safeStorage) window.__safeStorage.set('threejs_m1_hide_orient_tip', '1');
    });
  }

  document.addEventListener('pointerdown', (e) => {
    if (sealPopover && !sealPopover.hidden) {
      const anchor = document.getElementById('seal-menu-anchor');
      if (anchor && !anchor.contains(e.target)) {
        closeSealPopover();
      }
    }
  });

  const canvasEl = renderer.domElement;

  canvasEl.addEventListener('pointerdown', (e) => {
    unlockAudioOnFirstGesture();
    if (e.button !== undefined && e.button !== 0) return;

    const hit = hitTestBambooPoleOrLanternCss(e.clientX, e.clientY);
    if (hit && hit.kind === 'bambooHook') {
      if (!tryHangLanternNow()) {
        pendingAutoHang = true;
        targetWalkS = HANJIANG_PATH.landmarks.poleStand;
      }
      return;
    }

    if (hit && hit.kind === 'poleLantern') {
      const check = canDragBambooPoleLantern(state);
      if (!check.allowed) {
        classicalAudio.playBlocked();
        announce('旅人正踏于江心乌篷墨影桥上，此时不可抽动孤灯');
        return;
      }
      activePointerId = e.pointerId;
      pointerMode = 'lantern';
      lanternGrabOffsetCss = {
        x: hit.screenPt.x - e.clientX,
        y: hit.screenPt.y - e.clientY,
      };
      wasSnappedDuringDrag = evaluation.projection.bridgeConnected;
      targetWalkS = null;
      try {
        canvasEl.setPointerCapture(e.pointerId);
      } catch {}
      container.className = 'cursor-grabbing';
      return;
    }

    // Begin combined Tap-to-Walk / Long-Press Continuous Walk / Damped Drag Micro-Orbit gesture
    activePointerId = e.pointerId;
    pointerMode = 'pending_tap_or_orbit';
    pointerDownCss = { x: e.clientX, y: e.clientY };
    lastPointerCss = { x: e.clientX, y: e.clientY };
    holdTimerSec = 0;
    isLongPressWalking = false;

    const travSc = project3DToCss({
      x: evaluation.traveler.x,
      y: evaluation.traveler.y + 0.85,
      z: evaluation.traveler.z,
    });
    if (seasonCamera.mode === SEASON_CAMERA_MODES.WINTER_FPV) {
      // In first-person preview, pressing upper/center walks forward across river; lower edge steps back
      const rect = canvasEl.getBoundingClientRect();
      holdWalkDirS = e.clientY < rect.top + rect.height * 0.78 ? 1 : -1;
    } else {
      holdWalkDirS = e.clientX < travSc.x - 16 ? 1 : e.clientX > travSc.x + 16 ? -1 : 0;
    }

    try {
      canvasEl.setPointerCapture(e.pointerId);
    } catch {}
  });

  canvasEl.addEventListener('pointermove', (e) => {
    if (activePointerId !== null && e.pointerId === activePointerId) {
      if (pointerMode === 'lantern') {
        const desiredCssX = e.clientX + lanternGrabOffsetCss.x;
        const desiredCssY = e.clientY + lanternGrabOffsetCss.y;
        const nextPoleT = findClosestPoleTFromCss(desiredCssX, desiredCssY);
        const res = applyBambooPoleLanternDrag(state, nextPoleT, { magneticRelease: false });
        if (res.ok) {
          state = res.state;
          evaluation = evaluateHanjiangState(state, latestPose3D?.lantern3D);
          if (res.snapped && !wasSnappedDuringDrag) {
            wasSnappedDuringDrag = true;
            classicalAudio.playMagneticSnap(2);
          } else if (!res.snapped) {
            wasSnappedDuringDrag = false;
          }
          syncColophonPoem(evaluation);
        }
        return;
      }

      const movedDist = Math.hypot(e.clientX - pointerDownCss.x, e.clientY - pointerDownCss.y);
      if (pointerMode === 'pending_tap_or_orbit' && movedDist >= 11 && !isLongPressWalking) {
        pointerMode = 'orbit';
        container.className = 'cursor-grabbing';
      }

      if (pointerMode === 'orbit') {
        const dxNorm = (e.clientX - lastPointerCss.x) / Math.max(320, viewWidth);
        const dyNorm = (e.clientY - lastPointerCss.y) / Math.max(320, viewHeight);
        seasonCamera.addDragDelta(dxNorm, dyNorm);
        lastPointerCss = { x: e.clientX, y: e.clientY };
        return;
      }
      lastPointerCss = { x: e.clientX, y: e.clientY };
      return;
    }

    // Hover cursor feedback on desktop
    const hit = hitTestBambooPoleOrLanternCss(e.clientX, e.clientY);
    container.className = hit ? 'cursor-grab' : 'cursor-walk';
  });

  function handlePointerEnd(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;

    if (pointerMode === 'lantern') {
      const res = applyBambooPoleLanternDrag(state, state.poleT, { magneticRelease: true });
      if (res.ok) {
        const prevConn = evaluation.projection.bridgeConnected;
        state = res.state;
        evaluation = evaluateHanjiangState(state, latestPose3D?.lantern3D);
        if (evaluation.projection.bridgeConnected && !prevConn) {
          classicalAudio.playMagneticSnap(2);
        }
        syncColophonPoem(evaluation);
      }
    } else if (pointerMode === 'pending_tap_or_orbit' && !isLongPressWalking) {
      // Clean single tap -> raycast 3D path & walk there!
      if (seasonCamera.mode === SEASON_CAMERA_MODES.WINTER_FPV) {
        // In FPV preview, tapping ahead walks smoothly toward next landmark!
        const nextGoal = !state.lanternHungOnPole
          ? HANJIANG_PATH.landmarks.poleStand
          : evaluation.projection.bridgeConnected
          ? HANJIANG_PATH.landmarks.pavilionGoal
          : HANJIANG_PATH.landmarks.eastBrink;
        targetWalkS = clampTargetSForBridgeSafety(state.s, nextGoal, evaluation.projection.bridgeConnected);
      } else {
        triggerTapWalkAtCss(e.clientX, e.clientY);
      }
    }

    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch {}
    activePointerId = null;
    pointerMode = null;
    isLongPressWalking = false;
    holdTimerSec = 0;
    container.className = 'cursor-walk';
  }

  canvasEl.addEventListener('pointerup', handlePointerEnd);
  canvasEl.addEventListener('pointercancel', handlePointerEnd);

  // Keyboard shortcuts (`ArrowLeft/A` Westward, `ArrowRight/D` Eastward, `1/2/3` Camera Evolution!)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      keysDown.add('west');
      unlockAudioOnFirstGesture();
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      keysDown.add('east');
      unlockAudioOnFirstGesture();
    } else if (e.key === '1') {
      seasonCamera.setMode(SEASON_CAMERA_MODES.AUTUMN_ISO);
      syncCameraButtons(seasonCamera.mode);
    } else if (e.key === '2') {
      seasonCamera.setMode(SEASON_CAMERA_MODES.SUMMER_25D);
      syncCameraButtons(seasonCamera.mode);
    } else if (e.key === '3') {
      seasonCamera.setMode(SEASON_CAMERA_MODES.WINTER_FPV);
      syncCameraButtons(seasonCamera.mode);
    } else if (e.key === 'Escape') {
      closeSealPopover();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysDown.delete('west');
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysDown.delete('east');
  });

  function handleResize() {
    const nextW = Math.max(1, container.clientWidth || window.innerWidth || 1344);
    const nextH = Math.max(1, container.clientHeight || window.innerHeight || 756);
    const nextPR = computeOptimalPixelRatio(nextW, nextH);
    viewWidth = nextW;
    viewHeight = nextH;
    pixelRatio = nextPR;

    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(viewWidth, viewHeight, false);
    seasonCamera.setAspect(viewWidth, viewHeight);
    hanjiangScene.setSize(viewWidth, viewHeight);
    postProcessor.setSize(viewWidth, viewHeight, pixelRatio);
  }
  window.addEventListener('resize', handleResize);

  // ===========================================================================
  // Simulation Step & Three.js Multi-Pass Render Loop
  // ===========================================================================
  function stepSimulation(dt) {
    const safeDt = clamp(dt, 1 / 240, 0.05);
    timeSec += safeDt;

    // Long-press touch continuous walk (`>= 0.24s` stationary hold)
    if (activePointerId !== null && pointerMode === 'pending_tap_or_orbit' && holdWalkDirS !== 0) {
      holdTimerSec += safeDt;
      if (holdTimerSec >= 0.24) {
        isLongPressWalking = true;
      }
    }

    let manualDirS = 0;
    if (keysDown.has('west')) manualDirS += 1;
    if (keysDown.has('east')) manualDirS -= 1;
    if (isLongPressWalking && holdWalkDirS !== 0) manualDirS = holdWalkDirS;

    if (manualDirS !== 0) {
      targetWalkS = clampTargetSForBridgeSafety(
        state.s,
        state.s + manualDirS * 0.95,
        evaluation.projection.bridgeConnected
      );
    }

    const prevS = state.s;
    let isActivelyMoving = false;
    let desiredFacing = undefined;

    if (targetWalkS !== null) {
      const safeGoalS = clampTargetSForBridgeSafety(
        state.s,
        targetWalkS,
        evaluation.projection.bridgeConnected
      );
      const diffS = safeGoalS - state.s;
      if (Math.abs(diffS) <= 0.014) {
        state = Object.freeze({ ...state, s: safeGoalS });
        targetWalkS = null;
        walkSpeedRatio = Math.max(0, walkSpeedRatio - safeDt / 0.12);
        if (pendingAutoHang) {
          tryHangLanternNow();
        }
      } else {
        // Smooth takeoff ramp (`0.12s`) -> steady cruise `1.000` -> gentle arrival ease over last `0.22m`
        const rampUp = Math.min(1.0, walkSpeedRatio + safeDt / 0.11);
        const arrivalSlow = clamp(Math.abs(diffS) / 0.22, 0.35, 1.0);
        walkSpeedRatio = Math.min(rampUp, arrivalSlow);
        if (Math.abs(diffS) > 0.25 && rampUp >= 0.999) {
          walkSpeedRatio = 1.0;
        }
        const maxStepM = HANJIANG_3D_CONFIG.walkCruiseSpeedMps * walkSpeedRatio * safeDt;
        const stepS = Math.sign(diffS) * Math.min(Math.abs(diffS), maxStepM);
        const nextS = clampTargetSForBridgeSafety(
          state.s,
          state.s + stepS,
          evaluation.projection.bridgeConnected
        );
        state = Object.freeze({ ...state, s: nextS });
        isActivelyMoving = Math.abs(nextS - prevS) > 1e-5;
        desiredFacing = stepS > 0 ? -1 : 1; // +s moves Westward (-X), -s moves Eastward (+X)
      }
    } else {
      walkSpeedRatio = Math.max(0, walkSpeedRatio - safeDt / 0.12);
    }

    const prevSolved = evaluation.isSolved;
    evaluation = evaluateHanjiangState(state, latestPose3D?.lantern3D);
    state = evaluation.state;

    // Zero-air-walk invariant audit counter
    if (
      state.s > HANJIANG_PATH.bridgeStartS + 0.03 &&
      state.s < HANJIANG_PATH.bridgeEndS - 0.03 &&
      !evaluation.projection.bridgeConnected
    ) {
      airWalkViolationFrames += 1;
    }

    // Trigger warm Cinnabar seal stamp celebration upon reaching West 3D Pavilion pedestal!
    if (evaluation.isSolved && !prevSolved) {
      sealStampProgress = 0.02;
      classicalAudio.playVictory();
      announce('已步入西岸飞檐孤亭，落下【秋】字朱砂印，寒江独钓礼成');
    }
    if (evaluation.isSolved && sealStampProgress < 1.0) {
      sealStampProgress = Math.min(1.0, sealStampProgress + safeDt * 1.85);
    }
    syncColophonPoem(evaluation);

    // Update Unified Four-Season Camera first so `fpvSelfFade` is exact for this frame
    cameraTelemetry = seasonCamera.update(
      safeDt,
      {
        travelerPos: evaluation.traveler,
        travelerFacing: desiredFacing ?? latestPose3D?.facing ?? -1,
        lanternHungOnPole: state.lanternHungOnPole,
        bridgeConnected: evaluation.projection.bridgeConnected,
      },
      timeSec
    );

    // Update 60 FPS Deformable Water-Ink Traveler in 3D space!
    latestPose3D = traveler3D.update3D(safeDt, {
      pos3D: evaluation.traveler,
      rigSlopeAngle: evaluation.traveler.rigSlopeAngle,
      isMoving: isActivelyMoving,
      facing: desiredFacing,
      hasLantern: evaluation.traveler.hasLantern,
      sampleAhead3DFn: make3DGroundSampler(state.s, evaluation.projection),
      zAtXFn: makeZPathLookup(evaluation.projection),
      timeSec,
      fpvSelfFade: cameraTelemetry.fpvSelfFade,
    });

    // If holding handheld pendulum lantern, keep `activeLight3D` synchronized 1:1 with the swinging flame!
    if (!state.lanternHungOnPole) {
      evaluation = evaluateHanjiangState(state, latestPose3D.lantern3D);
    }

    // Trigger real-recorded CC0 foley footstep & "踏影凝墨" concentric sumi ripple on each planted step!
    if (latestPose3D.justStepped) {
      classicalAudio.playFootstep(evaluation.traveler.surface);
      if (evaluation.traveler.onRiverBridge) {
        hanjiangScene.recordBridgeFootstepRipple(latestPose3D.stanceFoot3D);
      }
    }

    hanjiangScene.update(safeDt, {
      timeSec,
      evaluation,
      travelerPose3D: latestPose3D,
      sealStampProgress,
    });
  }

  function renderSingleFrame() {
    const t0 = performance.now();

    // Pass 1: Planar Cold-River Mirror Reflection FBO (`reflectionRenderTarget`)
    hanjiangScene.renderWaterReflectionPass(seasonCamera.camera, seasonCamera.currentLookAt);

    // Pass 2 & 3: Main 3D Scene -> WebGL2 MSAA `WebGLRenderTarget` -> Cold-Pressed Raw Xuan & Ink-Edge Post-Pass
    postProcessor.render(hanjiangScene.scene, seasonCamera.camera, {
      lanternWorldPos3D: evaluation.activeLight3D,
      lanternIntensity: hanjiangScene.sharedUniforms.u_lanternIntensity.value,
      paperScrollOffset: {
        x: seasonCamera.currentPos.x * 26.0,
        y: seasonCamera.currentPos.y * 12.0,
      },
    });

    const elapsed = performance.now() - t0;
    lastFrameMs = elapsed;
    avgFrameMs = avgFrameMs * 0.92 + elapsed * 0.08;
  }

  // Initial warm-up render
  stepSimulation(1 / 60);
  renderSingleFrame();

  let lastRafTs = performance.now();
  let manualSteppingActive = false;
  function onAnimationFrame(now) {
    if (!manualSteppingActive) {
      const dt = clamp((now - lastRafTs) / 1000, 1 / 240, 0.05);
      lastRafTs = now;
      stepSimulation(dt);
      renderSingleFrame();
    } else {
      lastRafTs = now;
    }
    requestAnimationFrame(onAnimationFrame);
  }
  requestAnimationFrame(onAnimationFrame);

  // ===========================================================================
  // Quantitative Headless Verification & Inspection API (`window.__hanjiang3d`)
  // ===========================================================================
  function computeScreenAnchors() {
    const hook3D = sampleBambooPoleRail3D(0.0);
    const sweet3D = sampleBambooPoleRail3D(HANJIANG_3D_CONFIG.bambooPole.sweetSpotSnapT);
    const canopyCrown3D = sampleWupengCanopySpine3D(0.5);
    const bridgeMid3D = evaluation.projection.sampleBridge3DAtX(-0.25);
    const pavGoal3D = { x: HANJIANG_3D_CONFIG.pavilionSealX, y: HANJIANG_3D_CONFIG.pavilionFloorY + 0.5, z: 0 };
    const travMid3D = {
      x: evaluation.traveler.x,
      y: evaluation.traveler.y + 0.85,
      z: evaluation.traveler.z,
    };

    return {
      hookCss: project3DToCss(hook3D),
      sweetSpotCss: project3DToCss(sweet3D),
      poleLanternCss: project3DToCss(evaluation.poleLight3D),
      boatCanopyCss: project3DToCss(canopyCrown3D),
      bridgeCrownCss: project3DToCss(bridgeMid3D),
      pavilionGoalCss: project3DToCss(pavGoal3D),
      travelerCss: project3DToCss(travMid3D),
    };
  }

  function readCanvasPixelsRect(cssX, cssY, cssW, cssH) {
    renderSingleFrame();
    const gl = renderer.getContext();
    const bufW = renderer.domElement.width;
    const bufH = renderer.domElement.height;
    const scaleX = bufW / Math.max(1, viewWidth);
    const scaleY = bufH / Math.max(1, viewHeight);

    const px = clamp(Math.round(cssX * scaleX), 0, bufW - 1);
    const pw = clamp(Math.round(cssW * scaleX), 1, bufW - px);
    const ph = clamp(Math.round(cssH * scaleY), 1, bufH);
    const pyTop = clamp(Math.round(cssY * scaleY), 0, bufH - ph);
    const pyGl = clamp(bufH - pyTop - ph, 0, bufH - ph);

    const buf = new Uint8Array(pw * ph * 4);
    gl.readPixels(px, pyGl, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return { buf, pw, ph };
  }

  function sampleCanvasRectStats(cssX, cssY, cssW, cssH) {
    const { buf, pw, ph } = readCanvasPixelsRect(cssX, cssY, cssW, cssH);
    const n = Math.max(1, pw * ph);
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumLum = 0;
    const lums = [];
    for (let i = 0; i < n; i++) {
      const r = buf[i * 4];
      const g = buf[i * 4 + 1];
      const b = buf[i * 4 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      sumR += r;
      sumG += g;
      sumB += b;
      sumLum += lum;
      lums.push(lum);
    }
    lums.sort((a, b) => a - b);
    return {
      widthPx: pw,
      heightPx: ph,
      meanR: Number((sumR / n).toFixed(2)),
      meanG: Number((sumG / n).toFixed(2)),
      meanB: Number((sumB / n).toFixed(2)),
      meanLum: Number((sumLum / n).toFixed(2)),
      darkP10Lum: Number((lums[Math.floor(lums.length * 0.10)] || 0).toFixed(2)),
    };
  }

  /**
   * Measure True 3D Hardware Depth-Buffer Occlusion of the 60 FPS Traveler by the Pavilion's Front 3D Pillars & Balustrade!
   */
  function measurePavilion3DOcclusion() {
    const footSc = project3DToCss({
      x: evaluation.traveler.x,
      y: evaluation.traveler.y,
      z: evaluation.traveler.z,
    });
    const headSc = project3DToCss({
      x: evaluation.traveler.x,
      y: evaluation.traveler.y + HANJIANG_3D_CONFIG.travelerHeightM,
      z: evaluation.traveler.z,
    });
    const boxH = Math.max(24, Math.abs(footSc.y - headSc.y));
    const boxW = Math.max(16, boxH * 0.44);
    const boxX = Math.min(footSc.x, headSc.x) - boxW * 0.5;
    const boxY = Math.min(footSc.y, headSc.y);

    // 1. Render normally (with 3D Pavilion front pillars + balustrade + traveler)
    const withAll = readCanvasPixelsRect(boxX, boxY, boxW, boxH);

    // 2. Hide traveler temporarily to identify exact visible traveler pixels when occluders are hidden
    const occluders = hanjiangScene.pavilionForegroundOccluders;
    const prevOccVis = occluders.map((o) => o.visible);
    occluders.forEach((o) => {
      o.visible = false;
    });
    const withoutOccWithTrav = readCanvasPixelsRect(boxX, boxY, boxW, boxH);

    const prevTravVis = traveler3D.group.visible;
    traveler3D.group.visible = false;
    const withoutOccNoTrav = readCanvasPixelsRect(boxX, boxY, boxW, boxH);

    // Restore 100% of scene visibility immediately and re-render clean frame!
    traveler3D.group.visible = prevTravVis;
    occluders.forEach((o, idx) => {
      o.visible = prevOccVis[idx];
    });
    renderSingleFrame();

    const totalPx = withAll.pw * withAll.ph;
    let travelerSilhouettePx = 0;
    let occludedBy3DPillarPx = 0;
    for (let i = 0; i < totalPx; i++) {
      const k = i * 4;
      const diffTrav =
        Math.abs(withoutOccWithTrav.buf[k] - withoutOccNoTrav.buf[k]) +
        Math.abs(withoutOccWithTrav.buf[k + 1] - withoutOccNoTrav.buf[k + 1]) +
        Math.abs(withoutOccWithTrav.buf[k + 2] - withoutOccNoTrav.buf[k + 2]);
      if (diffTrav >= 16) {
        travelerSilhouettePx += 1;
        const diffOcc =
          Math.abs(withAll.buf[k] - withoutOccWithTrav.buf[k]) +
          Math.abs(withAll.buf[k + 1] - withoutOccWithTrav.buf[k + 1]) +
          Math.abs(withAll.buf[k + 2] - withoutOccWithTrav.buf[k + 2]);
        if (diffOcc >= 12) {
          occludedBy3DPillarPx += 1;
        }
      }
    }

    const occlusionRatio =
      travelerSilhouettePx > 0 ? occludedBy3DPillarPx / travelerSilhouettePx : 0;
    return {
      travelerBoxCss: [
        Number(boxX.toFixed(1)),
        Number(boxY.toFixed(1)),
        Number(boxW.toFixed(1)),
        Number(boxH.toFixed(1)),
      ],
      travelerSilhouettePx,
      occludedBy3DPillarPx,
      occlusionRatio: Number(occlusionRatio.toFixed(4)),
    };
  }

  function getStateSnapshot() {
    const gl = renderer.getContext();
    return {
      threeRevision: THREE.REVISION,
      isWebGL2: Boolean(renderer.capabilities.isWebGL2),
      glError: gl.getError(),
      viewport: { width: viewWidth, height: viewHeight, pixelRatio },
      renderTargets: {
        reflectionFbo: [
          hanjiangScene.reflectionRenderTarget.width,
          hanjiangScene.reflectionRenderTarget.height,
        ],
        xuanPostFbo: [
          postProcessor.renderTarget.width,
          postProcessor.renderTarget.height,
        ],
        pointLightShadowMap: [
          hanjiangScene.cinnabarPointLight.shadow.mapSize.width,
          hanjiangScene.cinnabarPointLight.shadow.mapSize.height,
        ],
      },
      camera: cameraTelemetry,
      state,
      isWalking: targetWalkS !== null || isLongPressWalking,
      walkSpeedRatio: Number(walkSpeedRatio.toFixed(4)),
      airWalkViolationFrames,
      evaluation: {
        canHangNow: evaluation.canHangNow,
        isSolved: evaluation.isSolved,
        poemKey: evaluation.poemKey,
        activeLight3D: evaluation.activeLight3D,
        poleLight3D: evaluation.poleLight3D,
        spanBoostVsFar: evaluation.spanBoostVsFar,
        farBaselineSpanM: evaluation.farBaselineSpanM,
        projection: {
          shadowMode: evaluation.projection.shadowMode,
          shadowSpanM: evaluation.projection.shadowSpanM,
          magnificationVsCanopy: evaluation.projection.magnificationVsCanopy,
          crownY: evaluation.projection.crownY,
          bridgeConnected: evaluation.projection.bridgeConnected,
        },
        traveler: evaluation.traveler,
      },
      pose: {
        x: latestPose3D.x,
        y: latestPose3D.y,
        pos3D: latestPose3D.pos3D,
        facing: latestPose3D.facing,
        turnValue: latestPose3D.turnValue,
        turnWidth: latestPose3D.turnWidth,
        stanceSide: latestPose3D.stanceSide,
        justStepped: latestPose3D.justStepped,
        bobOffsetY: latestPose3D.bobOffsetY,
        stanceFootWorld: latestPose3D.stanceFootWorld,
        swingFootWorld: latestPose3D.swingFootWorld,
        stanceFoot3D: latestPose3D.stanceFoot3D,
        swingFoot3D: latestPose3D.swingFoot3D,
        cloakHemSample: latestPose3D.cloakHemSample,
        lanternAngleRad: latestPose3D.lanternAngleRad,
        vertexCount: latestPose3D.vertexCount,
      },
      bridgeCondensation: {
        onBridgeBlend: Number(hanjiangScene.bridgeMat.uniforms.u_onBridgeBlend.value.toFixed(3)),
        activeFootRipples: hanjiangScene.footRipples3D.length,
      },
      audio: {
        decodedFoleyCount: classicalAudio.foleyBuffers ? classicalAudio.foleyBuffers.size : 0,
        isMusicActive: classicalAudio.isMusicActive(),
        muted: Boolean(classicalAudio.muted),
      },
      perf: {
        lastFrameMs: Number(lastFrameMs.toFixed(3)),
        avgFrameMs: Number(avgFrameMs.toFixed(3)),
      },
      screenAnchors: computeScreenAnchors(),
    };
  }

  window.__hanjiang3d = Object.freeze({
    HANJIANG_3D_CONFIG,
    HANJIANG_PATH,
    SEASON_CAMERA_MODES,
    getState: getStateSnapshot,
    advanceFrames(count = 1, dt = 1 / 60) {
      manualSteppingActive = true;
      const n = Math.max(1, Math.min(2000, Math.round(count)));
      for (let i = 0; i < n; i++) {
        stepSimulation(dt);
      }
      renderSingleFrame();
      return getStateSnapshot();
    },
    setCameraMode(mode, opts = {}) {
      seasonCamera.setMode(mode, opts);
      syncCameraButtons(seasonCamera.mode);
      cameraTelemetry = seasonCamera.update(
        1 / 60,
        {
          travelerPos: evaluation.traveler,
          travelerFacing: latestPose3D?.facing ?? -1,
          lanternHungOnPole: state.lanternHungOnPole,
          bridgeConnected: evaluation.projection.bridgeConnected,
        },
        timeSec
      );
      renderSingleFrame();
      return getStateSnapshot();
    },
    orbitCamera(dxNorm, dyNorm) {
      seasonCamera.addDragDelta(dxNorm, dyNorm);
      stepSimulation(1 / 60);
      renderSingleFrame();
      return getStateSnapshot();
    },
    resetOrbit() {
      seasonCamera.resetOrbit();
      stepSimulation(1 / 60);
      renderSingleFrame();
      return getStateSnapshot();
    },
    walkToS(s) {
      targetWalkS = clampTargetSForBridgeSafety(state.s, s, evaluation.projection.bridgeConnected);
      return getStateSnapshot();
    },
    walkToLandmark(name) {
      const s = HANJIANG_PATH.landmarks[name];
      if (typeof s !== 'number') throw new Error(`Unknown landmark: ${name}`);
      targetWalkS = clampTargetSForBridgeSafety(state.s, s, evaluation.projection.bridgeConnected);
      return getStateSnapshot();
    },
    teleportToS(s) {
      const safeS = clampTargetSForBridgeSafety(state.s, s, evaluation.projection.bridgeConnected);
      state = Object.freeze({ ...state, s: safeS });
      targetWalkS = null;
      walkSpeedRatio = 0;
      evaluation = evaluateHanjiangState(state);
      latestPose3D = traveler3D.placeAt3D(
        evaluation.traveler,
        -1,
        make3DGroundSampler(state.s, evaluation.projection),
        evaluation.traveler.hasLantern,
        makeZPathLookup(evaluation.projection)
      );
      evaluation = evaluateHanjiangState(state, latestPose3D.lantern3D);
      hanjiangScene.update(1 / 60, {
        timeSec,
        evaluation,
        travelerPose3D: latestPose3D,
        sealStampProgress,
      });
      renderSingleFrame();
      return getStateSnapshot();
    },
    hangLanternInstant() {
      state = Object.freeze({
        ...state,
        s: HANJIANG_PATH.landmarks.poleStand,
        lanternHungOnPole: true,
        hasLantern: false,
        poleT: 0.0,
      });
      targetWalkS = null;
      evaluation = evaluateHanjiangState(state);
      latestPose3D = traveler3D.placeAt3D(
        evaluation.traveler,
        -1,
        make3DGroundSampler(state.s, evaluation.projection),
        false,
        makeZPathLookup(evaluation.projection)
      );
      syncColophonPoem(evaluation, true);
      hanjiangScene.update(1 / 60, {
        timeSec,
        evaluation,
        travelerPose3D: latestPose3D,
        sealStampProgress,
      });
      renderSingleFrame();
      return getStateSnapshot();
    },
    setPoleLanternInstant(poleT, { magneticRelease = true } = {}) {
      const res = applyBambooPoleLanternDrag(state, poleT, { magneticRelease });
      if (res.ok) {
        state = res.state;
        evaluation = evaluateHanjiangState(state);
        syncColophonPoem(evaluation, true);
        hanjiangScene.update(1 / 60, {
          timeSec,
          evaluation,
          travelerPose3D: latestPose3D,
          sealStampProgress,
        });
        renderSingleFrame();
      }
      return { ok: res.ok, reason: res.reason, snapped: res.snapped, snapshot: getStateSnapshot() };
    },
    resetStage() {
      resetStage();
      return getStateSnapshot();
    },
    getRig60VertexSnapshot() {
      return Array.from(traveler3D.getRig60VertexSnapshotPx());
    },
    sampleCanvasRectStats,
    measurePavilion3DOcclusion,
  });

  // Pre-decode CC0 WAV foley buffers asynchronously if AudioContext is unlocked or in headless autoplay mode
  try {
    classicalAudio.ensureContext({ startMusicIfEnabled: false });
  } catch {}

  window.__THREE_HANJIANG_READY = true;
}

bootHanjiangThreeJS().catch((err) => {
  console.error('Failed to boot Shadow Valley Three.js Milestone 1:', err);
});
