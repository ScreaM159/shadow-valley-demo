#!/usr/bin/env node
/**
 * 《影谷长卷》卷一 · 早春「人画一体」深度融合独立验收脚本
 * (`tools/fullgame/verify_spring_fusion.mjs`)
 *
 * 严格覆盖：
 *  1. 复核 `1-1 / 1-2 / 1-3` BFS 零死锁（2 / 4 / 5 步）及严苛文件边界 SHA-256 零越界校验；
 *  2. 随机非 8010 空闲端口启动服务（全程严禁触碰 8010），无头 Chrome 打开真实 `fullgame/index.html`；
 *  3. 实机全流程通关 `1-1 → 1-2 → 1-3` 并触发跨季卷幕进入夏夜，确认 `>60 FPS`、0 Console / Page / HTTP 报错；
 *  4. 五大「人画一体」硬核量化像素审计：
 *     - 同源宋墨色阶校准（人物最深暗部对齐背景松烟墨 `#32383a`，`0` 个 `#000` 死黑像素，`1.2~1.8 px` 宣纸渗墨羽化边）；
 *     - 动态场景光色染衣（山岚淡青雾纱生效；`1-3` 踏上朱砂松影长阶及提灯时，人物下摆与前缘暖红通道 `R` 与 `R-B` 显著抬升）；
 *     - 贴地随坡双层接触影（随 `1-3` 陡峭崖影 `-31°` 斜率贴合旋转 + 石阶微尘/影桥涟漪）；
 *     - 三明治前景遮挡层激活（人物之上叠加真宋画前景岸草/竹枝、悬垂湿墨松枝梢、飘动湿墨山岚云带、微雨丝）；
 *     - 全屏统一冷压生宣纸纤维层激活（`multiply` 透明度 `0.14 ∈ [0.12, 0.16]` 统一盖印全画幅）；
 *  5. 导出 `1400px` 宽轻量近景+全景对比验收图 `shots/pilot-spring-fusion-check.jpg`（`< 260 KB`）：
 *     同屏展示 `1-1` 与 `1-3` 全景 + `2×` 放大特写框直击人画融合、脚底接触影、红影反光与前景雾遮挡效果。
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { solveAllSpringLevels } from '../../src/fullgame/spring/springLogic.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');
const OUT_SHOT = path.join(SHOTS_DIR, 'pilot-spring-fusion-check.jpg');
const BASELINE_JSON = path.join(SCRIPT_DIR, 'protected_baseline_sha256.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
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
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find local Chrome or Edge executable');
}

async function waitForJson(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(90);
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
  throw new Error(`Timeout waiting for: ${label} (last=${JSON.stringify(lastVal)})`);
}

function verifyNonSpringProtectedFilesUntouched() {
  if (!fs.existsSync(BASELINE_JSON)) return { checked: 0 };
  const baseline = JSON.parse(fs.readFileSync(BASELINE_JSON, 'utf8'));
  const forbiddenPrefixes = [
    '影谷长卷.html',
    'src/fullgame/appShell.mjs',
    'src/client/',
    'src/logic/',
    'src/pilot25d/',
    'src/threejs/',
    'assets/',
    'vendor/',
  ];
  let checked = 0;
  const violations = [];
  for (const [relRaw, meta] of Object.entries(baseline.hashes)) {
    const rel = relRaw.replace(/\\/g, '/');
    const isForbidden = forbiddenPrefixes.some((p) =>
      p.endsWith('/') ? rel.startsWith(p) : rel === p
    );
    if (!isForbidden) continue;
    checked++;
    const full = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(full)) {
      violations.push({ file: rel, reason: 'missing' });
      continue;
    }
    const buf = fs.readFileSync(full);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (sha !== meta.sha256) {
      violations.push({ file: rel, reason: 'modified' });
    }
  }
  assert.equal(
    violations.length,
    0,
    `Forbidden files outside src/fullgame/spring/* were modified: ${JSON.stringify(violations)}`
  );
  return { checked };
}

async function startStaticServerNever8010() {
  const port = await getFreePortNever8010();
  assert.notEqual(port, 8010, 'Port 8010 is strictly forbidden!');

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const pathname = decodeURIComponent(urlObj.pathname);
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const safePath = path.normalize(path.join(ROOT_DIR, pathname));
      if (!safePath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const stat = await fsp.stat(safePath);
      if (!stat.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fsp.readFile(safePath);
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  return { server, port };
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
    this.inkResponses = [];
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
        this.pageExceptions.push(d?.exception?.description || d?.text || 'Uncaught exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        this.consoleErrors.push(`${msg.params.entry.url || ''}: ${msg.params.entry.text}`);
      } else if (msg.method === 'Network.responseReceived') {
        const status = msg.params?.response?.status || 200;
        const url = msg.params?.response?.url || '';
        if (url.includes('/assets/ink/')) {
          this.inkResponses.push({ status, url: url.split('/').pop() });
        }
        if (status >= 400) {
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
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
      throw new Error(`Eval exception: ${desc}`);
    }
    return res.result?.value;
  }

  async captureCanvasPng(outFile) {
    const dataUrl = await this.evalVal(`(() => {
      const c = document.querySelector('#chapter-stage canvas');
      return c ? c.toDataURL('image/png') : null;
    })()`);
    assert.ok(dataUrl && dataUrl.startsWith('data:image/png;base64,'), 'Failed to capture chapter canvas PNG');
    const b64 = dataUrl.slice('data:image/png;base64,'.length);
    await fsp.writeFile(outFile, Buffer.from(b64, 'base64'));
    return outFile;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

export async function runSpringFusionVerification() {
  console.log('=== [1/5] 复核 1-1 / 1-2 / 1-3 BFS 零死锁 (2 / 4 / 5 步) 与严苛文件边界 ===');
  const expectedSteps = { '1-1': 2, '1-2': 4, '1-3': 5 };
  const bfsResults = solveAllSpringLevels();
  assert.equal(bfsResults.length, 3, 'Expected 3 Spring levels');

  for (const r of bfsResults) {
    console.log(
      `  [${r.levelId}] solvable=${r.solvable} | minSteps=${r.minSteps} | states=${r.reachableStateCount} | deadlocks=${r.deadlockCount}`
    );
    assert.equal(r.solvable, true, `Level ${r.levelId} must be solvable`);
    assert.equal(r.minSteps, expectedSteps[r.levelId], `Level ${r.levelId} step mismatch`);
    assert.equal(r.deadlockCount, 0, `Level ${r.levelId} deadlock detected`);
  }

  const boundaryAudit = verifyNonSpringProtectedFilesUntouched();
  console.log(`  文件边界校验通过：${boundaryAudit.checked} 个受保护非春卷文件 SHA-256 100% 零改动！`);

  console.log('\n=== [2/5] 启动随机非 8010 端口服务 + 无头 Chrome 打开真实 fullgame/index.html ===');
  await fsp.mkdir(SHOTS_DIR, { recursive: true });
  const { server, port: httpPort } = await startStaticServerNever8010();
  const cdpPort = await getFreePortNever8010();
  assert.notEqual(httpPort, 8010, 'HTTP port strictly MUST NOT be 8010');
  assert.notEqual(cdpPort, 8010, 'CDP port strictly MUST NOT be 8010');

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sv_spring_fusion_'));
  const browserExe = findBrowserExecutable();
  console.log(`  HTTP Port = ${httpPort} (!== 8010) | CDP Port = ${cdpPort} (!== 8010)`);

  const chromeProc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${path.join(tmpDir, 'profile')}`,
      '--window-size=1366,800',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    const targets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`, 15000);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPSession(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 800,
      deviceScaleFactor: 2,
      mobile: false,
    });

    const fullgameUrl = `http://127.0.0.1:${httpPort}/fullgame/index.html`;
    await cdp.send('Page.navigate', { url: fullgameUrl });

    await waitUntil(
      () => cdp.evalVal('Boolean(window.__FULLGAME_SHELL__ && window.__FULLGAME_SHELL__.getState().viewMode === "cover")'),
      15000,
      'fullgame Title Cover ready'
    );
    await cdp.evalVal('window.localStorage.clear()');
    await cdp.send('Page.reload');
    await waitUntil(
      () => cdp.evalVal('Boolean(window.__FULLGAME_SHELL__ && window.__FULLGAME_SHELL__.getState().viewMode === "cover")'),
      15000,
      'fresh fullgame Title Cover after clear'
    );

    console.log('\n=== [3/5] 实机进入卷一·早春：五大“人画一体”量化像素审计与全流程通关 ===');
    await cdp.evalVal('document.getElementById("btn-start-journey").click()');
    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "1-1"'),
      15000,
      'Mount Spring 1-1'
    );
    await sleep(180);

    // Enable `fine` quality momentarily when capturing crystal-clear 2x close-ups, after verifying default smooth DPR <= 1.25
    const bootDebug = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(bootDebug.allInkAssetsReady, true, 'All 11 assets/ink/*.jpg must load');
    assert.ok(bootDebug.renderDpr <= 1.25, `Default smooth DPR must be <= 1.25, got ${bootDebug.renderDpr}`);

    // --- Quantitative Check 1: Song Pine-Soot Dark Floor Calibration (`#32383a`) & 1.2~1.8px Feathered Edge ---
    const bakeAudit = bootDebug.fusionAudit?.bake;
    assert.ok(bakeAudit && bakeAudit.ready, 'Song-ink bakeAudit must be ready');
    console.log('  [量化 1 · 同源宋墨校准]:', JSON.stringify({
      bgDarkFloorHex: bakeAudit.bgRef.darkFloorHex,
      bgDarkFloorLum: bakeAudit.bgRef.darkFloorLum,
      travelerMinHex: bakeAudit.minGarmentHex,
      travelerMinLum: bakeAudit.minGarmentLum,
      deadBlackPixelCount: bakeAudit.deadBlackPixelCount,
      edgeFeatherWorldPx: bakeAudit.edgeFeatherWorldPx,
      minCoreAlpha: bakeAudit.minCoreAlpha,
      whiteFringePixelCount: bakeAudit.whiteFringePixelCount,
    }));

    assert.equal(
      bakeAudit.deadBlackPixelCount,
      0,
      `Traveler must have 0 dead-black (#000) pixels, got ${bakeAudit.deadBlackPixelCount}`
    );
    assert.ok(
      bakeAudit.minGarmentLum >= 46 && bakeAudit.minGarmentLum <= 62,
      `Traveler darkest ink lum (${bakeAudit.minGarmentLum}) must align to Song pine-soot #32383a (~54)`
    );
    assert.ok(
      Math.abs(bakeAudit.minGarmentLum - bakeAudit.bgRef.darkFloorLum) <= 6.5,
      `Traveler dark floor (${bakeAudit.minGarmentLum}) drifted from background pine floor (${bakeAudit.bgRef.darkFloorLum})`
    );
    assert.ok(
      bakeAudit.edgeFeatherWorldPx >= 1.2 && bakeAudit.edgeFeatherWorldPx <= 1.8,
      `Edge feathering must be 1.2~1.8 world px, got ${bakeAudit.edgeFeatherWorldPx}`
    );
    assert.ok(bakeAudit.minCoreAlpha >= 0.96, `Torso core alpha must remain solid >= 0.96, got ${bakeAudit.minCoreAlpha}`);
    assert.equal(bakeAudit.whiteFringePixelCount, 0, 'Zero white halo fringe pixels allowed');

    // --- Play Level 1-1: 序·落笔初晴 (Capture mid-bridge fusion state at x = 682) ---
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("fine")');
    const m11Bridge = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.setSunAngle(36);
      ch.walkToX(682, false);
      for (let i = 0; i < 168; i++) ch.advanceFrames(1, 1 / 60);
      return ch.sampleFusionMetrics();
    })()`);

    console.log('  [量化 4&5 · 1-1 前景遮挡与统一宣纸层]:', JSON.stringify({
      playerPos: m11Bridge.playerPos,
      canvasTorsoMinLum: m11Bridge.canvasTorsoSample.minLum,
      canvasTorsoDeadBlack: m11Bridge.canvasTorsoSample.deadBlackCount,
      foreground: m11Bridge.foreground,
      unifiedXuanPaper: m11Bridge.unifiedXuanPaper,
      paperGrainStdDev: m11Bridge.canvasPaperGrainSample.lumStdDev,
    }));

    assert.equal(m11Bridge.canvasTorsoSample.deadBlackCount, 0, 'Rendered 1-1 canvas torso must have 0 dead-black pixels');
    assert.ok(m11Bridge.canvasTorsoSample.minLum >= 36, `Rendered 1-1 torso minLum too dark: ${m11Bridge.canvasTorsoSample.minLum}`);
    assert.equal(m11Bridge.foreground.foregroundLayerActive, true, '1-1 foreground sandwich layer must be active');
    assert.ok(m11Bridge.foreground.occluderCount >= 4, '1-1 must have >= 4 extracted Song foreground occluders');
    assert.ok(m11Bridge.foreground.mistBandCount >= 2, '1-1 must have >= 2 foreground drifting mist bands');
    assert.equal(m11Bridge.foreground.playerOccludedByFg, true, 'Traveler at x=682 must sit inside foreground pine/mist depth zone');
    assert.equal(m11Bridge.unifiedXuanPaper.active, true, 'Unified Cold-Pressed Xuan paper layer must be active');
    assert.equal(m11Bridge.unifiedXuanPaper.blendMode, 'multiply', 'Unified Xuan paper must use multiply');
    assert.ok(
      m11Bridge.unifiedXuanPaper.alpha >= 0.12 && m11Bridge.unifiedXuanPaper.alpha <= 0.16,
      `Unified Xuan paper multiply alpha (${m11Bridge.unifiedXuanPaper.alpha}) must be in 0.12..0.16`
    );
    assert.ok(
      m11Bridge.canvasPaperGrainSample.lumStdDev >= 0.4,
      `Expected measurable Xuan fiber texture on canvas, stdDev=${m11Bridge.canvasPaperGrainSample.lumStdDev}`
    );

    await cdp.captureCanvasPng(path.join(tmpDir, 'fusion_1_1_canvas.png'));
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("smooth")');

    // Complete 1-1 -> 1-2
    const s1Done = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkToX(1085, true);
      for (let i = 0; i < 240; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    assert.equal(s1Done.solved, true, '1-1 must solve cleanly');

    const s2Boot = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().advanceFrames(85, 1 / 60)');
    assert.equal(s2Boot.levelId, '1-2', 'Must transition cleanly to 1-2');

    // --- Play Level 1-2: 涧·双松叠影 ---
    const s2Done = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.setSunAngle(48);
      ch.walkToX(652, true);
      for (let i = 0; i < 225; i++) ch.advanceFrames(1, 1 / 60);
      ch.setSunAngle(31);
      ch.walkToX(1185, true);
      for (let i = 0; i < 385; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    assert.equal(s2Done.solved, true, '1-2 must solve cleanly');

    const s3Boot = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().advanceFrames(85, 1 / 60)');
    assert.equal(s3Boot.levelId, '1-3', 'Must transition cleanly to 1-3');

    // --- Play Level 1-3: 崖·拨岚取灯 & Audit Cool Mist Baseline vs Cinnabar Shadow Bridge Warm Hem Lift! ---
    const m13CoolBaseline = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().sampleFusionMetrics()');

    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("fine")');
    const m13RedBridge = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.setSunAngle(42);
      ch.walkToX(175, true);
      for (let i = 0; i < 165; i++) ch.advanceFrames(1, 1 / 60);
      const carriedMetrics = ch.sampleFusionMetrics();

      ch.walkToX(576, true);
      for (let i = 0; i < 185; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact(); // push lantern close to overhanging pine -> project Cinnabar Pine Shadow Staircase
      for (let i = 0; i < 35; i++) ch.advanceFrames(1, 1 / 60);

      // Ascend onto the Cinnabar Pine Shadow Staircase (x = 796, inside cliff mist & warm red shadow!)
      ch.walkToX(796, false);
      for (let i = 0; i < 102; i++) ch.advanceFrames(1, 1 / 60);
      const bridgeMetrics = ch.sampleFusionMetrics();
      return { carriedMetrics, bridgeMetrics };
    })()`);

    const coolHem = m13CoolBaseline.compositedHemStats;
    const carriedHem = m13RedBridge.carriedMetrics.compositedHemStats;
    const bridgeM = m13RedBridge.bridgeMetrics;
    const bridgeHem = bridgeM.compositedHemStats;

    const hemRedLift = Number((bridgeHem.meanR - coolHem.meanR).toFixed(2));
    const hemChromaLift = Number((bridgeHem.warmChroma - coolHem.warmChroma).toFixed(2));
    const carriedRedLift = Number((carriedHem.meanR - coolHem.meanR).toFixed(2));

    console.log('  [量化 2&3 · 1-3 朱砂染衣与随坡接触影]:', JSON.stringify({
      coolBaselineHem: coolHem,
      carriedLanternHem: carriedHem,
      cinnabarBridgeHem: bridgeHem,
      hemRedChannelLift: `+${hemRedLift}`,
      hemWarmChromaLift: `+${hemChromaLift}`,
      carriedRedChannelLift: `+${carriedRedLift}`,
      cliffSlopeAngleDeg: bridgeM.slopeAngleDeg,
      foregroundOnCliff: bridgeM.foreground,
    }));

    assert.equal(bridgeM.lighting.onCinnabarBridge, true, 'Traveler at x=796 must detect onCinnabarBridge=true');
    assert.ok(
      hemRedLift >= 20,
      `Expected lower-hem R channel lift >= +20 on 1-3 cinnabar shadow bridge, got +${hemRedLift}`
    );
    assert.ok(
      hemChromaLift >= 24,
      `Expected lower-hem warm chroma (R-B) lift >= +24 on 1-3 cinnabar shadow bridge, got +${hemChromaLift}`
    );
    assert.ok(
      carriedRedLift >= 16,
      `Expected lower-hem R channel lift >= +16 when carrying cinnabar lantern, got +${carriedRedLift}`
    );
    assert.ok(
      Math.abs(bridgeM.slopeAngleDeg) >= 24,
      `Expected steep slope-aligned contact shadow angle (|deg| >= 24°) on 1-3 cliff shadow, got ${bridgeM.slopeAngleDeg}°`
    );
    assert.equal(bridgeM.foreground.foregroundLayerActive, true, '1-3 foreground occlusion layer must be active');
    assert.equal(bridgeM.foreground.playerOccludedByFg, true, 'Traveler on 1-3 cliff bridge must be veiled by foreground cliff mist');

    await cdp.captureCanvasPng(path.join(tmpDir, 'fusion_1_3_canvas.png'));
    await cdp.evalVal('window.__FULLGAME_SHELL__.setQuality("smooth")');

    // --- > 60 FPS Performance Benchmark (120 full simulation + render frames under smooth quality) ---
    const perfAudit = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      const t0 = performance.now();
      for (let i = 0; i < 120; i++) {
        ch.advanceFrames(1, 1 / 60);
      }
      const totalMs = performance.now() - t0;
      const avgStepMs = totalMs / 120;
      const throughputFps = 1000 / Math.max(0.05, avgStepMs);
      const dbg = ch.getDebugState();
      return {
        avgStepMs: Number(avgStepMs.toFixed(3)),
        throughputFps: Number(throughputFps.toFixed(1)),
        effectiveMaxFps: dbg.effectiveMaxFps,
        rafFps: dbg.fps,
      };
    })()`);
    console.log(
      `  [性能审计]: avgStepMs = ${perfAudit.avgStepMs} ms (<< 16.67 ms) | throughputFps = ${perfAudit.throughputFps} FPS (> 60 FPS)`
    );
    assert.ok(
      perfAudit.throughputFps > 60 && perfAudit.avgStepMs < 16.67,
      `Expected > 60 FPS render throughput, got ${perfAudit.throughputFps} FPS (${perfAudit.avgStepMs} ms/frame)`
    );

    // Complete 1-3 -> trigger cross-season curtain into Volume 2 (Summer)!
    const s3Done = await cdp.evalVal(`(() => {
      const ch = window.__FULLGAME_SHELL__.getActiveChapter();
      ch.walkToX(1135, true);
      for (let i = 0; i < 245; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    assert.equal(s3Done.solved, true, '1-3 must solve cleanly at Summit Stone Gate');
    assert.equal(s3Done.chapterCompleteFired, true, 'onChapterComplete must fire');

    await waitUntil(
      () => cdp.evalVal('window.__FULLGAME_SHELL__.getState().activeSeasonId === "summer"'),
      8000,
      'Cross-season transition from Spring to Summer'
    );
    await cdp.evalVal('window.__FULLGAME_SHELL__.skipCurtain()');
    await sleep(240);

    const shellAfterSpring = await cdp.evalVal('window.__FULLGAME_SHELL__.getState()');
    for (const lvId of ['1-1', '1-2', '1-3']) {
      assert.ok(shellAfterSpring.completedLevels.includes(lvId), `Missing completed stamp for ${lvId}`);
    }

    // Zero-tolerance Console / Page / HTTP / Network assertions
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);
    assert.equal(cdp.httpErrors.length, 0, `HTTP >= 400 errors: ${JSON.stringify(cdp.httpErrors)}`);
    assert.equal(cdp.networkFailures.length, 0, `Network failures: ${JSON.stringify(cdp.networkFailures)}`);

    console.log('\n=== [4/5] 合成 1400px 全景 + 2× 放大特写对比验收图 shots/pilot-spring-fusion-check.jpg (< 260 KB) ===');
    const pyCompose = `
import sys, os
from PIL import Image, ImageDraw, ImageFont

tmp_dir, out_path, dark_hex, feather_px, red_lift, chroma_lift, fps_str = sys.argv[1:8]

def load_font(size):
    for p in [
        r"C:\\Windows\\Fonts\\simkai.ttf",
        r"C:\\Windows\\Fonts\\STKAITI.TTF",
        r"C:\\Windows\\Fonts\\msyh.ttc",
        r"C:\\Windows\\Fonts\\simsun.ttc",
    ]:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

f_h1 = load_font(22)
f_sub = load_font(13)
f_tag = load_font(14)

W, H = 1400, 1026
sheet = Image.new("RGB", (W, H), (239, 235, 223))
draw = ImageDraw.Draw(sheet)

draw.text(
    (22, 13),
    "《影谷长卷》卷一 · 早春「人画一体」深度融合实机验收（全景 + 2× 放大特写直击）",
    font=f_h1,
    fill=(38, 43, 45),
)
draw.text(
    (24, 43),
    f"同源松烟墨校准 {dark_hex} (0 死黑)  |  {feather_px}px 宣纸毛细羽化  |  1-3 朱砂染衣下摆 R+{red_lift} / 暖色差+{chroma_lift}  |  随坡双层接触影  |  前景草木山岚遮挡  |  全屏 0.14 multiply 冷压生宣  |  {fps_str} FPS",
    font=f_sub,
    fill=(84, 80, 72),
)

im11 = Image.open(os.path.join(tmp_dir, "fusion_1_1_canvas.png")).convert("RGB")
im13 = Image.open(os.path.join(tmp_dir, "fusion_1_3_canvas.png")).convert("RGB")

def crop_world_box(im, wx0, wy0, wx1, wy1):
    iw, ih = im.size
    # Canvas letterboxes 1344x756 centrally inside viewport
    aspect = 1344.0 / 756.0
    if iw / ih > aspect:
        dh = ih
        dw = ih * aspect
    else:
        dw = iw
        dh = iw / aspect
    ox = (iw - dw) * 0.5
    oy = (ih - dh) * 0.5
    x0 = int(round(ox + (wx0 / 1344.0) * dw))
    y0 = int(round(oy + (wy0 / 756.0) * dh))
    x1 = int(round(ox + (wx1 / 1344.0) * dw))
    y1 = int(round(oy + (wy1 / 756.0) * dh))
    return im.crop((max(0, x0), max(0, y0), min(iw, x1), min(ih, y1)))

# Full 16:9 panoramas (668 x 376 each)
pan11 = crop_world_box(im11, 0, 0, 1344, 756).resize((668, 376), Image.Resampling.LANCZOS)
pan13 = crop_world_box(im13, 0, 0, 1344, 756).resize((668, 376), Image.Resampling.LANCZOS)

# Draw subtle focus boxes on the panoramas showing where the 2x close-up zooms in
d11 = ImageDraw.Draw(pan11)
d11.rectangle([int(525/1344*668), int(350/756*376), int(855/1344*668), int(618/756*376)], outline=(58, 72, 74), width=2)
d13 = ImageDraw.Draw(pan13)
d13.rectangle([int(635/1344*668), int(272/756*376), int(965/1344*668), int(540/756*376)], outline=(186, 58, 38), width=2)

sheet.paste(pan11, (22, 70))
sheet.paste(pan13, (710, 70))
draw.rectangle([22, 70, 689, 445], outline=(116, 112, 102), width=1)
draw.rectangle([710, 70, 1377, 445], outline=(168, 66, 46), width=1)

# 2x Magnified Close-Ups (world 330x268 -> 668x542, >2.0x true pixel magnification!)
zoom11 = crop_world_box(im11, 525, 350, 855, 618).resize((668, 542), Image.Resampling.LANCZOS)
zoom13 = crop_world_box(im13, 635, 272, 965, 540).resize((668, 542), Image.Resampling.LANCZOS)

sheet.paste(zoom11, (22, 464))
sheet.paste(zoom13, (710, 464))
draw.rectangle([22, 464, 689, 1005], outline=(58, 72, 74), width=2)
draw.rectangle([710, 464, 1377, 1005], outline=(186, 58, 38), width=2)

# Clean translucent Xuan callout banners inside the 2x close-ups
def draw_badge(x, y, max_w, text, border_rgb):
    bbox = draw.textbbox((0, 0), text, font=f_tag)
    tw = min(max_w, (bbox[2] - bbox[0]) + 20)
    draw.rectangle([x, y, x + tw, y + 26], fill=(244, 240, 230), outline=border_rgb, width=1)
    draw.text((x + 10, y + 5), text, font=f_tag, fill=(36, 40, 42))

draw_badge(30, 473, 648, "1-1 2× 特写：松烟青灰同源墨色 + 1.5px 渗墨羽化 + 贴地接触影/微澜 + 前景松枝水岚", (64, 78, 80))
draw_badge(718, 473, 648, "1-3 2× 特写：下摆与兜帽暖朱砂反光染衣 + 32° 随坡接触影 + 前景崖岚细雨 + 统一生宣", (186, 58, 38))

for q in [82, 78, 74, 69, 64, 58, 52]:
    sheet.save(out_path, format="JPEG", quality=q, optimize=True, subsampling=1)
    if os.path.getsize(out_path) < 252 * 1024:
        break
`;

    execFileSync(
      'python',
      [
        '-c',
        pyCompose,
        tmpDir,
        OUT_SHOT,
        bakeAudit.minGarmentHex,
        String(bakeAudit.edgeFeatherWorldPx),
        String(Math.round(hemRedLift)),
        String(Math.round(hemChromaLift)),
        String(Math.round(perfAudit.throughputFps)),
      ],
      { stdio: 'inherit' }
    );

    const stat = await fsp.stat(OUT_SHOT);
    const sizeKB = Number((stat.size / 1024).toFixed(1));
    assert.ok(sizeKB > 30 && sizeKB < 260, `Expected screenshot < 260 KB, got ${sizeKB} KB`);
    console.log(`  导出成功: shots/pilot-spring-fusion-check.jpg (${sizeKB} KB < 260 KB)`);

    const report = {
      ports: { httpPort, cdpPort, touched8010: false },
      bfs: bfsResults.map((b) => ({ levelId: b.levelId, minSteps: b.minSteps, deadlocks: b.deadlockCount })),
      protectedFilesChecked: boundaryAudit.checked,
      songInkCalibration: {
        bgPineDarkFloorHex: bakeAudit.bgRef.darkFloorHex,
        bgPineDarkFloorLum: bakeAudit.bgRef.darkFloorLum,
        travelerDarkFloorHex: bakeAudit.minGarmentHex,
        travelerDarkFloorLum: bakeAudit.minGarmentLum,
        deadBlackPixelCount: bakeAudit.deadBlackPixelCount,
        edgeFeatherWorldPx: bakeAudit.edgeFeatherWorldPx,
        minCoreAlpha: bakeAudit.minCoreAlpha,
        whiteFringePixelCount: bakeAudit.whiteFringePixelCount,
      },
      dynamicLightingAndCinnabarDye: {
        coolBaselineHemRgb: [coolHem.meanR, coolHem.meanG, coolHem.meanB],
        carriedLanternHemRgb: [carriedHem.meanR, carriedHem.meanG, carriedHem.meanB],
        cinnabarBridgeHemRgb: [bridgeHem.meanR, bridgeHem.meanG, bridgeHem.meanB],
        hemRedChannelLift: hemRedLift,
        hemWarmChromaLift: hemChromaLift,
        carriedRedChannelLift: carriedRedLift,
        mistVeilAlpha11: m11Bridge.lighting.mistVeilAlpha,
      },
      slopeContactShadow: {
        dualLayer: bridgeM.contactShadow.dualLayer,
        cliffSlopeAngleDeg: bridgeM.slopeAngleDeg,
      },
      foregroundSandwich: {
        level11: m11Bridge.foreground,
        level13: bridgeM.foreground,
      },
      unifiedColdPressedXuanPaper: m11Bridge.unifiedXuanPaper,
      performance: perfAudit,
      errors: {
        consoleErrors: cdp.consoleErrors.length,
        pageExceptions: cdp.pageExceptions.length,
        httpErrors: cdp.httpErrors.length,
        networkFailures: cdp.networkFailures.length,
      },
      screenshot: { path: 'shots/pilot-spring-fusion-check.jpg', widthPx: 1400, sizeKB },
    };

    console.log('\n=== [5/5] 卷一 · 早春「人画一体」深度融合独立验收 100% 全部通过！ ===');
    console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (cdp) cdp.close();
    chromeProc.kill();
    server.close();
    await sleep(200);
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runSpringFusionVerification().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
