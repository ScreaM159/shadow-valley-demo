#!/usr/bin/env node
// True `file://` Protocol Zero-Server E2E Verifier & 2x HiDPI `shots/v9-*.png` Capturer (`tools/verify-file-proto.mjs`)
// Launches stock headless Chrome/Edge with ZERO HTTP server and default browser security (no --disable-web-security,
// no --allow-file-access-from-files), directly visiting:
//   file:///C:/Users/Administrator/Documents/shadow-valley/%E5%BD%B1%E8%B0%B7%E9%95%BF%E5%8D%B7.html
// Exports:
//   - `shots/v9-opening-handpainted.png`
//   - `shots/v9-seams-and-pure-pine.png`
//   - `shots/v9-ch2-ferry-small-shadow.png`
//   - `shots/v9-ch2-ferry-magnified-bridge.png`
// Strictly never touches port 8010.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GRAPH_LANDMARKS, Y_GRAPH } from '../src/logic/scroll2d.mjs';
import { REQUIRED_FOLEY_WAV_FILES } from '../src/client/classicalAudio.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SINGLE_HTML_PATH = path.join(ROOT_DIR, '影谷长卷.html');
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

async function waitForJsonEndpoint(url, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return await resp.json();
    } catch {
      // retry
    }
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

export async function runFileProtoVerification() {
  if (!fs.existsSync(SINGLE_HTML_PATH)) {
    throw new Error(`Missing single HTML bundle: ${SINGLE_HTML_PATH}`);
  }
  await fsp.mkdir(SHOTS_DIR, { recursive: true });

  const fileUrl = pathToFileURL(SINGLE_HTML_PATH).href;
  const stat = await fsp.stat(SINGLE_HTML_PATH);
  console.log(`Target file:// URL (ZERO HTTP server, port 8010 untouched): ${fileUrl}`);
  console.log(`Bundle size: ${(stat.size / 1024).toFixed(1)} KB (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);

  const debugPort = await getFreePortNever8010();
  const userDataDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'shadow-valley-v9-file-proto-'));
  const browserExe = findBrowserExecutable();

  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1344,756',
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  const tempPaths = [];
  try {
    const targets = await waitForJsonEndpoint(`http://127.0.0.1:${debugPort}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    cdp = new CDPSession(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    // First verify that EVEN on a 1x display (`deviceScaleFactor: 1`), `renderDpr >= 2` (`>= 2688x1512` physical pixels)!
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1344,
      height: 756,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: fileUrl });

    const deadline = Date.now() + 18000;
    while (Date.now() < deadline) {
      const ready = await cdp.evalJS('Boolean(window.__SHADOW_VALLEY_READY)');
      if (ready) break;
      await sleep(100);
    }
    const isReady = await cdp.evalJS('Boolean(window.__SHADOW_VALLEY_READY)');
    if (!isReady) {
      throw new Error(
        `Timed out waiting for __SHADOW_VALLEY_READY on file://. Console errors: ${JSON.stringify(cdp.consoleErrors)}`
      );
    }

    const envCheck = await cdp.evalJS(`(() => {
      const mainCanvas = document.querySelector('#canvas-container canvas');
      const sample = mainCanvas.getContext('2d').getImageData(0, 0, 16, 16);
      const jumpTabs = [...document.querySelectorAll('.ink-jump-btn')].map((b) => b.textContent.trim());
      const skipVisibleOnBoot = !document.getElementById('btn-skip-opening')?.hidden;
      const st = window.__shadowValley.getState();
      const sfxKeys = Object.keys(window.__INLINE_SFX__ || {});
      return {
        protocol: window.location.protocol,
        href: window.location.href,
        origin: window.location.origin,
        inlineAssetKeys: Object.keys(window.__INLINE_ASSETS__ || {}),
        inlineSfxCount: sfxKeys.length,
        hasWaterDrop: sfxKeys.some((k) => k.toLowerCase().includes('water' + '_drop')),
        canvasSize: [mainCanvas.width, mainCanvas.height],
        renderDpr: st.renderDpr,
        sampleByteLength: sample.data.length,
        jumpTabs,
        skipVisibleOnBoot,
        openingActiveOnBoot: st.opening.active,
        startsEmptyHanded: st.state.hasLantern === false,
      };
    })()`);

    if (envCheck.protocol !== 'file:') {
      throw new Error(`Expected protocol "file:", got "${envCheck.protocol}"`);
    }
    if (envCheck.canvasSize[0] < 2688 || envCheck.canvasSize[1] < 1512 || envCheck.renderDpr < 2) {
      throw new Error(`Expected >= 2x DPR (2688x1512) even on 1x screen, got ${JSON.stringify(envCheck.canvasSize)} (dpr=${envCheck.renderDpr})`);
    }
    if (envCheck.inlineAssetKeys.length !== 14) {
      throw new Error(`Expected 14 inline HD paintings, got ${envCheck.inlineAssetKeys.length}: ${JSON.stringify(envCheck.inlineAssetKeys)}`);
    }
    if (envCheck.inlineSfxCount !== REQUIRED_FOLEY_WAV_FILES.length || envCheck.hasWaterDrop) {
      throw new Error(`Unexpected inline SFX table: count=${envCheck.inlineSfxCount}, hasWaterDrop=${envCheck.hasWaterDrop}`);
    }
    if (envCheck.jumpTabs.join('|') !== '开篇|序·落笔|一·入山|二·绝壁|三·夜渡|重展|古琴:奏') {
      throw new Error(`Unexpected top-right colophon bar tabs: ${JSON.stringify(envCheck.jumpTabs)}`);
    }
    if (!envCheck.openingActiveOnBoot || !envCheck.skipVisibleOnBoot || !envCheck.startsEmptyHanded) {
      throw new Error(`Initial v9 opening/empty-handed boot state invalid: ${JSON.stringify(envCheck)}`);
    }

    // Switch viewport to `deviceScaleFactor: 2` (`2688 x 1512` native Retina PNG screenshots!)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1344,
      height: 756,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await cdp.evalJS(`window.dispatchEvent(new Event('resize')); window.__shadowValley.setParallaxEnabled(false); true;`);
    await sleep(80);

    async function captureShot(outFilePath, { minCinnabarPx = 0 } = {}) {
      await sleep(60);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      await fsp.writeFile(outFilePath, Buffer.from(data, 'base64'));

      const audit = await cdp.evalJS(`(async () => {
        const img = new Image();
        img.src = 'data:image/png;base64,${data}';
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        let lumSum = 0;
        let cinnabarCount = 0;
        let neonCyanGreenMagentaCount = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], g = px[i + 1], b = px[i + 2];
          lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (sat > 34) {
            if (r > g + 10 && r > b + 18) {
              cinnabarCount++;
            } else if (g > r + 28 || b > r + 35) {
              neonCyanGreenMagentaCount++;
            }
          }
        }
        return {
          width: c.width,
          height: c.height,
          meanLum: lumSum / (c.width * c.height),
          cinnabarCount,
          neonCyanGreenMagentaCount,
        };
      })()`);

      if (audit.width !== 2688 || audit.height !== 1512) {
        throw new Error(`Expected 2688x1512 Retina screenshot for ${path.basename(outFilePath)}, got ${audit.width}x${audit.height}`);
      }
      if (audit.neonCyanGreenMagentaCount > 0) {
        throw new Error(`Stray non-ink neon pixels in ${path.basename(outFilePath)}: ${audit.neonCyanGreenMagentaCount}`);
      }
      if (audit.cinnabarCount < minCinnabarPx) {
        throw new Error(`Expected >= ${minCinnabarPx} cinnabar pixels in ${path.basename(outFilePath)}, got ${audit.cinnabarCount}`);
      }
      console.log(
        `  [高清截图审计] ${path.basename(outFilePath).padEnd(36)} ${audit.width}x${audit.height}, meanLum=${audit.meanLum.toFixed(1)}, cinnabarPx=${audit.cinnabarCount}`
      );
      return audit;
    }

    // =========================================================================
    // Required Shot 2: `shots/v9-opening-handpainted.png`
    // Seek Pure Hand-Painted Opening Frame 3 (`t = 10.35s`): `opening_3_lantern.jpg` full-bleed hand-painted scroll,
    // glowing Cinnabar Lantern in the cliff pavilion, razor-sharp 2x DPR KaiTi poem + `影 谷 长 卷` title & seal,
    // and ZERO geometric fake brush / inkstone / gray capsules!
    // =========================================================================
    await cdp.evalJS('window.__shadowValley.seekOpening(10.35); true;');
    await captureShot(path.join(SHOTS_DIR, 'v9-opening-handpainted.png'), { minCinnabarPx: 300 });

    // Advance past 13.0s to verify seamless ink-wash dissolve into Act 1 (`hasLantern === false`)
    await cdp.evalJS('window.__shadowValley.advanceFrames(180); true;');
    const afterHandoff = await cdp.evalJS('window.__shadowValley.getState()');
    if (afterHandoff.opening.active || afterHandoff.evaluation.activeAct !== 1 || afterHandoff.state.hasLantern) {
      throw new Error(`Opening -> Act 1 seamless handoff failed: ${JSON.stringify(afterHandoff)}`);
    }

    // Unlock WebAudio & verify all 23 inline CC0 WAV buffers decode cleanly via `decodeAudioData`
    await cdp.evalJS(`(() => {
      document.getElementById('btn-guqin-toggle').click();
      document.getElementById('btn-guqin-toggle').click();
      return true;
    })()`);
    const wavDeadline = Date.now() + 4500;
    while (Date.now() < wavDeadline) {
      const cnt = await cdp.evalJS('window.__shadowValley.getState().audio.decodedFoleyCount');
      if (cnt === REQUIRED_FOLEY_WAV_FILES.length) break;
      await sleep(80);
    }
    const decodedWavs = await cdp.evalJS('window.__shadowValley.getState().audio.decodedFoleyCount');
    if (decodedWavs !== REQUIRED_FOLEY_WAV_FILES.length) {
      throw new Error(`Expected ${REQUIRED_FOLEY_WAV_FILES.length} decoded WAVs in main game, got ${decodedWavs}`);
    }

    // =========================================================================
    // Capture 4 Full-Resolution Panels for Required Shot 3: `shots/v9-seams-and-pure-pine.png`
    //  - Panel A: Seam 1->2 (`worldX = 4032`, `cameraX = 3360`) seamless mountain steps
    //  - Panel B: Seam 2->3 (`worldX = 2688`, `cameraX = 2016`) seamless mountain pass stairs
    //  - Panel C: Seam 3->4 (`worldX = 1344`, `cameraX = 672`) seamless West Pass -> Chapter 2 East Bank stairs
    //  - Panel D: Act 3 (`cameraX = 1344`) pure wet-ink welcoming pine (0 wooden trestle) + true curved pine shadow!
    // =========================================================================
    const tmpSeam12 = path.join(os.tmpdir(), `sv-v9-seam12-${Date.now()}.png`);
    const tmpSeam23 = path.join(os.tmpdir(), `sv-v9-seam23-${Date.now()}.png`);
    const tmpSeam34 = path.join(os.tmpdir(), `sv-v9-seam34-${Date.now()}.png`);
    const tmpAct3Pine = path.join(os.tmpdir(), `sv-v9-act3pine-${Date.now()}.png`);
    tempPaths.push(tmpSeam12, tmpSeam23, tmpSeam34, tmpAct3Pine);

    // Walk across Seam 1->2 (`worldX ≈ 4032`)
    await cdp.evalJS(`
      window.__shadowValley.walkTo('spine', ${GRAPH_LANDMARKS.act2EastRavine.s});
      for (let i = 0; i < 1800; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (s.evaluation.traveler.x <= 4046 && s.evaluation.traveler.x >= 4016) break;
      }
      window.__shadowValley.setCameraOverride(3360);
    `);
    await captureShot(tmpSeam12, { minCinnabarPx: 40 });
    await cdp.evalJS('window.__shadowValley.setCameraOverride(null); true;');

    // Finish walking to Act 2 East Ravine, magnetically snap Act 2 Sun (`50.5° -> 55.0°`), and cross Seam 2->3 (`worldX ≈ 2688`)
    await cdp.evalJS(`
      for (let i = 0; i < 1800; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.setAct2SunInstant(50.5, { magneticRelease: true });
      window.__shadowValley.walkTo('spine', ${GRAPH_LANDMARKS.act3EastEntry.s});
      for (let i = 0; i < 2200; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (s.evaluation.traveler.x <= 2704 && s.evaluation.traveler.x >= 2672) break;
      }
      window.__shadowValley.setCameraOverride(2016);
    `);
    await captureShot(tmpSeam23, { minCinnabarPx: 40 });
    await cdp.evalJS('window.__shadowValley.setCameraOverride(null); true;');

    // Finish arriving at Act 3 East Cliff, magnetically snap Act 3 Sun to Stage 1 (`48.2° -> 53.0°`),
    // and step onto the curved welcoming-pine shadow toward Left Low Pavilion!
    await cdp.evalJS(`
      for (let i = 0; i < 1200; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.advanceFrames(25);
      window.__shadowValley.setAct3SunInstant(48.2, { magneticRelease: true });
      window.__shadowValley.walkTo('lower', ${GRAPH_LANDMARKS.lowerPavilion.s});
      for (let i = 0; i < 900; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (s.evaluation.traveler.act === 3 && s.evaluation.traveler.u <= 0.675 && s.evaluation.traveler.u >= 0.625) break;
      }
    `);
    const stStage1 = await cdp.evalJS('window.__shadowValley.getState()');
    if (stStage1.state.act3SunAngleDeg !== 53.0 || !stStage1.evaluation.act3.stage1Connected) {
      throw new Error(`Act 3 Stage 1 true pine shadow state invalid: ${JSON.stringify(stStage1)}`);
    }
    // Verify mid-bridge Sun Orb safety lock on Act 3 cliff bridge!
    const midCliffSunAttempt = await cdp.evalJS('window.__shadowValley.setAct3SunInstant(33.0)');
    if (midCliffSunAttempt.ok !== false) {
      throw new Error('Expected bridgeSafetyLock to reject moving Act 3 Sun while traveler is mid-cliff!');
    }
    await captureShot(tmpAct3Pine, { minCinnabarPx: 120 });

    // Enter Left Low Pavilion (`hasLantern: false -> true`), step out to `P_low`, dial Stage 2 (`37.6° -> 33.0°`),
    // climb to Half-Mountain High Pavilion `G(0.462, 0.392)` (`ch1GoalSealed: true`), and descend Seam 3->4 (`worldX ≈ 1344`)!
    await cdp.evalJS(`
      for (let i = 0; i < 1200; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.advanceFrames(15);
      window.__shadowValley.walkTo('spine', 0);
      for (let i = 0; i < 800; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.setAct3SunInstant(37.6, { magneticRelease: true });
      window.__shadowValley.walkTo('upper', ${Y_GRAPH.upper.lengthPx});
      for (let i = 0; i < 1800; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.advanceFrames(20);
      window.__shadowValley.walkTo('lower', ${GRAPH_LANDMARKS.act4PoleStand.s});
      for (let i = 0; i < 4800; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (s.evaluation.traveler.x <= 1398 && s.evaluation.traveler.x >= 1345) break;
      }
      window.__shadowValley.setCameraOverride(672);
    `);
    const stSeam34 = await cdp.evalJS('window.__shadowValley.getState()');
    if (!stSeam34.state.ch1GoalSealed || !stSeam34.state.hasLantern) {
      throw new Error(`Expected ch1GoalSealed=true & hasLantern=true while descending Seam 3->4: ${JSON.stringify(stSeam34)}`);
    }
    await captureShot(tmpSeam34, { minCinnabarPx: 40 });
    await cdp.evalJS('window.__shadowValley.setCameraOverride(null); true;');

    // Compose Required Shot 3: `shots/v9-seams-and-pure-pine.png` (`2688 x 1512` crisp labeled 2x2 Retina proof sheet!)
    const outSeamsAndPine = path.join(SHOTS_DIR, 'v9-seams-and-pure-pine.png');
    const pyStitch = [
      'import sys',
      'from PIL import Image, ImageDraw',
      'imgs = [Image.open(p).convert("RGB").resize((1344, 756), Image.Resampling.LANCZOS) for p in sys.argv[1:5]]',
      'out = Image.new("RGB", (2688, 1512), (243, 240, 229))',
      'out.paste(imgs[0], (0, 0))',
      'out.paste(imgs[1], (1344, 0))',
      'out.paste(imgs[2], (0, 756))',
      'out.paste(imgs[3], (1344, 756))',
      'draw = ImageDraw.Draw(out)',
      'draw.line([(1344, 0), (1344, 1512)], fill=(96, 90, 80), width=2)',
      'draw.line([(0, 756), (2688, 756)], fill=(96, 90, 80), width=2)',
      'out.save(sys.argv[5], format="PNG", optimize=True)',
    ].join('; ');
    execFileSync(
      'python',
      ['-c', pyStitch, tmpSeam12, tmpSeam23, tmpSeam34, tmpAct3Pine, outSeamsAndPine],
      { stdio: 'inherit' }
    );
    console.log(`  [拼图合成审计] v9-seams-and-pure-pine.png           2688x1512 (1->2, 2->3, 3->4 三道无缝接边 + 纯湿墨奇松真弯曲松影)`);

    // =========================================================================
    // Required Shot 4: `shots/v9-ch2-ferry-small-shadow.png`
    // Finish descending onto Chapter 2 East Bank Bamboo Pole `(0.755, 0.654)`, hang the Cinnabar Palace Lantern
    // at far position `(0.774, 0.472)` (`magnification ≈ 1.25x`, short shadow on river mist unable to reach West Bank),
    // and step onto East Bank pier `(u ≈ 0.675)` empty-handed facing the misty cold river!
    // =========================================================================
    await cdp.evalJS(`
      for (let i = 0; i < 1800; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.advanceFrames(35);
      window.__shadowValley.hangLanternInstant();
      window.__shadowValley.walkTo('lower', ${GRAPH_LANDMARKS.act4PoleStand.s + 58});
      for (let i = 0; i < 800; i++) {
        if (!window.__shadowValley.advanceFrames(1).isWalking) break;
      }
      window.__shadowValley.advanceFrames(45);
    `);
    const stFerrySmall = await cdp.evalJS('window.__shadowValley.getState()');
    if (
      !stFerrySmall.state.lanternHungOnPole ||
      stFerrySmall.evaluation.traveler.hasLantern !== false ||
      stFerrySmall.evaluation.act4.bridgeConnected !== false ||
      stFerrySmall.evaluation.act4.magnification >= 1.4
    ) {
      throw new Error(`Chapter 2 far-lantern small-shadow state invalid: ${JSON.stringify(stFerrySmall)}`);
    }
    await captureShot(path.join(SHOTS_DIR, 'v9-ch2-ferry-small-shadow.png'), { minCinnabarPx: 140 });

    // =========================================================================
    // Required Shot 5: `shots/v9-ch2-ferry-magnified-bridge.png`
    // Push the bamboo-pole Cinnabar Palace Lantern forward along the arched track to the upper-right sweet spot
    // `(0.6785, 0.522)` (`magnification ≈ 3.05x`, magnifying the small East-Bank ruined arch & willow into a grand
    // cross-river stone-arch & willow shadow bridge!), and walk empty-handed out onto the middle of the magnified
    // river shadow bridge (`u ≈ 0.46..0.50`) toward the Isolated River Pavilion!
    // =========================================================================
    await cdp.evalJS(`
      window.__shadowValley.setPoleLanternInstant(0.737, 0.516, { magneticRelease: true });
      window.__shadowValley.walkTo('lower', ${Y_GRAPH.lower.lengthPx});
      for (let i = 0; i < 1200; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (
          s.evaluation.traveler.act === 4 &&
          s.evaluation.traveler.u <= 0.495 &&
          s.evaluation.traveler.u >= 0.455 &&
          s.evaluation.traveler.onAct4RiverBridge
        ) break;
      }
    `);
    const stFerryMidBridge = await cdp.evalJS('window.__shadowValley.getState()');
    if (
      !stFerryMidBridge.evaluation.act4.bridgeConnected ||
      stFerryMidBridge.evaluation.act4.magnification < 2.95 ||
      !stFerryMidBridge.evaluation.traveler.onAct4RiverBridge ||
      stFerryMidBridge.evaluation.traveler.hasLantern !== false ||
      stFerryMidBridge.evaluation.traveler.surface !== 'shadow'
    ) {
      throw new Error(`Chapter 2 magnified mid-river bridge state invalid: ${JSON.stringify(stFerryMidBridge)}`);
    }

    // Verify `bridgeSafetyLock` strictly locks the bamboo-pole lantern while traveler walks across the river bridge!
    const midRiverPoleAttempt = await cdp.evalJS('window.__shadowValley.setPoleLanternInstant(0.818, 0.470)');
    if (midRiverPoleAttempt.ok !== false) {
      throw new Error('Expected bridgeSafetyLock to reject moving bamboo-pole lantern while traveler is mid-river!');
    }
    await captureShot(path.join(SHOTS_DIR, 'v9-ch2-ferry-magnified-bridge.png'), { minCinnabarPx: 140 });

    // =========================================================================
    // Finish crossing into the Isolated River Pavilion `(0.235, 0.635)` to stamp Chapter 2's `[灯]` seal!
    // =========================================================================
    await cdp.evalJS(`
      for (let i = 0; i < 1800; i++) {
        const s = window.__shadowValley.advanceFrames(1);
        if (s.evaluation.isSolved && !s.isWalking) break;
      }
      window.__shadowValley.advanceFrames(110);
    `);
    const finalState = await cdp.evalJS('window.__shadowValley.getState()');
    if (
      !finalState.evaluation.isSolved ||
      !finalState.state.ch1GoalSealed ||
      !finalState.state.ch2GoalSealed ||
      !finalState.state.goalSealed ||
      finalState.narratives.endingCardAlpha < 0.96 ||
      finalState.walker.airWalkViolationFrames !== 0 ||
      finalState.walker.leanAngle !== 0
    ) {
      throw new Error(`v9 4-Act E2E completion check failed: ${JSON.stringify(finalState)}`);
    }

    // Verify direct `三·夜渡` jump tab (`#btn-act-4`) auto-grants `hasLantern = true` on East Bank start!
    await cdp.evalJS(`document.getElementById('btn-act-4').click(); window.__shadowValley.advanceFrames(60); true;`);
    const jumpCh2Check = await cdp.evalJS('window.__shadowValley.getState()');
    if (
      jumpCh2Check.evaluation.activeAct !== 4 ||
      jumpCh2Check.state.hasLantern !== true ||
      jumpCh2Check.state.lanternHungOnPole !== false
    ) {
      throw new Error(`Clicking 三·夜渡 jump tab failed to auto-grant hasLantern=true at East Bank: ${JSON.stringify(jumpCh2Check)}`);
    }

    // Strict Network & Console Error Audit under `file://`
    const externalHttpReqs = cdp.networkRequests.filter((r) => /^https?:\/\//i.test(r.url));
    const subFileReqs = cdp.networkRequests.filter((r) => r.url.startsWith('file:') && r.url !== fileUrl);
    const securityErrors = cdp.consoleErrors.filter((e) => /securityerror|tainted|cross-origin|cors/i.test(e));

    if (externalHttpReqs.length > 0) {
      throw new Error(`Unexpected external HTTP(S) requests on file://: ${JSON.stringify(externalHttpReqs)}`);
    }
    if (subFileReqs.length > 0) {
      throw new Error(`Unexpected external local file:// sub-resource requests: ${JSON.stringify(subFileReqs)}`);
    }
    if (cdp.failedRequests.length > 0) {
      throw new Error(`Failed network requests on file://: ${JSON.stringify(cdp.failedRequests)}`);
    }
    if (securityErrors.length > 0) {
      throw new Error(`SecurityError / tainted canvas detected on file://: ${JSON.stringify(securityErrors)}`);
    }
    if (cdp.consoleErrors.length > 0) {
      throw new Error(`Console errors detected on file://: ${JSON.stringify(cdp.consoleErrors)}`);
    }

    console.log('\n=== 《影谷长卷 v9》 四幕高清离线长卷 · 真 file:// 无头浏览器零服务器实机验证报告 ===');
    console.log(`  1. 访问协议与地址 : ${envCheck.href} (protocol=${envCheck.protocol}, 体积=${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
    console.log(`  2. HiDPI 物理像素 : ${envCheck.canvasSize[0]} x ${envCheck.canvasSize[1]} (renderDpr=${envCheck.renderDpr}x, 0 SecurityError)`);
    console.log(`  3. 内联美术与拟音 : ${envCheck.inlineAssetKeys.length} 幅高清手绘画卷 (WebP q=94) + ${decodedWavs} 个 CC0 实录 WAV (0 water_drop)`);
    console.log(`  4. 控制台与网络   : consoleErrors=0, SecurityError=0, 外部请求=0, 子file请求=0`);
    console.log(
      `  5. 四幕通关实测   : 手绘开篇13s叠化=通过 | 第一章平行真松影+取灯登顶=通过 | 第二章挂灯远影(${stFerrySmall.evaluation.act4.magnification.toFixed(2)}x)->推近放大巨影(${stFerryMidBridge.evaluation.act4.magnification.toFixed(2)}x)->渡江孤亭落印 isSolved=${finalState.evaluation.isSolved} | 踏空帧数=${finalState.walker.airWalkViolationFrames}`
    );
  } finally {
    if (cdp) cdp.close();
    proc.kill();
    await sleep(250);
    for (const p of tempPaths) {
      await fsp.rm(p, { force: true }).catch(() => {});
    }
    await fsp.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runFileProtoVerification().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
