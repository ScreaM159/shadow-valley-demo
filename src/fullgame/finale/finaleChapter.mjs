/**
 * 《影谷长卷》终幕 · 岁终归卷 (`src/fullgame/finale/finaleChapter.mjs`)
 *
 * 博物馆级真宋画手卷展轴收官仪式（100% 真实《影谷四季全景手卷》原画 + 离屏宣和装裱缓存 60 FPS）：
 *  1. 真实宋代装裱手卷展轴：深檀木暗案之上，淡米青宋锦包首隔水、极淡宣纸内衬与左右紫檀青玉轴杆缓缓横展，
 *     完整呈现 `assets/ink/finale_four_seasons_scroll.jpg`（1344×756 全幅无裁切），上方绫边以雅致小宋楷题眉四卷；
 *  2. 四季足迹柔和松烟暖金朱砂回放：读取 `ctx.trailsBySeason`（缺省以贴合原画孤亭山道/荷塘流萤/秋溪乌篷水阁/雪巅孤灯的曲线补全），
 *     以提按有致、带柔和暖金光晕与轻盈墨点节点的狼毫笔触一路绘至右侧冬夜雪巅孤灯，泛起温暖灯晕；
 *  3. 卷尾宣纸留白处缓缓落下精致朱红阴文/阳文合璧篆印【影谷长卷 · 岁终】，配微尘流萤轻盈氛围、
 *     底部 5 枚紧凑充实古画鉴赏签（点击亮起朱砂金边并在长卷对应季节区间泛起暖金聚焦光晕）及「重游任意一卷」「再展全卷」。
 */

export const CHAPTER_META = {
  id: 'finale',
  title: '终幕 · 岁终归卷',
  subtitle: '出画展轴 · 四季墨迹归卷',
  homage: '清 · 八大山人留白与宋画手卷',
  levels: [
    { id: 'end', name: '岁终归卷', hint: '展开四季真宋画长卷，重温一路踏影寻灯步履' },
  ],
};

// Exact normalized coordinates of the solitary red lantern on the Winter snow peak in `finale_four_seasons_scroll.jpg` (pixel 1263, 248 of 1344×756)
export const SNOW_PEAK_LANTERN_UV = Object.freeze({ u: 0.9397, v: 0.3280 });

const TOP_BROCADE_HEADERS = Object.freeze([
  Object.freeze({ season: 'spring', slipId: 'guoxi', uCenter: 0.125, text: '卷一·早春雨松' }),
  Object.freeze({ season: 'summer', slipId: 'wangximeng', uCenter: 0.375, text: '卷二·夏夜青绿' }),
  Object.freeze({ season: 'autumn', slipId: 'mayuan', uCenter: 0.625, text: '卷三·早秋寒江' }),
  Object.freeze({ season: 'winter', slipId: 'fankuan', uCenter: 0.875, text: '卷四·冬夜寒林' }),
]);

export const PAINTING_APPRECIATION_SLIPS = Object.freeze([
  Object.freeze({
    id: 'guoxi',
    season: 'spring',
    focusRange: Object.freeze([0.0, 0.25, 0.125, 0.48]),
    seasonLabel: '卷一 · 早春',
    title: '郭熙《早春图》',
    poeticLine: '画意：云烟吞吐寒山之骨，春雨初润岩松孤亭，可行可望更可游可居。',
    shadowCritique: '影艺：拨动云隙日轮借崖上奇松真影搭涧，以山光晴雨写北宋山水高远之气。',
  }),
  Object.freeze({
    id: 'wangximeng',
    season: 'summer',
    focusRange: Object.freeze([0.25, 0.50, 0.372, 0.64]),
    seasonLabel: '卷二 · 夏夜',
    title: '王希孟《千里江山图》',
    poeticLine: '画意：石青石绿叠映夜荷碧水，流萤星点穿柳拂波，设色清丽而幽思绵邈。',
    shadowCritique: '影艺：提灯逼近残石化咫尺短影为跨水长虹，融近大远小透视妙理于青绿夜游。',
  }),
  Object.freeze({
    id: 'mayuan',
    season: 'autumn',
    focusRange: Object.freeze([0.50, 0.75, 0.635, 0.66]),
    seasonLabel: '卷三 · 早秋',
    title: '马远《寒江独钓》',
    poeticLine: '画意：计白当黑留一溪秋水烟波，丹枫乌篷与白墙水阁偏安一隅而天地空阔。',
    shadowCritique: '影艺：推开水阁花窗引斜阳投枫影入水，令一叶扁舟循贴水墨影徐渡清秋。',
  }),
  Object.freeze({
    id: 'fankuan',
    season: 'winter',
    focusRange: Object.freeze([0.75, 1.0, 0.885, 0.44]),
    seasonLabel: '卷四 · 冬夜',
    title: '范宽《雪景寒林》',
    poeticLine: '画意：巨峰积雪如铁铸碑立，寒林劲骨傲对朔雪长风，雪巅一豆孤灯暗蓄暖意。',
    shadowCritique: '影艺：第一人称举灯探壑、转屏定火、三屏合璧苍松巨影，亲踏墨桥归灯雪巅。',
  }),
  Object.freeze({
    id: 'badashanren',
    season: 'colophon',
    focusRange: Object.freeze([0.0, 1.0, 0.52, 0.52]),
    seasonLabel: '终幕 · 归卷',
    title: '八大山人留白手卷',
    poeticLine: '画意：墨点无多而意蕴无穷，跋尾留白处尽容四时风雪与画中行者万里清怀。',
    shadowCritique: '影艺：收四季步履为一脉松烟暖金朱砂，展轴落印，令光影与宋人笔墨同归澄明。',
  }),
]);

/**
 * Classic trajectories calibrated directly to the landmarks on `assets/ink/finale_four_seasons_scroll.jpg`:
 *  - Spring (`u: 0.068..0.238`): Early-spring cliff pavilion -> pine ridge -> waterfall cascade -> mossy boulder shore
 *  - Summer (`u: 0.272..0.488`): Blue-green bank -> emerald lotus pads & fireflies -> moonlit pond -> twin-pine islet
 *  - Autumn (`u: 0.526..0.742`): Maple river bend -> golden reeds -> solitary Wupeng boat -> lit white-walled water pavilion -> snowy pass
 *  - Winter (`u: 0.778..0.9397`): Frozen stream & cold woods -> snow gorge -> Fan Kuan cliff ledges -> Snow-Peak Solitary Red Lantern (0.9397, 0.3280)
 */
const CLASSIC_PAINTING_WAYPOINTS = Object.freeze({
  spring: Object.freeze([
    [0.080, 0.418],
    [0.112, 0.486],
    [0.142, 0.566],
    [0.172, 0.642],
    [0.206, 0.692],
    [0.242, 0.732],
  ]),
  summer: Object.freeze([
    [0.278, 0.764],
    [0.322, 0.798],
    [0.368, 0.808],
    [0.416, 0.792],
    [0.458, 0.766],
    [0.496, 0.754],
  ]),
  autumn: Object.freeze([
    [0.534, 0.760],
    [0.572, 0.790],
    [0.608, 0.812],
    [0.654, 0.792],
    [0.698, 0.762],
    [0.742, 0.728],
  ]),
  winter: Object.freeze([
    [0.780, 0.694],
    [0.822, 0.626],
    [0.858, 0.538],
    [0.890, 0.448],
    [0.916, 0.376],
    [SNOW_PEAK_LANTERN_UV.u, SNOW_PEAK_LANTERN_UV.v],
  ]),
});

const scrollArtworkCache = new Map();

