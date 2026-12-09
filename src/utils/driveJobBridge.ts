import {
  NARRATOR_STYLES,
  VOICE_PROFILES,
  type ExportFormat,
  type LanguageCode,
  type MasteringPresetId,
  type NarratorStyleId,
  type ProjectWithAudio,
  type SpeakerSegment,
  type VoiceName,
} from '../types/audio';
import {
  base64ToUint8Array,
  computeWaveformPeaks,
  decodeWav,
  encodeWav,
  uint8ArrayToBase64,
} from './audioProcessing';
import type { ClonedVoiceRecord } from './voiceCloner';
import { readZipArchive } from './zipBuilder';

export interface VoJobCustomVoiceRef {
  name: string;
  filename: string;
  transcript: string;
  wavBase64: string;
}

export interface VoJobManifest {
  brand: 'AvESLuTion Voice';
  schemaVersion: 1;
  jobId: string;
  exportedAt: string;
  title: string;
  script: string;
  language: LanguageCode;
  voiceName: VoiceName;
  styleId: NarratorStyleId;
  speed: number;
  pitchSemitones: number;
  masteringPreset: MasteringPresetId;
  targetLufs: -16 | -14;
  autoTagIntensity: 'none' | 'subtle' | 'natural' | 'expressive';
  customVoiceRef?: VoJobCustomVoiceRef;
}

export interface VoResultCue {
  index?: number;
  speaker?: string;
  voiceName?: string;
  language?: LanguageCode;
  styleId?: NarratorStyleId;
  text: string;
  startSec: number;
  endSec: number;
}

export interface VoResultCuesManifest {
  brand?: string;
  jobId?: string;
  title?: string;
  engineUsed?: string;
  voiceName?: VoiceName;
  language?: LanguageCode;
  styleId?: NarratorStyleId;
  durationSec?: number;
  sampleRate?: number;
  audioBase64?: string;
  cues?: VoResultCue[];
}

export type ImportedBridgePayload =
  | { kind: 'project'; project: ProjectWithAudio; engineUsed?: string; cueCount: number }
  | { kind: 'job'; job: VoJobManifest };

export function buildVoJobManifest(params: {
  title: string;
  script: string;
  language: LanguageCode;
  voiceName: VoiceName;
  styleId: NarratorStyleId;
  speed: number;
  pitchSemitones: number;
  masteringPreset: MasteringPresetId;
  targetLufs?: -16 | -14;
  activeClone?: ClonedVoiceRecord | null;
}): VoJobManifest {
  const now = Date.now();
  const cleanTitle = params.title.trim() || 'Untitled Voiceover Job';
  const manifest: VoJobManifest = {
    brand: 'AvESLuTion Voice',
    schemaVersion: 1,
    jobId: `vo-job-${now}`,
    exportedAt: new Date(now).toISOString(),
    title: cleanTitle,
    script: params.script.trim(),
    language: params.language,
    voiceName: params.voiceName,
    styleId: params.styleId,
    speed: params.speed,
    pitchSemitones: params.pitchSemitones,
    masteringPreset: params.masteringPreset,
    targetLufs: params.targetLufs ?? -16,
    autoTagIntensity: 'none',
  };

  if (params.activeClone && params.activeClone.referenceWavBytes.byteLength > 44) {
    manifest.customVoiceRef = {
      name: params.activeClone.name,
      filename: params.activeClone.referenceFilename,
      transcript: params.activeClone.referenceTranscript?.trim() || '',
      wavBase64: uint8ArrayToBase64(params.activeClone.referenceWavBytes),
    };
  }

  return manifest;
}

export function triggerVoJobDownload(manifest: VoJobManifest): string {
  const slug =
    manifest.title
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'studio';
  const filename = `vo_job-${slug}.json`;
  const jsonText = JSON.stringify(manifest, null, 2) + '\n';
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}

