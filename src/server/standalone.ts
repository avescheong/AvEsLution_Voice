import { spawn, spawnSync } from 'child_process';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { EMBEDDED_DIST } from '../generated/embeddedDist.ts';
import { APP_VERSION } from '../utils/appVersion.ts';
import { createApiApp, isConfiguredKey } from './createApiApp.ts';
import { isArthurOfflineReady, registerEmbeddedAssetResolver } from './offlineArthurTts.ts';
import { registerOfflinePackEmbeddedAssetResolver } from './offlineVoicePacks.ts';

const STANDALONE_VERSION = APP_VERSION.replace(/^v/i, '');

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

function resolveBundleRoot(): string {
  const execDir = path.dirname(process.execPath);
  if (fs.existsSync(path.join(execDir, 'offline_voices'))) {
    return execDir;
  }
  if (fs.existsSync(path.join(process.cwd(), 'offline_voices'))) {
    return process.cwd();
  }
  return execDir;
}

function runStepOrThrow(
  bin: string,
  args: string[],
  label: string,
  cwd: string,
  extraEnv?: Record<string, string>
): void {
  const proc = spawnSync(bin, args, {
    cwd,
    stdio: 'inherit',
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
  });
  if (proc.status !== 0) {
    throw new Error(`${label} failed with exit code ${proc.status ?? 'unknown'}`);
  }
}

function detectCompatiblePython(): { bin: string; baseArgs: string[]; version: string } | null {
  const winLocalAppData = process.env.LOCALAPPDATA || '';
  const winSystemRoot = process.env.SystemRoot || 'C:\\Windows';
  const candidates: Array<{ bin: string; baseArgs: string[] }> =
    process.platform === 'win32'
      ? [
          { bin: 'py', baseArgs: ['-3.11'] },
          { bin: 'py', baseArgs: ['-3.12'] },
          { bin: 'py', baseArgs: ['-3.10'] },
          { bin: path.join(winSystemRoot, 'py.exe'), baseArgs: ['-3.11'] },
          ...(winLocalAppData
            ? [
                { bin: path.join(winLocalAppData, 'Programs', 'Python', 'Python311', 'python.exe'), baseArgs: [] },
                { bin: path.join(winLocalAppData, 'Programs', 'Python', 'Python312', 'python.exe'), baseArgs: [] },
                { bin: path.join(winLocalAppData, 'Programs', 'Python', 'Python310', 'python.exe'), baseArgs: [] },
              ]
            : []),
          { bin: 'python', baseArgs: [] },
        ]
      : [
          { bin: '/opt/homebrew/bin/python3.11', baseArgs: [] },
          { bin: '/opt/homebrew/bin/python3.12', baseArgs: [] },
          { bin: '/usr/local/bin/python3.11', baseArgs: [] },
          { bin: '/Library/Frameworks/Python.framework/Versions/3.11/bin/python3.11', baseArgs: [] },
          { bin: 'python3.11', baseArgs: [] },
          { bin: 'python3.12', baseArgs: [] },
          { bin: 'python3.10', baseArgs: [] },
          { bin: 'python3', baseArgs: [] },
          { bin: 'python', baseArgs: [] },
        ];

  for (const c of candidates) {
    const res = spawnSync(c.bin, [...c.baseArgs, '--version'], { encoding: 'utf8' });
    if (res.status === 0) {
      const ver = `${res.stdout ?? ''} ${res.stderr ?? ''}`.trim();
      if (/Python 3\.(10|11|12)\b/.test(ver)) {
        return { ...c, version: ver };
      }
    }
  }
  return null;
}

function tryAutoInstallPython(cwd: string): boolean {
  if (process.platform === 'win32') {
    const check = spawnSync('winget', ['--version'], { stdio: 'ignore' });
    if (check.status !== 0) return false;
    console.log('[auto] Python 3.10–3.12 not found. Installing Python 3.11 via winget...');
    const res = spawnSync(
      'winget',
      [
        'install',
        '-e',
        '--id',
        'Python.Python.3.11',
        '--accept-package-agreements',
        '--accept-source-agreements',
      ],
      { cwd, stdio: 'inherit' }
    );
    return res.status === 0;
  }
  if (process.platform === 'darwin') {
    const brewBin = fs.existsSync('/opt/homebrew/bin/brew') ? '/opt/homebrew/bin/brew' : 'brew';
    const check = spawnSync(brewBin, ['--version'], { stdio: 'ignore' });
    if (check.status !== 0) return false;
    console.log('[auto] Python 3.10–3.12 not found. Installing Python 3.11 via Homebrew...');
    const res = spawnSync(brewBin, ['install', 'python@3.11'], { cwd, stdio: 'inherit' });
    return res.status === 0;
  }
  return false;
}

