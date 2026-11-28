import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWaveformPeaks,
  decodeWav,
  encodeMp3,
  encodeWav,
  generateSeedDemoWav,
  processSpeedAndPitch,
} from './audioProcessing';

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

test('computeWaveformPeaks and generateSeedDemoWav produce normalized waveform data', () => {
  const seed = generateSeedDemoWav('zh-story');
  assert.ok(seed.wavBytes.byteLength > 44);
  assert.equal(seed.waveformPeaks.length, 56);
  assert.ok(seed.waveformPeaks.every((p) => p >= 0.08 && p <= 1));

  const decoded = decodeWav(seed.wavBytes);
  const peaks = computeWaveformPeaks(decoded.samples, 32);
  assert.equal(peaks.length, 32);
});
