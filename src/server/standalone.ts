import { spawn } from 'child_process';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { EMBEDDED_DIST } from '../generated/embeddedDist.ts';
import { createApiApp, isConfiguredKey } from './createApiApp.ts';
import { isArthurOfflineReady, registerEmbeddedAssetResolver } from './offlineArthurTts.ts';

function loadSidecarEnv(): void {
  const candidates = Array.from(
    new Set([
      path.join(path.dirname(process.execPath), '.env'),
      path.join(process.cwd(), '.env'),
    ])
  );
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

const bufferCache = new Map<string, Buffer>();

function getEmbeddedAsset(routePath: string): {
  contentType: string;
  body: Buffer;
  cacheControl: string;
} | null {
  const entry = EMBEDDED_DIST[routePath];
  if (!entry) return null;
  let body = bufferCache.get(routePath);
  if (!body) {
    body = Buffer.from(entry.base64, 'base64');
    bufferCache.set(routePath, body);
  }
  const isImmutableAsset = routePath.startsWith('/assets/');
  return {
    contentType: entry.contentType,
    body,
    cacheControl: isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
}

function tryListen(app: express.Express, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.once('error', (err) => reject(err));
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve(boundPort);
    });
  });
}

async function listenWithFallback(app: express.Express, preferredPort: number): Promise<number> {
  for (let offset = 0; offset <= 10; offset++) {
    const candidate = preferredPort + offset;
    try {
      return await tryListen(app, candidate);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EADDRINUSE') throw err;
    }
  }
  return tryListen(app, 0);
}

function openDefaultBrowser(url: string): void {
  if (process.env.NO_OPEN_BROWSER === '1') return;
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // User can open the printed URL manually if auto-launch fails
  }
}

async function startStandalone(): Promise<void> {
  loadSidecarEnv();
  registerEmbeddedAssetResolver((routePath) => getEmbeddedAsset(routePath)?.body ?? null);
  const app = createApiApp();

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(req.path || '/');
    } catch {
      decodedPath = '/';
    }

    const normalizedPath = decodedPath === '/' ? '/index.html' : decodedPath;
    const asset =
      getEmbeddedAsset(normalizedPath) ??
      getEmbeddedAsset(normalizedPath.replace(/\/+$/, '') + '/index.html') ??
      getEmbeddedAsset('/index.html');

    if (!asset) {
      res.status(404).send('App bundle is missing index.html.');
      return;
    }

    res.setHeader('Content-Type', asset.contentType);
    res.setHeader('Cache-Control', asset.cacheControl);
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(asset.body);
  });

  const preferredPort = Number(process.env.PORT) || 3000;
  const boundPort = await listenWithFallback(app, preferredPort);
  const url = `http://localhost:${boundPort}`;
  const hasEnvKey = isConfiguredKey(process.env.GEMINI_API_KEY);
  const arthurOffline = isArthurOfflineReady();

  console.log('');
  console.log('==========================================================');
  console.log('  AvESLuTion Voice — Text to Audio Studio');
  console.log(`  App URL : ${url}`);
  console.log(
    `  Offline : Quentin, Clara & Miles (36 bilingual WAV clips embedded)${
      arthurOffline
        ? ' + Arthur (F5-TTS Clone Ready)'
        : ' · Optional Arthur F5-TTS not found'
    }`
  );
  console.log(
    `  API Key : ${
      hasEnvKey
        ? 'Loaded from .env'
        : 'Not configured (add in Settings inside the app, or place a .env file beside AvESLuTion_Voice.exe)'
    }`
  );
  console.log('----------------------------------------------------------');
  console.log('  Keep this window open while using the app.');
  console.log('  Press Ctrl+C or close this window to stop.');
  console.log('==========================================================');
  console.log('');

  openDefaultBrowser(url);
}

startStandalone().catch((err) => {
  console.error('Failed to launch AvESLuTion Voice:', err);
  process.exit(1);
});
