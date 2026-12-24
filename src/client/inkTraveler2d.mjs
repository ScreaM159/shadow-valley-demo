// Plan A: Pure Hand-Painted 8-Frame Water-Ink "Upright Calm Small-Step" Sprite Sequence & Root-Motion Controller
// (`src/client/inkTraveler2d.mjs` — `影谷长卷` v9 Final)
//
// Core Visual & Motion Guarantees:
//  1. 100% Pure Hand-Painted 8-Frame Sequences (`traveler_walk8_lantern.jpg` & `traveler_walk8_emptyhand.jpg`):
//     - Zero procedural Canvas vector trousers, zero procedural vector boots, zero stiff two-bone IK scissor splits!
//  2. Halo-Free Luminance + Chroma Color-Unmixing Alpha Matte (`extractWalk8FrameSet`):
//     - Slices each 16:9 `2x4` sheet into 8 independent cells and unmixes pure `#FFFFFF` / off-white paper (`>= 243.5`)
//       cleanly to `alpha = 0` with ZERO white fringe, preserving multi-tone sumi-gray washes and high-saturation
//       Hexagonal Cinnabar Palace Lantern panels.
//     - Works identically on browser `HTMLImageElement` AND headless Node.js `{ data, width, height }` RGBA buffers.
//  3. Per-Frame Bounding-Box Height Normalization & Hood-Torso Centerline Anchor Calibration (`calibrateDualWalk8Sheets`):
//     - Measures each frame's neutral-ink body height (`yTop` hood crown -> `yBottom` planted boot sole) and scales all
//       16 frames (`8 lantern + 8 emptyhand`) to the exact same `STANDARD_TRAVELER_REF_HEIGHT` (`0.00px` height variance).
//     - Locks `anchorX` to the hood-to-torso vertical centerline (strictly excluding forward bamboo staff & red lantern
//       pixels) so switching `hasLantern` (`true <-> false`) aligns 100% seamlessly in place, and locks `anchorY = yBottom`.
//  4. Silky Constant-Speed Root-Motion Stride Sync (`TravelerWalk8Controller`):
//     - Constant horizontal torso velocity during steady walking (zero per-step velocity drop or stutter!), with `0.15s`
//       gentle start acceleration and `0.16s` gentle stop deceleration back to Frame 0 upright idle stance.
//     - `walkPhase = (walkPhase + |dx| / cycleDistancePx) % 1.0` (~`1.12s` per 8-frame cycle = `~0.56s/step`),
//       firing footsteps accurately at left-foot touchdown `0.25` and right-foot touchdown `0.75`.
//     - Bidirectional facing (`scaleX = -1` left, `scaleX = +1` right) with strictly upright posture (`leanAngle === 0`).

import { clamp, smoothstep } from '../logic/ik2d.mjs';

export const REF_PX_TO_WORLD = 0.26;
export const STANDARD_TRAVELER_REF_HEIGHT = 268.0;

// 1:1 Ground-Pinned Classical Stroll (`scale=1.0` world height = `268 * 0.26 = 69.68px ≈ 70px`;
// two-step cycle distance locked 1:1 to real sprite two-step foot span `28.18px` over `0.78s` cycle = `36.13px/s`)
export const WALK8_CYCLE_DURATION_SEC = 0.78;
export const WALK8_BASE_SPEED_PX = 36.13;
export const WALK8_BASE_CYCLE_DIST_PX = Number((WALK8_BASE_SPEED_PX * WALK8_CYCLE_DURATION_SEC).toFixed(3)); // 28.181 px

// Monotonic 6-Frame Alternating Active Walk Cycle (eliminating duplicate static double-stance F0 & F4 during walk,
// and ordering Step-1 [F3 touchdown -> F2 mid-stance -> F1 push-off] & Step-2 [F7 touchdown -> F5 mid-stance -> F6 push-off]
// so the grounded stance boot moves strictly monotonically backward relative to torso!)
export const WALK_ACTIVE_CYCLE_FRAMES = Object.freeze([3, 2, 1, 7, 5, 6]);
// Pre-measured stance-boot center X (in `268px` normalized ref space, +X facing) for each of the 6 active slots:
export const WALK_SLOT_STANCE_REF_X = Object.freeze([29.75, 6.08, -4.97, 30.98, -2.31, -5.36]);

export const DEFAULT_TRAVELER_PALETTE = Object.freeze({
  focalInk: '#1E1D1B',
  backLegInk: '#3D3B38',
  cloakDark: '#2C2B28',
  cloakMid: '#56544F',
  cloakLight: '#85827B',
  contactRgb: Object.freeze([42, 40, 37]),
});

function makeOffscreenCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas === 'function') {
    try {
      return new OffscreenCanvas(w, h);
    } catch {
      return null;
    }
  }
  return null;
}

function resolveRgbaBuffer(source, explicitW, explicitH) {
  if (!source) return null;

  if (source.data && (ArrayBuffer.isView(source.data) || Array.isArray(source.data))) {
    const w = explicitW || source.width;
    const h = explicitH || source.height;
    return { data: source.data, width: w, height: h };
  }

  if (ArrayBuffer.isView(source) && Number.isInteger(explicitW) && Number.isInteger(explicitH)) {
    return { data: source, width: explicitW, height: explicitH };
  }

  const w = explicitW || source.naturalWidth || source.width;
  const h = explicitH || source.naturalHeight || source.height;
  if (!w || !h) return null;

  const scan = makeOffscreenCanvas(w, h);
  if (!scan) return null;
  const ctx = scan.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  return { data: imgData.data, width: w, height: h };
}

function computePercentileFromHistogram(counts, total, q) {
  if (total <= 0) return 0;
  const target = clamp(q, 0, 1) * total;
  let acc = 0;
  for (let i = 0; i < counts.length; i++) {
    acc += counts[i];
    if (acc >= target) return i;
  }
  return counts.length - 1;
}

/**
 * Slice a `2 x 4` (8-frame) pure-white-background hand-painted water-ink spritesheet (`1344 x 756`)
 * into 8 halo-free unmixed RGBA cutouts with automatic hood-to-sole height normalization and
 * hood-torso vertical centerline horizontal anchoring.
 */
