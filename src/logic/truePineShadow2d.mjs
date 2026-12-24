/**
 * truePineShadow2d.mjs
 *
 * Zero-dependency 2D Canvas & pixel silhouette shadow projection module.
 * Extracts halo-free soft-alpha wet-ink silhouettes from white-background
 * pine artwork, computes 2D affine skew/rotation shadow matrices driven by
 * upper-right to lower-left sun rays, exposes walkable organic curved bough
 * spine contours (|dy/dx| <= 0.35), and renders translucent warm sumi-e
 * multiply shadows with subtle wet-paper rain bleed.
 */

const SILHOUETTE_REF_MAP = new WeakMap();

const DEFAULT_SUMI_INK_RGB = Object.freeze([46, 42, 38]);
const MAX_ALLOWED_PEAK_ALPHA = 0.42;
const DEFAULT_WALKABLE_MAX_SLOPE = 0.35;

function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createImageDataLike(data, width, height) {
  if (typeof ImageData === 'function') {
    try {
      return new ImageData(data, width, height);
    } catch {
      // Fallback in environments where ImageData constructor is restricted.
    }
  }
  return { data, width, height };
}

function tryCreatePlatformCanvas(width, height, customFactory) {
  if (typeof customFactory === 'function') {
    return customFactory(width, height);
  }
  if (typeof OffscreenCanvas === 'function') {
    try {
      return new OffscreenCanvas(width, height);
    } catch {
      // Ignore and continue fallback chain.
    }
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

/**
 * Creates a lightweight headless RGBA pixel canvas context for Node testing
 * or server-side verification where HTMLCanvasElement is unavailable.
 */
export function createHeadlessPineCanvas(width, height, backgroundRgb = [255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  const [br, bg, bb] = backgroundRgb;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = br;
    data[i + 1] = bg;
    data[i + 2] = bb;
    data[i + 3] = 255;
  }
  const imageData = createImageDataLike(data, width, height);

  const stateStack = [];
  const ctx = {
    canvas: { width, height },
    imageData,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    filter: 'none',
    _matrix: [1, 0, 0, 1, 0, 0],
    drawCalls: [],
    save() {
      stateStack.push({
        globalCompositeOperation: this.globalCompositeOperation,
        globalAlpha: this.globalAlpha,
        filter: this.filter,
        _matrix: [...this._matrix],
      });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) {
        this.globalCompositeOperation = prev.globalCompositeOperation;
        this.globalAlpha = prev.globalAlpha;
        this.filter = prev.filter;
        this._matrix = prev._matrix;
      }
    },
    setTransform(a, b, c, d, e, f) {
      this._matrix = [a, b, c, d, e, f];
    },
    transform(a, b, c, d, e, f) {
      const [m0, m1, m2, m3, m4, m5] = this._matrix;
      this._matrix = [
        m0 * a + m2 * b,
        m1 * a + m3 * b,
        m0 * c + m2 * d,
        m1 * c + m3 * d,
        m0 * e + m2 * f + m4,
        m1 * e + m3 * f + m5,
      ];
    },
    getImageData(sx = 0, sy = 0, sw = width, sh = height) {
      if (sx === 0 && sy === 0 && sw === width && sh === height) {
        return imageData;
      }
      const sub = new Uint8ClampedArray(sw * sh * 4);
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const srcX = sx + x;
          const srcY = sy + y;
          if (srcX >= 0 && srcX < width && srcY >= 0 && srcY < height) {
            const sIdx = (srcY * width + srcX) * 4;
            const dIdx = (y * sw + x) * 4;
            sub[dIdx] = data[sIdx];
            sub[dIdx + 1] = data[sIdx + 1];
            sub[dIdx + 2] = data[sIdx + 2];
            sub[dIdx + 3] = data[sIdx + 3];
          }
        }
      }
      return createImageDataLike(sub, sw, sh);
    },
    putImageData(img, dx = 0, dy = 0) {
      if (dx === 0 && dy === 0 && img.width === width && img.height === height) {
        data.set(img.data);
        return;
      }
      for (let y = 0; y < img.height; y++) {
        for (let x = 0; x < img.width; x++) {
          const tx = dx + x;
          const ty = dy + y;
          if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
            const sIdx = (y * img.width + x) * 4;
            const dIdx = (ty * width + tx) * 4;
            data[dIdx] = img.data[sIdx];
            data[dIdx + 1] = img.data[sIdx + 1];
            data[dIdx + 2] = img.data[sIdx + 2];
            data[dIdx + 3] = img.data[sIdx + 3];
          }
        }
      }
    },
    drawImage(source, dx = 0, dy = 0) {
      const mat = [...this._matrix];
      if (dx !== 0 || dy !== 0) {
        mat[4] += mat[0] * dx + mat[2] * dy;
        mat[5] += mat[1] * dx + mat[3] * dy;
      }
      this.drawCalls.push({
        matrix: mat,
        globalAlpha: this.globalAlpha,
        globalCompositeOperation: this.globalCompositeOperation,
        filter: this.filter,
      });
      const srcImg = source?.imageData ?? (source?.data ? source : null);
      if (srcImg) {
        rasterizeAffineMultiplyPass(
          imageData,
          srcImg,
          mat,
          this.globalAlpha,
          this.globalCompositeOperation
        );
      }
    },
  };

  return ctx;
}

/**
 * Extracts a clean, halo-free soft-alpha wet-ink silhouette buffer from a
 * white-background (#FFFFFF) pine RGBA bitmap.
 *
 * @param {Uint8ClampedArray|Uint8Array|Array|Object} rgbaData
 * @param {number} [width]
 * @param {number} [height]
 * @param {Object} [options]
 */
