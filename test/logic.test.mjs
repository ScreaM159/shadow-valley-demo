// Unit tests for Shadow Valley v9 (`test/logic.test.mjs`):
//  1. 4-Act Continuous Handscroll (`5376 x 756`) Path Continuity across Seam 1->2 (`4032`), Seam 2->3 (`2688`), & Seam 3->4 (`1344`).
//  2. Chapter 1 True Curved Pine Shadow (`pure_wet_ink_pines.jpg` + `truePineShadow2d.mjs`) & Dual-Stage Left Pavilion Lantern Puzzle.
//  3. Chapter 2 《灯·夜渡》 Near-Field Point-Light Radial Perspective Magnification (`M = D_river / dx`: pulling `dx` `2.5x` closer
//     magnifies projected stone-arch & willow shadow `>= 2.4x` across the misty cold river!).
//  4. Strict `bridgeSafetyLock` across ALL 4 acts (locks Chapter 1 Sun Orbs AND Chapter 2 Bamboo-Pole Point-Light Lantern
//     whenever traveler is on any shadow bridge; 0 frames of air-walking).
//  5. Active source & asset hygiene (zero `water_drop`, zero `fg_occluders.jpg` / `fg_props.jpg`, zero retired 3D/winch code).
//  6. Full 4-Act BFS Solver & 7-Stage Causal Ablation Verification (`verifyVerticalSlice`).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  SCROLL_CONFIG,
  Y_GRAPH,
  GRAPH_LANDMARKS,
  depthScaleAtWorld,
  computeTargetCameraX,
  computeMagneticSunAngle,
  computeMagneticPoleLanternUv,
  computePointLightFerryProjection,
  createInitialScrollState,
  createActJumpState,
  evaluateScrollState,
  sampleGraphPosition,
  computeLightRays,
  clampSunForTraveler,
  evaluatePoleLanternDragAttempt,
  enforceScrollWalkableGround,
  getFootstepSurfaceAtPosition,
  tryApplyScrollAction,
} from '../src/logic/scroll2d.mjs';
import {
  extractInkOccluderSilhouette,
  computePineShadowTransform,
} from '../src/logic/truePineShadow2d.mjs';
import { verifyVerticalSlice } from '../tools/solve.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function decodeImageCropToRgba(absPath, x0, y0, w, h) {
  const py = [
    'import sys, struct',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGBA")',
    'x0, y0, w, h = map(int, sys.argv[2:6])',
    'crop = im.crop((x0, y0, x0 + w, y0 + h))',
    'sys.stdout.buffer.write(struct.pack("<II", w, h))',
    'sys.stdout.buffer.write(crop.tobytes())',
  ].join('; ');
  const buf = execFileSync('python', ['-c', py, absPath, String(x0), String(y0), String(w), String(h)], {
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const width = buf.readUInt32LE(0);
  const height = buf.readUInt32LE(4);
  const data = new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4);
  return { width, height, data };
}

test('v9 Sweet-Spot Magnetic Auto-Snap: Chapter 1 ±6.0° Sun Orbs & Chapter 2 2D Bamboo-Pole Point-Light Lantern', () => {
  // Act 2 (`55°` target)
  for (const offset of [-5.95, -2.8, 0, 3.1, 5.95]) {
    const snap2 = computeMagneticSunAngle(2, 55.0 + offset, { release: true });
    assert.equal(snap2.snapped, true);
    assert.equal(snap2.sunAngleDeg, 55.0);
  }
  assert.equal(computeMagneticSunAngle(2, 55.0 - 6.8, { release: true }).snapped, false);

  // Act 3 Dual Sweet Spots (`53°` Stage 1 & `33°` Stage 2)
  for (const offset of [-5.9, -2.4, 3.5, 5.9]) {
    const s1 = computeMagneticSunAngle(3, 53.0 + offset, { release: true });
    assert.equal(s1.snapped, true);
    assert.equal(s1.sunAngleDeg, 53.0);

    const s2 = computeMagneticSunAngle(3, 33.0 + offset, { release: true });
    assert.equal(s2.snapped, true);
    assert.equal(s2.sunAngleDeg, 33.0);
  }
  assert.equal(computeMagneticSunAngle(3, 43.0, { release: true }).snapped, false);

  // Act 4 Chapter 2 Bamboo-Pole Point-Light 2D Sweet Spot `(0.6785, 0.522)`
  const sweet = SCROLL_CONFIG.act4LanternSweetUV;
  const nearSnap = computeMagneticPoleLanternUv(sweet.u + 0.014, sweet.v - 0.012, { release: true });
  assert.equal(nearSnap.snapped, true);
  assert.equal(nearSnap.u, sweet.u);
  assert.equal(nearSnap.v, sweet.v);

  const farNoSnap = computeMagneticPoleLanternUv(
    SCROLL_CONFIG.act4LanternInitialUV.u,
    SCROLL_CONFIG.act4LanternInitialUV.v,
    { release: true }
  );
  assert.equal(farNoSnap.snapped, false);
});

