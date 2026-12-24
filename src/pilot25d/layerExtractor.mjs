// Surgical 6+1 Z-Axis Transparent Stage Layer Extractor, Sobel Relief Normal-Map Generator,
// & Cold-Pressed Raw Xuan Paper Fiber Synthesizer (`src/pilot25d/layerExtractor.mjs`)
//
// Produces halo-free (`0` white fringe) RGBA textures + 2D heightfield normal maps for WebGL2:
//  - Z0 (`0.15x`): Southern Song crab-shell night sky, multi-layered pale distant mountains, drifting silk cloud mist
//  - Z1 (`0.42x`): Opposite-shore mid-far peaks, misty tree-line silhouettes, faint warm fishing-boat sparks
//  - Z2 (`0.85x~1.00x`): Cold River water basin mask + shoreline distance field for FBO optical water refraction
//  - Z3 (`1.00x`, behind Traveler): West Islet & weeping willow, Pavilion BACK half (roof, back pillars, interior floor &
//    bluestone seal pedestal), East Cliff & ascending Pass stairs (`1920x756`), Bamboo Pole, miniature Ruined Stone Arch,
//    plus dynamic `3.07x` Magnified River Stone-Arch Shadow canvas with wet-ink capillary edge pooling
//  - Z4 (`1.00x`, Traveler): 16 calibrated opaque-backed (`alpha >= 0.999`) hand-painted sumi traveler frames + per-frame
//    smooth 2D relief + silhouette-rim normal maps
//  - Z5 (`1.00x`, IN FRONT OF Traveler!): Pavilion FRONT two pillars (`x=300..312`, `x=355..366`), front carved eave lintel,
//    & front wooden balustrade railing (`y=472..498`), PLUS East Bank descending stairs near-cliff black rock spires &
//    swaying shoreline wet-ink reeds
//  - Z6 (`1.28x`, Near-Lens Bokeh Foreground): Deep wet-ink hanging weeping willow tips & wild river reeds (`2320x756`)
//    with gentle optical depth-of-field blur (`sigma ≈ 2.2px`) for GPU vertex wind sway

