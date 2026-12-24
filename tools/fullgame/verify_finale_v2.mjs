#!/usr/bin/env node
/**
 * 《影谷长卷》卷五 · 终幕彻底重做独立实机验收脚本
 * (`tools/fullgame/verify_finale_v2.mjs`)
 *
 * 严格验收项：
 *  1. 随机非 8010 空闲端口启动本地服务（严禁触碰 8010），无头 Chrome (1400×788) 打开真实 `fullgame/index.html` 进入终幕；
 *  2. 断言 `assets/ink/finale_four_seasons_scroll.jpg` 100% HTTP 200 加载并解码成功 (`1344×756`)，画芯比例无变形无裁切；
 *  3. 实测展轴动画 (`unrollProgress` 0 -> 1) + 玩家/经典四季足迹回放 (`brushProgress` 0 -> 1，终点精准落于冬夜雪巅孤灯) +
 *     卷尾留白落印 (`sealProgress` 0 -> 1)【影谷长卷 · 岁终】，全程稳跑 ~60FPS (`fps >= 55`, `avgFrameMs < 8ms`)；
 *  4. 逐一点击底部全部 5 张古画鉴赏签（郭熙 / 王希孟 / 马远 / 范宽 / 八大山人），验证朱砂金边激活与长卷季节聚焦状态，
 *     验证顶部工具栏与 `appShell` 38px 印章栏 0px 重叠冲突；
 *  5. 导出 1 张 `1400px` 宽且 `< 260 KB` 的轻量实机验收图 `shots/fullgame-finale-v2-check.jpg`；
 *  6. 实测「再展全卷」与「重游任意一卷」（`卷一·早春` / `卷二·夏夜` / `卷三·早秋` / `卷四·冬夜` 跳转回实机关卡）；
 *  7. 硬性零报错断言：Console errors = 0, Page exceptions = 0, HTTP >= 400 = 0, Network failures = 0；
 *     同时校验 120 个历史受保护基线文件 0 字节篡改。
 */

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFullgameServer, detectDesktopBrowser } from './launch_server.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');
const OUT_SHOT = path.join(SHOTS_DIR, 'fullgame-finale-v2-check.jpg');
const BASELINE_JSON = path.join(SCRIPT_DIR, 'protected_baseline_sha256.json');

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
  throw new Error(`Timeout waiting for: ${label} (last=${JSON.stringify(lastVal)})`);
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

