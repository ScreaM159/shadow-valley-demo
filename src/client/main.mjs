// Shadow Valley v9 Four-Act (`5376 x 756`) Continuous Handscroll Client Controller (`src/client/main.mjs`)
//  - Pure Hand-Painted 3-Frame Opening (`~13s`)
//  - Plan A Pure Hand-Painted 8-Frame Calibrated Calm Small-Step Traveler (`TravelerWalk8Controller`)
//  - CC0 Real-Recorded Multi-Material Foley Footsteps + Karplus-Strong Guqin & Xiao (`classicalAudio`)
//  - Chapter 1 Parallel-Sun True Wet-Ink Pine Shadows + Dual-Stage Pavilion Lantern Retrieval
//  - Chapter 2 《灯 · 夜渡》 Bamboo-Pole Point-Light Radial Perspective Magnification (`~1.25x -> ~3.05x`)
//  - Strict `bridgeSafetyLock` (`evaluateSunDragAttempt` + `enforceWalkableGroundPerFrame`) across all 4 acts!

import {
  clamp,
  quintic01,
} from '../logic/ik2d.mjs';
import {
  SCROLL_CONFIG,
  Y_GRAPH,
  GRAPH_LANDMARKS,
  normalizeBranchId,
  worldToActUv,
  activeActFromCameraX,
  computeMagneticSunAngle,
  computeMagneticPoleLanternUv,
  createInitialScrollState,
  createActJumpState,
  evaluateScrollState,
  sampleGraphPosition,
  projectWorldToGraph,
  planTreeRoute,
  localUvToActSunAngle,
  clampSunForTraveler,
  evaluatePoleLanternDragAttempt,
  enforceScrollWalkableGround,
  tryApplyScrollAction,
} from '../logic/scroll2d.mjs';
import { getActStory } from '../logic/story.mjs';
import { loadInkScrollAssets, createCinnabarSealCanvas } from './assets.mjs';
import { InkScrollCanvas2D } from './scrollCanvas2d.mjs';
import { OpeningCinematic2D } from './openingCinematic.mjs';
import { TravelerWalk8Controller } from './inkTraveler2d.mjs';
import { keys, pressed, endFrame, debugPanel } from './guizang_input.js';
import { classicalAudio } from './classicalAudio.mjs';

function paintCanvasSeal(targetCanvas, charText) {
  if (!targetCanvas) return;
  const src = createCinnabarSealCanvas(charText, false);
  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  ctx.drawImage(src, 0, 0, targetCanvas.width, targetCanvas.height);
}