import { clamp, smoothstep } from '../logic/ik2d.mjs';
import { SCROLL_CONFIG, computeAct4ArchShadowTransform } from '../logic/scroll2d.mjs';
import {
  extractInkOccluderSilhouette,
  renderProjectedPineShadow,
} from '../logic/truePineShadow2d.mjs';
import { createCinnabarSealCanvas, resolveInkAssetUrl } from '../client/assets.mjs';
import { PILOT_CONFIG } from './pilotLogic.mjs';

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function loadPilotImage(nameOrUrl) {
  const resolvedUrl = resolveInkAssetUrl(nameOrUrl);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const isInline = resolvedUrl.startsWith('data:') || resolvedUrl.startsWith('blob:');
    const isFile =
      typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
    if (!isInline && !isFile) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load pilot25d asset: ${nameOrUrl}`));
    img.src = resolvedUrl;
  });
}

function evalPiecewiseY(x, controlPts) {
  if (x <= controlPts[0][0]) return controlPts[0][1];
  const last = controlPts[controlPts.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 0; i < controlPts.length - 1; i++) {
    const [x0, y0] = controlPts[i];
    const [x1, y1] = controlPts[i + 1];
    if (x >= x0 && x <= x1) {
      const t = (x - x0) / Math.max(1e-5, x1 - x0);
      const st = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * st;
    }
  }
  return last[1];
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Build the seamless `1920 x 756` Master Night Crossing Painting (`ch2_night_ferry_bg.jpg` `[0..1344]` +
 * 1:1 `seam_3_4.jpg` `[964..1920]` with 140px C1 cosine feather).
 */
function buildMasterStage1920Canvas(ferryBgImg, seam34Img) {
  const W = PILOT_CONFIG.stageWidth;  // 1920
  const H = PILOT_CONFIG.stageHeight; // 756
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  ctx.fillStyle = '#F3F0E5';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(ferryBgImg, 0, 0, 1344, H);

  const sCanvas = createCanvas(1344, H);
  const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(seam34Img, 0, 0, 1344, H);
  const seamPx = sCtx.getImageData(0, 0, 1344, H).data;

  const startX = 964;
  const spanW = W - startX; // 956px (`sx = 0..955` strict 1.000x pixel scale!)
  const destImg = ctx.getImageData(startX, 0, spanW, H);
  const dstPx = destImg.data;
  const featherLeft = 140;

  for (let lx = 0; lx < spanW; lx++) {
    const sx = lx;
    const alpha =
      lx < featherLeft ? 0.5 * (1 - Math.cos((Math.PI * lx) / featherLeft)) : 1.0;
    const invA = 1 - alpha;
    for (let y = 0; y < H; y++) {
      const si = (y * 1344 + sx) * 4;
      const di = (y * spanW + lx) * 4;
      dstPx[di] = Math.round(dstPx[di] * invA + seamPx[si] * alpha);
      dstPx[di + 1] = Math.round(dstPx[di + 1] * invA + seamPx[si + 1] * alpha);
      dstPx[di + 2] = Math.round(dstPx[di + 2] * invA + seamPx[si + 2] * alpha);
      dstPx[di + 3] = 255;
    }
  }
  ctx.putImageData(destImg, startX, 0);
  return canvas;
}

/**
 * Build Flat 2D Baseline Canvas (`原 2D` comparison reference: single-plane Crab-Shell tinted painting).
 */
function buildFlat2DBaselineCanvas(masterStageCanvas, ferryOccluderCanvas) {
  const W = PILOT_CONFIG.stageWidth;
  const H = PILOT_CONFIG.stageHeight;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.drawImage(masterStageCanvas, 0, 0);

  // Draw East Bank miniature ruined stone arch onto flat baseline
  const r = SCROLL_CONFIG.act4OccluderRectUV;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(0.664 * 1344, 0.653 * 756);
  ctx.scale(56, 8.5);
  const g = ctx.createRadialGradient(0, 0, 0.15, 0, 0, 1.0);
  g.addColorStop(0, 'rgba(38, 36, 32, 0.36)');
  g.addColorStop(1, 'rgba(48, 45, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.drawImage(
    ferryOccluderCanvas,
    r.u0 * 1344,
    r.v0 * 756,
    (r.u1 - r.u0) * 1344,
    (r.v1 - r.v0) * 756
  );

  // Flat v10.1 crab-shell multiply wash
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgb(212, 222, 228)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(46, 60, 68, 0.06)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  return c;
}

/**
 * Z0 (`0.15x` Far Parallax): Southern Song Crab-Shell Night Sky, Layered Pale Distant Mountains & Silk Cloud Mist.
 */
function buildZ0FarSkyMountainCanvas() {
  const W = PILOT_CONFIG.stageWidth;
  const H = PILOT_CONFIG.stageHeight;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  // 1. Ma Yuan / Xia Gui Crab-Shell Night Sky (`南宋蟹青夜天渐变`)
  const skyG = ctx.createLinearGradient(0, 0, 0, H);
  skyG.addColorStop(0.0, '#BCCAD0');
  skyG.addColorStop(0.28, '#C8D3D6');
  skyG.addColorStop(0.58, '#D7DFDD');
  skyG.addColorStop(0.82, '#CED7D6');
  skyG.addColorStop(1.0, '#BFCAC9');
  ctx.fillStyle = skyG;
  ctx.fillRect(0, 0, W, H);

  // Subtle moonlit upper-center atmospheric glow (`淡月清辉留白`)
  const moonGlow = ctx.createRadialGradient(540, 145, 25, 540, 165, 520);
  moonGlow.addColorStop(0.0, 'rgba(240, 243, 238, 0.46)');
  moonGlow.addColorStop(0.52, 'rgba(228, 234, 232, 0.20)');
  moonGlow.addColorStop(1.0, 'rgba(210, 220, 222, 0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(0, 0, W, H);

  // 2. Layered Pale Sumi-Wash Far Mountain Ranges (`层叠淡墨远山`)
  const drawMountainLayer = (ridgePts, topColor, botColor, baseH = 515) => {
    ctx.save();
    const mg = ctx.createLinearGradient(0, 200, 0, baseH);
    mg.addColorStop(0.0, topColor);
    mg.addColorStop(0.68, botColor);
    mg.addColorStop(1.0, 'rgba(212, 220, 220, 0.0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.moveTo(0, baseH);
    for (let x = 0; x <= W; x += 8) {
      const baseY = evalPiecewiseY(x, ridgePts);
      const micro =
        Math.sin(x * 0.021) * 3.4 + Math.cos(x * 0.053 + 1.1) * 1.6;
      ctx.lineTo(x, baseY + micro);
    }
    ctx.lineTo(W, baseH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // Furthest horizon range (extremely delicate pale blue-grey ink wash)
  drawMountainLayer(
    [
      [0, 272],
      [145, 238],
      [310, 294],
      [485, 258],
      [670, 326],
      [845, 264],
      [1040, 218],
      [1230, 286],
      [1430, 236],
      [1650, 278],
      [1920, 224],
    ],
    'rgba(148, 162, 168, 0.42)',
    'rgba(178, 189, 193, 0.16)',
    485
  );

  // Secondary distant range (overlapping Song-dynasty misty peaks)
  drawMountainLayer(
    [
      [0, 312],
      [110, 274],
      [255, 336],
      [395, 304],
      [555, 376],
      [735, 338],
      [915, 288],
      [1115, 334],
      [1310, 295],
      [1515, 344],
      [1720, 298],
      [1920, 276],
    ],
    'rgba(126, 142, 149, 0.48)',
    'rgba(168, 180, 184, 0.14)',
    505
  );

  // 3. Silk-like Valley Cloud-Mist Veils (`丝绸感云岚`)
  const cloudBands = [
    { x: 260, y: 332, rx: 280, ry: 34, a: 0.34 },
    { x: 640, y: 368, rx: 340, ry: 38, a: 0.40 },
    { x: 1020, y: 338, rx: 295, ry: 34, a: 0.36 },
    { x: 1440, y: 356, rx: 330, ry: 36, a: 0.35 },
  ];
  for (const cb of cloudBands) {
    ctx.save();
    ctx.translate(cb.x, cb.y);
    ctx.scale(cb.rx, cb.ry);
    const cg = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1.0);
    cg.addColorStop(0, `rgba(226, 232, 231, ${cb.a})`);
    cg.addColorStop(0.58, `rgba(220, 227, 226, ${(cb.a * 0.5).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(220, 227, 226, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return c;
}

/**
 * Z1 (`0.42x` Mid-Far Parallax): Opposite-Shore Peaks, Misty Tree-Line Silhouettes & Distant Fishing-Boat Sparks.
 */
function buildZ1MidMistyShoreCanvas() {
  const W = PILOT_CONFIG.stageWidth;
  const H = PILOT_CONFIG.stageHeight;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  // 1. Opposite-shore mid-far peaks (`对岸远峰轮廓`, deeper ink contrast against Z0)
  const ridgePts = [
    [0, 382],
    [130, 354],
    [280, 396],
    [435, 344],
    [590, 412],
    [740, 368],
    [890, 336],
    [1045, 388],
    [1215, 346],
    [1385, 392],
    [1560, 352],
    [1740, 378],
    [1920, 342],
  ];

  ctx.save();
  const mg = ctx.createLinearGradient(0, 325, 0, 502);
  mg.addColorStop(0.0, 'rgba(94, 110, 117, 0.56)');
  mg.addColorStop(0.58, 'rgba(116, 131, 137, 0.42)');
  mg.addColorStop(0.88, 'rgba(164, 177, 180, 0.16)');
  mg.addColorStop(1.0, 'rgba(188, 198, 199, 0.0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.moveTo(0, 506);
  for (let x = 0; x <= W; x += 6) {
    const ry =
      evalPiecewiseY(x, ridgePts) +
      Math.sin(x * 0.034 + 0.6) * 2.8 +
      Math.cos(x * 0.085) * 1.3;
    ctx.lineTo(x, ry);
  }
  ctx.lineTo(W, 506);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Opposite-shore misty tree-grove silhouettes (`远岸烟树剪影`) along `y ≈ 454..486`
  const treeGroves = [
    { x0: 410, x1: 565, baseY: 478 },
    { x0: 635, x1: 815, baseY: 482 },
    { x0: 930, x1: 1120, baseY: 476 },
    { x0: 1320, x1: 1510, baseY: 480 },
  ];
  ctx.save();
  for (const gr of treeGroves) {
    for (let tx = gr.x0; tx <= gr.x1; tx += 9) {
      const norm = (tx - gr.x0) / Math.max(1, gr.x1 - gr.x0);
      const env = Math.sin(Math.PI * norm);
      const h = (11 + 13 * Math.abs(Math.sin(tx * 0.19))) * (0.45 + 0.55 * env);
      const crownR = 6.5 + 5.0 * Math.abs(Math.cos(tx * 0.27));
      const cy = gr.baseY - h;

      const tg = ctx.createRadialGradient(tx, cy, 1, tx, cy + 3, crownR * 1.35);
      tg.addColorStop(0, `rgba(74, 88, 93, ${(0.36 * (0.5 + 0.5 * env)).toFixed(3)})`);
      tg.addColorStop(0.65, `rgba(96, 110, 115, ${(0.20 * env).toFixed(3)})`);
      tg.addColorStop(1, 'rgba(116, 128, 132, 0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(tx, cy, crownR * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Rising horizon river-mist ribbon softening the far waterline (`远江烟岚`)
  const mistG = ctx.createLinearGradient(0, 448, 0, 512);
  mistG.addColorStop(0.0, 'rgba(214, 222, 222, 0)');
  mistG.addColorStop(0.52, 'rgba(214, 222, 222, 0.52)');
  mistG.addColorStop(1.0, 'rgba(214, 222, 222, 0)');
  ctx.fillStyle = mistG;
  ctx.fillRect(0, 448, W, 64);

  // 3. Faint Warm Distant Fishing-Boat Sparks (`极微弱远岸渔火点`)
  const sparks = [
    { x: 492, y: 481, r: 1.9, halo: 11, a: 0.72 },
    { x: 718, y: 485, r: 1.6, halo: 9.5, a: 0.62 },
    { x: 1068, y: 479, r: 1.7, halo: 10, a: 0.58 },
  ];
  for (const sp of sparks) {
    // Tiny dark skiff stroke
    ctx.fillStyle = 'rgba(58, 68, 72, 0.46)';
    ctx.beginPath();
    ctx.ellipse(sp.x + 2.5, sp.y + 2.1, 6.8, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft warm amber-cinnabar mist halo
    const hg = ctx.createRadialGradient(sp.x, sp.y, 0.4, sp.x, sp.y, sp.halo);
    hg.addColorStop(0, `rgba(255, 214, 156, ${sp.a})`);
    hg.addColorStop(0.32, `rgba(238, 118, 64, ${(sp.a * 0.48).toFixed(3)})`);
    hg.addColorStop(1, 'rgba(228, 96, 52, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.halo, 0, Math.PI * 2);
    ctx.fill();

    // Tiny vertical water reflection streak beneath fishing spark
    const vg = ctx.createLinearGradient(sp.x, sp.y + 2, sp.x, sp.y + 15);
    vg.addColorStop(0, `rgba(242, 134, 76, ${(sp.a * 0.42).toFixed(3)})`);
    vg.addColorStop(1, 'rgba(242, 134, 76, 0)');
    ctx.fillStyle = vg;
    ctx.fillRect(sp.x - 1.1, sp.y + 2, 2.2, 13);
  }

  return c;
}

/**
 * Surgically extract Z3 (`1.00x` Main Stage Back), Z2 (`Water Mask`), and Z5 (`1.00x` True Foreground Occluders)
 * from `masterStage1920Canvas` + `ferryOccluderCanvas` + `fgBotanicalImg` (`pilot25d_fg_willow_reeds.jpg`).
 */
function buildZ2Z3Z5StageLayers(masterStageCanvas, ferryOccluderCanvas, fgBotanicalImg) {
  const W = PILOT_CONFIG.stageWidth;  // 1920
  const H = PILOT_CONFIG.stageHeight; // 756

  const masterCtx = masterStageCanvas.getContext('2d', { willReadFrequently: true });
  const masterData = masterCtx.getImageData(0, 0, W, H).data;

  // Solid foreground landform lower ridge line (below this Y, rock/pier/islet is opaque except open river water)
  const westSolidRidge = [
    [0, 442],
    [88, 474],
    [175, 494],
    [262, 495],
    [368, 494],
    [418, 548],
    [448, 635],
  ];
  const eastSolidRidge = [
    [818, 590],
    [840, 502],
    [955, 482],
    [1045, 462],
    [1128, 396],
    [1185, 290],
    [1228, 255],
    [1272, 345],
    [1315, 468],
    [1385, 456],
    [1442, 452],
    [1505, 506],
    [1595, 504],
    [1695, 515],
    [1758, 486],
    [1835, 468],
    [1920, 355],
  ];

  // Pavilion solid roof polygon & platform base polygon (protects bright roof tile highlights from sky key!)
  const pavilionRoofPoly = [
    [318, 367],
    [346, 392],
    [393, 405],
    [376, 434],
    [260, 434],
    [244, 406],
    [290, 392],
  ];
  const pavilionBasePoly = [
    [260, 484],
    [376, 484],
    [378, 506],
    [258, 508],
  ];
  // East Pass small distant cliff pavilion roof polygon (`x ≈ 1810..1895, y ≈ 462..522` in seam_3_4)
  const eastPassPavPoly = [
    [1852, 460],
    [1894, 486],
    [1884, 524],
    [1820, 524],
    [1812, 486],
  ];

  const z3Canvas = createCanvas(W, H);
  const z3Ctx = z3Canvas.getContext('2d', { willReadFrequently: true });
  const z3Img = z3Ctx.createImageData(W, H);
  const z3Out = z3Img.data;

  const z2MaskCanvas = createCanvas(W, H);
  const z2MaskCtx = z2MaskCanvas.getContext('2d', { willReadFrequently: true });
  const z2Img = z2MaskCtx.createImageData(W, H);
  const z2Out = z2Img.data;

  const z5Canvas = createCanvas(W, H);
  const z5Ctx = z5Canvas.getContext('2d', { willReadFrequently: true });
  const z5Img = z5Ctx.createImageData(W, H);
  const z5Out = z5Img.data;

  // Color-harmonize foreground paper highlights slightly toward Southern Song crab-shell night paper
  const nightMulR = 0.855;
  const nightMulG = 0.892;
  const nightMulB = 0.916;

  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const pIdx = rowOff + x;
      const i = pIdx * 4;
      const r0 = masterData[i];
      const g0 = masterData[i + 1];
      const b0 = masterData[i + 2];
      const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;

      // Apply gentle crab-shell night paper tone to bright surfaces while keeping deep sumi charcoal crisp
      const paperToneW = smoothstep(75, 225, lum);
      const nr = clamp(r0 * (1 - paperToneW * (1 - nightMulR)), 0, 255);
      const ng = clamp(g0 * (1 - paperToneW * (1 - nightMulG)), 0, 255);
      const nb = clamp(b0 * (1 - paperToneW * (1 - nightMulB)), 0, 255);

      // 1. Determine Open Cold River Water Mask (`Z2`: `x ∈ [0..945], y >= 482`)
      let waterMask = 0;
      if (x < 945 && y >= 482) {
        const inWestLand =
          (x <= 425 && y <= evalPiecewiseY(x, [[0, 565], [140, 585], [270, 560], [395, 582], [425, 545]])) ||
          // Isolated West shore boulder in water (`x: 192..276, y: 572..646`)
          (x >= 188 && x <= 282 && y >= 570 && y <= 648 && lum < 186);

        if (!inWestLand) {
          // Open water in `ch2_night_ferry_bg.jpg` has lum >= 186; dark East/West cliff rocks & reeds have lum < 168
          const lumOpen = smoothstep(174, 210, lum);
          const topFade = smoothstep(484, 506, y);
          const rightFade = 1 - smoothstep(825, 915, x);
          waterMask = clamp(lumOpen * topFade * rightFade, 0, 1);
        }
      }

      z2Out[i] = 255;
      z2Out[i + 1] = Math.round(clamp((y - 488) / 268, 0, 1) * 255); // G channel stores normalized water depth!
      z2Out[i + 2] = 255;
      z2Out[i + 3] = Math.round(waterMask * 255);

      // 2. Determine Z3 Foreground/Midground Landform Alpha (excluding pale distant mountains `lum >= 193.5`!)
      let z3Alpha = 0;

      const inPavRoof = x >= 242 && x <= 395 && y >= 366 && y <= 436 && pointInPolygon(x, y, pavilionRoofPoly);
      const inPavBase = x >= 256 && x <= 380 && y >= 483 && y <= 509 && pointInPolygon(x, y, pavilionBasePoly);
      const inEastPassPav = x >= 1810 && x <= 1896 && y >= 458 && y <= 525 && pointInPolygon(x, y, eastPassPavPoly);

      if (inPavRoof || inPavBase || inEastPassPav) {
        // Concave upper roof slopes key out sky > 192 cleanly (zero square halo around finial!),
        // while lower central tile body (`y: 406..431, x: 272..364`) protects bright tile ridge highlights
        if (inPavRoof && y >= 406 && y <= 431 && x >= 272 && x <= 364) {
          z3Alpha = smoothstep(242, 206, lum);
        } else {
          z3Alpha = smoothstep(192, 142, lum);
        }
      } else if (x <= 452) {
        // West Bank zone (`x: 0..452`)
        const solidY = evalPiecewiseY(x, westSolidRidge);
        if (y >= solidY) {
          z3Alpha = 1.0 - waterMask;
        } else if (y >= 304) {
          z3Alpha = smoothstep(191.5, 134.0, lum);
        }
      } else if (x > 452 && x < 885 && y >= 500 && waterMask > 0.02) {
        // Shoreline & lower river margin (`x: 452..885`): smoothly extract dark cliff overhang & bottom reeds
        // by ink luminance with ZERO vertical cut line at x=808!
        const solidCliffRight = smoothstep(825, 885, x);
        const inkAlpha = smoothstep(188.0, 132.0, lum);
        z3Alpha = clamp(Math.max(inkAlpha, solidCliffRight * (1.0 - waterMask)), 0, 1);
      } else if (x > 452 && x < 780) {
        if (y >= 585) {
          z3Alpha = clamp(smoothstep(190.0, 132.0, lum) * (1.0 - waterMask * 0.85), 0, 1);
        }
      } else {
        // East Bank Cliff, Pines & Ascending Mountain Pass (`x >= 780`)
        const solidY = evalPiecewiseY(x, eastSolidRidge);
        if (y >= solidY) {
          z3Alpha = 1.0 - waterMask;
        } else if (y >= 188) {
          const cutoff = x >= 1275 && x <= 1620 && y < 442 ? 168.0 : 191.5;
          z3Alpha = smoothstep(cutoff, cutoff - 54.0, lum);
        }
      }

      if (z3Alpha > 0.004) {
        // Halo-free color unmixing on semi-transparent brush edges so dark ink strokes NEVER carry white paper fringes!
        let outR = nr;
        let outG = ng;
        let outB = nb;
        if (z3Alpha < 0.96) {
          const paperR = 207;
          const paperG = 216;
          const paperB = 220;
          const invScale = 1 / Math.max(0.18, z3Alpha);
          outR = clamp(paperR - (paperR - nr) * invScale, 18, 228);
          outG = clamp(paperG - (paperG - ng) * invScale, 20, 232);
          outB = clamp(paperB - (paperB - nb) * invScale, 22, 235);
        }
        z3Out[i] = Math.round(outR);
        z3Out[i + 1] = Math.round(outG);
        z3Out[i + 2] = Math.round(outB);
        z3Out[i + 3] = Math.round(z3Alpha * 255);
      }

      // =======================================================================
      // 3. Extract Z5 True Foreground Occluders (`1.00x`, IN FRONT OF Traveler!)
      // =======================================================================
      let z5Alpha = 0;

      // 3A. West Bank Isolated River Pavilion FRONT Architecture:
      //  - Front carved roof eave underside & lintel (`x: 256..382, y: 421..441`)
      //  - Front-Center Nearest Corner Pillar (`x: 300..312, y: 432..497`)
      //  - Front-Right Pillar (`x: 355..366, y: 434..492`)
      //  - Front Wooden Balustrade Railing & Sill (`x: 301..374, y: 472..498`)
      const inPavFrontEave = x >= 256 && x <= 382 && y >= 421 && y <= 440;
      const inPavFrontCenterPillar = x >= 300 && x <= 312 && y >= 432 && y <= 497;
      const inPavFrontRightPillar = x >= 355 && x <= 366 && y >= 434 && y <= 493;
      const inPavFrontRailing = x >= 301 && x <= 374 && y >= 472 && y <= 498;

      if (inPavFrontCenterPillar || inPavFrontRightPillar) {
        z5Alpha = Math.max(z5Alpha, smoothstep(198, 152, lum));
      }
      if (inPavFrontEave) {
        z5Alpha = Math.max(z5Alpha, smoothstep(186, 138, lum));
      }
      if (inPavFrontRailing) {
        // Unmix bright sky/floor slots (`lum > 188`) between balustrade vertical bars so lattice gaps stay open!
        z5Alpha = Math.max(z5Alpha, smoothstep(188, 142, lum));
      }

      // 3B. East Bank Descending Stairs Near-Cliff Foreground Black Boulders:
      //  - Rock Spire A (`x: 1266..1344, y: 526..735`, standing directly in front of descending stairs `y=542..585`!)
      if (x >= 1266 && x <= 1344 && y >= 526 && y <= 740) {
        const spireEnvY = evalPiecewiseY(x, [
          [1266, 586],
          [1282, 540],
          [1298, 527],
          [1315, 538],
          [1332, 582],
          [1344, 635],
        ]);
        if (y >= spireEnvY) {
          const edgeFade = smoothstep(spireEnvY, spireEnvY + 3.5, y);
          const inkKeep = y < spireEnvY + 18 ? smoothstep(204, 150, lum) : 1.0;
          z5Alpha = Math.max(z5Alpha, edgeFade * inkKeep);
        }
      }

      //  - Central Cleft Foreground Dark Boulder B (`x: 1178..1276, y: 568..756`, in front of cleft saddle `y=588..594`!)
      if (x >= 1178 && x <= 1276 && y >= 568) {
        const boulderEnvY = evalPiecewiseY(x, [
          [1178, 625],
          [1204, 584],
          [1232, 569],
          [1256, 584],
          [1276, 608],
        ]);
        if (y >= boulderEnvY) {
          const edgeFade = smoothstep(boulderEnvY, boulderEnvY + 3.5, y);
          const inkKeep = y < boulderEnvY + 16 ? smoothstep(202, 148, lum) : 1.0;
          z5Alpha = Math.max(z5Alpha, edgeFade * inkKeep);
        }
      }

      //  - East Pier Outer Cliff Crag Lip C (`x: 982..1118, y: 504..645`, hugging lower lip of pier `y_path=494..505`)
      if (x >= 982 && x <= 1118 && y >= 502 && y <= 650) {
        const cragEnvY = evalPiecewiseY(x, [
          [982, 522],
          [1018, 503],
          [1048, 508],
          [1084, 526],
          [1118, 558],
        ]);
        if (y >= cragEnvY) {
          const edgeFade = smoothstep(cragEnvY, cragEnvY + 4, y);
          const inkKeep = y < cragEnvY + 14 ? smoothstep(188, 138, lum) : 1.0;
          z5Alpha = Math.max(z5Alpha, edgeFade * inkKeep);
        }
      }

      if (z5Alpha > 0.005) {
        let fR = nr;
        let fG = ng;
        let fB = nb;
        if (z5Alpha < 0.95) {
          const paperR = 207;
          const paperG = 216;
          const paperB = 220;
          const invS = 1 / Math.max(0.22, z5Alpha);
          fR = clamp(paperR - (paperR - nr) * invS, 16, 224);
          fG = clamp(paperG - (paperG - ng) * invS, 18, 228);
          fB = clamp(paperB - (paperB - nb) * invS, 20, 232);
        }
        z5Out[i] = Math.round(fR);
        z5Out[i + 1] = Math.round(fG);
        z5Out[i + 2] = Math.round(fB);
        z5Out[i + 3] = Math.round(z5Alpha * 255);
      }
    }
  }

  z2MaskCtx.putImageData(z2Img, 0, 0);
  z3Ctx.putImageData(z3Img, 0, 0);
  z5Ctx.putImageData(z5Img, 0, 0);

  // ===========================================================================
  // 4. Cleanly Inpaint Pavilion Interior in `Z3` Behind the Lifted `Z5` Front Pillars & Railing
  //    so `Z3` genuinely contains ONLY the Pavilion Back Half (back pillars, back railing, bluestone floor & seal table)!
  // ===========================================================================
  z3Ctx.save();
  // Clear front-center pillar shaft (`x: 301..311, y: 441..485`) and front balustrade bars (`x: 311..355, y: 474..485`) from Z3
  // while preserving the pale back pillar (`x: 331..338, y: 441..477`) and pale back railing (`y: 467..475`)!
  z3Ctx.clearRect(301, 441, 10, 44);
  z3Ctx.clearRect(311, 476, 19, 9);
  z3Ctx.clearRect(339, 475, 16, 10);

  // Paint continuous Pavilion Interior Bluestone Floor (`亭内青石地坪`, `x: 286..364, y: 484..493`)
  const floorG = z3Ctx.createLinearGradient(286, 484, 364, 493);
  floorG.addColorStop(0, 'rgba(188, 194, 196, 0.96)');
  floorG.addColorStop(0.5, 'rgba(198, 204, 205, 0.98)');
  floorG.addColorStop(1, 'rgba(174, 180, 182, 0.96)');
  z3Ctx.fillStyle = floorG;
  z3Ctx.beginPath();
  z3Ctx.moveTo(286, 488);
  z3Ctx.lineTo(332, 483);
  z3Ctx.lineTo(366, 487);
  z3Ctx.lineTo(312, 494);
  z3Ctx.closePath();
  z3Ctx.fill();

  // Subtle pale back balustrade continuity behind front-center pillar gap (`x: 299..313, y: 468..476`)
  z3Ctx.strokeStyle = 'rgba(128, 134, 136, 0.56)';
  z3Ctx.lineWidth = 1.2;
  z3Ctx.beginPath();
  z3Ctx.moveTo(298, 469);
  z3Ctx.lineTo(313, 469);
  z3Ctx.moveTo(298, 475);
  z3Ctx.lineTo(313, 475);
  z3Ctx.stroke();

  // Paint Song-Dynasty Bluestone Seal Table (`亭内盖印青石台` at `x: 332..346, y: 475..488`) inside Z3!
  z3Ctx.fillStyle = 'rgba(74, 78, 80, 0.92)';
  z3Ctx.fillRect(331, 476, 15, 3.2);
  z3Ctx.fillStyle = 'rgba(56, 60, 62, 0.90)';
  z3Ctx.fillRect(334, 479, 9, 9);
  z3Ctx.strokeStyle = 'rgba(34, 36, 38, 0.90)';
  z3Ctx.lineWidth = 1.0;
  z3Ctx.strokeRect(331, 476, 15, 3.2);
  z3Ctx.restore();

  // ===========================================================================
  // 5. Composite Miniature East-Bank Ruined Stone Arch (`ferryOccluderCanvas`) onto Z3 (`1.00x`)
  // ===========================================================================
  const occR = SCROLL_CONFIG.act4OccluderRectUV;
  z3Ctx.save();
  z3Ctx.globalCompositeOperation = 'multiply';
  z3Ctx.translate(0.664 * 1344, 0.653 * 756);
  z3Ctx.scale(56, 8.5);
  const archContact = z3Ctx.createRadialGradient(0, 0, 0.15, 0, 0, 1.0);
  archContact.addColorStop(0, 'rgba(32, 34, 34, 0.42)');
  archContact.addColorStop(0.65, 'rgba(42, 44, 44, 0.18)');
  archContact.addColorStop(1, 'rgba(42, 44, 44, 0)');
  z3Ctx.fillStyle = archContact;
  z3Ctx.beginPath();
  z3Ctx.arc(0, 0, 1, 0, Math.PI * 2);
  z3Ctx.fill();
  z3Ctx.restore();

  z3Ctx.save();
  z3Ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in z3Ctx) z3Ctx.imageSmoothingQuality = 'high';
  z3Ctx.drawImage(
    ferryOccluderCanvas,
    occR.u0 * 1344,
    occR.v0 * 756,
    (occR.u1 - occR.u0) * 1344,
    (occR.v1 - occR.v0) * 756
  );
  z3Ctx.restore();

  // ===========================================================================
  // 6. Add Halo-Free Shoreline Wet-Ink Reed Clusters (`pilot25d_fg_willow_reeds.jpg` Cluster 4)
  //    onto `Z5` along the East & West path brinks so Traveler's ankles/hem brush behind real wet-ink reeds!
  // ===========================================================================
  if (fgBotanicalImg) {
    const shoreReedSil = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 455,
      y0: 470,
      x1: 888,
      y1: 756,
      inkColor: [24, 28, 30],
      gamma: 0.68,
    });
    z5Ctx.save();
    z5Ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in z5Ctx) z5Ctx.imageSmoothingQuality = 'high';
    // East Bank brink foreground reeds (`x: 820..922, y: 450..514`, right in front of `y_path = 496`)
    z5Ctx.globalAlpha = 0.94;
    z5Ctx.drawImage(shoreReedSil, 820, 450, 102, 64);
    // East Pier stone step reeds (`x: 970..1068, y: 454..514`)
    z5Ctx.globalAlpha = 0.90;
    z5Ctx.drawImage(shoreReedSil, 970, 454, 98, 60);
    // East Rock Cleft wild cliff grass (`x: 1202..1296, y: 540..598`, hugging foreground boulder crest!)
    z5Ctx.globalAlpha = 0.92;
    z5Ctx.drawImage(shoreReedSil, 1202, 540, 94, 58);
    // West Bank landing foreground reeds (`x: 358..438, y: 462..522`, right in front of `y_path = 504..513`)
    z5Ctx.globalAlpha = 0.90;
    z5Ctx.drawImage(shoreReedSil, 358, 462, 80, 60);
    z5Ctx.restore();
  }

  return {
    z2WaterMaskCanvas: z2MaskCanvas,
    z3StageBackCanvas: z3Canvas,
    z5ForegroundOccluderCanvas: z5Canvas,
  };
}

/**
 * Extract a halo-free (`0` white border) pure wet-ink botanical cluster from `#FFFFFF` sprite sheet.
 */
function extractBotanicalClusterCanvas(
  srcImg,
  { x0, y0, x1, y1, inkColor = [24, 28, 29], gamma = 0.82 }
) {
  const w = x1 - x0;
  const h = y1 - y0;
  const crop = createCanvas(w, h);
  const ctx = crop.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcImg, x0, y0, w, h, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h);
  const sil = extractInkOccluderSilhouette(rgba, {
    whiteCutoff: 244,
    darkFullInkLum: 28,
    gamma,
    inkColor,
    rootSide: 'right',
  });
  return sil.inkCanvas;
}

/**
 * Apply separable Float32 Gaussian blur (`sigma ≈ 2.2px`) to an RGBA canvas for authentic optical lens bokeh (`Z6`)!
 */
function applyGaussianBokehBlur(srcCanvas, sigma = 2.2) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;

  const radius = Math.max(1, Math.ceil(sigma * 2.6));
  const kernel = new Float32Array(radius * 2 + 1);
  let kSum = 0;
  for (let k = -radius; k <= radius; k++) {
    const wgt = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel[k + radius] = wgt;
    kSum += wgt;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;

  // Premultiply RGB by Alpha before blurring so dark ink edges NEVER pick up transparent black/white fringes!
  const tmp = new Float32Array(w * h * 4);
  const pre = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const si = i * 4;
    const a = src[si + 3] / 255;
    pre[si] = src[si] * a;
    pre[si + 1] = src[si + 1] * a;
    pre[si + 2] = src[si + 2] * a;
    pre[si + 3] = a;
  }

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = clamp(x + k, 0, w - 1);
        const si = (row + sx) * 4;
        const kw = kernel[k + radius];
        r += pre[si] * kw;
        g += pre[si + 1] * kw;
        b += pre[si + 2] * kw;
        a += pre[si + 3] * kw;
      }
      const di = (row + x) * 4;
      tmp[di] = r;
      tmp[di + 1] = g;
      tmp[di + 2] = b;
      tmp[di + 3] = a;
    }
  }

  // Vertical pass + un-premultiply
  const outImg = ctx.createImageData(w, h);
  const dst = outImg.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = clamp(y + k, 0, h - 1);
        const si = (sy * w + x) * 4;
        const kw = kernel[k + radius];
        r += tmp[si] * kw;
        g += tmp[si + 1] * kw;
        b += tmp[si + 2] * kw;
        a += tmp[si + 3] * kw;
      }
      const di = (y * w + x) * 4;
      if (a > 0.003) {
        dst[di] = Math.round(clamp(r / a, 0, 255));
        dst[di + 1] = Math.round(clamp(g / a, 0, 255));
        dst[di + 2] = Math.round(clamp(b / a, 0, 255));
        dst[di + 3] = Math.round(clamp(a, 0, 1) * 255);
      }
    }
  }

  const outCanvas = createCanvas(w, h);
  outCanvas.getContext('2d').putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Z6 (`1.28x` Near-Lens Bokeh Foreground, `2320 x 756`):
 * Places 3 clusters of deep wet-ink hanging weeping willow tendrils & dark wild river reeds near the
 * outer/bottom lens edges so camera movement (`cameraX: 576 -> 0`) sweeps foreground foliage across the lens!
 */
