/**
 * 《影谷长卷》卷四 · 冬夜《风雪寒林 · 暴雪夜行》纯逻辑状态机与 BFS 无死锁求解器
 * (`src/fullgame/winter/winterLogic.mjs`)
 *
 * 零 DOM / WebGL 依赖，既可由 Node.js 验收脚本直接运行 BFS 验证，
 * 也可由 `winterChapter.mjs` 实时驱动 3 关第一人称真 3D 光影机关。
 */

export const WINTER_LEVEL_SPECS = Object.freeze({
  '4-1': Object.freeze({
    id: '4-1',
    name: '雪·举灯松影',
    mechanism: 'A',
    hint: '寻左首朔风石墩高举宫灯（F）并叩印暂挂（E），令枯松长影斜跨冰裂雪壑',
    spawn: Object.freeze({ x: 0.35, z: 3.75, yaw: 0.06, pitch: -0.04 }),
    pinePos: Object.freeze({ x: -0.45, z: -0.35 }),
    bridgeTarget: Object.freeze({ x: 1.35, z: -4.75 }),
    goalBeacon: Object.freeze({ x: 1.35, z: -6.85, radius: 1.55 }),
    plinths: Object.freeze([
      Object.freeze({
        id: 'plinth_left',
        label: '左石墩 · 朔风位',
        seal: '朔',
        x: -2.35,
        z: 1.15,
        isCorrect: true,
      }),
      Object.freeze({
        id: 'plinth_center',
        label: '中石墩 · 寒中位',
        seal: '中',
        x: -0.15,
        z: 1.48,
        isCorrect: false,
      }),
      Object.freeze({
        id: 'plinth_right',
        label: '右石墩 · 东崖位',
        seal: '东',
        x: 2.15,
        z: 1.20,
        isCorrect: false,
      }),
    ]),
  }),

  '4-2': Object.freeze({
    id: '4-2',
    name: '薪·屏风定火',
    mechanism: 'A+B',
    hint: '依次转动西屏、北屏（E）挡风定住篝火投出前段雪道松影，再登右侧石台高举宫灯（F）补齐峭壁侧影',
    spawn: Object.freeze({ x: 0.15, z: 3.85, yaw: 0.04, pitch: -0.04 }),
    bonfirePos: Object.freeze({ x: -0.80, z: 1.00 }),
    frontPinePos: Object.freeze({ x: 0.35, z: -0.95 }),
    sidePinePos: Object.freeze({ x: 1.75, z: -3.45 }),
    sideTerrace: Object.freeze({ x: 2.30, z: -1.55, radius: 1.45 }),
    screens: Object.freeze([
      Object.freeze({
        id: 'west_screen',
        label: '西首古石挡风屏',
        seal: '西',
        x: -2.28,
        z: 1.05,
        targetAngleIdx: 1,
        anglesRad: Object.freeze([-0.72, 0.22, 1.12]),
      }),
      Object.freeze({
        id: 'north_screen',
        label: '北首古石挡风屏',
        seal: '北',
        x: -1.28,
        z: -0.22,
        targetAngleIdx: 1,
        anglesRad: Object.freeze([0.95, -0.35, -1.22]),
      }),
    ]),
    goalGate: Object.freeze({ x: 1.45, z: -7.55, radius: 1.55 }),
  }),

  '4-3': Object.freeze({
    id: '4-3',
    name: '巅·雪屏归案',
    mechanism: 'B',
    hint: '调正三面镂空松石屏（E）并将宫灯挂上坛侧铜钩（E）拼合《雪景寒林》巨影，步入墨门归灯古画案',
    spawn: Object.freeze({ x: 0.0, z: 3.95, yaw: 0.0, pitch: -0.02 }),
    bonfirePos: Object.freeze({ x: 0.0, z: 0.65 }),
    spiritWallZ: -3.55,
    screens: Object.freeze([
      Object.freeze({
        id: 'screen_0',
        label: '左屏 · 苍根石屏',
        seal: '根',
        x: -1.95,
        z: -0.85,
        targetIdx: 1,
        anglesRad: Object.freeze([-0.68, 0.24, 0.96]),
      }),
      Object.freeze({
        id: 'screen_1',
        label: '中屏 · 盘干石屏',
        seal: '干',
        x: 0.0,
        z: -1.18,
        targetIdx: 1,
        anglesRad: Object.freeze([0.64, 0.0, -0.64]),
      }),
      Object.freeze({
        id: 'screen_2',
        label: '右屏 · 寒冠石屏',
        seal: '冠',
        x: 1.95,
        z: -0.85,
        targetIdx: 1,
        anglesRad: Object.freeze([0.72, -0.24, -0.96]),
      }),
    ]),
    bronzeHook: Object.freeze({
      id: 'bronze_hook',
      label: '坛侧蟠螭铜钩',
      seal: '钩',
      x: 3.05,
      z: 1.05,
    }),
    paintingDesk: Object.freeze({
      id: 'painting_desk',
      label: '雪巅古画案',
      seal: '归',
      x: 0.0,
      z: -6.15,
      radius: 1.55,
    }),
  }),
});

