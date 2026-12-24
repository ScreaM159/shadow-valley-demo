import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractInkOccluderSilhouette,
  computePineShadowTransform,
  renderProjectedPineShadow,
  createHeadlessPineCanvas,
} from '../src/logic/truePineShadow2d.mjs';

import {
  isTravelerOnShadowBridge,
  evaluateSunDragAttempt,
  enforceWalkableGroundPerFrame,
} from '../src/logic/bridgeSafetyLock.mjs';

/**
 * Generates a synthetic 240x160 white-paper (#FFFFFF) wet-ink curved cliff pine RGBA bitmap:
 * - Pure #FFFFFF background + subtle paper grain (lum 248..255) that must unmix to 0 alpha;
 * - Gnarly curved dark sumi-e trunk rooted at east cliff (206, 128), arching up through
 *   control elbow (148, 56), and sweeping out to west bough tip (36, 92);
 * - Four layered mid-grey wet-ink pine needle clusters along the curved bough.
 */
function buildSyntheticCurvedPineBitmap(width = 240, height = 160) {
  const rgba = new Uint8ClampedArray(width * height * 4);

  // Fill with #FFFFFF white paper + near-white paper texture (248..255).
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const grain = (x * 17 + y * 31) % 5 === 0 ? 249 : 255;
      rgba[idx] = grain;
      rgba[idx + 1] = grain;
      rgba[idx + 2] = grain;
      rgba[idx + 3] = 255;
    }
  }

  function blendWetInk(px, py, targetLum, radiusX, radiusY = radiusX) {
    const x0 = Math.max(0, Math.floor(px - radiusX - 2));
    const x1 = Math.min(width - 1, Math.ceil(px + radiusX + 2));
    const y0 = Math.max(0, Math.floor(py - radiusY - 2));
    const y1 = Math.min(height - 1, Math.ceil(py + radiusY + 2));

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - px) / radiusX;
        const ny = (y - py) / radiusY;
        const dSq = nx * nx + ny * ny;
        if (dSq >= 1) continue;
        const falloff = Math.pow(1 - dSq, 1.35);
        const lum = 255 - (255 - targetLum) * falloff;
        const idx = (y * width + x) * 4;
        if (lum < rgba[idx]) {
          rgba[idx] = Math.round(lum + 2);
          rgba[idx + 1] = Math.round(lum);
          rgba[idx + 2] = Math.round(Math.max(0, lum - 3));
        }
      }
    }
  }

  // Paint gnarly curved quadratic Bezier pine trunk: (206, 128) -> control (142, 42) -> (38, 90).
  const p0 = { x: 206, y: 128 };
  const p1 = { x: 142, y: 42 };
  const p2 = { x: 38, y: 90 };
  const steps = 220;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const bx = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
    const by = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y + 4.5 * Math.sin(t * Math.PI * 3);
    const trunkRadius = 6.5 * (1 - 0.52 * t);
    const trunkLum = 34 + 14 * t;
    blendWetInk(bx, by, trunkLum, trunkRadius, trunkRadius * 0.92);
  }

  // Paint layered mid-grey wet-ink pine needle clusters (lum ~ 115..165).
  const needleClusters = [
    { x: 174, y: 68, rx: 20, ry: 10, lum: 126 },
    { x: 132, y: 48, rx: 26, ry: 12, lum: 134 },
    { x: 86, y: 55, rx: 24, ry: 11, lum: 142 },
    { x: 44, y: 80, rx: 19, ry: 9, lum: 148 },
  ];
  for (const c of needleClusters) {
    blendWetInk(c.x, c.y, c.lum, c.rx, c.ry);
  }

  return { rgba, width, height, needleClusters, trunkRoot: p0, canopyTip: p2 };
}

