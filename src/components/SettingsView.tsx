import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FolderSync,
  KeyRound,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ExportFormat, VoiceName } from '../types/audio';
import { APP_VERSION } from '../utils/appVersion';
import {
  buildAveslutionIconSvg,
  buildAveslutionLockupSvg,
} from '../utils/brandLogo';
import { verifyGeminiApiKey } from '../utils/studioApiClient';
import {
  downloadOfflineVoicePack,
  downloadOfflineVoicesManifest,
  type ClientOfflinePackKey,
} from '../utils/offlinePackDownload';
import {
  ACCENT_PRESETS,
  DEFAULT_THEME,
  FONT_PRESETS,
  getAccentPreset,
  getFontPreset,
  type AccentPresetId,
  type FontPresetId,
  type ThemePreferences,
} from '../utils/themeConfig';

interface SettingsViewProps {
  theme: ThemePreferences;
  onAccentChange: (accentId: AccentPresetId) => void;
  onFontChange: (fontId: FontPresetId) => void;
  onResetTheme: () => void;
  autoTranslate: boolean;
  onAutoTranslateChange: (enabled: boolean) => void;
  preferredFormat: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  hasServerApiKey: boolean;
  isStaticWebMode?: boolean;
  clientApiKey: string;
  offlineVoices: VoiceName[];
  onSaveClientApiKey: (apiKey: string) => void;
  onClearClientApiKey: () => void;
  onExportVoJob?: (targetLufs?: -16 | -14) => string;
  onImportDriveArtifact?: (file: File) => Promise<string>;
}

const PREVIEW_WAVE_BARS = [
  0.28, 0.45, 0.72, 0.92, 0.64, 0.42, 0.85, 0.96, 0.68, 0.5, 0.78, 0.88, 0.56, 0.36, 0.62, 0.8,
  0.48, 0.3, 0.55, 0.74, 0.4, 0.25,
];

