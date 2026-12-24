// Pure 2D Four-Act Continuous Handscroll (`5376 x 756`) Path Graph, Chapter 1 Parallel-Sun True Pine Optics,
// Chapter 2 Point-Light Perspective Magnification (`《灯·夜渡》`), & Bridge Safety Lock Integration (`src/logic/scroll2d.mjs`)
//
// Four-Fold Handscroll Master Layout (`4 * 1344 = 5376 x 756`, Right -> Left progression):
//  - Fold 1 (`worldX: 4032..5376`, `act = 1`): Prologue 《序·落笔》 (`act1_prologue.jpg`) — Starts empty-handed (`hasLantern: false`)
//  - Fold 2 (`worldX: 2688..4032`, `act = 2`): Ch.1 《一·入山》 (`act2_foothills.jpg`) + Pure Wet-Ink Left Pine (`55° ± 6°` snap)
//  - Fold 3 (`worldX: 1344..2688`, `act = 3`): Ch.1 《二·绝壁》 (`bg_cliff.jpg`) + Pure Wet-Ink Right Welcoming Pine (0 wooden trestle!):
//      * Stage 1 (`53° ± 6°`): Low curved pine shadow bridges `E(0.802, 0.638) -> P_low(0.495, 0.630)` -> enter Left Low Pavilion
//        `(0.382, 0.698)` to retrieve the Cinnabar Palace Lantern (`hasLantern: false -> true`).
//      * Stage 2 (`33° ± 6°`): High curved pine shadow bridges Cloud-Mist Broken Stairs `P_low -> J(0.575, 0.520)` -> climb with
//        lantern to Half-Mountain High Pavilion `G(0.462, 0.392)` -> stamps Ch.1 Seal (`ch1GoalSealed: true`), unlocking West Pass!
//  - Fold 4 (`worldX: 0..1344`,    `act = 4`): Ch.2 Demo 《三·夜渡》 (`ch2_night_ferry_bg.jpg` + `ch2_ferry_occluder.jpg`):
//      * Descend West Pass (`seam_3_4.jpg`) holding lantern onto East Bank Stone Pier (`u ≈ 0.64..0.78, v ≈ 0.65`).
//      * Hang Cinnabar Palace Lantern onto the Bamboo Suspension Pole (`u ≈ 0.76`, `lanternHungOnPole: true`, traveler switches
//        back to empty-handed small-step walk!).
//      * Drag 2D Point Light `L = (Lu, Lv)` along the arched bamboo track forward toward the miniature Ruined Stone Arch & Willow
//        `O(0.612, 0.605)` (width `~130px`): radial perspective magnification `M = D_river / dx` grows from `~1.25x` (far) up to
//        `~3.05x` at sweet spot `(0.6785, 0.522)`, magnifying the small ruin into a `~445px` grand arch bridge (`u: 0.625 -> 0.294`)
//        spanning the `~420px` misty cold river!
//      * Walk empty-handed across the magnified river arch shadow (`shadow` soft cloth foley) up West Bank stairs into the
//        Isolated River Pavilion `(0.235, 0.635)` to stamp Ch.2's Cinnabar Seal (`goalSealed / isSolved === true`)!

import { clamp, smoothstep } from './ik2d.mjs';
import { V9_ACTS } from './story.mjs';
import {
  isTravelerOnShadowBridge,
  evaluateSunDragAttempt,
  enforceWalkableGroundPerFrame,
} from './bridgeSafetyLock.mjs';
import {
  computePineShadowTransform,
  FERRY_ARCH_UPPER_HULL_FLAT,
  buildProjectedUpperEnvelopeSampler,
} from './truePineShadow2d.mjs';

// Smooth C2 Low-Curvature Load-Bearing Main-Bough Arch Profiles (`49` samples, `t = 0..1` East root -> West tip):
// Eliminates the v10 outer-needle W-dip (Act 2) and `/\` Lipschitz triangle spike (Act 3 53°), keeping the
// traveler's feet grounded solidly along the pine's thick load-bearing main trunk while retaining natural organic arch!
export const ACT2_MAIN_BOUGH_ARCH_49 = Object.freeze(
  Array.from({ length: 49 }, (_, k) => {
    const t = k / 48;
    if (k === 0 || k === 48) return 0;
    return Number(
      (34.0 * Math.sin(Math.PI * Math.pow(t, 0.92)) + 3.2 * Math.sin(2 * Math.PI * t)).toFixed(3)
    );
  })
);

export const ACT3_MAIN_BOUGH_ARCH_49 = Object.freeze(
  Array.from({ length: 49 }, (_, k) => {
    const t = k / 48;
    if (k === 0 || k === 48) return 0;
    return Number(
      (42.5 * Math.sin(Math.PI * Math.pow(t, 0.90)) + 4.5 * Math.sin(2 * Math.PI * t)).toFixed(3)
    );
  })
);

export const SCROLL_CONFIG = Object.freeze({
  id: 'v10-four-act-ink-scroll-ch2-ferry',
  title: '影谷长卷',
  sealChar: '影',
  ch1GoalSealChar: '日',
  ch2GoalSealChar: '灯',
  goalSealChar: '灯',
  goalSealQuote: V9_ACTS[4].endingLines.join('\n'),

  panelWidth: 1344,
  canvasWidth: 1344,
  totalWidth: 5376,
  canvasHeight: 756,

  actOffsetX: Object.freeze({
    1: 4032,
    2: 2688,
    3: 1344,
    4: 0,
  }),

  // Global Sweet-Spot Tolerance (`±7.5°`) & Magnetic Auto-Snap Radius (`±6.0°`)
  sunConnectedToleranceDeg: 7.5,
  sunMagneticSnapDeg: 6.0,

  // Act 1 (`act1_prologue.jpg`): Prologue landmarks (open shallow shore y ≈ 592px)
  act1StartUV: Object.freeze({ u: 0.700, v: 0.783 }),
  act1ExitUV: Object.freeze({ u: 0.020, v: 0.698 }),

  // Act 2 (`act2_foothills.jpg`): Foothills & Narrow Ravine + Pure Wet-Ink Left Leaning Pine
  act2StartUV: Object.freeze({ u: 0.922, v: 0.718 }),
  act2EastRavineUV: Object.freeze({ u: 0.582, v: 0.624 }),
  act2WestRavineUV: Object.freeze({ u: 0.412, v: 0.628 }),
  act2ExitUV: Object.freeze({ u: 0.020, v: 0.742 }),
  act2OccluderRectUV: Object.freeze({ u0: 0.485, v0: 0.245, u1: 0.785, v1: 0.635 }),
  act2OccluderAnchorUV: Object.freeze({ u: 0.562, v: 0.445 }),
  act2SunRadiusPx: 305,
  act2ProjDepthPx: 158,
  act2SunMinDeg: 28.0,
  act2SunMaxDeg: 64.0,
  act2InitialSunDeg: 34.0,
  act2TargetSunDeg: 55.0,
  act2SunToleranceDeg: 7.5,

  // Act 3 (`bg_cliff.jpg`): Dual-Stage Sheer Cliff + Pure Wet-Ink Right Welcoming Pine (strictly inside Act 3 cliff rock u1 <= 0.938!)
  act3StartUV: Object.freeze({ u: 0.935, v: 0.688 }),
  act3EastEntryUV: Object.freeze({ u: 0.802, v: 0.662 }),
  act3LowTerraceUV: Object.freeze({ u: 0.495, v: 0.652 }),
  act3LowerPavilionUV: Object.freeze({ u: 0.388, v: 0.698 }),
  act3PavilionLanternEaveUV: Object.freeze({ u: 0.386, v: 0.660 }),
  act3CloudGapStartUV: Object.freeze({ u: 0.515, v: 0.627 }),
  act3CloudGapEndUV: Object.freeze({ u: 0.565, v: 0.549 }),
  act3JunctionUV: Object.freeze({ u: 0.575, v: 0.534 }),
  act3GoalUV: Object.freeze({ u: 0.470, v: 0.390 }),

  // Strictly inside Act 3 right rock (`u0: 0.595 .. u1: 0.938 < 1.0`, ZERO wooden trestle, ZERO overhang into Act 2 sky!)
  act3OccluderRectUV: Object.freeze({ u0: 0.595, v0: 0.165, u1: 0.938, v1: 0.558 }),
  act3OccluderAnchorUV: Object.freeze({ u: 0.748, v: 0.322 }),
  act3SunRadiusPx: 192,
  act3ProjDepthPx: 286,
  act3SunMinDeg: 25.0,
  act3SunMaxDeg: 60.0,
  act3InitialSunDeg: 43.0,
  act3Stage1SunDeg: 53.0,
  act3Stage2SunDeg: 33.0,
  act3TargetSunDeg: 33.0,
  act3SunToleranceDeg: 7.5,

  lanternPickupMaxU: 0.405,
  westSolidStoneMaxU: 0.505,

  // Act 4 (`ch2_night_ferry_bg.jpg` + `ch2_ferry_occluder.jpg`): Chapter 2 《灯 · 夜渡》 Near-Field Point-Light Ferry
  act4StartUV: Object.freeze({ u: 0.822, v: 0.653 }),             // Foot of East Bank stone stairs
  act4PoleStandUV: Object.freeze({ u: 0.778, v: 0.653 }),         // Bamboo suspension pole stand on East stone pier
  act4EastBrinkUV: Object.freeze({ u: 0.624, v: 0.656 }),         // East Bank river brink
  act4WestBrinkUV: Object.freeze({ u: 0.302, v: 0.666 }),         // West Bank islet landing brink (`~433px` river span!)
  act4PavilionGoalUV: Object.freeze({ u: 0.235, v: 0.640 }),      // Isolated River Pavilion Goal (`江心孤亭`)

  // Miniature Ruined Stone Arch & Curved Willow grounded ON East Bank stone pier brink (`width ≈ 132px`, far < `433px` river!)
  act4OccluderRectUV: Object.freeze({ u0: 0.612, v0: 0.532, u1: 0.710, v1: 0.656 }),
  act4OccluderOpticalCenterUV: Object.freeze({ u: 0.668, v: 0.594 }),

  // 2D Bamboo Suspension Pole Lantern Track Bounds & Sweet Spot (`L = (Lu, Lv)`)
  act4LanternMinU: 0.704,
  act4LanternMaxU: 0.832,
  act4LanternMinV: 0.448,
  act4LanternMaxV: 0.568,
  act4LanternInitialUV: Object.freeze({ u: 0.818, v: 0.470 }),    // Far position on pole (`dx ≈ 201.6px`, `M = 1.25x` short shadow!)
  act4LanternSweetUV: Object.freeze({ u: 0.729, v: 0.520 }),      // Near sweet spot (`dx ≈ 82.0px`, `M ≈ 3.07x` spans `0.624 -> 0.290`!)
  act4RiverOpticalDepthPx: 252.0,                                 // `D_river`: radial magnification `M = D_river / dx`
  act4BaseArchSpanPx: 146.0,                                      // Unmagnified 1.0x horizontal arch-willow span
  act4LanternSnapRadiusUv: 0.044,                                 // Aspect-corrected 2D magnetic snap radius
  act4LanternConnectRadiusUv: 0.056,                              // Connected bridge tolerance around sweet spot
  act4PoleInteractMaxDistU: 0.155,                                // Max distance from pole base (`u=0.778`) to hang lantern directly

  goalReachRadiusPx: 14,
});

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

export function actUvToWorld(act, u, v, config = SCROLL_CONFIG) {
  const offsetX = config.actOffsetX[act] ?? 0;
  return {
    act,
    u,
    v,
    x: offsetX + u * config.panelWidth,
    y: v * config.canvasHeight,
  };
}

export function worldToActUv(x, y, config = SCROLL_CONFIG) {
  const W = config.panelWidth;
  const H = config.canvasHeight;
  let act = 4;
  if (x >= 3 * W) act = 1;
  else if (x >= 2 * W) act = 2;
  else if (x >= W) act = 3;
  const offsetX = config.actOffsetX[act];
  return {
    act,
    u: (x - offsetX) / W,
    v: y / H,
    x,
    y,
  };
}

