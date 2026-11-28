import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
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
import { base64ToUint8Array } from '../utils/audioProcessing';

interface VoicesDirectoryProps {
  selectedLanguage: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  selectedVoice: VoiceName;
  selectedStyle: NarratorStyleId;
  onUseVoiceInStudio: (voice: VoiceName, language: LanguageCode) => void;
  onUseStyleInStudio: (style: NarratorStyleId) => void;
}

export function VoicesDirectory({
  selectedLanguage,
  onLanguageChange,
  selectedVoice,
  selectedStyle,
  onUseVoiceInStudio,
  onUseStyleInStudio,
}: VoicesDirectoryProps) {
  const [ageFilter, setAgeFilter] = useState<'all' | VoiceAgeGroup>('all');
  const [loadingVoice, setLoadingVoice] = useState<VoiceName | null>(null);
  const [playingVoice, setPlayingVoice] = useState<VoiceName | null>(null);
  const [auditionError, setAuditionError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      for (const url of cacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      cacheRef.current.clear();
    };
  }, []);

  const handleAudition = async (voiceId: VoiceName) => {
    setAuditionError(null);

    if (playingVoice === voiceId) {
      audioRef.current?.pause();
      setPlayingVoice(null);
      return;
    }

    audioRef.current?.pause();
    setPlayingVoice(null);

    const cacheKey = `${voiceId}:${selectedLanguage}:${selectedStyle}`;
    const cachedUrl = cacheRef.current.get(cacheKey);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      audioRef.current = audio;
      audio.onended = () => setPlayingVoice(null);
      setPlayingVoice(voiceId);
      await audio.play();
      return;
    }

    const voice = VOICE_PROFILES.find((v) => v.id === voiceId) ?? VOICE_PROFILES[0];
    const sampleText = selectedLanguage === 'zh' ? voice.sampleZh : voice.sampleEn;

    setLoadingVoice(voiceId);
    try {
      const response = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sampleText,
          language: selectedLanguage,
          voiceName: voiceId,
          styleId: selectedStyle,
        }),
      });
      const payload = (await response.json()) as {
        audioBase64?: string;
        error?: string;
      };
      if (!response.ok || !payload.audioBase64) {
        throw new Error(payload.error || 'Could not generate voice preview.');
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
      <section aria-label="Voice cast" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              English & Chinese Voice Roster
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              11 natural English and Mandarin Chinese voices spanning adult, elder, teen, and
              child characters. Audition live or load directly into Studio.
            </p>
          </div>

          <div
            role="group"
            aria-label="Preview language"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start"
          >
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = selectedLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onLanguageChange(lang.code)}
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

        {/* Age Group Filter Bar */}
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
                {selectedLanguage === 'zh' ? group.zhLabel : group.label} ({count})
              </button>
            );
          })}
        </div>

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
                      {selectedLanguage === 'zh' ? ` (${voice.zhName})` : ''}
                    </h3>
                    <span className="text-xs text-slate-500">
                      {selectedLanguage === 'zh' ? voice.zhRoleLabel : voice.roleLabel} ·{' '}
                      {voice.ageLabel} · {voice.pitchSignature}
                    </span>
                    {isSelected && (
                      <span className="text-xs font-medium text-blue-700">
                        · Active in Studio
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    {voice.timbre} — {voice.bestFor}
                  </p>
                  <p className="text-xs text-slate-400 italic pt-0.5 line-clamp-2">
                    &ldquo;{selectedLanguage === 'zh' ? voice.sampleZh : voice.sampleEn}&rdquo;
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAudition(voice.id)}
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
                    onClick={() => onUseVoiceInStudio(voice.id, selectedLanguage)}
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
            Combine any voice with one of six expressive delivery styles tailored for both
            English and Chinese scripts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {NARRATOR_STYLES.map((style) => {
            const isSelected = selectedStyle === style.id;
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

                <button
                  type="button"
                  onClick={() => onUseStyleInStudio(style.id)}
                  aria-label={`Apply ${style.label} narrator style`}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors self-start whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-700/10 text-blue-800'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {isSelected ? 'Selected in Studio' : 'Apply Style'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
