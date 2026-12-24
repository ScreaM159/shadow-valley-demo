// Pure 3D Optical Projection, Curved Bamboo-Pole Point-Light Geometry, Walkable Path & Bridge Safety Lock
// for 《影谷长卷》 Three.js Milestone 1 — 卷三·秋 3-1《渡 · 一篷化虹桥》 (`src/threejs/hanjiangLogic.mjs`)
//
// Strictly follows the First Law of Shadow Valley:
//  - ZERO miniature stone arch props (`零迷你小石拱`)!
//  - Uses ONLY a natural, human-scale weathered bamboo-hooded skiff (`半搁浅破旧竹编乌篷小舟`, 4.30m hull, 2.85m canopy)
//    wedged into East Bank shoal boulders (`船底半陷滩石、船帮破损不可航行`).
//  - Computes the walkable 3D cross-river arch bridge EVERY FRAME directly from true 3D central point-light rays
//    `R(t) = L + t * (C(u) - L)` cast from the Cinnabar Palace Lantern through the 3D Wupeng bamboo canopy!

import { clamp, smoothstep, hermite01 } from '../logic/ik2d.mjs';

export const HANJIANG_3D_CONFIG = Object.freeze({
  // World coordinate convention: 1 unit = 1 meter (+X East, -X West, +Y Up, +Z South/Viewer, -Z North/Horizon)
  waterLevelY: 0.0,
  eastBrinkX: 4.10,
  eastBrinkY: 0.40,
  westBrinkX: -4.60,
  westBrinkY: 0.62,
  pavilionCenterX: -6.55,
  pavilionFloorY: 0.84,
  pavilionSealX: -6.58,
  pavilionFrontPillarZ: 1.04,
  pavilionHalfSpanX: 1.06,

  // Natural 1:1 scale weathered Wupeng Skiff (`半搁浅破旧竹编乌篷小舟`) on East Bank shoal rocks (`z ≈ +1.40m`)
  wupengBoat: Object.freeze({
    hullSternX: 5.78,
    hullBowX: 1.48,
    canopyEastX: 5.05,
    canopyWestX: 2.20,
    canopyLengthM: 2.85,
    canopyHalfWidthZ: 0.58,
    canopyCenterZ: 1.40,
    canopyYawZDelta: 0.08, // subtle natural stranded angle: East rim z=1.36m -> West rim z=1.44m
    canopyEastRimY: 0.56,
    canopyWestRimY: 0.57,
    canopyCrownRiseY: 0.565, // crown reaches y = 1.130m
    hullRollRad: 0.185,      // ~10.6 deg stranded tilt toward shore rocks
    hullPitchRad: 0.095,     // ~5.4 deg bow-up onto shoal boulders
  }),

  // Curved Bamboo Lantern Pole (`弯竹挑灯竿`) 3D cubic Bezier / Catmull control points (`poleT: 0.0 far -> 1.0 near boat`)
  bambooPole: Object.freeze({
    baseRoot: Object.freeze({ x: 6.72, y: 0.42, z: 2.22 }),
    railPoints: Object.freeze([
      Object.freeze({ x: 5.30, y: 2.85, z: 2.18 }), // poleT = 0.00: High outer bamboo hook (`灯远初始挂点`)
      Object.freeze({ x: 5.38, y: 2.02, z: 2.15 }), // poleT = 0.33: Mid-upper bamboo arc
      Object.freeze({ x: 5.45, y: 1.18, z: 2.09 }), // poleT = 0.66: Lowering beside the East pier spit
      Object.freeze({ x: 5.48, y: 0.665, z: 2.04 }), // poleT = 1.00: Low close-up sweet spot beside Wupeng hood (`灯近甜点`)
    ]),
    sweetSpotMinT: 0.87,
    magneticSnapEnterT: 0.80,
    sweetSpotSnapT: 0.985,
    hangMaxDistM: 1.95, // Traveler must walk down East stairs near the bamboo pole stand (`x ≈ 5.45m`) to hang lantern
    poleStandX: 5.38,
  }),

  // Walk speeds & character scale in 3D meters (1.04 m/s = 38.4 world-px/s matches TravelerInkRig60FPS scholar gait 1:1!)
  travelerHeightM: 1.66,
  pxPerMeter: 36.94, // Maps 1.66m traveler height seamlessly to 61.32 world-px of `TravelerInkRig60FPS`
  walkCruiseSpeedMps: 1.04,
});

