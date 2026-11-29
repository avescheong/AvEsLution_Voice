import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineVoicePackZip,
  buildOfflineVoicesManifest,
} from './offlineVoicePacks.ts';

test('buildOfflineVoicesManifest catalogs 48 style clips + 6 stems (54 total files)', () => {
  const manifest = buildOfflineVoicesManifest();
  assert.equal(manifest.brand, 'AvESLuTion Voice');
  assert.equal(manifest.packs.length, 4);
  assert.equal(manifest.totalFiles, 54);

  const byKey = new Map(manifest.packs.map((p) => [p.key, p]));
  assert.equal(byKey.get('quentin')?.clipCount, 12);
  assert.equal(byKey.get('quentin')?.stemCount, 4);
  assert.equal(byKey.get('clara')?.clipCount, 12);
  assert.equal(byKey.get('clara')?.stemCount, 0);
  assert.equal(byKey.get('miles')?.clipCount, 12);
  assert.equal(byKey.get('miles')?.stemCount, 0);
  assert.equal(byKey.get('arthur')?.clipCount, 12);
  assert.equal(byKey.get('arthur')?.stemCount, 2);
});

test('buildOfflineVoicePackZip packages valid PKZIP headers for all and arthur packs', () => {
  const allPack = buildOfflineVoicePackZip('all');
  assert.equal(allPack.fileCount, 54);
  assert.equal(allPack.bytes[0], 0x50);
  assert.equal(allPack.bytes[1], 0x4b);

  const arthurPack = buildOfflineVoicePackZip('arthur');
  assert.equal(arthurPack.fileCount, 14);
  assert.equal(arthurPack.bytes[0], 0x50);
  assert.equal(arthurPack.bytes[1], 0x4b);
});
