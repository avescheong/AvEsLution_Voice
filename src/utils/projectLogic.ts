import {
  getVoiceProfile,
  type AudioProject,
  type ExportFormat,
  type LanguageCode,
  type ProjectSource,
} from '../types/audio';
import { stripExpressionTags } from './expressionTags';

export type ProjectSortKey = 'newest' | 'oldest' | 'name' | 'duration';
export type Mp3BitrateKbps = 128 | 192 | 256;

export interface ProjectFilterState {
  query: string;
  source: 'all' | ProjectSource;
  language: 'all' | LanguageCode;
  favoritesOnly: boolean;
  sortBy: ProjectSortKey;
}

export interface ScriptStats {
  charCount: number;
  wordCount: number;
  cjkCount: number;
  wordOrHanziCount: number;
  sentenceCount: number;
  speakingRateLabel: string;
  unitLabel: string;
  estimatedDurationSec: number;
}

export interface TimedScriptSegment {
  id: number;
  text: string;
  startSec: number;
  endSec: number;
  startRatio: number;
  endRatio: number;
}

export function analyzeScript(
  text: string,
  language: LanguageCode,
  speed = 1.0
): ScriptStats {
  const trimmed = text.trim();
  const spokenText = stripExpressionTags(trimmed);
  const clampedSpeed = Math.max(0.5, Math.min(2.0, speed));

  if (!trimmed) {
    return {
      charCount: 0,
      wordCount: 0,
      cjkCount: 0,
      wordOrHanziCount: 0,
      sentenceCount: 0,
      speakingRateLabel:
        language === 'zh'
          ? `${Math.round(216 * clampedSpeed)} chars/min`
          : `${Math.round(150 * clampedSpeed)} wpm`,
      unitLabel: language === 'zh' ? 'chars' : 'words',
      estimatedDurationSec: 0,
    };
  }

  const cjkMatches = spokenText.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? [];
  const latinWords = spokenText.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];

  const sentences = splitRawSentences(spokenText);
  const cjkCount = cjkMatches.length;
  const latinCount = latinWords.length;
  const totalWords = latinCount + cjkCount;

  // Natural pauses for punctuation add ~0.22s per sentence break beyond the first
  const pauseOverheadSec = Math.max(0, sentences.length - 1) * 0.22;

  if (language === 'zh') {
    const baseSec = cjkCount / 3.6 + latinCount / 2.5 + pauseOverheadSec;
    return {
      charCount: trimmed.length,
      wordCount: totalWords,
      cjkCount,
      wordOrHanziCount: totalWords,
      sentenceCount: sentences.length,
      speakingRateLabel: `${Math.round(216 * clampedSpeed)} chars/min`,
      unitLabel: 'chars',
      estimatedDurationSec: Math.max(1, Math.round((baseSec / clampedSpeed) * 10) / 10),
    };
  }

  const baseSec = latinCount / 2.5 + cjkCount / 3.6 + pauseOverheadSec;
  return {
    charCount: trimmed.length,
    wordCount: totalWords,
    cjkCount,
    wordOrHanziCount: totalWords,
    sentenceCount: sentences.length,
    speakingRateLabel: `${Math.round(150 * clampedSpeed)} wpm`,
    unitLabel: totalWords === 1 ? 'word' : 'words',
    estimatedDurationSec: Math.max(1, Math.round((baseSec / clampedSpeed) * 10) / 10),
  };
}

/**
 * Detects if the user typed or pasted predominantly Chinese text while English is active,
 * or predominantly English text while Chinese is active. Returns the suggested language or null.
 */
