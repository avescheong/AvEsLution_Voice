import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { computeCrc32, type ZipEntryInput } from '../src/utils/zipBuilder.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const RELEASES_DIR = path.join(ROOT_DIR, 'releases');

function readPackageVersion(): string {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  return pkg.version?.trim() || '1.0.0';
}

function resolveReleaseTag(): string {
  const tagFlagIdx = process.argv.indexOf('--tag');
  if (tagFlagIdx !== -1 && process.argv[tagFlagIdx + 1]) {
    const raw = process.argv[tagFlagIdx + 1].trim();
    return raw.startsWith('v') ? raw : `v${raw}`;
  }
  return `v${readPackageVersion()}`;
}

function runOrThrow(cmd: string[], label: string): void {
  const [bin, ...args] = cmd;
  const proc = spawnSync(bin, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  if (proc.status !== 0) {
    throw new Error(`${label} failed with exit code ${proc.status ?? 'unknown'}`);
  }
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: ((year - 1980) << 9) | (month << 5) | day,
  };
}

/**
 * Builds a PKZIP archive using raw DEFLATE (method 8) when it shrinks payloads,
 * or Store (method 0) otherwise, keeping large binaries like AvESLuTion_Voice.exe compact.
 */
function buildDeflatedZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = entries.map((entry) => {
    const cleanPath = entry.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanPath);
    const crc = computeCrc32(entry.data);
    const deflated = zlib.deflateRawSync(entry.data, { level: 6 });
    const useDeflate = deflated.byteLength < entry.data.byteLength;
    const payload = useDeflate
      ? new Uint8Array(deflated.buffer, deflated.byteOffset, deflated.byteLength)
      : entry.data;
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime ?? new Date());
    return {
      nameBytes,
      method: useDeflate ? 8 : 0,
      uncompressedSize: entry.data.byteLength,
      payload,
      crc,
      dosTime,
      dosDate,
    };
  });

  let localSectionSize = 0;
  let centralDirSize = 0;
  for (const item of prepared) {
    localSectionSize += 30 + item.nameBytes.length + item.payload.length;
    centralDirSize += 46 + item.nameBytes.length;
  }

  const out = new Uint8Array(localSectionSize + centralDirSize + 22);
  const view = new DataView(out.buffer);
  let offset = 0;
  const localOffsets: number[] = [];

  for (const item of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, item.method, true);
    view.setUint16(offset + 10, item.dosTime, true);
    view.setUint16(offset + 12, item.dosDate, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.payload.length, true);
    view.setUint32(offset + 22, item.uncompressedSize, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(item.nameBytes, offset + 30);
    offset += 30 + item.nameBytes.length;
    out.set(item.payload, offset);
    offset += item.payload.length;
  }

  const centralDirOffset = offset;
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, item.method, true);
    view.setUint16(offset + 12, item.dosTime, true);
    view.setUint16(offset + 14, item.dosDate, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.payload.length, true);
    view.setUint32(offset + 24, item.uncompressedSize, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0x20, true);
    view.setUint32(offset + 42, localOffsets[i], true);
    out.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.length;
  }

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}

