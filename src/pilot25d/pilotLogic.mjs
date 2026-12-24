// Night Crossing 2.5D Indie-Game Quality Pilot — Optical, Path, Camera & Safety Logic (`src/pilot25d/pilotLogic.mjs`)
// Standalone module for `影谷_25D质感样板_夜渡.html` — zero modifications to v10.1 core modules.

import { clamp, smoothstep } from '../logic/ik2d.mjs';
import {
  SCROLL_CONFIG,
  computeMagneticPoleLanternUv,
  computePointLightFerryProjection,
} from '../logic/scroll2d.mjs';

export const PILOT_CONFIG = Object.freeze({
  stageWidth: 1920,
  stageHeight: 756,
  viewWidth: 1344,
  viewHeight: 756,
  maxCameraX: 1920 - 1344, // 576px full horizontal parallax travel!

  // 6+1 Z-Axis Depth Layer Parallax Multipliers (Design Spec Section II)
  parallax: Object.freeze({
    z0FarSky: 0.15,
    z1MidMistyShore: 0.42,
    z2WaterNear: 1.00,
    z2WaterFar: 0.85,
    z3StageBack: 1.00,
    z4Traveler: 1.00,
    z5StageFrontOccluder: 1.00,
    z6NearLensBokeh: 1.28,
  }),

  // Landmarks in 1920x756 stage coordinates (0..1344 aligns 1:1 with Act 4 `ch2_night_ferry_bg.jpg`)
  startX: 1478,
  startY: 486,
  poleStandX: 1046,
  poleStandY: 494,
  eastBrinkX: SCROLL_CONFIG.act4EastBrinkUV.u * 1344, // 838.656
  eastBrinkY: SCROLL_CONFIG.act4EastBrinkUV.v * 756,  // 495.936
  westBrinkX: SCROLL_CONFIG.act4WestBrinkUV.u * 1344, // 405.888
  westBrinkY: SCROLL_CONFIG.act4WestBrinkUV.v * 756,  // 503.496
  pavilionDoorX: 295,
  pavilionDoorY: 488,
  pavilionGoalX: 313,
  pavilionGoalY: 488,
  sealPedestalX: 337,
  sealPedestalY: 479,

  // Water mirror plane horizon
  waterlineY: 498,

  // 3D Point-Light Z elevation (in world px units above Z3/Z5 plane)
  carriedLanternZ: 68.0,
  poleLanternZ: 82.0,
  lightRadiusPx: 335.0,

  // Pole hang interaction distance along path arc-length or X
  poleHangMaxDistPx: 185,
  goalReachDistPx: 14,
});

