/**
 * 《影谷长卷》v2 实时交互演示主入口 (`tools/preview/liveDemoEntryV2.mjs`)
 * Connects official Three.js r170 WebGL2 renderer, GLTFLoader, `liveAutumnV2`, `liveWinterV2`,
 * minimalist Song-ink & cinnabar-seal HUD, keyboard/mouse/touch controls, and live FPS readout.
 */

import * as THREE from '../../vendor/three.module.min.js';
import { GLTFLoader } from './GLTFLoader.mjs';
import { createLiveAutumnScene } from './liveAutumnV2.mjs';
import { createLiveWinterScene } from './liveWinterV2.mjs';

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function bootLiveDemo() {
  const canvas = document.getElementById('viewport');
  const loadingEl = document.getElementById('loadingOverlay');
  const loadStatusEl = document.getElementById('loadStatus');
  const fpsEl = document.getElementById('fpsReadout');

  const btnAutumn = document.getElementById('btnAutumn');
  const btnWinter = document.getElementById('btnWinter');
  const btnToggleHint = document.getElementById('btnToggleHint');
  const hintBox = document.getElementById('hintBox');
  const hintText = document.getElementById('hintText');

  const autumnControls = document.getElementById('autumnControls');
  const winterControls = document.getElementById('winterControls');
  const sunSlider = document.getElementById('sunSlider');
  const sunVal = document.getElementById('sunVal');
  const btnWindow = document.getElementById('btnWindow');
  const stormSlider = document.getElementById('stormSlider');
  const stormVal = document.getElementById('stormVal');
  const btnLantern = document.getElementById('btnLantern');

  const getSize = () => ({
    w: Math.max(320, window.innerWidth || 1280),
    h: Math.max(240, window.innerHeight || 720),
    dpr: Math.min(2, window.devicePixelRatio || 1),
  });

  const initSz = getSize();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(initSz.dpr);
  renderer.setSize(initSz.w, initSz.h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Parse all 8 inline opt GLBs once (shared across both scenes -> instant zero-stall switching!)
  const loader = new GLTFLoader();
  const rawMap = window.__OPT_GLBS__ || {};
  const keysList = [
    ['cliff_rock', '大斧劈皴奇岩'],
    ['wupeng_boat', '竹编乌篷舟'],
    ['pavilion', '飞檐水墨古亭'],
    ['water_pavilion_window', '宋式冰裂纹花窗'],
    ['palace_lantern', '六角朱砂宫灯'],
    ['pine_winter', '雪景寒林枯松'],
    ['bonfire_brazier', '古石篝火炉'],
    ['traveler_rigged', '3D 兜帽旅人'],
  ];
  const models = {};
  const t0 = performance.now();
  for (let i = 0; i < keysList.length; i++) {
    const [k, cn] = keysList[i];
    if (loadStatusEl) loadStatusEl.textContent = `展卷载入精模 (${i + 1}/${keysList.length}) · ${cn}…`;
    await new Promise((r) => setTimeout(r, 0));
    models[k] = await loader.parseAsync(base64ToArrayBuffer(rawMap[k]));
  }
  const loadMs = performance.now() - t0;

  if (loadStatusEl) loadStatusEl.textContent = '构筑早秋溪谷与冬夜暴雪双卷…';
  await new Promise((r) => setTimeout(r, 0));

  const autumnApp = createLiveAutumnScene(renderer, models, initSz.w, initSz.h, initSz.dpr);
  const winterApp = createLiveWinterScene(renderer, models, initSz.w, initSz.h, initSz.dpr);

  let activeMode = 'autumn';
  let activeApp = autumnApp;

  function applyModeUI(mode) {
    activeMode = mode;
    activeApp = mode === 'autumn' ? autumnApp : winterApp;
    renderer.toneMappingExposure = activeApp.getExposure();

    btnAutumn.classList.toggle('active', mode === 'autumn');
    btnWinter.classList.toggle('active', mode === 'winter');
    autumnControls.style.display = mode === 'autumn' ? 'flex' : 'none';
    winterControls.style.display = mode === 'winter' ? 'flex' : 'none';
    canvas.style.cursor = mode === 'autumn' ? 'pointer' : 'grab';

    hintText.innerHTML =
      mode === 'autumn'
        ? '<b>WASD / 方向键</b> 或 <b>左键点击地面/贴水影路</b> 移动旅人 · <b>右键或拖动</b> 环绕赏画 · <b>滚轮</b> 缩放'
        : '<b>WASD / 方向键</b> 雪道漫步 · <b>按住鼠标拖动</b> 环顾暴雪 · <b>E 键</b> 举灯前探扫动松影';
  }
  applyModeUI('autumn');

  // --- UI Event Bindings ---
  btnAutumn.addEventListener('click', () => applyModeUI('autumn'));
  btnWinter.addEventListener('click', () => applyModeUI('winter'));

  let hintCollapsed = false;
  btnToggleHint.addEventListener('click', () => {
    hintCollapsed = !hintCollapsed;
    hintBox.classList.toggle('collapsed', hintCollapsed);
    btnToggleHint.textContent = hintCollapsed ? '示' : '隐';
  });

  sunSlider.addEventListener('input', () => {
    const v = Number(sunSlider.value) / 100;
    sunVal.textContent = `${Math.round(v * 100)}%`;
    autumnApp.setSunProgress(v);
  });

  btnWindow.addEventListener('click', () => {
    const next = !autumnApp.getWindowOpen();
    autumnApp.setWindowOpen(next);
    btnWindow.textContent = next ? '合拢水阁花窗' : '推开水阁花窗';
    btnWindow.classList.toggle('lit', next);
  });
  // Sync initial button text (starts half-open ~45% -> pressing opens fully)
  autumnApp.setWindowOpen(false);
  btnWindow.textContent = '推开水阁花窗';

  stormSlider.addEventListener('input', () => {
    const v = Number(stormSlider.value) / 100;
    stormVal.textContent = `${Math.round(v * 100)}%`;
    winterApp.setStormIntensity(v);
  });

  function toggleLanternRaise() {
    const next = !winterApp.getLanternRaised();
    winterApp.setLanternRaised(next);
    btnLantern.textContent = next ? '收回宫灯 (E)' : '举灯前探 (E)';
    btnLantern.classList.toggle('lit', next);
  }
  btnLantern.addEventListener('click', toggleLanternRaise);

  // --- Keyboard Controls ---
  const keys = Object.create(null);
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys[e.code] = true;
    if (e.code === 'KeyE' && activeMode === 'winter' && !e.repeat) {
      toggleLanternRaise();
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; });

  // --- Pointer / Mouse / Touch Controls ---
  let dragging = false;
  let dragButton = 0;
  let downX = 0, downY = 0, lastX = 0, lastY = 0;
  let movedDist = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragButton = e.button;
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    movedDist = 0;
    canvas.setPointerCapture(e.pointerId);
    if (activeMode === 'winter') canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    movedDist += Math.hypot(dx, dy);

    if (activeMode === 'autumn') {
      if (dragButton === 2 || movedDist > 6) {
        autumnApp.orbitBy(dx, dy);
      }
    } else {
      winterApp.lookBy(dx, dy);
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    if (activeMode === 'winter') canvas.style.cursor = 'grab';
    if (activeMode === 'autumn' && dragButton === 0 && movedDist <= 6) {
      autumnApp.handleClick(e.clientX, e.clientY, canvas.getBoundingClientRect());
    }
  });
  canvas.addEventListener('wheel', (e) => {
    if (activeMode === 'autumn') {
      e.preventDefault();
      autumnApp.zoomBy(e.deltaY);
    }
  }, { passive: false });

  window.addEventListener('resize', () => {
    const s = getSize();
    renderer.setPixelRatio(s.dpr);
    renderer.setSize(s.w, s.h, false);
    autumnApp.resize(s.w, s.h, s.dpr);
    winterApp.resize(s.w, s.h, s.dpr);
  });

  // Hide loading overlay smoothly
  if (loadingEl) {
    loadingEl.classList.add('fade-out');
    setTimeout(() => { loadingEl.style.display = 'none'; }, 380);
  }

  // Main 60 FPS animation loop + rolling FPS / frame-time telemetry
  let lastNow = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let currentFps = 60;
  const recentFrameMs = [];

  function tick(now) {
    requestAnimationFrame(tick);
    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    const rStart = performance.now();
    activeApp.update(dt, keys);
    activeApp.render();
    const renderMs = performance.now() - rStart;
    recentFrameMs.push(renderMs);
    if (recentFrameMs.length > 60) recentFrameMs.shift();

    fpsAccum += rawDt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      if (fpsEl) fpsEl.textContent = `${currentFps} FPS`;
      fpsAccum = 0;
      fpsFrames = 0;
    }
  }

  // Render first crisp frame immediately before scheduling RAF
  activeApp.update(0.016, keys);
  activeApp.render();
  requestAnimationFrame(tick);

  // Diagnostic API for automated headless verification
  window.__SHADOW_VALLEY_V2_DEMO__ = {
    ready: true,
    threeRevision: THREE.REVISION,
    isWebGL2: renderer.capabilities.isWebGL2,
    loadMs: Number(loadMs.toFixed(1)),
    getMode: () => activeMode,
    setMode: (m) => applyModeUI(m),
    setSun: (v) => { sunSlider.value = Math.round(v * 100); sunSlider.dispatchEvent(new Event('input')); },
    toggleWindow: () => btnWindow.click(),
    setStorm: (v) => { stormSlider.value = Math.round(v * 100); stormSlider.dispatchEvent(new Event('input')); },
    toggleLantern: () => toggleLanternRaise(),
    pressKey: (code, down) => { keys[code] = Boolean(down); },
    clickCanvasFrac: (fx, fy) => {
      const r = canvas.getBoundingClientRect();
      autumnApp.handleClick(r.left + r.width * fx, r.top + r.height * fy, r);
    },
    lookWinter: (dx, dy) => winterApp.lookBy(dx, dy),
    getTelemetry: () => {
      const avgMs = recentFrameMs.length ? recentFrameMs.reduce((a, b) => a + b, 0) / recentFrameMs.length : 0;
      return {
        mode: activeMode,
        fps: currentFps,
        avgRenderMs: Number(avgMs.toFixed(2)),
        glError: renderer.getContext().getError(),
        autumn: autumnApp.getDebugState(),
        winter: winterApp.getDebugState(),
      };
    },
  };
}

bootLiveDemo().catch((err) => {
  console.error('[ShadowValleyV2DemoError]', err);
  const el = document.getElementById('loadStatus');
  if (el) el.textContent = `加载失败：${err?.message || err}`;
});