export function createInitialLevelState(levelId) {
  if (levelId === '4-1') {
    return {
      levelId: '4-1',
      zone: 'start',
      activePlinth: null,
      lanternRaised: false,
      bridgeCondensed: false,
      completed: false,
    };
  }
  if (levelId === '4-2') {
    return {
      levelId: '4-2',
      zone: 'hearth_yard',
      westAngle: 0,
      northAngle: 0,
      lanternRaised: false,
      bonfireStable: false,
      cliffShadowCondensed: false,
      completed: false,
    };
  }
  if (levelId === '4-3') {
    return {
      levelId: '4-3',
      zone: 'altar',
      screen0: 0,
      screen1: 0,
      screen2: 0,
      hookLantern: false,
      portalOpen: false,
      completed: false,
    };
  }
  throw new Error(`Unknown winter levelId: ${levelId}`);
}

export function serializeLevelState(state) {
  if (state.levelId === '4-1') {
    return `4-1|${state.zone}|${state.activePlinth || '-'}|${state.lanternRaised ? 1 : 0}|${state.bridgeCondensed ? 1 : 0}|${state.completed ? 1 : 0}`;
  }
  if (state.levelId === '4-2') {
    return `4-2|${state.zone}|${state.westAngle}|${state.northAngle}|${state.lanternRaised ? 1 : 0}|${state.bonfireStable ? 1 : 0}|${state.cliffShadowCondensed ? 1 : 0}|${state.completed ? 1 : 0}`;
  }
  if (state.levelId === '4-3') {
    return `4-3|${state.zone}|${state.screen0}|${state.screen1}|${state.screen2}|${state.hookLantern ? 1 : 0}|${state.portalOpen ? 1 : 0}|${state.completed ? 1 : 0}`;
  }
  return JSON.stringify(state);
}

export function getAvailableActions(levelId, state) {
  if (state.completed) return [];

  if (levelId === '4-1') {
    const actions = ['toggle_lantern'];
    for (const p of ['plinth_left', 'plinth_center', 'plinth_right']) {
      if (state.zone !== p) actions.push(`move_${p}`);
    }
    if (state.zone === 'plinth_left' && state.lanternRaised && !state.bridgeCondensed) {
      actions.push('condense_plinth');
    }
    if (state.bridgeCondensed) {
      actions.push('cross_shadow_bridge');
    }
    return actions;
  }

  if (levelId === '4-2') {
    const actions = ['toggle_lantern'];
    if (state.zone === 'hearth_yard') {
      actions.push('rotate_west_screen', 'rotate_north_screen', 'move_side_terrace');
    } else if (state.zone === 'side_terrace') {
      actions.push('move_hearth_yard');
    }
    if (state.bonfireStable && state.cliffShadowCondensed) {
      actions.push('cross_to_mountain_gate');
    }
    return actions;
  }

  if (levelId === '4-3') {
    const actions = [
      'rotate_screen_0',
      'rotate_screen_1',
      'rotate_screen_2',
      'toggle_hook_lantern',
    ];
    if (state.portalOpen) {
      actions.push('return_lantern_to_desk');
    }
    return actions;
  }

  throw new Error(`Unknown winter levelId: ${levelId}`);
}

function syncDerived42(next) {
  next.bonfireStable = next.westAngle === 1 && next.northAngle === 1;
  if (next.bonfireStable && next.zone === 'side_terrace' && next.lanternRaised) {
    next.cliffShadowCondensed = true;
  }
  if (!next.bonfireStable) {
    next.cliffShadowCondensed = false;
  }
  return next;
}

function syncDerived43(next) {
  if (next.screen0 === 1 && next.screen1 === 1 && next.screen2 === 1 && next.hookLantern) {
    next.portalOpen = true;
  }
  return next;
}

