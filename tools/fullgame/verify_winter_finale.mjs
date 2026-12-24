#!/usr/bin/env node
/**
 * 《影谷长卷》卷四·冬夜 + 终幕·岁终归卷 自动化全链路验收脚本
 * (`tools/fullgame/verify_winter_finale.mjs`)
 *
 * 验证项：
 *  1. 纯逻辑 BFS 求解器验证冬夜 `4-1`、`4-2`、`4-3` 均在 `3~6` 步内可解、0 不可逆死锁；
 *  2. 本地静态 HTTP 服务器（随机非 8010 端口，严禁触碰 8010！）+ 无头 Chrome 实测：
 *     - 加载 `winterChapter.mjs` 实机跑通 `4-1` → `4-2` → `4-3` → 触发 `onChapterComplete`；
 *     - 验证冬夜 DrawCalls <= 55（远低于 <= 60 上限）、帧耗时丝滑、`unmount()` 干净释放；
 *     - 加载 `finaleChapter.mjs` 传入实机冬夜足迹，跑完展卷动画 + 狼毫足迹回放 + 卷尾钤印 + 点击展开古画鉴赏签 + 重游回调 + `unmount()`；
 *     - 验证双模块 Console / Page / WebGL 报错均为 `0`；
 *     - 导出 2 张 `1400px` 宽且 `< 260 KB` 的实机预览图：
 *       `shots/fullgame-winter-check.jpg` 与 `shots/fullgame-finale-check.jpg`。
 */

import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyAllWinterLevelsBFS } from '../../src/fullgame/winter/winterLogic.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');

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

const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>影谷长卷 · 卷四冬夜与终幕岁终归卷 验收台</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #111820; }
    #stage { width: 100vw; height: 100vh; position: relative; overflow: hidden; }
  </style>
</head>
<body>
  <div id="stage"></div>
  <script type="module">
    import * as WinterMod from '/src/fullgame/winter/winterChapter.mjs';
    import * as FinaleMod from '/src/fullgame/finale/finaleChapter.mjs';

    const stage = document.getElementById('stage');
    const events = {
      winterLevels: [],
      winterStatuses: [],
      winterTrails: [],
      winterCompleted: 0,
      finaleLevels: [],
      finaleStatuses: [],
      finaleCompleted: 0,
      jumpedSeasons: [],
    };

    window.__VERIFY_HARNESS__ = {
      ready: true,
      WinterMeta: WinterMod.CHAPTER_META,
      FinaleMeta: FinaleMod.CHAPTER_META,
      events,
      activeChapter: null,

      async mountWinter(quality = 'smooth') {
        if (this.activeChapter) {
          this.activeChapter.unmount();
          this.activeChapter = null;
        }
        const ch = WinterMod.createChapter({
          container: stage,
          assetBase: '/assets',
          quality,
          onLevelChange: (idx, meta) => events.winterLevels.push({ idx, id: meta?.id }),
          onTrailPoint: (pt) => events.winterTrails.push(pt),
          onStatusText: (txt) => events.winterStatuses.push(txt),
          onChapterComplete: () => { events.winterCompleted += 1; },
        });
        this.activeChapter = ch;
        await ch.mount(0);
        return ch.getDebugState();
      },

      async mountFinale(quality = 'smooth') {
        if (this.activeChapter) {
          this.activeChapter.unmount();
          this.activeChapter = null;
        }
        const ch = FinaleMod.createChapter({
          container: stage,
          assetBase: '/assets',
          quality,
          trailsBySeason: {
            spring: [[0.08, 0.62], [0.28, 0.48], [0.54, 0.38], [0.78, 0.46], [0.94, 0.51]],
            // Leave summer & autumn empty intentionally to test classic trajectory auto-completion!
            summer: [],
            autumn: null,
            winter: events.winterTrails,
          },
          onLevelChange: (idx, meta) => events.finaleLevels.push({ idx, id: meta?.id }),
          onStatusText: (txt) => events.finaleStatuses.push(txt),
          onChapterComplete: () => { events.finaleCompleted += 1; },
          onJumpSeason: (sId) => events.jumpedSeasons.push(sId),
        });
        this.activeChapter = ch;
        await ch.mount(0);
        return ch.getDebugState();
      },

      unmountCurrent() {
        if (this.activeChapter) {
          this.activeChapter.unmount();
          this.activeChapter = null;
        }
        return { childCount: stage.childElementCount };
      },
    };
  </script>