// Continuous walkable path polyline from East Mountain Stone-Arch Saddle (`x=1585`) down through the
// Z5 foreground black rock cleft (`x=1246`), onto the East Bank Bamboo Pole Pier (`x=1046`), across the
// 3.07x Magnified River Stone-Arch Shadow (`x: 838.7 -> 405.9`), around to the Pavilion's painted 4-step
// front-left stairs (`x=272 -> 295`), and INTO the Isolated River Pavilion interior (`x=318, y=488`)
// directly behind the Z5 front-center wooden pillar (`x: 300..312`) and Z5 front balustrade (`y: 472..497`)!
export const PILOT_RAW_PATH_VERTICES = Object.freeze([
  Object.freeze({ x: 1585, y: 504, tag: 'eastArchCrest' }),
  Object.freeze({ x: 1538, y: 513 }),
  Object.freeze({ x: 1502, y: 506 }),
  Object.freeze({ x: 1478, y: 486, tag: 'start' }),
  Object.freeze({ x: 1446, y: 459 }),
  Object.freeze({ x: 1415, y: 447, tag: 'passSaddle' }),
  Object.freeze({ x: 1375, y: 482 }),
  Object.freeze({ x: 1330, y: 524, tag: 'eastSpireOccluder' }),
  Object.freeze({ x: 1288, y: 562 }),
  Object.freeze({ x: 1246, y: 590, tag: 'rockCleftSaddle' }),
  Object.freeze({ x: 1195, y: 576 }),
  Object.freeze({ x: 1150, y: 536 }),
  Object.freeze({ x: 1105, y: 496, tag: 'eastPierEntry' }),
  Object.freeze({ x: 1046, y: 494, tag: 'poleStand' }),
  Object.freeze({ x: 962, y: 495 }),
  Object.freeze({ x: 838.656, y: 495.936, tag: 'eastBrink' }),

  // River span (`s` between `eastBrink` and `westBrink` dynamically tracks `sampleBridgeYAtLocalU(x / 1344)`)
  Object.freeze({ x: 732, y: 468 }),
  Object.freeze({ x: 624, y: 435, tag: 'midRiverArch' }),
  Object.freeze({ x: 512, y: 456 }),
  Object.freeze({ x: 405.888, y: 503.496, tag: 'westBrink' }),

  // West Bank path curving to the painted 4-step Pavilion entrance stairs and INSIDE the Pavilion!
  Object.freeze({ x: 372, y: 513 }),
  Object.freeze({ x: 326, y: 515 }),
  Object.freeze({ x: 288, y: 510 }),
  Object.freeze({ x: 270, y: 505, tag: 'pavilionStairFoot' }),
  Object.freeze({ x: 283, y: 496 }),
  Object.freeze({ x: 295, y: 488, tag: 'pavilionDoorway' }),
  Object.freeze({ x: 306, y: 488, tag: 'behindFrontPillar' }),
  Object.freeze({ x: 313, y: 488, tag: 'pavilionGoal' }),
]);

function buildPilotPathTable(vertices) {
  const cumS = [0];
  let total = 0;
  const tagToS = {};
  if (vertices[0].tag) tagToS[vertices[0].tag] = 0;
  for (let i = 1; i < vertices.length; i++) {
    total += Math.hypot(vertices[i].x - vertices[i - 1].x, vertices[i].y - vertices[i - 1].y);
    cumS.push(total);
    if (vertices[i].tag) {
      tagToS[vertices[i].tag] = total;
    }
  }
  return Object.freeze({
    pts: vertices,
    cumS: Object.freeze(cumS),
    lengthPx: total,
    landmarks: Object.freeze(tagToS),
  });
}

export const PILOT_PATH = buildPilotPathTable(PILOT_RAW_PATH_VERTICES);

// Frameless Classical Painting Colophon Poems (`无底框古画题跋`, ultra-restrained Song lyric style)
export const PILOT_COLOPHON_POEMS = Object.freeze({
  beforeHang: Object.freeze([
    '寒江雾阔四百尺，提灯缓步下东矶。',
    '悬灯竹挑借近影，残拱亦可化长虹。',
  ]),
  afterHangFar: Object.freeze([
    '孤灯悬远影犹短，轻推朱砂近残拱。',
    '咫尺透视生巨影，一桥水墨跨寒江。',
  ]),
  bridgeConnected: Object.freeze([
    '近灯大影跨江合，水镜双影入画来。',
    '踏拱西渡登孤亭，隔柱落印夜渡成。',
  ]),
  sealedEnding: Object.freeze([
    '孤灯化拱渡寒江，入亭落印墨未央。',
    '《影谷长卷 · 夜渡》真 2.5D 画境样板礼成',
  ]),
});

export function createInitialPilotState() {
  return {
    s: PILOT_PATH.landmarks.start,
    hasLantern: true,
    lanternHungOnPole: false,
    lanternU: SCROLL_CONFIG.act4LanternInitialUV.u,
    lanternV: SCROLL_CONFIG.act4LanternInitialUV.v,
    goalSealed: false,
  };
}

/**
 * Sample exact `(x, y, slopeAngle, onRiverBridge, surface)` along `PILOT_PATH` at arc-length `s`.
 */