export function uvToPx(uv, act = 3, config = SCROLL_CONFIG) {
  const offsetX = config.actOffsetX[act] ?? 0;
  return {
    x: offsetX + uv.u * config.panelWidth,
    y: uv.v * config.canvasHeight,
  };
}

export function getActSweetSpotAngles(act, config = SCROLL_CONFIG) {
  if (act === 2) return [config.act2TargetSunDeg];
  if (act === 3) return [config.act3Stage1SunDeg, config.act3Stage2SunDeg];
  return [];
}

/**
 * Apply `±6.0°` Magnetic Sweet-Spot Attraction for Chapter 1 Sun Orbs (Act 2 & Act 3).
 */
export function computeMagneticSunAngle(act, rawDeg, { release = false } = {}, config = SCROLL_CONFIG) {
  const isAct2 = act === 2;
  const minDeg = isAct2 ? config.act2SunMinDeg : config.act3SunMinDeg;
  const maxDeg = isAct2 ? config.act2SunMaxDeg : config.act3SunMaxDeg;
  const clamped = clamp(rawDeg, minDeg, maxDeg);
  const sweetSpots = getActSweetSpotAngles(act, config);
  const snapRadius = config.sunMagneticSnapDeg;

  let nearestTarget = null;
  let nearestDist = Infinity;
  for (const target of sweetSpots) {
    const d = Math.abs(clamped - target);
    if (d < nearestDist) {
      nearestDist = d;
      nearestTarget = target;
    }
  }

  if (nearestTarget === null || nearestDist > snapRadius + 1e-9) {
    return {
      sunAngleDeg: clamped,
      snapped: false,
      inSnapZone: false,
      targetDeg: nearestTarget,
      distanceDeg: nearestDist,
      magnetStrength: 0,
    };
  }

  const strength = clamp(1 - nearestDist / Math.max(1e-6, snapRadius), 0, 1);
  if (release) {
    return {
      sunAngleDeg: nearestTarget,
      snapped: true,
      inSnapZone: true,
      targetDeg: nearestTarget,
      distanceDeg: 0,
      magnetStrength: 1,
    };
  }

  const pullWeight = 0.56 + 0.36 * strength * strength;
  const pulledDeg = clamped + (nearestTarget - clamped) * pullWeight;
  return {
    sunAngleDeg: pulledDeg,
    snapped: Math.abs(pulledDeg - nearestTarget) <= 0.85,
    inSnapZone: true,
    targetDeg: nearestTarget,
    distanceDeg: Math.abs(pulledDeg - nearestTarget),
    magnetStrength: strength,
  };
}

/**
 * Chapter 2 (`《灯·夜渡》`) 2D Point-Light Magnetic Sweet-Spot Attraction & Radial Perspective Magnification Optics!
 *
 * Physics (`M = D_river / dx`):
 *  - Point light `L = (Lx, Ly)` sits on the Bamboo Suspension Pole to the upper-right of the miniature
 *    Ruined Stone Arch & Curved Willow `O = (Ox, Oy)` on the East Bank (`dx = Lx - Ox > 0`, `dy = Oy - Ly > 0`).
 *  - When `L` is far (`Lu ≈ 0.774`, `dx ≈ 218px`), magnification `M = 273 / 218 ≈ 1.25x` casts only a small `~182px`
 *    shadow (`u: 0.625 -> 0.490`) into the river mist — far short of the West Bank (`u = 0.295`).
 *  - Pulling `L` `~2.5x` closer to `O` into the upper-right sweet spot `(0.6785, 0.522)` (`dx ≈ 89.4px`) boosts
 *    radial magnification to `M = 273 / 89.4 ≈ 3.05x`, expanding the `~130px` ruin into a `~446px` grand water-ink
 *    stone-arch & willow bridge (`u: 0.625 -> 0.293`) landing solidly on the West Bank islet!
 */
export function computeMagneticPoleLanternUv(
  rawU,
  rawV,
  { release = false } = {},
  config = SCROLL_CONFIG
) {
  const u = clamp(rawU, config.act4LanternMinU, config.act4LanternMaxU);
  const v = clamp(rawV, config.act4LanternMinV, config.act4LanternMaxV);
  const sweet = config.act4LanternSweetUV;
  const aspect = config.panelWidth / config.canvasHeight;
  const dist = Math.hypot((u - sweet.u) * aspect, v - sweet.v);
  const snapR = config.act4LanternSnapRadiusUv;

  if (dist > snapR + 1e-9) {
    return {
      u,
      v,
      snapped: false,
      inSnapZone: false,
      distanceUv: dist,
      magnetStrength: 0,
    };
  }

  const strength = clamp(1 - dist / Math.max(1e-6, snapR), 0, 1);
  if (release) {
    return {
      u: sweet.u,
      v: sweet.v,
      snapped: true,
      inSnapZone: true,
      distanceUv: 0,
      magnetStrength: 1,
    };
  }

  const pull = 0.54 + 0.36 * strength * strength;
  const pu = u + (sweet.u - u) * pull;
  const pv = v + (sweet.v - v) * pull;
  return {
    u: pu,
    v: pv,
    snapped: Math.hypot((pu - sweet.u) * aspect, pv - sweet.v) <= 0.006,
    inSnapZone: true,
    distanceUv: Math.hypot((pu - sweet.u) * aspect, pv - sweet.v),
    magnetStrength: strength,
  };
}

/**
 * Shared Single-Source-of-Truth 2D Shadow Projection Builders (used identically by `scroll2d.mjs` & `inkBridgeCanvas.mjs`!)
 */
export function computeAct2PineShadowTransform(sunAngleDeg, silhouette = null, config = SCROLL_CONFIG) {
  const W = config.panelWidth;
  const H = config.canvasHeight;
  return computePineShadowTransform({
    rootPoint: { x: 460, y: 215 },
    canopyTipPoint: { x: 68, y: 358 },
    targetStartPoint: { x: config.act2EastRavineUV.u * W, y: config.act2EastRavineUV.v * H },
    targetEndPoint: { x: config.act2WestRavineUV.u * W, y: config.act2WestRavineUV.v * H },
    sunAngleDeg,
    sweetSpotAngleDeg: config.act2TargetSunDeg,
    silhouette,
    sourceArchProfile: ACT2_MAIN_BOUGH_ARCH_49,
    maxWalkableSlope: 0.35,
  });
}

export function computeAct3PineShadowTransform(sunAngleDeg, silhouette = null, config = SCROLL_CONFIG) {
  const W = config.panelWidth;
  const H = config.canvasHeight;
  const uInterp =
    (config.act3Stage1SunDeg - sunAngleDeg) /
    Math.max(1e-3, config.act3Stage1SunDeg - config.act3Stage2SunDeg);
  const uClamped = clamp(uInterp, 0, 1);
  const midArcLift = Math.sin(Math.PI * uClamped);

  const startPt = {
    x: (config.act3EastEntryUV.u + (config.act3JunctionUV.u - config.act3EastEntryUV.u) * uInterp) * W,
    y: (config.act3EastEntryUV.v + (config.act3JunctionUV.v - config.act3EastEntryUV.v) * uInterp) * H,
  };
  const endPt = {
    x:
      (config.act3LowTerraceUV.u +
        (config.act3CloudGapStartUV.u - config.act3LowTerraceUV.u) * uInterp -
        0.012 * midArcLift) *
      W,
    y:
      (config.act3LowTerraceUV.v +
        (config.act3CloudGapStartUV.v - config.act3LowTerraceUV.v) * uInterp -
        0.016 * midArcLift) *
      H,
  };

  return computePineShadowTransform({
    rootPoint: { x: 495, y: 245 },
    canopyTipPoint: { x: 42, y: 305 },
    targetStartPoint: startPt,
    targetEndPoint: endPt,
    sunAngleDeg,
    sweetSpotAngleDeg: sunAngleDeg,
    silhouette,
    sourceArchProfile: ACT3_MAIN_BOUGH_ARCH_49,
    maxWalkableSlope: 0.42 + 0.54 * uClamped,
  });
}

export function computeAct4ArchShadowTransform(
  shadowStartLocalUv,
  shadowEndLocalUv,
  silhouette = null,
  config = SCROLL_CONFIG
) {
  const W = config.panelWidth;
  const H = config.canvasHeight;
  // Align the solid stone-arch masonry shoulders `(740, 170) -> (398, 194)` directly onto the East & West ferry stone piers
  // `(u=0.624, v=0.656) -> (u=0.290..0.302, v=0.666)` so the giant stone arch itself spans the river (`v_crown ≈ 0.565`)!
  return computePineShadowTransform({
    rootPoint: { x: 740, y: 170 },
    canopyTipPoint: { x: 398, y: 194 },
    targetStartPoint: { x: shadowStartLocalUv.u * W, y: shadowStartLocalUv.v * H },
    targetEndPoint: { x: shadowEndLocalUv.u * W, y: shadowEndLocalUv.v * H },
    sunAngleDeg: 42,
    sweetSpotAngleDeg: 42,
    silhouette,
  });
}

export function computePointLightFerryProjection(
  lanternUv,
  lanternHungOnPole = true,
  config = SCROLL_CONFIG
) {
  const W = config.panelWidth;
  const H = config.canvasHeight;
  const occCenter = {
    x: config.act4OccluderOpticalCenterUV.u * W,
    y: config.act4OccluderOpticalCenterUV.v * H,
  };
  const lu = clamp(
    lanternUv?.u ?? config.act4LanternInitialUV.u,
    config.act4LanternMinU,
    config.act4LanternMaxU
  );
  const lv = clamp(
    lanternUv?.v ?? config.act4LanternInitialUV.v,
    config.act4LanternMinV,
    config.act4LanternMaxV
  );
  const lightPx = { x: lu * W, y: lv * H };

  // Horizontal distance `dx = Lx - Ox` and elevation height `dy = Oy - Ly`
  const dx = Math.max(46.0, lightPx.x - occCenter.x);
  const dy = occCenter.y - lightPx.y;

  // True radial perspective magnification `M = D_river / dx`
  const magnification = clamp(config.act4RiverOpticalDepthPx / dx, 1.05, 3.45);
  const shadowSpanPx = lanternHungOnPole ? config.act4BaseArchSpanPx * magnification : 0;

  const eastAnchorX = config.act4EastBrinkUV.u * W;
  const eastAnchorY = config.act4EastBrinkUV.v * H;
  const westTipX = eastAnchorX - shadowSpanPx;

  // Vertical elevation angle `dy / dx` determines where the radial shadow lands on the misty water plane
  const sweetLx = config.act4LanternSweetUV.u * W;
  const sweetLy = config.act4LanternSweetUV.v * H;
  const sweetSlope = (occCenter.y - sweetLy) / Math.max(46.0, sweetLx - occCenter.x);
  const curSlope = dy / dx;
  const verticalPitchOffsetPx = clamp((curSlope - sweetSlope) * 148.0, -52.0, 58.0);

  const westBrinkY = config.act4WestBrinkUV.v * H;
  const westTipY = westBrinkY + verticalPitchOffsetPx;
  const shadowStartLocalUv = { u: eastAnchorX / W, v: eastAnchorY / H };
  const shadowEndLocalUv = { u: westTipX / W, v: westTipY / H };

  let sampleShadowTopY = null;
  let archTransform = null;
  if (lanternHungOnPole && shadowSpanPx > 12) {
    archTransform = computeAct4ArchShadowTransform(shadowStartLocalUv, shadowEndLocalUv, null, config);
    sampleShadowTopY = buildProjectedUpperEnvelopeSampler(
      archTransform.matrix,
      FERRY_ARCH_UPPER_HULL_FLAT,
      W,
      2
    );
  }

  const magnet = computeMagneticPoleLanternUv(lu, lv, { release: false }, config);
  const aspect = W / H;
  const sweetDistUv = Math.hypot(
    (lu - config.act4LanternSweetUV.u) * aspect,
    lv - config.act4LanternSweetUV.v
  );

  // Connected only when lantern is hung on the bamboo pole, magnified sufficiently to reach West Bank (`u <= 0.304`),
  // and vertically aligned with the West Bank rocky landing!
  const bridgeConnected = Boolean(
    lanternHungOnPole &&
      sweetDistUv <= config.act4LanternConnectRadiusUv &&
      westTipX / W <= 0.306 &&
      Math.abs(verticalPitchOffsetPx) <= 18.0
  );

  // Real-time direct sampling of projected stone-arch silhouette upper rim: `shadowTopY(u) + 3px`!
  const sampleBridgeYAtLocalU = (u) => {
    const uEast = config.act4EastBrinkUV.u;
    const uWestBrink = config.act4WestBrinkUV.u;
    if (!sampleShadowTopY) {
      const t = clamp((uEast - u) / Math.max(1e-4, uEast - uWestBrink), 0, 1);
      return eastAnchorY + (westBrinkY - eastAnchorY) * t;
    }
    const archRimY = sampleShadowTopY(u * W) + 3.0;
    // Pin exact sub-pixel C0 endpoint continuity over outer 0.008 UV (~10px) shore contact lips (< 0.8px adjustment)
    if (u >= uEast - 0.008) {
      const wEast = smoothstep(uEast - 0.008, uEast, u);
      return archRimY * (1 - wEast) + eastAnchorY * wEast;
    }
    if (u <= uWestBrink + 0.008) {
      const wWest = smoothstep(uWestBrink + 0.008, uWestBrink, u);
      return archRimY * (1 - wWest) + westBrinkY * wWest;
    }
    return archRimY;
  };

  const midArchY = sampleBridgeYAtLocalU(0.45);
  const archRisePx = lanternHungOnPole ? Math.max(0, 0.5 * (eastAnchorY + westBrinkY) - midArchY) : 0;

  return {
    lanternHungOnPole: Boolean(lanternHungOnPole),
    lanternLocalUv: { u: lu, v: lv },
    lanternPx: lightPx,
    occluderCenterPx: occCenter,
    dxPx: dx,
    dyPx: dy,
    magnification,
    shadowSpanPx,
    shadowStartLocalUv,
    shadowEndLocalUv,
    archTransform,
    archRisePx,
    verticalPitchOffsetPx,
    bridgeConnected,
    inSnapZone: magnet.inSnapZone,
    magnetStrength: magnet.magnetStrength,
    sweetDistUv,
    sampleBridgeYAtLocalU,
  };
}

