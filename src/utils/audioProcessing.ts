import { Mp3Encoder } from '@breezystack/lamejs';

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

    offset = chunkBodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) {
    throw new Error('Invalid WAV file: missing PCM data chunk.');
  }

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const totalFrames = Math.floor(dataSize / (bytesPerSample * channels));
  const samples = new Float32Array(totalFrames);

  for (let frame = 0; frame < totalFrames; frame++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const pos = dataOffset + (frame * channels + ch) * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += view.getFloat32(pos, true);
      } else if (bitsPerSample === 16) {
        sum += view.getInt16(pos, true) / 32768;
      } else if (bitsPerSample === 8) {
        sum += (view.getUint8(pos) - 128) / 128;
      } else {
        sum += view.getInt16(pos, true) / 32768;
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
