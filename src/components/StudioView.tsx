import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  FileUp,
  KeyRound,
  Languages,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import {
  NARRATOR_STYLES,
  SAMPLE_SCRIPTS,
  SUPPORTED_LANGUAGES,
  VOICE_AGE_FILTERS,
  VOICE_PROFILES,
  type ExportFormat,
  type LanguageCode,
  type NarratorStyleId,
  type ProjectWithAudio,
  type VoiceAgeGroup,
  type VoiceName,
} from '../types/audio';
import {
  buildJsonApiHeaders,
  speakBrowserFallback,
  stopBrowserFallback,
} from '../utils/apiKeyStore';
import { base64ToUint8Array } from '../utils/audioProcessing';
import {
  analyzeScript,
  detectScriptLanguage,
  formatDuration,
  formatPitchLabel,
  formatSpeedLabel,
  resolveTranslationDirection,
  splitLongScriptIntoChapters,
} from '../utils/projectLogic';
import { EpisodeComposer } from './EpisodeComposer';
import { WaveformPlayer } from './WaveformPlayer';

interface StudioViewProps {
  title: string;
  onTitleChange: (value: string) => void;
  onTitleBlur?: () => void;
  text: string;
  onTextChange: (value: string) => void;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  autoTranslate: boolean;
  onAutoTranslateChange: (enabled: boolean) => void;
  isTranslating: boolean;
  translationError: string | null;
  canUndoTranslation: boolean;
  onTranslateScript: (targetLang?: LanguageCode, sourceLang?: LanguageCode) => void;
  onUndoTranslation: () => void;
  voiceName: VoiceName;
  onVoiceChange: (voice: VoiceName) => void;
  styleId: NarratorStyleId;
  onStyleChange: (style: NarratorStyleId) => void;
  customNote: string;
  onCustomNoteChange: (value: string) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  pitchSemitones: number;
  onPitchChange: (semitones: number) => void;
  preferredFormat: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  hasApiKey: boolean;
  clientApiKey: string;
  offlineVoices: VoiceName[];
  preferOfflineArthur: boolean;
  onPreferOfflineArthurChange: (prefer: boolean) => void;
  onUseArthurOffline: () => void;
  onOpenSettings: () => void;
  onGenerate: () => void;
  isGenerating: boolean;
  validationError: string | null;
  generationError: string | null;
  activeProject: ProjectWithAudio | null;
  allProjects: ProjectWithAudio[];
  compareCandidateId: string | null;
  onSaveSpeedPitch: (
    projectId: string,
    speed: number,
    pitchSemitones: number,
    newDurationSec: number
  ) => Promise<void>;
  onPromoteTake: (project: ProjectWithAudio) => void;
  onCreateMasterProject: (project: ProjectWithAudio) => Promise<void>;
  onApplySample: (sample: {
    title: string;
    text: string;
    styleId: NarratorStyleId;
    voiceName: VoiceName;
  }) => void;
}

const SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5];
const MAX_SCRIPT_CHARS = 3500;

