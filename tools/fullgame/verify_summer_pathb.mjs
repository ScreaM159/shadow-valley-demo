#!/usr/bin/env node
/**
 * 《影谷长卷》卷二 · 夏夜 `2-1 荷·萤引青莲` Path B 博物馆级 WebGL2 2.5D 精品试点独立验收脚本
 * (`tools/fullgame/verify_summer_pathb.mjs` — 严禁触碰 8010 端口及任何受保护文件)
 *
 * 验收覆盖项：
 *  1. BFS 零死锁数学证明：`2-1` (3 步)、`2-2` (4 步)、`2-3` (6 步)，`deadlockCount === 0`；
 *  2. 原画地标 UV 对齐精度断言：`2-1` 全部核心交互点与 `summer_2_1_lotus_pond.jpg` 手绘地标误差 `<= 2%`；
 *  3. 随机非 8010 端口启动静态服务 + 无头 Chrome 打开真实 `fullgame/index.html` 进入卷二：
 *     - 校验 `2-1` 采用 `pathB_webgl2_25d` 管线，`smooth` 档 DPR `<= 1.25`，`fine` 档 DPR `<= 1.5`；
 *     - 校验 WebGL2 帧耗时 `< 3.0 ms`（稳跑 60 FPS），60° 俯视柔性水墨旅人身高 `52~62 px` 且迈步双腿交替摆动；
 *     - 实测跑通 `2-1` 完整 3 步（WASD/点击走石拱桥引流萤驻北岸青莲台 → 返东岸木灯柱挂朱砂宫灯合双色水影 → 踏水影入西岸青莲水榭重檐下过关）；
 *     - 实测验证自动切入并通关 `2-2` 与 `2-3`，触发跨季卷幕入早秋，以及切回 `2-1` 并 `unmount()` 完整销毁所有 WebGL / DOM 资源；
 *     - 硬性零报错：Console errors = 0, Page exceptions = 0, WebGL errors = 0, HTTP >= 400 = 0；
 *  4. 导出 1400px 宽精品四联验收图 `shots/pilot-summer-2-1-pathb.jpg` (`< 260 KB`)：
 *     包含 `2-1` 初始夜景全景、冷暖双影合桥 + 旅人踏影过莲池全景，以及 2× 放大特写框（展示旅人与画卷融合度、实时水波倒影与法线光照石阶/真前景重檐遮挡质感）。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CHAPTER_META, solveAllSummerLevels } from '../../src/fullgame/summer/summerChapter.mjs';
import { SUMMER_PANEL_W, SUMMER_PANEL_H, getSummerLevelConfig } from '../../src/fullgame/summer/summerLogic.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOT_OUT = path.join(ROOT_DIR, 'shots', 'pilot-summer-2-1-pathb.jpg');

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
    await sleep(75);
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

function verifyProtectedNonSummerBaseline() {
  const baselinePath = path.join(ROOT_DIR, 'tools', 'fullgame', 'protected_baseline_sha256.json');
  if (!fs.existsSync(baselinePath)) return { checked: 0 };
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const historicPrefixes = ['assets/', 'vendor/', 'src/pilot25d/', 'src/client/', 'src/logic/', 'src/threejs/'];
  let checked = 0;
  const touched = [];
  for (const [relRaw, meta] of Object.entries(baseline.hashes)) {
    const rel = relRaw.replace(/\\/g, '/');
    if (!historicPrefixes.some((p) => rel.startsWith(p))) continue;
    checked++;
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) {
      touched.push({ file: rel, reason: 'missing' });
      continue;
    }
    const buf = fs.readFileSync(full);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (sha !== meta.sha256) {
      touched.push({ file: rel, reason: 'modified' });
    }
  }
  assert.equal(touched.length, 0, `Protected assets/pilot25d/vendor files touched: ${JSON.stringify(touched)}`);
  return { checked, modifiedProtectedAssets: 0 };
}

function verify21PaintingUvLandmarks() {
  const cfg = getSummerLevelConfig(0);
  const toUV = (pt) => ({ u: pt.x / SUMMER_PANEL_W, v: pt.y / SUMMER_PANEL_H });
  const checks = [
    { name: 'eastPostPos', actual: toUV(cfg.eastPostPos), ref: { u: 0.685, v: 0.720 }, maxErr: 0.02 },
    { name: 'fireflyNestPos (arch bridge)', actual: toUV(cfg.fireflyNestPos), ref: { u: 0.830, v: 0.430 }, maxErr: 0.02 },
    { name: 'lotusPedestalPos (Qinglian altar)', actual: toUV(cfg.lotusPedestalPos), ref: { u: 0.618, v: 0.315 }, maxErr: 0.02 },
    { name: 'eastWaterStepPos', actual: toUV(cfg.eastWaterStepPos), ref: { u: 0.665, v: 0.785 }, maxErr: 0.02 },
    { name: 'goalPos (West Qinglian pavilion)', actual: toUV(cfg.goalPos), ref: { u: 0.215, v: 0.605 }, maxErr: 0.02 },
  ];
  const report = [];
  for (const c of checks) {
    const du = Math.abs(c.actual.u - c.ref.u);
    const dv = Math.abs(c.actual.v - c.ref.v);
    assert.ok(
      du <= c.maxErr && dv <= c.maxErr,
      `UV landmark ${c.name} exceeded <=2% error! actual=(${c.actual.u.toFixed(3)},${c.actual.v.toFixed(3)}) vs ref=(${c.ref.u},${c.ref.v})`
    );
    report.push({
      landmark: c.name,
      uv: [Number(c.actual.u.toFixed(4)), Number(c.actual.v.toFixed(4))],
      maxAxisErrPct: Number((Math.max(du, dv) * 100).toFixed(2)),
    });
  }
  return report;
}

async function main() {
  // =========================================================================
  // Phase 1: BFS 零死锁与原画地标 UV <= 2% 精度静态审计
  // =========================================================================
  const bfsResults = solveAllSummerLevels();
  assert.equal(bfsResults.length, 3, 'Must verify all 3 Summer levels');
  const expectedSteps = { '2-1': 3, '2-2': 4, '2-3': 6 };
  for (const r of bfsResults) {
    assert.equal(r.solvable, true, `Level ${r.levelId} is not solvable!`);
    assert.equal(r.minSteps, expectedSteps[r.levelId], `Level ${r.levelId} expected ${expectedSteps[r.levelId]} steps, got ${r.minSteps}`);
    assert.equal(r.deadlockCount, 0, `Level ${r.levelId} has ${r.deadlockCount} deadlocks!`);
  }
  const boundaryAudit = verifyProtectedNonSummerBaseline();
  const uvAudit = verify21PaintingUvLandmarks();

  // =========================================================================
  // Phase 2: 随机非 8010 端口 + 无头 Chrome 打开真实 `fullgame/index.html`
  // =========================================================================
  const { server, port } = await startStaticServerNever8010();
  const cdpPort = await getFreePortNever8010();
  assert.notEqual(port, 8010);
  assert.notEqual(cdpPort, 8010);

  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_summer_pathb_'));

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
    await cdp.evalVal(`(() => {
      const btn = document.querySelector('[data-jump-season="summer"]');
      if (btn) btn.click();
      else window.__FULLGAME_SHELL__.switchToChapter('summer', 0, { withCurtain: false });
    })()`);

    await waitUntil(
      () =>
        cdp.evalVal(`(() => {
          const st = window.__FULLGAME_SHELL__.getState();
          return !st.isTransitioning && st.chapterDebug?.sceneReady === true && st.chapterDebug?.levelId === '2-1';
        })()`),
      20000,
      'Summer 2-1 Path B WebGL2 mount ready'
    );
    await sleep(280);

    // --- 校验 2-1 Path B 管线、DPR 限幅、旅人 60° 俯视比例与 WebGL 零错误 ---
    const dbg21Init = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(dbg21Init.chapterId, 'summer');
    assert.equal(dbg21Init.levelId, '2-1');
    assert.equal(dbg21Init.rendererMode, 'pathB_webgl2_25d', '2-1 must use Path B WebGL2 2.5D pipeline!');
    assert.equal(dbg21Init.webglVersion, 'webgl2', '2-1 must run on WebGL2!');
    assert.ok(dbg21Init.renderDpr <= 1.25, `Smooth DPR (${dbg21Init.renderDpr}) must be <= 1.25!`);
    assert.ok(
      dbg21Init.travelerHeightPx >= 52 && dbg21Init.travelerHeightPx <= 62,
      `Traveler height (${dbg21Init.travelerHeightPx}px) must be in 52..62px for 60° overhead scale!`
    );
    assert.equal(dbg21Init.fireflyCount, 24, 'Must render 24 fluttering azurite fireflies');
    assert.equal(dbg21Init.glError, 0, 'WebGL error must be 0!');

    // 校验 fine 档 DPR === 1.5 并切回 smooth <= 1.25
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("fine")');
    await sleep(90);
    const dprFine = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().renderDpr');
    assert.ok(dprFine <= 1.5 && dprFine > 1.25, `Fine DPR (${dprFine}) must be in (1.25..1.5]!`);
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("smooth")');
    await sleep(140);

    // 抓拍 Shot 1: 2-1 初始夜景全景（东岸青石台提灯 + 石拱桥 24 粒石青流萤）
    const shotInit = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;

    // --- 测试 WASD 键盘操控与真实鼠标左键点击石拱桥引流萤 -> 北岸青莲台 ---
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.setKeyState('KeyD', true);
      ch.setKeyState('KeyW', true);
      ch.advanceFrames(18, 1 / 60);
      ch.setKeyState('KeyD', false);
      ch.setKeyState('KeyW', false);
    })()`);

    // 真实鼠标左键点击曲拱石桥上的流萤群 (1122, 326)
    const bridgeClickPt = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().worldToClient(1122, 326)');
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: bridgeClickPt.clientX,
      y: bridgeClickPt.clientY,
      button: 'left',
      clickCount: 1,
    });
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: bridgeClickPt.clientX,
      y: bridgeClickPt.clientY,
      button: 'left',
      clickCount: 1,
    });

    const footDiffSamples = [];
    for (let i = 0; i < 12; i++) {
      await sleep(95);
      const s = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
      if (s.walkBlend > 0.2) footDiffSamples.push(s.footDiffPx);
    }

    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().fireflyState === "following"'),
      5000,
      '2-1 fireflies attracted on stone arch bridge'
    );

    // 走过曲拱石桥中段时抓拍一张石拱桥流萤冷青光 + 手持朱砂暖光 Sobel 法线凹凸石阶与前侧石栏遮挡素材
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(1052, 294, null)');
    await sleep(360);
    const shotArchBridge = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;

    // Step 1 完成：引流萤走至北岸【青莲台】(831, 236) 定驻 -> 投射冷青墨晕贴水影！
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(831, 236, "pedestal")');
    for (let i = 0; i < 10; i++) {
      await sleep(90);
      const s = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
      if (s.walkBlend > 0.2) footDiffSamples.push(s.footDiffPx);
    }
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().fireflyState === "lotus_pedestal"'),
      6000,
      '2-1 fireflies settled on North Qinglian altar'
    );

    assert.ok(footDiffSamples.length >= 4, `Expected >= 4 walking stride samples, got ${footDiffSamples.length}`);
    const maxFootPx = Math.max(...footDiffSamples);
    const minFootPx = Math.min(...footDiffSamples);
    assert.ok(
      maxFootPx >= 2.0 && minFootPx <= -2.0,
      `60FPS dual-leg IK boots must alternate left/right! Got [${minFootPx}, +${maxFootPx}] px`
    );

    // Step 2 完成：返回东岸木灯柱挂上朱砂宫灯 -> 冷暖双色水影在池心丝滑交汇！
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(938, 555, "east_post")');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().bridgeConnected === true'),
      9000,
      '2-1 cold-warm dual water shadow bridge connected'
    );
    // 让光学桥晕过渡稳定至 1.0
    await sleep(420);

    // Step 3 途中：踏上池心双色交汇水影桥 (688, 600) 荡开冷暖双色墨圈涟漪，抓拍全景与 2× 特写！
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(688, 600, null)');
    await waitUntil(
      async () => {
        const p = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().playerPos');
        return Math.hypot(p.x - 688, p.y - 600) <= 18;
      },
      5000,
      'Traveler reached mid-pond dual-color water shadow confluence'
    );
    // 再轻移半步确保水影面涟漪圈鲜活绽放
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(646, 597, null);
      ch.advanceFrames(24, 1 / 60);
    })()`);
    await sleep(80);

    const shotBridgeFull = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;
    const dbg21Bridge = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');

    assert.ok(
      dbg21Bridge.avgFrameMs < 3.0,
      `WebGL2 avgFrameMs (${dbg21Bridge.avgFrameMs} ms) must be < 3.0 ms!`
    );
    assert.equal(dbg21Bridge.glError, 0, 'WebGL error must be 0 on active dual-shadow bridge!');
    assert.ok(dbg21Bridge.drawCalls <= 15, `2-1 Path B DrawCalls (${dbg21Bridge.drawCalls}) should be ultra-lean!`);

    // 步入西岸青莲水榭双层重檐与南红木前柱内侧（抓拍真前景建筑遮挡瞬间，随后完成过关自动入 2-2！）
    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(314, 488, null);
      ch.advanceFrames(115, 1 / 60);
    })()`);
    const shotWestPavOcc = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data;

    // 步入亭心触发 2-1 过关 -> 自动切入 2-2！
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().walkTo(290, 466, null)');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-2"'),
      8000,
      'auto transition 2-1 -> 2-2'
    );
    await sleep(200);

    // --- 验证 2-2 与 2-3 完整兼容可通关且 0 报错 ---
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
      ch.walkTo(255, 225, null);
      for (let i = 0; i < 420; i++) ch.advanceFrames(1, 1 / 60);
    })()`);

    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "2-3"'),
      6000,
      'auto transition 2-2 -> 2-3'
    );
    await sleep(180);

    await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkTo(1055, 515, 'stele1');
      for (let i = 0; i < 85; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele1');
      ch.walkTo(945, 220, 'stele2');
      for (let i = 0; i < 225; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele2');
      ch.walkTo(1130, 355, 'fireflies');
      for (let i = 0; i < 155; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(535, 455, 'midPerch');
      for (let i = 0; i < 285; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(185, 360, null);
      for (let i = 0; i < 300; i++) ch.advanceFrames(1, 1 / 60);
    })()`);

    await waitUntil(
      () =>
        cdp.evalVal(`(() => {
          const st = window.__FULLGAME_SHELL__.getState();
          return st.completedLevels.includes('2-3') && (st.isTransitioning || st.activeSeasonId === 'autumn');
        })()`),
      8000,
      'Summer 2-3 onChapterComplete -> Autumn transition'
    );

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

    // 验证切回 2-1 Path B 重置及 unmount() 干净释放所有 WebGL / DOM 资源
    await cdp.evalVal('window.__FULLGAME_SHELL__.switchToChapter("summer", 0, { withCurtain: false })');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.rendererMode === "pathB_webgl2_25d"'),
      12000,
      'Re-mount Summer 2-1 Path B'
    );
    await cdp.evalVal('window.__FULLGAME_SHELL__.resetCurrentLevel()');
    await cdp.evalVal('window.__FULLGAME_SHELL__.returnToTitleCover()');
    await sleep(120);
    const stageChildrenAfterUnmount = await cdp.evalVal('document.getElementById("chapter-stage").childElementCount');
    assert.equal(stageChildrenAfterUnmount, 0, 'unmount() must leave 0 DOM nodes in #chapter-stage!');

    // =========================================================================
    // Phase 3: 合成 1400px 轻量精品验收图 `shots/pilot-summer-2-1-pathb.jpg` (< 260 KB)
    // =========================================================================
    const compositeDataUrl = await cdp.evalVal(`
      (async () => {
        const loadImg = (b64) => new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = 'data:image/jpeg;base64,' + b64;
        });
        const [imInit, imBridge, imArch, imPav] = await Promise.all([
          loadImg(${JSON.stringify(shotInit)}),
          loadImg(${JSON.stringify(shotBridgeFull)}),
          loadImg(${JSON.stringify(shotArchBridge)}),
          loadImg(${JSON.stringify(shotWestPavOcc)}),
        ]);

        const W = 1400, H = 844;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.fillStyle = '#06151e';
        g.fillRect(0, 0, W, H);

        g.fillStyle = '#eef8f6';
        g.font = 'bold 20.5px "KaiTi", "Microsoft YaHei", serif';
        g.fillText('《影谷长卷》卷二 · 夏夜 2-1「荷·萤引青莲」— Path B《千里江山图》WebGL2 2.5D 博物馆级精品试点验收', 20, 32);
        g.fillStyle = '#6fe8dc';
        g.font = '12.8px Consolas, "Microsoft YaHei", monospace';
        g.fillText(${JSON.stringify(
          `WebGL2 Sobel 3-Light + Water Refraction + True Y-Occlusion | Frame ${dbg21Bridge.avgFrameMs}ms (<3ms) | DrawCalls ${dbg21Bridge.drawCalls} | Smooth DPR ${dbg21Init.renderDpr} / Fine ${dprFine} | Traveler ${dbg21Init.travelerHeightPx}px | BFS 3/4/6 | 0 Errors`
        )}, 20, 52);

        const captionBelow = (x, y, imgH, w, title, accent) => {
          g.strokeStyle = accent;
          g.lineWidth = 1.5;
          g.strokeRect(x, y, w, imgH + 27);
          g.fillStyle = 'rgba(5, 19, 28, 0.94)';
          g.fillRect(x + 1, y + imgH, w - 2, 26);
          g.fillStyle = '#eefaf8';
          g.font = '12.5px "KaiTi", "Microsoft YaHei", serif';
          g.fillText(title, x + 10, y + imgH + 18);
        };

        const pw = 672, phTop = 354, phBot = 342;
        // 1. Top-Left: 2-1 初始夜景全景（零遮挡展示底部 UI 与全幅画心）
        g.drawImage(imInit, 18, 66, pw, phTop);
        captionBelow(18, 66, phTop, pw, '① 2-1 初始夜景全景 — 东岸青石台提灯启程（木杆空钩未挂灯）+ 曲拱石桥 24 粒石青流萤映栏', 'rgba(88, 240, 226, 0.58)');

        // 2. Top-Right: 2-1 冷暖双影合桥 + 旅人踏影过莲池全景
        g.drawImage(imBridge, 710, 66, pw, phTop);
        captionBelow(710, 66, phTop, pw, '② 冷暖双影合桥全景 — 北岸青莲台冷青水影 × 东岸木柱朱砂暖影池心交汇 + 旅人踏影渡莲池', 'rgba(255, 139, 66, 0.62)');

        // 3. Bottom-Left: 2x 放大特写框 I — 莲池双色水影、60FPS 柔性水墨旅人、水波倒影与踏足双色墨圈涟漪
        {
          const x = 18, y = 460;
          const sw = imBridge.width * 0.44;
          const sh = sw * (phBot / pw);
          const sx = imBridge.width * 0.27;
          const sy = imBridge.height * 0.49;
          g.drawImage(imBridge, sx, sy, sw, sh, x, y, pw, phBot);
          captionBelow(x, y, phBot, pw, '③ 2× 放大特写（人画融合 & 水波倒影）— 60FPS 柔性水墨旅人双色边缘光 + 踏影双色涟漪 + 荷叶零畸变', 'rgba(104, 242, 224, 0.68)');
        }

        // 4. Bottom-Right: 2x 放大双拼特写框 II — Sobel 法线双色光照石拱桥栏杆 & 西岸水榭双层重檐真前景遮挡
        {
          const x = 710, y = 460, hw = Math.floor(pw / 2);
          const sw1 = imArch.width * 0.30;
          const sh1 = sw1 * (phBot / hw);
          const sx1 = imArch.width * 0.64;
          const sy1 = imArch.height * 0.21;
          g.drawImage(imArch, sx1, sy1, sw1, sh1, x, y, hw - 1, phBot);

          const sw2 = imPav.width * 0.30;
          const sh2 = sw2 * (phBot / hw);
          const sx2 = imPav.width * 0.10;
          const sy2 = imPav.height * 0.39;
          g.drawImage(imPav, sx2, sy2, sw2, sh2, x + hw + 1, y, pw - hw - 1, phBot);

          g.fillStyle = 'rgba(226, 188, 114, 0.70)';
          g.fillRect(x + hw - 1, y, 2, phBot);
          captionBelow(x, y, phBot, pw, '④ 2× 放大特写（法线石阶 & 前景遮挡）— 左：流萤冷青×提灯暖红照亮石桥砖纹｜右：水榭重檐前柱真遮挡', 'rgba(236, 186, 108, 0.68)');
        }

        let q = 0.84;
        let url = c.toDataURL('image/jpeg', q);
        while (url.length * 0.75 > 246 * 1024 && q > 0.46) {
          q -= 0.04;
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
      pilotLevel: '2-1 荷·萤引青莲 (Path B WebGL2 2.5D)',
      httpPortUsed: port,
      cdpPortUsed: cdpPort,
      touched8010: false,
      protectedBaselineAudit: boundaryAudit,
      uvLandmarkAccuracyAudit: uvAudit,
      bfsVerification: bfsResults.map((b) => ({
        levelId: b.levelId,
        minSteps: b.minSteps,
        reachableStates: b.reachableStateCount,
        deadlockCount: b.deadlockCount,
      })),
      travelerRig60Audit: {
        heightPx: dbg21Init.travelerHeightPx,
        minFootDiffPx: minFootPx,
        maxFootDiffPx: maxFootPx,
        strideSamples: footDiffSamples.length,
      },
      performance: {
        rendererMode: dbg21Bridge.rendererMode,
        webglVersion: dbg21Bridge.webglVersion,
        avgFrameMs: dbg21Bridge.avgFrameMs,
        frameMsRedline: 3.0,
        fps: dbg21Bridge.fps,
        drawCalls21: dbg21Bridge.drawCalls,
        dprSmooth: dbg21Init.renderDpr,
        dprFine,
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
        path: 'shots/pilot-summer-2-1-pathb.jpg',
        widthPx: 1400,
        heightPx: 844,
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
  console.error('[VERIFY_SUMMER_PATHB_FAILED]', err);
  process.exit(1);
});
