#!/usr/bin/env node
// Automated 4-Act Continuous Handscroll BFS Solver & Optical/Causality Verifier for Shadow Valley v9
// (`tools/solve.mjs`)
//
// Strictly verifies the mandatory v9 4-act one-take causal chain:
//  1. Act 1 (`序·落笔`): empty-handed ink traveler (`hasLantern === false`) walks seamlessly across inpainted Seam 1->2 (`worldX=4032`) into Act 2;
//  2. Act 2 (`一·入山`): dials Sun Orb (`55° ± 6°` magnetic snap) casting the true curved wet-ink pine shadow across the narrow ravine,
//     and walks across inpainted Seam 2->3 (`worldX=2688`) into Act 3;
//  3. Act 3 Stage 1 (`二·绝壁·取灯`): dials Sun Orb to Sweet Spot 1 (`53° ± 6°` magnetic snap) casting the low welcoming-pine shadow
//     `E(0.802,0.638) -> P_low(0.495,0.630)`, crosses the sheer cliff, and enters Left Low Pavilion `(0.382,0.698)`
//     to retrieve the Hexagonal Cinnabar Palace Lantern (`hasLantern: false -> true`);
//  4. Act 3 Stage 2 (`二·绝壁·登顶`): steps out onto Low Pavilion East Stone Terrace `P_low(0.495,0.630)`, dials Sun Orb to
//     Sweet Spot 2 (`33° ± 6°` magnetic snap) raising the curved pine shadow across the cloud-mist broken stairs `P_low -> J(0.575,0.520)`,
//     and climbs holding the Cinnabar Palace Lantern to Half-Mountain High Pavilion `G(0.462,0.392)` to stamp Chapter 1's `[日]` seal
//     (`ch1GoalSealed: true`), unlocking the westward mountain pass (`seam_3_4.jpg`, `worldX=1344`) into Chapter 2!
//  5. Act 4 Chapter 2 (`三·夜渡`): descends the wet bluestone stairs holding the lantern onto East Bank Stone Pier `(0.755,0.654)`,
//     hangs the Cinnabar Palace Lantern onto the Bamboo Suspension Pole (`lanternHungOnPole: true`, returning traveler to `emptyhand`
//     small-step walk), pushes the 2D point light forward along the arched bamboo track to the upper-right sweet spot `(0.6785,0.522)`
//     so radial perspective magnification `M = D_river / dx` rises from `~1.25x` to `~3.05x` (magnifying the `~132px` East-Bank ruined
//     stone arch & willow into a `~446px` grand arch bridge across the misty cold river!), and walks empty-handed into the
//     Isolated River Pavilion `(0.235,0.635)` to stamp Chapter 2's `[灯]` seal (`isSolved === true`)!
//  6. Proves mathematically via BFS ablation that skipping ANY stage — Act 2 Sun, Act 3 Stage 1, Low Pavilion lantern pickup,
//     Act 3 Stage 2 / Ch.1 High Pavilion seal, Chapter 2 hanging lantern on the bamboo pole, OR pushing the point light close
//     to magnify the ruined arch — makes crossing & completion IMPOSSIBLE (`solvable === false`)!

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  SCROLL_CONFIG,
  GRAPH_LANDMARKS,
  createInitialScrollState,
  createActJumpState,
  evaluateScrollState,
  computeLightRays,
  tryApplyScrollAction,
} from '../src/logic/scroll2d.mjs';