test('v9 Four-Act 5376x756 Seamless World Path Continuity across Seam 1->2 (4032), Seam 2->3 (2688), & Seam 3->4 (1344)', () => {
  assert.equal(SCROLL_CONFIG.totalWidth, 5376);
  assert.equal(SCROLL_CONFIG.canvasHeight, 756);

  // 1. Spine branch across Seam 1->2 (`worldX = 4032`) and Seam 2->3 (`worldX = 2688`)
  const spineLen = Y_GRAPH.spine.lengthPx;
  let prev = sampleGraphPosition({ branch: 'spine', s: spineLen });
  let maxStepDx = 0;
  let maxStepDy = 0;
  let maxSeam12Slope = 0;
  let maxSeam23Slope = 0;

  for (let s = spineLen - 2.0; s >= 0; s -= 2.0) {
    const cur = sampleGraphPosition({ branch: 'spine', s });
    const dx = Math.abs(cur.x - prev.x);
    const dy = Math.abs(cur.y - prev.y);
    if (dx > maxStepDx) maxStepDx = dx;
    if (dy > maxStepDy) maxStepDy = dy;

    const nearSeam12 = Math.abs(cur.x - 4032) <= 180;
    const nearSeam23 = Math.abs(cur.x - 2688) <= 180;
    if (nearSeam12 && dx > 0.2) {
      maxSeam12Slope = Math.max(maxSeam12Slope, dy / dx);
    }
    if (nearSeam23 && dx > 0.2) {
      maxSeam23Slope = Math.max(maxSeam23Slope, dy / dx);
    }
    prev = cur;
  }
  assert.ok(maxStepDx <= 2.2 && maxStepDy <= 1.6, `Zero jump along spine: dx=${maxStepDx}, dy=${maxStepDy}`);
  assert.ok(maxSeam12Slope <= 0.32, `Seam 1->2 gentle ridge trail slope must be <=0.32, got ${maxSeam12Slope.toFixed(3)}`);
  assert.ok(maxSeam23Slope <= 0.95, `Seam 2->3 curved bluestone stair-bridge slope must be <=0.95, got ${maxSeam23Slope.toFixed(3)}`);

  // 2. Lower branch across Seam 3->4 (`worldX = 1344`) all the way to Chapter 2 Isolated River Pavilion `(0.235, 0.635)`
  const lowerLen = Y_GRAPH.lower.lengthPx;
  let prevLow = sampleGraphPosition({ branch: 'lower', s: 0 });
  let maxLowDx = 0;
  let maxLowDy = 0;
  let maxSeam34JoinSlope = 0;
  let maxCh2StairSlope = 0;
  for (let s = 2.0; s <= lowerLen; s += 2.0) {
    const cur = sampleGraphPosition({ branch: 'lower', s });
    const dx = Math.abs(cur.x - prevLow.x);
    const dy = Math.abs(cur.y - prevLow.y);
    maxLowDx = Math.max(maxLowDx, dx);
    maxLowDy = Math.max(maxLowDy, dy);
    if (Math.abs(cur.x - 1344) <= 90 && dx > 0.2) {
      maxSeam34JoinSlope = Math.max(maxSeam34JoinSlope, dy / dx);
    }
    if (Math.abs(cur.x - 1344) <= 220 && dx > 0.2) {
      maxCh2StairSlope = Math.max(maxCh2StairSlope, dy / dx);
    }
    prevLow = cur;
  }
  assert.ok(maxLowDx <= 2.2 && maxLowDy <= 1.6, `Zero jump along Seam 3->4 & Ch.2 lower path: dx=${maxLowDx}, dy=${maxLowDy}`);
  assert.ok(maxSeam34JoinSlope <= 0.95, `Exact Seam 3->4 mountain pass stair slope must descend naturally (<45 deg <=0.95), got ${maxSeam34JoinSlope.toFixed(3)}`);
  assert.ok(maxCh2StairSlope <= 0.95, `Ch.2 East Bank stone stairs must descend naturally without vertical teleport (<=0.95), got ${maxCh2StairSlope.toFixed(3)}`);

  // 3. Smooth camera framing across all 4 acts (`4032 -> 2688 -> 1344 -> 0`)
  assert.equal(computeTargetCameraX(4950), 4032);
  assert.equal(computeTargetCameraX(3350), 2688);
  assert.equal(computeTargetCameraX(2020), 1344);
  assert.equal(computeTargetCameraX(680), 0);
  for (let x = 5100; x >= 220; x -= 20) {
    const camDiff = Math.abs(computeTargetCameraX(x) - computeTargetCameraX(x - 20));
    assert.ok(camDiff < 70, `Camera pan rate too steep at x=${x}: ${camDiff}`);
    const scaleDiff = Math.abs(depthScaleAtWorld(x, 500) - depthScaleAtWorld(x - 20, 500));
    assert.ok(scaleDiff < 0.04, `Perspective scale jump at x=${x}: ${scaleDiff}`);
  }
});

