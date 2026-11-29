import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVoiceDisplayName,
  NARRATOR_STYLES,
  VOICE_PROFILES,
  type AudioProject,
} from '../types/audio';
import {
  findMatchingOfflineStyleClip,
  getOfflineStyleClip,
  isBundledOfflineVoice,
  OFFLINE_ARTHUR_CLIPS,
  OFFLINE_FEMALE_CLIPS,
  OFFLINE_MALE_CLIPS,
  OFFLINE_QUENTIN_CLIPS,
} from './offlineTts';
import {
  analyzeScript,
  buildExportFilename,
  buildSrtSubtitles,
  detectScriptLanguage,
  estimateExportBytes,
  filterAndSortProjects,
  findActiveSegmentIndex,
  formatDuration,
  formatPitchLabel,
  formatSrtTimestamp,
  resolveTranslationDirection,
  shouldAutoTranslateOnSwitch,
  splitLongScriptIntoChapters,
  splitScriptIntoTimedSegments,
  summarizeProjects,
} from './projectLogic';

const mockProjects: AudioProject[] = [
  {
    id: '1',
    title: 'Alpha Briefing',
    text: 'Quarterly earnings summary in English.',
    language: 'en',
    voiceName: 'Charon',
    styleId: 'news',
    speed: 1.0,
    pitchSemitones: 0,
    preferredFormat: 'mp3',
    source: 'generated',
    durationSec: 12,
    sampleRate: 24000,
    waveformPeaks: [0.2, 0.5],
    favorite: true,
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: '2',
    title: '江南故事',
    text: '这是一段优美的中文有声书测试文本。',
    language: 'zh',
    voiceName: 'Kore',
    styleId: 'storyteller',
    speed: 1.1,
    pitchSemitones: 1,
    preferredFormat: 'wav',
    source: 'generated',
    durationSec: 25,
    sampleRate: 24000,
    waveformPeaks: [0.3, 0.7],
    favorite: false,
    createdAt: 3000,
    updatedAt: 3000,
  },
  {
    id: '3',
    title: 'Field Mic Recording',
    text: 'Ambient voice memo.',
    language: 'en',
    voiceName: 'Zephyr',
    styleId: 'conversational',
    speed: 1.0,
    pitchSemitones: 0,
    preferredFormat: 'wav',
    source: 'recording',
    durationSec: 8,
    sampleRate: 24000,
    waveformPeaks: [0.1, 0.4],
    favorite: false,
    createdAt: 2000,
    updatedAt: 2000,
  },
];

test('analyzeScript counts English words, Chinese characters, sentences, and speaking rates', () => {
  const en = analyzeScript('Hello world from Sonora studio. Ready to record.', 'en', 1.0);
  assert.equal(en.wordCount, 8);
  assert.equal(en.wordOrHanziCount, 8);
  assert.equal(en.sentenceCount, 2);
  assert.equal(en.speakingRateLabel, '150 wpm');
  assert.equal(en.unitLabel, 'words');
  assert.ok(en.estimatedDurationSec > 0);

  const zh = analyzeScript('欢迎使用语音工作室。开始录制吧！', 'zh', 1.0);
  assert.equal(zh.cjkCount, 14);
  assert.equal(zh.wordCount, 14);
  assert.equal(zh.sentenceCount, 2);
  assert.equal(zh.speakingRateLabel, '216 chars/min');
  assert.equal(zh.unitLabel, 'chars');

  const zhFast = analyzeScript('欢迎使用语音工作室。开始录制吧！', 'zh', 2.0);
  assert.ok(zhFast.estimatedDurationSec < zh.estimatedDurationSec);
  assert.equal(zhFast.speakingRateLabel, '432 chars/min');
});

test('detectScriptLanguage suggests switching when script language mismatches active mode', () => {
  assert.equal(detectScriptLanguage('这是一段完整的中文旁白测试脚本。', 'en'), 'zh');
  assert.equal(detectScriptLanguage('This is a full English narration script.', 'zh'), 'en');
  assert.equal(detectScriptLanguage('This is an English script.', 'en'), null);
  assert.equal(detectScriptLanguage('这是一段中文脚本。', 'zh'), null);
  assert.equal(detectScriptLanguage('Hi', 'zh'), null);
});

