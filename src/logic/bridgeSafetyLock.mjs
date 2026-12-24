/**
 * bridgeSafetyLock.mjs
 *
 * Zero-dependency gameplay safety module for Shadow Valley v8.
 * Prevents mid-walk sun-wheel rotation when the traveler stands or walks on
 * an active shadow bridge, clamps queued cross-bridge movement targets to the
 * solid cliff brink whenever a shadow bridge disconnects, and enforces a strict
 * per-frame walkable-ground invariant guaranteeing zero frames of air-walking.
 */

const DEFAULT_SAFETY_MARGIN_PX = 18;
const DEFAULT_BRINK_INSET_PX = 2;

/**
 * Normalizes flexible bridge representations into `{ minX, maxX, active, raw }`.
 */
export function normalizeBridgeInterval(bridge) {
  if (!bridge) return null;

  if (Array.isArray(bridge) && bridge.length >= 2) {
    const a = Number(bridge[0]);
    const b = Number(bridge[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return {
      minX: Math.min(a, b),
      maxX: Math.max(a, b),
      active: true,
      raw: bridge,
    };
  }

  if (typeof bridge !== 'object') return null;

  if (
    ('active' in bridge && bridge.active === false) ||
    ('isActive' in bridge && bridge.isActive === false) ||
    ('connected' in bridge && bridge.connected === false) ||
    ('isConnected' in bridge && bridge.isConnected === false)
  ) {
    return null;
  }

  const rawA =
    bridge.minX ??
    bridge.startX ??
    bridge.x1 ??
    bridge.fromX ??
    bridge.startPoint?.x ??
    bridge.start?.x;
  const rawB =
    bridge.maxX ??
    bridge.endX ??
    bridge.x2 ??
    bridge.toX ??
    bridge.endPoint?.x ??
    bridge.end?.x;

  if (!Number.isFinite(rawA) || !Number.isFinite(rawB)) return null;

  return {
    minX: Math.min(rawA, rawB),
    maxX: Math.max(rawA, rawB),
    eastBrinkX: bridge.eastBrinkX ?? bridge.rightBrinkX ?? null,
    westBrinkX: bridge.westBrinkX ?? bridge.leftBrinkX ?? null,
    active: true,
    raw: bridge,
  };
}

/**
 * Checks live continuous `travelerX` (whether standing OR mid-walk) against
 * every active shadow bridge interval `[minX - safetyMarginPx, maxX + safetyMarginPx]`.
 *
 * @param {number} travelerX
 * @param {Array<Object|Array>} activeBridges
 * @param {number} [safetyMarginPx=18]
 * @returns {boolean}
 */
export function isTravelerOnShadowBridge(
  travelerX,
  activeBridges,
  safetyMarginPx = DEFAULT_SAFETY_MARGIN_PX
) {
  if (!Number.isFinite(travelerX) || !activeBridges) return false;
  const list = Array.isArray(activeBridges)
    ? activeBridges
    : typeof activeBridges[Symbol.iterator] === 'function'
      ? Array.from(activeBridges)
      : [];

  const margin = Number.isFinite(safetyMarginPx) ? Math.max(0, safetyMarginPx) : DEFAULT_SAFETY_MARGIN_PX;

  for (let i = 0; i < list.length; i++) {
    const interval = normalizeBridgeInterval(list[i]);
    if (!interval) continue;
    if (travelerX >= interval.minX - margin && travelerX <= interval.maxX + margin) {
      return true;
    }
  }
  return false;
}

function isBridgeStillConnectedAtAngle(
  normalizedBridge,
  requestedSunAngle,
  currentSunAngle,
  nextActiveIntervals
) {
  const raw = normalizedBridge.raw;

  if (Array.isArray(nextActiveIntervals)) {
    return nextActiveIntervals.some(
      (nb) =>
        Math.abs(nb.minX - normalizedBridge.minX) <= 2 &&
        Math.abs(nb.maxX - normalizedBridge.maxX) <= 2
    );
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if (typeof raw.isConnectedAtAngle === 'function') {
      return Boolean(raw.isConnectedAtAngle(requestedSunAngle));
    }
    if (Number.isFinite(raw.minAngle) && Number.isFinite(raw.maxAngle)) {
      return requestedSunAngle >= raw.minAngle && requestedSunAngle <= raw.maxAngle;
    }
    const sweetSpot =
      raw.sweetSpotAngleDeg ?? raw.sweetSpotAngle ?? raw.targetAngle ?? raw.connectAngle;
    if (Number.isFinite(sweetSpot)) {
      const tol = Number.isFinite(raw.toleranceDeg ?? raw.angleTolerance)
        ? Math.max(0, raw.toleranceDeg ?? raw.angleTolerance)
        : 4;
      return Math.abs(requestedSunAngle - sweetSpot) <= tol;
    }
    if (Number.isFinite(raw.toleranceDeg ?? raw.angleTolerance)) {
      const tol = Math.max(0, raw.toleranceDeg ?? raw.angleTolerance);
      return Math.abs(requestedSunAngle - currentSunAngle) <= tol;
    }
  }

  // Without angle tolerance metadata, any sun angle deviation away from currentSunAngle
  // breaks the active shadow alignment.
  return Math.abs(requestedSunAngle - currentSunAngle) <= 1e-6;
}

function clampTargetBeforeDisconnectedGaps(
  travelerX,
  travelerTargetX,
  disconnectedIntervals,
  brinkInsetPx = DEFAULT_BRINK_INSET_PX
) {
  if (!Number.isFinite(travelerX) || !Number.isFinite(travelerTargetX)) {
    return { clampedTargetX: travelerTargetX, targetClamped: false, blockingGap: null };
  }
  if (disconnectedIntervals.length === 0 || Math.abs(travelerTargetX - travelerX) <= 1e-9) {
    return { clampedTargetX: travelerTargetX, targetClamped: false, blockingGap: null };
  }

  const inset = Number.isFinite(brinkInsetPx) ? Math.max(0, brinkInsetPx) : DEFAULT_BRINK_INSET_PX;

  if (travelerTargetX < travelerX) {
    // Moving West/Left (decreasing X): find the FIRST disconnected gap encountered to the left of travelerX.
    let firstGap = null;
    let firstBrinkX = -Infinity;

    for (const gap of disconnectedIntervals) {
      if (gap.maxX <= travelerX + 1e-6) {
        const candidateBrink =
          gap.eastBrinkX !== null && Number.isFinite(gap.eastBrinkX)
            ? Math.min(travelerX, gap.eastBrinkX)
            : Math.min(travelerX, gap.maxX + inset);

        if (travelerTargetX < candidateBrink && gap.maxX > firstBrinkX) {
          firstBrinkX = gap.maxX;
          firstGap = { gap, brinkX: candidateBrink };
        }
      }
    }

    if (firstGap) {
      return {
        clampedTargetX: firstGap.brinkX,
        targetClamped: firstGap.brinkX !== travelerTargetX,
        blockingGap: firstGap.gap,
      };
    }
  } else {
    // Moving East/Right (increasing X): find the FIRST disconnected gap encountered to the right of travelerX.
    let firstGap = null;
    let firstGapMinX = Infinity;

    for (const gap of disconnectedIntervals) {
      if (gap.minX >= travelerX - 1e-6) {
        const candidateBrink =
          gap.westBrinkX !== null && Number.isFinite(gap.westBrinkX)
            ? Math.max(travelerX, gap.westBrinkX)
            : Math.max(travelerX, gap.minX - inset);

        if (travelerTargetX > candidateBrink && gap.minX < firstGapMinX) {
          firstGapMinX = gap.minX;
          firstGap = { gap, brinkX: candidateBrink };
        }
      }
    }

    if (firstGap) {
      return {
        clampedTargetX: firstGap.brinkX,
        targetClamped: firstGap.brinkX !== travelerTargetX,
        blockingGap: firstGap.gap,
      };
    }
  }

  return { clampedTargetX: travelerTargetX, targetClamped: false, blockingGap: null };
}

/**
 * Evaluates a player's attempt to drag the sun wheel from `currentSunAngle` to
 * `requestedSunAngle`.
 *
 * 1. If the traveler is currently standing or mid-walk on an active shadow bridge
 *    (within `safetyMarginPx`), strictly blocks the sun change (`allowed: false`,
 *    `lockedAngle: currentSunAngle`, `reason: 'on_shadow_bridge'`, `rippleWarningAtX: travelerX`).
 * 2. If the traveler is on solid stone, allows the sun angle change, AND if
 *    `travelerTargetX` was queued across/into any shadow bridge that disconnects
 *    under `requestedSunAngle`, clamps `clampedTargetX` to the solid cliff brink
 *    BEFORE the gap so the traveler never walks onto empty air.
 */
export function evaluateSunDragAttempt({
  travelerX,
  travelerTargetX,
  activeBridges = [],
  requestedSunAngle,
  currentSunAngle,
  nextActiveBridges,
  getBridgesAtAngle,
  chasmGaps,
  safetyMarginPx = DEFAULT_SAFETY_MARGIN_PX,
  brinkInsetPx = DEFAULT_BRINK_INSET_PX,
} = {}) {
  if (isTravelerOnShadowBridge(travelerX, activeBridges, safetyMarginPx)) {
    return {
      allowed: false,
      lockedAngle: currentSunAngle,
      appliedSunAngle: currentSunAngle,
      reason: 'on_shadow_bridge',
      rippleWarningAtX: travelerX,
      clampedTargetX: travelerTargetX ?? travelerX,
      targetClamped: false,
    };
  }

  const resolvedNextRaw =
    nextActiveBridges ??
    (typeof getBridgesAtAngle === 'function' ? getBridgesAtAngle(requestedSunAngle) : null);

  const nextActiveIntervals = Array.isArray(resolvedNextRaw)
    ? resolvedNextRaw.map(normalizeBridgeInterval).filter(Boolean)
    : null;

  const disconnectedIntervals = [];
  const activeList = Array.isArray(activeBridges) ? activeBridges : Array.from(activeBridges ?? []);

  for (const b of activeList) {
    const norm = normalizeBridgeInterval(b);
    if (!norm) continue;
    const staysConnected = isBridgeStillConnectedAtAngle(
      norm,
      requestedSunAngle,
      currentSunAngle,
      nextActiveIntervals
    );
    if (!staysConnected) {
      disconnectedIntervals.push(norm);
    }
  }

  if (Array.isArray(chasmGaps)) {
    for (const g of chasmGaps) {
      const normGap = normalizeBridgeInterval({
        minX: g.minX ?? g.startX ?? g[0],
        maxX: g.maxX ?? g.endX ?? g[1],
        eastBrinkX: g.eastBrinkX,
        westBrinkX: g.westBrinkX,
        active: true,
      });
      if (!normGap) continue;
      const bridgedNext = Array.isArray(nextActiveIntervals)
        ? nextActiveIntervals.some(
            (nb) => nb.minX <= normGap.minX + 2 && nb.maxX >= normGap.maxX - 2
          )
        : false;
      if (!bridgedNext) {
        disconnectedIntervals.push(normGap);
      }
    }
  }

  const { clampedTargetX, targetClamped } = clampTargetBeforeDisconnectedGaps(
    travelerX,
    travelerTargetX,
    disconnectedIntervals,
    brinkInsetPx
  );

  return {
    allowed: true,
    lockedAngle: null,
    appliedSunAngle: requestedSunAngle,
    reason: targetClamped ? 'target_clamped_to_brink' : 'ok',
    rippleWarningAtX: null,
    clampedTargetX,
    targetClamped,
  };
}

/**
 * Per-frame invariant guard: if `isSegmentConnectedAtX(travelerX)` ever becomes
 * false for any reason, immediately halts movement and snaps/returns safely to
 * `findNearestSafeBrinkX(travelerX)` — zero frames of air-walking.
 */
export function enforceWalkableGroundPerFrame({
  travelerX,
  travelerTargetX,
  isSegmentConnectedAtX,
  findNearestSafeBrinkX,
} = {}) {
  if (typeof isSegmentConnectedAtX !== 'function' || typeof findNearestSafeBrinkX !== 'function') {
    throw new TypeError(
      'enforceWalkableGroundPerFrame requires isSegmentConnectedAtX and findNearestSafeBrinkX functions.'
    );
  }

  if (Number.isFinite(travelerX) && isSegmentConnectedAtX(travelerX)) {
    return {
      travelerX,
      x: travelerX,
      travelerTargetX: travelerTargetX ?? travelerX,
      targetX: travelerTargetX ?? travelerX,
      halted: false,
      snapped: false,
      airWalkPrevented: false,
      grounded: true,
    };
  }

  let safeX = findNearestSafeBrinkX(travelerX);

  // Guard against 1px boundary rounding if findNearestSafeBrinkX returned an open boundary edge.
  if (!isSegmentConnectedAtX(safeX)) {
    const probes = [safeX - 0.5, safeX + 0.5, safeX - 2, safeX + 2, safeX - 5, safeX + 5];
    for (const candidate of probes) {
      if (isSegmentConnectedAtX(candidate)) {
        safeX = candidate;
        break;
      }
    }
  }

  return {
    travelerX: safeX,
    x: safeX,
    travelerTargetX: safeX,
    targetX: safeX,
    velocityX: 0,
    halted: true,
    snapped: true,
    airWalkPrevented: true,
    grounded: Boolean(isSegmentConnectedAtX(safeX)),
  };
}
