import type { LanguageCode, NarratorStyleId } from '../types/audio';

export type ExpressionTagKind = 'emotion' | 'burst' | 'pause';
export type AutoTagIntensity = 'subtle' | 'natural' | 'expressive';

export interface ExpressionTagDef {
  id: string;
  label: string;
  zhLabel: string;
  kind: ExpressionTagKind;
  styleCueEn?: string;
  styleCueZh?: string;
  vocalBurstToken?: '<laugh>' | '<gasp>' | '<breath>';
  pauseMs?: number;
  rateMultiplier?: number;
  pitchDelta?: number;
  volumeMultiplier?: number;
}

export const EXPRESSION_TAGS: ExpressionTagDef[] = [
  {
    id: 'thoughtful',
    label: 'thoughtful',
    zhLabel: '若有所思',
    kind: 'emotion',
    styleCueEn: 'thoughtful, reflective, gently measured curiosity',
    styleCueZh: '若有所思、温和沉吟、略微放慢的语气',
    rateMultiplier: 0.92,
    pitchDelta: -0.04,
  },
  {
    id: 'chuckles',
    label: 'chuckles',
    zhLabel: '轻笑',
    kind: 'burst',
    vocalBurstToken: '<laugh>',
    styleCueEn: 'warm, light amused chuckle before speaking',
    styleCueZh: '带着温和笑意的轻笑，自然亲切',
    rateMultiplier: 1.02,
    pitchDelta: 0.06,
  },
  {
    id: 'short pause',
    label: 'short pause',
    zhLabel: '短停顿',
    kind: 'pause',
    pauseMs: 420,
  },
  {
    id: 'surprised',
    label: 'surprised',
    zhLabel: '惊讶',
    kind: 'emotion',
    styleCueEn: 'genuinely surprised, lively upward inflection, expressive amazement',
    styleCueZh: '惊讶意外、语调上扬、充满惊奇感的表达',
    rateMultiplier: 1.06,
    pitchDelta: 0.14,
  },
  {
    id: 'whisper',
    label: 'whisper',
    zhLabel: '轻声耳语',
    kind: 'emotion',
    styleCueEn: 'soft, hushed, intimate close-microphone whisper',
    styleCueZh: '轻声耳语、贴近话筒的悄悄话语气，轻柔克制',
    rateMultiplier: 0.88,
    pitchDelta: -0.06,
    volumeMultiplier: 0.55,
  },
  {
    id: 'happy',
    label: 'happy',
    zhLabel: '开心',
    kind: 'emotion',
    styleCueEn: 'bright, smiling, genuinely cheerful warmth',
    styleCueZh: '开心愉悦、带着微笑的明朗语气',
    rateMultiplier: 1.04,
    pitchDelta: 0.09,
  },
  {
    id: 'excited',
    label: 'excited',
    zhLabel: '兴奋',
    kind: 'emotion',
    styleCueEn: 'energetic, enthusiastic, animated bright delivery',
    styleCueZh: '兴奋热烈、充满活力与感染力的语气',
    rateMultiplier: 1.1,
    pitchDelta: 0.14,
  },
  {
    id: 'warm',
    label: 'warm',
    zhLabel: '温暖',
    kind: 'emotion',
    styleCueEn: 'warm, reassuring, empathetic and heartfelt tone',
    styleCueZh: '温暖体贴、柔和真诚的关怀语气',
    rateMultiplier: 0.96,
    pitchDelta: 0.02,
  },
  {
    id: 'serious',
    label: 'serious',
    zhLabel: '认真',
    kind: 'emotion',
    styleCueEn: 'focused, grounded, earnest and deliberate authority',
    styleCueZh: '认真严肃、沉稳笃定、吐字清晰有力',
    rateMultiplier: 0.93,
    pitchDelta: -0.08,
  },
  {
    id: 'sighs',
    label: 'sighs',
    zhLabel: '轻叹',
    kind: 'burst',
    vocalBurstToken: '<breath>',
    styleCueEn: 'gentle reflective sigh and soft exhale',
    styleCueZh: '轻柔自然的叹气与舒缓呼气',
    rateMultiplier: 0.9,
    pitchDelta: -0.05,
  },
  {
    id: 'gasp',
    label: 'gasp',
    zhLabel: '惊呼',
    kind: 'burst',
    vocalBurstToken: '<gasp>',
    styleCueEn: 'quick startled gasp of realization',
    styleCueZh: '突然意识到的轻声惊呼吸气',
    rateMultiplier: 1.06,
    pitchDelta: 0.12,
  },
  {
    id: 'long pause',
    label: 'long pause',
    zhLabel: '长停顿',
    kind: 'pause',
    pauseMs: 850,
  },
];

const TAG_MAP = new Map<string, ExpressionTagDef>(
  EXPRESSION_TAGS.map((t) => [t.id.toLowerCase(), t])
);

const TAG_REGEX = /\[([a-zA-Z\s-]{2,24})\]/g;

export interface ScriptToken {
  type: 'text' | 'tag';
  value: string;
  tagId?: string;
}

export interface TaggedSpeechPart {
  text: string;
  styleInstruction: string;
}

export interface OfflineProsodySegment {
  text: string;
  rate: number;
  pitch: number;
  volume: number;
  pauseBeforeMs: number;
  tagId?: string;
}

export function lookupExpressionTag(rawName: string): ExpressionTagDef | undefined {
  const normalized = rawName.trim().toLowerCase().replace(/\s+/g, ' ');
  return TAG_MAP.get(normalized);
}