export function applyAction(levelId, state, actionId) {
  const next = { ...state };

  if (levelId === '4-1') {
    if (actionId === 'toggle_lantern') {
      next.lanternRaised = !next.lanternRaised;
      return next;
    }
    if (actionId.startsWith('move_plinth_')) {
      next.zone = actionId.slice(5);
      return next;
    }
    if (actionId === 'condense_plinth') {
      if (next.zone === 'plinth_left' && next.lanternRaised) {
        next.activePlinth = 'plinth_left';
        next.bridgeCondensed = true;
      }
      return next;
    }
    if (actionId === 'cross_shadow_bridge') {
      if (next.bridgeCondensed) {
        next.zone = 'north_pavilion';
        next.completed = true;
      }
      return next;
    }
    return next;
  }

  if (levelId === '4-2') {
    if (actionId === 'rotate_west_screen' && next.zone === 'hearth_yard') {
      next.westAngle = (next.westAngle + 1) % 3;
      return syncDerived42(next);
    }
    if (actionId === 'rotate_north_screen' && next.zone === 'hearth_yard') {
      next.northAngle = (next.northAngle + 1) % 3;
      return syncDerived42(next);
    }
    if (actionId === 'move_side_terrace') {
      next.zone = 'side_terrace';
      return syncDerived42(next);
    }
    if (actionId === 'move_hearth_yard') {
      next.zone = 'hearth_yard';
      return syncDerived42(next);
    }
    if (actionId === 'toggle_lantern') {
      next.lanternRaised = !next.lanternRaised;
      return syncDerived42(next);
    }
    if (actionId === 'cross_to_mountain_gate') {
      if (next.bonfireStable && next.cliffShadowCondensed) {
        next.zone = 'mountain_gate';
        next.completed = true;
      }
      return next;
    }
    return next;
  }

  if (levelId === '4-3') {
    if (actionId === 'rotate_screen_0') {
      next.screen0 = (next.screen0 + 1) % 3;
      return syncDerived43(next);
    }
    if (actionId === 'rotate_screen_1') {
      next.screen1 = (next.screen1 + 1) % 3;
      return syncDerived43(next);
    }
    if (actionId === 'rotate_screen_2') {
      next.screen2 = (next.screen2 + 1) % 3;
      return syncDerived43(next);
    }
    if (actionId === 'toggle_hook_lantern') {
      next.hookLantern = !next.hookLantern;
      return syncDerived43(next);
    }
    if (actionId === 'return_lantern_to_desk') {
      if (next.portalOpen) {
        next.zone = 'sanctuary_desk';
        next.completed = true;
      }
      return next;
    }
    return next;
  }

  throw new Error(`Unknown winter levelId: ${levelId}`);
}

/**
 * Compute live 3D shadow alignment, storm damping, and walkable bridge parameters
 * from the logical state and player's real-time first-person coordinates.
 */
