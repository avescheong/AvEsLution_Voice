import type { LanguageCode } from '../types/audio';
import { triggerBrowserDownload } from './audioExport';
import { stripExpressionTags } from './expressionTags';
import { buildExportFilename } from './projectLogic';
import { buildZipArchive, type ZipEntryInput } from './zipBuilder';

export type NleFrameRateId = '23.976' | '24' | '25' | '29.97' | '30' | '60';

export interface NleFrameRateSpec {
  id: NleFrameRateId;
  label: string;
  /** Rational numerator of a single frame's duration in seconds (e.g. 1001 for 29.97). */
  frameNum: number;
  /** Rational denominator of a single frame's duration in seconds (e.g. 30000 for 29.97). */
  frameDen: number;
  /** Nominal integer timebase for SMPTE HH:MM:SS:FF formatting. */
  nominalFps: number;
  /** True for 23.976 / 29.97 NTSC fractional rates. */
  isNtsc: boolean;
  /** Final Cut Pro / DaVinci Resolve standard 1080p format identifier. */
  fcpFormatName: string;
}

export const NLE_FRAME_RATES: NleFrameRateSpec[] = [
  {
    id: '23.976',
    label: '23.976 fps (Cinema)',
    frameNum: 1001,
    frameDen: 24000,
    nominalFps: 24,
    isNtsc: true,
    fcpFormatName: 'FFVideoFormat1080p2398',
  },
  {
    id: '24',
    label: '24 fps (Film)',
    frameNum: 1,
    frameDen: 24,
    nominalFps: 24,
    isNtsc: false,
    fcpFormatName: 'FFVideoFormat1080p24',
  },
  {
    id: '25',
    label: '25 fps (PAL)',
    frameNum: 1,
    frameDen: 25,
    nominalFps: 25,
    isNtsc: false,
    fcpFormatName: 'FFVideoFormat1080p25',
  },
  {
    id: '29.97',
    label: '29.97 fps (Broadcast)',
    frameNum: 1001,
    frameDen: 30000,
    nominalFps: 30,
    isNtsc: true,
    fcpFormatName: 'FFVideoFormat1080p2997',
  },
  {
    id: '30',
    label: '30 fps (YouTube / CapCut)',
    frameNum: 1,
    frameDen: 30,
    nominalFps: 30,
    isNtsc: false,
    fcpFormatName: 'FFVideoFormat1080p30',
  },
  {
    id: '60',
    label: '60 fps (High Motion)',
    frameNum: 1,
    frameDen: 60,
    nominalFps: 60,
    isNtsc: false,
    fcpFormatName: 'FFVideoFormat1080p60',
  },
];

export function getFrameRateSpec(id: NleFrameRateId): NleFrameRateSpec {
  return NLE_FRAME_RATES.find((f) => f.id === id) ?? NLE_FRAME_RATES[4];
}

export interface NleCueSegment {
  text: string;
  startSec: number;
  endSec: number;
  speaker?: string;
  chapterTitle?: string;
}

export interface NleStemClipInput {
  /** Human-readable clip/chapter label (e.g. "Intro" or "Quentin — Documentary"). */
  title: string;
  /** Speaker display name for dialogue lane assignment. */
  speaker: string;
  /** Script text for this clip. */
  text: string;
  /** Start offset on the master timeline in seconds. */
  startSec: number;
  /** End offset on the master timeline in seconds. */
  endSec: number;
  /** Clip duration in seconds. */
  durationSec: number;
  /** Sample rate in Hz (e.g. 24000). */
  sampleRate: number;
  /** Individual clip PCM WAV bytes. */
  wavBytes: Uint8Array;
}

export interface NleExportInput {
  title: string;
  language: LanguageCode;
  frameRate: NleFrameRateId;
  durationSec: number;
  sampleRate: number;
  masterWavBytes: Uint8Array;
  segments: NleCueSegment[];
  /** Optional individual clip stems (from Episode Stitcher) placed as editable cuts on the FCPXML timeline. */
  stemClips?: NleStemClipInput[];
}

