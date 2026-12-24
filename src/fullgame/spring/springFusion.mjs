// Volume 1 · Early Spring — "Figure & Painting as One" (人画一体) Deep Ink-Scroll Fusion Pipeline
// (`src/fullgame/spring/springFusion.mjs`)
//
// Five Core Northern Song Handscroll Fusion Systems:
//  1. Song Pine-Soot Ink Calibration (`#32383a` dark floor, zero `#000` dead-black) + 1.2~1.8px Xuan Capillary Edge Feather;
//  2. Real-Time Scene Light & Atmospheric Dyeing (`source-atop` celadon mist veil + 1-3 warm cinnabar hem bounce & rim glow);
//  3. Slope-Aligned Dual-Layer Ground Contact Shadow (inner sole AO + outer diffused sumi/cinnabar wash) + Step Dust & Ripples;
//  4. True Sandwich Foreground Occlusion (`background -> contact shadow -> traveler -> foreground reeds/pine boughs/mist/rain`);
//  5. Full-Screen Unified Cold-Pressed Raw Xuan Mulberry Fiber Stamp (`multiply`, alpha ~ 0.14) + Silky 60FPS 8-Frame Gait Poise.

import {
  SPRING_PANEL_W,
  SPRING_PANEL_H,
  clamp,
  lerp,
  smoothstep,
  sampleSpringTerrain,
} from './springLogic.mjs';
import { REF_PX_TO_WORLD } from '../../client/inkTraveler2d.mjs';

// Target Northern Song deepest pine-soot celadon-slate dark floor (`#32383a` = RGB 50, 56, 58)
export const SONG_PINE_DARK_RGB = Object.freeze([50, 56, 58]);
export const SONG_PINE_MID_RGB = Object.freeze([89, 96, 96]);
export const SONG_XUAN_HIGHLIGHT_RGB = Object.freeze([208, 205, 194]);

// Unified full-screen Cold-Pressed Raw Xuan fiber stamp parameters (`multiply` over entire finished frame)
export const UNIFIED_XUAN_MULTIPLY_ALPHA = 0.14;

// Full 8-frame alternating smooth stride sequence utilizing all 8 painted frames:
// Left step: [F3 heel-strike -> F2 mid-stance -> F1 push-off -> F0 upright pass]
// Right step: [F7 heel-strike -> F5 mid-stance -> F6 push-off -> F4 upright pass]
const SMOOTH_WALK8_SEQUENCE = Object.freeze([3, 2, 1, 0, 7, 5, 6, 4]);
const SMOOTH_WALK8_STANCE_REF_X = Object.freeze([29.75, 6.08, -4.97, 1.2, 30.98, -2.31, -5.36, 1.1]);

function fract(x) {
  return x - Math.floor(x);
}

function createCanvas2D(w, h) {
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    return c;
  }
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(cw, ch);
  }
  return null;
}

/**
 * Sample background harmonized Song scroll panels to measure the mid-ground Song pine-soot dark ink reference.
 */
export function measureBackgroundPineInkFloor(canvases = []) {
  const lumHist = new Uint32Array(256);
  let darkCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let clusterCount = 0;

  for (const c of canvases) {
    if (!c) continue;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const w = c.width;
    const h = c.height;
    const d = ctx.getImageData(0, 0, w, h).data;
    // Sample mid-ground walkway band (`y: 220..680`) where traveler & pines coexist
    const y0 = Math.floor(h * 0.25);
    const y1 = Math.floor(h * 0.90);
    for (let y = y0; y < y1; y += 4) {
      for (let x = 24; x < w - 24; x += 6) {
        const i = (y * w + x) * 4;
        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        if (lum < 155) {
          lumHist[clamp(lum, 0, 255)]++;
          darkCount++;
        }
        if (lum >= 40 && lum <= 68) {
          sumR += d[i];
          sumG += d[i + 1];
          sumB += d[i + 2];
          clusterCount++;
        }
      }
    }
  }

  // Align strictly to `#32383a` (`[50, 56, 58]`, lum ~ 54.4) calibrated with measured pine-soot tone
  const measuredR = clusterCount > 20 ? sumR / clusterCount : 51;
  const measuredG = clusterCount > 20 ? sumG / clusterCount : 54;
  const measuredB = clusterCount > 20 ? sumB / clusterCount : 52;

  // Blend subtle pine-soot celadon-slate tint (`松烟青灰底色 #32383a`)
  const refR = Math.round(clamp(lerp(SONG_PINE_DARK_RGB[0], measuredR, 0.22), 48, 54));
  const refG = Math.round(clamp(lerp(SONG_PINE_DARK_RGB[1], measuredG + 2, 0.22), 54, 59));
  const refB = Math.round(clamp(lerp(SONG_PINE_DARK_RGB[2], measuredB + 5, 0.22), 56, 62));
  const refLum = Number((0.299 * refR + 0.587 * refG + 0.114 * refB).toFixed(2));

  return {
    darkFloorRgb: [refR, refG, refB],
    darkFloorHex:
      '#' +
      [refR, refG, refB]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join(''),
    darkFloorLum: refLum,
    sampledInkPixels: darkCount,
  };
}

/**
 * 1. Song Pine-Soot Tone Calibration & `1.2 ~ 1.8 px` (world-space) Raw-Xuan Capillary Edge Feathering:
 *    - Lifts pitch-black `#000` regions of all 16 calibrated frames to match Song pine-soot `#32383a`
 *      while preserving internal brushstroke gradations and glowing Cinnabar Palace Lantern pigments;
 *    - Applies adaptive distance-field capillary ink feathering (`~6.1` sprite px = `~1.48` world px,
 *      strictly inside `1.2~1.8 px` across all 3 levels) so knife-sharp sticker edges dissolve into Xuan paper
 *      while keeping core torso `alpha >= 0.99` (zero see-through background bleed) and thin staff lines crisp.
 */
