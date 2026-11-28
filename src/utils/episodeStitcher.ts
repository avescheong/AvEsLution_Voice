import {
  VOICE_PROFILES,
  type LanguageCode,
  type NarratorStyleId,
  type SpeakerSegment,
  type VoiceName,
} from '../types/audio';
import { computeWaveformPeaks, decodeWav, encodeWav } from './audioProcessing';

export const TARGET_STITCH_SAMPLE_RATE = 24000;

export interface DialogueTurnDraft {
  id: string;
  voiceName: VoiceName;
  styleId: NarratorStyleId;
  text: string;
  pauseAfterSec: number;
}

export interface StitchClipInput {
  speaker: string;
  voiceName: VoiceName;
  text: string;
  wavBytes: Uint8Array;
  pauseAfterSec: number;
}

export interface StitchedMasterResult {
  wavBytes: Uint8Array;
  durationSec: number;
  sampleRate: number;
  waveformPeaks: number[];
  combinedText: string;
  speakerSegments: SpeakerSegment[];
}

export interface DialogueSampleTemplate {
  id: string;
  title: string;
  language: LanguageCode;
  turns: Array<{
    voiceName: VoiceName;
    styleId: NarratorStyleId;
    text: string;
    pauseAfterSec: number;
  }>;
}

export const DIALOGUE_SAMPLES: DialogueSampleTemplate[] = [
  {
    id: 'en-podcast-duo',
    title: 'EN 2-Host Podcast Intro',
    language: 'en',
    turns: [
      {
        voiceName: 'Kore',
        styleId: 'conversational',
        text: 'Welcome back to Studio Signals. Today we are unpacking how small creator teams build broadcast-grade audio.',
        pauseAfterSec: 0.4,
      },
      {
        voiceName: 'Charon',
        styleId: 'documentary',
        text: 'And the secret is rarely expensive hardware. It comes down to pacing, clear contrast between voices, and clean mastering.',
        pauseAfterSec: 0.4,
      },
      {
        voiceName: 'Kore',
        styleId: 'conversational',
        text: 'Let us jump straight into the session breakdown.',
        pauseAfterSec: 0,
      },
    ],
  },
  {
    id: 'en-arthur-mia',
    title: 'EN Grandpa Arthur & Mia Story',
    language: 'en',
    turns: [
      {
        voiceName: 'ElderMan',
        styleId: 'storyteller',
        text: 'Do you hear the tide coming around the old pier, Mia? That low hum means the evening breeze is turning.',
        pauseAfterSec: 0.5,
      },
      {
        voiceName: 'FemaleChild',
        styleId: 'storyteller',
        text: 'Look, Grandpa! The lantern light is reflecting on the water like tiny golden coins!',
        pauseAfterSec: 0.4,
      },
    ],
  },
  {
    id: 'zh-podcast-duo',
    title: 'ZH 双人播客开场',
    language: 'zh',
    turns: [
      {
        voiceName: 'Kore',
        styleId: 'conversational',
        text: '大家好，欢迎收听今天的《声音现场》。今天我们聊一聊如何用多角色配音让故事更有画面感。',
        pauseAfterSec: 0.4,
      },
      {
        voiceName: 'Puck',
        styleId: 'conversational',
        text: '没错，只要把不同音色和停顿节奏搭配好，一个人在工作室也能做出像电台节目一样有层次的音频。',
        pauseAfterSec: 0,
      },
    ],
  },
];

export function resamplePcm(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (samples.length === 0 || fromRate === toRate || fromRate <= 0 || toRate <= 0) {
    return new Float32Array(samples);
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[idx + 1] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function applyEdgeFade(
  samples: Float32Array,
  sampleRate: number,
  fadeMs = 10
): Float32Array {
  const out = new Float32Array(samples);
  const fadeSamples = Math.min(
    Math.floor(out.length / 4),
    Math.max(1, Math.round((sampleRate * fadeMs) / 1000))
  );
  if (out.length < 4 || fadeSamples <= 0) return out;

  for (let i = 0; i < fadeSamples; i++) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / fadeSamples));
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

export function normalizePeakPcm(
  samples: Float32Array,
  targetPeak = 0.891
): Float32Array {
  const out = new Float32Array(samples.length);
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAbs) maxAbs = abs;
  }
  if (maxAbs < 1e-5) {
    return out;
  }
  const gain = targetPeak / maxAbs;
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  }
  return out;
}