function buildZ6NearLensBokehCanvas(fgBotanicalImg) {
  // With 1.28x parallax over cameraX ∈ [0, 576], visible Z6 X spans `[0, 1344 + 576 * 1.28] = [0, 2081]`
  const W6 = 2160;
  const H6 = PILOT_CONFIG.stageHeight; // 756
  const raw = createCanvas(W6, H6);
  const ctx = raw.getContext('2d');

  if (fgBotanicalImg) {
    const topLeftWillow = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 8,
      y0: 0,
      x1: 370,
      y1: 348,
      inkColor: [18, 22, 24],
      gamma: 0.78,
    });
    const topRightWillow = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 1025,
      y0: 0,
      x1: 1340,
      y1: 392,
      inkColor: [18, 22, 24],
      gamma: 0.78,
    });
    const botLeftReeds = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 0,
      y0: 358,
      x1: 398,
      y1: 756,
      inkColor: [16, 20, 22],
      gamma: 0.80,
    });
    const botCenterReeds = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 455,
      y0: 470,
      x1: 888,
      y1: 756,
      inkColor: [18, 22, 24],
      gamma: 0.82,
    });
    const botRightBambooReeds = extractBotanicalClusterCanvas(fgBotanicalImg, {
      x0: 962,
      y0: 370,
      x1: 1344,
      y1: 756,
      inkColor: [16, 20, 22],
      gamma: 0.80,
    });

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    // 1. Left / West-End Near-Lens Framing (`cameraX ≈ 0..220`):
    //    Top-left hanging weeping willow tips & bottom-left dark river reeds
    ctx.globalAlpha = 0.84;
    ctx.drawImage(topLeftWillow, -18, -10, 275, 255);
    ctx.globalAlpha = 0.88;
    ctx.drawImage(botLeftReeds, -24, 512, 295, 256);

    // 2. Mid-Scroll Foreground Sweeping Reed Silhouette (`x ≈ 980..1260` in Z6 space: sweeps across bottom of screen
    //    as traveler crosses the 3.07x river arch and camera glides from 576 -> 0, never blocking the river arch!)
    ctx.globalAlpha = 0.82;
    ctx.drawImage(botCenterReeds, 955, 588, 330, 178);
    ctx.globalAlpha = 0.72;
    ctx.drawImage(topRightWillow, 1135, -24, 245, 230);

    // 3. Right / East-End Near-Lens Framing (`cameraX ≈ 350..576`, visible at start on East Pass stairs!):
    //    Top-right weeping willow tendrils & bottom-right dark bamboo/reed cluster
    ctx.globalAlpha = 0.84;
    ctx.drawImage(topRightWillow, 1845, -12, 265, 260);
    ctx.globalAlpha = 0.90;
    ctx.drawImage(botRightBambooReeds, 1810, 498, 315, 268);
    ctx.restore();
  }

  return applyGaussianBokehBlur(raw, 2.25);
}

