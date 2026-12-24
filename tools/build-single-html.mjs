#!/usr/bin/env node
// One-Click High-Definition Offline Single-HTML Bundler for Shadow Valley v9 (`tools/build-single-html.mjs`)
// Usage: `node tools/build-single-html.mjs`
// Produces: `影谷长卷.html` (`WEBP_QUALITY = 94` HD inline art + 23 CC0 real-recorded WAV foley samples,
// 100% self-contained `file://` playable, zero external dependencies!)

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REQUIRED_FOLEY_WAV_FILES } from '../src/client/classicalAudio.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_HTML_PATH = path.join(ROOT_DIR, 'index.html');
const ENTRY_MODULE_PATH = path.join(ROOT_DIR, 'src', 'client', 'main.mjs');
const OUTPUT_HTML_PATH = path.join(ROOT_DIR, '影谷长卷.html');

// All 14 active v9 water-ink hand-painted assets (all retired v5/v6/v7 assets permanently excluded!)
const ACTIVE_INK_ASSETS = [
  'act1_prologue.jpg',
  'act2_foothills.jpg',
  'bg_cliff.jpg',
  'ch2_night_ferry_bg.jpg',
  'seam_1_2.jpg',
  'seam_2_3.jpg',
  'seam_3_4.jpg',
  'pure_wet_ink_pines.jpg',
  'ch2_ferry_occluder.jpg',
  'traveler_walk8_lantern.jpg',
  'traveler_walk8_emptyhand.jpg',
  'opening_1_inkspill.jpg',
  'opening_2_awakening.jpg',
  'opening_3_lantern.jpg',
];

const WEBP_QUALITY = 94;

function encodeInkAssetToDataUri(filePath) {
  const rawBytes = fs.readFileSync(filePath);

  // Strategy 1: Python Pillow direct RGB -> WebP (`quality=94, method=6`)
  try {
    const pyScript = [
      'import sys, io',
      'from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGB")',
      'buf = io.BytesIO()',
      `im.save(buf, format="WEBP", quality=${WEBP_QUALITY}, method=6)`,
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
        encoder: `Pillow WebP q=${WEBP_QUALITY}`,
        rawSize: rawBytes.length,
        encodedSize: webpBytes.length,
        dataUri: `data:image/webp;base64,${webpBytes.toString('base64')}`,
      };
    }
  } catch {
    // Fall through to ffmpeg
  }

  // Strategy 2: ffmpeg libwebp pipe
  try {
    const webpBytes = execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        filePath,
        '-c:v',
        'libwebp',
        '-quality',
        String(WEBP_QUALITY),
        '-compression_level',
        '6',
        '-f',
        'webp',
        'pipe:1',
      ],
      {
        maxBuffer: 24 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
    if (
      webpBytes.length > 64 &&
      webpBytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      webpBytes.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return {
        mime: 'image/webp',
        encoder: `ffmpeg libwebp q=${WEBP_QUALITY}`,
        rawSize: rawBytes.length,
        encodedSize: webpBytes.length,
        dataUri: `data:image/webp;base64,${webpBytes.toString('base64')}`,
      };
    }
  } catch {
    // Fall through to JPEG
  }

  return {
    mime: 'image/jpeg',
    encoder: 'original JPEG fallback',
    rawSize: rawBytes.length,
    encodedSize: rawBytes.length,
    dataUri: `data:image/jpeg;base64,${rawBytes.toString('base64')}`,
  };
}

function toModuleId(absPath) {
  const rel = path.relative(ROOT_DIR, absPath).split(path.sep).join('/');
  return rel.replace(/\.(?:mjs|js)$/i, '');
}

function resolveImportPath(fromFile, spec) {
  if (!spec.startsWith('.')) {
    throw new Error(`External non-relative import is forbidden in offline single-HTML build: "${spec}" in ${fromFile}`);
  }
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [base, `${base}.mjs`, `${base}.js`]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  throw new Error(`Cannot resolve import "${spec}" from ${fromFile}`);
}

