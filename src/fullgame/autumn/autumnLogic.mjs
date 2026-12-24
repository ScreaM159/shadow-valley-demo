/**
 * 《影谷长卷》卷三 · 早秋《溪山秋色·秋涧古道》纯逻辑光影几何与 BFS 求解验证模块
 * (`src/fullgame/autumn/autumnLogic.mjs`)
 *
 * 零 DOM / WebGL 依赖，同时服务于：
 *   1. `autumnChapter.mjs` 实机 3D 物理贴水凝实影（A 机制，严格贴合 Y=0.015）与白粉照壁窗影石阶（B 机制，严格贴墙行走）
 *   2. `tools/fullgame/verify_autumn.mjs` 纯逻辑 BFS 步数（3~6 步）与零死锁形式化验证
 */

export const WATER_SHADOW_Y = 0.015;

export const CHAPTER_META = {
  id: 'autumn',
  title: '卷三 · 早秋',
  subtitle: '清秋暖金 · 45° 真 3D 秋涧古道',
  homage: '南宋 · 马远《寒江独钓》 / 《溪山秋色》',
  levels: [
    {
      id: '3-1',
      name: '渡·秋涧舟影',
      hint: '拖「斜阳方位」使乌篷舟贴水长影接通西岸与中洲，登洲按 E 点亮并推转朱砂宫灯，再回调斜阳拼双影渡东岸',
    },
    {
      id: '3-2',
      name: '索·隔溪双灯',
      hint: '滑「西溜索」借巨岩水影登溪心石墩，按 E 踩定影石扣锁住西灯，再滑「东溜索」续接倒伏秋枫水影渡彼岸',
    },
    {
      id: '3-3',
      name: '阁·冰窗照壁',
      hint: '推开水阁左右冰裂花窗，调节「斜阳方位」与「阁内宫灯」，使窗棂墨影在白粉照壁拼成连续石阶登阁入冬',
    },
  ],
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(x, e0, e1) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * 3 点共线光学贴水长影（机制 A：光源 L -> 遮挡物 O -> 水面平面 Y = 0.015 凝实影）
 */
export function projectCollinearWaterShadow({
  id,
  lightPos,       // [Lx, Ly, Lz] (directional or point light world pos)
  isDirectional = false,
  occluderPos,    // [Ox, Oy, Oz]
  occluderTopY,   // top Y of shadow-casting boat/pavilion/rock/trunk
  halfWidth = 0.92,
  minLen = 1.6,
  maxLen = 5.2,
  startOffset = -0.25,
  active = true,
}) {
  if (!active) {
    return {
      id,
      active: false,
      startX: occluderPos[0],
      startZ: occluderPos[2],
      endX: occluderPos[0],
      endZ: occluderPos[2],
      ux: 1,
      uz: 0,
      yaw: 0,
      length: 0,
      halfWidth,
      y: WATER_SHADOW_Y,
    };
  }

  let dx = occluderPos[0] - lightPos[0];
  let dz = occluderPos[2] - lightPos[2];
  const hDist = Math.hypot(dx, dz) || 1e-4;
  const ux = dx / hDist;
  const uz = dz / hDist;

  let rawLen;
  if (isDirectional) {
    // lightPos encodes sun world position on sky sphere around origin
    const sunHoriz = Math.hypot(lightPos[0], lightPos[2]) || 1e-4;
    const tanElev = Math.max(0.24, lightPos[1] / sunHoriz);
    rawLen = (occluderTopY - WATER_SHADOW_Y) / tanElev;
  } else {
    const ly = Math.max(occluderTopY + 0.35, lightPos[1]);
    const scale = (ly - WATER_SHADOW_Y) / (ly - occluderTopY) - 1.0;
    rawLen = hDist * scale;
  }

  const length = clamp(rawLen, minLen, maxLen);
  const sx = occluderPos[0] + ux * startOffset;
  const sz = occluderPos[2] + uz * startOffset;
  const totalLen = length - startOffset;

  return {
    id,
    active: true,
    occluderPos,
    lightPos,
    startX: sx,
    startZ: sz,
    endX: sx + ux * totalLen,
    endZ: sz + uz * totalLen,
    ux,
    uz,
    yaw: Math.atan2(uz, ux),
    length: totalLen,
    halfWidth,
    y: WATER_SHADOW_Y,
  };
}

export function isPointOnFlatShadow(x, z, sh, padAlong = 0.24, padWidth = 0.14) {
  if (!sh || !sh.active || sh.length <= 0.05) return false;
  const rx = x - sh.startX;
  const rz = z - sh.startZ;
  const along = rx * sh.ux + rz * sh.uz;
  const lateral = Math.abs(-rx * sh.uz + rz * sh.ux);
  return along >= -padAlong && along <= sh.length + padAlong && lateral <= sh.halfWidth + padWidth;
}

/* ============================================================================
 * 关卡定义与几何地形函数（70% 秋山谷岸 + 30% 蜿蜒浅秋溪）
 * ============================================================================ */

export function createInitialLevelState(levelId) {
  if (levelId === '3-1') {
    return {
      levelId: '3-1',
      sunT: 0.12,           // 0..1 斜阳方位
      islandLanternLit: false, // 中洲挑杆朱砂宫灯点亮并推向东溪
      playerX: -4.65,
      playerZ: 1.25,
      solved: false,
    };
  }
  if (levelId === '3-2') {
    return {
      levelId: '3-2',
      westT: 0.16,          // 0..1 西溜索宫灯位置
      eastT: 0.14,          // 0..1 东溜索宫灯位置（踩下溪心定影石扣锁西灯并解开东索竹栓后方可滑移）
      westLocked: false,    // 溪心定影石扣
      playerX: -1.65,
      playerZ: 3.55,
      solved: false,
    };
  }
  if (levelId === '3-3') {
    return {
      levelId: '3-3',
      sunT: 0.18,           // 0..1 斜阳方位（照左扇花窗）
      leftWinOpen: false,   // 水阁左扇冰裂花窗（0° / 58°）
      rightWinOpen: false,  // 水阁右扇冰裂花窗（0° / 58°）
      lanternT: 0.15,       // 0..1 阁内朱砂宫灯横移位置（照右扇花窗）
      playerX: -4.15,
      playerZ: -1.45,
      solved: false,
    };
  }
  throw new Error(`Unknown autumn levelId: ${levelId}`);
}

export function applyMechanismChange(state, patch) {
  const next = { ...state };
  if (state.levelId === '3-1') {
    if (patch.sunT !== undefined) next.sunT = clamp(Number(patch.sunT), 0, 1);
    if (patch.islandLanternLit !== undefined) next.islandLanternLit = Boolean(patch.islandLanternLit);
  } else if (state.levelId === '3-2') {
    if (patch.westLocked !== undefined) {
      next.westLocked = Boolean(patch.westLocked);
      if (!next.westLocked) next.eastT = 0.14;
    }
    if (patch.westT !== undefined && !next.westLocked) {
      next.westT = clamp(Number(patch.westT), 0, 1);
    }
    if (patch.eastT !== undefined && next.westLocked) {
      next.eastT = clamp(Number(patch.eastT), 0, 1);
    }
  } else if (state.levelId === '3-3') {
    if (patch.sunT !== undefined) next.sunT = clamp(Number(patch.sunT), 0, 1);
    if (patch.leftWinOpen !== undefined) next.leftWinOpen = Boolean(patch.leftWinOpen);
    if (patch.rightWinOpen !== undefined) next.rightWinOpen = Boolean(patch.rightWinOpen);
    if (patch.lanternT !== undefined) next.lanternT = clamp(Number(patch.lanternT), 0, 1);
  }
  return next;
}

/**
 * 计算每一关当前状态下的真实 3D 光源坐标、遮挡物坐标与投影实影几何
 */
export function computeLevelOptics(state) {
  if (state.levelId === '3-1') {
    // 斜阳在东南 (+0.98 rad) 至 东北偏东 (-0.28 rad) 之间平滑摆动
    const az = lerp(0.98, -0.28, state.sunT);
    const elev = lerp(0.45, 0.52, Math.sin(state.sunT * Math.PI));
    const R = 22.0;
    const sunPos = [
      Math.cos(az) * Math.cos(elev) * R,
      Math.sin(elev) * R,
      Math.sin(az) * Math.cos(elev) * R,
    ];

    // 1. 西溪浅滩破旧乌篷舟 -> 向西投出贴水长影 (sunT ~ 0.80 时精准接通西岸渡口 (-4.15, 1.10) 与中洲岛 (-1.15, 0.35))
    const westBoatPos = [-1.42, -0.02, 0.62];
    const westBoatShadow = projectCollinearWaterShadow({
      id: 'west_boat_shadow',
      lightPos: sunPos,
      isDirectional: true,
      occluderPos: westBoatPos,
      occluderTopY: 1.48,
      halfWidth: 0.68,
      minLen: 2.55,
      maxLen: 2.88,
      startOffset: -0.35,
      active: true,
    });

    // 2. 中洲挑杆朱砂宫灯（点亮并推向东溪后，位于古亭西侧高处，照射中洲古亭向东溪投出第一段水影）
    const poleLanternPos = state.islandLanternLit ? [-0.68, 2.95, -0.36] : [-0.35, 2.25, 0.28];
    const islandPavilionPos = [0.48, 0.26, -0.44];
    const pavilionShadow = projectCollinearWaterShadow({
      id: 'pavilion_lantern_shadow',
      lightPos: poleLanternPos,
      isDirectional: false,
      occluderPos: [0.92, 0.0, -0.46],
      occluderTopY: 1.78,
      halfWidth: 0.68,
      minLen: 1.65,
      maxLen: 1.92,
      startOffset: -0.25,
      active: state.islandLanternLit,
    });

    // 3. 东滩浅水第二艘残旧乌篷舟 -> 在斜阳回调至东南 (sunT ~ 0.28) 时向西北投出贴水影，与古亭灯影在东溪心精准交叠！
    const eastBoatPos = [4.32, -0.02, 1.58];
    const eastBoatShadow = projectCollinearWaterShadow({
      id: 'east_boat_shadow',
      lightPos: sunPos,
      isDirectional: true,
      occluderPos: eastBoatPos,
      occluderTopY: 1.42,
      halfWidth: 0.62,
      minLen: 2.15,
      maxLen: 2.48,
      startOffset: -0.32,
      active: true,
    });

    return {
      sunPos,
      poleLanternPos,
      westBoatPos,
      islandPavilionPos,
      eastBoatPos,
      waterShadows: [westBoatShadow, pavilionShadow, eastBoatShadow],
      wallStairs: [],
      interactables: [
        {
          id: 'island_pole_lantern',
          label: state.islandLanternLit ? '中洲挑杆宫灯（已点亮朝东）' : '点亮并推转中洲宫灯 [E]',
          pos: [-0.20, 0.30, 0.12],
          radius: 1.45,
          active: state.islandLanternLit,
        },
      ],
      goal: { pos: [5.45, 0.68, 1.15], radius: 1.05, label: '东岸石灯台' },
    };
  }

  if (state.levelId === '3-2') {
    const sunPos = [14.5, 11.2, 8.5];
    // 西溜索：高悬南岸上方 (z = 4.15)，照射南岸浅滩天然巨岩 (-1.45, 2.68) 投向溪心石墩 (0, 0)
    const westZiplineStart = [0.65, 3.05, 4.15];
    const westZiplineEnd = [-2.75, 3.05, 4.15];
    const westLanternPos = [
      lerp(westZiplineStart[0], westZiplineEnd[0], state.westT),
      3.05,
      lerp(westZiplineStart[2], westZiplineEnd[2], state.westT),
    ];
    const westBoulderPos = [-1.45, -0.05, 2.68];

    const westRockShadow = projectCollinearWaterShadow({
      id: 'west_rock_shadow',
      lightPos: westLanternPos,
      isDirectional: false,
      occluderPos: westBoulderPos,
      occluderTopY: 1.72,
      halfWidth: 0.66,
      minLen: 2.45,
      maxLen: 2.85,
      startOffset: -0.35,
      active: true,
    });

    // 东溜索：高悬溪心偏南上方 (z = 0.85)，照射溪心东北侧倒伏秋枫枯干 (0.55, -0.58) 投向北岸渡阶 (2.05, -3.05)
    const eastZiplineStart = [2.35, 3.05, 0.85];
    const eastZiplineEnd = [-0.95, 3.05, 0.85];
    const eastLanternPos = [
      lerp(eastZiplineStart[0], eastZiplineEnd[0], state.eastT),
      3.05,
      lerp(eastZiplineStart[2], eastZiplineEnd[2], state.eastT),
    ];
    const fallenMaplePos = [0.55, 0.02, -0.58];

    const eastMapleShadow = projectCollinearWaterShadow({
      id: 'east_maple_shadow',
      lightPos: eastLanternPos,
      isDirectional: false,
      occluderPos: fallenMaplePos,
      occluderTopY: 1.68,
      halfWidth: 0.66,
      minLen: 2.45,
      maxLen: 2.85,
      startOffset: -0.38,
      active: true,
    });

    return {
      sunPos,
      westZiplineStart,
      westZiplineEnd,
      westLanternPos,
      westBoulderPos,
      eastZiplineStart,
      eastZiplineEnd,
      eastLanternPos,
      fallenMaplePos,
      waterShadows: [westRockShadow, eastMapleShadow],
      wallStairs: [],
      interactables: [
        {
          id: 'mid_stone_lock',
          label: state.westLocked ? '定影石扣（已锁定西灯）' : '踩下溪心定影石扣 [E]',
          pos: [0.0, 0.18, 0.0],
          radius: 1.15,
          active: state.westLocked,
        },
      ],
      goal: { pos: [2.35, 0.58, -4.15], radius: 1.05, label: '北岸古亭灯台' },
    };
  }

  // 3-3: 阁·冰窗照壁（机制 B：真实 3D 冰裂纹双扇花窗投射竖直宋式白粉照壁墨影石阶）
  // 照壁前立面位于 z = -2.38，面向 +Z（正对 45° 镜头，零遮挡！），水榭花窗廊位于 z = +1.45
  const wallZ = -2.38;
  const winZ = 1.45;
  const dzWinToWall = wallZ - winZ; // -3.83m

  // 斜阳从南偏东照射左扇花窗 W_L(-0.72, 1.15, +1.45) -> 白粉照壁 z = -2.38
  // 当 sunT = 0.74 时，xHit1 = -1.275（精准对齐西段照壁 [-2.55, 0.00]，由 Y=0.45 升至挑石台 Y=1.25）
  const sunYaw = lerp(0.42, -0.34, state.sunT); // horizontal ray angle relative to -Z
  const sunElev = 0.44;
  const R = 22.0;
  const sunPos = [
    -Math.sin(sunYaw) * Math.cos(sunElev) * R,
    Math.sin(sunElev) * R,
    Math.cos(sunYaw) * Math.cos(sunElev) * R,
  ];
  const leftWinCenter = [-0.72, 1.15, winZ];
  const xHit1 = leftWinCenter[0] + Math.tan(sunYaw) * Math.abs(dzWinToWall);
  const b1Aligned = state.leftWinOpen && Math.abs(xHit1 - (-1.275)) <= 0.44;

  // 阁内朱砂宫灯沿南水榭横梁 (z = +2.65, y = 1.08) 横移，照射右扇花窗 W_R(+0.72, 1.24, +1.45) -> 白粉照壁 z = -2.38
  const galLanternZ = 2.65;
  const galLanternPos = [lerp(1.18, 0.34, state.lanternT), 1.08, galLanternZ];
  const rightWinCenter = [0.72, 1.24, winZ];
  const mag = (galLanternZ - wallZ) / (galLanternZ - winZ); // 5.03 / 1.20 = 4.1917x
  const xHit2 = galLanternPos[0] + (rightWinCenter[0] - galLanternPos[0]) * mag;
  const b2Aligned = state.rightWinOpen && Math.abs(xHit2 - 1.275) <= 0.46;

  const stairB1 = {
    id: 'wall_stair_left',
    windowSide: 'left',
    open: state.leftWinOpen,
    aligned: b1Aligned,
    projectedCenterX: xHit1,
    xStart: -2.55,
    xEnd: 0.0,
    yStart: 0.45,
    yEnd: 1.25,
    wallZ,
    walkZMin: -2.42,
    walkZMax: -1.78,
    walkZCenter: -2.14,
  };

  const stairB2 = {
    id: 'wall_stair_right',
    windowSide: 'right',
    open: state.rightWinOpen,
    aligned: b2Aligned,
    projectedCenterX: xHit2,
    xStart: 0.0,
    xEnd: 2.55,
    yStart: 1.25,
    yEnd: 2.05,
    wallZ,
    walkZMin: -2.42,
    walkZMax: -1.78,
    walkZCenter: -2.14,
  };

  return {
    sunPos,
    galLanternPos,
    leftWinCenter,
    rightWinCenter,
    waterShadows: [],
    wallStairs: [stairB1, stairB2],
    corbelPlatform: { xMin: -0.46, xMax: 0.46, zMin: -2.42, zMax: -1.72, y: 1.25 },
    interactables: [
      {
        id: 'window_left_toggle',
        label: state.leftWinOpen ? '左扇花窗（已推开）' : '推开左扇冰裂花窗 [E]',
        pos: [-1.15, 0.45, 0.95],
        radius: 1.6,
        active: state.leftWinOpen,
      },
      {
        id: 'window_right_toggle',
        label: state.rightWinOpen ? '右扇花窗（已推开）' : '推开右扇冰裂花窗 [E]',
        pos: [0.65, 0.45, 0.95],
        radius: 1.6,
        active: state.rightWinOpen,
      },
    ],
    goal: { pos: [4.05, 2.05, -1.95], radius: 1.05, label: '水阁高门' },
  };
}

/**
 * 基础山谷地形高度（不含水面凝实影与照壁墨影阶）
 */
export function baseTerrainHeight(levelId, x, z) {
  if (levelId === '3-1') {
    // 1) 中洲礁石岛 (中心 -0.05, -0.15, 半径 ~1.22m，精巧溪心礁洲)
    const dIsland = Math.hypot((x + 0.05) * 0.95, (z + 0.15) * 0.92);
    if (dIsland < 1.24) {
      return lerp(0.30, 0.04, smoothstep(dIsland, 0.78, 1.24));
    }
    // 2) 蜿蜒西岸古道：在渡口 z in [0.35, 2.25] 处探出青石埠头至 x = -3.95，其余河湾退至 x = -5.15
    const westJettyBulge = Math.exp(-Math.pow((z - 1.18) / 0.92, 2)) * 1.25;
    const westShoreX = -5.18 + westJettyBulge;
    if (x <= westShoreX) {
      const t = smoothstep(westShoreX - x, 0.0, 2.4);
      return 0.05 + t * 0.76 + Math.sin(x * 0.6 + z * 0.5) * 0.05;
    }
    // 3) 蜿蜒东岸古道石阶：在 z in [0.65, +2.25] 处探出渡口石阶至 x = +4.18，其余河湾退至 x = +5.32
    const eastJettyBulge = Math.exp(-Math.pow((z - 1.48) / 0.88, 2)) * 1.15;
    const eastShoreX = 5.32 - eastJettyBulge;
    if (x >= eastShoreX) {
      const t = smoothstep(x - eastShoreX, 0.0, 2.5);
      return 0.05 + t * 0.86 + Math.cos(x * 0.5 - z * 0.5) * 0.05;
    }
    // 其余为 4.8m+ 蜿蜒浅秋溪河床 (< 0)
    return -0.28 + Math.sin(x * 1.7 + z * 1.4) * 0.04;
  }

  if (levelId === '3-2') {
    // 溪心定影石墩 (0, 0) + 东北侧倒伏枯枫根礁 (0.36, -0.38)
    const dPier = Math.hypot(x, z);
    if (dPier < 0.78) {
      return lerp(0.18, 0.04, smoothstep(dPier, 0.48, 0.78));
    }
    const dMapleShoal = Math.hypot(x - 0.36, z + 0.36);
    if (dMapleShoal < 0.46) {
      return 0.06;
    }
    // 蜿蜒南岸：在西渡口 x in [-2.4, -0.8] 处探出石埠至 z = 2.95，其余退至 z = 3.85
    const southBulge = Math.exp(-Math.pow((x + 1.55) / 0.95, 2)) * 0.92;
    const southShoreZ = 3.85 - southBulge;
    if (z >= southShoreZ) {
      const t = smoothstep(z - southShoreZ, 0.0, 2.3);
      return 0.05 + t * 0.72 + Math.sin(x * 0.55 + z * 0.45) * 0.05;
    }
    // 蜿蜒北岸：在东渡口 x in [1.15, 2.85] 处探出石阶至 z = -2.95，其余退至 z = -3.88
    const northBulge = Math.exp(-Math.pow((x - 2.02) / 0.95, 2)) * 0.95;
    const northShoreZ = -3.88 + northBulge;
    if (z <= northShoreZ) {
      const t = smoothstep(northShoreZ - z, 0.0, 2.4);
      return 0.05 + t * 0.78 + Math.cos(x * 0.5 + z * 0.6) * 0.05;
    }
    return -0.30 + Math.sin(x * 1.6 - z * 1.5) * 0.04;
  }

  // 3-3: 西崖起点台 + 南侧临溪花窗廊桥 + 东崖高阁台 + 中央断崖溪涧
  // 东崖水阁高台 (x >= 2.50, z in [-3.4, 0.8]) -> Y = 2.05
  if (x >= 2.50 && z >= -3.45 && z <= 0.85) {
    return 2.05;
  }
  // 西崖起点石台 (x in [-6.2, -2.50], z in [-2.45, 1.75]) -> Y = 0.45
  if (x >= -6.2 && x <= -2.50 && z >= -2.45 && z <= 1.75) {
    return 0.45;
  }
  // 南侧临溪花窗观景木廊 (z in [0.45, 1.85], x in [-3.4, 1.8]) -> Y = 0.45
  if (z >= 0.45 && z <= 1.85 && x >= -3.4 && x <= 1.8) {
    return 0.45;
  }
  // 两侧远山外坡（仅供视觉，不可行走区）
  if (Math.abs(x) > 6.2 || z > 3.2) {
    return 0.65 + (Math.max(0, Math.abs(x) - 6.2) + Math.max(0, z - 3.2)) * 0.35;
  }
  // 断栈下方浅秋涧
  return -0.34 + Math.sin(x * 1.8 + z * 1.5) * 0.04;
}

/**
 * 判断世界坐标 (x, z) 在当前关卡与机关状态下是否可落脚行走，并返回精确落脚高度 Y
 */
export function querySurfaceAt(state, x, z, optics = null) {
  const op = optics || computeLevelOptics(state);
  const lv = state.levelId;

  if (lv === '3-1') {
    if (x < -7.2 || x > 7.2 || z < -4.8 || z > 4.8) return { walkable: false, y: 0, kind: 'bounds' };
    // 避开中洲古亭中心柱础死角，但周围岛面畅通
    const th = baseTerrainHeight('3-1', x, z);
    if (th >= 0.03) return { walkable: true, y: th, kind: 'land' };
    for (const sh of op.waterShadows) {
      if (isPointOnFlatShadow(x, z, sh)) {
        return { walkable: true, y: WATER_SHADOW_Y, kind: 'water_shadow', shadowId: sh.id };
      }
    }
    return { walkable: false, y: th, kind: 'water' };
  }

  if (lv === '3-2') {
    if (x < -6.6 || x > 6.6 || z < -5.8 || z > 5.8) return { walkable: false, y: 0, kind: 'bounds' };
    const th = baseTerrainHeight('3-2', x, z);
    if (th >= 0.03) return { walkable: true, y: th, kind: 'land' };
    for (const sh of op.waterShadows) {
      if (isPointOnFlatShadow(x, z, sh)) {
        return { walkable: true, y: WATER_SHADOW_Y, kind: 'water_shadow', shadowId: sh.id };
      }
    }
    return { walkable: false, y: th, kind: 'water' };
  }

  // 3-3: 阁·冰窗照壁
  if (x < -5.8 || x > 5.8 || z < -2.42 || z > 1.80) return { walkable: false, y: 0, kind: 'bounds' };
  // 花窗矮墙实体阻挡线 (z > 1.25 且 x > -2.1)
  if (z > 1.25 && x > -2.15) return { walkable: false, y: 0.45, kind: 'window_wall' };

  // 1) 照壁中段实体挑石台 (x in [-0.46, 0.46], z in [-2.42, -1.72]) -> Y = 1.25
  const cb = op.corbelPlatform;
  if (x >= cb.xMin && x <= cb.xMax && z >= cb.zMin && z <= cb.zMax) {
    return { walkable: true, y: cb.y, kind: 'corbel_stone' };
  }

  // 2) 照壁墨影石阶 B1 & B2（严格贴合白粉照壁 z in [-2.42, -1.78]，零悬空！）
  for (const st of op.wallStairs) {
    if (st.aligned && x >= st.xStart - 0.16 && x <= st.xEnd + 0.16 && z >= st.walkZMin && z <= st.walkZMax) {
      const t = clamp((x - st.xStart) / Math.max(1e-5, st.xEnd - st.xStart), 0, 1);
      // 模拟 6 级宋式石阶微踏面感，且平滑连续方便角色贴墙稳步拾级而上
      const stepQuant = Math.round(t * 6) / 6;
      const smoothY = lerp(st.yStart, st.yEnd, lerp(t, stepQuant, 0.35));
      return { walkable: true, y: smoothY, kind: 'wall_shadow_stair', shadowId: st.id };
    }
  }

  // 3) 东崖高阁石台 (x >= 2.50) 与 西崖起点石台 / 南侧花窗木廊 (Y = 0.45)
  if (x >= 2.46 && z >= -3.1 && z <= 0.65) {
    return { walkable: true, y: 2.05, kind: 'east_high_terrace' };
  }
  if (x <= -2.46 && z >= -2.42 && z <= 1.75) {
    return { walkable: true, y: 0.45, kind: 'west_terrace' };
  }
  if (z >= 0.48 && z <= 1.25 && x >= -3.3 && x <= 1.65) {
    return { walkable: true, y: 0.45, kind: 'window_gallery' };
  }

  return { walkable: false, y: -0.34, kind: 'gorge' };
}

/**
 * 检查两点之间直线段是否每一步都可连续落脚行走（且高度无断崖跳变 <= 0.55m）
 */
export function canTraverseSegment(state, x0, z0, x1, z1, optics = null) {
  const op = optics || computeLevelOptics(state);
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(4, Math.ceil(dist / 0.22));
  let prev = querySurfaceAt(state, x0, z0, op);
  if (!prev.walkable) return false;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cur = querySurfaceAt(state, lerp(x0, x1, t), lerp(z0, z1, t), op);
    if (!cur.walkable) return false;
    if (Math.abs(cur.y - prev.y) > 0.55) return false;
    prev = cur;
  }
  return true;
}