function buildProjectFromResultAudio(params: {
  wavBytes: Uint8Array;
  cuesManifest?: VoResultCuesManifest;
  fallbackTitle: string;
  preferredFormat: ExportFormat;
}): { project: ProjectWithAudio; cueCount: number; engineUsed?: string } {
  const decoded = decodeWav(params.wavBytes);
  const waveformPeaks = computeWaveformPeaks(decoded.samples, 56);
  const meta = params.cuesManifest ?? {};
  const now = Date.now();

  const totalDur = Math.max(0.001, decoded.durationSec);
  const speakerSegments: SpeakerSegment[] | undefined =
    Array.isArray(meta.cues) && meta.cues.length > 0
      ? meta.cues.map((c, idx) => {
          const startSec = Math.max(0, Number(c.startSec) || 0);
          const endSec = Math.max(startSec, Number(c.endSec) || decoded.durationSec);
          return {
            id: idx + 1,
            speaker: c.speaker || meta.voiceName || 'Narrator',
            voiceName: (c.voiceName as VoiceName) || meta.voiceName || 'OfflineQuentin',
            text: c.text || '',
            startSec,
            endSec,
            startRatio: Math.min(1, startSec / totalDur),
            endRatio: Math.min(1, endSec / totalDur),
          };
        })
      : undefined;

  const fullText =
    speakerSegments && speakerSegments.length > 0
      ? speakerSegments.map((c) => c.text).filter(Boolean).join('\n')
      : params.fallbackTitle;

  const validVoice = VOICE_PROFILES.some((v) => v.id === meta.voiceName)
    ? (meta.voiceName as VoiceName)
    : 'OfflineQuentin';
  const validStyle = NARRATOR_STYLES.some((s) => s.id === meta.styleId)
    ? (meta.styleId as NarratorStyleId)
    : 'documentary';

  const project: ProjectWithAudio = {
    id: `drive-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: meta.title?.trim() || params.fallbackTitle,
    text: fullText,
    language: meta.language === 'zh' ? 'zh' : 'en',
    voiceName: validVoice,
    styleId: validStyle,
    speed: 1.0,
    pitchSemitones: 0,
    preferredFormat: params.preferredFormat,
    source: 'generated',
    durationSec: decoded.durationSec,
    sampleRate: decoded.sampleRate,
    waveformPeaks,
    favorite: false,
    createdAt: now,
    updatedAt: now,
    speakerSegments,
    wavBytes: params.wavBytes,
  };

  return {
    project,
    cueCount: speakerSegments?.length ?? 0,
    engineUsed: meta.engineUsed,
  };
}

export interface ParseDriveArtifactOptions {
  /** Optional audio decoder override (used by Node/Bun unit tests without Web Audio). */
  decodeAudioToWav?: (compressedAudioBytes: Uint8Array) => Promise<Uint8Array>;
}

async function decodeCompressedAudioToWavBytes(audioBytes: Uint8Array): Promise<Uint8Array> {
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    throw new Error(
      'Web Audio API is unavailable to decode master_vo.mp3. Open AvESLuTion Voice in a modern browser.'
    );
  }
  const ctx = new AudioCtx();
  try {
    const copy = audioBytes.slice().buffer;
    const decoded = await ctx.decodeAudioData(copy);
    const length = decoded.length;
    const channels = decoded.numberOfChannels;
    const mono = new Float32Array(length);
    for (let ch = 0; ch < channels; ch++) {
      const chData = decoded.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / channels;
      }
    }
    return encodeWav(mono, decoded.sampleRate);
  } finally {
    void ctx.close().catch(() => {});
  }
}

/**
 * Parses an imported Closed-Loop Drive artifact:
 * - `.zip` (`vo_result_pack.zip` from `scripts/vo_cli.py --pack-zip`, supporting both WAV+MP3 and MP3-only <10 MB packs)
 * - `.json` (`vo_job.json` to load into Studio, or `cues.json` with embedded `audioBase64`)
 * - `.wav` or `.mp3` (standalone `master_vo.wav` / `master_vo.mp3` directly into the Projects library)
 */
export async function parseImportedDriveArtifact(
  bytes: Uint8Array,
  filename: string,
  preferredFormat: ExportFormat = 'mp3',
  options?: ParseDriveArtifactOptions
): Promise<ImportedBridgePayload> {
  const lower = filename.toLowerCase();
  const baseTitle = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Drive VO Import';
  const decodeAudio = options?.decodeAudioToWav ?? decodeCompressedAudioToWavBytes;

  // 1. ZIP Result Pack (`vo_result_pack.zip`)
  const isZipSig = bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (lower.endsWith('.zip') || isZipSig) {
    const entries = await readZipArchive(bytes);
    let wavBytes: Uint8Array | undefined;
    let mp3Bytes: Uint8Array | undefined;
    let cuesManifest: VoResultCuesManifest | undefined;

    for (const [entryPath, payload] of entries.entries()) {
      const base = entryPath.split('/').pop()?.toLowerCase() ?? '';
      if (base === 'master_vo.wav' || (!wavBytes && base.endsWith('.wav'))) {
        wavBytes = payload;
      } else if (base === 'master_vo.mp3' || (!mp3Bytes && base.endsWith('.mp3'))) {
        mp3Bytes = payload;
      } else if (base === 'cues.json' || (!cuesManifest && base.endsWith('.json'))) {
        try {
          cuesManifest = JSON.parse(new TextDecoder().decode(payload)) as VoResultCuesManifest;
        } catch {
          // Ignore malformed secondary json
        }
      }
    }

    if (!wavBytes && mp3Bytes) {
      wavBytes = await decodeAudio(mp3Bytes);
    }

    if (!wavBytes) {
      throw new Error('ZIP pack does not contain a master_vo.wav or master_vo.mp3 audio file.');
    }

    const built = buildProjectFromResultAudio({
      wavBytes,
      cuesManifest,
      fallbackTitle: baseTitle,
      preferredFormat,
    });
    return {
      kind: 'project',
      project: built.project,
      engineUsed: built.engineUsed,
      cueCount: built.cueCount,
    };
  }

  // 2. Direct WAV audio (`master_vo.wav`)
  const isRiffWav =
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  if (lower.endsWith('.wav') || isRiffWav) {
    const built = buildProjectFromResultAudio({
      wavBytes: bytes,
      fallbackTitle: baseTitle,
      preferredFormat,
    });
    return {
      kind: 'project',
      project: built.project,
      cueCount: built.cueCount,
    };
  }

  // 2b. Direct MP3 audio (`master_vo.mp3`)
  const isMp3Sig =
    bytes.byteLength >= 3 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || // ID3 tag
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)); // MPEG frame sync
  if (lower.endsWith('.mp3') || isMp3Sig) {
    const decodedWav = await decodeAudio(bytes);
    const built = buildProjectFromResultAudio({
      wavBytes: decodedWav,
      fallbackTitle: baseTitle,
      preferredFormat,
    });
    return {
      kind: 'project',
      project: built.project,
      cueCount: built.cueCount,
    };
  }

  // 3. JSON (`vo_job.json` or `cues.json`)
  const text = new TextDecoder().decode(bytes);
  let parsed: Partial<VoJobManifest> &
    Partial<VoResultCuesManifest> & {
      turns?: Array<{ speaker?: string; text?: string }>;
    };
  try {
    parsed = JSON.parse(text) as Partial<VoJobManifest> &
      Partial<VoResultCuesManifest> & {
        turns?: Array<{ speaker?: string; text?: string }>;
      };
  } catch {
    throw new Error(
      'Invalid or unsupported file format. Import a vo_result_pack.zip, master_vo.wav/mp3, or valid vo_job.json.'
    );
  }

  if (typeof parsed.audioBase64 === 'string' && parsed.audioBase64.length > 64) {
    const wavBytes = base64ToUint8Array(parsed.audioBase64);
    const built = buildProjectFromResultAudio({
      wavBytes,
      cuesManifest: parsed,
      fallbackTitle: baseTitle,
      preferredFormat,
    });
    return {
      kind: 'project',
      project: built.project,
      engineUsed: built.engineUsed,
      cueCount: built.cueCount,
    };
  }

  const resolvedScript =
    typeof parsed.script === 'string' && parsed.script.trim()
      ? parsed.script.trim()
      : Array.isArray(parsed.turns) && parsed.turns.length > 0
        ? parsed.turns
            .map((t) => (t.speaker ? `[${t.speaker}]: ${t.text ?? ''}` : t.text ?? ''))
            .filter(Boolean)
            .join('\n')
        : '';

  if (!resolvedScript) {
    throw new Error(
      'Unsupported JSON file. Import a vo_result_pack.zip, master_vo.wav, or a valid vo_job.json.'
    );
  }

  const job: VoJobManifest = {
    brand: 'AvESLuTion Voice',
    schemaVersion: 1,
    jobId: parsed.jobId || `imported-${Date.now()}`,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    title: parsed.title || baseTitle,
    script: resolvedScript,
    language: parsed.language === 'zh' ? 'zh' : 'en',
    voiceName: (parsed.voiceName as VoiceName) || 'OfflineQuentin',
    styleId: parsed.styleId || 'documentary',
    speed: typeof parsed.speed === 'number' ? parsed.speed : 1.0,
    pitchSemitones: typeof parsed.pitchSemitones === 'number' ? parsed.pitchSemitones : 0,
    masteringPreset: parsed.masteringPreset || 'studio',
    targetLufs: parsed.targetLufs === -14 ? -14 : -16,
    autoTagIntensity: parsed.autoTagIntensity || 'none',
    customVoiceRef: parsed.customVoiceRef,
  };

  return { kind: 'job', job };
}
