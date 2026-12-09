import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getNarratorStyle,
  getVoiceProfile,
  VOICE_PROFILES,
  type ApiPrebuiltVoiceName,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceName,
} from '../types/audio.ts';
import {
  buildAveslutionIconSvg,
  buildAveslutionLockupSvg,
} from '../utils/brandLogo.ts';
import { getAccentPreset, normalizeThemePreferences } from '../utils/themeConfig.ts';
import {
  isBundledOfflineVoice,
} from '../utils/offlineTts.ts';
import {
  autoTagScriptOffline,
  buildTaggedSpeechParts,
  EXPRESSION_TAGS,
  hasExpressionTags,
  stripExpressionTags,
  type AutoTagIntensity,
  type TaggedSpeechPart,
} from '../utils/expressionTags.ts';
import {
  getAvailableOfflineVoices,
  isArthurOfflineReady,
  isOfflineNeuralVoiceSupported,
  synthesizeOfflineVoice,
} from './offlineArthurTts.ts';
import {
  buildOfflineVoicePackZip,
  buildOfflineVoicesManifest,
  isOfflinePackKey,
} from './offlineVoicePacks.ts';

const ALLOWED_VOICES: ReadonlySet<VoiceName> = new Set(
  VOICE_PROFILES.map((v) => v.id)
);
const ALLOWED_LANGUAGES: ReadonlySet<LanguageCode> = new Set(['en', 'zh']);
const ALLOWED_STYLES: ReadonlySet<NarratorStyleId> = new Set([
  'documentary',
  'conversational',
  'news',
  'storyteller',
  'calm',
  'commercial',
]);

export function isConfiguredKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim() !== 'MY_GEMINI_API_KEY'
  );
}

function resolveApiKey(
  req?: express.Request,
  bodyKey?: unknown
): {
  key: string | null;
  source: 'header' | 'body' | 'env' | 'none';
} {
  if (isConfiguredKey(bodyKey)) {
    return { key: bodyKey.trim(), source: 'body' };
  }
  const headerVal = req?.headers['x-gemini-api-key'];
  const headerKey = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (isConfiguredKey(headerKey)) {
    return { key: headerKey.trim(), source: 'header' };
  }
  if (isConfiguredKey(process.env.GEMINI_API_KEY)) {
    return { key: process.env.GEMINI_API_KEY.trim(), source: 'env' };
  }
  return { key: null, source: 'none' };
}

function getGeminiClient(apiKeyOverride?: string | null): GoogleGenAI {
  const apiKey = isConfiguredKey(apiKeyOverride)
    ? apiKeyOverride.trim()
    : isConfiguredKey(process.env.GEMINI_API_KEY)
      ? process.env.GEMINI_API_KEY.trim()
      : null;
  if (!apiKey) {
    throw new Error(
      'Gemini API key is not configured. Add your key in Workspace Settings > Gemini API Key, or set GEMINI_API_KEY in .env.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Not raw JSON
  }
  return raw || 'Unable to generate speech right now.';
}

function isNetworkOfflineError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('ehostunreach') ||
    lower.includes('enetunreach') ||
    lower.includes('getaddrinfo') ||
    lower.includes('fetch failed') ||
    lower.includes('socket hang up') ||
    lower.includes('network')
  );
}

async function synthesizeWithRetry(params: {
  model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  text: string;
  language: LanguageCode;
  apiVoiceName: ApiPrebuiltVoiceName;
  styleInstruction: string;
  parts?: TaggedSpeechPart[];
  apiKey?: string | null;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const ai = getGeminiClient(params.apiKey);
  const maxAttempts = 2;
  let lastError: unknown = null;

  const styledParts =
    params.parts && params.parts.length > 0
      ? params.parts
      : [{ text: params.text, styleInstruction: params.styleInstruction }];

  const buildRequestParts = (useMultiPart: boolean) => {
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
          style: params.styleInstruction,
        },
      },
    ];
  };

  let useMultiPart = styledParts.length > 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: params.model,
        contents: [
          {
            role: 'user',
            parts: buildRequestParts(useMultiPart),
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.apiVoiceName },
            },
          },
        },
      });

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        throw new Error('The speech model returned an empty audio response. Please try again.');
      }

      return { base64Audio, mimeType };
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (useMultiPart && (msg.includes('400') || msg.includes('INVALID_ARGUMENT'))) {
        useMultiPart = false;
        continue;
      }
      const isRetryable =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }

  throw lastError ?? new Error('Speech synthesis failed.');
}

