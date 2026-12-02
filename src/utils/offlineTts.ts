import type { LanguageCode, NarratorStyleId, VoiceName } from '../types/audio';
import { resolvePublicAssetUrl } from './assetUrl';
import {
  buildOfflineProsodySegments,
  stripExpressionTags,
} from './expressionTags';

export type OfflineBundledVoiceId =
  | 'OfflineQuentin'
  | 'OfflineFemale'
  | 'OfflineMale'
  | 'ElderMan';

export function isBundledOfflineVoice(
  voiceName: VoiceName
): voiceName is OfflineBundledVoiceId {
  return (
    voiceName === 'OfflineQuentin' ||
    voiceName === 'OfflineFemale' ||
    voiceName === 'OfflineMale' ||
    voiceName === 'ElderMan'
  );
}

export const QUENTIN_REFERENCE_URLS = {
  en: '/offline-voices/quentin-en-documentary.wav',
  zh: '/offline-voices/quentin-zh-documentary.wav',
} as const;

export interface OfflineStyleClip {
  language: LanguageCode;
  styleId: NarratorStyleId;
  title: string;
  text: string;
  url: string;
}

export const OFFLINE_FEMALE_CLIPS: OfflineStyleClip[] = [
  {
    language: 'en',
    styleId: 'documentary',
    title: 'Clara Offline — Documentary',
    text: 'Across quiet coastal valleys, light shifts slowly over ancient stone, revealing stories shaped by centuries of wind and tide.',
    url: '/offline-voices/clara-en-documentary.wav',
  },
  {
    language: 'en',
    styleId: 'conversational',
    title: 'Clara Offline — Conversational',
    text: 'Welcome back to AvESLuTion Voice. Grab a coffee, settle in, and let us turn your ideas into natural speech.',
    url: '/offline-voices/clara-en-conversational.wav',
  },
  {
    language: 'en',
    styleId: 'news',
    title: 'Clara Offline — News Anchor',
    text: 'Good evening. Today global audio creators are adopting bilingual voice studios to deliver faster, clearer daily briefings.',
    url: '/offline-voices/clara-en-news.wav',
  },
  {
    language: 'en',
    styleId: 'storyteller',
    title: 'Clara Offline — Storyteller',
    text: 'Just before midnight, the brass lantern flickered once, and a soft footstep echoed across the empty wooden bridge.',
    url: '/offline-voices/clara-en-storyteller.wav',
  },
  {
    language: 'en',
    styleId: 'calm',
    title: 'Clara Offline — Calm & Meditative',
    text: 'Take a slow, steady breath in. Let your shoulders relax, and allow the quiet rhythm of the room to ground you.',
    url: '/offline-voices/clara-en-calm.wav',
  },
  {
    language: 'en',
    styleId: 'commercial',
    title: 'Clara Offline — Commercial',
    text: 'Meet AvESLuTion Voice! Craft crisp English and Chinese voiceovers in seconds, with expressive pacing ready to share anywhere.',
    url: '/offline-voices/clara-en-commercial.wav',
  },
  {
    language: 'zh',
    styleId: 'documentary',
    title: '克莱拉离线女声 — 纪录片旁白',
    text: '清晨的薄雾掠过古老的石桥，流水静静流淌，见证着这座水乡数百年来的岁月变迁。',
    url: '/offline-voices/clara-zh-documentary.wav',
  },
  {
    language: 'zh',
    styleId: 'conversational',
    title: '克莱拉离线女声 — 自然对话',
    text: '欢迎回到 AvESLuTion Voice，放轻松，让我们一起把你的文字变成温暖自然的语音作品。',
    url: '/offline-voices/clara-zh-conversational.wav',
  },
  {
    language: 'zh',
    styleId: 'news',
    title: '克莱拉离线女声 — 新闻播报',
    text: '各位观众晚上好。今天我们来关注双语语音创作工具如何帮助内容团队更高效地完成日常播报。',
    url: '/offline-voices/clara-zh-news.wav',
  },
  {
    language: 'zh',
    styleId: 'storyteller',
    title: '克莱拉离线女声 — 有声书讲述',
    text: '午夜将至，檐下的铜灯轻轻摇曳，远处木桥上传来一阵轻柔而神秘的脚步声。',
    url: '/offline-voices/clara-zh-storyteller.wav',
  },
  {
    language: 'zh',
    styleId: 'calm',
    title: '克莱拉离线女声 — 舒缓冥想',
    text: '请轻轻闭上眼睛，慢慢吸气，放松双肩，让舒缓平稳的呼吸带你进入宁静的此刻。',
    url: '/offline-voices/clara-zh-calm.wav',
  },
  {
    language: 'zh',
    styleId: 'commercial',
    title: '克莱拉离线女声 — 广告解说',
    text: '全新 AvESLuTion Voice 语音工作室！中英双语自然发声，几秒即可导出清晰音频，立即开启创作！',
    url: '/offline-voices/clara-zh-commercial.wav',
  },
];

