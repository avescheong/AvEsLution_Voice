import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Download,
  Pause,
  Play,
  RotateCcw,
  Save,
  Share2,
} from 'lucide-react';
import {
  formatVoiceDisplayName,
  type ExportFormat,
  type ProjectWithAudio,
} from '../types/audio';
import {
  buildExportBlob,
  formatByteSize,
  renderProcessedWav,
  shareOrDownloadAudio,
  triggerBrowserDownload,
} from '../utils/audioExport';
import { computeWaveformPeaks } from '../utils/audioProcessing';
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
  preferredFormat: ExportFormat;
  hasUnsavedScriptEdits: boolean;
  onSaveSpeedPitch: (
    projectId: string,
    speed: number,
    pitchSemitones: number,
    newDurationSec: number
  ) => Promise<void>;
  onPromoteTake?: (project: ProjectWithAudio) => void;
}

const BITRATES: Mp3BitrateKbps[] = [128, 192, 256];

export function WaveformPlayer({
  project,
  compareCandidates,
  defaultCompareId,
  speed,
  pitchSemitones,
  preferredFormat,
  hasUnsavedScriptEdits,
  onSaveSpeedPitch,
  onPromoteTake,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<{ time: number; autoPlay: boolean } | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(project.durationSec);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | 'share' | null>(null);
  const [mp3Bitrate, setMp3Bitrate] = useState<Mp3BitrateKbps>(128);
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

  const hasUnsavedDsp =
    effectiveSlot === 'A' &&
    (Math.abs(speed - project.speed) > 0.005 || pitchSemitones !== project.pitchSemitones);

  // Re-render processed PCM whenever active take, speed, or pitch changes
  const processed = useMemo(() => {
    try {
      const rendered = renderProcessedWav(activeTake.wavBytes, activeSpeed, activePitch);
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
    activeSpeed,
    activePitch,
  ]);

  const segments = useMemo(
    () => splitScriptIntoTimedSegments(activeTake.text, processed.durationSec),
    [activeTake.text, processed.durationSec]
  );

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

  useEffect(() => {
    setDuration(processed.durationSec);
    if (!pendingSeekRef.current) {
      setIsPlaying(false);
      setCurrentTime(0);
    }
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl, processed.durationSec]);

  useEffect(() => {
    setSavedDspFeedback(false);
  }, [speed, pitchSemitones, project.id]);

  const switchCompareSlot = (nextSlot: 'A' | 'B') => {
    if (nextSlot === effectiveSlot) return;
    const el = audioRef.current;
    const resumeTime = el ? el.currentTime : currentTime;
    const wasPlaying = isPlaying;
    pendingSeekRef.current = { time: resumeTime, autoPlay: wasPlaying };
    setActiveSlot(nextSlot);
  };

  const togglePlayback = async () => {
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
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
  };

  const handleSeekTime = async (targetSec: number, startPlaying = false) => {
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

  const handleSaveDsp = async () => {
    setSavingDsp(true);
    try {
      await onSaveSpeedPitch(project.id, speed, pitchSemitones, processed.durationSec);
      setSavedDspFeedback(true);
    } finally {
      setSavingDsp(false);
    }
  };

  const handleExport = (format: ExportFormat) => {
    setBusyFormat(format);
    setExportStatus(null);
    setTimeout(() => {
      try {
        const { blob, filename, byteSize } = buildExportBlob(
          activeTake,
          format,
          activeSpeed,
          activePitch,
          mp3Bitrate
        );
        triggerBrowserDownload(blob, filename);
        setExportStatus(`Exported ${filename} (${formatByteSize(byteSize)})`);
      } catch (err) {
        setExportStatus(err instanceof Error ? err.message : 'Export failed.');
      } finally {
        setBusyFormat(null);
      }
    }, 10);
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
        mp3Bitrate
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
            const { time, autoPlay } = pendingSeekRef.current;
            pendingSeekRef.current = null;
            const target = Math.min(time, Math.max(0, nextDur - 0.05));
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500">
            <span>
              {compareMode && takeB
                ? `Comparing Take ${effectiveSlot}`
                : activeTake.isDemoSeed
                  ? 'Sample audio from library'
                  : 'Active audio output'}
            </span>
            {hasUnsavedScriptEdits && effectiveSlot === 'A' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700">
                  Script edited — regenerate to hear latest text
                </span>
              </>
            )}
          </div>
          <h2 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
            {activeTake.title}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            <span>{activeTake.language === 'zh' ? '中文 (Mandarin)' : 'English'}</span>
            <span aria-hidden="true"> · </span>
            <span>
              {activeTake.source === 'recording'
                ? 'Voice Recording'
                : formatVoiceDisplayName(activeTake.voiceName, activeTake.language)}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{formatSpeedLabel(activeSpeed)}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{formatPitchLabel(activePitch)}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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

          <div className="font-mono text-xs tabular-nums text-slate-600">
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

      {/* Interactive Waveform Scrubber with Sentence Chapter Ticks */}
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
            className="relative h-12 flex items-center gap-[2px] sm:gap-[3px] cursor-pointer select-none"
            role="slider"
            tabIndex={0}
            aria-label="Audio playback position"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration * 10) / 10}
            aria-valuenow={Math.round(currentTime * 10) / 10}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleSeekRatio((e.clientX - rect.left) / rect.width);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                handleSeekRatio(progressRatio + 0.05);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                handleSeekRatio(progressRatio - 0.05);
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

            {/* Sentence Chapter Boundary Ticks */}
            {segments.slice(1).map((seg) => (
              <span
                key={seg.id}
                aria-hidden="true"
                style={{ left: `${seg.startRatio * 100}%` }}
                className="absolute top-0 bottom-0 w-px bg-slate-400/50 pointer-events-none"
              />
            ))}
          </div>
        </div>
      </div>

      {/* Synchronized Sentence Teleprompter Navigator */}
      {segments.length > 0 && (
        <div
          aria-label="Synchronized script segments"
          className="pt-3 border-t border-slate-100 space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-medium">
              Script sync · click any sentence to jump
            </span>
            <span className="font-mono tabular-nums">
              {segments.length} {segments.length === 1 ? 'segment' : 'segments'}
            </span>
          </div>

          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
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

      {/* Export Quality, Estimated File Size & Share Bar */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('mp3')}
              disabled={busyFormat !== null}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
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
              disabled={busyFormat !== null}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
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
              onClick={handleShare}
              disabled={busyFormat !== null}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share</span>
            </button>
          </div>

          {/* MP3 Bitrate Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-slate-500">MP3 quality</span>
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
