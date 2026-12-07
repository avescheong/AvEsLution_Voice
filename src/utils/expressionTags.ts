import type { LanguageCode, NarratorStyleId } from '../types/audio';
import expressionTagSpec from '../../shared/expression_tags.json';

export type ExpressionTagKind = 'emotion' | 'burst' | 'pause';
export type ExpressionTagCategory = 'tone' | 'reaction' | 'pacing';
export type AutoTagIntensity = 'subtle' | 'natural' | 'expressive';

export interface ExpressionTagDef {
  id: string;
  label: string;
  zhLabel: string;
  kind: ExpressionTagKind;
  category: ExpressionTagCategory;
  hint: string;
  styleCueEn?: string;
  styleCueZh?: string;
  pauseMs?: number;
  rateMultiplier?: number;
  pitchDelta?: number;
  volumeMultiplier?: number;
}

export const EXPRESSION_TAG_CATEGORIES = expressionTagSpec.categories as Array<{
  id: ExpressionTagCategory;
  label: string;
  zhLabel: string;
}>;

export const EXPRESSION_TAGS: ExpressionTagDef[] =
  expressionTagSpec.tags as ExpressionTagDef[];

const TAG_MAP = new Map<string, ExpressionTagDef>(
  EXPRESSION_TAGS.map((t) => [t.id.toLowerCase(), t])
);

const TAG_REGEX = /\[([a-zA-Z\s-]{2,24})\]/g;

export interface ScriptToken {
  type: 'text' | 'tag';
  value: string;
  tagId?: string;
  category?: ExpressionTagCategory;
  tagOrdinal?: number;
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
  let ordinal = 0;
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
      category: def.category,
      tagOrdinal: ordinal++,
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
    .replace(/([。！？，；])\s+/g, '$1')
    .trim();
}

/**
 * Removes a single tag by its 0-based tagOrdinal without disturbing surrounding text or other tags.
 */
export function removeExpressionTagAtIndex(text: string, targetOrdinal: number): string {
  const tokens = tokenizeScriptWithTags(text);
  const kept = tokens
    .filter((tok) => !(tok.type === 'tag' && tok.tagOrdinal === targetOrdinal))
    .map((tok) => tok.value)
    .join('');
  return kept
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;!?。！？，；])/g, '$1')
    .trimStart();
}

/**
 * Converts a script containing inline [tag] markers into cohesive, human-directed
 * Gemini 3.8 Flash TTS parts — using natural voice-director acting cues and clean
 * punctuation pauses instead of robotic resets or raw XML tags.
 */
export function buildTaggedSpeechParts(params: {
  text: string;
  language: LanguageCode;
  baseStyleInstruction: string;
}): TaggedSpeechPart[] {
  const tokens = tokenizeScriptWithTags(params.text);
  const parts: TaggedSpeechPart[] = [];

  let activeCue: string | null = null;
  let pendingPauseHint = '';
  let pendingPausePrefix = '';

  const continuityNote =
    params.language === 'zh'
      ? '保持同一位真人讲述者的音色连贯与自然呼吸节奏，像一气呵成的真人录音'
      : 'Maintain one continuous, natural human speaker voice with seamless breath and smooth sentence flow';

  const flushText = (rawChunk: string) => {
    const cleaned = rawChunk.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;

    const spokenText = pendingPausePrefix ? `${pendingPausePrefix}${cleaned}` : cleaned;
    pendingPausePrefix = '';

    const cuePieces = [params.baseStyleInstruction, continuityNote];
    if (pendingPauseHint) {
      cuePieces.push(pendingPauseHint);
      pendingPauseHint = '';
    }
    if (activeCue) {
      cuePieces.push(
        params.language === 'zh'
          ? `本句表演提示：${activeCue}`
          : `Acting direction for this beat: ${activeCue}`
      );
    }

    parts.push({
      text: spokenText,
      styleInstruction: cuePieces.join('. '),
    });
  };

  for (const token of tokens) {
    if (token.type === 'tag' && token.tagId) {
      const def = lookupExpressionTag(token.tagId);
      if (!def) continue;

      if (def.kind === 'pause') {
        if (def.id === 'long pause') {
          pendingPausePrefix = params.language === 'zh' ? '…… ' : '... ';
          pendingPauseHint =
            params.language === 'zh'
              ? '开口前先留出约一秒钟沉静的呼吸停顿'
              : 'Leave a calm, deliberate one-second reflective pause before starting this phrase';
        } else if (def.id === 'dramatic pause') {
          pendingPausePrefix = params.language === 'zh' ? '…… ' : '... ';
          pendingPauseHint =
            params.language === 'zh'
              ? '开口前留出富有悬念感的半秒停顿，再清晰切入重点'
              : 'Take a poised dramatic beat of silence before revealing the next line';
        } else {
          pendingPausePrefix = params.language === 'zh' ? '… ' : '... ';
          pendingPauseHint =
            params.language === 'zh'
              ? '开口前轻轻换气短停顿片刻'
              : 'Take a brief, natural breath pause before speaking';
        }
      } else {
        const cue = params.language === 'zh' ? def.styleCueZh : def.styleCueEn;
        if (cue) activeCue = cue;
      }
    } else {
      flushText(token.value);
    }
  }

  if (parts.length === 0) {
    const fallback = stripExpressionTags(params.text) || params.text.trim();
    if (fallback) {
      parts.push({
        text: fallback,
        styleInstruction: `${params.baseStyleInstruction}. ${continuityNote}`,
      });
    }
  }

  return parts;
}

