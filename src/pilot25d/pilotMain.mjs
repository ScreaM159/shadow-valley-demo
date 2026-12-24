// Night Crossing 2.5D Indie-Game Quality Pilot — Entry Controller, Touch/Mouse UX, Audio & Headless API
// (`src/pilot25d/pilotMain.mjs` — `影谷_25D质感样板_夜渡.html`)

import { clamp } from '../logic/ik2d.mjs';
import { SCROLL_CONFIG } from '../logic/scroll2d.mjs';
import {
  WALK8_BASE_SPEED_PX,
  TravelerWalk8Controller,
} from '../client/inkTraveler2d.mjs';
import {
  REQUIRED_FOLEY_WAV_FILES,
  classicalAudio,
} from '../client/classicalAudio.mjs';
import {
  PILOT_CONFIG,
  PILOT_PATH,
  createInitialPilotState,
  evaluatePilotState,
  samplePilotPathAtS,
  clampTargetSForBridgeSafety,
  canDragPoleLantern,
  applyPoleLanternDrag,
  findNearestWalkSAtWorldPoint,
  computeIdealPilotCameraX,
  CinematicSpringCamera,
} from './pilotLogic.mjs';
import { loadPilot25DAssets } from './layerExtractor.mjs';
import { PilotWebGL2Renderer } from './webgl2Renderer.mjs';
import { TravelerInkRig60FPS } from './inkRig60fps.mjs';

