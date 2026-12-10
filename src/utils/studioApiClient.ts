import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getNarratorStyle,
  getVoiceProfile,
  type ApiPrebuiltVoiceName,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceName,
} from '../types/audio';
import { buildJsonApiHeaders } from './apiKeyStore';
import { base64ToUint8Array, uint8ArrayToBase64 } from './audioProcessing';
import {
  autoTagScriptOffline,
  buildTaggedSpeechParts,
  EXPRESSION_TAGS,
  hasExpressionTags,
  stripExpressionTags,
  type AutoTagIntensity,
  type TaggedSpeechPart,
} from './expressionTags';
import { tryBrowserBuiltinTranslate } from './modernWeb';

export interface BackendStatus {
  backendAvailable: boolean;
  hasServerApiKey: boolean;
  hasOfflineNeuralEngine: boolean;
  offlineVoices: VoiceName[];
}

const DEFAULT_OFFLINE_VOICES: VoiceName[] = [
  'OfflineQuentin',
  'OfflineFemale',
  'OfflineMale',
  'ElderMan',
];

let cachedBackendStatus: BackendStatus | null = null;
let inflightStatusPromise: Promise<BackendStatus> | null = null;

export function getCachedBackendAvailable(): boolean | null {
  return cachedBackendStatus ? cachedBackendStatus.backendAvailable : null;
}

/**
 * Probes `/api/status` once (unless forced) to detect whether the Express backend
 * is running alongside the UI or the app is hosted on a static host like GitHub Pages.
 */
export async function fetchBackendStatus(forceRefresh = false): Promise<BackendStatus> {
  if (!forceRefresh && cachedBackendStatus) {
    return cachedBackendStatus;
  }
  if (!forceRefresh && inflightStatusPromise) {
    return inflightStatusPromise;
  }

  inflightStatusPromise = (async (): Promise<BackendStatus> => {
    try {
      const res = await fetch('/api/status', {
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.toLowerCase().includes('application/json')) {
        cachedBackendStatus = {
          backendAvailable: false,
          hasServerApiKey: false,
          hasOfflineNeuralEngine: false,
          offlineVoices: [...DEFAULT_OFFLINE_VOICES],
        };
        return cachedBackendStatus;
      }

      const data = (await res.json()) as {
        status?: string;
        hasServerApiKey?: boolean;
        hasOfflineNeuralEngine?: boolean;
        offlineVoices?: VoiceName[];
      };

      if (data?.status !== 'ok') {
        cachedBackendStatus = {
          backendAvailable: false,
          hasServerApiKey: false,
          hasOfflineNeuralEngine: false,
          offlineVoices: [...DEFAULT_OFFLINE_VOICES],
        };
        return cachedBackendStatus;
      }

      cachedBackendStatus = {
        backendAvailable: true,
        hasServerApiKey: Boolean(data.hasServerApiKey),
        hasOfflineNeuralEngine: Boolean(data.hasOfflineNeuralEngine),
        offlineVoices:
          Array.isArray(data.offlineVoices) && data.offlineVoices.length > 0
            ? data.offlineVoices
            : [...DEFAULT_OFFLINE_VOICES],
      };
      return cachedBackendStatus;
    } catch {
      cachedBackendStatus = {
        backendAvailable: false,
        hasServerApiKey: false,
        hasOfflineNeuralEngine: false,
        offlineVoices: [...DEFAULT_OFFLINE_VOICES],
      };
      return cachedBackendStatus;
    } finally {
      inflightStatusPromise = null;
    }
  })();

  return inflightStatusPromise;
}

function isRiffWave(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

/**
 * Ensures returned Gemini TTS audio bytes have a valid RIFF/WAVE container.
 * If the API returns raw signed 16-bit LE PCM (e.g. `audio/L16;codec=pcm;rate=24000`),
 * prepends a standard 44-byte mono PCM WAV header so `decodeWav()` works cleanly.
 */
export function ensureWavBytes(rawBytes: Uint8Array, mimeType?: string): Uint8Array {
  if (isRiffWave(rawBytes)) {
    return rawBytes;
  }

  let sampleRate = 24000;
  if (mimeType) {
    const rateMatch = /rate=(\d+)/i.exec(mimeType);
    if (rateMatch) {
      const parsed = Number(rateMatch[1]);
      if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 192000) {
        sampleRate = parsed;
      }
    }
  }

  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = rawBytes.byteLength;

  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);

  // RIFF chunk descriptor
  out.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  view.setUint32(4, 36 + dataSize, true);
  out.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"

  // fmt sub-chunk
  out.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  out.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
  view.setUint32(40, dataSize, true);
  out.set(rawBytes, 44);

  return out;
}

function extractReadableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Not raw JSON
  }
  return raw || 'Request failed. Please try again.';
}

function isModelNotFoundError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('is not supported for generatecontent')
  );
}

function isNetworkOfflineError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  );
}

function formatGeminiError(message: string, fallbackMessage: string): string {
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return 'Invalid or unauthorized Gemini API key. Please check Settings > Gemini API Key.';
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return 'Gemini API rate limit reached. Please wait a moment and try again.';
  }
  return message || fallbackMessage;
}

function createBrowserGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    apiVersion: 'v1beta',
  });
}

async function resolveUseServerBackend(): Promise<boolean> {
  if (cachedBackendStatus !== null) {
    return cachedBackendStatus.backendAvailable;
  }
  const status = await fetchBackendStatus();
  return status.backendAvailable;
}

export async function verifyGeminiApiKey(params: {
  apiKey?: string;
  clientApiKey?: string;
}): Promise<{ valid: boolean; source: string }> {
  const useBackend = await resolveUseServerBackend();
  const effectiveKey = (params.apiKey ?? params.clientApiKey ?? '').trim();

  if (useBackend) {
    const response = await fetch('/api/settings/verify-key', {
      method: 'POST',
      headers: buildJsonApiHeaders(effectiveKey || params.clientApiKey),
      body: JSON.stringify({ apiKey: params.apiKey?.trim() || undefined }),
    });
    const payload = (await response.json()) as {
      valid?: boolean;
      source?: string;
      error?: string;
    };
    if (!response.ok || !payload.valid) {
      throw new Error(payload.error || 'Could not verify Gemini API key.');
    }
    return { valid: true, source: payload.source || 'server' };
  }

  if (!effectiveKey) {
    throw new Error('Please enter a Gemini API key before verifying.');
  }

  const ai = createBrowserGeminiClient(effectiveKey);
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-2.5-flash'] as const;
  let lastErr: unknown = null;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      await ai.models.generateContent({
        model,
        contents: 'ping',
        config: { maxOutputTokens: 4 },
      });
      return { valid: true, source: 'browser-direct' };
    } catch (error) {
      lastErr = error;
      const msg = extractReadableError(error);
      if (i === 0 && isModelNotFoundError(msg)) {
        continue;
      }
      throw new Error(formatGeminiError(msg, 'Unable to verify Gemini API key.'));
    }
  }

  throw new Error(formatGeminiError(extractReadableError(lastErr), 'Unable to verify Gemini API key.'));
}

