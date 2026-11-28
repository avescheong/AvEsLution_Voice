import { useEffect, useRef, useState } from 'react';
import { Mic, Square, X } from 'lucide-react';
import type { LanguageCode, ProjectWithAudio } from '../types/audio';
import { computeWaveformPeaks, encodeWav } from '../utils/audioProcessing';
import { formatDurationPrecise } from '../utils/projectLogic';

interface VoiceRecorderPanelProps {
  defaultLanguage: LanguageCode;
  onSaveRecording: (project: ProjectWithAudio) => Promise<void>;
  onClose: () => void;
}

export function VoiceRecorderPanel({
  defaultLanguage,
  onSaveRecording,
  onClose,
}: VoiceRecorderPanelProps) {
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<LanguageCode>(defaultLanguage);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunksRef.current.length === 0) return;

        setIsSaving(true);
        try {
          const rawBlob = new Blob(chunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          const arrayBuf = await rawBlob.arrayBuffer();
          const audioCtx = new AudioContext();
          const decoded = await audioCtx.decodeAudioData(arrayBuf);
          const channelData = decoded.getChannelData(0);
          const wavBytes = encodeWav(channelData, decoded.sampleRate);
          const peaks = computeWaveformPeaks(channelData, 56);
          await audioCtx.close();

          const now = Date.now();
          const finalTitle =
            title.trim() ||
            (language === 'zh'
              ? `语音录制 ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : `Voice Recording ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);

          const project: ProjectWithAudio = {
            id: `rec-${now}-${Math.random().toString(36).slice(2, 7)}`,
            title: finalTitle,
            text:
              language === 'zh'
                ? '通过麦克风直接录制的语音片段。'
                : 'Voice clip captured directly from studio microphone.',
            language,
            voiceName: 'Kore',
            styleId: 'conversational',
            speed: 1.0,
            pitchSemitones: 0,
            preferredFormat: 'wav',
            source: 'recording',
            durationSec: decoded.duration,
            sampleRate: decoded.sampleRate,
            waveformPeaks: peaks,
            favorite: false,
            createdAt: now,
            updatedAt: now,
            wavBytes,
          };

          await onSaveRecording(project);
          onClose();
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not decode recorded audio. Please try again.'
          );
        } finally {
          setIsSaving(false);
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

  return (
    <section
      aria-label="Voice recorder"
      className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Record Voice Clip</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Capture a microphone take and manage, adjust speed/pitch, or export it as MP3 or WAV.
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
            Recording title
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

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          {!isRecording ? (
            <button
              type="button"
              onClick={startRecording}
              disabled={isSaving}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>{isSaving ? 'Saving take...' : 'Start Recording'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop & Save Recording</span>
            </button>
          )}

          <span className="font-mono text-sm tabular-nums text-slate-700">
            {isRecording ? `Recording ${formatDurationPrecise(elapsedSec)}` : 'Ready to record'}
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </section>
  );
}
