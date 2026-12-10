import { Mp3Encoder } from '@breezystack/lamejs';
import { yieldToMain } from './modernWeb';

export interface DecodedWav {
  samples: Float32Array;
  sampleRate: number;
  channels: number;
  durationSec: number;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function decodeWav(bytes: Uint8Array): DecodedWav {
  if (bytes.byteLength < 44) {
    throw new Error('Invalid WAV buffer: file is too short.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const wave = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11)
  );
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('Invalid WAV header: expected RIFF/WAVE format.');
  }

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkBodyStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16) {
      audioFormat = view.getUint16(chunkBodyStart, true);
      channels = view.getUint16(chunkBodyStart + 2, true);
      sampleRate = view.getUint32(chunkBodyStart + 4, true);
      bitsPerSample = view.getUint16(chunkBodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = chunkBodyStart;
      dataSize = Math.min(chunkSize, bytes.byteLength - chunkBodyStart);
      break;
    }

    const nextOffset = chunkBodyStart + chunkSize + (chunkSize % 2);
    if (nextOffset <= offset) {
      throw new Error('Invalid WAV file: malformed chunk size.');
    }
    offset = nextOffset;
  }

  if (dataOffset < 0 || dataSize <= 0) {
    throw new Error('Invalid WAV file: missing PCM data chunk.');
  }
  if (channels <= 0 || sampleRate <= 0 || bitsPerSample <= 0 || bitsPerSample % 8 !== 0) {
    throw new Error('Invalid WAV file: unsupported PCM header.');
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const totalFrames = Math.floor(dataSize / (bytesPerSample * channels));
  const samples = new Float32Array(totalFrames);

  for (let frame = 0; frame < totalFrames; frame++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const pos = dataOffset + (frame * channels + ch) * bytesPerSample;
      if (pos + bytesPerSample > bytes.byteLength) break;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += view.getFloat32(pos, true);
      } else if (bitsPerSample === 32) {
        sum += view.getInt32(pos, true) / 2147483648;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(pos);
        const b1 = view.getUint8(pos + 1);
        const b2 = view.getUint8(pos + 2);
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        sum += val / 8388608;
      } else if (bitsPerSample === 16) {
        sum += view.getInt16(pos, true) / 32768;
      } else if (bitsPerSample === 8) {
        sum += (view.getUint8(pos) - 128) / 128;
      } else {
        throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}-bit.`);
      }
    }
    samples[frame] = Math.max(-1, Math.min(1, sum / channels));
  }

  return {
    samples,
    sampleRate,
    channels: 1,
    durationSec: totalFrames / sampleRate,
  };
}

export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intSample = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, intSample, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function float32ToInt16(samples: Float32Array): Int16Array {
  const output = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    output[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }
  return output;
}

export function encodeMp3(
  samples: Float32Array,
  sampleRate: number,
  kbps = 128
): Uint8Array {
  const int16 = float32ToInt16(samples);
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  for (let i = 0; i < int16.length; i += blockSize) {
    const slice = int16.subarray(i, Math.min(i + blockSize, int16.length));
    const mp3buf = encoder.encodeBuffer(slice);
    if (mp3buf.length > 0) {
      chunks.push(mp3buf);
      totalLength += mp3buf.length;
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(flushed);
    totalLength += flushed.length;
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

/**
 * Non-blocking MP3 encoder that yields to the browser main thread every 50ms via
 * `scheduler.yield()` so long narration exports never freeze Interaction to Next Paint (INP).
 */
export async function encodeMp3Async(
  samples: Float32Array,
  sampleRate: number,
  kbps = 128
): Promise<Uint8Array> {
  const int16 = float32ToInt16(samples);
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152;
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  const now = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  let deadline = now() + 50;

  for (let i = 0; i < int16.length; i += blockSize) {
    const slice = int16.subarray(i, Math.min(i + blockSize, int16.length));
    const mp3buf = encoder.encodeBuffer(slice);
    if (mp3buf.length > 0) {
      chunks.push(mp3buf);
      totalLength += mp3buf.length;
    }
    if (now() >= deadline) {
      await yieldToMain();
      deadline = now() + 50;
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(flushed);
    totalLength += flushed.length;
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function resampleLinear(samples: Float32Array, ratio: number): Float32Array {
  if (samples.length === 0 || Math.abs(ratio - 1) < 1e-4) {
    return new Float32Array(samples);
  }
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

function timeScaleWsola(
  samples: Float32Array,
  sampleRate: number,
  tempoRate: number
): Float32Array {
  if (samples.length === 0 || Math.abs(tempoRate - 1) < 0.005) {
    return new Float32Array(samples);
  }

  // 32ms Hann window with 50% overlap (sums cleanly to 1.0)
  const rawWin = Math.max(256, Math.round(sampleRate * 0.032));
  const winSize = rawWin % 2 === 0 ? rawWin : rawWin + 1;
  const synHop = winSize / 2;
  const maxOffset = Math.min(synHop - 1, Math.round(sampleRate * 0.008));

  const outLength = Math.max(winSize, Math.round(samples.length / tempoRate));
  const output = new Float32Array(outLength);
  const norm = new Float32Array(outLength);

  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  let prevBestInputPos = 0;
  const numFrames = Math.ceil((outLength - winSize) / synHop) + 1;

  for (let frameIdx = 0; frameIdx < numFrames; frameIdx++) {
    const outPos = frameIdx * synHop;
    const nominalInPos = Math.round(outPos * tempoRate);

    let bestInPos = nominalInPos;
    if (frameIdx > 0) {
      const naturalPos = prevBestInputPos + synHop;
      const searchStart = Math.max(0, nominalInPos - maxOffset);
      const searchEnd = Math.min(samples.length - winSize, nominalInPos + maxOffset);

      if (naturalPos + synHop <= samples.length && searchEnd > searchStart) {
        let bestCorr = -Infinity;
        // Stride by 2 for fast, smooth cross-correlation
        for (let cand = searchStart; cand <= searchEnd; cand += 2) {
          let corr = 0;
          let energy = 1e-6;
          for (let j = 0; j < synHop; j += 2) {
            const ref = samples[naturalPos + j];
            const val = samples[cand + j];
            corr += ref * val;
            energy += val * val;
          }
          const score = corr / Math.sqrt(energy);
          if (score > bestCorr) {
            bestCorr = score;
            bestInPos = cand;
          }
        }
      }
    }

    bestInPos = Math.max(0, Math.min(Math.max(0, samples.length - winSize), bestInPos));
    prevBestInputPos = bestInPos;

    for (let i = 0; i < winSize; i++) {
      const targetIdx = outPos + i;
      if (targetIdx >= outLength) break;
      const srcIdx = bestInPos + i;
      const sample = srcIdx < samples.length ? samples[srcIdx] : 0;
      const w = hann[i];
      output[targetIdx] += sample * w;
      norm[targetIdx] += w;
    }
  }

  for (let i = 0; i < outLength; i++) {
    if (norm[i] > 1e-4) {
      output[i] = Math.max(-1, Math.min(1, output[i] / norm[i]));
    }
  }

  return output;
}

/**
 * Independently adjusts playback speed (0.5x to 2.0x) and pitch (-6 to +6 semitones).
 * Returns original PCM copy when speed=1.0 and pitchSemitones=0.
 */
export function processSpeedAndPitch(
  samples: Float32Array,
  sampleRate: number,
  speed: number,
  pitchSemitones: number
): Float32Array {
  const clampedSpeed = Math.max(0.5, Math.min(2.0, speed));
  const clampedPitch = Math.max(-6, Math.min(6, pitchSemitones));

  if (Math.abs(clampedSpeed - 1) < 0.005 && Math.abs(clampedPitch) < 0.05) {
    return new Float32Array(samples);
  }

  const pitchFactor = Math.pow(2, clampedPitch / 12);
  const pitched = resampleLinear(samples, pitchFactor);
  const tempoRate = clampedSpeed / pitchFactor;
  return timeScaleWsola(pitched, sampleRate, tempoRate);
}

export interface MasteringPresetMeta {
  id: 'studio' | 'warm' | 'broadcast' | 'raw';
  label: string;
  zhLabel: string;
  description: string;
}

export const MASTERING_PRESETS: MasteringPresetMeta[] = [
  {
    id: 'studio',
    label: 'Natural Studio',
    zhLabel: '自然棚录',
    description: 'Balanced warmth, silky clarity & smooth leveling',
  },
  {
    id: 'warm',
    label: 'Podcast Warmth',
    zhLabel: '醇厚播客',
    description: 'Rich baritone chest resonance & soft de-essing',
  },
  {
    id: 'broadcast',
    label: 'Broadcast Crisp',
    zhLabel: '广播通透',
    description: 'Forward presence & punchy dynamic polish',
  },
  {
    id: 'raw',
    label: 'Raw Unprocessed',
    zhLabel: '原始直出',
    description: 'Unmodified PCM without EQ or compression',
  },
];

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function makeHighPass(sampleRate: number, freq: number, q = 0.707): BiquadCoeffs {
  const w0 = (2 * Math.PI * Math.min(freq, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosW0) / 2 / a0,
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / 2 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function makePeakingEq(
  sampleRate: number,
  freq: number,
  q: number,
  gainDb: number
): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(freq, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha / A;
  return {
    b0: (1 + alpha * A) / a0,
    b1: (-2 * cosW0) / a0,
    b2: (1 - alpha * A) / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha / A) / a0,
  };
}

function makeLowShelf(
  sampleRate: number,
  freq: number,
  gainDb: number,
  slope = 1.0
): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(freq, sampleRate * 0.45)) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
  return {
    b0: (A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha)) / a0,
    b1: (2 * A * (A - 1 - (A + 1) * cosW0)) / a0,
    b2: (A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha)) / a0,
    a1: (-2 * (A - 1 + (A + 1) * cosW0)) / a0,
    a2: (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha) / a0,
  };
}

function applyBiquadInPlace(samples: Float32Array, c: BiquadCoeffs): void {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    samples[i] = y0;
  }
}

/**
 * Applies studio-grade broadcast vocal mastering (warmth EQ, presence clarity,
 * de-harshing, soft-knee compression, and -1 dBFS peak limiting) in pure TypeScript DSP.
 */
export function applyVocalMastering(
  samples: Float32Array,
  sampleRate: number,
  preset: 'studio' | 'warm' | 'broadcast' | 'raw'
): Float32Array {
  if (samples.length === 0 || preset === 'raw') {
    return new Float32Array(samples);
  }

  const out = new Float32Array(samples);

  // 1. Clean sub-bass rumble cut
  applyBiquadInPlace(out, makeHighPass(sampleRate, preset === 'warm' ? 62 : 75));

  // 2. Vocal tonal shaping
  if (preset === 'studio') {
    applyBiquadInPlace(out, makeLowShelf(sampleRate, 185, 2.0, 0.9));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 3100, 1.3, 1.8));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 6800, 1.8, -1.4));
  } else if (preset === 'warm') {
    applyBiquadInPlace(out, makeLowShelf(sampleRate, 165, 3.6, 0.9));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 2600, 1.2, 1.2));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 6500, 1.7, -2.2));
  } else if (preset === 'broadcast') {
    applyBiquadInPlace(out, makeLowShelf(sampleRate, 150, 1.4, 0.9));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 3400, 1.4, 3.0));
    applyBiquadInPlace(out, makePeakingEq(sampleRate, 7200, 1.9, -1.2));
  }

  // 3. Smooth soft-knee vocal compressor (envelope follower)
  const threshold = preset === 'broadcast' ? 0.16 : 0.22;
  const ratio = preset === 'broadcast' ? 2.8 : 2.1;
  const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.01));
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.12));
  let env = 0;
  let maxAbs = 0.0001;

  for (let i = 0; i < out.length; i++) {
    const abs = Math.abs(out[i]);
    const coeff = abs > env ? attackCoeff : releaseCoeff;
    env = coeff * env + (1 - coeff) * abs;
    let gain = 1;
    if (env > threshold) {
      const over = env / threshold;
      gain = Math.pow(over, 1 / ratio - 1);
    }
    const v = out[i] * gain;
    out[i] = v;
    const a = Math.abs(v);
    if (a > maxAbs) maxAbs = a;
  }

  // 4. Gentle makeup & -1.0 dBFS peak limiter (0.891)
  const targetPeak = 0.891;
  const normGain = Math.min(2.6, targetPeak / maxAbs);
  for (let i = 0; i < out.length; i++) {
    const scaled = out[i] * normGain;
    // Soft clip only extreme peaks above 0.95
    out[i] = Math.abs(scaled) > 0.95 ? Math.tanh(scaled) * 0.96 : scaled;
  }

  return out;
}

export function computeWaveformPeaks(samples: Float32Array, barCount = 64): number[] {
  if (samples.length === 0 || barCount <= 0) {
    return Array.from({ length: Math.max(1, barCount) }, () => 0.08);
  }

  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
      sumSq += abs * abs;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    const blended = peak * 0.55 + rms * 0.45;
    peaks.push(blended);
    if (blended > maxPeak) maxPeak = blended;
  }

  return peaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxPeak)).toFixed(3)));
}

/**
 * Generates clean, studio-grade acoustic reference audio clips for initial demo projects
 * so playback, waveform scrubbing, speed/pitch adjustment, and WAV/MP3 export work immediately.
 */
export function generateSeedDemoWav(
  variant: 'en-doc' | 'zh-story' | 'en-memo'
): { wavBytes: Uint8Array; durationSec: number; sampleRate: number; waveformPeaks: number[] } {
  const sampleRate = 24000;
  const durationSec = variant === 'en-doc' ? 6.4 : variant === 'zh-story' ? 5.6 : 4.2;
  const totalSamples = Math.round(sampleRate * durationSec);
  const samples = new Float32Array(totalSamples);

  const notes =
    variant === 'en-doc'
      ? [220, 261.63, 293.66, 329.63, 293.66, 246.94, 220, 196]
      : variant === 'zh-story'
        ? [293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66]
        : [261.63, 329.63, 392.0, 329.63, 261.63];

  const noteLen = totalSamples / notes.length;

  for (let i = 0; i < totalSamples; i++) {
    const noteIdx = Math.min(notes.length - 1, Math.floor(i / noteLen));
    const localT = (i - noteIdx * noteLen) / noteLen;
    const freq = notes[noteIdx];
    const t = i / sampleRate;

    // Gentle acoustic envelope with speech-like phrasing pauses
    const attack = Math.min(1, localT / 0.08);
    const release = Math.min(1, (1 - localT) / 0.22);
    const env = attack * release * (0.65 + 0.35 * Math.sin(localT * Math.PI));

    const fundamental = Math.sin(2 * Math.PI * freq * t);
    const harmonic2 = 0.35 * Math.sin(2 * Math.PI * freq * 2 * t);
    const harmonic3 = 0.12 * Math.sin(2 * Math.PI * freq * 3 * t);
    samples[i] = (fundamental + harmonic2 + harmonic3) * env * 0.28;
  }

  const wavBytes = encodeWav(samples, sampleRate);
  const waveformPeaks = computeWaveformPeaks(samples, 56);
  return { wavBytes, durationSec, sampleRate, waveformPeaks };
}