const ACT2_SUN_CANDIDATES = [34, 45, 55, 62];
const ACT3_SUN_CANDIDATES = [33, 43, 53];
const ACT4_POLE_CANDIDATES = [
  {
    label: '远位挂钩初态 (M≈1.25x 短影)',
    u: SCROLL_CONFIG.act4LanternInitialUV.u,
    v: SCROLL_CONFIG.act4LanternInitialUV.v,
    isCloseSweetSpot: false,
  },
  {
    label: '竹挑中段 (M≈1.75x 仍未及西岸)',
    u: 0.5 * (SCROLL_CONFIG.act4LanternInitialUV.u + SCROLL_CONFIG.act4LanternSweetUV.u),
    v: 0.5 * (SCROLL_CONFIG.act4LanternInitialUV.v + SCROLL_CONFIG.act4LanternSweetUV.v),
    isCloseSweetSpot: false,
  },
  {
    label: '残石拱右上近距甜点位 (M≈3.07x 跨江巨影!)',
    u: SCROLL_CONFIG.act4LanternSweetUV.u + 0.008,
    v: SCROLL_CONFIG.act4LanternSweetUV.v - 0.004,
    isCloseSweetSpot: true,
  },
];

const MOVE_LANDMARKS = [
  { id: 'act1Start', name: '第一幕·序章山径起点 (act1: 0.700, 0.720)', cursor: GRAPH_LANDMARKS.act1Start },
  { id: 'act2EastRavine', name: '第二幕·窄涧东口 (act2: 0.582, 0.622)', cursor: GRAPH_LANDMARKS.act2EastRavine },
  { id: 'act3EastEntry', name: '第三幕·绝壁东口 E(act3: 0.802, 0.638)', cursor: GRAPH_LANDMARKS.act3EastEntry },
  { id: 'lowTerrace', name: '第三幕·低亭东侧石台 P_low(act3: 0.495, 0.630)', cursor: GRAPH_LANDMARKS.lowTerrace },
  { id: 'lowerPavilion', name: '第三幕·左岸避雨低亭取灯 (act3: 0.382, 0.698)', cursor: GRAPH_LANDMARKS.lowerPavilion },
  { id: 'ch1Goal', name: '第三幕·半山高亭落第一章【日】印 G(act3: 0.462, 0.392)', cursor: GRAPH_LANDMARKS.ch1Goal },
  { id: 'act4PoleStand', name: '第四幕·寒江东岸竹挑悬灯架 (act4: 0.755, 0.654)', cursor: GRAPH_LANDMARKS.act4PoleStand },
  { id: 'act4EastBrink', name: '第四幕·寒江东岸临江石矶 (act4: 0.632, 0.660)', cursor: GRAPH_LANDMARKS.act4EastBrink },
  { id: 'act4PavilionGoal', name: '第四幕·西岸江心孤亭落第二章【灯】印 (act4: 0.235, 0.635)', cursor: GRAPH_LANDMARKS.act4PavilionGoal },
];

function serializeState(st) {
  return [
    st.act2SunAngleDeg.toFixed(1),
    st.act3SunAngleDeg.toFixed(1),
    st.hasLantern ? 1 : 0,
    st.ch1GoalSealed ? 1 : 0,
    st.lanternHungOnPole ? 1 : 0,
    `${st.act4LanternU.toFixed(3)},${st.act4LanternV.toFixed(3)}`,
    `${st.branch}:${st.s.toFixed(1)}`,
    st.ch2GoalSealed ? 1 : 0,
  ].join('|');
}

