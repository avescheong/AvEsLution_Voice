import { flushSync } from 'react-dom';
import type { LanguageCode } from '../types/audio';

interface SchedulerWithYield {
  yield?: () => Promise<void>;
}

export type BuiltinTranslatorAvailability =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

export interface BuiltinTranslatorInstance {
  translate(input: string): Promise<string>;
  destroy?: () => void;
}

export interface BuiltinTranslatorMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { loaded?: number; total?: number }) => void
  ): void;
}

export interface BuiltinTranslatorConstructor {
  availability(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<BuiltinTranslatorAvailability>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: BuiltinTranslatorMonitor) => void;
  }): Promise<BuiltinTranslatorInstance>;
}

/**
 * Yields control back to the browser event loop using the modern `scheduler.yield()` API
 * (with a `setTimeout(0)` fallback) so heavy loops do not block Interaction to Next Paint (INP).
 */
export async function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: SchedulerWithYield }).scheduler;
  if (sched && typeof sched.yield === 'function') {
    await sched.yield();
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Wraps a synchronous React state update in a progressive Same-Document View Transition
 * (`document.startViewTransition`), respecting `prefers-reduced-motion: reduce`.
 */
export function runWithViewTransition(updateDom: () => void): void {
  if (typeof document === 'undefined') {
    updateDom();
    return;
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion || typeof document.startViewTransition !== 'function') {
    updateDom();
    return;
  }

  try {
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        updateDom();
      });
    });
    void transition.ready?.catch(() => {});
    void transition.finished?.catch(() => {});
    void transition.updateCallbackDone?.catch(() => {});
  } catch {
    updateDom();
  }
}

const EXPRESSION_TAG_PATTERN = /\[[a-z][a-z\s-]{1,32}\]/gi;

/**
 * Replaces inline `[expression tag]` markers with opaque numeric tokens before translation
 * and restores them afterward so on-device neural translators preserve directing cues verbatim.
 */
export function maskExpressionTags(input: string): {
  masked: string;
  tags: string[];
} {
  const tags: string[] = [];
  const masked = input.replace(EXPRESSION_TAG_PATTERN, (match) => {
    const idx = tags.length;
    tags.push(match);
    return `[[TAG_${idx}]]`;
  });
  return { masked, tags };
}

export function restoreExpressionTags(translated: string, tags: string[]): string {
  if (tags.length === 0) return translated;
  return translated.replace(/\[\[\s*TAG_(\d+)\s*\]\]/gi, (full, idxStr: string) => {
    const idx = Number(idxStr);
    return Number.isInteger(idx) && idx >= 0 && idx < tags.length ? tags[idx] : full;
  });
}

function getGlobalTranslatorApi(): BuiltinTranslatorConstructor | null {
  // Per Chrome modern-web-guidance: exclusively access global `Translator` (never `window.ai.translator`)
  const g = globalThis as typeof globalThis & { Translator?: BuiltinTranslatorConstructor };
  if (
    g.Translator &&
    typeof g.Translator.availability === 'function' &&
    typeof g.Translator.create === 'function'
  ) {
    return g.Translator;
  }
  return null;
}

/**
 * Attempts private on-device translation via Chrome's Built-in AI `Translator` API (Chrome 138+).
 * Returns `null` cleanly whenever the API or language pair is unavailable so callers can
 * fall back seamlessly to Gemini Cloud translation.
 */
export async function tryBrowserBuiltinTranslate(params: {
  text: string;
  title?: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  onDownloadProgress?: (ratio: number) => void;
}): Promise<{
  translatedText: string;
  translatedTitle?: string;
  engine: 'chrome-builtin-translator';
} | null> {
  const TranslatorApi = getGlobalTranslatorApi();
  if (!TranslatorApi) return null;

  const options = {
    sourceLanguage: params.sourceLanguage === 'zh' ? 'zh' : 'en',
    targetLanguage: params.targetLanguage === 'zh' ? 'zh' : 'en',
  };

  if (options.sourceLanguage === options.targetLanguage) {
    return {
      translatedText: params.text.trim(),
      translatedTitle: params.title?.trim() || undefined,
      engine: 'chrome-builtin-translator',
    };
  }

  let translator: BuiltinTranslatorInstance | null = null;
  try {
    const availability = await TranslatorApi.availability(options);
    if (availability === 'unavailable') {
      return null;
    }

    translator = await TranslatorApi.create({
      ...options,
      monitor(m) {
        if (typeof m?.addEventListener === 'function' && params.onDownloadProgress) {
          m.addEventListener('downloadprogress', (e) => {
            if (typeof e.loaded === 'number') {
              params.onDownloadProgress?.(Math.max(0, Math.min(1, e.loaded)));
            }
          });
        }
      },
    });

    const { masked, tags } = maskExpressionTags(params.text.trim());
    const rawTranslated = await translator.translate(masked);
    const translatedText = restoreExpressionTags(rawTranslated, tags).trim();
    if (!translatedText) {
      return null;
    }

    let translatedTitle: string | undefined;
    if (params.title && params.title.trim()) {
      const rawTitle = await translator.translate(params.title.trim());
      if (rawTitle.trim()) {
        translatedTitle = rawTitle.trim().slice(0, 120);
      }
    }

    return {
      translatedText: translatedText.slice(0, 3500),
      translatedTitle,
      engine: 'chrome-builtin-translator',
    };
  } catch {
    return null;
  } finally {
    try {
      translator?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
  }
}
