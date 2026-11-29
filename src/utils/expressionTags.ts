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
  {
    id: 'tender',
    label: 'tender',
    zhLabel: '温柔动情',
    kind: 'emotion',
    category: 'tone',
    hint: 'Heartfelt, gentle sincerity for human stories and compassion',
    styleCueEn:
      'speak with deep, genuine tenderness and unhurried gentleness, as if honoring something precious',
    styleCueZh: '温柔动情、充满人文关怀与真挚温度，语调柔缓细腻',
    rateMultiplier: 0.91,
    pitchDelta: -0.02,
    volumeMultiplier: 0.92,
  },
  {
    id: 'awe',
    label: 'awe',
    zhLabel: '赞叹敬畏',
    kind: 'emotion',
    category: 'tone',
    hint: 'Quiet wonder and scale for discoveries, cosmos, or breakthroughs',
    styleCueEn:
      'deliver with quiet, breathless wonder and spacious resonance as if beholding something vast',
    styleCueZh: '带着发自内心的惊叹与敬畏感，呼吸舒展，呈现宏阔的画面感',
    rateMultiplier: 0.9,
    pitchDelta: 0.04,
  },
  {
    id: 'confident',
    label: 'confident',
    zhLabel: '自信笃定',
    kind: 'emotion',
    category: 'tone',
    hint: 'Clear, self-assured conviction for key principles and conclusions',
    styleCueEn:
      'project crisp, poised conviction and warm authority with steady forward cadence',
    styleCueZh: '自信从容、吐字笃定干脆，带着令人信服的稳重力量',
    rateMultiplier: 1.0,
    pitchDelta: 0.02,
  },
  {
    id: 'nostalgic',
    label: 'nostalgic',
    zhLabel: '怀旧温情',
    kind: 'emotion',
    category: 'tone',
    hint: 'Bittersweet warmth for memories, history, and bygone days',
    styleCueEn:
      'adopt a warm, softly wistful, nostalgic tone as if recalling a treasured memory',
    styleCueZh: '带着柔和的怀旧感与时光温度，像缓缓翻开一段珍贵回忆',
    rateMultiplier: 0.9,
    pitchDelta: -0.04,
  },
  {
    id: 'urgent',
    label: 'urgent',
    zhLabel: '紧迫感',
    kind: 'emotion',
    category: 'tone',
    hint: 'Heightened stakes, immediacy, and razor-sharp focus',
    styleCueEn:
      'tighten the pacing with crisp intensity and unmistakable urgency so listeners lean in',
    styleCueZh: '节奏紧凑利落、充满迫切感与分秒必争的张力，直击重点',
    rateMultiplier: 1.08,
    pitchDelta: 0.06,
  },

  // Human Reactions (10)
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
  {
    id: 'deep breath',
    label: 'deep breath',
    zhLabel: '深呼吸',
    kind: 'burst',
    category: 'reaction',
    hint: 'Slow restorative breath before a weighty transition or confession',
    styleCueEn:
      'take a calm, audible restorative breath in and pause briefly before speaking with grounded honesty',
    styleCueZh: '先自然深吸一口气稳住心神，再沉静坦诚地开口讲述',
    pauseMs: 360,
    rateMultiplier: 0.93,
    pitchDelta: -0.03,
  },
  {
    id: 'hesitates',
    label: 'hesitates',
    zhLabel: '略作停顿',
    kind: 'burst',
    category: 'reaction',
    hint: 'Brief candid hesitation while searching for the exact right word',
    styleCueEn:
      'hesitate subtly for a split second mid-thought before finding the right words naturally',
    styleCueZh: '语气略微犹豫斟酌半拍，随后自然接上核心表达，更显真实',
    pauseMs: 340,
    rateMultiplier: 0.94,
    pitchDelta: 0.02,
  },
  {
    id: 'relieved',
    label: 'relieved',
    zhLabel: '松了口气',
    kind: 'burst',
    category: 'reaction',
    hint: 'Warm exhale of relief when tension resolves positively',
    styleCueEn:
      'let out a soft, genuine breath of relief and continue in an eased, reassuring tone',
    styleCueZh: '如释重负地轻轻呼出一口气，声音随之松弛下来，温柔安心',
    pauseMs: 280,
    rateMultiplier: 0.96,
    pitchDelta: 0.03,
  },

  // Pacing & Pauses (7)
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
  {
    id: 'speeds up',
    label: 'speeds up',
    zhLabel: '加快节奏',
    kind: 'emotion',
    category: 'pacing',
    hint: 'Brisk energetic tempo for sequences, action, or lively highlights',
    styleCueEn:
      'pick up the pace smoothly with crisp momentum and bright forward energy',
    styleCueZh: '顺畅加快语速、轻快干脆地推进节奏，充满动感',
    rateMultiplier: 1.13,
    pitchDelta: 0.05,
  },
  {
    id: 'rises',
    label: 'rises',
    zhLabel: '语调上扬',
    kind: 'emotion',
    category: 'pacing',
    hint: 'Ascending pitch arc building anticipation before a turn',
    styleCueEn:
      'lift the pitch smoothly toward the end of the phrase to create lively anticipation',
    styleCueZh: '尾音与句势逐渐扬起，营造期待感与向上张力',
    rateMultiplier: 1.03,
    pitchDelta: 0.1,
  },
  {
    id: 'softly fades',
    label: 'softly fades',
    zhLabel: '轻柔收尾',
    kind: 'emotion',
    category: 'pacing',
    hint: 'Gentle trailing fade for quiet closing thoughts or reflective endings',
    styleCueEn:
      'gradually soften volume and slow the final words into a calm, lingering close',
    styleCueZh: '声音逐渐放轻放缓，在句末留下余韵悠长的温柔收尾',
    rateMultiplier: 0.87,
    pitchDelta: -0.05,
    volumeMultiplier: 0.78,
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