test('extractInkOccluderSilhouette: zero alpha on #FFFFFF paper and preserves curved trunk + mid-grey pine clusters', () => {
  const { rgba, width, height } = buildSyntheticCurvedPineBitmap();
  const sil = extractInkOccluderSilhouette(rgba, width, height);

  assert.equal(sil.width, width);
  assert.equal(sil.height, height);
  assert.equal(sil.alphaMap.length, width * height);
  assert.ok(sil.inkCanvas);
  assert.ok(sil.imageData);

  // Pure #FFFFFF corners and near-white paper grain (lum >= 246) must have strictly 0 alpha.
  const backgroundSamples = [
    [0, 0],
    [10, 12],
    [235, 8],
    [12, 152],
    [230, 155],
  ];
  for (const [bx, by] of backgroundSamples) {
    const pIdx = by * width + bx;
    assert.equal(sil.alphaMap[pIdx], 0, `Expected 0 alpha on white paper at (${bx}, ${by})`);
    assert.equal(sil.imageData.data[pIdx * 4 + 3], 0);
  }

  // Dark trunk core around t=0.15 (~x=186, y=104) must have strong ink opacity.
  let maxTrunkAlpha = 0;
  for (let y = 95; y <= 128; y++) {
    for (let x = 182; x <= 208; x++) {
      maxTrunkAlpha = Math.max(maxTrunkAlpha, sil.alphaMap[y * width + x]);
    }
  }
  assert.ok(maxTrunkAlpha > 0.88, `Expected dark curved trunk alpha > 0.88, got ${maxTrunkAlpha}`);

  // Mid-grey pine needle cluster upper fringe (around x=132, y=42, lum ~ 140..175) must retain soft intermediate alpha.
  const midNeedleAlpha = sil.alphaMap[43 * width + 132];
  assert.ok(
    midNeedleAlpha > 0.25 && midNeedleAlpha < 0.88,
    `Expected mid-grey needle cluster soft alpha in (0.25, 0.88), got ${midNeedleAlpha}`
  );

  // Anchor root and tip bounds should distinguish east cliff root from west canopy tip.
  assert.ok(sil.anchorRoot.x > 180, `Expected east anchorRoot.x > 180, got ${sil.anchorRoot.x}`);
  assert.ok(sil.tipBounds.tipX < 65, `Expected west tipBounds.tipX < 65, got ${sil.tipBounds.tipX}`);
});

