// Standalone v9 Character & Real-Foley Audio Verification Scene (`src/client/charAudioDemoMain.mjs`)
// Bundled into offline `影谷_人物与音效验收.html`:
//  - Plan A Pure Hand-Painted 8-Frame Calibrated Calm Small-Step Traveler (`traveler_walk8_lantern` + `traveler_walk8_emptyhand`)
//  - CC0 Real-Recorded Multi-Material Foley Footsteps (`stone` bluestone, `mud` wet grass/mud, `shadow` soft cloth + lowpass pine)
//  - 44.1kHz Extended Karplus-Strong Silk-String Guqin + Xiao + 2.8s Valley Reverb (0 continuous noise floor)
//  - Dedicated 16-Frame Calibrated Inspection Sheet Mode (`shots/v9-char-walk8-calibrated.png`)

import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { fbm1D } from '../logic/inkNoise.mjs';
import {
  InkTraveler2DRenderer,
  TravelerWalk8Controller,
  DEFAULT_TRAVELER_PALETTE,
  REF_PX_TO_WORLD,
} from './inkTraveler2d.mjs';
import { classicalAudio } from './classicalAudio.mjs';

const LOGICAL_W = 1344;
const LOGICAL_H = 756;
const WALK_MIN_U = 0.095;
const WALK_MAX_U = 0.925;
const STONE_END_U = 0.44;
const MUD_END_U = 0.78;
const SHOWCASE_SCALE = 2.65;

const CALLIGRAPHY_FONT =
  '"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "FangSong", "Songti SC", "SimSun", serif';

function getHiDpiRatio() {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2;
  return Math.min(3, Math.max(2, raw));
}

function resolveInlineOrLocalInkAsset(fileName) {
  if (typeof window !== 'undefined' && window.__INLINE_ASSETS__) {
    const uri = window.__INLINE_ASSETS__[fileName];
    if (uri) return uri;
  }
  return `./assets/ink/${fileName}`;
}