export async function translateScriptApi(params: {
  text: string;
  title?: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  clientApiKey?: string;
}): Promise<{
  translatedText: string;
  translatedTitle?: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
}> {
  const rawText = params.text.trim();
  const rawTitle = params.title?.trim().slice(0, 120) || '';

  if (params.sourceLanguage === params.targetLanguage) {
    return {
      translatedText: rawText,
      translatedTitle: rawTitle || undefined,
      sourceLanguage: params.sourceLanguage,
      targetLanguage: params.targetLanguage,
    };
  }

  const isBrowserOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isBrowserOffline) {
    const localResult = await tryBrowserBuiltinTranslate({
      text: rawText,
      title: rawTitle || undefined,
      sourceLanguage: params.sourceLanguage,
      targetLanguage: params.targetLanguage,
    });
    if (localResult) {
      return {
        translatedText: localResult.translatedText,
        translatedTitle: localResult.translatedTitle,
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLanguage,
      };
    }
  }

  const useBackend = await resolveUseServerBackend();
  if (useBackend) {
    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: buildJsonApiHeaders(params.clientApiKey),
        body: JSON.stringify({
          text: rawText,
          title: rawTitle || undefined,
          sourceLanguage: params.sourceLanguage,
          targetLanguage: params.targetLanguage,
        }),
      });
      const payload = (await response.json()) as {
        translatedText?: string;
        translatedTitle?: string;
        error?: string;
      };
      if (response.ok && payload.translatedText) {
        return {
          translatedText: payload.translatedText,
          translatedTitle: payload.translatedTitle,
          sourceLanguage: params.sourceLanguage,
          targetLanguage: params.targetLanguage,
        };
      }
      // If server lacks an API key or is offline, try Chrome Built-in AI Translator on-device
      const localResult = await tryBrowserBuiltinTranslate({
        text: rawText,
        title: rawTitle || undefined,
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLanguage,
      });
      if (localResult) {
        return {
          translatedText: localResult.translatedText,
          translatedTitle: localResult.translatedTitle,
          sourceLanguage: params.sourceLanguage,
          targetLanguage: params.targetLanguage,
        };
      }
      throw new Error(payload.error || 'Translation failed. Please try again.');
    } catch (err) {
      const localResult = await tryBrowserBuiltinTranslate({
        text: rawText,
        title: rawTitle || undefined,
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLanguage,
      });
      if (localResult) {
        return {
          translatedText: localResult.translatedText,
          translatedTitle: localResult.translatedTitle,
          sourceLanguage: params.sourceLanguage,
          targetLanguage: params.targetLanguage,
        };
      }
      throw err;
    }
  }

  const apiKey = params.clientApiKey?.trim();
  if (!apiKey) {
    const localResult = await tryBrowserBuiltinTranslate({
      text: rawText,
      title: rawTitle || undefined,
      sourceLanguage: params.sourceLanguage,
      targetLanguage: params.targetLanguage,
    });
    if (localResult) {
      return {
        translatedText: localResult.translatedText,
        translatedTitle: localResult.translatedTitle,
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLanguage,
      };
    }
    throw new Error(
      'Script translation requires a Gemini API key in Static Web Mode (or Chrome 138+ Built-in Translator). Add your free key in Settings > Gemini Speech & Translation Engine.'
    );
  }

  const sourceLabel = params.sourceLanguage === 'zh' ? 'Mandarin Chinese' : 'English';
  const targetLabel =
    params.targetLanguage === 'zh' ? 'Mandarin Chinese (Simplified)' : 'English';
  const hasTitle = Boolean(rawTitle);

  const systemInstruction = [
    `You are an expert voiceover script translator specializing in ${sourceLabel} to ${targetLabel} narration.`,
    'Translate the script so it sounds completely natural when read aloud by a human voice actor.',
    'Preserve paragraph breaks, line breaks, ellipses or pause markers (... or ……), inline expression tags in English square brackets (such as [thoughtful], [chuckles], [short pause], [whisper]), tone, and brand names (such as AvESLuTion).',
    'Return only valid JSON matching the requested schema with no commentary or explanations.',
  ].join(' ');

  const userPayload = hasTitle
    ? `Translate both the title and narration script from ${sourceLabel} to ${targetLabel}.\n\nTitle:\n${rawTitle}\n\nScript:\n${rawText}`
    : `Translate this narration script from ${sourceLabel} to ${targetLabel}.\n\nScript:\n${rawText}`;

  const ai = createBrowserGeminiClient(apiKey);
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-2.5-flash'] as const;
  let lastError: unknown = null;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPayload,
        config: {
          systemInstruction,
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: {
                type: Type.STRING,
                description: 'The translated narration script ready for voice synthesis.',
              },
              translatedTitle: {
                type: Type.STRING,
                description: 'The translated short project title, if a title was provided.',
              },
            },
            required: ['translatedText'],
          },
        },
      });

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        throw new Error('The translation model returned an empty response. Please try again.');
      }

      const parsed = JSON.parse(rawJson) as {
        translatedText?: string;
        translatedTitle?: string;
      };
      const translatedText =
        typeof parsed.translatedText === 'string' ? parsed.translatedText.trim() : '';
      if (!translatedText) {
        throw new Error('Translation produced empty text. Please try again.');
      }

      const translatedTitle =
        hasTitle && typeof parsed.translatedTitle === 'string' && parsed.translatedTitle.trim()
          ? parsed.translatedTitle.trim()
          : undefined;

      return {
        translatedText: translatedText.slice(0, 3500),
        translatedTitle,
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLanguage,
      };
    } catch (error) {
      lastError = error;
      const msg = extractReadableError(error);
      if (i === 0 && isModelNotFoundError(msg)) {
        continue;
      }
      if (isNetworkOfflineError(msg)) {
        throw new Error(
          'Script translation requires internet access to reach Gemini Cloud. You can type or edit scripts offline directly.'
        );
      }
      throw new Error(formatGeminiError(msg, 'Script translation failed. Please try again.'));
    }
  }

  throw new Error(
    formatGeminiError(extractReadableError(lastError), 'Script translation failed. Please try again.')
  );
}