export function depthScaleAtUv(u, v) {
  const base = -0.130 + 0.81 * u + 0.74 * v;
  const fgBoost = 0.082 * smoothstep(0.74, 0.91, u) * smoothstep(0.58, 0.70, v);
  return clamp(base + fgBoost, 0.48, 1.24);
}

/**
 * Continuous depth perspective scale across the entire `5376 x 756` 4-act handscroll (`C^1` smooth across all 3 seams).
 */
export function depthScaleAtWorld(worldX, worldY, config = SCROLL_CONFIG) {
  const W = config.panelWidth;
  const v = clamp(worldY / config.canvasHeight, 0, 1);

  const u1 = clamp((worldX - 3 * W) / W, 0, 1);
  const s1 = clamp(0.84 + 0.32 * v + 0.05 * u1, 0.98, 1.12);

  const u2 = clamp((worldX - 2 * W) / W, 0, 1);
  const s2 = clamp(0.50 + 0.62 * v + 0.02 * u2, 0.86, 1.08);

  const u3 = clamp((worldX - W) / W, 0, 1);
  const s3 = depthScaleAtUv(u3, v);

  // Act 4 (`ch2_night_ferry_bg.jpg`): East pier ~0.86..0.92, gentle foreshortening to West River Pavilion ~0.76
  const u4 = clamp(worldX / W, 0, 1);
  const s4 = clamp(0.68 + 0.18 * u4 + 0.12 * (v - 0.5), 0.72, 0.96);

  if (worldX >= 3 * W + 170) return s1;
  if (worldX >= 3 * W - 170) {
    const t = smoothstep(3 * W - 170, 3 * W + 170, worldX);
    return s2 * (1 - t) + s1 * t;
  }
  if (worldX >= 2 * W + 185) return s2;
  if (worldX >= 2 * W - 185) {
    const t = smoothstep(2 * W - 185, 2 * W + 185, worldX);
    return s3 * (1 - t) + s2 * t;
  }
  if (worldX >= W + 185) return s3;
  if (worldX >= W - 185) {
    const t = smoothstep(W - 185, W + 185, worldX);
    return s4 * (1 - t) + s3 * t;
  }
  return s4;
}

/**
 * Wide, gentle scroll-unrolling target camera `cameraX ∈ [0, 4032]` across all 4 acts (`5376 x 756`):
 *  - Act 1 framed at `4032`, Act 2 at `2688`, Act 3 at `1344`, Act 4 (`《灯·夜渡》`) at `0`!
 */
export function computeTargetCameraX(worldX, config = SCROLL_CONFIG) {
  const W = config.panelWidth; // 1344
  if (worldX >= 3 * W + 432) return 3 * W; // >= 4464 -> 4032
  if (worldX > 2 * W + 836) {
    return 2 * W + W * smoothstep(2 * W + 836, 3 * W + 432, worldX);
  }
  if (worldX >= 2 * W + 524) return 2 * W; // >= 3212 -> 2688 (locks Act 2 while crossing ravine >= 3242!)
  if (worldX > W + 1026) {
    return W + W * smoothstep(W + 1026, 2 * W + 524, worldX); // Gentle 842px scroll unroll across 1:1 Seam 2->3!
  }
  if (worldX >= W + 380) return W; // >= 1724 -> 1344 (keeps Act 3 stable during Low Pavilion & High Pavilion puzzles!)
  if (worldX > 1060) {
    return W * smoothstep(1060, W + 380, worldX); // smooth scroll roll across Seam 3->4 into Chapter 2 Ferry!
  }
  return 0;
}

export function activeActFromCameraX(cameraX, config = SCROLL_CONFIG) {
  const W = config.panelWidth;
  if (cameraX >= 2.5 * W) return 1;
  if (cameraX >= 1.5 * W) return 2;
  if (cameraX >= 0.5 * W) return 3;
  return 4;
}

// Continuous Spine Path Points from `s = 0` at Act 3 `P_low(3, 0.495, 0.652)` rightward through Acts 3 -> 2 -> 1
export const SPINE_ACT_POINTS = Object.freeze([
  // === Act 3 Stage 1 Low Cliff Pine-Shadow Bridge (`P_low -> E`, dynamically overridden by `truePineShadow2d` spine!) ===
  Object.freeze({ act: 3, u: 0.495, v: 0.652, tag: 'pLow' }),
  Object.freeze({ act: 3, u: 0.548, v: 0.654 }),
  Object.freeze({ act: 3, u: 0.602, v: 0.656 }),
  Object.freeze({ act: 3, u: 0.654, v: 0.657, tag: 'act3MidStage1' }),
  Object.freeze({ act: 3, u: 0.706, v: 0.659 }),
  Object.freeze({ act: 3, u: 0.755, v: 0.660 }),
  Object.freeze({ act: 3, u: 0.802, v: 0.662, tag: 'act3EastEntry' }),

  // === Act 3 East Cliff Broad Stone Terrace & Un-Squeezed 1:1 Seam 2->3 Stone Arch Portal (`y: 500 -> 518 -> 572`) ===
  Object.freeze({ act: 3, u: 0.845, v: 0.667 }),
  Object.freeze({ act: 3, u: 0.892, v: 0.679 }),
  Object.freeze({ act: 3, u: 0.935, v: 0.688, tag: 'act3Start' }),
  Object.freeze({ act: 3, u: 0.972, v: 0.687 }),

  // === Seam 2->3 Open Stone Arch Doorway & Curved Bluestone Bridge (`1.000x` pixel-exact tread alignment) ===
  Object.freeze({ act: 2, u: 0.000, v: 0.685, tag: 'seam23Arch' }),
  Object.freeze({ act: 2, u: 0.046, v: 0.690 }),
  Object.freeze({ act: 2, u: 0.094, v: 0.698 }),
  Object.freeze({ act: 2, u: 0.132, v: 0.728 }),

  // === Act 2 West Mountain Bluestone Stairs (`y: 572 -> 475`, gentle continuous ascent) ===
  Object.freeze({ act: 2, u: 0.173, v: 0.757 }),
  Object.freeze({ act: 2, u: 0.214, v: 0.746 }),
  Object.freeze({ act: 2, u: 0.258, v: 0.714 }),
  Object.freeze({ act: 2, u: 0.303, v: 0.677 }),
  Object.freeze({ act: 2, u: 0.355, v: 0.646 }),
  Object.freeze({ act: 2, u: 0.412, v: 0.628, tag: 'act2WestRavine' }),

  // === Act 2 Narrow Ravine Pine-Shadow Bridge (`dynamically overridden by truePineShadow2d spine!`) ===
  Object.freeze({ act: 2, u: 0.455, v: 0.627 }),
  Object.freeze({ act: 2, u: 0.497, v: 0.626, tag: 'act2MidRavine' }),
  Object.freeze({ act: 2, u: 0.540, v: 0.625 }),
  Object.freeze({ act: 2, u: 0.582, v: 0.624, tag: 'act2EastRavine' }),

  // === Act 2 East Approach Bluestone Slab Path (avoiding foreground pine boulder) ===
  Object.freeze({ act: 2, u: 0.624, v: 0.628 }),
  Object.freeze({ act: 2, u: 0.672, v: 0.640 }),
  Object.freeze({ act: 2, u: 0.724, v: 0.660 }),
  Object.freeze({ act: 2, u: 0.779, v: 0.684 }),

  // === Seam 1->2 Repainted Single Continuous Gentle Bluestone Ridge Path (`seam_1_2.jpg`, `worldX = 4032`) ===
  Object.freeze({ act: 2, u: 0.832, v: 0.706 }),
  Object.freeze({ act: 2, u: 0.886, v: 0.718 }),
  Object.freeze({ act: 2, u: 0.942, v: 0.713 }),
  Object.freeze({ act: 1, u: 0.000, v: 0.699, tag: 'seam12Mid' }),
  Object.freeze({ act: 1, u: 0.056, v: 0.687 }),
  Object.freeze({ act: 1, u: 0.110, v: 0.682 }),
  Object.freeze({ act: 1, u: 0.158, v: 0.691 }),
  Object.freeze({ act: 1, u: 0.204, v: 0.718 }),

  // === Act 1 Prologue Shallow Grassy Earthen Shore (`u >= 0.255`, smooth wide curve to start at y ≈ 592px) ===
  Object.freeze({ act: 1, u: 0.255, v: 0.754 }),
  Object.freeze({ act: 1, u: 0.312, v: 0.785 }),
  Object.freeze({ act: 1, u: 0.382, v: 0.805 }),
  Object.freeze({ act: 1, u: 0.462, v: 0.811 }),
  Object.freeze({ act: 1, u: 0.546, v: 0.807 }),
  Object.freeze({ act: 1, u: 0.624, v: 0.792 }),
  Object.freeze({ act: 1, u: 0.700, v: 0.783, tag: 'act1Start' }),
]);

// Act 3 Upper Mountain Stairs (`P_low -> Cloud-Mist Gap -> J -> Cliff Switchback -> Chapter 1 High Pavilion Goal G`)
export const UPPER_STAIRS_ACT_POINTS = Object.freeze([
  Object.freeze({ act: 3, u: 0.495, v: 0.652, tag: 'pLow' }),          // idx 0: P_low
  Object.freeze({ act: 3, u: 0.515, v: 0.627, tag: 'cloudGapStart' }), // idx 1: Cloud-Mist Gap Start
  Object.freeze({ act: 3, u: 0.540, v: 0.587, tag: 'cloudGapMid' }),   // idx 2: Mid 33° Pine Shadow Bridge
  Object.freeze({ act: 3, u: 0.565, v: 0.549, tag: 'cloudGapEnd' }),   // idx 3: Cloud-Mist Gap End
  Object.freeze({ act: 3, u: 0.575, v: 0.534, tag: 'junction' }),      // idx 4: Upper Stair Junction J
  Object.freeze({ act: 3, u: 0.598, v: 0.503 }),                       // idx 5: Right cliff switchback elbow (`x≈2148, y≈380`)
  Object.freeze({ act: 3, u: 0.566, v: 0.487 }),                       // idx 6: Upper cliff traverse (`x≈2105, y≈368`)
  Object.freeze({ act: 3, u: 0.532, v: 0.474 }),                       // idx 7: Upper cliff traverse (`x≈2059, y≈358`)
  Object.freeze({ act: 3, u: 0.514, v: 0.458 }),                       // idx 8: Real cliff stairs (`x≈2035, y≈346`, ZERO mist excursion!)
  Object.freeze({ act: 3, u: 0.513, v: 0.431 }),                       // idx 9: Real cliff stairs (`x≈2033, y≈326`)
  Object.freeze({ act: 3, u: 0.502, v: 0.410 }),                       // idx 10: Real summit steps (`x≈2019, y≈310`)
  Object.freeze({ act: 3, u: 0.486, v: 0.394 }),                       // idx 11: High Pavilion threshold (`x≈1997, y≈298`)
  Object.freeze({ act: 3, u: 0.470, v: 0.390, tag: 'ch1Goal' }),       // idx 12: High Pavilion Goal G (`x≈1976, y≈295`)
]);

