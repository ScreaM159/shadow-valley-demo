// Pure Hand-Painted 3-Frame Water-Ink Narrative Opening Cinematic (`src/client/openingCinematic.mjs`)
// (`影谷长卷` v9 — ~13.0s, ZERO procedural geometric brush/inkstone/capsules, 2x/3x DPR razor-sharp KaiTi calligraphy)
//
// Three-Frame Hand-Painted Sequence:
//  - Frame 1 (`0.0s ~ 4.3s`) : `opening_1_inkspill.jpg` — Rainy window & overturned inkpot spilling across the scroll
//  - Frame 2 (`4.3s ~ 8.6s`) : `opening_2_awakening.jpg` — Hooded ink traveler awakening on the rain-wet stone trail
//  - Frame 3 (`8.6s ~ 13.0s`): `opening_3_lantern.jpg` — Sheer cliff, warm glowing Cinnabar Lantern in the low pavilion,
//                              distant high peak pavilion, & grand title `《影谷长卷》`, dissolving smoothly into Act 1!

import { clamp, smoothstep, hermite01 } from '../logic/ik2d.mjs';
import { V9_ACTS } from '../logic/story.mjs';

export const OPENING_DURATION_SEC = 13.0;

const CALLIGRAPHY_FONT =
  '"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "FangSong", "Songti SC", "SimSun", serif';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class OpeningCinematic2D {
  constructor(assets, width = 1344, height = 756) {
    this.assets = assets;
    this.width = width;
    this.height = height;

    this.active = true;
    this.timeSec = 0;
    this.skipping = false;
    this.skipTimer = 0;
    this.skipDuration = 0.55;
    this.playedChimeMask = 0;
  }

  reset() {
    this.active = true;
    this.timeSec = 0;
    this.skipping = false;
    this.skipTimer = 0;
    this.playedChimeMask = 0;
  }

  seek(targetSec) {
    this.active = targetSec < OPENING_DURATION_SEC;
    this.timeSec = clamp(targetSec, 0, OPENING_DURATION_SEC);
    this.skipping = false;
    this.skipTimer = 0;
  }

  triggerSmoothSkip() {
    if (!this.active || this.skipping) return;
    if (this.timeSec >= OPENING_DURATION_SEC - 0.5) return;
    this.skipping = true;
    this.skipTimer = 0;
  }

  completeInstant() {
    this.active = false;
    this.skipping = false;
    this.timeSec = OPENING_DURATION_SEC;
  }

  update(dt, audio = null) {
    if (!this.active) return false;

    if (this.skipping) {
      this.skipTimer += dt;
      if (this.skipTimer >= this.skipDuration) {
        this.completeInstant();
        return false;
      }
      return true;
    }

    this.timeSec += dt;

    // Gentle Guqin harmonic chimes on frame transitions (if audio context is already unlocked)
    if (audio && typeof audio.playSnap === 'function' && audio.ctx && audio.ctx.state === 'running') {
      const cues = [0.25, 4.35, 8.65];
      for (let i = 0; i < cues.length; i++) {
        const bit = 1 << i;
        if (!(this.playedChimeMask & bit) && this.timeSec >= cues[i]) {
          this.playedChimeMask |= bit;
          if (i === 2 && typeof audio.playMagneticSnap === 'function') {
            audio.playMagneticSnap(1);
          } else {
            audio.playSnap();
          }
        }
      }
    }

    if (this.timeSec >= OPENING_DURATION_SEC) {
      this.completeInstant();
      return false;
    }
    return true;
  }

  getScrollParameters() {
    if (!this.active) {
      return {
        isOpening: false,
        timeSec: OPENING_DURATION_SEC,
        deskZoom: 1.0,
        openingOverlayAlpha: 0.0,
        travelerAlpha: 1.0,
        act1NarrativeAlpha: 1.0,
        rainAlpha: 1.0,
        colophonAlpha: 1.0,
        rightCleanVeilProgress: 1.0,
      };
    }

    const t = this.timeSec;
    const endDissolve = 1 - smoothstep(11.65, OPENING_DURATION_SEC, t);
    const skipFade = this.skipping ? 1 - hermite01(this.skipTimer / this.skipDuration) : 1.0;
    const overlayAlpha = clamp(endDissolve * skipFade, 0, 1);

    return {
      isOpening: true,
      isSkipping: this.skipping,
      skipProgress: 1 - skipFade,
      timeSec: t,
      deskZoom: 1.0, // Full-bleed hand-painted frames (zero dark desk border!)
      openingOverlayAlpha: overlayAlpha,
      travelerAlpha: clamp(1 - overlayAlpha * 0.85, 0.15, 1.0),
      act1NarrativeAlpha: clamp(1 - overlayAlpha, 0, 1),
      rainAlpha: clamp(0.35 + 0.65 * (1 - overlayAlpha), 0.35, 1.0),
      colophonAlpha: clamp(1 - overlayAlpha, 0, 1),
      rightCleanVeilProgress: 1.0,
    };
  }

  _drawKenBurnsFrame(ctx, img, progress, { zoomFrom = 1.008, zoomTo = 1.052, panFromX = 0, panToX = -18, panFromY = 0, panToY = -8, alpha = 1.0 }) {
    if (!img || alpha <= 0.004) return;
    const W = this.width;
    const H = this.height;
    const p = clamp(progress, 0, 1);
    const z = lerp(zoomFrom, zoomTo, p);
    const px = lerp(panFromX, panToX, p);
    const py = lerp(panFromY, panToY, p);

    const dw = W * z;
    const dh = H * z;
    const dx = (W - dw) * 0.5 + px;
    const dy = (H - dh) * 0.5 + py;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  _drawOpeningCalligraphy(ctx, lines, { x = 78, y = 138, alpha = 1.0, showGrandTitle = false, titleAlpha = 0 }) {
    if (alpha <= 0.008 && titleAlpha <= 0.008) return;

    ctx.save();
    // Soft Xuan-paper radial mist cushion so calligraphy stays crisp & airy on pure raw paper
    const mistA = Math.max(alpha, titleAlpha);
    ctx.save();
    ctx.globalAlpha = mistA * 0.86;
    ctx.translate(x + 215, y + (showGrandTitle ? 88 : 26));
    ctx.scale(285, showGrandTitle ? 135 : 74);
    const mg = ctx.createRadialGradient(0, 0, 0.14, 0, 0, 1.0);
    mg.addColorStop(0, 'rgba(244, 240, 229, 0.92)');
    mg.addColorStop(0.66, 'rgba(244, 240, 229, 0.62)');
    mg.addColorStop(1, 'rgba(244, 240, 229, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (alpha > 0.008 && lines && lines.length > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `22px ${CALLIGRAPHY_FONT}`;
      ctx.fillStyle = 'rgba(26, 24, 21, 0.90)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], x, y + i * 38);
      }
      ctx.restore();
    }

    if (showGrandTitle && titleAlpha > 0.008) {
      ctx.save();
      ctx.globalAlpha = clamp(titleAlpha, 0, 1);
      const tx = x + 12;
      const ty = y + 118;

      ctx.font = `600 48px ${CALLIGRAPHY_FONT}`;
      ctx.fillStyle = 'rgba(24, 22, 19, 0.92)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const titleStr = '影 谷 长 卷';
      ctx.fillText(titleStr, tx, ty);

      const titleW = ctx.measureText(titleStr).width;
      if (this.assets?.sealColophonCanvas) {
        const sealSz = 34;
        ctx.drawImage(this.assets.sealColophonCanvas, tx + titleW + 16, ty - sealSz * 0.5 - 1, sealSz, sealSz);
      }

      ctx.font = `16.5px ${CALLIGRAPHY_FONT}`;
      ctx.fillStyle = 'rgba(62, 58, 50, 0.78)';
      ctx.fillText('夜 雨 坠 墨  ·  借 影 寻 灯  ·  化 拱 渡 江', tx + 2, ty + 42);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Render the 3-frame hand-painted opening directly onto the HiDPI `scrollCtx` (`1344 x 756` logical, `>= 2x DPR` physical)
   * over the live Act 1 scene so the final dissolve (`11.65s -> 13.0s`) reveals Act 1 seamlessly with zero cut!
   */
  renderOverlay(sCtx, params) {
    if (!this.active || !params || params.openingOverlayAlpha <= 0.004) return;
    const frames = this.assets?.openingFrames;
    if (!frames || frames.length < 3) return;

    const W = this.width;
    const H = this.height;
    const t = this.timeSec;
    const masterAlpha = params.openingOverlayAlpha;

    sCtx.save();
    sCtx.globalAlpha = masterAlpha;

    // Warm Xuan paper base behind cross-dissolving frames
    sCtx.fillStyle = '#F3F0E5';
    sCtx.fillRect(0, 0, W, H);

    // Cross-dissolve weights across Frame 1 (0..4.3s), Frame 2 (4.3..8.6s), Frame 3 (8.6..13.0s)
    const blend12 = smoothstep(3.85, 4.80, t);
    const blend23 = smoothstep(8.15, 9.10, t);

    const a1 = 1 - blend12;
    const a2 = blend12 * (1 - blend23);
    const a3 = blend23;

    if (a1 > 0.004) {
      this._drawKenBurnsFrame(sCtx, frames[0], t / 4.8, {
        zoomFrom: 1.005,
        zoomTo: 1.048,
        panFromX: 8,
        panToX: -14,
        panFromY: 4,
        panToY: -8,
        alpha: a1,
      });
    }
    if (a2 > 0.004) {
      this._drawKenBurnsFrame(sCtx, frames[1], (t - 3.85) / 5.25, {
        zoomFrom: 1.008,
        zoomTo: 1.052,
        panFromX: 10,
        panToX: -16,
        panFromY: 2,
        panToY: -6,
        alpha: a2,
      });
    }
    if (a3 > 0.004) {
      this._drawKenBurnsFrame(sCtx, frames[2], (t - 8.15) / 4.85, {
        zoomFrom: 1.005,
        zoomTo: 1.046,
        panFromX: 6,
        panToX: -12,
        panFromY: 4,
        panToY: -6,
        alpha: a3,
      });
    }

    // Gentle Xuan-paper ink-wash mist pulse during frame transitions (`水墨晕染叠化`)
    const transPulse =
      Math.sin(Math.PI * clamp((t - 3.85) / 0.95, 0, 1)) * 0.22 +
      Math.sin(Math.PI * clamp((t - 8.15) / 0.95, 0, 1)) * 0.22;
    if (transPulse > 0.01) {
      sCtx.fillStyle = `rgba(243, 240, 229, ${transPulse.toFixed(3)})`;
      sCtx.fillRect(0, 0, W, H);
    }

    // Crisp 2x/3x DPR KaiTi narrative captions in upper-left Xuan-paper blank space
    const storyFrames = V9_ACTS[0].frames;
    const cap1Alpha = smoothstep(0.35, 1.05, t) * (1 - smoothstep(3.55, 4.15, t));
    const cap2Alpha = smoothstep(4.65, 5.35, t) * (1 - smoothstep(7.85, 8.45, t));
    const cap3Alpha = smoothstep(8.95, 9.65, t) * (1 - smoothstep(11.65, 12.45, t));
    const titleAlpha = smoothstep(9.35, 10.20, t) * (1 - smoothstep(11.75, 12.60, t));

    if (cap1Alpha > 0.01) {
      this._drawOpeningCalligraphy(sCtx, storyFrames[0].lines, {
        x: 76,
        y: 142,
        alpha: cap1Alpha,
      });
    }
    if (cap2Alpha > 0.01) {
      this._drawOpeningCalligraphy(sCtx, storyFrames[1].lines, {
        x: 76,
        y: 142,
        alpha: cap2Alpha,
      });
    }
    if (cap3Alpha > 0.01 || titleAlpha > 0.01) {
      this._drawOpeningCalligraphy(sCtx, storyFrames[2].lines, {
        x: 76,
        y: 126,
        alpha: cap3Alpha,
        showGrandTitle: true,
        titleAlpha,
      });
    }

    sCtx.restore();
  }
}
