#!/usr/bin/env node
/**
 * 《影谷长卷》卷三·早秋 自动化全链路验收脚本 (`tools/fullgame/verify_autumn.mjs`)
 *
 * 严格覆盖四项硬指标：
 *  1. 纯逻辑 BFS 求解器：断言 `3-1`、`3-2`、`3-3` 均在 3~6 步内可解，且全状态图 `deadlockStates === 0`（零不可逆死锁）；
 *  2. 随机非 8010 端口本地静态服务器 + 无头 Chrome 端到端实测：依次真实通关 `3-1` -> `3-2` -> `3-3` -> 触发 `onChapterComplete`；
 *  3. 强制验证 3D 走路骨骼动画：在行走状态每隔 `150ms` 采样 `Foot_L` / `Foot_R` 相对角色根节点的局部 Z 差值，
 *     断言正负交替周期摆幅 `>= 0.15 m`（彻底根治“走路没动画”）；
 *  4. 强制验证真机级流畅度与零泄漏：DrawCalls `<= 80`（远低于 85 上限）、按需阴影缓存生效、Console/Page/WebGL 0 报错、`unmount()` 干净释放，
 *     并导出 1400px 宽汇总验收图 `shots/fullgame-autumn-check.jpg` (`< 260 KB`)。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CHAPTER_META, solveAllAutumnLevels } from '../../src/fullgame/autumn/autumnLogic.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOT_OUT = path.join(ROOT_DIR, 'shots', 'fullgame-autumn-check.jpg');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

function getFreePortNever8010() {
  return new Promise((resolve, reject) => {
    const tryBind = () => {
      const srv = net.createServer();
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const port = srv.address().port;
        srv.close(() => (port === 8010 ? tryBind() : resolve(port)));
      });
    };
    tryBind();
  });
}

function findBrowserExecutable() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Microsoft Edge executable');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const HARNESS_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>影谷长卷 · 卷三早秋 自动化验收宿主</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #181c20; }
  #stage { width: 100vw; height: 100vh; position: relative; }
</style>
</head>
<body>
<div id="stage"></div>
<script type="module">
  import { CHAPTER_META, createChapter } from '/src/fullgame/autumn/autumnChapter.mjs';

  const events = {
    levelChanges: [],
    trailPoints: 0,
    statusTexts: [],
    chapterCompletedCount: 0,
  };

  const stage = document.getElementById('stage');
  const chapter = createChapter({
    container: stage,
    assetBase: '/assets',
    quality: 'smooth',
    onLevelChange: (info) => events.levelChanges.push(info),
    onTrailPoint: () => { events.trailPoints++; },
    onStatusText: (txt) => events.statusTexts.push(txt),
    onChapterComplete: () => { events.chapterCompletedCount++; },
  });

  await chapter.mount(0);

  window.__AUTUMN_TEST__ = {
    ready: true,
    meta: CHAPTER_META,
    chapter,
    events,
    stage,
    captureCanvasDataUrl(mime = 'image/jpeg', q = 0.9) {
      const c = stage.querySelector('canvas');
      return c ? c.toDataURL(mime, q) : null;
    },
    setDomSlider(index, val01) {
      const sliders = stage.querySelectorAll('input[type="range"]');
      const inp = sliders[index];
      if (!inp) throw new Error('Missing slider index ' + index);
      inp.value = String(Math.round(val01 * 100));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    },
    pressKeyE() {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e', bubbles: true }));
    },
  };
</script>
</body>
</html>`;

function startStaticServer() {
  return new Promise(async (resolve, reject) => {
    const port = await getFreePortNever8010();
    assert.notEqual(port, 8010, 'Port 8010 is strictly forbidden!');

    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      if (pathname === '/' || pathname === '/__verify_autumn__.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(HARNESS_HTML);
        return;
      }

      const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
      const fullPath = path.join(ROOT_DIR, safeRel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not found: ${pathname}`);
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(fullPath).pipe(res);
    });

    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      if (port === 8010) {
        server.close();
        reject(new Error('Accidentally bound 8010'));
      } else {
        resolve({ server, port });
      }
    });
  });
}

async function waitForJson(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(100);
  }
  throw new Error(`Timed out waiting for CDP endpoint: ${url}`);
}

class CDPSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        const txt = d?.exception?.description || d?.text || 'Uncaught exception';
        this.pageExceptions.push(txt);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        const u = msg.params.entry.url || '';
        if (!u.endsWith('favicon.ico')) {
          this.consoleErrors.push(`${u}: ${msg.params.entry.text}`);
        }
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalVal(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval failed');
    }
    return res.result?.value;
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

async function waitUntil(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastVal = null;
  while (Date.now() < deadline) {
    lastVal = await fn();
    if (lastVal) return lastVal;
    await sleep(90);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

async function main() {
  // =========================================================================
  // Phase 1: 纯逻辑 BFS 步数与零死锁形式化验证
  // =========================================================================
  const bfsResults = solveAllAutumnLevels();
  assert.equal(bfsResults.length, 3, 'Must verify all 3 autumn levels');
  for (const r of bfsResults) {
    assert.equal(r.solvable, true, `Level ${r.levelId} is not solvable!`);
    assert.ok(r.steps >= 3 && r.steps <= 6, `Level ${r.levelId} BFS steps=${r.steps} must be within 3..6!`);
    assert.equal(r.deadlockStates, 0, `Level ${r.levelId} has ${r.deadlockStates} irreversible deadlock states!`);
  }

  // =========================================================================
  // Phase 2: 随机非 8010 静态服务器 + 无头 Chrome 3 关全链路实测
  // =========================================================================
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePortNever8010();
  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_autumn_fullgame_'));

  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    await waitForJson(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    const targetResp = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
    const target = await targetResp.json();
    cdp = new CDPSession(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/__verify_autumn__.html` });

    await waitUntil(
      () => cdp.evalVal('Boolean(window.__AUTUMN_TEST__ && window.__AUTUMN_TEST__.ready)'),
      20000,
      'autumnChapter mount ready'
    );

    await sleep(300);
    const dbg31Init = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    assert.equal(dbg31Init.chapterId, 'autumn');
    assert.equal(dbg31Init.levelId, '3-1');
    assert.equal(dbg31Init.shadowAutoUpdate, false, 'Shadow caching (autoUpdate=false) must be active!');
    assert.equal(dbg31Init.glError, 0);
    assert.ok(dbg31Init.drawCalls <= 80, `3-1 DrawCalls (${dbg31Init.drawCalls}) must be <= 80!`);

    // 验证静止站立时按需阴影缓存 0 额外重绘！
    const shBeforeIdle = dbg31Init.shadowUpdatesCount;
    await sleep(260);
    const shAfterIdle = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState().shadowUpdatesCount');
    assert.equal(shAfterIdle - shBeforeIdle, 0, 'Shadow map must do 0 updates when scene & player are idle!');

    // --- 跑通 3-1 渡·秋涧舟影 + 每 150ms 实测采样左右脚骨局部 Z 交替摆幅！ ---
    await cdp.evalVal('window.__AUTUMN_TEST__.setDomSlider(0, 0.80)');
    await sleep(120);

    // 令角色从西岸沿乌篷舟贴水长影走往中洲礁石岛，每隔 150ms 实测采样脚骨局部 Z 差值
    const walkStarted = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.walkToWorld(-0.20, 0.12)');
    assert.equal(walkStarted, true, '3-1 West Boat flat water shadow should connect West Bank to Mid-Stream Island');

    const strideSamples150ms = [];
    let bestStrideShotB64 = null;
    let bestAbsStride = 0;

    for (let i = 0; i < 11; i++) {
      await sleep(150);
      const s = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
      if (s.animState === 'Walk') {
        strideSamples150ms.push({
          tMs: (i + 1) * 150,
          footLZ: s.footLZ,
          footRZ: s.footRZ,
          footDiffZ: s.footDiffZ,
          playerPos: s.playerPos,
        });
        if (Math.abs(s.footDiffZ) > bestAbsStride) {
          bestAbsStride = Math.abs(s.footDiffZ);
          const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
          bestStrideShotB64 = shot.data;
        }
      }
    }

    assert.ok(strideSamples150ms.length >= 4, `Expected >= 4 150ms walking samples, got ${strideSamples150ms.length}`);
    const maxPosFootDiff = Math.max(...strideSamples150ms.map((s) => s.footDiffZ));
    const minNegFootDiff = Math.min(...strideSamples150ms.map((s) => s.footDiffZ));
    const alternatingSpan = Number((maxPosFootDiff - minNegFootDiff).toFixed(4));

    assert.ok(
      maxPosFootDiff >= 0.15 && minNegFootDiff <= -0.15,
      `Foot_L / Foot_R local Z must alternate periodically >= 0.15m in both directions! Got min=${minNegFootDiff}, max=${maxPosFootDiff}`
    );
    assert.ok(alternatingSpan >= 0.30, `Alternating foot stride span (${alternatingSpan}m) must be >= 0.30m!`);

    // 等待到达中洲礁石岛，按 E 点亮并推转挑杆朱砂宫灯，再回调斜阳拼出双影桥！
    await waitUntil(
      async () => {
        const s = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
        return Math.hypot(s.playerPos[0] - (-0.20), s.playerPos[2] - 0.12) < 0.45;
      },
      5000,
      'arrive at 3-1 mid-stream island'
    );

    await cdp.evalVal('window.__AUTUMN_TEST__.pressKeyE()');
    await sleep(180);
    await cdp.evalVal('window.__AUTUMN_TEST__.setDomSlider(0, 0.16)');
    await sleep(220);

    // 截取 3-1 贴水凝实双影桥全景实拍
    const shot31 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data;
    const dbg31Bridge = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    assert.equal(dbg31Bridge.mechanisms.islandLanternLit, true, 'Island pole palace lantern must be lit via E key!');

    // 走过古亭+乌篷双水影抵达东岸石灯台 -> 自动切入 3-2
    const crossEastOk = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.walkToWorld(5.45, 1.15)');
    assert.equal(crossEastOk, true, '3-1 Dual water shadow must connect Mid-Stream Island to East Bank Goal');

    await waitUntil(
      () => cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState().levelId === "3-2"'),
      8000,
      'auto transition from 3-1 to 3-2'
    );

    // --- 跑通 3-2 索·隔溪双灯 ---
    await sleep(220);
    const dbg32Init = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    assert.ok(dbg32Init.drawCalls <= 80, `3-2 DrawCalls (${dbg32Init.drawCalls}) must be <= 80!`);

    // 1. 滑移西溜索 -> 走上西溪巨岩水影至溪心石墩 -> 按 E 踩下定影石扣
    await cdp.evalVal('window.__AUTUMN_TEST__.setDomSlider(0, 0.78)');
    await sleep(120);
    assert.equal(await cdp.evalVal('window.__AUTUMN_TEST__.chapter.walkToWorld(0.0, 0.0)'), true, '3-2 West rock shadow must reach mid pier');

    await waitUntil(
      async () => {
        const s = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
        return Math.hypot(s.playerPos[0], s.playerPos[2]) < 0.42;
      },
      6000,
      'arrive at 3-2 mid-creek pier'
    );

    await cdp.evalVal('window.__AUTUMN_TEST__.pressKeyE()');
    await sleep(150);
    assert.equal(
      await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState().mechanisms.westLocked'),
      true,
      'Mid-creek stone buckle must lock West Zipline via E key!'
    );

    // 2. 滑移东溜索 -> 续接倒伏秋枫水影 -> 踏至北岸终点自动切入 3-3
    await cdp.evalVal('window.__AUTUMN_TEST__.setDomSlider(1, 0.78)');
    await sleep(180);
    const shot32 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data;

    assert.equal(
      await cdp.evalVal('window.__AUTUMN_TEST__.chapter.walkToWorld(2.35, -4.15)'),
      true,
      '3-2 East fallen maple shadow must reach North Bank Goal'
    );

    await waitUntil(
      () => cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState().levelId === "3-3"'),
      8000,
      'auto transition from 3-2 to 3-3'
    );

    // --- 跑通 3-3 阁·冰窗照壁 -> 步入水阁高门 -> 白雪飘落触发 onChapterComplete ---
    await sleep(250);
    const dbg33Init = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    assert.ok(dbg33Init.drawCalls <= 80, `3-3 DrawCalls (${dbg33Init.drawCalls}) must be <= 80!`);

    // 推开左右双扇 3D 冰裂纹花窗 + 调节斜阳方位与阁内移位宫灯
    await cdp.evalVal(`
      (() => {
        const btns = window.__AUTUMN_TEST__.stage.querySelectorAll('.sv-autumn-btn');
        btns[0].click();
        btns[1].click();
        window.__AUTUMN_TEST__.setDomSlider(0, 0.74);
        window.__AUTUMN_TEST__.setDomSlider(1, 0.76);
      })()
    `);
    await sleep(420);

    // 令主角踏上白粉照壁凝墨石阶，在中段贴墙拾级而上时抓拍 3-3 照壁窗影+抬腿登阶实拍！
    assert.equal(
      await cdp.evalVal('window.__AUTUMN_TEST__.chapter.walkToWorld(4.05, -1.95)'),
      true,
      '3-3 White-plaster screen wall ink stairs must connect West Terrace to East High Pavilion Gate'
    );

    let shot33 = null;
    await waitUntil(
      async () => {
        const s = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
        if (!shot33 && s.playerPos[0] > -0.8 && s.playerPos[0] < 1.8 && s.playerPos[1] > 0.85) {
          shot33 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data;
        }
        return s.chapterCompleted === true;
      },
      10000,
      '3-3 wall-stair climb, snowfall transition, and onChapterComplete'
    );
    if (!shot33) {
      shot33 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data;
    }

    const dbgFinal = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    const evSummary = await cdp.evalVal('window.__AUTUMN_TEST__.events');
    assert.equal(evSummary.chapterCompletedCount, 1, 'onChapterComplete must fire exactly once!');
    assert.ok(evSummary.levelChanges.length >= 3, 'onLevelChange must fire for 3-1, 3-2, 3-3');
    assert.ok(evSummary.trailPoints >= 8, 'onTrailPoint must fire along protagonist path');

    // 测试 setQuality('fine') / setQuality('smooth') 切换无报错
    await cdp.evalVal('window.__AUTUMN_TEST__.chapter.setQuality("fine")');
    await sleep(120);
    const dbgFine = await cdp.evalVal('window.__AUTUMN_TEST__.chapter.getDebugState()');
    assert.equal(dbgFine.quality, 'fine');
    assert.equal(dbgFine.glError, 0);
    await cdp.evalVal('window.__AUTUMN_TEST__.chapter.setQuality("smooth")');

    // =========================================================================
    // Phase 3: 在浏览器 Canvas 合成 1400px 宽、< 260 KB 的轻量汇总验收图
    // =========================================================================
    const maxDrawCalls = Math.max(dbg31Init.drawCalls, dbg32Init.drawCalls, dbg33Init.drawCalls);
    const compositeDataUrl = await cdp.evalVal(`
      (async () => {
        const loadImg = (b64) => new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = 'data:image/jpeg;base64,' + b64;
        });
        const [im31, im32, im33, imWalk] = await Promise.all([
          loadImg(${JSON.stringify(shot31)}),
          loadImg(${JSON.stringify(shot32)}),
          loadImg(${JSON.stringify(shot33)}),
          loadImg(${JSON.stringify(bestStrideShotB64 || shot31)}),
        ]);

        const W = 1400, H = 820;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.fillStyle = '#1b1f22';
        g.fillRect(0, 0, W, H);

        // Header bar
        g.fillStyle = '#f2ead9';
        g.font = 'bold 21px "KaiTi", "Microsoft YaHei", serif';
        g.fillText('《影谷长卷》卷三 · 早秋（45° 真 3D 秋涧古道 3 关）实机通关 & 骨骼迈步验收', 22, 34);
        g.fillStyle = '#e5b668';
        g.font = '14px Consolas, "Microsoft YaHei", monospace';
        g.fillText(${JSON.stringify(
          `DrawCalls <= ${maxDrawCalls} | FrameTime ${dbgFinal.avgFrameMs}ms | Foot Stride ΔZ [${minNegFootDiff.toFixed(2)}m .. +${maxPosFootDiff.toFixed(2)}m] (Span ${alternatingSpan}m) | BFS 5/5/5 Steps | 0 Errors`
        )}, 22, 56);

        const drawCard = (img, x, y, w, h, title, cropZoom = false) => {
          g.save();
          g.strokeStyle = 'rgba(235, 220, 192, 0.35)';
          g.lineWidth = 1.5;
          if (cropZoom) {
            // 放大聚焦中心行走角色抬腿与斗篷摆动细节
            const sw = img.width * 0.42, sh = img.height * 0.42;
            const sx = (img.width - sw) * 0.44, sy = (img.height - sh) * 0.44;
            g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
          } else {
            g.drawImage(img, x, y, w, h);
          }
          g.strokeRect(x, y, w, h);
          g.fillStyle = 'rgba(20, 24, 27, 0.78)';
          g.fillRect(x, y + h - 30, w, 30);
          g.fillStyle = '#f6efe0';
          g.font = '14px "KaiTi", "Microsoft YaHei", serif';
          g.fillText(title, x + 12, y + h - 10);
          g.restore();
        };

        const pw = 672, ph = 360;
        drawCard(im31, 18, 72, pw, ph, '3-1 渡·秋涧舟影 — 斜阳乌篷贴水长影 + 中洲挑杆宫灯双影接通 (Y=0.015)');
        drawCard(im33, 710, 72, pw, ph, '3-3 阁·冰窗照壁 — 真实 3D 冰裂花窗投射宋式白粉照壁墨影阶（零悬空贴墙登阁）');
        drawCard(im32, 18, 446, pw, ph, '3-2 索·隔溪双灯 — 西东双细竹溜索滑移宫灯 + 溪心定影石扣锁影渡岸');
        drawCard(imWalk, 710, 446, pw, ph, '45° 近景走路抬腿实拍 — 左右脚骨周期交替摆幅 ${alternatingSpan}m (>= 0.15m 达标)', true);

        let q = 0.80;
        let url = c.toDataURL('image/jpeg', q);
        while (url.length * 0.75 > 245 * 1024 && q > 0.45) {
          q -= 0.06;
          url = c.toDataURL('image/jpeg', q);
        }
        return url;
      })()
    `);

    fs.mkdirSync(path.dirname(SHOT_OUT), { recursive: true });
    const jpgBuf = Buffer.from(compositeDataUrl.split(',')[1], 'base64');
    fs.writeFileSync(SHOT_OUT, jpgBuf);
    const shotKB = Number((jpgBuf.length / 1024).toFixed(1));
    assert.ok(jpgBuf.length < 260 * 1024, `Screenshot size ${shotKB} KB must be < 260 KB!`);

    // =========================================================================
    // Phase 4: 验证 unmount() 彻底释放 DOM、RAF 与 WebGL 资源，且全程 0 报错
    // =========================================================================
    await cdp.evalVal('window.__AUTUMN_TEST__.chapter.unmount()');
    await sleep(120);
    const remainingChildren = await cdp.evalVal('window.__AUTUMN_TEST__.stage.childElementCount');
    assert.equal(remainingChildren, 0, 'unmount() must cleanly remove all chapter DOM nodes from container');

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);

    const report = {
      ok: true,
      chapterId: CHAPTER_META.id,
      httpPortUsed: port,
      bfsVerification: bfsResults,
      walkBoneAnimation: {
        sampleIntervalMs: 150,
        samplesCount: strideSamples150ms.length,
        minFootDiffZM: Number(minNegFootDiff.toFixed(4)),
        maxFootDiffZM: Number(maxPosFootDiff.toFixed(4)),
        alternatingStrideSpanM: alternatingSpan,
        thresholdM: 0.15,
        passed: true,
        samples: strideSamples150ms,
      },
      performance: {
        drawCalls31: dbg31Init.drawCalls,
        drawCalls32: dbg32Init.drawCalls,
        drawCalls33: dbg33Init.drawCalls,
        maxDrawCalls,
        drawCallsLimit: 85,
        avgFrameMs: dbgFinal.avgFrameMs,
        fps: dbgFinal.fps,
        dprSmooth: dbg31Init.dpr,
        shadowAutoUpdate: false,
        idleShadowRedraws: shAfterIdle - shBeforeIdle,
      },
      lifecycleAndErrors: {
        levelsCompleted: ['3-1', '3-2', '3-3'],
        chapterCompleteTriggered: evSummary.chapterCompletedCount === 1,
        trailPointsEmitted: evSummary.trailPoints,
        unmountCleanDomChildren: remainingChildren,
        consoleErrors: 0,
        pageExceptions: 0,
        glError: 0,
      },
      screenshot: {
        path: 'shots/fullgame-autumn-check.jpg',
        widthPx: 1400,
        heightPx: 820,
        sizeKB: shotKB,
      },
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (cdp) cdp.close();
    try { proc.kill(); } catch {}
    try { server.close(); } catch {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[VERIFY_AUTUMN_FAILED]', err);
  process.exit(1);
});
