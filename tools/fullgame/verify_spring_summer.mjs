#!/usr/bin/env node
// Standalone BFS Deadlock-Free Solver + Headless Chrome E2E & Visual Summary Verifier
// for Volume 1 · Early Spring (2D Song Water-Ink) & Volume 2 · Summer Night (60° 2.5D Lotus & Fireflies)
// (`tools/fullgame/verify_spring_summer.mjs` — Strictly NEVER touches port 8010 or protected files!)

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { solveAllSpringLevels } from '../../src/fullgame/spring/springLogic.mjs';
import { solveAllSummerLevels } from '../../src/fullgame/summer/summerLogic.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');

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
  throw new Error('Could not find Chrome or Microsoft Edge executable');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJsonEndpoint(url, timeoutMs = 14000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return await resp.json();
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
    this.failedRequests = [];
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
        const details = msg.params?.exceptionDetails;
        const desc = details?.exception?.description || details?.text || 'Uncaught exception';
        this.pageExceptions.push(desc);
        this.consoleErrors.push(desc);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          const text = (msg.params?.args || [])
            .map((a) => a.value ?? a.description ?? '')
            .join(' ');
          this.consoleErrors.push(text);
        }
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        this.consoleErrors.push(`${msg.params.entry.url || ''}: ${msg.params.entry.text}`);
      } else if (msg.method === 'Network.loadingFailed') {
        if (!msg.params?.canceled) {
          this.failedRequests.push(msg.params?.errorText || 'Network loadingFailed');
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

  async evalJS(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Eval error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ''}`
      );
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

const HARNESS_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>影谷长卷 · 春夏双卷无头验收台</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #F3F0E5; }
    #stage { position: fixed; inset: 0; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
  <div id="stage"></div>
  <script type="module">
    import * as SpringMod from '/src/fullgame/spring/springChapter.mjs';
    import * as SummerMod from '/src/fullgame/summer/summerChapter.mjs';

    window.__HARNESS__ = {
      SpringMod,
      SummerMod,
      active: null,
      events: {
        levelChanges: [],
        trailPoints: [],
        statusTexts: [],
        chapterCompletes: [],
      },
      async mountChapter(which, startIdx = 0, quality = 'smooth') {
        if (this.active) {
          this.active.unmount();
          this.active = null;
        }
        const mod = which === 'spring' ? SpringMod : SummerMod;
        const container = document.getElementById('stage');
        const inst = mod.createChapter({
          container,
          assetBase: '/assets',
          quality,
          onLevelChange: (info) => this.events.levelChanges.push(info),
          onTrailPoint: (pt) => this.events.trailPoints.push(pt),
          onStatusText: (txt) => this.events.statusTexts.push(txt),
          onChapterComplete: (done) => this.events.chapterCompletes.push(done),
        });
        this.active = inst;
        await inst.mount(startIdx);
        return inst.getDebugState();
      },
    };
    window.__HARNESS_READY__ = true;
  </script>
</body>
</html>`;

async function startStaticServerNever8010() {
  const port = await getFreePortNever8010();
  if (port === 8010) throw new Error('Port 8010 is strictly forbidden!');

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      if (pathname === '/__verify_spring_summer__.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(HARNESS_HTML);
        return;
      }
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

export async function runSpringSummerVerification() {
  console.log('=== [1/3] BFS 状态空间求解器与零死锁数学校验 (6 关) ===');
  const springBfs = solveAllSpringLevels();
  const summerBfs = solveAllSummerLevels();
  const allBfs = [...springBfs, ...summerBfs];

  for (const r of allBfs) {
    console.log(
      `  [${r.levelId}] solvable=${r.solvable} | minSteps=${r.minSteps} | reachableStates=${r.reachableStateCount} | deadlocks=${r.deadlockCount} | path=${r.shortestPath.join(' -> ')}`
    );
    if (!r.solvable) {
      throw new Error(`BFS solver failed: level ${r.levelId} is unsolvable!`);
    }
    if (r.minSteps < 2 || r.minSteps > 6) {
      throw new Error(`Level ${r.levelId} minSteps=${r.minSteps} outside required [2..6] range!`);
    }
    if (r.deadlockCount !== 0) {
      throw new Error(
        `Level ${r.levelId} has ${r.deadlockCount} deadlock states: ${JSON.stringify(r.deadlockStates)}`
      );
    }
  }

  console.log('\n=== [2/3] 随机空闲端口 (严禁 8010) + 无头 Chrome 实机全通关与生命周期校验 ===');
  await fsp.mkdir(SHOTS_DIR, { recursive: true });
  const { server, port: httpPort } = await startStaticServerNever8010();
  const debugPort = await getFreePortNever8010();
  if (httpPort === 8010 || debugPort === 8010) {
    server.close();
    throw new Error('Port 8010 is strictly forbidden!');
  }
  console.log(`  Static HTTP Port: ${httpPort} (!== 8010) | CDP Debug Port: ${debugPort} (!== 8010)`);

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'shadow-valley-fullgame-ss-'));
  const browserExe = findBrowserExecutable();
  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${tmpDir}`,
      '--window-size=1344,756',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    const targets = await waitForJsonEndpoint(`http://127.0.0.1:${debugPort}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPSession(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1344,
      height: 756,
      deviceScaleFactor: 2,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://127.0.0.1:${httpPort}/__verify_spring_summer__.html`,
    });

    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (await cdp.evalJS('Boolean(window.__HARNESS_READY__)')) break;
      await sleep(80);
    }
    if (!(await cdp.evalJS('Boolean(window.__HARNESS_READY__)'))) {
      throw new Error(`Harness boot timed out. Errors: ${JSON.stringify(cdp.consoleErrors)}`);
    }

    async function capturePng(name) {
      await sleep(40);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const fp = path.join(tmpDir, name);
      await fsp.writeFile(fp, Buffer.from(data, 'base64'));
      return fp;
    }

    // -------------------------------------------------------------------------
    // Play & Verify Volume 1 · Early Spring (Levels 1-1, 1-2, 1-3)
    // -------------------------------------------------------------------------
    const spBoot = await cdp.evalJS(`window.__HARNESS__.mountChapter('spring', 0, 'smooth')`);
    if (spBoot.chapterId !== 'spring' || spBoot.levelId !== '1-1' || spBoot.renderDpr > 1.25) {
      throw new Error(`Spring smooth DPR or boot check failed: ${JSON.stringify(spBoot)}`);
    }

    // Check setQuality('fine') -> DPR <= 1.5, then restore 'smooth' -> DPR <= 1.25
    const spFine = await cdp.evalJS(`(() => {
      window.__HARNESS__.active.setQuality('fine');
      const d1 = window.__HARNESS__.active.getDebugState().renderDpr;
      window.__HARNESS__.active.setQuality('smooth');
      const d2 = window.__HARNESS__.active.getDebugState().renderDpr;
      return { d1, d2 };
    })()`);
    if (spFine.d1 > 1.5 || spFine.d2 > 1.25) {
      throw new Error(`Spring setQuality DPR cap failed: ${JSON.stringify(spFine)}`);
    }

    // Solve Level 1-1: Drag Sun Wheel to 36°, walk across pine main-bough shadow to East Pavilion
    const sp1Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.setSunAngle(36);
      ch.walkToX(665, false);
      for (let i = 0; i < 165; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    await capturePng('spring_1_1.png');

    const sp1Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkToX(1085, true);
      for (let i = 0; i < 240; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!sp1Solved.solved) throw new Error(`Level 1-1 failed to solve: ${JSON.stringify(sp1Solved)}`);

    // Advance transition timer into Level 1-2
    const sp2Boot = await cdp.evalJS(`window.__HARNESS__.active.advanceFrames(85, 1 / 60)`);
    if (sp2Boot.levelId !== '1-2') {
      throw new Error(`Auto-transition 1-1 -> 1-2 failed: ${JSON.stringify(sp2Boot)}`);
    }

    // Solve Level 1-2: Sun 48° -> walk to Mid-Islet mechanism (652) -> Sun 31° -> cross overlapped dual-pine bridge
    const sp2Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.setSunAngle(48);
      ch.walkToX(652, true);
      for (let i = 0; i < 220; i++) ch.advanceFrames(1, 1 / 60);
      ch.setSunAngle(31);
      ch.walkToX(895, false);
      for (let i = 0; i < 110; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    if (!sp2Mid.mechanismActive || !sp2Mid.bridgeConnected) {
      throw new Error(`Level 1-2 dual-pine overlap failed: ${JSON.stringify(sp2Mid)}`);
    }
    await capturePng('spring_1_2.png');

    const sp2Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkToX(1185, true);
      for (let i = 0; i < 220; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!sp2Solved.solved) throw new Error(`Level 1-2 failed to solve: ${JSON.stringify(sp2Solved)}`);

    // Advance transition timer into Level 1-3
    const sp3Boot = await cdp.evalJS(`window.__HARNESS__.active.advanceFrames(85, 1 / 60)`);
    if (sp3Boot.levelId !== '1-3') {
      throw new Error(`Auto-transition 1-2 -> 1-3 failed: ${JSON.stringify(sp3Boot)}`);
    }

    // Solve Level 1-3: Sun 42° -> walk to Low Pavilion (175) take Cinnabar Lantern -> walk to Post (576) hang & slide close -> climb white cliff shadow!
    const sp3Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.setSunAngle(42);
      ch.walkToX(175, true);
      for (let i = 0; i < 160; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkToX(576, true);
      for (let i = 0; i < 180; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact(); // slide lantern close to overhang pine (hung_close)
      for (let i = 0; i < 30; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkToX(820, false);
      for (let i = 0; i < 105; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    if (sp3Mid.lanternState !== 'hung_close' || !sp3Mid.bridgeConnected) {
      throw new Error(`Level 1-3 Cinnabar cliff shadow failed: ${JSON.stringify(sp3Mid)}`);
    }
    await capturePng('spring_1_3.png');

    const sp3Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkToX(1135, true);
      for (let i = 0; i < 240; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!sp3Solved.solved || !sp3Solved.chapterCompleteFired) {
      throw new Error(`Level 1-3 / Spring onChapterComplete failed: ${JSON.stringify(sp3Solved)}`);
    }

    // Measure real RAF FPS & step CPU budget on Spring, test resetLevel/jumpToLevel/unmount
    await sleep(350);
    const springPerf = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      const t0 = performance.now();
      ch.advanceFrames(120, 1 / 60);
      const avgStepMs = (performance.now() - t0) / 120;
      const liveFps = ch.getDebugState().fps;
      ch.resetLevel();
      const afterReset = ch.getDebugState();
      ch.jumpToLevel(0);
      const afterJump = ch.getDebugState();
      ch.unmount();
      const domCleared = document.getElementById('stage').children.length === 0;
      return { avgStepMs: Number(avgStepMs.toFixed(3)), liveFps, afterResetLvl: afterReset.levelId, afterJumpLvl: afterJump.levelId, domCleared };
    })()`);
    if (!springPerf.domCleared || springPerf.afterJumpLvl !== '1-1') {
      throw new Error(`Spring lifecycle/unmount audit failed: ${JSON.stringify(springPerf)}`);
    }

    // -------------------------------------------------------------------------
    // Play & Verify Volume 2 · Summer Night (Levels 2-1, 2-2, 2-3)
    // -------------------------------------------------------------------------
    const suBoot = await cdp.evalJS(`window.__HARNESS__.mountChapter('summer', 0, 'smooth')`);
    if (suBoot.chapterId !== 'summer' || suBoot.levelId !== '2-1' || suBoot.renderDpr > 1.25) {
      throw new Error(`Summer smooth DPR or boot check failed: ${JSON.stringify(suBoot)}`);
    }

    // Solve Level 2-1: Attract shore fireflies -> lead to North Lotus Pedestal -> hang Cinnabar Lantern on East Post -> cross dual shadow bridge!
    const su1Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(1090, 330, 'fireflies');
      for (let i = 0; i < 120; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(760, 188, 'pedestal');
      for (let i = 0; i < 180; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(1005, 490, 'east_post');
      for (let i = 0; i < 240; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(605, 464, null);
      for (let i = 0; i < 150; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    if (!su1Mid.bridgeConnected) {
      throw new Error(`Level 2-1 cold-warm bridge failed: ${JSON.stringify(su1Mid)}`);
    }
    await capturePng('summer_2_1.png');

    const su1Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(220, 515, null);
      for (let i = 0; i < 240; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!su1Solved.solved) throw new Error(`Level 2-1 failed to solve: ${JSON.stringify(su1Solved)}`);

    // Advance transition into Level 2-2
    const su2Boot = await cdp.evalJS(`window.__HARNESS__.active.advanceFrames(85, 1 / 60)`);
    if (su2Boot.levelId !== '2-2') {
      throw new Error(`Auto-transition 2-1 -> 2-2 failed: ${JSON.stringify(su2Boot)}`);
    }

    // Solve Level 2-2: Rotate double-sided lantern stand (1) -> gather Perch A fireflies -> settle on Mid-Islet Perch B -> return & rotate stand (2) -> cross Glazed Bridge & White Screen Wall!
    const su2Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(845, 440, 'lantern_stand');
      for (let i = 0; i < 200; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(1065, 330, 'perchA');
      for (let i = 0; i < 170; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(625, 320, 'perchB');
      for (let i = 0; i < 240; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(845, 440, 'lantern_stand');
      for (let i = 0; i < 170; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(545, 476, null);
      for (let i = 0; i < 130; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    if (!su2Mid.bridgeConnected || su2Mid.standAngle !== 2 || su2Mid.fireflyState !== 'perchB') {
      throw new Error(`Level 2-2 Glazed Dual-Color Bridge failed: ${JSON.stringify(su2Mid)}`);
    }
    await capturePng('summer_2_2.png');

    const su2Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(255, 225, null);
      for (let i = 0; i < 360; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!su2Solved.solved) throw new Error(`Level 2-2 failed to solve: ${JSON.stringify(su2Solved)}`);

    // Advance transition into Level 2-3
    const su3Boot = await cdp.evalJS(`window.__HARNESS__.active.advanceFrames(85, 1 / 60)`);
    if (su3Boot.levelId !== '2-3') {
      throw new Error(`Auto-transition 2-2 -> 2-3 failed: ${JSON.stringify(su3Boot)}`);
    }

    // Solve Level 2-3: Rotate Stele 1 twice (90°) -> walk to Stele 2 & rotate twice (90°) -> gather Grotto Fireflies -> settle on Mid-Pool Islet -> cross Firefly Bridge out of Grotto!
    const su3Mid = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(1055, 515, 'stele1');
      for (let i = 0; i < 80; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele1'); // second +45° -> 90°
      ch.walkTo(945, 220, 'stele2');
      for (let i = 0; i < 220; i++) ch.advanceFrames(1, 1 / 60);
      ch.interact('stele2'); // second +45° -> 90°
      ch.walkTo(1130, 355, 'fireflies');
      for (let i = 0; i < 150; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(535, 455, 'midPerch');
      for (let i = 0; i < 280; i++) ch.advanceFrames(1, 1 / 60);
      ch.walkTo(380, 415, null);
      for (let i = 0; i < 80; i++) ch.advanceFrames(1, 1 / 60);
      return ch.getDebugState();
    })()`);
    if (!su3Mid.bridgeConnected || su3Mid.stele1 !== 2 || su3Mid.stele2 !== 2) {
      throw new Error(`Level 2-3 Twice-Refracted Moonlight + Firefly relay failed: ${JSON.stringify(su3Mid)}`);
    }
    await capturePng('summer_2_3.png');

    const su3Solved = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      ch.walkTo(185, 360, null);
      for (let i = 0; i < 220; i++) {
        const s = ch.advanceFrames(1, 1 / 60);
        if (s.solved) return s;
      }
      return ch.getDebugState();
    })()`);
    if (!su3Solved.solved || !su3Solved.chapterCompleteFired) {
      throw new Error(`Level 2-3 / Summer onChapterComplete failed: ${JSON.stringify(su3Solved)}`);
    }

    await sleep(350);
    const summerPerf = await cdp.evalJS(`(() => {
      const ch = window.__HARNESS__.active;
      const t0 = performance.now();
      ch.advanceFrames(120, 1 / 60);
      const avgStepMs = (performance.now() - t0) / 120;
      const liveFps = ch.getDebugState().fps;
      ch.resetLevel();
      ch.jumpToLevel(1);
      const afterJump = ch.getDebugState().levelId;
      ch.unmount();
      const domCleared = document.getElementById('stage').children.length === 0;
      return {
        avgStepMs: Number(avgStepMs.toFixed(3)),
        liveFps,
        afterJump,
        domCleared,
        eventsSummary: {
          levelChanges: window.__HARNESS__.events.levelChanges.length,
          trailPoints: window.__HARNESS__.events.trailPoints.length,
          statusTexts: window.__HARNESS__.events.statusTexts.length,
          chapterCompletes: window.__HARNESS__.events.chapterCompletes.map((c) => c.chapterId),
        },
      };
    })()`);

    if (
      !summerPerf.domCleared ||
      summerPerf.afterJump !== '2-2' ||
      summerPerf.eventsSummary.chapterCompletes.join(',') !== 'spring,summer'
    ) {
      throw new Error(`Summer lifecycle or chapterComplete callback audit failed: ${JSON.stringify(summerPerf)}`);
    }

    if (cdp.consoleErrors.length > 0 || cdp.pageExceptions.length > 0 || cdp.failedRequests.length > 0) {
      throw new Error(
        `Zero-error check failed! consoleErrors=${JSON.stringify(cdp.consoleErrors)}, pageExceptions=${JSON.stringify(cdp.pageExceptions)}, failedRequests=${JSON.stringify(cdp.failedRequests)}`
      );
    }

    // -------------------------------------------------------------------------
    // [3/3] Compose 2 Required 1400px-Wide (< 260 KB) JPEG Preview Sheets
    // -------------------------------------------------------------------------
    console.log('\n=== [3/3] 合成导出 1400px 轻量汇总预览图 (< 260 KB) ===');
    const springShotPath = path.join(SHOTS_DIR, 'fullgame-spring-check.jpg');
    const summerShotPath = path.join(SHOTS_DIR, 'fullgame-summer-check.jpg');

    const pyCompose = `
import sys, os
from PIL import Image, ImageDraw, ImageFont

tmp_dir, shots_dir = sys.argv[1], sys.argv[2]

def load_font(size):
    for p in [r"C:\\Windows\\Fonts\\simkai.ttf", r"C:\\Windows\\Fonts\\STKAITI.TTF", r"C:\\Windows\\Fonts\\msyh.ttc", r"C:\\Windows\\Fonts\\simsun.ttc"]:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

f_title = load_font(22)
f_sub = load_font(14)
f_tag = load_font(15)

def save_under_260kb(im, out_path):
    for q in [78, 72, 66, 60, 54]:
        im.save(out_path, format="JPEG", quality=q, optimize=True)
        if os.path.getsize(out_path) < 252 * 1024:
            return q, os.path.getsize(out_path)
    return 50, os.path.getsize(out_path)

# 1. Spring Check Sheet (1400 x 1165, true 16:9 un-stretched panels on warm antique Xuan theme)
sp_sheet = Image.new("RGB", (1400, 1168), (241, 237, 225))
ds = ImageDraw.Draw(sp_sheet)
ds.text((24, 14), "《影谷长卷》卷一 · 早春（纯正 2D 宋画水墨横卷 3 关实机验收 · BFS 零死锁 100% 通关）", font=f_title, fill=(28, 25, 22))
ds.text((26, 44), "1-1 序·落笔初晴 (2步)  |  1-2 涧·双松叠影 (4步·石柱水闸双松叠合)  |  1-3 崖·拨岚取灯 (5步·全卷第一抹朱砂红灯 + 白壁放大影)", font=f_sub, fill=(84, 78, 68))

sp1 = Image.open(os.path.join(tmp_dir, "spring_1_1.png")).convert("RGB").resize((672, 378), Image.Resampling.LANCZOS)
sp2 = Image.open(os.path.join(tmp_dir, "spring_1_2.png")).convert("RGB").resize((672, 378), Image.Resampling.LANCZOS)
sp3 = Image.open(os.path.join(tmp_dir, "spring_1_3.png")).convert("RGB").resize((1216, 684), Image.Resampling.LANCZOS)

sp_sheet.paste(sp1, (22, 74))
sp_sheet.paste(sp2, (706, 74))
sp_sheet.paste(sp3, (92, 468))
ds.rectangle([22, 74, 693, 451], outline=(112, 104, 92), width=1)
ds.rectangle([706, 74, 1377, 451], outline=(112, 104, 92), width=1)
ds.rectangle([92, 468, 1307, 1151], outline=(182, 52, 38), width=2)

save_under_260kb(sp_sheet, os.path.join(shots_dir, "fullgame-spring-check.jpg"))

# 2. Summer Check Sheet (1400 x 1168, true 16:9 un-stretched panels on Wang Ximeng azurite night theme)
su_sheet = Image.new("RGB", (1400, 1168), (9, 25, 34))
du = ImageDraw.Draw(su_sheet)
du.text((24, 14), "《影谷长卷》卷二 · 夏夜（60° 俯视 2.5D 千里江山青绿荷塘流萤 3 关实机验收 · Y-Sort 遮挡 + 水波倒影）", font=f_title, fill=(234, 244, 242))
du.text((26, 44), "2-1 荷·萤引青莲 (3步·冷青萤影×朱砂暖影)  |  2-2 廊·冷暖双影 (4步·双面镂空灯架 + 白粉照壁B)  |  2-3 窟·转碑折月 (6步·双铜镜碑二折冷月 + 流萤接力)", font=f_sub, fill=(146, 206, 204))

su1 = Image.open(os.path.join(tmp_dir, "summer_2_1.png")).convert("RGB").resize((672, 378), Image.Resampling.LANCZOS)
su2 = Image.open(os.path.join(tmp_dir, "summer_2_2.png")).convert("RGB").resize((672, 378), Image.Resampling.LANCZOS)
su3 = Image.open(os.path.join(tmp_dir, "summer_2_3.png")).convert("RGB").resize((1216, 684), Image.Resampling.LANCZOS)

su_sheet.paste(su1, (22, 74))
su_sheet.paste(su2, (706, 74))
su_sheet.paste(su3, (92, 468))
du.rectangle([22, 74, 693, 451], outline=(52, 134, 142), width=1)
du.rectangle([706, 74, 1377, 451], outline=(206, 92, 52), width=1)
du.rectangle([92, 468, 1307, 1151], outline=(96, 224, 214), width=2)

save_under_260kb(su_sheet, os.path.join(shots_dir, "fullgame-summer-check.jpg"))
`;

    execFileSync('python', ['-c', pyCompose, tmpDir, SHOTS_DIR], { stdio: 'inherit' });

    const spStat = await fsp.stat(springShotPath);
    const suStat = await fsp.stat(summerShotPath);
    const spKB = Number((spStat.size / 1024).toFixed(1));
    const suKB = Number((suStat.size / 1024).toFixed(1));
    console.log(`  shots/fullgame-spring-check.jpg : ${spKB} KB (< 260 KB)`);
    console.log(`  shots/fullgame-summer-check.jpg : ${suKB} KB (< 260 KB)`);

    if (spKB >= 260 || suKB >= 260) {
      throw new Error(`Screenshot size limit (< 260 KB) exceeded: spring=${spKB}KB, summer=${suKB}KB`);
    }

    const summary = {
      portsUsed: { httpPort, debugPort, touched8010: false },
      bfsResults: allBfs.map((b) => ({
        levelId: b.levelId,
        minSteps: b.minSteps,
        reachableStates: b.reachableStateCount,
        deadlockCount: b.deadlockCount,
      })),
      springPerf,
      summerPerf,
      errors: {
        consoleErrors: cdp.consoleErrors.length,
        pageExceptions: cdp.pageExceptions.length,
        failedRequests: cdp.failedRequests.length,
      },
      screenshotsKB: {
        'fullgame-spring-check.jpg': spKB,
        'fullgame-summer-check.jpg': suKB,
      },
    };

    console.log('\n=== 《影谷长卷》卷一·早春 + 卷二·夏夜 6 关 BFS + 无头实机验收全部通过！ ===');
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    if (cdp) cdp.close();
    proc.kill();
    server.close();
    await sleep(200);
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runSpringSummerVerification().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