export function runFourActBFS(options = {}) {
  const {
    initialState = null,
    allowAct2Sun = true,
    allowAct3Stage1 = true,
    allowAct3Stage2 = true,
    allowPavilionLantern = true,
    allowCh1HighPavilion = true,
    allowHangLantern = true,
    allowPushLanternClose = true,
  } = options;

  const initial = initialState || createInitialScrollState();
  const visited = new Set([serializeState(initial)]);
  const queue = [{ state: initial, actions: [] }];
  let statesExplored = 0;

  while (queue.length > 0) {
    const { state, actions } = queue.shift();
    statesExplored += 1;

    const ev = evaluateScrollState(state);
    if (ev.isSolved) {
      return {
        solvable: true,
        minSteps: actions.length,
        actions,
        finalState: state,
        finalEvaluation: ev,
        statesExplored,
      };
    }

    const tryEnqueue = (act, desc) => {
      const res = tryApplyScrollAction(state, act);
      if (!res.ok) return;
      const key = serializeState(res.state);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({
          state: res.state,
          actions: [...actions, { ...act, desc }],
        });
      }
    };

    // 1. Move along the 4-act continuous Y-graph
    for (const item of MOVE_LANDMARKS) {
      if (!allowPavilionLantern && item.id === 'lowerPavilion') {
        continue;
      }
      if (!allowCh1HighPavilion && item.id === 'ch1Goal') {
        continue;
      }
      if (item.cursor.branch === state.branch && Math.abs(item.cursor.s - state.s) < 0.5) {
        continue;
      }
      const moveAction = {
        type: 'move',
        branch: item.cursor.branch,
        s: item.cursor.s,
        forbidLanternPickup: !allowPavilionLantern,
      };
      let label;
      if (item.id === 'lowerPavilion' && !state.hasLantern) {
        label = `踏低位迎客松真影步入【${item.name}】，取下檐下六角朱砂宫灯 (hasLantern: false -> true)`;
      } else if (item.id === 'ch1Goal' && state.hasLantern && !state.ch1GoalSealed) {
        label = `提朱砂宫灯踏高位松影登顶【${item.name}】，盖下第一章朱砂印并解锁西麓入江石阶`;
      } else if (item.id === 'act4PavilionGoal' && state.lanternHungOnPole) {
        label = `空手迈从容小步踏过江心透视放大石拱巨影，步入【${item.name}】落印礼成`;
      } else if (state.lanternHungOnPole || !state.hasLantern) {
        label = `空手从容小步行至【${item.name}】`;
      } else {
        label = `手提六角朱砂宫灯行至【${item.name}】`;
      }
      tryEnqueue(moveAction, label);
    }

    // 2. Act 2 Sun Orb adjustment
    if (allowAct2Sun && ev.activeAct === 2) {
      for (const deg of ACT2_SUN_CANDIDATES) {
        if (Math.abs(deg - state.act2SunAngleDeg) < 1e-3) continue;
        tryEnqueue(
          { type: 'sunAct2', sunAngleDeg: deg, magneticRelease: true },
          `拨动第二幕日轮磁吸至 ${deg}°，令纯湿墨歪松投下真实弯曲水墨松影横跨窄涧`
        );
      }
    }

    // 3. Act 3 Sun Orb dual-stage adjustment
    if (ev.activeAct === 3) {
      for (const deg of ACT3_SUN_CANDIDATES) {
        if (
          !allowAct3Stage1 &&
          Math.abs(deg - SCROLL_CONFIG.act3Stage1SunDeg) <= SCROLL_CONFIG.act3SunToleranceDeg
        ) {
          continue;
        }
        if (
          !allowAct3Stage2 &&
          Math.abs(deg - SCROLL_CONFIG.act3Stage2SunDeg) <= SCROLL_CONFIG.act3SunToleranceDeg
        ) {
          continue;
        }
        if (Math.abs(deg - state.act3SunAngleDeg) < 1e-3) continue;
        const stageLabel =
          Math.abs(deg - SCROLL_CONFIG.act3Stage1SunDeg) < 1
            ? `拨动第三幕日轮磁吸至第一甜点档 ${deg}°（低位弯曲松影 E -> P_low），横跨绝壁通往左岸避雨低亭`
            : Math.abs(deg - SCROLL_CONFIG.act3Stage2SunDeg) < 1
              ? `于左亭外石台拨动第三幕日轮磁吸至第二甜点档 ${deg}°（高位松影 P_low -> J），搭通上山云雾断阶`
              : `拨动第三幕日轮至 ${deg}°`;
        tryEnqueue({ type: 'sunAct3', sunAngleDeg: deg, magneticRelease: true }, stageLabel);
      }
    }

    // 4. Act 4 Chapter 2 《灯 · 夜渡》: Hang Cinnabar Palace Lantern onto East-Bank Bamboo Pole
    if (
      allowHangLantern &&
      ev.activeAct === 4 &&
      !state.lanternHungOnPole &&
      state.hasLantern &&
      ev.traveler.nearAct4Pole
    ) {
      tryEnqueue(
        { type: 'hangLantern' },
        '于寒江东岸竹挑悬灯架挂上六角朱砂宫灯 (lanternHungOnPole: true，旅人切回空手露手小步)'
      );
    }

    // 5. Act 4 Chapter 2 《灯 · 夜渡》: Push/pull 2D Point Light along arched bamboo track
    if (ev.activeAct === 4 && state.lanternHungOnPole) {
      for (const cand of ACT4_POLE_CANDIDATES) {
        if (cand.isCloseSweetSpot && !allowPushLanternClose) {
          continue;
        }
        if (
          Math.abs(cand.u - state.act4LanternU) < 0.004 &&
          Math.abs(cand.v - state.act4LanternV) < 0.004
        ) {
          continue;
        }
        tryEnqueue(
          {
            type: 'movePoleLantern',
            u: cand.u,
            v: cand.v,
            magneticRelease: true,
          },
          `沿竹挑弧轨推动点光源朱砂宫灯至【${cand.label}】`
        );
      }
    }
  }

  return {
    solvable: false,
    minSteps: null,
    actions: [],
    finalState: null,
    finalEvaluation: null,
    statesExplored,
  };
}

