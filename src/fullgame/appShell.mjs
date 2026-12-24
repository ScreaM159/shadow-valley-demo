/**
 * 《影谷长卷》Stage 2 统一完整流程总装外壳 (`src/fullgame/appShell.mjs`)
 *
 * 职责：
 *  1. 统管开篇宣纸卷轴封面、极简可折叠顶部水墨印章栏（<= 38px 零遮挡）、原生 <dialog> 十二关印匣；
 *  2. 按季动态流式加载 (`import()`) 五大章节模块，切卷前必先干净 `unmount()` 旧章节释放 GPU 缓冲与事件；
 *  3. 1.5 秒诗意跨季过场卷幕（后台异步卸载旧卷 & 预挂载下一卷，点击或按空格可即刻跳过）；
 *  4. 收集并持久化玩家四季真实足迹 `trailsBySeason` 与已通关朱砂勾印 `completedLevels`，无缝汇入终幕狼毫回放，
 *     并实现终幕 `onJumpSeason(seasonId)` 重游任意一卷；
 *  5. 联动 `ambientAudio.mjs` 四季柔和衔接声景与全局画质切换 (`smooth` / `fine`)。
 */

import { createAmbientAudio } from './ambientAudio.mjs';

const STORAGE_KEY_PROGRESS = 'shadow_valley_fullgame_progress_v1';
const ASSET_BASE = new URL('../../assets', import.meta.url).pathname.replace(/\/+$/, '') || '/assets';

export const SEASON_CATALOG = Object.freeze([
  Object.freeze({
    id: 'spring',
    sealChar: '春',
    title: '卷一 · 早春',
    perspective: '2D 宋画水墨横卷 · 拨云移日借松影渡涧',
    homage: '致敬 北宋 · 郭熙《早春图》 / 范宽《溪山行旅》',
    loader: () => import('./spring/springChapter.mjs'),
    levels: Object.freeze([
      Object.freeze({ id: '1-1', name: '序·落笔初晴' }),
      Object.freeze({ id: '1-2', name: '涧·双松叠影' }),
      Object.freeze({ id: '1-3', name: '崖·拨岚取灯' }),
    ]),
  }),
  Object.freeze({
    id: 'summer',
    sealChar: '夏',
    title: '卷二 · 夏夜',
    perspective: '60° 俯视 2.5D · 荷塘流萤与水面凝影',
    homage: '致敬 北宋 · 王希孟《千里江山图》',
    loader: () => import('./summer/summerChapter.mjs'),
    levels: Object.freeze([
      Object.freeze({ id: '2-1', name: '荷·萤引青莲' }),
      Object.freeze({ id: '2-2', name: '廊·冷暖双影' }),
      Object.freeze({ id: '2-3', name: '窟·转碑折月' }),
    ]),
  }),
  Object.freeze({
    id: 'autumn',
    sealChar: '秋',
    title: '卷三 · 早秋',
    perspective: '45° 斜俯真 3D · 秋涧古道与冰窗照壁',
    homage: '致敬 南宋 · 马远《寒江独钓图》',
    loader: () => import('./autumn/autumnChapter.mjs'),
    levels: Object.freeze([
      Object.freeze({ id: '3-1', name: '渡·秋涧舟影' }),
      Object.freeze({ id: '3-2', name: '索·隔溪双灯' }),
      Object.freeze({ id: '3-3', name: '阁·冰窗照壁' }),
    ]),
  }),
  Object.freeze({
    id: 'winter',
    sealChar: '冬',
    title: '卷四 · 冬夜',
    perspective: '第一人称真 3D · 朔雪寒林举灯夜行',
    homage: '致敬 北宋 · 范宽《雪景寒林图》',
    loader: () => import('./winter/winterChapter.mjs'),
    levels: Object.freeze([
      Object.freeze({ id: '4-1', name: '雪·举灯松影' }),
      Object.freeze({ id: '4-2', name: '薪·屏风定火' }),
      Object.freeze({ id: '4-3', name: '巅·雪屏归案' }),
    ]),
  }),
  Object.freeze({
    id: 'finale',
    sealChar: '归',
    title: '终幕 · 岁终归卷',
    perspective: '出画展轴 · 四季狼毫足迹回放与卷尾钤印',
    homage: '致敬 清 · 八大山人留白与宋画手卷',
    loader: () => import('./finale/finaleChapter.mjs'),
    levels: Object.freeze([
      Object.freeze({ id: 'end', name: '岁终归卷' }),
    ]),
  }),
]);

