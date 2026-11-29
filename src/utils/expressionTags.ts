import type { LanguageCode, NarratorStyleId } from '../types/audio';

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

export const EXPRESSION_TAG_CATEGORIES: Array<{
  id: ExpressionTagCategory;
  label: string;
  zhLabel: string;
}> = [
  { id: 'tone', label: 'Tone & Emotion', zhLabel: '情绪语气' },
  { id: 'reaction', label: 'Human Reactions', zhLabel: '自然反应' },
  { id: 'pacing', label: 'Pacing & Pauses', zhLabel: '节奏停顿' },
];

export const EXPRESSION_TAGS: ExpressionTagDef[] = [
  // Tone & Emotion (8)
  {
    id: 'thoughtful',
    label: 'thoughtful',
    zhLabel: '若有所思',
    kind: 'emotion',
    category: 'tone',
    hint: 'Reflective, unhurried curiosity before a key idea',
    styleCueEn:
      'lean in with a thoughtful, gently reflective curiosity—slightly unhurried, like thinking out loud with a friend',
    styleCueZh: '若有所思、温和沉吟，像一边思考一边娓娓道来，语速略微放缓',
    rateMultiplier: 0.93,
    pitchDelta: -0.03,
  },
  {
    id: 'warm',
    label: 'warm',
    zhLabel: '温暖',
    kind: 'emotion',
    category: 'tone',
    hint: 'Empathetic, inviting, close-mic warmth',
    styleCueEn:
      'speak with sincere, reassuring warmth and relaxed intimacy, letting the voice feel welcoming and human',
    styleCueZh: '声音温暖真诚、柔和贴近话筒，带着自然亲切的关怀感',
    rateMultiplier: 0.96,
    pitchDelta: 0.02,
  },
  {
    id: 'curious',
    label: 'curious',
    zhLabel: '好奇探索',
    kind: 'emotion',
    category: 'tone',
    hint: 'Engaging upward lift for questions and hooks',
    styleCueEn:
      'inflect with lively genuine curiosity and natural upward phrasing as if inviting the listener into a discovery',
    styleCueZh: '带着真诚的好奇与探索感，尾音自然微微上扬，引人入胜',
    rateMultiplier: 1.01,
    pitchDelta: 0.07,
  },
  {
    id: 'happy',
    label: 'happy',
    zhLabel: '开心',
    kind: 'emotion',
    category: 'tone',
    hint: 'Upbeat, bright, light-hearted joy',
    styleCueEn:
      'deliver with a genuine, light-hearted brightness and natural buoyant melody, without sounding forced',
    styleCueZh: '轻快明朗、发自内心的愉悦语调，自然生动不刻意',
    rateMultiplier: 1.04,
    pitchDelta: 0.08,
  },
  {
    id: 'excited',
    label: 'excited',
    zhLabel: '兴奋高涨',
    kind: 'emotion',
    category: 'tone',
    hint: 'High-energy momentum for breakthroughs and climaxes',
    styleCueEn:
      'build genuine forward energy and animated vocal resonance, emphasizing key words with infectious enthusiasm',
    styleCueZh: '情绪饱满、节奏明快有力，在关键词处自然抬升声量与感染力',
    rateMultiplier: 1.08,
    pitchDelta: 0.12,
  },
  {
    id: 'emphatic',
    label: 'emphatic',
    zhLabel: '强调有力',
    kind: 'emotion',
    category: 'tone',
    hint: 'Crisp, resonant weight for takeaways and rules',
    styleCueEn:
      'deliver with grounded chest resonance, deliberate stress on the core idea, and confident educator clarity',
    styleCueZh: '吐字坚定清晰、胸腔共鸣扎实，在核心结论处加重停顿与强调',
    rateMultiplier: 0.95,
    pitchDelta: -0.05,
  },
  {
    id: 'serious',
    label: 'serious',
    zhLabel: '严肃沉稳',
    kind: 'emotion',
    category: 'tone',
    hint: 'Focused, composed authority for warnings or stakes',
    styleCueEn:
      'lower the vocal center slightly into a calm, grounded, serious tone with crisp poised articulation',
    styleCueZh: '声线略微下沉，保持冷静克制、专注严肃的叙事分量',
    rateMultiplier: 0.92,
    pitchDelta: -0.07,
  },
  {
    id: 'whisper',
    label: 'whisper',
    zhLabel: '轻声耳语',
    kind: 'emotion',
    category: 'tone',
    hint: 'Hushed, close-mic secret or intimate aside',
    styleCueEn:
      'drop into a soft, breathy, intimate close-microphone whisper as if sharing a quiet secret',
    styleCueZh: '压低声量、贴近话筒轻声耳语，像悄悄分享一个秘密般柔和克制',
    rateMultiplier: 0.89,
    pitchDelta: -0.05,
    volumeMultiplier: 0.56,
  },

  // Human Reactions (6)
  {
    id: 'chuckles',
    label: 'chuckles',
    zhLabel: '轻笑',
    kind: 'burst',
    category: 'reaction',
    hint: 'Brief amused chuckle woven naturally into speech',
    styleCueEn:
      'begin with a brief, natural, warm amused chuckle and continue speaking with a light smile in the voice',
    styleCueZh: '句首带出一声自然轻微的笑声，随后含笑轻松说出下文',
    rateMultiplier: 1.02,
    pitchDelta: 0.06,
  },
  {
    id: 'laughs softly',
    label: 'laughs softly',
    zhLabel: '柔和笑声',
    kind: 'burst',
    category: 'reaction',
    hint: 'Gentle warm laugh for humorous turns',
    styleCueEn:
      'let out a relaxed, gentle breathy laugh before delivering the line warmly and conversationally',
    styleCueZh: '轻柔放松地笑一声，用轻松亲切的聊天口吻继续讲述',
    rateMultiplier: 1.03,
    pitchDelta: 0.08,
  },
  {
    id: 'smiling',
    label: 'smiling',
    zhLabel: '微笑语调',
    kind: 'emotion',
    category: 'reaction',
    hint: 'Audible warmth of speaking through a subtle smile',
    styleCueEn:
      'speak audibly through a subtle, relaxed smile—warm, approachable, and effortlessly engaging',
    styleCueZh: '带着自然微笑的口吻说话，尾音柔和亲切、充满亲和力',
    rateMultiplier: 1.0,
    pitchDelta: 0.05,
  },
  {
    id: 'surprised',
    label: 'surprised',
    zhLabel: '惊讶',
    kind: 'emotion',
    category: 'reaction',
    hint: 'Sudden realization or unexpected twist',
    styleCueEn:
      'react with spontaneous, authentic surprise—crisp onset and bright upward inflection on the unexpected detail',
    styleCueZh: '真情流露的意外与惊讶，起音利落、在反转处语调自然扬起',
    rateMultiplier: 1.05,
    pitchDelta: 0.12,
  },
  {
    id: 'sighs',
    label: 'sighs',
    zhLabel: '轻叹',
    kind: 'burst',
    category: 'reaction',
    hint: 'Soft reflective exhale before a poignant line',
    styleCueEn:
      'take a quiet, soft reflective sigh and gentle exhale, then speak softly with human vulnerability',
    styleCueZh: '轻轻叹一口舒缓的气，随后用柔和坦诚的语气缓缓说出',
    rateMultiplier: 0.9,
    pitchDelta: -0.05,
  },
  {
    id: 'gasp',
    label: 'gasp',
    zhLabel: '惊呼',
    kind: 'burst',
    category: 'reaction',
    hint: 'Quick sharp intake of breath at a sudden turn',
    styleCueEn:
      'take a quick, subtle startled breath in as the twist hits, then speak with heightened immediacy',
    styleCueZh: '在转折瞬间短促轻吸一口气，紧接着用紧迫生动的语气衔接下文',
    rateMultiplier: 1.06,
    pitchDelta: 0.11,
  },
  {
    id: 'clears throat',
    label: 'clears throat',
    zhLabel: '轻咳润嗓',
    kind: 'burst',
    category: 'reaction',
    hint: 'Subtle human throat clear before a formal statement',
    styleCueEn:
      'give a very subtle, natural gentle throat clear before speaking with poised, clear composure',
    styleCueZh: '极轻自然地润嗓停顿一下，随后用清晰沉稳的口吻正式开口',
    rateMultiplier: 0.97,
    pitchDelta: -0.02,
  },

  // Pacing & Pauses (4)
  {
    id: 'short pause',
    label: 'short pause',
    zhLabel: '短停顿',
    kind: 'pause',
    category: 'pacing',
    hint: 'Natural half-second breath beat',
    pauseMs: 420,
  },
  {
    id: 'dramatic pause',
    label: 'dramatic pause',
    zhLabel: '悬念停顿',
    kind: 'pause',
    category: 'pacing',
    hint: 'Intentional beat before a reveal or punchline',
    pauseMs: 680,
  },
  {
    id: 'long pause',
    label: 'long pause',
    zhLabel: '长停顿',
    kind: 'pause',
    category: 'pacing',
    hint: 'Full reflective pause between scenes or thoughts',
    pauseMs: 920,
  },
  {
    id: 'slows down',
    label: 'slows down',
    zhLabel: '放慢语速',
    kind: 'emotion',
    category: 'pacing',
    hint: 'Unhurried cadence so complex points land clearly',
    styleCueEn:
      'intentionally slow the cadence and give each word extra breathing room so the idea lands with unmistakable clarity',
    styleCueZh: '有意识地放慢语速，字字清晰从容，让听众充分消化这一关键观点',
    rateMultiplier: 0.85,
    pitchDelta: -0.03,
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
  news: '[serious]',
  storyteller: '[thoughtful]',
  calm: '[calm]',
  commercial: '[smiling]',
};

/**
 * Deterministic 100% offline Auto-tagger preserving every original word/character while
 * inserting balanced pacing & acting tags when offline or when no API key is configured.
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
  const pivotEn = /\b(?:but|however|yet|suddenly|because|until|instead|actually|meanwhile)\b/i;
  const pivotZh = /(?:然而|但是|不过|其实|突然|因此|直到|可是)/;
  const takeawayEn = /\b(?:never|always|every|remember|finally|the secret|in truth|that is why)\b/i;
  const takeawayZh = /(?:记住|其实真正|最重要的是|归根结底|正因如此|永远|终于)/;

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

  for (let flatIdx = 0; flatIdx < totalSents; flatIdx++) {
    if (tagsAdded >= maxTags) break;
    if (totalSents > 3 && flatIdx - lastTaggedIdx < 2 && flatIdx !== totalSents - 1) {
      continue;
    }

    const { bIdx, sIdx, sent } = flatSentences[flatIdx];
    const isPivot =
      params.language === 'zh' ? pivotZh.test(sent) : pivotEn.test(sent);
    const isQuestion = sent.endsWith('?') || sent.endsWith('？');
    const hasEllipsis = sent.includes('...') || sent.includes('……');
    const isTakeaway =
      params.language === 'zh' ? takeawayZh.test(sent) : takeawayEn.test(sent);

    let chosenTag: string | null = null;
    if (flatIdx === 0) {
      chosenTag = OFFLINE_STYLE_OPENING_TAG[params.styleId] ?? '[thoughtful]';
    } else if (flatIdx === totalSents - 1 && totalSents >= 2) {
      if (params.intensity === 'subtle') {
        chosenTag = '[dramatic pause]';
      } else if (params.styleId === 'calm') {
        chosenTag = '[slows down]';
      } else {
        chosenTag = sent.length > 35 ? '[dramatic pause]' : '[emphatic]';
      }
    } else if (hasEllipsis) {
      chosenTag = '[slows down]';
    } else if (isQuestion) {
      chosenTag = params.intensity === 'expressive' ? '[curious]' : '[short pause]';
    } else if (isPivot) {
      chosenTag =
        params.styleId === 'documentary' || params.styleId === 'storyteller'
          ? '[dramatic pause]'
          : '[short pause]';
    } else if (sIdx === 0 && bIdx > 0) {
      chosenTag = '[short pause]';
    } else if (isTakeaway && params.intensity !== 'subtle') {
      chosenTag = '[emphatic]';
    } else if (params.intensity === 'expressive' && totalSents >= 4) {
      chosenTag = flatIdx % 2 === 1 ? '[warm]' : '[short pause]';
    }

    if (chosenTag) {
      const tagSep = params.language === 'zh' ? '' : ' ';
      blocks[bIdx].sents[sIdx] = `${chosenTag}${tagSep}${sent}`;
      tagsAdded++;
      lastTaggedIdx = flatIdx;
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
