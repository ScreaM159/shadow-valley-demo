#!/usr/bin/env node
// Standalone Single-File Offline HTML Builder for Shadow Valley v9 Character & Real-Foley Preview
// (`tools/build-char-audio-demo.mjs` -> produces `影谷_人物与音效验收.html`)
// Inlines Plan A `traveler_walk8_lantern.jpg` + `traveler_walk8_emptyhand.jpg` (WebP q=94)
// AND all 23 CC0 real-recorded WAV foley samples (`window.__INLINE_SFX__`) for 100% file:// offline decodeAudioData!

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REQUIRED_FOLEY_WAV_FILES } from '../src/client/classicalAudio.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY_MODULE_PATH = path.join(ROOT_DIR, 'src', 'client', 'charAudioDemoMain.mjs');
const OUTPUT_HTML_PATH = path.join(ROOT_DIR, '影谷_人物与音效验收.html');

const CHAR_INK_FILES = [
  'traveler_walk8_lantern.jpg',
  'traveler_walk8_emptyhand.jpg',
];

const WEBP_QUALITY = 94;

function encodeAssetToDataUri(filePath) {
  const rawBytes = fs.readFileSync(filePath);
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
        encoder: `Pillow WebP q=${WEBP_QUALITY}`,
        rawSize: rawBytes.length,
        encodedSize: webpBytes.length,
        dataUri: `data:image/webp;base64,${webpBytes.toString('base64')}`,
      };
    }
  } catch {
    // Fallback to original JPEG
  }
  return {
    encoder: 'original JPEG',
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
    throw new Error(`External non-relative import forbidden in offline build: "${spec}" in ${fromFile}`);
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

function buildHtmlTemplate(safeInlineJs) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no" />
  <link rel="icon" href="data:," />
  <title>影谷长卷 v10.1 · 方案A纯手绘八帧小步与CC0温润实录拟音专项验收卷</title>
  <style>
    :root {
      --xuan-paper: #F4EFE4;
      --ink-deep: rgba(24, 22, 19, 0.90);
      --ink-mid: rgba(48, 45, 40, 0.72);
      --cinnabar: rgba(188, 48, 36, 0.90);
      --kaiti: "KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "FangSong", "Songti SC", "SimSun", serif;
    }

    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }

    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100vh;
      height: 100dvh;
      overflow: hidden;
      overscroll-behavior: none;
      background: var(--xuan-paper);
      color: var(--ink-deep);
      font-family: var(--kaiti);
      -webkit-font-smoothing: antialiased;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
      touch-action: none;
    }

    .top-ink-bar {
      position: fixed;
      top: max(12px, env(safe-area-inset-top, 0px));
      left: max(26px, env(safe-area-inset-left, 0px));
      right: max(26px, env(safe-area-inset-right, 0px));
      z-index: 10;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      padding: 4px 2px 8px 2px;
      border-bottom: 1px solid rgba(72, 67, 58, 0.22);
      pointer-events: auto;
    }
    .top-ink-bar[hidden] { display: none; }

    .colophon-brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
    }

    .colophon-heading {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
      letter-spacing: 0.13em;
      color: var(--ink-deep);
    }

    .vermilion-stamp {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 19px;
      height: 19px;
      background: var(--cinnabar);
      color: #F7F2E7;
      font-size: 0.72rem;
      font-weight: 600;
      line-height: 1;
      border: 1px solid rgba(248, 243, 232, 0.78);
      outline: 1px solid var(--cinnabar);
      transform: rotate(-2deg);
    }

    .ink-controls-nav {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 3px 5px;
    }

    .ink-action-btn {
      appearance: none;
      background: transparent;
      border: none;
      border-bottom: 1.5px solid transparent;
      padding: 3px 5px;
      margin: 0;
      font-family: var(--kaiti);
      font-size: 0.90rem;
      letter-spacing: 0.07em;
      color: var(--ink-mid);
      cursor: pointer;
      transition: color 0.18s ease, border-color 0.18s ease;
    }
    .ink-action-btn:hover {
      color: var(--ink-deep);
      border-bottom-color: rgba(44, 41, 36, 0.45);
    }
    .ink-action-btn[aria-pressed="true"] {
      color: var(--ink-deep);
      font-weight: 600;
      border-bottom-color: var(--cinnabar);
    }
    .ink-action-btn.audition-btn::before {
      content: "· ";
      color: var(--cinnabar);
      font-weight: 700;
    }

    .ink-rule-sep {
      color: rgba(74, 69, 61, 0.30);
      font-size: 0.84rem;
      padding: 0 1px;
      pointer-events: none;
    }

    main {
      position: fixed;
      inset: 0;
      z-index: 1;
      background: var(--xuan-paper);
    }

    #canvas-container {
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <header class="top-ink-bar" id="top-ink-bar">
    <div class="colophon-brand">
      <span class="vermilion-stamp" aria-hidden="true">影</span>
      <h1 class="colophon-heading">影谷长卷 v9 · 手绘八帧小步与CC0实录拟音验收卷</h1>
    </div>

    <nav class="ink-controls-nav" aria-label="人物与水墨音效试听控制">
      <button id="btn-toggle-music" class="ink-action-btn" type="button" aria-pressed="true">古琴雅乐：奏</button>
      <span class="ink-rule-sep" aria-hidden="true">丨</span>
      <button id="btn-toggle-lantern" class="ink-action-btn" type="button" aria-pressed="true">行装：提朱砂宫灯(8帧)</button>
      <span class="ink-rule-sep" aria-hidden="true">丨</span>
      <button id="btn-toggle-ref" class="ink-action-btn" type="button" aria-pressed="true">八帧小步笺：展开</button>
      <span class="ink-rule-sep" aria-hidden="true">‖</span>
      <button id="btn-test-stone" class="ink-action-btn audition-btn" type="button">试听·青石湿步</button>
      <span class="ink-rule-sep" aria-hidden="true">丨</span>
      <button id="btn-test-mud" class="ink-action-btn audition-btn" type="button">试听·湿泥草径</button>
      <span class="ink-rule-sep" aria-hidden="true">丨</span>
      <button id="btn-test-shadow" class="ink-action-btn audition-btn" type="button">试听·轻柔踏影</button>
      <span class="ink-rule-sep" aria-hidden="true">丨</span>
      <button id="btn-test-guqin" class="ink-action-btn audition-btn" type="button">抚琴一曲</button>
    </nav>
  </header>

  <main>
    <div id="canvas-container" role="application" aria-label="宣纸试步长廊：左侧青石板台阶、中段雨后湿泥草径、右侧水墨松影面，支持方案A纯手绘8帧小步与CC0真人实录拟音一键试听"></div>
  </main>

  <script>
