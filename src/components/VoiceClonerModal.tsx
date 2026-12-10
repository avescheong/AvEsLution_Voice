import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  FileAudio,
  Loader2,
  Mic,
  Pause,
  Play,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { resolvePublicAssetUrl } from '../utils/assetUrl';
import { decodeWav, encodeWav } from '../utils/audioProcessing';
import { resamplePcm } from '../utils/episodeStitcher';
import { QUENTIN_REFERENCE_URLS } from '../utils/offlineTts';
import {
  analyzeVoiceReferenceSamples,
  type ClonedVoiceRecord,
  type VoiceAcousticDna,
} from '../utils/voiceCloner';

interface VoiceClonerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveClone: (record: ClonedVoiceRecord) => Promise<void>;
}

async function decodeBrowserAudioTo24kMono(arrayBuffer: ArrayBuffer): Promise<{
  samples: Float32Array;
  wavBytes: Uint8Array;
}> {
  const rawBytes = new Uint8Array(arrayBuffer);
  // Fast pure-TS path for RIFF/WAVE buffers (avoids AudioContext decoding overhead/restrictions)
  if (
    rawBytes.byteLength >= 44 &&
    rawBytes[0] === 0x52 &&
    rawBytes[1] === 0x49 &&
    rawBytes[2] === 0x46 &&
    rawBytes[3] === 0x46 &&
    rawBytes[8] === 0x57 &&
    rawBytes[9] === 0x41 &&
    rawBytes[10] === 0x56 &&
    rawBytes[11] === 0x45
  ) {
    const decodedWav = decodeWav(rawBytes);
    const maxSamples = Math.min(decodedWav.samples.length, Math.floor(decodedWav.sampleRate * 18));
    const trimmed = decodedWav.samples.subarray(0, maxSamples);
    const at24k =
      decodedWav.sampleRate === 24000
        ? new Float32Array(trimmed)
        : resamplePcm(trimmed, decodedWav.sampleRate, 24000);
    const wavBytes = encodeWav(at24k, 24000);
    return { samples: at24k, wavBytes };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const numChannels = decoded.numberOfChannels;
    const len = decoded.length;
    const mono = new Float32Array(len);
    for (let ch = 0; ch < numChannels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        mono[i] += data[i] / numChannels;
      }
    }
    // Cap stored reference snippet to 18s for snappy IndexedDB persistence & instant audition
    const maxSourceSamples = Math.min(mono.length, Math.floor(decoded.sampleRate * 18));
    const trimmed = mono.subarray(0, maxSourceSamples);
    const at24k =
      decoded.sampleRate === 24000
        ? new Float32Array(trimmed)
        : resamplePcm(trimmed, decoded.sampleRate, 24000);
    const wavBytes = encodeWav(at24k, 24000);
    return { samples: at24k, wavBytes };
  } finally {
    await ctx.close();
  }
}