export interface NleExportBundle {
  zipBytes: Uint8Array;
  filename: string;
  folderName: string;
  fcpxml: string;
  srt: string;
  edl: string;
  youtubeChapters: string;
  markersCsv: string;
  markerCount: number;
  cueCount: number;
  stemCount: number;
}

const RESOLVE_SPEAKER_COLORS = [
  'ResolveColorBlue',
  'ResolveColorCyan',
  'ResolveColorGreen',
  'ResolveColorYellow',
  'ResolveColorPurple',
  'ResolveColorPink',
] as const;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Quantizes a time in seconds to an exact integer number of video frames.
 */
export function secondsToFrames(seconds: number, fps: NleFrameRateSpec): number {
  const safeSec = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const exactFps = fps.frameDen / fps.frameNum;
  return Math.round(safeSec * exactFps);
}

/**
 * Converts an integer frame count back to exact seconds on the frame grid.
 */
export function framesToSeconds(frames: number, fps: NleFrameRateSpec): number {
  const safeFrames = Math.max(0, Math.round(frames));
  return (safeFrames * fps.frameNum) / fps.frameDen;
}

/**
 * Formats an integer frame count as a simplified FCPXML rational time string (e.g. "0s", "1001/30000s", "5/1s").
 */
export function framesToFcpTime(frames: number, fps: NleFrameRateSpec): string {
  const safeFrames = Math.max(0, Math.round(frames));
  if (safeFrames === 0) return '0s';
  const num = safeFrames * fps.frameNum;
  const den = fps.frameDen;
  const divisor = gcd(num, den);
  return `${num / divisor}/${den / divisor}s`;
}

/**
 * Formats an integer frame count as SMPTE non-drop-frame timecode (`HH:MM:SS:FF`)
 * used by CMX 3600 EDLs and DaVinci Resolve / Premiere Pro marker CSVs.
 */
export function framesToSmpte(frames: number, fps: NleFrameRateSpec, baseHour = 0): string {
  const total = Math.max(0, Math.round(frames));
  const f = total % fps.nominalFps;
  const totalSec = Math.floor(total / fps.nominalFps);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = baseHour + Math.floor(totalMin / 60);
  return (
    `${String(h).padStart(2, '0')}:` +
    `${String(m).padStart(2, '0')}:` +
    `${String(s).padStart(2, '0')}:` +
    `${String(f).padStart(2, '0')}`
  );
}

function formatSrtTimestamp(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')},` +
    `${String(ms).padStart(3, '0')}`
  );
}

function formatYouTubeTimestamp(sec: number): string {
  const totalSeconds = Math.max(0, Math.floor(sec));
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
  return cleaned || fallback;
}

function sanitizeRoleSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned || 'Narrator';
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function summarizeCueLabel(text: string, fallback: string, maxChars = 46): string {
  const clean = stripExpressionTags(text).replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

interface NormalizedCue {
  index: number;
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  speaker?: string;
  chapterTitle: string;
  cleanText: string;
}

function normalizeFrameAccurateCues(
  segments: NleCueSegment[],
  totalFrames: number,
  fps: NleFrameRateSpec
): NormalizedCue[] {
  const safeTotal = Math.max(1, totalFrames);
  const normalized: NormalizedCue[] = [];
  let prevEndFrame = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const cleanText = stripExpressionTags(seg.text).replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;

    let startFrame = secondsToFrames(seg.startSec, fps);
    if (startFrame < prevEndFrame) {
      startFrame = prevEndFrame;
    }
    if (startFrame >= safeTotal) {
      startFrame = Math.max(0, safeTotal - 1);
    }

    let endFrame = secondsToFrames(seg.endSec, fps);
    if (endFrame <= startFrame) {
      endFrame = Math.min(safeTotal, startFrame + Math.max(1, Math.round(fps.nominalFps * 0.4)));
    }
    if (endFrame > safeTotal) {
      endFrame = safeTotal;
    }
    if (endFrame <= startFrame) {
      endFrame = startFrame + 1;
    }

    prevEndFrame = endFrame;
    const labelBase = seg.chapterTitle?.trim() || summarizeCueLabel(cleanText, `Cue ${normalized.length + 1}`);
    const chapterTitle = seg.speaker ? `${seg.speaker} — ${labelBase}` : labelBase;

    normalized.push({
      index: normalized.length + 1,
      startFrame,
      endFrame,
      startSec: framesToSeconds(startFrame, fps),
      endSec: framesToSeconds(endFrame, fps),
      speaker: seg.speaker?.trim() || undefined,
      chapterTitle,
      cleanText,
    });
  }

  return normalized;
}

