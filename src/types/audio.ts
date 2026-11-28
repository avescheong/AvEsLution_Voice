export type LanguageCode = 'en' | 'zh';

export type ApiPrebuiltVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type VoiceName =
  | ApiPrebuiltVoiceName
  | 'OfflineQuentin'
  | 'OfflineFemale'
  | 'OfflineMale'
  | 'ElderMan'
  | 'ElderWoman'
  | 'MaleChild'
  | 'FemaleChild'
  | 'TeenMale'
  | 'TeenFemale';

export type VoiceAgeGroup = 'adult' | 'offline' | 'elder' | 'teen' | 'child';

export type MasteringPresetId = 'studio' | 'warm' | 'broadcast' | 'raw';

export type NarratorStyleId =
  | 'documentary'
  | 'conversational'
  | 'news'
  | 'storyteller'
  | 'calm'
  | 'commercial';

export type ExportFormat = 'mp3' | 'wav';

export type ProjectSource = 'generated' | 'recording';

export type AppTab = 'studio' | 'projects' | 'voices' | 'settings';

export interface VoiceProfile {
  id: VoiceName;
  name: string;
  zhName: string;
  roleLabel: string;
  zhRoleLabel: string;
  gender: 'Female' | 'Male';
  ageGroup: VoiceAgeGroup;
  ageLabel: string;
  timbre: string;
  bestFor: string;
  pitchSignature: string;
  apiVoiceName: ApiPrebuiltVoiceName;
  ttsModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  isOffline?: boolean;
  personaInstructionEn?: string;
  personaInstructionZh?: string;
  sampleEn: string;
  sampleZh: string;
}

export interface NarratorStyle {
  id: NarratorStyleId;
  label: string;
  zhLabel: string;
  description: string;
  promptInstructionEn: string;
  promptInstructionZh: string;
}

export interface SpeakerSegment {
  id: number;
  speaker: string;
  voiceName: VoiceName;
  text: string;
  startSec: number;
  endSec: number;
  startRatio: number;
  endRatio: number;
}

export interface AudioProject {
  id: string;
  title: string;
  text: string;
  language: LanguageCode;
  voiceName: VoiceName;
  styleId: NarratorStyleId;
  customNote?: string;
  speed: number;
  pitchSemitones: number;
  preferredFormat: ExportFormat;
  source: ProjectSource;
  durationSec: number;
  sampleRate: number;
  waveformPeaks: number[];
  speakerSegments?: SpeakerSegment[];
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
  isDemoSeed?: boolean;
  offlineSpeechOnly?: boolean;
}

export interface ProjectWithAudio extends AudioProject {
  wavBytes: Uint8Array;
}

export const SUPPORTED_LANGUAGES: Array<{
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  placeholder: string;
}> = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    shortLabel: 'EN',
    placeholder:
      'Enter or paste your English script here. Use natural punctuation like commas and ellipses to guide pacing and pauses...',
  },
  {
    code: 'zh',
    label: 'Chinese',
    nativeLabel: '中文 (普通话)',
    shortLabel: '中文',
    placeholder:
      '在此输入或粘贴中文文稿。使用自然的标点符号（如逗号、句号、顿号）可让朗读节奏更加自然流畅……',
  },
];