async function runBuiltInOfflineEngineInstaller(autoInstallPython: boolean): Promise<void> {
  const bundleRoot = resolveBundleRoot();
  const engineDir = path.join(bundleRoot, 'offline_voices', 'engine');
  const venvDir = path.join(engineDir, 'venv');
  const hfCacheDir = path.join(engineDir, 'hf_cache');

  console.log('');
  console.log('==========================================================');
  console.log(`  AvESLuTion Voice v${STANDALONE_VERSION} — Offline Neural Engine Installer`);
  console.log(`  Target Folder : ${engineDir}`);
  console.log('  Installs      : Python venv + PyTorch (CUDA/MPS/CPU) + F5-TTS + Weights');
  console.log('==========================================================');
  console.log('');

  fs.mkdirSync(engineDir, { recursive: true });
  fs.mkdirSync(hfCacheDir, { recursive: true });

  const venvPython =
    process.platform === 'win32'
      ? path.join(venvDir, 'Scripts', 'python.exe')
      : path.join(venvDir, 'bin', 'python');

  if (!fs.existsSync(venvPython)) {
    let hostPy = detectCompatiblePython();
    if (!hostPy && autoInstallPython) {
      if (tryAutoInstallPython(bundleRoot)) {
        hostPy = detectCompatiblePython();
      }
    }
    if (!hostPy) {
      const hint =
        process.platform === 'darwin'
          ? 'Install Python 3.11 via Homebrew (`brew install python@3.11`) or https://www.python.org/downloads/macos/ then re-run Install-Offline-Engine.command.'
          : 'Install Python 3.11 (`winget install Python.Python.3.11` or https://www.python.org/downloads/windows/) then re-run Install-Offline-Engine.bat.';
      throw new Error(`Python 3.10–3.12 is required for F5-TTS. ${hint}`);
    }
    console.log(`[ok] Host Python detected: ${hostPy.bin} ${hostPy.baseArgs.join(' ')} (${hostPy.version})`);
    console.log(`1/4 Creating isolated Python virtual environment at ${venvDir}...`);
    runStepOrThrow(hostPy.bin, [...hostPy.baseArgs, '-m', 'venv', venvDir], 'python -m venv', bundleRoot);
  } else {
    console.log(`1/4 Reusing existing virtual environment at ${venvDir}.`);
  }

  console.log('2/4 Upgrading pip inside isolated virtual environment...');
  runStepOrThrow(venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip'], 'pip upgrade', bundleRoot);

  const isMac = process.platform === 'darwin';
  const hasCuda = !isMac && spawnSync('nvidia-smi', [], { stdio: 'ignore' }).status === 0;

  if (isMac) {
    const hwLabel = process.arch === 'arm64' ? 'Apple Silicon MPS GPU' : 'macOS Intel CPU';
    console.log(`3/4 Installing PyTorch (${hwLabel}) + F5-TTS 1.2.0...`);
    runStepOrThrow(venvPython, ['-m', 'pip', 'install', 'torch', 'torchaudio'], 'PyTorch install', bundleRoot);
  } else {
    const torchIndex = hasCuda
      ? 'https://download.pytorch.org/whl/cu124'
      : 'https://download.pytorch.org/whl/cpu';
    console.log(`3/4 Installing PyTorch (${hasCuda ? 'NVIDIA CUDA 12.4 GPU' : 'CPU'}) + F5-TTS 1.2.0...`);
    runStepOrThrow(
      venvPython,
      ['-m', 'pip', 'install', 'torch', 'torchaudio', '--index-url', torchIndex],
      'PyTorch install',
      bundleRoot
    );
  }

  runStepOrThrow(
    venvPython,
    ['-m', 'pip', 'install', 'f5-tts==1.2.0', 'soundfile>=0.12.1', 'vocos>=0.1.0'],
    'F5-TTS install',
    bundleRoot
  );

  console.log(`4/4 Pre-caching F5TTS_v1_Base + Vocos neural weights into ${hfCacheDir}...`);
  runStepOrThrow(
    venvPython,
    [
      '-c',
      'import torch; from f5_tts.api import F5TTS; dev = "cuda" if torch.cuda.is_available() else ("mps" if hasattr(torch.backends, "mps") and torch.backends.mps.is_available() else "cpu"); F5TTS(model="F5TTS_v1_Base", device=dev); print(f"Pre-cache complete on {dev}.")',
    ],
    'Pre-cache F5-TTS weights',
    bundleRoot,
    { HF_HOME: hfCacheDir, HF_HUB_DISABLE_SYMLINKS_WARNING: '1' }
  );

  console.log('');
  console.log('==========================================================');
  console.log('  [OK] Offline Neural Engine Installed & Ready!');
  console.log('  Unlimited offline custom voiceover is now enabled for:');
  console.log('  Quentin, Clara, Miles, Arthur, and your cloned voices.');
  console.log('  Launch AvESLuTion Voice to start generating offline.');
  console.log('==========================================================');
  console.log('');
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
  const args = process.argv.slice(2);
  if (args.includes('--install-engine') || args.includes('--setup-engine')) {
    await runBuiltInOfflineEngineInstaller(args.includes('--auto-python'));
    return;
  }

  loadSidecarEnv();
  const assetBodyResolver = (routePath: string) => getEmbeddedAsset(routePath)?.body ?? null;
  registerEmbeddedAssetResolver(assetBodyResolver);
  registerOfflinePackEmbeddedAssetResolver(assetBodyResolver);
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
  const installerHint =
    process.platform === 'darwin'
      ? 'Run Install-Offline-Engine.command to enable unlimited local F5-TTS'
      : 'Run Install-Offline-Engine.bat to enable unlimited local F5-TTS';

  console.log('');
  console.log('==========================================================');
  console.log(`  AvESLuTion Voice v${STANDALONE_VERSION} — Text to Audio Studio`);
  console.log(`  App URL : ${url}`);
  console.log(
    `  Offline : Quentin, Clara, Miles & Arthur (48 bilingual WAV clips embedded)${
      arthurOffline ? ' + F5-TTS Local Neural Engine Ready' : ''
    }`
  );
  if (!arthurOffline) {
    console.log(`  Tip     : ${installerHint}`);
  }
  console.log(
    `  API Key : ${
      hasEnvKey
        ? 'Loaded from .env'
        : 'Not configured (add in Settings inside the app, or place a .env file beside the binary)'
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
  console.error('Failed to launch AvESLuTion Voice:', err instanceof Error ? err.message : err);
  process.exit(1);
});
