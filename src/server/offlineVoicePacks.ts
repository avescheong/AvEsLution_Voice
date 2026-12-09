import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  OFFLINE_ARTHUR_CLIPS,
  OFFLINE_FEMALE_CLIPS,
  OFFLINE_MALE_CLIPS,
  OFFLINE_QUENTIN_CLIPS,
  type OfflineStyleClip,
} from '../utils/offlineTts.ts';
import { buildZipArchive, type ZipEntryInput } from '../utils/zipBuilder.ts';

export type OfflinePackKey = 'all' | 'quentin' | 'clara' | 'miles' | 'arthur';

export interface OfflinePackFileEntry {
  filename: string;
  repoPath: string;
  publicUrl?: string;
  kind: 'style-clip' | 'reference-stem' | 'transcript';
  voiceKey: 'quentin' | 'clara' | 'miles' | 'arthur';
  language?: 'en' | 'zh';
  styleId?: string;
  title?: string;
  bytes: number;
  sha256: string;
}

export interface OfflinePackSummary {
  key: 'quentin' | 'clara' | 'miles' | 'arthur';
  voiceId: 'OfflineQuentin' | 'OfflineFemale' | 'OfflineMale' | 'ElderMan';
  name: string;
  subtitle: string;
  clipCount: number;
  stemCount: number;
  totalBytes: number;
  files: OfflinePackFileEntry[];
}

export interface OfflineVoicesManifest {
  brand: 'AvESLuTion Voice';
  schemaVersion: 1;
  generatedAt: string;
  totalFiles: number;
  totalBytes: number;
  packs: OfflinePackSummary[];
}

let embeddedPackAssetResolver: ((routePath: string) => Buffer | null) | null = null;

export function registerOfflinePackEmbeddedAssetResolver(
  resolver: (routePath: string) => Buffer | null
): void {
  embeddedPackAssetResolver = resolver;
}

function readStyleClipBytes(rootDir: string, clipUrl: string, filename: string): {
  data: Buffer;
  mtime?: Date;
} | null {
  const absPath = path.join(rootDir, 'public', 'offline-voices', filename);
  if (fs.existsSync(absPath)) {
    return { data: fs.readFileSync(absPath), mtime: fs.statSync(absPath).mtime };
  }
  const embedded = embeddedPackAssetResolver?.(clipUrl) ?? null;
  if (embedded && embedded.byteLength > 0) {
    return { data: embedded };
  }
  return null;
}

function resolveProjectRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(import.meta.dirname, '..', '..'),
    path.dirname(process.execPath),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'public', 'offline-voices'))) {
      return dir;
    }
  }
  return process.cwd();
}

