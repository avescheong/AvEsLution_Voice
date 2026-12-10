import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVocalMastering,
  computeWaveformPeaks,
  decodeWav,
  encodeMp3,
  encodeMp3Async,
  encodeWav,
  generateSeedDemoWav,
  MASTERING_PRESETS,
  processSpeedAndPitch,
} from './audioProcessing';
import {
  analyzeVoiceReferenceSamples,
  estimateFundamentalPitchHz,
} from './voiceCloner';

function createSineWave(freqHz: number, sampleRate: number, durationSec: number): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    data[i] = 0.6 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return data;
}

function estimateZeroCrossingFreq(samples: Float32Array, sampleRate: number): number {
  let crossings = 0;
  const start = Math.floor(samples.length * 0.2);
  const end = Math.floor(samples.length * 0.8);
  for (let i = start + 1; i < end; i++) {
    if (samples[i - 1] <= 0 && samples[i] > 0) {
      crossings += 1;
    }
  }
  const windowSec = (end - start) / sampleRate;
  return crossings / windowSec;
}

test('WAV encode and decode round-trips PCM samples accurately', () => {
  const sr = 24000;
  const original = createSineWave(440, sr, 0.5);
  const encoded = encodeWav(original, sr);
  assert.equal(encoded.byteLength, 44 + original.length * 2);

  const decoded = decodeWav(encoded);
  assert.equal(decoded.sampleRate, sr);
  assert.equal(decoded.channels, 1);
  assert.equal(decoded.samples.length, original.length);
  assert.ok(Math.abs(decoded.durationSec - 0.5) < 0.001);
  assert.ok(Math.abs(decoded.samples[100] - original[100]) < 0.001);
});

test('processSpeedAndPitch returns identical signal at 1.0x and 0 semitones', () => {
  const sr = 24000;
  const original = createSineWave(300, sr, 0.4);
  const processed = processSpeedAndPitch(original, sr, 1.0, 0);
  assert.equal(processed.length, original.length);
  assert.equal(processed[50], original[50]);
});

test('processSpeedAndPitch changes duration proportionally while preserving pitch', () => {
  const sr = 24000;
  const original = createSineWave(300, sr, 1.0);

  const faster = processSpeedAndPitch(original, sr, 1.5, 0);
  const expectedFastLen = Math.round(original.length / 1.5);
  assert.ok(Math.abs(faster.length - expectedFastLen) < 64);

  const slower = processSpeedAndPitch(original, sr, 0.75, 0);
  const expectedSlowLen = Math.round(original.length / 0.75);
  assert.ok(Math.abs(slower.length - expectedSlowLen) < 64);

  const fastFreq = estimateZeroCrossingFreq(faster, sr);
  assert.ok(Math.abs(fastFreq - 300) < 25, `Expected ~300Hz, got ${fastFreq}`);
});

test('processSpeedAndPitch shifts pitch while preserving duration', () => {
  const sr = 24000;
  const original = createSineWave(300, sr, 1.0);
  // +6 semitones -> sqrt(2) * 300Hz ~= 424.3Hz
  const shiftedUp = processSpeedAndPitch(original, sr, 1.0, 6);
  assert.ok(Math.abs(shiftedUp.length - original.length) < 64);

  const upFreq = estimateZeroCrossingFreq(shiftedUp, sr);
  assert.ok(upFreq > 395 && upFreq < 455, `Expected ~424Hz, got ${upFreq}`);
});

test('encodeMp3 produces valid MP3 frame bytes', () => {
  const sr = 24000;
  const original = createSineWave(440, sr, 0.6);
  const mp3 = encodeMp3(original, sr, 128);
  assert.ok(mp3.byteLength > 1000, 'MP3 output should have substantial payload');
  // Standard MPEG frame sync starts with 0xFF and top 3 bits of byte 1 are 1 (0xE0)
  assert.equal(mp3[0], 0xff);
  assert.equal(mp3[1] & 0xe0, 0xe0);
});

