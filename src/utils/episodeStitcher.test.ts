import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeWav, encodeWav } from './audioProcessing';
import {
  normalizePeakPcm,
  parseDialogueScript,
  resamplePcm,
  stitchAudioClips,
  TARGET_STITCH_SAMPLE_RATE,
} from './episodeStitcher';
import { buildSrtSubtitles } from './projectLogic';

function makeToneWav(freqHz: number, sampleRate: number, durationSec: number, amp = 0.4): Uint8Array {
  const len = Math.round(sampleRate * durationSec);
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    pcm[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return encodeWav(pcm, sampleRate);
}

test('parseDialogueScript resolves EN and ZH speaker labels cleanly', () => {
  const raw = [
    '[Kore]: Welcome to the show.',
    'Charon: Thanks for having me!',
    '老陈: 想当年那座老木码头还在的时候。',
    'Unlabeled follow-up line.',
  ].join('\n');

  const turns = parseDialogueScript(raw, 'conversational');
  assert.equal(turns.length, 4);
  assert.equal(turns[0].voiceName, 'Kore');
  assert.equal(turns[1].voiceName, 'Charon');
  assert.equal(turns[2].voiceName, 'ElderMan');
  assert.equal(turns[3].voiceName, 'ElderMan');
  assert.equal(turns[3].pauseAfterSec, 0);
});

test('resamplePcm and normalizePeakPcm preserve duration and scale to -1 dBFS ceiling', () => {
  const src = new Float32Array(16000).fill(0.2);
  const resampled = resamplePcm(src, 16000, 24000);
  assert.equal(resampled.length, 24000);

  const normalized = normalizePeakPcm(resampled, 0.891);
  let maxAbs = 0;
  for (let i = 0; i < normalized.length; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(normalized[i]));
  }
  assert.ok(Math.abs(maxAbs - 0.891) < 0.005, `Expected ~0.891 peak, got ${maxAbs}`);
});

test('stitchAudioClips merges multi-rate clips with gaps, normalization, and speaker SRT cues', () => {
  const clipA = makeToneWav(300, 16000, 1.0, 0.25);
  const clipB = makeToneWav(500, 24000, 1.2, 0.5);

  const master = stitchAudioClips(
    [
      {
        speaker: 'Kore',
        voiceName: 'Kore',
        text: 'Opening host welcome.',
        wavBytes: clipA,
        pauseAfterSec: 0.5,
      },
      {
        speaker: 'Charon',
        voiceName: 'Charon',
        text: 'Documentary response.',
        wavBytes: clipB,
        pauseAfterSec: 0,
      },
    ],
    { normalize: true }
  );

  assert.equal(master.sampleRate, TARGET_STITCH_SAMPLE_RATE);
  // 1.0s + 0.5s gap + 1.2s = 2.7s
  assert.ok(Math.abs(master.durationSec - 2.7) < 0.02, `Got duration ${master.durationSec}`);
  assert.equal(master.speakerSegments.length, 2);
  assert.equal(master.speakerSegments[0].startSec, 0);
  assert.ok(Math.abs(master.speakerSegments[0].endSec - 1.0) < 0.02);
  assert.ok(Math.abs(master.speakerSegments[1].startSec - 1.5) < 0.02);

  const decoded = decodeWav(master.wavBytes);
  let peak = 0;
  for (let i = 0; i < decoded.samples.length; i++) {
    peak = Math.max(peak, Math.abs(decoded.samples[i]));
  }
  assert.ok(peak > 0.85 && peak <= 0.91, `Expected normalized peak ~0.891, got ${peak}`);

  const srt = buildSrtSubtitles(master.speakerSegments);
  assert.ok(srt.includes('[Kore] Opening host welcome.'));
  assert.ok(srt.includes('[Charon] Documentary response.'));
});