// Westward Branch (`s = 0` at Act 3 `P_low` -> Low Pavilion -> Repainted Cliff Stone-Arch Causeway -> Seam 3->4 Saddle -> Ch.2 Ferry -> River Pavilion!)
export const LOWER_STAIRS_ACT_POINTS = Object.freeze([
  // === Act 3 Left Avoid-Rain Low Pavilion Bluestone Stairs (strictly below pavilion flying eaves!) ===
  Object.freeze({ act: 3, u: 0.495, v: 0.652, tag: 'pLow' }),          // P_low (s = 0)
  Object.freeze({ act: 3, u: 0.475, v: 0.672 }),
  Object.freeze({ act: 3, u: 0.452, v: 0.693 }),
  Object.freeze({ act: 3, u: 0.423, v: 0.698 }),
  Object.freeze({ act: 3, u: 0.388, v: 0.698, tag: 'lowerPavilion' }), // Left Low Pavilion (`低亭` lantern pickup!)

  // === Repainted Sheer-Cliff Bluestone Steps & Ancient Mountain-Waist Stone-Arch Bridge (`worldX: 1866 -> 1415`) ===
  Object.freeze({ act: 3, u: 0.358, v: 0.698 }),                       // West terrace in front of overhanging pine
  Object.freeze({ act: 3, u: 0.333, v: 0.721 }),                       // East steps down onto stone-arch causeway
  Object.freeze({ act: 3, u: 0.306, v: 0.730 }),                       // East abutment of mountain stone-arch bridge
  Object.freeze({ act: 3, u: 0.269, v: 0.701 }),                       // Ascending east arch ramp
  Object.freeze({ act: 3, u: 0.231, v: 0.672 }),                       // Upper east arch back
  Object.freeze({ act: 3, u: 0.198, v: 0.659, tag: 'act3WestArch' }),  // Crest of mountain-waist stone-arch bridge (`x≈1610, y≈498`)
  Object.freeze({ act: 3, u: 0.161, v: 0.669 }),                       // West arch back
  Object.freeze({ act: 3, u: 0.120, v: 0.672 }),                       // West arch landing (`x≈1505, y≈508`)
  Object.freeze({ act: 3, u: 0.079, v: 0.608 }),                       // Ascending cliff steps (`x≈1450, y≈460`, |dy/dx|=0.87)
  Object.freeze({ act: 3, u: 0.053, v: 0.589 }),                       // Smooth curved mountain-pass saddle crest (`x≈1415, y≈445`)

  // === Seam 3->4 Descending Pass Stairs & Rock-Cleft Saddle Bypassing Central Black Rock Pillar ===
  Object.freeze({ act: 3, u: 0.023, v: 0.635 }),                       // Upper-mid pass stairs (`x≈1375, y≈480`, |dy/dx|=0.88)
  Object.freeze({ act: 4, u: 0.990, v: 0.688, tag: 'seam34Mid' }),     // Exact Seam 3->4 (`x≈1330, y≈520`, |dy/dx|=0.89)
  Object.freeze({ act: 4, u: 0.956, v: 0.741 }),                       // Lower pass stairs (`x≈1285, y≈560`, |dy/dx|=0.89)
  Object.freeze({ act: 4, u: 0.926, v: 0.775 }),                       // Rock-cleft saddle BELOW central black rock pillar (`x≈1245, y≈586`)
  Object.freeze({ act: 4, u: 0.889, v: 0.759 }),                       // Joining Ch.2 East Bank grand stone stairs (`x≈1195, y≈574`)
  Object.freeze({ act: 4, u: 0.856, v: 0.706 }),                       // Ascending East Bank real stone treads (`x≈1150, y≈534`, |dy/dx|=0.89)
  Object.freeze({ act: 4, u: 0.822, v: 0.653, tag: 'act4Start' }),     // Act 4 Jump Start (`x≈1105, y≈494`, |dy/dx|=0.89)

  // === Chapter 2 East Bank Stone Pier Platform (`寒江东岸石矶平台`) ===
  Object.freeze({ act: 4, u: 0.778, v: 0.653, tag: 'act4PoleStand' }), // Bamboo Suspension Pole (`竹挑悬灯架`)
  Object.freeze({ act: 4, u: 0.732, v: 0.654 }),                       // East stone pier terrace
  Object.freeze({ act: 4, u: 0.624, v: 0.656, tag: 'act4EastBrink' }), // East Bank river brink (`S_ACT4_EAST_BRINK`)

  // === Chapter 2 Cold Misty River 3.07x Magnified Stone-Arch Shadow Bridge (`dynamically overridden by shadowTopY(u)+3px!`) ===
  Object.freeze({ act: 4, u: 0.546, v: 0.620 }),
  Object.freeze({ act: 4, u: 0.464, v: 0.575, tag: 'act4MidRiver' }),  // Crest of 3.07x magnified stone-arch river shadow bridge
  Object.freeze({ act: 4, u: 0.382, v: 0.595 }),
  Object.freeze({ act: 4, u: 0.302, v: 0.666, tag: 'act4WestBrink' }), // West Bank islet landing (`S_ACT4_WEST_BRINK`)

  // === Chapter 2 West Bank Water-Edge Stone Steps -> Isolated River Pavilion Goal (`江心孤亭`) ===
  Object.freeze({ act: 4, u: 0.280, v: 0.680 }),                       // Curving below shore reeds/rocks
  Object.freeze({ act: 4, u: 0.259, v: 0.683 }),                       // Base of painted water-edge stone steps (`x≈348, y≈516`)
  Object.freeze({ act: 4, u: 0.247, v: 0.659 }),                       // Ascending pavilion steps
  Object.freeze({ act: 4, u: 0.235, v: 0.640, tag: 'act4PavilionGoal' }), // Isolated River Pavilion Final Goal
]);

function buildWorldBranchTable(id, actPoints, config = SCROLL_CONFIG) {
  const pts = actPoints.map((p) => Object.freeze(actUvToWorld(p.act, p.u, p.v, config)));
  const cumS = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumS.push(total);
  }
  return Object.freeze({
    id,
    pts: Object.freeze(pts),
    cumS: Object.freeze(cumS),
    lengthPx: total,
  });
}

const SPINE_TABLE = buildWorldBranchTable('spine', SPINE_ACT_POINTS);
const UPPER_TABLE = buildWorldBranchTable('upper', UPPER_STAIRS_ACT_POINTS);
const LOWER_TABLE = buildWorldBranchTable('lower', LOWER_STAIRS_ACT_POINTS);

export const Y_GRAPH = Object.freeze({
  spine: SPINE_TABLE,
  east: SPINE_TABLE,
  upper: UPPER_TABLE,
  lower: LOWER_TABLE,
});

export function normalizeBranchId(branch) {
  if (branch === 'east' || branch === 'spine') return 'spine';
  if (branch === 'upper' || branch === 'lower') return branch;
  return 'spine';
}

function findBranchSForWorldX(branchTable, targetWorldX) {
  const { pts, cumS } = branchTable;
  for (let i = 0; i < pts.length - 1; i++) {
    const x0 = pts[i].x;
    const x1 = pts[i + 1].x;
    if ((targetWorldX >= x0 && targetWorldX <= x1) || (targetWorldX <= x0 && targetWorldX >= x1)) {
      const span = Math.abs(x1 - x0);
      const t = span > 1e-6 ? Math.abs(targetWorldX - x0) / span : 0;
      return cumS[i] + (cumS[i + 1] - cumS[i]) * t;
    }
  }
  return targetWorldX <= pts[0].x ? 0 : branchTable.lengthPx;
}

function findSpineS(act, u) {
  const wx = actUvToWorld(act, u, 0.5).x;
  return findBranchSForWorldX(SPINE_TABLE, wx);
}

function findTaggedVertexS(actPoints, branchTable, tag) {
  const idx = actPoints.findIndex((p) => p.tag === tag);
  if (idx < 0) {
    throw new Error(`Missing tagged vertex "${tag}" in Y_GRAPH branch "${branchTable.id}"`);
  }
  return branchTable.cumS[idx];
}

const S_UPPER_GAP_START = findTaggedVertexS(UPPER_STAIRS_ACT_POINTS, UPPER_TABLE, 'cloudGapStart');
const S_UPPER_GAP_MID = findTaggedVertexS(UPPER_STAIRS_ACT_POINTS, UPPER_TABLE, 'cloudGapMid');
const S_UPPER_GAP_END = findTaggedVertexS(UPPER_STAIRS_ACT_POINTS, UPPER_TABLE, 'cloudGapEnd');
const S_UPPER_JUNCTION = findTaggedVertexS(UPPER_STAIRS_ACT_POINTS, UPPER_TABLE, 'junction');

const S_LOWER_PAVILION = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'lowerPavilion');
const S_ACT4_START = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4Start');
const S_ACT4_POLE = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4PoleStand');
const S_ACT4_EAST_BRINK = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4EastBrink');
const S_ACT4_MID_RIVER = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4MidRiver');
const S_ACT4_WEST_BRINK = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4WestBrink');
const S_ACT4_PAVILION_GOAL = findTaggedVertexS(LOWER_STAIRS_ACT_POINTS, LOWER_TABLE, 'act4PavilionGoal');

export const GRAPH_LANDMARKS = Object.freeze({
  // Act 1
  act1Start: Object.freeze({ branch: 'spine', s: SPINE_TABLE.lengthPx }),
  act1Mid: Object.freeze({ branch: 'spine', s: findSpineS(1, 0.42) }),
  act1Exit: Object.freeze({ branch: 'spine', s: findSpineS(1, 0.038) }),

  // Act 2
  act2Start: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.922) }),
  act2Approach: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.69) }),
  act2EastRavine: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.582) }),
  act2MidRavine: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.497) }),
  act2WestRavine: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.412) }),
  act2Exit: Object.freeze({ branch: 'spine', s: findSpineS(2, 0.055) }),

  // Act 3 Dual-Stage Landmarks
  act3Start: Object.freeze({ branch: 'spine', s: findSpineS(3, 0.920) }),
  eastEntry: Object.freeze({ branch: 'spine', s: findSpineS(3, 0.802) }),
  act3EastEntry: Object.freeze({ branch: 'spine', s: findSpineS(3, 0.802) }),
  act3MidStage1Bridge: Object.freeze({ branch: 'spine', s: findSpineS(3, 0.654) }),
  midBridge: Object.freeze({ branch: 'spine', s: findSpineS(3, 0.654) }),
  lowTerrace: Object.freeze({ branch: 'spine', s: 0 }),
  act3LowTerrace: Object.freeze({ branch: 'spine', s: 0 }),
  lowerPavilion: Object.freeze({ branch: 'lower', s: S_LOWER_PAVILION }),
  act3LowerPavilion: Object.freeze({ branch: 'lower', s: S_LOWER_PAVILION }),
  cloudGapStart: Object.freeze({ branch: 'upper', s: S_UPPER_GAP_START }),
  act3MidStage2Bridge: Object.freeze({ branch: 'upper', s: S_UPPER_GAP_MID }),
  cloudGapEnd: Object.freeze({ branch: 'upper', s: S_UPPER_GAP_END }),
  junction: Object.freeze({ branch: 'upper', s: S_UPPER_JUNCTION }),
  midUpperStairs: Object.freeze({
    branch: 'upper',
    s: S_UPPER_JUNCTION + (UPPER_TABLE.lengthPx - S_UPPER_JUNCTION) * 0.52,
  }),
  ch1Goal: Object.freeze({ branch: 'upper', s: UPPER_TABLE.lengthPx }),
  goal: Object.freeze({ branch: 'upper', s: UPPER_TABLE.lengthPx }), // Chapter 1 High Pavilion landmark

  // Act 4 Chapter 2 《灯 · 夜渡》 Landmarks
  act4Start: Object.freeze({ branch: 'lower', s: S_ACT4_START }),
  act4PoleStand: Object.freeze({ branch: 'lower', s: S_ACT4_POLE }),
  act4EastBrink: Object.freeze({ branch: 'lower', s: S_ACT4_EAST_BRINK }),
  act4MidRiverBridge: Object.freeze({ branch: 'lower', s: S_ACT4_MID_RIVER }),
  act4WestBrink: Object.freeze({ branch: 'lower', s: S_ACT4_WEST_BRINK }),
  act4PavilionGoal: Object.freeze({ branch: 'lower', s: S_ACT4_PAVILION_GOAL }),
  ch2Goal: Object.freeze({ branch: 'lower', s: S_ACT4_PAVILION_GOAL }),
});

