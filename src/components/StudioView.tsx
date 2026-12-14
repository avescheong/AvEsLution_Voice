import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AudioLines,
  ChevronDown,
  Cpu,
  FileDown,
  FileUp,
  FolderUp,
  Globe,
  KeyRound,
  Languages,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SmilePlus,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  getVoiceProfile,
  NARRATOR_STYLES,
  SAMPLE_SCRIPTS,
  SUPPORTED_LANGUAGES,
  VOICE_AGE_FILTERS,
  VOICE_PROFILES,
  type ExportFormat,
  type LanguageCode,
  type MasteringPresetId,
  type NarratorStyleId,
  type ProjectWithAudio,
  type VoiceAgeGroup,
  type VoiceName,
} from '../types/audio';
import {
  speakBrowserFallback,
  stopBrowserFallback,
} from '../utils/apiKeyStore';
import { resolvePublicAssetUrl } from '../utils/assetUrl';
import { base64ToUint8Array, MASTERING_PRESETS } from '../utils/audioProcessing';
import { generateSpeechApi } from '../utils/studioApiClient';
import {
  countExpressionTags,
  EXPRESSION_TAG_CATEGORIES,
  EXPRESSION_TAGS,
  removeExpressionTagAtIndex,
  stripExpressionTags,
  tokenizeScriptWithTags,
  type AutoTagIntensity,
  type ExpressionTagCategory,
} from '../utils/expressionTags';
import {
  findMatchingOfflineStyleClip,
  getOfflineStyleClip,
  isBundledOfflineVoice,
} from '../utils/offlineTts';
import {
  analyzeScript,
  detectScriptLanguage,
  formatDuration,
  formatPitchLabel,
  formatSpeedLabel,
  resolveTranslationDirection,
  splitLongScriptIntoChapters,
} from '../utils/projectLogic';
import type { ClonedVoiceRecord } from '../utils/voiceCloner';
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
  isAutoTagging: boolean;
  autoTagError: string | null;
  canUndoAutoTag: boolean;
  onAutoTag: (intensity: AutoTagIntensity) => void;
  onUndoAutoTag: () => void;
  onDismissAutoTagUndo: () => void;
  voiceName: VoiceName;
  onVoiceChange: (voice: VoiceName) => void;
  clonedVoices: ClonedVoiceRecord[];
  activeClonedVoiceId: string | null;
  onSelectClonedVoice: (id: string | null) => void;
  onDeleteClonedVoice: (id: string) => void;
  onOpenCloner: () => void;
  styleId: NarratorStyleId;
  onStyleChange: (style: NarratorStyleId) => void;
  customNote: string;
  onCustomNoteChange: (value: string) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  pitchSemitones: number;
  onPitchChange: (semitones: number) => void;
  masteringPreset: MasteringPresetId;
  onMasteringPresetChange: (preset: MasteringPresetId) => void;
  preferredFormat: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  hasApiKey: boolean;
  clientApiKey: string;
  offlineVoices: VoiceName[];
  hasOfflineNeuralEngine: boolean;
  generationMode: 'offline' | 'online';
  onGenerationModeChange: (mode: 'offline' | 'online') => void;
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
  onExportVoJob?: (targetLufs?: -16 | -14) => string;
  onImportDriveArtifact?: (file: File) => Promise<string>;
  onApplySample: (sample: {
    title: string;
    text: string;
    styleId: NarratorStyleId;
    voiceName: VoiceName;
  }) => void;
}

const SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5];
const MAX_SCRIPT_CHARS = 3500;

function getTagCategoryChipClass(category?: ExpressionTagCategory): string {
  if (category === 'reaction') {
    return 'border-amber-200/90 bg-amber-50/80 text-amber-900 hover:bg-amber-100';
  }
  if (category === 'pacing') {
    return 'border-sky-200/90 bg-sky-50/80 text-sky-900 hover:bg-sky-100';
  }
  return 'border-purple-200/90 bg-purple-50/80 text-purple-800 hover:bg-purple-100';
}

