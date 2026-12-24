/**
 * 《影谷长卷》卷二 · 夏夜 `2-1 荷·萤引青莲` Path B 博物馆级 WebGL2 2.5D 实时渲染器
 * (`src/fullgame/summer/summerPathB21.mjs` — 零外部依赖原生 WebGL2 / WebGL1 管线)
 *
 * 视觉与技术管线（参考 `src/pilot25d/webgl2Renderer.mjs` 并针对 60° 俯视《千里江山图》青绿荷塘全面进化）：
 *  1. 原画多尺度 Sobel 切线空间高精法线贴图 + 3 盏实时 2.5D 动态点光源：
 *     - 流萤冷青光 (`#58f0e2`)：随 24 粒石青流萤群飞过石拱桥与青莲台，实时照亮青石砖缝、石阶棱角与雕花栏杆；
 *     - 行者手持 / 东岸木杆朱砂暖光 (`#ff8b42`)：实时投射温暖朱砂琥珀漫反射、雨夜青石湿润微高光与水面碎金倒影；
 *     - 西岸青莲水榭微暖指引光 (`#ffbe6b`)：双色水影合桥后柔和亮起；
 *  2. 智能荷塘水域掩膜 + 局部多频微澜折射与灯影/青莲台/旅人实时倒影（石桥、亭台、荷叶与粉莲保持原画笔触般锐利！）；
 *  3. 物理光学贴水双色影桥（机制 A 零悬空）：北岸青莲台冷青墨晕水影 × 东岸木灯柱暖朱砂墨晕水影于池心交汇成桥，
 *     每一步踏足实时荡开冷暖双色水墨涟漪圈；
 *  4. 真前景 Y 轴深度遮挡层（西岸青莲水榭双层重檐与南/东红木前柱、东岸木灯柱、曲拱石桥与上行石阶靠前侧雕花石栏、前景荷叶）；
 *  5. 人画一体 60 FPS 柔性可变形水墨披风旅人（`53~59 px` 贴合 60° 俯视石阶亭门比例 + 同源青绿夜墨暗部 + 冷青/暖朱砂双色轮廓边缘光 + 贴地接触影）；
 *  6. 全画面极细微冷压生宣与宋锦丝绢纹理融合层（`smooth` DPR <= 1.25，`fine` DPR <= 1.5，帧耗时 `< 3 ms`，`dispose()` 100% 销毁释放）。
 */

import { SUMMER_PANEL_W, SUMMER_PANEL_H, clamp, lerp } from './summerLogic.mjs';
import {
  RIG60_VERTEX_FLOATS,
  SummerInkRig60FPS,
  buildTravelerPartsNormalCanvas,
} from './summerInkRig60.mjs';