export function bakeSongInkTravelerFrames(calibrated, bgHarmonizedCanvases = []) {
  const bgRef = measureBackgroundPineInkFloor(bgHarmonizedCanvases);
  if (!calibrated || !calibrated.emptySet || !calibrated.lanternSet) {
    return { ready: false, bgRef };
  }

  const [floorR, floorG, floorB] = bgRef.darkFloorRgb;
  const [midR, midG, midB] = SONG_PINE_MID_RGB;
  const [hiR, hiG, hiB] = SONG_XUAN_HIGHLIGHT_RGB;

  // 1 world px ≈ 4.15 sprite px (`REF_PX_TO_WORLD = 0.26`, `scale ≈ 0.93`).
  // 6.15 sprite px => 1.48 world px (1.35px in 1-1 @ scale 1.0, 1.45px in 1-2 @ 0.94, 1.62px in 1-3 @ 0.85)
  const BODY_FEATHER_SPRITE_PX = 6.15;
  const CORE_SOLID_SPRITE_PX = 6.75;

  const allSets = [calibrated.emptySet, calibrated.lanternSet];
  let minGarmentLum = 255;
  let minGarmentRgb = [255, 255, 255];
  let deadBlackPixelCount = 0;
  let whiteFringePixelCount = 0;
  let minCoreAlpha = 1.0;
  let coreSamples = 0;
  let featheredRimPixels = 0;

  for (const set of allSets) {
    for (const fr of set.frames) {
      const { width: w, height: h, rgba } = fr;
      const n = w * h;

      // Pass 1: Inward chamfer Euclidean distance transform from transparent exterior (`alpha < 20`)
      const distIn = new Float32Array(n);
      const INF = 9999;
      for (let i = 0; i < n; i++) {
        distIn[i] = rgba[i * 4 + 3] < 20 ? 0 : INF;
      }
      for (let y = 0; y < h; y++) {
        const rOff = y * w;
        for (let x = 0; x < w; x++) {
          const idx = rOff + x;
          let d = distIn[idx];
          if (d === 0) continue;
          if (x > 0) d = Math.min(d, distIn[idx - 1] + 1.0);
          if (y > 0) {
            d = Math.min(d, distIn[idx - w] + 1.0);
            if (x > 0) d = Math.min(d, distIn[idx - w - 1] + 1.4142);
            if (x + 1 < w) d = Math.min(d, distIn[idx - w + 1] + 1.4142);
          }
          distIn[idx] = d;
        }
      }
      for (let y = h - 1; y >= 0; y--) {
        const rOff = y * w;
        for (let x = w - 1; x >= 0; x--) {
          const idx = rOff + x;
          let d = distIn[idx];
          if (d === 0) continue;
          if (x + 1 < w) d = Math.min(d, distIn[idx + 1] + 1.0);
          if (y + 1 < h) {
            d = Math.min(d, distIn[idx + w] + 1.0);
            if (x + 1 < w) d = Math.min(d, distIn[idx + w + 1] + 1.4142);
            if (x > 0) d = Math.min(d, distIn[idx + w - 1] + 1.4142);
          }
          distIn[idx] = d;
        }
      }

      // Separable ±6px local thickness ridge map so thin bamboo staff (ridge ~ 2px) stays crisp
      // while main cloak/hood/boots (ridge ~ 15..42px) receive full 1.48 world-px Xuan capillary feathering!
      const horizMax = new Float32Array(n);
      const localRidge = new Float32Array(n);
      const R_WIN = 6;
      for (let y = 0; y < h; y++) {
        const rOff = y * w;
        for (let x = 0; x < w; x++) {
          let mx = 0;
          const x0 = Math.max(0, x - R_WIN);
          const x1 = Math.min(w - 1, x + R_WIN);
          for (let k = x0; k <= x1; k++) {
            const v = distIn[rOff + k];
            if (v > mx) mx = v;
          }
          horizMax[rOff + x] = mx;
        }
      }
      for (let y = 0; y < h; y++) {
        const y0 = Math.max(0, y - R_WIN);
        const y1 = Math.min(h - 1, y + R_WIN);
        for (let x = 0; x < w; x++) {
          let mx = 0;
          for (let ky = y0; ky <= y1; ky++) {
            const v = horizMax[ky * w + x];
            if (v > mx) mx = v;
          }
          localRidge[y * w + x] = mx;
        }
      }

      // Pass 2: Remap Song pine-soot tonal curve & apply organic Xuan capillary edge feathering
      for (let y = 0; y < h; y++) {
        const rOff = y * w;
        for (let x = 0; x < w; x++) {
          const pIdx = rOff + x;
          const di = pIdx * 4;
          const rawA = rgba[di + 3] / 255;
          if (rawA <= 0.004) {
            rgba[di + 3] = 0;
            continue;
          }

          const r = rgba[di];
          const g = rgba[di + 1];
          const b = rgba[di + 2];
          const chroma = r - b;
          const warmth = r - g;

          // Preserve glowing Hexagonal Cinnabar Palace Lantern silk panels untouched
          const lanternPreserve =
            smoothstep(20, 46, chroma) * smoothstep(5, 20, warmth);

          const rawLum = 0.299 * r + 0.587 * g + 0.114 * b;
          const tNorm = clamp(rawLum / 228.0, 0, 1);
          const tCurve = Math.pow(tNorm, 1.06);

          let inkR;
          let inkG;
          let inkB;
          if (tCurve <= 0.52) {
            const u = tCurve / 0.52;
            inkR = lerp(floorR, midR, u);
            inkG = lerp(floorG, midG, u);
            inkB = lerp(floorB, midB, u);
          } else {
            const u = (tCurve - 0.52) / 0.48;
            inkR = lerp(midR, hiR, u);
            inkG = lerp(midG, hiG, u);
            inkB = lerp(midB, hiB, u);
          }

          let outR = lerp(inkR, r, lanternPreserve);
          let outG = lerp(inkG, g, lanternPreserve);
          let outB = lerp(inkB, b, lanternPreserve);

          // Adaptive capillary Xuan-paper bleed feathering (`1.2 ~ 1.8` world px on garment silhouette)
          const d = distIn[pIdx];
          const ridge = localRidge[pIdx];
          const effFeather =
            ridge >= 8.0
              ? BODY_FEATHER_SPRITE_PX
              : clamp(ridge * 0.56, 1.35, BODY_FEATHER_SPRITE_PX);

          // Microscopic organic mulberry-fiber capillary edge jitter (±0.75 sprite px = ±0.18 world px)
          const fiberWave =
            0.48 * Math.sin(x * 0.47 + y * 0.31 + fr.frameIndex * 0.7) +
            0.30 * Math.cos(x * 0.91 - y * 0.59);
          const jitterMask =
            smoothstep(0.4, 3.8, d) * (1 - smoothstep(3.8, CORE_SOLID_SPRITE_PX, d));
          const dCapillary = Math.max(0, d + fiberWave * jitterMask);

          let outA;
          if (d >= CORE_SOLID_SPRITE_PX) {
            outA = Math.max(rawA, 0.996);
          } else {
            const featherCurve = smoothstep(0.18, effFeather, dCapillary);
            outA = clamp(rawA * (0.12 + 0.88 * featherCurve) * smoothstep(0.0, 0.95, d + 0.35), 0, 1);
            if (outA > 0.04 && outA < 0.92 && ridge >= 8.0) {
              featheredRimPixels++;
            }
            // Subtle wet-ink water dispersion ring (`水晕淡墨边`, strictly dark/mid slate <= 188 so ZERO white halo!)
            if (lanternPreserve < 0.15 && d < effFeather) {
              const bleedT = (1 - d / Math.max(1, effFeather)) * 0.24;
              outR = lerp(outR, Math.min(182, outR + 18), bleedT);
              outG = lerp(outG, Math.min(186, outG + 20), bleedT);
              outB = lerp(outB, Math.min(186, outB + 21), bleedT);
            }
          }

          // Enforce strict Song pine-soot dark floor on all neutral garment ink
          if (lanternPreserve < 0.12) {
            outR = Math.max(floorR - 1, Math.min(232, outR));
            outG = Math.max(floorG - 1, Math.min(230, outG));
            outB = Math.max(floorB - 1, Math.min(222, outB));
          }

          const ri = Math.round(clamp(outR, 0, 255));
          const gi = Math.round(clamp(outG, 0, 255));
          const bi = Math.round(clamp(outB, 0, 255));
          const ai = Math.round(clamp(outA, 0, 1) * 255);

          rgba[di] = ri;
          rgba[di + 1] = gi;
          rgba[di + 2] = bi;
          rgba[di + 3] = ai;

          if (ai >= 180 && lanternPreserve < 0.1) {
            const pLum = 0.299 * ri + 0.587 * gi + 0.114 * bi;
            if (pLum < minGarmentLum) {
              minGarmentLum = pLum;
              minGarmentRgb = [ri, gi, bi];
            }
            if (pLum < 34) {
              deadBlackPixelCount++;
            }
          }
          if (ai > 72 && ri > 244 && gi > 244 && bi > 242) {
            whiteFringePixelCount++;
          }
        }
      }

      // Sync baked Song-ink pixels back into `fr.canvas`
      if (fr.canvas) {
        const cCtx = fr.canvas.getContext('2d');
        const imgData = cCtx.createImageData(w, h);
        imgData.data.set(rgba);
        cCtx.putImageData(imgData, 0, 0);
      }

      // Sample torso core opacity
      const sy = clamp(Math.round(fr.cropAnchorY - fr.rawBodyHeight * 0.48), 2, h - 3);
      const sx = clamp(Math.round(fr.cropAnchorX), 2, w - 3);
      const ca = rgba[(sy * w + sx) * 4 + 3] / 255;
      if (ca > 0.1) {
        minCoreAlpha = Math.min(minCoreAlpha, ca);
        coreSamples++;
      }
    }
  }

  const avgDrawScale = REF_PX_TO_WORLD * 0.93;
  const edgeFeatherWorldPx = Number((BODY_FEATHER_SPRITE_PX * avgDrawScale).toFixed(2));

  return {
    ready: coreSamples >= 8,
    bgRef,
    minGarmentLum: Number(minGarmentLum.toFixed(2)),
    minGarmentRgb,
    minGarmentHex:
      '#' +
      minGarmentRgb
        .map((v) => clamp(v, 0, 255).toString(16).padStart(2, '0'))
        .join(''),
    deadBlackPixelCount,
    whiteFringePixelCount,
    minCoreAlpha: Number(minCoreAlpha.toFixed(4)),
    edgeFeatherWorldPx,
    featheredRimPixels,
  };
}

/**
 * 5b. Enhance 8-Frame Gait Pose with Full 8-Frame Cycle Progression, Cubic Stance-Foot Pinning,
 *     Slope Cadence Adaptation & Gentle Scholarly Breathing Poise (`零滑步 + 轻柔呼吸起伏`).
 */
export function refineSpringTravelerPose(rawPose, { levelIdx, evalResult, walkSpeedPx, timeSec }) {
  if (!rawPose) return null;
  const px = rawPose.x;
  const py = rawPose.y;
  const s = rawPose.scale || 1.0;
  const dir = rawPose.facing >= 0 ? 1 : -1;

  // Compute local terrain slope angle (`贴地斜率倾角`)
  const yL = sampleSpringTerrain(levelIdx, evalResult, px - 7).y;
  const yR = sampleSpringTerrain(levelIdx, evalResult, px + 7).y;
  const slopeAngle = Math.atan2(yR - yL, 14);

  if (!rawPose.isMoving) {
    // Calm standing scholar breath: gentle chest/cloak vertical breath + subtle sleeve settle
    const breathWave = Math.sin(timeSec * 1.92);
    const breathScaleY = 1 + 0.011 * breathWave;
    const breathScaleX = 1 - 0.004 * breathWave;
    const idleBobY = (-0.55 * (0.5 + 0.5 * breathWave)) * s;
    return {
      ...rawPose,
      slopeAngle,
      breathScaleX,
      breathScaleY,
      bobOffsetY: idleBobY,
    };
  }

  // Smooth 8-slot gait progression across all 8 hand-painted frames `[3, 2, 1, 0, 7, 5, 6, 4]`
  // with continuous intra-slot stance-foot pinning so planted boots never snap or slide!
  const shifted = (((rawPose.walkPhase - 0.25) % 1.0) + 1.0) % 1.0;
  const halfIdx = shifted < 0.5 ? 0 : 1;
  const halfT = (shifted - halfIdx * 0.5) * 2.0; // [0, 1) within current step
  const slotInHalf = Math.min(3, Math.floor(halfT * 4.0));
  const slot8 = halfIdx * 4 + slotInHalf;
  const frameIdx = SMOOTH_WALK8_SEQUENCE[slot8];

  // Continuous stance foot sweep cancels horizontal slip while matching frame boot anchor
  const stepSpanPx = 15.6 * s * Math.cos(slopeAngle);
  const idealFootRelX = 1.65 * s + (0.5 - halfT) * stepSpanPx;
  const measuredFootRelX = SMOOTH_WALK8_STANCE_REF_X[slot8] * REF_PX_TO_WORLD * s;
  const pinFacingPx = clamp(idealFootRelX - measuredFootRelX, -6.4 * s, 6.4 * s);
  const stancePinWorldDX = dir * pinFacingPx;

  // Natural soft sinusoidal double-step vertical arc + subtle uphill poise
  const speedNorm = clamp(Math.abs(walkSpeedPx) / 192, 0.2, 1.0);
  const stepArc = -Math.pow(Math.sin(halfT * Math.PI), 1.15) * 1.45 * s * speedNorm;
  const breathScaleY = 1 + 0.006 * Math.sin(halfT * Math.PI * 2);
  const breathScaleX = 1 - 0.003 * Math.sin(halfT * Math.PI * 2);

  return {
    ...rawPose,
    frameIndex0: frameIdx,
    frameIndex1: frameIdx,
    stancePinFacingPx: pinFacingPx,
    stancePinWorldDX,
    pinnedDrawX: px + stancePinWorldDX,
    bobOffsetY: stepArc,
    slopeAngle,
    halfStepT: halfT,
    stanceHalfIdx: halfIdx,
    breathScaleX,
    breathScaleY,
  };
}

