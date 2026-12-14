import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Columns2,
  Download,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
} from 'lucide-react';
import {
  formatVoiceDisplayName,
  getVoiceProfile,
  type ExportFormat,
  type MasteringPresetId,
  type ProjectWithAudio,
} from '../types/audio';
import {
  buildExportBlobAsync,
  exportSrtSubtitles,
  formatByteSize,
  renderProcessedWav,
  shareOrDownloadAudio,
  triggerBrowserDownload,
} from '../utils/audioExport';
import { computeWaveformPeaks, MASTERING_PRESETS } from '../utils/audioProcessing';
import { yieldToMain } from '../utils/modernWeb';
import {
  NLE_FRAME_RATES,
  exportNleBundleDownload,
  type NleFrameRateId,
} from '../utils/nleExport';
import { speakOfflineScript, type OfflineSpeechRunHandle } from '../utils/offlineTts';
import {
  estimateExportBytes,
  findActiveSegmentIndex,
  formatDurationPrecise,
  formatPitchLabel,
  formatSpeedLabel,
  splitScriptIntoTimedSegments,
  type Mp3BitrateKbps,
} from '../utils/projectLogic';

interface WaveformPlayerProps {
  project: ProjectWithAudio;
  compareCandidates: ProjectWithAudio[];
  defaultCompareId: string | null;
  speed: number;
  pitchSemitones: number;
  masteringPreset?: MasteringPresetId;
  preferredFormat: ExportFormat;
  hasUnsavedScriptEdits: boolean;
  onSaveSpeedPitch: (
    projectId: string,
    speed: number,
    pitchSemitones: number,
    newDurationSec: number
  ) => Promise<void>;
  onPromoteTake?: (project: ProjectWithAudio) => void;
  onSynthesizeDemo?: () => void;
}

const BITRATES: Mp3BitrateKbps[] = [128, 192, 256];

