// Volume 2 · Summer Night — 60° High-Altitude True 3D Lotus Pond & Fireflies Logic, Walkability & BFS Solver
// (`src/fullgame/summer/summerLogic.mjs` — 3 Levels: 2-1, 2-2, 2-3; Zero Cross-Directory Coupling)

export const SUMMER_PANEL_W = 1344;
export const SUMMER_PANEL_H = 756;

// Exact 3D spatial scale: 72 logic units = 1.0 meter (1344x756 -> 18.67m x 10.50m pond valley)
export const SUMMER_LOGIC_PER_METER = 72;
export const WATER_SURFACE_Y = 0.0;
export const WATER_SHADOW_Y = 0.015;
export const DECK_SURFACE_Y = 0.24;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function logicToWorldX(lx) {
  return (lx - SUMMER_PANEL_W * 0.5) / SUMMER_LOGIC_PER_METER;
}

export function logicToWorldZ(ly) {
  return (ly - SUMMER_PANEL_H * 0.5) / SUMMER_LOGIC_PER_METER;
}

export function logicToWorld(lx, ly, y = 0) {
  return {
    x: logicToWorldX(lx),
    y,
    z: logicToWorldZ(ly),
  };
}

export function worldToLogic(wx, wz) {
  return {
    x: wx * SUMMER_LOGIC_PER_METER + SUMMER_PANEL_W * 0.5,
    y: wz * SUMMER_LOGIC_PER_METER + SUMMER_PANEL_H * 0.5,
  };
}

/**
 * Self-contained BFS deadlock-free state-space auditor (zero cross-directory coupling).
 */
function runBFSDeadlockAudit(spec) {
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
      continue;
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

export const SUMMER_LEVELS = Object.freeze([
  Object.freeze({
    idx: 0,
    id: '2-1',
    name: '荷·萤引青莲',
    sealChar: '萤',
    hint: '提朱砂灯循东岸石阶与石拱桥引流萤驻北岸青莲台投冷青水影，再返东岸木灯柱挂灯投暖朱砂影，踏双色水影入西岸青莲水榭。',
    // Exact UV landmarks calibrated to `assets/ink/summer_2_1_lotus_pond.jpg` (1344x756, error <= 1.2%):
    //   startPos:         (0.762, 0.757) -> East bluestone terrace
    //   eastPostPos:      (0.698, 0.734) -> Next to wooden lantern post (0.688, 0.72~0.768)
    //   fireflyNestPos:   (0.835, 0.431) -> Curved stone arch bridge
    //   lotusPedestalPos: (0.618, 0.312) -> North Qinglian carved glowing lotus disk
    //   goalPos:          (0.216, 0.616) -> West Qinglian waterside pavilion interior center
    startPos: Object.freeze({ x: 1024, y: 572 }),
    goalPos: Object.freeze({ x: 290, y: 466 }),
    solveRadius: 52,
    fireflyNestPos: Object.freeze({ x: 1122, y: 326 }),
    lotusPedestalPos: Object.freeze({ x: 831, y: 236 }),
    eastPostPos: Object.freeze({ x: 938, y: 555 }),
    eastLanternHookPos: Object.freeze({ x: 900, y: 497 }),
    eastWaterStepPos: Object.freeze({ x: 900, y: 608 }),
    pondConfluencePos: Object.freeze({ x: 688, y: 600 }),
    westWaterStepPos: Object.freeze({ x: 476, y: 586 }),
  }),
  Object.freeze({
    idx: 1,
    id: '2-2',
    name: '廊·冷暖双影',
    sealChar: '廊',
    hint: '旋转水廊双面镂空灯架搭桥引萤驻中洲石墩，再转灯架拼出琉璃双色影桥，借白粉照壁墙影绕断廊抵彼岸。',
    startPos: Object.freeze({ x: 1125, y: 560 }),
    goalPos: Object.freeze({ x: 255, y: 225 }),
    solveRadius: 46,
    lanternStandPos: Object.freeze({ x: 845, y: 440 }),
    perchAPos: Object.freeze({ x: 1065, y: 330 }),
    perchBPos: Object.freeze({ x: 625, y: 320 }),
  }),
  Object.freeze({
    idx: 2,
    id: '2-3',
    name: '窟·转碑折月',
    sealChar: '夏',
    hint: '点击或按 E 旋转两座青石铜镜碑（每转 45°）将天窗冷月二次折射穿水阁雕窗成影，再引流萤补齐末段断影出窟。',
    startPos: Object.freeze({ x: 1115, y: 545 }),
    goalPos: Object.freeze({ x: 185, y: 360 }),
    solveRadius: 48,
    skylightPos: Object.freeze({ x: 1225, y: 95 }),
    stele1Pos: Object.freeze({ x: 1055, y: 515 }),
    stele2Pos: Object.freeze({ x: 945, y: 220 }),
    fireflyNestPos: Object.freeze({ x: 1130, y: 355 }),
    midPerchPos: Object.freeze({ x: 535, y: 455 }),
  }),
]);

export function getSummerLevelConfig(levelIdx) {
  return SUMMER_LEVELS[clamp(levelIdx | 0, 0, SUMMER_LEVELS.length - 1)];
}

export function createSummerLevelState(levelIdx = 0) {
  const cfg = getSummerLevelConfig(levelIdx);
  return {
    levelIdx: cfg.idx,
    levelId: cfg.id,
    playerX: cfg.startPos.x,
    playerY: cfg.startPos.y,
    facingX: -1,
    facingY: 0,
    // 2-1: 'carried' | 'east_post'; 2-2 & 2-3: 'carried'
    lanternState: 'carried',
    // 2-1: 'nest' | 'following' | 'lotus_pedestal'
    // 2-2: 'perchA' | 'following' | 'perchB'
    // 2-3: 'nest' | 'following' | 'midPerch'
    fireflyState: cfg.id === '2-2' ? 'perchA' : 'nest',
    // 2-2 rotatable double-sided lattice lantern stand: 0 | 1 | 2
    standAngle: 0,
    standVisualDeg: 0,
    // 2-3 rotatable bronze mirror steles: 0..7 (each step = 45 deg)
    stele1: 0,
    stele2: 0,
    stele1VisualDeg: 0,
    stele2VisualDeg: 0,
    solved: false,
    stepCount: 0,
  };
}

function distToSegmentSq(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) {
    const dx = px - ax;
    const dy = py - ay;
    return { distSq: dx * dx + dy * dy, cx: ax, cy: ay, t: 0 };
  }
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return { distSq: dx * dx + dy * dy, cx, cy, t };
}