export const OFFLINE_MALE_CLIPS: OfflineStyleClip[] = [
  {
    language: 'en',
    styleId: 'documentary',
    title: 'Miles Offline — Documentary',
    text: 'High above the volcanic ridge, golden dawn illuminates a vast network of alpine rivers feeding the valleys below.',
    url: '/offline-voices/miles-en-documentary.wav',
  },
  {
    language: 'en',
    styleId: 'conversational',
    title: 'Miles Offline — Conversational',
    text: 'Hey there, welcome to AvESLuTion Voice! Drop your script right in, tweak the pacing, and let us bring your ideas to life.',
    url: '/offline-voices/miles-en-conversational.wav',
  },
  {
    language: 'en',
    styleId: 'news',
    title: 'Miles Offline — News Anchor',
    text: 'Good morning. Innovation across independent media studios is accelerating as bilingual creators adopt instant offline voice tools.',
    url: '/offline-voices/miles-en-news.wav',
  },
  {
    language: 'en',
    styleId: 'storyteller',
    title: 'Miles Offline — Storyteller',
    text: 'With a crisp snap of the compass lid, Julian grinned at the horizon and raced toward the waiting airship.',
    url: '/offline-voices/miles-en-storyteller.wav',
  },
  {
    language: 'en',
    styleId: 'calm',
    title: 'Miles Offline — Calm & Meditative',
    text: 'Pause for a moment and take a clear, refreshing breath. Feel your focus settle as the rhythm slows around you.',
    url: '/offline-voices/miles-en-calm.wav',
  },
  {
    language: 'en',
    styleId: 'commercial',
    title: 'Miles Offline — Commercial',
    text: 'Power up your next launch with AvESLuTion Voice! Crisp English and Chinese voiceovers with bright energy, ready to export in seconds!',
    url: '/offline-voices/miles-en-commercial.wav',
  },
  {
    language: 'zh',
    styleId: 'documentary',
    title: '迈尔斯离线男声 — 纪录片旁白',
    text: '清晨的阳光洒满辽阔的高原山脊，奔腾的雪水穿过峡谷，为远方的绿洲注入生生不息的活力。',
    url: '/offline-voices/miles-zh-documentary.wav',
  },
  {
    language: 'zh',
    styleId: 'conversational',
    title: '迈尔斯离线男声 — 自然对话',
    text: '嗨，欢迎来到 AvESLuTion Voice！把你的灵感写下来，挑一个喜欢的风格，咱们马上让文字开口说话。',
    url: '/offline-voices/miles-zh-conversational.wav',
  },
  {
    language: 'zh',
    styleId: 'news',
    title: '迈尔斯离线男声 — 新闻播报',
    text: '各位听众早上好。今天为您带来最新科技播报，越来越多创作者正在使用离线双语语音工具提升制作效率。',
    url: '/offline-voices/miles-zh-news.wav',
  },
  {
    language: 'zh',
    styleId: 'storyteller',
    title: '迈尔斯离线男声 — 有声书讲述',
    text: '咔嗒一声合上黄铜罗盘，少年望向云海尽头灿烂的晨光，迈开脚步朝远方的飞艇奔去。',
    url: '/offline-voices/miles-zh-storyteller.wav',
  },
  {
    language: 'zh',
    styleId: 'calm',
    title: '迈尔斯离线男声 — 舒缓冥想',
    text: '放慢手头的节奏，轻轻吸一口清新的空气，让清晰平稳的呼吸为你带来焕然一新的平静。',
    url: '/offline-voices/miles-zh-calm.wav',
  },
  {
    language: 'zh',
    styleId: 'commercial',
    title: '迈尔斯离线男声 — 广告解说',
    text: '立即体验 AvESLuTion Voice 语音工作室！明亮饱满的中英双语播音，全风格离线可用，一键导出高清音频！',
    url: '/offline-voices/miles-zh-commercial.wav',
  },
];