export const VOICE_AGE_FILTERS: Array<{
  id: 'all' | VoiceAgeGroup;
  label: string;
  zhLabel: string;
}> = [
  { id: 'all', label: 'All', zhLabel: '全部' },
  { id: 'offline', label: 'Offline', zhLabel: '离线' },
  { id: 'adult', label: 'Adult', zhLabel: '成人' },
  { id: 'elder', label: 'Elder', zhLabel: '老年' },
  { id: 'teen', label: 'Teen', zhLabel: '青少年' },
  { id: 'child', label: 'Child', zhLabel: '儿童' },
];

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'Kore',
    name: 'Kore',
    zhName: '科瑞',
    roleLabel: 'Adult Female',
    zhRoleLabel: '成年女性',
    gender: 'Female',
    ageGroup: 'adult',
    ageLabel: 'Adult',
    timbre: 'Warm, articulate, balanced midrange',
    bestFor: 'Podcasts, e-learning, bilingual narration',
    pitchSignature: 'Mezzo',
    apiVoiceName: 'Kore',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    sampleEn:
      'Welcome to AvESLuTion Voice. Every word is shaped with natural phrasing, crisp clarity, and effortless studio presence.',
    sampleZh:
      '欢迎使用 AvESLuTion Voice 语音工作室。每一句话都以自然流畅的语调呈现，清晰温暖，兼具专业播音质感。',
  },
  {
    id: 'OfflineQuentin',
    name: 'Quentin',
    zhName: '昆汀',
    roleLabel: 'Narrator & Educator',
    zhRoleLabel: '离线播音导师',
    gender: 'Male',
    ageGroup: 'offline',
    ageLabel: 'Cloned EN/ZH',
    timbre: 'Rich baritone-tenor, warm chest authority, crisp educator clarity',
    bestFor: 'Documentaries, explainers, audiobooks & all 6 styles offline (EN & ZH)',
    pitchSignature: 'Warm Baritone',
    apiVoiceName: 'Charon',
    ttsModel: 'gemini-3.8-flash-tts',
    isOffline: true,
    personaInstructionEn:
      'Seasoned documentary narrator and captivating educator (Quentin style) with a warm, resonant baritone-tenor chest voice, crisp unhurried consonants, natural micro-breaths between ideas, and inspiring vocal lift on key takeaways—never flat or robotic',
    personaInstructionZh:
      '沉稳富有磁性的双语播音导师（昆汀风格），温暖饱满的男中音胸腔共鸣，吐字清晰克制、停顿富有呼吸感，在故事转折与高潮处自然提升张力与感染力',
    sampleEn:
      'Every second, billions of lines of code face a single question. What happens next? Without decision-making, a computer is just a fast calculator following one rigid track from top to bottom.',
    sampleZh:
      '2026年7月，在阳光洒落的槟城教室里，17位三阶班学生拿起了画笔与电脑。',
  },
  {
    id: 'OfflineFemale',
    name: 'Clara',
    zhName: '克莱拉',
    roleLabel: 'Offline Female',
    zhRoleLabel: '离线女声',
    gender: 'Female',
    ageGroup: 'offline',
    ageLabel: 'Offline EN/ZH',
    timbre: 'Warm, articulate, silky balanced midrange',
    bestFor: 'All 6 narrator styles offline (EN & ZH)',
    pitchSignature: 'Mezzo',
    apiVoiceName: 'Kore',
    ttsModel: 'gemini-3.8-flash-tts',
    isOffline: true,
    personaInstructionEn:
      'Intimate, deeply human female narrator with silky warm midrange resonance, relaxed close-microphone studio presence, soft natural breaths between sentences, subtle conversational melody, and authentic emotional warmth—never stiff or synthetic',
    personaInstructionZh:
      '温暖真实、贴近话筒的女性播音员，中频圆润柔和、富有自然呼吸感与微妙语调起伏，像真人在耳边亲切讲述，毫无机械朗读感',
    sampleEn:
      'Welcome back to AvESLuTion Voice. Grab a coffee, settle in, and let us turn your ideas into natural speech.',
    sampleZh:
      '欢迎回到 AvESLuTion Voice，放轻松，让我们一起把你的文字变成温暖自然的语音作品。',
  },
  {
    id: 'OfflineMale',
    name: 'Miles',
    zhName: '迈尔斯',
    roleLabel: 'Offline Male',
    zhRoleLabel: '离线男声',
    gender: 'Male',
    ageGroup: 'offline',
    ageLabel: 'Offline EN/ZH',
    timbre: 'Bright, lively, clear resonance',
    bestFor: 'All 6 narrator styles offline (EN & ZH)',
    pitchSignature: 'Tenor',
    apiVoiceName: 'Puck',
    ttsModel: 'gemini-3.8-flash-tts',
    isOffline: true,
    personaInstructionEn:
      'Bright, lively, naturally charismatic male host with crisp resonant articulation, effortless conversational bounce, genuine micro-pauses, and upbeat human warmth',
    personaInstructionZh:
      '明亮轻快、富有共鸣感的活力男声，吐字清脆自然，带有真实播客主持的松弛感与感染力',
    sampleEn:
      'Hey there, welcome to AvESLuTion Voice! Drop your script right in, tweak the pacing, and let us bring your ideas to life.',
    sampleZh:
      '嗨，欢迎来到 AvESLuTion Voice！把你的灵感写下来，挑一个喜欢的风格，咱们马上让文字开口说话。',
  },
  {
    id: 'Puck',
    name: 'Puck',
    zhName: '帕克',
    roleLabel: 'Adult Male',
    zhRoleLabel: '成年男性',
    gender: 'Male',
    ageGroup: 'adult',
    ageLabel: 'Adult',
    timbre: 'Bright, agile, lively resonance',
    bestFor: 'Explainers, commercials, upbeat stories',
    pitchSignature: 'Tenor',
    apiVoiceName: 'Puck',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    sampleEn:
      'Ready to turn your script into studio-grade audio? Pick a style, fine-tune the pace, and export in seconds.',
    sampleZh:
      '准备好把文稿变成录音棚级别的语音了吗？选择旁白风格，微调语速与音调，几秒内即可导出分享。',
  },
  {
    id: 'Charon',
    name: 'Charon',
    zhName: '卡戎',
    roleLabel: 'Adult Male',
    zhRoleLabel: '成年男性',
    gender: 'Male',
    ageGroup: 'adult',
    ageLabel: 'Adult',
    timbre: 'Deep, grounded, resonant authority',
    bestFor: 'Documentaries, executive briefings, audiobooks',
    pitchSignature: 'Baritone',
    apiVoiceName: 'Charon',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    sampleEn:
      'Across three decades of acoustic engineering, one principle has remained constant: clarity earns attention.',
    sampleZh:
      '在数十年的声学工程演进中，有一条原则始终未曾改变：清晰克制的表达，最能赢得听众的信任。',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    zhName: '芬里尔',
    roleLabel: 'Adult Male',
    zhRoleLabel: '成年男性',
    gender: 'Male',
    ageGroup: 'adult',
    ageLabel: 'Adult',
    timbre: 'Steady, textured, cinematic composure',
    bestFor: 'Trailers, drama, literary fiction',
    pitchSignature: 'Bass-Baritone',
    apiVoiceName: 'Fenrir',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    sampleEn:
      'The harbor fog lifted just before dawn, revealing the quiet silhouette of the last cargo vessel leaving port.',
    sampleZh:
      '黎明前夕，海港的薄雾悄然散去，最后一艘驶离码头的货轮在微光中勾勒出沉静的轮廓。',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    zhName: '泽菲尔',
    roleLabel: 'Adult Female',
    zhRoleLabel: '成年女性',
    gender: 'Female',
    ageGroup: 'adult',
    ageLabel: 'Adult',
    timbre: 'Airy, composed, soothing clarity',
    bestFor: 'Guided meditation, wellness, calm guides',
    pitchSignature: 'Alto-Light',
    apiVoiceName: 'Zephyr',
    ttsModel: 'gemini-3.8-flash-lite-tts',
    sampleEn:
      'Take a slow breath in, notice the quiet space around you, and let each sentence settle at an unhurried rhythm.',
    sampleZh:
      '轻轻吸一口气，感受此刻安静的空间，让每一段文字都以舒缓从容的节奏慢慢展开。',
  },
  {
    id: 'ElderMan',
    name: 'Arthur',
    zhName: '老陈',
    roleLabel: 'Old Man',
    zhRoleLabel: '老年男性',
    gender: 'Male',
    ageGroup: 'elder',
    ageLabel: 'Senior 70s',
    timbre: 'Weathered, warm, grandfatherly gravel',
    bestFor: 'Memoirs, historical narration, folklore, wise characters',
    pitchSignature: 'Aged Baritone',
    apiVoiceName: 'Charon',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      'Elderly man in his late 70s with a warm, weathered, slightly gravelly grandfatherly baritone voice, gentle unhurried cadence, and wise seasoned phrasing',
    personaInstructionZh:
      '七十多岁的慈祥老爷爷，声音苍老醇厚、略带岁月的微沙哑感，语速从容温和，像长辈娓娓道来',
    sampleEn:
      'Back when the old wooden pier still stood, every fisherman in town knew the tide by the sound of the wind.',
    sampleZh:
      '想当年那座老木码头还在的时候，镇上每个打鱼人，光听风声就知道什么时候涨潮。',
  },
  {
    id: 'ElderWoman',
    name: 'Eleanor',
    zhName: '周奶奶',
    roleLabel: 'Old Woman',
    zhRoleLabel: '老年女性',
    gender: 'Female',
    ageGroup: 'elder',
    ageLabel: 'Senior 70s',
    timbre: 'Gentle, seasoned, comforting warmth',
    bestFor: 'Bedtime tales, family histories, warm character voices',
    pitchSignature: 'Aged Alto',
    apiVoiceName: 'Zephyr',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      'Elderly woman in her mid-70s with a gentle, seasoned, slightly fragile yet warm grandmotherly voice, affectionate phrasing, and calm deliberate rhythm',
    personaInstructionZh:
      '七十多岁的和蔼老奶奶，声音温和慈祥、略带老年女性的柔软苍老质感，语调亲切从容',
    sampleEn:
      'Sit by the kettle for a minute, dear. Good stories never like to be hurried, and neither does a proper cup of tea.',
    sampleZh:
      '先坐下来歇会儿吧，好听的故事可急不得，就像一壶热茶，得慢慢泡才出香味。',
  },
  {
    id: 'TeenMale',
    name: 'Lucas',
    zhName: '小宇',
    roleLabel: 'Teenager Male',
    zhRoleLabel: '少年男',
    gender: 'Male',
    ageGroup: 'teen',
    ageLabel: 'Teen 16',
    timbre: 'Fresh, earnest, energetic youth',
    bestFor: 'Young-adult audiobooks, gaming, student explainers',
    pitchSignature: 'Youth Tenor',
    apiVoiceName: 'Puck',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      '16-year-old teenage boy with a fresh, earnest adolescent male voice, natural youthful cadence, lively casual inflection, and bright energetic delivery',
    personaInstructionZh:
      '十六岁左右的阳光少年男生，清朗干净的青春期男声，语调自然轻快，充满少年朝气',
    sampleEn:
      'Wait until you see what we built after school today—this prototype actually tracks the whole robotics course by itself.',
    sampleZh:
      '等会儿一定要看看我们放学后做的原型机，它现在已经能自己跑完整个机器人赛道了！',
  },
  {
    id: 'TeenFemale',
    name: 'Chloe',
    zhName: '小夏',
    roleLabel: 'Teenager Female',
    zhRoleLabel: '少女',
    gender: 'Female',
    ageGroup: 'teen',
    ageLabel: 'Teen 16',
    timbre: 'Clear, upbeat, expressive modern tone',
    bestFor: 'Social stories, YA fiction, campus vlogs',
    pitchSignature: 'Youth Soprano',
    apiVoiceName: 'Zephyr',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      '16-year-old teenage girl with a bright, clear, expressive young female voice, modern lively cadence, and relatable youthful energy',
    personaInstructionZh:
      '十六岁左右的明朗少女，清澈轻快的青春期女声，语调生动自然、富有青春活力',
    sampleEn:
      'Honestly, learning to edit audio felt intimidating at first, until we tried recording our first podcast episode together.',
    sampleZh:
      '说实话，刚开始学音频剪辑的时候我觉得挺难的，直到我们一起录完第一期校园播客。',
  },
  {
    id: 'MaleChild',
    name: 'Leo',
    zhName: '乐乐',
    roleLabel: 'Male Child',
    zhRoleLabel: '男童',
    gender: 'Male',
    ageGroup: 'child',
    ageLabel: 'Child 8',
    timbre: 'High, playful, curious boyish clarity',
    bestFor: 'Children stories, educational games, animated characters',
    pitchSignature: 'Child Boy',
    apiVoiceName: 'Puck',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      'Young 8-year-old boy with a bright, high-pitched, playful child voice, curious innocent inflection, and light lively kid articulation',
    personaInstructionZh:
      '八岁左右的小男孩，稚嫩清脆的童声，音调高亢明亮，带着活泼好奇的天真语感',
    sampleEn:
      'Look up there! That cloud is shaped just like a giant dragon flying right over the playground!',
    sampleZh:
      '快看天上！那朵云长得好像一条大恐龙，正从操场上空慢慢飞过去呢！',
  },
  {
    id: 'FemaleChild',
    name: 'Mia',
    zhName: '朵朵',
    roleLabel: 'Female Child',
    zhRoleLabel: '女童',
    gender: 'Female',
    ageGroup: 'child',
    ageLabel: 'Child 8',
    timbre: 'Sweet, silvery, bright childhood wonder',
    bestFor: 'Picture books, kids learning apps, animation',
    pitchSignature: 'Child Girl',
    apiVoiceName: 'Kore',
    ttsModel: 'gemini-3.8-flash-tts',
    personaInstructionEn:
      'Young 8-year-old girl with a sweet, high-pitched, silvery child voice, cheerful innocent curiosity, and expressive playful kid cadence',
    personaInstructionZh:
      '八岁左右的小女孩，清甜软糯的童声，音调高而清亮，语调活泼可爱、天真烂漫',
    sampleEn:
      'Once upon a time, a tiny paper boat sailed all the way down the garden stream to meet the frogs.',
    sampleZh:
      '从前有一只小小的纸船，顺着花园里的小溪漂呀漂，去和池塘边的小青蛙做朋友。',
  },
];