test('splitScriptIntoTimedSegments maps English and Chinese sentences proportionally', () => {
  const enSegs = splitScriptIntoTimedSegments(
    'First sentence here. Second longer sentence for pacing alignment! Final note.',
    10
  );
  assert.equal(enSegs.length, 3);
  assert.equal(enSegs[0].startSec, 0);
  assert.equal(enSegs[enSegs.length - 1].endSec, 10);
  assert.equal(findActiveSegmentIndex(enSegs, 0.1), 0);
  assert.equal(findActiveSegmentIndex(enSegs, 9.9), 2);

  const zhSegs = splitScriptIntoTimedSegments('青砖黛瓦之间。雨水顺着飞檐滑落。', 6);
  assert.equal(zhSegs.length, 2);
  assert.equal(zhSegs[1].endRatio, 1);
});

test('estimateExportBytes scales with WAV sample rate and MP3 bitrate', () => {
  const wavBytes = estimateExportBytes(10, 24000, 'wav');
  assert.equal(wavBytes, 44 + 10 * 24000 * 2);

  const mp3Low = estimateExportBytes(10, 24000, 'mp3', 128);
  const mp3High = estimateExportBytes(10, 24000, 'mp3', 256);
  assert.equal(mp3Low, 160000);
  assert.equal(mp3High, 320000);
});

test('filterAndSortProjects filters by language, source, favorite, and query', () => {
  const zhOnly = filterAndSortProjects(mockProjects, {
    query: '',
    source: 'all',
    language: 'zh',
    favoritesOnly: false,
    sortBy: 'newest',
  });
  assert.equal(zhOnly.length, 1);
  assert.equal(zhOnly[0].id, '2');

  const recordings = filterAndSortProjects(mockProjects, {
    query: '',
    source: 'recording',
    language: 'all',
    favoritesOnly: false,
    sortBy: 'newest',
  });
  assert.equal(recordings.length, 1);
  assert.equal(recordings[0].id, '3');

  const byDuration = filterAndSortProjects(mockProjects, {
    query: '',
    source: 'all',
    language: 'all',
    favoritesOnly: false,
    sortBy: 'duration',
  });
  assert.deepEqual(
    byDuration.map((p) => p.id),
    ['2', '1', '3']
  );

  const searchHit = filterAndSortProjects(mockProjects, {
    query: 'charon',
    source: 'all',
    language: 'all',
    favoritesOnly: false,
    sortBy: 'newest',
  });
  assert.equal(searchHit.length, 1);
  assert.equal(searchHit[0].id, '1');
});

test('buildExportFilename sanitizes unsafe characters and supports Chinese titles', () => {
  assert.equal(buildExportFilename('My / Episode: #1?', 'mp3', 'en'), 'My-Episode-#1.mp3');
  assert.equal(buildExportFilename('江南故事 01', 'wav', 'zh'), '江南故事-01.wav');
  assert.equal(buildExportFilename('   ', 'mp3', 'en'), 'aveslution-voice.mp3');
});

test('formatting and summary helpers return exact values', () => {
  assert.equal(formatDuration(75), '01:15');
  assert.equal(formatPitchLabel(0), '0 st');
  assert.equal(formatPitchLabel(3), '+3 st');
  assert.equal(formatPitchLabel(-2), '-2 st');

  const summary = summarizeProjects(mockProjects);
  assert.equal(summary.totalCount, 3);
  assert.equal(summary.generatedCount, 2);
  assert.equal(summary.recordingCount, 1);
  assert.equal(summary.englishCount, 2);
  assert.equal(summary.chineseCount, 1);
  assert.equal(summary.totalDurationSec, 45);
});

test('voice catalog includes old man, old woman, child boy/girl, and teenager male/female personas', () => {
  const requiredRoles = [
    'Old Man',
    'Old Woman',
    'Male Child',
    'Female Child',
    'Teenager Male',
    'Teenager Female',
  ];

  for (const role of requiredRoles) {
    const found = VOICE_PROFILES.find((v) => v.roleLabel === role);
    assert.ok(found, `Expected voice profile for role: ${role}`);
    assert.equal(found.ttsModel, 'gemini-3.8-flash-tts');
    assert.ok(found.personaInstructionEn && found.personaInstructionEn.length > 20);
    assert.ok(found.personaInstructionZh && found.personaInstructionZh.length > 10);
  }

  assert.equal(formatVoiceDisplayName('ElderMan', 'en'), 'Arthur (Old Man)');
  assert.equal(formatVoiceDisplayName('FemaleChild', 'zh'), 'Mia · 女童');

  const elderProject: AudioProject = {
    ...mockProjects[0],
    id: 'elder-1',
    voiceName: 'ElderMan',
  };
  const foundByRole = filterAndSortProjects([elderProject], {
    query: 'old man',
    source: 'all',
    language: 'all',
    favoritesOnly: false,
    sortBy: 'newest',
  });
  assert.equal(foundByRole.length, 1);
});