/**
 * Evaluate active optical beams, flat pond-water shadow bridges (Mechanism A at Y=0.015),
 * vertical white-screen-wall shadow ledges (Mechanism B), and walkable 3D capsules.
 */
export function evaluateSummerState(state) {
  const cfg = getSummerLevelConfig(state.levelIdx);
  const capsules = [];
  const waterShadows = [];
  const wallShadows = [];
  const lightBeams = [];

  if (cfg.id === '2-1') {
    // Exact painted stone walkways & staircases on `summer_2_1_lotus_pond.jpg` (1344 x 756):
    capsules.push(
      // 1. East Bluestone Departure Terrace & Descending Water Stairs
      { id: 'east_terrace_main', ax: 1044, ay: 584, bx: 938, by: 555, r: 44, surface: 'stone', deckKind: 'stone' },
      { id: 'east_water_stairs_top', ax: 966, ay: 590, bx: 896, by: 596, r: 30, surface: 'stone', deckKind: 'stone' },
      { id: 'east_water_stairs_bot', ax: 966, ay: 598, bx: 900, by: 612, r: 30, surface: 'stone', deckKind: 'stone' },
      // 2. East Ascending Stone Stairs (between inner & outer carved stone balustrades)
      { id: 'east_stairs_low', ax: 1024, ay: 572, bx: 1076, by: 522, r: 28, surface: 'stone', deckKind: 'stone' },
      { id: 'east_stairs_mid', ax: 1076, ay: 522, bx: 1134, by: 472, r: 24, surface: 'stone', deckKind: 'stone' },
      { id: 'east_stairs_top', ax: 1134, ay: 472, bx: 1192, by: 412, r: 25, surface: 'stone', deckKind: 'stone' },
      // 3. Curved Stone Arch Bridge -> North Qinglian Lotus Platform
      { id: 'arch_bridge_e', ax: 1192, ay: 412, bx: 1176, by: 368, r: 23, surface: 'stone', deckKind: 'stone' },
      { id: 'arch_bridge_m1', ax: 1176, ay: 368, bx: 1122, by: 326, r: 23, surface: 'stone', deckKind: 'stone' },
      { id: 'arch_bridge_m2', ax: 1122, ay: 326, bx: 1052, by: 294, r: 23, surface: 'stone', deckKind: 'stone' },
      { id: 'arch_bridge_w', ax: 1052, ay: 294, bx: 972, by: 278, r: 25, surface: 'stone', deckKind: 'stone' },
      // 4. North Qinglian Firefly Platform (glowing carved lotus medallion)
      { id: 'north_platform_entry', ax: 972, ay: 278, bx: 831, by: 236, r: 34, surface: 'stone', deckKind: 'stone' },
      { id: 'north_lotus_disk', ax: 866, ay: 242, bx: 782, by: 226, r: 40, surface: 'stone', deckKind: 'stone' },
      // 5. West Qinglian Waterside Pavilion Stairs, Terrace & Interior Goal
      { id: 'west_water_stairs', ax: 476, ay: 586, bx: 418, by: 554, r: 28, surface: 'stone', deckKind: 'stone' },
      { id: 'west_terrace_se', ax: 472, ay: 562, bx: 360, by: 524, r: 32, surface: 'stone', deckKind: 'stone' },
      { id: 'west_terrace_sw', ax: 360, ay: 524, bx: 224, by: 516, r: 32, surface: 'stone', deckKind: 'stone' },
      { id: 'west_pavilion_se_steps', ax: 360, ay: 524, bx: 290, by: 466, r: 32, surface: 'stone', deckKind: 'stone' },
      { id: 'west_pavilion_sw_steps', ax: 224, ay: 516, bx: 290, by: 466, r: 30, surface: 'stone', deckKind: 'stone' }
    );

    const coldShadowActive = state.fireflyState === 'lotus_pedestal';
    const warmShadowActive = state.lanternState === 'east_post';

    if (coldShadowActive) {
      lightBeams.push({
        kind: 'cyan',
        from: { x: 831, y: 236 },
        to: { x: 582, y: 594 },
      });
      waterShadows.push({
        id: 'cold_lotus_shadow',
        tone: 'cyan',
        ax: 702,
        ay: 601,
        bx: 474,
        by: 586,
        width: 58,
        casterPos: { x: 831, y: 236 },
      });
      capsules.push({
        id: 'bridge_cold',
        ax: 702,
        ay: 601,
        bx: 474,
        by: 586,
        r: 30,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });
    }

    if (warmShadowActive) {
      lightBeams.push({
        kind: 'cinnabar',
        from: { x: 900, y: 497 },
        to: { x: 792, y: 606 },
      });
      waterShadows.push({
        id: 'warm_rock_shadow',
        tone: 'cinnabar',
        ax: 904,
        ay: 612,
        bx: 674,
        by: 599,
        width: 58,
        casterPos: { x: 900, y: 497 },
      });
      capsules.push({
        id: 'bridge_warm',
        ax: 904,
        ay: 612,
        bx: 674,
        by: 599,
        r: 30,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });
    }

    const distGoal = Math.hypot(state.playerX - cfg.goalPos.x, state.playerY - cfg.goalPos.y);
    return {
      levelId: cfg.id,
      capsules,
      waterShadows,
      wallShadows,
      lightBeams,
      coldShadowActive,
      warmShadowActive,
      bridgeConnected: coldShadowActive && warmShadowActive,
      isSolved: distGoal <= cfg.solveRadius && coldShadowActive && warmShadowActive,
    };
  }

  if (cfg.id === '2-2') {
    capsules.push(
      { id: 'se_corr_a', ax: 1145, ay: 560, bx: 920, by: 560, r: 40, surface: 'stone', deckKind: 'wood' },
      { id: 'se_corr_b', ax: 920, ay: 560, bx: 920, by: 440, r: 38, surface: 'stone', deckKind: 'wood' },
      { id: 'ne_spur', ax: 920, ay: 440, bx: 1065, by: 330, r: 36, surface: 'stone', deckKind: 'wood' },
      { id: 'center_dais', ax: 920, ay: 440, bx: 845, by: 440, r: 40, surface: 'stone', deckKind: 'wood' },
      { id: 'mid_islet', ax: 650, ay: 324, bx: 605, by: 316, r: 38, surface: 'stone', deckKind: 'stone' },
      { id: 'west_south', ax: 365, ay: 515, bx: 275, by: 515, r: 36, surface: 'stone', deckKind: 'wood' },
      { id: 'west_north_goal', ax: 275, ay: 350, bx: 255, by: 215, r: 44, surface: 'stone', deckKind: 'wood' }
    );

    const warmToIslet = state.standAngle === 1;
    const warmRelayAndWall = state.standAngle === 2;
    const coldFromIslet = state.fireflyState === 'perchB';

    if (state.standAngle === 0) {
      lightBeams.push(
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 885, y: 635 } },
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 805, y: 245 } }
      );
    } else if (warmToIslet) {
      lightBeams.push(
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 760, y: 390 } },
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 945, y: 500 } }
      );
      waterShadows.push({
        id: 'warm_to_islet',
        tone: 'cinnabar',
        ax: 845,
        ay: 440,
        bx: 640,
        by: 324,
        width: 52,
        casterPos: { x: 760, y: 390 },
      });
      capsules.push({
        id: 'bridge_to_islet',
        ax: 845,
        ay: 440,
        bx: 640,
        by: 324,
        r: 30,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });
    } else if (warmRelayAndWall) {
      lightBeams.push(
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 735, y: 452 } },
        { kind: 'cinnabar', from: { x: 845, y: 440 }, to: { x: 430, y: 430 } }
      );
      waterShadows.push({
        id: 'warm_glazed_half',
        tone: 'cinnabar',
        ax: 845,
        ay: 440,
        bx: 540,
        by: 476,
        width: 54,
        casterPos: { x: 735, y: 452 },
      });
      capsules.push({
        id: 'bridge_warm_glazed',
        ax: 845,
        ay: 440,
        bx: 540,
        by: 476,
        r: 30,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });

      wallShadows.push({
        id: 'white_screen_wall_shadow',
        tone: 'cinnabar_ink',
        ax: 275,
        ay: 515,
        bx: 275,
        by: 350,
      });
      capsules.push({
        id: 'wall_b_bypass',
        ax: 275,
        ay: 515,
        bx: 275,
        by: 350,
        r: 28,
        surface: 'shadow',
        deckKind: 'wall_shadow',
      });
    }

    if (coldFromIslet) {
      lightBeams.push({
        kind: 'cyan',
        from: { x: 625, y: 320 },
        to: { x: 560, y: 410 },
      });
      waterShadows.push({
        id: 'cold_glazed_half',
        tone: 'cyan',
        ax: 560,
        ay: 476,
        bx: 355,
        by: 515,
        width: 54,
        casterPos: { x: 560, y: 410 },
      });
      capsules.push({
        id: 'bridge_cold_glazed',
        ax: 560,
        ay: 476,
        bx: 355,
        by: 515,
        r: 30,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });
    }

    const glazedConnected = warmRelayAndWall && coldFromIslet;
    const distGoal = Math.hypot(state.playerX - cfg.goalPos.x, state.playerY - cfg.goalPos.y);
    return {
      levelId: cfg.id,
      capsules,
      waterShadows,
      wallShadows,
      lightBeams,
      warmToIslet,
      warmRelayAndWall,
      coldFromIslet,
      bridgeConnected: glazedConnected,
      isSolved: distGoal <= cfg.solveRadius && glazedConnected,
    };
  }

  // Level 2-3: 窟·转碑折月 (Moonlit Grotto Lotus Pool)
  capsules.push(
    { id: 'se_ledge', ax: 1130, ay: 550, bx: 990, by: 495, r: 44, surface: 'stone', deckKind: 'stone' },
    { id: 'east_gal_s', ax: 1095, ay: 525, bx: 1130, by: 355, r: 38, surface: 'stone', deckKind: 'stone' },
    { id: 'east_gal_n', ax: 1130, ay: 355, bx: 945, by: 220, r: 38, surface: 'stone', deckKind: 'stone' },
    { id: 'mid_pool_islet', ax: 565, ay: 455, bx: 515, by: 455, r: 38, surface: 'stone', deckKind: 'stone' },
    { id: 'west_exit', ax: 255, ay: 375, bx: 155, by: 355, r: 46, surface: 'stone', deckKind: 'stone' }
  );

  lightBeams.push({
    kind: 'moon',
    from: cfg.skylightPos,
    to: cfg.stele1Pos,
  });

  const stele1HitsStele2 = state.stele1 === 2;
  if (stele1HitsStele2) {
    lightBeams.push({
      kind: 'moon',
      from: cfg.stele1Pos,
      to: cfg.stele2Pos,
    });
  } else {
    const a1 = -Math.PI * 0.15 - state.stele1 * (Math.PI / 4);
    lightBeams.push({
      kind: 'moon_miss',
      from: cfg.stele1Pos,
      to: {
        x: cfg.stele1Pos.x + Math.cos(a1) * 260,
        y: cfg.stele1Pos.y + Math.sin(a1) * 210,
      },
    });
  }

  const moonlightWindowShadow = stele1HitsStele2 && state.stele2 === 2;
  if (stele1HitsStele2) {
    if (moonlightWindowShadow) {
      lightBeams.push({
        kind: 'moon',
        from: cfg.stele2Pos,
        to: { x: 775, y: 365 },
      });
      waterShadows.push({
        id: 'moon_carved_window_shadow',
        tone: 'moon',
        ax: 995,
        ay: 495,
        bx: 555,
        by: 455,
        width: 58,
        casterPos: { x: 775, y: 365 },
      });
      capsules.push({
        id: 'bridge_moon_window',
        ax: 995,
        ay: 495,
        bx: 555,
        by: 455,
        r: 32,
        surface: 'shadow',
        deckKind: 'water_shadow',
      });
    } else {
      const a2 = Math.PI * 0.92 - state.stele2 * (Math.PI / 4);
      lightBeams.push({
        kind: 'moon_miss',
        from: cfg.stele2Pos,
        to: {
          x: cfg.stele2Pos.x + Math.cos(a2) * 250,
          y: cfg.stele2Pos.y + Math.sin(a2) * 190,
        },
      });
    }
  }

  const fireflyFinalBridge = state.fireflyState === 'midPerch';
  if (fireflyFinalBridge) {
    lightBeams.push({
      kind: 'cyan',
      from: cfg.midPerchPos,
      to: { x: 435, y: 428 },
    });
    waterShadows.push({
      id: 'firefly_final_shadow',
      tone: 'cyan',
      ax: 525,
      ay: 455,
      bx: 245,
      by: 375,
      width: 54,
      casterPos: { x: 435, y: 428 },
    });
    capsules.push({
      id: 'bridge_firefly_exit',
      ax: 525,
      ay: 455,
      bx: 245,
      by: 375,
      r: 32,
      surface: 'shadow',
      deckKind: 'water_shadow',
    });
  }

  const allConnected = moonlightWindowShadow && fireflyFinalBridge;
  const distGoal = Math.hypot(state.playerX - cfg.goalPos.x, state.playerY - cfg.goalPos.y);
  return {
    levelId: cfg.id,
    capsules,
    waterShadows,
    wallShadows,
    lightBeams,
    stele1HitsStele2,
    moonlightWindowShadow,
    fireflyFinalBridge,
    bridgeConnected: allConnected,
    isSolved: distGoal <= cfg.solveRadius && allConnected,
  };
}