export const NARRATOR_STYLES: NarratorStyle[] = [
  {
    id: 'documentary',
    label: 'Documentary',
    zhLabel: '纪录片旁白',
    description: 'Measured, authoritative, and composed with crisp diction.',
    promptInstructionEn:
      'Measured, authoritative documentary narrator in natural English with clear articulation and steady cinematic pacing',
    promptInstructionZh:
      '沉稳权威的纪录片旁白风格，使用标准流畅的中文普通话，吐字清晰，节奏从容有质感',
  },
  {
    id: 'conversational',
    label: 'Conversational',
    zhLabel: '自然对话',
    description: 'Warm, approachable, everyday host tone for podcasts and guides.',
    promptInstructionEn:
      'Warm, natural, approachable conversational host speaking clear everyday English with relaxed phrasing',
    promptInstructionZh:
      '温暖亲切的自然聊天风格，像播客主持人一样使用流畅自然的中文普通话娓娓道来',
  },
  {
    id: 'news',
    label: 'News Anchor',
    zhLabel: '新闻播报',
    description: 'Objective, crisp broadcast delivery with balanced emphasis.',
    promptInstructionEn:
      'Crisp, objective broadcast news anchor speaking articulate English with professional poise',
    promptInstructionZh:
      '专业干练的新闻主播风格，使用标准中文普通话，语调客观清晰、节奏紧凑利落',
  },
  {
    id: 'storyteller',
    label: 'Storyteller',
    zhLabel: '有声书讲述',
    description: 'Expressive, vivid audiobook narration with emotional nuance.',
    promptInstructionEn:
      'Expressive, vivid literary audiobook storyteller in English with engaging inflection and natural pauses',
    promptInstructionZh:
      '富有画面感与情感张力的有声书讲述风格，使用生动自然的中文普通话，停顿富有韵律',
  },
  {
    id: 'calm',
    label: 'Calm & Meditative',
    zhLabel: '舒缓冥想',
    description: 'Soft, gentle, unhurried delivery for wellness and sleep audio.',
    promptInstructionEn:
      'Gentle, soothing, unhurried mindfulness narrator in soft English with tranquil breathing and relaxed cadence',
    promptInstructionZh:
      '轻柔舒缓的冥想引导风格，使用温和放松的中文普通话，语速平缓，带来宁静安心的听感',
  },
  {
    id: 'commercial',
    label: 'Commercial',
    zhLabel: '广告解说',
    description: 'Upbeat, confident, and polished for promos and product launches.',
    promptInstructionEn:
      'Energetic, confident, polished commercial announcer in crisp English with bright upward inflection',
    promptInstructionZh:
      '明快自信的现代商业解说风格，使用富有感染力的中文普通话，充满活力且专业利落',
  },
];

