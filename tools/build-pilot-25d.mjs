#!/usr/bin/env node
// Standalone Offline Single-HTML Bundler for 《影谷长卷 · 夜渡寒江孤亭》 WebGL2 True 2.5D Pilot
// (`tools/build-pilot-25d.mjs`)
// Usage: `node tools/build-pilot-25d.mjs`
// Output: `C:\Users\Administrator\Documents\shadow-valley\影谷_25D质感样板_夜渡.html`
// Strictly leaves `影谷长卷.html`, `影谷_人物与音效验收.html`, and all v10.1 files untouched!

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REQUIRED_FOLEY_WAV_FILES } from '../src/client/classicalAudio.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE_HTML_PATH = path.join(ROOT_DIR, 'src', 'pilot25d', 'pilotTemplate.html');
const ENTRY_MODULE_PATH = path.join(ROOT_DIR, 'src', 'pilot25d', 'pilotMain.mjs');
const OUTPUT_HTML_PATH = path.join(ROOT_DIR, '影谷_25D质感样板_夜渡.html');

const PILOT_INK_ASSET_SPECS = [
  { key: 'ch2_night_ferry_bg.jpg', absPath: path.join(ROOT_DIR, 'assets', 'ink', 'ch2_night_ferry_bg.jpg') },
  { key: 'seam_3_4.jpg', absPath: path.join(ROOT_DIR, 'assets', 'ink', 'seam_3_4.jpg') },
  { key: 'ch2_ferry_occluder.jpg', absPath: path.join(ROOT_DIR, 'assets', 'ink', 'ch2_ferry_occluder.jpg') },
  { key: 'traveler_walk8_lantern.jpg', absPath: path.join(ROOT_DIR, 'assets', 'ink', 'traveler_walk8_lantern.jpg') },
  { key: 'traveler_walk8_emptyhand.jpg', absPath: path.join(ROOT_DIR, 'assets', 'ink', 'traveler_walk8_emptyhand.jpg') },
  {
    key: 'pilot25d_fg_willow_reeds.jpg',
    absPath: path.join(ROOT_DIR, 'src', 'pilot25d', 'assets', 'pilot25d_fg_willow_reeds.jpg'),
  },
  {
    key: 'pilot25d_traveler_parts.png',
    absPath: path.join(ROOT_DIR, 'src', 'pilot25d', 'assets', 'pilot25d_traveler_parts.png'),
  },
];

const WEBP_QUALITY = 94;

function encodeInkAssetToDataUri(filePath) {
  const rawBytes = fs.readFileSync(filePath);
  const isPng = /\.png$/i.test(filePath);
  try {
    const pyScript = [
      'import sys, io',
      'from PIL import Image',
      'im = Image.open(sys.argv[1])',
      'has_alpha = ("A" in im.getbands())',
      'im = im.convert("RGBA" if has_alpha else "RGB")',
      'buf = io.BytesIO()',
      `im.save(buf, format="WEBP", quality=${WEBP_QUALITY + 1}, alpha_quality=99, method=6)`,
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
        encoder: `Pillow WebP ${isPng ? 'RGBA ' : ''}q=${WEBP_QUALITY + 1}`,
        rawSize: rawBytes.length,
        encodedSize: webpBytes.length,
        dataUri: `data:image/webp;base64,${webpBytes.toString('base64')}`,
      };
    }
  } catch {
    // Fall back to PNG/JPEG
  }

  const fallbackMime = isPng ? 'image/png' : 'image/jpeg';
  return {
    mime: fallbackMime,
    encoder: `original ${isPng ? 'PNG' : 'JPEG'} fallback`,
    rawSize: rawBytes.length,
    encodedSize: rawBytes.length,
    dataUri: `data:${fallbackMime};base64,${rawBytes.toString('base64')}`,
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

async function buildPilotSingleHtml() {
  const templateHtml = await fsp.readFile(TEMPLATE_HTML_PATH, 'utf8');

  const assetEntries = {};
  const assetReports = [];
  for (const { key, absPath } of PILOT_INK_ASSET_SPECS) {
    if (!fs.existsSync(absPath)) {
      throw new Error(`Missing required pilot25d ink asset: ${absPath}`);
    }
    const encoded = encodeInkAssetToDataUri(absPath);
    assetEntries[key] = encoded.dataUri;
    assetReports.push({ fileName: key, ...encoded });
  }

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

  window.__INLINE_SFX__ = Object.freeze(${JSON.stringify(sfxEntries, null, 2)});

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

  new vm.Script(rawBundleJs, { filename: '影谷_25D质感样板_夜渡.inline.js' });

  const safeInlineJs = escapeForInlineScriptTag(rawBundleJs);
  if (/<\/script/i.test(safeInlineJs)) {
    throw new Error('Failed to escape </script sequence inside inline JS bundle');
  }

  const moduleScriptTagRegex =
    /<script\s+type=["']module["']\s+src=["']\.\/src\/pilot25d\/pilotMain\.mjs["']\s*><\/script>/i;
  if (!moduleScriptTagRegex.test(templateHtml)) {
    throw new Error('Could not locate <script type="module" src="./src/pilot25d/pilotMain.mjs"></script> in template');
  }

  const singleHtml = templateHtml.replace(moduleScriptTagRegex, () => `<script>\n${safeInlineJs}\n  </script>`);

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

  await fsp.writeFile(OUTPUT_HTML_PATH, singleHtml, 'utf8');
  const outStat = await fsp.stat(OUTPUT_HTML_PATH);

  console.log('=== 《影谷长卷 · 夜渡寒江孤亭》 WebGL2 真 2.5D 质感样板 · 离线单文件打包完成 ===');
  let rawTotal = 0;
  let encTotal = 0;
  for (const r of assetReports) {
    rawTotal += r.rawSize;
    encTotal += r.encodedSize;
    console.log(
      `  [水墨分层] ${r.fileName.padEnd(32)} ${(r.rawSize / 1024).toFixed(1).padStart(6)} KB -> ` +
        `${(r.encodedSize / 1024).toFixed(1).padStart(6)} KB (${r.encoder})`
    );
  }
  console.log(`  [图片合计] ${(rawTotal / 1024).toFixed(1)} KB -> ${(encTotal / 1024).toFixed(1)} KB`);
  console.log(
    `  [实录拟音] 共内联 ${REQUIRED_FOLEY_WAV_FILES.length} 个 CC0 WAV 样本 (${(sfxTotalRaw / 1024).toFixed(1)} KB PCM)`
  );
  console.log(`  [脚本模块] 共打包 ${modules.length} 个 ES 模块 (V8 语法预检通过, 零外链)`);
  console.log(
    `  [输出文件] ${OUTPUT_HTML_PATH} (${(outStat.size / 1024).toFixed(1)} KB / ${(outStat.size / (1024 * 1024)).toFixed(2)} MB)`
  );
}

buildPilotSingleHtml().catch((err) => {
  console.error('Pilot 2.5D build failed:', err);
  process.exitCode = 1;
});
