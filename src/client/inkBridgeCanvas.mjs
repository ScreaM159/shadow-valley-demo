// Four-Act True Wet-Ink Pixel-Silhouette & Chapter 2 Point-Light Perspective Magnified Shadow Projector
// (`src/client/inkBridgeCanvas.mjs` — `影谷长卷` v9 Final)
//
// Zero procedural geometric bars, zero wooden plank trestles!
//  - Chapter 1 Act 2 (`updateAct2`): Projects `assets.leftPineSilhouette` (`pure_wet_ink_pines.jpg` left pine)
//    via `computePineShadowTransform` + `renderProjectedPineShadow` (`truePineShadow2d.mjs`) across the narrow ravine.
//  - Chapter 1 Act 3 (`updateAct3`): Projects `assets.rightPineSilhouette` (`pure_wet_ink_pines.jpg` right welcoming pine)
//    across Stage 1 (`53°` East Cliff -> Low Terrace) and Stage 2 (`33°` Cloud-Mist Broken Stairs -> Upper Switchback).
//  - Chapter 2 Act 4 (`updateAct4`, `《灯·夜渡》`): Projects `assets.ferryArchSilhouette` (`ch2_ferry_occluder.jpg`
//    miniature ruined stone arch & curved willow) under the 2D Bamboo-Pole Point Light `L = (Lx, Ly)`, radially
//    magnifying from `~1.25x` (short shadow when lantern is far) up to `~3.05x` (`~446px`跨江石拱巨影 when pushed close!).

import {
  SCROLL_CONFIG,
  computeAct2PineShadowTransform,
  computeAct3PineShadowTransform,
  computeAct4ArchShadowTransform,
} from '../logic/scroll2d.mjs';
import { clamp } from '../logic/ik2d.mjs';
import { renderProjectedPineShadow } from '../logic/truePineShadow2d.mjs';

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function createAct2ReceiverMask(W, H) {
  const mask = createCanvas(W, H);
  const ctx = mask.getContext('2d');

  const vGrad = ctx.createLinearGradient(0, H * 0.35, 0, H * 0.95);
  vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
  vGrad.addColorStop(0.14, 'rgba(255, 255, 255, 0.96)');
  vGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.98)');
  vGrad.addColorStop(0.85, 'rgba(255, 255, 255, 0.75)');
  vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, Math.floor(H * 0.35), W, Math.ceil(H * 0.65));

  ctx.globalCompositeOperation = 'destination-out';
  const rGrad = ctx.createLinearGradient(W * 0.63, 0, W * 0.78, 0);
  rGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rGrad.addColorStop(1, 'rgba(0, 0, 0, 0.88)');
  ctx.fillStyle = rGrad;
  ctx.fillRect(Math.floor(W * 0.63), 0, Math.ceil(W * 0.37), H);

  return mask;
}

function createAct3CliffReceiverMask(W, H) {
  const mask = createCanvas(W, H);
  const ctx = mask.getContext('2d');

  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  ctx.beginPath();
  ctx.moveTo(W * 0.50, H * 0.04);
  ctx.lineTo(W * 0.855, H * 0.04);
  ctx.lineTo(W * 0.855, H * 0.72);
  ctx.lineTo(W * 0.795, H * 0.82);
  ctx.lineTo(W * 0.468, H * 0.83);
  ctx.lineTo(W * 0.465, H * 0.57);
  ctx.lineTo(W * 0.488, H * 0.43);
  ctx.lineTo(W * 0.495, H * 0.22);
  ctx.closePath();
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-out';
  const rGrad = ctx.createLinearGradient(W * 0.79, 0, W * 0.86, 0);
  rGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = rGrad;
  ctx.fillRect(Math.floor(W * 0.79), 0, Math.ceil(W * 0.21), H);

  const lGrad = ctx.createLinearGradient(W * 0.49, 0, W * 0.455, 0);
  lGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  lGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = lGrad;
  ctx.fillRect(0, 0, Math.ceil(W * 0.50), H);

  const bGrad = ctx.createLinearGradient(0, H * 0.74, 0, H * 0.88);
  bGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  bGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = bGrad;
  ctx.fillRect(0, Math.floor(H * 0.74), W, Math.ceil(H * 0.26));

  return mask;
}

/**
 * Receiver mask for Chapter 2 (`《灯·夜渡》`) Cold Misty River & Shore Landings (`u: 0.25..0.64, v: 0.42..0.94`).
 */