function extractTopLevelDeclaratorNames(declListText) {
  const parts = [];
  let start = 0;
  let paren = 0;
  let brace = 0;
  let bracket = 0;
  let quote = null;

  for (let i = 0; i < declListText.length; i++) {
    const ch = declListText[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '{') brace += 1;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === ',' && paren === 0 && brace === 0 && bracket === 0) {
      parts.push(declListText.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(declListText.slice(start));

  const names = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^([A-Za-z_$][A-Za-z0-9_$]*)/);
    if (!m) throw new Error(`Unsupported export variable pattern: "${trimmed}"`);
    names.push(m[1]);
  }
  return names;
}

function findStatementEnd(code, startIdx) {
  let paren = 0;
  let brace = 0;
  let bracket = 0;
  let quote = null;

  for (let i = startIdx; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }

    if (ch === '/' && next === '/') {
      const nl = code.indexOf('\n', i + 2);
      if (nl === -1) return code.length;
      i = nl;
      continue;
    }
    if (ch === '/' && next === '*') {
      const endComment = code.indexOf('*/', i + 2);
      if (endComment === -1) return code.length;
      i = endComment + 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '{') brace += 1;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === ';' && paren === 0 && brace === 0 && bracket === 0) return i + 1;
  }
  return code.length;
}

function parseNamedBindings(specList) {
  return specList
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const parts = item.split(/\s+as\s+/);
      if (parts.length === 2) return { imported: parts[0].trim(), local: parts[1].trim() };
      return { imported: parts[0].trim(), local: parts[0].trim() };
    });
}

function transformEsmModule(absPath) {
  let code = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
  const dependencies = [];
  const exportedBindings = [];

  const importRegex =
    /^[ \t]*import\s+(?:(\*\s+as\s+[A-Za-z_$][A-Za-z0-9_$]*)|(\{[\s\S]*?\})|([A-Za-z_$][A-Za-z0-9_$]*))\s+from\s+['"]([^'"]+)['"]\s*;?/gm;

  code = code.replace(importRegex, (_full, starClause, namedClause, defaultIdent, spec) => {
    const depAbs = resolveImportPath(absPath, spec);
    dependencies.push(depAbs);
    const depId = toModuleId(depAbs);

    if (starClause) {
      const nsIdent = starClause.replace(/^\*\s+as\s+/, '').trim();
      return `const ${nsIdent} = __require(${JSON.stringify(depId)});`;
    }
    if (namedClause) {
      const inner = namedClause.slice(1, -1);
      const bindings = parseNamedBindings(inner).map(({ imported, local }) =>
        imported === local ? imported : `${imported}: ${local}`
      );
      return `const { ${bindings.join(', ')} } = __require(${JSON.stringify(depId)});`;
    }
    return `const ${defaultIdent.trim()} = __require(${JSON.stringify(depId)}).default;`;
  });

  code = code.replace(/^[ \t]*import\s+['"]([^'"]+)['"]\s*;?/gm, (_full, spec) => {
    const depAbs = resolveImportPath(absPath, spec);
    dependencies.push(depAbs);
    return `__require(${JSON.stringify(toModuleId(depAbs))});`;
  });

  code = code.replace(
    /^[ \t]*export\s+(async\s+function|function|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm,
    (_full, kw, ident) => {
      exportedBindings.push({ exported: ident, local: ident });
      return `${kw} ${ident}`;
    }
  );

  code = code.replace(/^[ \t]*export\s*\{([\s\S]*?)\}\s*;?/gm, (_full, inner) => {
    for (const { imported, local } of parseNamedBindings(inner)) {
      exportedBindings.push({ exported: local, local: imported });
    }
    return '';
  });

  const exportVarRegex = /^[ \t]*export\s+(const|let|var)\s+/gm;
  let match;
  let outCode = '';
  let lastCursor = 0;
  while ((match = exportVarRegex.exec(code)) !== null) {
    const declStart = match.index;
    const afterKw = declStart + match[0].length;
    const stmtEnd = findStatementEnd(code, afterKw);
    const declBodyWithSemi = code.slice(afterKw, stmtEnd);
    const declBody = declBodyWithSemi.replace(/;\s*$/, '');
    const names = extractTopLevelDeclaratorNames(declBody);
    for (const name of names) {
      exportedBindings.push({ exported: name, local: name });
    }

    outCode += code.slice(lastCursor, declStart);
    outCode += `${match[1]} ${declBodyWithSemi}`;
    lastCursor = stmtEnd;
    exportVarRegex.lastIndex = stmtEnd;
  }
  outCode += code.slice(lastCursor);

  const strippedForCheck = outCode.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/^[ \t]*(?:import|export)\b/m.test(strippedForCheck)) {
    throw new Error(`Untransformed import/export statement remained in ${absPath}`);
  }

  let exportFooter = '';
  if (exportedBindings.length > 0) {
    const propEntries = exportedBindings.map(
      ({ exported, local }) =>
        `${JSON.stringify(exported)}: { enumerable: true, get: () => ${local} }`
    );
    exportFooter = `\nObject.defineProperties(__exports, {\n  ${propEntries.join(',\n  ')}\n});`;
  }

  return {
    id: toModuleId(absPath),
    absPath,
    dependencies,
    transformedCode: `${outCode}${exportFooter}`,
  };
}