function getTagBackdropMarkClass(category?: ExpressionTagCategory): string {
  if (category === 'reaction') {
    return 'bg-amber-50 text-amber-800 rounded-[4px] ring-1 ring-amber-200/90 font-normal';
  }
  if (category === 'pacing') {
    return 'bg-sky-50 text-sky-800 rounded-[4px] ring-1 ring-sky-200/90 font-normal';
  }
  return 'bg-purple-50 text-purple-700 rounded-[4px] ring-1 ring-purple-200/90 font-normal';
}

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
  isAutoTagging,
  autoTagError,
  canUndoAutoTag,
  onAutoTag,
  onUndoAutoTag,
  onDismissAutoTagUndo,
  voiceName,
  onVoiceChange,
  clonedVoices,
  activeClonedVoiceId,
  onSelectClonedVoice,
  onDeleteClonedVoice,
  onOpenCloner,
  styleId,
  onStyleChange,
  customNote,
  onCustomNoteChange,
  speed,
  onSpeedChange,
  pitchSemitones,
  onPitchChange,
  masteringPreset,
  onMasteringPresetChange,
  preferredFormat,
  onFormatChange,
  hasApiKey,
  clientApiKey,
  offlineVoices,
  hasOfflineNeuralEngine,
  generationMode,
  onGenerationModeChange,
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
  onExportVoJob,
  onImportDriveArtifact,
  onApplySample,
}: StudioViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const autoTagMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drivePackInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewCacheRef = useRef<Map<string, string>>(new Map());

  const prevVoiceRef = useRef<VoiceName>(voiceName);

  const [voiceAgeFilter, setVoiceAgeFilter] = useState<'all' | VoiceAgeGroup>('all');
  const [previewLoadingVoice, setPreviewLoadingVoice] = useState<VoiceName | null>(null);
  const [previewPlayingVoice, setPreviewPlayingVoice] = useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [scriptChapters, setScriptChapters] = useState<string[]>([]);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [studioMode, setStudioMode] = useState<'single' | 'episode'>('single');
  const [autoTagIntensity, setAutoTagIntensity] = useState<AutoTagIntensity>('natural');
  const [isAutoTagMenuOpen, setIsAutoTagMenuOpen] = useState(false);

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

  useEffect(() => {
    if (!isAutoTagMenuOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (autoTagMenuRef.current && !autoTagMenuRef.current.contains(ev.target as Node)) {
        setIsAutoTagMenuOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsAutoTagMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAutoTagMenuOpen]);

  const offlineVoiceProfiles = VOICE_PROFILES.filter(
    (v) => v.ageGroup === 'offline' || offlineVoices.includes(v.id)
  );
  const cloudAgeFilters = VOICE_AGE_FILTERS.filter((g) => g.id !== 'offline');
  const filteredVoices =
    voiceAgeFilter === 'all' || voiceAgeFilter === 'offline'
      ? VOICE_PROFILES
      : VOICE_PROFILES.filter((v) => v.ageGroup === voiceAgeFilter);

  const activeClone = activeClonedVoiceId
    ? clonedVoices.find((c) => c.id === activeClonedVoiceId) ?? null
    : null;
  const showClonedInList =
    clonedVoices.length > 0 && (voiceAgeFilter === 'all' || voiceAgeFilter === 'offline');

  const langMeta =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];
  const stats = analyzeScript(text, language, speed);
  const samples = SAMPLE_SCRIPTS[language];
  const suggestedLang = detectScriptLanguage(text, language);
  const translationDir = resolveTranslationDirection(text, language);
  const charProgressPct = Math.min(100, Math.round((stats.charCount / MAX_SCRIPT_CHARS) * 100));
  const scriptTokens = tokenizeScriptWithTags(text);
  const activeTagTokens = scriptTokens.filter((t) => t.type === 'tag');
  const tagCount = countExpressionTags(text);
  const isMatchedBundledOfflineClip = Boolean(
    !activeClone &&
      isBundledOfflineVoice(voiceName) &&
      findMatchingOfflineStyleClip(text, language, styleId, voiceName)
  );

  const hasUnsavedScriptEdits = Boolean(
    studioMode === 'single' &&
      activeProject &&
      activeProject.source === 'generated' &&
      (!activeProject.speakerSegments || activeProject.speakerSegments.length === 0) &&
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

  const handleInsertExpressionTag = (tagId: string) => {
    const token = `[${tagId}] `;
    const el = textareaRef.current;
    if (!el) {
      onTextChange((text ? `${text.trimEnd()} ` : '') + token);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const insertStr = `${needsLeadingSpace ? ' ' : ''}${token}`;
    const updated = `${before}${insertStr}${after}`.slice(0, MAX_SCRIPT_CHARS);
    onTextChange(updated);
    setIsAutoTagMenuOpen(false);
    requestAnimationFrame(() => {
      el.focus();
      const nextPos = Math.min(updated.length, start + insertStr.length);
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleLoadOfflineStyleSample = () => {
    const targetVoice = isBundledOfflineVoice(voiceName) ? voiceName : 'OfflineFemale';
    const clip = getOfflineStyleClip(language, styleId, targetVoice);
    onTitleChange(clip.title);
    onTextChange(clip.text);
    onDismissAutoTagUndo();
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

  const handlePlayCloneReference = async (clone: ClonedVoiceRecord) => {
    setPreviewError(null);
    setPreviewNotice(null);
    if (previewPlayingVoice === clone.id) {
      previewAudioRef.current?.pause();
      stopBrowserFallback();
      setPreviewPlayingVoice(null);
      return;
    }
    previewAudioRef.current?.pause();
    stopBrowserFallback();

    let url = previewCacheRef.current.get(clone.id);
    if (!url) {
      const ab = clone.referenceWavBytes.buffer.slice(
        clone.referenceWavBytes.byteOffset,
        clone.referenceWavBytes.byteOffset + clone.referenceWavBytes.byteLength
      ) as ArrayBuffer;
      url = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }));
      previewCacheRef.current.set(clone.id, url);
    }

    const audio = new Audio(url);
    previewAudioRef.current = audio;
    audio.onended = () => setPreviewPlayingVoice(null);
    setPreviewPlayingVoice(clone.id);
    setPreviewNotice(
      `Auditioning cloned reference for ${clone.name} (${clone.dna.registerLabel}, ${clone.dna.fundamentalHz} Hz).`
    );
    try {
      await audio.play();
    } catch {
      setPreviewPlayingVoice(null);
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

    if (isBundledOfflineVoice(voiceId)) {
      const clip = getOfflineStyleClip(language, styleId, voiceId);
      const styleMeta = NARRATOR_STYLES.find((s) => s.id === styleId) ?? NARRATOR_STYLES[0];
      const audio = new Audio(resolvePublicAssetUrl(clip.url));
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewPlayingVoice(null);
      audio.onerror = () => {
        setPreviewPlayingVoice(null);
        setPreviewError(`Could not load bundled ${voice.name} offline clip.`);
      };
      setPreviewPlayingVoice(voiceId);
      setPreviewNotice(
        `Auditioning ${voice.name} (${voice.roleLabel}) · ${language === 'zh' ? styleMeta.zhLabel : styleMeta.label} — 100% offline.`
      );
      try {
        await audio.play();
      } catch {
        setPreviewPlayingVoice(null);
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
      try {
        await audio.play();
      } catch {
        setPreviewPlayingVoice(null);
      }
      return;
    }

    setPreviewLoadingVoice(voiceId);
    try {
      const payload = await generateSpeechApi({
        text: sampleText,
        language,
        voiceName: voiceId,
        styleId,
        preferOffline: useOfflinePreview,
        clientApiKey,
      });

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
              hasOfflineNeuralEngine={hasOfflineNeuralEngine}
              allProjects={allProjects}
              onOpenSettings={onOpenSettings}
              onCreateMasterProject={onCreateMasterProject}
            />
          ) : (
            <>
              {generationMode === 'offline' ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-emerald-50/90 border border-emerald-200 text-xs text-emerald-950"
                >
                  <div className="flex items-center gap-2 min-w-[220px] flex-1">
                    <WifiOff className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Offline Voice Mode Active</strong> —{' '}
                      {hasOfflineNeuralEngine
                        ? 'Local F5-TTS Neural Engine & 30-tag Auto-tag run on your computer with zero internet needed.'
                        : '48 bundled studio clips & local 30-tag Auto-tag run right here with zero internet needed.'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleLoadOfflineStyleSample}
                      className="min-h-[30px] px-2.5 py-1 rounded-md bg-white hover:bg-emerald-100/70 border border-emerald-300 text-emerald-900 text-[11px] font-semibold whitespace-nowrap"
                    >
                      Load Offline Sample
                    </button>
                    <button
                      type="button"
                      onClick={() => onGenerationModeChange('online')}
                      className="min-h-[30px] px-2.5 py-1 rounded-md bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Globe className="w-3 h-3" aria-hidden="true" />
                      <span>Switch to Online Cloud</span>
                    </button>
                  </div>
                </div>
              ) : (
                !hasApiKey && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-950"
                  >
                    <span className="flex-1 min-w-[200px]">
                      <strong>Online Cloud Mode</strong> requires a Gemini API key for cloud voices
                      and translation — or switch cleanly to <strong>Offline Voice Studio</strong>{' '}
                      at $0 cost.
                    </span>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onGenerationModeChange('offline')}
                        className="min-h-[32px] px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <WifiOff className="w-3 h-3" aria-hidden="true" />
                        <span>Switch to Offline Studio</span>
                      </button>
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
                )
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
                  <span>
                    Auto-translate
                    {generationMode === 'offline' && (
                      <span className="text-[10px] text-slate-400"> (Online only)</span>
                    )}
                  </span>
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

          {/* Undo Recent Auto-tag Notice */}
          {canUndoAutoTag && !isAutoTagging && tagCount > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-purple-50/70 border border-purple-200/90 text-xs text-purple-950"
            >
              <span className="inline-flex items-center gap-1.5">
                <SmilePlus className="w-3.5 h-3.5 text-purple-700 shrink-0" aria-hidden="true" />
                <span>
                  Applied {tagCount} expressive human performance{' '}
                  {tagCount === 1 ? 'tag' : 'tags'} ({autoTagIntensity}).
                </span>
              </span>
              <button
                type="button"
                onClick={onUndoAutoTag}
                className="inline-flex items-center gap-1 font-semibold text-purple-700 hover:text-purple-950 whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Undo Auto-tag</span>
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
                {onExportVoJob && (
                  <button
                    type="button"
                    onClick={() => {
                      const filename = onExportVoJob(-16);
                      setImportNotice(
                        `Exported ${filename} — drop into Drive 01_Inputs/ for headless python3 scripts/vo_cli.py rendering.`
                      );
                    }}
                    className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 py-0.5 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export VO Job</span>
                  </button>
                )}
                {onImportDriveArtifact && (
                  <>
                    <input
                      ref={drivePackInputRef}
                      type="file"
                      accept=".zip,.json,.wav,.mp3,application/zip,application/json,audio/wav,audio/mpeg"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const msg = await onImportDriveArtifact(file);
                          setImportNotice(msg);
                        } catch (err) {
                          setImportNotice(
                            err instanceof Error
                              ? err.message
                              : 'Could not import that VO pack.'
                          );
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => drivePackInputRef.current?.click()}
                      className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 py-0.5 whitespace-nowrap"
                    >
                      <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Import Pack</span>
                    </button>
                  </>
                )}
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

            {/* Script Editor with Synchronized Inline [tag] Violet Highlighting */}
            <div
              className={`relative rounded-lg border bg-white transition-colors ${
                validationError
                  ? 'border-red-400 focus-within:border-red-600'
                  : 'border-slate-200 focus-within:border-blue-700'
              }`}
            >
              {tagCount > 0 && (
                <div
                  ref={backdropRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 p-4 text-[15px] leading-relaxed whitespace-pre-wrap break-words overflow-hidden text-slate-900"
                >
                  {scriptTokens.map((tok, idx) =>
                    tok.type === 'tag' ? (
                      <mark key={idx} className={getTagBackdropMarkClass(tok.category)}>
                        {tok.value}
                      </mark>
                    ) : (
                      <span key={idx}>{tok.value}</span>
                    )
                  )}
                  {text.endsWith('\n') ? '\n ' : null}
                </div>
              )}

              <textarea
                ref={textareaRef}
                id="studio-script-input"
                rows={7}
                value={text}
                onChange={(e) => onTextChange(e.target.value)}
                onScroll={(e) => {
                  if (backdropRef.current) {
                    backdropRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text') ?? '';
                  if (pasted.trim().length > MAX_SCRIPT_CHARS && text.trim().length === 0) {
                    e.preventDefault();
                    loadFullScriptWithChapters(pasted, 'Pasted long script');
                  }
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating) {
                    e.preventDefault();
                    onGenerate();
                  }
                }}
                maxLength={MAX_SCRIPT_CHARS}
                placeholder={langMeta.placeholder}
                aria-invalid={validationError ? 'true' : 'false'}
                aria-describedby={validationError ? 'studio-script-error' : undefined}
                className={`relative z-10 w-full block rounded-lg p-4 text-[15px] leading-relaxed placeholder:text-slate-400 resize-none min-h-[196px] h-[220px] overflow-y-auto focus:outline-none ${
                  tagCount > 0
                    ? 'bg-transparent text-transparent caret-slate-900 selection:bg-blue-700/20'
                    : 'bg-transparent text-slate-900'
                }`}
              />
            </div>

            {/* Interactive Performance Beat Strip (1-Click Individual Tag Removal) */}
            {activeTagTokens.length > 0 && (
              <div
                aria-label="Active performance cues"
                className="mt-2.5 flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-50/90 border border-slate-200/80"
              >
                <span className="text-[11px] font-medium text-slate-500 mr-1">
                  Performance beats ({activeTagTokens.length}):
                </span>
                {activeTagTokens.map((tok) => (
                  <span
                    key={`${tok.tagId}-${tok.tagOrdinal}`}
                    className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md border text-[11px] font-medium ${getTagCategoryChipClass(tok.category)}`}
                  >
                    <span>[{tok.tagId}]</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof tok.tagOrdinal === 'number') {
                          onTextChange(removeExpressionTagAtIndex(text, tok.tagOrdinal));
                        }
                      }}
                      aria-label={`Remove [${tok.tagId}] tag`}
                      className="w-4 h-4 rounded hover:bg-black/10 inline-flex items-center justify-center transition-colors"
                    >
                      <X className="w-2.5 h-2.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onTextChange(stripExpressionTags(text));
                    onDismissAutoTagUndo();
                  }}
                  className="ml-auto text-[11px] font-medium text-slate-500 hover:text-red-700 whitespace-nowrap"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Dedicated Word Count, Speech Length Estimator & ElevenLabs-style Auto-tag Bar */}
            <div
              ref={autoTagMenuRef}
              aria-label="Word count and speech length estimate"
              className="relative mt-3 pt-3 border-t border-slate-100 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs">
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
                  <span aria-hidden="true" className="text-slate-300 hidden xl:inline">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 hidden xl:inline">
                    {stats.sentenceCount}{' '}
                    {stats.sentenceCount === 1 ? 'sentence' : 'sentences'}
                  </span>
                  {tagCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-purple-700">
                        {tagCount} {tagCount === 1 ? 'tag' : 'tags'}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto ml-auto">
                  <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {stats.charCount.toLocaleString()} / {MAX_SCRIPT_CHARS.toLocaleString()} chars
                  </span>

                  {/* ElevenLabs-style Auto-tag Split Button */}
                  <div className="inline-flex items-stretch rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => onAutoTag(autoTagIntensity)}
                      disabled={isAutoTagging || !text.trim()}
                      className="min-h-[34px] px-3 py-1 text-xs font-medium text-slate-800 hover:bg-purple-50/70 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {isAutoTagging ? (
                        <>
                          <Loader2
                            className="w-3.5 h-3.5 text-purple-700 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Auto-tagging...</span>
                        </>
                      ) : (
                        <>
                          <SmilePlus
                            className="w-3.5 h-3.5 text-purple-700 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Auto-tag</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAutoTagMenuOpen((v) => !v)}
                      aria-expanded={isAutoTagMenuOpen}
                      aria-haspopup="dialog"
                      aria-label="Auto-tag options and manual tag palette"
                      className="min-h-[34px] px-2 border-l border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors"
                    >
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {isAutoTagMenuOpen && (
                <div
                  role="dialog"
                  aria-label="Expressive tags menu"
                  className="absolute right-0 top-full mt-2 w-[320px] sm:w-[460px] max-w-[calc(100vw-2rem)] max-h-[72vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl p-3.5 z-40 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-900">
                        Human Performance Tags ({EXPRESSION_TAGS.length})
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {generationMode === 'offline'
                          ? 'Active offline & online · shapes pauses, cadence & inflection'
                          : 'AI directing cues & breath timing · hover any tag for tip'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAutoTagMenuOpen(false)}
                      aria-label="Close tags menu"
                      className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-500">
                        Auto-tag intensity
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAutoTagMenuOpen(false);
                          onAutoTag(autoTagIntensity);
                        }}
                        disabled={isAutoTagging || !text.trim()}
                        className="text-[11px] font-semibold text-purple-700 hover:text-purple-900 disabled:text-slate-400 inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        <span>
                          Run Smart Auto-Tag ({generationMode === 'offline' ? 'Offline' : 'Cloud'})
                        </span>
                      </button>
                    </div>
                    <div
                      role="group"
                      aria-label="Auto-tag intensity"
                      className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg"
                    >
                      {(['subtle', 'natural', 'expressive'] as AutoTagIntensity[]).map((level) => {
                        const active = autoTagIntensity === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setAutoTagIntensity(level)}
                            className={`min-h-[28px] px-2 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                              active
                                ? 'bg-white text-purple-800 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {level}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Categorized 30-Tag Palette */}
                  <div className="space-y-3">
                    {EXPRESSION_TAG_CATEGORIES.map((cat) => {
                      const catTags = EXPRESSION_TAGS.filter((t) => t.category === cat.id);
                      return (
                        <div key={cat.id} className="space-y-1.5">
                          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            {language === 'zh' ? `${cat.label} · ${cat.zhLabel}` : cat.label}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {catTags.map((tag) => (
                              <button
                                key={tag.id}
                                type="button"
                                title={tag.hint}
                                onClick={() => handleInsertExpressionTag(tag.id)}
                                className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${getTagCategoryChipClass(tag.category)}`}
                              >
                                [{tag.label}]
                                {language === 'zh' ? ` ${tag.zhLabel}` : ''}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {tagCount > 0 && (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        {tagCount} active in script
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onTextChange(stripExpressionTags(text));
                          onDismissAutoTagUndo();
                          setIsAutoTagMenuOpen(false);
                        }}
                        className="text-[11px] font-semibold text-red-700 hover:text-red-900"
                      >
                        Remove all tags
                      </button>
                    </div>
                  )}
                </div>
              )}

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
                id="studio-script-error"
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

            {autoTagError && (
              <p
                role="alert"
                className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 break-words"
              >
                {autoTagError}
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
            masteringPreset={masteringPreset}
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
        {/* Dedicated Offline vs Online Voice Generation Mode Switcher */}
        <div className="space-y-2 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Generation Engine
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                generationMode === 'offline'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-blue-100 text-blue-800'
              }`}
            >
              {generationMode === 'offline'
                ? hasOfflineNeuralEngine
                  ? 'Local F5-TTS Ready'
                  : 'Bundled Offline Clips'
                : hasApiKey
                  ? 'Gemini Cloud Active'
                  : 'Cloud API Key Needed'}
            </span>
          </div>

          <div
            role="group"
            aria-label="Voice generation mode"
            className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl"
          >
            <button
              type="button"
              aria-pressed={generationMode === 'offline'}
              onClick={() => onGenerationModeChange('offline')}
              className={`min-h-[42px] px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 transition-all ${
                generationMode === 'offline'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <Cpu className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight truncate">Offline Studio</div>
                <div
                  className={`text-[10px] leading-tight truncate ${
                    generationMode === 'offline' ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  Zero internet · Local GPU
                </div>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={generationMode === 'online'}
              onClick={() => onGenerationModeChange('online')}
              className={`min-h-[42px] px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 transition-all ${
                generationMode === 'online'
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight truncate">Online Cloud</div>
                <div
                  className={`text-[10px] leading-tight truncate ${
                    generationMode === 'online' ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  All {VOICE_PROFILES.length} voices · Cloner
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Dedicated Offline Voice Generation Section vs Online Cloud Voices Section */}
        {generationMode === 'offline' ? (
          <section
            aria-label="Offline voice generation"
            className="rounded-xl bg-emerald-50/45 border border-emerald-200/90 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-emerald-950 tracking-wide">
                  Offline Voices ({offlineVoiceProfiles.length})
                </h2>
                <p className="text-[11px] text-emerald-800/80">
                  {hasOfflineNeuralEngine
                    ? 'Custom EN & 中文 scripts synthesize locally offline'
                    : 'Pre-rendered EN & 中文 style clips ready offline'}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenCloner}
                  className="min-h-[26px] px-2 py-0.5 rounded-md bg-white hover:bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Clone</span>
                </button>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold whitespace-nowrap">
                  $0 Offline
                </span>
              </div>
            </div>

            {previewNotice && (
              <p
                role="status"
                className="text-[11px] text-emerald-950 bg-white/90 border border-emerald-200 rounded-lg px-2.5 py-1.5 break-words"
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
              aria-label="Select offline voice"
              className="divide-y divide-emerald-100 bg-white border border-emerald-200/90 rounded-lg overflow-hidden"
            >
              {clonedVoices.map((clone) => {
                const selected = activeClonedVoiceId === clone.id;
                const isPlayingPreview = previewPlayingVoice === clone.id;
                return (
                  <div
                    key={clone.id}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-2 transition-colors ${
                      selected ? 'bg-emerald-700/10' : 'bg-emerald-50/30 hover:bg-emerald-50/60'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onSelectClonedVoice(clone.id)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected ? 'border-emerald-700 bg-emerald-700' : 'border-slate-300'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span
                            className={`text-xs font-semibold ${
                              selected ? 'text-emerald-900' : 'text-slate-900'
                            }`}
                          >
                            {clone.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium inline-flex items-center gap-0.5">
                            <AudioLines className="w-2.5 h-2.5" aria-hidden="true" />
                            {hasOfflineNeuralEngine ? 'Zero-Shot F5' : `Cloned · ${clone.dna.fundamentalHz}Hz`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {clone.roleLabel} · {clone.dna.registerLabel}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePlayCloneReference(clone)}
                        aria-label={
                          isPlayingPreview
                            ? `Stop ${clone.name} reference preview`
                            : `Play ${clone.name} reference preview`
                        }
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                          isPlayingPreview
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-100/70'
                        }`}
                      >
                        {isPlayingPreview ? (
                          <Pause className="w-3 h-3 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClonedVoice(clone.id)}
                        aria-label={`Delete cloned voice ${clone.name}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {offlineVoiceProfiles.map((voice) => {
                const selected = !activeClonedVoiceId && voiceName === voice.id;
                const isLoadingPreview = previewLoadingVoice === voice.id;
                const isPlayingPreview = previewPlayingVoice === voice.id;

                return (
                  <div
                    key={voice.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 transition-colors ${
                      selected ? 'bg-emerald-700/8' : 'bg-white hover:bg-emerald-50/40'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onVoiceChange(voice.id)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected ? 'border-emerald-700 bg-emerald-700' : 'border-slate-300'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span
                            className={`text-xs font-semibold ${
                              selected ? 'text-emerald-900' : 'text-slate-900'
                            }`}
                          >
                            {voice.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-medium">
                            {hasOfflineNeuralEngine
                              ? voice.id === 'ElderMan'
                                ? 'Arthur Neural'
                                : 'Offline Neural'
                              : voice.id === 'ElderMan'
                                ? 'Arthur Clips'
                                : 'Studio Clips'}
                          </span>
                          {language === 'zh' && (
                            <span className="text-[11px] text-slate-500">{voice.zhName}</span>
                          )}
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
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50'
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
          </section>
        ) : (
        /* Online Cloud Voice Selector with Instant Voice Cloner, Age Filter & Inline Audition */
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900 tracking-wide">
              Cloud Voices ({VOICE_PROFILES.length + clonedVoices.length})
            </h2>
            <button
              type="button"
              onClick={onOpenCloner}
              className="min-h-[26px] px-2.5 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-[11px] font-semibold text-blue-800 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Clone Voice</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Filter voices by age group"
            className="flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
          >
            {cloudAgeFilters.map((group) => {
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
            className="divide-y divide-slate-100 border border-slate-200/90 rounded-lg max-h-[268px] overflow-y-auto"
          >
            {/* User Cloned Voices */}
            {showClonedInList &&
              clonedVoices.map((clone) => {
                const selected = activeClonedVoiceId === clone.id;
                const isPlayingPreview = previewPlayingVoice === clone.id;
                return (
                  <div
                    key={clone.id}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 transition-colors ${
                      selected ? 'bg-blue-700/8' : 'bg-blue-50/25 hover:bg-blue-50/50'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onSelectClonedVoice(clone.id)}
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
                            {clone.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-medium inline-flex items-center gap-0.5">
                            <AudioLines className="w-2.5 h-2.5" aria-hidden="true" />
                            Cloned · {clone.dna.fundamentalHz}Hz
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {clone.roleLabel} · {clone.dna.registerLabel}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePlayCloneReference(clone)}
                        aria-label={
                          isPlayingPreview
                            ? `Stop ${clone.name} reference preview`
                            : `Play ${clone.name} reference preview`
                        }
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                          isPlayingPreview
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-500 hover:text-blue-700 hover:bg-blue-100/70'
                        }`}
                      >
                        {isPlayingPreview ? (
                          <Pause className="w-3 h-3 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClonedVoice(clone.id)}
                        aria-label={`Delete cloned voice ${clone.name}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}

            {filteredVoices.map((voice) => {
              const selected = !activeClonedVoiceId && voiceName === voice.id;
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
                            {voice.id === 'OfflineQuentin' ? 'Offline Neural' : 'Offline Ready'}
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
        )}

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

        {/* Studio Vocal Mastering Preset (Real-Time Biquad EQ + Soft Compression DSP) */}
        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-semibold text-slate-900 tracking-wide">
              Vocal Mastering
            </h2>
            <span className="text-[11px] text-slate-500">Live playback &amp; export</span>
          </div>
          <div
            role="radiogroup"
            aria-label="Vocal mastering preset"
            className="grid grid-cols-2 gap-1.5"
          >
            {MASTERING_PRESETS.map((preset) => {
              const selected = masteringPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={preset.description}
                  onClick={() => onMasteringPresetChange(preset.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'border-blue-700 bg-blue-700/6 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">
                    {language === 'zh' ? preset.zhLabel : preset.label}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">{preset.description}</div>
                </button>
              );
            })}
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
            {activeClone && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/75 border border-blue-200 text-[11px] text-blue-950">
                <span className="font-medium">
                  Cloned DNA · {activeClone.name} ({activeClone.dna.fundamentalHz} Hz ·{' '}
                  {activeClone.dna.registerLabel})
                </span>
                <button
                  type="button"
                  onClick={() => onSelectClonedVoice(null)}
                  className="font-semibold underline underline-offset-2 text-blue-800 hover:text-blue-950 whitespace-nowrap"
                >
                  Exit Clone
                </button>
              </div>
            )}

            {!activeClone && (generationMode === 'offline' || isBundledOfflineVoice(voiceName)) && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] ${
                  generationMode === 'offline'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-blue-50/70 border-blue-200 text-blue-900'
                }`}
              >
                <span className="font-medium">
                  {getVoiceProfile(voiceName).name} ({language === 'zh' ? '中文' : 'EN'} ·{' '}
                  {generationMode === 'offline'
                    ? isMatchedBundledOfflineClip
                      ? 'Bundled Offline Clip'
                      : hasOfflineNeuralEngine
                        ? 'Offline Neural Engine (F5-TTS)'
                        : 'Offline Local Speech'
                    : 'Cloud Gemini TTS'}
                  )
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onGenerationModeChange(generationMode === 'offline' ? 'online' : 'offline')
                    }
                    className={`font-semibold underline underline-offset-2 whitespace-nowrap ${
                      generationMode === 'offline'
                        ? 'text-emerald-800 hover:text-emerald-950'
                        : 'text-blue-800 hover:text-blue-950'
                    }`}
                  >
                    {generationMode === 'offline' ? 'Switch to Cloud' : 'Use Offline Studio'}
                  </button>
                  {generationMode === 'offline' && isBundledOfflineVoice(voiceName) && (
                    <button
                      type="button"
                      onClick={handleLoadOfflineStyleSample}
                      className="font-semibold underline underline-offset-2 text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                    >
                      Load Style Sample
                    </button>
                  )}
                </div>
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
              className={`w-full min-h-[44px] px-5 py-2.5 rounded-lg text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                generationMode === 'offline'
                  ? 'bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-400'
                  : 'bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {generationMode === 'offline'
                      ? 'Synthesizing Offline...'
                      : 'Synthesizing Audio...'}
                  </span>
                </>
              ) : (
                <span>
                  {generationMode === 'offline'
                    ? activeClone
                      ? `Generate Offline Audio (${activeClone.name})`
                      : `Generate Offline Audio (${getVoiceProfile(voiceName).name})`
                    : activeClone
                      ? `Generate Cloud Audio (${activeClone.name})`
                      : `Generate Cloud Audio (${getVoiceProfile(voiceName).name})`}
                </span>
              )}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
