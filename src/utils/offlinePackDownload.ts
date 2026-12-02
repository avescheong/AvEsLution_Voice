import { resolvePublicAssetUrl } from './assetUrl';
import {
  OFFLINE_ARTHUR_CLIPS,
  OFFLINE_FEMALE_CLIPS,
  OFFLINE_MALE_CLIPS,
  OFFLINE_QUENTIN_CLIPS,
  type OfflineStyleClip,
} from './offlineTts';
import { buildZipArchive, type ZipEntryInput } from './zipBuilder';

export type ClientOfflinePackKey = 'all' | 'quentin' | 'clara' | 'miles' | 'arthur';

export function getClientOfflinePackFilename(pack: ClientOfflinePackKey): string {
  switch (pack) {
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

function getClipsForPack(pack: ClientOfflinePackKey): OfflineStyleClip[] {
  switch (pack) {
    case 'quentin':
      return OFFLINE_QUENTIN_CLIPS;
    case 'clara':
      return OFFLINE_FEMALE_CLIPS;
    case 'miles':
      return OFFLINE_MALE_CLIPS;
    case 'arthur':
      return OFFLINE_ARTHUR_CLIPS;
    default:
      return [
        ...OFFLINE_QUENTIN_CLIPS,
        ...OFFLINE_FEMALE_CLIPS,
        ...OFFLINE_MALE_CLIPS,
        ...OFFLINE_ARTHUR_CLIPS,
      ];
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Downloads an offline voice pack ZIP reliably across standard web browsers,
 * sandboxed preview iframes, and standalone AvESLuTion_Voice.exe builds.
 *
 * Strategy:
 * 1. Fetch pre-packaged ZIP from `/api/offline-voices/download?pack=...` (includes Quentin stems).
 * 2. If the server route is unavailable (e.g. standalone .exe or static host), fetch the bundled
 *    `/offline-voices/*.wav` assets directly and build the ZIP archive client-side.
 */
export async function downloadOfflineVoicePack(
  pack: ClientOfflinePackKey
): Promise<{ filename: string; sizeMb: string; source: 'api' | 'browser-zip' }> {
  const filename = getClientOfflinePackFilename(pack);

  try {
    const apiRes = await fetch(`/api/offline-voices/download?pack=${encodeURIComponent(pack)}`);
    const contentType = apiRes.headers.get('content-type') || '';
    if (apiRes.ok && contentType.includes('zip')) {
      const blob = await apiRes.blob();
      if (blob.size > 100) {
        triggerBlobDownload(blob, filename);
        return {
          filename,
          sizeMb: (blob.size / (1024 * 1024)).toFixed(2),
          source: 'api',
        };
      }
    }
  } catch {
    // Fall through to client-side ZIP assembly
  }

  const clips = getClipsForPack(pack);
  const entries: ZipEntryInput[] = [];

  for (const clip of clips) {
    const clipRes = await fetch(resolvePublicAssetUrl(clip.url));
    if (!clipRes.ok) {
      throw new Error(`Could not fetch bundled audio clip: ${clip.url}`);
    }
    const buf = await clipRes.arrayBuffer();
    const fileName = clip.url.split('/').pop() || `${clip.styleId}.wav`;
    entries.push({
      path: `public/offline-voices/${fileName}`,
      data: new Uint8Array(buf),
    });
  }

  try {
    const manifestRes = await fetch(resolvePublicAssetUrl('/offline-voices/manifest.json'));
    if (manifestRes.ok) {
      const manifestBuf = await manifestRes.arrayBuffer();
      entries.push({
        path: 'public/offline-voices/manifest.json',
        data: new Uint8Array(manifestBuf),
      });
    }
  } catch {
    // Optional manifest in browser-zip fallback
  }

  const zipBytes = buildZipArchive(entries);
  const zipBlob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
  triggerBlobDownload(zipBlob, filename);

  return {
    filename,
    sizeMb: (zipBlob.size / (1024 * 1024)).toFixed(2),
    source: 'browser-zip',
  };
}

export async function downloadOfflineVoicesManifest(): Promise<string> {
  const filename = 'aveslution-offline-voices-manifest.json';
  const res = await fetch(resolvePublicAssetUrl('/offline-voices/manifest.json'));
  if (!res.ok) {
    throw new Error('Offline voices manifest.json could not be loaded.');
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
  return filename;
}
