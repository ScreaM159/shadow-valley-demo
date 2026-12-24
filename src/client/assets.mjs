// Pure 2D Four-Act (`5376 x 756`) Water-Ink Scroll Asset Loader, Pixel-Aligned Seam Embedder & Pure Wet-Ink Occluder Extractor
// (`src/client/assets.mjs` — `影谷长卷` v9 Final)
//
// Guarantees:
//  1. Loads all 14 active v9 hand-painted assets (`act1_prologue.jpg`, `act2_foothills.jpg`, `bg_cliff.jpg`,
//     `ch2_night_ferry_bg.jpg`, `seam_1_2.jpg`, `seam_2_3.jpg`, `seam_3_4.jpg`, `pure_wet_ink_pines.jpg`,
//     `ch2_ferry_occluder.jpg`, `traveler_walk8_lantern.jpg`, `traveler_walk8_emptyhand.jpg`,
//     `opening_1_inkspill.jpg`, `opening_2_awakening.jpg`, `opening_3_lantern.jpg`).
//  2. Permanently excludes all retired assets.
//  3. Harmonizes paper white-point across all 4 panels & 3 inpainted seam strips to warm antique Xuan `#F3F0E5`,
//     embedding `seam_1_2.jpg` (`worldX=4032`), `seam_2_3.jpg` (`worldX=2688`), and `seam_3_4.jpg` (`worldX=1344`)
//     with C1 monotonic 1:1-boundary cosine feathering — ZERO white-cloud erasure, ZERO gray geometric bridge bars,
//     ZERO procedural fake bamboo, ZERO vertical seam lines!
//  4. Extracts halo-free soft-alpha wet-ink silhouettes via `extractInkOccluderSilhouette` (`truePineShadow2d.mjs`).

import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { SCROLL_CONFIG } from '../logic/scroll2d.mjs';
import { extractInkOccluderSilhouette } from '../logic/truePineShadow2d.mjs';