export function detectScriptLanguage(
  text: string,
  currentLanguage: LanguageCode
): LanguageCode | null {
  const trimmed = stripExpressionTags(text).trim();
  if (trimmed.length < 6) return null;

  const cjkCount = (trimmed.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
  const latinCount = (trimmed.match(/[A-Za-z]/g) ?? []).length;
  const total = cjkCount + latinCount;
  if (total < 4) return null;

  const cjkRatio = cjkCount / total;
  if (currentLanguage === 'en' && cjkCount >= 4 && cjkRatio >= 0.45) {
    return 'zh';
  }
  if (currentLanguage === 'zh' && latinCount >= 12 && cjkRatio <= 0.15) {
    return 'en';
  }
  return null;
}

/**
 * Determines the natural source and target languages for a one-click translation action.
 * If the text is detected as the opposite language of the active mode (e.g. Chinese pasted
 * while English is selected), translates into the active mode; otherwise translates to the
 * opposite language.
 */
export function resolveTranslationDirection(
  text: string,
  activeLanguage: LanguageCode
): { sourceLanguage: LanguageCode; targetLanguage: LanguageCode } {
  const detectedMismatch = detectScriptLanguage(text, activeLanguage);
  if (detectedMismatch) {
    return {
      sourceLanguage: detectedMismatch,
      targetLanguage: activeLanguage,
    };
  }
  return {
    sourceLanguage: activeLanguage,
    targetLanguage: activeLanguage === 'en' ? 'zh' : 'en',
  };
}

/**
 * Decides whether switching the language selector should trigger auto-translation.
 * Skips redundant translation if the script is empty or already written in nextLang.
 */
export function shouldAutoTranslateOnSwitch(params: {
  autoTranslate: boolean;
  text: string;
  currentLang: LanguageCode;
  nextLang: LanguageCode;
}): boolean {
  if (!params.autoTranslate) return false;
  if (params.currentLang === params.nextLang) return false;
  if (!params.text.trim()) return false;
  const detectedMismatch = detectScriptLanguage(params.text, params.currentLang);
  if (detectedMismatch === params.nextLang) {
    return false;
  }
  return true;
}

function splitRawSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Split after full-width Chinese sentence punctuation (no space required),
  // after English sentence punctuation followed by whitespace, or on newlines.
  const parts = normalized
    .split(/(?<=[。！？；])\s*|(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  return parts.length > 0 ? parts : [normalized];
}

/**
 * Splits a long script into cleanly bounded chapters (<= maxChars each)
 * without dropping characters, preferring paragraph, sentence, then space boundaries.
 */
export function splitLongScriptIntoChapters(text: string, maxChars = 3500): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chapters: string[] = [];
  let cursor = 0;

  while (cursor < normalized.length) {
    while (cursor < normalized.length && /\s/.test(normalized[cursor])) {
      cursor += 1;
    }
    if (cursor >= normalized.length) break;

    if (normalized.length - cursor <= maxChars) {
      const tail = normalized.slice(cursor).trim();
      if (tail) chapters.push(tail);
      break;
    }

    const windowEnd = cursor + maxChars;
    const minSearchStart = cursor + Math.floor(maxChars * 0.45);
    const slice = normalized.slice(cursor, windowEnd);

    let splitAt = -1;
    const paraBreak = slice.lastIndexOf('\n\n');
    if (paraBreak > 0 && cursor + paraBreak >= minSearchStart) {
      splitAt = cursor + paraBreak;
    }

    if (splitAt < 0) {
      const lineBreak = slice.lastIndexOf('\n');
      if (lineBreak > 0 && cursor + lineBreak >= minSearchStart) {
        splitAt = cursor + lineBreak;
      }
    }

    if (splitAt < 0) {
      const sentenceMatches = [...slice.matchAll(/[。！？；.!?]+(?=\s|$)/g)];
      if (sentenceMatches.length > 0) {
        const lastMatch = sentenceMatches[sentenceMatches.length - 1];
        if (typeof lastMatch.index === 'number') {
          const candidate = cursor + lastMatch.index + lastMatch[0].length;
          if (candidate >= minSearchStart) {
            splitAt = candidate;
          }
        }
      }
    }

    if (splitAt < 0) {
      const spaceBreak = slice.lastIndexOf(' ');
      if (spaceBreak > 0 && cursor + spaceBreak >= minSearchStart) {
        splitAt = cursor + spaceBreak;
      }
    }

    if (splitAt <= cursor) {
      splitAt = windowEnd;
    }

    const chunk = normalized.slice(cursor, splitAt).trim();
    if (chunk) {
      chapters.push(chunk);
    }
    cursor = splitAt;
  }

  return chapters;
}

export function formatSrtTimestamp(seconds: number): string {
  const safeMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(safeMs / 3_600_000);
  const mins = Math.floor((safeMs % 3_600_000) / 60_000);
  const secs = Math.floor((safeMs % 60_000) / 1000);
  const ms = safeMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtSubtitles(
  segments: Array<{ text: string; startSec: number; endSec: number; speaker?: string }>
): string {
  const valid = segments.filter((s) => s.text.trim().length > 0);
  return valid
    .map((seg, idx) => {
      const start = formatSrtTimestamp(seg.startSec);
      const end = formatSrtTimestamp(Math.max(seg.startSec + 0.1, seg.endSec));
      const line = seg.speaker ? `[${seg.speaker}] ${seg.text.trim()}` : seg.text.trim();
      return `${idx + 1}\n${start} --> ${end}\n${line}`;
    })
    .join('\n\n');
}

/**
 * Splits a script into proportionally timed segments across an audio clip's duration
 * so the waveform player can show interactive chapter markers and live teleprompter sync.
 */
export function splitScriptIntoTimedSegments(
  text: string,
  durationSec: number
): TimedScriptSegment[] {
  const sentences = splitRawSentences(stripExpressionTags(text));
  if (sentences.length === 0 || durationSec <= 0) return [];

  const weights = sentences.map((s) => {
    const cjk = (s.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length;
    const latinWords = s
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
      .split(/\s+/)
      .filter(Boolean).length;
    // Weight reflects approximate speaking time (Chinese char ~0.28s, English word ~0.40s) + clause pause
    return Math.max(0.6, cjk * 0.28 + latinWords * 0.4 + 0.25);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let cursor = 0;

  return sentences.map((sentence, idx) => {
    const share = weights[idx] / totalWeight;
    const startRatio = cursor;
    const endRatio = idx === sentences.length - 1 ? 1 : Math.min(1, cursor + share);
    cursor = endRatio;

    return {
      id: idx,
      text: sentence,
      startRatio,
      endRatio,
      startSec: Number((startRatio * durationSec).toFixed(2)),
      endSec: Number((endRatio * durationSec).toFixed(2)),
    };
  });
}

export function findActiveSegmentIndex(
  segments: TimedScriptSegment[],
  currentTimeSec: number
): number {
  if (segments.length === 0) return -1;
  if (currentTimeSec <= 0) return 0;
  for (let i = 0; i < segments.length; i++) {
    if (currentTimeSec >= segments[i].startSec && currentTimeSec < segments[i].endSec) {
      return i;
    }
  }
  return segments.length - 1;
}

export function estimateExportBytes(
  durationSec: number,
  sampleRate: number,
  format: ExportFormat,
  mp3BitrateKbps: Mp3BitrateKbps = 128
): number {
  const safeDuration = Math.max(0, durationSec);
  if (format === 'wav') {
    // 16-bit mono PCM + 44-byte RIFF header
    return Math.round(44 + safeDuration * sampleRate * 2);
  }
  // CBR MP3 bytes = (kbps * 1000 / 8) * seconds
  return Math.round(((mp3BitrateKbps * 1000) / 8) * safeDuration);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationPrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const wholeSecs = Math.floor(rem);
  const tenths = Math.floor((rem - wholeSecs) * 10);
  return `${String(mins).padStart(2, '0')}:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
}

export function formatPitchLabel(semitones: number): string {
  if (semitones === 0) return '0 st';
  return semitones > 0 ? `+${semitones} st` : `${semitones} st`;
}

export function formatSpeedLabel(speed: number): string {
  return `${speed.toFixed(2)}x`;
}

export function buildExportFilename(
  title: string,
  format: ExportFormat,
  language: LanguageCode
): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  const base = cleaned || (language === 'zh' ? 'aveslution-voice-中文音频' : 'aveslution-voice');
  return `${base}.${format}`;
}

export function filterAndSortProjects(
  projects: AudioProject[],
  filters: ProjectFilterState
): AudioProject[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  const filtered = projects.filter((project) => {
    if (filters.source !== 'all' && project.source !== filters.source) {
      return false;
    }
    if (filters.language !== 'all' && project.language !== filters.language) {
      return false;
    }
    if (filters.favoritesOnly && !project.favorite) {
      return false;
    }
    if (normalizedQuery) {
      const voice = getVoiceProfile(project.voiceName);
      const haystack =
        `${project.title} ${project.text} ${project.voiceName} ${voice.name} ${voice.zhName} ${voice.roleLabel} ${voice.zhRoleLabel} ${project.styleId}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'oldest':
        return a.createdAt - b.createdAt;
      case 'name':
        return a.title.localeCompare(b.title);
      case 'duration':
        return b.durationSec - a.durationSec;
      case 'newest':
      default:
        return b.createdAt - a.createdAt;
    }
  });
}

export function summarizeProjects(projects: AudioProject[]): {
  totalCount: number;
  generatedCount: number;
  recordingCount: number;
  englishCount: number;
  chineseCount: number;
  totalDurationSec: number;
} {
  return projects.reduce(
    (acc, item) => {
      acc.totalCount += 1;
      if (item.source === 'recording') acc.recordingCount += 1;
      else acc.generatedCount += 1;
      if (item.language === 'zh') acc.chineseCount += 1;
      else acc.englishCount += 1;
      acc.totalDurationSec += item.durationSec;
      return acc;
    },
    {
      totalCount: 0,
      generatedCount: 0,
      recordingCount: 0,
      englishCount: 0,
      chineseCount: 0,
      totalDurationSec: 0,
    }
  );
}
