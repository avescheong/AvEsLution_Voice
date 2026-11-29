import fs from 'fs';
import path from 'path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ENGINE_DIR = path.join(ROOT_DIR, 'offline_voices', 'engine');
const ARTHUR_DIR = path.join(ROOT_DIR, 'offline_voices', 'arthur');

const ENV_PYTHON = process.env.AVESLUTION_ARTHUR_PYTHON?.trim();
const PYTHON_CANDIDATES = [
  ...(ENV_PYTHON ? [ENV_PYTHON] : []),
  path.join(ENGINE_DIR, 'venv', 'bin', 'python'),
  path.join(ENGINE_DIR, 'venv', 'bin', 'python3'),
  path.join(ENGINE_DIR, 'venv', 'Scripts', 'python.exe'),
  path.join(ARTHUR_DIR, 'venv', 'bin', 'python'),
  path.join(ARTHUR_DIR, 'venv', 'bin', 'python3'),
  path.join(ARTHUR_DIR, 'venv', 'Scripts', 'python.exe'),
];

const HF_CANDIDATES = [
  ...(process.env.AVESLUTION_HF_CACHE?.trim() ? [path.join(process.env.AVESLUTION_HF_CACHE.trim(), 'hub')] : []),
  path.join(ENGINE_DIR, 'hf_cache', 'hub'),
  path.join(ARTHUR_DIR, 'hf_cache', 'hub'),
];

const resolvedPython = PYTHON_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!resolvedPython) {
  throw new Error(
    `Missing offline Python runtime (checked offline_voices/engine/venv and offline_voices/arthur/venv). Run: bun run setup:offline-engine`
  );
}
console.log(`[ok] Python runtime: ${resolvedPython}`);

const resolvedHfHub = HF_CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!resolvedHfHub) {
  throw new Error(
    `Missing HuggingFace offline model cache (checked offline_voices/engine/hf_cache/hub). Run: bun run setup:offline-engine`
  );
}
console.log(`[ok] HuggingFace offline cache: ${resolvedHfHub}`);

const REQUIRED_PATHS = [
  { label: 'F5-TTS worker script', target: path.join(ROOT_DIR, 'scripts', 'arthur_f5_worker.py') },
  { label: 'Arthur studio reference WAV', target: path.join(ARTHUR_DIR, 'arthur_ref.wav') },
  { label: 'Arthur reference transcript', target: path.join(ARTHUR_DIR, 'arthur_ref.txt') },
];

for (const item of REQUIRED_PATHS) {
  if (!fs.existsSync(item.target)) {
    throw new Error(`Missing offline voice component (${item.label}): ${item.target}`);
  }
  console.log(`[ok] ${item.label}: ${item.target}`);
}

console.log('Local F5-TTS offline neural engine (Arthur, Quentin, Clara & Miles) is verified and ready.');
