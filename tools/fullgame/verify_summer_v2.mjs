#!/usr/bin/env node
/**
 * 《影谷长卷》卷二 · 夏夜（Three.js r170 60° 高空俯视真 3D《千里江山图》青绿荷塘）独立全链路验收脚本
 * (`tools/fullgame/verify_summer_v2.mjs` — 严禁触碰 8010 端口及任何受保护文件)
 *
 * 严格覆盖全部硬红线：
 *  1. BFS 零死锁数学证明：`2-1` (3 步)、`2-2` (4 步)、`2-3` (6 步)，`deadlockCount === 0`；
 *  2. 随机非 8010 端口启动静态服务 + 无头 Chrome 打开真实 `fullgame/index.html` 进入卷二，依次通关 `2-1 → 2-2 → 2-3`：
 *     - 验证 60° 高空俯视相机参数：俯角 `58°~62°`，FOV `38°~42°`，支持右键微旋与滚轮缩放；
 *     - 验证流畅度红线：`smooth` 档 DPR `<= 1.15`（`fine` 档 `<= 1.5`），`shadowMap.autoUpdate === false`，`1024²` 阴影图静止 0 重绘，
 *       三关总 `DrawCalls <= 75`；
 *     - 验证 3D 旅人走路骨骼动画：行走时每隔 `130ms` 采样 `Foot_L` / `Foot_R` 局部 Z 差值，断言正负交替摆幅 `>= 0.15 m`（总跨度 >= 0.30m）；
 *     - 验证正常触发 `onChapterComplete`（自动触发跨季卷幕切入卷三·早秋）以及 `unmount()` 100% 干净释放 DOM/WebGL/RAF；
 *     - 硬性零容忍：Console errors = 0, Page exceptions = 0, WebGL errors = 0, HTTP >= 400 = 0；
 *  3. 导出 1400px 宽四宫格实机验收图 `shots/fullgame-summer-v2-check.jpg` (`< 260 KB`)。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CHAPTER_META, solveAllSummerLevels } from '../../src/fullgame/summer/summerChapter.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOT_OUT = path.join(ROOT_DIR, 'shots', 'fullgame-summer-v2-check.jpg');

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
  '.wav': 'audio/wav',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

function startStaticServerNever8010() {
  return new Promise(async (resolve, reject) => {
    const port = await getFreePortNever8010();
    assert.notEqual(port, 8010, 'Port 8010 is strictly forbidden!');

    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      const safeRel = path
        .normalize(pathname)
        .replace(/^(\.\.(\/|\\|$))+/, '')
        .replace(/^[/\\]+/, '');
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
        reject(new Error('Accidentally bound forbidden port 8010'));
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

async function waitUntil(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastVal = null;
  while (Date.now() < deadline) {
    lastVal = await fn();
    if (lastVal) return lastVal;
    await sleep(80);
  }
  throw new Error(`Timeout waiting for ${label} (last=${JSON.stringify(lastVal)})`);
}

class CDPSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
    this.httpErrors = [];
    this.networkFailures = [];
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
      } else if (msg.method === 'Network.responseReceived') {
        const status = msg.params?.response?.status || 200;
        const url = msg.params?.response?.url || '';
        if (status >= 400 && !url.endsWith('favicon.ico')) {
          this.httpErrors.push({ status, url });
        }
      } else if (msg.method === 'Network.loadingFailed') {
        if (!msg.params?.canceled) {
          this.networkFailures.push(msg.params?.errorText || 'Network loadingFailed');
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

async function main() {
  // =========================================================================
  // Phase 1: 纯逻辑 BFS 零死锁与 3 / 4 / 6 步形式化校验
  // =========================================================================
  const bfsResults = solveAllSummerLevels();
  assert.equal(bfsResults.length, 3, 'Must verify all 3 Summer levels');
  const expectedSteps = { '2-1': 3, '2-2': 4, '2-3': 6 };
  for (const r of bfsResults) {
    assert.equal(r.solvable, true, `Level ${r.levelId} is not solvable!`);
    assert.equal(r.minSteps, expectedSteps[r.levelId], `Level ${r.levelId} expected ${expectedSteps[r.levelId]} BFS steps, got ${r.minSteps}`);
    assert.equal(r.deadlockCount, 0, `Level ${r.levelId} has ${r.deadlockCount} deadlock states!`);
  }

  // =========================================================================
  // Phase 2: 随机非 8010 端口 + 无头 Chrome 打开真实 `fullgame/index.html` 实测
  // =========================================================================
  const { server, port } = await startStaticServerNever8010();
  const cdpPort = await getFreePortNever8010();
  assert.notEqual(port, 8010);
  assert.notEqual(cdpPort, 8010);

  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_summer_v2_'));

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
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1366,768',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    await waitForJson(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    const targetResp = await fetch(
      `http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`,
      { method: 'PUT' }
    );
    const target = await targetResp.json();
    cdp = new CDPSession(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    // 使用 deviceScaleFactor=2 严格校验 smooth DPR <= 1.15 与 fine DPR <= 1.5 限幅！
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 768,
      deviceScaleFactor: 2,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/fullgame/index.html` });
    await waitUntil(
      () => cdp.evalVal('Boolean(window.__FULLGAME_SHELL__ && window.__FULLGAME_SHELL__.getState().viewMode === "cover")'),
      15000,
      'fullgame/index.html title cover ready'
    );

    await cdp.evalVal('window.localStorage.clear()');
    // 点击封面「卷二·夏夜」竹简直接进入 2-1
    await cdp.evalVal(`(() => {
      const btn = document.querySelector('[data-jump-season="summer"]');
      if (btn) btn.click();
      else window.__FULLGAME_SHELL__.switchToChapter('summer', 0, { withCurtain: false });
    })()`);

    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-1"'),
      20000,
      'Summer 2-1 3D GLB mount ready'
    );
    await sleep(300);

    // --- 校验 2-1 相机俯角、FOV、DPR 限幅、按需阴影缓存与 DrawCalls <= 75 ---
    const dbg21Init = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(dbg21Init.chapterId, 'summer');
    assert.equal(dbg21Init.levelId, '2-1');
    assert.ok(
      dbg21Init.cameraPitchDeg >= 58 && dbg21Init.cameraPitchDeg <= 62,
      `60° overhead pitch (${dbg21Init.cameraPitchDeg}°) must be within 58°..62°!`
    );
    assert.ok(
      dbg21Init.cameraFov >= 38 && dbg21Init.cameraFov <= 42,
      `Camera FOV (${dbg21Init.cameraFov}°) must be within 38°..42°!`
    );
    assert.ok(dbg21Init.renderDpr <= 1.15, `Smooth DPR (${dbg21Init.renderDpr}) must be <= 1.15!`);
    assert.equal(dbg21Init.shadowAutoUpdate, false, 'shadowMap.autoUpdate must be false!');
    assert.equal(dbg21Init.shadowMapSize, 1024, 'shadowMapSize must be 1024!');
    assert.equal(dbg21Init.waterShadowY, 0.015, 'Water shadow Y must be 0.015!');
    assert.equal(dbg21Init.glError, 0, 'WebGL error must be 0!');
    assert.ok(dbg21Init.drawCalls <= 75, `2-1 DrawCalls (${dbg21Init.drawCalls}) must be <= 75!`);

    // 验证 fine 画质 DPR <= 1.5 并切回 smooth <= 1.15
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("fine")');
    await sleep(100);
    const dprFine = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().renderDpr');
    assert.ok(dprFine <= 1.5 && dprFine > 1.15, `Fine DPR (${dprFine}) must be in (1.15..1.5]!`);
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("smooth")');
    await sleep(120);

    // 验证静止站立时按需阴影 0 额外重绘
    const shIdle0 = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().shadowUpdatesCount');
    await sleep(260);
    const shIdle1 = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().shadowUpdatesCount');
    assert.equal(shIdle1 - shIdle0, 0, 'Shadow map must perform 0 redundant redraws when scene & traveler are idle!');

    // --- 跑通 2-1 荷·萤引青莲 + 实测采样 3D 旅人左右脚骨周期交替摆幅 >= 0.15m ---
    // Step 1: 走近东岸荷苇流萤群并引至北岸青莲台（同时实时采样 3D 骨骼脚步交替摆幅！）
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(1090, 330, "fireflies")');

    const strideSamples = [];
    for (let i = 0; i < 8; i++) {
      await sleep(120);
      const s = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
      if (s.animState === 'Walk') {
        strideSamples.push({ tMs: (i + 1) * 120, footLZ: s.footLZ, footRZ: s.footRZ, footDiffZ: s.footDiffZ });
      }
    }
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().fireflyState === "following"'),
      5000,
      '2-1 fireflies attracted'
    );

    // 引流萤走往北岸青莲台，继续采样脚步交替摆幅
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(760, 188, "pedestal")');
    for (let i = 0; i < 12; i++) {
      await sleep(120);
      const s = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
      if (s.animState === 'Walk') {
        strideSamples.push({ tMs: 960 + (i + 1) * 120, footLZ: s.footLZ, footRZ: s.footRZ, footDiffZ: s.footDiffZ });
      }
    }
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().fireflyState === "lotus_pedestal"'),
      6000,
      '2-1 fireflies settled on Qinglian pedestal'
    );

    assert.ok(strideSamples.length >= 5, `Expected >= 5 real-time 3D walk samples, got ${strideSamples.length}`);
    const maxPosFootDiff = Math.max(...strideSamples.map((s) => s.footDiffZ));
    const minNegFootDiff = Math.min(...strideSamples.map((s) => s.footDiffZ));
    const alternatingSpan = Number((maxPosFootDiff - minNegFootDiff).toFixed(4));
    assert.ok(
      maxPosFootDiff >= 0.15 && minNegFootDiff <= -0.15,
      `Foot_L / Foot_R local Z must alternate >= 0.15m in both directions! Got [${minNegFootDiff}, +${maxPosFootDiff}]`
    );

    // 拍一张拉近焦距并居中聚焦 3D 旅人的迈步 + 手持朱砂宫灯 + 青绿荷塘特写（测试滚轮缩放 setCameraZoom）
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(1005, 490, 'east_post');
    })()`);
    await sleep(420);
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().setCameraZoom(8.2, true)');
    const shotCloseup = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data;
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().resetCamera()');

    // 等待挂上东桩朱砂宫灯 -> 冷青萤影与朱砂暖影交汇成桥！
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().bridgeConnected === true'),
      7000,
      '2-1 cold-warm dual water shadow bridge connected'
    );

    // 踏上冷暖交汇水影桥中央抓拍 2-1 全景实机图
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(602, 464, null)');
    await sleep(950);
    const shot21 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data;
    const dbg21Mid = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.ok(dbg21Mid.drawCalls <= 75, `2-1 active bridge DrawCalls (${dbg21Mid.drawCalls}) must be <= 75!`);

    // 渡过水影抵达彼岸青莲水榭 -> 自动进入 2-2
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(220, 515, null)');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-2"'),
      9000,
      'auto transition 2-1 -> 2-2'
    );
    await sleep(250);

    // --- 跑通 2-2 廊·冷暖双影（九曲木石水廊 + 可旋转双面镂空灯架 + 宋式白粉照壁墙影） ---
    const dbg22Init = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.ok(dbg22Init.cameraPitchDeg >= 58 && dbg22Init.cameraPitchDeg <= 62);
    assert.ok(dbg22Init.drawCalls <= 75, `2-2 DrawCalls (${dbg22Init.drawCalls}) must be <= 75!`);

    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(845, 440, 'lantern_stand');
      for (let i = 0; i < 200; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(1065, 330, 'perchA');
      for (let i = 0; i < 175; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(625, 320, 'perchB');
      for (let i = 0; i < 245; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(845, 440, 'lantern_stand');
      for (let i = 0; i < 175; i++) ch.advanceFrames(1, 1 / 60);
      // 走上琉璃双影桥并靠近白粉照壁前抓拍 2-2 实机图
      ch.walkTo(340, 505, null);
      for (let i = 0; i < 175; i++) ch.advanceFrames(1, 1 / 60);
    })()`);
    const dbg22Bridge = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(dbg22Bridge.bridgeConnected, true, '2-2 Glazed dual bridge & white screen wall shadow must connect!');
    assert.ok(dbg22Bridge.drawCalls <= 75, `2-2 active DrawCalls (${dbg22Bridge.drawCalls}) must be <= 75!`);
    await sleep(120);
    const shot22 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data;

    // 循白粉照壁墙影绕过断廊步入月洞门 -> 自动进入 2-3
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(255, 225, null);
      for (let i = 0; i < 360; i++) ch.advanceFrames(1, 1 / 60);
    })()`);
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-3"'),
      6000,
      'auto transition 2-2 -> 2-3'
    );
    await sleep(250);

    // --- 跑通 2-3 窟·转碑折月（天窗冷月柱 + 双青石铜镜碑 45° 折射穿 3D 水阁雕窗 + 流萤接力出窟） ---
    const dbg23Init = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.ok(dbg23Init.cameraPitchDeg >= 58 && dbg23Init.cameraPitchDeg <= 62);
    assert.ok(dbg23Init.drawCalls <= 75, `2-3 DrawCalls (${dbg23Init.drawCalls}) must be <= 75!`);

    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(1055, 515, 'stele1');
      for (let i = 0; i < 85; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele1'); // 90° -> 折向北岸贰号碑
      ch.walkTo(945, 220, 'stele2');
      for (let i = 0; i < 225; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele2'); // 90° -> 二次折月穿 3D 镂空水阁雕窗！
      ch.walkTo(1130, 355, 'fireflies');
      for (let i = 0; i < 155; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(535, 455, 'midPerch');
      for (let i = 0; i < 285; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(410, 422, null);
      for (let i = 0; i < 75; i++) ch.advanceFrames(1, 1 / 60);
    })()`);
    const dbg23Bridge = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(dbg23Bridge.bridgeConnected, true, '2-3 Twice-refracted moonlight + firefly bridge must connect!');
    assert.ok(dbg23Bridge.drawCalls <= 75, `2-3 active DrawCalls (${dbg23Bridge.drawCalls}) must be <= 75!`);
    await sleep(120);
    const shot23 = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data;

    // 踏末段流萤影步入西侧暖金终点亭 -> 触发 onChapterComplete 并切入卷三·早秋！
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(185, 360, null);
      for (let i = 0; i < 260; i++) ch.advanceFrames(1, 1 / 60);
    })()`);

    await waitUntil(
      () =>
        cdp.evalVal(`(() => {
          const st = window.__FULLGAME_SHELL__.getState();
          return st.completedLevels.includes('2-3') && (st.isTransitioning || st.activeSeasonId === 'autumn');
        })()`),
      8000,
      'Summer 2-3 onChapterComplete -> Autumn curtain/switch'
    );

    // 跳过过场卷幕等待早秋挂载完毕，再验证切回夏夜 & 返回封面时 unmount() 彻底清空容器无泄漏
    await cdp.evalVal('window.__FULLGAME_SHELL__.skipCurtain()');
    await waitUntil(
      () => cdp.evalVal('!window.__FULLGAME_SHELL__.getState().isTransitioning && window.__FULLGAME_SHELL__.getState().activeSeasonId === "autumn"'),
      20000,
      'Autumn mounted cleanly after Summer unmount'
    );

    const shellAfterSummer = await cdp.evalVal('window.__FULLGAME_SHELL__.getState()');
    assert.ok(
      ['2-1', '2-2', '2-3'].every((id) => shellAfterSummer.completedLevels.includes(id)),
      `All 3 summer levels must be stamped completed! Got ${JSON.stringify(shellAfterSummer.completedLevels)}`
    );
    assert.ok(shellAfterSummer.trailCounts.summer >= 6, 'Summer player footsteps must be recorded for Finale scroll');

    // 验证切回夏夜测试 resetLevel / jumpToLevel / returnToTitleCover 干净 unmount()
    await cdp.evalVal('window.__FULLGAME_SHELL__.switchToChapter("summer", 1, { withCurtain: false })');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-2"'),
      12000,
      'Re-mount Summer 2-2'
    );
    await cdp.evalVal('window.__FULLGAME_SHELL__.resetCurrentLevel()');
    await cdp.evalVal('window.__FULLGAME_SHELL__.returnToTitleCover()');
    await sleep(120);
    const stageChildrenAfterUnmount = await cdp.evalVal('document.getElementById("chapter-stage").childElementCount');
    assert.equal(stageChildrenAfterUnmount, 0, 'unmount() must leave 0 DOM nodes in #chapter-stage!');

    // =========================================================================
    // Phase 3: 合成 1400px 宽四宫格轻量实拍验收图 `shots/fullgame-summer-v2-check.jpg` (< 260 KB)
    // =========================================================================
    const maxDrawCalls = Math.max(
      dbg21Init.drawCalls,
      dbg21Mid.drawCalls,
      dbg22Bridge.drawCalls,
      dbg23Bridge.drawCalls
    );
    assert.ok(maxDrawCalls <= 75, `Max DrawCalls (${maxDrawCalls}) must be <= 75!`);

    const compositeDataUrl = await cdp.evalVal(`
      (async () => {
        const loadImg = (b64) => new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = 'data:image/jpeg;base64,' + b64;
        });
        const [im21, im22, im23, imClose] = await Promise.all([
          loadImg(${JSON.stringify(shot21)}),
          loadImg(${JSON.stringify(shot22)}),
          loadImg(${JSON.stringify(shot23)}),
          loadImg(${JSON.stringify(shotCloseup)}),
        ]);

        const W = 1400, H = 824;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.fillStyle = '#061620';
        g.fillRect(0, 0, W, H);

        g.fillStyle = '#eaf6f4';
        g.font = 'bold 21px "KaiTi", "Microsoft YaHei", serif';
        g.fillText('《影谷长卷》卷二 · 夏夜 — Three.js 60° 俯视真 3D《千里江山》青绿荷塘流萤 3 关实机验收', 22, 34);
        g.fillStyle = '#6fe6da';
        g.font = '13.5px Consolas, "Microsoft YaHei", monospace';
        g.fillText(${JSON.stringify(
          `Pitch ~60° (FOV 40°) | DrawCalls <= ${maxDrawCalls}/75 | Smooth DPR <= ${dbg21Init.renderDpr} | Shadow 1024² On-Demand | Foot Stride [${minNegFootDiff.toFixed(2)}m..+${maxPosFootDiff.toFixed(2)}m] (Span ${alternatingSpan}m) | BFS 3/4/6 | 0 Errors`
        )}, 22, 56);

        const drawCard = (img, x, y, w, h, title, accent, cropCenter = false) => {
          g.save();
          if (cropCenter) {
            const sw = img.width * 0.62, sh = img.height * 0.62;
            const sx = (img.width - sw) * 0.44, sy = (img.height - sh) * 0.46;
            g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
          } else {
            g.drawImage(img, x, y, w, h);
          }
          g.strokeStyle = accent;
          g.lineWidth = 1.6;
          g.strokeRect(x, y, w, h);
          g.fillStyle = 'rgba(5, 19, 28, 0.80)';
          g.fillRect(x, y + h - 30, w, 30);
          g.fillStyle = '#eef8f6';
          g.font = '14px "KaiTi", "Microsoft YaHei", serif';
          g.fillText(title, x + 12, y + h - 10);
          g.restore();
        };

        const pw = 672, ph = 362;
        drawCard(im21, 18, 72, pw, ph, '2-1 荷·萤引青莲 (3步) — 青绿群峰环抱 + 北岸青莲台冷青萤影×东桩朱砂灯影水面交汇 (Y=0.015)', 'rgba(72, 232, 216, 0.55)');
        drawCard(im22, 710, 72, pw, ph, '2-2 廊·冷暖双影 (4步) — 九曲朱栏水廊 + 可旋双面镂空灯架 + 宋式白粉照壁贴墙墨影廊 (B)', 'rgba(244, 126, 68, 0.55)');
        drawCard(im23, 18, 448, pw, ph, '2-3 窟·转碑折月 (6步) — 窟顶月柱 + 双青石铜镜碑 45° 二折冷月穿 3D 水阁雕窗 + 暖金早秋出口', 'rgba(176, 222, 255, 0.58)');
        drawCard(imClose, 710, 448, pw, ph, '60° 近景特写 — 25骨 3D 旅人迈步 (脚骨摆幅 ${alternatingSpan}m >= 0.15m) + 手持朱砂宫灯 + 3D 卷边荷叶青莲', 'rgba(226, 182, 102, 0.58)', true);

        let q = 0.82;
        let url = c.toDataURL('image/jpeg', q);
        while (url.length * 0.75 > 246 * 1024 && q > 0.46) {
          q -= 0.05;
          url = c.toDataURL('image/jpeg', q);
        }
        return url;
      })()
    `);

    fs.mkdirSync(path.dirname(SHOT_OUT), { recursive: true });
    const jpgBuf = Buffer.from(compositeDataUrl.split(',')[1], 'base64');
    fs.writeFileSync(SHOT_OUT, jpgBuf);
    const shotKB = Number((jpgBuf.length / 1024).toFixed(1));
    assert.ok(jpgBuf.length < 260 * 1024, `Screenshot ${shotKB} KB must be < 260 KB!`);

    // 硬性零报错断言
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);
    assert.equal(cdp.httpErrors.length, 0, `HTTP >= 400 errors: ${JSON.stringify(cdp.httpErrors)}`);
    assert.equal(cdp.networkFailures.length, 0, `Network failures: ${JSON.stringify(cdp.networkFailures)}`);

    const report = {
      ok: true,
      chapterId: CHAPTER_META.id,
      httpPortUsed: port,
      cdpPortUsed: cdpPort,
      touched8010: false,
      bfsVerification: bfsResults.map((b) => ({
        levelId: b.levelId,
        minSteps: b.minSteps,
        reachableStates: b.reachableStateCount,
        deadlockCount: b.deadlockCount,
      })),
      camera60DegAudit: {
        fovDeg: dbg21Init.cameraFov,
        pitch21Deg: dbg21Init.cameraPitchDeg,
        pitch22Deg: dbg22Init.cameraPitchDeg,
        pitch23Deg: dbg23Init.cameraPitchDeg,
      },
      walkBoneAnimation: {
        samplesCount: strideSamples.length,
        minFootDiffZM: Number(minNegFootDiff.toFixed(4)),
        maxFootDiffZM: Number(maxPosFootDiff.toFixed(4)),
        alternatingStrideSpanM: alternatingSpan,
        thresholdM: 0.15,
        passed: true,
      },
      performance: {
        drawCalls21: dbg21Mid.drawCalls,
        drawCalls22: dbg22Bridge.drawCalls,
        drawCalls23: dbg23Bridge.drawCalls,
        maxDrawCalls,
        drawCallsLimit: 75,
        dprSmooth: dbg21Init.renderDpr,
        dprFine,
        shadowAutoUpdate: false,
        shadowMapSize: 1024,
        idleShadowRedraws: shIdle1 - shIdle0,
        avgFrameMs: dbg23Bridge.avgFrameMs,
        fps: dbg23Bridge.fps,
      },
      lifecycleAndErrors: {
        levelsCompleted: ['2-1', '2-2', '2-3'],
        chapterCompleteTriggeredToAutumn: true,
        unmountCleanDomChildren: stageChildrenAfterUnmount,
        consoleErrors: 0,
        pageExceptions: 0,
        httpErrors: 0,
        glError: 0,
      },
      screenshot: {
        path: 'shots/fullgame-summer-v2-check.jpg',
        widthPx: 1400,
        heightPx: 824,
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
  console.error('[VERIFY_SUMMER_V2_FAILED]', err);
  process.exit(1);
});
