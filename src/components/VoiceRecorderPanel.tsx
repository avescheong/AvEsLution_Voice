import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Pause, Play, RotateCcw, Save, Square, Upload, X } from 'lucide-react';
import type { LanguageCode, ProjectWithAudio } from '../types/audio';
import { computeWaveformPeaks, encodeWav } from '../utils/audioProcessing';
import { formatDurationPrecise } from '../utils/projectLogic';

interface VoiceRecorderPanelProps {
  defaultLanguage: LanguageCode;
  onSaveRecording: (project: ProjectWithAudio) => Promise<void>;
  onClose: () => void;
}

interface DraftAudioTake {
  wavBytes: Uint8Array;
  durationSec: number;
  sampleRate: number;
  peaks: number[];
  defaultTitle: string;
  sourceLabel: 'Microphone' | 'Uploaded Audio';
}

const VU_BAR_COUNT = 16;

export function VoiceRecorderPanel({
  defaultLanguage,
  onSaveRecording,
  onClose,
}: VoiceRecorderPanelProps) {
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<LanguageCode>(defaultLanguage);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vuLevels, setVuLevels] = useState<number[]>(() =>
    Array.from({ length: VU_BAR_COUNT }, () => 0.08)
  );
  const [draftTake, setDraftTake] = useState<DraftAudioTake | null>(null);
  const [isPlayingDraft, setIsPlayingDraft] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const draftUrl = useMemo(() => {
    if (!draftTake) return null;
    const ab = draftTake.wavBytes.buffer.slice(
      draftTake.wavBytes.byteOffset,
      draftTake.wavBytes.byteOffset + draftTake.wavBytes.byteLength
    ) as ArrayBuffer;
    return URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
  }, [draftTake]);

  useEffect(() => {
    return () => {
      if (draftUrl) URL.revokeObjectURL(draftUrl);
    };
  }, [draftUrl]);

  const stopMeter = () => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    setVuLevels(Array.from({ length: VU_BAR_COUNT }, () => 0.08));
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      stopMeter();
      previewAudioRef.current?.pause();
      const rec = mediaRecorderRef.current;
      if (rec) {
        rec.onstop = null;
        if (rec.state !== 'inactive') {
          try {
            rec.stop();
          } catch {
            // Ignore stop errors
          }
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const decodeAudioBufferToTake = async (
    arrayBuf: ArrayBuffer,
    defaultTitle: string,
    sourceLabel: 'Microphone' | 'Uploaded Audio'
  ): Promise<DraftAudioTake> => {
    const audioCtx = new AudioContext();
    try {
      const decoded = await audioCtx.decodeAudioData(arrayBuf);
      const length = decoded.length;
      const numChannels = decoded.numberOfChannels;
      const mono = new Float32Array(length);
      for (let ch = 0; ch < numChannels; ch++) {
        const channelData = decoded.getChannelData(ch);
        for (let i = 0; i < length; i++) {
          mono[i] += channelData[i] / numChannels;
        }
      }
      const wavBytes = encodeWav(mono, decoded.sampleRate);
      const peaks = computeWaveformPeaks(mono, 48);
      return {
        wavBytes,
        durationSec: decoded.duration,
        sampleRate: decoded.sampleRate,
        peaks,
        defaultTitle,
        sourceLabel,
      };
    } finally {
      await audioCtx.close().catch(() => {});
    }
  };

  const startRecording = async () => {
    setError(null);
    previewAudioRef.current?.pause();
    setIsPlayingDraft(false);
    setDraftTake(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      // Live Mic Input VU Meter via AnalyserNode
      try {
        const meterCtx = new AudioContext();
        meterCtxRef.current = meterCtx;
        const source = meterCtx.createMediaStreamSource(stream);
        const analyser = meterCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteFrequencyData(freqData);
          const nextBars = Array.from({ length: VU_BAR_COUNT }, (_, idx) => {
            const bin = freqData[idx % freqData.length] ?? 0;
            return Math.max(0.08, Math.min(1, bin / 180));
          });
          setVuLevels(nextBars);
          meterRafRef.current = requestAnimationFrame(updateMeter);
        };
        meterRafRef.current = requestAnimationFrame(updateMeter);
      } catch {
        // Proceed even if AnalyserNode is unavailable
      }

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopMeter();
        stream.getTracks().forEach((t) => t.stop());
        if (chunksRef.current.length === 0) return;

        setIsDecoding(true);
        try {
          const rawBlob = new Blob(chunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          const arrayBuf = await rawBlob.arrayBuffer();
          const now = Date.now();
          const autoTitle =
            language === 'zh'
              ? `语音录制 ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : `Voice Recording ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
          const take = await decodeAudioBufferToTake(arrayBuf, autoTitle, 'Microphone');
          setDraftTake(take);
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not decode recorded audio. Please try again.'
          );
        } finally {
          setIsDecoding(false);
        }
      };

      recorder.start();
      setElapsedSec(0);
      setIsRecording(true);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - startedAt) / 1000);
      }, 100);
    } catch {
      stopMeter();
      setError('Microphone permission was denied or no microphone device was found.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleUploadAudio = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    previewAudioRef.current?.pause();
    setIsPlayingDraft(false);
    setIsDecoding(true);

    try {
      const arrayBuf = await file.arrayBuffer();
      const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || 'Uploaded Voice Clip';
      const take = await decodeAudioBufferToTake(arrayBuf, cleanName, 'Uploaded Audio');
      if (!title.trim()) {
        setTitle(cleanName);
      }
      setDraftTake(take);
    } catch {
      setError(
        'Could not decode that audio file. Try a standard WAV, MP3, M4A, OGG, or WebM clip.'
      );
    } finally {
      setIsDecoding(false);
    }
  };

  const handleToggleDraftPlay = async () => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (isPlayingDraft) {
      el.pause();
      setIsPlayingDraft(false);
    } else {
      try {
        await el.play();
        setIsPlayingDraft(true);
      } catch {
        setIsPlayingDraft(false);
      }
    }
  };

  const handleDiscardDraft = () => {
    previewAudioRef.current?.pause();
    setIsPlayingDraft(false);
    setDraftTake(null);
    setElapsedSec(0);
  };

  const handleSaveDraft = async () => {
    if (!draftTake) return;
    setIsSaving(true);
    setError(null);
    try {
      const now = Date.now();
      const finalTitle = title.trim() || draftTake.defaultTitle;
      const project: ProjectWithAudio = {
        id: `rec-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: finalTitle,
        text:
          draftTake.sourceLabel === 'Uploaded Audio'
            ? language === 'zh'
              ? `上传的音频素材：${finalTitle}`
              : `Imported studio audio take: ${finalTitle}`
            : language === 'zh'
              ? '通过麦克风直接录制的语音片段。'
              : 'Voice clip captured directly from studio microphone.',
        language,
        voiceName: 'Kore',
        styleId: 'conversational',
        speed: 1.0,
        pitchSemitones: 0,
        preferredFormat: 'wav',
        source: 'recording',
        durationSec: draftTake.durationSec,
        sampleRate: draftTake.sampleRate,
        waveformPeaks: draftTake.peaks,
        favorite: false,
        createdAt: now,
        updatedAt: now,
        wavBytes: draftTake.wavBytes,
      };
      await onSaveRecording(project);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recording.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="Voice recorder"
      className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Record or Import Voice Clip</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Record from your microphone or upload an existing WAV/MP3 take, review it, then save to
            Studio for speed/pitch tuning and stitching.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close voice recorder"
          className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label htmlFor="recording-title" className="block text-xs font-medium text-slate-700 mb-1">
            Clip title
          </label>
          <input
            id="recording-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={language === 'zh' ? '例如：播客片头试音' : 'e.g., Chapter 1 intro take'}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
          />
        </div>

        <div>
          <label htmlFor="recording-lang" className="block text-xs font-medium text-slate-700 mb-1">
            Language tag
          </label>
          <select
            id="recording-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:border-blue-700"
          >
            <option value="en">English</option>
            <option value="zh">中文 (Chinese)</option>
          </select>
        </div>
      </div>

      {!draftTake ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={startRecording}
                disabled={isDecoding}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>{isDecoding ? 'Decoding audio...' : 'Start Recording'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Stop & Review</span>
              </button>
            )}

            <input
              ref={uploadInputRef}
              type="file"
              accept=".wav,.mp3,.m4a,.webm,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                void handleUploadAudio(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {!isRecording && (
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                disabled={isDecoding}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload Audio</span>
              </button>
            )}

            <span className="font-mono text-xs sm:text-sm tabular-nums text-slate-700">
              {isRecording ? `Recording ${formatDurationPrecise(elapsedSec)}` : 'Ready'}
            </span>
          </div>

          {isRecording && (
            <div
              aria-label="Microphone input level"
              className="flex items-center gap-1 h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200/80"
            >
              {vuLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  className={`w-1 rounded-full transition-all duration-75 ${
                    lvl > 0.65 ? 'bg-red-500' : 'bg-blue-700'
                  }`}
                  style={{ height: `${Math.round(lvl * 100)}%` }}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          {draftUrl && (
            <audio
              ref={previewAudioRef}
              src={draftUrl}
              onEnded={() => setIsPlayingDraft(false)}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-700">
              Review Take ·{' '}
              <span className="font-mono tabular-nums text-slate-900">
                {formatDurationPrecise(draftTake.durationSec)}
              </span>{' '}
              <span className="text-slate-500">({draftTake.sourceLabel})</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDiscardDraft}
                disabled={isSaving}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Discard / Re-record</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                disabled={isSaving}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSaving ? 'Saving...' : 'Save to Studio'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleToggleDraftPlay()}
              aria-label={isPlayingDraft ? 'Pause take review' : 'Play take review'}
              className="w-9 h-9 rounded-full bg-blue-700 hover:bg-blue-800 text-white flex items-center justify-center shrink-0"
            >
              {isPlayingDraft ? (
                <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
              )}
            </button>
            <div aria-hidden="true" className="flex-1 flex items-center gap-[2px] h-9">
              {draftTake.peaks.map((peak, idx) => (
                <span
                  key={idx}
                  className={`flex-1 rounded-full ${
                    isPlayingDraft ? 'bg-blue-700' : 'bg-slate-300'
                  }`}
                  style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