function sha256Hex(buffer: Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function collectStyleClips(
  rootDir: string,
  voiceKey: 'quentin' | 'clara' | 'miles' | 'arthur',
  clips: OfflineStyleClip[]
): OfflinePackFileEntry[] {
  const results: OfflinePackFileEntry[] = [];
  for (const clip of clips) {
    const filename = path.basename(clip.url);
    const loaded = readStyleClipBytes(rootDir, clip.url, filename);
    if (!loaded) continue;
    const data = loaded.data;
    results.push({
      filename,
      repoPath: `public/offline-voices/${filename}`,
      publicUrl: clip.url,
      kind: 'style-clip',
      voiceKey,
      language: clip.language,
      styleId: clip.styleId,
      title: clip.title,
      bytes: data.byteLength,
      sha256: sha256Hex(data),
    });
  }
  return results;
}

function collectVoiceReferenceStems(
  rootDir: string,
  voiceKey: 'quentin' | 'clara' | 'miles' | 'arthur',
  displayName: string
): OfflinePackFileEntry[] {
  const stemDir = path.join(rootDir, 'offline_voices', voiceKey);
  if (!fs.existsSync(stemDir)) return [];

  const stemSpecs: Array<{
    filename: string;
    language: 'en' | 'zh';
    kind: 'reference-stem' | 'transcript';
    title: string;
  }> = [
    {
      filename: `${voiceKey}_ref.wav`,
      language: 'en',
      kind: 'reference-stem',
      title: `${displayName} Studio Reference Stem (English)`,
    },
    {
      filename: `${voiceKey}_ref.txt`,
      language: 'en',
      kind: 'transcript',
      title: `${displayName} Reference Transcript (English)`,
    },
    {
      filename: `${voiceKey}_ref_zh.wav`,
      language: 'zh',
      kind: 'reference-stem',
      title: `${displayName} Studio Reference Stem (Mandarin Chinese)`,
    },
    {
      filename: `${voiceKey}_ref_zh.txt`,
      language: 'zh',
      kind: 'transcript',
      title: `${displayName} Reference Transcript (Mandarin Chinese)`,
    },
  ];

  const results: OfflinePackFileEntry[] = [];
  for (const spec of stemSpecs) {
    const absPath = path.join(stemDir, spec.filename);
    if (!fs.existsSync(absPath)) continue;
    const data = fs.readFileSync(absPath);
    results.push({
      filename: spec.filename,
      repoPath: `offline_voices/${voiceKey}/${spec.filename}`,
      kind: spec.kind,
      voiceKey,
      language: spec.language,
      title: spec.title,
      bytes: data.byteLength,
      sha256: sha256Hex(data),
    });
  }
  return results;
}

export function buildOfflineVoicesManifest(rootDir = resolveProjectRoot()): OfflineVoicesManifest {
  const quentinClips = collectStyleClips(rootDir, 'quentin', OFFLINE_QUENTIN_CLIPS);
  const quentinStems = collectVoiceReferenceStems(rootDir, 'quentin', 'Quentin');
  const claraClips = collectStyleClips(rootDir, 'clara', OFFLINE_FEMALE_CLIPS);
  const claraStems = collectVoiceReferenceStems(rootDir, 'clara', 'Clara');
  const milesClips = collectStyleClips(rootDir, 'miles', OFFLINE_MALE_CLIPS);
  const milesStems = collectVoiceReferenceStems(rootDir, 'miles', 'Miles');
  const arthurClips = collectStyleClips(rootDir, 'arthur', OFFLINE_ARTHUR_CLIPS);
  const arthurStems = collectVoiceReferenceStems(rootDir, 'arthur', 'Arthur');

  const packs: OfflinePackSummary[] = [
    {
      key: 'quentin',
      voiceId: 'OfflineQuentin',
      name: 'Quentin — Cloned Narrator & Educator',
      subtitle: 'Warm Baritone · EN & ZH · 6 Narrator Styles + EN/ZH Reference Stems',
      clipCount: quentinClips.length,
      stemCount: quentinStems.length,
      totalBytes: [...quentinClips, ...quentinStems].reduce((sum, f) => sum + f.bytes, 0),
      files: [...quentinClips, ...quentinStems],
    },
    {
      key: 'clara',
      voiceId: 'OfflineFemale',
      name: 'Clara — Offline Female (Remastered)',
      subtitle: 'Warm, Articulate, Silky Midrange · EN & ZH · 6 Narrator Styles + EN/ZH Reference Stems',
      clipCount: claraClips.length,
      stemCount: claraStems.length,
      totalBytes: [...claraClips, ...claraStems].reduce((sum, f) => sum + f.bytes, 0),
      files: [...claraClips, ...claraStems],
    },
    {
      key: 'miles',
      voiceId: 'OfflineMale',
      name: 'Miles — Offline Male',
      subtitle: 'Bright, Lively, Clear Resonance · EN & ZH · 6 Narrator Styles + EN/ZH Reference Stems',
      clipCount: milesClips.length,
      stemCount: milesStems.length,
      totalBytes: [...milesClips, ...milesStems].reduce((sum, f) => sum + f.bytes, 0),
      files: [...milesClips, ...milesStems],
    },
    {
      key: 'arthur',
      voiceId: 'ElderMan',
      name: 'Arthur — Old Man · Aged Baritone',
      subtitle: 'Seasoned Gravitas & Raspy Authority · EN & ZH · 6 Narrator Styles + EN/ZH Reference Stems',
      clipCount: arthurClips.length,
      stemCount: arthurStems.length,
      totalBytes: [...arthurClips, ...arthurStems].reduce((sum, f) => sum + f.bytes, 0),
      files: [...arthurClips, ...arthurStems],
    },
  ];

  const totalFiles = packs.reduce((sum, p) => sum + p.files.length, 0);
  const totalBytes = packs.reduce((sum, p) => sum + p.totalBytes, 0);

  return {
    brand: 'AvESLuTion Voice',
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    totalFiles,
    totalBytes,
    packs,
  };
}

export function isOfflinePackKey(value: unknown): value is OfflinePackKey {
  return (
    value === 'all' ||
    value === 'quentin' ||
    value === 'clara' ||
    value === 'miles' ||
    value === 'arthur'
  );
}

export function getOfflinePackArchiveFilename(packKey: OfflinePackKey): string {
  switch (packKey) {
    case 'quentin':
      return 'AvESLuTion-Voice-Offline-Quentin.zip';
    case 'clara':
      return 'AvESLuTion-Voice-Offline-Clara.zip';
    case 'miles':
      return 'AvESLuTion-Voice-Offline-Miles.zip';
    case 'arthur':
      return 'AvESLuTion-Voice-Offline-Arthur.zip';
    default:
      return 'AvESLuTion-Voice-Offline-Voices-All.zip';
  }
}

export function buildOfflineVoicePackZip(
  packKey: OfflinePackKey,
  rootDir = resolveProjectRoot()
): { filename: string; bytes: Uint8Array; fileCount: number; manifest: OfflineVoicesManifest } {
  const manifest = buildOfflineVoicesManifest(rootDir);
  const selectedPacks =
    packKey === 'all' ? manifest.packs : manifest.packs.filter((p) => p.key === packKey);

  const encoder = new TextEncoder();
  const entries: ZipEntryInput[] = [];

  for (const pack of selectedPacks) {
    for (const file of pack.files) {
      const absPath = path.join(rootDir, file.repoPath);
      if (fs.existsSync(absPath)) {
        const raw = fs.readFileSync(absPath);
        const stat = fs.statSync(absPath);
        entries.push({
          path: file.repoPath,
          data: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
          mtime: stat.mtime,
        });
      } else if (file.publicUrl) {
        const embedded = embeddedPackAssetResolver?.(file.publicUrl) ?? null;
        if (embedded && embedded.byteLength > 0) {
          entries.push({
            path: file.repoPath,
            data: new Uint8Array(embedded.buffer, embedded.byteOffset, embedded.byteLength),
          });
        }
      }
    }
  }

  const packManifest: OfflineVoicesManifest = {
    ...manifest,
    packs: selectedPacks,
    totalFiles: selectedPacks.reduce((sum, p) => sum + p.files.length, 0),
    totalBytes: selectedPacks.reduce((sum, p) => sum + p.totalBytes, 0),
  };

  entries.push({
    path: 'public/offline-voices/manifest.json',
    data: encoder.encode(JSON.stringify(packManifest, null, 2) + '\n'),
  });

  const readmeLines = [
    'AvESLuTion Voice — Offline Voice Pack',
    '=====================================',
    `Pack       : ${packKey.toUpperCase()}`,
    `Audio Files: ${packManifest.totalFiles}`,
    `Format     : 24 kHz 16-bit Mono Broadcast-Mastered WAV (-16 LUFS)`,
    '',
    'Included Voices:',
    ...selectedPacks.map(
      (p) =>
        `  - ${p.name} (${p.clipCount} style clips${p.stemCount > 0 ? ` + ${p.stemCount} reference stems` : ''})`
    ),
    '',
    'How to Use:',
    '  1. Extract directly into the root of your AvESLuTion Voice repository',
    '     (preserves public/offline-voices/ and offline_voices/{quentin,clara,miles,arthur}/ paths).',
    '  2. Or play / import any WAV file directly into the Studio or Voice Cloner Lab.',
    '',
  ];

  entries.push({
    path: 'README.txt',
    data: encoder.encode(readmeLines.join('\n')),
  });

  const archiveBytes = buildZipArchive(entries);
  return {
    filename: getOfflinePackArchiveFilename(packKey),
    bytes: archiveBytes,
    fileCount: packManifest.totalFiles,
    manifest: packManifest,
  };
}