test('v9 Chapter 1 Pure Wet-Ink Pines & Chapter 2 Point-Light Perspective Magnification (>= 2.4x span boost when pulled 2.5x closer)', () => {
  // 1. Act 3 pine placement strictly inside Act 3 right cliff rock (`u1 <= 0.938 < 1.0`, zero overhang into Act 2!)
  assert.ok(
    SCROLL_CONFIG.act3OccluderRectUV.u1 <= 0.95 && SCROLL_CONFIG.act3OccluderRectUV.u0 >= 0.55,
    `Act 3 welcoming pine must stay strictly inside Act 3 cliff rock (< 1.0), got u1=${SCROLL_CONFIG.act3OccluderRectUV.u1}`
  );

  // Decode actual `assets/ink/pure_wet_ink_pines.jpg` right welcoming pine and verify curved non-collinear shadow spine
  const pinesPath = path.join(ROOT_DIR, 'assets', 'ink', 'pure_wet_ink_pines.jpg');
  const rightPineRgba = decodeImageCropToRgba(pinesPath, 672, 18, 660, 720);
  const rightSil = extractInkOccluderSilhouette(rightPineRgba.data, rightPineRgba.width, rightPineRgba.height);
  const pineTx = computePineShadowTransform({
    rootPoint: rightSil.anchorRoot,
    canopyTipPoint: rightSil.tipBounds,
    targetStartPoint: { x: 0.802 * 1344, y: 0.638 * 756 },
    targetEndPoint: { x: 0.495 * 1344, y: 0.630 * 756 },
    sunAngleDeg: 53.0,
    sweetSpotAngleDeg: 53.0,
    silhouette: rightSil,
  });
  let maxPineArchDev = 0;
  const xStart = 0.802 * 1344;
  const xEnd = 0.495 * 1344;
  for (let x = xEnd; x <= xStart; x += 6) {
    const t = (x - xStart) / (xEnd - xStart);
    const chordY = 0.638 * 756 + t * (0.630 * 756 - 0.638 * 756);
    maxPineArchDev = Math.max(maxPineArchDev, Math.abs(pineTx.sampleWalkablePineSpineY(x) - chordY));
  }
  assert.ok(
    maxPineArchDev >= 6.0,
    `Real pure_wet_ink_pines welcoming pine shadow spine must be organically curved (non-collinear >= 6px), got ${maxPineArchDev.toFixed(2)}px`
  );

  // 2. Chapter 2 `《灯·夜渡》` Radial Point-Light Perspective Magnification (`M = D_river / dx`)
  // Far position (`Lu = 0.774`, `dx ≈ 217.7px`) vs `2.5x` closer (`dx_close = dx_far / 2.5 ≈ 87.1px` -> `Lu ≈ 0.6768`, `Lv = 0.522`)
  const farProj = computePointLightFerryProjection(SCROLL_CONFIG.act4LanternInitialUV, true);
  assert.equal(farProj.bridgeConnected, false, 'Far pole lantern must NOT connect across the cold river');
  assert.ok(farProj.magnification < 1.35, `Expected far magnification ~1.25x, got ${farProj.magnification}`);

  const closeDxPx = farProj.dxPx / 2.5;
  const closeU = SCROLL_CONFIG.act4OccluderOpticalCenterUV.u + closeDxPx / SCROLL_CONFIG.panelWidth;
  const closeProj = computePointLightFerryProjection({ u: closeU, v: SCROLL_CONFIG.act4LanternSweetUV.v }, true);
  const spanBoostRatio = closeProj.shadowSpanPx / farProj.shadowSpanPx;

  assert.ok(
    spanBoostRatio >= 2.4,
    `Pulling point light 2.5x closer must magnify projected shadow span >= 2.4x, got ${spanBoostRatio.toFixed(3)}x ` +
      `(far=${farProj.shadowSpanPx.toFixed(1)}px -> close=${closeProj.shadowSpanPx.toFixed(1)}px)`
  );
  assert.ok(closeProj.magnification >= 2.95, `Expected close magnification >= 2.95x, got ${closeProj.magnification}`);
  assert.equal(closeProj.bridgeConnected, true, 'Magnified stone-arch & willow shadow must bridge the cold river!');
  assert.ok(closeProj.shadowEndLocalUv.u <= 0.302, `Magnified shadow tip must reach West Bank (u<=0.302), got ${closeProj.shadowEndLocalUv.u}`);
});