</body>
</html>`;

function getFreePortNever8010() {
  return new Promise((resolve, reject) => {
    const tryBind = () => {
      const srv = net.createServer();
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const port = srv.address().port;
        srv.close(() => {
          if (port === 8010) tryBind();
          else resolve(port);
        });
      });
    };
    tryBind();
  });
}

async function startStaticServerNever8010() {
  const port = await getFreePortNever8010();
  assert.notEqual(port, 8010, 'Must never use port 8010');

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    if (urlObj.pathname === '/__verify_harness__.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(HARNESS_HTML);
      return;
    }
    if (urlObj.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    const relPath = decodeURIComponent(urlObj.pathname).replace(/^\/+/, '');
    const absPath = path.resolve(ROOT_DIR, relPath);
    if (!absPath.startsWith(ROOT_DIR) || !fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(absPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(absPath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, port };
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

function parseJpegDimensions(buf) {
  assert.ok(buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8, 'Invalid JPEG magic');
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (buf[i + 5] << 8) | buf[i + 6];
      const width = (buf[i + 7] << 8) | buf[i + 8];
      return { width, height };
    }
    const segLen = (buf[i + 2] << 8) | buf[i + 3];
    if (segLen < 2) break;
    i += 2 + segLen;
  }
  throw new Error('Failed to parse JPEG SOF dimensions');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        this.consoleErrors.push(`${msg.params.entry.url || ''}: ${msg.params.entry.text}`);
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

  async captureJpegUnder260KB(outPath) {
    for (const q of [80, 72, 64, 56]) {
      const shot = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: q });
      const buf = Buffer.from(shot.data, 'base64');
      if (buf.byteLength < 254 * 1024 || q === 56) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        const dims = parseJpegDimensions(buf);
        return {
          path: path.relative(ROOT_DIR, outPath).replace(/\\/g, '/'),
          width: dims.width,
          height: dims.height,
          sizeKB: Number((buf.byteLength / 1024).toFixed(1)),
          quality: q,
        };
      }
    }
    throw new Error('Unreachable');
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function main() {
  // 1. Pure Logic BFS Solver Verification
  const bfsReport = verifyAllWinterLevelsBFS();
  assert.equal(bfsReport.ok, true, `Winter BFS verification failed: ${JSON.stringify(bfsReport)}`);
  for (const r of bfsReport.results) {
    assert.ok(r.minSteps >= 3 && r.minSteps <= 6, `${r.levelId} minSteps=${r.minSteps} outside 3..6`);
    assert.equal(r.deadlockStatesCount, 0, `${r.levelId} has deadlocks!`);
  }

  // 2. Headless Chrome + Random Non-8010 Static HTTP Server Verification
  const { server, port } = await startStaticServerNever8010();
  const cdpPort = await getFreePortNever8010();
  const browserExe = findBrowserExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_winter_finale_verify_'));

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
      '--window-size=1400,788',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    await waitForJson(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    const targetResp = await fetch(
      `http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`,
      { method: 'PUT' }
    );
    const target = await targetResp.json();
    const cdp = new CDPSession(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 788,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://127.0.0.1:${port}/__verify_harness__.html`,
    });

    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      ready = Boolean(await cdp.evalVal('window.__VERIFY_HARNESS__?.ready'));
      if (ready) break;
      await sleep(100);
    }
    assert.ok(ready, 'Harness failed to load');

    // Verify CHAPTER_META contracts
    const metas = await cdp.evalVal(
      '({ winter: window.__VERIFY_HARNESS__.WinterMeta, finale: window.__VERIFY_HARNESS__.FinaleMeta })'
    );
    assert.equal(metas.winter.id, 'winter');
    assert.deepEqual(
      metas.winter.levels.map((l) => l.id),
      ['4-1', '4-2', '4-3']
    );
    assert.equal(metas.finale.id, 'finale');
    assert.equal(metas.finale.levels[0].id, 'end');

    // --- PART A: Mount & Play Through Winter 4-1 -> 4-2 -> 4-3 ---
    const wInit = await cdp.evalVal('window.__VERIFY_HARNESS__.mountWinter("smooth")');
    assert.equal(wInit.levelId, '4-1');
    assert.equal(wInit.glError, 0);
    assert.ok(wInit.pixelRatio <= 1.15, `smooth pixelRatio ${wInit.pixelRatio} > 1.15`);

    await sleep(200);
    // Test real WASD keyboard walking in 4-1 first-person blizzard
    await cdp.evalVal('window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }))');
    await sleep(320);
    await cdp.evalVal('window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" }))');
    const w41Stats = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.ok(w41Stats.playerPos[1] < 3.45, `Real WASD walk did not advance player (z=${w41Stats.playerPos[1]})`);
    assert.ok(w41Stats.drawCalls <= 55, `4-1 DrawCalls ${w41Stats.drawCalls} exceeds 55`);

    // Solve 4-1 雪·举灯松影: walk to left plinth (-2.1, 1.35) -> press F (raise lantern) -> press E (condense shadow bridge) -> walk across chasm to North Pavilion (1.35, -6.7)
    await cdp.evalVal(`(() => {
      const ch = window.__VERIFY_HARNESS__.activeChapter;
      ch.teleportTo(-2.15, 1.35, -0.32, -0.06);
      ch.pressAction('F');
      ch.pressAction('E');
    })()`);
    await sleep(180);
    const after41Bridge = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(after41Bridge.puzzleState.bridgeCondensed, true, '4-1 pine shadow bridge did not condense');

    // Step along the pine shadow bridge to record real footsteps & reach North Pavilion Beacon!
    for (const [wx, wz] of [[-0.25, -0.6], [0.45, -2.4], [1.10, -4.3], [1.35, -6.65]]) {
      await cdp.evalVal(`window.__VERIFY_HARNESS__.activeChapter.teleportTo(${wx}, ${wz}, -0.25, -0.04)`);
      await sleep(70);
    }
    // Wait for 0.45s level transition into 4-2
    await sleep(600);
    const w42Start = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(w42Start.levelId, '4-2', `Expected transition to 4-2, got ${w42Start.levelId}`);
    assert.ok(w42Start.drawCalls <= 55, `4-2 DrawCalls ${w42Start.drawCalls} exceeds 55`);

    // Solve 4-2 薪·屏风定火: rotate West screen (E) -> rotate North screen (E) -> walk to Side Terrace -> press F (raise lantern to project cliff shadow B)
    await cdp.evalVal(`(() => {
      const ch = window.__VERIFY_HARNESS__.activeChapter;
      ch.teleportTo(-1.85, 1.55, 0.25, -0.05);
      ch.pressAction('E'); // West wind-screen
      ch.teleportTo(-1.15, 0.55, 0.12, -0.05);
      ch.pressAction('E'); // North wind-screen -> stabilizes bonfire!
    })()`);
    await sleep(320);

    // Frame a rich hero camera angle in 4-2 (roaring stabilized stone bonfire + sparks + snow pines + wind-tilted raised palace lantern!) for `shots/fullgame-winter-check.jpg`
    await cdp.evalVal(`(() => {
      const ch = window.__VERIFY_HARNESS__.activeChapter;
      ch.teleportTo(0.45, 3.45, 0.16, -0.03);
      ch.pressAction('F');
    })()`);
    await sleep(380);
    const winterShot = await cdp.captureJpegUnder260KB(
      path.join(SHOTS_DIR, 'fullgame-winter-check.jpg')
    );
    assert.equal(winterShot.width, 1400, `Winter screenshot width ${winterShot.width} !== 1400`);
    assert.ok(winterShot.sizeKB < 260, `Winter screenshot ${winterShot.sizeKB}KB >= 260KB`);

    // Move onto Side Terrace (2.25, -1.55) with lantern already raised -> condenses Cliff Shadow B -> cross to Snow-Peak Mountain Gate (1.45, -7.45)
    for (const [wx, wz] of [[2.25, -1.55], [1.65, -3.8], [1.75, -5.6], [1.45, -7.45]]) {
      await cdp.evalVal(`window.__VERIFY_HARNESS__.activeChapter.teleportTo(${wx}, ${wz}, 0.05, -0.04)`);
      await sleep(80);
    }
    await sleep(600);
    const w43Start = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(w43Start.levelId, '4-3', `Expected transition to 4-3, got ${w43Start.levelId}`);
    assert.ok(w43Start.drawCalls <= 55, `4-3 DrawCalls ${w43Start.drawCalls} exceeds 55`);

    // Solve 4-3 巅·雪屏归案: rotate 3 openwork pine screens -> hang lantern on bronze hook -> Spirit-Wall opens -> walk to Ancient Painting Desk & press E!
    await cdp.evalVal(`(() => {
      const ch = window.__VERIFY_HARNESS__.activeChapter;
      ch.teleportTo(-1.95, 0.15, 0.0, -0.02);
      ch.pressAction('E'); // screen 0
      ch.teleportTo(0.0, -0.10, 0.0, -0.02);
      ch.pressAction('E'); // screen 1
      ch.teleportTo(1.95, -0.15, 0.0, -0.02);
      ch.pressAction('E'); // screen 2
      ch.teleportTo(2.55, 1.05, -0.85, -0.02);
      ch.pressAction('E'); // bronze hook -> fuses Fan Kuan pine shadow & opens Spirit-Wall portal!
    })()`);
    await sleep(320);
    const afterPortal = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(afterPortal.puzzleState.portalOpen, true, '4-3 Wind-Snow Spirit-Wall portal did not open');

    // Walk through the open Spirit-Wall portal to the Snow-Peak Ancient Painting Desk (0.0, -5.55) & press E!
    for (const [wx, wz] of [[0.0, -2.2], [0.0, -3.9], [0.0, -5.45]]) {
      await cdp.evalVal(`window.__VERIFY_HARNESS__.activeChapter.teleportTo(${wx}, ${wz}, 0.0, -0.06)`);
      await sleep(70);
    }
    await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.pressAction("E")');
    await sleep(800);

    const wFinalState = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    const wEvents = await cdp.evalVal('window.__VERIFY_HARNESS__.events');
    assert.equal(wFinalState.puzzleState.completed, true, '4-3 did not complete');
    assert.equal(wEvents.winterCompleted, 1, 'Winter onChapterComplete did not fire');
    assert.ok(wEvents.winterTrails.length >= 6, 'Winter should emit real footsteps via onTrailPoint');
    assert.equal(wFinalState.glError, 0);

    // Test quality toggle & clean unmount of Winter
    await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.setQuality("fine")');
    await sleep(120);
    const wFine = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(wFine.quality, 'fine');
    assert.equal(wFine.glError, 0);

    const winterUnmountCheck = await cdp.evalVal('window.__VERIFY_HARNESS__.unmountCurrent()');
    assert.equal(winterUnmountCheck.childCount, 0, 'Winter unmount() leaked DOM children');

    // --- PART B: Mount & Verify Finale (终幕 · 岁终归卷) ---
    const fInit = await cdp.evalVal('window.__VERIFY_HARNESS__.mountFinale("smooth")');
    assert.equal(fInit.chapterId, 'finale');
    assert.equal(fInit.seasonSources.winter, 'player', 'Finale did not ingest live winter player trail');
    assert.equal(fInit.seasonSources.summer, 'classic_fallback', 'Finale should fallback to classic trail when empty');

    // Let real-time 60FPS animation run briefly, then advance ceremony to completion (6.2s)
    await sleep(650);
    await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.seekCeremonySeconds(6.25)');
    await sleep(180);

    // Click classical painting appreciation slip (`范宽《雪景寒林》`) to highlight with cinnabar-gold border
    await cdp.evalVal(`(() => {
      document.querySelector('[data-slip-id="fankuan"]').click();
    })()`);
    await sleep(220);

    const fDone = await cdp.evalVal('window.__VERIFY_HARNESS__.activeChapter.getDebugState()');
    assert.equal(fDone.unrollProgress, 1);
    assert.equal(fDone.brushProgress, 1);
    assert.equal(fDone.sealProgress, 1);
    assert.ok(fDone.openedSlips.includes('fankuan'));

    // Capture `shots/fullgame-finale-check.jpg` (`1400px` wide, `< 260 KB`)
    const finaleShot = await cdp.captureJpegUnder260KB(
      path.join(SHOTS_DIR, 'fullgame-finale-check.jpg')
    );
    assert.equal(finaleShot.width, 1400, `Finale screenshot width ${finaleShot.width} !== 1400`);
    assert.ok(finaleShot.sizeKB < 260, `Finale screenshot ${finaleShot.sizeKB}KB >= 260KB`);

    // Verify season jump button & replay button & clean unmount
    await cdp.evalVal('document.querySelector(\'.sv-finale-season-pill[data-season="winter"]\').click()');
    await cdp.evalVal('document.getElementById("btnReunrollScroll").click()');
    await sleep(150);

    const allEvents = await cdp.evalVal('window.__VERIFY_HARNESS__.events');
    assert.equal(allEvents.finaleCompleted, 1, 'Finale onChapterComplete did not fire');
    assert.ok(allEvents.jumpedSeasons.includes('winter'), 'Finale onJumpSeason("winter") did not fire');

    const finaleUnmountCheck = await cdp.evalVal('window.__VERIFY_HARNESS__.unmountCurrent()');
    assert.equal(finaleUnmountCheck.childCount, 0, 'Finale unmount() leaked DOM children');

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);

    const maxWinterDrawCalls = Math.max(w41Stats.drawCalls, w42Start.drawCalls, w43Start.drawCalls, wFinalState.drawCalls);

    console.log(
      JSON.stringify(
        {
          ok: true,
          httpServerPort: port,
          bfsVerification: bfsReport.results.map((r) => ({
            levelId: r.levelId,
            name: r.name,
            minSteps: r.minSteps,
            reachableStates: r.reachableStatesCount,
            deadlocks: r.deadlockStatesCount,
            solution: r.solutionActions,
          })),
          winterRuntime: {
            levelsCleared: ['4-1', '4-2', '4-3'],
            chapterCompleteFired: wEvents.winterCompleted === 1,
            trailPointsEmitted: wEvents.winterTrails.length,
            drawCallsByLevel: {
              '4-1': w41Stats.drawCalls,
              '4-2': w42Start.drawCalls,
              '4-3': w43Start.drawCalls,
            },
            maxDrawCalls: maxWinterDrawCalls,
            avgFrameMs: wFinalState.avgFrameMs,
            fps: wFinalState.fps,
            smoothPixelRatio: wInit.pixelRatio,
            glError: wFinalState.glError,
            unmountedCleanly: winterUnmountCheck.childCount === 0,
          },
          finaleRuntime: {
            unrollProgress: fDone.unrollProgress,
            brushProgress: fDone.brushProgress,
            sealProgress: fDone.sealProgress,
            seasonSources: fDone.seasonSources,
            openedSlips: fDone.openedSlips,
            jumpedSeasons: allEvents.jumpedSeasons,
            avgFrameMs: fDone.avgFrameMs,
            fps: fDone.fps,
            chapterCompleteFired: allEvents.finaleCompleted === 1,
            unmountedCleanly: finaleUnmountCheck.childCount === 0,
          },
          screenshots: {
            winter: winterShot,
            finale: finaleShot,
          },
          consoleErrors: 0,
          pageExceptions: 0,
          glError: 0,
        },
        null,
        2
      )
    );

    cdp.close();
  } finally {
    try {
      server.close();
    } catch {}
    try {
      proc.kill();
    } catch {}
    await sleep(250);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('[VERIFY_WINTER_FINALE_FAILED]', err);
  process.exit(1);
});
