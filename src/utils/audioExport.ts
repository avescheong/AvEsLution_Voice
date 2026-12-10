import type {
  ExportFormat,
  LanguageCode,
  MasteringPresetId,
  ProjectWithAudio,
} from '../types/audio';
import {
  applyVocalMastering,
  decodeWav,
  encodeMp3,
  encodeMp3Async,
  encodeWav,
  processSpeedAndPitch,
} from './audioProcessing';
import {
  buildExportFilename,
  buildSrtSubtitles,
  type Mp3BitrateKbps,
} from './projectLogic';

export interface RenderedAudioAsset {
  blob: Blob;
  url: string;
  filename: string;
  byteSize: number;
  durationSec: number;
}

export function renderProcessedWav(
  sourceWavBytes: Uint8Array,
  speed: number,
  pitchSemitones: number,
  masteringPreset: MasteringPresetId = 'raw'
): { wavBytes: Uint8Array; samples: Float32Array; sampleRate: number; durationSec: number } {
  const decoded = decodeWav(sourceWavBytes);
  const spedPitched = processSpeedAndPitch(
    decoded.samples,
    decoded.sampleRate,
    speed,
    pitchSemitones
  );
  const processed = applyVocalMastering(spedPitched, decoded.sampleRate, masteringPreset);
  const wavBytes = encodeWav(processed, decoded.sampleRate);
  return {
    wavBytes,
    samples: processed,
    sampleRate: decoded.sampleRate,
    durationSec: processed.length / decoded.sampleRate,
  };
}

export function buildExportBlob(
  project: ProjectWithAudio,
  format: ExportFormat,
  speedOverride?: number,
  pitchOverride?: number,
  mp3BitrateKbps: Mp3BitrateKbps = 128,
  masteringPreset: MasteringPresetId = 'studio'
): { blob: Blob; filename: string; mimeType: string; byteSize: number } {
  const speed = speedOverride ?? project.speed;
  const pitch = pitchOverride ?? project.pitchSemitones;
  const { samples, sampleRate, wavBytes } = renderProcessedWav(
    project.wavBytes,
    speed,
    pitch,
    masteringPreset
  );

  const filename = buildExportFilename(project.title, format, project.language);
  if (format === 'mp3') {
    const mp3Bytes = encodeMp3(samples, sampleRate, mp3BitrateKbps);
    const arrayBuf = mp3Bytes.buffer.slice(
      mp3Bytes.byteOffset,
      mp3Bytes.byteOffset + mp3Bytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([arrayBuf], { type: 'audio/mpeg' });
    return { blob, filename, mimeType: 'audio/mpeg', byteSize: mp3Bytes.byteLength };
  }

  const arrayBuf = wavBytes.buffer.slice(
    wavBytes.byteOffset,
    wavBytes.byteOffset + wavBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuf], { type: 'audio/wav' });
  return { blob, filename, mimeType: 'audio/wav', byteSize: wavBytes.byteLength };
}

export async function buildExportBlobAsync(
  project: ProjectWithAudio,
  format: ExportFormat,
  speedOverride?: number,
  pitchOverride?: number,
  mp3BitrateKbps: Mp3BitrateKbps = 128,
  masteringPreset: MasteringPresetId = 'studio'
): Promise<{ blob: Blob; filename: string; mimeType: string; byteSize: number }> {
  const speed = speedOverride ?? project.speed;
  const pitch = pitchOverride ?? project.pitchSemitones;
  const { samples, sampleRate, wavBytes } = renderProcessedWav(
    project.wavBytes,
    speed,
    pitch,
    masteringPreset
  );

  const filename = buildExportFilename(project.title, format, project.language);
  if (format === 'mp3') {
    const mp3Bytes = await encodeMp3Async(samples, sampleRate, mp3BitrateKbps);
    const arrayBuf = mp3Bytes.buffer.slice(
      mp3Bytes.byteOffset,
      mp3Bytes.byteOffset + mp3Bytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([arrayBuf], { type: 'audio/mpeg' });
    return { blob, filename, mimeType: 'audio/mpeg', byteSize: mp3Bytes.byteLength };
  }

  const arrayBuf = wavBytes.buffer.slice(
    wavBytes.byteOffset,
    wavBytes.byteOffset + wavBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuf], { type: 'audio/wav' });
  return { blob, filename, mimeType: 'audio/wav', byteSize: wavBytes.byteLength };
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareOrDownloadAudio(
  project: ProjectWithAudio,
  format: ExportFormat,
  speedOverride?: number,
  pitchOverride?: number,
  mp3BitrateKbps: Mp3BitrateKbps = 128,
  masteringPreset: MasteringPresetId = 'studio'
): Promise<'shared' | 'downloaded'> {
  const { blob, filename, mimeType } = await buildExportBlobAsync(
    project,
    format,
    speedOverride,
    pitchOverride,
    mp3BitrateKbps,
    masteringPreset
  );

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title: project.title,
          text: `Audio exported from AvESLuTion Voice (${format.toUpperCase()})`,
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  triggerBrowserDownload(blob, filename);
  return 'downloaded';
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function exportSrtSubtitles(
  title: string,
  language: LanguageCode,
  segments: Array<{ text: string; startSec: number; endSec: number; speaker?: string }>
): { filename: string; byteSize: number; cueCount: number } {
  const srt = buildSrtSubtitles(segments);
  const baseName = buildExportFilename(title, 'wav', language).replace(/\.wav$/i, '');
  const filename = `${baseName}.srt`;
  const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
  triggerBrowserDownload(blob, filename);
  return {
    filename,
    byteSize: blob.size,
    cueCount: segments.filter((s) => s.text.trim().length > 0).length,
  };
}