export function resolveInkAssetUrl(nameOrUrl) {
  const raw = String(nameOrUrl);
  const normalized = raw.replace(/^\.\//, '');
  const baseName = normalized.split('/').pop();
  if (typeof window !== 'undefined' && window.__INLINE_ASSETS__) {
    const table = window.__INLINE_ASSETS__;
    if (table[raw]) return table[raw];
    if (table[normalized]) return table[normalized];
    if (baseName && table[baseName]) return table[baseName];
  }
  if (raw.includes('/') || raw.startsWith('data:') || raw.startsWith('blob:')) {
    return raw;
  }
  return `./assets/ink/${raw}`;
}

function loadImage(url) {
  const resolvedUrl = resolveInkAssetUrl(url);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const isInlineDataOrBlob =
      resolvedUrl.startsWith('data:') || resolvedUrl.startsWith('blob:');
    const isFileProtocol =
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'file:';
    if (!isInlineDataOrBlob && !isFileProtocol) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ink scroll asset: ${url}`));
    img.src = resolvedUrl;
  });
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function samplePaintingInkPalette(bgRgba, bgW, bgH) {
  const lums = [];
  const x0 = clamp(Math.floor(bgW * 0.34), 0, bgW - 1);
  const x1 = clamp(Math.floor(bgW * 0.44), x0 + 1, bgW);
  const y0 = clamp(Math.floor(bgH * 0.64), 0, bgH - 1);
  const y1 = clamp(Math.floor(bgH * 0.78), y0 + 1, bgH);

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const idx = (y * bgW + x) * 4;
      const lum = 0.299 * bgRgba[idx] + 0.587 * bgRgba[idx + 1] + 0.114 * bgRgba[idx + 2];
      if (lum < 120) lums.push(lum);
    }
  }
  lums.sort((a, b) => a - b);

  const pickLum = (q, fallback) => {
    if (lums.length < 16) return fallback;
    return lums[clamp(Math.floor(lums.length * q), 0, lums.length - 1)];
  };

  const focalBase = Math.round(clamp(pickLum(0.08, 34), 32, 38));
  const darkBase = Math.round(clamp(pickLum(0.24, 46), 43, 50));
  const midBase = Math.round(clamp(pickLum(0.48, 58), 54, 63));
  const lightBase = Math.round(clamp(pickLum(0.72, 70), 66, 76));

  const toHex = (r, g, b) =>
    `#${[r, g, b].map((c) => clamp(Math.round(c), 28, 245).toString(16).padStart(2, '0')).join('')}`;

  return Object.freeze({
    focalInk: toHex(focalBase + 1, focalBase - 1, focalBase - 3),
    backLegInk: toHex(midBase - 2, midBase - 4, midBase - 7),
    cloakDark: toHex(darkBase + 1, darkBase - 1, darkBase - 4),
    cloakMid: toHex(midBase + 1, midBase - 1, midBase - 5),
    cloakLight: toHex(lightBase + 2, lightBase - 1, lightBase - 5),
    contactRgb: Object.freeze([darkBase - 6, darkBase - 8, darkBase - 10]),
  });
}

function extractXuanPaperFiberTexture(srcRgba, srcW, srcH) {
  const x0 = clamp(40, 0, srcW - 32);
  const y0 = clamp(80, 0, srcH - 32);
  const patchW = Math.min(240, srcW - x0);
  const patchH = Math.min(280, srcH - y0);

  const patchLum = new Float32Array(patchW * patchH);
  let sum = 0;
  for (let y = 0; y < patchH; y++) {
    for (let x = 0; x < patchW; x++) {
      const idx = ((y0 + y) * srcW + (x0 + x)) * 4;
      const lum = 0.299 * srcRgba[idx] + 0.587 * srcRgba[idx + 1] + 0.114 * srcRgba[idx + 2];
      patchLum[y * patchW + x] = lum;
      sum += lum;
    }
  }
  const meanLum = sum / Math.max(1, patchW * patchH);

  const fiberField = new Float32Array(patchW * patchH);
  for (let i = 0; i < patchLum.length; i++) {
    fiberField[i] = clamp((patchLum[i] - meanLum) / 14.0, -1, 1);
  }

  const tileW = patchW * 2;
  const tileH = patchH * 2;
  const tileCanvas = createCanvas(tileW, tileH);
  const tCtx = tileCanvas.getContext('2d');
  const imgData = tCtx.createImageData(tileW, tileH);
  const out = imgData.data;

  for (let ty = 0; ty < tileH; ty++) {
    const sy = ty < patchH ? ty : tileH - 1 - ty;
    for (let tx = 0; tx < tileW; tx++) {
      const sx = tx < patchW ? tx : tileW - 1 - tx;
      const dev = fiberField[sy * patchW + sx];
      const di = (ty * tileW + tx) * 4;

      if (dev >= 0) {
        out[di] = 244;
        out[di + 1] = 240;
        out[di + 2] = 229;
        out[di + 3] = Math.round(clamp(dev * 0.38, 0, 0.32) * 255);
      } else {
        out[di] = 28;
        out[di + 1] = 27;
        out[di + 2] = 25;
        out[di + 3] = Math.round(clamp(-dev * 0.32, 0, 0.26) * 255);
      }
    }
  }
  tCtx.putImageData(imgData, 0, 0);

  return {
    tileCanvas,
    fiberField,
    patchW,
    patchH,
    meanPaperLum: meanLum,
  };
}

/**
 * Harmonize cooler Xuan paper white-point (e.g. `bg_cliff.jpg` `#F6F6F1` or right end of `seam_3_4.jpg`)
 * to the unified warm Song-dynasty raw Xuan paper tone `(243.3, 240.0, 229.0)` (`#F3F0E5`) shared by Acts 1, 2 & 4,
 * preserving dark sumi ink untouched (`weight = smoothstep(140, 232, lum)`).
 */
function createPaperHarmonizedCanvas(srcImg, W, H, { fullPanel = true, rightFadeStartU = 0.56 } = {}) {
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, 0, 0, W, H);
  const imgData = ctx.getImageData(0, 0, W, H);
  const d = imgData.data;

  // Target warm Xuan paper vs cooler `#F6F6F1` ratio
  const mulR = 243.3 / 246.4;
  const mulG = 240.0 / 246.4;
  const mulB = 229.0 / 241.5;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const horizMask = fullPanel ? 1.0 : smoothstep(rightFadeStartU, 0.80, u);
      if (horizMask <= 0.002) continue;

      const i = (rowOff + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const paperWeight = smoothstep(135, 232, lum) * horizMask;
      if (paperWeight <= 0.002) continue;

      const tr = r * mulR;
      const tg = g * mulG;
      const tb = b * mulB;
      d[i] = Math.round(clamp(r + (tr - r) * paperWeight, 0, 255));
      d[i + 1] = Math.round(clamp(g + (tg - g) * paperWeight, 0, 255));
      d[i + 2] = Math.round(clamp(b + (tb - b) * paperWeight, 0, 255));
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Pixel-aligned C1 Monotonic Cosine-Feathered Seam Embedder (`embedInpaintedSeamStrip`):
 *  - Maps `[worldLeft, worldLeft + featherLeftPx]` 1:1 (`slope === 1.0`) onto `[0, featherLeftPx]` of `seamImg`
 *    while cosine-ramping `alpha: 0 -> 1` (exact pixel registration -> zero double-image ghosting!).
 *  - Maps `[worldRight - featherRightPx, worldRight]` 1:1 (`slope === 1.0`) onto `[seamW - featherRightPx, seamW]`
 *    while cosine-ramping `alpha: 1 -> 0`.
 *  - Smoothly maps the interior `[worldLeft + featherLeftPx, worldRight - featherRightPx]` (`alpha === 1.0`)
 *    via strictly monotonic C1 cubic Hermite across the inpainted mountain-stone staircase bridge!
 */
function embedInpaintedSeamStrip(
  masterCtx,
  seamSource,
  {
    worldLeft,
    worldRight,
    featherLeftPx = 150,
    featherRightPx = 150,
    height = 756,
  }
) {
  const seamW = seamSource.width || seamSource.naturalWidth || 1344;
  const seamH = seamSource.height || seamSource.naturalHeight || height;
  const seamScan = createCanvas(seamW, seamH);
  const sCtx = seamScan.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(seamSource, 0, 0, seamW, seamH);
  const seamPx = sCtx.getImageData(0, 0, seamW, seamH).data;

  const spanW = worldRight - worldLeft;
  const destImg = masterCtx.getImageData(worldLeft, 0, spanW, height);
  const dstPx = destImg.data;

  const xA = featherLeftPx;
  const xB = spanW - featherRightPx;
  const dxMid = Math.max(1, xB - xA);
  const sA = featherLeftPx;
  const sB = seamW - featherRightPx;
  const dsMid = sB - sA;

  for (let lx = 0; lx < spanW; lx++) {
    let srcX;
    let alpha;

    if (lx < xA) {
      srcX = lx;
      alpha = 0.5 * (1 - Math.cos((Math.PI * lx) / Math.max(1, featherLeftPx)));
    } else if (lx > xB) {
      const rem = spanW - lx;
      srcX = seamW - rem;
      alpha = 0.5 * (1 - Math.cos((Math.PI * rem) / Math.max(1, featherRightPx)));
    } else {
      alpha = 1.0;
      const t = (lx - xA) / dxMid;
      const h00 = 2 * t * t * t - 3 * t * t + 1;
      const h10 = t * t * t - 2 * t * t + t;
      const h01 = -2 * t * t * t + 3 * t * t;
      const h11 = t * t * t - t * t;
      // End tangents = dxMid (so d(srcX)/d(lx) === 1.000 at both lx=xA and lx=xB!)
      srcX = h00 * sA + h10 * dxMid + h01 * sB + h11 * dxMid;
    }

    if (alpha <= 0.002) continue;

    const sxClamped = clamp(srcX, 0, seamW - 1.001);
    const sx0 = Math.floor(sxClamped);
    const sx1 = Math.min(seamW - 1, sx0 + 1);
    const fx = sxClamped - sx0;
    const invFx = 1 - fx;
    const invAlpha = 1 - alpha;

    for (let y = 0; y < height; y++) {
      const si0 = (y * seamW + sx0) * 4;
      const si1 = (y * seamW + sx1) * 4;
      const sr = seamPx[si0] * invFx + seamPx[si1] * fx;
      const sg = seamPx[si0 + 1] * invFx + seamPx[si1 + 1] * fx;
      const sb = seamPx[si0 + 2] * invFx + seamPx[si1 + 2] * fx;

      const di = (y * spanW + lx) * 4;
      dstPx[di] = Math.round(dstPx[di] * invAlpha + sr * alpha);
      dstPx[di + 1] = Math.round(dstPx[di + 1] * invAlpha + sg * alpha);
      dstPx[di + 2] = Math.round(dstPx[di + 2] * invAlpha + sb * alpha);
    }
  }

  masterCtx.putImageData(destImg, worldLeft, 0);
}

/**
 * True 1:1 (`slope === 1.000`, ZERO 3.61x horizontal Hermite compression!) Seam 2->3 Embedder
 * with Song-Dynasty Mountain-Pass Mist Harmonization (`embedSeam23UnsqueezedWithPassMist`):
 *  - `seam_2_3.jpg` (`1344 x 756`) has left pixels `[0..290]` registered 1:1 to `act3Harmonized[1054..1344]`
 *    (`worldX: 2398..2688`) followed by an un-squeezed `1.000x` stone arch & curved bluestone bridge `[290..640]`
 *    whose bridge landing (`y ≈ 574`) meets `act2Img`'s ascending West bluestone stairs (`worldX: 2880..3038`, `y ≈ 572 -> 530`)
 *    head-to-toe at true 1:1 scale!
 *  - Eliminates the old `[2398..3098]` 700px Hermite squeeze (`3.61x` horizontal crush & `y=634` trench)
 *    and adds airy `#F3F0E5` mountain-pass mist through the stone arch & upper dark cliff flank.
 */
function embedSeam23UnsqueezedWithPassMist(
  masterCtx,
  seam23Source,
  {
    worldLeft = 2398,
    worldRight = 3038,
    featherLeftPx = 140,
    featherRightPx = 190,
    height = 756,
  } = {}
) {
  const seamW = seam23Source.width || seam23Source.naturalWidth || 1344;
  const seamH = seam23Source.height || seam23Source.naturalHeight || height;
  const seamScan = createCanvas(seamW, seamH);
  const sCtx = seamScan.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(seam23Source, 0, 0, seamW, seamH);
  const seamPx = sCtx.getImageData(0, 0, seamW, seamH).data;

  const spanW = worldRight - worldLeft; // 640px mapped 1:1 from `sx = 0..639` (0% horizontal squeeze!)
  const destImg = masterCtx.getImageData(worldLeft, 0, spanW, height);
  const dstPx = destImg.data;

  const mulR = 243.3 / 246.4;
  const mulG = 240.0 / 246.4;
  const mulB = 229.0 / 241.5;

  for (let lx = 0; lx < spanW; lx++) {
    const wx = worldLeft + lx;
    const sx = Math.min(seamW - 1, lx); // Strict 1.000x pixel scale!
    let alpha = 1.0;
    if (lx < featherLeftPx) {
      alpha = 0.5 * (1 - Math.cos((Math.PI * lx) / Math.max(1, featherLeftPx)));
    } else if (spanW - lx < featherRightPx) {
      const rem = spanW - lx;
      alpha = 0.5 * (1 - Math.cos((Math.PI * rem) / Math.max(1, featherRightPx)));
    }

    const leftHarmMask = 1.0 - clamp((sx - 350.0) / 350.0, 0, 1);
    const invAlpha = 1 - alpha;

    for (let y = 0; y < height; y++) {
      const si = (y * seamW + sx) * 4;
      let sr = seamPx[si];
      let sg = seamPx[si + 1];
      let sb = seamPx[si + 2];

      if (leftHarmMask > 0.002) {
        const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
        const pw = smoothstep(135, 232, lum) * leftHarmMask;
        if (pw > 0.002) {
          sr = clamp(sr + (sr * mulR - sr) * pw, 0, 255);
          sg = clamp(sg + (sg * mulG - sg) * pw, 0, 255);
          sb = clamp(sb + (sb * mulB - sb) * pw, 0, 255);
        }
      }

      const di = (y * spanW + lx) * 4;
      let rOut = dstPx[di] * invAlpha + sr * alpha;
      let gOut = dstPx[di + 1] * invAlpha + sg * alpha;
      let bOut = dstPx[di + 2] * invAlpha + sb * alpha;

      // Airy Song-dynasty mountain-pass mist opening up the stone arch portal (`wx≈2685, y≈455`)
      // and softening the heavy dark upper cliff shoulder (`wx≈2575, y≈235`)
      const dx1 = (wx - 2685.0) / 95.0;
      const dy1 = (y - 455.0) / 85.0;
      const dSq1 = dx1 * dx1 + dy1 * dy1;
      const g1 = dSq1 < 5.5 ? Math.exp(-dSq1) * 0.34 : 0;

      const dx2 = (wx - 2575.0) / 135.0;
      const dy2 = (y - 235.0) / 155.0;
      const dSq2 = dx2 * dx2 + dy2 * dy2;
      const g2 = dSq2 < 5.5 ? Math.exp(-dSq2) * 0.24 : 0;

      const mistA = clamp(g1 + g2, 0, 0.42);
      if (mistA > 0.002) {
        rOut = rOut * (1 - mistA) + 243.0 * mistA;
        gOut = gOut * (1 - mistA) + 240.0 * mistA;
        bOut = bOut * (1 - mistA) + 229.0 * mistA;
      }

      dstPx[di] = Math.round(rOut);
      dstPx[di + 1] = Math.round(gOut);
      dstPx[di + 2] = Math.round(bOut);
    }
  }

  masterCtx.putImageData(destImg, worldLeft, 0);
}
/**
 * Build the `5376 x 756` Four-Fold Seamless Master Scroll Base Canvas:
 *  - `[0..1344]`    : Act 4 (`ch2_night_ferry_bg.jpg`, Chapter 2 《灯·夜渡》)
 *  - `[1344..2688]` : Act 3 (`bg_cliff.jpg`, paper-harmonized to warm Xuan `#F3F0E5`)
 *  - `[2688..4032]` : Act 2 (`act2_foothills.jpg`)
 *  - `[4032..5376]` : Act 1 (`act1_prologue.jpg`)
 *  - Seam `3->4` (`worldX = 1344`): `seam_3_4.jpg` embedded 1:1 over `[964..2308]`
 *  - Seam `2->3` (`worldX = 2688`): `seam_2_3.jpg` embedded 1:1 (`1.000x` zero squeeze + pass mist) over `[2398..3038]`
 *  - Seam `1->2` (`worldX = 4032`): `seam_1_2.jpg` embedded 1:1 over `[3360..4704]`
 */
function buildSeamlessMasterScrollCanvas({
  act1Img,
  act2Img,
  act3Harmonized,
  act4Img,
  seam12Img,
  seam23Img,
  seam34Harmonized,
  paperFiber,
}) {
  const W = SCROLL_CONFIG.panelWidth;      // 1344
  const H = SCROLL_CONFIG.canvasHeight;    // 756
  const totalW = SCROLL_CONFIG.totalWidth; // 5376

  const master = createCanvas(totalW, H);
  const ctx = master.getContext('2d', { willReadFrequently: true });

  ctx.fillStyle = '#F3F0E5';
  ctx.fillRect(0, 0, totalW, H);

  ctx.drawImage(act4Img, 0, 0, W, H);
  ctx.drawImage(act3Harmonized, W, 0, W, H);
  ctx.drawImage(act2Img, 2 * W, 0, W, H);
  ctx.drawImage(act1Img, 3 * W, 0, W, H);

  // 1. Seam 3->4 (`worldX = 1344`, 1:1 pixel-registered across `[964..2308]` connecting Act 3 Low Pavilion cliff arch & pass to Ch.2 East Bank)
  embedInpaintedSeamStrip(ctx, seam34Harmonized, {
    worldLeft: 964,
    worldRight: 2308,
    featherLeftPx: 140,
    featherRightPx: 140,
    height: H,
  });

  // 2. Seam 2->3 (`worldX = 2688`, true 1:1 `1.000x` un-squeezed arch & bluestone bridge + airy pass mist!)
  embedSeam23UnsqueezedWithPassMist(ctx, seam23Img, {
    worldLeft: 2398,
    worldRight: 3038,
    featherLeftPx: 140,
    featherRightPx: 190,
    height: H,
  });

  // 3. Seam 1->2 (`worldX = 4032`, 1:1 pixel-registered across `[3360..4704]` single continuous gentle bluestone mountain path)
  embedInpaintedSeamStrip(ctx, seam12Img, {
    worldLeft: 3360,
    worldRight: 4704,
    featherLeftPx: 140,
    featherRightPx: 140,
    height: H,
  });

  // Unify subtle raw Xuan-paper mulberry fiber grain continuously across all 3 seam bands
  if (paperFiber && paperFiber.tileCanvas) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = ctx.createPattern(paperFiber.tileCanvas, 'repeat');
    ctx.fillRect(940, 0, 1390, H);
    ctx.fillRect(2370, 0, 750, H);
    ctx.fillRect(3340, 0, 1390, H);
    ctx.restore();
  }

  return master;
}

/**
 * Extract a sub-crop from a pure-white-background hand-painted water-ink artwork into a halo-free
 * wet-ink silhouette object (`{ inkCanvas, imageData, alphaMap, bounds, anchorRoot, tipBounds }`)
 * using `extractInkOccluderSilhouette` from `truePineShadow2d.mjs`.
 */
function extractSubRectSilhouette(
  srcImg,
  { x0, y0, x1, y1, rootSide = 'right', inkColor = [42, 39, 35], maskArchDeckCaster = false }
) {
  const w = x1 - x0;
  const h = y1 - y0;
  const crop = createCanvas(w, h);
  const ctx = crop.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, x0, y0, w, h, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h);
  if (maskArchDeckCaster) {
    const d = rgba.data;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < 522 && px < w; px++) {
        const archSkyCut = 194.0 - clamp((px - 404.0) * 0.64, 0.0, 70.0);
        if (py < archSkyCut) {
          const keep = smoothstep(archSkyCut - 8.0, archSkyCut, py) * smoothstep(512, 522, px);
          const idx = (py * w + px) * 4;
          d[idx] = Math.round(255 - (255 - d[idx]) * keep);
          d[idx + 1] = Math.round(255 - (255 - d[idx + 1]) * keep);
          d[idx + 2] = Math.round(255 - (255 - d[idx + 2]) * keep);
        }
      }
    }
  }
  return extractInkOccluderSilhouette(rgba, {
    whiteCutoff: 244,
    darkFullInkLum: 34,
    gamma: 0.85,
    inkColor,
    rootSide,
  });
}