/**
 * 在当前状态下做 2D 网格连通性搜索，供点击自动寻路与 BFS 物理连通性严格校验！
 */
export function findWalkablePath(state, startX, startZ, goalX, goalZ) {
  const op = computeLevelOptics(state);
  const step = 0.34;
  const xMin = -6.2, xMax = 6.2, zMin = -4.6, zMax = 4.6;
  const cols = Math.round((xMax - xMin) / step) + 1;
  const rows = Math.round((zMax - zMin) / step) + 1;

  const toCell = (x, z) => [
    clamp(Math.round((x - xMin) / step), 0, cols - 1),
    clamp(Math.round((z - zMin) / step), 0, rows - 1),
  ];
  const toWorld = (cx, cz) => [xMin + cx * step, zMin + cz * step];

  const [scx, scz] = toCell(startX, startZ);
  const [gcx, gcz] = toCell(goalX, goalZ);

  const goalSurf = querySurfaceAt(state, goalX, goalZ, op);
  const [gwx, gwz] = toWorld(gcx, gcz);
  const goalCellSurf = querySurfaceAt(state, gwx, gwz, op);
  if (!goalSurf.walkable && !goalCellSurf.walkable) return null;

  const key = (cx, cz) => cz * cols + cx;
  const startK = key(scx, scz);
  const visited = new Set([startK]);
  const parent = new Map();
  const yCache = new Map();

  const getCellSurf = (cx, cz) => {
    const k = key(cx, cz);
    if (yCache.has(k)) return yCache.get(k);
    const [wx, wz] = toWorld(cx, cz);
    const s = querySurfaceAt(state, wx, wz, op);
    yCache.set(k, s);
    return s;
  };

  const startSurf = querySurfaceAt(state, startX, startZ, op);
  yCache.set(startK, startSurf.walkable ? startSurf : getCellSurf(scx, scz));
  if (!yCache.get(startK).walkable) return null;

  const queue = [[scx, scz]];
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];

  let reachedK = null;
  let head = 0;
  while (head < queue.length) {
    const [cx, cz] = queue[head++];
    const curK = key(cx, cz);
    const [wx, wz] = toWorld(cx, cz);
    if ((cx === gcx && cz === gcz) || Math.hypot(wx - goalX, wz - goalZ) <= step * 1.15) {
      const curSurf = getCellSurf(cx, cz);
      if (!goalSurf.walkable || Math.abs(curSurf.y - goalSurf.y) <= 0.55) {
        reachedK = curK;
        break;
      }
    }
    const curSurf = getCellSurf(cx, cz);
    for (const [dx, dz] of dirs) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nk = key(nx, nz);
      if (visited.has(nk)) continue;
      const nSurf = getCellSurf(nx, nz);
      if (!nSurf.walkable) continue;
      if (Math.abs(nSurf.y - curSurf.y) > 0.52) continue;
      visited.add(nk);
      parent.set(nk, curK);
      queue.push([nx, nz]);
    }
  }

  if (reachedK === null) return null;

  const rawPts = [];
  let cur = reachedK;
  while (cur !== undefined && cur !== startK) {
    const cx = cur % cols;
    const cz = Math.floor(cur / cols);
    rawPts.push(toWorld(cx, cz));
    cur = parent.get(cur);
  }
  rawPts.reverse();
  if (goalSurf.walkable) rawPts.push([goalX, goalZ]);

  // 路径拉直平滑（String-pulling），保证角色沿水影/照壁中线自然顺滑迈步
  const full = [[startX, startZ], ...rawPts];
  const smooth = [full[0]];
  let anchorIdx = 0;
  while (anchorIdx < full.length - 1) {
    let furthest = anchorIdx + 1;
    for (let j = full.length - 1; j > anchorIdx + 1; j--) {
      if (canTraverseSegment(state, full[anchorIdx][0], full[anchorIdx][1], full[j][0], full[j][1], op)) {
        furthest = j;
        break;
      }
    }
    smooth.push(full[furthest]);
    anchorIdx = furthest;
  }
  return smooth.slice(1);
}