function matchVoiceToken(token: string): VoiceName | null {
  const cleaned = token.trim().toLowerCase();
  if (!cleaned) return null;
  for (const v of VOICE_PROFILES) {
    if (
      v.id.toLowerCase() === cleaned ||
      v.name.toLowerCase() === cleaned ||
      v.zhName.toLowerCase() === cleaned ||
      v.roleLabel.toLowerCase() === cleaned ||
      v.zhRoleLabel.toLowerCase() === cleaned
    ) {
      return v.id;
    }
  }
  return null;
}

/**
 * Parses lines formatted as `[VoiceName]: Line` or `VoiceName: Line` (supports EN & ZH names).
 * Lines without an explicit speaker prefix inherit the previous speaker (or default to Kore).
 */
export function parseDialogueScript(
  raw: string,
  defaultStyle: NarratorStyleId = 'conversational'
): DialogueTurnDraft[] {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const turns: DialogueTurnDraft[] = [];
  let lastVoice: VoiceName = 'Kore';

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const match = line.match(/^(?:\[([^\]]+)\]|([^:：]{1,24}))\s*[:：]\s*(.+)$/);
    let voiceName: VoiceName = lastVoice;
    let dialogueText = line;

    if (match) {
      const candidate = match[1] ?? match[2] ?? '';
      const matchedVoice = matchVoiceToken(candidate);
      if (matchedVoice) {
        voiceName = matchedVoice;
        dialogueText = (match[3] ?? '').trim();
        lastVoice = matchedVoice;
      }
    }

    if (!dialogueText) continue;
    turns.push({
      id: `turn-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      voiceName,
      styleId: defaultStyle,
      text: dialogueText,
      pauseAfterSec: idx === lines.length - 1 ? 0 : 0.4,
    });
  }

  return turns;
}

export function stitchAudioClips(
  items: StitchClipInput[],
  options?: {
    normalize?: boolean;
    targetSampleRate?: number;
  }
): StitchedMasterResult {
  if (items.length === 0) {
    throw new Error('Select or synthesize at least one audio clip to stitch.');
  }

  const sampleRate = options?.targetSampleRate ?? TARGET_STITCH_SAMPLE_RATE;
  const shouldNormalize = options?.normalize ?? true;

  const decodedParts: Array<{
    item: StitchClipInput;
    samples: Float32Array;
    gapSamples: number;
  }> = [];

  let totalSamples = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const decoded = decodeWav(item.wavBytes);
    const resampled = resamplePcm(decoded.samples, decoded.sampleRate, sampleRate);
    const smoothed = applyEdgeFade(resampled, sampleRate, 10);
    const gapSec = i === items.length - 1 ? 0 : Math.max(0, Math.min(5, item.pauseAfterSec));
    const gapSamples = Math.round(gapSec * sampleRate);

    decodedParts.push({ item, samples: smoothed, gapSamples });
    totalSamples += smoothed.length + gapSamples;
  }

  const master = new Float32Array(Math.max(1, totalSamples));
  const rawSegments: Array<{
    speaker: string;
    voiceName: VoiceName;
    text: string;
    startSec: number;
    endSec: number;
  }> = [];

  let cursor = 0;
  for (const part of decodedParts) {
    const startSample = cursor;
    master.set(part.samples, cursor);
    cursor += part.samples.length;
    const endSample = cursor;
    cursor += part.gapSamples;

    rawSegments.push({
      speaker: part.item.speaker,
      voiceName: part.item.voiceName,
      text: part.item.text,
      startSec: Number((startSample / sampleRate).toFixed(2)),
      endSec: Number((endSample / sampleRate).toFixed(2)),
    });
  }

  const finalSamples = shouldNormalize ? normalizePeakPcm(master, 0.891) : master;
  const wavBytes = encodeWav(finalSamples, sampleRate);
  const durationSec = finalSamples.length / sampleRate;
  const safeDur = Math.max(0.001, durationSec);

  const speakerSegments: SpeakerSegment[] = rawSegments.map((seg, idx) => ({
    id: idx,
    speaker: seg.speaker,
    voiceName: seg.voiceName,
    text: seg.text,
    startSec: seg.startSec,
    endSec: seg.endSec,
    startRatio: Math.max(0, Math.min(1, seg.startSec / safeDur)),
    endRatio: Math.max(0, Math.min(1, seg.endSec / safeDur)),
  }));

  const combinedText = items
    .map((item) => `[${item.speaker}]: ${item.text.trim()}`)
    .join('\n');

  return {
    wavBytes,
    durationSec,
    sampleRate,
    waveformPeaks: computeWaveformPeaks(finalSamples, 56),
    combinedText,
    speakerSegments,
  };
}