export function extractInkOccluderSilhouette(rgbaData, width, height, options = {}) {
  let rawBuffer = rgbaData;
  let w = width;
  let h = height;
  let opts = options ?? {};

  if (
    rgbaData &&
    typeof rgbaData === 'object' &&
    !ArrayBuffer.isView(rgbaData) &&
    !Array.isArray(rgbaData) &&
    'data' in rgbaData
  ) {
    rawBuffer = rgbaData.data;
    if (typeof width === 'object' && width !== null) {
      opts = width;
      w = rgbaData.width;
      h = rgbaData.height;
    } else {
      w = width ?? rgbaData.width;
      h = height ?? rgbaData.height;
    }
  }

  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
    throw new TypeError('extractInkOccluderSilhouette requires positive integer width and height.');
  }
  if (!rawBuffer || rawBuffer.length < w * h * 4) {
    throw new TypeError('extractInkOccluderSilhouette requires an RGBA buffer of length >= width * height * 4.');
  }

  const whiteCutoff = opts.whiteCutoff ?? 246;
  const darkFullInkLum = opts.darkFullInkLum ?? 36;
  const gamma = opts.gamma ?? 0.82;
  const inkColor = opts.inkColor ?? DEFAULT_SUMI_INK_RGB;
  const alphaThreshold = opts.alphaThreshold ?? 0.08;
  const rootSide = opts.rootSide ?? 'auto';

  const pixelCount = w * h;
  const alphaMap = new Float32Array(pixelCount);
  const outRgba = new Uint8ClampedArray(pixelCount * 4);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  const denom = Math.max(1, whiteCutoff - darkFullInkLum);

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      const pIdx = rowOffset + x;
      const idx = pIdx * 4;
      const srcA = rawBuffer[idx + 3] / 255;

      if (srcA <= 0.004) {
        alphaMap[pIdx] = 0;
        continue;
      }

      // Composite against white paper first so pre-faded edges unmix without white halos.
      const invA = 1 - srcA;
      const rEff = rawBuffer[idx] * srcA + 255 * invA;
      const gEff = rawBuffer[idx + 1] * srcA + 255 * invA;
      const bEff = rawBuffer[idx + 2] * srcA + 255 * invA;

      const lum = 0.2126 * rEff + 0.7152 * gEff + 0.0722 * bEff;
      if (lum >= whiteCutoff) {
        alphaMap[pIdx] = 0;
        continue;
      }

      const norm = clamp((whiteCutoff - lum) / denom, 0, 1);
      // Smooth toe prevents crisp step artifacts right below lum=246 while power<1 preserves mid-grey needle pads.
      const softToe = smoothstep(0, 0.025, norm);
      const alpha = clamp(Math.pow(norm, gamma) * softToe, 0, 1);

      if (alpha <= 0.002) {
        alphaMap[pIdx] = 0;
        continue;
      }

      alphaMap[pIdx] = alpha;

      // Halo-free color unmixing from #FFFFFF background blended into warm sumi-e charcoal ink.
      const invAlphaPaper = 1 - alpha;
      const unmixScale = 1 / Math.max(alpha, 0.12);
      const rUnmixed = clamp((rEff - 255 * invAlphaPaper) * unmixScale, 18, 96);
      const gUnmixed = clamp((gEff - 255 * invAlphaPaper) * unmixScale, 16, 92);
      const bUnmixed = clamp((bEff - 255 * invAlphaPaper) * unmixScale, 15, 88);

      outRgba[idx] = Math.round(0.65 * inkColor[0] + 0.35 * rUnmixed);
      outRgba[idx + 1] = Math.round(0.65 * inkColor[1] + 0.35 * gUnmixed);
      outRgba[idx + 2] = Math.round(0.65 * inkColor[2] + 0.35 * bUnmixed);
      outRgba[idx + 3] = Math.round(alpha * 255);

      if (alpha >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const hasInk = maxX >= minX && maxY >= minY;
  const bounds = hasInk
    ? {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      }
    : { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };

  const { anchorRoot, tipBounds } = detectPineRootAndTip(
    alphaMap,
    w,
    h,
    bounds,
    hasInk,
    alphaThreshold,
    rootSide,
    opts.anchorRoot
  );

  const imageData = createImageDataLike(outRgba, w, h);
  let inkCanvas = tryCreatePlatformCanvas(w, h, opts.createCanvas);

  if (inkCanvas && typeof inkCanvas.getContext === 'function') {
    const c2d = inkCanvas.getContext('2d');
    if (c2d && typeof c2d.putImageData === 'function') {
      c2d.putImageData(imageData, 0, 0);
    }
    inkCanvas.imageData = imageData;
    inkCanvas.alphaMap = alphaMap;
  } else {
    inkCanvas = {
      width: w,
      height: h,
      imageData,
      alphaMap,
      isSyntheticCanvas: true,
    };
  }

  const result = {
    width: w,
    height: h,
    alphaMap,
    imageData,
    ImageData: imageData,
    inkCanvas,
    InkCanvas: inkCanvas,
    bounds,
    anchorRoot,
    tipBounds,
  };

  SILHOUETTE_REF_MAP.set(anchorRoot, result);
  SILHOUETTE_REF_MAP.set(tipBounds, result);
  SILHOUETTE_REF_MAP.set(inkCanvas, result);

  return result;
}