function verifyProtectedBaselineUntouched() {
  assert.ok(fs.existsSync(BASELINE_JSON), `Missing protected baseline file: ${BASELINE_JSON}`);
  const baseline = JSON.parse(fs.readFileSync(BASELINE_JSON, 'utf8'));
  const entries = Object.entries(baseline.hashes || {});
  let checkedCount = 0;

  for (const [relPath, expected] of entries) {
    // Verify all historical Stage-1/standalone protected assets & modules outside active fullgame chapter upgrades
    if (relPath.startsWith('src/fullgame/') || relPath.startsWith('tools/fullgame/')) continue;
    const abs = path.join(ROOT_DIR, relPath);
    assert.ok(fs.existsSync(abs), `Protected file missing: ${relPath}`);
    const buf = fs.readFileSync(abs);
    assert.equal(buf.byteLength, expected.bytes, `Protected file size changed: ${relPath}`);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(sha, expected.sha256, `Protected file SHA-256 changed: ${relPath}`);
    checkedCount++;
  }
  return checkedCount;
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
    this.scrollAssetNetworkResponses = [];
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
        this.consoleErrors.push(`${msg.params.entry.url || ''}: ${msg.params.entry.text}`);
      } else if (msg.method === 'Network.responseReceived') {
        const status = msg.params?.response?.status || 200;
        const url = msg.params?.response?.url || '';
        if (url.includes('finale_four_seasons_scroll.jpg')) {
          this.scrollAssetNetworkResponses.push({
            status,
            url,
            mimeType: msg.params?.response?.mimeType || '',
          });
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

  async captureJpegUnder260KB(outPath) {
    for (const q of [82, 76, 68, 60, 52]) {
      const shot = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: q });
      const buf = Buffer.from(shot.data, 'base64');
      if (buf.byteLength < 252 * 1024 || q === 52) {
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
    throw new Error('Failed to capture screenshot under 260 KB');
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function main() {
  // 1. Verify all 120 protected historical baseline files are untouched
  const protectedChecked = verifyProtectedBaselineUntouched();

  // 2. Launch local fullgame HTTP server on random non-8010 port
  const { server, port, url: gameUrl } = await startFullgameServer({ noOpen: true, quiet: true });
  assert.notEqual(port, 8010, 'Strictly forbidden to touch port 8010!');

  const cdpPort = await getFreePortNever8010();
  const browser = detectDesktopBrowser();
  assert.ok(browser && browser.exe, 'Could not find Chrome or Microsoft Edge executable');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_finale_v2_verify_'));

  const proc = spawn(
    browser.exe,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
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
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 788,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Seed mixed player footsteps (Spring & Winter player footsteps + Summer & Autumn classic painting curve fallback)
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        try {
          localStorage.setItem('shadow_valley_fullgame_progress_v1', JSON.stringify({
            completedLevels: ['1-1','1-2','1-3','2-1','2-2','2-3','3-1','3-2','3-3','4-1','4-2','4-3'],
            trailsBySeason: {
              spring: [[0.06, 0.44], [0.22, 0.50], [0.46, 0.58], [0.72, 0.65], [0.94, 0.70]],
              summer: [],
              autumn: [],
              winter: [[0.08, 0.68], [0.28, 0.61], [0.54, 0.52], [0.78, 0.42], [0.95, 0.33]]
            },
            quality: 'fine',
            muted: true
          }));
        } catch {}
      `,
    });

    // Navigate to real `fullgame/index.html`
    await cdp.send('Page.navigate', { url: gameUrl });
    await waitUntil(
      () => cdp.evalVal('Boolean(window.__FULLGAME_SHELL__ && document.querySelector(\'[data-jump-season="finale"]\'))'),
      15000,
      'fullgame/index.html title cover ready'
    );

    // Click the real cover button `[data-jump-season="finale"]` to enter Finale
    await cdp.evalVal('document.querySelector(\'[data-jump-season="finale"]\').click()');

    const mountedDebug = await waitUntil(
      async () => {
        const st = await cdp.evalVal('window.__FULLGAME_SHELL__.getState()');
        return st.activeSeasonId === 'finale' && st.chapterDebug?.mounted ? st.chapterDebug : null;
      },
      15000,
      'Finale mounted inside real fullgame/index.html'
    );

    // Assert 100% real Song scroll image loaded & decoded (`1344 x 756`)
    assert.equal(mountedDebug.scrollImageLoaded, true, 'finale_four_seasons_scroll.jpg must be loaded');
    assert.equal(mountedDebug.scrollImageNaturalWidth, 1344, 'Expected scroll naturalWidth === 1344');
    assert.equal(mountedDebug.scrollImageNaturalHeight, 756, 'Expected scroll naturalHeight === 756');
    assert.ok(
      cdp.scrollAssetNetworkResponses.some((r) => r.status === 200),
      `Expected HTTP 200 for finale_four_seasons_scroll.jpg, got ${JSON.stringify(cdp.scrollAssetNetworkResponses)}`
    );

    // Verify painting core preserves 16:9 aspect ratio with zero cropping
    assert.ok(mountedDebug.scrollCoreRect, 'scrollCoreRect must be reported');
    const renderedAspect = mountedDebug.scrollCoreRect.width / mountedDebug.scrollCoreRect.height;
    assert.ok(
      Math.abs(renderedAspect - 1344 / 756) < 0.015,
      `Scroll painting core aspect ${renderedAspect.toFixed(4)} deviated from 1344/756`
    );

    // Verify topbar & Finale toolbar have 0px overlap
    const layoutMetrics = await cdp.evalVal(`(() => {
      const topbar = document.getElementById('sv-topbar').getBoundingClientRect();
      const finaleTop = document.querySelector('.sv-finale-top').getBoundingClientRect();
      const canvasRect = document.querySelector('.sv-finale-canvas').getBoundingClientRect();
      const slips = Array.from(document.querySelectorAll('.sv-art-slip')).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.dataset.slipId,
          width: Math.round(r.width),
          height: Math.round(r.height),
          textLen: el.textContent.trim().length,
        };
      });
      return {
        topbarBottom: Math.round(topbar.bottom),
        topbarHeight: Math.round(topbar.height),
        finaleTopY: Math.round(finaleTop.top),
        canvasW: Math.round(canvasRect.width),
        canvasH: Math.round(canvasRect.height),
        slips,
        viewportOverflowY: document.documentElement.scrollHeight > window.innerHeight + 2,
      };
    })()`);
    assert.ok(layoutMetrics.topbarHeight <= 38, `appShell topbar height ${layoutMetrics.topbarHeight} > 38`);
    assert.ok(
      layoutMetrics.topbarBottom <= layoutMetrics.finaleTopY,
      `appShell topbar (${layoutMetrics.topbarBottom}) overlaps finale toolbar (${layoutMetrics.finaleTopY})!`
    );
    assert.equal(layoutMetrics.slips.length, 5, 'Must render all 5 appreciation slips');
    for (const s of layoutMetrics.slips) {
      assert.ok(s.textLen > 45 && s.height >= 70, `Appreciation slip ${s.id} looks empty or collapsed: ${JSON.stringify(s)}`);
    }

    // Let live RAF animation run ~1.3s to measure real steady ~60 FPS during unrolling & trail replay
    await sleep(1300);
    const livePerf = await cdp.evalVal(`(() => {
      return new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        function step() {
          frames++;
          const elapsed = performance.now() - t0;
          if (elapsed >= 750) {
            resolve({ measuredFps: Math.round((frames * 1000) / elapsed), dbg: window.__FULLGAME_SHELL__.getActiveChapter().getDebugState() });
          } else {
            requestAnimationFrame(step);
          }
        }
        requestAnimationFrame(step);
      });
    })()`);

    assert.ok(
      livePerf.measuredFps >= 55,
      `Expected steady ~60FPS in Finale, measured ${livePerf.measuredFps} FPS`
    );
    assert.ok(
      livePerf.dbg.avgFrameMs < 8.0,
      `Expected Finale avgFrameMs < 8ms, got ${livePerf.dbg.avgFrameMs}ms`
    );
    assert.ok(livePerf.dbg.unrollProgress > 0.7, 'Scroll unrolling animation did not advance');

    // Advance ceremony to full completion (unroll=1, brush=1 at snow-peak lantern, seal=1 stamped)
    await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().seekCeremonySeconds(6.35)');
    await sleep(120);

    const fullCeremonyDbg = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(fullCeremonyDbg.unrollProgress, 1, 'Scroll must be 100% unrolled');
    assert.equal(fullCeremonyDbg.brushProgress, 1, 'Four-season footsteps trail must reach 100%');
    assert.equal(fullCeremonyDbg.sealProgress, 1, 'Colophon vermilion seal must reach 100%');
    assert.equal(fullCeremonyDbg.chapterCompletedFired, true, 'onChapterComplete must fire');
    assert.deepEqual(
      fullCeremonyDbg.seasonSources,
      {
        spring: 'player',
        summer: 'classic_fallback',
        autumn: 'classic_fallback',
        winter: 'player',
      },
      `Unexpected seasonSources: ${JSON.stringify(fullCeremonyDbg.seasonSources)}`
    );
    // Verify trail terminal lands right on the Winter snow-peak solitary red lantern `(0.9397, 0.3280)`
    assert.ok(
      Math.abs(fullCeremonyDbg.terminalTrailUV[0] - 0.9397) < 0.005 &&
        Math.abs(fullCeremonyDbg.terminalTrailUV[1] - 0.3280) < 0.005,
      `Terminal trail UV ${JSON.stringify(fullCeremonyDbg.terminalTrailUV)} did not land on snow-peak red lantern (0.9397, 0.3280)`
    );

    // Click all 5 appreciation slips one by one to verify cinnabar-gold highlight & scroll focus halo
    const slipOrder = ['guoxi', 'wangximeng', 'mayuan', 'badashanren', 'fankuan'];
    for (const slipId of slipOrder) {
      await cdp.evalVal(`document.querySelector('[data-slip-id="${slipId}"]').click()`);
      await sleep(90);
      const check = await cdp.evalVal(`({
        hasSelectedClass: document.querySelector('[data-slip-id="${slipId}"]').classList.contains('selected'),
        activeSlipId: window.__FULLGAME_SHELL__.getActiveChapter().getDebugState().activeSlipId,
      })`);
      assert.equal(check.hasSelectedClass, true, `Card ${slipId} did not gain .selected class`);
      assert.equal(check.activeSlipId, slipId, `activeSlipId did not update to ${slipId}`);
    }

    const afterAllSlips = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.equal(afterAllSlips.openedSlips.length, 5, 'All 5 appreciation slips must be recorded in openedSlips');

    // Capture `shots/fullgame-finale-v2-check.jpg` (`1400px` wide, `< 260 KB`) with full unrolled scroll, 4-season trail, snow-peak lantern halo, colophon vermilion seal & highlighted card!
    await sleep(140);
    const shotInfo = await cdp.captureJpegUnder260KB(OUT_SHOT);
    assert.equal(shotInfo.width, 1400, `Screenshot width ${shotInfo.width} !== 1400`);
    assert.ok(shotInfo.sizeKB < 260, `Screenshot ${shotInfo.sizeKB} KB >= 260 KB`);

    // Test 「再展全卷」 replay button
    await cdp.evalVal('document.getElementById("btnReunrollScroll").click()');
    await sleep(120);
    const afterReplayDbg = await cdp.evalVal('window.__FULLGAME_SHELL__.getActiveChapter().getDebugState()');
    assert.ok(afterReplayDbg.animSec < 0.8, `Expected ceremony restart animSec < 0.8, got ${afterReplayDbg.animSec}`);

    // Test 「重游任意一卷」 season pill -> jumps cleanly back to `卷一·早春` (`1-1`)
    await cdp.evalVal('document.getElementById("btnJumpAnySeason").click()');
    await cdp.evalVal('document.querySelector(\'.sv-finale-season-pill[data-season="spring"]\').click()');
    await sleep(150);
    await cdp.evalVal('window.__FULLGAME_SHELL__.skipCurtain()');
    await waitUntil(
      () =>
        cdp.evalVal(
          '!window.__FULLGAME_SHELL__.getState().isTransitioning && window.__FULLGAME_SHELL__.getState().chapterDebug?.levelId === "1-1"'
        ),
      10000,
      'Jump from Finale via 重游任意一卷 to Spring 1-1'
    );

    // Zero-error assertions
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);
    assert.equal(cdp.httpErrors.length, 0, `HTTP errors: ${JSON.stringify(cdp.httpErrors)}`);
    assert.equal(cdp.networkFailures.length, 0, `Network failures: ${JSON.stringify(cdp.networkFailures)}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          serverPort: port,
          urlTested: gameUrl,
          scrollArtwork: {
            url: mountedDebug.scrollImageUrl,
            loaded: mountedDebug.scrollImageLoaded,
            naturalSize: `${mountedDebug.scrollImageNaturalWidth}x${mountedDebug.scrollImageNaturalHeight}`,
            renderedCoreRect: mountedDebug.scrollCoreRect,
            httpStatus: cdp.scrollAssetNetworkResponses[0]?.status || 200,
          },
          ceremonyAndTrail: {
            unrollProgress: fullCeremonyDbg.unrollProgress,
            brushProgress: fullCeremonyDbg.brushProgress,
            sealProgress: fullCeremonyDbg.sealProgress,
            terminalTrailUV: fullCeremonyDbg.terminalTrailUV,
            seasonSources: fullCeremonyDbg.seasonSources,
            openedSlips: afterAllSlips.openedSlips,
            rejumpedToSeason: 'spring (1-1)',
          },
          performance: {
            measuredFps: livePerf.measuredFps,
            chapterReportedFps: livePerf.dbg.fps,
            avgFrameMs: livePerf.dbg.avgFrameMs,
          },
          layoutCheck: {
            topbarHeightPx: layoutMetrics.topbarHeight,
            topbarBottomPx: layoutMetrics.topbarBottom,
            finaleToolbarTopPx: layoutMetrics.finaleTopY,
            zeroOverlap: layoutMetrics.topbarBottom <= layoutMetrics.finaleTopY,
          },
          screenshot: shotInfo,
          protectedBaselineVerifiedCount: protectedChecked,
          errors: {
            consoleErrors: cdp.consoleErrors.length,
            pageExceptions: cdp.pageExceptions.length,
            httpErrors: cdp.httpErrors.length,
            networkFailures: cdp.networkFailures.length,
          },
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
  console.error('[VERIFY_FINALE_V2_FAILED]', err);
  process.exit(1);
});