export const OFFLINE_QUENTIN_CLIPS: OfflineStyleClip[] = [
  {
    language: 'en',
    styleId: 'documentary',
    title: 'Quentin Cloned — Documentary',
    text: 'Every second, billions of lines of code face a single question. What happens next? Without decision-making, a computer is just a fast calculator following one rigid track from top to bottom.',
    url: '/offline-voices/quentin-en-documentary.wav',
  },
  {
    language: 'en',
    styleId: 'conversational',
    title: 'Quentin Cloned — Conversational',
    text: 'When Guido van Rossum released Python in 1991, he wanted code to read like plain English.',
    url: '/offline-voices/quentin-en-conversational.wav',
  },
  {
    language: 'en',
    styleId: 'news',
    title: 'Quentin Cloned — News & Educator',
    text: 'In 1854, mathematician George Boole proved that logic boils down to two stark answers: true or false.',
    url: '/offline-voices/quentin-en-news.wav',
  },
  {
    language: 'en',
    styleId: 'storyteller',
    title: 'Quentin Cloned — Storyteller',
    text: 'Think of an if, elif, and else chain like a railway junction with a single locomotive approaching at full speed.',
    url: '/offline-voices/quentin-en-storyteller.wav',
  },
  {
    language: 'en',
    styleId: 'calm',
    title: 'Quentin Cloned — Calm & Measured',
    text: 'Put those three pieces together: comparison operators, ordered if, elif, else branches, and clean four-space indentation, and static instructions come alive.',
    url: '/offline-voices/quentin-en-calm.wav',
  },
  {
    language: 'en',
    styleId: 'commercial',
    title: 'Quentin Cloned — Commercial Climax',
    text: 'Your program can guard a password, steer a game character, or trigger an alert the instant a sensor crosses a threshold. Code does not become smart by doing more math. It becomes smart the moment it learns to choose!',
    url: '/offline-voices/quentin-en-commercial.wav',
  },
  {
    language: 'zh',
    styleId: 'documentary',
    title: '昆汀离线克隆 — 纪录片旁白',
    text: '2026年7月，在阳光洒落的槟城教室里，17位三阶班学生拿起了画笔与电脑。',
    url: '/offline-voices/quentin-zh-documentary.wav',
  },
  {
    language: 'zh',
    styleId: 'conversational',
    title: '昆汀离线克隆 — 自然讲述',
    text: '一行行纯净的 Python 程式码，他们写下温柔的约定：没有武器，纯素蔬食，以善为本。',
    url: '/offline-voices/quentin-zh-conversational.wav',
  },
  {
    language: 'zh',
    styleId: 'news',
    title: '昆汀离线克隆 — 资讯播报',
    text: '在云海彼端，坐落着由金色程式码连接的四大圣域——派森尼亚。',
    url: '/offline-voices/quentin-zh-news.wav',
  },
  {
    language: 'zh',
    styleId: 'storyteller',
    title: '昆汀离线克隆 — 有声书讲述',
    text: '然而在幽暗遗迹里，孤独的 Vex 解开了安全锁，唤醒魔王 Malcode，也触动了十七道流星召唤。',
    url: '/offline-voices/quentin-zh-storyteller.wav',
  },
  {
    language: 'zh',
    styleId: 'calm',
    title: '昆汀离线克隆 — 舒缓温和',
    text: '发光的莲花花瓣温柔接住大家，凯英雄、小火与露米娜长老在派森尼亚草原迎接十七位守护者。',
    url: '/offline-voices/quentin-zh-calm.wav',
  },
  {
    language: 'zh',
    styleId: 'commercial',
    title: '昆汀离线克隆 — 燃情高潮',
    text: '地平线彼端，四大圣域升起耀眼的法典信号。十七支画笔，四大圣域，他们的冒险才正要展开！',
    url: '/offline-voices/quentin-zh-commercial.wav',
  },
];

