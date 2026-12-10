import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, Home, Plus } from 'lucide-react';
import { LandingPage, type LandingLaunchPreset } from './components/LandingPage';
import { ProjectsDashboard } from './components/ProjectsDashboard';
import { SettingsView } from './components/SettingsView';
import { SidebarNav } from './components/SidebarNav';
import { StudioView } from './components/StudioView';
import { VoiceClonerModal } from './components/VoiceClonerModal';
import { VoiceRecorderPanel } from './components/VoiceRecorderPanel';
import { VoicesDirectory } from './components/VoicesDirectory';
import {
  SAMPLE_SCRIPTS,
  type AppTab,
  type ExportFormat,
  type LanguageCode,
  type MasteringPresetId,
  type NarratorStyleId,
  type ProjectWithAudio,
  type VoiceName,
} from './types/audio';
import {
  clearClientApiKey,
  loadClientApiKey,
  saveClientApiKey,
} from './utils/apiKeyStore';
import {
  autoTagScriptApi,
  fetchBackendStatus,
  generateSpeechApi,
  translateScriptApi,
} from './utils/studioApiClient';
import {
  base64ToUint8Array,
  computeWaveformPeaks,
  decodeWav,
  generateSeedDemoWav,
  uint8ArrayToBase64,
} from './utils/audioProcessing';
import {
  buildVoJobManifest,
  parseImportedDriveArtifact,
  triggerVoJobDownload,
} from './utils/driveJobBridge';
import type { AutoTagIntensity } from './utils/expressionTags';
import {
  findMatchingOfflineStyleClip,
  getOfflineStyleClip,
  isBundledOfflineVoice,
  loadOfflineStyleWavBytes,
} from './utils/offlineTts';
import {
  analyzeScript,
  resolveTranslationDirection,
  shouldAutoTranslateOnSwitch,
  summarizeProjects,
} from './utils/projectLogic';
import {
  deleteProjectById,
  loadAllProjects,
  saveProject,
} from './utils/projectStore';
import {
  applyThemeToDocument,
  DEFAULT_THEME,
  loadSavedTheme,
  saveThemePreferences,
  type AccentPresetId,
  type FontPresetId,
  type ThemePreferences,
} from './utils/themeConfig';
import {
  deleteClonedVoice,
  loadClonedVoices,
  saveClonedVoice,
  type ClonedVoiceRecord,
} from './utils/voiceCloner';
import { runWithViewTransition } from './utils/modernWeb';

const INITIAL_SAMPLE = SAMPLE_SCRIPTS.en[1]; // Matches initial seeded documentary project

const HASH_TAB_SET = new Set<AppTab>(['studio', 'projects', 'voices', 'settings']);

function parseRouteFromHash(): { showLanding: boolean; tab: AppTab } {
  if (typeof window === 'undefined') {
    return { showLanding: true, tab: 'studio' };
  }
  const raw = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (HASH_TAB_SET.has(raw as AppTab)) {
    return { showLanding: false, tab: raw as AppTab };
  }
  return { showLanding: true, tab: 'studio' };
}