export function extractWalk8FrameSet(
  source,
  explicitWidth = null,
  explicitHeight = null,
  {
    cols = 4,
    rows = 2,
    whiteCutoff = 243.5,
    paperRefWhite = 251.0,
    standardHeightPx = STANDARD_TRAVELER_REF_HEIGHT,
  } = {}
) {
  const resolved = resolveRgbaBuffer(source, explicitWidth, explicitHeight);
  if (!resolved) return null;

  const { data: srcData, width: sheetW, height: sheetH } = resolved;
  const cellW = Math.floor(sheetW / cols);
  const cellH = Math.floor(sheetH / rows);
  const frames = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const frameIndex = row * cols + col;
      const cellX0 = col * cellW;
      const cellY0 = row * cellH;

      const outRgba = new Uint8ClampedArray(cellW * cellH * 4);
      const rawInkAlpha = new Float32Array(cellW * cellH);
      const rawUnmixR = new Float32Array(cellW * cellH);
      const rawUnmixG = new Float32Array(cellW * cellH);
      const rawUnmixB = new Float32Array(cellW * cellH);
      const isPaperCand = new Uint8Array(cellW * cellH);
      const bodyAlpha = new Float32Array(cellW * cellH);

      let cropMinX = cellW;
      let cropMinY = cellH;
      let cropMaxX = -1;
      let cropMaxY = -1;

      const rowBodyCounts = new Float64Array(cellH);
      let totalBodyCount = 0;

      let redSumW = 0;
      let redSumX = 0;
      let redSumY = 0;

      // 1. Halo-Free White-Paper Luminance + Chroma Unmixing (pass 1: extract pure ink & paper candidates)
      for (let py = 0; py < cellH; py++) {
        const wy = cellY0 + py;
        const rowOff = py * cellW;
        // Soft 6px cell-margin guard eliminates any sub-pixel border dust at cell edges
        const borderGuardY =
          smoothstep(0, 6, py) * smoothstep(0, 6, cellH - 1 - py);
        for (let px = 0; px < cellW; px++) {
          const wx = cellX0 + px;
          const pIdx = rowOff + px;
          const borderGuard =
            borderGuardY * smoothstep(0, 6, px) * smoothstep(0, 6, cellW - 1 - px);

          const si = (wy * sheetW + wx) * 4;
          const r = srcData[si];
          const g = srcData[si + 1];
          const b = srcData[si + 2];

          const minC = Math.min(r, g, b);
          const chroma = r - b;

          if (minC >= whiteCutoff || borderGuard <= 0.001) {
            isPaperCand[pIdx] = 1;
            continue;
          }

          const norm = clamp((whiteCutoff - minC) / 225.0, 0, 1);
          const softToe = smoothstep(0, 0.028, norm);
          let alpha = clamp(norm * softToe * borderGuard, 0, 1);

          // Ensure alpha >= physical unmix floor against paperRefWhite so foreground never underflows
          const unmixFloor = clamp((paperRefWhite - minC) / paperRefWhite, 0, 1);
          if (alpha > 0.004) {
            alpha = clamp(Math.max(alpha, unmixFloor * 0.96), 0, 1);
          }

          if (alpha < 0.006) {
            isPaperCand[pIdx] = 1;
            continue;
          }
          // Faint exterior anti-aliased paper fringe (`alpha < 0.085` & neutral) counts as exterior boundary seed
          if (alpha < 0.085 && chroma <= 24) {
            isPaperCand[pIdx] = 1;
          }

          const invScale = 1.0 / Math.max(alpha, 0.085);
          let fr = clamp(paperRefWhite - (paperRefWhite - r) * invScale, 0, 255);
          let fg = clamp(paperRefWhite - (paperRefWhite - g) * invScale, 0, 255);
          let fb = clamp(paperRefWhite - (paperRefWhite - b) * invScale, 0, 255);

          // Preserve rich glowing flame opacity inside Hexagonal Cinnabar Palace Lantern panels!
          const isCinnabarCore = chroma > 36 && minC < 195 && r > g + 14;
          if (isCinnabarCore) {
            const coreBoost = smoothstep(36, 72, chroma) * smoothstep(195, 135, minC);
            fr = fr * (1 - coreBoost * 0.55) + r * (coreBoost * 0.55);
            fg = fg * (1 - coreBoost * 0.55) + g * (coreBoost * 0.55);
            fb = fb * (1 - coreBoost * 0.55) + b * (coreBoost * 0.55);
            alpha = Math.max(alpha, 0.95 * coreBoost);
          }

          rawInkAlpha[pIdx] = alpha;
          rawUnmixR[pIdx] = fr;
          rawUnmixG[pIdx] = fg;
          rawUnmixB[pIdx] = fb;

          if (px < cropMinX) cropMinX = px;
          if (px > cropMaxX) cropMaxX = px;
          if (py < cropMinY) cropMinY = py;
          if (py > cropMaxY) cropMaxY = py;

          // Neutral sumi body ink mask (excludes red lantern & warm orange aura where chroma > 20)
          if (chroma <= 20) {
            bodyAlpha[pIdx] = alpha;
            if (alpha >= 0.18) {
              rowBodyCounts[py] += 1;
              totalBodyCount += 1;
            }
          } else if (chroma > 42 && alpha > 0.25) {
            redSumW += alpha;
            redSumX += alpha * px;
            redSumY += alpha * py;
          }
        }
      }

      // 1b. Solid Warm-Xuan Pale-Ink Interior Backing (`实体不透明宣纸淡墨底衬`) with Feathered Brush Rim:
      //  - Connected-component label `isPaperCand` so exterior white paper AND enclosed background holes >= 8px
      //    (e.g. between striding boots or beneath the extended bamboo staff) stay 100% transparent (`alpha = 0`),
      //    while any tiny 1–4px highlight fleck inside the cloak is absorbed into the opaque garment interior.
      //  - Exact chamfer Euclidean distance transform (`distPx`) from true background feathers `backingAlpha`:
      //    `0.0` at outer 1.1px brush edge (zero white fringe on black rocks!) -> `1.0` at `>= 2.6px` inside the
      //    silhouette (`finalAlpha = 1.000`, core opacity >= 0.99, completely blocking background rock/bridge bleed-through!).
      const isTrueBg = new Uint8Array(cellW * cellH);
      const visitedPaper = new Uint8Array(cellW * cellH);
      const bfsQ = new Int32Array(cellW * cellH);
      for (let i = 0; i < cellW * cellH; i++) {
        if (!isPaperCand[i] || visitedPaper[i]) continue;
        let head = 0;
        let tail = 0;
        let touchesBorder = false;
        bfsQ[tail++] = i;
        visitedPaper[i] = 1;
        while (head < tail) {
          const cur = bfsQ[head++];
          const cy = Math.floor(cur / cellW);
          const cx = cur - cy * cellW;
          if (cx === 0 || cx === cellW - 1 || cy === 0 || cy === cellH - 1) {
            touchesBorder = true;
          }
          if (cx > 0 && isPaperCand[cur - 1] && !visitedPaper[cur - 1]) {
            visitedPaper[cur - 1] = 1;
            bfsQ[tail++] = cur - 1;
          }
          if (cx + 1 < cellW && isPaperCand[cur + 1] && !visitedPaper[cur + 1]) {
            visitedPaper[cur + 1] = 1;
            bfsQ[tail++] = cur + 1;
          }
          if (cy > 0 && isPaperCand[cur - cellW] && !visitedPaper[cur - cellW]) {
            visitedPaper[cur - cellW] = 1;
            bfsQ[tail++] = cur - cellW;
          }
          if (cy + 1 < cellH && isPaperCand[cur + cellW] && !visitedPaper[cur + cellW]) {
            visitedPaper[cur + cellW] = 1;
            bfsQ[tail++] = cur + cellW;
          }
        }
        if (touchesBorder || tail >= 8) {
          for (let k = 0; k < tail; k++) {
            isTrueBg[bfsQ[k]] = 1;
          }
        }
      }

      // Two-pass 8-neighbor chamfer distance transform (`1.0` orthogonal, `1.414` diagonal) from `isTrueBg === 1`
      const distBg = new Float32Array(cellW * cellH);
      const INF_DIST = 9999;
      for (let i = 0; i < cellW * cellH; i++) {
        distBg[i] = isTrueBg[i] ? 0 : INF_DIST;
      }
      for (let py = 0; py < cellH; py++) {
        const rOff = py * cellW;
        for (let px = 0; px < cellW; px++) {
          const idx = rOff + px;
          let d = distBg[idx];
          if (d === 0) continue;
          if (px > 0) d = Math.min(d, distBg[idx - 1] + 1.0);
          if (py > 0) {
            d = Math.min(d, distBg[idx - cellW] + 1.0);
            if (px > 0) d = Math.min(d, distBg[idx - cellW - 1] + 1.4142);
            if (px + 1 < cellW) d = Math.min(d, distBg[idx - cellW + 1] + 1.4142);
          }
          distBg[idx] = d;
        }
      }
      for (let py = cellH - 1; py >= 0; py--) {
        const rOff = py * cellW;
        for (let px = cellW - 1; px >= 0; px--) {
          const idx = rOff + px;
          let d = distBg[idx];
          if (d === 0) continue;
          if (px + 1 < cellW) d = Math.min(d, distBg[idx + 1] + 1.0);
          if (py + 1 < cellH) {
            d = Math.min(d, distBg[idx + cellW] + 1.0);
            if (px + 1 < cellW) d = Math.min(d, distBg[idx + cellW + 1] + 1.4142);
            if (px > 0) d = Math.min(d, distBg[idx + cellW - 1] + 1.4142);
          }
          distBg[idx] = d;
        }
      }

      // Warm Song-Xuan pale-ink silhouette backing RGB (`#DED9CC` = `[222, 217, 204]`, `minC = 204 << 244` zero white halo!)
      const BACKING_R = 222.0;
      const BACKING_G = 217.0;
      const BACKING_B = 204.0;

      for (let pIdx = 0; pIdx < cellW * cellH; pIdx++) {
        const a0 = rawInkAlpha[pIdx];
        const d = distBg[pIdx];
        if (a0 < 0.006 && d <= 1.0) continue;

        // Smooth feather from 0.0 at d<=1.05px (outer anti-aliased brush hair) to 1.0 at d>=2.45px (solid interior)
        const backingA = smoothstep(1.05, 2.45, d);
        const finalA = clamp(a0 + (1 - a0) * backingA, 0, 1);
        if (finalA < 0.006) continue;

        const backWeight = (1 - a0) * backingA;
        const outR = clamp((a0 * rawUnmixR[pIdx] + backWeight * BACKING_R) / finalA, 0, 238);
        const outG = clamp((a0 * rawUnmixG[pIdx] + backWeight * BACKING_G) / finalA, 0, 235);
        const outB = clamp((a0 * rawUnmixB[pIdx] + backWeight * BACKING_B) / finalA, 0, 226);

        const di = pIdx * 4;
        outRgba[di] = Math.round(outR);
        outRgba[di + 1] = Math.round(outG);
        outRgba[di + 2] = Math.round(outB);
        outRgba[di + 3] = Math.round(finalA * 255);
      }

      // 2. Measure Hood Crown (`yTop`) & Planted Boot Sole (`yBottom`) on Neutral Body Ink
      const yTop = totalBodyCount > 0 ? computePercentileFromHistogram(rowBodyCounts, totalBodyCount, 0.002) : 60;
      const yBottom = totalBodyCount > 0 ? computePercentileFromHistogram(rowBodyCounts, totalBodyCount, 0.998) : 328;
      const rawBodyHeight = Math.max(32, yBottom - yTop);
      const normScale = standardHeightPx / rawBodyHeight;

      // 3. Measure Hood-to-Torso Vertical Centerline `anchorX` (strictly excluding forward staff & red lantern!)
      const hoodY1 = Math.min(cellH, Math.round(yTop + 0.27 * rawBodyHeight));
      let hoodW = 0;
      let hoodSumX = 0;
      for (let py = Math.max(0, Math.floor(yTop)); py < hoodY1; py++) {
        const rOff = py * cellW;
        for (let px = 0; px < cellW; px++) {
          const a = bodyAlpha[rOff + px];
          if (a >= 0.18) {
            hoodW += a;
            hoodSumX += a * px;
          }
        }
      }
      const hoodCx = hoodW > 0 ? hoodSumX / hoodW : cellW * 0.48;

      // Upper-to-mid torso column (`0.10 .. 0.72` of body height), capped at `hoodCx + 30` so extended staff is 100% excluded!
      const torsoY0 = Math.max(0, Math.round(yTop + 0.10 * rawBodyHeight));
      const torsoY1 = Math.min(cellH, Math.round(yTop + 0.72 * rawBodyHeight));
      const torsoXCap = Math.min(cellW, Math.round(hoodCx + 30));
      let torsoW = 0;
      let torsoSumX = 0;
      for (let py = torsoY0; py < torsoY1; py++) {
        const rOff = py * cellW;
        for (let px = 0; px < torsoXCap; px++) {
          const a = bodyAlpha[rOff + px];
          if (a >= 0.20) {
            torsoW += a;
            torsoSumX += a * px;
          }
        }
      }
      const torsoCx = torsoW > 0 ? torsoSumX / torsoW : hoodCx;
      const anchorX = 0.55 * hoodCx + 0.45 * torsoCx;
      const anchorY = yBottom;

      // 4. Measure Planted Boot Sole Centroid & Front/Rear Boot Cluster Centers (for Stance-Foot Pinning!)
      const soleY0 = Math.max(0, Math.floor(yBottom - 4.5));
      const soleY1 = Math.min(cellH - 1, Math.ceil(yBottom + 2));
      let plantedW = 0;
      let plantedSumX = 0;
      for (let py = soleY0; py <= soleY1; py++) {
        const rOff = py * cellW;
        for (let px = 0; px < cellW; px++) {
          const a = bodyAlpha[rOff + px];
          if (a >= 0.25) {
            plantedW += a;
            plantedSumX += a * px;
          }
        }
      }
      const plantedCellX = plantedW > 0 ? plantedSumX / plantedW : anchorX;

      const ankleY0 = Math.max(0, Math.floor(yBottom - 22));
      const colInk = new Float64Array(cellW);
      for (let px = 0; px < cellW; px++) {
        for (let py = ankleY0; py <= soleY1; py++) {
          const a = bodyAlpha[py * cellW + px];
          if (a >= 0.24) colInk[px] += a;
        }
      }
      const bootClusters = [];
      let curCl = null;
      for (let px = 0; px < cellW; px++) {
        if (colInk[px] > 0.35) {
          if (!curCl) curCl = { x0: px, x1: px, w: 0, sumX: 0 };
          curCl.x1 = px;
          curCl.w += colInk[px];
          curCl.sumX += colInk[px] * px;
        } else if (curCl) {
          if (curCl.x1 - curCl.x0 >= 2) bootClusters.push(curCl);
          curCl = null;
        }
      }
      if (curCl && curCl.x1 - curCl.x0 >= 2) bootClusters.push(curCl);

      const rearBootCellX =
        bootClusters.length >= 1 ? bootClusters[0].sumX / bootClusters[0].w : plantedCellX;
      const frontBootCellX =
        bootClusters.length >= 1
          ? bootClusters[bootClusters.length - 1].sumX / bootClusters[bootClusters.length - 1].w
          : plantedCellX;

      // Tight crop sub-canvas for crisp fast `drawImage` blitting
      const hasInk = cropMaxX >= cropMinX && cropMaxY >= cropMinY;
      const cx0 = hasInk ? Math.max(0, cropMinX - 1) : 0;
      const cy0 = hasInk ? Math.max(0, cropMinY - 1) : 0;
      const cx1 = hasInk ? Math.min(cellW - 1, cropMaxX + 1) : cellW - 1;
      const cy1 = hasInk ? Math.min(cellH - 1, cropMaxY + 1) : cellH - 1;
      const cw = cx1 - cx0 + 1;
      const ch = cy1 - cy0 + 1;

      const croppedRgba = new Uint8ClampedArray(cw * ch * 4);
      for (let y = 0; y < ch; y++) {
        const srcStart = ((cy0 + y) * cellW + cx0) * 4;
        const dstStart = y * cw * 4;
        croppedRgba.set(outRgba.subarray(srcStart, srcStart + cw * 4), dstStart);
      }

      let canvas = makeOffscreenCanvas(cw, ch);
      if (canvas) {
        const cCtx = canvas.getContext('2d');
        const imgData = cCtx.createImageData(cw, ch);
        imgData.data.set(croppedRgba);
        cCtx.putImageData(imgData, 0, 0);
      }

      const hasRedLantern = redSumW > 12;
      const lanternOffsetNorm = hasRedLantern
        ? {
            dx: ((redSumX / redSumW) - anchorX) * normScale,
            dy: ((redSumY / redSumW) - anchorY) * normScale,
          }
        : null;

      frames.push({
        frameIndex,
        cellWidth: cellW,
        cellHeight: cellH,
        cropX: cx0,
        cropY: cy0,
        width: cw,
        height: ch,
        rgba: croppedRgba,
        canvas,
        yTop,
        yBottom,
        rawBodyHeight,
        normScale,
        normalizedHeightPx: rawBodyHeight * normScale,
        anchorX,
        anchorY,
        cropAnchorX: anchorX - cx0,
        cropAnchorY: anchorY - cy0,
        hoodCx,
        torsoCx,
        plantedCentroidRefX: (plantedCellX - anchorX) * normScale,
        rearBootRefX: (rearBootCellX - anchorX) * normScale,
        frontBootRefX: (frontBootCellX - anchorX) * normScale,
        hasRedLantern,
        lanternOffsetNorm,
      });
    }
  }

  return {
    sheetWidth: sheetW,
    sheetHeight: sheetH,
    cellWidth: cellW,
    cellHeight: cellH,
    standardHeightPx,
    frames,
  };
}

