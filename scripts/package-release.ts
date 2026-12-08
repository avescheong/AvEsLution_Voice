import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { computeCrc32, type ZipEntryInput } from '../src/utils/zipBuilder.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const RELEASES_DIR = path.join(ROOT_DIR, 'releases');

interface ReleaseZipEntry extends ZipEntryInput {
  executable?: boolean;
}

function getFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1].trim();
  }
  return undefined;
}

function readPackageVersion(): string {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  return pkg.version?.trim() || '1.1.2';
}

function resolveReleaseTag(): string {
  const raw = getFlagValue('--tag');
  if (raw) {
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
 * or Store (method 0) otherwise. Uses Windows-safe attributes (0x20) for Windows
 * bundles and UNIX POSIX modes (0o100755 / 0o100644) for macOS bundles so Finder
 * and `unzip` preserve executable bits on AvESLuTion_Voice and *.command scripts.
 */
function buildDeflatedZipArchive(
  entries: ReleaseZipEntry[],
  options: { unixPermissions?: boolean } = {}
): Uint8Array {
  const useUnixPerms = Boolean(options.unixPermissions);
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
    const posixMode = entry.executable ? 0o100755 : 0o100644;
    const externalAttr = useUnixPerms ? ((posixMode << 16) >>> 0) | 0x20 : 0x20;
    return {
      nameBytes,
      method: useDeflate ? 8 : 0,
      uncompressedSize: entry.data.byteLength,
      payload,
      crc,
      dosTime,
      dosDate,
      externalAttr,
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
  const versionMadeBy = useUnixPerms ? (3 << 8) | 20 : 20;
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, versionMadeBy, true);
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
    view.setUint32(offset + 38, item.externalAttr, true);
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

const SHARED_PORTABLE_FILES = [
  'LICENSE',
  'README.md',
  'agent.md',
  'HANDOVER_CURRENT.md',
  'DRIVE_MANIFEST.json',
  'requirements.txt',
  '.env.example',
  'shared/expression_tags.json',
  'scripts/arthur_f5_worker.py',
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

function createWindowsLaunchers(): Array<{ name: string; content: string }> {
  const startBat = [
    '@echo off',
    'title AvESLuTion Voice — Text to Audio Studio',
    'cd /d "%~dp0"',
    '"%~dp0AvESLuTion_Voice.exe"',
    '',
  ].join('\r\n');

  const installBat = [
    '@echo off',
    'title AvESLuTion Voice — 1-Click Offline Neural Engine Installer',
    'cd /d "%~dp0"',
    'echo.',
    'echo Starting automatic PyTorch + Local F5-TTS Neural Engine installer...',
    'echo (Zero Bun/Node required. Installs isolated Python venv + weights inside offline_voices\\engine\\)',
    'echo.',
    '"%~dp0AvESLuTion_Voice.exe" --install-engine --auto-python',
    'echo.',
    'if %ERRORLEVEL% NEQ 0 (',
    '  echo [ERROR] Installation did not finish. Review the message above and try again.',
    ') else (',
    '  echo [READY] You can now double-click AvESLuTion_Voice.exe for unlimited offline voiceover!',
    ')',
    'pause',
    '',
  ].join('\r\n');

  return [
    { name: 'Start-AvESLuTion-Voice.bat', content: startBat },
    { name: 'Install-Offline-Engine.bat', content: installBat },
  ];
}

function createMacLaunchers(): Array<{ name: string; content: string }> {
  const startCmd = [
    '#!/bin/bash',
    'set -euo pipefail',
    'DIR="$(cd "$(dirname "$0")" && pwd)"',
    'cd "$DIR"',
    'xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true',
    'chmod +x "$DIR/AvESLuTion_Voice"',
    'exec "$DIR/AvESLuTion_Voice"',
    '',
  ].join('\n');

  const installCmd = [
    '#!/bin/bash',
    'set -u',
    'DIR="$(cd "$(dirname "$0")" && pwd)"',
    'cd "$DIR"',
    'xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true',
    'chmod +x "$DIR/AvESLuTion_Voice"',
    'echo ""',
    'echo "Starting automatic PyTorch (Apple MPS / CPU) + Local F5-TTS Neural Engine installer..."',
    'echo "(Zero Bun/Node required. Installs isolated Python venv + weights inside offline_voices/engine/)"',
    'echo ""',
    '"$DIR/AvESLuTion_Voice" --install-engine --auto-python',
    'STATUS=$?',
    'echo ""',
    'if [ "$STATUS" -ne 0 ]; then',
    '  echo "[ERROR] Installation did not finish. Review the message above and re-run."',
    'else',
    '  echo "[READY] Double-click Start-AvESLuTion-Voice.command for unlimited offline voiceover!"',
    'fi',
    'read -r -p "Press Enter to close this window..." _',
    '',
  ].join('\n');

  return [
    { name: 'Start-AvESLuTion-Voice.command', content: startCmd },
    { name: 'Install-Offline-Engine.command', content: installCmd },
  ];
}

function packagePortableZip(params: {
  tag: string;
  platform: 'win' | 'mac';
  arch: 'x64' | 'arm64';
  binaryPath?: string;
}): string {
  const isMac = params.platform === 'mac';
  const binaryFilename = isMac ? 'AvESLuTion_Voice' : 'AvESLuTion_Voice.exe';
  const resolvedBinary = params.binaryPath
    ? path.isAbsolute(params.binaryPath)
      ? params.binaryPath
      : path.join(ROOT_DIR, params.binaryPath)
    : path.join(ROOT_DIR, binaryFilename);

  if (!fs.existsSync(resolvedBinary)) {
    const buildHint = isMac ? 'bun run build:mac' : 'bun run build:exe';
    throw new Error(`${binaryFilename} not found at ${resolvedBinary}. Run \`${buildHint}\` first.`);
  }

  const folderRoot = `AvESLuTion-Voice-${params.tag}`;
  const entries: ReleaseZipEntry[] = [];

  // 1. Main standalone executable
  const binRaw = fs.readFileSync(resolvedBinary);
  const binStat = fs.statSync(resolvedBinary);
  entries.push({
    path: `${folderRoot}/${binaryFilename}`,
    data: new Uint8Array(binRaw.buffer, binRaw.byteOffset, binRaw.byteLength),
    mtime: binStat.mtime,
    executable: isMac,
  });

  // 2. Platform 1-click launchers & auto-installer scripts
  const encoder = new TextEncoder();
  const launchers = isMac ? createMacLaunchers() : createWindowsLaunchers();
  for (const launcher of launchers) {
    entries.push({
      path: `${folderRoot}/${launcher.name}`,
      data: encoder.encode(launcher.content),
      mtime: new Date(),
      executable: isMac,
    });
  }

  // 3. Shared scripts, F5-TTS worker, CLI, stems, and docs
  for (const relPath of SHARED_PORTABLE_FILES) {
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
      executable: isMac && relPath.endsWith('.py'),
    });
  }

  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  const platSlug = isMac ? `macos-${params.arch}` : `win-${params.arch}`;
  const zipFilename = `AvESLuTion-Voice-${params.tag}-${platSlug}.zip`;
  const zipPath = path.join(RELEASES_DIR, zipFilename);
  const archive = buildDeflatedZipArchive(entries, { unixPermissions: isMac });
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
const rawPlatform = (getFlagValue('--platform') ?? (process.platform === 'darwin' ? 'mac' : 'win')).toLowerCase();
const platform: 'win' | 'mac' = rawPlatform === 'mac' || rawPlatform === 'darwin' ? 'mac' : 'win';
const defaultArch: 'x64' | 'arm64' = platform === 'mac' && process.arch === 'arm64' ? 'arm64' : 'x64';
const rawArch = (getFlagValue('--arch') ?? defaultArch).toLowerCase();
const arch: 'x64' | 'arm64' = rawArch === 'arm64' ? 'arm64' : 'x64';
const customBinary = getFlagValue('--binary');
const exeBundleOnly = process.argv.includes('--exe-bundle-only');
const skipExeBuild = process.argv.includes('--skip-exe-build');

fs.mkdirSync(RELEASES_DIR, { recursive: true });

if (exeBundleOnly) {
  packagePortableZip({ tag, platform, arch, binaryPath: customBinary });
} else {
  console.log(`Packaging full AvESLuTion Voice ${tag} release (${platform}-${arch})...`);
  runOrThrow([process.execPath, 'run', path.join(ROOT_DIR, 'scripts', 'package-offline-voices.ts')], 'package-offline-voices');

  const manifestSrc = path.join(ROOT_DIR, 'public', 'offline-voices', 'manifest.json');
  const manifestDest = path.join(RELEASES_DIR, 'manifest.json');
  fs.copyFileSync(manifestSrc, manifestDest);

  const builtAllZip = path.join(RELEASES_DIR, 'AvESLuTion-Voice-Offline-Voices-All.zip');
  const trackedAllZip = path.join(ROOT_DIR, 'offline_voices', 'AvESLuTion-Voice-Offline-Voices-All.zip');
  if (fs.existsSync(builtAllZip)) {
    fs.copyFileSync(builtAllZip, trackedAllZip);
  }

  const binName = platform === 'mac' ? 'AvESLuTion_Voice' : 'AvESLuTion_Voice.exe';
  const rootBin = customBinary ? path.resolve(ROOT_DIR, customBinary) : path.join(ROOT_DIR, binName);
  if (!skipExeBuild || !fs.existsSync(rootBin)) {
    const buildArgs = [
      process.execPath,
      'run',
      path.join(ROOT_DIR, 'scripts', 'build-exe.ts'),
      '--platform',
      platform,
      '--outfile',
      rootBin,
    ];
    if (platform === 'mac') {
      buildArgs.push('--target', arch === 'arm64' ? 'bun-darwin-arm64' : 'bun-darwin-x64');
    }
    runOrThrow(buildArgs, 'build-exe');
  }

  if (platform === 'win') {
    fs.copyFileSync(rootBin, path.join(RELEASES_DIR, 'AvESLuTion_Voice.exe'));
  }
  packagePortableZip({ tag, platform, arch, binaryPath: rootBin });
  writeSha256Sums();
  console.log(`\nRelease ${tag} ready inside ${RELEASES_DIR}`);
}