export function sampleSummerSurfaceAt(evalResult, x, y) {
  let insideStone = false;
  let insideWallShadow = false;
  let insideWaterShadow = false;
  let minStoneEdgeRatio = Infinity;

  for (const cap of evalResult.capsules) {
    const { distSq } = distToSegmentSq(x, y, cap.ax, cap.ay, cap.bx, cap.by);
    if (distSq <= cap.r * cap.r) {
      if (cap.deckKind === 'wall_shadow') {
        insideWallShadow = true;
      } else if (cap.surface === 'shadow') {
        insideWaterShadow = true;
      } else {
        insideStone = true;
        const ratio = Math.sqrt(distSq) / Math.max(1, cap.r);
        if (ratio < minStoneEdgeRatio) minStoneEdgeRatio = ratio;
      }
    }
  }

  if (insideWallShadow) {
    return { walkable: true, surface: 'shadow', deckKind: 'wall_shadow', heightY: DECK_SURFACE_Y };
  }
  if (insideWaterShadow && !insideStone) {
    return { walkable: true, surface: 'shadow', deckKind: 'water_shadow', heightY: WATER_SHADOW_Y + 0.005 };
  }
  if (insideStone && insideWaterShadow) {
    // Smooth stepped landing ramp between stone terrace (0.24m) and flat water shadow (0.02m)
    const t = clamp((minStoneEdgeRatio - 0.55) / 0.45, 0, 1);
    return {
      walkable: true,
      surface: t > 0.5 ? 'shadow' : 'stone',
      deckKind: t > 0.5 ? 'water_shadow' : 'stone',
      heightY: lerp(DECK_SURFACE_Y, WATER_SHADOW_Y + 0.005, t),
    };
  }
  if (insideStone) {
    return { walkable: true, surface: 'stone', deckKind: 'stone', heightY: DECK_SURFACE_Y };
  }
  return { walkable: false, surface: 'stone', deckKind: 'none', heightY: WATER_SURFACE_Y };
}

