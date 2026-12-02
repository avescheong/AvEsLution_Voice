import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  AudioLines,
  Check,
  Download,
  ExternalLink,
  FolderKanban,
  Github,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  NARRATOR_STYLES,
  VOICE_PROFILES,
  type AppTab,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceName,
} from '../types/audio';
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
  badge: string;
}> = [
  { id: 'OfflineQuentin', badge: 'Warm Baritone' },
  { id: 'OfflineFemale', badge: 'Silky Midrange' },
  { id: 'OfflineMale', badge: 'Bright & Lively' },
  { id: 'ElderMan', badge: 'Aged Baritone' },
];

const WAVE_BARS = [
  0.34, 0.52, 0.78, 0.92, 0.65, 0.48, 0.84, 0.96, 0.72, 0.56, 0.88, 0.94, 0.62, 0.42, 0.75, 0.9,
  0.58, 0.38, 0.68, 0.86, 0.52, 0.76, 0.91, 0.64, 0.44, 0.7, 0.83, 0.49, 0.36, 0.6, 0.79, 0.45,
];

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

  const [deckLanguage, setDeckLanguage] = useState<LanguageCode>('en');
  const [deckVoice, setDeckVoice] = useState<OfflineBundledVoiceId>('OfflineQuentin');
  const [deckStyle, setDeckStyle] = useState<NarratorStyleId>('documentary');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingClip, setIsLoadingClip] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);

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

  // Reset active playback whenever user switches voice, language, or style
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
        setAudioError('Browser blocked playback. Click Play again to audition.');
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

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const fadeUp = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.45, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {/* Sticky Navigation Header */}
      <header className="sticky top-0 z-40 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
            }}
            className="flex items-center gap-2.5 shrink-0"
            aria-label="AvESLuTion Voice Home"
          >
            <svg viewBox="0 0 28 28" fill="none" className="w-7 h-7 shrink-0" aria-hidden="true">
              <rect width="28" height="28" rx="7" className="fill-slate-900" />
              <path
                d="M7 19.5L13.4 7.5C13.7 6.95 14.48 6.98 14.74 7.55L18.1 14.9C16.2 14.15 13.7 14.35 11.4 15.8L9.5 19.5H7Z"
                className="fill-white"
              />
              <path
                d="M12.9 18.6C14.7 16.9 17.5 16.4 21 17.6L19.4 20.5C17.1 19.6 15.0 19.6 12.9 20.5V18.6Z"
                className="fill-blue-400"
              />
            </svg>
            <span className="flex items-baseline gap-2">
              <span className="text-[17px] font-bold tracking-tight text-slate-900">
                AvESLuTion
              </span>
              <span aria-hidden="true" className="h-3.5 w-px bg-slate-200 self-center" />
              <span className="text-xs font-semibold text-blue-700 tracking-tight">Voice</span>
            </span>
          </a>

          <nav
            aria-label="Landing page sections"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => scrollToSection('live-voices')}
              className="hover:text-slate-900 transition-colors"
            >
              Live Voices
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-slate-900 transition-colors"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hover:text-slate-900 transition-colors"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'voices' })}
              className="hover:text-slate-900 transition-colors"
            >
              Voice Cast (14)
            </button>
            <a
              href="https://avescheong.github.io/GitHub_Aves_Cheong/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-700 text-slate-700 inline-flex items-center gap-1 transition-colors"
            >
              <span>Eco Hub</span>
              <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="https://github.com/avescheong/AvEsLution_Voice"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 items-center gap-1.5 transition-colors"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </a>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'studio' })}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
            >
              <span>Try Web Demo</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Above-the-Fold Demo Notice Banner */}
      <div
        role="note"
        aria-label="Web demo limitations notice"
        className="bg-amber-50 border-b border-amber-200/90 text-amber-950"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed">
            <AlertTriangle
              className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              <strong className="font-semibold">
                Interactive Web Demo Only — Download &amp; Install Required for Full Product.
              </strong>{' '}
              This hosted GitHub Pages preview falls back to pre-recorded sample files and basic
              browser speech. Voice output here is <strong>not</strong> the same as the real
              installed neural engine and cannot be used as intended without downloading and
              installing the app locally (or adding your own Gemini API key in Settings for cloud
              voices).
            </p>
          </div>
          <a
            href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download &amp; Install (.exe)</span>
          </a>
        </div>
      </div>

      <main className="flex-1">
        {/* Editorial Flagship Product Banner Showcase */}
        <section className="bg-white border-b border-slate-200/80 py-6 sm:py-9 lg:py-11">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <motion.div
              {...fadeUp(0)}
              className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-slate-950 border border-slate-800/90 shadow-2xl min-h-[390px] sm:min-h-[440px] lg:min-h-[480px] flex flex-col justify-between"
            >
              {/* Bespoke Studio Artwork Backdrop */}
              <img
                src={resolvePublicAssetUrl('/product-banner.png')}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover object-[72%_center] sm:object-right opacity-90 select-none pointer-events-none"
              />
              {/* Directional Contrast Scrims */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/82 to-slate-950/25 pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-slate-950/45 sm:hidden pointer-events-none"
              />

              {/* Foreground Hero Content */}
              <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl space-y-5 my-auto">
                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full bg-amber-400/10 backdrop-blur-md border border-amber-300/30 text-[11px] font-semibold text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>
                    Interactive Web Demo · Download &amp; Install for Real Neural Voices · MIT
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-white leading-[1.1]">
                  Broadcast-grade bilingual voiceovers,{' '}
                  <span className="text-blue-400">crafted with studio precision.</span>
                </h1>

                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                  Explore the <strong className="text-white">AvESLuTion Voice</strong> studio
                  directly in your browser. Because GitHub Pages has no neural GPU server, this web
                  demo falls back to{' '}
                  <strong className="text-white">48 pre-recorded sample WAVs</strong> and browser
                  speech—voice output here is not the real neural engine.{' '}
                  <strong className="text-white">Download &amp; install</strong> the desktop app to
                  use the full product as intended.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-950/50 transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download &amp; Install Full App (.exe)</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'studio' })}
                    className="min-h-[46px] px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 backdrop-blur-md border border-white/20 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <span>Try Interactive Web Demo</span>
                    <ArrowRight className="w-4 h-4 text-blue-300" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => scrollToSection('live-voices')}
                    className="min-h-[46px] px-3.5 py-3 rounded-xl text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                    <span>Listen to Sample Clips</span>
                  </button>
                </div>
              </div>

              {/* Frosted Bottom Studio Spec Telemetry Strip */}
              <dl className="relative z-10 border-t border-white/10 bg-slate-950/70 backdrop-blur-md px-6 sm:px-10 lg:px-12 py-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <dt className="text-[11px] font-medium text-slate-400">Built-In Cast</dt>
                  <dd className="text-sm sm:text-base font-bold text-white font-mono tabular-nums mt-0.5">
                    14 Voices
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-slate-400">Demo Sample WAVs</dt>
                  <dd className="text-sm sm:text-base font-bold text-white font-mono tabular-nums mt-0.5">
                    48 Clips
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-slate-400">Expressive Cues</dt>
                  <dd className="text-sm sm:text-base font-bold text-white font-mono tabular-nums mt-0.5">
                    30 Tags
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-slate-400">Client Exports</dt>
                  <dd className="text-sm sm:text-base font-bold text-white font-mono tabular-nums mt-0.5">
                    MP3 · WAV · SRT
                  </dd>
                </div>
              </dl>
            </motion.div>
          </div>
        </section>

        {/* Pre-Recorded Sample Audition Section */}
        <section
          id="live-voices"
          className="scroll-mt-20 py-14 sm:py-16 bg-[#F7F8FA] border-b border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left Editorial Framing */}
              <div className="lg:col-span-5 space-y-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                  Pre-Recorded Studio Samples
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Audition the bilingual cast before you install
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Listen to 48 broadcast-mastered <code className="font-mono text-xs">-16 LUFS</code>{' '}
                  reference clips across <strong>Quentin</strong>, <strong>Clara</strong>,{' '}
                  <strong>Miles</strong>, and <strong>Arthur</strong> in both English and Mandarin
                  Chinese across all 6 narrator styles.
                </p>

                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    In the web demo, typing custom offline scripts falls back to sample audio or
                    browser speech. Install the desktop app locally for unlimited custom neural
                    synthesis.
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'voices' })}
                    className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <AudioLines className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                    <span>Browse All 14 Voices</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ tab: 'settings' })}
                    className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Optional Cloud Key (BYOK)</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Interactive Sample Deck */}
              <motion.div {...fadeUp(0.08)} className="lg:col-span-7">
                <div className="bg-slate-950 text-white rounded-2xl border border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5">
                  {/* Deck Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/90">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                      <div>
                        <div className="text-xs font-semibold text-white">
                          Pre-Recorded Sample Deck (Demo Fallback Audio)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Static sample WAV previews · Download &amp; install the app for real custom
                          neural voices
                        </div>
                      </div>
                    </div>

                    {/* Language Switcher */}
                    <div
                      role="group"
                      aria-label="Preview language"
                      className="inline-flex rounded-lg bg-slate-900 p-1 border border-slate-800"
                    >
                      {(['en', 'zh'] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setDeckLanguage(lang)}
                          className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                            deckLanguage === lang
                              ? 'bg-blue-700 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {lang === 'en' ? 'English' : '中文'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Voice Cast Selector */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      1. Select Studio Narrator
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {DECK_VOICES.map(({ id, badge }) => {
                        const profile = VOICE_PROFILES.find((v) => v.id === id);
                        const selected = deckVoice === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setDeckVoice(id)}
                            className={`px-3 py-2.5 rounded-xl border text-left transition-colors ${
                              selected
                                ? 'bg-blue-700/20 border-blue-400 text-white'
                                : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">
                              {profile?.name ?? id}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {badge}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Narrator Style Selector */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      2. Narrator Delivery Style
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {NARRATOR_STYLES.map((style) => {
                        const selected = deckStyle === style.id;
                        return (
                          <button
                            key={style.id}
                            type="button"
                            onClick={() => setDeckStyle(style.id)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                              selected
                                ? 'bg-white text-slate-950 border-white font-semibold'
                                : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            {deckLanguage === 'zh' ? style.zhLabel : style.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Playable Waveform Player & Transcript */}
                  <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3.5">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleDeckPlay()}
                        aria-label={isPlaying ? 'Pause studio sample' : 'Play studio sample'}
                        className="w-11 h-11 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 transition-colors shadow-md"
                      >
                        {isLoadingClip ? (
                          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                        ) : isPlaying ? (
                          <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white truncate">
                            {activeVoiceProfile.name} ·{' '}
                            <span className="text-slate-400 font-normal">{activeClip.title}</span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                            {formatTimeSec(currentTime)} / {formatTimeSec(duration)}
                          </span>
                        </div>

                        {/* Interactive Visual Waveform Bars */}
                        <div
                          aria-hidden="true"
                          className="flex items-center gap-[3px] h-8 select-none"
                        >
                          {WAVE_BARS.map((peak, idx) => {
                            const barPct = (idx + 1) / WAVE_BARS.length;
                            const active = progressRatio >= barPct || (isPlaying && idx === 0);
                            return (
                              <span
                                key={idx}
                                className={`flex-1 rounded-full transition-colors ${
                                  active ? 'bg-blue-400' : 'bg-slate-700'
                                }`}
                                style={{ height: `${Math.round(peak * 100)}%` }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 border border-slate-800/80 rounded-lg px-3.5 py-2.5">
                      “{activeClip.text}”
                    </p>

                    {audioError && (
                      <p role="alert" className="text-xs text-amber-300">
                        {audioError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-400 font-mono">
                        {activeVoiceProfile.pitchSignature} · 24 kHz WAV
                      </span>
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
                        className="text-xs font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <span>Open Sample in Web Demo</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Bento Feature Showcase */}
        <section id="features" className="scroll-mt-20 py-14 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Complete Audio Production Suite
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Everything you need from script to mastered MP3
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Designed for educators, podcasters, documentary creators, and bilingual storytellers
                working in English and Mandarin Chinese.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Card 1: Bilingual Voices */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <AudioLines className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  14 Bilingual Voices + Instant Cast
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Covers Adult, Senior, Teen, and Child personas across English &amp; 中文, plus 4
                  bundled offline studio voices (<strong>Quentin</strong>, <strong>Clara</strong>,{' '}
                  <strong>Miles</strong>, <strong>Arthur</strong>) ready with 48 mastered WAVs.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['Documentary', 'Storyteller', 'News', 'Calm'].map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {/* Card 2: 30 Human Performance Tags */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Wand2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  30 Human Performance Auto-Tags
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Insert director cues automatically—both offline and via Gemini AI—to add real
                  pauses, breath shifts, and emotional pacing without cluttering SRT captions.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px]">
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80">
                    [thoughtful]
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80">
                    [chuckles]
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                    [dramatic pause]
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80">
                    [whisper]
                  </span>
                </div>
              </div>

              {/* Card 3: Broadcast Mastering & DSP */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Broadcast Mastering &amp; WSOLA DSP
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Real-time biquad EQ, de-harshing, vocal compression, and `-1.0 dBFS` peak
                  limiting, plus non-destructive speed (`0.50x–2.00x`) and pitch (`±6 st`) baked into
                  MP3, WAV, and SRT exports.
                </p>
                <div className="text-[11px] font-mono text-slate-500 pt-1">
                  Natural Studio · Podcast Warmth · Broadcast Crisp
                </div>
              </div>

              {/* Card 4: Instant Voice Cloner Lab */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <Mic className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">Instant Voice Cloner Lab</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Upload any clip or record from your microphone to extract real fundamental pitch (
                  <code className="font-mono">F0 Hz</code>), spectral warmth, and vocal DNA right in
                  your browser.
                </p>
                <div className="text-[11px] font-medium text-indigo-700 pt-1">
                  Includes 1-click Quentin EN &amp; 中文 reference stems
                </div>
              </div>

              {/* Card 5: Multi-Voice Dialogue & Stitcher */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
                  <Layers className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Multi-Voice Dialogue &amp; Episode Stitcher
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Compose multi-speaker podcasts using <code className="font-mono">[Name]: Line</code>{' '}
                  scripts or stitch saved clips offline with customizable gaps, `10 ms` cross-fades,
                  and speaker-tagged SRT subtitles.
                </p>
                <div className="text-[11px] font-mono text-slate-500 pt-1">
                  24 kHz Resampling · -1.0 dBFS Normalization
                </div>
              </div>

              {/* Card 6: Privacy & Zero-Install Persistence */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3.5 hover:border-slate-300 transition-colors">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Private Browser Storage &amp; Branding
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  All projects, waveform peaks, and cloned voices live locally in your browser&apos;s
                  IndexedDB. Customize accent themes, fonts, and download SVG/PNG brand lockups.
                </p>
                <div className="text-[11px] font-medium text-slate-500 pt-1">
                  Zero account required · No server tracking
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Online Demo vs Full Installed Product */}
        <section
          id="how-it-works"
          className="scroll-mt-20 py-14 sm:py-20 bg-white border-y border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Online Demo vs. Full Installed Product
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Preview the workflow online, then download &amp; install for real synthesis
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                This GitHub Pages site is a static demo only. Its fallback sample files and browser
                speech are not the same as the installed neural voice engine—download the app to
                use AvESLuTion Voice as intended.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Tier 1: Portable Windows .exe + Local F5-TTS (Recommended Full Product) */}
              <div className="rounded-2xl border-2 border-blue-700 bg-white p-6 flex flex-col justify-between space-y-5 shadow-sm">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold">
                      Recommended · Full Product
                    </span>
                    <span className="font-mono text-xs font-bold text-blue-700">Download &amp; Install</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Desktop App (.exe) + Local Neural Engine
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Download and install locally to unlock the real offline neural voice engine and
                    use every feature as intended.
                  </p>
                  <ul className="space-y-2 text-xs text-slate-700 pt-1">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Portable AvESLuTion_Voice.exe or full Bun/Node source setup</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Real CUDA/CPU F5-TTS neural synthesis for unlimited custom scripts</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Full server .env support + automated SHA-256 GitHub Releases</span>
                    </li>
                  </ul>
                </div>

                <a
                  href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download &amp; Install from Releases</span>
                  <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                </a>
              </div>

              {/* Tier 2: GitHub Pages Web Demo (Fallback Samples Only) */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
                      GitHub Pages Web Demo
                    </span>
                    <span className="font-mono text-xs font-bold text-amber-900">Samples Only</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Fallback Preview (Not Full Product)
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Demo preview only—cannot be used as the full offline product. Voices fall back
                    to pre-recorded sample files or basic browser speech.
                  </p>
                  <ul className="space-y-2 text-xs text-slate-700 pt-1">
                    <li className="flex items-start gap-2">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Custom offline scripts fall back to browser speech/demo audio</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Preview the 48 pre-recorded WAVs, UI, Mastering DSP &amp; Stitcher</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Explore 30-tag offline Auto-Tag &amp; Voice DNA analyzer locally</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'studio' })}
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Try Web Demo</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Tier 3: Cloud Neural Mode (BYOK) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-slate-200 text-slate-800 text-[11px] font-semibold">
                      Optional Cloud (BYOK)
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {hasApiKey ? 'Key Active' : 'Own Gemini Key'}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Connect Your Own Gemini API Key
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Optionally paste your own Google AI Studio key in Settings to test cloud neural
                    voices directly from the web demo.
                  </p>
                  <ul className="space-y-2 text-xs text-slate-700 pt-1">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>14 cloud voices + custom cloned Voice DNA personas</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>AI Director Auto-Tag &amp; 1-click EN ↔ ZH script translation</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>Local offline F5-TTS engine still requires downloading the app</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchStudio({ tab: 'settings' })}
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{hasApiKey ? 'Manage Gemini Key' : 'Add Gemini Key in Settings'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-slate-950 border border-slate-800/90 text-white p-7 sm:p-10 lg:p-12 shadow-2xl">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.22),_transparent_60%)]"
              />

              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                <div className="lg:col-span-7 space-y-3.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-300/25 text-[11px] font-mono text-amber-200">
                      <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                      <span>
                        {isStaticWebMode
                          ? 'Web Demo Mode · Install Required for Full Engine'
                          : 'Studio Workspace Ready'}
                      </span>
                    </span>
                    {projectCount > 0 && (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-slate-300">
                        {projectCount} Local Clips Saved
                      </span>
                    )}
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                    Ready for the real voice studio? Download &amp; install locally.
                  </h2>

                  <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                    Try the interactive web demo first, then install the Windows app or clone the
                    repository to run the full neural voice engine as intended.
                  </p>
                </div>

                <div className="lg:col-span-5 flex flex-col gap-3 w-full">
                  <a
                    href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-blue-950/50 transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download Full App (.exe)</span>
                  </a>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onLaunchStudio({ tab: 'studio' })}
                      className="min-h-[42px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <span>Open Web Demo</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <a
                      href="https://avescheong.github.io/GitHub_Aves_Cheong/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <span>Explore Eco Hub</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                    </a>
                  </div>

                  {projectCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onLaunchStudio({ tab: 'projects' })}
                      className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <FolderKanban className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>My Saved Local Projects ({projectCount})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/90 bg-white py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">AvESLuTion Voice</span>
            <span aria-hidden="true">·</span>
            <span>MIT License</span>
            <span aria-hidden="true">·</span>
            <span>Bilingual EN / 中文 Audio Studio</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'studio' })}
              className="hover:text-slate-900 transition-colors"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'voices' })}
              className="hover:text-slate-900 transition-colors"
            >
              Voices
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio({ tab: 'settings' })}
              className="hover:text-slate-900 transition-colors"
            >
              Settings
            </button>
            <a
              href="https://github.com/avescheong/AvEsLution_Voice"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 transition-colors"
            >
              GitHub Repo
            </a>
            <a
              href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 transition-colors"
            >
              Releases
            </a>
            <a
              href="https://avescheong.github.io/GitHub_Aves_Cheong/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-700 font-medium text-slate-700 inline-flex items-center gap-1 transition-colors"
            >
              <span>Eco Hub · More Products</span>
              <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