test('computePineShadowTransform & renderProjectedPineShadow: curved pine shadow spans sweet spot with non-collinear organic bough contour and multiply sumi-e wash', () => {
  const { rgba, width, height } = buildSyntheticCurvedPineBitmap();
  const sil = extractInkOccluderSilhouette(rgba, width, height);

  const targetStartPoint = { x: 680, y: 340 }; // East cliff edge
  const targetEndPoint = { x: 420, y: 356 };   // West cliff terrace
  const sweetSpotAngleDeg = 42;

  // 1. Light rays must strictly travel upper-right -> lower-left (rx < 0, ry > 0) and rotate smoothly.
  const sampleAngles = [18, 30, 42, 56, 72];
  const endYs = [];
  for (const angle of sampleAngles) {
    const tx = computePineShadowTransform({
      rootPoint: sil.anchorRoot,
      canopyTipPoint: sil.tipBounds,
      targetStartPoint,
      targetEndPoint,
      sunAngleDeg: angle,
      sweetSpotAngleDeg,
      silhouette: sil,
    });
    assert.equal(tx.length, 6);
    assert.ok(tx.rayDirection.x < 0, `Ray X must move right-to-left (< 0), got ${tx.rayDirection.x}`);
    assert.ok(tx.rayDirection.y > 0, `Ray Y must move upper-to-lower (> 0), got ${tx.rayDirection.y}`);
    const det = tx[0] * tx[3] - tx[1] * tx[2];
    assert.ok(Math.abs(det) > 0.05, `Expected non-singular affine transform, det=${det}`);
    endYs.push(tx.projectedEndPoint.y);
  }
  // Higher sun angle casts shadow steeper downward (monotonic Y increase on canopy tip).
  for (let i = 1; i < endYs.length; i++) {
    assert.ok(endYs[i] > endYs[i - 1], `Expected monotonic downward shadow shift with sun elevation`);
  }

  // 2. At sweetSpotAngleDeg, bough spans targetStartPoint -> targetEndPoint with organic curved walkable spine.
  const sweetTx = computePineShadowTransform({
    rootPoint: sil.anchorRoot,
    canopyTipPoint: sil.tipBounds,
    targetStartPoint,
    targetEndPoint,
    sunAngleDeg: sweetSpotAngleDeg,
    sweetSpotAngleDeg,
    silhouette: sil,
  });

  assert.ok(Math.abs(sweetTx.projectedStartPoint.x - targetStartPoint.x) < 1e-6);
  assert.ok(Math.abs(sweetTx.projectedStartPoint.y - targetStartPoint.y) < 1e-6);
  assert.ok(Math.abs(sweetTx.projectedEndPoint.x - targetEndPoint.x) < 1e-6);
  assert.ok(Math.abs(sweetTx.projectedEndPoint.y - targetEndPoint.y) < 1e-6);

  assert.ok(Math.abs(sweetTx.sampleWalkablePineSpineY(targetStartPoint.x) - targetStartPoint.y) < 1e-4);
  assert.ok(Math.abs(sweetTx.sampleWalkablePineSpineY(targetEndPoint.x) - targetEndPoint.y) < 1e-4);

  // Check walkable slope |dy/dx| <= 0.35 everywhere AND non-collinear curvature (NOT a straight line!).
  let maxSlope = 0;
  let maxArchDeviationFromChord = 0;
  const xLo = targetEndPoint.x;
  const xHi = targetStartPoint.x;
  const stepCount = 260;
  const stepDx = (xHi - xLo) / stepCount;

  for (let i = 0; i < stepCount; i++) {
    const xA = xLo + i * stepDx;
    const xB = xA + stepDx;
    const yA = sweetTx.sampleWalkablePineSpineY(xA);
    const yB = sweetTx.sampleWalkablePineSpineY(xB);
    const slope = Math.abs((yB - yA) / stepDx);
    if (slope > maxSlope) maxSlope = slope;

    const u = (xA - targetStartPoint.x) / (targetEndPoint.x - targetStartPoint.x);
    const yStraightChord = targetStartPoint.y + u * (targetEndPoint.y - targetStartPoint.y);
    const dev = Math.abs(yA - yStraightChord);
    if (dev > maxArchDeviationFromChord) maxArchDeviationFromChord = dev;
  }

  assert.ok(maxSlope <= 0.35, `Walkable pine spine slope ${maxSlope} exceeded 0.35 limit`);
  assert.ok(
    maxArchDeviationFromChord >= 8,
    `Expected organic curved pine spine arch (>= 8px deviation from straight bar), got ${maxArchDeviationFromChord}`
  );

  // 3. Render projected pine silhouette onto warm rice-paper canvas and inspect actual pixels!
  const paperRgb = [247, 243, 234];
  const ctx = createHeadlessPineCanvas(800, 520, paperRgb);
  const renderInfo = renderProjectedPineShadow(ctx, sil.inkCanvas, sweetTx, {
    peakAlpha: 0.55, // Even if caller requests > 0.42, renderer must cap <= 0.42!
    rainBleedPx: 2.1,
  });

  assert.equal(renderInfo.compositeOperation, 'multiply');
  assert.ok(renderInfo.peakAlpha <= 0.42, `Peak alpha must be <= 0.42, got ${renderInfo.peakAlpha}`);
  assert.equal(ctx.drawCalls.length, 3, 'Expected primary pass + 2-tap wet-paper rain bleed passes');
  assert.ok(ctx.drawCalls.every((c) => c.globalCompositeOperation === 'multiply'));

  // Inspect rendered pixel silhouette across chasm columns x = 445..655:
  // Assert never pitch black, and upper contour topY(x) is non-collinear (curved arch, NOT a horizontal bar!).
  const outData = ctx.imageData.data;
  const topContour = [];
  const thicknesses = [];
  let darkestR = 255;
  let darkestG = 255;
  let darkestB = 255;

  for (let x = 445; x <= 655; x += 5) {
    let topY = -1;
    let botY = -1;
    for (let y = 240; y <= 440; y++) {
      const idx = (y * 800 + x) * 4;
      const r = outData[idx];
      const g = outData[idx + 1];
      const b = outData[idx + 2];
      if (r < darkestR) darkestR = r;
      if (g < darkestG) darkestG = g;
      if (b < darkestB) darkestB = b;

      const darkening = paperRgb[0] - r;
      if (darkening >= 14) {
        if (topY === -1) topY = y;
        botY = y;
      }
    }
    if (topY !== -1) {
      topContour.push({ x, y: topY });
      thicknesses.push(botY - topY + 1);
    }
  }

  assert.ok(topContour.length >= 35, `Expected continuous shadow across chasm, got ${topContour.length} stations`);
  // Never pitch black: on warm paper (247,243,234) with peakAlpha <= 0.42, darkest channel stays > 130.
  assert.ok(
    darkestR > 130 && darkestG > 125 && darkestB > 118,
    `Shadow must be translucent warm sumi-e ink, never pitch black; darkest RGB=(${darkestR},${darkestG},${darkestB})`
  );

  // Measure deviation of rendered pixel upper contour from straight line connecting its endpoints:
  const firstPt = topContour[0];
  const lastPt = topContour[topContour.length - 1];
  let maxPixelContourArch = 0;
  for (const pt of topContour) {
    const frac = (pt.x - firstPt.x) / (lastPt.x - firstPt.x);
    const yLine = firstPt.y + frac * (lastPt.y - firstPt.y);
    maxPixelContourArch = Math.max(maxPixelContourArch, Math.abs(pt.y - yLine));
  }
  assert.ok(
    maxPixelContourArch >= 10,
    `Rendered shadow pixel silhouette must follow curved pine arch (>= 10px non-collinear deviation), got ${maxPixelContourArch}`
  );

  const minThickness = Math.min(...thicknesses);
  const maxThickness = Math.max(...thicknesses);
  assert.ok(
    maxThickness - minThickness >= 8,
    `Rendered shadow thickness should vary across pine needle clusters vs curved trunk (${minThickness}..${maxThickness})`
  );
});

