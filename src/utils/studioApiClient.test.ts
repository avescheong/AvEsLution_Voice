import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicAssetUrl } from './assetUrl.ts';
import { decodeWav, encodeWav } from './audioProcessing.ts';
import {
  autoTagScriptApi,
  ensureWavBytes,
  fetchBackendStatus,
} from './studioApiClient.ts';

test('resolvePublicAssetUrl handles root, subpath, relative, and external URLs', () => {
  assert.equal(
    resolvePublicAssetUrl('/offline-voices/quentin-en-documentary.wav', '/'),
    '/offline-voices/quentin-en-documentary.wav'
  );
  assert.equal(
    resolvePublicAssetUrl('/offline-voices/quentin-en-documentary.wav', '/AvEsLution_Voice/'),
    '/AvEsLution_Voice/offline-voices/quentin-en-documentary.wav'
  );
  assert.equal(
    resolvePublicAssetUrl('offline-voices/manifest.json', '/AvEsLution_Voice'),
    '/AvEsLution_Voice/offline-voices/manifest.json'
  );
  assert.equal(
    resolvePublicAssetUrl('/favicon.svg', './'),
    './favicon.svg'
  );
  assert.equal(
    resolvePublicAssetUrl('https://example.com/audio.wav', '/AvEsLution_Voice/'),
    'https://example.com/audio.wav'
  );
  assert.equal(
    resolvePublicAssetUrl('blob:https://example.com/1234', '/AvEsLution_Voice/'),
    'blob:https://example.com/1234'
  );
});

test('ensureWavBytes passes through RIFF/WAVE and wraps raw PCM bytes with valid header', () => {
  const samples = new Float32Array([0, 0.25, -0.25, 0.5, -0.5, 0]);
  const existingWav = encodeWav(samples, 24000);
  const passThrough = ensureWavBytes(existingWav, 'audio/wav');
  assert.equal(passThrough, existingWav);

  // Raw 16-bit LE PCM without RIFF header
  const rawPcm = new Uint8Array(samples.length * 2);
  const view = new DataView(rawPcm.buffer);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(i * 2, Math.round(samples[i] * 32767), true);
  }

  const wrapped24k = ensureWavBytes(rawPcm, 'audio/L16;codec=pcm;rate=24000');
  const decoded24k = decodeWav(wrapped24k);
  assert.equal(decoded24k.sampleRate, 24000);
  assert.equal(decoded24k.samples.length, samples.length);
  assert.ok(Math.abs(decoded24k.samples[1] - 0.25) < 0.001);
  assert.ok(Math.abs(decoded24k.samples[4] + 0.5) < 0.001);

  const wrapped16k = ensureWavBytes(rawPcm, 'audio/L16;codec=pcm;rate=16000');
  const decoded16k = decodeWav(wrapped16k);
  assert.equal(decoded16k.sampleRate, 16000);
});

test('fetchBackendStatus detects static HTML 404 and autoTagScriptApi runs offline fallback cleanly', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('<!doctype html><html><body>404</body></html>', {
      status: 404,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })) as typeof fetch;

  try {
    const status = await fetchBackendStatus(true);
    assert.equal(status.backendAvailable, false);
    assert.equal(status.hasServerApiKey, false);
    assert.ok(status.offlineVoices.includes('OfflineQuentin'));

    const tagged = await autoTagScriptApi({
      text: 'Welcome back to AvESLuTion Voice. Let us explore how natural narration works.',
      language: 'en',
      styleId: 'documentary',
      intensity: 'natural',
      preferOffline: true,
      clientApiKey: '',
    });
    assert.equal(tagged.engine, 'offline-local');
    assert.ok(tagged.taggedText.includes('AvESLuTion Voice'));
    assert.ok(/\[[a-z ]+\]/.test(tagged.taggedText));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