function triggerSvgDownload(svgMarkup: string, filename: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function triggerPngDownload(svgMarkup: string, filename: string, size = 1024): Promise<void> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not render PNG logo.'));
      img.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, size, size);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!pngBlob) throw new Error('Could not encode PNG.');
    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(pngUrl), 4000);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function SettingsView({
  theme,
  onAccentChange,
  onFontChange,
  onResetTheme,
  autoTranslate,
  onAutoTranslateChange,
  preferredFormat,
  onFormatChange,
  hasServerApiKey,
  isStaticWebMode = false,
  clientApiKey,
  offlineVoices,
  onSaveClientApiKey,
  onClearClientApiKey,
  onExportVoJob,
  onImportDriveArtifact,
}: SettingsViewProps) {
  const driveImportInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [bridgeTargetLufs, setBridgeTargetLufs] = useState<-16 | -14>(-16);
  const [isImportingBridge, setIsImportingBridge] = useState(false);
  const [bridgeNotice, setBridgeNotice] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [downloadingPack, setDownloadingPack] = useState<ClientOfflinePackKey | 'manifest' | null>(
    null
  );
  const [offlinePackNotice, setOfflinePackNotice] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState(clientApiKey);

  useEffect(() => {
    setApiKeyDraft(clientApiKey);
  }, [clientApiKey]);
  const [showKey, setShowKey] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const hasSavedClientKey = clientApiKey.trim().length > 0;

  const handleExportDriveJob = () => {
    if (!onExportVoJob) return;
    try {
      const filename = onExportVoJob(bridgeTargetLufs);
      setBridgeNotice({
        kind: 'success',
        message: `Exported ${filename} (${bridgeTargetLufs} LUFS) — drop into Drive 01_Inputs/ and run scripts/vo_cli.py.`,
      });
    } catch (err) {
      setBridgeNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to export VO job.',
      });
    }
  };

  const handleImportDrivePack = async (file: File | undefined) => {
    if (!file || !onImportDriveArtifact) return;
    setIsImportingBridge(true);
    setBridgeNotice(null);
    try {
      const summary = await onImportDriveArtifact(file);
      setBridgeNotice({ kind: 'success', message: summary });
    } catch (err) {
      setBridgeNotice({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not import that file. Select a vo_result_pack.zip, master_vo.wav, or vo_job.json.',
      });
    } finally {
      setIsImportingBridge(false);
    }
  };

  const handleSaveAndVerifyKey = async () => {
    const trimmed = apiKeyDraft.trim();
    if (!trimmed && !hasServerApiKey) {
      setKeyStatus({
        kind: 'error',
        message: 'Enter a Gemini API key first, or configure GEMINI_API_KEY in .env.',
      });
      return;
    }

    if (trimmed) {
      onSaveClientApiKey(trimmed);
    }

    setVerifyingKey(true);
    setKeyStatus(null);
    try {
      const payload = await verifyGeminiApiKey({
        apiKey: trimmed || undefined,
        clientApiKey: trimmed || clientApiKey,
      });
      setKeyStatus({
        kind: 'success',
        message:
          payload.source === 'env'
            ? 'Verified server .env Gemini API key — neural TTS and translation are ready.'
            : payload.source === 'browser-direct'
              ? 'Saved & verified Gemini API key directly from your browser — all 14 cloud voices, AI Auto-tag, and translation are ready.'
              : 'Saved & verified Gemini API key in browser storage — neural TTS and translation are ready.',
      });
    } catch (err) {
      setKeyStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to verify Gemini API key right now.',
      });
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleClearKey = () => {
    setApiKeyDraft('');
    onClearClientApiKey();
    setKeyStatus({
      kind: 'success',
      message: hasServerApiKey
        ? 'Cleared browser override key. Server .env key remains active.'
        : 'Cleared saved browser API key. Local DSP and browser previews remain available.',
    });
  };

  const activeAccent = getAccentPreset(theme.accentId);
  const activeFont = getFontPreset(theme.fontId);
  const isDefaultTheme =
    theme.accentId === DEFAULT_THEME.accentId && theme.fontId === DEFAULT_THEME.fontId;

  const handleDownloadIconSvg = () => {
    const svg = buildAveslutionIconSvg(activeAccent.highlightHex);
    triggerSvgDownload(svg, `aveslution-logo-${activeAccent.id}.svg`);
    setDownloadNotice(`Downloaded aveslution-logo-${activeAccent.id}.svg`);
  };

  const handleDownloadIconPng = async () => {
    try {
      const svg = buildAveslutionIconSvg(activeAccent.highlightHex);
      await triggerPngDownload(svg, `aveslution-logo-${activeAccent.id}-1024px.png`, 1024);
      setDownloadNotice(`Downloaded aveslution-logo-${activeAccent.id}-1024px.png`);
    } catch {
      setDownloadNotice('Could not export PNG logo in this browser.');
    }
  };

  const handleDownloadLockupSvg = () => {
    const svg = buildAveslutionLockupSvg(activeAccent.highlightHex, activeAccent.swatchHex);
    triggerSvgDownload(svg, `aveslution-voice-lockup-${activeAccent.id}.svg`);
    setDownloadNotice(`Downloaded aveslution-voice-lockup-${activeAccent.id}.svg`);
  };

  const handleDownloadOfflinePack = async (pack: ClientOfflinePackKey) => {
    setDownloadingPack(pack);
    setOfflinePackNotice(null);
    try {
      const result = await downloadOfflineVoicePack(pack);
      setOfflinePackNotice({
        kind: 'success',
        message: `Downloaded ${result.filename} (${result.sizeMb} MB).`,
      });
    } catch (err) {
      setOfflinePackNotice({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not package offline voices right now. Please try again.',
      });
    } finally {
      setDownloadingPack(null);
    }
  };

  const handleDownloadManifest = async () => {
    setDownloadingPack('manifest');
    setOfflinePackNotice(null);
    try {
      const filename = await downloadOfflineVoicesManifest();
      setOfflinePackNotice({
        kind: 'success',
        message: `Downloaded ${filename}.`,
      });
    } catch (err) {
      setOfflinePackNotice({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Could not download manifest.json right now.',
      });
    } finally {
      setDownloadingPack(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Gemini Speech & Translation Engine (API Key Management) */}
      <section
        id="gemini-api-settings"
        aria-label="Gemini API key configuration"
        className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Gemini Speech & Translation Engine
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  hasServerApiKey
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : hasSavedClientKey
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {hasServerApiKey
                  ? 'Server .env Key Active'
                  : hasSavedClientKey
                    ? 'Browser Key Saved'
                    : 'Key Not Configured'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Power neural English/Chinese voice synthesis and script translation. Stored locally in
              your browser or via <code className="font-mono text-[11px]">GEMINI_API_KEY</code> in{' '}
              <code className="font-mono text-[11px]">.env</code>.
            </p>
          </div>
        </div>

        {isStaticWebMode && (
          <div className="rounded-lg border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 space-y-1">
            <div className="font-semibold">
              Static Web Mode (GitHub Pages) — Bring Your Own Free Key
            </div>
            <p className="text-[11px] text-blue-800/90 leading-relaxed">
              You are running the zero-install browser edition. Your Gemini API key stays strictly
              in your browser&apos;s <code className="font-mono">localStorage</code> and connects
              directly to Google Gemini without passing through any third-party server.{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline underline-offset-2 hover:text-blue-950"
              >
                Get a free Gemini API key from Google AI Studio →
              </a>
            </p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <label htmlFor="gemini-api-key-input" className="sr-only">
              Gemini API Key
            </label>
            <KeyRound
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="gemini-api-key-input"
              type={showKey ? 'text' : 'password'}
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder={
                hasServerApiKey
                  ? 'Optional override (server .env key is already active)'
                  : 'Paste your Gemini API key (AIza...)'
              }
              autoComplete="off"
              className="w-full h-10 pl-9 pr-10 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-blue-700"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-700"
            >
              {showKey ? (
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSaveAndVerifyKey()}
              disabled={verifyingKey}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {verifyingKey ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Verifying...</span>
                </>
              ) : (
                <span>{apiKeyDraft.trim() ? 'Save & Verify Key' : 'Verify Active Key'}</span>
              )}
            </button>

            {(hasSavedClientKey || apiKeyDraft.trim().length > 0) && (
              <button
                type="button"
                onClick={handleClearKey}
                aria-label="Clear saved API key"
                className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {keyStatus && (
          <p
            role={keyStatus.kind === 'error' ? 'alert' : 'status'}
            className={`text-xs rounded-lg px-3.5 py-2.5 flex items-center gap-2 border ${
              keyStatus.kind === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {keyStatus.kind === 'success' ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{keyStatus.message}</span>
          </p>
        )}

        <div className="pt-3.5 border-t border-slate-100 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-slate-900">Permanent Offline Voice Assets: </span>
              <span className="text-slate-600">
                Quentin (Narrator &amp; Educator + Stems), Clara (Offline Female), Miles (Offline
                Male), &amp; Arthur (Old Man · Aged Baritone) — EN &amp; ZH, All 6 Styles
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              {offlineVoices.includes('ElderMan')
                ? 'Quentin, Clara, Miles & Arthur Ready (48 Clips + 16 EN/ZH Stems)'
                : 'Quentin, Clara & Miles Ready (36 Clips + 12 EN/ZH Stems)'}
            </span>
          </div>

          <div
            aria-label="Downloadable offline voice packs"
            className="flex flex-wrap items-center gap-2 pt-0.5"
          >
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadOfflinePack('all')}
              className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'all' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {downloadingPack === 'all' ? 'Packaging All Voices…' : 'All Offline Voices (.zip)'}
              </span>
            </button>
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadOfflinePack('quentin')}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'quentin' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Quentin Pack (.zip)</span>
            </button>
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadOfflinePack('clara')}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'clara' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Clara Pack (.zip)</span>
            </button>
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadOfflinePack('miles')}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'miles' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Miles Pack (.zip)</span>
            </button>
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadOfflinePack('arthur')}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'arthur' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Arthur Pack (.zip)</span>
            </button>
            <button
              type="button"
              disabled={downloadingPack !== null}
              onClick={() => void handleDownloadManifest()}
              className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {downloadingPack === 'manifest' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Manifest (.json)</span>
            </button>
          </div>

          {offlinePackNotice && (
            <p
              role="status"
              className={`text-[11px] font-medium flex items-center gap-1.5 ${
                offlinePackNotice.kind === 'error' ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {offlinePackNotice.kind === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{offlinePackNotice.message}</span>
            </p>
          )}
        </div>

        {/* Closed-Loop Google Drive & Headless CLI VO Bridge */}
        {onExportVoJob && onImportDriveArtifact && (
          <div
            aria-label="Closed-loop Drive VO bridge"
            className="pt-3.5 border-t border-slate-100 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                  <FolderSync className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  <span>Closed-Loop Drive &amp; Headless CLI Bridge</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Export your Studio script + cloned voice stem as{' '}
                  <code className="font-mono">vo_job.json</code> for{' '}
                  <code className="font-mono">01_Inputs/</code>, render with{' '}
                  <code className="font-mono">python3 scripts/vo_cli.py</code>, then import{' '}
                  <code className="font-mono">vo_result_pack.zip</code> back into your library.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setBridgeTargetLufs(-16)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    bridgeTargetLufs === -16
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  -16 LUFS (Podcast)
                </button>
                <button
                  type="button"
                  onClick={() => setBridgeTargetLufs(-14)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    bridgeTargetLufs === -14
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  -14 LUFS (Video)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDriveJob}
                className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export VO Job (.json)</span>
              </button>

              <input
                ref={driveImportInputRef}
                type="file"
                accept=".zip,.json,.wav,.mp3,application/zip,application/json,audio/wav,audio/mpeg"
                className="hidden"
                onChange={(e) => {
                  void handleImportDrivePack(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isImportingBridge}
                onClick={() => driveImportInputRef.current?.click()}
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {isImportingBridge ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isImportingBridge ? 'Importing Pack…' : 'Import Result Pack (.zip / .json)'}</span>
              </button>
            </div>

            {bridgeNotice && (
              <p
                role={bridgeNotice.kind === 'error' ? 'alert' : 'status'}
                className={`text-[11px] font-medium flex items-center gap-1.5 ${
                  bridgeNotice.kind === 'error' ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {bridgeNotice.kind === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{bridgeNotice.message}</span>
              </p>
            )}
          </div>
        )}
      </section>

      {/* Live Workspace Brand Preview & Logo Kit */}
      <section
        aria-label="Live brand preview"
        className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Live Workspace Brand Preview
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes apply instantly across Studio, Projects, Voices, and exported logo assets.
            </p>
          </div>

          {!isDefaultTheme && (
            <button
              type="button"
              onClick={onResetTheme}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Appearance</span>
            </button>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-[#F7F8FA] p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center gap-2.5">
              <svg
                viewBox="0 0 28 28"
                fill="none"
                className="w-8 h-8 shrink-0"
                aria-hidden="true"
              >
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
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  AvESLuTion
                </span>
                <span aria-hidden="true" className="h-4 w-px bg-slate-300 self-center" />
                <span className="text-sm font-semibold text-blue-700 tracking-tight">
                  Voice
                </span>
                <span className="font-mono text-[11px] font-medium text-slate-400 tracking-normal">
                  {APP_VERSION}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                Natural bilingual voiceovers, tailored to your brand
              </h3>
              <p className="text-xs text-slate-600">
                Active preset: <span className="font-semibold text-blue-800">{activeAccent.label}</span>
                <span aria-hidden="true"> · </span>
                <span>{activeFont.label} ({activeFont.pairingLabel})</span>
              </p>
            </div>
          </div>

          {/* Interactive Accent Preview Strip */}
          <div className="flex items-center gap-3 shrink-0 bg-white border border-slate-200/90 rounded-lg px-3.5 py-2.5">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-full bg-blue-700 text-white flex items-center justify-center shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </span>
            <div aria-hidden="true" className="flex items-center gap-[2px] w-28 h-7">
              {PREVIEW_WAVE_BARS.map((peak, idx) => (
                <span
                  key={idx}
                  className={`flex-1 rounded-full ${
                    idx < 10 ? 'bg-blue-700' : 'bg-slate-200'
                  }`}
                  style={{ height: `${Math.round(peak * 100)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Brand Logo Downloads */}
        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-900">AvESLuTion Brand Assets</div>
            <div className="text-[11px] text-slate-500">
              Export your current {activeAccent.label} icon mark or full AvESLuTion Voice lockup.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadIconSvg}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Icon SVG</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadIconPng()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Icon PNG (1024px)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadLockupSvg}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Full Lockup SVG</span>
            </button>
          </div>
        </div>

        {downloadNotice && (
          <p role="status" className="text-xs text-emerald-700 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{downloadNotice}</span>
          </p>
        )}
      </section>

      {/* Theme Customizer Grid: Accent Color + Font Family */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Accent Color Presets */}
        <section
          aria-label="Accent color customizer"
          className="lg:col-span-6 bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Accent Color Preset</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize buttons, active states, waveform progress, sliders, and logo highlights.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Accent color preset"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {ACCENT_PRESETS.map((preset) => {
              const selected = theme.accentId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onAccentChange(preset.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                    selected
                      ? 'border-blue-700 bg-blue-700/6'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-lg shrink-0 flex items-end justify-end p-1 shadow-xs"
                    style={{ backgroundColor: preset.swatchHex }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/80"
                      style={{ backgroundColor: preset.highlightHex }}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          selected ? 'text-blue-800' : 'text-slate-900'
                        }`}
                      >
                        {preset.label}
                      </span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {preset.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Font Family Presets */}
        <section
          aria-label="Font family customizer"
          className="lg:col-span-6 bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Font Family</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose the typographic voice for headings, script editors, and interface labels.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Font family preset"
            className="space-y-2.5"
          >
            {FONT_PRESETS.map((font) => {
              const selected = theme.fontId === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onFontChange(font.id)}
                  className={`w-full p-3.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-4 ${
                    selected
                      ? 'border-blue-700 bg-blue-700/6'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      aria-hidden="true"
                      style={{ fontFamily: font.displayStack }}
                      className={`w-10 h-10 rounded-lg border flex items-center justify-center text-base font-bold shrink-0 ${
                        selected
                          ? 'border-blue-700/30 bg-white text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
                      }`}
                    >
                      Aa
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span
                          style={{ fontFamily: font.displayStack }}
                          className={`text-sm font-semibold ${
                            selected ? 'text-blue-800' : 'text-slate-900'
                          }`}
                        >
                          {font.label}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {font.pairingLabel}
                        </span>
                      </div>
                      <p
                        style={{ fontFamily: font.sansStack }}
                        className="text-xs text-slate-500 mt-0.5 truncate"
                      >
                        {font.description}
                      </p>
                    </div>
                  </div>

                  {selected && (
                    <Check className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Studio Defaults */}
      <section
        aria-label="Workspace defaults"
        className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Studio Defaults</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Synced automatically with your active Studio workspace.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          <div className="py-3 first:pt-0 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Auto-translate on language switch
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically translate your script and title when switching between English and
                Chinese.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoTranslate}
              aria-label="Auto-translate on language switch"
              onClick={() => onAutoTranslateChange(!autoTranslate)}
              className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                autoTranslate ? 'bg-blue-700 justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
            </button>
          </div>

          <div className="py-3 last:pb-0 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-900">Default export format</div>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose whether MP3 or lossless WAV is highlighted for quick sharing.
              </p>
            </div>
            <div
              role="group"
              aria-label="Settings default export format"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0"
            >
              {(['mp3', 'wav'] as ExportFormat[]).map((fmt) => {
                const active = preferredFormat === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onFormatChange(fmt)}
                    className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-mono font-medium uppercase transition-colors ${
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
        </div>
      </section>
    </div>
  );
}
