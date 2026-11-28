import fs from 'fs';
import path from 'path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ARTHUR_DIR = path.join(ROOT_DIR, 'offline_voices', 'arthur');

const REQUIRED_PATHS = [
  { label: 'Python 3.11 CUDA venv', target: path.join(ARTHUR_DIR, 'venv', 'Scripts', 'python.exe') },
  { label: 'F5-TTS worker script', target: path.join(ARTHUR_DIR, 'arthur_f5_worker.py') },
  { label: 'Arthur studio reference WAV', target: path.join(ARTHUR_DIR, 'arthur_ref.wav') },
  { label: 'Arthur reference transcript', target: path.join(ARTHUR_DIR, 'arthur_ref.txt') },
  { label: 'HuggingFace offline cache', target: path.join(ARTHUR_DIR, 'hf_cache', 'hub') },
];

for (const item of REQUIRED_PATHS) {
  if (!fs.existsSync(item.target)) {
    throw new Error(`Missing Arthur offline voice clone component (${item.label}): ${item.target}`);
  }
  console.log(`[ok] ${item.label}: ${item.target}`);
}

console.log('Arthur (Old Man · Aged Baritone · F5-TTS CUDA Clone) offline asset is verified and ready.');