export function samplePilotPathAtS(sInput, ferryProj = null) {
  const s = clamp(sInput, 0, PILOT_PATH.lengthPx);
  const { pts, cumS } = PILOT_PATH;

  let segIdx = pts.length - 2;
  for (let i = 0; i < pts.length - 1; i++) {
    if (s <= cumS[i + 1] + 1e-6) {
      segIdx = i;
      break;
    }
  }

  const p0 = pts[segIdx];
  const p1 = pts[segIdx + 1];
  const segLen = Math.max(1e-6, cumS[segIdx + 1] - cumS[segIdx]);
  const t = clamp((s - cumS[segIdx]) / segLen, 0, 1);

  const x = p0.x + (p1.x - p0.x) * t;
  let y = p0.y + (p1.y - p0.y) * t;

  const sEast = PILOT_PATH.landmarks.eastBrink;
  const sWest = PILOT_PATH.landmarks.westBrink;
  const onRiverBridge = s > sEast + 0.5 && s < sWest - 0.5;

  if (onRiverBridge && ferryProj && typeof ferryProj.sampleBridgeYAtLocalU === 'function') {
    y = ferryProj.sampleBridgeYAtLocalU(x / 1344);
  }

  return {
    s,
    x,
    y,
    onRiverBridge,
    surface: onRiverBridge ? 'shadow' : 'stone',
  };
}

/**
 * Compute local ground tangent slope angle (`radians`, `∈ [-0.65, 0.65]`) so the real-time AO contact
 * shadow underfoot hugs steep bluestone stairs and the curved 3.07x stone-arch back with zero float!
 */
export function sampleGroundSlopeAtS(sInput, ferryProj = null) {
  const ds = 7.0;
  const a = samplePilotPathAtS(sInput - ds, ferryProj);
  const b = samplePilotPathAtS(sInput + ds, ferryProj);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) < 0.5) return 0;
  // Normalize tangent left-to-right so rotation is independent of walking direction
  const slope = dx >= 0 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  return clamp(slope, -0.62, 0.62);
}

/**
 * Depth perspective scale of the 70px water-ink traveler across the `1920 x 756` stage:
 *  - High pass saddle (`x≈1415..1585`): `~0.83..0.87`
 *  - Foreground black rock cleft (`x≈1246, y≈590`): `~0.94`
 *  - East Bank stone pier (`x≈840..1105`): `~0.88..0.91`
 *  - Crossing river arch (`x≈406..838`): gentle foreshortening `0.88 -> 0.78`
 *  - Entering West Isolated Pavilion (`x≈270..320, y≈488`): `~0.76` (53px tall, fitting naturally under pavilion eaves!)
 */
export function pilotDepthScaleAtPoint(x, y) {
  const uNorm = clamp(x / 1344, 0, 1.42);
  const vNorm = clamp(y / 756, 0, 1);
  const base = 0.68 + 0.16 * Math.min(1.05, uNorm) + 0.15 * (vNorm - 0.5);
  return clamp(base, 0.74, 0.96);
}

export function evaluatePilotState(state) {
  const ferry = computePointLightFerryProjection(
    { u: state.lanternU, v: state.lanternV },
    state.lanternHungOnPole,
    SCROLL_CONFIG
  );

  const pos = samplePilotPathAtS(state.s, ferry);
  const slopeAngle = sampleGroundSlopeAtS(state.s, ferry);
  const scale = pilotDepthScaleAtPoint(pos.x, pos.y);

  const distToPole = Math.abs(pos.x - PILOT_CONFIG.poleStandX);
  const canHangNow = Boolean(!state.lanternHungOnPole && state.hasLantern && distToPole <= PILOT_CONFIG.poleHangMaxDistPx);
  const distToGoal = Math.abs(state.s - PILOT_PATH.landmarks.pavilionGoal);
  const isAtGoal = distToGoal <= PILOT_CONFIG.goalReachDistPx;

  // Inside Pavilion Front-Occluder Zone (`x: 296..345, y <= 496` along final pavilion segment)
  const inPavilionInterior = state.s >= PILOT_PATH.landmarks.pavilionDoorway - 2;

  let poemKey = 'beforeHang';
  if (state.goalSealed) poemKey = 'sealedEnding';
  else if (ferry.bridgeConnected) poemKey = 'bridgeConnected';
  else if (state.lanternHungOnPole) poemKey = 'afterHangFar';

  return {
    ferry,
    traveler: {
      s: pos.s,
      x: pos.x,
      y: pos.y,
      scale,
      slopeAngle,
      hasLantern: Boolean(state.hasLantern && !state.lanternHungOnPole),
      onRiverBridge: pos.onRiverBridge,
      surface: pos.surface,
      inPavilionInterior,
    },
    canHangNow,
    isAtGoal,
    isSolved: Boolean(state.goalSealed),
    poemKey,
    poemLines: PILOT_COLOPHON_POEMS[poemKey],
  };
}