/**
 * Generate a 2D Relief Normal Map (`RGBA8`: `R = nx*0.5+0.5`, `G = ny*0.5+0.5`, `B = nz*0.5+0.5`, `A = specWetness`)
 * from an RGBA ink layer using multi-scale heightfield + smoothed Scharr/Sobel gradient!
 *  - Broad volume relief (`radius=4px`) gives cliff boulders, stone arch & pavilion roof bold 3D sculptural normals;
 *  - Fine detail relief (`radius=1px`) gives individual bluestone stair risers, wooden pillars & brush textures crisp bevels;
 *  - Silhouette distance bevel gives foreground edges natural rounded 3D catch-lights!
 */
export function generateInkReliefNormalCanvas(
  srcCanvas,
  { strength = 2.65, fineStrength = 1.35, wetnessBoost = 0.55 } = {}
) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const N = w * h;

  // Heightfield H ∈ [0, 1]: lighter stone face tops & solid interior stand higher than deep dark crevices & transparent air
  const rawH = new Float32Array(N);
  const alphaArr = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const si = i * 4;
    const a = rgba[si + 3] / 255;
    alphaArr[i] = a;
    if (a <= 0.01) {
      rawH[i] = 0;
      continue;
    }
    const lum = (0.299 * rgba[si] + 0.587 * rgba[si + 1] + 0.114 * rgba[si + 2]) / 255;
    // Stone & pillar faces (`lum ≈ 0.35..0.82`) bulge outward; deep ink crevices (`lum < 0.18`) recede into cracks!
    const rockVolume = 0.28 + 0.72 * smoothstep(0.08, 0.76, lum);
    rawH[i] = a * rockVolume;
  }

  // Fast 2-pass box/tent smoothing for broad 3D volume heightfield (`broadH`)
  const tmpH = new Float32Array(N);
  const broadH = new Float32Array(N);
  const rBroad = 4;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    const win = rBroad * 2 + 1;
    for (let k = -rBroad; k <= rBroad; k++) {
      acc += rawH[row + clamp(k, 0, w - 1)];
    }
    for (let x = 0; x < w; x++) {
      tmpH[row + x] = acc / win;
      const outX = clamp(x - rBroad, 0, w - 1);
      const inX = clamp(x + rBroad + 1, 0, w - 1);
      acc += rawH[row + inX] - rawH[row + outX];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    const win = rBroad * 2 + 1;
    for (let k = -rBroad; k <= rBroad; k++) {
      acc += tmpH[clamp(k, 0, h - 1) * w + x];
    }
    for (let y = 0; y < h; y++) {
      broadH[y * w + x] = acc / win;
      const outY = clamp(y - rBroad, 0, h - 1);
      const inY = clamp(y + rBroad + 1, 0, h - 1);
      acc += tmpH[inY * w + x] - tmpH[outY * w + x];
    }
  }

  const outCanvas = createCanvas(w, h);
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  for (let y = 0; y < h; y++) {
    const ym1 = Math.max(0, y - 1) * w;
    const y0 = y * w;
    const yp1 = Math.min(h - 1, y + 1) * w;

    for (let x = 0; x < w; x++) {
      const idx = y0 + x;
      const di = idx * 4;
      const a = alphaArr[idx];
      if (a <= 0.01) {
        dst[di] = 128;
        dst[di + 1] = 128;
        dst[di + 2] = 255;
        dst[di + 3] = 0;
        continue;
      }

      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);

      // 3x3 Sobel on broad volume heightfield
      const bTL = broadH[ym1 + xm1];
      const bTC = broadH[ym1 + x];
      const bTR = broadH[ym1 + xp1];
      const bML = broadH[y0 + xm1];
      const bMR = broadH[y0 + xp1];
      const bBL = broadH[yp1 + xm1];
      const bBC = broadH[yp1 + x];
      const bBR = broadH[yp1 + xp1];

      const dBx = bTR + 2 * bMR + bBR - (bTL + 2 * bML + bBL);
      const dBy = bBL + 2 * bBC + bBR - (bTL + 2 * bTC + bTR);

      // 3x3 Sobel on fine chisel/brush heightfield
      const fTL = rawH[ym1 + xm1];
      const fTC = rawH[ym1 + x];
      const fTR = rawH[ym1 + xp1];
      const fML = rawH[y0 + xm1];
      const fMR = rawH[y0 + xp1];
      const fBL = rawH[yp1 + xm1];
      const fBC = rawH[yp1 + x];
      const fBR = rawH[yp1 + xp1];

      const dFx = fTR + 2 * fMR + fBR - (fTL + 2 * fML + fBL);
      const dFy = fBL + 2 * fBC + fBR - (fTL + 2 * fTC + fTR);

      // Screen-space convention: +X right, +Y down, +Z out toward viewer
      let nx = -(dBx * strength + dFx * fineStrength);
      let ny = -(dBy * strength + dFy * fineStrength);
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len;
      ny /= len;
      nz /= len;

      // Specular wetness mask (`A` channel): horizontal/upward-facing stone treads (`ny < -0.08`) & mid-grey bluestone
      // glisten subtly with post-rain moisture (`雨后青石湿润微高光`)!
      const upwardness = clamp(-ny * 1.35 + 0.35, 0, 1);
      const lum = (0.299 * rgba[di] + 0.587 * rgba[di + 1] + 0.114 * rgba[di + 2]) / 255;
      const stoneMidMask = smoothstep(0.12, 0.36, lum) * (1.0 - smoothstep(0.74, 0.94, lum));
      const wetSpec = clamp(upwardness * stoneMidMask * wetnessBoost * 1.65, 0, 1);

      dst[di] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[di + 3] = Math.round(wetSpec * 255);
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Generate a smooth Cylindrical Silhouette-Volume Normal Map (`768 x 640`) for the 60 FPS Modular Hand-Painted
 * Traveler Parts Atlas (`pilot25d_traveler_parts.png`):
 *  - Uses Chamfer Euclidean distance from each part's transparent silhouette edge (`distPx ∈ [0..22]`) to sculpt
 *    a smooth rounded garment/hood volume without noisy internal brushstroke normal spikes!
 *  - Concentrates directional normal bevels cleanly onto the hood brim, front sleeve cuff, and outer cloak rim,
 *    preventing the garment body from turning orange near the lantern while preserving delicate rim catch-lights!
 */
export function buildSmoothGarmentAtlasNormalCanvas(partsAtlasImgOrCanvas) {
  const w = partsAtlasImgOrCanvas.naturalWidth || partsAtlasImgOrCanvas.width;
  const h = partsAtlasImgOrCanvas.naturalHeight || partsAtlasImgOrCanvas.height;
  const srcC = createCanvas(w, h);
  const sCtx = srcC.getContext('2d', { willReadFrequently: true });
  sCtx.drawImage(partsAtlasImgOrCanvas, 0, 0, w, h);
  const rgba = sCtx.getImageData(0, 0, w, h).data;
  const N = w * h;

  const alphaArr = new Float32Array(N);
  const distEdge = new Float32Array(N);
  const INF = 9999;
  for (let i = 0; i < N; i++) {
    const a = rgba[i * 4 + 3] / 255;
    alphaArr[i] = a;
    distEdge[i] = a < 0.22 ? 0 : INF;
  }

  // Two-pass 8-neighbor chamfer distance transform inside each part island
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      let d = distEdge[idx];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, distEdge[idx - 1] + 1.0);
      if (y > 0) {
        d = Math.min(d, distEdge[idx - w] + 1.0);
        if (x > 0) d = Math.min(d, distEdge[idx - w - 1] + 1.4142);
        if (x + 1 < w) d = Math.min(d, distEdge[idx - w + 1] + 1.4142);
      }
      distEdge[idx] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const idx = row + x;
      let d = distEdge[idx];
      if (d === 0) continue;
      if (x + 1 < w) d = Math.min(d, distEdge[idx + 1] + 1.0);
      if (y + 1 < h) {
        d = Math.min(d, distEdge[idx + w] + 1.0);
        if (x + 1 < w) d = Math.min(d, distEdge[idx + w + 1] + 1.4142);
        if (x > 0) d = Math.min(d, distEdge[idx + w - 1] + 1.4142);
      }
      distEdge[idx] = d;
    }
  }

  // Smooth cylindrical dome heightfield: rises over outer 18px rim (9 refPx), flat serene interior + subtle 15% wash relief
  const domeH = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = alphaArr[i];
    if (a <= 0.01) continue;
    const si = i * 4;
    const lum = (0.299 * rgba[si] + 0.587 * rgba[si + 1] + 0.114 * rgba[si + 2]) / 255;
    const rimDome = Math.sqrt(clamp(distEdge[i] / 20.0, 0, 1));
    domeH[i] = rimDome * 0.86 + smoothstep(0.10, 0.78, lum) * 0.14;
  }

  // Box-smooth domeH (`r=3`) for silky continuous rim normals
  const tmpH = new Float32Array(N);
  const smoothH = new Float32Array(N);
  const rSm = 3;
  const win = rSm * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -rSm; k <= rSm; k++) acc += domeH[row + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmpH[row + x] = acc / win;
      acc += domeH[row + clamp(x + rSm + 1, 0, w - 1)] - domeH[row + clamp(x - rSm, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -rSm; k <= rSm; k++) acc += tmpH[clamp(k, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      smoothH[y * w + x] = acc / win;
      acc += tmpH[clamp(y + rSm + 1, 0, h - 1) * w + x] - tmpH[clamp(y - rSm, 0, h - 1) * w + x];
    }
  }

  const outC = createCanvas(w, h);
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const strength = 2.35;

  for (let y = 0; y < h; y++) {
    const ym1 = Math.max(0, y - 1) * w;
    const y0 = y * w;
    const yp1 = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const idx = y0 + x;
      const di = idx * 4;
      if (alphaArr[idx] <= 0.01) {
        dst[di] = 128;
        dst[di + 1] = 128;
        dst[di + 2] = 255;
        dst[di + 3] = 0;
        continue;
      }
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(w - 1, x + 1);
      const dHx =
        smoothH[ym1 + xp1] + 2 * smoothH[y0 + xp1] + smoothH[yp1 + xp1] -
        (smoothH[ym1 + xm1] + 2 * smoothH[y0 + xm1] + smoothH[yp1 + xm1]);
      const dHy =
        smoothH[yp1 + xm1] + 2 * smoothH[yp1 + x] + smoothH[yp1 + xp1] -
        (smoothH[ym1 + xm1] + 2 * smoothH[ym1 + x] + smoothH[ym1 + xp1]);

      let nx = -dHx * strength;
      let ny = -dHy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len;
      ny /= len;
      nz /= len;

      // Store rim-proximity mask (`1.0` at outer 2.5 refPx edge -> `0.0` deep inside) in `A` channel!
      const rimMask = 1.0 - smoothstep(2.0, 15.0, distEdge[idx]);
      dst[di] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[di + 3] = Math.round(rimMask * 255);
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return { partsCanvas: srcC, partsNormalCanvas: outC };
}

/**
 * Generate per-frame 2D Cylindrical Volume + Garment Fold + Rim-Distance Normal Maps for all 16
 * calibrated hand-painted sumi traveler frames (`Z4` legacy 6-frame comparison mode).
 */
export function buildTravelerNormalFrameMaps(calibratedDualSheets) {
  if (!calibratedDualSheets) return { lanternNormals: [], emptyNormals: [] };

  const buildSetNormals = (frameSet) => {
    if (!frameSet || !frameSet.frames) return [];
    return frameSet.frames.map((frame) =>
      generateInkReliefNormalCanvas(frame.canvas, {
        strength: 3.4,
        fineStrength: 1.55,
        wetnessBoost: 0.42,
      })
    );
  };

  return {
    lanternNormals: buildSetNormals(calibratedDualSheets.lanternSet),
    emptyNormals: buildSetNormals(calibratedDualSheets.emptySet),
  };
}

/**
 * Synthesize a seamless tileable `512 x 512` Cold-Pressed Raw Xuan Paper Texture (`冷压生宣纤维贴图`):
 *  - `R`: Multi-octave cold-pressed paper micro-relief grain `[0..255]`
 *  - `G`: Long tangled mulberry bark (`青檀皮`) fibers `[0..255]`
 *  - `B`: Low-frequency handmade paper cloudiness / thickness `[0..255]` (drives Subsurface Paper Glow!)
 *  - `A`: 255
 */
export function buildSeamlessXuanPaperTextureCanvas(size = 512) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Periodic hash on torus `[0, period)` so 512x512 tiles with ZERO seam!
  const hash2 = (ix, iy, p, seed) => {
    const x = ((ix % p) + p) % p;
    const y = ((iy % p) + p) % p;
    const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };

  const tileValueNoise = (u, v, period, seed) => {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = hash2(x0, y0, period, seed);
    const n10 = hash2(x0 + 1, y0, period, seed);
    const n01 = hash2(x0, y0 + 1, period, seed);
    const n11 = hash2(x0 + 1, y0 + 1, period, seed);
    return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
  };

  // Pre-rasterize 220 delicate wrapped mulberry fibers onto a Float32 buffer
  const fiberBuf = new Float32Array(size * size);
  for (let f = 0; f < 220; f++) {
    let fx = hash2(f, 3, 512, 9.1) * size;
    let fy = hash2(f, 11, 512, 4.7) * size;
    let ang = hash2(f, 19, 512, 2.3) * Math.PI * 2;
    const len = 18 + Math.floor(hash2(f, 29, 512, 7.7) * 34);
    const strength = 0.25 + 0.55 * hash2(f, 37, 512, 5.5);
    for (let s = 0; s < len; s++) {
      const ix = ((Math.round(fx) % size) + size) % size;
      const iy = ((Math.round(fy) % size) + size) % size;
      const taper = Math.sin((Math.PI * s) / len);
      fiberBuf[iy * size + ix] = Math.min(1.0, fiberBuf[iy * size + ix] + strength * taper);
      // Soft 1px neighbor spread
      const ixNext = (ix + 1) % size;
      fiberBuf[iy * size + ixNext] = Math.min(1.0, fiberBuf[iy * size + ixNext] + strength * taper * 0.45);
      ang += (hash2(f + s, s, 512, 13.3) - 0.5) * 0.26;
      fx += Math.cos(ang) * 0.95;
      fy += Math.sin(ang) * 0.95;
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pIdx = y * size + x;
      const di = pIdx * 4;

      // Cold-pressed fine deckle grain (high + mid frequencies + subtle horizontal bamboo screen laid lines `帘纹`)
      const nFine =
        tileValueNoise(u, v, 128, 1.1) * 0.46 +
        tileValueNoise(u, v, 64, 2.7) * 0.34 +
        tileValueNoise(u, v, 32, 4.3) * 0.20;
      const bambooScreenLines = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 96.0);
      const grain = clamp(nFine * 0.86 + bambooScreenLines * 0.14, 0, 1);

      // Handmade paper thickness cloudiness (drives warm subsurface lantern glow translucency)
      const cloud =
        tileValueNoise(u, v, 8, 6.1) * 0.55 +
        tileValueNoise(u, v, 16, 8.9) * 0.30 +
        tileValueNoise(u, v, 32, 11.4) * 0.15;

      const fiber = clamp(fiberBuf[pIdx] * 0.78 + tileValueNoise(u, v, 48, 15.2) * 0.22, 0, 1);

      d[di] = Math.round(grain * 255);
      d[di + 1] = Math.round(fiber * 255);
      d[di + 2] = Math.round(clamp(cloud, 0, 1) * 255);
      d[di + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Dynamic `3.07x` Giant Magnified River Stone-Arch & Willow Shadow Projector (`Z3` dynamic sub-layer):
 *  - Projects `ferryArchSilhouette` across the Cold River under the real-time 2D point light `(Lu, Lv)`;
 *  - Enhances the walkable upper stone-arch masonry back with deep load-bearing sumi ink + wet-paper capillary bleed rim!
 */
export class PilotArchShadowProjector {
  constructor(ferryArchSilhouette, width = 1344, height = 756) {
    this.width = width;
    this.height = height;
    this.silhouette = ferryArchSilhouette;
    this.canvas = createCanvas(width, height);
    this.ctx = this.canvas.getContext('2d');
    this.maskCanvas = this._buildRiverShadowReceiverMask(width, height);
    this.coreCanvas = createCanvas(width, height);
    this.coreCtx = this.coreCanvas.getContext('2d');
    this.clipCanvas = createCanvas(width, height);
    this.clipCtx = this.clipCanvas.getContext('2d');
    this.lastSig = '';
  }

  _buildRiverShadowReceiverMask(W, H) {
    const mask = createCanvas(W, H);
    const ctx = mask.getContext('2d');

    const vGrad = ctx.createLinearGradient(0, H * 0.38, 0, H * 0.94);
    vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
    vGrad.addColorStop(0.16, 'rgba(255, 255, 255, 0.96)');
    vGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0.98)');
    vGrad.addColorStop(0.88, 'rgba(255, 255, 255, 0.78)');
    vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.10)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(Math.floor(W * 0.20), Math.floor(H * 0.38), Math.ceil(W * 0.46), Math.ceil(H * 0.56));

    ctx.globalCompositeOperation = 'destination-out';
    const rGrad = ctx.createLinearGradient(W * 0.616, 0, W * 0.648, 0);
    rGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = rGrad;
    ctx.fillRect(Math.floor(W * 0.615), 0, Math.ceil(W * 0.385), H);

    const lGrad = ctx.createLinearGradient(W * 0.292, 0, W * 0.236, 0);
    lGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    lGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = lGrad;
    ctx.fillRect(0, 0, Math.ceil(W * 0.30), H);
    return mask;
  }

  update(ferryEval) {
    const sig = `${ferryEval.lanternHungOnPole ? 1 : 0}|${ferryEval.lanternLocalUv.u.toFixed(4)}:${ferryEval.lanternLocalUv.v.toFixed(4)}`;
    if (sig === this.lastSig) return false;
    this.lastSig = sig;

    const W = this.width;
    const H = this.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);

    if (!this.silhouette || !ferryEval.lanternHungOnPole) {
      return true;
    }

    const transform = computeAct4ArchShadowTransform(
      ferryEval.shadowStartLocalUv,
      ferryEval.shadowEndLocalUv,
      this.silhouette,
      SCROLL_CONFIG
    );

    renderProjectedPineShadow(ctx, this.silhouette, transform, {
      peakAlpha: 0.42,
      rainBleedPx: 2.5,
    });

    // Reinforce load-bearing stone-arch masonry back (`实墨拱背与水墨渗边质感`) strictly clipped inside the real arch contour!
    const drawable = this.silhouette.inkCanvas;
    if (drawable && transform && transform.matrix) {
      const [a, b, c, d, e, f] = transform.matrix;
      this.clipCtx.clearRect(0, 0, W, H);
      this.coreCtx.clearRect(0, 0, W, H);

      this.clipCtx.save();
      if ('filter' in this.clipCtx) this.clipCtx.filter = 'blur(2.4px)';
      this.clipCtx.transform(a, b, c, d, e, f);
      this.clipCtx.drawImage(drawable, 0, 0);
      this.clipCtx.restore();

      const xEast = ferryEval.shadowStartLocalUv.u * W;
      const xWest = Math.max(240, ferryEval.shadowEndLocalUv.u * W);
      const span = Math.max(12, xEast - xWest);
      const steps = Math.max(28, Math.round(span / 5));

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wx = xEast - t * span;
        const rimY = ferryEval.sampleBridgeYAtLocalU(wx / W) + 7.5;
        const g = this.coreCtx.createRadialGradient(wx, rimY, 2, wx, rimY + 4, 18);
        g.addColorStop(0, 'rgba(22, 26, 28, 0.56)');
        g.addColorStop(0.62, 'rgba(30, 34, 36, 0.34)');
        g.addColorStop(0.88, 'rgba(20, 24, 26, 0.24)'); // Capillary sumi water-line pooling rim (`积墨水线`)
        g.addColorStop(1, 'rgba(34, 38, 40, 0)');
        this.coreCtx.fillStyle = g;
        this.coreCtx.beginPath();
        this.coreCtx.arc(wx, rimY, 18, 0, Math.PI * 2);
        this.coreCtx.fill();
      }

      this.coreCtx.save();
      this.coreCtx.globalCompositeOperation = 'destination-in';
      this.coreCtx.drawImage(this.clipCanvas, 0, 0);
      this.coreCtx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.coreCanvas, 0, 0);
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(this.maskCanvas, 0, 0);
    ctx.restore();

    return true;
  }
}