async function bootPilot25D() {
  const container = document.getElementById('canvas-container');
  const colophonWrap = document.getElementById('ink-colophon-poem');
  const colophonLinesEl = document.getElementById('colophon-lines');
  const colophonEndingSeal = document.getElementById('colophon-ending-seal');
  const sealMenuBtn = document.getElementById('btn-cinnabar-seal');
  const sealMenuCanvas = document.getElementById('seal-menu-canvas');
  const sealPopover = document.getElementById('seal-xuan-popover');
  const btnToggleAudio = document.getElementById('btn-toggle-audio');
  const btnResetStage = document.getElementById('btn-reset-stage');
  const btnToggleTraveler = document.getElementById('btn-toggle-traveler');
  const labelToggleTraveler = document.getElementById('label-toggle-traveler');
  const btnToggle25D = document.getElementById('btn-toggle-25d');
  const labelToggle25D = document.getElementById('label-toggle-25d');
  const btnPortraitTip = document.getElementById('btn-portrait-tip');
  const srStatus = document.getElementById('sr-status');

  const assets = await loadPilot25DAssets();
  const renderer = new PilotWebGL2Renderer(container, assets);

  // Paint Cinnabar Seals onto minimal top-right seal menu & ending colophon stamp
  if (sealMenuCanvas) {
    const sCtx = sealMenuCanvas.getContext('2d');
    sCtx.clearRect(0, 0, 64, 64);
    sCtx.drawImage(assets.sealMenuCanvas, 0, 0, 64, 64);
  }
  if (colophonEndingSeal) {
    const eCtx = colophonEndingSeal.getContext('2d');
    eCtx.clearRect(0, 0, 64, 64);
    eCtx.drawImage(assets.sealStampedCanvas, 0, 0, 64, 64);
  }

  let state = createInitialPilotState();
  let evaluation = evaluatePilotState(state);
  let mode25d = true;
  let traveler60fps = true;

  function makePathGroundSampler(currentS, ferryNow, curPos) {
    const pMinus = samplePilotPathAtS(currentS - 3.5, ferryNow);
    const pPlus = samplePilotPathAtS(currentS + 3.5, ferryNow);
    const spanX = pPlus.x - pMinus.x;
    const dsPerWorldDx = Math.abs(spanX) > 0.75 ? 7.0 / spanX : null;
    return (worldDx) => {
      if (dsPerWorldDx !== null) {
        const candS = clampTargetSForBridgeSafety(
          currentS,
          clamp(currentS + worldDx * dsPerWorldDx, 0, PILOT_PATH.lengthPx),
          ferryNow.bridgeConnected
        );
        return samplePilotPathAtS(candS, ferryNow);
      }
      return {
        x: curPos.x + worldDx,
        y: curPos.y + worldDx * Math.tan(curPos.slopeAngle || 0),
      };
    };
  }

  const legacyWalker = new TravelerWalk8Controller();
  const rig60 = new TravelerInkRig60FPS();

  let latestLegacyPose = legacyWalker.placeAt(
    { x: evaluation.traveler.x, y: evaluation.traveler.y },
    -1,
    null,
    evaluation.traveler.scale
  );
  let latestRig60Pose = rig60.placeAt(
    { x: evaluation.traveler.x, y: evaluation.traveler.y, s: state.s },
    -1,
    makePathGroundSampler(state.s, evaluation.ferry, evaluation.traveler),
    evaluation.traveler.scale,
    evaluation.traveler.hasLantern
  );
  let latestPose = latestRig60Pose;

  const camera = new CinematicSpringCamera(
    computeIdealPilotCameraX(evaluation.traveler.x, state.lanternHungOnPole)
  );
  let cameraState = camera.update(
    computeIdealPilotCameraX(evaluation.traveler.x, state.lanternHungOnPole),
    0.016,
    0,
    { mode25d }
  );

  let targetWalkS = null;
  let pendingAutoHang = false;
  let activeDragPointerId = null;
  let isDraggingLantern = false;
  let dragGrabOffsetU = 0;
  let dragGrabOffsetV = 0;
  let wasSnappedOnDrag = false;
  let poleHover = 0;
  let hoverKind = null;

  // Touch long-press continuous walk (`>= 0.22s`) & keyboard walk
  let holdPointerId = null;
  let holdTimerSec = 0;
  let holdDirS = 0; // +1 westward (increasing s), -1 eastward (decreasing s)
  const keysDown = new Set();

  let timeSec = 0;
  let walkSpeedRatio = 0;
  let lastMoveDirS = 0;
  let sealProgress = 1.0;
  let footRipples = [];
  let airWalkViolationFrames = 0;
  let currentPoemKey = evaluation.poemKey;
  let poemSwapTimer = null;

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
    poemSwapTimer = setTimeout(applyDom, 240);
  }
  syncColophonPoem(evaluation, true);

  function syncMode25DButton() {
    if (!btnToggle25D || !labelToggle25D) return;
    btnToggle25D.dataset.mode = mode25d ? '25d' : '2d';
    btnToggle25D.setAttribute('aria-pressed', mode25d ? 'true' : 'false');
    labelToggle25D.textContent = mode25d ? '真 2.5D · 画境' : '原 2D · 扁平对照';
  }
  syncMode25DButton();

  function syncTravelerModeButton() {
    if (!btnToggleTraveler || !labelToggleTraveler) return;
    btnToggleTraveler.dataset.rig = traveler60fps ? 'rig60' : 'legacy6';
    btnToggleTraveler.setAttribute('aria-pressed', traveler60fps ? 'true' : 'false');
    labelToggleTraveler.textContent = traveler60fps ? '60fps 柔性旅人' : '旧 6 帧对照';
  }
  syncTravelerModeButton();

  function unlockAudioOnFirstGesture() {
    classicalAudio.ensureContext({ startMusicIfEnabled: true });
    syncAudioLabel();
  }

  function syncAudioLabel() {
    if (!btnToggleAudio) return;
    const playing = classicalAudio.isMusicActive();
    btnToggleAudio.textContent = playing ? '琴箫：奏' : '琴箫：寂';
  }

  function closeSealPopover() {
    if (!sealPopover || !sealMenuBtn) return;
    sealPopover.hidden = true;
    sealMenuBtn.setAttribute('aria-expanded', 'false');
  }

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

  function resetPilotStage() {
    state = createInitialPilotState();
    evaluation = evaluatePilotState(state);
    targetWalkS = null;
    walkSpeedRatio = 0;
    lastMoveDirS = 0;
    pendingAutoHang = false;
    isDraggingLantern = false;
    activeDragPointerId = null;
    sealProgress = 1.0;
    footRipples = [];
    latestLegacyPose = legacyWalker.placeAt(
      { x: evaluation.traveler.x, y: evaluation.traveler.y },
      -1,
      null,
      evaluation.traveler.scale
    );
    latestRig60Pose = rig60.placeAt(
      { x: evaluation.traveler.x, y: evaluation.traveler.y, s: state.s },
      -1,
      makePathGroundSampler(state.s, evaluation.ferry, evaluation.traveler),
      evaluation.traveler.scale,
      evaluation.traveler.hasLantern
    );
    latestPose = traveler60fps ? latestRig60Pose : latestLegacyPose;
    camera.snapTo(computeIdealPilotCameraX(evaluation.traveler.x, false));
    syncColophonPoem(evaluation, true);
    closeSealPopover();
    announce('已重展《夜渡·寒江孤亭》样板画卷');
  }

  if (btnResetStage) {
    btnResetStage.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      resetPilotStage();
    });
  }

  function setTraveler60FPS(enabled) {
    traveler60fps = Boolean(enabled);
    latestPose = traveler60fps ? latestRig60Pose : latestLegacyPose;
    syncTravelerModeButton();
    renderCurrentFrame();
    return traveler60fps;
  }

  if (btnToggleTraveler) {
    btnToggleTraveler.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      setTraveler60FPS(!traveler60fps);
      announce(traveler60fps ? '已切换至 60fps 柔性水墨旅人模式' : '已切换至旧 6 帧硬切对照模式');
    });
  }

  function setMode25D(enabled) {
    mode25d = Boolean(enabled);
    syncMode25DButton();
    renderCurrentFrame();
    return mode25d;
  }

  if (btnToggle25D) {
    btnToggle25D.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudioOnFirstGesture();
      setMode25D(!mode25d);
      announce(mode25d ? '已切换至真 2.5D 独立游戏质感模式' : '已切换至原 2D 扁平对照模式');
    });
  }

  if (btnPortraitTip) {
    if (window.__safeStorage && window.__safeStorage.get('pilot25d_hide_orient_tip') === '1') {
      btnPortraitTip.hidden = true;
    }
    btnPortraitTip.addEventListener('click', (e) => {
      e.stopPropagation();
      btnPortraitTip.hidden = true;
      if (window.__safeStorage) window.__safeStorage.set('pilot25d_hide_orient_tip', '1');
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

  // Hit-test Bamboo Suspension Pole Hook / Hanging Cinnabar Palace Lantern (`>= 62 CSS px` diameter on touch!)
  function hitTestLanternOrPole(worldX, worldY, cssPerWorldPx = 1.0) {
    const minWorldHitR = Math.max(30, 32 / Math.max(0.25, cssPerWorldPx)); // >= 64 CSS px diameter!
    if (!state.lanternHungOnPole) {
      const hookX = SCROLL_CONFIG.act4LanternInitialUV.u * 1344;
      const hookY = SCROLL_CONFIG.act4LanternInitialUV.v * 756;
      const dHook = Math.hypot(worldX - hookX, worldY - hookY);
      const dPoleBase = Math.hypot(worldX - PILOT_CONFIG.poleStandX, worldY - (PILOT_CONFIG.poleStandY - 42));
      if (dHook <= minWorldHitR * 1.25 || dPoleBase <= minWorldHitR * 1.15) {
        return 'bambooHook';
      }
      return null;
    }
    const lx = evaluation.ferry.lanternPx.x;
    const ly = evaluation.ferry.lanternPx.y + 4;
    if (Math.hypot(worldX - lx, worldY - ly) <= minWorldHitR * 1.2) {
      return 'poleLantern';
    }
    return null;
  }

  function tryHangLanternNow() {
    if (state.lanternHungOnPole) return true;
    evaluation = evaluatePilotState(state);
    if (evaluation.canHangNow) {
      state = {
        ...state,
        lanternHungOnPole: true,
        hasLantern: false,
        lanternU: SCROLL_CONFIG.act4LanternInitialUV.u,
        lanternV: SCROLL_CONFIG.act4LanternInitialUV.v,
      };
      pendingAutoHang = false;
      evaluation = evaluatePilotState(state);
      classicalAudio.playLanternHang();
      syncColophonPoem(evaluation);
      announce('朱砂宫灯已悬上竹挑架，向前拖动宫灯逼近残石拱即可放大跨江巨影');
      return true;
    }
    return false;
  }

  // Pointer / Touch Interaction on the Painting Canvas
  const glCanvas = renderer.glCanvas;

  glCanvas.addEventListener('pointerdown', (e) => {
    unlockAudioOnFirstGesture();
    if (e.button !== undefined && e.button !== 0) return;

    const pt = renderer.clientToWorld(e.clientX, e.clientY, cameraState.effectiveCameraX);
    camera.setPointerNdc(pt.ndcX, pt.ndcY);
    if (!pt.inBounds) return;

    const hit = hitTestLanternOrPole(pt.worldX, pt.worldY, pt.cssPerWorldPx);
    if (hit === 'bambooHook') {
      if (!tryHangLanternNow()) {
        // Auto-walk down the East Bank bluestone stairs to the Bamboo Pole and hang automatically on arrival!
        pendingAutoHang = true;
        targetWalkS = PILOT_PATH.landmarks.poleStand;
      }
      return;
    }

    if (hit === 'poleLantern') {
      const check = canDragPoleLantern(state);
      if (!check.allowed) {
        classicalAudio.playBlocked();
        announce('旅人正立于江心墨影拱背之上，此时不可抽动孤灯');
        return;
      }
      isDraggingLantern = true;
      activeDragPointerId = e.pointerId;
      dragGrabOffsetU = state.lanternU - pt.worldX / 1344;
      dragGrabOffsetV = state.lanternV - pt.worldY / 756;
      wasSnappedOnDrag = evaluation.ferry.bridgeConnected;
      targetWalkS = null;
      try {
        glCanvas.setPointerCapture(e.pointerId);
      } catch {}
      container.className = 'cursor-grabbing';
      return;
    }

    // Tap-to-walk + start long-press timer (`>= 0.22s` continuous walk)
    pendingAutoHang = false;
    const rawS = findNearestWalkSAtWorldPoint(pt.worldX, pt.worldY, evaluation.ferry);
    const safeS = clampTargetSForBridgeSafety(state.s, rawS, evaluation.ferry.bridgeConnected);
    if (Math.abs(rawS - safeS) > 12 && !evaluation.ferry.bridgeConnected && rawS > PILOT_PATH.landmarks.eastBrink) {
      // Walk up to the East Brink & play subtle reminder if river shadow isn't connected yet
      if (Math.abs(state.s - PILOT_PATH.landmarks.eastBrink) < 10) {
        classicalAudio.playBlocked();
      }
    }
    targetWalkS = safeS;

    holdPointerId = e.pointerId;
    holdTimerSec = 0;
    // Clicking left of traveler walks westward (`+s` toward river/pavilion); right of traveler walks eastward (`-s`)
    holdDirS = pt.worldX < evaluation.traveler.x - 14 ? 1 : pt.worldX > evaluation.traveler.x + 14 ? -1 : 0;
  });

  glCanvas.addEventListener('pointermove', (e) => {
    const pt = renderer.clientToWorld(e.clientX, e.clientY, cameraState.effectiveCameraX);
    camera.setPointerNdc(pt.ndcX, pt.ndcY);

    if (isDraggingLantern && e.pointerId === activeDragPointerId) {
      const rawU = pt.worldX / 1344 + dragGrabOffsetU;
      const rawV = pt.worldY / 756 + dragGrabOffsetV;
      const res = applyPoleLanternDrag(state, rawU, rawV, { release: false });
      if (res.ok) {
        state = res.state;
        evaluation = evaluatePilotState(state);
        if (res.snapped && !wasSnappedOnDrag) {
          wasSnappedOnDrag = true;
          classicalAudio.playMagneticSnap(2);
        } else if (!res.snapped) {
          wasSnappedOnDrag = false;
        }
        syncColophonPoem(evaluation);
      }
      return;
    }

    const hit = hitTestLanternOrPole(pt.worldX, pt.worldY, pt.cssPerWorldPx);
    hoverKind = hit;
    if (hit === 'poleLantern' || hit === 'bambooHook') {
      container.className = 'cursor-grab';
    } else if (pt.inBounds) {
      container.className = 'cursor-walk';
    } else {
      container.className = '';
    }
  });

  const endPointerInteraction = (e) => {
    if (isDraggingLantern && e.pointerId === activeDragPointerId) {
      const res = applyPoleLanternDrag(state, state.lanternU, state.lanternV, { release: true });
      if (res.ok) {
        const prevConn = evaluation.ferry.bridgeConnected;
        state = res.state;
        evaluation = evaluatePilotState(state);
        if (evaluation.ferry.bridgeConnected && !prevConn) {
          classicalAudio.playMagneticSnap(2);
        }
        syncColophonPoem(evaluation);
      }
      isDraggingLantern = false;
      activeDragPointerId = null;
      try {
        glCanvas.releasePointerCapture(e.pointerId);
      } catch {}
      container.className = hoverKind ? 'cursor-grab' : '';
    }
    if (e.pointerId === holdPointerId) {
      holdPointerId = null;
      holdTimerSec = 0;
      holdDirS = 0;
    }
  };

  glCanvas.addEventListener('pointerup', endPointerInteraction);
  glCanvas.addEventListener('pointercancel', endPointerInteraction);

  // Keyboard support (ArrowLeft/A, ArrowRight/D, Space/E hang lantern, V toggle 2D/2.5D, Escape close menu)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSealPopover();
      return;
    }
    unlockAudioOnFirstGesture();
    if (e.key === 'v' || e.key === 'V') {
      setMode25D(!mode25d);
      return;
    }
    if (e.key === 't' || e.key === 'T') {
      setTraveler60FPS(!traveler60fps);
      return;
    }
    if (e.key === ' ' || e.key === 'e' || e.key === 'E') {
      if (!state.lanternHungOnPole) {
        if (!tryHangLanternNow()) {
          pendingAutoHang = true;
          targetWalkS = PILOT_PATH.landmarks.poleStand;
        }
      }
      return;
    }
    if (['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D'].includes(e.key)) {
      keysDown.add(e.key);
      targetWalkS = null;
    }
  });

  window.addEventListener('keyup', (e) => {
    keysDown.delete(e.key);
  });

  window.addEventListener('resize', () => {
    renderer.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderCurrentFrame();
  });

  function renderCurrentFrame() {
    renderer.renderFrame({
      evaluation,
      cameraState,
      travelerPose: latestPose,
      traveler60fps,
      rig60,
      mode25d,
      poleHover,
      activeDrag: isDraggingLantern,
      sealProgress,
      footRipples,
      timeSec,
    });
  }

  renderCurrentFrame();

  // Animation loop
  let lastRafTs = null;
  let manualSteppingActive = false;
  function onRaf(ts) {
    if (!manualSteppingActive) {
      const dt = lastRafTs === null ? 1 / 60 : Math.min(0.05, (ts - lastRafTs) / 1000);
      lastRafTs = ts;
      latestPose = advanceOneFrameInternal(dt);
      renderCurrentFrame();
    }
    requestAnimationFrame(onRaf);
  }

  function advanceOneFrameInternal(dt) {
    const prevX = evaluation.traveler.x;
    const prevY = evaluation.traveler.y;
    stepSimulationHeaderOnly(dt);
    const curPos = evaluation.traveler;
    const dx = curPos.x - prevX;
    const dy = curPos.y - prevY;
    const dsMoved = Math.hypot(dx, dy);
    const isStepping = dsMoved > 1e-4;
    const activeFacing = Math.abs(dx) > 0.015 ? (dx >= 0 ? 1 : -1) : rig60.facing;

    // Keep BOTH controllers updated cleanly so toggling `60fps 柔性旅人 / 旧 6 帧对照` mid-walk is 0ms & glitch-free!
    latestLegacyPose = legacyWalker.update(dt, {
      bodyPos: { x: curPos.x, y: curPos.y },
      scale: curPos.scale,
      isMoving: isStepping,
      facing: activeFacing,
      timeSec,
    });

    latestRig60Pose = rig60.update(dt, {
      bodyPos: { x: curPos.x, y: curPos.y, s: state.s },
      scale: curPos.scale,
      groundSlope: curPos.slopeAngle || 0,
      isMoving: isStepping,
      facing: activeFacing,
      hasLantern: curPos.hasLantern,
      sampleWorldAheadPxFn: makePathGroundSampler(state.s, evaluation.ferry, curPos),
      timeSec,
    });

    const pose = traveler60fps ? latestRig60Pose : latestLegacyPose;
    if (pose.justStepped) {
      classicalAudio.playFootstep(curPos.surface, pose.stepCount);
      footRipples.push({
        x: pose.pinnedStanceFootWorldX,
        y: curPos.y,
        age: 0,
        maxAge: curPos.onRiverBridge ? 0.72 : 0.48,
      });
    }
    return pose;
  }

  function stepSimulationHeaderOnly(rawDt) {
    const dt = clamp(rawDt, 0.001, 0.05);
    timeSec += dt;
    evaluation = evaluatePilotState(state);

    if (evaluation.traveler.onRiverBridge && !evaluation.ferry.bridgeConnected) {
      airWalkViolationFrames += 1;
      state = { ...state, s: PILOT_PATH.landmarks.eastBrink };
      evaluation = evaluatePilotState(state);
    }

    let moveDirS = 0;
    const leftKey = keysDown.has('ArrowLeft') || keysDown.has('a') || keysDown.has('A');
    const rightKey = keysDown.has('ArrowRight') || keysDown.has('d') || keysDown.has('D');
    if (leftKey && !rightKey) moveDirS = 1;
    else if (rightKey && !leftKey) moveDirS = -1;

    if (holdPointerId !== null && !isDraggingLantern && holdDirS !== 0) {
      holdTimerSec += dt;
      if (holdTimerSec >= 0.22) {
        moveDirS = holdDirS;
        targetWalkS = null;
      }
    }

    const maxSpeedPxPerSec = WALK8_BASE_SPEED_PX * evaluation.traveler.scale * 1.12;
    let nextS = state.s;
    let stillWalking = false;

    if (moveDirS !== 0) {
      // Smooth 0.13s acceleration ramp into strictly constant 100% cruising speed (zero per-step stutter!)
      walkSpeedRatio = Math.min(1.0, walkSpeedRatio + dt / 0.13);
      lastMoveDirS = moveDirS;
      const candS = state.s + moveDirS * maxSpeedPxPerSec * walkSpeedRatio * dt;
      nextS = clampTargetSForBridgeSafety(state.s, candS, evaluation.ferry.bridgeConnected);
      stillWalking = Math.abs(nextS - state.s) > 1e-4;
      if (!stillWalking) walkSpeedRatio = 0;
    } else if (targetWalkS !== null) {
      const safeGoalS = clampTargetSForBridgeSafety(state.s, targetWalkS, evaluation.ferry.bridgeConnected);
      const diff = safeGoalS - state.s;
      const absDiff = Math.abs(diff);
      if (absDiff <= 0.42) {
        nextS = safeGoalS;
        targetWalkS = null;
        walkSpeedRatio = 0;
        stillWalking = false;
      } else {
        // Smooth start ramp (0.13s) + constant cruising speed + gentle arrival ease over final 10.5px!
        const arrivalCap = absDiff < 10.5 ? clamp(0.24 + 0.76 * (absDiff / 10.5), 0.24, 1.0) : 1.0;
        if (walkSpeedRatio < arrivalCap) {
          walkSpeedRatio = Math.min(arrivalCap, walkSpeedRatio + dt / 0.13);
        } else {
          walkSpeedRatio = Math.max(arrivalCap, walkSpeedRatio - dt / 0.15);
        }
        lastMoveDirS = Math.sign(diff);
        const step = lastMoveDirS * Math.min(absDiff, maxSpeedPxPerSec * walkSpeedRatio * dt);
        nextS = state.s + step;
        stillWalking = Math.abs(step) > 1e-4;
      }
    } else if (walkSpeedRatio > 0.005 && lastMoveDirS !== 0) {
      // Smooth 0.13s coast-down when releasing manual key/hold walk
      walkSpeedRatio = Math.max(0, walkSpeedRatio - dt / 0.13);
      if (walkSpeedRatio > 0.01) {
        const candS = state.s + lastMoveDirS * maxSpeedPxPerSec * walkSpeedRatio * dt;
        nextS = clampTargetSForBridgeSafety(state.s, candS, evaluation.ferry.bridgeConnected);
        stillWalking = Math.abs(nextS - state.s) > 1e-4;
      }
    }

    if (nextS !== state.s) {
      state = { ...state, s: nextS };
      evaluation = evaluatePilotState(state);
    }

    if (pendingAutoHang && !state.lanternHungOnPole && evaluation.canHangNow && Math.abs(evaluation.traveler.x - PILOT_CONFIG.poleStandX) <= 12) {
      tryHangLanternNow();
    }

    if (!state.goalSealed && evaluation.isAtGoal && !stillWalking) {
      state = { ...state, goalSealed: true };
      sealProgress = 0.0;
      evaluation = evaluatePilotState(state);
      classicalAudio.playVictory();
      syncColophonPoem(evaluation);
      announce('已步入西岸寒江孤亭前柱之后，落下朱砂【灯】印，夜渡礼成！');
    }

    if (state.goalSealed && sealProgress < 1.0) {
      sealProgress = Math.min(1.0, sealProgress + dt * 1.15);
    }

    for (let i = footRipples.length - 1; i >= 0; i--) {
      footRipples[i].age += dt;
      if (footRipples[i].age >= footRipples[i].maxAge) footRipples.splice(i, 1);
    }

    const wantHover = hoverKind === 'poleLantern' || hoverKind === 'bambooHook' || isDraggingLantern ? 1 : 0;
    poleHover += (wantHover - poleHover) * Math.min(1, dt * 10);

    const idealCamX = computeIdealPilotCameraX(evaluation.traveler.x, state.lanternHungOnPole);
    cameraState = camera.update(idealCamX, dt, timeSec, { mode25d });
  }

  // Expose full deterministic verification & inspection API on `window.__pilot25d`
  window.__pilot25d = Object.freeze({
    PILOT_CONFIG,
    PILOT_PATH,
    REQUIRED_FOLEY_WAV_COUNT: REQUIRED_FOLEY_WAV_FILES.length,

    getState() {
      return {
        mode25d,
        traveler60fps,
        walkSpeedRatio: Number(walkSpeedRatio.toFixed(4)),
        state: { ...state },
        evaluation: {
          isSolved: evaluation.isSolved,
          isAtGoal: evaluation.isAtGoal,
          canHangNow: evaluation.canHangNow,
          poemKey: evaluation.poemKey,
          poemLines: evaluation.poemLines,
          traveler: { ...evaluation.traveler },
          ferry: {
            lanternHungOnPole: evaluation.ferry.lanternHungOnPole,
            lanternLocalUv: { ...evaluation.ferry.lanternLocalUv },
            lanternPx: { ...evaluation.ferry.lanternPx },
            magnification: evaluation.ferry.magnification,
            shadowSpanPx: evaluation.ferry.shadowSpanPx,
            bridgeConnected: evaluation.ferry.bridgeConnected,
          },
        },
        camera: { ...cameraState },
        pose: { ...latestPose },
        isWalking: Boolean(targetWalkS !== null || latestPose.isMoving),
        airWalkViolationFrames,
        viewportRect: { ...renderer.viewportRect },
        audio: {
          ctxState: classicalAudio.ctx ? classicalAudio.ctx.state : 'uninitialized',
          muted: classicalAudio.muted,
          musicActive: classicalAudio.isMusicActive(),
          decodedFoleyCount: classicalAudio.foleyBuffers.size,
        },
        webgl: renderer.getDiagnostics(),
        occlusion: renderer.measureTravelerOcclusionByZ5(evaluation, latestPose, {
          traveler60fps,
          rig60,
        }),
      };
    },

    setMode25D(enabled) {
      return setMode25D(enabled);
    },

    setTraveler60FPS(enabled) {
      return setTraveler60FPS(enabled);
    },

    getRig60VertexSnapshot() {
      const n = rig60.vertexCount;
      const out = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        out[i * 2] = rig60.vertexBufferData[i * 6];
        out[i * 2 + 1] = rig60.vertexBufferData[i * 6 + 1];
      }
      return Array.from(out);
    },

    walkToS(s) {
      pendingAutoHang = false;
      targetWalkS = clampTargetSForBridgeSafety(state.s, s, evaluation.ferry.bridgeConnected);
      return targetWalkS;
    },

    walkToLandmark(tag) {
      const s = PILOT_PATH.landmarks[tag];
      if (!Number.isFinite(s)) throw new Error(`Unknown PILOT_PATH landmark: ${tag}`);
      return this.walkToS(s);
    },

    teleportToS(s) {
      targetWalkS = null;
      walkSpeedRatio = 0;
      state = { ...state, s: clamp(s, 0, PILOT_PATH.lengthPx) };
      evaluation = evaluatePilotState(state);
      latestLegacyPose = legacyWalker.placeAt(
        { x: evaluation.traveler.x, y: evaluation.traveler.y },
        rig60.facing,
        null,
        evaluation.traveler.scale
      );
      latestRig60Pose = rig60.placeAt(
        { x: evaluation.traveler.x, y: evaluation.traveler.y, s: state.s },
        rig60.facing,
        makePathGroundSampler(state.s, evaluation.ferry, evaluation.traveler),
        evaluation.traveler.scale,
        evaluation.traveler.hasLantern
      );
      latestPose = traveler60fps ? latestRig60Pose : latestLegacyPose;
      camera.snapTo(computeIdealPilotCameraX(evaluation.traveler.x, state.lanternHungOnPole));
      cameraState = camera.update(camera.x, 0.016, timeSec, { mode25d });
      syncColophonPoem(evaluation, true);
      renderCurrentFrame();
      return this.getState();
    },

    hangLanternInstant() {
      if (Math.abs(evaluation.traveler.x - PILOT_CONFIG.poleStandX) > PILOT_CONFIG.poleHangMaxDistPx) {
        this.teleportToS(PILOT_PATH.landmarks.poleStand);
      }
      const ok = tryHangLanternNow();
      if (ok) {
        rig60.lanternCarryBlend = 0.0;
        latestRig60Pose = rig60.update(1 / 60, {
          bodyPos: { x: evaluation.traveler.x, y: evaluation.traveler.y, s: state.s },
          scale: evaluation.traveler.scale,
          groundSlope: evaluation.traveler.slopeAngle || 0,
          isMoving: false,
          facing: rig60.facing,
          hasLantern: false,
          sampleWorldAheadPxFn: makePathGroundSampler(state.s, evaluation.ferry, evaluation.traveler),
          timeSec,
        });
        if (traveler60fps) latestPose = latestRig60Pose;
      }
      syncColophonPoem(evaluation, true);
      renderCurrentFrame();
      return { ok, state: this.getState() };
    },

    setPoleLanternInstant(u, v, { magneticRelease = false } = {}) {
      const res = applyPoleLanternDrag(state, u, v, { release: magneticRelease });
      if (res.ok) {
        state = res.state;
        evaluation = evaluatePilotState(state);
        syncColophonPoem(evaluation, true);
        renderCurrentFrame();
      }
      return { ...res, state: this.getState() };
    },

    setCameraOverride(xOrNull) {
      camera.setOverride(xOrNull);
      cameraState = camera.update(
        computeIdealPilotCameraX(evaluation.traveler.x, state.lanternHungOnPole),
        0.016,
        timeSec,
        { mode25d }
      );
      renderCurrentFrame();
      return this.getState();
    },

    advanceFrames(count = 1, dt = 1 / 60) {
      manualSteppingActive = true;
      const n = Math.max(1, Math.round(count));
      for (let i = 0; i < n; i++) {
        latestPose = advanceOneFrameInternal(dt);
      }
      syncColophonPoem(evaluation, true);
      renderCurrentFrame();
      manualSteppingActive = false;
      return this.getState();
    },

    sampleScreenRect(x, y, w, h) {
      return renderer.sampleScreenRectStats(x, y, w, h);
    },

    sampleScreenHarmony(x, y, w, h) {
      return renderer.sampleScreenRectHarmonyStats(x, y, w, h);
    },

    worldToClient(wx, wy) {
      return renderer.worldToClient(wx, wy, cameraState.effectiveCameraX);
    },
  });

  window.__PILOT_25D_READY = true;
  requestAnimationFrame(onRaf);
}

bootPilot25D().catch((err) => {
  console.error('Failed to boot Shadow Valley 2.5D Pilot:', err);
});
