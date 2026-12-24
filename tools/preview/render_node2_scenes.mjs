#!/usr/bin/env node
/**
 * Offline Bundler & Headless Chrome `file:///` WebGL2 Renderer for 《影谷长卷》 Node 2 Previews:
 *   1. shots/node2-scene-autumn-preview.jpg  (1400px wide, < 260 KB) — Early Autumn《寒江独钓》+ 3D Rigged Traveler
 *   2. shots/node2-scene-winter-preview.jpg  (1400px wide, < 260 KB) — Winter Night《雪景寒林》FPV + Held Palace Lantern
 *
 * Strictly NEVER touches port 8010 and makes ZERO external network requests!
 * Uses official `vendor/three.module.min.js` (r170) + `tools/preview/GLTFLoader.mjs`.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const requireCjs = createRequire(import.meta.url);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const OPT_DIR = path.join(ROOT_DIR, 'assets', 'models', 'opt');
const SHOTS_DIR = path.join(ROOT_DIR, 'shots');
const TMP_HTML = path.join(os.tmpdir(), 'shadow_valley_node2_preview.html');
const METRICS_JSON = path.join(os.tmpdir(), 'shadow_valley_node2_scene_metrics.json');

function tryLoadEsbuild() {
  try { return requireCjs('esbuild'); } catch {}
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const npxDirs = [
    path.join(localAppData, 'npm-cache', '_npx'),
    path.join(os.homedir(), '.npm', '_npx'),
  ];
  for (const baseDir of npxDirs) {
    if (!fs.existsSync(baseDir)) continue;
    for (const hashDir of fs.readdirSync(baseDir)) {
      const candidate = path.join(baseDir, hashDir, 'node_modules', 'esbuild');
      if (fs.existsSync(path.join(candidate, 'package.json'))) {
        try { return requireCjs(candidate); } catch {}
      }
    }
  }
  throw new Error('Could not locate esbuild in local node_modules or npm-cache/_npx');
}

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
  const cands = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of cands) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Microsoft Edge executable');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJson(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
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
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function buildOfflineHtml() {
  const esbuild = tryLoadEsbuild();
  const res = await esbuild.build({
    entryPoints: [path.join(SCRIPT_DIR, 'previewEntry.mjs')],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
  });
  const jsBundle = res.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');

  const glbKeys = [
    'cliff_rock',
    'wupeng_boat',
    'palace_lantern',
    'pavilion',
    'water_pavilion_window',
    'pine_winter',
    'bonfire_brazier',
    'traveler_rigged',
  ];
  const glbMap = {};
  for (const k of glbKeys) {
    const p = path.join(OPT_DIR, `${k}.glb`);
    glbMap[k] = fs.readFileSync(p).toString('base64');
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>Shadow Valley Node 2 Real-Engine Preview</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #111; }
  #viewport { display: block; width: 100vw; height: 100vh; }
</style>
</head>
<body>
<canvas id="viewport"></canvas>
<script>window.__OPT_GLBS__ = ${JSON.stringify(glbMap)};</script>
<script>${jsBundle}</script>
</body>
</html>`;

  fs.writeFileSync(TMP_HTML, html, 'utf8');
  console.log(`[PreviewBundle] Wrote offline file:/// preview bundle (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB) to ${TMP_HTML}`);
}

function savePngBytesAsJpeg(pngB64, outJpgPath, targetW = 1400, maxKB = 256) {
  const tmpPng = path.join(os.tmpdir(), `sv_node2_cap_${Date.now()}.png`);
  fs.writeFileSync(tmpPng, Buffer.from(pngB64, 'base64'));
  try {
    const py = `
import os, sys
from PIL import Image
src, dst, tw, max_kb = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(src).convert("RGB")
w, h = im.size
if w != tw:
    th = int(round(h * (tw / float(w))))
    im = im.resize((tw, th), Image.Resampling.LANCZOS)
q = 82
im.save(dst, format="JPEG", quality=q, optimize=True, subsampling=1)
while os.path.getsize(dst) > max_kb * 1024 and q > 66:
    q -= 3
    im.save(dst, format="JPEG", quality=q, optimize=True, subsampling=1)
print(f"{im.size[0]}x{im.size[1]} q={q} {os.path.getsize(dst)/1024:.1f}KB")
`;
    const out = execFileSync('python', ['-c', py, tmpPng, outJpgPath, String(targetW), String(maxKB)], { encoding: 'utf8' }).trim();
    return out;
  } finally {
    try { fs.unlinkSync(tmpPng); } catch {}
  }
}

async function captureScene(cdpPort, sceneMode, outJpgPath) {
  const url = `${pathToFileURL(TMP_HTML).href}?scene=${sceneMode}`;
  const targetResp = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
  const target = await targetResp.json();
  const cdp = new CDPSession(target.webSocketDebuggerUrl);
  await cdp.connect();

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 788,
      deviceScaleFactor: 2,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url });

    // Poll window.__PREVIEW_READY__ (up to 30s)
    const deadline = Date.now() + 30000;
    let ready = null;
    while (Date.now() < deadline) {
      const ev = await cdp.send('Runtime.evaluate', {
        expression: 'window.__PREVIEW_READY__ || null',
        returnByValue: true,
      });
      if (ev?.result?.value) {
        ready = ev.result.value;
        break;
      }
      await sleep(150);
    }
    if (!ready) throw new Error(`Timed out waiting for ${sceneMode} scene ready`);
    if (!ready.ok) throw new Error(`${sceneMode} scene failed: ${JSON.stringify(ready)}`);

    await sleep(120);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    const imgSummary = savePngBytesAsJpeg(shot.data, outJpgPath, 1400, 255);

    console.log(
      `[SceneCapture] ${sceneMode}: ${imgSummary} | Three r${ready.threeRevision} WebGL2=${ready.isWebGL2} ` +
      `glErr=${ready.glError} | load=${ready.loadMs}ms | frame=${ready.avgFrameMs}ms/f | ` +
      `calls=${ready.rendererInfo.calls} tris=${ready.rendererInfo.triangles} | consoleErr=${cdp.consoleErrors.length}`
    );

    if (cdp.consoleErrors.length > 0 || cdp.pageExceptions.length > 0) {
      throw new Error(`Console/page errors in ${sceneMode}: ${JSON.stringify(cdp.consoleErrors)}`);
    }

    return {
      ...ready,
      outputFile: path.relative(ROOT_DIR, outJpgPath).replace(/\\/g, '/'),
      imageSummary: imgSummary,
      consoleErrors: cdp.consoleErrors.length,
      pageExceptions: cdp.pageExceptions.length,
    };
  } finally {
    cdp.close();
    try { await fetch(`http://127.0.0.1:${cdpPort}/json/close/${target.id}`); } catch {}
  }
}

async function main() {
  await buildOfflineHtml();
  const browserExe = findBrowserExecutable();
  const cdpPort = await getFreePortNever8010();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv_node2_chrome_'));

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
    const autumn = await captureScene(cdpPort, 'autumn', path.join(SHOTS_DIR, 'node2-scene-autumn-preview.jpg'));
    const winter = await captureScene(cdpPort, 'winter', path.join(SHOTS_DIR, 'node2-scene-winter-preview.jpg'));

    const report = { autumn, winter };
    fs.writeFileSync(METRICS_JSON, JSON.stringify(report, null, 2), 'utf8');
    console.log(`[Done] Saved scene metrics to ${METRICS_JSON}`);
  } finally {
    try { proc.kill(); } catch {}
    await sleep(300);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    try { fs.unlinkSync(TMP_HTML); } catch {}
  }
}

main().catch((err) => {
  console.error('[RENDER_SCENES_FAILED]', err);
  process.exit(1);
});
