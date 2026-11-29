import fs from 'fs';
import path from 'path';
import {
  buildOfflineVoicePackZip,
  buildOfflineVoicesManifest,
  type OfflinePackKey,
} from '../src/server/offlineVoicePacks.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'public', 'offline-voices', 'manifest.json');
const RELEASES_DIR = path.join(ROOT_DIR, 'releases');

const manifest = buildOfflineVoicesManifest(ROOT_DIR);

if (manifest.totalFiles === 0) {
  throw new Error('No offline voice files were found in public/offline-voices/.');
}

fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(
  `[ok] Wrote ${path.relative(ROOT_DIR, MANIFEST_PATH)} (${manifest.totalFiles} files, ${(
    manifest.totalBytes /
    (1024 * 1024)
  ).toFixed(2)} MB)`
);

const shouldWriteZips = !process.argv.includes('--manifest-only');
if (shouldWriteZips) {
  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  const packs: OfflinePackKey[] = ['all', 'quentin', 'clara', 'miles', 'arthur'];
  for (const packKey of packs) {
    const result = buildOfflineVoicePackZip(packKey, ROOT_DIR);
    const outPath = path.join(RELEASES_DIR, result.filename);
    fs.writeFileSync(outPath, result.bytes);
    console.log(
      `[ok] Packaged ${path.relative(ROOT_DIR, outPath)} (${result.fileCount} voice files, ${(
        result.bytes.byteLength /
        (1024 * 1024)
      ).toFixed(2)} MB)`
    );
  }
}
