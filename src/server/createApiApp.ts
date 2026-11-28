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
  getAvailableOfflineVoices,
  isArthurOfflineReady,
  synthesizeArthurOffline,
} from './offlineArthurTts.ts';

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

async function synthesizeWithRetry(params: {
  model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  text: string;
  language: LanguageCode;
  apiVoiceName: ApiPrebuiltVoiceName;
  styleInstruction: string;
  apiKey?: string | null;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const ai = getGeminiClient(params.apiKey);
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: params.model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: params.text,
                speechMetadata: {
                  style: params.styleInstruction,
                },
              },
            ],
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
    'Preserve paragraph breaks, line breaks, ellipses or pause markers (... or ……), tone, and brand names (such as AvESLuTion).',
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
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aveslution-voice' });
  });

  app.get('/api/status', (_req, res) => {
    res.json({
      status: 'ok',
      hasServerApiKey: isConfiguredKey(process.env.GEMINI_API_KEY),
      offlineVoices: getAvailableOfflineVoices(),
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

  app.post('/api/tts/generate', async (req, res) => {
    try {
      const body = req.body as {
        text?: unknown;
        language?: unknown;
        voiceName?: unknown;
        styleId?: unknown;
        customNote?: unknown;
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

      const voiceProfile = getVoiceProfile(voiceName);
      const styleMeta = getNarratorStyle(styleId);
      const personaInstruction =
        language === 'zh'
          ? voiceProfile.personaInstructionZh
          : voiceProfile.personaInstructionEn;
      const baseStyleInstruction =
        language === 'zh' ? styleMeta.promptInstructionZh : styleMeta.promptInstructionEn;
      const customNote =
        typeof body.customNote === 'string' ? body.customNote.trim().slice(0, 160) : '';

      const styleParts = [personaInstruction, baseStyleInstruction, customNote].filter(
        (part): part is string => Boolean(part && part.trim().length > 0)
      );
      const styleInstruction = styleParts.join('. ');

      const { key: apiKey } = resolveApiKey(req);
      const useOfflineArthur =
        voiceName === 'ElderMan' &&
        isArthurOfflineReady() &&
        (!apiKey || body.preferOffline === true);

      if (useOfflineArthur) {
        const offlineResult = await synthesizeArthurOffline({
          text: rawText,
          language,
          styleId,
        });
        res.json({
          audioBase64: offlineResult.base64Audio,
          mimeType: offlineResult.mimeType,
          language,
          voiceName,
          styleId,
          engine: 'offline-arthur',
        });
        return;
      }

      const { base64Audio, mimeType } = await synthesizeWithRetry({
        model: voiceProfile.ttsModel,
        text: rawText,
        language,
        apiVoiceName: voiceProfile.apiVoiceName,
        styleInstruction,
        apiKey,
      });

      res.json({
        audioBase64: base64Audio,
        mimeType,
        language,
        voiceName,
        styleId,
        engine: 'gemini-cloud',
      });
    } catch (error) {
      const message = extractReadableError(error);
      console.error('[TTS Error]', message);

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

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