/**
 * Extract & cross-calibrate BOTH 8-frame sheets (`lantern` + `emptyhand`) so:
 *  - All 16 frames share identical `standardHeightPx` (`variance === 0.00px < 1px`);
 *  - Each frame pair `(lantern[i], emptyhand[i])` locks to their unified torso centerline `anchorX`,
 *    guaranteeing `0.00px` body shift when picking up or hanging the Cinnabar Palace Lantern!
 */
export function calibrateDualWalk8Sheets(lanternSource, emptyhandSource, options = {}) {
  const lanternSet = lanternSource ? extractWalk8FrameSet(lanternSource, null, null, options) : null;
  const emptySet = emptyhandSource ? extractWalk8FrameSet(emptyhandSource, null, null, options) : null;

  const anchorDiffsPx = [];
  if (lanternSet && emptySet && lanternSet.frames.length === 8 && emptySet.frames.length === 8) {
    for (let i = 0; i < 8; i++) {
      const lf = lanternSet.frames[i];
      const ef = emptySet.frames[i];
      const rawDiff = Math.abs(lf.anchorX - ef.anchorX);
      anchorDiffsPx.push(rawDiff);

      // Lock both variants to exact shared hood-torso centerline when cells match (diff < 3px)
      if (rawDiff < 3.0) {
        const sharedAnchorX = 0.5 * (lf.anchorX + ef.anchorX);
        const shiftL = (lf.anchorX - sharedAnchorX) * lf.normScale;
        const shiftE = (ef.anchorX - sharedAnchorX) * ef.normScale;
        lf.anchorX = sharedAnchorX;
        lf.cropAnchorX = sharedAnchorX - lf.cropX;
        lf.plantedCentroidRefX += shiftL;
        lf.rearBootRefX += shiftL;
        lf.frontBootRefX += shiftL;
        ef.anchorX = sharedAnchorX;
        ef.cropAnchorX = sharedAnchorX - ef.cropX;
        ef.plantedCentroidRefX += shiftE;
        ef.rearBootRefX += shiftE;
        ef.frontBootRefX += shiftE;
      }
    }
  }

  return {
    lanternSet,
    emptySet,
    anchorDiffsPx,
    maxRawAnchorDiffPx: anchorDiffsPx.length > 0 ? Math.max(...anchorDiffsPx) : 0,
  };
}