/**
 * Load all raw Night Crossing assets & build the complete 6+1 Z-Depth Texture + Normal-Map Suite!
 */
export async function loadPilot25DAssets() {
  const [
    ferryBgImg,
    seam34Img,
    ferryOccluderImg,
    walk8LanternImg,
    walk8EmptyImg,
    fgBotanicalImg,
    travelerPartsImg,
  ] = await Promise.all([
    loadPilotImage('ch2_night_ferry_bg.jpg'),
    loadPilotImage('seam_3_4.jpg'),
    loadPilotImage('ch2_ferry_occluder.jpg'),
    loadPilotImage('traveler_walk8_lantern.jpg'),
    loadPilotImage('traveler_walk8_emptyhand.jpg'),
    loadPilotImage('./src/pilot25d/assets/pilot25d_fg_willow_reeds.jpg').catch(() => null),
    loadPilotImage('./src/pilot25d/assets/pilot25d_traveler_parts.png'),
  ]);

  // Extract East Bank miniature ruined stone arch & willow (full cutout + shadow-caster cutout)
  const extractArchSub = (maskArchDeckCaster) => {
    const x0 = 350;
    const y0 = 84;
    const w = 1236 - x0;
    const h = 702 - y0;
    const crop = createCanvas(w, h);
    const ctx = crop.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(ferryOccluderImg, x0, y0, w, h, 0, 0, w, h);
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
      inkColor: [36, 38, 38],
      rootSide: 'right',
    });
  };

  const ferryFullOccluder = extractArchSub(false);
  const ferryArchSilhouette = extractArchSub(true);

  // Build 1920x756 master stage & all 6+1 transparent Z-depth stage layers
  const masterStageCanvas = buildMasterStage1920Canvas(ferryBgImg, seam34Img);
  const flat2DBaseCanvas = buildFlat2DBaselineCanvas(masterStageCanvas, ferryFullOccluder.inkCanvas);
  const z0SkyFarCanvas = buildZ0FarSkyMountainCanvas();
  const z1MidMistyShoreCanvas = buildZ1MidMistyShoreCanvas();
  const { z2WaterMaskCanvas, z3StageBackCanvas, z5ForegroundOccluderCanvas } = buildZ2Z3Z5StageLayers(
    masterStageCanvas,
    ferryFullOccluder.inkCanvas,
    fgBotanicalImg
  );
  const z6NearBokehWillowCanvas = buildZ6NearLensBokehCanvas(fgBotanicalImg);

  // Generate 2D Heightfield Relief Normal Maps (`Sobel`) for Z3 and Z5
  const z3NormalCanvas = generateInkReliefNormalCanvas(z3StageBackCanvas, {
    strength: 2.85,
    fineStrength: 1.45,
    wetnessBoost: 0.62,
  });
  const z5NormalCanvas = generateInkReliefNormalCanvas(z5ForegroundOccluderCanvas, {
    strength: 3.05,
    fineStrength: 1.50,
    wetnessBoost: 0.52,
  });

  // Generate seamless 512x512 Cold-Pressed Raw Xuan Paper Fiber Texture
  const xuanPaperCanvas = buildSeamlessXuanPaperTextureCanvas(512);

  // Build 60 FPS Modular Hand-Painted Traveler Parts Canvas & Smooth Cylindrical Rim Normal Map
  const { partsCanvas: travelerPartsCanvas, partsNormalCanvas: travelerPartsNormalCanvas } =
    buildSmoothGarmentAtlasNormalCanvas(travelerPartsImg);

  return {
    ferryBgImg,
    seam34Img,
    ferryOccluderImg,
    walk8LanternImg,
    walk8EmptyImg,
    fgBotanicalImg,
    travelerPartsImg,
    travelerPartsCanvas,
    travelerPartsNormalCanvas,
    ferryFullOccluderCanvas: ferryFullOccluder.inkCanvas,
    ferryArchSilhouette,
    masterStageCanvas,
    flat2DBaseCanvas,
    z0SkyFarCanvas,
    z1MidMistyShoreCanvas,
    z2WaterMaskCanvas,
    z3StageBackCanvas,
    z3NormalCanvas,
    z5ForegroundOccluderCanvas,
    z5NormalCanvas,
    z6NearBokehWillowCanvas,
    xuanPaperCanvas,
    sealMenuCanvas: createCinnabarSealCanvas('影', false),
    sealGhostCanvas: createCinnabarSealCanvas('灯', true),
    sealStampedCanvas: createCinnabarSealCanvas('灯', false),
  };
}