const STYLE_OFFLINE_PROSODY: Record<
  NarratorStyleId,
  { rate: number; pitch: number; volume: number }
> = {
  documentary: { rate: 0.94, pitch: 0.97, volume: 1.0 },
  conversational: { rate: 1.01, pitch: 1.03, volume: 1.0 },
  news: { rate: 1.06, pitch: 1.0, volume: 1.0 },
  storyteller: { rate: 0.96, pitch: 1.04, volume: 1.0 },
  calm: { rate: 0.85, pitch: 0.94, volume: 0.92 },
  commercial: { rate: 1.09, pitch: 1.08, volume: 1.0 },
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
        pendingPauseMs += def.pauseMs ?? 420;
      } else {
        activeDef = def;
        if (def.kind === 'burst') {
          pendingPauseMs += 150;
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

const OFFLINE_STYLE_OPENING_TAG: Record<NarratorStyleId, string> = {
  documentary: '[thoughtful]',
  conversational: '[warm]',
  news: '[confident]',
  storyteller: '[deep breath]',
  calm: '[tender]',
  commercial: '[smiling]',
};

/**
 * Deterministic 100% offline Auto-tagger preserving every original word/character while
 * inserting varied, context-aware acting & pacing cues across all 30 curated performance tags.
 */
export function autoTagScriptOffline(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
  intensity: AutoTagIntensity;
}): string {
  const cleanBase = params.text.trim();
  if (!cleanBase) return '';
  if (hasExpressionTags(cleanBase)) return cleanBase;

  const maxTags =
    params.intensity === 'subtle' ? 3 : params.intensity === 'expressive' ? 8 : 5;

  const compassionEn = /\b(?:care|kindness|heart|warmth|human|compassion|love|empathy|gentle|moral|ethics|character)\b/i;
  const compassionZh = /(?:慈济|人文|关怀|温暖|善良|伦理|道德|品格|同理心|温柔|关爱|爱与)/;
  const wonderEn = /\b(?:universe|ancient|century|centuries|wonder|vast|future|breakthrough|transform|spark|infinite|magic)\b/i;
  const wonderZh = /(?:宇宙|千年|时代|风口浪尖|震撼|未来|突破|光芒|契机|诞生|奇迹)/;
  const urgentEn = /\b(?:warning|danger|risk|aggressive|profit|greed|urgent|critical|never|must|alarm|crisis)\b/i;
  const urgentZh = /(?:仅仅|不够|必须|攻击性|利益|追逐|警示|风险|紧迫|危机|关键在于|绝不能)/;
  const nostalgicEn = /\b(?:remember|childhood|years ago|used to|back then|old|lantern|harbor|memory|history)\b/i;
  const nostalgicZh = /(?:当年|曾经|记忆|回忆|过去|小时候|旧|时光|岁月)/;
  const humorEn = /\b(?:funny|laugh|joke|ironically|coffee|smile|secretly|weird|quirky)\b/i;
  const humorZh = /(?:笑|有趣|幽默|打趣|悄悄|轻松|喝杯|咖啡)/;
  const pivotEn = /\b(?:but|however|yet|suddenly|because|until|instead|actually|meanwhile|although)\b/i;
  const pivotZh = /(?:然而|但是|不过|其实|突然|因此|直到|可是|之后|反而)/;
  const speedEn = /\b(?:first|second|third|quickly|fast|race|across|simultaneously|not only)\b/i;
  const speedZh = /(?:孩子|青年|职场|不仅|迅速|紧接着|同时|一步步)/;

  const blocksRaw = cleanBase.split(/(\r?\n\s*\r?\n|\r?\n)/);
  const blocks: Array<{ sep: string | null; sents: string[] }> = [];
  const flatSentences: Array<{ bIdx: number; sIdx: number; sent: string }> = [];

  for (let bIdx = 0; bIdx < blocksRaw.length; bIdx++) {
    const block = blocksRaw[bIdx];
    if (!block || /^\s+$/.test(block)) {
      blocks.push({ sep: block, sents: [] });
      continue;
    }
    const splitSents = block
      .split(/(?<=[。！？!?\.])\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const sents = splitSents.length > 0 ? splitSents : [block.trim()];
    blocks.push({ sep: null, sents: [...sents] });
    for (let sIdx = 0; sIdx < sents.length; sIdx++) {
      flatSentences.push({ bIdx, sIdx, sent: sents[sIdx] });
    }
  }

  const totalSents = flatSentences.length;
  if (totalSents === 0) return cleanBase;

  let tagsAdded = 0;
  let lastTaggedIdx = -2;
  let lastChosenTag = '';
  const usedTags = new Set<string>();

  const pickFresh = (candidates: string[]): string => {
    for (const c of candidates) {
      if (c !== lastChosenTag && !usedTags.has(c)) return c;
    }
    for (const c of candidates) {
      if (c !== lastChosenTag) return c;
    }
    return candidates[0];
  };

  for (let flatIdx = 0; flatIdx < totalSents; flatIdx++) {
    if (tagsAdded >= maxTags) break;
    if (totalSents > 3 && flatIdx - lastTaggedIdx < 2 && flatIdx !== totalSents - 1) {
      continue;
    }

    const { bIdx, sIdx, sent } = flatSentences[flatIdx];
    const isZh = params.language === 'zh';
    const isQuestion = sent.endsWith('?') || sent.endsWith('？');
    const isExclaim = sent.endsWith('!') || sent.endsWith('！');
    const hasEllipsis = sent.includes('...') || sent.includes('……');
    const isCompassion = isZh ? compassionZh.test(sent) : compassionEn.test(sent);
    const isWonder = isZh ? wonderZh.test(sent) : wonderEn.test(sent);
    const isUrgent = isZh ? urgentZh.test(sent) : urgentEn.test(sent);
    const isNostalgic = isZh ? nostalgicZh.test(sent) : nostalgicEn.test(sent);
    const isHumor = isZh ? humorZh.test(sent) : humorEn.test(sent);
    const isPivot = isZh ? pivotZh.test(sent) : pivotEn.test(sent);
    const isSpeed = isZh ? speedZh.test(sent) : speedEn.test(sent);

    let chosenTag: string | null = null;
    if (flatIdx === 0) {
      if (isCompassion) chosenTag = '[tender]';
      else if (isNostalgic) chosenTag = '[nostalgic]';
      else if (isWonder) chosenTag = '[awe]';
      else chosenTag = OFFLINE_STYLE_OPENING_TAG[params.styleId] ?? '[thoughtful]';
    } else if (flatIdx === totalSents - 1 && totalSents >= 2) {
      if (params.styleId === 'calm' || isCompassion || isNostalgic) {
        chosenTag = pickFresh(['[softly fades]', '[relieved]', '[warm]']);
      } else if (isExclaim || params.styleId === 'commercial') {
        chosenTag = pickFresh(['[confident]', '[excited]', '[emphatic]']);
      } else {
        chosenTag = pickFresh(['[confident]', '[dramatic pause]', '[emphatic]']);
      }
    } else if (hasEllipsis) {
      chosenTag = pickFresh(['[slows down]', '[deep breath]', '[hesitates]']);
    } else if (isHumor) {
      chosenTag = pickFresh(['[chuckles]', '[smiling]', '[warm]']);
    } else if (isQuestion) {
      chosenTag = pickFresh(
        params.intensity === 'expressive'
          ? ['[curious]', '[rises]', '[short pause]']
          : ['[short pause]', '[curious]', '[rises]']
      );
    } else if (isUrgent) {
      chosenTag = pickFresh(['[serious]', '[urgent]', '[emphatic]']);
    } else if (isWonder) {
      chosenTag = pickFresh(['[awe]', '[rises]', '[surprised]']);
    } else if (isCompassion) {
      chosenTag = pickFresh(['[tender]', '[warm]', '[softly fades]']);
    } else if (isNostalgic) {
      chosenTag = pickFresh(['[nostalgic]', '[slows down]', '[sighs]']);
    } else if (isPivot) {
      chosenTag = pickFresh(
        params.styleId === 'storyteller' || params.styleId === 'documentary'
          ? ['[dramatic pause]', '[hesitates]', '[deep breath]']
          : ['[short pause]', '[confident]', '[hesitates]']
      );
    } else if (isSpeed && params.intensity !== 'subtle') {
      chosenTag = pickFresh(['[speeds up]', '[confident]', '[rises]']);
    } else if (sIdx === 0 && bIdx > 0) {
      chosenTag = pickFresh(['[deep breath]', '[short pause]', '[thoughtful]']);
    } else if (params.intensity === 'expressive' && totalSents >= 4) {
      chosenTag = pickFresh(['[warm]', '[short pause]', '[confident]']);
    }

    if (chosenTag) {
      const tagSep = isZh ? '' : ' ';
      blocks[bIdx].sents[sIdx] = `${chosenTag}${tagSep}${sent}`;
      tagsAdded++;
      lastTaggedIdx = flatIdx;
      lastChosenTag = chosenTag;
      usedTags.add(chosenTag);
    }
  }

  return blocks
    .map((b) => {
      if (b.sep !== null) return b.sep;
      const joiner = params.language === 'zh' ? '' : ' ';
      return b.sents.join(joiner);
    })
    .join('')
    .trim();
}