function detectPineRootAndTip(
  alphaMap,
  width,
  height,
  bounds,
  hasInk,
  alphaThreshold,
  rootSide,
  explicitRoot
) {
  if (!hasInk) {
    const fallbackRoot = explicitRoot
      ? { x: explicitRoot.x, y: explicitRoot.y }
      : { x: width * 0.5, y: height * 0.5 };
    const fallbackTip = {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
      width: 0,
      height: 0,
      tipX: fallbackRoot.x,
      tipY: fallbackRoot.y,
    };
    return { anchorRoot: fallbackRoot, tipBounds: fallbackTip };
  }

  const spanX = Math.max(1, bounds.width);
  const spanY = Math.max(1, bounds.height);

  let chosenSide = rootSide;
  if (chosenSide === 'auto') {
    if (bounds.maxX >= width - 3 && bounds.minX > 3) {
      chosenSide = 'right';
    } else if (bounds.minX <= 2 && bounds.maxX < width - 3) {
      chosenSide = 'left';
    } else if (spanX >= 1.15 * spanY) {
      // Compare left 15% vs right 15% lateral bands: cliff root sits lower (larger Y) or denser bark.
      const leftBandMax = bounds.minX + 0.15 * spanX;
      const rightBandMin = bounds.maxX - 0.15 * spanX;
      let leftW = 0;
      let leftY = 0;
      let rightW = 0;
      let rightY = 0;
      for (let y = bounds.minY; y <= bounds.maxY; y++) {
        for (let x = bounds.minX; x <= bounds.maxX; x++) {
          const a = alphaMap[y * width + x];
          if (a < alphaThreshold) continue;
          if (x <= leftBandMax) {
            leftW += a;
            leftY += a * y;
          }
          if (x >= rightBandMin) {
            rightW += a;
            rightY += a * y;
          }
        }
      }
      const meanLeftY = leftW > 0 ? leftY / leftW : bounds.minY;
      const meanRightY = rightW > 0 ? rightY / rightW : bounds.minY;
      chosenSide = meanRightY >= meanLeftY ? 'right' : 'left';
    } else {
      chosenSide = 'bottom';
    }
  }

  let anchorRoot;
  if (explicitRoot && Number.isFinite(explicitRoot.x) && Number.isFinite(explicitRoot.y)) {
    anchorRoot = { x: explicitRoot.x, y: explicitRoot.y };
  } else {
    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        const a = alphaMap[y * width + x];
        if (a < alphaThreshold) continue;
        const inBand =
          chosenSide === 'right'
            ? x >= bounds.maxX - 0.14 * spanX
            : chosenSide === 'left'
              ? x <= bounds.minX + 0.14 * spanX
              : y >= bounds.maxY - 0.15 * spanY;
        if (inBand) {
          const wgt = a * a;
          sumW += wgt;
          sumX += wgt * x;
          sumY += wgt * y;
        }
      }
    }
    anchorRoot =
      sumW > 0
        ? { x: sumX / sumW, y: sumY / sumW }
        : { x: (bounds.minX + bounds.maxX) * 0.5, y: bounds.maxY };
  }

  // Locate distal canopy tip pixels farthest from anchorRoot.
  let maxDistSq = 0;
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (alphaMap[y * width + x] < alphaThreshold) continue;
      const dx = x - anchorRoot.x;
      const dy = y - anchorRoot.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > maxDistSq) maxDistSq = dSq;
    }
  }

  const distCutoff = Math.sqrt(maxDistSq) * 0.82;
  const distCutoffSq = distCutoff * distCutoff;
  let tMinX = width;
  let tMinY = height;
  let tMaxX = -1;
  let tMaxY = -1;
  let tSumW = 0;
  let tSumX = 0;
  let tSumY = 0;

  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const a = alphaMap[y * width + x];
      if (a < alphaThreshold) continue;
      const dx = x - anchorRoot.x;
      const dy = y - anchorRoot.y;
      if (dx * dx + dy * dy >= distCutoffSq) {
        if (x < tMinX) tMinX = x;
        if (x > tMaxX) tMaxX = x;
        if (y < tMinY) tMinY = y;
        if (y > tMaxY) tMaxY = y;
        tSumW += a;
        tSumX += a * x;
        tSumY += a * y;
      }
    }
  }

  const tipBounds =
    tSumW > 0
      ? {
          minX: tMinX,
          minY: tMinY,
          maxX: tMaxX,
          maxY: tMaxY,
          width: tMaxX - tMinX + 1,
          height: tMaxY - tMinY + 1,
          tipX: tSumX / tSumW,
          tipY: tSumY / tSumW,
        }
      : {
          ...bounds,
          tipX: bounds.minX,
          tipY: bounds.minY,
        };

  return { anchorRoot, tipBounds };
}

/**
 * Maps sunAngleDeg smoothly to an upper-right-to-lower-left light ray unit vector
 * (ray.x < 0, ray.y > 0), supporting both sun elevation degrees in (0, 90) and
 * canvas ray degrees in (90, 180).
 */
export function computeSunRayDirection(sunAngleDeg, sweetSpotAngleDeg = 42) {
  let rawElevDeg;
  if (sweetSpotAngleDeg > 90 && sweetSpotAngleDeg < 180) {
    rawElevDeg = 180 - sunAngleDeg;
  } else {
    rawElevDeg = sunAngleDeg;
  }

  // Smoothly keep elevation inside (4 deg, 86 deg) so rays NEVER leave the upper-right -> lower-left quadrant,
  // while preserving smooth strictly monotonic motion across arbitrary sun wheel drags.
  const centered = (rawElevDeg - 45) / 41;
  const softBounded = 45 + 41 * Math.tanh(centered);
  const rad = (softBounded * Math.PI) / 180;

  return {
    x: -Math.cos(rad),
    y: Math.sin(rad),
    elevationDeg: softBounded,
  };
}