export async function autoTagScriptApi(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
  intensity: AutoTagIntensity;
  preferOffline?: boolean;
  clientApiKey?: string;
}): Promise<{
  taggedText: string;
  engine: string;
}> {
  const rawText = params.text.trim();
  const useBackend = await resolveUseServerBackend();

  if (useBackend) {
    const response = await fetch('/api/autotag', {
      method: 'POST',
      headers: buildJsonApiHeaders(params.clientApiKey),
      body: JSON.stringify({
        text: rawText,
        language: params.language,
        styleId: params.styleId,
        intensity: params.intensity,
        preferOffline: params.preferOffline,
      }),
    });
    const payload = (await response.json()) as {
      taggedText?: string;
      engine?: string;
      error?: string;
    };
    if (!response.ok || !payload.taggedText) {
      throw new Error(payload.error || 'Auto-tag failed. Please try again.');
    }
    return {
      taggedText: payload.taggedText,
      engine: payload.engine || 'server',
    };
  }

  const apiKey = params.clientApiKey?.trim();
  if (!apiKey || params.preferOffline) {
    const taggedText = autoTagScriptOffline({
      text: rawText,
      language: params.language,
      styleId: params.styleId,
      intensity: params.intensity,
    });
    return {
      taggedText: taggedText.slice(0, 3500),
      engine: 'offline-local',
    };
  }

  const allowedTagList = EXPRESSION_TAGS.map((t) => `[${t.id}]`).join(', ');
  const styleMeta = getNarratorStyle(params.styleId);
  const intensityGuide =
    params.intensity === 'subtle'
      ? 'Restrained studio nuance: insert 2 to 3 high-impact tags only at major narrative turns or pauses.'
      : params.intensity === 'expressive'
        ? 'Vivid human actor performance: insert 5 to 8 well-spaced tags tracking curiosity, warmth, tension, humor, and climax.'
        : 'Natural human narrator balance: insert 3 to 5 organic tags where a real studio voice actor would naturally shift breath or tone.';

  const styleTagGuidance: Record<NarratorStyleId, string> = {
    documentary:
      'Favor [thoughtful], [awe], [curious], [dramatic pause], [slows down], [confident], [nostalgic], [deep breath], and [serious] for authoritative storytelling.',
    conversational:
      'Favor [warm], [tender], [smiling], [curious], [chuckles], [hesitates], [relieved], [short pause], and [happy] for authentic human host energy.',
    news: 'Favor [clears throat], [confident], [serious], [urgent], [short pause], [emphatic], and [speeds up] for crisp broadcast poise.',
    storyteller:
      'Favor [thoughtful], [tender], [nostalgic], [whisper], [dramatic pause], [hesitates], [gasp], [surprised], [rises], [softly fades], and [excited] for vivid audiobook drama.',
    calm: 'Favor [tender], [warm], [deep breath], [relieved], [sighs], [slows down], [softly fades], and [long pause] for gentle soothing cadence.',
    commercial:
      'Favor [smiling], [curious], [confident], [speeds up], [rises], [short pause], [excited], and [emphatic] for vibrant upbeat momentum.',
  };

  const systemInstruction = [
    'You are an award-winning voiceover director preparing a script for an elite human narrator (like a top BBC documentary educator or ElevenLabs studio actor).',
    `Allowed inline tags ONLY: ${allowedTagList}. Never invent any other bracketed tags.`,
    'DIRECTING RULES FOR AUTHENTIC HUMAN SPEECH:',
    '1. Preserve EVERY single word, number, punctuation mark, Chinese character, brand name (such as AvESLuTion), and paragraph break from the input script verbatim. NEVER translate, rewrite, summarize, or drop any original text.',
    '2. Read the emotional arc of the whole script first: hook/question -> explanation -> human beat (warmth, smile, or subtle chuckle) -> reveal/climax -> grounded takeaway.',
    '3. NEVER stack two emotion tags back-to-back (e.g. avoid "[happy] [excited]") and NEVER tag every single sentence—real humans shift tone cleanly at meaningful beats.',
    '4. Use [short pause] or [dramatic pause] before a reveal, question answer, or key rule; use [chuckles] or [laughs softly] ONLY where the line is genuinely playful or ironic; use [whisper] ONLY for an intimate tip or secret; use [emphatic] or [excited] on the final takeaway or climax.',
    `5. Narrator style context: ${styleMeta.label} — ${styleTagGuidance[params.styleId]}`,
    `6. ${intensityGuide}`,
    '7. Return ONLY valid JSON matching the schema with no commentary.',
  ].join('\n');

  const cleanInput = stripExpressionTags(rawText) || rawText;
  const langName = params.language === 'zh' ? 'Mandarin Chinese' : 'English';
  const ai = createBrowserGeminiClient(apiKey);
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-2.5-flash'] as const;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: `Add natural inline human performance tags to this ${langName} narration script:\n\n${cleanInput}`,
        config: {
          systemInstruction,
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              taggedText: {
                type: Type.STRING,
                description:
                  'The exact original script with allowed inline [tag] performance cues inserted.',
              },
            },
            required: ['taggedText'],
          },
        },
      });

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        throw new Error('Auto-tag returned an empty response. Please try again.');
      }

      const parsed = JSON.parse(rawJson) as { taggedText?: string };
      const taggedText =
        typeof parsed.taggedText === 'string' ? parsed.taggedText.trim() : '';
      if (!taggedText) {
        throw new Error('Auto-tag produced empty text. Please try again.');
      }

      return {
        taggedText: taggedText.slice(0, 3500),
        engine: 'gemini-cloud',
      };
    } catch (error) {
      const msg = extractReadableError(error);
      if (i === 0 && isModelNotFoundError(msg)) {
        continue;
      }
      const isTransientFallback =
        isNetworkOfflineError(msg) ||
        msg.includes('500') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('INTERNAL');
      if (isTransientFallback) {
        const taggedText = autoTagScriptOffline({
          text: rawText,
          language: params.language,
          styleId: params.styleId,
          intensity: params.intensity,
        });
        return {
          taggedText: taggedText.slice(0, 3500),
          engine: 'offline-local-fallback',
        };
      }
      throw new Error(formatGeminiError(msg, 'Auto-tag failed. Please try again.'));
    }
  }

  const fallbackTagged = autoTagScriptOffline({
    text: rawText,
    language: params.language,
    styleId: params.styleId,
    intensity: params.intensity,
  });
  return {
    taggedText: fallbackTagged.slice(0, 3500),
    engine: 'offline-local-fallback',
  };
}

