import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getNarratorStyle,
  getVoiceProfile,
  VOICE_PROFILES,
  type ApiPrebuiltVoiceName,
  type LanguageCode,
  type NarratorStyleId,
  type VoiceName,
} from './src/types/audio.ts';
import {
  buildAveslutionIconSvg,
  buildAveslutionLockupSvg,
} from './src/utils/brandLogo.ts';
import { getAccentPreset, normalizeThemePreferences } from './src/utils/themeConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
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

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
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
}): Promise<{ base64Audio: string; mimeType: string }> {
  const ai = getGeminiClient();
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
}): Promise<{ translatedText: string; translatedTitle?: string }> {
  const ai = getGeminiClient();
  const maxAttempts = 2;
  let lastError: unknown = null;

  const sourceLabel = params.sourceLanguage === 'zh' ? 'Mandarin Chinese' : 'English';
  const targetLabel = params.targetLanguage === 'zh' ? 'Mandarin Chinese (Simplified)' : 'English';
  const hasTitle = Boolean(params.title && params.title.trim().length > 0);

  const systemInstruction = [
    `You are an expert voiceover script translator specializing in ${sourceLabel} to ${targetLabel} narration.`,
    'Translate the script so it sounds completely natural when read aloud by a human voice actor.',
    'Preserve paragraph breaks, line breaks, ellipses or pause markers (... or ……), tone, and brand names (such as Aveslution).',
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
      const translatedText = typeof parsed.translatedText === 'string' ? parsed.translatedText.trim() : '';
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aveslution-voice' });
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

      const result = await translateWithRetry({
        text: rawText,
        title: rawTitle || undefined,
        sourceLanguage,
        targetLanguage,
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
          error: 'Invalid or unauthorized Gemini API key. Please check Settings > Secrets.',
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

      const { base64Audio, mimeType } = await synthesizeWithRetry({
        model: voiceProfile.ttsModel,
        text: rawText,
        language,
        apiVoiceName: voiceProfile.apiVoiceName,
        styleInstruction,
      });

      res.json({
        audioBase64: base64Audio,
        mimeType,
        language,
        voiceName,
        styleId,
      });
    } catch (error) {
      const message = extractReadableError(error);
      console.error('[TTS Error]', message);

      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'Invalid or unauthorized Gemini API key. Please check Settings > Secrets.',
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aveslution Voice server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
