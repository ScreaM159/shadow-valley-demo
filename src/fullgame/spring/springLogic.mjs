// Pure 2D Early Spring Chapter Logic, Continuous Shadow Optics & BFS Deadlock-Free Solver
// (`src/fullgame/spring/springLogic.mjs` — Volume 1 · Early Spring, 3 Levels)

export const SPRING_PANEL_W = 1344;
export const SPRING_PANEL_H = 756;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(e0, e1, x) {
  if (e1 <= e0) return x >= e1 ? 1 : 0;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const SPRING_LEVELS = Object.freeze([
  Object.freeze({
    idx: 0,
    id: '1-1',
    name: '序·落笔初晴',
    sealChar: '晴',
    hint: '拖动天际墨晕日轮调至朝晖斜照，借峭壁古松实墨主枝化影渡涧，步入东崖石亭。',
    sunMinDeg: 24,
    sunMaxDeg: 68,
    initialSunDeg: 62,
    sweetAngles: Object.freeze([36]),
    snapRadiusDeg: 3.0,
    passToleranceDeg: 4.8,
    startX: 185,
    startFacing: 1,
    goalX: 1085,
    solveMinX: 1055,
  }),
  Object.freeze({
    idx: 1,
    id: '1-2',
    name: '涧·双松叠影',
    sealChar: '叠',
    hint: '先调日轮借左松影登中洲，踏古石机括升石柱、启水闸抬远松，再微调日轮令双松影首尾叠合渡右涧。',
    sunMinDeg: 24,
    sunMaxDeg: 68,
    initialSunDeg: 64,
    sweetAngles: Object.freeze([48, 31]),
    snapRadiusDeg: 2.8,
    passToleranceDeg: 4.2,
    startX: 152,
    startFacing: 1,
    mechX: 652,
    mechRadius: 28,
    goalX: 1185,
    solveMinX: 1155,
  }),
  Object.freeze({
    idx: 2,
    id: '1-3',
    name: '崖·拨岚取灯',
    sealChar: '春',
    hint: '调日轮借低松影入崖下低亭取第一抹朱砂灯，返挂崖中灯桩并推灯近松，借白壁放大朱砂墨影登顶开石门。',
    sunMinDeg: 25,
    sunMaxDeg: 66,
    initialSunDeg: 60,
    sweetAngles: Object.freeze([42]),
    snapRadiusDeg: 3.0,
    passToleranceDeg: 4.6,
    startX: 485,
    startFacing: -1,
    pavilionLanternX: 175,
    pavilionPickupRadius: 38,
    postX: 576,
    postInteractRadius: 42,
    goalX: 1135,
    solveMinX: 1105,
  }),
]);

export function getSpringLevelConfig(levelIdx) {
  return SPRING_LEVELS[clamp(levelIdx | 0, 0, SPRING_LEVELS.length - 1)];
}

export function createSpringLevelState(levelIdx = 0) {
  const cfg = getSpringLevelConfig(levelIdx);
  return {
    levelIdx: cfg.idx,
    levelId: cfg.id,
    sunAngleDeg: cfg.initialSunDeg,
    playerX: cfg.startX,
    facing: cfg.startFacing,
    // 1-2 mechanism state
    mechanismActive: false,
    mechAnim: 0,
    // 1-3 lantern state: 'in_pavilion' | 'carried' | 'hung_far' | 'hung_close'
    lanternState: cfg.id === '1-3' ? 'in_pavilion' : 'none',
    lanternSlideT: 0, // 0 = hung_far, 1 = hung_close
    gateOpenAnim: 0,
    solved: false,
    stepCount: 0,
  };
}

/**
 * Convert sun elevation angle (degrees) to sky orb position (x, y) in 1344x756 space.
 */
export function sunAngleToOrbPos(levelIdx, angleDeg) {
  const cfg = getSpringLevelConfig(levelIdx);
  const t = clamp((cfg.sunMaxDeg - angleDeg) / Math.max(1, cfg.sunMaxDeg - cfg.sunMinDeg), 0, 1);
  // In 1-3, overhanging cloud crag covers right sky (x > 640), so sun arc sits over the left-center valley window
  if (cfg.id === '1-3') {
    const x = lerp(330, 565, t);
    const y = 132 - Math.sin(t * Math.PI) * 40;
    return { x, y, t };
  }
  const x = lerp(745, 1188, t);
  const y = 136 - Math.sin(t * Math.PI) * 46;
  return { x, y, t };
}

/**
 * Convert pointer (worldX, worldY) back to sun angle (degrees) with optional magnetic snap.
 */
export function pointerToSunAngle(levelIdx, worldX, { allowSnap = true } = {}) {
  const cfg = getSpringLevelConfig(levelIdx);
  const x0 = cfg.id === '1-3' ? 330 : 745;
  const x1 = cfg.id === '1-3' ? 565 : 1188;
  const t = clamp((worldX - x0) / Math.max(1, x1 - x0), 0, 1);
  let deg = lerp(cfg.sunMaxDeg, cfg.sunMinDeg, t);
  let snappedTo = null;
  if (allowSnap) {
    for (const sweet of cfg.sweetAngles) {
      if (Math.abs(deg - sweet) <= cfg.snapRadiusDeg) {
        deg = sweet;
        snappedTo = sweet;
        break;
      }
    }
  }
  return { angleDeg: Number(deg.toFixed(2)), snappedTo };
}

/**
 * Evaluate continuous optical projections, shadow bridge intervals, and walkable segments.
 */
export function evaluateSpringState(state) {
  const cfg = getSpringLevelConfig(state.levelIdx);
  const deg = clamp(state.sunAngleDeg, cfg.sunMinDeg, cfg.sunMaxDeg);
  const rad = (deg * Math.PI) / 180;
  const cot = Math.cos(rad) / Math.max(0.15, Math.sin(rad));
  const orb = sunAngleToOrbPos(cfg.idx, deg);
  const rayDir = { x: -Math.cos(rad), y: Math.sin(rad) };

  if (cfg.id === '1-1') {
    // East bluff pine rooted on real act1_prologue.jpg shore boulder (876, 540), casting down-left toward West Bank boulder lip (436, 570)
    const root = { x: 876, y: 540 };
    const span = 324 * cot;
    const tipX = root.x - span;
    const tipY = 570 - (36 - deg) * 3.1;
    const bridgeConnected = Math.abs(deg - 36) <= cfg.passToleranceDeg;

    const walkableIntervals = bridgeConnected
      ? [{ minX: 88, maxX: 1240 }]
      : [
          { minX: 88, maxX: 436 },
          { minX: 864, maxX: 1240 },
        ];

    return {
      levelId: cfg.id,
      sunAngleDeg: deg,
      orb,
      rayDir,
      bridgeConnected,
      shadows: [
        {
          id: 'cliff_pine',
          kind: 'pine',
          casterRoot: root,
          start: root,
          end: { x: tipX, y: tipY },
          connected: bridgeConnected,
          isCinnabar: false,
        },
      ],
      walkableIntervals,
      isSolved: state.playerX >= cfg.solveMinX,
    };
  }

  if (cfg.id === '1-2') {
    const mechLift = state.mechanismActive ? 1.0 : clamp(state.mechAnim || 0, 0, 1);
    // 1. Left Pine on Mid-Islet west cliff (572, 528) -> casts across Left Ravine (326..562)
    const leftRoot = { x: 572, y: 528 };
    const leftSpan = 276 * cot;
    const leftTip = {
      x: leftRoot.x - leftSpan,
      y: 542 - (48 - deg) * 2.7,
    };
    const leftBridgeConnected = Math.abs(deg - 48) <= cfg.passToleranceDeg;

    // 2. Mid-Chasm Sluice Stone Pillar Pine (x = 908) & Far Cliff Pine (x = 1110)
    // When mechanismActive = false, pillar & sluice sit low (+62px lower in gorge) and shorter
    const pillarRoot = { x: 908, y: lerp(582, 514, mechLift) };
    const pillarEffH = lerp(64, 118, mechLift);
    const pillarTip = {
      x: pillarRoot.x - pillarEffH * cot,
      y: lerp(608, 528, mechLift) - (31 - deg) * 2.2,
    };

    const farRoot = { x: 1110, y: lerp(556, 496, mechLift) };
    const farEffH = lerp(82, 144, mechLift);
    const farTip = {
      x: farRoot.x - farEffH * cot,
      y: lerp(586, 514, mechLift) - (31 - deg) * 2.3,
    };

    const rightBridgeConnected =
      state.mechanismActive &&
      mechLift >= 0.85 &&
      Math.abs(deg - 31) <= cfg.passToleranceDeg &&
      farTip.x <= pillarRoot.x - 12 &&
      pillarTip.x <= 742;

    const overlapRange =
      farTip.x < pillarRoot.x
        ? { minX: Math.max(pillarTip.x, farTip.x), maxX: pillarRoot.x }
        : null;

    // Merge contiguous walkable intervals
    const raw = [
      { minX: 76, maxX: 326 },
      { minX: 562, maxX: 742 },
      { minX: 1098, maxX: 1265 },
    ];
    if (leftBridgeConnected) raw.push({ minX: 320, maxX: 568 });
    if (rightBridgeConnected) raw.push({ minX: 736, maxX: 1106 });

    return {
      levelId: cfg.id,
      sunAngleDeg: deg,
      orb,
      rayDir,
      mechLift,
      leftBridgeConnected,
      rightBridgeConnected,
      overlapRange,
      shadows: [
        {
          id: 'left_pine',
          kind: 'pine',
          casterRoot: leftRoot,
          start: leftRoot,
          end: leftTip,
          connected: leftBridgeConnected,
          isCinnabar: false,
        },
        {
          id: 'pillar_pine',
          kind: 'pine',
          casterRoot: pillarRoot,
          start: pillarRoot,
          end: pillarTip,
          connected: rightBridgeConnected,
          isCinnabar: false,
        },
        {
          id: 'far_pine',
          kind: 'pine',
          casterRoot: farRoot,
          start: farRoot,
          end: farTip,
          connected: rightBridgeConnected,
          isCinnabar: false,
        },
      ],
      walkableIntervals: mergeIntervals(raw),
      isSolved: state.playerX >= cfg.solveMinX,
    };
  }

  // Level 1-3: 崖·拨岚取灯
  // 1. Low Pine at (376, 520) illuminated through left valley window -> bridges down to Low Pavilion (252, 602) at 42°
  const lowRoot = { x: 376, y: 520 };
  const lowSpan = 122 * cot;
  const lowTip = {
    x: lowRoot.x - lowSpan,
    y: 602 - (42 - deg) * 2.5,
  };
  const lowBridgeConnected = Math.abs(deg - 42) <= cfg.passToleranceDeg;

  // 2. Point-light Cinnabar Lantern on Mid-Cliff Post (x=576) casting flying-eave & hanging-pine (636, 462)
  // onto Sheer White Cliff Wall (Mechanism B: x: 628 -> 996, y: 518 -> 292)
  const isHung = state.lanternState === 'hung_far' || state.lanternState === 'hung_close';
  const slideT =
    state.lanternState === 'hung_close'
      ? 1.0
      : state.lanternState === 'hung_far'
      ? clamp(state.lanternSlideT || 0, 0, 1)
      : 0;
  const lanternPos = isHung
    ? { x: lerp(552, 606, slideT), y: lerp(468, 474, slideT) }
    : null;
  const outcropPos = { x: 638, y: 460 };

  // Point-light perspective magnification M grows from 1.12x (far) to 2.52x (close)
  const magnification = isHung ? lerp(1.12, 2.52, smoothstep(0, 1, slideT)) : 0;
  const cliffShadowEndX = isHung ? clamp(628 + magnification * 150, 628, 1004) : 628;
  const cliffSpanT = clamp((cliffShadowEndX - 628) / (992 - 628), 0, 1);
  const cliffShadowEndY = lerp(518, 292, cliffSpanT);
  const cliffBridgeConnected = isHung && slideT >= 0.86;

  const raw = [
    { minX: 96, maxX: 252 },
    { minX: 368, maxX: 628 },
    { minX: 992, maxX: 1248 },
  ];
  if (lowBridgeConnected) raw.push({ minX: 246, maxX: 374 });
  if (cliffBridgeConnected) raw.push({ minX: 622, maxX: 998 });

  const shadows = [
    {
      id: 'low_pine',
      kind: 'pine',
      casterRoot: lowRoot,
      start: lowRoot,
      end: lowTip,
      connected: lowBridgeConnected,
      isCinnabar: false,
    },
  ];
  if (isHung) {
    shadows.push({
      id: 'cliff_cinnabar_wall',
      kind: 'wall_b',
      lightPos: lanternPos,
      casterRoot: outcropPos,
      start: { x: 628, y: 518 },
      end: { x: cliffShadowEndX, y: cliffShadowEndY },
      magnification,
      connected: cliffBridgeConnected,
      isCinnabar: true,
    });
  }

  return {
    levelId: cfg.id,
    sunAngleDeg: deg,
    orb,
    rayDir,
    lowBridgeConnected,
    isHung,
    slideT,
    lanternPos,
    outcropPos,
    magnification,
    cliffBridgeConnected,
    hasLanternCarried: state.lanternState === 'carried',
    lanternInPavilion: state.lanternState === 'in_pavilion',
    shadows,
    walkableIntervals: mergeIntervals(raw),
    isSolved: state.playerX >= cfg.solveMinX && cliffBridgeConnected,
  };
}

function mergeIntervals(list) {
  const sorted = [...list].sort((a, b) => a.minX - b.minX);
  const out = [];
  for (const seg of sorted) {
    if (!out.length || seg.minX > out[out.length - 1].maxX + 0.5) {
      out.push({ minX: seg.minX, maxX: seg.maxX });
    } else {
      out[out.length - 1].maxX = Math.max(out[out.length - 1].maxX, seg.maxX);
    }
  }
  return out;
}

export function isSpringXWalkable(evalResult, x) {
  for (const seg of evalResult.walkableIntervals) {
    if (x >= seg.minX && x <= seg.maxX) return true;
  }
  return false;
}

export function clampSpringMoveX(evalResult, fromX, toX) {
  for (const seg of evalResult.walkableIntervals) {
    if (fromX >= seg.minX - 1 && fromX <= seg.maxX + 1) {
      return clamp(toX, seg.minX, seg.maxX);
    }
  }
  // Fallback: snap to nearest interval endpoint
  let bestX = fromX;
  let bestDist = Infinity;
  for (const seg of evalResult.walkableIntervals) {
    const cx = clamp(fromX, seg.minX, seg.maxX);
    const d = Math.abs(cx - fromX);
    if (d < bestDist) {
      bestDist = d;
      bestX = cx;
    }
  }
  return bestX;
}

/**
 * Sample continuous terrain / ink-bough ground Y and surface material ('stone' | 'mud' | 'shadow') at world X.
 */
export function sampleSpringTerrain(levelIdx, evalResult, x) {
  const cfg = getSpringLevelConfig(levelIdx);

  if (cfg.id === '1-1') {
    if (x <= 436) {
      // Exact pixel contour of act1_prologue.jpg West Shore bluestone steps & boulders (88 -> 436)
      if (x <= 270) {
        const t = clamp((x - 88) / (270 - 88), 0, 1);
        return { y: lerp(512, 543, smoothstep(0, 1, t)), surface: x < 215 ? 'mud' : 'stone' };
      }
      if (x <= 362) {
        const t = clamp((x - 270) / (362 - 270), 0, 1);
        return { y: lerp(543, 546, t) - Math.sin(t * Math.PI) * 3.5, surface: 'stone' };
      }
      const t = clamp((x - 362) / (436 - 362), 0, 1);
      return { y: lerp(546, 570, smoothstep(0, 1, t)), surface: 'stone' };
    }
    if (x >= 864) {
      // Exact pixel contour of act1_prologue.jpg East Shore boulders & stone terrace (864 -> 1240)
      if (x <= 1085) {
        const t = clamp((x - 864) / (1085 - 864), 0, 1);
        return { y: lerp(540, 504, smoothstep(0, 1, t)), surface: 'stone' };
      }
      const t = clamp((x - 1085) / (1240 - 1085), 0, 1);
      return { y: lerp(504, 498, smoothstep(0, 1, t)), surface: 'stone' };
    }
    // Across the projected wet-ink pine main-bough bridge spanning the mountain stream (436..864)
    const t = clamp((x - 436) / (864 - 436), 0, 1);
    const archBow = -Math.sin(t * Math.PI) * 16.5 + Math.sin(t * Math.PI * 2) * 2.2;
    const y = lerp(570, 540, t) + archBow;
    return { y, surface: 'shadow' };
  }

  if (cfg.id === '1-2') {
    if (x <= 326) {
      const t = clamp((x - 76) / (326 - 76), 0, 1);
      return { y: lerp(556, 542, smoothstep(0, 1, t)), surface: x < 190 ? 'mud' : 'stone' };
    }
    if (x > 326 && x < 562) {
      const t = clamp((x - 326) / (562 - 326), 0, 1);
      return { y: lerp(542, 528, t) - Math.sin(t * Math.PI) * 10.5, surface: 'shadow' };
    }
    if (x >= 562 && x <= 742) {
      const bump = -Math.sin(clamp((x - 562) / 180, 0, 1) * Math.PI) * 3.5;
      return { y: 528 + bump, surface: 'stone' };
    }
    if (x > 742 && x < 1098) {
      const t = clamp((x - 742) / (1098 - 742), 0, 1);
      // Slight double-arch contour showing the two overlapping pine boughs
      const dualWave = -Math.sin(t * Math.PI) * 13.0 + Math.sin(t * Math.PI * 2) * 3.8;
      return { y: lerp(528, 496, t) + dualWave, surface: 'shadow' };
    }
    const t = clamp((x - 1098) / (1265 - 1098), 0, 1);
    return { y: lerp(496, 484, smoothstep(0, 1, t)), surface: 'stone' };
  }

  // Level 1-3
  if (x <= 252) {
    const t = clamp((x - 96) / (252 - 96), 0, 1);
    return { y: lerp(604, 600, t), surface: 'stone' };
  }
  if (x > 252 && x < 368) {
    const t = clamp((x - 252) / (368 - 252), 0, 1);
    return { y: lerp(600, 520, t) - Math.sin(t * Math.PI) * 7.5, surface: 'shadow' };
  }
  if (x >= 368 && x <= 628) {
    const t = clamp((x - 368) / (628 - 368), 0, 1);
    return { y: lerp(520, 518, t) + Math.sin(t * Math.PI) * 2.0, surface: x < 445 ? 'mud' : 'stone' };
  }
  if (x > 628 && x < 992) {
    // Ascending the vermilion-rimmed ink shadow projected across the Sheer White Cliff Wall (Mechanism B)
    const t = clamp((x - 628) / (992 - 628), 0, 1);
    const boughSteps = -Math.sin(t * Math.PI) * 12.0 + Math.sin(t * Math.PI * 3) * 3.2;
    return { y: lerp(518, 292, t) + boughSteps, surface: 'shadow' };
  }
  const t = clamp((x - 992) / (1248 - 992), 0, 1);
  return { y: lerp(292, 286, smoothstep(0, 1, t)), surface: 'stone' };
}

// ============================================================================
// Pure Discrete State-Space Graph & BFS Deadlock-Free Verifier (Levels 1-1..1-3)
// ============================================================================

function getDiscreteSpringSpec(levelId) {
  if (levelId === '1-1') {
    const sunAngles = [62, 36, 26];
    return {
      levelId: '1-1',
      initial: { zone: 'westBank', sunDeg: 62 },
      serialize: (s) => `${s.zone}|sun:${s.sunDeg}`,
      isGoal: (s) => s.zone === 'eastPavilion',
      getTransitions(s) {
        const next = [];
        for (const deg of sunAngles) {
          if (deg !== s.sunDeg) {
            next.push({ action: `drag_sun(${deg}°)`, state: { ...s, sunDeg: deg } });
          }
        }
        const bridged = Math.abs(s.sunDeg - 36) <= 4.8;
        if (bridged) {
          if (s.zone === 'westBank') {
            next.push({ action: 'cross_pine_shadow_to_east_pavilion', state: { ...s, zone: 'eastPavilion' } });
          } else if (s.zone === 'eastPavilion') {
            next.push({ action: 'walk_back_to_west_bank', state: { ...s, zone: 'westBank' } });
          }
        }
        return next;
      },
    };
  }

  if (levelId === '1-2') {
    const sunAngles = [64, 48, 31];
    return {
      levelId: '1-2',
      initial: { zone: 'leftBank', sunDeg: 64, mech: false },
      serialize: (s) => `${s.zone}|sun:${s.sunDeg}|mech:${s.mech ? 1 : 0}`,
      isGoal: (s) => s.zone === 'mountainGate',
      getTransitions(s) {
        const next = [];
        for (const deg of sunAngles) {
          if (deg !== s.sunDeg) {
            next.push({ action: `drag_sun(${deg}°)`, state: { ...s, sunDeg: deg } });
          }
        }
        const leftBridged = Math.abs(s.sunDeg - 48) <= 4.2;
        const rightBridged = s.mech && Math.abs(s.sunDeg - 31) <= 4.2;

        if (s.zone === 'leftBank' && leftBridged) {
          next.push({
            action: 'cross_left_pine_and_step_islet_mechanism',
            state: { ...s, zone: 'midIslet', mech: true },
          });
        }
        if (s.zone === 'midIslet' && leftBridged) {
          next.push({
            action: 'walk_back_to_left_bank',
            state: { ...s, zone: 'leftBank' },
          });
        }
        if (s.zone === 'midIslet' && rightBridged) {
          next.push({
            action: 'cross_overlapped_dual_pines_to_mountain_gate',
            state: { ...s, zone: 'mountainGate' },
          });
        }
        return next;
      },
    };
  }

  if (levelId === '1-3') {
    const sunAngles = [60, 42, 28];
    return {
      levelId: '1-3',
      initial: { zone: 'cliffMidLedge', sunDeg: 60, lantern: 'in_pavilion' },
      serialize: (s) => `${s.zone}|sun:${s.sunDeg}|lantern:${s.lantern}`,
      isGoal: (s) => s.zone === 'summitStoneGate',
      getTransitions(s) {
        const next = [];
        for (const deg of sunAngles) {
          if (deg !== s.sunDeg) {
            next.push({ action: `drag_sun(${deg}°)`, state: { ...s, sunDeg: deg } });
          }
        }
        const lowBridged = Math.abs(s.sunDeg - 42) <= 4.6;
        const cliffBridged = s.lantern === 'hung_close';

        if (s.zone === 'cliffMidLedge' && lowBridged) {
          if (s.lantern === 'in_pavilion') {
            next.push({
              action: 'enter_low_pavilion_and_take_cinnabar_lantern',
              state: { ...s, zone: 'lowPavilion', lantern: 'carried' },
            });
          } else {
            next.push({
              action: 'walk_to_low_pavilion',
              state: { ...s, zone: 'lowPavilion' },
            });
          }
        }

        if (s.zone === 'lowPavilion' && lowBridged) {
          if (s.lantern === 'carried') {
            next.push({
              action: 'return_to_mid_cliff_and_hang_lantern_on_post',
              state: { ...s, zone: 'cliffMidLedge', lantern: 'hung_far' },
            });
          } else {
            next.push({
              action: 'walk_up_to_cliff_mid_ledge',
              state: { ...s, zone: 'cliffMidLedge' },
            });
          }
        }

        if (s.zone === 'cliffMidLedge') {
          if (s.lantern === 'carried') {
            next.push({
              action: 'hang_lantern_on_mid_cliff_post',
              state: { ...s, lantern: 'hung_far' },
            });
          } else if (s.lantern === 'hung_far') {
            next.push({
              action: 'slide_lantern_close_to_magnify_cliff_shadow',
              state: { ...s, lantern: 'hung_close' },
            });
            next.push({
              action: 'take_lantern_from_post',
              state: { ...s, lantern: 'carried' },
            });
          } else if (s.lantern === 'hung_close') {
            next.push({
              action: 'slide_lantern_far',
              state: { ...s, lantern: 'hung_far' },
            });
            next.push({
              action: 'take_lantern_from_post',
              state: { ...s, lantern: 'carried' },
            });
          }
        }

        if (s.zone === 'cliffMidLedge' && cliffBridged) {
          next.push({
            action: 'ascend_cinnabar_wall_shadow_to_summit_gate',
            state: { ...s, zone: 'summitStoneGate' },
          });
        }
        return next;
      },
    };
  }

  throw new Error(`Unknown Spring levelId: ${levelId}`);
}

export function runBFSDeadlockAudit(spec) {
  const startKey = spec.serialize(spec.initial);
  const stateMap = new Map([[startKey, spec.initial]]);
  const forwardAdj = new Map();
  const reverseAdj = new Map();
  const parentMap = new Map();
  const goalKeys = new Set();

  const queue = [startKey];
  let shortestGoalKey = null;

  while (queue.length > 0) {
    const curKey = queue.shift();
    const curState = stateMap.get(curKey);
    if (!forwardAdj.has(curKey)) forwardAdj.set(curKey, []);

    if (spec.isGoal(curState)) {
      goalKeys.add(curKey);
      if (shortestGoalKey === null) shortestGoalKey = curKey;
      continue; // Goal reached stops further action expansion from terminal state
    }

    const transitions = spec.getTransitions(curState);
    for (const tr of transitions) {
      const nextKey = spec.serialize(tr.state);
      forwardAdj.get(curKey).push({ action: tr.action, to: nextKey });
      if (!reverseAdj.has(nextKey)) reverseAdj.set(nextKey, []);
      reverseAdj.get(nextKey).push(curKey);

      if (!stateMap.has(nextKey)) {
        stateMap.set(nextKey, tr.state);
        parentMap.set(nextKey, { prev: curKey, action: tr.action });
        queue.push(nextKey);
      }
    }
  }

  // Reconstruct shortest solution path
  const shortestActions = [];
  if (shortestGoalKey !== null) {
    let cur = shortestGoalKey;
    while (parentMap.has(cur)) {
      const p = parentMap.get(cur);
      shortestActions.push(p.action);
      cur = p.prev;
    }
    shortestActions.reverse();
  }

  // Reverse BFS from all reachable goal states to prove 0 irreversible deadlocks
  const canReachGoal = new Set(goalKeys);
  const revQueue = [...goalKeys];
  while (revQueue.length > 0) {
    const k = revQueue.shift();
    const preds = reverseAdj.get(k) || [];
    for (const pred of preds) {
      if (!canReachGoal.has(pred)) {
        canReachGoal.add(pred);
        revQueue.push(pred);
      }
    }
  }

  const deadlockKeys = [];
  for (const k of stateMap.keys()) {
    if (!canReachGoal.has(k)) deadlockKeys.push(k);
  }

  return {
    levelId: spec.levelId,
    solvable: shortestGoalKey !== null,
    minSteps: shortestGoalKey !== null ? shortestActions.length : -1,
    shortestPath: shortestActions,
    reachableStateCount: stateMap.size,
    goalStateCount: goalKeys.size,
    deadlockCount: deadlockKeys.length,
    deadlockStates: deadlockKeys,
  };
}

export function solveSpringLevelBFS(levelIdOrIdx) {
  const levelId =
    typeof levelIdOrIdx === 'number'
      ? getSpringLevelConfig(levelIdOrIdx).id
      : String(levelIdOrIdx);
  return runBFSDeadlockAudit(getDiscreteSpringSpec(levelId));
}

export function solveAllSpringLevels() {
  return SPRING_LEVELS.map((lv) => solveSpringLevelBFS(lv.id));
}