/**
 * Clamp requested target `s` so the traveler can NEVER step onto the unconnected Cold River!
 */
export function clampTargetSForBridgeSafety(currentS, requestedS, bridgeConnected) {
  const target = clamp(requestedS, 0, PILOT_PATH.lengthPx);
  if (bridgeConnected) return target;

  const sEast = PILOT_PATH.landmarks.eastBrink;
  const sWest = PILOT_PATH.landmarks.westBrink;

  // If currently on East Bank (`currentS <= sEast`), cannot walk past `sEast` onto open water
  if (currentS <= sEast + 0.5) {
    return Math.min(target, sEast);
  }
  // If currently on West Bank (`currentS >= sWest`), cannot walk back past `sWest` onto open water
  if (currentS >= sWest - 0.5) {
    return Math.max(target, sWest);
  }
  return currentS;
}

/**
 * Enforce strict bridge safety lock when player attempts to drag the hanging Bamboo-Pole Lantern.
 */
export function canDragPoleLantern(state) {
  if (!state.lanternHungOnPole) {
    return { allowed: false, reason: 'not_hung' };
  }
  const sEast = PILOT_PATH.landmarks.eastBrink;
  const sWest = PILOT_PATH.landmarks.westBrink;
  if (state.s > sEast + 0.5 && state.s < sWest - 0.5) {
    return { allowed: false, reason: 'on_shadow_bridge' };
  }
  return { allowed: true, reason: null };
}

export function applyPoleLanternDrag(state, rawU, rawV, { release = false } = {}) {
  const check = canDragPoleLantern(state);
  if (!check.allowed) {
    return { ok: false, reason: check.reason, state, snapped: false };
  }
  const mag = computeMagneticPoleLanternUv(rawU, rawV, { release }, SCROLL_CONFIG);
  const nextState = {
    ...state,
    lanternU: mag.u,
    lanternV: mag.v,
  };
  return {
    ok: true,
    state: nextState,
    snapped: mag.snapped,
    inSnapZone: mag.inSnapZone,
    magnetStrength: mag.magnetStrength,
  };
}

/**
 * Convert a 2D stage click `(worldX, worldY)` into the closest walkable path arc-length `s`.
 * Clicking anywhere on the Isolated River Pavilion roof/pillars (`x: 245..385, y: 368..506`) targets
 * `pavilionGoal` (`s = PILOT_PATH.lengthPx`) so entering the occluded pavilion interior feels effortless!
 */
export function findNearestWalkSAtWorldPoint(worldX, worldY, ferryProj = null) {
  if (worldX >= 244 && worldX <= 386 && worldY >= 368 && worldY <= 504) {
    return PILOT_PATH.landmarks.pavilionGoal;
  }

  let bestS = 0;
  let bestDistSq = Infinity;
  const stepS = 6.0;
  for (let s = 0; s <= PILOT_PATH.lengthPx; s += stepS) {
    const p = samplePilotPathAtS(s, ferryProj);
    const dx = worldX - p.x;
    const dy = (worldY - p.y) * 0.72;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestS = s;
    }
  }
  const tail = samplePilotPathAtS(PILOT_PATH.lengthPx, ferryProj);
  const tailDSq = (worldX - tail.x) ** 2 + ((worldY - tail.y) * 0.72) ** 2;
  if (tailDSq < bestDistSq) {
    bestS = PILOT_PATH.lengthPx;
  }
  return bestS;
}