function createAct4RiverReceiverMask(W, H) {
  const mask = createCanvas(W, H);
  const ctx = mask.getContext('2d');

  const vGrad = ctx.createLinearGradient(0, H * 0.40, 0, H * 0.94);
  vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
  vGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.94)');
  vGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.98)');
  vGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.76)');
  vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.08)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(Math.floor(W * 0.22), Math.floor(H * 0.40), Math.ceil(W * 0.44), Math.ceil(H * 0.55));

  ctx.globalCompositeOperation = 'destination-out';
  // Feather right edge into East Bank cliff (`u: 0.618 -> 0.648`)
  const rGrad = ctx.createLinearGradient(W * 0.616, 0, W * 0.648, 0);
  rGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = rGrad;
  ctx.fillRect(Math.floor(W * 0.615), 0, Math.ceil(W * 0.385), H);

  // Feather left edge gently onto West Bank rocky islet (`u: 0.285 -> 0.235`)
  const lGrad = ctx.createLinearGradient(W * 0.292, 0, W * 0.235, 0);
  lGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  lGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = lGrad;
  ctx.fillRect(0, 0, Math.ceil(W * 0.30), H);

  return mask;
}

export class ActShadowProjector2D {
  constructor(assets, width = 1344, height = 756) {
    this.width = width;
    this.height = height;
    this.assets = assets;

    this.act2ShadowCanvas = createCanvas(width, height);
    this.act2ShadowCtx = this.act2ShadowCanvas.getContext('2d');
    this.act2ReceiverMask = createAct2ReceiverMask(width, height);

    this.act3ShadowCanvas = createCanvas(width, height);
    this.act3ShadowCtx = this.act3ShadowCanvas.getContext('2d');
    this.act3ReceiverMask = createAct3CliffReceiverMask(width, height);

    this.act4ShadowCanvas = createCanvas(width, height);
    this.act4ShadowCtx = this.act4ShadowCanvas.getContext('2d');
    this.act4ReceiverMask = createAct4RiverReceiverMask(width, height);

    this.boughCoreCanvas = createCanvas(width, height);
    this.boughCoreCtx = this.boughCoreCanvas.getContext('2d');
    this.boughClipCanvas = createCanvas(width, height);
    this.boughClipCtx = this.boughClipCanvas.getContext('2d');

    this.paperPattern = null;
    if (assets.paperFiber && assets.paperFiber.tileCanvas) {
      this.paperPattern = this.act3ShadowCtx.createPattern(assets.paperFiber.tileCanvas, 'repeat');
    }

    this.lastAct2Sig = '';
    this.lastAct3Sig = '';
    this.lastAct4Sig = '';
  }

  _applyMaskPaperAndRipple(targetCtx, maskCanvas, rippleState = null, { isWaterSurface = false } = {}) {
    const W = this.width;
    const H = this.height;

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'destination-in';
    targetCtx.drawImage(maskCanvas, 0, 0);
    targetCtx.restore();

    if (isWaterSurface) {
      // Subtle horizontal cold-river mist & ripple sheen bands across the projected river arch shadow
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'destination-out';
      for (let y = Math.floor(H * 0.62); y < Math.floor(H * 0.86); y += 7) {
        const waveAlpha = 0.08 + 0.06 * Math.sin(y * 0.37);
        targetCtx.fillStyle = `rgba(0, 0, 0, ${waveAlpha.toFixed(3)})`;
        targetCtx.fillRect(Math.floor(W * 0.25), y, Math.ceil(W * 0.40), 1.6);
      }
      targetCtx.restore();
    }

    if (this.paperPattern) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'source-atop';
      targetCtx.globalAlpha = 0.20;
      targetCtx.fillStyle = this.paperPattern;
      targetCtx.fillRect(0, 0, W, H);
      targetCtx.restore();
    }