export function VoiceClonerModal({
  isOpen,
  onClose,
  onSaveClone,
}: VoiceClonerModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [voiceName, setVoiceName] = useState('');
  const [roleLabel, setRoleLabel] = useState('Cloned Custom Voice');
  const [refFilename, setRefFilename] = useState<string | null>(null);
  const [refTranscript, setRefTranscript] = useState('');
  const [refWavBytes, setRefWavBytes] = useState<Uint8Array | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [dna, setDna] = useState<VoiceAcousticDna | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isPlayingRef, setIsPlayingRef] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
    };
  }, [refPreviewUrl]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen) {
      if (dialog?.open) {
        dialog.close();
      }
      audioRef.current?.pause();
      setIsPlayingRef(false);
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
        rec.stream.getTracks().forEach((t) => t.stop());
        mediaRecorderRef.current = null;
      }
      setIsRecording(false);
      return;
    }

    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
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
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const analyzeArrayBuffer = async (
    buf: ArrayBuffer,
    filename: string,
    suggestedName?: string,
    suggestedRole?: string
  ) => {
    setError(null);
    setIsAnalyzing(true);
    audioRef.current?.pause();
    setIsPlayingRef(false);

    try {
      const { samples, wavBytes } = await decodeBrowserAudioTo24kMono(buf);
      if (samples.length < 24000) {
        throw new Error('Reference sample is too short. Please provide at least 2 seconds of clear speech.');
      }
      const analyzed = analyzeVoiceReferenceSamples(samples, 24000);
      setDna(analyzed);
      setRefWavBytes(wavBytes);
      setRefFilename(filename);

      if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
      const ab = wavBytes.buffer.slice(
        wavBytes.byteOffset,
        wavBytes.byteOffset + wavBytes.byteLength
      ) as ArrayBuffer;
      const nextUrl = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
      setRefPreviewUrl(nextUrl);

      if (!voiceName.trim()) {
        const cleanBase =
          suggestedName ??
          filename
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, 28);
        setVoiceName(cleanBase || 'My Cloned Voice');
      }
      if (suggestedRole) {
        setRoleLabel(suggestedRole);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not decode that audio file. Try an MP3, WAV, or M4A recording.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const buf = await file.arrayBuffer();
    await analyzeArrayBuffer(buf, file.name);
  };

  const handleLoadQuentinSample = async (lang: 'en' | 'zh') => {
    setError(null);
    setIsAnalyzing(true);
    try {
      const url = resolvePublicAssetUrl(QUENTIN_REFERENCE_URLS[lang]);
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not load Quentin reference audio.');
      const buf = await res.arrayBuffer();
      await analyzeArrayBuffer(
        buf,
        lang === 'en' ? 'Quentin-Narrator-EN.wav' : 'Quentin-Narrator-ZH.wav',
        lang === 'en' ? 'Quentin Custom EN' : 'Quentin Custom ZH',
        'Narrator & Educator Clone'
      );
      setRefTranscript(
        lang === 'en'
          ? 'Every second, billions of lines of code face a single question. What happens next? Without decision-making, a computer is just a fast calculator following one rigid track from top to bottom.'
          : '2026年7月，在阳光洒落的槟城教室里，17位三阶班学生拿起了画笔与电脑。'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reference sample.');
      setIsAnalyzing(false);
    }
  };

  const handleToggleMicRecord = async () => {
    setError(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is unavailable in this browser. Upload an MP3 or WAV file instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const buf = await blob.arrayBuffer();
        await analyzeArrayBuffer(buf, 'mic-voice-reference.webm', 'My Studio Voice', 'Personal Clone');
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setError('Microphone permission denied. Upload an MP3 or WAV sample instead.');
    }
  };

  const handleToggleRefPlayback = async () => {
    if (!refPreviewUrl) return;
    if (isPlayingRef) {
      audioRef.current?.pause();
      setIsPlayingRef(false);
      return;
    }
    const audio = new Audio(refPreviewUrl);
    audioRef.current = audio;
    audio.onended = () => setIsPlayingRef(false);
    setIsPlayingRef(true);
    try {
      await audio.play();
    } catch {
      setIsPlayingRef(false);
    }
  };

  const handleSave = async () => {
    const cleanName = voiceName.trim();
    if (!cleanName) {
      setError('Give your cloned voice a name before saving.');
      return;
    }
    if (!dna || !refWavBytes || !refFilename) {
      setError('Upload or record a reference audio sample first.');
      return;
    }

    setIsSaving(true);
    try {
      const record: ClonedVoiceRecord = {
        id: `clone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        roleLabel: roleLabel.trim() || 'Cloned Voice',
        createdAt: Date.now(),
        referenceFilename: refFilename,
        referenceTranscript: refTranscript.trim() || undefined,
        referenceWavBytes: refWavBytes,
        dna,
        baseStudioVoice: dna.recommendedBaseVoice,
      };
      await onSaveClone(record);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save cloned voice.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="voice-cloner-title"
      onClose={() => {
        if (isOpen) onClose();
      }}
      onClick={(e) => {
        // Fallback light-dismiss for browsers without native closedby="any"
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="studio-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-h-[90dvh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-700/10 text-blue-700 flex items-center justify-center shrink-0">
              <AudioLines className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="voice-cloner-title" className="text-sm font-bold text-slate-900">
                Instant Voice Cloner Lab
              </h2>
              <p className="text-[11px] text-slate-500">
                Drop any 5–30s voice recording to extract vocal DNA &amp; create a reusable studio voice.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voice Cloner Lab"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Upload / Record / Reference Quick-Load */}
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
              className="hidden"
              onChange={(e) => {
                void handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing || isRecording}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload MP3 / WAV</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleMicRecord()}
                  disabled={isAnalyzing}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    isRecording
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>Stop Recording</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Record Mic Sample</span>
                    </>
                  )}
                </button>
              </div>

              {isAnalyzing && (
                <span className="text-xs font-medium text-blue-700 inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Analyzing vocal DNA...</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
              <span className="text-slate-500 font-medium">Or test with reference stem:</span>
              <button
                type="button"
                onClick={() => void handleLoadQuentinSample('en')}
                disabled={isAnalyzing}
                className="text-blue-700 hover:text-blue-900 font-semibold underline underline-offset-2"
              >
                Quentin Reference (EN)
              </button>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => void handleLoadQuentinSample('zh')}
                disabled={isAnalyzing}
                className="text-blue-700 hover:text-blue-900 font-semibold underline underline-offset-2"
              >
                Quentin Reference (中文)
              </button>
            </div>
          </div>

          {/* Acoustic DNA Analysis Card */}
          {dna && refFilename && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileAudio className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-emerald-950 truncate">
                    {refFilename}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                    ({dna.durationSec.toFixed(1)}s analyzed)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleRefPlayback()}
                  className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-emerald-200 hover:bg-emerald-50 text-[11px] font-semibold text-emerald-900 inline-flex items-center gap-1.5"
                >
                  {isPlayingRef ? (
                    <>
                      <Pause className="w-3 h-3 fill-current" aria-hidden="true" />
                      <span>Pause Ref</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                      <span>Hear Reference</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-white rounded-lg border border-emerald-200/70 px-2.5 py-2">
                  <div className="text-[10px] text-slate-500">Fundamental F0</div>
                  <div className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                    {dna.fundamentalHz} Hz
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200/70 px-2.5 py-2">
                  <div className="text-[10px] text-slate-500">Vocal Register</div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
                    {dna.registerLabel}
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200/70 px-2.5 py-2">
                  <div className="text-[10px] text-slate-500">Chest Warmth</div>
                  <div className="text-xs font-mono font-bold text-slate-900 mt-0.5">
                    {dna.warmthPct}%
                  </div>
                </div>
                <div className="bg-white rounded-lg border border-emerald-200/70 px-2.5 py-2">
                  <div className="text-[10px] text-slate-500">Mastering Match</div>
                  <div className="text-xs font-semibold text-blue-800 mt-0.5 capitalize">
                    {dna.recommendedMastering}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-emerald-900 leading-relaxed">
                <span className="font-semibold">Acoustic Match:</span> {dna.timbreSummary} ·
                Mapped to studio engine <span className="font-mono font-semibold">{dna.recommendedBaseVoice}</span>{' '}
                with tailored bilingual acting profile.
              </p>
            </div>
          )}

          {/* Voice Name & Label */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="clone-voice-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Cloned voice name
              </label>
              <input
                id="clone-voice-name"
                type="text"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                placeholder="e.g., Founder Narrator"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:border-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="clone-voice-role"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Role / category label
              </label>
              <input
                id="clone-voice-role"
                type="text"
                value={roleLabel}
                onChange={(e) => setRoleLabel(e.target.value)}
                placeholder="e.g., Educator & Host"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 focus:border-blue-700"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="clone-ref-transcript"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Reference transcript <span className="text-slate-400 font-normal">(optional — enables 100% offline zero-shot cloning)</span>
            </label>
            <textarea
              id="clone-ref-transcript"
              rows={2}
              value={refTranscript}
              onChange={(e) => setRefTranscript(e.target.value)}
              placeholder="Type the exact words spoken in your uploaded/recorded reference clip..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 resize-none"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!dna || !voiceName.trim() || isSaving}
            className="min-h-[38px] px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Saving Clone...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save &amp; Use Cloned Voice</span>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