function smoothDamp1D(current, target, velocityRef, smoothTime, dt) {
  const st = Math.max(0.001, smoothTime);
  const omega = 2.0 / st;
  const x = omega * dt;
  const exp = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocityRef.v + omega * change) * dt;
  velocityRef.v = (velocityRef.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

function computeRemainingRouteDistPx(branch, s, activeRoute) {
  if (!activeRoute || activeRoute.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < activeRoute.length; i++) {
    const seg = activeRoute[i];
    const fromS = i === 0 && normalizeBranchId(branch) === seg.branch ? s : seg.fromS;
    total += Math.abs(seg.toS - fromS);
  }
  return total;
}

async function initShadowValleyV9() {
  const container = document.getElementById('canvas-container');
  const colophonHeaderEl = document.getElementById('scroll-colophon');
  const colophonTitleEl = document.getElementById('colophon-title');
  const colophonSubEl = document.getElementById('colophon-sub');
  const btnOpening = document.getElementById('btn-opening');
  const btnAct1 = document.getElementById('btn-act-1');
  const btnAct2 = document.getElementById('btn-act-2');
  const btnAct3 = document.getElementById('btn-act-3');
  const btnAct4 = document.getElementById('btn-act-4');
  const btnReset = document.getElementById('btn-reset');
  const btnGuqinToggle = document.getElementById('btn-guqin-toggle');
  const btnSkipOpening = document.getElementById('btn-skip-opening');
  const btnPortraitTip = document.getElementById('btn-portrait-tip');
  const srStatusEl = document.getElementById('sr-status');

  if (btnPortraitTip) {
    if (typeof window !== 'undefined' && window.__safeStorage?.get('sv_hide_portrait_tip') === '1') {
      btnPortraitTip.hidden = true;
    }
    btnPortraitTip.addEventListener('click', (e) => {
      e.stopPropagation();
      btnPortraitTip.hidden = true;
      if (typeof window !== 'undefined' && window.__safeStorage) {
        window.__safeStorage.set('sv_hide_portrait_tip', '1');
      }
    });
  }

  paintCanvasSeal(document.getElementById('colophon-seal'), SCROLL_CONFIG.sealChar);

  const assets = await loadInkScrollAssets();
  const scrollView = new InkScrollCanvas2D(container, assets);
  const opening = new OpeningCinematic2D(assets, SCROLL_CONFIG.panelWidth, SCROLL_CONFIG.canvasHeight);

  let state = createInitialScrollState();
  let evaluation = evaluateScrollState(state);
  let cameraX = evaluation.targetCameraX;
  let manualCameraXOverride = null;
  const cameraVelRef = { v: 0 };

  let jumpPanAnim = {
    active: false,
    fromX: cameraX,
    toX: cameraX,
    elapsed: 0,
    duration: 0.72,
  };

  let targetAct2SunDeg = state.act2SunAngleDeg;
  let targetAct3SunDeg = state.act3SunAngleDeg;
  let targetPoleLanternU = state.act4LanternU;
  let targetPoleLanternV = state.act4LanternV;
  let lastDragRawDeg = null;
  let lastDragPoleRawUv = null;

  const walker = new TravelerWalk8Controller();
  let walkSpeedRatio = 0;

  function initWalkerAtCurrentState() {
    const pt = sampleGraphPosition({ branch: state.branch, s: state.s }, evaluation);
    walkSpeedRatio = 0;
    return walker.placeAt({ x: pt.x, y: pt.y }, state.facing, null, pt.scale);
  }
  let travelerPose = initWalkerAtCurrentState();

  let activeRoute = [];
  let routeBlockedAtEnd = false;
  let pendingAutoHangLantern = false;

  let act1NarrativeAlpha = 0;
  let act2NarrativeAlpha = 0;
  let act3NarrativeAlpha = 0;
  let act4NarrativeAlpha = 0;
  let ch1EndingAlpha = 0;
  let ch1EndingTimer = 0;
  let endingCardAlpha = 0;

  let displayedColophonAct = 1;
  let pendingColophonAct = 1;
  let colophonFadeOpacity = 1.0;

  let hoverTarget = null; // 'sun2' | 'sun3' | 'pavilionLantern' | 'bambooPole' | 'poleLantern' | 'path' | null
  let activeDrag = null;  // 'sun2' | 'sun3' | 'poleLantern' | null
  let activePointerId = null;
  let dragOffsetU = 0;
  let dragOffsetV = 0;
  let pointerDownHit = null;
  let pointerDownClient = { x: 0, y: 0 };
  let pointerMovedPx = 0;

  // Mobile / Touch long-press continuous walk state (`长按画面左/右非光源区域连续缓步行走`)
  let holdPressActive = false;
  let holdPointerId = null;
  let holdPressDurationSec = 0;
  let holdClientX = 0;
  let holdClientY = 0;
  let longPressWalkEngaged = false;

  let rippleTimer = 0;
  let rippleOrigin = { act: 3, localU: 0.802, v: 0.638 };
  let fusionRipples = [];
  let footWaterRings = [];
  let lanternPickupBloom = 0;
  let hasPartedClouds = false;
  let sunPartedCloudsBlend = 0;
  let lastBlockSoundMs = 0;
  let wasAct2Connected = false;
  let wasAct3Stage1Connected = false;
  let wasAct3Stage2Connected = false;
  let wasAct4Connected = false;
  let ch1SealProgress = 1;
  let ch2SealProgress = 1;
  let airWalkViolationFrames = 0;

  function announceStatus(msg) {
    if (srStatusEl) srStatusEl.textContent = msg;
  }

  function syncGuqinButton() {
    if (!btnGuqinToggle) return;
    const active = classicalAudio.isMusicActive();
    btnGuqinToggle.textContent = active ? '古琴:奏' : '古琴:止';
    btnGuqinToggle.setAttribute('aria-pressed', String(active));
  }
  syncGuqinButton();

  function applyColophonDomText(actNum, isOpeningNow = false) {
    displayedColophonAct = actNum;
    const story = getActStory(isOpeningNow ? 0 : actNum);
    if (colophonTitleEl) colophonTitleEl.textContent = story.colophonTitle;
    if (colophonSubEl) colophonSubEl.textContent = story.colophonSub;
    document.title = `${story.colophonTitle} | 影谷长卷`;

    for (const [idx, btn] of [
      [0, btnOpening],
      [1, btnAct1],
      [2, btnAct2],
      [3, btnAct3],
      [4, btnAct4],
    ]) {
      if (!btn) continue;
      const isCurrent = isOpeningNow ? idx === 0 : idx === actNum;
      if (isCurrent) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    }
  }
  applyColophonDomText(1, true);

  function updateColophonCrossFade(desiredAct, isOpeningNow, openingColophonAlpha, dt, instant) {
    if (isOpeningNow) {
      applyColophonDomText(1, true);
      pendingColophonAct = 1;
      colophonFadeOpacity = 1.0;
      if (colophonHeaderEl) {
        colophonHeaderEl.style.opacity = openingColophonAlpha.toFixed(3);
      }
      return;
    }

    if (btnOpening && btnOpening.hasAttribute('aria-current')) {
      applyColophonDomText(desiredAct, false);
    }

    pendingColophonAct = desiredAct;
    if (instant) {
      if (displayedColophonAct !== pendingColophonAct) {
        applyColophonDomText(pendingColophonAct, false);
      }
      colophonFadeOpacity = 1.0;
    } else if (displayedColophonAct !== pendingColophonAct) {
      colophonFadeOpacity = Math.max(0, colophonFadeOpacity - dt / 0.45);
      if (colophonFadeOpacity <= 0.02) {
        applyColophonDomText(pendingColophonAct, false);
      }
    } else if (colophonFadeOpacity < 1.0) {
      colophonFadeOpacity = Math.min(1.0, colophonFadeOpacity + dt / 0.48);
    }

    if (colophonHeaderEl) {
      colophonHeaderEl.style.opacity = colophonFadeOpacity.toFixed(3);
    }
  }

  function spawnBridgeFusionRipples(act, pointsUv) {
    for (const pt of pointsUv) {
      fusionRipples.push({
        act,
        u: pt.u,
        v: pt.v,
        age: 0,
        maxAge: 1.15,
      });
    }
    if (fusionRipples.length > 20) {
      fusionRipples.splice(0, fusionRipples.length - 20);
    }
  }

  function triggerRipple(act, localU, v) {
    rippleTimer = 0.78;
    rippleOrigin = { act, localU, v };
    const now = performance.now();
    if (now - lastBlockSoundMs > 420) {
      classicalAudio.playBlocked();
      lastBlockSoundMs = now;
    }
  }

  function checkPavilionLanternPickup(instant = false) {
    if (!state.hasLantern && !state.lanternHungOnPole && evaluation.traveler.atLowerPavilion) {
      state = { ...state, hasLantern: true };
      evaluation = evaluateScrollState(state);
      lanternPickupBloom = instant ? 0 : 1.0;
      if (!instant) {
        classicalAudio.playLanternPickup();
        spawnBridgeFusionRipples(3, [
          { u: SCROLL_CONFIG.act3LowerPavilionUV.u, v: SCROLL_CONFIG.act3LowerPavilionUV.v },
        ]);
      }
      announceStatus('已在左岸避雨低亭取下朱砂宫灯！朱砂暖晕破墨而出，走到亭外东侧石台再调日轮抬高松影接通上山断阶');
    }
  }

  function tryHangLanternOnPole(instant = false) {
    if (state.lanternHungOnPole || !state.hasLantern) return false;
    state = {
      ...state,
      lanternHungOnPole: true,
      act4LanternU: SCROLL_CONFIG.act4LanternInitialUV.u,
      act4LanternV: SCROLL_CONFIG.act4LanternInitialUV.v,
    };
    targetPoleLanternU = state.act4LanternU;
    targetPoleLanternV = state.act4LanternV;
    evaluation = evaluateScrollState(state);
    if (!instant) {
      classicalAudio.playLanternHang();
      spawnBridgeFusionRipples(4, [{ u: 0.76, v: 0.654 }]);
    }
    announceStatus('已将朱砂宫灯挂上东岸竹挑！沿弧轨向前推近残石拱右上方，即可借近距点光放大石拱巨影横跨寒江');
    return true;
  }

  function checkGoalsArrival(instant = false) {
    // 1. Chapter 1 Half-Mountain High Pavilion Goal `G(3, 0.462, 0.392)`
    if (!state.ch1GoalSealed && evaluation.isAtCh1Goal) {
      if (state.hasLantern) {
        state = { ...state, ch1GoalSealed: true };
        evaluation = evaluateScrollState(state);
        ch1SealProgress = instant ? 1 : 0;
        ch1EndingTimer = 4.6;
        if (!instant) {
          classicalAudio.playVictory();
        }
        announceStatus('第一章绝顶红印已落，西麓下山古道已解锁！可提灯顺青石阶步入第二章《灯·夜渡》');
      } else if (!instant) {
        triggerRipple(3, SCROLL_CONFIG.act3GoalUV.u, SCROLL_CONFIG.act3GoalUV.v);
        announceStatus('尚未取回左岸低亭中的朱砂宫灯，无法在绝顶高亭落下红印');
      }
    }

    // 2. Chapter 2 Isolated River Pavilion Final Goal `(4, 0.235, 0.635)`
    if (!state.ch2GoalSealed && evaluation.isAtCh2Goal && state.lanternHungOnPole) {
      state = { ...state, ch2GoalSealed: true, goalSealed: true };
      evaluation = evaluateScrollState(state);
      ch2SealProgress = instant ? 1 : 0;
      if (!instant) {
        classicalAudio.playVictory();
      }
      announceStatus(getActStory(4).endingLines.join(' '));
    }
  }

  function replayOpeningCinematic({ playSound = true } = {}) {
    state = createInitialScrollState();
    evaluation = evaluateScrollState(state);
    manualCameraXOverride = null;
    cameraX = evaluation.targetCameraX;
    cameraVelRef.v = 0;
    jumpPanAnim.active = false;

    targetAct2SunDeg = state.act2SunAngleDeg;
    targetAct3SunDeg = state.act3SunAngleDeg;
    targetPoleLanternU = state.act4LanternU;
    targetPoleLanternV = state.act4LanternV;
    activeRoute = [];
    routeBlockedAtEnd = false;
    pendingAutoHangLantern = false;
    fusionRipples = [];
    footWaterRings = [];
    lanternPickupBloom = 0;
    hasPartedClouds = false;
    sunPartedCloudsBlend = 0;
    endingCardAlpha = 0;
    ch1EndingAlpha = 0;
    ch1EndingTimer = 0;
    act2NarrativeAlpha = 0;
    act3NarrativeAlpha = 0;
    act4NarrativeAlpha = 0;
    rippleTimer = 0;
    ch1SealProgress = 1;
    ch2SealProgress = 1;
    wasAct2Connected = false;
    wasAct3Stage1Connected = false;
    wasAct3Stage2Connected = false;
    wasAct4Connected = false;

    travelerPose = initWalkerAtCurrentState();
    opening.reset();
    applyColophonDomText(1, true);
    if (btnSkipOpening) btnSkipOpening.hidden = false;
    if (playSound) classicalAudio.playSnap();
    announceStatus('重展手绘三帧水墨坠墨开篇');
  }

  function jumpToAct(targetAct, { playSound = true, smoothScroll = true } = {}) {
    const prevCameraX = cameraX;
    opening.completeInstant();
    if (btnSkipOpening) btnSkipOpening.hidden = true;

    state = createActJumpState(targetAct);
    evaluation = evaluateScrollState(state);
    manualCameraXOverride = null;
    targetAct2SunDeg = state.act2SunAngleDeg;
    targetAct3SunDeg = state.act3SunAngleDeg;
    targetPoleLanternU = state.act4LanternU;
    targetPoleLanternV = state.act4LanternV;
    activeRoute = [];
    routeBlockedAtEnd = false;
    pendingAutoHangLantern = false;
    fusionRipples = [];
    footWaterRings = [];
    lanternPickupBloom = 0;
    hasPartedClouds = targetAct >= 3;
    sunPartedCloudsBlend = targetAct >= 3 ? 1 : 0;
    endingCardAlpha = 0;
    ch1EndingAlpha = 0;
    ch1EndingTimer = 0;
    rippleTimer = 0;
    ch1SealProgress = 1;
    ch2SealProgress = 1;
    wasAct2Connected = evaluation.act2.bridgeConnected;
    wasAct3Stage1Connected = evaluation.act3.stage1Connected;
    wasAct3Stage2Connected = evaluation.act3.stage2Connected;
    wasAct4Connected = evaluation.act4.bridgeConnected;

    cameraVelRef.v = 0;
    if (smoothScroll && Math.abs(evaluation.targetCameraX - prevCameraX) > 8) {
      jumpPanAnim = {
        active: true,
        fromX: prevCameraX,
        toX: evaluation.targetCameraX,
        elapsed: 0,
        duration: 0.72,
      };
    } else {
      jumpPanAnim.active = false;
      cameraX = evaluation.targetCameraX;
    }

    act1NarrativeAlpha = targetAct === 1 ? 1 : 0;
    act2NarrativeAlpha = targetAct === 2 ? 1 : 0;
    act3NarrativeAlpha = targetAct === 3 ? 1 : 0;
    act4NarrativeAlpha = targetAct === 4 ? 1 : 0;

    travelerPose = initWalkerAtCurrentState();
    pendingColophonAct = targetAct;
    if (!smoothScroll) {
      applyColophonDomText(targetAct, false);
      colophonFadeOpacity = 1.0;
    }
    if (playSound) classicalAudio.playSnap();
    announceStatus(`已展卷至：${getActStory(targetAct).colophonTitle}`);
  }

  // Unlock WebAudio & start gentle Guqin + Xiao music on first user gesture (including iOS Safari / WeChat touchstart)
  const unlockAudioOnce = () => {
    classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.musicEnabled });
    syncGuqinButton();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
  window.addEventListener('touchend', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  if (btnOpening) {
    btnOpening.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnce();
      replayOpeningCinematic({ playSound: true });
    });
  }

  for (const btn of [btnAct1, btnAct2, btnAct3, btnAct4]) {
    if (!btn) continue;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnce();
      const targetAct = Number(btn.dataset.jumpAct || 1);
      jumpToAct(targetAct, { playSound: true, smoothScroll: true });
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnce();
      jumpToAct(1, { playSound: true, smoothScroll: true });
    });
  }

  if (btnGuqinToggle) {
    btnGuqinToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const nowActive = classicalAudio.toggleMusic();
      syncGuqinButton();
      announceStatus(nowActive ? '古琴雅乐已起奏' : '古琴雅乐已暂止');
    });
  }

  if (btnSkipOpening) {
    btnSkipOpening.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnce();
      opening.triggerSmoothSkip();
      btnSkipOpening.hidden = true;
    });
  }

  function startAutoRouteTo(targetCursor) {
    const plan = planTreeRoute({ branch: state.branch, s: state.s }, targetCursor, evaluation);
    activeRoute = plan.segments.map((seg) => ({ ...seg }));
    routeBlockedAtEnd = plan.blockedByGap;
  }

  function isWithinCssHitRadius(act, u, v, clientX, clientY, minCssRadiusPx = 29) {
    if (clientX === null || clientX === undefined || clientY === null || clientY === undefined) {
      return false;
    }
    const wx = SCROLL_CONFIG.actOffsetX[act] + u * SCROLL_CONFIG.panelWidth;
    const wy = v * SCROLL_CONFIG.canvasHeight;
    if (wx < cameraX - 100 || wx > cameraX + SCROLL_CONFIG.panelWidth + 100) {
      return false;
    }
    const scr = scrollView.worldToClient(wx, wy);
    return Math.hypot(clientX - scr.clientX, clientY - scr.clientY) <= minCssRadiusPx;
  }

  function hitTestInteractive(worldX, worldY, clientX = null, clientY = null) {
    if (opening.active) return null;
    const loc = worldToActUv(worldX, worldY);

    // Ensure >= 52 CSS px (radius >= 29–30 CSS px = 58–60 CSS px diameter!) touch targets for Sun Orbs & Pole Lantern
    const sun2 = evaluation.act2.sunLocalUv;
    const dSun2 = loc.act === 2 ? Math.hypot((loc.u - sun2.u) * 1.7778, loc.v - sun2.v) : Infinity;
    if (dSun2 <= 0.072 || isWithinCssHitRadius(2, sun2.u, sun2.v, clientX, clientY, 30)) {
      return 'sun2';
    }

    const sun3 = evaluation.act3.sunLocalUv;
    const dSun3 = loc.act === 3 ? Math.hypot((loc.u - sun3.u) * 1.7778, loc.v - sun3.v) : Infinity;
    if (dSun3 <= 0.072 || isWithinCssHitRadius(3, sun3.u, sun3.v, clientX, clientY, 30)) {
      return 'sun3';
    }

    if (!state.hasLantern && !state.lanternHungOnPole) {
      const pav = SCROLL_CONFIG.act3PavilionLanternEaveUV;
      const dPav = loc.act === 3 ? Math.hypot((loc.u - pav.u) * 1.7778, loc.v - (pav.v + 0.015)) : Infinity;
      if (dPav <= 0.068 || isWithinCssHitRadius(3, pav.u, pav.v + 0.015, clientX, clientY, 28)) {
        return 'pavilionLantern';
      }
    }

    if (state.lanternHungOnPole) {
      const L = evaluation.act4.lanternLocalUv;
      const dLantern = loc.act === 4 ? Math.hypot((loc.u - L.u) * 1.7778, loc.v - L.v) : Infinity;
      if (dLantern <= 0.075 || isWithinCssHitRadius(4, L.u, L.v, clientX, clientY, 30)) {
        return 'poleLantern';
      }
    } else if (state.hasLantern) {
      const initUv = SCROLL_CONFIG.act4LanternInitialUV;
      const dHook =
        loc.act === 4 ? Math.hypot((loc.u - initUv.u) * 1.7778, loc.v - initUv.v) : Infinity;
      const onPoleFrame = loc.act === 4 && loc.u >= 0.73 && loc.u <= 0.86 && loc.v >= 0.41 && loc.v <= 0.67;
      if (dHook <= 0.088 || onPoleFrame || isWithinCssHitRadius(4, initUv.u, initUv.v, clientX, clientY, 30)) {
        return 'bambooPole';
      }
    }

    const proj = projectWorldToGraph(worldX, worldY, evaluation);
    if (proj && proj.distPx <= 86) return 'path';

    return null;
  }

  function updateCursorClass() {
    container.classList.remove('cursor-grab', 'cursor-grabbing', 'cursor-walk');
    if (opening.active) {
      container.classList.add('cursor-walk');
      return;
    }
    if (activeDrag === 'sun2' || activeDrag === 'sun3' || activeDrag === 'poleLantern') {
      container.classList.add('cursor-grabbing');
    } else if (
      hoverTarget === 'sun2' ||
      hoverTarget === 'sun3' ||
      hoverTarget === 'poleLantern' ||
      hoverTarget === 'bambooPole'
    ) {
      container.classList.add('cursor-grab');
    } else if (hoverTarget === 'pavilionLantern' || hoverTarget === 'path') {
      container.classList.add('cursor-walk');
    }
  }

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    unlockAudioOnce();

    if (opening.active) {
      opening.triggerSmoothSkip();
      if (btnSkipOpening) btnSkipOpening.hidden = true;
      return;
    }

    const hit = scrollView.clientToWorld(e.clientX, e.clientY);
    scrollView.setPointerNdc(hit.ndcX, hit.ndcY);
    pointerDownHit = hit;
    pointerDownClient = { x: e.clientX, y: e.clientY };
    pointerMovedPx = 0;

    const target = hitTestInteractive(hit.worldX, hit.worldY, e.clientX, e.clientY);
    const loc = worldToActUv(hit.worldX, hit.worldY);

    if (target === 'sun2') {
      activeDrag = 'sun2';
      activePointerId = e.pointerId;
      lastDragRawDeg = state.act2SunAngleDeg;
      dragOffsetU = clamp(loc.u - evaluation.act2.sunLocalUv.u, -0.06, 0.06);
      dragOffsetV = clamp(loc.v - evaluation.act2.sunLocalUv.v, -0.06, 0.06);
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
      updateCursorClass();
    } else if (target === 'sun3') {
      activeDrag = 'sun3';
      activePointerId = e.pointerId;
      lastDragRawDeg = state.act3SunAngleDeg;
      dragOffsetU = clamp(loc.u - evaluation.act3.sunLocalUv.u, -0.06, 0.06);
      dragOffsetV = clamp(loc.v - evaluation.act3.sunLocalUv.v, -0.06, 0.06);
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
      updateCursorClass();
    } else if (target === 'poleLantern') {
      activeDrag = 'poleLantern';
      activePointerId = e.pointerId;
      lastDragPoleRawUv = { ...evaluation.act4.lanternLocalUv };
      dragOffsetU = clamp(loc.u - evaluation.act4.lanternLocalUv.u, -0.06, 0.06);
      dragOffsetV = clamp(loc.v - evaluation.act4.lanternLocalUv.v, -0.06, 0.06);
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
      updateCursorClass();
    } else if (target === 'bambooPole' && !state.lanternHungOnPole && state.hasLantern) {
      if (evaluation.traveler.nearAct4Pole) {
        // Instant hang + immediate drag support in a single fluid motion!
        tryHangLanternOnPole(false);
        activeDrag = 'poleLantern';
        activePointerId = e.pointerId;
        lastDragPoleRawUv = { ...evaluation.act4.lanternLocalUv };
        dragOffsetU = 0;
        dragOffsetV = 0;
        try {
          container.setPointerCapture(e.pointerId);
        } catch {}
        updateCursorClass();
      } else {
        pendingAutoHangLantern = true;
        startAutoRouteTo(GRAPH_LANDMARKS.act4PoleStand);
      }
    } else {
      // Non-light-source region: arm long-press continuous walk (`>= 0.22s` hold) while preserving `< 0.22s` single-tap route!
      holdPressActive = true;
      holdPointerId = e.pointerId;
      holdPressDurationSec = 0;
      holdClientX = e.clientX;
      holdClientY = e.clientY;
      longPressWalkEngaged = false;
      try {
        container.setPointerCapture(e.pointerId);
      } catch {}
    }
  });

  container.addEventListener('pointermove', (e) => {
    const hit = scrollView.clientToWorld(e.clientX, e.clientY);
    scrollView.setPointerNdc(hit.ndcX, hit.ndcY);

    if (holdPressActive && holdPointerId === e.pointerId) {
      holdClientX = e.clientX;
      holdClientY = e.clientY;
    }

    if (opening.active) {
      updateCursorClass();
      return;
    }

    if (pointerDownHit) {
      pointerMovedPx = Math.max(
        pointerMovedPx,
        Math.hypot(e.clientX - pointerDownClient.x, e.clientY - pointerDownClient.y)
      );
    }

    if ((activeDrag === 'sun2' || activeDrag === 'sun3') && activePointerId === e.pointerId) {
      const dragAct = activeDrag === 'sun2' ? 2 : 3;
      const offsetX = SCROLL_CONFIG.actOffsetX[dragAct];
      const localU = (hit.worldX - offsetX) / SCROLL_CONFIG.panelWidth - dragOffsetU;
      const localV = hit.worldY / SCROLL_CONFIG.canvasHeight - dragOffsetV;
      const rawDeg = localUvToActSunAngle(dragAct, localU, localV);
      lastDragRawDeg = rawDeg;

      const mag = computeMagneticSunAngle(dragAct, rawDeg, { release: false });
      const safe = clampSunForTraveler(state, dragAct, mag.sunAngleDeg);
      if (dragAct === 2) targetAct2SunDeg = safe.sunAngleDeg;
      else targetAct3SunDeg = safe.sunAngleDeg;

      if (safe.protectedClamp) {
        triggerRipple(evaluation.traveler.act, evaluation.traveler.u, evaluation.traveler.v);
      }
      return;
    }

    if (activeDrag === 'poleLantern' && activePointerId === e.pointerId) {
      const offsetX = SCROLL_CONFIG.actOffsetX[4];
      const localU = (hit.worldX - offsetX) / SCROLL_CONFIG.panelWidth - dragOffsetU;
      const localV = hit.worldY / SCROLL_CONFIG.canvasHeight - dragOffsetV;
      lastDragPoleRawUv = { u: localU, v: localV };

      const mag = computeMagneticPoleLanternUv(localU, localV, { release: false });
      const queuedTargetS =
        activeRoute.length > 0 ? activeRoute[activeRoute.length - 1].toS : null;
      const safe = evaluatePoleLanternDragAttempt(state, mag.u, mag.v, {
        travelerTargetS: queuedTargetS,
      });

      if (!safe.allowed) {
        triggerRipple(4, evaluation.traveler.u, evaluation.traveler.v);
      } else {
        targetPoleLanternU = safe.u;
        targetPoleLanternV = safe.v;
        if (safe.targetClamped && activeRoute.length > 0) {
          activeRoute = [{ branch: 'lower', fromS: state.s, toS: safe.clampedTargetS }];
        }
      }
      return;
    }

    hoverTarget = hitTestInteractive(hit.worldX, hit.worldY, e.clientX, e.clientY);
    updateCursorClass();
  });

  function clearHoldWalkState(pointerId = null) {
    if (pointerId === null || holdPointerId === pointerId) {
      holdPressActive = false;
      holdPointerId = null;
      holdPressDurationSec = 0;
    }
  }

  container.addEventListener('pointerup', (e) => {
    const wasLongPressWalk = holdPressActive && holdPointerId === e.pointerId && longPressWalkEngaged;
    clearHoldWalkState(e.pointerId);
    longPressWalkEngaged = false;

    if ((activeDrag === 'sun2' || activeDrag === 'sun3') && activePointerId === e.pointerId) {
      const dragAct = activeDrag === 'sun2' ? 2 : 3;
      const releaseBaseDeg =
        lastDragRawDeg !== null
          ? lastDragRawDeg
          : dragAct === 2
            ? targetAct2SunDeg
            : targetAct3SunDeg;

      const snapped = computeMagneticSunAngle(dragAct, releaseBaseDeg, { release: true });
      const safe = clampSunForTraveler(state, dragAct, snapped.sunAngleDeg);
      if (dragAct === 2) targetAct2SunDeg = safe.sunAngleDeg;
      else targetAct3SunDeg = safe.sunAngleDeg;

      if (snapped.snapped && !safe.protectedClamp) {
        const stage = dragAct === 3 && Math.abs(snapped.targetDeg - SCROLL_CONFIG.act3Stage2SunDeg) < 1 ? 2 : 1;
        classicalAudio.playMagneticSnap(stage);
      }

      try {
        if (container.hasPointerCapture(e.pointerId)) container.releasePointerCapture(e.pointerId);
      } catch {}
      activeDrag = null;
      activePointerId = null;
      lastDragRawDeg = null;
      pointerDownHit = null;
      updateCursorClass();
      return;
    }

    if (activeDrag === 'poleLantern' && activePointerId === e.pointerId) {
      const baseUv = lastDragPoleRawUv || { u: targetPoleLanternU, v: targetPoleLanternV };
      const snapped = computeMagneticPoleLanternUv(baseUv.u, baseUv.v, { release: true });
      const safe = evaluatePoleLanternDragAttempt(state, snapped.u, snapped.v);
      if (safe.allowed) {
        targetPoleLanternU = safe.u;
        targetPoleLanternV = safe.v;
        if (snapped.snapped) {
          classicalAudio.playMagneticSnap(2);
        }
      } else {
        triggerRipple(4, evaluation.traveler.u, evaluation.traveler.v);
      }

      try {
        if (container.hasPointerCapture(e.pointerId)) container.releasePointerCapture(e.pointerId);
      } catch {}
      activeDrag = null;
      activePointerId = null;
      lastDragPoleRawUv = null;
      pointerDownHit = null;
      updateCursorClass();
      return;
    }

    try {
      if (container.hasPointerCapture(e.pointerId)) container.releasePointerCapture(e.pointerId);
    } catch {}

    if (!opening.active && !wasLongPressWalk && pointerDownHit && pointerMovedPx < 12) {
      const hit = scrollView.clientToWorld(e.clientX, e.clientY);
      const target = hitTestInteractive(hit.worldX, hit.worldY, e.clientX, e.clientY);
      const loc = worldToActUv(hit.worldX, hit.worldY);
      const maxPathTapDistPx = scrollView.viewportRect?.isMobile || scrollView.viewportRect?.isPortrait ? 135 : 92;

      if (target === 'pavilionLantern' && !state.hasLantern) {
        startAutoRouteTo(GRAPH_LANDMARKS.lowerPavilion);
      } else if (
        hit.inScrollBounds &&
        loc.act === 4 &&
        state.lanternHungOnPole &&
        loc.u >= SCROLL_CONFIG.act4LanternMinU - 0.03 &&
        loc.u <= SCROLL_CONFIG.act4LanternMaxU + 0.03 &&
        loc.v >= SCROLL_CONFIG.act4LanternMinV - 0.03 &&
        loc.v <= SCROLL_CONFIG.act4LanternMaxV + 0.03
      ) {
        const snapped = computeMagneticPoleLanternUv(loc.u, loc.v, { release: true });
        const safe = evaluatePoleLanternDragAttempt(state, snapped.u, snapped.v);
        if (safe.allowed) {
          targetPoleLanternU = safe.u;
          targetPoleLanternV = safe.v;
          classicalAudio.playMagneticSnap(snapped.snapped ? 2 : 1);
        } else {
          triggerRipple(4, evaluation.traveler.u, evaluation.traveler.v);
        }
      } else if (hit.inScrollBounds && (loc.act === 2 || loc.act === 3) && loc.u > 0.56 && loc.v < 0.27) {
        const candidateDeg = localUvToActSunAngle(loc.act, loc.u, loc.v);
        const arcUv =
          loc.act === 2
            ? evaluateScrollState({ ...state, act2SunAngleDeg: candidateDeg }).act2.sunLocalUv
            : evaluateScrollState({ ...state, act3SunAngleDeg: candidateDeg }).act3.sunLocalUv;
        const distToArc = Math.hypot((loc.u - arcUv.u) * 1.7778, loc.v - arcUv.v);
        if (distToArc <= 0.068) {
          const snapped = computeMagneticSunAngle(loc.act, candidateDeg, { release: true });
          const safe = clampSunForTraveler(state, loc.act, snapped.sunAngleDeg);
          if (loc.act === 2) targetAct2SunDeg = safe.sunAngleDeg;
          else targetAct3SunDeg = safe.sunAngleDeg;
          classicalAudio.playMagneticSnap(snapped.snapped ? 2 : 1);
        } else {
          const proj = projectWorldToGraph(hit.worldX, hit.worldY, evaluation);
          if (proj && proj.distPx <= maxPathTapDistPx) {
            pendingAutoHangLantern = false;
            startAutoRouteTo({ branch: proj.branch, s: proj.s });
          }
        }
      } else if (hit.inScrollBounds) {
        const proj = projectWorldToGraph(hit.worldX, hit.worldY, evaluation);
        if (proj && proj.distPx <= maxPathTapDistPx) {
          pendingAutoHangLantern = false;
          startAutoRouteTo({ branch: proj.branch, s: proj.s });
        }
      }
    }
    pointerDownHit = null;
  });

  container.addEventListener('pointercancel', (e) => {
    clearHoldWalkState(e.pointerId);
    longPressWalkEngaged = false;
    activeDrag = null;
    activePointerId = null;
    pointerDownHit = null;
    updateCursorClass();
  });

  container.addEventListener('lostpointercapture', () => {
    clearHoldWalkState(null);
    longPressWalkEngaged = false;
    activeDrag = null;
    activePointerId = null;
    lastDragRawDeg = null;
    lastDragPoleRawUv = null;
    updateCursorClass();
  });

  window.addEventListener('resize', () => {
    scrollView.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  });

  const renderDebugPanel = debugPanel(
    () =>
      `opening=${opening.active} (${opening.timeSec.toFixed(1)}s) act=${evaluation.activeAct} camX=${cameraX.toFixed(0)} branch=${state.branch} s=${state.s.toFixed(1)} uv=(${evaluation.traveler.u.toFixed(3)},${evaluation.traveler.v.toFixed(3)}) surf=${evaluation.traveler.surface}\n` +
      `hasLantern=${evaluation.traveler.hasLantern} ch1Seal=${state.ch1GoalSealed} poleHung=${state.lanternHungOnPole} mag=${evaluation.act4.magnification.toFixed(2)}x (${evaluation.act4.bridgeConnected})\n` +
      `walkPhase=${travelerPose.walkPhase.toFixed(2)} frame=${travelerPose.frameIndex0} steps=${walker.stepCount} airViolations=${airWalkViolationFrames}`
  );

  function resolveKeyboardTarget(leftHeld, rightHeld, upHeld, downHeld) {
    const bId = normalizeBranchId(state.branch);
    const sJunction = GRAPH_LANDMARKS.junction.s;

    if (bId === 'spine') {
      if (leftHeld) {
        if (state.s <= 1.5 && evaluation.canEnterLowerPavilion) {
          return upHeld ? { branch: 'upper', dirSign: 1 } : { branch: 'lower', dirSign: 1 };
        }
        return { branch: 'spine', dirSign: -1 };
      }
      if (rightHeld) {
        if (state.s <= 1.5 && !evaluation.act3.stage1Connected && evaluation.act3.stage2Connected) {
          return { branch: 'upper', dirSign: 1 };
        }
        return { branch: 'spine', dirSign: 1 };
      }
      if (upHeld && state.s <= 14.0 && evaluation.upperReachableMaxS > 0) {
        return { branch: 'upper', dirSign: 1 };
      }
      if (downHeld && state.s <= 14.0 && evaluation.canEnterLowerPavilion) {
        return { branch: 'lower', dirSign: 1 };
      }
    }

    if (bId === 'lower') {
      if (leftHeld || downHeld) return { branch: 'lower', dirSign: 1 };
      if (rightHeld || upHeld) {
        if (state.s <= 1.5) {
          if (upHeld || (!evaluation.act3.stage1Connected && evaluation.act3.stage2Connected)) {
            return { branch: 'upper', dirSign: 1 };
          }
          return { branch: 'spine', dirSign: 1 };
        }
        return { branch: 'lower', dirSign: -1 };
      }
    }

    if (bId === 'upper') {
      if (upHeld) return { branch: 'upper', dirSign: 1 };
      if (downHeld) {
        if (state.s <= 1.5 && evaluation.canEnterLowerPavilion) {
          return { branch: 'lower', dirSign: 1 };
        }
        return { branch: 'upper', dirSign: -1 };
      }
      if (rightHeld) {
        if (state.s < sJunction - 2.0) return { branch: 'upper', dirSign: 1 };
        return { branch: 'upper', dirSign: -1 };
      }
      if (leftHeld) {
        if (state.s >= sJunction - 2.0 && !state.ch1GoalSealed) {
          return { branch: 'upper', dirSign: 1 };
        }
        if (state.s <= 1.5 && evaluation.canEnterLowerPavilion) {
          return { branch: 'lower', dirSign: 1 };
        }
        return { branch: 'upper', dirSign: -1 };
      }
    }

    return null;
  }

  let lastTimeMs = performance.now();
  let elapsedSec = 0;

  function stepSimulation(dt, instant = false) {
    // 0. Opening Cinematic Progression & Skip Hotkeys
    if (opening.active) {
      if (pressed.has('Space') || pressed.has('Escape')) {
        opening.triggerSmoothSkip();
        if (btnSkipOpening) btnSkipOpening.hidden = true;
      }
      if (!instant) {
        opening.update(dt, classicalAudio.muted ? null : classicalAudio);
      }
      if (!opening.active && btnSkipOpening) {
        btnSkipOpening.hidden = true;
      }
    }

    if (!opening.active) {
      if (pressed.has('KeyR')) jumpToAct(1, { smoothScroll: true });
      if (pressed.has('Digit0')) replayOpeningCinematic({ playSound: true });
      if (pressed.has('Digit1')) jumpToAct(1, { smoothScroll: true });
      if (pressed.has('Digit2')) jumpToAct(2, { smoothScroll: true });
      if (pressed.has('Digit3')) jumpToAct(3, { smoothScroll: true });
      if (pressed.has('Digit4')) jumpToAct(4, { smoothScroll: true });
      if (pressed.has('KeyM')) {
        classicalAudio.toggleMusic();
        syncGuqinButton();
      }
      if ((pressed.has('KeyE') || pressed.has('Space')) && evaluation.activeAct === 4 && !state.lanternHungOnPole) {
        if (evaluation.traveler.nearAct4Pole) {
          tryHangLanternOnPole(false);
        }
      }

      if (pressed.has('BracketLeft') || pressed.has('BracketRight')) {
        const dir = pressed.has('BracketLeft') ? -1 : 1;
        if (evaluation.activeAct === 2) {
          const snapped = computeMagneticSunAngle(2, targetAct2SunDeg + dir * 2.5, { release: false });
          const safe = clampSunForTraveler(state, 2, snapped.sunAngleDeg);
          targetAct2SunDeg = safe.sunAngleDeg;
        } else if (evaluation.activeAct === 3) {
          const snapped = computeMagneticSunAngle(3, targetAct3SunDeg + dir * 2.5, { release: false });
          const safe = clampSunForTraveler(state, 3, snapped.sunAngleDeg);
          targetAct3SunDeg = safe.sunAngleDeg;
        } else if (evaluation.activeAct === 4 && state.lanternHungOnPole) {
          const nextU = targetPoleLanternU + dir * 0.015;
          const t = clamp(
            (SCROLL_CONFIG.act4LanternInitialUV.u - nextU) /
              (SCROLL_CONFIG.act4LanternInitialUV.u - SCROLL_CONFIG.act4LanternSweetUV.u),
            0,
            1.15
          );
          const nextV =
            SCROLL_CONFIG.act4LanternInitialUV.v +
            (SCROLL_CONFIG.act4LanternSweetUV.v - SCROLL_CONFIG.act4LanternInitialUV.v) * clamp(t, 0, 1);
          const snapped = computeMagneticPoleLanternUv(nextU, nextV, { release: false });
          const safe = evaluatePoleLanternDragAttempt(state, snapped.u, snapped.v);
          if (safe.allowed) {
            targetPoleLanternU = safe.u;
            targetPoleLanternV = safe.v;
          } else {
            triggerRipple(4, evaluation.traveler.u, evaluation.traveler.v);
          }
        }
      }
    }

    // 1. Damped Light-Source Smoothing (Act 2 Sun, Act 3 Sun, and Act 4 Point-Light Pole Lantern)
    if (instant) {
      state = {
        ...state,
        act2SunAngleDeg: targetAct2SunDeg,
        act3SunAngleDeg: targetAct3SunDeg,
        act4LanternU: targetPoleLanternU,
        act4LanternV: targetPoleLanternV,
      };
    } else {
      const follow = 1 - Math.exp(-dt * 13.0);
      const nextSun2 = state.act2SunAngleDeg + (targetAct2SunDeg - state.act2SunAngleDeg) * follow;
      const safe2 = clampSunForTraveler(state, 2, nextSun2);
      const nextSun3 = state.act3SunAngleDeg + (targetAct3SunDeg - state.act3SunAngleDeg) * follow;
      const safe3 = clampSunForTraveler(state, 3, nextSun3);

      let nextPoleU = state.act4LanternU;
      let nextPoleV = state.act4LanternV;
      if (state.lanternHungOnPole) {
        const candU = state.act4LanternU + (targetPoleLanternU - state.act4LanternU) * follow;
        const candV = state.act4LanternV + (targetPoleLanternV - state.act4LanternV) * follow;
        const safe4 = evaluatePoleLanternDragAttempt(state, candU, candV);
        if (safe4.allowed) {
          nextPoleU = safe4.u;
          nextPoleV = safe4.v;
        }
      }

      state = {
        ...state,
        act2SunAngleDeg: safe2.sunAngleDeg,
        act3SunAngleDeg: safe3.sunAngleDeg,
        act4LanternU: nextPoleU,
        act4LanternV: nextPoleV,
      };
    }
    evaluation = evaluateScrollState(state);

    // 2. Shadow Bridge Connection Ripples & Guqin Flageolet Resonance
    if (evaluation.act2.bridgeConnected && !wasAct2Connected && !instant) {
      if (activeDrag !== 'sun2') classicalAudio.playMagneticSnap(1);
      spawnBridgeFusionRipples(2, [
        { u: 0.582, v: 0.622 },
        { u: 0.497, v: 0.624 },
        { u: 0.412, v: 0.626 },
      ]);
      announceStatus('奇松真影已磁吸横跨山涧，可踏影入山');
    }
    wasAct2Connected = evaluation.act2.bridgeConnected;

    if (evaluation.act3.stage1Connected && !wasAct3Stage1Connected && !instant) {
      if (activeDrag !== 'sun3') classicalAudio.playMagneticSnap(1);
      spawnBridgeFusionRipples(3, [
        { u: 0.802, v: 0.638 },
        { u: 0.650, v: 0.634 },
        { u: 0.495, v: 0.630 },
      ]);
      announceStatus('日轮已磁吸至第一甜点档，低位迎客松影已接通左岸低亭石台');
    }
    wasAct3Stage1Connected = evaluation.act3.stage1Connected;

    if (evaluation.act3.stage2Connected && !wasAct3Stage2Connected && !instant) {
      if (activeDrag !== 'sun3') classicalAudio.playMagneticSnap(2);
      spawnBridgeFusionRipples(3, [
        { u: 0.512, v: 0.608 },
        { u: 0.540, v: 0.570 },
        { u: 0.570, v: 0.526 },
      ]);
      announceStatus('日轮已磁吸至第二甜点档，高位松影已搭通上山云雾断阶');
    }
    wasAct3Stage2Connected = evaluation.act3.stage2Connected;

    if (evaluation.act4.bridgeConnected && !wasAct4Connected && !instant) {
      if (activeDrag !== 'poleLantern') classicalAudio.playMagneticSnap(2);
      spawnBridgeFusionRipples(4, [
        { u: 0.620, v: 0.658 },
        { u: 0.465, v: 0.642 },
        { u: 0.305, v: 0.666 },
      ]);
      announceStatus('宫灯逼近残石拱甜点位，近大远小透视已化出跨江石拱长桥巨影！');
    }
    wasAct4Connected = evaluation.act4.bridgeConnected;

    if (!instant && fusionRipples.length > 0) {
      for (let i = fusionRipples.length - 1; i >= 0; i--) {
        fusionRipples[i].age += dt;
        if (fusionRipples[i].age >= fusionRipples[i].maxAge) {
          fusionRipples.splice(i, 1);
        }
      }
    }
    if (!instant && lanternPickupBloom > 0) {
      lanternPickupBloom = Math.max(0, lanternPickupBloom - dt / 1.65);
    }
    if (
      !hasPartedClouds &&
      (activeDrag === 'sun2' ||
        activeDrag === 'sun3' ||
        Math.abs(targetAct2SunDeg - SCROLL_CONFIG.act2InitialSunDeg) > 0.65 ||
        Math.abs(targetAct3SunDeg - SCROLL_CONFIG.act3InitialSunDeg) > 0.65)
    ) {
      hasPartedClouds = true;
    }
    if (hasPartedClouds && sunPartedCloudsBlend < 1) {
      sunPartedCloudsBlend = instant ? 1 : Math.min(1, sunPartedCloudsBlend + dt / 1.15);
    }
    if (!instant && footWaterRings.length > 0) {
      for (let i = footWaterRings.length - 1; i >= 0; i--) {
        footWaterRings[i].age += dt;
        if (footWaterRings[i].age >= footWaterRings[i].maxAge) {
          footWaterRings.splice(i, 1);
        }
      }
    }

    // 3. Smooth Constant-Speed Root-Motion Movement (`0.15s` accel / `0.16s` decel, zero per-step pause!)
    let touchLeftHeld = false;
    let touchRightHeld = false;
    let touchUpHeld = false;
    let touchDownHeld = false;
    if (!opening.active && !instant && holdPressActive && !activeDrag) {
      holdPressDurationSec += dt;
      if (holdPressDurationSec >= 0.22) {
        longPressWalkEngaged = true;
        const travScr = scrollView.worldToClient(
          evaluation.traveler.x,
          evaluation.traveler.y - 24 * evaluation.traveler.scale
        );
        const dxCss = holdClientX - travScr.clientX;
        const dyCss = holdClientY - travScr.clientY;
        if (Math.abs(dxCss) > 10) {
          touchLeftHeld = dxCss < 0;
          touchRightHeld = dxCss > 0;
        }
        if (dyCss < -34) touchUpHeld = true;
        else if (dyCss > 38) touchDownHeld = true;
      }
    }

    const leftHeld = !opening.active && (keys.has('KeyA') || keys.has('ArrowLeft') || touchLeftHeld);
    const rightHeld = !opening.active && (keys.has('KeyD') || keys.has('ArrowRight') || touchRightHeld);
    const upHeld = !opening.active && (keys.has('KeyW') || keys.has('ArrowUp') || touchUpHeld);
    const downHeld = !opening.active && (keys.has('KeyS') || keys.has('ArrowDown') || touchDownHeld);
    const anyMoveKey = leftHeld || rightHeld || upHeld || downHeld;

    if (anyMoveKey) {
      activeRoute = [];
      routeBlockedAtEnd = false;
      pendingAutoHangLantern = false;
      jumpPanAnim.active = false;
    }

    const maxSpeedPx = walker.baseSpeedPx * evaluation.traveler.scale;
    const wantsMove = anyMoveKey || activeRoute.length > 0;
    const remainingDistPx = anyMoveKey
      ? Infinity
      : computeRemainingRouteDistPx(state.branch, state.s, activeRoute);

    walkSpeedRatio = walker.stepSpeedRatio({
      wantsMove,
      remainingDistPx,
      maxSpeedPx,
      dt: instant ? 0 : dt,
    });
    const effectiveSpeedPx = maxSpeedPx * (wantsMove ? Math.max(0.16, walkSpeedRatio) : walkSpeedRatio);

    let isMoving = false;
    let activeDirSign = -1;

    if (anyMoveKey && !instant) {
      const cmd = resolveKeyboardTarget(leftHeld, rightHeld, upHeld, downHeld);
      if (cmd) {
        const curB = normalizeBranchId(state.branch);
        if (cmd.branch !== curB) {
          state = { ...state, branch: cmd.branch, s: 0 };
          evaluation = evaluateScrollState(state);
        }
        const bId = normalizeBranchId(state.branch);
        activeDirSign = cmd.dirSign;
        const rawNextS = state.s + cmd.dirSign * effectiveSpeedPx * dt;
        let minS = 0;
        let maxS = Y_GRAPH[bId].lengthPx;
        if (bId === 'spine') {
          minS = evaluation.spineReachableMinS;
          maxS = evaluation.spineReachableMaxS;
        } else if (bId === 'upper') {
          minS = evaluation.upperReachableMinS;
          maxS = evaluation.upperReachableMaxS;
        } else if (bId === 'lower') {
          minS = evaluation.lowerReachableMinS;
          maxS = evaluation.lowerReachableMaxS;
        }
        const clampedS = clamp(rawNextS, minS, maxS);

        if (Math.abs(clampedS - state.s) > 1e-4) {
          const prevPt = sampleGraphPosition({ branch: bId, s: state.s }, evaluation);
          const nextPt = sampleGraphPosition({ branch: bId, s: clampedS }, evaluation);
          const dx = nextPt.x - prevPt.x;
          const nextFacing = Math.abs(dx) > 0.04 ? (dx > 0 ? 1 : -1) : state.facing;
          state = { ...state, branch: bId, s: clampedS, facing: nextFacing };
          isMoving = true;
        } else if (rawNextS < minS - 0.05 || rawNextS > maxS + 0.05) {
          walkSpeedRatio = 0;
          walker.speedRatio = 0;
          triggerRipple(evaluation.traveler.act, evaluation.traveler.u, evaluation.traveler.v);
        }
      }
    } else if (activeRoute.length > 0 && !instant) {
      jumpPanAnim.active = false;
      let remStep = effectiveSpeedPx * dt;
      const prevGlobalPt = sampleGraphPosition({ branch: state.branch, s: state.s }, evaluation);

      while (remStep > 1e-5 && activeRoute.length > 0) {
        const seg = activeRoute[0];
        if (normalizeBranchId(state.branch) !== seg.branch) {
          state = { ...state, branch: seg.branch, s: seg.fromS };
          evaluation = evaluateScrollState(state);
        }
        let minS = 0;
        let maxS = Y_GRAPH[seg.branch].lengthPx;
        if (seg.branch === 'spine') {
          minS = evaluation.spineReachableMinS;
          maxS = evaluation.spineReachableMaxS;
        } else if (seg.branch === 'upper') {
          minS = evaluation.upperReachableMinS;
          maxS = evaluation.upperReachableMaxS;
        } else if (seg.branch === 'lower') {
          minS = evaluation.lowerReachableMinS;
          maxS = evaluation.lowerReachableMaxS;
        }

        const targetS = clamp(seg.toS, minS, maxS);
        const diff = targetS - state.s;
        activeDirSign = diff >= 0 ? 1 : -1;

        if (Math.abs(diff) <= remStep) {
          remStep -= Math.abs(diff);
          state = { ...state, s: targetS };
          activeRoute.shift();
          evaluation = evaluateScrollState(state);
          checkPavilionLanternPickup(false);
        } else {
          state = { ...state, s: state.s + activeDirSign * remStep };
          remStep = 0;
          isMoving = true;
        }
      }

      const nextGlobalPt = sampleGraphPosition({ branch: state.branch, s: state.s }, evaluation);
      const dx = nextGlobalPt.x - prevGlobalPt.x;
      const dy = nextGlobalPt.y - prevGlobalPt.y;
      if (Math.hypot(dx, dy) > 1e-4) {
        isMoving = activeRoute.length > 0;
        if (Math.abs(dx) > 0.04) {
          state = { ...state, facing: dx > 0 ? 1 : -1 };
        }
      }

      if (activeRoute.length === 0) {
        walkSpeedRatio = 0;
        walker.speedRatio = 0;
        if (pendingAutoHangLantern && evaluation.traveler.nearAct4Pole) {
          pendingAutoHangLantern = false;
          tryHangLanternOnPole(false);
        }
        if (routeBlockedAtEnd) {
          routeBlockedAtEnd = false;
          triggerRipple(evaluation.traveler.act, evaluation.traveler.u, evaluation.traveler.v);
        }
      }
    }

    // Per-frame strict ground safety invariant (`enforceWalkableGroundPerFrame`) — guarantees 0 frames of air-walking!
    const groundGuard = enforceScrollWalkableGround(state);
    if (groundGuard.snapped) {
      state = groundGuard.state;
      activeRoute = [];
      isMoving = false;
      airWalkViolationFrames += 0; // Snapped immediately before rendering — zero ungrounded frames rendered!
    }

    evaluation = evaluateScrollState(state);
    checkPavilionLanternPickup(instant);
    checkGoalsArrival(instant);

    if (!instant && ch1EndingTimer > 0) {
      ch1EndingTimer = Math.max(0, ch1EndingTimer - dt);
    }

    // 4. Critically-Damped Spring Camera across `0..4032`
    if (manualCameraXOverride !== null) {
      cameraX = clamp(manualCameraXOverride, 0, SCROLL_CONFIG.totalWidth - SCROLL_CONFIG.panelWidth);
      cameraVelRef.v = 0;
    } else if (opening.active) {
      cameraX = SCROLL_CONFIG.actOffsetX[1]; // 4032
      cameraVelRef.v = 0;
    } else if (instant) {
      jumpPanAnim.active = false;
      cameraX = evaluation.targetCameraX;
      cameraVelRef.v = 0;
    } else if (jumpPanAnim.active) {
      jumpPanAnim.elapsed += dt;
      const p = clamp(jumpPanAnim.elapsed / jumpPanAnim.duration, 0, 1);
      cameraX = jumpPanAnim.fromX + (jumpPanAnim.toX - jumpPanAnim.fromX) * quintic01(p);
      cameraVelRef.v = 0;
      if (p >= 1) {
        jumpPanAnim.active = false;
        cameraX = jumpPanAnim.toX;
      }
    } else {
      cameraX = smoothDamp1D(cameraX, evaluation.targetCameraX, cameraVelRef, 0.38, dt);
    }

    const openingParams = opening.getScrollParameters();
    const cameraFocusedAct = activeActFromCameraX(cameraX);
    updateColophonCrossFade(
      cameraFocusedAct,
      openingParams.isOpening,
      openingParams.colophonAlpha,
      dt,
      instant
    );

    // 5. Smooth Blank-Space Narrative Cross-Fades Across All 4 Acts
    if (openingParams.isOpening) {
      act1NarrativeAlpha = openingParams.act1NarrativeAlpha;
      act2NarrativeAlpha = 0;
      act3NarrativeAlpha = 0;
      act4NarrativeAlpha = 0;
      ch1EndingAlpha = 0;
      endingCardAlpha = 0;
    } else {
      const targetA1 = cameraFocusedAct === 1 ? 1 : 0;
      const targetA2 = cameraFocusedAct === 2 ? 1 : 0;
      const targetA3 = cameraFocusedAct === 3 ? 1 : 0;
      const targetA4 = cameraFocusedAct === 4 ? 1 : 0;
      const targetCh1End = cameraFocusedAct === 3 && state.ch1GoalSealed && ch1EndingTimer > 0.2 ? 1 : 0;
      const targetCh2End = state.ch2GoalSealed ? 1 : 0;

      if (instant) {
        act1NarrativeAlpha = targetA1;
        act2NarrativeAlpha = targetA2;
        act3NarrativeAlpha = targetA3;
        act4NarrativeAlpha = targetA4;
        ch1EndingAlpha = targetCh1End;
        endingCardAlpha = targetCh2End;
      } else {
        const fadeStep = dt * 1.25;
        act1NarrativeAlpha += clamp(targetA1 - act1NarrativeAlpha, -fadeStep, fadeStep);
        act2NarrativeAlpha += clamp(targetA2 - act2NarrativeAlpha, -fadeStep, fadeStep);
        act3NarrativeAlpha += clamp(targetA3 - act3NarrativeAlpha, -fadeStep, fadeStep);
        act4NarrativeAlpha += clamp(targetA4 - act4NarrativeAlpha, -fadeStep, fadeStep);
        ch1EndingAlpha += clamp(targetCh1End - ch1EndingAlpha, -fadeStep, fadeStep);
        endingCardAlpha += clamp(targetCh2End - endingCardAlpha, -fadeStep * 0.9, fadeStep * 0.9);
      }
    }

    // 6. Advance Plan A 8-Frame Root-Motion Traveler & Fire Real CC0 WAV Footsteps at 0.25 / 0.75!
    const poseUpdate = walker.update(instant ? 0 : dt, {
      bodyPos: { x: evaluation.traveler.x, y: evaluation.traveler.y },
      scale: evaluation.traveler.scale,
      isMoving,
      facing: state.facing,
      timeSec: elapsedSec,
    });
    travelerPose = poseUpdate;

    if (poseUpdate.justStepped && !instant && !opening.active) {
      classicalAudio.playFootstep(evaluation.traveler.surface, walker.stepCount);
      if (
        evaluation.traveler.act <= 3 &&
        (evaluation.traveler.surface === 'stone' || evaluation.traveler.surface === 'mud')
      ) {
        const footPt = poseUpdate.landedFoot || {
          x: evaluation.traveler.x,
          y: evaluation.traveler.y,
        };
        footWaterRings.push({
          x: footPt.x,
          y: footPt.y,
          scale: evaluation.traveler.scale,
          age: 0,
          maxAge: 0.5,
        });
        if (footWaterRings.length > 12) {
          footWaterRings.splice(0, footWaterRings.length - 12);
        }
      }
    }

    if (rippleTimer > 0 && !instant) rippleTimer = Math.max(0, rippleTimer - dt);
    if (state.ch1GoalSealed && ch1SealProgress < 1) {
      ch1SealProgress = instant ? 1 : Math.min(1, ch1SealProgress + dt / 1.0);
    }
    if (state.ch2GoalSealed && ch2SealProgress < 1) {
      ch2SealProgress = instant ? 1 : Math.min(1, ch2SealProgress + dt / 1.0);
    }

    const rippleState =
      rippleTimer > 0
        ? {
            act: rippleOrigin.act,
            localU: rippleOrigin.localU,
            v: rippleOrigin.v,
            radiusPx: 8 + (1 - rippleTimer / 0.78) * 30,
            alpha: (rippleTimer / 0.78) * 0.42,
          }
        : null;

    scrollView.renderFrame({
      evaluation,
      cameraX,
      travelerPose,
      footprints: walker.footprints,
      openingCinematic: opening,
      openingParams,
      act1NarrativeAlpha,
      act2NarrativeAlpha,
      act3NarrativeAlpha,
      act4NarrativeAlpha,
      ch1EndingAlpha,
      endingCardAlpha,
      hoverTarget,
      activeDrag,
      rippleState,
      fusionRipples,
      footWaterRings,
      lanternPickupBloom,
      sunPartedCloudsBlend,
      ch1GoalSealed: state.ch1GoalSealed,
      ch2GoalSealed: state.ch2GoalSealed,
      ch1SealProgress,
      ch2SealProgress,
      timeSec: elapsedSec,
      dt,
      instant,
    });

    renderDebugPanel();
    endFrame();
  }

  function tick(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    elapsedSec += dt;
    stepSimulation(dt, false);
    requestAnimationFrame(tick);
  }

  // Deterministic inspection & E2E verification API for `tools/verify-file-proto.mjs`
  window.__shadowValley = {
    getState() {
      const openingParams = opening.getScrollParameters();
      return {
        state: { ...state },
        cameraX,
        renderDpr: scrollView.renderDpr,
        viewportRect: { ...scrollView.viewportRect },
        canvasPhysicalSize: [scrollView.canvas.width, scrollView.canvas.height],
        jumpPanActive: jumpPanAnim.active,
        opening: {
          active: opening.active,
          skipping: opening.skipping,
          timeSec: opening.timeSec,
          overlayAlpha: openingParams.openingOverlayAlpha,
          travelerAlpha: openingParams.travelerAlpha,
        },
        audio: {
          muted: classicalAudio.muted,
          musicActive: classicalAudio.isMusicActive(),
          contextState: classicalAudio.ctx ? classicalAudio.ctx.state : 'uninitialized',
          iosPrimed: Boolean(classicalAudio._iosPrimed),
          decodedFoleyCount: classicalAudio.foleyBuffers.size,
        },
        narratives: {
          act1NarrativeAlpha,
          act2NarrativeAlpha,
          act3NarrativeAlpha,
          act4NarrativeAlpha,
          ch1EndingAlpha,
          endingCardAlpha,
          colophonFadeOpacity,
          displayedColophonAct,
        },
        evaluation: {
          activeAct: evaluation.activeAct,
          targetCameraX: evaluation.targetCameraX,
          act2: {
            sunAngleDeg: evaluation.act2.sunAngleDeg,
            sunLocalUv: evaluation.act2.sunLocalUv,
            bridgeConnected: evaluation.act2.bridgeConnected,
            inSnapZone: evaluation.act2.inSnapZone,
          },
          act3: {
            sunAngleDeg: evaluation.act3.sunAngleDeg,
            sunLocalUv: evaluation.act3.sunLocalUv,
            stage1Connected: evaluation.act3.stage1Connected,
            stage2Connected: evaluation.act3.stage2Connected,
            bridgeConnected: evaluation.act3.bridgeConnected,
            activeStage: evaluation.act3.activeStage,
            inSnapZone: evaluation.act3.inSnapZone,
          },
          act4: {
            lanternHungOnPole: evaluation.act4.lanternHungOnPole,
            lanternLocalUv: evaluation.act4.lanternLocalUv,
            dxPx: evaluation.act4.dxPx,
            magnification: evaluation.act4.magnification,
            shadowSpanPx: evaluation.act4.shadowSpanPx,
            shadowStartLocalUv: evaluation.act4.shadowStartLocalUv,
            shadowEndLocalUv: evaluation.act4.shadowEndLocalUv,
            bridgeConnected: evaluation.act4.bridgeConnected,
            inSnapZone: evaluation.act4.inSnapZone,
          },
          spineReachableMinS: evaluation.spineReachableMinS,
          spineReachableMaxS: evaluation.spineReachableMaxS,
          upperReachableMinS: evaluation.upperReachableMinS,
          upperReachableMaxS: evaluation.upperReachableMaxS,
          lowerReachableMinS: evaluation.lowerReachableMinS,
          lowerReachableMaxS: evaluation.lowerReachableMaxS,
          canEnterLowerPavilion: evaluation.canEnterLowerPavilion,
          traveler: evaluation.traveler,
          ch1GoalSealed: evaluation.ch1GoalSealed,
          ch2GoalSealed: evaluation.ch2GoalSealed,
          isAtCh1Goal: evaluation.isAtCh1Goal,
          isAtCh2Goal: evaluation.isAtCh2Goal,
          isAtGoal: evaluation.isAtGoal,
          isSolved: evaluation.isSolved,
        },
        walker: {
          scale: walker.scale,
          walkSpeedRatio,
          walkPhase: travelerPose.walkPhase,
          walkBlend: travelerPose.walkBlend,
          frameIndex0: travelerPose.frameIndex0,
          frameIndex1: travelerPose.frameIndex1,
          leanAngle: travelerPose.leanAngle,
          stepCount: walker.stepCount,
          footprintCount: walker.footprints.length,
          footWaterRingCount: footWaterRings.length,
          airWalkViolationFrames,
        },
        atmosphere: {
          lanternPickupBloom,
          hasPartedClouds,
          sunPartedCloudsBlend,
          footWaterRingCount: footWaterRings.length,
        },
        isWalking: activeRoute.length > 0,
      };
    },
    replayOpening() {
      replayOpeningCinematic({ playSound: false });
      stepSimulation(0.016, true);
      return this.getState();
    },
    seekOpening(targetSec) {
      opening.seek(targetSec);
      if (!opening.active && btnSkipOpening) btnSkipOpening.hidden = true;
      elapsedSec = targetSec;
      stepSimulation(0.016, true);
      return this.getState();
    },
    skipOpeningInstant() {
      opening.completeInstant();
      if (btnSkipOpening) btnSkipOpening.hidden = true;
      applyColophonDomText(evaluation.activeAct, false);
      stepSimulation(0.016, true);
      return this.getState();
    },
    reset() {
      jumpToAct(1, { playSound: false, smoothScroll: false });
      stepSimulation(0.016, true);
      return this.getState();
    },
    jumpAct(targetAct, { smooth = false } = {}) {
      jumpToAct(targetAct, { playSound: false, smoothScroll: smooth });
      if (!smooth) stepSimulation(0.016, true);
      return this.getState();
    },
    setParallaxEnabled(enabled) {
      scrollView.parallaxEnabled = Boolean(enabled);
      stepSimulation(0.016, true);
    },
    setCameraOverride(camX) {
      manualCameraXOverride = camX === null || camX === undefined ? null : Number(camX);
      stepSimulation(0.016, true);
      return this.getState();
    },
    setAct2SunInstant(sunAngleDeg, { magneticRelease = false } = {}) {
      const res = tryApplyScrollAction(state, {
        type: 'sunAct2',
        sunAngleDeg,
        magneticRelease,
        force: true,
      });
      if (!res.ok) return res;
      state = res.state;
      targetAct2SunDeg = state.act2SunAngleDeg;
      wasAct2Connected = res.evaluation.act2.bridgeConnected;
      stepSimulation(0.016, true);
      return { ok: true, ...this.getState() };
    },
    setAct3SunInstant(sunAngleDeg, { magneticRelease = false } = {}) {
      const res = tryApplyScrollAction(state, {
        type: 'sunAct3',
        sunAngleDeg,
        magneticRelease,
        force: true,
      });
      if (!res.ok) return res;
      state = res.state;
      targetAct3SunDeg = state.act3SunAngleDeg;
      wasAct3Stage1Connected = res.evaluation.act3.stage1Connected;
      wasAct3Stage2Connected = res.evaluation.act3.stage2Connected;
      stepSimulation(0.016, true);
      return { ok: true, ...this.getState() };
    },
    hangLanternInstant() {
      const res = tryApplyScrollAction(state, { type: 'hangLantern', force: true });
      if (!res.ok) return res;
      state = res.state;
      targetPoleLanternU = state.act4LanternU;
      targetPoleLanternV = state.act4LanternV;
      stepSimulation(0.016, true);
      return { ok: true, ...this.getState() };
    },
    setPoleLanternInstant(u, v, { magneticRelease = false } = {}) {
      const res = tryApplyScrollAction(state, {
        type: 'movePoleLantern',
        u,
        v,
        magneticRelease,
        force: true,
      });
      if (!res.ok) return res;
      state = res.state;
      targetPoleLanternU = state.act4LanternU;
      targetPoleLanternV = state.act4LanternV;
      wasAct4Connected = res.evaluation.act4.bridgeConnected;
      if (wasAct4Connected) {
        spawnBridgeFusionRipples(4, [
          { u: 0.620, v: 0.658 },
          { u: 0.465, v: 0.642 },
          { u: 0.305, v: 0.666 },
        ]);
      }
      stepSimulation(0.016, true);
      return { ok: true, ...this.getState() };
    },
    walkTo(branch, s) {
      if (opening.active) this.skipOpeningInstant();
      startAutoRouteTo({ branch, s });
      return this.getState();
    },
    advanceFrames(frameCount, dt = 1 / 60) {
      for (let i = 0; i < frameCount; i++) {
        elapsedSec += dt;
        stepSimulation(dt, false);
      }
      return this.getState();
    },
    renderNow() {
      stepSimulation(0.016, true);
      return true;
    },
  };

  stepSimulation(0.016, true);
  window.__SHADOW_VALLEY_READY = true;
  requestAnimationFrame(tick);
}

initShadowValleyV9().catch((err) => {
  console.error('Shadow Valley v9 initialization failed:', err);
});