/**
 * Sample a point on the 3D Wupeng woven-bamboo canopy arch spine (`u ∈ [0, 1]`, 0 = East rim, 1 = West rim).
 */
export function sampleWupengCanopySpine3D(u) {
  const t = clamp(u, 0, 1);
  const b = HANJIANG_3D_CONFIG.wupengBoat;
  const x = b.canopyEastX + (b.canopyWestX - b.canopyEastX) * t;
  const baseY = b.canopyEastRimY + (b.canopyWestRimY - b.canopyEastRimY) * t;
  const archBell = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.82);
  const y = baseY + b.canopyCrownRiseY * archBell;
  const z = b.canopyCenterZ + (t - 0.5) * b.canopyYawZDelta;
  return { u: t, x, y, z, baseY, archBell };
}

/**
 * Evaluate the 3D lantern suspension rail along the curved bamboo pole (`poleT ∈ [0, 1]`).
 * Uses smooth cubic Bernstein interpolation across the 4 physical pole arc control points.
 */
export function sampleBambooPoleRail3D(poleT) {
  const t = clamp(poleT, 0, 1);
  const pts = HANJIANG_3D_CONFIG.bambooPole.railPoints;
  const it = 1 - t;
  const b0 = it * it * it;
  const b1 = 3 * it * it * t;
  const b2 = 3 * it * t * t;
  const b3 = t * t * t;
  return {
    poleT: t,
    x: b0 * pts[0].x + b1 * pts[1].x + b2 * pts[2].x + b3 * pts[3].x,
    y: b0 * pts[0].y + b1 * pts[1].y + b2 * pts[2].y + b3 * pts[3].y,
    z: b0 * pts[0].z + b1 * pts[1].z + b2 * pts[2].z + b3 * pts[3].z,
  };
}

/**
 * Compute True 3D Point-Light Central Ray Projection (`R(t) = L + t * (C(u) - L)`) of the Wupeng Boat Canopy!
 *
 * Physical behavior:
 *  - When `poleT ≈ 0.0` (high far lantern `Ly = 2.85m > Cy`), rays point downward onto the East shallow water `y = 0`,
 *    producing a compact ~3.56m local boat shadow puddle (`bridgeConnected = false`).
 *  - As `poleT -> 0.98` (lantern slides down & close beside the Wupeng canopy `Ly = 0.665m, Lz = 2.04m`),
 *    3D rays project outward & upward across the Cold-River Night-Mist Veil (`z = 0`), magnifying the 2.85m bamboo hood
 *    by ~3.12x (2.77x vs far shadow) into a monumental cross-river arched bridge from `x = +4.10m` to `x = -4.60m`!
 */