export function StudioView({
  title,
  onTitleChange,
  onTitleBlur,
  text,
  onTextChange,
  language,
  onLanguageChange,
  autoTranslate,
  onAutoTranslateChange,
  isTranslating,
  translationError,
  canUndoTranslation,
  onTranslateScript,
  onUndoTranslation,
  voiceName,
  onVoiceChange,
  styleId,
  onStyleChange,
  customNote,
  onCustomNoteChange,
  speed,
  onSpeedChange,
  pitchSemitones,
  onPitchChange,
  preferredFormat,
  onFormatChange,
  hasApiKey,
  clientApiKey,
  offlineVoices,
  preferOfflineArthur,
  onPreferOfflineArthurChange,
  onUseArthurOffline,
  onOpenSettings,
  onGenerate,
  isGenerating,
  validationError,
  generationError,
  activeProject,
  allProjects,
  compareCandidateId,
  onSaveSpeedPitch,
  onPromoteTake,
  onCreateMasterProject,
  onApplySample,
}: StudioViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewCacheRef = useRef<Map<string, string>>(new Map());

  const prevVoiceRef = useRef<VoiceName>(voiceName);

  const [voiceAgeFilter, setVoiceAgeFilter] = useState<'all' | VoiceAgeGroup>('all');
  const [previewLoadingVoice, setPreviewLoadingVoice] = useState<VoiceName | null>(null);
  const [previewPlayingVoice, setPreviewPlayingVoice] = useState<VoiceName | null>(null);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [scriptChapters, setScriptChapters] = useState<string[]>([]);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [studioMode, setStudioMode] = useState<'single' | 'episode'>('single');

  useEffect(() => {
    if (prevVoiceRef.current !== voiceName) {
      prevVoiceRef.current = voiceName;
      const activeProfile = VOICE_PROFILES.find((v) => v.id === voiceName);
      if (
        voiceAgeFilter !== 'all' &&
        activeProfile &&
        activeProfile.ageGroup !== voiceAgeFilter
      ) {
        setVoiceAgeFilter('all');
      }
    }
  }, [voiceName, voiceAgeFilter]);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      stopBrowserFallback();
      for (const url of previewCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      previewCacheRef.current.clear();
    };
  }, []);

  const filteredVoices =
    voiceAgeFilter === 'all'
      ? VOICE_PROFILES
      : VOICE_PROFILES.filter((v) => v.ageGroup === voiceAgeFilter);

  const langMeta =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];
  const stats = analyzeScript(text, language, speed);
  const samples = SAMPLE_SCRIPTS[language];
  const suggestedLang = detectScriptLanguage(text, language);
  const translationDir = resolveTranslationDirection(text, language);
  const charProgressPct = Math.min(100, Math.round((stats.charCount / MAX_SCRIPT_CHARS) * 100));

  const hasUnsavedScriptEdits = Boolean(
    activeProject &&
      activeProject.source === 'generated' &&
      (activeProject.text.trim() !== text.trim() ||
        activeProject.voiceName !== voiceName ||
        activeProject.styleId !== styleId ||
        (activeProject.customNote ?? '') !== customNote.trim())
  );

  const loadFullScriptWithChapters = (rawContent: string, sourceLabel: string) => {
    const chapters = splitLongScriptIntoChapters(rawContent, MAX_SCRIPT_CHARS);
    if (chapters.length === 0) {
      setImportNotice(`${sourceLabel} contained no readable text.`);
      return;
    }
    if (chapters.length > 1) {
      setScriptChapters(chapters);
      setActiveChapterIdx(0);
      onTextChange(chapters[0]);
      setImportNotice(
        `${sourceLabel} split cleanly into ${chapters.length} parts (<= 3,500 chars each) so nothing was truncated.`
      );
    } else {
      setScriptChapters([]);
      setActiveChapterIdx(0);
      onTextChange(chapters[0]);
      setImportNotice(null);
    }
  };

  const handleInsertPause = () => {
    const el = textareaRef.current;
    const token = language === 'zh' ? '…… ' : '... ';
    if (!el) {
      onTextChange(text + token);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const updated = text.slice(0, start) + token + text.slice(end);
    onTextChange(updated.slice(0, MAX_SCRIPT_CHARS));
    requestAnimationFrame(() => {
      el.focus();
      const nextPos = Math.min(updated.length, start + token.length);
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const content = await file.text();
      if (!content.trim()) {
        setImportNotice(`"${file.name}" is empty.`);
        return;
      }
      loadFullScriptWithChapters(content, `Imported "${file.name}"`);
      const cleanName = file.name.replace(/\.(txt|md)$/i, '').trim();
      if (cleanName) onTitleChange(cleanName);
    } catch {
      setImportNotice(`Could not read "${file.name}". Try a UTF-8 .txt or .md file.`);
    }
  };

  const handleQuickVoicePreview = async (voiceId: VoiceName) => {
    setPreviewError(null);
    setPreviewNotice(null);
    if (previewPlayingVoice === voiceId) {
      previewAudioRef.current?.pause();
      stopBrowserFallback();
      setPreviewPlayingVoice(null);
      return;
    }

    previewAudioRef.current?.pause();
    stopBrowserFallback();
    setPreviewPlayingVoice(null);

    const voice = VOICE_PROFILES.find((v) => v.id === voiceId) ?? VOICE_PROFILES[0];
    const sampleText = language === 'zh' ? voice.sampleZh : voice.sampleEn;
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
      const started = speakBrowserFallback(sampleText, language, {
        pitch: pitchShift,
        rate: speed,
        onEnd: () => setPreviewPlayingVoice(null),
        onError: () => {
          setPreviewPlayingVoice(null);
          setPreviewError('Browser speech preview unavailable. Configure Gemini API key in Settings.');
        },
      });
      if (started) {
        setPreviewPlayingVoice(voiceId);
        setPreviewNotice(
          `Auditioning ${voice.name} via instant browser TTS — add a Gemini API key in Settings for neural studio voice.`
        );
      } else {
        setPreviewError('Browser speech preview unavailable. Configure Gemini API key in Settings.');
      }
      return;
    }

    const useOfflinePreview = isOfflineReady && (!hasApiKey || preferOfflineArthur);
    const cacheKey = `${voiceId}:${language}:${styleId}:${useOfflinePreview ? 'offline' : 'cloud'}`;
    const cachedUrl = previewCacheRef.current.get(cacheKey);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewPlayingVoice(null);
      setPreviewPlayingVoice(voiceId);
      await audio.play();
      return;
    }

    setPreviewLoadingVoice(voiceId);
    try {
      const response = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: buildJsonApiHeaders(clientApiKey),
        body: JSON.stringify({
          text: sampleText,
          language,
          voiceName: voiceId,
          styleId,
          preferOffline: useOfflinePreview,
        }),
      });
      const payload = (await response.json()) as {
        audioBase64?: string;
        engine?: string;
        error?: string;
      };
      if (!response.ok || !payload.audioBase64) {
        throw new Error(payload.error || 'Voice preview failed.');
      }

      if (payload.engine === 'offline-arthur') {
        setPreviewNotice('Auditioning Arthur via permanent offline neural voice asset.');
      }

      const bytes = base64ToUint8Array(payload.audioBase64);
      const ab = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
      previewCacheRef.current.set(cacheKey, url);

      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewPlayingVoice(null);
      setPreviewPlayingVoice(voiceId);
      await audio.play();
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : 'Could not play voice preview.'
      );
    } finally {
      setPreviewLoadingVoice(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Script Workspace & Active Audio Deck */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-6">
        <section
          aria-label="Script editor"
          className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-4"
        >
          {/* Studio Workflow Switcher: Single Narrator vs Multi-Voice Episode Stitcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div
              role="group"
              aria-label="Studio workspace mode"
              className="flex flex-wrap sm:inline-flex items-center p-1 bg-slate-100 rounded-lg w-full sm:w-auto max-w-full gap-1"
            >
              <button
                type="button"
                aria-pressed={studioMode === 'single'}
                onClick={() => setStudioMode('single')}
                className={`flex-1 sm:flex-none min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  studioMode === 'single'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Single Narrator</span>
              </button>
              <button
                type="button"
                aria-pressed={studioMode === 'episode'}
                onClick={() => setStudioMode('episode')}
                className={`flex-1 sm:flex-none min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  studioMode === 'episode'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Multi-Voice & Episode Stitcher</span>
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              {studioMode === 'single'
                ? 'Script, translate & synthesize 1 voice'
                : 'Cast dialogue turns or stitch clips offline'}
            </span>
          </div>

          {studioMode === 'episode' ? (
            <EpisodeComposer
              language={language}
              preferredFormat={preferredFormat}
              hasApiKey={hasApiKey}
              clientApiKey={clientApiKey}
              offlineVoices={offlineVoices}
              allProjects={allProjects}
              onOpenSettings={onOpenSettings}
              onCreateMasterProject={onCreateMasterProject}
            />
          ) : (
            <>
              {!hasApiKey && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-950"
            >
              <span className="flex-1 min-w-[200px]">
                {offlineVoices.includes('ElderMan')
                  ? 'Offline studio mode — Arthur (Old Man · Aged Baritone), DSP tuning & clip stitching run 100% offline. Add a Gemini API key for all 11 voices & AI translation.'
                  : 'Running in local studio mode — offline DSP, clip stitching & browser voice auditions work immediately. Add a Gemini API key for neural studio TTS & AI translation.'}
              </span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {offlineVoices.includes('ElderMan') && (
                  <button
                    type="button"
                    onClick={onUseArthurOffline}
                    className="min-h-[32px] px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Use Arthur Offline</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[32px] px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <KeyRound className="w-3 h-3" aria-hidden="true" />
                  <span>Configure API Key</span>
                </button>
              </div>
            </div>
          )}

          {/* Project Title & Language Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="studio-project-title"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Project title
              </label>
              <input
                id="studio-project-title"
                type="text"
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                onBlur={() => onTitleBlur?.()}
                placeholder={
                  language === 'zh' ? '输入音频项目标题...' : 'Untitled audio project'
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
              />
            </div>

            <div className="shrink-0">
              <div className="flex items-center justify-between gap-3 mb-1">
                <span className="block text-xs font-medium text-slate-500">
                  Language
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoTranslate}
                  onClick={() => onAutoTranslateChange(!autoTranslate)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  <span>Auto-translate</span>
                  <span
                    aria-hidden="true"
                    className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                      autoTranslate ? 'bg-blue-700 justify-end' : 'bg-slate-300 justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>
              <div
                role="group"
                aria-label="Script language"
                className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
              >
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = language === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      aria-pressed={active}
                      disabled={isTranslating}
                      onClick={() => onLanguageChange(lang.code)}
                      className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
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
          </div>

          {/* Quick Sample Script Loader */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="text-slate-500 font-medium">Sample scripts:</span>
            {samples.map((sample) => (
              <button
                key={sample.title}
                type="button"
                onClick={() => onApplySample(sample)}
                className="text-blue-700 hover:text-blue-900 underline underline-offset-4 decoration-blue-700/30 hover:decoration-blue-800 font-medium py-0.5 whitespace-nowrap"
              >
                {sample.title}
              </button>
            ))}
          </div>

          {/* Undo Recent Translation Notice */}
          {canUndoTranslation && !isTranslating && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200/90 text-xs text-slate-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <Languages className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                <span>
                  {language === 'zh'
                    ? 'Translated script to 中文 (普通话).'
                    : 'Translated script to English.'}
                </span>
              </span>
              <button
                type="button"
                onClick={onUndoTranslation}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Undo</span>
              </button>
            </div>
          )}

          {/* Smart Language Mismatch Hint */}
          {suggestedLang && !isTranslating && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900"
            >
              <span>
                {suggestedLang === 'zh'
                  ? 'Chinese script detected while English is active.'
                  : 'English script detected while Chinese is active.'}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onLanguageChange(suggestedLang)}
                  className="font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap"
                >
                  {suggestedLang === 'zh'
                    ? 'Switch to 中文 (普通话)'
                    : 'Switch to English'}
                </button>
                <button
                  type="button"
                  onClick={() => onTranslateScript(language, suggestedLang)}
                  className="font-semibold text-slate-900 hover:text-blue-800 underline underline-offset-2 whitespace-nowrap"
                >
                  {language === 'zh' ? 'Translate to 中文' : 'Translate to English'}
                </button>
              </div>
            </div>
          )}

          {/* Main Script Textarea + Creator Script Toolbar */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="studio-script-input"
                className="text-xs font-medium text-slate-700"
              >
                Narration script
              </label>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    onTranslateScript(
                      translationDir.targetLanguage,
                      translationDir.sourceLanguage
                    )
                  }
                  disabled={isTranslating || !text.trim()}
                  className="text-blue-700 hover:text-blue-900 disabled:text-slate-400 font-medium inline-flex items-center gap-1 py-0.5 whitespace-nowrap"
                >
                  {isTranslating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Translating...</span>
                    </>
                  ) : (
                    <>
                      <Languages className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {translationDir.targetLanguage === 'zh'
                          ? 'Translate → 中文'
                          : 'Translate → EN'}
                      </span>
                    </>
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    void handleImportFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 py-0.5 whitespace-nowrap"
                >
                  <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import .txt</span>
                </button>
                <button
                  type="button"
                  onClick={handleInsertPause}
                  className="text-slate-500 hover:text-slate-900 py-0.5 whitespace-nowrap"
                >
                  Insert Pause
                </button>
                {text.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onTextChange('');
                      setScriptChapters([]);
                      setImportNotice(null);
                    }}
                    className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 py-0.5 whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {importNotice && (
              <div
                role="status"
                className="mb-2.5 px-3 py-2 rounded-lg bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{importNotice}</span>
                  {scriptChapters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setScriptChapters([]);
                        setImportNotice(null);
                      }}
                      className="text-[11px] font-medium text-blue-800 hover:underline"
                    >
                      Dismiss parts
                    </button>
                  )}
                </div>
                {scriptChapters.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {scriptChapters.map((chapterText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setActiveChapterIdx(idx);
                          onTextChange(chapterText);
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                          activeChapterIdx === idx
                            ? 'bg-blue-700 text-white'
                            : 'bg-white border border-blue-200 text-blue-900 hover:bg-blue-100/60'
                        }`}
                      >
                        Part {idx + 1} ({chapterText.length} chars)
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <textarea
              ref={textareaRef}
              id="studio-script-input"
              rows={7}
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData?.getData('text') ?? '';
                if (pasted.trim().length > MAX_SCRIPT_CHARS && text.trim().length === 0) {
                  e.preventDefault();
                  loadFullScriptWithChapters(pasted, 'Pasted long script');
                }
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating) {
                  e.preventDefault();
                  onGenerate();
                }
              }}
              maxLength={MAX_SCRIPT_CHARS}
              placeholder={langMeta.placeholder}
              aria-invalid={validationError ? 'true' : undefined}
              className={`w-full rounded-lg border p-4 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 resize-y min-h-[180px] transition-colors ${
                validationError
                  ? 'border-red-400 focus:border-red-600'
                  : 'border-slate-200 focus:border-blue-700'
              }`}
            />

            {/* Dedicated Word Count & Speech Length Estimator Bar */}
            <div
              aria-label="Word count and speech length estimate"
              className="mt-3 pt-3 border-t border-slate-100 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {stats.wordCount}{' '}
                    {language === 'zh'
                      ? 'words / chars'
                      : stats.wordCount === 1
                        ? 'word'
                        : 'words'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-blue-800">
                    Est. speech length {formatDuration(stats.estimatedDurationSec)}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {stats.speakingRateLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 hidden sm:inline">
                    {stats.sentenceCount}{' '}
                    {stats.sentenceCount === 1 ? 'sentence' : 'sentences'}
                  </span>
                </div>

                <div className="flex items-center gap-2 font-mono tabular-nums text-slate-500">
                  <span>
                    {stats.charCount.toLocaleString()} / {MAX_SCRIPT_CHARS.toLocaleString()} chars
                  </span>
                </div>
              </div>

              {/* Subtle Character Limit Progress Hairline */}
              <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    charProgressPct >= 95
                      ? 'bg-red-600'
                      : charProgressPct >= 80
                        ? 'bg-amber-600'
                        : 'bg-blue-700/70'
                  }`}
                  style={{ width: `${charProgressPct}%` }}
                />
              </div>
            </div>

            {validationError && (
              <p
                role="alert"
                className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 break-words"
              >
                {validationError}
              </p>
            )}

            {translationError && (
              <p
                role="alert"
                className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 break-words"
              >
                {translationError}
              </p>
            )}

            {generationError && (
              <p
                role="alert"
                className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 break-words"
              >
                {generationError}
              </p>
            )}
          </div>
            </>
          )}
        </section>

        {/* Active Audio Preview, Synchronized Teleprompter & A/B Compare Deck */}
        {activeProject ? (
          <WaveformPlayer
            project={activeProject}
            compareCandidates={allProjects}
            defaultCompareId={compareCandidateId}
            speed={speed}
            pitchSemitones={pitchSemitones}
            preferredFormat={preferredFormat}
            hasUnsavedScriptEdits={hasUnsavedScriptEdits}
            onSaveSpeedPitch={onSaveSpeedPitch}
            onPromoteTake={onPromoteTake}
            onSynthesizeDemo={onGenerate}
          />
        ) : (
          <section
            aria-label="Audio output placeholder"
            className="bg-white border border-slate-200/90 rounded-xl p-6 flex items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">Ready to synthesize</h2>
              <p className="text-xs text-slate-500">
                Select a voice and narrator style, then click Generate Audio (or press
                Ctrl/Cmd+Enter) to preview the waveform and export as MP3 or WAV.
              </p>
            </div>
            <Volume2 className="w-5 h-5 text-slate-300 shrink-0" aria-hidden="true" />
          </section>
        )}
      </div>

      {/* Right Column: Voice (with inline preview), Style, Direction, Speed/Pitch & Generate CTA */}
      <aside
        aria-label="Voice and acoustic controls"
        className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 space-y-3.5"
      >
        {studioMode === 'episode' ? (
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-slate-900">
              Episode Mastering Controls
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Voice casting and clip sequencing happen inside the{' '}
              <span className="font-medium text-slate-900">Multi-Voice & Episode Stitcher</span>{' '}
              composer. Use Speed, Pitch, and Default Export below to tune the assembled master
              track in real time.
            </p>
            <button
              type="button"
              onClick={() => setStudioMode('single')}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2"
            >
              Switch back to Single Narrator
            </button>
          </div>
        ) : (
          <>
        {/* Voice Selector with Age Filter & Inline Audition */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-semibold text-slate-900 tracking-wide">
              Voice ({VOICE_PROFILES.length})
            </h2>
            <span className="text-[11px] text-slate-500">Click play to audition</span>
          </div>

          <div
            role="group"
            aria-label="Filter voices by age group"
            className="flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
          >
            {VOICE_AGE_FILTERS.map((group) => {
              const active = voiceAgeFilter === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVoiceAgeFilter(group.id)}
                  className={`flex-1 min-h-[28px] px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {language === 'zh' ? group.zhLabel : group.label}
                </button>
              );
            })}
          </div>

          {previewNotice && (
            <p
              role="status"
              className="text-[11px] text-blue-900 bg-blue-50/80 border border-blue-200 rounded-lg px-2.5 py-1.5 break-words"
            >
              {previewNotice}
            </p>
          )}

          {previewError && (
            <p role="alert" className="text-[11px] text-red-700 break-words">
              {previewError}
            </p>
          )}

          <div
            role="radiogroup"
            aria-label="Select voice"
            className="divide-y divide-slate-100 border border-slate-200/90 rounded-lg max-h-[212px] overflow-y-auto"
          >
            {filteredVoices.map((voice) => {
              const selected = voiceName === voice.id;
              const isLoadingPreview = previewLoadingVoice === voice.id;
              const isPlayingPreview = previewPlayingVoice === voice.id;

              return (
                <div
                  key={voice.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 transition-colors ${
                    selected ? 'bg-blue-700/6' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onVoiceChange(voice.id)}
                    className="flex-1 min-w-0 py-0.5 text-left flex items-center gap-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        selected ? 'border-blue-700 bg-blue-700' : 'border-slate-300'
                      }`}
                    >
                      {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-semibold ${
                            selected ? 'text-blue-800' : 'text-slate-900'
                          }`}
                        >
                          {voice.name}
                        </span>
                        {offlineVoices.includes(voice.id) && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-medium">
                            Offline Ready
                          </span>
                        )}
                        {language === 'zh' && (
                          <span className="text-[11px] text-slate-500">{voice.zhName}</span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {language === 'zh' ? voice.zhRoleLabel : voice.roleLabel} ·{' '}
                          {voice.pitchSignature}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{voice.timbre}</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleQuickVoicePreview(voice.id)}
                    disabled={previewLoadingVoice !== null && !isLoadingPreview}
                    aria-label={
                      isPlayingPreview
                        ? `Stop ${voice.name} preview`
                        : `Preview ${voice.name} (${voice.roleLabel}) voice`
                    }
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isPlayingPreview
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-500 hover:text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    {isLoadingPreview ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : isPlayingPreview ? (
                      <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Narrator Style Selector */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-semibold text-slate-900 tracking-wide">
              Narrator Style
            </h2>
            <span className="text-[11px] text-slate-500">6 delivery modes</span>
          </div>

          <div
            role="radiogroup"
            aria-label="Select narrator style"
            className="grid grid-cols-2 gap-1.5"
          >
            {NARRATOR_STYLES.map((style) => {
              const selected = styleId === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onStyleChange(style.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors min-h-[42px] ${
                    selected
                      ? 'border-blue-700 bg-blue-700/6 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">
                    {language === 'zh' ? style.zhLabel : style.label}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {language === 'zh' ? style.label : style.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Custom Delivery Direction */}
        <div>
          <label
            htmlFor="studio-delivery-note"
            className="block text-[11px] font-medium text-slate-600 mb-1"
          >
            Delivery direction (optional)
          </label>
          <input
            id="studio-delivery-note"
            type="text"
            maxLength={160}
            value={customNote}
            onChange={(e) => onCustomNoteChange(e.target.value)}
            placeholder={
              language === 'zh'
                ? '例如：结尾稍微放慢，语气更温暖'
                : 'e.g., Emphasize product name, warm finish'
            }
            className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
          />
        </div>
          </>
        )}

        {/* Speed & Pitch Controls */}
        <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900 tracking-wide">
              Speed & Pitch
            </h2>
            {(speed !== 1.0 || pitchSemitones !== 0) && (
              <button
                type="button"
                onClick={() => {
                  onSpeedChange(1.0);
                  onPitchChange(0);
                }}
                className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Speech Speed */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="studio-speed-slider" className="font-medium text-slate-700">
                Speech speed
              </label>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatSpeedLabel(speed)}
              </span>
            </div>
            <input
              id="studio-speed-slider"
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={speed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              style={{ '--slider-pct': `${((speed - 0.5) / 1.5) * 100}%` } as CSSProperties}
              className="studio-slider"
            />
            <div className="flex items-center justify-between gap-1">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onSpeedChange(preset)}
                  className={`flex-1 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    Math.abs(speed - preset) < 0.01
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {preset}x
                </button>
              ))}
            </div>
          </div>

          {/* Pitch Control */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="studio-pitch-slider" className="font-medium text-slate-700">
                Voice pitch
              </label>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatPitchLabel(pitchSemitones)}
              </span>
            </div>
            <input
              id="studio-pitch-slider"
              type="range"
              min={-6}
              max={6}
              step={1}
              value={pitchSemitones}
              onChange={(e) => onPitchChange(Number(e.target.value))}
              style={{ '--slider-pct': `${((pitchSemitones + 6) / 12) * 100}%` } as CSSProperties}
              className="studio-slider"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
              <span>-6 st Deeper</span>
              <span>0 st Natural</span>
              <span>+6 st Higher</span>
            </div>
          </div>
        </div>

        {/* Preferred Export Format */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700">Default export</span>
          <div
            role="group"
            aria-label="Default export format"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
          >
            {(['mp3', 'wav'] as ExportFormat[]).map((fmt) => {
              const active = preferredFormat === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFormatChange(fmt)}
                  className={`min-h-[30px] px-3 py-1 rounded-md text-xs font-mono font-medium uppercase transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {fmt}
                </button>
              );
            })}
          </div>
        </div>

        {studioMode === 'single' && (
          <>
            {voiceName === 'ElderMan' && offlineVoices.includes('ElderMan') && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900">
                <span className="font-medium">
                  {!hasApiKey || preferOfflineArthur
                    ? 'Permanent Offline Engine · Arthur'
                    : 'Cloud Gemini TTS · Arthur'}
                </span>
                {hasApiKey && (
                  <button
                    type="button"
                    onClick={() => onPreferOfflineArthurChange(!preferOfflineArthur)}
                    className="font-semibold underline underline-offset-2 text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                  >
                    {preferOfflineArthur ? 'Use Cloud Instead' : 'Use Offline Asset'}
                  </button>
                )}
              </div>
            )}

            {(generationError || validationError) && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words"
              >
                {generationError ?? validationError}
              </p>
            )}

            {/* Single Dominant Primary Action CTA */}
            <button
              type="button"
              onClick={onGenerate}
              disabled={isGenerating}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Synthesizing Audio...</span>
                </>
              ) : (
                <span>
                  {voiceName === 'ElderMan' &&
                  offlineVoices.includes('ElderMan') &&
                  (!hasApiKey || preferOfflineArthur)
                    ? 'Generate Audio (Offline · Arthur)'
                    : 'Generate Audio'}
                </span>
              )}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