export function isSummerPointWalkable(evalResult, x, y) {
  return sampleSummerSurfaceAt(evalResult, x, y).walkable;
}

/**
 * Smooth capsule-union sliding movement clamp: zero corner snagging, zero open-water walking.
 */
export function clampSummerMove2D(evalResult, fromX, fromY, toX, toY) {
  if (isSummerPointWalkable(evalResult, toX, toY)) {
    return { x: toX, y: toY, blocked: false };
  }
  if (isSummerPointWalkable(evalResult, toX, fromY)) {
    return { x: toX, y: fromY, blocked: false };
  }
  if (isSummerPointWalkable(evalResult, fromX, toY)) {
    return { x: fromX, y: toY, blocked: false };
  }

  let bestPt = { x: fromX, y: fromY };
  let bestScore = Infinity;
  for (const cap of evalResult.capsules) {
    const fromCheck = distToSegmentSq(fromX, fromY, cap.ax, cap.ay, cap.bx, cap.by);
    if (fromCheck.distSq > (cap.r + 6) * (cap.r + 6)) continue;

    const toProj = distToSegmentSq(toX, toY, cap.ax, cap.ay, cap.bx, cap.by);
    const d = Math.sqrt(toProj.distSq);
    let px = toX;
    let py = toY;
    if (d > cap.r - 0.5 && d > 1e-5) {
      const k = (cap.r - 0.5) / d;
      px = toProj.cx + (toX - toProj.cx) * k;
      py = toProj.cy + (toY - toProj.cy) * k;
    }
    const errSq = (px - toX) * (px - toX) + (py - toY) * (py - toY);
    if (errSq < bestScore) {
      bestScore = errSq;
      bestPt = { x: px, y: py };
    }
  }
  const moved = Math.hypot(bestPt.x - fromX, bestPt.y - fromY) > 0.15;
  return { x: bestPt.x, y: bestPt.y, blocked: !moved };
}