${safeInlineJs}
  </script>
</body>
</html>`;
}

async function buildDemoHtml() {
  const inlineAssets = {};
  for (const fileName of CHAR_INK_FILES) {
    const fullPath = path.join(ROOT_DIR, 'assets', 'ink', fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing required character walk8 sheet: ${fullPath}`);
    }
    const enc = encodeAssetToDataUri(fullPath);
    inlineAssets[fileName] = enc.dataUri;
    console.log(
      `  [人物序列] ${fileName.padEnd(30)} ${(enc.rawSize / 1024).toFixed(1)} KB -> ${(enc.encodedSize / 1024).toFixed(1)} KB (${enc.encoder})`
    );
  }

  const inlineSfx = {};
  let totalWavBytes = 0;
  for (const wavName of REQUIRED_FOLEY_WAV_FILES) {
    const wavPath = path.join(ROOT_DIR, 'assets', 'sfx', wavName);
    if (!fs.existsSync(wavPath)) {
      throw new Error(`Missing required CC0 foley WAV: ${wavPath}`);
    }
    const rawWav = fs.readFileSync(wavPath);
    totalWavBytes += rawWav.length;
    inlineSfx[wavName] = `data:audio/wav;base64,${rawWav.toString('base64')}`;
  }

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
  window.__INLINE_ASSETS__ = Object.freeze(${JSON.stringify(inlineAssets, null, 2)});
  window.__INLINE_SFX__ = Object.freeze(${JSON.stringify(inlineSfx, null, 2)});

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

  new vm.Script(rawBundleJs, { filename: '影谷_人物与音效验收.inline.js' });

  const safeInlineJs = rawBundleJs.replace(/<\/(script)/gi, '<\\/$1');
  const html = buildHtmlTemplate(safeInlineJs);

  const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
  if (scriptTags.length !== 1 || /\bsrc\s*=/i.test(scriptTags[0])) {
    throw new Error(`Expected exactly 1 inline <script> tag, got: ${JSON.stringify(scriptTags)}`);
  }
  if (/https?:\/\//i.test(html)) {
    throw new Error('External http(s):// URL detected in generated HTML');
  }
  const forbidden = ['water' + '_drop'];
  for (const f of forbidden) {
    if (html.includes(f)) {
      throw new Error(`Forbidden sample reference "${f}" detected in demo HTML`);
    }
  }

  await fsp.writeFile(OUTPUT_HTML_PATH, html, 'utf8');
  const stat = await fsp.stat(OUTPUT_HTML_PATH);

  console.log('=== 《影谷长卷 v9》 方案A手绘八帧与CC0实录拟音专项验收页打包完成 ===');
  console.log(`  [实录拟音] 共内联 ${REQUIRED_FOLEY_WAV_FILES.length} 个 CC0 WAV 样本 (${(totalWavBytes / 1024).toFixed(1)} KB PCM)`);
  console.log(`  [脚本模块] 共打包 ${modules.length} 个 ES 模块 (V8 语法校验通过, 0 外部依赖)`);
  console.log(`  [输出单页] ${OUTPUT_HTML_PATH} (${(stat.size / 1024).toFixed(1)} KB / ${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
}

buildDemoHtml().catch((err) => {
  console.error('Demo HTML build failed:', err);
  process.exitCode = 1;
});