export const OFFLINE_ARTHUR_CLIPS: OfflineStyleClip[] = [
  {
    language: 'en',
    styleId: 'documentary',
    title: 'Arthur Aged Baritone — Documentary',
    text: 'Long before steel bridges crossed the strait, wooden lighthouses guided weary sailors safely past the shoals.',
    url: '/offline-voices/arthur-en-documentary.wav',
  },
  {
    language: 'en',
    styleId: 'conversational',
    title: 'Arthur Aged Baritone — Conversational',
    text: 'Pull up a chair by the window, friend. A good story never hurries, and neither should we.',
    url: '/offline-voices/arthur-en-conversational.wav',
  },
  {
    language: 'en',
    styleId: 'news',
    title: 'Arthur Aged Baritone — News Anchor',
    text: 'Good evening. Tonight marks fifty years since the old clock tower first chimed above the harbor square.',
    url: '/offline-voices/arthur-en-news.wav',
  },
  {
    language: 'en',
    styleId: 'storyteller',
    title: 'Arthur Aged Baritone — Storyteller',
    text: 'The old watchmaker held the brass gear to the lantern light, knowing every patient turn brings tomorrow closer.',
    url: '/offline-voices/arthur-en-storyteller.wav',
  },
  {
    language: 'en',
    styleId: 'calm',
    title: 'Arthur Aged Baritone — Calm & Meditative',
    text: 'Listen to the quiet tick of the room. Let each unhurried breath settle your thoughts like still evening water.',
    url: '/offline-voices/arthur-en-calm.wav',
  },
  {
    language: 'en',
    styleId: 'commercial',
    title: 'Arthur Aged Baritone — Commercial',
    text: 'Craft timeless narration with AvESLuTion Voice. Deep seasoned warmth and rich character, ready in seconds offline.',
    url: '/offline-voices/arthur-en-commercial.wav',
  },
  {
    language: 'zh',
    styleId: 'documentary',
    title: '亚瑟沉稳男低音 — 纪录片旁白',
    text: '早在跨海大桥建成之前，老灯塔守望了这片海域整整半个世纪，见证过无数归帆的夜晚。',
    url: '/offline-voices/arthur-zh-documentary.wav',
  },
  {
    language: 'zh',
    styleId: 'conversational',
    title: '亚瑟沉稳男低音 — 自然对话',
    text: '来，坐下喝杯热茶吧，老朋友。好故事从来不急着赶路，咱们慢慢往下听。',
    url: '/offline-voices/arthur-zh-conversational.wav',
  },
  {
    language: 'zh',
    styleId: 'news',
    title: '亚瑟沉稳男低音 — 新闻播报',
    text: '各位听众晚上好。今晚带您回顾海港老钟楼半个世纪以来的声音记忆与城市变迁。',
    url: '/offline-voices/arthur-zh-news.wav',
  },
  {
    language: 'zh',
    styleId: 'storyteller',
    title: '亚瑟沉稳男低音 — 有声书讲述',
    text: '老钟表匠借着油灯仔细擦拭黄铜齿轮，他知道每一次耐心的校准，都在唤醒沉睡的时光。',
    url: '/offline-voices/arthur-zh-storyteller.wav',
  },
  {
    language: 'zh',
    styleId: 'calm',
    title: '亚瑟沉稳男低音 — 舒缓冥想',
    text: '放慢呼吸，听一听夜晚安静的风声，让心绪像沉静的湖水一样渐渐平稳下来。',
    url: '/offline-voices/arthur-zh-calm.wav',
  },
  {
    language: 'zh',
    styleId: 'commercial',
    title: '亚瑟沉稳男低音 — 广告解说',
    text: '体验 AvESLuTion Voice，赋予作品厚重沉稳的长者质感，双语离线直出高清人声！',
    url: '/offline-voices/arthur-zh-commercial.wav',
  },
];

