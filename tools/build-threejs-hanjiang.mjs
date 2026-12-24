#!/usr/bin/env node
// Standalone Offline Single-HTML Bundler for 《影谷长卷》 Three.js (WebGL2) Milestone 1
// — 卷三·秋 3-1《寒江独钓 · 一篷化虹桥》 (`tools/build-threejs-hanjiang.mjs`)
//
// Usage: `node tools/build-threejs-hanjiang.mjs`
// Output: `C:\Users\Administrator\Documents\shadow-valley\影谷_ThreeJS_寒江独钓.html`
//
// Guarantees:
//  - Bundles genuine official Three.js (`THREE.REVISION = "170"`) offline into a single HTML file
//  - Zero external links, zero CDN, zero HTTP server required (`file:///` instant boot on desktop & mobile)
//  - Zero touch / zero byte change to any existing v10.1 or Pilot 2.5D file!

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REQUIRED_FOLEY_WAV_FILES } from '../src/client/classicalAudio.mjs';

const requireCjs = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE_HTML_PATH = path.join(ROOT_DIR, 'src', 'threejs', 'hanjiangTemplate.html');
const ENTRY_MODULE_PATH = path.join(ROOT_DIR, 'src', 'threejs', 'hanjiangMain.mjs');
const OUTPUT_HTML_PATH = path.join(ROOT_DIR, '影谷_ThreeJS_寒江独钓.html');

const INLINE_INK_ASSETS = [
  {
    key: 'pilot25d_traveler_parts.png',
    absPath: path.join(ROOT_DIR, 'src', 'pilot25d', 'assets', 'pilot25d_traveler_parts.png'),
  },
];

function resolveOfficialThreeModulePath() {
  const candidates = [
    path.join(ROOT_DIR, 'node_modules', 'three', 'build', 'three.module.min.js'),
    path.join(ROOT_DIR, 'node_modules', 'three', 'build', 'three.module.js'),
    path.join(ROOT_DIR, 'vendor', 'three.module.min.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Official Three.js module not found in node_modules/three or vendor/three.module.min.js');
}

function tryLoadEsbuild() {
  try {
    return requireCjs('esbuild');
  } catch {}

  // Check local npm `_npx` cache on Windows/macOS/Linux so offline sandboxed builds work automatically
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
        try {
          return requireCjs(candidate);
        } catch {}
      }
    }
  }
  return null;
}