function loadScrollArtworkCached(url) {
  if (scrollArtworkCache.has(url)) {
    return scrollArtworkCache.get(url);
  }
  const promise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Image onload already completed with valid naturalWidth/naturalHeight
      }
      resolve(img);
    };
    img.onerror = () => {
      scrollArtworkCache.delete(url);
      reject(new Error(`Failed to load Song scroll artwork: ${url}`));
    };
    img.src = url;
  });
  scrollArtworkCache.set(url, promise);
  return promise;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function seeded(n) {
  const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return x - Math.floor(x);
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function extractRawXY(pt) {
  if (!pt) return null;
  if (Array.isArray(pt) && pt.length >= 2) {
    return [Number(pt[0]), Number(pt[1])];
  }
  if (typeof pt === 'object') {
    const rx = pt.nx ?? pt.u ?? pt.x ?? pt.worldX;
    const ry = pt.ny ?? pt.v ?? pt.y ?? pt.z ?? pt.worldZ;
    if (Number.isFinite(rx) && Number.isFinite(ry)) {
      return [Number(rx), Number(ry)];
    }
  }
  return null;
}

/**
 * Normalize player trails across all 4 seasons (`spring`, `summer`, `autumn`, `winter`)
 * into smooth painting-core UV coordinates (`u in [0.068..0.9397], v in [0.24..0.84]`),
 * adhering naturally to the Song landscape landforms and ending precisely on the
 * Winter snow-peak solitary red lantern `(0.9397, 0.3280)`.
 */
export function buildUnifiedFourSeasonTrail(trailsBySeason = {}) {
  const seasons = ['spring', 'summer', 'autumn', 'winter'];
  const seasonSources = {};
  const controlPts = [];

  seasons.forEach((season) => {
    const classicPts = CLASSIC_PAINTING_WAYPOINTS[season];
    const rawList = Array.isArray(trailsBySeason?.[season]) ? trailsBySeason[season] : [];
    const valid = rawList
      .map(extractRawXY)
      .filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));

    if (valid.length >= 3) {
      seasonSources[season] = 'player';
      const alreadyUnit = valid.every(
        ([x, y]) => x >= -0.08 && x <= 1.08 && y >= -0.08 && y <= 1.08
      );
      let normSamples;
      if (alreadyUnit) {
        normSamples = valid.map(([x, y]) => [clamp(x, 0.02, 0.98), clamp(y, 0.18, 0.82)]);
      } else {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const [x, y] of valid) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const spanX = Math.max(0.001, maxX - minX);
        const spanY = Math.max(0.001, maxY - minY);
        normSamples = valid.map(([x, y]) => [
          0.04 + ((x - minX) / spanX) * 0.92,
          0.22 + ((y - minY) / spanY) * 0.56,
        ]);
      }

      normSamples.sort((a, b) => a[0] - b[0]);
      const count = classicPts.length;
      for (let i = 0; i < count; i++) {
        const [cu, cv] = classicPts[i];
        const targetLocalX = count > 1 ? i / (count - 1) : 0.5;
        let sumY = 0;
        let sumW = 0;
        for (const [px, py] of normSamples) {
          const w = Math.exp(-Math.pow((px - targetLocalX) / 0.20, 2));
          sumY += py * w;
          sumW += w;
        }
        const playerV = sumW > 1e-5 ? sumY / sumW : 0.5;
        // Blend player's real vertical footstep variation onto the painting's landform path,
        // tapering cleanly into the exact snow-peak red lantern at the end of Winter!
        let anchorWeight = 1.0;
        if (season === 'winter' && i === count - 1) {
          anchorWeight = 0.0;
        } else if (season === 'winter' && i === count - 2) {
          anchorWeight = 0.32;
        }
        const offsetV = (playerV - 0.5) * 0.16 * anchorWeight;
        const finalV =
          season === 'winter' && i === count - 1
            ? SNOW_PEAK_LANTERN_UV.v
            : clamp(cv + offsetV, 0.24, 0.84);

        controlPts.push({
          u: cu,
          v: finalV,
          season,
          isMilestone: i === 0 || i === 3 || i === count - 1,
        });
      }
    } else {
      seasonSources[season] = 'classic_fallback';
      for (let i = 0; i < classicPts.length; i++) {
        const [cu, cv] = classicPts[i];
        controlPts.push({
          u: cu,
          v: cv,
          season,
          isMilestone: i === 0 || i === 3 || i === classicPts.length - 1,
        });
      }
    }
  });

  // Catmull-Rom subdivide into a silky ~230-point calligraphic brushstroke spline
  const dense = [];
  const subSteps = 10;
  for (let i = 0; i < controlPts.length - 1; i++) {
    const p0 = controlPts[Math.max(0, i - 1)];
    const p1 = controlPts[i];
    const p2 = controlPts[i + 1];
    const p3 = controlPts[Math.min(controlPts.length - 1, i + 2)];
    for (let s = 0; s < subSteps; s++) {
      const t = s / subSteps;
      const t2 = t * t;
      const t3 = t2 * t;
      const u =
        0.5 *
        (2 * p1.u +
          (-p0.u + p2.u) * t +
          (2 * p0.u - 5 * p1.u + 4 * p2.u - p3.u) * t2 +
          (-p0.u + 3 * p1.u - 3 * p2.u + p3.u) * t3);
      const v =
        0.5 *
        (2 * p1.v +
          (-p0.v + p2.v) * t +
          (2 * p0.v - 5 * p1.v + 4 * p2.v - p3.v) * t2 +
          (-p0.v + 3 * p1.v - 3 * p2.v + p3.v) * t3);
      // Gentle calligraphic brush pressure breathing (`提按呼吸`)
      const pressure = 0.78 + 0.34 * Math.sin((i + t) * 1.65);
      dense.push({
        u: clamp(u, 0.04, 0.96),
        v: clamp(v, 0.22, 0.86),
        season: p1.season,
        pressure,
        isMilestone: s === 0 && p1.isMilestone,
      });
    }
  }
  const last = controlPts[controlPts.length - 1];
  dense.push({
    u: last.u,
    v: last.v,
    season: last.season,
    pressure: 1.0,
    isMilestone: true,
    isTerminalLantern: true,
  });

  return { points: dense, seasonSources };
}

function createAmbientMotes() {
  const motes = [];
  for (let i = 0; i < 26; i++) {
    const kind = i < 10 ? 'firefly' : i < 19 ? 'dust' : 'snow';
    let baseU;
    let baseV;
    if (kind === 'firefly') {
      // Hover delicately over Summer's emerald lotus pond
      baseU = 0.275 + seeded(i * 3.1) * 0.205;
      baseV = 0.64 + seeded(i * 7.3) * 0.22;
    } else if (kind === 'snow') {
      // Drift softly over Winter's snow peak & cold woods
      baseU = 0.76 + seeded(i * 5.7) * 0.21;
      baseV = 0.18 + seeded(i * 9.1) * 0.50;
    } else {
      // Warm museum dust motes across the whole Song painting
      baseU = 0.06 + seeded(i * 4.3) * 0.88;
      baseV = 0.18 + seeded(i * 6.9) * 0.64;
    }
    motes.push({
      kind,
      baseU,
      baseV,
      ampU: 0.004 + seeded(i * 11.3) * 0.008,
      ampV: 0.008 + seeded(i * 13.7) * 0.014,
      speed: 0.45 + seeded(i * 17.1) * 0.65,
      phase: seeded(i * 19.9) * Math.PI * 2,
      radius: kind === 'firefly' ? 1.5 + seeded(i * 2.3) * 0.9 : 0.9 + seeded(i * 2.9) * 0.8,
    });
  }
  return motes;
}

/**
 * Compute proportional Song handscroll layout inside `(cssW, cssH)` while preserving
 * 100% of `finale_four_seasons_scroll.jpg`'s exact `1344:756` aspect ratio with zero cropping.
 */
function computeHandscrollLayout(cssW, cssH, imgNaturalW = 1344, imgNaturalH = 756) {
  const aspect = imgNaturalW / Math.max(1, imgNaturalH);
  const uiScale = clamp(Math.min(cssH / 520, cssW / 1220), 0.48, 1.12);

  const topBrocadeH = Math.max(18, Math.round(27 * uiScale));
  const botBrocadeH = Math.max(10, Math.round(16 * uiScale));
  const matPad = Math.max(3, Math.round(5 * uiScale));
  const leftBrocadeW = Math.max(16, Math.round(26 * uiScale));
  const colophonW = Math.max(58, Math.round(104 * uiScale));
  const rightBrocadeW = Math.max(14, Math.round(20 * uiScale));
  const finialPadY = Math.max(12, Math.round(19 * uiScale));
  const rollerPadX = Math.max(18, Math.round(26 * uiScale));

  const maxCoreH = Math.max(
    96,
    cssH - topBrocadeH - botBrocadeH - matPad * 2 - finialPadY * 2
  );
  const maxCoreW = Math.max(
    180,
    cssW - leftBrocadeW - colophonW - rightBrocadeW - matPad * 2 - rollerPadX * 2
  );

  const coreW = Math.floor(Math.min(maxCoreW, maxCoreH * aspect));
  const coreH = Math.floor(coreW / aspect);

  const sw = leftBrocadeW + matPad + coreW + matPad + colophonW + rightBrocadeW;
  const sh = topBrocadeH + matPad + coreH + matPad + botBrocadeH;
  const scrollX = Math.round((cssW - sw) * 0.5);
  const scrollY = Math.round((cssH - sh) * 0.5);

  const coreLocalX = leftBrocadeW + matPad;
  const coreLocalY = topBrocadeH + matPad;
  const colophonLocalX = coreLocalX + coreW + matPad;
  const colophonLocalY = coreLocalY;
  const colophonH = coreH;

  return {
    uiScale,
    sw,
    sh,
    scrollX,
    scrollY,
    topBrocadeH,
    botBrocadeH,
    matPad,
    leftBrocadeW,
    rightBrocadeW,
    coreLocalX,
    coreLocalY,
    coreW,
    coreH,
    colophonLocalX,
    colophonLocalY,
    colophonW,
    colophonH,
  };
}

/**
 * Build the museum-grade Song-dynasty mounted handscroll (`宣和装手卷`) once into a high-DPI offscreen canvas:
 *  - Pale celadon-beige Song silk brocade (`淡米青锦绫包首与上下隔水`) with subtle woven lozenge pattern;
 *  - 4 small Song-Kai section headers along the top brocade border (0% occlusion of painting artwork);
 *  - Pale Xuan-paper inner lining (`极淡宣纸内衬与压边暗影`);
 *  - 100% authentic, uncropped `finale_four_seasons_scroll.jpg` painting core;
 *  - Aged Xuan-paper colophon blank space (`卷尾宣纸跋尾留白`) ready for the dynamic vermilion seal stamp.
 */