export function compute3DBoatCanopyProjection(lightPos3D, lanternHungOnPole = false, poleT = 0) {
  const b = HANJIANG_3D_CONFIG.wupengBoat;
  const N = 48;
  const mistSamples = [];
  const waterSamples = [];

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const c = sampleWupengCanopySpine3D(u);

    // 1. Intersection with Cold-River Mist Veil / Bridge Corridor (`z = 0`)
    const dz = lightPos3D.z - c.z;
    if (dz > 0.12) {
      const tMist = lightPos3D.z / dz; // Exact 3D central projection magnification factor M(u)!
      const px = lightPos3D.x + tMist * (c.x - lightPos3D.x);
      const py = lightPos3D.y + tMist * (c.y - lightPos3D.y);
      const pyBottom = lightPos3D.y + tMist * (c.baseY - 0.10 - lightPos3D.y);
      // Physical penumbra width grows linearly with `(M - 1) * lanternFlameRadius / distLightToCanopy`
      const distLC = Math.hypot(lightPos3D.x - c.x, lightPos3D.y - c.y, lightPos3D.z - c.z);
      const penumbraM = clamp(((tMist - 1.0) * 0.085) / Math.max(0.45, distLC), 0.02, 0.34);
      mistSamples.push({
        u,
        mag: tMist,
        x: px,
        y: py,
        yBottom: Math.min(py - 0.24, Math.max(-0.15, pyBottom)),
        z: 0.0,
        penumbraM,
        canopyPt: c,
      });
    }

    // 2. Intersection with Cold-River Water Plane (`y = 0`) for high-lantern water shadow puddle
    const dy = lightPos3D.y - c.y;
    if (dy > 0.08) {
      const tWater = lightPos3D.y / dy;
      if (tWater > 1.0 && tWater < 9.0) {
        waterSamples.push({
          u,
          mag: tWater,
          x: lightPos3D.x + tWater * (c.x - lightPos3D.x),
          y: 0.015,
          z: lightPos3D.z + tWater * (c.z - lightPos3D.z),
        });
      }
    }
  }

  // Evaluate visible shadow span in 3D:
  // When lantern is high (`Ly > canopyCrown`), shadow lands on water (`waterSamples`);
  // as lantern drops below canopy crown, shadow rises onto the river-mist veil (`mistSamples` with `y > 0.05m`).
  let activeMinX = b.canopyWestX;
  let activeMaxX = b.canopyEastX;
  let aboveWaterMistCount = 0;
  let crownY = 0;
  let meanRiverMag = 1.0;
  let magAcc = 0;
  let magCnt = 0;

  for (const ms of mistSamples) {
    if (ms.y > 0.06) {
      aboveWaterMistCount += 1;
      activeMinX = Math.min(activeMinX, ms.x);
      activeMaxX = Math.max(activeMaxX, ms.x);
      crownY = Math.max(crownY, ms.y);
      magAcc += ms.mag;
      magCnt += 1;
    }
  }

  let shadowMode = 'none';
  if (lanternHungOnPole) {
    if (aboveWaterMistCount >= 16 && crownY > 0.85) {
      shadowMode = 'mist_arch';
      meanRiverMag = magCnt > 0 ? magAcc / magCnt : 1.0;
    } else if (waterSamples.length >= 2) {
      shadowMode = 'water_puddle';
      activeMinX = Infinity;
      activeMaxX = -Infinity;
      let wMagAcc = 0;
      for (const ws of waterSamples) {
        activeMinX = Math.min(activeMinX, ws.x);
        activeMaxX = Math.max(activeMaxX, ws.x);
        wMagAcc += ws.mag;
      }
      meanRiverMag = wMagAcc / waterSamples.length;
    }
  }

  const shadowSpanM = lanternHungOnPole ? Math.max(0, activeMaxX - activeMinX) : 0;
  const canopyPhysicalSpanM = b.canopyLengthM; // 2.85m
  const magnificationVsCanopy = lanternHungOnPole
    ? Number((shadowMode === 'mist_arch' ? meanRiverMag : shadowSpanM / canopyPhysicalSpanM).toFixed(3))
    : 0;

  // Check whether the real-time 3D projected arch reaches cleanly from East Brink (+4.10m) to West Islet (-4.60m)
  const eastReachOk = mistSamples.length > 0 && mistSamples[0].x >= HANJIANG_3D_CONFIG.eastBrinkX - 0.16;
  const westReachOk =
    mistSamples.length > 0 && mistSamples[mistSamples.length - 1].x <= HANJIANG_3D_CONFIG.westBrinkX + 0.14;
  const archRiseOk = crownY >= 1.55 && crownY <= 2.65;
  const poleReady = lanternHungOnPole && poleT >= HANJIANG_3D_CONFIG.bambooPole.sweetSpotMinT;
  const bridgeConnected = Boolean(poleReady && shadowMode === 'mist_arch' && eastReachOk && westReachOk && archRiseOk);

  // Build real-time 3D walkable arch sampler directly from `mistSamples` (zero hardcoded horizontal line!)
  function sampleProjectedArchAtX(worldX) {
    const x = clamp(worldX, HANJIANG_3D_CONFIG.westBrinkX, HANJIANG_3D_CONFIG.eastBrinkX);
    const tCross =
      (HANJIANG_3D_CONFIG.eastBrinkX - x) /
      (HANJIANG_3D_CONFIG.eastBrinkX - HANJIANG_3D_CONFIG.westBrinkX); // 0 at East Brink -> 1 at West Brink

    if (mistSamples.length < 2) {
      return {
        x,
        y: HANJIANG_3D_CONFIG.eastBrinkY * (1 - tCross) + HANJIANG_3D_CONFIG.westBrinkY * tCross,
        z: 0,
        slopeAngle: 0,
        penumbraM: 0.08,
        nearToFarT: tCross,
      };
    }

    // Interpolate exact ray-projected `y(x)` along `mistSamples` (`mistSamples[0].x` decreases monotonically toward West)
    let rawY = mistSamples[mistSamples.length - 1].y;
    let penumbraM = mistSamples[mistSamples.length - 1].penumbraM;
    for (let i = 0; i < mistSamples.length - 1; i++) {
      const a = mistSamples[i];
      const bPt = mistSamples[i + 1];
      const hiX = Math.max(a.x, bPt.x);
      const loX = Math.min(a.x, bPt.x);
      if (x <= hiX + 1e-4 && x >= loX - 1e-4) {
        const f = Math.abs(a.x - bPt.x) > 1e-5 ? clamp((a.x - x) / (a.x - bPt.x), 0, 1) : 0;
        rawY = a.y + (bPt.y - a.y) * f;
        penumbraM = a.penumbraM + (bPt.penumbraM - a.penumbraM) * f;
        break;
      }
    }

    // Smooth C1 abutment blend over outer 0.45m at East Pier (+4.10m) & West Islet (-4.60m) so stone-to-shadow step is seamless
    const eastPin = 1 - smoothstep(0.0, 0.08, tCross);
    const westPin = smoothstep(0.92, 1.0, tCross);
    const y =
      rawY * (1 - eastPin - westPin) +
      HANJIANG_3D_CONFIG.eastBrinkY * eastPin +
      HANJIANG_3D_CONFIG.westBrinkY * westPin;

    return {
      x,
      y,
      z: 0.0,
      penumbraM,
      nearToFarT: tCross,
    };
  }

  function sampleBridge3DAtX(worldX) {
    const c0 = sampleProjectedArchAtX(worldX);
    const eps = 0.08;
    const cWest = sampleProjectedArchAtX(worldX - eps);
    const cEast = sampleProjectedArchAtX(worldX + eps);
    // Slope angle in `(X, -Y)` screen-compatible convention for `TravelerInkRig60FPS` boot alignment
    const dyDx = (cEast.y - cWest.y) / Math.max(1e-4, cEast.x - cWest.x);
    return {
      ...c0,
      dyDx,
      rigSlopeAngle: -Math.atan(dyDx),
    };
  }

  return {
    lanternHungOnPole,
    poleT,
    lightPos3D: { ...lightPos3D },
    shadowMode,
    shadowSpanM: Number(shadowSpanM.toFixed(3)),
    magnificationVsCanopy,
    crownY: Number(crownY.toFixed(3)),
    bridgeConnected,
    mistSamples,
    waterSamples,
    sampleBridge3DAtX,
  };
}