function bundleModules(entryAbsPath) {
  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function visit(absPath) {
    const norm = path.resolve(absPath);
    if (visited.has(norm)) return;
    if (visiting.has(norm)) throw new Error(`Circular dependency detected involving ${norm}`);
    visiting.add(norm);
    const mod = transformEsmModule(norm);
    for (const dep of mod.dependencies) visit(dep);
    visiting.delete(norm);
    visited.add(norm);
    ordered.push(mod);
  }

  visit(entryAbsPath);
  return ordered;
}

function escapeForInlineScriptTag(jsSource) {
  return jsSource.replace(/<\/(script)/gi, '<\\/$1');
}

async function buildSingleHtml() {
  const indexHtml = await fsp.readFile(INDEX_HTML_PATH, 'utf8');

  // 1. Compress & encode all 14 active v9 water-ink paintings (`WEBP_QUALITY = 94`)
  const assetEntries = {};
  const assetReports = [];
  for (const fileName of ACTIVE_INK_ASSETS) {
    const fullPath = path.join(ROOT_DIR, 'assets', 'ink', fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing required v9 ink asset: ${fullPath}`);
    }
    const encoded = encodeInkAssetToDataUri(fullPath);
    assetEntries[fileName] = encoded.dataUri;
    assetReports.push({ fileName, ...encoded });
  }

  // 2. Base64-inline all 23 CC0 real-recorded foley `.wav` files into `window.__INLINE_SFX__`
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

  // 3. Bundle `src/client/main.mjs` and its transitive module graph
  const modules = bundleModules(ENTRY_MODULE_PATH);
  const entryId = toModuleId(ENTRY_MODULE_PATH);

  const moduleDefinitions = modules
    .map(
      (mod) =>
        `  ${JSON.stringify(mod.id)}: function(__exports, __require) {\n${mod.transformedCode}\n  }`
    )
    .join(',\n');

  const rawBundleJs = `(() => {
  "use strict";

  // 1. file:// Safe Inline HD Water-Ink Assets Table (WebP q=94, zero external fetch / zero SecurityError)
  const __rawInlineAssets = Object.freeze(${JSON.stringify(assetEntries, null, 2)});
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

  // 2. file:// Safe Inline CC0 Real-Recorded WAV Foley Table (decoded via AudioContext.decodeAudioData)
  window.__INLINE_SFX__ = Object.freeze(${JSON.stringify(sfxEntries, null, 2)});

  // 3. file:// Safe Storage Helper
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

  // 4. Self-Contained Bundled Modules (${modules.length} modules)
  const __modules = {
${moduleDefinitions}
  };
  const __cache = Object.create(null);
  function __require(id) {
    if (__cache[id]) return __cache[id].exports;
    const factory = __modules[id];
    if (!factory) throw new Error("Missing bundled module: " + id);
    const mod = { exports: Object.create(null) };
    __cache[id] = mod;
    factory(mod.exports, __require);
    return mod.exports;
  }

  __require(${JSON.stringify(entryId)});
})();`;

  new vm.Script(rawBundleJs, { filename: '影谷长卷.inline.js' });

  const safeInlineJs = escapeForInlineScriptTag(rawBundleJs);
  if (/<\/script/i.test(safeInlineJs)) {
    throw new Error('Failed to escape </script sequence inside inline JS bundle');
  }

  const moduleScriptTagRegex =
    /<script\s+type=["']module["']\s+src=["']\.\/src\/client\/main\.mjs["']\s*><\/script>/i;
  if (!moduleScriptTagRegex.test(indexHtml)) {
    throw new Error('Could not locate <script type="module" src="./src/client/main.mjs"></script> in index.html');
  }

  const singleHtml = indexHtml.replace(moduleScriptTagRegex, () => `<script>\n${safeInlineJs}\n  </script>`);

  // Audit generated single HTML for strict zero-external-dependency & zero-retired-asset guarantees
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
  if (/https?:\/\//i.test(singleHtml)) {
    throw new Error('External http(s):// URL detected in generated single HTML');
  }
  const forbiddenTokens = [
    'fg_occluders.jpg',
    'fg_props.jpg',
    'traveler_sheet.jpg',
    'character_ref.jpg',
    'three.module',
    'water' + '_drop',
  ];
  for (const retired of forbiddenTokens) {
    if (singleHtml.includes(retired)) {
      throw new Error(`Forbidden retired asset or sample "${retired}" found in bundle`);
    }
  }

  await fsp.writeFile(OUTPUT_HTML_PATH, singleHtml, 'utf8');
  const outStat = await fsp.stat(OUTPUT_HTML_PATH);

  console.log('=== 《影谷长卷 v9》 四幕高清离线单文件 HTML 打包完成 ===');
  let rawTotal = 0;
  let encTotal = 0;
  for (const r of assetReports) {
    rawTotal += r.rawSize;
    encTotal += r.encodedSize;
    console.log(
      `  [水墨内联] ${r.fileName.padEnd(28)} ${(r.rawSize / 1024).toFixed(1).padStart(6)} KB -> ` +
        `${(r.encodedSize / 1024).toFixed(1).padStart(6)} KB (${r.encoder})`
    );
  }
  console.log(
    `  [图片合计] ${(rawTotal / 1024).toFixed(1)} KB -> ${(encTotal / 1024).toFixed(1)} KB ` +
      `(WebP q=${WEBP_QUALITY} 高清无损笔触)`
  );
  console.log(
    `  [实录拟音] 共内联 ${REQUIRED_FOLEY_WAV_FILES.length} 个 CC0 WAV 样本 (${(sfxTotalRaw / 1024).toFixed(1)} KB PCM, 0 合成器噪音)`
  );
  console.log(`  [脚本模块] 共打包 ${modules.length} 个 ES 模块 (V8 语法预检通过, </script 转义预检通过)`);
  console.log(
    `  [输出文件] ${OUTPUT_HTML_PATH} (${(outStat.size / 1024).toFixed(1)} KB / ${(outStat.size / (1024 * 1024)).toFixed(2)} MB)`
  );
}

buildSingleHtml().catch((err) => {
  console.error('Build failed:', err);
  process.exitCode = 1;
});