test('computePineShadowTransform & renderProjectedPineShadow: handles plain point literals, lower terrace & upper ridge spans, wet-paper rain bleed, and minimal DOM ctx', () => {
  // Plain point literals (no silhouette object passed) across both lower pavilion terrace and upper ridge:
  const scenarios = [
    {
      name: 'lower pavilion terrace',
      targetStartPoint: { x: 700, y: 330 },
      targetEndPoint: { x: 430, y: 382 },
    },
    {
      name: 'upper west ridge',
      targetStartPoint: { x: 700, y: 345 },
      targetEndPoint: { x: 440, y: 301 },
    },
  ];

  for (const sc of scenarios) {
    const tx = computePineShadowTransform({
      rootPoint: { x: 205, y: 126 },
      canopyTipPoint: { x: 38, y: 86 },
      targetStartPoint: sc.targetStartPoint,
      targetEndPoint: sc.targetEndPoint,
      sunAngleDeg: 39,
      sweetSpotAngleDeg: 39,
    });

    assert.ok(
      Math.abs(tx.sampleWalkablePineSpineY(sc.targetStartPoint.x) - sc.targetStartPoint.y) < 1e-4,
      `${sc.name}: start Y mismatch`
    );
    assert.ok(
      Math.abs(tx.sampleWalkablePineSpineY(sc.targetEndPoint.x) - sc.targetEndPoint.y) < 1e-4,
      `${sc.name}: end Y mismatch`
    );

    let maxSlope = 0;
    let maxCurveDev = 0;
    const xMin = Math.min(sc.targetStartPoint.x, sc.targetEndPoint.x);
    const xMax = Math.max(sc.targetStartPoint.x, sc.targetEndPoint.x);
    for (let x = xMin; x < xMax; x += 2) {
      const y1 = tx.sampleWalkablePineSpineY(x);
      const y2 = tx.sampleWalkablePineSpineY(x + 2);
      maxSlope = Math.max(maxSlope, Math.abs((y2 - y1) / 2));

      const u = (x - sc.targetStartPoint.x) / (sc.targetEndPoint.x - sc.targetStartPoint.x);
      const chordY = sc.targetStartPoint.y + u * (sc.targetEndPoint.y - sc.targetStartPoint.y);
      maxCurveDev = Math.max(maxCurveDev, Math.abs(y1 - chordY));
    }
    assert.ok(maxSlope <= 0.35, `${sc.name}: slope ${maxSlope} exceeded 0.35`);
    assert.ok(maxCurveDev >= 4, `${sc.name}: expected curved arch deviation >= 4px, got ${maxCurveDev}`);
  }

  // Minimal browser-like 2D context without .filter or .imageData properties:
  let saves = 0;
  let restores = 0;
  const transforms = [];
  const minimalBrowserCtx = {
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    save() {
      saves++;
    },
    restore() {
      restores++;
    },
    transform(...m) {
      transforms.push(m);
    },
    drawImage() {},
  };

  const dummyOccluder = { width: 64, height: 64 };
  const res = renderProjectedPineShadow(minimalBrowserCtx, dummyOccluder, [1, 0, -0.3, 0.8, 400, 300], {
    peakAlpha: 0.38,
    rainBleedPx: 2.2,
  });
  assert.equal(saves, restores, 'ctx.save() and ctx.restore() calls must be strictly balanced');
  assert.equal(transforms.length, 3);
  assert.ok(res.peakAlpha <= 0.42);
  // Verify rain bleed vertical translation shift is exact 2.2px on tail pass:
  assert.ok(Math.abs(transforms[2][5] - (300 + 2.2)) < 1e-6);
});

