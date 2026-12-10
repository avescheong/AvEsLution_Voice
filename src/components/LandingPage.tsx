import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Download,
  ExternalLink,
  Loader2,
  Pause,
  Play,
} from 'lucide-react';
import {
  NARRATOR_STYLES,
  VOICE_PROFILES,
  type AppTab,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceName,
} from '../types/audio';
import { APP_VERSION } from '../utils/appVersion';
import { resolvePublicAssetUrl } from '../utils/assetUrl';
import {
  getOfflineStyleClip,
  type OfflineBundledVoiceId,
} from '../utils/offlineTts';

export interface LandingLaunchPreset {
  tab?: AppTab;
  voiceName?: VoiceName;
  language?: LanguageCode;
  styleId?: NarratorStyleId;
  loadSampleText?: boolean;
}

interface LandingPageProps {
  onLaunchStudio: (preset?: LandingLaunchPreset) => void;
  hasApiKey: boolean;
  isStaticWebMode: boolean;
  projectCount: number;
}

const DECK_VOICES: Array<{
  id: OfflineBundledVoiceId;
  character: string;
}> = [
  { id: 'OfflineQuentin', character: 'Warm baritone' },
  { id: 'OfflineFemale', character: 'Silky midrange' },
  { id: 'OfflineMale', character: 'Bright resonance' },
  { id: 'ElderMan', character: 'Aged baritone' },
];

const WAVE_BARS = [
  0.32, 0.48, 0.72, 0.9, 0.64, 0.44, 0.82, 0.96, 0.7, 0.54, 0.86, 0.94, 0.62, 0.4, 0.74, 0.88,
  0.56, 0.36, 0.66, 0.84, 0.5, 0.76, 0.92, 0.64, 0.44, 0.7, 0.82, 0.48, 0.36, 0.6, 0.78, 0.46,
  0.68, 0.88, 0.58, 0.4, 0.74, 0.85, 0.52, 0.38, 0.64, 0.78, 0.48, 0.34,
];

const CAPABILITIES = [
  {
    title: 'Bilingual cast across every age',
    description:
      'Fourteen built-in English and Mandarin voices spanning adult, senior, teen, and child roles, plus four pre-recorded studio voices ready for instant audition.',
  },
  {
    title: 'Natural expression and breath pacing',
    description:
      'Insert thirty inline director cues for pauses, warmth, whispers, and subtle laughter automatically while keeping exported SRT captions completely clean.',
  },
  {
    title: 'Broadcast mastering and speed tuning',
    description:
      'Refine every take with client-side vocal EQ, soft-knee compression, peak limiting, speed control, and pitch shifting before exporting MP3, WAV, or SRT.',
  },
  {
    title: 'Local voice profile cloning',
    description:
      'Upload an audio clip or record from your microphone to analyze fundamental pitch, tonal warmth, and vocal register locally in your browser database.',
  },
  {
    title: 'Multi-speaker dialogue stitching',
    description:
      'Turn multi-cast conversation scripts or saved recordings into balanced episodes with smooth cross-fades and speaker-labeled subtitle tracks.',
  },
] as const;

const RELEASES_URL = 'https://github.com/avescheong/AvEsLution_Voice/releases/latest';
const REPO_URL = 'https://github.com/avescheong/AvEsLution_Voice';
const ECO_HUB_URL = 'https://avescheong.github.io/GitHub_Aves_Cheong/';

function formatTimeSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function LandingPage({
  onLaunchStudio,
  hasApiKey,
  isStaticWebMode,
  projectCount,
}: LandingPageProps) {
  const prefersReducedMotion = useReducedMotion();

  const [isScrolled, setIsScrolled] = useState(false);
  const [deckLanguage, setDeckLanguage] = useState<LanguageCode>('en');
  const [deckVoice, setDeckVoice] = useState<OfflineBundledVoiceId>('OfflineQuentin');
  const [deckStyle, setDeckStyle] = useState<NarratorStyleId>('documentary');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingClip, setIsLoadingClip] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const activeClip = useMemo(
    () => getOfflineStyleClip(deckLanguage, deckStyle, deckVoice),
    [deckLanguage, deckStyle, deckVoice]
  );

  const activeVoiceProfile = useMemo(
    () => VOICE_PROFILES.find((v) => v.id === deckVoice) ?? VOICE_PROFILES[0],
    [deckVoice]
  );

  const stopDeckAudio = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    }
    setIsPlaying(false);
    setIsLoadingClip(false);
    setCurrentTime(0);
    setDuration(0);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    stopDeckAudio();
    setAudioError(null);
  }, [deckLanguage, deckVoice, deckStyle]);

  const handleToggleDeckPlay = async () => {
    setAudioError(null);
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    if (audioRef.current && audioRef.current.src) {
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        setAudioError('Browser blocked playback. Click play again to audition.');
      }
      return;
    }

    setIsLoadingClip(true);
    try {
      const audio = new Audio(resolvePublicAssetUrl(activeClip.url));
      audioRef.current = audio;

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime);
      };
      audio.onended = () => {
        setIsPlaying(false);
        setCurrentTime(0);
      };
      audio.onerror = () => {
        setIsPlaying(false);
        setIsLoadingClip(false);
        setAudioError('Could not load this studio sample right now.');
      };

      await audio.play();
      setIsLoadingClip(false);
      setIsPlaying(true);
    } catch {
      setIsLoadingClip(false);
      setIsPlaying(false);
      setAudioError('Audio playback was interrupted by browser autoplay rules.');
    }
  };

  const handleSeekWaveform = (e: MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
      void handleToggleDeckPlay();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setCurrentTime(audio.currentTime);
  };

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const revealMotion = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 'some' as const },
        transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="landing-shell min-h-screen flex flex-col">
      {/* Fixed Borderless-to-Frosted Navigation Header */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 h-20 transition-colors lp-ease ${
          isScrolled
            ? 'bg-[#F4F6F9]/95 backdrop-blur-md border-b border-slate-900/10 text-[#0B1221]'
            : 'bg-transparent text-white'
        }`}
      >
        <div className="max-w-7xl mx-auto h-full px-5 sm:px-8 lg:px-10 flex items-center justify-between gap-6">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
            }}
            className="flex items-center gap-3 shrink-0"
            aria-label="AvESLuTion Voice home"
          >
            <svg viewBox="0 0 28 28" fill="none" className="w-7 h-7 shrink-0" aria-hidden="true">
              <rect
                width="28"
                height="28"
                rx="7"
                className={isScrolled ? 'fill-[#0B1221]' : 'fill-white/15'}
              />
              <path
                d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z"
                className="fill-white"
              />
              <path
                d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z"
                className="fill-blue-400"
              />
            </svg>
            <span className="flex items-baseline gap-2 whitespace-nowrap">
              <span className="lp-display text-[20px] font-bold tracking-[-0.03em]">
                AvESLuTion{' '}
                <span className={isScrolled ? 'text-[#1D4ED8]' : 'text-blue-400'}>Voice</span>
              </span>
              <span
                className={`font-mono text-[11px] font-medium tracking-normal ${
                  isScrolled ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                {APP_VERSION}
              </span>
            </span>
          </a>

          <nav
            aria-label="Primary sections"
            className={`hidden md:flex items-center gap-7 text-sm font-medium ${
              isScrolled ? 'text-slate-700' : 'text-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => scrollToSection('listen')}
              className={`whitespace-nowrap transition-colors lp-ease ${
                isScrolled ? 'hover:text-[#0B1221]' : 'hover:text-white'
              }`}
            >
              Listen
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className={`whitespace-nowrap transition-colors lp-ease ${
                isScrolled ? 'hover:text-[#0B1221]' : 'hover:text-white'
              }`}
            >
              Capabilities
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('install')}
              className={`whitespace-nowrap transition-colors lp-ease ${
                isScrolled ? 'hover:text-[#0B1221]' : 'hover:text-white'
              }`}
            >
              Install
            </button>
            <a
              href={ECO_HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`whitespace-nowrap inline-flex items-center gap-1 transition-colors lp-ease ${
                isScrolled ? 'hover:text-[#1D4ED8]' : 'hover:text-blue-300'
              }`}
            >
              <span>Eco Hub</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`whitespace-nowrap transition-colors lp-ease ${
                isScrolled ? 'hover:text-[#0B1221]' : 'hover:text-white'
              }`}
            >
              GitHub
            </a>
          </nav>

          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'studio' })}
              className={`text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors lp-ease ${
                isScrolled
                  ? 'text-[#1D4ED8] hover:text-[#1E40AF]'
                  : 'text-white hover:text-blue-300'
              }`}
            >
              <span>{isStaticWebMode ? 'Try web demo' : 'Open Studio'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Full-Bleed Marine Ink Studio Hero Takeover */}
        <section className="relative min-h-[min(100dvh,860px)] bg-[#080D18] text-white flex flex-col justify-between overflow-hidden pt-20">
          <img
            src={resolvePublicAssetUrl('/product-banner.png')}
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            decoding="sync"
            className="absolute inset-0 w-full h-full object-cover object-[76%_center] sm:object-right opacity-95 pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#080D18] via-[#080D18]/78 to-transparent pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#080D18] via-[#080D18]/35 to-[#080D18]/50 sm:hidden pointer-events-none"
          />

          {/* Hero Primary Clearing */}
          <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-10 my-auto py-14 sm:py-20">
            <h1 className="font-bold tracking-[-0.04em] leading-[0.96] text-[clamp(2.85rem,6.6vw,5.5rem)] max-w-[13ch] text-white">
              Studio voices, mastered locally.
            </h1>

            <p className="text-base text-slate-200 max-w-[48ch] leading-relaxed mt-6">
              Bilingual English and Mandarin narration with neural voices, expression pacing, and
              broadcast mastering. Download the portable Windows or macOS app with 1-click local
              neural engine setup.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">
              {isStaticWebMode ? (
                <>
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-blue-600 hover:bg-blue-500 text-white text-base font-semibold px-7 py-3.5 rounded-full inline-flex items-center gap-2.5 transition-colors lp-ease"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download for Windows &amp; macOS</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'studio' })}
                    className="text-sm font-medium text-slate-200 hover:text-white underline underline-offset-4 decoration-white/40 hover:decoration-white transition-colors lp-ease"
                  >
                    Try the sample web demo
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'studio' })}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-base font-semibold px-7 py-3.5 rounded-full inline-flex items-center gap-2.5 transition-colors lp-ease"
                  >
                    <span>Open Studio</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-slate-200 hover:text-white underline underline-offset-4 decoration-white/40 hover:decoration-white inline-flex items-center gap-1.5 transition-colors lp-ease"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download portable Windows &amp; macOS</span>
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Integrated Horizon Notice */}
          <div
            role="note"
            aria-label={isStaticWebMode ? 'Web demo fallback notice' : 'Studio server status'}
            className="relative z-10 border-t border-white/15 bg-[#080D18]/82 backdrop-blur-md"
          >
            <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-200">
              {isStaticWebMode ? (
                <div className="flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-300 shrink-0 mt-1"
                    aria-hidden="true"
                  />
                  <p>
                    <strong className="font-semibold text-white">Web demo only:</strong> This hosted
                    preview falls back to pre-recorded sample files and browser speech. Voices here
                    are not the installed neural engine; download and install the desktop app to use
                    AvESLuTion Voice as intended.
                  </p>
                </div>
              ) : (
                <p className="leading-relaxed">
                  <strong className="font-semibold text-white">Studio Ready:</strong> All 48
                  bilingual offline studio clips, 30-tag Auto-tag, Broadcast Mastering DSP, and
                  {hasApiKey
                    ? ' Gemini Cloud neural voices are active right now.'
                    : ' local exports are ready — add a Gemini API key in Settings for cloud voices.'}
                </p>
              )}

              <button
                type="button"
                onClick={() => scrollToSection('listen')}
                className="text-sm font-semibold text-blue-300 hover:text-white whitespace-nowrap inline-flex items-center gap-1.5 self-start sm:self-center transition-colors lp-ease"
              >
                <span>Listen to samples</span>
                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Section 2: Full-Width Tactile Sample Listening Stage */}
        <section
          id="listen"
          className="scroll-mt-20 bg-white border-b border-slate-900/10 py-20 sm:py-28"
        >
          <motion.div
            {...revealMotion}
            className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 space-y-10"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7">
                <h2 className="text-[clamp(1.75rem,3vw,2.625rem)] font-bold tracking-[-0.03em] leading-[1.1] text-[#0B1221]">
                  Hear the bilingual sample cast
                </h2>
              </div>
              <div className="lg:col-span-5">
                <p className="text-base text-slate-600 max-w-[58ch] leading-relaxed">
                  Audition 48 pre-recorded studio files across four voices and six delivery styles.
                  Custom offline text in this web demo falls back to sample audio or browser speech
                  until you install locally.
                </p>
              </div>
            </div>

            {/* Seamless Full-Width Listening Console */}
            <div className="border-y border-slate-900/15 py-8 space-y-8">
              {/* Top Non-Button Control Bar */}
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-900/10 pb-6">
                {/* Underline Tab Strip for Narrators */}
                <div
                  role="tablist"
                  aria-label="Sample narrator"
                  className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-8 gap-y-4"
                >
                  {DECK_VOICES.map(({ id, character }) => {
                    const profile = VOICE_PROFILES.find((v) => v.id === id);
                    const selected = deckVoice === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setDeckVoice(id)}
                        className={`text-left pb-2 border-b-2 transition-colors lp-ease ${
                          selected
                            ? 'border-[#1D4ED8] text-[#0B1221]'
                            : 'border-transparent text-slate-500 hover:text-[#0B1221]'
                        }`}
                      >
                        <span className="block text-base font-semibold">
                          {profile?.name ?? id}
                        </span>
                        <span className="block text-sm text-slate-500">{character}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Connected Segmented Language Toggle + Native Style Select */}
                <div className="flex flex-wrap items-center gap-4">
                  <div
                    role="radiogroup"
                    aria-label="Sample language"
                    className="inline-flex rounded-full bg-[#F4F6F9] p-1 border border-slate-900/10"
                  >
                    {(['en', 'zh'] as const).map((lang) => {
                      const active = deckLanguage === lang;
                      return (
                        <button
                          key={lang}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setDeckLanguage(lang)}
                          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors lp-ease ${
                            active
                              ? 'bg-[#0B1221] text-white'
                              : 'text-slate-600 hover:text-[#0B1221]'
                          }`}
                        >
                          {lang === 'en' ? 'English' : '中文'}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label htmlFor="landing-style-select" className="sr-only">
                      Delivery style
                    </label>
                    <select
                      id="landing-style-select"
                      value={deckStyle}
                      onChange={(e) => setDeckStyle(e.target.value as NarratorStyleId)}
                      className="bg-[#F4F6F9] border border-slate-900/15 rounded-full px-4 py-2 text-sm font-medium text-[#0B1221] focus:border-[#1D4ED8] transition-colors lp-ease cursor-pointer"
                    >
                      {NARRATOR_STYLES.map((style) => (
                        <option key={style.id} value={style.id}>
                          {deckLanguage === 'zh' ? style.zhLabel : style.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Interactive Seekable Waveform & Transcript */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center gap-4 sm:gap-5">
                    <button
                      type="button"
                      onClick={() => void handleToggleDeckPlay()}
                      aria-label={isPlaying ? 'Pause studio sample' : 'Play studio sample'}
                      className="w-14 h-14 rounded-full bg-[#0B1221] hover:bg-[#1D4ED8] text-white flex items-center justify-center shrink-0 transition-colors lp-ease"
                    >
                      {isLoadingClip ? (
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      ) : isPlaying ? (
                        <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-semibold text-[#0B1221] truncate">
                          {activeClip.title}
                        </span>
                        <span className="lp-tabular text-sm text-slate-600 shrink-0">
                          {formatTimeSec(currentTime)} / {formatTimeSec(duration)}
                        </span>
                      </div>

                      <div
                        role="slider"
                        tabIndex={0}
                        aria-label="Sample playback progress"
                        aria-valuemin={0}
                        aria-valuemax={Math.round(duration || 100)}
                        aria-valuenow={Math.round(currentTime)}
                        onClick={handleSeekWaveform}
                        onKeyDown={(e) => {
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault();
                            void handleToggleDeckPlay();
                            return;
                          }
                          const audio = audioRef.current;
                          if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
                            return;
                          }
                          if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            audio.currentTime = Math.min(audio.duration, audio.currentTime + 2);
                            setCurrentTime(audio.currentTime);
                          } else if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            audio.currentTime = Math.max(0, audio.currentTime - 2);
                            setCurrentTime(audio.currentTime);
                          } else if (e.key === 'Home') {
                            e.preventDefault();
                            audio.currentTime = 0;
                            setCurrentTime(0);
                          } else if (e.key === 'End') {
                            e.preventDefault();
                            audio.currentTime = audio.duration;
                            setCurrentTime(audio.duration);
                          }
                        }}
                        className="flex items-center gap-[3px] h-11 cursor-pointer select-none"
                      >
                        {WAVE_BARS.map((peak, idx) => {
                          const barPct = (idx + 1) / WAVE_BARS.length;
                          const active = progressRatio >= barPct || (isPlaying && idx === 0);
                          return (
                            <span
                              key={idx}
                              className={`flex-1 rounded-full transition-colors lp-ease ${
                                active ? 'bg-[#1D4ED8]' : 'bg-slate-300'
                              }`}
                              style={{ height: `${Math.round(peak * 100)}%` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-500">
                    {activeVoiceProfile.pitchSignature} · 24 kHz broadcast WAV · Pre-recorded demo
                    sample
                  </p>

                  {audioError && (
                    <p role="alert" className="text-sm text-amber-800">
                      {audioError}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-slate-900/10 lg:pl-8">
                  <p className="text-base text-[#0B1221] leading-relaxed">“{activeClip.text}”</p>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchStudio({
                        tab: 'studio',
                        voiceName: deckVoice,
                        language: deckLanguage,
                        styleId: deckStyle,
                        loadSampleText: true,
                      })
                    }
                    className="text-sm font-semibold text-[#1D4ED8] hover:text-[#1E40AF] inline-flex items-center gap-1.5 transition-colors lp-ease"
                  >
                    <span>Open this sample in the web demo</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Section 3: Asymmetric Editorial Capabilities Showcase */}
        <section
          id="capabilities"
          className="scroll-mt-20 bg-[#F4F6F9] border-b border-slate-900/10 py-20 sm:py-28 cv-auto-section"
        >
          <motion.div
            {...revealMotion}
            className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start"
          >
            <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-6">
              <h2 className="text-[clamp(1.75rem,3vw,2.625rem)] font-bold tracking-[-0.03em] leading-[1.1] text-[#0B1221]">
                Built for spoken storytelling
              </h2>
              <p className="text-base text-slate-600 leading-relaxed max-w-[48ch]">
                Every tool runs directly on your machine or browser without subscriptions or cloud
                lock-in, keeping scripts, recordings, and cloned profiles completely private.
              </p>
              <img
                src={resolvePublicAssetUrl('/studio-console-detail.png')}
                alt="Minimalist matte-black mastering console with aluminum channel faders and cobalt acoustic light"
                loading="lazy"
                decoding="async"
                className="w-full aspect-[4/3] object-cover rounded-2xl border border-slate-900/10"
              />
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-900/10 border-y border-slate-900/10">
              {CAPABILITIES.map((item) => (
                <div
                  key={item.title}
                  className="py-7 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
                >
                  <h3 className="sm:col-span-5 text-base font-semibold text-[#0B1221]">
                    {item.title}
                  </h3>
                  <p className="sm:col-span-7 text-base text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>
        </section>

        {/* Section 4: Architectural Comparison Matrix */}
        <section id="install" className="scroll-mt-20 bg-white py-20 sm:py-28 cv-auto-section">
          <motion.div
            {...revealMotion}
            className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 space-y-12"
          >
            <div className="max-w-2xl space-y-4">
              <h2 className="text-[clamp(1.75rem,3vw,2.625rem)] font-bold tracking-[-0.03em] leading-[1.1] text-[#0B1221]">
                Online preview versus installed studio
              </h2>
              <p className="text-base text-slate-600 max-w-[60ch] leading-relaxed">
                Try the interface on GitHub Pages first, then install locally to run the real
                offline neural voice engine. You can also bring your own Gemini API key in Settings
                for cloud voices.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-900/15">
                    <th className="py-4 pr-6 text-sm font-semibold text-slate-500">Capability</th>
                    <th className="py-4 px-6 text-sm font-semibold text-[#1D4ED8] bg-[#F8FAFC]">
                      Desktop app (Recommended)
                    </th>
                    <th className="py-4 px-6 text-sm font-semibold text-[#0B1221]">
                      GitHub Pages web demo
                    </th>
                    <th className="py-4 pl-6 text-sm font-semibold text-[#0B1221]">
                      {hasApiKey ? 'Cloud key (Active)' : 'Optional cloud key (BYOK)'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/10 text-base">
                  <tr>
                    <td className="py-5 pr-6 font-semibold text-[#0B1221] align-top">
                      Voice engine
                    </td>
                    <td className="py-5 px-6 text-[#0B1221] bg-[#F8FAFC] align-top">
                      Local F5-TTS neural engine on GPU or CPU
                    </td>
                    <td className="py-5 px-6 text-slate-600 align-top">
                      Pre-recorded sample files and basic browser speech fallback
                    </td>
                    <td className="py-5 pl-6 text-slate-600 align-top">
                      Direct browser calls to Google Gemini cloud voices
                    </td>
                  </tr>
                  <tr>
                    <td className="py-5 pr-6 font-semibold text-[#0B1221] align-top">
                      Custom scripts
                    </td>
                    <td className="py-5 px-6 text-[#0B1221] bg-[#F8FAFC] align-top">
                      Unlimited brand-new English and Mandarin speech offline
                    </td>
                    <td className="py-5 px-6 text-slate-600 align-top">
                      Falls back to sample clips or browser speech (not the real engine)
                    </td>
                    <td className="py-5 pl-6 text-slate-600 align-top">
                      Unlimited cloud speech using your personal Gemini API key
                    </td>
                  </tr>
                  <tr>
                    <td className="py-5 pr-6 font-semibold text-[#0B1221] align-top">
                      Mastering and exports
                    </td>
                    <td className="py-5 px-6 text-[#0B1221] bg-[#F8FAFC] align-top">
                      Full vocal DSP, speed, pitch, MP3, WAV, and SRT
                    </td>
                    <td className="py-5 px-6 text-slate-600 align-top">
                      Full vocal DSP, speed, pitch, MP3, WAV, and SRT
                    </td>
                    <td className="py-5 pl-6 text-slate-600 align-top">
                      Full vocal DSP, speed, pitch, MP3, WAV, and SRT
                    </td>
                  </tr>
                  <tr>
                    <td className="py-5 pr-6 font-semibold text-[#0B1221] align-top">
                      Privacy and setup
                    </td>
                    <td className="py-5 px-6 text-[#0B1221] bg-[#F8FAFC] align-top">
                      Portable Windows &amp; macOS ZIP with 1-click PyTorch &amp; F5-TTS installer
                    </td>
                    <td className="py-5 px-6 text-slate-600 align-top">
                      Opens immediately in browser with zero install
                    </td>
                    <td className="py-5 pl-6 text-slate-600 align-top">
                      API key stays strictly in your browser localStorage
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="pt-6 border-t border-slate-900/10 flex flex-wrap items-center justify-between gap-6">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-base font-semibold px-6 py-3 rounded-full inline-flex items-center gap-2 transition-colors lp-ease"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download Windows &amp; macOS release</span>
              </a>

              <div className="flex flex-wrap items-center gap-x-7 gap-y-2 text-sm font-medium text-slate-700">
                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'studio' })}
                  className="hover:text-[#1D4ED8] transition-colors lp-ease"
                >
                  Open web demo
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'voices' })}
                  className="hover:text-[#1D4ED8] transition-colors lp-ease"
                >
                  Browse all 14 voices
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'settings' })}
                  className="hover:text-[#1D4ED8] transition-colors lp-ease"
                >
                  Configure Gemini key in Settings
                </button>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Section 5: Full-Bleed Marine Ink Closing Stage */}
        <section className="bg-[#080D18] text-white relative overflow-hidden py-20 sm:py-28">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.22),_transparent_58%)]"
          />

          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8 space-y-5">
              <h2 className="text-[clamp(2rem,4.2vw,3.5rem)] font-bold tracking-[-0.035em] leading-[1.04] text-white max-w-[16ch]">
                Ready for the real voice studio?
              </h2>
              <p className="text-base text-slate-300 max-w-[52ch] leading-relaxed">
                Download the portable Windows or macOS release and run the bundled 1-click installer
                to synthesize unlimited English and Mandarin scripts with the local neural engine.
                {isStaticWebMode
                  ? ' This browser session runs in static web demo mode.'
                  : ''}
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col items-start lg:items-end gap-5">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-blue-600 hover:bg-blue-500 text-white text-base font-semibold px-7 py-3.5 rounded-full inline-flex items-center gap-2.5 transition-colors lp-ease"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download Windows &amp; macOS</span>
              </a>

              <div className="flex flex-wrap items-center lg:justify-end gap-x-6 gap-y-2 text-sm text-slate-300">
                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'studio' })}
                  className="hover:text-white transition-colors lp-ease"
                >
                  Open web demo
                </button>
                <a
                  href={ECO_HUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white inline-flex items-center gap-1 transition-colors lp-ease"
                >
                  <span>Explore AvESLuTion Eco Hub</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                </a>
                {projectCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'projects' })}
                    className="lp-tabular hover:text-white transition-colors lp-ease"
                  >
                    Saved clips ({projectCount})
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Minimalist Footer */}
      <footer className="bg-[#060A13] border-t border-white/10 text-slate-400 py-8">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-white">AvESLuTion Voice</span>
            <span className="font-mono text-xs text-slate-400">{APP_VERSION}</span>
            <span aria-hidden="true">·</span>
            <span>MIT License</span>
            <span aria-hidden="true">·</span>
            <span>Bilingual English and Mandarin Studio</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'studio' })}
              className="hover:text-white transition-colors lp-ease"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'voices' })}
              className="hover:text-white transition-colors lp-ease"
            >
              Voices
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'settings' })}
              className="hover:text-white transition-colors lp-ease"
            >
              Settings
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors lp-ease"
            >
              GitHub
            </a>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors lp-ease"
            >
              Releases
            </a>
            <a
              href={ECO_HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-200 hover:text-blue-300 inline-flex items-center gap-1 transition-colors lp-ease"
            >
              <span>AvESLuTion Eco Hub</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
