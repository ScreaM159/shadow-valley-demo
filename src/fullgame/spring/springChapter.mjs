// Volume 1 · Early Spring — Authentic v10.1 Northern Song Water-Ink Handscroll (3 Levels)
// (`src/fullgame/spring/springChapter.mjs`)
//
// Homage: Northern Song · Guo Xi "Early Spring" (《早春图》) & Fan Kuan "Travelers Among Mountains and Streams" (《溪山行旅》)
// 100% genuine v10.1 hand-painted ink scroll assets (`assets/ink/*.jpg`), zero procedural polygon cliffs or stick pavilions.

import {
  SPRING_PANEL_W,
  SPRING_PANEL_H,
  SPRING_LEVELS,
  clamp,
  lerp,
  smoothstep,
  getSpringLevelConfig,
  createSpringLevelState,
  evaluateSpringState,
  pointerToSunAngle,
  sunAngleToOrbPos,
  clampSpringMoveX,
  sampleSpringTerrain,
} from './springLogic.mjs';
import { ChapterInkAudio, resolveChapterAssetUrl } from './springAudio.mjs';
import {
  extractInkOccluderSilhouette,
  computePineShadowTransform,
  renderProjectedPineShadow,
} from '../../logic/truePineShadow2d.mjs';
import {
  TravelerWalk8Controller,
  InkTraveler2DRenderer,
  drawPendulumCinnabarLantern,
} from '../../client/inkTraveler2d.mjs';
import {
  UNIFIED_XUAN_MULTIPLY_ALPHA,
  bakeSongInkTravelerFrames,
  refineSpringTravelerPose,
  computeSpringTravelerLighting,
  SpringFusedTravelerCompositor,
  buildSpringForegroundAssets,
  createColdPressedXuanMultiplyTile,
  renderSpringForegroundSandwich,
} from './springFusion.mjs';

export const CHAPTER_META = {
  id: 'spring',
  title: '卷一 · 早春',
  subtitle: '雨歇初晴 · 2D 宋画水墨横卷',
  homage: '北宋 · 郭熙《早春图》 / 范宽《溪山行旅》',
  levels: SPRING_LEVELS.map((lv) => ({
    id: lv.id,
    name: lv.name,
    hint: lv.hint,
  })),
};

const CALLIGRAPHY_FONT =
  '"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "FangSong", "Songti SC", "SimSun", serif';

// Target antique Northern Song raw Xuan paper tone (`#F3F0E5`)
const XUAN_R = 243.3;
const XUAN_G = 240.0;
const XUAN_B = 229.0;

// Smooth C2 load-bearing main-bough arch profile (49 stations, root -> tip)
const PINE_MAIN_BOUGH_ARCH_49 = Object.freeze(
  Array.from({ length: 49 }, (_, k) => {
    const t = k / 48;
    if (k === 0 || k === 48) return 0;
    return Number((32.0 * Math.sin(Math.PI * Math.pow(t, 0.92)) + 3.0 * Math.sin(2 * Math.PI * t)).toFixed(3));
  })
);

function fract(x) {
  return x - Math.floor(x);
}