export function getOfflineClipsForVoice(
  voiceId: OfflineBundledVoiceId = 'OfflineFemale'
): OfflineStyleClip[] {
  if (voiceId === 'ElderMan') return OFFLINE_ARTHUR_CLIPS;
  if (voiceId === 'OfflineQuentin') return OFFLINE_QUENTIN_CLIPS;
  return voiceId === 'OfflineMale' ? OFFLINE_MALE_CLIPS : OFFLINE_FEMALE_CLIPS;
}

export function getOfflineStyleClip(
  language: LanguageCode,
  styleId: NarratorStyleId,
  voiceId: OfflineBundledVoiceId = 'OfflineFemale'
): OfflineStyleClip {
  const clips = getOfflineClipsForVoice(voiceId);
  return (
    clips.find((c) => c.language === language && c.styleId === styleId) ??
    clips[0]
  );
}

export function findMatchingOfflineStyleClip(
  text: string,
  language: LanguageCode,
  styleId: NarratorStyleId,
  voiceId: OfflineBundledVoiceId = 'OfflineFemale'
): OfflineStyleClip | null {
  const normalized = stripExpressionTags(text).trim();
  const clip = getOfflineStyleClip(language, styleId, voiceId);
  if (normalized === clip.text.trim()) {
    return clip;
  }
  return null;
}