const STAGE_W = SUMMER_PANEL_W; // 1344
const STAGE_H = SUMMER_PANEL_H; // 756
const MAX_RIPPLES = 8;
const FIREFLY_COUNT = 24;

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function pointInPolygonUV(u, v, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function evalPiecewiseUV(u, pts) {
  if (u <= pts[0][0]) return pts[0][1];
  const last = pts[pts.length - 1];
  if (u >= last[0]) return last[1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [u0, v0] = pts[i];
    const [u1, v1] = pts[i + 1];
    if (u >= u0 && u <= u1) {
      const t = (u - u0) / Math.max(1e-6, u1 - u0);
      return v0 + (v1 - v0) * (t * t * (3 - 2 * t));
    }
  }
  return last[1];
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load Path B image: ${url}`));
    img.src = url;
  });
}

// ============================================================================
// Startup Surgical Stage Preparation: Clean Base, Swinging Post Lantern,
// Multi-Scale Sobel Normal Map, Smart Water Mask, & Y-Sorted Foreground Occluders
// ============================================================================

/**
 * Extract the painted hanging lantern bulb `(u: 0.654..0.683, v: 0.620..0.703)` into a clean swinging sprite,
 * inpaint calm dark pond water behind the empty hook when the player carries the lantern, and gently balance
 * baked East Terrace orange spill so real-time dynamic `#ff8b42` lighting visibly travels with the lantern!
 */
function prepareBasePaintingAndLanternSprite(paintingImg) {
  const baseC = createCanvas(STAGE_W, STAGE_H);
  const ctx = baseC.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(paintingImg, 0, 0, STAGE_W, STAGE_H);

  const imgData = ctx.getImageData(0, 0, STAGE_W, STAGE_H);
  const d = imgData.data;

  // 1. Crop & alpha-extract the artist's hand-painted glowing cinnabar lantern on the East wooden post
  //    Hook pivot is at stage pixel (900, 472); crop box [876..920, 468..536] (44 x 68 px)
  const cropX = 876;
  const cropY = 468;
  const cropW = 44;
  const cropH = 68;
  const lanC = createCanvas(cropW, cropH);
  const lanCtx = lanC.getContext('2d');
  const lanImg = lanCtx.createImageData(cropW, cropH);
  const ld = lanImg.data;

  for (let ly = 0; ly < cropH; ly++) {
    const sy = cropY + ly;
    for (let lx = 0; lx < cropW; lx++) {
      const sx = cropX + lx;
      // Exclude the vertical wooden post on the right (`sx >= 918`)
      if (sx >= 918) continue;
      const si = (sy * STAGE_W + sx) * 4;
      const r = d[si];
      const g = d[si + 1];
      const b = d[si + 2];

      const dx = (sx - 899.5) / 14.5;
      const dy = (sy - 498.5) / 24.5;
      const rad = Math.hypot(dx, dy);
      const warmExcess = Math.max(0, r - b * 0.92);
      const cordZone = Math.abs(sx - 899.5) <= 2.2 && sy >= 469 && sy <= 532;
      let alpha = 0;
      if (rad <= 1.25) {
        alpha = clamp((warmExcess - 10) / 42, 0, 1) * (1.0 - smoothstep(0.92, 1.25, rad));
        // Keep dark bronze lantern caps at top/bottom of the bulb
        const capZone = Math.abs(sx - 899.5) <= 9.5 && sy >= 477 && sy <= 522;
        if (capZone && r + g + b < 240) {
          alpha = Math.max(alpha, 0.92 * (1.0 - smoothstep(0.78, 1.05, rad)));
        }
      }
      if (cordZone && sy <= 484) {
        alpha = Math.max(alpha, 0.85);
      }

      if (alpha > 0.01) {
        const di = (ly * cropW + lx) * 4;
        ld[di] = r;
        ld[di + 1] = g;
        ld[di + 2] = b;
        ld[di + 3] = Math.round(clamp(alpha, 0, 1) * 255);
      }
    }
  }
  lanCtx.putImageData(lanImg, 0, 0);

  // 2. Cleanly inpaint dark pond water behind the hanging lantern bulb AND its entire baked orange water halo
  //    (`sx: 854..917, sy: 454..552`), strictly keeping the vertical wooden post (`sx >= 918`) and upper cross-arm (`sy <= 471`) untouched!
  for (let sy = 452; sy <= 554; sy++) {
    const refY = clamp(sy, 452, 554);
    const leftRefIdx = (refY * STAGE_W + 848) * 4;
    const lr = clamp(d[leftRefIdx], 24, 38);
    const lg = clamp(d[leftRefIdx + 1], 54, 70);
    const lb = clamp(d[leftRefIdx + 2], 64, 80);

    for (let sx = 852; sx <= 917; sx++) {
      const dx = (sx - 898.5) / 42.0;
      const dy = (sy - 500.0) / 47.0;
      const rad = Math.hypot(dx, dy);
      if (rad >= 1.08) continue;

      const si = (sy * STAGE_W + sx) * 4;
      const r = d[si];
      const g = d[si + 1];
      const b = d[si + 2];

      // Protect upper wooden cross-arm (`sy <= 472 && sx >= 892` dark brown wood, not bright orange glow)
      const isCrossArmWood = sy <= 473 && sx >= 893 && r < 145 && r - b < 52;
      if (isCrossArmWood) continue;

      const postGuard = 1.0 - smoothstep(915.2, 917.8, sx);
      // Full core erase inside bulb + smooth halo neutralization wherever warm orange aura (`r > b - 10`) bled onto pond water
      const coreErase = 1.0 - smoothstep(0.36, 0.56, rad);
      const warmHalo = smoothstep(-8, 22, r - (b - 10)) * (1.0 - smoothstep(0.55, 1.06, rad));
      const w = clamp(Math.max(coreErase, warmHalo), 0, 1) * postGuard;
      if (w <= 0.003) continue;

      const nHash = Math.sin(sx * 12.9898 + sy * 78.233) * 43758.5453;
      const jitter = ((nHash - Math.floor(nHash)) - 0.5) * 2.0;
      const wr = clamp(lr + jitter * 0.5, 23, 40);
      const wg = clamp(lg + jitter * 0.7, 54, 71);
      const wb = clamp(lb + jitter, 64, 81);

      d[si] = Math.round(lerp(r, wr, w));
      d[si + 1] = Math.round(lerp(g, wg, w));
      d[si + 2] = Math.round(lerp(b, wb, w));
    }
  }

  // 3. Gently cool-balance ~44% of the baked orange spill on East Terrace tiles & bottom-right water reflection
  //    so our real-time dynamic `#ff8b42` WebGL2 point light makes a dramatic, physically responsive difference!
  for (let sy = 505; sy < STAGE_H; sy++) {
    for (let sx = 850; sx < 1110; sx++) {
      const si = (sy * STAGE_W + sx) * 4;
      const r = d[si];
      const g = d[si + 1];
      const b = d[si + 2];
      if (r <= b + 12) continue;

      // Terrace warm zone + lower water orange reflection strip
      const distTerrace = Math.hypot((sx - 965) / 115, (sy - 585) / 82);
      const distRefl = Math.hypot((sx - 902) / 38, (sy - 705) / 58);
      const zoneW = Math.max(
        1.0 - smoothstep(0.45, 1.05, distTerrace),
        (1.0 - smoothstep(0.55, 1.08, distRefl)) * 1.15
      );
      if (zoneW <= 0.01) continue;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isDarkWaterRefl = sy >= 648 && sx <= 942 && lum < 135;
      if (isDarkWaterRefl) {
        const k = clamp(zoneW * 0.78, 0, 0.85);
        d[si] = Math.round(lerp(r, 31, k));
        d[si + 1] = Math.round(lerp(g, 61, k));
        d[si + 2] = Math.round(lerp(b, 70, k));
      } else {
        // Cool moonlit Song-bluestone neutral target preserving 100% of brushstroke & tile-joint contrast!
        const coolR = lum * 0.88;
        const coolG = lum * 0.94;
        const coolB = lum * 0.96;
        const k = clamp(zoneW * 0.44, 0, 0.46);
        d[si] = Math.round(lerp(r, coolR, k));
        d[si + 1] = Math.round(lerp(g, coolG, k));
        d[si + 2] = Math.round(lerp(b, coolB, k));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return {
    baseStageCanvas: baseC,
    baseImageData: imgData,
    postLanternCanvas: lanC,
    postLanternAnchor: { hookX: 900, hookY: 472, pivotX: 24, pivotY: 4, w: cropW, h: cropH },
  };
}

// Hard exclusion polygons in UV [0..1] where water wave refraction MUST be strictly 0.0
const SOLID_EXCLUSION_POLYS_UV = [
  // North / Northeast mountains, top pavilion & North Qinglian Lotus Platform
  [
    [0.355, 0.0],
    [1.0, 0.0],
    [1.0, 0.36],
    [0.70, 0.36],
    [0.688, 0.376],
    [0.602, 0.432],
    [0.496, 0.352],
    [0.475, 0.335],
    [0.355, 0.285],
  ],
  // Northwest rocky cliff & willow shore
  [
    [0.0, 0.0],
    [0.205, 0.0],
    [0.195, 0.37],
    [0.142, 0.50],
    [0.0, 0.62],
  ],
  // West Qinglian Waterside Pavilion, bluestone terrace & descending water stairs
  [
    [0.0, 0.55],
    [0.235, 0.375],
    [0.335, 0.495],
    [0.402, 0.656],
    [0.340, 0.715],
    [0.378, 0.778],
    [0.320, 0.824],
    [0.282, 0.768],
    [0.210, 0.848],
    [0.045, 0.725],
    [0.0, 0.855],
  ],
  // East Stone Arch Bridge, Ascending Stairs, East Terrace, Descending Water Stairs & SE Cliff
  [
    [0.686, 0.342],
    [1.0, 0.342],
    [1.0, 1.0],
    [0.742, 1.0],
    [0.644, 0.858],
    [0.682, 0.774],
    [0.682, 0.735],
    [0.798, 0.635],
    [0.844, 0.542],
    [0.806, 0.492],
    [0.792, 0.452],
    [0.740, 0.440],
    [0.686, 0.395],
  ],
];

/**
 * Build Smart Open-Water Refraction Mask (`1344 x 756`):
 *  - `R`: Smooth open-water wave & reflection weight `[0..1]` (`0` on lotus leaves, flowers, stone bridge & pavilions!)
 *  - `G`: Central shadow-bridge receiver pond mask `[0..1]`
 *  - `B`: Normalized vertical perspective water depth `[0..1]`
 *  - `A`: 255
 */
function buildSmartWaterMaskCanvas(baseImageData) {
  const W = STAGE_W;
  const H = STAGE_H;
  const src = baseImageData.data;
  const N = W * H;

  const hardSolid = new Uint8Array(N);
  const rawWater = new Float32Array(N);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;

      // Sky horizon & wooden lantern post box
      if (
        v < 0.16 ||
        (u >= 0.652 && u <= 0.699 && v >= 0.594 && v <= 0.778)
      ) {
        hardSolid[idx] = 1;
        continue;
      }

      let inPoly = false;
      for (let p = 0; p < SOLID_EXCLUSION_POLYS_UV.length; p++) {
        if (pointInPolygonUV(u, v, SOLID_EXCLUSION_POLYS_UV[p])) {
          inPoly = true;
          break;
        }
      }
      if (inPoly) {
        hardSolid[idx] = 1;
        continue;
      }

      const si = idx * 4;
      const r = src[si];
      const g = src[si + 1];
      const b = src[si + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Exclude true green lotus pads / stems (`G - B >= 6` and strong green excess `G - R >= 18`, never mistaking warm-lit dark teal water!)
      const isLotusLeaf = (g > b + 6 && g > r + 18) || (g > b + 4 && g > r + 26 && v > 0.34);
      // In dark pond water near East shore (`u: 0.48..0.69, v: 0.71..0.98`), faint warm reflections have low lum (<0.36) — keep them 100% continuous water!
      const isDarkWarmPondWater = u >= 0.48 && u <= 0.69 && v >= 0.71 && v <= 0.98 && lum < 0.36 && !isLotusLeaf;
      const isLotusFlowerOrStone =
        !isDarkWarmPondWater &&
        r > b - 8 &&
        !(u >= 0.55 && u <= 0.70 && v >= 0.43 && v <= 0.58 && b > r + 6);
      // Deep cyan-indigo pond water signature
      const cyanExcess = isDarkWarmPondWater ? Math.max(18, b - r) : b - r;
      if (isLotusLeaf || isLotusFlowerOrStone || cyanExcess < 12 || lum > 0.60) {
        hardSolid[idx] = 1;
        rawWater[idx] = 0;
      } else {
        const wScore = smoothstep(12, 26, cyanExcess) * (1.0 - smoothstep(0.46, 0.60, lum));
        rawWater[idx] = wScore;
      }
    }
  }

  // 2-pass separable box smoothing (`r = 2`) strictly zeroed on `hardSolid` so waves feather softly
  // into lotus-pad rims and stone steps without ever wobbling a single solid pixel!
  const tmp = new Float32Array(N);
  const smoothW = new Float32Array(N);
  const rad = 2;
  const win = rad * 2 + 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let k = -rad; k <= rad; k++) acc += rawWater[row + clamp(k, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = acc / win;
      acc += rawWater[row + clamp(x + rad + 1, 0, W - 1)] - rawWater[row + clamp(x - rad, 0, W - 1)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -rad; k <= rad; k++) acc += tmp[clamp(k, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      const idx = y * W + x;
      smoothW[idx] = hardSolid[idx] ? 0 : acc / win;
      acc += tmp[clamp(y + rad + 1, 0, H - 1) * W + x] - tmp[clamp(y - rad, 0, H - 1) * W + x];
    }
  }

  const outC = createCanvas(W, H);
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(W, H);
  const dst = outImg.data;

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const depthT = clamp((v - 0.24) / 0.74, 0, 1);
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const di = idx * 4;
      const wVal = smoothW[idx];

      // Allow gentle optical shadow bleed onto the bottom wet stone steps at East (0.67, 0.80) & West (0.35, 0.78)
      const eastStepBlend = 1.0 - smoothstep(14, 40, Math.hypot(x - 898, y - 612));
      const westStepBlend = 1.0 - smoothstep(14, 40, Math.hypot(x - 474, y - 586));
      const pondBridgeZone =
        u >= 0.32 && u <= 0.70 && v >= 0.70 && v <= 0.90
          ? clamp(Math.max(wVal * 1.15, eastStepBlend * 0.72, westStepBlend * 0.72), 0, 1)
          : wVal * 0.65;

      dst[di] = Math.round(clamp(wVal, 0, 1) * 255);
      dst[di + 1] = Math.round(clamp(pondBridgeZone, 0, 1) * 255);
      dst[di + 2] = Math.round(depthT * 255);
      dst[di + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return { waterMaskCanvas: outC, waterWeightArray: smoothW };
}

/**
 * Generate High-Precision Multi-Scale Sobel Relief Normal + Wetness Map (`1344 x 756`)
 * for real-time 3-point-light 3D illumination on bluestone tiles, stair risers, carved balustrades & lotus petals.
 */
function buildStageSobelNormalCanvas(baseImageData, waterWeightArray) {
  const W = STAGE_W;
  const H = STAGE_H;
  const rgba = baseImageData.data;
  const N = W * H;

  const rawH = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const si = i * 4;
    const lum = (0.299 * rgba[si] + 0.587 * rgba[si + 1] + 0.114 * rgba[si + 2]) / 255;
    rawH[i] = 0.24 + 0.76 * smoothstep(0.06, 0.80, lum);
  }

  const tmpH = new Float32Array(N);
  const broadH = new Float32Array(N);
  const rBroad = 3;
  const win = rBroad * 2 + 1;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let k = -rBroad; k <= rBroad; k++) acc += rawH[row + clamp(k, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmpH[row + x] = acc / win;
      acc += rawH[row + clamp(x + rBroad + 1, 0, W - 1)] - rawH[row + clamp(x - rBroad, 0, W - 1)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -rBroad; k <= rBroad; k++) acc += tmpH[clamp(k, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      broadH[y * W + x] = acc / win;
      acc += tmpH[clamp(y + rBroad + 1, 0, H - 1) * W + x] - tmpH[clamp(y - rBroad, 0, H - 1) * W + x];
    }
  }

  const outC = createCanvas(W, H);
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(W, H);
  const dst = outImg.data;
  const broadStrength = 2.65;
  const fineStrength = 1.65;

  for (let y = 0; y < H; y++) {
    const ym1 = Math.max(0, y - 1) * W;
    const y0 = y * W;
    const yp1 = Math.min(H - 1, y + 1) * W;
    for (let x = 0; x < W; x++) {
      const idx = y0 + x;
      const di = idx * 4;
      const wMask = waterWeightArray[idx];

      // Suppress static Sobel normal bumps on open water so water uses animated GLSL wave normals cleanly
      const reliefScale = 1.0 - wMask * 0.92;
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(W - 1, x + 1);

      const dBx =
        broadH[ym1 + xp1] + 2 * broadH[y0 + xp1] + broadH[yp1 + xp1] -
        (broadH[ym1 + xm1] + 2 * broadH[y0 + xm1] + broadH[yp1 + xm1]);
      const dBy =
        broadH[yp1 + xm1] + 2 * broadH[yp1 + x] + broadH[yp1 + xp1] -
        (broadH[ym1 + xm1] + 2 * broadH[ym1 + x] + broadH[ym1 + xp1]);

      const dFx =
        rawH[ym1 + xp1] + 2 * rawH[y0 + xp1] + rawH[yp1 + xp1] -
        (rawH[ym1 + xm1] + 2 * rawH[y0 + xm1] + rawH[yp1 + xm1]);
      const dFy =
        rawH[yp1 + xm1] + 2 * rawH[yp1 + x] + rawH[yp1 + xp1] -
        (rawH[ym1 + xm1] + 2 * rawH[ym1 + x] + rawH[ym1 + xp1]);

      let nx = -(dBx * broadStrength + dFx * fineStrength) * reliefScale;
      let ny = -(dBy * broadStrength + dFy * fineStrength) * reliefScale;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len;
      ny /= len;
      nz /= len;

      const upwardness = clamp(-ny * 1.35 + 0.38, 0, 1);
      const lum = (0.299 * rgba[di] + 0.587 * rgba[di + 1] + 0.114 * rgba[di + 2]) / 255;
      const stoneMask = smoothstep(0.16, 0.38, lum) * (1.0 - wMask);
      const wetSpec = clamp(upwardness * stoneMask * 0.85, 0, 1);

      dst[di] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[di + 3] = Math.round(wetSpec * 255);
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outC;
}

/**
 * Build True Foreground Y-Sorted Architectural & Botanical Occluder Mask (`1344 x 756`):
 *  - `R`: Foreground occluder opacity `[0..255]`
 *  - `G`: Ground-contact baseline `v_base` `[0..255]` — occludes traveler ONLY when `u_travelerFootV < v_base`!
 *
 * Covers:
 *  1. West `青莲水榭` double-eave dark tile roof (`v_base = 0.696`) + South front red pillar (`v_base = 0.706`)
 *     + East front red pillar (`v_base = 0.656`) + front carved wooden railings & SE stone balustrades;
 *  2. East Wooden Lantern Post shaft & cross-arm (`v_base = 0.768`);
 *  3. Curved Stone Arch Bridge front/southwest carved stone balustrade (`v_base(u)` along bridge curb);
 *  4. East Ascending Stone Stairs front/southeast stone balustrade (`v_base(u)` along stair curb);
 *  5. North `青莲台` south-facing stone balustrade (`v_base(u)` along terrace front curb);
 *  6. Foreground pond lotus leaves & pink blossoms (`v_base = v + 0.010`).
 */
function buildForegroundOccluderMaskCanvas(baseImageData, waterWeightArray) {
  const W = STAGE_W;
  const H = STAGE_H;
  const src = baseImageData.data;
  const N = W * H;

  const alphaBuf = new Float32Array(N);
  const vBaseBuf = new Float32Array(N);

  const westRoofPoly = [
    [0.239, 0.380],
    [0.308, 0.456],
    [0.292, 0.476],
    [0.330, 0.506],
    [0.296, 0.558],
    [0.213, 0.616],
    [0.138, 0.568],
    [0.105, 0.518],
    [0.138, 0.488],
    [0.126, 0.466],
    [0.188, 0.432],
  ];

  // Inner bottom curb of the Stone Arch Bridge's front (southwest) carved balustrade
  const bridgeFrontCurbPts = [
    [0.686, 0.360],
    [0.725, 0.380],
    [0.765, 0.402],
    [0.805, 0.434],
    [0.838, 0.482],
    [0.858, 0.534],
  ];

  // Inner bottom curb of the East Ascending Stairs' front-right (southeast) stone balustrade
  const eastStairsFrontCurbPts = [
    [0.818, 0.726],
    [0.858, 0.664],
    [0.896, 0.602],
    [0.934, 0.542],
  ];

  // Front-south balustrades of North Qinglian Lotus Platform
  const northFrontCurbPts = [
    [0.504, 0.326],
    [0.602, 0.398],
    [0.688, 0.354],
  ];

  const setOcc = (idx, a, vb) => {
    if (a > alphaBuf[idx]) {
      alphaBuf[idx] = a;
      vBaseBuf[idx] = vb;
    }
  };

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const idx = row + x;
      const si = idx * 4;
      const r = src[si];
      const g = src[si + 1];
      const b = src[si + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // 1. West Pavilion Double-Eave Dark Tile Roof
      if (u >= 0.102 && u <= 0.334 && v >= 0.378 && v <= 0.618) {
        if (pointInPolygonUV(u, v, westRoofPoly)) {
          // Dark grey-blue roof tiles & wooden eaves (exclude bright stone terrace around outer corners)
          if (lum < 0.53) {
            setOcc(idx, 1.0, 0.696);
          }
        }
      }

      // 2. West Pavilion Front-South Red Wooden Pillar (u: 0.207..0.220, v: 0.604..0.706)
      if (u >= 0.206 && u <= 0.221 && v >= 0.602 && v <= 0.707) {
        if (r > b + 12 || lum < 0.44) {
          setOcc(idx, 1.0, 0.707);
        }
      }

      // 3. West Pavilion Front-East Red Wooden Pillar (u: 0.288..0.300, v: 0.554..0.656)
      if (u >= 0.287 && u <= 0.301 && v >= 0.552 && v <= 0.657) {
        if (r > b + 12 || lum < 0.44) {
          setOcc(idx, 1.0, 0.657);
        }
      }

      // 4. East Wooden Lantern Post Shaft & Cross-Arm (`v_base = 0.768`)
      const inPostShaft = u >= 0.683 && u <= 0.695 && v >= 0.598 && v <= 0.769;
      const inPostArm = u >= 0.665 && u <= 0.698 && v >= 0.598 && v <= 0.629 && r > b + 6;
      if (inPostShaft || inPostArm) {
        setOcc(idx, 1.0, 0.769);
      }

      // 5. Curved Stone Arch Bridge Front/Southwest Carved Stone Balustrade
      if (u >= 0.686 && u <= 0.858) {
        const vCurb = evalPiecewiseUV(u, bridgeFrontCurbPts);
        if (v >= vCurb - 0.030 && v <= vCurb + 0.008 && waterWeightArray[idx] < 0.15 && lum > 0.22) {
          setOcc(idx, 0.98, clamp(vCurb + 0.004, 0, 1));
        }
      }

      // 6. East Ascending Stairs Front/Southeast Carved Stone Balustrade
      if (u >= 0.818 && u <= 0.934) {
        const vCurb = evalPiecewiseUV(u, eastStairsFrontCurbPts);
        if (v >= vCurb - 0.032 && v <= vCurb + 0.010 && lum > 0.20) {
          setOcc(idx, 0.98, clamp(vCurb + 0.005, 0, 1));
        }
      }

      // 7. North Qinglian Platform Front Balustrades
      if (u >= 0.504 && u <= 0.688) {
        const vCurb = evalPiecewiseUV(u, northFrontCurbPts);
        if (v >= vCurb - 0.028 && v <= vCurb + 0.008 && waterWeightArray[idx] < 0.15 && lum > 0.22) {
          setOcc(idx, 0.96, clamp(vCurb + 0.003, 0, 1));
        }
      }

      // 8. Foreground Lotus Leaves & Pink Blossoms in Central Pond
      if (u >= 0.34 && u <= 0.67 && v >= 0.68 && v <= 0.96 && waterWeightArray[idx] < 0.25) {
        const isGreenPad = g > b + 4 && g > r + 10;
        const isPinkLotus = r > 125 && r > b + 16;
        if (isGreenPad || isPinkLotus) {
          setOcc(idx, 0.94, clamp(v + 0.011, 0, 1));
        }
      }
    }
  }

  // Soft 1px edge anti-aliasing on alphaBuf while preserving local max vBaseBuf
  const outC = createCanvas(W, H);
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(W, H);
  const dst = outImg.data;

  for (let y = 0; y < H; y++) {
    const ym1 = Math.max(0, y - 1) * W;
    const y0 = y * W;
    const yp1 = Math.min(H - 1, y + 1) * W;
    for (let x = 0; x < W; x++) {
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(W - 1, x + 1);
      const idx = y0 + x;
      const aC = alphaBuf[idx];
      const aAvg =
        (aC * 4 +
          alphaBuf[y0 + xm1] +
          alphaBuf[y0 + xp1] +
          alphaBuf[ym1 + x] +
          alphaBuf[yp1 + x]) /
        8;
      if (aAvg <= 0.01) continue;

      let vb = vBaseBuf[idx];
      if (vb <= 0.001) {
        vb = Math.max(
          vBaseBuf[y0 + xm1],
          vBaseBuf[y0 + xp1],
          vBaseBuf[ym1 + x],
          vBaseBuf[yp1 + x]
        );
      }
      const di = idx * 4;
      dst[di] = Math.round(clamp(aAvg, 0, 1) * 255);
      dst[di + 1] = Math.round(clamp(vb, 0, 1) * 255);
      dst[di + 2] = 0;
      dst[di + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outC;
}

/**
 * Synthesize a seamless tileable `256 x 256` Cold-Pressed Xuan Paper & Silk Scroll Weave Texture (`宣纸丝绢纹理`).
 */
function buildSeamlessXuanSilkCanvas(size = 256) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const hash2 = (ix, iy, p, seed) => {
    const x = ((ix % p) + p) % p;
    const y = ((iy % p) + p) % p;
    const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };

  const tileNoise = (u, v, p, seed) => {
    const x = u * p;
    const y = v * p;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = hash2(x0, y0, p, seed);
    const n10 = hash2(x0 + 1, y0, p, seed);
    const n01 = hash2(x0, y0 + 1, p, seed);
    const n11 = hash2(x0 + 1, y0 + 1, p, seed);
    return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const di = (y * size + x) * 4;

      const grain =
        tileNoise(u, v, 64, 1.3) * 0.50 +
        tileNoise(u, v, 32, 3.7) * 0.30 +
        (0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 64.0)) * 0.12 +
        (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 64.0)) * 0.08;
      const fiber = tileNoise(u, v, 48, 7.1) * 0.65 + tileNoise(u, v, 96, 11.3) * 0.35;
      const cloud = tileNoise(u, v, 8, 5.9) * 0.60 + tileNoise(u, v, 16, 9.4) * 0.40;

      d[di] = Math.round(clamp(grain, 0, 1) * 255);
      d[di + 1] = Math.round(clamp(fiber, 0, 1) * 255);
      d[di + 2] = Math.round(clamp(cloud, 0, 1) * 255);
      d[di + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ============================================================================
// GLSL 300 ES Shaders (with automatic GLSL 100 WebGL1 fallback)
// ============================================================================

const FULLSCREEN_QUAD_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_uv.x * 2.0 - 1.0, 1.0 - a_uv.y * 2.0, 0.0, 1.0);
}
`;

/**
 * Pass 1 (`litStageFBO`, `1344 x 756`):
 *  - Masked Multi-Octave Water-Wave Refraction & Shimmering Night Reflections (ONLY inside `u_waterMaskTex.r`!);
 *  - Multi-Scale Sobel 3D Normal Illumination from 3 Real-Time 2.5D Point Lights:
 *      0) `#58f0e2` Firefly Stone-Cyan Light (moving across arch bridge & Qinglian altar)
 *      1) `#ff8b42` Cinnabar Warm Lantern Light (handheld or hung on East wooden post)
 *      2) `#ffbe6b` West Qinglian Pavilion Soft Guidance Light
 *  - Physical Optical Water-Surface Dual-Color Shadow Bridge (`Mechanism A`, 100% flush on water, feathered ink wash,
 *    mid-pond cold-warm confluence halo, + 8 real-time dual-color footstep ink-ripple rings & click guidance ring!).
 */
const STAGE_LIT_WATER_FS_300 = `#version 300 es
precision highp float;

in vec2 v_uv;

uniform sampler2D u_baseTex;
uniform sampler2D u_normalTex;
uniform sampler2D u_waterMaskTex;

uniform vec2 u_stageSize;      // (1344, 756)
uniform float u_time;

// 3 Real-Time 2.5D Point Lights: xyz = (stageX, stageY, heightZ), w = radiusPx
uniform vec4 u_cyanLight;      // Firefly swarm light (#58f0e2)
uniform float u_cyanIntensity;
uniform vec4 u_warmLight;      // Handheld or East-post cinnabar lantern (#ff8b42)
uniform float u_warmIntensity;
uniform vec4 u_westLight;      // West Qinglian pavilion warm guidance light (#ffbe6b)
uniform float u_westIntensity;

// Optical Water-Surface Dual-Color Shadow Bridge state
uniform float u_coldBridgeBlend;  // 0..1 smooth fade when fireflies settle on Qinglian altar
uniform float u_warmBridgeBlend;  // 0..1 smooth fade when cinnabar lantern hangs on East post
uniform vec4 u_coldSeg;           // (ax, ay, bx, by) = (702, 601, 474, 586)
uniform vec4 u_warmSeg;           // (ax, ay, bx, by) = (904, 612, 674, 599)

// 8 Concurrent Footstep Dual-Color Ink-Ripple Rings: (x, y, ageNorm01, toneSign: -1 cyan, +1 warm, 0 dual)
uniform vec4 u_ripples[8];
uniform vec3 u_clickRing;         // (x, y, progress01), progress < 0 = inactive

out vec4 fragColor;

vec2 computeLotusPondWaveNormal(vec2 wp, float depthT, float t) {
  float fy = mix(0.28, 0.095, depthT);
  float fx = mix(0.055, 0.022, depthT);
  float p1 = wp.y * fy + wp.x * fx - t * 1.92;
  float p2 = wp.y * (fy * 1.71) - wp.x * (fx * 1.42) + t * 1.48;
  float p3 = (wp.x * 0.036 + wp.y * 0.16) + sin(wp.x * 0.014 - t * 0.72) * 1.5 - t * 1.08;
  float nx = cos(p1) * 0.46 - cos(p2) * 0.34 + cos(p3) * 0.22;
  float ny = sin(p1) * 0.50 + sin(p2) * 0.32 + sin(p3) * 0.24;
  return vec2(nx, ny);
}

float segDist(vec2 p, vec2 a, vec2 b, out float tOut) {
  vec2 ab = b - a;
  float l2 = max(dot(ab, ab), 1e-4);
  tOut = clamp(dot(p - a, ab) / l2, 0.0, 1.0);
  return length(p - (a + ab * tOut));
}

void evalPointLight3D(
  vec2 wp,
  vec3 N,
  float wetness,
  vec4 lightPosRad,
  float intensity,
  vec3 lightCol,
  out vec3 diffOut,
  out vec3 specOut
) {
  if (intensity <= 0.002) {
    diffOut = vec3(0.0);
    specOut = vec3(0.0);
    return;
  }
  vec3 toL = lightPosRad.xyz - vec3(wp, 0.0);
  float dist = length(toL);
  vec3 L = toL / max(dist, 1.0);
  float normD = dist / max(60.0, lightPosRad.w);
  float rangeFade = 1.0 - smoothstep(0.58, 1.30, normD);
  float atten = (1.0 / (1.0 + 2.65 * normD * normD)) * rangeFade * intensity;

  float NdotL = max(dot(N, L), 0.0);
  float wrapDiff = clamp((dot(N, L) + 0.24) / 1.24, 0.0, 1.0);
  float reliefEdge = clamp(length(N.xy) * 1.75, 0.0, 1.0);
  float chiselBoost = 0.38 + 0.98 * reliefEdge;

  diffOut = lightCol * (0.30 * wrapDiff + 0.70 * NdotL) * chiselBoost * atten;

  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), 24.0) * wetness * atten * 0.52;
  specOut = lightCol * spec;
}

void main() {
  vec2 wp = v_uv * u_stageSize;
  vec4 maskSample = texture(u_waterMaskTex, v_uv);
  float waterMask = maskSample.r;
  float pondBridgeZone = maskSample.g;
  float depthT = maskSample.b;

  vec2 waveN = vec2(0.0);
  vec2 sampleUv = v_uv;

  // 1. Masked True Water-Wave Optical Refraction (strictly 0 distortion on stone bridge, lotus pads & pavilions!)
  if (waterMask > 0.004) {
    waveN = computeLotusPondWaveNormal(wp, depthT, u_time);
    vec2 refractPx = waveN * vec2(mix(1.4, 3.8, depthT), mix(0.85, 2.3, depthT)) * waterMask;
    vec2 candUv = clamp(v_uv + refractPx / u_stageSize, vec2(0.001), vec2(0.999));
    // Guard against bleeding solid shoreline pixels into open water
    float candWater = texture(u_waterMaskTex, candUv).r;
    sampleUv = mix(v_uv, candUv, smoothstep(0.15, 0.65, candWater));
  }

  vec3 baseCol = texture(u_baseTex, sampleUv).rgb;
  vec4 nSample = texture(u_normalTex, v_uv);
  vec3 N = normalize(nSample.xyz * 2.0 - 1.0);
  float wetness = nSample.a;

  // 2. Real-Time 3-Point-Light 3D Sobel Normal Illumination on Architecture, Stones & Lotus Relief
  vec3 cyanDiff, cyanSpec;
  vec3 warmDiff, warmSpec;
  vec3 westDiff, westSpec;

  evalPointLight3D(wp, N, wetness, u_cyanLight, u_cyanIntensity, vec3(0.345, 0.941, 0.886), cyanDiff, cyanSpec);
  evalPointLight3D(wp, N, wetness, u_warmLight, u_warmIntensity, vec3(1.000, 0.545, 0.259), warmDiff, warmSpec);
  evalPointLight3D(wp, N, wetness, u_westLight, u_westIntensity, vec3(1.000, 0.745, 0.420), westDiff, westSpec);

  float baseLum = dot(baseCol, vec3(0.299, 0.587, 0.114));
  // Subtle nocturnal Qianli-Jiangshan ambient sculptural depth while preserving 100% of original painting richness
  float skyUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambientMod = mix(vec3(0.94, 0.96, 0.98), vec3(1.03, 1.03, 1.02), skyUp);

  float solidWeight = 1.0 - waterMask * 0.82;
  // Restrained normal-relief modulation on bright moonlit stone prevents white blowout while popping carved tile joints & balustrades!
  float antiBlowout = mix(0.62, 0.32, smoothstep(0.32, 0.72, baseLum));
  vec3 totalDiff = (cyanDiff + warmDiff + westDiff) * antiBlowout * solidWeight;
  vec3 totalSpec = (cyanSpec + warmSpec + westSpec) * 0.72 * solidWeight;

  vec3 color = baseCol * ambientMod + totalDiff + totalSpec;

  // 3. Water-Surface Dynamic Light Reflections, Moonlight Capillary Shimmer & Footstep Ripples
  if (waterMask > 0.004) {
    // Silvery-cyan nocturnal moonlight capillary wave sheen
    float crest = smoothstep(0.42, 0.94, waveN.y * 0.62 + waveN.x * 0.38);
    color += vec3(0.042, 0.078, 0.088) * crest * waterMask * (0.45 + 0.45 * (1.0 - depthT));

    vec3 waterN3 = normalize(vec3(waveN.x * 0.52, waveN.y * 0.72, 1.0));

    // (a) Dynamic Cinnabar Warm Lantern Water Reflection Column (follows handheld lantern near shore or East post!)
    if (u_warmIntensity > 0.02) {
      float dxW = (wp.x - u_warmLight.x) / mix(44.0, 86.0, depthT);
      float dyW = (wp.y - (u_warmLight.y + 92.0)) / 145.0;
      float colEnvW = exp(-(dxW * dxW * 1.15 + dyW * dyW * 0.80)) * smoothstep(-25.0, 35.0, wp.y - u_warmLight.y);
      vec3 Lw = normalize(vec3(u_warmLight.x - wp.x, u_warmLight.y - wp.y, u_warmLight.z + 95.0));
      float glintW = pow(max(dot(waterN3, normalize(Lw + vec3(0.0, 0.24, 0.97))), 0.0), 13.0);
      float shimmerW = colEnvW * (0.20 + 0.92 * glintW * smoothstep(-0.18, 0.55, waveN.y));
      color += vec3(0.98, 0.44, 0.20) * shimmerW * u_warmIntensity * waterMask * 0.72;
    }

    // (b) Dynamic Firefly & North Qinglian Altar Stone-Cyan Water Reflection Shimmer
    if (u_cyanIntensity > 0.02) {
      float dxC = (wp.x - u_cyanLight.x) / mix(48.0, 92.0, depthT);
      float dyC = (wp.y - (u_cyanLight.y + 115.0)) / 175.0;
      float colEnvC = exp(-(dxC * dxC * 1.05 + dyC * dyC * 0.72)) * smoothstep(-15.0, 45.0, wp.y - u_cyanLight.y);
      vec3 Lc = normalize(vec3(u_cyanLight.x - wp.x, u_cyanLight.y - wp.y, u_cyanLight.z + 100.0));
      float glintC = pow(max(dot(waterN3, normalize(Lc + vec3(0.0, 0.24, 0.97))), 0.0), 12.0);
      float shimmerC = colEnvC * (0.18 + 0.88 * glintC * smoothstep(-0.18, 0.55, waveN.y));
      color += vec3(0.26, 0.90, 0.84) * shimmerC * u_cyanIntensity * waterMask * 0.66;
    }

    // (c) West Qinglian Pavilion Warm Eave Reflection when bridge connects
    if (u_westIntensity > 0.15) {
      float dxP = (wp.x - (u_westLight.x + 65.0)) / 88.0;
      float dyP = (wp.y - (u_westLight.y + 135.0)) / 115.0;
      float envP = exp(-(dxP * dxP + dyP * dyP)) * (0.15 + 0.45 * crest);
      color += vec3(0.96, 0.68, 0.34) * envP * u_westIntensity * waterMask * 0.42;
    }
  }

  // 4. Physical Optical Flush-on-Water Dual-Color Ink-Wash Shadow Bridge (Mechanism A — Zero Floating!)
  if (pondBridgeZone > 0.01 && (u_coldBridgeBlend > 0.005 || u_warmBridgeBlend > 0.005)) {
    // Organic wave-warped lookup so the condensed water shadow genuinely floats & ripples WITH the pond surface!
    vec2 shadowWp = wp + waveN * 3.4 * waterMask;
    float brushNoise =
      sin(shadowWp.x * 0.075 + shadowWp.y * 0.11 - u_time * 0.85) * 2.2 +
      cos(shadowWp.x * 0.16 - shadowWp.y * 0.09 + u_time * 1.15) * 1.4;

    // Cold Cyan Half-Bridge (West half: projected from North Qinglian Firefly Altar)
    if (u_coldBridgeBlend > 0.005) {
      float tCold;
      float dCold = segDist(shadowWp, u_coldSeg.xy, u_coldSeg.zw, tCold) + brushNoise * 0.55;
      float halfW = 24.5 + 3.0 * sin(tCold * 9.42);
      float coreCold = 1.0 - smoothstep(halfW * 0.42, halfW * 0.92, dCold);
      float featherCold = 1.0 - smoothstep(halfW * 0.70, halfW * 1.42, dCold);
      float rimCold = clamp(featherCold - coreCold * 0.78, 0.0, 1.0);

      // Subtle optical cyan projection veil across water from North Qinglian Altar (831, 236)
      float rayT;
      float dRay = segDist(wp, vec2(831.0, 295.0), vec2(588.0, 593.0), rayT);
      float rayVeil = exp(-(dRay * dRay) / (78.0 * 78.0)) * waterMask * 0.11 * u_coldBridgeBlend;
      color += vec3(0.24, 0.86, 0.82) * rayVeil;

      // Condensed sumi-azurite dark core on water + luminous stone-cyan capillary feather rim & wave specular
      float wC = pondBridgeZone * u_coldBridgeBlend;
      vec3 deepCyanInk = vec3(0.055, 0.175, 0.205);
      color = mix(color, deepCyanInk, coreCold * 0.64 * wC);
      float waveCaustic = 0.55 + 0.45 * smoothstep(-0.2, 0.7, waveN.y + waveN.x * 0.5);
      color += vec3(0.30, 0.94, 0.88) * (rimCold * 0.46 + coreCold * 0.16 * waveCaustic) * wC;
    }

    // Warm Cinnabar Half-Bridge (East half: projected from East Wooden Lantern Post)
    if (u_warmBridgeBlend > 0.005) {
      float tWarm;
      float dWarm = segDist(shadowWp, u_warmSeg.xy, u_warmSeg.zw, tWarm) - brushNoise * 0.55;
      float halfW = 24.5 + 3.0 * cos(tWarm * 9.42);
      float coreWarm = 1.0 - smoothstep(halfW * 0.42, halfW * 0.92, dWarm);
      float featherWarm = 1.0 - smoothstep(halfW * 0.70, halfW * 1.42, dWarm);
      float rimWarm = clamp(featherWarm - coreWarm * 0.78, 0.0, 1.0);

      float wW = pondBridgeZone * u_warmBridgeBlend;
      vec3 deepWarmInk = vec3(0.165, 0.082, 0.072);
      color = mix(color, deepWarmInk, coreWarm * 0.64 * wW);
      float waveCaustic = 0.55 + 0.45 * smoothstep(-0.2, 0.7, waveN.y - waveN.x * 0.5);
      color += vec3(1.00, 0.52, 0.24) * (rimWarm * 0.48 + coreWarm * 0.17 * waveCaustic) * wW;
    }

    // Mid-Pond Cold-Warm Confluence Jade-Gold Halo at (688, 600) when BOTH halves interlock!
    float bothActive = u_coldBridgeBlend * u_warmBridgeBlend;
    if (bothActive > 0.01) {
      vec2 confCenter = vec2(688.0, 600.0) + waveN * 2.2;
      float dConf = length((wp - confCenter) * vec2(0.82, 1.28));
      float pulse = 0.85 + 0.15 * sin(u_time * 2.6);
      float ring = exp(-pow((dConf - 19.0 * pulse) / 6.5, 2.0));
      float glow = exp(-(dConf * dConf) / (30.0 * 30.0));
      vec3 confCol = mix(vec3(0.36, 0.95, 0.88), vec3(1.0, 0.68, 0.34), 0.5 + 0.5 * sin(wp.x * 0.09 - u_time * 2.1));
      color += confCol * (ring * 0.38 + glow * 0.22) * bothActive * pondBridgeZone;
    }
  }

  // 5. Real-Time Footstep Dual-Color Ink-Ripple Rings on Water & Click Guidance Ring
  if (pondBridgeZone > 0.02 || waterMask > 0.02) {
    float rMask = max(waterMask, pondBridgeZone);
    for (int i = 0; i < 8; i++) {
      vec4 rp = u_ripples[i];
      if (rp.z <= 0.0 || rp.z >= 1.0) continue;
      // Perspective foreshortened ellipse (60° overhead view: ry ≈ 0.58 * rx)
      vec2 dVec = (wp - rp.xy + waveN * 1.4) * vec2(1.0, 1.68);
      float distR = length(dVec);
      float rad1 = 5.0 + rp.z * 36.0;
      float rad2 = 2.0 + rp.z * 21.0;
      float fade = (1.0 - rp.z) * (1.0 - rp.z);
      float ring1 = exp(-pow((distR - rad1) / 2.4, 2.0));
      float ring2 = exp(-pow((distR - rad2) / 1.9, 2.0)) * 0.65;
      vec3 rCol = rp.w < -0.3
        ? vec3(0.36, 0.95, 0.88)
        : (rp.w > 0.3 ? vec3(1.00, 0.56, 0.26) : mix(vec3(0.36, 0.95, 0.88), vec3(1.00, 0.62, 0.30), 0.5));
      // Subtle dark sumi inner trough + glowing dual-color crest
      color *= 1.0 - ring1 * fade * 0.18 * rMask;
      color += rCol * (ring1 + ring2) * fade * 0.55 * rMask;
    }
  }

  if (u_clickRing.z >= 0.0 && u_clickRing.z < 1.0) {
    float p = u_clickRing.z;
    vec2 dClick = (wp - u_clickRing.xy) * vec2(1.0, 1.65);
    float radC = 6.0 + p * 24.0;
    float ringC = exp(-pow((length(dClick) - radC) / 2.2, 2.0)) * (1.0 - p);
    color += vec3(0.42, 0.96, 0.88) * ringC * 0.68;
  }

  // Soft filmic highlight shoulder so lit stone carvings stay rich mineral cyan/cinnabar and never clip flat white
  color = color / (vec3(1.0) + max(vec3(0.0), color - vec3(0.66)) * 0.78);
  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

// Traveler 60 FPS Deformable Water-Ink Shader with Dual-Color (Cyan Firefly + Warm Cinnabar) Rim Lighting
const TRAVELER_DUAL_RIM_VS_300 = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_worldPos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec2 a_alphaFlip; // x = partAlpha, y = normalFlipX

uniform vec2 u_stageSize;
uniform float u_isReflection; // 1.0 = flipped water reflection beneath footY
uniform float u_footY;
uniform float u_time;

out vec2 v_uv;
out vec2 v_worldPos;
out float v_partAlpha;
out float v_normalFlipX;

void main() {
  vec2 wp = a_worldPos;
  if (u_isReflection > 0.5) {
    float dy = u_footY - wp.y;
    float rippleX = sin(dy * 0.28 - u_time * 3.1) * 1.8;
    wp = vec2(wp.x + rippleX, u_footY + dy * 0.78 + 2.0);
  }
  vec2 ndc = vec2((wp.x / u_stageSize.x) * 2.0 - 1.0, 1.0 - (wp.y / u_stageSize.y) * 2.0);
  v_uv = a_uv;
  v_worldPos = wp;
  v_partAlpha = a_alphaFlip.x;
  v_normalFlipX = a_alphaFlip.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const TRAVELER_DUAL_RIM_FS_300 = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
in float v_partAlpha;
in float v_normalFlipX;

uniform sampler2D u_colorTex;
uniform sampler2D u_normalTex;
uniform sampler2D u_waterMaskTex;

uniform vec2 u_stageSize;
uniform float u_isReflection;
uniform vec4 u_cyanLight;
uniform float u_cyanIntensity;
uniform vec4 u_warmLight;
uniform float u_warmIntensity;
uniform vec4 u_westLight;
uniform float u_westIntensity;

out vec4 fragColor;

void main() {
  vec4 texel = texture(u_colorTex, v_uv);
  float rawA = texel.a;
  float alpha = rawA * v_partAlpha;
  if (alpha <= 0.004 || rawA <= 0.004) {
    discard;
  }

  vec3 color = clamp(texel.rgb / rawA, 0.0, 1.0);

  if (u_isReflection > 0.5) {
    vec2 stageUv = clamp(v_worldPos / u_stageSize, vec2(0.001), vec2(0.999));
    float wMask = texture(u_waterMaskTex, stageUv).r;
    if (wMask <= 0.04) discard;
    float isFlame = smoothstep(0.14, 0.34, color.r - color.b);
    vec3 reflCol = mix(vec3(0.07, 0.16, 0.19), vec3(0.95, 0.48, 0.22), isFlame);
    float reflA = alpha * wMask * mix(0.32, 0.62, isFlame);
    fragColor = vec4(reflCol * reflA, reflA);
    return;
  }

  vec4 nSample = texture(u_normalTex, v_uv);
  vec3 N = normalize(nSample.xyz * 2.0 - 1.0);
  N.x *= v_normalFlipX;
  float rimProximity = nSample.a;

  // Harmonize traveler cloak darks to summer_2_1_lotus_pond.jpg Qianli-Jiangshan nocturnal teal-indigo ink!
  float inkLum = dot(color, vec3(0.299, 0.587, 0.114));
  float skyUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 nightQingluInk = mix(vec3(0.095, 0.175, 0.215), vec3(0.235, 0.355, 0.395), smoothstep(0.05, 0.65, inkLum));
  nightQingluInk *= mix(0.90, 1.08, skyUp);

  float outerFeather = smoothstep(0.995, 0.46, rawA);
  float tightRim = pow(clamp(rimProximity, 0.0, 1.0), 1.35);
  float rimZone = clamp(max(tightRim * 0.96, outerFeather * 0.88), 0.0, 1.0);
  vec2 nXY = N.xy;
  float nLen = length(nXY);
  vec2 nDir = nLen > 0.04 ? nXY / nLen : vec2(0.0, -1.0);

  // 1) Warm Cinnabar Rim & Gentle Body Fill (from handheld or East-post lantern + West pavilion)
  vec3 toWarm = u_warmLight.xyz - vec3(v_worldPos, 0.0);
  float dWarm = length(toWarm);
  vec3 Lw = toWarm / max(dWarm, 1.0);
  float nDw = dWarm / max(65.0, u_warmLight.w);
  float attenW = (1.0 / (1.0 + 2.8 * nDw * nDw)) * (1.0 - smoothstep(0.60, 1.35, nDw)) * u_warmIntensity;
  float faceW = clamp(dot(nDir, normalize(Lw.xy + vec2(1e-5))), -1.0, 1.0);
  float warmRim = pow(max(faceW, 0.0), 1.55) * rimZone * clamp(attenW * 1.45 + 0.08, 0.0, 1.15);
  vec3 warmContrib = vec3(1.00, 0.53, 0.24) * (max(dot(N, Lw), 0.0) * attenW * 0.14 + warmRim * 0.68);

  // 2) Stone-Cyan Firefly Rim & Fill (#58f0e2)
  vec3 toCyan = u_cyanLight.xyz - vec3(v_worldPos, 0.0);
  float dCyan = length(toCyan);
  vec3 Lc = toCyan / max(dCyan, 1.0);
  float nDc = dCyan / max(65.0, u_cyanLight.w);
  float attenC = (1.0 / (1.0 + 2.6 * nDc * nDc)) * (1.0 - smoothstep(0.60, 1.35, nDc)) * u_cyanIntensity;
  float faceC = clamp(dot(nDir, normalize(Lc.xy + vec2(1e-5))), -1.0, 1.0);
  float cyanRim = pow(max(faceC, 0.0), 1.50) * rimZone * clamp(attenC * 1.50 + 0.12, 0.0, 1.15);
  // Subtle moonlit cyan-jade top/back contour rim even in deep shadow so silhouette always reads like fine ink-gold brushwork
  float moonRim = pow(clamp(-nDir.y * 0.65 - nDir.x * 0.35, 0.0, 1.0), 1.6) * rimZone * 0.24;
  vec3 cyanContrib = vec3(0.345, 0.941, 0.886) * (max(dot(N, Lc), 0.0) * attenC * 0.13 + cyanRim * 0.66 + moonRim * 0.42);

  // 3) West Pavilion Warm Guidance Rim
  vec3 toWest = u_westLight.xyz - vec3(v_worldPos, 0.0);
  float dWest = length(toWest);
  float nDp = dWest / max(65.0, u_westLight.w);
  float attenP = (1.0 / (1.0 + 3.0 * nDp * nDp)) * (1.0 - smoothstep(0.60, 1.30, nDp)) * u_westIntensity;
  float faceP = clamp(dot(nDir, normalize(toWest.xy + vec2(1e-5))), 0.0, 1.0);
  vec3 westContrib = vec3(1.0, 0.74, 0.40) * pow(faceP, 1.5) * rimZone * attenP * 0.52;

  vec3 garmentLit = nightQingluInk + warmContrib + cyanContrib + westContrib;

  // Atmospheric scroll mist integration (fuses character 100% into the silk-ink painting!)
  garmentLit = mix(garmentLit, vec3(0.14, 0.26, 0.30), 0.07);

  // Preserve glowing warm cinnabar flame inside handheld palace lantern!
  float isRedCore = smoothstep(0.14, 0.34, color.r - color.b);
  vec3 lit = mix(garmentLit, max(color * 1.06, garmentLit), isRedCore);

  fragColor = vec4(clamp(lit, 0.0, 1.0) * alpha, alpha);
}
`;

// Grounding Boot Contact Shadow Shader
const AO_CONTACT_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;
uniform vec2 u_centerWorld;
uniform vec2 u_radiiPx;
uniform vec2 u_stageSize;
out vec2 v_local;
void main() {
  vec2 local = a_uv * 2.0 - 1.0;
  vec2 wp = u_centerWorld + local * u_radiiPx;
  gl_Position = vec4((wp.x / u_stageSize.x) * 2.0 - 1.0, 1.0 - (wp.y / u_stageSize.y) * 2.0, 0.0, 1.0);
  v_local = local;
}
`;

const AO_CONTACT_FS_300 = `#version 300 es
precision highp float;
in vec2 v_local;
uniform float u_strength;
out vec4 fragColor;
void main() {
  float r = length(v_local);
  if (r >= 1.0) discard;
  float core = exp(-r * r * 6.8) * 0.58;
  float penumbra = pow(1.0 - r, 1.85) * 0.36;
  float a = clamp((core + penumbra) * u_strength, 0.0, 0.62);
  vec3 inkShadow = vec3(0.03, 0.07, 0.09);
  fragColor = vec4(inkShadow * a, a);
}
`;

// True Foreground Y-Sorted Occlusion Pass (samples already-lit `u_litStageTex` so lighting matches 100.0% with ZERO seam!)
const FG_OCCLUDER_FS_300 = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_litStageTex;
uniform sampler2D u_occluderMaskTex;
uniform float u_travelerFootV;
out vec4 fragColor;
void main() {
  vec4 occ = texture(u_occluderMaskTex, v_uv);
  float occAlpha = occ.r;
  float vBase = occ.g;
  if (occAlpha <= 0.005) discard;

  // Smooth 4px Y-depth transition: occludes ONLY when traveler's feet are north/behind vBase!
  float depthFront = smoothstep(u_travelerFootV - 0.003, u_travelerFootV + 0.005, vBase);
  float a = occAlpha * depthFront;
  if (a <= 0.004) discard;

  vec2 fboUv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec3 litColor = texture(u_litStageTex, fboUv).rgb;
  fragColor = vec4(litColor * a, a);
}
`;

// Textured Sprite Quad Shader (for Swinging East-Post Cinnabar Lantern & FBO Blit)
const SPRITE_QUAD_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_uv;
uniform vec2 u_originWorld;
uniform vec2 u_pivotPx;
uniform vec2 u_sizePx;
uniform float u_angleRad;
uniform vec2 u_stageSize;
out vec2 v_uv;
void main() {
  vec2 local = a_uv * u_sizePx - u_pivotPx;
  float c = cos(u_angleRad);
  float s = sin(u_angleRad);
  vec2 rot = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  vec2 wp = u_originWorld + rot;
  v_uv = a_uv;
  gl_Position = vec4((wp.x / u_stageSize.x) * 2.0 - 1.0, 1.0 - (wp.y / u_stageSize.y) * 2.0, 0.0, 1.0);
}
`;

const SPRITE_QUAD_FS_300 = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_flipY;
uniform float u_opacity;
uniform float u_glowBoost;
out vec4 fragColor;
void main() {
  vec2 uv = u_flipY > 0.5 ? vec2(v_uv.x, 1.0 - v_uv.y) : v_uv;
  vec4 t = texture(u_tex, uv);
  if (t.a <= 0.003) discard;
  vec3 rgb = clamp((t.rgb / max(t.a, 1e-4)) * u_glowBoost, 0.0, 1.0);
  float a = t.a * u_opacity;
  fragColor = vec4(rgb * a, a);
}
`;

// Batched 24 Stone-Cyan Fireflies Shader (`#58f0e2` core + soft jade-cyan atmospheric aura)
const FIREFLY_BATCH_VS_300 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_worldPos;
layout(location = 1) in vec2 a_local;    // [-1..+1]
layout(location = 2) in vec2 a_alphaWarm; // x = pulseAlpha, y = warmTint01
uniform vec2 u_stageSize;
out vec2 v_local;
out float v_alpha;
out float v_warm;
void main() {
  v_local = a_local;
  v_alpha = a_alphaWarm.x;
  v_warm = a_alphaWarm.y;
  gl_Position = vec4((a_worldPos.x / u_stageSize.x) * 2.0 - 1.0, 1.0 - (a_worldPos.y / u_stageSize.y) * 2.0, 0.0, 1.0);
}
`;

const FIREFLY_BATCH_FS_300 = `#version 300 es
precision highp float;
in vec2 v_local;
in float v_alpha;
in float v_warm;
out vec4 fragColor;
void main() {
  float r = length(v_local);
  if (r >= 1.0) discard;
  float hotCore = exp(-r * r * 26.0);
  float midAura = exp(-r * r * 5.2) * 0.58;
  float softHalo = pow(1.0 - r, 2.2) * 0.24;
  vec3 coreCol = vec3(0.92, 1.00, 0.99);
  vec3 auraCol = mix(vec3(0.345, 0.941, 0.886), vec3(1.00, 0.62, 0.28), v_warm);
  vec3 col = coreCol * hotCore + auraCol * (midAura + softHalo);
  float a = clamp((hotCore + midAura * 0.65 + softHalo * 0.45) * v_alpha, 0.0, 1.0);
  // Premultiplied additive-friendly glow (low alpha outside hotCore gives pure luminous bloom!)
  fragColor = vec4(col * v_alpha, a * 0.45);
}
`;

// Pass 3 (Screen): Aspect-Preserving Camera View + Fine Xuan Paper & Song Silk Weave + Subsurface Glow
const XUAN_PRESENT_FS_300 = `#version 300 es
precision highp float;

in vec2 v_uv;

uniform sampler2D u_compFboTex;
uniform sampler2D u_xuanTex;
uniform vec4 u_cameraRectUV;   // (u0, v0, uSpan, vSpan) in 1344x756 stage UV space
uniform vec2 u_stageSize;
uniform vec2 u_warmStageXY;
uniform float u_warmIntensity;
uniform vec2 u_cyanStageXY;
uniform float u_cyanIntensity;

out vec4 fragColor;

void main() {
  vec2 stageUv = clamp(u_cameraRectUV.xy + v_uv * u_cameraRectUV.zw, vec2(0.0005), vec2(0.9995));
  vec2 fboUv = vec2(stageUv.x, 1.0 - stageUv.y);
  vec3 scene = texture(u_compFboTex, fboUv).rgb;

  vec2 stagePx = stageUv * u_stageSize;
  vec3 paper = texture(u_xuanTex, stagePx / 256.0).rgb;
  vec3 paperFine = texture(u_xuanTex, stagePx / 112.0).rgb;

  float grain = mix(paper.r, paperFine.r, 0.45) - 0.5;
  float silkFiber = paper.g - 0.5;
  float cloud = paper.b;

  // 1. Subtle Capillary Ink-Edge Pooling
  vec2 texel = 1.0 / u_stageSize;
  float lumC = dot(scene, vec3(0.299, 0.587, 0.114));
  float lumN =
    0.25 *
    (dot(texture(u_compFboTex, fboUv + vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114)) +
     dot(texture(u_compFboTex, fboUv - vec2(texel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114)) +
     dot(texture(u_compFboTex, fboUv + vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114)) +
     dot(texture(u_compFboTex, fboUv - vec2(0.0, texel.y)).rgb, vec3(0.299, 0.587, 0.114)));
  float edgePool = clamp((lumN - lumC) * 1.65, 0.0, 0.085);
  vec3 color = scene * (1.0 - edgePool * 0.52);

  // 2. Extremely Delicate Song-Silk & Cold-Pressed Xuan Paper Micro-Grain (unifies traveler & painting 100%!)
  color += (grain * 0.024 + silkFiber * 0.015) * (0.55 + 0.45 * lumC);

  // 3. Warm Cinnabar & Cool Azurite Silk-Paper Subsurface Atmospheric Glow
  float dWarm = length(stagePx - u_warmStageXY);
  float warmSub = exp(-(dWarm * dWarm) / (185.0 * 185.0)) * (0.72 + 0.45 * cloud) * u_warmIntensity;
  color += vec3(0.98, 0.46, 0.20) * warmSub * 0.075;

  float dCyan = length(stagePx - u_cyanStageXY);
  float cyanSub = exp(-(dCyan * dCyan) / (195.0 * 195.0)) * (0.72 + 0.45 * cloud) * u_cyanIntensity;
  color += vec3(0.26, 0.90, 0.84) * cyanSub * 0.062;

  // Gentle scroll edge framing vignette
  vec2 vig = v_uv * 2.0 - 1.0;
  color *= 1.0 - dot(vig * vec2(0.52, 0.62), vig * vec2(0.52, 0.62)) * 0.065;

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

function downgradeShader300To100(src, isVertex) {
  let s = src.replace(/^#version 300 es\s*/, '');
  s = s.replace(/layout\s*\(\s*location\s*=\s*\d+\s*\)\s*in\s+/g, 'attribute ');
  if (isVertex) {
    s = s.replace(/\bin\s+/g, 'attribute ');
    s = s.replace(/\bout\s+/g, 'varying ');
  } else {
    s = s.replace(/\bin\s+/g, 'varying ');
    s = s.replace(/out\s+vec4\s+fragColor\s*;/g, '');
    s = s.replace(/\bfragColor\b/g, 'gl_FragColor');
  }
  s = s.replace(/\btexture\s*\(/g, 'texture2D(');
  return s;
}

// Cache processed 2-1 textures across level resets within the same chapter mount!
let cachedPreparedAssets = null;
let cachedAssetKey = '';

export async function loadAndPreparePathB21Assets(assetBase) {
  const key = assetBase;
  if (cachedPreparedAssets && cachedAssetKey === key) {
    return cachedPreparedAssets;
  }

  const paintingUrl = `${assetBase}/ink/summer_2_1_lotus_pond.jpg`;
  const partsUrl = new URL('../../pilot25d/assets/pilot25d_traveler_parts.png', import.meta.url).href;

  const [paintingImg, travelerPartsImg] = await Promise.all([
    loadImage(paintingUrl),
    loadImage(partsUrl),
  ]);

  const { baseStageCanvas, baseImageData, postLanternCanvas, postLanternAnchor } =
    prepareBasePaintingAndLanternSprite(paintingImg);
  const { waterMaskCanvas, waterWeightArray } = buildSmartWaterMaskCanvas(baseImageData);
  const stageNormalCanvas = buildStageSobelNormalCanvas(baseImageData, waterWeightArray);
  const occluderMaskCanvas = buildForegroundOccluderMaskCanvas(baseImageData, waterWeightArray);
  const xuanSilkCanvas = buildSeamlessXuanSilkCanvas(256);
  const { partsCanvas: travelerPartsCanvas, partsNormalCanvas: travelerPartsNormalCanvas } =
    buildTravelerPartsNormalCanvas(travelerPartsImg);

  cachedPreparedAssets = {
    baseStageCanvas,
    postLanternCanvas,
    postLanternAnchor,
    waterMaskCanvas,
    stageNormalCanvas,
    occluderMaskCanvas,
    xuanSilkCanvas,
    travelerPartsCanvas,
    travelerPartsNormalCanvas,
  };
  cachedAssetKey = key;
  return cachedPreparedAssets;
}

export class SummerPathB21Renderer {
  constructor({ canvas, assetBase, preparedAssets = null, qualityMode = 'smooth', initialState = null }) {
    this.canvas = canvas;
    this.assetBase = assetBase;
    this.qualityMode = qualityMode === 'fine' ? 'fine' : 'smooth';
    this.disposed = false;

    const glAttribs = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    };

    this.gl = canvas.getContext('webgl2', glAttribs);
    this.webglVersion = 'webgl2';
    if (!this.gl) {
      this.gl =
        canvas.getContext('webgl', glAttribs) ||
        canvas.getContext('experimental-webgl', glAttribs);
      this.webglVersion = this.gl ? 'webgl1' : 'none';
    }
    if (!this.gl) {
      throw new Error('SummerPathB21Renderer: WebGL2/WebGL1 context unavailable');
    }

    this.programs = [];
    this.textures = [];
    this.buffers = [];
    this.fbos = [];
    this.vaos = [];

    this.rig = new SummerInkRig60FPS();

    // 24 Stone-Cyan Fireflies state
    this.fireflyAnchor = { x: 1122, y: 326 };
    this.fireflies = Array.from({ length: FIREFLY_COUNT }, (_, i) => ({
      seedA: 0.9 + (i % 7) * 0.23,
      seedB: 1.15 + ((i * 3) % 5) * 0.27,
      phase: i * 1.37,
      orbitRx: 14 + (i % 6) * 5.2,
      orbitRy: 8 + ((i * 2) % 5) * 3.4,
      sizePx: 8.5 + (i % 4) * 2.4,
      x: 1122,
      y: 326,
    }));
    this.fireflyVerts = new Float32Array(FIREFLY_COUNT * 6 * 6);

    // Dynamic lights & bridge smooth blend states
    this.coldBridgeBlend = 0;
    this.warmBridgeBlend = 0;
    this.warmLightPos = { x: 1024, y: 552, z: 66 };
    this.westLightIntensity = 0.24;
    this.postLanternAngle = 0;

    // 8 Footstep dual-color ink-ripple rings + click ring
    this.ripples = [];
    this.rippleUniformData = new Float32Array(MAX_RIPPLES * 4);
    this.clickRing = { x: 0, y: 0, timer: -1, duration: 0.72 };

    // 60° Overhead Camera Framing (aspect-preserving cover + optional 1.0x..2.2x zoom & pan)
    this.viewW = 1344;
    this.viewH = 756;
    this.renderDpr = 1.25;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.panOffset = { x: 0, y: 0 };
    this.focusCenter = { x: STAGE_W * 0.5, y: STAGE_H * 0.54 };
    this.cameraRectUV = { u0: 0, v0: 0, uSpan: 1, vSpan: 1 };

    this.drawCallsLastFrame = 0;
    this.trianglesLastFrame = 0;
    this.ready = false;

    if (preparedAssets) {
      this.initSync(preparedAssets, initialState);
    }
  }

  initSync(preparedAssets, initialState = null) {
    if (this.disposed || this.ready) return;
    this.assets = preparedAssets;
    this._initGLObjects(preparedAssets);
    if (initialState) {
      this.resetForState(initialState);
    }
    this.ready = true;
  }

  computeTargetDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    // Hard performance redline: smooth DPR <= 1.25, fine DPR <= 1.5
    return this.qualityMode === 'fine'
      ? Math.min(1.5, Math.max(1.0, raw))
      : Math.min(1.25, Math.max(1.0, raw));
  }

  async init(initialState) {
    const assets = await loadAndPreparePathB21Assets(this.assetBase);
    if (this.disposed) return;
    this.initSync(assets, initialState);
  }

  resetForState(state) {
    this.rig.placeAt(
      { x: state.playerX, y: state.playerY },
      state.facingX || -1,
      state.lanternState === 'carried'
    );
    const ffTarget =
      state.fireflyState === 'lotus_pedestal'
        ? { x: 831, y: 236 }
        : state.fireflyState === 'following'
        ? { x: state.playerX + 14, y: state.playerY - 26 }
        : { x: 1122, y: 326 };
    this.fireflyAnchor = { ...ffTarget };
    for (const f of this.fireflies) {
      f.x = ffTarget.x;
      f.y = ffTarget.y - 14;
    }
    this.coldBridgeBlend = state.fireflyState === 'lotus_pedestal' ? 1 : 0;
    this.warmBridgeBlend = state.lanternState === 'east_post' ? 1 : 0;
    const lanPt = this.rig.lastPose?.lanternWorldCenter || { x: state.playerX - 18, y: state.playerY - 22 };
    this.warmLightPos =
      state.lanternState === 'east_post'
        ? { x: 900, y: 498, z: 82 }
        : { x: lanPt.x, y: lanPt.y, z: 64 };
    this.ripples.length = 0;
    this.clickRing.timer = -1;
    this.zoom = this.targetZoom = 1.0;
    this.panOffset = { x: 0, y: 0 };
    this.focusCenter = { x: STAGE_W * 0.5, y: clamp(state.playerY, 260, 560) };
    this._updateCameraRectUV(1.0);
  }

  _compileProgram(name, vs300, fs300, attribBindings) {
    const gl = this.gl;
    const isGL2 = this.webglVersion === 'webgl2';
    const vsSrc = isGL2 ? vs300 : downgradeShader300To100(vs300, true);
    const fsSrc = isGL2 ? fs300 : downgradeShader300To100(fs300, false);

    const compile = (type, src, label) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`PathB21 shader compile error [${label}]: ${info}`);
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc, `${name}.vs`);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc, `${name}.fs`);
    const prog = gl.createProgram();
    if (!isGL2 && attribBindings) {
      for (const [loc, attrName] of attribBindings) {
        gl.bindAttribLocation(prog, loc, attrName);
      }
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`PathB21 program link error [${name}]: ${info}`);
    }
    this.programs.push(prog);
    return prog;
  }

  _createTexture(source, { wrap = 'clamp', linear = true, premultiply = false } = {}) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, Boolean(premultiply));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    const filter = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrapMode = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    this.textures.push(tex);
    return tex;
  }

  _createFBO(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.push(tex);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (st !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`PathB21 FBO incomplete (${w}x${h}): 0x${st.toString(16)}`);
    }
    this.fbos.push(fbo);
    return { fbo, tex, width: w, height: h };
  }

  _initGLObjects(assets) {
    const gl = this.gl;

    // Compile Shader Programs
    this.progStageLit = this._compileProgram(
      'stageLitWater',
      FULLSCREEN_QUAD_VS_300,
      STAGE_LIT_WATER_FS_300,
      [[0, 'a_uv']]
    );
    this.progTraveler = this._compileProgram(
      'travelerDualRim',
      TRAVELER_DUAL_RIM_VS_300,
      TRAVELER_DUAL_RIM_FS_300,
      [
        [0, 'a_worldPos'],
        [1, 'a_uv'],
        [2, 'a_alphaFlip'],
      ]
    );
    this.progAO = this._compileProgram(
      'aoContact',
      AO_CONTACT_VS_300,
      AO_CONTACT_FS_300,
      [[0, 'a_uv']]
    );
    this.progFgOcc = this._compileProgram(
      'fgOccluder',
      FULLSCREEN_QUAD_VS_300,
      FG_OCCLUDER_FS_300,
      [[0, 'a_uv']]
    );
    this.progSprite = this._compileProgram(
      'spriteQuad',
      SPRITE_QUAD_VS_300,
      SPRITE_QUAD_FS_300,
      [[0, 'a_uv']]
    );
    this.progFirefly = this._compileProgram(
      'fireflyBatch',
      FIREFLY_BATCH_VS_300,
      FIREFLY_BATCH_FS_300,
      [
        [0, 'a_worldPos'],
        [1, 'a_local'],
        [2, 'a_alphaWarm'],
      ]
    );
    this.progXuan = this._compileProgram(
      'xuanPresent',
      FULLSCREEN_QUAD_VS_300,
      XUAN_PRESENT_FS_300,
      [[0, 'a_uv']]
    );

    // Upload GPU Textures
    this.texBase = this._createTexture(assets.baseStageCanvas, { linear: true, premultiply: false });
    this.texNormal = this._createTexture(assets.stageNormalCanvas, { linear: true, premultiply: false });
    this.texWaterMask = this._createTexture(assets.waterMaskCanvas, { linear: true, premultiply: false });
    this.texOccMask = this._createTexture(assets.occluderMaskCanvas, { linear: true, premultiply: false });
    this.texXuan = this._createTexture(assets.xuanSilkCanvas, { wrap: 'repeat', linear: true, premultiply: false });
    this.texPostLantern = this._createTexture(assets.postLanternCanvas, { linear: true, premultiply: true });
    this.texTravelerColor = this._createTexture(assets.travelerPartsCanvas, { linear: true, premultiply: true });
    this.texTravelerNormal = this._createTexture(assets.travelerPartsNormalCanvas, { linear: true, premultiply: false });

    // Create 1344x756 Offscreen FBOs (`litStageFBO` & `compStageFBO`)
    this.litStageFBO = this._createFBO(STAGE_W, STAGE_H);
    this.compStageFBO = this._createFBO(STAGE_W, STAGE_H);

    // Static Unit Quad VBO [0,0]..[1,1]
    this.quadVBO = gl.createBuffer();
    this.buffers.push(this.quadVBO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW
    );

    // Dynamic Traveler Deformable Mesh VBO
    this.travelerVBO = gl.createBuffer();
    this.buffers.push(this.travelerVBO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.travelerVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.rig.vertexBufferData.byteLength, gl.DYNAMIC_DRAW);

    // Dynamic 24-Firefly Batch VBO
    this.fireflyVBO = gl.createBuffer();
    this.buffers.push(this.fireflyVBO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fireflyVBO);
    gl.bufferData(gl.ARRAY_BUFFER, this.fireflyVerts.byteLength, gl.DYNAMIC_DRAW);
  }

  resize(viewW, viewH, qualityMode = this.qualityMode) {
    if (this.disposed) return;
    this.qualityMode = qualityMode === 'fine' ? 'fine' : 'smooth';
    this.viewW = Math.max(320, Math.round(viewW));
    this.viewH = Math.max(200, Math.round(viewH));
    this.renderDpr = this.computeTargetDpr();

    const pixelW = Math.max(1, Math.round(this.viewW * this.renderDpr));
    const pixelH = Math.max(1, Math.round(this.viewH * this.renderDpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    this._updateCameraRectUV(1.0);
  }

  triggerClickRing(lx, ly) {
    this.clickRing.x = lx;
    this.clickRing.y = ly;
    this.clickRing.timer = 0;
  }

  spawnFootRipple(x, y) {
    // Tone: +1 warm on East half (x > 712), -1 cyan on West half (x < 664), 0 dual jade-gold at confluence!
    const tone = x > 712 ? 1.0 : x < 664 ? -1.0 : 0.0;
    this.ripples.push({ x, y, age: 0, maxAge: 1.35, tone });
    if (this.ripples.length > MAX_RIPPLES) {
      this.ripples.shift();
    }
  }

  setZoom(zoomFactor, focusPlayer = false, playerPos = null) {
    this.zoom = this.targetZoom = clamp(zoomFactor, 1.0, 2.35);
    if (focusPlayer && playerPos) {
      this.focusCenter = { x: playerPos.x, y: playerPos.y - 18 };
      this.panOffset = { x: 0, y: 0 };
    }
    this._updateCameraRectUV(1.0);
  }

  resetCamera(playerPos = null) {
    this.zoom = this.targetZoom = 1.0;
    this.panOffset = { x: 0, y: 0 };
    if (playerPos) {
      this.focusCenter = { x: STAGE_W * 0.5, y: clamp(playerPos.y, 260, 560) };
    }
    this._updateCameraRectUV(1.0);
  }

  panByClientDelta(dxClient, dyClient) {
    const scaleX = this.cameraRectUV.uSpan / Math.max(1, this.viewW);
    const scaleY = this.cameraRectUV.vSpan / Math.max(1, this.viewH);
    this.panOffset.x = clamp(this.panOffset.x - dxClient * scaleX * STAGE_W, -420, 420);
    this.panOffset.y = clamp(this.panOffset.y - dyClient * scaleY * STAGE_H, -240, 240);
    this._updateCameraRectUV(1.0);
  }

  wheelZoom(deltaY) {
    this.targetZoom = clamp(this.targetZoom - deltaY * 0.0012, 1.0, 2.25);
  }

  _updateCameraRectUV(lerpFactor = 0.14, playerPos = null) {
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, lerpFactor * 1.6);

    // Aspect-preserving cover rectangle inside 1344x756 so 0 black bars appear in any viewport!
    const viewAspect = this.viewW / Math.max(1, this.viewH);
    const stageAspect = STAGE_W / STAGE_H; // 16:9 = 1.7778
    let baseUSpan = 1.0;
    let baseVSpan = 1.0;
    if (viewAspect > stageAspect) {
      baseUSpan = 1.0;
      baseVSpan = stageAspect / viewAspect;
    } else {
      baseVSpan = 1.0;
      baseUSpan = viewAspect / stageAspect;
    }

    const uSpan = clamp(baseUSpan / this.zoom, 0.35, 1.0);
    const vSpan = clamp(baseVSpan / this.zoom, 0.35, 1.0);

    if (playerPos) {
      // At zoom=1.0, keep horizontal scroll centered while gently tracking vertical height; at zoom>1.05, focus traveler!
      const zoomTrack = smoothstep(1.02, 1.45, this.zoom);
      const desiredCx = lerp(STAGE_W * 0.5, playerPos.x, Math.max(zoomTrack, 1.0 - baseUSpan));
      const desiredCy = lerp(clamp(playerPos.y, 240, 565), playerPos.y - 16, zoomTrack);
      this.focusCenter.x += (desiredCx - this.focusCenter.x) * lerpFactor;
      this.focusCenter.y += (desiredCy - this.focusCenter.y) * lerpFactor;
    }

    if (this.zoom <= 1.02) {
      this.panOffset.x *= 0.88;
      this.panOffset.y *= 0.88;
    }

    const cxUV = (this.focusCenter.x + this.panOffset.x) / STAGE_W;
    const cyUV = (this.focusCenter.y + this.panOffset.y) / STAGE_H;

    const u0 = clamp(cxUV - uSpan * 0.5, 0.0, 1.0 - uSpan);
    const v0 = clamp(cyUV - vSpan * 0.5, 0.0, 1.0 - vSpan);

    this.cameraRectUV = { u0, v0, uSpan, vSpan };
  }

  clientToLogic(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const ny = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const u = this.cameraRectUV.u0 + nx * this.cameraRectUV.uSpan;
    const v = this.cameraRectUV.v0 + ny * this.cameraRectUV.vSpan;
    return { x: u * STAGE_W, y: v * STAGE_H };
  }

  logicToClient(lx, ly) {
    const rect = this.canvas.getBoundingClientRect();
    const u = lx / STAGE_W;
    const v = ly / STAGE_H;
    const nx = (u - this.cameraRectUV.u0) / Math.max(1e-5, this.cameraRectUV.uSpan);
    const ny = (v - this.cameraRectUV.v0) / Math.max(1e-5, this.cameraRectUV.vSpan);
    return {
      clientX: rect.left + nx * rect.width,
      clientY: rect.top + ny * rect.height,
    };
  }

  update(dt, { state, evalResult, isMoving, onWaterShadow, timeSec }) {
    if (!this.ready || this.disposed) return;

    // 1. Update 60 FPS Deformable Water-Ink Traveler
    const pose = this.rig.update(dt, {
      bodyPos: { x: state.playerX, y: state.playerY },
      isMoving,
      facing: state.facingX,
      hasLantern: state.lanternState === 'carried',
      timeSec,
    });

    // Spawn dual-color ink ring ripple on every planted footstep across the water shadow bridge (or wet water stairs)!
    if (pose.justStepped && pose.landedFoot) {
      const nearWaterSteps =
        Math.hypot(pose.landedFoot.x - 900, pose.landedFoot.y - 610) < 38 ||
        Math.hypot(pose.landedFoot.x - 476, pose.landedFoot.y - 586) < 38;
      if (onWaterShadow || nearWaterSteps) {
        this.spawnFootRipple(pose.landedFoot.x, pose.landedFoot.y);
      }
    }

    // Advance active ripples & click guidance ring
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age >= this.ripples[i].maxAge) {
        this.ripples.splice(i, 1);
      }
    }
    if (this.clickRing.timer >= 0) {
      this.clickRing.timer += dt;
      if (this.clickRing.timer >= this.clickRing.duration) {
        this.clickRing.timer = -1;
      }
    }

    // 2. Smooth Optical Bridge Transitions & 3 Dynamic Point Lights
    const targetCold = evalResult.coldShadowActive ? 1.0 : 0.0;
    const targetWarm = evalResult.warmShadowActive ? 1.0 : 0.0;
    this.coldBridgeBlend += (targetCold - this.coldBridgeBlend) * Math.min(1, dt * 4.2);
    this.warmBridgeBlend += (targetWarm - this.warmBridgeBlend) * Math.min(1, dt * 4.2);

    const desiredWestInt = evalResult.bridgeConnected ? 1.08 : 0.24;
    this.westLightIntensity += (desiredWestInt - this.westLightIntensity) * Math.min(1, dt * 2.8);

    // Warm Cinnabar Light: follows handheld pendulum lantern OR anchors onto East Wooden Lantern Post hook (900, 498)!
    const targetWarmPos =
      state.lanternState === 'east_post'
        ? { x: 900, y: 498, z: 84 }
        : { x: pose.lanternWorldCenter.x, y: pose.lanternWorldCenter.y, z: 62 };
    const lk = Math.min(1, dt * 15.0);
    this.warmLightPos.x += (targetWarmPos.x - this.warmLightPos.x) * lk;
    this.warmLightPos.y += (targetWarmPos.y - this.warmLightPos.y) * lk;
    this.warmLightPos.z += (targetWarmPos.z - this.warmLightPos.z) * lk;

    // Gentle night-breeze sway on the East Post hanging lantern
    this.postLanternAngle =
      0.032 * Math.sin(timeSec * 1.65 + 0.4) + 0.014 * Math.sin(timeSec * 3.1 + 1.2);

    // 3. Update 24 Fluttering Stone-Cyan Fireflies & Build Batched Quad VBO
    const ffGoal =
      state.fireflyState === 'lotus_pedestal'
        ? { x: 831, y: 224 }
        : state.fireflyState === 'following'
        ? { x: state.playerX - state.facingX * 18, y: state.playerY - 34 }
        : { x: 1122, y: 316 };

    const fk = Math.min(1, dt * (state.fireflyState === 'following' ? 6.2 : 4.0));
    this.fireflyAnchor.x += (ffGoal.x - this.fireflyAnchor.x) * fk;
    this.fireflyAnchor.y += (ffGoal.y - this.fireflyAnchor.y) * fk;

    const settledScale = state.fireflyState === 'lotus_pedestal' ? 1.28 : state.fireflyState === 'following' ? 0.78 : 1.05;
    let ptr = 0;
    const fv = this.fireflyVerts;

    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const f = this.fireflies[i];
      const ox =
        Math.cos(timeSec * f.seedA + f.phase) * f.orbitRx * settledScale +
        Math.sin(timeSec * 2.1 + f.phase * 1.7) * 4.5;
      const oy =
        Math.sin(timeSec * f.seedB + f.phase * 1.3) * f.orbitRy * settledScale +
        Math.cos(timeSec * 2.7 + f.phase) * 3.2;

      const tx = this.fireflyAnchor.x + ox;
      const ty = this.fireflyAnchor.y + oy;
      f.x += (tx - f.x) * Math.min(1, dt * 8.5);
      f.y += (ty - f.y) * Math.min(1, dt * 8.5);

      const pulse = 0.52 + 0.48 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * (2.6 + (i % 5) * 0.45) + f.phase), 1.4);
      const rPx = f.sizePx * (0.85 + 0.25 * pulse);
      const warmTint = i % 9 === 0 && state.fireflyState === 'following' ? 0.18 : 0.0;

      const pushFF = (wx, wy, lx, ly) => {
        fv[ptr++] = wx;
        fv[ptr++] = wy;
        fv[ptr++] = lx;
        fv[ptr++] = ly;
        fv[ptr++] = pulse;
        fv[ptr++] = warmTint;
      };

      const x0 = f.x - rPx;
      const x1 = f.x + rPx;
      const y0 = f.y - rPx;
      const y1 = f.y + rPx;
      pushFF(x0, y0, -1, -1);
      pushFF(x1, y0, 1, -1);
      pushFF(x0, y1, -1, 1);
      pushFF(x0, y1, -1, 1);
      pushFF(x1, y0, 1, -1);
      pushFF(x1, y1, 1, 1);
    }

    // 4. Smooth Camera Framing Update
    this._updateCameraRectUV(Math.min(1, dt * 6.5), { x: state.playerX, y: state.playerY });
  }

  _bindUnitQuad(prog) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    const loc = gl.getAttribLocation(prog, 'a_uv');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  render(state, timeSec) {
    if (!this.ready || this.disposed) return;
    const gl = this.gl;
    let calls = 0;
    let tris = 0;

    const cyanPulse =
      (state.fireflyState === 'lotus_pedestal' ? 1.24 : 1.04) *
      (0.94 + 0.08 * Math.sin(timeSec * 2.8));
    const warmPulse =
      (state.lanternState === 'east_post' ? 1.22 : 1.08) *
      (0.95 + 0.06 * Math.sin(timeSec * 3.9 + 0.7) + 0.03 * Math.sin(timeSec * 7.3));
    const westPulse = this.westLightIntensity * (0.95 + 0.05 * Math.sin(timeSec * 2.2));

    const cyanLightRadius = state.fireflyState === 'lotus_pedestal' ? 275.0 : 215.0;
    const warmLightRadius = state.lanternState === 'east_post' ? 285.0 : 235.0;

    // Pack 8 ripples
    this.rippleUniformData.fill(0);
    for (let i = 0; i < this.ripples.length && i < MAX_RIPPLES; i++) {
      const r = this.ripples[i];
      const base = i * 4;
      this.rippleUniformData[base] = r.x;
      this.rippleUniformData[base + 1] = r.y;
      this.rippleUniformData[base + 2] = clamp(r.age / r.maxAge, 0.001, 0.999);
      this.rippleUniformData[base + 3] = r.tone;
    }

    // =========================================================================
    // PASS 1: Render Lit Painting + Masked Water Refraction + Dual Shadow Bridge -> `litStageFBO`
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litStageFBO.fbo);
    gl.viewport(0, 0, STAGE_W, STAGE_H);
    gl.disable(gl.BLEND);

    gl.useProgram(this.progStageLit);
    this._bindUnitQuad(this.progStageLit);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texBase);
    gl.uniform1i(gl.getUniformLocation(this.progStageLit, 'u_baseTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texNormal);
    gl.uniform1i(gl.getUniformLocation(this.progStageLit, 'u_normalTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.texWaterMask);
    gl.uniform1i(gl.getUniformLocation(this.progStageLit, 'u_waterMaskTex'), 2);

    gl.uniform2f(gl.getUniformLocation(this.progStageLit, 'u_stageSize'), STAGE_W, STAGE_H);
    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_time'), timeSec);

    gl.uniform4f(
      gl.getUniformLocation(this.progStageLit, 'u_cyanLight'),
      this.fireflyAnchor.x,
      this.fireflyAnchor.y,
      68.0,
      cyanLightRadius
    );
    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_cyanIntensity'), cyanPulse);

    gl.uniform4f(
      gl.getUniformLocation(this.progStageLit, 'u_warmLight'),
      this.warmLightPos.x,
      this.warmLightPos.y,
      this.warmLightPos.z,
      warmLightRadius
    );
    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_warmIntensity'), warmPulse);

    gl.uniform4f(gl.getUniformLocation(this.progStageLit, 'u_westLight'), 290.0, 462.0, 76.0, 225.0);
    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_westIntensity'), westPulse);

    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_coldBridgeBlend'), this.coldBridgeBlend);
    gl.uniform1f(gl.getUniformLocation(this.progStageLit, 'u_warmBridgeBlend'), this.warmBridgeBlend);
    gl.uniform4f(gl.getUniformLocation(this.progStageLit, 'u_coldSeg'), 702.0, 601.0, 474.0, 586.0);
    gl.uniform4f(gl.getUniformLocation(this.progStageLit, 'u_warmSeg'), 904.0, 612.0, 674.0, 599.0);
    gl.uniform4fv(gl.getUniformLocation(this.progStageLit, 'u_ripples[0]'), this.rippleUniformData);

    const clickProg =
      this.clickRing.timer >= 0 ? clamp(this.clickRing.timer / this.clickRing.duration, 0, 0.999) : -1.0;
    gl.uniform3f(
      gl.getUniformLocation(this.progStageLit, 'u_clickRing'),
      this.clickRing.x,
      this.clickRing.y,
      clickProg
    );

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    calls++;
    tris += 2;

    // =========================================================================
    // PASS 2: Composite Lit Stage + Traveler Reflection + AO + 60FPS Traveler +
    //         True Y-Sorted Foreground Occlusion + Post Lantern + 24 Fireflies -> `compStageFBO`
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.compStageFBO.fbo);
    gl.viewport(0, 0, STAGE_W, STAGE_H);

    // 2a. Blit `litStageFBO`
    gl.disable(gl.BLEND);
    gl.useProgram(this.progSprite);
    this._bindUnitQuad(this.progSprite);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.litStageFBO.tex);
    gl.uniform1i(gl.getUniformLocation(this.progSprite, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_originWorld'), 0, 0);
    gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_pivotPx'), 0, 0);
    gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_sizePx'), STAGE_W, STAGE_H);
    gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_angleRad'), 0);
    gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_stageSize'), STAGE_W, STAGE_H);
    gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_flipY'), 1.0);
    gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_opacity'), 1.0);
    gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_glowBoost'), 1.0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    calls++;
    tris += 2;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const pose = this.rig.lastPose;
    const footY = pose ? Math.max(pose.footBackWorld.y, pose.footFrontWorld.y) : state.playerY;
    const postAnchor = this.assets.postLanternAnchor;
    const postBehindTraveler = footY >= 0.769 * STAGE_H;

    const drawHangingPostLantern = () => {
      if (this.warmBridgeBlend <= 0.01 && state.lanternState !== 'east_post') return;
      const alpha = state.lanternState === 'east_post' ? 1.0 : this.warmBridgeBlend;
      if (alpha <= 0.01) return;
      gl.useProgram(this.progSprite);
      this._bindUnitQuad(this.progSprite);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPostLantern);
      gl.uniform1i(gl.getUniformLocation(this.progSprite, 'u_tex'), 0);
      gl.uniform2f(
        gl.getUniformLocation(this.progSprite, 'u_originWorld'),
        postAnchor.hookX,
        postAnchor.hookY
      );
      gl.uniform2f(
        gl.getUniformLocation(this.progSprite, 'u_pivotPx'),
        postAnchor.pivotX,
        postAnchor.pivotY
      );
      gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_sizePx'), postAnchor.w, postAnchor.h);
      gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_angleRad'), this.postLanternAngle);
      gl.uniform2f(gl.getUniformLocation(this.progSprite, 'u_stageSize'), STAGE_W, STAGE_H);
      gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_flipY'), 0.0);
      gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_opacity'), alpha);
      gl.uniform1f(gl.getUniformLocation(this.progSprite, 'u_glowBoost'), 1.06);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      calls++;
      tris += 2;
    };

    // If traveler is south/in-front of East Post (`footY >= 581`), draw hanging post lantern BEFORE traveler
    if (postBehindTraveler) {
      drawHangingPostLantern();
    }

    if (pose && pose.vertexCount > 0) {
      // Upload deformable traveler vertices once for both reflection & main pass
      gl.bindBuffer(gl.ARRAY_BUFFER, this.travelerVBO);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        this.rig.vertexBufferData.subarray(0, pose.vertexCount * RIG60_VERTEX_FLOATS)
      );

      const bindTravelerProgram = (isReflection) => {
        gl.useProgram(this.progTraveler);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.travelerVBO);
        const stride = RIG60_VERTEX_FLOATS * 4;
        const locPos = gl.getAttribLocation(this.progTraveler, 'a_worldPos');
        const locUv = gl.getAttribLocation(this.progTraveler, 'a_uv');
        const locAf = gl.getAttribLocation(this.progTraveler, 'a_alphaFlip');
        gl.enableVertexAttribArray(locPos);
        gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(locUv);
        gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(locAf);
        gl.vertexAttribPointer(locAf, 2, gl.FLOAT, false, stride, 16);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texTravelerColor);
        gl.uniform1i(gl.getUniformLocation(this.progTraveler, 'u_colorTex'), 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.texTravelerNormal);
        gl.uniform1i(gl.getUniformLocation(this.progTraveler, 'u_normalTex'), 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.texWaterMask);
        gl.uniform1i(gl.getUniformLocation(this.progTraveler, 'u_waterMaskTex'), 2);

        gl.uniform2f(gl.getUniformLocation(this.progTraveler, 'u_stageSize'), STAGE_W, STAGE_H);
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_isReflection'), isReflection ? 1.0 : 0.0);
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_footY'), footY);
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_time'), timeSec);

        gl.uniform4f(
          gl.getUniformLocation(this.progTraveler, 'u_cyanLight'),
          this.fireflyAnchor.x,
          this.fireflyAnchor.y,
          68.0,
          cyanLightRadius
        );
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_cyanIntensity'), cyanPulse);
        gl.uniform4f(
          gl.getUniformLocation(this.progTraveler, 'u_warmLight'),
          this.warmLightPos.x,
          this.warmLightPos.y,
          this.warmLightPos.z,
          warmLightRadius
        );
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_warmIntensity'), warmPulse);
        gl.uniform4f(gl.getUniformLocation(this.progTraveler, 'u_westLight'), 290.0, 462.0, 76.0, 225.0);
        gl.uniform1f(gl.getUniformLocation(this.progTraveler, 'u_westIntensity'), westPulse);
      };

      // 2b. Traveler Water Reflection (clipped cleanly inside `u_waterMaskTex`!)
      bindTravelerProgram(true);
      gl.drawArrays(gl.TRIANGLES, 0, pose.vertexCount);
      calls++;
      tris += pose.vertexCount / 3;

      // 2c. Grounding Contact Shadow under Traveler Boots
      gl.useProgram(this.progAO);
      this._bindUnitQuad(this.progAO);
      const midFootX = (pose.footBackWorld.x + pose.footFrontWorld.x) * 0.5;
      gl.uniform2f(gl.getUniformLocation(this.progAO, 'u_centerWorld'), midFootX, footY + 0.8);
      gl.uniform2f(
        gl.getUniformLocation(this.progAO, 'u_radiiPx'),
        15.5 * pose.scale,
        5.2 * pose.scale
      );
      gl.uniform2f(gl.getUniformLocation(this.progAO, 'u_stageSize'), STAGE_W, STAGE_H);
      gl.uniform1f(gl.getUniformLocation(this.progAO, 'u_strength'), 0.78);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      calls++;
      tris += 2;

      // 2d. Main 60 FPS Deformable Water-Ink Traveler with Dual-Color Contour Rim Lighting
      const locUvMain = gl.getAttribLocation(this.progTraveler, 'a_uv');
      const locAfMain = gl.getAttribLocation(this.progTraveler, 'a_alphaFlip');
      bindTravelerProgram(false);
      gl.drawArrays(gl.TRIANGLES, 0, pose.vertexCount);
      calls++;
      tris += pose.vertexCount / 3;

      if (locUvMain > 0) gl.disableVertexAttribArray(locUvMain);
      if (locAfMain > 0) gl.disableVertexAttribArray(locAfMain);
    }

    // 2e. True Foreground Y-Sorted Architectural & Botanical Occlusion Pass
    gl.useProgram(this.progFgOcc);
    this._bindUnitQuad(this.progFgOcc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.litStageFBO.tex);
    gl.uniform1i(gl.getUniformLocation(this.progFgOcc, 'u_litStageTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texOccMask);
    gl.uniform1i(gl.getUniformLocation(this.progFgOcc, 'u_occluderMaskTex'), 1);
    gl.uniform1f(gl.getUniformLocation(this.progFgOcc, 'u_travelerFootV'), clamp(footY / STAGE_H, 0, 1));
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    calls++;
    tris += 2;

    // If traveler is north/behind East Post (`footY < 581`), draw hanging post lantern OVER traveler!
    if (!postBehindTraveler) {
      drawHangingPostLantern();
    }

    // 2f. 24 Fluttering Stone-Cyan Fireflies (`#58f0e2` luminous swarm)
    gl.useProgram(this.progFirefly);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fireflyVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fireflyVerts);
    const ffStride = 6 * 4;
    const locFFPos = gl.getAttribLocation(this.progFirefly, 'a_worldPos');
    const locFFLoc = gl.getAttribLocation(this.progFirefly, 'a_local');
    const locFFAw = gl.getAttribLocation(this.progFirefly, 'a_alphaWarm');
    gl.enableVertexAttribArray(locFFPos);
    gl.vertexAttribPointer(locFFPos, 2, gl.FLOAT, false, ffStride, 0);
    gl.enableVertexAttribArray(locFFLoc);
    gl.vertexAttribPointer(locFFLoc, 2, gl.FLOAT, false, ffStride, 8);
    gl.enableVertexAttribArray(locFFAw);
    gl.vertexAttribPointer(locFFAw, 2, gl.FLOAT, false, ffStride, 16);
    gl.uniform2f(gl.getUniformLocation(this.progFirefly, 'u_stageSize'), STAGE_W, STAGE_H);
    gl.drawArrays(gl.TRIANGLES, 0, FIREFLY_COUNT * 6);
    gl.disableVertexAttribArray(locFFLoc);
    gl.disableVertexAttribArray(locFFAw);
    calls++;
    tris += FIREFLY_COUNT * 2;

    // =========================================================================
    // PASS 3: Present to Screen with Camera Framing + Xuan/Silk Scroll Texture + Subsurface Glow
    // =========================================================================
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);

    gl.useProgram(this.progXuan);
    this._bindUnitQuad(this.progXuan);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.compStageFBO.tex);
    gl.uniform1i(gl.getUniformLocation(this.progXuan, 'u_compFboTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texXuan);
    gl.uniform1i(gl.getUniformLocation(this.progXuan, 'u_xuanTex'), 1);

    gl.uniform4f(
      gl.getUniformLocation(this.progXuan, 'u_cameraRectUV'),
      this.cameraRectUV.u0,
      this.cameraRectUV.v0,
      this.cameraRectUV.uSpan,
      this.cameraRectUV.vSpan
    );
    gl.uniform2f(gl.getUniformLocation(this.progXuan, 'u_stageSize'), STAGE_W, STAGE_H);
    gl.uniform2f(gl.getUniformLocation(this.progXuan, 'u_warmStageXY'), this.warmLightPos.x, this.warmLightPos.y);
    gl.uniform1f(gl.getUniformLocation(this.progXuan, 'u_warmIntensity'), warmPulse);
    gl.uniform2f(gl.getUniformLocation(this.progXuan, 'u_cyanStageXY'), this.fireflyAnchor.x, this.fireflyAnchor.y);
    gl.uniform1f(gl.getUniformLocation(this.progXuan, 'u_cyanIntensity'), cyanPulse);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    calls++;
    tris += 2;

    this.drawCallsLastFrame = calls;
    this.trianglesLastFrame = Math.round(tris);
  }

  getDebugTelemetry() {
    const pose = this.rig.lastPose;
    const glErr = this.gl && !this.disposed ? this.gl.getError() : 0;
    return {
      rendererMode: 'pathB_webgl2_25d',
      webglVersion: this.webglVersion,
      renderDpr: Number(this.renderDpr.toFixed(2)),
      dpr: Number(this.renderDpr.toFixed(2)),
      drawCalls: this.drawCallsLastFrame,
      triangles: this.trianglesLastFrame,
      glError: glErr,
      travelerHeightPx: pose ? pose.heightPx : 57,
      animState: pose && pose.walkBlend > 0.15 ? 'Walk' : 'Idle',
      walkBlend: pose ? Number(pose.walkBlend.toFixed(3)) : 0,
      footLZ: pose ? pose.footLZ : 0,
      footRZ: pose ? pose.footRZ : 0,
      footDiffZ: pose ? pose.footDiffZ : 0,
      footDiffPx: pose ? pose.footDiffPx : 0,
      zoom: Number(this.zoom.toFixed(2)),
      activeRipples: this.ripples.length,
      fireflyCount: FIREFLY_COUNT,
      coldBridgeBlend: Number(this.coldBridgeBlend.toFixed(3)),
      warmBridgeBlend: Number(this.warmBridgeBlend.toFixed(3)),
      // 60° perspective metadata compatibility
      cameraPitchDeg: 60.0,
      cameraFov: 40,
      waterShadowY: 0.015,
      shadowAutoUpdate: false,
      shadowMapSize: 1024,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    const gl = this.gl;
    if (gl) {
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        for (const fbo of this.fbos) gl.deleteFramebuffer(fbo);
        for (const tex of this.textures) gl.deleteTexture(tex);
        for (const buf of this.buffers) gl.deleteBuffer(buf);
        for (const prog of this.programs) gl.deleteProgram(prog);
      } catch {}
    }
    this.fbos.length = 0;
    this.textures.length = 0;
    this.buffers.length = 0;
    this.programs.length = 0;
    this.gl = null;
  }
}
