#!/usr/bin/env node
/**
 * Standalone Offline Single-HTML Bundler for 《影谷长卷》 Node 2-v2 Live Interactive Demo:
 *   Output: `C:\Users\Administrator\Documents\shadow-valley\影谷_v2场景实机演示.html`
 *
 * Bundles:
 *  - Official Three.js r170 (`vendor/three.module.min.js`) + `GLTFLoader.mjs`
 *  - `liveAutumnV2.mjs` + `liveWinterV2.mjs` + `inkPostAndShaders.mjs` + `liveDemoEntryV2.mjs`
 *  - All 8 optimized `.glb` assets from `assets/models/opt/` inline as base64 payloads
 *  - Minimalist Song-ink & cinnabar-seal HUD (zero external fonts/CDNs/HTTP calls, instant `file:///` open!)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const requireCjs = createRequire(import.meta.url);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const OPT_DIR = path.join(ROOT_DIR, 'assets', 'models', 'opt');
const OUTPUT_HTML = path.join(ROOT_DIR, '影谷_v2场景实机演示.html');

function tryLoadEsbuild() {
  try { return requireCjs('esbuild'); } catch {}
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  for (const baseDir of [path.join(localAppData, 'npm-cache', '_npx'), path.join(os.homedir(), '.npm', '_npx')]) {
    if (!fs.existsSync(baseDir)) continue;
    for (const hashDir of fs.readdirSync(baseDir)) {
      const candidate = path.join(baseDir, hashDir, 'node_modules', 'esbuild');
      if (fs.existsSync(path.join(candidate, 'package.json'))) {
        try { return requireCjs(candidate); } catch {}
      }
    }
  }
  throw new Error('Could not locate esbuild');
}

async function main() {
  const esbuild = tryLoadEsbuild();
  const buildRes = await esbuild.build({
    entryPoints: [path.join(SCRIPT_DIR, 'liveDemoEntryV2.mjs')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    treeShaking: true,
    legalComments: 'none',
  });
  const jsBundle = buildRes.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');

  const glbKeys = [
    'cliff_rock', 'wupeng_boat', 'palace_lantern', 'pavilion',
    'water_pavilion_window', 'pine_winter', 'bonfire_brazier', 'traveler_rigged',
  ];
  const glbMap = {};
  let rawGlbBytes = 0;
  for (const k of glbKeys) {
    const p = path.join(OPT_DIR, `${k}.glb`);
    const buf = fs.readFileSync(p);
    rawGlbBytes += buf.length;
    glbMap[k] = buf.toString('base64');
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>《影谷长卷》v2 实时 3D 场景交互演示 — 早秋溪谷 & 冬夜暴雪</title>
<style>
  :root {
    --ink-bg: rgba(24, 27, 30, 0.72);
    --ink-border: rgba(235, 224, 202, 0.24);
    --xuan: #f2ead9;
    --xuan-dim: rgba(242, 234, 217, 0.74);
    --seal: #b93a28;
    --seal-glow: rgba(212, 74, 46, 0.45);
    --gold: #e6b668;
  }
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100dvh; overflow: hidden;
    background: #14181c; color: var(--xuan);
    font-family: "KaiTi", "STKaiti", "Songti SC", "Microsoft YaHei", serif;
  }
  #viewport { display: block; width: 100vw; height: 100dvh; touch-action: none; }

  /* Top-Left Minimalist Song-Ink & Cinnabar-Seal Switcher */
  .top-bar {
    position: fixed; top: max(14px, env(safe-area-inset-top)); left: max(16px, env(safe-area-inset-left));
    display: flex; align-items: center; gap: 8px; z-index: 20;
    background: var(--ink-bg); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    border: 1px solid var(--ink-border); border-radius: 999px;
    padding: 5px 8px 5px 7px; box-shadow: 0 6px 24px rgba(0,0,0,0.28);
  }
  .seal-badge {
    width: 26px; height: 26px; border-radius: 5px;
    background: var(--seal); color: #faf3e5; font-size: 13px; font-weight: 700;
    display: flex; align-items: center; justify-content: center;
    letter-spacing: 0; box-shadow: 0 0 10px var(--seal-glow); flex-shrink: 0;
  }
  .mode-btn {
    border: 1px solid transparent; background: transparent; color: var(--xuan-dim);
    padding: 6px 13px; border-radius: 999px; cursor: pointer;
    font-family: inherit; font-size: 13.5px; letter-spacing: 0.4px;
    transition: all 0.2s ease; white-space: nowrap;
  }
  .mode-btn:hover { color: var(--xuan); background: rgba(242,234,217,0.08); }
  .mode-btn.active {
    color: #fff8eb; background: rgba(185, 58, 40, 0.86);
    border-color: rgba(255, 200, 150, 0.35); box-shadow: 0 2px 10px var(--seal-glow);
  }
  .fps-pill {
    font-family: ui-monospace, Consolas, monospace; font-size: 11.5px;
    color: var(--gold); padding: 3px 8px; border-left: 1px solid var(--ink-border);
    min-width: 58px; text-align: center;
  }

  /* Bottom-Left Lightweight Interactive Control Strip (zero overlap with bottom-right hint pill!) */
  .bottom-bar {
    position: fixed; bottom: max(16px, env(safe-area-inset-bottom)); left: max(16px, env(safe-area-inset-left));
    z-index: 20; background: var(--ink-bg); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
    border: 1px solid var(--ink-border); border-radius: 999px;
    padding: 7px 14px; box-shadow: 0 6px 24px rgba(0,0,0,0.32);
    display: flex; align-items: center; gap: 12px; max-width: calc(100vw - 32px);
  }
  .ctrl-group { display: flex; align-items: center; gap: 12px; flex-wrap: nowrap; }
  .slider-wrap { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--xuan); white-space: nowrap; }
  .slider-wrap input[type="range"] {
    width: 124px; accent-color: var(--seal); cursor: pointer; height: 4px;
  }
  .slider-val {
    font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; color: var(--gold); min-width: 34px;
  }
  .action-btn {
    border: 1px solid rgba(235, 224, 202, 0.32); background: rgba(242, 234, 217, 0.10);
    color: var(--xuan); padding: 5px 13px; border-radius: 999px; cursor: pointer;
    font-family: inherit; font-size: 13px; white-space: nowrap; transition: all 0.2s ease;
  }
  .action-btn:hover { background: rgba(242, 234, 217, 0.18); }
  .action-btn.lit {
    background: rgba(212, 86, 42, 0.85); border-color: rgba(255, 212, 152, 0.55); color: #fffaf0;
  }

  /* Bottom-Right Collapsible Minimalist Ink Hints */
  .hint-box {
    position: fixed; right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom));
    z-index: 20; display: flex; align-items: center; gap: 8px;
    background: rgba(22, 25, 28, 0.58); backdrop-filter: blur(8px);
    border: 1px solid rgba(235, 224, 202, 0.18); border-radius: 999px;
    padding: 5px 10px 5px 13px; font-size: 12px; color: var(--xuan-dim);
    transition: all 0.2s ease;
  }
  .hint-box.collapsed #hintText { display: none; }
  .hint-box.collapsed { padding: 5px; }
  #hintText b { color: var(--xuan); font-weight: 600; }
  .hint-toggle {
    width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--ink-border);
    background: rgba(242, 234, 217, 0.10); color: var(--xuan); cursor: pointer;
    font-family: inherit; font-size: 11.5px; display: flex; align-items: center; justify-content: center;
  }

  /* Xuan-Paper Ink Loading Veil */
  #loadingOverlay {
    position: fixed; inset: 0; z-index: 50;
    background: radial-gradient(circle at center, #252b30 0%, #12161a 100%);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    transition: opacity 0.36s ease;
  }
  #loadingOverlay.fade-out { opacity: 0; pointer-events: none; }
  .load-seal {
    width: 48px; height: 48px; border-radius: 8px; background: var(--seal);
    display: flex; align-items: center; justify-content: center;
    font-size: 24px; color: #fbf4e6; box-shadow: 0 0 24px var(--seal-glow);
  }
  .load-title { font-size: 20px; letter-spacing: 3px; color: var(--xuan); }
  #loadStatus { font-size: 13px; color: var(--xuan-dim); }

  @media (max-width: 1080px) {
    .hint-box { top: max(14px, env(safe-area-inset-top)); bottom: auto; }
  }
  @media (max-width: 820px) {
    .hint-box { display: none; }
    .slider-wrap input[type="range"] { width: 88px; }
  }