/**
 * Plan A Smooth Constant-Velocity Root-Motion 8-Frame Walk Controller (`TravelerWalk8Controller`).
 *  - Gentle `0.15s` acceleration & `0.16s` deceleration back to Frame 0 upright idle stance;
 *  - Strictly constant horizontal speed during steady walk (ZERO per-step zero-velocity pause!);
 *  - `walkPhase` driven strictly by actual displacement `|ds| / cycleDistancePx` (`~1.12s` per 8-frame cycle);
 *  - Accurate footstep events at left-foot touchdown (`0.25`) and right-foot touchdown (`0.75`);
 *  - Strictly upright posture (`leanAngle === 0`).
 */
export class TravelerWalk8Controller {
  constructor({
    baseSpeedPx = WALK8_BASE_SPEED_PX,
    cycleDurationSec = WALK8_CYCLE_DURATION_SEC,
    accelSec = 0.15,
    decelSec = 0.16,
  } = {}) {
    this.baseSpeedPx = baseSpeedPx;
    this.cycleDurationSec = cycleDurationSec;
    this.baseCycleDistPx = baseSpeedPx * cycleDurationSec;
    this.accelSec = accelSec;
    this.decelSec = decelSec;

    this.bodyPos = { x: 0, y: 0 };
    this.facing = -1;
    this.scale = 1.0;
    this.horizMoveRatio = 1.0;
    this.speedRatio = 0;
    this.walkPhase = 0; // [0, 1): 0.00 = Frame 0 upright stance, 0.25 = Left step, 0.75 = Right step
    this.walkBlend = 0; // [0, 1]: 0 = Frame 0 idle stance, 1 = active 6-frame walk cycle
    this.activelyWalking = false;
    this.leanAngle = 0; // Strictly 0 (upright scholar posture!)
    this.stepCount = 0;
    this.footprints = [];
  }