// Reference far-hook shadow span (`poleT = 0.0`) for quantitative magnification ratio reporting
const FAR_BASELINE_PROJ = compute3DBoatCanopyProjection(sampleBambooPoleRail3D(0.0), true, 0.0);
export const FAR_HOOK_SHADOW_SPAN_M = Math.max(0.5, FAR_BASELINE_PROJ.shadowSpanM);

// ============================================================================
// Continuous 3D Walkable Path (`s ∈ [0, TOTAL_LEN_M]` from East Cliff -> West 3D Pavilion)
// ============================================================================

// East Bank descending bluestone staircase & pier waypoints (`s = 0` at upper cliff pass -> East Brink `x = 4.10`)
const EAST_BANK_WAYPOINTS = Object.freeze([
  { x: 12.10, y: 2.52, z: 0.92, surface: 'stone' }, // 0: Upper East Cliff pass start
  { x: 10.95, y: 2.18, z: 0.78, surface: 'stone' }, // 1: Upper bluestone stair flight
  { x: 9.65, y: 1.72, z: 0.58, surface: 'stone' },  // 2: Mid-cliff rock landing
  { x: 8.35, y: 1.22, z: 0.36, surface: 'stone' },  // 3: Lower bluestone steps
  { x: 7.15, y: 0.74, z: 0.16, surface: 'stone' },  // 4: Pier entry step
  { x: 6.10, y: 0.48, z: 0.04, surface: 'stone' },  // 5: East bluestone pier deck
  { x: 5.38, y: 0.43, z: 0.00, surface: 'stone' },  // 6: Bamboo Lantern Pole stand (`poleStand`)
  { x: 4.10, y: 0.40, z: 0.00, surface: 'stone' },  // 7: East Pier Brink (`eastBrink`)
]);