test('bridgeSafetyLock: handles plain bridge intervals, mid-bridge queued target clamping, and multi-gap first-brink clamping', () => {
  // Plain 5-argument call with minimal { minX, maxX } bridge object:
  const plainEval = evaluateSunDragAttempt({
    travelerX: 745,
    travelerTargetX: 520, // Queued right onto the middle of the bridge!
    activeBridges: [{ minX: 420, maxX: 680 }],
    currentSunAngle: 42,
    requestedSunAngle: 55,
  });
  assert.equal(plainEval.allowed, true);
  assert.equal(plainEval.targetClamped, true);
  assert.ok(plainEval.clampedTargetX > 680 && plainEval.clampedTargetX <= 685);

  // Standing motionless on bridge (targetX == null) STILL locks sun wheel:
  const standingLock = evaluateSunDragAttempt({
    travelerX: 510,
    travelerTargetX: null,
    activeBridges: [{ startX: 680, endX: 420 }],
    currentSunAngle: 42,
    requestedSunAngle: 48,
  });
  assert.equal(standingLock.allowed, false);
  assert.equal(standingLock.lockedAngle, 42);
  assert.equal(standingLock.reason, 'on_shadow_bridge');
  assert.equal(standingLock.rippleWarningAtX, 510);

  // Multi-gap clamping must stop at the FIRST disconnected gap encountered along travel direction:
  const multiGapEval = evaluateSunDragAttempt({
    travelerX: 820,
    travelerTargetX: 90,
    activeBridges: [
      { minX: 180, maxX: 360 },
      { minX: 500, maxX: 700 },
    ],
    currentSunAngle: 40,
    requestedSunAngle: 65,
  });
  assert.equal(multiGapEval.allowed, true);
  assert.equal(multiGapEval.targetClamped, true);
  assert.ok(
    multiGapEval.clampedTargetX > 700 && multiGapEval.clampedTargetX <= 706,
    `Must clamp at first encountered brink (> 700), got ${multiGapEval.clampedTargetX}`
  );
});