/**
 * Determine the exact CC0 real-foley footstep surface (`'stone' | 'mud' | 'shadow'`) at any scroll position!
 */
export function getFootstepSurfaceAtPosition(travelerEval) {
  if (!travelerEval) return 'stone';
  if (travelerEval.onShadowBridge) {
    return 'shadow';
  }
  const { act, u } = travelerEval;
  // Strictly audio-visually unified (`视听合一`, zero < 120px flip-flopping pockets!):
  //  - Only Act 1's ~600px continuous damp grassy/earthen shallow shore (`worldX: 4375..4973`, `u >= 0.255`) uses `'mud'`.
  //  - From the first carved bluestone slab at `worldX < 4375` (`seam_1_2` ridge road, Act 2 East/West bluestone stairs,
  //    `seam_2_3` stone arch bridge, Act 3 cliff terraces/pavilions, `seam_3_4` pass, and Act 4 ferry piers), all solid
  //    stone surfaces unify cleanly as warm moist `'stone'`.
  if (act === 1 && u >= 0.255) return 'mud';
  return 'stone';
}

export function sampleGraphPosition(cursor, evaluation = null, config = SCROLL_CONFIG) {
  const bId = normalizeBranchId(cursor.branch);
  const branchTable = Y_GRAPH[bId];
  const s = clamp(cursor.s, 0, branchTable.lengthPx);
  const { pts, cumS } = branchTable;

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

  const local = worldToActUv(x, y, config);
  let v = local.v;

  // Live pixel-exact tread lock onto true wet-ink pine bough spines (`truePineShadow2d.mjs`)
  // and Chapter 2 magnified stone-arch silhouette upper rim (`shadowTopY(u) + 3px`)!
  if (evaluation) {
    if (
      bId === 'spine' &&
      local.act === 2 &&
      local.u > config.act2WestRavineUV.u &&
      local.u < config.act2EastRavineUV.u &&
      evaluation.act2?.sampleBridgeYAtLocalU
    ) {
      y = evaluation.act2.sampleBridgeYAtLocalU(local.u);
      v = y / config.canvasHeight;
    } else if (
      bId === 'spine' &&
      local.act === 3 &&
      local.u > config.act3LowTerraceUV.u &&
      local.u < config.act3EastEntryUV.u &&
      evaluation.act3?.sampleStage1YAtLocalU
    ) {
      y = evaluation.act3.sampleStage1YAtLocalU(local.u);
      v = y / config.canvasHeight;
    } else if (
      bId === 'upper' &&
      s > S_UPPER_GAP_START &&
      s < S_UPPER_JUNCTION &&
      evaluation.act3?.sampleStage2YAtLocalU
    ) {
      y = evaluation.act3.sampleStage2YAtLocalU(local.u);
      v = y / config.canvasHeight;
    } else if (
      bId === 'lower' &&
      s > S_ACT4_EAST_BRINK + 0.5 &&
      s < S_ACT4_WEST_BRINK - 0.5 &&
      evaluation.act4?.bridgeConnected
    ) {
      y = evaluation.act4.sampleBridgeYAtLocalU(local.u);
      v = y / config.canvasHeight;
    }
  }

  const tx = (p1.x - p0.x) / segLen;
  const ty = (p1.y - p0.y) / segLen;

  return {
    branch: bId,
    s,
    x,
    y,
    act: local.act,
    u: local.u,
    v,
    scale: depthScaleAtWorld(x, y, config),
    tangentX: tx,
    tangentY: ty,
  };
}

export function projectWorldToGraph(worldX, worldY, evaluation = null, config = SCROLL_CONFIG) {
  let best = null;
  for (const branchId of ['spine', 'upper', 'lower']) {
    const table = Y_GRAPH[branchId];
    const { pts, cumS } = table;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const ab2 = Math.max(1e-6, abx * abx + aby * aby);
      const t = clamp(((worldX - a.x) * abx + (worldY - a.y) * aby) / ab2, 0, 1);
      const s = cumS[i] + (cumS[i + 1] - cumS[i]) * t;
      const sample = sampleGraphPosition({ branch: branchId, s }, evaluation, config);
      const distPx = Math.hypot(worldX - sample.x, worldY - sample.y);

      if (!best || distPx < best.distPx) {
        best = {
          ...sample,
          distPx,
        };
      }
    }
  }
  return best;
}

export function actSunAngleToLocalUv(act, sunAngleDeg, config = SCROLL_CONFIG) {
  const isAct2 = act === 2;
  const minDeg = isAct2 ? config.act2SunMinDeg : config.act3SunMinDeg;
  const maxDeg = isAct2 ? config.act2SunMaxDeg : config.act3SunMaxDeg;
  const anchor = isAct2 ? config.act2OccluderAnchorUV : config.act3OccluderAnchorUV;
  const radiusPx = isAct2 ? config.act2SunRadiusPx : config.act3SunRadiusPx;

  const deg = clamp(sunAngleDeg, minDeg, maxDeg);
  const rad = degToRad(deg);
  const ax = anchor.u * config.panelWidth;
  const ay = anchor.v * config.canvasHeight;

  const sx = ax + radiusPx * Math.cos(rad);
  const sy = ay - radiusPx * Math.sin(rad);

  return {
    u: sx / config.panelWidth,
    v: sy / config.canvasHeight,
  };
}

export function localUvToActSunAngle(act, localU, localV, config = SCROLL_CONFIG) {
  const isAct2 = act === 2;
  const minDeg = isAct2 ? config.act2SunMinDeg : config.act3SunMinDeg;
  const maxDeg = isAct2 ? config.act2SunMaxDeg : config.act3SunMaxDeg;
  let bestDeg = isAct2 ? config.act2TargetSunDeg : config.act3InitialSunDeg;
  let bestDist = Infinity;

  for (let deg = minDeg; deg <= maxDeg; deg += 0.2) {
    const p = actSunAngleToLocalUv(act, deg, config);
    const dx = (p.u - localU) * (config.panelWidth / config.canvasHeight);
    const dy = p.v - localV;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      bestDeg = deg;
    }
  }
  return bestDeg;
}

export function createInitialScrollState(config = SCROLL_CONFIG) {
  return {
    act2SunAngleDeg: config.act2InitialSunDeg,
    act3SunAngleDeg: config.act3InitialSunDeg,
    hasLantern: false, // Retrieved in Act 3 Left Low Pavilion
    ch1GoalSealed: false, // Stamped at Act 3 Half-Mountain High Pavilion, unlocking Seam 3->4 into Chapter 2!
    lanternHungOnPole: false, // Hung onto Chapter 2 East-Bank Bamboo Suspension Pole
    act4LanternU: config.act4LanternInitialUV.u,
    act4LanternV: config.act4LanternInitialUV.v,
    ch2GoalSealed: false, // Stamped at Chapter 2 Isolated River Pavilion `(0.235, 0.635)`
    goalSealed: false, // True once final Chapter 2 River Pavilion is sealed!
    branch: 'spine',
    s: GRAPH_LANDMARKS.act1Start.s,
    facing: -1,
  };
}

/**
 * Create a clean jump-to-act state (`序·落笔 | 一·入山 | 二·绝壁 | 三·夜渡`).
 * Notice SPEC Section 三.3: clicking `三·夜渡` (`targetAct === 4`) automatically grants `hasLantern: true`
 * and places the traveler on Chapter 2's East Bank stone-stair landing for instant one-click Chapter 2 playtesting!
 */
export function createActJumpState(targetAct, config = SCROLL_CONFIG) {
  const base = createInitialScrollState(config);
  if (targetAct === 1) {
    return base;
  }
  if (targetAct === 2) {
    return {
      ...base,
      s: GRAPH_LANDMARKS.act2Approach.s,
      facing: -1,
    };
  }
  if (targetAct === 3) {
    return {
      ...base,
      act2SunAngleDeg: config.act2TargetSunDeg,
      s: GRAPH_LANDMARKS.act3Start.s,
      facing: -1,
    };
  }
  // `targetAct === 4` (`三 · 夜渡`)
  return {
    ...base,
    act2SunAngleDeg: config.act2TargetSunDeg,
    act3SunAngleDeg: config.act3Stage2SunDeg,
    hasLantern: true,
    ch1GoalSealed: true,
    lanternHungOnPole: false,
    act4LanternU: config.act4LanternInitialUV.u,
    act4LanternV: config.act4LanternInitialUV.v,
    branch: 'lower',
    s: GRAPH_LANDMARKS.act4Start.s,
    facing: -1,
  };
}

export function isCursorInsideLowerPavilion(cursor) {
  const bId = normalizeBranchId(cursor.branch);
  if (bId !== 'lower') return false;
  return Math.abs(cursor.s - S_LOWER_PAVILION) <= 22.0 || (cursor.s >= S_LOWER_PAVILION - 18.0 && cursor.s <= S_LOWER_PAVILION + 32.0);
}

/**
 * Evaluate all 4 acts, Chapter 1 parallel-sun pine projections, Chapter 2 point-light perspective magnification,
 * reachable bounds, and traveler state.
 */