/**
 * Compute smooth multi-waypoint navigation path across active 3D capsules for click-to-walk.
 */
export function findSummerWaypointPath(evalResult, startPt, rawGoalPt) {
  let goalPt = { x: rawGoalPt.x, y: rawGoalPt.y };
  if (!isSummerPointWalkable(evalResult, goalPt.x, goalPt.y)) {
    let bestD = Infinity;
    for (const cap of evalResult.capsules) {
      const proj = distToSegmentSq(rawGoalPt.x, rawGoalPt.y, cap.ax, cap.ay, cap.bx, cap.by);
      const d = Math.sqrt(proj.distSq);
      const pen = Math.max(0, d - cap.r);
      if (pen < bestD) {
        bestD = pen;
        if (d > 1e-5) {
          const k = Math.min(1, (cap.r - 2) / d);
          goalPt = {
            x: proj.cx + (rawGoalPt.x - proj.cx) * k,
            y: proj.cy + (rawGoalPt.y - proj.cy) * k,
          };
        } else {
          goalPt = { x: proj.cx, y: proj.cy };
        }
      }
    }
  }

  const nodes = [{ x: startPt.x, y: startPt.y }];
  for (const cap of evalResult.capsules) {
    nodes.push({ x: cap.ax, y: cap.ay });
    nodes.push({ x: cap.bx, y: cap.by });
    nodes.push({ x: (cap.ax + cap.bx) * 0.5, y: (cap.ay + cap.by) * 0.5 });
  }
  const goalIdx = nodes.length;
  nodes.push(goalPt);

  function segmentWalkable(p0, p1) {
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(2, Math.ceil(dist / 14));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!isSummerPointWalkable(evalResult, lerp(p0.x, p1.x, t), lerp(p0.y, p1.y, t))) {
        return false;
      }
    }
    return true;
  }

  if (segmentWalkable(nodes[0], nodes[goalIdx])) {
    return [goalPt];
  }

  const N = nodes.length;
  const distArr = new Float64Array(N).fill(Infinity);
  const prevArr = new Int32Array(N).fill(-1);
  const used = new Uint8Array(N);
  distArr[0] = 0;

  for (let iter = 0; iter < N; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < N; i++) {
      if (!used[i] && distArr[i] < best) {
        best = distArr[i];
        u = i;
      }
    }
    if (u === -1 || u === goalIdx) break;
    used[u] = 1;
    for (let v = 0; v < N; v++) {
      if (used[v]) continue;
      const w = Math.hypot(nodes[v].x - nodes[u].x, nodes[v].y - nodes[u].y);
      if (distArr[u] + w >= distArr[v]) continue;
      if (segmentWalkable(nodes[u], nodes[v])) {
        distArr[v] = distArr[u] + w;
        prevArr[v] = u;
      }
    }
  }

  let targetIdx = goalIdx;
  if (!Number.isFinite(distArr[goalIdx])) {
    let bestRemain = Infinity;
    for (let i = 0; i < N - 1; i++) {
      if (!Number.isFinite(distArr[i])) continue;
      const rem = Math.hypot(nodes[i].x - rawGoalPt.x, nodes[i].y - rawGoalPt.y);
      if (rem < bestRemain) {
        bestRemain = rem;
        targetIdx = i;
      }
    }
  }

  const path = [];
  let cur = targetIdx;
  while (cur > 0 && cur !== -1) {
    path.push(nodes[cur]);
    cur = prevArr[cur];
  }
  path.reverse();
  return path;
}