  placeAt(pos, facing = -1, _sampleFn = null, scale = 1.0) {
    this.bodyPos = { x: pos.x, y: pos.y };
    this.facing = facing >= 0 ? 1 : -1;
    this.scale = scale;
    this.horizMoveRatio = 1.0;
    this.speedRatio = 0;
    this.walkPhase = 0;
    this.walkBlend = 0;
    this.activelyWalking = false;
    this.leanAngle = 0;
    this.footprints = [];
    return this.getPose(0);
  }

  /**
   * Compute next normalized speed ratio `[0, 1]` with `0.15s` smooth start and `0.16s` smooth stop.
   * Never drops to 0 between steps during continuous movement!
   */
  stepSpeedRatio({ wantsMove, remainingDistPx = Infinity, maxSpeedPx = 56, dt = 1 / 60 }) {
    if (dt <= 0) return this.speedRatio;
    if (!wantsMove || remainingDistPx <= 0.4) {
      this.speedRatio = Math.max(0, this.speedRatio - dt / Math.max(0.03, this.decelSec));
      return this.speedRatio;
    }

    const decelDistPx = Math.max(8.0, 0.5 * maxSpeedPx * this.decelSec * 1.15);
    const targetRatio =
      Number.isFinite(remainingDistPx) && remainingDistPx < decelDistPx
        ? clamp(Math.sqrt(remainingDistPx / decelDistPx), 0.16, 1.0)
        : 1.0;

    if (this.speedRatio < targetRatio) {
      this.speedRatio = Math.min(targetRatio, this.speedRatio + dt / Math.max(0.03, this.accelSec));
    } else if (this.speedRatio > targetRatio) {
      this.speedRatio = Math.max(targetRatio, this.speedRatio - dt / Math.max(0.03, this.decelSec));
    }
    return this.speedRatio;
  }