export const SAMPLE_SCRIPTS: Record<
  LanguageCode,
  Array<{ title: string; styleId: NarratorStyleId; voiceName: VoiceName; text: string }>
> = {
  en: [
    {
      title: 'Morning Product Launch',
      styleId: 'commercial',
      voiceName: 'Puck',
      text: 'Introducing the new acoustic studio workflow. Write your script in English or Chinese, shape the narrator tone, adjust pacing with precision, and export ready-to-share MP3 or WAV audio in moments.',
    },
    {
      title: 'Pacific Coast Documentary',
      styleId: 'documentary',
      voiceName: 'Charon',
      text: 'Along the northern ridge, winter storms carve silent channels through ancient basalt. By spring, meltwater returns to the valley floor, carrying minerals that sustain an entire coastal ecosystem.',
    },
    {
      title: 'Evening Wind-Down Guide',
      styleId: 'calm',
      voiceName: 'Zephyr',
      text: 'Set aside the pace of the afternoon. Rest your shoulders, soften your gaze, and follow the steady cadence of your breath as the room grows quiet around you.',
    },
  ],
  zh: [
    {
      title: '城市清晨播客开场',
      styleId: 'conversational',
      voiceName: 'Kore',
      text: '大家早上好，欢迎收听今天的《声音笔记》。在喧嚣的通勤路上，我们用三分钟的时间，聊一聊如何把文字打磨成更有温度的声音作品。',
    },
    {
      title: '江南古建筑纪录片',
      styleId: 'documentary',
      voiceName: 'Charon',
      text: '青砖黛瓦之间，雨水顺着飞檐缓缓滑落。历经数百年光阴，这座临水而建的木构老宅，依然以沉静而克制的比例，诉说着昔日工匠的巧思。',
    },
    {
      title: '晚间舒缓呼吸练习',
      styleId: 'calm',
      voiceName: 'Zephyr',
      text: '现在，请轻轻闭上双眼，放慢呼吸的节奏。吸气四秒，停顿片刻，再缓慢呼出，让一天的疲惫随着这一声轻柔的呼吸慢慢散去。',
    },
  ],
};

export function getVoiceProfile(voiceName: VoiceName): VoiceProfile {
  return VOICE_PROFILES.find((v) => v.id === voiceName) ?? VOICE_PROFILES[0];
}

export function formatVoiceDisplayName(
  voiceName: VoiceName,
  language?: LanguageCode
): string {
  const profile = getVoiceProfile(voiceName);
  if (profile.ageGroup === 'adult') {
    return language === 'zh' ? `${profile.name} (${profile.zhName})` : profile.name;
  }
  return language === 'zh'
    ? `${profile.name} · ${profile.zhRoleLabel}`
    : `${profile.name} (${profile.roleLabel})`;
}

export function getNarratorStyle(styleId: NarratorStyleId): NarratorStyle {
  return NARRATOR_STYLES.find((s) => s.id === styleId) ?? NARRATOR_STYLES[0];
}