export function tokenizeScriptWithTags(text: string): ScriptToken[] {
  const tokens: ScriptToken[] = [];
  let lastIndex = 0;
  TAG_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TAG_REGEX.exec(text)) !== null) {
    const def = lookupExpressionTag(match[1]);
    if (!def) continue;

    if (match.index > lastIndex) {
      tokens.push({
        type: 'text',
        value: text.slice(lastIndex, match.index),
      });
    }
    tokens.push({
      type: 'tag',
      value: match[0],
      tagId: def.id,
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    tokens.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return tokens;
}

export function hasExpressionTags(text: string): boolean {
  return tokenizeScriptWithTags(text).some((t) => t.type === 'tag');
}

export function countExpressionTags(text: string): number {
  return tokenizeScriptWithTags(text).filter((t) => t.type === 'tag').length;
}

export function stripExpressionTags(text: string): string {
  const tokens = tokenizeScriptWithTags(text);
  return tokens
    .filter((t) => t.type === 'text')
    .map((t) => t.value)
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;!?。！？，；])/g, '$1')
    .trim();
}

/**
 * Converts a script containing inline [tag] markers into multi-part Gemini 3.8 TTS parts
 * with per-segment style instructions and native vocal bursts (<laugh>, <gasp>, <breath>).
 */
export function buildTaggedSpeechParts(params: {
  text: string;
  language: LanguageCode;
  baseStyleInstruction: string;
}): TaggedSpeechPart[] {
  const tokens = tokenizeScriptWithTags(params.text);
  const parts: TaggedSpeechPart[] = [];

  let activeCue: string | null = null;
  let pendingPrefix = '';

  const flushText = (rawChunk: string) => {
    const cleaned = rawChunk.replace(/\s+/g, ' ').trim();
    const combined = `${pendingPrefix}${cleaned}`.trim();
    pendingPrefix = '';
    if (!combined) return;

    const styleInstruction = activeCue
      ? `${params.baseStyleInstruction}. Delivery cue: ${activeCue}`
      : params.baseStyleInstruction;

    parts.push({
      text: combined,
      styleInstruction,
    });
  };

  for (const token of tokens) {
    if (token.type === 'tag' && token.tagId) {
      const def = lookupExpressionTag(token.tagId);
      if (!def) continue;

      if (def.kind === 'pause') {
        pendingPrefix += def.id === 'long pause' ? '... ... ' : '... ';
      } else if (def.kind === 'burst') {
        if (def.vocalBurstToken) {
          pendingPrefix += `${def.vocalBurstToken} `;
        }
        const cue = params.language === 'zh' ? def.styleCueZh : def.styleCueEn;
        if (cue) activeCue = cue;
      } else {
        const cue = params.language === 'zh' ? def.styleCueZh : def.styleCueEn;
        if (cue) activeCue = cue;
      }
    } else {
      flushText(token.value);
    }
  }

  // If script ended with a burst token (e.g. trailing [chuckles]), attach it to last part
  if (pendingPrefix.trim() && parts.length > 0) {
    parts[parts.length - 1].text = `${parts[parts.length - 1].text} ${pendingPrefix.trim()}`.trim();
  }

  if (parts.length === 0) {
    const fallback = stripExpressionTags(params.text) || params.text.trim();
    if (fallback) {
      parts.push({
        text: fallback,
        styleInstruction: params.baseStyleInstruction,
      });
    }
  }

  return parts;
}

const STYLE_OFFLINE_PROSODY: Record<
  NarratorStyleId,
  { rate: number; pitch: number; volume: number }
> = {
  documentary: { rate: 0.94, pitch: 0.98, volume: 1.0 },
  conversational: { rate: 1.02, pitch: 1.04, volume: 1.0 },
  news: { rate: 1.07, pitch: 1.0, volume: 1.0 },
  storyteller: { rate: 0.96, pitch: 1.05, volume: 1.0 },
  calm: { rate: 0.84, pitch: 0.94, volume: 0.92 },
  commercial: { rate: 1.1, pitch: 1.1, volume: 1.0 },
};

/**
 * Converts a tagged script into style- and emotion-modulated segments for offline Web Speech synthesis.
 */
export function buildOfflineProsodySegments(params: {
  text: string;
  styleId: NarratorStyleId;
  speed: number;
  pitchSemitones: number;
}): OfflineProsodySegment[] {
  const baseStyle = STYLE_OFFLINE_PROSODY[params.styleId] ?? STYLE_OFFLINE_PROSODY.conversational;
  const userPitchFactor = Math.pow(2, params.pitchSemitones / 12);
  const tokens = tokenizeScriptWithTags(params.text);
  const segments: OfflineProsodySegment[] = [];

  let activeDef: ExpressionTagDef | null = null;
  let pendingPauseMs = 0;

  for (const token of tokens) {
    if (token.type === 'tag' && token.tagId) {
      const def = lookupExpressionTag(token.tagId);
      if (!def) continue;
      if (def.kind === 'pause') {
        pendingPauseMs += def.pauseMs ?? 400;
      } else {
        activeDef = def;
        if (def.kind === 'burst') {
          pendingPauseMs += 140;
        }
      }
      continue;
    }

    const cleaned = token.value.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;

    const rate = Math.max(
      0.5,
      Math.min(2.0, baseStyle.rate * params.speed * (activeDef?.rateMultiplier ?? 1))
    );
    const pitch = Math.max(
      0.5,
      Math.min(1.8, baseStyle.pitch * userPitchFactor + (activeDef?.pitchDelta ?? 0))
    );
    const volume = Math.max(
      0.25,
      Math.min(1.0, baseStyle.volume * (activeDef?.volumeMultiplier ?? 1))
    );

    segments.push({
      text: cleaned,
      rate: Number(rate.toFixed(2)),
      pitch: Number(pitch.toFixed(2)),
      volume: Number(volume.toFixed(2)),
      pauseBeforeMs: pendingPauseMs,
      tagId: activeDef?.id,
    });
    pendingPauseMs = 0;
  }

  return segments;
}