export async function loadOfflineStyleWavBytes(
  language: LanguageCode,
  styleId: NarratorStyleId,
  voiceId: OfflineBundledVoiceId = 'OfflineFemale'
): Promise<Uint8Array> {
  const clip = getOfflineStyleClip(language, styleId, voiceId);
  const res = await fetch(resolvePublicAssetUrl(clip.url));
  if (!res.ok) {
    const label =
      voiceId === 'ElderMan'
        ? 'Arthur aged baritone'
        : voiceId === 'OfflineQuentin'
          ? 'Quentin cloned'
          : voiceId === 'OfflineMale'
            ? 'offline male'
            : 'offline female';
    throw new Error(`Could not load bundled ${label} voice clip.`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

const PREFERRED_EN_FEMALE_PATTERNS = [
  /samantha/i,
  /ava/i,
  /aria/i,
  /jenny/i,
  /allison/i,
  /victoria/i,
  /karen/i,
  /moira/i,
  /zira/i,
  /google us english/i,
  /female/i,
];

const PREFERRED_ZH_FEMALE_PATTERNS = [
  /tingting/i,
  /xiaoxiao/i,
  /xiaoyi/i,
  /meijia/i,
  /yaoyao/i,
  /huihui/i,
  /yating/i,
  /google 普通话/i,
  /mandarin/i,
  /female/i,
];

const PREFERRED_EN_MALE_PATTERNS = [
  /alex/i,
  /daniel/i,
  /aaron/i,
  /guy/i,
  /david/i,
  /ryan/i,
  /mark/i,
  /matthew/i,
  /google uk english male/i,
  /male/i,
];

const PREFERRED_ZH_MALE_PATTERNS = [
  /yunxi/i,
  /yunjian/i,
  /yunyang/i,
  /kangkang/i,
  /sinji/i,
  /male/i,
];

export function selectOfflineBrowserVoice(
  language: LanguageCode,
  gender: 'Female' | 'Male' = 'Female'
): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const langPrefix = language === 'zh' ? 'zh' : 'en';
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const pool = langVoices.length > 0 ? langVoices : voices;
  const patterns =
    gender === 'Male'
      ? language === 'zh'
        ? PREFERRED_ZH_MALE_PATTERNS
        : PREFERRED_EN_MALE_PATTERNS
      : language === 'zh'
        ? PREFERRED_ZH_FEMALE_PATTERNS
        : PREFERRED_EN_FEMALE_PATTERNS;

  // Prefer local/offline voices matching the requested timbre & gender
  for (const pattern of patterns) {
    const localHit = pool.find((v) => v.localService && pattern.test(v.name));
    if (localHit) return localHit;
  }
  for (const pattern of patterns) {
    const anyHit = pool.find((v) => pattern.test(v.name));
    if (anyHit) return anyHit;
  }

  return pool.find((v) => v.localService) ?? pool[0] ?? null;
}

export function selectWarmFemaleBrowserVoice(
  language: LanguageCode
): SpeechSynthesisVoice | null {
  return selectOfflineBrowserVoice(language, 'Female');
}

export function selectBrightMaleBrowserVoice(
  language: LanguageCode
): SpeechSynthesisVoice | null {
  return selectOfflineBrowserVoice(language, 'Male');
}

export function isOfflineSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export interface OfflineSpeechRunHandle {
  stop: () => void;
}

/**
 * Speaks a custom English or Chinese script 100% offline using the browser's local SpeechSynthesis engine,
 * honoring narrator style curves and inline [tag] expressive cues.
 */
export function speakOfflineScript(params: {
  text: string;
  language: LanguageCode;
  styleId: NarratorStyleId;
  speed: number;
  pitchSemitones: number;
  gender?: 'Female' | 'Male';
  onSegmentStart?: (index: number, total: number) => void;
  onComplete?: () => void;
  onError?: (message: string) => void;
}): OfflineSpeechRunHandle {
  if (!isOfflineSpeechSynthesisSupported()) {
    params.onError?.('Offline local speech synthesis is not supported in this browser.');
    return { stop: () => {} };
  }

  const segments = buildOfflineProsodySegments({
    text: params.text,
    styleId: params.styleId,
    speed: params.speed,
    pitchSemitones: params.pitchSemitones,
  });

  if (segments.length === 0) {
    params.onComplete?.();
    return { stop: () => {} };
  }

  window.speechSynthesis.cancel();
  let cancelled = false;
  let timerId: number | null = null;
  const targetGender = params.gender ?? 'Female';
  const voice = selectOfflineBrowserVoice(params.language, targetGender);

  const speakIndex = (idx: number) => {
    if (cancelled) return;
    if (idx >= segments.length) {
      params.onComplete?.();
      return;
    }

    const seg = segments[idx];
    const startUtterance = () => {
      if (cancelled) return;
      params.onSegmentStart?.(idx, segments.length);

      const utterance = new SpeechSynthesisUtterance(seg.text);
      utterance.lang = params.language === 'zh' ? 'zh-CN' : 'en-US';
      if (voice) utterance.voice = voice;
      utterance.rate =
        targetGender === 'Male'
          ? Math.max(0.5, Math.min(2.0, Number((seg.rate * 1.03).toFixed(2))))
          : seg.rate;
      utterance.pitch =
        targetGender === 'Male'
          ? Math.max(0.5, Math.min(2.0, Number((seg.pitch * 1.02).toFixed(2))))
          : seg.pitch;
      utterance.volume = seg.volume;

      utterance.onend = () => {
        if (!cancelled) speakIndex(idx + 1);
      };
      utterance.onerror = (ev) => {
        if (cancelled) return;
        if (ev.error === 'interrupted' || ev.error === 'canceled') return;
        params.onError?.('Offline voice playback was interrupted.');
      };
      window.speechSynthesis.speak(utterance);
    };

    if (seg.pauseBeforeMs > 0) {
      timerId = window.setTimeout(startUtterance, seg.pauseBeforeMs);
    } else {
      startUtterance();
    }
  };

  speakIndex(0);

  return {
    stop: () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      window.speechSynthesis.cancel();
    },
  };
}