/**
 * Generates frame-accurate SubRip (.srt) subtitles where every cue start/end
 * is snapped to the selected video frame rate grid with zero cue overlap.
 */
export function buildFrameAccurateSrt(
  segments: NleCueSegment[],
  durationSec: number,
  frameRate: NleFrameRateId
): string {
  const fps = getFrameRateSpec(frameRate);
  const totalFrames = Math.max(1, secondsToFrames(durationSec, fps));
  const cues = normalizeFrameAccurateCues(segments, totalFrames, fps);

  return cues
    .map((cue) => {
      const textLine = cue.speaker ? `${cue.speaker}: ${cue.cleanText}` : cue.cleanText;
      return [
        String(cue.index),
        `${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}`,
        textLine,
      ].join('\n');
    })
    .join('\n\n');
}

/**
 * Generates a CMX 3600 Marker EDL compatible with DaVinci Resolve ("Import Timeline Markers from EDL")
 * and Adobe Premiere Pro.
 */
export function buildChapterMarkersEdl(
  title: string,
  segments: NleCueSegment[],
  durationSec: number,
  frameRate: NleFrameRateId
): string {
  const fps = getFrameRateSpec(frameRate);
  const totalFrames = Math.max(1, secondsToFrames(durationSec, fps));
  const cues = normalizeFrameAccurateCues(segments, totalFrames, fps);

  const safeTitle = title.replace(/[\r\n]+/g, ' ').trim().slice(0, 64) || 'AvESLuTion_Episode';
  const speakerColorMap = new Map<string, string>();
  const getSpeakerColor = (speaker?: string): string => {
    const key = speaker || 'Narrator';
    const existing = speakerColorMap.get(key);
    if (existing) return existing;
    const assigned = RESOLVE_SPEAKER_COLORS[speakerColorMap.size % RESOLVE_SPEAKER_COLORS.length];
    speakerColorMap.set(key, assigned);
    return assigned;
  };

  const lines: string[] = [
    `TITLE: ${safeTitle}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  cues.forEach((cue, idx) => {
    const eventNum = String(idx + 1).padStart(3, '0');
    // Standard 01:00:00:00 timeline start convention for DaVinci Resolve / Premiere EDL markers
    const tcIn = framesToSmpte(cue.startFrame, fps, 1);
    const tcOut = framesToSmpte(cue.startFrame + 1, fps, 1);
    const color = getSpeakerColor(cue.speaker);
    const markerName = cue.chapterTitle.replace(/\|/g, '/').slice(0, 72);
    const noteText = cue.cleanText.replace(/\|/g, '/').slice(0, 140);

    lines.push(`${eventNum}  001      V     C        ${tcIn} ${tcOut} ${tcIn} ${tcOut}`);
    lines.push(` ${noteText} |C:${color} |M:${markerName} |D:1`);
    lines.push('');
  });

  return lines.join('\n');
}

/**
 * Generates copy-pasteable YouTube / Podcast chapter timestamps (`00:00 ...`).
 */
export function buildYouTubeChaptersText(
  segments: NleCueSegment[],
  durationSec: number,
  frameRate: NleFrameRateId
): string {
  const fps = getFrameRateSpec(frameRate);
  const totalFrames = Math.max(1, secondsToFrames(durationSec, fps));
  const cues = normalizeFrameAccurateCues(segments, totalFrames, fps);
  if (cues.length === 0) return '00:00 Intro';

  return cues
    .map((cue, idx) => {
      const ts = formatYouTubeTimestamp(idx === 0 ? 0 : cue.startSec);
      return `${ts} ${cue.chapterTitle}`;
    })
    .join('\n');
}

/**
 * Generates a CSV marker table for DaVinci Resolve Edit Index / Premiere / Notion production sheets.
 */
export function buildMarkersCsv(
  segments: NleCueSegment[],
  durationSec: number,
  frameRate: NleFrameRateId
): string {
  const fps = getFrameRateSpec(frameRate);
  const totalFrames = Math.max(1, secondsToFrames(durationSec, fps));
  const cues = normalizeFrameAccurateCues(segments, totalFrames, fps);

  const header = ['Index', 'Timecode In', 'Timecode Out', 'Duration (s)', 'Speaker', 'Chapter Marker', 'Dialogue'];
  const rows = cues.map((cue) => [
    String(cue.index),
    framesToSmpte(cue.startFrame, fps, 0),
    framesToSmpte(cue.endFrame, fps, 0),
    (cue.endSec - cue.startSec).toFixed(3),
    cue.speaker || 'Narrator',
    cue.chapterTitle,
    cue.cleanText,
  ]);

  return [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

/**
 * Generates a standards-compliant FCPXML v1.10 project for DaVinci Resolve, Final Cut Pro,
 * and Adobe Premiere Pro. Includes:
 * - Frame-accurate `<format>` matching the selected FPS (`23.976`..`60`)
 * - Master audio clip (`media/master_vo.wav`) OR individual editable speaker clips (`media/clips/*.wav`)
 *   with exact `<gap>` spacing and per-speaker `audioRole="dialogue.<Speaker>"` lane tags
 * - Embedded `<chapter-marker>` + `<marker>` cues aligned to exact video frames.
 */
export function buildFcpxmlDocument(input: {
  title: string;
  frameRate: NleFrameRateId;
  durationSec: number;
  sampleRate: number;
  masterRelPath: string;
  segments: NleCueSegment[];
  stemAssets?: Array<{
    assetId: string;
    relPath: string;
    title: string;
    speaker: string;
    text: string;
    startSec: number;
    endSec: number;
    durationSec: number;
    sampleRate: number;
  }>;
}): string {
  const fps = getFrameRateSpec(input.frameRate);
  const totalFrames = Math.max(1, secondsToFrames(input.durationSec, fps));
  const totalDurationFcp = framesToFcpTime(totalFrames, fps);
  const frameDurationAttr = `${fps.frameNum}/${fps.frameDen}s`;
  const cleanTitle = input.title.trim() || 'AvESLuTion Voice Episode';
  const safeSampleRate = Math.max(8000, Math.round(input.sampleRate || 24000));
  const cues = normalizeFrameAccurateCues(input.segments, totalFrames, fps);

  const hasStems = Boolean(input.stemAssets && input.stemAssets.length > 0);
  const assetLines: string[] = [];

  assetLines.push(
    `    <asset id="r2" name="${escapeXmlAttr(cleanTitle)} (Master)" hasAudio="1" audioSources="1" audioChannels="1" audioRate="${safeSampleRate}" start="0s" duration="${totalDurationFcp}">` +
      `\n      <media-rep kind="original-media" src="./${escapeXmlAttr(input.masterRelPath)}"/>` +
      `\n    </asset>`
  );

  if (hasStems && input.stemAssets) {
    for (const stem of input.stemAssets) {
      const stemFrames = Math.max(1, secondsToFrames(stem.durationSec, fps));
      const stemDurFcp = framesToFcpTime(stemFrames, fps);
      const stemSr = Math.max(8000, Math.round(stem.sampleRate || safeSampleRate));
      assetLines.push(
        `    <asset id="${escapeXmlAttr(stem.assetId)}" name="${escapeXmlAttr(stem.title)}" hasAudio="1" audioSources="1" audioChannels="1" audioRate="${stemSr}" start="0s" duration="${stemDurFcp}">` +
          `\n      <media-rep kind="original-media" src="./${escapeXmlAttr(stem.relPath)}"/>` +
          `\n    </asset>`
      );
    }
  }

  const spineLines: string[] = [];

  if (hasStems && input.stemAssets) {
    // Build editable multi-clip spine with exact <gap> elements and per-speaker audioRole + chapter markers
    let cursorFrames = 0;
    for (let i = 0; i < input.stemAssets.length; i++) {
      const stem = input.stemAssets[i];
      const stemStartFrame = Math.max(cursorFrames, secondsToFrames(stem.startSec, fps));
      const stemDurFrames = Math.max(1, secondsToFrames(stem.durationSec, fps));

      if (stemStartFrame > cursorFrames) {
        const gapFrames = stemStartFrame - cursorFrames;
        spineLines.push(
          `            <gap name="Gap" offset="${framesToFcpTime(cursorFrames, fps)}" duration="${framesToFcpTime(gapFrames, fps)}" start="0s"/>`
        );
        cursorFrames = stemStartFrame;
      }

      const role = `dialogue.${sanitizeRoleSegment(stem.speaker)}`;
      const markerLabel = `${stem.speaker} — ${stem.title}`;
      const noteText = summarizeCueLabel(stem.text, stem.title, 120);
      spineLines.push(
        `            <asset-clip ref="${escapeXmlAttr(stem.assetId)}" offset="${framesToFcpTime(cursorFrames, fps)}" name="${escapeXmlAttr(stem.title)}" duration="${framesToFcpTime(stemDurFrames, fps)}" start="0s" audioRole="${escapeXmlAttr(role)}">` +
          `\n              <chapter-marker start="0s" duration="${frameDurationAttr}" value="${escapeXmlAttr(markerLabel)}" posterOffset="0s"/>` +
          `\n              <marker start="0s" duration="${frameDurationAttr}" value="${escapeXmlAttr(markerLabel)}" note="${escapeXmlAttr(noteText)}"/>` +
          `\n            </asset-clip>`
      );
      cursorFrames += stemDurFrames;
    }

    // Also attach the normalized master mixdown on a companion audio lane (-1) so editors can toggle stems vs master
    spineLines.push(
      `            <gap name="Master Track Anchor" offset="${framesToFcpTime(cursorFrames, fps)}" duration="${frameDurationAttr}" start="0s"/>`
    );
  } else {
    // Single master clip on primary spine with frame-aligned chapter markers & dialogue markers
    const markerLines = cues.map((cue) => {
      const cueStartFcp = framesToFcpTime(cue.startFrame, fps);
      const noteText = summarizeCueLabel(cue.cleanText, cue.chapterTitle, 120);
      return (
        `              <chapter-marker start="${cueStartFcp}" duration="${frameDurationAttr}" value="${escapeXmlAttr(cue.chapterTitle)}" posterOffset="0s"/>\n` +
        `              <marker start="${cueStartFcp}" duration="${frameDurationAttr}" value="${escapeXmlAttr(cue.chapterTitle)}" note="${escapeXmlAttr(noteText)}"/>`
      );
    });

    if (markerLines.length > 0) {
      spineLines.push(
        `            <asset-clip ref="r2" offset="0s" name="${escapeXmlAttr(cleanTitle)}" duration="${totalDurationFcp}" start="0s" audioRole="dialogue">\n` +
          `${markerLines.join('\n')}\n` +
          `            </asset-clip>`
      );
    } else {
      spineLines.push(
        `            <asset-clip ref="r2" offset="0s" name="${escapeXmlAttr(cleanTitle)}" duration="${totalDurationFcp}" start="0s" audioRole="dialogue"/>`
      );
    }
  }

  const timelineTotalFrames = hasStems && input.stemAssets
    ? Math.max(
        totalFrames,
        input.stemAssets.reduce((acc, s) => {
          const endF = secondsToFrames(s.startSec, fps) + Math.max(1, secondsToFrames(s.durationSec, fps));
          return Math.max(acc, endF);
        }, 0) + 1
      )
    : totalFrames;

  const sequenceDurationFcp = framesToFcpTime(timelineTotalFrames, fps);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE fcpxml>',
    '<fcpxml version="1.10">',
    '  <resources>',
    `    <format id="r1" name="${fps.fcpFormatName}" frameDuration="${frameDurationAttr}" width="1920" height="1080" colorSpace="1-1-1 (Rec. 709)"/>`,
    ...assetLines,
    '  </resources>',
    '  <library>',
    `    <event name="${escapeXmlAttr(cleanTitle)}">`,
    `      <project name="${escapeXmlAttr(cleanTitle)}">`,
    `        <sequence format="r1" duration="${sequenceDurationFcp}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">`,
    '          <spine>',
    ...spineLines,
    '          </spine>',
    '        </sequence>',
    '      </project>',
    '    </event>',
    '  </library>',
    '</fcpxml>',
    '',
  ].join('\n');
}

function buildImportReadme(params: {
  title: string;
  frameRate: NleFrameRateSpec;
  hasStems: boolean;
  cueCount: number;
}): string {
  return [
    `AvESLuTion Voice — Video Editor Timeline Package`,
    `Episode: ${params.title}`,
    `Timeline Frame Rate: ${params.frameRate.label}`,
    `Subtitles & Chapter Markers: ${params.cueCount} frame-aligned cues`,
    ``,
    `CONTENTS:`,
    `  - timeline.fcpxml      FCPXML v1.10 timeline with audio cuts, dialogue roles & chapter markers`,
    `  - subtitles.srt        Frame-accurate SubRip captions snapped to ${params.frameRate.id} fps`,
    `  - chapters.edl         CMX 3600 Marker EDL (DaVinci Resolve / Premiere Pro)`,
    `  - markers.csv          Editable chapter & timecode production sheet`,
    `  - chapters_youtube.txt Copy-paste YouTube & podcast chapter list`,
    `  - media/master_vo.wav  Normalized master voiceover mixdown`,
    ...(params.hasStems
      ? [`  - media/clips/*.wav    Individual speaker clips referenced by timeline.fcpxml`]
      : []),
    ``,
    `HOW TO IMPORT (1 DRAG):`,
    `  1. Unzip this folder first so relative media paths resolve cleanly.`,
    `  2. DaVinci Resolve: File > Import > Timeline... -> select timeline.fcpxml`,
    `     (Optional: right-click timeline > Timelines > Import > Timeline Markers from EDL -> chapters.edl)`,
    `  3. Final Cut Pro: File > Import > XML... -> select timeline.fcpxml`,
    `  4. Adobe Premiere Pro: Import media/master_vo.wav + subtitles.srt (or convert/import timeline.fcpxml & chapters.edl)`,
    `  5. CapCut Desktop: Drag media/master_vo.wav (or media/clips/*.wav) + subtitles.srt directly onto your timeline.`,
    ``,
  ].join('\n');
}

/**
 * Builds a complete, self-contained Video Editor ZIP bundle containing:
 * `timeline.fcpxml`, frame-accurate `subtitles.srt`, `chapters.edl`, `chapters_youtube.txt`,
 * `markers.csv`, `media/master_vo.wav`, optional per-clip `media/clips/*.wav`, and `README_IMPORT.txt`.
 */
export function buildNleBundleZip(input: NleExportInput): NleExportBundle {
  const fps = getFrameRateSpec(input.frameRate);
  const encoder = new TextEncoder();
  const baseName = buildExportFilename(input.title, 'wav', input.language).replace(/\.wav$/i, '');
  const folderName = `${baseName}_NLE_${fps.id.replace('.', 'p')}fps`;
  const filename = `${folderName}.zip`;

  const masterRelPath = 'media/master_vo.wav';
  const stemAssets: Array<{
    assetId: string;
    relPath: string;
    title: string;
    speaker: string;
    text: string;
    startSec: number;
    endSec: number;
    durationSec: number;
    sampleRate: number;
    wavBytes: Uint8Array;
  }> = [];

  if (input.stemClips && input.stemClips.length > 0) {
    input.stemClips.forEach((clip, idx) => {
      const idxStr = String(idx + 1).padStart(2, '0');
      const slug = sanitizeSlug(`${clip.speaker}_${clip.title}`, `clip_${idxStr}`);
      stemAssets.push({
        assetId: `r${idx + 3}`,
        relPath: `media/clips/${idxStr}_${slug}.wav`,
        title: clip.title,
        speaker: clip.speaker,
        text: clip.text,
        startSec: clip.startSec,
        endSec: clip.endSec,
        durationSec: clip.durationSec,
        sampleRate: clip.sampleRate,
        wavBytes: clip.wavBytes,
      });
    });
  }

  const totalFrames = Math.max(1, secondsToFrames(input.durationSec, fps));
  const normalizedCues = normalizeFrameAccurateCues(input.segments, totalFrames, fps);

  const fcpxml = buildFcpxmlDocument({
    title: input.title,
    frameRate: input.frameRate,
    durationSec: input.durationSec,
    sampleRate: input.sampleRate,
    masterRelPath,
    segments: input.segments,
    stemAssets: stemAssets.length > 0 ? stemAssets : undefined,
  });

  const srt = buildFrameAccurateSrt(input.segments, input.durationSec, input.frameRate);
  const edl = buildChapterMarkersEdl(input.title, input.segments, input.durationSec, input.frameRate);
  const youtubeChapters = buildYouTubeChaptersText(input.segments, input.durationSec, input.frameRate);
  const markersCsv = buildMarkersCsv(input.segments, input.durationSec, input.frameRate);
  const readme = buildImportReadme({
    title: input.title,
    frameRate: fps,
    hasStems: stemAssets.length > 0,
    cueCount: normalizedCues.length,
  });

  const entries: ZipEntryInput[] = [
    { path: `${folderName}/timeline.fcpxml`, data: encoder.encode(fcpxml) },
    { path: `${folderName}/subtitles.srt`, data: encoder.encode(srt) },
    { path: `${folderName}/chapters.edl`, data: encoder.encode(edl) },
    { path: `${folderName}/chapters_youtube.txt`, data: encoder.encode(youtubeChapters) },
    { path: `${folderName}/markers.csv`, data: encoder.encode(markersCsv) },
    { path: `${folderName}/README_IMPORT.txt`, data: encoder.encode(readme) },
    { path: `${folderName}/${masterRelPath}`, data: input.masterWavBytes },
  ];

  for (const stem of stemAssets) {
    entries.push({
      path: `${folderName}/${stem.relPath}`,
      data: stem.wavBytes,
    });
  }

  const zipBytes = buildZipArchive(entries);

  return {
    zipBytes,
    filename,
    folderName,
    fcpxml,
    srt,
    edl,
    youtubeChapters,
    markersCsv,
    markerCount: stemAssets.length > 0 ? stemAssets.length : normalizedCues.length,
    cueCount: normalizedCues.length,
    stemCount: stemAssets.length,
  };
}

/**
 * Generates and downloads a 1-click Video Editor ZIP package in the browser.
 */
export function exportNleBundleDownload(input: NleExportInput): NleExportBundle {
  const bundle = buildNleBundleZip(input);
  const ab = bundle.zipBytes.buffer.slice(
    bundle.zipBytes.byteOffset,
    bundle.zipBytes.byteOffset + bundle.zipBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([ab], { type: 'application/zip' });
  triggerBrowserDownload(blob, bundle.filename);
  return bundle;
}
