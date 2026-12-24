// Pure 2D Four-Act (`5376 x 756`) Water-Ink Handscroll, Pure Wet-Ink Pines, Chapter 2 Point-Light Ferry & HiDPI Renderer
// (`src/client/scrollCanvas2d.mjs` — `影谷长卷` v9 Final)

import {
  SCROLL_CONFIG,
  Y_GRAPH,
  getActSweetSpotAngles,
  actSunAngleToLocalUv,
  sampleGraphPosition,
  computeLightRays,
} from '../logic/scroll2d.mjs';
import { V9_ACTS } from '../logic/story.mjs';
import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { ActShadowProjector2D } from './inkBridgeCanvas.mjs';
import { InkTraveler2DRenderer, drawPendulumCinnabarLantern } from './inkTraveler2d.mjs';

const PANEL_W = SCROLL_CONFIG.panelWidth;   // 1344
const PANEL_H = SCROLL_CONFIG.canvasHeight; // 756
const MAX_CAMERA_X = SCROLL_CONFIG.totalWidth - PANEL_W; // 4032
const SCROLL_ASPECT = PANEL_W / PANEL_H;
const CALLIGRAPHY_FONT =
  '"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "FangSong", "Songti SC", "SimSun", serif';

function fract(x) {
  return x - Math.floor(x);
}

export class InkScrollCanvas2D {
  constructor(container, assets) {
    this.container = container;
    this.assets = assets;

    this.viewWidth = Math.max(1, container.clientWidth || window.innerWidth || PANEL_W);
    this.viewHeight = Math.max(1, container.clientHeight || window.innerHeight || PANEL_H);

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'shadow-valley-main-canvas';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx = this.canvas.getContext('2d');

    container.innerHTML = '';
    container.appendChild(this.canvas);

    // Mobile caps DPR gently at 2.5x for silky 60 FPS; desktop enforces >= 2x Retina (>= 2688 x 1512)
    this.renderDpr = this._computeOptimalDpr(this.viewWidth, this.viewHeight);

    this.scrollCanvas = document.createElement('canvas');
    this.scrollCanvas.width = Math.round(PANEL_W * this.renderDpr);
    this.scrollCanvas.height = Math.round(PANEL_H * this.renderDpr);
    this.scrollCtx = this.scrollCanvas.getContext('2d');

    this.shadowProjector = new ActShadowProjector2D(assets, PANEL_W, PANEL_H);
    this.travelerRenderer = new InkTraveler2DRenderer(
      assets.inkPalette,
      assets.paperFiber,
      assets.walk8LanternImg || null,
      assets.walk8EmptyImg || null
    );

    // 76 delicate slanting pale-ink mountain drizzle threads
    this.rainStreaks = [];
    for (let i = 0; i < 76; i++) {
      this.rainStreaks.push({
        x0: fract(Math.sin(i * 91.7 + 13.3) * 43758.5453) * PANEL_W,
        y0: fract(Math.sin(i * 47.3 + 71.9) * 29381.1357) * PANEL_H,
        speed: 340 + ((i * 29) % 155),
        len: 18 + ((i * 17) % 26),
        width: 0.52 + ((i * 7) % 5) * 0.11,
        alpha: 0.085 + ((i * 13) % 7) * 0.018,
        slant: 0.25 + ((i * 5) % 4) * 0.014,
      });
    }

    this.rainRippleSlots = [];
    for (let i = 0; i < 26; i++) {
      this.rainRippleSlots.push({
        period: 1.08 + ((i * 19) % 9) * 0.085,
        phaseOffset: fract(i * 0.371 + 0.13),
        uBias: fract(Math.sin(i * 63.1 + 9.2) * 15731.7),
        maxRadius: 4.6 + (i % 4) * 1.3,
        kind: i % 7,
      });
    }

    // Sparse drifting wet-ink bamboo leaves for Ch.1 post-rain mountain valley (2~3 gently visible in Act 1~2)
    this.wetBambooLeaves = [];
    for (let i = 0; i < 7; i++) {
      this.wetBambooLeaves.push({
        worldX0: 2150 + fract(Math.sin(i * 73.9 + 5.7) * 19457.3) * 3050,
        y0: 85 + fract(Math.sin(i * 31.7 + 19.1) * 24851.9) * 430,
        vx: -(19 + (i % 4) * 4.5),
        vy: 12.5 + (i % 3) * 3.8,
        len: 8.8 + (i % 4) * 1.5,
        width: 2.1 + (i % 3) * 0.35,
        swayFreq: 1.15 + (i % 4) * 0.24,
        tumbleFreq: 1.55 + (i % 3) * 0.32,
        phase: i * 1.37,
        alpha: 0.22 + (i % 3) * 0.045,
      });
    }

    // Sparse drifting night-river reed-fluff motes for Ch.2 Act 4 Cold River
    this.act4ReedFluffs = [];
    for (let i = 0; i < 6; i++) {
      this.act4ReedFluffs.push({
        x0: 240 + fract(Math.sin(i * 53.3 + 11.4) * 18371.5) * 680,
        y0: 486 + fract(Math.sin(i * 89.1 + 41.2) * 31729.1) * 205,
        vx: -(7.5 + (i % 3) * 2.8),
        vy: -1.6 + (i % 3) * 1.2,
        r: 1.15 + (i % 3) * 0.35,
        phase: i * 1.61,
        alpha: 0.20 + (i % 3) * 0.05,
      });
    }

    // Pre-allocate lightweight offscreen buffer & open-water mask for Act 4 Cold River real-time mirror reflection
    this._initAct4RiverReflectionBuffers();

    this.pointerNdcX = 0;
    this.pointerNdcY = 0;
    this.panOffsetX = 0;
    this.panOffsetY = 0;
    this.parallaxEnabled = true;

    this.sun2HoverBlend = 0;
    this.sun3HoverBlend = 0;
    this.pavilionHoverBlend = 0;
    this.poleHoverBlend = 0;

    this.cameraX = 3 * PANEL_W;
    this.viewportRect = { drawX: 0, drawY: 0, drawW: PANEL_W, drawH: PANEL_H };
    this.resize(this.viewWidth, this.viewHeight);
  }

  _isMobileViewport(width = this.viewWidth, height = this.viewHeight) {
    const coarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    return Boolean(coarse || Math.min(width, height) <= 540);
  }

  _computeOptimalDpr(width, height) {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    if (this._isMobileViewport(width, height)) {
      return Math.min(2.5, Math.max(1.5, raw));
    }
    return Math.min(3, Math.max(2, raw));
  }

  resize(width, height) {
    this.viewWidth = Math.max(1, width);
    this.viewHeight = Math.max(1, height);
    const dpr = this._computeOptimalDpr(this.viewWidth, this.viewHeight);
    this.renderDpr = dpr;
    this.canvas.width = Math.round(this.viewWidth * dpr);
    this.canvas.height = Math.round(this.viewHeight * dpr);
    const targetBufW = Math.round(PANEL_W * dpr);
    const targetBufH = Math.round(PANEL_H * dpr);
    if (this.scrollCanvas.width !== targetBufW || this.scrollCanvas.height !== targetBufH) {
      this.scrollCanvas.width = targetBufW;
      this.scrollCanvas.height = targetBufH;
    }
  }

  setPointerNdc(ndcX, ndcY) {
    this.pointerNdcX = clamp(ndcX, -1, 1);
    this.pointerNdcY = clamp(ndcY, -1, 1);
  }

  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const ndcX = (lx / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((ly / Math.max(1, rect.height)) * 2 - 1);

    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    const rawU = (lx - drawX) / Math.max(1, drawW);
    const rawV = (ly - drawY) / Math.max(1, drawH);
    const screenU = clamp(rawU, 0, 1);
    const screenV = clamp(rawV, 0, 1);
    const inScrollBounds = rawU >= -0.06 && rawU <= 1.06 && rawV >= -0.08 && rawV <= 1.08;

    const worldX = this.cameraX + screenU * PANEL_W;
    const worldY = screenV * PANEL_H;
    return { screenU, screenV, rawU, rawV, inScrollBounds, worldX, worldY, ndcX, ndcY };
  }

  worldToClient(worldX, worldY) {
    const rect = this.canvas.getBoundingClientRect();
    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    const u = (worldX - this.cameraX) / PANEL_W;
    const v = worldY / PANEL_H;
    return {
      clientX: rect.left + drawX + u * drawW,
      clientY: rect.top + drawY + v * drawH,
      cssPerWorldPx: drawW / PANEL_W,
    };
  }

  _initAct4RiverReflectionBuffers() {
    // Open river water bounding box in Act 4 (`worldX: 160..1080, worldY: 500..754`)
    this.act4ReflBounds = { x: 160, y: 500, w: 920, h: 254, waterlineY: 504 };
    const { x, y, w, h } = this.act4ReflBounds;

    this.act4ReflBufCanvas = document.createElement('canvas');
    this.act4ReflBufCanvas.width = w;
    this.act4ReflBufCanvas.height = h;
    this.act4ReflBufCtx = this.act4ReflBufCanvas.getContext('2d');

    this.act4WaterMaskCanvas = document.createElement('canvas');
    this.act4WaterMaskCanvas.width = w;
    this.act4WaterMaskCanvas.height = h;
    const mCtx = this.act4WaterMaskCanvas.getContext('2d');

    // Sample Act 4 background (`masterScrollBaseCanvas`) to mask reflections strictly to open river water (`lum > 175`)
    // so mirrored arches & traveler NEVER bleed onto dark shore rocks or stone piers!
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tCtx = tmp.getContext('2d');
    tCtx.drawImage(this.assets.masterScrollBaseCanvas, x, y, w, h, 0, 0, w, h);
    const srcData = tCtx.getImageData(0, 0, w, h).data;
    const outImg = mCtx.createImageData(w, h);
    const dst = outImg.data;

    for (let py = 0; py < h; py++) {
      const wy = y + py;
      const topFeather = smoothstep(500, 513, wy);
      const bottomFade = 1.0 - smoothstep(695, 752, wy) * 0.72;
      const depthFade = 0.88 - (py / h) * 0.46;

      for (let px = 0; px < w; px++) {
        const wx = x + px;
        const idx = (py * w + px) * 4;
        const lum = 0.299 * srcData[idx] + 0.587 * srcData[idx + 1] + 0.114 * srcData[idx + 2];

        // Open water paper luminance in `ch2_night_ferry_bg.jpg` is `205..242`; dark shore rocks are `< 165`
        const waterOpen = smoothstep(172, 214, lum);
        const horizFeather = smoothstep(168, 228, wx) * (1.0 - smoothstep(875, 965, wx));
        const maskA = clamp(waterOpen * topFeather * bottomFade * depthFade * horizFeather, 0, 1);

        dst[idx] = 255;
        dst[idx + 1] = 255;
        dst[idx + 2] = 255;
        dst[idx + 3] = Math.round(maskA * 255);
      }
    }
    mCtx.putImageData(outImg, 0, 0);
  }

