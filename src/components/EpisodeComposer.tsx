import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  KeyRound,
  Layers,
  Loader2,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatVoiceDisplayName,
  NARRATOR_STYLES,
  VOICE_PROFILES,
  type ExportFormat,
  type LanguageCode,
  type NarratorStyleId,
  type ProjectWithAudio,
  type VoiceName,
} from '../types/audio';
import { renderProcessedWav } from '../utils/audioExport';
import { base64ToUint8Array, decodeWav } from '../utils/audioProcessing';
import { generateSpeechApi } from '../utils/studioApiClient';
import {
  findMatchingOfflineStyleClip,
  isBundledOfflineVoice,
  loadOfflineStyleWavBytes,
} from '../utils/offlineTts';
import {
  DIALOGUE_SAMPLES,
  parseDialogueScript,
  stitchAudioClips,
  type DialogueTurnDraft,
  type StitchClipInput,
} from '../utils/episodeStitcher';
import { yieldToMain } from '../utils/modernWeb';
import {
  NLE_FRAME_RATES,
  exportNleBundleDownload,
  type NleExportInput,
  type NleFrameRateId,
  type NleStemClipInput,
} from '../utils/nleExport';
import { formatDurationPrecise } from '../utils/projectLogic';

interface EpisodeComposerProps {
  language: LanguageCode;
  preferredFormat: ExportFormat;
  hasApiKey: boolean;
  clientApiKey: string;
  offlineVoices: VoiceName[];
  hasOfflineNeuralEngine?: boolean;
  allProjects: ProjectWithAudio[];
  onOpenSettings: () => void;
  onCreateMasterProject: (project: ProjectWithAudio) => Promise<void>;
}

interface StitchRowItem {
  rowId: string;
  projectId: string;
  pauseAfterSec: number;
}

const GAP_OPTIONS = [0, 0.4, 0.8, 1.5];

