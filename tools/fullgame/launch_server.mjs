#!/usr/bin/env node
/**
 * 《影谷长卷》完整流程本地桌面秒开启动器 (`tools/fullgame/launch_server.mjs`)
 *
 * 特性：
 *  - 纯 Node.js 内置模块（零 npm 新依赖），按季流式静态服务整个项目根目录；
 *  - 严格使用 `server.listen(0, '127.0.0.1')` 随机空闲端口，显式断言并避开 `8010` 端口；
 *  - 自动检测本机 Chrome / Edge，优先以 `--app=... --window-size=1440,860` 独立无边框画卷窗口启动；
 *  - 支持 `--no-open` 与 `--port-file <path>` 参数供自动化 E2E 验收复用。
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const FORBIDDEN_PORT = 8010;

export const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
});

export function parseCliArgs(argv = process.argv.slice(2)) {
  let noOpen = false;
  let portFile = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') {
      noOpen = true;
    } else if (arg === '--port-file' && argv[i + 1]) {
      portFile = path.resolve(argv[++i]);
    } else if (arg.startsWith('--port-file=')) {
      portFile = path.resolve(arg.slice('--port-file='.length));
    }
  }
  return { noOpen, portFile };
}

export function detectDesktopBrowser() {
  const envProgramFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const envProgramFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const envLocalAppData = process.env.LOCALAPPDATA || '';

  const candidates = [
    { name: 'Google Chrome', exe: path.join(envProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    { name: 'Google Chrome', exe: path.join(envProgramFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    ...(envLocalAppData
      ? [{ name: 'Google Chrome', exe: path.join(envLocalAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') }]
      : []),
    { name: 'Microsoft Edge', exe: path.join(envProgramFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    { name: 'Microsoft Edge', exe: path.join(envProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    ...(envLocalAppData
      ? [{ name: 'Microsoft Edge', exe: path.join(envLocalAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe') }]
      : []),
  ];

  for (const item of candidates) {
    if (item.exe && fs.existsSync(item.exe)) {
      return item;
    }
  }
  return null;
}

function createRequestHandler(rootDir) {
  return async (req, res) => {
    try {
      const method = req.method || 'GET';
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(urlObj.pathname);

      if (pathname === '/') {
        res.writeHead(302, { Location: '/fullgame/index.html' });
        res.end();
        return;
      }

      if (pathname === '/favicon.ico') {
        const favPath = path.join(rootDir, 'favicon.ico');
        if (!fs.existsSync(favPath)) {
          res.writeHead(204);
          res.end();
          return;
        }
      }

      if (pathname.endsWith('/')) {
        pathname += 'index.html';
      }

      const relClean = pathname.replace(/^[/\\]+/, '');
      const absPath = path.resolve(rootDir, relClean);
      const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;

      // Prevent directory traversal outside PROJECT_ROOT
      if (absPath !== rootDir && !absPath.startsWith(rootWithSep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      let stat;
      try {
        stat = await fsp.stat(absPath);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not Found: ${pathname}`);
        return;
      }

      if (!stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not Found: ${pathname}`);
        return;
      }

      const ext = path.extname(absPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const headers = {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': 'no-cache',
      };

      res.writeHead(200, headers);
      if (method === 'HEAD') {
        res.end();
        return;
      }

      const stream = fs.createReadStream(absPath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    }
  };
}

function listenRandomNon8010(rootDir) {
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const server = http.createServer(createRequestHandler(rootDir));
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        if (!port || port === FORBIDDEN_PORT) {
          server.close(() => attempt());
          return;
        }
        resolve({ server, port });
      });
    };
    attempt();
  });
}

export async function startFullgameServer({ noOpen = false, portFile = null, quiet = false } = {}) {
  const { server, port } = await listenRandomNon8010(PROJECT_ROOT);
  if (port === FORBIDDEN_PORT) {
    server.close();
    throw new Error('Port 8010 is strictly forbidden!');
  }

  const gameUrl = `http://127.0.0.1:${port}/fullgame/index.html`;

  if (portFile) {
    await fsp.mkdir(path.dirname(portFile), { recursive: true });
    await fsp.writeFile(portFile, String(port), 'utf8');
  }

  if (!quiet) {
    console.log('');
    console.log('  ============================================================');
    console.log('   《影谷长卷》 四时入画 · 踏影寻灯 （十二关完整流程版）');
    console.log('  ============================================================');
    console.log(`   本地画卷服务已就绪 (端口 ${port} !== 8010)`);
    console.log(`   浏览器直达地址: ${gameUrl}`);
    console.log('   保持本窗口开启即可畅玩四季全卷；按 Ctrl + C 可收卷退出。');
    console.log('  ============================================================');
    console.log('');
  }

  if (!noOpen) {
    const browser = detectDesktopBrowser();
    if (browser) {
      if (!quiet) {
        console.log(`   正在通过 ${browser.name} 打开 1440×860 独立无边框画卷窗口...`);
      }
      const child = spawn(
        browser.exe,
        [`--app=${gameUrl}`, '--window-size=1440,860'],
        { detached: true, stdio: 'ignore' }
      );
      child.unref();
    } else if (process.platform === 'win32') {
      const child = spawn('cmd.exe', ['/c', 'start', '', gameUrl], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    }
  }

  return { server, port, url: gameUrl };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  startFullgameServer(opts).catch((err) => {
    console.error('[launch_server] 启动失败:', err);
    process.exit(1);
  });
}