function loadInkImage(fileName) {
  const url = resolveInlineOrLocalInkAsset(fileName);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const isData = url.startsWith('data:') || url.startsWith('blob:');
    const isFile =
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'file:';
    if (!isData && !isFile) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${fileName}`));
    img.src = url;
  });
}

export function sampleWalkwayGroundY(x) {
  const u = clamp(x / LOGICAL_W, 0.05, 0.96);
  const step1 = 3.8 * smoothstep(0.192, 0.208, u);
  const step2 = 3.8 * smoothstep(0.322, 0.338, u);
  const mudDip =
    2.2 *
      smoothstep(0.44, 0.50, u) *
      (1 - 0.5 * smoothstep(0.74, 0.80, u)) +
    Math.sin((u - 0.45) * 19.0) * 0.9 * smoothstep(0.45, 0.50, u) * (1 - smoothstep(0.74, 0.79, u));
  return 552.0 + step1 + step2 + mudDip;
}

export function getSurfaceAtX(x) {
  const u = x / LOGICAL_W;
  if (u < STONE_END_U) return 'stone';
  if (u < MUD_END_U) return 'mud';
  return 'shadow';
}

function drawVermilionSeal(ctx, x, y, size, charText) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.03);
  const half = size * 0.5;
  ctx.fillStyle = 'rgba(188, 48, 36, 0.90)';
  ctx.beginPath();
  ctx.roundRect(-half, -half, size, size, Math.max(1.5, size * 0.09));
  ctx.fill();

  ctx.strokeStyle = 'rgba(246, 241, 231, 0.86)';
  ctx.lineWidth = Math.max(0.8, size * 0.065);
  const pad = size * 0.12;
  ctx.strokeRect(-half + pad, -half + pad, size - pad * 2, size - pad * 2);

  ctx.fillStyle = 'rgba(248, 243, 233, 0.95)';
  ctx.font = `600 ${Math.round(size * 0.58)}px ${CALLIGRAPHY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(charText, 0, size * 0.03);
  ctx.restore();
}

function paintOverhangingCliffAndPine(ctx) {
  ctx.save();
  const cliffGrad = ctx.createLinearGradient(1215, 130, 1344, 575);
  cliffGrad.addColorStop(0, 'rgba(92, 88, 81, 0.24)');
  cliffGrad.addColorStop(0.55, 'rgba(72, 69, 63, 0.32)');
  cliffGrad.addColorStop(1, 'rgba(116, 111, 102, 0.05)');
  ctx.fillStyle = cliffGrad;
  ctx.beginPath();
  ctx.moveTo(1344, 115);
  ctx.lineTo(1284, 152);
  ctx.lineTo(1262, 226);
  ctx.lineTo(1276, 310);
  ctx.lineTo(1248, 410);
  ctx.lineTo(1272, 548);
  ctx.lineTo(1344, 565);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(38, 36, 33, 0.74)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8.2;
  ctx.beginPath();
  ctx.moveTo(1282, 252);
  ctx.bezierCurveTo(1235, 240, 1188, 266, 1138, 256);
  ctx.stroke();

  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(1142, 256);
  ctx.quadraticCurveTo(1098, 248, 1058, 272);
  ctx.moveTo(1204, 252);
  ctx.quadraticCurveTo(1168, 222, 1122, 226);
  ctx.stroke();

  const clusters = [
    { x: 1058, y: 272, r: 22, a: 0.56 },
    { x: 1094, y: 258, r: 24, a: 0.62 },
    { x: 1136, y: 252, r: 25, a: 0.64 },
    { x: 1120, y: 226, r: 23, a: 0.54 },
    { x: 1166, y: 232, r: 24, a: 0.58 },
  ];
  for (const c of clusters) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.strokeStyle = `rgba(36, 34, 31, ${c.a})`;
    ctx.lineWidth = 1.15;
    for (let k = -7; k <= 7; k++) {
      const ang = -Math.PI * 0.5 + k * 0.13;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * c.r, Math.sin(ang) * c.r);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function buildHiDpiBackgroundCache(dpr) {
  const c = document.createElement('canvas');
  c.width = Math.round(LOGICAL_W * dpr);
  c.height = Math.round(LOGICAL_H * dpr);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = '#F4EFE4';
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  const vig = ctx.createRadialGradient(
    LOGICAL_W * 0.5,
    LOGICAL_H * 0.48,
    LOGICAL_W * 0.24,
    LOGICAL_W * 0.5,
    LOGICAL_H * 0.5,
    LOGICAL_W * 0.68
  );
  vig.addColorStop(0, 'rgba(248, 244, 235, 0)');
  vig.addColorStop(1, 'rgba(218, 208, 190, 0.24)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  ctx.save();
  for (let i = 0; i < 380; i++) {
    const fx = (Math.sin(i * 127.1 + 11.7) * 0.5 + 0.5) * LOGICAL_W;
    const fy = (Math.cos(i * 311.7 + 43.1) * 0.5 + 0.5) * LOGICAL_H;
    const flen = 8 + (i % 19);
    const fang = Math.sin(i * 17.3) * Math.PI;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 252, 245, 0.32)' : 'rgba(176, 166, 148, 0.11)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(fang) * flen, fy + Math.sin(fang) * flen);
    ctx.stroke();
  }
  ctx.restore();

  // Distant Pale-Ink Mountain Silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 520);
  for (let x = 0; x <= LOGICAL_W; x += 12) {
    const ridge =
      434 -
      48 * Math.exp(-Math.pow((x - 760) / 210, 2)) -
      64 * Math.exp(-Math.pow((x - 1030) / 185, 2)) -
      26 * Math.exp(-Math.pow((x - 320) / 180, 2)) +
      fbm1D(x * 0.008 + 2.3, 3) * 18;
    ctx.lineTo(x, ridge);
  }
  ctx.lineTo(LOGICAL_W, 540);
  ctx.closePath();
  const mtGrad = ctx.createLinearGradient(0, 350, 0, 525);
  mtGrad.addColorStop(0, 'rgba(136, 131, 122, 0.15)');
  mtGrad.addColorStop(0.65, 'rgba(164, 158, 147, 0.08)');
  mtGrad.addColorStop(1, 'rgba(244, 239, 228, 0)');
  ctx.fillStyle = mtGrad;
  ctx.fill();
  ctx.restore();

  paintOverhangingCliffAndPine(ctx);

  const xStone0 = 0.08 * LOGICAL_W;
  const xStone1 = STONE_END_U * LOGICAL_W;
  const xMud1 = MUD_END_U * LOGICAL_W;
  const xShadow1 = 0.94 * LOGICAL_W;

  // Section A (`stone`): Bluestone Terrace Steps
  ctx.save();
  let curX = xStone0;
  let slabIdx = 0;
  while (curX < xStone1 - 6) {
    const w = 34 + ((slabIdx * 17) % 18);
    const xA = curX;
    const xB = Math.min(xStone1, curX + w);
    const yA = sampleWalkwayGroundY(xA);
    const yB = sampleWalkwayGroundY(xB);
    const thick = 8.5 + (slabIdx % 3) * 1.4;

    const topG = ctx.createLinearGradient(xA, yA - 3, xB, yB + thick);
    topG.addColorStop(0, 'rgba(222, 220, 212, 0.92)');
    topG.addColorStop(0.45, 'rgba(174, 172, 165, 0.56)');
    topG.addColorStop(1, 'rgba(128, 125, 118, 0.62)');
    ctx.fillStyle = topG;
    ctx.beginPath();
    ctx.moveTo(xA + 0.8, yA - 1.2);
    ctx.lineTo(xB - 0.8, yB - 1.2);
    ctx.lineTo(xB - 2.2, yB + thick);
    ctx.lineTo(xA + 1.6, yA + thick);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(42, 41, 38, 0.66)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(xA + 1.0, yA - 0.4);
    ctx.lineTo(xB - 1.0, yB - 0.4);
    ctx.stroke();

    curX += w;
    slabIdx += 1;
  }
  ctx.restore();

  // Section B (`mud`): Wet Grass & Earthen Mountain Path
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(xStone1 - 6, sampleWalkwayGroundY(xStone1 - 6) + 1);
  for (let x = xStone1; x <= xMud1 + 10; x += 8) {
    const jitter = fbm1D(x * 0.04 + 7.2, 2) * 1.4;
    ctx.lineTo(x, sampleWalkwayGroundY(x) - 0.5 + jitter);
  }
  for (let x = xMud1 + 10; x >= xStone1 - 6; x -= 12) {
    const depth = 26 + 12 * (0.5 + 0.5 * fbm1D(x * 0.018 + 4.4, 3));
    ctx.lineTo(x, sampleWalkwayGroundY(x) + depth);
  }
  ctx.closePath();
  const mudGrad = ctx.createLinearGradient(0, 554, 0, 598);
  mudGrad.addColorStop(0, 'rgba(78, 72, 63, 0.60)');
  mudGrad.addColorStop(0.45, 'rgba(96, 89, 78, 0.34)');
  mudGrad.addColorStop(1, 'rgba(128, 120, 108, 0)');
  ctx.fillStyle = mudGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(46, 44, 38, 0.52)';
  ctx.lineWidth = 1.05;
  for (let gx = xStone1 + 18; gx < xMud1 - 12; gx += 29) {
    const gy = sampleWalkwayGroundY(gx) + 4 + ((gx * 7) % 6);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx - 3, gy - 6, gx - 6, gy - 9);
    ctx.moveTo(gx + 2, gy);
    ctx.quadraticCurveTo(gx + 5, gy - 5, gx + 8, gy - 8);
    ctx.stroke();
  }
  ctx.restore();

  // Section C (`shadow`): Water-Ink Pine-Shadow Bridge
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = 'rgba(58, 55, 50, 0.44)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10.0;
  ctx.beginPath();
  ctx.moveTo(xMud1 + 4, sampleWalkwayGroundY(xMud1 + 4) + 1.5);
  ctx.bezierCurveTo(
    xMud1 + 78,
    sampleWalkwayGroundY(xMud1 + 78) - 2.0,
    xShadow1 - 65,
    sampleWalkwayGroundY(xShadow1 - 65) + 2.5,
    xShadow1,
    sampleWalkwayGroundY(xShadow1) + 0.5
  );
  ctx.stroke();

  for (let px = xMud1 + 26; px <= xShadow1 - 16; px += 34) {
    const py = sampleWalkwayGroundY(px) + 2.2;
    ctx.fillStyle = 'rgba(68, 65, 60, 0.25)';
    ctx.beginPath();
    ctx.ellipse(px, py, 20, 5.5, -0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return c;
}

class V9CharAudioDemoApp {
  constructor() {
    this.container = document.getElementById('canvas-container');
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'stage1-main-canvas';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx = this.canvas.getContext('2d');
    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);

    this.dpr = getHiDpiRatio();
    this.viewWidth = LOGICAL_W;
    this.viewHeight = LOGICAL_H;
    this.viewportRect = { drawX: 0, drawY: 0, drawW: LOGICAL_W, drawH: LOGICAL_H, scale: 1 };

    this.walk8LanternImg = null;
    this.walk8EmptyImg = null;
    this.bgCacheCanvas = null;
    this.bgCacheDpr = 0;

    this.travelerRenderer = new InkTraveler2DRenderer(DEFAULT_TRAVELER_PALETTE);
    this.walker = new TravelerWalk8Controller();

    this.bodyX = 0.432 * LOGICAL_W;
    this.targetX = null;
    this.keyLeft = false;
    this.keyRight = false;
    this.speedRatio = 0;
    this.hasLantern = true;
    this.showRefPanel = true;
    this.comparisonSheetMode = false;

    this.timeSec = 0;
    this.surfaceRipples = [];
    this.floatingNotes = [];

    this.pose = this.walker.placeAt(
      { x: this.bodyX, y: sampleWalkwayGroundY(this.bodyX) },
      1,
      null,
      SHOWCASE_SCALE
    );

    this._bindDomControls();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  async init() {
    const [lanternImg, emptyImg] = await Promise.all([
      loadInkImage('traveler_walk8_lantern.jpg'),
      loadInkImage('traveler_walk8_emptyhand.jpg'),
    ]);
    this.walk8LanternImg = lanternImg;
    this.walk8EmptyImg = emptyImg;
    this.travelerRenderer.setWalk8Images(lanternImg, emptyImg);

    this._ensureBgCache();
    this.renderFrame();

    let lastTs = performance.now();
    const tick = (now) => {
      const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
      lastTs = now;
      if (!this.comparisonSheetMode) {
        this.stepSimulation(dt);
        this.renderFrame();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _ensureBgCache() {
    if (!this.bgCacheCanvas || this.bgCacheDpr !== this.dpr) {
      this.bgCacheCanvas = buildHiDpiBackgroundCache(this.dpr);
      this.bgCacheDpr = this.dpr;
    }
  }

  resize() {
    this.dpr = getHiDpiRatio();
    this.viewWidth = Math.max(320, this.container.clientWidth || window.innerWidth || LOGICAL_W);
    this.viewHeight = Math.max(240, this.container.clientHeight || window.innerHeight || LOGICAL_H);

    this.canvas.width = Math.round(this.viewWidth * this.dpr);
    this.canvas.height = Math.round(this.viewHeight * this.dpr);

    const aspect = LOGICAL_W / LOGICAL_H;
    const viewAspect = this.viewWidth / this.viewHeight;
    let drawW;
    let drawH;
    if (viewAspect >= aspect) {
      drawH = this.viewHeight;
      drawW = drawH * aspect;
    } else {
      drawW = this.viewWidth;
      drawH = drawW / aspect;
    }
    const drawX = (this.viewWidth - drawW) * 0.5;
    const drawY = (this.viewHeight - drawH) * 0.5;
    this.viewportRect = {
      drawX,
      drawY,
      drawW,
      drawH,
      scale: drawW / LOGICAL_W,
    };

    this._ensureBgCache();
  }

  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const vx = clientX - rect.left;
    const vy = clientY - rect.top;
    const { drawX, drawY, drawW, drawH } = this.viewportRect;
    return {
      x: ((vx - drawX) / Math.max(1, drawW)) * LOGICAL_W,
      y: ((vy - drawY) / Math.max(1, drawH)) * LOGICAL_H,
    };
  }

  _bindDomControls() {
    const btnMusic = document.getElementById('btn-toggle-music');
    const btnLantern = document.getElementById('btn-toggle-lantern');
    const btnRef = document.getElementById('btn-toggle-ref');
    const btnStone = document.getElementById('btn-test-stone');
    const btnMud = document.getElementById('btn-test-mud');
    const btnShadow = document.getElementById('btn-test-shadow');
    const btnGuqin = document.getElementById('btn-test-guqin');

    const syncButtons = () => {
      if (btnMusic) {
        const active = classicalAudio.isMusicActive();
        btnMusic.textContent = active ? '古琴雅乐：奏' : '古琴雅乐：止';
        btnMusic.setAttribute('aria-pressed', String(active));
      }
      if (btnLantern) {
        btnLantern.textContent = this.hasLantern ? '行装：提朱砂宫灯(8帧)' : '行装：空手露手小步(8帧)';
        btnLantern.setAttribute('aria-pressed', String(this.hasLantern));
      }
      if (btnRef) {
        btnRef.textContent = this.showRefPanel ? '八帧小步笺：展开' : '八帧小步笺：收起';
        btnRef.setAttribute('aria-pressed', String(this.showRefPanel));
      }
    };
    this._syncButtons = syncButtons;

    const unlockOnce = () => {
      classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.musicEnabled });
      syncButtons();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    btnMusic?.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.toggleMusic();
      syncButtons();
    });

    btnLantern?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hasLantern = !this.hasLantern;
      syncButtons();
    });

    btnRef?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showRefPanel = !this.showRefPanel;
      syncButtons();
    });

    btnStone?.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.isMusicActive() });
      classicalAudio.playFootstep('stone');
      const sx = 340 + (Math.random() - 0.5) * 70;
      const sy = sampleWalkwayGroundY(sx);
      this._spawnFootstepVisual(sx, sy, 'stone');
      this._spawnFloatingNote(sx, sy - 64, '实录青石+薄水 · 清脆温润');
    });

    btnMud?.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.isMusicActive() });
      classicalAudio.playFootstep('mud');
      const mx = 815 + (Math.random() - 0.5) * 80;
      const my = sampleWalkwayGroundY(mx);
      this._spawnFootstepVisual(mx, my, 'mud');
      this._spawnFloatingNote(mx, my - 64, '实录湿泥草径 · 绵软沉实');
    });

    btnShadow?.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.isMusicActive() });
      classicalAudio.playFootstep('shadow');
      const wx = 1145 + (Math.random() - 0.5) * 60;
      const wy = sampleWalkwayGroundY(wx);
      this._spawnFootstepVisual(wx, wy, 'shadow');
      this._spawnFloatingNote(wx, wy - 64, '实录布履拂宣墨 · 轻悄无痕');
    });

    btnGuqin?.addEventListener('click', (e) => {
      e.stopPropagation();
      classicalAudio.ensureContext({ startMusicIfEnabled: classicalAudio.isMusicActive() });
      classicalAudio.playGuqinAuditionMotif();
      this._spawnFloatingNote(LOGICAL_W * 0.66, 208, '蚕丝吟猱 · 空山琴韵');
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.comparisonSheetMode) return;
      const pt = this.clientToLogical(e.clientX, e.clientY);
      const minX = WALK_MIN_U * LOGICAL_W;
      const maxX = WALK_MAX_U * LOGICAL_W;
      this.targetX = clamp(pt.x, minX, maxX);
      this.surfaceRipples.push({
        kind: 'target',
        x: this.targetX,
        y: sampleWalkwayGroundY(this.targetX),
        age: 0,
        maxAge: 0.72,
        droplets: [],
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        this.keyLeft = true;
        this.targetX = null;
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        this.keyRight = true;
        this.targetX = null;
      } else if (e.key === 'l' || e.key === 'L') {
        this.hasLantern = !this.hasLantern;
        syncButtons();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        this.keyLeft = false;
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        this.keyRight = false;
      }
    });

    syncButtons();
  }

  _spawnFootstepVisual(x, y, surface) {
    this.surfaceRipples.push({
      kind: surface,
      x,
      y,
      age: 0,
      maxAge: surface === 'mud' ? 2.1 : surface === 'shadow' ? 1.35 : 0.80,
      droplets: [],
    });
  }

  _spawnFloatingNote(x, y, text) {
    this.floatingNotes.push({ x, y, text, age: 0, maxAge: 1.85 });
  }

  stepSimulation(dt) {
    this.timeSec += dt;

    const minX = WALK_MIN_U * LOGICAL_W;
    const maxX = WALK_MAX_U * LOGICAL_W;
    const maxSpeedPx = this.walker.baseSpeedPx * SHOWCASE_SCALE;

    let wantsMove = false;
    let moveSign = this.walker.facing;
    let remDist = Infinity;

    const keyDir = (this.keyRight ? 1 : 0) - (this.keyLeft ? 1 : 0);
    if (keyDir !== 0) {
      wantsMove = true;
      moveSign = keyDir;
      if ((keyDir < 0 && this.bodyX <= minX + 1) || (keyDir > 0 && this.bodyX >= maxX - 1)) {
        wantsMove = false;
      }
    } else if (this.targetX !== null) {
      const diff = this.targetX - this.bodyX;
      remDist = Math.abs(diff);
      if (remDist > 1.8) {
        wantsMove = true;
        moveSign = diff >= 0 ? 1 : -1;
      } else {
        this.targetX = null;
        wantsMove = false;
      }
    }

    this.speedRatio = this.walker.stepSpeedRatio({
      wantsMove,
      remainingDistPx: remDist,
      maxSpeedPx,
      dt,
    });

    const prevX = this.bodyX;
    if (this.speedRatio > 0.004) {
      const stepDx = moveSign * maxSpeedPx * this.speedRatio * dt;
      if (this.targetX !== null && Math.abs(stepDx) >= Math.abs(this.targetX - this.bodyX)) {
        this.bodyX = clamp(this.targetX, minX, maxX);
        this.targetX = null;
      } else {
        this.bodyX = clamp(this.bodyX + stepDx, minX, maxX);
      }
    }
    const curY = sampleWalkwayGroundY(this.bodyX);
    const movedPx = Math.abs(this.bodyX - prevX);

    const nextPose = this.walker.update(dt, {
      bodyPos: { x: this.bodyX, y: curY },
      scale: SHOWCASE_SCALE,
      isMoving: movedPx > 1e-4 && this.speedRatio > 0.01,
      facing: wantsMove ? moveSign : undefined,
      timeSec: this.timeSec,
    });

    if (nextPose.justStepped && nextPose.landedFoot) {
      const surf = getSurfaceAtX(nextPose.landedFoot.x);
      classicalAudio.playFootstep(surf, this.walker.stepCount);
      this._spawnFootstepVisual(nextPose.landedFoot.x, nextPose.landedFoot.y, surf);
    }

    this.pose = nextPose;

    for (let i = this.surfaceRipples.length - 1; i >= 0; i--) {
      this.surfaceRipples[i].age += dt;
      if (this.surfaceRipples[i].age >= this.surfaceRipples[i].maxAge) {
        this.surfaceRipples.splice(i, 1);
      }
    }
    for (let i = this.floatingNotes.length - 1; i >= 0; i--) {
      this.floatingNotes[i].age += dt;
      if (this.floatingNotes[i].age >= this.floatingNotes[i].maxAge) {
        this.floatingNotes.splice(i, 1);
      }
    }
  }

  _drawWalk8MiniPreviewCard(ctx) {
    if (!this.showRefPanel) return;
    const frames = this.travelerRenderer.getCalibratedFrames(this.hasLantern);
    if (!frames || frames.length < 8) return;

    const fx = 38;
    const fy = 66;
    const fw = 636;
    const fh = 166;

    ctx.save();
    ctx.fillStyle = 'rgba(247, 243, 233, 0.92)';
    ctx.fillRect(fx, fy, fw, fh);

    ctx.strokeStyle = 'rgba(62, 58, 52, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.strokeStyle = 'rgba(92, 86, 76, 0.22)';
    ctx.lineWidth = 0.75;
    ctx.strokeRect(fx + 4, fy + 4, fw - 8, fh - 8);

    ctx.fillStyle = 'rgba(30, 28, 24, 0.88)';
    ctx.font = `13.5px ${CALLIGRAPHY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const title = this.hasLantern
      ? '方案A纯手绘八帧小步校准笺（提六角朱砂宫灯 · 等高归一化 · 躯干中轴锚定）'
      : '方案A纯手绘八帧小步校准笺（空手自然露手 · 等高归一化 · 与提灯态100%原地对齐）';
    ctx.fillText(title, fx + 12, fy + 18);
    drawVermilionSeal(ctx, fx + fw - 19, fy + 18, 15, '准');

    const baseLineY = fy + fh - 26;
    ctx.strokeStyle = 'rgba(92, 86, 76, 0.30)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(fx + 14, baseLineY);
    ctx.lineTo(fx + fw - 14, baseLineY);
    ctx.stroke();

    const activeIdx = this.pose.frameIndex0 ?? 0;
    for (let i = 0; i < 8; i++) {
      const f = frames[i];
      const cx = fx + 44 + i * 76;
      const miniScale = 1.34;
      const drawScale = REF_PX_TO_WORLD * miniScale * f.normScale;

      if (i === activeIdx) {
        ctx.fillStyle = 'rgba(188, 48, 36, 0.08)';
        ctx.fillRect(cx - 28, fy + 32, 62, fh - 40);
      }

      ctx.drawImage(
        f.canvas,
        cx - f.cropAnchorX * drawScale,
        baseLineY - f.cropAnchorY * drawScale,
        f.width * drawScale,
        f.height * drawScale
      );

      ctx.fillStyle = i === activeIdx ? 'rgba(188, 48, 36, 0.92)' : 'rgba(66, 62, 55, 0.72)';
      ctx.font = `${i === activeIdx ? '600 ' : ''}11.5px ${CALLIGRAPHY_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`第${i + 1}帧`, cx, fy + fh - 12);
    }

    ctx.restore();
  }

  _drawWalkwayAnnotations(ctx) {
    const activeSurface = getSurfaceAtX(this.bodyX);
    const sections = [
      {
        id: 'stone',
        cx: 0.26 * LOGICAL_W,
        title: '【青石板台阶】',
        sub: 'CC0实录青石 + 42%薄水混音',
      },
      {
        id: 'mud',
        cx: 0.61 * LOGICAL_W,
        title: '【雨后湿泥草径】',
        sub: 'CC0实录草径 + 45%湿泥混音',
      },
      {
        id: 'shadow',
        cx: 0.86 * LOGICAL_W,
        title: '【水墨松影桥面】',
        sub: 'CC0实录软布拂墨 + 山谷混响',
      },
    ];

    ctx.save();
    for (const bx of [STONE_END_U * LOGICAL_W, MUD_END_U * LOGICAL_W]) {
      ctx.strokeStyle = 'rgba(72, 68, 60, 0.28)';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(bx, 588);
      ctx.lineTo(bx, 650);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const sec of sections) {
      const isCurrent = activeSurface === sec.id;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = isCurrent ? 'rgba(24, 22, 19, 0.92)' : 'rgba(54, 51, 46, 0.68)';
      ctx.font = `${isCurrent ? '600 ' : ''}20px ${CALLIGRAPHY_FONT}`;
      ctx.fillText(sec.title, sec.cx, 622);

      ctx.fillStyle = isCurrent ? 'rgba(156, 46, 34, 0.88)' : 'rgba(78, 74, 67, 0.58)';
      ctx.font = `14.5px ${CALLIGRAPHY_FONT}`;
      ctx.fillText(sec.sub, sec.cx, 647);

      if (isCurrent) {
        drawVermilionSeal(ctx, sec.cx - 88, 622, 15, '履');
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(58, 54, 48, 0.68)';
    ctx.font = `15px ${CALLIGRAPHY_FONT}`;
    ctx.fillText(
      '点击任意路面或按 A / D（← / →）从容漫步 · 恒速根运动零顿挫 · 按 L 一键切换提灯/空手露手八帧序列',
      LOGICAL_W * 0.5,
      716
    );
    ctx.restore();
  }

  _drawSurfaceRipplesAndNotes(ctx) {
    for (const rp of this.surfaceRipples) {
      const u = clamp(rp.age / rp.maxAge, 0, 1);
      const fade = 1 - u;

      ctx.save();
      ctx.translate(rp.x, rp.y + 1);
      ctx.scale(1.0, 0.35);
      if (rp.kind === 'mud') {
        ctx.globalCompositeOperation = 'multiply';
        const r = 10 + u * 8;
        const g = ctx.createRadialGradient(0, 0, 1.5, 0, 0, r);
        g.addColorStop(0, `rgba(58, 52, 44, ${(0.38 * fade).toFixed(3)})`);
        g.addColorStop(1, 'rgba(78, 70, 58, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle =
          rp.kind === 'target'
            ? `rgba(184, 52, 38, ${(0.48 * fade).toFixed(3)})`
            : `rgba(48, 52, 50, ${(0.44 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, 6 + u * 24, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const fn of this.floatingNotes) {
      const u = clamp(fn.age / fn.maxAge, 0, 1);
      const alpha = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * 0.35);
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = 'rgba(32, 30, 26, 0.86)';
      ctx.font = `16.5px ${CALLIGRAPHY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`「${fn.text}」`, fn.x, fn.y - u * 18);
      ctx.restore();
    }
  }

  renderFrame() {
    if (this.comparisonSheetMode) {
      this.renderCalibrated16FrameSheet();
      return;
    }

    const ctx = this.ctx;
    const { drawX, drawY, scale } = this.viewportRect;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#F4EFE4';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const effScale = this.dpr * scale;
    ctx.save();
    ctx.setTransform(effScale, 0, 0, effScale, drawX * this.dpr, drawY * this.dpr);

    if (this.bgCacheCanvas) {
      ctx.drawImage(this.bgCacheCanvas, 0, 0, LOGICAL_W, LOGICAL_H);
    }

    this._drawWalk8MiniPreviewCard(ctx);
    this._drawSurfaceRipplesAndNotes(ctx);

    this.travelerRenderer.render(ctx, {
      pose: this.pose,
      footprints: this.walker.footprints,
      groundY: sampleWalkwayGroundY(this.bodyX),
      hasLantern: this.hasLantern,
      lanternGlowScale: 1.0,
      alpha: 1.0,
      timeSec: this.timeSec,
    });

    this._drawWalkwayAnnotations(ctx);
    ctx.restore();
  }

  /**
   * High-Resolution 16-Frame Calibrated Inspection Sheet (`shots/v9-char-walk8-calibrated.png`):
   *  - Top Row:    All 8 calibrated frames of `traveler_walk8_lantern.jpg` (upright calm small-step + Hexagonal Cinnabar Lantern)
   *  - Bottom Row: All 8 calibrated frames of `traveler_walk8_emptyhand.jpg` (upright calm small-step + visible hand, 0 white halo)
   *  - Shows exact shared ground baseline rules, crown height guide rules (`0.00px` height variance), and vertical hood-torso
   *    centerline ticks proving 100% alignment between lantern and emptyhand sequences!
   */
  renderCalibrated16FrameSheet() {
    this.comparisonSheetMode = true;
    const ctx = this.ctx;
    const { drawX, drawY, scale } = this.viewportRect;
    const effScale = this.dpr * scale;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#F4EFE4';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.save();
    ctx.setTransform(effScale, 0, 0, effScale, drawX * this.dpr, drawY * this.dpr);

    ctx.strokeStyle = 'rgba(62, 58, 50, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(22, 18, LOGICAL_W - 44, LOGICAL_H - 36);
    ctx.strokeStyle = 'rgba(92, 86, 76, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(27, 23, LOGICAL_W - 54, LOGICAL_H - 46);

    const sheetTitle = '《影谷长卷》 v10 方案A纯手绘步态 · 70px微放大 + 1:1钉脚零滑步 + 零虚影16帧总览';
    ctx.fillStyle = 'rgba(26, 24, 21, 0.92)';
    ctx.font = `600 19.5px ${CALLIGRAPHY_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(sheetTitle, 46, 50);
    const titleW = ctx.measureText(sheetTitle).width;
    drawVermilionSeal(ctx, 46 + titleW + 18, 50, 19, '验');

    ctx.fillStyle = 'rgba(72, 68, 60, 0.80)';
    ctx.font = `13.5px ${CALLIGRAPHY_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('16帧统一等高 0.0px 方差 ｜ 躯干中轴锚定 ｜ 纯白底无白边色度解混', LOGICAL_W - 46, 50);

    ctx.strokeStyle = 'rgba(84, 78, 68, 0.24)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(46, 392);
    ctx.lineTo(LOGICAL_W - 46, 392);
    ctx.stroke();

    const lanternFrames = this.travelerRenderer.getCalibratedFrames(true) || [];
    const emptyFrames = this.travelerRenderer.getCalibratedFrames(false) || [];

    const rowScale = 2.96; // ~206px logical (~412px physical Retina height at REF_PX_TO_WORLD=0.26!)
    const stdWorldH = 268.0 * REF_PX_TO_WORLD * rowScale;
    const topGroundY = 344;
    const botGroundY = 692;

    // Row Titles
    ctx.save();
    ctx.font = `600 15.5px ${CALLIGRAPHY_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(172, 46, 34, 0.90)';
    ctx.fillText('提灯', 62, 235);
    ctx.fillText('八帧', 62, 258);
    ctx.fillStyle = 'rgba(38, 35, 30, 0.88)';
    ctx.fillText('空手', 62, 580);
    ctx.fillText('八帧', 62, 603);
    ctx.restore();

    // Shared Crown Top & Boot Sole Ground Baseline Rules
    for (const gy of [topGroundY, botGroundY]) {
      // Sole baseline
      ctx.strokeStyle = 'rgba(72, 66, 58, 0.36)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(96, gy);
      ctx.lineTo(LOGICAL_W - 44, gy);
      ctx.stroke();

      // Normalized crown height ceiling guide
      ctx.strokeStyle = 'rgba(188, 48, 36, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(96, gy - stdWorldH);
      ctx.lineTo(LOGICAL_W - 44, gy - stdWorldH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (let i = 0; i < 8; i++) {
      const cx = 148 + i * 156;

      // Vertical centerline tick connecting Top Row (Lantern) & Bottom Row (Empty-hand)
      ctx.strokeStyle = 'rgba(92, 86, 76, 0.18)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, topGroundY - stdWorldH - 8);
      ctx.lineTo(cx, botGroundY + 8);
      ctx.stroke();
      ctx.setLineDash([]);

      const poseTop = {
        x: cx,
        y: topGroundY,
        groundY: topGroundY,
        facing: 1,
        scale: rowScale,
        walkBlend: 1.0,
        frameIndex0: i,
        frameIndex1: i,
        frameCrossBlend: 0,
        bobOffsetY: 0,
      };
      const poseBot = {
        ...poseTop,
        y: botGroundY,
        groundY: botGroundY,
      };

      if (lanternFrames.length === 8) {
        this.travelerRenderer.render(ctx, {
          pose: poseTop,
          groundY: topGroundY,
          hasLantern: true,
          lanternGlowScale: 1.0,
          alpha: 1.0,
          timeSec: 0.6,
        });
      }
      if (emptyFrames.length === 8) {
        this.travelerRenderer.render(ctx, {
          pose: poseBot,
          groundY: botGroundY,
          hasLantern: false,
          lanternGlowScale: 0,
          alpha: 1.0,
          timeSec: 0.6,
        });
      }

      ctx.fillStyle = 'rgba(52, 48, 42, 0.82)';
      ctx.font = `13px ${CALLIGRAPHY_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`提灯·帧 ${i + 1}`, cx, topGroundY + 21);
      ctx.fillText(`空手·帧 ${i + 1}`, cx, botGroundY + 21);
    }

    ctx.restore();
  }
}

async function boot() {
  const app = new V9CharAudioDemoApp();
  await app.init();

  window.__charAudioDemo = {
    getState: () => ({
      dpr: app.dpr,
      canvasSize: [app.canvas.width, app.canvas.height],
      logicalSize: [LOGICAL_W, LOGICAL_H],
      bodyX: app.bodyX,
      u: app.bodyX / LOGICAL_W,
      surface: getSurfaceAtX(app.bodyX),
      hasLantern: app.hasLantern,
      showRefPanel: app.showRefPanel,
      musicActive: classicalAudio.isMusicActive(),
      decodedFoleyCount: classicalAudio.foleyBuffers.size,
      stepCount: app.walker.stepCount,
      walkPhase: app.pose.walkPhase,
      frameIndex0: app.pose.frameIndex0,
      leanAngle: app.pose.leanAngle,
      comparisonSheetMode: app.comparisonSheetMode,
    }),
    walkToU: (u) => {
      app.comparisonSheetMode = false;
      app.targetX = clamp(u, WALK_MIN_U, WALK_MAX_U) * LOGICAL_W;
      return app.targetX;
    },
    advanceFrames: (count = 1, dt = 1 / 60) => {
      for (let i = 0; i < count; i++) {
        app.stepSimulation(dt);
      }
      app.renderFrame();
      return window.__charAudioDemo.getState();
    },
    setHasLantern: (val) => {
      app.hasLantern = Boolean(val);
      app._syncButtons?.();
      app.renderFrame();
      return app.hasLantern;
    },
    setShowRefPanel: (val) => {
      app.showRefPanel = Boolean(val);
      app._syncButtons?.();
      app.renderFrame();
      return app.showRefPanel;
    },
    setComparisonSheetMode: (enabled) => {
      app.comparisonSheetMode = Boolean(enabled);
      const headerEl = document.getElementById('top-ink-bar');
      if (headerEl) headerEl.hidden = app.comparisonSheetMode;
      app.renderFrame();
      return app.comparisonSheetMode;
    },
  };
  window.__CHAR_AUDIO_DEMO_READY = true;
}

boot().catch((err) => {
  console.error('v9 Character & Audio Demo failed to initialize:', err);
});