export function EpisodeComposer({
  language,
  preferredFormat,
  hasApiKey,
  clientApiKey,
  offlineVoices,
  hasOfflineNeuralEngine = false,
  allProjects,
  onOpenSettings,
  onCreateMasterProject,
}: EpisodeComposerProps) {
  const [subTab, setSubTab] = useState<'dialogue' | 'stitch'>('dialogue');
  const [episodeTitle, setEpisodeTitle] = useState('Multi-Voice Episode Master');
  const [normalizeMaster, setNormalizeMaster] = useState(true);

  // Tab 1: Multi-Voice Dialogue Turns
  const [turns, setTurns] = useState<DialogueTurnDraft[]>(() =>
    DIALOGUE_SAMPLES[0].turns.map((t, idx) => ({
      ...t,
      id: `init-turn-${idx}`,
    }))
  );
  const [showParseBox, setShowParseBox] = useState(false);
  const [rawDialogueInput, setRawDialogueInput] = useState(
    '[Kore]: Welcome back to AvESLuTion Voice.\n[Charon]: Today we are mastering a two-voice episode.'
  );
  const [isSynthesizingEpisode, setIsSynthesizingEpisode] = useState(false);
  const [synthProgress, setSynthProgress] = useState<string | null>(null);
  const [dialogueError, setDialogueError] = useState<string | null>(null);

  // Tab 2: Offline Library Clip Stitcher (prefer WAV-backed clips for initial auto-seed)
  const initialWavProjects = allProjects.filter((p) => !p.offlineSpeechOnly);
  const [stitchRows, setStitchRows] = useState<StitchRowItem[]>(() =>
    initialWavProjects.slice(0, 2).map((p, idx) => ({
      rowId: `stitch-${p.id}-${idx}`,
      projectId: p.id,
      pauseAfterSec: idx === 0 && initialWavProjects.length > 1 ? 0.4 : 0,
    }))
  );
  const hasSeededStitchRef = useRef(initialWavProjects.length > 0);
  const [addProjectId, setAddProjectId] = useState<string>(
    () => initialWavProjects[0]?.id ?? allProjects[0]?.id ?? ''
  );
  const [isStitching, setIsStitching] = useState(false);
  const [stitchStatus, setStitchStatus] = useState<string | null>(null);
  const [stitchError, setStitchError] = useState<string | null>(null);

  // 1-Click Video Editor (NLE) Export state
  const [nleFrameRate, setNleFrameRate] = useState<NleFrameRateId>('30');
  const [isExportingNle, setIsExportingNle] = useState(false);
  const [nleStatus, setNleStatus] = useState<string | null>(null);
  const [lastAssembledNle, setLastAssembledNle] = useState<Omit<NleExportInput, 'frameRate'> | null>(
    null
  );

  // Prune deleted projects and perform one-time initial seed when library finishes loading
  useEffect(() => {
    const validIds = new Set(allProjects.map((p) => p.id));
    const wavBacked = allProjects.filter((p) => !p.offlineSpeechOnly);

    setStitchRows((prev) => {
      const filtered = prev.filter((r) => validIds.has(r.projectId));
      if (!hasSeededStitchRef.current && filtered.length === 0 && wavBacked.length > 0) {
        hasSeededStitchRef.current = true;
        return wavBacked.slice(0, 2).map((p, idx) => ({
          rowId: `stitch-${p.id}-${idx}`,
          projectId: p.id,
          pauseAfterSec: idx === 0 && wavBacked.length > 1 ? 0.4 : 0,
        }));
      }
      return filtered;
    });

    setAddProjectId((prevId) => {
      if (prevId && validIds.has(prevId)) return prevId;
      return wavBacked[0]?.id ?? allProjects[0]?.id ?? '';
    });
  }, [allProjects]);

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectWithAudio>();
    for (const p of allProjects) map.set(p.id, p);
    return map;
  }, [allProjects]);

  const estimatedStitchDuration = useMemo(() => {
    let total = 0;
    stitchRows.forEach((row, idx) => {
      const proj = projectMap.get(row.projectId);
      if (!proj) return;
      total += proj.durationSec / Math.max(0.5, proj.speed || 1);
      if (idx < stitchRows.length - 1) total += row.pauseAfterSec;
    });
    return total;
  }, [stitchRows, projectMap]);

  const handleLoadDialogueSample = (sampleId: string) => {
    const sample = DIALOGUE_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;
    setEpisodeTitle(sample.title);
    setTurns(
      sample.turns.map((t, idx) => ({
        ...t,
        id: `sample-${sample.id}-${idx}-${Date.now()}`,
      }))
    );
    setDialogueError(null);
  };

  const handleParseRawDialogue = () => {
    const parsed = parseDialogueScript(rawDialogueInput, 'conversational');
    if (parsed.length === 0) {
      setDialogueError('Enter at least one line like "[Kore]: Hello world".');
      return;
    }
    setTurns(parsed);
    setShowParseBox(false);
    setDialogueError(null);
  };

  const handleSynthesizeEpisode = async () => {
    const activeTurns = turns.filter((t) => t.text.trim().length > 0);
    if (activeTurns.length === 0) {
      setDialogueError('Add at least one speaker line before synthesizing.');
      return;
    }
    const offlineSet = new Set(offlineVoices);
    const unresolvedWithoutApiKey = !hasApiKey
      ? activeTurns.filter((t) => {
          const hasStaticClip =
            isBundledOfflineVoice(t.voiceName) &&
            findMatchingOfflineStyleClip(t.text.trim(), language, t.styleId, t.voiceName) !== null;
          if (hasStaticClip) return false;
          if (!offlineSet.has(t.voiceName)) return true;
          return !hasOfflineNeuralEngine;
        })
      : [];

    if (unresolvedWithoutApiKey.length > 0) {
      const hasUnsupportedVoice = unresolvedWithoutApiKey.some((t) => !offlineSet.has(t.voiceName));
      setDialogueError(
        hasUnsupportedVoice
          ? 'Offline multi-voice dialogue supports Quentin, Clara, Miles, and Arthur (with the local neural engine for custom lines). Switch cloud-only turns to one of these 4 offline voices, add a Gemini API key in Settings, or use "Stitch Library Clips".'
          : 'Custom dialogue lines without a Gemini API key require the local Unlimited Offline Neural Engine (`bun run setup:offline-engine`). Add a Gemini API key in Settings or use "Stitch Library Clips".'
      );
      return;
    }

    setDialogueError(null);
    setIsSynthesizingEpisode(true);

    try {
      const inputs: StitchClipInput[] = [];
      for (let i = 0; i < activeTurns.length; i++) {
        const turn = activeTurns[i];
        const voiceProfile =
          VOICE_PROFILES.find((v) => v.id === turn.voiceName) ?? VOICE_PROFILES[0];
        setSynthProgress(
          `Synthesizing turn ${i + 1} of ${activeTurns.length} (${voiceProfile.name})...`
        );

        const matchedStaticClip = isBundledOfflineVoice(turn.voiceName)
          ? findMatchingOfflineStyleClip(turn.text.trim(), language, turn.styleId, turn.voiceName)
          : null;

        let turnWavBytes: Uint8Array;
        if (matchedStaticClip && isBundledOfflineVoice(turn.voiceName)) {
          turnWavBytes = await loadOfflineStyleWavBytes(language, turn.styleId, turn.voiceName);
        } else {
          const payload = await generateSpeechApi({
            text: turn.text.trim(),
            language,
            voiceName: turn.voiceName,
            styleId: turn.styleId,
            preferOffline:
              !hasApiKey || (hasOfflineNeuralEngine && offlineSet.has(turn.voiceName)),
            clientApiKey,
          });
          turnWavBytes = base64ToUint8Array(payload.audioBase64);
        }

        inputs.push({
          speaker:
            language === 'zh'
              ? `${voiceProfile.name} (${voiceProfile.zhName})`
              : voiceProfile.name,
          voiceName: turn.voiceName,
          text: turn.text.trim(),
          wavBytes: turnWavBytes,
          pauseAfterSec: i === activeTurns.length - 1 ? 0 : turn.pauseAfterSec,
        });
      }

      setSynthProgress('Stitching and mastering episode (-1 dBFS)...');
      const stitched = stitchAudioClips(inputs, { normalize: normalizeMaster });
      const now = Date.now();
      const masterTitle = episodeTitle.trim() || 'Multi-Voice Episode Master';
      const masterProject: ProjectWithAudio = {
        id: `episode-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: masterTitle,
        text: stitched.combinedText,
        language,
        voiceName: activeTurns[0].voiceName,
        styleId: activeTurns[0].styleId,
        speed: 1.0,
        pitchSemitones: 0,
        preferredFormat,
        source: 'generated',
        durationSec: stitched.durationSec,
        sampleRate: stitched.sampleRate,
        waveformPeaks: stitched.waveformPeaks,
        speakerSegments: stitched.speakerSegments,
        favorite: false,
        createdAt: now,
        updatedAt: now,
        wavBytes: stitched.wavBytes,
      };

      const stemClips: NleStemClipInput[] = inputs.map((inp, idx) => {
        const seg = stitched.speakerSegments[idx];
        const parsedWav = decodeWav(inp.wavBytes);
        const startSec = seg?.startSec ?? 0;
        const endSec = seg?.endSec ?? startSec + parsedWav.durationSec;
        return {
          title: `Turn ${idx + 1} — ${inp.speaker}`,
          speaker: inp.speaker,
          text: inp.text,
          startSec,
          endSec,
          durationSec: Math.max(0.05, endSec - startSec),
          sampleRate: parsedWav.sampleRate,
          wavBytes: inp.wavBytes,
        };
      });

      setLastAssembledNle({
        title: masterTitle,
        language,
        durationSec: stitched.durationSec,
        sampleRate: stitched.sampleRate,
        masterWavBytes: stitched.wavBytes,
        segments: stitched.speakerSegments.map((seg, idx) => ({
          text: seg.text,
          startSec: seg.startSec,
          endSec: seg.endSec,
          speaker: seg.speaker,
          chapterTitle: `Turn ${idx + 1} — ${seg.speaker}`,
        })),
        stemClips,
      });

      await onCreateMasterProject(masterProject);
      setSynthProgress(null);
      setNleStatus(null);
    } catch (err) {
      setDialogueError(
        err instanceof Error ? err.message : 'Unable to synthesize multi-voice episode.'
      );
      setSynthProgress(null);
    } finally {
      setIsSynthesizingEpisode(false);
    }
  };

  const assembleCurrentLibraryStitch = () => {
    const validClips: StitchClipInput[] = [];
    const clipTitles: string[] = [];

    for (let i = 0; i < stitchRows.length; i++) {
      const row = stitchRows[i];
      const proj = projectMap.get(row.projectId);
      if (!proj) continue;
      if (proj.offlineSpeechOnly) {
        throw new Error(
          `"${proj.title}" is a browser-speech preview without WAV audio. Remove it or re-synthesize with local F5-TTS / Gemini Cloud before stitching.`
        );
      }
      const speakerLabel =
        proj.source === 'recording'
          ? proj.title
          : formatVoiceDisplayName(proj.voiceName, proj.language);
      const hasCustomDsp =
        Math.abs((proj.speed ?? 1) - 1) > 0.001 || (proj.pitchSemitones ?? 0) !== 0;
      const clipWavBytes = hasCustomDsp
        ? renderProcessedWav(proj.wavBytes, proj.speed, proj.pitchSemitones, 'raw').wavBytes
        : proj.wavBytes;
      validClips.push({
        speaker: speakerLabel,
        voiceName: proj.voiceName,
        text: proj.text,
        wavBytes: clipWavBytes,
        pauseAfterSec: i === stitchRows.length - 1 ? 0 : row.pauseAfterSec,
      });
      clipTitles.push(proj.title);
    }

    if (validClips.length < 1) {
      throw new Error('Add at least one clip from your library to assemble a master track.');
    }

    const stitched = stitchAudioClips(validClips, { normalize: normalizeMaster });
    const titleClean =
      episodeTitle.trim() === 'Multi-Voice Episode Master' || !episodeTitle.trim()
        ? `Stitched Master (${validClips.length} clips)`
        : episodeTitle.trim();

    const stemClips: NleStemClipInput[] = validClips.map((clip, idx) => {
      const seg = stitched.speakerSegments[idx];
      const parsedWav = decodeWav(clip.wavBytes);
      const startSec = seg?.startSec ?? 0;
      const endSec = seg?.endSec ?? startSec + parsedWav.durationSec;
      return {
        title: clipTitles[idx] || `Clip ${idx + 1}`,
        speaker: clip.speaker,
        text: clip.text,
        startSec,
        endSec,
        durationSec: Math.max(0.05, endSec - startSec),
        sampleRate: parsedWav.sampleRate,
        wavBytes: clip.wavBytes,
      };
    });

    const nlePayload: Omit<NleExportInput, 'frameRate'> = {
      title: titleClean,
      language,
      durationSec: stitched.durationSec,
      sampleRate: stitched.sampleRate,
      masterWavBytes: stitched.wavBytes,
      segments: stitched.speakerSegments.map((seg, idx) => ({
        text: seg.text,
        startSec: seg.startSec,
        endSec: seg.endSec,
        speaker: seg.speaker,
        chapterTitle: clipTitles[idx] || `Clip ${idx + 1}`,
      })),
      stemClips,
    };

    return { validClips, stitched, titleClean, nlePayload };
  };

  const handleMergeLibraryClips = async () => {
    setStitchError(null);
    setStitchStatus(null);
    setNleStatus(null);
    setIsStitching(true);

    try {
      await yieldToMain();
      const { validClips, stitched, titleClean, nlePayload } = assembleCurrentLibraryStitch();
      const now = Date.now();

      const masterProject: ProjectWithAudio = {
        id: `master-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: titleClean,
        text: stitched.combinedText,
        language,
        voiceName: validClips[0].voiceName,
        styleId: 'documentary',
        speed: 1.0,
        pitchSemitones: 0,
        preferredFormat,
        source: 'generated',
        durationSec: stitched.durationSec,
        sampleRate: stitched.sampleRate,
        waveformPeaks: stitched.waveformPeaks,
        speakerSegments: stitched.speakerSegments,
        favorite: false,
        createdAt: now,
        updatedAt: now,
        wavBytes: stitched.wavBytes,
      };

      setLastAssembledNle(nlePayload);
      await onCreateMasterProject(masterProject);
      setStitchStatus(
        `Assembled "${masterProject.title}" (${formatDurationPrecise(stitched.durationSec)}) — loaded in player below.`
      );
    } catch (err) {
      setStitchError(err instanceof Error ? err.message : 'Unable to merge selected clips.');
    } finally {
      setIsStitching(false);
    }
  };

  const handleExportStitchNle = async () => {
    setStitchError(null);
    setNleStatus(null);
    setIsExportingNle(true);

    try {
      await yieldToMain();
      const { nlePayload } = assembleCurrentLibraryStitch();
      setLastAssembledNle(nlePayload);
      const bundle = exportNleBundleDownload({
        ...nlePayload,
        frameRate: nleFrameRate,
      });
      setNleStatus(
        `Exported ${bundle.filename} — FCPXML timeline, ${bundle.stemCount} clip stems, frame-accurate SRT & chapter markers (${nleFrameRate} fps).`
      );
    } catch (err) {
      setStitchError(
        err instanceof Error ? err.message : 'Unable to export Video Editor package.'
      );
    } finally {
      setIsExportingNle(false);
    }
  };

  const handleExportLastDialogueNle = async () => {
    if (!lastAssembledNle) return;
    setDialogueError(null);
    setNleStatus(null);
    setIsExportingNle(true);

    try {
      await yieldToMain();
      const bundle = exportNleBundleDownload({
        ...lastAssembledNle,
        frameRate: nleFrameRate,
      });
      setNleStatus(
        `Exported ${bundle.filename} — FCPXML timeline, ${bundle.stemCount} speaker stems, frame-accurate SRT & chapter markers (${nleFrameRate} fps).`
      );
    } catch (err) {
      setDialogueError(
        err instanceof Error ? err.message : 'Unable to export Video Editor package.'
      );
    } finally {
      setIsExportingNle(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-mode tabs + Master Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="episode-master-title"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Master episode title
          </label>
          <input
            id="episode-master-title"
            type="text"
            value={episodeTitle}
            onChange={(e) => setEpisodeTitle(e.target.value)}
            placeholder="e.g., Episode 04 — Bilingual Roundtable"
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
          />
        </div>

        <div
          role="group"
          aria-label="Episode workflow mode"
          className="flex flex-wrap sm:inline-flex items-center p-1 bg-slate-100 rounded-lg w-full sm:w-auto max-w-full gap-1 shrink-0"
        >
          <button
            type="button"
            aria-pressed={subTab === 'dialogue'}
            onClick={() => {
              setSubTab('dialogue');
              setNleStatus(null);
            }}
            className={`flex-1 sm:flex-none min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'dialogue'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Multi-Voice Dialogue</span>
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'stitch'}
            onClick={() => {
              setSubTab('stitch');
              setNleStatus(null);
            }}
            className={`flex-1 sm:flex-none min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'stitch'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Stitch Library Clips ({allProjects.length})</span>
          </button>
        </div>
      </div>

      {/* Normalize Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
          <input
            type="checkbox"
            checked={normalizeMaster}
            onChange={(e) => setNormalizeMaster(e.target.checked)}
            className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
          />
          <span>Normalize master loudness (-1.0 dBFS ceiling + 10ms smooth cross-fades)</span>
        </label>
      </div>

      {subTab === 'dialogue' ? (
        <div className="space-y-4">
          {!hasApiKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-950">
              <span>
                Synthesizing new AI turns requires a Gemini API key — or switch to{' '}
                <button
                  type="button"
                  onClick={() => setSubTab('stitch')}
                  className="font-semibold underline underline-offset-2 text-blue-800"
                >
                  Stitch Library Clips
                </button>{' '}
                to merge existing takes offline right now.
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[30px] px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <KeyRound className="w-3 h-3" aria-hidden="true" />
                <span>API Key</span>
              </button>
            </div>
          )}

          {/* Templates + Parse Script Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-slate-500 font-medium">Cast presets:</span>
              {DIALOGUE_SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleLoadDialogueSample(s.id)}
                  className="text-blue-700 hover:text-blue-900 underline underline-offset-4 decoration-blue-700/30 font-medium whitespace-nowrap"
                >
                  {s.title}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowParseBox((v) => !v)}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
            >
              {showParseBox ? 'Close Script Parser' : 'Parse Raw Dialogue'}
            </button>
          </div>

          {showParseBox && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <label
                htmlFor="raw-dialogue-paste"
                className="block text-xs font-medium text-slate-700"
              >
                Paste lines formatted as <code>[VoiceName]: Text</code> (supports Kore, Charon,
                Arthur, Mia, 老陈, etc.)
              </label>
              <textarea
                id="raw-dialogue-paste"
                rows={4}
                value={rawDialogueInput}
                onChange={(e) => setRawDialogueInput(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleParseRawDialogue}
                  className="min-h-[34px] px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-medium"
                >
                  Import Turns
                </button>
              </div>
            </div>
          )}

          {/* Speaker Turns List */}
          <div className="space-y-2.5">
            {turns.map((turn, idx) => (
              <div
                key={turn.id}
                className="rounded-lg border border-slate-200/90 bg-slate-50/50 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-400">
                      #{idx + 1}
                    </span>

                    <select
                      aria-label={`Turn ${idx + 1} voice`}
                      value={turn.voiceName}
                      onChange={(e) =>
                        setTurns((prev) =>
                          prev.map((t) =>
                            t.id === turn.id
                              ? { ...t, voiceName: e.target.value as VoiceName }
                              : t
                          )
                        )
                      }
                      className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-800"
                    >
                      {VOICE_PROFILES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.roleLabel})
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Turn ${idx + 1} style`}
                      value={turn.styleId}
                      onChange={(e) =>
                        setTurns((prev) =>
                          prev.map((t) =>
                            t.id === turn.id
                              ? { ...t, styleId: e.target.value as NarratorStyleId }
                              : t
                          )
                        )
                      }
                      className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
                    >
                      {NARRATOR_STYLES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label={`Pause after turn ${idx + 1}`}
                      value={turn.pauseAfterSec}
                      onChange={(e) =>
                        setTurns((prev) =>
                          prev.map((t) =>
                            t.id === turn.id
                              ? { ...t, pauseAfterSec: Number(e.target.value) }
                              : t
                          )
                        )
                      }
                      className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs font-mono text-slate-600"
                    >
                      {GAP_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          Gap: {g}s
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        setTurns((prev) => {
                          const copy = [...prev];
                          [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                          return copy;
                        })
                      }
                      aria-label={`Move turn ${idx + 1} up`}
                      className="w-7 h-7 rounded text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 flex items-center justify-center"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === turns.length - 1}
                      onClick={() =>
                        setTurns((prev) => {
                          const copy = [...prev];
                          [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                          return copy;
                        })
                      }
                      aria-label={`Move turn ${idx + 1} down`}
                      className="w-7 h-7 rounded text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 flex items-center justify-center"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={turns.length <= 1}
                      onClick={() =>
                        setTurns((prev) => prev.filter((t) => t.id !== turn.id))
                      }
                      aria-label={`Remove turn ${idx + 1}`}
                      className="w-7 h-7 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={turn.text}
                  onChange={(e) =>
                    setTurns((prev) =>
                      prev.map((t) =>
                        t.id === turn.id ? { ...t, text: e.target.value } : t
                      )
                    )
                  }
                  placeholder="Enter this speaker's dialogue line..."
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400"
                />
              </div>
            ))}
          </div>

          {dialogueError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
            >
              {dialogueError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                setTurns((prev) => [
                  ...prev,
                  {
                    id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    voiceName: prev[prev.length - 1]?.voiceName === 'Kore' ? 'Charon' : 'Kore',
                    styleId: 'conversational',
                    text: '',
                    pauseAfterSec: 0.4,
                  },
                ])
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Speaker Turn</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSynthesizeEpisode()}
              disabled={isSynthesizingEpisode}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            >
              {isSynthesizingEpisode ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{synthProgress ?? 'Synthesizing Episode...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Synthesize Multi-Voice Episode ({turns.length} turns)</span>
                </>
              )}
            </button>
          </div>

          {lastAssembledNle && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  1-Click Video Editor Export — {lastAssembledNle.title} ({lastAssembledNle.stemClips?.length ?? 0} stems)
                </p>
                <p className="text-[11px] text-slate-600">
                  Drop FCPXML timeline, speaker stems, frame-accurate SRT &amp; chapter markers straight into DaVinci Resolve, Final Cut Pro, Premiere Pro, or CapCut.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Dialogue video editor frame rate"
                  value={nleFrameRate}
                  onChange={(e) => setNleFrameRate(e.target.value as NleFrameRateId)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700"
                >
                  {NLE_FRAME_RATES.map((fps) => (
                    <option key={fps.id} value={fps.id}>
                      {fps.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleExportLastDialogueNle()}
                  disabled={isExportingNle}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {isExportingNle ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Packaging...</span>
                    </>
                  ) : (
                    <>
                      <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Export for Video Editor (.zip)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {nleStatus && (
            <p
              role="status"
              className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{nleStatus}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Combine saved clips, recordings, or calibration demos into a single normalized master
              with speaker-tagged SRT cues — 100% offline.
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              Master length: {formatDurationPrecise(estimatedStitchDuration)}
            </span>
          </div>

          {allProjects.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
              No saved clips in your library yet. Generate or record a clip first.
            </p>
          ) : (
            <>
              {/* Add Clip Picker */}
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Choose clip to add to master sequence"
                  value={addProjectId}
                  onChange={(e) => setAddProjectId(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                >
                  {allProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({formatDurationPrecise(p.durationSec)}){p.offlineSpeechOnly ? ' [Browser preview — no WAV]' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!addProjectId) return;
                    setNleStatus(null);
                    setStitchStatus(null);
                    setStitchError(null);
                    setStitchRows((prev) => [
                      ...prev,
                      {
                        rowId: `stitch-${addProjectId}-${Date.now()}`,
                        projectId: addProjectId,
                        pauseAfterSec: 0.4,
                      },
                    ]);
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Clip to Timeline</span>
                </button>
              </div>

              {/* Timeline Sequence */}
              <div className="space-y-2">
                {stitchRows.map((row, idx) => {
                  const proj = projectMap.get(row.projectId);
                  if (!proj) return null;
                  return (
                    <div
                      key={row.rowId}
                      className="rounded-lg border border-slate-200/90 bg-slate-50/50 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {proj.title}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {formatDurationPrecise(proj.durationSec)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {proj.text}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {idx < stitchRows.length - 1 && (
                          <select
                            aria-label={`Silence gap after clip ${idx + 1}`}
                            value={row.pauseAfterSec}
                            onChange={(e) =>
                              setStitchRows((prev) =>
                                prev.map((r) =>
                                  r.rowId === row.rowId
                                    ? { ...r, pauseAfterSec: Number(e.target.value) }
                                    : r
                                )
                              )
                            }
                            className="h-7 px-2 rounded border border-slate-200 bg-white text-[11px] font-mono text-slate-600"
                          >
                            {GAP_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                Gap {g}s
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setStitchRows((prev) => {
                              const copy = [...prev];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              return copy;
                            })
                          }
                          aria-label={`Move clip ${idx + 1} up`}
                          className="w-7 h-7 rounded text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 flex items-center justify-center"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === stitchRows.length - 1}
                          onClick={() =>
                            setStitchRows((prev) => {
                              const copy = [...prev];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              return copy;
                            })
                          }
                          aria-label={`Move clip ${idx + 1} down`}
                          className="w-7 h-7 rounded text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 flex items-center justify-center"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStitchRows((prev) =>
                              prev.filter((r) => r.rowId !== row.rowId)
                            )
                          }
                          aria-label={`Remove clip ${idx + 1}`}
                          className="w-7 h-7 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {stitchError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {stitchError}
                </p>
              )}

              {stitchStatus && (
                <p
                  role="status"
                  className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{stitchStatus}</span>
                </p>
              )}

              {nleStatus && (
                <p
                  role="status"
                  className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{nleStatus}</span>
                </p>
              )}

              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="stitch-nle-fps"
                      className="text-xs font-medium text-slate-600 whitespace-nowrap"
                    >
                      Timeline FPS
                    </label>
                    <select
                      id="stitch-nle-fps"
                      aria-label="Video editor timeline frame rate"
                      value={nleFrameRate}
                      onChange={(e) => setNleFrameRate(e.target.value as NleFrameRateId)}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-700"
                    >
                      {NLE_FRAME_RATES.map((fps) => (
                        <option key={fps.id} value={fps.id}>
                          {fps.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    FCPXML + SRT + Chapters · Resolve, Premiere, FCP &amp; CapCut
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportStitchNle()}
                    disabled={isStitching || isExportingNle || stitchRows.length === 0}
                    title="Export FCPXML timeline, per-clip WAV stems, frame-accurate SRT, and chapter markers (EDL / CSV / YouTube) for DaVinci Resolve, Final Cut Pro, Premiere Pro, and CapCut"
                    className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {isExportingNle ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Packaging Timeline...</span>
                      </>
                    ) : (
                      <>
                        <Clapperboard className="w-4 h-4" aria-hidden="true" />
                        <span>Export for Video Editor (.zip)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleMergeLibraryClips()}
                    disabled={isStitching || isExportingNle || stitchRows.length === 0}
                    className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    {isStitching ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Merging Clips...</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-4 h-4" aria-hidden="true" />
                        <span>Merge into Master Episode ({stitchRows.length} clips)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