/**
 * Compute ideal horizontal camera target `cameraX ∈ [0, 576]` framing the traveler with classical
 * Chinese handscroll lead-room (looking ahead across the misty river when on the East Bank).
 */
export function computeIdealPilotCameraX(travelerX, lanternHungOnPole = false) {
  // Lead westward gently so when standing at the Bamboo Pole (`x=1046`), both the East Bank pole
  // and the across-river West Bank Pavilion (`x=250..390`) sit harmoniously in frame (`cameraX ≈ 175`),
  // while starting at `x=1478` frames `[576..1920]` (`cameraX = 576`) and entering the Pavilion (`x=318`)
  // glides all the way to `cameraX = 0` (`ΔcameraX = 576px` full parallax sweep!).
  const leadBias = lanternHungOnPole ? -185 : -135;
  const rawCam = travelerX + leadBias - PILOT_CONFIG.viewWidth * 0.5;
  return clamp(rawCam, 0, PILOT_CONFIG.maxCameraX);
}

/**
 * Spring-damped cinematic camera controller (`平滑弹簧阻尼镜头 + 微视差呼吸`).
 */
export class CinematicSpringCamera {
  constructor(initialX = PILOT_CONFIG.maxCameraX) {
    this.x = initialX;
    this.vx = 0;
    this.pointerX = 0;
    this.pointerY = 0;
    this.smoothPointerX = 0;
    this.smoothPointerY = 0;
    this.overrideX = null;
  }

  setOverride(xOrNull) {
    this.overrideX = Number.isFinite(xOrNull) ? clamp(xOrNull, 0, PILOT_CONFIG.maxCameraX) : null;
    if (this.overrideX !== null) {
      this.x = this.overrideX;
      this.vx = 0;
    }
  }

  setPointerNdc(nx, ny) {
    this.pointerX = clamp(nx, -1, 1);
    this.pointerY = clamp(ny, -1, 1);
  }

  snapTo(targetX) {
    this.x = clamp(targetX, 0, PILOT_CONFIG.maxCameraX);
    this.vx = 0;
  }

  update(targetX, dt, timeSec = 0, { mode25d = true } = {}) {
    const clampedTarget = this.overrideX !== null ? this.overrideX : clamp(targetX, 0, PILOT_CONFIG.maxCameraX);
    const safeDt = clamp(dt, 0.001, 0.05);

    if (this.overrideX !== null) {
      this.x = this.overrideX;
      this.vx = 0;
    } else {
      // Critically-damped spring (`omega = 3.4 rad/s`) for silky, zero-overshoot filmic glide
      const omega = 3.4;
      const zeta = 1.04;
      const accel = omega * omega * (clampedTarget - this.x) - 2 * zeta * omega * this.vx;
      this.vx += accel * safeDt;
      this.x = clamp(this.x + this.vx * safeDt, 0, PILOT_CONFIG.maxCameraX);
    }

    const pRate = 1 - Math.exp(-safeDt * 4.2);
    this.smoothPointerX += (this.pointerX - this.smoothPointerX) * pRate;
    this.smoothPointerY += (this.pointerY - this.smoothPointerY) * pRate;

    // Restrained filmic breathing + subtle pointer micro-parallax (disabled in Flat 2D mode or when overridden)
    const allowMicro = mode25d && this.overrideX === null;
    const breathX = allowMicro ? Math.sin(timeSec * 0.48) * 3.2 + this.smoothPointerX * 9.5 : 0;
    const breathY = allowMicro ? Math.cos(timeSec * 0.37) * 1.8 + this.smoothPointerY * 4.8 : 0;

    return {
      baseCameraX: this.x,
      effectiveCameraX: clamp(this.x + breathX, 0, PILOT_CONFIG.maxCameraX),
      microOffsetX: breathX,
      microOffsetY: breathY,
    };
  }
}