export function WaveformPlayer({
  project,
  compareCandidates,
  defaultCompareId,
  speed,
  pitchSemitones,
  masteringPreset = 'studio',
  preferredFormat,
  hasUnsavedScriptEdits,
  onSaveSpeedPitch,
  onPromoteTake,
  onSynthesizeDemo,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const offlineSpeechRef = useRef<OfflineSpeechRunHandle | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const pendingSeekRef = useRef<{
    time?: number;
    ratio?: number;
    autoPlay: boolean;
  } | null>(null);
  const isScrubbingRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(project.durationSec);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | 'share' | 'srt' | 'nle' | null>(null);
  const [mp3Bitrate, setMp3Bitrate] = useState<Mp3BitrateKbps>(128);
  const [nleFrameRate, setNleFrameRate] = useState<NleFrameRateId>('30');
  const [savingDsp, setSavingDsp] = useState(false);
  const [savedDspFeedback, setSavedDspFeedback] = useState(false);

  // A/B Take Compare state
  const otherTakes = useMemo(
    () => compareCandidates.filter((c) => c.id !== project.id),
    [compareCandidates, project.id]
  );
  const [compareMode, setCompareMode] = useState(false);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const [compareId, setCompareId] = useState<string | null>(defaultCompareId);

  useEffect(() => {
    if (defaultCompareId && defaultCompareId !== project.id) {
      setCompareId(defaultCompareId);
    } else if (!compareId || compareId === project.id) {
      setCompareId(otherTakes[0]?.id ?? null);
    }
  }, [defaultCompareId, project.id, otherTakes, compareId]);

  const takeB = useMemo(
    () => otherTakes.find((c) => c.id === compareId) ?? otherTakes[0] ?? null,
    [otherTakes, compareId]
  );

  // If Take B disappears, drop back to slot A cleanly
  const effectiveSlot: 'A' | 'B' = compareMode && takeB ? activeSlot : 'A';
  const activeTake = effectiveSlot === 'B' && takeB ? takeB : project;
  const activeSpeed = effectiveSlot === 'A' ? speed : activeTake.speed;
  const activePitch = effectiveSlot === 'A' ? pitchSemitones : activeTake.pitchSemitones;
  const isOfflineSpeechOnly = Boolean(activeTake.offlineSpeechOnly);

  // Debounce DSP re-rendering so dragging speed/pitch sliders runs smoothly at 60fps
  const [dspSpeed, setDspSpeed] = useState(activeSpeed);
  const [dspPitch, setDspPitch] = useState(activePitch);
  const [isRenderingDsp, setIsRenderingDsp] = useState(false);
  const prevTakeIdRef = useRef(activeTake.id);

  useEffect(() => {
    if (prevTakeIdRef.current !== activeTake.id) {
      prevTakeIdRef.current = activeTake.id;
      setDspSpeed(activeSpeed);
      setDspPitch(activePitch);
      setIsRenderingDsp(false);
      return;
    }

    if (Math.abs(dspSpeed - activeSpeed) < 0.001 && dspPitch === activePitch) {
      setIsRenderingDsp(false);
      return;
    }

    setIsRenderingDsp(true);
    const timer = window.setTimeout(() => {
      setDspSpeed(activeSpeed);
      setDspPitch(activePitch);
      setIsRenderingDsp(false);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [activeTake.id, activeSpeed, activePitch, dspSpeed, dspPitch]);

  const hasUnsavedDsp =
    effectiveSlot === 'A' &&
    (Math.abs(speed - project.speed) > 0.005 || pitchSemitones !== project.pitchSemitones);

  // Re-render processed PCM whenever active take, debounced speed/pitch, or mastering preset changes
  const processed = useMemo(() => {
    try {
      const rendered = renderProcessedWav(
        activeTake.wavBytes,
        dspSpeed,
        dspPitch,
        masteringPreset
      );
      const peaks = computeWaveformPeaks(rendered.samples, 64);
      return {
        wavBytes: rendered.wavBytes,
        durationSec: rendered.durationSec,
        sampleRate: rendered.sampleRate,
        peaks,
        error: null as string | null,
      };
    } catch (err) {
      return {
        wavBytes: activeTake.wavBytes,
        durationSec: activeTake.durationSec,
        sampleRate: activeTake.sampleRate,
        peaks: activeTake.waveformPeaks,
        error: err instanceof Error ? err.message : 'Unable to process audio buffer.',
      };
    }
  }, [
    activeTake.id,
    activeTake.wavBytes,
    activeTake.durationSec,
    activeTake.sampleRate,
    activeTake.waveformPeaks,
    dspSpeed,
    dspPitch,
    masteringPreset,
  ]);

  const segments = useMemo(() => {
    if (activeTake.speakerSegments && activeTake.speakerSegments.length > 0) {
      const baseDur = Math.max(0.01, activeTake.durationSec);
      const scale = processed.durationSec / baseDur;
      return activeTake.speakerSegments.map((seg) => ({
        ...seg,
        startSec: Number((seg.startSec * scale).toFixed(2)),
        endSec: Number((seg.endSec * scale).toFixed(2)),
      }));
    }
    return splitScriptIntoTimedSegments(activeTake.text, processed.durationSec).map((seg) => ({
      ...seg,
      speaker: undefined as string | undefined,
    }));
  }, [activeTake.speakerSegments, activeTake.text, activeTake.durationSec, processed.durationSec]);

  const activeSegmentIdx = useMemo(
    () => findActiveSegmentIndex(segments, currentTime),
    [segments, currentTime]
  );

  const objectUrl = useMemo(() => {
    const ab = processed.wavBytes.buffer.slice(
      processed.wavBytes.byteOffset,
      processed.wavBytes.byteOffset + processed.wavBytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  }, [processed.wavBytes]);

  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const isPlayingRef = useRef(isPlaying);
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  isPlayingRef.current = isPlaying;

  const lastUrlTakeIdRef = useRef(activeTake.id);

  useEffect(() => {
    const isSameTake = lastUrlTakeIdRef.current === activeTake.id;
    lastUrlTakeIdRef.current = activeTake.id;

    if (isSameTake && !pendingSeekRef.current) {
      const ratio =
        durationRef.current > 0
          ? Math.max(0, Math.min(1, currentTimeRef.current / durationRef.current))
          : 0;
      if (ratio > 0 || isPlayingRef.current) {
        pendingSeekRef.current = {
          ratio,
          autoPlay: isPlayingRef.current,
        };
      }
    }

    setDuration(processed.durationSec);
    if (!pendingSeekRef.current) {
      setIsPlaying(false);
      setCurrentTime(0);
    }

    return () => {
      offlineSpeechRef.current?.stop();
      offlineSpeechRef.current = null;
      URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl, processed.durationSec, activeTake.id]);

  useEffect(() => {
    setSavedDspFeedback(false);
  }, [speed, pitchSemitones, project.id]);

  useEffect(() => {
    setExportStatus(null);
  }, [activeTake.id]);

  const switchCompareSlot = (nextSlot: 'A' | 'B') => {
    if (nextSlot === effectiveSlot) return;
    offlineSpeechRef.current?.stop();
    offlineSpeechRef.current = null;
    const el = audioRef.current;
    const resumeTime = el ? el.currentTime : currentTime;
    pendingSeekRef.current = { time: resumeTime, autoPlay: isPlaying };
    setActiveSlot(nextSlot);
  };

  const startOfflineSpeech = (startText?: string) => {
    offlineSpeechRef.current?.stop();
    setExportStatus(null);
    setIsPlaying(true);
    const totalDur = Math.max(1, duration);
    offlineSpeechRef.current = speakOfflineScript({
      text: startText ?? activeTake.text,
      language: activeTake.language,
      styleId: activeTake.styleId,
      speed: activeSpeed,
      pitchSemitones: activePitch,
      gender: getVoiceProfile(activeTake.voiceName).gender,
      onSegmentStart: (idx, total) => {
        const ratio = total > 0 ? idx / total : 0;
        setCurrentTime(Number((ratio * totalDur).toFixed(2)));
      },
      onComplete: () => {
        setIsPlaying(false);
        setCurrentTime(totalDur);
        offlineSpeechRef.current = null;
      },
      onError: (msg) => {
        setIsPlaying(false);
        setExportStatus(msg);
        offlineSpeechRef.current = null;
      },
    });
  };

  const togglePlayback = async () => {
    if (isOfflineSpeechOnly) {
      if (isPlaying) {
        offlineSpeechRef.current?.stop();
        offlineSpeechRef.current = null;
        setIsPlaying(false);
      } else {
        setCurrentTime(0);
        startOfflineSpeech();
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleRestart = () => {
    if (isOfflineSpeechOnly) {
      offlineSpeechRef.current?.stop();
      offlineSpeechRef.current = null;
      setCurrentTime(0);
      if (isPlaying) {
        startOfflineSpeech();
      }
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
  };

  const handleSeekTime = async (targetSec: number, startPlaying = false) => {
    if (isOfflineSpeechOnly) {
      const clamped = Math.max(0, Math.min(duration, targetSec));
      setCurrentTime(clamped);
      if (startPlaying) {
        const idx = findActiveSegmentIndex(segments, clamped);
        const remaining =
          idx >= 0 ? segments.slice(idx).map((s) => s.text).join(' ') : activeTake.text;
        startOfflineSpeech(remaining);
      }
      return;
    }

    const el = audioRef.current;
    if (!el || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, targetSec));
    el.currentTime = clamped;
    setCurrentTime(clamped);
    if (startPlaying && !isPlaying) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeekRatio = (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    void handleSeekTime(clamped * duration, false);
  };

  const ratioFromClientX = (clientX: number): number => {
    const el = scrubberRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleSaveDsp = async () => {
    setSavingDsp(true);
    try {
      await onSaveSpeedPitch(project.id, speed, pitchSemitones, processed.durationSec);
      setSavedDspFeedback(true);
    } finally {
      setSavingDsp(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    setBusyFormat(format);
    setExportStatus(null);
    try {
      await yieldToMain();
      const { blob, filename, byteSize } = await buildExportBlobAsync(
        activeTake,
        format,
        activeSpeed,
        activePitch,
        mp3Bitrate,
        masteringPreset
      );
      triggerBrowserDownload(blob, filename);
      setExportStatus(`Exported ${filename} (${formatByteSize(byteSize)})`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyFormat(null);
    }
  };

  const handleExportSrt = () => {
    setBusyFormat('srt');
    setExportStatus(null);
    try {
      const { filename, cueCount } = exportSrtSubtitles(
        activeTake.title,
        activeTake.language,
        segments
      );
      setExportStatus(`Exported ${filename} (${cueCount} subtitle ${cueCount === 1 ? 'cue' : 'cues'})`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'SRT export failed.');
    } finally {
      setBusyFormat(null);
    }
  };

  const handleExportNle = async () => {
    if (!processed.wavBytes || processed.wavBytes.byteLength < 44) {
      setExportStatus('No valid WAV audio is available to package for video editors.');
      return;
    }
    setBusyFormat('nle');
    setExportStatus(null);
    try {
      await yieldToMain();
      const defaultSpeaker =
        activeTake.source === 'recording'
          ? activeTake.title
          : formatVoiceDisplayName(activeTake.voiceName, activeTake.language);

      const bundle = exportNleBundleDownload({
        title: activeTake.title,
        language: activeTake.language,
        frameRate: nleFrameRate,
        durationSec: processed.durationSec,
        sampleRate: processed.sampleRate,
        masterWavBytes: processed.wavBytes,
        segments: segments.map((seg) => ({
          text: seg.text,
          startSec: seg.startSec,
          endSec: seg.endSec,
          speaker: seg.speaker || defaultSpeaker,
        })),
      });

      setExportStatus(
        `Exported ${bundle.filename} — FCPXML, ${bundle.cueCount} frame-accurate SRT ${bundle.cueCount === 1 ? 'cue' : 'cues'} & chapter markers (${nleFrameRate} fps)`
      );
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Video Editor export failed.');
    } finally {
      setBusyFormat(null);
    }
  };

  const handleShare = async () => {
    setBusyFormat('share');
    setExportStatus(null);
    try {
      const outcome = await shareOrDownloadAudio(
        activeTake,
        preferredFormat,
        activeSpeed,
        activePitch,
        mp3Bitrate,
        masteringPreset
      );
      setExportStatus(
        outcome === 'shared'
          ? `Shared ${preferredFormat.toUpperCase()} audio`
          : `Saved ${preferredFormat.toUpperCase()} file for sharing`
      );
    } catch {
      setExportStatus('Unable to share file.');
    } finally {
      setBusyFormat(null);
    }
  };

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const estMp3Bytes = estimateExportBytes(
    processed.durationSec,
    processed.sampleRate,
    'mp3',
    mp3Bitrate
  );
  const estWavBytes = estimateExportBytes(
    processed.durationSec,
    processed.sampleRate,
    'wav'
  );

  return (
    <section
      aria-label="Audio preview and export"
      className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5"
    >
      <audio
        ref={audioRef}
        src={objectUrl}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          const nextDur =
            Number.isFinite(el.duration) && el.duration > 0
              ? el.duration
              : processed.durationSec;
          setDuration(nextDur);

          if (pendingSeekRef.current) {
            const { time, ratio, autoPlay } = pendingSeekRef.current;
            pendingSeekRef.current = null;
            const rawTarget =
              typeof ratio === 'number' ? ratio * nextDur : (time ?? 0);
            const target = Math.max(0, Math.min(rawTarget, Math.max(0, nextDur - 0.05)));
            el.currentTime = target;
            setCurrentTime(target);
            if (autoPlay) {
              el.play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
            }
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(duration);
        }}
      />

      {/* Deck Header + A/B Compare Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
            {activeTake.isDemoSeed ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Acoustic Calibration Demo (Tone)
              </span>
            ) : (
              <span>
                {compareMode && takeB
                  ? `Comparing Take ${effectiveSlot}`
                  : 'Active audio output'}
              </span>
            )}
            {isRenderingDsp && (
              <span className="text-blue-700 font-mono">Updating DSP...</span>
            )}
            {hasUnsavedScriptEdits && effectiveSlot === 'A' && !activeTake.isDemoSeed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700">
                  Script edited — regenerate to hear latest text
                </span>
              </>
            )}
          </div>
          <h2 className="text-sm font-semibold text-slate-900 truncate mt-1">
            {activeTake.title}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            <span>{activeTake.language === 'zh' ? '中文 (Mandarin)' : 'English'}</span>
            <span aria-hidden="true"> · </span>
            <span>
              {activeTake.source === 'recording'
                ? 'Voice Recording'
                : activeTake.speakerSegments && activeTake.speakerSegments.length > 0
                  ? `${new Set(activeTake.speakerSegments.map((s) => s.speaker)).size}-Speaker Episode`
                  : formatVoiceDisplayName(activeTake.voiceName, activeTake.language)}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{formatSpeedLabel(activeSpeed)}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{formatPitchLabel(activePitch)}</span>
            {masteringPreset !== 'raw' && !isOfflineSpeechOnly && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-blue-700 font-medium">
                  {MASTERING_PRESETS.find((m) => m.id === masteringPreset)?.label ?? 'Studio'}
                </span>
              </>
            )}
          </p>
          {isOfflineSpeechOnly && (
            <p className="mt-2 text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1.5">
              Offline Local Speech Engine · Speaks custom EN/ZH scripts &amp; inline tags with zero internet. Load any of {getVoiceProfile(activeTake.voiceName).name}&apos;s 12 bundled style samples for direct MP3/WAV file export.
            </p>
          )}
          {activeTake.isDemoSeed && onSynthesizeDemo && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span>Reference tone for testing speed, pitch, scrubbing & MP3/WAV export.</span>
              <button
                type="button"
                onClick={onSynthesizeDemo}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Synthesize Real Voice</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          {otherTakes.length > 0 && (
            <button
              type="button"
              aria-pressed={compareMode}
              onClick={() => {
                setCompareMode((prev) => {
                  const next = !prev;
                  if (!next) setActiveSlot('A');
                  return next;
                });
              }}
              className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                compareMode
                  ? 'border-blue-700 bg-blue-700/8 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare A/B</span>
            </button>
          )}

          <div className="font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
            {formatDurationPrecise(currentTime)} / {formatDurationPrecise(duration)}
          </div>
        </div>
      </div>

      {/* A/B Side-by-Side Take Switcher */}
      {compareMode && takeB && (
        <div
          aria-label="A/B take comparison"
          className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div
            role="group"
            aria-label="Switch between Take A and Take B"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start"
          >
            <button
              type="button"
              aria-pressed={effectiveSlot === 'A'}
              onClick={() => switchCompareSlot('A')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                effectiveSlot === 'A'
                  ? 'bg-white text-blue-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Take A · {formatVoiceDisplayName(project.voiceName, project.language)}
            </button>
            <button
              type="button"
              aria-pressed={effectiveSlot === 'B'}
              onClick={() => switchCompareSlot('B')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                effectiveSlot === 'B'
                  ? 'bg-white text-blue-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Take B · {formatVoiceDisplayName(takeB.voiceName, takeB.language)}
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <label htmlFor="compare-take-b" className="text-xs text-slate-500 whitespace-nowrap">
              Take B clip:
            </label>
            <select
              id="compare-take-b"
              value={takeB.id}
              onChange={(e) => setCompareId(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 max-w-[200px] truncate"
            >
              {otherTakes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({formatVoiceDisplayName(c.voiceName, c.language)})
                </option>
              ))}
            </select>

            {effectiveSlot === 'B' && onPromoteTake && (
              <button
                type="button"
                onClick={() => {
                  onPromoteTake(takeB);
                  setActiveSlot('A');
                }}
                className="h-8 px-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium whitespace-nowrap"
              >
                Use Take B
              </button>
            )}
          </div>
        </div>
      )}

      {/* Interactive Drag-Scrubbing Waveform with Hover Timestamp & Chapter Ticks */}
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={isPlaying ? `Pause ${activeTake.title}` : `Play ${activeTake.title}`}
          className="w-11 h-11 rounded-full bg-blue-700 hover:bg-blue-800 text-white flex items-center justify-center shrink-0 transition-colors"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={handleRestart}
          aria-label="Restart playback from beginning"
          className="w-10 h-10 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center shrink-0 transition-colors"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="flex-1 space-y-1">
          <div
            ref={scrubberRef}
            className="relative h-12 flex items-center gap-[2px] sm:gap-[3px] cursor-pointer select-none touch-none"
            role="slider"
            tabIndex={0}
            aria-label="Audio playback position"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration * 10) / 10}
            aria-valuenow={Math.round(currentTime * 10) / 10}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              isScrubbingRef.current = true;
              const r = ratioFromClientX(e.clientX);
              setHoverRatio(r);
              handleSeekRatio(r);
            }}
            onPointerMove={(e) => {
              const r = ratioFromClientX(e.clientX);
              setHoverRatio(r);
              if (isScrubbingRef.current) {
                handleSeekRatio(r);
              }
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              isScrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              isScrubbingRef.current = false;
              setHoverRatio(null);
            }}
            onPointerLeave={() => {
              if (!isScrubbingRef.current) setHoverRatio(null);
            }}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                void togglePlayback();
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                handleSeekRatio(progressRatio + 0.05);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                handleSeekRatio(progressRatio - 0.05);
              } else if (e.key === 'Home') {
                e.preventDefault();
                handleSeekRatio(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                handleSeekRatio(1);
              }
            }}
          >
            {processed.peaks.map((peak, idx) => {
              const barRatio = idx / Math.max(1, processed.peaks.length - 1);
              const isElapsed = barRatio <= progressRatio;
              const heightPct = Math.max(14, Math.round(peak * 100));
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    isElapsed ? 'bg-blue-700' : 'bg-slate-200'
                  }`}
                  style={{ height: `${heightPct}%` }}
                  aria-hidden="true"
                />
              );
            })}

            {/* Sentence / Speaker Boundary Ticks */}
            {segments.slice(1).map((seg) => (
              <span
                key={seg.id}
                aria-hidden="true"
                style={{ left: `${seg.startRatio * 100}%` }}
                className="absolute top-0 bottom-0 w-px bg-slate-400/50 pointer-events-none"
              />
            ))}

            {/* Hover Timestamp Hairline */}
            {hoverRatio !== null && duration > 0 && (
              <>
                <span
                  aria-hidden="true"
                  style={{ left: `${hoverRatio * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/40 pointer-events-none"
                />
                <span
                  aria-hidden="true"
                  style={{
                    left: `${Math.min(92, Math.max(8, hoverRatio * 100))}%`,
                  }}
                  className="absolute -top-5 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] tabular-nums pointer-events-none whitespace-nowrap shadow-xs"
                >
                  {formatDurationPrecise(hoverRatio * duration)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Synchronized Sentence / Speaker Teleprompter Navigator */}
      {segments.length > 0 && (
        <div
          aria-label="Synchronized script segments"
          className="pt-3 border-t border-slate-100 space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-medium">
              Script sync · click any cue to jump (Space to play/pause)
            </span>
            <span className="font-mono tabular-nums">
              {segments.length} {segments.length === 1 ? 'segment' : 'segments'}
            </span>
          </div>

          <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
            {segments.map((seg, idx) => {
              const isCurrent = idx === activeSegmentIdx;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => void handleSeekTime(seg.startSec, true)}
                  aria-label={`Jump to segment ${idx + 1} at ${formatDurationPrecise(seg.startSec)}`}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs leading-relaxed flex items-baseline gap-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-blue-700/8 text-slate-900 font-medium'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                    {formatDurationPrecise(seg.startSec)}
                  </span>
                  {seg.speaker && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-700 shrink-0">
                      {seg.speaker}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">{seg.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {processed.error && (
        <p role="alert" className="text-xs text-red-700 break-words">
          {processed.error}
        </p>
      )}

      {/* Save Modified Speed/Pitch Bar */}
      {(hasUnsavedDsp || savedDspFeedback) && (
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          {savedDspFeedback ? (
            <span role="status" className="text-emerald-700 inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved speed & pitch to project</span>
            </span>
          ) : (
            <>
              <span className="text-slate-600">
                Speed/pitch modified ({formatSpeedLabel(speed)}, {formatPitchLabel(pitchSemitones)})
              </span>
              <button
                type="button"
                onClick={handleSaveDsp}
                disabled={savingDsp}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{savingDsp ? 'Saving...' : 'Save to Project'}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Export Quality, Estimated File Size, SRT & Share Bar */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('mp3')}
              disabled={busyFormat !== null || isOfflineSpeechOnly}
              title={
                isOfflineSpeechOnly
                  ? `Load one of ${getVoiceProfile(activeTake.voiceName).name}’s 12 bundled style clips or use a studio voice for MP3 export`
                  : undefined
              }
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                preferredFormat === 'mp3'
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busyFormat === 'mp3'
                  ? 'Encoding MP3...'
                  : `Download MP3 (${formatByteSize(estMp3Bytes)})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('wav')}
              disabled={busyFormat !== null || isOfflineSpeechOnly}
              title={
                isOfflineSpeechOnly
                  ? `Load one of ${getVoiceProfile(activeTake.voiceName).name}’s 12 bundled style clips or use a studio voice for WAV export`
                  : undefined
              }
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                preferredFormat === 'wav'
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busyFormat === 'wav'
                  ? 'Preparing WAV...'
                  : `Download WAV (${formatByteSize(estWavBytes)})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportSrt}
              disabled={busyFormat !== null || segments.length === 0}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download SRT</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportNle()}
              disabled={busyFormat !== null || isOfflineSpeechOnly}
              title={
                isOfflineSpeechOnly
                  ? `Load one of ${getVoiceProfile(activeTake.voiceName).name}’s 12 bundled style clips or use a studio voice for Video Editor export`
                  : 'Export FCPXML timeline, frame-accurate SRT, chapter markers (EDL / CSV / YouTube), and WAV for DaVinci Resolve, Final Cut Pro, Premiere Pro & CapCut'
              }
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50/70 text-xs font-medium text-blue-900 hover:bg-blue-100/70 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busyFormat === 'nle' ? 'Packaging...' : 'Video Editor (.zip)'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              disabled={busyFormat !== null || isOfflineSpeechOnly}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share</span>
            </button>
          </div>

          {/* MP3 Bitrate & NLE Frame Rate Selectors */}
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-x-4 gap-y-2.5 min-w-0">
            <div className="flex items-center gap-1.5">
              <label htmlFor="player-nle-fps" className="text-[11px] text-slate-500 whitespace-nowrap">
                NLE FPS
              </label>
              <select
                id="player-nle-fps"
                aria-label="Video editor frame rate"
                value={nleFrameRate}
                onChange={(e) => setNleFrameRate(e.target.value as NleFrameRateId)}
                className="h-[32px] px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-mono tabular-nums text-slate-700"
              >
                {NLE_FRAME_RATES.map((fps) => (
                  <option key={fps.id} value={fps.id}>
                    {fps.id} fps
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 whitespace-nowrap">MP3 quality</span>
              <div
                role="group"
                aria-label="MP3 export bitrate"
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
              >
                {BITRATES.map((rate) => {
                  const active = mp3Bitrate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMp3Bitrate(rate)}
                      className={`min-h-[30px] px-2.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {rate}k
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {exportStatus && (
          <p role="status" className="text-xs text-emerald-700 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{exportStatus}</span>
          </p>
        )}
      </div>
    </section>
  );
}