test('v9 Bridge Safety Lock & Footstep Surface Mapping across ALL 4 Acts (0 frames of air-walking)', () => {
  // 1. Act 2 Mid-Ravine Lock
  let st = createInitialScrollState();
  st = tryApplyScrollAction(st, { type: 'move', ...GRAPH_LANDMARKS.act2EastRavine }).state;
  st = tryApplyScrollAction(st, { type: 'sunAct2', sunAngleDeg: 55.0 }).state;
  st = tryApplyScrollAction(st, { type: 'move', ...GRAPH_LANDMARKS.act2MidRavine }).state;
  const evAct2Mid = evaluateScrollState(st);
  assert.equal(evAct2Mid.traveler.onAct2RavineBridge, true);
  assert.equal(evAct2Mid.traveler.surface, 'shadow');
  assert.equal(tryApplyScrollAction(st, { type: 'sunAct2', sunAngleDeg: 34.0 }).ok, false);
  assert.equal(clampSunForTraveler(st, 2, 34.0).protectedClamp, true);

  // 2. Act 3 Stage 1 & Stage 2 Mid-Bridge Locks
  st = tryApplyScrollAction(st, { type: 'move', ...GRAPH_LANDMARKS.act3EastEntry }).state;
  st = tryApplyScrollAction(st, { type: 'sunAct3', sunAngleDeg: 53.0 }).state;
  const midStage1 = tryApplyScrollAction(st, { type: 'move', ...GRAPH_LANDMARKS.act3MidStage1Bridge }).state;
  assert.equal(evaluateScrollState(midStage1).traveler.onAct3Stage1Bridge, true);
  assert.equal(tryApplyScrollAction(midStage1, { type: 'sunAct3', sunAngleDeg: 33.0 }).ok, false);

  const inLowPav = tryApplyScrollAction(midStage1, { type: 'move', ...GRAPH_LANDMARKS.lowerPavilion }).state;
  assert.equal(inLowPav.hasLantern, true);
  const stage2Ready = tryApplyScrollAction(inLowPav, { type: 'sunAct3', sunAngleDeg: 33.0 }).state;
  const midStage2 = tryApplyScrollAction(stage2Ready, { type: 'move', ...GRAPH_LANDMARKS.act3MidStage2Bridge }).state;
  assert.equal(evaluateScrollState(midStage2).traveler.onAct3Stage2Bridge, true);
  assert.equal(tryApplyScrollAction(midStage2, { type: 'sunAct3', sunAngleDeg: 53.0 }).ok, false);

  // 3. Act 4 Chapter 2 《灯·夜渡》 Mid-River Magnified Shadow Bridge Lock & Direct `三·夜渡` Jump
  const ch2Start = createActJumpState(4);
  assert.equal(ch2Start.hasLantern, true, 'Jumping to 三·夜渡 must auto-grant hasLantern=true on East Bank');
  assert.equal(getFootstepSurfaceAtPosition(evaluateScrollState(ch2Start).traveler), 'stone');

  // v10.1 Chapter 1 Audio-Visual Surface Continuity Audit: zero short (< 120px) mud/stone flip-flopping pockets!
  const alignedAll = evaluateScrollState({
    ...createInitialScrollState(),
    act2SunAngleDeg: 55.0,
    act3SunAngleDeg: 53.0,
    ch1GoalSealed: true,
  });
  const continuousSamples = [];
  for (let s = Y_GRAPH.spine.lengthPx; s >= 0; s -= 4) {
    continuousSamples.push(evaluateScrollState({ ...alignedAll, branch: 'spine', s, act2SunAngleDeg: 55, act3SunAngleDeg: 53 }).traveler);
  }
  for (let s = 4; s <= GRAPH_LANDMARKS.act4EastBrink.s; s += 4) {
    continuousSamples.push(evaluateScrollState({ ...alignedAll, branch: 'lower', s, ch1GoalSealed: true, act2SunAngleDeg: 55, act3SunAngleDeg: 53 }).traveler);
  }
  const surfaceRuns = [];
  let curRun = null;
  for (let i = 0; i < continuousSamples.length; i++) {
    const t = continuousSamples[i];
    const prev = i > 0 ? continuousSamples[i - 1] : t;
    const ds = Math.hypot(t.x - prev.x, t.y - prev.y);
    if (!curRun || curRun.surf !== t.surface) {
      if (curRun) surfaceRuns.push(curRun);
      curRun = { surf: t.surface, lenPx: 0 };
    }
    curRun.lenPx += ds;
  }
  if (curRun) surfaceRuns.push(curRun);
  const mudRuns = surfaceRuns.filter((r) => r.surf === 'mud');
  assert.equal(mudRuns.length, 1, `Expected exactly 1 unified damp-shore mud zone in Ch.1, got ${JSON.stringify(surfaceRuns)}`);
  for (const run of surfaceRuns) {
    assert.ok(
      run.lenPx >= 120,
      `Detected short ${run.surf} flip-flop pocket of ${run.lenPx.toFixed(1)}px (< 120px) along continuous path: ${JSON.stringify(surfaceRuns)}`
    );
  }

  const atPole = tryApplyScrollAction(ch2Start, { type: 'move', ...GRAPH_LANDMARKS.act4PoleStand }).state;
  const hung = tryApplyScrollAction(atPole, { type: 'hangLantern' });
  assert.equal(hung.ok, true);
  assert.equal(hung.state.lanternHungOnPole, true);
  assert.equal(hung.evaluation.traveler.hasLantern, false, 'Traveler must switch to emptyhand sprite once lantern hangs on pole');

  // Cannot cross river while lantern is at far hook (`M ≈ 1.25x`)
  assert.equal(tryApplyScrollAction(hung.state, { type: 'move', ...GRAPH_LANDMARKS.act4PavilionGoal }).ok, false);

  // Push lantern close to sweet spot -> river bridge connects!
  const magnified = tryApplyScrollAction(hung.state, {
    type: 'movePoleLantern',
    u: SCROLL_CONFIG.act4LanternSweetUV.u + 0.008,
    v: SCROLL_CONFIG.act4LanternSweetUV.v - 0.004,
    magneticRelease: true,
  });
  assert.equal(magnified.ok, true);
  assert.equal(magnified.evaluation.act4.bridgeConnected, true);

  // Step onto mid-river magnified arch bridge (`act4MidRiverBridge`) -> moving bamboo-pole lantern MUST be strictly locked!
  const midRiver = tryApplyScrollAction(magnified.state, {
    type: 'move',
    ...GRAPH_LANDMARKS.act4MidRiverBridge,
  });
  assert.equal(midRiver.ok, true);
  assert.equal(midRiver.evaluation.traveler.onAct4RiverBridge, true);
  assert.equal(midRiver.evaluation.traveler.surface, 'shadow');

  const dragWhileOnRiver = evaluatePoleLanternDragAttempt(
    midRiver.state,
    SCROLL_CONFIG.act4LanternInitialUV.u,
    SCROLL_CONFIG.act4LanternInitialUV.v
  );
  assert.equal(dragWhileOnRiver.allowed, false);
  assert.equal(dragWhileOnRiver.reason, 'on_shadow_bridge');
  assert.equal(
    tryApplyScrollAction(midRiver.state, {
      type: 'movePoleLantern',
      u: SCROLL_CONFIG.act4LanternInitialUV.u,
      v: SCROLL_CONFIG.act4LanternInitialUV.v,
    }).ok,
    false,
    'Must NEVER allow pulling bamboo-pole point light away while traveler stands on magnified river shadow bridge!'
  );

  // Per-frame safety guard snaps immediately if an adversarial state ever dropped the lantern
  const adversarialState = {
    ...midRiver.state,
    act4LanternU: SCROLL_CONFIG.act4LanternInitialUV.u,
    act4LanternV: SCROLL_CONFIG.act4LanternInitialUV.v,
  };
  const snappedGuard = enforceScrollWalkableGround(adversarialState);
  assert.equal(snappedGuard.snapped, true);
  assert.ok(snappedGuard.state.s <= GRAPH_LANDMARKS.act4EastBrink.s + 0.01);

  // Finish crossing into Isolated River Pavilion `(0.235, 0.635)` -> stamps Ch.2 `[灯]` seal (`isSolved === true`)!
  const atRiverPavilion = tryApplyScrollAction(midRiver.state, {
    type: 'move',
    ...GRAPH_LANDMARKS.act4PavilionGoal,
  });
  assert.equal(atRiverPavilion.ok, true);
  assert.equal(atRiverPavilion.state.ch2GoalSealed, true);
  assert.equal(atRiverPavilion.evaluation.isSolved, true);
});