test('auto-translate and translation direction helpers handle EN <-> ZH seamlessly', () => {
  assert.deepEqual(
    resolveTranslationDirection('Hello world, welcome to Aveslution Voice.', 'en'),
    { sourceLanguage: 'en', targetLanguage: 'zh' }
  );
  assert.deepEqual(
    resolveTranslationDirection('欢迎来到 Aveslution 语音工作室。', 'zh'),
    { sourceLanguage: 'zh', targetLanguage: 'en' }
  );
  // Chinese pasted while English mode is active translates Chinese -> English
  assert.deepEqual(
    resolveTranslationDirection('这是一段完整的中文旁白测试脚本。', 'en'),
    { sourceLanguage: 'zh', targetLanguage: 'en' }
  );

  // Auto-translate triggers when switching English -> Chinese on English text
  assert.equal(
    shouldAutoTranslateOnSwitch({
      autoTranslate: true,
      text: 'Welcome to Aveslution Voice.',
      currentLang: 'en',
      nextLang: 'zh',
    }),
    true
  );
  // Skips when autoTranslate is off or text is already in target language
  assert.equal(
    shouldAutoTranslateOnSwitch({
      autoTranslate: false,
      text: 'Welcome to Aveslution Voice.',
      currentLang: 'en',
      nextLang: 'zh',
    }),
    false
  );
  assert.equal(
    shouldAutoTranslateOnSwitch({
      autoTranslate: true,
      text: '这是一段已经写好的中文旁白。',
      currentLang: 'en',
      nextLang: 'zh',
    }),
    false
  );
});

test('splitLongScriptIntoChapters splits long scripts cleanly without dropping content', () => {
  const longText = [
    'First paragraph sentence one. First paragraph sentence two.',
    'Second paragraph with more narration content to cross the limit.',
    'Third paragraph closing thoughts.',
  ].join('\n\n');

  const chapters = splitLongScriptIntoChapters(longText, 70);
  assert.ok(chapters.length >= 2);
  assert.ok(chapters.every((c) => c.length <= 70));
  assert.ok(chapters.join(' ').includes('First paragraph'));
  assert.ok(chapters.join(' ').includes('Third paragraph closing thoughts.'));
});

test('buildSrtSubtitles formats valid SRT cues with optional speaker labels', () => {
  assert.equal(formatSrtTimestamp(65.432), '00:01:05,432');
  const srt = buildSrtSubtitles([
    { text: 'Welcome back.', startSec: 0, endSec: 2.5, speaker: 'Kore' },
    { text: 'Glad to be here.', startSec: 2.8, endSec: 5.1, speaker: 'Charon' },
  ]);
  assert.ok(srt.includes('1\n00:00:00,000 --> 00:00:02,500\n[Kore] Welcome back.'));
  assert.ok(srt.includes('2\n00:00:02,800 --> 00:00:05,100\n[Charon] Glad to be here.'));
});

test('inline expression tags do not inflate word counts, trigger false language mismatches, or leak into SRT', () => {
  const stats = analyzeScript('[thoughtful] Hello world! [short pause] [chuckles] Ready now.', 'en', 1.0);
  assert.equal(stats.wordCount, 4);

  // Chinese script with English performance tags must stay Chinese (no false EN mismatch)
  assert.equal(
    detectScriptLanguage('[thoughtful] 欢迎回到语音工作室。[chuckles] 一起开始创作吧。', 'zh'),
    null
  );

  const segments = splitScriptIntoTimedSegments('[whisper] First line. [excited] Second line!', 6);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].text, 'First line.');
  assert.equal(segments[1].text, 'Second line!');
});

test('Clara offline female voice profile is configured for warm bilingual narration', () => {
  const clara = VOICE_PROFILES.find((v) => v.id === 'OfflineFemale');
  assert.ok(clara, 'Expected OfflineFemale voice profile');
  assert.equal(clara.name, 'Clara');
  assert.equal(clara.isOffline, true);
  assert.equal(clara.ageGroup, 'offline');
  assert.ok(clara.timbre.toLowerCase().includes('warm'));
  assert.equal(formatVoiceDisplayName('OfflineFemale', 'en'), 'Clara (Offline Female)');
  assert.equal(formatVoiceDisplayName('OfflineFemale', 'zh'), 'Clara · 离线女声');
  assert.equal(OFFLINE_FEMALE_CLIPS.length, 12);
});