export function evaluateScrollState(state, config = SCROLL_CONFIG) {
  const act2SunDeg = clamp(
    state.act2SunAngleDeg ?? config.act2InitialSunDeg,
    config.act2SunMinDeg,
    config.act2SunMaxDeg
  );
  const act3SunDeg = clamp(
    state.act3SunAngleDeg ?? config.act3InitialSunDeg,
    config.act3SunMinDeg,
    config.act3SunMaxDeg
  );
  const tol2 = config.act2SunToleranceDeg ?? config.sunConnectedToleranceDeg;
  const tol3 = config.act3SunToleranceDeg ?? config.sunConnectedToleranceDeg;

  // === Act 2 Parallel-Sun True Wet-Ink Pine Spine Optics (`truePineShadow2d.mjs`) ===
  const rad2 = degToRad(act2SunDeg);
  const targetRad2 = degToRad(config.act2TargetSunDeg);
  const act2RayPx = { x: -Math.cos(rad2), y: Math.sin(rad2) };
  const act2ShiftPx = {
    dx: config.act2ProjDepthPx * act2RayPx.x,
    dy: config.act2ProjDepthPx * act2RayPx.y,
  };
  const act2TargetShiftPx = {
    dx: -config.act2ProjDepthPx * Math.cos(targetRad2),
    dy: config.act2ProjDepthPx * Math.sin(targetRad2),
  };
  const act2BridgeConnected = Math.abs(act2SunDeg - config.act2TargetSunDeg) <= tol2;
  const act2Magnet = computeMagneticSunAngle(2, act2SunDeg, { release: false }, config);
  const act2ShadowTx = computeAct2PineShadowTransform(act2SunDeg, null, config);
  const sampleAct2BridgeYAtLocalU = (localU) =>
    act2ShadowTx.sampleWalkablePineSpineY(localU * config.panelWidth);

  // === Act 3 Dual-Stage Parallel-Sun True Wet-Ink Pine Spine Optics (`truePineShadow2d.mjs`) ===
  const rad3 = degToRad(act3SunDeg);
  const stage1Rad3 = degToRad(config.act3Stage1SunDeg);
  const stage2Rad3 = degToRad(config.act3Stage2SunDeg);
  const act3RayPx = { x: -Math.cos(rad3), y: Math.sin(rad3) };
  const act3ShiftPx = {
    dx: config.act3ProjDepthPx * act3RayPx.x,
    dy: config.act3ProjDepthPx * act3RayPx.y,
  };
  const act3Stage1ShiftPx = {
    dx: -config.act3ProjDepthPx * Math.cos(stage1Rad3),
    dy: config.act3ProjDepthPx * Math.sin(stage1Rad3),
  };
  const act3Stage2ShiftPx = {
    dx: -config.act3ProjDepthPx * Math.cos(stage2Rad3),
    dy: config.act3ProjDepthPx * Math.sin(stage2Rad3),
  };

  const act3Stage1Connected = Math.abs(act3SunDeg - config.act3Stage1SunDeg) <= tol3;
  const act3Stage2Connected = Math.abs(act3SunDeg - config.act3Stage2SunDeg) <= tol3;
  const act3Magnet = computeMagneticSunAngle(3, act3SunDeg, { release: false }, config);
  const act3ShadowTx = computeAct3PineShadowTransform(act3SunDeg, null, config);
  const sampleAct3Stage1YAtLocalU = (localU) =>
    act3ShadowTx.sampleWalkablePineSpineY(localU * config.panelWidth);
  const sampleAct3Stage2YAtLocalU = (localU) =>
    act3ShadowTx.sampleWalkablePineSpineY(localU * config.panelWidth);

  // === Act 4 Chapter 2 《灯 · 夜渡》 Point-Light Radial Magnification Optics ===
  const lanternHungOnPole = Boolean(state.lanternHungOnPole);
  const act4Ferry = computePointLightFerryProjection(
    {
      u: state.act4LanternU ?? config.act4LanternInitialUV.u,
      v: state.act4LanternV ?? config.act4LanternInitialUV.v,
    },
    lanternHungOnPole,
    config
  );

  // === Reachable Intervals along 4-Act Y-Graph (Root `s = 0` at Act 3 `P_low`) ===
  const sAct2East = GRAPH_LANDMARKS.act2EastRavine.s;
  const sAct2West = GRAPH_LANDMARKS.act2WestRavine.s;
  const sAct3East = GRAPH_LANDMARKS.act3EastEntry.s;
  const sSpineMax = SPINE_TABLE.lengthPx;
  const sUpperMax = UPPER_TABLE.lengthPx;
  const sPlowSolidLip = 11.0;

  const curBranch = normalizeBranchId(state.branch);
  const curS = clamp(state.s ?? sSpineMax, 0, Y_GRAPH[curBranch].lengthPx);

  const partialEval = {
    act2: { sampleBridgeYAtLocalU: sampleAct2BridgeYAtLocalU },
    act3: {
      sampleStage1YAtLocalU: sampleAct3Stage1YAtLocalU,
      sampleStage2YAtLocalU: sampleAct3Stage2YAtLocalU,
    },
    act4: act4Ferry,
  };
  const rawPos = sampleGraphPosition({ branch: curBranch, s: curS }, partialEval, config);

  const atLowerPavilion =
    curBranch === 'lower' && Math.abs(curS - S_LOWER_PAVILION) <= 20.0;
  const retrievedLantern = Boolean(state.hasLantern || lanternHungOnPole || atLowerPavilion);
  // Carrying lantern in hand = retrieved AND NOT currently hung on Chapter 2's bamboo pole!
  const carryingLanternInHand = Boolean(retrievedLantern && !lanternHungOnPole);

  const ch1GoalWorld = actUvToWorld(3, config.act3GoalUV.u, config.act3GoalUV.v, config);
  const distToCh1GoalPx = Math.hypot(rawPos.x - ch1GoalWorld.x, rawPos.y - ch1GoalWorld.y);
  const isAtCh1Goal =
    curBranch === 'upper' &&
    (distToCh1GoalPx <= config.goalReachRadiusPx || curS >= UPPER_TABLE.lengthPx - 2.5);
  const ch1GoalSealed = Boolean(state.ch1GoalSealed || (isAtCh1Goal && retrievedLantern));

  // Maximum reachable `s` along `'lower'` once `P_low` is accessible:
  //  - Before Ch.1 High Pavilion is sealed: stops inside Act 3 Left Low Pavilion (`S_LOWER_PAVILION`)
  //  - After Ch.1 High Pavilion is sealed: unlocks Seam 3->4 all the way to Act 4 East Bank brink (`S_ACT4_EAST_BRINK`),
  //    and once the point-light magnified arch shadow connects (`act4Ferry.bridgeConnected`), reaches `S_ACT4_PAVILION_GOAL`!
  const unlockedLowerMaxFromEast = !ch1GoalSealed
    ? S_LOWER_PAVILION
    : act4Ferry.bridgeConnected
      ? S_ACT4_PAVILION_GOAL
      : S_ACT4_EAST_BRINK;

  const onWestOfAct4River = curBranch === 'lower' && curS > S_ACT4_WEST_BRINK - 0.5;
  const onEastOfAct2Ravine = curBranch === 'spine' && curS >= sAct2East - 0.5;
  const onUpperAboveGap = curBranch === 'upper' && curS > S_UPPER_GAP_START + 0.5;
  const onWestLowPavilionOrAct4East =
    (curBranch === 'lower' && !onWestOfAct4River) ||
    (curBranch === 'spine' && curS <= sPlowSolidLip + 0.5) ||
    (curBranch === 'upper' && curS <= S_UPPER_GAP_START + 0.5);

  let spineReachableMinS = 0;
  let spineReachableMaxS = sSpineMax;
  let upperReachableMinS = 0;
  let upperReachableMaxS = 0;
  let lowerReachableMinS = 0;
  let lowerReachableMaxS = 0;
  let canEnterLowerPavilion = false;

  if (onWestOfAct4River) {
    // Zone E: On Chapter 2 West Bank islet / Isolated River Pavilion
    canEnterLowerPavilion = true;
    lowerReachableMaxS = S_ACT4_PAVILION_GOAL;
    if (act4Ferry.bridgeConnected) {
      lowerReachableMinS = 0;
      upperReachableMinS = 0;
      upperReachableMaxS = act3Stage2Connected ? sUpperMax : S_UPPER_GAP_START;
      spineReachableMinS = 0;
      spineReachableMaxS = act3Stage1Connected
        ? act2BridgeConnected
          ? sSpineMax
          : sAct2West
        : sPlowSolidLip;
    } else {
      lowerReachableMinS = S_ACT4_WEST_BRINK;
      upperReachableMaxS = 0;
      spineReachableMaxS = 0;
    }
  } else if (onUpperAboveGap) {
    // Zone D: On or above Act 3 Stage-2 cloud-mist stair gap
    upperReachableMaxS = sUpperMax;
    if (act3Stage2Connected) {
      upperReachableMinS = 0;
      canEnterLowerPavilion = true;
      lowerReachableMinS = 0;
      lowerReachableMaxS = unlockedLowerMaxFromEast;
      spineReachableMinS = 0;
      spineReachableMaxS = act3Stage1Connected
        ? act2BridgeConnected
          ? sSpineMax
          : sAct2West
        : sPlowSolidLip;
    } else {
      upperReachableMinS = S_UPPER_JUNCTION;
      canEnterLowerPavilion = false;
      lowerReachableMaxS = 0;
      spineReachableMaxS = 0;
    }
  } else if (onWestLowPavilionOrAct4East) {
    // Zone C: On Act 3 West Low Pavilion stone OR Chapter 2 East Bank stone pier
    canEnterLowerPavilion = true;
    lowerReachableMinS = 0;
    lowerReachableMaxS = unlockedLowerMaxFromEast;
    upperReachableMinS = 0;
    upperReachableMaxS = act3Stage2Connected ? sUpperMax : S_UPPER_GAP_START;
    spineReachableMinS = 0;
    spineReachableMaxS = act3Stage1Connected
      ? act2BridgeConnected
        ? sSpineMax
        : sAct2West
      : sPlowSolidLip;
  } else if (onEastOfAct2Ravine) {
    // Zone A: East of Act 2 ravine (Act 1 or Act 2 East approach)
    spineReachableMaxS = sSpineMax;
    if (!act2BridgeConnected) {
      spineReachableMinS = sAct2East;
      canEnterLowerPavilion = false;
      lowerReachableMaxS = 0;
      upperReachableMaxS = 0;
    } else {
      spineReachableMinS = act3Stage1Connected ? 0 : sAct3East;
      canEnterLowerPavilion = act3Stage1Connected;
      lowerReachableMaxS = act3Stage1Connected ? unlockedLowerMaxFromEast : 0;
      upperReachableMaxS = act3Stage1Connected
        ? act3Stage2Connected
          ? sUpperMax
          : S_UPPER_GAP_START
        : 0;
    }
  } else {
    // Zone B: Between Act 2 West Ravine and Act 3 East Cliff
    spineReachableMaxS = act2BridgeConnected ? sSpineMax : sAct2West;
    spineReachableMinS = act3Stage1Connected ? 0 : sAct3East;
    canEnterLowerPavilion = act3Stage1Connected;
    lowerReachableMaxS = act3Stage1Connected ? unlockedLowerMaxFromEast : 0;
    upperReachableMaxS = act3Stage1Connected
      ? act3Stage2Connected
        ? sUpperMax
        : S_UPPER_GAP_START
      : 0;
  }

  const pos = rawPos;
  const ch2GoalWorld = actUvToWorld(4, config.act4PavilionGoalUV.u, config.act4PavilionGoalUV.v, config);
  const distToCh2GoalPx = Math.hypot(pos.x - ch2GoalWorld.x, pos.y - ch2GoalWorld.y);
  const isAtCh2Goal =
    curBranch === 'lower' &&
    (distToCh2GoalPx <= config.goalReachRadiusPx || curS >= S_ACT4_PAVILION_GOAL - 2.5);
  const ch2GoalSealed = Boolean(
    state.ch2GoalSealed || state.goalSealed || (isAtCh2Goal && lanternHungOnPole)
  );

  // Explicit world-X & branch shadow-bridge intervals checked via `bridgeSafetyLock.mjs`
  const act2BridgeWorldMinX = actUvToWorld(2, 0.412, 0.626, config).x;
  const act2BridgeWorldMaxX = actUvToWorld(2, 0.582, 0.622, config).x;
  const act3Stage1WorldMinX = actUvToWorld(3, 0.495, 0.630, config).x;
  const act3Stage1WorldMaxX = actUvToWorld(3, 0.802, 0.638, config).x;
  const act4RiverWorldMinX = actUvToWorld(4, 0.302, 0.666, config).x;
  const act4RiverWorldMaxX = actUvToWorld(4, 0.624, 0.656, config).x;

  const onAct2RavineBridge =
    curBranch === 'spine' &&
    isTravelerOnShadowBridge(pos.x, [{ minX: act2BridgeWorldMinX + 16, maxX: act2BridgeWorldMaxX - 16 }], 14);
  const onAct3Stage1Bridge =
    curBranch === 'spine' &&
    isTravelerOnShadowBridge(pos.x, [{ minX: act3Stage1WorldMinX + 20, maxX: act3Stage1WorldMaxX - 16 }], 14);
  const onAct3Stage2Bridge =
    curBranch === 'upper' && curS > S_UPPER_GAP_START + 1.2 && curS < S_UPPER_JUNCTION - 1.2;
  const onAct4RiverBridge =
    curBranch === 'lower' &&
    curS > S_ACT4_EAST_BRINK + 1.5 &&
    curS < S_ACT4_WEST_BRINK - 1.5 &&
    isTravelerOnShadowBridge(pos.x, [{ minX: act4RiverWorldMinX + 14, maxX: act4RiverWorldMaxX - 14 }], 14);

  const nearAct4Pole =
    curBranch === 'lower' &&
    pos.act === 4 &&
    Math.abs(pos.u - config.act4PoleStandUV.u) <= config.act4PoleInteractMaxDistU &&
    pos.u >= 0.625;

  const isSolved = Boolean(ch1GoalSealed && lanternHungOnPole && (ch2GoalSealed || isAtCh2Goal));
  const targetCameraX = computeTargetCameraX(pos.x, config);

  const sun2Uv = actSunAngleToLocalUv(2, act2SunDeg, config);
  const sun3Uv = actSunAngleToLocalUv(3, act3SunDeg, config);

  const travelerInfo = {
    ...pos,
    facing: state.facing || -1,
    hasLantern: carryingLanternInHand, // Visual sprite state: carrying lantern in hand vs emptyhand!
    retrievedLantern,
    lanternHungOnPole,
    nearAct4Pole,
    atLowerPavilion,
    onWestSolidStone: (pos.act === 3 && pos.u <= config.westSolidStoneMaxU) || pos.act === 4,
    onAct2RavineBridge,
    onAct3Stage1Bridge,
    onAct3Stage2Bridge,
    onAct4RiverBridge,
    onAct3CliffBridge: onAct3Stage1Bridge || onAct3Stage2Bridge,
    onShadowBridge:
      onAct2RavineBridge || onAct3Stage1Bridge || onAct3Stage2Bridge || onAct4RiverBridge,
  };
  travelerInfo.surface = getFootstepSurfaceAtPosition(travelerInfo);

  return {
    activeAct: pos.act,
    targetCameraX,
    act2: {
      sunAngleDeg: act2SunDeg,
      sunLocalUv: sun2Uv,
      sunWorld: actUvToWorld(2, sun2Uv.u, sun2Uv.v, config),
      rayPx: act2RayPx,
      shiftPx: act2ShiftPx,
      targetShiftPx: act2TargetShiftPx,
      bridgeConnected: act2BridgeConnected,
      inSnapZone: act2Magnet.inSnapZone,
      magnetStrength: act2Magnet.magnetStrength,
      nearestSweetDeg: act2Magnet.targetDeg,
      shadowTransform: act2ShadowTx,
      sampleBridgeYAtLocalU: sampleAct2BridgeYAtLocalU,
    },
    act3: {
      sunAngleDeg: act3SunDeg,
      sunLocalUv: sun3Uv,
      sunWorld: actUvToWorld(3, sun3Uv.u, sun3Uv.v, config),
      rayPx: act3RayPx,
      shiftPx: act3ShiftPx,
      stage1ShiftPx: act3Stage1ShiftPx,
      stage2ShiftPx: act3Stage2ShiftPx,
      stage1Connected: act3Stage1Connected,
      stage2Connected: act3Stage2Connected,
      bridgeConnected: act3Stage1Connected || act3Stage2Connected,
      activeStage: act3Stage2Connected ? 2 : act3Stage1Connected ? 1 : 0,
      inSnapZone: act3Magnet.inSnapZone,
      magnetStrength: act3Magnet.magnetStrength,
      nearestSweetDeg: act3Magnet.targetDeg,
      shadowTransform: act3ShadowTx,
      sampleStage1YAtLocalU: sampleAct3Stage1YAtLocalU,
      sampleStage2YAtLocalU: sampleAct3Stage2YAtLocalU,
    },
    act4: act4Ferry,
    spineReachableMinS,
    spineReachableMaxS,
    upperReachableMinS,
    upperReachableMaxS,
    lowerReachableMinS,
    lowerReachableMaxS,
    canEnterLowerPavilion,
    canEnterWestStairs: canEnterLowerPavilion || upperReachableMaxS > 0,
    traveler: travelerInfo,
    ch1GoalSealed,
    ch2GoalSealed,
    isAtCh1Goal,
    isAtCh2Goal,
    isAtGoal: isAtCh2Goal,
    isSolved,
  };
}