function extractSourceBoughArchProfile(silhouette, rootPoint, uHat, nHat, srcLen, sampleCount = 49) {
  const arch = new Float64Array(sampleCount);

  if (silhouette && silhouette.alphaMap && silhouette.width > 0 && silhouette.height > 0) {
    const { alphaMap, width, height } = silhouette;
    const binW = new Float64Array(sampleCount);
    const binMeanH = new Float64Array(sampleCount);
    const binMaxH = new Float64Array(sampleCount).fill(-Infinity);
    const threshold = 0.08;

    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const a = alphaMap[row + x];
        if (a < threshold) continue;
        const dx = x - rootPoint.x;
        const dy = y - rootPoint.y;
        const s = dx * uHat.x + dy * uHat.y;
        if (s < -2 || s > srcLen + 2) continue;
        const t = clamp(s / srcLen, 0, 1);
        const k = Math.min(sampleCount - 1, Math.max(0, Math.round(t * (sampleCount - 1))));
        const h = dx * nHat.x + dy * nHat.y;
        binW[k] += a;
        binMeanH[k] += a * h;
        if (h > binMaxH[k]) binMaxH[k] = h;
      }
    }

    const rawH = new Float64Array(sampleCount);
    const valid = new Uint8Array(sampleCount);
    let validBins = 0;
    for (let k = 0; k < sampleCount; k++) {
      if (binW[k] > 0 && Number.isFinite(binMaxH[k])) {
        const meanH = binMeanH[k] / binW[k];
        // Upper walkable bough spine blends bough core centroid with upper canopy envelope.
        rawH[k] = 0.58 * meanH + 0.42 * binMaxH[k];
        valid[k] = 1;
        validBins++;
      }
    }

    if (validBins >= 4) {
      // Linearly fill any sparse interior gaps.
      let lastValid = -1;
      for (let k = 0; k < sampleCount; k++) {
        if (valid[k]) {
          if (lastValid === -1) {
            for (let j = 0; j < k; j++) rawH[j] = rawH[k];
          } else if (k - lastValid > 1) {
            for (let j = lastValid + 1; j < k; j++) {
              const frac = (j - lastValid) / (k - lastValid);
              rawH[j] = rawH[lastValid] + frac * (rawH[k] - rawH[lastValid]);
            }
          }
          lastValid = k;
        }
      }
      for (let j = lastValid + 1; j < sampleCount; j++) {
        rawH[j] = rawH[lastValid];
      }

      // Smooth 2 passes with [1, 4, 6, 4, 1]/16 binomial kernel to follow organic bough bends without 1px needle spikes.
      let smoothed = rawH;
      for (let pass = 0; pass < 2; pass++) {
        const next = new Float64Array(sampleCount);
        for (let k = 0; k < sampleCount; k++) {
          const km2 = Math.max(0, k - 2);
          const km1 = Math.max(0, k - 1);
          const kp1 = Math.min(sampleCount - 1, k + 1);
          const kp2 = Math.min(sampleCount - 1, k + 2);
          next[k] =
            (smoothed[km2] + 4 * smoothed[km1] + 6 * smoothed[k] + 4 * smoothed[kp1] + smoothed[kp2]) /
            16;
        }
        smoothed = next;
      }

      const h0 = smoothed[0];
      const h1 = smoothed[sampleCount - 1];
      let maxAbs = 0;
      for (let k = 0; k < sampleCount; k++) {
        const t = k / (sampleCount - 1);
        const taper = Math.sin(Math.PI * t);
        const endWeight = smoothstep(0, 0.12, t) * smoothstep(0, 0.12, 1 - t);
        const detrended = (smoothed[k] - ((1 - t) * h0 + t * h1)) * (0.35 * taper + 0.65 * endWeight);
        arch[k] = detrended;
        if (Math.abs(detrended) > maxAbs) maxAbs = Math.abs(detrended);
      }
      arch[0] = 0;
      arch[sampleCount - 1] = 0;

      if (maxAbs > 0.75) {
        return arch;
      }
    }
  }

  // Fallback organic pine-bough curve when no bitmap silhouette is linked:
  // asymmetric gnarly trunk rise + layered canopy pad undulation in source pine space.
  const amp = Math.max(6, srcLen * 0.085);
  for (let k = 0; k < sampleCount; k++) {
    const t = k / (sampleCount - 1);
    arch[k] =
      amp *
      (0.76 * Math.sin(Math.PI * t) +
        0.22 * Math.sin(2 * Math.PI * t) +
        0.09 * Math.sin(3 * Math.PI * t));
  }
  arch[0] = 0;
  arch[sampleCount - 1] = 0;
  return arch;
}

function buildWalkableSpineSampler(projectedPoints, maxWalkableSlope = DEFAULT_WALKABLE_MAX_SLOPE) {
  const safeSlope = Math.min(1.25, Math.max(0.05, maxWalkableSlope)) - 0.004;
  const pFirst = projectedPoints[0];
  const pLast = projectedPoints[projectedPoints.length - 1];

  const xMin = Math.min(pFirst.x, pLast.x);
  const xMax = Math.max(pFirst.x, pLast.x);
  const spanX = xMax - xMin;

  if (spanX < 1e-5) {
    const midY = 0.5 * (pFirst.y + pLast.y);
    return () => midY;
  }

  // Order projected polyline points by ascending X (enforcing monotonic X on interior stations)
  // for clean single-valued resampling onto uniform X grid.
  const ordered = (pFirst.x <= pLast.x ? projectedPoints : [...projectedPoints].reverse()).map(
    (pt) => ({ x: pt.x, y: pt.y })
  );
  ordered[0].x = xMin;
  ordered[ordered.length - 1].x = xMax;
  for (let i = 1; i < ordered.length - 1; i++) {
    ordered[i].x = clamp(ordered[i].x, ordered[i - 1].x, xMax);
  }
  const yAtMin = ordered[0].y;
  const yAtMax = ordered[ordered.length - 1].y;

  const gridCount = 257;
  const dx = spanX / (gridCount - 1);
  const yGrid = new Float64Array(gridCount);

  // Resample projected organic spine onto uniform X stations.
  let segIdx = 0;
  for (let i = 0; i < gridCount; i++) {
    const x = xMin + i * dx;
    while (segIdx < ordered.length - 2 && ordered[segIdx + 1].x < x) {
      segIdx++;
    }
    const a = ordered[segIdx];
    const b = ordered[segIdx + 1];
    const segSpan = b.x - a.x;
    const t = Math.abs(segSpan) > 1e-7 ? clamp((x - a.x) / segSpan, 0, 1) : 0;
    yGrid[i] = a.y + t * (b.y - a.y);
  }
  yGrid[0] = yAtMin;
  yGrid[gridCount - 1] = yAtMax;

  // Enforce strict Lipschitz walkable slope bound |dy/dx| <= safeSlope (<= 0.35).
  const chordSlope = Math.abs(yAtMax - yAtMin) / spanX;
  if (chordSlope <= safeSlope) {
    // Project into feasible Lipschitz diamond between exact endpoints, then forward/backward clamp.
    for (let i = 1; i < gridCount - 1; i++) {
      const dLeft = i * dx;
      const dRight = (gridCount - 1 - i) * dx;
      const lo = Math.max(yAtMin - safeSlope * dLeft, yAtMax - safeSlope * dRight);
      const hi = Math.min(yAtMin + safeSlope * dLeft, yAtMax + safeSlope * dRight);
      yGrid[i] = clamp(yGrid[i], lo, hi);
    }
    const maxStep = safeSlope * dx;
    for (let i = 1; i < gridCount - 1; i++) {
      yGrid[i] = clamp(yGrid[i], yGrid[i - 1] - maxStep, yGrid[i - 1] + maxStep);
    }
    for (let i = gridCount - 2; i >= 1; i--) {
      yGrid[i] = clamp(yGrid[i], yGrid[i + 1] - maxStep, yGrid[i + 1] + maxStep);
    }
  } else {
    // Off-sweet-spot steep angle: anchor from start endpoint and strictly cap slope <= safeSlope.
    const maxStep = safeSlope * dx;
    if (pFirst.x <= pLast.x) {
      yGrid[0] = pFirst.y;
      for (let i = 1; i < gridCount; i++) {
        yGrid[i] = clamp(yGrid[i], yGrid[i - 1] - maxStep, yGrid[i - 1] + maxStep);
      }
    } else {
      yGrid[gridCount - 1] = pFirst.y;
      for (let i = gridCount - 2; i >= 0; i--) {
        yGrid[i] = clamp(yGrid[i], yGrid[i + 1] - maxStep, yGrid[i + 1] + maxStep);
      }
    }
  }

  return function sampleWalkablePineSpineY(x) {
    const clampedX = clamp(x, xMin, xMax);
    const pos = (clampedX - xMin) / dx;
    const idx = Math.min(gridCount - 2, Math.max(0, Math.floor(pos)));
    const frac = pos - idx;
    return yGrid[idx] + frac * (yGrid[idx + 1] - yGrid[idx]);
  };
}