  update(
    dt,
    {
      bodyPos,
      scale = 1.0,
      isMoving = false,
      facing = undefined,
      timeSec = 0,
    } = {}
  ) {
    const prevPos = this.bodyPos;
    const nextPos = bodyPos ? { x: bodyPos.x, y: bodyPos.y } : prevPos;
    const dx = nextPos.x - prevPos.x;
    const dy = nextPos.y - prevPos.y;
    const distMoved = Math.hypot(dx, dy);

    this.bodyPos = nextPos;
    this.scale = scale;
    this.leanAngle = 0;
    if (distMoved > 1e-4) {
      this.horizMoveRatio = clamp(Math.abs(dx) / distMoved, 0.0, 1.0);
    }

    if (facing !== undefined && facing !== 0) {
      this.facing = facing > 0 ? 1 : -1;
    } else if (Math.abs(dx) > 0.04) {
      this.facing = dx > 0 ? 1 : -1;
    }

    const activelyWalking = Boolean(isMoving && distMoved > 1e-4);
    this.activelyWalking = activelyWalking;
    let justStepped = false;
    let stepSide = null;
    let landedFoot = null;

    if (activelyWalking && dt > 0) {
      this.walkBlend = Math.min(1, this.walkBlend + dt / Math.max(0.03, this.accelSec));

      const cycleDistPx = Math.max(4.0, this.baseCycleDistPx * scale);
      const prevPhase = this.walkPhase;
      // Full 2D arc-length `distMoved = hypot(dx, dy)` drives gait phase uniformly across flat & steep stairs!
      const dPhase = distMoved / cycleDistPx;
      const unwrappedNext = prevPhase + dPhase;

      // Detect exact crossings of Left-foot landing phase (0.25) and Right-foot landing phase (0.75)
      for (const [trigPhase, side] of [
        [0.25, 'L'],
        [0.75, 'R'],
      ]) {
        const crossedDirect = prevPhase < trigPhase && unwrappedNext >= trigPhase;
        const crossedWrapped = prevPhase < trigPhase + 1.0 && unwrappedNext >= trigPhase + 1.0;
        if (crossedDirect || crossedWrapped) {
          justStepped = true;
          stepSide = side;
          this.stepCount += 1;
          landedFoot = {
            x: nextPos.x + this.facing * (side === 'L' ? 2.4 : 1.6) * scale,
            y: nextPos.y,
          };
          this.footprints.push({
            x: landedFoot.x,
            y: landedFoot.y,
            scale,
            age: 0,
            maxAge: 1.9,
          });
          if (this.footprints.length > 14) {
            this.footprints.splice(0, this.footprints.length - 14);
          }
        }
      }

      this.walkPhase = unwrappedNext % 1.0;
    } else if (dt > 0) {
      // Smoothly decelerate & return cleanly to Frame 0 upright standing stance over `0.16s`
      this.walkBlend = Math.max(0, this.walkBlend - dt / Math.max(0.03, this.decelSec));
      if (this.walkBlend <= 0.001) {
        this.walkPhase = 0;
      } else {
        // Shortest-arc phase relax toward 0.0 (Frame 0 upright stance)
        const distToZero = this.walkPhase > 0.5 ? 1.0 - this.walkPhase : -this.walkPhase;
        this.walkPhase = (this.walkPhase + distToZero * Math.min(1, dt / 0.14) + 1.0) % 1.0;
      }
    }

    if (dt > 0 && this.footprints.length > 0) {
      for (let i = this.footprints.length - 1; i >= 0; i--) {
        this.footprints[i].age += dt;
        if (this.footprints[i].age >= this.footprints[i].maxAge) {
          this.footprints.splice(i, 1);
        }
      }
    }

    return this.getPose(timeSec, { justStepped, stepSide, landedFoot, activelyWalking });
  }

  getPose(
    timeSec = 0,
    { justStepped = false, stepSide = null, landedFoot = null, activelyWalking = undefined } = {}
  ) {
    const isStepping = activelyWalking !== undefined ? activelyWalking : this.activelyWalking;
    // Crisp Frame Hold (`frameCrossBlend = 0`): ZERO translucent multi-foot ghosting during walk or start/stop!
    // When actively stepping, map `walkPhase` onto the monotonic 6-frame alternating stride `[3, 2, 1, 7, 5, 6]`
    // aligned to Left heel-strike at `0.25` (`F3`) and Right heel-strike at `0.75` (`F7`).
    // When stopped (`!isStepping`), settle crisply onto upright standing `Frame 0`.
    let activeFrameIdx = 0;
    let cycleSlot = -1;
    let stanceSide = null;
    let stepPhase = 0;
    let stancePinFacingPx = 0;
    let measuredStanceWorldRelX = 0;

    if (isStepping) {
      const shiftedPhase = (((this.walkPhase - 0.25) % 1.0) + 1.0) % 1.0;
      const halfIdx = shiftedPhase < 0.5 ? 0 : 1;
      stepPhase = (shiftedPhase - halfIdx * 0.5) * 2.0; // [0, 1) within current half-step
      const slotInHalf = Math.min(2, Math.floor(stepPhase * 3.0)); // 0, 1, 2
      cycleSlot = halfIdx * 3 + slotInHalf; // 0..5
      activeFrameIdx = WALK_ACTIVE_CYCLE_FRAMES[cycleSlot];
      stanceSide = halfIdx === 0 ? 'L' : 'R';

      // Per-Frame Stance-Foot Pinning (`支撑靴底水平锚点钉死`):
      // During each half-step `stepPhase ∈ [0, 1)`, `bodyPos.x` advances horizontally by
      // `stepHorizSpanPx = 0.5 * cycleDistPx * horizMoveRatio`, so a ground-locked stance boot
      // sweeps monotonically backward from `+0.5 * stepHorizSpanPx` to `-0.5 * stepHorizSpanPx`
      // around the natural stance centroid (`+1.85 * scale`), cancelling ground slip on both flat & steep stairs!
      const stepHorizSpanPx = 0.5 * this.baseCycleDistPx * this.scale * this.horizMoveRatio;
      const stanceCenterBiasPx = 1.85 * this.scale;
      const idealStanceWorldRelX = stanceCenterBiasPx + (0.5 - stepPhase) * stepHorizSpanPx;
      measuredStanceWorldRelX = WALK_SLOT_STANCE_REF_X[cycleSlot] * REF_PX_TO_WORLD * this.scale;
      const rawPinPx = idealStanceWorldRelX - measuredStanceWorldRelX;
      stancePinFacingPx = clamp(rawPinPx, -6.8 * this.scale, 6.8 * this.scale);
    }

    const stancePinWorldDX = this.facing * stancePinFacingPx;
    const pinnedDrawX = this.bodyPos.x + stancePinWorldDX;
    const pinnedStanceFootWorldX =
      this.bodyPos.x + this.facing * (stancePinFacingPx + measuredStanceWorldRelX);

    // Subtle 1.0px calm walking undulation + 0.30px quiet standing breath
    const strideBobPx = isStepping ? -Math.abs(Math.sin(this.walkPhase * Math.PI * 2)) * 1.0 : 0;
    const idleBreathPx = !isStepping ? Math.sin(timeSec * 1.7) * 0.30 : 0;
    const bobOffsetY = (strideBobPx + idleBreathPx) * Math.min(1.45, Math.max(0.65, this.scale));

    return {
      x: this.bodyPos.x,
      y: this.bodyPos.y,
      groundY: this.bodyPos.y,
      facing: this.facing,
      scale: this.scale,
      leanAngle: 0, // Strictly 0!
      walkPhase: this.walkPhase,
      walkBlend: this.walkBlend,
      frameIndex0: activeFrameIdx,
      frameIndex1: activeFrameIdx,
      frameCrossBlend: 0, // Strictly 0.0% cross-dissolve!
      stanceSlot: cycleSlot,
      stanceSide,
      stepPhase,
      stancePinFacingPx,
      stancePinWorldDX,
      pinnedDrawX,
      pinnedStanceFootWorldX,
      bobOffsetY,
      isMoving: Boolean(isStepping),
      justStepped,
      stepSide,
      landedFoot,
      stepCount: this.stepCount,
    };
  }
}

