import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipArchive, computeCrc32, readZipArchive } from './zipBuilder';

test('computeCrc32 matches standard IEEE CRC-32 test vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(computeCrc32(bytes), 0xcbf43926);
});

test('buildZipArchive produces valid PKZIP headers with Windows-safe 0x20 external attributes', async () => {
  const wavHeader = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00]);
  const readmeBytes = new TextEncoder().encode('AvESLuTion Voice — 离线语音包\n');

  const archive = buildZipArchive([
    { path: 'quentin/quentin-en-documentary.wav', data: wavHeader, mtime: new Date('2026-11-28T12:00:00Z') },
    { path: 'README.txt', data: readmeBytes, mtime: new Date('2026-11-28T12:00:00Z') },
  ]);

  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  // Starts with Local File Header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // Ends with End of Central Directory signature PK\x05\x06 (22 bytes before end)
  const eocdOffset = archive.byteLength - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  // Entry count = 2
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
  // Central directory starts with PK\x01\x02 and sets FILE_ATTRIBUTE_ARCHIVE (0x20)
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  assert.equal(view.getUint32(centralDirOffset, true), 0x02014b50);
  assert.equal(view.getUint32(centralDirOffset + 38, true), 0x20);

  // Round-trip extraction via readZipArchive
  const extracted = await readZipArchive(archive);
  assert.equal(extracted.size, 2);
  assert.deepEqual(extracted.get('quentin/quentin-en-documentary.wav'), wavHeader);
  assert.equal(new TextDecoder().decode(extracted.get('README.txt')), 'AvESLuTion Voice — 离线语音包\n');
});

test('buildZipArchive strips unsafe relative traversal segments', () => {
  const archive = buildZipArchive([
    { path: '../../evil/../safe/clip.wav', data: new Uint8Array([1, 2, 3]) },
  ]);
  const text = new TextDecoder().decode(archive);
  assert.ok(text.includes('evil/safe/clip.wav'));
  assert.ok(!text.includes('..'));
});