// ============================================================================
// Pure Discrete State-Space Graph & BFS Deadlock-Free Verifier (Levels 2-1..2-3)
// ============================================================================

function getDiscreteSummerSpec(levelId) {
  if (levelId === '2-1') {
    return {
      levelId: '2-1',
      initial: { zone: 'eastShore', firefly: 'nest', lantern: 'carried' },
      serialize: (s) => `${s.zone}|ff:${s.firefly}|lan:${s.lantern}`,
      isGoal: (s) => s.zone === 'westPavilion',
      getTransitions(s) {
        const next = [];
        if (s.zone === 'eastShore') {
          if (s.firefly === 'nest' && s.lantern === 'carried') {
            next.push({
              action: 'guide_fireflies_to_north_lotus_pedestal',
              state: { ...s, firefly: 'lotus_pedestal' },
            });
          }
          if (s.lantern === 'carried') {
            next.push({
              action: 'hang_cinnabar_lantern_on_east_post',
              state: { ...s, lantern: 'east_post' },
            });
          } else if (s.lantern === 'east_post') {
            next.push({
              action: 'take_cinnabar_lantern_from_east_post',
              state: { ...s, lantern: 'carried' },
            });
          }
          if (s.firefly === 'lotus_pedestal' && s.lantern === 'east_post') {
            next.push({
              action: 'cross_cold_warm_water_shadow_to_west_pavilion',
              state: { ...s, zone: 'westPavilion' },
            });
          }
        }
        return next;
      },
    };
  }

  if (levelId === '2-2') {
    return {
      levelId: '2-2',
      initial: { zone: 'eastCorridor', standAngle: 0, firefly: 'perchA' },
      serialize: (s) => `${s.zone}|stand:${s.standAngle}|ff:${s.firefly}`,
      isGoal: (s) => s.zone === 'westMoonGate',
      getTransitions(s) {
        const next = [];
        if (s.zone === 'eastCorridor') {
          const nextAngle = (s.standAngle + 1) % 3;
          next.push({
            action: `rotate_double_lantern_stand(${nextAngle})`,
            state: { ...s, standAngle: nextAngle },
          });
          if (s.standAngle === 1 && s.firefly === 'perchA') {
            next.push({
              action: 'guide_fireflies_across_to_mid_islet_perch_and_return',
              state: { ...s, firefly: 'perchB' },
            });
          }
          if (s.standAngle === 1) {
            next.push({
              action: 'walk_to_mid_islet',
              state: { ...s, zone: 'midIslet' },
            });
          }
          if (s.standAngle === 2 && s.firefly === 'perchB') {
            next.push({
              action: 'cross_glazed_dual_shadow_and_white_screen_wall_to_goal',
              state: { ...s, zone: 'westMoonGate' },
            });
          }
        } else if (s.zone === 'midIslet') {
          if (s.firefly === 'perchA') {
            next.push({
              action: 'settle_fireflies_on_mid_islet_perch',
              state: { ...s, firefly: 'perchB' },
            });
          }
          if (s.standAngle === 1) {
            next.push({
              action: 'return_to_east_corridor',
              state: { ...s, zone: 'eastCorridor' },
            });
          }
        }
        return next;
      },
    };
  }

  if (levelId === '2-3') {
    return {
      levelId: '2-3',
      initial: { zone: 'eastGrotto', stele1: 0, stele2: 0, firefly: 'nest' },
      serialize: (s) => `${s.zone}|s1:${s.stele1}|s2:${s.stele2}|ff:${s.firefly}`,
      isGoal: (s) => s.zone === 'grottoExit',
      getTransitions(s) {
        const next = [];
        const moonBridge = s.stele1 === 2 && s.stele2 === 2;

        if (s.zone === 'eastGrotto') {
          next.push({
            action: `rotate_stele1_45(${((s.stele1 + 1) % 8) * 45}°)`,
            state: { ...s, stele1: (s.stele1 + 1) % 8 },
          });
          next.push({
            action: `rotate_stele2_45(${((s.stele2 + 1) % 8) * 45}°)`,
            state: { ...s, stele2: (s.stele2 + 1) % 8 },
          });

          if (moonBridge && s.firefly === 'nest') {
            next.push({
              action: 'guide_fireflies_across_moonlit_window_shadow_to_mid_islet',
              state: { ...s, zone: 'midPoolIslet', firefly: 'midPerch' },
            });
          } else if (moonBridge) {
            next.push({
              action: 'walk_moonlit_window_shadow_to_mid_islet',
              state: { ...s, zone: 'midPoolIslet' },
            });
          }
        } else if (s.zone === 'midPoolIslet') {
          if (moonBridge) {
            next.push({
              action: 'walk_back_to_east_grotto',
              state: { ...s, zone: 'eastGrotto' },
            });
          }
          if (moonBridge && s.firefly === 'midPerch') {
            next.push({
              action: 'cross_firefly_bridge_out_of_grotto_into_autumn',
              state: { ...s, zone: 'grottoExit' },
            });
          }
        }
        return next;
      },
    };
  }

  throw new Error(`Unknown Summer levelId: ${levelId}`);
}

export function solveSummerLevelBFS(levelIdOrIdx) {
  const levelId =
    typeof levelIdOrIdx === 'number'
      ? getSummerLevelConfig(levelIdOrIdx).id
      : String(levelIdOrIdx);
  return runBFSDeadlockAudit(getDiscreteSummerSpec(levelId));
}

export function solveAllSummerLevels() {
  return SUMMER_LEVELS.map((lv) => solveSummerLevelBFS(lv.id));
}