const SEASON_ORDER = SEASON_CATALOG.map((s) => s.id);
const SEASON_BY_ID = Object.fromEntries(SEASON_CATALOG.map((s) => [s.id, s]));

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function loadSavedProgress() {
  const empty = {
    completedLevels: [],
    trailsBySeason: { spring: [], summer: [], autumn: [], winter: [] },
    quality: 'smooth',
    muted: false,
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PROGRESS);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      completedLevels: Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [],
      trailsBySeason: {
        spring: Array.isArray(parsed.trailsBySeason?.spring) ? parsed.trailsBySeason.spring.slice(-96) : [],
        summer: Array.isArray(parsed.trailsBySeason?.summer) ? parsed.trailsBySeason.summer.slice(-96) : [],
        autumn: Array.isArray(parsed.trailsBySeason?.autumn) ? parsed.trailsBySeason.autumn.slice(-96) : [],
        winter: Array.isArray(parsed.trailsBySeason?.winter) ? parsed.trailsBySeason.winter.slice(-96) : [],
      },
      quality: parsed.quality === 'fine' ? 'fine' : 'smooth',
      muted: Boolean(parsed.muted),
    };
  } catch {
    return empty;
  }
}

function initFullgameShell() {
  const saved = loadSavedProgress();

  // DOM Elements
  const appEl = document.getElementById('sv-app');
  const topbarEl = document.getElementById('sv-topbar');
  const btnExpandTopbar = document.getElementById('btn-expand-topbar');
  const btnCollapseTopbar = document.getElementById('btn-collapse-topbar');
  const progressSealEl = document.getElementById('sv-progress-seal');
  const progressLabelEl = document.getElementById('sv-progress-label');
  const statusWhisperEl = document.getElementById('sv-status-whisper');

  const btnOpenLevels = document.getElementById('btn-open-levels');
  const btnResetLevel = document.getElementById('btn-reset-level');
  const btnQualityToggle = document.getElementById('btn-quality-toggle');
  const btnAudioToggle = document.getElementById('btn-audio-toggle');

  const stageEl = document.getElementById('chapter-stage');
  const coverEl = document.getElementById('sv-title-cover');
  const btnStartJourney = document.getElementById('btn-start-journey');
  const btnCoverQuality = document.getElementById('btn-cover-quality');
  const btnCoverLevels = document.getElementById('btn-cover-levels');
  const progressSummaryEl = document.getElementById('sv-progress-summary');

  const curtainEl = document.getElementById('sv-season-curtain');
  const curtainSealEl = document.getElementById('sv-curtain-seal');
  const curtainTitleEl = document.getElementById('sv-curtain-title');
  const curtainPerspectiveEl = document.getElementById('sv-curtain-perspective');
  const curtainHomageEl = document.getElementById('sv-curtain-homage');

  const sealDialog = document.getElementById('level-seal-dialog');
  const levelGridHost = document.getElementById('sv-level-grid-host');
  const btnReturnCover = document.getElementById('btn-return-cover');

  // Shell State
  let viewMode = 'cover'; // 'cover' | 'playing'
  let qualityMode = saved.quality;
  let topbarCollapsed = false;
  const completedLevels = new Set(saved.completedLevels);
  const trailsBySeason = {
    spring: [...saved.trailsBySeason.spring],
    summer: [...saved.trailsBySeason.summer],
    autumn: [...saved.trailsBySeason.autumn],
    winter: [...saved.trailsBySeason.winter],
  };

  const ambientAudio = createAmbientAudio({ initialMuted: saved.muted });
  const moduleCache = new Map();

  let activeSeasonId = null;
  let activeLevelIdx = 0;
  let activeLevelId = null;
  let activeChapter = null;
  let switchToken = 0;
  let isManualSwitch = false;
  let mountCount = 0;
  let unmountCount = 0;
  let lastStatusText = '';

  // Curtain skip coordination
  let isTransitioning = false;
  let skipCurtainResolver = null;

  function persistProgress() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY_PROGRESS,
        JSON.stringify({
          completedLevels: Array.from(completedLevels),
          trailsBySeason,
          quality: qualityMode,
          muted: ambientAudio.isMuted(),
        })
      );
    } catch {}
  }

  function countClearedPlayableLevels() {
    let n = 0;
    for (const s of SEASON_CATALOG) {
      if (s.id === 'finale') continue;
      for (const lv of s.levels) {
        if (completedLevels.has(lv.id)) n++;
      }
    }
    return n;
  }

  function syncQualityButtons() {
    const isFine = qualityMode === 'fine';
    btnQualityToggle.textContent = isFine ? '精细' : '流畅';
    btnQualityToggle.classList.toggle('is-active', isFine);
    btnCoverQuality.textContent = isFine
      ? '画质：精细高分（已启用）'
      : '画质：流畅 60FPS（推荐）';
  }

  function syncAudioButton() {
    const isMuted = ambientAudio.isMuted();
    btnAudioToggle.textContent = isMuted ? '静音' : '音韵';
    btnAudioToggle.classList.toggle('is-muted', isMuted);
  }

  function syncCoverSummary() {
    const cleared = countClearedPlayableLevels();
    progressSummaryEl.textContent = `已钤通关印 ${cleared} / 12 关`;
  }

  function syncTopbarVisibility() {
    if (viewMode === 'cover') {
      topbarEl.hidden = true;
      btnExpandTopbar.hidden = true;
      return;
    }
    topbarEl.hidden = topbarCollapsed;
    btnExpandTopbar.hidden = !topbarCollapsed;
  }

  function syncTopbarProgressLabel() {
    const seasonMeta = SEASON_BY_ID[activeSeasonId];
    if (!seasonMeta) return;
    const lvMeta = seasonMeta.levels[clamp(activeLevelIdx, 0, seasonMeta.levels.length - 1)] || seasonMeta.levels[0];
    progressSealEl.textContent = seasonMeta.sealChar;
    if (seasonMeta.id === 'finale') {
      progressLabelEl.textContent = `${seasonMeta.title}`;
    } else {
      progressLabelEl.textContent = `${seasonMeta.title}｜${lvMeta.id} ${lvMeta.name}`;
    }
  }

  /**
   * Normalize multi-team `onTrailPoint` payloads into smooth unit scroll coords `[uNorm, vNorm]`.
   */
  function recordNormalizedTrailPoint(seasonId, arg0, arg1) {
    if (!trailsBySeason[seasonId]) return;
    let uNorm = null;
    let vNorm = null;

    if (typeof arg0 === 'number' && typeof arg1 === 'number') {
      uNorm = clamp(arg0, 0.03, 0.97);
      vNorm = clamp(arg1, 0.20, 0.80);
    } else if (Array.isArray(arg0) && arg0.length >= 2) {
      uNorm = clamp(Number(arg0[0]), 0.03, 0.97);
      vNorm = clamp(Number(arg0[1]), 0.20, 0.80);
    } else if (arg0 && typeof arg0 === 'object') {
      const lvIdx = clamp(
        Number.isFinite(arg0.levelIdx)
          ? arg0.levelIdx
          : arg0.levelId
          ? Math.max(0, Number(String(arg0.levelId).split('-')[1] || 1) - 1)
          : activeLevelIdx,
        0,
        2
      );

      if (seasonId === 'spring') {
        const lu = Number.isFinite(arg0.u) ? arg0.u : clamp((Number(arg0.x) || 0) / 1344, 0, 1);
        const lv = Number.isFinite(arg0.v) ? arg0.v : clamp((Number(arg0.y) || 378) / 756, 0.2, 0.8);
        uNorm = 0.04 + ((lvIdx + clamp(lu, 0, 1)) / 3) * 0.92;
        vNorm = clamp(lv, 0.22, 0.78);
      } else if (seasonId === 'summer') {
        // Summer traverses East (u~0.85) -> West (u~0.14); invert u so scroll trail flows left-to-right
        const rawU = Number.isFinite(arg0.u) ? arg0.u : clamp((Number(arg0.x) || 672) / 1344, 0, 1);
        const lv = Number.isFinite(arg0.v) ? arg0.v : clamp((Number(arg0.y) || 378) / 756, 0.2, 0.8);
        uNorm = 0.04 + ((lvIdx + clamp(1 - rawU, 0, 1)) / 3) * 0.92;
        vNorm = clamp(lv, 0.22, 0.78);
      } else if (seasonId === 'autumn') {
        const localU = clamp(((Number(arg0.x) || 0) + 5.6) / 11.2, 0, 1);
        const localV = clamp(((Number(arg0.z) || 0) + 4.8) / 9.6, 0.22, 0.78);
        uNorm = 0.04 + ((lvIdx + localU) / 3) * 0.92;
        vNorm = localV;
      } else if (seasonId === 'winter') {
        // Winter already normalizes x in [0.03..0.97] across 3 levels and y in [0.18..0.82]
        uNorm = clamp(Number(arg0.x) || 0.5, 0.04, 0.96);
        vNorm = clamp(Number(arg0.y) || 0.5, 0.22, 0.78);
      }
    }

    if (!Number.isFinite(uNorm) || !Number.isFinite(vNorm)) return;
    const list = trailsBySeason[seasonId];
    const pt = [Number(uNorm.toFixed(4)), Number(vNorm.toFixed(4))];
    const last = list[list.length - 1];
    if (last && Math.hypot(last[0] - pt[0], last[1] - pt[1]) < 0.008) return;
    list.push(pt);
    if (list.length > 96) list.splice(0, list.length - 96);
    persistProgress();
  }

  /**
   * Cleanly unmount active chapter to guarantee 0 WebGL / DOM / RAF / Audio memory accumulation.
   */
  function unmountActiveChapter() {
    if (activeChapter) {
      try {
        activeChapter.unmount();
      } catch (err) {
        console.error('[appShell] Chapter unmount error:', err);
      }
      activeChapter = null;
      unmountCount++;
    }
    stageEl.innerHTML = '';
  }

  async function loadSeasonModule(seasonId) {
    if (moduleCache.has(seasonId)) return moduleCache.get(seasonId);
    const entry = SEASON_BY_ID[seasonId];
    if (!entry) throw new Error(`Unknown seasonId: ${seasonId}`);
    const mod = await entry.loader();
    moduleCache.set(seasonId, mod);
    return mod;
  }

  function renderLevelSealDialog() {
    levelGridHost.innerHTML = '';
    for (const season of SEASON_CATALOG) {
      const groupEl = document.createElement('section');
      groupEl.className = 'sv-season-group';

      const headEl = document.createElement('div');
      headEl.className = 'sv-season-group-head';
      headEl.innerHTML = `
        <span class="sv-season-group-title">${season.title}</span>
        <span class="sv-season-group-meta">${season.homage}</span>
      `;
      groupEl.appendChild(headEl);

      const rowEl = document.createElement('div');
      rowEl.className =
        season.levels.length === 1
          ? 'sv-season-levels-row sv-season-levels-row--single'
          : 'sv-season-levels-row';

      season.levels.forEach((lv, idx) => {
        const isCurrent = viewMode === 'playing' && activeSeasonId === season.id && activeLevelIdx === idx;
        const isCleared = completedLevels.has(lv.id);

        const card = document.createElement('button');
        card.type = 'button';
        card.className = `sv-level-card${isCurrent ? ' is-current' : ''}`;
        card.dataset.seasonId = season.id;
        card.dataset.levelIdx = String(idx);
        card.dataset.levelId = lv.id;

        card.innerHTML = `
          <div class="sv-level-card-main">
            <div class="sv-level-code">${lv.id === 'end' ? '终幕礼成' : `第 ${lv.id} 折`}</div>
            <div class="sv-level-name">${lv.name}</div>
          </div>
          <span class="sv-level-stamp${isCleared ? '' : ' is-pending'}">
            ${isCleared ? '✓ 已钤印' : '展卷'}
          </span>
        `;

        card.addEventListener('click', () => {
          if (sealDialog.open) {
            sealDialog.returnValue = `${season.id}:${idx}`;
            sealDialog.close();
          }
          switchToChapter(season.id, idx, { withCurtain: false });
        });
        rowEl.appendChild(card);
      });

      groupEl.appendChild(rowEl);
      levelGridHost.appendChild(groupEl);
    }
  }

  function openLevelSealDialog() {
    renderLevelSealDialog();
    if (!sealDialog.open) {
      sealDialog.showModal();
    }
  }

  /**
   * Core chapter mount & cross-season poetic curtain coordinator.
   */
  async function switchToChapter(seasonId, levelIdx = 0, { withCurtain = false, curtainDurationMs = 1500 } = {}) {
    const seasonMeta = SEASON_BY_ID[seasonId];
    if (!seasonMeta) return false;
    const clampedIdx = clamp(levelIdx | 0, 0, seasonMeta.levels.length - 1);
    const myToken = ++switchToken;

    // Enter playing shell layout immediately
    viewMode = 'playing';
    appEl.dataset.view = 'playing';
    coverEl.hidden = true;
    syncTopbarVisibility();

    // Update ambient soundscape immediately for smooth crossfade
    ambientAudio.setSeason(seasonId);

    // Same-season fast jump if not showing cross-season curtain?
    // NOTE: Task spec explicitly emphasizes clean `unmount()` to release VRAM before mounting target season & level;
    // doing clean unmount -> mount on cross-season (and jumpToLevel when already mounted in same season unless forced)
    // Wait: let's always unmount when switching across seasons, and if same season & activeChapter exists & !withCurtain,
    // `activeChapter.jumpToLevel(clampedIdx)` is instant & leak-free (or if not mounted, full mount).
    if (!withCurtain && activeChapter && activeSeasonId === seasonId) {
      isManualSwitch = true;
      activeLevelIdx = clampedIdx;
      activeLevelId = seasonMeta.levels[clampedIdx].id;
      syncTopbarProgressLabel();
      try {
        activeChapter.jumpToLevel(clampedIdx);
      } finally {
        isManualSwitch = false;
      }
      return true;
    }

    let curtainWaitPromise = Promise.resolve();
    if (withCurtain) {
      isTransitioning = true;
      curtainSealEl.textContent = seasonMeta.sealChar;
      curtainTitleEl.textContent = seasonMeta.title;
      curtainPerspectiveEl.textContent = seasonMeta.perspective;
      curtainHomageEl.textContent = seasonMeta.homage;
      curtainEl.hidden = false;
      // Trigger CSS fade-in on next frame
      requestAnimationFrame(() => {
        if (isTransitioning) curtainEl.classList.add('is-visible');
      });

      curtainWaitPromise = new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          skipCurtainResolver = null;
          resolve();
        };
        skipCurtainResolver = done;
        window.setTimeout(done, curtainDurationMs);
      });
    }

    // 1. Cleanly unmount old chapter right away to release GPU memory before loading next chapter!
    unmountActiveChapter();

    activeSeasonId = seasonId;
    activeLevelIdx = clampedIdx;
    activeLevelId = seasonMeta.levels[clampedIdx].id;
    syncTopbarProgressLabel();
    statusWhisperEl.textContent = `正在展卷载入 ${seasonMeta.title}…`;

    // 2. Stream-import target chapter module & mount target level in background
    const mod = await loadSeasonModule(seasonId);
    if (myToken !== switchToken) return false;

    isManualSwitch = true;
    const chapterInstance = mod.createChapter({
      container: stageEl,
      assetBase: ASSET_BASE,
      quality: qualityMode,
      trailsBySeason: {
        spring: [...trailsBySeason.spring],
        summer: [...trailsBySeason.summer],
        autumn: [...trailsBySeason.autumn],
        winter: [...trailsBySeason.winter],
      },
      onLevelChange: (a, b) => {
        if (myToken !== switchToken) return;
        let nextIdx = activeLevelIdx;
        if (typeof a === 'number') {
          nextIdx = clamp(a, 0, seasonMeta.levels.length - 1);
        } else if (a && typeof a === 'object' && Number.isFinite(a.levelIdx)) {
          nextIdx = clamp(a.levelIdx, 0, seasonMeta.levels.length - 1);
        }
        // If player naturally beat previous level inside the chapter, stamp previous level cleared!
        if (!isManualSwitch && nextIdx === activeLevelIdx + 1) {
          const prevLv = seasonMeta.levels[activeLevelIdx];
          if (prevLv) {
            completedLevels.add(prevLv.id);
            persistProgress();
            syncCoverSummary();
          }
        }
        activeLevelIdx = nextIdx;
        activeLevelId = seasonMeta.levels[nextIdx]?.id || b?.id || activeLevelId;
        syncTopbarProgressLabel();
      },
      onTrailPoint: (ptA, ptB) => {
        if (myToken !== switchToken) return;
        recordNormalizedTrailPoint(seasonId, ptA, ptB);
      },
      onStatusText: (txt) => {
        if (myToken !== switchToken || !txt) return;
        lastStatusText = String(txt);
        statusWhisperEl.textContent = lastStatusText;
      },
      onChapterComplete: () => {
        if (myToken !== switchToken) return;
        // Defer unmount & cross-season switch to next macrotask so active chapter's current RAF tick finishes cleanly
        window.setTimeout(() => {
          if (myToken !== switchToken) return;
          handleSeasonComplete(seasonId);
        }, 0);
      },
      onJumpSeason: (targetSeasonId) => {
        if (myToken !== switchToken) return;
        if (SEASON_BY_ID[targetSeasonId]) {
          window.setTimeout(() => {
            if (myToken !== switchToken) return;
            switchToChapter(targetSeasonId, 0, { withCurtain: true, curtainDurationMs: 1200 });
          }, 0);
        }
      },
    });

    activeChapter = chapterInstance;
    try {
      await chapterInstance.mount(clampedIdx);
      mountCount++;
    } finally {
      isManualSwitch = false;
    }

    if (myToken !== switchToken) {
      try { chapterInstance.unmount(); } catch {}
      return false;
    }

    // 3. Wait for remaining curtain display (unless already skipped by user) then fade out curtain
    if (withCurtain) {
      await curtainWaitPromise;
      if (myToken === switchToken) {
        curtainEl.classList.remove('is-visible');
        await new Promise((r) => window.setTimeout(r, 240));
        if (myToken === switchToken) {
          curtainEl.hidden = true;
          isTransitioning = false;
        }
      }
    }

    return true;
  }

  function handleSeasonComplete(finishedSeasonId) {
    const seasonMeta = SEASON_BY_ID[finishedSeasonId];
    if (!seasonMeta) return;

    // Stamp final level of this chapter (and current active level) as completed
    const lastLv = seasonMeta.levels[seasonMeta.levels.length - 1];
    if (lastLv) completedLevels.add(lastLv.id);
    if (activeLevelId) completedLevels.add(activeLevelId);
    persistProgress();
    syncCoverSummary();

    const curOrderIdx = SEASON_ORDER.indexOf(finishedSeasonId);
    if (curOrderIdx >= 0 && curOrderIdx < SEASON_ORDER.length - 1) {
      const nextSeasonId = SEASON_ORDER[curOrderIdx + 1];
      switchToChapter(nextSeasonId, 0, { withCurtain: true, curtainDurationMs: 1500 });
    }
  }

  function skipCurtainIfActive() {
    if (isTransitioning && typeof skipCurtainResolver === 'function') {
      skipCurtainResolver();
    }
  }

  function returnToTitleCover() {
    switchToken++;
    skipCurtainIfActive();
    curtainEl.classList.remove('is-visible');
    curtainEl.hidden = true;
    isTransitioning = false;

    unmountActiveChapter();
    activeSeasonId = null;
    activeLevelIdx = 0;
    activeLevelId = null;
    viewMode = 'cover';
    appEl.dataset.view = 'cover';
    coverEl.hidden = false;
    syncTopbarVisibility();
    syncCoverSummary();
    ambientAudio.setSeason('cover');
  }

  function resetCurrentLevel() {
    if (viewMode !== 'playing' || !activeChapter || isTransitioning) return;
    activeChapter.resetLevel();
    statusWhisperEl.textContent = `已重置本折画卷 (${activeLevelId || ''})`;
  }

  function toggleQualityMode() {
    qualityMode = qualityMode === 'fine' ? 'smooth' : 'fine';
    syncQualityButtons();
    if (activeChapter) {
      activeChapter.setQuality(qualityMode);
    }
    persistProgress();
    return qualityMode;
  }

  // --------------------------------------------------------------------------
  // UI & Global Event Bindings
  // --------------------------------------------------------------------------

  // Unlock WebAudio cleanly on first user interaction
  const unlockOnce = () => {
    ambientAudio.unlock();
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });

  // Cover actions
  btnStartJourney.addEventListener('click', () => {
    ambientAudio.unlock();
    switchToChapter('spring', 0, { withCurtain: false });
  });

  btnCoverQuality.addEventListener('click', () => {
    toggleQualityMode();
  });

  btnCoverLevels.addEventListener('click', () => {
    openLevelSealDialog();
  });

  document.querySelectorAll('[data-jump-season]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetSeason = btn.getAttribute('data-jump-season');
      ambientAudio.unlock();
      switchToChapter(targetSeason, 0, { withCurtain: false });
    });
  });

  // Topbar actions
  btnOpenLevels.addEventListener('click', () => {
    openLevelSealDialog();
  });

  btnResetLevel.addEventListener('click', () => {
    resetCurrentLevel();
  });

  btnQualityToggle.addEventListener('click', () => {
    toggleQualityMode();
  });

  btnAudioToggle.addEventListener('click', () => {
    ambientAudio.toggleMute();
    syncAudioButton();
    persistProgress();
  });

  btnCollapseTopbar.addEventListener('click', () => {
    topbarCollapsed = true;
    syncTopbarVisibility();
  });

  btnExpandTopbar.addEventListener('click', () => {
    topbarCollapsed = false;
    syncTopbarVisibility();
  });

  btnReturnCover.addEventListener('click', () => {
    if (sealDialog.open) sealDialog.close();
    returnToTitleCover();
  });

  // Reset dialog returnValue on close per Modern Web Guidance
  sealDialog.addEventListener('close', () => {
    sealDialog.returnValue = '';
  });

  // Progressive-enhancement fallback for <dialog closedby="any"> light-dismiss
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    sealDialog.addEventListener('click', (event) => {
      if (event.target !== sealDialog) return;
      const rect = sealDialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) sealDialog.close();
    });
  }

  // Curtain click-to-skip & global shortcuts (Space to skip curtain, R to reset level across all 5 chapters)
  curtainEl.addEventListener('click', () => {
    skipCurtainIfActive();
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (isTransitioning && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        skipCurtainIfActive();
        return;
      }
      if (sealDialog.open || viewMode !== 'playing' || isTransitioning) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

      if (e.code === 'KeyR') {
        e.preventDefault();
        e.stopImmediatePropagation();
        resetCurrentLevel();
      }
    },
    { capture: true }
  );

  // Initial render state
  syncQualityButtons();
  syncAudioButton();
  syncCoverSummary();
  syncTopbarVisibility();

  // Clean public orchestration & E2E inspection surface
  const shellApi = {
    catalog: SEASON_CATALOG,
    switchToChapter,
    returnToTitleCover,
    openLevelSealDialog,
    closeLevelSealDialog: () => {
      if (sealDialog.open) sealDialog.close();
    },
    resetCurrentLevel,
    toggleQualityMode,
    setQuality(mode) {
      if ((mode === 'fine' ? 'fine' : 'smooth') !== qualityMode) {
        toggleQualityMode();
      }
      return qualityMode;
    },
    toggleMute() {
      const m = ambientAudio.toggleMute();
      syncAudioButton();
      persistProgress();
      return m;
    },
    skipCurtain: skipCurtainIfActive,
    getActiveChapter: () => activeChapter,
    getAmbientAudio: () => ambientAudio,
    getTrailsBySeason: () => ({
      spring: [...trailsBySeason.spring],
      summer: [...trailsBySeason.summer],
      autumn: [...trailsBySeason.autumn],
      winter: [...trailsBySeason.winter],
    }),
    getState() {
      return {
        viewMode,
        isTransitioning,
        activeSeasonId,
        activeLevelIdx,
        activeLevelId,
        quality: qualityMode,
        muted: ambientAudio.isMuted(),
        audioState: ambientAudio.getDebugState(),
        topbarCollapsed,
        topbarHeightPx: topbarEl.hidden ? 0 : Math.round(topbarEl.getBoundingClientRect().height),
        dialogOpen: Boolean(sealDialog.open),
        completedLevels: Array.from(completedLevels),
        trailCounts: {
          spring: trailsBySeason.spring.length,
          summer: trailsBySeason.summer.length,
          autumn: trailsBySeason.autumn.length,
          winter: trailsBySeason.winter.length,
        },
        mountCount,
        unmountCount,
        lastStatusText,
        chapterDebug: activeChapter ? activeChapter.getDebugState() : null,
      };
    },
  };

  window.__FULLGAME_SHELL__ = shellApi;
  return shellApi;
}

initFullgameShell();
