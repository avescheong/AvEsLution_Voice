import type { LanguageCode } from '../types/audio';

export const API_KEY_STORAGE_KEY = 'aveslution_voice_gemini_api_key';

export function loadClientApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(API_KEY_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function saveClientApiKey(apiKey: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = apiKey.trim();
  try {
    if (trimmed) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearClientApiKey(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function buildJsonApiHeaders(clientApiKey?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const trimmed = clientApiKey?.trim();
  if (trimmed) {
    headers['x-gemini-api-key'] = trimmed;
  }
  return headers;
}

export function stopBrowserFallback(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis errors
  }
}

export function speakBrowserFallback(
  text: string,
  language: LanguageCode,
  options?: {
    rate?: number;
    pitch?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return false;
  }

  const trimmed = text.trim();
  if (!trimmed) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(trimmed);
    utterance.lang = language === 'zh' ? 'zh-CN' : 'en-US';
    utterance.rate = Math.max(0.5, Math.min(2.0, options?.rate ?? 1.0));
    utterance.pitch = Math.max(0.5, Math.min(2.0, options?.pitch ?? 1.0));

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const targetPrefix = language === 'zh' ? 'zh' : 'en';
      const preferred = voices.find((v) =>
        v.lang.toLowerCase().startsWith(targetPrefix)
      );
      if (preferred) utterance.voice = preferred;
    }

    utterance.onend = () => options?.onEnd?.();
    utterance.onerror = () => options?.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