// West Islet steps & 3D Four-Pillar Pavilion interior waypoints (`x = -4.60` -> `x = -6.58`)
const WEST_ISLET_WAYPOINTS = Object.freeze([
  { x: -4.60, y: 0.62, z: 0.00, surface: 'stone' }, // 0: West Islet landing step (`westBrink`)
  { x: -5.28, y: 0.76, z: 0.00, surface: 'stone' }, // 1: Pavilion East stone threshold
  { x: -5.85, y: 0.84, z: 0.00, surface: 'stone' }, // 2: Entering inside 4-pillar Pavilion
  { x: -6.58, y: 0.84, z: 0.00, surface: 'stone' }, // 3: Pavilion Seal Pedestal (`pavilionGoal`, occluded by z=+1.04 front pillar!)
  { x: -6.95, y: 0.84, z: 0.00, surface: 'stone' }, // 4: Westward railing lookout inside Pavilion
]);

function buildCumulativeTable(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    cum.push(cum[i - 1] + d);
  }
  return { pts, cum, totalLen: cum[cum.length - 1] };
}

const EAST_TABLE = buildCumulativeTable(EAST_BANK_WAYPOINTS);
const WEST_TABLE = buildCumulativeTable(WEST_ISLET_WAYPOINTS);
const RIVER_BRIDGE_ARC_S = 9.20; // Path parameter span across the 8.70m arched bridge

export const HANJIANG_PATH = Object.freeze({
  eastLen: Number(EAST_TABLE.totalLen.toFixed(4)),
  bridgeStartS: Number(EAST_TABLE.totalLen.toFixed(4)),
  bridgeEndS: Number((EAST_TABLE.totalLen + RIVER_BRIDGE_ARC_S).toFixed(4)),
  totalLen: Number((EAST_TABLE.totalLen + RIVER_BRIDGE_ARC_S + WEST_TABLE.totalLen).toFixed(4)),
  landmarks: Object.freeze({
    eastStart: 0.55,
    eastMidStairs: Number((EAST_TABLE.cum[3]).toFixed(3)),
    poleStand: Number((EAST_TABLE.cum[6]).toFixed(3)),
    eastBrink: Number((EAST_TABLE.totalLen - 0.04).toFixed(3)),
    midRiverArch: Number((EAST_TABLE.totalLen + RIVER_BRIDGE_ARC_S * 0.5).toFixed(3)),
    westBrink: Number((EAST_TABLE.totalLen + RIVER_BRIDGE_ARC_S + 0.06).toFixed(3)),
    pavilionGoal: Number((EAST_TABLE.totalLen + RIVER_BRIDGE_ARC_S + WEST_TABLE.cum[3]).toFixed(3)),
  }),
});

function samplePolylineTable(table, localS) {
  const s = clamp(localS, 0, table.totalLen);
  const { pts, cum } = table;
  for (let i = 0; i < pts.length - 1; i++) {
    if (s <= cum[i + 1] + 1e-6 || i === pts.length - 2) {
      const segLen = Math.max(1e-5, cum[i + 1] - cum[i]);
      const t = clamp((s - cum[i]) / segLen, 0, 1);
      // Light C1 smoothing near waypoint joints
      const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t;
      const y = pts[i].y + (pts[i + 1].y - pts[i].y) * hermite01(t * 0.15 + t * 0.85);
      const z = pts[i].z + (pts[i + 1].z - pts[i].z) * t;
      const dyDx = (pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x || 1e-4);
      return {
        x,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * t,
        z,
        surface: pts[i].surface,
        rigSlopeAngle: -Math.atan(dyDx),
      };
    }
  }
  const last = pts[pts.length - 1];
  return { ...last, rigSlopeAngle: 0 };
}

/**
 * Sample exact 3D world position, ground normal slope, and footstep audio surface along `HANJIANG_PATH`.
 */