  _drawAct1InkTideBreathing(ctx, { alpha = 1.0, timeSec = 0 }) {
    if (alpha <= 0.01) return;
    const ox = SCROLL_CONFIG.actOffsetX[1]; // 4032
    const breath = 0.5 + 0.5 * Math.sin(timeSec * 1.15);
    const slowCapillary = 0.5 + 0.5 * Math.sin(timeSec * 0.52 + 0.8);
    const shiftX = Math.sin(timeSec * 0.72) * 7.5;

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // 1. Deep wet-ink core plumes breathing slowly along the spilled ink edge
    const plumes = [
      { u: 0.77, v: 0.24, r: 94, a: 0.08 + 0.04 * breath },
      { u: 0.75, v: 0.46, r: 108, a: 0.09 + 0.05 * breath },
      { u: 0.80, v: 0.70, r: 98, a: 0.08 + 0.04 * breath },
    ];
    for (const p of plumes) {
      const cx = ox + p.u * PANEL_W - shiftX;
      const cy = p.v * PANEL_H;
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, p.r);
      g.addColorStop(0, `rgba(44, 42, 38, ${p.a.toFixed(3)})`);
      g.addColorStop(0.6, `rgba(56, 54, 49, ${(p.a * 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(56, 54, 49, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Xuan-paper capillary wet-ink bleed tendrils (`卷首宣纸毛细活墨微洇染`)
    // Ultra-gentle organic lobes creeping & receding along the ink frontier (`u ≈ 0.718..0.815`), never crowding the path
    const capillaryLobes = [
      { u: 0.734, v: 0.16, rx: 46, ry: 22, rot: -0.18, ph: 0.0, amp: 10.5 },
      { u: 0.724, v: 0.29, rx: 54, ry: 26, rot: 0.12, ph: 1.1, amp: 12.0 },
      { u: 0.718, v: 0.41, rx: 58, ry: 28, rot: -0.09, ph: 2.3, amp: 13.5 },
      { u: 0.726, v: 0.54, rx: 52, ry: 25, rot: 0.16, ph: 3.4, amp: 11.5 },
      { u: 0.742, v: 0.65, rx: 48, ry: 23, rot: -0.14, ph: 4.5, amp: 9.5 },
      { u: 0.768, v: 0.77, rx: 50, ry: 24, rot: 0.08, ph: 5.3, amp: 8.5 },
    ];
    for (const lb of capillaryLobes) {
      const wave = 0.5 + 0.5 * Math.sin(timeSec * 0.62 + lb.ph);
      const creepPx = wave * lb.amp;
      const cx = ox + lb.u * PANEL_W - creepPx - shiftX * 0.45;
      const cy = lb.v * PANEL_H + Math.cos(timeSec * 0.48 + lb.ph) * 3.5;
      const rx = lb.rx * (0.90 + 0.18 * wave);
      const ry = lb.ry * (0.92 + 0.14 * slowCapillary);
      const lobeAlpha = 0.052 + 0.048 * wave;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(lb.rot);
      ctx.scale(rx, ry);
      const cg = ctx.createRadialGradient(0.18, 0, 0.08, 0, 0, 1.0);
      cg.addColorStop(0, `rgba(42, 41, 37, ${lobeAlpha.toFixed(3)})`);
      cg.addColorStop(0.68, `rgba(54, 52, 47, ${(lobeAlpha * 0.56).toFixed(3)})`);
      cg.addColorStop(0.88, `rgba(46, 44, 40, ${(lobeAlpha * 0.34).toFixed(3)})`); // Subtle Xuan capillary watermark rim (`水线`)
      cg.addColorStop(1, 'rgba(54, 52, 47, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawFootstepWaterRings(ctx, footWaterRings = []) {
    if (!footWaterRings || footWaterRings.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (const ring of footWaterRings) {
      const p = clamp(ring.age / Math.max(0.08, ring.maxAge || 0.5), 0, 1);
      const fade = Math.pow(1 - p, 1.28);
      if (fade <= 0.01) continue;
      const s = ring.scale || 1.0;
      const rOuter = (2.6 + p * 12.8) * s;
      const rInner = (1.2 + p * 7.2) * s;

      ctx.save();
      ctx.translate(ring.x, ring.y + 0.8 * s);
      ctx.scale(1.0, 0.36);

      ctx.strokeStyle = `rgba(46, 48, 45, ${(0.42 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.85, 1.45 * (1 - p * 0.42));
      ctx.beginPath();
      ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
      ctx.stroke();

      if (p > 0.08) {
        ctx.strokeStyle = `rgba(54, 56, 52, ${(0.26 * fade).toFixed(3)})`;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.arc(0, 0, rInner, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawCh1PostRainAtmosphereAndSunlight(
    ctx,
    evaluation,
    { sunPartedCloudsBlend = 0, retrievedLantern = false, timeSec = 0 }
  ) {
    // 1. Subtle cool wet-ink celadon-grey post-rain atmosphere over Ch.1 (`worldX: 1650..5376`) before lantern pickup
    // Transitions smoothly out toward Act 4 (`worldX < 1650`), keeping sat <= 8 (zero neon pixels!)
    const overcastStrength = (1 - clamp(sunPartedCloudsBlend, 0, 1)) * 0.65 + (retrievedLantern ? 0.0 : 0.35);
    if (overcastStrength > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const gCool = ctx.createLinearGradient(1420, 0, 2050, 0);
      const cR = Math.round(255 - 16 * overcastStrength);
      const cG = Math.round(255 - 12 * overcastStrength);
      const cB = Math.round(255 - 9 * overcastStrength);
      gCool.addColorStop(0, 'rgb(255, 255, 255)');
      gCool.addColorStop(1, `rgb(${cR}, ${cG}, ${cB})`);
      ctx.fillStyle = gCool;
      ctx.fillRect(1420, 0, SCROLL_CONFIG.totalWidth - 1420, PANEL_H);
      ctx.restore();
    }

    // 2. Poetic "Parting Clouds for Sunlight" (`微光拨云见日`): soft post-rain slanting sky light shafts
    // streaming through the clouds onto stone steps & pine tips once the player first dials the sun orb!
    const shaftBlend = clamp(sunPartedCloudsBlend, 0, 1);
    if (shaftBlend > 0.02) {
      const pulse = 0.92 + 0.08 * Math.sin(timeSec * 0.85);
      const drawActSunShafts = (act, beams) => {
        const ox = SCROLL_CONFIG.actOffsetX[act];
        const actEv = act === 2 ? evaluation.act2 : evaluation.act3;
        const rayAngle = Math.atan2(actEv.rayPx.y, actEv.rayPx.x);

        for (const b of beams) {
          const sx = ox + b.u * PANEL_W;
          const sy = b.v * PANEL_H;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rayAngle - Math.PI * 0.5);
          const lg = ctx.createLinearGradient(0, 0, 0, b.len);
          const peakA = b.alpha * shaftBlend * pulse;
          lg.addColorStop(0, 'rgba(255, 253, 244, 0)');
          lg.addColorStop(0.22, `rgba(255, 252, 242, ${peakA.toFixed(3)})`);
          lg.addColorStop(0.68, `rgba(253, 250, 239, ${(peakA * 0.58).toFixed(3)})`);
          lg.addColorStop(1, 'rgba(253, 250, 239, 0)');
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(-b.halfW * 0.62, 0);
          ctx.lineTo(b.halfW * 0.62, 0);
          ctx.lineTo(b.halfW * 1.28, b.len);
          ctx.lineTo(-b.halfW * 1.28, b.len);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      };

      drawActSunShafts(2, [
        { u: 0.78, v: 0.06, halfW: 54, len: 510, alpha: 0.17 },
        { u: 0.62, v: 0.04, halfW: 68, len: 545, alpha: 0.19 },
        { u: 0.96, v: 0.08, halfW: 58, len: 490, alpha: 0.14 },
      ]);
      drawActSunShafts(3, [
        { u: 0.84, v: 0.05, halfW: 62, len: 520, alpha: 0.16 },
        { u: 0.66, v: 0.04, halfW: 52, len: 490, alpha: 0.14 },
      ]);
    }
  }

  _drawDriftingValleyMistRibbons(ctx, { timeSec = 0, showAct1 = false, showAct2 = false, showAct3 = false }) {
    if (!showAct1 && !showAct2 && !showAct3) return;

    // Two ultra-soft, low-opacity horizontal slow-drifting mid-valley mist ribbons (`雨歇薄岚`, rendered BEHIND traveler!)
    const spanStart = PANEL_W + 120; // 1464
    const spanLen = SCROLL_CONFIG.totalWidth - spanStart; // 3912
    const ribbons = [
      { baseOffset: 240, speed: 6.2, y: 408, w: 620, h: 96, alpha: 0.10 },
      { baseOffset: 1540, speed: 4.6, y: 654, w: 560, h: 92, alpha: 0.10 },
      { baseOffset: 2780, speed: 5.4, y: 422, w: 640, h: 94, alpha: 0.09 },
      { baseOffset: 3420, speed: 4.1, y: 662, w: 540, h: 88, alpha: 0.10 },
    ];
    ctx.save();
    for (const rb of ribbons) {
      const wx = spanStart + ((((rb.baseOffset - timeSec * rb.speed) % spanLen) + spanLen) % spanLen) - rb.w * 0.35;
      if (wx + rb.w < this.cameraX - 80 || wx > this.cameraX + PANEL_W + 80) continue;
      ctx.globalAlpha = rb.alpha;
      ctx.drawImage(this.assets.mistCanvas, wx, rb.y, rb.w, rb.h);
    }
    ctx.restore();
  }

  _drawDriftingBambooLeaves(ctx, { timeSec = 0, showAct1 = false, showAct2 = false, showAct3 = false }) {
    if (!showAct1 && !showAct2 && !showAct3) return;

    // 2~3 delicate wet-ink bamboo leaves (`湿墨飘叶`) drifting gently on the post-rain valley breeze in Act 1~2
    const leafSpanX = 3150;
    const leafMinX = 2120;
    const leafSpanY = 540;
    ctx.save();
    for (const lf of this.wetBambooLeaves) {
      const wx =
        leafMinX +
        ((((lf.worldX0 - leafMinX + timeSec * lf.vx) % leafSpanX) + leafSpanX) % leafSpanX) +
        Math.sin(timeSec * lf.swayFreq + lf.phase) * 14;
      if (wx < this.cameraX - 30 || wx > this.cameraX + PANEL_W + 30) continue;
      const wy =
        55 + ((((lf.y0 + timeSec * lf.vy) % leafSpanY) + leafSpanY) % leafSpanY) +
        Math.cos(timeSec * lf.swayFreq * 0.8 + lf.phase) * 4.5;

      const yawAngle = 2.45 + Math.sin(timeSec * lf.swayFreq + lf.phase) * 0.34;
      const tumbleScale = 0.42 + 0.58 * Math.abs(Math.cos(timeSec * lf.tumbleFreq + lf.phase));
      const edgeFade = smoothstep(55, 115, wy) * (1 - smoothstep(525, 590, wy));
      const a = lf.alpha * edgeFade;
      if (a <= 0.015) continue;

      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(yawAngle);
      ctx.scale(1.0, tumbleScale);
      ctx.fillStyle = `rgba(46, 45, 40, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(-lf.len * 0.5, 0);
      ctx.quadraticCurveTo(-lf.len * 0.08, -lf.width, lf.len * 0.5, 0);
      ctx.quadraticCurveTo(-lf.len * 0.08, lf.width * 0.82, -lf.len * 0.5, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawTravelerCarriedLanternGroundGlow(ctx, travelerPose, evaluation, { lanternPickupBloom = 0, timeSec = 0 }) {
    const carrying = Boolean(evaluation.traveler.hasLantern);
    if (!carrying && lanternPickupBloom <= 0.01) return;

    const s = travelerPose?.scale || 1.0;
    const dir = (travelerPose?.facing ?? -1) >= 0 ? 1 : -1;
    const drawX = (travelerPose?.x ?? evaluation.traveler.x) + (travelerPose?.stancePinWorldDX ?? 0);
    const groundY = evaluation.traveler.y;
    const staff = this.travelerRenderer.computeStaffGeometry(travelerPose, true);
    const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.1);

    ctx.save();
    // 1. Warm restrained Cinnabar Ground & Step Light Pool (`提灯移动时脚下石阶温润朱砂微光映照`)
    if (carrying) {
      const stepCx = drawX + dir * 8.5 * s;
      const stepCy = groundY + 1.5 * s;
      const rx = (28 + 18 * lanternPickupBloom) * s * pulse;
      const ry = (9.5 + 6.5 * lanternPickupBloom) * s * pulse;

      ctx.save();
      ctx.translate(stepCx, stepCy);
      ctx.scale(rx, ry);
      const sg = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
      sg.addColorStop(0, `rgba(234, 92, 48, ${(0.25 + 0.16 * lanternPickupBloom).toFixed(3)})`);
      sg.addColorStop(0.55, `rgba(226, 82, 44, ${(0.11 + 0.08 * lanternPickupBloom).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(226, 82, 44, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Gentle warm cinnabar illumination washing the traveler's robe hem & sleeve
      const hemR = (26 + 24 * lanternPickupBloom) * s;
      const hg = ctx.createRadialGradient(
        staff.lanternCenter.x,
        staff.lanternCenter.y + 8 * s,
        2 * s,
        staff.lanternCenter.x,
        staff.lanternCenter.y + 8 * s,
        hemR
      );
      hg.addColorStop(0, `rgba(240, 106, 56, ${(0.20 + 0.18 * lanternPickupBloom).toFixed(3)})`);
      hg.addColorStop(0.58, `rgba(230, 88, 48, ${(0.08 + 0.09 * lanternPickupBloom).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(230, 88, 48, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(staff.lanternCenter.x, staff.lanternCenter.y + 8 * s, hemR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Poetic Cinnabar Ink-Breaking Climax Bloom (`取灯刹那朱砂暖晕破墨绽放`)
    if (lanternPickupBloom > 0.01) {
      const p = 1 - lanternPickupBloom;
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const cx = carrying ? staff.lanternCenter.x : drawX;
      const cy = carrying ? staff.lanternCenter.y + 6 * s : groundY - 28 * s;
      const outerR = 24 + easeOut * 138;
      const ringR = 14 + easeOut * 108;

      const bg = ctx.createRadialGradient(cx, cy, 3, cx, cy, outerR);
      bg.addColorStop(0, `rgba(244, 112, 60, ${(0.42 * lanternPickupBloom).toFixed(3)})`);
      bg.addColorStop(0.42, `rgba(234, 90, 48, ${(0.22 * lanternPickupBloom).toFixed(3)})`);
      bg.addColorStop(0.76, `rgba(224, 78, 42, ${(0.08 * lanternPickupBloom).toFixed(3)})`);
      bg.addColorStop(1, 'rgba(224, 78, 42, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fill();

      // Delicate expanding warm cinnabar ink-breaking wave ring
      ctx.strokeStyle = `rgba(222, 74, 42, ${(0.28 * lanternPickupBloom).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAct4CrabShellNightAtmosphere(ctx) {
    // Southern Song Ma Yuan Crab-Shell Blue-Grey Night (`南宋马远式蟹青夜色大留白渐变`)
    // Smoothly transitions across `worldX: 1640 -> 1040` with ZERO hard vertical edge anywhere!
    // Strictly calibrated (`rgb(208, 219, 227)` multiply + horizontally-feathered `rgba(46, 58, 66, 0.07)` mist)
    // so paper blank space retains luminous breathing (`meanLum ~190`), text/shadow remain razor-sharp, and `sat <= 26 < 34` (0 neon pixels!).
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const nightMul = ctx.createLinearGradient(1640, 0, 1020, 0);
    nightMul.addColorStop(0, 'rgb(255, 255, 255)');
    nightMul.addColorStop(0.45, 'rgb(232, 238, 242)');
    nightMul.addColorStop(1, 'rgb(208, 219, 227)');
    ctx.fillStyle = nightMul;
    ctx.fillRect(0, 0, 1650, PANEL_H);
    ctx.restore();

    // Horizontally feathered crab-shell night-sky & river-mist wash (0% at x=1620 -> 100% across x<=1020, zero vertical seam!)
    ctx.save();
    const skyHoriz = ctx.createLinearGradient(1620, 0, 1000, 0);
    skyHoriz.addColorStop(0, 'rgba(48, 62, 70, 0)');
    skyHoriz.addColorStop(0.48, 'rgba(48, 62, 70, 0.036)');
    skyHoriz.addColorStop(1, 'rgba(48, 62, 70, 0.072)');
    ctx.fillStyle = skyHoriz;
    ctx.fillRect(0, 0, 1630, PANEL_H);
    ctx.restore();
  }

  _drawAct4ColdRiverMirrorReflection(
    ctx,
    evaluation,
    { travelerPose, carryingLantern = false, travelerAlpha = 1.0, timeSec = 0 }
  ) {
    if (!this.act4ReflBufCanvas || !this.act4WaterMaskCanvas) return;
    const { x: bx, y: by, w: bw, h: bh, waterlineY } = this.act4ReflBounds;
    const rCtx = this.act4ReflBufCtx;
    rCtx.setTransform(1, 0, 0, 1, 0, 0);
    rCtx.clearRect(0, 0, bw, bh);

    // 1. Vertically mirror (`scale(1, -1)` around `waterlineY = 504`) the 3.07x stone-arch shadow,
    //    East-bank miniature ruined arch, and live Traveler crossing the stone-arch back ("桥上行人、水中双影")!
    rCtx.save();
    rCtx.translate(-bx, 2 * waterlineY - by);
    rCtx.scale(1, -1);

    // 1a. Mirrored 3.07x Giant Stone-Arch & Willow Shadow
    rCtx.save();
    rCtx.globalAlpha = 0.50;
    rCtx.drawImage(this.shadowProjector.act4ShadowCanvas, 0, 0);
    rCtx.restore();

    // 1b. Mirrored East-Bank Miniature Ruined Stone Arch (`ferryOccluderCanvas`)
    const occR = SCROLL_CONFIG.act4OccluderRectUV;
    rCtx.save();
    rCtx.globalAlpha = 0.32;
    rCtx.drawImage(
      this.assets.ferryOccluderCanvas,
      occR.u0 * PANEL_W,
      occR.v0 * PANEL_H,
      (occR.u1 - occR.u0) * PANEL_W,
      (occR.v1 - occR.v0) * PANEL_H
    );
    rCtx.restore();

    // 1c. Mirrored Live Traveler Silhouette when on the river arch or shore brink (`x < 960, y <= 516`)
    if (travelerPose && evaluation.traveler.x < 960 && evaluation.traveler.y <= 516) {
      this.travelerRenderer.render(rCtx, {
        pose: travelerPose,
        footprints: [],
        groundY: evaluation.traveler.y,
        carryingLantern,
        lanternGlowScale: 0.9,
        alpha: clamp(travelerAlpha * 0.66, 0, 0.72),
        timeSec,
      });
    }
    rCtx.restore();

    // 2. Mirrored West-Bank Isolated River Pavilion & Rocky Promontory (`x: 185..410`, waterline `y ≈ 646`)
    const westWaterY = 646;
    rCtx.save();
    rCtx.globalAlpha = 0.22;
    rCtx.translate(-bx, 2 * westWaterY - by);
    rCtx.scale(1, -1);
    rCtx.drawImage(this.assets.masterScrollBaseCanvas, 185, 520, 225, 126, 185, 520, 225, 126);
    if (travelerPose && evaluation.traveler.x <= 415 && evaluation.traveler.y > 516) {
      const localWaterY = Math.max(636, evaluation.traveler.y + 4);
      rCtx.restore();
      rCtx.save();
      rCtx.translate(-bx, 2 * localWaterY - by);
      rCtx.scale(1, -1);
      this.travelerRenderer.render(rCtx, {
        pose: travelerPose,
        footprints: [],
        groundY: evaluation.traveler.y,
        carryingLantern,
        lanternGlowScale: 0.8,
        alpha: clamp(travelerAlpha * 0.36, 0, 0.45),
        timeSec,
      });
    }
    rCtx.restore();

    // 3. Clip reflection strictly to open Cold River water via precomputed luminance + depth mask
    rCtx.save();
    rCtx.globalCompositeOperation = 'destination-in';
    rCtx.drawImage(this.act4WaterMaskCanvas, 0, 0);
    rCtx.restore();

    // 4. Composite onto river in 2px horizontal water-wave strips with subtle sinusoidal ripple distortion
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const stripH = 2;
    for (let sy = 0; sy < bh; sy += stripH) {
      const depthT = sy / bh;
      const waveDx =
        Math.sin(sy * 0.25 - timeSec * 2.45) * (0.85 + 2.35 * depthT) +
        Math.sin(sy * 0.61 + timeSec * 3.55) * (0.45 + 0.65 * depthT);
      const shimmerAlpha = 0.84 + 0.16 * Math.sin(sy * 0.38 - timeSec * 2.9);
      ctx.globalAlpha = shimmerAlpha;
      ctx.drawImage(this.act4ReflBufCanvas, 0, sy, bw, stripH, bx + waveDx, by + sy, bw, stripH);
    }
    ctx.restore();

    // 5. Delicate pale horizontal water-ripple sheen lines (`寒江细微水波丝光`) across open river
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const ry = 518 + i * 21 + Math.sin(timeSec * 0.9 + i * 1.7) * 2.5;
      const rxCenter = 455 + ((i * 67) % 310) + Math.sin(timeSec * 1.35 + i * 2.1) * 14;
      const halfLen = 22 + (i % 4) * 11;
      const wa = 0.12 + 0.06 * Math.sin(timeSec * 1.9 + i * 1.3);
      ctx.strokeStyle = `rgba(236, 240, 239, ${wa.toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(rxCenter - halfLen, ry);
      ctx.lineTo(rxCenter + halfLen, ry);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAct4ShoreReedsAndFluff(ctx, timeSec = 0) {
    // 1. Subtle breeze-swaying water-ink shore reeds (`岸边轻风摇曳水墨芦苇剪影`) along East & West river margins
    const reedClusters = [
      // East Pier lower water edge
      { baseX: 834, baseY: 548, dir: -1, stalks: [[-4, 24, -0.22], [0, 29, -0.14], [5, 21, -0.06], [9, 17, 0.05]] },
      { baseX: 722, baseY: 716, dir: -1, stalks: [[-8, 26, -0.18], [-2, 33, -0.09], [4, 28, 0.02], [10, 22, 0.11], [15, 18, 0.18]] },
      // West Islet water edge
      { baseX: 404, baseY: 656, dir: 1, stalks: [[-9, 20, -0.14], [-3, 27, -0.04], [3, 31, 0.08], [9, 23, 0.19]] },
    ];

    ctx.save();
    ctx.lineCap = 'round';
    for (let cIdx = 0; cIdx < reedClusters.length; cIdx++) {
      const cl = reedClusters[cIdx];
      for (let sIdx = 0; sIdx < cl.stalks.length; sIdx++) {
        const [dx0, h, lean] = cl.stalks[sIdx];
        const rx0 = cl.baseX + dx0;
        const ry0 = cl.baseY;
        const breeze = Math.sin(timeSec * 1.42 + cIdx * 1.3 + sIdx * 0.65) * 3.6 - 1.4;
        const tipX = rx0 + lean * h + breeze;
        const tipY = ry0 - h;
        const ctrlX = rx0 + (lean * h + breeze) * 0.42;
        const ctrlY = ry0 - h * 0.55;

        // Slender ink reed stalk
        ctx.strokeStyle = 'rgba(40, 44, 45, 0.56)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(rx0, ry0);
        ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
        ctx.stroke();

        // Single narrow reed blade leaf
        const midX = (rx0 + ctrlX) * 0.5 + breeze * 0.2;
        const midY = ry0 - h * 0.38;
        ctx.strokeStyle = 'rgba(46, 50, 50, 0.44)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.quadraticCurveTo(midX + cl.dir * 6 + breeze * 0.4, midY - 5, midX + cl.dir * 11 + breeze * 0.7, midY - 2);
        ctx.stroke();

        // Soft feathery pale-ink reed plume (`芦花穗`) at stalk tip
        ctx.strokeStyle = 'rgba(92, 94, 90, 0.42)';
        ctx.lineWidth = 1.55;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.quadraticCurveTo(tipX + breeze * 0.32, tipY - 3.5, tipX + breeze * 0.55 + cl.dir * 2.2, tipY - 6.2);
        ctx.stroke();
      }
    }

    // 2. Sparse, unhurried drifting reed-fluff motes (`低频舒缓飘散细芦花微粒`)
    const spanX = 680;
    const minX = 220;
    const spanY = 210;
    for (const fl of this.act4ReedFluffs) {
      const fx =
        minX +
        ((((fl.x0 - minX + timeSec * fl.vx) % spanX) + spanX) % spanX) +
        Math.sin(timeSec * 0.85 + fl.phase) * 9.0;
      const fy =
        482 +
        ((((fl.y0 - 482 + timeSec * fl.vy) % spanY) + spanY) % spanY) +
        Math.cos(timeSec * 0.72 + fl.phase) * 5.5;
      const fa = fl.alpha * (0.75 + 0.25 * Math.sin(timeSec * 1.3 + fl.phase));
      ctx.fillStyle = `rgba(238, 240, 236, ${fa.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, fl.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAct3CloudMistStairBreak(ctx, timeSec = 0) {
    const ox = SCROLL_CONFIG.actOffsetX[3]; // 1344
    const g0 = {
      x: ox + SCROLL_CONFIG.act3CloudGapStartUV.u * PANEL_W,
      y: SCROLL_CONFIG.act3CloudGapStartUV.v * PANEL_H,
    };
    const g1 = {
      x: ox + SCROLL_CONFIG.act3CloudGapEndUV.u * PANEL_W,
      y: SCROLL_CONFIG.act3CloudGapEndUV.v * PANEL_H,
    };
    const mx = (g0.x + g1.x) * 0.5;
    const my = (g0.y + g1.y) * 0.5;
    const drift = Math.sin(timeSec * 0.75) * 2.5;

    ctx.save();
    const puffs = [
      { x: mx - 14 + drift * 0.6, y: my + 12, rx: 32, ry: 20, a: 0.96 },
      { x: mx + 2 - drift * 0.4, y: my - 1, rx: 36, ry: 22, a: 0.98 },
      { x: mx + 17 + drift * 0.5, y: my - 13, rx: 30, ry: 19, a: 0.95 },
      { x: mx - 4, y: my + 3, rx: 46, ry: 28, a: 0.72 },
    ];
    for (const p of puffs) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.52);
      ctx.scale(p.rx, p.ry);
      const g = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1);
      g.addColorStop(0, `rgba(243, 240, 229, ${p.a})`);
      g.addColorStop(0.58, `rgba(243, 240, 229, ${(p.a * 0.82).toFixed(3)})`);
      g.addColorStop(1, 'rgba(243, 240, 229, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(72, 68, 62, 0.20)';
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g0.x - 16, g0.y + 8);
    ctx.bezierCurveTo(mx - 22 + drift, my + 2, mx - 2, my - 18, g1.x + 12, g1.y - 6);
    ctx.stroke();
    ctx.restore();
  }

  _drawBankResidualInkGuides(ctx, evaluation, { sun2Active = false, sun3Active = false, poleActive = false, timeSec = 0 }) {
    const pulse = 0.82 + 0.18 * Math.sin(timeSec * 2.4);

    const drawInkDockBracket = (worldX, worldY, dirX, dirY, alpha) => {
      if (alpha <= 0.01) return;
      const nx = -dirY;
      const ny = dirX;
      ctx.save();
      ctx.strokeStyle = `rgba(50, 48, 43, ${alpha.toFixed(3)})`;
      ctx.fillStyle = `rgba(52, 50, 45, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      ctx.moveTo(worldX + nx * 6.5, worldY + ny * 6.5);
      ctx.lineTo(worldX - nx * 6.5, worldY - ny * 6.5);
      ctx.moveTo(worldX, worldY);
      ctx.lineTo(worldX + dirX * 16, worldY + dirY * 16);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(worldX + dirX * 5, worldY + dirY * 5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // 1. Act 2 Narrow Ravine Banks
    const ox2 = SCROLL_CONFIG.actOffsetX[2];
    const e2 = { x: ox2 + SCROLL_CONFIG.act2EastRavineUV.u * PANEL_W, y: SCROLL_CONFIG.act2EastRavineUV.v * PANEL_H };
    const w2 = { x: ox2 + SCROLL_CONFIG.act2WestRavineUV.u * PANEL_W, y: SCROLL_CONFIG.act2WestRavineUV.v * PANEL_H };
    const a2 = evaluation.act2.bridgeConnected ? 0.11 : (sun2Active ? 0.42 : 0.25) * pulse;
    drawInkDockBracket(e2.x, e2.y, -1, 0.02, a2);
    drawInkDockBracket(w2.x, w2.y, 1, -0.02, a2);

    // 2. Act 3 Stage 1 & Stage 2 Banks
    const ox3 = SCROLL_CONFIG.actOffsetX[3];
    const e3 = { x: ox3 + SCROLL_CONFIG.act3EastEntryUV.u * PANEL_W, y: SCROLL_CONFIG.act3EastEntryUV.v * PANEL_H };
    const pLow = { x: ox3 + SCROLL_CONFIG.act3LowTerraceUV.u * PANEL_W, y: SCROLL_CONFIG.act3LowTerraceUV.v * PANEL_H };
    const stage1GuideAlpha = evaluation.act3.stage1Connected
      ? 0.10
      : (!evaluation.traveler.retrievedLantern || sun3Active ? (sun3Active ? 0.42 : 0.26) : 0.12) * pulse;
    drawInkDockBracket(e3.x, e3.y, -1, -0.02, stage1GuideAlpha);
    drawInkDockBracket(pLow.x + 3, pLow.y, 1, 0.02, stage1GuideAlpha);

    const gStart = { x: ox3 + SCROLL_CONFIG.act3CloudGapStartUV.u * PANEL_W, y: SCROLL_CONFIG.act3CloudGapStartUV.v * PANEL_H };
    const gEnd = { x: ox3 + SCROLL_CONFIG.act3JunctionUV.u * PANEL_W, y: SCROLL_CONFIG.act3JunctionUV.v * PANEL_H };
    const gDx = gEnd.x - gStart.x;
    const gDy = gEnd.y - gStart.y;
    const gLen = Math.max(1, Math.hypot(gDx, gDy));
    const stage2GuideAlpha = evaluation.act3.stage2Connected
      ? 0.11
      : (evaluation.traveler.retrievedLantern || sun3Active ? (sun3Active ? 0.44 : 0.28) : 0.16) * pulse;
    drawInkDockBracket(gStart.x, gStart.y, gDx / gLen, gDy / gLen, stage2GuideAlpha);
    drawInkDockBracket(gEnd.x, gEnd.y, -gDx / gLen, -gDy / gLen, stage2GuideAlpha);

    // 3. Act 4 Chapter 2 Cold River Banks (`u=0.624` East Brink <-> `u=0.302` West Bank Islet)
    const ox4 = SCROLL_CONFIG.actOffsetX[4];
    const e4 = { x: ox4 + SCROLL_CONFIG.act4EastBrinkUV.u * PANEL_W, y: SCROLL_CONFIG.act4EastBrinkUV.v * PANEL_H };
    const w4 = { x: ox4 + SCROLL_CONFIG.act4WestBrinkUV.u * PANEL_W, y: SCROLL_CONFIG.act4WestBrinkUV.v * PANEL_H };
    const a4 = evaluation.act4.bridgeConnected ? 0.12 : (poleActive ? 0.44 : 0.26) * pulse;
    drawInkDockBracket(e4.x, e4.y, -1, 0.01, a4);
    drawInkDockBracket(w4.x, w4.y, 1, -0.01, a4);
    if (!evaluation.act4.bridgeConnected) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 54, 49, ${(a4 * 0.50).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 11]);
      ctx.beginPath();
      ctx.moveTo(e4.x - 18, e4.y - 4);
      ctx.quadraticCurveTo((e4.x + w4.x) * 0.5, e4.y - 18, w4.x + 18, w4.y - 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  _drawWetInkFusionRipples(ctx, fusionRipples = []) {
    if (!fusionRipples || fusionRipples.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (const rp of fusionRipples) {
      const p = clamp(rp.age / Math.max(0.1, rp.maxAge), 0, 1);
      const fade = Math.pow(1 - p, 1.35);
      if (fade <= 0.01) continue;
      const ox = SCROLL_CONFIG.actOffsetX[rp.act] ?? 0;
      const wx = ox + rp.u * PANEL_W;
      const wy = rp.v * PANEL_H;
      const r1 = 6 + p * 38;
      const r2 = 3 + p * 22;

      ctx.save();
      ctx.translate(wx, wy);
      ctx.scale(1.0, 0.42);

      const wash = ctx.createRadialGradient(0, 0, 1, 0, 0, r1);
      wash.addColorStop(0, `rgba(50, 48, 43, ${(0.22 * fade).toFixed(3)})`);
      wash.addColorStop(0.65, `rgba(56, 54, 49, ${(0.11 * fade).toFixed(3)})`);
      wash.addColorStop(1, 'rgba(56, 54, 49, 0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(0, 0, r1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(46, 44, 40, ${(0.34 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(52, 50, 45, ${(0.24 * fade).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, r2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawActSunAndLightThreads(ctx, act, evaluation, hoverBlend, timeSec = 0, isDraggingThis = false) {
    const ox = SCROLL_CONFIG.actOffsetX[act];
    const isAct2 = act === 2;
    const minDeg = isAct2 ? SCROLL_CONFIG.act2SunMinDeg : SCROLL_CONFIG.act3SunMinDeg;
    const maxDeg = isAct2 ? SCROLL_CONFIG.act2SunMaxDeg : SCROLL_CONFIG.act3SunMaxDeg;
    const sweetAngles = getActSweetSpotAngles(act);
    const actEv = isAct2 ? evaluation.act2 : evaluation.act3;

    const sunPt = {
      x: ox + actEv.sunLocalUv.u * PANEL_W,
      y: actEv.sunLocalUv.v * PANEL_H,
    };

    ctx.save();

    if (!isAct2) {
      const clearX = ox + 0.845 * PANEL_W;
      const clearY = 0.145 * PANEL_H;
      const clearG = ctx.createRadialGradient(clearX, clearY, 22, clearX, clearY, 138);
      clearG.addColorStop(0, 'rgba(243, 240, 229, 0.86)');
      clearG.addColorStop(0.58, 'rgba(243, 240, 229, 0.58)');
      clearG.addColorStop(1, 'rgba(243, 240, 229, 0)');
      ctx.fillStyle = clearG;
      ctx.beginPath();
      ctx.arc(clearX, clearY, 138, 0, Math.PI * 2);
      ctx.fill();
    }

    const arcAlpha = 0.27 + 0.20 * hoverBlend;
    ctx.strokeStyle = `rgba(44, 42, 38, ${arcAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.15;
    ctx.setLineDash([4, 3.5]);
    ctx.beginPath();
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const deg = minDeg + (i / steps) * (maxDeg - minDeg);
      const uv = actSunAngleToLocalUv(act, deg);
      const px = ox + uv.u * PANEL_W;
      const py = uv.v * PANEL_H;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const tickList = isAct2 ? [30, 38, 46.5, 55, 62] : [27, 33, 43, 53, 59];
    for (const tickDeg of tickList) {
      const u0 = actSunAngleToLocalUv(act, tickDeg);
      const u1 = actSunAngleToLocalUv(act, Math.min(maxDeg, tickDeg + 0.8));
      const p0 = { x: ox + u0.u * PANEL_W, y: u0.v * PANEL_H };
      const p1 = { x: ox + u1.u * PANEL_W, y: u1.v * PANEL_H };
      const tx = p1.x - p0.x;
      const ty = p1.y - p0.y;
      const tl = Math.max(1e-4, Math.hypot(tx, ty));
      const nx = -ty / tl;
      const ny = tx / tl;

      const isSweet = sweetAngles.some((sDeg) => Math.abs(tickDeg - sDeg) < 0.6);
      const len = isSweet ? 9.2 : 4.2;
      ctx.strokeStyle = `rgba(40, 38, 34, ${(isSweet ? Math.min(0.75, arcAlpha * 1.65) : arcAlpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = isSweet ? 1.65 : 0.95;
      ctx.beginPath();
      ctx.moveTo(p0.x + nx * 1.5, p0.y + ny * 1.5);
      ctx.lineTo(p0.x + nx * len, p0.y + ny * len);
      ctx.stroke();

      if (isSweet) {
        ctx.fillStyle = `rgba(42, 40, 36, ${Math.min(0.68, arcAlpha * 1.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p0.x + nx * (len + 2.6), p0.y + ny * (len + 2.6), 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const rx = actEv.rayPx.x;
    const ry = actEv.rayPx.y;
    const nx = -ry;
    const ny = rx;

    const actRays = computeLightRays(evaluation).filter((r) => r.act === act);
    for (const r of actRays) {
      const occX = ox + r.occluder.u * PANEL_W;
      const occY = r.occluder.v * PANEL_H;
      const shX = ox + r.to.u * PANEL_W;
      const shY = r.to.v * PANEL_H;

      const backLen = isAct2 ? 275 : 185;
      const startX = occX - rx * backLen;
      const startY = occY - ry * backLen;

      const tg = ctx.createLinearGradient(startX, startY, shX, shY);
      tg.addColorStop(0, 'rgba(252, 250, 242, 0.08)');
      tg.addColorStop(0.35, 'rgba(252, 250, 242, 0.54)');
      tg.addColorStop(0.75, 'rgba(250, 248, 240, 0.40)');
      tg.addColorStop(1, 'rgba(250, 248, 240, 0)');
      ctx.strokeStyle = tg;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(shX, shY);
      ctx.stroke();

      const ig = ctx.createLinearGradient(startX, startY, shX, shY);
      ig.addColorStop(0, 'rgba(64, 61, 55, 0)');
      ig.addColorStop(0.42, 'rgba(64, 61, 55, 0.11)');
      ig.addColorStop(1, 'rgba(64, 61, 55, 0)');
      ctx.strokeStyle = ig;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(startX + nx * 1.1, startY + ny * 1.1);
      ctx.lineTo(shX + nx * 1.1, shY + ny * 1.1);
      ctx.stroke();
    }

    const magStrength = actEv.magnetStrength || 0;
    const rOrb = 20.5 * (1 + 0.08 * hoverBlend + 0.05 * magStrength);

    if (magStrength > 0.05 || actEv.bridgeConnected) {
      const haloStrength = Math.max(magStrength, actEv.bridgeConnected ? 0.75 : 0);
      const pulseR = rOrb * (1.42 + 0.16 * Math.sin(timeSec * 2.6));
      const magHalo = ctx.createRadialGradient(sunPt.x, sunPt.y, rOrb * 0.85, sunPt.x, sunPt.y, pulseR * 1.55);
      magHalo.addColorStop(0, `rgba(54, 51, 46, ${(0.18 * haloStrength).toFixed(3)})`);
      magHalo.addColorStop(0.55, `rgba(62, 58, 52, ${(0.08 * haloStrength).toFixed(3)})`);
      magHalo.addColorStop(1, 'rgba(62, 58, 52, 0)');
      ctx.fillStyle = magHalo;
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, pulseR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(48, 46, 41, ${(0.22 * haloStrength).toFixed(3)})`;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }

    const innerGlow = ctx.createRadialGradient(sunPt.x, sunPt.y, 2, sunPt.x, sunPt.y, rOrb * 1.12);
    innerGlow.addColorStop(0, 'rgba(253, 251, 244, 0.95)');
    innerGlow.addColorStop(0.72, 'rgba(250, 247, 238, 0.76)');
    innerGlow.addColorStop(1, 'rgba(246, 243, 234, 0)');
    ctx.fillStyle = innerGlow;
    ctx.beginPath();
    ctx.arc(sunPt.x, sunPt.y, rOrb * 1.12, 0, Math.PI * 2);
    ctx.fill();

    const rayAngle = Math.atan2(ry, rx);
    ctx.save();
    ctx.translate(sunPt.x, sunPt.y);
    const baseRingAlpha = 0.56 + 0.20 * hoverBlend + 0.12 * magStrength;
    const segs = 76;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1.2) / segs) * Math.PI * 2;
      const gapDist = Math.abs(((a0 - rayAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const gapFade = smoothstep(0.10, 0.45, Math.PI - gapDist);
      const alpha = clamp(baseRingAlpha * (0.34 + 0.66 * gapFade), 0, 0.88);
      const rLocal = rOrb + Math.sin(a0 * 3.0) * 0.42;
      const lw = (1.5 + 0.6 * Math.sin(a0 * 2.0 + 0.9)) * (0.62 + 0.38 * gapFade);

      ctx.strokeStyle = `rgba(40, 38, 34, ${alpha.toFixed(3)})`;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, rLocal, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // Touch / Drag Finger-Halo Feedback Ring (`柔和微光指环反馈`, stays visible outside fingertip during mobile drag!)
    if (isDraggingThis) {
      const cssScale = Math.max(1.0, PANEL_W / Math.max(360, this.viewportRect?.drawW || PANEL_W));
      const fingerRingR = Math.min(62, Math.max(34, 30 * cssScale));
      const pulseA = 0.36 + 0.10 * Math.sin(timeSec * 5.2);
      ctx.save();
      const fg = ctx.createRadialGradient(sunPt.x, sunPt.y, rOrb * 1.05, sunPt.x, sunPt.y, fingerRingR * 1.25);
      fg.addColorStop(0, `rgba(218, 86, 48, ${(pulseA * 0.32).toFixed(3)})`);
      fg.addColorStop(0.68, `rgba(62, 56, 48, ${(pulseA * 0.18).toFixed(3)})`);
      fg.addColorStop(1, 'rgba(62, 56, 48, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, fingerRingR * 1.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(188, 56, 38, ${pulseA.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.3, 1.15 * Math.min(1.8, cssScale));
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, fingerRingR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawAct2ForegroundOccluder(ctx) {
    const ox = SCROLL_CONFIG.actOffsetX[2];
    const r = SCROLL_CONFIG.act2OccluderRectUV;
    const x = ox + r.u0 * PANEL_W;
    const y = r.v0 * PANEL_H;
    const w = (r.u1 - r.u0) * PANEL_W;
    const h = (r.v1 - r.v0) * PANEL_H;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.assets.occluderACanvas, x, y, w, h);
    ctx.restore();
  }

  /**
   * Draw Act 3's Pure Wet-Ink Overhanging Welcoming Cliff Pine (`pure_wet_ink_pines.jpg` right half).
   * Strictly planted inside Act 3's right cliff rock (`u1 = 0.938 < 1.0`, ZERO wooden plank trestle, ZERO geometric bars!).
   */
  _drawAct3ForegroundOccluder(ctx) {
    const ox = SCROLL_CONFIG.actOffsetX[3];
    const r = SCROLL_CONFIG.act3OccluderRectUV;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      this.assets.occluderBCanvas,
      ox + r.u0 * PANEL_W,
      r.v0 * PANEL_H,
      (r.u1 - r.u0) * PANEL_W,
      (r.v1 - r.v0) * PANEL_H
    );
    ctx.restore();
  }

  _drawAct3LowPavilionLantern(ctx, evaluation, { lanternPickupBloom = 0, pavilionHover = 0, timeSec = 0 }) {
    const ox = SCROLL_CONFIG.actOffsetX[3];
    const eaveX = ox + SCROLL_CONFIG.act3PavilionLanternEaveUV.u * PANEL_W;
    const eaveY = SCROLL_CONFIG.act3PavilionLanternEaveUV.v * PANEL_H;
    const floorX = ox + SCROLL_CONFIG.act3LowerPavilionUV.u * PANEL_W;
    const floorY = SCROLL_CONFIG.act3LowerPavilionUV.v * PANEL_H;

    if (!evaluation.traveler.retrievedLantern) {
      const pulse = 0.94 + 0.06 * Math.sin(timeSec * 3.2) + 0.10 * pavilionHover;

      ctx.save();
      ctx.save();
      ctx.translate(floorX, floorY - 2);
      ctx.scale(1.0, 0.45);
      const floorPool = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
      floorPool.addColorStop(0, `rgba(234, 94, 54, ${(0.34 * pulse).toFixed(3)})`);
      floorPool.addColorStop(0.55, `rgba(226, 86, 48, ${(0.15 * pulse).toFixed(3)})`);
      floorPool.addColorStop(1, 'rgba(226, 86, 48, 0)');
      ctx.fillStyle = floorPool;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const breezeTheta = 0.065 * Math.sin(timeSec * 1.85 + 0.5);
      drawPendulumCinnabarLantern(ctx, eaveX, eaveY - 2, breezeTheta, {
        scale: 0.96,
        cordLen: 4.4,
        focalInk: this.assets.inkPalette.focalInk,
        glowScale: 1.18 * pulse,
      });
      ctx.restore();
    }

    if (lanternPickupBloom > 0.01) {
      const p = 1 - lanternPickupBloom;
      const rad = 10 + p * 48;
      ctx.save();
      const g = ctx.createRadialGradient(eaveX, eaveY + 10, 2, eaveX, eaveY + 10, rad);
      g.addColorStop(0, `rgba(236, 98, 56, ${(0.38 * lanternPickupBloom).toFixed(3)})`);
      g.addColorStop(0.6, `rgba(226, 84, 48, ${(0.16 * lanternPickupBloom).toFixed(3)})`);
      g.addColorStop(1, 'rgba(226, 84, 48, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(eaveX, eaveY + 10, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawAct3GoalSeal(ctx, { ch1GoalSealed = false, sealCeremonyProgress = 1, lanternTipWorld = null, timeSec = 0 }) {
    const ox = SCROLL_CONFIG.actOffsetX[3];
    const goalX = ox + SCROLL_CONFIG.act3GoalUV.u * PANEL_W;
    const goalY = SCROLL_CONFIG.act3GoalUV.v * PANEL_H;
    const sealX = goalX - 22;
    const sealY = goalY + 16;

    if (!ch1GoalSealed) {
      const size = 21;
      const alpha = 0.38 + 0.12 * Math.sin(timeSec * 2.0);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.assets.sealGhostCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
      ctx.restore();
      return;
    }

    const pavGlow = ctx.createRadialGradient(goalX - 5, goalY - 12, 1, goalX - 5, goalY - 12, 28);
    pavGlow.addColorStop(0, 'rgba(232, 96, 56, 0.34)');
    pavGlow.addColorStop(0.6, 'rgba(226, 106, 64, 0.13)');
    pavGlow.addColorStop(1, 'rgba(226, 106, 64, 0)');
    ctx.fillStyle = pavGlow;
    ctx.beginPath();
    ctx.arc(goalX - 5, goalY - 12, 28, 0, Math.PI * 2);
    ctx.fill();

    if (sealCeremonyProgress < 0.72 && lanternTipWorld) {
      const p = clamp(sealCeremonyProgress / 0.72, 0, 1);
      const fromX = lanternTipWorld.x;
      const fromY = lanternTipWorld.y + 4;
      const ctrlX = (fromX + sealX) * 0.5 - 8;
      const ctrlY = Math.min(fromY, sealY) - 24;

      ctx.save();
      ctx.strokeStyle = `rgba(214, 68, 44, ${(0.64 * (1 - p * 0.4)).toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, sealX, sealY);
      ctx.stroke();
      ctx.restore();
    }

    const stampT = clamp((sealCeremonyProgress - 0.15) / 0.45, 0, 1);
    const scale = 1 + (1 - smoothstep(0, 1, stampT)) * 0.38;
    const size = 23 * scale;
    ctx.save();
    ctx.globalAlpha = 0.94 * smoothstep(0, 0.25, sealCeremonyProgress + 0.25);
    ctx.drawImage(this.assets.sealStampedCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
    ctx.restore();
  }

  // ===========================================================================
  // Chapter 2 Playable Demo Act 4 · 《灯 · 夜渡》 Rendering
  // ===========================================================================

  /**
   * Draw the Miniature Ruined Stone Arch & Curved Willow (`ch2_ferry_occluder.jpg`, ~132px wide)
   * standing on the East Bank cliff brink (`u: 0.538..0.636, v: 0.542..0.665`).
   */
  _drawAct4ForegroundOccluder(ctx) {
    const ox = SCROLL_CONFIG.actOffsetX[4]; // 0
    const r = SCROLL_CONFIG.act4OccluderRectUV;
    const x = ox + r.u0 * PANEL_W;
    const y = r.v0 * PANEL_H;
    const w = (r.u1 - r.u0) * PANEL_W;
    const h = (r.v1 - r.v0) * PANEL_H;

    // Grounding sumi contact shadow under the ruined stone arch piers on East Bank stone pier
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const baseCx = ox + 0.664 * PANEL_W;
    const baseCy = 0.653 * PANEL_H;
    ctx.translate(baseCx, baseCy);
    ctx.scale(56, 8.5);
    const g = ctx.createRadialGradient(0, 0, 0.15, 0, 0, 1.0);
    g.addColorStop(0, 'rgba(38, 36, 32, 0.38)');
    g.addColorStop(0.65, 'rgba(48, 45, 40, 0.17)');
    g.addColorStop(1, 'rgba(48, 45, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.assets.ferryOccluderCanvas, x, y, w, h);
    ctx.restore();
  }

  /**
   * Draw Chapter 2's Rustic Hand-Brushed Water-Ink Bamboo Suspension Pole (`竹挑悬灯架`),
   * Curved Guide Track, Radial Diverging Point-Light Beams, Hanging Cinnabar Palace Lantern,
   * and Shimmering Cinnabar Water Reflection on the Cold River below!
   */
  _drawAct4BambooPoleAndPointLight(ctx, evaluation, { poleHover = 0, activeDrag = null, timeSec = 0 }) {
    const ox = SCROLL_CONFIG.actOffsetX[4]; // 0
    const f = evaluation.act4;
    const baseX = ox + 0.832 * PANEL_W;
    const baseY = 0.654 * PANEL_H;

    const sweetX = ox + SCROLL_CONFIG.act4LanternSweetUV.u * PANEL_W;
    const sweetY = SCROLL_CONFIG.act4LanternSweetUV.v * PANEL_H;
    const initX = ox + SCROLL_CONFIG.act4LanternInitialUV.u * PANEL_W;
    const initY = SCROLL_CONFIG.act4LanternInitialUV.v * PANEL_H;

    // Smooth cubic-Bezier bamboo culm curve from East stone pier `(0.832, 0.654)` arching directly over `initX (0.818)` & `sweetX (0.729)` to `(0.692, 0.494)`
    const pB0 = { x: baseX, y: baseY - 8 };
    const pB1 = { x: ox + 0.862 * PANEL_W, y: 0.432 * PANEL_H };
    const pB2 = { x: ox + 0.774 * PANEL_W, y: 0.416 * PANEL_H };
    const pB3 = { x: ox + 0.692 * PANEL_W, y: 0.494 * PANEL_H };

    const evalBambooBezier = (t) => {
      const inv = 1 - t;
      return {
        x: inv * inv * inv * pB0.x + 3 * inv * inv * t * pB1.x + 3 * inv * t * t * pB2.x + t * t * t * pB3.x,
        y: inv * inv * inv * pB0.y + 3 * inv * inv * t * pB1.y + 3 * inv * t * t * pB2.y + t * t * t * pB3.y,
      };
    };

    const poleArchAtU = (u) => {
      const targetX = ox + u * PANEL_W;
      let bestY = pB2.y;
      let bestD = Infinity;
      for (let i = 0; i <= 36; i++) {
        const pt = evalBambooBezier(i / 36);
        const d = Math.abs(pt.x - targetX);
        if (d < bestD) {
          bestD = d;
          bestY = pt.y;
        }
      }
      return bestY;
    };

    ctx.save();

    // 1. Radial Diverging Point-Light Rays (`近距点光源扇形暖红光束`) when Lantern is Hung on Pole
    if (f.lanternHungOnPole) {
      const lx = ox + f.lanternPx.x;
      const ly = f.lanternPx.y;

      // Soft warm Cinnabar radial ambient cone bathing the East Bank & ruined stone arch
      const coneG = ctx.createRadialGradient(lx, ly, 4, lx, ly, 245);
      coneG.addColorStop(0, 'rgba(244, 128, 68, 0.24)');
      coneG.addColorStop(0.42, 'rgba(234, 98, 52, 0.10)');
      coneG.addColorStop(1, 'rgba(226, 86, 46, 0)');
      ctx.fillStyle = coneG;
      ctx.beginPath();
      ctx.arc(lx, ly, 245, 0, Math.PI * 2);
      ctx.fill();

      // Diverging radial optical threads fanning through the miniature arch & willow onto the river shadow!
      const ch2Rays = computeLightRays(evaluation).filter((r) => r.act === 4);
      for (const r of ch2Rays) {
        const shX = ox + r.to.u * PANEL_W;
        const shY = r.to.v * PANEL_H;
        const rg = ctx.createLinearGradient(lx, ly, shX, shY);
        rg.addColorStop(0, 'rgba(244, 134, 74, 0.34)');
        rg.addColorStop(0.32, 'rgba(236, 114, 62, 0.22)');
        rg.addColorStop(0.75, 'rgba(248, 244, 234, 0.18)');
        rg.addColorStop(1, 'rgba(248, 244, 234, 0)');
        ctx.strokeStyle = rg;
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(shX, shY);
        ctx.stroke();
      }

      // Diffused Water-Ink Broken-Cinnabar Micro-Ripple Reflection (`水墨晕散碎红微澜倒影`, ZERO regular horizontal ladder bars!)
      // Softly diffused across open river water (`u ≈ 0.52..0.615`, `y ≈ 534..648`) below the overhanging pole lantern
      const reflCx = ox + clamp(f.lanternLocalUv.u - 0.145, 0.515, 0.612) * PANEL_W;
      const reflMidY = 584;
      ctx.save();
      const reflPool = ctx.createRadialGradient(reflCx, reflMidY, 4, reflCx, reflMidY, 72);
      reflPool.addColorStop(0, 'rgba(234, 96, 52, 0.25)');
      reflPool.addColorStop(0.48, 'rgba(226, 84, 46, 0.12)');
      reflPool.addColorStop(0.82, 'rgba(218, 76, 42, 0.04)');
      reflPool.addColorStop(1, 'rgba(218, 76, 42, 0)');
      ctx.fillStyle = reflPool;
      ctx.beginPath();
      ctx.ellipse(reflCx, reflMidY, 54, 50, 0, 0, Math.PI * 2);
      ctx.fill();

      // Irregularly staggered, feathered radial-gradient ink-wash micro-ripples (0 hard stroke lines!)
      const microLobes = [
        { dy: -36, dx: -5, rx: 14, ry: 3.3, ph: 0.2, a: 0.21 },
        { dy: -22, dx: 7, rx: 20, ry: 4.0, ph: 1.5, a: 0.26 },
        { dy: -9, dx: -8, rx: 26, ry: 4.6, ph: 2.8, a: 0.30 },
        { dy: 4, dx: 6, rx: 24, ry: 4.4, ph: 4.1, a: 0.28 },
        { dy: 18, dx: -4, rx: 19, ry: 3.8, ph: 5.3, a: 0.23 },
        { dy: 31, dx: 8, rx: 15, ry: 3.2, ph: 0.9, a: 0.17 },
        { dy: 44, dx: -3, rx: 11, ry: 2.7, ph: 2.3, a: 0.12 },
      ];
      for (const lb of microLobes) {
        const driftX = lb.dx + Math.sin(timeSec * 2.05 + lb.ph) * 5.2;
        const driftY = reflMidY + lb.dy + Math.cos(timeSec * 1.45 + lb.ph) * 1.6;
        const rx = lb.rx * (0.90 + 0.14 * Math.sin(timeSec * 1.8 + lb.ph));
        const ry = lb.ry * (0.92 + 0.10 * Math.cos(timeSec * 2.2 + lb.ph));
        const la = lb.a * (0.86 + 0.14 * Math.sin(timeSec * 2.5 + lb.ph));

        ctx.save();
        ctx.translate(reflCx + driftX, driftY);
        ctx.scale(rx, ry);
        const wg = ctx.createRadialGradient(0, 0, 0.06, 0, 0, 1.0);
        wg.addColorStop(0, `rgba(236, 96, 52, ${la.toFixed(3)})`);
        wg.addColorStop(0.52, `rgba(226, 84, 46, ${(la * 0.48).toFixed(3)})`);
        wg.addColorStop(1, 'rgba(222, 78, 42, 0)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 2. Rustic Stone Anchor Block & Hand-Painted Curved Sumi-e Bamboo Pole (`古朴手绘水墨弯竹悬灯挑`)
    ctx.save();
    // Weathered mossy ink boulder socket at pole base
    ctx.fillStyle = 'rgba(58, 55, 49, 0.82)';
    ctx.strokeStyle = 'rgba(30, 28, 25, 0.86)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(baseX - 12, baseY + 2);
    ctx.quadraticCurveTo(baseX - 9, baseY - 13, baseX + 1, baseY - 11);
    ctx.quadraticCurveTo(baseX + 11, baseY - 9, baseX + 12, baseY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Smoothly tapered curved sumi-e bamboo culm (`分段渐变水墨竹竿 + 飞白留高光 + 竹节撇叶`)
    ctx.lineCap = 'round';
    const culmSegments = 24;
    for (let i = 0; i < culmSegments; i++) {
      const t0 = i / culmSegments;
      const t1 = (i + 1) / culmSegments;
      const a = evalBambooBezier(t0);
      const b = evalBambooBezier(t1);
      const w = 4.4 * (1 - t0 * 0.56);
      ctx.strokeStyle = `rgba(38, 36, 32, ${(0.88 - t0 * 0.14).toFixed(3)})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Subtle dry-brush inner highlight along upper bamboo rim
      ctx.strokeStyle = 'rgba(138, 132, 121, 0.28)';
      ctx.lineWidth = Math.max(0.6, w * 0.28);
      ctx.beginPath();
      ctx.moveTo(a.x - 0.5, a.y - 0.6);
      ctx.lineTo(b.x - 0.5, b.y - 0.6);
      ctx.stroke();
    }

    // Authentic sumi bamboo joint rings (`墨竹节`) & delicate ink bamboo leaf strokes (`撇竹叶`)
    for (const jt of [0.18, 0.36, 0.55, 0.74, 0.90]) {
      const p = evalBambooBezier(jt);
      const pNext = evalBambooBezier(Math.min(1, jt + 0.03));
      const dx = pNext.x - p.x;
      const dy = pNext.y - p.y;
      const len = Math.max(0.5, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const hw = 3.1 * (1 - jt * 0.42);
      ctx.strokeStyle = 'rgba(24, 22, 19, 0.90)';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * hw, p.y - ny * hw);
      ctx.lineTo(p.x + nx * hw, p.y + ny * hw);
      ctx.stroke();

      if (jt === 0.36 || jt === 0.74) {
        ctx.fillStyle = 'rgba(42, 40, 36, 0.76)';
        for (const [ang, leafLen] of jt === 0.36 ? [[-2.35, 16], [-1.92, 12]] : [[-2.65, 14], [-2.18, 11]]) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(leafLen * 0.48, -2.1, leafLen, 0);
          ctx.quadraticCurveTo(leafLen * 0.48, 1.6, 0, 0);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    ctx.restore();

    // 3. Soft Ink-Dashed 2D Lantern Guide Arc & Sweet-Spot Resonance Target (`柔美水墨弧轨引导虚线`)
    const guideAlpha = 0.28 + 0.24 * poleHover + (activeDrag === 'poleLantern' ? 0.22 : 0);
    ctx.save();
    ctx.strokeStyle = `rgba(48, 45, 40, ${guideAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4.5, 4.5]);
    ctx.beginPath();
    const arcSteps = 28;
    for (let i = 0; i <= arcSteps; i++) {
      const t = i / arcSteps;
      const gx = initX + (sweetX - initX) * t;
      const gy = initY + (sweetY - initY) * t - Math.sin(Math.PI * t) * 14;
      if (i === 0) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Sweet-Spot target bead & gentle breathing ring at `(0.6785, 0.522)`
    const sweetPulse = 0.85 + 0.15 * Math.sin(timeSec * 2.8);
    const isNearSweet = f.lanternHungOnPole && (f.inSnapZone || f.bridgeConnected);
    ctx.strokeStyle = isNearSweet
      ? 'rgba(204, 62, 40, 0.58)'
      : `rgba(186, 56, 38, ${(guideAlpha * 1.15 * sweetPulse).toFixed(3)})`;
    ctx.lineWidth = isNearSweet ? 1.65 : 1.2;
    ctx.beginPath();
    ctx.arc(sweetX, sweetY, isNearSweet ? 11.5 : 8.5 * sweetPulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isNearSweet ? 'rgba(204, 62, 40, 0.72)' : `rgba(62, 58, 52, ${(guideAlpha * 1.25).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sweetX, sweetY, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Empty Hook Prompt vs Hanging Glowing Hexagonal Cinnabar Palace Lantern!
    if (!f.lanternHungOnPole) {
      const hookPoleY = poleArchAtU(SCROLL_CONFIG.act4LanternInitialUV.u);
      ctx.save();
      ctx.strokeStyle = '#262420';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(initX, hookPoleY);
      ctx.lineTo(initX, initY - 5);
      ctx.arc(initX - 3, initY - 2, 3.6, 0, Math.PI * 1.15);
      ctx.stroke();

      // Gentle pulsing cinnabar invitation ring when player is in Act 4 holding the lantern
      if (evaluation.activeAct === 4 && evaluation.traveler.retrievedLantern) {
        const ringR = 12 + 3.5 * Math.sin(timeSec * 3.1);
        ctx.strokeStyle = `rgba(196, 56, 40, ${(0.38 + 0.25 * poleHover).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(initX, initY + 4, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = `14.5px ${CALLIGRAPHY_FONT}`;
        ctx.fillStyle = 'rgba(164, 46, 32, 0.86)';
        ctx.textAlign = 'center';
        ctx.fillText('点击竹挑挂灯', initX + 6, hookPoleY - 14);
      }
      ctx.restore();
    } else {
      const lx = ox + f.lanternPx.x;
      const ly = f.lanternPx.y;
      const runnerY = Math.min(ly - 14, poleArchAtU(f.lanternLocalUv.u));

      // Sliding bamboo runner ring & suspension cord down to lantern pivot
      ctx.save();
      ctx.strokeStyle = '#22201D';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(lx, runnerY, 3.2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(lx, runnerY + 3);
      ctx.lineTo(lx, ly - 15);
      ctx.stroke();
      ctx.restore();

      const swayTheta =
        activeDrag === 'poleLantern'
          ? 0.04 * Math.sin(timeSec * 7.0)
          : 0.045 * Math.sin(timeSec * 2.0 + 0.4);
      drawPendulumCinnabarLantern(ctx, lx, ly - 15, swayTheta, {
        scale: 0.96,
        cordLen: 3.2,
        focalInk: this.assets.inkPalette.focalInk,
        glowScale: f.bridgeConnected ? 1.32 : 1.12,
      });

      // Touch / Drag Finger-Halo Feedback Ring around the hanging pole lantern during drag
      if (activeDrag === 'poleLantern') {
        const cssScale = Math.max(1.0, PANEL_W / Math.max(360, this.viewportRect?.drawW || PANEL_W));
        const ringR = Math.min(58, Math.max(32, 28 * cssScale));
        const pulseA = 0.42 + 0.12 * Math.sin(timeSec * 5.5);
        ctx.save();
        ctx.strokeStyle = `rgba(218, 74, 44, ${pulseA.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.3, 1.15 * Math.min(1.8, cssScale));
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(lx, ly + 4, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Subtle classical ink optical magnification readout above pole (`影倍率 ×1.3 -> ×3.1`)
      if (poleHover > 0.05 || activeDrag === 'poleLantern' || !f.bridgeConnected) {
        ctx.save();
        ctx.font = `13.5px ${CALLIGRAPHY_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = f.bridgeConnected ? 'rgba(164, 46, 32, 0.88)' : 'rgba(54, 50, 44, 0.78)';
        const magText = f.bridgeConnected
          ? `透视放大 ×${f.magnification.toFixed(1)} · 跨江巨影已合`
          : `透视放大 ×${f.magnification.toFixed(1)}（推近残拱可放大渡江）`;
        ctx.fillText(magText, sweetX - 18, Math.min(runnerY, sweetY) - 28);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  _drawAct4RiverPavilionSeal(ctx, { ch2GoalSealed = false, sealCeremonyProgress = 1, timeSec = 0 }) {
    const ox = SCROLL_CONFIG.actOffsetX[4]; // 0
    const pavX = ox + SCROLL_CONFIG.act4PavilionGoalUV.u * PANEL_W;
    const pavY = SCROLL_CONFIG.act4PavilionGoalUV.v * PANEL_H;
    const sealX = pavX - 38;
    const sealY = pavY - 26;

    if (!ch2GoalSealed) {
      const size = 22;
      const alpha = 0.38 + 0.12 * Math.sin(timeSec * 2.1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.assets.sealCh2GhostCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
      ctx.restore();
      return;
    }

    // Warm ink & cinnabar lantern resonance illuminating the Isolated River Pavilion
    const pavGlow = ctx.createRadialGradient(pavX, pavY - 22, 2, pavX, pavY - 22, 46);
    pavGlow.addColorStop(0, 'rgba(236, 104, 58, 0.36)');
    pavGlow.addColorStop(0.58, 'rgba(226, 94, 52, 0.15)');
    pavGlow.addColorStop(1, 'rgba(226, 94, 52, 0)');
    ctx.fillStyle = pavGlow;
    ctx.beginPath();
    ctx.arc(pavX, pavY - 22, 46, 0, Math.PI * 2);
    ctx.fill();

    const stampT = clamp((sealCeremonyProgress - 0.12) / 0.45, 0, 1);
    const scale = 1 + (1 - smoothstep(0, 1, stampT)) * 0.38;
    const size = 25 * scale;
    ctx.save();
    ctx.globalAlpha = 0.95 * smoothstep(0, 0.25, sealCeremonyProgress + 0.25);
    ctx.drawImage(this.assets.sealCh2StampedCanvas, sealX - size * 0.5, sealY - size * 0.5, size, size);
    ctx.restore();
  }

  _drawInPaintingRainAndRipples(sCtx, evaluation, { rainAlpha = 1.0, timeSec = 0 }) {
    if (rainAlpha <= 0.01) return;

    const camX = this.cameraX;
    const ox3 = SCROLL_CONFIG.actOffsetX[3];
    const pavLanternScreenX =
      !evaluation.traveler.retrievedLantern
        ? ox3 + SCROLL_CONFIG.act3PavilionLanternEaveUV.u * PANEL_W - camX
        : evaluation.act4.lanternHungOnPole
          ? evaluation.act4.lanternPx.x - camX
          : -9999;
    const pavLanternScreenY =
      !evaluation.traveler.retrievedLantern
        ? SCROLL_CONFIG.act3PavilionLanternEaveUV.v * PANEL_H + 8
        : evaluation.act4.lanternPx.y;

    // 1. World-space water-ink surface raindrop ripples
    sCtx.save();
    const activeAct = evaluation.activeAct;
    const oxAct = SCROLL_CONFIG.actOffsetX[activeAct];

    for (let i = 0; i < this.rainRippleSlots.length; i++) {
      const slot = this.rainRippleSlots[i];
      const cyc = fract(timeSec / slot.period + slot.phaseOffset);
      if (cyc > 0.78) continue;
      const life = cyc / 0.78;

      let wx = 0;
      let wy = 0;
      let valid = false;

      if (slot.kind <= 1) {
        if (evaluation.act4.bridgeConnected && camX < PANEL_W * 0.85) {
          const u = 0.315 + slot.uBias * (0.615 - 0.315);
          wx = u * PANEL_W;
          wy = evaluation.act4.sampleBridgeYAtLocalU(u);
          valid = true;
        } else if (evaluation.act2.bridgeConnected && Math.abs(camX - 2 * PANEL_W) < PANEL_W * 0.85) {
          const u = 0.422 + slot.uBias * (0.572 - 0.422);
          wx = 2 * PANEL_W + u * PANEL_W;
          wy = evaluation.act2.sampleBridgeYAtLocalU(u);
          valid = true;
        } else if (evaluation.act3.stage1Connected && Math.abs(camX - PANEL_W) < PANEL_W * 0.85) {
          const u = 0.505 + slot.uBias * (0.792 - 0.505);
          wx = PANEL_W + u * PANEL_W;
          wy = evaluation.act3.sampleStage1YAtLocalU(u);
          valid = true;
        }
      } else if (camX < PANEL_W * 0.8) {
        // Gentle cold-river surface ripples in Chapter 2
        wx = (0.32 + slot.uBias * 0.28) * PANEL_W;
        wy = (0.72 + (slot.phaseOffset - 0.5) * 0.14) * PANEL_H;
        valid = true;
      } else {
        const targetWx = camX + (0.08 + slot.uBias * 0.84) * PANEL_W;
        const locU = (targetWx - oxAct) / PANEL_W;
        const inAct2Gap = activeAct === 2 && !evaluation.act2.bridgeConnected && locU > 0.412 && locU < 0.582;
        const inAct3Gap = activeAct === 3 && !evaluation.act3.stage1Connected && locU > 0.502 && locU < 0.802;
        const inAct1InkSpill = activeAct === 1 && locU > 0.73;
        if (!inAct2Gap && !inAct3Gap && !inAct1InkSpill && targetWx >= PANEL_W + 665) {
          const sApprox = clamp(
            ((4972 - targetWx) / 2965) * Y_GRAPH.spine.lengthPx,
            0,
            Y_GRAPH.spine.lengthPx
          );
          const sp = sampleGraphPosition({ branch: 'spine', s: sApprox }, evaluation);
          if (sp.x >= camX + 20 && sp.x <= camX + PANEL_W - 20) {
            wx = sp.x + (slot.phaseOffset - 0.5) * 14;
            wy = sp.y + 1.5;
            valid = true;
          }
        }
      }

      if (!valid) continue;
      const r = 1.4 + life * slot.maxRadius;
      const a = (1 - life) * 0.22 * rainAlpha;
      if (a < 0.01) continue;

      sCtx.save();
      sCtx.translate(wx, wy);
      sCtx.scale(1.0, 0.36);
      sCtx.strokeStyle = `rgba(50, 48, 44, ${a.toFixed(3)})`;
      sCtx.lineWidth = 0.95;
      sCtx.beginPath();
      sCtx.arc(0, 0, r, 0, Math.PI * 2);
      sCtx.stroke();
      sCtx.restore();
    }
    sCtx.restore();

    // 2. Screen-locked HiDPI slanting pale-ink drizzle threads (`renderDpr` preserved!)
    sCtx.save();
    sCtx.setTransform(this.renderDpr, 0, 0, this.renderDpr, 0, 0);
    sCtx.lineCap = 'round';
    const margin = 60;
    const spanW = PANEL_W + margin * 2;
    const spanH = PANEL_H + margin * 2;

    for (const r of this.rainStreaks) {
      const fallDist = timeSec * r.speed;
      const sx = (((r.x0 - fallDist * r.slant) % spanW) + spanW) % spanW - margin;
      const sy = (((r.y0 + fallDist) % spanH) + spanH) % spanH - margin;
      const ex = sx - r.len * r.slant;
      const ey = sy + r.len;

      const dPav = Math.hypot(sx - pavLanternScreenX, sy - pavLanternScreenY);
      if (dPav < 52) {
        const warmA = clamp(r.alpha * 1.45 * rainAlpha, 0, 0.30);
        sCtx.strokeStyle = `rgba(224, 88, 52, ${warmA.toFixed(3)})`;
      } else {
        const inkA = clamp(r.alpha * rainAlpha, 0, 0.21);
        sCtx.strokeStyle = `rgba(52, 50, 46, ${inkA.toFixed(3)})`;
      }
      sCtx.lineWidth = r.width;
      sCtx.beginPath();
      sCtx.moveTo(sx, sy);
      sCtx.lineTo(ex, ey);
      sCtx.stroke();
    }
    sCtx.restore();
  }

  _drawBlankSpaceCalligraphyBlock(
    ctx,
    {
      act,
      localU,
      localV,
      lines,
      alpha = 1,
      fontSizePx = 19.5,
      lineHeightPx = 34,
      sealCanvas = null,
    }
  ) {
    if (alpha <= 0.01 || !lines || lines.length === 0) return;
    const ox = SCROLL_CONFIG.actOffsetX[act];
    let startX = ox + localU * PANEL_W;
    if (Number.isFinite(this.cameraX) && this.cameraX > ox - 120 && this.cameraX < ox + 420) {
      startX = Math.max(startX, Math.min(this.cameraX + 48, ox + 260));
    }
    const startY = localV * PANEL_H;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    const sealOffset = sealCanvas ? 40 : 0;
    const maxSafeW = Math.max(320, ox + PANEL_W - startX - 48 - sealOffset);
    let effFontPx = fontSizePx;
    ctx.font = `${effFontPx}px ${CALLIGRAPHY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    let maxLineW = 0;
    for (const line of lines) {
      const w = ctx.measureText(line).width;
      if (w > maxLineW) maxLineW = w;
    }
    if (maxLineW > maxSafeW && maxLineW > 1) {
      effFontPx = Math.max(14, fontSizePx * (maxSafeW / maxLineW));
      ctx.font = `${effFontPx.toFixed(1)}px ${CALLIGRAPHY_FONT}`;
      maxLineW = 0;
      for (const line of lines) {
        const w = ctx.measureText(line).width;
        if (w > maxLineW) maxLineW = w;
      }
    }

    const totalW = sealOffset + maxLineW;
    const totalH = lines.length * lineHeightPx;
    const cx = startX + totalW * 0.5;
    const cy = startY + (totalH - lineHeightPx) * 0.5;

    const rx = totalW * 0.58 + 36;
    const ry = totalH * 0.68 + 24;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const mist = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1);
    if (act === 4) {
      // Seamless trace-free crab-shell night sky backing (matches Act 4 night sky RGB ~(189,198,199), ZERO bright white oval!)
      mist.addColorStop(0, 'rgba(189, 198, 199, 0.24)');
      mist.addColorStop(0.56, 'rgba(189, 198, 199, 0.10)');
      mist.addColorStop(1, 'rgba(189, 198, 199, 0)');
    } else {
      mist.addColorStop(0, 'rgba(243, 240, 229, 0.90)');
      mist.addColorStop(0.64, 'rgba(243, 240, 229, 0.72)');
      mist.addColorStop(1, 'rgba(243, 240, 229, 0)');
    }
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (sealCanvas) {
      const sealSize = 28;
      ctx.drawImage(sealCanvas, startX, cy - sealSize * 0.5, sealSize, sealSize);
    }

    ctx.fillStyle = act === 4 ? 'rgba(20, 22, 23, 0.92)' : 'rgba(26, 24, 21, 0.90)';
    for (let i = 0; i < lines.length; i++) {
      const ly = startY + i * lineHeightPx;
      ctx.fillText(lines[i], startX + sealOffset, ly);
    }

    ctx.restore();
  }

  _drawFourActNarratives(
    ctx,
    evaluation,
    {
      act1NarrativeAlpha = 1,
      act2NarrativeAlpha = 0,
      act3NarrativeAlpha = 0,
      act4NarrativeAlpha = 0,
      ch1EndingAlpha = 0,
      endingCardAlpha = 0,
    }
  ) {
    // Act 1 · Prologue
    this._drawBlankSpaceCalligraphyBlock(ctx, {
      act: 1,
      localU: 0.048,
      localV: 0.165,
      lines: V9_ACTS[1].narrativeLines,
      alpha: act1NarrativeAlpha,
      fontSizePx: 19.5,
      lineHeightPx: 34,
    });

    // Act 2 · Foothills
    this._drawBlankSpaceCalligraphyBlock(ctx, {
      act: 2,
      localU: 0.045,
      localV: 0.168,
      lines: V9_ACTS[2].narrativeLines,
      alpha: act2NarrativeAlpha,
      fontSizePx: 19.5,
      lineHeightPx: 34,
    });

    // Act 3 · Sheer Cliff Dual-Stage Guidance & Ch.1 Seal Transition
    if (act3NarrativeAlpha > 0.01) {
      let act3Lines = V9_ACTS[3].stage1Lines;
      if (evaluation.ch1GoalSealed) {
        act3Lines = V9_ACTS[3].ch1CompletedBridgeLines;
      } else if (evaluation.isAtCh1Goal && !evaluation.traveler.retrievedLantern) {
        act3Lines = V9_ACTS[3].missingLanternAtGoalLines;
      } else if (evaluation.traveler.retrievedLantern) {
        act3Lines = V9_ACTS[3].stage2Lines;
      }

      this._drawBlankSpaceCalligraphyBlock(ctx, {
        act: 3,
        localU: 0.046,
        localV: 0.158,
        lines: act3Lines,
        alpha: act3NarrativeAlpha * (1 - ch1EndingAlpha),
        fontSizePx: 19.0,
        lineHeightPx: 33,
      });
    }

    if (ch1EndingAlpha > 0.01) {
      this._drawBlankSpaceCalligraphyBlock(ctx, {
        act: 3,
        localU: 0.048,
        localV: 0.205,
        lines: V9_ACTS[3].endingLines,
        alpha: ch1EndingAlpha,
        fontSizePx: 18.5,
        lineHeightPx: 33,
        sealCanvas: this.assets.sealStampedCanvas,
      });
    }

    // Act 4 · Chapter 2 《灯 · 夜渡》 Guidance & Isolated River Pavilion Colophon Ending!
    if (act4NarrativeAlpha > 0.01) {
      let act4Lines = V9_ACTS[4].beforeHangLines;
      if (evaluation.act4.bridgeConnected) {
        act4Lines = V9_ACTS[4].bridgeMagnifiedLines;
      } else if (evaluation.act4.lanternHungOnPole) {
        act4Lines = V9_ACTS[4].afterHangFarLines;
      }

      this._drawBlankSpaceCalligraphyBlock(ctx, {
        act: 4,
        localU: 0.046,
        localV: 0.162,
        lines: act4Lines,
        alpha: act4NarrativeAlpha * (1 - endingCardAlpha),
        fontSizePx: 18.5,
        lineHeightPx: 33,
      });
    }

    if (endingCardAlpha > 0.01) {
      this._drawBlankSpaceCalligraphyBlock(ctx, {
        act: 4,
        localU: 0.042,
        localV: 0.175,
        lines: V9_ACTS[4].endingLines,
        alpha: endingCardAlpha,
        fontSizePx: 17.5,
        lineHeightPx: 33,
        sealCanvas: this.assets.sealCh2StampedCanvas,
      });
    }
  }

  renderFrame({
    evaluation,
    cameraX,
    travelerPose,
    footprints = [],
    openingCinematic = null,
    openingParams = null,
    act1NarrativeAlpha = 1,
    act2NarrativeAlpha = 0,
    act3NarrativeAlpha = 0,
    act4NarrativeAlpha = 0,
    ch1EndingAlpha = 0,
    endingCardAlpha = 0,
    hoverTarget = null,
    activeDrag = null,
    rippleState = null,
    fusionRipples = [],
    footWaterRings = [],
    lanternPickupBloom = 0,
    sunPartedCloudsBlend = 0,
    ch1GoalSealed = false,
    ch2GoalSealed = false,
    ch1SealProgress = 1,
    ch2SealProgress = 1,
    timeSec = 0,
    dt = 0.016,
    instant = false,
  }) {
    this.cameraX = clamp(cameraX, 0, MAX_CAMERA_X);

    const visLeft = this.cameraX - 180;
    const visRight = this.cameraX + PANEL_W + 180;
    const showAct4 = visLeft < PANEL_W;
    const showAct3 = visRight > PANEL_W && visLeft < 2 * PANEL_W;
    const showAct2 = visRight > 2 * PANEL_W && visLeft < 3 * PANEL_W;
    const showAct1 = visRight > 3 * PANEL_W;

    if (showAct2) this.shadowProjector.updateAct2(evaluation, rippleState);
    if (showAct3) this.shadowProjector.updateAct3(evaluation, 1, rippleState);
    if (showAct4) this.shadowProjector.updateAct4(evaluation, rippleState);

    const sun2Active = hoverTarget === 'sun2' || activeDrag === 'sun2';
    const sun3Active = hoverTarget === 'sun3' || activeDrag === 'sun3';
    const pavActive = hoverTarget === 'pavilionLantern';
    const poleActive = hoverTarget === 'bambooPole' || hoverTarget === 'poleLantern' || activeDrag === 'poleLantern';

    const blendRate = instant ? 1 : Math.min(1, dt * 10);
    this.sun2HoverBlend += ((sun2Active ? 1 : 0) - this.sun2HoverBlend) * blendRate;
    this.sun3HoverBlend += ((sun3Active ? 1 : 0) - this.sun3HoverBlend) * blendRate;
    this.pavilionHoverBlend += ((pavActive ? 1 : 0) - this.pavilionHoverBlend) * blendRate;
    this.poleHoverBlend += ((poleActive ? 1 : 0) - this.poleHoverBlend) * blendRate;

    const carryingLantern = Boolean(evaluation.traveler.hasLantern);
    const staff = this.travelerRenderer.computeStaffGeometry(travelerPose, carryingLantern);
    const travelerAlpha = openingParams ? openingParams.travelerAlpha : 1.0;
    const rainAlpha = openingParams ? openingParams.rainAlpha : 1.0;
    const tideAlpha = openingParams ? openingParams.rightCleanVeilProgress : 1.0;

    const sCtx = this.scrollCtx;
    sCtx.setTransform(this.renderDpr, 0, 0, this.renderDpr, 0, 0);
    sCtx.save();
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.globalAlpha = 1;
    sCtx.fillStyle = '#F3F0E5';
    sCtx.fillRect(0, 0, PANEL_W, PANEL_H);

    // Translate into `5376 x 756` continuous 4-act handscroll world space
    sCtx.translate(-this.cameraX, 0);

    // =========================================================================
    // Layer 1: Seamless `5376 x 756` Master Scroll Base (`seam_1_2`, `seam_2_3`, `seam_3_4`)
    // =========================================================================
    sCtx.drawImage(
      this.assets.masterScrollBaseCanvas,
      this.cameraX,
      0,
      PANEL_W,
      PANEL_H,
      this.cameraX,
      0,
      PANEL_W,
      PANEL_H
    );

    if (showAct3) {
      this._drawAct3CloudMistStairBreak(sCtx, timeSec);
    }

    // =========================================================================
    // Layer 2: Residual Bank Alignment Marks & Chapter 1 Sun Orbs
    // =========================================================================
    if (showAct2 || showAct3 || showAct4) {
      this._drawBankResidualInkGuides(sCtx, evaluation, {
        sun2Active,
        sun3Active,
        poleActive,
        timeSec,
      });
    }
    if (showAct2) {
      this._drawActSunAndLightThreads(sCtx, 2, evaluation, this.sun2HoverBlend, timeSec, activeDrag === 'sun2');
    }
    if (showAct3) {
      this._drawActSunAndLightThreads(sCtx, 3, evaluation, this.sun3HoverBlend, timeSec, activeDrag === 'sun3');
    }

    // =========================================================================
    // Layer 3: True Wet-Ink Pine Shadows (Ch.1) & Point-Light Magnified Arch Shadow (Ch.2) (`multiply`)
    // =========================================================================
    sCtx.save();
    sCtx.globalCompositeOperation = 'multiply';
    if (showAct2) {
      sCtx.drawImage(this.shadowProjector.act2ShadowCanvas, SCROLL_CONFIG.actOffsetX[2], 0);
    }
    if (showAct3) {
      sCtx.drawImage(this.shadowProjector.act3ShadowCanvas, SCROLL_CONFIG.actOffsetX[3], 0);
    }
    if (showAct4) {
      sCtx.drawImage(this.shadowProjector.act4ShadowCanvas, SCROLL_CONFIG.actOffsetX[4], 0);
    }
    sCtx.restore();

    this._drawWetInkFusionRipples(sCtx, fusionRipples);

    // =========================================================================
    // Layer 3.5: Ch.2 Act 4 Real-Time Cold River Mirror Reflection & Crab-Shell Night Atmosphere
    //            + Ch.1 Post-Rain Cool Ink / Parting-Clouds Sunlight Shafts
    // =========================================================================
    if (showAct4) {
      this._drawAct4ColdRiverMirrorReflection(sCtx, evaluation, {
        travelerPose,
        carryingLantern,
        travelerAlpha,
        timeSec,
      });
      this._drawAct4ShoreReedsAndFluff(sCtx, timeSec);
    }
    if (showAct1 || showAct2 || showAct3) {
      this._drawCh1PostRainAtmosphereAndSunlight(sCtx, evaluation, {
        sunPartedCloudsBlend,
        retrievedLantern: Boolean(evaluation.traveler.retrievedLantern),
        timeSec,
      });
    }
    if (showAct4 || this.cameraX < 1660) {
      this._drawAct4CrabShellNightAtmosphere(sCtx);
    }

    // =========================================================================
    // Layer 4: Foreground Pure Wet-Ink Pines, Ruined Stone Arch, Bamboo Pole Lantern & Seals
    // =========================================================================
    if (showAct2) {
      this._drawAct2ForegroundOccluder(sCtx);
    }
    if (showAct3) {
      this._drawAct3ForegroundOccluder(sCtx);
      this._drawAct3LowPavilionLantern(sCtx, evaluation, {
        lanternPickupBloom,
        pavilionHover: this.pavilionHoverBlend,
        timeSec,
      });
      this._drawAct3GoalSeal(sCtx, {
        ch1GoalSealed,
        sealCeremonyProgress: ch1SealProgress,
        lanternTipWorld: carryingLantern ? staff.tip : null,
        timeSec,
      });
    }
    if (showAct4) {
      this._drawAct4ForegroundOccluder(sCtx);
      this._drawAct4BambooPoleAndPointLight(sCtx, evaluation, {
        poleHover: this.poleHoverBlend,
        activeDrag,
        timeSec,
      });
      this._drawAct4RiverPavilionSeal(sCtx, {
        ch2GoalSealed,
        sealCeremonyProgress: ch2SealProgress,
        timeSec,
      });
    }

    // =========================================================================
    // Layer 4.5: Valley Mist Ribbons & Low Foreground Mist (rendered BEHIND traveler so mist NEVER fades character!)
    // =========================================================================
    this._drawDriftingValleyMistRibbons(sCtx, {
      timeSec,
      showAct1,
      showAct2,
      showAct3,
    });
    const drift1 = Math.sin(timeSec * 0.24) * 22;
    const drift2 = Math.cos(timeSec * 0.19 + 1.3) * 26;
    sCtx.save();
    if (showAct4) {
      sCtx.globalAlpha = 0.14;
      sCtx.drawImage(this.assets.mistCanvas, 390 + drift2, 646, 460, 108);
    }
    if (showAct3) {
      sCtx.globalAlpha = 0.12;
      sCtx.drawImage(this.assets.mistCanvas, PANEL_W + 520 + drift1, 654, 370, 100);
    }
    if (showAct2) {
      sCtx.globalAlpha = 0.12;
      sCtx.drawImage(this.assets.mistCanvas, 2 * PANEL_W + 485 + drift2, 636, 360, 108);
    }
    sCtx.restore();

    // =========================================================================
    // Layer 5: Plan A Pure Hand-Painted Opaque-Backed Water-Ink Traveler + Footstep Water Rings & Cinnabar Step Glow
    // =========================================================================
    this._drawFootstepWaterRings(sCtx, footWaterRings);
    this._drawTravelerCarriedLanternGroundGlow(sCtx, travelerPose, evaluation, {
      lanternPickupBloom,
      timeSec,
    });
    this.travelerRenderer.render(sCtx, {
      pose: travelerPose,
      footprints,
      groundY: evaluation.traveler.y,
      carryingLantern,
      lanternGlowScale: 1.0 + 0.45 * lanternPickupBloom,
      alpha: travelerAlpha,
      timeSec,
    });

    if (showAct1) {
      this._drawAct1InkTideBreathing(sCtx, { alpha: tideAlpha, timeSec });
    }

    // =========================================================================
    // Layer 6: Drifting Wet-Ink Bamboo Leaves & Slanting Pale-Ink Drizzle
    // =========================================================================
    this._drawDriftingBambooLeaves(sCtx, {
      timeSec,
      showAct1,
      showAct2,
      showAct3,
    });

    this._drawInPaintingRainAndRipples(sCtx, evaluation, { rainAlpha, timeSec });

    // =========================================================================
    // Layer 7: HiDPI `>= 2x DPR` KaiTi Blank-Space Narratives & Colophon Endings
    // =========================================================================
    sCtx.setTransform(this.renderDpr, 0, 0, this.renderDpr, 0, 0);
    sCtx.translate(-this.cameraX, 0);
    this._drawFourActNarratives(sCtx, evaluation, {
      act1NarrativeAlpha,
      act2NarrativeAlpha,
      act3NarrativeAlpha,
      act4NarrativeAlpha,
      ch1EndingAlpha,
      endingCardAlpha,
    });

    sCtx.restore();

    // =========================================================================
    // Layer 8: Pure Hand-Painted 3-Frame Opening Cinematic (`0.0s ~ 13.0s`)
    // =========================================================================
    const isOpeningActive = Boolean(openingCinematic && openingParams && openingParams.isOpening);
    if (isOpeningActive) {
      sCtx.save();
      sCtx.setTransform(this.renderDpr, 0, 0, this.renderDpr, 0, 0);
      openingCinematic.renderOverlay(sCtx, openingParams);
      sCtx.restore();
    }

    // Present HiDPI `scrollCanvas` (`>= 2688 x 1512`) onto viewport canvas
    const vW = this.viewWidth;
    const vH = this.viewHeight;
    const dpr = this.canvas.width / Math.max(1, vW);

    const viewAspect = vW / vH;
    const isPortrait = viewAspect < 1.08;
    const isMobile = this._isMobileViewport(vW, vH);
    const allowParallax = this.parallaxEnabled && !isOpeningActive && !isPortrait && !isMobile;
    const overscan = allowParallax ? 1.018 : 1.0;
    let drawW;
    let drawH;
    if (isPortrait) {
      // Portrait Playable Mode (`竖屏等比完整展卷`): 100% uncropped current act (sun orb, pole, traveler all intact!),
      // supported gracefully above & below by warm antique Xuan paper (`#F3F0E5`)!
      drawW = vW;
      drawH = drawW / SCROLL_ASPECT;
    } else if (isMobile && vH <= 520) {
      // Mobile Landscape Immersion (e.g. 844x390): reserve 20px top clearance for the compact 38px colophon bar
      // so Sun Orbs (v=0.10..0.12 -> y≈58..64px) NEVER collide with top-right tabs, and 0% of the scroll is cropped!
      drawH = Math.max(220, vH - 20);
      drawW = Math.min(vW, drawH * SCROLL_ASPECT);
      drawH = drawW / SCROLL_ASPECT;
    } else if (viewAspect >= SCROLL_ASPECT) {
      drawW = vW * overscan;
      drawH = drawW / SCROLL_ASPECT;
    } else {
      drawH = vH * overscan;
      drawW = drawH * SCROLL_ASPECT;
    }

    const maxPanX = Math.max(0, (drawW - vW) * 0.5);
    const maxPanY = Math.max(0, (drawH - vH) * 0.5);

    const breathX = allowParallax ? Math.sin(timeSec * 0.45) * 0.14 : 0;
    const breathY = allowParallax ? Math.cos(timeSec * 0.36) * 0.14 : 0;
    const targetPanX = allowParallax ? clamp(-this.pointerNdcX * 0.68 + breathX, -1, 1) * maxPanX : 0;
    const targetPanY = allowParallax ? clamp(this.pointerNdcY * 0.68 + breathY, -1, 1) * maxPanY : 0;

    if (instant || isOpeningActive || isPortrait) {
      this.panOffsetX = targetPanX;
      this.panOffsetY = targetPanY;
    } else {
      const damp = 1 - Math.exp(-dt * 5.0);
      this.panOffsetX += (targetPanX - this.panOffsetX) * damp;
      this.panOffsetY += (targetPanY - this.panOffsetY) * damp;
    }

    const drawX = (vW - drawW) * 0.5 + this.panOffsetX;
    // In portrait, place uncropped 16:9 painting slightly below center; in mobile landscape, shift +10px clear of top nav bar
    const verticalBiasY = isPortrait
      ? Math.max(0, (vH - drawH) * 0.04)
      : isMobile && vH <= 520
        ? (vH - drawH) * 0.5
        : 0;
    const drawY = (vH - drawH) * 0.5 + this.panOffsetY + verticalBiasY;
    this.viewportRect = { drawX, drawY, drawW, drawH, isPortrait, isMobile };

    const outCtx = this.ctx;
    outCtx.save();
    outCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    outCtx.fillStyle = '#F3F0E5';
    outCtx.fillRect(0, 0, vW, vH);
    outCtx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in outCtx) outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(this.scrollCanvas, drawX, drawY, drawW, drawH);

    // Subtle hairline Song-Xuan mounting border (`宣纸装裱细绫边`) framing top & bottom of the scroll in portrait mode
    if (isPortrait && vH - drawH > 40) {
      outCtx.strokeStyle = 'rgba(78, 72, 62, 0.22)';
      outCtx.lineWidth = 1;
      outCtx.beginPath();
      outCtx.moveTo(0, drawY - 0.5);
      outCtx.lineTo(vW, drawY - 0.5);
      outCtx.moveTo(0, drawY + drawH + 0.5);
      outCtx.lineTo(vW, drawY + drawH + 0.5);
      outCtx.stroke();
    }
    outCtx.restore();
  }
}