</style>
</head>
<body>
  <canvas id="viewport"></canvas>

  <div class="top-bar" role="toolbar" aria-label="场景切换">
    <div class="seal-badge" title="影谷长卷">影</div>
    <button id="btnAutumn" class="mode-btn active" type="button">卷三 · 早秋溪谷（45° 真 3D）</button>
    <button id="btnWinter" class="mode-btn" type="button">卷四 · 冬夜暴雪（第一人称 3D）</button>
    <div id="fpsReadout" class="fps-pill">-- FPS</div>
  </div>

  <div class="bottom-bar" role="region" aria-label="实时光影与天气控制">
    <div id="autumnControls" class="ctrl-group">
      <label class="slider-wrap">
        <span>斜阳方位</span>
        <input id="sunSlider" type="range" min="0" max="100" value="45" />
        <span id="sunVal" class="slider-val">45%</span>
      </label>
      <button id="btnWindow" class="action-btn" type="button">推开水阁花窗</button>
    </div>

    <div id="winterControls" class="ctrl-group" style="display:none;">
      <label class="slider-wrap">
        <span>风雪强度</span>
        <input id="stormSlider" type="range" min="0" max="100" value="82" />
        <span id="stormVal" class="slider-val">82%</span>
      </label>
      <button id="btnLantern" class="action-btn" type="button">举灯前探 (E)</button>
    </div>
  </div>

  <div id="hintBox" class="hint-box">
    <span id="hintText"></span>
    <button id="btnToggleHint" class="hint-toggle" type="button" title="折叠/展开操作提示">隐</button>
  </div>

  <div id="loadingOverlay">
    <div class="load-seal">影</div>
    <div class="load-title">影 谷 长 卷</div>
    <div id="loadStatus">正在展开水墨长卷…</div>
  </div>

  <script>window.__OPT_GLBS__ = ${JSON.stringify(glbMap)};</script>
  <script>${jsBundle}</script>
</body>
</html>`;

  fs.writeFileSync(OUTPUT_HTML, html, 'utf8');
  const outMB = (Buffer.byteLength(html) / (1024 * 1024)).toFixed(2);
  console.log(
    `[BuildV2LiveDemo] Built ${OUTPUT_HTML} (${outMB} MB total | JS ${(Buffer.byteLength(jsBundle)/1024).toFixed(1)} KB | ` +
    `8 opt GLBs raw ${(rawGlbBytes/1024/1024).toFixed(2)} MB | zero external links)`
  );
}

main().catch((err) => {
  console.error('[BUILD_V2_LIVE_DEMO_FAILED]', err);
  process.exit(1);
});
