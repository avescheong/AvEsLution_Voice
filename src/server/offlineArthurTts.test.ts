import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { base64ToUint8Array, decodeWav } from '../utils/audioProcessing.ts';
import {
  getAvailableOfflineVoices,
  isArthurOfflineReady,
  shutdownArthurOfflineWorker,
  synthesizeArthurOffline,
  synthesizeOfflineVoice,
} from './offlineArthurTts.ts';

after(() => {
  shutdownArthurOfflineWorker();
});

const ARTHUR_READY = isArthurOfflineReady();

test(
  'offline neural F5-TTS voice runtime is installed and advertises all 4 offline voices',
  { skip: !ARTHUR_READY },
  () => {
    assert.equal(isArthurOfflineReady(), true);
    assert.deepEqual(getAvailableOfflineVoices(), [
      'OfflineQuentin',
      'OfflineFemale',
      'OfflineMale',
      'ElderMan',
    ]);
  }
);

test(
  'synthesizeArthurOffline clones Arthur voice in English offline on CUDA',
  { timeout: 120_000, skip: !ARTHUR_READY },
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
  }
);

test(
  'synthesizeArthurOffline supports bilingual Mandarin Chinese output cleanly',
  { timeout: 60_000, skip: !ARTHUR_READY },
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

test(
  'synthesizeOfflineVoice synthesizes Clara (OfflineFemale) on a custom Chinese script offline',
  { timeout: 60_000, skip: !ARTHUR_READY },
  async () => {
    const result = await synthesizeOfflineVoice({
      text: '[thoughtful] 核心讨论议题：将人工智能与人文关怀相结合，[short pause] 让科技充满温暖。',
      language: 'zh',
      styleId: 'documentary',
      voiceName: 'OfflineFemale',
    });

    const bytes = base64ToUint8Array(result.base64Audio);
    const decoded = decodeWav(bytes);
    assert.equal(decoded.sampleRate, 24000);
    assert.ok(decoded.durationSec > 1.5, `Expected >1.5s speech, got ${decoded.durationSec}`);
  }
);