export function sampleHanjiangPath3D(sRaw, projection) {
  const s = clamp(sRaw, 0, HANJIANG_PATH.totalLen);
  if (s <= HANJIANG_PATH.bridgeStartS) {
    const p = samplePolylineTable(EAST_TABLE, s);
    return {
      s,
      ...p,
      onRiverBridge: false,
      inPavilion: false,
      surface: 'stone',
    };
  }
  if (s < HANJIANG_PATH.bridgeEndS) {
    const tBridge = clamp((s - HANJIANG_PATH.bridgeStartS) / RIVER_BRIDGE_ARC_S, 0, 1);
    const x =
      HANJIANG_3D_CONFIG.eastBrinkX +
      (HANJIANG_3D_CONFIG.westBrinkX - HANJIANG_3D_CONFIG.eastBrinkX) * tBridge;
    const bPt = projection.sampleBridge3DAtX(x);
    return {
      s,
      x: bPt.x,
      y: bPt.y,
      z: bPt.z,
      rigSlopeAngle: bPt.rigSlopeAngle,
      onRiverBridge: true,
      inPavilion: false,
      bridgeProgressT: tBridge,
      surface: 'shadow',
    };
  }
  const westLocalS = s - HANJIANG_PATH.bridgeEndS;
  const p = samplePolylineTable(WEST_TABLE, westLocalS);
  const inPavilion = p.x <= -5.52;
  return {
    s,
    ...p,
    onRiverBridge: false,
    inPavilion,
    surface: 'stone',
  };
}

/**
 * Strict Bridge Safety Clamp: prevents walking onto the cold river when the boat-canopy shadow bridge is not connected!
 */
export function clampTargetSForBridgeSafety(currentS, desiredS, bridgeConnected) {
  const target = clamp(desiredS, 0, HANJIANG_PATH.totalLen);
  if (bridgeConnected) return target;
  if (currentS <= HANJIANG_PATH.bridgeStartS + 0.02) {
    return Math.min(target, HANJIANG_PATH.landmarks.eastBrink);
  }
  if (currentS >= HANJIANG_PATH.bridgeEndS - 0.02) {
    return Math.max(target, HANJIANG_PATH.landmarks.westBrink);
  }
  return HANJIANG_PATH.landmarks.eastBrink;
}

/**
 * Find nearest walkable `s` along `HANJIANG_PATH` to a raycasted 3D world click `(worldX, worldY, worldZ)`.
 */
export function findNearestPathSAt3DPoint(worldX, worldY, worldZ, projection) {
  let bestS = 0;
  let bestScore = Infinity;
  const samples = 140;
  for (let i = 0; i <= samples; i++) {
    const s = (i / samples) * HANJIANG_PATH.totalLen;
    const p = sampleHanjiangPath3D(s, projection);
    // Weight X primarily across the East-West river scroll while respecting Y/Z proximity
    const dx = p.x - worldX;
    const dy = (p.y - worldY) * 0.65;
    const dz = (p.z - worldZ) * 0.45;
    const score = dx * dx + dy * dy + dz * dz;
    if (score < bestScore) {
      bestScore = score;
      bestS = s;
    }
  }
  return bestS;
}

// ============================================================================
// Pure Puzzle State, Mid-Bridge Lantern Lock & Song-Painting Colophon Poems
// ============================================================================

export function createInitialHanjiangState() {
  return Object.freeze({
    s: HANJIANG_PATH.landmarks.eastStart,
    hasLantern: true,
    lanternHungOnPole: false,
    poleT: 0.0,
    goalSealed: false,
  });
}

export function canDragBambooPoleLantern(state) {
  if (!state.lanternHungOnPole) {
    return { allowed: false, reason: 'not_hung' };
  }
  // Strictly lock lantern whenever traveler is anywhere on the river shadow arch!
  if (state.s > HANJIANG_PATH.bridgeStartS + 0.02 && state.s < HANJIANG_PATH.bridgeEndS - 0.02) {
    return { allowed: false, reason: 'on_shadow_bridge' };
  }
  return { allowed: true, reason: null };
}

export function applyBambooPoleLanternDrag(state, rawPoleT, { magneticRelease = false } = {}) {
  const check = canDragBambooPoleLantern(state);
  if (!check.allowed) {
    return { ok: false, reason: check.reason, snapped: false, state };
  }
  let nextT = clamp(rawPoleT, 0, 1);
  let snapped = false;
  if (
    nextT >= HANJIANG_3D_CONFIG.bambooPole.sweetSpotMinT ||
    (magneticRelease && nextT >= HANJIANG_3D_CONFIG.bambooPole.magneticSnapEnterT)
  ) {
    if (magneticRelease || nextT >= 0.93) {
      nextT = HANJIANG_3D_CONFIG.bambooPole.sweetSpotSnapT;
    }
    snapped = true;
  }
  return {
    ok: true,
    snapped,
    state: Object.freeze({
      ...state,
      poleT: nextT,
    }),
  };
}