function encodePngToWebpDataUri(filePath) {
  const rawBytes = fs.readFileSync(filePath);
  try {
    const pyScript = [
      'import sys, io',
      'from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGBA")',
      'buf = io.BytesIO()',
      'im.save(buf, format="WEBP", quality=96, alpha_quality=99, method=6)',
      'sys.stdout.buffer.write(buf.getvalue())',
    ].join('; ');
    const webpBytes = execFileSync('python', ['-c', pyScript, filePath], {
      maxBuffer: 24 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (
      webpBytes.length > 64 &&
      webpBytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      webpBytes.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return {
        mime: 'image/webp',
        encoder: 'Pillow WebP RGBA q=96',
        rawSize: rawBytes.length,
        encodedSize: webpBytes.length,
        dataUri: `data:image/webp;base64,${webpBytes.toString('base64')}`,
      };
    }
  } catch {}

  return {
    mime: 'image/png',
    encoder: 'original PNG fallback',
    rawSize: rawBytes.length,
    encodedSize: rawBytes.length,
    dataUri: `data:image/png;base64,${rawBytes.toString('base64')}`,
  };
}

function escapeForInlineScriptTag(jsSource) {
  return jsSource.replace(/<\/(script)/gi, '<\\/$1');
}

async function bundleAppWithEsbuild(esbuild, threeModulePath) {
  const res = await esbuild.build({
    entryPoints: [ENTRY_MODULE_PATH],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    treeShaking: true,
    legalComments: 'none',
    alias: {
      three: threeModulePath,
    },
  });
  return res.outputFiles[0].text;
}

async function buildThreeJsHanjiangSingleHtml() {
  const templateHtml = await fsp.readFile(TEMPLATE_HTML_PATH, 'utf8');
  const threeModulePath = resolveOfficialThreeModulePath();
  const esbuild = tryLoadEsbuild();
  if (!esbuild) {
    throw new Error('esbuild is required to bundle official Three.js + src/threejs into single HTML');
  }

  // 1. Encode inline character parts atlas (`pilot25d_traveler_parts.png`)
  const assetEntries = {};
  const assetReports = [];
  for (const { key, absPath } of INLINE_INK_ASSETS) {
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing required traveler parts asset: ${absPath}`);
    }
    const encoded = encodePngToWebpDataUri(absPath);
    assetEntries[key] = encoded.dataUri;
    assetReports.push({ fileName: key, ...encoded });
  }

  // 2. Encode all 23 CC0 real-recorded WAV foley samples
  const sfxEntries = {};
  let sfxTotalRaw = 0;
  for (const wavName of REQUIRED_FOLEY_WAV_FILES) {
    const wavPath = path.join(ROOT_DIR, 'assets', 'sfx', wavName);
    if (!fs.existsSync(wavPath)) {
      throw new Error(`Missing required CC0 foley WAV asset: ${wavPath}`);
    }
    const rawWav = fs.readFileSync(wavPath);
    sfxTotalRaw += rawWav.length;
    sfxEntries[wavName] = `data:audio/wav;base64,${rawWav.toString('base64')}`;
  }

  // 3. Bundle official Three.js + `src/threejs/*` via esbuild
  const bundledAppJs = await bundleAppWithEsbuild(esbuild, threeModulePath);

  const bootstrapHeaderJs = `(() => {
  "use strict";
  const __rawInlineAssets = Object.freeze(${JSON.stringify(assetEntries)});
  window.__INLINE_ASSETS__ = new Proxy(__rawInlineAssets, {
    get(target, prop, receiver) {
      if (typeof prop === "string") {
        if (Object.prototype.hasOwnProperty.call(target, prop)) return target[prop];
        const clean = prop.replace(/^\\.\\//, "");
        if (Object.prototype.hasOwnProperty.call(target, clean)) return target[clean];
        const base = clean.split("/").pop();
        if (base && Object.prototype.hasOwnProperty.call(target, base)) return target[base];
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (typeof prop === "string") {
        const clean = prop.replace(/^\\.\\//, "");
        const base = clean.split("/").pop();
        if (
          Object.prototype.hasOwnProperty.call(target, prop) ||
          Object.prototype.hasOwnProperty.call(target, clean) ||
          (base && Object.prototype.hasOwnProperty.call(target, base))
        ) {
          return true;
        }
      }
      return Reflect.has(target, prop);
    }
  });
  window.__INLINE_SFX__ = Object.freeze(${JSON.stringify(sfxEntries)});
  window.__safeStorage = Object.freeze({
    get(key, fallback = null) {
      try {
        return window.localStorage ? window.localStorage.getItem(key) ?? fallback : fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        if (window.localStorage) window.localStorage.setItem(key, String(value));
        return true;
      } catch {
        return false;
      }
    }
  });
})();\n`;

  const fullInlineJs = `${bootstrapHeaderJs}${bundledAppJs}`;

  // V8 syntax preflight check
  new vm.Script(fullInlineJs, { filename: '影谷_ThreeJS_寒江独钓.inline.js' });

  const safeInlineJs = escapeForInlineScriptTag(fullInlineJs);
  if (/<\/script/i.test(safeInlineJs)) {
    throw new Error('Failed to escape </script sequence inside inline JS bundle');
  }

  const moduleScriptTagRegex =
    /<script\s+type=["']module["']\s+src=["']\.\/src\/threejs\/hanjiangMain\.mjs["']\s*><\/script>/i;
  if (!moduleScriptTagRegex.test(templateHtml)) {
    throw new Error('Could not locate <script type="module" src="./src/threejs/hanjiangMain.mjs"></script> in template');
  }

  const singleHtml = templateHtml.replace(moduleScriptTagRegex, () => `<script>\n${safeInlineJs}\n  </script>`);

  // Strict zero-external-link & zero-retired-prop assertions
  const scriptTagMatches = singleHtml.match(/<script\b[^>]*>/gi) || [];
  if (scriptTagMatches.length !== 1 || /\bsrc\s*=/i.test(scriptTagMatches[0])) {
    throw new Error(`Expected exactly 1 inline <script> tag with no src attribute, got: ${JSON.stringify(scriptTagMatches)}`);
  }
  if (/<(?:img|audio|video|source|iframe)\b[^>]*\bsrc\s*=/i.test(singleHtml)) {
    throw new Error('External media src attribute detected in generated HTML');
  }
  if (/<link\b[^>]*\bhref\s*=\s*["'](?!data:)[^"']+["']/i.test(singleHtml)) {
    throw new Error('Non-data <link href="..."> detected in generated HTML');
  }
  // Allow Three.js internal W3C SVG namespace string (`http://www.w3.org/2000/svg` / `1999/xhtml`) while forbidding any real external URL!
  const httpMatches = singleHtml.match(/https?:\/\/[^\s"'`)<]+/gi) || [];
  const forbiddenUrls = httpMatches.filter(
    (u) => !/^http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xhtml|1999\/xlink)/i.test(u) && !/^https:\/\/threejs\.org/i.test(u)
  );
  if (forbiddenUrls.length > 0) {
    throw new Error(`Forbidden external URLs detected in single HTML: ${JSON.stringify(forbiddenUrls)}`);
  }
  if (singleHtml.includes('ch2_ferry_occluder')) {
    throw new Error('Retired miniature stone arch asset reference detected in Three.js Milestone 1 bundle!');
  }

  await fsp.writeFile(OUTPUT_HTML_PATH, singleHtml, 'utf8');
  const outStat = await fsp.stat(OUTPUT_HTML_PATH);

  console.log('=== 《影谷长卷》Three.js (WebGL2) Milestone 1 ·《寒江独钓 · 一篷化虹桥》离线单文件打包完成 ===');
  console.log(`  [官方引擎] Three.js (${path.relative(ROOT_DIR, threeModulePath)}) + esbuild v${esbuild.version} Tree-Shaken IIFE`);
  for (const r of assetReports) {
    console.log(
      `  [旅人图集] ${r.fileName.padEnd(30)} ${(r.rawSize / 1024).toFixed(1).padStart(6)} KB -> ` +
        `${(r.encodedSize / 1024).toFixed(1).padStart(6)} KB (${r.encoder})`
    );
  }
  console.log(
    `  [实录拟音] 共内联 ${REQUIRED_FOLEY_WAV_FILES.length} 个 CC0 WAV 样本 (${(sfxTotalRaw / 1024).toFixed(1)} KB PCM)`
  );
  console.log(
    `  [输出成品] ${OUTPUT_HTML_PATH} (${(outStat.size / 1024).toFixed(1)} KB / ${(outStat.size / (1024 * 1024)).toFixed(2)} MB)`
  );
}

buildThreeJsHanjiangSingleHtml().catch((err) => {
  console.error('Three.js Hanjiang build failed:', err);
  process.exitCode = 1;
});