function createValleyMistCanvas() {
  const w = 512;
  const h = 160;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const puffs = [
    { x: 0.22, y: 0.56, rx: 0.22, ry: 0.32, a: 0.34 },
    { x: 0.50, y: 0.52, rx: 0.35, ry: 0.38, a: 0.44 },
    { x: 0.76, y: 0.58, rx: 0.24, ry: 0.30, a: 0.30 },
  ];

  for (const p of puffs) {
    ctx.save();
    ctx.translate(p.x * w, p.y * h);
    ctx.scale(p.rx * w, p.ry * h);
    const grad = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    grad.addColorStop(0, `rgba(244, 240, 230, ${p.a})`);
    grad.addColorStop(0.55, `rgba(243, 239, 229, ${p.a * 0.48})`);
    grad.addColorStop(1, 'rgba(243, 239, 229, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return canvas;
}

export function createCinnabarSealCanvas(charText = '日', isGhost = false) {
  const size = 128;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-0.035);

  const half = 46;
  const cinnabar = isGhost ? 'rgba(196, 56, 43, 0.42)' : 'rgba(194, 50, 38, 0.92)';

  if (isGhost) {
    ctx.strokeStyle = cinnabar;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([10, 6, 4, 5]);
    ctx.strokeRect(-half, -half, half * 2, half * 2);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(196, 56, 43, 0.30)';
    ctx.font = '600 48px "KaiTi", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(charText, 0, 2);
  } else {
    ctx.fillStyle = cinnabar;
    ctx.beginPath();
    ctx.roundRect(-half, -half, half * 2, half * 2, 5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(246, 243, 235, 0.88)';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(-half + 6, -half + 6, (half - 6) * 2, (half - 6) * 2);

    ctx.fillStyle = 'rgba(247, 244, 236, 0.95)';
    ctx.font = '600 52px "KaiTi", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(charText, 0, 3);

    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 42; i++) {
      const sx = ((Math.sin(i * 73.1) * 0.5 + 0.5) * 2 - 1) * half;
      const sy = ((Math.cos(i * 41.7) * 0.5 + 0.5) * 2 - 1) * half;
      const sr = 0.8 + (i % 3) * 0.75;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return canvas;
}

export async function loadInkScrollAssets() {
  const [
    act1Img,
    act2Img,
    act3Img,
    act4Img,
    seam12Img,
    seam23Img,
    seam34Img,
    purePinesImg,
    ferryOccluderImg,
    walk8LanternImg,
    walk8EmptyImg,
    opening1Img,
    opening2Img,
    opening3Img,
  ] = await Promise.all([
    loadImage('act1_prologue.jpg'),
    loadImage('act2_foothills.jpg'),
    loadImage('bg_cliff.jpg'),
    loadImage('ch2_night_ferry_bg.jpg'),
    loadImage('seam_1_2.jpg'),
    loadImage('seam_2_3.jpg'),
    loadImage('seam_3_4.jpg'),
    loadImage('pure_wet_ink_pines.jpg'),
    loadImage('ch2_ferry_occluder.jpg'),
    loadImage('traveler_walk8_lantern.jpg'),
    loadImage('traveler_walk8_emptyhand.jpg'),
    loadImage('opening_1_inkspill.jpg'),
    loadImage('opening_2_awakening.jpg'),
    loadImage('opening_3_lantern.jpg'),
  ]);

  const W = SCROLL_CONFIG.panelWidth;   // 1344
  const H = SCROLL_CONFIG.canvasHeight; // 756

  const act2Scan = createCanvas(W, H);
  const act2Ctx = act2Scan.getContext('2d', { willReadFrequently: true });
  act2Ctx.drawImage(act2Img, 0, 0, W, H);
  const act2Rgba = act2Ctx.getImageData(0, 0, W, H).data;

  const act3Harmonized = createPaperHarmonizedCanvas(act3Img, W, H, { fullPanel: true });
  // v10 `seam_3_4.jpg` is already white-point harmonized 1:1 against `ch2_night_ferry_bg.jpg` (left) & `act3Harmonized` (right)
  const seam34Harmonized = createCanvas(W, H);
  seam34Harmonized.getContext('2d').drawImage(seam34Img, 0, 0, W, H);

  const act3Rgba = act3Harmonized.getContext('2d').getImageData(0, 0, W, H).data;
  const inkPalette = samplePaintingInkPalette(act3Rgba, W, H);
  const paperFiber = extractXuanPaperFiberTexture(act2Rgba, W, H);

  // 1. Pure Wet-Ink Left Leaning Pine (Act 2 Ravine Caster — 0 wooden planks!)
  const leftPineSilhouette = extractSubRectSilhouette(purePinesImg, {
    x0: 18,
    y0: 106,
    x1: 636,
    y1: 686,
    rootSide: 'right',
    inkColor: [42, 39, 35],
  });

  // 2. Pure Wet-Ink Right Welcoming Cliff Pine (Act 3 Sheer Cliff Caster — 0 wooden plank trestle!)
  const rightPineSilhouette = extractSubRectSilhouette(purePinesImg, {
    x0: 668,
    y0: 88,
    x1: 1314,
    y1: 696,
    rootSide: 'right',
    inkColor: [38, 36, 32],
  });

  // 3. Chapter 2 Miniature Ruined Stone Arch & Curved Willow (`ch2_ferry_occluder.jpg`)
  const ferryFullOccluder = extractSubRectSilhouette(ferryOccluderImg, {
    x0: 350,
    y0: 84,
    x1: 1236,
    y1: 702,
    rootSide: 'right',
    inkColor: [40, 38, 34],
    maskArchDeckCaster: false,
  });
  const ferryArchSilhouette = extractSubRectSilhouette(ferryOccluderImg, {
    x0: 350,
    y0: 84,
    x1: 1236,
    y1: 702,
    rootSide: 'right',
    inkColor: [40, 38, 34],
    maskArchDeckCaster: true,
  });

  const masterScrollBaseCanvas = buildSeamlessMasterScrollCanvas({
    act1Img,
    act2Img,
    act3Harmonized,
    act4Img,
    seam12Img,
    seam23Img,
    seam34Harmonized,
    paperFiber,
  });

  return {
    act1Img,
    act2Img,
    act3Img: act3Harmonized,
    act4Img,
    seam12Img,
    seam23Img,
    seam34Img: seam34Harmonized,
    purePinesImg,
    ferryOccluderImg,
    walk8LanternImg,
    walk8EmptyImg,
    openingFrames: [opening1Img, opening2Img, opening3Img],
    masterScrollBaseCanvas,
    bgImg: act3Harmonized,
    bgWidth: W,
    bgHeight: H,
    leftPineSilhouette,
    rightPineSilhouette,
    ferryArchSilhouette,
    occluderACanvas: leftPineSilhouette.inkCanvas,
    occluderBCanvas: rightPineSilhouette.inkCanvas,
    ferryOccluderCanvas: ferryFullOccluder.inkCanvas,
    inkPalette,
    paperFiber,
    mistCanvas: createValleyMistCanvas(),
    sealColophonCanvas: createCinnabarSealCanvas('影', false),
    sealGhostCanvas: createCinnabarSealCanvas('日', true),
    sealStampedCanvas: createCinnabarSealCanvas('日', false),
    sealCh2GhostCanvas: createCinnabarSealCanvas('灯', true),
    sealCh2StampedCanvas: createCinnabarSealCanvas('灯', false),
  };
}