/* ============================================================================
 * 纯逻辑状态空间 BFS 求解器 + 零不可逆死锁形式化验证器
 * ============================================================================ */

function getDiscreteLevelSpec(levelId) {
  if (levelId === '3-1') {
    const zones = {
      west_bank: [-4.65, 1.25],
      mid_island: [-0.20, 0.12],
      east_goal: [5.45, 1.15],
    };
    const sunStops = [0.12, 0.28, 0.80];
    return {
      initialNode: { zone: 'west_bank', sunIdx: 0, lit: false },
      isGoal: (n) => n.zone === 'east_goal',
      encode: (n) => `${n.zone}|s${n.sunIdx}|l${n.lit ? 1 : 0}`,
      toState: (n) => ({
        levelId: '3-1',
        sunT: sunStops[n.sunIdx],
        islandLanternLit: n.lit,
        playerX: zones[n.zone][0],
        playerZ: zones[n.zone][1],
      }),
      neighbors(node, toStateFn) {
        const out = [];
        const st = toStateFn(node);
        // 1. 调节斜阳方位滑杆（在陆地/中洲/东岸均可自由调节）
        for (let si = 0; si < sunStops.length; si++) {
          if (si !== node.sunIdx) {
            out.push({
              action: `sunT=${sunStops[si]}`,
              next: { ...node, sunIdx: si },
            });
          }
        }
        // 2. 在中洲礁石岛按 E 点亮/切换挑杆朱砂宫灯
        if (node.zone === 'mid_island' && !node.lit) {
          out.push({
            action: 'press_E_light_island_lantern',
            next: { ...node, lit: true },
          });
        }
        // 3. 真实物理网格连通性校验跨区行走（零硬编码假边，完全由 3D 光学水影连通性决定！）
        for (const [zName, [gx, gz]] of Object.entries(zones)) {
          if (zName === node.zone) continue;
          const path = findWalkablePath(st, st.playerX, st.playerZ, gx, gz);
          if (path && path.length > 0) {
            out.push({
              action: `walk_to_${zName}`,
              next: { ...node, zone: zName },
            });
          }
        }
        return out;
      },
    };
  }

  if (levelId === '3-2') {
    const zones = {
      south_bank: [-1.65, 3.55],
      mid_pier: [0.0, 0.0],
      north_goal: [2.35, -4.15],
    };
    const westStops = [0.16, 0.78];
    const eastStops = [0.14, 0.78];
    return {
      initialNode: { zone: 'south_bank', wIdx: 0, eIdx: 0, locked: false },
      isGoal: (n) => n.zone === 'north_goal',
      encode: (n) => `${n.zone}|w${n.wIdx}|e${n.eIdx}|k${n.locked ? 1 : 0}`,
      toState: (n) => ({
        levelId: '3-2',
        westT: westStops[n.wIdx],
        eastT: eastStops[n.eIdx],
        westLocked: n.locked,
        playerX: zones[n.zone][0],
        playerZ: zones[n.zone][1],
      }),
      neighbors(node, toStateFn) {
        const out = [];
        const st = toStateFn(node);
        // 1. 未锁扣时滑移西溜索
        if (!node.locked) {
          for (let wi = 0; wi < westStops.length; wi++) {
            if (wi !== node.wIdx) {
              out.push({
                action: `slide_west_zipline=${westStops[wi]}`,
                next: { ...node, wIdx: wi },
              });
            }
          }
        }
        // 2. 踩下定影石扣锁定西灯并解开东索竹栓后，滑移东溜索
        if (node.locked) {
          for (let ei = 0; ei < eastStops.length; ei++) {
            if (ei !== node.eIdx) {
              out.push({
                action: `slide_east_zipline=${eastStops[ei]}`,
                next: { ...node, eIdx: ei },
              });
            }
          }
        }
        // 3. 在溪心石墩按 E 踩下/松开定影石扣
        if (node.zone === 'mid_pier') {
          out.push({
            action: node.locked ? 'press_E_unlock_stone_buckle' : 'press_E_lock_stone_buckle',
            next: node.locked ? { ...node, locked: false, eIdx: 0 } : { ...node, locked: true },
          });
        }
        // 4. 真实物理水影网格连通性跨区行走
        for (const [zName, [gx, gz]] of Object.entries(zones)) {
          if (zName === node.zone) continue;
          const path = findWalkablePath(st, st.playerX, st.playerZ, gx, gz);
          if (path && path.length > 0) {
            out.push({
              action: `walk_to_${zName}`,
              next: { ...node, zone: zName },
            });
          }
        }
        return out;
      },
    };
  }

  if (levelId === '3-3') {
    const zones = {
      west_terrace: [-2.85, -2.10],
      wall_corbel: [0.0, -2.12],
      east_gate_goal: [4.05, -1.95],
    };
    const sunStops = [0.18, 0.74];
    const lanStops = [0.15, 0.76];
    return {
      initialNode: { zone: 'west_terrace', lw: false, rw: false, sIdx: 0, lIdx: 0 },
      isGoal: (n) => n.zone === 'east_gate_goal',
      encode: (n) => `${n.zone}|lw${n.lw ? 1 : 0}|rw${n.rw ? 1 : 0}|s${n.sIdx}|l${n.lIdx}`,
      toState: (n) => ({
        levelId: '3-3',
        sunT: sunStops[n.sIdx],
        leftWinOpen: n.lw,
        rightWinOpen: n.rw,
        lanternT: lanStops[n.lIdx],
        playerX: zones[n.zone][0],
        playerZ: zones[n.zone][1],
      }),
      neighbors(node, toStateFn) {
        const out = [];
        const st = toStateFn(node);
        // 1. 推开/合拢左扇花窗、右扇花窗
        out.push({ action: `toggle_left_window=${!node.lw}`, next: { ...node, lw: !node.lw } });
        out.push({ action: `toggle_right_window=${!node.rw}`, next: { ...node, rw: !node.rw } });
        // 2. 调节斜阳方位与阁内宫灯移位
        for (let si = 0; si < sunStops.length; si++) {
          if (si !== node.sIdx) out.push({ action: `sunT=${sunStops[si]}`, next: { ...node, sIdx: si } });
        }
        for (let li = 0; li < lanStops.length; li++) {
          if (li !== node.lIdx) out.push({ action: `lanternT=${lanStops[li]}`, next: { ...node, lIdx: li } });
        }
        // 3. 真实物理照壁墨影石阶连通性行走（可一段走到底，也可中途停驻挑石台）
        for (const [zName, [gx, gz]] of Object.entries(zones)) {
          if (zName === node.zone) continue;
          const path = findWalkablePath(st, st.playerX, st.playerZ, gx, gz);
          if (path && path.length > 0) {
            out.push({ action: `walk_to_${zName}`, next: { ...node, zone: zName } });
          }
        }
        return out;
      },
    };
  }

  throw new Error(`Unsupported levelId: ${levelId}`);
}