function packageWindowsPortableZip(tag: string): string {
  const exePath = path.join(ROOT_DIR, 'AvESLuTion_Voice.exe');
  if (!fs.existsSync(exePath)) {
    throw new Error('AvESLuTion_Voice.exe not found. Run `bun run build:exe` first.');
  }

  const folderRoot = `AvESLuTion-Voice-${tag}`;
  const includeFiles = [
    'AvESLuTion_Voice.exe',
    'LICENSE',
    'README.md',
    'agent.md',
    'HANDOVER_CURRENT.md',
    'DRIVE_MANIFEST.json',
    'requirements.txt',
    '.env.example',
    'shared/expression_tags.json',
    'scripts/vo_cli.py',
    'scripts/vo_dsp.py',
    'scripts/vo_onnx_engine.py',
    'scripts/prepare_onnx_models.py',
    '01_Inputs/sample_job.json',
    '03_Models/reassemble_models.py',
    'offline_voices/README.md',
    'offline_voices/arthur/arthur_ref.wav',
    'offline_voices/arthur/arthur_ref.txt',
    'offline_voices/arthur/arthur_ref_zh.wav',
    'offline_voices/arthur/arthur_ref_zh.txt',
    'offline_voices/quentin/quentin_ref.wav',
    'offline_voices/quentin/quentin_ref.txt',
    'offline_voices/quentin/quentin_ref_zh.wav',
    'offline_voices/quentin/quentin_ref_zh.txt',
    'offline_voices/clara/clara_ref.wav',
    'offline_voices/clara/clara_ref.txt',
    'offline_voices/clara/clara_ref_zh.wav',
    'offline_voices/clara/clara_ref_zh.txt',
    'offline_voices/miles/miles_ref.wav',
    'offline_voices/miles/miles_ref.txt',
    'offline_voices/miles/miles_ref_zh.wav',
    'offline_voices/miles/miles_ref_zh.txt',
  ];

  const entries: ZipEntryInput[] = [];
  for (const relPath of includeFiles) {
    const absPath = path.join(ROOT_DIR, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Required release file missing: ${relPath}`);
    }
    const raw = fs.readFileSync(absPath);
    const stat = fs.statSync(absPath);
    entries.push({
      path: `${folderRoot}/${relPath}`,
      data: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
      mtime: stat.mtime,
    });
  }

  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  const zipFilename = `AvESLuTion-Voice-${tag}-win-x64.zip`;
  const zipPath = path.join(RELEASES_DIR, zipFilename);
  const archive = buildDeflatedZipArchive(entries);
  fs.writeFileSync(zipPath, archive);
  const mb = (archive.byteLength / (1024 * 1024)).toFixed(2);
  console.log(`[ok] Packaged releases/${zipFilename} (${entries.length} files, ${mb} MB)`);
  return zipPath;
}

function writeSha256Sums(): void {
  const names = fs
    .readdirSync(RELEASES_DIR)
    .filter((name) => name !== 'SHA256SUMS.txt' && fs.statSync(path.join(RELEASES_DIR, name)).isFile())
    .sort();
  const lines = names.map((name) => {
    const bytes = fs.readFileSync(path.join(RELEASES_DIR, name));
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    return `${digest}  ${name}`;
  });
  const sumsPath = path.join(RELEASES_DIR, 'SHA256SUMS.txt');
  fs.writeFileSync(sumsPath, lines.join('\n') + '\n', 'utf8');
  console.log(`[ok] Wrote releases/SHA256SUMS.txt (${names.length} artifacts)`);
}

const tag = resolveReleaseTag();
const exeBundleOnly = process.argv.includes('--exe-bundle-only');
const skipExeBuild = process.argv.includes('--skip-exe-build');

fs.mkdirSync(RELEASES_DIR, { recursive: true });

if (exeBundleOnly) {
  packageWindowsPortableZip(tag);
} else {
  console.log(`Packaging full AvESLuTion Voice ${tag} release...`);
  runOrThrow([process.execPath, 'run', path.join(ROOT_DIR, 'scripts', 'package-offline-voices.ts')], 'package-offline-voices');

  const manifestSrc = path.join(ROOT_DIR, 'public', 'offline-voices', 'manifest.json');
  const manifestDest = path.join(RELEASES_DIR, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);

  const builtAllZip = path.join(RELEASES_DIR, 'AvESLuTion-Voice-Offline-Voices-All.zip');
  const trackedAllZip = path.join(ROOT_DIR, 'offline_voices', 'AvESLuTion-Voice-Offline-Voices-All.zip');
  if (fs.existsSync(builtAllZip)) {
    fs.copyFileSync(builtAllZip, trackedAllZip);
  }

  const rootExe = path.join(ROOT_DIR, 'AvESLuTion_Voice.exe');
  if (!skipExeBuild || !fs.existsSync(rootExe)) {
    runOrThrow([process.execPath, 'run', path.join(ROOT_DIR, 'scripts', 'build-exe.ts')], 'build-exe');
  }

  fs.copyFileSync(rootExe, path.join(RELEASES_DIR, 'AvESLuTion_Voice.exe'));
  packageWindowsPortableZip(tag);
  writeSha256Sums();
  console.log(`\nRelease ${tag} ready inside ${RELEASES_DIR}`);
}