/**
 * Compute optical guide rays for Chapter 1 (parallel sun rays) and Chapter 2 (diverging radial point-light rays!).
 */
export function computeLightRays(evaluation, config = SCROLL_CONFIG) {
  const rays = [];

  // Act 2 parallel sun rays
  const sun2 = evaluation.act2.sunLocalUv;
  const shift2U = evaluation.act2.shiftPx.dx / config.panelWidth;
  const shift2V = evaluation.act2.shiftPx.dy / config.canvasHeight;
  for (const occPt of [
    { u: 0.495, v: 0.452 },
    { u: 0.562, v: 0.445 },
    { u: 0.640, v: 0.442 },
  ]) {
    const shadowPt = { u: occPt.u + shift2U, v: occPt.v + shift2V };
    rays.push({
      act: 2,
      kind: 'parallel',
      from: sun2,
      occluder: occPt,
      to: shadowPt,
      du: shadowPt.u - occPt.u,
      dv: shadowPt.v - occPt.v,
      sunAboveOccluder: sun2.v < occPt.v,
      occluderAboveShadow: occPt.v < shadowPt.v,
    });
  }

  // Act 3 parallel sun rays through Pure Wet-Ink Right Welcoming Pine
  const sun3 = evaluation.act3.sunLocalUv;
  const shift3U = evaluation.act3.shiftPx.dx / config.panelWidth;
  const shift3V = evaluation.act3.shiftPx.dy / config.canvasHeight;
  for (const occPt of [
    { u: 0.635, v: 0.328 },
    { u: 0.748, v: 0.322 },
    { u: 0.855, v: 0.336 },
  ]) {
    const shadowPt = { u: occPt.u + shift3U, v: occPt.v + shift3V };
    rays.push({
      act: 3,
      kind: 'parallel',
      from: sun3,
      occluder: occPt,
      to: shadowPt,
      du: shadowPt.u - occPt.u,
      dv: shadowPt.v - occPt.v,
      sunAboveOccluder: sun3.v < occPt.v,
      occluderAboveShadow: occPt.v < shadowPt.v,
    });
  }

  // Act 4 Chapter 2 radial diverging point-light rays (`L -> miniature arch/willow -> magnified river shadow`)
  if (evaluation.act4 && evaluation.act4.lanternHungOnPole) {
    const L = evaluation.act4.lanternLocalUv;
    const shStart = evaluation.act4.shadowStartLocalUv;
    const shEnd = evaluation.act4.shadowEndLocalUv;
    const samplePts = [
      { occ: { u: 0.692, v: 0.586 }, to: { u: shStart.u - 0.02, v: shStart.v - 0.004 } },
      { occ: { u: 0.662, v: 0.558 }, to: { u: (shStart.u + shEnd.u) * 0.5, v: (shStart.v + shEnd.v) * 0.5 - 0.022 } },
      { occ: { u: 0.625, v: 0.582 }, to: { u: shEnd.u, v: shEnd.v } },
    ];
    for (const sp of samplePts) {
      rays.push({
        act: 4,
        kind: 'point_radial',
        from: L,
        occluder: sp.occ,
        to: sp.to,
        du: sp.to.u - sp.occ.u,
        dv: sp.to.v - sp.occ.v,
        sunAboveOccluder: L.v < sp.occ.v,
        occluderAboveShadow: sp.occ.v < sp.to.v,
      });
    }
  }

  return rays;
}

/**
 * Strict Bridge Safety Lock (`bridgeSafetyLock.mjs` `evaluateSunDragAttempt`):
 *  - Whenever the traveler is standing or mid-walk on ANY shadow bridge in Act 2, Act 3 (Stage 1 or 2),
 *    or Act 4 (Chapter 2 River Magnified Bridge), locks the corresponding light source 100% immovably!
 */
export function isSunSafeForTraveler(state, act, proposedSunDeg, config = SCROLL_CONFIG) {
  const evNow = evaluateScrollState(state, config);

  if (act === 2) {
    const activeBridges = evNow.act2.bridgeConnected
      ? [
          {
            minX: actUvToWorld(2, 0.412, 0.626, config).x + 16,
            maxX: actUvToWorld(2, 0.582, 0.622, config).x - 16,
            sweetSpotAngleDeg: config.act2TargetSunDeg,
            toleranceDeg: config.act2SunToleranceDeg,
          },
        ]
      : [];
    const attempt = evaluateSunDragAttempt({
      travelerX: evNow.traveler.branch === 'spine' ? evNow.traveler.x : -9999,
      activeBridges,
      requestedSunAngle: proposedSunDeg,
      currentSunAngle: evNow.act2.sunAngleDeg,
      safetyMarginPx: 14,
    });
    if (!attempt.allowed) return false;
    return true;
  }

  if (act === 3) {
    if (evNow.traveler.branch === 'spine') {
      const activeBridges = evNow.act3.stage1Connected
        ? [
            {
              minX: actUvToWorld(3, 0.495, 0.630, config).x + 20,
              maxX: actUvToWorld(3, 0.802, 0.638, config).x - 16,
              sweetSpotAngleDeg: config.act3Stage1SunDeg,
              toleranceDeg: config.act3SunToleranceDeg,
            },
          ]
        : [];
      const attempt = evaluateSunDragAttempt({
        travelerX: evNow.traveler.x,
        activeBridges,
        requestedSunAngle: proposedSunDeg,
        currentSunAngle: evNow.act3.sunAngleDeg,
        safetyMarginPx: 14,
      });
      if (!attempt.allowed) return false;
    }
    if (evNow.traveler.onAct3Stage2Bridge) {
      const attempt = evaluateSunDragAttempt({
        travelerX: evNow.traveler.s,
        activeBridges: evNow.act3.stage2Connected
          ? [
              {
                minX: S_UPPER_GAP_START + 1.2,
                maxX: S_UPPER_JUNCTION - 1.2,
                sweetSpotAngleDeg: config.act3Stage2SunDeg,
                toleranceDeg: config.act3SunToleranceDeg,
              },
            ]
          : [],
        requestedSunAngle: proposedSunDeg,
        currentSunAngle: evNow.act3.sunAngleDeg,
        safetyMarginPx: 1.0,
      });
      if (!attempt.allowed) return false;
    }
    return true;
  }

  return true;
}

export function clampSunForTraveler(state, act, proposedSunDeg, config = SCROLL_CONFIG) {
  const minDeg = act === 2 ? config.act2SunMinDeg : config.act3SunMinDeg;
  const maxDeg = act === 2 ? config.act2SunMaxDeg : config.act3SunMaxDeg;
  const curDeg = act === 2 ? state.act2SunAngleDeg : state.act3SunAngleDeg;
  const clamped = clamp(proposedSunDeg, minDeg, maxDeg);

  if (!isSunSafeForTraveler(state, act, clamped, config)) {
    return {
      sunAngleDeg: curDeg,
      protectedClamp: true,
      lockedByBridgeSafety: true,
    };
  }
  return { sunAngleDeg: clamped, protectedClamp: false, lockedByBridgeSafety: false };
}

/**
 * Strict Bridge Safety Lock (`evaluateSunDragAttempt`) for Chapter 2's Bamboo-Pole Point-Light Lantern!
 * While the traveler is on the cold-river magnified arch shadow bridge (`u ∈ (0.302, 0.632)`),
 * the hanging Cinnabar Palace Lantern CANNOT be dragged away or unhooked (`allowed: false`)!
 */