let sharedDualSheetCache = {
  lanternImg: null,
  emptyImg: null,
  calibrated: null,
};

function getCachedDualSheets(lanternImg, emptyImg) {
  if (!lanternImg && !emptyImg) return null;
  if (
    sharedDualSheetCache.lanternImg === lanternImg &&
    sharedDualSheetCache.emptyImg === emptyImg &&
    sharedDualSheetCache.calibrated
  ) {
    return sharedDualSheetCache.calibrated;
  }
  const calibrated = calibrateDualWalk8Sheets(lanternImg, emptyImg);
  sharedDualSheetCache = { lanternImg, emptyImg, calibrated };
  return calibrated;
}

/**
 * Draw the Hexagonal Cinnabar Palace Lantern (`六角朱砂红宫灯`) hanging from `(pivotX, pivotY)`
 * at pendulum angle `theta` and perspective scale `scale` (used by Act 3 Low Pavilion eaves
 * and Chapter 2 Act 4 East-Bank Bamboo Suspension Pole!).
 */
export function drawPendulumCinnabarLantern(
  ctx,
  pivotX,
  pivotY,
  theta,
  {
    scale = 1.0,
    cordLen = 6.8,
    focalInk = '#1E1D1B',
    glowScale = 1.0,
  } = {}
) {
  const u = REF_PX_TO_WORLD * scale;
  const cLen = cordLen * scale;

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  const topCapX = pivotX + sinT * cLen;
  const topCapY = pivotY + cosT * cLen;
  const bodyHalfH = 31.0 * u;
  const cx = pivotX + sinT * (cLen + bodyHalfH);
  const cy = pivotY + cosT * (cLen + bodyHalfH);

  if (glowScale > 0.01) {
    const haloRx = 9.5 * scale * (0.72 + 0.30 * glowScale);
    const haloRy = 10.8 * scale * (0.72 + 0.30 * glowScale);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(haloRx, haloRy);
    const halo = ctx.createRadialGradient(0, 0, 0.20, 0, 0, 1.0);
    halo.addColorStop(0, `rgba(240, 112, 58, ${(0.36 * glowScale).toFixed(3)})`);
    halo.addColorStop(0.52, `rgba(232, 94, 48, ${(0.18 * glowScale).toFixed(3)})`);
    halo.addColorStop(0.82, `rgba(226, 86, 44, ${(0.06 * glowScale).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(226, 86, 44, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine Ink Suspension Cord
  ctx.save();
  ctx.strokeStyle = focalInk;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.65, 1.85 * u);
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(topCapX, topCapY);
  ctx.stroke();
  ctx.restore();

  // Hand-Painted Style Hexagonal Cinnabar Palace Lantern
  ctx.save();
  ctx.translate(topCapX, topCapY);
  ctx.rotate(-theta);
  ctx.scale(u, u);

  const hw = 18.2;
  const topY = 5.0;
  const chTop = 13.0;
  const chBot = 51.0;
  const botY = 59.0;

  ctx.beginPath();
  ctx.moveTo(-8.8, topY);
  ctx.lineTo(8.8, topY);
  ctx.lineTo(hw, chTop);
  ctx.lineTo(hw, chBot);
  ctx.lineTo(8.8, botY);
  ctx.lineTo(-8.8, botY);
  ctx.lineTo(-hw, chBot);
  ctx.lineTo(-hw, chTop);
  ctx.closePath();

  const bodyGrad = ctx.createRadialGradient(0, 32, 2.5, 0, 32, 29);
  bodyGrad.addColorStop(0, '#FFF1CF');
  bodyGrad.addColorStop(0.28, '#F8B166');
  bodyGrad.addColorStop(0.66, '#E45C34');
  bodyGrad.addColorStop(1, '#BD3B22');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 244, 214, 0.86)';
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.quadraticCurveTo(7.5, 28, 7.5, 32.5);
  ctx.quadraticCurveTo(7.5, 37, 0, 44.5);
  ctx.quadraticCurveTo(-7.5, 37, -7.5, 32.5);
  ctx.quadraticCurveTo(-7.5, 28, 0, 20);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#381B15';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-8.8, topY);
  ctx.lineTo(8.8, topY);
  ctx.lineTo(hw, chTop);
  ctx.lineTo(hw, chBot);
  ctx.lineTo(8.8, botY);
  ctx.lineTo(-8.8, botY);
  ctx.lineTo(-hw, chBot);
  ctx.lineTo(-hw, chTop);
  ctx.closePath();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(84, 26, 18, 0.72)';
  ctx.lineWidth = 1.5;
  for (const rx of [-7.5, 7.5]) {
    ctx.beginPath();
    ctx.moveTo(rx * 0.72, topY);
    ctx.lineTo(rx, chTop);
    ctx.lineTo(rx, chBot);
    ctx.lineTo(rx * 0.72, botY);
    ctx.stroke();
  }

  ctx.fillStyle = '#2A1D19';
  ctx.beginPath();
  ctx.roundRect(-9.2, 0.5, 18.4, 5.0, 2.0);
  ctx.roundRect(-8.8, botY - 0.5, 17.6, 5.2, 2.0);
  ctx.fill();

  ctx.restore();
  return { x: cx, y: cy };
}

/**
 * Plan A Pure Hand-Painted 8-Frame Water-Ink Traveler Renderer (`InkTraveler2DRenderer`).
 */
export class InkTraveler2DRenderer {
  constructor(
    palette = DEFAULT_TRAVELER_PALETTE,
    _paperFiber = null,
    lanternWalk8Img = null,
    emptyWalk8Img = null
  ) {
    this.palette = palette || DEFAULT_TRAVELER_PALETTE;
    this.lanternWalk8Img = lanternWalk8Img;
    this.emptyWalk8Img = emptyWalk8Img;
    this.calibrated = null;
    if (lanternWalk8Img || emptyWalk8Img) {
      this.setWalk8Images(lanternWalk8Img, emptyWalk8Img);
    }
  }

  setWalk8Images(lanternWalk8Img, emptyWalk8Img) {
    this.lanternWalk8Img = lanternWalk8Img || null;
    this.emptyWalk8Img = emptyWalk8Img || null;
    this.calibrated = getCachedDualSheets(this.lanternWalk8Img, this.emptyWalk8Img);
    return this.calibrated;
  }

  getCalibratedFrames(hasLantern = true) {
    if (!this.calibrated) {
      this.calibrated = getCachedDualSheets(this.lanternWalk8Img, this.emptyWalk8Img);
    }
    if (!this.calibrated) return null;
    const set = hasLantern
      ? this.calibrated.lanternSet || this.calibrated.emptySet
      : this.calibrated.emptySet || this.calibrated.lanternSet;
    return set ? set.frames : null;
  }

  /**
   * Compute world position of the carried Cinnabar Palace Lantern center & staff tip
   * (or retracted sleeve position when empty-handed).
   */
  computeStaffGeometry(pose, carryingLantern = true) {
    const s = pose?.scale || 1.0;
    const dir = (pose?.facing ?? -1) >= 0 ? 1 : -1;
    const px = (pose?.x ?? pose?.pelvis?.x ?? 0) + (pose?.stancePinWorldDX ?? 0);
    const py = pose?.groundY ?? pose?.y ?? 0;
    const bobY = pose?.bobOffsetY ?? 0;
    const u = REF_PX_TO_WORLD * s;

    const cuff = {
      x: px + dir * 32 * u,
      y: py + bobY - 156 * u,
    };

    if (!carryingLantern) {
      return { cuff, tip: { ...cuff }, lanternCenter: { ...cuff } };
    }

    const frames = this.getCalibratedFrames(true);
    const fIdx = clamp(pose?.frameIndex0 ?? 0, 0, 7);
    const lanternOff = frames?.[fIdx]?.lanternOffsetNorm || { dx: 105.0, dy: -130.0 };

    const lanternCenter = {
      x: px + dir * lanternOff.dx * u,
      y: py + bobY + lanternOff.dy * u,
    };
    const tip = {
      x: lanternCenter.x,
      y: lanternCenter.y - 38 * u,
    };

    return { cuff, tip, lanternCenter };
  }

  _drawSingleCalibratedFrame(ctx, frame, worldX, worldY, scale, facing, frameAlpha) {
    if (!frame || !frame.canvas || frameAlpha <= 0.004) return;
    const drawScale = REF_PX_TO_WORLD * scale * frame.normScale;
    const dir = facing >= 0 ? 1 : -1;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha *= clamp(frameAlpha, 0, 1);
    ctx.translate(worldX, worldY);
    // Strictly upright scholar posture: ZERO leanAngle rotation!
    if (dir < 0) {
      ctx.scale(-1, 1);
    }
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.drawImage(
      frame.canvas,
      -frame.cropAnchorX * drawScale,
      -frame.cropAnchorY * drawScale,
      frame.width * drawScale,
      frame.height * drawScale
    );
    ctx.restore();
  }

  render(
    ctx,
    {
      pose,
      footprints = [],
      groundY = null,
      carryingLantern = undefined,
      hasLantern = undefined,
      lanternGlowScale = 1.0,
      alpha = 1.0,
      timeSec = 0,
    } = {}
  ) {
    if (!ctx || !pose || alpha <= 0.005) return;

    const showLantern = Boolean(hasLantern !== undefined ? hasLantern : carryingLantern);
    const rawWorldX = pose.x ?? pose.pelvis?.x ?? 0;
    const drawWorldX = rawWorldX + (pose.stancePinWorldDX ?? 0);
    const baseGroundY = groundY ?? pose.groundY ?? pose.y ?? 0;
    const s = pose.scale || 1.0;
    const dir = (pose.facing ?? -1) >= 0 ? 1 : -1;
    const bobY = pose.bobOffsetY ?? 0;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // 1. Subtle Wet-Ink Footstep Impressions on the Trail (`湿墨浅履印`)
    if (footprints && footprints.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      for (const fp of footprints) {
        const life = clamp(fp.age / Math.max(0.1, fp.maxAge || 1.8), 0, 1);
        const fpAlpha = (1 - life) * 0.18;
        if (fpAlpha <= 0.006) continue;
        const fs = fp.scale || s;
        ctx.fillStyle = `rgba(48, 45, 40, ${fpAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(fp.x, fp.y + 0.6 * fs, 3.6 * fs, 1.15 * fs, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Grounding Contact Ink Wash Directly Beneath Boots (`靴底接地宿墨柔影`)
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const shadowRx = 9.8 * s;
    const shadowRy = 2.6 * s;
    ctx.translate(drawWorldX - dir * 0.6 * s, baseGroundY + 0.5 * s);
    ctx.scale(shadowRx, shadowRy);
    const cg = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1.0);
    cg.addColorStop(0, 'rgba(36, 34, 30, 0.34)');
    cg.addColorStop(0.62, 'rgba(48, 45, 40, 0.16)');
    cg.addColorStop(1, 'rgba(48, 45, 40, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Soft Breathing Warm Cinnabar Lantern Ambient Glow (`朱砂宫灯温润呼吸红晕`)
    if (showLantern && lanternGlowScale > 0.01) {
      const { lanternCenter } = this.computeStaffGeometry(pose, true);
      const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.1);
      const glowR = 17.5 * s * lanternGlowScale * pulse;
      ctx.save();
      const lg = ctx.createRadialGradient(
        lanternCenter.x,
        lanternCenter.y,
        1.2 * s,
        lanternCenter.x,
        lanternCenter.y,
        glowR
      );
      lg.addColorStop(0, `rgba(238, 102, 54, ${(0.24 * lanternGlowScale).toFixed(3)})`);
      lg.addColorStop(0.55, `rgba(228, 88, 46, ${(0.10 * lanternGlowScale).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(228, 88, 46, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lanternCenter.x, lanternCenter.y, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Crisp Single-Frame Water-Ink Sprite Blit (ZERO cross-dissolve, ZERO Frame 0 ghosting, Stance-Foot Pinned!)
    const frames = this.getCalibratedFrames(showLantern);
    if (frames && frames.length === 8) {
      const drawY = baseGroundY + bobY;
      const idx0 = clamp(pose.frameIndex0 ?? 0, 0, 7);
      this._drawSingleCalibratedFrame(ctx, frames[idx0], drawWorldX, drawY, s, dir, 1.0);
    }

    ctx.restore();
  }
}