/**
 * 2. Compute Dynamic Environmental & Point-Light Coloring Acting on the Traveler at `(px, py)`:
 *    - Atmospheric celadon mountain mist veil (`大气淡青雾纱`);
 *    - Morning sun-shaft grazing rim (`破云朝晖微染`);
 *    - Level `1-3` Cinnabar Palace Lantern & Cinnabar Cliff-Shadow Staircase warm bounce & rim glow
 *      (`下摆、前袖、靴面与兜帽前缘真实暖朱砂反光与底光`).
 */
export function computeSpringTravelerLighting({
  state,
  evalResult,
  terrain,
  px,
  py,
  scale,
  facing,
  timeSec,
  lanternCenter = null,
}) {
  // A. Atmospheric Celadon Mist Veil (`大气淡青雾纱`: farther scale / higher altitude / misty ravines => softer veil,
  //    calibrated so garment darks stay rich Song pine-soot `#32383a` rather than chalking out)
  const depthMist = (1 - clamp((scale - 0.79) / 0.21, 0, 1)) * 0.11;
  let zoneMist = 0.045;
  if (state.levelId === '1-1') {
    const streamProximity = smoothstep(390, 480, px) * (1 - smoothstep(820, 910, px));
    const inkCliffMist = smoothstep(930, 1080, px) * 0.04;
    zoneMist = 0.045 + streamProximity * 0.055 + inkCliffMist;
  } else if (state.levelId === '1-2') {
    const leftGorge = smoothstep(300, 360, px) * (1 - smoothstep(530, 585, px));
    const rightGorge = smoothstep(720, 780, px) * (1 - smoothstep(1060, 1120, px));
    zoneMist = 0.055 + Math.max(leftGorge, rightGorge) * 0.065;
  } else {
    const preLanternCool = state.lanternState === 'in_pavilion' ? 0.08 : 0.025;
    const highCloudMist = clamp((500 - py) / 230, 0, 1) * 0.065;
    zoneMist = 0.045 + preLanternCool + highCloudMist;
  }
  const breathMist = 0.014 * Math.sin(timeSec * 0.9 + px * 0.01);
  const mistVeilAlpha = clamp(depthMist + zoneMist + breathMist, 0.045, 0.19);

  // B. Morning Sun Grazing Rim
  const orb = evalResult.orb || { x: 860, y: 110 };
  const sunDirX = orb.x >= px ? 1 : -1;
  const sunRimAlpha = state.levelId === '1-3' && state.lanternState === 'in_pavilion' ? 0.06 : 0.12;

  // C. Warm Cinnabar Bounce & Rim Illumination (`1-3 朱砂灯与朱砂松影长阶实时染衣`)
  let cinnabarHemBounce = 0;
  let cinnabarRimGlow = 0;
  let cinnabarLightDirX = facing >= 0 ? 1 : -1;
  let onCinnabarBridge = false;

  if (state.levelId === '1-3') {
    const pulse = 0.95 + 0.05 * Math.sin(timeSec * 3.1);

    // 1. Carrying the Cinnabar Palace Lantern in front of chest/sleeve
    if (state.lanternState === 'carried') {
      cinnabarHemBounce = Math.max(cinnabarHemBounce, 0.46 * pulse);
      cinnabarRimGlow = Math.max(cinnabarRimGlow, 0.68 * pulse);
      cinnabarLightDirX = facing >= 0 ? 1 : -1;
    }

    // 2. Approaching Low Pavilion suspended red lantern (`(175, 568)`)
    if (state.lanternState === 'in_pavilion') {
      const dPav = Math.hypot(px - 175, py - 585);
      const pavGlow = (1 - smoothstep(22, 185, dPav)) * pulse;
      if (pavGlow > 0.01) {
        cinnabarHemBounce = Math.max(cinnabarHemBounce, pavGlow * 0.40);
        cinnabarRimGlow = Math.max(cinnabarRimGlow, pavGlow * 0.52);
        cinnabarLightDirX = 175 >= px ? 1 : -1;
      }
    }

    // 3. Near Mid-Cliff Hung Lantern Post (`evalResult.lanternPos` ~ `(552..606, 474)`)
    if (evalResult.isHung && evalResult.lanternPos) {
      const lp = evalResult.lanternPos;
      const dPost = Math.hypot(px - lp.x, (py - 32) - lp.y);
      const postGlow = (1 - smoothstep(28, 235, dPost)) * pulse;
      if (postGlow > 0.01) {
        cinnabarHemBounce = Math.max(cinnabarHemBounce, postGlow * 0.42);
        cinnabarRimGlow = Math.max(cinnabarRimGlow, postGlow * 0.56);
        cinnabarLightDirX = Math.abs(lp.x - px) < 16 ? facing : lp.x >= px ? 1 : -1;
      }
    }

    // 4. Walking directly on the White-Cliff Cinnabar Pine Shadow Staircase (`x: 622..1002`)!
    if (evalResult.cliffBridgeConnected && px >= 612 && px <= 1016) {
      const bridgeEnv =
        smoothstep(610, 642, px) * (1 - smoothstep(984, 1018, px));
      if (bridgeEnv > 0.01) {
        onCinnabarBridge = bridgeEnv > 0.25;
        // Strong warm cinnabar upward bounce onto boots, lower robe hem, front sleeve & hood front edge!
        cinnabarHemBounce = Math.max(cinnabarHemBounce, 0.66 * bridgeEnv * pulse);
        cinnabarRimGlow = Math.max(cinnabarRimGlow, 0.58 * bridgeEnv * pulse);
        cinnabarLightDirX = facing >= 0 ? 1 : -1;
        // Soften cool mist slightly where warm cinnabar lantern light bathes the white cliff
      }
    }
  }

  // D. Level 1-1 Celadon Stream Water Bounce on Lower Hem
  const celadonWaterBounce =
    state.levelId === '1-1' && terrain.surface === 'shadow'
      ? 0.16 * smoothstep(436, 490, px) * (1 - smoothstep(810, 864, px))
      : 0;

  return {
    mistVeilAlpha: Number(
      (onCinnabarBridge ? mistVeilAlpha * 0.65 : mistVeilAlpha).toFixed(4)
    ),
    sunRimAlpha: Number(sunRimAlpha.toFixed(4)),
    sunDirX,
    cinnabarHemBounce: Number(cinnabarHemBounce.toFixed(4)),
    cinnabarRimGlow: Number(cinnabarRimGlow.toFixed(4)),
    cinnabarLightDirX,
    onCinnabarBridge,
    celadonWaterBounce: Number(celadonWaterBounce.toFixed(4)),
    lanternCenter,
  };
}

/**
 * 3. Render Dual-Layer Slope-Aligned Soft Contact Shadow (`贴地随坡双层柔和接触影`):
 *    - Outer Layer: Wide diffused sumi / warm-cinnabar contact wash rotated parallel to terrain/bridge slope;
 *    - Inner Layer: Per-boot deep Song-ink sole AO cushions pinning both boots firmly onto stone steps & pine shadows.
 */