function buildMountedSongScrollCache(layout, scrollImg, dpr) {
  const {
    uiScale,
    sw,
    sh,
    topBrocadeH,
    botBrocadeH,
    matPad,
    coreLocalX,
    coreLocalY,
    coreW,
    coreH,
    colophonLocalX,
    colophonLocalY,
    colophonW,
    colophonH,
  } = layout;

  // Match native 1344px resolution of the Song artwork so zero fine ink detail is lost
  const nativeRatio = (scrollImg?.naturalWidth || 1344) / Math.max(240, coreW);
  const backingScale = clamp(Math.max(dpr, nativeRatio), 1, 2.0);

  const off = document.createElement('canvas');
  off.width = Math.round(sw * backingScale);
  off.height = Math.round(sh * backingScale);
  const g = off.getContext('2d');
  g.setTransform(backingScale, 0, 0, backingScale, 0, 0);

  // 1. Pale Celadon-Beige Song Silk Brocade Mounting (`淡米青宋锦包首绫边`)
  const silkGrad = g.createLinearGradient(0, 0, sw, sh);
  silkGrad.addColorStop(0.0, '#c8c4b0');
  silkGrad.addColorStop(0.32, '#d4cfbc');
  silkGrad.addColorStop(0.68, '#cbc7b4');
  silkGrad.addColorStop(1.0, '#bfbba8');
  g.fillStyle = silkGrad;
  g.fillRect(0, 0, sw, sh);

  // Subtle woven Song brocade diamond-fret silk threads (`暗花菱格纹`)
  g.save();
  g.strokeStyle = 'rgba(92, 86, 68, 0.075)';
  g.lineWidth = 0.7;
  const step = 12;
  for (let x = -sh; x < sw + sh; x += step) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + sh, sh);
    g.stroke();
    g.beginPath();
    g.moveTo(x + sh, 0);
    g.lineTo(x, sh);
    g.stroke();
  }
  g.restore();

  // Top & bottom outer silk cord trim
  g.strokeStyle = 'rgba(74, 62, 46, 0.36)';
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, sw - 1, sh - 1);
  g.strokeStyle = 'rgba(156, 74, 48, 0.24)';
  g.lineWidth = 0.75;
  g.strokeRect(
    coreLocalX - matPad - 1.5,
    topBrocadeH - 1,
    coreW + matPad * 2 + colophonW + 3,
    sh - topBrocadeH - botBrocadeH + 2
  );

  // 2. Pale Xuan-Paper Inner Lining (`极淡宣纸内衬`) around the painting core
  g.fillStyle = '#efe7d6';
  g.fillRect(
    coreLocalX - matPad,
    coreLocalY - matPad,
    coreW + matPad * 2,
    coreH + matPad * 2
  );

  // 3. Aged Xuan-Paper Colophon Blank Tail (`卷尾宣纸跋尾留白`)
  const coloGrad = g.createLinearGradient(colophonLocalX, 0, colophonLocalX + colophonW, 0);
  coloGrad.addColorStop(0.0, '#e6ddc8');
  coloGrad.addColorStop(0.55, '#ebe2ce');
  coloGrad.addColorStop(1.0, '#e1d6bf');
  g.fillStyle = coloGrad;
  g.fillRect(
    colophonLocalX,
    coreLocalY - matPad,
    colophonW,
    coreH + matPad * 2
  );

  // Subtle bamboo-screen laid lines & mulberry paper fibers on the colophon Xuan paper
  g.save();
  g.strokeStyle = 'rgba(104, 86, 60, 0.045)';
  g.lineWidth = 0.7;
  for (let yy = coreLocalY; yy < coreLocalY + coreH; yy += 6) {
    g.beginPath();
    g.moveTo(colophonLocalX + 2, yy);
    g.lineTo(colophonLocalX + colophonW - 2, yy);
    g.stroke();
  }
  for (let i = 0; i < 28; i++) {
    const fx = colophonLocalX + 5 + seeded(i * 5.1) * (colophonW - 10);
    const fy = colophonLocalY + 6 + seeded(i * 8.7) * (colophonH - 12);
    const ang = seeded(i * 12.3) * Math.PI * 2;
    g.strokeStyle = 'rgba(92, 74, 52, 0.07)';
    g.beginPath();
    g.moveTo(fx, fy);
    g.lineTo(fx + Math.cos(ang) * 9, fy + Math.sin(ang) * 6);
    g.stroke();
  }
  // Vertical silk seam thread (`隔水牙线`) between painting core mat and colophon tail
  g.fillStyle = '#c9c4b0';
  g.fillRect(colophonLocalX - 1.5, coreLocalY - matPad, 2.2, coreH + matPad * 2);
  g.strokeStyle = 'rgba(118, 86, 60, 0.34)';
  g.lineWidth = 0.75;
  g.beginPath();
  g.moveTo(colophonLocalX - 1.5, coreLocalY - matPad);
  g.lineTo(colophonLocalX - 1.5, coreLocalY + coreH + matPad);
  g.moveTo(colophonLocalX + colophonW, coreLocalY - matPad);
  g.lineTo(colophonLocalX + colophonW, coreLocalY + coreH + matPad);
  g.stroke();

  // Whisper-faint vertical colophon inscription on far-right of colophon blank space (leaving center-left clean for the Vermilion Seal)
  const colophonFontPx = Math.max(9, Math.round(11.5 * uiScale));
  g.fillStyle = 'rgba(66, 54, 42, 0.48)';
  g.font = `${colophonFontPx}px "STKaiti", "KaiTi", "Kaiti SC", "Noto Serif SC", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const inscription = ['四', '时', '踏', '影', '·', '岁', '终', '归', '卷'];
  const insX = colophonLocalX + colophonW * 0.80;
  const insStartY = colophonLocalY + colophonH * 0.24;
  const insStepY = (colophonH * 0.52) / inscription.length;
  for (let i = 0; i < inscription.length; i++) {
    g.fillText(inscription[i], insX, insStartY + i * insStepY);
  }
  g.restore();

  // 4. 100% Real Uncropped Song Panoramic Painting Core (`assets/ink/finale_four_seasons_scroll.jpg`)
  if (scrollImg && scrollImg.naturalWidth > 0) {
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(
      scrollImg,
      0,
      0,
      scrollImg.naturalWidth,
      scrollImg.naturalHeight,
      coreLocalX,
      coreLocalY,
      coreW,
      coreH
    );

    // Delicate museum inner mounting shadow around the painting core edge
    g.strokeStyle = 'rgba(46, 36, 24, 0.26)';
    g.lineWidth = 1;
    g.strokeRect(coreLocalX + 0.5, coreLocalY + 0.5, coreW - 1, coreH - 1);
    g.restore();
  }

  // 5. Four Small Song-Kai Section Headers on Top Silk Brocade (`画卷上方绫边四段雅致宋楷题眉，零遮挡画芯！`)
  g.save();
  const headerFontPx = Math.max(9.5, Math.round(12 * uiScale));
  g.font = `${headerFontPx}px "STKaiti", "KaiTi", "Kaiti SC", "FangSong", "Noto Serif SC", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const headerY = topBrocadeH * 0.52;

  // Tiny subtle brocade tick marks at the 3 quarter dividers (strictly on the silk brocade border!)
  g.strokeStyle = 'rgba(92, 78, 60, 0.26)';
  g.lineWidth = 0.8;
  for (const divU of [0.25, 0.50, 0.75]) {
    const dx = coreLocalX + coreW * divU;
    g.beginPath();
    g.moveTo(dx, 5);
    g.lineTo(dx, topBrocadeH - 5);
    g.stroke();
  }

  for (const item of TOP_BROCADE_HEADERS) {
    const hx = coreLocalX + coreW * item.uCenter;
    g.fillStyle = 'rgba(48, 40, 32, 0.80)';
    g.fillText(item.text, hx, headerY);

    // Delicate cinnabar silk-pin dot beside each header
    const halfTextW = g.measureText(item.text).width * 0.5;
    g.fillStyle = 'rgba(174, 54, 34, 0.58)';
    g.beginPath();
    g.arc(hx - halfTextW - 6, headerY, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  return { canvas: off, backingScale };
}

export function createChapter(ctx = {}) {
  const container = ctx.container;
  if (!container) {
    throw new Error('finaleChapter.createChapter requires ctx.container');
  }

  const assetBase = String(ctx.assetBase || '/assets').replace(/\/+$/, '');
  const scrollImageUrl = `${assetBase}/ink/finale_four_seasons_scroll.jpg`;

  let qualityMode = ctx.quality === 'fine' ? 'fine' : 'smooth';
  let mounted = false;
  let disposed = false;
  let rafId = 0;

  let rootEl = null;
  let styleEl = null;
  let canvas = null;
  let ctx2d = null;
  let scrollImg = null;
  let scrollImageLoaded = false;
  let scrollCacheEntry = null;
  let scrollLayout = null;
  let resizeObserver = null;
  let seasonStripEl = null;

  let trailData = buildUnifiedFourSeasonTrail(ctx.trailsBySeason);
  const ambientMotes = createAmbientMotes();
  const openedSlips = new Set();
  let activeSlipId = null;
  let lastJumpedSeason = null;
  let chapterCompletedFired = false;

  // Ceremony timeline:
  //   0.00s .. 2.05s: Song handscroll smoothly unrolls outward (`unrollProgress` 0..1)
  //   1.80s .. 5.05s: Slender wolf-hair brush paints luminous pine-soot golden-cinnabar trail to snow-peak lantern (`brushProgress` 0..1)
  //   4.80s .. 5.45s: Snow-peak solitary red lantern blooms with a warm golden ripple halo
  //   5.15s .. 6.00s: Exquisite Yinwen/Yangwen vermilion seal 【影谷长卷 · 岁终】 stamps onto colophon blank space (`sealProgress` 0..1)
  const TOTAL_CEREMONY_SEC = 6.0;
  let animSec = 0;
  let ambientClockSec = 0;
  let lastNow = 0;
  let currentFps = 60;
  let fpsAccum = 0;
  let fpsFrames = 0;
  const recentFrameMs = [];

  function prefersReducedMotion() {
    return Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function getDpr() {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    return qualityMode === 'fine' ? Math.min(2.0, Math.max(1.25, raw)) : Math.min(1.5, Math.max(1.0, raw));
  }

  function syncSlipCardsDOM() {
    if (!rootEl) return;
    rootEl.querySelectorAll('.sv-art-slip').forEach((btn) => {
      const id = btn.getAttribute('data-slip-id');
      const isSelected = id === activeSlipId;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });
  }

  function buildDOM() {
    styleEl = document.createElement('style');
    styleEl.textContent = `
      .sv-finale-root {
        position: relative; width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden;
        background:
          radial-gradient(ellipse 80% 62% at 50% 44%, #261b14 0%, #16100c 64%, #0b0806 100%);
        color: #efe5d4; font-family: "STKaiti", "KaiTi", "Kaiti SC", "Noto Serif SC", "Songti SC", serif;
        display: flex; flex-direction: column; justify-content: space-between;
        padding: 8px 18px 10px; gap: 6px; box-sizing: border-box; user-select: none;
      }
      .sv-finale-top {
        flex: 0 0 auto;
        display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      }
      .sv-finale-title-wrap {
        border-left: 3px solid #c23b26; padding-left: 11px;
      }
      .sv-finale-title {
        font-size: 19px; letter-spacing: 3px; color: #f7efe0; font-weight: 600; line-height: 1.15;
      }
      .sv-finale-sub {
        font-size: 12px; color: #c4b39a; letter-spacing: 1.4px; margin-top: 2px;
      }
      .sv-finale-toolbar {
        display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
      }
      .sv-finale-btn {
        appearance: none; border: 1px solid rgba(212, 184, 142, 0.36);
        background: rgba(36, 27, 21, 0.88); color: #f2e7d5;
        font-family: inherit; font-size: 13px; letter-spacing: 1px;
        padding: 5px 12px; border-radius: 3px; cursor: pointer;
        transition: background 0.16s ease, border-color 0.16s ease;
      }
      .sv-finale-btn:hover {
        background: rgba(78, 42, 30, 0.90); border-color: #e2a46f;
      }
      .sv-finale-btn:focus-visible,
      .sv-finale-season-pill:focus-visible,
      .sv-art-slip:focus-visible {
        outline: 2px solid #e2ad64; outline-offset: 1px;
      }
      .sv-finale-btn.primary {
        background: linear-gradient(135deg, #b53420 0%, #8f2516 100%);
        border-color: #ebaa82; color: #fff8ee;
        box-shadow: 0 2px 8px rgba(176, 46, 28, 0.32);
      }
      .sv-finale-btn.primary:hover {
        background: linear-gradient(135deg, #c93d27 0%, #a32c1b 100%);
      }
      .sv-finale-season-strip {
        display: inline-flex; gap: 4px; align-items: center;
        padding: 2px 5px; border-radius: 4px;
        background: rgba(22, 16, 13, 0.82); border: 1px solid rgba(196, 170, 134, 0.25);
      }
      .sv-finale-season-pill {
        appearance: none; border: 1px solid rgba(198, 172, 136, 0.28);
        background: rgba(48, 37, 29, 0.82); color: #eadcc6;
        font-family: inherit; font-size: 12px; padding: 3px 9px; border-radius: 3px; cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      }
      .sv-finale-season-pill:hover {
        background: rgba(156, 48, 32, 0.88); border-color: #f0b28c; color: #fff;
      }
      .sv-finale-stage {
        position: relative; flex: 1 1 auto; min-height: 220px;
        display: flex; align-items: center; justify-content: center;
      }
      .sv-finale-canvas {
        width: 100%; height: 100%; display: block; border-radius: 4px;
      }
      .sv-finale-slips-section {
        flex: 0 0 auto;
        display: grid; grid-template-columns: repeat(5, minmax(146px, 1fr)); gap: 9px;
        align-items: stretch;
      }
      @media (max-width: 960px) {
        .sv-finale-slips-section { grid-template-columns: repeat(2, minmax(146px, 1fr)); }
      }
      .sv-art-slip {
        appearance: none; text-align: left; font-family: inherit;
        background: linear-gradient(180deg, #ede2cc 0%, #e0d1b4 100%);
        color: #2b231b; border: 1px solid #b5a07d; border-top: 3px solid #963222;
        border-radius: 3px; box-shadow: 0 4px 12px rgba(0,0,0,0.38);
        padding: 7px 10px 8px; cursor: pointer; display: flex; flex-direction: column;
        transition: transform 0.16s ease, box-shadow 0.18s ease, border-color 0.18s ease, background 0.18s ease;
      }
      .sv-art-slip:hover {
        transform: translateY(-2px);
        border-color: #d89f54;
      }
      .sv-art-slip.selected {
        background: linear-gradient(180deg, #faf1e2 0%, #f0e1c3 100%);
        border: 1.5px solid #dfa148; border-top: 3.5px solid #cc3722;
        box-shadow: 0 0 0 1px rgba(226, 166, 76, 0.44), 0 6px 20px rgba(204, 55, 34, 0.34);
        transform: translateY(-2px);
      }
      .sv-art-slip-head {
        display: flex; align-items: center; gap: 7px;
        font-size: 13.5px; font-weight: 600; color: #241b14;
        padding-bottom: 4px; border-bottom: 1px dashed rgba(132, 106, 74, 0.36);
      }
      .sv-art-slip-marker {
        display: inline-flex; align-items: center; justify-content: center;
        width: 18px; height: 18px; flex-shrink: 0; border-radius: 2px;
        background: #9e3120; color: #fff6ea; font-size: 10.5px; font-weight: 700;
        transition: transform 0.2s ease, background 0.2s ease;
      }
      .sv-art-slip.selected .sv-art-slip-marker {
        background: #cc3722; transform: rotate(45deg);
      }
      .sv-art-slip-tag {
        display: block; font-size: 10.5px; color: #75593e; font-weight: 400;
      }
      .sv-art-slip-body {
        margin-top: 4px; font-size: 11.5px; line-height: 1.42; color: #382c20;
      }
      .sv-art-slip-body p { margin: 2px 0 0; }
    `;

    rootEl = document.createElement('div');
    rootEl.className = 'sv-finale-root';
    rootEl.appendChild(styleEl);

    // Top bar: Title + Replay / Jump Season controls (sits cleanly inside #chapter-stage below appShell's 38px topbar)
    const topBar = document.createElement('div');
    topBar.className = 'sv-finale-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'sv-finale-title-wrap';
    titleWrap.innerHTML = `
      <div class="sv-finale-title">${CHAPTER_META.title}</div>
      <div class="sv-finale-sub">${CHAPTER_META.subtitle} · ${CHAPTER_META.homage}</div>
    `;

    const toolbar = document.createElement('div');
    toolbar.className = 'sv-finale-toolbar';

    const btnJumpToggle = document.createElement('button');
    btnJumpToggle.type = 'button';
    btnJumpToggle.className = 'sv-finale-btn';
    btnJumpToggle.id = 'btnJumpAnySeason';
    btnJumpToggle.textContent = '重游任意一卷';

    seasonStripEl = document.createElement('div');
    seasonStripEl.className = 'sv-finale-season-strip';
    seasonStripEl.setAttribute('aria-label', '选择重游章节');
    const seasonDefs = [
      ['spring', '卷一·早春'],
      ['summer', '卷二·夏夜'],
      ['autumn', '卷三·早秋'],
      ['winter', '卷四·冬夜'],
    ];
    for (const [sId, sLabel] of seasonDefs) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'sv-finale-season-pill';
      pill.dataset.season = sId;
      pill.textContent = sLabel;
      pill.addEventListener('click', () => {
        lastJumpedSeason = sId;
        ctx.onStatusText?.(`重展 ${sLabel}`);
        ctx.onJumpSeason?.(sId);
      });
      seasonStripEl.appendChild(pill);
    }

    btnJumpToggle.addEventListener('click', () => {
      const firstPill = seasonStripEl.querySelector('button');
      firstPill?.focus();
    });

    const btnReplay = document.createElement('button');
    btnReplay.type = 'button';
    btnReplay.className = 'sv-finale-btn primary';
    btnReplay.id = 'btnReunrollScroll';
    btnReplay.textContent = '再展全卷';
    btnReplay.addEventListener('click', () => restartCeremony());

    toolbar.append(btnJumpToggle, seasonStripEl, btnReplay);
    topBar.append(titleWrap, toolbar);
    rootEl.appendChild(topBar);

    // Center Canvas2D Song Handscroll Stage
    const stage = document.createElement('div');
    stage.className = 'sv-finale-stage';
    canvas = document.createElement('canvas');
    canvas.className = 'sv-finale-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      '影谷四季全景宋画手卷展轴、四季松烟暖金朱砂足迹回放与岁终篆印'
    );
    stage.appendChild(canvas);
    rootEl.appendChild(stage);

    // Bottom 5 Classical Painting Appreciation Slips
    const slipsSection = document.createElement('section');
    slipsSection.className = 'sv-finale-slips-section';
    slipsSection.setAttribute('aria-label', '五枚古画鉴赏签');

    PAINTING_APPRECIATION_SLIPS.forEach((slip) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'sv-art-slip';
      card.dataset.slipId = slip.id;
      card.setAttribute('aria-pressed', 'false');
      card.innerHTML = `
        <div class="sv-art-slip-head">
          <span class="sv-art-slip-marker">赏</span>
          <span>
            <span class="sv-art-slip-tag">${slip.seasonLabel}</span>
            ${slip.title}
          </span>
        </div>
        <div class="sv-art-slip-body">
          <p>${slip.poeticLine}</p>
          <p>${slip.shadowCritique}</p>
        </div>
      `;
      card.addEventListener('click', () => {
        openedSlips.add(slip.id);
        activeSlipId = activeSlipId === slip.id ? null : slip.id;
        syncSlipCardsDOM();
        if (activeSlipId) {
          ctx.onStatusText?.(`品读鉴赏签 · ${slip.title}`);
        }
        renderFrame();
      });
      slipsSection.appendChild(card);
    });

    rootEl.appendChild(slipsSection);
    container.appendChild(rootEl);
  }

  function resizeCanvasAndCache() {
    if (!canvas || disposed) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(360, Math.round(rect.width || 1280));
    const cssH = Math.max(160, Math.round(rect.height || 520));
    const dpr = getDpr();
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx2d = canvas.getContext('2d');
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    const natW = scrollImg?.naturalWidth || 1344;
    const natH = scrollImg?.naturalHeight || 756;
    scrollLayout = computeHandscrollLayout(cssW, cssH, natW, natH);
    scrollCacheEntry = buildMountedSongScrollCache(scrollLayout, scrollImg, dpr);
  }

  function drawSandalwoodDeskSurface(g, cssW, cssH, layout) {
    // Subtle aged sandalwood horizontal woodgrain lines & warm museum spotlight over the handscroll
    g.save();
    const tableGlow = g.createRadialGradient(
      cssW * 0.5,
      cssH * 0.5,
      layout.coreW * 0.12,
      cssW * 0.5,
      cssH * 0.5,
      Math.max(cssW * 0.58, 420)
    );
    tableGlow.addColorStop(0.0, 'rgba(68, 46, 31, 0.34)');
    tableGlow.addColorStop(0.65, 'rgba(26, 18, 13, 0.16)');
    tableGlow.addColorStop(1.0, 'rgba(8, 6, 4, 0)');
    g.fillStyle = tableGlow;
    g.fillRect(0, 0, cssW, cssH);

    g.strokeStyle = 'rgba(218, 176, 126, 0.025)';
    g.lineWidth = 1;
    for (let y = 10; y < cssH; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(cssW, y);
      g.stroke();
    }
    g.restore();
  }

  function drawScrollRoller(g, edgeX, topY, scrollH, isLeft, uiScale) {
    const rodW = Math.max(10, Math.round(15 * uiScale));
    const finialH = Math.max(9, Math.round(13 * uiScale));
    const rx = isLeft ? edgeX - rodW : edgeX;

    g.save();
    // Soft table shadow under the roller stave
    g.fillStyle = 'rgba(0, 0, 0, 0.52)';
    g.fillRect(rx + (isLeft ? -3 : 3), topY - 4, rodW, scrollH + 14);

    // 3D Cylindrical Rosewood Stave (`紫檀木卷轴杆`)
    const woodGrad = g.createLinearGradient(rx, 0, rx + rodW, 0);
    woodGrad.addColorStop(0.0, '#190d08');
    woodGrad.addColorStop(0.28, '#4e291b');
    woodGrad.addColorStop(0.50, '#72402b');
    woodGrad.addColorStop(0.76, '#341a10');
    woodGrad.addColorStop(1.0, '#140a06');
    g.fillStyle = woodGrad;
    g.fillRect(rx, topY - 4, rodW, scrollH + 8);

    // Gilt-bronze collars (`鎏金铜箍`)
    const collarGrad = g.createLinearGradient(rx, 0, rx + rodW, 0);
    collarGrad.addColorStop(0.0, '#7a5a2b');
    collarGrad.addColorStop(0.48, '#e2b972');
    collarGrad.addColorStop(1.0, '#664920');
    g.fillStyle = collarGrad;
    g.fillRect(rx + 0.5, topY - 6, rodW - 1, 3.5);
    g.fillRect(rx + 0.5, topY + scrollH + 2.5, rodW - 1, 3.5);

    // Polished Song Celadon Jade Finials (`温润青玉轴头`)
    const jadeX = rx + 2;
    const jadeW = rodW - 4;
    const jadeGrad = g.createLinearGradient(jadeX, 0, jadeX + jadeW, 0);
    jadeGrad.addColorStop(0.0, '#5f7e70');
    jadeGrad.addColorStop(0.42, '#bdd6c9');
    jadeGrad.addColorStop(0.75, '#89a99a');
    jadeGrad.addColorStop(1.0, '#4f6b5e');
    g.fillStyle = jadeGrad;
    g.fillRect(jadeX, topY - 6 - finialH, jadeW, finialH);
    g.fillRect(jadeX, topY + scrollH + 6, jadeW, finialH);
    g.restore();
  }

  function drawSeasonFocusHalo(g, layout, slipId) {
    if (!slipId) return;
    const slip = PAINTING_APPRECIATION_SLIPS.find((s) => s.id === slipId);
    if (!slip) return;

    const {
      scrollX,
      scrollY,
      topBrocadeH,
      coreLocalX,
      coreLocalY,
      coreW,
      coreH,
      colophonLocalX,
      colophonW,
    } = layout;

    g.save();
    const pulse = 0.88 + 0.12 * Math.sin(ambientClockSec * 2.2);

    if (slip.season === 'colophon') {
      // Highlight the colophon blank space & whole-scroll golden silk aura for Bada Shanren slip
      const cx = scrollX + colophonLocalX + colophonW * 0.5;
      const cy = scrollY + coreLocalY + coreH * 0.5;
      const rg = g.createRadialGradient(cx, cy, 8, cx, cy, Math.max(colophonW, coreH * 0.52));
      rg.addColorStop(0.0, `rgba(252, 214, 138, ${(0.22 * pulse).toFixed(3)})`);
      rg.addColorStop(0.6, `rgba(238, 182, 94, ${(0.09 * pulse).toFixed(3)})`);
      rg.addColorStop(1.0, 'rgba(238, 182, 94, 0)');
      g.globalCompositeOperation = 'screen';
      g.fillStyle = rg;
      g.fillRect(scrollX, scrollY, layout.sw, layout.sh);

      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = `rgba(228, 174, 88, ${(0.55 * pulse).toFixed(3)})`;
      g.lineWidth = 1.4;
      g.strokeRect(
        scrollX + coreLocalX + 1,
        scrollY + coreLocalY + 1,
        coreW + layout.matPad + colophonW - 2,
        coreH - 2
      );
    } else {
      const [u0, u1, focusU, focusV] = slip.focusRange;
      const bandX = scrollX + coreLocalX + u0 * coreW;
      const bandW = (u1 - u0) * coreW;
      const bandY = scrollY + coreLocalY;
      const fx = scrollX + coreLocalX + focusU * coreW;
      const fy = scrollY + coreLocalY + focusV * coreH;

      // Soft warm-gold spotlight halo over the selected season on the real Song painting
      g.globalCompositeOperation = 'screen';
      const radius = Math.max(bandW * 0.72, coreH * 0.52);
      const halo = g.createRadialGradient(fx, fy, 10, fx, fy, radius);
      halo.addColorStop(0.0, `rgba(255, 216, 136, ${(0.24 * pulse).toFixed(3)})`);
      halo.addColorStop(0.52, `rgba(242, 184, 92, ${(0.11 * pulse).toFixed(3)})`);
      halo.addColorStop(1.0, 'rgba(242, 184, 92, 0)');
      g.fillStyle = halo;
      g.fillRect(bandX - 24, bandY, bandW + 48, coreH);

      // Delicate warm-gold accent bar along the top & bottom silk brocade of that season
      g.globalCompositeOperation = 'source-over';
      const silkBarGrad = g.createLinearGradient(bandX, 0, bandX + bandW, 0);
      silkBarGrad.addColorStop(0.0, 'rgba(218, 156, 68, 0)');
      silkBarGrad.addColorStop(0.22, `rgba(224, 152, 58, ${(0.68 * pulse).toFixed(3)})`);
      silkBarGrad.addColorStop(0.50, `rgba(206, 66, 38, ${(0.82 * pulse).toFixed(3)})`);
      silkBarGrad.addColorStop(0.78, `rgba(224, 152, 58, ${(0.68 * pulse).toFixed(3)})`);
      silkBarGrad.addColorStop(1.0, 'rgba(218, 156, 68, 0)');
      g.fillStyle = silkBarGrad;
      g.fillRect(bandX, scrollY + topBrocadeH - 2.5, bandW, 2.2);
      g.fillRect(bandX, bandY + coreH + 0.5, bandW, 2.0);
    }
    g.restore();
  }

  function drawAmbientMotes(g, layout) {
    const { scrollX, scrollY, coreLocalX, coreLocalY, coreW, coreH } = layout;
    const t = prefersReducedMotion() ? 1.5 : ambientClockSec;

    g.save();
    g.globalCompositeOperation = 'screen';
    for (let i = 0; i < ambientMotes.length; i++) {
      const m = ambientMotes[i];
      const u = m.baseU + Math.sin(t * m.speed + m.phase) * m.ampU;
      const v = m.baseV + Math.cos(t * m.speed * 0.85 + m.phase * 1.3) * m.ampV;
      const px = scrollX + coreLocalX + u * coreW;
      const py = scrollY + coreLocalY + v * coreH;
      const twinkle = 0.55 + 0.45 * Math.sin(t * (m.speed * 2.4) + m.phase);

      if (m.kind === 'firefly') {
        const rg = g.createRadialGradient(px, py, 0.2, px, py, m.radius * 3.4);
        rg.addColorStop(0.0, `rgba(238, 252, 168, ${(0.52 * twinkle).toFixed(3)})`);
        rg.addColorStop(0.45, `rgba(168, 226, 134, ${(0.20 * twinkle).toFixed(3)})`);
        rg.addColorStop(1.0, 'rgba(168, 226, 134, 0)');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(px, py, m.radius * 3.4, 0, Math.PI * 2);
        g.fill();
      } else if (m.kind === 'snow') {
        g.fillStyle = `rgba(236, 245, 255, ${(0.24 * twinkle).toFixed(3)})`;
        g.beginPath();
        g.arc(px, py, m.radius, 0, Math.PI * 2);
        g.fill();
      } else {
        const dg = g.createRadialGradient(px, py, 0.2, px, py, m.radius * 2.8);
        dg.addColorStop(0.0, `rgba(255, 224, 158, ${(0.28 * twinkle).toFixed(3)})`);
        dg.addColorStop(1.0, 'rgba(255, 206, 122, 0)');
        g.fillStyle = dg;
        g.beginPath();
        g.arc(px, py, m.radius * 2.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  /**
   * Paint the player's 4-season trail as a delicate, glowing pine-soot warm-gold cinnabar brushstroke
   * (`细腻发光松烟暖金朱砂笔触 + 柔和光晕 + 轻盈墨点节点`, zero stiff plastic red tubes!).
   */
  function drawLuminousCalligraphicTrail(g, layout, brushT) {
    const pts = trailData.points;
    if (brushT <= 0.002 || pts.length < 2) return null;

    const { scrollX, scrollY, coreLocalX, coreLocalY, coreW, coreH, uiScale } = layout;
    const maxIdx = clamp(Math.floor(brushT * (pts.length - 1)), 1, pts.length - 1);

    const toScreen = (pt) => [
      scrollX + coreLocalX + pt.u * coreW,
      scrollY + coreLocalY + pt.v * coreH,
    ];

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Layer 1: Soft Warm Golden-Amber Lantern Glow (`柔和暖金光晕`, `screen` blend so underlying Song ink stays crisp!)
    g.save();
    g.globalCompositeOperation = 'screen';
    g.strokeStyle = 'rgba(248, 194, 108, 0.22)';
    g.lineWidth = 6.2 * uiScale;
    g.shadowColor = 'rgba(246, 176, 84, 0.40)';
    g.shadowBlur = 8 * uiScale;
    g.beginPath();
    for (let i = 0; i <= maxIdx; i++) {
      const [px, py] = toScreen(pts[i]);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
    g.restore();

    // Layer 2: Subtle Pine-Soot Calligraphic Undertone (`松烟淡墨丝底`)
    g.strokeStyle = 'rgba(42, 30, 22, 0.24)';
    g.lineWidth = 2.2 * uiScale;
    g.beginPath();
    for (let i = 0; i <= maxIdx; i++) {
      const [px, py] = toScreen(pts[i]);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();

    // Layer 3: Variable-Pressure Warm Cinnabar-Gold Silk Brushstroke (`提按有致的暖金朱砂细笔线`)
    const trailGrad = g.createLinearGradient(
      scrollX + coreLocalX,
      0,
      scrollX + coreLocalX + coreW,
      0
    );
    trailGrad.addColorStop(0.0, 'rgba(202, 74, 44, 0.84)');
    trailGrad.addColorStop(0.28, 'rgba(232, 158, 78, 0.88)');
    trailGrad.addColorStop(0.56, 'rgba(210, 82, 46, 0.86)');
    trailGrad.addColorStop(0.82, 'rgba(240, 172, 92, 0.90)');
    trailGrad.addColorStop(1.0, 'rgba(248, 198, 114, 0.95)');
    g.strokeStyle = trailGrad;

    for (let i = 0; i < maxIdx; i++) {
      const pA = pts[i];
      const pB = pts[i + 1];
      const [ax, ay] = toScreen(pA);
      const [bx, by] = toScreen(pB);
      // Taper delicately at the moving brush tip
      const distFromTip = maxIdx - i;
      const tipTaper = brushT < 0.998 && distFromTip < 8 ? 0.48 + (distFromTip / 8) * 0.52 : 1.0;
      g.lineWidth = clamp(1.38 * pA.pressure * tipTaper * uiScale, 0.72, 2.05);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
    }

    // Layer 4: Feather-Light Ink & Gold-Dust Milestone Nodes (`轻盈墨点与金砂节点`)
    for (let i = 0; i <= maxIdx; i++) {
      if (!pts[i].isMilestone) continue;
      const [mx, my] = toScreen(pts[i]);
      const isEnd = Boolean(pts[i].isTerminalLantern);

      // Soft warm gold node halo
      const nh = g.createRadialGradient(mx, my, 0.5, mx, my, (isEnd ? 9.5 : 5.6) * uiScale);
      nh.addColorStop(0.0, 'rgba(255, 226, 156, 0.72)');
      nh.addColorStop(0.5, 'rgba(218, 86, 46, 0.26)');
      nh.addColorStop(1.0, 'rgba(218, 86, 46, 0)');
      g.fillStyle = nh;
      g.beginPath();
      g.arc(mx, my, (isEnd ? 9.5 : 5.6) * uiScale, 0, Math.PI * 2);
      g.fill();

      // Tiny pine-soot & cinnabar-gold core dot
      g.fillStyle = isEnd ? '#ffe3a3' : '#d65535';
      g.beginPath();
      g.arc(mx, my, (isEnd ? 2.4 : 1.65) * uiScale, 0, Math.PI * 2);
      g.fill();

      if (!isEnd) {
        g.fillStyle = 'rgba(46, 32, 24, 0.45)';
        g.beginPath();
        g.arc(mx + 2.4 * uiScale, my - 1.3 * uiScale, 0.85 * uiScale, 0, Math.PI * 2);
        g.fill();
      }
    }

    g.restore();
    return toScreen(pts[maxIdx]);
  }

  /**
   * Warm lantern halo & gentle ripple ring at the Winter snow-peak solitary red lantern `(0.9397, 0.3280)`.
   */
  function drawSnowPeakLanternGlow(g, layout, brushT) {
    const { scrollX, scrollY, coreLocalX, coreLocalY, coreW, coreH, uiScale } = layout;
    const lx = scrollX + coreLocalX + SNOW_PEAK_LANTERN_UV.u * coreW;
    const ly = scrollY + coreLocalY + SNOW_PEAK_LANTERN_UV.v * coreH;

    // Subtle living candle heartbeat even before brush arrives, blooming warmly once brush reaches >= 0.92
    const arrivalT = easeOutCubic(clamp((brushT - 0.90) / 0.10, 0, 1));
    const flicker = 0.90 + 0.10 * Math.sin(ambientClockSec * 4.2);

    g.save();
    g.globalCompositeOperation = 'screen';

    const baseRad = lerp(9, 28, arrivalT) * uiScale * flicker;
    const glow = g.createRadialGradient(lx, ly, 0.6, lx, ly, baseRad);
    glow.addColorStop(0.0, `rgba(255, 236, 178, ${(lerp(0.32, 0.86, arrivalT)).toFixed(3)})`);
    glow.addColorStop(0.38, `rgba(244, 134, 62, ${(lerp(0.14, 0.44, arrivalT)).toFixed(3)})`);
    glow.addColorStop(0.75, `rgba(212, 68, 34, ${(lerp(0.04, 0.16, arrivalT)).toFixed(3)})`);
    glow.addColorStop(1.0, 'rgba(212, 68, 34, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(lx, ly, baseRad, 0, Math.PI * 2);
    g.fill();

    // Expanding warm lantern halo ring (`泛起一圈温暖灯晕`) upon brush arrival
    if (arrivalT > 0.02) {
      const ripplePhase = clamp((animSec - 4.75) / 1.15, 0, 1);
      const ringAlpha =
        ripplePhase < 1
          ? Math.sin(ripplePhase * Math.PI) * 0.62
          : 0.22 + 0.10 * Math.sin(ambientClockSec * 2.4);
      const ringRad =
        (ripplePhase < 1 ? lerp(5, 22, easeOutCubic(ripplePhase)) : 16 + 2 * Math.sin(ambientClockSec * 2.4)) *
        uiScale;
      g.strokeStyle = `rgba(255, 214, 136, ${ringAlpha.toFixed(3)})`;
      g.lineWidth = 1.15 * uiScale;
      g.beginPath();
      g.arc(lx, ly, ringRad, 0, Math.PI * 2);
      g.stroke();
    }

    g.restore();
  }

  function drawSlenderWolfHairBrush(g, tipX, tipY, uiScale) {
    g.save();
    g.translate(tipX, tipY);
    g.scale(uiScale, uiScale);
    g.rotate(-0.48);

    // Slender moist wolf-hair calligraphy brush tip (`小楷狼毫笔锋`)
    g.fillStyle = 'rgba(42, 30, 22, 0.92)';
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-3.6, -11, -2.6, -20);
    g.lineTo(2.6, -20);
    g.quadraticCurveTo(3.6, -11, 0, 0);
    g.closePath();
    g.fill();

    // Warm cinnabar-gold ink at hair point
    g.fillStyle = '#df683c';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-1.6, -7.5);
    g.lineTo(1.6, -7.5);
    g.closePath();
    g.fill();

    // Mottled bamboo shaft (`湘妃竹笔管`)
    const shaftGrad = g.createLinearGradient(-2.6, -20, 2.6, -20);
    shaftGrad.addColorStop(0.0, '#4e3522');
    shaftGrad.addColorStop(0.5, '#96704c');
    shaftGrad.addColorStop(1.0, '#3d2818');
    g.fillStyle = shaftGrad;
    g.fillRect(-2.4, -76, 4.8, 56);

    g.fillStyle = '#d4a65a';
    g.fillRect(-2.8, -22.5, 5.6, 3);
    g.restore();
  }

  /**
   * Exquisite Dual Yinwen + Yangwen Vermilion Seal 【影谷长卷 · 岁终】 stamped cleanly
   * onto the aged Xuan-paper colophon blank space at the tail of the handscroll.
   */
  function drawColophonVermilionSeal(g, layout, sealProg) {
    if (sealProg <= 0.001) return;

    const { scrollX, scrollY, colophonLocalX, colophonLocalY, colophonW, colophonH, uiScale } = layout;
    const cx = scrollX + colophonLocalX + colophonW * 0.42;
    const cy = scrollY + colophonLocalY + colophonH * 0.48;
    const scale = sealProg < 1 ? lerp(1.28, 1.0, easeOutBack(sealProg)) : 1.0;

    const boxSize = Math.max(28, Math.round(44 * uiScale));
    const half = boxSize * 0.5;
    const subH = Math.max(14, Math.round(21 * uiScale));
    const gap = Math.max(4, Math.round(6 * uiScale));

    g.save();
    g.translate(cx, cy);
    g.scale(scale, scale);
    g.globalAlpha = Math.min(0.93, sealProg * 1.15);

    // Soft mineral cinnabar paste bleed onto aged Xuan paper
    const bleed = g.createRadialGradient(0, 0, boxSize * 0.25, 0, 4, boxSize * 0.95);
    bleed.addColorStop(0.0, 'rgba(184, 46, 28, 0.16)');
    bleed.addColorStop(1.0, 'rgba(184, 46, 28, 0)');
    g.fillStyle = bleed;
    g.fillRect(-boxSize, -boxSize, boxSize * 2, boxSize * 2.2);

    // --- Upper Square Yinwen Seal (`阴文/白文方印`：【影谷 / 长卷】) ---
    const topY = -half - (subH + gap) * 0.35;
    g.fillStyle = '#b32c1c';
    g.beginPath();
    if (typeof g.roundRect === 'function') {
      g.roundRect(-half, topY, boxSize, boxSize, 1.6);
    } else {
      g.rect(-half, topY, boxSize, boxSize);
    }
    g.fill();

    // Inner carved stone rim (`阴文边栏`)
    g.strokeStyle = 'rgba(241, 232, 214, 0.88)';
    g.lineWidth = Math.max(1.0, 1.35 * uiScale);
    g.strokeRect(-half + 2.6, topY + 2.6, boxSize - 5.2, boxSize - 5.2);

    // Seal-script 2×2 characters (`右列：影谷，左列：长卷`)
    const yinFontPx = Math.max(10, Math.round(14.5 * uiScale));
    g.fillStyle = '#f3ead7';
    g.font = `bold ${yinFontPx}px "STKaiti", "KaiTi", "Kaiti SC", "FangSong", "Noto Serif SC", serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const colOffset = boxSize * 0.22;
    const rowOffset = boxSize * 0.22;
    const yinMidY = topY + half;
    g.fillText('影', colOffset, yinMidY - rowOffset);
    g.fillText('谷', colOffset, yinMidY + rowOffset);
    g.fillText('长', -colOffset, yinMidY - rowOffset);
    g.fillText('卷', -colOffset, yinMidY + rowOffset);

    // Authentic Xuan-paper stone-carving micro-distress (`金石飞白残印肌理`)
    g.fillStyle = 'rgba(235, 226, 206, 0.34)';
    for (let i = 0; i < 16; i++) {
      const sx = -half + 3 + seeded(i * 3.7 + 1) * (boxSize - 6);
      const sy = topY + 3 + seeded(i * 6.3 + 2) * (boxSize - 6);
      g.fillRect(sx, sy, 1.2, 0.9);
    }

    // --- Lower Compact Yangwen Seal (`阳文/朱文压角印`：【岁 终】) ---
    const yangTop = topY + boxSize + gap;
    g.fillStyle = 'rgba(238, 229, 209, 0.55)';
    g.fillRect(-half + 2, yangTop, boxSize - 4, subH);
    g.strokeStyle = '#b32c1c';
    g.lineWidth = Math.max(1.2, 1.65 * uiScale);
    g.strokeRect(-half + 2, yangTop, boxSize - 4, subH);

    const yangFontPx = Math.max(9, Math.round(12 * uiScale));
    g.fillStyle = '#b32c1c';
    g.font = `bold ${yangFontPx}px "STKaiti", "KaiTi", "Kaiti SC", "Noto Serif SC", serif`;
    g.fillText('岁', colOffset * 0.92, yangTop + subH * 0.52);
    g.fillText('终', -colOffset * 0.92, yangTop + subH * 0.52);

    g.restore();
  }

  function renderFrame() {
    if (!ctx2d || !canvas || !scrollCacheEntry || !scrollLayout) return;
    const dpr = getDpr();
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    const g = ctx2d;

    g.clearRect(0, 0, cssW, cssH);

    // 1. Deep sandalwood desk surface & subtle warm museum lighting
    drawSandalwoodDeskSurface(g, cssW, cssH, scrollLayout);

    const unrollT = easeInOutCubic(Math.min(1, animSec / 2.05));
    const brushT = easeInOutCubic(clamp((animSec - 1.80) / 3.25, 0, 1));
    const sealT = clamp((animSec - 5.15) / 0.80, 0, 1);

    const { sw, sh, scrollX, scrollY, uiScale } = scrollLayout;
    const { canvas: cacheCanvas, backingScale } = scrollCacheEntry;

    // Opening warm lantern vignette as scroll begins unrolling (`0.0s .. 1.6s`)
    const openingFade = Math.max(0, 1 - animSec / 1.65);
    if (openingFade > 0.01) {
      const lx = cssW * 0.5;
      const ly = cssH * 0.5;
      const rad = lerp(140, 64, 1 - openingFade);
      const lg = g.createRadialGradient(lx, ly, 4, lx, ly, rad);
      lg.addColorStop(0.0, `rgba(255, 212, 140, ${(0.65 * openingFade).toFixed(3)})`);
      lg.addColorStop(0.5, `rgba(212, 82, 38, ${(0.28 * openingFade).toFixed(3)})`);
      lg.addColorStop(1.0, 'rgba(18, 13, 10, 0)');
      g.fillStyle = lg;
      g.beginPath();
      g.arc(lx, ly, rad, 0, Math.PI * 2);
      g.fill();
    }

    // 2. Smooth Horizontal Handscroll Unrolling from center outward
    const visHalfW = Math.max(18, sw * 0.5 * unrollT);
    const centerLocalX = sw * 0.5;
    const srcLeft = Math.max(0, centerLocalX - visHalfW);
    const srcWidth = Math.min(sw, visHalfW * 2);
    const dstLeft = scrollX + srcLeft;

    // Layered museum drop shadow beneath the mounted handscroll
    g.save();
    g.fillStyle = 'rgba(0, 0, 0, 0.52)';
    g.shadowColor = 'rgba(0, 0, 0, 0.62)';
    g.shadowBlur = 22 * uiScale;
    g.shadowOffsetY = 9 * uiScale;
    g.fillRect(dstLeft - 2, scrollY + 3, srcWidth + 4, sh - 2);
    g.restore();

    // Draw exposed slice of the hi-DPI Song handscroll cache
    g.drawImage(
      cacheCanvas,
      srcLeft * backingScale,
      0,
      srcWidth * backingScale,
      sh * backingScale,
      dstLeft,
      scrollY,
      srcWidth,
      sh
    );

    // Clip dynamic overlays strictly inside the currently unrolled scroll window
    g.save();
    g.beginPath();
    g.rect(dstLeft, scrollY, srcWidth, sh);
    g.clip();

    // 3. Optional warm-gold focus halo when an appreciation slip is selected
    if (activeSlipId) {
      drawSeasonFocusHalo(g, scrollLayout, activeSlipId);
    }

    // 4. Subtle drifting dust motes & summer pond firefly glints
    drawAmbientMotes(g, scrollLayout);

    // 5. Luminous pine-soot warm-gold cinnabar 4-season footsteps trail
    const brushTipScreen = drawLuminousCalligraphicTrail(g, scrollLayout, brushT);

    // 6. Snow-peak solitary red lantern warm glow & arrival halo ring
    drawSnowPeakLanternGlow(g, scrollLayout, brushT);

    // 7. Colophon dual Yinwen/Yangwen vermilion seal 【影谷长卷 · 岁终】
    if (sealT > 0.001) {
      drawColophonVermilionSeal(g, scrollLayout, sealT);
    }

    // Cylindrical paper-curl shading adjacent to the left & right scroll rollers
    const curlW = Math.min(18 * uiScale, srcWidth * 0.25);
    const leftCurl = g.createLinearGradient(dstLeft, 0, dstLeft + curlW, 0);
    leftCurl.addColorStop(0.0, 'rgba(20, 14, 9, 0.28)');
    leftCurl.addColorStop(0.45, 'rgba(255, 248, 234, 0.07)');
    leftCurl.addColorStop(1.0, 'rgba(20, 14, 9, 0)');
    g.fillStyle = leftCurl;
    g.fillRect(dstLeft, scrollY, curlW, sh);

    const rightCurl = g.createLinearGradient(dstLeft + srcWidth, 0, dstLeft + srcWidth - curlW, 0);
    rightCurl.addColorStop(0.0, 'rgba(20, 14, 9, 0.28)');
    rightCurl.addColorStop(0.45, 'rgba(255, 248, 234, 0.07)');
    rightCurl.addColorStop(1.0, 'rgba(20, 14, 9, 0)');
    g.fillStyle = rightCurl;
    g.fillRect(dstLeft + srcWidth - curlW, scrollY, curlW, sh);

    g.restore();

    // Animated slender wolf-hair calligraphy brush while replaying footsteps
    if (brushTipScreen && brushT > 0.002 && brushT < 0.996) {
      drawSlenderWolfHairBrush(g, brushTipScreen[0], brushTipScreen[1], uiScale);
    }

    // 8. Left & Right Rosewood + Celadon Jade Scroll Rollers (`左右紫檀青玉卷轴杆`)
    drawScrollRoller(g, dstLeft, scrollY, sh, true, uiScale);
    drawScrollRoller(g, dstLeft + srcWidth, scrollY, sh, false, uiScale);
  }

  function restartCeremony() {
    animSec = 0;
    chapterCompletedFired = false;
    trailData = buildUnifiedFourSeasonTrail(ctx.trailsBySeason);
    ctx.onStatusText?.('宋锦画轴徐徐展开，《影谷四季全景手卷》真迹映现案头…');
    renderFrame();
  }

  function tick(now) {
    if (disposed || !mounted) return;
    rafId = requestAnimationFrame(tick);
    const rawDt = lastNow > 0 ? (now - lastNow) * 0.001 : 0.016;
    lastNow = now;
    const dt = clamp(rawDt, 0.001, 0.05);

    const prevSec = animSec;
    animSec = Math.min(TOTAL_CEREMONY_SEC + 1.5, animSec + dt);
    ambientClockSec += dt;

    if (prevSec < 1.80 && animSec >= 1.80) {
      ctx.onStatusText?.('狼毫轻蘸松烟金砂，沿四季山水一路绘至冬夜雪巅孤灯…');
    }
    if (prevSec < 4.85 && animSec >= 4.85) {
      ctx.onStatusText?.('雪巅孤灯泛起暖晕，卷尾留白落下【影谷长卷 · 岁终】朱砂篆印…');
    }
    if (!chapterCompletedFired && animSec >= TOTAL_CEREMONY_SEC) {
      chapterCompletedFired = true;
      ctx.onStatusText?.('【影谷长卷 · 岁终】展卷礼成 · 点击下方五枚古画鉴赏签可聚焦品赏四时画境');
      ctx.onChapterComplete?.({ chapterId: 'finale', levelId: 'end' });
    }

    const t0 = performance.now();
    renderFrame();
    const ms = performance.now() - t0;
    recentFrameMs.push(ms);
    if (recentFrameMs.length > 60) recentFrameMs.shift();

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  function onWindowResize() {
    resizeCanvasAndCache();
    renderFrame();
  }

  return {
    async mount(startLevelIdx = 0) {
      if (mounted) return;
      disposed = false;

      // Load and decode the museum-grade Song scroll artwork before building offscreen handscroll cache
      scrollImg = await loadScrollArtworkCached(scrollImageUrl);
      if (disposed) return;
      scrollImageLoaded = Boolean(scrollImg && scrollImg.complete && scrollImg.naturalWidth > 0);

      buildDOM();
      resizeCanvasAndCache();

      if (typeof ResizeObserver === 'function') {
        resizeObserver = new ResizeObserver(() => onWindowResize());
        resizeObserver.observe(rootEl);
      }
      window.addEventListener('resize', onWindowResize);

      mounted = true;
      const lvl = CHAPTER_META.levels[clamp(startLevelIdx | 0, 0, CHAPTER_META.levels.length - 1)];
      ctx.onLevelChange?.(0, lvl);
      restartCeremony();

      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    },

    unmount() {
      disposed = true;
      mounted = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('resize', onWindowResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (scrollCacheEntry?.canvas) {
        scrollCacheEntry.canvas.width = 0;
        scrollCacheEntry.canvas.height = 0;
      }
      scrollCacheEntry = null;
      scrollLayout = null;
      scrollImg = null;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      ctx2d = null;
      if (rootEl && rootEl.parentNode) {
        rootEl.parentNode.removeChild(rootEl);
      }
      rootEl = null;
      styleEl = null;
      canvas = null;
      seasonStripEl = null;
    },

    jumpToLevel(_levelIdx = 0) {
      if (!mounted || disposed) return;
      restartCeremony();
    },

    resetLevel() {
      if (!mounted || disposed) return;
      restartCeremony();
    },

    setQuality(mode) {
      qualityMode = mode === 'fine' ? 'fine' : 'smooth';
      if (!mounted || disposed) return;
      onWindowResize();
    },

    // Deterministic timeline seek helper for headless capture & instant inspection
    seekCeremonySeconds(sec) {
      if (!mounted || disposed) return;
      animSec = clamp(sec, 0, TOTAL_CEREMONY_SEC + 1.5);
      ambientClockSec = Math.max(ambientClockSec, animSec);
      if (!chapterCompletedFired && animSec >= TOTAL_CEREMONY_SEC) {
        chapterCompletedFired = true;
        ctx.onChapterComplete?.({ chapterId: 'finale', levelId: 'end' });
      }
      renderFrame();
    },

    getDebugState() {
      const avgFrameMs = recentFrameMs.length
        ? recentFrameMs.reduce((a, b) => a + b, 0) / recentFrameMs.length
        : 0;
      const unrollProgress = Number(easeInOutCubic(Math.min(1, animSec / 2.05)).toFixed(3));
      const brushProgress = Number(
        easeInOutCubic(clamp((animSec - 1.80) / 3.25, 0, 1)).toFixed(3)
      );
      const sealProgress = Number(clamp((animSec - 5.15) / 0.80, 0, 1).toFixed(3));
      const terminalPt = trailData.points[trailData.points.length - 1] || null;

      return {
        chapterId: 'finale',
        mounted,
        disposed,
        quality: qualityMode,
        levelIdx: 0,
        levelId: 'end',
        fps: currentFps,
        avgFrameMs: Number(avgFrameMs.toFixed(2)),
        animSec: Number(animSec.toFixed(2)),
        unrollProgress,
        brushProgress,
        sealProgress,
        scrollImageLoaded,
        scrollImageUrl,
        scrollImageNaturalWidth: scrollImg?.naturalWidth || 0,
        scrollImageNaturalHeight: scrollImg?.naturalHeight || 0,
        scrollCoreRect: scrollLayout
          ? {
              x: scrollLayout.scrollX + scrollLayout.coreLocalX,
              y: scrollLayout.scrollY + scrollLayout.coreLocalY,
              width: scrollLayout.coreW,
              height: scrollLayout.coreH,
            }
          : null,
        trailPointCount: trailData.points.length,
        terminalTrailUV: terminalPt
          ? [Number(terminalPt.u.toFixed(4)), Number(terminalPt.v.toFixed(4))]
          : null,
        seasonSources: { ...trailData.seasonSources },
        openedSlips: Array.from(openedSlips),
        activeSlipId,
        lastJumpedSeason,
        chapterCompletedFired,
      };
    },
  };
}