test('bridgeSafetyLock: blocks sun drag mid-walk on shadow bridge and clamps cross-bridge targetX when on rock', () => {
  const activeBridges = [
    { minX: 420, maxX: 680, sweetSpotAngleDeg: 42, toleranceDeg: 3.5 },
  ];

  // 1. Mid-walk on shadow bridge (x = 545): sun wheel rotation MUST be blocked + emit rippleWarningAtX.
  assert.equal(isTravelerOnShadowBridge(545, activeBridges), true);
  // Within 18px safety margin of bridge brink (x = 694 <= 680 + 18): ALSO locked!
  assert.equal(isTravelerOnShadowBridge(694, activeBridges), true);
  // Safely back on solid stone (x = 730 > 698): NOT on bridge.
  assert.equal(isTravelerOnShadowBridge(730, activeBridges), false);

  const midWalkAttempt = evaluateSunDragAttempt({
    travelerX: 545,
    travelerTargetX: 360,
    activeBridges,
    currentSunAngle: 42,
    requestedSunAngle: 58,
  });

  assert.equal(midWalkAttempt.allowed, false);
  assert.equal(midWalkAttempt.lockedAngle, 42);
  assert.equal(midWalkAttempt.reason, 'on_shadow_bridge');
  assert.equal(midWalkAttempt.rippleWarningAtX, 545);

  // 2. Standing on solid East stone (x = 740) with target queued across bridge (targetX = 320),
  // rotating sun away to 62 deg disconnects the bridge -> allowed, but targetX clamps to safe East brink!
  const eastRockAttempt = evaluateSunDragAttempt({
    travelerX: 740,
    travelerTargetX: 320,
    activeBridges,
    currentSunAngle: 42,
    requestedSunAngle: 62,
  });

  assert.equal(eastRockAttempt.allowed, true);
  assert.equal(eastRockAttempt.targetClamped, true);
  assert.ok(
    eastRockAttempt.clampedTargetX >= 680 && eastRockAttempt.clampedTargetX <= 690,
    `Expected clampedTargetX on East cliff brink just before 680, got ${eastRockAttempt.clampedTargetX}`
  );

  // 3. Standing on solid West terrace (x = 340) with target queued across bridge (targetX = 760),
  // rotating sun away disconnects bridge -> clamps targetX to safe West brink before 420!
  const westRockAttempt = evaluateSunDragAttempt({
    travelerX: 340,
    travelerTargetX: 760,
    activeBridges,
    currentSunAngle: 42,
    requestedSunAngle: 20,
  });

  assert.equal(westRockAttempt.allowed, true);
  assert.equal(westRockAttempt.targetClamped, true);
  assert.ok(
    westRockAttempt.clampedTargetX <= 420 && westRockAttempt.clampedTargetX >= 410,
    `Expected clampedTargetX on West cliff brink just before 420, got ${westRockAttempt.clampedTargetX}`
  );
});