export function renderSlopeAlignedContactShadow(
  g,
  { pose, frame, groundY, lighting }
) {
  if (!pose) return;
  const s = pose.scale || 1.0;
  const dir = pose.facing >= 0 ? 1 : -1;
  const drawX = (pose.x ?? 0) + (pose.stancePinWorldDX ?? 0);
  const slope = pose.slopeAngle || 0;
  const warmT = clamp(
    Math.max(lighting.cinnabarHemBounce, lighting.cinnabarRimGlow * 0.7),
    0,
    1
  );

  // Compute front & rear boot offsets in world space from calibrated sprite boot clusters
  const rearRef = frame ? frame.rearBootRefX : -4.5;
  const frontRef = frame ? frame.frontBootRefX : 6.2;
  const rearDx = dir * rearRef * REF_PX_TO_WORLD * s;
  const frontDx = dir * frontRef * REF_PX_TO_WORLD * s;
  const midFootDx = 0.5 * (rearDx + frontDx);
  const midFootY = groundY + midFootDx * Math.tan(slope);

  g.save();
  g.globalCompositeOperation = 'multiply';

  // 1. Outer Layer: Soft diffused contact ink wash rotated along terrain slope (`外层淡墨弥散接触影`)
  g.save();
  g.translate(drawX + midFootDx, midFootY + 0.8 * s);
  g.rotate(slope);
  g.scale(19.6 * s, 4.5 * s);
  const outerG = g.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
  const oR = Math.round(lerp(52, 108, warmT));
  const oG = Math.round(lerp(58, 46, warmT));
  const oB = Math.round(lerp(60, 34, warmT));
  outerG.addColorStop(0, `rgba(${oR}, ${oG}, ${oB}, ${(0.28 + warmT * 0.05).toFixed(3)})`);
  outerG.addColorStop(0.56, `rgba(${oR}, ${oG}, ${oB}, 0.13)`);
  outerG.addColorStop(1, `rgba(${oR}, ${oG}, ${oB}, 0)`);
  g.fillStyle = outerG;
  g.beginPath();
  g.arc(0, 0, 1.0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 2. Inner Layer: Dual-boot sole AO cushions (`内层小范围深墨脚底 AO`)
  const isMoving = Boolean(pose.isMoving);
  const swingLift = isMoving ? Math.sin((pose.halfStepT || 0) * Math.PI) : 0;
  const boots = [
    { dx: rearDx, ao: isMoving ? lerp(0.42, 0.24, swingLift) : 0.44 },
    { dx: frontDx, ao: isMoving ? lerp(0.46, 0.32, swingLift * 0.5) : 0.44 },
  ];

  const aoR = Math.round(lerp(42, 74, warmT * 0.7));
  const aoG = Math.round(lerp(48, 40, warmT * 0.7));
  const aoB = Math.round(lerp(50, 34, warmT * 0.7));

  for (const bt of boots) {
    const bx = drawX + bt.dx;
    const by = groundY + bt.dx * Math.tan(slope) + 0.45 * s;
    g.save();
    g.translate(bx, by);
    g.rotate(slope);
    g.scale(6.5 * s, 2.05 * s);
    const ag = g.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
    ag.addColorStop(0, `rgba(${aoR}, ${aoG}, ${aoB}, ${bt.ao.toFixed(3)})`);
    ag.addColorStop(0.62, `rgba(${aoR}, ${aoG}, ${aoB}, ${(bt.ao * 0.44).toFixed(3)})`);
    ag.addColorStop(1, `rgba(${aoR}, ${aoG}, ${aoB}, 0)`);
    g.fillStyle = ag;
    g.beginPath();
    g.arc(0, 0, 1.0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  g.restore();
}

/**
 * Reusable Offscreen `source-atop` Scene-Light & Atmospheric Traveler Compositor (`SpringFusedTravelerCompositor`).
 */
export class SpringFusedTravelerCompositor {
  constructor() {
    this.compW = 256;
    this.compH = 288;
    this.anchorX = 128;
    this.anchorY = 252;
    // High-res internal compositing scale (~3x world pixels for razor-clean rim light & gradients)
    this.internalRefScale = 0.78;
    this.compCanvas = createCanvas2D(this.compW, this.compH);
    this.rimCanvas = createCanvas2D(this.compW, this.compH);
    this.lastHemStats = {
      meanR: 56,
      meanG: 60,
      meanB: 61,
      warmChroma: -5,
      minCoreLum: 54,
      sampleCount: 0,
    };
  }

  render(
    targetCtx,
    {
      renderer,
      pose,
      footprints = [],
      groundY,
      carryingLantern = false,
      lighting,
      timeSec = 0,
      measureHemStats = false,
    }
  ) {
    if (!targetCtx || !renderer || !pose || !this.compCanvas) return;
    const frames = renderer.getCalibratedFrames(carryingLantern);
    if (!frames || frames.length < 8) return;

    const fIdx = clamp(pose.frameIndex0 ?? 0, 0, 7);
    const frame = frames[fIdx];
    if (!frame || !frame.canvas) return;

    const s = pose.scale || 1.0;
    const dir = pose.facing >= 0 ? 1 : -1;
    const drawWorldX = (pose.x ?? 0) + (pose.stancePinWorldDX ?? 0);
    const baseGroundY = groundY ?? pose.groundY ?? pose.y ?? 0;
    const bobY = pose.bobOffsetY ?? 0;
    const slope = pose.slopeAngle || 0;

    // 1. Subtle wet-ink trail footprint impressions rotated to local slope
    if (footprints && footprints.length > 0) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'multiply';
      for (const fp of footprints) {
        const life = clamp(fp.age / Math.max(0.1, fp.maxAge || 1.8), 0, 1);
        const fpAlpha = (1 - life) * 0.16;
        if (fpAlpha <= 0.005) continue;
        const fs = fp.scale || s;
        targetCtx.save();
        targetCtx.translate(fp.x, fp.y + 0.55 * fs);
        targetCtx.rotate(fp.slope || 0);
        targetCtx.fillStyle = lighting.onCinnabarBridge
          ? `rgba(116, 48, 34, ${fpAlpha.toFixed(3)})`
          : `rgba(52, 57, 58, ${fpAlpha.toFixed(3)})`;
        targetCtx.beginPath();
        targetCtx.ellipse(0, 0, 3.8 * fs, 1.2 * fs, 0, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
      }
      targetCtx.restore();
    }

    // 2. Dual-Layer Slope-Aligned Soft Contact Shadow (`背景 -> 接触影 -> 人物`)
    renderSlopeAlignedContactShadow(targetCtx, {
      pose,
      frame,
      groundY: baseGroundY,
      lighting,
    });

    // 3. Soft warm cinnabar ground & air halo when carrying the red palace lantern
    if (carryingLantern) {
      const staff = renderer.computeStaffGeometry(pose, true);
      const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.1);

      targetCtx.save();
      targetCtx.translate(drawWorldX + dir * 10 * s, baseGroundY + 1.4 * s);
      targetCtx.rotate(slope);
      targetCtx.scale(34 * s * pulse, 9.5 * s * pulse);
      const gg = targetCtx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
      gg.addColorStop(0, 'rgba(232, 92, 48, 0.28)');
      gg.addColorStop(0.58, 'rgba(218, 78, 42, 0.11)');
      gg.addColorStop(1, 'rgba(218, 78, 42, 0)');
      targetCtx.fillStyle = gg;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 1, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.restore();

      targetCtx.save();
      const auraR = 72 * s * pulse;
      const ag = targetCtx.createRadialGradient(
        staff.lanternCenter.x,
        staff.lanternCenter.y,
        2.5,
        staff.lanternCenter.x,
        staff.lanternCenter.y,
        auraR
      );
      ag.addColorStop(0, 'rgba(242, 108, 56, 0.24)');
      ag.addColorStop(0.52, 'rgba(230, 88, 46, 0.09)');
      ag.addColorStop(1, 'rgba(230, 88, 46, 0)');
      targetCtx.fillStyle = ag;
      targetCtx.beginPath();
      targetCtx.arc(staff.lanternCenter.x, staff.lanternCenter.y, auraR, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.restore();
    }

    // 4. Offscreen `source-atop` Multi-Light Dyeing on `this.compCanvas`
    const cCtx = this.compCanvas.getContext('2d', { willReadFrequently: true });
    const cw = this.compW;
    const ch = this.compH;
    const ax = this.anchorX;
    const ay = this.anchorY;
    const localScale = this.internalRefScale * frame.normScale;
    const bodyH = 268 * this.internalRefScale; // ~209px in comp space

    cCtx.clearRect(0, 0, cw, ch);

    // 4a. Draw base Song-ink calibrated character frame (oriented in world facing direction!)
    cCtx.save();
    cCtx.translate(ax, ay);
    if (dir < 0) cCtx.scale(-1, 1);
    cCtx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in cCtx) cCtx.imageSmoothingQuality = 'high';
    cCtx.drawImage(
      frame.canvas,
      -frame.cropAnchorX * localScale,
      -frame.cropAnchorY * localScale,
      frame.width * localScale,
      frame.height * localScale
    );
    cCtx.restore();

    // 4b. Morning Sun Grazing Top/Shoulder Rim (`source-atop`)
    if (lighting.sunRimAlpha > 0.01) {
      cCtx.save();
      cCtx.globalCompositeOperation = 'source-atop';
      const sg = cCtx.createLinearGradient(
        ax + lighting.sunDirX * 48,
        ay - bodyH,
        ax - lighting.sunDirX * 28,
        ay - bodyH * 0.32
      );
      sg.addColorStop(0, `rgba(246, 240, 222, ${lighting.sunRimAlpha.toFixed(3)})`);
      sg.addColorStop(0.55, `rgba(242, 236, 218, ${(lighting.sunRimAlpha * 0.38).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(242, 236, 218, 0)');
      cCtx.fillStyle = sg;
      cCtx.fillRect(0, 0, cw, ch);
      cCtx.restore();
    }

    // 4c. Level 1-1 Cool Celadon Stream Water Bounce onto Lower Robe Hem
    if (lighting.celadonWaterBounce > 0.01) {
      cCtx.save();
      cCtx.globalCompositeOperation = 'source-atop';
      const wg = cCtx.createLinearGradient(0, ay + 4, 0, ay - bodyH * 0.44);
      wg.addColorStop(0, `rgba(176, 198, 196, ${lighting.celadonWaterBounce.toFixed(3)})`);
      wg.addColorStop(1, 'rgba(176, 198, 196, 0)');
      cCtx.fillStyle = wg;
      cCtx.fillRect(0, ay - bodyH * 0.46, cw, bodyH * 0.52);
      cCtx.restore();
    }

    // 4d. Dynamic Warm Cinnabar Lower-Hem Bounce + Contour-Hugging Hood/Sleeve/Boot Rim Glow (`1-3`!)
    if (lighting.cinnabarHemBounce > 0.01 || lighting.cinnabarRimGlow > 0.01) {
      const hemA = lighting.cinnabarHemBounce;
      const rimA = lighting.cinnabarRimGlow;
      const lDir = lighting.cinnabarLightDirX >= 0 ? 1 : -1;

      // (i) Upward warm mineral-cinnabar ground/shadow-bridge bounce across boots & lower robe hem (`暖底光`)
      if (hemA > 0.01) {
        cCtx.save();
        cCtx.globalCompositeOperation = 'source-atop';
        const bg = cCtx.createLinearGradient(
          ax + lDir * 14,
          ay + 4,
          ax - lDir * 8,
          ay - bodyH * 0.58
        );
        bg.addColorStop(0, `rgba(222, 82, 46, ${clamp(hemA * 0.86, 0, 0.64).toFixed(3)})`);
        bg.addColorStop(0.36, `rgba(208, 76, 44, ${clamp(hemA * 0.58, 0, 0.44).toFixed(3)})`);
        bg.addColorStop(0.72, `rgba(192, 72, 42, ${clamp(hemA * 0.24, 0, 0.20).toFixed(3)})`);
        bg.addColorStop(1, 'rgba(192, 72, 42, 0)');
        cCtx.fillStyle = bg;
        cCtx.fillRect(0, ay - bodyH * 0.62, cw, bodyH * 0.70);
        cCtx.restore();
      }

      // (ii) True silhouette-hugging Cinnabar Rim Light on hood front brim, extended front sleeve, cloak edge & boot vamps!
      if (rimA > 0.01 && this.rimCanvas) {
        const rCtx = this.rimCanvas.getContext('2d');
        rCtx.clearRect(0, 0, cw, ch);

        // Fill rim light color field (bright warm cinnabar-amber near lantern/front -> rich mineral vermilion at hem/boots)
        const rg = rCtx.createRadialGradient(
          ax + lDir * 56,
          ay - bodyH * 0.46,
          8,
          ax + lDir * 18,
          ay - bodyH * 0.36,
          bodyH * 0.82
        );
        rg.addColorStop(0, `rgba(248, 138, 74, ${clamp(rimA * 0.92, 0, 0.76).toFixed(3)})`);
        rg.addColorStop(0.48, `rgba(228, 88, 48, ${clamp(rimA * 0.76, 0, 0.62).toFixed(3)})`);
        rg.addColorStop(1, `rgba(196, 68, 40, ${clamp(rimA * 0.42, 0, 0.36).toFixed(3)})`);
        rCtx.fillStyle = rg;
        rCtx.fillRect(0, 0, cw, ch);

        // Subtract shifted character matte away from light direction to carve an organic ~2.2 world-px brush rim!
        rCtx.save();
        rCtx.globalCompositeOperation = 'destination-out';
        rCtx.globalAlpha = 0.86;
        rCtx.translate(ax - lDir * 7.5, ay - 3.8);
        if (dir < 0) rCtx.scale(-1, 1);
        rCtx.drawImage(
          frame.canvas,
          -frame.cropAnchorX * localScale,
          -frame.cropAnchorY * localScale,
          frame.width * localScale,
          frame.height * localScale
        );
        rCtx.restore();

        cCtx.save();
        cCtx.globalCompositeOperation = 'source-atop';
        cCtx.drawImage(this.rimCanvas, 0, 0);
        cCtx.restore();
      }
    }

    // 4e. Atmospheric Northern Song Celadon Mist Veil (`大气淡青雾纱` — strongest around misty ankles & upper air, preserving core ink depth)
    if (lighting.mistVeilAlpha > 0.01) {
      cCtx.save();
      cCtx.globalCompositeOperation = 'source-atop';
      const mg = cCtx.createLinearGradient(0, ay - bodyH, 0, ay + 4);
      mg.addColorStop(0, `rgba(198, 210, 208, ${(lighting.mistVeilAlpha * 0.85).toFixed(3)})`);
      mg.addColorStop(0.48, `rgba(194, 206, 204, ${(lighting.mistVeilAlpha * 0.52).toFixed(3)})`);
      mg.addColorStop(1, `rgba(208, 218, 214, ${(lighting.mistVeilAlpha * 1.10).toFixed(3)})`);
      cCtx.fillStyle = mg;
      cCtx.fillRect(0, 0, cw, ch);
      cCtx.restore();
    }

    // Optional quantitative pixel telemetry sampling of lower robe hem & core torso
    if (measureHemStats) {
      this._measureCompositedPixels(cCtx, ax, ay, bodyH, dir);
    }

    // 5. Blit fused offscreen character onto main scroll canvas with subtle breathing poise
    const worldPerCompPx = (REF_PX_TO_WORLD * s) / this.internalRefScale;
    const bScaleX = pose.breathScaleX || 1.0;
    const bScaleY = pose.breathScaleY || 1.0;

    targetCtx.save();
    targetCtx.translate(drawWorldX, baseGroundY + bobY);
    targetCtx.scale(worldPerCompPx * bScaleX, worldPerCompPx * bScaleY);
    targetCtx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in targetCtx) targetCtx.imageSmoothingQuality = 'high';
    targetCtx.drawImage(this.compCanvas, -ax, -ay, cw, ch);
    targetCtx.restore();
  }

  _measureCompositedPixels(cCtx, ax, ay, bodyH, dir) {
    // Sample lower robe hem & boot band (`ay - 0.36 * bodyH .. ay - 0.06 * bodyH`)
    const x0 = Math.max(4, Math.round(ax - 34));
    const x1 = Math.min(this.compW - 4, Math.round(ax + 34));
    const y0 = Math.max(4, Math.round(ay - bodyH * 0.38));
    const y1 = Math.min(this.compH - 4, Math.round(ay - bodyH * 0.06));
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    const d = cCtx.getImageData(x0, y0, w, h).data;

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let cnt = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] >= 170) {
        sumR += d[i];
        sumG += d[i + 1];
        sumB += d[i + 2];
        cnt++;
      }
    }

    // Sample torso core dark pixel
    const cx = clamp(Math.round(ax - dir * 4), 2, this.compW - 3);
    const cy = clamp(Math.round(ay - bodyH * 0.50), 2, this.compH - 3);
    const core = cCtx.getImageData(cx - 4, cy - 4, 9, 9).data;
    let minCoreLum = 255;
    for (let i = 0; i < core.length; i += 4) {
      if (core[i + 3] >= 200) {
        const lum = 0.299 * core[i] + 0.587 * core[i + 1] + 0.114 * core[i + 2];
        if (lum < minCoreLum) minCoreLum = lum;
      }
    }

    if (cnt > 0) {
      const meanR = sumR / cnt;
      const meanG = sumG / cnt;
      const meanB = sumB / cnt;
      this.lastHemStats = {
        meanR: Number(meanR.toFixed(2)),
        meanG: Number(meanG.toFixed(2)),
        meanB: Number(meanB.toFixed(2)),
        warmChroma: Number((meanR - meanB).toFixed(2)),
        minCoreLum: Number((minCoreLum < 255 ? minCoreLum : 54).toFixed(2)),
        sampleCount: cnt,
      };
    }
    return this.lastHemStats;
  }
}

/**
 * Extract a feathered foreground ink foliage / shore-reed / overhanging pine-bough cutout from genuine Song art.
 */
function extractForegroundInkPatch(
  srcImg,
  {
    sx,
    sy,
    sw,
    sh,
    whiteCutoff = 236,
    paperRef = 244,
    featherL = 0,
    featherR = 0,
    featherT = 0,
    featherB = 0,
    tintCeladon = 0.18,
  }
) {
  if (!srcImg || sw <= 1 || sh <= 1) return null;
  const c = createCanvas2D(sw, sh);
  if (!c) return null;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);
  const imgData = ctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;

  for (let y = 0; y < sh; y++) {
    let wy = 1.0;
    if (featherT > 0 && y < featherT) wy *= 0.5 * (1 - Math.cos((Math.PI * y) / featherT));
    if (featherB > 0 && sh - 1 - y < featherB) {
      wy *= 0.5 * (1 - Math.cos((Math.PI * (sh - 1 - y)) / featherB));
    }
    const rOff = y * sw;
    for (let x = 0; x < sw; x++) {
      let wx = wy;
      if (featherL > 0 && x < featherL) wx *= 0.5 * (1 - Math.cos((Math.PI * x) / featherL));
      if (featherR > 0 && sw - 1 - x < featherR) {
        wx *= 0.5 * (1 - Math.cos((Math.PI * (sw - 1 - x)) / featherR));
      }
      const di = (rOff + x) * 4;
      const r = d[di];
      const g = d[di + 1];
      const b = d[di + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum >= whiteCutoff || wx <= 0.003) {
        d[di + 3] = 0;
        continue;
      }

      const norm = clamp((whiteCutoff - lum) / Math.max(1, whiteCutoff - 36), 0, 1);
      const a = clamp(Math.pow(norm, 0.84) * smoothstep(0, 0.03, norm) * wx, 0, 1);
      if (a < 0.01) {
        d[di + 3] = 0;
        continue;
      }
      const inv = 1 / Math.max(a, 0.12);
      let ur = clamp(paperRef - (paperRef - r) * inv, 38, 226);
      let ug = clamp(paperRef - (paperRef - g) * inv, 42, 224);
      let ub = clamp(paperRef - (paperRef - b) * inv, 43, 216);

      // Align deepest foreground pine/reed ink to Song pine-soot `#32383a` so foreground never looks dead-black either!
      if (tintCeladon > 0) {
        const darkW = 1 - smoothstep(40, 130, 0.299 * ur + 0.587 * ug + 0.114 * ub);
        ur = lerp(ur, Math.max(48, ur), darkW * tintCeladon);
        ug = lerp(ug, Math.max(54, ug + 3), darkW * tintCeladon);
        ub = lerp(ub, Math.max(56, ub + 5), darkW * tintCeladon);
      }

      d[di] = Math.round(ur);
      d[di + 1] = Math.round(ug);
      d[di + 2] = Math.round(ub);
      d[di + 3] = Math.round(a * 255);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Create semi-transparent Wet-Ink Mountain Mist Cloud Ribbon (`飘动半透明湿墨山岚云带`)
 * combining warm Xuan cloud body + delicate pale celadon-ink cloud edge so mist visibly veils
 * BOTH dark ink characters AND pale cliff faces!
 */
export function createWetInkForegroundMistCanvas() {
  const w = 560;
  const h = 156;
  const c = createCanvas2D(w, h);
  if (!c) return null;
  const ctx = c.getContext('2d');

  // 1. Subtle wet-ink celadon-grey cloud under-wash wisps (`湿墨岚气底晕`)
  const inkWisps = [
    { x: 0.26, y: 0.58, rx: 0.24, ry: 0.30, a: 0.16 },
    { x: 0.54, y: 0.54, rx: 0.36, ry: 0.34, a: 0.19 },
    { x: 0.76, y: 0.60, rx: 0.22, ry: 0.26, a: 0.14 },
  ];
  for (const p of inkWisps) {
    ctx.save();
    ctx.translate(p.x * w, p.y * h);
    ctx.scale(p.rx * w, p.ry * h);
    const g = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
    g.addColorStop(0, `rgba(176, 188, 186, ${p.a})`);
    g.addColorStop(0.62, `rgba(194, 204, 200, ${(p.a * 0.52).toFixed(3)})`);
    g.addColorStop(1, 'rgba(212, 218, 212, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Luminous warm raw-Xuan cloud body (`宣纸云岚主纱`)
  const cloudPuffs = [
    { x: 0.21, y: 0.48, rx: 0.21, ry: 0.32, a: 0.44 },
    { x: 0.49, y: 0.46, rx: 0.35, ry: 0.38, a: 0.54 },
    { x: 0.77, y: 0.50, rx: 0.23, ry: 0.30, a: 0.40 },
  ];
  for (const p of cloudPuffs) {
    ctx.save();
    ctx.translate(p.x * w, p.y * h);
    ctx.scale(p.rx * w, p.ry * h);
    const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    g.addColorStop(0, `rgba(242, 239, 229, ${p.a})`);
    g.addColorStop(0.58, `rgba(236, 234, 225, ${(p.a * 0.52).toFixed(3)})`);
    g.addColorStop(1, 'rgba(236, 234, 225, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return c;
}

/**
 * 4. Build All Authentic Extracted Foreground Sandwich Occluders from `pure_wet_ink_pines.jpg`,
 *    `fg_props.jpg`, `act1_prologue.jpg`, `act2_foothills.jpg`, and `bg_cliff.jpg`.
 */
export function buildSpringForegroundAssets({
  pinesImg,
  fgPropsImg,
  act1Harmonized,
  act2Harmonized,
  bgCliffHarmonized,
}) {
  return {
    // Sweeping overhanging wet-ink pine boughs (`pure_wet_ink_pines.jpg` & `fg_props.jpg`)
    overhangRightPine: extractForegroundInkPatch(pinesImg, {
      sx: 668,
      sy: 86,
      sw: 452,
      sh: 434,
      whiteCutoff: 243,
      paperRef: 250,
      featherR: 68,
      featherB: 24,
      tintCeladon: 0.25,
    }),
    overhangLeftPine: extractForegroundInkPatch(fgPropsImg, {
      sx: 290,
      sy: 115,
      sw: 380,
      sh: 397,
      whiteCutoff: 243,
      paperRef: 250,
      featherL: 68,
      featherB: 24,
      tintCeladon: 0.25,
    }),
    // 1:1 registered West & East Shore bamboo sprigs & rock-crest grasses in 1-1 (`act1_prologue.jpg`)
    act1WestBambooReeds: extractForegroundInkPatch(act1Harmonized, {
      sx: 266,
      sy: 460,
      sw: 136,
      sh: 102,
      whiteCutoff: 232,
      paperRef: 242,
      featherL: 18,
      featherR: 18,
      featherB: 26,
      tintCeladon: 0.22,
    }),
    act1EastBambooReeds: extractForegroundInkPatch(act1Harmonized, {
      sx: 822,
      sy: 450,
      sw: 162,
      sh: 104,
      whiteCutoff: 232,
      paperRef: 242,
      featherL: 18,
      featherR: 22,
      featherB: 26,
      tintCeladon: 0.22,
    }),
    // Reusable delicate shore grass / reed tuft (`act1_prologue.jpg`)
    shoreReedTuft: extractForegroundInkPatch(act1Harmonized, {
      sx: 278,
      sy: 464,
      sw: 110,
      sh: 78,
      whiteCutoff: 229,
      paperRef: 242,
      featherL: 14,
      featherR: 14,
      featherB: 22,
      tintCeladon: 0.24,
    }),
    // Foreground crooked cliff-pine & shrub cluster (`act2_foothills.jpg`)
    act2CliffShrubPine: extractForegroundInkPatch(act2Harmonized, {
      sx: 842,
      sy: 556,
      sw: 276,
      sh: 186,
      whiteCutoff: 228,
      paperRef: 241,
      featherL: 28,
      featherR: 34,
      featherT: 18,
      featherB: 32,
      tintCeladon: 0.22,
    }),
    // 1:1 registered overhanging cliff pine & front pavilion eave roof in 1-3 (`bg_cliff.jpg`)
    lowPavilionFrontCanopy13: extractForegroundInkPatch(bgCliffHarmonized, {
      sx: 246,
      sy: 384,
      sw: 278,
      sh: 138,
      whiteCutoff: 230,
      paperRef: 242,
      featherL: 16,
      featherR: 26,
      featherB: 24,
      tintCeladon: 0.22,
    }),
    wetInkMistCanvas: createWetInkForegroundMistCanvas(),
  };
}

/**
 * 5a. Pre-generate Lightweight Seamless Cold-Pressed Raw Xuan Mulberry Paper Fiber Tile (`384 × 384`)
 *     specifically calibrated for a final full-screen `multiply` stamp (`alpha ~ 0.12..0.16`) over
 *     the ENTIRE composed scroll (`background + shadow bridges + traveler + foreground foliage & mist`).
 */
export function createColdPressedXuanMultiplyTile(extractedPaperFiber = null) {
  const size = 384;
  const tile = createCanvas2D(size, size);
  if (!tile) return null;
  const ctx = tile.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;

  // Base field: neutral-warm white `[252, 250, 246]` with cold-press mineral micro-dimples & laid bamboo screen lines
  let srcData = null;
  let srcW = 0;
  let srcH = 0;
  if (extractedPaperFiber && extractedPaperFiber.tileCanvas) {
    srcW = extractedPaperFiber.tileCanvas.width;
    srcH = extractedPaperFiber.tileCanvas.height;
    srcData = extractedPaperFiber.tileCanvas
      .getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, srcW, srcH).data;
  }

  for (let y = 0; y < size; y++) {
    // Periodic seamless coordinates
    const vRad = (y / size) * Math.PI * 2;
    // Authentic Song bamboo laid-screen horizontal rib (`竹帘纹`, period = 6px)
    const laidRib = 0.5 + 0.5 * Math.sin((y / 6) * Math.PI * 2 + Math.sin(vRad * 3) * 0.6);

    for (let x = 0; x < size; x++) {
      const uRad = (x / size) * Math.PI * 2;

      // Seamless periodic multi-octave cold-press paper pore grain
      const n1 = Math.sin(uRad * 11 + Math.cos(vRad * 9) * 1.4) * Math.cos(vRad * 13 - Math.sin(uRad * 7));
      const n2 = Math.sin(uRad * 29 + vRad * 23) * 0.5 + Math.cos(uRad * 47 - vRad * 37) * 0.5;
      const hash = fract(Math.sin(((x * 127.1 + y * 311.7) % 8192)) * 43758.5453) - 0.5;

      let realDev = 0;
      if (srcData && srcW > 0 && srcH > 0) {
        const sx = x % srcW;
        const sy = y % srcH;
        const si = (sy * srcW + sx) * 4;
        const a = srcData[si + 3] / 255;
        realDev = srcData[si] < 128 ? a * 26 : -a * 14;
      }

      // Darkness trough depth `trough ∈ [0, 62]` (`255` = pure transparent in `multiply`, `<255` = tactile fiber shadow)
      const trough = clamp(
        16 + n1 * 11 + n2 * 8 + laidRib * 6.5 + hash * 18 + realDev,
        0,
        64
      );

      const di = (y * size + x) * 4;
      d[di] = Math.round(clamp(255 - trough * 0.90, 178, 255));
      d[di + 1] = Math.round(clamp(255 - trough * 0.95, 174, 255));
      d[di + 2] = Math.round(clamp(255 - trough * 1.06, 166, 255));
      d[di + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Overlay seamless tangled mulberry & sandalwood bark fibers (`青檀皮长纤维`, wrapped seamlessly across 3x3 torus!)
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 165; i++) {
    const fx = fract(Math.sin(i * 78.233 + 1.9) * 43758.5453) * size;
    const fy = fract(Math.sin(i * 39.417 + 7.3) * 29831.1379) * size;
    const ang = fract(Math.sin(i * 19.73 + 3.1) * 15731.7) * Math.PI * 2;
    const len = 7 + fract(Math.sin(i * 63.11 + 5.4) * 31987.3) * 17;
    const bend = (fract(Math.sin(i * 93.7 + 2.2) * 11937.9) - 0.5) * 6.5;
    const alpha = 0.08 + fract(Math.sin(i * 41.9) * 19753.1) * 0.13;

    ctx.strokeStyle = `rgba(146, 138, 124, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.65 + (i % 3) * 0.25;

    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const mx = dx * 0.5 - Math.sin(ang) * bend;
    const my = dy * 0.5 + Math.cos(ang) * bend;

    // Tile across torus borders so repeat pattern has ZERO seam
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const sx = fx + ox;
        const sy = fy + oy;
        if (sx < -28 || sx > size + 28 || sy < -28 || sy > size + 28) continue;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + mx, sy + my, sx + dx, sy + dy);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  return tile;
}

/**
 * 4b. Render True Sandwich Foreground Occlusion Layer (`在人物图层之上渲染前景岸草、悬垂松枝梢、湿墨山岚云带、斜落微雨丝`).
 *     Returns live frame foreground telemetry (`activeOccluderCount`, `activeMistBands`, `playerInsideForegroundZone`).
 */
export function renderSpringForegroundSandwich(
  g,
  {
    fg,
    art,
    state,
    evalResult,
    px,
    py,
    timeSec,
    drizzlePool,
    bambooLeaves,
    inkRings,
    stepDustPool,
  }
) {
  let occluderCount = 0;
  let mistBandCount = 0;
  let playerOccludedByFg = false;

  const breezeA = Math.sin(timeSec * 1.15) * 2.2;
  const breezeB = Math.sin(timeSec * 0.92 + 1.4) * 2.6;

  // 1. Slope-aligned wet-ink / cinnabar footstep ripples & stone micro-dust wisps
  g.save();
  g.globalCompositeOperation = 'multiply';
  for (const r of inkRings) {
    if (!r.active) continue;
    const p = clamp(r.age / r.maxAge, 0, 1);
    const fade = Math.pow(1 - p, 1.32);
    const rad = 3.2 + p * r.maxR;
    g.save();
    g.translate(r.x, r.y);
    g.rotate(r.slope || 0);
    g.scale(1, 0.34);

    // Soft diffused wet-ink inner capillary bloom
    const rg = g.createRadialGradient(0, 0, rad * 0.25, 0, 0, rad * 1.12);
    if (r.isCinnabar) {
      rg.addColorStop(0, `rgba(192, 62, 40, ${(0.18 * fade).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(192, 62, 40, 0)');
    } else {
      rg.addColorStop(0, `rgba(54, 60, 62, ${(0.16 * fade).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(54, 60, 62, 0)');
    }
    g.fillStyle = rg;
    g.beginPath();
    g.arc(0, 0, rad * 1.12, 0, Math.PI * 2);
    g.fill();

    // Crisp outer pale-ink ripple ring
    g.strokeStyle = r.isCinnabar
      ? `rgba(186, 58, 38, ${(0.44 * fade).toFixed(3)})`
      : `rgba(50, 56, 58, ${(0.38 * fade).toFixed(3)})`;
    g.lineWidth = 1.35;
    g.beginPath();
    g.arc(0, 0, rad, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  g.restore();

  // Stone step pale-ink micro-dust puffs (`石阶极轻水墨微尘`)
  if (stepDustPool) {
    g.save();
    for (const dm of stepDustPool) {
      if (!dm.active) continue;
      const p = clamp(dm.age / dm.maxAge, 0, 1);
      const a = Math.pow(1 - p, 1.4) * 0.21;
      const rad = dm.r * (0.75 + p * 0.95);
      const dg = g.createRadialGradient(dm.x, dm.y, 0.5, dm.x, dm.y, rad);
      dg.addColorStop(0, `rgba(74, 79, 80, ${a.toFixed(3)})`);
      dg.addColorStop(0.6, `rgba(116, 120, 118, ${(a * 0.45).toFixed(3)})`);
      dg.addColorStop(1, 'rgba(140, 142, 138, 0)');
      g.fillStyle = dg;
      g.beginPath();
      g.arc(dm.x, dm.y, rad, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  // 2. Level-Specific Genuine Song Foreground Foliage, Shore Reeds & Overhanging Pine Boughs (ABOVE Traveler!)
  if (fg) {
    g.save();
    if (state.levelId === '1-1') {
      // (a) 1:1 Registered West Shore Bamboo Sprigs & Rock-Crest Reeds (`x: 266..402, y: 460..562`)
      if (fg.act1WestBambooReeds) {
        g.globalAlpha = 0.94;
        g.drawImage(fg.act1WestBambooReeds, 266 + breezeA * 0.35, 460, 136, 102);
        occluderCount++;
        if (px >= 268 && px <= 398) playerOccludedByFg = true;
      }
      // (b) Camera-side West Stream Lip Low Shore Reed Tuft (`x: 392..478, y: 522..584`)
      if (fg.shoreReedTuft) {
        g.globalAlpha = 0.84;
        g.drawImage(fg.shoreReedTuft, 394 + breezeB * 0.4, 522, 86, 62);
        occluderCount++;
        if (px >= 394 && px <= 476) playerOccludedByFg = true;
      }
      // (c) 1:1 Registered East Shore Bamboo Cluster & Boulder Grasses (`x: 907..1069, y: 450..554`)
      if (fg.act1EastBambooReeds) {
        g.globalAlpha = 0.94;
        g.drawImage(fg.act1EastBambooReeds, 907 + breezeA * 0.35, 450, 162, 104);
        occluderCount++;
        if (px >= 908 && px <= 1065) playerOccludedByFg = true;
      }
      // (d) Overhanging East Ancient Pine Sweeping Foreground Needle Bough (`x: 642..835, y: 312..486`)
      if (fg.overhangRightPine) {
        g.globalAlpha = 0.88;
        g.drawImage(fg.overhangRightPine, 646 + breezeB * 0.5, 316, 224, 186);
        occluderCount++;
        if (px >= 648 && px <= 850) playerOccludedByFg = true;
      }
      // (e) Left Cliff Mid-Scroll Framing Overhanging Wet-Ink Pine Tips (`y >= 118` so top-left colophon title stays 100% clear!)
      if (fg.overhangLeftPine) {
        g.globalAlpha = 0.76;
        g.drawImage(fg.overhangLeftPine, -46 + breezeA * 0.55, 118, 226, 192);
        occluderCount++;
      }
    } else if (state.levelId === '1-2') {
      // (a) Left Shore Foreground Cliff-Brink Reeds (`x: 228..324, y: 492..558`)
      if (fg.shoreReedTuft) {
        g.globalAlpha = 0.86;
        g.drawImage(fg.shoreReedTuft, 232 + breezeA * 0.4, 492, 94, 68);
        occluderCount++;
        if (px >= 232 && px <= 324) playerOccludedByFg = true;
      }
      // (b) Mid-Islet Overhanging Left Pine Lower Needle Tips (`x: 386..558, y: 334..496`)
      if (fg.overhangRightPine) {
        g.globalAlpha = 0.88;
        g.drawImage(fg.overhangRightPine, 386 + breezeB * 0.45, 336, 186, 158);
        occluderCount++;
        if (px >= 390 && px <= 575) playerOccludedByFg = true;
      }
      // (c) Mid-Islet Camera-Side Stone Crevice Grass (`x: 682..758, y: 482..540`)
      if (fg.shoreReedTuft) {
        g.save();
        g.translate(760 + breezeB * 0.35, 482);
        g.scale(-1, 1);
        g.globalAlpha = 0.82;
        g.drawImage(fg.shoreReedTuft, 0, 0, 82, 58);
        g.restore();
        occluderCount++;
        if (px >= 678 && px <= 758) playerOccludedByFg = true;
      }
      // (d) Bottom-Right Foreground Crooked Cliff Pine & Shrub (`act2_foothills.jpg`, `x: 1084..1344, y: 556..746`)
      if (fg.act2CliffShrubPine) {
        g.globalAlpha = 0.90;
        g.drawImage(fg.act2CliffShrubPine, 1082 + breezeA * 0.4, 554, 268, 186);
        occluderCount++;
      }
      // (e) Left Gorge Framing Wet-Ink Pine Tips (`y >= 122`, below colophon)
      if (fg.overhangLeftPine) {
        g.globalAlpha = 0.72;
        g.drawImage(fg.overhangLeftPine, -48 + breezeA * 0.55, 122, 218, 186);
        occluderCount++;
      }
    } else {
      // Level 1-3 (`崖·拨岚取灯`)
      // (a) 1:1 Registered Low Pavilion Overhanging Pine & Front Roof Eave (`x: -48..230, y: 456..594`)
      if (fg.lowPavilionFrontCanopy13) {
        g.globalAlpha = 0.92;
        g.drawImage(fg.lowPavilionFrontCanopy13, -48 + breezeA * 0.25, 456, 278, 138);
        occluderCount++;
        if (px <= 228) playerOccludedByFg = true;
      }
      // (b) Mid-Cliff Terrace Camera-Side Shore Grass & Pine Needles (`x: 396..486, y: 474..536`)
      if (fg.shoreReedTuft) {
        g.globalAlpha = 0.84;
        g.drawImage(fg.shoreReedTuft, 398 + breezeB * 0.35, 474, 88, 62);
        occluderCount++;
        if (px >= 398 && px <= 486) playerOccludedByFg = true;
      }
      // (c) Overhanging Cliff-Outcrop Pine Tips at Foot of White-Cliff Cinnabar Bridge (`x: 618..768, y: 388..498`)
      if (fg.overhangLeftPine) {
        g.globalAlpha = 0.82;
        g.drawImage(fg.overhangLeftPine, 594 + breezeA * 0.45, 368, 168, 142);
        occluderCount++;
        if (px >= 612 && px <= 760) playerOccludedByFg = true;
      }
      // (d) Upper-Right Summit Cliff Framing Pine Bough (`x: 1128..1362, y: 24..216`)
      if (fg.overhangRightPine) {
        g.globalAlpha = 0.80;
        g.drawImage(fg.overhangRightPine, 1134 + breezeB * 0.5, 22, 232, 198);
        occluderCount++;
      }
      // (e) Summit Stone Arch Gate Upper Lintel (`x = 1135, y < 236`) so traveler walks THROUGH the hollow arch!
      if (art.stoneGate && art.stoneGate.treeCanvas) {
        g.save();
        g.beginPath();
        g.rect(1038, 168, 196, 68);
        g.clip();
        g.globalAlpha = 0.96;
        g.drawImage(art.stoneGate.treeCanvas, 1135 - 92, 292 - 118, 178, 126);
        g.restore();
        occluderCount++;
        if (px >= 1085 && px <= 1185) playerOccludedByFg = true;
      }
    }
    g.restore();

    // 3. Foreground Drifting Semi-Transparent Wet-Ink Mountain Mist Cloud Ribbons (`人物前层半透明湿墨山岚云带`)
    if (fg.wetInkMistCanvas) {
      const spanW = SPRING_PANEL_W + 480;
      const fgRibbons =
        state.levelId === '1-1'
          ? [
              // Low stream-surface mist ribbon drifting right across traveler's lower cloak & boots on the pine bridge!
              { xFixed: 435, driftAmp: 38, spd: 0.42, y: 504, w: 460, h: 102, a: 0.34 },
              { off: 260, spd: 11.5, y: 536, w: 500, h: 104, a: 0.28 },
              { off: 940, spd: 8.8, y: 468, w: 480, h: 96, a: 0.24 },
            ]
          : state.levelId === '1-2'
          ? [
              { xFixed: 690, driftAmp: 44, spd: 0.38, y: 472, w: 480, h: 108, a: 0.34 },
              { off: 220, spd: 10.6, y: 502, w: 490, h: 106, a: 0.30 },
              { off: 880, spd: 8.2, y: 458, w: 510, h: 102, a: 0.26 },
            ]
          : [
              // Level 1-3: Foreground cliff-waist mist veil drifting gently across the Sheer White Cliff & Cinnabar Shadow Bridge!
              { xFixed: 625, driftAmp: 36, spd: 0.40, y: 368, w: 455, h: 112, a: 0.34, warmScatter: true },
              { off: 190, spd: 9.6, y: 540, w: 450, h: 106, a: 0.30 },
              { off: 820, spd: 7.5, y: 274, w: 460, h: 98, a: 0.25 },
            ];

      g.save();
      for (const rb of fgRibbons) {
        const wx =
          rb.xFixed !== undefined
            ? rb.xFixed + Math.sin(timeSec * rb.spd) * rb.driftAmp
            : ((((rb.off - timeSec * rb.spd) % spanW) + spanW) % spanW) - 240;

        g.globalAlpha = rb.a;
        g.drawImage(fg.wetInkMistCanvas, wx, rb.y, rb.w, rb.h);
        mistBandCount++;

        // Warm cinnabar light scattering inside foreground cliff mist (strictly elliptical so ZERO rectangular clip line!)
        if (
          rb.warmScatter &&
          state.levelId === '1-3' &&
          (evalResult.isHung || state.lanternState === 'carried')
        ) {
          const cx = wx + rb.w * 0.48;
          const cy = rb.y + rb.h * 0.52;
          g.save();
          g.translate(cx, cy);
          g.scale(rb.w * 0.46, rb.h * 0.46);
          const wg = g.createRadialGradient(0, 0, 0.05, 0, 0, 1.0);
          wg.addColorStop(0, 'rgba(234, 106, 58, 0.13)');
          wg.addColorStop(0.58, 'rgba(222, 88, 48, 0.055)');
          wg.addColorStop(1, 'rgba(222, 88, 48, 0)');
          g.globalAlpha = 1.0;
          g.fillStyle = wg;
          g.beginPath();
          g.arc(0, 0, 1.0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }

        if (px >= wx + 36 && px <= wx + rb.w - 36 && py - 32 >= rb.y - 18 && py <= rb.y + rb.h + 24) {
          playerOccludedByFg = true;
        }
      }
      g.restore();
    }
  }

  // 4. Foreground Slanting Spring Drizzle Threads (`斜落微雨丝`) & Drifting Wet-Ink Bamboo Leaves
  let warmLightPos = null;
  if (state.levelId === '1-3') {
    if (state.lanternState === 'carried') {
      warmLightPos = { x: px + state.facing * 24, y: py - 36, r: 175 };
    } else if (evalResult.isHung && evalResult.lanternPos) {
      warmLightPos = { x: evalResult.lanternPos.x + 55, y: evalResult.lanternPos.y - 4, r: 265 };
    } else if (state.lanternState === 'in_pavilion') {
      warmLightPos = { x: 175, y: 576, r: 105 };
    }
  }

  g.save();
  g.lineCap = 'round';
  for (const dr of drizzlePool) {
    const dy = (timeSec * dr.speed) % (SPRING_PANEL_H + 44);
    const y = ((dr.y0 + dy) % (SPRING_PANEL_H + 44)) - 22;
    const x = (((dr.x0 - dy * 0.24) % SPRING_PANEL_W) + SPRING_PANEL_W) % SPRING_PANEL_W;

    let isWarmDrop = false;
    if (warmLightPos) {
      const dist = Math.hypot(x - warmLightPos.x, y - warmLightPos.y);
      if (dist < warmLightPos.r) {
        isWarmDrop = true;
        const glint = (1 - dist / warmLightPos.r) * 0.36;
        g.strokeStyle = `rgba(232, 108, 58, ${(dr.alpha + glint).toFixed(3)})`;
        g.lineWidth = 0.96;
      }
    }
    if (!isWarmDrop) {
      g.strokeStyle = `rgba(58, 63, 64, ${dr.alpha.toFixed(3)})`;
      g.lineWidth = 0.75;
    }
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - dr.len * 0.24, y + dr.len);
    g.stroke();
  }

  for (const lf of bambooLeaves) {
    const lx =
      (((lf.x0 + timeSec * lf.vx) % SPRING_PANEL_W) + SPRING_PANEL_W) % SPRING_PANEL_W +
      Math.sin(timeSec * 1.2 + lf.phase) * 10;
    const ly = 68 + ((((lf.y0 + timeSec * lf.vy) % 530) + 530) % 530);
    const tumble = 0.42 + 0.58 * Math.abs(Math.cos(timeSec * 1.6 + lf.phase));
    g.save();
    g.translate(lx, ly);
    g.rotate(2.4 + Math.sin(timeSec * 1.25 + lf.phase) * 0.36);
    g.scale(1, tumble);
    g.fillStyle = 'rgba(52, 58, 59, 0.24)';
    g.beginPath();
    g.moveTo(-lf.len * 0.5, 0);
    g.quadraticCurveTo(-lf.len * 0.08, -lf.width, lf.len * 0.5, 0);
    g.quadraticCurveTo(-lf.len * 0.08, lf.width * 0.82, -lf.len * 0.5, 0);
    g.fill();
    g.restore();
  }
  g.restore();

  return {
    foregroundLayerActive: occluderCount > 0 && mistBandCount > 0,
    occluderCount,
    mistBandCount,
    playerOccludedByFg,
  };
}
