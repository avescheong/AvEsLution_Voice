import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ENGINE_DIR = path.join(ROOT_DIR, 'offline_voices', 'engine');
const VENV_DIR = path.join(ENGINE_DIR, 'venv');
const HF_CACHE_DIR = path.join(ENGINE_DIR, 'hf_cache');

function runOrThrow(
  bin: string,
  args: string[],
  label: string,
  extraEnv?: Record<string, string>
): void {
  const proc = spawnSync(bin, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
  });
  if (proc.status !== 0) {
    throw new Error(`${label} failed with exit code ${proc.status ?? 'unknown'}`);
  }
}

function findHostPython(): { bin: string; baseArgs: string[] } {
  const candidates: Array<{ bin: string; baseArgs: string[] }> =
    process.platform === 'win32'
      ? [
          { bin: 'py', baseArgs: ['-3.11'] },
          { bin: 'py', baseArgs: ['-3.12'] },
          { bin: 'py', baseArgs: ['-3.10'] },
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
    const check = spawnSync(c.bin, [...c.baseArgs, '--version'], {
      encoding: 'utf8',
    });
    if (check.status === 0) {
      const ver = `${check.stdout ?? ''} ${check.stderr ?? ''}`.trim();
      if (/Python 3\.(10|11|12)\b/.test(ver)) {
        console.log(`[ok] Host Python detected: ${c.bin} ${c.baseArgs.join(' ')} (${ver})`);
        return c;
      }
      console.warn(
        `[skip] Skipping ${c.bin} ${c.baseArgs.join(' ')} (${ver || 'no version output'}): F5-TTS requires Python 3.10–3.12.`
      );
    }
  }
  const installHint =
    process.platform === 'darwin'
      ? 'Install Python 3.11 via `brew install python@3.11` or python.org, then re-run `bun run setup:offline-engine`.'
      : 'Install Python 3.11 (e.g. `winget install Python.Python.3.11`), then re-run `bun run setup:offline-engine`.';
  throw new Error(`Python 3.10–3.12 was not found on PATH. ${installHint}`);
}

function hasNvidiaGpu(): boolean {
  if (process.platform === 'darwin') return false;
  const res = spawnSync('nvidia-smi', [], { stdio: 'ignore' });
  return res.status === 0;
}

fs.mkdirSync(ENGINE_DIR, { recursive: true });
fs.mkdirSync(HF_CACHE_DIR, { recursive: true });

const venvPython =
  process.platform === 'win32'
    ? path.join(VENV_DIR, 'Scripts', 'python.exe')
    : path.join(VENV_DIR, 'bin', 'python');

if (!fs.existsSync(venvPython)) {
  const hostPy = findHostPython();
  console.log(`1/5 Creating isolated virtual environment at ${VENV_DIR}...`);
  runOrThrow(hostPy.bin, [...hostPy.baseArgs, '-m', 'venv', VENV_DIR], 'python -m venv');
} else {
  console.log(`1/5 Reusing existing virtual environment at ${VENV_DIR}.`);
}

console.log('2/5 Upgrading pip...');
runOrThrow(venvPython, ['-m', 'pip', 'install', '--upgrade', 'pip'], 'pip upgrade');

const isMac = process.platform === 'darwin';
const useCuda = hasNvidiaGpu();

if (isMac) {
  const hwLabel = process.arch === 'arm64' ? 'Apple Silicon MPS GPU' : 'macOS Intel CPU';
  console.log(`3/5 Installing PyTorch (${hwLabel}) & F5-TTS...`);
  runOrThrow(venvPython, ['-m', 'pip', 'install', 'torch', 'torchaudio'], 'PyTorch install');
} else {
  const torchIndex = useCuda
    ? 'https://download.pytorch.org/whl/cu124'
    : 'https://download.pytorch.org/whl/cpu';
  console.log(`3/5 Installing PyTorch (${useCuda ? 'CUDA 12.4 GPU' : 'CPU'}) & F5-TTS...`);
  runOrThrow(
    venvPython,
    ['-m', 'pip', 'install', 'torch', 'torchaudio', '--index-url', torchIndex],
    'PyTorch install'
  );
}
runOrThrow(
  venvPython,
  ['-m', 'pip', 'install', 'f5-tts==1.2.0', 'soundfile>=0.12.1', 'vocos>=0.1.0'],
  'F5-TTS install'
);

console.log(`4/5 Pre-caching F5TTS_v1_Base + Vocos weights into ${HF_CACHE_DIR}...`);
runOrThrow(
  venvPython,
  [
    '-c',
    'import torch; from f5_tts.api import F5TTS; dev = "cuda" if torch.cuda.is_available() else ("mps" if hasattr(torch.backends, "mps") and torch.backends.mps.is_available() else "cpu"); F5TTS(model="F5TTS_v1_Base", device=dev); print(f"Pre-cache complete on {dev}.")',
  ],
  'Pre-cache F5-TTS weights',
  { HF_HOME: HF_CACHE_DIR, HF_HUB_DISABLE_SYMLINKS_WARNING: '1' }
);

console.log('');
console.log('5/5 Verifying offline engine paths and stems...');
runOrThrow(
  process.execPath,
  ['run', path.join(ROOT_DIR, 'scripts', 'install-arthur-offline.ts')],
  'Offline engine verification'
);

console.log('');
console.log('Done! Offline neural synthesis is now ready for Arthur, Quentin, Clara & Miles.');
console.log('Run `bun run setup:arthur-offline` anytime to verify.');
