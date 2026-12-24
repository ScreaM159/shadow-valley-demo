#!/usr/bin/env node
// True `file:///` Zero-Server WebGL2 E2E Verifier & 3-Shot Comparison Proof Generator
// (`tools/verify-pilot-25d.mjs` — Strictly NEVER touches port 8010!)
//
// Verifies:
//  1. Desktop Retina (`1344x756`, DPR=2) & Mobile Landscape Touch (`844x390`, `hasTouch=true`) & Portrait (`390x844`)
//     directly on `file:///C:/Users/Administrator/Documents/shadow-valley/影谷_25D质感样板_夜渡.html`
//  2. WebGL2 context active, 0 shader compile/link warnings or errors, 0 console/page/network errors
//  3. Quantitative measurements: 6+1 parallax pixel offsets, 3D normal-map lantern lighting delta,
//     Isolated Pavilion front-pillar/railing true Z5 occlusion ratio, FBO water refraction delta, and frame ms
//  4. Exports 3 lightweight `1400px`-wide JPEG `q=78` (`< 280 KB` each) comparison screenshots into `shots/`

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PILOT_HTML_PATH = path.join(ROOT_DIR, '影谷_25D质感样板_夜渡.html');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');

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
    await sleep(120);
  }
  throw new Error(`Timed out waiting for CDP endpoint: ${url}`);
}

class CDPSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.consoleWarnings = [];
    this.pageExceptions = [];
    this.networkRequests = [];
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
      } else if (msg.method === 'Network.requestWillBeSent') {
        this.networkRequests.push({
          url: msg.params?.request?.url || '',
          type: msg.params?.type || 'Other',
        });
      } else if (msg.method === 'Network.loadingFailed') {
        this.failedRequests.push({
          requestId: msg.params?.requestId,
          errorText: msg.params?.errorText || 'Unknown loading failure',
          type: msg.params?.type || 'Other',
        });
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params?.exceptionDetails;
        const desc = details?.exception?.description || details?.text || 'Uncaught exception';
        this.pageExceptions.push(desc);
        this.consoleErrors.push(desc);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const type = msg.params?.type;
        const text = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (type === 'error') this.consoleErrors.push(text);
        else if (type === 'warning') this.consoleWarnings.push(text);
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

export async function runPilot25DVerification() {
  if (!fs.existsSync(PILOT_HTML_PATH)) {
    throw new Error(`Missing Pilot 2.5D HTML bundle: ${PILOT_HTML_PATH}`);
  }
  await fsp.mkdir(SHOTS_DIR, { recursive: true });

  const fileUrl = pathToFileURL(PILOT_HTML_PATH).href;
  const bundleStat = await fsp.stat(PILOT_HTML_PATH);
  const debugPort = await getFreePortNever8010();
  if (debugPort === 8010) throw new Error('Port 8010 is strictly forbidden');

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'shadow-valley-pilot25d-'));
  const browserExe = findBrowserExecutable();

  console.log(`Target file:// URL (ZERO HTTP server, port 8010 untouched): ${fileUrl}`);
  console.log(`Bundle size: ${(bundleStat.size / 1024).toFixed(1)} KB (${(bundleStat.size / (1024 * 1024)).toFixed(2)} MB)`);

  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${tmpDir}`,
      '--window-size=1344,756',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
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

    // =========================================================================
    // PART 1: Desktop Retina (`1344 x 756`, DPR = 2 -> `2688 x 1512`) E2E & Metrics
    // =========================================================================
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1344,
      height: 756,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.send('Page.navigate', { url: fileUrl });

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const ready = await cdp.evalJS('Boolean(window.__PILOT_25D_READY)');
      if (ready) break;
      await sleep(100);
    }
    const isReady = await cdp.evalJS('Boolean(window.__PILOT_25D_READY)');
    if (!isReady) {
      throw new Error(
        `Timed out waiting for __PILOT_25D_READY. Console errors: ${JSON.stringify(cdp.consoleErrors)}`
      );
    }

    async function capturePngTo(filePath) {
      await sleep(45);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await fsp.writeFile(filePath, Buffer.from(data, 'base64'));
      return filePath;
    }

    // 1A. Audit WebGL2 Context, Zero Shader Warnings, De-Webified UI & Audio Decoding
    const bootAudit = await cdp.evalJS(`(() => {
      const st = window.__pilot25d.getState();
      const hasOldTopNav = Boolean(document.querySelector('.act-jump-nav'));
      const sealBtn = document.getElementById('btn-cinnabar-seal');
      const popover = document.getElementById('seal-xuan-popover');
      const toggle25d = document.getElementById('btn-toggle-25d');
      const colophon = document.getElementById('ink-colophon-poem');
      const colophonBg = window.getComputedStyle(colophon).backgroundColor;
      return {
        protocol: window.location.protocol,
        href: window.location.href,
        hasOldTopNav,
        hasSealBtn: Boolean(sealBtn),
        popoverHiddenOnBoot: Boolean(popover && popover.hidden),
        hasToggle25d: Boolean(toggle25d),
        colophonBg,
        initialState: st,
      };
    })()`);

    if (bootAudit.protocol !== 'file:') {
      throw new Error(`Expected protocol "file:", got "${bootAudit.protocol}"`);
    }
    if (bootAudit.initialState.webgl.webglVersion !== 'webgl2') {
      throw new Error(`Expected WebGL2 context, got "${bootAudit.initialState.webgl.webglVersion}"`);
    }
    if (bootAudit.initialState.webgl.shaderLogs.length > 0) {
      throw new Error(`Expected 0 shader compile/link warnings, got: ${JSON.stringify(bootAudit.initialState.webgl.shaderLogs)}`);
    }
    if (bootAudit.initialState.webgl.glError !== 0) {
      throw new Error(`Expected gl.getError() === 0, got ${bootAudit.initialState.webgl.glError}`);
    }
    if (bootAudit.hasOldTopNav || !bootAudit.hasSealBtn || !bootAudit.popoverHiddenOnBoot || !bootAudit.hasToggle25d) {
      throw new Error(`De-webified minimal UI check failed: ${JSON.stringify(bootAudit)}`);
    }

    // Click Cinnabar Seal to verify translucent Xuan popover & unlock 23 CC0 WAV foley buffers
    await cdp.evalJS(`document.getElementById('btn-cinnabar-seal').click(); true;`);
    const popoverOpen = await cdp.evalJS(`!document.getElementById('seal-xuan-popover').hidden`);
    if (!popoverOpen) throw new Error('Expected clicking #btn-cinnabar-seal to unfold #seal-xuan-popover');
    const wavDeadline = Date.now() + 5000;
    while (Date.now() < wavDeadline) {
      const cnt = await cdp.evalJS('window.__pilot25d.getState().audio.decodedFoleyCount');
      if (cnt === 23) break;
      await sleep(80);
    }
    await cdp.evalJS(`document.getElementById('btn-cinnabar-seal').click(); true;`);
    const audioDecoded = await cdp.evalJS('window.__pilot25d.getState().audio');
    if (audioDecoded.decodedFoleyCount !== 23) {
      throw new Error(`Expected 23 decoded WAVs, got ${JSON.stringify(audioDecoded)}`);
    }

    // 1B. Capture East Mountain Pass Start View (`cameraX ≈ 576`) for Parallax Proof (Shot 3 Top/Left)
    const pngEastPassStart = path.join(tmpDir, 'east_pass_start_cam576.png');
    await cdp.evalJS(`window.__pilot25d.setCameraOverride(576); window.__pilot25d.advanceFrames(12); true;`);
    const stateCam576 = await cdp.evalJS('window.__pilot25d.getState()');
    await capturePngTo(pngEastPassStart);
    await cdp.evalJS(`window.__pilot25d.setCameraOverride(null); true;`);

    // 1C. Walk down East Pass stairs through `rockCleftSaddle` (`x=1246`, behind Z5 foreground black boulders!) to `poleStand` (`x=1046`)
    const eastRockOcclusion = await cdp.evalJS(`(() => {
      window.__pilot25d.walkToLandmark('poleStand');
      let peakEastOcc = 0;
      let peakX = 0;
      for (let i = 0; i < 900; i++) {
        const s = window.__pilot25d.advanceFrames(1);
        if (s.occlusion.occlusionRatio > peakEastOcc) {
          peakEastOcc = s.occlusion.occlusionRatio;
          peakX = s.evaluation.traveler.x;
        }
        if (!s.isWalking) break;
      }
      return { peakEastOcc, peakX, endState: window.__pilot25d.getState() };
    })()`);

    if (eastRockOcclusion.peakEastOcc < 0.12) {
      throw new Error(
        `Expected East Bank Z5 foreground black rocks/reeds to occlude >= 12% of traveler along stairs, got ${(eastRockOcclusion.peakEastOcc * 100).toFixed(1)}%`
      );
    }

    // 1D. Hang Cinnabar Palace Lantern & Measure Real-Time 3D Normal-Map Point-Light Delta (`Far Lu=0.818` vs `Near Lu=0.729`)!
    // Position traveler on East Pier (`s = poleStand + 92`, `x ≈ 954`) between ruined arch (`822..954`) & pole (`980..1100`)
    const normalLightStats = await cdp.evalJS(`(() => {
      window.__pilot25d.hangLanternInstant();
      const sPier = window.__pilot25d.PILOT_PATH.landmarks.poleStand + 92;
      window.__pilot25d.teleportToS(sPier);
      window.__pilot25d.setCameraOverride(220);

      // State A: Lantern at Far Hook (Lu = 0.818, Lv = 0.470 -> lx = 1099.4, ly = 355.3)
      window.__pilot25d.setPoleLanternInstant(0.818, 0.470, { magneticRelease: false });
      const stFar = window.__pilot25d.getState();
      // Sample East Ruined Stone Arch + Pier steps (worldX: 855..945 -> screenX: 635..725, y: 410..505)
      const archCliffFar = window.__pilot25d.sampleScreenRect(635, 410, 90, 95);
      // Sample Traveler cloak & hood (worldX: 938..968 -> screenX: 718..748, y: 432..495)
      const travelerFar = window.__pilot25d.sampleScreenRect(718, 432, 30, 63);
      return { stFar, archCliffFar, travelerFar };
    })()`);
    const pngLightFar = path.join(tmpDir, 'normal_light_far.png');
    await capturePngTo(pngLightFar);

    const normalLightNearStats = await cdp.evalJS(`(() => {
      // State B: Drag Lantern 120px forward to Near Sweet-Spot (Lu = 0.729, Lv = 0.520 -> lx = 979.8, ly = 393.1, M = 3.07x!)
      window.__pilot25d.setPoleLanternInstant(0.729, 0.520, { magneticRelease: true });
      const stNear = window.__pilot25d.getState();
      const archCliffNear = window.__pilot25d.sampleScreenRect(635, 410, 90, 95);
      const travelerNear = window.__pilot25d.sampleScreenRect(718, 432, 30, 63);
      return { stNear, archCliffNear, travelerNear };
    })()`);
    const pngLightNear = path.join(tmpDir, 'normal_light_near.png');
    await capturePngTo(pngLightNear);
    await cdp.evalJS(`window.__pilot25d.setCameraOverride(null); true;`);

    const deltaArchRed = normalLightNearStats.archCliffNear.meanR - normalLightStats.archCliffFar.meanR;
    const deltaArchLum = normalLightNearStats.archCliffNear.meanLum - normalLightStats.archCliffFar.meanLum;
    const deltaTravelerRed = normalLightNearStats.travelerNear.meanR - normalLightStats.travelerFar.meanR;

    if (deltaArchRed < 4.0 || deltaTravelerRed < 4.0) {
      throw new Error(
        `Expected real-time 3D normal point-light shift >= +4.0 R on arch/cliff & traveler when dragging lantern close, got deltaArchRed=${deltaArchRed.toFixed(2)}, deltaTravelerRed=${deltaTravelerRed.toFixed(2)}`
      );
    }

    // 1E. Walk onto Mid-River `3.07x` Stone-Arch Shadow (`x ≈ 624, y ≈ 435`), Verify Safety Lock, Water FBO Reflection,
    //     and Capture Identical-Pose `原 2D` vs `真 2.5D` Comparison!
    const waterReflBeforeTraveler = await cdp.evalJS(`(() => {
      window.__pilot25d.setCameraOverride(96);
      window.__pilot25d.advanceFrames(2);
      // Sample Cold River mirror zone directly below mid-river arch crest (worldX: 596..652 -> screenX: 500..556, y: 545..625)
      return window.__pilot25d.sampleScreenRect(500, 545, 56, 80);
    })()`);

    const midBridgeAudit = await cdp.evalJS(`(() => {
      window.__pilot25d.setCameraOverride(null);
      window.__pilot25d.walkToLandmark('midRiverArch');
      for (let i = 0; i < 600; i++) {
        const s = window.__pilot25d.advanceFrames(1);
        if (s.evaluation.traveler.onRiverBridge && s.evaluation.traveler.x <= 634 && s.evaluation.traveler.x >= 614) {
          break;
        }
      }
      const dragAttempt = window.__pilot25d.setPoleLanternInstant(0.818, 0.470);
      window.__pilot25d.setCameraOverride(96);
      window.__pilot25d.advanceFrames(1);
      const waterWithTraveler = window.__pilot25d.sampleScreenRect(500, 545, 56, 80);
      return {
        dragBlockedOnBridge: dragAttempt.ok === false,
        stateMidBridge: window.__pilot25d.getState(),
        waterWithTraveler,
      };
    })()`);

    if (!midBridgeAudit.dragBlockedOnBridge) {
      throw new Error('Expected bridgeSafetyLock to block moving bamboo-pole lantern while traveler stands on river arch!');
    }
    const waterTravelerReflDelta = Math.abs(
      midBridgeAudit.waterWithTraveler.meanLum - waterReflBeforeTraveler.meanLum
    );
    if (waterTravelerReflDelta < 0.8) {
      throw new Error(
        `Expected FBO optical water mirror to reflect striding traveler in water (lum delta >= 0.8), got ${waterTravelerReflDelta.toFixed(3)}`
      );
    }

    // Capture `真 2.5D` vs `原 2D` at this exact mid-river crossing pose (`cameraX = 96`)!
    const pngMidBridge25D = path.join(tmpDir, 'mid_bridge_25d.png');
    const pngMidBridge2D = path.join(tmpDir, 'mid_bridge_2d.png');
    await capturePngTo(pngMidBridge25D);

    await cdp.evalJS(`window.__pilot25d.setMode25D(false); true;`);
    await capturePngTo(pngMidBridge2D);
    await cdp.evalJS(`window.__pilot25d.setMode25D(true); window.__pilot25d.setCameraOverride(null); true;`);

    // 1F. Finish Crossing into West Bank Isolated River Pavilion (`x = 313, y = 488`, behind Z5 Front Pillar & Front Balustrade!)
    const pavilionAudit = await cdp.evalJS(`(() => {
      window.__pilot25d.walkToLandmark('pavilionGoal');
      for (let i = 0; i < 900; i++) {
        const s = window.__pilot25d.advanceFrames(1);
        if (s.evaluation.isSolved && !s.isWalking) break;
      }
      // Advance 65 frames so the final [灯] Cinnabar Seal stamps onto the interior stone pedestal & camera settles at 0!
      const settled = window.__pilot25d.advanceFrames(65);
      window.__pilot25d.setCameraOverride(0);
      const atZero = window.__pilot25d.getState();
      // Sample traveler lower/left body region inside Pavilion (screenX: 301..324, y: 440..489) in 2.5D vs 2D!
      const pav25dPatch = window.__pilot25d.sampleScreenRect(301, 440, 23, 49);
      return { settled, atZero, pav25dPatch };
    })()`);

    const pngPavilion25D = path.join(tmpDir, 'pavilion_occluded_25d.png');
    await capturePngTo(pngPavilion25D);

    const pav2dPatch = await cdp.evalJS(`(() => {
      window.__pilot25d.setMode25D(false);
      return window.__pilot25d.sampleScreenRect(301, 440, 23, 49);
    })()`);
    const pngPavilion2D = path.join(tmpDir, 'pavilion_unoccluded_2d.png');
    await capturePngTo(pngPavilion2D);
    await cdp.evalJS(`window.__pilot25d.setMode25D(true); window.__pilot25d.setCameraOverride(null); true;`);

    const pavState = pavilionAudit.atZero;
    if (!pavState.evaluation.isSolved || pavState.airWalkViolationFrames !== 0) {
      throw new Error(`Desktop E2E completion failed: ${JSON.stringify(pavState)}`);
    }
    if (pavState.occlusion.occlusionRatio < 0.25) {
      throw new Error(
        `Expected Isolated Pavilion Z5 front pillar + front balustrade to occlude >= 25% of traveler inside pavilion, got ${(pavState.occlusion.occlusionRatio * 100).toFixed(1)}%`
      );
    }

    // Verify 6+1 Parallax Displacements across `cameraX: 576 -> 0`
    const off576 = stateCam576.webgl.layerScreenOffsets;
    const off0 = pavState.webgl.layerScreenOffsets;
    const parallaxDeltas = {
      z0FarSkyPx: Number((off0.z0FarSky - off576.z0FarSky).toFixed(2)),
      z1MidMistyShorePx: Number((off0.z1MidMistyShore - off576.z1MidMistyShore).toFixed(2)),
      z2WaterMidPx: Number((off0.z2WaterMid - off576.z2WaterMid).toFixed(2)),
      z3StageBackPx: Number((off0.z3StageBack - off576.z3StageBack).toFixed(2)),
      z4TravelerPx: Number((off0.z4Traveler - off576.z4Traveler).toFixed(2)),
      z5StageFrontOccluderPx: Number((off0.z5StageFrontOccluder - off576.z5StageFrontOccluder).toFixed(2)),
      z6NearLensBokehPx: Number((off0.z6NearLensBokeh - off576.z6NearLensBokeh).toFixed(2)),
    };
    if (
      Math.abs(parallaxDeltas.z0FarSkyPx - 86.4) > 1.0 ||
      Math.abs(parallaxDeltas.z1MidMistyShorePx - 241.92) > 1.0 ||
      Math.abs(parallaxDeltas.z3StageBackPx - 576.0) > 1.0 ||
      Math.abs(parallaxDeltas.z6NearLensBokehPx - 737.28) > 1.0
    ) {
      throw new Error(`Unexpected 6+1 parallax displacements across 576px camera pan: ${JSON.stringify(parallaxDeltas)}`);
    }

    // =========================================================================
    // PART 2: Compose the 3 Required `1400px`-Wide JPEG `q=78` (`< 280 KB`) Proof Sheets
    // =========================================================================
    const shot1Path = path.join(SHOTS_DIR, 'pilot25d-1-before-after-2d-vs-25d.jpg');
    const shot2Path = path.join(SHOTS_DIR, 'pilot25d-2-occlusion-and-normal-light.jpg');
    const shot3Path = path.join(SHOTS_DIR, 'pilot25d-3-parallax-and-water-refraction.jpg');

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
f_badge = load_font(18)
f_sub = load_font(15)

def draw_tag(img, xy, text, accent=(188, 52, 38)):
    d = ImageDraw.Draw(img, "RGBA")
    x, y = xy
    bbox = d.textbbox((0, 0), text, font=f_badge)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.rectangle([x, y, x + tw + 26, y + th + 14], fill=(22, 28, 30, 214), outline=accent + (220,), width=1)
    d.rectangle([x, y, x + 5, y + th + 14], fill=accent + (255,))
    d.text((x + 14, y + 6), text, font=f_badge, fill=(240, 243, 240, 255))

# -------------------------------------------------------------------------
# Shot 1: pilot25d-1-before-after-2d-vs-25d.jpg (1400px wide, < 280 KB, zero overlap on in-game colophon!)
# -------------------------------------------------------------------------
im2d = Image.open(os.path.join(tmp_dir, "mid_bridge_2d.png")).convert("RGB")
im25d = Image.open(os.path.join(tmp_dir, "mid_bridge_25d.png")).convert("RGB")
crop2d = im2d.crop((0, 0, 2688, 1512)).resize((1400, 560), Image.Resampling.LANCZOS)
crop25d = im25d.crop((0, 0, 2688, 1512)).resize((1400, 560), Image.Resampling.LANCZOS)

# Wait: preserve exact 16:9 aspect ratio (1400 x 788 is 280KB+, so use 26px horizontal mattes: 1348 x 758 panels inside 1400 x 1612?
# Even cleaner: crop scenic [110..1512] -> 2688 x 1402 -> resize 1:1 aspect to 1120 x 584 or full-width 1400 x 560 panoramic crop [260..1335]?)
# Let's check: [70..1490] is 2688 x 1420 -> aspect 1.893 -> 1400 x 740, or side-by-side / compact aspect-exact!
# Actually, let's keep 100% TRUE 1:1 ASPECT RATIO (ZERO stretching!) by cropping [180..1496] (2688 x 1316 -> 1400 x 685)
# Wait: why was s1 296 KB before? Only 16 KB over 280 KB! With 1400 x 615 (cropping [250..1430] or keeping [40..1480] with 2 side margins 1240 x 664 centered on 1400px slate!), ZERO pixels are stretched AND file size is ~215 KB << 280 KB!
panel2d = im2d.resize((1232, 693), Image.Resampling.LANCZOS)
panel25d = im25d.resize((1232, 693), Image.Resampling.LANCZOS)

s1 = Image.new("RGB", (1400, 1504), (20, 25, 27))
d1 = ImageDraw.Draw(s1)
d1.text((84, 12), "《影谷长卷 · 夜渡》同机位一键对照：原 2D 扁平贴图模式 (上) vs WebGL2 真 2.5D 独立游戏质感模式 (下)", font=f_title, fill=(236, 240, 238))
d1.rectangle([84, 44, 1316, 76], fill=(32, 39, 42))
d1.rectangle([84, 44, 90, 76], fill=(116, 126, 130))
d1.text((100, 50), "原 2D 扁平对照：单层静态背景 · 无前柱/近苇遮挡 · 无 3D 法线受光 · 无生宣透纸光 · 无 FBO 光学水镜", font=f_sub, fill=(216, 222, 224))
s1.paste(panel2d, (84, 78))

d1.rectangle([84, 782, 1316, 814], fill=(44, 28, 26))
d1.rectangle([84, 782, 90, 814], fill=(204, 58, 40))
d1.text((100, 788), "真 2.5D 画境开启：6+1 层景深 + 实时 3D 法线冷暖受光 + 冷压生宣透纸光 + FBO 水波折射双影 + Z6 虚化垂柳", font=f_sub, fill=(246, 238, 232))
s1.paste(panel25d, (84, 816))
s1.save(os.path.join(shots_dir, "pilot25d-1-before-after-2d-vs-25d.jpg"), format="JPEG", quality=78, optimize=True)

# -------------------------------------------------------------------------
# Shot 2: pilot25d-2-occlusion-and-normal-light.jpg (1400px wide: Left Occlusion Close-up | Right Normal Light Far vs Near)
# -------------------------------------------------------------------------
pav25 = Image.open(os.path.join(tmp_dir, "pavilion_occluded_25d.png")).convert("RGB")
pav20 = Image.open(os.path.join(tmp_dir, "pavilion_unoccluded_2d.png")).convert("RGB")
l_far = Image.open(os.path.join(tmp_dir, "normal_light_far.png")).convert("RGB")
l_near = Image.open(os.path.join(tmp_dir, "normal_light_near.png")).convert("RGB")

p25_crop = pav25.crop((340, 670, 960, 1110)).resize((680, 482), Image.Resampling.LANCZOS)
p20_crop = pav20.crop((340, 670, 960, 1110)).resize((680, 482), Image.Resampling.LANCZOS)
lf_crop = l_far.crop((1120, 600, 1900, 1154)).resize((680, 482), Image.Resampling.LANCZOS)
ln_crop = l_near.crop((1120, 600, 1900, 1154)).resize((680, 482), Image.Resampling.LANCZOS)

s2 = Image.new("RGB", (1400, 1040), (20, 25, 27))
d2 = ImageDraw.Draw(s2)
d2.text((16, 12), "真前景空间穿行遮挡（左：孤亭前柱与美人靠半遮旅人） & 实时 3D 点光源法线冷暖流转（右：拖动朱砂灯远/近）", font=f_title, fill=(236, 240, 238))
s2.paste(p25_crop, (12, 48))
s2.paste(p20_crop, (12, 544))
s2.paste(lf_crop, (708, 48))
s2.paste(ln_crop, (708, 544))
draw_tag(s2, (24, 60), "真 2.5D：走入孤亭被 Z5 前立柱与前栏杆真实半遮挡", accent=(196, 56, 40))
draw_tag(s2, (24, 556), "原 2D 对照：旅人浮贴在孤亭前柱与栏杆表面（贴纸感）", accent=(110, 120, 124))
draw_tag(s2, (720, 60), "挂灯悬远 (Lu=0.818)：残拱与旅人处蟹青冷夜背光区", accent=(82, 126, 142))
draw_tag(s2, (720, 556), "推灯逼近 (Lu=0.729)：残拱石纹与大氅衣缘流转朱砂暖光", accent=(214, 72, 42))
s2.save(os.path.join(shots_dir, "pilot25d-2-occlusion-and-normal-light.jpg"), format="JPEG", quality=78, optimize=True)

# -------------------------------------------------------------------------
# Shot 3: pilot25d-3-parallax-and-water-refraction.jpg (1400px wide, < 280 KB, uncropped 16:9 panels + clean headers!)
# -------------------------------------------------------------------------
east_start = Image.open(os.path.join(tmp_dir, "east_pass_start_cam576.png")).convert("RGB")
e_panel = east_start.resize((1232, 693), Image.Resampling.LANCZOS)
w_panel = im25d.resize((1232, 693), Image.Resampling.LANCZOS)

s3 = Image.new("RGB", (1400, 1504), (20, 25, 27))
d3 = ImageDraw.Draw(s3)
d3.text((84, 12), "6+1 层视差流动（576px 阻尼横移）+ 踏拱渡江离屏 FBO 光学水波折射双影 + 极简朱砂小印无框题跋 UI", font=f_title, fill=(236, 240, 238))
d3.rectangle([84, 44, 1316, 76], fill=(38, 30, 29))
d3.rectangle([84, 44, 90, 76], fill=(196, 56, 40))
d3.text((100, 50), "东麓起始机位 (cameraX=576)：右上/右下 Z6 虚化垂柳竹苇贴镜轻掠 · 提灯照亮东岸青石阶与近崖黑石", font=f_sub, fill=(242, 238, 234))
s3.paste(e_panel, (84, 78))

d3.rectangle([84, 782, 1316, 814], fill=(30, 38, 41))
d3.rectangle([84, 782, 90, 814], fill=(196, 56, 40))
d3.text((100, 788), "江心渡拱机位 (cameraX=96)：Z0/Z1 远山渔火错层慢流 · Z2 寒江 FBO 水波实时折射石拱与行人双影", font=f_sub, fill=(242, 238, 234))
s3.paste(w_panel, (84, 816))
s3.save(os.path.join(shots_dir, "pilot25d-3-parallax-and-water-refraction.jpg"), format="JPEG", quality=78, optimize=True)
`;
    execFileSync('python', ['-c', pyCompose, tmpDir, SHOTS_DIR], { stdio: 'inherit' });

    for (const sp of [shot1Path, shot2Path, shot3Path]) {
      const st = await fsp.stat(sp);
      const kb = st.size / 1024;
      console.log(`  [轻量对比图审计] ${path.basename(sp).padEnd(48)} ${kb.toFixed(1)} KB (< 280 KB)`);
      if (kb >= 280) {
        throw new Error(`Screenshot ${path.basename(sp)} exceeded 280 KB limit: ${kb.toFixed(1)} KB`);
      }
    }

    // =========================================================================
    // PART 3: Mobile Landscape Touch (`844 x 390`, `hasTouch: true`) & Portrait (`390 x 844`) E2E
    // =========================================================================
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 844,
      height: 390,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', {
      enabled: true,
      maxTouchPoints: 5,
    });
    await cdp.send('Page.reload', { ignoreCache: true });

    const mobDeadline = Date.now() + 18000;
    while (Date.now() < mobDeadline) {
      const r = await cdp.evalJS('Boolean(window.__PILOT_25D_READY)');
      if (r) break;
      await sleep(100);
    }

    async function dispatchTap(x, y) {
      const pt = { x: Math.round(x), y: Math.round(y), radiusX: 10, radiusY: 10, force: 1, id: 0 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
      await sleep(45);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    async function dispatchTouchDrag(x0, y0, x1, y1, steps = 14) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: Math.round(x0), y: Math.round(y0), radiusX: 12, radiusY: 12, force: 1, id: 0 }],
      });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const cx = x0 + (x1 - x0) * t;
        const cy = y0 + (y1 - y0) * t;
        await sleep(18);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: Math.round(cx), y: Math.round(cy), radiusX: 12, radiusY: 12, force: 1, id: 0 }],
        });
      }
      await sleep(25);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    // 3A. First touch tap on Bamboo Pole hook unlocks WebAudio & auto-walks down East stairs to hang lantern!
    const hookClient = await cdp.evalJS(`window.__pilot25d.worldToClient(0.818 * 1344, 0.470 * 756)`);
    await dispatchTap(hookClient.clientX, hookClient.clientY);
    await sleep(60);

    const mobAfterFirstTouch = await cdp.evalJS(`(() => {
      for (let i = 0; i < 950; i++) {
        const s = window.__pilot25d.advanceFrames(1);
        if (s.state.lanternHungOnPole && !s.isWalking) break;
      }
      // Settle spring-damped camera lead-room glide (1.0s) after hanging lantern
      return window.__pilot25d.advanceFrames(65);
    })()`);

    if (!mobAfterFirstTouch.state.lanternHungOnPole || mobAfterFirstTouch.audio.ctxState !== 'running') {
      throw new Error(`Mobile landscape first-touch audio unlock & auto-hang failed: ${JSON.stringify(mobAfterFirstTouch)}`);
    }

    // 3B. Touch-drag hanging Cinnabar Lantern (grabbing +14 CSS px off-center inside >= 62 CSS px touch halo,
    //     preserving grab offset smoothly!) forward by the exact sweet-spot delta!
    const dragPts = await cdp.evalJS(`({
      from: window.__pilot25d.worldToClient(0.818 * 1344, 0.470 * 756),
      to: window.__pilot25d.worldToClient(0.729 * 1344, 0.520 * 756),
    })`);
    const offX = 14;
    const offY = 8;
    await dispatchTouchDrag(
      dragPts.from.clientX + offX,
      dragPts.from.clientY + offY,
      dragPts.to.clientX + offX,
      dragPts.to.clientY + offY
    );

    const mobAfterDrag = await cdp.evalJS('window.__pilot25d.getState()');
    if (!mobAfterDrag.evaluation.ferry.bridgeConnected || mobAfterDrag.evaluation.ferry.magnification < 2.95) {
      throw new Error(`Mobile landscape touch-drag lantern magnification failed: ${JSON.stringify(mobAfterDrag.evaluation.ferry)}`);
    }

    // 3C. Touch-tap Isolated River Pavilion to cross river arch & enter occluded Pavilion interior!
    // Pan/walk onto mid-bridge first so Pavilion is well inside the 844x390 viewport, then tap Pavilion!
    await cdp.evalJS(`
      window.__pilot25d.walkToLandmark('midRiverArch');
      for (let i = 0; i < 450; i++) {
        if (!window.__pilot25d.advanceFrames(1).isWalking) break;
      }
      true;
    `);
    const pavClient = await cdp.evalJS(`window.__pilot25d.worldToClient(315, 455)`);
    await dispatchTap(pavClient.clientX, pavClient.clientY);

    const mobSolved = await cdp.evalJS(`(() => {
      for (let i = 0; i < 1600; i++) {
        const s = window.__pilot25d.advanceFrames(1);
        if (s.evaluation.isSolved && !s.isWalking) break;
      }
      return window.__pilot25d.advanceFrames(30);
    })()`);

    if (!mobSolved.evaluation.isSolved || mobSolved.airWalkViolationFrames !== 0) {
      throw new Error(`Mobile landscape E2E completion failed: ${JSON.stringify(mobSolved)}`);
    }

    // 3D. Mobile Portrait (`390 x 844`) Uncropped 16:9 Presentation & Dismissible Tip Check
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.evalJS(`window.dispatchEvent(new Event('resize')); true;`);
    await sleep(60);
    const portraitCheck = await cdp.evalJS(`(() => {
      const tip = document.getElementById('btn-portrait-tip');
      const visibleBefore = tip && window.getComputedStyle(tip).display !== 'none' && !tip.hidden;
      if (tip) tip.click();
      const hiddenAfter = Boolean(tip && tip.hidden);
      return {
        viewportRect: window.__pilot25d.getState().viewportRect,
        visibleBefore,
        hiddenAfter,
      };
    })()`);
    if (
      !portraitCheck.viewportRect.isPortrait ||
      Math.abs(portraitCheck.viewportRect.drawW - 390) > 1 ||
      !portraitCheck.visibleBefore ||
      !portraitCheck.hiddenAfter
    ) {
      throw new Error(`Mobile portrait layout/tip check failed: ${JSON.stringify(portraitCheck)}`);
    }

    // =========================================================================
    // PART 4: Final Strict Zero-Error & Zero-External-Request Audit
    // =========================================================================
    const externalHttp = cdp.networkRequests.filter((r) => /^https?:\/\//i.test(r.url));
    const subFileReqs = cdp.networkRequests.filter((r) => r.url.startsWith('file:') && r.url !== fileUrl);
    if (externalHttp.length > 0) {
      throw new Error(`Unexpected external HTTP requests: ${JSON.stringify(externalHttp)}`);
    }
    if (subFileReqs.length > 0) {
      throw new Error(`Unexpected sub-file requests on file://: ${JSON.stringify(subFileReqs)}`);
    }
    if (cdp.failedRequests.length > 0) {
      throw new Error(`Failed requests on file://: ${JSON.stringify(cdp.failedRequests)}`);
    }
    if (cdp.consoleErrors.length > 0 || cdp.pageExceptions.length > 0) {
      throw new Error(`Console/Page errors detected: ${JSON.stringify(cdp.consoleErrors)}`);
    }

    const summary = {
      fileUrl,
      bundleSizeKB: Number((bundleStat.size / 1024).toFixed(1)),
      webglVersion: pavState.webgl.webglVersion,
      shaderLogCount: pavState.webgl.shaderLogs.length,
      avgFrameMs: pavState.webgl.avgFrameMs,
      sceneFboSize: pavState.webgl.sceneFboSize,
      reflFboSize: pavState.webgl.reflFboSize,
      decodedWavs: audioDecoded.decodedFoleyCount,
      parallaxDeltas,
      eastStairsPeakOcclusionPct: Number((eastRockOcclusion.peakEastOcc * 100).toFixed(1)),
      pavilionInteriorOcclusionPct: Number((pavState.occlusion.occlusionRatio * 100).toFixed(1)),
      pavilion25dVs2dPatchLumDelta: Number(
        Math.abs(pavilionAudit.pav25dPatch.meanLum - pav2dPatch.meanLum).toFixed(2)
      ),
      normalLightArchDeltaR: Number(deltaArchRed.toFixed(2)),
      normalLightArchDeltaLum: Number(deltaArchLum.toFixed(2)),
      normalLightTravelerDeltaR: Number(deltaTravelerRed.toFixed(2)),
      waterRefractionTravelerLumDelta: Number(waterTravelerReflDelta.toFixed(2)),
      airWalkViolationFrames: pavState.airWalkViolationFrames,
      consoleErrors: cdp.consoleErrors.length,
      mobileLandscapeSolved: mobSolved.evaluation.isSolved,
      mobilePortraitUncropped: portraitCheck.viewportRect.isPortrait,
    };

    console.log('\n=== 《影谷长卷 · 夜渡寒江孤亭》 WebGL2 真 2.5D 样板间 · 真 file:/// 实机量化验收通过 ===');
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    if (cdp) cdp.close();
    proc.kill();
    await sleep(250);
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runPilot25DVerification().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