function createOffscreen(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function loadImageSafe(url) {
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:') && window.location?.protocol !== 'file:') {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Harmonize any Song painting JPEG white-point to warm antique Xuan `#F3F0E5` (`243.3, 240.0, 229.0`)
 * by sampling bright blank-sky pixels and preserving dark sumi ink untouched.
 */
function harmonizeToWarmXuan(srcImg, W = SPRING_PANEL_W, H = SPRING_PANEL_H) {
  if (!srcImg) return null;
  const c = createOffscreen(W, H);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, 0, 0, W, H);
  const imgData = ctx.getImageData(0, 0, W, H);
  const d = imgData.data;

  // Estimate source blank paper RGB from top sky band high-luminance pixels
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let cnt = 0;
  const scanH = Math.min(H, 160);
  for (let y = 8; y < scanH; y += 4) {
    for (let x = 16; x < W - 16; x += 8) {
      const i = (y * W + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum >= 226) {
        sumR += d[i];
        sumG += d[i + 1];
        sumB += d[i + 2];
        cnt++;
      }
    }
  }
  const refR = cnt > 24 ? sumR / cnt : 246.0;
  const refG = cnt > 24 ? sumG / cnt : 245.5;
  const refB = cnt > 24 ? sumB / cnt : 240.5;
  const mulR = XUAN_R / Math.max(180, refR);
  const mulG = XUAN_G / Math.max(180, refG);
  const mulB = XUAN_B / Math.max(180, refB);

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const pw = smoothstep(135, 230, lum);
    if (pw <= 0.002) continue;
    d[i] = Math.round(clamp(r + (r * mulR - r) * pw, 0, 255));
    d[i + 1] = Math.round(clamp(g + (g * mulG - g) * pw, 0, 255));
    d[i + 2] = Math.round(clamp(b + (b * mulB - b) * pw, 0, 255));
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Extract seamless Xuan mulberry paper fiber tile from authentic painting sky patch (`v10.1` `assets.mjs`).
 */
function extractXuanPaperFiber(harmonizedCanvas) {
  if (!harmonizedCanvas) return null;
  const srcW = harmonizedCanvas.width;
  const srcH = harmonizedCanvas.height;
  const x0 = 40;
  const y0 = 60;
  const patchW = Math.min(220, srcW - x0);
  const patchH = Math.min(220, srcH - y0);
  const ctx = harmonizedCanvas.getContext('2d', { willReadFrequently: true });
  const srcRgba = ctx.getImageData(x0, y0, patchW, patchH).data;

  const patchLum = new Float32Array(patchW * patchH);
  let sum = 0;
  for (let i = 0; i < patchW * patchH; i++) {
    const idx = i * 4;
    const lum = 0.299 * srcRgba[idx] + 0.587 * srcRgba[idx + 1] + 0.114 * srcRgba[idx + 2];
    patchLum[i] = lum;
    sum += lum;
  }
  const meanLum = sum / Math.max(1, patchW * patchH);

  const tileW = patchW * 2;
  const tileH = patchH * 2;
  const tileCanvas = createOffscreen(tileW, tileH);
  const tCtx = tileCanvas.getContext('2d');
  const imgData = tCtx.createImageData(tileW, tileH);
  const out = imgData.data;

  for (let ty = 0; ty < tileH; ty++) {
    const sy = ty < patchH ? ty : tileH - 1 - ty;
    for (let tx = 0; tx < tileW; tx++) {
      const sx = tx < patchW ? tx : tileW - 1 - tx;
      const dev = clamp((patchLum[sy * patchW + sx] - meanLum) / 14.0, -1, 1);
      const di = (ty * tileW + tx) * 4;
      if (dev >= 0) {
        out[di] = 244;
        out[di + 1] = 240;
        out[di + 2] = 229;
        out[di + 3] = Math.round(clamp(dev * 0.36, 0, 0.30) * 255);
      } else {
        out[di] = 28;
        out[di + 1] = 27;
        out[di + 2] = 25;
        out[di + 3] = Math.round(clamp(-dev * 0.30, 0, 0.24) * 255);
      }
    }
  }
  tCtx.putImageData(imgData, 0, 0);
  return { tileCanvas, meanPaperLum: meanLum };
}

/**
 * Extract halo-free wet-ink pine / architectural / rock-pillar cutout from white-paper or Xuan-paper Song artwork:
 *  - `solidInterior = false` (for feathery wet-ink pine branches): unmixes paper cleanly so pine needle washes breathe naturally;
 *  - `solidInterior = true` (for rock pillars, stone arch gates & pavilions): uses exterior flood-fill + chamfer Euclidean
 *    distance transform (`v10.1` technique) so exterior sky is 100% transparent (`alpha = 0`, zero white fringe) while
 *    interior rock facets stay solid warm Xuan (`#EAE5D7`, `alpha = 1.0`, zero background bleed-through!).
 */
function extractSongArtworkCutout(
  srcImg,
  {
    x0,
    y0,
    x1,
    y1,
    whiteCutoff = 243.5,
    paperRef = 250.0,
    solidInterior = false,
    keepLargeHolesPx = 180,
    backingRgb = [235, 231, 219],
    featherBottomPx = 0,
    edgeGuardPx = 6,
    inkColor = [40, 38, 34],
    rootSide = 'right',
  }
) {
  if (!srcImg) return null;
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const c = createOffscreen(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, x0, y0, w, h, 0, 0, w, h);
  const rawImgData = ctx.getImageData(0, 0, w, h);
  const src = rawImgData.data;

  // Build wet-ink shadow silhouette (`truePineShadow2d.mjs`) from raw crop before modifying `c`
  const silhouette = extractInkOccluderSilhouette(rawImgData, {
    whiteCutoff: Math.min(246, whiteCutoff + 1.5),
    darkFullInkLum: 34,
    gamma: 0.84,
    inkColor,
    rootSide,
  });

  const n = w * h;
  const rawA = new Float32Array(n);
  const ur = new Float32Array(n);
  const ug = new Float32Array(n);
  const ub = new Float32Array(n);
  const isPaperCand = new Uint8Array(n);

  for (let y = 0; y < h; y++) {
    const gy =
      edgeGuardPx > 0
        ? smoothstep(0, edgeGuardPx, y) *
          (featherBottomPx > 0 ? smoothstep(0, featherBottomPx, h - 1 - y) : smoothstep(0, edgeGuardPx, h - 1 - y))
        : 1.0;
    for (let x = 0; x < w; x++) {
      const gx =
        edgeGuardPx > 0
          ? gy * smoothstep(0, edgeGuardPx, x) * smoothstep(0, edgeGuardPx, w - 1 - x)
          : gy;
      const pIdx = y * w + x;
      const i = pIdx * 4;
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum >= whiteCutoff || gx <= 0.002) {
        isPaperCand[pIdx] = 1;
        continue;
      }

      const norm = clamp((whiteCutoff - lum) / Math.max(1, whiteCutoff - 32), 0, 1);
      const a = clamp(Math.pow(norm, 0.86) * smoothstep(0, 0.025, norm) * gx, 0, 1);
      if (a < 0.008) {
        isPaperCand[pIdx] = 1;
        continue;
      }
      if (a < 0.09) isPaperCand[pIdx] = 1;

      const inv = 1 / Math.max(a, 0.10);
      ur[pIdx] = clamp(paperRef - (paperRef - r) * inv, 16, 232);
      ug[pIdx] = clamp(paperRef - (paperRef - g) * inv, 16, 229);
      ub[pIdx] = clamp(paperRef - (paperRef - b) * inv, 15, 220);
      rawA[pIdx] = a;
    }
  }

  const outData = ctx.createImageData(w, h);
  const dst = outData.data;

  if (!solidInterior) {
    for (let pIdx = 0; pIdx < n; pIdx++) {
      const a = rawA[pIdx];
      if (a < 0.008) continue;
      const di = pIdx * 4;
      dst[di] = Math.round(ur[pIdx]);
      dst[di + 1] = Math.round(ug[pIdx]);
      dst[di + 2] = Math.round(ub[pIdx]);
      dst[di + 3] = Math.round(a * 255);
    }
  } else {
    // Connected-component flood-fill of exterior sky & large arch openings (e.g. hollow arch opening >= keepLargeHolesPx)
    const isTrueBg = new Uint8Array(n);
    const visited = new Uint8Array(n);
    const q = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      if (!isPaperCand[i] || visited[i]) continue;
      let head = 0;
      let tail = 0;
      let touchesBorder = false;
      q[tail++] = i;
      visited[i] = 1;
      while (head < tail) {
        const cur = q[head++];
        const cy = (cur / w) | 0;
        const cx = cur - cy * w;
        if (cx === 0 || cx === w - 1 || cy === 0 || cy === h - 1) touchesBorder = true;
        if (cx > 0 && isPaperCand[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; q[tail++] = cur - 1; }
        if (cx + 1 < w && isPaperCand[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; q[tail++] = cur + 1; }
        if (cy > 0 && isPaperCand[cur - w] && !visited[cur - w]) { visited[cur - w] = 1; q[tail++] = cur - w; }
        if (cy + 1 < h && isPaperCand[cur + w] && !visited[cur + w]) { visited[cur + w] = 1; q[tail++] = cur + w; }
      }
      if (touchesBorder || tail >= keepLargeHolesPx) {
        for (let k = 0; k < tail; k++) isTrueBg[q[k]] = 1;
      }
    }

    const distBg = new Float32Array(n);
    for (let i = 0; i < n; i++) distBg[i] = isTrueBg[i] ? 0 : 9999;
    for (let y = 0; y < h; y++) {
      const rOff = y * w;
      for (let x = 0; x < w; x++) {
        const idx = rOff + x;
        let d = distBg[idx];
        if (d === 0) continue;
        if (x > 0) d = Math.min(d, distBg[idx - 1] + 1.0);
        if (y > 0) {
          d = Math.min(d, distBg[idx - w] + 1.0);
          if (x > 0) d = Math.min(d, distBg[idx - w - 1] + 1.4142);
          if (x + 1 < w) d = Math.min(d, distBg[idx - w + 1] + 1.4142);
        }
        distBg[idx] = d;
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      const rOff = y * w;
      for (let x = w - 1; x >= 0; x--) {
        const idx = rOff + x;
        let d = distBg[idx];
        if (d === 0) continue;
        if (x + 1 < w) d = Math.min(d, distBg[idx + 1] + 1.0);
        if (y + 1 < h) {
          d = Math.min(d, distBg[idx + w] + 1.0);
          if (x + 1 < w) d = Math.min(d, distBg[idx + w + 1] + 1.4142);
          if (x > 0) d = Math.min(d, distBg[idx + w - 1] + 1.4142);
        }
        distBg[idx] = d;
      }
    }

    for (let pIdx = 0; pIdx < n; pIdx++) {
      const y = (pIdx / w) | 0;
      const botFade = featherBottomPx > 0 ? smoothstep(0, featherBottomPx, h - 1 - y) : 1.0;
      const a0 = rawA[pIdx];
      const d = distBg[pIdx];
      if (a0 < 0.008 && d <= 1.0) continue;

      const backA = smoothstep(1.05, 2.5, d) * botFade;
      const finalA = clamp((a0 + (1 - a0) * backA) * (featherBottomPx > 0 ? Math.max(botFade, a0 * 0.5) : 1), 0, 1);
      if (finalA < 0.008) continue;

      const bw = (1 - a0) * backA;
      const di = pIdx * 4;
      dst[di] = Math.round(clamp((a0 * ur[pIdx] + bw * backingRgb[0]) / finalA, 0, 244));
      dst[di + 1] = Math.round(clamp((a0 * ug[pIdx] + bw * backingRgb[1]) / finalA, 0, 241));
      dst[di + 2] = Math.round(clamp((a0 * ub[pIdx] + bw * backingRgb[2]) / finalA, 0, 231));
      dst[di + 3] = Math.round(finalA * 255);
    }
  }

  ctx.putImageData(outData, 0, 0);
  return {
    treeCanvas: c,
    silhouette,
    shadowCanvas: silhouette.inkCanvas,
    width: w,
    height: h,
  };
}

/**
 * Seamlessly composite a sub-region of a harmonized Song painting onto `targetCtx` with C1 cosine edge feathering
 * and optional top-sky paper unmixing (`unmixTopSky: true`) so cliff crests, pine tips & pavilion eaves layer
 * cleanly against background mountains/sky with ZERO rectangular crop seams!
 */
function blitSongScrollPatch(
  targetCtx,
  srcCanvas,
  {
    sx = 0,
    sy = 0,
    sw = 200,
    sh = 200,
    dx = 0,
    dy = 0,
    dw = sw,
    dh = sh,
    flipX = false,
    featherL = 0,
    featherR = 0,
    featherT = 0,
    featherB = 0,
    unmixTopSky = false,
    skyLumCutoff = 229,
    alpha = 1.0,
    compositeOp = 'source-over',
  }
) {
  if (!srcCanvas || sw <= 1 || sh <= 1 || dw <= 1 || dh <= 1) return;
  const patchW = Math.max(1, Math.round(dw));
  const patchH = Math.max(1, Math.round(dh));
  const patch = createOffscreen(patchW, patchH);
  const pCtx = patch.getContext('2d', { willReadFrequently: true });

  pCtx.save();
  if (flipX) {
    pCtx.translate(patchW, 0);
    pCtx.scale(-1, 1);
  }
  pCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, patchW, patchH);
  pCtx.restore();

  const imgData = pCtx.getImageData(0, 0, patchW, patchH);
  const d = imgData.data;
  const n = patchW * patchH;

  // Optional top-sky flood-fill so blank Xuan sky above a cliff/arch roofline becomes transparent
  let skyBg = null;
  let skyDist = null;
  if (unmixTopSky) {
    const isSkyCand = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const si = i * 4;
      const lum = 0.299 * d[si] + 0.587 * d[si + 1] + 0.114 * d[si + 2];
      if (lum >= skyLumCutoff) isSkyCand[i] = 1;
    }
    skyBg = new Uint8Array(n);
    const q = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    // Seed strictly from top edge (and upper 45% of left/right edges) so lower rocky interiors stay 100% opaque
    for (let x = 0; x < patchW; x++) {
      if (isSkyCand[x] && !skyBg[x]) {
        skyBg[x] = 1;
        q[qt++] = x;
      }
    }
    const sideSeedH = Math.floor(patchH * 0.45);
    for (let y = 0; y < sideSeedH; y++) {
      const lf = y * patchW;
      const rt = lf + patchW - 1;
      if (isSkyCand[lf] && !skyBg[lf]) { skyBg[lf] = 1; q[qt++] = lf; }
      if (isSkyCand[rt] && !skyBg[rt]) { skyBg[rt] = 1; q[qt++] = rt; }
    }
    while (qh < qt) {
      const cur = q[qh++];
      const cy = (cur / patchW) | 0;
      const cx = cur - cy * patchW;
      if (cx > 0 && isSkyCand[cur - 1] && !skyBg[cur - 1]) { skyBg[cur - 1] = 1; q[qt++] = cur - 1; }
      if (cx + 1 < patchW && isSkyCand[cur + 1] && !skyBg[cur + 1]) { skyBg[cur + 1] = 1; q[qt++] = cur + 1; }
      if (cy > 0 && isSkyCand[cur - patchW] && !skyBg[cur - patchW]) { skyBg[cur - patchW] = 1; q[qt++] = cur - patchW; }
      if (cy + 1 < patchH && isSkyCand[cur + patchW] && !skyBg[cur + patchW]) { skyBg[cur + patchW] = 1; q[qt++] = cur + patchW; }
    }

    skyDist = new Float32Array(n);
    for (let i = 0; i < n; i++) skyDist[i] = skyBg[i] ? 0 : 9999;
    for (let y = 0; y < patchH; y++) {
      const rOff = y * patchW;
      for (let x = 0; x < patchW; x++) {
        const idx = rOff + x;
        let dist = skyDist[idx];
        if (dist === 0) continue;
        if (x > 0) dist = Math.min(dist, skyDist[idx - 1] + 1);
        if (y > 0) dist = Math.min(dist, skyDist[idx - patchW] + 1);
        skyDist[idx] = dist;
      }
    }
    for (let y = patchH - 1; y >= 0; y--) {
      const rOff = y * patchW;
      for (let x = patchW - 1; x >= 0; x--) {
        const idx = rOff + x;
        let dist = skyDist[idx];
        if (dist === 0) continue;
        if (x + 1 < patchW) dist = Math.min(dist, skyDist[idx + 1] + 1);
        if (y + 1 < patchH) dist = Math.min(dist, skyDist[idx + patchW] + 1);
        skyDist[idx] = dist;
      }
    }
  }

  for (let y = 0; y < patchH; y++) {
    let wy = 1.0;
    if (featherT > 0 && y < featherT) {
      wy *= 0.5 * (1 - Math.cos((Math.PI * y) / featherT));
    }
    if (featherB > 0 && patchH - 1 - y < featherB) {
      wy *= 0.5 * (1 - Math.cos((Math.PI * (patchH - 1 - y)) / featherB));
    }
    const rOff = y * patchW;
    for (let x = 0; x < patchW; x++) {
      let wx = wy;
      if (featherL > 0 && x < featherL) {
        wx *= 0.5 * (1 - Math.cos((Math.PI * x) / featherL));
      }
      if (featherR > 0 && patchW - 1 - x < featherR) {
        wx *= 0.5 * (1 - Math.cos((Math.PI * (patchW - 1 - x)) / featherR));
      }
      const pIdx = rOff + x;
      const di = pIdx * 4;
      let skyMask = 1.0;
      if (skyBg) {
        if (skyBg[pIdx]) {
          const lum = 0.299 * d[di] + 0.587 * d[di + 1] + 0.114 * d[di + 2];
          skyMask = clamp((238 - lum) / 22, 0, 0.35);
        } else {
          skyMask = smoothstep(0, 3.2, skyDist[pIdx]);
          if (skyMask < 1.0) {
            const lum = 0.299 * d[di] + 0.587 * d[di + 1] + 0.114 * d[di + 2];
            const inkStrength = clamp((236 - lum) / 140, 0, 1);
            skyMask = Math.max(skyMask, inkStrength);
          }
        }
      }
      d[di + 3] = Math.round(d[di + 3] * wx * skyMask);
    }
  }
  pCtx.putImageData(imgData, 0, 0);

  targetCtx.save();
  targetCtx.globalCompositeOperation = compositeOp;
  targetCtx.globalAlpha = alpha;
  targetCtx.drawImage(patch, dx, dy, dw, dh);
  targetCtx.restore();
}

/**
 * Audit extracted dual-sheet 8-frame traveler buffers to verify `alpha >= 0.96` inside garment core
 * and `0` bright white halo fringe pixels on dark background.
 */
function auditCalibratedTravelerFrames(calibrated) {
  if (!calibrated || !calibrated.emptySet || !calibrated.lanternSet) {
    return {
      ready: false,
      frameCountEmpty: 0,
      frameCountLantern: 0,
      minCoreAlpha: 0,
      whiteFringePixelCount: 0,
      heightVariancePx: 0,
    };
  }
  const allFrames = [...calibrated.emptySet.frames, ...calibrated.lanternSet.frames];
  let minCoreAlpha = 1.0;
  let coreSamples = 0;
  let whiteFringePixels = 0;
  const heights = allFrames.map((f) => f.normalizedHeightPx);
  const hMean = heights.reduce((a, b) => a + b, 0) / Math.max(1, heights.length);
  const heightVariancePx = Math.max(...heights.map((h) => Math.abs(h - hMean)));

  for (const fr of allFrames) {
    const { rgba, width, height, cropAnchorX, cropAnchorY, rawBodyHeight } = fr;
    // Sample central cloak core (`anchorX +- 4px`, `anchorY - 0.48 * bodyH`)
    const sampleY = clamp(Math.round(cropAnchorY - rawBodyHeight * 0.48), 2, height - 3);
    const sampleX = clamp(Math.round(cropAnchorX), 2, width - 3);
    const ci = (sampleY * width + sampleX) * 4;
    const ca = rgba[ci + 3] / 255;
    if (ca > 0.1) {
      minCoreAlpha = Math.min(minCoreAlpha, ca);
      coreSamples++;
    }
    // Count any visible outer-rim pixel that still looks pure white (`R>244 && G>244 && B>242 && alpha>0.28`)
    for (let i = 0; i < rgba.length; i += 4) {
      const a = rgba[i + 3] / 255;
      if (a > 0.28 && rgba[i] > 244 && rgba[i + 1] > 244 && rgba[i + 2] > 242) {
        whiteFringePixels++;
      }
    }
  }

  return {
    ready: allFrames.length === 16 && coreSamples >= 8,
    frameCountEmpty: calibrated.emptySet.frames.length,
    frameCountLantern: calibrated.lanternSet.frames.length,
    minCoreAlpha: Number((coreSamples > 0 ? minCoreAlpha : 0).toFixed(4)),
    whiteFringePixelCount: whiteFringePixels,
    heightVariancePx: Number(heightVariancePx.toFixed(4)),
  };
}

function createSoftMistRibbonCanvas() {
  const w = 512;
  const h = 148;
  const c = createOffscreen(w, h);
  const ctx = c.getContext('2d');
  const puffs = [
    { x: 0.22, y: 0.54, rx: 0.22, ry: 0.34, a: 0.36 },
    { x: 0.50, y: 0.50, rx: 0.36, ry: 0.40, a: 0.46 },
    { x: 0.77, y: 0.56, rx: 0.24, ry: 0.32, a: 0.32 },
  ];
  for (const p of puffs) {
    ctx.save();
    ctx.translate(p.x * w, p.y * h);
    ctx.scale(p.rx * w, p.ry * h);
    const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    g.addColorStop(0, `rgba(244, 240, 230, ${p.a})`);
    g.addColorStop(0.56, `rgba(243, 239, 229, ${(p.a * 0.48).toFixed(3)})`);
    g.addColorStop(1, 'rgba(243, 239, 229, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return c;
}

function createWhiteCliffReceiverMask(W = SPRING_PANEL_W, H = SPRING_PANEL_H) {
  const mask = createOffscreen(W, H);
  const ctx = mask.getContext('2d');
  // Exact contour of `bg_cliff.jpg` Sheer White Cliff Wall shifted to `x: 622..1008, y: 70..568`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.moveTo(620, 540);
  ctx.lineTo(618, 370);
  ctx.lineTo(632, 165);
  ctx.lineTo(656, 48);
  ctx.lineTo(1002, 48);
  ctx.lineTo(1012, 294);
  ctx.lineTo(996, 360);
  ctx.lineTo(975, 495);
  ctx.lineTo(918, 560);
  ctx.closePath();
  ctx.fill();

  // Soft cosine-like feather along left, right, and bottom cliff boundaries
  ctx.globalCompositeOperation = 'destination-out';
  const lG = ctx.createLinearGradient(616, 0, 646, 0);
  lG.addColorStop(0, 'rgba(0, 0, 0, 1)');
  lG.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lG;
  ctx.fillRect(600, 0, 50, H);

  const rG = ctx.createLinearGradient(972, 0, 1014, 0);
  rG.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rG.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = rG;
  ctx.fillRect(970, 0, 60, H);

  const bG = ctx.createLinearGradient(0, 492, 0, 566);
  bG.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bG.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = bG;
  ctx.fillRect(600, 490, 430, 90);

  return mask;
}

function drawCinnabarSeal(ctx, x, y, size, charText, alpha = 0.9) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.032);
  ctx.globalAlpha = alpha;
  const half = size * 0.5;
  ctx.fillStyle = 'rgba(188, 48, 36, 0.92)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-half, -half, size, size, 3);
  else ctx.rect(-half, -half, size, size);
  ctx.fill();

  ctx.strokeStyle = 'rgba(246, 242, 232, 0.88)';
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.strokeRect(-half + 2.2, -half + 2.2, size - 4.4, size - 4.4);

  ctx.fillStyle = '#F7F3E8';
  ctx.font = `600 ${Math.round(size * 0.62)}px ${CALLIGRAPHY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(charText, 0, 1);
  ctx.restore();
}

export function createChapter(ctx = {}) {
  const container = ctx.container;
  const assetBase = ctx.assetBase || '';
  let qualityMode = ctx.quality === 'fine' ? 'fine' : 'smooth';

  let canvas = null;
  let c2d = null;
  let audio = null;

  let mounted = false;
  let pausedByVisibility = false;
  let rafId = 0;
  let lastFrameTs = 0;
  let fpsSmooth = 60;
  let timeSec = 0;

  let viewW = SPRING_PANEL_W;
  let viewH = SPRING_PANEL_H;
  let renderDpr = 1.25;
  let viewportRect = { drawX: 0, drawY: 0, drawW: SPRING_PANEL_W, drawH: SPRING_PANEL_H };

  // Offscreen layered caches for steady 60 FPS
  let staticBgCanvas = null;
  let shadowCacheCanvas = null;
  let shadowCacheSig = '';
  let boughCoreCanvas = null;
  let boughClipCanvas = null;
  let wallShadowWorkCanvas = null;
  let whiteCliffMaskCanvas = null;
  let streamReflCanvas = null;
  let streamWaterMaskCanvas = null;
  let mistRibbonCanvas = null;
  let paperPattern = null;
  let coldPressedXuanTile = null;
  let coldPressedXuanPattern = null;
  let fusedTravelerCompositor = null;
  let lastTravelerLighting = null;
  let lastFgStats = null;
  let lastRenderCpuMs = 1.0;
  let renderFrameCounter = 0;

  // Authentic v10.1 Song handscroll assets & extracted wet-ink cutouts
  const art = {
    act1Harmonized: null,
    act2Harmonized: null,
    bgCliffHarmonized: null,
    seam12Harmonized: null,
    seam23Harmonized: null,
    seam34Harmonized: null,
    paperFiber: null,
    leftPine: null,
    rightPine: null,
    fgPine: null,
    rockPillar: null,
    lowPavilion: null,
    highPavilion: null,
    stoneGate: null,
    foreground: null,
    travelerRenderer: null,
    walkController: null,
    inkAssetsLoaded: {},
    allInkAssetsReady: false,
    travelerAudit: null,
    fusionBakeAudit: null,
  };

  // Active level & continuous simulation state
  let state = createSpringLevelState(0);
  let evalResult = evaluateSpringState(state);
  let travelerPose = null;
  let walkTargetX = null;
  let pendingArrivalAction = null;
  let walkSpeedPx = 0;
  let sunPartedCloudsBlend = 0.25;
  let lanternPendulumTheta = 0;
  let lanternPendulumOmega = 0;
  let lanternBloomAnim = 0;
  let levelTransitionTimer = 0;
  let chapterCompleteFired = false;
  let lastTrailEmitX = -999;

  // Input tracking
  const keysDown = new Set();
  let draggingControl = null; // 'sun' | 'lantern_slide' | null
  let hoverSun = false;
  let hoverInteract = false;

  // Pre-allocated atmospheric particle pools (zero per-frame GC allocation)
  const drizzlePool = Array.from({ length: 68 }, (_, i) => ({
    x0: fract(Math.sin(i * 91.7 + 13.3) * 43758.5) * SPRING_PANEL_W,
    y0: fract(Math.sin(i * 47.3 + 71.9) * 29381.1) * SPRING_PANEL_H,
    speed: 325 + ((i * 29) % 145),
    len: 18 + ((i * 17) % 24),
    alpha: 0.08 + ((i * 11) % 6) * 0.016,
  }));

  const bambooLeaves = Array.from({ length: 6 }, (_, i) => ({
    x0: fract(Math.sin(i * 73.9 + 5.7) * 19457.3) * SPRING_PANEL_W,
    y0: 85 + fract(Math.sin(i * 31.7 + 19.1) * 24851.9) * 430,
    vx: -(18 + (i % 4) * 4.2),
    vy: 11.5 + (i % 3) * 3.5,
    len: 8.6 + (i % 3) * 1.4,
    width: 2.0 + (i % 3) * 0.35,
    phase: i * 1.41,
  }));

  const MAX_INK_RINGS = 22;
  const inkRings = Array.from({ length: MAX_INK_RINGS }, () => ({
    active: false,
    x: 0,
    y: 0,
    age: 0,
    maxAge: 0.78,
    maxR: 18,
    isCinnabar: false,
    slope: 0,
  }));
  let ringCursor = 0;

  const MAX_STEP_DUST = 28;
  const stepDustPool = Array.from({ length: MAX_STEP_DUST }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 4.5,
    age: 0,
    maxAge: 0.62,
  }));
  let stepDustCursor = 0;

  const MAX_DUST_MOTES = 26;
  const rockDustMotes = Array.from({ length: MAX_DUST_MOTES }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    r: 6,
    age: 0,
    maxAge: 1.4,
  }));
  let dustCursor = 0;

  function spawnInkRing(x, y, maxR = 17, isCinnabar = false, slope = 0) {
    const r = inkRings[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_INK_RINGS;
    r.active = true;
    r.x = x;
    r.y = y;
    r.age = 0;
    r.maxAge = maxR > 24 ? 1.08 : 0.74;
    r.maxR = maxR;
    r.isCinnabar = isCinnabar;
    r.slope = slope;
  }

  function spawnStepMicroDust(x, y, facing = 1, scale = 1.0) {
    for (let i = 0; i < 3; i++) {
      const dm = stepDustPool[stepDustCursor];
      stepDustCursor = (stepDustCursor + 1) % MAX_STEP_DUST;
      const u = fract(Math.sin((stepDustCursor + i * 3.7 + timeSec) * 41.3) * 19753.1);
      const v = fract(Math.sin((stepDustCursor + i * 7.1 + timeSec * 1.4) * 73.9) * 28411.7);
      dm.active = true;
      dm.x = x - facing * (2.5 + u * 5.0) * scale;
      dm.y = y - (0.8 + v * 2.0) * scale;
      dm.vx = -facing * (6 + u * 11) * scale;
      dm.vy = -(7 + v * 10) * scale;
      dm.r = (3.4 + (i % 3) * 1.5) * scale;
      dm.age = 0;
      dm.maxAge = 0.52 + v * 0.24;
    }
  }

  function spawnRockDustBurst(cx, cy, count = 10) {
    for (let i = 0; i < count; i++) {
      const m = rockDustMotes[dustCursor];
      dustCursor = (dustCursor + 1) % MAX_DUST_MOTES;
      const u = fract(Math.sin((dustCursor + i) * 57.3 + timeSec) * 19831.7);
      const v = fract(Math.sin((dustCursor + i) * 91.1 + timeSec * 1.3) * 31457.3);
      m.active = true;
      m.x = cx + (u - 0.5) * 68;
      m.y = cy + (v - 0.5) * 36;
      m.vx = (u - 0.5) * 28;
      m.vy = -(12 + v * 22);
      m.r = 12 + (i % 4) * 7;
      m.age = 0;
      m.maxAge = 1.15 + v * 0.65;
    }
  }

  function computeDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const cap = qualityMode === 'fine' ? 1.5 : 1.25;
    return Math.min(cap, Math.max(1, raw));
  }

  function computeTravelerScale(levelIdx, px, py) {
    if (levelIdx === 0) return 1.0;
    if (levelIdx === 1) return 0.94;
    // Level 1-3: natural Northern Song high-distance perspective foreshortening up the sheer cliff
    const vNorm = clamp((py - 286) / (602 - 286), 0, 1);
    return lerp(0.79, 0.95, vNorm);
  }

  function emitStatus(text) {
    if (typeof ctx.onStatusText === 'function') {
      ctx.onStatusText(text);
    }
  }

  function emitTrail(force = false) {
    if (typeof ctx.onTrailPoint !== 'function') return;
    if (!force && Math.abs(state.playerX - lastTrailEmitX) < 18) return;
    lastTrailEmitX = state.playerX;
    const terrain = sampleSpringTerrain(state.levelIdx, evalResult, state.playerX);
    ctx.onTrailPoint({
      chapterId: 'spring',
      levelIdx: state.levelIdx,
      levelId: state.levelId,
      x: Number(state.playerX.toFixed(1)),
      y: Number(terrain.y.toFixed(1)),
      u: Number((state.playerX / SPRING_PANEL_W).toFixed(4)),
      v: Number((terrain.y / SPRING_PANEL_H).toFixed(4)),
      hasLantern: state.lanternState === 'carried',
    });
  }

  function initStreamReflectionBuffers() {
    // Open mountain stream bounding box in 1-1 (`x: 432..868, y: 564..714`)
    const w = 436;
    const h = 150;
    streamReflCanvas = createOffscreen(w, h);
    streamWaterMaskCanvas = createOffscreen(w, h);
    const mCtx = streamWaterMaskCanvas.getContext('2d');
    const img = mCtx.createImageData(w, h);
    const dst = img.data;
    for (let py = 0; py < h; py++) {
      const topFade = smoothstep(0, 16, py);
      const botFade = 1 - smoothstep(h - 46, h - 2, py);
      const depthFade = 0.85 - (py / h) * 0.42;
      for (let px = 0; px < w; px++) {
        const horizFade = smoothstep(4, 34, px) * (1 - smoothstep(w - 38, w - 4, px));
        const a = clamp(topFade * botFade * depthFade * horizFade, 0, 1);
        const di = (py * w + px) * 4;
        dst[di] = 255;
        dst[di + 1] = 255;
        dst[di + 2] = 255;
        dst[di + 3] = Math.round(a * 255);
      }
    }
    mCtx.putImageData(img, 0, 0);
  }

  /**
   * Build Level 1-1 (`序·落笔初晴`) static Song handscroll canvas from `act1_prologue.jpg` + `seam_2_3.jpg` + `pure_wet_ink_pines.jpg` + `bg_cliff.jpg` pavilion.
   */
  function composeLevel11Prologue(bCtx) {
    const W = SPRING_PANEL_W;
    const H = SPRING_PANEL_H;

    if (art.act1Harmonized) {
      // Map `act1_prologue.jpg` so West Shore boulders (0..436) & East Shore boulders + wet-ink spill cliff (864..1344)
      // render at crisp 1:1 pixel fidelity while opening the wet mountain stream across `436..864`!
      bCtx.drawImage(art.act1Harmonized, 0, 0, 556, H, 0, 0, 556, H);
      bCtx.drawImage(art.act1Harmonized, 556, 0, 159, H, 556, 0, 244, H);
      bCtx.drawImage(art.act1Harmonized, 715, 0, 544, H, 800, 0, 544, H);
    }

    // Subtle distant post-rain Guo Xi mountain silhouettes from `seam_2_3.jpg` floating softly in upper-left sky mist
    if (art.seam23Harmonized) {
      blitSongScrollPatch(bCtx, art.seam23Harmonized, {
        sx: 255,
        sy: 48,
        sw: 590,
        sh: 410,
        dx: 32,
        dy: 28,
        dw: 720,
        dh: 410,
        featherL: 90,
        featherR: 150,
        featherT: 55,
        featherB: 145,
        alpha: 0.24,
        compositeOp: 'multiply',
      });
    }

    // Gentle celadon-ink mountain stream water basin wash across `x: 434..864, y: 566..712`
    bCtx.save();
    const wg = bCtx.createLinearGradient(0, 562, 0, 716);
    wg.addColorStop(0, 'rgba(222, 226, 220, 0)');
    wg.addColorStop(0.24, 'rgba(202, 209, 204, 0.34)');
    wg.addColorStop(0.62, 'rgba(194, 202, 198, 0.42)');
    wg.addColorStop(1, 'rgba(243, 240, 229, 0)');
    bCtx.fillStyle = wg;
    bCtx.beginPath();
    bCtx.ellipse(650, 636, 228, 72, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();

    // Real hand-painted Song four-pillar flying-eave pavilion (`初晴亭`, extracted from `bg_cliff.jpg`) nestled on East stone terrace
    if (art.lowPavilion) {
      bCtx.save();
      bCtx.drawImage(art.lowPavilion.treeCanvas, 1088 - 58, 506 - 94, 114, 98);
      // Soft wet-ink stone plinth tie-in wash
      bCtx.globalCompositeOperation = 'multiply';
      const pg = bCtx.createRadialGradient(1088, 505, 4, 1088, 505, 48);
      pg.addColorStop(0, 'rgba(46, 44, 39, 0.26)');
      pg.addColorStop(1, 'rgba(46, 44, 39, 0)');
      bCtx.fillStyle = pg;
      bCtx.beginPath();
      bCtx.ellipse(1088, 505, 48, 10, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }

    // Real hand-painted wet-ink ancient cliff pine (`pure_wet_ink_pines.jpg`) rooted on East shore boulder `(876, 540)`
    if (art.leftPine) {
      bCtx.save();
      bCtx.drawImage(art.leftPine.treeCanvas, 876 - 238, 540 - 230, 294, 266);
      bCtx.restore();
    }
  }

  /**
   * Build Level 1-2 (`涧·双松叠影`) static Song handscroll canvas from `act2_foothills.jpg` + `seam_1_2.jpg` + `seam_2_3.jpg` + `pure_wet_ink_pines.jpg`.
   */
  function composeLevel12DualRavines(bCtx) {
    // 1. Distant misty Northern Song gorge peaks & waterfall cliffs from `seam_2_3.jpg`
    if (art.seam23Harmonized) {
      blitSongScrollPatch(bCtx, art.seam23Harmonized, {
        sx: 175,
        sy: 0,
        sw: 720,
        sh: 555,
        dx: 195,
        dy: 0,
        dw: 960,
        dh: 555,
        featherL: 145,
        featherR: 145,
        featherT: 40,
        featherB: 165,
        alpha: 0.40,
        compositeOp: 'multiply',
      });
    }

    // 2. West Bank (`x: 0..366`): real `act2_foothills.jpg` bluestone stairs & sheer axe-cut cliff brink at `(326, 542)`
    if (art.act2Harmonized) {
      blitSongScrollPatch(bCtx, art.act2Harmonized, {
        sx: 236,
        sy: 335,
        sw: 368,
        sh: 395,
        dx: 0,
        dy: 393,
        dw: 368,
        dh: 363,
        unmixTopSky: true,
        featherR: 38,
        featherB: 52,
      });

      // 3. Mid-Islet Stone Terrace (`x: 562..742, y = 528`): real `act2_foothills.jpg` left & right sheer cliff walls
      //    (`featherL: 34` / `featherR: 36` dissolves chasm waterfall mist completely so zero vertical crop line appears!)
      blitSongScrollPatch(bCtx, art.act2Harmonized, {
        sx: 746,
        sy: 348,
        sw: 150,
        sh: 388,
        dx: 530,
        dy: 396,
        dw: 150,
        dh: 360,
        unmixTopSky: true,
        featherL: 34,
        featherR: 44,
        featherB: 56,
      });
      blitSongScrollPatch(bCtx, art.act2Harmonized, {
        sx: 446,
        sy: 348,
        sw: 152,
        sh: 388,
        dx: 626,
        dy: 394,
        dw: 152,
        dh: 362,
        unmixTopSky: true,
        featherL: 46,
        featherR: 36,
        featherB: 56,
      });
    }

    // Authentic bluestone rock terrace crown detail from `seam_1_2.jpg` bridging Mid-Islet top (`584..720`)
    if (art.seam12Harmonized) {
      blitSongScrollPatch(bCtx, art.seam12Harmonized, {
        sx: 495,
        sy: 486,
        sw: 150,
        sh: 130,
        dx: 584,
        dy: 496,
        dw: 136,
        dh: 118,
        unmixTopSky: true,
        featherL: 36,
        featherR: 36,
        featherB: 46,
      });
    }

    // 4. East Mountain Gate Cliff (`x: 1098..1344, y = 496`) + real hand-painted Song Mountain Pass Stone Portal (`seam_2_3.jpg`)
    //    Extending from `y = 0` to `516` with generous left/top cosine mist feathering eliminates any rectangular cliff edge!
    if (art.seam23Harmonized) {
      blitSongScrollPatch(bCtx, art.seam23Harmonized, {
        sx: 0,
        sy: 0,
        sw: 430,
        sh: 540,
        dx: 1048,
        dy: 0,
        dw: 296,
        dh: 516,
        flipX: true,
        unmixTopSky: true,
        featherL: 138,
        featherT: 54,
        featherB: 58,
      });
    }
    if (art.act2Harmonized) {
      blitSongScrollPatch(bCtx, art.act2Harmonized, {
        sx: 746,
        sy: 345,
        sw: 282,
        sh: 395,
        dx: 1062,
        dy: 362,
        dw: 282,
        dh: 394,
        unmixTopSky: true,
        featherL: 36,
        featherB: 48,
      });
    }

    // Soft Song mountain cloud puff wrapping the East pass peak shoulder (`x: 1080..1260, y: 95..220`)
    if (mistRibbonCanvas) {
      bCtx.save();
      bCtx.globalAlpha = 0.72;
      bCtx.drawImage(mistRibbonCanvas, 1020, 96, 330, 125);
      bCtx.restore();
    }

    // 5. Left Pine (`pure_wet_ink_pines.jpg`) rooted on Mid-Islet west brink `(572, 528)`
    if (art.leftPine) {
      bCtx.drawImage(art.leftPine.treeCanvas, 572 - 188, 528 - 196, 232, 212);
    }
  }

  /**
   * Build Level 1-3 (`崖·拨岚取灯`) static Song handscroll canvas directly from `bg_cliff.jpg` + `pure_wet_ink_pines.jpg` + `ch2_ferry_occluder.jpg` stone gate.
   */
  function composeLevel13SheerCliff(bCtx) {
    const W = SPRING_PANEL_W;
    const H = SPRING_PANEL_H;

    // 1. Real `bg_cliff.jpg` full-height Sheer White Cliff Wall (`x: 624..1012`) & towering dark peak (zero mirror seam!)
    if (art.bgCliffHarmonized) {
      bCtx.drawImage(art.bgCliffHarmonized, 58, 0, W - 58, H, 0, 0, W, H);

      // Softly veil the shifted duplicate mid-valley stairs (`x: 210..615, y: 200..756`) into luminous Xuan valley mist
      // (fillRect strictly encloses the full `r = 275` radial gradient so alpha reaches 0.000 smoothly with zero clip edge!)
      bCtx.save();
      const veil = bCtx.createRadialGradient(428, 492, 55, 428, 492, 275);
      veil.addColorStop(0, 'rgba(243, 240, 229, 0.96)');
      veil.addColorStop(0.58, 'rgba(243, 240, 229, 0.84)');
      veil.addColorStop(0.84, 'rgba(243, 240, 229, 0.34)');
      veil.addColorStop(1, 'rgba(243, 240, 229, 0)');
      bCtx.fillStyle = veil;
      bCtx.fillRect(110, 175, 640, 581);
      bCtx.restore();

      // 2. Real `bg_cliff.jpg` Low Pavilion (`藏灯低亭`), overhanging pine & craggy cliff promontory positioned at `(175, 600)`!
      blitSongScrollPatch(bCtx, art.bgCliffHarmonized, {
        sx: 235,
        sy: 382,
        sw: 344,
        sh: 374,
        dx: -61,
        dy: 454,
        dw: 344,
        dh: 374,
        unmixTopSky: true,
        featherR: 28,
        featherB: 28,
      });

      // 3. Real `bg_cliff.jpg` Foreground Mid-Cliff Stone Terrace (`x: 368..628, y = 518`)
      blitSongScrollPatch(bCtx, art.bgCliffHarmonized, {
        sx: 984,
        sy: 468,
        sw: 342,
        sh: 284,
        dx: 342,
        dy: 492,
        dw: 308,
        dh: 264,
        unmixTopSky: true,
        featherL: 24,
        featherR: 28,
        featherB: 46,
      });

      // 4. Real `bg_cliff.jpg` Summit Cloud-Pass Cliff Terrace (`x: 992..1344, y = 290`)
      blitSongScrollPatch(bCtx, art.bgCliffHarmonized, {
        sx: 984,
        sy: 470,
        sw: 360,
        sh: 282,
        dx: 974,
        dy: 265,
        dw: 370,
        dh: 310,
        unmixTopSky: true,
        featherL: 24,
        featherB: 125,
      });
    }

    // Swirling Song mountain clouds beneath the Summit Cliff (`x: 940..1344, y: 450..645`)
    if (mistRibbonCanvas) {
      bCtx.save();
      bCtx.globalAlpha = 0.90;
      bCtx.drawImage(mistRibbonCanvas, 925, 448, 440, 150);
      bCtx.drawImage(mistRibbonCanvas, 965, 512, 400, 155);
      bCtx.restore();
    }

    // Real hand-painted High Pavilion (`bg_cliff.jpg`) & Stone Arch Gate (`ch2_ferry_occluder.jpg`, `云关石门` at `x = 1135, y = 290`)
    if (art.highPavilion) {
      bCtx.drawImage(art.highPavilion.treeCanvas, 1254 - 44, 286 - 78, 88, 80);
    }
    if (art.stoneGate) {
      bCtx.save();
      bCtx.drawImage(art.stoneGate.treeCanvas, 1135 - 92, 292 - 118, 178, 126);
      bCtx.restore();
    }

    // Real hand-painted wet-ink Low Pine at `(376, 520)` & compact cliff-crevice miniature pine at `(630, 502)`
    if (art.leftPine) {
      bCtx.drawImage(art.leftPine.treeCanvas, 376 - 134, 520 - 142, 168, 154);
    }
    if (art.rightPine) {
      bCtx.save();
      bCtx.translate(628, 502);
      bCtx.scale(-0.29, 0.29);
      bCtx.drawImage(art.rightPine.treeCanvas, -515, -385, 646, 608);
      bCtx.restore();
    }
  }

  function rebuildStaticBackground() {
    if (!mounted) return;
    const dpr = renderDpr;
    const targetW = Math.round(SPRING_PANEL_W * dpr);
    const targetH = Math.round(SPRING_PANEL_H * dpr);
    if (!staticBgCanvas) staticBgCanvas = createOffscreen(targetW, targetH);
    else if (staticBgCanvas.width !== targetW || staticBgCanvas.height !== targetH) {
      staticBgCanvas.width = targetW;
      staticBgCanvas.height = targetH;
    }

    const bCtx = staticBgCanvas.getContext('2d');
    bCtx.save();
    bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bCtx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in bCtx) bCtx.imageSmoothingQuality = 'high';

    // 1. Unified antique Northern Song raw Xuan paper ground (`#F3F0E5`)
    bCtx.fillStyle = '#F3F0E5';
    bCtx.fillRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);

    // 2. Compose level-specific 100% genuine v10.1 Song handscroll artwork
    if (state.levelId === '1-1') {
      composeLevel11Prologue(bCtx);
    } else if (state.levelId === '1-2') {
      composeLevel12DualRavines(bCtx);
    } else {
      composeLevel13SheerCliff(bCtx);
    }

    // 3. Subtle base paper grain (lightened so final full-screen Cold-Pressed Xuan multiply stamp unifies all layers equally)
    if (art.paperFiber && art.paperFiber.tileCanvas) {
      if (!paperPattern) {
        paperPattern = bCtx.createPattern(art.paperFiber.tileCanvas, 'repeat');
      }
      if (paperPattern) {
        bCtx.save();
        bCtx.globalAlpha = 0.07;
        bCtx.fillStyle = paperPattern;
        bCtx.fillRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
        bCtx.restore();
      }
    }

    bCtx.restore();
    shadowCacheSig = '';
  }

  /**
   * Overlay organic dark-sumi load-bearing main-bough core (`宋画浓墨实枝芯`) strictly inside the real
   * projected wet-ink pine silhouette (`truePineShadow2d.mjs` + `inkBridgeCanvas.mjs` pipeline).
   */
  function renderAuthenticWetInkPineShadow(sCtx, sh, pineAsset, { seed = 1.7, coreAlpha = 0.54 } = {}) {
    if (!pineAsset || !pineAsset.silhouette) return;
    const sil = pineAsset.silhouette;
    const W = SPRING_PANEL_W;
    const H = SPRING_PANEL_H;

    const transform = computePineShadowTransform({
      rootPoint: sil.anchorRoot || { x: 460, y: 215 },
      canopyTipPoint: sil.tipBounds || { x: 68, y: 358 },
      targetStartPoint: sh.start,
      targetEndPoint: sh.end,
      sunAngleDeg: evalResult.sunAngleDeg,
      sweetSpotAngleDeg: evalResult.sunAngleDeg,
      silhouette: sil,
      sourceArchProfile: PINE_MAIN_BOUGH_ARCH_49,
      maxWalkableSlope: 0.42,
    });

    // 1. Outer Xuan-paper wet-ink pine needle & branch wash (`外缘宣纸湿墨羽化`, multiply + subtle rain bleed)
    renderProjectedPineShadow(sCtx, sil, transform, {
      peakAlpha: sh.connected ? 0.41 : 0.31,
      rainBleedPx: 2.1,
    });

    // 2. Load-bearing dark sumi main-bough core (`宋画浓墨实枝芯`) strictly clipped inside blurred pine envelope
    if (!boughCoreCanvas) boughCoreCanvas = createOffscreen(W, H);
    if (!boughClipCanvas) boughClipCanvas = createOffscreen(W, H);
    const coreCtx = boughCoreCanvas.getContext('2d');
    const clipCtx = boughClipCanvas.getContext('2d');
    coreCtx.clearRect(0, 0, W, H);
    clipCtx.clearRect(0, 0, W, H);

    const [a, b, c, d, e, f] = transform.matrix || transform;
    clipCtx.save();
    if ('filter' in clipCtx) clipCtx.filter = 'blur(3.6px)';
    clipCtx.transform(a, b, c, d, e, f);
    clipCtx.drawImage(sil.inkCanvas, 0, 0);
    clipCtx.restore();
    clipCtx.save();
    clipCtx.globalAlpha = 0.96;
    clipCtx.drawImage(boughClipCanvas, 0, 0);
    clipCtx.restore();

    const xMin = Math.max(0, Math.min(sh.start.x, sh.end.x) - 8);
    const xMax = Math.min(W, Math.max(sh.start.x, sh.end.x) + 8);
    const span = Math.max(1, xMax - xMin);
    const steps = Math.max(36, Math.round(span / 4));

    coreCtx.save();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wx = xMin + t * span;
      const wy = sh.connected
        ? sampleSpringTerrain(state.levelIdx, evalResult, wx).y + 1.2
        : transform.sampleWalkablePineSpineY(wx) + 1.8;
      const rootTaper = 0.78 + 0.38 * (1 - Math.abs(wx - sh.start.x) / span);
      const knotMod = 1.0 + 0.20 * Math.sin(t * 14.3 + seed) + 0.11 * Math.cos(t * 27.1 + seed * 1.9);
      const rx = 9.4 * rootTaper;
      const ry = 7.4 * rootTaper * knotMod;
      const endFeather = Math.sin(Math.PI * clamp((wx - xMin) / span, 0, 1));
      const dabA = (sh.connected ? coreAlpha : coreAlpha * 0.65) * (0.38 + 0.62 * Math.pow(endFeather, 0.35));
      if (dabA <= 0.01) continue;

      coreCtx.save();
      coreCtx.translate(wx, wy + 1.1 * Math.sin(t * 16.7 + seed));
      coreCtx.scale(rx, ry);
      const g = coreCtx.createRadialGradient(0, -0.15, 0.08, 0, 0.05, 1.0);
      g.addColorStop(0, `rgba(26, 24, 21, ${Math.min(0.74, dabA * 1.22).toFixed(3)})`);
      g.addColorStop(0.58, `rgba(40, 37, 33, ${(dabA * 0.82).toFixed(3)})`);
      g.addColorStop(1, 'rgba(48, 45, 40, 0)');
      coreCtx.fillStyle = g;
      coreCtx.beginPath();
      coreCtx.arc(0, 0, 1.0, 0, Math.PI * 2);
      coreCtx.fill();
      coreCtx.restore();
    }
    coreCtx.restore();

    // Also expand clip envelope softly along the walkable arch spine so the main bough core never clips below the traveler's boots!
    if (sh.connected) {
      clipCtx.save();
      clipCtx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      clipCtx.lineCap = 'round';
      clipCtx.lineJoin = 'round';
      clipCtx.lineWidth = 17;
      if ('filter' in clipCtx) clipCtx.filter = 'blur(3.2px)';
      clipCtx.beginPath();
      const archMin = Math.min(sh.start.x, sh.end.x);
      const archMax = Math.max(sh.start.x, sh.end.x);
      for (let k = 0; k <= 36; k++) {
        const ax = lerp(archMin, archMax, k / 36);
        const ay = sampleSpringTerrain(state.levelIdx, evalResult, ax).y + 1.4;
        if (k === 0) clipCtx.moveTo(ax, ay);
        else clipCtx.lineTo(ax, ay);
      }
      clipCtx.stroke();
      clipCtx.restore();
    }

    coreCtx.save();
    coreCtx.globalCompositeOperation = 'destination-in';
    coreCtx.drawImage(boughClipCanvas, 0, 0);
    coreCtx.restore();

    sCtx.save();
    sCtx.globalCompositeOperation = 'multiply';
    sCtx.globalAlpha = 0.90;
    sCtx.drawImage(boughCoreCanvas, 0, 0);
    sCtx.restore();
  }

  /**
   * Render Point-Light Cinnabar-Rimmed Wet-Ink Pine Branch Shadow Staircase (`暖红朱砂水墨松影长阶`)
   * onto `bg_cliff.jpg`'s real Sheer White Cliff Wall (`x: 628 -> 996, y: 518 -> 292`),
   * blending softly into the Xuan paper & vertical cliff cracks via `multiply` + mulberry fiber grain!
   */
  function renderWhiteCliffCinnabarPineShadow(sCtx, sh) {
    const pineAsset = art.rightPine || art.leftPine;
    if (!pineAsset || !pineAsset.silhouette) return;

    const W = SPRING_PANEL_W;
    const H = SPRING_PANEL_H;
    if (!wallShadowWorkCanvas) wallShadowWorkCanvas = createOffscreen(W, H);
    if (!whiteCliffMaskCanvas) whiteCliffMaskCanvas = createWhiteCliffReceiverMask(W, H);

    const wCtx = wallShadowWorkCanvas.getContext('2d');
    wCtx.clearRect(0, 0, W, H);

    const sil = pineAsset.silhouette;
    const transform = computePineShadowTransform({
      rootPoint: sil.anchorRoot || { x: 495, y: 245 },
      canopyTipPoint: sil.tipBounds || { x: 42, y: 305 },
      targetStartPoint: sh.start,
      targetEndPoint: sh.end,
      sunAngleDeg: 42,
      sweetSpotAngleDeg: 42,
      silhouette: sil,
      sourceArchProfile: PINE_MAIN_BOUGH_ARCH_49,
      maxWalkableSlope: 0.72,
    });
    const [a, b, c, d, e, f] = transform.matrix || transform;

    // 1. Soft mineral cinnabar-ochre point-light penumbra halo around the magnified pine branches
    wCtx.save();
    if ('filter' in wCtx) wCtx.filter = 'blur(5.2px)';
    wCtx.globalAlpha = sh.connected ? 0.34 : 0.24;
    wCtx.transform(a, b, c, d, e - 1.5, f + 2.2);
    wCtx.drawImage(sil.inkCanvas, 0, 0);
    wCtx.globalCompositeOperation = 'source-in';
    wCtx.setTransform(1, 0, 0, 1, 0, 0);
    wCtx.fillStyle = '#B84A2C';
    wCtx.fillRect(0, 0, W, H);
    wCtx.restore();

    // 2. Real hand-painted gnarled pine branches & needle clusters in warm charcoal-umber sumi ink
    if (!boughClipCanvas) boughClipCanvas = createOffscreen(W, H);
    const tCtx = boughClipCanvas.getContext('2d');
    tCtx.clearRect(0, 0, W, H);
    tCtx.save();
    if ('filter' in tCtx) tCtx.filter = 'blur(0.7px)';
    tCtx.transform(a, b, c, d, e, f);
    tCtx.drawImage(sil.inkCanvas, 0, 0);
    tCtx.globalCompositeOperation = 'source-in';
    tCtx.setTransform(1, 0, 0, 1, 0, 0);
    tCtx.fillStyle = '#3C2A24';
    tCtx.fillRect(0, 0, W, H);
    tCtx.restore();

    wCtx.save();
    wCtx.globalAlpha = sh.connected ? 0.56 : 0.42;
    wCtx.drawImage(boughClipCanvas, 0, 0);
    wCtx.restore();

    // 3. Organic gnarled pine-bough & needle-pad wash along walkable cliff shadow spine (soft Xuan ink + mineral cinnabar, NEVER a straight bar!)
    const xMin = Math.min(sh.start.x, sh.end.x);
    const xMax = Math.max(sh.start.x, sh.end.x);
    const span = Math.max(1, xMax - xMin);
    const steps = Math.max(38, Math.round(span / 4.8));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wx = lerp(sh.start.x, sh.end.x, t);
      const baseWy = sh.connected
        ? sampleSpringTerrain(2, evalResult, wx).y + 0.8
        : lerp(sh.start.y, sh.end.y, t) - Math.sin(t * Math.PI) * 11 + 2.2;
      // Add organic gnarled pine trunk undulation centered right beneath the traveler's boots (zero white air gap!)
      const twistY = Math.sin(t * 14.2 + 0.6) * 1.6 + Math.cos(t * 25.4) * 0.9;
      const wy = baseWy + twistY;
      const taper = 1.06 - t * 0.26;
      const knot = 1.0 + 0.34 * Math.sin(t * 16.3 + 0.9) + 0.18 * Math.cos(t * 29.7);
      const endFade = Math.sin(Math.PI * clamp(t, 0.02, 0.98));
      const coreA = (sh.connected ? 0.44 : 0.30) * (0.38 + 0.62 * Math.pow(endFade, 0.42));

      wCtx.save();
      wCtx.translate(wx, wy);
      wCtx.rotate(-0.52 + Math.sin(t * 11.4) * 0.16);
      wCtx.scale(15.5 * taper, 9.2 * taper * knot);
      const g = wCtx.createRadialGradient(0, -0.1, 0.08, 0, 0, 1);
      g.addColorStop(0, `rgba(40, 31, 27, ${coreA.toFixed(3)})`);
      g.addColorStop(0.54, `rgba(76, 42, 33, ${(coreA * 0.64).toFixed(3)})`);
      g.addColorStop(0.86, `rgba(148, 62, 40, ${(coreA * 0.28).toFixed(3)})`);
      g.addColorStop(1, 'rgba(148, 62, 40, 0)');
      wCtx.fillStyle = g;
      wCtx.beginPath();
      wCtx.arc(0, 0, 1, 0, Math.PI * 2);
      wCtx.fill();
      wCtx.restore();

      // Asymmetric Song pine-needle clouds & crooked side twigs branching along the cliff shadow
      if (i % 3 === 0) {
        const side = i % 6 === 0 ? -1 : 1;
        const reach = (11 + (i % 5) * 3.5) * taper;
        wCtx.save();
        wCtx.translate(wx + side * 6.5, wy + side * reach * 0.72);
        wCtx.rotate(-0.32 + side * 0.34);
        wCtx.scale(21 * taper, 8.2 * taper);
        const ng = wCtx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
        ng.addColorStop(0, `rgba(52, 36, 30, ${(coreA * 0.54).toFixed(3)})`);
        ng.addColorStop(0.72, `rgba(134, 58, 38, ${(coreA * 0.22).toFixed(3)})`);
        ng.addColorStop(1, 'rgba(134, 58, 38, 0)');
        wCtx.fillStyle = ng;
        wCtx.beginPath();
        wCtx.arc(0, 0, 1, 0, Math.PI * 2);
        wCtx.fill();
        wCtx.restore();
      }
    }

    // 4. Clip strictly to the Sheer White Cliff Wall receiver mask & infuse Xuan mulberry fiber texture
    wCtx.save();
    wCtx.globalCompositeOperation = 'destination-in';
    wCtx.drawImage(whiteCliffMaskCanvas, 0, 0);
    wCtx.restore();

    if (paperPattern) {
      wCtx.save();
      wCtx.globalCompositeOperation = 'source-atop';
      wCtx.globalAlpha = 0.28;
      wCtx.fillStyle = paperPattern;
      wCtx.fillRect(600, 40, 430, 540);
      wCtx.restore();
    }

    // 5. Multiply onto `shadowCacheCanvas` so `bg_cliff.jpg`'s real vertical cliff cracks & brush washes shine through!
    sCtx.save();
    sCtx.globalCompositeOperation = 'multiply';
    sCtx.drawImage(wallShadowWorkCanvas, 0, 0);
    sCtx.restore();
  }

  function updateShadowCache() {
    const sig = [
      state.levelId,
      renderDpr.toFixed(2),
      evalResult.sunAngleDeg.toFixed(2),
      (evalResult.mechLift ?? 0).toFixed(3),
      state.lanternState,
      (evalResult.slideT ?? 0).toFixed(3),
    ].join('|');

    if (sig === shadowCacheSig && shadowCacheCanvas) return;
    shadowCacheSig = sig;

    const dpr = renderDpr;
    const targetW = Math.round(SPRING_PANEL_W * dpr);
    const targetH = Math.round(SPRING_PANEL_H * dpr);
    if (!shadowCacheCanvas) shadowCacheCanvas = createOffscreen(targetW, targetH);
    else if (shadowCacheCanvas.width !== targetW || shadowCacheCanvas.height !== targetH) {
      shadowCacheCanvas.width = targetW;
      shadowCacheCanvas.height = targetH;
    }

    const sCtx = shadowCacheCanvas.getContext('2d');
    sCtx.save();
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sCtx.clearRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);

    for (const sh of evalResult.shadows) {
      const len = Math.hypot(sh.end.x - sh.start.x, sh.end.y - sh.start.y);
      if (len < 12) continue;

      if (sh.isCinnabar) {
        renderWhiteCliffCinnabarPineShadow(sCtx, sh);
      } else {
        const pineAsset =
          sh.id === 'far_pine'
            ? art.rightPine || art.leftPine
            : sh.id === 'pillar_pine'
            ? art.fgPine || art.leftPine
            : art.leftPine || art.rightPine;
        const seed = sh.id === 'far_pine' ? 3.4 : sh.id === 'pillar_pine' ? 2.3 : 1.7;
        renderAuthenticWetInkPineShadow(sCtx, sh, pineAsset, { seed, coreAlpha: 0.54 });
      }
    }

    if (paperPattern) {
      sCtx.save();
      sCtx.globalCompositeOperation = 'source-atop';
      sCtx.globalAlpha = 0.22;
      sCtx.fillStyle = paperPattern;
      sCtx.fillRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
      sCtx.restore();
    }

    sCtx.restore();
  }

  function resize() {
    if (!container || !canvas) return;
    viewW = Math.max(320, container.clientWidth || window.innerWidth || SPRING_PANEL_W);
    viewH = Math.max(240, container.clientHeight || window.innerHeight || SPRING_PANEL_H);
    renderDpr = computeDpr();
    canvas.width = Math.round(viewW * renderDpr);
    canvas.height = Math.round(viewH * renderDpr);

    const aspect = SPRING_PANEL_W / SPRING_PANEL_H;
    let drawW = viewW;
    let drawH = viewW / aspect;
    if (drawH > viewH) {
      drawH = viewH;
      drawW = viewH * aspect;
    }
    viewportRect = {
      drawX: (viewW - drawW) * 0.5,
      drawY: (viewH - drawH) * 0.5,
      drawW,
      drawH,
    };
    rebuildStaticBackground();
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const u = clamp((lx - viewportRect.drawX) / Math.max(1, viewportRect.drawW), 0, 1);
    const v = clamp((ly - viewportRect.drawY) / Math.max(1, viewportRect.drawH), 0, 1);
    return { x: u * SPRING_PANEL_W, y: v * SPRING_PANEL_H, u, v };
  }

  function worldToClient(wx, wy) {
    const rect = canvas.getBoundingClientRect();
    return {
      clientX: rect.left + viewportRect.drawX + (wx / SPRING_PANEL_W) * viewportRect.drawW,
      clientY: rect.top + viewportRect.drawY + (wy / SPRING_PANEL_H) * viewportRect.drawH,
    };
  }

  function setSunAngleInternal(newDeg, fromSnap = false) {
    const cfg = getSpringLevelConfig(state.levelIdx);
    const clamped = clamp(newDeg, cfg.sunMinDeg, cfg.sunMaxDeg);
    const prevBridge =
      Boolean(evalResult.bridgeConnected) ||
      Boolean(evalResult.leftBridgeConnected) ||
      Boolean(evalResult.rightBridgeConnected) ||
      Boolean(evalResult.lowBridgeConnected);

    state.sunAngleDeg = clamped;
    sunPartedCloudsBlend = Math.min(1, sunPartedCloudsBlend + 0.14);
    evalResult = evaluateSpringState(state);

    const nowBridge =
      Boolean(evalResult.bridgeConnected) ||
      Boolean(evalResult.leftBridgeConnected) ||
      Boolean(evalResult.rightBridgeConnected) ||
      Boolean(evalResult.lowBridgeConnected);

    if ((fromSnap || !prevBridge) && nowBridge && !prevBridge) {
      state.stepCount += 1;
      audio?.playSnap();
      const sh = evalResult.shadows.find((s) => s.connected);
      if (sh) {
        spawnInkRing(sh.end.x, sh.end.y, 30, false);
        spawnInkRing((sh.start.x + sh.end.x) * 0.5, (sh.start.y + sh.end.y) * 0.5, 24, false);
      }
      if (state.levelId === '1-1') {
        emitStatus('松枝浓墨已化桥，可踏影东行入初晴亭。');
      } else if (state.levelId === '1-2') {
        if (evalResult.rightBridgeConnected) {
          emitStatus('双松墨影首尾叠合！踏长影渡右涧直抵入谷山门。');
        } else {
          emitStatus('左松墨桥已通，可登中洲石台踏启古石机括。');
        }
      } else if (state.levelId === '1-3') {
        emitStatus('崖畔低松影通低亭，可下行取朱砂宫灯。');
      }
    }
  }

  function tryInteractAtPlayer() {
    if (state.solved) return false;
    const cfg = getSpringLevelConfig(state.levelIdx);

    if (cfg.id === '1-2') {
      if (!state.mechanismActive && Math.abs(state.playerX - cfg.mechX) <= cfg.mechRadius + 10) {
        state.mechanismActive = true;
        state.stepCount += 1;
        audio?.playMechanism();
        spawnInkRing(cfg.mechX, 528, 30, false);
        spawnRockDustBurst(908, 565, 14);
        spawnRockDustBurst(1105, 540, 10);
        evalResult = evaluateSpringState(state);
        emitStatus('古石机括沉落：涧心石峰与远松齐升！再微调日轮令双松叠影。');
        return true;
      }
    }

    if (cfg.id === '1-3') {
      if (
        state.lanternState === 'in_pavilion' &&
        Math.abs(state.playerX - cfg.pavilionLanternX) <= cfg.pavilionPickupRadius + 12
      ) {
        state.lanternState = 'carried';
        state.stepCount += 1;
        lanternBloomAnim = 1.0;
        audio?.playLanternPickup();
        spawnInkRing(cfg.pavilionLanternX, 598, 36, true);
        evalResult = evaluateSpringState(state);
        emitTrail(true);
        emitStatus('取下全卷第一抹朱砂红灯！提灯返登崖中挂灯桩。');
        return true;
      }

      if (Math.abs(state.playerX - cfg.postX) <= cfg.postInteractRadius + 14) {
        if (state.lanternState === 'carried') {
          state.lanternState = 'hung_far';
          state.lanternSlideT = 0;
          state.stepCount += 1;
          audio?.playSnap();
          spawnInkRing(cfg.postX, 516, 26, true);
          evalResult = evaluateSpringState(state);
          emitStatus('朱砂灯已挂上挑竿！再点推灯竿（或按 E）近松，借近距暖光将松影投满白壁。');
          return true;
        }
        if (state.lanternState === 'hung_far') {
          state.lanternState = 'hung_close';
          state.lanternSlideT = 1;
          state.stepCount += 1;
          audio?.playLanternPickup();
          spawnInkRing(636, 485, 34, true);
          spawnInkRing(985, 296, 30, true);
          evalResult = evaluateSpringState(state);
          emitStatus('暖红水墨松影长阶投满断崖白壁！踏壁影登顶步入云关石门。');
          return true;
        }
      }
    }
    return false;
  }

  function loadLevel(idx) {
    const clampedIdx = clamp(idx | 0, 0, SPRING_LEVELS.length - 1);
    state = createSpringLevelState(clampedIdx);
    evalResult = evaluateSpringState(state);
    walkTargetX = null;
    pendingArrivalAction = null;
    walkSpeedPx = 0;
    sunPartedCloudsBlend = 0.25;
    levelTransitionTimer = 0;
    lastTrailEmitX = -999;
    for (const r of inkRings) r.active = false;
    for (const dm of stepDustPool) dm.active = false;
    for (const m of rockDustMotes) m.active = false;

    const terrain = sampleSpringTerrain(clampedIdx, evalResult, state.playerX);
    const sc = computeTravelerScale(clampedIdx, state.playerX, terrain.y);
    if (art.walkController) {
      const rawPose = art.walkController.placeAt({ x: state.playerX, y: terrain.y }, state.facing, null, sc);
      travelerPose = refineSpringTravelerPose(rawPose, {
        levelIdx: clampedIdx,
        evalResult,
        walkSpeedPx: 0,
        timeSec,
      });
    }

    rebuildStaticBackground();
    const lv = CHAPTER_META.levels[clampedIdx];
    if (typeof ctx.onLevelChange === 'function') {
      ctx.onLevelChange(
        { chapterId: 'spring', levelIdx: clampedIdx, levelId: lv.id, name: lv.name, hint: lv.hint },
        clampedIdx,
        lv
      );
    }
    emitStatus(lv.hint);
    emitTrail(true);
  }

  function stepSimulation(dtRaw) {
    const dt = clamp(dtRaw, 0.001, 0.05);
    timeSec += dt;

    if (lanternBloomAnim > 0) {
      lanternBloomAnim = Math.max(0, lanternBloomAnim - dt * 0.78);
    }

    // Smooth stone crag elevation & rising mist particles in 1-2
    if (state.mechanismActive && state.mechAnim < 1) {
      const prevAnim = state.mechAnim;
      state.mechAnim = Math.min(1, state.mechAnim + dt * 2.2);
      if (Math.floor(prevAnim * 6) !== Math.floor(state.mechAnim * 6)) {
        spawnRockDustBurst(908, lerp(590, 524, state.mechAnim), 3);
      }
      evalResult = evaluateSpringState(state);
    }

    // Smooth lantern bamboo arm slide in 1-3
    if (state.lanternState === 'hung_close' && state.lanternSlideT < 1) {
      state.lanternSlideT = Math.min(1, state.lanternSlideT + dt * 3.2);
      evalResult = evaluateSpringState(state);
    }

    // Horizontal movement via keyboard or click-to-walk
    let moveDir = 0;
    if (!state.solved) {
      const leftHeld = keysDown.has('KeyA') || keysDown.has('ArrowLeft');
      const rightHeld = keysDown.has('KeyD') || keysDown.has('ArrowRight');
      if (leftHeld && !rightHeld) {
        moveDir = -1;
        walkTargetX = null;
      } else if (rightHeld && !leftHeld) {
        moveDir = 1;
        walkTargetX = null;
      } else if (walkTargetX !== null) {
        const diff = walkTargetX - state.playerX;
        if (Math.abs(diff) <= 4.0) {
          state.playerX = clampSpringMoveX(evalResult, state.playerX, walkTargetX);
          walkTargetX = null;
          if (pendingArrivalAction) {
            pendingArrivalAction = null;
            tryInteractAtPlayer();
          }
        } else {
          moveDir = Math.sign(diff);
        }
      }
    }

    const targetSpeed = moveDir * 192;
    const accel = moveDir !== 0 ? 1150 : 1350;
    if (Math.abs(targetSpeed - walkSpeedPx) <= accel * dt) {
      walkSpeedPx = targetSpeed;
    } else {
      walkSpeedPx += Math.sign(targetSpeed - walkSpeedPx) * accel * dt;
    }

    let isActivelyMoving = false;
    if (Math.abs(walkSpeedPx) > 1.5) {
      state.facing = walkSpeedPx > 0 ? 1 : -1;
      const desiredX = state.playerX + walkSpeedPx * dt;
      const clampedX = clampSpringMoveX(evalResult, state.playerX, desiredX);
      const actualDx = clampedX - state.playerX;
      state.playerX = clampedX;

      if (Math.abs(actualDx) < 0.15 && walkTargetX !== null) {
        walkTargetX = null;
        walkSpeedPx = 0;
      } else if (Math.abs(actualDx) >= 0.08) {
        isActivelyMoving = true;
        emitTrail(false);
      }
    }

    // Update v10.1 Stance-Foot Pinned 8-Frame Hand-Painted Traveler Controller + Song Scroll Gait Refinement
    const terrainNow = sampleSpringTerrain(state.levelIdx, evalResult, state.playerX);
    const tScale = computeTravelerScale(state.levelIdx, state.playerX, terrainNow.y);
    if (art.walkController) {
      const rawPose = art.walkController.update(dt, {
        bodyPos: { x: state.playerX, y: terrainNow.y },
        scale: tScale,
        isMoving: isActivelyMoving,
        facing: state.facing,
        timeSec,
      });
      travelerPose = refineSpringTravelerPose(rawPose, {
        levelIdx: state.levelIdx,
        evalResult,
        walkSpeedPx,
        timeSec,
      });
      if (travelerPose.justStepped) {
        audio?.playFootstep(terrainNow.surface);
        const footX = travelerPose.landedFoot ? travelerPose.landedFoot.x : state.playerX;
        const footSlope = travelerPose.slopeAngle || 0;
        const fps = art.walkController.footprints;
        if (fps.length > 0) {
          fps[fps.length - 1].slope = footSlope;
        }
        const isWarmCinnabarStep =
          state.levelId === '1-3' && (state.lanternState === 'carried' || state.playerX > 622);
        if (terrainNow.surface === 'stone') {
          spawnStepMicroDust(footX, terrainNow.y, state.facing, tScale);
          spawnInkRing(footX, terrainNow.y + 0.8, 9.5, isWarmCinnabarStep, footSlope);
        } else {
          spawnInkRing(
            footX,
            terrainNow.y + 0.9,
            terrainNow.surface === 'shadow' ? 19 : 14,
            isWarmCinnabarStep,
            footSlope
          );
        }
      }
    }

    // Damped pendulum physics for low-pavilion & bamboo-pole Cinnabar Palace Lantern
    const accelDrive = clamp(-walkSpeedPx * 0.0016, -0.30, 0.30);
    const breeze = 0.032 * Math.sin(timeSec * 1.75);
    const alphaPend = -40 * (lanternPendulumTheta - breeze) - 4.4 * lanternPendulumOmega + accelDrive * 10;
    lanternPendulumOmega += alphaPend * dt;
    lanternPendulumTheta = clamp(lanternPendulumTheta + lanternPendulumOmega * dt, -0.30, 0.30);

    // Passive auto-triggers (ancient carved stone slab in 1-2, low pavilion lantern pickup in 1-3)
    if (!state.solved) {
      const cfg = getSpringLevelConfig(state.levelIdx);
      if (cfg.id === '1-2' && !state.mechanismActive && Math.abs(state.playerX - cfg.mechX) <= 22) {
        tryInteractAtPlayer();
      }
      if (
        cfg.id === '1-3' &&
        state.lanternState === 'in_pavilion' &&
        Math.abs(state.playerX - cfg.pavilionLanternX) <= 24
      ) {
        tryInteractAtPlayer();
      }
    }

    for (const r of inkRings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) r.active = false;
    }

    for (const dm of stepDustPool) {
      if (!dm.active) continue;
      dm.age += dt;
      if (dm.age >= dm.maxAge) {
        dm.active = false;
        continue;
      }
      dm.x += dm.vx * dt;
      dm.y += dm.vy * dt;
    }

    for (const m of rockDustMotes) {
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.maxAge) {
        m.active = false;
        continue;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
    }

    evalResult = evaluateSpringState(state);

    // Goal check & smooth level/chapter transition
    if (!state.solved && evalResult.isSolved) {
      state.solved = true;
      state.stepCount += 1;
      walkTargetX = null;
      walkSpeedPx = 0;
      audio?.playVictory();
      spawnInkRing(state.playerX, terrainNow.y, 38, state.levelId === '1-3');
      emitTrail(true);

      if (state.levelIdx < SPRING_LEVELS.length - 1) {
        levelTransitionTimer = 1.15;
        emitStatus(`【${CHAPTER_META.levels[state.levelIdx].name}】画境已通，展卷入下一折……`);
      } else {
        state.gateOpenAnim = 0.01;
        emitStatus('云关石门洞开，春岚散尽，步入夏夜荷塘！');
        if (!chapterCompleteFired) {
          chapterCompleteFired = true;
          if (typeof ctx.onChapterComplete === 'function') {
            ctx.onChapterComplete({
              chapterId: 'spring',
              levelsCompleted: 3,
              stepCount: state.stepCount,
            });
          }
        }
      }
    }

    if (state.solved && state.levelId === '1-3' && state.gateOpenAnim < 1) {
      state.gateOpenAnim = Math.min(1, state.gateOpenAnim + dt * 1.4);
    }

    if (levelTransitionTimer > 0) {
      levelTransitionTimer -= dt;
      if (levelTransitionTimer <= 0 && state.levelIdx < SPRING_LEVELS.length - 1) {
        loadLevel(state.levelIdx + 1);
      }
    }
  }

  function renderLevel11StreamWaterAndInkTide(g, px, py) {
    // 1. Right-edge Xuan capillary wet-ink breathing tide (`卷首宣纸毛细活墨呼吸`, v10.1 `_drawAct1InkTideBreathing`)
    const breath = 0.5 + 0.5 * Math.sin(timeSec * 1.12);
    const shiftX = Math.sin(timeSec * 0.68) * 6.5;
    g.save();
    g.globalCompositeOperation = 'multiply';
    const lobes = [
      { x: 1020, y: 195, rx: 56, ry: 26, ph: 0.2 },
      { x: 1005, y: 315, rx: 64, ry: 30, ph: 1.5 },
      { x: 1030, y: 435, rx: 58, ry: 27, ph: 2.9 },
      { x: 1075, y: 610, rx: 54, ry: 25, ph: 4.1 },
    ];
    for (const lb of lobes) {
      const wave = 0.5 + 0.5 * Math.sin(timeSec * 0.62 + lb.ph);
      const a = 0.048 + 0.042 * wave * breath;
      g.save();
      g.translate(lb.x - wave * 11 - shiftX * 0.4, lb.y);
      g.scale(lb.rx * (0.92 + 0.16 * wave), lb.ry);
      const cg = g.createRadialGradient(0.15, 0, 0.08, 0, 0, 1);
      cg.addColorStop(0, `rgba(42, 40, 36, ${a.toFixed(3)})`);
      cg.addColorStop(0.7, `rgba(54, 52, 47, ${(a * 0.52).toFixed(3)})`);
      cg.addColorStop(1, 'rgba(54, 52, 47, 0)');
      g.fillStyle = cg;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();

    // 2. Mountain Stream Mirrored Reflection & Delicate Pale-Ink Ripples (`水面淡墨微澜`)
    if (streamReflCanvas && streamWaterMaskCanvas) {
      const bx = 432;
      const by = 564;
      const bw = 436;
      const bh = 150;
      const waterlineY = 568;
      const rCtx = streamReflCanvas.getContext('2d');
      rCtx.setTransform(1, 0, 0, 1, 0, 0);
      rCtx.clearRect(0, 0, bw, bh);

      rCtx.save();
      rCtx.translate(-bx, 2 * waterlineY - by);
      rCtx.scale(1, -1);
      if (shadowCacheCanvas) {
        rCtx.globalAlpha = 0.34;
        rCtx.drawImage(shadowCacheCanvas, 0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
      }
      if (art.travelerRenderer && travelerPose && px > 410 && px < 890) {
        art.travelerRenderer.render(rCtx, {
          pose: travelerPose,
          footprints: [],
          groundY: py,
          carryingLantern: false,
          alpha: 0.38,
          timeSec,
        });
      }
      rCtx.restore();

      rCtx.save();
      rCtx.globalCompositeOperation = 'destination-in';
      rCtx.drawImage(streamWaterMaskCanvas, 0, 0);
      rCtx.restore();

      g.save();
      g.globalCompositeOperation = 'multiply';
      for (let sy = 0; sy < bh; sy += 2) {
        const depthT = sy / bh;
        const waveDx =
          Math.sin(sy * 0.28 - timeSec * 2.3) * (0.9 + 2.2 * depthT) +
          Math.sin(sy * 0.62 + timeSec * 3.2) * 0.55;
        g.globalAlpha = 0.82 + 0.14 * Math.sin(sy * 0.35 - timeSec * 2.6);
        g.drawImage(streamReflCanvas, 0, sy, bw, 2, bx + waveDx, by + sy, bw, 2);
      }
      g.restore();
    }

    // Delicate pale-ink horizontal stream water silk ripples (`水面微澜丝纹`)
    g.save();
    g.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const ry = 584 + i * 11.5 + Math.sin(timeSec * 0.95 + i * 1.6) * 2.0;
      const rx = 485 + ((i * 59) % 315) + Math.sin(timeSec * 1.3 + i * 2.1) * 14;
      const halfL = 18 + (i % 4) * 9;
      const wa = 0.13 + 0.05 * Math.sin(timeSec * 1.8 + i * 1.2);
      g.strokeStyle = `rgba(74, 78, 74, ${wa.toFixed(3)})`;
      g.lineWidth = 0.95;
      g.beginPath();
      g.moveTo(rx - halfL, ry);
      g.lineTo(rx + halfL, ry);
      g.stroke();
    }
    g.restore();
  }

  function renderPostRainAtmosphereAndSunlight(g) {
    // 1. Level 1-3 Pre-Lantern Cool Northern Song Celadon-Grey Wet-Ink Wash (`取灯前清冷北宋淡青湿墨`)
    if (state.levelId === '1-3') {
      const hasWarmLight = state.lanternState !== 'in_pavilion';
      const coolStrength = hasWarmLight ? clamp(0.18 - (1 - lanternBloomAnim) * 0.12, 0.04, 0.18) : 0.62;
      if (coolStrength > 0.02) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        const cR = Math.round(255 - 21 * coolStrength);
        const cG = Math.round(255 - 14 * coolStrength);
        const cB = Math.round(255 - 10 * coolStrength);
        g.fillStyle = `rgb(${cR}, ${cG}, ${cB})`;
        g.fillRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
        g.restore();
      }
    }

    // 2. Poetic "Parting Clouds for Morning Sunlight" (`拨云见日斜照微光`) synchronized with Sun Wheel angle
    const cfg = getSpringLevelConfig(state.levelIdx);
    const orb = evalResult.orb;
    const rad = (evalResult.sunAngleDeg * Math.PI) / 180;
    const rayAngle = Math.atan2(Math.sin(rad), -Math.cos(rad));
    const sweetProximity = cfg.sweetAngles.reduce(
      (best, sw) => Math.max(best, 1 - clamp(Math.abs(evalResult.sunAngleDeg - sw) / 14, 0, 1)),
      0
    );
    const shaftAlpha = (0.10 + 0.11 * sweetProximity) * clamp(sunPartedCloudsBlend, 0.25, 1);

    g.save();
    const beamOffsets = [-68, 0, 74];
    for (let i = 0; i < beamOffsets.length; i++) {
      const bx = orb.x + beamOffsets[i];
      const by = Math.max(18, orb.y - 26);
      const len = 490;
      const halfW = i === 1 ? 58 : 42;
      g.save();
      g.translate(bx, by);
      g.rotate(rayAngle - Math.PI * 0.5);
      const lg = g.createLinearGradient(0, 0, 0, len);
      const a = shaftAlpha * (i === 1 ? 1.0 : 0.72);
      lg.addColorStop(0, 'rgba(255, 252, 242, 0)');
      lg.addColorStop(0.22, `rgba(255, 252, 241, ${a.toFixed(3)})`);
      lg.addColorStop(0.70, `rgba(253, 249, 238, ${(a * 0.54).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(253, 249, 238, 0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-halfW * 0.55, 0);
      g.lineTo(halfW * 0.55, 0);
      g.lineTo(halfW * 1.25, len);
      g.lineTo(-halfW * 1.25, len);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.restore();
  }

  function renderDynamicProps(g) {
    // 1. Slow-drifting Northern Song valley mist ribbons (`雨歇薄岚飘移`, behind traveler!)
    if (mistRibbonCanvas) {
      g.save();
      const spanW = SPRING_PANEL_W + 420;
      const ribbons =
        state.levelId === '1-1'
          ? [
              { off: 180, spd: 9.5, y: 425, w: 540, h: 98, a: 0.24 },
              { off: 760, spd: 7.2, y: 615, w: 520, h: 96, a: 0.32 },
            ]
          : state.levelId === '1-2'
          ? [
              { off: 290, spd: 8.4, y: 585, w: 460, h: 112, a: 0.54 },
              { off: 840, spd: 6.8, y: 595, w: 560, h: 118, a: 0.58 },
              { off: 520, spd: 5.5, y: 365, w: 590, h: 95, a: 0.18 },
            ]
          : [
              { off: 210, spd: 7.4, y: 618, w: 420, h: 105, a: 0.48 },
              { off: 790, spd: 6.0, y: 392, w: 480, h: 96, a: evalResult.cliffBridgeConnected ? 0.16 : 0.36 },
            ];

      for (const rb of ribbons) {
        const wx = ((((rb.off - timeSec * rb.spd) % spanW) + spanW) % spanW) - 210;
        g.globalAlpha = rb.a;
        g.drawImage(mistRibbonCanvas, wx, rb.y, rb.w, rb.h);
      }
      g.restore();
    }

    // 2. Level 1-2: Antique Song Carved Stone Seal Mechanism, Rising `fg_props.jpg` Song Rock Peak & Dual-Pine Ink Bloom
    if (state.levelId === '1-2') {
      const lift = evalResult.mechLift;
      const pressedPx = lift * 3.2;

      // Antique Song carved stone seal slab (`古朴宋画石刻印记`, embedded naturally into rock terrace, ZERO neon red bar!)
      g.save();
      g.translate(652, 527 + pressedPx);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = 'rgba(66, 62, 55, 0.52)';
      g.strokeStyle = 'rgba(34, 32, 28, 0.72)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-21, 1);
      g.lineTo(-15, -4.5);
      g.lineTo(16, -4.5);
      g.lineTo(22, 1);
      g.lineTo(15, 5.2);
      g.lineTo(-16, 5.2);
      g.closePath();
      g.fill();
      g.stroke();

      // Carved inner concentric Song stone seal grooves
      g.strokeStyle = state.mechanismActive ? 'rgba(156, 52, 36, 0.75)' : 'rgba(42, 39, 34, 0.55)';
      g.lineWidth = 1.1;
      g.strokeRect(-10, -2.2, 20, 4.4);
      g.restore();

      // Subtle mineral cinnabar stone-inlay glow after stepping on the ancient seal
      const sealPulse = 0.78 + 0.22 * Math.sin(timeSec * 2.6);
      g.save();
      const sg = g.createRadialGradient(652, 527, 2, 652, 527, state.mechanismActive ? 28 : 18);
      if (state.mechanismActive) {
        sg.addColorStop(0, `rgba(196, 68, 42, ${(0.26 * sealPulse).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(196, 68, 42, 0)');
      } else {
        sg.addColorStop(0, `rgba(176, 62, 40, ${(0.12 * sealPulse).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(176, 62, 40, 0)');
      }
      g.fillStyle = sg;
      g.beginPath();
      g.ellipse(652, 527, 28, 10, 0, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = state.mechanismActive ? 'rgba(142, 48, 34, 0.80)' : 'rgba(46, 43, 37, 0.72)';
      g.font = `12px ${CALLIGRAPHY_FONT}`;
      g.textAlign = 'center';
      g.fillText(state.mechanismActive ? '石刻已启' : '古石机括', 652, 513);
      g.restore();

      // Real hand-painted Northern Song vertical rock crag pillar (`fg_props.jpg`) rising at `x = 908`!
      const pillarTopY = lerp(582, 514, lift);
      if (art.rockPillar) {
        g.save();
        g.drawImage(art.rockPillar.treeCanvas, 908 - 78, pillarTopY - 8, 156, 246);
        g.restore();
      }
      if (art.fgPine) {
        g.save();
        g.translate(908, pillarTopY + 6);
        g.scale(-1, 1);
        g.drawImage(art.fgPine.treeCanvas, -74, -148, 182, 160);
        g.restore();
      } else if (art.leftPine) {
        g.drawImage(art.leftPine.treeCanvas, 908 - 142, pillarTopY - 146, 172, 156);
      }

      // Real hand-painted cliff-rooted Far Welcoming Pine (`pure_wet_ink_pines.jpg` right half — has its own painted rock root!)
      const farBaseY = lerp(556, 496, lift);
      if (art.rightPine) {
        g.drawImage(art.rightPine.treeCanvas, 1110 - 158, farBaseY - 134, 206, 212);
      }

      // Gorge mist veil & rising pale-ink dust motes (`淡墨尘雾粒子`) around rising rock pillar base
      if (mistRibbonCanvas) {
        g.save();
        g.globalAlpha = 0.72;
        g.drawImage(mistRibbonCanvas, 770, 625, 310, 128);
        g.restore();
      }
      g.save();
      for (const m of rockDustMotes) {
        if (!m.active) continue;
        const p = clamp(m.age / m.maxAge, 0, 1);
        const a = (1 - p) * 0.22;
        const rg = g.createRadialGradient(m.x, m.y, 1, m.x, m.y, m.r * (0.8 + p * 0.7));
        rg.addColorStop(0, `rgba(62, 58, 51, ${a.toFixed(3)})`);
        rg.addColorStop(1, 'rgba(62, 58, 51, 0)');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(m.x, m.y, m.r * (0.8 + p * 0.7), 0, Math.PI * 2);
        g.fill();
      }
      g.restore();

      // Warm Xuan wet-ink capillary bloom (`首尾叠合温润宣纸墨晕`) when dual pine shadows align at 31°
      if (evalResult.rightBridgeConnected && evalResult.overlapRange) {
        const ox = (evalResult.overlapRange.minX + evalResult.overlapRange.maxX) * 0.5;
        const oy = sampleSpringTerrain(1, evalResult, ox).y;
        const p = 0.72 + 0.28 * Math.sin(timeSec * 2.8);
        g.save();
        g.globalCompositeOperation = 'multiply';
        const og = g.createRadialGradient(ox, oy + 2, 2, ox, oy + 2, 34 * p);
        og.addColorStop(0, `rgba(44, 41, 36, ${(0.22 * p).toFixed(3)})`);
        og.addColorStop(0.65, `rgba(56, 52, 46, ${(0.11 * p).toFixed(3)})`);
        og.addColorStop(1, 'rgba(56, 52, 46, 0)');
        g.fillStyle = og;
        g.beginPath();
        g.ellipse(ox, oy + 2, 34 * p, 11 * p, 0, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = `rgba(42, 39, 34, ${(0.32 * p).toFixed(3)})`;
        g.lineWidth = 1.3;
        g.beginPath();
        g.ellipse(ox, oy + 2, 24 * p, 6.8 * p, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }

    // 3. Level 1-3: First Cinnabar Palace Lantern under real Low Pavilion eaves & Bamboo Suspension Pole
    if (state.levelId === '1-3') {
      if (state.lanternState === 'in_pavilion') {
        const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.1);
        g.save();
        g.translate(175, 599);
        g.scale(1, 0.42);
        const fg = g.createRadialGradient(0, 0, 2, 0, 0, 36);
        fg.addColorStop(0, `rgba(234, 94, 52, ${(0.36 * pulse).toFixed(3)})`);
        fg.addColorStop(0.58, `rgba(226, 84, 46, ${(0.15 * pulse).toFixed(3)})`);
        fg.addColorStop(1, 'rgba(226, 84, 46, 0)');
        g.fillStyle = fg;
        g.beginPath();
        g.arc(0, 0, 36, 0, Math.PI * 2);
        g.fill();
        g.restore();

        drawPendulumCinnabarLantern(g, 175, 566, 0.055 * Math.sin(timeSec * 1.85), {
          scale: 0.98,
          cordLen: 4.5,
          focalInk: '#221E1B',
          glowScale: 1.22 * pulse,
        });

        g.save();
        g.fillStyle = 'rgba(176, 48, 34, 0.86)';
        g.font = `600 12.5px ${CALLIGRAPHY_FONT}`;
        g.textAlign = 'center';
        g.fillText('取朱砂灯', 175, 542);
        g.restore();
      }

      // Delicate hand-brushed ink bamboo lantern post & curved sliding arm at `(576, 518)`
      g.save();
      g.strokeStyle = '#2A2520';
      g.lineCap = 'round';
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(576, 519);
      g.quadraticCurveTo(575, 488, 577, 460);
      g.stroke();

      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(547, 465);
      g.quadraticCurveTo(580, 468, 613, 473);
      g.stroke();

      if (evalResult.isHung && evalResult.lanternPos) {
        const lp = evalResult.lanternPos;
        // Soft warm cinnabar ambient wash grazing the Sheer White Cliff Wall
        const coneG = g.createRadialGradient(lp.x, lp.y + 14, 4, lp.x + 165, lp.y - 55, 360);
        coneG.addColorStop(0, 'rgba(238, 102, 52, 0.22)');
        coneG.addColorStop(0.48, 'rgba(224, 84, 44, 0.09)');
        coneG.addColorStop(1, 'rgba(224, 84, 44, 0)');
        g.fillStyle = coneG;
        g.beginPath();
        g.arc(lp.x + 115, lp.y - 25, 340, 0, Math.PI * 2);
        g.fill();

        drawPendulumCinnabarLantern(g, lp.x, lp.y, lanternPendulumTheta, {
          scale: 0.94,
          cordLen: 4.8,
          focalInk: '#221E1B',
          glowScale: 1.24,
        });

        if (state.lanternState === 'hung_far') {
          g.fillStyle = 'rgba(176, 48, 34, 0.90)';
          g.font = `600 12.5px ${CALLIGRAPHY_FONT}`;
          g.textAlign = 'center';
          g.fillText('推灯近松 →', lp.x + 16, lp.y - 11);
        }
      } else {
        g.fillStyle = 'rgba(48, 44, 38, 0.70)';
        g.font = `12px ${CALLIGRAPHY_FONT}`;
        g.textAlign = 'center';
        g.fillText('挂灯竹竿', 576, 449);
      }

      // First Cinnabar Palace Lantern pickup ink-breaking warm bloom (`朱砂破墨暖晕`)
      if (lanternBloomAnim > 0.01) {
        const ease = 1 - Math.pow(lanternBloomAnim, 1.8);
        const br = 36 + ease * 380;
        const cx = state.lanternState === 'carried' ? state.playerX : 175;
        const cy = state.lanternState === 'carried' ? 545 : 572;
        const bg = g.createRadialGradient(cx, cy, 6, cx, cy, br);
        bg.addColorStop(0, `rgba(242, 104, 54, ${(0.36 * lanternBloomAnim).toFixed(3)})`);
        bg.addColorStop(0.52, `rgba(232, 86, 44, ${(0.16 * lanternBloomAnim).toFixed(3)})`);
        bg.addColorStop(1, 'rgba(232, 86, 44, 0)');
        g.fillStyle = bg;
        g.beginPath();
        g.arc(cx, cy, br, 0, Math.PI * 2);
        g.fill();
      }

      // Cloud-Pass Stone Gate warm portal glow on completion
      if (state.gateOpenAnim > 0) {
        const pg = g.createRadialGradient(1135, 256, 4, 1135, 256, 112 * state.gateOpenAnim);
        pg.addColorStop(0, `rgba(244, 196, 128, ${(0.46 * state.gateOpenAnim).toFixed(3)})`);
        pg.addColorStop(0.55, `rgba(76, 192, 184, ${(0.24 * state.gateOpenAnim).toFixed(3)})`);
        pg.addColorStop(1, 'rgba(76, 192, 184, 0)');
        g.fillStyle = pg;
        g.beginPath();
        g.arc(1135, 256, 112 * state.gateOpenAnim, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // 4. Subtle brush-ink shore dock brackets (`岸畔残墨接引纹`)
    g.save();
    const pulse = 0.76 + 0.24 * Math.sin(timeSec * 2.4);
    const drawBracket = (x, y, dir, connected) => {
      const a = connected ? 0.12 : 0.34 * pulse;
      g.strokeStyle = `rgba(46, 43, 38, ${a.toFixed(3)})`;
      g.lineWidth = 1.6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y - 5.5);
      g.lineTo(x, y + 5.5);
      g.moveTo(x, y);
      g.lineTo(x + dir * 13, y);
      g.stroke();
    };
    if (state.levelId === '1-1') {
      drawBracket(436, 570, 1, evalResult.bridgeConnected);
      drawBracket(864, 540, -1, evalResult.bridgeConnected);
    } else if (state.levelId === '1-2') {
      drawBracket(326, 542, 1, evalResult.leftBridgeConnected);
      drawBracket(562, 528, -1, evalResult.leftBridgeConnected);
      drawBracket(742, 528, 1, evalResult.rightBridgeConnected);
      drawBracket(1098, 496, -1, evalResult.rightBridgeConnected);
    } else {
      drawBracket(252, 600, 1, evalResult.lowBridgeConnected);
      drawBracket(368, 520, -1, evalResult.lowBridgeConnected);
      drawBracket(628, 518, 1, evalResult.cliffBridgeConnected);
      drawBracket(992, 292, -1, evalResult.cliffBridgeConnected);
    }
    g.restore();
  }

  function renderSunWheel(g) {
    const cfg = getSpringLevelConfig(state.levelIdx);
    const orb = evalResult.orb;
    const isActive = hoverSun || draggingControl === 'sun';

    g.save();
    // Classical Song astrolabe dashed arc
    g.strokeStyle = isActive ? 'rgba(38, 35, 30, 0.52)' : 'rgba(52, 48, 42, 0.28)';
    g.lineWidth = 1.2;
    g.setLineDash([4.5, 4]);
    g.beginPath();
    for (let i = 0; i <= 32; i++) {
      const deg = lerp(cfg.sunMinDeg, cfg.sunMaxDeg, i / 32);
      const pt = sunAngleToOrbPos(cfg.idx, deg);
      if (i === 0) g.moveTo(pt.x, pt.y);
      else g.lineTo(pt.x, pt.y);
    }
    g.stroke();
    g.setLineDash([]);

    // Sweet-spot tick marks on arc
    for (const sweet of cfg.sweetAngles) {
      const sp = sunAngleToOrbPos(cfg.idx, sweet);
      const active = Math.abs(evalResult.sunAngleDeg - sweet) <= cfg.passToleranceDeg;
      g.strokeStyle = active ? 'rgba(186, 52, 36, 0.85)' : 'rgba(46, 43, 38, 0.52)';
      g.lineWidth = active ? 1.8 : 1.3;
      g.beginPath();
      g.moveTo(sp.x, sp.y - 4);
      g.lineTo(sp.x, sp.y - 11);
      g.stroke();
      g.fillStyle = active ? 'rgba(186, 52, 36, 0.88)' : 'rgba(46, 43, 38, 0.52)';
      g.beginPath();
      g.arc(sp.x, sp.y - 13.5, active ? 2.8 : 2.0, 0, Math.PI * 2);
      g.fill();
    }

    // Fine sunlight threads toward pine crowns (`晨晖丝缕`)
    for (const sh of evalResult.shadows) {
      if (sh.isCinnabar) continue;
      const lg = g.createLinearGradient(orb.x, orb.y, sh.casterRoot.x - 36, sh.casterRoot.y - 118);
      lg.addColorStop(0, 'rgba(255, 251, 240, 0.48)');
      lg.addColorStop(0.65, 'rgba(252, 248, 236, 0.22)');
      lg.addColorStop(1, 'rgba(252, 248, 236, 0)');
      g.strokeStyle = lg;
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(orb.x, orb.y);
      g.lineTo(sh.casterRoot.x - 38, sh.casterRoot.y - 118);
      g.stroke();
    }

    // Warm Xuan ink-halo sun orb (`温润宣纸墨晕日轮`, v10.1 segmented calligraphy brush ring)
    const pulse = 1 + 0.045 * Math.sin(timeSec * 2.2);
    const rOrb = (isActive ? 19.5 : 18.0) * pulse;
    const haloR = rOrb * 2.1;

    const hg = g.createRadialGradient(orb.x, orb.y, rOrb * 0.4, orb.x, orb.y, haloR);
    hg.addColorStop(0, 'rgba(255, 252, 243, 0.96)');
    hg.addColorStop(0.46, 'rgba(248, 241, 224, 0.62)');
    hg.addColorStop(0.76, 'rgba(66, 62, 54, 0.14)');
    hg.addColorStop(1, 'rgba(66, 62, 54, 0)');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(orb.x, orb.y, haloR, 0, Math.PI * 2);
    g.fill();

    // Segmented dry-brush sumi calligraphy circle
    const rad = (evalResult.sunAngleDeg * Math.PI) / 180;
    const rayAngle = Math.atan2(Math.sin(rad), -Math.cos(rad));
    g.save();
    g.translate(orb.x, orb.y);
    const segs = 56;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1.2) / segs) * Math.PI * 2;
      const gapDist = Math.abs(((a0 - rayAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const gapFade = smoothstep(0.10, 0.46, Math.PI - gapDist);
      const a = (isActive ? 0.74 : 0.58) * (0.35 + 0.65 * gapFade);
      g.strokeStyle = `rgba(40, 38, 34, ${a.toFixed(3)})`;
      g.lineWidth = (1.45 + 0.55 * Math.sin(a0 * 2 + 0.8)) * (0.65 + 0.35 * gapFade);
      g.beginPath();
      g.arc(0, 0, rOrb + Math.sin(a0 * 3) * 0.38, a0, a1);
      g.stroke();
    }
    g.restore();

    if (draggingControl === 'sun') {
      g.strokeStyle = 'rgba(186, 54, 38, 0.42)';
      g.lineWidth = 1.25;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.arc(orb.x, orb.y, rOrb * 1.65, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }

    g.fillStyle = 'rgba(44, 41, 36, 0.72)';
    g.font = `12px ${CALLIGRAPHY_FONT}`;
    g.textAlign = 'center';
    g.fillText(`日轮 ${Math.round(evalResult.sunAngleDeg)}°`, orb.x, orb.y + rOrb + 15);
    g.restore();
  }

  function renderTraveler(g, px, py, terrain, forceMeasureHem = false) {
    if (!art.travelerRenderer || !travelerPose) return;
    const hasLantern = state.lanternState === 'carried';
    const staff = hasLantern ? art.travelerRenderer.computeStaffGeometry(travelerPose, true) : null;

    lastTravelerLighting = computeSpringTravelerLighting({
      state,
      evalResult,
      terrain,
      px,
      py,
      scale: travelerPose.scale || 1.0,
      facing: state.facing,
      timeSec,
      lanternCenter: staff ? staff.lanternCenter : null,
    });

    if (fusedTravelerCompositor) {
      renderFrameCounter++;
      const shouldMeasure = forceMeasureHem || renderFrameCounter % 15 === 1;
      fusedTravelerCompositor.render(g, {
        renderer: art.travelerRenderer,
        pose: travelerPose,
        footprints: art.walkController ? art.walkController.footprints : [],
        groundY: py,
        carryingLantern: hasLantern,
        lighting: lastTravelerLighting,
        timeSec,
        measureHemStats: shouldMeasure,
      });
    } else {
      art.travelerRenderer.render(g, {
        pose: travelerPose,
        footprints: art.walkController ? art.walkController.footprints : [],
        groundY: py,
        carryingLantern: hasLantern,
        lanternGlowScale: 1.15,
        alpha: 1.0,
        timeSec,
      });
    }
  }

  function renderColophonHud(g) {
    // Classical Northern Song Handscroll Colophon (`宋画卷首题跋与钤印`)
    const cfg = getSpringLevelConfig(state.levelIdx);
    g.save();
    const titleStr = `${CHAPTER_META.title} · ${cfg.name}`;
    g.fillStyle = 'rgba(38, 42, 42, 0.88)';
    g.font = `600 19.5px ${CALLIGRAPHY_FONT}`;
    g.textAlign = 'left';
    g.fillText(titleStr, 28, 38);
    drawCinnabarSeal(
      g,
      28 + g.measureText(titleStr).width + 17,
      32,
      20,
      cfg.sealChar,
      state.solved ? 0.96 : 0.76
    );

    g.fillStyle = 'rgba(66, 68, 62, 0.76)';
    g.font = `13.2px ${CALLIGRAPHY_FONT}`;
    g.fillText(cfg.hint, 28, 61);
    g.restore();
  }

  function renderFrame(forceMeasureHem = false) {
    if (!mounted || !c2d) return;
    const tStart = typeof performance !== 'undefined' ? performance.now() : 0;
    updateShadowCache();

    c2d.save();
    c2d.setTransform(renderDpr, 0, 0, renderDpr, 0, 0);
    c2d.fillStyle = '#F3F0E5';
    c2d.fillRect(0, 0, viewW, viewH);

    c2d.translate(viewportRect.drawX, viewportRect.drawY);
    const scaleX = viewportRect.drawW / SPRING_PANEL_W;
    const scaleY = viewportRect.drawH / SPRING_PANEL_H;
    c2d.scale(scaleX, scaleY);

    const terrain = sampleSpringTerrain(state.levelIdx, evalResult, state.playerX);

    // 1. Pre-rendered offscreen genuine v10.1 Song handscroll static background composition
    if (staticBgCanvas) {
      c2d.drawImage(staticBgCanvas, 0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
    }

    // 2. Level 1-1 breathing wet-ink tide & mirrored stream water ripples
    if (state.levelId === '1-1') {
      renderLevel11StreamWaterAndInkTide(c2d, state.playerX, terrain.y);
    }

    // 3. Cached real wet-ink pine / White-Cliff Cinnabar pine shadow bridges
    if (shadowCacheCanvas) {
      c2d.drawImage(shadowCacheCanvas, 0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
    }

    // 4. Post-rain cool celadon ink atmosphere & parting-clouds morning sun shafts
    renderPostRainAtmosphereAndSunlight(c2d);

    // 5. Mid-ground valley mist, Song stone seal mechanism, rising rock peak & Cinnabar Palace Lantern
    renderDynamicProps(c2d);

    // 6. Fused Song-Ink Traveler (`#32383a` pine-soot dark floor + 1.5px Xuan bleed edge + slope contact shadow + real-time `source-atop` light/mist dyeing)
    renderTraveler(c2d, state.playerX, terrain.y, terrain, forceMeasureHem);

    // 7. True Sandwich Foreground Occlusion Layer (foreground shore reeds, overhanging pine boughs, drifting wet-ink mountain mist, stone dust/ripples & drizzle ABOVE traveler!)
    lastFgStats = renderSpringForegroundSandwich(c2d, {
      fg: art.foreground,
      art,
      state,
      evalResult,
      px: state.playerX,
      py: terrain.y,
      timeSec,
      drizzlePool,
      bambooLeaves,
      inkRings,
      stepDustPool,
    });

    // 8. Warm Xuan ink-halo Sun Wheel & Northern Song Handscroll Colophon
    renderSunWheel(c2d);
    renderColophonHud(c2d);

    // 9. Full-Screen Unified Cold-Pressed Raw Xuan Mulberry Fiber Layer (`multiply`, alpha = 0.14 over background + bridges + traveler + foreground mist!)
    if (coldPressedXuanTile) {
      if (!coldPressedXuanPattern) {
        coldPressedXuanPattern = c2d.createPattern(coldPressedXuanTile, 'repeat');
      }
      if (coldPressedXuanPattern) {
        c2d.save();
        c2d.globalCompositeOperation = 'multiply';
        c2d.globalAlpha = UNIFIED_XUAN_MULTIPLY_ALPHA;
        c2d.fillStyle = coldPressedXuanPattern;
        c2d.fillRect(0, 0, SPRING_PANEL_W, SPRING_PANEL_H);
        c2d.restore();
      }
    }

    c2d.restore();
    if (tStart > 0) {
      const elapsed = Math.max(0.05, performance.now() - tStart);
      lastRenderCpuMs = lerp(lastRenderCpuMs, elapsed, 0.2);
    }
  }

  function onRaf(ts) {
    if (!mounted) return;
    if (pausedByVisibility) {
      rafId = 0;
      return;
    }
    const dt = lastFrameTs > 0 ? (ts - lastFrameTs) / 1000 : 1 / 60;
    lastFrameTs = ts;
    if (dt > 0.002 && dt < 0.25) {
      fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.12);
    }
    stepSimulation(dt);
    renderFrame();
    rafId = window.requestAnimationFrame(onRaf);
  }

  // Input Event Handlers
  function onPointerDown(e) {
    if (!mounted || !canvas) return;
    audio?.ensureContext();
    const wp = clientToWorld(e.clientX, e.clientY);
    const orb = evalResult.orb;

    // 1. Check Sun Wheel grab
    if (Math.hypot(wp.x - orb.x, wp.y - orb.y) <= 46 || wp.y <= 172) {
      draggingControl = 'sun';
      const res = pointerToSunAngle(state.levelIdx, wp.x, { allowSnap: true });
      setSunAngleInternal(res.angleDeg, res.snappedTo !== null);
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    // 2. Check Level 1-3 hung lantern bamboo arm or post click
    if (state.levelId === '1-3') {
      if (evalResult.isHung && evalResult.lanternPos) {
        const lp = evalResult.lanternPos;
        if (Math.hypot(wp.x - lp.x, wp.y - (lp.y + 12)) <= 44) {
          draggingControl = 'lantern_slide';
          if (state.lanternState === 'hung_far') {
            state.lanternState = 'hung_close';
            state.lanternSlideT = 1;
            state.stepCount += 1;
            audio?.playLanternPickup();
            spawnInkRing(636, 485, 34, true);
            evalResult = evaluateSpringState(state);
            emitStatus('暖红水墨松影长阶投满断崖白壁！踏壁影登顶步入云关石门。');
          }
          return;
        }
      }
      if (state.lanternState === 'in_pavilion' && Math.hypot(wp.x - 175, wp.y - 575) <= 60) {
        walkTargetX = 175;
        pendingArrivalAction = 'interact';
        return;
      }
      if (Math.hypot(wp.x - 576, wp.y - 490) <= 54) {
        if (Math.abs(state.playerX - 576) <= 46) {
          tryInteractAtPlayer();
        } else {
          walkTargetX = 576;
          pendingArrivalAction = 'interact';
        }
        return;
      }
    }

    // 3. Click on 1-2 Mid-Islet Carved Stone Seal Mechanism
    if (state.levelId === '1-2' && Math.hypot(wp.x - 652, wp.y - 526) <= 48) {
      walkTargetX = 652;
      pendingArrivalAction = 'interact';
      return;
    }

    // 4. Click anywhere else -> smooth horizontal walk target
    walkTargetX = clamp(wp.x, 76, 1260);
    pendingArrivalAction = 'interact';
  }

  function onPointerMove(e) {
    if (!mounted || !canvas) return;
    const wp = clientToWorld(e.clientX, e.clientY);
    const orb = evalResult.orb;
    hoverSun = Math.hypot(wp.x - orb.x, wp.y - orb.y) <= 46 || wp.y <= 165;

    if (draggingControl === 'sun') {
      const res = pointerToSunAngle(state.levelIdx, wp.x, { allowSnap: true });
      setSunAngleInternal(res.angleDeg, res.snappedTo !== null);
    } else if (draggingControl === 'lantern_slide' && state.levelId === '1-3' && evalResult.isHung) {
      const t = clamp((wp.x - 552) / (606 - 552), 0, 1);
      state.lanternSlideT = t;
      state.lanternState = t >= 0.85 ? 'hung_close' : 'hung_far';
      evalResult = evaluateSpringState(state);
    }
    hoverInteract = hoverSun;
    canvas.style.cursor = draggingControl ? 'grabbing' : hoverInteract ? 'grab' : 'pointer';
  }

  function onPointerUp() {
    draggingControl = null;
  }

  function onKeyDown(e) {
    if (!mounted) return;
    audio?.ensureContext();
    keysDown.add(e.code);
    if (e.code === 'KeyQ' || e.code === 'BracketLeft') {
      setSunAngleInternal(state.sunAngleDeg + 3, true);
    } else if (e.code === 'KeyR') {
      loadLevel(state.levelIdx);
    } else if (e.code === 'KeyE' || e.code === 'Space') {
      if (!tryInteractAtPlayer()) {
        setSunAngleInternal(state.sunAngleDeg - 3, true);
      }
    }
  }

  function onKeyUp(e) {
    keysDown.delete(e.code);
  }

  function onWindowBlur() {
    keysDown.clear();
    draggingControl = null;
  }

  function setVisibilityPaused(paused) {
    pausedByVisibility = Boolean(paused);
    if (!pausedByVisibility && mounted && !rafId) {
      lastFrameTs = 0;
      rafId = window.requestAnimationFrame(onRaf);
    }
  }

  function onContentVisibilityChange(e) {
    setVisibilityPaused(Boolean(e.skipped));
  }

  let resizeObserver = null;
  let intersectionObserver = null;

  return {
    async mount(startLevelIdx = 0) {
      if (mounted) this.unmount();
      if (!container) throw new Error('springChapter.mount requires ctx.container');
      mounted = true;
      chapterCompleteFired = false;

      audio = new ChapterInkAudio(assetBase);

      canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${CHAPTER_META.title} · ${CHAPTER_META.subtitle}`);
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';
      c2d = canvas.getContext('2d');

      container.innerHTML = '';
      container.style.background = '#F3F0E5';
      container.appendChild(canvas);

      // Load 100% genuine v10.1 Northern Song hand-painted ink assets via `${ctx.assetBase}/ink/...`
      const assetManifest = [
        ['act1_prologue.jpg', 'ink/act1_prologue.jpg'],
        ['act2_foothills.jpg', 'ink/act2_foothills.jpg'],
        ['bg_cliff.jpg', 'ink/bg_cliff.jpg'],
        ['seam_1_2.jpg', 'ink/seam_1_2.jpg'],
        ['seam_2_3.jpg', 'ink/seam_2_3.jpg'],
        ['seam_3_4.jpg', 'ink/seam_3_4.jpg'],
        ['pure_wet_ink_pines.jpg', 'ink/pure_wet_ink_pines.jpg'],
        ['fg_props.jpg', 'ink/fg_props.jpg'],
        ['ch2_ferry_occluder.jpg', 'ink/ch2_ferry_occluder.jpg'],
        ['traveler_walk8_emptyhand.jpg', 'ink/traveler_walk8_emptyhand.jpg'],
        ['traveler_walk8_lantern.jpg', 'ink/traveler_walk8_lantern.jpg'],
      ];

      const loadedImgs = await Promise.all(
        assetManifest.map(([, rel]) => loadImageSafe(resolveChapterAssetUrl(assetBase, rel)))
      );
      if (!mounted) return;

      const byName = {};
      art.inkAssetsLoaded = {};
      assetManifest.forEach(([name], idx) => {
        byName[name] = loadedImgs[idx];
        art.inkAssetsLoaded[name] = Boolean(
          loadedImgs[idx] && (loadedImgs[idx].naturalWidth || loadedImgs[idx].width) > 0
        );
      });
      art.allInkAssetsReady = Object.values(art.inkAssetsLoaded).every(Boolean);

      // Harmonize all hand-painted scroll panels & seam strips to unified warm Xuan `#F3F0E5`
      art.act1Harmonized = harmonizeToWarmXuan(byName['act1_prologue.jpg']);
      art.act2Harmonized = harmonizeToWarmXuan(byName['act2_foothills.jpg']);
      art.bgCliffHarmonized = harmonizeToWarmXuan(byName['bg_cliff.jpg']);
      art.seam12Harmonized = harmonizeToWarmXuan(byName['seam_1_2.jpg']);
      art.seam23Harmonized = harmonizeToWarmXuan(byName['seam_2_3.jpg']);
      art.seam34Harmonized = harmonizeToWarmXuan(byName['seam_3_4.jpg']);
      art.paperFiber = extractXuanPaperFiber(art.act2Harmonized || art.act1Harmonized);
      paperPattern = null;

      // Extract genuine wet-ink ancient pines (`pure_wet_ink_pines.jpg` & `fg_props.jpg`)
      const pinesImg = byName['pure_wet_ink_pines.jpg'];
      if (pinesImg) {
        art.leftPine = extractSongArtworkCutout(pinesImg, {
          x0: 18,
          y0: 106,
          x1: 636,
          y1: 686,
          whiteCutoff: 244,
          paperRef: 251,
          solidInterior: false,
          inkColor: [42, 39, 35],
          rootSide: 'right',
        });
        art.rightPine = extractSongArtworkCutout(pinesImg, {
          x0: 668,
          y0: 88,
          x1: 1314,
          y1: 696,
          whiteCutoff: 244,
          paperRef: 251,
          solidInterior: false,
          featherBottomPx: 28,
          inkColor: [38, 36, 32],
          rootSide: 'right',
        });
      }

      // Extract genuine Northern Song vertical rock crag pillar & foreground pine (`fg_props.jpg`)
      const fgPropsImg = byName['fg_props.jpg'];
      if (fgPropsImg) {
        art.fgPine = extractSongArtworkCutout(fgPropsImg, {
          x0: 34,
          y0: 110,
          x1: 666,
          y1: 668,
          whiteCutoff: 244,
          paperRef: 251,
          solidInterior: false,
          inkColor: [40, 38, 34],
          rootSide: 'left',
        });
        art.rockPillar = extractSongArtworkCutout(fgPropsImg, {
          x0: 748,
          y0: 96,
          x1: 1242,
          y1: 688,
          whiteCutoff: 244,
          paperRef: 251,
          solidInterior: true,
          backingRgb: [233, 229, 217],
          featherBottomPx: 54,
        });
      }

      // Extract genuine hand-painted Song four-pillar pavilions (`bg_cliff.jpg`) & Stone Arch Gate (`ch2_ferry_occluder.jpg`)
      if (art.bgCliffHarmonized) {
        art.lowPavilion = extractSongArtworkCutout(art.bgCliffHarmonized, {
          x0: 464,
          y0: 452,
          x1: 558,
          y1: 534,
          whiteCutoff: 233,
          paperRef: 242,
          solidInterior: false,
          edgeGuardPx: 4,
        });
        art.highPavilion = extractSongArtworkCutout(art.bgCliffHarmonized, {
          x0: 572,
          y0: 234,
          x1: 648,
          y1: 300,
          whiteCutoff: 233,
          paperRef: 242,
          solidInterior: false,
          edgeGuardPx: 4,
        });
      }
      const ferryOccImg = byName['ch2_ferry_occluder.jpg'];
      if (ferryOccImg) {
        art.stoneGate = extractSongArtworkCutout(ferryOccImg, {
          x0: 650,
          y0: 182,
          x1: 1184,
          y1: 642,
          whiteCutoff: 243.5,
          paperRef: 251,
          solidInterior: true,
          keepLargeHolesPx: 260,
          backingRgb: [231, 227, 215],
          featherBottomPx: 24,
        });
      }

      // Calibrate dual 8-frame hand-painted water-ink traveler sheets & bake Song pine-soot `#32383a` tones + 1.5px Xuan capillary feathered edges
      const walkEmptyImg = byName['traveler_walk8_emptyhand.jpg'];
      const walkLanternImg = byName['traveler_walk8_lantern.jpg'];
      art.travelerRenderer = new InkTraveler2DRenderer(undefined, art.paperFiber, walkLanternImg, walkEmptyImg);
      const calibrated = art.travelerRenderer.calibrated;
      if (calibrated && !calibrated.__springSongInkBaked) {
        art.fusionBakeAudit = bakeSongInkTravelerFrames(calibrated, [
          art.act1Harmonized,
          art.act2Harmonized,
          art.bgCliffHarmonized,
        ]);
        calibrated.__springSongInkBaked = art.fusionBakeAudit;
      } else if (calibrated && calibrated.__springSongInkBaked) {
        art.fusionBakeAudit = calibrated.__springSongInkBaked;
      }
      art.travelerAudit = auditCalibratedTravelerFrames(calibrated);
      fusedTravelerCompositor = new SpringFusedTravelerCompositor();

      art.walkController = new TravelerWalk8Controller({
        baseSpeedPx: 94,
        cycleDurationSec: 0.56,
        accelSec: 0.14,
        decelSec: 0.15,
      });

      // Build authentic foreground sandwich occluders (shore reeds, overhanging pine boughs, wet-ink mist) & unified Cold-Pressed Xuan fiber tile
      art.foreground = buildSpringForegroundAssets({
        pinesImg,
        fgPropsImg,
        act1Harmonized: art.act1Harmonized,
        act2Harmonized: art.act2Harmonized,
        bgCliffHarmonized: art.bgCliffHarmonized,
      });
      coldPressedXuanTile = createColdPressedXuanMultiplyTile(art.paperFiber);
      coldPressedXuanPattern = null;

      mistRibbonCanvas = createSoftMistRibbonCanvas();
      whiteCliffMaskCanvas = createWhiteCliffReceiverMask();
      initStreamReflectionBuffers();

      resize();
      loadLevel(startLevelIdx);

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onWindowBlur);
      window.addEventListener('resize', resize);
      container.addEventListener('contentvisibilityautostatechange', onContentVisibilityChange);

      // Progressive fallback per Modern Web Guidance (`efficient-background-processing`)
      if (
        typeof document !== 'undefined' &&
        !('contentVisibility' in document.documentElement.style) &&
        typeof IntersectionObserver === 'function'
      ) {
        intersectionObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              setVisibilityPaused(!entry.isIntersecting);
            }
          },
          { rootMargin: '200px' }
        );
        intersectionObserver.observe(container);
      }

      if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(() => resize());
        resizeObserver.observe(container);
      }

      renderFrame();
      lastFrameTs = 0;
      rafId = window.requestAnimationFrame(onRaf);
    },

    unmount() {
      mounted = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (intersectionObserver) {
        intersectionObserver.disconnect();
        intersectionObserver = null;
      }
      if (canvas) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
      }
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', resize);
      if (container) {
        container.removeEventListener('contentvisibilityautostatechange', onContentVisibilityChange);
        container.innerHTML = '';
      }
      keysDown.clear();
      draggingControl = null;
      staticBgCanvas = null;
      shadowCacheCanvas = null;
      boughCoreCanvas = null;
      boughClipCanvas = null;
      wallShadowWorkCanvas = null;
      whiteCliffMaskCanvas = null;
      streamReflCanvas = null;
      streamWaterMaskCanvas = null;
      mistRibbonCanvas = null;
      paperPattern = null;
      coldPressedXuanTile = null;
      coldPressedXuanPattern = null;
      fusedTravelerCompositor = null;
      art.foreground = null;
      canvas = null;
      c2d = null;
      if (audio) {
        audio.dispose();
        audio = null;
      }
    },

    jumpToLevel(levelIdx) {
      if (!mounted) return;
      chapterCompleteFired = false;
      loadLevel(levelIdx);
      renderFrame();
    },

    resetLevel() {
      if (!mounted) return;
      loadLevel(state.levelIdx);
      renderFrame();
    },

    setQuality(mode) {
      qualityMode = mode === 'fine' ? 'fine' : 'smooth';
      if (mounted) {
        resize();
        renderFrame();
      }
    },

    getDebugState() {
      const terrain = sampleSpringTerrain(state.levelIdx, evalResult, state.playerX);
      return {
        chapterId: 'spring',
        levelIdx: state.levelIdx,
        levelId: state.levelId,
        solved: state.solved,
        playerPos: { x: Number(state.playerX.toFixed(2)), y: Number(terrain.y.toFixed(2)) },
        fps: Number(fpsSmooth.toFixed(1)),
        avgFrameMs: Number(lastRenderCpuMs.toFixed(3)),
        effectiveMaxFps: Number((1000 / Math.max(0.25, lastRenderCpuMs)).toFixed(1)),
        stepCount: state.stepCount,
        quality: qualityMode,
        renderDpr,
        sunAngleDeg: evalResult.sunAngleDeg,
        mechanismActive: state.mechanismActive,
        lanternState: state.lanternState,
        bridgeConnected: Boolean(
          evalResult.bridgeConnected ||
            evalResult.rightBridgeConnected ||
            evalResult.cliffBridgeConnected
        ),
        chapterCompleteFired,
        allInkAssetsReady: art.allInkAssetsReady,
        inkAssetsLoaded: { ...art.inkAssetsLoaded },
        travelerAudit: art.travelerAudit ? { ...art.travelerAudit } : null,
        fusionAudit: {
          bake: art.fusionBakeAudit ? { ...art.fusionBakeAudit } : null,
          lighting: lastTravelerLighting ? { ...lastTravelerLighting } : null,
          hemStats: fusedTravelerCompositor ? { ...fusedTravelerCompositor.lastHemStats } : null,
          foreground: lastFgStats ? { ...lastFgStats } : null,
          unifiedXuanPaper: {
            active: Boolean(coldPressedXuanPattern),
            blendMode: 'multiply',
            alpha: UNIFIED_XUAN_MULTIPLY_ALPHA,
          },
        },
      };
    },

    /**
     * Quantitative live-canvas & offscreen-compositor fusion audit hook (`verify_spring_fusion.mjs`).
     */
    sampleFusionMetrics() {
      if (!mounted || !c2d || !canvas) return null;
      renderFrame(true);
      const terrain = sampleSpringTerrain(state.levelIdx, evalResult, state.playerX);
      const tScale = travelerPose?.scale || 1.0;
      const drawWorldX = state.playerX + (travelerPose?.stancePinWorldDX || 0);

      // Map traveler torso & lower hem from 1344x756 world coords into physical canvas device pixels
      const worldToCanvasPx = (wx, wy) => ({
        cx: Math.round(
          (viewportRect.drawX + (wx / SPRING_PANEL_W) * viewportRect.drawW) * renderDpr
        ),
        cy: Math.round(
          (viewportRect.drawY + (wy / SPRING_PANEL_H) * viewportRect.drawH) * renderDpr
        ),
      });

      const torsoPt = worldToCanvasPx(drawWorldX, terrain.y - 34 * tScale);
      const hemPt = worldToCanvasPx(drawWorldX + state.facing * 4 * tScale, terrain.y - 12 * tScale);

      const samplePatchStats = (cx, cy, halfW, halfH) => {
        const x0 = clamp(cx - halfW, 0, canvas.width - 2);
        const y0 = clamp(cy - halfH, 0, canvas.height - 2);
        const w = clamp(halfW * 2 + 1, 1, canvas.width - x0);
        const h = clamp(halfH * 2 + 1, 1, canvas.height - y0);
        const data = c2d.getImageData(x0, y0, w, h).data;
        let minLum = 255;
        let deadBlackCount = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        const lums = [];
        const n = w * h;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < minLum) minLum = lum;
          if (lum < 26) deadBlackCount++;
          sumR += r;
          sumG += g;
          sumB += b;
          lums.push(lum);
        }
        const meanR = sumR / Math.max(1, n);
        const meanG = sumG / Math.max(1, n);
        const meanB = sumB / Math.max(1, n);
        const meanLum = 0.299 * meanR + 0.587 * meanG + 0.114 * meanB;
        const variance =
          lums.reduce((acc, v) => acc + (v - meanLum) * (v - meanLum), 0) / Math.max(1, n);
        return {
          minLum: Number(minLum.toFixed(2)),
          meanR: Number(meanR.toFixed(2)),
          meanG: Number(meanG.toFixed(2)),
          meanB: Number(meanB.toFixed(2)),
          warmChroma: Number((meanR - meanB).toFixed(2)),
          lumStdDev: Number(Math.sqrt(variance).toFixed(2)),
          deadBlackCount,
        };
      };

      const skyPt = worldToCanvasPx(240, 145);
      return {
        levelId: state.levelId,
        playerPos: { x: Number(state.playerX.toFixed(2)), y: Number(terrain.y.toFixed(2)) },
        surface: terrain.surface,
        slopeAngleDeg: Number((((travelerPose?.slopeAngle || 0) * 180) / Math.PI).toFixed(2)),
        bakeAudit: art.fusionBakeAudit ? { ...art.fusionBakeAudit } : null,
        lighting: lastTravelerLighting ? { ...lastTravelerLighting } : null,
        compositedHemStats: fusedTravelerCompositor
          ? { ...fusedTravelerCompositor.lastHemStats }
          : null,
        canvasTorsoSample: samplePatchStats(torsoPt.cx, torsoPt.cy, 7, 9),
        canvasHemSample: samplePatchStats(hemPt.cx, hemPt.cy, 8, 6),
        canvasPaperGrainSample: samplePatchStats(skyPt.cx, skyPt.cy, 18, 18),
        foreground: lastFgStats ? { ...lastFgStats } : null,
        unifiedXuanPaper: {
          active: Boolean(coldPressedXuanPattern),
          blendMode: 'multiply',
          alpha: UNIFIED_XUAN_MULTIPLY_ALPHA,
          tileSize: coldPressedXuanTile ? coldPressedXuanTile.width : 0,
        },
        contactShadow: {
          active: true,
          dualLayer: true,
          slopeAngleDeg: Number((((travelerPose?.slopeAngle || 0) * 180) / Math.PI).toFixed(2)),
        },
      };
    },

    // Deterministic simulation hooks for automated headless verification
    advanceFrames(count = 1, dt = 1 / 60) {
      for (let i = 0; i < count; i++) stepSimulation(dt);
      renderFrame();
      return this.getDebugState();
    },
    worldToClient,
    setSunAngle(deg) {
      setSunAngleInternal(deg, true);
      renderFrame();
      return this.getDebugState();
    },
    walkToX(x, interactOnArrive = true) {
      walkTargetX = x;
      pendingArrivalAction = interactOnArrive ? 'interact' : null;
    },
    interact() {
      const ok = tryInteractAtPlayer();
      renderFrame();
      return ok;
    },
  };
}