export function solveLevelBFS(levelId) {
  const spec = getDiscreteLevelSpec(levelId);
  const startKey = spec.encode(spec.initialNode);

  // 1. 完整前向可达图枚举 + 最短 BFS 解路径
  const nodesByKey = new Map([[startKey, spec.initialNode]]);
  const adj = new Map();
  const revAdj = new Map();
  const parent = new Map();
  const queue = [startKey];
  let shortestGoalKey = null;

  let head = 0;
  while (head < queue.length) {
    const k = queue[head++];
    const node = nodesByKey.get(k);
    if (shortestGoalKey === null && spec.isGoal(node)) {
      shortestGoalKey = k;
    }
    const edges = spec.neighbors(node, spec.toState);
    adj.set(k, []);
    for (const e of edges) {
      const nk = spec.encode(e.next);
      adj.get(k).push({ to: nk, action: e.action });
      if (!revAdj.has(nk)) revAdj.set(nk, []);
      revAdj.get(nk).push(k);
      if (!nodesByKey.has(nk)) {
        nodesByKey.set(nk, e.next);
        parent.set(nk, { from: k, action: e.action });
        queue.push(nk);
      }
    }
  }

  if (!shortestGoalKey) {
    return { levelId, solvable: false, steps: -1, actions: [], reachableStates: nodesByKey.size, deadlockStates: nodesByKey.size };
  }

  const actions = [];
  let cur = shortestGoalKey;
  while (cur !== startKey) {
    const p = parent.get(cur);
    actions.push(p.action);
    cur = p.from;
  }
  actions.reverse();

  // 2. 反向 BFS 形式化检验：是否所有前向可达状态均能到达某个通关状态（0 不可逆死锁）
  const goalKeys = [];
  for (const [k, n] of nodesByKey.entries()) {
    if (spec.isGoal(n)) goalKeys.push(k);
  }
  const canReachGoal = new Set(goalKeys);
  const rQueue = [...goalKeys];
  let rHead = 0;
  while (rHead < rQueue.length) {
    const k = rQueue[rHead++];
    for (const prevK of revAdj.get(k) || []) {
      if (!canReachGoal.has(prevK)) {
        canReachGoal.add(prevK);
        rQueue.push(prevK);
      }
    }
  }
  const deadlockStates = nodesByKey.size - canReachGoal.size;

  return {
    levelId,
    solvable: true,
    steps: actions.length,
    inTargetRange3To6: actions.length >= 3 && actions.length <= 6,
    actions,
    reachableStates: nodesByKey.size,
    deadlockStates,
  };
}

export function solveAllAutumnLevels() {
  return CHAPTER_META.levels.map((lv) => solveLevelBFS(lv.id));
}
