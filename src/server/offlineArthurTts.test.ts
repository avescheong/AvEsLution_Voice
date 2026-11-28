import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { base64ToUint8Array, decodeWav } from '../utils/audioProcessing.ts';
import {
  getAvailableOfflineVoices,
  isArthurOfflineReady,
  shutdownArthurOfflineWorker,
  synthesizeArthurOffline,
} from './offlineArthurTts.ts';

after(() => {
  shutdownArthurOfflineWorker();
});

test('offline Arthur F5-TTS voice clone asset is installed and advertised as ElderMan', () => {
  assert.equal(isArthurOfflineReady(), true);
  assert.deepEqual(getAvailableOfflineVoices(), ['ElderMan']);
});

test(
  'synthesizeArthurOffline clones Arthur voice in English offline on CUDA',
  { timeout: 120_000 },
  async () => {
    const result = await synthesizeArthurOffline({
      text: 'Long before the lanterns were lit along the harbor wall, an old keeper listened to the sea and waited for dawn.',
      language: 'en',
      styleId: 'storyteller',
    });

    assert.equal(result.mimeType, 'audio/wav');
    assert.ok(result.base64Audio.length > 1000);

    const bytes = base64ToUint8Array(result.base64Audio);
    const decoded = decodeWav(bytes);
    assert.equal(decoded.sampleRate, 24000);
    assert.ok(decoded.durationSec > 2.0, `Expected >2.0s speech, got ${decoded.durationSec}`);

    let maxPeak = 0;
    for (let i = 0; i < decoded.samples.length; i++) {
      const abs = Math.abs(decoded.samples[i]);
      if (abs > maxPeak) maxPeak = abs;
    }
    assert.ok(maxPeak > 0.5, `Expected normalized amplitude >0.5, got ${maxPeak}`);

    const scratchOut = path.resolve(
      'C:/Users/Asus/.gemini/antigravity/brain/8b94024f-216a-4f9c-8db5-6d24c4f8b405/scratch/arthur_f5_clone_check.wav'
    );
    fs.mkdirSync(path.dirname(scratchOut), { recursive: true });
    fs.writeFileSync(scratchOut, bytes);
  }
);

test(
  'synthesizeArthurOffline supports bilingual Mandarin Chinese output cleanly',
  { timeout: 60_000 },
  async () => {
    const result = await synthesizeArthurOffline({
      text: '想当年那座老木码头还在的时候，镇上的渔民光听风声就知道什么时候涨潮。',
      language: 'zh',
      styleId: 'storyteller',
    });

    const bytes = base64ToUint8Array(result.base64Audio);
    const decoded = decodeWav(bytes);
    assert.equal(decoded.sampleRate, 24000);
    assert.ok(decoded.durationSec > 1.5, `Expected >1.5s speech, got ${decoded.durationSec}`);
  }
);
