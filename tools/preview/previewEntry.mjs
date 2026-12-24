/**
 * Offline Browser Entry Point for 《影谷长卷》 Node 2 Real-Engine Three.js r170 Scene Previews.
 * Loads all optimized `.glb` assets via `GLTFLoader.parseAsync()`, builds either `autumn` or `winter`
 * real-engine scene, measures 20-frame render timing, checks WebGL2 & `gl.getError() === 0`,
 * and publishes diagnostics on `window.__PREVIEW_READY__`.
 */

import * as THREE from '../../vendor/three.module.min.js';
import { GLTFLoader } from './GLTFLoader.mjs';
import { buildAutumnPreview } from './autumnScene.mjs';
import { buildWinterPreview } from './winterScene.mjs';

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function boot() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('scene') === 'winter' ? 'winter' : 'autumn';

  const width = window.innerWidth || 1400;
  const height = window.innerHeight || 788;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const canvas = document.getElementById('viewport');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = mode === 'autumn' ? 1.08 : 1.16;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const gl = renderer.getContext();
  const isWebGL2 = renderer.capabilities.isWebGL2;

  const loader = new GLTFLoader();
  const rawMap = window.__OPT_GLBS__ || {};
  const needed =
    mode === 'autumn'
      ? ['cliff_rock', 'wupeng_boat', 'palace_lantern', 'pavilion', 'water_pavilion_window', 'traveler_rigged']
      : ['cliff_rock', 'pine_winter', 'bonfire_brazier', 'palace_lantern'];

  const tLoadStart = performance.now();
  const models = {};
  for (const key of needed) {
    const b64 = rawMap[key];
    if (!b64) throw new Error(`Missing inline GLB payload for "${key}"`);
    const ab = base64ToArrayBuffer(b64);
    models[key] = await loader.parseAsync(ab);
  }
  const loadMs = performance.now() - tLoadStart;

  const sceneApp =
    mode === 'autumn'
      ? await buildAutumnPreview(renderer, models, width, height, dpr)
      : await buildWinterPreview(renderer, models, width, height, dpr);

  // Warm-up shaders & shadow maps (3 frames)
  for (let i = 0; i < 3; i++) {
    sceneApp.renderFrame();
  }
  gl.finish();

  // Benchmark 16 steady-state frames
  const frameTimes = [];
  for (let i = 0; i < 16; i++) {
    const t0 = performance.now();
    sceneApp.renderFrame();
    gl.finish();
    frameTimes.push(performance.now() - t0);
  }
  const avgFrameMs = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
  const minFrameMs = Math.min(...frameTimes);
  const glError = gl.getError();

  // Final pristine frame
  sceneApp.renderFrame();
  gl.finish();

  const sceneStats = sceneApp.getSceneStats ? sceneApp.getSceneStats() : renderer.info.render;
  window.__PREVIEW_READY__ = {
    ok: glError === 0,
    mode,
    threeRevision: THREE.REVISION,
    isWebGL2,
    glError,
    viewport: { width, height, dpr },
    loadMs: Number(loadMs.toFixed(1)),
    avgFrameMs: Number(avgFrameMs.toFixed(2)),
    minFrameMs: Number(minFrameMs.toFixed(2)),
    rendererInfo: {
      calls: sceneStats.calls,
      triangles: sceneStats.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
    },
    meta: sceneApp.meta,
  };
}

boot().catch((err) => {
  console.error('[Node2PreviewFatal]', err);
  window.__PREVIEW_READY__ = { ok: false, error: String(err && err.stack ? err.stack : err) };
});