test('Miles offline male voice profile and all 12 EN/ZH narrator style clips are configured', () => {
  const miles = VOICE_PROFILES.find((v) => v.id === 'OfflineMale');
  assert.ok(miles, 'Expected OfflineMale voice profile');
  assert.equal(miles.name, 'Miles');
  assert.equal(miles.gender, 'Male');
  assert.equal(miles.isOffline, true);
  assert.equal(miles.ageGroup, 'offline');
  assert.ok(miles.timbre.toLowerCase().includes('bright'));
  assert.ok(miles.timbre.toLowerCase().includes('lively'));
  assert.ok(miles.timbre.toLowerCase().includes('resonance'));
  assert.equal(formatVoiceDisplayName('OfflineMale', 'en'), 'Miles (Offline Male)');
  assert.equal(formatVoiceDisplayName('OfflineMale', 'zh'), 'Miles · 离线男声');
  assert.equal(isBundledOfflineVoice('OfflineMale'), true);
  assert.equal(isBundledOfflineVoice('OfflineFemale'), true);
  assert.equal(isBundledOfflineVoice('Kore'), false);

  assert.equal(OFFLINE_MALE_CLIPS.length, 12);
  for (const lang of ['en', 'zh'] as const) {
    for (const style of NARRATOR_STYLES) {
      const clip = getOfflineStyleClip(lang, style.id, 'OfflineMale');
      assert.equal(clip.language, lang);
      assert.equal(clip.styleId, style.id);
      assert.equal(clip.url, `/offline-voices/miles-${lang}-${style.id}.wav`);
      const matched = findMatchingOfflineStyleClip(clip.text, lang, style.id, 'OfflineMale');
      assert.ok(matched, `Expected exact offline match for miles-${lang}-${style.id}`);
      const taggedMatch = findMatchingOfflineStyleClip(
        `[excited] ${clip.text}`,
        lang,
        style.id,
        'OfflineMale'
      );
      assert.ok(taggedMatch, `Expected tag-stripped offline match for miles-${lang}-${style.id}`);
    }
  }
});

test('Quentin cloned offline voice profile and all 12 EN/ZH clips are configured', () => {
  const quentin = VOICE_PROFILES.find((v) => v.id === 'OfflineQuentin');
  assert.ok(quentin, 'Expected OfflineQuentin voice profile');
  assert.equal(quentin.name, 'Quentin');
  assert.equal(quentin.gender, 'Male');
  assert.equal(quentin.isOffline, true);
  assert.equal(quentin.ageGroup, 'offline');
  assert.equal(quentin.ttsModel, 'gemini-3.8-flash-tts');
  assert.equal(isBundledOfflineVoice('OfflineQuentin'), true);
  assert.equal(OFFLINE_QUENTIN_CLIPS.length, 12);

  for (const lang of ['en', 'zh'] as const) {
    for (const style of NARRATOR_STYLES) {
      const clip = getOfflineStyleClip(lang, style.id, 'OfflineQuentin');
      assert.equal(clip.language, lang);
      assert.equal(clip.styleId, style.id);
      assert.equal(clip.url, `/offline-voices/quentin-${lang}-${style.id}.wav`);
      const matched = findMatchingOfflineStyleClip(clip.text, lang, style.id, 'OfflineQuentin');
      assert.ok(matched, `Expected exact offline match for quentin-${lang}-${style.id}`);
    }
  }
});

test('Arthur offline aged baritone voice profile and all 12 EN/ZH clips are configured', () => {
  const arthur = VOICE_PROFILES.find((v) => v.id === 'ElderMan');
  assert.ok(arthur, 'Expected ElderMan (Arthur) voice profile');
  assert.equal(arthur.name, 'Arthur');
  assert.equal(arthur.gender, 'Male');
  assert.equal(isBundledOfflineVoice('ElderMan'), true);
  assert.equal(OFFLINE_ARTHUR_CLIPS.length, 12);

  for (const lang of ['en', 'zh'] as const) {
    for (const style of NARRATOR_STYLES) {
      const clip = getOfflineStyleClip(lang, style.id, 'ElderMan');
      assert.equal(clip.language, lang);
      assert.equal(clip.styleId, style.id);
      assert.equal(clip.url, `/offline-voices/arthur-${lang}-${style.id}.wav`);
      const matched = findMatchingOfflineStyleClip(clip.text, lang, style.id, 'ElderMan');
      assert.ok(matched, `Expected exact offline match for arthur-${lang}-${style.id}`);
    }
  }
});