/**
 * Computes the 2D affine projection matrix [a, b, c, d, e, f] mapping the real
 * pine silhouette from its cliff root/canopy onto the chasm/cliff under upper-right
 * to lower-left sunlight, and exposes `sampleWalkablePineSpineY(x)`.
 *
 * Returns a 6-element Array `[a, b, c, d, e, f]` enriched with `.matrix`,
 * `.affineMatrix`, `.sampleWalkablePineSpineY`, `.rayDirection`, `.projectedStartPoint`,
 * and `.projectedEndPoint` so both array-destructuring and object-destructuring work.
 */
export function computePineShadowTransform({
  rootPoint,
  canopyTipPoint,
  targetStartPoint,
  targetEndPoint,
  sunAngleDeg,
  sweetSpotAngleDeg,
  silhouette,
  sourceArchProfile = null,
  maxWalkableSlope = DEFAULT_WALKABLE_MAX_SLOPE,
} = {}) {
  if (!rootPoint || !canopyTipPoint || !targetStartPoint || !targetEndPoint) {
    throw new TypeError(
      'computePineShadowTransform requires rootPoint, canopyTipPoint, targetStartPoint, and targetEndPoint.'
    );
  }

  const resolvedTip = {
    x: canopyTipPoint.x ?? canopyTipPoint.tipX,
    y: canopyTipPoint.y ?? canopyTipPoint.tipY,
  };

  const linkedSilhouette =
    silhouette ??
    SILHOUETTE_REF_MAP.get(rootPoint) ??
    SILHOUETTE_REF_MAP.get(canopyTipPoint) ??
    null;

  const ux = resolvedTip.x - rootPoint.x;
  const uy = resolvedTip.y - rootPoint.y;
  const srcLen = Math.max(1e-3, Math.hypot(ux, uy));
  const uHat = { x: ux / srcLen, y: uy / srcLen };

  // Upward perpendicular normal in source pine canvas coordinates (nHat.y <= 0).
  let nHat = { x: -uHat.y, y: uHat.x };
  if (nHat.y > 0 || (nHat.y === 0 && nHat.x > 0)) {
    nHat = { x: -nHat.x, y: -nHat.y };
  }

  const rayNow = computeSunRayDirection(sunAngleDeg, sweetSpotAngleDeg);
  const raySweet = computeSunRayDirection(sweetSpotAngleDeg, sweetSpotAngleDeg);

  const targetDx = targetEndPoint.x - targetStartPoint.x;
  const targetDy = targetEndPoint.y - targetStartPoint.y;
  const targetSpan = Math.max(1, Math.hypot(targetDx, targetDy));

  // Overhanging 3D pine anchor depths along upper-right incoming sun rays:
  // Canopy tip overhangs farther across the chasm than the cliff-wall trunk root (dTip > dRoot > 0),
  // causing realistic parallax rotation & skew across the ravine as sunAngleDeg changes,
  // while hitting targetStartPoint -> targetEndPoint EXACTLY at sunAngleDeg === sweetSpotAngleDeg.
  const dRoot = targetSpan * 0.24;
  const dTip = targetSpan * 0.82;

  const worldRootAnchor = {
    x: targetStartPoint.x - dRoot * raySweet.x,
    y: targetStartPoint.y - dRoot * raySweet.y,
  };
  const worldCanopyAnchor = {
    x: targetEndPoint.x - dTip * raySweet.x,
    y: targetEndPoint.y - dTip * raySweet.y,
  };

  const projectedStartPoint = {
    x: worldRootAnchor.x + dRoot * rayNow.x,
    y: worldRootAnchor.y + dRoot * rayNow.y,
  };
  const projectedEndPoint = {
    x: worldCanopyAnchor.x + dTip * rayNow.x,
    y: worldCanopyAnchor.y + dTip * rayNow.y,
  };

  const spanVec = {
    x: projectedEndPoint.x - projectedStartPoint.x,
    y: projectedEndPoint.y - projectedStartPoint.y,
  };
  const spanLen = Math.max(1e-3, Math.hypot(spanVec.x, spanVec.y));
  const scaleLong = spanLen / srcLen;

  // Upward normal to projected span plus oblique sunlight ray skew.
  let upNormal = { x: -spanVec.y / spanLen, y: spanVec.x / spanLen };
  if (upNormal.y > 0 || (upNormal.y === 0 && upNormal.x > 0)) {
    upNormal = { x: -upNormal.x, y: -upNormal.y };
  }

  const thicknessScale = scaleLong * 0.62;
  const rayDeltaX = rayNow.x - raySweet.x;
  const rayDeltaY = rayNow.y - raySweet.y;
  const obliqueSkewScale = scaleLong * 0.28;

  const wU = {
    x: spanVec.x / srcLen,
    y: spanVec.y / srcLen,
  };
  const wN = {
    x: thicknessScale * upNormal.x + obliqueSkewScale * rayDeltaX + scaleLong * 0.08 * rayNow.x,
    y: thicknessScale * upNormal.y + obliqueSkewScale * rayDeltaY + scaleLong * 0.04 * rayNow.y,
  };

  const a = uHat.x * wU.x + nHat.x * wN.x;
  const b = uHat.x * wU.y + nHat.x * wN.y;
  const c = uHat.y * wU.x + nHat.y * wN.x;
  const d = uHat.y * wU.y + nHat.y * wN.y;
  const e = projectedStartPoint.x - a * rootPoint.x - c * rootPoint.y;
  const f = projectedStartPoint.y - b * rootPoint.x - d * rootPoint.y;

  // Project the pine's real curved upper-bough spine through [a, b, c, d, e, f].
  // When caller explicitly supplies `sourceArchProfile`, honor it even if `linkedSilhouette` is present so
  // path logic (`scroll2d.mjs`) and canvas renderer (`inkBridgeCanvas.mjs`) share 100% identical bough spines!
  const archProfile =
    Array.isArray(sourceArchProfile) && sourceArchProfile.length >= 4
      ? sourceArchProfile
      : extractSourceBoughArchProfile(
          linkedSilhouette,
          rootPoint,
          uHat,
          nHat,
          srcLen
        );
  const projectedSpinePoints = [];
  const count = archProfile.length;
  for (let k = 0; k < count; k++) {
    const t = k / (count - 1);
    const s = t * srcLen;
    const h = archProfile[k];
    const srcX = rootPoint.x + s * uHat.x + h * nHat.x;
    const srcY = rootPoint.y + s * uHat.y + h * nHat.y;
    projectedSpinePoints.push({
      x: a * srcX + c * srcY + e,
      y: b * srcX + d * srcY + f,
    });
  }

  const sampleWalkablePineSpineY = buildWalkableSpineSampler(
    projectedSpinePoints,
    maxWalkableSlope
  );

  const matrix = [a, b, c, d, e, f];
  const out = [a, b, c, d, e, f];
  Object.assign(out, {
    a,
    b,
    c,
    d,
    e,
    f,
    matrix,
    affineMatrix: matrix,
    rayDirection: { x: rayNow.x, y: rayNow.y },
    sunElevationDeg: rayNow.elevationDeg,
    projectedStartPoint,
    projectedEndPoint,
    worldRootAnchor,
    worldCanopyAnchor,
    isSweetSpot: Math.abs(sunAngleDeg - sweetSpotAngleDeg) <= 1e-6,
    sampleWalkablePineSpineY,
  });

  return out;
}