test('enforceWalkableGroundPerFrame: 0 air-walk frames across 500 simulated steps with adversarial mid-walk sun drags', () => {
  // World layout:
  // Solid rock platforms: West [40, 180], Mid Pillar [380, 460], East Cliff [680, 900]
  // Shadow Bridge B: [180, 380] connects when |sunAngle - 28| <= 3.5
  // Shadow Bridge A: [460, 680] connects when |sunAngle - 42| <= 3.5
  const solidPlatforms = [
    { minX: 40, maxX: 180 },
    { minX: 380, maxX: 460 },
    { minX: 680, maxX: 900 },
  ];

  function getActiveBridges(sunAngle) {
    const bridges = [];
    if (Math.abs(sunAngle - 42) <= 3.5) {
      bridges.push({ minX: 460, maxX: 680, sweetSpotAngleDeg: 42, toleranceDeg: 3.5 });
    }
    if (Math.abs(sunAngle - 28) <= 3.5) {
      bridges.push({ minX: 180, maxX: 380, sweetSpotAngleDeg: 28, toleranceDeg: 3.5 });
    }
    return bridges;
  }

  function getWalkableIntervals(sunAngle) {
    return [...solidPlatforms, ...getActiveBridges(sunAngle)];
  }

  function isConnectedAt(x, sunAngle) {
    const intervals = getWalkableIntervals(sunAngle);
    return intervals.some((seg) => x >= seg.minX && x <= seg.maxX);
  }

  function findNearestSafeBrink(x, sunAngle) {
    const intervals = getWalkableIntervals(sunAngle);
    let bestX = solidPlatforms[0].maxX;
    let bestDist = Infinity;
    for (const seg of intervals) {
      const clamped = Math.max(seg.minX, Math.min(seg.maxX, x));
      const dist = Math.abs(x - clamped);
      if (dist < bestDist) {
        bestDist = dist;
        bestX = clamped;
      }
    }
    return bestX;
  }

  // Deterministic PRNG for reproducible adversarial 500-step torture test.
  let seed = 0x5eed1234;
  function nextRand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }

  let sunAngle = 42; // Start with Bridge A active
  let travelerX = 760;
  let travelerTargetX = 410; // Walking East -> Mid Pillar across Bridge A
  const speedPxPerStep = 9.5;

  let airWalkFrames = 0;
  let blockedMidBridgeDrags = 0;
  let guardSnaps = 0;

  for (let step = 0; step < 500; step++) {
    // 1. Adversarial player clicks new cross-chasm destinations periodically.
    if (step % 23 === 0 || Math.abs(travelerTargetX - travelerX) < 1) {
      const candidateTargets = [95, 280, 420, 570, 820];
      travelerTargetX = candidateTargets[Math.floor(nextRand() * candidateTargets.length)];
    }

    // 2. Adversarial player attempts violent sun wheel drags every other frame (including mid-bridge!).
    if (step % 2 === 0) {
      const candidateAngles = [15, 28, 35, 42, 64, 75];
      const requestedAngle = candidateAngles[Math.floor(nextRand() * candidateAngles.length)];
      const activeNow = getActiveBridges(sunAngle);

      const dragEval = evaluateSunDragAttempt({
        travelerX,
        travelerTargetX,
        activeBridges: activeNow,
        nextActiveBridges: getActiveBridges(requestedAngle),
        chasmGaps: [
          { minX: 180, maxX: 380 },
          { minX: 460, maxX: 680 },
        ],
        currentSunAngle: sunAngle,
        requestedSunAngle: requestedAngle,
      });

      if (dragEval.allowed) {
        sunAngle = dragEval.appliedSunAngle;
        travelerTargetX = dragEval.clampedTargetX;
      } else {
        assert.equal(dragEval.lockedAngle, sunAngle);
        assert.equal(dragEval.reason, 'on_shadow_bridge');
        assert.equal(dragEval.rippleWarningAtX, travelerX);
        blockedMidBridgeDrags++;
      }
    }

    // 3. Advance traveler position toward travelerTargetX (plus occasional adversarial physics overshoot glitch).
    const delta = travelerTargetX - travelerX;
    if (Math.abs(delta) > 1e-6) {
      const stepMove = Math.sign(delta) * Math.min(Math.abs(delta), speedPxPerStep);
      travelerX += stepMove;
    }
    if (step % 47 === 19) {
      // Inject adversarial 25px gust/overshoot trying to push traveler off a cliff edge into empty air!
      travelerX += (nextRand() > 0.5 ? 1 : -1) * 25;
    }

    // 4. Per-frame walkable-ground invariant guard BEFORE frame commit/render!
    const guarded = enforceWalkableGroundPerFrame({
      travelerX,
      travelerTargetX,
      isSegmentConnectedAtX: (x) => isConnectedAt(x, sunAngle),
      findNearestSafeBrinkX: (x) => findNearestSafeBrink(x, sunAngle),
    });

    travelerX = guarded.travelerX;
    travelerTargetX = guarded.travelerTargetX;
    if (guarded.snapped) guardSnaps++;

    // 5. Verify frame rendered state: MUST NEVER be on disconnected air!
    if (!isConnectedAt(travelerX, sunAngle)) {
      airWalkFrames++;
    }
  }

  assert.equal(airWalkFrames, 0, `Expected 0 air-walk frames across 500 steps, got ${airWalkFrames}`);
  assert.ok(blockedMidBridgeDrags > 0, 'Expected adversarial simulation to exercise mid-bridge sun-drag lock');
  assert.ok(guardSnaps > 0, 'Expected adversarial simulation to exercise per-frame brink snap guard');
});
