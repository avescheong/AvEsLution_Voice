import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from './audioProcessing';
import { buildVoJobManifest, parseImportedDriveArtifact } from './driveJobBridge';
import { buildZipArchive } from './zipBuilder';

test('buildVoJobManifest exports valid schema including optional custom voice reference', () => {
  const dummyWav = encodeWav(new Float32Array(2400), 24000);
  const manifest = buildVoJobManifest({
    title: 'Episode 01',
    script: '[thoughtful] Welcome to AvESLuTion Voice.',
    language: 'en',
    voiceName: 'OfflineQuentin',
    styleId: 'documentary',
    speed: 1.0,
    pitchSemitones: 0,
    masteringPreset: 'broadcast',
    targetLufs: -14,
    activeClone: {
      id: 'clone-1',
      name: 'Founder Voice',
      roleLabel: 'Host',
      createdAt: Date.now(),
      referenceFilename: 'founder.wav',
      referenceTranscript: 'Hello from my home studio.',
      referenceWavBytes: dummyWav,
      baseStudioVoice: 'Charon',
      dna: {
        fundamentalHz: 118,
        warmthPct: 68,
        clarityPct: 60,
        durationSec: 0.1,
        registerLabel: 'Deep Baritone',
        genderEstimate: 'Male',
        recommendedBaseVoice: 'Charon',
        recommendedMastering: 'warm',
        recommendedPitchShift: 0,
        timbreSummary: 'Deep baritone',
        directorPersonaEn: 'Deep baritone',
        directorPersonaZh: '低沉男中音',
      },
    },
  });

  assert.equal(manifest.brand, 'AvESLuTion Voice');
  assert.equal(manifest.targetLufs, -14);
  assert.equal(manifest.customVoiceRef?.transcript, 'Hello from my home studio.');
  assert.ok((manifest.customVoiceRef?.wavBase64.length ?? 0) > 64);
});

test('parseImportedDriveArtifact imports vo_result_pack.zip with master_vo.wav and cues.json', async () => {
  const samples = new Float32Array(24000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.25 * Math.sin((2 * Math.PI * 330 * i) / 24000);
  }
  const wavBytes = encodeWav(samples, 24000);
  const cuesJson = new TextEncoder().encode(
    JSON.stringify({
      brand: 'AvESLuTion Voice',
      title: 'Drive Rendered Episode',
      engineUsed: 'onnx',
      voiceName: 'OfflineQuentin',
      language: 'en',
      styleId: 'documentary',
      cues: [
        {
          speaker: 'Quentin',
          voiceName: 'OfflineQuentin',
          text: 'Hello from Google Drive.',
          startSec: 0.05,
          endSec: 0.95,
        },
      ],
    })
  );

  const zipBytes = buildZipArchive([
    { path: 'master_vo.wav', data: wavBytes },
    { path: 'cues.json', data: cuesJson },
  ]);

  const imported = await parseImportedDriveArtifact(zipBytes, 'vo_result_pack.zip');
  assert.equal(imported.kind, 'project');
  if (imported.kind === 'project') {
    assert.equal(imported.project.title, 'Drive Rendered Episode');
    assert.equal(imported.engineUsed, 'onnx');
    assert.equal(imported.cueCount, 1);
    assert.equal(imported.project.speakerSegments?.[0].speaker, 'Quentin');
    assert.ok(imported.project.durationSec > 0.9);
  }
});

test('parseImportedDriveArtifact imports vo_job.json back into Studio', async () => {
  const jsonBytes = new TextEncoder().encode(
    JSON.stringify({
      title: 'Bilingual Job',
      language: 'zh',
      voiceName: 'OfflineFemale',
      styleId: 'conversational',
      script: '欢迎来到离线语音工作流。',
      targetLufs: -16,
    })
  );
  const imported = await parseImportedDriveArtifact(jsonBytes, 'vo_job.json');
  assert.equal(imported.kind, 'job');
  if (imported.kind === 'job') {
    assert.equal(imported.job.title, 'Bilingual Job');
    assert.equal(imported.job.language, 'zh');
    assert.equal(imported.job.voiceName, 'OfflineFemale');
  }
});

test('parseImportedDriveArtifact seamlessly decodes MP3-only vo_result_pack.zip (<10 MB Drive mode)', async () => {
  const samples = new Float32Array(24000);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / 24000);
  }
  const expectedWav = encodeWav(samples, 24000);
  const fakeMp3Payload = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const cuesJson = new TextEncoder().encode(
    JSON.stringify({
      brand: 'AvESLuTion Voice',
      version: '1.1.2',
      title: 'Long 180s Episode MP3 Pack',
      engineUsed: 'ingest',
      voiceName: 'OfflineQuentin',
      language: 'en',
      styleId: 'documentary',
      cues: [
        {
          speaker: 'Quentin',
          voiceName: 'OfflineQuentin',
          text: 'Tier 1 Studio Ingest rendered under 10 MB.',
          startSec: 0.04,
          endSec: 0.96,
        },
      ],
    })
  );

  const zipBytes = buildZipArchive([
    { path: 'master_vo.mp3', data: fakeMp3Payload },
    { path: 'cues.json', data: cuesJson },
  ]);

  let decoderCalledWithBytes = 0;
  const imported = await parseImportedDriveArtifact(zipBytes, 'vo_result_pack.zip', 'mp3', {
    decodeAudioToWav: async (mp3Bytes) => {
      decoderCalledWithBytes = mp3Bytes.byteLength;
      return expectedWav;
    },
  });

  assert.equal(decoderCalledWithBytes, fakeMp3Payload.byteLength);
  assert.equal(imported.kind, 'project');
  if (imported.kind === 'project') {
    assert.equal(imported.project.title, 'Long 180s Episode MP3 Pack');
    assert.equal(imported.engineUsed, 'ingest');
    assert.equal(imported.cueCount, 1);
    assert.ok(imported.project.durationSec > 0.9);
  }
});

test('parseImportedDriveArtifact rejects malformed files cleanly and sanitizes unknown voice/style IDs', async () => {
  await assert.rejects(
    () => parseImportedDriveArtifact(new TextEncoder().encode('{not valid json'), 'broken.json'),
    /Invalid or unsupported file format/
  );

  const wavBytes = encodeWav(new Float32Array(12000), 24000);
  const cuesJson = new TextEncoder().encode(
    JSON.stringify({
      title: 'Sanitized Voice Test',
      voiceName: 'NonExistentVoice',
      styleId: 'nonexistent-style',
      language: 'en',
      cues: [{ text: 'Hello.', startSec: 0, endSec: 0.5 }],
    })
  );
  const zipBytes = buildZipArchive([
    { path: 'master_vo.wav', data: wavBytes },
    { path: 'cues.json', data: cuesJson },
  ]);
  const imported = await parseImportedDriveArtifact(zipBytes, 'vo_result_pack.zip');
  assert.equal(imported.kind, 'project');
  if (imported.kind === 'project') {
    assert.equal(imported.project.voiceName, 'OfflineQuentin');
    assert.equal(imported.project.styleId, 'documentary');
  }
});