export function evaluatePoleLanternDragAttempt(
  state,
  proposedU,
  proposedV,
  { travelerTargetS = null } = {},
  config = SCROLL_CONFIG
) {
  const evNow = evaluateScrollState(state, config);
  const clampedU = clamp(proposedU, config.act4LanternMinU, config.act4LanternMaxU);
  const clampedV = clamp(proposedV, config.act4LanternMinV, config.act4LanternMaxV);

  const riverMinX = actUvToWorld(4, 0.302, 0.666, config).x + 14;
  const riverMaxX = actUvToWorld(4, 0.624, 0.656, config).x - 14;
  const activeBridges = evNow.act4.bridgeConnected
    ? [{ minX: riverMinX, maxX: riverMaxX }]
    : [];

  const attempt = evaluateSunDragAttempt({
    travelerX: evNow.traveler.branch === 'lower' && evNow.traveler.act === 4 ? evNow.traveler.x : -9999,
    activeBridges,
    requestedSunAngle: 1,
    currentSunAngle: 0,
    safetyMarginPx: 14,
  });

  if (!attempt.allowed || evNow.traveler.onAct4RiverBridge) {
    return {
      allowed: false,
      u: state.act4LanternU,
      v: state.act4LanternV,
      protectedClamp: true,
      reason: 'on_shadow_bridge',
      rippleWarningAt: { act: 4, u: evNow.traveler.u, v: evNow.traveler.v },
      clampedTargetS: travelerTargetS,
    };
  }

  // If moving the lantern disconnects the river bridge while an auto-walk target across the river was queued,
  // clamp targetS cleanly to the solid East/West river brink!
  const nextProj = computePointLightFerryProjection({ u: clampedU, v: clampedV }, state.lanternHungOnPole, config);
  let clampedTargetS = travelerTargetS;
  let targetClamped = false;
  if (
    !nextProj.bridgeConnected &&
    evNow.traveler.branch === 'lower' &&
    Number.isFinite(travelerTargetS)
  ) {
    if (evNow.traveler.s <= S_ACT4_EAST_BRINK + 1.0 && travelerTargetS > S_ACT4_EAST_BRINK) {
      clampedTargetS = S_ACT4_EAST_BRINK;
      targetClamped = true;
    } else if (evNow.traveler.s >= S_ACT4_WEST_BRINK - 1.0 && travelerTargetS < S_ACT4_WEST_BRINK) {
      clampedTargetS = S_ACT4_WEST_BRINK;
      targetClamped = true;
    }
  }

  return {
    allowed: true,
    u: clampedU,
    v: clampedV,
    protectedClamp: false,
    reason: targetClamped ? 'target_clamped_to_brink' : 'ok',
    rippleWarningAt: null,
    clampedTargetS,
    targetClamped,
  };
}

/**
 * Per-frame zero-air-walk invariant check (`enforceWalkableGroundPerFrame`) across all 4 acts!
 */
export function enforceScrollWalkableGround(state, targetS = null, config = SCROLL_CONFIG) {
  const ev = evaluateScrollState(state, config);
  const bId = normalizeBranchId(state.branch);
  let minS = 0;
  let maxS = Y_GRAPH[bId].lengthPx;
  if (bId === 'spine') {
    minS = ev.spineReachableMinS;
    maxS = ev.spineReachableMaxS;
  } else if (bId === 'upper') {
    minS = ev.upperReachableMinS;
    maxS = ev.upperReachableMaxS;
  } else if (bId === 'lower') {
    minS = ev.lowerReachableMinS;
    maxS = ev.lowerReachableMaxS;
  }

  const guard = enforceWalkableGroundPerFrame({
    travelerX: state.s,
    travelerTargetX: targetS ?? state.s,
    isSegmentConnectedAtX: (sVal) => sVal >= minS - 0.5 && sVal <= maxS + 0.5,
    findNearestSafeBrinkX: (sVal) => clamp(sVal, minS, maxS),
  });

  if (guard.snapped) {
    return {
      snapped: true,
      state: { ...state, s: guard.travelerX },
      targetS: guard.travelerTargetX,
    };
  }
  return { snapped: false, state, targetS: targetS ?? state.s };
}

export function planTreeRoute(fromCursor, toCursor, evaluation) {
  const startBranch = normalizeBranchId(fromCursor.branch);
  const startS = clamp(fromCursor.s, 0, Y_GRAPH[startBranch].lengthPx);
  const endBranch = normalizeBranchId(toCursor.branch);
  const rawEndS = clamp(toCursor.s, 0, Y_GRAPH[endBranch].lengthPx);

  const rawSegments = [];
  if (startBranch === endBranch) {
    rawSegments.push({ branch: startBranch, fromS: startS, toS: rawEndS });
  } else {
    rawSegments.push({ branch: startBranch, fromS: startS, toS: 0 });
    rawSegments.push({ branch: endBranch, fromS: 0, toS: rawEndS });
  }

  const validSegments = [];
  let blockedByGap = false;

  for (const seg of rawSegments) {
    let minS = 0;
    let maxS = Y_GRAPH[seg.branch].lengthPx;
    if (seg.branch === 'spine') {
      minS = evaluation.spineReachableMinS;
      maxS = evaluation.spineReachableMaxS;
    } else if (seg.branch === 'upper') {
      minS = evaluation.upperReachableMinS;
      maxS = evaluation.upperReachableMaxS;
    } else if (seg.branch === 'lower') {
      if (!evaluation.canEnterLowerPavilion) {
        blockedByGap = true;
        break;
      }
      minS = evaluation.lowerReachableMinS;
      maxS = evaluation.lowerReachableMaxS;
    }

    if (maxS < minS - 1e-6 || seg.fromS < minS - 0.6 || seg.fromS > maxS + 0.6) {
      blockedByGap = true;
      break;
    }

    let clampedTo = seg.toS;
    if (clampedTo < minS) {
      clampedTo = minS;
      blockedByGap = true;
    } else if (clampedTo > maxS) {
      clampedTo = maxS;
      blockedByGap = true;
    }

    if (Math.abs(clampedTo - seg.fromS) > 1e-4) {
      validSegments.push({ branch: seg.branch, fromS: seg.fromS, toS: clampedTo });
    }
    if (blockedByGap) break;
  }

  const lastSeg = validSegments[validSegments.length - 1];
  const finalCursor = lastSeg
    ? { branch: lastSeg.branch, s: lastSeg.toS }
    : { branch: startBranch, s: startS };

  return {
    segments: validSegments,
    finalCursor,
    blockedByCliff: blockedByGap,
    blockedByGap,
  };
}

/**
 * Discrete state-transition helper for unit tests & 4-Act BFS Solver (`tools/solve.mjs`).
 */
export function tryApplyScrollAction(state, action, config = SCROLL_CONFIG) {
  const ev = evaluateScrollState(state, config);

  if (action.type === 'sunAct2' || (action.type === 'sun' && action.act === 2)) {
    if (!action.force && ev.activeAct === 1) {
      return { ok: false, reason: 'act2_not_entered_yet' };
    }
    const rawDeg = clamp(action.sunAngleDeg, config.act2SunMinDeg, config.act2SunMaxDeg);
    const nextSun = action.magneticRelease
      ? computeMagneticSunAngle(2, rawDeg, { release: true }, config).sunAngleDeg
      : rawDeg;
    if (!isSunSafeForTraveler(state, 2, nextSun, config)) {
      return {
        ok: false,
        reason: 'shadow_underfoot_lost',
        clamped: clampSunForTraveler(state, 2, nextSun, config),
      };
    }
    const nextState = { ...state, act2SunAngleDeg: nextSun };
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  if (action.type === 'sunAct3' || (action.type === 'sun' && (action.act === 3 || action.act === undefined))) {
    if (!action.force && ev.activeAct !== 3) {
      return { ok: false, reason: 'act3_not_entered_yet' };
    }
    const rawDeg = clamp(action.sunAngleDeg, config.act3SunMinDeg, config.act3SunMaxDeg);
    const nextSun = action.magneticRelease
      ? computeMagneticSunAngle(3, rawDeg, { release: true }, config).sunAngleDeg
      : rawDeg;
    if (!isSunSafeForTraveler(state, 3, nextSun, config)) {
      return {
        ok: false,
        reason: 'shadow_underfoot_lost',
        clamped: clampSunForTraveler(state, 3, nextSun, config),
      };
    }
    const nextState = { ...state, act3SunAngleDeg: nextSun };
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  if (action.type === 'hangLantern') {
    if (state.lanternHungOnPole) {
      return { ok: false, reason: 'already_hung' };
    }
    if (!ev.traveler.retrievedLantern || !state.hasLantern) {
      return { ok: false, reason: 'missing_lantern' };
    }
    if (!action.force && (ev.activeAct !== 4 || !ev.traveler.nearAct4Pole)) {
      return { ok: false, reason: 'not_near_bamboo_pole' };
    }
    const initU = action.u ?? config.act4LanternInitialUV.u;
    const initV = action.v ?? config.act4LanternInitialUV.v;
    const nextState = {
      ...state,
      lanternHungOnPole: true,
      act4LanternU: clamp(initU, config.act4LanternMinU, config.act4LanternMaxU),
      act4LanternV: clamp(initV, config.act4LanternMinV, config.act4LanternMaxV),
    };
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  if (action.type === 'movePoleLantern') {
    if (!state.lanternHungOnPole) {
      return { ok: false, reason: 'lantern_not_hung_on_pole' };
    }
    if (!action.force && ev.activeAct !== 4) {
      return { ok: false, reason: 'not_in_act4' };
    }
    const targetUv = action.magneticRelease
      ? computeMagneticPoleLanternUv(action.u, action.v, { release: true }, config)
      : {
          u: clamp(action.u, config.act4LanternMinU, config.act4LanternMaxU),
          v: clamp(action.v, config.act4LanternMinV, config.act4LanternMaxV),
        };
    const safe = evaluatePoleLanternDragAttempt(state, targetUv.u, targetUv.v, {}, config);
    if (!safe.allowed) {
      return {
        ok: false,
        reason: 'shadow_underfoot_lost',
        clamped: safe,
      };
    }
    const nextState = {
      ...state,
      act4LanternU: safe.u,
      act4LanternV: safe.v,
    };
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  if (action.type === 'jumpAct') {
    const nextState = createActJumpState(action.act, config);
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  if (action.type === 'move') {
    const bId = normalizeBranchId(action.branch);
    if (!Y_GRAPH[bId]) {
      return { ok: false, reason: 'invalid_branch' };
    }
    const targetCursor = {
      branch: bId,
      s: clamp(action.s, 0, Y_GRAPH[bId].lengthPx),
    };

    const plan = planTreeRoute({ branch: state.branch, s: state.s }, targetCursor, ev);
    if (
      plan.blockedByGap &&
      (plan.finalCursor.branch !== targetCursor.branch ||
        Math.abs(plan.finalCursor.s - targetCursor.s) > 0.5)
    ) {
      return {
        ok: false,
        reason: 'unreachable_across_gap',
        stoppedAt: plan.finalCursor,
      };
    }

    const endSample = sampleGraphPosition(plan.finalCursor, ev, config);
    const lastSeg = plan.segments[plan.segments.length - 1];
    let facing = state.facing;
    if (lastSeg) {
      const dirSign = lastSeg.toS >= lastSeg.fromS ? 1 : -1;
      const dx = endSample.tangentX * dirSign;
      if (Math.abs(dx) > 0.05) facing = dx > 0 ? 1 : -1;
    }

    // Check if traveler visited or passed through Act 3 Left Low Pavilion `(s = S_LOWER_PAVILION)`
    let passedLowPavilion = isCursorInsideLowerPavilion(plan.finalCursor);
    if (!passedLowPavilion) {
      for (const seg of plan.segments) {
        if (seg.branch === 'lower') {
          const lo = Math.min(seg.fromS, seg.toS);
          const hi = Math.max(seg.fromS, seg.toS);
          if (S_LOWER_PAVILION >= lo - 2.0 && S_LOWER_PAVILION <= hi + 2.0) {
            passedLowPavilion = true;
            break;
          }
        }
      }
    }

    const pickedUpLantern =
      Boolean(state.hasLantern) || (!action.forbidLanternPickup && passedLowPavilion);

    let nextState = {
      ...state,
      hasLantern: pickedUpLantern,
      branch: plan.finalCursor.branch,
      s: plan.finalCursor.s,
      facing,
    };
    const nextEv = evaluateScrollState(nextState, config);
    if (nextEv.isAtCh1Goal && pickedUpLantern) {
      nextState = { ...nextState, ch1GoalSealed: true };
    }
    if (nextEv.isAtCh2Goal && nextState.lanternHungOnPole) {
      nextState = { ...nextState, ch2GoalSealed: true, goalSealed: true };
    }
    return {
      ok: true,
      state: nextState,
      evaluation: evaluateScrollState(nextState, config),
    };
  }

  return { ok: false, reason: 'unknown_action' };
}