test('Active source files exclude water_drop, wooden plank occluders, retired assets, and synthetic rain/winch code', () => {
  const filesToScan = [
    path.join(ROOT_DIR, 'index.html'),
    ...fs.readdirSync(path.join(ROOT_DIR, 'src', 'logic')).map((f) => path.join(ROOT_DIR, 'src', 'logic', f)),
    ...fs.readdirSync(path.join(ROOT_DIR, 'src', 'client')).map((f) => path.join(ROOT_DIR, 'src', 'client', f)),
  ];

  const forbiddenWaterDrop = 'water' + '_drop';
  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!content.toLowerCase().includes(forbiddenWaterDrop), `Forbidden ${forbiddenWaterDrop} in ${file}`);

    const codeOnly = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!codeOnly.includes('fg_occluders.jpg'), `Forbidden fg_occluders.jpg reference in ${file}`);
    assert.ok(!codeOnly.includes('fg_props.jpg'), `Forbidden fg_props.jpg reference in ${file}`);
    assert.ok(!codeOnly.includes('traveler_sheet.jpg'), `Forbidden traveler_sheet.jpg reference in ${file}`);
    assert.ok(!codeOnly.includes('three.module'), `Forbidden Three.js import in ${file}`);
    assert.ok(!codeOnly.includes('releaseWinch'), `Deleted East cliff winch logic remained in ${file}`);
  }
});

test('Automated 4-Act Continuous BFS solver confirms all v9 Chapter 1 & Chapter 2 causal & optical invariants', () => {
  const report = verifyVerticalSlice();
  assert.equal(report.allChecksPassed, true);
  assert.equal(report.checks.startsEmptyHanded, true);
  assert.equal(report.checks.mustAdjustAct2Sun, true);
  assert.equal(report.checks.mustUseAct3Stage1, true);
  assert.equal(report.checks.mustVisitLowPavilionForLantern, true);
  assert.equal(report.checks.mustUseAct3Stage2, true);
  assert.equal(report.checks.mustSealCh1BeforeEnteringCh2, true);
  assert.equal(report.checks.mustHangLanternOnPole, true);
  assert.equal(report.checks.mustPushLanternCloseToMagnify, true);
  assert.equal(report.checks.ch2DirectJumpPlayable, true);
  assert.equal(report.checks.allRaysUpperRightToLowerLeft, true);
  assert.equal(report.checks.ferryMagnificationValid, true);
  assert.equal(report.checks.retrievesLanternAndSealsBothChapters, true);
});