function normalizeMatrixInput(affineMatrix) {
  if (Array.isArray(affineMatrix) && affineMatrix.length >= 6) {
    return affineMatrix.slice(0, 6);
  }
  if (affineMatrix && typeof affineMatrix === 'object') {
    if (Array.isArray(affineMatrix.affineMatrix)) {
      return affineMatrix.affineMatrix.slice(0, 6);
    }
    if (Array.isArray(affineMatrix.matrix)) {
      return affineMatrix.matrix.slice(0, 6);
    }
    if (
      Number.isFinite(affineMatrix.a) &&
      Number.isFinite(affineMatrix.b) &&
      Number.isFinite(affineMatrix.c) &&
      Number.isFinite(affineMatrix.d) &&
      Number.isFinite(affineMatrix.e) &&
      Number.isFinite(affineMatrix.f)
    ) {
      return [
        affineMatrix.a,
        affineMatrix.b,
        affineMatrix.c,
        affineMatrix.d,
        affineMatrix.e,
        affineMatrix.f,
      ];
    }
  }
  throw new TypeError('renderProjectedPineShadow requires a 6-element 2D affine matrix [a, b, c, d, e, f].');
}

function rasterizeAffineMultiplyPass(dstImageData, srcImageData, matrix, passAlpha, compositeOp) {
  const [a, b, c, d, e, f] = matrix;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-9 || passAlpha <= 0) return;

  const srcW = srcImageData.width;
  const srcH = srcImageData.height;
  const dstW = dstImageData.width;
  const dstH = dstImageData.height;
  const srcData = srcImageData.data;
  const dstData = dstImageData.data;

  // Compute destination bounding box of transformed 4 corners of source canvas.
  const corners = [
    [0, 0],
    [srcW, 0],
    [0, srcH],
    [srcW, srcH],
  ];
  let minX = dstW;
  let minY = dstH;
  let maxX = -1;
  let maxY = -1;
  for (const [u, v] of corners) {
    const px = a * u + c * v + e;
    const py = b * u + d * v + f;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const x0 = Math.max(0, Math.floor(minX - 1));
  const y0 = Math.max(0, Math.floor(minY - 1));
  const x1 = Math.min(dstW - 1, Math.ceil(maxX + 1));
  const y1 = Math.min(dstH - 1, Math.ceil(maxY + 1));

  const invDet = 1 / det;
  const useMultiply = compositeOp === 'multiply';

  for (let y = y0; y <= y1; y++) {
    const dy = y - f;
    for (let x = x0; x <= x1; x++) {
      const dx = x - e;
      const u = (d * dx - c * dy) * invDet;
      const v = (-b * dx + a * dy) * invDet;

      if (u < 0 || v < 0 || u >= srcW - 1 || v >= srcH - 1) continue;

      const u0 = Math.floor(u);
      const v0 = Math.floor(v);
      const fu = u - u0;
      const fv = v - v0;
      const w00 = (1 - fu) * (1 - fv);
      const w10 = fu * (1 - fv);
      const w01 = (1 - fu) * fv;
      const w11 = fu * fv;

      const i00 = (v0 * srcW + u0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      const aSample =
        (srcData[i00 + 3] * w00 +
          srcData[i10 + 3] * w10 +
          srcData[i01 + 3] * w01 +
          srcData[i11 + 3] * w11) /
        255;

      if (aSample <= 0.002) continue;

      const effA = clamp(aSample * passAlpha, 0, MAX_ALLOWED_PEAK_ALPHA);
      const rSrc =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      const gSrc =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      const bSrc =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;

      const dIdx = (y * dstW + x) * 4;
      const rBg = dstData[dIdx];
      const gBg = dstData[dIdx + 1];
      const bBg = dstData[dIdx + 2];

      const rBlend = useMultiply ? (rBg * rSrc) / 255 : rSrc;
      const gBlend = useMultiply ? (gBg * gSrc) / 255 : gSrc;
      const bBlend = useMultiply ? (bBg * bSrc) / 255 : bSrc;

      dstData[dIdx] = Math.round((1 - effA) * rBg + effA * rBlend);
      dstData[dIdx + 1] = Math.round((1 - effA) * gBg + effA * gBlend);
      dstData[dIdx + 2] = Math.round((1 - effA) * bBg + effA * bBlend);
    }
  }
}

/**
 * Renders the affine-skewed pine tree pixel silhouette onto `ctx` using `multiply`
 * composite mode, translucent warm sumi-e ink (combined peak alpha <= 0.42, never pitch black),
 * plus a subtle wet-paper rain bleed pass (1.5-2.5px vertical/down-slope soft wash).
 */
export function renderProjectedPineShadow(ctx, occluderCanvas, affineMatrix, options = {}) {
  if (!ctx) {
    throw new TypeError('renderProjectedPineShadow requires a 2D canvas rendering context.');
  }

  const drawable = occluderCanvas?.inkCanvas ?? occluderCanvas;
  if (!drawable) {
    throw new TypeError('renderProjectedPineShadow requires an occluderCanvas or silhouette object.');
  }

  const [a, b, c, d, e, f] = normalizeMatrixInput(affineMatrix);

  // Strictly enforce combined peak alpha <= 0.42 across primary + wet-paper rain bleed passes.
  const targetPeakAlpha = clamp(
    options.peakAlpha ?? options.alpha ?? 0.38,
    0.05,
    MAX_ALLOWED_PEAK_ALPHA
  );
  const rainBleedPx = clamp(options.rainBleedPx ?? 2.0, 1.5, 2.5);
  const downSlopeDriftX = options.downSlopeDriftX ?? -0.35 * rainBleedPx;

  const alphaBleedMid = targetPeakAlpha * 0.16;
  const alphaBleedTail = targetPeakAlpha * 0.1;
  const bleedTransmission = (1 - alphaBleedMid) * (1 - alphaBleedTail);
  const alphaMain = clamp(1 - (1 - targetPeakAlpha) / bleedTransmission, 0.03, MAX_ALLOWED_PEAK_ALPHA);

  const combinedPeakAlpha = 1 - (1 - alphaMain) * (1 - alphaBleedMid) * (1 - alphaBleedTail);

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';

  // Pass 1: Crisp-soft primary affine-skewed pine silhouette.
  ctx.save();
  ctx.globalAlpha = alphaMain;
  if ('filter' in ctx) ctx.filter = 'none';
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(drawable, 0, 0);
  ctx.restore();

  // Pass 2a & 2b: Subtle wet-paper rain bleed (1.5-2.5px vertical / down-slope soft wash).
  ctx.save();
  ctx.globalAlpha = alphaBleedMid;
  if ('filter' in ctx) ctx.filter = 'blur(0.9px)';
  ctx.transform(a, b, c, d, e + 0.55 * downSlopeDriftX, f + 0.62 * rainBleedPx);
  ctx.drawImage(drawable, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alphaBleedTail;
  if ('filter' in ctx) ctx.filter = 'blur(1.4px)';
  ctx.transform(a, b, c, d, e + downSlopeDriftX, f + rainBleedPx);
  ctx.drawImage(drawable, 0, 0);
  ctx.restore();

  ctx.restore();

  return {
    rendered: true,
    compositeOperation: 'multiply',
    peakAlpha: Number(combinedPeakAlpha.toFixed(4)),
    rainBleedPx,
    matrix: [a, b, c, d, e, f],
  };
}

// Pre-extracted real bitmap bough-arch profiles & upper-arch boundary hull from `pure_wet_ink_pines.jpg`
// and `ch2_ferry_occluder.jpg` so headless Node.js (`scroll2d.mjs`) and browser Canvas (`inkBridgeCanvas.mjs`)
// share 100% pixel-identical shadow spine & stone-arch upper-rim curves!
export const LEFT_PINE_REAL_ARCH_49 = Object.freeze([
  0, 0.18, 1.03, 2.84, 6.85, 13.94, 21.27, 26.31, 28.94, 30.28, 31.2, 31.6, 31.45, 31.2, 30.49, 27.3,
  20, 10.21, 2.49, 0.73, 5.37, 14.23, 24.79, 35.03, 42.97, 46.53, 44.55, 38.08, 30.61, 25.89, 25.09,
  26.26, 27.35, 28.63, 30.47, 30.04, 24.3, 15.42, 9.13, 7.98, 9.48, 10.29, 9.52, 7.6, 4.75, 1.98,
  0.37, -0.01, 0,
]);

export const RIGHT_PINE_REAL_ARCH_49 = Object.freeze([
  0, 0.11, 1.01, 4.11, 10.84, 21.31, 33.24, 46.95, 63.78, 82.45, 99.78, 113.37, 123.49, 131.96, 139.92,
  146.97, 152.11, 154.7, 154.2, 149.79, 141.45, 131.4, 122.92, 117.37, 113.55, 110.18, 107.32, 104.82,
  101.42, 96.14, 89.66, 83.28, 77.13, 69.93, 60.04, 47.38, 34.34, 23.6, 15.37, 8.36, 2.46, -1.45,
  -3.22, -3.2, -1.82, -0.4, 0.11, 0.04, 0,
]);

export const FERRY_ARCH_UPPER_HULL_FLAT = Object.freeze([
  9, 317, 12, 311, 15, 307, 21, 240, 24, 238, 27, 237, 30, 242, 33, 241, 36, 239, 39, 239, 42, 233, 45, 231, 48, 230, 51, 231, 54, 232, 57, 230,
  60, 200, 63, 198, 66, 196, 69, 195, 72, 197, 75, 203, 78, 199, 81, 196, 84, 194, 87, 208, 90, 211, 93, 202, 96, 201, 99, 201, 102, 201, 105, 194,
  108, 197, 111, 200, 114, 201, 117, 202, 120, 202, 123, 201, 126, 200, 129, 200, 132, 201, 135, 202, 138, 203, 141, 204, 144, 203, 147, 202, 150, 200, 153, 199,
  156, 198, 159, 195, 162, 194, 165, 194, 168, 194, 171, 194, 174, 219, 177, 220, 180, 220, 183, 216, 186, 210, 189, 203, 192, 194, 195, 194, 198, 194, 201, 194,
  204, 194, 207, 194, 210, 194, 213, 195, 216, 194, 219, 194, 222, 195, 225, 194, 228, 194, 231, 194, 234, 194, 237, 281, 240, 194, 243, 194, 246, 194, 249, 270,
  252, 271, 255, 273, 258, 274, 261, 266, 264, 266, 267, 210, 270, 200, 273, 199, 276, 194, 279, 194, 282, 194, 285, 194, 288, 194, 291, 194, 294, 194, 297, 196,
  300, 201, 303, 206, 306, 209, 309, 212, 312, 213, 315, 215, 318, 215, 321, 215, 324, 214, 327, 215, 330, 216, 333, 207, 336, 203, 339, 201, 342, 201, 345, 197,
  348, 194, 351, 194, 354, 194, 357, 194, 360, 194, 363, 223, 366, 224, 369, 225, 372, 227, 375, 221, 378, 219, 381, 215, 384, 212, 387, 208, 390, 194, 393, 194,
  396, 194, 399, 194, 402, 194, 405, 194, 408, 192, 411, 192, 414, 192, 417, 186, 420, 184, 423, 182, 426, 180, 429, 179, 432, 177, 435, 175, 438, 173, 441, 171,
  444, 169, 447, 167, 450, 165, 453, 163, 456, 161, 459, 159, 462, 157, 465, 155, 468, 154, 471, 152, 474, 150, 477, 148, 480, 146, 483, 144, 486, 143, 489, 140,
  492, 138, 495, 136, 498, 134, 501, 133, 504, 132, 507, 132, 510, 131, 513, 130, 516, 130, 519, 129, 522, 128, 525, 127, 528, 127, 531, 126, 534, 126, 537, 127,
  540, 127, 543, 126, 546, 126, 549, 125, 552, 125, 555, 124, 558, 123, 561, 123, 564, 122, 567, 121, 570, 121, 573, 121, 576, 121, 579, 121, 582, 121, 585, 121,
  588, 121, 591, 121, 594, 122, 597, 122, 600, 123, 603, 124, 606, 124, 609, 125, 612, 126, 615, 126, 618, 128, 621, 128, 624, 129, 627, 130, 630, 130, 633, 131,
  636, 132, 639, 133, 642, 134, 645, 137, 648, 139, 651, 138, 654, 141, 657, 140, 659, 141, 663, 145, 666, 149, 669, 152, 672, 153, 675, 152, 678, 155, 681, 162,
  684, 163, 687, 163, 690, 165, 693, 169, 696, 170, 699, 173, 702, 173, 705, 174, 708, 174, 711, 173, 714, 170, 717, 170, 720, 169, 723, 169, 726, 165, 729, 165,
  732, 165, 735, 165, 738, 165, 741, 166, 744, 167, 747, 169, 750, 171, 753, 172, 756, 175, 759, 185, 762, 189, 765, 191, 768, 193, 771, 193, 774, 197, 777, 197,
  780, 199, 783, 201, 786, 205, 789, 233, 792, 235, 795, 273, 798, 326, 801, 329, 804, 331, 807, 336, 810, 318, 813, 318, 816, 329, 819, 320, 822, 361, 825, 368,
  828, 364, 831, 363, 834, 464, 837, 478, 840, 488, 843, 495, 846, 498, 849, 511, 852, 516, 855, 517, 858, 520, 861, 521, 864, 521, 867, 522, 870, 523, 873, 525,
  876, 526,
]);

/**
 * Builds a real-time 2px-binned upper-envelope sampler `sampleShadowTopY(x)` by projecting
 * a flat `[sx0, sy0, sx1, sy1, ...]` source silhouette perimeter hull through the live 2D
 * affine shadow matrix `[a, b, c, d, e, f]`.
 */
export function buildProjectedUpperEnvelopeSampler(
  affineMatrix,
  hullFlat = FERRY_ARCH_UPPER_HULL_FLAT,
  panelWidth = 1344,
  binStep = 2
) {
  const [a, b, c, d, e, f] = normalizeMatrixInput(affineMatrix);
  const nBins = Math.ceil(panelWidth / binStep) + 1;
  const minY = new Float64Array(nBins).fill(Infinity);

  for (let i = 0; i < hullFlat.length; i += 2) {
    const sx = hullFlat[i];
    const sy = hullFlat[i + 1];
    const px = a * sx + c * sy + e;
    const py = b * sx + d * sy + f;
    const bi = Math.round(px / binStep);
    if (bi >= 0 && bi < nBins && py < minY[bi]) {
      minY[bi] = py;
    }
  }

  let last = -1;
  for (let i = 0; i < nBins; i++) {
    if (Number.isFinite(minY[i])) {
      if (last === -1) {
        for (let j = 0; j < i; j++) minY[j] = minY[i];
      } else if (i - last > 1) {
        for (let j = last + 1; j < i; j++) {
          const frac = (j - last) / (i - last);
          minY[j] = minY[last] + frac * (minY[i] - minY[last]);
        }
      }
      last = i;
    }
  }
  if (last === -1) {
    return () => 496;
  }
  for (let j = last + 1; j < nBins; j++) {
    minY[j] = minY[last];
  }

  return function sampleShadowTopY(x) {
    const pos = clamp(x / binStep, 0, nBins - 1.0001);
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    return minY[i0] * (1 - frac) + minY[i0 + 1] * frac;
  };
}
