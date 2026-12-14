import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSeedDemoWav } from './audioProcessing';
import {
  buildChapterMarkersEdl,
  buildFcpxmlDocument,
  buildFrameAccurateSrt,
  buildNleBundleZip,
  escapeXmlAttr,
  framesToFcpTime,
  framesToSmpte,
  getFrameRateSpec,
  secondsToFrames,
} from './nleExport';
import { readZipArchive } from './zipBuilder';

test('frame quantization and FCPXML rational time math stay exact across cinema and NTSC rates', () => {
  const fps30 = getFrameRateSpec('30');
  assert.equal(secondsToFrames(2.5, fps30), 75);
  assert.equal(framesToFcpTime(0, fps30), '0s');
  assert.equal(framesToFcpTime(75, fps30), '5/2s');
  assert.equal(framesToSmpte(90, fps30, 1), '01:00:03:00');

  const fps2997 = getFrameRateSpec('29.97');
  assert.equal(framesToFcpTime(1, fps2997), '1001/30000s');
  assert.equal(framesToFcpTime(30, fps2997), '1001/1000s');

  const fps23976 = getFrameRateSpec('23.976');
  assert.equal(framesToFcpTime(24, fps23976), '1001/1000s');
});

test('buildFrameAccurateSrt snaps cues to frame grid, removes expression tags, and prevents overlap', () => {
  const srt = buildFrameAccurateSrt(
    [
      {
        speaker: 'Quentin',
        text: '[thoughtful] Welcome to the broadcast.',
        startSec: 0.0,
        endSec: 2.01,
      },
      {
        speaker: 'Clara',
        text: '[warm] Every frame aligns cleanly!',
        // Intentionally overlapping startSec to verify clamp
        startSec: 1.95,
        endSec: 4.5,
      },
    ],
    5.0,
    '30'
  );

  assert.ok(!srt.includes('[thoughtful]'));
  assert.ok(!srt.includes('[warm]'));
  assert.ok(srt.includes('Quentin: Welcome to the broadcast.'));
  assert.ok(srt.includes('Clara: Every frame aligns cleanly!'));

  // Extract timestamps and verify non-overlap
  const matches = [...srt.matchAll(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/g)];
  assert.equal(matches.length, 2);
  const toMs = (ts: string) => {
    const [hms, ms] = ts.split(',');
    const [h, m, s] = hms.split(':').map(Number);
    return ((h * 3600 + m * 60 + s) * 1000) + Number(ms);
  };
  const cue1End = toMs(matches[0][2]);
  const cue2Start = toMs(matches[1][1]);
  assert.ok(cue2Start >= cue1End, `Expected cue2Start (${cue2Start}) >= cue1End (${cue1End})`);
});

test('buildFcpxmlDocument escapes XML characters and embeds chapter markers + speaker dialogue roles', () => {
  assert.equal(escapeXmlAttr(`A & B <"C"> 'D'`), 'A &amp; B &lt;&quot;C&quot;&gt; &apos;D&apos;');

  const xml = buildFcpxmlDocument({
    title: 'Q&A Episode "Part 1" — 双语测试',
    frameRate: '24',
    durationSec: 6.0,
    sampleRate: 24000,
    masterRelPath: 'media/master_vo.wav',
    segments: [
      { speaker: 'Quentin', text: 'Opening hook.', startSec: 0, endSec: 2.5 },
      { speaker: 'Clara', text: 'Key insight & summary.', startSec: 3.0, endSec: 6.0 },
    ],
  });

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<fcpxml version="1.10">'));
  assert.ok(xml.includes('name="FFVideoFormat1080p24"'));
  assert.ok(xml.includes('frameDuration="1/24s"'));
  assert.ok(xml.includes('Q&amp;A Episode &quot;Part 1&quot; — 双语测试'));
  assert.ok(xml.includes('<chapter-marker '));
  assert.ok(xml.includes('<marker '));
  assert.ok(xml.includes('src="./media/master_vo.wav"'));
});