export function enforceHanjiangWalkableGround(state, projection) {
  const onBridgeS = state.s > HANJIANG_PATH.bridgeStartS + 0.02 && state.s < HANJIANG_PATH.bridgeEndS - 0.02;
  if (onBridgeS && !projection.bridgeConnected) {
    const safeS =
      state.s - HANJIANG_PATH.bridgeStartS <= HANJIANG_PATH.bridgeEndS - state.s
        ? HANJIANG_PATH.landmarks.eastBrink
        : HANJIANG_PATH.landmarks.westBrink;
    return {
      snapped: true,
      state: Object.freeze({ ...state, s: safeS }),
    };
  }
  return { snapped: false, state };
}

export function evaluateHanjiangState(state, handheldLight3DOverride = null) {
  const poleLight3D = sampleBambooPoleRail3D(state.poleT);
  // Preliminary traveler sample on East bank if lantern not hung yet
  const prelimProj = compute3DBoatCanopyProjection(poleLight3D, state.lanternHungOnPole, state.poleT);
  const guarded = enforceHanjiangWalkableGround(state, prelimProj);
  const cleanState = guarded.state;

  const prelimTrav = sampleHanjiangPath3D(cleanState.s, prelimProj);
  const activeLight3D = cleanState.lanternHungOnPole
    ? poleLight3D
    : handheldLight3DOverride || {
        x: prelimTrav.x - 0.36,
        y: prelimTrav.y + 0.96,
        z: prelimTrav.z + 0.14,
      };

  const projection = compute3DBoatCanopyProjection(
    activeLight3D,
    cleanState.lanternHungOnPole,
    cleanState.poleT
  );
  const traveler = sampleHanjiangPath3D(cleanState.s, projection);

  const distToPoleStand = Math.abs(traveler.x - HANJIANG_3D_CONFIG.bambooPole.poleStandX);
  const canHangNow = !cleanState.lanternHungOnPole && distToPoleStand <= HANJIANG_3D_CONFIG.bambooPole.hangMaxDistM;

  const atPavilionSeal =
    projection.bridgeConnected &&
    traveler.inPavilion &&
    Math.abs(traveler.x - HANJIANG_3D_CONFIG.pavilionSealX) <= 0.34;
  const isSolved = Boolean(cleanState.goalSealed || atPavilionSeal);

  const spanBoostVsFar = cleanState.lanternHungOnPole
    ? Number((projection.shadowSpanM / FAR_HOOK_SHADOW_SPAN_M).toFixed(3))
    : 0;

  let poemKey = 'autumn_descent';
  let poemLines = [
    '秋江浩渺接寒烟，孤舟半搁乱石边。',
    '提灯缓步下东矶，借问何由渡远川。',
  ];
  if (isSolved) {
    poemKey = 'autumn_sealed';
    poemLines = [
      '一篷浓墨化长虹，踏影凌波入画亭。',
      '孤柱留灯秋印落，寒江万顷月华清。',
    ];
  } else if (traveler.onRiverBridge) {
    poemKey = 'autumn_crossing';
    poemLines = [
      '步履轻凝舟影墨，寒波倒映客衣孤。',
      '莫惊竹上朱砂火，稳踏长虹向画图。',
    ];
  } else if (projection.bridgeConnected) {
    poemKey = 'autumn_bridge_ready';
    poemLines = [
      '朱灯逼近乌篷顶，三倍苍虹拔水生。',
      '近焦远淡横江去，且踏舟阴入晚亭。',
    ];
  } else if (cleanState.lanternHungOnPole) {
    poemKey = 'autumn_pole_hung';
    poemLines = [
      '孤灯初悬弯竹梢，舟影犹短浅滩摇。',
      '试将灯火推舟近，一叶乌篷化巨桥。',
    ];
  }

  return {
    state: isSolved && !cleanState.goalSealed ? Object.freeze({ ...cleanState, goalSealed: true }) : cleanState,
    wasSafetySnapped: guarded.snapped,
    canHangNow,
    isSolved,
    poleLight3D,
    activeLight3D,
    spanBoostVsFar,
    farBaselineSpanM: Number(FAR_HOOK_SHADOW_SPAN_M.toFixed(3)),
    projection,
    traveler: {
      ...traveler,
      hasLantern: !cleanState.lanternHungOnPole,
    },
    poemKey,
    poemLines,
  };
}