async function autoTagWithRetry(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
  intensity: AutoTagIntensity;
  apiKey?: string | null;
}): Promise<{ taggedText: string }> {
  const ai = getGeminiClient(params.apiKey);
  const maxAttempts = 2;
  let lastError: unknown = null;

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

  const cleanInput = stripExpressionTags(params.text) || params.text.trim();
  const langName = params.language === 'zh' ? 'Mandarin Chinese' : 'English';

  const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`UPSTREAM_TIMEOUT after ${ms}ms`)), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Add natural inline human performance tags to this ${langName} narration script:\n\n${cleanInput}`,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
        }),
        18_000
      );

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

      return { taggedText };
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }

  throw lastError ?? new Error('Auto-tag failed.');
}

async function translateWithRetry(params: {
  text: string;
  title?: string;
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  apiKey?: string | null;
}): Promise<{ translatedText: string; translatedTitle?: string }> {
  const ai = getGeminiClient(params.apiKey);
  const maxAttempts = 2;
  let lastError: unknown = null;

  const sourceLabel = params.sourceLanguage === 'zh' ? 'Mandarin Chinese' : 'English';
  const targetLabel =
    params.targetLanguage === 'zh' ? 'Mandarin Chinese (Simplified)' : 'English';
  const hasTitle = Boolean(params.title && params.title.trim().length > 0);

  const systemInstruction = [
    `You are an expert voiceover script translator specializing in ${sourceLabel} to ${targetLabel} narration.`,
    'Translate the script so it sounds completely natural when read aloud by a human voice actor.',
    'Preserve paragraph breaks, line breaks, ellipses or pause markers (... or ……), inline expression tags in English square brackets (such as [thoughtful], [chuckles], [short pause], [whisper]), tone, and brand names (such as AvESLuTion).',
    'Return only valid JSON matching the requested schema with no commentary or explanations.',
  ].join(' ');

  const userPayload = hasTitle
    ? `Translate both the title and narration script from ${sourceLabel} to ${targetLabel}.\n\nTitle:\n${params.title!.trim()}\n\nScript:\n${params.text}`
    : `Translate this narration script from ${sourceLabel} to ${targetLabel}.\n\nScript:\n${params.text}`;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPayload,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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

      return { translatedText, translatedTitle };
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }

  throw lastError ?? new Error('Script translation failed.');
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aveslution-voice' });
  });

  app.get('/api/status', (_req, res) => {
    const serverOffline = getAvailableOfflineVoices();
    const offlineVoices: VoiceName[] = Array.from(
      new Set<VoiceName>([
        'OfflineQuentin',
        'OfflineFemale',
        'OfflineMale',
        'ElderMan',
        ...serverOffline,
      ])
    );
    res.json({
      status: 'ok',
      hasServerApiKey: isConfiguredKey(process.env.GEMINI_API_KEY),
      hasOfflineNeuralEngine: isArthurOfflineReady(),
      offlineVoices,
    });
  });

  app.post('/api/settings/verify-key', async (req, res) => {
    try {
      const body = (req.body ?? {}) as { apiKey?: unknown };
      const { key, source } = resolveApiKey(req, body.apiKey);
      if (!key) {
        res.status(400).json({
          valid: false,
          error: 'Please enter a Gemini API key before verifying.',
        });
        return;
      }

      const ai = getGeminiClient(key);
      await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: 'ping',
        config: { maxOutputTokens: 4 },
      });

      res.json({ valid: true, source });
    } catch (error) {
      const message = extractReadableError(error);
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          valid: false,
          error: 'Invalid or unauthorized Gemini API key. Please double-check your key.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          valid: false,
          error: 'Gemini API rate limit reached while verifying key. Try again shortly.',
        });
        return;
      }
      res.status(400).json({
        valid: false,
        error: message || 'Unable to verify Gemini API key.',
      });
    }
  });

  app.get('/api/brand/aveslution-logo.svg', (req, res) => {
    const normalized = normalizeThemePreferences({ accentId: req.query.accent });
    const preset = getAccentPreset(normalized.accentId);
    const svg = buildAveslutionIconSvg(preset.highlightHex);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="aveslution-logo-${preset.id}.svg"`
    );
    res.send(svg);
  });

  app.get('/api/brand/aveslution-voice-lockup.svg', (req, res) => {
    const normalized = normalizeThemePreferences({ accentId: req.query.accent });
    const preset = getAccentPreset(normalized.accentId);
    const svg = buildAveslutionLockupSvg(preset.highlightHex, preset.swatchHex);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="aveslution-voice-lockup-${preset.id}.svg"`
    );
    res.send(svg);
  });

  app.post('/api/translate', async (req, res) => {
    try {
      const body = req.body as {
        text?: unknown;
        title?: unknown;
        sourceLanguage?: unknown;
        targetLanguage?: unknown;
      };

      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'Please enter a script before translating.' });
        return;
      }
      if (rawText.length > 3500) {
        res.status(400).json({
          error: 'Script exceeds the 3,500 character limit for translation.',
        });
        return;
      }

      const sourceLanguage: LanguageCode =
        typeof body.sourceLanguage === 'string' &&
        ALLOWED_LANGUAGES.has(body.sourceLanguage as LanguageCode)
          ? (body.sourceLanguage as LanguageCode)
          : 'en';

      const targetLanguage: LanguageCode =
        typeof body.targetLanguage === 'string' &&
        ALLOWED_LANGUAGES.has(body.targetLanguage as LanguageCode)
          ? (body.targetLanguage as LanguageCode)
          : sourceLanguage === 'en'
            ? 'zh'
            : 'en';

      const rawTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';

      if (sourceLanguage === targetLanguage) {
        res.json({
          translatedText: rawText,
          translatedTitle: rawTitle || undefined,
          sourceLanguage,
          targetLanguage,
        });
        return;
      }

      const { key: apiKey } = resolveApiKey(req);
      const result = await translateWithRetry({
        text: rawText,
        title: rawTitle || undefined,
        sourceLanguage,
        targetLanguage,
        apiKey,
      });

      res.json({
        translatedText: result.translatedText.slice(0, 3500),
        translatedTitle: result.translatedTitle,
        sourceLanguage,
        targetLanguage,
      });
    } catch (error) {
      const message = extractReadableError(error);
      console.error('[Translate Error]', message);

      if (isNetworkOfflineError(message)) {
        res.status(503).json({
          error:
            'Script translation requires internet access to reach Gemini Cloud. You can type or edit scripts offline directly.',
        });
        return;
      }
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error:
            'Invalid or unauthorized Gemini API key. Please check Workspace Settings > Gemini API Key.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit reached for translation. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/autotag', async (req, res) => {
    const body = (req.body ?? {}) as {
      text?: unknown;
      language?: unknown;
      styleId?: unknown;
      intensity?: unknown;
      preferOffline?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Please enter a script before running Auto-tag.' });
      return;
    }
    if (rawText.length > 3500) {
      res.status(400).json({
        error: 'Script exceeds the 3,500 character limit for Auto-tag.',
      });
      return;
    }

    const language: LanguageCode =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as LanguageCode)
        ? (body.language as LanguageCode)
        : 'en';

    const styleId: NarratorStyleId =
      typeof body.styleId === 'string' && ALLOWED_STYLES.has(body.styleId as NarratorStyleId)
        ? (body.styleId as NarratorStyleId)
        : 'conversational';

    const intensity: AutoTagIntensity =
      body.intensity === 'subtle' ||
      body.intensity === 'natural' ||
      body.intensity === 'expressive'
        ? body.intensity
        : 'natural';

    try {
      const { key: apiKey } = resolveApiKey(req);
      if (!apiKey || body.preferOffline === true) {
        const taggedText = autoTagScriptOffline({
          text: rawText,
          language,
          styleId,
          intensity,
        });
        res.json({
          taggedText: taggedText.slice(0, 3500),
          intensity,
          language,
          engine: 'offline-local',
        });
        return;
      }

      const result = await autoTagWithRetry({
        text: rawText,
        language,
        styleId,
        intensity,
        apiKey,
      });

      res.json({
        taggedText: result.taggedText.slice(0, 3500),
        intensity,
        language,
        engine: 'gemini-cloud',
      });
    } catch (error) {
      const message = extractReadableError(error);
      console.error('[Auto-tag Error]', message);

      const isTransientUpstreamError =
        isNetworkOfflineError(message) ||
        message.includes('UPSTREAM_TIMEOUT') ||
        message.includes('500') ||
        message.includes('503') ||
        message.includes('UNAVAILABLE') ||
        message.includes('INTERNAL');

      if (isTransientUpstreamError) {
        const taggedText = autoTagScriptOffline({
          text: rawText,
          language,
          styleId,
          intensity,
        });
        res.json({
          taggedText: taggedText.slice(0, 3500),
          intensity,
          language,
          engine: 'offline-local-fallback',
        });
        return;
      }

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error:
            'Invalid or unauthorized Gemini API key. Please check Workspace Settings > Gemini API Key.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit reached for Auto-tag. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/tts/generate', async (req, res) => {
    const body = (req.body ?? {}) as {
      text?: unknown;
      language?: unknown;
      voiceName?: unknown;
      styleId?: unknown;
      customNote?: unknown;
      customPersona?: unknown;
      customRefWavBase64?: unknown;
      customRefText?: unknown;
      preferOffline?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Please enter text before generating audio.' });
      return;
    }
    if (rawText.length > 3500) {
      res.status(400).json({
        error: 'Script exceeds the 3,500 character limit per clip. Split longer text into chapters.',
      });
      return;
    }

    const language: LanguageCode =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as LanguageCode)
        ? (body.language as LanguageCode)
        : 'en';

    const voiceName: VoiceName =
      typeof body.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName as VoiceName)
        ? (body.voiceName as VoiceName)
        : 'Kore';

    const styleId: NarratorStyleId =
      typeof body.styleId === 'string' && ALLOWED_STYLES.has(body.styleId as NarratorStyleId)
        ? (body.styleId as NarratorStyleId)
        : 'documentary';

    const customRefWavBase64 =
      typeof body.customRefWavBase64 === 'string' && body.customRefWavBase64.trim().length > 64
        ? body.customRefWavBase64.trim()
        : undefined;
    const customRefText =
      typeof body.customRefText === 'string' ? body.customRefText.trim().slice(0, 600) : undefined;

    const canUseLocalNeural =
      isOfflineNeuralVoiceSupported(voiceName) ||
      (Boolean(customRefWavBase64) && isArthurOfflineReady());

    try {
      const voiceProfile = getVoiceProfile(voiceName);
      const styleMeta = getNarratorStyle(styleId);
      const customPersona =
        typeof body.customPersona === 'string' ? body.customPersona.trim().slice(0, 260) : '';
      const personaInstruction =
        customPersona ||
        (language === 'zh'
          ? voiceProfile.personaInstructionZh
          : voiceProfile.personaInstructionEn);
      const baseStyleInstruction =
        language === 'zh' ? styleMeta.promptInstructionZh : styleMeta.promptInstructionEn;
      const customNote =
        typeof body.customNote === 'string' ? body.customNote.trim().slice(0, 160) : '';

      const styleParts = [personaInstruction, baseStyleInstruction, customNote].filter(
        (part): part is string => Boolean(part && part.trim().length > 0)
      );
      const styleInstruction = styleParts.join('. ');

      const { key: apiKey } = resolveApiKey(req);
      const shouldUseOffline =
        canUseLocalNeural &&
        (!apiKey ||
          body.preferOffline === true ||
          (isBundledOfflineVoice(voiceName) && body.preferOffline !== false));

      if (shouldUseOffline) {
        const offlineResult = await synthesizeOfflineVoice({
          text: rawText,
          language,
          styleId,
          voiceName,
          customRefWavBase64,
          customRefText,
        });
        res.json({
          audioBase64: offlineResult.base64Audio,
          mimeType: offlineResult.mimeType,
          language,
          voiceName,
          styleId,
          engine: customRefWavBase64
            ? 'offline-zero-shot-clone'
            : voiceName === 'ElderMan'
              ? 'offline-arthur'
              : 'offline-f5-tts',
        });
        return;
      }

      const scriptHasTags = hasExpressionTags(rawText);
      const taggedParts = scriptHasTags
        ? buildTaggedSpeechParts({
            text: rawText,
            language,
            baseStyleInstruction: styleInstruction,
          })
        : undefined;

      const effectiveModel = scriptHasTags
        ? 'gemini-3.8-flash-tts'
        : voiceProfile.ttsModel;

      const { base64Audio, mimeType } = await synthesizeWithRetry({
        model: effectiveModel,
        text: rawText,
        language,
        apiVoiceName: voiceProfile.apiVoiceName,
        styleInstruction,
        parts: taggedParts,
        apiKey,
      });

      res.json({
        audioBase64: base64Audio,
        mimeType,
        language,
        voiceName,
        styleId,
        engine: scriptHasTags ? 'gemini-cloud-expressive' : 'gemini-cloud',
      });
    } catch (error) {
      const message = extractReadableError(error);
      console.error('[TTS Error]', message);

      if (isNetworkOfflineError(message)) {
        if (canUseLocalNeural) {
          try {
            const offlineResult = await synthesizeOfflineVoice({
              text: rawText,
              language,
              styleId,
              voiceName,
              customRefWavBase64,
              customRefText,
            });
            res.json({
              audioBase64: offlineResult.base64Audio,
              mimeType: offlineResult.mimeType,
              language,
              voiceName,
              styleId,
              engine: 'offline-f5-fallback',
            });
            return;
          } catch (offlineErr) {
            console.error('[TTS Offline Fallback Error]', extractReadableError(offlineErr));
          }
        }
        res.status(503).json({
          error:
            'No internet connection to reach Gemini Cloud. Choose an Offline Ready voice (Arthur, Quentin, Clara, or Miles) for offline synthesis.',
        });
        return;
      }

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error:
            'Invalid or unauthorized Gemini API key. Please check Workspace Settings > Gemini API Key.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit reached for speech synthesis. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/offline-voices/manifest', (_req, res) => {
    try {
      const manifest = buildOfflineVoicesManifest();
      res.setHeader('Cache-Control', 'no-cache');
      res.json(manifest);
    } catch (error) {
      res.status(500).json({ error: extractReadableError(error) });
    }
  });

  app.get('/api/offline-voices/download', (req, res) => {
    try {
      const rawPack =
        typeof req.query.pack === 'string' ? req.query.pack.toLowerCase().trim() : 'all';
      if (!isOfflinePackKey(rawPack)) {
        res
          .status(400)
          .json({ error: 'Invalid offline voice pack. Choose all, quentin, clara, miles, or arthur.' });
        return;
      }

      const archive = buildOfflineVoicePackZip(rawPack);
      if (archive.fileCount === 0) {
        res.status(404).json({ error: 'Offline voice assets were not found on disk.' });
        return;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${archive.filename}"`);
      res.setHeader('Content-Length', String(archive.bytes.byteLength));
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(Buffer.from(archive.bytes));
    } catch (error) {
      res.status(500).json({ error: extractReadableError(error) });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