    if (rippleState && rippleState.alpha > 0.01) {
      const rx = rippleState.localU * W;
      const ry = rippleState.v * H + 2;
      const rad = rippleState.radiusPx;
      targetCtx.save();
      targetCtx.translate(rx, ry);
      targetCtx.scale(1.0, 0.36);
      targetCtx.strokeStyle = `rgba(48, 45, 40, ${(rippleState.alpha * 0.90).toFixed(3)})`;
      targetCtx.lineWidth = 2.0;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, rad, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.restore();
    }
  }

  /**
   * Overlay an organic sumi-ink load-bearing main-bough core (`有机水墨深墨主枝实影核心`) strictly inside
   * the projected pine silhouette envelope!
   *  - Outer pine-needle clusters remain light, airy, and translucent (`peakAlpha <= 0.41`);
   *  - Directly along `transform.sampleWalkablePineSpineY(x)`, a gnarly hand-brushed dark sumi main branch
   *    deepens the load-bearing bough underfoot so the traveler visibly steps on solid dark pine wood
   *    rather than floating on pale outer needle mist, while strictly clipped inside the pine silhouette!
   */
  _overlayLoadBearingMainBoughCore(targetCtx, sil, transform, { seed = 1.0, coreAlpha = 0.48 } = {}) {
    const drawable = sil?.inkCanvas ?? sil;
    if (!drawable || !transform || typeof transform.sampleWalkablePineSpineY !== 'function') return;

    const W = this.width;
    const H = this.height;
    const pStart = transform.projectedStartPoint;
    const pEnd = transform.projectedEndPoint;
    const xMin = Math.max(0, Math.min(pStart.x, pEnd.x) - 10);
    const xMax = Math.min(W, Math.max(pStart.x, pEnd.x) + 10);
    if (xMax - xMin < 16) return;

    const [a, b, c, d, e, f] = transform.matrix || transform;
    const coreCtx = this.boughCoreCtx;
    const clipCtx = this.boughClipCtx;
    coreCtx.clearRect(0, 0, W, H);
    clipCtx.clearRect(0, 0, W, H);

    // 1. Build softly-bridged silhouette envelope mask (`blur(3.2px)`) from the real pine artwork so tiny 1–2px
    //    inter-needle gaps inside the bough bridge solidly underfoot, yet NEVER protrude past the real pine contour!
    clipCtx.save();
    if ('filter' in clipCtx) clipCtx.filter = 'blur(3.2px)';
    clipCtx.globalAlpha = 1.0;
    clipCtx.transform(a, b, c, d, e, f);
    clipCtx.drawImage(drawable, 0, 0);
    clipCtx.restore();
    clipCtx.save();
    clipCtx.globalAlpha = 0.95;
    clipCtx.drawImage(this.boughClipCanvas, 0, 0);
    clipCtx.restore();

    // 2. Paint organic variable-width gnarly sumi-e main-bough brush strokes along the walkable bough spine
    const span = Math.max(1, xMax - xMin);
    const steps = Math.max(36, Math.round(span / 4));
    coreCtx.save();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wx = xMin + t * span;
      const spineY = transform.sampleWalkablePineSpineY(wx);
      const rootTaper = 0.80 + 0.36 * (1 - Math.abs(wx - pStart.x) / span);
      const knotMod =
        1.0 +
        0.18 * Math.sin(t * 13.7 + seed) +
        0.11 * Math.cos(t * 27.3 + seed * 2.1);
      const rx = 8.8 * rootTaper;
      const ry = 7.2 * rootTaper * knotMod;
      const cy = spineY + 4.4 * rootTaper + 1.1 * Math.sin(t * 17.1 + seed);

      const endFeather = Math.sin(Math.PI * clamp((wx - xMin) / span, 0, 1));
      const dabA = coreAlpha * (0.40 + 0.60 * Math.pow(endFeather, 0.35));
      if (dabA <= 0.01) continue;

      coreCtx.save();
      coreCtx.translate(wx, cy);
      coreCtx.scale(rx, ry);
      const g = coreCtx.createRadialGradient(0, -0.18, 0.08, 0, 0.05, 1.0);
      g.addColorStop(0, `rgba(32, 30, 26, ${Math.min(0.66, dabA * 1.18).toFixed(3)})`);
      g.addColorStop(0.56, `rgba(40, 38, 34, ${(dabA * 0.80).toFixed(3)})`);
      g.addColorStop(1, 'rgba(46, 43, 38, 0)');
      coreCtx.fillStyle = g;
      coreCtx.beginPath();
      coreCtx.arc(0, 0, 1.0, 0, Math.PI * 2);
      coreCtx.fill();
      coreCtx.restore();
    }
    coreCtx.restore();

    // 3. Strictly clip main-bough core INSIDE the real projected pine silhouette contour!
    coreCtx.save();
    coreCtx.globalCompositeOperation = 'destination-in';
    coreCtx.drawImage(this.boughClipCanvas, 0, 0);
    coreCtx.restore();

    // 4. Composite rich sumi main-bough core onto the translucent pine shadow layer
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'source-over';
    targetCtx.globalAlpha = 0.88;
    targetCtx.drawImage(this.boughCoreCanvas, 0, 0);
    targetCtx.restore();
  }

  updateAct2(evaluation, rippleState = null) {
    const rKey =
      rippleState && rippleState.act === 2 && rippleState.alpha > 0.01
        ? `${rippleState.localU.toFixed(3)}:${rippleState.radiusPx.toFixed(1)}`
        : 'none';
    const sig = `${evaluation.act2.sunAngleDeg.toFixed(2)}|${rKey}`;
    if (sig === this.lastAct2Sig) return false;
    this.lastAct2Sig = sig;

    const W = this.width;
    const H = this.height;
    const ctx = this.act2ShadowCtx;
    ctx.clearRect(0, 0, W, H);

    const sil = this.assets.leftPineSilhouette;
    if (sil) {
      // Exact shared transform with `scroll2d.mjs` (`computeAct2PineShadowTransform`)
      const transform = computeAct2PineShadowTransform(evaluation.act2.sunAngleDeg, sil, SCROLL_CONFIG);

      renderProjectedPineShadow(ctx, sil, transform, {
        peakAlpha: 0.41,
        rainBleedPx: 2.0,
      });
      this._overlayLoadBearingMainBoughCore(ctx, sil, transform, { seed: 1.7, coreAlpha: 0.48 });
    }

    this._applyMaskPaperAndRipple(
      ctx,
      this.act2ReceiverMask,
      rippleState && rippleState.act === 2 ? rippleState : null
    );
    return true;
  }

  updateAct3(evaluation, _unused = 1, rippleState = null) {
    const rKey =
      rippleState && rippleState.act === 3 && rippleState.alpha > 0.01
        ? `${rippleState.localU.toFixed(3)}:${rippleState.radiusPx.toFixed(1)}`
        : 'none';
    const sig = `${evaluation.act3.sunAngleDeg.toFixed(2)}|${rKey}`;
    if (sig === this.lastAct3Sig) return false;
    this.lastAct3Sig = sig;

    const W = this.width;
    const H = this.height;
    const ctx = this.act3ShadowCtx;
    ctx.clearRect(0, 0, W, H);

    const sil = this.assets.rightPineSilhouette;
    if (sil) {
      // Exact shared transform with `scroll2d.mjs` (`computeAct3PineShadowTransform`)
      const transform = computeAct3PineShadowTransform(evaluation.act3.sunAngleDeg, sil, SCROLL_CONFIG);

      renderProjectedPineShadow(ctx, sil, transform, {
        peakAlpha: 0.41,
        rainBleedPx: 2.0,
      });
      this._overlayLoadBearingMainBoughCore(ctx, sil, transform, { seed: 3.4, coreAlpha: 0.50 });
    }

    this._applyMaskPaperAndRipple(
      ctx,
      this.act3ReceiverMask,
      rippleState && rippleState.act === 3 ? rippleState : null
    );
    return true;
  }

  updateAct4(evaluation, rippleState = null) {
    const f = evaluation.act4;
    const rKey =
      rippleState && rippleState.act === 4 && rippleState.alpha > 0.01
        ? `${rippleState.localU.toFixed(3)}:${rippleState.radiusPx.toFixed(1)}`
        : 'none';
    const sig = `${f.lanternHungOnPole ? 1 : 0}|${f.lanternLocalUv.u.toFixed(4)}:${f.lanternLocalUv.v.toFixed(4)}|${rKey}`;
    if (sig === this.lastAct4Sig) return false;
    this.lastAct4Sig = sig;

    const W = this.width;
    const H = this.height;
    const ctx = this.act4ShadowCtx;
    ctx.clearRect(0, 0, W, H);

    const sil = this.assets.ferryArchSilhouette;
    if (sil && f.lanternHungOnPole) {
      // Exact shared transform with `scroll2d.mjs` (`computeAct4ArchShadowTransform`), anchoring the
      // stone-arch shoulders directly to East & West ferry stone piers (ZERO fake gray line across hollow water opening!)
      const transform = computeAct4ArchShadowTransform(
        f.shadowStartLocalUv,
        f.shadowEndLocalUv,
        sil,
        SCROLL_CONFIG
      );

      const peakAlpha = clamp(0.41 - (f.magnification - 1.3) * 0.014, 0.36, 0.41);
      renderProjectedPineShadow(ctx, sil, transform, {
        peakAlpha,
        rainBleedPx: 2.1,
      });
    }

    this._applyMaskPaperAndRipple(
      ctx,
      this.act4ReceiverMask,
      rippleState && rippleState.act === 4 ? rippleState : null,
      { isWaterSurface: true }
    );
    return true;
  }
}
