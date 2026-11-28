import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, Volume2 } from 'lucide-react';
import {
  NARRATOR_STYLES,
  SUPPORTED_LANGUAGES,
  VOICE_AGE_FILTERS,
  VOICE_PROFILES,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceAgeGroup,
  type VoiceName,
} from '../types/audio';
import {
  buildJsonApiHeaders,
  speakBrowserFallback,
  stopBrowserFallback,
} from '../utils/apiKeyStore';
import { base64ToUint8Array } from '../utils/audioProcessing';
import { getOfflineStyleClip } from '../utils/offlineTts';

interface VoicesDirectoryProps {
  selectedLanguage: LanguageCode;
  selectedVoice: VoiceName;
  selectedStyle: NarratorStyleId;
  hasApiKey: boolean;
  clientApiKey: string;
  offlineVoices: VoiceName[];
  onUseVoiceInStudio: (voice: VoiceName, language: LanguageCode, style: NarratorStyleId) => void;
  onUseStyleInStudio: (style: NarratorStyleId) => void;
}

export function VoicesDirectory({
  selectedLanguage,
  selectedVoice,
  selectedStyle,
  hasApiKey,
  clientApiKey,
  offlineVoices,
  onUseVoiceInStudio,
  onUseStyleInStudio,
}: VoicesDirectoryProps) {
  const [auditionLanguage, setAuditionLanguage] = useState<LanguageCode>(selectedLanguage);
  const [auditionStyle, setAuditionStyle] = useState<NarratorStyleId>(selectedStyle);
  const [ageFilter, setAgeFilter] = useState<'all' | VoiceAgeGroup>('all');
  const [loadingVoice, setLoadingVoice] = useState<VoiceName | null>(null);
  const [playingVoice, setPlayingVoice] = useState<VoiceName | null>(null);
  const [auditionNotice, setAuditionNotice] = useState<string | null>(null);
  const [auditionError, setAuditionError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const rosterRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      stopBrowserFallback();
      for (const url of cacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      cacheRef.current.clear();
    };
  }, []);

  const handleAudition = async (voiceId: VoiceName) => {
    setAuditionError(null);
    setAuditionNotice(null);

    if (playingVoice === voiceId) {
      audioRef.current?.pause();
      stopBrowserFallback();
      setPlayingVoice(null);
      return;
    }

    audioRef.current?.pause();
    stopBrowserFallback();
    setPlayingVoice(null);

    const voice = VOICE_PROFILES.find((v) => v.id === voiceId) ?? VOICE_PROFILES[0];
    const sampleText = auditionLanguage === 'zh' ? voice.sampleZh : voice.sampleEn;

    if (voiceId === 'OfflineFemale') {
      const clip = getOfflineStyleClip(auditionLanguage, auditionStyle);
      const styleMeta =
        NARRATOR_STYLES.find((s) => s.id === auditionStyle) ?? NARRATOR_STYLES[0];
      const audio = new Audio(clip.url);
      audioRef.current = audio;
      audio.onended = () => setPlayingVoice(null);
      audio.onerror = () => {
        setPlayingVoice(null);
        setAuditionError('Could not load bundled offline voice clip.');
      };
      setPlayingVoice(voiceId);
      setAuditionNotice(
        `Auditioning Clara (Offline Female) · ${auditionLanguage === 'zh' ? styleMeta.zhLabel : styleMeta.label} — 100% offline studio voice.`
      );
      try {
        await audio.play();
      } catch {
        setPlayingVoice(null);
      }
      return;
    }

    const isOfflineReady = offlineVoices.includes(voiceId);

    if (!hasApiKey && !isOfflineReady) {
      const pitchShift =
        voice.ageGroup === 'child'
          ? 1.35
          : voice.ageGroup === 'teen'
            ? 1.1
            : voice.ageGroup === 'elder'
              ? 0.85
              : 1.0;
      const started = speakBrowserFallback(sampleText, auditionLanguage, {
        pitch: pitchShift,
        rate: auditionStyle === 'calm' ? 0.9 : auditionStyle === 'commercial' ? 1.08 : 1.0,
        onEnd: () => setPlayingVoice(null),
        onError: () => {
          setPlayingVoice(null);
          setAuditionError(
            'Browser speech preview is unavailable here. Add a Gemini API key in Settings for neural studio voices.'
          );
        },
      });
      if (started) {
        setPlayingVoice(voiceId);
        setAuditionNotice(
          `Auditioning ${voice.name} using instant browser TTS — add a Gemini API key in Settings for neural studio voices.`
        );
      } else {
        setAuditionError(
          'Browser speech preview is unavailable here. Add a Gemini API key in Settings for neural studio voices.'
        );
      }
      return;
    }

    const useOfflineForSample = isOfflineReady && !hasApiKey;
    const cacheKey = `${voiceId}:${auditionLanguage}:${auditionStyle}:${useOfflineForSample ? 'offline' : 'cloud'}`;
    const cachedUrl = cacheRef.current.get(cacheKey);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      audioRef.current = audio;
      audio.onended = () => setPlayingVoice(null);
      setPlayingVoice(voiceId);
      await audio.play();
      return;
    }

    setLoadingVoice(voiceId);
    try {
      const response = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: buildJsonApiHeaders(clientApiKey),
        body: JSON.stringify({
          text: sampleText,
          language: auditionLanguage,
          voiceName: voiceId,
          styleId: auditionStyle,
          preferOffline: useOfflineForSample,
        }),
      });
      const payload = (await response.json()) as {
        audioBase64?: string;
        engine?: string;
        error?: string;
      };
      if (!response.ok || !payload.audioBase64) {
        throw new Error(payload.error || 'Could not generate voice preview.');
      }

      if (payload.engine === 'offline-arthur') {
        setAuditionNotice(
          `Auditioning ${voice.name} via permanent offline Aged Baritone neural voice asset.`
        );
      }

      const bytes = base64ToUint8Array(payload.audioBase64);
      const ab = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
      cacheRef.current.set(cacheKey, url);

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setPlayingVoice(null);
      setPlayingVoice(voiceId);
      await audio.play();
    } catch (err) {
      setAuditionError(
        err instanceof Error ? err.message : 'Unable to preview voice sample right now.'
      );
    } finally {
      setLoadingVoice(null);
    }
  };

  const filteredVoices =
    ageFilter === 'all'
      ? VOICE_PROFILES
      : VOICE_PROFILES.filter((v) => v.ageGroup === ageFilter);

  return (
    <div className="space-y-8">
      {/* Voice Roster */}
      <section ref={rosterRef} aria-label="Voice cast" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              English & Chinese Voice Roster
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {VOICE_PROFILES.length} natural English and Mandarin Chinese voices including Clara
              (Offline Female across all 6 narrator styles) plus adult, elder, teen, and child
              characters.
            </p>
          </div>

          <div
            role="group"
            aria-label="Preview language"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start"
          >
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = auditionLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    stopBrowserFallback();
                    audioRef.current?.pause();
                    setPlayingVoice(null);
                    setAuditionLanguage(lang.code);
                  }}
                  className={`min-h-[34px] px-3.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Age Group & Audition Style Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter voices by age group"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full"
          >
            {VOICE_AGE_FILTERS.map((group) => {
              const active = ageFilter === group.id;
              const count =
                group.id === 'all'
                  ? VOICE_PROFILES.length
                  : VOICE_PROFILES.filter((v) => v.ageGroup === group.id).length;
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAgeFilter(group.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {auditionLanguage === 'zh' ? group.zhLabel : group.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Audition style:</span>
            {NARRATOR_STYLES.map((style) => {
              const active = auditionStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAuditionStyle(style.id)}
                  className={`min-h-[30px] px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {auditionLanguage === 'zh' ? style.zhLabel : style.label}
                </button>
              );
            })}
          </div>
        </div>

        {auditionNotice && (
          <p
            role="status"
            className="text-xs text-blue-900 bg-blue-50/80 border border-blue-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
          >
            <Volume2 className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
            <span>{auditionNotice}</span>
          </p>
        )}

        {auditionError && (
          <p
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 break-words"
          >
            {auditionError}
          </p>
        )}

        <div className="bg-white border border-slate-200/90 rounded-xl divide-y divide-slate-100">
          {filteredVoices.map((voice) => {
            const isSelected = selectedVoice === voice.id;
            const isLoading = loadingVoice === voice.id;
            const isPlaying = playingVoice === voice.id;

            return (
              <div
                key={voice.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {voice.name}
                      {auditionLanguage === 'zh' ? ` (${voice.zhName})` : ''}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {auditionLanguage === 'zh' ? voice.zhRoleLabel : voice.roleLabel} ·{' '}
                      {voice.ageLabel} · {voice.pitchSignature}
                    </span>
                    {isSelected && (
                      <span className="text-xs font-medium text-blue-700">
                        · Active in Studio
                      </span>
                    )}
                    {offlineVoices.includes(voice.id) && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                        Offline Ready
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    {voice.timbre} — {voice.bestFor}
                  </p>
                  <p className="text-xs text-slate-400 italic pt-0.5 line-clamp-2">
                    &ldquo;
                    {voice.id === 'OfflineFemale'
                      ? getOfflineStyleClip(auditionLanguage, auditionStyle).text
                      : auditionLanguage === 'zh'
                        ? voice.sampleZh
                        : voice.sampleEn}
                    &rdquo;
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleAudition(voice.id)}
                    disabled={loadingVoice !== null && !isLoading}
                    aria-label={
                      isPlaying
                        ? `Stop ${voice.name} voice preview`
                        : `Preview ${voice.name} voice`
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Synthesizing...</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Stop Sample</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Preview Voice</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onUseVoiceInStudio(voice.id, auditionLanguage, auditionStyle)}
                    aria-label={`Use ${voice.name} in Studio`}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Use in Studio
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Narrator Styles Reference */}
      <section aria-label="Narrator styles" className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Narrator Styles</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Preview any delivery style above or apply it directly to your Studio session.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {NARRATOR_STYLES.map((style) => {
            const isSelectedInStudio = selectedStyle === style.id;
            const isAuditioningStyle = auditionStyle === style.id;
            return (
              <div
                key={style.id}
                className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{style.label}</h3>
                    <span className="text-xs text-slate-500">{style.zhLabel}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    {style.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuditionStyle(style.id);
                      rosterRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      isAuditioningStyle
                        ? 'bg-blue-700/10 text-blue-800'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isAuditioningStyle ? 'Active for Preview' : 'Preview Style'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onUseStyleInStudio(style.id)}
                    aria-label={`Apply ${style.label} narrator style in Studio`}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      isSelectedInStudio
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {isSelectedInStudio ? 'Selected in Studio' : 'Use in Studio'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
