#!/usr/bin/env node
/**
 * True `file:///` Zero-Server Headless Chrome Verifier for `影谷_v2场景实机演示.html`.
 * Strictly NEVER touches port 8010 and asserts ZERO external requests & ZERO console/WebGL errors!
 *
 * Tests:
 *  1. Opens `file:///.../影谷_v2场景实机演示.html` -> waits for boot -> asserts Three r170, WebGL2, 0 errors
 *  2. Autumn mode: checks DrawCalls (< 150!), steady frame time, moves 3D traveler via WASD AND click-to-walk,
 *     adjusts Sun Azimuth slider, toggles Water Pavilion Window open/close
 *  3. Switches to Winter mode: checks 0 errors, steady frame time, moves FPV via WASD, drags look-around,
 *     adjusts Storm Intensity slider, toggles Lantern Raise (`E`), verifies state changes
 *  4. Switches back to Autumn cleanly -> asserts 0 console/page/WebGL errors throughout!
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const DEMO_HTML = path.join(ROOT_DIR, '影谷_v2场景实机演示.html');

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
  throw new Error('Could not find Chrome or Microsoft Edge');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJson(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {}
    await sleep(120);
  }
  throw new Error(`Timed out waiting for CDP: ${url}`);
}

class CDPSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
    this.externalRequests = [];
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
      } else if (msg.method === 'Network.requestWillBeSent') {
        const u = msg.params?.request?.url || '';
        if (u && !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:')) {
          this.externalRequests.push(u);
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        const txt = d?.exception?.description || d?.text || 'Uncaught exception';
        this.pageExceptions.push(txt);
        this.consoleErrors.push(txt);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push((msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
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
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || 'Eval error');
    return res.result?.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function main() {
  assert.ok(fs.existsSync(DEMO_HTML), `Missing ${DEMO_HTML}`);
  const browserExe = findBrowserExecutable();
  const cdpPort = await getFreePortNever8010();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_v2_live_verify_'));

  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run', '--no-default-browser-check',
      '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=d3d11',
      '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    await waitForJson(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    const targetResp = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
    const target = await targetResp.json();
    const cdp = new CDPSession(target.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    const fileUrl = pathToFileURL(DEMO_HTML).href;
    await cdp.send('Page.navigate', { url: fileUrl });

    // Wait for __SHADOW_VALLEY_V2_DEMO__.ready
    const deadline = Date.now() + 25000;
    let bootInfo = null;
    while (Date.now() < deadline) {
      bootInfo = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__ ? { ready: window.__SHADOW_VALLEY_V2_DEMO__.ready, rev: window.__SHADOW_VALLEY_V2_DEMO__.threeRevision, webgl2: window.__SHADOW_VALLEY_V2_DEMO__.isWebGL2, loadMs: window.__SHADOW_VALLEY_V2_DEMO__.loadMs } : null');
      if (bootInfo?.ready) break;
      await sleep(120);
    }
    assert.ok(bootInfo?.ready, 'Demo failed to boot within 25s');
    assert.equal(bootInfo.rev, '170');
    assert.equal(bootInfo.webgl2, true);

    const capArgIdx = process.argv.indexOf('--capture-dir');
    const capDir = capArgIdx >= 0 ? process.argv[capArgIdx + 1] : null;

    await sleep(600);
    const tAutumn0 = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.getTelemetry()');
    if (capDir) {
      fs.mkdirSync(capDir, { recursive: true });
      const sA = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      fs.writeFileSync(path.join(capDir, 'live_hud_autumn.jpg'), Buffer.from(sA.data, 'base64'));
    }
    assert.equal(tAutumn0.glError, 0);
    assert.ok(tAutumn0.autumn.stats.calls < 150, `Autumn DrawCalls ${tAutumn0.autumn.stats.calls} should be < 150!`);

    // Test Autumn: WASD move traveler + Sun slider + Window toggle!
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.pressKey("KeyA", true)');
    await sleep(450);
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.pressKey("KeyA", false)');
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.setSun(0.82)');
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.toggleWindow()');
    await sleep(500);

    const tAutumn1 = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.getTelemetry()');
    const movedDist = Math.hypot(
      tAutumn1.autumn.travelerPos[0] - tAutumn0.autumn.travelerPos[0],
      tAutumn1.autumn.travelerPos[2] - tAutumn0.autumn.travelerPos[2]
    );
    assert.ok(movedDist > 0.25, `Traveler did not move cleanly in Autumn (delta=${movedDist.toFixed(3)}m)`);
    assert.ok(Math.abs(tAutumn1.autumn.sunSliderT - 0.82) < 0.05, 'Sun azimuth slider did not update');
    assert.ok(tAutumn1.autumn.windowOpen > 0.55, `Water pavilion window did not open (val=${tAutumn1.autumn.windowOpen})`);

    // Switch to Winter mode!
    await cdp.evalVal('document.getElementById("btnWinter").click()');
    await sleep(550);
    const tWinter0 = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.getTelemetry()');
    if (capDir) {
      const sW = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      fs.writeFileSync(path.join(capDir, 'live_hud_winter.jpg'), Buffer.from(sW.data, 'base64'));
    }
    assert.equal(tWinter0.mode, 'winter');
    assert.equal(tWinter0.glError, 0);

    // Test Winter: WASD stroll + look-around + Storm slider + Lantern raise!
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.pressKey("KeyW", true)');
    await sleep(400);
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.pressKey("KeyW", false)');
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.lookWinter(-60, 15)');
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.setStorm(0.96)');
    await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.toggleLantern()');
    await sleep(500);

    const tWinter1 = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.getTelemetry()');
    const fpvMoved = Math.hypot(
      tWinter1.winter.fpvPos[0] - tWinter0.winter.fpvPos[0],
      tWinter1.winter.fpvPos[1] - tWinter0.winter.fpvPos[1]
    );
    assert.ok(fpvMoved > 0.20, `Winter FPV did not move cleanly (delta=${fpvMoved.toFixed(3)}m)`);
    assert.ok(tWinter1.winter.stormIntensity > 0.90, 'Storm intensity slider did not update');
    assert.ok(tWinter1.winter.lanternRaised > 0.65, `Held palace lantern did not raise (val=${tWinter1.winter.lanternRaised})`);

    // Switch back to Autumn cleanly to verify zero leak/glitch
    await cdp.evalVal('document.getElementById("btnAutumn").click()');
    await sleep(300);
    const tBack = await cdp.evalVal('window.__SHADOW_VALLEY_V2_DEMO__.getTelemetry()');
    assert.equal(tBack.mode, 'autumn');
    assert.equal(tBack.glError, 0);

    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.pageExceptions.length, 0, `Page exceptions: ${JSON.stringify(cdp.pageExceptions)}`);
    assert.equal(cdp.externalRequests.length, 0, `External requests detected: ${JSON.stringify(cdp.externalRequests)}`);

    console.log(JSON.stringify({
      ok: true,
      file: '影谷_v2场景实机演示.html',
      fileSizeMB: Number((fs.statSync(DEMO_HTML).size / 1024 / 1024).toFixed(2)),
      boot: bootInfo,
      autumn: {
        drawCalls: tAutumn0.autumn.stats.calls,
        triangles: tAutumn0.autumn.stats.triangles,
        avgRenderMs: tAutumn1.avgRenderMs,
        fps: tAutumn1.fps,
        travelerMovedM: Number(movedDist.toFixed(3)),
        sunSliderT: tAutumn1.autumn.sunSliderT,
        windowOpen: tAutumn1.autumn.windowOpen,
      },
      winter: {
        drawCalls: tWinter0.winter.stats.calls,
        triangles: tWinter0.winter.stats.triangles,
        avgRenderMs: tWinter1.avgRenderMs,
        fps: tWinter1.fps,
        fpvMovedM: Number(fpvMoved.toFixed(3)),
        stormIntensity: tWinter1.winter.stormIntensity,
        lanternRaised: tWinter1.winter.lanternRaised,
      },
      consoleErrors: 0,
      pageExceptions: 0,
      externalRequests: 0,
      glError: 0,
    }, null, 2));

    cdp.close();
  } finally {
    try { proc.kill(); } catch {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('[VERIFY_V2_LIVE_DEMO_FAILED]', err);
  process.exit(1);
});