export function computeShadowProjection(levelId, state, playerPos = { x: 0, z: 3.5 }, raisedFactor = 0) {
  const spec = WINTER_LEVEL_SPECS[levelId];

  if (levelId === '4-1') {
    const srcX = state.bridgeCondensed ? -2.35 : playerPos.x;
    const srcZ = state.bridgeCondensed ? 1.15 : playerPos.z;
    const effRaise = state.bridgeCondensed ? 1.0 : raisedFactor;

    const dx = spec.pinePos.x - srcX;
    const dz = spec.pinePos.z - srcZ;
    const dist = Math.max(0.45, Math.hypot(dx, dz));
    const ux = dx / dist;
    const uz = dz / dist;

    // Raised lantern stretches pine shadow from 2.3m up to 5.15m across the chasm
    const reach = 2.35 + effRaise * 2.75;
    const tipX = spec.pinePos.x + ux * reach;
    const tipZ = spec.pinePos.z + uz * reach;
    const err = Math.hypot(tipX - spec.bridgeTarget.x, tipZ - spec.bridgeTarget.z);
    const alignment = Math.max(0, Math.min(1, 1 - err / 1.85));

    return {
      stormIntensity: state.bridgeCondensed ? 0.68 : 0.84,
      shadowOrigin: spec.pinePos,
      shadowTip: { x: tipX, z: tipZ },
      shadowReach: reach,
      shadowAngleY: Math.atan2(ux, uz),
      alignment,
      bridgeActive: state.bridgeCondensed,
    };
  }

  if (levelId === '4-2') {
    const shieldCount = (state.westAngle === 1 ? 1 : 0) + (state.northAngle === 1 ? 1 : 0);
    const stormIntensity = shieldCount === 2 ? 0.30 : shieldCount === 1 ? 0.62 : 0.92;
    const frontBridgeActive = state.bonfireStable;
    const onTerraceDist = Math.hypot(
      playerPos.x - spec.sideTerrace.x,
      playerPos.z - spec.sideTerrace.z
    );
    const liveCliffPreview =
      frontBridgeActive && onTerraceDist < 2.2 ? Math.max(0.15, raisedFactor) : 0.0;
    const cliffStrength = state.cliffShadowCondensed ? 1.0 : liveCliffPreview;

    return {
      stormIntensity,
      shieldCount,
      frontBridgeActive,
      cliffShadowActive: state.cliffShadowCondensed,
      cliffStrength,
      dualBridgeActive: frontBridgeActive && state.cliffShadowCondensed,
    };
  }

  if (levelId === '4-3') {
    const alignedCount =
      (state.screen0 === 1 ? 1 : 0) +
      (state.screen1 === 1 ? 1 : 0) +
      (state.screen2 === 1 ? 1 : 0) +
      (state.hookLantern ? 1 : 0);
    return {
      stormIntensity: state.portalOpen ? 0.36 : 0.78 - alignedCount * 0.08,
      alignedCount,
      pieces: [
        state.screen0 === 1,
        state.screen1 === 1,
        state.screen2 === 1,
        state.hookLantern || state.portalOpen,
      ],
      portalOpen: state.portalOpen,
    };
  }

  return { stormIntensity: 0.8 };
}

/**
 * Breadth-first search from any starting state to `completed === true`.
 */
function bfsFromState(levelId, startState) {
  const startKey = serializeLevelState(startState);
  if (startState.completed) {
    return { solvable: true, path: [] };
  }
  const queue = [{ state: startState, path: [] }];
  const visited = new Set([startKey]);
  let head = 0;

  while (head < queue.length) {
    const { state, path } = queue[head++];
    const actions = getAvailableActions(levelId, state);
    for (const act of actions) {
      const next = applyAction(levelId, state, act);
      if (next.completed) {
        return { solvable: true, path: [...path, act] };
      }
      const key = serializeLevelState(next);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: next, path: [...path, act] });
      }
    }
  }
  return { solvable: false, path: null };
}

/**
 * Exhaustively explores the entire reachable state graph of `levelId`:
 *  1. Finds the shortest BFS solution path and step count (`minSteps`).
 *  2. Verifies that EVERY reachable non-terminal state can still reach `completed === true`
 *     (`deadlockStatesCount === 0`).
 */
export function solveWinterLevelBFS(levelId) {
  const initial = createInitialLevelState(levelId);
  const shortest = bfsFromState(levelId, initial);

  // Collect all reachable states from initial
  const allStates = new Map([[serializeLevelState(initial), initial]]);
  const queue = [initial];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const act of getAvailableActions(levelId, cur)) {
      const nxt = applyAction(levelId, cur, act);
      const k = serializeLevelState(nxt);
      if (!allStates.has(k)) {
        allStates.set(k, nxt);
        queue.push(nxt);
      }
    }
  }

  let deadlockStatesCount = 0;
  const deadlockSamples = [];
  for (const [k, st] of allStates.entries()) {
    if (st.completed) continue;
    const check = bfsFromState(levelId, st);
    if (!check.solvable) {
      deadlockStatesCount++;
      if (deadlockSamples.length < 3) deadlockSamples.push(k);
    }
  }

  const minSteps = shortest.solvable ? shortest.path.length : -1;
  return {
    levelId,
    name: WINTER_LEVEL_SPECS[levelId].name,
    solvable: shortest.solvable,
    minSteps,
    withinStepTarget: shortest.solvable && minSteps >= 3 && minSteps <= 6,
    solutionActions: shortest.path || [],
    reachableStatesCount: allStates.size,
    deadlockStatesCount,
    deadlockSamples,
  };
}

export function verifyAllWinterLevelsBFS() {
  const levelIds = ['4-1', '4-2', '4-3'];
  const results = levelIds.map((id) => solveWinterLevelBFS(id));
  const allValid = results.every(
    (r) => r.solvable && r.withinStepTarget && r.deadlockStatesCount === 0
  );
  return {
    ok: allValid,
    results,
  };
}