function getInitialGenerationMode(): 'offline' | 'online' {
  try {
    const saved = localStorage.getItem('aveslution_voice_generation_mode');
    if (saved === 'offline' || saved === 'online') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'offline';
}

export default function App() {
  const initialRoute = parseRouteFromHash();
  const [showLanding, setShowLanding] = useState<boolean>(initialRoute.showLanding);
  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.tab);
  const [projects, setProjects] = useState<ProjectWithAudio[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [isRecorderOpen, setIsRecorderOpen] = useState(false);

  const [generationMode, setGenerationMode] = useState<'offline' | 'online'>(() =>
    getInitialGenerationMode()
  );

  // Studio Form State
  const [title, setTitle] = useState(INITIAL_SAMPLE.title);
  const [text, setText] = useState(INITIAL_SAMPLE.text);
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [voiceName, setVoiceName] = useState<VoiceName>(() =>
    getInitialGenerationMode() === 'offline' ? 'OfflineQuentin' : INITIAL_SAMPLE.voiceName
  );
  const [styleId, setStyleId] = useState<NarratorStyleId>(INITIAL_SAMPLE.styleId);
  const [customNote, setCustomNote] = useState('');
  const [speed, setSpeed] = useState<number>(1.0);
  const [pitchSemitones, setPitchSemitones] = useState<number>(0);
  const [masteringPreset, setMasteringPreset] = useState<MasteringPresetId>('studio');
  const [preferredFormat, setPreferredFormat] = useState<ExportFormat>('mp3');

  const [clonedVoices, setClonedVoices] = useState<ClonedVoiceRecord[]>([]);
  const [activeClonedVoiceId, setActiveClonedVoiceId] = useState<string | null>(null);
  const [isClonerOpen, setIsClonerOpen] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [compareCandidateId, setCompareCandidateId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [autoTranslate, setAutoTranslate] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aveslution_voice_auto_translate') !== 'false';
    } catch {
      return true;
    }
  });
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [lastTranslationUndo, setLastTranslationUndo] = useState<{
    text: string;
    title: string;
    language: LanguageCode;
  } | null>(null);
  const [isAutoTagging, setIsAutoTagging] = useState(false);
  const [autoTagError, setAutoTagError] = useState<string | null>(null);
  const [lastAutoTagUndo, setLastAutoTagUndo] = useState<string | null>(null);

  const [theme, setTheme] = useState<ThemePreferences>(() => loadSavedTheme());
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [isStaticWebMode, setIsStaticWebMode] = useState(false);
  const [clientApiKey, setClientApiKey] = useState<string>(() => loadClientApiKey());
  const [offlineVoices, setOfflineVoices] = useState<VoiceName[]>([
    'OfflineQuentin',
    'OfflineFemale',
    'OfflineMale',
    'ElderMan',
  ]);
  const [hasOfflineNeuralEngine, setHasOfflineNeuralEngine] = useState(false);
  const [preferOfflineArthur, setPreferOfflineArthur] = useState(true);
  const hasApiKey = hasServerApiKey || clientApiKey.trim().length > 0;

  useEffect(() => {
    applyThemeToDocument(theme, showLanding);
    saveThemePreferences(theme);
  }, [theme, showLanding]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab, showLanding]);

  const lastProgrammaticHashRef = useRef<string | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      const currentHash = window.location.hash;
      if (lastProgrammaticHashRef.current && currentHash === lastProgrammaticHashRef.current) {
        lastProgrammaticHashRef.current = null;
        return;
      }
      const next = parseRouteFromHash();
      runWithViewTransition(() => {
        setShowLanding(next.showLanding);
        setActiveTab(next.tab);
      });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleSelectTab = (tab: AppTab) => {
    const targetHash = `#${tab}`;
    if (typeof window !== 'undefined' && window.location.hash !== targetHash) {
      lastProgrammaticHashRef.current = targetHash;
      window.location.hash = targetHash;
    }
    runWithViewTransition(() => {
      setShowLanding(false);
      setActiveTab(tab);
    });
  };

  const handleGoHome = () => {
    if (typeof window !== 'undefined' && window.location.hash !== '#home') {
      lastProgrammaticHashRef.current = '#home';
      window.location.hash = '#home';
    }
    runWithViewTransition(() => {
      setShowLanding(true);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleLaunchStudio = (preset?: LandingLaunchPreset) => {
    if (preset) {
      setActiveClonedVoiceId(null);
      const nextLang = preset.language ?? language;
      const nextStyle = preset.styleId ?? styleId;
      if (preset.language) {
        setLanguage(preset.language);
      }
      if (preset.styleId) {
        setStyleId(preset.styleId);
      }
      if (preset.voiceName) {
        setVoiceName(preset.voiceName);
        if (isBundledOfflineVoice(preset.voiceName)) {
          if (preset.loadSampleText) {
            const clip = getOfflineStyleClip(nextLang, nextStyle, preset.voiceName);
            setTitle(clip.title);
            setText(clip.text);
          }
          if (!hasApiKey) {
            handleGenerationModeChange('offline');
          }
        } else {
          handleGenerationModeChange('online');
        }
      }
      setValidationError(null);
      setGenerationError(null);
      setTranslationError(null);
    }
    handleSelectTab(preset?.tab ?? 'studio');
  };

  useEffect(() => {
    let mounted = true;
    fetchBackendStatus()
      .then((status) => {
        if (!mounted) return;
        setIsStaticWebMode(!status.backendAvailable);
        setHasServerApiKey(status.hasServerApiKey);
        setHasOfflineNeuralEngine(status.hasOfflineNeuralEngine);
        setOfflineVoices(status.offlineVoices);
      })
      .catch(() => {
        if (mounted) setIsStaticWebMode(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveClientApiKey = (nextKey: string) => {
    const trimmed = nextKey.trim();
    saveClientApiKey(trimmed);
    setClientApiKey(trimmed);
  };

  const handleGenerationModeChange = (mode: 'offline' | 'online') => {
    setGenerationMode(mode);
    setValidationError(null);
    setGenerationError(null);
    setTranslationError(null);
    setAutoTagError(null);
    try {
      localStorage.setItem('aveslution_voice_generation_mode', mode);
    } catch {
      // Ignore storage errors
    }

    if (mode === 'offline') {
      setActiveClonedVoiceId(null);
      setPreferOfflineArthur(true);
      const offlineSet = new Set(offlineVoices);
      if (!offlineSet.has(voiceName) && !isBundledOfflineVoice(voiceName)) {
        setVoiceName(offlineVoices.includes('OfflineQuentin') ? 'OfflineQuentin' : offlineVoices[0] ?? 'OfflineQuentin');
      }
    } else {
      setPreferOfflineArthur(false);
    }
  };

  const handleClearClientApiKey = () => {
    clearClientApiKey();
    setClientApiKey('');
  };

  const handleAccentChange = (accentId: AccentPresetId) => {
    setTheme((prev) => ({ ...prev, accentId }));
  };

  const handleFontChange = (fontId: FontPresetId) => {
    setTheme((prev) => ({ ...prev, fontId }));
  };

  const handleResetTheme = () => {
    setTheme({ ...DEFAULT_THEME });
  };

  useEffect(() => {
    let mounted = true;
    loadAllProjects()
      .then((loaded) => {
        if (!mounted) return;
        const sorted = [...loaded].sort((a, b) => b.createdAt - a.createdAt);
        setProjects(sorted);
        if (sorted.length > 0) {
          const latest = sorted[0];
          setActiveProjectId(latest.id);
          setTitle(latest.title);
          setText(latest.text);
          setLanguage(latest.language);
          if (
            getInitialGenerationMode() === 'offline' &&
            !isBundledOfflineVoice(latest.voiceName)
          ) {
            setVoiceName('OfflineQuentin');
          } else {
            setVoiceName(latest.voiceName);
          }
          setStyleId(latest.styleId);
          setCustomNote(latest.customNote ?? '');
          setSpeed(latest.speed);
          setPitchSemitones(latest.pitchSemitones);
          setPreferredFormat(latest.preferredFormat);
          if (sorted.length > 1) {
            setCompareCandidateId(sorted[1].id);
          }
        }
      })
      .finally(() => {
        if (mounted) setIsLoadingProjects(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    loadClonedVoices().then((loaded) => {
      if (mounted) setClonedVoices(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveClonedVoice = async (record: ClonedVoiceRecord) => {
    await saveClonedVoice(record);
    setClonedVoices((prev) => [record, ...prev.filter((c) => c.id !== record.id)]);
    handleGenerationModeChange('online');
    setActiveClonedVoiceId(record.id);
    setVoiceName(record.baseStudioVoice);
    setMasteringPreset(record.dna.recommendedMastering);
    setPitchSemitones(record.dna.recommendedPitchShift);
    setValidationError(null);
    setGenerationError(null);
    handleSelectTab('studio');
  };

  const handleSelectClonedVoice = (id: string | null) => {
    if (id) {
      handleGenerationModeChange('online');
    }
    setActiveClonedVoiceId(id);
    if (!id) return;
    const match = clonedVoices.find((c) => c.id === id);
    if (match) {
      setVoiceName(match.baseStudioVoice);
      setMasteringPreset(match.dna.recommendedMastering);
      setPitchSemitones(match.dna.recommendedPitchShift);
    }
  };

  const handleDeleteClonedVoice = async (id: string) => {
    setClonedVoices((prev) => prev.filter((c) => c.id !== id));
    if (activeClonedVoiceId === id) {
      setActiveClonedVoiceId(null);
    }
    await deleteClonedVoice(id);
  };

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const summary = useMemo(() => summarizeProjects(projects), [projects]);

  const handleNewProject = () => {
    setTitle('');
    setText('');
    setCustomNote('');
    setSpeed(1.0);
    setPitchSemitones(0);
    setValidationError(null);
    setGenerationError(null);
    setTranslationError(null);
    setLastTranslationUndo(null);
    setAutoTagError(null);
    setLastAutoTagUndo(null);
    setActiveProjectId(null);
    handleSelectTab('studio');
  };

  const handleToggleAutoTranslate = (next: boolean) => {
    setAutoTranslate(next);
    try {
      localStorage.setItem('aveslution_voice_auto_translate', String(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleTranslateScript = async (
    targetLangOverride?: LanguageCode,
    sourceLangOverride?: LanguageCode
  ) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setValidationError(
        language === 'zh'
          ? '请先输入需要翻译的文稿。'
          : 'Please enter a script before translating.'
      );
      return;
    }

    const fallbackDirection = resolveTranslationDirection(trimmed, language);
    const sourceLanguage = sourceLangOverride ?? fallbackDirection.sourceLanguage;
    const targetLanguage = targetLangOverride ?? fallbackDirection.targetLanguage;

    if (sourceLanguage === targetLanguage) {
      setLanguage(targetLanguage);
      return;
    }

    const snapshot = { text, title, language };
    setValidationError(null);
    setTranslationError(null);
    setIsTranslating(true);

    try {
      const payload = await translateScriptApi({
        text: trimmed,
        title: title.trim() || undefined,
        sourceLanguage,
        targetLanguage,
        clientApiKey,
      });

      setLastTranslationUndo(snapshot);
      setText(payload.translatedText);
      if (payload.translatedTitle) {
        setTitle(payload.translatedTitle);
      }
      setLanguage(targetLanguage);
    } catch (err) {
      setTranslationError(
        err instanceof Error
          ? err.message
          : 'Unable to translate script right now. Please try again.'
      );
    } finally {
      setIsTranslating(false);
    }
  };

  const handleUndoTranslation = () => {
    if (!lastTranslationUndo) return;
    setText(lastTranslationUndo.text);
    setTitle(lastTranslationUndo.title);
    setLanguage(lastTranslationUndo.language);
    setLastTranslationUndo(null);
    setTranslationError(null);
  };

  const handleAutoTag = async (intensity: AutoTagIntensity) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setValidationError(
        language === 'zh'
          ? '请先输入文稿，再使用自动标注语气功能。'
          : 'Please enter a script before running Auto-tag.'
      );
      return;
    }

    const previousText = text;
    setValidationError(null);
    setAutoTagError(null);
    setIsAutoTagging(true);

    try {
      const preferOfflineTagging =
        generationMode === 'offline' ||
        !hasApiKey ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);

      const payload = await autoTagScriptApi({
        text: trimmed,
        language,
        styleId,
        intensity,
        preferOffline: preferOfflineTagging,
        clientApiKey,
      });
      setLastAutoTagUndo(previousText);
      setText(payload.taggedText);
    } catch (err) {
      setAutoTagError(
        err instanceof Error
          ? err.message
          : 'Unable to auto-tag script right now. Please try again.'
      );
    } finally {
      setIsAutoTagging(false);
    }
  };

  const handleUndoAutoTag = () => {
    if (lastAutoTagUndo === null) return;
    setText(lastAutoTagUndo);
    setLastAutoTagUndo(null);
    setAutoTagError(null);
  };

  const handleLanguageChange = (nextLang: LanguageCode) => {
    if (nextLang === language || isTranslating) return;
    setValidationError(null);
    setTranslationError(null);

    if (
      generationMode === 'online' &&
      shouldAutoTranslateOnSwitch({
        autoTranslate,
        text,
        currentLang: language,
        nextLang,
      })
    ) {
      void handleTranslateScript(nextLang, language);
      return;
    }

    setLanguage(nextLang);
    setLastTranslationUndo(null);
    // If auto-translate is off (or in Offline Mode) and current text matches a built-in sample of the other language, swap cleanly
    if (!autoTranslate || generationMode === 'offline') {
      const otherLang: LanguageCode = nextLang === 'en' ? 'zh' : 'en';
      const matchedSample = SAMPLE_SCRIPTS[otherLang].some(
        (s) => s.text.trim() === text.trim()
      );
      if (matchedSample) {
        const nextSample = SAMPLE_SCRIPTS[nextLang][0];
        setTitle(nextSample.title);
        setText(nextSample.text);
        if (
          generationMode === 'online' ||
          isBundledOfflineVoice(nextSample.voiceName) ||
          offlineVoices.includes(nextSample.voiceName)
        ) {
          setVoiceName(nextSample.voiceName);
        }
        setStyleId(nextSample.styleId);
      }
    }
  };

  const handleGenerate = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setValidationError(
        language === 'zh'
          ? '请先输入需要转换的中文或英文文稿。'
          : 'Please enter a script before generating audio.'
      );
      return;
    }

    setValidationError(null);
    setGenerationError(null);
    setIsGenerating(true);

    try {
      const now = Date.now();
      const computedTitle =
        title.trim() ||
        trimmed.slice(0, 36).trim() + (trimmed.length > 36 ? '...' : '');

      const activeClone = activeClonedVoiceId
        ? clonedVoices.find((c) => c.id === activeClonedVoiceId) ?? null
        : null;

      // Smart Hybrid Routing for Bundled Offline Voices (Quentin, Clara, Miles):
      // 1) Bundled style scripts run 100% offline instantly from static WAVs.
      // 2) Custom scripts run locally on the F5-TTS neural engine whenever offline engine is active & preferred,
      //    falling back to Gemini Cloud when cloud mode is selected, or Web Speech when no neural engine/key exists.
      if (!activeClone && isBundledOfflineVoice(voiceName)) {
        const matchedClip = findMatchingOfflineStyleClip(
          trimmed,
          language,
          styleId,
          voiceName
        );
        const preferLocalNeuralNow =
          hasOfflineNeuralEngine &&
          (generationMode === 'offline' ||
            !hasApiKey ||
            preferOfflineArthur ||
            (typeof navigator !== 'undefined' && navigator.onLine === false));

        if (matchedClip || (generationMode === 'offline' && !hasOfflineNeuralEngine) || (!hasApiKey && !hasOfflineNeuralEngine)) {
          let wavBytes: Uint8Array;
          let durationSec: number;
          let sampleRate: number;
          let waveformPeaks: number[];
          let offlineSpeechOnly = false;

          if (matchedClip) {
            wavBytes = await loadOfflineStyleWavBytes(language, styleId, voiceName);
            const decoded = decodeWav(wavBytes);
            durationSec = decoded.durationSec;
            sampleRate = decoded.sampleRate;
            waveformPeaks = computeWaveformPeaks(decoded.samples, 56);
          } else {
            const stats = analyzeScript(trimmed, language, speed);
            const estDur = Math.max(2, stats.estimatedDurationSec);
            const placeholder = generateSeedDemoWav(language === 'zh' ? 'zh-story' : 'en-doc');
            wavBytes = placeholder.wavBytes;
            durationSec = estDur;
            sampleRate = placeholder.sampleRate;
            waveformPeaks = placeholder.waveformPeaks;
            offlineSpeechOnly = true;
          }

          const newProject: ProjectWithAudio = {
            id: `offline-${now}-${Math.random().toString(36).slice(2, 7)}`,
            title: computedTitle,
            text: trimmed,
            language,
            voiceName,
            styleId,
            customNote: customNote.trim() || undefined,
            speed,
            pitchSemitones,
            preferredFormat,
            source: 'generated',
            durationSec,
            sampleRate,
            waveformPeaks,
            favorite: false,
            createdAt: now,
            updatedAt: now,
            offlineSpeechOnly,
            wavBytes,
          };

          if (activeProjectId) {
            setCompareCandidateId(activeProjectId);
          }
          await saveProject(newProject);
          setProjects((prev) => [newProject, ...prev]);
          setActiveProjectId(newProject.id);
          if (!title.trim()) {
            setTitle(computedTitle);
          }
          return;
        }

        if (preferLocalNeuralNow) {
          // Proceed directly to /api/tts/generate with preferOffline: true
        }
      }

      // Cloned voice offline fallback when neither Gemini API key nor local neural F5-TTS is available
      const canZeroShotCloneOfflineEarly = Boolean(
        activeClone && activeClone.referenceWavBytes.byteLength > 44 && hasOfflineNeuralEngine
      );
      if (activeClone && !hasApiKey && !canZeroShotCloneOfflineEarly) {
        const stats = analyzeScript(trimmed, language, speed);
        const estDur = Math.max(2, stats.estimatedDurationSec);
        const placeholder = generateSeedDemoWav(language === 'zh' ? 'zh-story' : 'en-doc');
        const newProject: ProjectWithAudio = {
          id: `clone-offline-${now}-${Math.random().toString(36).slice(2, 7)}`,
          title: computedTitle,
          text: trimmed,
          language,
          voiceName: activeClone.baseStudioVoice,
          styleId,
          customNote: customNote.trim() || undefined,
          speed,
          pitchSemitones,
          preferredFormat,
          source: 'generated',
          durationSec: estDur,
          sampleRate: placeholder.sampleRate,
          waveformPeaks: placeholder.waveformPeaks,
          favorite: false,
          createdAt: now,
          updatedAt: now,
          offlineSpeechOnly: true,
          wavBytes: placeholder.wavBytes,
        };
        if (activeProjectId) {
          setCompareCandidateId(activeProjectId);
        }
        await saveProject(newProject);
        setProjects((prev) => [newProject, ...prev]);
        setActiveProjectId(newProject.id);
        if (!title.trim()) {
          setTitle(computedTitle);
        }
        return;
      }

      const targetVoiceName: VoiceName = activeClone ? activeClone.baseStudioVoice : voiceName;
      const customPersona = activeClone
        ? language === 'zh'
          ? activeClone.dna.directorPersonaZh
          : activeClone.dna.directorPersonaEn
        : undefined;

      const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const canZeroShotCloneOffline = Boolean(
        activeClone && activeClone.referenceWavBytes.byteLength > 44 && hasOfflineNeuralEngine
      );
      const preferOfflineGeneration =
        ((!activeClone &&
          ((targetVoiceName === 'ElderMan' && offlineVoices.includes('ElderMan')) ||
            (isBundledOfflineVoice(targetVoiceName) && hasOfflineNeuralEngine))) ||
          canZeroShotCloneOffline) &&
        (generationMode === 'offline' || !hasApiKey || preferOfflineArthur || isBrowserOffline);

      const payload = await generateSpeechApi({
        text: trimmed,
        language,
        voiceName: targetVoiceName,
        styleId,
        customNote: customNote.trim() || undefined,
        customPersona,
        customRefWavBase64:
          canZeroShotCloneOffline && activeClone
            ? uint8ArrayToBase64(activeClone.referenceWavBytes)
            : undefined,
        customRefText:
          canZeroShotCloneOffline && activeClone ? activeClone.referenceTranscript : undefined,
        preferOffline: preferOfflineGeneration,
        clientApiKey,
      });

      const wavBytes = base64ToUint8Array(payload.audioBase64);
      const decoded = decodeWav(wavBytes);
      const waveformPeaks = computeWaveformPeaks(decoded.samples, 56);

      const newProject: ProjectWithAudio = {
        id: `tts-${now}-${Math.random().toString(36).slice(2, 7)}`,
        title: computedTitle,
        text: trimmed,
        language,
        voiceName: targetVoiceName,
        styleId,
        customNote: customNote.trim() || undefined,
        speed,
        pitchSemitones,
        preferredFormat,
        source: 'generated',
        durationSec: decoded.durationSec,
        sampleRate: decoded.sampleRate,
        waveformPeaks,
        favorite: false,
        createdAt: now,
        updatedAt: now,
        wavBytes,
      };

      // Remember previous take for immediate 1-click A/B Compare
      if (activeProjectId) {
        setCompareCandidateId(activeProjectId);
      }

      await saveProject(newProject);
      setProjects((prev) => [newProject, ...prev]);
      setActiveProjectId(newProject.id);
      if (!title.trim()) {
        setTitle(computedTitle);
      }
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Unable to generate speech right now. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveRecording = async (recording: ProjectWithAudio) => {
    if (activeProjectId) setCompareCandidateId(activeProjectId);
    await saveProject(recording);
    setProjects((prev) => [recording, ...prev]);
    setActiveProjectId(recording.id);
  };

  const handleCreateMasterProject = async (masterProject: ProjectWithAudio) => {
    if (activeProjectId) setCompareCandidateId(activeProjectId);
    await saveProject(masterProject);
    setProjects((prev) => [masterProject, ...prev]);
    setActiveProjectId(masterProject.id);
    setTitle(masterProject.title);
    setText(masterProject.text);
    setSpeed(1.0);
    setPitchSemitones(0);
    setValidationError(null);
    setGenerationError(null);
  };

  const handleOpenInStudio = (project: ProjectWithAudio) => {
    const isOfflineSupportedVoice =
      isBundledOfflineVoice(project.voiceName) || offlineVoices.includes(project.voiceName);
    if (generationMode === 'offline' && !isOfflineSupportedVoice) {
      handleGenerationModeChange('online');
    }
    setTitle(project.title);
    setText(project.text);
    setLanguage(project.language);
    setVoiceName(project.voiceName);
    setActiveClonedVoiceId(null);
    setStyleId(project.styleId);
    setCustomNote(project.customNote ?? '');
    setSpeed(project.speed);
    setPitchSemitones(project.pitchSemitones);
    setPreferredFormat(project.preferredFormat);
    setActiveProjectId(project.id);
    setValidationError(null);
    setGenerationError(null);
    setTranslationError(null);
    setLastTranslationUndo(null);
    setAutoTagError(null);
    setLastAutoTagUndo(null);
    handleSelectTab('studio');
  };

  const handleSaveSpeedPitch = async (
    projectId: string,
    nextSpeed: number,
    nextPitch: number,
    newDurationSec: number
  ) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const updated: ProjectWithAudio = {
      ...target,
      speed: nextSpeed,
      pitchSemitones: nextPitch,
      durationSec: newDurationSec,
      updatedAt: Date.now(),
    };
    setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
    await saveProject(updated);
  };

  const handleToggleFavorite = async (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const updated: ProjectWithAudio = {
      ...target,
      favorite: !target.favorite,
      updatedAt: Date.now(),
    };
    setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
    await saveProject(updated);
  };

  const handleRenameProject = async (id: string, nextTitle: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    const updated: ProjectWithAudio = {
      ...target,
      title: nextTitle,
      updatedAt: Date.now(),
    };
    setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
    if (activeProjectId === id) {
      setTitle(nextTitle);
    }
    await saveProject(updated);
  };

  const handleDuplicateProject = async (sourceProject: ProjectWithAudio) => {
    const now = Date.now();
    const copyBytes = new Uint8Array(sourceProject.wavBytes.byteLength);
    copyBytes.set(sourceProject.wavBytes);

    const copy: ProjectWithAudio = {
      ...sourceProject,
      id: `copy-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: `${sourceProject.title} (Copy)`,
      favorite: false,
      isDemoSeed: false,
      createdAt: now,
      updatedAt: now,
      wavBytes: copyBytes,
    };
    await saveProject(copy);
    setProjects((prev) => [copy, ...prev]);
  };

  const handleDeleteProject = async (id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId(null);
    }
    await deleteProjectById(id);
  };

  const handleExportVoJob = (targetLufs: -16 | -14 = -16): string => {
    const activeClone = activeClonedVoiceId
      ? clonedVoices.find((c) => c.id === activeClonedVoiceId) ?? null
      : null;
    const manifest = buildVoJobManifest({
      title: title.trim() || 'Studio Voiceover Job',
      script: text.trim() || SAMPLE_SCRIPTS[language][0].text,
      language,
      voiceName,
      styleId,
      speed,
      pitchSemitones,
      masteringPreset,
      targetLufs,
      activeClone,
    });
    return triggerVoJobDownload(manifest);
  };

  const handleImportDriveArtifact = async (file: File): Promise<string> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await parseImportedDriveArtifact(bytes, file.name, preferredFormat);
    if (result.kind === 'project') {
      if (activeProjectId) {
        setCompareCandidateId(activeProjectId);
      }
      await saveProject(result.project);
      setProjects((prev) => [result.project, ...prev]);
      setActiveProjectId(result.project.id);
      setActiveClonedVoiceId(null);
      setTitle(result.project.title);
      setText(result.project.text);
      setLanguage(result.project.language);
      setVoiceName(result.project.voiceName);
      setStyleId(result.project.styleId);
      setSpeed(1.0);
      setPitchSemitones(0);
      if (!isBundledOfflineVoice(result.project.voiceName)) {
        setGenerationMode('online');
      }
      handleSelectTab('studio');
      const engineLabel = result.engineUsed ? ` (${result.engineUsed})` : '';
      return `Imported "${result.project.title}"${engineLabel} · ${result.cueCount} aligned cue${result.cueCount === 1 ? '' : 's'}.`;
    }

    setActiveClonedVoiceId(null);
    setTitle(result.job.title);
    setText(result.job.script);
    setLanguage(result.job.language);
    setVoiceName(result.job.voiceName);
    setStyleId(result.job.styleId);
    setSpeed(result.job.speed);
    setPitchSemitones(result.job.pitchSemitones);
    setMasteringPreset(result.job.masteringPreset);
    if (!isBundledOfflineVoice(result.job.voiceName)) {
      setGenerationMode('online');
    }
    handleSelectTab('studio');
    return `Loaded VO job "${result.job.title}" into Studio.`;
  };

  const headerInfo: Record<AppTab, { title: string; subtitle: string }> = {
    studio: {
      title: 'Text to Audio Studio',
      subtitle: 'Synthesize English and Chinese narration, adjust speed and pitch, and export.',
    },
    projects: {
      title: 'Audio Projects & Recordings',
      subtitle: 'Play, organize, rename, and export saved voiceovers and microphone takes.',
    },
    voices: {
      title: 'Voices & Narrator Styles',
      subtitle: 'Audition natural English and Mandarin voices and expressive delivery modes.',
    },
    settings: {
      title: 'Workspace Settings & Branding',
      subtitle: 'Customize accent colors, font families, brand assets, and studio defaults.',
    },
  };

  if (showLanding) {
    return (
      <LandingPage
        onLaunchStudio={handleLaunchStudio}
        hasApiKey={hasApiKey}
        isStaticWebMode={isStaticWebMode}
        projectCount={projects.length}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col lg:flex-row">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onGoHome={handleGoHome}
        projectCount={projects.length}
        totalDurationSec={summary.totalDurationSec}
        hasApiKey={hasApiKey}
        onNewProject={handleNewProject}
        onToggleRecorder={() => {
          setIsRecorderOpen((prev) => {
            const next = !prev;
            if (next && typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return next;
          });
        }}
        isRecorderOpen={isRecorderOpen}
      />

      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-10">
        {/* Desktop Top Workspace Bar */}
        <header className="hidden lg:flex h-16 px-8 bg-white border-b border-slate-200/90 items-center justify-between gap-8 sticky top-0 z-20">
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              {headerInfo[activeTab].title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleGoHome}
              className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={handleNewProject}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Script</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
          {isStaticWebMode && (
            <div
              role="note"
              aria-label="Static web demo limitations notice"
              className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-amber-950 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs leading-relaxed">
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    Web Demo Mode — Fallback Sample Files Only (Install Required for Full Product)
                  </div>
                  <p className="text-amber-900/90">
                    You are viewing the online GitHub Pages demo. Offline voices here fall back to
                    pre-recorded sample files or basic browser speech and are <strong>not</strong>{' '}
                    the same as the real installed neural engine. To use AvESLuTion Voice as
                    intended, download and install the desktop app from GitHub Releases (or add
                    your own Gemini API key in Settings for online cloud voices).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 pl-6 md:pl-0">
                <a
                  href="https://github.com/avescheong/AvEsLution_Voice/releases/latest"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Desktop App</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleSelectTab('settings')}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/70 text-amber-950 text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  Open Settings (BYOK)
                </button>
              </div>
            </div>
          )}

          {/* Mobile Page Heading */}
          <div className="lg:hidden space-y-0.5">
            <h1 className="text-lg font-bold text-slate-900">
              {headerInfo[activeTab].title}
            </h1>
            <p className="text-xs text-slate-500">{headerInfo[activeTab].subtitle}</p>
          </div>

          {/* Expandable Microphone Voice Recorder */}
          {isRecorderOpen && (
            <VoiceRecorderPanel
              defaultLanguage={language}
              onSaveRecording={handleSaveRecording}
              onClose={() => setIsRecorderOpen(false)}
            />
          )}

          {activeTab === 'studio' && (
            <StudioView
              title={title}
              onTitleChange={setTitle}
              onTitleBlur={() => {
                const trimmed = title.trim();
                if (activeProject && trimmed && trimmed !== activeProject.title) {
                  void handleRenameProject(activeProject.id, trimmed);
                }
              }}
              text={text}
              onTextChange={(val) => {
                setText(val);
                if (validationError) setValidationError(null);
                if (translationError) setTranslationError(null);
                if (autoTagError) setAutoTagError(null);
                if (generationError) setGenerationError(null);
              }}
              language={language}
              onLanguageChange={handleLanguageChange}
              autoTranslate={autoTranslate}
              onAutoTranslateChange={handleToggleAutoTranslate}
              isTranslating={isTranslating}
              translationError={translationError}
              canUndoTranslation={lastTranslationUndo !== null}
              onTranslateScript={(target, source) => void handleTranslateScript(target, source)}
              onUndoTranslation={handleUndoTranslation}
              isAutoTagging={isAutoTagging}
              autoTagError={autoTagError}
              canUndoAutoTag={lastAutoTagUndo !== null}
              onAutoTag={(intensity) => void handleAutoTag(intensity)}
              onUndoAutoTag={handleUndoAutoTag}
              onDismissAutoTagUndo={() => setLastAutoTagUndo(null)}
              voiceName={voiceName}
              onVoiceChange={(nextVoice) => {
                setActiveClonedVoiceId(null);
                setVoiceName(nextVoice);
              }}
              clonedVoices={clonedVoices}
              activeClonedVoiceId={activeClonedVoiceId}
              onSelectClonedVoice={handleSelectClonedVoice}
              onDeleteClonedVoice={(id) => void handleDeleteClonedVoice(id)}
              onOpenCloner={() => setIsClonerOpen(true)}
              styleId={styleId}
              onStyleChange={setStyleId}
              customNote={customNote}
              onCustomNoteChange={setCustomNote}
              speed={speed}
              onSpeedChange={setSpeed}
              pitchSemitones={pitchSemitones}
              onPitchChange={setPitchSemitones}
              masteringPreset={masteringPreset}
              onMasteringPresetChange={setMasteringPreset}
              preferredFormat={preferredFormat}
              onFormatChange={setPreferredFormat}
              hasApiKey={hasApiKey}
              clientApiKey={clientApiKey}
              offlineVoices={offlineVoices}
              hasOfflineNeuralEngine={hasOfflineNeuralEngine}
              generationMode={generationMode}
              onGenerationModeChange={handleGenerationModeChange}
              preferOfflineArthur={preferOfflineArthur}
              onPreferOfflineArthurChange={setPreferOfflineArthur}
              onUseArthurOffline={() => {
                setActiveClonedVoiceId(null);
                setGenerationMode('offline');
                setVoiceName('ElderMan');
                setLanguage('en');
                setPreferOfflineArthur(true);
                setValidationError(null);
                setGenerationError(null);
                setTranslationError(null);
              }}
              onOpenSettings={() => handleSelectTab('settings')}
              onGenerate={handleGenerate}
              isGenerating={isGenerating}
              validationError={validationError}
              generationError={generationError}
              activeProject={activeProject}
              allProjects={projects}
              compareCandidateId={compareCandidateId}
              onSaveSpeedPitch={handleSaveSpeedPitch}
              onPromoteTake={handleOpenInStudio}
              onCreateMasterProject={handleCreateMasterProject}
              onExportVoJob={handleExportVoJob}
              onImportDriveArtifact={handleImportDriveArtifact}
              onApplySample={(sample) => {
                setTitle(sample.title);
                setText(sample.text);
                setActiveClonedVoiceId(null);
                if (
                  generationMode === 'online' ||
                  isBundledOfflineVoice(sample.voiceName) ||
                  offlineVoices.includes(sample.voiceName)
                ) {
                  setVoiceName(sample.voiceName);
                }
                setStyleId(sample.styleId);
                setValidationError(null);
                setTranslationError(null);
                setGenerationError(null);
                setLastTranslationUndo(null);
                setLastAutoTagUndo(null);
              }}
            />
          )}

          {activeTab === 'projects' &&
            (isLoadingProjects ? (
              <div className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-4">
                <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
                <div className="h-14 w-full bg-slate-100 rounded animate-pulse" />
                <div className="h-14 w-full bg-slate-100 rounded animate-pulse" />
              </div>
            ) : (
              <ProjectsDashboard
                projects={projects}
                preferredFormat={preferredFormat}
                onOpenInStudio={handleOpenInStudio}
                onToggleFavorite={handleToggleFavorite}
                onRenameProject={handleRenameProject}
                onDuplicateProject={handleDuplicateProject}
                onDeleteProject={handleDeleteProject}
                onNewProject={handleNewProject}
                onOpenRecorder={() => setIsRecorderOpen(true)}
              />
            ))}

          {activeTab === 'voices' && (
            <VoicesDirectory
              selectedLanguage={language}
              selectedVoice={voiceName}
              selectedStyle={styleId}
              hasApiKey={hasApiKey}
              clientApiKey={clientApiKey}
              offlineVoices={offlineVoices}
              clonedVoices={clonedVoices}
              activeClonedVoiceId={activeClonedVoiceId}
              onOpenCloner={() => setIsClonerOpen(true)}
              onUseClonedVoiceInStudio={(cloneId) => {
                handleSelectClonedVoice(cloneId);
                handleSelectTab('studio');
              }}
              onDeleteClonedVoice={(cloneId) => void handleDeleteClonedVoice(cloneId)}
              onUseVoiceInStudio={(nextVoice, nextLang, nextStyle) => {
                setActiveClonedVoiceId(null);
                const isOfflineSupported =
                  isBundledOfflineVoice(nextVoice) || offlineVoices.includes(nextVoice);
                if (!isOfflineSupported) {
                  handleGenerationModeChange('online');
                } else if (!hasApiKey) {
                  handleGenerationModeChange('offline');
                }
                setVoiceName(nextVoice);
                setLanguage(nextLang);
                setStyleId(nextStyle);
                handleSelectTab('studio');
              }}
              onUseStyleInStudio={(nextStyle) => {
                setStyleId(nextStyle);
                handleSelectTab('studio');
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              theme={theme}
              onAccentChange={handleAccentChange}
              onFontChange={handleFontChange}
              onResetTheme={handleResetTheme}
              autoTranslate={autoTranslate}
              onAutoTranslateChange={handleToggleAutoTranslate}
              preferredFormat={preferredFormat}
              onFormatChange={setPreferredFormat}
              hasServerApiKey={hasServerApiKey}
              isStaticWebMode={isStaticWebMode}
              clientApiKey={clientApiKey}
              offlineVoices={offlineVoices}
              onSaveClientApiKey={handleSaveClientApiKey}
              onClearClientApiKey={handleClearClientApiKey}
              onExportVoJob={handleExportVoJob}
              onImportDriveArtifact={handleImportDriveArtifact}
            />
          )}
        </main>
      </div>

      <VoiceClonerModal
        isOpen={isClonerOpen}
        onClose={() => setIsClonerOpen(false)}
        onSaveClone={handleSaveClonedVoice}
      />
    </div>
  );
}