export async function generateSpeechApi(params: {
  text: string;
  language: LanguageCode;
  voiceName: VoiceName;
  styleId: NarratorStyleId;
  customNote?: string;
  customPersona?: string;
  customRefWavBase64?: string;
  customRefText?: string;
  preferOffline?: boolean;
  clientApiKey?: string;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  engine?: string;
}> {
  const rawText = params.text.trim();
  const useBackend = await resolveUseServerBackend();

  if (useBackend) {
    const response = await fetch('/api/tts/generate', {
      method: 'POST',
      headers: buildJsonApiHeaders(params.clientApiKey),
      body: JSON.stringify({
        text: rawText,
        language: params.language,
        voiceName: params.voiceName,
        styleId: params.styleId,
        customNote: params.customNote?.trim() || undefined,
        customPersona: params.customPersona,
        customRefWavBase64: params.customRefWavBase64,
        customRefText: params.customRefText,
        preferOffline: params.preferOffline,
      }),
    });
    const payload = (await response.json()) as {
      audioBase64?: string;
      mimeType?: string;
      engine?: string;
      error?: string;
    };
    if (!response.ok || !payload.audioBase64) {
      throw new Error(payload.error || 'Speech synthesis failed. Please try again.');
    }
    return {
      audioBase64: payload.audioBase64,
      mimeType: payload.mimeType || 'audio/wav',
      engine: payload.engine,
    };
  }

  const apiKey = params.clientApiKey?.trim();
  if (!apiKey) {
    throw new Error(
      'Add your free Gemini API key in Settings → Gemini Speech & Translation Engine for custom cloud speech, or switch to Offline Studio.'
    );
  }

  const voiceProfile = getVoiceProfile(params.voiceName);
  const styleMeta = getNarratorStyle(params.styleId);
  const customPersona = params.customPersona?.trim().slice(0, 260) || '';
  const personaInstruction =
    customPersona ||
    (params.language === 'zh'
      ? voiceProfile.personaInstructionZh
      : voiceProfile.personaInstructionEn);
  const baseStyleInstruction =
    params.language === 'zh' ? styleMeta.promptInstructionZh : styleMeta.promptInstructionEn;
  const customNote = params.customNote?.trim().slice(0, 160) || '';
  const styleInstruction = [personaInstruction, baseStyleInstruction, customNote]
    .filter((part): part is string => Boolean(part && part.trim().length > 0))
    .join('. ');

  const scriptHasTags = hasExpressionTags(rawText);
  const taggedParts = scriptHasTags
    ? buildTaggedSpeechParts({
        text: rawText,
        language: params.language,
        baseStyleInstruction: styleInstruction,
      })
    : undefined;

  const styledParts: TaggedSpeechPart[] =
    taggedParts && taggedParts.length > 0
      ? taggedParts
      : [{ text: rawText, styleInstruction }];

  const primaryModel = scriptHasTags ? 'gemini-3.8-flash-tts' : voiceProfile.ttsModel;
  const modelsToTry: Array<'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts' | 'gemini-2.5-flash-preview-tts'> =
    [primaryModel, 'gemini-2.5-flash-preview-tts'];

  const ai = createBrowserGeminiClient(apiKey);
  const apiVoiceName: ApiPrebuiltVoiceName = voiceProfile.apiVoiceName;

  const buildPrimaryRequestParts = (useMultiPart: boolean) => {
    if (useMultiPart) {
      return styledParts.map((seg) => ({
        text: seg.text,
        speechMetadata: {
          style: seg.styleInstruction,
        },
      }));
    }
    const mergedText = styledParts.map((seg) => seg.text).join(' ');
    return [
      {
        text: mergedText,
        speechMetadata: {
          style: styleInstruction,
        },
      },
    ];
  };

  let lastError: unknown = null;

  for (let m = 0; m < modelsToTry.length; m++) {
    const model = modelsToTry[m];
    let useMultiPart = model !== 'gemini-2.5-flash-preview-tts' && styledParts.length > 1;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const contents =
          model === 'gemini-2.5-flash-preview-tts'
            ? [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Speak in this style: ${styleInstruction}\n\n${styledParts
                        .map((seg) => seg.text)
                        .join(' ')}`,
                    },
                  ],
                },
              ]
            : [
                {
                  role: 'user',
                  parts: buildPrimaryRequestParts(useMultiPart),
                },
              ];

        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: apiVoiceName },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const rawBase64Audio = part?.inlineData?.data;
        const rawMimeType = part?.inlineData?.mimeType || 'audio/wav';

        if (!rawBase64Audio) {
          throw new Error('The speech model returned an empty audio response. Please try again.');
        }

        const rawBytes = base64ToUint8Array(rawBase64Audio);
        const wavBytes = ensureWavBytes(rawBytes, rawMimeType);
        const audioBase64 =
          wavBytes === rawBytes ? rawBase64Audio : uint8ArrayToBase64(wavBytes);

        return {
          audioBase64,
          mimeType: 'audio/wav',
          engine: scriptHasTags ? 'gemini-cloud-expressive' : 'gemini-cloud',
        };
      } catch (error) {
        lastError = error;
        const msg = extractReadableError(error);
        if (useMultiPart && (msg.includes('400') || msg.includes('INVALID_ARGUMENT'))) {
          useMultiPart = false;
          continue;
        }
        if (m < modelsToTry.length - 1 && isModelNotFoundError(msg)) {
          break;
        }
        if (isNetworkOfflineError(msg)) {
          throw new Error(
            'No internet connection to reach Gemini Cloud. Choose an Offline Ready voice (Arthur, Quentin, Clara, or Miles) for offline synthesis.'
          );
        }
        throw new Error(formatGeminiError(msg, 'Speech synthesis failed. Please try again.'));
      }
    }
  }

  throw new Error(
    formatGeminiError(extractReadableError(lastError), 'Speech synthesis failed. Please try again.')
  );
}