test('buildChapterMarkersEdl generates valid CMX 3600 Resolve marker events', () => {
  const edl = buildChapterMarkersEdl(
    'Studio Episode',
    [
      { speaker: 'Quentin', text: 'Intro beat', startSec: 0, endSec: 2.0 },
      { speaker: 'Clara', text: 'Second chapter', startSec: 2.5, endSec: 5.0 },
    ],
    5.0,
    '30'
  );

  assert.ok(edl.includes('TITLE: Studio Episode'));
  assert.ok(edl.includes('FCM: NON-DROP FRAME'));
  assert.ok(edl.includes('001  001      V     C        00:00:00:00 00:00:00:01'));
  assert.ok(edl.includes('002  001      V     C        00:00:02:15 00:00:02:16'));
  assert.ok(edl.includes('|C:ResolveColorBlue |M:Quentin — Intro beat |D:1'));
  assert.ok(edl.includes('|C:ResolveColorCyan |M:Clara — Second chapter |D:1'));
});

test('buildNleBundleZip produces a valid multi-stem ZIP readable by readZipArchive', async () => {
  const clipA = generateSeedDemoWav('en-doc');
  const clipB = generateSeedDemoWav('zh-story');

  const bundle = buildNleBundleZip({
    title: 'Bilingual Episode 01',
    language: 'en',
    frameRate: '30',
    durationSec: clipA.durationSec + 0.4 + clipB.durationSec,
    sampleRate: clipA.sampleRate,
    masterWavBytes: clipA.wavBytes,
    segments: [
      {
        speaker: 'Quentin',
        text: 'Welcome to chapter one.',
        startSec: 0,
        endSec: clipA.durationSec,
      },
      {
        speaker: 'Clara',
        text: '欢迎来到第二章节。',
        startSec: clipA.durationSec + 0.4,
        endSec: clipA.durationSec + 0.4 + clipB.durationSec,
      },
    ],
    stemClips: [
      {
        title: 'Chapter 1 Intro',
        speaker: 'Quentin',
        text: 'Welcome to chapter one.',
        startSec: 0,
        endSec: clipA.durationSec,
        durationSec: clipA.durationSec,
        sampleRate: clipA.sampleRate,
        wavBytes: clipA.wavBytes,
      },
      {
        title: 'Chapter 2 城市清晨',
        speaker: 'Clara (科瑞)',
        text: '欢迎来到第二章节。',
        startSec: clipA.durationSec + 0.4,
        endSec: clipA.durationSec + 0.4 + clipB.durationSec,
        durationSec: clipB.durationSec,
        sampleRate: clipB.sampleRate,
        wavBytes: clipB.wavBytes,
      },
    ],
  });

  assert.ok(bundle.filename.endsWith('_NLE_30fps.zip'));
  assert.equal(bundle.stemCount, 2);
  assert.equal(bundle.cueCount, 2);
  assert.equal(bundle.markerCount, 2);
  assert.ok(bundle.fcpxml.includes('<gap name="Gap"'));
  assert.ok(!bundle.fcpxml.includes('Master Track Anchor'));
  assert.ok(bundle.fcpxml.includes('audioRole="dialogue.Quentin"'));
  assert.ok(bundle.fcpxml.includes('audioRole="dialogue.Clara"'));
  // Non-ASCII characters in media-rep src must be percent-encoded for Resolve/FCP relinking
  assert.ok(bundle.fcpxml.includes('%E5%9F%8E%E5%B8%82%E6%B8%85%E6%99%A8'));

  const entries = await readZipArchive(bundle.zipBytes);
  const paths = [...entries.keys()];
  assert.ok(paths.some((p) => p.endsWith('/timeline.fcpxml')));
  assert.ok(paths.some((p) => p.endsWith('/subtitles.srt')));
  assert.ok(paths.some((p) => p.endsWith('/chapters.edl')));
  assert.ok(paths.some((p) => p.endsWith('/chapters_youtube.txt')));
  assert.ok(paths.some((p) => p.endsWith('/markers.csv')));
  assert.ok(paths.some((p) => p.endsWith('/README_IMPORT.txt')));
  assert.ok(paths.some((p) => p.endsWith('/media/master_vo.wav')));
  assert.equal(
    paths.filter((p) => p.includes('/media/clips/') && p.endsWith('.wav')).length,
    2
  );
  const fcpxmlPath = paths.find((p) => p.endsWith('/timeline.fcpxml'))!;
  const decodedFcpxml = new TextDecoder().decode(entries.get(fcpxmlPath));
  assert.ok(decodedFcpxml.includes('<!DOCTYPE fcpxml>'));
});