test('encodeMp3Async matches synchronous encodeMp3 output cleanly', async () => {
  const sr = 24000;
  const original = createSineWave(440, sr, 0.5);
  const syncBytes = encodeMp3(original, sr, 128);
  const asyncBytes = await encodeMp3Async(original, sr, 128);
  assert.equal(asyncBytes.byteLength, syncBytes.byteLength);
  assert.deepEqual(asyncBytes, syncBytes);
});

test('computeWaveformPeaks and generateSeedDemoWav produce normalized waveform data', () => {
  const seed = generateSeedDemoWav('zh-story');
  assert.ok(seed.wavBytes.byteLength > 44);
  assert.equal(seed.waveformPeaks.length, 56);
  assert.ok(seed.waveformPeaks.every((p) => p >= 0.08 && p <= 1));

  const decoded = decodeWav(seed.wavBytes);
  const peaks = computeWaveformPeaks(decoded.samples, 32);
  assert.equal(peaks.length, 32);
});

test('applyVocalMastering preserves raw PCM and shapes studio/warm/broadcast cleanly without NaN or clipping', () => {
  const sr = 24000;
  const original = createSineWave(220, sr, 0.5);

  const raw = applyVocalMastering(original, sr, 'raw');
  assert.equal(raw.length, original.length);
  assert.equal(raw[120], original[120]);

  assert.equal(MASTERING_PRESETS.length, 4);
  for (const preset of ['studio', 'warm', 'broadcast'] as const) {
    const mastered = applyVocalMastering(original, sr, preset);
    assert.equal(mastered.length, original.length);
    let maxAbs = 0;
    for (let i = 0; i < mastered.length; i++) {
      assert.ok(Number.isFinite(mastered[i]), `Expected finite sample for ${preset}`);
      const a = Math.abs(mastered[i]);
      if (a > maxAbs) maxAbs = a;
    }
    assert.ok(maxAbs > 0.3 && maxAbs <= 0.98, `Expected bounded mastered peak for ${preset}, got ${maxAbs}`);
  }
});

test('voiceCloner estimates fundamental pitch (F0 Hz) and classifies male baritone vs female mezzo DNA', () => {
  const sr = 24000;
  const maleWave = createSineWave(115, sr, 0.8);
  const maleHz = estimateFundamentalPitchHz(maleWave, sr);
  assert.ok(Math.abs(maleHz - 115) <= 6, `Expected ~115Hz male F0, got ${maleHz}`);
  const maleDna = analyzeVoiceReferenceSamples(maleWave, sr);
  assert.equal(maleDna.genderEstimate, 'Male');
  assert.equal(maleDna.registerLabel, 'Deep Baritone');

  const femaleWave = createSineWave(225, sr, 0.8);
  const femaleHz = estimateFundamentalPitchHz(femaleWave, sr);
  assert.ok(Math.abs(femaleHz - 225) <= 10, `Expected ~225Hz female F0, got ${femaleHz}`);
  const femaleDna = analyzeVoiceReferenceSamples(femaleWave, sr);
  assert.equal(femaleDna.genderEstimate, 'Female');
  assert.equal(femaleDna.registerLabel, 'Airy Soprano');
});

test('decodeWav decodes 24-bit signed little-endian PCM WAV files accurately', () => {
  const sr = 24000;
  const expected = [0.5, -0.5, 0.25, -0.75, 0.0];
  const dataSize = expected.length * 3;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 3, true);
  view.setUint16(32, 3, true);
  view.setUint16(34, 24, true); // 24-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < expected.length; i++) {
    let val = Math.round(expected[i] * 8388607);
    if (val < 0) val += 0x1000000;
    const off = 44 + i * 3;
    view.setUint8(off, val & 0xff);
    view.setUint8(off + 1, (val >> 8) & 0xff);
    view.setUint8(off + 2, (val >> 16) & 0xff);
  }

  const decoded = decodeWav(new Uint8Array(buf));
  assert.equal(decoded.sampleRate, sr);
  assert.equal(decoded.samples.length, expected.length);
  for (let i = 0; i < expected.length; i++) {
    assert.ok(
      Math.abs(decoded.samples[i] - expected[i]) < 0.001,
      `Sample ${i}: expected ${expected[i]}, got ${decoded.samples[i]}`
    );
  }
});