export const runThreeActBFS = runFourActBFS;

export function verifyVerticalSlice() {
  const st0 = createInitialScrollState();
  const startsEmptyHanded = st0.hasLantern === false && st0.lanternHungOnPole === false;

  // Check 1: Act 1 walks seamlessly across inpainted Seam 1->2 (`worldX=4032`) into Act 2 East Ravine lip
  const walkToAct2Ravine = tryApplyScrollAction(st0, {
    type: 'move',
    ...GRAPH_LANDMARKS.act2EastRavine,
  });
  const act1WalksIntoAct2 =
    walkToAct2Ravine.ok &&
    walkToAct2Ravine.evaluation.activeAct === 2 &&
    walkToAct2Ravine.state.hasLantern === false;

  // Check 2: Act 2 blocks at ravine before dialing Sun Orb, and crosses Seam 2->3 (`worldX=2688`) into Act 3 once aligned
  const blockedAtRavine = !tryApplyScrollAction(walkToAct2Ravine.state, {
    type: 'move',
    ...GRAPH_LANDMARKS.act3EastEntry,
  }).ok;

  const act2Aligned = tryApplyScrollAction(walkToAct2Ravine.state, {
    type: 'sunAct2',
    sunAngleDeg: 50.2,
    magneticRelease: true,
  });
  const enterAct3 =
    act2Aligned.ok &&
    act2Aligned.state.act2SunAngleDeg === SCROLL_CONFIG.act2TargetSunDeg &&
    tryApplyScrollAction(act2Aligned.state, {
      type: 'move',
      ...GRAPH_LANDMARKS.act3EastEntry,
    });
  const act2SunUnlocksAct3 = Boolean(
    blockedAtRavine && enterAct3 && enterAct3.ok && enterAct3.evaluation.activeAct === 3
  );

  // Check 3: Full 4-Act Continuous BFS & strict mathematical necessity of EVERY stage across Chapter 1 & Chapter 2!
  const full = runFourActBFS();
  const withoutAct2Sun = runFourActBFS({ allowAct2Sun: false });
  const withoutAct3Stage1 = runFourActBFS({ allowAct3Stage1: false });
  const withoutPavilionLantern = runFourActBFS({ allowPavilionLantern: false });
  const withoutAct3Stage2 = runFourActBFS({ allowAct3Stage2: false });
  const withoutCh1HighPavilion = runFourActBFS({ allowCh1HighPavilion: false });
  const withoutHangLantern = runFourActBFS({ allowHangLantern: false });
  const withoutPushLanternClose = runFourActBFS({ allowPushLanternClose: false });

  const mustAdjustAct2Sun = !withoutAct2Sun.solvable;
  const mustUseAct3Stage1 = !withoutAct3Stage1.solvable;
  const mustVisitLowPavilionForLantern = !withoutPavilionLantern.solvable;
  const mustUseAct3Stage2 = !withoutAct3Stage2.solvable;
  const mustSealCh1BeforeEnteringCh2 = !withoutCh1HighPavilion.solvable;
  const mustHangLanternOnPole = !withoutHangLantern.solvable;
  const mustPushLanternCloseToMagnify = !withoutPushLanternClose.solvable;

  // Check 4: Direct jump to `三·夜渡` (`createActJumpState(4)`) auto-grants `hasLantern = true` on East Bank start
  // and solves Chapter 2 cleanly!
  const ch2JumpStart = createActJumpState(4);
  const ch2DirectBfs = runFourActBFS({ initialState: ch2JumpStart });
  const ch2DirectJumpPlayable = Boolean(
    ch2JumpStart.hasLantern === true &&
      ch2JumpStart.lanternHungOnPole === false &&
      ch2DirectBfs.solvable &&
      ch2DirectBfs.minSteps <= 5
  );

  // Check 5: Optical causality (`du < 0, dv > 0`, `sunAboveOccluder`, `occluderAboveShadow`) for BOTH
  // Chapter 1 parallel sun rays AND Chapter 2 radial point-light perspective magnification rays (`M >= 2.9x`)!
  let allRaysUpperRightToLowerLeft = false;
  let ferryMagnificationValid = false;
  if (full.solvable && full.finalEvaluation) {
    const raysFinal = computeLightRays(full.finalEvaluation);
    const evStage1 = evaluateScrollState({
      ...full.finalState,
      act3SunAngleDeg: SCROLL_CONFIG.act3Stage1SunDeg,
    });
    const raysStage1 = computeLightRays(evStage1);
    const allRays = [...raysStage1, ...raysFinal];
    const hasPointRadialRays = raysFinal.some((r) => r.kind === 'point_radial' && r.act === 4);
    allRaysUpperRightToLowerLeft =
      allRays.length >= 15 &&
      hasPointRadialRays &&
      allRays.every(
        (r) =>
          r.du < 0 &&
          r.dv > 0 &&
          r.sunAboveOccluder &&
          r.occluderAboveShadow
      );

    const farEval = evaluateScrollState({
      ...ch2JumpStart,
      lanternHungOnPole: true,
      act4LanternU: SCROLL_CONFIG.act4LanternInitialUV.u,
      act4LanternV: SCROLL_CONFIG.act4LanternInitialUV.v,
    });
    ferryMagnificationValid =
      farEval.act4.magnification < 1.4 &&
      !farEval.act4.bridgeConnected &&
      full.finalEvaluation.act4.magnification >= 2.9 &&
      full.finalEvaluation.act4.bridgeConnected === true &&
      full.finalEvaluation.act4.shadowSpanPx / farEval.act4.shadowSpanPx >= 2.4;
  }

  const retrievesLanternAndSealsBothChapters = Boolean(
    startsEmptyHanded &&
      full.solvable &&
      full.finalState?.hasLantern === true &&
      full.finalState?.ch1GoalSealed === true &&
      full.finalState?.lanternHungOnPole === true &&
      full.finalEvaluation?.traveler.hasLantern === false && // Empty-handed crossing river after hanging lantern!
      full.finalState?.ch2GoalSealed === true &&
      full.finalState?.goalSealed === true
  );

  const allChecksPassed =
    startsEmptyHanded &&
    act1WalksIntoAct2 &&
    act2SunUnlocksAct3 &&
    full.solvable &&
    mustAdjustAct2Sun &&
    mustUseAct3Stage1 &&
    mustVisitLowPavilionForLantern &&
    mustUseAct3Stage2 &&
    mustSealCh1BeforeEnteringCh2 &&
    mustHangLanternOnPole &&
    mustPushLanternCloseToMagnify &&
    ch2DirectJumpPlayable &&
    allRaysUpperRightToLowerLeft &&
    ferryMagnificationValid &&
    retrievesLanternAndSealsBothChapters;

  return {
    id: SCROLL_CONFIG.id,
    title: SCROLL_CONFIG.title,
    solvable: full.solvable,
    minSteps: full.minSteps,
    actions: full.actions,
    statesExplored: full.statesExplored,
    ch2DirectJumpMinSteps: ch2DirectBfs.minSteps,
    finalMagnification: full.finalEvaluation?.act4.magnification ?? 0,
    checks: {
      startsEmptyHanded,
      act1WalksIntoAct2,
      act2SunUnlocksAct3,
      mustAdjustAct2Sun,
      mustUseAct3Stage1,
      mustVisitLowPavilionForLantern,
      mustUseAct3Stage2,
      mustSealCh1BeforeEnteringCh2,
      mustHangLanternOnPole,
      mustPushLanternCloseToMagnify,
      ch2DirectJumpPlayable,
      allRaysUpperRightToLowerLeft,
      ferryMagnificationValid,
      retrievesLanternAndSealsBothChapters,
      retrievesLanternAndSealsGoal: retrievesLanternAndSealsBothChapters,
    },
    allChecksPassed,
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  console.log('=== 《影谷长卷 v9》 四幕一镜到底 · 第一章平行真松影 + 第二章《灯·夜渡》点光源透视放大 BFS 求解校验 ===\n');
  const res = verifyVerticalSlice();
  console.log(
    `长卷【${res.title}】 (${res.id})\n` +
      `  1. 初始空手入画 & 1->2 无缝入山       : ${res.checks.startsEmptyHanded && res.checks.act1WalksIntoAct2 ? '通过' : '失败'}\n` +
      `  2. 第二幕必调日轮(55°)投真松影渡涧     : ${res.checks.act2SunUnlocksAct3 && res.checks.mustAdjustAct2Sun ? '通过' : '失败'}\n` +
      `  3. 第三幕必调53°进低亭取灯 + 33°登高亭 : ${
        res.checks.mustUseAct3Stage1 &&
        res.checks.mustVisitLowPavilionForLantern &&
        res.checks.mustUseAct3Stage2 &&
        res.checks.mustSealCh1BeforeEnteringCh2
          ? '通过（不落第一章印不可下寒江）'
          : '失败'
      }\n` +
      `  4. 第二章必挂灯入竹挑 + 必推近透视放大 : ${
        res.checks.mustHangLanternOnPole && res.checks.mustPushLanternCloseToMagnify
          ? `通过（不挂灯推近绝不可渡江！甜点放大倍率 M=${res.finalMagnification.toFixed(2)}x）`
          : '失败'
      }\n` +
      `  5. 题签【三·夜渡】一键直达试玩         : ${res.checks.ch2DirectJumpPlayable ? `通过（自动持灯立东岸，${res.ch2DirectJumpMinSteps} 步渡江礼成）` : '失败'}\n` +
      `  6. 平行光+点光源真遮光光路 & 双章落印  : ${res.checks.allRaysUpperRightToLowerLeft && res.checks.ferryMagnificationValid && res.checks.retrievesLanternAndSealsBothChapters ? '通过' : '失败'}\n` +
      `  7. 四幕一镜到底可通关                  : ${res.solvable ? '是' : '否'} (最少 ${res.minSteps} 步, 搜索 ${res.statesExplored} 状态)\n`
  );
  for (let i = 0; i < res.actions.length; i++) {
    console.log(`  ${String(i + 1).padStart(2, ' ')}. ${res.actions[i].desc}`);
  }
  if (!res.allChecksPassed) {
    console.error('\n校验失败：未满足 v9 四幕连续长卷或点光源透视放大光学因果约束！');
    process.exitCode = 1;
  } else {
    console.log('\n校验通过：四幕无缝衔接、左岸低亭取灯、绝顶盖印入江与近距点光源放大残拱渡江因果严丝合缝！');
  }
}
